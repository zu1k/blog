const CACHE_PREFIX = 'zu1k-static';
const CACHE_VERSION = 'v6';
const PAGE_CACHE = `${CACHE_PREFIX}-pages-${CACHE_VERSION}`;
const ASSET_CACHE = `${CACHE_PREFIX}-assets-${CACHE_VERSION}`;
const DATA_CACHE = `${CACHE_PREFIX}-data-${CACHE_VERSION}`;
const CURRENT_CACHES = new Set([PAGE_CACHE, ASSET_CACHE, DATA_CACHE]);
const LEGACY_CACHES = new Set(['zu1k-astro-v4']);
const MAX_PAGE_ENTRIES = 64;
const FAST_NETWORK_TIMEOUT_MS = 450;

const OFFLINE_PAGES = ['/', '/404.html'];
const OFFLINE_PAGE_SET = new Set(OFFLINE_PAGES);
const PRECACHE_DATA = ['/search-lite.json'];
const APP_ASSETS = new Set([
  '/site.webmanifest',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
  '/images/logo.jpg',
]);

const isCacheable = (response) => {
  const cacheControl = response.headers.get('cache-control') ?? '';
  return response.ok
    && response.type === 'basic'
    && !response.redirected
    && !/\bno-store\b/i.test(cacheControl);
};

const trimCache = async (cache, maxEntries) => {
  const keys = await cache.keys();
  const evictable = keys.filter((key) => !OFFLINE_PAGE_SET.has(new URL(key.url).pathname));
  const maxDynamic = Math.max(1, maxEntries - OFFLINE_PAGE_SET.size);
  if (evictable.length <= maxDynamic) return;
  const excess = evictable.slice(0, evictable.length - maxDynamic);
  await Promise.all(excess.map((key) => cache.delete(key)));
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(PAGE_CACHE).then((cache) => cache.addAll(OFFLINE_PAGES)),
      caches.open(ASSET_CACHE).then((cache) => cache.addAll([...APP_ASSETS])),
      caches.open(DATA_CACHE).then((cache) => cache.addAll(PRECACHE_DATA)).catch(() => undefined),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const enableNavigationPreload = self.registration.navigationPreload
    ? self.registration.navigationPreload.enable()
    : Promise.resolve();

  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) => Promise.all(
        keys
          .filter((key) => (
            (key.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.has(key))
            || LEGACY_CACHES.has(key)
          ))
          .map((key) => caches.delete(key)),
      )),
      enableNavigationPreload,
    ]).then(() => self.clients.claim()),
  );
});

const offlineFallback = async (cache) => {
  const fallback = await cache.match('/404.html');
  if (fallback) {
    const headers = new Headers(fallback.headers);
    headers.set('cache-control', 'no-store');
    return new Response(await fallback.blob(), {
      status: 503,
      statusText: 'Service Unavailable',
      headers,
    });
  }

  return new Response('当前网络不可用，请稍后重试。', {
    status: 503,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
};

const fastPageStrategy = async (event, request, url) => {
  const cache = await caches.open(PAGE_CACHE);
  const cacheKey = url.pathname;
  const cachedPage = await cache.match(cacheKey);

  const networkPromise = (async () => {
    const response = (await event.preloadResponse) || (await fetch(request));
    const contentType = response.headers.get('content-type') ?? '';

    if (isCacheable(response) && contentType.includes('text/html')) {
      await cache.put(cacheKey, response.clone());
      await trimCache(cache, MAX_PAGE_ENTRIES);
    }

    return response;
  })();

  if (cachedPage && request.cache !== 'reload') {
    let timerId;
    const timeoutPromise = new Promise((resolve) => {
      timerId = setTimeout(() => resolve(cachedPage), FAST_NETWORK_TIMEOUT_MS);
    });
    const guardedNetwork = networkPromise
      .then((response) => (response.status >= 500 ? cachedPage : response))
      .catch(() => cachedPage);
    event.waitUntil(networkPromise.catch(() => undefined));

    try {
      return await Promise.race([guardedNetwork, timeoutPromise]);
    } finally {
      clearTimeout(timerId);
    }
  }

  try {
    return await networkPromise;
  } catch {
    if (cachedPage) return cachedPage;
    return offlineFallback(cache);
  }
};

const cacheFirstAsset = async (request) => {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (isCacheable(response)) await cache.put(request, response.clone());
    return response;
  } catch {
    return Response.error();
  }
};

const staleWhileRevalidate = async (event, request, cacheName) => {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (response) => {
      if (isCacheable(response)) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  return (await networkPromise) || Response.error();
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fastPageStrategy(event, request, url));
    return;
  }

  if (url.pathname.startsWith('/_astro/')) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  if (url.pathname === '/search-lite.json' || url.pathname === '/search-index.json') {
    event.respondWith(staleWhileRevalidate(event, request, DATA_CACHE));
    return;
  }

  if (url.pathname.startsWith('/images/') || APP_ASSETS.has(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, request, ASSET_CACHE));
  }
});
