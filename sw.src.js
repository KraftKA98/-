/* Исходник sw.js: build.mjs пишет его с VERSION из отпечатка сборки (ГИММИ 156, AUD-027) — вручную не менять. Личные данные и ответы API не кэшируются.
   ГИММИ 156 (AUD-015):
   • при установке в кэш кладутся оболочка (index.html) и все собранные файлы из version.json — следующий запуск не ждёт сети;
   • собранные файлы (bundle-*), шрифты, клиент Supabase и разделы, загружаемые по требованию (file.js?v=<сборка>), —
     «сначала кэш»: в их адресе есть отпечаток содержимого или номер сборки;
   • главная страница (оболочка) — «кэш, затем обновление в фоне»: если все её файлы есть в кэше, она открывается сразу,
     а свежая версия загружается параллельно; когда вышла новая сборка, вкладка получает сообщение и показывает
     прежнюю плашку «Вышло обновление» (update-v152.js, проверка по version.json). Если хоть одного файла оболочки
     в кэше нет — как раньше, сначала сеть;
   • без сети открывается последняя сохранённая оболочка (лента — из сохранённой копии, с пометкой «нет сети»),
     другие страницы — offline.html;
   • новый аудит, п. 720: прежняя копия стирается, только когда новая собрана целиком. Обрыв посреди обновления — без сети
     открывается прежняя версия, а не «Пока нет интернета»;
   • аудит 164.3.136, FIX-008: на сервере не хватает файла новой версии — открывается прежняя, сохранённая целиком. */
