// Проверка подлинности фото (v147): отпечатки, пороги, слой 2 на заглушке. Без сети и базы. Запуск: node supabase/tests/photo_auth_v147_test.mjs
// Картинки в fixtures/photo-v147 нарисованы для теста: «товар» (scene1) и его копии — уменьшенная и сильно сжатая, обрезанная на 3% с каждой
// стороны, осветлённая; другой товар (scene2); четыре разных снимка белого телефона на белом фоне (iphoneA…D).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { phash, signature, hamming, similarity, samePhoto, printOf, sniffFormat, flat, parseSearch, hostKind, hostOf, webVerdict, conditionOf, checkWeb, runCheck, DEFAULT_ADS } from '../functions/gimi-photo-auth-v147/photo-core.mjs';
const require = createRequire(import.meta.url), jpeg = require('jpeg-js'), { decode: decodePng, encode: encodePng } = require('fast-png');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail))); };
const file = name => new Uint8Array(readFileSync(new URL('./fixtures/photo-v147/' + name + '.jpg', import.meta.url)));
const decode = (bytes, format) => { if (format === 'jpeg') return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true }); const p = decodePng(bytes); return { data: p.data, width: p.width, height: p.height }; };
const P = Object.fromEntries(['scene1-same', 'scene1-small', 'scene1-crop3', 'scene1-bright', 'scene2-same', 'iphoneA-same', 'iphoneA-small', 'iphoneA-crop3', 'iphoneB-same', 'iphoneC-same', 'iphoneD-same'].map(n => [n, printOf(file(n), decode)]));
const MAX = 10, MIN = 0.93; // пороги по умолчанию: расстояние отпечатков и сходство подписей

/* ── Слой 1: то же фото после обработки находится ── */
for (const [copy, what] of [['scene1-small', 'уменьшенная до 400×300 и сильно сжатая'], ['scene1-crop3', 'обрезанная на 3% с каждой стороны'], ['scene1-bright', 'осветлённая']]) {
  const r = samePhoto(P['scene1-same'], P[copy], MAX, MIN);
  check(`копия фото (${what}) распознаётся как то же фото`, r.same, r);
}
check('уменьшенная копия белого телефона тоже находится', samePhoto(P['iphoneA-same'], P['iphoneA-small'], MAX, MIN).same, samePhoto(P['iphoneA-same'], P['iphoneA-small'], MAX, MIN));
/* ── Разные фото не совпадают ── */
const phones = ['iphoneA-same', 'iphoneB-same', 'iphoneC-same', 'iphoneD-same'], pairs = [];
for (let i = 0; i < phones.length; i++) for (let j = i + 1; j < phones.length; j++) pairs.push([phones[i], phones[j], samePhoto(P[phones[i]], P[phones[j]], MAX, MIN)]);
check('разные снимки белого телефона на белом фоне (6 пар) — НЕ совпадение', pairs.every(p => !p[2].same), pairs.filter(p => p[2].same));
check('почти одинаково снятые телефоны (C и D) близки по короткому отпечатку, но подпись их различает', hamming(P['iphoneC-same'].hash, P['iphoneD-same'].hash) <= MAX && similarity(P['iphoneC-same'].sig, P['iphoneD-same'].sig) < MIN, [hamming(P['iphoneC-same'].hash, P['iphoneD-same'].hash), similarity(P['iphoneC-same'].sig, P['iphoneD-same'].sig)]);
check('разные товары не совпадают', !samePhoto(P['scene1-same'], P['scene2-same'], MAX, MIN).same && !samePhoto(P['scene1-same'], P['iphoneA-same'], MAX, MIN).same);
check('отпечаток — 64 бита, подпись — 256 значений; повторный расчёт даёт то же', /^[0-9a-f]{16}$/.test(P['scene1-same'].hash) && /^[0-9a-f]{256}$/.test(P['scene1-same'].sig) && printOf(file('scene1-same'), decode).hash === P['scene1-same'].hash);
const white = new Uint8Array(64 * 64 * 4).fill(255);
check('однотонная картинка не сравнивается (отпечаток бессмыслен)', flat(white, 64, 64) && printOf(encodePng({ width: 64, height: 64, data: white, channels: 4 }), decode).flat === true);
const img = jpeg.decode(file('scene2-same'), { useTArray: true, formatAsRGBA: true }), png = encodePng({ width: img.width, height: img.height, data: img.data, channels: 4 });
check('PNG той же картинки даёт то же фото', sniffFormat(png) === 'png' && samePhoto(P['scene2-same'], printOf(png, decode), MAX, MIN).same);
check('формат определяется по содержимому; WebP и мусор на сервере не разбираются', sniffFormat(file('scene1-same')) === 'jpeg' && sniffFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0])) === 'webp' && printOf(new Uint8Array([1, 2, 3, 4, 5]), decode) === null);
let t = Date.now(); for (let i = 0; i < 5; i++) printOf(file('scene1-same'), decode);
check('расчёт отпечатка фото 1200×900 занимает меньше 0,4 с', (Date.now() - t) / 5 < 400, (Date.now() - t) / 5);

