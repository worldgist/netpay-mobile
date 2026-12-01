/* NetPay Expo web PWA service worker — enables install + offline shell. */
const CACHE_NAME = 'netpay-expo-pwa-v6';
const PRECACHE_URLS = [
  '/',
  '/auth/login',
  '/sign-in-pin',
  '/manifest.webmanifest',
  '/pwa-192.png',
  '/pwa-512.png',
  '/apple-touch-icon.png',
  '/og-image.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const isOauthConsent =
      url.pathname.startsWith('/chatgpt/') || url.pathname.startsWith('/open/chatgpt-consent');
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Do not cache OAuth consent navigations (avoid stale unmatched pages).
          if (!isOauthConsent && response.ok) {
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) =>
                  Promise.all(
                    [request, '/', '/auth/login'].map((cacheKey) =>
                      cache.put(cacheKey, response.clone()),
                    ),
                  ),
                )
                .catch((error) => {
                  console.error('Unable to cache navigation response:', error);
                }),
            );
          }
          return response;
        })
        .catch(() => {
          if (isOauthConsent) {
            return caches.match('/').then((cached) => cached || caches.match('/index.html'));
          }
          return caches
            .match(request)
            .then(
              (cached) =>
                cached || caches.match('/auth/login') || caches.match('/') || caches.match('/sign-in-pin'),
            );
        }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (!response || response.status !== 200 || response.type !== 'basic') return response;
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        return response;
      });
    }),
  );
});