const VERSION = 'gimi-pwa-dev';
const ASSETS = ['./offline.html', './icon/favicon.svg', './icon/icon-192.png', './icon/icon-512.png', './icon/icon-180.png', './icon/maskable-512.png'];
/* Файлы оболочки с отпечатком в адресе: собранные скрипты и стили, клиент Supabase, предзагружаемый шрифт. */
const BUNDLE = /(?:bundle-\d+-[0-9a-f]{10}\.(?:js|css)|vendor\/supabase-js-\d+\.\d+\.\d+\.js|fonts\/[\w.-]+\.woff2)/g;
const IMMUTABLE = /\/(?:bundle-\d+-[0-9a-f]{10}\.(?:js|css)|lazy\/[\w.-]+-[0-9a-f]{10}\.js|fonts\/[\w.-]+\.woff2|vendor\/supabase-js-\d+\.\d+\.\d+\.js)$/;
/* ГИММИ 164.3.35 (п. 104): разделы с отпечатком (lazy/<имя>-<хэш>.js) из <meta name="gimmi-lazy"> оболочки. */
const lazyIn = html => [...String((String(html || '').match(/<meta name="gimmi-lazy" content="([^"]*)">/) || [])[1] || '').matchAll(/([\w.-]+)\.js=([0-9a-f]{10})/g)].map(m => `lazy/${m[1]}-${m[2]}.js`);
/* 164.3.78 (п. 088): код кабинета гостю не нужен. На устройстве, где уже входили (его прежний файл есть в кэше), он
   скачивается вместе с новой оболочкой — вошедший открывает сайт без сети, как раньше. */
const accountIn = html => lazyIn(html).filter(name => name.startsWith('lazy/account-v164-'));
async function knowsAccount() {
  for (const key of await caches.keys())
    if ((await (await caches.open(key)).keys()).some(request => request.url.includes('/lazy/account-v164-'))) return true;
  return false;
}
const LAZY = /\/[\w.-]+\.js$/;
const at = path => new URL(path, self.registration.scope).href;
const shellKey = () => at('./');
const isShell = url => url.href.split(/[?#]/)[0] === shellKey() || url.href.split(/[?#]/)[0] === at('./index.html');
const usable = response => !!response && response.ok && !response.redirected && response.type === 'basic';
const htmlOf = response => /text\/html/i.test(response.headers.get('content-type') || '');
/* Код окон (аудит 164.3.136, DEV-005) — часть оболочки: без него без сети не открылось бы ни одно окно. */
const bundlesIn = html => [...new Set([...(String(html).match(BUNDLE) || []), ...lazyIn(html).filter(name => name.startsWith('lazy/windows-v164-'))])];

async function put(cache, url, response) {
  try { await cache.put(url, response); } catch { /* нет места — ответ всё равно отдаём */ }
}
/* Загрузить в кэш файлы, которых там ещё нет. Ошибки не мешают установке и работе. */
async function fill(cache, names) {
  await Promise.allSettled(names.map(async name => {
    const url = at('./' + name);
    if (await cache.match(url)) return;
    /* CL2-PERF-11: файл с отпечатком в имени не меняется — берём его из кэша прежней версии, а не из сети. */
    if (IMMUTABLE.test(new URL(url).pathname)) {
      const old = await caches.match(url);
      if (usable(old)) { await put(cache, url, old); return; }
    }
    const response = await fetch(url, { credentials: 'same-origin' });
    if (usable(response) && !htmlOf(response)) await put(cache, url, response);
  }));
}
/* Старые собранные файлы и разделы прежних сборок больше не нужны: оставляем то, что упоминают текущая и предыдущая оболочки. */
async function trim(cache, keep, build) {
  const names = new Set(keep);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    const bundle = url.pathname.match(/bundle-\d+-[0-9a-f]{10}\.(?:js|css)$|lazy\/[\w.-]+-[0-9a-f]{10}\.js$/);
    if (bundle && !names.has(bundle[0])) await cache.delete(request);
    else if (build && /^\?v=[0-9a-f]{16}$/.test(url.search) && url.search !== '?v=' + build) await cache.delete(request);
  }
}
async function precache() {
  const cache = await caches.open(VERSION);
  await cache.addAll(ASSETS);
  try {
    const [manifest, shell] = await Promise.all([
      fetch(at('./version.json'), { cache: 'no-store', credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)),
      fetch(shellKey(), { cache: 'no-cache', credentials: 'same-origin' })
    ]);
    const names = Array.isArray(manifest && manifest.assets) ? manifest.assets.filter(name => typeof name === 'string' && /^bundle-\d+-[0-9a-f]{10}\.(?:js|css)$/.test(name)) : [];
    if (usable(shell) && htmlOf(shell)) {
      const html = await shell.clone().text();
      const need = bundlesIn(html);
      await fill(cache, [...new Set([...need, ...names, ...(await knowsAccount() ? accountIn(html) : [])])]);
      // Оболочку сохраняем, только если все её файлы уже в кэше — иначе без сети она бы не открылась.
      if (await complete(cache, html)) await put(cache, shellKey(), shell);
    } else await fill(cache, names);
  } catch { /* нет сети или нет сборки — оболочка сохранится при первом открытии */ }
}
async function complete(cache, html) {
  const names = bundlesIn(html);
  if (!names.length) return false;                   // исходники без сборки: работаем как раньше
  for (const name of names) if (!await cache.match(at('./' + name))) return false;
  return true;
}
const buildOf = html => (String(html).match(/<meta name="gimmi-build" content="([0-9a-f]{16})">/) || [])[1] || '';

self.addEventListener('install', event => {
  /* ГИММИ 156.2: новая версия служебного скрипта включается сразу, не дожидаясь закрытия всех вкладок, —
     иначе на iPhone (вкладки живут неделями) прежняя оболочка открывалась бы снова и снова. */
  event.waitUntil(precache().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(cleanOld().then(() => self.clients.claim()));
});
/* Стереть кэши прежних версий — если своя копия полная и оболочка в ней именно этой сборки. Сборка другая — значит уже вышла
   следующая версия и этот скрипт прежний: её кэш в эту минуту собирается, трогать его нельзя. */
async function cleanOld() {
  const cache = await caches.open(VERSION), own = await cache.match(shellKey()), html = own ? await own.text() : '';
  if ('gimi-pwa-' + buildOf(html) !== VERSION || !await complete(cache, html)) return;
  await Promise.all((await caches.keys()).filter(key => /^(?:hochu|gimi)-pwa-/.test(key) && key !== VERSION).map(key => caches.delete(key)));
}

/* Свежая оболочка из сети: сохраняется вместе со своими файлами; о новой сборке сообщаем открытым вкладкам. */
async function refreshShell(request, servedHtml) {
  const response = await fetch(request, { cache: 'no-cache' });
  if (!usable(response) || !htmlOf(response) || !isShell(new URL(response.url))) return response;
  keepShell(response.clone(), servedHtml).catch(() => {});
  return response;
}
/* Сохранить свежую оболочку вместе с её файлами. true — сохранена целиком, её можно открывать. */
async function keepShell(copy, servedHtml) {
  const cache = await caches.open(VERSION);
  const html = await copy.clone().text();
  await fill(cache, [...bundlesIn(html), ...(await knowsAccount() ? accountIn(html) : [])]);
  if (!await complete(cache, html)) return false;
  await put(cache, shellKey(), copy);
  await cleanOld();
  const build = buildOf(html), before = servedHtml === null ? '' : buildOf(servedHtml);
  await trim(cache, [...bundlesIn(html), ...bundlesIn(servedHtml || ''), ...lazyIn(html), ...lazyIn(servedHtml)], build);
  if (servedHtml !== null && build && before && build !== before) {
    for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'gimmi-update-v156', build });
  }
  return true;
}
/* Последняя прежняя версия, которая сохранена целиком. */
async function olderShell() {
  for (const key of (await caches.keys()).filter(name => /^gimi-pwa-/.test(name) && name !== VERSION).reverse()) {
    const cache = await caches.open(key), own = await cache.match(shellKey());
    if (own && await complete(cache, await own.clone().text())) return own;
  }
  return null;
}
/* FIX-008: целой новой версии на устройстве нет, но есть целая прежняя. Новая открывается, только когда пришли все её файлы.
   Файла на сервере нет или сеть не успела — открывается прежняя; остаток докачивается в фоне, следующий заход повторит попытку. */
const SHELL_WAIT = 8000;
async function wholeShell(event, spare) {
  const spareHtml = await spare.clone().text();
  // Файлы прежней версии — и в свой кэш: прежний кэш сотрётся, как только новая версия соберётся. Ответа это не задерживает.
  const copied = caches.open(VERSION).then(cache => fill(cache, bundlesIn(spareHtml))).catch(() => {});
  const attempt = (async () => {
    const response = await fetch(event.request, { cache: 'no-cache' });
    if (!usable(response) || !htmlOf(response) || !isShell(new URL(response.url))) return response.type === 'opaqueredirect' || response.redirected ? response : null;
    const copy = response.clone();
    await copied;
    return await keepShell(copy, spareHtml) ? response : null;
  })().catch(() => null);
  event.waitUntil(attempt);
  const fresh = await Promise.race([attempt, new Promise(resolve => setTimeout(() => resolve(null), SHELL_WAIT))]);
  return fresh || spare;
}
async function shell(event) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(shellKey());
  const html = cached ? await cached.clone().text() : '';
  const whole = !!cached && await complete(cache, html);
  /* Оболочка в кэше от другой сборки (фоновое обновление не успело) — сначала сеть. */
  const foreign = !!cached && !!buildOf(html) && 'gimi-pwa-' + buildOf(html) !== VERSION;
  if (whole && !foreign) {
    event.waitUntil(refreshShell(event.request, html).catch(() => {}));
    return cached;
  }
  const spare = whole ? cached : await olderShell();
  if (spare) return wholeShell(event, spare);
  try { return await refreshShell(event.request, null); }
  catch { return cached || (await caches.match(shellKey())) || (await caches.match(at('./offline.html'))) || Response.error(); }
}

/* 164.3.77 (аудит, п. 063): «Поделиться → ГИММИ» в установленном приложении на Android. Фото и подпись никуда не отправляются:
   ложатся во временный кэш, открывается форма желания, страница забирает их и сразу стирает (share-in-v164.js). */
const SHARE = 'gimmi-share';
async function takeShare(request) {
  try {
    const form = await request.formData();
    await caches.delete(SHARE);
    const cache = await caches.open(SHARE);
    const photos = form.getAll('photo').filter(f => f && f.size && /^image\/(jpeg|png|webp)$/.test(f.type)).slice(0, 5);
    await Promise.all(photos.map((f, i) => cache.put(at('./share/' + i), new Response(f, { headers: { 'content-type': f.type } }))));
    const text = key => String(form.get(key) || '').slice(0, 2000);
    await cache.put(at('./share/text'), new Response(JSON.stringify({ title: text('title'), text: text('text'), photos: photos.length })));
  } catch { /* откроется пустая форма желания */ }
  return Response.redirect(at('./?go=share'), 303);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method === 'POST' && isShell(url) && url.searchParams.has('share')) {
    event.respondWith(takeShare(request));
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(isShell(url) ? shell(event) : fetch(request, { cache: 'no-cache' }).catch(() => caches.match(at('./offline.html'))));
    return;
  }
  /* Собранные файлы содержат отпечаток содержимого в имени, шрифты не меняются, разделы по требованию запрашиваются
     с номером сборки — берём из кэша, сеть только при первом обращении. */
  if (IMMUTABLE.test(url.pathname) || (LAZY.test(url.pathname) && /^\?v=[0-9a-f]{16}$/.test(url.search))) {
    event.respondWith(caches.open(VERSION).then(async cache => {
      const hit = await cache.match(request) || (IMMUTABLE.test(url.pathname) && await caches.match(request));
      if (hit) return hit;
      const response = await fetch(request);
      /* ГИММИ 158 (AUDIT-081): раздел по требованию от другой сборки (старая вкладка после выпуска) не кладём в кэш:
         GitHub Pages отдаёт новый файл под старым номером, и он навсегда остался бы под чужим ключом. */
      const foreign = !IMMUTABLE.test(url.pathname) && LAZY.test(url.pathname) && url.search !== '?v=' + VERSION.slice('gimi-pwa-'.length);
      if (!foreign && response.ok && !response.redirected && !htmlOf(response)) {
        cache.put(request, response.clone()).catch(() => {}); // quota must not block a valid response
      }
      return response;
    }));
    return;
  }
  if (ASSETS.some(path => url.href === at(path))) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});

