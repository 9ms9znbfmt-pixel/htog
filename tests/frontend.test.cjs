const { parseHTML } = require("linkedom");
const vm = require("vm"),
  fs = require("fs"),
  assert = require("assert/strict");
async function run(hash, logged = false, admin = false) {
  const { document } = parseHTML(fs.readFileSync("app/index.html", "utf8"));
  const window = {};
  Object.defineProperty(
    document.createElement("a").constructor.prototype,
    "hash",
    {
      configurable: true,
      get() {
        return new URL(this.getAttribute("href") || "", "https://htog.art")
          .hash;
      },
    },
  );
  let reads = 0;
  const viewer = document.getElementById("viewer");
  viewer.showModal = () => {
    viewer.open = true;
  };
  viewer.close = () => {
    viewer.open = false;
  };
  const listeners = {};
  const queries = [];
  const data = {
    htog_app_series: [
      { id: "japan", title: "Japan, In Passing", published: true },
    ],
    htog_app_photos: [
      {
        id: "photo",
        series_id: "japan",
        src: "/media/ZIP/ZIP-1.JPG",
        title: "Japan / 01",
      },
    ],
    htog_comments: [],
    htog_app_events: [
      {
        id: "e",
        kind: "answer",
        audience: "user",
        entity_id: "q",
        created_at: "2026-12-01",
      },
    ],
    htog_app_reads: [],
    htog_app_preferences: null,
    htog_questions: [
      {
        title: "Private title",
        body: "Private body",
        is_private: true,
        answer: "My answer",
      },
    ],
  };
  const db = {
    from(table) {
      let result = data[table];
      const q = new Proxy(
        {},
        {
          get(_, key) {
            if (key === "then")
              return (resolve) => {
                queries.push(table);
                resolve({ data: result, error: null });
              };
            return (...args) => {
              if (key === "maybeSingle") result = result?.[0] || null;
              if (key === "upsert") {
                reads++;
                result = null;
              }
              return q;
            };
          },
        },
      );
      return q;
    },
    auth: {},
    rpc: () => Promise.resolve({ data: null, error: null }),
  };
  const context = {
    window,
    document,
    location: {
      origin: "https://htog.art",
      hash,
      href: "https://htog.art/app/" + hash,
    },
    navigator: {},
    URL,
    Uint8Array,
    atob,
    crypto: require("crypto").webcrypto,
    FormData: global.FormData,
    setTimeout,
    clearTimeout,
    console,
  };
  window.HtoGMembers = {
    client: db,
    ready: Promise.resolve(),
    user: async () => (logged ? { id: "u", email: "user@example.com" } : null),
    isAdmin: async () => admin,
    profile: async () => ({ display_name: "Guest" }),
    checked: async (q) => {
      const r = await q;
      if (r.error) throw r.error;
      return r.data;
    },
    el: (tag, cls, text) => {
      let n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    },
    date: () => "2026.12.01",
    errorText: () => "error",
  };
  window.HTOG_APP = { vapidPublicKey: "" };
  window.HTOG_MEMBERS = { url: "https://example.supabase.co" };
  window.addEventListener = (name, fn) => {
    listeners[name] = fn;
  };
  window.scrollTo = () => {};
  vm.runInNewContext(
    fs.readFileSync("tests/fixtures/seed.js", "utf8"),
    context,
  );
  vm.runInNewContext(fs.readFileSync("app/app.js", "utf8"), context);
  await new Promise((r) => setTimeout(r, 30));
  return {
    document,
    listeners,
    queries,
    get reads() {
      return reads;
    },
  };
}
(async () => {
  let app = await run("#photos");
  assert.match(
    app.document.getElementById("content").textContent,
    /Japan, In Passing/,
  );
  const photo = app.document.querySelector(".photo");
  photo.onclick();
  assert.equal(app.document.getElementById("viewer").open, true);
  app = await run("#me");
  assert(app.document.querySelector("input[type=email]"));
  assert(
    !app.document
      .getElementById("content")
      .textContent.includes("Private body"),
  );
  app = await run("#me", true);
  assert(app.document.querySelector("input[name=reply_email]"));
  assert.equal(
    Boolean(app.document.querySelector("input[name=news]").checked),
    false,
  );
  assert(!app.document.querySelector("input[name=answers]"));
  assert.match(
    app.document.getElementById("content").textContent,
    /Private body/,
  );
  assert(!app.document.querySelector("input[type=password]"));
  app.listeners["htog-auth-cleared"]();
  assert.equal(app.document.getElementById("content").textContent, "");
  app = await run("#notifications", true);
  assert.match(
    app.document.getElementById("content").textContent,
    /답장이 도착/,
  );
  assert(
    !app.document
      .getElementById("content")
      .textContent.includes("Private body"),
  );
  app = await run("#studio", false);
  assert.match(
    app.document.getElementById("content").textContent,
    /관리자 계정/,
  );
  app = await run("#studio", true, true);
  assert(app.document.querySelector("input[type=file]"));
  console.log(
    "PASS: public gallery/viewer, guest login, shared member view, immediate private DOM clearing, generic notifications, admin studio guard",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
