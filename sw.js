// Service Worker: Die App startet sofort und auch offline, weil alle Dateien auf dem Gerät liegen.
// VERSION ist ein Fingerabdruck der Dateien unten. Nur wenn er sich ändert, holen sich die Geräte die neue
// Fassung. Nach jeder Änderung: node tests/version.test.mjs --write
const VERSION = 'rhythmus-a2f54f49';
// Die Beta (Ordner /beta/) hat ihren eigenen Speicher, damit sich die beiden nie gegenseitig aufräumen
const BETA = new URL(self.registration.scope).pathname.endsWith('/beta/');
const CACHE = (BETA ? 'beta-' : '') + VERSION;
const SHARE_CACHE = BETA ? 'beta-rhythmus-share' : 'rhythmus-share';
const FILES = [
  './', './index.html', './datenschutz.html', './manifest.webmanifest', './config.js', './css/app.css', './css/spiel.css', './js/spiel.js', './js/insel.js', './js/kulisse.js', './js/tiere.js', './js/views/spiel.js',
  './js/app.js', './js/shot.js', './js/env.js', './js/store.js', './js/merge.js', './js/archive.js', './js/tiles.js', './js/settings-defaults.js', './js/time.js', './js/timefield.js', './js/datefield.js', './js/astro.js', './js/meteors.js', './js/sky.js', './js/puddles.js', './js/pixel.js', './js/pixelsky.js', './js/garden.js', './js/weather.js', './js/form.js', './js/planner.js', './js/reorder.js', './js/logic.js', './js/strength.js', './js/caffeine.js',
  './js/ui.js', './js/google.js', './js/highlights.js', './js/ics.js', './js/gemini.js', './js/shiftplan.js', './js/shiftcheck.js',
  './js/views/common.js', './js/views/today.js', './js/views/arrange.js', './js/views/rest.js', './js/views/quickadd.js', './js/views/week.js', './js/views/habits.js',
  './js/views/tasks.js', './js/views/review.js', './js/views/settings.js', './js/views/import.js', './js/views/timer.js', './js/views/widget.js',
  './flowers/flowers.js', './flowers/gaensebluemchen.png', './flowers/sonnenblume.png', './flowers/pusteblume.png', './flowers/klatschmohn.png', './flowers/kornblume.png', './flowers/tulpe.png', './flowers/osterglocke.png', './flowers/schneegloeckchen.png', './flowers/lavendel.png', './flowers/vergissmeinnicht.png', './flowers/knospe.png', './flowers/setzling.png', './flowers/wiesengras.png', './flowers/wollgras.png', './flowers/zittergras.png', './flowers/eiche.png', './flowers/birke.png', './flowers/fichte.png', './flowers/gluecksklee.png', './flowers/fliegenpilz.png', './flowers/heidelbeere.png',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  // Eigene Dateien holt der Browser direkt aus dem Speicher, ohne erst diesen Service Worker zu wecken.
  // Kennt er das noch nicht (oder fehlt eine Datei), gilt der Weg unten bei „fetch“.
  try {
    e.addRoutes?.({ condition: { requestMethod: 'GET', urlPattern: new URLPattern({ pathname: `${new URL(self.registration.scope).pathname}*`, search: '', baseURL: self.registration.scope }) }, source: { cacheName: CACHE } })?.catch(() => {});
  } catch { /* ältere Browser */ }
  // Alte und neue Dateien dürfen sich nie mischen: ?VERSION umgeht Zwischenspeicher unterwegs, no-cache den des
  // Browsers, und gespeichert wird erst, wenn alle Dateien da sind.
  e.waitUntil((async () => {
    const all = await Promise.all(FILES.map(async (f) => {
      const res = await fetch(`${f}?${VERSION}`, { cache: 'reload' });
      if (!res.ok) throw new Error(`${f}: ${res.status}`);
      return new Response(await res.blob(), { headers: { 'Content-Type': res.headers.get('Content-Type'), 'Cache-Control': 'no-cache' } });
    }));
    const c = await caches.open(CACHE);
    await Promise.all(all.map((res, i) => c.put(FILES[i], res)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  // Nur eigene alte Speicher löschen: Unter derselben Adresse kann es eine Beta mit eigenem Speicher geben
  const own = CACHE.slice(0, CACHE.lastIndexOf('-') + 1);
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(own) && k !== CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Eigene Dateien kommen aus dem Speicher, alles andere (Google) geht direkt ans Netz.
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
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