/* Уведомления на устройство: сервер присылает заголовок и текст, нажатие открывает приложение. */
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'ГИММИ', {
    body: data.body || '',
    icon: './icon/icon-192.png',
    badge: './icon/icon-192.png',
    tag: data.tag || undefined,
    requireInteraction: data.title === 'Входящий звонок', // не исчезает, пока не ответят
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

/* Новый аудит, п. 530: браузер сменил адрес уведомлений (бывает после обновления браузера или очистки) — сообщаем серверу
   новый адрес сразу, не дожидаясь захода на сайт. Прежний адрес и ключ подписки страница кладёт в кэш «gimmi-push»
   (push-v67.js): по ним сервер находит запись (gimmi_push_device). Не получилось — страница сверит подписку при входе. */
const PUSH = 'gimmi-push';
const pushKey = text => Uint8Array.from(atob((text + '='.repeat((4 - (text.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(PUSH), hit = await cache.match(at('./push-state'));
    const state = hit ? await hit.json() : null;
    if (!state || !state.api || !state.endpoint || !state.auth) return;
    const sub = event.newSubscription || (await self.registration.pushManager.getSubscription()) ||
      (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey(state.vapid) }));
    const next = sub.toJSON();
    if (!next.endpoint || next.endpoint === state.endpoint) return;
    const res = await fetch(state.api + '/rest/v1/rpc/gimmi_push_device', {
      method: 'POST',
      headers: { apikey: state.key, Authorization: 'Bearer ' + state.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_endpoint: state.endpoint, p_proof: state.auth, p_new: { endpoint: next.endpoint, p256dh: next.keys.p256dh, auth: next.keys.auth } })
    });
    if (res.ok) await cache.put(at('./push-state'), new Response(JSON.stringify({ ...state, endpoint: next.endpoint, auth: next.keys.auth })));
  })().catch(() => false));
});
