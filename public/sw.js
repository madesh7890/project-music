// MUSIC - Service Worker v46 — High-Energy Kuthu Multi-Movie Search + Bulletproof Live Tamil FM HTTPS Bridge & Fallback
const CACHE_NAME = 'music-app-v46';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/auth.html',
  '/auth.css',
  '/auth.js',
  '/style.css',
  '/app.js',
  '/js/v2-account.js',
  '/js/v2-homepage.js',
  '/js/v2-yearwise.js',
  '/js/v2-genres.js',
  '/js/v2-youtube.js',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {});
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // Always go straight to network for API calls and media
  if (url.includes('/api/') || url.includes('.mp4') || url.includes('.mp3') || url.includes('jiosaavn') || url.includes('saavn')) {
    return;
  }

  // Network-first strategy: try network, fall back to cache
  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        // Clone and cache fresh response
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      })
      .catch(() => {
        // Offline fallback: serve from cache
        return caches.match(event.request);
      })
  );
});
