// Гимми v123 в браузере: «Показать текст» у голосового сообщения.
// На изолированном стенде (stand.cjs): телефон 390 и 320 пикселей, компьютер 1440. Сервис распознавания не подключён —
// основное состояние «Расшифровка пока недоступна». Полный путь (согласие → готовится → текст) проверяется
// с подставным переходником: запросы страницы к серверной функции перехватываются и выполняются её же кодом
// (voice-text-core.mjs) на базе стенда. Настоящее аудио и настоящий сервис не используются.
// Запуск из рабочей копии: STAND_DB=gimi_v123 node supabase/tests/voice_text_v123_browser.cjs [папка для скриншотов]   (MODE=m,s,d  ONLY=1,2,3)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = 8320, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal';
const flat = text => String(text || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ');
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText || '').then(flat);
const blockText = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return el && !el.hidden ? el.innerText : ''; }, sel).then(flat);
const shot = async (page, name, sel = '') => { if (!SHOTS) return; if (sel) await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const call = (who, name, action, data = {}) => { try { return S.rpc(who, name, { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const uuid = () => require('crypto').randomUUID();
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const SERVICE = `set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`;
const worker = (action, data = {}) => JSON.parse(admin(`${SERVICE} select public.gimi_voice_text_worker_v123(${q(action)}, ${q(JSON.stringify(data))}::jsonb);`).split('\n').filter(Boolean).pop());
const settings = patch => admin(`update gimi_v123_voice_private.settings set ${Object.entries(patch).map(([k, v]) => `${k} = ${v === null ? 'null' : v}`).join(', ')}`);
const DEFAULTS = { enabled: false, max_duration_ms: 180000, max_bytes: 10485760, user_hour_limit: 10, user_day_limit: 30, daily_seconds_cap: 3600, max_attempts: 2, lease_seconds: 240, retention_days: null };
const textRow = id => JSON.parse(admin(`select coalesce((select jsonb_build_object('status', status, 'body', body, 'attempts', attempts)::text from gimi_v123_voice_private.texts where message_id = ${q(id)}), 'null')`));
const requestsToday = () => Number(admin(`select coalesce((select requests from gimi_v123_voice_private.usage where day = (now() at time zone 'utc')::date), 0)`));
const makeOffer = (buyer, seller, title) => { calm(); const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 65000, ${q(TERMS)}) returning id`).trim(); return { wish, offer }; };
/* Голосовое на стенде: сообщение переписки + запись о файле (сам файл «скачивает» подставная функция). */
const voice = (offer, sender, { mime = 'audio/webm', size = 48000, duration = 12000 } = {}) => {
  calm();
  const id = S.runAs(sender, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(sender.id)}, '🎤 Голосовое сообщение') returning id`).trim();
  const file = `${sender.id}/offer/${offer}/${uuid()}.${mime === 'audio/mp4' ? 'm4a' : 'webm'}`;
  admin(`insert into hochu_trade_private.voices (kind, context_id, message_id, owner_id, path, mime, size, duration_ms, fingerprint) values ('offer', ${q(offer)}, ${q(id)}, ${q(sender.id)}, ${q(file)}, ${q(mime)}, ${size}, ${duration}, md5(${q(id)}))`);
  return { id, path: file };
};
const cellOf = id => `${M} #chatMessages [data-voice-message-v55="${id}"]`, blockOf = id => `${M} #chatMessages [data-voice-text-v123="${id}"]`;
const openChat = async (page, offer, id) => {
  await page.evaluate(o => { if (document.querySelector('.overlay.show')) closeModal(); openChat(o); }, offer);
  if (id) await page.waitForSelector(blockOf(id), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
};
const fits = (page, id) => page.evaluate(id => {
  const block = document.querySelector(`.overlay.show .modal [data-voice-text-v123="${id}"]`), bubble = block?.closest('.bubble'), list = document.getElementById('chatMessages');
  if (!block || !bubble) return { missing: true };
  const wide = [block, ...block.querySelectorAll('*')].filter(e => e instanceof HTMLElement && e.offsetParent !== null && e.getBoundingClientRect().width > 0 && (e.getBoundingClientRect().right > Math.min(innerWidth, bubble.getBoundingClientRect().right) + 1 || e.getBoundingClientRect().left < bubble.getBoundingClientRect().left - 1)).map(e => e.tagName + ':' + (e.innerText || '').slice(0, 30));
  const low = [...block.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.innerText);
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, list: list.scrollWidth <= list.clientWidth + 1, wide, low, after: block.previousElementSibling?.dataset.voiceMessageV55 === id };
}, id);
const fitOk = f => !f.missing && f.page && f.list && !f.wide.length && !f.low.length && f.after;

/* ---------- Серверная функция на стенде: её собственный код + база стенда ---------- */
const CORE = pathToFileURL(path.join(S.ROOT, 'supabase/functions/gimi-voice-text-v123/voice-text-core.mjs')).href;
const FN = '**/functions/v1/gimi-voice-text-v123', RPC = '**/rest/v1/rpc/gimi_voice_text_v123';
const WEBM = n => { const b = new Uint8Array(n); b.set([0x1a, 0x45, 0xdf, 0xa3]); return b; };
const fake = { fn: [], rpc: [], calls: 0, logs: [], works: [], gate: null, answer: () => ({ text: 'Здравствуйте! Заберу заказ завтра после шести.', language: 'ru' }) };
const adapter = { title: 'Подставной распознаватель', external: true, where: 'проверочный стенд, запись никуда не уходит', formats: ['audio/webm'], maxBytes: 5000000, maxDurationMs: 120000,
  transcribe: async () => { fake.calls += 1; if (fake.gate) await fake.gate; return fake.answer(); } };
const WITH_FAKE = { env: { GIMI_STT_PROVIDER: 'fake', GIMI_STT_API_KEY: 'stand-key' }, adapters: { fake: adapter } }, NO_SECRETS = { env: {}, adapters: undefined };
const mount = async (st, mode) => {
  await st.ctx.route(FN, async route => {
    const request = route.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let body = {}; try { body = JSON.parse(request.postData() || '{}'); } catch {}
    fake.fn.push(body);
    const core = await import(CORE);
    const result = await core.handle({ action: String(body.action || ''), kind: String(body.kind || ''), messageId: String(body.message_id || ''), userId: st.who ? st.who.id : '' },
      { env: mode.env, adapters: mode.adapters, rpc: async (action, data) => worker(action, data), download: async () => WEBM(48000), fetcher: () => { throw Error('сеть на стенде запрещена'); }, log: entry => fake.logs.push(entry) });
    if (result.work) fake.works.push(result.work.catch(() => 'error'));
    await route.fulfill({ status: result.status, contentType: 'application/json', headers: cors, body: JSON.stringify(result.body) }).catch(() => {});
  });
  await st.ctx.route(RPC, async route => { try { fake.rpc.push(JSON.parse(route.request().postData() || '{}')); } catch {} await route.fallback(); });
};
const clear = () => { fake.fn.length = 0; fake.rpc.length = 0; fake.calls = 0; fake.logs.length = 0; fake.gate = null; fake.answer = () => ({ text: 'Здравствуйте! Заберу заказ завтра после шести.', language: 'ru' }); };
const settle = async () => { await Promise.all(fake.works.splice(0)); };
const waitText = (page, id, pattern, ms = 12000) => page.waitForFunction(([sel, src]) => new RegExp(src).test(document.querySelector(sel)?.innerText || ''), [blockOf(id), pattern], { timeout: ms }).catch(() => {});

/* ====================== 1. Сервис не подключён ====================== */
async function unavailable(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  console.log(`\n=== 1. РАСШИФРОВКА НЕ ПОДКЛЮЧЕНА · ${tag.toUpperCase()} ===`);
  const buyer = S.addUser('vb' + n), seller = S.addUser('vs' + n);
  const { offer } = makeOffer(buyer, seller, `Заказ с голосовыми ${n}`), v = voice(offer, seller), plainId = S.runAs(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(buyer.id)}, 'Обычное текстовое сообщение') returning id`).trim();
  settings(DEFAULTS); calm(); clear();
  const st = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer, context });
  await st.ctx.route(RPC, async route => { try { fake.rpc.push(JSON.parse(route.request().postData() || '{}')); } catch {} await route.fallback(); });
  await st.ctx.route(FN, async route => { if (route.request().method() !== 'OPTIONS') { try { fake.fn.push(JSON.parse(route.request().postData() || '{}')); } catch {} } await route.fallback(); });
  const p = await st.open();
  await openChat(p, offer, v.id);
  let text = await blockText(p, blockOf(v.id));
  check(`${tag}: под проигрывателем голосового есть кнопка «Показать текст», у текстового сообщения её нет`, text === 'Показать текст' && await p.locator(`${cellOf(v.id)} button:not([data-voice-act-v124])`).count() === 1 && await p.locator(`${M} #chatMessages [data-voice-text-v123]`).count() === 1 && await p.locator(`${M} [data-voice-message-v55="${plainId}"] + [data-voice-text-v123]`).count() === 0, text || await modalText(p));
  check(`${tag}: до нажатия страница ничего не запрашивает о тексте`, fake.rpc.length === 0 && fake.fn.length === 0, [fake.rpc, fake.fn]);
  check(`${tag}: кнопка помещается по ширине, стоит сразу после проигрывателя и не ниже 44 px`, fitOk(await fits(p, v.id)), await fits(p, v.id));
  await shot(p, `${pre}-v01-button`, blockOf(v.id));
  await press(p, `${blockOf(v.id)} [data-voice-text-act=show]`, 400);
  await waitText(p, v.id, 'недоступна');
  text = await blockText(p, blockOf(v.id));
  check(`${tag}: по нажатию — «Расшифровка пока недоступна» с объяснением, что запись никуда не отправлялась`, /Расшифровка пока недоступна/.test(text) && /ещё не подключено/.test(text) && /никуда не отправлялась/.test(text) && /Скрыть/.test(text), text);
  check(`${tag}: страница передала серверу только вид переписки и идентификатор сообщения`, fake.rpc.length === 1 && JSON.stringify(fake.rpc[0]) === JSON.stringify({ p_action: 'get', p_data: { kind: 'offer', message_id: v.id } }) && fake.fn.length === 1 && JSON.stringify(fake.fn[0]) === '{"action":"info"}', [fake.rpc, fake.fn]);
  check(`${tag}: сообщение о недоступности помещается по ширине`, fitOk(await fits(p, v.id)), await fits(p, v.id));
  await shot(p, `${pre}-v02-unavailable`, blockOf(v.id));
  await press(p, `${blockOf(v.id)} [data-voice-text-act=hide]`, 300);
  check(`${tag}: «Скрыть» возвращает кнопку «Показать текст»`, await blockText(p, blockOf(v.id)) === 'Показать текст');
  await press(p, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(p, v.id, 'недоступна');
  check(`${tag}: повторное нажатие не опрашивает серверную функцию заново`, fake.fn.length === 1 && fake.rpc.length === 2 && /Расшифровка пока недоступна/.test(await blockText(p, blockOf(v.id))));
  /* Проигрыватель и соседние элементы управления остаются рабочими. */
  await p.evaluate(sel => { const cell = document.querySelector(sel), box = document.createElement('div'); box.dataset.voiceToolsV124 = ''; box.textContent = '1,5×'; cell.append(box); }, cellOf(v.id));
  await p.evaluate(sel => document.querySelector(sel).click(), `${cellOf(v.id)} button`); await p.waitForTimeout(1500);   /* вставка выше сдвинула список — нажимаем без указателя */
  /* На стенде вместо звука отдаётся картинка, поэтому прежний код после загрузки показывает либо проигрыватель, либо своё «Не удалось воспроизвести». */
  const cellNow = await p.evaluate(sel => { const cell = document.querySelector(sel); return { audio: cell.querySelectorAll('audio').length, text: cell.innerText, mine: cell.querySelectorAll('[data-voice-text-v123]').length }; }, cellOf(v.id));
  check(`${tag}: проигрыватель работает как прежде: по нажатию запись запрашивается, блок текста остался отдельно после него`, (cellNow.audio === 1 || /Не удалось воспроизвести/.test(cellNow.text)) && cellNow.mine === 0 && (await fits(p, v.id)).after === true && /Расшифровка пока недоступна/.test(await blockText(p, blockOf(v.id))), cellNow);
  await p.evaluate(([o]) => reloadChatAfterSendV94('offer', o), [offer]); await p.waitForTimeout(2500);
  check(`${tag}: после обновления переписки блок не задвоился`, await p.locator(`${M} #chatMessages [data-voice-text-v123="${v.id}"]`).count() === 1);
  check(`${tag}: на сервере не появилось ни записи о распознавании, ни расхода`, textRow(v.id) === null && requestsToday() === 0);
  check(`${tag}: ошибок страницы и необработанных запросов нет`, pageErrs(st).length === 0 && st.unhandled.length === 0, [pageErrs(st).slice(0, 2), st.unhandled.slice(0, 3)]);
  await st.ctx.close();
}

/* ====================== 2. Полный путь с подставным сервисом ====================== */
async function withProvider(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  console.log(`\n=== 2. ПОДСТАВНОЙ СЕРВИС: СОГЛАСИЕ → ГОТОВИТСЯ → ТЕКСТ · ${tag.toUpperCase()} ===`);
  const buyer = S.addUser('pb' + n), seller = S.addUser('ps' + n);
  const { offer } = makeOffer(buyer, seller, `Заказ с расшифровкой ${n}`), v = voice(offer, seller), v2 = voice(offer, buyer);
  settings({ ...DEFAULTS, enabled: true }); admin('delete from gimi_v123_voice_private.usage'); calm(); clear();
  const U = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer, context }); await mount(U, WITH_FAKE);
  const u = await U.open();
  await openChat(u, offer, v.id);
  await press(u, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(u, v.id, 'Отправить на распознавание');
  let text = await blockText(u, blockOf(v.id));
  check(`${tag}: перед отправкой записи названы сервис и место обработки, спрошено согласие`, /будет отправлена в сервис распознавания речи «Подставной распознаватель»/.test(text) && /проверочный стенд/.test(text) && /виден участникам этой переписки/.test(text) && /Отправить на распознавание/.test(text) && /Не отправлять/.test(text), text);
  check(`${tag}: до согласия запись никуда не отправлена`, textRow(v.id) === null && fake.calls === 0 && fake.fn.every(b => b.action === 'info'), fake.fn);
  check(`${tag}: блок согласия помещается по ширине`, fitOk(await fits(u, v.id)), await fits(u, v.id));
  await shot(u, `${pre}-v03-consent`, blockOf(v.id));
  await press(u, `${blockOf(v.id)} [data-voice-text-act=hide]`, 300);
  check(`${tag}: «Не отправлять» — запись не отправлена, кнопка вернулась`, await blockText(u, blockOf(v.id)) === 'Показать текст' && textRow(v.id) === null && fake.calls === 0);
  await press(u, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(u, v.id, 'Отправить на распознавание');
  let release; fake.gate = new Promise(resolve => { release = resolve; });
  await u.evaluate(sel => { const b = document.querySelector(sel); b.click(); b.click(); }, `${blockOf(v.id)} [data-voice-text-act=agree]`);
  await waitText(u, v.id, 'готовится');
  text = await blockText(u, blockOf(v.id));
  check(`${tag}: после согласия — «Текст готовится…»; двойное нажатие запустило одну обработку`, /Текст готовится/.test(text) && textRow(v.id)?.status === 'pending' && fake.calls === 1 && fake.fn.filter(b => b.action === 'start').length === 1 && requestsToday() === 1, [text, fake.fn, fake.calls]);
  check(`${tag}: страница передала функции только действие, вид переписки и идентификатор сообщения`, JSON.stringify(fake.fn.find(b => b.action === 'start')) === JSON.stringify({ action: 'start', kind: 'offer', message_id: v.id }));
  await shot(u, `${pre}-v04-pending`, blockOf(v.id));
  release(); await settle(); await waitText(u, v.id, 'Распознано автоматически');
  text = await blockText(u, blockOf(v.id));
  check(`${tag}: готовый текст показан с пометкой «Распознано автоматически» и названием сервиса`, /Здравствуйте! Заберу заказ завтра после шести\./.test(text) && /Распознано автоматически · Подставной распознаватель/.test(text) && /Возможны неточности/.test(text) && /Скрыть текст/.test(text), text);
  check(`${tag}: текст помещается по ширине`, fitOk(await fits(u, v.id)), await fits(u, v.id));
  await shot(u, `${pre}-v05-ready`, blockOf(v.id));
  const fnBefore = fake.fn.length;
  await press(u, `${blockOf(v.id)} [data-voice-text-act=hide]`, 300);
  await press(u, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(u, v.id, 'Распознано автоматически');
  check(`${tag}: «Скрыть текст» и повторный показ — без нового распознавания и расхода`, /Заберу заказ/.test(await blockText(u, blockOf(v.id))) && fake.fn.length === fnBefore && fake.calls === 1 && requestsToday() === 1);
  /* Обновление переписки (пришло новое сообщение): раскрытый текст остаётся. */
  S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Хорошо, жду вас.') returning id`);
  await u.evaluate(([o]) => reloadChatAfterSendV94('offer', o), [offer]);
  await u.waitForFunction(() => /Хорошо, жду вас/.test(document.getElementById('chatMessages')?.innerText || ''), null, { timeout: 12000 }).catch(() => {});
  await u.waitForSelector(blockOf(v.id), { timeout: 8000 }).catch(() => {}); await u.waitForTimeout(400);
  check(`${tag}: после прихода нового сообщения раскрытый текст на месте, блок один`, /Заберу заказ/.test(await blockText(u, blockOf(v.id))) && await u.locator(blockOf(v.id)).count() === 1, await blockText(u, blockOf(v.id)));
  /* Длинный текст без пробелов, неудача и повтор. */
  fake.answer = () => { throw Object.assign(new Error('сбой'), { code: 'provider_down' }); };
  await press(u, `${blockOf(v2.id)} [data-voice-text-act=show]`, 400); await settle(); await waitText(u, v2.id, 'Не удалось');
  text = await blockText(u, blockOf(v2.id));
  check(`${tag}: согласие повторно не спрашивается; при сбое сервиса — «Не удалось получить текст» и «Повторить»`, /Не удалось получить текст/.test(text) && /Повторить/.test(text) && textRow(v2.id)?.status === 'failed' && !/Отправить на распознавание/.test(text), text);
  await shot(u, `${pre}-v06-failed`, blockOf(v2.id));
  fake.answer = () => ({ text: 'Длинныйтекстбезпробеловдляпроверкипереноса'.repeat(6) + ' и обычные слова в конце расшифровки.' });
  await press(u, `${blockOf(v2.id)} [data-voice-text-act=retry]`, 400); await settle(); await waitText(u, v2.id, 'Распознано автоматически');
  check(`${tag}: «Повторить» получает текст; длинное слово переносится и не растягивает переписку`, /обычные слова в конце/.test(await blockText(u, blockOf(v2.id))) && textRow(v2.id).attempts === 2 && fitOk(await fits(u, v2.id)), await fits(u, v2.id));
  await shot(u, `${pre}-v07-long`, blockOf(v2.id));

  /* Второй участник: готовый текст без согласия и без нового распознавания. */
  const O = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: seller, context }); await mount(O, WITH_FAKE);
  const o = await O.open(); const fnMark = fake.fn.length, callsMark = fake.calls, spent = requestsToday();
  await openChat(o, offer, v.id);
  await press(o, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(o, v.id, 'Распознано автоматически');
  check(`${tag}: второй участник видит готовый текст сразу — без отправки записи и без расхода`, /Заберу заказ/.test(await blockText(o, blockOf(v.id))) && fake.fn.length === fnMark && fake.calls === callsMark && requestsToday() === spent, await blockText(o, blockOf(v.id)));
  check(`${tag}: ошибок страницы и необработанных запросов нет`, [U, O].every(st => pageErrs(st).length === 0 && st.unhandled.length === 0), [U, O].flatMap(st => [...pageErrs(st), ...st.unhandled]).slice(0, 3));
  check(`${tag}: в журнале функции — только коды исхода`, fake.logs.length > 0 && fake.logs.every(e => JSON.stringify(Object.keys(e)) === '["fn","event","outcome"]') && !/Заберу|stand-key|offer\//.test(JSON.stringify(fake.logs)), fake.logs);
  for (const st of [U, O]) await st.ctx.close();
}

/* ====================== 3. Роли, ограничения, сеть, смена аккаунта ====================== */
async function edges(browser) {
  console.log('\n=== 3. РОЛИ, ОГРАНИЧЕНИЯ, СЕТЬ, СМЕНА АККАУНТА ===');
  const n = Date.now() % 100000, [buyer, owner, anna, stranger] = ['eb', 'eo', 'ea', 'ex'].map(k => S.addUser(k + n));
  const { wish, offer } = makeOffer(buyer, owner, `Заказ для ролей ${n}`);
  const v = voice(offer, buyer), vm = voice(offer, buyer, { mime: 'audio/mp4' }), vd = voice(offer, owner), vn = voice(offer, owner), vp = voice(offer, owner);
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner.id)}, ${q('Магазин ' + n)}, ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
  call(owner, 'hochu_social_v27', 'team_invite', { shop_id: shop, user_id: anna.id, role: 'manager' }); call(anna, 'hochu_social_v27', 'team_accept', { shop_id: shop, accept: true });
  S.rpc(buyer, 'gimi_select_offer_v58', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS });
  const deal = admin(`select id from public.deals where request_id = ${q(wish)}`);
  call(owner, 'gimi_deal_team_v120', 'assign', { deal_id: deal, employee_id: anna.id, tasks: ['chat'], expected: 0 });
  settings({ ...DEFAULTS, enabled: true }); admin('delete from gimi_v123_voice_private.usage'); calm(); clear();

  console.log('  — функция развёрнута, но секретов нет');
  const Z = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }); await mount(Z, NO_SECRETS);
  const z = await Z.open(); await openChat(z, offer, v.id);
  await press(z, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(z, v.id, 'недоступна');
  check('функция без секретов отвечает «не настроено», страница показывает «Расшифровка пока недоступна»', /Расшифровка пока недоступна/.test(await blockText(z, blockOf(v.id))) && textRow(v.id) === null && fake.calls === 0 && JSON.stringify(fake.fn) === '[{"action":"info"}]', [await blockText(z, blockOf(v.id)), fake.fn]);
  await Z.ctx.close(); clear();

  console.log('  — участник: формат, бюджет, сеть, удаление');
  const U = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }); await mount(U, WITH_FAKE);
  const u = await U.open(); await openChat(u, offer, v.id);
  await press(u, `${blockOf(vm.id)} [data-voice-text-act=show]`, 400); await waitText(u, vm.id, 'Отправить на распознавание');
  await press(u, `${blockOf(vm.id)} [data-voice-text-act=agree]`, 400); await waitText(u, vm.id, 'формат');
  check('запись в формате, который сервис не принимает: понятное сообщение, обработки нет', /Этот формат записи пока не распознаётся/.test(await blockText(u, blockOf(vm.id))) && textRow(vm.id) === null && fake.calls === 0, await blockText(u, blockOf(vm.id)));
  settings({ daily_seconds_cap: 0 });
  await press(u, `${blockOf(v.id)} [data-voice-text-act=show]`, 400); await waitText(u, v.id, 'лимит');
  check('общий суточный лимит исчерпан: сообщение об этом, запись не отправлена', /На сегодня общий лимит расшифровок исчерпан/.test(await blockText(u, blockOf(v.id))) && textRow(v.id) === null && fake.calls === 0, await blockText(u, blockOf(v.id)));
  settings({ daily_seconds_cap: 3600 });
  let used = false; const drop = async route => { if (used) return route.fallback(); used = true; await route.abort('internetdisconnected'); };
  await press(u, `${blockOf(v.id)} [data-voice-text-act=hide]`, 300);
  await u.route(RPC, drop);
  await press(u, `${blockOf(v.id)} [data-voice-text-act=show]`, 900);
  let text = await blockText(u, blockOf(v.id));
  check('обрыв связи: «Нет связи с сервером» и «Повторить»', /Нет связи с сервером/.test(text) && /Повторить/.test(text), text);
  await u.unroute(RPC, drop);
  await press(u, `${blockOf(v.id)} [data-voice-text-act=retry]`, 400); await settle(); await waitText(u, v.id, 'Распознано автоматически');
  check('«Повторить» после обрыва получает текст', /Заберу заказ/.test(await blockText(u, blockOf(v.id))) && textRow(v.id)?.status === 'ready');
  admin(`delete from public.messages where id = ${q(vd.id)}`);
  await press(u, `${blockOf(vd.id)} [data-voice-text-act=show]`, 1200);
  check('сообщение удалено, пока переписка открыта: «Запись недоступна», ничего не отправлено', /Запись недоступна/.test(await blockText(u, blockOf(vd.id))) && textRow(vd.id) === null, await blockText(u, blockOf(vd.id)));

  console.log('  — смена аккаунта во время подготовки текста');
  let release; fake.gate = new Promise(resolve => { release = resolve; });
  await press(u, `${blockOf(vp.id)} [data-voice-text-act=show]`, 400); await waitText(u, vp.id, 'готовится');
  const pendingSeen = /готовится/.test(await blockText(u, blockOf(vp.id)));
  await u.evaluate(() => signOut()); await u.waitForTimeout(700);
  await u.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), owner.email); await u.waitForTimeout(2500);
  fake.answer = () => ({ text: 'Текст, заказанный прежним пользователем.' }); release(); await settle(); await u.waitForTimeout(3600);
  check('после смены аккаунта состояние прежнего пользователя не показывается новому', pendingSeen && await u.evaluate(() => user?.id) === owner.id && !/заказанный прежним|готовится/.test(await u.evaluate(() => document.body.innerText)) && await u.evaluate(id => gimiVoiceTextV123.state('offer', id), vp.id) === 'idle' && pageErrs(U).length === 0, pageErrs(U).slice(0, 2));
  await openChat(u, offer, vn.id);
  await press(u, `${blockOf(vn.id)} [data-voice-text-act=show]`, 400); await waitText(u, vn.id, 'Отправить на распознавание');
  check('согласие хранится отдельно для аккаунта: у продавца на том же устройстве оно спрашивается заново', /Отправить на распознавание/.test(await blockText(u, blockOf(vn.id))) && textRow(vn.id) === null, await blockText(u, blockOf(vn.id)));
  await press(u, `${blockOf(vp.id)} [data-voice-text-act=show]`, 400); await waitText(u, vp.id, 'Распознано автоматически');
  check('готовый текст продавец как участник видит по своему нажатию', /заказанный прежним/.test(await blockText(u, blockOf(vp.id))));

  console.log('  — сотрудник магазина, посторонний, гость');
  const E = await S.openBrowser(browser, { origin: ORIGIN, startAs: anna }); await mount(E, WITH_FAKE);
  const e = await E.open();
  await e.evaluate(id => gimiTeamV120.openDeal(id), deal); await e.waitForSelector(`${M} [data-team-deal-v120]`, { timeout: 12000 }).catch(() => {}); await e.waitForTimeout(800);
  const chatButton = e.locator(`${M} [data-team-deal-v120] button`, { hasText: /Переписка|Диалог|покупател/i }).first();
  if (await chatButton.count()) { await chatButton.click(); await e.waitForTimeout(2500); }
  text = await modalText(e);
  check('сотрудник магазина в своём диалоге видит только пометку о голосовом — без проигрывателя и без «Показать текст»', /Голосовое сообщение/.test(text) && await e.locator(`${M} [data-voice-text-v123]`).count() === 0 && await e.locator(`${M} [data-voice-message-v55]`).count() === 0, text.slice(0, 500));
  const direct = async (page, id) => page.evaluate(async id => { const a = await db.rpc('gimi_voice_text_v123', { p_action: 'get', p_data: { kind: 'offer', message_id: id } }); const b = await db.functions.invoke('gimi-voice-text-v123', { body: { action: 'start', kind: 'offer', message_id: id } }); return [a.error ? 'error:' + a.error.message : JSON.stringify(a.data), b.error ? 'http:' + (b.error.context?.status || 0) : JSON.stringify(b.data)]; }, id);
  const spent = requestsToday(), callsMark = fake.calls;
  const fromEmployee = await direct(e, v.id);
  check('прямые вызовы сотрудника: текст не выдаётся, обработка не запускается', /Запись недоступна/.test(fromEmployee[0]) && fromEmployee[1] === 'http:403', fromEmployee);
  const X = await S.openBrowser(browser, { origin: ORIGIN, startAs: stranger }); await mount(X, WITH_FAKE);
  const x = await X.open(), fromStranger = await direct(x, v.id), strangerNew = await direct(x, vn.id);
  check('прямые вызовы постороннего: готовый текст не выдаётся, новая обработка не запускается', /Запись недоступна/.test(fromStranger[0]) && fromStranger[1] === 'http:403' && /Запись недоступна/.test(strangerNew[0]) && strangerNew[1] === 'http:403' && textRow(vn.id) === null && fake.calls === callsMark && requestsToday() === spent, [fromStranger, strangerNew]);
  const G = await S.openBrowser(browser, { origin: ORIGIN }); await mount(G, WITH_FAKE);
  const g = await G.open(), fromGuest = await direct(g, v.id);
  check('гость: текст и обработка недоступны', /^error:/.test(fromGuest[0]) && fromGuest[1] === 'http:401' && fake.calls === callsMark, fromGuest);
  check('ошибок страницы нет', [U, E, X, G].every(st => pageErrs(st).length === 0), [U, E, X, G].flatMap(pageErrs).slice(0, 3));
  for (const st of [U, E, X, G]) await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }].filter(m => !process.env.MODE || process.env.MODE.split(',').includes(m.pre));
    if (ONLY.includes('1')) for (const mode of modes) await unavailable(browser, mode);
    if (ONLY.includes('2')) for (const mode of modes) await withProvider(browser, mode);
    if (ONLY.includes('3')) await edges(browser);
  } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  try { settings(DEFAULTS); admin('delete from gimi_v123_voice_private.usage'); calm(); } catch {}
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
