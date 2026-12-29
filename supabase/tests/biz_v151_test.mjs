// ГИММИ 151 (поток biz): проверки без базы. Запуск: node supabase/tests/biz_v151_test.mjs
// CL-069 — HTTP-слой (лимиты, повторы), адаптеры МойСклад / amoCRM / Битрикс24 на локальном макете API, повторяющем формат
//          ответов из документации, 1С (CommerceML 2), сервис Edge Function целиком на поддельной базе.
// CL-075 — CSV-фид, партнёрские ссылки, постбэки (Admitad, подпись HMAC), запрос ссылки Яндекс Маркета.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCsvParser, detectDelimiter, resolveMap } from '../../scripts/csv-v151.mjs';
import { importFeed } from '../../scripts/shops-import-v148.mjs';
import { buildPartnerLink, goTarget } from '../functions/gimi-go-v148/go-core.mjs';
import { parsePostback, verifyHmac, createPostbackHandler, yandexMarketLinkRequest, yandexMarketLink } from '../functions/gimmi-partners-v151/partners-core.mjs';
import { createLimiter, retryDelay, call, mask, scrub, describeError } from '../functions/gimmi-integrations-v151/http-core.mjs';
import { moysklad, amocrm, bitrix24, leadText } from '../functions/gimmi-integrations-v151/adapters.mjs';
import { onecCredentials, parseImport, parseOffers, ordersXml, reply, decodeXml } from '../functions/gimmi-integrations-v151/onec-core.mjs';
import { createService, b64encode, b64decode } from '../functions/gimmi-integrations-v151/integrations-core.mjs';

const here = dirname(fileURLToPath(import.meta.url)), fx = f => readFileSync(join(here, 'fixtures/biz-v151', f));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('НЕ ПРОЙДЕНО: ' + name + (extra ? ' — ' + extra : '')); } };
const clock = () => { const c = { t: 1_800_000_000_000, slept: [] }; c.now = () => c.t; c.sleep = async ms => { c.slept.push(ms); c.t += ms; }; return c; };

/* ================================ CSV ================================ */
const MAP = { id: 'Артикул', name: 'Название', price: 'Цена', url: 'Ссылка', picture: 'Картинка', category: 'Категория', available: 'Наличие', stock: 'Остаток' };
const parseCsv = (bytes, chunk = 4096, map = MAP, encoding) => { const offers = [], cats = []; const p = createCsvParser({ map, encoding, onOffer: o => offers.push(o), onCategory: c => cats.push(c) }); for (let i = 0; i < bytes.length; i += chunk) p.push(bytes.subarray(i, i + chunk)); return { offers, cats, stats: p.end() }; };
{
  const { offers, cats, stats } = parseCsv(fx('feed.csv'));
  ok('CSV: в наличии и полные — c1, c2, c7', offers.map(o => o.id).join(',') === 'c1,c2,c7', offers.map(o => o.id).join(','));
  ok('CSV: точка с запятой и перевод строки внутри кавычек, "" → "', offers[0].name === 'Смартфон Apple iPhone 13 128 ГБ; синий' && offers[1].name === 'Чехол "Soft" для iPhone 13 с переносом строки');
  ok('CSV: цена с пробелами, запятой и знаком ₽', offers[0].price === 54990 && offers[1].price === 990.5 && offers[2].price === 3490);
  ok('CSV: остаток передаётся, «нет» и 0 — пропущены, javascript: и без цены — пропущены', offers[0].stock === 4 && !('stock' in offers[1]) && stats.skipped === 4 && stats.offers === 3);
  ok('CSV: категории — по названию, без повторов', cats.length === 2 && cats[0].id === 'Телефоны и аксессуары');
  const tiny = parseCsv(fx('feed.csv'), 1);
  ok('CSV: тот же результат при чтении по одному байту', JSON.stringify(tiny.offers) === JSON.stringify(offers));
  const byNum = parseCsv(fx('feed.csv'), 4096, { id: '1', name: '2', price: '3', url: '4' });
  ok('CSV: колонки по номерам', byNum.offers.length === 5 && byNum.offers[0].id === 'c1', String(byNum.offers.length));
  const bad = parseCsv(fx('feed.csv'), 4096, { id: 'Артикул', name: 'Нет такой', price: 'Цена', url: 'Ссылка' });
  ok('CSV: неизвестная колонка — понятная ошибка, товаров нет', bad.offers.length === 0 && /Нет такой/.test(bad.stats.error));
  ok('CSV: разделитель определяется по заголовку', detectDelimiter('a,b,c') === ',' && detectDelimiter('a;b;"c;d"') === ';' && detectDelimiter('a\tb') === '\t');
  ok('CSV: без обязательной колонки — ошибка', !!resolveMap(['a', 'b'], { id: 'a', name: 'b' }).error);
  const text = 'id,name,price,url\n1,Чайник электрический,100,https://a.example.ru/1\n';
  const cp = new Uint8Array([...text].map(ch => { const c = ch.charCodeAt(0); if (c < 128) return c; if (c >= 0x410 && c <= 0x44f) return c - 0x410 + 0xc0; return 63; }));
  ok('CSV: windows-1251 определяется сам', parseCsv(cp, 5, { id: 'id', name: 'name', price: 'price', url: 'url' }).offers[0]?.name === 'Чайник электрический');
  const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]);
  ok('CSV: UTF-8 с BOM — заголовок читается', parseCsv(bom, 3, { id: 'id', name: 'name', price: 'price', url: 'url' }).offers.length === 1);
  // Большой CSV потоком: 200 000 строк.
  const N = 200000; let n = 0; const t0 = Date.now(), base = process.memoryUsage().heapUsed; let peak = 0;
  const p = createCsvParser({ map: { id: 'id', name: 'name', price: 'price', url: 'url', stock: 'stock' }, onOffer: () => n++ });
  p.push(Buffer.from('id;name;price;url;stock\n')); let chunk = '';
  for (let i = 0; i < N; i++) { chunk += `g${i};"Товар номер ${i}; цвет ${i % 9}";${1000 + i % 500};https://big.example.com/i/${i};${i % 7}\n`; if (chunk.length > 65536) { p.push(Buffer.from(chunk)); chunk = ''; if (i % 20000 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed - base); } }
  p.push(Buffer.from(chunk)); p.end();
  ok(`CSV: ${N} строк потоком за ${((Date.now() - t0) / 1000).toFixed(1)} с, прирост памяти ${(peak / 1e6).toFixed(0)} МБ (остаток 0 пропущен)`, n === N - Math.ceil(N / 7) && Date.now() - t0 < 30000 && peak < 150e6, String(n));
}
{
  // Импорт CSV-фида тем же путём, что YML (поддельная база).
  const calls = []; const rpc = async (fn, body) => { calls.push([fn, body]); if (fn === 'gimi_shops_begin_v148') return { run: 3 }; if (fn === 'gimi_shops_upsert_v148') return { stored: body.p_items.length }; return { ok: true }; };
  async function* src() { const b = fx('feed.csv'); for (let i = 0; i < b.length; i += 50) yield b.subarray(i, i + 50); }
  const r = await importFeed({ feed: { id: 'f1', shop: 'CSV', format: 'csv', csv_map: MAP }, source: src(), rpc, log: () => {} });
  const items = calls.filter(c => c[0] === 'gimi_shops_upsert_v148').flatMap(c => c[1].p_items);
  ok('импорт CSV: категории раньше товаров, 3 товара с остатком, завершение успешное', r.ok && calls.findIndex(c => c[0] === 'gimi_shops_cats_v148') < calls.findIndex(c => c[0] === 'gimi_shops_upsert_v148') && items.length === 3 && items[0].stock === 4 && calls.at(-1)[1].p_ok === true);
  const calls2 = []; const rpc2 = async (fn, body) => { calls2.push([fn, body]); return fn === 'gimi_shops_begin_v148' ? { run: 4 } : { ok: true }; };
  async function* src2() { yield fx('feed.csv'); }
  const r2 = await importFeed({ feed: { id: 'f1', shop: 'CSV', format: 'csv', csv_map: { id: 'нет' } }, source: src2(), rpc: rpc2, log: () => {} });
  ok('импорт CSV с неверной разметкой: ошибка, старые товары не удаляются', !r2.ok && calls2.at(-1)[1].p_ok === false && /CSV/.test(calls2.at(-1)[1].p_status));
}

