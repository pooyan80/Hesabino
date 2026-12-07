const VERSION = "hesabino-v4";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./logo.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(VERSION).then(cache => cache.addAll(APP_SHELL))
  );

  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith("hesabino-") && key !== VERSION)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const request = event.request;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // صفحات همیشه ابتدا از اینترنت گرفته می‌شوند.
  // در حالت آفلاین، نسخه کش‌شده باز می‌شود.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .then(response => {
          if (response?.ok) {
            const copy = response.clone();

            caches.open(VERSION).then(cache => {
              cache.put("./index.html", copy);
            });
          }

          return response;
        })
        .catch(async () => {
          return (
            await caches.match("./index.html") ||
            await caches.match("./") ||
            new Response("حسابینو در حالت آفلاین در دسترس نیست.", {
              status: 503,
              headers: {
                "Content-Type": "text/plain; charset=utf-8"
              }
            })
          );
        })
    );

    return;
  }

  // فایل‌های اصلی با روش Stale While Revalidate:
  // نسخه کش‌شده سریع نمایش داده می‌شود و نسخه جدید در پس‌زمینه می‌آید.
  event.respondWith(
    caches.match(request).then(cachedResponse => {
      const networkResponse = fetch(request, { cache: "no-store" })
        .then(response => {
          if (response?.ok) {
            const copy = response.clone();

            caches.open(VERSION).then(cache => {
              cache.put(request, copy);
            });
          }

          return response;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkResponse;
    })
  );
});
