// ГИММИ v127 в браузере: состояние загрузки каждого вложения и повтор только неудавшейся загрузки.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390, 320×568, 430 и компьютер 1440. Браузер — только Chromium.
// Хранилище файлов на стенде — настоящий локальный HTTP-сервер (порт 8721): страница передаёт файл обычным запросом,
// поэтому прогресс настоящий. Сервер пишет объект в storage.objects стенда ОТ ИМЕНИ пользователя — работают действующие
// политики доступа, ограничение частоты и проверки путей. Управляемые сбои: отказ, обрыв, потерянный ответ, задержка,
// истёкший вход. Подписанные ссылки и удаление файлов перехвачены и тоже выполняются в базе стенда от имени пользователя.
// Запуск из рабочей копии: STAND_DB=gimi_v127 node supabase/tests/upload_v127_browser.cjs [папка для скриншотов]
//   MODE=m|s|l|d (390 | 320×568 | 430 | компьютер), ONLY=1,2,… (разделы)
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), zlib = require('zlib');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8720), SPORT = PORT + 1, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.env.SHOTS || process.argv[2] || '';
const HOST_STORAGE = /^https:\/\/vpgzqrwjttyasympoxjm\.supabase\.co\/storage\/v1\/object\//;
const ONLY = (process.env.ONLY || '1,2,3,7,8').split(','); // в CI — главное на телефоне 390; всё: MODE=all ONLY=1,2,3,4,5,6,7,8
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch {} if (Date.now() > end) return false; await sleep(150); } };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const FILES = 'hochu-chat-files-v30', VOICE = 'hochu-voice-v55', PHOTOS = 'hochu-offer-images';
const F = '.overlay.show form.chat-composer', SEND = `${F} .chat-input-row-v137 > button.btn, ${F} > button.btn.primary-v56`, PICK = F + ' input[name=attachment]', ROW = F + ' [data-upload-item-v127]', ACT = a => `${F} [data-upload-act-v127="${a}"]`;

