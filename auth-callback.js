(async () => {
  "use strict";
  const M = window.HtoGMembers;
  const status = document.getElementById("callback-status");
  const form = document.getElementById("callback-password");
  const account = document.getElementById("callback-account");
  const recovery = new URLSearchParams(location.search).get("purpose") === "recovery";
  try {
    if (!M.client) throw new Error("NOT_CONFIGURED");
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get("error") || new URLSearchParams(location.search).get("error")) throw new Error("CALLBACK_ERROR");
    await M.ready;
    const viewer = await M.user();
    if (!viewer) throw new Error("NO_SESSION");
    history.replaceState(null, "", `auth-callback.html${recovery ? "?purpose=recovery" : ""}`);
    if (recovery) {
      status.textContent = window.HtoGI18n.t("이제 새 비밀번호를 설정해주세요."); form.hidden = false;
    } else {
      await M.profile(viewer);
      status.textContent = window.HtoGI18n.t("이메일 인증을 마쳤어요. 이제 질문을 남길 수 있어요."); account.hidden = false;
    }
  } catch (_) {
    status.textContent = window.HtoGI18n.t("링크를 확인하지 못했어요. 링크가 만료되었거나 다른 브라우저에서 열렸을 수 있어요. 요청한 브라우저에서 다시 열거나 새 메일을 요청해주세요.");
    account.hidden = false;
  }
  form.addEventListener("submit", async event => {
    event.preventDefault(); if (!form.reportValidity()) return;
    const first = document.getElementById("callback-new-password");
    const second = document.getElementById("callback-repeat-password");
    if (first.value !== second.value) { status.textContent = window.HtoGI18n.t("비밀번호가 서로 달라요."); return; }
    const button = form.querySelector("button"); button.disabled = true;
    try {
      await M.checked(M.client.auth.updateUser({ password: first.value }));
      form.reset(); form.hidden = true; account.hidden = false; status.textContent = window.HtoGI18n.t("비밀번호를 변경했어요.");
    } catch (error) { status.textContent = M.errorText(error); }
    finally { button.disabled = false; }
  });
})();
