// ГИММИ v122-B в браузере: краткая сводка перед подтверждением — выбор продавца, изменение условий сделки, подтверждение условий.
// Кнопками, на изолированном стенде (stand.cjs): покупатель, продавцы, владелец магазина и назначенный сотрудник. До рабочего проекта запросы не доходят.
// Запуск: STAND_DB=gimi_v122b MODE=m|s|l|d node supabase/tests/summary_v122_browser.cjs [папка для скриншотов]   (ONLY=1,2,3 — выбрать разделы)
//   m — телефон 390, s — телефон 320×568, l — телефон 430, d — компьютер 1440.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8970), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const MODE = process.env.MODE || 'm', ONLY = (process.env.ONLY || '1,2,3').split(',');
const SIZE = { m: { tag: 'телефон 390', context: { deviceScaleFactor: 1 } }, s: { tag: 'телефон 320', context: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 } }, l: { tag: 'телефон 430', context: { viewport: { width: 430, height: 932 }, deviceScaleFactor: 1 } }, d: { tag: 'компьютер', desktop: true, context: {} } }[MODE];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + SIZE.tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const M = '.overlay.show .modal';
const one = sql => admin(sql);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const T = (lines, free = 'Новый, гарантия год') => 'Условия предложения:\n' + lines.join('\n') + (free ? '\n\n' + free : '');
const seedWish = (who, title, f = {}) => { calm(); const d = { title, description: 'Нужен новый, с гарантией и чеком', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...f }, c = Object.keys(d); return S.runAs(who, `insert into public.requests (buyer_id, ${c.join(', ')}) values (${q(who.id)}, ${c.map(k => q(d[k])).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, price, text) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, ${price}, ${q(text)}) returning id`).trim(); };
const dealsOf = wish => Number(one(`select count(*) from public.deals where request_id = ${q(wish)}`));
const dealId = wish => one(`select id from public.deals where request_id = ${q(wish)}`);
const dealRow = deal => JSON.parse(one(`select jsonb_build_object('price', offer_price::text, 'description', offer_description) from public.deals where id = ${q(deal)}`));
const flowRow = deal => JSON.parse(one(`select jsonb_build_object('stage', stage, 'buyer', buyer_agreed, 'seller', seller_agreed) from hochu_workspace_private.flow where deal_id = ${q(deal)}`));
const termsApi = (who, action, data) => S.rpc(who, 'gimi_deal_terms_v122', { p_action: action, p_data: data });
const selectApi = (who, offer) => { const t = S.rpc(who, 'gimi_selection_v122', { p_action: 'terms', p_data: { offer_id: offer } }); return S.rpc(who, 'gimi_selection_v122', { p_action: 'select', p_data: { offer_id: offer, expected: t.version } }); };
const makeDeal = (buyer, seller, title, price, text, f) => { const wish = seedWish(buyer, title, f), offer = seedOffer(seller, wish, price, text); const r = selectApi(buyer, offer); if (!r || !r.ok) throw Error('сделка не создана: ' + JSON.stringify(r)); return { wish, offer, deal: r.deal_id }; };
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
const open = async (browser, who) => { const st = await S.openBrowser(browser, { desktop: !!SIZE.desktop, origin: ORIGIN, startAs: who, context: SIZE.context }); const page = await st.ctx.newPage(); await page.goto(ORIGIN); await ready(page); await S.settle(page, 1500, 500); return { st, page }; };
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${MODE}-${name}.png`) }); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const txt = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/[  ]/g, ' ').replace(/\s*\n+\s*/g, ' / ').trim(), sel);
const row = (page, key, scope = M) => txt(page, `${scope} [data-sum-row-v122="${key}"]`);
const closeAll = page => page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); });
const openWish = async (page, id) => { await closeAll(page); await page.evaluate(id => showRequest(id), id); await S.settle(page, 2300, 500); };
const openDeal = async (page, id, sel = '#dealFlowPanel .deal-terms-v122 .summary-list-v122') => { await closeAll(page); await page.evaluate(async id => { await refreshAll(); await openDealFlow(id); const row = document.querySelector('#dealFlowPanel [data-deal-row="terms"]'); if (row) row.open = true; /* новый аудит, п. 460: условия — в строке «Условия» */ }, id); await page.waitForSelector(sel, { timeout: 12000 }).catch(() => {}); await S.settle(page, 900); };
const openSummary = async (page, wish, offer) => { await openWish(page, wish); await press(page, `${M} [data-action="room-open"][data-offer="${offer}"]`, 0); await press(page, `${M} [data-action="room-select"][data-offer="${offer}"]`, 300); /* с 161: предложения — строки, условия и «Выбрать продавца» — в листе */ await page.waitForSelector(M + ' section.summary-v122', { timeout: 8000 }); await page.waitForFunction(() => !/загружается|Сверяем/.test(document.querySelector('.overlay.show .modal section.summary-v122')?.textContent || 'загружается') || !!document.querySelector('.overlay.show .modal [data-summary-error-v122]:not([hidden])'), null, { timeout: 8000 }).catch(() => {}); await S.settle(page, 1500, 100); await page.evaluate(() => { const d = document.querySelector('.overlay.show .summary-all-v164'); if (d) d.open = true; }); /* 164.3.75: всё уточнено — условия свёрнуты */ };
const RPC = '**/rest/v1/rpc/';
const argsOf = route => { try { return JSON.parse(route.request().postData() || '{}'); } catch { return {}; } };
const dropOnce = async (page, fn, action) => { let used = false; const handler = async route => { if (used || argsOf(route).p_action !== action) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(RPC + fn + '*', handler); return () => page.unroute(RPC + fn + '*', handler); };
const loseAnswerOnce = async (page, st, fn, action) => { let used = false; const handler = async route => { const args = argsOf(route); if (used || args.p_action !== action) return route.fallback(); used = true; try { S.rpc(st.who, fn, args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(RPC + fn + '*', handler); return () => page.unroute(RPC + fn + '*', handler); };
const countCalls = async (page, fn, action) => { const box = { n: 0 }; const handler = async route => { if (argsOf(route).p_action === action) box.n++; return route.fallback(); }; await page.route(RPC + fn + '*', handler); box.stop = () => page.unroute(RPC + fn + '*', handler); return box; };
const P3 = T(['Единица цены: за штуку', 'Цена за единицу, ₽: 20000', 'Количество единиц: 3', 'Получение товара: Доставка', 'Оплата доставки: Фиксированная стоимость', 'Стоимость доставки, ₽: 500', 'Срок передачи: 2', 'Дополнительные услуги: настройка', 'Стоимость дополнительных услуг, ₽: 300']);

/* ====================== 1. Сводка перед выбором продавца ====================== */
async function selection(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('sub' + n), s1 = S.addUser('sus' + n), s2 = S.addUser('sut' + n), s3 = S.addUser('suu' + n);
  console.log(`\n=== 1. СВОДКА ПЕРЕД ВЫБОРОМ ПРОДАВЦА · ${SIZE.tag.toUpperCase()} ===`);
  const wA = seedWish(buyer, 'Мониторы для офиса ' + n, { quantity: 3 });
  const oA = seedOffer(s1, wA, 60000, P3), oLegacy = seedOffer(s2, wA, 61000, 'Три монитора, привезу сам'), oHour = null;
  const { st, page: p } = await open(browser, buyer);
  await openSummary(p, wA, oA);
  check('сводка открывается по кнопке «Выбрать продавца» в условиях предложения; всё уточнено — вопрос в одну строку', /60 800 ₽/.test(await txt(p, M + ' [data-summary-line-v164]')) && /Выбрать продавца\?/.test(await txt(p, M + ' .modalhead h2')));
  check('товар и продавец', /Мониторы для офиса/.test(await txt(p, M + ' #summaryTitleV122')) && (await txt(p, M + ' [data-summary-seller-v122]')) === 'Продавец: Тест sus' + n, await txt(p, M + ' [data-summary-seller-v122]'));
  check('количество и единица цены', /3 шт\. · цена за штуку/.test(await row(p, 'quantity')), await row(p, 'quantity'));
  check('базовая стоимость с расчётом', /60 000 ₽/.test(await row(p, 'base')) && /20 000 ₽ за штуку × 3 шт\. = 60 000 ₽/.test(await row(p, 'base')), await row(p, 'base'));
  check('известные доставка и доп. услуги — отдельными строками', /Доставка \/ 500 ₽/.test(await row(p, 'shipping')) && /настройка \/ 300 ₽/.test(await row(p, 'extras')), [await row(p, 'shipping'), await row(p, 'extras')]);
  check('итог = база + доставка + услуги, без повторного умножения', /Итого \/ 60 800 ₽/.test(await row(p, 'total')), await row(p, 'total'));
  check('срок и способ получения', /Срок передачи \/ 2$/.test(await row(p, 'term')) && /Доставка · доставка 500 ₽/.test(await row(p, 'handover')), [await row(p, 'term'), await row(p, 'handover')]);
  check('«Что подтверждается сейчас» и «Что будет дальше»', /Желание закроется для новых предложений/.test(await txt(p, M + ' [data-summary-now-v122]')) && /Оплата и получение этим шагом не подтверждаются/.test(await txt(p, M + ' [data-summary-now-v122]')) && /Обе стороны подтверждают согласованные условия/.test(await txt(p, M + ' [data-summary-next-v122]')));
  check('главная кнопка называет действие — «Выбрать продавца»; есть чат, назад — стрелка в шапке', (await txt(p, M + ' [data-select-confirm-v122]')) === 'Выбрать продавца' && await p.locator('.overlay.show .back-arrow-v50').isVisible() && await p.locator(M + ' .summary-actions-v122 button[data-on-click^="openChat("]').count() === 1);
  check('открытие сводки ничего не подтверждает: сделки нет', dealsOf(wA) === 0);
  check('сводка доступна чтецу: область подписана заголовком, строки — список терминов', await p.evaluate(() => { const s = document.querySelector('.overlay.show section.summary-v122'); return s.getAttribute('aria-labelledby') === 'summaryTitleV122' && !!document.getElementById('summaryTitleV122') && s.querySelectorAll('dl.summary-list-v122 dt').length >= 6 && s.querySelectorAll('dl.summary-list-v122 dd').length === s.querySelectorAll('dl.summary-list-v122 dt').length; }));
  check('кнопки достижимы с клавиатуры, у главной видимый фокус', await p.evaluate(() => { const b = document.querySelector('.overlay.show [data-select-confirm-v122]'); b.focus(); return document.activeElement === b && b.tabIndex >= 0 && b.offsetHeight >= 44; }));
  check('сводка без горизонтальной прокрутки', await noScroll(p)); await shot(p, '1-summary');
  await press(p, '.overlay.show .back-arrow-v50', 1500);
  check('стрелка «Назад» возвращает к списку предложений, выбор не сделан', await p.locator(`${M} [data-action="room-open"][data-offer="${oA}"]`).count() === 1 && dealsOf(wA) === 0);

  // старое предложение без единицы
  await openSummary(p, wA, oLegacy);
  // ГИММИ 158 (AUDIT-145): неизвестное не повторяется в строках — «—», итог «известная часть + доставка», один блок «Уточни в чате».
  check('старое предложение (количество 3): цена за всё количество, доставка «—», итог — известная часть + доставка', /3 шт\. · цена за всё количество/.test(await row(p, 'quantity')) && /—$/.test(await row(p, 'shipping')) && /\+ стоимость доставки/.test(await row(p, 'total')), [await row(p, 'quantity'), await row(p, 'total')]);
  check('неуточнённые расходы названы в одном блоке «Уточни в чате»', /Уточни в чате: .*стоимость доставки/.test(await txt(p, M + ' [data-summary-ask-v158]')) && await p.locator(M + ' .notice').count() === 1);
  await closeAll(p);
  const wOld = seedWish(buyer, 'Ремонт телефона ' + n, { category: 'Услуги', budget: 5000 }), oOld = seedOffer(s2, wOld, 3000, 'Сделаю за вечер');
  const oOpen = seedOffer(s1, wOld, 1200, T(['Единица цены: за час', 'Цена за единицу, ₽: 1200'], 'Работаю по часам'));
  await p.evaluate(() => refreshAll()); await S.settle(p, 1500, 500);
  await openSummary(p, wOld, oOld);
  check('старое предложение без единицы: в блоке «Уточни в чате» — за что названа цена и кнопка «Спросить продавца»', /—$/.test(await row(p, 'quantity')) && /за что названа цена/.test(await txt(p, M + ' [data-summary-ask-v158]')) && await p.locator(M + ' [data-summary-ask-v158] [data-action="offer-ask-v158"]').count() === 1, await row(p, 'quantity'));
  check('в «Что дальше» предложено перейти к уточнению', /Уточни недостающее в чате/.test(await txt(p, M + ' [data-summary-next-v122]')));
  await shot(p, '1-legacy');
  await openSummary(p, wOld, oOpen);
  check('ставка за час без часов: итог не определён и не выдаётся за фиксированную стоимость', /1 200 ₽ за час/.test(await row(p, 'base')) && /не определён/.test(await row(p, 'total')) && /количество часов/.test(await row(p, 'total')) && /количество часов/.test(await txt(p, M + ' [data-summary-ask-v158]')), [await row(p, 'base'), await row(p, 'total')]);
  await closeAll(p);

  // цена изменилась, пока сводка была открыта
  await openSummary(p, wA, oA);
  admin(`set session_replication_role = replica; update public.offers set price = 57000, description = replace(description, 'Цена за единицу, ₽: 20000', 'Цена за единицу, ₽: 19000') where id = ${q(oA)}`);   // другой участник изменил условия (на стенде — как ставка в торгах)
  await press(p, M + ' [data-select-confirm-v122]', 2500);
  const changed = await txt(p, M + ' [data-summary-changed-v122]');
  check('условия изменились, пока сводка была открыта: выбор не выполнен, показано «было → стало»', dealsOf(wA) === 0 && /Условия изменились, пока сводка была открыта/.test(changed) && /Ничего не подтверждено/.test(changed) && /Базовая стоимость \/? ?60 000 ₽ \/? ?57 000 ₽|60 000 ₽.*57 000 ₽/.test(changed), changed.slice(0, 500));
  check('«было» и «стало» различимы не только цветом: таблица с подписями столбцов', await p.evaluate(() => { const t = document.querySelector('.overlay.show [data-summary-diff-v122]'); return !!t && [...t.querySelectorAll('thead th')].map(x => x.textContent).join('|') === 'Условие|Было|Стало' && !!t.querySelector('del') && !!t.querySelector('ins') && t.closest('[role=alert]') !== null; }));
  check('сводка показывает уже новые условия, кнопка требует нового подтверждения', /57 000 ₽/.test(await row(p, 'base')) && /Итого \/ 57 800 ₽/.test(await row(p, 'total')) && (await txt(p, M + ' [data-select-confirm-v122]')) === 'Выбрать продавца на новых условиях', [await row(p, 'total'), await txt(p, M + ' [data-select-confirm-v122]')]);
  check('сводка с изменениями без горизонтальной прокрутки', await noScroll(p)); await shot(p, '1-changed');
  // двойное нажатие
  const calls = await countCalls(p, 'gimi_selection_v122', 'select');
  await p.evaluate(() => { const b = document.querySelector('.overlay.show [data-select-confirm-v122]'); b.click(); b.click(); b.click(); });
  await S.settle(p, 4500, 500); await calls.stop();
  check('тройное нажатие: один запрос, одна сделка на новых условиях', calls.n === 1 && dealsOf(wA) === 1 && dealRow(dealId(wA)).price === '57000.00', [calls.n, dealsOf(wA)]);
  check('после выбора показано подтверждение и открыта карточка желания', /Продавец выбран/.test(await txt(p, '#toast')) || await p.locator(M).count() === 1, await txt(p, '#toast'));

  // сбой связи при сверке, потерянный ответ при выборе
  const wB = seedWish(buyer, 'Клавиатуры ' + n, { quantity: 2 }), oB = seedOffer(s1, wB, 8000, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 4000', 'Количество единиц: 2', 'Получение товара: Самовывоз']));
  await p.evaluate(() => refreshAll()); await S.settle(p, 1500, 500);
  let stop = await dropOnce(p, 'gimi_selection_v122', 'terms');
  await openSummary(p, wB, oB); await S.settle(p, 800);
  check('сбой связи при сверке условий: понятное сообщение, кнопка предлагает повторить', /Не удалось сверить условия с сервером/.test(await txt(p, M + ' [data-summary-error-v122]')) && (await txt(p, M + ' [data-select-confirm-v122]')) === 'Повторить сверку условий' && dealsOf(wB) === 0, await txt(p, M + ' [data-summary-error-v122]'));
  await stop();
  await press(p, M + ' [data-select-confirm-v122]', 2200);
  check('повтор сверки: условия получены, выбор ещё не сделан', (await txt(p, M + ' [data-select-confirm-v122]')) === 'Выбрать продавца' && /Тест sus/.test(await txt(p, M + ' [data-summary-seller-v122]')) && dealsOf(wB) === 0, await txt(p, M + ' [data-select-confirm-v122]'));
  stop = await loseAnswerOnce(p, st, 'gimi_selection_v122', 'select');
  await press(p, M + ' [data-select-confirm-v122]', 2500);
  check('ответ сервера потерян: сообщение о связи, сводка на месте', /Нет связи с сервером/.test(await txt(p, M + ' [data-summary-error-v122]')) && /вторая сделка не появится/.test(await txt(p, M + ' [data-summary-error-v122]')) && dealsOf(wB) === 1, await txt(p, M + ' [data-summary-error-v122]'));
  check('сообщение об ошибке объявляется чтецу', await p.evaluate(() => document.querySelector('.overlay.show [data-summary-error-v122]').getAttribute('role') === 'alert'));
  await stop();
  await press(p, M + ' [data-select-confirm-v122]', 4500);
  check('повтор после потерянного ответа: сделка одна, выбор подтверждён', dealsOf(wB) === 1 && /Продавец выбран/.test(await txt(p, '#toast')), [dealsOf(wB), await txt(p, '#toast')]);

  // продавец сам изменил наличие (настоящим путём v119), пока сводка открыта
  const wE = seedWish(buyer, 'Монитор с ожиданием ' + n, { budget: 30000 }), oE = seedOffer(s2, wE, 25000, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 25000', 'Количество единиц: 1', 'Получение товара: Самовывоз']));
  await p.evaluate(() => refreshAll()); await S.settle(p, 1500, 500);
  await openSummary(p, wE, oE);
  S.rpc(s2, 'gimi_offer_availability_v119', { p_action: 'set', p_data: { offer_id: oE, status: 'expected', expected_from: one('select (current_date + 5)::text') } });
  await press(p, M + ' [data-select-confirm-v122]', 2500);
  const availDiff = await txt(p, M + ' [data-summary-changed-v122]');
  check('продавец изменил наличие, пока сводка открыта: выбор не выполнен, в «было → стало» — строка «Наличие»', dealsOf(wE) === 0 && /Наличие/.test(availDiff) && /не указано/.test(availDiff) && /сейчас нет, ожидается/.test(availDiff) && /сейчас нет, ожидается/.test(await row(p, 'availability')), availDiff.slice(0, 400));
  await press(p, M + ' [data-select-confirm-v122]', 4500);
  check('после новой проверки выбор с изменённым наличием проходит', dealsOf(wE) === 1, dealsOf(wE));

  // срок цены истёк → причина и переход к уточнению
  const wC = seedWish(buyer, 'Мышь беспроводная ' + n, { budget: 3000 }), oC = seedOffer(s1, wC, 2500, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 2500', 'Количество единиц: 1', 'Получение товара: Самовывоз']));
  admin(`set session_replication_role = replica; update public.offers set valid_until = now() + interval '3 seconds' where id = ${q(oC)}`);
  await p.evaluate(() => refreshAll());
  await p.waitForFunction(id => Date.parse(offers.find(o => o.id === id)?.valid_until) < Date.now(), oC, { timeout: 8000 }); // ждём сам срок, а не паузу
  await closeAll(p); await p.evaluate(id => openSelectionV58(id), oC); await S.settle(p, 2200, 500);
  const blocker = await txt(p, M + ' [data-summary-blocker-v122]');
  check('срок цены истёк: причина названа, главная кнопка недоступна, предложено написать продавцу', /Выбрать сейчас нельзя/.test(blocker) && /[Сс]рок/.test(blocker) && await p.isDisabled(M + ' [data-select-confirm-v122]') && await p.locator(M + ' [data-summary-blocker-v122] button').count() === 1 && dealsOf(wC) === 0, blocker);
  await shot(p, '1-blocked');
  // выбор из переписки
  const wD = seedWish(buyer, 'Коврик для мыши ' + n, { budget: 900 }), oD = seedOffer(s3, wD, 700, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 700', 'Количество единиц: 1', 'Получение товара: Самовывоз']));
  await closeAll(p); await p.evaluate(async id => { await refreshAll(); await openChat(id); }, oD); await S.settle(p, 2600, 500);
  const chatButton = M + ' button[data-on-click^="selectOfferFromChat("]';
  if (await p.locator(chatButton).count()) {
    await press(p, chatButton, 1800);
    check('из переписки открывается та же сводка', /Выбрать продавца\?|Проверь условия перед выбором/.test(await txt(p, M + ' .modalhead h2')) && /1 шт\. · цена за штуку/.test(await row(p, 'quantity')) && /Итого \/ 700 ₽/.test(await row(p, 'total')), await row(p, 'total'));
    await press(p, M + ' [data-select-confirm-v122]', 4500);
    check('выбор из переписки: сделка создана, открыта переписка', dealsOf(wD) === 1 && await p.locator(M + ' #chatMessages').count() === 1, dealsOf(wD));
  } else console.log('    (кнопки выбора в переписке на этой ширине нет — пропущено)');
  // серверная часть ещё не установлена (сайт обновлён раньше базы): сводка считается на странице, выбор недоступен и сказано почему (164.3.75: прежнего прямого пути нет)
  const wF = seedWish(buyer, 'Подставка для монитора ' + n, { budget: 2000 }), oF = seedOffer(s3, wF, 1500, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 1500', 'Количество единиц: 1', 'Получение товара: Самовывоз']));
  await closeAll(p); await p.evaluate(() => refreshAll()); await S.settle(p, 1500, 500);
  const absent = route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: JSON.stringify({ code: 'PGRST202', details: null, hint: null, message: 'Could not find the function public.gimi_selection_v122(p_action, p_data) in the schema cache' }) });
  await p.route(RPC + 'gimi_selection_v122*', absent);
  await openSummary(p, wF, oF); await S.settle(p, 800);
  check('без серверной части сводка всё равно показывает условия, причина названа, предложено повторить', /1 шт\. · цена за штуку/.test(await row(p, 'quantity')) && /Итого \/ 1 500 ₽/.test(await row(p, 'total')) && (await txt(p, M + ' [data-select-confirm-v122]')) === 'Повторить сверку условий' && /обновля/.test(await txt(p, M + ' [data-summary-error-v122]')), [await row(p, 'total'), await txt(p, M + ' [data-summary-error-v122]')]);
  await press(p, M + ' [data-select-confirm-v122]', 2500);
  check('без серверной части ничего не выбрано', dealsOf(wF) === 0, dealsOf(wF));
  await p.unroute(RPC + 'gimi_selection_v122*', absent);
  check('страница без ошибок', pageErrs(st).length === 0, pageErrs(st));
  await st.ctx.close();
  void oHour;
}

/* ====================== 2. Изменение условий сделки: «было → стало» ====================== */
async function dealTerms(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('sdb' + n), seller = S.addUser('sds' + n);
  console.log(`\n=== 2. УСЛОВИЯ СДЕЛКИ И ИХ ИЗМЕНЕНИЕ · ${SIZE.tag.toUpperCase()} ===`);
  const D = makeDeal(buyer, seller, 'Мониторы в переговорную ' + n, 61000, 'Три монитора, привезу сам', { quantity: 3 });
  const b = await open(browser, buyer), s = await open(browser, seller), bp = b.page, sp = s.page;
  const block = '#dealFlowPanel .deal-terms-v122';
  await openDeal(sp, D.deal);
  check('продавец видит в сделке блок «Условия сделки» с ценой и её единицей', /Условия сделки/.test(await txt(sp, block + ' h3')) && /3 шт\. · цена за всё количество/.test(await row(sp, 'quantity', block)) && /61 000 ₽/.test(await row(sp, 'base', block)), await txt(sp, block));
  check('продавцу предложено уточнить условия; до согласия покупателя ничего не меняется', /Уточнить единицу цены и условия|Изменить условия сделки/.test(await txt(sp, block + ' [data-deal-propose-v122]')) && /только после согласия покупателя/.test(await txt(sp, block)));
  check('блок условий без горизонтальной прокрутки', await noScroll(sp)); await shot(sp, '2-seller-terms');
  await press(sp, block + ' [data-deal-propose-v122]', 300); await sp.waitForSelector(M + ' form[data-terms-form-v122]', { timeout: 8000 }); await S.settle(sp, 1500, 100);
  const F = M + ' form[data-terms-form-v122]';
  check('форма изменения условий: единица, цена, доп. услуги, получение, комментарий; поля подписаны', await sp.evaluate(sel => { const f = document.querySelector(sel); return ['terms_unit', 'price_unit', 'terms_extras', 'price_extras', 'terms_delivery', 'terms_comment'].every(nm => !!f.elements[nm] && !!f.elements[nm].closest('label')?.querySelector('.fieldlabel')); }, F));
  await sp.selectOption(F + ' [name=terms_unit]', 'piece'); await S.settle(sp, 1500, 100);
  await sp.fill(F + ' [name=price_unit]', '0'); await press(sp, F + ' [data-terms-send-v122]', 900);
  check('нулевая цена не отправляется: причина показана у поля, запись не создана', /больше нуля/.test(await txt(sp, F)) && one(`select count(*) from gimi_v122_private.term_changes where deal_id = ${q(D.deal)}`) === '0', await txt(sp, F));
  await sp.fill(F + ' [name=price_unit]', '19000,50'); await S.settle(sp, 1500, 100);
  check('предпросмотр: 19 000,50 × 3 шт. из сделки = 57 001,50 ₽', /Базовая стоимость: 57 001,50 ₽/.test(await txt(sp, F + ' [data-terms-preview-v122]')) && /Количество по сделке: 3 шт\./.test(await txt(sp, F)), await txt(sp, F + ' [data-terms-preview-v122]'));
  await sp.selectOption(F + ' [name=terms_delivery]', 'Доставка'); await S.settle(sp, 1500, 100);
  await sp.selectOption(F + ' [name=terms_shipping]', 'fixed'); await S.settle(sp, 1500, 100);
  await sp.fill(F + ' [name=price_shipping]', '700'); await sp.fill(F + ' [name=terms_comment]', 'Уточнили цену за штуку и доставку');
  check('форма изменения без горизонтальной прокрутки', await noScroll(sp)); await shot(sp, '2-propose-form');
  let stop = await loseAnswerOnce(sp, s.st, 'gimi_deal_terms_v122', 'propose');
  await press(sp, F + ' [data-terms-send-v122]', 2500);
  check('ответ сервера потерян: сообщение о связи, форма на месте', /Нет связи с сервером/.test(await txt(sp, F + ' [data-terms-error-v122]')) && await sp.locator(F).count() === 1, await txt(sp, F + ' [data-terms-error-v122]'));
  await stop();
  await press(sp, F + ' [data-terms-send-v122]', 300); await sp.waitForSelector(block + ' [data-deal-pending-v122]', { timeout: 12000 }).catch(() => {}); await S.settle(sp, 600);
  check('повтор после потерянного ответа: одно предложение об изменении, одно уведомление покупателю', one(`select count(*) from gimi_v122_private.term_changes where deal_id = ${q(D.deal)}`) === '1' && one(`select count(*) from public.notifications where recipient_id = ${q(buyer.id)} and title = 'Продавец предложил изменить условия сделки'`) === '1');
  check('продавец видит: ждём ответа покупателя, «было → стало», можно отозвать; действуют прежние условия', /Предложение изменить условия отправлено/.test(await txt(sp, block + ' [data-deal-pending-v122]')) && /57 001,50 ₽/.test(await txt(sp, block + ' [data-summary-diff-v122]')) && await sp.locator(block + ' [data-deal-withdraw-v122]').count() === 1 && dealRow(D.deal).price === '61000.00' && /61 000 ₽/.test(await row(sp, 'base', block)));
  await shot(sp, '2-seller-pending');

  // покупатель
  await openDeal(bp, D.deal);
  check('покупатель видит, что продавец предлагает изменить условия, и кнопку «Проверить изменения»', /Продавец предлагает изменить условия/.test(await txt(bp, block + ' [data-deal-pending-v122]')) && /только после твоего согласия/.test(await txt(bp, block + ' [data-deal-pending-v122]')) && /Уточнили цену за штуку и доставку/.test(await txt(bp, block)) && await bp.locator(block + ' [data-deal-propose-v122]').count() === 0);
  await press(bp, block + ' [data-deal-review-v122]', 300); await bp.waitForSelector(M + ' [data-terms-accept-v122]', { timeout: 10000 }); await S.settle(bp, 1500, 100);
  const diff = await txt(bp, M + ' [data-summary-diff-v122]');
  check('экран «Проверь новые условия»: главная кнопка «Принять новые условия», есть отказ, чат и возврат', /Проверь новые условия/.test(await txt(bp, M + ' .modalhead h2')) && (await txt(bp, M + ' [data-terms-accept-v122]')) === 'Принять новые условия' && /Отклонить/.test(await txt(bp, M + ' [data-terms-decline-v122]')) && await bp.locator(M + ' .summary-actions-v122 button[data-on-click^="openDealFlow("]').count() === 1 && await bp.locator(M + ' .summary-actions-v122 button[data-on-click^="openChat("]').count() === 1);
  check('показано «было → стало»: единица, расчёт, базовая стоимость, доставка, итог', /Единица цены/.test(diff) && /за штуку/.test(diff) && /61 000 ₽/.test(diff) && /57 001,50 ₽/.test(diff) && /Доставка/.test(diff) && /700 ₽/.test(diff) && /Итого/.test(diff) && /57 701,50 ₽/.test(diff), diff);
  check('новые условия сводкой: количество и единица, база, доставка отдельно, итог', /3 шт\. · цена за штуку/.test(await row(bp, 'quantity')) && /57 001,50 ₽/.test(await row(bp, 'base')) && /700 ₽/.test(await row(bp, 'shipping')) && /Итого \/ 57 701,50 ₽/.test(await row(bp, 'total')), [await row(bp, 'quantity'), await row(bp, 'total')]);
  check('«Что подтверждается сейчас» и «Что будет дальше» — про изменение условий, этап сделки не меняется', /Ты принимаешь новые условия сделки/.test(await txt(bp, M + ' [data-summary-now-v122]')) && /Этап сделки не меняется/.test(await txt(bp, M + ' [data-summary-now-v122]')) && /прежние сохранятся в истории/.test(await txt(bp, M + ' [data-summary-next-v122]')));
  check('открытие экрана ничего не принимает', dealRow(D.deal).price === '61000.00' && one(`select status from gimi_v122_private.term_changes where deal_id = ${q(D.deal)}`) === 'pending');
  check('экран проверки без горизонтальной прокрутки', await noScroll(bp)); await shot(bp, '2-review');
  // пока экран открыт, продавец отозвал и предложил другое
  const st0 = termsApi(seller, 'get', { deal_id: D.deal });
  termsApi(seller, 'withdraw', { deal_id: D.deal, change_id: st0.pending.id });
  termsApi(seller, 'propose', { deal_id: D.deal, revision: 1, key: one('select gen_random_uuid()'), terms: { unit: 'piece', unit_price: '19500', delivery: 'Доставка', shipping: 'fixed', shipping_cost: '700' }, comment: 'Новая цена' });
  await press(bp, M + ' [data-terms-accept-v122]', 3000);
  check('данные изменились после открытия: ничего не принято, показаны обновлённые условия и предупреждение', dealRow(D.deal).price === '61000.00' && /Условия изменились, пока сводка была открыта/.test(await txt(bp, M + ' [data-summary-changed-v122]')) && /58 500 ₽/.test(await row(bp, 'base')) && /Итого \/ 59 200 ₽/.test(await row(bp, 'total')), [await txt(bp, M + ' [data-summary-changed-v122]'), await row(bp, 'base')]);
  await shot(bp, '2-review-renewed');
  // потерянный ответ и двойное нажатие
  stop = await loseAnswerOnce(bp, b.st, 'gimi_deal_terms_v122', 'accept');
  await press(bp, M + ' [data-terms-accept-v122]', 2500);
  check('ответ сервера потерян: сообщение о связи, экран на месте', /Нет связи с сервером/.test(await txt(bp, M + ' [data-summary-error-v122]')) && await bp.locator(M + ' [data-terms-accept-v122]').count() === 1, await txt(bp, M + ' [data-summary-error-v122]'));
  await stop();
  const calls = await countCalls(bp, 'gimi_deal_terms_v122', 'accept');
  await bp.evaluate(() => { const x = document.querySelector('.overlay.show [data-terms-accept-v122]'); x.click(); x.click(); });
  await bp.waitForSelector(block + ' .summary-list-v122', { timeout: 12000 }).catch(() => {}); await S.settle(bp, 900); await calls.stop();
  check('повтор и двойное нажатие: один запрос, условия приняты один раз (версия 2), продавцу одно уведомление', calls.n === 1 && dealRow(D.deal).price === '58500.00' && one(`select revision from gimi_v122_private.deal_terms where deal_id = ${q(D.deal)}`) === '2' && one(`select count(*) from public.notifications where recipient_id = ${q(seller.id)} and title = 'Покупатель принял новые условия'`) === '1', [calls.n, dealRow(D.deal).price]);
  check('в сделке покупателя — новые условия, версия 2 и история изменений', /версия 2/.test(await txt(bp, block + ' h3')) && /3 шт\. · цена за штуку/.test(await row(bp, 'quantity', block)) && /58 500 ₽/.test(await row(bp, 'base', block)) && /Итого \/ 59 200 ₽/.test(await row(bp, 'total', block)) && await bp.locator(block + ' .deal-terms-history-v122').count() === 1, await txt(bp, block));
  check('исходное предложение продавца не изменилось', one(`select price::text || '|' || description from public.offers where id = ${q(D.offer)}`) === '61000.00|Три монитора, привезу сам');
  await shot(bp, '2-accepted');
  await closeAll(bp); await bp.evaluate(id => openChat(id), D.offer); await S.settle(bp, 2600, 500);
  check('в переписке возле суммы — действующие условия сделки', /По условиям сделки: 58 500 ₽ · 19 500 ₽ за штуку × 3 шт\. = 58 500 ₽/.test(await txt(bp, M + ' .chat-offer-summary [data-unit-near-v122]')), await txt(bp, M + ' .chat-offer-summary'));

  // отклонение
  termsApi(seller, 'propose', { deal_id: D.deal, revision: 2, key: one('select gen_random_uuid()'), terms: { unit: 'piece', unit_price: '25000' } });
  await openDeal(bp, D.deal, block + ' [data-deal-review-v122]'); await press(bp, block + ' [data-deal-review-v122]', 300); await bp.waitForSelector(M + ' [data-terms-decline-v122]', { timeout: 10000 }); await S.settle(bp, 1500, 100);
  await press(bp, M + ' [data-terms-decline-v122]', 300); await bp.waitForSelector(block + ' .summary-list-v122', { timeout: 12000 }).catch(() => {}); await S.settle(bp, 700);
  check('«Отклонить — оставить прежние»: условия не изменились, изменение отмечено отклонённым', dealRow(D.deal).price === '58500.00' && one(`select status from gimi_v122_private.term_changes where deal_id = ${q(D.deal)} order by created_at desc limit 1`) === 'declined' && /58 500 ₽/.test(await row(bp, 'base', block)));

  // подтверждение согласованных условий
  termsApi(seller, 'propose', { deal_id: D.deal, revision: 2, key: one('select gen_random_uuid()'), terms: { unit: 'piece', unit_price: '19400' } });
  await openDeal(bp, D.deal, block + ' [data-deal-review-v122]');
  const agreeButton = `#dealFlowPanel button[data-step="agree"]`;
  await bp.evaluate(sel => { const x = [...document.querySelectorAll(sel)].find(b => !b.hidden) || document.querySelector(sel); x.click(); }, agreeButton);
  await bp.waitForSelector(M + ' [data-terms-agree-v122]', { timeout: 10000 }); await S.settle(bp, 1500, 100);
  check('«Подтвердить согласованные условия» открывает сводку; при неотвеченном изменении подтверждение недоступно и названа причина', /Проверь условия перед подтверждением/.test(await txt(bp, M + ' .modalhead h2')) && /Подтвердить сейчас нельзя/.test(await txt(bp, M + ' [data-summary-blocker-v122]')) && /сначала ответь/.test(await txt(bp, M + ' [data-summary-blocker-v122]')) && await bp.isDisabled(M + ' [data-terms-agree-confirm-v122]') && await bp.locator(M + ' [data-summary-blocker-v122] button').count() === 1 && flowRow(D.deal).buyer === false, await txt(bp, M + ' [data-summary-blocker-v122]'));
  termsApi(seller, 'withdraw', { deal_id: D.deal, change_id: termsApi(seller, 'get', { deal_id: D.deal }).pending.id });
  await openDeal(bp, D.deal);
  await bp.evaluate(sel => { const x = [...document.querySelectorAll(sel)].find(b => !b.hidden) || document.querySelector(sel); x.click(); }, agreeButton);
  await bp.waitForSelector(M + ' [data-terms-agree-confirm-v122]', { timeout: 10000 }); await S.settle(bp, 1500, 100);
  check('сводка подтверждения: условия, что подтверждается, главная кнопка «Подтвердить условия»; открытие ничего не подтверждает', /58 500 ₽/.test(await row(bp, 'base')) && /Ты принимаешь условия сделки из этой сводки \(версия 2\)/.test(await txt(bp, M + ' [data-summary-now-v122]')) && (await txt(bp, M + ' [data-terms-agree-confirm-v122]')) === 'Подтвердить условия' && flowRow(D.deal).buyer === false, await txt(bp, M + ' [data-summary-now-v122]'));
  check('сводка подтверждения без горизонтальной прокрутки', await noScroll(bp)); await shot(bp, '2-agree');
  // условия изменились, пока сводка подтверждения открыта
  const ch = termsApi(seller, 'propose', { deal_id: D.deal, revision: 2, key: one('select gen_random_uuid()'), terms: { unit: 'piece', unit_price: '19300' } });
  termsApi(buyer, 'accept', { deal_id: D.deal, change_id: ch.change_id, revision: 2 });   // покупатель принял изменение на другом устройстве
  await press(bp, M + ' [data-terms-agree-confirm-v122]', 3000);
  check('условия изменились после открытия сводки: подтверждение не сохранено, показаны новые условия', flowRow(D.deal).buyer === false && /изменились, пока сводка была открыта/.test(await txt(bp, M + ' [data-summary-changed-v122]')) && /57 900 ₽/.test(await row(bp, 'base')), [flowRow(D.deal), await row(bp, 'base')]);
  await bp.evaluate(() => { const x = document.querySelector('.overlay.show [data-terms-agree-confirm-v122]'); x.click(); x.click(); });
  await bp.waitForSelector(block + ' .summary-list-v122', { timeout: 12000 }).catch(() => {}); await S.settle(bp, 900);
  check('после новой проверки подтверждение сохранено один раз, этап сделки прежний', (f => f.buyer === true && f.seller === false && f.stage === 'selected')(flowRow(D.deal)), flowRow(D.deal));
  // продавец подтверждает через свою сводку
  await openDeal(sp, D.deal);
  await sp.evaluate(sel => { const x = [...document.querySelectorAll(sel)].find(b => !b.hidden) || document.querySelector(sel); x.click(); }, agreeButton);
  await sp.waitForSelector(M + ' [data-terms-agree-confirm-v122]', { timeout: 10000 }); await S.settle(sp, 1500, 100);
  await press(sp, M + ' [data-terms-agree-confirm-v122]', 300); await sp.waitForSelector(block + ' .summary-list-v122', { timeout: 12000 }).catch(() => {}); await S.settle(sp, 900);
  check('продавец подтверждает те же условия: сделка переходит на прежний этап «условия согласованы»', (f => f.buyer && f.seller && f.stage === 'agreed')(flowRow(D.deal)), flowRow(D.deal));
  check('страницы без ошибок', pageErrs(b.st).length === 0 && pageErrs(s.st).length === 0, [pageErrs(b.st), pageErrs(s.st)]);
  await b.st.ctx.close(); await s.st.ctx.close();
}

