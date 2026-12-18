// Offline support + automatic updates.
// - The page itself (index.html) is fetched fresh from the network every time the app opens,
//   so new versions show up right away; if the network is slow (3 s) or offline, the saved
//   copy is used instead.
// - Everything else (fonts, icons, backfill) is served from the cache and refreshed in the
//   background.
// When you change the app, bump CACHE: the new worker takes over at once, clears the old
// cache, and the open page reloads itself (see "auto-update" in index.html).
const CACHE = 'reading-log-v7';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './fonts/silkscreen-700.woff2',
  './fonts/vt323-400.woff2',
  './backfill.json',
];
const PAGE_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, with a time limit, for the page.
async function page(req, cache) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PAGE_TIMEOUT_MS);
  try {
    const res = await fetch(req, { signal: ctrl.signal, cache: 'no-cache' });
    if (res && res.ok) { await cache.put('./index.html', res.clone()); return res; }
    throw new Error('bad response');
  } catch (e) {
    const cached = await cache.match('./index.html');
    return cached || new Response('Offline', { status: 503, statusText: 'Offline' });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') return page(req, cache);
    const cached = await cache.match(req);
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    return (await network) || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
