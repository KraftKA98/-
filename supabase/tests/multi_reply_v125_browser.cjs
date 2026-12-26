// ГИММИ v125 в браузере: «Ответить на несколько» в переписке по предложению, в личном чате и в диалоге сделки у сотрудника магазина.
// Кнопками, на изолированном стенде (stand.cjs). Ширины: MODE=m (390), s (320×568), l (430), d (компьютер 1440). Браузер — только Chromium.
// Запуск из рабочей копии: STAND_DB=gimi_v125 node supabase/tests/multi_reply_v125_browser.cjs [папка для скриншотов]   (MODE=m,s,l,d  ONLY=1,2,3)
//   1 — полный путь покупателя и продавца + личный чат; 2 — сотрудник магазина; 3 — сайт без серверной функции (до миграции / после отката).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8500), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal';
const flat = text => String(text || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ').trim();
const modalText = async page => flat(await page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText || ''));
const blockText = async (page, sel) => flat(await page.evaluate(s => { const el = document.querySelector(s); return el && !el.hidden && el.offsetParent !== null ? el.innerText : ''; }, sel));
const toastText = page => page.evaluate(() => { const t = document.getElementById('toast'); return t && t.style.display !== 'none' ? t.innerText : ''; });
const shot = async (page, name) => { if (!SHOTS) return; await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
const press = async (page, selector, wait = 500) => {
  /* п. 490: действия с сообщением раскрывает «⋯» в самом сообщении */
  const inside = /^(.*\.bubble\[[^\]]+\]) (?:\[data-multi-choose|\.message-actions)/.exec(selector);
  if (inside) { const b = page.locator(inside[1]).first(); if (!(await b.evaluate(x => x.classList.contains('is-open-v164')))) { await b.scrollIntoViewIfNeeded().catch(() => {}); await b.locator('[data-action="msg-menu"]').click({ timeout: 8000 }); } }
  const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const call = (who, name, action, data = {}) => { try { return S.rpc(who, name, { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const sayAs = (who, kind, ctx, body, extra = {}) => { const r = call(who, 'hochu_comfort_v54', 'send', { kind, context_id: ctx, body, token: crypto.randomUUID(), ...extra }); if (!r?.id) throw Error('посев сообщения: ' + JSON.stringify(r)); return r.id; };
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const seedOffer = (who, wish) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, ${q(TERMS)}) returning id`).trim();
const makeDeal = (buyer, seller, title) => { const wish = seedWish(buyer, title), offer = seedOffer(seller, wish); S.rpc(buyer, 'gimi_select_offer_v58', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS }); const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана'); return { wish, offer, deal, title }; };
const license = who => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(who.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const makeShop = (who, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(who.id)}, ${q(name)}, ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await S.settle(page, 1800, 500); };
const offerMsgs = id => count('public.messages', `offer_id = ${q(id)}`);
const dmMsgs = id => count('public.hochu_direct_messages_v237', `chat_id = ${q(id)}`);
const lastMulti = ctx => one(`select coalesce((select message_id::text from gimi_v125_private.multi where context_id = ${q(ctx)} order by created_at desc limit 1), '')`);
const draftOf = (page, uid) => page.evaluate(id => localStorage.getItem('gimi_multi_v125:' + id) || '', uid);

/* Сеть: «запрос не дошёл» и «сервер выполнил, но ответ потерялся». */
const RPC = '**/rest/v1/rpc/gimi_multi_reply_v125';
const argsOf = route => { try { return JSON.parse(route.request().postData() || '{}'); } catch { return {}; } };
const dropOnce = async (page, action) => { let used = false; const handler = async route => { if (used || argsOf(route).p_action !== action) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
const loseAnswerOnce = async (page, st, action) => { let used = false; const handler = async route => { const args = argsOf(route); if (used || args.p_action !== action) return route.fallback(); used = true; try { S.rpc(st.who, 'gimi_multi_reply_v125', args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };

/* Окна переписки открываем теми же вызовами, что и кнопки сайта. */
const waitReady = async page => { await page.waitForFunction(() => !!document.querySelector('.overlay.show .modal [data-multi-start-v125]'), null, { timeout: 9000 }).catch(() => {}); await S.settle(page, 500); };
const openOffer = async (page, id) => { await page.waitForFunction(x => typeof offers !== 'undefined' && offers.some(o => o.id === x), id, { timeout: 20000 }).catch(() => {}); await page.evaluate(x => { if (document.querySelector('.overlay.show')) closeModal(); openChat(x); }, id); await page.waitForSelector(`${M} #chatMessages .bubble`, { timeout: 15000 }).catch(() => {}); await waitReady(page); };
const openDirect = async (page, id) => { await page.evaluate(x => { if (document.querySelector('.overlay.show')) closeModal(); openDirectChatV237(x); }, id); await page.waitForSelector(`${M} #directMessagesV237 .bubble`, { timeout: 15000 }).catch(() => {}); await waitReady(page); };
const whereText = (page, text) => page.evaluate(t => [...document.querySelectorAll('.overlay.show .modal *')].filter(n => [...n.childNodes].some(c => c.nodeType === 3 && c.nodeValue.includes(t))).map(n => n.tagName + '.' + String(n.className).replace(/\s+/g, '.') + (n.closest('.bubble') ? ' в сообщении ' + (n.closest('.bubble').dataset.chatMessageV37 || '') : '')), text);
const multiText = async page => flat(await page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .multi-v125')].map(n => n.innerText).join(' ')));
const refreshChat = async page => { await press(page, `${M} .chat-refresh-compact-v36`, 1500); };
const startByMenu = async page => { await press(page, `${M} .chat-menu-v37 > summary`, 250); await press(page, `${M} [data-multi-start-v125]`, 500); };
const pickBox = id => `${M} [data-multi-pick-v125="${id}"]`;
const pick = async (page, id, force = false) => { const el = page.locator(pickBox(id)); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000, force }); await page.waitForTimeout(150); };
const picked = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal [data-multi-pick-v125]')].filter(b => b.checked).map(b => b.dataset.multiPickV125));
const BAR = `${M} [data-multi-bar-v125]`, EDIT = `${M} [data-multi-edit-v125]`, SEND = `${EDIT} [data-multi-send-v125]`, ERR = `${EDIT} [data-multi-error-v125]`, RESUME = `${M} [data-multi-resume-v125]`;
const area = id => `${EDIT} textarea[data-multi-answer-v125="${id}"]`;
const editor = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .modal [data-multi-edit-v125] li[data-multi-item-v125]')].map(li => ({ id: li.dataset.multiItemV125, quote: li.querySelector('blockquote')?.innerText ?? null, gone: li.querySelector('.multi-gone-v125')?.innerText ?? null, answer: li.querySelector('textarea').value, len: li.querySelector('[data-multi-len-v125]').innerText, err: (e => e && !e.hidden ? e.innerText : '')(li.querySelector('.field-error-v54')), label: li.querySelector('textarea').getAttribute('aria-label'), invalid: li.querySelector('textarea').getAttribute('aria-invalid') })));
const structure = (page, id) => page.evaluate(x => { const b = [...document.querySelectorAll('.overlay.show .modal .bubble')].find(n => n.dataset.chatMessageV37 === x || n.dataset.teamMessage === x), block = b?.querySelector(':scope > .multi-v125'); if (!block) return null; return { head: block.querySelector('.multi-head-v125').innerText, label: block.getAttribute('aria-label'), other: b.classList.contains('other'), items: [...block.querySelectorAll('li')].map(li => ({ q: li.querySelector('blockquote') ? [...li.querySelector('blockquote').childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('') : null, gone: li.querySelector('.multi-gone-v125')?.innerText ?? null, a: [...li.querySelector('.multi-answer-v125').childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('') })) }; }, id);
const stepOf = page => page.evaluate(() => ({ step: window.gimiMultiReplyV125?.active() ?? null, cls: document.getElementById('modal').classList.contains('multi-on-v125'), attr: document.getElementById('modal').dataset.multiStepV125 || null, composer: (f => !!f && f.offsetParent !== null)(document.querySelector('.overlay.show .modal form.chat-composer')), list: (l => !!l && l.offsetParent !== null)(document.querySelector('.overlay.show .modal #chatMessages, .overlay.show .modal #directMessagesV237, .overlay.show .modal [data-team-chat-list]')) }));
const fits = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show .modal');
  const wide = [...document.querySelectorAll('.overlay.show .modal [data-multi-ui-v125], .overlay.show .modal [data-multi-ui-v125] *, .overlay.show .modal .multi-v125, .overlay.show .modal .multi-v125 *, .overlay.show .modal .bubble')]
    .filter(e => e.offsetParent !== null && !['OPTION', 'BR'].includes(e.tagName) && !e.classList.contains('multi-sr-v125') && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline')))
    .map(e => e.tagName + '.' + String(e.className).slice(0, 40) + ':' + (e.innerText || '').slice(0, 30));
  const small = [...document.querySelectorAll('.overlay.show .modal [data-multi-ui-v125] button, .overlay.show .modal label.multi-pick-v125')].filter(e => e.offsetParent !== null && e.getBoundingClientRect().height < 43.5).map(e => (e.innerText || e.tagName).slice(0, 30) + ':' + Math.round(e.getBoundingClientRect().height));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide: wide.slice(0, 6), small: small.slice(0, 6) };
});
const fitOk = f => f.page && f.modal && !f.wide.length && !f.small.length;
const LONG = 'Длинноесловобезпробелов'.repeat(12), XSS = '<img src=x onerror="window.__xss125=1"> & "кавычки" <b>жирный</b>';

/* ====================== 1. Покупатель и продавец, личный чат ====================== */
async function flow(browser, mode) {
  const tag = mode.tag, t = Date.now().toString(36) + mode.pre;
  console.log(`\n— 1. Полный путь · ${tag}`);
  const buyer = S.addUser('buyer' + t), seller = S.addUser('seller' + t), friend = S.addUser('friend' + t);
  const wish = seedWish(buyer, 'Ноутбук ' + t), offer = seedOffer(seller, wish);
  calm();
  const sq = []; for (let i = 1; i <= 12; i += 1) sq.push(sayAs(seller, 'offer', offer, i === 2 ? 'Вопрос 2: ' + LONG : `Вопрос ${i}: уточните, пожалуйста, пункт номер ${i}`));
  const bq = [sayAs(buyer, 'offer', offer, 'Моё сообщение покупателя'), sayAs(buyer, 'offer', offer, 'Ещё одно моё сообщение')];
  const lookalike = sayAs(seller, 'offer', offer, 'Ответ на 2 сообщения:\n1) это обычный текст\n2) без связей');
  const dm = S.rpc(buyer, 'hochu_direct_chat_open_v237', { p_other: friend.id });
  const fq = ['Привет! Когда созвонимся?', 'Ты получил посылку?', 'Что с оплатой?'].map(x => sayAs(friend, 'direct', dm, x));
  sayAs(buyer, 'direct', dm, 'Моё личное сообщение');
  calm();
  const opts = { origin: ORIGIN, desktop: !!mode.desktop, context: mode.context || {} };
  const st = await S.openBrowser(browser, { ...opts, startAs: buyer }), p = await st.open();
  const st2 = await S.openBrowser(browser, { ...opts, startAs: seller }), p2 = await st2.open();

  // ── Вход в режим ──
  await openOffer(p, offer);
  check(`${tag}: в меню переписки есть «Ответить на несколько»`, await p.locator(`${M} .chat-menu-v37 [data-multi-start-v125]`).count() === 1 && /Ответить на несколько/.test(await p.locator(`${M} .chat-menu-v37 [data-multi-start-v125]`).textContent().catch(() => '')));
  const choose = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .bubble[data-chat-message-v37]')].map(b => [b.dataset.chatMessageV37, b.classList.contains('other'), !!b.querySelector('[data-multi-choose-v125]')]));
  check(`${tag}: «Выбрать» есть только у входящих сообщений`, choose.length === 15 && choose.every(([, other, has]) => other === has), choose.filter(([, o, h]) => o !== h).length);
  check(`${tag}: похожий по виду обычный текст остаётся обычным сообщением`, await structure(p, lookalike) === null && /это обычный текст/.test(await modalText(p)));
  await startByMenu(p);
  let s = await stepOf(p);
  check(`${tag}: режим выбора открыт: панель вместо поля сообщения`, s.step === 'select' && s.cls && s.attr === 'select' && !s.composer && s.list && /Выбрано 0 из 10/.test(await blockText(p, BAR)), [s, await blockText(p, BAR)]);
  const boxes = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .bubble[data-chat-message-v37]')].map(b => [b.classList.contains('other'), !!b.querySelector('[data-multi-pick-v125]'), b.querySelector('[data-multi-pick-v125]')?.getAttribute('aria-label') || '', getComputedStyle(b.querySelector('.message-actions-v54') || b).display]));
  check(`${tag}: отметить можно только входящие, у отметки есть название для экранного чтеца`, boxes.every(([other, has, label]) => other === has && (!has || /^Выбрать сообщение: «/.test(label))), boxes.slice(0, 3));
  check(`${tag}: «Ответить» и «Закрепить» в режиме выбора скрыты`, boxes.every(b => b[3] === 'none'));
  await press(p, `${BAR} [data-multi-next-v125]`);
  check(`${tag}: без выбранных сообщений — подсказка, а не пустая форма`, /Отметь хотя бы одно входящее сообщение/.test(await blockText(p, `${BAR} [data-multi-note-v125]`)) && (await stepOf(p)).step === 'select');

  // ── Выбор, снятие, предел ──
  await pick(p, sq[0]); await pick(p, sq[1]); await pick(p, sq[2]);
  check(`${tag}: выбраны три сообщения, счётчик обновился`, (await picked(p)).length === 3 && /Выбрано 3 из 10/.test(await blockText(p, BAR)) && !(await p.locator(`${BAR} [data-multi-note-v125]`).isVisible()));
  await pick(p, sq[1]);
  check(`${tag}: отметка снимается`, JSON.stringify(await picked(p)) === JSON.stringify([sq[0], sq[2]]) && /Выбрано 2 из 10/.test(await blockText(p, BAR)));
  await pick(p, sq[1]);
  for (const id of sq.slice(3, 10)) await pick(p, id);
  check(`${tag}: десять выбранных — предел назван в счётчике`, (await picked(p)).length === 10 && /Выбрано 10 из 10 — это предел/.test(await blockText(p, BAR)));
  await pick(p, sq[10], true);   /* отметка помечена как недоступная — нажимаем, как нажал бы человек */
  const full = await p.evaluate(id => { const b = document.querySelector(`.overlay.show .modal [data-multi-pick-v125="${id}"]`); return [b.checked, b.getAttribute('aria-disabled')]; }, sq[10]);
  check(`${tag}: одиннадцатое не отмечается, причина объяснена`, full[0] === false && full[1] === 'true' && (await picked(p)).length === 10 && /не больше 10 сообщений/.test(await blockText(p, `${BAR} [data-multi-note-v125]`)), [full, await blockText(p, BAR)]);
  let f = await fits(p);
  check(`${tag}: режим выбора помещается по ширине, кнопки не мельче 44 px`, fitOk(f), f);
  await shot(p, `${mode.pre}-1-select`);
  for (const id of sq.slice(3, 10)) await pick(p, id);
  check(`${tag}: после снятия отметок предел снят`, (await picked(p)).length === 3 && await p.evaluate(id => document.querySelector(`.overlay.show .modal [data-multi-pick-v125="${id}"]`).getAttribute('aria-disabled'), sq[10]) === null && !(await p.locator(`${BAR} [data-multi-note-v125]`).isVisible()));

  // ── Клавиатура и «назад» ──
  await p.locator(pickBox(sq[4])).focus(); await p.keyboard.press('Space'); await S.settle(p, 1500, 100);
  check(`${tag}: клавиатура — пробел отмечает сообщение`, (await picked(p)).includes(sq[4]));
  await p.keyboard.press('Space'); await S.settle(p, 1500, 100);
  check(`${tag}: клавиатура — повторный пробел снимает отметку`, !(await picked(p)).includes(sq[4]));
  await p.keyboard.press('Escape'); await S.settle(p, 1500, 100);
  s = await stepOf(p);
  check(`${tag}: Escape выходит из режима выбора, переписка остаётся открытой`, s.step === null && !s.cls && s.composer && s.list && await p.locator(`${M} [data-multi-pick-v125]`).count() === 0, s);
  check(`${tag}: выбранное не потеряно: над полем напоминание с «Продолжить»`, /Не отправлен ответ на 3 сообщения/.test(await blockText(p, RESUME)) && await p.locator(`${RESUME} [data-multi-continue-v125]`).count() === 1);
  await press(p, `${RESUME} [data-multi-continue-v125]`);
  s = await stepOf(p);
  let ed = await editor(p);
  check(`${tag}: «Продолжить» открывает ответы под цитатами`, s.step === 'edit' && !s.composer && !s.list && ed.length === 3 && ed[0].quote.startsWith('Вопрос 1: уточните') && ed[1].quote.startsWith('Вопрос 2: Длинное') && ed[2].quote.startsWith('Вопрос 3:'), [s, ed]);
  check(`${tag}: длинная цитата сокращена, поля подписаны для экранного чтеца`, ed[1].quote.length <= 181 && ed[1].quote.endsWith('…') && /^Ответ на сообщение 1 из 3: «Вопрос 1/.test(ed[0].label) && ed.every(x => x.len === '0 из 600'), ed.map(x => [x.quote.length, x.label, x.len]));
  check(`${tag}: ограничения объяснены до отправки`, /До 10 сообщений\. Каждый ответ — до 600 символов, все вместе — до 1800: получится одно сообщение\. Только текст/.test(await blockText(p, EDIT)) && /Всего 0 из 1800 символов/.test(await blockText(p, `${EDIT} [data-multi-total-v125]`)));
  await press(p, `${M} .modalhead .back-arrow-v50`);
  s = await stepOf(p);
  check(`${tag}: стрелка «назад» из ответов возвращает к выбору, отметки на месте`, s.step === 'select' && s.list && (await picked(p)).length === 3, [s, await picked(p)]);
  await press(p, `${M} .modalhead .back-arrow-v50`);
  s = await stepOf(p);
  check(`${tag}: стрелка «назад» из выбора закрывает режим, но не переписку`, s.step === null && s.composer && await p.locator(`${M} #chatMessages`).count() === 1, s);
  await press(p, `${RESUME} [data-multi-continue-v125]`);

  // ── Ответы, длина, пустые ──
  await p.fill(area(sq[0]), 'Первый ответ');
  await press(p, SEND, 400);
  ed = await editor(p);
  check(`${tag}: пустой ответ не отправляется: поле отмечено, причина названа`, offerMsgs(offer) === 15 && ed[1].err === 'Напиши ответ или убери это сообщение.' && ed[1].invalid === 'true' && ed[0].err === '' && /Проверь отмеченные ответы/.test(await blockText(p, ERR)) && (await stepOf(p)).step === 'edit', ed);
  await p.fill(area(sq[1]), 'я'.repeat(612));
  await S.settle(p, 1500, 100); ed = await editor(p);
  check(`${tag}: длинный ответ: счётчик и объяснение до отправки`, ed[1].len === '612 из 600' && /длиннее на 12 символов\. Предел — 600/.test(ed[1].err) && ed[1].invalid === 'true', ed[1]);
  await p.fill(area(sq[0]), 'а'.repeat(600)); await p.fill(area(sq[1]), 'б'.repeat(600)); await p.fill(area(sq[2]), 'в'.repeat(600)); await S.settle(p, 1500, 100);
  check(`${tag}: ровно 1800 символов — в пределах`, /^Всего 1800 из 1800 символов$/.test(await blockText(p, `${EDIT} [data-multi-total-v125]`)));
  await press(p, `${EDIT} [data-multi-back-v125]`); await pick(p, sq[3]); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(sq[3]), 'г'.repeat(25)); await S.settle(p, 1500, 100);
  check(`${tag}: «Выбрать ещё» добавляет сообщение, набранные ответы сохранены`, (ed = await editor(p)).length === 4 && ed[0].answer.length === 600 && ed[3].id === sq[3]);
  check(`${tag}: общий объём больше предела объяснён до отправки`, /Всего 1825 из 1800 символов — длиннее на 25/.test(await blockText(p, `${EDIT} [data-multi-total-v125]`)));
  await press(p, SEND, 400);
  check(`${tag}: при превышении общего объёма ничего не уходит`, offerMsgs(offer) === 15 && /длиннее на 25 символов: они уходят одним сообщением до 1800/.test(await blockText(p, ERR)));
  await press(p, `${EDIT} [data-multi-remove-v125="${sq[3]}"]`);
  check(`${tag}: «Убрать» убирает сообщение вместе с ответом`, (ed = await editor(p)).length === 3 && !ed.some(x => x.id === sq[3]) && /Ответ на 3 сообщения/.test(await blockText(p, `${EDIT} .multi-title-v125`)));
  await p.fill(area(sq[0]), 'Да, беру чёрный.\nВторая строка ответа'); await p.fill(area(sq[1]), LONG + ' ' + XSS); await p.fill(area(sq[2]), '  Самовывоз завтра  ');
  await S.settle(p, 500);
  f = await fits(p);
  check(`${tag}: форма ответов помещается по ширине, длинные слова переносятся`, fitOk(f), f);
  await shot(p, `${mode.pre}-2-edit`);
  check(`${tag}: ответы сохранены на устройстве под аккаунтом и перепиской`, (d => /Да, беру чёрный/.test(d) && d.includes('offer:' + offer))(await draftOf(p, buyer.id)) && await draftOf(p, seller.id) === '');

  // ── Сетевая ошибка: запрос не дошёл ──
  let undo = await dropOnce(p, 'send');
  await press(p, SEND, 1200); await undo();
  ed = await editor(p);
  check(`${tag}: сетевая ошибка — понятное сообщение, ответы на месте`, /Нет связи с сервером\. Ответы сохранены\. Нажми «Повторить отправку» — второе сообщение не появится/.test(await blockText(p, ERR)) && ed.length === 3 && ed[0].answer.startsWith('Да, беру чёрный') && ed[2].answer === '  Самовывоз завтра  ' && (await p.locator(SEND).innerText()) === 'Повторить отправку' && offerMsgs(offer) === 15, [await blockText(p, ERR), ed.map(x => x.answer.slice(0, 20))]);
  // ── Потерянный ответ сервера и повтор ──
  undo = await loseAnswerOnce(p, st, 'send');
  await press(p, SEND, 1200); await undo();
  check(`${tag}: ответ сервера потерян — сообщение уже создано, форма просит повторить`, offerMsgs(offer) === 16 && /Нет связи с сервером/.test(await blockText(p, ERR)) && (await editor(p)).length === 3);
  await press(p, SEND, 2200);
  s = await stepOf(p);
  const first = lastMulti(offer);
  check(`${tag}: повтор после потерянного ответа не создал второе сообщение`, offerMsgs(offer) === 16 && count('gimi_v125_private.multi', `context_id = ${q(offer)}`) === 1 && s.step === null && s.composer, [offerMsgs(offer), s]);
  check(`${tag}: после отправки черновик стёрт, напоминания нет`, await draftOf(p, buyer.id) === '' && await p.locator(RESUME).count() === 0 && /отправлен одним сообщением/.test(await toastText(p)));
  await p.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-v125'), first, { timeout: 9000 }).catch(() => {});
  let view = await structure(p, first);
  check(`${tag}: отправитель видит цитату и ответ под ней`, view?.items.length === 3 && view.head === 'Ответ на 3 сообщения' && view.items[0].q.startsWith('Вопрос 1: уточните') && view.items[0].a === 'Да, беру чёрный.\nВторая строка ответа' && view.items[2].a === 'Самовывоз завтра' && view.other === false, view);
  check(`${tag}: текст ответа выведен как текст, разметка не исполняется`, view.items[1].a === LONG + ' ' + XSS && await p.evaluate(() => window.__xss125 === undefined && !document.querySelector('.overlay.show .modal .multi-v125 img, .overlay.show .modal .multi-v125 b')));
  f = await fits(p);
  check(`${tag}: структурированный ответ помещается по ширине`, fitOk(f), f);
  await shot(p, `${mode.pre}-3-sent`);
  check(`${tag}: текст сообщения в базе — понятный список без служебной разметки`, one(`select body from public.messages where id = ${q(first)}`).startsWith('Ответ на 3 сообщения:\n1) Да, беру чёрный.\nВторая строка ответа\n2) Длинное'));
  check(`${tag}: продавцу пришло одно уведомление обычного вида`, count('public.notifications', `recipient_id = ${q(seller.id)} and offer_id = ${q(offer)} and title = 'Новое сообщение'`) === 3 && one(`select string_agg(distinct body, '|') from public.notifications where recipient_id = ${q(seller.id)} and offer_id = ${q(offer)}`) .startsWith('Покупатель написал тебе по желанию «'));

  // ── Получатель ──
  await openOffer(p2, offer);
  await p2.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-v125'), first, { timeout: 9000 }).catch(() => {});
  view = await structure(p2, first);
  check(`${tag}: получатель видит соответствие «сообщение → ответ»`, view?.items.length === 3 && view.other === true && view.label === 'Ответ на 3 сообщения' && view.items[1].q.startsWith('Вопрос 2: Длинное') && view.items[2].q.startsWith('Вопрос 3:') && view.items[2].a === 'Самовывоз завтра', view);
  check(`${tag}: у получателя разметка тоже не исполняется, ширина в порядке`, await p2.evaluate(() => window.__xss125 === undefined && !document.querySelector('.overlay.show .modal .multi-v125 img')) && fitOk(await fits(p2)), await fits(p2));
  await shot(p2, `${mode.pre}-4-recipient`);
  const sellerChoose = await p2.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .bubble[data-chat-message-v37]')].filter(b => !!b.querySelector('[data-multi-choose-v125]')).length);
  check(`${tag}: продавцу входящие — сообщения покупателя (включая структурированный ответ)`, sellerChoose === 3, sellerChoose);

  // ── Двойное нажатие ──
  await press(p, `${M} .bubble[data-chat-message-v37="${sq[4]}"] [data-multi-choose-v125]`);
  check(`${tag}: «Выбрать» у сообщения открывает режим с уже отмеченным сообщением`, (await stepOf(p)).step === 'select' && JSON.stringify(await picked(p)) === JSON.stringify([sq[4]]));
  await pick(p, sq[5]); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(sq[4]), 'Ответ пять'); await p.fill(area(sq[5]), 'Ответ шесть');
  await p.locator(SEND).dblclick({ timeout: 8000 }).catch(() => {}); await S.settle(p, 2200, 500);
  check(`${tag}: двойное нажатие «Отправить» создаёт одно сообщение`, offerMsgs(offer) === 17 && count('gimi_v125_private.multi', `context_id = ${q(offer)}`) === 2 && (await stepOf(p)).step === null);
  await p.locator(`${M} .chat-composer [name=body]`).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});

  // ── Клавиатура: Ctrl+Enter отправляет ──
  await startByMenu(p); await pick(p, sq[6]); await press(p, `${BAR} [data-multi-next-v125]`);
  check(`${tag}: при переходе к ответам фокус в первом пустом поле`, await p.evaluate(id => document.activeElement?.dataset?.multiAnswerV125 === id, sq[6]));
  await p.keyboard.type('Ответ с клавиатуры'); await p.keyboard.press('Control+Enter'); await S.settle(p, 2200, 500);
  check(`${tag}: Ctrl+Enter в поле ответа отправляет`, offerMsgs(offer) === 18 && (await stepOf(p)).step === null && one(`select body from public.messages where id = ${q(lastMulti(offer))}`) === 'Ответ на 1 сообщение:\n1) Ответ с клавиатуры');

  // ── Обычная отправка и одиночный ответ ──
  await p.fill(`${M} .chat-composer [name=body]`, 'Обычное сообщение после режима'); await press(p, `${M} .chat-composer > .btn`, 2200);
  check(`${tag}: обычное сообщение отправляется как раньше`, offerMsgs(offer) === 19 && one(`select body from public.messages where offer_id = ${q(offer)} order by created_at desc, id desc limit 1`) === 'Обычное сообщение после режима');
  await press(p, `${M} .bubble[data-chat-message-v37="${sq[7]}"] .message-actions-v54 .mini-link`);
  const replyDraft = await blockText(p, `${M} [data-reply-draft-v54]`);
  await p.fill(`${M} .chat-composer [name=body]`, 'Одиночный ответ'); await press(p, `${M} .chat-composer > .btn`, 2500);
  const single = one(`select id from public.messages where offer_id = ${q(offer)} order by created_at desc, id desc limit 1`);
  check(`${tag}: одиночный ответ работает как раньше`, /Ответ собеседнику/.test(replyDraft) && offerMsgs(offer) === 20 && count('hochu_comfort_private.replies', `message_id = ${q(single)} and reply_id = ${q(sq[7])}`) === 1 && count('gimi_v125_private.multi', `message_id = ${q(single)}`) === 0, replyDraft);

  // ── Перезагрузка страницы с черновиком ──
  await startByMenu(p); await pick(p, sq[8]); await pick(p, sq[9]); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(sq[8]), 'Черновик до перезагрузки'); await S.settle(p, 600);
  await reload(p); await openOffer(p, offer);
  check(`${tag}: после перезагрузки страницы режим закрыт, напоминание о неотправленном ответе есть`, (await stepOf(p)).step === null && /Не отправлен ответ на 2 сообщения/.test(await blockText(p, RESUME)), [await stepOf(p), await blockText(p, RESUME), (await draftOf(p, buyer.id)).slice(0, 200), await p.evaluate(() => user?.id || null)]);
  await press(p, `${RESUME} [data-multi-continue-v125]`);
  ed = await editor(p);
  check(`${tag}: черновик восстановлен: цитаты и набранный ответ на месте`, ed.length === 2 && ed[0].answer === 'Черновик до перезагрузки' && ed[0].quote.startsWith('Вопрос 9:') && ed[1].answer === '' && ed[1].quote.startsWith('Вопрос 10:'), ed);

  // ── Удаление исходного сообщения, пока ответ пишется ──
  admin(`delete from public.messages where id = ${q(sq[9])}`);
  await p.fill(area(sq[9]), 'Ответ на удалённое'); await press(p, SEND, 2500);
  ed = await editor(p);
  check(`${tag}: выбранное сообщение удалено — отправка остановлена, сообщение отмечено`, offerMsgs(offer) === 19 && /Часть выбранных сообщений удалена или недоступна/.test(await blockText(p, ERR)) && ed.length === 2 && ed[1].quote === null && /удалено или недоступно/.test(ed[1].gone || '') && ed[0].answer === 'Черновик до перезагрузки', [await blockText(p, ERR), ed]);
  check(`${tag}: текст удалённого сообщения убран и из формы, и из черновика`, !/Вопрос 10:/.test(await blockText(p, EDIT)) && !/Вопрос 10:/.test(await draftOf(p, buyer.id)));
  await press(p, `${EDIT} [data-multi-remove-v125="${sq[9]}"]`);
  await press(p, SEND, 2200);
  const afterDelete = lastMulti(offer);
  check(`${tag}: после «Убрать» ответ на оставшееся сообщение уходит`, offerMsgs(offer) === 20 && (await stepOf(p)).step === null && one(`select body from public.messages where id = ${q(afterDelete)}`) === 'Ответ на 1 сообщение:\n1) Черновик до перезагрузки');

  // ── Удаление исходного сообщения после цитирования ──
  /* Ждём тишины дольше 5 с — отложенная сверка цитат уже прошла. Дальше обновить их может только кнопка «Обновить» (164.3.93). */
  await S.settle(p, 9000, 5500);
  admin(`delete from public.messages where id = ${q(sq[1])}`);
  await refreshChat(p);
  await p.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-gone-v125'), first, { timeout: 9000 }).catch(() => {});
  check(`${tag}: у отправителя цитата удалённого сообщения тоже исчезла`, (v => v?.items[1].q === null && v.items[1].gone === 'Исходное сообщение удалено')(await structure(p, first)) && !/Вопрос 2: Длинное/.test(await multiText(p)), await whereText(p, 'Вопрос 2: Длинное'));
  await refreshChat(p2);
  await p2.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-gone-v125'), first, { timeout: 9000 }).catch(() => {});
  view = await structure(p2, first);
  check(`${tag}: исходное сообщение удалено — вместо цитаты пометка, ответы остались`, view?.items.length === 3 && view.items[1].q === null && view.items[1].gone === 'Исходное сообщение удалено' && view.items[1].a.startsWith(LONG) && view.items[0].q.startsWith('Вопрос 1:') && view.items[2].q.startsWith('Вопрос 3:'), view);
  check(`${tag}: в ответах текст удалённого сообщения не показан`, !/Вопрос 2: Длинное/.test(await multiText(p2)), await whereText(p2, 'Вопрос 2: Длинное'));
  /* Уже открытая переписка сама не убирает удалённое сообщение до повторного открытия — так чат работал и раньше; после открытия заново текста нет нигде. */
  await reload(p2); await openOffer(p2, offer);
  await p2.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-gone-v125'), first, { timeout: 9000 }).catch(() => {});
  check(`${tag}: после открытия переписки заново текста удалённого сообщения нет нигде, пометка на месте`, !/Вопрос 2: Длинное/.test(await modalText(p2)) && (v => v?.items[1].q === null && v.items[1].gone === 'Исходное сообщение удалено')(await structure(p2, first)), await whereText(p2, 'Вопрос 2: Длинное'));
  await shot(p, `${mode.pre}-5-deleted-source`);

  // ── Личный чат ──
  await openDirect(p, dm);
  const dmChoose = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .bubble[data-chat-message-v37]')].map(b => [b.classList.contains('other'), !!b.querySelector('[data-multi-choose-v125]')]));
  check(`${tag}: личный чат: действие есть, «Выбрать» только у входящих`, await p.locator(`${M} .chat-menu-v37 [data-multi-start-v125]`).count() === 1 && dmChoose.length === 4 && dmChoose.every(([o, h]) => o === h));
  await startByMenu(p); await pick(p, fq[2]); await pick(p, fq[0]); await press(p, `${BAR} [data-multi-next-v125]`);
  ed = await editor(p);
  check(`${tag}: личный чат: ответы идут в порядке переписки, а не нажатий`, ed.length === 2 && ed[0].id === fq[0] && ed[1].id === fq[2] && ed[0].quote === 'Привет! Когда созвонимся?', ed);
  check(`${tag}: личный чат: в форме сказано, что вложения и голосовые — отдельным сообщением`, /Только текст; файл или голосовое отправь обычным сообщением/.test(await blockText(p, EDIT)));
  await p.fill(area(fq[0]), 'Завтра в 12'); await p.fill(area(fq[2]), 'Оплатил вчера');
  await press(p, SEND, 2500);
  const dmMulti = lastMulti(dm);
  check(`${tag}: личный чат: одно сообщение, режим закрыт`, dmMsgs(dm) === 5 && (await stepOf(p)).step === null && !!dmMulti);
  await p.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-v125'), dmMulti, { timeout: 9000 }).catch(() => {});
  check(`${tag}: личный чат: отправитель видит пары`, (v => v?.items.length === 2 && v.items[1].q === 'Что с оплатой?' && v.items[1].a === 'Оплатил вчера')(await structure(p, dmMulti)), await structure(p, dmMulti));
  const st3 = await S.openBrowser(browser, { ...opts, startAs: friend }), p3 = await st3.open();
  await p3.evaluate(() => { navigate('inbox'); switchInboxV237('direct'); }); await S.settle(p3, 2000, 500);
  const preview = flat(await p3.evaluate(() => [...document.querySelectorAll('.dm-inbox-preview')].map(n => n.innerText).join(' | ')));
  check(`${tag}: список диалогов показывает осмысленный краткий текст`, /Ответ на 2 сообщения: ?\/? ?1\) Завтра в 12/.test(preview) && !/[{}<>\[\]]|multi|"id"/.test(preview), preview);
  await openDirect(p3, dm);
  await p3.waitForFunction(id => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === id)?.querySelector('.multi-v125'), dmMulti, { timeout: 9000 }).catch(() => {});
  check(`${tag}: личный чат: собеседник видит цитаты своих сообщений и ответы`, (v => v?.items.length === 2 && v.other === true && v.items[0].q === 'Привет! Когда созвонимся?' && v.items[0].a === 'Завтра в 12')(await structure(p3, dmMulti)) && fitOk(await fits(p3)), [await structure(p3, dmMulti), await fits(p3)]);
  check(`${tag}: личный чат: ошибок страницы у собеседника нет`, pageErrs(st3).length === 0, pageErrs(st3).slice(0, 2));
  await st3.ctx.close();

  // ── «Отмена» и удаление напоминания ──
  await openOffer(p, offer);
  await startByMenu(p); await pick(p, sq[10]); await press(p, `${BAR} [data-multi-next-v125]`); await p.fill(area(sq[10]), 'Этот ответ отменят'); await S.settle(p, 500);
  await press(p, `${EDIT} [data-multi-cancel-v125]`);
  check(`${tag}: «Отмена» закрывает режим и стирает черновик`, (await stepOf(p)).step === null && await draftOf(p, buyer.id) === '' && await p.locator(RESUME).count() === 0 && offerMsgs(offer) === 19);

  // ── Смена аккаунта ──
  await startByMenu(p); await pick(p, sq[10]); await pick(p, sq[11]); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(sq[10]), 'Черновик покупателя, который не должен попасть продавцу'); await S.settle(p, 600);
  check(`${tag}: перед выходом черновик покупателя лежит на устройстве`, /Черновик покупателя/.test(await draftOf(p, buyer.id)));
  await p.evaluate(() => signOut()); await S.settle(p, 1500, 500);
  check(`${tag}: выход из аккаунта закрывает режим и стирает черновики`, await p.evaluate(() => window.gimiMultiReplyV125.active() === null && !document.querySelector('[data-multi-edit-v125], [data-multi-bar-v125]')) && await draftOf(p, buyer.id) === '' && await p.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('gimi_multi_v125:'))) && !/Черновик покупателя/.test(await p.evaluate(() => document.body.innerText)));
  await p.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), seller.email); await S.settle(p, 3200, 500);
  await openOffer(p, offer);
  check(`${tag}: другой аккаунт на том же устройстве не видит чужой черновик и режим`, await p.evaluate(() => user?.id) === seller.id && (await stepOf(p)).step === null && await p.locator(RESUME).count() === 0 && !/Черновик покупателя/.test(await modalText(p)));
  await press(p, `${M} .bubble[data-chat-message-v37="${bq[0]}"] [data-multi-choose-v125]`); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(bq[0]), 'Ответ продавца'); await press(p, SEND, 2500);
  check(`${tag}: продавец отвечает на сообщения покупателя тем же способом`, offerMsgs(offer) === 20 && one(`select sender_id from public.messages where id = ${q(lastMulti(offer))}`) === seller.id);

  // ── Смена аккаунта во время отправки ──
  await press(p, `${M} .bubble[data-chat-message-v37="${bq[1]}"] [data-multi-choose-v125]`); await press(p, `${BAR} [data-multi-next-v125]`);
  await p.fill(area(bq[1]), 'Ответ, отправленный перед выходом');
  let release; const hold = new Promise(resolve => { release = resolve; });
  const slow = async route => { if (argsOf(route).p_action !== 'send') return route.fallback(); await hold; await route.fallback(); };
  await p.route(RPC, slow);
  await p.locator(SEND).click(); await S.settle(p, 1500, 100);
  await p.evaluate(() => signOut()); await S.settle(p, 800);
  await p.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), buyer.email); await S.settle(p, 2600, 500);
  release(); await S.settle(p, 1800, 500); await p.unroute(RPC, slow);
  check(`${tag}: смена аккаунта во время отправки: страница принадлежит новому аккаунту, ошибок нет`, await p.evaluate(() => user?.id) === buyer.id && await p.evaluate(() => window.gimiMultiReplyV125.active() === null) && !/Ответ, отправленный перед выходом/.test(await p.evaluate(() => document.body.innerText)) && pageErrs(st).length === 0, pageErrs(st).slice(0, 2));
  check(`${tag}: чужой черновик новому аккаунту не достался`, await p.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('gimi_multi_v125:'))));

  check(`${tag}: ошибок страницы нет (покупатель и продавец)`, pageErrs(st).length === 0 && pageErrs(st2).length === 0, [...pageErrs(st), ...pageErrs(st2)].slice(0, 3));
  const odd = [...st.errors, ...st2.errors].filter(e => !/gimi_multi_reply_v125 → 42501 Некоторые выбранные сообщения недоступны/.test(e));
  check(`${tag}: неожиданных отказов сервера нет`, odd.length === 0, odd.slice(0, 3));
  await st.ctx.close(); await st2.ctx.close();
}

