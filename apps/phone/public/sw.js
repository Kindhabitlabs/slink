// Keep one complete phone shell under this installation's scope. The HTML is
// the commit point: never replace it until the referenced bundles are cached.
const ROOT = self.registration.scope;
const INDEX = new URL('index.html', ROOT).href;
const CACHE = 'slink-phone-v2:' + ROOT;
const ICONS = [
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
].map((name) => new URL(name, ROOT).href);

function bundles(html) {
  // Vite emits relative ./assets/ links for this single-entry app. Fetch only
  // the compiled local bundles, even if the page contains other scripts.
  return Array.from(
    html.matchAll(/(?:src|href)=["']\.\/(assets\/[\w.-]+\.(?:js|css))["']/g),
    (match) => new URL(match[1], ROOT).href,
  );
}

async function refresh(cache) {
  const signal = AbortSignal.timeout(5000);
  const response = await fetch(INDEX, { cache: 'no-cache', signal });
  if (!response.ok) throw new Error('Phone page unavailable');
  const assets = bundles(await response.clone().text());
  if (!assets.some((url) => url.endsWith('.js')) || !assets.some((url) => url.endsWith('.css'))) {
    throw new Error('Incomplete phone shell');
  }
  await Promise.all(
    assets.map(async (url) => {
      if (await cache.match(url)) return;
      const asset = await fetch(url, { signal });
      const mime = asset.headers.get('Content-Type') || '';
      const valid = url.endsWith('.css')
        ? mime.startsWith('text/css')
        : mime.includes('javascript');
      if (!asset.ok || !valid) throw new Error('Phone bundle unavailable');
      await cache.put(url, asset);
    }),
  );
  const previous = await cache.match(INDEX);
  await cache.put(INDEX, response.clone());
  // Retain the previous release during handoff to already open tabs.
  if (previous) {
    const keep = new Set([...assets, ...bundles(await previous.text())]);
    for (const req of await cache.keys()) {
      if (req.url.startsWith(ROOT + 'assets/') && !keep.has(req.url)) await cache.delete(req);
    }
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(ICONS);
      await refresh(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // v1 used a shared cache name. Leave other apps on this origin alone.
      if (await caches.has('slink-shell-v1')) {
        const legacy = await caches.open('slink-shell-v1');
        for (const req of await legacy.keys()) {
          if (req.url.startsWith(ROOT)) await legacy.delete(req);
        }
        if (!(await legacy.keys()).length) await caches.delete('slink-shell-v1');
      }
      await self.clients.claim();
    })(),
  );
});

// Coalesce simultaneous navigations so one tab cannot prune another's downloads.
let pending;
async function navigate(req, update) {
  // Give a slow network 1.5s before showing the last complete release.
  // Without a usable cached page, keep waiting for the update.
  let timer;
  try {
    const slow = new Promise((resolve) => {
      timer = setTimeout(resolve, 1500);
    });
    const shell = await Promise.race([update, slow]);
    if (shell) return shell.clone();
    const cached = await caches.match(INDEX, { cacheName: CACHE });
    if (cached) return cached;
    const fresh = await update;
    if (fresh) return fresh.clone();
  } catch {
    // Storage may be unavailable. Allow a normal online load.
  } finally {
    clearTimeout(timer);
  }
  return fetch(req);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(ROOT)) return;
  const url = new URL(req.url);
  url.search = '';
  if (req.mode === 'navigate' && (url.href === ROOT || url.href === INDEX)) {
    pending ??= caches
      .open(CACHE)
      .then(refresh)
      .catch(() => null)
      .finally(() => {
        pending = null;
      });
    event.waitUntil(pending);
    event.respondWith(navigate(req, pending));
  } else if (ICONS.includes(url.href) || url.href.startsWith(ROOT + 'assets/')) {
    event.respondWith(
      caches
        .match(url.href, { cacheName: CACHE })
        .catch(() => undefined)
        .then((hit) => hit || fetch(req)),
    );
  }
});
