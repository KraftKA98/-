// ГИММИ 151 (CL-051, CL-008, CL-052): модульные проверки data-v151.js и live-v151.js без браузера и без сети.
// Запуск: node supabase/tests/infra_v151_test.mjs
import vm from 'node:vm';
import { readFileSync , readdirSync} from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = name => readFileSync(path.join(ROOT, name), 'utf8');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok || !detail ? '' : ' — ' + JSON.stringify(detail).slice(0, 400))); };
const wait = ms => new Promise(r => setTimeout(r, ms));

class Storage { constructor() { this.m = new Map(); } get length() { return this.m.size; } key(i) { return [...this.m.keys()][i] ?? null; } getItem(k) { return this.m.has(k) ? this.m.get(k) : null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }

/* Окружение страницы: document/window — EventTarget, глобалы встроенного скрипта объявлены через let, как на сайте. */
function makePage({ elements = {} } = {}) {
  const doc = new EventTarget();
  Object.assign(doc, { visibilityState: 'visible', readyState: 'complete', documentElement: { dataset: {} }, getElementById: id => elements[id] || null });
  const win = new EventTarget();
  const calls = [];
  const log = name => (...args) => { calls.push([name, ...args]); return Promise.resolve(); };
  const ctx = vm.createContext({ console, Headers, setTimeout, clearTimeout, structuredClone, Promise, JSON, Date, Math, Map, Set, Proxy, Object, Array, String, Number, Error, TypeError, URL, CustomEvent, Event, EventTarget, MutationObserver: undefined,
    document: doc, navigator: { onLine: true }, localStorage: new Storage(), sessionStorage: new Storage() });
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.addEventListener = win.addEventListener.bind(win); ctx.removeEventListener = win.removeEventListener.bind(win); ctx.dispatchEvent = win.dispatchEvent.bind(win);
  vm.runInContext(`let user=null, db=null, offers=[], deals=[], requests=[], notifications=[], offerImages=[], mode='home', inboxModeV237='chats';
    function setAccountV29(next){ user = next; }`, ctx);
  for (const name of ['loadNotifications', 'updateBadge', 'dmRefreshBadgeV237', 'loadMessages', 'loadDirectMessagesV237', 'loadDirectInboxV237', 'loadDetailedRequestOffers', 'renderAll', 'includeRequestsV138']) ctx[name] = log(name);
  // ГИММИ 159 (AUDIT-023): модули подписываются на хуки gimmiCore; заглушки refreshAll/showRequest зовут их, как функции сайта.
  vm.runInContext(readFileSync(new URL('../../core-helpers-v156.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext('async function refreshAll(){ __calls.push(["refreshAll"]); await gimmiCore.hooks.runAsync("refresh:done", { result: true }); } function showRequest(id){ __calls.push(["showRequest", id]); gimmiCore.hooks.run("request:shown", { id, request: null }); }', Object.assign(ctx, { __calls: calls }));
  return { ctx, doc, calls, run: code => vm.runInContext(code, ctx), count: name => calls.filter(c => c[0] === name).length };
}

/* ================= data-v151 ================= */
{
  const P = makePage();
  P.run(src('data-v151.js'));
  const g = P.ctx.gData;
  check('data: gData и помощник опросов объявлены', !!g && typeof P.ctx.pollGateV151 === 'function' && typeof P.ctx.pollIntervalV151 === 'function');

  // Схлопывание одинаковых одновременных запросов и независимые копии данных.
  let n = 0;
  const loader = () => { n++; return wait(20).then(() => ({ data: [{ id: 1, price: 100 }], error: null })); };
  const [a, b] = await Promise.all([g.query('k1', loader, { ttl: 1000 }), g.query('k1', loader, { ttl: 1000 })]);
  check('data: два одновременных запроса — одна загрузка', n === 1, n);
  a.data[0].price = 1; check('data: потребители получают копии (правка одного не видна другому)', b.data[0].price === 100);
  await g.query('k1', loader, { ttl: 1000 }); check('data: в пределах TTL — из кэша', n === 1, n);

  // TTL
  let t = 0; const tl = () => ({ data: ++t, error: null });
  await g.query('ttl', tl, { ttl: 40 }); await g.query('ttl', tl, { ttl: 40 }); await wait(60); await g.query('ttl', tl, { ttl: 40 });
  check('data: по истечении TTL загружает заново', t === 2, t);

  // Ошибки не кэшируются
  let e = 0; const el = () => { e++; return { data: null, error: { code: '42501', message: 'нет прав' }, status: 403 }; };
  await g.query('err', el, { ttl: 1000 }); await g.query('err', el, { ttl: 1000 });
  check('data: ответ с ошибкой не кэшируется и 4xx не повторяется', e === 2, e);

  // Инвалидация по тегу и по началу ключа
  let iv = 0; const il = () => ({ data: ++iv, error: null });
  await g.query('offers:list', il, { ttl: 5000, tags: ['offers'] });
  check('data: invalidate(тег) сбрасывает запись', g.invalidate('offers') === 1);
  await g.query('offers:list', il, { ttl: 5000, tags: ['offers'] }); check('data: после сброса — новая загрузка', iv === 2, iv);
  check('data: invalidate(начало ключа)', g.invalidate('offers:') === 1);

  // Сброс во время загрузки: устаревший ответ не кэшируется
  let fl = 0; const slow = () => { fl++; return wait(30).then(() => ({ data: fl, error: null })); };
  const pending = g.query('race', slow, { ttl: 5000, tags: ['deals'] }); g.invalidate('deals'); await pending;
  await g.query('race', slow, { ttl: 5000, tags: ['deals'] }); check('data: ответ, полученный во время записи, не попадает в кэш', fl === 2, fl);

  // Изоляция пользователей: ключ включает id; смена аккаунта — полная очистка
  P.run(`user = { id: 'aaaaaaaa-0000-0000-0000-000000000001' }`);
  const who = () => ({ data: P.run('user.id'), error: null });
  const ra = await g.query('me', who, { ttl: 60000 });
  P.run(`user = { id: 'bbbbbbbb-0000-0000-0000-000000000002' }`);   // без очистки — другой ключ
  const rb = await g.query('me', who, { ttl: 60000 });
  check('data: личный кэш одного пользователя не отдаётся другому', ra.data !== rb.data && rb.data.startsWith('bbbb'), [ra.data, rb.data]);
  const pub = await g.query('pub', () => ({ data: 'общее', error: null }), { ttl: 60000, scope: 'public' });
  check('data: публичная запись общая', pub.data === 'общее' && g.keys().some(k => k === 'p|pub'));

  // Повтор только для временных сбоев
  let r1 = 0; const flaky = () => { r1++; return r1 < 3 ? { data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 } : { data: 'ok', error: null }; };
  const fr = await g.query('flaky', flaky, { ttl: 0, base: 1 });
  check('data: сетевая ошибка — повтор с паузой (2 повтора) и успех', fr.data === 'ok' && r1 === 3, r1);
  let r2 = 0; const s5 = () => { r2++; return { data: null, error: { message: 'bad gateway' }, status: 502 }; };
  await g.query('s5', s5, { ttl: 0, base: 1 }); check('data: 5xx — не больше 3 попыток', r2 === 3, r2);
  let r3 = 0; const s429 = () => { r3++; return r3 === 1 ? { data: null, error: { message: 'too many' }, status: 429 } : { data: 1, error: null }; };
  await g.query('s429', s429, { ttl: 0, base: 1 }); check('data: 429 — повтор', r3 === 2, r3);
  let r4 = 0; const thrower = () => { r4++; throw new TypeError('Failed to fetch'); };
  let thrown = false; try { await g.query('thr', thrower, { ttl: 0, base: 1 }); } catch { thrown = true; }
  check('data: исключение сети — повтор и затем ошибка вызывающему', thrown && r4 === 3, r4);

  // Обёртка fetch: чтения повторяются, записи — нет и сбрасывают кэш
  const statuses = []; let fetches = 0, dead = false;
  const inner = async (url, init) => { fetches++; const s = statuses.shift() ?? 200; return { status: s, ok: s < 400, url, clone: () => ({ text: async () => JSON.stringify({ code: dead ? '40P01' : 'XX000' }) }) }; };
  const f = g._fetch(inner);
  statuses.push(503, 200); let res = await f('https://x.supabase.co/rest/v1/offers?select=id', { method: 'GET' });
  check('fetch: GET с 503 повторяется', res.status === 200 && fetches === 2, fetches);
  fetches = 0; statuses.push(503); res = await f('https://x.supabase.co/rest/v1/offers', { method: 'POST', body: '{}' });
  check('fetch: запись (POST в таблицу) не повторяется', res.status === 503 && fetches === 1, fetches);
  fetches = 0; statuses.push(500, 200); res = await f('https://x.supabase.co/rest/v1/rpc/gimi_states_v121', { method: 'POST', body: '{}' });
  check('fetch: читающая функция из белого списка повторяется', res.status === 200 && fetches === 2, fetches);
  fetches = 0; statuses.push(500); res = await f('https://x.supabase.co/rest/v1/rpc/gimi_select_offer_v58', { method: 'POST', body: '{}' });
  check('fetch: изменяющая функция не повторяется', res.status === 500 && fetches === 1, fetches);
  // Новый аудит, п. 718: чтение, у которого вид действия передан внутри запроса, — тоже чтение; запись той же функции — нет.
  for (const [name, action] of [['hochu_workspace_v25', 'templates_get'], ['hochu_workspace_v25', 'block_list'], ['gimmi_safety_v151', 'mine'], ['hochu_social_v27', 'drafts'], ['gimmi_tariffs', 'page']]) {
    fetches = 0; statuses.length = 0; statuses.push(503, 200); res = await f('https://x.supabase.co/rest/v1/rpc/' + name, { method: 'POST', body: JSON.stringify({ p_action: action, p_data: {} }) });
    check(`fetch: чтение с действием ${name}/${action} при 503 повторяется`, res.status === 200 && fetches === 2, fetches);
  }
  for (const body of ['{"p_action":"templates_save"}', '{"p_action":"constructor"}', '{}', 'не JSON']) {
    fetches = 0; statuses.length = 0; statuses.push(503); res = await f('https://x.supabase.co/rest/v1/rpc/hochu_workspace_v25', { method: 'POST', body });
    check('fetch: запись той же функции не повторяется: ' + body, res.status === 503 && fetches === 1, fetches);
  }
  // Новый аудит, п. 487: взаимная блокировка — действие отменено целиком, один повтор без участия человека.
  dead = true; fetches = 0; statuses.push(500); res = await f('https://x.supabase.co/rest/v1/rpc/hochu_workspace_v25', { method: 'POST', body: '{"p_action":"deal_step"}' });
  check('fetch: действие, отменённое взаимной блокировкой, повторяется один раз и проходит', res.status === 200 && fetches === 2, fetches);
  fetches = 0; statuses.push(500, 500, 500); res = await f('https://x.supabase.co/rest/v1/rpc/hochu_workspace_v25', { method: 'POST', body: '{"p_action":"deal_step"}' });
  check('fetch: второй раз подряд — ошибка отдаётся сайту, третьего запроса нет', res.status === 500 && fetches === 2, fetches);
  dead = false; statuses.length = 0;
  fetches = 0; statuses.push(400); res = await f('https://x.supabase.co/rest/v1/requests?id=eq.1', { method: 'GET' });
  check('fetch: 4xx не повторяется', fetches === 1, fetches);
  fetches = 0; statuses.push(503); res = await f('https://x.supabase.co/auth/v1/token', { method: 'POST' });
  check('fetch: авторизация проходит без изменений', fetches === 1);
  await g.query('o', () => ({ data: 1, error: null }), { ttl: 60000, tags: ['offers'] });
  await g.query('d', () => ({ data: 1, error: null }), { ttl: 60000, tags: ['deals'] });
  await f('https://x.supabase.co/rest/v1/offers?id=eq.1', { method: 'PATCH', body: '{}' });
  check('fetch: PATCH offers сбрасывает теги offers, но не deals', !g.keys().some(k => k.endsWith('|o')) && g.keys().some(k => k.endsWith('|d')), g.keys());
  await f('https://x.supabase.co/rest/v1/rpc/hochu_tools_v41', { method: 'POST', body: JSON.stringify({ p_action: 'heartbeat' }) });
  check('fetch: «тихое» действие (heartbeat) кэш не трогает', g.keys().some(k => k.endsWith('|d')));
  await f('https://x.supabase.co/rest/v1/rpc/gimi_select_offer_v58', { method: 'POST', body: '{}' });
  check('fetch: неизвестная изменяющая функция сбрасывает весь личный кэш', !g.keys().some(k => k.startsWith('u|')), g.keys());

  // Обёртка db.rpc
  let rpcCalls = 0;
  const client = { rpc(fn, args) { rpcCalls++; const out = { data: { fn, args }, error: null }; return { then: (ok, bad) => wait(10).then(() => out).then(ok, bad), single: () => ({ single: true, fn }) }; } };
  g._attach(client);
  const [x1, x2] = await Promise.all([client.rpc('hochu_direct_inbox_v237'), client.rpc('hochu_direct_inbox_v237')]);
  check('rpc: одинаковые одновременные вызовы читающей функции схлопываются', rpcCalls === 1 && x1.data.fn === 'hochu_direct_inbox_v237' && x2.data.fn === 'hochu_direct_inbox_v237', rpcCalls);
  await client.rpc('hochu_direct_inbox_v237'); check('rpc: повтор в пределах TTL — из кэша', rpcCalls === 1, rpcCalls);
  await client.rpc('hochu_questions_v249', { p_request_id: 'a' }); await client.rpc('hochu_questions_v249', { p_request_id: 'b' });
  check('rpc: разные аргументы — разные записи', rpcCalls === 3, rpcCalls);
  await client.rpc('gimi_select_offer_v58', {}); await client.rpc('gimi_select_offer_v58', {});
  check('rpc: функция вне белого списка не кэшируется', rpcCalls === 5, rpcCalls);
  const single = client.rpc('hochu_direct_inbox_v237').single();
  await Promise.all([client.rpc('gimi_states_v121'), client.rpc('gimi_states_v121')]); await client.rpc('gimi_states_v121');
  check('rpc: статусы сделок (ttl 0) — одновременные схлопываются, но ответ не хранится', rpcCalls === 8, rpcCalls);
  check('rpc: цепочка (.single) — обычный вызов', single.single === true && rpcCalls === 8, rpcCalls);
  /* ГИММИ 157.5 (CL2-PERF-04): читающие действия функций с p_action. */
  await Promise.all([client.rpc('hochu_workspace_v25', { p_action: 'hidden_list', p_data: {} }), client.rpc('hochu_workspace_v25', { p_action: 'hidden_list', p_data: {} })]);
  check('rpc: читающее действие (hidden_list) — одновременные вызовы схлопываются', rpcCalls === 9, rpcCalls);
  await client.rpc('hochu_workspace_v25', { p_action: 'hide_set', p_data: { id: 1 } }); await client.rpc('hochu_workspace_v25', { p_action: 'hide_set', p_data: { id: 1 } });
  check('rpc: изменяющее действие той же функции не кэшируется', rpcCalls === 11, rpcCalls);
  const fa = g._fetch(async () => ({ status: 200 }));
  await client.rpc('hochu_social_v27', { p_action: 'settings', p_data: {} });
  const before = g.keys().length;
  await fa('https://x.supabase.co/rest/v1/rpc/hochu_social_v27', { method: 'POST', body: JSON.stringify({ p_action: 'settings', p_data: {} }) });
  check('fetch: читающее действие не сбрасывает кэш', g.keys().length === before && before > 0, [before, g.keys()]);
  await fa('https://x.supabase.co/rest/v1/rpc/hochu_social_v27', { method: 'POST', body: JSON.stringify({ p_action: 'settings_set', p_data: {} }) });
  check('fetch: изменяющее действие сбрасывает личный кэш', !g.keys().some(k => k.startsWith('u|')), g.keys());
  /* Белый список сверяется со снимком схемы: каждая функция объявлена STABLE (Postgres не даёт такой функции изменять данные). */
  /* CL2-FIX-08: снимок схемы + все миграции по порядку; действует последнее определение функции. */
  const migDir = path.join(ROOT, 'supabase/migrations');
  const baseline = [readFileSync(path.join(ROOT, 'supabase/schema/baseline-v150.1.sql'), 'utf8'), ...readdirSync(migDir).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(path.join(migDir, f), 'utf8'))].join('\n');
  const notStable = g.readRpc.filter(name => { const all = [...baseline.matchAll(new RegExp('CREATE (?:OR REPLACE )?FUNCTION "?(?:public"?\\.)?"?' + name + '"?\\s*\\([\\s\\S]*?AS \\$', 'gi'))]; const m = all[all.length - 1]; return !m || !/\bSTABLE\b/i.test(m[0]); });
  check('rpc: белый список — только STABLE-функции из снимка схемы', g.readRpc.length >= 15 && notStable.length === 0, notStable);
  /* ГИММИ 158 (AUDIT-025): VOLATILE-чтения (пишут только служебный кэш на сервере) — закрытый перечень, новые добавлять осознанно. */
  const SIDE = ['gimmi_wish_insight_v151', 'gimmi_trust_many_v151', 'gimmi_response_time_v156', 'hochu_auction_state_v244'];
  check('rpc: VOLATILE-чтения — только из перечня и не в STABLE-списке', JSON.stringify([...(g.readRpcSide || [])].sort()) === JSON.stringify([...SIDE].sort()) && !SIDE.some(n => g.readRpc.includes(n)), g.readRpcSide);

  // Выход: очистка кэша и личных ключей хранилища
  const uid = 'cccccccc-0000-0000-0000-000000000003';
  P.run(`user = { id: '${uid}' }`);
  await g.query('mine', () => ({ data: 1, error: null }), { ttl: 60000 });
  const ls = P.ctx.localStorage, ss = P.ctx.sessionStorage;
  for (const k of ['hochu_favorites_' + uid, 'hochu_draft_v52_' + uid + '_wish', 'gimi_multi_v125:' + uid, 'gimi-photo-links-v70', 'gimi_offer_return_v115', 'gimi_upload_v127:x', 'gimi-theme-v78', 'gimi-consent-v73', 'hochu_deletion_receipt_v31', 'sb-vpgzqrwjttyasympoxjm-auth-token', 'hochu_favorites_guest']) ls.setItem(k, '1');
  ss.setItem('gimi_context_v57_' + uid, '1'); ss.setItem('gimi_delete_intent_v133', '1'); ss.setItem('gimi_trust_v142', '1');
  let accountEvents = 0; P.doc.addEventListener('gimmi:account', () => accountEvents++);
  P.run('setAccountV29(null)');
  await wait(5);
  const left = [...ls.m.keys()].sort(), leftS = [...ss.m.keys()].sort();
  check('выход: личный кэш очищен', g.stats().entries === 0 && g.keys().length === 0);
  check('выход: адреса возврата после входа удалены', !left.includes('gimi_offer_return_v115'), left);
  check('выход: данные пользователя на устройстве НЕ удалены (черновики, избранное, очередь фото, ссылки на фото)', ['hochu_favorites_' + uid, 'hochu_draft_v52_' + uid + '_wish', 'gimi_multi_v125:' + uid, 'gimi-photo-links-v70', 'gimi_upload_v127:x'].every(k => left.includes(k)), left);
  check('выход: настройки устройства, токен supabase и квитанция удаления не тронуты', ['gimi-theme-v78', 'gimi-consent-v73', 'hochu_deletion_receipt_v31', 'sb-vpgzqrwjttyasympoxjm-auth-token', 'hochu_favorites_guest'].every(k => left.includes(k)), left);
  check('выход: sessionStorage не тронут (намерение удаления аккаунта сохранено)', leftS.includes('gimi_context_v57_' + uid) && leftS.includes('gimi_delete_intent_v133') && leftS.includes('gimi_trust_v142'), leftS);
  check('выход: событие gimmi:account', accountEvents === 1);

  // Помощник опросов
  const gate = P.ctx.pollGateV151;
  check('опрос: первый проход разрешён, повтор сразу — нет', gate('t', 1000, 5000) === true && gate('t', 1000, 5000) === false);
  P.ctx.gimmiLiveV151 = { state: 'live' };
  check('опрос: при live интервал удлиняется', P.ctx.pollIntervalV151(60000, 300000) === 300000);
  P.ctx.gimmiLiveV151.state = 'connecting';
  check('опрос: при connecting — прежний интервал', P.ctx.pollIntervalV151(60000, 300000) === 60000);
  P.doc.visibilityState = 'hidden';
  check('опрос: скрытая вкладка не опрашивает', gate('h', 10, 10) === false && gate('h2', 10, 10, { hidden: 'allow' }) === true);
  P.doc.visibilityState = 'visible';
}

/* ================= live-v151 ================= */
{
  const elements = {
    chatMessages: { dataset: { offerId: 'offer-open' } },
    requestOffers: { dataset: { requestId: 'req-open' } },
    directMessagesV237: { dataset: { chatId: 'chat-open' } },
    overlay: { classList: { contains: c => c === 'show' } }
  };
  const P = makePage({ elements });
  const channels = [], removed = [], fromCalls = [], scopeCalls = [];
  P.ctx.__mockDb = {
    channel(name) { const ch = { name, bindings: [], status: null, on(type, filter, cb) { this.bindings.push({ type, ...filter, cb }); return this; }, subscribe(cb) { this.status = cb; return this; } }; channels.push(ch); return ch; },
    removeChannel(ch) { removed.push(ch.name); return Promise.resolve('ok'); },
    // Аудит, п. 148: списки своих id для фильтров (желания, предложения, чаты) — цепочка …limit(); фото предложения — …order().
    from(table) { const SCOPE = { requests: ['aaaaaaaa-0000-0000-0000-0000000000a1'], offers: ['aaaaaaaa-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b2'], hochu_direct_chats_v237: ['aaaaaaaa-0000-0000-0000-0000000000c1'] };
      if (SCOPE[table]) { scopeCalls.push(table); const q = { select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; }, limit() { return Promise.resolve({ data: SCOPE[table].map(id => ({ id })), error: null }); } }; return q; }
      const q = { select() { return q; }, eq() { return q; }, order() { fromCalls.push(table); return Promise.resolve({ data: [{ id: 'img1', offer_id: 'o-new', path: 'p', created_at: 'x' }], error: null }); } }; return q; }
  };
  const UID = 'dddddddd-0000-0000-0000-000000000004';
  P.run(`db = __mockDb; user = { id: '${UID}' }; requests.push({ id: 'req-open', buyer_id: '${UID}', status: 'open' }); offers.push({ id: 'o-old', request_id: 'req-open', price: 10 });`);
  P.run(src('data-v151.js'));
  P.run(src('live-v151.js'));
  const live = P.ctx.gimmiLiveV151, T = live._test;
  for (let i = 0; i < 10 && !channels.length; i++) await new Promise(r => setTimeout(r, 0));   // списки id грузятся до подключения
  const ch = channels[0];
  check('live: один канал на пользователя, состояние connecting', channels.length === 1 && ch.name.includes(UID) && live.state === 'connecting', channels.map(c => c.name));
  const b = ch.bindings.map(x => `${x.table}:${x.event}:${x.filter || ''}`);
  check('live: списки своих желаний, предложений и чатов — по одному запросу', scopeCalls.sort().join() === 'hochu_direct_chats_v237,offers,offers,requests', scopeCalls);
  check('live: подписки с фильтрами по своему id и своим спискам', ['messages:INSERT:offer_id=in.(aaaaaaaa-0000-0000-0000-0000000000b1,aaaaaaaa-0000-0000-0000-0000000000b2)', 'offers:INSERT:request_id=in.(aaaaaaaa-0000-0000-0000-0000000000a1)', `offers:UPDATE:seller_id=eq.${UID}`, `notifications:INSERT:recipient_id=eq.${UID}`, `notifications:UPDATE:recipient_id=eq.${UID}`, `deals:INSERT:buyer_id=eq.${UID}`, `deals:UPDATE:seller_id=eq.${UID}`, `requests:UPDATE:buyer_id=eq.${UID}`, `requests:INSERT:buyer_id=eq.${UID}`, 'hochu_direct_messages_v237:INSERT:chat_id=in.(aaaaaaaa-0000-0000-0000-0000000000c1)', `hochu_direct_chats_v237:INSERT:user_low=eq.${UID}`].every(x => b.includes(x)) && ch.bindings.every(x => x.type === 'postgres_changes' && x.schema === 'public'), b);
  check('live: ни одной подписки без фильтра (п. 148)', ch.bindings.every(x => typeof x.filter === 'string' && x.filter.length > 5), b);
  ch.status('SUBSCRIBED');
  check('live: SUBSCRIBED → live, сразу после загрузки догоняющего прохода нет', live.state === 'live' && P.count('refreshAll') === 0);
  const events = []; P.doc.addEventListener('gimmi:live', e => events.push(e.detail));
  const fire = (table, eventType, row, ts = '2026-12-14T10:00:00Z') => ch.bindings.find(x => x.table === table && x.event === eventType).cb({ eventType, new: row, old: {}, commit_timestamp: ts, table, schema: 'public' });

  fire('notifications', 'INSERT', { id: 'n1', recipient_id: UID, title: 't' });
  fire('notifications', 'INSERT', { id: 'n1', recipient_id: UID, title: 't' });
  await wait(600);
  check('live: уведомление → loadNotifications + updateBadge, повтор отброшен', P.count('loadNotifications') === 1 && P.count('updateBadge') >= 1 && live.stats().duplicates === 1, P.calls);
  check('live: событие gimmi:live с таблицей, типом и строкой', events.length === 1 && events[0].table === 'notifications' && events[0].type === 'INSERT' && events[0].row.id === 'n1');
  fire('notifications', 'UPDATE', { id: 'n1', recipient_id: UID, read_at: 'x' }, '2026-12-14T10:00:05Z');
  await wait(600);
  check('live: то же уведомление, другое время события — не повтор', P.count('loadNotifications') === 2);

  fire('messages', 'INSERT', { id: 'm1', offer_id: 'offer-open', body: 'привет' });
  fire('messages', 'INSERT', { id: 'm2', offer_id: 'offer-other', body: 'привет' });
  await wait(400);
  check('live: сообщение в открытый чат → loadMessages(этот чат); в чужой — нет', P.calls.filter(c => c[0] === 'loadMessages').map(c => c[1]).join() === 'offer-open', P.calls.filter(c => c[0] === 'loadMessages'));

  fire('hochu_direct_messages_v237', 'INSERT', { id: 'dm1', chat_id: 'chat-open', body: 'лично' });
  await wait(600);
  check('live: личное сообщение → бейдж и открытый личный чат', P.count('dmRefreshBadgeV237') === 1 && P.calls.some(c => c[0] === 'loadDirectMessagesV237' && c[1] === 'chat-open'));

  fire('offers', 'INSERT', { id: 'o-new', request_id: 'req-open', seller_id: 's', price: 500, description: 'd', created_at: 'c', valid_until: null, is_alternative: false });
  fire('offers', 'UPDATE', { id: 'o-old', request_id: 'req-open', price: 9, description: 'дешевле' }, '2026-12-14T10:01:00Z');
  await wait(450);
  const offersNow = P.run('JSON.stringify(offers)');
  check('live: предложение добавлено/обновлено в массиве offers (без лишних полей)', /"o-new"/.test(offersNow) && /"price":9/.test(offersNow) && !/is_alternative/.test(offersNow), offersNow);
  check('live: открытое желание перерисовано один раз (дебаунс)', P.calls.filter(c => c[0] === 'loadDetailedRequestOffers').length === 1);
  await wait(1700);
  check('live: фото нового предложения догружены одним запросом', fromCalls.join() === 'offer_images' && /img1/.test(P.run('JSON.stringify(offerImages)')));
  check('live: renderAll с задержкой ≥2 с, один раз на пачку событий', P.count('renderAll') === 1, P.count('renderAll'));

  fire('deals', 'INSERT', { id: 'd-x', buyer_id: 'someone', seller_id: 'other', request_id: 'r' });
  check('live: чужая сделка игнорируется', !/d-x/.test(P.run('JSON.stringify(deals)')));
  fire('deals', 'UPDATE', { id: 'd1', buyer_id: UID, seller_id: 's', request_id: 'req-open', status: 'completed' });
  check('live: своя сделка попадает в deals', /"completed"/.test(P.run('JSON.stringify(deals)')));
  fire('requests', 'UPDATE', { id: 'req-open', buyer_id: UID, status: 'closed' });
  check('live: статус своего желания обновлён в requests', P.run("requests.find(r => r.id === 'req-open').status") === 'closed');

  // Скрытая вкладка: сетевые догрузки откладываются до возвращения
  P.doc.visibilityState = 'hidden';
  const before = P.count('loadNotifications');
  fire('notifications', 'INSERT', { id: 'n2', recipient_id: UID });
  await wait(600);
  check('live: в скрытой вкладке загрузчик не вызывается', P.count('loadNotifications') === before);
  P.doc.visibilityState = 'visible'; P.doc.dispatchEvent(new Event('visibilitychange'));
  await wait(600);
  check('live: при возвращении — один догоняющий вызов', P.count('loadNotifications') === before + 1);

  // Обрыв и восстановление: один догоняющий проход
  T.lastSyncAt = 0;
  ch.status('CHANNEL_ERROR');
  check('live: обрыв → connecting', live.state === 'connecting');
  const rBefore = P.count('refreshAll');
  ch.status('SUBSCRIBED');
  check('live: восстановление → live и один догоняющий проход (refreshAll + бейдж + открытые чаты)', live.state === 'live' && P.count('refreshAll') === rBefore + 1 && P.calls.filter(c => c[0] === 'loadMessages').length >= 2, P.calls.slice(-6));
  // Обрыв без восстановления: через паузу — новый канал, старый освобождён
  ch.status('TIMED_OUT');
  await wait(2300);
  check('live: без восстановления через 2 с — новый канал, старый удалён', channels.length === 2 && removed.includes(ch.name), { n: channels.length, removed });
  const ch2 = channels[1];
  T.lastSyncAt = 0; const r2 = P.count('refreshAll');
  ch2.status('SUBSCRIBED');
  check('live: новый канал подключился — догоняющий проход', live.state === 'live' && P.count('refreshAll') === r2 + 1);

  // Событие старого канала после смены аккаунта
  const UID2 = 'eeeeeeee-0000-0000-0000-000000000005';
  P.run(`setAccountV29({ id: '${UID2}' })`);
  await wait(80);
  check('live: смена аккаунта — старый канал удалён, новый на нового пользователя', removed.includes(ch2.name) && channels.length === 3 && channels[2].name.includes(UID2), channels.map(c => c.name));
  const nBefore = P.count('loadNotifications');
  ch2.bindings.find(x => x.table === 'notifications').cb({ eventType: 'INSERT', new: { id: 'n9', recipient_id: UID }, commit_timestamp: 'z' });
  await wait(600);
  check('live: событие прежнего аккаунта игнорируется', P.count('loadNotifications') === nBefore);

  // Открытое чужое желание: отдельный канал по id, снимается при смене
  P.run(`requests.push({ id: 'foreign', buyer_id: 'x' })`);
  P.run(`showRequest('foreign')`);
  const wishCh = channels.find(c => c.name.includes('wish'));
  check('live: открыто чужое желание → канал requests с фильтром id', !!wishCh && wishCh.bindings[0].filter === 'id=eq.foreign');
  T.dropWish();
  check('live: канал желания освобождается', removed.includes(wishCh.name));

  // Выход: канал удалён, состояние offline
  P.run('setAccountV29(null)');
  await wait(80);
  check('live: выход — канал удалён, state=offline', removed.includes(channels[2].name) && live.state === 'offline' && channels.length === 4);
  // pagehide
  P.run(`setAccountV29({ id: '${UID}' })`); await wait(80);
  const last = channels[channels.length - 1];
  P.ctx.dispatchEvent(new Event('pagehide'));
  check('live: pagehide освобождает канал', removed.includes(last.name) && live.state === 'offline');
  // Аудит, п. 148: новый личный чат → канал пересобирается с ним в фильтре личных сообщений
  T.start(); await wait(80);
  const cur = channels[channels.length - 1]; cur.status('SUBSCRIBED');
  const NEWCHAT = 'aaaaaaaa-0000-0000-0000-0000000000c9';
  cur.bindings.find(x => x.table === 'hochu_direct_chats_v237').cb({ eventType: 'INSERT', new: { id: NEWCHAT, user_low: UID, user_high: 'x' }, commit_timestamp: 'c' });
  await wait(1700);
  const nxt = channels[channels.length - 1];
  check('live: новый чат → канал пересобран, чат в фильтре, старый удалён', nxt !== cur && removed.includes(cur.name) && nxt.bindings.some(x => x.table === 'hochu_direct_messages_v237' && x.filter.includes(NEWCHAT)), nxt.bindings.map(x => x.filter));
  const badge = P.count('dmRefreshBadgeV237'); nxt.status('SUBSCRIBED');
  check('live: после пересборки — бейдж личных сообщений догоняется', P.count('dmRefreshBadgeV237') === badge + 1 && live.state === 'live');
  /* Аудит 164.3.118, п. 816: в списке уже 500 — новая переписка всё равно попадает в подписку. */
  T.scope.chat.clear(); for (let i = 0; i < 500; i++) T.scope.chat.add('bbbbbbbb-0000-0000-0000-' + String(i).padStart(12, '0'));
  const LATE = 'aaaaaaaa-0000-0000-0000-0000000000d1';
  nxt.bindings.find(x => x.table === 'hochu_direct_chats_v237').cb({ eventType: 'INSERT', new: { id: LATE, user_low: UID, user_high: 'x' }, commit_timestamp: 'd' });
  await wait(1700);
  const full = channels[channels.length - 1]; full.status('SUBSCRIBED');
  check('live: при 500 чатах новый попадает в подписку первым', full !== nxt && full.bindings.find(x => x.table === 'hochu_direct_messages_v237')?.filter.startsWith('chat_id=in.(' + LATE), full.bindings.map(x => x.filter.slice(0, 80)));

  /* Аудит 164.3.136, DB-001: личная тема вместо подписок на таблицы — по выключателю live_topic, с возвратом на прежний способ. */
  {
    const ROW = { 'o-live': { id: 'o-live', request_id: 'req-open', seller_id: 's', price: 55 } }, asked = [], UID2 = UID;
    let auth = 0; const plainFrom = P.ctx.__mockDb.from;
    P.ctx.__mockDb.realtime = { setAuth() { auth++; return Promise.resolve(); } };
    P.ctx.__mockDb.channel = function (name, opts) { const c = { name, opts, bindings: [], on(type, filter, cb) { this.bindings.push({ type, ...filter, cb }); return this; }, subscribe(cb) { this.status = cb; return this; } }; channels.push(c); return c; };
    P.ctx.__mockDb.from = table => table !== 'offers' ? plainFrom(table) : { select(cols) { const q = { eq(k, id) { q.id = id; return q; }, maybeSingle() { asked.push(cols); return Promise.resolve({ data: ROW[q.id] || null, error: null }); }, in() { return q; }, order() { return q; }, limit() { return Promise.resolve({ data: [], error: null }); } }; return q; } };
    P.ctx.gimmiV156 = { flags: new Set(['live_topic']), loadFlags() { return Promise.resolve(this.flags); } };
    P.run(`user = { id: '${UID2}' }`); live.stop(); scopeCalls.length = 0; T.start(); await wait(50);
    const topic = channels[channels.length - 1];
    check('live: личная тема — один закрытый канал «user:<id>», без условий и списков id', topic.name === 'user:' + UID2 && topic.opts?.config?.private === true && topic.bindings.length === 1 && topic.bindings[0].type === 'broadcast' && auth === 1 && !scopeCalls.length, [topic, auth, scopeCalls]);
    topic.status('SUBSCRIBED');
    const say = (table, type, row) => topic.bindings[0].cb({ payload: { table, type, row, at: String(Math.random()) } });
    const n0 = P.count('loadNotifications'); say('notifications', 'INSERT', { id: 'n-topic' }); await wait(600);
    check('live: тема — уведомление загружено', P.count('loadNotifications') === n0 + 1);
    say('offers', 'INSERT', { id: 'o-live' }); say('offers', 'UPDATE', { id: 'o-live' }); say('offers', 'INSERT', { id: 'o-hidden' }); await wait(400);
    check('live: тема — строка предложения взята запросом, два события подряд — один запрос, недоступная строка не показана', asked.length === 2 && /"o-live".*55/.test(P.run('JSON.stringify(offers)')) && !/o-hidden/.test(P.run('JSON.stringify(offers)')), asked);
    topic.status('CHANNEL_ERROR'); await wait(2300);
    const again = channels[channels.length - 1]; again.status('CHANNEL_ERROR'); await wait(4300);
    const old = channels[channels.length - 1];
    check('live: тема дважды не подключилась — прежние подписки на таблицы', again !== topic && again.name === 'user:' + UID2 && old.name.startsWith('gimmi-live-v151-') && old.bindings.some(x => x.type === 'postgres_changes'), channels.slice(-3).map(c => c.name));
    live.stop();
  }
}

console.log(`\ninfra_v151_test.mjs: пройдено ${passed}, ошибок ${failed}`);
process.exit(failed ? 1 : 0);