/* ── Подставная база: те же правила, что в gimi_photo_print_v147 / gimi_photo_mark_v147 ── */
function fakeDb({ layer2 = false, limit = 300 } = {}) {
  const s = { prints: [], marks: new Map(), cache: new Map(), used: 0, layer2, limit, calls: [], condition: '' };
  return { s, async rpc(name, a) {
    s.calls.push(name);
    if (name === 'gimi_photo_print_v147') {
      const owner = a.p_path.split('/')[0], offer = a.p_path.split('/')[1];
      s.prints = s.prints.filter(p => p.path !== a.p_path); s.prints.push({ bucket: a.p_bucket, path: a.p_path, owner, hash: a.p_hash, sig: a.p_sig, source: a.p_source });
      const candidates = s.prints.filter(p => p.owner !== owner && hamming(p.hash, a.p_hash) <= MAX).map(p => ({ bucket: p.bucket, path: p.path, owner: p.owner, sig: p.sig, distance: hamming(p.hash, a.p_hash) }));
      let web = 'off', pages = [];
      if (s.layer2 && a.p_bucket === 'hochu-offer-images' && ![...s.marks.values()].some(m => m.offer === offer && m.path !== a.p_path && ['ads', 'web', 'own'].includes(m.level))) {
        if (s.cache.has(a.p_hash)) { web = 'cached'; pages = s.cache.get(a.p_hash); } else if (s.used < s.limit) { s.used++; web = 'call'; } else web = 'limit';
      }
      return { ok: true, owner, offer, candidates, web, pages, condition: s.condition, min_similarity: MIN, ads: DEFAULT_ADS, shops: ['ozon.ru', 'shop.example'] };
    }
    if (name === 'gimi_photo_mark_v147') {
      const old = s.marks.get(a.p_path); if (a.p_hash && a.p_level !== 'dup') s.cache.set(a.p_hash, a.p_pages);
      if (!old || old.level !== 'dup' || a.p_level === 'dup') s.marks.set(a.p_path, { path: a.p_path, offer: a.p_path.split('/')[1], level: a.p_level, kind: a.p_kind, match: a.p_match, pages: a.p_pages, silent: a.p_silent });
      return { ok: true };
    }
    throw new Error('unexpected ' + name);
  } };
}
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002', OFFER = n => `0ffe0000-0000-4000-8000-00000000000${n}`;
const run = (db, owner, offer, name, extra = {}) => runCheck({ bucket: 'hochu-offer-images', path: `${owner}/${OFFER(offer)}/${name}.jpg`, bytes: file(name), db, decode, fetcher: async () => { throw new Error('сети в тесте нет'); }, ...extra });

