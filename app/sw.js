const CACHE = 'taasiyeda-poster-pilot-static-v8';
const PREFIX = 'taasiyeda-poster-pilot-static-';
const STATIC_PATHS = new Set([
  '/app/core/editor.css',
  '/app/core/editor.js',
  '/app/core/start.js',
  '/app/core/drafts.js',
  '/app/core/module-start.js',
  '/app/core/hub-start.js',
  '/app/modules/shell.css',
  '/app/modules/contract.js',
  '/app/modules/shell.js',
  '/app/modules/research/index.js',
  '/app/modules/prompt/index.js',
  '/app/modules/presentation/index.js',
  '/app/modules/pitch/index.js',
]);

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode === 'navigate' ||
      url.origin !== self.location.origin || url.search || !STATIC_PATHS.has(url.pathname) ||
      request.headers.has('Authorization')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const staticRequest = new Request(url.href, { credentials: 'omit' });
    try {
      const response = await fetch(staticRequest);
      if (response.ok && !response.redirected && !/\b(?:private|no-store)\b/i.test(response.headers.get('Cache-Control') ?? '')) {
        await cache.put(staticRequest, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(staticRequest);
      if (cached) return cached;
      throw error;
    }
  })());
});