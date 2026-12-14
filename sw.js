// Bei jedem Update VERSION hochzählen
const VERSION = 'todo-v2';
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

/* ---------- Erinnerungen ---------- */
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open('todo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const idbGet = k => idb().then(db => new Promise((res, rej) => {
  const q = db.transaction('kv').objectStore('kv').get(k);
  q.onsuccess = () => { db.close(); res(q.result); };
  q.onerror = () => { db.close(); rej(q.error); };
}));
const idbSet = (k, v) => idb().then(db => new Promise((res, rej) => {
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(v, k);
  tx.oncomplete = () => { db.close(); res(); };
  tx.onerror = () => { db.close(); rej(tx.error); };
}));

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const daysTo = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(y, m - 1, d) - t) / 864e5); };
const curText = t => { const s = (t.steps || []).find(x => !x.done) || (t.steps || [])[t.steps.length - 1] || {}; return (s.kind === 'wait' ? '⏳ ' : '') + (s.t || ''); };
const lines = (arr, fn) => arr.slice(0, 6).map(t => '• ' + fn(t)).join('\n') + (arr.length > 6 ? '\n+ ' + (arr.length - 6) + ' weitere' : '');

async function check(force) {
  const rem = await idbGet('rem').catch(() => null);
  if (!rem || (!rem.on && !force)) return;
  const tasks = (await idbGet('tasks').catch(() => null)) || [];
  const now = new Date(), today = ymd(now);
  const [h, m] = String(rem.time || '06:30').split(':').map(Number);
  const mins = now.getHours() * 60 + now.getMinutes();
  const inWindow = mins >= h * 60 + m && now.getHours() < 22;
  if (!inWindow && !force) return;
  const sent = (await idbGet('sent').catch(() => null)) || {};
  const open = tasks.filter(t => t && !t.done && !t.idea && Array.isArray(t.steps));
  const opts = { icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', renotify: true, data: { url: './' } };
  let shown = 0;
  if (rem.imp && (force || sent.imp !== today)) {
    const imp = open.filter(t => t.imp);
    if (imp.length) {
      await self.registration.showNotification('‼ ' + imp.length + (imp.length > 1 ? ' wichtige Aufgaben' : ' wichtige Aufgabe'), { ...opts, tag: 'todo-imp', body: lines(imp, curText) });
      shown++;
    }
    if (!force) sent.imp = today;
  }
  if (rem.od && (force || sent.od !== today)) {
    const od = open.filter(t => t.due && daysTo(t.due) < 0).sort((a, b) => a.due < b.due ? -1 : 1);
    if (od.length) {
      await self.registration.showNotification('⏰ ' + od.length + ' überfällig', { ...opts, tag: 'todo-od', body: lines(od, t => curText(t) + ' (seit ' + (-daysTo(t.due)) + ' T)') });
      shown++;
    }
    if (!force) sent.od = today;
  }
  if (force && !shown) {
    await self.registration.showNotification('To-do: alles im grünen Bereich', { ...opts, tag: 'todo-test', body: 'Gerade nichts Wichtiges oder Überfälliges offen. So sehen die Erinnerungen aus.' });
  }
  if (!force) await idbSet('sent', sent).catch(() => {});
}

self.addEventListener('periodicsync', e => {
  if (e.tag === 'todo-check') e.waitUntil(check(false).catch(() => {}));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'check') e.waitUntil(check(!!e.data.force).catch(() => {}));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