let db = fakeDb(), r = await run(db, A, 1, 'scene1-same');
check('первый продавец загрузил фото: пометки нет', r.ok && r.level === null && db.s.marks.size === 0 && db.s.prints.length === 1, r);
r = await run(db, A, 2, 'scene1-small');
check('тот же продавец загрузил своё же фото ещё раз: пометки нет', r.level === null && db.s.marks.size === 0);
r = await run(db, B, 3, 'scene1-small');
const mark = db.s.marks.get(`${B}/${OFFER(3)}/scene1-small.jpg`);
check('другой продавец загрузил то же фото, пережатое: красная пометка и запись для админки', r.level === 'dup' && mark?.level === 'dup' && mark.match.owner === A && mark.match.similarity >= MIN, { r, mark });
r = await run(db, B, 4, 'scene2-same');
check('другое фото того же продавца — без пометки', r.level === null && db.s.marks.size === 1);
r = await run(db, B, 5, 'iphoneB-same'); await run(db, A, 6, 'iphoneA-same'); r = await run(db, A, 7, 'iphoneC-same');
check('разные белые телефоны у разных продавцов — без пометки', db.s.marks.size === 1);
db = fakeDb(); await run(db, A, 1, 'scene1-same'); r = await run(db, B, 2, 'scene1-bright', { silent: true });
check('старые фото (досчитка): запись в админке есть, но пометка наружу не отдаётся', r.level === null && [...db.s.marks.values()][0]?.silent === true);
db = fakeDb(); db.rpc = async () => { throw new Error('db down'); };
r = await run(db, A, 1, 'scene1-same').catch(e => ({ thrown: e.message }));
check('сбой базы: исключение уходит в обёртку функции, которая отвечает «без пометки»', r.thrown === 'db down');
r = await runCheck({ bucket: 'hochu-offer-images', path: `${A}/${OFFER(1)}/x.webp`, bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]), db: fakeDb(), decode, clientPrint: null });
check('WebP без отпечатка от сайта: фото без пометки, не ошибка', r.ok && r.level === null && r.reason === 'format');
db = fakeDb(); await run(db, A, 1, 'scene1-same');
r = await runCheck({ bucket: 'hochu-offer-images', path: `${B}/${OFFER(2)}/x.webp`, bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]), db, decode, clientPrint: P['scene1-small'] });
check('WebP с отпечатком, посчитанным в браузере: сравнивается и помечается как «посчитано на устройстве»', r.level === 'dup' && db.s.prints.find(p => p.owner === B)?.source === 'client');

