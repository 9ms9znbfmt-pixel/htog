(() => {
  "use strict";
  const storageKey = "htog-language";
  const choices = new Set(["ko", "en"]);
  const params = new URLSearchParams(location.search);
  let stored = null;
  try { stored = localStorage.getItem(storageKey); } catch (_) {}
  const lang = choices.has(params.get("lang")) ? params.get("lang") : (choices.has(stored) ? stored : "ko");
  try { localStorage.setItem(storageKey, lang); } catch (_) {}
  const normalize = value => String(value).replace(/\s+/g, " ").trim();
  const entries = window.HTOG_TRANSLATIONS || [];
  const dictionary = new Map();
  for (const [ko, en] of entries) {
    const pair = { ko, en };
    dictionary.set(normalize(ko), pair);
    if (!dictionary.has(normalize(en))) dictionary.set(normalize(en), pair);
  }
  function t(source) {
    const pair = dictionary.get(normalize(source));
    return pair ? pair[lang] : source;
  }
  window.HtoGI18n = Object.freeze({
    lang, locale: lang === "en" ? "en-GB" : "ko-KR", t,
    questionCount: count => lang === "en" ? `${count} question${count === 1 ? "" : "s"} loaded.` : `${count}개의 질문을 불러왔어요.`
  });
  document.documentElement.lang = lang;
  // Static HTML only. Dynamic user posts are never scanned or translated.
  const excluded = "script,style,noscript,textarea,.image-caption,.series-photographs,[data-no-translate]";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  for (const node of textNodes) {
    if (node.parentElement?.closest(excluded)) continue;
    const source = normalize(node.data);
    if (!dictionary.has(source)) continue;
    const leading = node.data.match(/^\s*/)[0];
    const trailing = node.data.match(/\s*$/)[0];
    node.data = leading + t(source) + trailing;
  }
  for (const element of document.querySelectorAll("[placeholder],[aria-label],[title]")) {
    for (const attr of ["placeholder", "aria-label", "title"]) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, t(element.getAttribute(attr)));
    }
  }
  for (const element of document.querySelectorAll('[lang="ko"]')) {
    if (!element.closest(".language-switch")) element.lang = lang;
  }
  // About's old two-file URLs continue to work; one global selector controls both.
  document.querySelectorAll(".about-topline .language-switch").forEach(node => node.remove());
  const nav = document.querySelector(".header nav");
  if (nav) {
    if (!nav.querySelector("[data-member-link]")) {
      const account = document.createElement("a");
      account.href = "account.html";
      account.textContent = t("로그인 / 내 계정");
      account.setAttribute("data-member-link", "");
      nav.append(account);
    }
    const group = document.createElement("span");
    group.className = "site-language";
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", lang === "en" ? "Language" : "언어 선택");
    for (const [value, label] of [["en", "EN"], ["ko", "KR"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.lang = value;
      button.setAttribute("aria-pressed", String(lang === value));
      button.setAttribute("aria-label", value === "en" ? "English" : "한국어");
      button.dataset.language = value;
      button.addEventListener("click", () => switchTo(value));
      group.append(button);
    }
    nav.append(group);
  }
  // Query parameters also preserve the selection if browser storage is unavailable.
  for (const link of document.querySelectorAll("a[href]")) {
    if (link.getAttribute("href").startsWith("#")) continue;
    const target = new URL(link.getAttribute("href"), location.href);
    if (target.origin !== location.origin || !target.pathname.endsWith(".html")) continue;
    target.searchParams.set("lang", lang);
    link.href = target.pathname.split("/").pop() + target.search + target.hash;
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || link.getAttribute("href").startsWith("#")) return;
    const target = new URL(link.href, location.href);
    if (target.origin !== location.origin || !target.pathname.endsWith(".html")) return;
    target.searchParams.set("lang", lang);
    link.href = target.href;
  }, true);
  let dirty = false;
  document.addEventListener("input", event => {
    if (event.target.matches("input,textarea")) dirty = true;
  });
  function switchTo(next) {
    if (next === lang) return;
    const changed = dirty && [...document.querySelectorAll("input:not([type=password]),textarea")].some(field => field.value.trim());
    if (changed && !window.confirm(lang === "en" ? "Changing language reloads this page. Unsaved text may be lost. Continue?" : "언어를 바꾸면 페이지가 새로 열려 작성 중인 글이 사라질 수 있어요. 변경할까요?")) return;
    try { localStorage.setItem(storageKey, next); } catch (_) {}
    const nextURL = new URL(location.href);
    nextURL.searchParams.set("lang", next);
    location.assign(nextURL.href);
  }
})();
