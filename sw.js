// Bei jedem Update VERSION hochzählen
const VERSION = 'todo-v1';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const html = r.mode === 'navigate' || (r.headers.get('accept') || '').includes('text/html');
  if (html) {
    // HTML: network-first, damit Updates sofort ankommen
    e.respondWith(fetch(r).then(res => {
      const cp = res.clone();
      caches.open(VERSION).then(c => c.put(r, cp));
      return res;
    }).catch(() => caches.match(r).then(m => m || caches.match('./index.html'))));
    return;
  }
  // Rest: cache-first
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
    if (res.ok || res.type === 'opaque') {
      const cp = res.clone();
      caches.open(VERSION).then(c => c.put(r, cp));
    }
    return res;
  })));
});