/* ============================ Партнёрские ссылки ============================ */
{
  const S = '0b6ad0a4-6a43-4c39-9a4e-3cbd1b84c5a1', W = 'aaaaaaaa-0000-4000-8000-000000000001', SITE = 'https://xn--c1akap.xn--p1ai/';
  ok('ссылка по шаблону сети: адрес товара кодируется, subid подставляется', buildPartnerLink('https://ad.admitad.com/g/abc123/?ulp={url}&subid={subid}', { url: 'https://shop.ru/p?x=1&y=2', subid: S }) === `https://ad.admitad.com/g/abc123/?ulp=${encodeURIComponent('https://shop.ru/p?x=1&y=2')}&subid=${S}`);
  ok('без шаблона: subid добавляется параметром к адресу товара', buildPartnerLink('', { url: 'https://shop.ru/p', subid: S, param: 'sub1' }) === `https://shop.ru/p?sub1=${S}`);
  ok('erid добавляется в ссылку, если сеть требует (Яндекс Маркет)', buildPartnerLink('', { url: 'https://market.yandex.ru/cc/x?clid=1', subid: S, param: 'vid', erid: '2VtzqvABC' }) === `https://market.yandex.ru/cc/x?clid=1&vid=${S}&erid=2VtzqvABC`);
  ok('шаблон не https или адрес товара javascript: — ссылка не строится', buildPartnerLink('http://ad.example/{url}', { url: 'https://shop.ru' }) === null && buildPartnerLink('', { url: 'javascript:alert(1)' }) === null);
  ok('переход: номер перехода из базы вместо номера желания', goTarget({ ok: true, url: 'https://shop.ru/p', param: 'subid', subid: S }, W, SITE) === `https://shop.ru/p?subid=${S}`);
  ok('переход по шаблону программы', goTarget({ ok: true, url: 'https://shop.ru/p', template: 'https://ad.example.net/g/1?ulp={url}&s={subid}', subid: S }, W, SITE) === `https://ad.example.net/g/1?ulp=${encodeURIComponent('https://shop.ru/p')}&s=${S}`);
  ok('переход: плохой erid отбрасывается', goTarget({ ok: true, url: 'https://shop.ru/p', subid: S, erid: 'x"><script>' }, W, SITE) === `https://shop.ru/p?subid=${S}`);
  const ym = yandexMarketLinkRequest({ url: 'https://market.yandex.ru/product/1', clid: 123, vid: S, erid: 'E1', token: 'T' });
  ok('Яндекс Маркет: запрос link/create (clid, vid, erid; OAuth)', ym.url.startsWith('https://api.content.market.yandex.ru/v3/affiliate/partner/link/create?') && /clid=123/.test(ym.url) && /erid=E1/.test(ym.url) && ym.headers.Authorization === 'OAuth T');
  ok('Яндекс Маркет: без ключа — выключено', yandexMarketLinkRequest({ url: 'x', clid: 1 }) === null && yandexMarketLink({ link: { url: 'https://market.yandex.ru/cc/abc' } }) === 'https://market.yandex.ru/cc/abc');
}

