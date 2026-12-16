// Service Worker: macht die App offline nutzbar.
// Bei jeder neuen Version VERSION erhöhen, dann holen sich alle Geräte die neuen Dateien.
const VERSION = 'rhythmus-v18';
const SHARE_CACHE = 'rhythmus-share';
const FILES = [
  './', './index.html', './manifest.webmanifest', './config.js', './css/app.css',
  './js/app.js', './js/store.js', './js/settings-defaults.js', './js/time.js', './js/timefield.js', './js/astro.js', './js/sky.js', './js/planner.js', './js/logic.js',
  './js/ui.js', './js/google.js', './js/ics.js', './js/gemini.js',
  './js/views/common.js', './js/views/today.js', './js/views/week.js', './js/views/habits.js',
  './js/views/tasks.js', './js/views/review.js', './js/views/settings.js', './js/views/import.js', './js/views/widget.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== SHARE_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Eigene Dateien: erst Netz (damit Updates sofort ankommen), offline aus dem Cache.
// Google-Anfragen gehen immer direkt ans Netz.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Screenshot über "Teilen" (Android): Bild zwischenspeichern, App mit ?share=1 öffnen
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData();
        const file = form.getAll('image').find((f) => f && f.type && f.type.startsWith('image/'));
        if (file) {
          const c = await caches.open(SHARE_CACHE);
          await c.put('shared-image', new Response(file, { headers: { 'Content-Type': file.type } }));
        }
      } catch (err) { /* Ohne Bild trotzdem die App öffnen */ }
      return Response.redirect(new URL('./?share=1#/woche', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // cache: 'no-cache' = beim Server nachfragen (ETag), damit Updates sofort ankommen
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      const copy = res.clone();
      if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
