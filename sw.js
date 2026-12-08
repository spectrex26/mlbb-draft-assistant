/* =====================================================================
   SERVICE WORKER  (sw.js) — makes the website installable as an app
   and lets it open without internet.

   Strategy:
   - Pages, code and data: NETWORK FIRST. With internet you always get
     the newest version (so the app never gets stuck on an old one);
     without internet the last saved copy is used.
   - Hero portraits and icons: CACHE FIRST (they rarely change), saved
     the first time they are shown.
   Change CACHE_NAME only if you need to throw away every saved copy.
   ===================================================================== */
const CACHE_NAME = "mlbb-draft-v10";

// Saved at install time so the app can open offline straight away
const CORE_FILES = [
  "./",
  "index.html",
  "css/style.css",
  "manifest.webmanifest",
  "js/data/heroes.js", "js/data/draftModes.js", "js/data/rules.js",
  "js/data/proMatches.js", "js/data/patches.js",
  "js/logic/draftEngine.js", "js/logic/teamAnalysis.js", "js/logic/matchHistory.js",
  "js/logic/proAnalysis.js", "js/logic/myTiers.js", "js/logic/myComfort.js", "js/logic/team.js", "js/logic/cloud.js", "js/logic/recommender.js",
  "js/ui/dom.js", "js/ui/draftBoard.js", "js/ui/heroGrid.js", "js/ui/insights.js",
  "js/ui/matchPanel.js", "js/ui/metaPanel.js", "js/ui/tierDrag.js", "js/ui/voiceSearch.js", "js/ui/teamPanel.js", "js/app.js",
  "images/icons/icon-192.png", "images/icons/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(CORE_FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

function isImage(url) { return /\.(png|jpg|jpeg|webp|svg)$/i.test(url.pathname); }

self.addEventListener("fetch", function (event) {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Online database (Supabase): always live, never cached here (the app keeps its own copy)
  if (/supabase\.co$/.test(url.hostname)) return;

  // Cache first for images on our own site
  if (url.origin === self.location.origin && isImage(url)) {
    event.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); }); }
          return res;
        });
      })
    );
    return;
  }

  // Network first for everything else (our files + Google Fonts)
  event.respondWith(
    fetch(req)
      .then(function (res) {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      })
      .catch(function () {
        return caches.match(req).then(function (hit) {
          // Offline and the page itself isn't saved: fall back to the start page
          return hit || (req.mode === "navigate" ? caches.match("index.html") : undefined);
        });
      })
  );
});
