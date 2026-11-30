(() => {
  "use strict";
  const M = window.HtoGMembers;
  const host = document.querySelector("[data-qna]");
  if (!M || !host) return;
  const { el, checked, client } = M;
  host.lang = window.HtoGI18n.lang;
  const heading = el("div", "member-section-heading");
  const eyebrow = el("p", "member-eyebrow", "Questions, after looking");
  eyebrow.lang = "en";
  const title = el("h2", "", window.HtoGI18n.t("궁금한 이야기가 있다면"));
  title.id = "qna-title";
  host.setAttribute("aria-labelledby", title.id);
  heading.append(eyebrow, title, el("p", "member-muted", window.HtoGI18n.t("사진이나 작업에 관해 궁금했던 것을 남겨주세요.")));
  const layout = el("div", "qna-layout");
  const compose = el("div");
  const notice = el("p", "member-muted");
  const account = el("a", "member-text-link", window.HtoGI18n.t("로그인 / 회원가입 ↗"));
  account.href = "account.html";
  const form = el("form", "member-form");
  const fields = el("fieldset");
  fields.append(el("legend", "member-sr-only", window.HtoGI18n.t("질문 작성")));
  const titleLabel = el("label", "", window.HtoGI18n.t("제목")); titleLabel.htmlFor = "question-title";
  const subject = el("input");
  Object.assign(subject, { id: "question-title", name: "title", maxLength: 100, required: true, placeholder: window.HtoGI18n.t("어떤 이야기가 궁금한가요?") });
  const bodyLabel = el("label", "", window.HtoGI18n.t("질문")); bodyLabel.htmlFor = "question-body";
  const body = el("textarea");
  Object.assign(body, { id: "question-body", name: "body", minLength: 5, maxLength: 3000, required: true, rows: 6, placeholder: window.HtoGI18n.t("궁금했던 것을 편하게 적어주세요.") });
  const visibility = el("label", "member-check");
  const privateBox = el("input"); Object.assign(privateBox, { type: "checkbox", name: "private" });
  visibility.append(privateBox, el("span", "", window.HtoGI18n.t("나와 작가만 보기")));
  const visibilityNote = el("p", "member-small", window.HtoGI18n.t("공개 질문은 작가가 확인한 뒤 별명과 함께 공개됩니다."));
  privateBox.addEventListener("change", () => {
    visibilityNote.textContent = privateBox.checked ? window.HtoGI18n.t("질문과 답변은 나와 작가만 볼 수 있어요. 공개 목록에는 표시되지 않아요.") : window.HtoGI18n.t("공개 질문은 작가가 확인한 뒤 별명과 함께 공개됩니다.");
  });
  const trap = el("input", "member-trap");
  Object.assign(trap, { name: "website", tabIndex: -1, autoComplete: "off" });
  trap.setAttribute("aria-hidden", "true");
  trap.setAttribute("aria-label", "Leave this field empty");
  const submit = el("button", "member-button", window.HtoGI18n.t("질문 남기기 ↗")); submit.type = "submit";
  fields.append(titleLabel, subject, bodyLabel, body, visibility, visibilityNote, trap, submit);
  const status = el("p", "member-status"); status.setAttribute("role", "status");
  const privacy = el("a", "member-small member-text-link", window.HtoGI18n.t("개인정보 안내")); privacy.href = "member-privacy.html";
  form.append(fields, status, privacy);
  compose.append(notice, account, form);
  const publicArea = el("div");
  publicArea.append(el("h3", "qna-list-title", window.HtoGI18n.t("함께 나누는 질문")));
  const list = el("div", "qna-list");
  const listStatus = el("p", "member-muted", window.HtoGI18n.t("질문을 불러오고 있어요."));
  listStatus.setAttribute("role", "status");
  const more = el("button", "member-text-button", window.HtoGI18n.t("이전 질문 더 보기 ↓")); more.type = "button"; more.hidden = true;
  publicArea.append(list, listStatus, more);
  layout.append(compose, publicArea); host.append(heading, layout);
  let viewer = null;
  let offset = 0;
  let busy = false;
  let sending = false;
  let authRevision = 0;
  let lastSent = 0;
  const openedAt = Date.now();
  async function refreshUser() {
    const revision = ++authRevision;
    fields.disabled = true;
    try {
      await M.ready;
      const next = await M.user();
      if (revision !== authRevision) return;
      viewer = next;
      notice.textContent = viewer ? window.HtoGI18n.t("가입한 별명으로 질문을 남겨요. 답변은 ‘내 계정’에서 확인할 수 있어요.") : window.HtoGI18n.t("질문을 남기려면 로그인해주세요. 공개된 질문과 답변은 누구나 읽을 수 있어요.");
      account.textContent = viewer ? window.HtoGI18n.t("내 질문과 계정 보기 ↗") : window.HtoGI18n.t("로그인 / 회원가입 ↗");
      if (viewer) {
        await M.profile(viewer);
        if (revision !== authRevision) return;
        fields.disabled = false;
      }
    } catch (error) { status.textContent = M.errorText(error); }
  }
  async function load() {
    if (busy || !client) return;
    busy = true; more.disabled = true;
    try {
      const rows = await checked(client.from("htog_questions")
        .select("id,display_name,title,body,answer,created_at,answered_at")
        .eq("is_private", false).eq("approved", true)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 9));
      for (const row of rows) {
        const entry = el("details", "qna-entry");
        const summary = el("summary");
        summary.append(el("span", "qna-question-title", row.title), el("span", "qna-meta", `${row.display_name} · ${M.date(row.created_at)}${row.answer ? window.HtoGI18n.t(" · 답변 완료") : ""}`));
        entry.append(summary, el("p", "member-body", row.body));
        if (row.answer) {
          const reply = el("div", "qna-answer");
          reply.append(el("span", "qna-meta", window.HtoGI18n.t("동훈 · 작가")), el("p", "member-body", row.answer));
          entry.append(reply);
        }
        list.append(entry);
      }
      offset += rows.length;
      listStatus.textContent = offset ? "" : window.HtoGI18n.t("아직 공개된 질문이 없어요. 궁금했던 이야기를 건네주세요.");
      more.hidden = rows.length < 10; more.textContent = window.HtoGI18n.t("이전 질문 더 보기 ↓");
    } catch (error) {
      listStatus.textContent = M.errorText(error); more.textContent = window.HtoGI18n.t("다시 불러오기 ↻"); more.hidden = false;
    } finally { busy = false; more.disabled = false; }
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || !viewer || !form.reportValidity()) return;
    if (trap.value || Date.now() - openedAt < 2000) { status.textContent = window.HtoGI18n.t("잠시 후 다시 시도해주세요."); return; }
    if (lastSent && Date.now() - lastSent < 60000) { status.textContent = window.HtoGI18n.t("질문은 1분 간격으로 남길 수 있어요."); return; }
    if (!subject.value.trim() || body.value.trim().length < 5) { status.textContent = window.HtoGI18n.t("제목과 다섯 글자 이상의 질문을 적어주세요."); return; }
    const confirmedPrivate = privateBox.checked;
    sending = true; submit.disabled = true; form.setAttribute("aria-busy", "true"); status.textContent = window.HtoGI18n.t("질문을 보내고 있어요…");
    try {
      await checked(client.rpc("htog_ask_question", { p_title: subject.value.trim(), p_body: body.value.trim(), p_private: confirmedPrivate }));
      lastSent = Date.now(); subject.value = ""; body.value = "";
      status.textContent = confirmedPrivate ? window.HtoGI18n.t("비밀 질문을 받았어요. ‘내 계정’에서 질문과 답변을 확인해주세요.") : window.HtoGI18n.t("질문을 받았어요. 작가가 확인한 뒤 공개돼요. ‘내 계정’에서는 지금 확인할 수 있어요.");
    } catch (error) { status.textContent = M.errorText(error); }
    finally { sending = false; submit.disabled = false; form.removeAttribute("aria-busy"); }
  });
  more.addEventListener("click", load);
  window.addEventListener("htog-auth", refreshUser);
  window.addEventListener("htog-auth-cleared", () => { authRevision++; viewer = null; fields.disabled = true; });
  if (!client) { fields.disabled = true; status.textContent = listStatus.textContent = window.HtoGI18n.t("이야기를 나눌 공간을 준비하고 있어요."); }
  else { refreshUser(); M.ready.then(load).catch(error => { listStatus.textContent = M.errorText(error); }); }
})();
