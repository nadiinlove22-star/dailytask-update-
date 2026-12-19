const CACHE_NAME = 'daily-task-shell-v5';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './js/config.js?v=20261103-04',
  './js/storage.js?v=20261220-02',
  './js/offline.js?v=20261220-01',
  './js/ui.js?v=20261220-02',
  './js/advanced.js?v=20261220-02',
  './js/tiktok-reports.js?v=20261220-01',
  './js/app.js?v=20261220-02'
];
const OPTIONAL_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    await Promise.allSettled(OPTIONAL_ASSETS.map(async asset => {
      const request = new Request(asset, { mode: 'cors', cache: 'reload' });
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('daily-task-shell-') && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cacheResponse(request, response) {
  if (!response || !(response.ok || response.type === 'opaque')) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
}

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isAppOrigin = url.origin === self.location.origin;
  const isAllowedCdn = ['cdn.jsdelivr.net', 'cdn.tailwindcss.com'].includes(url.hostname)
    && ['script', 'style', 'font'].includes(request.destination);
  if (!isAppOrigin && !isAllowedCdn) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);

    if (request.mode === 'navigate') {
      try {
        const response = await fetchWithTimeout(request, 5000);
        await cacheResponse(request, response);
        return response;
      } catch (error) {
        const shell = await cache.match('./index.html') || await cache.match('./');
        if (shell) return shell;
        if (cached) return cached;
        throw error;
      }
    }

    if (cached) {
      fetch(request).then(response => cacheResponse(request, response)).catch(() => {});
      return cached;
    }

    try {
      const response = await fetch(request);
      await cacheResponse(request, response);
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })());
});
