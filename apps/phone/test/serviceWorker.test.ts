import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const scope = 'https://example.test/slink/phone/';
const page = (v: string) =>
  `<link href="./assets/${v}.css"><script type="module" src="./assets/${v}.js"></script>`;

// Exercise the real worker's event handlers without a browser or a network.
function worker() {
  const stores = new Map<string, Map<string, Response>>();
  const handlers = new Map<string, (event: unknown) => void>();
  let delay = 0;
  let background: Promise<unknown> | undefined;
  let release = 'a',
    offline = false,
    broken = false;
  const fetch = async (url: string) => {
    if (offline) throw Error('Offline');
    if (delay && url === scope + 'index.html')
      await new Promise((resolve) => setTimeout(resolve, delay));
    if (url === scope + 'index.html') return new Response(page(release));
    if (broken && url.endsWith('.js'))
      return new Response('Missing', { headers: { 'Content-Type': 'text/html' } });
    return new Response(url, {
      headers: { 'Content-Type': url.endsWith('.css') ? 'text/css' : 'text/javascript' },
    });
  };
  const caches = {
    has: (name: string) => stores.has(name),
    delete: (name: string) => stores.delete(name),
    match: async (url: string, opts: { cacheName: string }) =>
      stores.get(opts.cacheName)?.get(url)?.clone(),
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name)!;
      return {
        keys: () => Array.from(entries.keys(), (url) => ({ url })),
        delete: (req: { url: string }) => entries.delete(req.url),
        put: (url: string, value: Response) => entries.set(url, value.clone()),
        match: (url: string) => entries.get(url)?.clone(),
        async addAll(urls: string[]) {
          for (const url of urls) entries.set(url, await fetch(url));
        },
      };
    },
  };
  runInNewContext(script, {
    URL,
    AbortSignal,
    setTimeout,
    clearTimeout,
    caches,
    fetch,
    self: {
      registration: { scope },
      skipWaiting: () => {},
      clients: { claim: () => {} },
      addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
    },
  });
  function event(type: string, path = '', mode = 'navigate') {
    let result: Promise<Response> | undefined;
    const capture = (p: Promise<Response>) => {
      result = p;
    };
    handlers.get(type)!({
      request: { url: scope + path, method: 'GET', mode },
      respondWith: capture,
      waitUntil: (p: Promise<Response>) => {
        if (type === 'fetch') background = p;
        else capture(p);
      },
    });
    return result;
  }
  return {
    event,
    caches,
    setDelay: (ms: number) => {
      delay = ms;
    },
    background: () => background,
    setOffline: (v: boolean) => {
      offline = v;
    },
    update: (name: string, fail = false) => {
      release = name;
      broken = fail;
    },
  };
}

describe('phone offline shell', () => {
  it('starts offline after one visit, including the entry bundles', async () => {
    const w = worker();
    await w.event('install');
    w.setOffline(true);
    expect(await (await w.event('fetch', 'index.html?home'))!.text()).toBe(page('a'));
    for (const file of ['a.js', 'a.css']) {
      const url = 'assets/' + file;
      expect(await (await w.event('fetch', url, 'cors'))!.text()).toBe(scope + url);
    }
  });
  it('exposes a complete update on the first navigation and falls back on partial releases', async () => {
    const w = worker();
    await w.event('install');
    w.update('b');
    const tabs = await Promise.all([w.event('fetch'), w.event('fetch')]);
    for (const tab of tabs) expect(await tab!.text()).toBe(page('b'));
    w.update('c', true);
    expect(await (await w.event('fetch'))!.text()).toBe(page('b'));
    w.setOffline(true);
    expect(await (await w.event('fetch'))!.text()).toBe(page('b'));
    w.setOffline(false);
    w.update('c');
    expect(await (await w.event('fetch'))!.text()).toBe(page('c'));
  });
  it('shows the cached page on slow links while finishing the update in the background', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const w = worker();
      await w.event('install');
      w.update('b');
      w.setDelay(4000);
      const request = w.event('fetch');
      await vi.advanceTimersByTimeAsync(1600);
      expect(await (await request)!.text()).toBe(page('a'));
      await vi.advanceTimersByTimeAsync(2500);
      await w.background();
      w.setOffline(true);
      expect(await (await w.event('fetch'))!.text()).toBe(page('b'));
    } finally {
      vi.useRealTimers();
    }
  });
  it('leaves unrelated caches and requests alone', async () => {
    const w = worker();
    const other = 'https://example.test/other/';
    const old = await w.caches.open('slink-shell-v1');
    old.put(scope, new Response('old'));
    old.put(other, new Response('other'));
    await w.caches.open('unrelated');
    await w.event('install');
    await w.event('activate');
    expect(old.match(scope)).toBeUndefined();
    expect(await old.match(other)!.text()).toBe('other');
    expect(w.caches.has('unrelated')).toBe(true);
    expect(w.event('fetch', 'api/traffic', 'cors')).toBeUndefined();
  });
});