/* ====================== 2. Сотрудник магазина ====================== */
async function staff(browser, mode) {
  const tag = mode.tag, t = Date.now().toString(36) + mode.pre;
  console.log(`\n— 2. Сотрудник магазина · ${tag}`);
  const buyer = S.addUser('sbuyer' + t), owner = S.addUser('sowner' + t), m1 = S.addUser('sm1' + t);
  license(owner); const shop = makeShop(owner, 'Магазин ' + t);
  call(owner, 'hochu_social_v27', 'team_invite', { shop_id: shop, user_id: m1.id, role: 'manager' }); call(m1, 'hochu_social_v27', 'team_accept', { shop_id: shop, accept: true });
  const D = makeDeal(buyer, owner, 'Монитор ' + t);
  calm();
  const cq = ['Когда можно забрать?', 'Есть ли кабель в комплекте?', 'Работаете в субботу?'].map(x => sayAs(buyer, 'offer', D.offer, x));
  sayAs(owner, 'offer', D.offer, 'Сообщение владельца магазина');
  const as = call(owner, 'gimi_deal_team_v120', 'assign', { deal_id: D.deal, employee_id: m1.id, tasks: ['chat'], expected: 0 });
  if (!as.assignment) throw Error('назначение не создано: ' + JSON.stringify(as));
  calm();
  const opts = { origin: ORIGIN, desktop: !!mode.desktop, context: mode.context || {} };
  const st = await S.openBrowser(browser, { ...opts, startAs: m1 }), p = await st.open();
  await p.evaluate(offer => window.gimiTeamNoticeV120(offer, null, true), D.offer);
  await p.waitForSelector(`${M} [data-team-chat-v120] .bubble`, { timeout: 15000 }).catch(() => {});
  await p.waitForFunction(() => !!document.querySelector('.overlay.show .modal [data-multi-start-v125]'), null, { timeout: 9000 }).catch(() => {});
  check(`${tag}: в диалоге сделки у сотрудника есть «Ответить на несколько»`, await p.locator(`${M} [data-team-chat-v120] [data-multi-start-v125]`).count() === 1);
  await press(p, `${M} [data-multi-start-v125]`);
  const boxes = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .bubble[data-team-message]')].map(b => [b.classList.contains('other'), !!b.querySelector('[data-multi-pick-v125]')]));
  check(`${tag}: сотрудник отмечает только сообщения покупателя`, (await stepOf(p)).step === 'select' && boxes.length === 4 && boxes.every(([o, h]) => o === h) && boxes.filter(b => b[1]).length === 3, boxes);
  await pick(p, cq[0]); await pick(p, cq[2]); await press(p, `${BAR} [data-multi-next-v125]`);
  let ed = await editor(p);
  check(`${tag}: сотрудник видит цитаты выбранных сообщений`, ed.length === 2 && ed[0].quote === 'Когда можно забрать?' && ed[1].quote === 'Работаете в субботу?', ed);
  await p.fill(area(cq[0]), 'С 10 до 19'); await p.fill(area(cq[2]), 'Да, до 16:00');
  let f = await fits(p);
  check(`${tag}: форма ответов сотрудника помещается по ширине`, fitOk(f), f);
  await shot(p, `${mode.pre}-6-staff-edit`);
  const undo = await loseAnswerOnce(p, st, 'send');
  await press(p, SEND, 1200); await undo();
  check(`${tag}: сотрудник: ответ сервера потерян — текст на месте`, offerMsgs(D.offer) === 5 && /Нет связи с сервером/.test(await blockText(p, ERR)) && (await editor(p))[0].answer === 'С 10 до 19');
  await press(p, SEND, 2200);
  const id = lastMulti(D.offer);
  check(`${tag}: сотрудник: повтор не создал дубль, автор сообщения — сотрудник`, offerMsgs(D.offer) === 5 && count('gimi_v125_private.multi', `context_id = ${q(D.offer)}`) === 1 && one(`select sender_id from public.messages where id = ${q(id)}`) === m1.id && (await stepOf(p)).step === null);
  await p.waitForFunction(x => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.teamMessage === x)?.querySelector('.multi-v125'), id, { timeout: 15000 }).catch(() => {});
  check(`${tag}: сотрудник видит свой ответ парами «сообщение → ответ»`, (v => v?.items.length === 2 && v.items[0].q === 'Когда можно забрать?' && v.items[1].a === 'Да, до 16:00')(await structure(p, id)) && fitOk(await fits(p)), [await structure(p, id), await fits(p)]);
  const st2 = await S.openBrowser(browser, { ...opts, startAs: buyer }), p2 = await st2.open();
  await openOffer(p2, D.offer);
  await p2.waitForFunction(x => !![...document.querySelectorAll('.overlay.show .modal .bubble')].find(b => b.dataset.chatMessageV37 === x)?.querySelector('.multi-v125'), id, { timeout: 9000 }).catch(() => {});
  check(`${tag}: покупатель видит ответ сотрудника парами и может отметить его как входящее`, (v => v?.items.length === 2 && v.other === true && v.items[1].q === 'Работаете в субботу?')(await structure(p2, id)) && await p2.locator(`${M} .bubble[data-chat-message-v37="${id}"] [data-multi-choose-v125]`).count() === 1, await structure(p2, id));
  /* Назначение снято, пока сотрудник пишет ответ. */
  await press(p, `${M} [data-multi-start-v125]`); await pick(p, cq[1]); await press(p, `${BAR} [data-multi-next-v125]`); await p.fill(area(cq[1]), 'Да, кабель есть');
  const un = call(owner, 'gimi_deal_team_v120', 'unassign', { deal_id: D.deal, expected: as.assignment.id });
  await S.settle(p, 500);   /* черновик записывается с небольшой задержкой после ввода */
  await p.locator(SEND).first().click({ timeout: 3000 }).catch(() => {}); await S.settle(p, 2200, 500);   /* форма могла уже закрыться — см. ниже */
  /* Диалог сотрудника сам закрывает форму, когда его опрос заметит снятое назначение: тогда ответ остаётся в черновике на устройстве. */
  const shown = /Переписка недоступна\. Ответы сохранены на этом устройстве/.test(await blockText(p, ERR)) && (await editor(p))[0]?.answer === 'Да, кабель есть';
  const closed = /Назначение снято|недоступн/.test(await blockText(p, `${M} [data-team-error-v120]`)) && await p.locator(EDIT).count() === 0;
  check(`${tag}: убранный сотрудник отправить не может, ответ не потерян`, un.changed === true && offerMsgs(D.offer) === 5 && (shown || closed) && /Да, кабель есть/.test(await draftOf(p, m1.id)), [un, shown, closed, await blockText(p, ERR)]);
  check(`${tag}: ошибок страницы нет (сотрудник и покупатель)`, pageErrs(st).length === 0 && pageErrs(st2).length === 0, [...pageErrs(st), ...pageErrs(st2)].slice(0, 3));
  await st.ctx.close(); await st2.ctx.close();
}

