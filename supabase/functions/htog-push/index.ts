import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";
type EventRecord = {
  id: string;
  kind: string;
  audience: string;
  recipient: string | null;
};
function channelFor(event: EventRecord) {
  if (event.audience === "user" && ["answer", "reply"].includes(event.kind))
    return "email";
  if (
    event.audience === "admins" &&
    ["question", "comment"].includes(event.kind)
  )
    return "moderation";
  if (event.audience === "public" && ["photos", "series"].includes(event.kind))
    return "news";
  return "none";
}
function safeEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      (u.hostname === "fcm.googleapis.com" ||
        u.hostname.endsWith(".push.apple.com") ||
        u.hostname === "push.services.mozilla.com" ||
        u.hostname.endsWith(".push.services.mozilla.com") ||
        u.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
function emailPayload(from: string, to: string, site: string) {
  const origin = new URL(site);
  if (
    origin.protocol !== "https:" ||
    origin.username ||
    origin.password ||
    origin.port ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error("INVALID_SITE_URL");
  const target = new URL("/app/#me", origin).href;
  // Plain text, no personal title/body, no sign-in token or automatically opened secret.
  return {
    from,
    to: [to],
    subject: "HtoG에서 답장이 도착했어요.",
    text: `남겨주신 이야기에 답장이 도착했어요.\n\n천천히 읽어주세요.\n${target}\n\n로그인한 뒤 내 공간에서 확인할 수 있어요. 앱 설치는 필요하지 않아요.\n이메일 알림을 끄려면 같은 페이지의 알림 설정에서 변경해주세요.\n\nHtoG`,
  };
}

const env = (key: string) => Deno.env.get(key) || "";
const json = (value: object, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function sendReplyEmail(db: any, event: EventRecord) {
  // Do not claim a job before the operator has configured mail sending.
  if (!env("RESEND_API_KEY") || !env("HTOG_MAIL_FROM"))
    return { status: "email_not_configured", retry: true };
  const { data: job, error } = await db.rpc("htog_claim_reply_email", {
    p_event: event.id,
  });
  if (error) return { status: "email_database_error", retry: true };
  if (job?.skip) return { status: job.skip, retry: job.skip === "busy" };
  if (!job?.recipient || !job?.claim_token)
    return { status: "email_invalid_job", retry: true };
  const finish = async (
    status: string,
    code: string | null = null,
    providerID: string | null = null,
  ) => {
    const result = await db.rpc("htog_finish_reply_email", {
      p_event: event.id,
      p_claim: job.claim_token,
      p_status: status,
      p_provider_id: providerID,
      p_error: code,
    });
    if (result.error || !result.data) throw new Error("EMAIL_RECORD_FAILED");
  };
  try {
    const { data: owner, error: userError } = await db.auth.admin.getUserById(
      job.recipient,
    );
    if (userError) throw new Error("EMAIL_USER_LOOKUP");
    const user = owner?.user;
    if (
      !user?.email ||
      !user.email_confirmed_at ||
      (user.banned_until && new Date(user.banned_until).getTime() > Date.now())
    ) {
      await finish("cancelled", "USER_NOT_VERIFIED");
      return { status: "email_cancelled", retry: false };
    }
    let payload = job.payload;
    if (payload && (payload.to?.length !== 1 || payload.to[0] !== user.email)) {
      await finish("cancelled", "EMAIL_CHANGED");
      return { status: "email_cancelled", retry: false };
    }
    if (!payload) {
      payload = emailPayload(
        env("HTOG_MAIL_FROM"),
        user.email,
        env("HTOG_SITE_URL") || "https://htog.art",
      );
      const saved = await db.rpc("htog_save_reply_email_payload", {
        p_event: event.id,
        p_claim: job.claim_token,
        p_payload: payload,
      });
      if (saved.error || !saved.data) throw new Error("EMAIL_RECORD_FAILED");
    }
    // Check consent again immediately before handing the payload to the provider.
    const { data: prefs, error: prefError } = await db
      .from("htog_app_preferences")
      .select("reply_email")
      .eq("user_id", job.recipient)
      .maybeSingle();
    if (prefError) throw new Error("EMAIL_PREFERENCE_LOOKUP");
    if (!prefs?.reply_email) {
      await finish("cancelled", "OPTED_OUT");
      return { status: "email_cancelled", retry: false };
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        authorization: `Bearer ${env("RESEND_API_KEY")}`,
        "content-type": "application/json",
        "Idempotency-Key": `htog-reply/${event.id}`,
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.id)
      throw new Error(`EMAIL_PROVIDER_${response.status}`);
    await finish("sent", null, String(result.id));
    return { status: "email_sent", retry: false };
  } catch (error) {
    const code = String(
      error instanceof Error ? error.message : "EMAIL_FAILED",
    );
    // Never put email addresses, provider responses or keys in logs/errors.
    await finish(
      "failed",
      /^EMAIL_[A-Z_0-9]+$/.test(code) ? code : "EMAIL_FAILED",
    ).catch(() => {});
    return { status: "email_failed", retry: true };
  }
}

async function sendPush(
  db: any,
  event: EventRecord,
  type: "news" | "moderation",
) {
  if (
    !env("VAPID_PUBLIC_KEY") ||
    !env("VAPID_PRIVATE_KEY") ||
    !env("VAPID_SUBJECT")
  )
    return { status: "push_not_configured", retry: true };
  let sent = 0,
    failed = 0,
    cursor = "";
  const started = Date.now();
  while (true) {
    let query = db.from("htog_app_push").select("*").order("id").limit(100);
    if (cursor) query = query.gt("id", cursor);
    const { data: subscriptions, error } = await query;
    if (error)
      return { status: "push_database_error", sent, failed, retry: true };
    if (!subscriptions?.length) break;
    for (const device of subscriptions) {
      if (Date.now() - started > 100000)
        return { status: "push_time_budget", sent, failed, retry: true };
      cursor = device.id;
      if (!safeEndpoint(device.endpoint)) continue;
      const { data: prefs, error: prefError } = await db
        .from("htog_app_preferences")
        .select("*")
        .eq("user_id", device.user_id)
        .maybeSingle();
      if (prefError) {
        failed++;
        continue;
      }
      // News requires an explicit saved opt-in; admin moderation defaults on.
      if (
        (type === "news" && prefs?.news !== true) ||
        (type === "moderation" && prefs?.moderation === false)
      )
        continue;
      if (type === "moderation") {
        const { data: admin, error: adminError } = await db
          .from("htog_comment_admins")
          .select("user_id")
          .eq("user_id", device.user_id)
          .maybeSingle();
        if (adminError) {
          failed++;
          continue;
        }
        if (!admin) continue;
      }
      const claim = { event_id: event.id, subscription_id: device.id };
      const { error: claimError } = await db
        .from("htog_app_push_deliveries")
        .insert(claim);
      if (claimError) {
        if (claimError.code !== "23505") failed++;
        continue;
      }
      try {
        const { data: current, error: currentError } = await db
          .from("htog_app_push")
          .select("user_id,endpoint")
          .eq("id", device.id)
          .maybeSingle();
        if (currentError) throw currentError;
        if (
          !current ||
          current.user_id !== device.user_id ||
          current.endpoint !== device.endpoint
        ) {
          await db.from("htog_app_push_deliveries").delete().match(claim);
          continue;
        }
        const details = webpush.generateRequestDetails(
          {
            endpoint: device.endpoint,
            keys: { p256dh: device.p256dh, auth: device.auth },
          },
          JSON.stringify({ id: event.id, kind: event.kind }),
          {
            TTL: 3600,
            vapidDetails: {
              subject: env("VAPID_SUBJECT"),
              publicKey: env("VAPID_PUBLIC_KEY"),
              privateKey: env("VAPID_PRIVATE_KEY"),
            },
          },
        );
        const result = await fetch(details.endpoint, {
          method: details.method,
          headers: details.headers,
          body: details.body,
          redirect: "error",
          signal: AbortSignal.timeout(12000),
        });
        await result.body?.cancel();
        if (result.status === 404 || result.status === 410)
          await db.from("htog_app_push").delete().eq("id", device.id);
        else if (result.ok) {
          const saved = await db
            .from("htog_app_push_deliveries")
            .update({ status: "sent" })
            .match(claim);
          if (saved.error) throw saved.error;
          sent++;
        } else throw new Error("PUSH_FAILED");
      } catch {
        await db.from("htog_app_push_deliveries").delete().match(claim);
        failed++;
      }
    }
  }
  return { status: "push_complete", sent, failed, retry: failed > 0 };
}
Deno.serve(async (request) => {
  const secret = env("HTOG_WEBHOOK_SECRET");
  if (
    request.method !== "POST" ||
    secret.length < 32 ||
    request.headers.get("x-htog-secret") !== secret
  )
    return json({ error: "Unauthorized" }, 401);
  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input))
    return json({ error: "Invalid body" }, 400);
  const db = createClient(
    env("SUPABASE_URL"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  if (input.retry_pending === true) {
    const { data: pending, error: listError } = await db
      .from("htog_reply_email_jobs")
      .select("event_id")
      .in("status", ["pending", "failed", "sending"])
      .order("created_at")
      .limit(15);
    if (listError) return json({ error: "Retry lookup failed" }, 503);
    let processed = 0,
      failed = 0;
    const retryStarted = Date.now();
    for (const row of pending || []) {
      if (Date.now() - retryStarted > 90000)
        return json({ processed, failed, retry: true }, 503);
      const { data: event, error: lookupError } = await db
        .from("htog_app_events")
        .select("id,kind,audience,recipient")
        .eq("id", row.event_id)
        .maybeSingle();
      if (lookupError) {
        failed++;
        continue;
      }
      if (!event || channelFor(event) !== "email") continue;
      const result = await sendReplyEmail(db, event);
      processed++;
      if (result.retry) failed++;
      if (processed < 15)
        await new Promise((resolve) => setTimeout(resolve, 650));
    }
    return json({ processed, failed }, failed ? 503 : 200);
  }
  const id = input.record?.id || input.event_id;
  if (!/^[0-9a-f-]{36}$/i.test(id || ""))
    return json({ error: "Invalid event" }, 400);
  // Only the ID is accepted from a webhook; audience, kind and owner come from DB.
  const { data: event, error } = await db
    .from("htog_app_events")
    .select("id,kind,audience,recipient")
    .eq("id", id)
    .maybeSingle();
  if (error) return json({ error: "Event lookup failed" }, 503);
  if (!event) return json({ status: "event_removed" });
  const channel = channelFor(event);
  const result =
    channel === "email"
      ? await sendReplyEmail(db, event)
      : channel === "none"
        ? { status: "ignored", retry: false }
        : await sendPush(db, event, channel);
  return json(result, result.retry ? 503 : 200);
});
