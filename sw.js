/* Keeps the planner on the device so it opens with no connection. A new version is fetched quietly and used the next time it opens. */
const V = 'dawnline-837c432bf08d';
const FILES = ['./', 'app.bin', 'manifest.webmanifest', 'front.png', 'logo.png', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('dawnline-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }))
    .then(r => r || caches.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); /* the listening software is kept in a cache of its own */
});
/* The Sunday message about next week's movies. Something is always shown, because the phone stops alerts that stay silent. */
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {} } catch (_) { }
  const s = (v, d) => typeof v === 'string' && v.trim() ? v.slice(0, 600) : d;
  e.waitUntil(self.registration.showNotification(s(n.title, 'Out next week'), { body: s(n.body, 'Open Dawnline to see what\u2019s coming.'), tag: 'movies', icon: 'icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const c = l.find(x => x.url.startsWith(self.registration.scope));
    if (!c) return self.clients.openWindow('./#next');
    return Promise.resolve(c.focus()).catch(() => c).then(w => (w || c).postMessage({ go: 'next' }));
  }));
});
