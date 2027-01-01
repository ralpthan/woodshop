const SHELL_CACHE = 'woodshop-shell-v17';
const DATA_CACHE = 'woodshop-data-v10';

const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css?v=3.3',
  './app.js?v=3.3',
  './cut-visualizer.js?v=3.3',
  './assembly-blueprints.js?v=3.3',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isData = url.pathname.includes('/projects/') || url.pathname.includes('/assets/');
  const targetCache = isData ? DATA_CACHE : SHELL_CACHE;

  // Network-first for all same-origin files so local refreshes always pull both
  // updated UI code and updated project plans in lockstep, with offline cache fallback.
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(targetCache).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(event.request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return cached;
        })
      )
  );
});
