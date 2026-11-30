(() => {
  "use strict";
  if (window.HtoGEaster) return;
  const config = window.HTOG_EASTER || {};
  const en = window.HtoGI18n?.lang === "en" || document.documentElement.lang === "en";
  const label = (ko, english) => en ? english : ko;
  const assetRoot = new URL(".", document.currentScript?.src || location.href);
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = new URL("easter.css?v=20261130-1", assetRoot).href;
  document.head.append(style);

  const dialog = document.createElement("dialog");
  dialog.className = "egg-dialog";
  dialog.setAttribute("aria-labelledby", "egg-title");
  const inner = document.createElement("div");
  inner.className = "egg-inner";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "egg-close";
  close.textContent = "×";
  close.setAttribute("aria-label", label("닫기", "Close"));
  const image = document.createElement("img");
  image.className = "egg-image";
  image.decoding = "async";
  const title = document.createElement("p");
  title.id = "egg-title";
  title.className = "egg-title";
  const text = document.createElement("p");
  text.className = "egg-text";
  const failure = document.createElement("p");
  failure.className = "egg-text";
  failure.hidden = true;
  failure.setAttribute("role", "status");
  failure.textContent = label("사진이 잠시 자리를 비웠어요.", "This photograph is away for a moment.");
  inner.append(close, image, title, text, failure);
  dialog.append(inner);
  document.body.append(dialog);
  let previousFocus = null;
  let previousOverflow = "";
  let active = null;
  image.addEventListener("error", () => { image.hidden = true; failure.hidden = false; });
  function open(key) {
    const entry = config[key];
    if (!entry || dialog.open || document.querySelector("dialog[open],.viewer.is-open")) return;
    active = key;
    previousFocus = document.activeElement;
    previousOverflow = document.documentElement.style.overflow;
    image.hidden = false;
    failure.hidden = true;
    image.alt = entry.title || "";
    image.src = new URL(entry.src, assetRoot).href;
    title.textContent = entry.title || "";
    text.textContent = entry[en ? "en" : "ko"] || "";
    dialog.dataset.effect = key === "shutter" ? "shutter" : "quiet";
    dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    close.focus();
  }
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => {
    document.documentElement.style.overflow = previousOverflow;
    previousFocus?.focus(); active = null;
  });
  // A small full stop at the end of the footer sentence.
  const tagline = document.querySelector(".footer > p");
  if (tagline) {
    tagline.textContent = tagline.textContent.trim().replace(/\.$/, "");
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "egg-dot";
    dot.textContent = ".";
    dot.setAttribute("aria-label", label("조금 더 바라보기", "Look a little further"));
    dot.addEventListener("click", () => open("footer"));
    tagline.append(dot);
  }
  // Five quick taps; a single tap still follows the home link after a short delay.
  const brand = document.querySelector(".header > .brand");
  let taps = 0;
  let lastTap = 0;
  let navigate;
  brand?.addEventListener("click", event => {
    if (event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    clearTimeout(navigate);
    const now = Date.now();
    taps = now - lastTap < 700 ? taps + 1 : 1;
    lastTap = now;
    if (taps >= 5) { taps = 0; open("shutter"); return; }
    navigate = setTimeout(() => { taps = 0; location.assign(brand.href); }, 450);
  });
  // Keep the original photograph count and order. The extra frame opens outside it.
  document.querySelectorAll(".photo-track").forEach(track => {
    const section = track.closest("section");
    const count = section?.querySelector(".slide-count");
    const next = section?.querySelector(".slide-buttons button:last-child");
    if (!count || !next) return;
    const atEnd = () => {
      const numbers = count.textContent.match(/\d+/g)?.map(Number);
      return numbers?.length === 2 && numbers[0] === numbers[1] && numbers[1] > 0;
    };
    const sync = () => { if (atEnd() && next.disabled) next.disabled = false; };
    const observer = new MutationObserver(sync);
    observer.observe(count, { childList: true, characterData: true, subtree: true });
    observer.observe(next, { attributes: true, attributeFilter: ["disabled"] });
    next.addEventListener("click", event => {
      if (!atEnd()) return;
      event.preventDefault(); event.stopImmediatePropagation(); open("lastFrame");
    }, true);
    track.addEventListener("keydown", event => {
      if (event.target === track && event.key === "ArrowRight" && atEnd()) {
        event.preventDefault(); event.stopImmediatePropagation(); open("lastFrame");
      }
    }, true);
    let touch = null;
    track.addEventListener("touchstart", event => {
      const point = event.touches[0];
      touch = point && atEnd() ? { x: point.clientX, y: point.clientY } : null;
    }, { passive: true });
    track.addEventListener("touchend", event => {
      const point = event.changedTouches[0];
      if (touch && point && atEnd() && touch.x - point.clientX > 70 && Math.abs(touch.y - point.clientY) < 45) open("lastFrame");
      touch = null;
    }, { passive: true });
    track.addEventListener("touchcancel", () => { touch = null; }, { passive: true });
    sync();
  });
  window.addEventListener("pagehide", () => clearTimeout(navigate));
  window.HtoGEaster = Object.freeze({ open });
})();
