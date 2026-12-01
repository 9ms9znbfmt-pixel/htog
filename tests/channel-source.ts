export type EventRecord = {
  id: string;
  kind: string;
  audience: string;
  recipient: string | null;
};
export function channelFor(event: EventRecord) {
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
export function safeEndpoint(endpoint: string) {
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
export function emailPayload(from: string, to: string, site: string) {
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
