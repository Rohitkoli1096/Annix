/* Annix Production-Ready Progressive Web App Service Worker */
const CACHE_VERSION = 'v2';
const APP_SHELL_CACHE = `annix-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `annix-static-${CACHE_VERSION}`;
const PUBLIC_API_CACHE = `annix-public-${CACHE_VERSION}`;
const ACTIVE_CACHES = [APP_SHELL_CACHE, STATIC_CACHE, PUBLIC_API_CACHE];

const OFFLINE_FALLBACK_URL = '/offline.html';

const CORE_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.json',
  '/annix-logo.png',
  '/favicon.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
];

// Populated automatically during Vite production builds via vite-plugin-pwa injectManifest
const INJECTED_MANIFEST = self.__WB_MANIFEST || [];

function collectPrecacheUrls() {
  const seen = new Set(CORE_SHELL_ASSETS);
  if (Array.isArray(INJECTED_MANIFEST)) {
    for (const entry of INJECTED_MANIFEST) {
      const rawUrl = typeof entry === 'string' ? entry : entry && entry.url;
      if (!rawUrl) continue;
      const normalized = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
      if (normalized.includes('/assets/aistudio/')) continue;
      seen.add(normalized);
    }
  }
  return Array.from(seen);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then(async (cache) => {
        const urls = collectPrecacheUrls();
        await Promise.allSettled(
          urls.map(async (url) => {
            try {
              const req = new Request(url, { cache: 'reload' });
              const res = await fetch(req);
              if (res && res.ok) {
                await cache.put(url, res);
              }
            } catch {
              // Skip transient fetch errors for optional precache entries
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((cacheName) => {
            if (!ACTIVE_CACHES.includes(cacheName)) {
              return caches.delete(cacheName);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isViteDevAsset(pathname) {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/dev-dist/')
  );
}

function isCacheableStaticAsset(url, request) {
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    return true;
  }
  if (url.origin !== self.location.origin) {
    return false;
  }
  if (isViteDevAsset(url.pathname)) {
    return false;
  }
  if (
    url.pathname === '/service-worker.js' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/videos/')
  ) {
    return false;
  }
  const dest = request.destination;
  if (dest === 'script' || dest === 'style' || dest === 'image' || dest === 'font' || dest === 'manifest') {
    return true;
  }
  return /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|woff|woff2|json)$/i.test(url.pathname);
}

async function networkFirstNavigation(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      const url = new URL(request.url);
      const contentType = (networkResponse.headers.get('content-type') || '').toLowerCase();
      if ((url.pathname === '/' || url.pathname === '/index.html') && contentType.includes('text/html')) {
        const cache = await caches.open(APP_SHELL_CACHE);
        cache.put('/', networkResponse.clone()).catch(() => {});
      }
    }
    return networkResponse;
  } catch {
    const shellCache = await caches.open(APP_SHELL_CACHE);
    const offlinePage = await shellCache.match(OFFLINE_FALLBACK_URL);
    if (offlinePage) {
      return offlinePage;
    }
    const cachedHome = (await shellCache.match('/')) || (await shellCache.match('/index.html'));
    if (cachedHome) {
      return cachedHome;
    }
    return new Response(
      '<!doctype html><html><body style="font-family:sans-serif;text-align:center;padding:3rem"><h1>You are currently offline</h1><p>Please check your internet connection and reload.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function networkFirstPublicShowcase(request) {
  const cache = await caches.open(PUBLIC_API_CACHE);
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      cache.put(request, networkResponse.clone()).catch(() => {});
    }
    return networkResponse;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    return new Response(JSON.stringify({ error: 'Offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function cacheFirstStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const shellCache = await caches.open(APP_SHELL_CACHE);
  const shellCached = await shellCache.match(request);
  if (shellCached) {
    return shellCached;
  }

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
      cache.put(request, networkResponse.clone()).catch(() => {});
    }
    return networkResponse;
  } catch {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (mutations, logins, payments, uploads)
  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // Never cache authenticated requests or sensitive/private API routes
  if (request.headers.has('Authorization')) {
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/public/showcase') {
      event.respondWith(networkFirstPublicShowcase(request));
    }
    return;
  }

  // Let browser handle Vite dev HMR/source modules & streaming video range requests directly
  if (
    url.origin === self.location.origin &&
    (isViteDevAsset(url.pathname) || url.pathname.startsWith('/videos/') || url.pathname === '/service-worker.js')
  ) {
    return;
  }

  // Page navigation: network-first with branded offline.html fallback
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Static assets, icons, manifest, stylesheets, scripts & fonts: cache-first
  if (isCacheableStaticAsset(url, request)) {
    event.respondWith(cacheFirstStatic(request));
  }
});
