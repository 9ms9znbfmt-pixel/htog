"use strict";
const CACHE = "htog-app-shell-login2";
const SHELL = [
  "/app/",
  "/app/index.html",
  "/app/app.css?v=20261201-safe1",
  "/app/app.js?v=20261201-login2",
  "/app/config.js?v=1",
  "/app/auth-core.js?v=1",
  "/app/seed.js?v=1",
  "/app/supabase-client.js",
  "/app/icon-192.png",
  "/app/icon-512.png",
  "/app/manifest.webmanifest",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("htog-app-shell-") && k !== CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // Only explicitly listed static app files are eligible. No auth, API,
  // questions, notifications, uploads or user photos enter the cache.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !SHELL.includes(url.pathname + url.search)
  )
    return;
  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        if (response.ok && response.type !== "opaque") {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        return cached || Response.error();
      }
    })(),
  );
});
self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (
    !payload ||
    !["question", "comment", "answer", "reply", "photos", "series"].includes(
      payload.kind,
    )
  )
    return;
  const messages = {
    question: "새로운 질문이 도착했어요.",
    comment: "확인을 기다리는 이야기가 있어요.",
    answer: "남긴 질문에 답장이 도착했어요.",
    reply: "남긴 이야기에 답글이 도착했어요.",
    photos: "새로운 사진이 등록됐어요.",
    series: "새로운 시리즈가 열렸어요.",
  };
  event.waitUntil(
    self.registration.showNotification("HtoG", {
      body: messages[payload.kind],
      icon: "/app/icon-192.png",
      tag: String(payload.id || "htog").slice(0, 80),
      data: { url: "/app/#notifications" },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = new URL("/app/#notifications", self.location.origin).href;
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const app = windows.find((client) =>
        client.url.startsWith(self.location.origin + "/app/"),
      );
      if (app) {
        await app.navigate(url);
        await app.focus();
      } else await self.clients.openWindow(url);
    })(),
  );
});