/* ====================== 3. Сотрудник магазина и разделение ролей ====================== */
async function roles(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('srb' + n), owner = S.addUser('sro' + n), staff = S.addUser('srm' + n);
  console.log(`\n=== 3. РОЛИ: ПОКУПАТЕЛЬ, ПРОДАВЕЦ, СОТРУДНИК · ${SIZE.tag.toUpperCase()} ===`);
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner.id)}, 'business', now() + interval '30 days', 'Проверка на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner.id)}, 'Магазин сводки ${n}', ${q('https://example.test/s' + n)}, 'Екатеринбург') returning id`);
  S.rpc(owner, 'hochu_social_v27', { p_action: 'team_invite', p_data: { shop_id: shop, user_id: staff.id, role: 'manager' } }); S.rpc(staff, 'hochu_social_v27', { p_action: 'team_accept', p_data: { shop_id: shop, accept: true } });
  const D = makeDeal(buyer, owner, 'Принтер в офис ' + n, 9000, T(['Единица цены: за штуку', 'Цена за единицу, ₽: 9000', 'Количество единиц: 1', 'Получение товара: Самовывоз']));
  S.rpc(owner, 'gimi_deal_team_v120', { p_action: 'assign', p_data: { deal_id: D.deal, employee_id: staff.id, tasks: ['chat'] } });
  termsApi(owner, 'propose', { deal_id: D.deal, revision: 1, key: one('select gen_random_uuid()'), terms: { unit: 'piece', unit_price: '8500' } });
  const block = '#dealFlowPanel .deal-terms-v122';
  const m = await open(browser, staff);
  const block0 = block, staffBlock = M + ' [data-team-deal-v120] .deal-terms-v122';
  await m.page.evaluate(id => window.gimiTeamV120.openDeal(id), D.deal); await m.page.waitForSelector(staffBlock + ' .summary-list-v122', { timeout: 12000 }).catch(() => {}); await S.settle(m.page, 900);
  const seen = await txt(m.page, staffBlock);
  check('назначенный сотрудник видит условия сделки и предложенное изменение', /9 000 ₽/.test(seen) && /Продавец предложил изменить условия/.test(seen) && /8 500 ₽/.test(seen), seen.slice(0, 400));
  check('у сотрудника нет кнопок изменить, отозвать, принять; есть пояснение', await m.page.locator(`${staffBlock} [data-deal-propose-v122], ${staffBlock} [data-deal-withdraw-v122], ${staffBlock} [data-deal-review-v122]`).count() === 0 && /согласуют покупатель и продавец/.test(await txt(m.page, staffBlock + ' [data-deal-staff-v122]')));
  void block0;
  const direct = await m.page.evaluate(async id => { const r = await db.rpc('gimi_deal_terms_v122', { p_action: 'agree', p_data: { deal_id: id, revision: 1, flow_revision: 0 } }); return r.error?.message || 'ok'; }, D.deal);
  check('прямой вызов от имени сотрудника сервер отклоняет', /согласуют покупатель и продавец/.test(direct), direct);
  check('блок сотрудника без горизонтальной прокрутки, страница без ошибок', await noScroll(m.page) && pageErrs(m.st).length === 0, pageErrs(m.st)); await shot(m.page, '3-staff');
  await m.st.ctx.close();
  // покупатель не видит кнопок продавца; продавец — кнопок покупателя
  const b = await open(browser, buyer);
  await openDeal(b.page, D.deal, block + ' [data-deal-review-v122]');
  check('покупатель: есть «Проверить изменения», нет «Изменить условия» и «Отозвать»', await b.page.locator(block + ' [data-deal-review-v122]').count() === 1 && await b.page.locator(`${block} [data-deal-propose-v122], ${block} [data-deal-withdraw-v122]`).count() === 0);
  const forged = await b.page.evaluate(async id => { const r = await db.rpc('gimi_deal_terms_v122', { p_action: 'propose', p_data: { deal_id: id, revision: 1, key: crypto.randomUUID(), terms: { unit: 'job', total: '1' } } }); return r.error?.message || 'ok'; }, D.deal);
  check('покупатель не может сам изменить условия прямым запросом', /предлагает продавец/.test(forged) && dealRow(D.deal).price === '9000.00', forged);
  check('страница покупателя без ошибок', pageErrs(b.st).length === 0, pageErrs(b.st));
  await b.st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    if (ONLY.includes('1')) await selection(browser);
    if (ONLY.includes('2')) await dealTerms(browser);
    if (ONLY.includes('3')) await roles(browser);
  } catch (error) { failed++; console.log('FAIL  ' + SIZE.tag + ' · тест прерван — ' + (error.stack || error).toString().slice(0, 900)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
