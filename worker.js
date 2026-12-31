const version="3895be8557e5ac2f69884543c9f1f63ca21e4d93ba379f69e695b8c470c9d932", assets=["./","./app.js","./cat.svg","./fallback.js","./filters.js","./game.webmanifest","./halo.svg","./icon-180.png","./icon-192.png","./icon-512.png","./orbit.svg","./privacy.js","./style.css","./ui.js","./words.js"];
// The server injects the current public asset list and its content hash.
const prefix = 'undercover-pages-';
const cacheName = prefix + version;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const obsolete = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== cacheName);
    await Promise.all(obsolete.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const relative = url.href.split('?')[0].slice(self.registration.scope.length);
  if (!url.href.startsWith(self.registration.scope)) return;
  const path = relative === 'index.html' ? './' : './' + relative;
  if (!assets.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(path)) || fetch(event.request);
  })());
});
