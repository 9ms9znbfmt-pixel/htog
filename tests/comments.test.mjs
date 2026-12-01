import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
function api({ guest = false, sessionError = false, stale = false } = {}) {
  const requests = [];
  let sessionReads = 0,
    refreshes = 0;
  const window = {
    HTOG_COMMENTS: {
      url: "https://backend.test",
      publicKey: "sb_publishable_example",
    },
    HtoGMembers: {
      ready: Promise.resolve(),
      client: {
        auth: {
          getSession: async () => {
            sessionReads++;
            return {
              data: {
                session: guest ? null : { access_token: "original-jwt" },
              },
              error: sessionError ? new Error("Offline session error") : null,
            };
          },
          refreshSession: async () => {
            refreshes++;
            return {
              data: { session: { access_token: "fresh-jwt" } },
              error: null,
            };
          },
        },
      },
    },
  };
  vm.runInNewContext(fs.readFileSync("comments-api.js", "utf8"), {
    window,
    document: { documentElement: { lang: "ko" }, addEventListener: () => {} },
    AbortController,
    setTimeout,
    clearTimeout,
    URL,
    console,
    atob,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return new Response(
        stale && requests.length === 1
          ? JSON.stringify({ message: "Invalid JWT" })
          : null,
        { status: stale && requests.length === 1 ? 401 : 204 },
      );
    },
  });
  return {
    request: window.HtoGCommentsAPI.request,
    requests,
    get reads() {
      return sessionReads;
    },
    get refreshes() {
      return refreshes;
    },
  };
}
test("Website comments use the member JWT; public reads remain anonymous", async () => {
  const signed = api();
  await signed.request("/rest/v1/rpc/htog_submit_comment", {
    method: "POST",
    body: { p_body: "A thought" },
  });
  assert.equal(
    signed.requests[0].options.headers.Authorization,
    "Bearer original-jwt",
  );
  const publicRead = api();
  await publicRead.request("/rest/v1/htog_comments?approved=eq.true");
  assert.equal(publicRead.reads, 0);
  assert(!publicRead.requests[0].options.headers.Authorization);
});
test("A real guest stays anonymous, but a failed session never falls back to anonymous", async () => {
  const guest = api({ guest: true });
  await guest.request("/rest/v1/rpc/htog_submit_comment", { method: "POST" });
  assert(!guest.requests[0].options.headers.Authorization);
  const offline = api({ sessionError: true });
  await assert.rejects(
    offline.request("/rest/v1/rpc/htog_submit_comment", { method: "POST" }),
  );
  assert.equal(offline.requests.length, 0);
});
test("Stale website JWT is refreshed and retried exactly once", async () => {
  const s = api({ stale: true });
  await s.request("/rest/v1/rpc/htog_submit_comment", { method: "POST" });
  assert.equal(s.refreshes, 1);
  assert.equal(s.requests.length, 2);
  assert.equal(s.requests[1].options.headers.Authorization, "Bearer fresh-jwt");
});