/* ---------- Файлы для проверок ---------- */
function png(w, h, [r, g, b]) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = (r + x * 3) & 255; raw[i + 1] = (g + y * 2) & 255; raw[i + 2] = b; }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PHOTO = { name: 'Фото велосипеда.png', mimeType: 'image/png', buffer: png(160, 120, [40, 110, 80]) };
const PDF = { name: 'Договор.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(40 * 1024, 32)]) };
/* Новый аудит, п. 561: перед отправкой содержимое сверяется с типом, поэтому «документ Word» теста начинается как настоящий:
   подпись архива, оглавление типов и папка word/. */
const DOCX_HEAD = Buffer.from('PK\x03\x04\x14\0\0\0\b\0[Content_Types].xml word/document.xml ', 'latin1');
const docx = (bytes, fill) => Buffer.concat([DOCX_HEAD, Buffer.alloc(bytes - DOCX_HEAD.length, fill)]);
const BIG = { name: 'Архив с документами.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx(9.5 * 1024 * 1024, 7) };
const MID = { name: 'Чертежи.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx(2 * 1024 * 1024, 5) };
const LONG = { name: 'Оченьдлинноеназваниефайлабезпробеловкотороенедолжноломатьвёрсткуформысообщениянаузкомтелефоне_2026_12_24_итоговая_версия_исправленная.pdf', mimeType: 'application/pdf', buffer: PDF.buffer };

/* ---------- Хранилище стенда: настоящий сервер для передачи файла ---------- */
const store = { posts: [], queue: [], slow: 0, gate: null, removes: [], signs: 0, signDown: false, stray: 0, who: null };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
/* Соединения сервера хранилища не переиспользуются: иначе Chromium сам повторяет запрос после обрыва на «старом» соединении. */
const once = { ...cors, connection: 'close' };
const resetStore = () => Object.assign(store, { posts: [], queue: [], slow: 0, gate: null, removes: [], signs: 0, signDown: false, stray: 0 });
function put(who, bucket, name, size, mime) {
  if (!who) return [403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }];
  const b = JSON.parse(admin(`select to_jsonb(b) from storage.buckets b where id = ${q(bucket)}`) || 'null');
  if (!b) return [404, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' }];
  if (b.file_size_limit && size > b.file_size_limit) return [413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' }];
  if (b.allowed_mime_types && !b.allowed_mime_types.includes(mime)) return [415, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${mime} is not supported` }];
  if (Number(admin(`select count(*) from storage.objects where bucket_id = ${q(bucket)} and name = ${q(name)}`))) return [409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }];
  try { S.runAs(who, `insert into storage.objects (bucket_id, name, owner, metadata) values (${q(bucket)}, ${q(name)}, ${q(who.id)}, ${q(JSON.stringify({ size, mimetype: mime }))}::jsonb)`); return [200, { Key: bucket + '/' + name, Id: 'stand' }]; }
  catch (e) { return e.code === '42501' ? [403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }] : [400, { statusCode: '400', error: 'DatabaseError', message: e.message }]; }
}
function storageServer() {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(200, once); return res.end(); }
    const m = req.url.split('?')[0].match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
    if (req.method !== 'POST' || !m) { res.writeHead(404, once); return res.end('{}'); }
    const bucket = decodeURIComponent(m[1]), name = decodeURIComponent(m[2]), auth = req.headers.authorization || '';
    let sub = null; try { sub = JSON.parse(Buffer.from(auth.split('.')[1], 'base64url').toString()).sub; } catch {}
    const who = Object.values(S.people).find(x => x.id === sub), mode = store.queue.shift() || 'ok', mime = req.headers['content-type'] || '';
    const rec = { bucket, name, who: who?.name || null, mode, bytes: 0, aborted: false, stored: false, bearer: /^Bearer .+\..+\..+/.test(auth), upsert: req.headers['x-upsert'], secretInUrl: /token=|apikey=|bearer/i.test(req.url) };
    store.posts.push(rec);
    const reply = (status, body) => { try { res.writeHead(status, { ...once, 'content-type': 'application/json' }); res.end(JSON.stringify(body)); } catch {} };
    req.on('aborted', () => { rec.aborted = true; });
    try {
      for await (const chunk of req) {
        rec.bytes += chunk.length;
        if (mode === 'drop' && rec.bytes > 128 * 1024) { req.socket.destroy(); return; } /* обрыв соединения посреди передачи */
        if (store.slow) await sleep(store.slow);
      }
    } catch { rec.aborted = true; return; }
    if (mode === 'drop') { req.socket.destroy(); return; }
    if (mode === 'expired') return reply(403, { statusCode: '403', error: 'Unauthorized', message: 'jwt expired' });
    if (mode === 'fail500') return reply(500, { statusCode: '500', error: 'Internal', message: 'Internal Server Error' });
    if (mode === 'hold') await new Promise(go => { store.gate = go; }); /* данные приняты, ответ задержан до команды проверки */
    const [status, body] = put(who, bucket, name, rec.bytes, mime);
    rec.stored = status === 200; rec.status = status;
    if (mode === 'lost') { req.socket.destroy(); return; } /* объект сохранён, ответ не вернулся */
    reply(status, body);
  });
}
/* Подписанные ссылки и удаление — в базе стенда от имени вошедшего (действуют политики доступа хранилища). */
async function wire(st, page) {
  await page.route(HOST_STORAGE, async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), p = url.pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    let m;
    try {
      if (method === 'POST' && (m = p.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/))) {
        store.signs += 1;
        if (store.signDown) return route.abort('internetdisconnected');
        const n = st.who ? Number(S.runAs(st.who, `select count(*) from storage.objects where bucket_id = ${q(m[1])} and name = ${q(decodeURIComponent(m[2]))}`)) : 0;
        return n ? json(200, { signedURL: `/object/sign/${m[1]}/${m[2]}?token=stand` }) : json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      }
      if (method === 'DELETE' && (m = p.match(/^\/storage\/v1\/object\/([^/]+)$/))) {
        const names = (JSON.parse(request.postData() || '{}').prefixes || []).map(String); store.removes.push(...names);
        const rows = st.who && names.length ? JSON.parse(S.runAs(st.who, `with d as (delete from storage.objects where bucket_id = ${q(m[1])} and name in (${names.map(q).join(',')}) returning name) select coalesce(jsonb_agg(jsonb_build_object('name', name, 'bucket_id', ${q(m[1])})), '[]'::jsonb) from d`)) : [];
        return json(200, rows);
      }
      if (method === 'POST') { store.stray += 1; return json(500, { message: 'stand: загрузка ушла мимо сервера хранилища стенда' }); }
    } catch (e) { return json(400, { statusCode: '400', error: 'stand', message: e.message }); }
    return route.fallback();
  });
}
const aim = page => page.evaluate(port => { window.HOCHU_CONFIG.supabaseUrl = 'http://localhost:' + port; }, SPORT); /* только адрес передачи файла; остальное идёт в стенд */
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && !!window.gimiUploadV127, null, { timeout: 30000 }).then(() => S.settle(page, 1500));
const start = async (browser, mode, who, extra = {}) => { const st = await S.openBrowser(browser, { desktop: !!mode.desktop, origin: ORIGIN, startAs: who, context: { ...(mode.context || {}), bypassCSP: true /* политика страницы не знает локальное хранилище стенда */, permissions: ['clipboard-read', 'clipboard-write', 'microphone'], ...extra } }), page = await st.open(); await wire(st, page); await ready(page); await aim(page); st.console = []; page.on('console', m => st.console.push(m.text())); return [st, page]; };
/* п. 401: после обновления сайт сам возвращает открытую переписку — ждём её и второй раз не открываем */
const reload = async page => { await page.reload({ waitUntil: 'load' }); await ready(page); await aim(page); page.__back = await page.waitForSelector('.overlay.show form.chat-composer', { timeout: 5000 }).then(() => true, () => false); };

/* ---------- База стенда ---------- */
const chatOpen = (a, b) => { calm(); return S.rpc(a, 'hochu_direct_chat_open_v237', { p_other: b.id }); };
const msgs = chat => Number(admin(`select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(chat)}`));
const linked = chat => Number(admin(`select count(*) from hochu_service_private.chat_files where chat_id = ${q(chat)}`));
const objs = (who, bucket = FILES) => Number(admin(`select count(*) from storage.objects where bucket_id = ${q(bucket)} and split_part(name, '/', 1) = ${q(who.id)}`));
const offerMsgs = offer => Number(admin(`select count(*) from public.messages where offer_id = ${q(offer)}`));
const voices = (kind, ctx) => Number(admin(`select count(*) from hochu_trade_private.voices where kind = ${q(kind)} and context_id = ${q(ctx)}`));
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const seedOffer = (who, wish) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, 'Новый, гарантия год') returning id`).trim(); };

/* ---------- Страница ---------- */
const openDirect = async (page, chat) => { page.__back = false; await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); }); await page.evaluate(id => openDirectChatV237(id), chat); await page.waitForSelector(F, { timeout: 15000 }); await S.settle(page, 1600, 500); };
const openOfferChat = async (page, offer) => { if (page.__back) { page.__back = false; await S.settle(page, 1800, 500); return; } await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); }); await page.evaluate(id => openChat(id), offer); await page.waitForSelector(F, { timeout: 15000 }); await S.settle(page, 1800, 500); };
const view = page => page.evaluate(() => {
  const f = document.querySelector('.overlay.show form.chat-composer'); if (!f) return null;
  const t = f.querySelector('[data-upload-tray-v127]'), shown = el => !!el && !el.hidden && el.offsetParent !== null, text = el => shown(el) ? el.innerText.replace(/\s+/g, ' ').trim() : '';
  const rows = [...(t?.querySelectorAll('[data-upload-item-v127]') || [])].map(r => { const bar = r.querySelector('progress');
    return { state: r.dataset.uploadStateV127, kind: r.dataset.uploadKindV127, name: r.querySelector('[data-upload-name-v127]').textContent, meta: text(r.querySelector('.upload-meta-v127')), status: r.querySelector('[data-upload-status-v127]').textContent,
      percent: r.querySelector('[data-upload-percent-v127]').textContent, reason: text(r.querySelector('[data-upload-reason-v127]')), bar: shown(bar) ? (bar.hasAttribute('value') ? Number(bar.getAttribute('value')) : 'без значения') : null,
      actions: [...r.querySelectorAll('[data-upload-act-v127]')].filter(shown).map(b => (b.textContent === '×' && /^Убрать/.test(b.getAttribute('aria-label') || '') ? 'Убрать' : b.textContent)) /* кнопка «Убрать» с 137 — крестик с подписью */, labels: [...r.querySelectorAll('[data-upload-act-v127]')].map(b => b.getAttribute('aria-label')), thumb: !!r.querySelector('.upload-thumb-v127 img') }; });
  const send = f.querySelector('.chat-input-row-v137 > button.btn');
  return { rows, alert: text(t?.querySelector('[data-upload-alert-v127]')), notice: text(t?.querySelector('[data-upload-notice-v127] p')), noticeActions: [...(t?.querySelectorAll('[data-upload-notice-v127] button') || [])].filter(shown).map(b => b.textContent),
    live: t?.querySelector('[data-upload-live-v127]')?.textContent || '', body: f.elements.body.value, feedback: text(f.querySelector('[data-submit-feedback-v52]')), busy: f.getAttribute('aria-busy'),
    old: !!f.querySelector('[data-attachment-preview-v54]') || !!f.querySelector('[data-upload-progress-v54]'), send: send ? { text: send.innerText.trim(), icon: !!send.querySelector('svg') || send.innerText.trim() === '➤', disabled: send.disabled } : null, picked: f.elements.attachment ? f.elements.attachment.files.length : null,
    label: text(f.querySelector('[data-chat-file-label]')), voice: text(f.querySelector('[data-voice-panel-v55]')) };
});
const row = async page => (await view(page))?.rows[0] || null;
const state = (page, want, ms = 15000) => page.waitForFunction(st => document.querySelector('.overlay.show form.chat-composer [data-upload-item-v127]')?.dataset.uploadStateV127 === st, want, { timeout: ms }).then(() => true).catch(() => false);
const gone = (page, ms = 15000) => page.waitForFunction(() => !!document.querySelector('.overlay.show form.chat-composer') && !document.querySelector('.overlay.show form.chat-composer [data-upload-item-v127]'), null, { timeout: ms }).then(() => true).catch(() => false);
/* SEC-003: между загрузкой и записью сообщения сервер проверяет файл — ждём итога записи, а не 300 мс. */
const unsaved = page => page.waitForFunction(() => /не сохранено|не получен/.test(document.querySelector('.overlay.show form.chat-composer [data-upload-item-v127]')?.textContent || ''), null, { timeout: 15000 }).then(() => true).catch(() => false);
const attach = async (page, file) => { await page.setInputFiles(PICK, file); await S.settle(page, 1500, 100); };
const type = (page, text) => page.fill(F + ' textarea[name=body]', text);
const send = async (page, wait = 300) => { await page.click(SEND); await page.waitForTimeout(wait); };
const fits = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show .modal'), f = document.querySelector('.overlay.show form.chat-composer');
  const wide = [...document.querySelectorAll('.overlay.show [data-upload-tray-v127], .overlay.show [data-upload-tray-v127] *, .overlay.show .upload-photo-v127, .overlay.show .upload-photo-v127 *')].filter(e => e.offsetParent !== null && !e.matches('[data-upload-live-v127]') && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (f && e.getBoundingClientRect().right > f.getBoundingClientRect().right + 1))).map(e => (e.className || e.tagName) + ':' + (e.innerText || '').slice(0, 30));
  const small = [...document.querySelectorAll('.overlay.show [data-upload-act-v127], .overlay.show [data-upload-notice-v127] button, .overlay.show [data-upload-photo-retry-v127]')].filter(e => e.offsetParent !== null && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map(e => e.innerText + ':' + Math.round(e.getBoundingClientRect().height));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide, small };
});
const fitOk = f => f.page && f.modal && !f.wide.length && !f.small.length;
/* Наблюдение за строкой вложения: состояния, проценты, объявления для экранного чтеца и переходы фокуса во время загрузки. */
const watch = page => page.evaluate(() => {
  const w = window.__w127 = { samples: [], live: [], focus: [] };
  w.timer = setInterval(() => { const r = document.querySelector('.overlay.show form.chat-composer [data-upload-item-v127]'); if (!r) return; const bar = r.querySelector('progress'); w.samples.push([r.dataset.uploadStateV127, r.querySelector('[data-upload-percent-v127]').textContent, bar.hidden ? null : bar.getAttribute('value'), r.querySelector('[data-upload-status-v127]').textContent]); }, 40);
  const live = document.querySelector('.overlay.show form.chat-composer [data-upload-live-v127]');
  if (live) { w.observer = new MutationObserver(() => { if (live.textContent) w.live.push(live.textContent); }); w.observer.observe(live, { childList: true, characterData: true, subtree: true }); }
  w.onFocus = e => w.focus.push((e.target.dataset?.uploadActV127 || e.target.name || e.target.tagName) + ''); document.addEventListener('focusin', w.onFocus);
});
const watched = page => page.evaluate(() => { const w = window.__w127; clearInterval(w.timer); w.observer?.disconnect(); document.removeEventListener('focusin', w.onFocus); return { samples: w.samples, live: w.live, focus: w.focus }; });
const login = async (page, who) => { await page.evaluate(() => openAuth()); await page.waitForSelector('.overlay.show input[name=email]', { timeout: 8000 }); await page.fill('.overlay.show input[name=email]', who.email); await page.fill('.overlay.show input[name=password]', 'secret-password'); await page.click('.overlay.show button[type=submit][value=login]'); await S.settle(page, 3000, 500); };
const rpcUrl = name => `**/rest/v1/rpc/${name}`;
/* Сбой сохранения сообщения: mode = 'drop' (запрос не дошёл), 'lost' (сервер выполнил, ответ потерялся), 'error' (сервер отказал). */
const breakSave = async (page, st, name, action, mode) => {
  let used = false;
  const handler = async route => {
    let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {}
    if (used || route.request().method() !== 'POST' || args.p_action !== action || !args.p_data?.path) return route.fallback();
    used = true;
    if (mode === 'error') return route.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: 'P0001', message: 'Достигнут лимит сообщений', details: null, hint: null }) });
    if (mode === 'lost') { try { S.rpc(st.who, name, args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } }
    await route.abort('internetdisconnected');
  };
  await page.route(rpcUrl(name), handler);
  return () => page.unroute(rpcUrl(name), handler);
};
const people = (pre, n, names) => names.map(name => S.addUser('u' + name + pre + n));

