const CACHE_VERSION = 'onestopmealprep-v6-2';
const APP_SHELL_URLS = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

const OFFLINE_CACHEABLE_API_PREFIXES = [
  '/api/bootstrap',
  '/api/checklist',
  '/api/pantry',
  '/api/recipes/suggestions',
  '/api/meal-plan',
  '/api/prep',
  '/api/tasks',
];

function buildApiCacheKey(request) {
  const hid = request.headers.get('X-Household-Id') || 'default';
  const url = new URL(request.url);
  url.searchParams.set('__hid', hid);
  return new Request(url.toString(), { method: 'GET' });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_URLS)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (OFFLINE_CACHEABLE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    const cacheKey = buildApiCacheKey(request);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => {
              cache.put(cacheKey, clone);
            });
          }
          return response;
        })
        .catch(() => caches.match(cacheKey)),
    );
    return;
  }

  // Never cache other mutable/auth API endpoints
  if (url.pathname.startsWith('/api/')) return;

  // Navigation & static assets: network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_VERSION).then((cache) => {
            cache.put(request, clone);
          });
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => cached || caches.match('/index.html')),
      ),
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'OneStopMealPrep Morning Digest',
    body: 'Tap to see today’s meals, tasks, and shopping list.',
    url: '/',
    tag: 'osmp-digest',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        url: parsed.url || payload.url,
        tag: parsed.tag || payload.tag,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: payload.tag,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
