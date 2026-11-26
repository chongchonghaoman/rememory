/* RE:MEMORY service worker.
   Strategy: navigations are network-first (new versions arrive promptly),
   static assets are cache-first under a versioned cache name.
   Bump VERSION on every release; old caches are deleted on activate.
*/
const VERSION = "rememory-v3-2026-11-26-ai6";
const ASSETS = [
  "./",
  "./index.html",
  "./assets/app.css",
  "./vendor/ts-fsrs.umd.js",
  "./js/engine.js",
  "./js/recommend.js",
  "./js/db.js",
  "./js/ai.js",
  "./js/app.js",
  "./js/views.js",
  "./js/ui.js", "./js/ui-import.js", "./js/ui-store.js", "./js/overlays.js",
  "./js/capture.js", "./js/training.js", "./js/dashboard.js", "./js/motion.js",
  "./vendor/gsap/index.js", "./vendor/gsap/gsap-core.js", "./vendor/gsap/CSSPlugin.js",
  "./vendor/gsap/CustomEase.js", "./vendor/gsap/Flip.js", "./vendor/gsap/Draggable.js",
  "./vendor/gsap/InertiaPlugin.js", "./vendor/gsap/DrawSVGPlugin.js", "./vendor/gsap/ScrollToPlugin.js",
  "./vendor/gsap/utils/VelocityTracker.js", "./vendor/gsap/utils/matrix.js", "./vendor/gsap/utils/paths.js",
  "./vendor/gsap/utils/strings.js", "./vendor/gsap/utils/PathEditor.js",
  "./assets/fonts/Geist-VariableFont_wght.ttf", "./assets/fonts/Geist-Italic-VariableFont_wght.ttf",
  "./assets/fonts/GeistMono-VariableFont_wght.ttf", "./assets/fonts/InstrumentSerif-Italic.ttf",
  "./manifest.webmanifest",
  "./icons/app-icon.svg",
  "./icons/app-icon-180.png",
  "./icons/app-icon-192.png",
  "./icons/app-icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("rememory-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.method !== "GET") return;
  if (url.pathname.startsWith("/api/")) return; // AI route: never cache
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then(async (res) => {
          if (res.ok && res.headers.get("content-type")?.includes("text/html")) {
            const cache = await caches.open(VERSION);
            await cache.put("./index.html", res.clone());
          }
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((hit) => hit || fetch(event.request))
  );
});
