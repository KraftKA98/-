// ГИММИ v120 в браузере: ответственный сотрудник магазина по сделке.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390 и 320 пикселей, компьютер.
// Роли: владелец магазина, ответственный сотрудник, неназначенный сотрудник, удалённый сотрудник, покупатель, посторонний, гость, частный продавец без команды.
// Запуск: STAND_DB=gimi_v117 node supabase/tests/deal_team_v120_browser.cjs [папка для скриншотов]   (MODE=m|s|d|all, ONLY=1,2)
// 164.3.78 (аудит, п. 094): тексты сверены с сайтом, сценарий снова в CI — телефон 390 и откат; все три экрана: MODE=all (≈6 мин).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8150), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ') || '');
const blockText = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return el && !el.hidden ? el.innerText.replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ') : ''; }, sel);
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name, sel = '') => { if (!SHOTS) return; if (sel) await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
/* С v122 кнопка переписки сделки — «Связаться» с меню: диалог открывает пункт «Написать сообщение». Без модуля v122 диалог открывается сразу. */
const teamChat = async (page, wait = 1800) => {
  await press(page, `${M} [data-team-chat]`, 300);
  const item = '.contact-pop-v122 [data-contact-act-v122="message"]';
  await page.waitForFunction(sel => !!document.querySelector(sel) || !!document.querySelector('.overlay.show .modal [data-team-chat-v120]'), item, { timeout: 12000 }).catch(() => {});
  if (await page.locator(item).count()) await page.locator(item).click({ timeout: 8000 });
  await page.waitForTimeout(wait);
};
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const call = (who, name, action, data = {}) => { try { return S.rpc(who, name, { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const team = (who, action, data) => call(who, 'gimi_deal_team_v120', action, data);
const social = (who, action, data) => call(who, 'hochu_social_v27', action, data);
const stepAs = (who, deal, step) => call(who, 'hochu_workspace_v25', 'deal_step', { deal_id: deal, step, revision: Number(one(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`)) });
const stage = deal => one(`select stage from hochu_workspace_private.flow where deal_id = ${q(deal)}`);
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const seedOffer = (who, wish) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, ${q(TERMS)}) returning id`).trim();
const makeDeal = (buyer, seller, title) => { const wish = seedWish(buyer, title), offer = seedOffer(seller, wish); S.rpc(buyer, 'gimi_select_offer_v58', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS }); const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана'); return { wish, offer, deal, title }; };
const license = who => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(who.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const makeShop = (who, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(who.id)}, ${q(name)}, ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
const notices = (who, title) => count('public.notifications', `recipient_id = ${q(who.id)} and title = ${q(title)}`);
const active = deal => one(`select coalesce((select employee_id::text || '|' || array_to_string(tasks, ',') from gimi_v120_private.assignments where deal_id = ${q(deal)} and ended_at is null), '')`);
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await S.settle(page, 1800, 500); };
const blockOf = deal => `${M} #dealFlowPanel [data-team-v120="${deal}"]`;
/* Окно сделки открываем тем же вызовом, что и кнопка «Этапы сделки». */
const openDeal = async (page, deal) => {
  await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openDealFlow(id); }, deal);
  await page.waitForSelector(`${M} #dealFlowPanel:not(.loader)`, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(sel => { const el = document.querySelector(sel); return el && el.dataset.role !== undefined; }, blockOf(deal), { timeout: 9000 }).catch(() => {});
  await S.settle(page, 1500, 100);
};
const fits = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show .modal');
  const wide = [...document.querySelectorAll('.overlay.show .modal [data-team-v120], .overlay.show .modal [data-team-v120] button, .overlay.show .modal [data-team-form-v120] *, .overlay.show .modal [data-team-board-v120] *, .overlay.show .modal [data-team-deal-v120] *, .overlay.show .modal [data-team-chat-v120] *, .overlay.show .modal [data-team-tasks-v120] *, .overlay.show .modal [data-team-history-v120] *, .team-hub-v120, .team-hub-v120 *')]
    .filter(e => e.offsetParent !== null && !['OPTION', 'BR'].includes(e.tagName) && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline')))
    .map(e => e.tagName + '.' + String(e.className).slice(0, 40) + ':' + (e.innerText || '').slice(0, 30));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide: wide.slice(0, 6) };
});
const fitOk = f => f.page && f.modal && !f.wide.length;
/* Сеть: «запрос не дошёл» и «сервер выполнил, но ответ потерялся». */
const RPC = '**/rest/v1/rpc/gimi_deal_team_v120';
const dropOnce = async (page, action) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || args.p_action !== action) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
const loseAnswerOnce = async (page, st, action) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || args.p_action !== action) return route.fallback(); used = true; try { S.rpc(st.who, 'gimi_deal_team_v120', args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
const tasksOf = (page, deal, list) => page.evaluate(([sel, list]) => { for (const box of document.querySelectorAll(sel + ' [name=task]')) { if (box.checked !== list.includes(box.value)) box.click(); } }, [`${M} [data-team-form-v120]`, list]);

/* ====================== 1. Полный путь по ролям ====================== */
async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  const [buyer, owner, anna, boris, clara, invited, stranger, solo] = ['tb', 'to', 'ta', 'tc', 'td', 'ti', 'tx', 'ts'].map(k => S.addUser(k + n));
  console.log(`\n=== 1. ОТВЕТСТВЕННЫЙ СОТРУДНИК · ${tag.toUpperCase()} ===`);
  license(owner); const shopName = 'Техномир ' + n, shop = makeShop(owner, shopName);
  for (const who of [anna, boris, clara, invited]) social(owner, 'team_invite', { shop_id: shop, user_id: who.id, role: 'manager' });
  for (const who of [anna, boris, clara]) social(who, 'team_accept', { shop_id: shop, accept: true });
  const A = makeDeal(buyer, owner, `Ноутбук для работы ${n}`), P = makeDeal(buyer, solo, `Сделка частного продавца ${n}`);
  const open = who => S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context });
  const nameA = 'Тест ' + anna.name, nameB = 'Тест ' + boris.name, workA = 'Анна, менеджер зала';

  console.log('  — владелец магазина: назначение');
  const O = await open(owner), o = await O.open();
  await openDeal(o, A.deal);
  let text = await blockText(o, blockOf(A.deal));
  check(`${tag}: владелец видит в сделке блок «Ответственный сотрудник» и кнопку назначения`, /Ответственный сотрудник/.test(text) && /Сделку ведёшь ты/.test(text) && /Назначить сотрудника/.test(text) && !/Снять ответственного/.test(text), text);
  check(`${tag}: блок владельца помещается по ширине`, fitOk(await fits(o)), await fits(o));
  await shot(o, `${pre}-01-owner-block`, blockOf(A.deal));
  await press(o, blockOf(A.deal) + ' [data-team-act=assign]', 1200);
  const options = await o.locator(`${M} [data-team-form-v120] [name=employee] option`).allInnerTexts();
  check(`${tag}: в списке — только менеджеры, принявшие приглашение`, [nameA, nameB, 'Тест ' + clara.name].every(x => options.includes(x)) && !options.includes('Тест ' + invited.name) && !options.includes('Тест ' + owner.name) && options.length === 4, options);
  check(`${tag}: три задачи на выбор: переписка, подготовка, выдача заказа`, JSON.stringify(await o.locator(`${M} [data-team-form-v120] [name=task]`).evaluateAll(list => list.map(b => b.value))) === '["chat","prepare","handout"]' && /Переписка/.test(await modalText(o)) && /Подготовка/.test(await modalText(o)) && /Выдача заказа/.test(await modalText(o)));
  check(`${tag}: форма назначения помещается по ширине`, fitOk(await fits(o)), await fits(o));
  await shot(o, `${pre}-02-assign-form`);
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 500);
  check(`${tag}: без выбора сотрудника форма не отправляется и объясняет почему`, /Выбери сотрудника/.test(await blockText(o, `${M} [data-team-error-v120]`)) && active(A.deal) === '');
  await o.selectOption(`${M} [data-team-form-v120] [name=employee]`, { label: nameA });
  await tasksOf(o, A.deal, ['chat', 'prepare']);
  let undo = await dropOnce(o, 'assign');
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 1200);
  check(`${tag}: при обрыве связи назначение не сохранено, форма осталась заполненной с понятной ошибкой`, /Нет связи с сервером/.test(await blockText(o, `${M} [data-team-error-v120]`)) && active(A.deal) === '' && await o.locator(`${M} [data-team-form-v120] [name=task][value=prepare]`).isChecked(), await modalText(o));
  await undo();
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 2600);
  check(`${tag}: повтор после обрыва сохранил назначение: один ответственный с задачами «переписка» и «подготовка»`, active(A.deal) === `${anna.id}|chat,prepare` && count('gimi_v120_private.assignments', `deal_id = ${q(A.deal)}`) === 1, active(A.deal));
  text = await blockText(o, blockOf(A.deal));
  check(`${tag}: после сохранения владелец вернулся в окно сделки и видит, кто её ведёт`, text.includes(`Сделку ведёт ${nameA}`) && /переписка, подготовка/.test(text) && /Заменить или изменить задачи/.test(text) && /Снять ответственного/.test(text), text || await modalText(o));
  check(`${tag}: сотрудник получил одно уведомление о назначении`, notices(anna, 'Тебе назначена сделка') === 1);
  const hist = await blockText(o, `${M} .deal-history-v36 [data-team-history-v120]`) || await o.evaluate(() => document.querySelector('.overlay.show .modal [data-team-history-v120]')?.textContent || '');
  check(`${tag}: передача видна в истории сделки с автором и временем`, hist.includes(`Назначен ответственный: ${nameA} (переписка, подготовка)`) && /Владелец магазина/.test(hist) && /\d{1,2} [а-я]+,? (в )?\d{2}:\d{2}/.test(hist), hist);
  await o.evaluate(() => { const d = document.querySelector('.overlay.show .modal .deal-history-v36'); if (d) d.open = true; });
  check(`${tag}: история с назначением помещается по ширине`, fitOk(await fits(o)), await fits(o));
  await shot(o, `${pre}-03-owner-assigned`, `${M} [data-team-history-v120]`);

  console.log('  — владелец: кабинет команды, рабочее имя');
  await o.evaluate(() => { closeModal(); openBusinessHub(); });
  await o.waitForSelector(`${M} [data-team-hub-v120]`, { timeout: 12000 }).catch(() => {});
  text = await blockText(o, `${M} [data-team-hub-v120]`);
  check(`${tag}: в бизнес-инструментах владельца есть вход «Сделки и ответственные»`, /Сделки и ответственные/.test(text) && !/Мои задачи по сделкам/.test(text), text || await modalText(o));
  await press(o, `${M} [data-team-hub=board]`, 2200);
  text = await modalText(o);
  check(`${tag}: в кабинете команды видны активная сделка, её ответственный и состав команды`, text.includes(A.title) && text.includes(`Ведёт ${nameA}`) && text.includes(nameB) && /приглашение не принято/.test(text) && !text.includes(P.title), text);
  check(`${tag}: кабинет команды помещается по ширине`, fitOk(await fits(o)), await fits(o));
  await shot(o, `${pre}-04-board`);
  const memberForm = `${M} form[data-team-member-v120="${anna.id}"]`;
  await o.fill(memberForm + ' [name=work_name]', workA);
  await press(o, memberForm + ' [type=submit]', 1800);
  check(`${tag}: владелец задал сотруднику рабочее имя для покупателей`, one(`select work_name from gimi_v120_private.member_settings where shop_id = ${q(shop)} and user_id = ${q(anna.id)}`) === workA && /Сохранено/.test(await toastText(o)), await toastText(o));
  await press(o, `${M} [data-team-board-v120] [data-team-back]`, 1200);
  check(`${tag}: «Назад» из кабинета команды возвращает в «Мой магазин»`, /Мой магазин/.test(await modalText(o)) || await o.locator(`${M} #growthPanel`).count() > 0, await modalText(o));

  console.log('  — покупатель');
  const U = await open(buyer), u = await U.open();
  await openDeal(u, A.deal);
  text = await blockText(u, blockOf(A.deal));
  check(`${tag}: покупатель видит «Твой заказ ведёт …» с рабочим именем, ролью, магазином и задачами`, text.includes(`Твой заказ ведёт ${workA}`) && /[Мм]енеджер/.test(text) && text.includes(shopName) && /переписка, подготовка/.test(text), text || await modalText(u));
  check(`${tag}: у покупателя нет кнопок управления назначением, его собственные действия на месте`, await u.locator(`${M} [data-team-act]`).count() === 0 && await u.locator(`${M} #dealFlowPanel button[data-action="deal-step"]`).count() > 0);
  check(`${tag}: настоящее имя сотрудника покупателю не показывается, когда задано рабочее`, !(await modalText(u)).includes(nameA));
  check(`${tag}: блок покупателя помещается по ширине`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-05-buyer-block`, blockOf(A.deal));
  await openDeal(u, P.deal);
  check(`${tag}: в сделке с частным продавцом блока ответственного нет`, await blockText(u, blockOf(P.deal)) === '' && await u.locator(`${M} #dealFlowPanel`).count() === 1);

  console.log('  — ответственный сотрудник: уведомление, задачи, сделка');
  const E = await open(anna), e = await E.open();
  await e.evaluate(() => openNotifications()); await S.settle(e, 1800, 500);
  const noteCard = `${M} article:has-text("Тебе назначена сделка")`;
  check(`${tag}: у сотрудника в уведомлениях «Тебе назначена сделка» с кнопкой «Открыть задачу»`, await e.locator(noteCard).count() === 1 && /Открыть задачу/.test(await e.locator(noteCard).first().innerText()), await modalText(e));
  await press(e, noteCard + ' button:has-text("Открыть задачу")', 2600);
  text = await modalText(e);
  check(`${tag}: уведомление ведёт в сделку магазина: товар, этап, покупатель, задачи`, await e.locator(`${M} [data-team-deal-v120]`).count() === 1 && text.includes(A.title) && text.includes('Тест ' + buyer.name) && /переписка, подготовка/.test(text) && text.includes(shopName), text);
  check(`${tag}: сотруднику не показываются контакты покупателя`, !/@test\.local|\+7|8 ?\(?9\d\d/.test(text.replaceAll(String(n), '')) /* номер прогона в названиях может начинаться с 89 */);
  check(`${tag}: до согласования условий отметок нет, есть объяснение; переписка доступна`, await e.locator(`${M} [data-team-step]`).count() === 0 && /Отметки появятся, когда покупатель и владелец магазина согласуют условия/.test(text) && await e.locator(`${M} [data-team-chat]`).count() === 1, text);
  check(`${tag}: окно сделки сотрудника помещается по ширине`, fitOk(await fits(e)), await fits(e));
  await shot(e, `${pre}-06-employee-deal`);
  check(`${tag}: уведомление после открытия отмечено прочитанным`, count('public.notifications', `recipient_id = ${q(anna.id)} and title = 'Тебе назначена сделка' and read_at is null`) === 0);
  await e.evaluate(() => { closeModal(); openBusinessHub(); });
  await e.waitForSelector(`${M} [data-team-hub-v120]`, { timeout: 12000 }).catch(() => {});
  text = await blockText(e, `${M} [data-team-hub-v120]`);
  check(`${tag}: в кабинете сотрудника есть «Мои задачи по сделкам · 1», управления чужими назначениями нет`, /Мои задачи по сделкам · 1/.test(text) && !/Сделки и ответственные/.test(text), text || await modalText(e));
  await press(e, `${M} [data-team-hub=tasks]`, 1800);
  text = await modalText(e);
  check(`${tag}: в списке задач — назначенная сделка с задачами`, text.includes(A.title) && /Задачи: переписка, подготовка/.test(text) && !text.includes(P.title), text);
  check(`${tag}: список задач помещается по ширине`, fitOk(await fits(e)), await fits(e));
  await press(e, `${M} [data-team-open="${A.deal}"]`, 2000);

  console.log('  — переписка от имени магазина');
  await teamChat(e, 1800);
  check(`${tag}: сотрудник открыл диалог сделки, указано, что он пишет от имени магазина`, await e.locator(`${M} [data-team-chat-v120]`).count() === 1 && (await modalText(e)).includes(`Ты пишешь от имени магазина «${shopName}»`), await modalText(e));
  const msg1 = `Здравствуйте! Заказ собираем ${n}`, msg2 = `Будет готов завтра к обеду ${n}`;
  await e.fill(`${M} [data-team-chat-form] [name=body]`, msg1);
  await press(e, `${M} [data-team-chat-form] [type=submit]`, 2000);
  check(`${tag}: сообщение сотрудника сохранено с настоящим автором и показано как «Ты»`, one(`select sender_id from public.messages where offer_id = ${q(A.offer)} and body = ${q(msg1)}`) === anna.id && (await blockText(e, `${M} [data-team-chat-list]`)).includes(msg1) && /Ты/.test(await blockText(e, `${M} [data-team-chat-list]`)) && await e.inputValue(`${M} [data-team-chat-form] [name=body]`) === '', await modalText(e));
  await e.fill(`${M} [data-team-chat-form] [name=body]`, msg2);
  undo = await loseAnswerOnce(e, E, 'chat_send');
  await press(e, `${M} [data-team-chat-form] [type=submit]`, 1500);
  check(`${tag}: если ответ сервера потерялся, текст остаётся в поле с объяснением`, /Нет связи с сервером/.test(await blockText(e, `${M} [data-team-chat-v120] > [data-team-error-v120]`)) && await e.inputValue(`${M} [data-team-chat-form] [name=body]`) === msg2, await modalText(e));
  await undo();
  await press(e, `${M} [data-team-chat-form] [type=submit]`, 2200);
  check(`${tag}: повторная отправка не создала второе сообщение`, count('public.messages', `offer_id = ${q(A.offer)} and body = ${q(msg2)}`) === 1 && (await blockText(e, `${M} [data-team-chat-list]`)).includes(msg2), count('public.messages', `offer_id = ${q(A.offer)} and body = ${q(msg2)}`));
  check(`${tag}: диалог сотрудника помещается по ширине`, fitOk(await fits(e)), await fits(e));
  await shot(e, `${pre}-07-employee-chat`);
  check(`${tag}: покупатель получил уведомление о сообщении`, notices(buyer, 'Новое сообщение') >= 1 || count('public.notifications', `recipient_id = ${q(buyer.id)} and offer_id = ${q(A.offer)} and title ilike '%сообщени%'`) >= 1);
  /* Покупатель отвечает в обычном диалоге. */
  await reload(u);
  await u.evaluate(id => openChat(id), A.offer); await S.settle(u, 2600, 500);
  const label = await u.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .team-author-v120')].map(x => x.textContent));
  check(`${tag}: покупатель в своём диалоге видит, кто из сотрудников магазина написал`, label.length === 2 && label.every(x => x === 'Сотрудник магазина: ' + workA) && (await modalText(u)).includes(msg1), label);
  check(`${tag}: диалог покупателя с подписями помещается по ширине`, (await fits(u)).page && (await fits(u)).modal, await fits(u));
  await shot(u, `${pre}-08-buyer-chat`);
  const reply = `Спасибо, заберу сам ${n}`;
  await u.fill(`${M} .chat-composer [name=body]`, reply);
  await press(u, `${M} .chat-composer button.btn:not([type=button])`, 2200);
  check(`${tag}: ответ покупателя сохранён обычным сообщением`, count('public.messages', `offer_id = ${q(A.offer)} and body = ${q(reply)} and sender_id = ${q(buyer.id)}`) === 1);
  check(`${tag}: ответственный за переписку получил уведомление о сообщении покупателя`, notices(anna, 'Новое сообщение по сделке') === 1);
  await e.evaluate(() => arrowBackV50()); await S.settle(e, 1800, 500);
  check(`${tag}: «Назад» из диалога возвращает сотрудника в сделку`, await e.locator(`${M} [data-team-deal-v120]`).count() === 1 && await e.locator(`${M} [data-team-chat-v120]`).count() === 0, await modalText(e));
  await teamChat(e, 2000);
  check(`${tag}: сотрудник видит ответ покупателя`, (await blockText(e, `${M} [data-team-chat-list]`)).includes(reply) && /Покупатель/.test(await blockText(e, `${M} [data-team-chat-list]`)));
  /* Владелец видит, кто писал. */
  await reload(o);
  await o.evaluate(id => openChat(id), A.offer); await S.settle(o, 2600, 500);
  const mine = await o.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .team-author-v120')].map(x => [x.textContent, x.closest('.bubble')?.classList.contains('other')]));
  check(`${tag}: владелец видит сообщения сотрудника на стороне магазина с именем автора`, mine.length === 2 && mine.every(([t, other]) => t === 'Сотрудник магазина: ' + workA && other === false), mine);
  await shot(o, `${pre}-09-owner-chat`);

  console.log('  — этапы: подготовка');
  stepAs(buyer, A.deal, 'agree'); stepAs(owner, A.deal, 'agree');
  check('    (посев) условия согласованы обеими сторонами', stage(A.deal) === 'agreed', stage(A.deal));
  await e.evaluate(() => arrowBackV50()); await S.settle(e, 600);
  await e.evaluate(id => gimiTeamV120.openDeal(id), A.deal); await S.settle(e, 2200, 500);
  const steps = await e.locator(`${M} [data-team-step]`).evaluateAll(list => list.map(b => b.dataset.teamStep + ':' + b.textContent));
  check(`${tag}: после согласования у сотрудника с задачей «подготовка» есть только отметка готовности`, JSON.stringify(steps) === '["ready:Отметить: готов к передаче"]', steps);
  await press(e, `${M} [data-team-step=ready]`, 500);
  check(`${tag}: первая кнопка только просит подтверждение, этап не меняется`, /Подтвердить: готов к передаче/.test(await e.locator(`${M} [data-team-step=ready]`).innerText()) && stage(A.deal) === 'agreed');
  await shot(e, `${pre}-10-employee-step`);
  const buyerStage0 = notices(buyer, 'Магазин подготовил заказ');
  await e.locator(`${M} [data-team-step=ready]`).dblclick({ timeout: 8000 }).catch(() => {}); await S.settle(e, 2600, 500);
  check(`${tag}: подтверждение (в том числе двойным нажатием) сохранило этап один раз`, stage(A.deal) === 'ready' && count('hochu_workspace_private.events', `deal_id = ${q(A.deal)} and stage = 'ready'`) === 1 && count('gimi_v120_private.history', `deal_id = ${q(A.deal)} and kind = 'prepared'`) === 1, stage(A.deal));
  check(`${tag}: покупатель и владелец получили по одному уведомлению об этапе`, notices(buyer, 'Магазин подготовил заказ') === buyerStage0 + 1 && notices(owner, 'Сотрудник обновил этап сделки') === 1);
  text = await modalText(e);
  check(`${tag}: на следующем этапе у сотрудника без задачи «выдача» отметок нет`, await e.locator(`${M} [data-team-step]`).count() === 0 && /На этом этапе отметок для твоих задач нет/.test(text), text);
  check(`${tag}: напрямую через API сотрудник не может выполнить чужую задачу, согласовать условия, отменить или подтвердить получение`, ['shipped', 'agree', 'cancel', 'received', 'completed'].every(step => !!team(anna, 'step', { deal_id: A.deal, step, revision: 99 }).error) && !!stepAs(anna, A.deal, 'shipped').error && stage(A.deal) === 'ready');

  console.log('  — неназначенный сотрудник, посторонний, гость');
  const N = await open(boris), b = await N.open();
  await b.evaluate(() => openBusinessHub()); await S.settle(b, 2600, 500);
  check(`${tag}: у неназначенного сотрудника нет задач по сделкам и входа в чужие`, await b.locator(`${M} [data-team-hub-v120]`).count() === 0 && /Мой магазин/.test(await modalText(b)), await modalText(b));
  const direct = await b.evaluate(async ([deal, offer]) => {
    const out = {};
    for (const [key, action, data] of [['view', 'view', { deal_id: deal }], ['list', 'chat_list', { deal_id: deal }], ['send', 'chat_send', { deal_id: deal, body: 'проверка', client_id: crypto.randomUUID() }], ['step', 'step', { deal_id: deal, step: 'shipped', revision: 1 }], ['get', 'get', { deal_id: deal }], ['authors', 'authors', { offer_id: offer }]]) { const r = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: data }); out[key] = r.error ? r.error.code : 'ok'; }
    out.messages = (await db.from('messages').select('id').eq('offer_id', offer)).data?.length ?? -1;
    out.deals = (await db.from('deals').select('id').eq('id', deal)).data?.length ?? -1;
    out.offers = (await db.from('offers').select('id').eq('id', offer)).data?.length;
    return out;
  }, [A.deal, A.offer]);
  check(`${tag}: неназначенный сотрудник через прямые запросы не получает ни сделку, ни переписку, ни отметки`, ['view', 'list', 'send', 'step', 'get', 'authors'].every(k => direct[k] && direct[k] !== 'ok') && direct.messages === 0 && direct.deals === 0, direct);
  const X = await open(stranger), x = await X.open();
  const alien = await x.evaluate(async deal => { const out = {}; for (const action of ['get', 'view', 'chat_list']) { const r = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: { deal_id: deal } }); out[action] = r.error ? r.error.code : 'ok'; } const a = await db.rpc('gimi_deal_team_v120', { p_action: 'assign', p_data: { deal_id: deal, employee_id: (await db.auth.getUser()).data.user.id, tasks: ['chat'] } }); out.assign = a.error ? a.error.code : 'ok'; return out; }, A.deal);
  check(`${tag}: посторонний не получает данные сделки и не может назначить себя`, Object.values(alien).every(v => v !== 'ok') && active(A.deal) === `${anna.id}|chat,prepare`, alien);
  await x.evaluate(() => signOut()); await S.settle(x, 1500, 500);
  const guest = await x.evaluate(async deal => { const r = await db.rpc('gimi_deal_team_v120', { p_action: 'get', p_data: { deal_id: deal } }); return r.error ? r.error.code : 'ok'; }, A.deal);
  check(`${tag}: гость функцию вызвать не может`, guest !== 'ok', guest);

  console.log('  — замена ответственного: доступ прежнего заканчивается сразу');
  await e.evaluate(id => gimiTeamV120.openDeal(id), A.deal); await S.settle(e, 1800, 500);
  await teamChat(e, 1800);   /* у прежнего сотрудника открыт диалог */
  await openDeal(o, A.deal);
  await press(o, blockOf(A.deal) + ' [data-team-act=assign]', 1400);
  check(`${tag}: в форме замены подставлены текущий сотрудник и его задачи`, (await o.locator(`${M} [data-team-form-v120] [name=employee] option:checked`).innerText()) === workA && await o.locator(`${M} [data-team-form-v120] [name=task][value=chat]`).isChecked() && !await o.locator(`${M} [data-team-form-v120] [name=task][value=handout]`).isChecked());
  await o.selectOption(`${M} [data-team-form-v120] [name=employee]`, { label: nameB });
  await tasksOf(o, A.deal, ['chat', 'handout']);
  undo = await loseAnswerOnce(o, O, 'assign');
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 1500);
  check(`${tag}: ответ о замене потерялся — форма показывает ошибку связи`, /Нет связи с сервером/.test(await blockText(o, `${M} [data-team-form-v120] [data-team-error-v120]`)), await modalText(o));
  await undo();
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 2800);
  check(`${tag}: повтор замены не создал лишних записей: один действующий ответственный, одна запись «заменён»`, active(A.deal) === `${boris.id}|chat,handout` && count('gimi_v120_private.history', `deal_id = ${q(A.deal)} and kind = 'replaced'`) === 1 && notices(boris, 'Тебе назначена сделка') === 1, [active(A.deal), await modalText(o)]);
  text = await blockText(o, blockOf(A.deal));
  check(`${tag}: владелец видит нового ответственного`, text.includes(`Сделку ведёт ${nameB}`) && /переписка, выдача заказа/.test(text), text || await modalText(o));
  check(`${tag}: в истории: «Ответственный заменён: прежний → новый»`, (await o.evaluate(() => document.querySelector('.overlay.show .modal [data-team-history-v120]')?.textContent || '')).includes(`Ответственный заменён: ${workA} → ${nameB} (переписка, выдача заказа)`));
  /* Диалог прежнего сотрудника закрывается сам при очередном обновлении либо при попытке отправки — что наступит раньше. */
  if (await e.locator(`${M} [data-team-chat-form]`).isVisible()) { await e.fill(`${M} [data-team-chat-form] [name=body]`, 'Сообщение после замены').catch(() => {}); await e.locator(`${M} [data-team-chat-form] [type=submit]`).click({ timeout: 2500 }).catch(() => {}); }
  await e.waitForFunction(() => { const f = document.querySelector('.overlay.show .modal [data-team-chat-form]'); return !f || f.hidden; }, null, { timeout: 14000 }).catch(() => {});
  text = await modalText(e);
  check(`${tag}: у прежнего сотрудника открытый диалог закрывается: сообщение не отправлено, переписка скрыта`, count('public.messages', `offer_id = ${q(A.offer)} and body = 'Сообщение после замены'`) === 0 && /Назначение снято|не назначена|Доступ к переписке закрыт/.test(text) && !text.includes(msg1) && !await e.locator(`${M} [data-team-chat-form]`).isVisible(), text);
  await shot(e, `${pre}-11-employee-lost-access`);
  const lost = await e.evaluate(async ([deal, offer]) => { const out = {}; for (const [key, action, data] of [['view', 'view', { deal_id: deal }], ['list', 'chat_list', { deal_id: deal }], ['step', 'step', { deal_id: deal, step: 'shipped', revision: 1 }], ['authors', 'authors', { offer_id: offer }]]) { const r = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: data }); out[key] = r.error ? r.error.code : 'ok'; } out.my = (await db.rpc('gimi_deal_team_v120', { p_action: 'my', p_data: {} })).data?.items?.length; out.messages = (await db.from('messages').select('id').eq('offer_id', offer)).data?.length ?? -1; return out; }, [A.deal, A.offer]);
  check(`${tag}: прежний сотрудник через прямые запросы больше не получает сделку и переписку`, ['view', 'list', 'step', 'authors'].every(k => lost[k] !== 'ok') && lost.my === 0 && lost.messages === 0, lost);
  await e.evaluate(() => { closeModal(); openNotifications(); }); await S.settle(e, 1800, 500);
  const gone = `${M} article:has-text("Назначение по сделке снято")`;
  check(`${tag}: прежний сотрудник получил уведомление о снятии — без кнопки перехода в закрытую сделку`, await e.locator(gone).count() === 1 && !/Открыть задачу|Открыть переписку/.test(await e.locator(gone).first().innerText()), await modalText(e));
  await reload(u); await openDeal(u, A.deal);
  check(`${tag}: покупатель видит нового ответственного`, (await blockText(u, blockOf(A.deal))).includes(`Твой заказ ведёт ${nameB}`), await blockText(u, blockOf(A.deal)));

  console.log('  — выдача новым ответственным, удаление из команды');
  await reload(b);
  await b.evaluate(id => gimiTeamV120.openDeal(id), A.deal); await S.settle(b, 2200, 500);
  check(`${tag}: новый ответственный с задачей «выдача» видит отметку передачи`, JSON.stringify(await b.locator(`${M} [data-team-step]`).evaluateAll(l => l.map(x => x.dataset.teamStep))) === '["shipped"]', await modalText(b));
  await press(b, `${M} [data-team-step=shipped]`, 400); await press(b, `${M} [data-team-step=shipped]`, 2600);
  check(`${tag}: выдача отмечена, автор события — сотрудник, в истории есть запись`, stage(A.deal) === 'shipped' && one(`select actor_id from hochu_workspace_private.events where deal_id = ${q(A.deal)} and stage = 'shipped'`) === boris.id && count('gimi_v120_private.history', `deal_id = ${q(A.deal)} and kind = 'handed'`) === 1, stage(A.deal));
  check(`${tag}: подтверждение получения остаётся только у покупателя`, !!team(boris, 'step', { deal_id: A.deal, step: 'received', revision: 99 }).error && !!stepAs(boris, A.deal, 'received').error && !!stepAs(owner, A.deal, 'received').error && stage(A.deal) === 'shipped');
  await teamChat(b, 1800);
  check(`${tag}: новый ответственный видит прежнюю переписку сделки`, (await blockText(b, `${M} [data-team-chat-list]`)).includes(msg1) && (await blockText(b, `${M} [data-team-chat-list]`)).includes(reply));
  const back0 = notices(owner, 'Сделка вернулась к тебе');
  const removed = social(owner, 'team_remove', { shop_id: shop, user_id: boris.id });
  check('    (посев) владелец удалил сотрудника из команды', !removed?.error && one(`select status from hochu_social_private.team where shop_id = ${q(shop)} and user_id = ${q(boris.id)}`) === 'removed', removed);
  check(`${tag}: после удаления из команды назначение завершено, владелец получил одно уведомление «Сделка вернулась к тебе»`, active(A.deal) === '' && notices(owner, 'Сделка вернулась к тебе') === back0 + 1 && one(`select end_reason from gimi_v120_private.assignments where deal_id = ${q(A.deal)} and employee_id = ${q(boris.id)}`) === 'left_team');
  if (await b.locator(`${M} [data-team-chat-form]`).isVisible()) { await b.fill(`${M} [data-team-chat-form] [name=body]`, 'Сообщение после удаления').catch(() => {}); await b.locator(`${M} [data-team-chat-form] [type=submit]`).click({ timeout: 2500 }).catch(() => {}); }
  await b.waitForFunction(() => { const f = document.querySelector('.overlay.show .modal [data-team-chat-form]'); return !f || f.hidden; }, null, { timeout: 14000 }).catch(() => {});
  text = await modalText(b);
  check(`${tag}: удалённый сотрудник не может писать, переписка скрыта`, count('public.messages', `offer_id = ${q(A.offer)} and body = 'Сообщение после удаления'`) === 0 && !text.includes(msg1) && /Назначение снято|не назначена|закрыт/.test(text), text);
  const out = await b.evaluate(async ([deal, offer]) => { const o = {}; for (const [key, action, data] of [['view', 'view', { deal_id: deal }], ['list', 'chat_list', { deal_id: deal }], ['get', 'get', { deal_id: deal }]]) { const r = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: data }); o[key] = r.error ? r.error.code : 'ok'; } o.messages = (await db.from('messages').select('id').eq('offer_id', offer)).data?.length ?? -1; return o; }, [A.deal, A.offer]);
  check(`${tag}: удалённый сотрудник через прямые запросы не читает сделку и переписку`, out.view !== 'ok' && out.list !== 'ok' && out.get !== 'ok' && out.messages === 0, out);
  await reload(o);
  await o.evaluate(() => openNotifications()); await S.settle(o, 1800, 500);
  /* Группа событий по желанию свёрнута, когда в ней ничего не ждёт ответа (сообщения уже прочитаны, п. 454): раскрываем. */
  await o.evaluate(() => { for (const d of document.querySelectorAll('#notificationsList details')) d.open = true; });
  const backCard = `${M} article:has-text("Сделка вернулась к тебе")`;
  check(`${tag}: у владельца уведомление «Сделка вернулась к тебе» с переходом в сделку`, await o.locator(backCard).count() >= 1 && /Открыть сделку/.test(await o.locator(backCard).first().innerText()), await modalText(o));
  await press(o, backCard + ' button:has-text("Открыть сделку")', 2600);
  await o.waitForFunction(sel => { const el = document.querySelector(sel); return el && el.dataset.role !== undefined; }, blockOf(A.deal), { timeout: 9000 }).catch(() => {});
  text = await blockText(o, blockOf(A.deal));
  check(`${tag}: уведомление открывает сделку: ответственного нет, сделку ведёт владелец`, /Сделку ведёшь ты/.test(text) && /Назначить сотрудника/.test(text), text || await modalText(o));
  check(`${tag}: в истории видно, что сделка вернулась владельцу`, /больше не в команде\. Сделка вернулась владельцу магазина/.test(await o.evaluate(() => document.querySelector('.overlay.show .modal [data-team-history-v120]')?.textContent || '')));
  await reload(u); await openDeal(u, A.deal);
  check(`${tag}: у покупателя блок «Твой заказ ведёт …» исчез, сделка работает как обычно`, await blockText(u, blockOf(A.deal)) === '' && await u.locator(`${M} #dealFlowPanel button[data-action="deal-step"]`).count() > 0);

  console.log('  — снятие ответственного кнопкой, «Назад», смена аккаунта');
  await press(o, blockOf(A.deal) + ' [data-team-act=assign]', 1400);
  check(`${tag}: удалённого сотрудника больше нет среди кандидатов`, !(await o.locator(`${M} [data-team-form-v120] [name=employee] option`).allInnerTexts()).includes(nameB));
  await press(o, `${M} [data-team-form-v120] [data-team-back]`, 1800);
  check(`${tag}: «Назад» из формы назначения возвращает в окно сделки`, await o.locator(`${M} #dealFlowPanel`).count() === 1 && await o.locator(`${M} [data-team-form-v120]`).count() === 0 && /Сделку ведёшь ты/.test(await blockText(o, blockOf(A.deal))), await modalText(o));
  await press(o, blockOf(A.deal) + ' [data-team-act=assign]', 1400);
  await o.selectOption(`${M} [data-team-form-v120] [name=employee]`, { label: workA });
  await tasksOf(o, A.deal, []);
  await press(o, `${M} [data-team-form-v120] [type=submit]`, 2800);
  text = await blockText(o, blockOf(A.deal));
  check(`${tag}: назначение без отдельных задач возможно`, active(A.deal) === `${anna.id}|` && /без отдельных задач/.test(text), [active(A.deal), text]);
  check(`${tag}: без задачи «переписка» сотрудник не читает и не пишет в диалоге`, !!team(anna, 'chat_list', { deal_id: A.deal }).error && !!team(anna, 'chat_send', { deal_id: A.deal, body: 'x', client_id: '11111111-1111-4111-8111-111111111111' }).error && !team(anna, 'view', { deal_id: A.deal }).error);
  await press(o, blockOf(A.deal) + ' [data-team-act=unassign]', 500);
  check(`${tag}: снятие ответственного просит подтверждение`, /Подтвердить: снять/.test(await blockText(o, blockOf(A.deal))) && active(A.deal) === `${anna.id}|`);
  await press(o, blockOf(A.deal) + ' [data-team-act=unassign]', 2400);
  text = await blockText(o, blockOf(A.deal));
  check(`${tag}: после подтверждения ответственный снят, сделку снова ведёт владелец`, active(A.deal) === '' && /Сделку ведёшь ты/.test(text) && /Ответственный снят/.test(await toastText(o)), [text, await toastText(o)]);
  check(`${tag}: снятый сотрудник сразу теряет доступ`, !!team(anna, 'view', { deal_id: A.deal }).error);
  await shot(o, `${pre}-12-owner-unassigned`, blockOf(A.deal));
  await openDeal(o, P.deal);
  check(`${tag}: владелец магазина не видит чужую сделку частного продавца`, await blockText(o, blockOf(P.deal)) === '' && !(await modalText(o)).includes(P.title));
  const Z = await open(solo), z = await Z.open();
  await openDeal(z, P.deal);
  check(`${tag}: частный продавец без команды видит сделку как раньше — без блока ответственного`, await blockText(z, blockOf(P.deal)) === '' && await z.locator(`${M} #dealFlowPanel button`).count() > 0 && pageErrs(Z).length === 0, await modalText(z));
  await openDeal(o, A.deal);
  const cached = await o.evaluate(id => !!gimiTeamV120.state(id), A.deal);
  await o.evaluate(() => signOut()); await S.settle(o, 1800, 500);
  check(`${tag}: после выхода из аккаунта сохранённые данные о назначениях очищены`, cached && await o.evaluate(id => gimiTeamV120.state(id) === null, A.deal));
  check(`${tag}: ошибок страницы нет`, [O, U, E, N, X, Z].every(st => pageErrs(st).length === 0), [O, U, E, N, X, Z].flatMap(pageErrs).slice(0, 3));
  check(`${tag}: необработанных обращений к серверу нет`, [O, U, E, N, X, Z].every(st => st.unhandled.length === 0), [O, U, E, N, X, Z].flatMap(st => st.unhandled).slice(0, 5));
  for (const st of [O, U, E, N, X, Z]) await st.ctx.close();
}

