// Offline: App und Engine im Cache, damit Feder in der Schule ohne Internet läuft.
const VERSION = 'feder-9';
const DATEIEN = [
  './', './index.html', './style.css', './app.js', './editor.js', './editor-logik.js', './brett.js', './vorlage.js', './vorlage-logik.js', './freigabe.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  '../engine/index.js', '../engine/layout.js', '../engine/markup.js', '../engine/paper.js',
  '../engine/rng.js', '../engine/svg.js', '../engine/pdf.js', '../engine/goodnotes.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Erst Netz, dann Cache: neue Versionen kommen sofort an, offline läuft der Cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok && new URL(e.request.url).origin === location.origin) {
          const kopie = r.clone();
          caches.open(VERSION).then((c) => c.put(e.request, kopie));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
