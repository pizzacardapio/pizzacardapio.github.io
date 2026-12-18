/* Service worker do cardápio: abre rápido e funciona sem internet.
   Ao publicar uma versão nova, troque o número abaixo. */
const VERSION = 'v6-2026-12-18';
const SHELL = `shell-${VERSION}`;
const IMGS = 'imgs-v1';
const FONTS = 'fonts-v1';
const MAX_IMGS = 260;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'disponibilidade.json',
  'img/logo-mark.svg',
  'img/icon-192.png',
  'img/icon-192-app.png',
  'img/favicon-48.png',
  'img/m/calabresa.webp',
  'img/m/quatro-queijos.webp',
  'img/t/calabresa.webp',
  'img/t/quatro-queijos.webp',
  'img/t/pepperoni.webp'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const c = await caches.open(cacheName);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

/* página: rede primeiro (pega a versão nova), cache se estiver sem internet ou lento */
async function pageFirst(req) {
  const c = await caches.open(SHELL);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(req, { signal: ctrl.signal });
    clearTimeout(t);
    const key = new URL(req.url); key.search = ''; key.hash = '';
    if (res.ok) c.put(key.href, res.clone());
    return res;
  } catch (err) {
    return (await c.match(req, { ignoreSearch: true })) || (await c.match('./')) || (await c.match('index.html')) || Response.error();
  }
}

/* imagens e fontes: mostra a cópia guardada na hora e atualiza em segundo plano */
async function staleWhileRevalidate(req, cacheName, max) {
  const c = await caches.open(cacheName);
  const hit = await c.match(req);
  const net = fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) {
      c.put(req, res.clone());
      if (max) trim(cacheName, max);
    }
    return res;
  }).catch(() => hit);
  return hit || net;
}

/* disponibilidade: sempre da rede; sem internet usa a última conhecida */
async function networkThenCache(req) {
  const c = await caches.open(SHELL);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res.ok) c.put('disponibilidade.json', res.clone());
    return res;
  } catch (err) {
    return (await c.match('disponibilidade.json')) || new Response('{"indisponiveis":[]}', { headers: { 'Content-Type': 'application/json' } });
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') return e.respondWith(pageFirst(req));
    if (url.pathname.endsWith('disponibilidade.json')) return e.respondWith(networkThenCache(req));
    if (/\.(webp|png|jpe?g|svg|ttf|woff2?)$/.test(url.pathname)) return e.respondWith(staleWhileRevalidate(req, IMGS, MAX_IMGS));
    if (url.pathname.endsWith('manifest.webmanifest')) return e.respondWith(staleWhileRevalidate(req, SHELL));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    return e.respondWith(staleWhileRevalidate(req, FONTS, 30));
  }
  /* WhatsApp, ViaCEP e Google Maps passam direto, sem cache */
});