/* ====================== 1. Личный чат: путь файла, настоящий прогресс, доступность, вёрстка ====================== */
async function flow(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 1. ЛИЧНЫЙ ЧАТ: СОСТОЯНИЯ И ПРОГРЕСС · ${tag.toUpperCase()} ===`);
  const [a, b] = people(pre, n, ['a', 'b']), chat = chatOpen(a, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — обычное сообщение без вложения работает как раньше');
  await type(p, 'Здравствуйте!'); await send(p, 1500);
  check(`${tag}: сообщение без вложения отправлено, панели вложений нет, файлов не загружалось`, msgs(chat) === 1 && (await view(p)).rows.length === 0 && store.posts.length === 0 && (await view(p)).body === '', [msgs(chat), await view(p), store.posts]);

  console.log('  — выбран файл: строка вложения');
  await attach(p, PHOTO);
  let v = await view(p), r = v.rows[0];
  check(`${tag}: у вложения есть название, размер, предпросмотр, состояние «Ожидает загрузки» и действие «Убрать»`, r && r.name === PHOTO.name && /КБ/.test(r.meta) && r.thumb && r.state === 'waiting' && r.status === 'Ожидает загрузки' && r.actions.join() === 'Убрать' && r.bar === null, v);
  check(`${tag}: состояние — «Ожидает загрузки»; до отправки в хранилище ничего не уходит`, r.status === 'Ожидает загрузки' && store.posts.length === 0 && objs(a) === 0, [r, store.posts]);
  check(`${tag}: прежняя плашка предпросмотра и подпись рядом с «Прикрепить» не дублируют строку`, !v.old && v.label === '', v);
  check(`${tag}: у кнопки понятная подпись для экранного чтеца`, r.labels[0] === 'Убрать из сообщения: ' + PHOTO.name, r.labels);
  let f = await fits(p); check(`${tag}: строка вложения помещается по ширине, кнопки не меньше 44 px`, fitOk(f), f);
  await shot(p, `${pre}-01-waiting`);

  console.log('  — «Убрать» до отправки');
  await p.click(ACT('remove')); await S.settle(p, 1500, 100); v = await view(p);
  check(`${tag}: файл убран из черновика, поле выбора очищено, фокус — на выборе файла`, v.rows.length === 0 && v.picked === 0 && await p.evaluate(() => document.activeElement === document.querySelector('.overlay.show form.chat-composer input[name=attachment]')), await p.evaluate(() => [document.activeElement?.outerHTML.slice(0, 200), document.querySelector('.overlay.show form.chat-composer input[name=attachment]')?.outerHTML]));
  check(`${tag}: после «Убрать» возвращается прежняя подсказка у «Прикрепить»`, ['', 'Фото или файл до 10 МБ'].includes(v.label) /* с 137 подпись видна только экранному чтецу */, v);

  console.log('  — недопустимые файлы');
  await attach(p, { name: 'virus.exe', mimeType: 'application/octet-stream', buffer: Buffer.alloc(2048, 1) }); v = await view(p);
  check(`${tag}: неподдерживаемый формат — понятная причина, строка не создаётся`, v.rows.length === 0 && /«virus\.exe» не добавлен: формат не поддерживается\. Можно прикрепить JPG, PNG, WebP, PDF, TXT, DOCX или XLSX/.test(v.alert) && v.picked === 0, v);
  await attach(p, { name: 'Огромный.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.alloc(10.6 * 1024 * 1024, 1) }); v = await view(p);
  check(`${tag}: превышение размера — названы размер файла и предел 10 МБ`, v.rows.length === 0 && /«Огромный\.docx» не добавлен: размер 10,6 МБ — больше допустимых 10 МБ/.test(v.alert), v);
  await attach(p, { name: 'пусто.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) }); v = await view(p);
  check(`${tag}: пустой файл — «файл пустой»`, v.rows.length === 0 && /«пусто\.txt» не добавлен: файл пустой/.test(v.alert), v);
  check(`${tag}: отказ объявляется экранному чтецу (role=alert), в хранилище ничего не ушло`, await p.evaluate(() => document.querySelector('.overlay.show [data-upload-alert-v127]').getAttribute('role') === 'alert') && store.posts.length === 0);
  f = await fits(p); check(`${tag}: сообщение об отказе помещается по ширине`, fitOk(f), f);
  await attach(p, PDF); v = await view(p);
  check(`${tag}: после допустимого файла сообщение об отказе исчезает`, v.rows.length === 1 && v.alert === '' && !v.rows[0].thumb, v);
  await p.click(ACT('remove')); await S.settle(p, 1500, 100);

  console.log('  — длинное название');
  await attach(p, LONG); v = await view(p); f = await fits(p);
  check(`${tag}: длинное название без пробелов помещается, горизонтальной прокрутки нет`, fitOk(f) && v.rows[0].name === LONG.name.slice(0, 120), [f, v.rows[0]]);
  check(`${tag}: длинное название занимает не больше двух строк, полное — в подсказке`, await p.evaluate(() => { const el = document.querySelector('.overlay.show [data-upload-name-v127]'); return el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) * 2 + 2 && el.title.length >= 100; }));
  await shot(p, `${pre}-02-long`);
  await p.click(ACT('remove')); await S.settle(p, 1500, 100);

  console.log('  — отправка большого файла по медленной сети: настоящий прогресс');
  store.slow = 22;
  await attach(p, BIG); await type(p, 'Документы во вложении');
  await p.focus(F + ' textarea[name=body]'); await watch(p);
  await send(p, 0);
  check(`${tag}: во время передачи — «Загружается» и «Отменить»`, await state(p, 'uploading') && (r = await row(p)) && r.actions.join() === 'Отменить' && r.labels[0] === 'Отменить загрузку: ' + BIG.name, r);
  await S.settle(p, 700); f = await fits(p); await shot(p, `${pre}-03-uploading`);
  check(`${tag}: строка с прогрессом помещается по ширине`, fitOk(f), f);
  check(`${tag}: после передачи сообщение сохранено и строка вложения ушла`, await gone(p, 30000) && await until(() => msgs(chat) === 2));
  const w = await watched(p), up = w.samples.filter(s => s[0] === 'uploading'), nums = up.map(s => s[1]).filter(Boolean).map(s => parseInt(s, 10)), distinct = [...new Set(nums)];
  check(`${tag}: процент настоящий: растёт по мере передачи, есть промежуточные значения, назад не идёт`, distinct.length >= 3 && distinct.some(x => x > 0 && x < 100) && nums.every((x, i) => i === 0 || x >= nums[i - 1]), distinct);
  check(`${tag}: полоса прогресса совпадает с показанным процентом`, up.filter(s => s[1]).every(s => String(parseInt(s[1], 10)) === String(s[2])), up.slice(0, 5));
  check(`${tag}: до первых данных о передаче процент не выдумывается (полоса без значения)`, up.length > 0 && (up[0][1] !== '' || up[0][2] === null), up[0]);
  check(`${tag}: этап после передачи данных показан отдельно («хранилище сохраняет файл» / «сохраняем сообщение»)`, w.samples.some(s => s[0] === 'stored' && /Данные переданы — хранилище сохраняет файл/.test(s[3])) || w.samples.some(s => s[0] === 'saving' && /Файл загружен — сохраняем сообщение/.test(s[3])), [...new Set(w.samples.map(s => s[0] + ':' + s[3]))]);
  check(`${tag}: экранному чтецу — только смена состояния (не больше трёх объявлений), проценты не объявляются`, w.live.length >= 1 && w.live.length <= 3 && w.live.every(t => !/%/.test(t)), w.live);
  check(`${tag}: обновления прогресса не перехватывают фокус`, w.focus.filter(x => ['cancel', 'retry', 'remove'].includes(x)).length === 0, w.focus);
  store.slow = 0;
  v = await view(p);
  check(`${tag}: файл передан один раз, объект и связь с сообщением — по одному, текст очищен`, store.posts.length === 1 && store.posts[0].stored && objs(a) === 1 && linked(chat) === 1 && v.body === '' && v.picked === 0, [store.posts, objs(a), linked(chat), v]);
  check(`${tag}: передача шла с ключом входа пользователя в заголовке, без перезаписи и без ключей в адресе`, store.posts[0].bearer && store.posts[0].upsert === 'false' && !store.posts[0].secretInUrl && store.posts[0].who === a.name, store.posts[0]);
  check(`${tag}: путь файла — в папке отправителя и этого чата`, store.posts[0].name.startsWith(a.id + '/' + chat + '/') && /\.docx$/.test(store.posts[0].name), store.posts[0].name);
  check(`${tag}: в переписке появилось сообщение с файлом`, await until(() => p.evaluate(name => [...document.querySelectorAll('.overlay.show .dm-file b')].some(el => el.textContent.includes(name)), BIG.name), 9000));
  /* Объявление ставится с задержкой 400 мс (чтобы чтец не перебивал сам себя), поэтому ждём его, а не читаем область сразу. */
  check(`${tag}: объявлено об отправке`, w.live.some(t => /отправлено/.test(t)) || await until(async () => /Сообщение с файлом «Архив с документами\.docx» отправлено\./.test((await view(p)).live), 3000), [(await view(p)).live, w.live]);

  console.log('  — клавиатура');
  await p.focus(PICK);
  check(`${tag}: выбор файла доступен с клавиатуры (поле получает фокус, у него есть название)`, await p.evaluate(() => { const i = document.querySelector('.overlay.show form.chat-composer input[name=attachment]'); return document.activeElement === i && i.offsetParent !== null && /файл/i.test(i.getAttribute('aria-label') || i.closest('label').innerText); }), await p.evaluate(() => { const i = document.querySelector('.overlay.show form.chat-composer input[name=attachment]'); return [document.activeElement === i, i.offsetParent !== null, i.outerHTML, getComputedStyle(i).display]; }));
  await attach(p, PHOTO); await p.focus(ACT('remove')); await p.keyboard.press('Enter'); await S.settle(p, 1500, 100);
  check(`${tag}: «Убрать» срабатывает с клавиатуры`, (await view(p)).rows.length === 0);

  console.log('  — в журналы и аналитику ничего лишнего');
  const leak = text => /eyJ|Bearer |access_token|token=|\/object\/sign\/|Архив с документами|Фото велосипеда|Договор\.pdf/.test(text);
  check(`${tag}: в консоли страницы нет ключей, ссылок и названий файлов`, !A.console.some(leak), A.console.filter(leak).slice(0, 3));
  const saved = await p.evaluate(() => Object.entries({ ...localStorage, ...sessionStorage }).filter(([k]) => /upload_v127/.test(k)).map(([k, val]) => k + '=' + val));
  check(`${tag}: после отправки на устройстве не осталось отметок о вложении`, saved.length === 0, saved);
  check(`${tag}: в аналитику (gimi_launch_v62) не уходили данные о файлах`, Number(admin(`select count(*) from pg_catalog.pg_tables where schemaname = 'gimi_launch_private'`)) >= 0 && !A.log.some(x => /launch_v62/.test(x) && leak(x)));
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  check(`${tag}: загрузка не уходила мимо сервера хранилища`, store.stray === 0, store.stray);
  await A.ctx.close();
}

/* ====================== 2. Сбой загрузки: «Повторить» только для неудавшегося, обрыв, потерянный ответ хранилища ====================== */
async function failures(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 2. СБОЙ ЗАГРУЗКИ И ПОВТОР · ${tag.toUpperCase()} ===`);
  const [a, b] = people(pre, n, ['c', 'd']), chat = chatOpen(a, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — хранилище отказало');
  store.queue = ['fail500'];
  await attach(p, PDF); await type(p, 'Вот договор');
  await send(p); check(`${tag}: отказ хранилища — «Не удалось загрузить»`, await state(p, 'failed'), await view(p));
  let v = await view(p), r = v.rows[0];
  check(`${tag}: названа причина, доступны «Повторить» и «Убрать»`, r.status === 'Не удалось загрузить' && /Хранилище не приняло файл \(код 500\)/.test(r.reason) && r.actions.join() === 'Повторить,Убрать', r);
  check(`${tag}: подписи кнопок называют файл`, r.labels.join('|') === `Повторить загрузку: ${PDF.name}|Убрать из сообщения: ${PDF.name}`, r.labels);
  check(`${tag}: текст сообщения и файл остались в форме, сообщение не создано`, v.body === 'Вот договор' && v.picked === 1 && msgs(chat) === 0 && objs(a) === 0, [v, msgs(chat)]);
  check(`${tag}: причина сказана один раз — в строке вложения; общего красного сообщения формы нет, кнопка отправки прежняя и доступна`, v.feedback === '' && v.send.icon && !v.send.disabled && v.busy === null, v);
  await S.settle(p, 600); v = await view(p);
  check(`${tag}: объявлено экранному чтецу один раз, с причиной`, /Файл «Договор\.pdf»: не удалось загрузить\. .*Можно повторить или убрать\./.test(v.live), v.live);
  let f = await fits(p); check(`${tag}: строка с ошибкой и кнопками помещается по ширине`, fitOk(f), f);
  await shot(p, `${pre}-04-failed`);

  console.log('  — «Повторить»: загружается только файл, сообщение не уходит');
  await p.click(ACT('retry'));
  check(`${tag}: после «Повторить» файл загружен — «Готов к отправке»`, await state(p, 'ready'), await view(p));
  v = await view(p); r = v.rows[0];
  check(`${tag}: повтор передал только этот файл (второй запрос), сообщение не отправлено`, store.posts.length === 2 && store.posts[1].stored && objs(a) === 1 && msgs(chat) === 0 && linked(chat) === 0, [store.posts, msgs(chat)]);
  check(`${tag}: состояние «Готов к отправке», текст на месте, доступно «Убрать»`, r.status === 'Готов к отправке' && v.body === 'Вот договор' && r.actions.join() === 'Убрать', [r, v.body]);
  await shot(p, `${pre}-05-ready`);
  await send(p);
  check(`${tag}: отправка использует уже загруженный файл: новых передач нет, сообщение одно`, await gone(p) && await until(() => msgs(chat) === 1) && store.posts.length === 2 && linked(chat) === 1 && objs(a) === 1, [store.posts.length, msgs(chat), linked(chat)]);

  console.log('  — обрыв соединения посреди передачи');
  calm(); resetStore(); store.queue = ['drop'];
  await attach(p, MID); await type(p, 'Чертежи');
  await send(p); check(`${tag}: обрыв — «Не удалось загрузить: нет соединения»`, await state(p, 'failed') && /Нет соединения с интернетом/.test((await row(p)).reason), await view(p));
  check(`${tag}: после обрыва ничего не сохранено, текст и файл на месте`, objs(a) === 1 && msgs(chat) === 1 && (await view(p)).body === 'Чертежи' && (await view(p)).picked === 1);

  console.log('  — ответ хранилища потерялся (файл сохранён, ответа нет)');
  store.queue = ['lost'];
  await p.click(ACT('retry'));
  check(`${tag}: потерянный ответ выглядит как сбой сети`, await until(async () => store.posts.length === 2 && (await row(p))?.state === 'failed'), [store.posts, await row(p)]);
  check(`${tag}: файл при этом уже лежит в хранилище, сообщение не создано`, objs(a) === 2 && msgs(chat) === 1);
  await p.click(ACT('retry'));
  check(`${tag}: «Повторить» находит уже сохранённый файл и не передаёт его второй раз`, await state(p, 'ready') && store.posts.length === 2 && /уже был в хранилище — повторная передача не понадобилась/.test((await row(p)).reason), [store.posts.length, await row(p)]);
  await send(p);
  check(`${tag}: сообщение сохранено один раз, файл один, дублей нет`, await gone(p) && await until(() => msgs(chat) === 2) && linked(chat) === 2 && objs(a) === 2 && store.posts.length === 2, [msgs(chat), linked(chat), objs(a), store.posts.length]);

  console.log('  — потерянный ответ хранилища и сразу повторная отправка (без «Повторить»)');
  calm(); resetStore(); store.queue = ['lost'];
  await attach(p, PHOTO); await type(p, 'Фото');
  await send(p); check(`${tag}: первая отправка — сбой сети`, await state(p, 'failed'), await row(p));
  await send(p);
  check(`${tag}: повторная отправка не передаёт файл заново и сохраняет одно сообщение`, await gone(p) && await until(() => msgs(chat) === 3) && store.posts.length === 1 && linked(chat) === 3 && objs(a) === 3, [msgs(chat), store.posts.length, objs(a)]);

  console.log('  — ограничение частоты загрузок');
  calm(); resetStore();
  /* Новый аудит, п. 583: считаются уже сохранённые файлы человека за минуту (30) во всех корзинах — здесь это 30 файлов компании. */
  admin(`insert into storage.objects (id, bucket_id, name, owner, created_at) select gen_random_uuid(), 'gimi-corp-files-v145', ${q(a.id)} || '/' || gen_random_uuid() || '/' || gen_random_uuid() || '.pdf', ${q(a.id)}, now() from generate_series(1, 30)`);
  await attach(p, PDF); await type(p, 'Ещё файл'); await send(p);
  check(`${tag}: серверный предел частоты соблюдается: «Слишком много загрузок подряд»`, await state(p, 'failed') && /Слишком много загрузок подряд/.test((await row(p)).reason) && objs(a) === 3, await row(p));
  calm(); admin(`update storage.objects set created_at = now() - interval '2 minutes' where bucket_id = 'gimi-corp-files-v145' and owner = ${q(a.id)}`); await p.click(ACT('retry'));
  check(`${tag}: после паузы «Повторить» проходит`, await state(p, 'ready') && objs(a) === 4, await row(p));
  await p.click(ACT('remove')); await S.settle(p, 600);
  check(`${tag}: «Убрать» у загруженного, но не отправленного файла удаляет его из хранилища; отправленные не тронуты`, await until(() => objs(a) === 3) && linked(chat) === 3 && store.removes.length === 1, [objs(a), store.removes]);
  console.log('  — новый аудит, п. 561: содержимое файла и тип рядом с размером');
  calm(); resetStore();
  const sentBefore = msgs(chat);
  await attach(p, { name: 'Счёт на оплату.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([Buffer.from('MZ\x90\0', 'latin1'), Buffer.alloc(4096, 9)]) }); await type(p, 'Счёт');
  await send(p, 1800); v = await view(p);
  check(`${tag}: «PDF» с содержимым программы не отправляется: причина названа, в хранилище ничего не ушло`, /Это не документ PDF/.test([v.feedback, v.alert, v.rows[0]?.reason].join(' ')) && store.posts.length === 0 && msgs(chat) === sentBefore && objs(a) === 3, v);
  await p.click(ACT('remove')); await S.settle(p, 600);
  check(`${tag}: у отправленного файла рядом с размером назван тип`, await p.evaluate(() => [...document.querySelectorAll('.overlay.show .dm-file p.small')].some(el => /^(Документ PDF|Картинка PNG|Документ Word) · \d+ КБ$/.test(el.textContent.trim()))), await p.evaluate(() => [...document.querySelectorAll('.overlay.show .dm-file p.small')].map(el => el.textContent).slice(0, 4)));

  console.log('  — новый аудит, п. 584: предел на сутки и причина отказа словами');
  calm(); resetStore();
  admin(`insert into storage.objects (id, bucket_id, name, owner, created_at) select gen_random_uuid(), ${q(FILES)}, ${q(a.id + '/' + chat + '/')} || gen_random_uuid() || '.pdf', ${q(a.id)}, now() - interval '3 hours' from generate_series(1, 47)`);
  await attach(p, PDF); await type(p, 'Пятьдесят первый файл за сутки'); await send(p);
  check(`${tag}: 51-й файл за сутки — «Сегодня отправлено 50 файлов — завтра можно снова»`, await state(p, 'failed') && /Сегодня отправлено 50 файлов — завтра можно снова/.test((await row(p)).reason) && objs(a) === 50, await row(p));
  admin(`delete from storage.objects where bucket_id = ${q(FILES)} and owner = ${q(a.id)} and created_at < now() - interval '2 hours'`);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(b.id)}, 'стенд: собеседник ограничен')`);
  await p.click(ACT('retry'));
  check(`${tag}: переписка недоступна — «Переписка закрыта», а не общая фраза`, await until(async () => /Переписка закрыта/.test((await row(p))?.reason || '')) && !/достигнут предел/.test((await row(p)).reason), await row(p));
  admin(`delete from public.hochu_suspensions where user_id = ${q(b.id)}`);
  await p.click(ACT('retry'));
  check(`${tag}: ограничение снято — «Повторить» проходит`, await state(p, 'ready') && objs(a) === 4, await row(p));
  await p.click(ACT('remove')); await S.settle(p, 600);
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 3. Сбой сохранения сообщения после загрузки, потерянный ответ, двойное нажатие ====================== */
async function saving(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 3. СОХРАНЕНИЕ СООБЩЕНИЯ ПОСЛЕ ЗАГРУЗКИ · ${tag.toUpperCase()} ===`);
  const [a, b] = people(pre, n, ['e', 'f']), chat = chatOpen(a, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — файл загружен, сервер отказал в сохранении сообщения');
  let undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'error');
  await attach(p, PDF); await type(p, 'Договор на подпись');
  await send(p); check(`${tag}: файл в хранилище, сообщение не сохранено — «Готов к отправке»`, await unsaved(p) && await state(p, 'ready'), await view(p));
  let v = await view(p), r = v.rows[0];
  check(`${tag}: сбой сохранения отличён от сбоя загрузки: названа причина и сказано, что файл уже в хранилище`, /Сообщение не сохранено: Достигнут лимит сообщений\. Файл уже в хранилище — при повторной отправке он не загружается заново/.test(r.reason) && r.status === 'Готов к отправке', r);
  check(`${tag}: общего красного сообщения формы нет, кнопка отправки прежняя`, v.feedback === '' && v.send.icon && !v.send.disabled, v);
  check(`${tag}: текст и файл на месте; объект загружен, сообщения нет`, v.body === 'Договор на подпись' && v.picked === 1 && objs(a) === 1 && msgs(chat) === 0 && store.posts.length === 1, [v.body, objs(a), msgs(chat)]);
  let f = await fits(p); check(`${tag}: строка с пояснением помещается по ширине`, fitOk(f), f);
  await shot(p, `${pre}-06-save-failed`);
  await undo(); await send(p);
  check(`${tag}: повторная отправка: файл не загружается заново, сообщение и связь — по одному`, await gone(p) && await until(() => msgs(chat) === 1) && store.posts.length === 1 && linked(chat) === 1 && objs(a) === 1, [store.posts.length, msgs(chat), linked(chat)]);

  console.log('  — ответ о сохранении сообщения потерялся (сообщение сохранено)');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'lost');
  await attach(p, PHOTO); await type(p, 'Фото товара');
  await send(p); check(`${tag}: ответа нет — вложение остаётся в форме`, await unsaved(p) && await state(p, 'ready'), await view(p));
  r = await row(p);
  check(`${tag}: честно сказано, что сообщение могло сохраниться и что повтор не создаст дубль`, /Ответ сервера не получен: сообщение могло сохраниться\. Нажми «Отправить» ещё раз — дубля не будет/.test(r.reason), r);
  check(`${tag}: на сервере сообщение уже есть (одно)`, msgs(chat) === 2 && linked(chat) === 2);
  await undo(); await send(p);
  check(`${tag}: повтор после потерянного ответа не создаёт дублей сообщения, файла и связи`, await gone(p) && msgs(chat) === 2 && linked(chat) === 2 && objs(a) === 2 && store.posts.length === 1, [msgs(chat), linked(chat), objs(a), store.posts.length]);

  console.log('  — потерянный ответ, затем «Убрать»: связанный файл не удаляется');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'lost');
  await attach(p, PDF); await type(p, 'Ещё договор'); await send(p); await unsaved(p); await undo();
  await p.click(ACT('remove'));
  check(`${tag}: файл сохранённого сообщения остаётся в хранилище (сервер не даёт удалить связанный файл)`, await until(() => store.removes.length === 1) && objs(a) === 3 && linked(chat) === 3 && msgs(chat) === 3, [store.removes, objs(a), linked(chat)]);
  check(`${tag}: переписка обновилась и показывает сохранённое сообщение`, await until(() => p.evaluate(() => document.querySelectorAll('.overlay.show #directMessagesV237 [data-chat-message-v37]').length >= 3), 9000));

  console.log('  — двойное нажатие «Отправить»');
  calm(); resetStore(); store.slow = 6;
  await attach(p, MID); await type(p, 'Двойное нажатие');
  await p.dblclick(SEND);
  check(`${tag}: двойное нажатие: одна передача файла, одно сообщение, одна связь`, await gone(p, 20000) && await until(() => msgs(chat) === 4) && store.posts.length === 1 && linked(chat) === 4 && objs(a) === 4, [store.posts.length, msgs(chat), linked(chat)]);
  store.slow = 0;

  console.log('  — запрос сохранения не дошёл до сервера');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'drop');
  await attach(p, PDF); await type(p, 'Третий договор'); await send(p); await unsaved(p); await undo();
  check(`${tag}: сообщение не сохранено, файл загружен один раз`, msgs(chat) === 4 && store.posts.length === 1 && objs(a) === 5);
  await p.dblclick(SEND);
  check(`${tag}: повтор (двойным нажатием) — одно сообщение, файл не загружался заново`, await gone(p) && await until(() => msgs(chat) === 5) && linked(chat) === 5 && store.posts.length === 1 && objs(a) === 5, [msgs(chat), linked(chat), store.posts.length]);
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 4. Отмена, поздний ответ, закрытие формы ====================== */
async function cancelling(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 4. ОТМЕНА И ПОЗДНИЙ ОТВЕТ · ${tag.toUpperCase()} ===`);
  const [a, b] = people(pre, n, ['g', 'h']), chat = chatOpen(a, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — «Отменить» во время передачи');
  store.slow = 40;
  await attach(p, BIG); await type(p, 'Большой архив'); await send(p, 0); await state(p, 'uploading'); await S.settle(p, 500);
  await p.click(ACT('cancel'));
  check(`${tag}: после «Отменить» — состояние «Отменено», доступны «Повторить» и «Убрать»`, await state(p, 'cancelled') && (await row(p)).actions.join() === 'Повторить,Убрать' && (await row(p)).status === 'Отменено', await row(p));
  check(`${tag}: запрос к хранилищу действительно прерван`, await until(() => store.posts[0]?.aborted === true, 8000), store.posts);
  let v = await view(p);
  check(`${tag}: отмена — не ошибка: красного сообщения формы нет, кнопка отправки прежняя, форма снова доступна`, v.feedback === '' && v.send.icon && !v.send.disabled && v.busy === null, v);
  check(`${tag}: текст и файл остались, сообщение не создано, файл не сохранён`, v.body === 'Большой архив' && v.picked === 1 && msgs(chat) === 0 && objs(a) === 0, [v.body, msgs(chat), objs(a)]);
  check(`${tag}: после нажатия фокус остался в строке вложения (на «Повторить»)`, await p.evaluate(() => document.activeElement?.dataset?.uploadActV127 === 'retry'));
  check(`${tag}: отмена объявлена`, /загрузка отменена/.test(v.live), v.live);
  let f = await fits(p); check(`${tag}: строка «Отменено» помещается по ширине`, fitOk(f), f);
  await shot(p, `${pre}-07-cancelled`);
  store.slow = 0;

  console.log('  — отмена, когда данные уже переданы, и поздний ответ хранилища');
  calm(); store.queue = ['hold'];
  await p.click(ACT('retry'));
  check(`${tag}: данные переданы, идёт сохранение в хранилище — это показано отдельно, «Отменить» доступно`, await state(p, 'stored', 30000) && /Данные переданы — хранилище сохраняет файл/.test((await row(p)).status) && (await row(p)).actions.join() === 'Отменить', await row(p));
  await p.click(ACT('cancel')); await state(p, 'cancelled');
  const before = objs(a); store.gate?.(); /* хранилище завершает сохранение уже после отмены */
  check(`${tag}: хранилище всё же сохранило файл после отмены (поздний ответ)`, await until(() => objs(a) === before + 1, 8000), [before, objs(a)]);
  await S.settle(p, 900); v = await view(p);
  check(`${tag}: поздний ответ не вернул файл в «загруженные» и не отправил сообщение`, v.rows[0].state === 'cancelled' && msgs(chat) === 0 && linked(chat) === 0 && v.body === 'Большой архив', [v.rows[0], msgs(chat)]);
  await p.click(ACT('remove'));
  check(`${tag}: «Убрать» удаляет оставшийся без сообщения файл из хранилища`, await until(() => objs(a) === 0, 8000) && (await view(p)).rows.length === 0, [objs(a), store.removes]);

  console.log('  — отмена и «Повторить»: файл, успевший сохраниться, повторно не передаётся');
  calm(); resetStore(); store.queue = ['hold'];
  await attach(p, MID); await send(p, 0); await state(p, 'stored', 20000);
  await p.click(ACT('cancel')); await state(p, 'cancelled'); store.gate?.(); await until(() => objs(a) === 1, 8000);
  await p.click(ACT('retry'));
  check(`${tag}: «Повторить» после отмены: файл уже в хранилище — новой передачи нет, «Готов к отправке»`, await state(p, 'ready') && store.posts.length === 1 && objs(a) === 1, [store.posts.length, await row(p)]);
  await send(p);
  check(`${tag}: отправка после этого — одно сообщение, один файл`, await gone(p) && await until(() => msgs(chat) === 1) && linked(chat) === 1 && objs(a) === 1 && store.posts.length === 1, [msgs(chat), linked(chat)]);

  console.log('  — закрытие переписки во время передачи');
  calm(); resetStore(); store.slow = 40;
  await attach(p, BIG); await type(p, 'Не отправится'); await send(p, 0); await state(p, 'uploading'); await S.settle(p, 1500, 100);
  await p.click('.overlay.show .modalhead .close');
  check(`${tag}: закрытие формы прерывает запрос к хранилищу`, await until(() => store.posts[0]?.aborted === true, 8000), store.posts);
  await S.settle(p, 1500, 500);
  check(`${tag}: после закрытия сообщение не создано, файлов без сообщения не осталось`, msgs(chat) === 1 && objs(a) === 1 && linked(chat) === 1, [msgs(chat), objs(a)]);
  check(`${tag}: ссылка предпросмотра и отметка на устройстве освобождены`, await p.evaluate(() => !Object.keys(sessionStorage).some(k => /upload_v127/.test(k) && sessionStorage.getItem(k) !== '{}') && window.gimiUploadV127.pending(document.querySelector('form.chat-composer')) === 0));
  store.slow = 0;
  await openDirect(p, chat);
  check(`${tag}: при новом открытии переписки нет ни строки вложения, ни ложного пояснения`, (await view(p)).rows.length === 0 && (await view(p)).notice === '', await view(p));

  console.log('  — закрытие переписки, когда данные уже переданы (поздний ответ после закрытия)');
  calm(); resetStore(); store.queue = ['hold'];
  await attach(p, MID); await send(p, 0); await state(p, 'stored', 20000);
  await p.click('.overlay.show .modalhead .close'); await S.settle(p, 1500, 100); store.gate?.();
  check(`${tag}: файл, сохранённый хранилищем после закрытия формы, убран; сообщение не отправлено`, await until(() => store.removes.length >= 1 && objs(a) === 1, 9000) && msgs(chat) === 1 && linked(chat) === 1, [objs(a), store.removes, msgs(chat)]);
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 5. Перезагрузка страницы ====================== */
async function reloading(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 5. ПЕРЕЗАГРУЗКА · ${tag.toUpperCase()} ===`);
  const [a, b] = people(pre, n, ['i', 'j']), chat = chatOpen(a, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — файл выбран, страница перезагружена');
  await attach(p, PHOTO); await type(p, 'Текст до перезагрузки');
  await reload(p); await openDirect(p, chat); await S.settle(p, 800);
  let v = await view(p);
  check(`${tag}: после перезагрузки файл не показан как восстановленный`, v.rows.length === 0 && v.picked === 0, v);
  check(`${tag}: объяснено, что файл нужно выбрать заново`, /Файл «Фото велосипеда\.png» \(\d+ КБ\) не отправлен\. После перезагрузки страницы браузер не отдаёт выбранный файл — выбери его заново\./.test(v.notice) && v.noticeActions.join() === 'Выбрать файл,Понятно', v);
  check(`${tag}: пояснение — спокойное объявление (role=status), фокус не перехвачен`, await p.evaluate(() => document.querySelector('.overlay.show [data-upload-notice-v127]').getAttribute('role') === 'status' && !document.querySelector('.overlay.show [data-upload-notice-v127]').contains(document.activeElement)));
  let f = await fits(p); check(`${tag}: пояснение помещается по ширине, кнопки не меньше 44 px`, fitOk(f), f);
  await shot(p, `${pre}-08-reload`);
  await p.click(F + ' [data-upload-notice-v127] button:last-child'); await S.settle(p, 1500, 100);
  check(`${tag}: «Понятно» скрывает пояснение`, (await view(p)).notice === '');
  await openDirect(p, chat); await S.settle(p, 600);
  check(`${tag}: пояснение показывается один раз`, (await view(p)).notice === '');

  console.log('  — «Выбрать файл» из пояснения');
  await attach(p, PDF); await reload(p); await openDirect(p, chat); await S.settle(p, 800);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8000 }), p.click(F + ' [data-upload-notice-v127] button:first-child')]);
  await chooser.setFiles(PDF); await S.settle(p, 1500, 100); v = await view(p);
  check(`${tag}: «Выбрать файл» открывает выбор; после выбора — обычная строка вложения, пояснение скрыто`, v.rows.length === 1 && v.rows[0].state === 'waiting' && v.notice === '', v);
  await p.click(ACT('remove')); await S.settle(p, 1500, 100);

  console.log('  — файл загружен, сообщение не сохранено, перезагрузка');
  calm(); resetStore();
  let undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'error');
  await attach(p, PDF); await type(p, 'Договор'); await send(p); await unsaved(p); await undo();
  check(`${tag}: перед перезагрузкой файл лежит в хранилище без сообщения`, objs(a) === 1 && linked(chat) === 0);
  await reload(p); await openDirect(p, chat);
  check(`${tag}: после перезагрузки неиспользованный файл удалён из хранилища`, await until(() => objs(a) === 0, 9000), [objs(a), store.removes]);
  check(`${tag}: показано «не отправлен — выбери заново», сообщение не создано`, await until(async () => /Файл «Договор\.pdf» .* не отправлен/.test((await view(p)).notice), 6000) && msgs(chat) === 0, await view(p));

  console.log('  — сообщение сохранено, ответ потерялся, перезагрузка');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'lost');
  await attach(p, PHOTO); await type(p, 'Фото'); await send(p); await unsaved(p); await undo();
  await reload(p); await openDirect(p, chat); await S.settle(p, 1500, 500);
  v = await view(p);
  check(`${tag}: файл сохранённого сообщения не удалён, ложного «не отправлен» нет`, objs(a) === 1 && linked(chat) === 1 && msgs(chat) === 1 && v.notice === '' && store.removes.length === 1, [objs(a), linked(chat), v.notice, store.removes]);
  check(`${tag}: сообщение с файлом видно в переписке`, await until(() => p.evaluate(() => !!document.querySelector('.overlay.show .dm-file')), 9000));

  console.log('  — вкладка-двойник не трогает вложение, которое ещё ждёт отправки в исходной вкладке');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'error');
  await attach(p, PDF); await type(p, 'Жду во второй вкладке'); await send(p); await unsaved(p); await undo();
  const mark = await p.evaluate(id => sessionStorage.getItem('gimi_upload_v127:' + id), a.id), had = objs(a), base = msgs(chat);
  const p2 = await A.open(); await wire(A, p2); await ready(p2); await aim(p2);
  await p2.evaluate(([id, value]) => sessionStorage.setItem('gimi_upload_v127:' + id, value), [a.id, mark]); /* так выглядит продублированная вкладка */
  await openDirect(p2, chat); await S.settle(p2, 1500, 500);
  check(`${tag}: вкладка-двойник не удаляет файл и не показывает ложное пояснение`, !!mark && objs(a) === had && store.removes.length === 0 && (await view(p2)).notice === '', [mark, objs(a), had, store.removes, await view(p2)]);
  await p2.close(); await send(p);
  check(`${tag}: исходная вкладка после этого отправляет сообщение с уже загруженным файлом`, await gone(p) && await until(() => msgs(chat) === base + 1) && store.posts.length === 1 && linked(chat) === base + 1, [msgs(chat), store.posts.length]);

  console.log('  — проверить не удалось (нет связи с хранилищем)');
  calm(); resetStore();
  undo = await breakSave(p, A, 'hochu_comfort_v54', 'send', 'error');
  await attach(p, PDF); await send(p); await unsaved(p); await undo();
  await reload(p);
  const down = route => route.request().method() === 'DELETE' ? route.abort('internetdisconnected') : route.fallback();
  await p.route(HOST_STORAGE, down);
  await openDirect(p, chat);
  check(`${tag}: если проверить не удалось — так и сказано, без «успешно»`, await until(async () => /Не удалось проверить, отправлен ли файл «Договор\.pdf»\. Обнови переписку: если сообщения нет, выбери файл заново\./.test((await view(p)).notice), 8000), await view(p));
  await p.unroute(HOST_STORAGE, down);

  console.log('  — отметка другого аккаунта не показывается');
  check(`${tag}: отметка о вложении хранится во вкладке отдельно для аккаунта`, await p.evaluate(id => Object.keys(sessionStorage).filter(k => /upload_v127/.test(k)).every(k => k === 'gimi_upload_v127:' + id) && !Object.keys(localStorage).some(k => /upload_v127/.test(k)), a.id));
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 6. Выход, смена аккаунта, истёкший вход, блокировка ====================== */
async function accounts(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 6. АККАУНТ И ДОСТУП · ${tag.toUpperCase()} ===`);
  const [a, b, c] = people(pre, n, ['k', 'l', 'm']), chat = chatOpen(a, b), chat2 = chatOpen(c, b);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, a);
  await openDirect(p, chat);

  console.log('  — истёкший вход: обновление и повтор без дублей');
  store.queue = ['expired'];
  await attach(p, PDF); await type(p, 'После истечения входа'); await send(p);
  check(`${tag}: вход истёк посреди загрузки — он обновлён, файл передан, сообщение одно`, await gone(p) && await until(() => msgs(chat) === 1) && store.posts.length === 2 && store.posts[0].mode === 'expired' && store.posts[1].stored && objs(a) === 1 && linked(chat) === 1, [store.posts, msgs(chat)]);
  check(`${tag}: повтор шёл по тому же пути (дубль файла невозможен)`, store.posts[0].name === store.posts[1].name, store.posts.map(x => x.name));

  console.log('  — вход истёк и не обновляется');
  calm(); resetStore(); store.queue = ['expired'];
  const deny = route => route.fulfill({ status: 400, contentType: 'application/json', headers: cors, body: JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }) });
  await p.route('**/auth/v1/token*', deny);
  await attach(p, PHOTO); await type(p, 'Не уйдёт'); await send(p); await S.settle(p, 3500, 500);
  const after = await p.evaluate(() => ({ user: typeof user !== 'undefined' && !!user, form: !!document.querySelector('.overlay.show form.chat-composer'), row: document.querySelector('.overlay.show [data-upload-item-v127]')?.dataset.uploadStateV127 || '', reason: document.querySelector('.overlay.show [data-upload-reason-v127]')?.textContent || '' }));
  check(`${tag}: без действующего входа сообщение не отправлено, файл не сохранён, дублей нет`, msgs(chat) === 1 && objs(a) === 1 && linked(chat) === 1 && store.posts.length === 1, [msgs(chat), objs(a), store.posts]);
  check(`${tag}: старая форма не продолжает работу: либо она закрыта выходом, либо показано «Вход в аккаунт истёк»`, !after.form || (after.row === 'failed' && /Вход в аккаунт истёк/.test(after.reason)), after);
  console.log(`    (после неудачного обновления входа: вошёл=${after.user}, форма=${after.form}, строка=${after.row || '—'})`);
  await p.unroute('**/auth/v1/token*', deny);
  if (!after.user) { A.who = a; await login(p, a); await aim(p); }
  await openDirect(p, chat);

  console.log('  — выход во время передачи');
  calm(); resetStore(); store.slow = 40;
  await attach(p, BIG); await type(p, 'Выйду во время загрузки'); await send(p, 0); await state(p, 'uploading'); await S.settle(p, 1500, 100);
  await p.evaluate(() => signOut());
  check(`${tag}: выход прерывает запрос к хранилищу`, await until(() => store.posts[0]?.aborted === true, 8000), store.posts);
  await S.settle(p, 2000, 500); store.slow = 0;
  check(`${tag}: после выхода сообщение не создано, форма закрыта`, msgs(chat) === 1 && linked(chat) === 1 && await p.evaluate(() => !document.querySelector('.overlay.show form.chat-composer')), [msgs(chat)]);

  console.log('  — другой аккаунт на том же устройстве');
  await login(p, c); await aim(p);
  check(`${tag}: вошёл другой аккаунт`, await p.evaluate(id => typeof user !== 'undefined' && user?.id === id, c.id));
  await openDirect(p, chat2); await S.settle(p, 600);
  let v = await view(p);
  check(`${tag}: у другого аккаунта нет ни чужого вложения, ни чужого пояснения`, v.rows.length === 0 && v.notice === '' && v.picked === 0 && v.body === '', v);
  resetStore(); calm();
  await attach(p, PDF); await type(p, 'От другого аккаунта'); await send(p);
  check(`${tag}: новый аккаунт отправляет своё вложение в свой чат; чужой чат не затронут`, await gone(p) && await until(() => msgs(chat2) === 1) && linked(chat2) === 1 && msgs(chat) === 1 && store.posts[0].name.startsWith(c.id + '/' + chat2 + '/'), [msgs(chat2), msgs(chat), store.posts]);

  console.log('  — собеседник ограничил общение, пока форма открыта');
  calm(); resetStore();
  await attach(p, PHOTO); await type(p, 'После блокировки');
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(b.id)}, 'стенд v127')`);
  await send(p);
  check(`${tag}: потеря доступа: сервер не принимает файл — «Нет доступа», сообщение не создано`, await state(p, 'failed') && /Нет доступа: переписка недоступна/.test((await row(p)).reason) && msgs(chat2) === 1 && objs(c) === 1, [await row(p), msgs(chat2), objs(c)]);
  await p.click(ACT('retry')); await S.settle(p, 1500, 500);
  check(`${tag}: «Повторить» при потерянном доступе снова отклоняется сервером, ничего не сохраняется`, (await row(p)).state === 'failed' && objs(c) === 1 && msgs(chat2) === 1, [await row(p), objs(c)]);
  admin(`delete from public.hochu_suspensions where user_id = ${q(b.id)}`);
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 7. Голосовые сообщения: переписка по предложению и личный чат ====================== */
async function voice(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 7. ГОЛОСОВЫЕ И ПЕРЕПИСКА ПО ПРЕДЛОЖЕНИЮ · ${tag.toUpperCase()} ===`);
  const [buyer, seller] = people(pre, n, ['n', 'o']), wish = seedWish(buyer, `Велосипед ${pre}${n}`), offer = seedOffer(seller, wish), chat = chatOpen(buyer, seller);
  resetStore(); calm();
  const [A, p] = await start(browser, mode, buyer);
  await openOfferChat(p, offer);
  if (!await p.evaluate(() => { const b = document.querySelector('.overlay.show [data-voice-start-v55]'); return !!b && !b.disabled; })) { console.log('  не проверено: запись голоса в этом браузере недоступна'); await A.ctx.close(); return; }
  const record = async () => { await p.click(F + ' [data-voice-start-v55]'); await p.waitForSelector(F + ' [data-voice-panel-v55] .btn', { timeout: 8000 }); await S.settle(p, 1300, 500); await p.click(F + ' [data-voice-panel-v55] .btn'); await p.waitForSelector(ROW, { timeout: 8000 }); await S.settle(p, 1500, 100); };

  console.log('  — обычное сообщение в переписке по предложению работает как раньше');
  await type(p, 'Добрый день, ещё актуально?'); await send(p, 1500);
  check(`${tag}: текст без вложений отправлен, панель вложений не появилась`, offerMsgs(offer) === 1 && (await view(p)).rows.length === 0 && store.posts.length === 0, [offerMsgs(offer), await view(p)]);
  check(`${tag}: в переписке по предложению нет выбора файла (как и раньше — только голосовые)`, await p.evaluate(() => !document.querySelector('.overlay.show form.chat-composer input[name=attachment]')));

  console.log('  — запись готова: строка вложения');
  await record();
  let v = await view(p), r = v.rows[0];
  check(`${tag}: у голосового есть название с длительностью, размер, состояние «Ожидает загрузки»`, r && r.kind === 'voice' && /^Голосовое сообщение · 0:0\d$/.test(r.name) && /КБ/.test(r.meta) && r.state === 'waiting', v);
  check(`${tag}: прежняя панель записи с прослушиванием и «Удалить запись» на месте, лишней кнопки «Убрать» нет`, /прослушай перед отправкой/.test(v.voice) && r.actions.length === 0 && await p.evaluate(() => !!document.querySelector('.overlay.show [data-voice-panel-v55] audio')), v);
  let f = await fits(p); check(`${tag}: строка голосового помещается по ширине`, fitOk(f), f);

  console.log('  — сбой загрузки голосового и «Повторить»');
  store.queue = ['fail500'];
  await send(p); check(`${tag}: отказ хранилища — «Не удалось загрузить» с «Повторить» и «Убрать»`, await state(p, 'failed') && (await row(p)).actions.join() === 'Повторить,Убрать', await row(p));
  check(`${tag}: подписи кнопок говорят о голосовом сообщении; сообщение не создано`, (await row(p)).labels.join('|') === 'Повторить загрузку: голосовое сообщение|Убрать из сообщения: голосовое сообщение' && voices('offer', offer) === 0 && offerMsgs(offer) === 1, await row(p));
  await shot(p, `${pre}-09-voice-failed`);
  await p.click(ACT('retry'));
  check(`${tag}: «Повторить» загружает только запись; сообщение ещё не отправлено`, await state(p, 'ready') && store.posts.length === 2 && objs(buyer, VOICE) === 1 && voices('offer', offer) === 0, [store.posts, await row(p)]);
  await send(p);
  check(`${tag}: отправка использует загруженную запись: голосовое одно, повторной передачи нет`, await gone(p) && await until(() => voices('offer', offer) === 1) && store.posts.length === 2 && offerMsgs(offer) === 2 && objs(buyer, VOICE) === 1, [voices('offer', offer), store.posts.length, offerMsgs(offer)]);
  check(`${tag}: панель записи убрана, голосовое появилось в переписке`, (await view(p)).voice === '' && await until(() => p.evaluate(() => !!document.querySelector('.overlay.show [data-voice-message-v55] button, .overlay.show [data-voice-message-v55] audio')), 9000));

  console.log('  — голосовое: сбой сохранения сообщения после загрузки');
  calm(); resetStore();
  let undo = await breakSave(p, A, 'hochu_trade_v55', 'voice_send', 'lost');
  await record(); await send(p);
  check(`${tag}: ответ о сохранении потерялся — запись остаётся, сказано про возможное сохранение`, await state(p, 'ready') && /Ответ сервера не получен: сообщение могло сохраниться/.test((await row(p)).reason) && (await row(p)).actions.join() === 'Убрать', await row(p));
  await undo(); await send(p);
  check(`${tag}: повтор не создаёт дубль голосового и не передаёт запись заново`, await gone(p) && voices('offer', offer) === 2 && offerMsgs(offer) === 3 && store.posts.length === 1 && objs(buyer, VOICE) === 2, [voices('offer', offer), offerMsgs(offer), store.posts.length]);

  console.log('  — голосовое: отмена во время передачи и «Убрать»');
  calm(); resetStore(); store.queue = ['hold'];
  await record(); await send(p, 0); await state(p, 'stored', 15000);
  await p.click(ACT('cancel'));
  check(`${tag}: отмена голосового — «Отменено», красной ошибки формы нет`, await state(p, 'cancelled') && (await view(p)).feedback === '', await view(p));
  store.gate?.(); await until(() => objs(buyer, VOICE) === 3, 8000); await S.settle(p, 700);
  check(`${tag}: поздний ответ хранилища не отправил голосовое`, voices('offer', offer) === 2 && offerMsgs(offer) === 3 && (await row(p)).state === 'cancelled');
  await p.click(ACT('remove'));
  check(`${tag}: «Убрать» удаляет запись из формы и несвязанный файл из хранилища; отправленные записи целы`, await until(() => objs(buyer, VOICE) === 2, 8000) && (await view(p)).rows.length === 0 && (await view(p)).voice === '', [objs(buyer, VOICE), await view(p)]);

  console.log('  — голосовое и перезагрузка');
  await record(); await reload(p); await openOfferChat(p, offer); await S.settle(p, 800);
  v = await view(p);
  check(`${tag}: после перезагрузки запись не показана как восстановленная; объяснено «запиши заново»`, v.rows.length === 0 && /Голосовое сообщение не отправлено\. После перезагрузки страницы запись недоступна — запиши её заново\./.test(v.notice) && v.noticeActions.join() === 'Понятно', v);

  console.log('  — личный чат: голосовое');
  calm(); resetStore();
  await openDirect(p, chat);
  await record(); store.slow = 30; await send(p, 0);
  check(`${tag}: личный чат: голосовое загружается с состоянием и уходит одним сообщением`, await gone(p, 20000) && await until(() => voices('direct', chat) === 1) && msgs(chat) === 1 && store.posts.length === 1 && store.posts[0].name.startsWith(buyer.id + '/direct/' + chat + '/'), [voices('direct', chat), msgs(chat), store.posts]);
  store.slow = 0;
  check(`${tag}: в личном чате файл и голосовое по-прежнему не совмещаются`, await (async () => { await record(); await attach(p, PDF); const x = await view(p); return x.rows.length === 1 && x.rows[0].kind === 'voice' && x.picked === 0; })(), await view(p));
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 8. Несколько файлов: фото в форме предложения ====================== */
async function photos(browser, mode) {
  const { tag, pre } = mode, n = Date.now() % 100000;
  console.log(`\n=== 8. НЕСКОЛЬКО ФАЙЛОВ (ФОТО ПРЕДЛОЖЕНИЯ) · ${tag.toUpperCase()} ===`);
  const [buyer, seller] = people(pre, n, ['p', 'q']), wish = seedWish(buyer, `Самокат ${pre}${n}`);
  resetStore(); calm();
  const [B, p] = await start(browser, mode, seller);
  const form = '.overlay.show .modal form', FIG = form + ' [data-offer-photo-preview-v54] > figure';
  await p.evaluate(id => showRequest(id), wish); await S.settle(p, 1500, 500);
  await p.click(S.wishAction('button[data-on-click^="openOffer("]')); await p.waitForSelector(form + ' [name=price]', { timeout: 10000 }); await S.settle(p, 900);
  await p.fill(form + ' [name=price]', '61000'); await p.fill(form + ' [name=description]', 'Самокат в наличии, три фото');
  const fold = p.locator(form + ' details.terms-fold-v87 > summary'); if (await fold.count()) { await fold.first().click(); await S.settle(p, 1500, 100); }
  for (const el of await p.locator(form + ' select[required], ' + form + ' input[required]').all()) {
    if (!await el.isVisible()) continue;
    if (['file', 'date', 'checkbox', 'radio'].includes(await el.getAttribute('type'))) continue;
    if (await el.inputValue().catch(() => 'x')) continue;
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption({ index: 1 }).catch(() => {}); else await el.fill('1').catch(() => {});
  }
  const pics = [['Вид спереди.png', [200, 60, 40]], ['Вид сбоку.png', [40, 60, 200]], ['Колесо.png', [60, 160, 60]]].map(([name, color]) => ({ name, mimeType: 'image/png', buffer: png(420, 320, color) }));
  await p.setInputFiles(form + ' [name=photos]', pics); await S.settle(p, 500);
  const figs = () => p.evaluate(sel => [...document.querySelectorAll(sel)].map(fig => ({ code: fig.dataset.uploadPhotoV127, name: fig.querySelector('.upload-name-v127')?.textContent, meta: fig.querySelector('.upload-meta-v127')?.innerText, status: fig.querySelector('[data-upload-status-v127]')?.textContent, reason: fig.querySelector('.upload-reason-v127')?.textContent || '', buttons: [...fig.querySelectorAll('button')].map(b => b.textContent), img: !!fig.querySelector('img') })), FIG);
  let g = await figs();
  check(`${tag}: у каждого из трёх фото — название, размер, предпросмотр и «Ожидает загрузки»`, g.length === 3 && g.every((x, i) => x.name === pics[i].name && /КБ/.test(x.meta) && x.img && x.status === 'Ожидает загрузки' && x.buttons.join() === 'Убрать'), g);
  const covered = await p.evaluate(sel => [...document.querySelectorAll(sel + ' button')].filter(b => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(b === t || b.contains(t)); }).length, FIG);
  check(`${tag}: «Убрать» у каждого фото можно нажать — кнопку не закрывает поле выбора файла`, covered === 0, covered);
  let f = await fits(p); check(`${tag}: подписи фото помещаются по ширине`, f.page && f.modal && !f.wide.length, f);

  console.log('  — второе фото не загрузилось, остальные сохранены');
  const offersBefore = Number(admin(`select count(*) from public.offers where request_id = ${q(wish)}`));
  store.queue = ['ok', 'fail500', 'ok']; store.slow = 8;
  await p.locator(form + ' [type=submit]').scrollIntoViewIfNeeded(); await p.click(form + ' [type=submit]');
  check(`${tag}: отправка завершилась с ошибкой одного фото`, await until(async () => { const x = await figs(); return x.filter(y => y.code === 'failed').length === 1 && x.filter(y => y.code === 'done').length === 2 && store.posts.length === 3 && await p.evaluate(() => !document.querySelector('.overlay.show .modal form').hasAttribute('aria-busy')); }, 30000), [await figs(), store.posts.length]);
  store.slow = 0; g = await figs();
  const offer = admin(`select id from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`), attached = () => Number(admin(`select count(*) from public.offer_images where offer_id = ${q(offer)}`));
  check(`${tag}: успешно загруженные фото сохранены (два прикреплены к предложению), предложение создано одно`, attached() === 2 && Number(admin(`select count(*) from public.offers where request_id = ${q(wish)}`)) === offersBefore + 1 && g[0].status === 'Загружено' && g[2].status === 'Загружено', [attached(), g]);
  check(`${tag}: у неудавшегося — «Не удалось загрузить» с причиной и кнопка «Повторить»; у загруженных её нет`, g[1].status === 'Не удалось загрузить' && /Хранилище не приняло файл\. Повтори попытку\. Остальные фото не пострадали\./.test(g[1].reason) && g[1].buttons.includes('Повторить') && !g[0].buttons.includes('Повторить') && !g[2].buttons.includes('Повторить'), g);
  f = await fits(p); check(`${tag}: строка с ошибкой и «Повторить» помещается по ширине, кнопка не меньше 44 px`, fitOk(f), f);
  await p.locator(FIG + ':nth-child(2)').scrollIntoViewIfNeeded(); await shot(p, `${pre}-10-photos-failed`);

  console.log('  — «Повторить» только у неудавшегося фото');
  const before = store.posts.length;
  await p.waitForFunction(() => { const t = document.getElementById('toast'); return !t || !t.classList.contains('show') || getComputedStyle(t).opacity === '0'; }, null, { timeout: 20000 }).catch(() => {}); // сообщение внизу экрана закрывало кнопку
  await p.locator(FIG + ':nth-child(2) [data-upload-photo-retry-v127]').evaluate(b => b.scrollIntoView({ block: 'center' }));
  await p.click(FIG + ':nth-child(2) [data-upload-photo-retry-v127]');
  check(`${tag}: повтор передал только одно фото — то, что не загрузилось`, await until(() => attached() === 3, 20000) && store.posts.length === before + 1, [attached(), store.posts.length - before]);
  check(`${tag}: успешные фото повторно не загружались (в хранилище три файла, три записи)`, objs(seller, PHOTOS) === 3 && store.posts.filter(x => x.stored).length === 3, [objs(seller, PHOTOS), store.posts.map(x => x.mode + ':' + x.status)]);
  check(`${tag}: когда все фото на месте, форма завершается как обычно — «Предложение отправлено»`, await until(() => p.evaluate(() => !document.querySelector('.overlay.show .modal form [name=price]') && /Предложение отправлено/.test(document.getElementById('toast')?.innerText || '')), 12000), await p.evaluate(() => document.getElementById('toast')?.innerText));
  check(`${tag}: предложение одно, дублей фото нет`, Number(admin(`select count(*) from public.offers where request_id = ${q(wish)}`)) === offersBefore + 1 && Number(admin(`select count(distinct path) from public.offer_images where offer_id = ${q(offer)}`)) === 3);
  check(`${tag}: ошибок страницы нет`, pageErrs(B).length === 0, pageErrs(B));
  await B.ctx.close();
}

(async () => {
  calm();
  const server = await S.serve(PORT, BASE), storage = storageServer(); await new Promise(go => storage.listen(SPORT, go));
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 568 } } }, { tag: 'телефон 430', pre: 'l', context: { viewport: { width: 430, height: 880 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }];
  const parts = { 1: flow, 2: failures, 3: saving, 4: cancelling, 5: reloading, 6: accounts, 7: voice, 8: photos };
  try {
    for (const mode of modes) {
      if (process.env.MODE !== 'all' && !(process.env.MODE || 'm').split(',').includes(mode.pre)) continue;
      for (const key of Object.keys(parts)) { if (!ONLY.includes(key)) continue; try { await parts[key](browser, mode); } catch (error) { failed++; console.log(`FAIL  раздел ${key} (${mode.tag}) прерван: ` + (error.stack || error.message).slice(0, 900)); } }
    }
  } finally { await browser.close(); server.close(); storage.close(); storage.closeAllConnections?.(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено (браузер: Chromium)`);
  process.exit(failed ? 1 : 0);
})();