/* ====================== 2. Сайт без серверной части v120 (откат миграции) ====================== */
async function fallback(browser) {
  console.log('\n=== 2. ОТКАТ: ФУНКЦИИ v120 НА СЕРВЕРЕ НЕТ ===');
  const n = Date.now() % 100000, buyer = S.addUser('fb' + n), seller = S.addUser('fs' + n);
  const D = makeDeal(buyer, seller, `Сделка при откате ${n}`);
  for (const who of [buyer, seller]) {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who });
    await st.ctx.route(RPC, route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_deal_team_v120(p_action, p_data) in the schema cache' }) }));
    const p = await st.open();
    await openDeal(p, D.deal);
    const role = who === buyer ? 'покупатель' : 'продавец';
    check(`откат, ${role}: окно сделки открывается, блока ответственного нет`, await p.locator(`${M} #dealFlowPanel button`).count() > 0 && await blockText(p, blockOf(D.deal)) === '' && (await modalText(p)).length > 40, await modalText(p));
    await openDeal(p, D.deal);
    check(`откат, ${role}: при повторном открытии модуль больше не обращается к отсутствующей функции`, await p.locator(blockOf(D.deal)).count() === 0 && await p.evaluate(() => gimiTeamV120.unavailable === true));
    await p.evaluate(id => openChat(id), D.offer); await S.settle(p, 2000, 500);
    check(`откат, ${role}: обычный диалог работает`, await p.locator(`${M} .chat-composer [name=body]`).count() === 1);
    await p.evaluate(() => { closeModal(); openBusinessHub(); }); await S.settle(p, 2200, 500);
    check(`откат, ${role}: «Мой магазин» открывается без карточки команды`, /Мой магазин/.test(await modalText(p)) && await p.locator(`${M} [data-team-hub-v120]`).count() === 0);
    check(`откат, ${role}: ошибок страницы нет`, pageErrs(st).length === 0, pageErrs(st).slice(0, 2));
    await st.ctx.close();
  }
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер', pre: 'd', desktop: true }].filter(m => process.env.MODE === 'all' || (process.env.MODE || 'm').split(',').includes(m.pre));
    if (ONLY.includes('1')) for (const mode of modes) await flow(browser, mode);
    if (ONLY.includes('2')) await fallback(browser);
  } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
