/* Service worker de La Elegante
   - Guarda la app en el teléfono para que abra aunque no haya internet.
   - No toca las llamadas al programa de Google (siempre van a internet).
   - VERSION cambia con cada actualización publicada: los celulares se actualizan solos. */
const VERSION = '20586fd73a';
const CACHE = 'la-elegante-' + VERSION;
const SHELL = [
  './',
  './index.html',
  './config.js',
  './app.css',
  './js/util.js',
  './js/queue.js',
  './js/worker.js',
  './js/admin.js',
  './js/charts.js',
  './js/analysis.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './vendor/fa/css/fontawesome.min.css',
  './vendor/fa/css/solid.min.css',
  './vendor/fa/webfonts/fa-solid-900.woff2',
  './vendor/inter/400.css',
  './vendor/inter/600.css',
  './vendor/inter/700.css',
  './vendor/inter/800.css',
  './vendor/inter/files/inter-latin-400-normal.woff2',
  './vendor/inter/files/inter-latin-600-normal.woff2',
  './vendor/inter/files/inter-latin-700-normal.woff2',
  './vendor/inter/files/inter-latin-800-normal.woff2',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' = siempre la versión nueva del servidor, nunca una copia vieja del navegador
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('la-elegante-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // Google Apps Script: directo a internet

  // Página y config.js: primero internet; sin señal, la copia guardada
  if (req.mode === 'navigate' || url.pathname.endsWith('/config.js')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((resp) => {
          if (resp.ok && !url.pathname.endsWith('/config.js')) return resp;
          if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return resp;
        })
        .catch(() => caches.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true }))
    );
    return;
  }
  // Archivos de la app: copia guardada al instante
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((resp) => {
      if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return resp;
    }))
  );
});
