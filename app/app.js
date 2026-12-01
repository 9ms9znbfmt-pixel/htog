(() => {
  "use strict";
  const M = window.HtoGMembers;
  const db = M.client;
  const root = document.getElementById("content");
  const status = document.getElementById("status");
  const viewer = document.getElementById("viewer");
  let user = null;
  let admin = false;
  let series = [];
  let routeVersion = 0;
  let currentPhotos = [];
  let currentIndex = 0;
  let registration;
  let authId;
  let readyData = false;
  let identityError = null;
  const $ = (selector, parent = root) => parent.querySelector(selector);
  const node = M.el;
  const checked = M.checked;
  const safeSrc = (src) => {
    try {
      const url = new URL(src, location.origin);
      return url.protocol === "https:" || url.origin === location.origin
        ? url.href
        : "";
    } catch {
      return "";
    }
  };
  function tell(text) {
    status.textContent = text;
    clearTimeout(tell.timer);
    tell.timer = setTimeout(() => {
      status.textContent = "";
    }, 7000);
  }
  async function accountRead(label, request) {
    try {
      return await request;
    } catch (cause) {
      // Display only a short error code; never expose server messages or tokens.
      const error = new Error("Account data unavailable");
      error.htogStage = label;
      const code = String(cause?.code || cause?.status || "UNKNOWN");
      error.htogCode = /^[A-Za-z0-9_-]{1,48}$/.test(code) ? code : "UNKNOWN";
      throw error;
    }
  }
  function accountErrorText(error) {
    return `로그인 상태는 유지되고 있어요. ${error.htogStage} 정보를 불러오지 못했어요. (코드: ${error.htogCode})`;
  }
  async function signIn(email, password) {
    try {
      return await checked(db.auth.signInWithPassword({ email, password }));
    } catch (cause) {
      const error = new Error(M.errorText(cause));
      const code = String(cause?.code || cause?.status || "UNKNOWN");
      error.htogLoginCode = /^[A-Za-z0-9_-]{1,48}$/.test(code)
        ? code
        : "UNKNOWN";
      throw error;
    }
  }
  function fail(error) {
    if (error?.htogLoginCode) {
      tell(`${error.message} (로그인 코드: ${error.htogLoginCode})`);
      return;
    }
    if (error?.htogStage) {
      tell(accountErrorText(error));
      return;
    }
    if (/HTOG_DEVICE_LIMIT/.test(error.message || "")) {
      tell("알림 기기는 계정당 20개까지 등록할 수 있어요.");
      return;
    }
    tell(
      /HTOG_SERIES_DRAFT/.test(error.message || "")
        ? "시리즈를 먼저 공개해주세요."
        : M.errorText(error),
    );
  }
  function image(photo) {
    const img = node("img");
    img.src = safeSrc(photo.src);
    img.alt = photo.alt || photo.title || "";
    img.loading = "lazy";
    img.decoding = "async";
    return img;
  }
  function heading(kicker, title, description) {
    root.append(node("p", "eyebrow", kicker), node("h1", "", title));
    if (description) root.append(node("p", "intro muted", description));
  }
  function link(text, href) {
    const a = node("a", "link", text);
    a.href = href;
    return a;
  }
  function action(text, callback) {
    const button = node("button", "", text);
    button.type = "button";
    button.onclick = async () => {
      button.disabled = true;
      try {
        await callback();
      } catch (error) {
        fail(error);
      } finally {
        button.disabled = false;
      }
    };
    return button;
  }
  function field(form, title, name, type = "text", required = true) {
    const label = node("label", "", title);
    const input = node(type === "textarea" ? "textarea" : "input");
    input.name = name;
    input.id = `field-${name}`;
    label.htmlFor = input.id;
    if (type !== "textarea") input.type = type;
    input.required = required;
    form.append(label, input);
    return input;
  }
  function formSubmit(form, text, callback) {
    const button = node("button", "", text);
    button.type = "submit";
    form.append(button);
    form.onsubmit = async (event) => {
      event.preventDefault();
      button.disabled = true;
      try {
        await callback(new FormData(form));
      } catch (error) {
        fail(error);
      } finally {
        button.disabled = false;
      }
    };
  }
  async function loadSeries() {
    try {
      const rows = await checked(
        db
          .from("htog_app_series")
          .select("*")
          .eq("published", true)
          .order("position"),
      );
      const photos = await checked(
        db
          .from("htog_app_photos")
          .select("*")
          .eq("published", true)
          .order("position")
          .order("id"),
      );
      series = rows.map((row) => ({
        ...row,
        photos: photos.filter((p) => p.series_id === row.id),
      }));
      readyData = true;
    } catch {
      series = window.HTOG_SEED.map((s) => ({
        ...s,
        description_ko: s.description,
      }));
      readyData = false;
    }
  }
  function grid(photos) {
    const box = node("div", "grid single");
    photos.forEach((p, index) => {
      const button = node("button", "photo");
      button.append(image(p), node("p", "caption", p.title || "Untitled"));
      button.onclick = () => openViewer(photos, index);
      box.append(button);
    });
    return box;
  }
  function openViewer(photos, index) {
    currentPhotos = photos;
    currentIndex = index;
    paintViewer();
    if (!viewer.open) viewer.showModal();
  }
  function paintViewer() {
    const photo = currentPhotos[currentIndex];
    viewer.querySelector("img").src = safeSrc(photo.src);
    viewer.querySelector("img").alt = photo.alt || photo.title || "";
    viewer.querySelector("p").textContent =
      `${photo.title || ""} · ${currentIndex + 1} / ${currentPhotos.length}`;
    document.getElementById("prev").disabled = currentIndex === 0;
    document.getElementById("next").disabled =
      currentIndex === currentPhotos.length - 1;
  }
  document.getElementById("close-viewer").onclick = () => viewer.close();
  document.getElementById("prev").onclick = () => {
    if (currentIndex > 0) {
      currentIndex--;
      paintViewer();
    }
  };
  document.getElementById("next").onclick = () => {
    if (currentIndex < currentPhotos.length - 1) {
      currentIndex++;
      paintViewer();
    }
  };
  viewer.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") document.getElementById("prev").click();
    if (event.key === "ArrowRight") document.getElementById("next").click();
  });
  function photosPage() {
    heading(
      "Light, shadow and distance",
      "What remains,\na little closer.",
      "사진을 보고, 이야기를 남기고, 다시 찾아오는 곳.",
    );
    const hero = node("div", "hero");
    hero.append(
      image({ src: "/media/main.JPG", title: "Pain is Longer" }),
      node("p", "caption", "Pain is Longer · Leica M10"),
    );
    root.append(hero);
    for (const s of series) {
      const row = node("div", "row panel");
      row.append(
        node("h2", "", s.title),
        link("사진 보기 →", "#series/" + s.id),
      );
      root.append(row, grid(s.photos.slice(0, 2)));
    }
  }
  function seriesPage() {
    heading("Selected series", "A collection of moments.");
    const box = node("div", "grid");
    for (const s of series) {
      const card = node("a", "series-card");
      card.href = "#series/" + s.id;
      if (s.photos[0])
        card.append(
          image({ ...s.photos[0], src: s.cover_src || s.photos[0].src }),
        );
      card.append(
        node("h3", "", s.title),
        node("p", "muted", `${s.photos.length} photographs`),
      );
      box.append(card);
    }
    root.append(box);
  }
  async function detailPage(id, version) {
    const s = series.find((x) => x.id === id);
    if (!s) {
      heading("Series", "아직 공개되지 않은 시리즈예요.");
      return;
    }
    heading("Selected photographs", s.title, s.description_ko || s.description);
    root.append(grid(s.photos));
    const section = node("section", "panel");
    section.append(
      node("h2", "", "After looking,"),
      node("p", "muted", "이 장면 뒤에 남은 생각을 들려주세요."),
    );
    root.append(section);
    if (user) {
      const form = node("form");
      const body = field(form, "남기고 싶은 이야기", "body", "textarea");
      body.minLength = 2;
      body.maxLength = 1000;
      formSubmit(form, "이야기 남기기", async (fd) => {
        const profile = await M.profile(user);
        await checked(
          db.rpc("htog_submit_comment", {
            p_series: id,
            p_name: profile.display_name,
            p_body: fd.get("body"),
          }),
        );
        form.reset();
        tell(
          "이야기를 남겼어요. 확인 후 공개되며, 답글은 알림함에서 알려드릴게요.",
        );
      });
      section.append(form);
    } else section.append(link("로그인하고 이야기 남기기 →", "#me"));
    try {
      const comments = await checked(
        db
          .from("htog_comments")
          .select("id,name,body,reply,created_at,approved")
          .eq("series", id)
          .eq("approved", true)
          .order("created_at", { ascending: false })
          .limit(100),
      );
      if (version !== routeVersion) return;
      for (const c of comments) {
        const entry = node("article", "entry");
        entry.append(node("small", "", c.name), node("p", "", c.body));
        if (c.reply) entry.append(node("p", "reply", c.reply));
        section.append(entry);
      }
    } catch {
      section.append(node("p", "muted", "지금은 이야기를 불러올 수 없어요."));
    }
  }
  const eventText = {
    photos: "새로운 사진이 등록됐어요.",
    series: "새로운 시리즈가 열렸어요.",
    answer: "남긴 질문에 답장이 도착했어요.",
    reply: "남긴 이야기에 답글이 도착했어요.",
    question: "새로운 질문이 도착했어요.",
    comment: "확인을 기다리는 이야기가 있어요.",
  };
  async function notificationsPage(version) {
    heading(
      "Letters & updates",
      "A little note for you.",
      "새 작업 소식과 나에게 온 답장을 모았어요.",
    );
    root.append(action("새 소식 불러오기", render));
    if (!user) root.append(link("로그인하고 내 답장도 확인하기 →", "#me"));
    const events = await checked(
      db
        .from("htog_app_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    );
    const reads = user
      ? await checked(
          db.from("htog_app_reads").select("event_id").eq("user_id", user.id),
        )
      : [];
    if (version !== routeVersion) return;
    const seen = new Set(reads.map((r) => r.event_id));
    document.getElementById("badge").textContent = user
      ? String(events.filter((e) => !seen.has(e.id)).length || "")
      : "";
    if (!events.length)
      root.append(node("p", "muted", "아직 도착한 소식이 없어요."));
    for (const e of events) {
      const entry = node(
        "article",
        "entry" + (user && !seen.has(e.id) ? " unread" : ""),
      );
      const target =
        e.audience === "admins"
          ? e.kind === "question"
            ? "/qna-admin.html"
            : "/comments-admin.html"
          : ["answer", "reply"].includes(e.kind)
            ? "#me"
            : "#series/" + (e.series_id || e.entity_id);
      const a = link(eventText[e.kind] || "새로운 소식", target);
      a.onclick = async (event) => {
        if (user) {
          event.preventDefault();
          try {
            await checked(
              db
                .from("htog_app_reads")
                .upsert(
                  { user_id: user.id, event_id: e.id },
                  { onConflict: "user_id,event_id", ignoreDuplicates: true },
                ),
            );
            entry.classList.remove("unread");
            location.href = target;
          } catch (error) {
            fail(error);
          }
        }
      };
      entry.append(
        node("small", "", M.date(e.created_at)),
        node("p", "", ""),
        a,
      );
      root.append(entry);
    }
  }
  async function detachPush() {
    const reg =
      registration || (await navigator.serviceWorker?.getRegistration("/app/"));
    const subscription = await reg?.pushManager?.getSubscription();
    if (!subscription) return;
    await subscription.unsubscribe();
    if (user)
      await checked(
        db
          .from("htog_app_push")
          .delete()
          .eq("endpoint", subscription.endpoint)
          .eq("user_id", user.id),
      );
  }
  function keyBytes(key) {
    const padded =
      key.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (key.length % 4)) % 4);
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  }
  async function enablePush() {
    if (!user) {
      tell("로그인한 뒤 알림을 켤 수 있어요.");
      return;
    }
    if (!("PushManager" in window) || !("Notification" in window)) {
      tell(
        "아이폰은 Safari에서 홈 화면에 추가한 HtoG 앱을 열어주세요. 지원되지 않는 환경에서는 알림함을 이용할 수 있어요.",
      );
      return;
    }
    if (!window.HTOG_APP.vapidPublicKey) {
      tell(
        "푸시 알림 서버를 준비 중이에요. 지금은 앱의 알림함에서 소식을 확인해주세요.",
      );
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      tell("알림이 허용되지 않았어요. 기기의 알림 설정을 확인해주세요.");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const subscription =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(window.HTOG_APP.vapidPublicKey),
      }));
    const json = subscription.toJSON();
    await checked(
      db.rpc("htog_app_subscribe", {
        p_endpoint: json.endpoint,
        p_p256dh: json.keys.p256dh,
        p_auth: json.keys.auth,
        p_language: "ko",
      }),
    );
    tell("이 기기에서 HtoG 알림을 받을게요.");
  }
  async function mePage(version) {
    heading(
      "Your space",
      user ? "Good to see you again." : "Come a little closer.",
    );
    if (!user) {
      const form = node("form");
      const email = field(form, "이메일", "email", "email");
      email.autocomplete = "username";
      const password = field(form, "비밀번호", "password", "password");
      password.autocomplete = "current-password";
      formSubmit(form, "로그인", async (fd) => {
        await signIn(String(fd.get("email") || "").trim(), fd.get("password"));
        await refreshIdentity();
        await render();
      });
      root.append(
        form,
        node("p", "muted", "기존 HtoG 계정으로 로그인할 수 있어요."),
        link("회원가입 · 비밀번호 찾기 →", "/account.html"),
      );
      root.append(
        node(
          "p",
          "muted",
          "설치: 아이폰 Safari의 공유 → 홈 화면에 추가. Android·데스크톱은 브라우저의 앱 설치 메뉴를 사용해주세요.",
        ),
      );
      return;
    }
    const me = user;
    root.append(node("p", "muted", me.email || ""));
    const actions = node("div", "actions");
    actions.append(
      link("계정 관리", "/account.html"),
      action("로그아웃", async () => {
        // Unsubscribe before sign-out so this device cannot retain private pushes.
        await detachPush();
        await checked(db.auth.signOut({ scope: "local" }));
        user = null;
        admin = false;
        await render();
      }),
    );
    root.append(actions);
    if (identityError) {
      root.append(
        node("p", "muted", accountErrorText(identityError)),
        action("권한 다시 확인", async () => {
          await refreshIdentity();
          await render();
        }),
      );
    }
    const profile = await accountRead("프로필", M.profile(me));
    const prefs = (await accountRead(
      "알림 설정",
      checked(
        db
          .from("htog_app_preferences")
          .select("*")
          .eq("user_id", me.id)
          .maybeSingle(),
      ),
    )) || { news: false, reply_email: false, moderation: true };
    const questions = await accountRead(
      "내 질문",
      checked(
        db
          .from("htog_questions")
          .select("*")
          .eq("author_id", me.id)
          .order("created_at", { ascending: false })
          .limit(100),
      ),
    );
    const comments = await accountRead(
      "내 댓글",
      checked(
        db
          .from("htog_comments")
          .select("id,body,reply,series,approved")
          .eq("user_id", me.id)
          .order("created_at", { ascending: false })
          .limit(100),
      ),
    );
    if (version !== routeVersion) return;
    root.append(node("p", "muted", profile.display_name + " · " + me.email));
    const settings = node("section", "panel");
    settings.append(node("h2", "", "알림 설정"));
    const prefForm = node("form");
    for (const [key, text] of [
      ["reply_email", "내 질문·댓글 답장을 이메일로 받기"],
      ["answers", "내 질문·댓글 답장을 푸시로 받기"],
      ["news", "새 사진·시리즈 소식을 푸시로 받기"],
      ...(admin
        ? [["moderation", "새 질문·댓글 확인 요청을 푸시로 받기"]]
        : []),
    ]) {
      const label = node("label");
      const input = node("input");
      input.type = "checkbox";
      input.name = key;
      input.checked = prefs[key];
      label.append(input, document.createTextNode(" " + text));
      prefForm.append(label);
    }
    formSubmit(prefForm, "알림 종류 저장", async (fd) => {
      await checked(
        db.rpc("htog_set_notification_preferences_v2", {
          p_news: fd.has("news"),
          p_reply_email: fd.has("reply_email"),
          p_answers: fd.has("answers"),
          p_moderation: admin && fd.has("moderation"),
        }),
      );
      tell("알림 설정을 저장했어요.");
    });
    settings.append(
      node(
        "p",
        "muted",
        "이메일은 가입한 주소로 답장 도착 안내만 보내요. 글 내용은 메일에 담지 않아요. 앱을 설치하지 않아도 받을 수 있어요.",
      ),
      link("알림 개인정보 안내", "/app/notification-privacy.html"),
      prefForm,
      node(
        "p",
        "muted",
        "푸시는 이 기기에서 별도로 허용해주세요. 아이폰은 홈 화면에 추가한 앱에서 켤 수 있어요.",
      ),
      action("이 기기 알림 켜기", enablePush),
      action("이 기기 알림 끄기", async () => {
        await detachPush();
        tell("이 기기 알림을 껐어요.");
      }),
    );
    root.append(settings);
    const ask = node("details");
    ask.append(node("summary", "", "나누고 싶은 이야기, 질문 남기기"));
    const form = node("form");
    field(form, "제목", "title").maxLength = 100;
    const body = field(form, "이야기", "body", "textarea");
    body.minLength = 5;
    body.maxLength = 3000;
    const privateLabel = node("label");
    const privateInput = node("input");
    privateInput.type = "checkbox";
    privateInput.name = "private";
    privateInput.checked = true;
    privateLabel.append(
      privateInput,
      document.createTextNode(" 나와 HtoG만 읽는 비밀글"),
    );
    form.append(
      privateLabel,
      node(
        "p",
        "muted",
        "비밀글을 해제하면 확인 후 공개될 수 있어요. 답장 이메일은 위의 알림 설정에서 켤 수 있어요.",
      ),
    );
    formSubmit(form, "이야기 보내기", async (fd) => {
      await checked(
        db.rpc("htog_ask_question", {
          p_title: fd.get("title"),
          p_body: fd.get("body"),
          p_private: fd.has("private"),
        }),
      );
      tell("이야기를 받았어요. 답장은 내 공간에서 확인할 수 있어요.");
      await render();
    });
    ask.append(form);
    root.append(ask, node("h2", "", "내가 남긴 이야기"));
    for (const q of questions) {
      const entry = node("article", "entry");
      entry.append(
        node(
          "small",
          "",
          q.is_private ? "비밀글" : q.approved ? "공개글" : "공개 확인 중",
        ),
        node("h3", "", q.title),
        node("p", "", q.body),
      );
      if (q.answer) entry.append(node("p", "reply", q.answer));
      root.append(entry);
    }
    for (const c of comments) {
      const entry = node("article", "entry");
      entry.append(
        link("사진 속 이야기 →", "#series/" + c.series),
        node("p", "", c.body),
      );
      if (c.reply) entry.append(node("p", "reply", c.reply));
      root.append(entry);
    }
    if (admin) {
      const panel = node("section", "panel");
      panel.append(
        node("h2", "", "Studio"),
        link("새 사진 · 시리즈 등록 →", "#studio"),
        node("p"),
        link("질문에 답장하기 →", "/qna-admin.html"),
        node("p"),
        link("댓글 확인 · 답글 →", "/comments-admin.html"),
      );
      root.append(panel);
    }
  }
  async function studioPage(version) {
    if (!admin) {
      heading("Studio", "관리자 계정으로 들어와주세요.");
      return;
    }
    heading("HtoG studio", "A new chapter.");
    const rows = await checked(
      db.from("htog_app_series").select("*").order("position"),
    );
    const drafts = await checked(
      db
        .from("htog_app_photos")
        .select("*")
        .eq("published", false)
        .order("position"),
    );
    if (version !== routeVersion) return;
    const form = node("form");
    form.append(node("h2", "", "시리즈 만들기"));
    const slug = field(form, "주소 이름 (예: seoul-at-night)", "id");
    slug.pattern = "[a-z0-9][a-z0-9-]{0,59}";
    field(form, "시리즈 제목", "title").maxLength = 120;
    field(form, "소개", "description", "textarea", false).maxLength = 3000;
    formSubmit(form, "초안 만들기", async (fd) => {
      await checked(
        db.from("htog_app_series").insert({
          id: fd.get("id"),
          title: fd.get("title"),
          description_ko: fd.get("description"),
          position: rows.length,
        }),
      );
      await render();
    });
    root.append(form);
    for (const s of rows) {
      const panel = node("section", "panel");
      panel.append(
        node("h2", "", s.title),
        node("p", "muted", s.published ? "공개 중" : "앱에 공개하기 전 초안"),
      );
      const upload = node("form");
      const files = field(
        upload,
        "사진 선택 · JPEG / PNG / WebP · 장당 10MB 이하",
        "photos",
        "file",
      );
      files.multiple = true;
      files.accept = "image/jpeg,image/png,image/webp";
      formSubmit(upload, "선택한 사진 초안에 올리기", async () => {
        const picks = [...files.files];
        if (
          picks.some(
            (f) =>
              !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
              f.size > 10485760,
          )
        ) {
          tell("JPEG·PNG·WebP 파일을 장당 10MB 이하로 골라주세요.");
          return;
        }
        const count = await checked(
          db
            .from("htog_app_photos")
            .select("position")
            .eq("series_id", s.id)
            .order("position", { ascending: false })
            .limit(1),
        );
        let position = (count[0]?.position ?? -1) + 1;
        for (const f of picks) {
          const ext = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
          }[f.type];
          const path = `${s.id}/${crypto.randomUUID()}.${ext}`;
          tell(`${f.name} 업로드 중…`);
          await checked(
            db.storage
              .from("htog-photos")
              .upload(path, f, { contentType: f.type, upsert: false }),
          );
          const src = db.storage.from("htog-photos").getPublicUrl(path)
            .data.publicUrl;
          try {
            await checked(
              db.from("htog_app_photos").insert({
                series_id: s.id,
                src,
                title: f.name.replace(/\.[^.]+$/, "").slice(0, 180),
                position: position++,
              }),
            );
          } catch (error) {
            await db.storage.from("htog-photos").remove([path]);
            throw error;
          }
        }
        tell(
          "초안에 올렸어요. 공개 버튼을 누르기 전까지 앱에 나타나지 않아요.",
        );
        await render();
      });
      panel.append(upload);
      const items = drafts.filter((p) => p.series_id === s.id);
      if (items.length) {
        const draftGrid = node("div", "grid");
        for (const p of items) {
          const card = node("div");
          card.append(
            image(p),
            node("p", "", p.title),
            action("초안 제거", async () => {
              await checked(db.from("htog_app_photos").delete().eq("id", p.id));
              const prefix = `${window.HTOG_MEMBERS.url}/storage/v1/object/public/htog-photos/`;
              if (p.src.startsWith(prefix))
                await checked(
                  db.storage
                    .from("htog-photos")
                    .remove([p.src.slice(prefix.length)]),
                );
              await render();
            }),
          );
          draftGrid.append(card);
        }
        panel.append(draftGrid);
      }
      panel.append(
        action(
          s.published
            ? `초안 ${items.length}장 공개 · 알림 1건`
            : "시리즈와 초안 공개 · 알림 1건",
          async () => {
            if (!s.published) {
              // Publish the collection and emit one announcement in one DB transaction.
              await checked(
                db.rpc("htog_app_publish_collection", {
                  p_id: s.id,
                  p_ids: items.map((p) => p.id),
                }),
              );
            } else {
              if (!items.length) {
                tell("공개할 사진 초안이 없어요.");
                return;
              }
              await checked(
                db.rpc("htog_app_publish_photos", {
                  p_series: s.id,
                  p_ids: items.map((p) => p.id),
                  p_notify: true,
                }),
              );
            }
            await loadSeries();
            tell("공개했어요. 알림함에도 소식을 남겼어요.");
            await render();
          },
        ),
      );
      root.append(panel);
    }
  }
  async function refreshIdentity() {
    await M.ready;
    user = await M.user();
    authId = user?.id || null;
    admin = false;
    identityError = null;
    try {
      admin = await accountRead("관리자 권한", M.isAdmin(user));
    } catch (error) {
      identityError = error;
    }
  }
  async function render() {
    const version = ++routeVersion;
    root.replaceChildren();
    const route = location.hash.slice(1) || "photos";
    document
      .querySelectorAll("nav a")
      .forEach((a) =>
        a.classList.toggle("active", route.split("/")[0] === a.hash.slice(1)),
      );
    try {
      if (route.startsWith("series/"))
        await detailPage(route.slice(7), version);
      else if (route === "series") seriesPage();
      else if (route === "notifications") await notificationsPage(version);
      else if (route === "me") await mePage(version);
      else if (route === "studio") await studioPage(version);
      else photosPage();
      if (!readyData && route !== "photos" && route !== "series") {
        root.append(
          node(
            "p",
            "muted",
            "사진은 미리 볼 수 있어요. 회원·알림 기능은 앱 설정을 마치거나 연결이 복구되면 사용할 수 있어요.",
          ),
        );
      }
    } catch (error) {
      if (version !== routeVersion) return;
      root.append(
        node(
          "p",
          "muted",
          error?.htogStage ? accountErrorText(error) : M.errorText(error),
        ),
        action("다시 불러오기", render),
      );
    }
  }
  window.addEventListener("hashchange", () => {
    render();
    window.scrollTo(0, 0);
  });
  window.addEventListener("htog-auth-cleared", () => {
    // Invalidate pending private requests and remove private DOM immediately.
    routeVersion++;
    root.replaceChildren();
    document.getElementById("badge").textContent = "";
    user = null;
    admin = false;
    navigator.serviceWorker
      ?.getRegistration("/app/")
      .then((reg) => reg?.pushManager?.getSubscription())
      .then((s) => s?.unsubscribe())
      .catch(() => {});
  });
  window.addEventListener("htog-auth", async () => {
    try {
      const next = await M.user();
      if ((next?.id || null) !== authId) {
        await refreshIdentity();
        await render();
      }
    } catch (error) {
      fail(error);
    }
  });
  window.addEventListener("online", async () => {
    await loadSeries();
    await render();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") M.user().catch(fail);
  });
  (async () => {
    if ("serviceWorker" in navigator) {
      try {
        registration = await navigator.serviceWorker.register("/app/sw.js", {
          scope: "/app/",
          updateViaCache: "none",
        });
      } catch {
        tell("앱 설치 준비에 실패했어요. 브라우저에서는 계속 볼 수 있어요.");
      }
    }
    await refreshIdentity();
    await loadSeries();
    await render();
  })().catch((error) => {
    fail(error);
    loadSeries().then(render);
  });
})();
