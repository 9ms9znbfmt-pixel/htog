(() => {
  "use strict";
  const config = window.HTOG_MEMBERS || {};
  const createClient = window.HtoGSupabase?.createClient;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  let client = null;
  if (createClient && /^https:\/\/[^/]+$/.test(config.url || "") && String(config.publicKey || "").startsWith("sb_publishable_")) {
    client = createClient(config.url, config.publicKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "htog-members-auth-v1" }
    });
  }
  function errorText(error) {
    const code = `${error?.code || ""} ${error?.message || ""}`;
    const messages = [
      [/HTOG_LOGIN/, window.HtoGI18n.t("로그인이 필요해요. 다시 로그인해주세요.")],
      [/HTOG_PROFILE/, window.HtoGI18n.t("내 계정에서 별명을 먼저 저장해주세요.")],
      [/HTOG_WAIT/, window.HtoGI18n.t("질문은 1분 간격으로 남길 수 있어요.")],
      [/HTOG_INVALID/, window.HtoGI18n.t("입력한 글의 길이와 내용을 확인해주세요.")],
      [/HTOG_NOT_FOUND/, window.HtoGI18n.t("질문을 찾을 수 없거나 접근 권한이 없어요.")],
      [/HTOG_FORBIDDEN/, window.HtoGI18n.t("관리자만 사용할 수 있어요.")],
      [/HTOG_ADMIN_ACCOUNT/, window.HtoGI18n.t("관리자 계정은 이 화면에서 탈퇴할 수 없어요.")],
      [/email_not_confirmed|Email not confirmed/i, window.HtoGI18n.t("이메일 인증을 먼저 완료해주세요.")],
      [/invalid_credentials|Invalid login credentials/i, window.HtoGI18n.t("이메일 또는 비밀번호를 확인해주세요.")],
      [/email_address_not_authorized|Email address not authorized/i, window.HtoGI18n.t("인증 메일 발송이 아직 준비되지 않았어요. 잠시 후 다시 이용해주세요.")],
      [/over_email_send_rate_limit|email rate limit/i, window.HtoGI18n.t("메일 발송 한도에 도달했어요. 잠시 후 다시 시도해주세요.")],
      [/over_request_rate_limit|429|too many requests/i, window.HtoGI18n.t("요청이 많아요. 잠시 후 다시 시도해주세요.")],
      [/user_already_exists|already registered/i, window.HtoGI18n.t("이미 가입한 이메일이면 로그인하거나 비밀번호를 재설정해주세요.")],
      [/same_password/i, window.HtoGI18n.t("기존과 다른 비밀번호를 입력해주세요.")],
      [/weak_password|Password should/i, window.HtoGI18n.t("더 긴 비밀번호를 사용해주세요. 10자 이상을 권장해요.")],
      [/signup_disabled/i, window.HtoGI18n.t("지금은 신규 가입을 준비하고 있어요.")],
      [/PGRST205|42P01|does not exist|schema cache/i, window.HtoGI18n.t("서비스 연결을 준비하고 있어요. 잠시 후 다시 이용해주세요.")],
      [/Failed to fetch|NetworkError|network|timeout|fetch/i, window.HtoGI18n.t("연결이 원활하지 않아요. 입력한 내용을 확인하고 다시 시도해주세요.")]
    ];
    return messages.find(([pattern]) => pattern.test(code))?.[1] || window.HtoGI18n.t("처리하지 못했어요. 잠시 후 다시 시도해주세요.");
  }
  async function checked(query) {
    const result = await query;
    if (result.error) throw result.error;
    return result.data;
  }
  async function user() {
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error) return null;
    return data.user;
  }
  async function profile(viewer) {
    if (!viewer) return null;
    let record = await checked(client.from("htog_profiles").select("display_name").eq("user_id", viewer.id).maybeSingle());
    if (!record) {
      const nickname = String(viewer.user_metadata?.display_name || "방문자").trim().slice(0, 30) || "방문자";
      // ignoreDuplicates avoids overwriting a nickname saved in another tab.
      await checked(client.from("htog_profiles").upsert({ user_id: viewer.id, display_name: nickname }, { onConflict: "user_id", ignoreDuplicates: true }));
      record = await checked(client.from("htog_profiles").select("display_name").eq("user_id", viewer.id).single());
    }
    return record;
  }
  async function isAdmin(viewer) {
    if (!viewer) return false;
    const rows = await checked(client.from("htog_comment_admins").select("user_id").eq("user_id", viewer.id));
    return rows.length > 0;
  }
  function callbackURL(purpose = "confirm") {
    const target = new URL("auth-callback.html", location.href);
    target.searchParams.set("purpose", purpose);
    return target.href;
  }
  function date(value) {
    return new Date(value).toLocaleDateString(window.HtoGI18n.locale, { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul" });
  }
  const ready = client ? client.auth.getSession().then(({ error }) => { if (error) throw error; }) : Promise.resolve();
  ready.catch(() => {});
  client?.auth.onAuthStateChange((event) => {
    // Never await SDK calls inside the auth callback.
    if (event === "SIGNED_OUT") window.dispatchEvent(new Event("htog-auth-cleared"));
    setTimeout(() => window.dispatchEvent(new CustomEvent("htog-auth", { detail: event })), 0);
  });
  window.HtoGMembers = Object.freeze({ client, ready, el, checked, user, profile, isAdmin, errorText, callbackURL, date });
  const nav = document.querySelector(".header nav");
  if (nav && !nav.querySelector('[data-member-link]')) {
    const link = el("a", "", window.HtoGI18n.t("로그인 / 내 계정"));
    link.href = "account.html";
    link.lang = window.HtoGI18n.lang;
    link.setAttribute("data-member-link", "");
    nav.append(link);
  }
})();
