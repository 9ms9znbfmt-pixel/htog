import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import ts from "typescript";
function server({
  audience = "user",
  kind = "answer",
  emailOn = true,
  verified = true,
  news = false,
  mailConfigured = true,
  pushConfigured = true,
  admin = true,
  claimSkip = null,
} = {}) {
  const id = "00000000-0000-4000-8000-000000000001";
  const rows = {
    htog_reply_email_jobs: [
      { event_id: "00000000-0000-4000-8000-000000000001", status: "failed" },
    ],
    htog_app_events: [
      { id, kind, audience, recipient: audience === "user" ? "owner" : null },
    ],
    htog_app_preferences: [
      { user_id: "owner", reply_email: emailOn, news, moderation: true },
      { user_id: "other", news: false, moderation: true },
    ],
    htog_app_push: [
      {
        id: "d1",
        user_id: "owner",
        endpoint: "https://fcm.googleapis.com/owner",
        p256dh: "key",
        auth: "key",
      },
      {
        id: "d2",
        user_id: "other",
        endpoint: "https://fcm.googleapis.com/other",
        p256dh: "key",
        auth: "key",
      },
    ],
    htog_comment_admins: admin ? [{ user_id: "owner" }] : [],
    htog_app_push_deliveries: [],
  };
  let handler,
    mailFinished = false;
  const requests = [],
    rpcCalls = [],
    userLookups = [];
  const job = { recipient: "owner", claim_token: "claim-token", payload: null };
  const db = {
    auth: {
      admin: {
        getUserById: async (uid) => {
          userLookups.push(uid);
          return {
            data: {
              user: {
                email: "verified@example.com",
                email_confirmed_at: verified ? "2026-12-01" : null,
              },
            },
            error: null,
          };
        },
      },
    },
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      if (name === "htog_claim_reply_email")
        return {
          data: claimSkip
            ? { skip: claimSkip }
            : mailFinished
              ? { skip: "sent" }
              : job,
          error: null,
        };
      if (name === "htog_finish_reply_email") {
        mailFinished = args.p_status === "sent";
        return { data: true, error: null };
      }
      if (name === "htog_save_reply_email_payload") {
        job.payload = args.p_payload;
        return { data: true, error: null };
      }
      throw new Error("Unexpected RPC " + name);
    },
    from(name) {
      let predicates = [],
        single = false,
        op = "select",
        value;
      const q = {
        in(k, values) {
          predicates.push((r) => values.includes(r[k]));
          return q;
        },
        select() {
          return q;
        },
        eq(k, v) {
          predicates.push((r) => r[k] === v);
          return q;
        },
        gt(k, v) {
          predicates.push((r) => r[k] > v);
          return q;
        },
        match(o) {
          Object.entries(o).forEach(([k, v]) => q.eq(k, v));
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        maybeSingle() {
          single = true;
          return q;
        },
        insert(v) {
          op = "insert";
          value = v;
          return q;
        },
        update(v) {
          op = "update";
          value = v;
          return q;
        },
        delete() {
          op = "delete";
          return q;
        },
        then(resolve) {
          let selected = rows[name].filter((r) =>
            predicates.every((fn) => fn(r)),
          );
          if (op === "insert") {
            if (
              rows[name].some(
                (r) =>
                  r.event_id === value.event_id &&
                  r.subscription_id === value.subscription_id,
              )
            )
              return Promise.resolve(resolve({ error: { code: "23505" } }));
            rows[name].push({ ...value });
            selected = [];
          } else if (op === "update")
            selected.forEach((r) => Object.assign(r, value));
          else if (op === "delete")
            rows[name] = rows[name].filter((r) => !selected.includes(r));
          return Promise.resolve(
            resolve({
              data: single ? selected[0] || null : selected,
              error: null,
            }),
          );
        },
      };
      return q;
    },
  };
  const env = {
    SUPABASE_URL: "https://backend.test",
    SUPABASE_SERVICE_ROLE_KEY: "server-only",
    HTOG_WEBHOOK_SECRET: "s".repeat(40),
    ...(mailConfigured
      ? {
          RESEND_API_KEY: "secret-mail",
          HTOG_MAIL_FROM: "HtoG <notice@htog.art>",
        }
      : {}),
    ...(pushConfigured
      ? {
          VAPID_PUBLIC_KEY: "public",
          VAPID_PRIVATE_KEY: "private",
          VAPID_SUBJECT: "mailto:operator@example.com",
        }
      : {}),
  };
  const source = fs
    .readFileSync("supabase/functions/htog-push/index.ts", "utf8")
    .replace(/^import .*;\n/gm, "");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    Deno: { env: { get: (key) => env[key] }, serve: (fn) => (handler = fn) },
    createClient: () => db,
    URL,
    Date,
    Response,
    AbortSignal,
    setTimeout: (fn) => setTimeout(fn, 0),
    Map,
    console,
    webpush: {
      generateRequestDetails: (subscription, payload) => ({
        endpoint: subscription.endpoint,
        method: "POST",
        headers: {},
        body: payload,
      }),
    },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return url === "https://api.resend.com/emails"
        ? new Response(JSON.stringify({ id: "provider-id" }), { status: 200 })
        : new Response(null, { status: 201 });
    },
  });
  const run = async (secret = env.HTOG_WEBHOOK_SECRET) =>
    handler(
      new Request("https://function.test", {
        method: "POST",
        headers: {
          "x-htog-secret": secret,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          event_id: id,
          recipient: "attacker",
          email: "attacker@example.com",
          body: "Private text",
        }),
      }),
    );
  const retry = async () =>
    handler(
      new Request("https://function.test", {
        method: "POST",
        headers: {
          "x-htog-secret": env.HTOG_WEBHOOK_SECRET,
          "content-type": "application/json",
        },
        body: JSON.stringify({ retry_pending: true }),
      }),
    );
  return { run, retry, requests, rpcCalls, userLookups, job, rows };
}
test("Reply email uses verified Auth recipient, excludes private text and retries with one key", async () => {
  const s = server();
  assert.equal((await s.run("bad")).status, 401);
  assert.equal(s.requests.length, 0);
  assert.equal((await s.run()).status, 200);
  assert.equal(s.requests.length, 1);
  assert.deepEqual(s.userLookups, ["owner"]);
  const request = s.requests[0],
    payload = JSON.parse(request.options.body);
  assert.deepEqual(payload.to, ["verified@example.com"]);
  assert(!request.options.body.includes("attacker"));
  assert(!request.options.body.includes("Private text"));
  assert(request.options.headers["Idempotency-Key"].startsWith("htog-reply/"));
  assert(payload.text.includes("https://htog.art/app/#me"));
  assert(!payload.text.includes("access_token"));
  await s.run();
  assert.equal(s.requests.length, 1);
});
test("Unverified or opted-out users and changed addresses receive no email", async () => {
  for (const options of [
    { verified: false },
    { emailOn: false },
    { claimSkip: "opted_out" },
  ]) {
    const s = server(options);
    await s.run();
    assert.equal(s.requests.length, 0);
  }
  const changed = server();
  changed.job.payload = {
    to: ["old@example.com"],
    text: "previous generic text",
  };
  await changed.run();
  assert.equal(changed.requests.length, 0);
});
test("Email works without VAPID, and push works without mail configuration", async () => {
  const email = server({ pushConfigured: false });
  await email.run();
  assert.equal(email.requests.length, 1);
  const admin = server({
    audience: "admins",
    kind: "question",
    mailConfigured: false,
  });
  await admin.run();
  assert.equal(admin.requests.length, 1);
  assert(admin.requests[0].url.endsWith("/owner"));
  const removed = server({ audience: "admins", kind: "comment", admin: false });
  await removed.run();
  assert.equal(removed.requests.length, 0);
});
test("New work push requires saved opt-in and never sends mail", async () => {
  const off = server({ audience: "public", kind: "photos", news: false });
  await off.run();
  assert.equal(off.requests.length, 0);
  const on = server({ audience: "public", kind: "series", news: true });
  await on.run();
  assert.equal(on.requests.length, 1);
  assert(on.requests[0].url.startsWith("https://fcm.googleapis.com"));
  await on.run();
  assert.equal(on.requests.length, 1);
});
test("Unavailable email configuration is explicit and does not claim a job", async () => {
  const s = server({ mailConfigured: false });
  assert.equal((await s.run()).status, 503);
  assert.equal(s.rpcCalls.length, 0);
  assert.equal(s.requests.length, 0);
});

test("Scheduled retry handles a failed email once and respects completed jobs", async () => {
  const s = server();
  const result = await s.retry();
  assert.equal(result.status, 200);
  assert.equal(s.requests.length, 1);
  await s.retry();
  assert.equal(s.requests.length, 1);
});