/* ================================ Постбэки ================================ */
{
  const S = '0b6ad0a4-6a43-4c39-9a4e-3cbd1b84c5a1';
  const a = parsePostback('admitad', { admitad_id: '987654321', subid: S, payment_status: 'approved', payment_sum: '123.40', order_sum: '4 990,00', currency: 'RUB', email: 'x@y.ru', phone: '+79990000000' });
  ok('Admitad: номер действия, статус, суммы, subid', a.external_id === '987654321' && a.status === 'approved' && a.commission === '123.4' && a.order_sum === '4990' && a.subid === S);
  ok('Admitad: персональные данные из запроса не берутся', !JSON.stringify(a).includes('x@y.ru') && !JSON.stringify(a).includes('7999'));
  ok('Admitad: не подставленный макрос [[[...]]] не считается значением', parsePostback('admitad', { admitad_id: '[[[admitad_id]]]', payment_status: 'pending' }) === null);
  ok('статусы: new/hold → pending, rejected → declined, refund → returned', parsePostback('generic', { id: '1', status: 'hold' }).status === 'pending' && parsePostback('generic', { id: '1', status: 'rejected' }).status === 'declined' && parsePostback('generic', { id: '1', status: 'refund' }).status === 'returned');
  ok('неизвестный статус или мусорный номер — отказ', parsePostback('generic', { id: '1', status: 'maybe' }) === null && parsePostback('generic', { id: '1 OR 1=1', status: 'approved' }) === null);
  const params = { program: 'p', action_id: '5', status: 'approved', commission: '10' };
  const { createHmac } = await import('node:crypto');
  const canon = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join('&'), sign = createHmac('sha256', 'sekret').update(canon).digest('hex');
  ok('HMAC: верная подпись принимается, чужая — нет', await verifyHmac('sekret', params, sign) && !(await verifyHmac('other', params, sign)) && !(await verifyHmac('sekret', params, 'ab')));
  const seen = [];
  // Новый аудит, п. 594: сеть программы называет база (probe), а не запрос; подробные проверки — partner_postback_v164_test.mjs.
  const P = 'cccccccc-0000-4000-8000-000000000001', P2 = 'cccccccc-0000-4000-8000-000000000002', NET = { [P]: 'admitad', [P2]: 'cityads' };
  const handle = createPostbackHandler({ svc: async (program, key, data) => { if (key !== 'good') return { ok: false, code: 'forbidden' }; if (data.probe) return { ok: true, network: NET[program] }; seen.push({ program, key, data }); return { ok: true }; }, hmacSecrets: { cityads: 'sekret' } });
  const r1 = await handle(new Request(`https://x/functions/v1/gimmi-partners-v151?program=${P}&key=good&admitad_id=1&payment_status=pending&payment_sum=5`));
  const r2 = await handle(new Request(`https://x/functions/v1/gimmi-partners-v151?program=${P}&key=bad&admitad_id=1&payment_status=pending`));
  const r3 = await handle(new Request(`https://x/functions/v1/gimmi-partners-v151?program=nope&key=good`));
  const r4 = await handle(new Request(`https://x/f?program=${P}&key=good`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'admitad_id=2&payment_status=declined' }));
  const r5 = await handle(new Request(`https://x/f?program=${P2}&key=good&id=3&status=approved&sign=${'0'.repeat(64)}`));
  ok('постбэк: верный секрет — 200 ok, неверный — 403, мусор — 400, POST-форма принимается', r1.status === 200 && (await r1.text()) === 'ok' && r2.status === 403 && r3.status === 400 && r4.status === 200 && seen.at(-1).data.status === 'declined');
  ok('постбэк с неверной HMAC-подписью — 403, в базу не записан', r5.status === 403 && seen.length === 2);
}

/* ================================ HTTP-слой ================================ */
{
  const c = clock(), slot = createLimiter(500, c), stamps = [];
  for (let i = 0; i < 4; i++) { await slot(); stamps.push(c.now()); }
  ok('ограничитель: не чаще одного запроса в 500 мс', stamps.every((t, i) => i === 0 || t - stamps[i - 1] >= 500), stamps.map(t => t - stamps[0]).join(','));
  const H = o => new Map(Object.entries(o));
  ok('пауза: X-Lognex-Retry-After (мс) МойСклад', retryDelay(1, H({ 'x-lognex-retry-after': '1200' })) === 1200);
  ok('пауза: Retry-After (с)', retryDelay(1, H({ 'retry-after': '2' })) === 2000);
  ok('пауза: экспонента 1 → 2 → 4 с (+разброс) без заголовков', retryDelay(1, null, { random: () => 0 }) === 1000 && retryDelay(3, null, { random: () => 0 }) === 4000 && retryDelay(10, null, { random: () => 0 }) === 30000);
  ok('маска токена и вебхука', mask('abcdefghijklmnop1234') === '••••1234' && mask('https://portal.bitrix24.ru/rest/12/s3cr3tc0de99/') === 'portal.bitrix24.ru/rest/12/••••99/');
  ok('токен вырезается из текста ошибки', !scrub('bad token abcdefghijklmnop1234 here', ['abcdefghijklmnop1234']).includes('abcdefghijklmnop1234') && !scrub('x'.repeat(40)).includes('xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'));
  ok('ошибки понятны продавцу', /Токен не принят/.test(describeError(401, {})) && /частоту/.test(describeError(503, { error: 'QUERY_LIMIT_EXCEEDED' })) && /оплаты/.test(describeError(402, {})));
}

