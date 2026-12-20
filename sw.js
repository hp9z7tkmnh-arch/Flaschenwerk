/* Flaschenwerk Service Worker
   Bei jeder Änderung an der App die Versionsnummer erhöhen. */
const VERSION = 'fw-2.14.0';
const PREFIX = 'fw-';
// Der erste Eintrag ist Pflicht, die übrigen sind optional.
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon.png'];

// Safari lehnt umgeleitete Antworten für Seitenaufrufe ab, deshalb neu verpacken.
async function clean(res) {
  if (!res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function precache() {
  const cache = await caches.open(VERSION);
  await Promise.all(ASSETS.map(async (url, i) => {
    try {
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (res.ok) await cache.put(url, await clean(res));
      else if (i === 0) throw new Error('Precache fehlgeschlagen: ' + res.status);
    } catch (err) {
      if (i === 0) throw err;
    }
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function offline() {
  return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

async function handle(e, req, url) {
  const nav = req.mode === 'navigate';
  const key = nav ? url.origin + url.pathname : req;
  let cache = null;
  let cached;
  try {
    cache = await caches.open(VERSION);
    cached = await cache.match(key, { ignoreVary: true });
  } catch (err) { /* Cache nicht verfügbar: nur Netz */ }

  const fromNet = (async () => {
    const res = await fetch(req);
    if (cache && res && res.status === 200 && res.type === 'basic') {
      try { await cache.put(key, await clean(res.clone())); } catch (err) { /* z. B. Speicher voll */ }
    }
    return nav ? clean(res) : res;
  })();

  if (cached) {
    // Sofort aus dem Cache antworten, im Hintergrund auffrischen.
    const quiet = fromNet.catch(() => {});
    try { e.waitUntil(quiet); } catch (err) { /* Auffrischen läuft trotzdem weiter */ }
    return cached;
  }
  try {
    const res = await fromNet;
    return res || offline();
  } catch (err) {
    if (nav && cache) {
      const fb = (await cache.match('./', { ignoreVary: true })) || (await cache.match('index.html', { ignoreVary: true }));
      if (fb) return fb;
    }
    return offline();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return; // data:, blob: usw. nicht anfassen
  if (url.origin !== self.location.origin) return;
  if (req.headers.has('range')) return;
  e.respondWith(handle(e, req, url));
});
