/* Increment VERSION whenever the application files change. Private/API data is never cached. */
const VERSION = 'gimi-pwa-v155-20261216a';
const ASSETS = ['./offline.html', './icon/favicon.svg', './icon/icon-192.png', './icon/icon-512.png', './icon/icon-180.png', './icon/maskable-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(ASSETS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => (key.startsWith('hochu-pwa-') || key.startsWith('gimi-pwa-')) && key !== VERSION).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request,{cache:"no-cache"}).catch(() => caches.match(new URL('./offline.html', self.registration.scope))));
    return;
  }
  /* Собранные файлы содержат отпечаток содержимого в имени, шрифты не меняются — берём из кэша, сеть только при первом обращении. */
  if (/\/(?:bundle-\d+-[0-9a-f]{10}\.(?:js|css)|fonts\/[\w.-]+\.woff2|vendor\/supabase-js-2\.119\.2\.js)$/.test(url.pathname)) {
    event.respondWith(caches.open(VERSION).then(async cache => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok && !response.redirected && !/text\/html/i.test(response.headers.get('content-type') || '')) {
        cache.put(request, response.clone()).catch(()=>{}); // quota must not block a valid response
      }
      return response;
    }));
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
  event.waitUntil(self.registration.showNotification(data.title || 'Гимми', {
    body: data.body || '',
    icon: './icon/icon-192.png',
    badge: './icon/icon-192.png',
    tag: data.tag || undefined,
    data: { notice: data.tag || '' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id=event.notification.data?.notice || event.notification.tag || '';
  const valid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
  const target=new URL('./',self.registration.scope);
  event.waitUntil(self.clients.matchAll({type:'window'}).then(list=>{
    const tab=list.find(c=>[target.pathname,target.pathname+'index.html'].includes(new URL(c.url).pathname));
    if(tab){
      if(valid)tab.postMessage({type:'gimi-notice',id});
      return tab.focus();
    }
    if(valid)target.searchParams.set('notice',id);
    return self.clients.openWindow(target.href);
  }));
});