/* ======================= Макет API сервисов (формат ответов из документации) ======================= */
const log = [];
const state = { msFail429: 1, amoRefresh: 'r1', amoAccess: 'a1', b24Limit: 1, msOrders: [], amoLeads: [], b24: [], amo429: 1 };
const server = createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const url = new URL(req.url, 'http://x'), path = url.pathname, send = (status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
  log.push({ method: req.method, path, query: url.search, auth: req.headers.authorization || '', gzip: req.headers['accept-encoding'] || '', body });
  /* МойСклад */
  if (path.startsWith('/ms/')) {
    const p = path.slice(3);
    if (req.headers.authorization !== 'Bearer ms-token-0123456789abcdef') return send(401, { errors: [{ error: 'Ошибка аутентификации: Неправильный пароль или имя пользователя или ключ авторизации', code: 1056 }] });
    if (p === '/api/remap/1.2/entity/organization') return send(200, { meta: { size: 1, limit: 1, offset: 0 }, rows: [{ meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/organization/org-1', type: 'organization' }, id: 'org-1', name: 'ИП Тест' }] });
    if (p === '/api/remap/1.2/entity/counterparty' && req.method === 'GET') return send(200, { meta: { size: 0 }, rows: [] });
    if (p === '/api/remap/1.2/entity/counterparty' && req.method === 'POST') return send(200, { meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/counterparty/cp-1', type: 'counterparty' }, id: 'cp-1', name: JSON.parse(body).name });
    if (p === '/api/remap/1.2/entity/assortment') {
      if (state.msFail429-- > 0) return send(429, { errors: [{ error: 'Превышено ограничение на количество запросов в единицу времени', code: 1049 }] }, { 'X-Lognex-Retry-After': '300' });
      const all = [
        { meta: { type: 'product' }, id: 'm1', name: 'Смартфон Apple iPhone 13 128 ГБ', article: 'IP13', salePrices: [{ value: 5499000, priceType: { name: 'Цена продажи' } }], stock: 3, reserve: 0, quantity: 3 },
        { meta: { type: 'variant' }, id: 'm2', name: 'Чехол для iPhone 13 (синий)', code: 'CASE13', salePrices: [{ value: 99000 }], stock: 0, quantity: 0 },
        { meta: { type: 'service' }, id: 'm3', name: 'Наклейка стекла', salePrices: [{ value: 50000 }] },
        { meta: { type: 'product' }, id: 'm4', name: 'Архивный', archived: true, salePrices: [] },
        { meta: { type: 'product' }, id: 'm5', name: 'Наушники беспроводные', salePrices: [{ value: 349000 }], stock: 7 },
      ];
      const limit = Number(url.searchParams.get('limit')), offset = Number(url.searchParams.get('offset'));
      return send(200, { meta: { size: all.length, limit, offset }, rows: all.slice(offset, offset + limit) });
    }
    if (p === '/api/remap/1.2/entity/customerorder' && req.method === 'GET') { const code = (url.searchParams.get('filter') || '').split('=')[1]; return send(200, { meta: { size: 0 }, rows: state.msOrders.filter(o => o.externalCode === code) }); }
    if (p === '/api/remap/1.2/entity/customerorder' && req.method === 'POST') { const o = { ...JSON.parse(body), id: 'co-' + (state.msOrders.length + 1), name: '0000' + (state.msOrders.length + 1) }; state.msOrders.push(o); return send(200, o); }
    return send(404, { errors: [{ error: 'Неизвестный адрес', code: 1005 }] });
  }
  /* amoCRM */
  if (path.startsWith('/amo/')) {
    const p = path.slice(4);
    if (p === '/oauth2/access_token') {
      const b = JSON.parse(body);
      if (b.grant_type === 'authorization_code' && b.code === 'def50200code-1234567890') { state.amoAccess = 'a1'; state.amoRefresh = 'r1'; return send(200, { token_type: 'Bearer', expires_in: 86400, access_token: 'a1-access-token-xxxxxxxxxxxxxxxxxxxxxxxxxxxx', refresh_token: 'r1' }); }
      if (b.grant_type === 'refresh_token' && b.refresh_token === state.amoRefresh) { const n = Number(state.amoRefresh.slice(1)) + 1; state.amoRefresh = 'r' + n; state.amoAccess = 'a' + n; return send(200, { token_type: 'Bearer', expires_in: 86400, access_token: `a${n}-access-token-xxxxxxxxxxxxxxxxxxxxxxxxxxxx`, refresh_token: 'r' + n }); }
      return send(400, { hint: 'Refresh token has been revoked', title: 'Некорректный запрос', status: 400, detail: 'Refresh token has been revoked' });
    }
    const tok = (req.headers.authorization || '').replace('Bearer ', '');
    const valid = tok === 'amo-long-token-' + 'x'.repeat(40) || tok === `${state.amoAccess}-access-token-xxxxxxxxxxxxxxxxxxxxxxxxxxxx`;
    if (!valid) return send(401, { title: 'Unauthorized', type: 'https://httpstatus.es/401', status: 401, detail: 'Неверный токен' });
    if (p === '/api/v4/account') return send(200, { id: 1, name: 'Тест', subdomain: 'test', currency: 'RUB' });
    if (p === '/api/v4/leads/pipelines') return send(200, { _total_items: 1, _embedded: { pipelines: [{ id: 3177727, name: 'Воронка', is_main: true, _embedded: { statuses: [{ id: 1, name: 'Неразобранное', type: 1, is_editable: false }, { id: 32392156, name: 'Первичный контакт', type: 0, is_editable: true }, { id: 142, name: 'Успешно реализовано', type: 0, is_editable: false }] } }] } });
    if (p === '/api/v4/leads/complex') {
      if (state.amo429-- > 0) return send(429, undefined);
      const leads = JSON.parse(body); const out = leads.map(l => { const id = 1000 + state.amoLeads.length; state.amoLeads.push({ id, ...l }); return { id, contact_id: 2000 + id, company_id: null, request_id: ['0'], merged: false }; }); return send(200, out);
    }
    if (p === '/api/v4/leads' && req.method === 'GET') { const qy = url.searchParams.get('query'); const hits = state.amoLeads.filter(l => l.name.includes(qy)); return hits.length ? send(200, { _embedded: { leads: hits.map(l => ({ id: l.id, name: l.name })) } }) : send(204, undefined); }
    if (p.startsWith('/api/v4/leads/') && req.method === 'PATCH') { const id = Number(p.split('/').pop()); const l = state.amoLeads.find(x => x.id === id); Object.assign(l, JSON.parse(body)); return send(200, { id, updated_at: 1 }); }
    if (p === '/api/v4/leads/notes') return send(200, { _embedded: { notes: JSON.parse(body).map((n, i) => ({ id: 500 + i, entity_id: n.entity_id })) } });
    return send(404, { title: 'Not found', status: 404 });
  }
  /* Битрикс24 */
  if (path.startsWith('/b24/')) {
    const m = path.match(/^\/b24\/rest\/(\d+)\/([^/]+)\/([a-z.]+)\.json$/);
    if (!m || m[2] !== 'k3yW3bh00kCode1') return send(401, { error: 'INVALID_CREDENTIALS', error_description: 'Invalid request credentials' });
    const method = m[3], b = body ? JSON.parse(body) : {};
    if (state.b24Limit-- > 0) return send(503, { error: 'QUERY_LIMIT_EXCEEDED', error_description: 'Too many requests' });
    if (method === 'profile') return send(200, { result: { ID: m[1], ADMIN: false, NAME: 'Менеджер' }, time: { duration: 0.01 } });
    if (method === 'crm.lead.list' || method === 'crm.deal.list') return send(200, { result: state.b24.filter(x => x.kind === method.split('.')[1] && x.fields.ORIGIN_ID === b.filter.ORIGIN_ID).map(x => ({ ID: String(x.id) })), total: 0 });
    if (method === 'crm.lead.add' || method === 'crm.deal.add') { const id = 3000 + state.b24.length; state.b24.push({ id, kind: method.split('.')[1], fields: b.fields }); return send(200, { result: id, time: {} }); }
    if (method === 'tasks.task.add') { state.b24.push({ id: 9, kind: 'task', fields: b.fields }); return send(200, { result: { task: { id: '77', title: b.fields.TITLE } } }); }
    return send(400, { error: 'ERROR_METHOD_NOT_FOUND', error_description: 'Method not found!' });
  }
  send(404, {});
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const MOCK = `http://127.0.0.1:${server.address().port}`;
// Внешние адреса сервисов → макет (вся логика адаптеров та же, меняется только хост).
const fetchMock = (u, init) => fetch(String(u).replace('https://api.moysklad.ru', MOCK + '/ms').replace(/^https:\/\/test\.amocrm\.ru/, MOCK + '/amo').replace(/^https:\/\/portal\.bitrix24\.ru/, MOCK + '/b24'), init);
const ctxFor = (secret, config = {}, attempt = 1) => { const c = clock(); return { secret, config, attempt, now: c.now, http: { fetch: fetchMock, sleep: c.sleep, slot: createLimiter(0, c) }, saveSecret: async (s, e) => { ctxSaved.push([s, e]); }, _clock: c }; };
const ctxSaved = [];
const PAY = { kind: 'offer', ref_id: 'dddddddd-0000-4000-8000-000000000001', title: 'Куплю iPhone 13', category: 'Телефоны и аксессуары', city: 'Екатеринбург', budget: 55000, quantity: 1, offer_price: 54990, offer_text: 'Новый, в коробке', buyer_name: 'Анна', buyer_phone: '', link: 'https://xn--c1akap.xn--p1ai/?wish=x', lead_ext_id: '' };

/* МойСклад */
{
  const v = moysklad.validate({ token: 'ms-token-0123456789abcdef' });
  ok('МойСклад: проверка токена в форме', !!v.secret && !!moysklad.validate({ token: 'плохой токен' }).error);
  const ctx = ctxFor(v.secret, { orders: true });
  const chk = await moysklad.check(ctx);
  ok('МойСклад: проверка подключения — юрлицо найдено, создан общий контрагент «Покупатель ГИММИ»', chk.ok && /org-1$/.test(chk.config.organization) && /cp-1$/.test(chk.config.agent));
  ok('МойСклад: Bearer-токен и Accept-Encoding: gzip в каждом запросе', log.filter(l => l.path.startsWith('/ms/')).every(l => l.auth === 'Bearer ms-token-0123456789abcdef' && /gzip/.test(l.gzip)));
  const items = []; for await (const b of moysklad.assortment(ctx, { pageSize: 2 })) items.push(...b);
  ok('МойСклад: ассортимент постранично (limit/offset), архивные пропущены, цена из копеек, остаток', items.map(i => i.ext_id).join(',') === 'm1,m2,m3,m5' && items[0].price === 54990 && items[0].quantity === 3 && items[2].quantity === null && items[1].article === 'CASE13');
  ok('МойСклад: 429 с X-Lognex-Retry-After — пауза 300 мс и повтор', ctx._clock.slept.includes(300));
  const order = await moysklad.exportItem({ ...ctxFor(v.secret, chk.config), attempt: 1 }, { ...PAY, kind: 'deal' });
  ok('МойСклад: выбор покупателя → заказ покупателя с externalCode, юрлицом и контрагентом', order.ok && state.msOrders.length === 1 && state.msOrders[0].externalCode === 'gimmi-' + PAY.ref_id && state.msOrders[0].agent.meta.type === 'counterparty');
  const again = await moysklad.exportItem({ ...ctxFor(v.secret, chk.config), attempt: 2 }, { ...PAY, kind: 'deal' });
  ok('МойСклад: повтор после сбоя не создаёт второй заказ (поиск по externalCode)', again.ok && again.ext_id === 'co-1' && state.msOrders.length === 1);
  const bad = await moysklad.check(ctxFor({ token: 'wrong-token-0123456789' }));
  ok('МойСклад: чужой токен — понятная ошибка без токена в тексте', !bad.ok && /Токен не принят/.test(bad.error) && !bad.error.includes('wrong-token'));
  ok('МойСклад: отклик (не сделка) в МойСклад не отправляется', (await moysklad.exportItem(ctx, PAY)).skip === true);
}
/* amoCRM */
{
  const LONG = 'amo-long-token-' + 'x'.repeat(40);
  ok('amoCRM: поддомен обязателен и проверяется', !!amocrm.validate({ token: LONG }, { subdomain: 'Плохой' }).error && amocrm.validate({ token: LONG }, { subdomain: 'test' }).secret.mode === 'long_token');
  const ctx = ctxFor({ mode: 'long_token', token: LONG }, { subdomain: 'test' });
  const chk = await amocrm.check(ctx);
  ok('amoCRM: долгосрочный токен — проверка, воронка и первый редактируемый этап выбраны', chk.ok && chk.config.pipeline_id === 3177727 && chk.config.status_id === 32392156);
  const lead = await amocrm.exportItem({ ...ctxFor(ctx.secret, { subdomain: 'test', ...chk.config }) }, PAY);
  const sent = state.amoLeads.at(-1);
  ok('amoCRM: отклик → сделка /api/v4/leads/complex с контактом (имя в ГИММИ), тегом и этапом; 429 — повтор', lead.ok && lead.ext_id === '1000' && sent.status_id === 32392156 && sent._embedded.contacts[0].first_name === 'Анна' && !sent._embedded.contacts[0].custom_fields_values && sent.price === 54990);
  ok('amoCRM: примечание со ссылкой на переписку', log.some(l => l.path === '/amo/api/v4/leads/notes' && l.body.includes('?wish=')));
  const withPhone = await amocrm.exportItem(ctxFor(ctx.secret, { subdomain: 'test' }), { ...PAY, ref_id: 'dddddddd-0000-4000-8000-000000000002', buyer_phone: '+79991234567' });
  ok('amoCRM: телефон — только если он есть в данных выгрузки (покупатель открыл номер)', withPhone.ok && state.amoLeads.at(-1)._embedded.contacts[0].custom_fields_values[0].values[0].value === '+79991234567');
  const dup = await amocrm.exportItem(ctxFor(ctx.secret, { subdomain: 'test' }, 2), PAY);
  ok('amoCRM: повтор после сбоя находит уже созданную сделку по номеру', dup.ok && dup.ext_id === '1000' && state.amoLeads.length === 2);
  const deal = await amocrm.exportItem(ctxFor(ctx.secret, { subdomain: 'test', won_status_id: 142 }), { ...PAY, kind: 'deal', lead_ext_id: '1000' });
  ok('amoCRM: выбор покупателя переводит сделку в этап «успешно»', deal.ok && state.amoLeads[0].status_id === 142);
  // OAuth: обмен кода, затем истёкший токен → обновление по refresh_token (одноразовому) и сохранение новой пары.
  const v = amocrm.validate({ client_id: '6b4f3f1e-1a2b-4c3d-9e8f-0123456789ab', client_secret: 's'.repeat(40), code: 'def50200code-1234567890' }, { subdomain: 'test', auth_mode: 'oauth' });
  const oc = ctxFor(v.secret, { subdomain: 'test' });
  const t = await amocrm.token(oc, 'authorization_code');
  ok('amoCRM OAuth: код обменян на access/refresh, срок — из expires_in', t.ok && t.secret.refresh_token === 'r1' && Date.parse(t.expires_at) === oc.now() + 86400000);
  state.amoAccess = 'a-revoked';
  const oc2 = ctxFor(t.secret, { subdomain: 'test' }); oc2.expiresAt = new Date(oc2.now() + 3600e3).toISOString();
  const chk2 = await amocrm.check(oc2);
  ok('amoCRM OAuth: 401 → обновление токена, новая пара сохранена сразу, запрос повторён', chk2.ok && ctxSaved.at(-1)[0].refresh_token === 'r2' && oc2.secret.access_token.startsWith('a2-'));
  const oc3 = ctxFor({ ...t.secret, refresh_token: 'r1' }, { subdomain: 'test' }); oc3.expiresAt = new Date(oc3.now() - 1000).toISOString();
  const chk3 = await amocrm.check(oc3);
  ok('amoCRM OAuth: старый (уже использованный) refresh_token не работает — ошибка, без токенов в тексте', !chk3.ok && !/r1|access-token/.test(chk3.error || ''));
}
/* Битрикс24 */
{
  ok('Битрикс24: вебхук — только https, домен, /rest/<id>/<код>/', !!bitrix24.parseWebhook('https://portal.bitrix24.ru/rest/12/k3yW3bh00kCode1/') && !bitrix24.parseWebhook('http://portal.bitrix24.ru/rest/12/k3yW3bh00kCode1/') && !bitrix24.parseWebhook('https://127.0.0.1/rest/1/k3yW3bh00kCode1/') && !bitrix24.parseWebhook('https://localhost/rest/1/k3yW3bh00kCode1/') && !bitrix24.parseWebhook('https://portal.bitrix24.ru/crm/'));
  ok('Битрикс24 (CL2-SEC-10): чужой домен отклонён, облачный портал принят', !bitrix24.parseWebhook('https://example.com/rest/12/k3yW3bh00kCode1/') && !bitrix24.parseWebhook('https://evil.bitrix24.ru.example.com/rest/12/k3yW3bh00kCode1/') && !!bitrix24.parseWebhook('https://x.bitrix24.kz/rest/12/k3yW3bh00kCode1/'));
  const v = bitrix24.validate({ webhook: 'https://Portal.Bitrix24.ru/rest/12/k3yW3bh00kCode1/crm.lead.add' });
  ok('Битрикс24: адрес нормализуется до базы вебхука, домен — в настройки', v.secret.webhook === 'https://portal.bitrix24.ru/rest/12/k3yW3bh00kCode1/' && v.config.portal === 'portal.bitrix24.ru');
  const ctx = ctxFor(v.secret, { tasks: true, responsible_id: 12 });
  const chk = await bitrix24.check(ctx);
  ok('Битрикс24: QUERY_LIMIT_EXCEEDED (503) — пауза и повтор; profile отвечает', chk.ok && ctx._clock.slept.length >= 1);
  const lead = await bitrix24.exportItem(ctx, { ...PAY, buyer_phone: '+79991234567' });
  const f = state.b24.at(-1).fields;
  ok('Битрикс24: отклик → crm.lead.add (TITLE, NAME, OPPORTUNITY, SOURCE_ID, ORIGINATOR_ID/ORIGIN_ID, PHONE)', lead.ok && lead.ext_id === '3000' && f.NAME === 'Анна' && f.OPPORTUNITY === 54990 && f.ORIGINATOR_ID === 'gimmi' && f.ORIGIN_ID === PAY.ref_id && f.PHONE[0].VALUE === '+79991234567');
  const dup = await bitrix24.exportItem({ ...ctx, attempt: 2 }, PAY);
  ok('Битрикс24: повтор находит лид по ORIGIN_ID — без дубля', dup.ok && dup.ext_id === '3000' && state.b24.filter(x => x.kind === 'lead').length === 1);
  const deal = await bitrix24.exportItem(ctx, { ...PAY, kind: 'deal', ref_id: 'eeeeeeee-0000-4000-8000-000000000001', lead_ext_id: '3000' });
  ok('Битрикс24: выбор покупателя → crm.deal.add со связью с лидом и задача менеджеру tasks.task.add', deal.ok && state.b24.find(x => x.kind === 'deal').fields.LEAD_ID === 3000 && state.b24.find(x => x.kind === 'task').fields.RESPONSIBLE_ID === 12 && /задача менеджеру/.test(deal.message));
  const badCtx = ctxFor({ webhook: 'https://portal.bitrix24.ru/rest/12/WrongCode123/' });
  const bad = await bitrix24.check(badCtx);
  ok('Битрикс24: неверный вебхук — понятная ошибка', !bad.ok && /Токен не принят/.test(bad.error));
}

/* ================================ 1С ================================ */
{
  const imp = parseImport(decodeXml(fx('import.xml')));
  ok('1С import.xml: товары с Ид, артикулом и названием; помеченные на удаление пропущены', imp.items.length === 2 && imp.items[0].name === 'Смартфон Apple iPhone 13 128 ГБ & чехол' && imp.items[0].article === 'MT-13-128' && !imp.onlyChanges);
  const off = parseOffers(decodeXml(fx('offers.xml')));
  ok('1С offers.xml: цена за единицу и остаток (Количество или сумма по складам)', off.items[0].price === 54990 && off.items[0].quantity === 3 && off.items[1].price === 2490.5 && off.items[1].quantity === 7);
  const H = h => new Headers(h);
  ok('1С: вход по Basic и по куке сессии', onecCredentials(H({ authorization: 'Basic ' + btoa('g123:пароль'.replace('пароль', 'pass')) })).login === 'g123' && onecCredentials(H({ cookie: 'x=1; gimmi1c=' + 'a'.repeat(48) })).session === 'a'.repeat(48) && onecCredentials(H({})) === null);
  ok('1С: ответы протокола (checkauth, init, success, failure)', reply.checkauth('t') === 'success\ngimmi1c\nt\n' && /^zip=no\nfile_limit=\d+\n$/.test(reply.init()) && reply.failure('a\nb') === 'failure\na b\n');
  const xml = ordersXml([{ ...PAY, kind: 'deal', created_at: '2026-12-14T10:00:00Z' }], new Date('2026-12-14T11:00:00Z'));
  ok('1С: заказ для 1С (CommerceML 2.08) — сумма, товар, комментарий со ссылкой; без телефона, если его нет', /<ХозОперация>Заказ товара<\/ХозОперация>/.test(xml) && /<Сумма>54990.00<\/Сумма>/.test(xml) && /\?wish=/.test(xml) && !/Телефон/.test(xml));
  ok('1С: спецсимволы в XML экранируются', /&lt;b&gt;/.test(ordersXml([{ ...PAY, title: '<b>x</b>' }])));
  const win = new Uint8Array([...Buffer.from('<?xml version="1.0" encoding="windows-1251"?><a>'), 0xd7, 0xe0, 0xe9, ...Buffer.from('</a>')]);
  ok('1С: XML в windows-1251 читается', decodeXml(win).includes('<a>Чай</a>'));
}

/* ===================== Сервис Edge Function на поддельной базе ===================== */
{
  const db = { integ: new Map(), secrets: new Map(), outbox: new Map(), events: [], stock: [], files: new Map(), onecOk: false };
  const USER = 'uuuuuuuu-0000-4000-8000-000000000001';
  const svc = async (action, d) => {
    switch (action) {
      case 'prepare': { if (d.provider === 'amocrm' && !db.amoEnabled) throw new Error('Подключение этого сервиса пока недоступно'); const id = 'i-' + d.provider; const cur = db.integ.get(id) || { id, provider: d.provider, user: d.user, config: {}, status: 'new' }; cur.config = { ...cur.config, ...d.config }; db.integ.set(id, cur); return { id, config: cur.config }; }
      case 'secret_put': db.secrets.set(d.id, d.secret); db.integ.get(d.id).mask = d.mask; return { mode: 'vault' };
      case 'secret_get': return { secret: db.secrets.get(d.id) || null };
      case 'state': { const i = db.integ.get(d.id); if (d.status) i.status = d.status; Object.assign(i.config, d.config || {}); if (d.log) db.events.push(d.log); return { ok: true, item: { id: i.id, status: i.status, secret_mask: i.mask } }; }
      case 'get': { const i = [...db.integ.values()].find(x => x.user === d.user && x.provider === d.provider); return i ? { ok: true, ...i, enabled: true } : { ok: false }; }
      case 'sync_claim': return { ok: true };
      case 'stock_begin': return { run: 1 };
      case 'stock_upsert': db.stock.push(...d.items); return { stored: d.items.length };
      case 'stock_finish': db.events.push(d.message); return { ok: true };
      case 'due': return { outbox: [...db.outbox.keys()].filter(k => db.outbox.get(k).state === 'pending'), imports: [] };
      case 'outbox_take': { const o = db.outbox.get(d.outbox); o.attempt++; const i = db.integ.get(o.integ); return { ok: true, id: i.id, user: i.user, provider: i.provider, config: i.config, attempt: o.attempt, payload: o.payload }; }
      case 'outbox_done': db.outbox.get(d.outbox).state = 'done'; db.outbox.get(d.outbox).ext = d.ext_id; db.events.push(d.message); return { ok: true };
      case 'outbox_fail': db.outbox.get(d.outbox).state = d.retry ? 'pending' : 'failed'; if (d.hold) db.outbox.get(d.outbox).attempt--; db.outbox.get(d.outbox).fail = d; db.events.push(d.message); return { ok: true };
      case 'tick_auth': return { ok: d.token === 't'.repeat(48) };
      case 'onec_auth': return d.login === 'g1' && d.password === 'pw' ? { ok: true, id: 'i-onec', config: { import: true, orders: true }, session: 'f'.repeat(48) } : d.session === 'f'.repeat(48) ? { ok: true, id: 'i-onec', config: { import: true, orders: true } } : { ok: false };
      case 'onec_file': db.files.set(d.filename, (db.files.get(d.filename) || '') + Buffer.from(d.b64, 'base64').toString('latin1')); return { ok: true };
      case 'onec_take': { const v = db.files.get(d.filename); db.files.delete(d.filename); return { b64: v ? Buffer.from(v, 'latin1').toString('base64') : '' }; }
      case 'onec_orders': return { orders: [{ ...PAY, kind: 'deal' }] };
      case 'onec_orders_done': db.onecOk = true; return { ok: true };
      case 'log': db.events.push(d.message); return { ok: true };
    }
    throw new Error('svc ' + action);
  };
  const c = clock();
  const service = createService({ origins: ['https://site.example', 'https://www.site.example'], fetch: fetchMock, svc, userFromToken: async t => (t === 'user-jwt' ? { id: USER } : null), secondStep: async () => 'ok', key: '', now: c.now, sleep: c.sleep });
  const post = (body, headers = {}) => service.handle(new Request('https://fn.example/functions/v1/gimmi-integrations-v151', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer user-jwt', origin: 'https://xn--c1akap.xn--p1ai', ...headers }, body: JSON.stringify(body) }));
  const r0 = await post({ action: 'save', provider: 'moysklad', secret: { token: 'x' } }, { authorization: 'Bearer nope' });
  ok('функция: без сессии — 401', r0.status === 401);
  const r1 = await post({ action: 'save', provider: 'moysklad', config: { import: true, orders: true }, secret: { token: 'ms-token-0123456789abcdef' } });
  const j1 = await r1.json(), text1 = JSON.stringify(j1);
  ok('функция: сохранение МойСклад — токен в хранилище (JSON), проверка прошла, статус ok', r1.status === 200 && j1.ok && JSON.parse(db.secrets.get('i-moysklad')).token === 'ms-token-0123456789abcdef' && db.integ.get('i-moysklad').status === 'ok');
  ok('функция: в ответе клиенту только маска, токена нет', !text1.includes('ms-token-0123456789abcdef') && j1.item.secret_mask === '••••cdef');
  ok('функция: CORS только для сайта ГИММИ', r1.headers.get('access-control-allow-origin') === 'https://site.example');
  const r2 = await post({ action: 'save', provider: 'amocrm', config: { subdomain: 'test' }, secret: { token: 'amo-long-token-' + 'x'.repeat(40) } });
  ok('функция: сервис выключен на площадке — 403 «пока недоступно», токен не сохраняется', r2.status === 403 && !db.secrets.has('i-amocrm'));
  const r3 = await post({ action: 'save', provider: 'bitrix24', secret: { webhook: 'http://evil/rest/1/x/' } });
  ok('функция: неверный вебхук отклоняется до базы', r3.status === 400 && /вебхук/.test((await r3.json()).error));
  state.msFail429 = 0;
  const r4 = await post({ action: 'sync', provider: 'moysklad' });
  const j4 = await r4.json();
  ok('функция: «Синхронизировать сейчас» — импорт ассортимента (4 позиции)', r4.status === 200 && j4.ok && j4.total === 4 && db.stock.length === 4);
  // Очередь: успешная выгрузка и временная ошибка с повтором позже.
  db.integ.set('i-b24', { id: 'i-b24', provider: 'bitrix24', user: USER, config: {}, status: 'ok' }); db.secrets.set('i-b24', JSON.stringify({ webhook: 'https://portal.bitrix24.ru/rest/12/k3yW3bh00kCode1/' }));
  db.outbox.set(1, { integ: 'i-b24', state: 'pending', attempt: 0, payload: { ...PAY, ref_id: 'ffffffff-0000-4000-8000-000000000001' } });
  db.outbox.set(2, { integ: 'i-moysklad', state: 'pending', attempt: 0, payload: { ...PAY, kind: 'deal', ref_id: 'ffffffff-0000-4000-8000-000000000002' } });
  db.integ.set('i-amo-bad', { id: 'i-amo-bad', provider: 'amocrm', user: USER, config: { subdomain: 'test' }, status: 'ok' }); db.secrets.set('i-amo-bad', JSON.stringify({ mode: 'long_token', token: 'revoked-token-' + 'z'.repeat(40) }));
  db.outbox.set(3, { integ: 'i-amo-bad', state: 'pending', attempt: 0, payload: { ...PAY, ref_id: 'ffffffff-0000-4000-8000-000000000003' } });
  state.b24Limit = 5; // Битрикс24 «занят» дольше, чем допускают повторы внутри запроса
  const tickBad = await service.handle(new Request('https://fn.example/x', { method: 'POST', headers: { 'x-gimmi-tick': 'bad' }, body: '{}' }));
  ok('фон: чужой токен вызова — 404', tickBad.status === 404);
  const tick = await (await service.handle(new Request('https://fn.example/x', { method: 'POST', headers: { 'x-gimmi-tick': 't'.repeat(48) }, body: '{}' }))).json();
  ok('фон: МойСклад — заказ создан; Битрикс24 перегружен — запись остаётся в очереди на повтор', tick.sent === 1 && db.outbox.get(2).state === 'done' && db.outbox.get(1).state === 'pending' && db.outbox.get(1).fail.retry === true);
  // Новый аудит, п. 540: запись, на которой сервис не принял токен, не теряется — ждёт в очереди починки подключения.
  ok('фон: отозванный токен amoCRM — подключение помечено ошибкой, запись ждёт в очереди и попытку не тратит', db.outbox.get(3).state === 'pending' && db.outbox.get(3).fail.hold === true && db.outbox.get(3).attempt === 0 && db.integ.get('i-amo-bad').status === 'error');
  db.outbox.get(3).state = 'held'; // настоящая база не отдаёт очередь подключения в «Ошибке» (проверяет crm_queue_v164_test.mjs)
  ok('фон: в журнале нет токенов', !db.events.join('\n').match(/k3yW3bh00kCode1|ms-token-0123|revoked-token/), db.events.join(' | '));
  state.b24Limit = 0;
  const tick2 = await (await service.handle(new Request('https://fn.example/x', { method: 'POST', headers: { 'x-gimmi-tick': 't'.repeat(48) }, body: '{}' }))).json();
  ok('фон: следующий запуск — Битрикс24 принял лид', tick2.sent === 1 && db.outbox.get(1).state === 'done');
  // 1С целиком: checkauth → init → file (2 куска) → import → query → success.
  const onecReq = (q, init = {}) => service.handle(new Request('https://fn.example/functions/v1/gimmi-integrations-v151?' + q, init));
  const basic = { authorization: 'Basic ' + btoa('g1:pw') };
  const a0 = await onecReq('type=catalog&mode=checkauth', { headers: { authorization: 'Basic ' + btoa('g1:wrong') } });
  ok('1С: неверный пароль — 401 failure', a0.status === 401 && /^failure/.test(await a0.text()));
  const a1 = await (await onecReq('type=catalog&mode=checkauth', { headers: basic })).text();
  const cookie = { cookie: 'gimmi1c=' + a1.split('\n')[2] };
  const a2 = await (await onecReq('type=catalog&mode=init', { headers: cookie })).text();
  const xml = fx('offers.xml'), half = Math.floor(xml.length / 2);
  await onecReq('type=catalog&mode=file&filename=offers.xml', { method: 'POST', headers: cookie, body: xml.subarray(0, half) });
  await onecReq('type=catalog&mode=file&filename=offers.xml', { method: 'POST', headers: cookie, body: xml.subarray(half) });
  const before = db.stock.length;
  const a3 = await (await onecReq('type=catalog&mode=import&filename=offers.xml', { headers: cookie })).text();
  const bad = await onecReq('type=catalog&mode=file&filename=../x.xml', { method: 'POST', headers: cookie, body: 'x' });
  ok('1С: checkauth (кука) → init → файл кусками → import: цены и остатки сохранены', a1.startsWith('success\ngimmi1c\n') && a2.startsWith('zip=no') && a3 === 'success\n' && db.stock.length - before === 2 && db.stock.at(-1).quantity === 7);
  ok('1С: имя файла с «..» отклоняется', bad.status === 400);
  const q = await onecReq('type=sale&mode=query', { headers: cookie });
  const qx = await q.text();
  const s = await (await onecReq('type=sale&mode=success', { headers: cookie })).text();
  ok('1С: заказы отдаются XML (UTF-8), после success отмечены выгруженными', /xml/.test(q.headers.get('content-type')) && /<Документ>/.test(qx) && s === 'success\n' && db.onecOk);
  ok('base64 туда и обратно', b64decode(b64encode(new Uint8Array([0, 1, 255, 128]))).join() === '0,1,255,128');
}
ok('текст для CRM: без телефона, со ссылкой и ценой', /Переписка: https/.test(leadText(PAY)) && /54 990 ₽/.test(leadText(PAY)) && !/\+7/.test(leadText(PAY)));

server.close();
console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
