/* Increment VERSION whenever the application files change. Private/API data is never cached. */
const VERSION = 'hochu-pwa-20261201-gimi-v67';
const ASSETS = ['./offline.html', './icon/icon-192.png', './icon/icon-512.png', './icon/icon-180.png', './icon/maskable-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('hochu-pwa-') && key !== VERSION).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(new URL('./offline.html', self.registration.scope))));
    return;
  }
  if (ASSETS.some(path => url.href === new URL(path, self.registration.scope).href)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});

/* Уведомления на устройство: сервер присылает заголовок и текст, нажатие открывает приложение. */
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Гими', {
    body: data.body || '',
    icon: './icon/icon-192.png',
    badge: './icon/icon-192.png',
    tag: data.tag || undefined,
    data: { url: './' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL('./', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) if (client.url.startsWith(self.registration.scope) && 'focus' in client) return client.focus();
    return self.clients.openWindow(target);
  }));
});
