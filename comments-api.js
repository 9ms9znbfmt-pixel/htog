(() => {
  "use strict";
  const t = (text) => window.HtoGI18n?.t?.(text) ?? text;
  const locale = () =>
    window.HtoGI18n?.locale ||
    (document.documentElement.lang === "en" ? "en-GB" : "ko-KR");
  const config = window.HTOG_COMMENTS || {};
  const url = String(config.url || "").replace(/\/+$/, "");
  const publicKey = String(config.publicKey || "").trim();
  let secret = publicKey.startsWith("sb_secret_");
  try {
    const part = publicKey.split(".")[1];
    if (part)
      secret ||=
        JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))).role ===
        "service_role";
  } catch (_) {
    /* Publishable keys do not contain JWT payloads. */
  }
  const ready = /^https:\/\/[^/]+$/.test(url) && Boolean(publicKey) && !secret;

  async function rawRequest(
    path,
    { method = "GET", body, token, prefer } = {},
  ) {
    if (!ready) throw new Error(t("아직 연결을 준비하고 있어요."));
    const headers = { apikey: publicKey, "Content-Type": "application/json" };
    // Modern publishable keys belong in apikey, not in the Bearer JWT header.
    if (token) headers.Authorization = `Bearer ${token}`;
    if (prefer) headers.Prefer = prefer;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`${url}${path}`, {
        method,
        headers,
        signal: controller.signal,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const raw = await response.text();
      let data;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch (_) {
        data = null;
      }
      if (!response.ok) {
        const code = data?.message || data?.error_code || "";
        let message = t("연결이 원활하지 않아요. 잠시 후 다시 시도해주세요.");
        if (code.includes("HTOG_WAIT"))
          message = t("같은 별명으로는 1분 뒤에 다시 남길 수 있어요.");
        if (code.includes("HTOG_DUPLICATE"))
          message = t("같은 이야기가 이미 접수되었어요.");
        if (code.includes("HTOG_INVALID"))
          message = t("별명과 이야기의 길이를 확인해주세요.");
        if (response.status === 401)
          message = t("로그인 정보를 확인하거나 다시 로그인해주세요.");
        if (response.status === 403) message = t("이 작업을 할 권한이 없어요.");
        throw Object.assign(new Error(message), { status: response.status });
      }
      return data;
    } catch (error) {
      if (error.name === "AbortError")
        throw new Error(
          t("응답이 늦어지고 있어요. 잠시 후 다시 시도해주세요."),
        );
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  let memberCore;
  const loadScript = (path, available) => {
    if (available()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = () =>
        available()
          ? resolve()
          : reject(
              new Error(
                t(
                  "로그인 연결을 확인할 수 없어요. 새로고침한 뒤 다시 시도해주세요.",
                ),
              ),
            );
      script.onerror = () =>
        reject(
          new Error(
            t(
              "연결이 원활하지 않아요. 작성한 내용을 보관하고 다시 시도해주세요.",
            ),
          ),
        );
      document.head.append(script);
    });
  };
  async function members() {
    if (window.HtoGMembers) return window.HtoGMembers;
    if (!memberCore)
      memberCore = (async () => {
        await loadScript("/supabase-client.js", () =>
          Boolean(window.HtoGSupabase?.createClient),
        );
        await loadScript("/members-config.js", () =>
          Boolean(window.HTOG_MEMBERS),
        );
        await loadScript("/members.js?v=20261201-app1", () =>
          Boolean(window.HtoGMembers),
        );
        return window.HtoGMembers;
      })().catch((error) => {
        memberCore = null;
        throw error;
      });
    return memberCore;
  }
  async function request(path, options = {}) {
    if (
      path !== "/rest/v1/rpc/htog_submit_comment" ||
      String(options.method || "GET").toUpperCase() !== "POST" ||
      options.token
    )
      return rawRequest(path, options);
    const M = await members();
    if (!M.client)
      throw new Error(
        t("회원 연결을 확인할 수 없어요. 잠시 후 다시 시도해주세요."),
      );
    await M.ready;
    const { data, error } = await M.client.auth.getSession();
    if (error) throw error;
    const token = data.session?.access_token;
    // A real guest can still submit anonymously. A session/network error must
    // never silently turn a signed-in comment into an unowned comment.
    if (!token) return rawRequest(path, options);
    try {
      return await rawRequest(path, { ...options, token });
    } catch (error) {
      if (error.status !== 401) throw error;
      const refreshed = await M.client.auth.refreshSession();
      if (refreshed.error) throw refreshed.error;
      if (!refreshed.data.session)
        throw new Error(t("로그인이 필요해요. 다시 로그인해주세요."));
      return rawRequest(path, {
        ...options,
        token: refreshed.data.session.access_token,
      });
    }
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function dateLabel(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ""
      : date.toLocaleDateString(locale(), {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          timeZone: "Asia/Seoul",
        });
  }
  function addEmailSettingsLink() {
    const form = document.querySelector(
      "#series-conversation .conversation-form",
    );
    if (!form || form.querySelector("[data-email-settings]")) return;
    const note = element("p", "conversation-note");
    const link = element(
      "a",
      "",
      locale().startsWith("en")
        ? "Sign in to choose reply email notifications ↗"
        : "로그인하고 답장 이메일 설정하기 ↗",
    );
    link.href = "/app/#me";
    link.setAttribute("data-email-settings", "");
    link.style.textDecoration = "underline";
    note.append(link);
    form.append(note);
  }
  if (document.readyState === "complete") addEmailSettingsLink();
  else
    document.addEventListener("DOMContentLoaded", addEmailSettingsLink, {
      once: true,
    });
  window.HtoGCommentsAPI = Object.freeze({
    ready,
    request,
    element,
    dateLabel,
  });
})();
