(() => {
  "use strict";
  const M = window.HtoGMembers;
  const { client, el, checked } = M;
  const guest = document.getElementById("account-guest");
  const member = document.getElementById("account-member");
  const status = document.getElementById("account-status");
  const questions = document.getElementById("my-questions");
  const questionStatus = document.getElementById("my-questions-status");
  const more = document.getElementById("my-questions-more");
  let viewer = null;
  let currentId;
  let revision = 0;
  let offset = 0;
  let loadingQuestions = false;
  let questionGeneration = 0;
  const names = { login: window.HtoGI18n.t("로그인"), signup: window.HtoGI18n.t("회원가입"), reset: window.HtoGI18n.t("비밀번호 재설정") };
  function showMode(mode) {
    for (const name of Object.keys(names)) {
      document.getElementById(`form-${name}`).hidden = name !== mode;
      document.querySelector(`[data-mode=${name}]`).setAttribute("aria-pressed", String(name === mode));
    }
    status.textContent = "";
  }
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => showMode(button.dataset.mode)));
  async function action(form, work) {
    const buttons = [...form.querySelectorAll("button")];
    if (form.getAttribute("aria-busy") === "true") return;
    buttons.forEach(button => { button.disabled = true; });
    form.setAttribute("aria-busy", "true"); status.textContent = window.HtoGI18n.t("처리하고 있어요…");
    try { await work(); }
    catch (error) { status.textContent = M.errorText(error); }
    finally { buttons.forEach(button => { button.disabled = false; }); form.removeAttribute("aria-busy"); }
  }
  const value = id => document.getElementById(id).value;
  function bind(id, work) {
    const form = document.getElementById(id);
    form.addEventListener("submit", event => { event.preventDefault(); if (form.reportValidity()) action(form, work); });
  }
  bind("form-login", async () => {
    await checked(client.auth.signInWithPassword({ email: value("login-email").trim(), password: value("login-password") }));
    document.getElementById("login-password").value = "";
    status.textContent = window.HtoGI18n.t("로그인했어요."); await refresh(true);
  });
  bind("form-signup", async () => {
    if (value("signup-password") !== value("signup-repeat")) { status.textContent = window.HtoGI18n.t("비밀번호가 서로 달라요."); return; }
    const nickname = value("signup-name").trim();
    if (!nickname) { status.textContent = window.HtoGI18n.t("사용할 별명을 적어주세요."); return; }
    const data = await checked(client.auth.signUp({ email: value("signup-email").trim(), password: value("signup-password"), options: { data: { display_name: nickname }, emailRedirectTo: M.callbackURL("confirm") } }));
    document.getElementById("signup-password").value = document.getElementById("signup-repeat").value = "";
    if (data.session) { await refresh(true); status.textContent = window.HtoGI18n.t("가입했어요. 질문을 남길 준비가 되었어요."); }
    else status.textContent = window.HtoGI18n.t("입력한 이메일을 확인해주세요. 가입 가능한 주소라면 인증 메일이 도착해요. 가입을 진행한 같은 브라우저에서 링크를 열어주세요. 이미 가입했다면 로그인해주세요.");
  });
  bind("form-reset", async () => {
    await checked(client.auth.resetPasswordForEmail(value("reset-email").trim(), { redirectTo: M.callbackURL("recovery") }));
    status.textContent = window.HtoGI18n.t("재설정 가능한 계정이라면 메일이 도착해요. 요청한 같은 브라우저에서 링크를 열어주세요.");
  });
  document.getElementById("resend-confirmation").addEventListener("click", () => action(document.getElementById("form-login"), async () => {
    const email = value("login-email").trim();
    if (!email || !document.getElementById("login-email").checkValidity()) { status.textContent = window.HtoGI18n.t("이메일을 먼저 입력해주세요."); return; }
    await checked(client.auth.resend({ type: "signup", email, options: { emailRedirectTo: M.callbackURL("confirm") } }));
    status.textContent = window.HtoGI18n.t("재발송 가능한 계정이라면 인증 메일이 도착해요. 같은 브라우저에서 열어주세요.");
  }));
  bind("form-profile", async () => {
    if (!viewer) return;
    const nickname = value("profile-name").trim();
    if (!nickname) { status.textContent = window.HtoGI18n.t("별명을 적어주세요."); return; }
    await checked(client.from("htog_profiles").upsert({ user_id: viewer.id, display_name: nickname }, { onConflict: "user_id" }));
    status.textContent = window.HtoGI18n.t("별명을 저장했어요. 앞으로 작성하는 질문에 적용돼요.");
  });
  bind("form-password", async () => {
    if (!viewer) return;
    if (value("new-password") !== value("repeat-password")) { status.textContent = window.HtoGI18n.t("새 비밀번호가 서로 달라요."); return; }
    await checked(client.auth.signInWithPassword({ email: viewer.email, password: value("current-password") }));
    await checked(client.auth.updateUser({ password: value("new-password") }));
    document.getElementById("form-password").reset(); status.textContent = window.HtoGI18n.t("비밀번호를 변경했어요.");
  });
  document.getElementById("account-logout").addEventListener("click", () => action(document.getElementById("form-profile"), async () => {
    await checked(client.auth.signOut({ scope: "local" }));
    clearPrivate(); status.textContent = window.HtoGI18n.t("이 기기에서 로그아웃했어요.");
  }));
  bind("form-delete-account", async () => {
    if (!viewer) return;
    if (!window.confirm(window.HtoGI18n.t("계정과 작성한 Q&A 및 답변을 모두 삭제할까요? 복구할 수 없어요."))) { status.textContent = window.HtoGI18n.t("탈퇴를 취소했어요."); return; }
    await checked(client.auth.signInWithPassword({ email: viewer.email, password: value("delete-password") }));
    await checked(client.rpc("htog_delete_my_account"));
    await client.auth.signOut({ scope: "local" });
    clearPrivate(); status.textContent = window.HtoGI18n.t("계정과 작성한 Q&A를 삭제했어요.");
  });
  function clearPrivate() {
    revision++; questionGeneration++; viewer = null; currentId = null;
    member.hidden = true; guest.hidden = false; questions.replaceChildren(); loadingQuestions = false;
    document.getElementById("member-email").textContent = "";
    for (const id of ["form-password", "form-profile", "form-delete-account"]) document.getElementById(id).reset();
  }
  async function loadQuestions(reset = true) {
    if (!viewer || (loadingQuestions && !reset)) return;
    const loadRevision = ++questionGeneration;
    const owner = viewer.id;
    loadingQuestions = true; more.disabled = true;
    if (reset) { offset = 0; questions.replaceChildren(); }
    questionStatus.textContent = window.HtoGI18n.t("질문을 불러오고 있어요…");
    try {
      const rows = await checked(client.from("htog_questions").select("*").eq("author_id", owner).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 19));
      if (loadRevision !== questionGeneration || viewer?.id !== owner) return;
      for (const row of rows) {
        const card = el("article", "qna-my-entry");
        const visibility = row.is_private ? window.HtoGI18n.t("비밀 질문") : (row.approved ? window.HtoGI18n.t("공개 중") : window.HtoGI18n.t("공개 확인 대기"));
        card.append(el("p", "qna-meta", `${visibility} · ${M.date(row.created_at)}`), el("h3", "", row.title), el("p", "member-body", row.body));
        if (row.answer) {
          const reply = el("div", "qna-answer");
          reply.append(el("span", "qna-meta", window.HtoGI18n.t("동훈 · 작가")), el("p", "member-body", row.answer)); card.append(reply);
        } else card.append(el("p", "member-small", window.HtoGI18n.t("아직 답변이 없어요. 조금만 기다려주세요.")));
        const actions = el("div", "member-actions");
        const privacy = el("button", "member-text-button", row.is_private ? window.HtoGI18n.t("공개 질문으로 변경") : window.HtoGI18n.t("비밀 질문으로 변경")); privacy.type = "button";
        const remove = el("button", "member-text-button member-danger", window.HtoGI18n.t("질문 삭제")); remove.type = "button";
        const feedback = el("p", "member-status"); feedback.setAttribute("role", "status");
        async function mutate(name, parameters) {
          privacy.disabled = remove.disabled = true;
          try {
            await checked(client.rpc(name, parameters));
            if (loadRevision !== questionGeneration || viewer?.id !== owner) return;
            if (name === "htog_delete_question") { card.remove(); feedback.textContent = window.HtoGI18n.t("질문을 삭제했어요."); questionStatus.textContent = window.HtoGI18n.t("질문을 삭제했어요."); }
            else {
              row.is_private = !row.is_private; row.approved = false;
              card.querySelector(".qna-meta").textContent = `${row.is_private ? window.HtoGI18n.t("비밀 질문") : window.HtoGI18n.t("공개 확인 대기")} · ${M.date(row.created_at)}`;
              privacy.textContent = row.is_private ? window.HtoGI18n.t("공개 질문으로 변경") : window.HtoGI18n.t("비밀 질문으로 변경");
              feedback.textContent = row.is_private ? window.HtoGI18n.t("질문과 답변을 비공개로 바꿨어요.") : window.HtoGI18n.t("작가가 다시 확인한 뒤 공개돼요. 답변도 함께 공개될 수 있어요.");
            }
          } catch (error) { feedback.textContent = M.errorText(error); }
          finally { privacy.disabled = remove.disabled = false; }
        }
        privacy.addEventListener("click", () => {
          const message = row.is_private ? window.HtoGI18n.t("질문과 기존 답변을 공개 대상으로 바꿀까요? 작가가 확인한 뒤 함께 공개돼요.") : window.HtoGI18n.t("질문과 답변을 나와 작가만 볼 수 있게 바꿀까요?");
          if (window.confirm(message)) mutate("htog_set_question_private", { p_id: row.id, p_private: !row.is_private });
        });
        remove.addEventListener("click", () => { if (window.confirm(window.HtoGI18n.t("질문과 답변을 삭제할까요? 복구할 수 없어요."))) mutate("htog_delete_question", { p_id: row.id }); });
        actions.append(privacy, remove); card.append(actions, feedback); questions.append(card);
      }
      offset += rows.length; more.hidden = rows.length < 20;
      questionStatus.textContent = offset ? "" : window.HtoGI18n.t("아직 남긴 질문이 없어요.");
    } catch (error) { if (loadRevision === questionGeneration) questionStatus.textContent = M.errorText(error); }
    finally { if (loadRevision === questionGeneration) { loadingQuestions = false; more.disabled = false; } }
  }
  async function refresh(force = false) {
    const nextRevision = ++revision;
    try {
      await M.ready;
      const next = await M.user();
      if (nextRevision !== revision) return;
      if (!next) { clearPrivate(); return; }
      if (!force && currentId === next.id) return;
      // Clear stale private data before switching accounts.
      questions.replaceChildren(); questionGeneration++;
      viewer = next; guest.hidden = true; member.hidden = false;
      document.getElementById("member-email").textContent = next.email || "";
      const profile = await M.profile(next);
      if (nextRevision !== revision || viewer?.id !== next.id) return;
      document.getElementById("profile-name").value = profile.display_name;
      const admin = await M.isAdmin(next);
      if (nextRevision !== revision || viewer?.id !== next.id) return;
      document.getElementById("qna-admin-link").hidden = !admin;
      document.getElementById("delete-account-section").hidden = admin;
      currentId = next.id;
      await loadQuestions();
    } catch (error) { status.textContent = M.errorText(error); }
  }
  document.getElementById("my-questions-refresh").addEventListener("click", () => loadQuestions());
  more.addEventListener("click", () => loadQuestions(false));
  window.addEventListener("htog-auth-cleared", clearPrivate);
  window.addEventListener("htog-auth", () => refresh());
  if (!client) { status.textContent = window.HtoGI18n.t("회원 기능을 준비하고 있어요."); guest.querySelectorAll("button").forEach(button => { button.disabled = true; }); }
  else refresh();
  showMode(new URLSearchParams(location.search).get("mode") === "signup" ? "signup" : "login");
})();