/* ── Слой 2 на заглушке ответа Яндекса ── */
const KEYS = { YANDEX_SEARCH_API_KEY: 'test-key', YANDEX_FOLDER_ID: 'b1gtest' };
const yandex = (images, { status = 200, hang = false, served = {} } = {}) => { const calls = []; const f = async (url, init = {}) => {
  calls.push({ url: String(url), init });
  if (String(url).startsWith('https://searchapi.api.cloud.yandex.net/')) { if (hang) { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; } return { ok: status === 200, status, json: async () => ({ images, page: 0, id: 'cbir' }) }; }
  const name = served[String(url)]; if (!name) return { ok: false, status: 404, headers: new Headers() };
  const bytes = file(name); return { ok: true, status: 200, headers: new Headers({ 'content-length': String(bytes.length) }), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}; f.calls = calls; return f; };
const hit = (host, n, extra = {}) => ({ url: `https://img.${host}/${n}.jpg`, format: 'IMAGE_FORMAT_JPEG', width: '400', height: '300', host, pageTitle: 'Страница ' + host, pageUrl: `https://${host}/item/${n}`, ...extra });
const web = (images, opts = {}, extra = {}) => { const f = yandex(images, opts); return checkWeb({ bytes: file('scene1-same'), print: P['scene1-same'], env: KEYS, fetcher: f, decode, lists: { ads: DEFAULT_ADS, shops: ['ozon.ru', 'shop.example'] }, ...extra }).then(r => ({ ...r, f })); };
r = await web([hit('ozon.ru', 1)], { served: { 'https://img.ozon.ru/1.jpg': 'scene1-small' } });
const sent = JSON.parse(r.f.calls[0].init.body);
check('запрос к Яндексу: метод, адрес, ключ в заголовке Api-Key, folderId и само изображение в поле data', r.f.calls[0].url === 'https://searchapi.api.cloud.yandex.net/v2/image/search_by_image' && r.f.calls[0].init.method === 'POST' && r.f.calls[0].init.headers.Authorization === 'Api-Key test-key' && sent.folderId === 'b1gtest' && typeof sent.data === 'string' && sent.data.length > 1000 && !('url' in sent));
check('найдено в магазине: жёлтая пометка, тип «магазин»', r.status === 'done' && r.level === 'web' && r.kind === 'shop' && r.pages[0].page === 'https://ozon.ru/item/1', r);
r = await web([hit('avito.ru', 7)], { served: { 'https://img.avito.ru/7.jpg': 'scene1-bright' } });
check('найдено в объявлении, состояние не указано: оранжевая пометка', r.level === 'ads' && r.kind === 'ad', r);
r = await web([hit('www.avito.ru', 7, { host: 'www.avito.ru' })], { served: { 'https://img.www.avito.ru/7.jpg': 'scene1-small' } }, { condition: 'used' });
check('найдено в объявлении, товар б/у: оранжевая', r.level === 'ads');
r = await web([hit('avito.ru', 7)], { served: { 'https://img.avito.ru/7.jpg': 'scene1-small' } }, { condition: 'new' });
check('найдено в объявлении, но товар новый: жёлтая', r.level === 'web' && r.kind === 'ad');
r = await web([hit('blog.example', 3)], { served: { 'https://img.blog.example/3.jpg': 'scene1-small' } });
check('найдено на прочем сайте: жёлтая, тип «сайт»', r.level === 'web' && r.kind === 'site');
r = await web([]);
check('ничего не найдено: «Своё фото»', r.status === 'done' && r.level === 'own' && r.pages.length === 0);
r = await web([hit('ozon.ru', 1), hit('avito.ru', 2)], { served: { 'https://img.ozon.ru/1.jpg': 'scene2-same', 'https://img.avito.ru/2.jpg': 'iphoneA-same' } });
check('Яндекс вернул ПОХОЖИЕ, но другие картинки: это не находка, фото «своё»', r.status === 'done' && r.level === 'own', r);
r = await web([hit('ozon.ru', 1)], { served: {} });
check('найденные картинки не удалось скачать и сравнить: вывода нет, фото без пометки', r.status === 'skip' && r.reason === 'unverified');
r = await web([hit('ozon.ru', 1)], { status: 500 }); check('ошибка сервиса: фото без пометки', r.status === 'skip' && r.reason === 'http_500');
r = await web([hit('ozon.ru', 1)], { status: 429 }); check('превышена квота Яндекса: фото без пометки', r.status === 'skip' && r.reason === 'http_429');
r = await web([hit('ozon.ru', 1)], { hang: true }); check('таймаут: фото без пометки', r.status === 'skip' && r.reason === 'timeout');
let f = yandex([hit('ozon.ru', 1)]); r = await checkWeb({ bytes: file('scene1-same'), print: P['scene1-same'], env: {}, fetcher: f, decode });
check('ключа нет: к Яндексу не обращаемся вообще', r.status === 'skip' && r.reason === 'no_key' && f.calls.length === 0);
r = await web(Array.from({ length: 20 }, (_, i) => hit('site' + i + '.example', i)), { served: {} });
check('скачивается не больше шести найденных картинок', r.f.calls.length <= 7, r.f.calls.length);

/* ── Слой 2 в полном пути: первое фото отклика, кэш, дневной лимит ── */
db = fakeDb({ layer2: true }); f = yandex([hit('avito.ru', 7)], { served: { 'https://img.avito.ru/7.jpg': 'scene1-small' } });
r = await run(db, A, 1, 'scene1-same', { env: KEYS, fetcher: f });
check('слой 2 включён: первое фото отклика проверено, оранжевая пометка, ссылки сохранены для админки', r.level === 'ads' && db.s.marks.get(`${A}/${OFFER(1)}/scene1-same.jpg`).pages[0].page === 'https://avito.ru/item/7' && db.s.used === 1, r);
check('покупателю и продавцу ссылки не отдаются — только уровень и тип', JSON.stringify(r) === JSON.stringify({ ok: true, level: 'ads', kind: 'ad' }), r);
// Новый аудит, п. 536: досчитка считает «обработано» только фото с отпечатком, остальные — пропущены с причиной и записаны.
{
  const { runSweep, checkFull } = await import('../functions/gimi-photo-auth-v147/photo-core.mjs');
  const inner = fakeDb(), misses = [], files = { 'a/1/ok.jpg': file('scene1-same'), 'a/1/flat.png': encodePng({ width: 64, height: 64, data: white, channels: 4 }), 'a/1/x.webp': new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]) };
  const queue = [...Object.keys(files), 'a/1/gone.jpg', 'a/1/boom.jpg'].map(path => ({ bucket: 'hochu-offer-images', path, silent: false }));
  const sdb = { rpc: async (name, a) => name === 'gimi_photo_pending_v147' ? (a.p_token === 'tok' ? { ok: true, items: queue } : { ok: false }) : name === 'gimmi_photo_miss' ? (misses.push(a.p_path + ':' + a.p_reason), { ok: true }) : inner.rpc(name, a) };
  const download = async (b, path) => { if (path.endsWith('boom.jpg')) throw new Error('обрыв'); return files[path] ? { bytes: files[path] } : { reason: 'download' }; };
  const chk = (bucket, path, bytes, print, silent) => checkFull({ bucket, path, bytes, clientPrint: print, db: sdb, decode, silent, fetcher: async () => { throw new Error('сети нет'); } });
  let s = await runSweep({ token: 'tok', db: sdb, download, check: chk });
  check('досчитка: обработано только фото с отпечатком, остальные пропущены с причиной', s.ok && s.done === 1 && s.left === 4 && JSON.stringify(s.skipped) === JSON.stringify({ flat: 1, format: 1, download: 1, error: 1 }), s);
  check('досчитка: каждая неудача записана с причиной', misses.join() === 'a/1/flat.png:flat,a/1/x.webp:format,a/1/gone.jpg:download,a/1/boom.jpg:error', misses);
  check('досчитка: неверный токен — отказ', await runSweep({ token: 'не тот', db: sdb, download, check: chk }) === null);
  check('итог проверки для владельца фото без служебного признака', !('stored' in await runCheck({ bucket: 'hochu-offer-images', path: 'a/1/ok.jpg', bytes: files['a/1/ok.jpg'], db: inner, decode, fetcher: async () => { throw new Error('сети нет'); } })));
}
const n1 = f.calls.length; r = await run(db, A, 1, 'scene2-same', { env: KEYS, fetcher: f });
check('второе фото того же отклика в Яндекс не отправляется', f.calls.length === n1 && r.level === null);
r = await run(db, A, 2, 'scene1-same', { env: KEYS, fetcher: f });
check('то же фото в другом отклике: результат из памяти, без нового запроса', f.calls.length === n1 && r.level === 'ads' && db.s.used === 1, r);
db = fakeDb({ layer2: true, limit: 0 }); f = yandex([hit('avito.ru', 7)]); r = await run(db, A, 1, 'scene1-same', { env: KEYS, fetcher: f });
check('дневной лимит исчерпан: запрос не делается, фото без пометки', f.calls.length === 0 && r.level === null && db.s.marks.size === 0);
db = fakeDb({ layer2: true }); await run(db, A, 1, 'scene1-same', { env: {}, fetcher: yandex([]) }); f = yandex([hit('ozon.ru', 1)], { served: { 'https://img.ozon.ru/1.jpg': 'scene1-small' } });
r = await run(db, B, 2, 'scene1-small', { env: KEYS, fetcher: f });
check('повтор у другого продавца важнее поиска в интернете: красная пометка, Яндекс не вызывается', r.level === 'dup' && f.calls.length === 0);
db = fakeDb({ layer2: false }); f = yandex([hit('ozon.ru', 1)]); r = await run(db, A, 1, 'scene1-same', { env: KEYS, fetcher: f });
check('слой 2 выключен в админке: зелёной пометки нет, запросов нет', r.level === null && f.calls.length === 0 && db.s.marks.size === 0);

/* ── Разбор ответа и домены ── */
check('домены: поддомены и www относятся к списку', hostKind('m.avito.ru', {}) === 'ad' && hostKind('ozon.ru', {}) === 'shop' && hostKind('example.org', {}) === 'site' && hostOf('https://www.Drom.ru/x?y') === 'drom.ru' && hostOf('javascript:alert(1)') === '');
check('разбор ответа: мусор и записи без адреса отбрасываются', parseSearch({ images: [{ url: 'ftp://x/y.jpg', host: 'a.ru' }, { url: 'https://a.ru/i.jpg' }, null, hit('b.ru', 1)] }).length === 1 && parseSearch(null).length === 0 && parseSearch({ images: 'x' }).length === 0);
check('состояние товара из текста', conditionOf('Цвет: белый\nСостояние: Б/у') === 'used' && conditionOf('', 'Состояние: Новое') === 'new' && conditionOf('просто текст') === '');
check('итог без находок — «своё», с объявлением и неизвестным состоянием — оранжевый', webVerdict([], {}).level === 'own' && webVerdict([{ host: 'youla.ru' }], {}).level === 'ads');
console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
