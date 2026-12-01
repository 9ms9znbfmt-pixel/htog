(() => {
  "use strict";
  const M = window.HtoGMembers;
  const { client, el, checked } = M;
  const status = document.getElementById("qna-admin-status");
  const panel = document.getElementById("qna-admin-panel");
  const list = document.getElementById("qna-admin-list");
  const more = document.getElementById("qna-admin-more");
  const filter = document.getElementById("qna-admin-filter");
  let viewer = null;
  let authRevision = 0;
  let generation = 0;
  let offset = 0;
  let loading = false;
  function clear() { viewer = null; generation++; panel.hidden = true; list.replaceChildren(); loading = false; }
  function render(row, expected) {
    const card = el("article", "qna-my-entry");
    const badge = el("p", "qna-meta", `${row.is_private ? window.HtoGI18n.t("🔒 비밀 질문") : window.HtoGI18n.t("공개 질문")} · ${row.approved ? window.HtoGI18n.t("확인 완료") : window.HtoGI18n.t("확인 대기")} · ${row.display_name} · ${M.date(row.created_at)}`);
    const answer = el("textarea"); Object.assign(answer, { id: `answer-${row.id}`, maxLength: 5000, rows: 5, value: row.answer || "" });
    const label = el("label", "", window.HtoGI18n.t("작가 답변")); label.htmlFor = answer.id;
    const hint = el("p", "member-small", row.is_private ? window.HtoGI18n.t("비밀 질문입니다. 확인 상태와 관계없이 작성자와 관리자만 질문과 답변을 볼 수 있어요.") : window.HtoGI18n.t("공개를 승인하면 질문과 답변이 함께 공개됩니다. 보류 상태의 답변도 작성자에게는 보여요."));
    const actions = el("div", "member-actions");
    const save = el("button", "member-button", window.HtoGI18n.t("답변 저장"));
    const approve = el("button", "member-text-button", row.is_private ? (row.approved ? window.HtoGI18n.t("확인 대기로") : window.HtoGI18n.t("확인 완료")) : (row.approved ? window.HtoGI18n.t("공개 보류") : window.HtoGI18n.t("공개 승인")));
    const remove = el("button", "member-text-button member-danger", window.HtoGI18n.t("삭제"));
    [save, approve, remove].forEach(button => { button.type = "button"; });
    const feedback = el("p", "member-status"); feedback.setAttribute("role", "status");
    async function mutate(deleting = false, toggle = false) {
      [save, approve, remove].forEach(button => { button.disabled = true; });
      const approved = toggle ? !row.approved : row.approved;
      try {
        await checked(client.rpc(deleting ? "htog_delete_question" : "htog_answer_question", deleting ? { p_id: row.id } : { p_id: row.id, p_answer: answer.value.trim(), p_approved: approved }));
        if (expected !== generation || !viewer) return;
        if (deleting) { card.remove(); status.textContent = window.HtoGI18n.t("질문을 삭제했어요."); return; }
        row.approved = approved;
        badge.textContent = `${row.is_private ? window.HtoGI18n.t("🔒 비밀 질문") : window.HtoGI18n.t("공개 질문")} · ${approved ? window.HtoGI18n.t("확인 완료") : window.HtoGI18n.t("확인 대기")} · ${row.display_name} · ${M.date(row.created_at)}`;
        approve.textContent = row.is_private ? (approved ? window.HtoGI18n.t("확인 대기로") : window.HtoGI18n.t("확인 완료")) : (approved ? window.HtoGI18n.t("공개 보류") : window.HtoGI18n.t("공개 승인"));
        feedback.textContent = row.is_private ? window.HtoGI18n.t("저장했어요. 작성자와 관리자만 볼 수 있어요.") : (approved ? window.HtoGI18n.t("질문과 답변을 공개했어요.") : window.HtoGI18n.t("저장했어요. 작성자에게만 답변이 보여요."));
      } catch (error) { feedback.textContent = M.errorText(error); }
      finally { [save, approve, remove].forEach(button => { button.disabled = false; }); }
    }
    save.addEventListener("click", () => mutate());
    approve.addEventListener("click", () => mutate(false, true));
    remove.addEventListener("click", () => { if (window.confirm(window.HtoGI18n.t("이 질문과 답변을 삭제할까요? 복구할 수 없어요."))) mutate(true); });
    actions.append(save, approve, remove);
    card.append(badge, el("h2", "", row.title), el("p", "member-body", row.body), hint, label, answer, actions, feedback); list.append(card);
  }
  async function load(reset = true) {
    if (!viewer || (loading && !reset)) return;
    if (reset) generation++;
    const expected = generation;
    loading = true; more.disabled = filter.disabled = true;
    document.getElementById("qna-admin-refresh").disabled = true;
    if (reset) { offset = 0; list.replaceChildren(); }
    status.textContent = window.HtoGI18n.t("질문을 불러오고 있어요…");
    try {
      let query = client.from("htog_questions").select("*");
      if (filter.value === "pending") query = query.eq("approved", false);
      if (filter.value === "private") query = query.eq("is_private", true);
      if (filter.value === "public") query = query.eq("is_private", false);
      const rows = await checked(query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 19));
      if (expected !== generation || !viewer) return;
      rows.forEach(row => render(row, expected)); offset += rows.length;
      more.hidden = rows.length < 20;
      status.textContent = offset ? window.HtoGI18n.questionCount(offset) : window.HtoGI18n.t("해당하는 질문이 없어요.");
    } catch (error) { if (expected === generation) status.textContent = M.errorText(error); }
    finally { if (expected === generation) { loading = false; more.disabled = filter.disabled = false; document.getElementById("qna-admin-refresh").disabled = false; } }
  }
  async function refresh() {
    const revision = ++authRevision;
    try {
      await M.ready;
      const next = await M.user();
      if (revision !== authRevision) return;
      if (!next) { clear(); status.textContent = window.HtoGI18n.t("관리자 계정으로 로그인해주세요."); return; }
      if (viewer && viewer.id !== next.id) clear();
      const allowed = await M.isAdmin(next);
      if (revision !== authRevision) return;
      if (!allowed) { clear(); status.textContent = window.HtoGI18n.t("관리자만 사용할 수 있어요."); return; }
      if (viewer?.id === next.id) return;
      clear();
      viewer = next; panel.hidden = false; await load();
    } catch (error) { status.textContent = M.errorText(error); }
  }
  filter.addEventListener("change", () => load());
  document.getElementById("qna-admin-refresh").addEventListener("click", () => load());
  more.addEventListener("click", () => load(false));
  window.addEventListener("htog-auth-cleared", () => { authRevision++; clear(); });
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  window.addEventListener("htog-auth", event => { if (event.detail !== "TOKEN_REFRESHED") refresh(); });
  refresh();
})();
