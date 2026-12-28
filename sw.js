// Minimal Service Worker to unlock Android Chrome "Install App" prompt
self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Always fetch fresh data from network (keeps Google Sheets live)
  event.respondWith(fetch(event.request));
});