/* ====================== 3. Сайт без серверной функции ====================== */
async function fallback(browser, mode) {
  const tag = mode.tag, t = Date.now().toString(36) + 'f' + mode.pre;
  console.log(`\n— 3. Серверной функции нет (до миграции или после отката) · ${tag}`);
  const buyer = S.addUser('fbuyer' + t), seller = S.addUser('fseller' + t);
  const wish = seedWish(buyer, 'Планшет ' + t), offer = seedOffer(seller, wish);
  calm();
  const sq = ['Первый вопрос', 'Второй вопрос'].map(x => sayAs(seller, 'offer', offer, x));
  const r = call(buyer, 'gimi_multi_reply_v125', 'send', { kind: 'offer', context_id: offer, token: crypto.randomUUID(), items: [{ id: sq[0], answer: 'Раз' }, { id: sq[1], answer: 'Два' }] });
  if (!r?.id) throw Error('посев структурированного ответа: ' + JSON.stringify(r));
  const st = await S.openBrowser(browser, { origin: ORIGIN, desktop: !!mode.desktop, context: mode.context || {}, startAs: seller });
  await st.ctx.route(RPC, route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_multi_reply_v125(p_action, p_data) in the schema cache', details: null, hint: null }) }));
  let calls = 0; await st.ctx.route(RPC, route => { calls += 1; return route.fallback(); });
  const p = await st.open();
  await p.waitForFunction(x => typeof offers !== 'undefined' && offers.some(o => o.id === x), offer, { timeout: 20000 }).catch(() => {});
  await p.evaluate(x => openChat(x), offer); await p.waitForSelector(`${M} #chatMessages .bubble`, { timeout: 15000 }).catch(() => {}); await S.settle(p, 2000, 500);
  await p.evaluate(x => { closeModal(); openChat(x); }, offer); await p.waitForSelector(`${M} #chatMessages .bubble`, { timeout: 15000 }).catch(() => {}); await S.settle(p, 1500, 500);
  check(`${tag}: без функции действие не показывается`, await p.locator(`${M} [data-multi-start-v125], ${M} [data-multi-choose-v125]`).count() === 0);
  check(`${tag}: структурированный ответ читается обычным текстом`, /Ответ на 2 сообщения: \/ 1\) Раз \/ 2\) Два/.test(await modalText(p)) && await p.locator(`${M} .multi-v125`).count() === 0, await modalText(p));
  await p.fill(`${M} .chat-composer [name=body]`, 'Обычное сообщение без функции'); await press(p, `${M} .chat-composer > .btn`, 2200);
  check(`${tag}: обычная переписка работает`, offerMsgs(offer) === 4 && /Обычное сообщение без функции/.test(await modalText(p)));
  check(`${tag}: модуль обратился к отсутствующей функции один раз и больше не обращается, ошибок страницы нет`, calls === 1 && pageErrs(st).length === 0, [calls, pageErrs(st).slice(0, 2)]);
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 568 } } }, { tag: 'телефон 430', pre: 'l', context: { viewport: { width: 430, height: 932 } } }, { tag: 'компьютер', pre: 'd', desktop: true }]
      // По умолчанию телефон 390 (в CI); все размеры — MODE=all, выборочно — MODE=s,l
      .filter(m => process.env.MODE === 'all' || (process.env.MODE || 'm').split(',').includes(m.pre));
    for (const mode of modes) {
      for (const [key, run] of [['1', flow], ['2', staff], ['3', fallback]]) {
        if (!ONLY.includes(key)) continue;
        try { await run(browser, mode); } catch (e) { failed++; console.log(`FAIL  сценарий ${key} прерван (${mode.tag}) — ` + (e.stack || e.message).split('\n').slice(0, 16).join(' | ')); }
      }
    }
  } catch (e) { failed++; console.log('FAIL  прогон прерван — ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
