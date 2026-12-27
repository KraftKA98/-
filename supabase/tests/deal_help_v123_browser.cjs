// ГИММИ v123 в браузере: «Помощь по сделке».
// Кнопками, на изолированном стенде (stand.cjs): телефон 390, 320 и 430 пикселей, компьютер 1440.
// Роли: покупатель, продавец (владелец магазина), назначенный / неназначенный / снятый сотрудник магазина, оператор поддержки, посторонний, гость.
// Запуск из рабочей копии: STAND_DB=gimi_v123 node supabase/tests/deal_help_v123_browser.cjs [папка для скриншотов]   (MODE=m,s,l,d  ONLY=1,2,3,4)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8310), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal', FORM = `${M} [data-help-form-v123]`, CARD = `${M} [data-help-context-v123]`;
const flat = text => String(text || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ');
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText || '').then(flat);
const blockText = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return el && !el.hidden ? el.innerText : ''; }, sel).then(flat);
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name, sel = '') => { if (!SHOTS) return; if (sel) await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
/* Новый аудит, п. 460: блок помощи — в строке «Что-то не так»; нажимаем, раскрыв строку. */
const unfold = (page, selector) => page.locator(selector).first().evaluate(el => { for (let d = el.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) d.open = true; }, null, { timeout: 8000 }).catch(() => {});
const press = async (page, selector, wait = 700) => { await unfold(page, selector); const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const call = (who, name, action, data = {}) => { try { return S.rpc(who, name, { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const help = (who, action, data) => call(who, 'gimi_deal_help_v123', action, data);
const support = (who, action, data) => call(who, 'hochu_service_v30', action, data);
const team = (who, action, data) => call(who, 'gimi_deal_team_v120', action, data);
const social = (who, action, data) => call(who, 'hochu_social_v27', action, data);
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const seedOffer = (who, wish) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, ${q(TERMS)}) returning id`).trim();
const makeDeal = (buyer, seller, title) => { const wish = seedWish(buyer, title), offer = seedOffer(seller, wish); S.rpc(buyer, 'gimi_select_offer_v58', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS }); const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана'); return { wish, offer, deal, title, ref: deal.replace(/-/g, '').slice(0, 8).toUpperCase() }; };
const license = who => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(who.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const makeShop = (who, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(who.id)}, ${q(name)}, ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
const tickets = who => count('hochu_service_private.tickets', `owner_id = ${q(who.id)}`);
const dealTickets = (who, deal) => count('gimi_v123_private.deal_tickets', `owner_id = ${q(who.id)} and deal_id = ${q(deal)}`);
const numberOf = id => 'ГИММИ-' + String(one(`select number from hochu_service_private.tickets where id = ${q(id)}`)).padStart(5, '0');
const lastTicket = (who, deal) => one(`select ticket_id from gimi_v123_private.deal_tickets where owner_id = ${q(who.id)} and deal_id = ${q(deal)} order by created_at desc limit 1`);
const uuid = () => require('crypto').randomUUID();
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await S.settle(page, 1800, 500); };
const slotOf = deal => `${M} [data-deal-help-v123="${deal}"]`;
/* Окно сделки открываем тем же вызовом, что и кнопка «Этапы сделки». */
const openDeal = async (page, deal, expectSlot = true) => {
  await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openDealFlow(id); }, deal);
  await page.waitForSelector(`${M} #dealFlowPanel:not(.loader)`, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => { const row = document.querySelector('.overlay.show #dealFlowPanel [data-deal-row="trouble"]'); if (row) row.open = true; }); // новый аудит, п. 460: помощь — в строке «Что-то не так»
  if (expectSlot) await page.waitForSelector(`${M} #dealFlowPanel [data-deal-help-v123="${deal}"]`, { timeout: 9000 }).catch(() => {});
  await S.settle(page, 900);
};
const openForm = async (page, deal) => { await press(page, `${slotOf(deal)} [data-help-act=open]`, 400); await page.waitForSelector(`${FORM} form, ${FORM} .notice`, { timeout: 12000 }).catch(() => {}); await S.settle(page, 1500, 100); };
const backArrow = async (page, wait = 1800) => { await page.locator(`${M} .modalhead .back-arrow-v50`).first().click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const fits = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show .modal');
  const wide = [...document.querySelectorAll('.overlay.show .modal [data-deal-help-v123], .overlay.show .modal [data-deal-help-v123] *, .overlay.show .modal [data-help-form-v123] *, .overlay.show .modal [data-help-context-v123], .overlay.show .modal [data-help-context-v123] *, .overlay.show .modal .help-label-v123, .overlay.show .modal .support-ticket *')]
    .filter(e => e.offsetParent !== null && !['OPTION', 'BR'].includes(e.tagName) && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (!['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline')))
    .map(e => e.tagName + '.' + String(e.className).slice(0, 40) + ':' + (e.innerText || '').slice(0, 30));
  const low = [...document.querySelectorAll('.overlay.show .modal [data-deal-help-v123] button, .overlay.show .modal [data-help-form-v123] button, .overlay.show .modal [data-help-context-v123] button')].filter(b => b.offsetParent !== null && b.getBoundingClientRect().height < 43.5).map(b => b.innerText.slice(0, 30));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide: wide.slice(0, 6), low };
});
const fitOk = f => f.page && f.modal && !f.wide.length && !f.low.length;
/* Сеть: «запрос не дошёл», «сервер выполнил, но ответ потерялся», «ответ задержался». */
const RPC = '**/rest/v1/rpc/gimi_deal_help_v123';
const argsOf = route => { try { return JSON.parse(route.request().postData() || '{}'); } catch { return {}; } };
const dropOnce = async (page, action) => { let used = false; const handler = async route => { if (used || argsOf(route).p_action !== action) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
const loseAnswerOnce = async (page, st, action) => { let used = false; const handler = async route => { const args = argsOf(route); if (used || args.p_action !== action) return route.fallback(); used = true; try { S.rpc(st.who, 'gimi_deal_help_v123', args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
/* Ответ задержался: запрос выполнен сразу и от имени того, кто его отправил (как на настоящем сервере — по ключу входа в самом запросе), страница получает ответ позже. */
const delay = async (page, st, action, ms) => { const handler = async route => { const args = argsOf(route); if (args.p_action !== action) return route.fallback(); let status = 200, body; try { body = S.rpc(st.who, 'gimi_deal_help_v123', args); } catch (e) { status = e.code === '42501' ? 403 : 400; body = { code: e.code || 'P0001', message: e.message, details: null, hint: null }; } await new Promise(r => setTimeout(r, ms)); await route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }).catch(() => {}); }; await page.route(RPC, handler); return () => page.unroute(RPC, handler); };
const sent = [];   /* что страница отправляла в gimi_deal_help_v123 — для проверки состава запроса */
const spy = async page => { await page.route(RPC, async route => { sent.push(argsOf(route)); await route.fallback(); }); };
const LONG = 'Курьер привёз заказ не в тот день и без документов. ' + 'Оченьдлинноесловобезпробеловдляпроверкипереносапоширине'.repeat(3) + ' Прошу помочь договориться о новой дате.';
const TOPICS = ['Проблема с условиями', 'Доставка или получение', 'Товар или работа не соответствует договорённостям', 'Проблема с участником', 'Техническая ошибка', 'Другое'];
const fill = async (page, topic, text) => { if (topic) await page.selectOption(`${FORM} [name=topic]`, topic); await page.fill(`${FORM} [name=body]`, text); await page.waitForTimeout(150); };

/* ====================== 1. Полный путь: покупатель → оператор → продавец → сотрудник ====================== */
async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  const [buyer, owner, anna, boris, stranger] = ['hb', 'ho', 'ha', 'hc', 'hx'].map(k => S.addUser(k + n));
  const oper = S.addUser('hp' + n, { moderator: true });
  console.log(`\n=== 1. ПОМОЩЬ ПО СДЕЛКЕ · ${tag.toUpperCase()} ===`);
  license(owner); const shopName = 'Техномир ' + n, shop = makeShop(owner, shopName);
  for (const who of [anna, boris]) social(owner, 'team_invite', { shop_id: shop, user_id: who.id, role: 'manager' });
  for (const who of [anna, boris]) social(who, 'team_accept', { shop_id: shop, accept: true });
  const A = makeDeal(buyer, owner, `Ноутбук для работы ${n} Сверхдлинноеназваниебезпробеловдляпроверкипереносапоширинеэкрана`), B = makeDeal(buyer, owner, `Монитор ${n}`);
  team(owner, 'assign', { deal_id: A.deal, employee_id: anna.id, tasks: ['chat'], expected: 0 });
  const plain = uuid(); support(buyer, 'ticket_create', { id: plain, subject: 'Вопрос про профиль', category: 'account', body: 'Не получается поменять город в профиле.' });
  const old = uuid(); support(buyer, 'ticket_create', { id: old, subject: 'Проблема со сделкой', category: 'deal', body: 'Старое обращение по сделке, созданное до обновления.' });
  admin(`update hochu_service_private.tickets set created_at = now() - interval '2 days' where id in (${q(plain)}, ${q(old)})`);   /* только стенд: старые обращения не должны занимать суточный лимит */
  calm();
  const open = who => S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context });

  console.log('  — покупатель: блок в сделке и форма');
  const U = await open(buyer), u = await U.open(); await spy(u);
  await openDeal(u, A.deal);
  let text = await blockText(u, slotOf(A.deal));
  check(`${tag}: в подробной карточке сделки есть блок «Помощь по сделке» с кнопкой`, /Помощь по сделке/.test(text) && await u.locator(`${slotOf(A.deal)} [data-help-act=open]`).count() === 1, text || await modalText(u));
  check(`${tag}: прежняя ссылка «Сообщить о проблеме» в сделке заменена блоком, действия сделки на месте`, await u.locator(`${M} #dealFlowPanel [data-support-v61]`).count() === 0 && await u.locator(`${M} #dealFlowPanel button[data-action="deal-step"]`).count() > 0);
  check(`${tag}: блок помещается по ширине, кнопка не ниже 44 px`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-01-deal-block`, slotOf(A.deal));
  const before = tickets(buyer); sent.length = 0;
  await openForm(u, A.deal);
  text = await blockText(u, FORM);
  const stageLabel = await u.evaluate(() => dealStageLabels.selected || 'selected');
  check(`${tag}: открытие формы ничего не отправляет в поддержку`, tickets(buyer) === before && dealTickets(buyer, A.deal) === 0 && sent.every(a => a.p_action !== 'create'), sent.map(a => a.p_action));
  check(`${tag}: в форму подставлены номер сделки, название, этап, роль и версия сайта`, text.includes('№ ' + A.ref) && text.includes(A.title) && text.includes(stageLabel) && /Твоя роль \/ покупатель/.test(text) && /Версия сайта \/ .*сборка [0-9a-f]{10}/.test(text), text);
  check(`${tag}: форма честно говорит, что переписка, документы, телефон и платёжные сведения не прикладываются`, /Переписка, документы, телефон и платёжные сведения не прикладываются/.test(text));
  const options = await u.locator(`${FORM} [name=topic] option`).allInnerTexts();
  check(`${tag}: шесть тем на выбор и поле описания`, JSON.stringify(options.slice(1)) === JSON.stringify(TOPICS) && options.length === 7 && await u.locator(`${FORM} textarea[name=body]`).count() === 1 && await u.locator(`${FORM} [type=submit]`).innerText() === 'Отправить обращение', options);
  check(`${tag}: форма помещается по ширине`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-02-form`);
  await press(u, `${FORM} [type=submit]`, 400);
  check(`${tag}: без темы форма не отправляется и объясняет почему`, /Выбери тему обращения/.test(await blockText(u, FORM)) && tickets(buyer) === before && sent.every(a => a.p_action !== 'create'), await blockText(u, FORM));
  await fill(u, 'delivery', 'коротко');
  await press(u, `${FORM} [type=submit]`, 400);
  const marks = (await u.locator(`${FORM} .field-error-v54`).allInnerTexts()).filter(Boolean);
  check(`${tag}: слишком короткое описание не отправляется, замечание про тему снято`, JSON.stringify(marks) === '["Опиши, что произошло: не меньше 10 символов"]' && tickets(buyer) === before && sent.every(a => a.p_action !== 'create'), marks);
  await fill(u, '', LONG);
  check(`${tag}: длинный текст без пробелов не растягивает форму`, fitOk(await fits(u)), await fits(u));

  console.log('  — покупатель: обрыв связи, потерянный ответ, повтор');
  let undo = await dropOnce(u, 'create');
  await press(u, `${FORM} [type=submit]`, 1500);
  text = await blockText(u, FORM);
  check(`${tag}: при обрыве связи обращение не создано, текст на месте, есть понятная ошибка и «Повторить отправку»`, /Нет связи с сервером/.test(text) && /Текст сохранён/.test(text) && /Повторить отправку/.test(text) && tickets(buyer) === before && await u.inputValue(`${FORM} [name=body]`) === LONG && await u.inputValue(`${FORM} [name=topic]`) === 'delivery', text);
  await shot(u, `${pre}-03-network-error`, `${FORM} [data-help-error]`);
  await undo();
  await reload(u); await spy(u);
  await openDeal(u, A.deal); await openForm(u, A.deal);
  check(`${tag}: после перезагрузки страницы введённые тема и текст не потеряны`, await u.inputValue(`${FORM} [name=body]`) === LONG && await u.inputValue(`${FORM} [name=topic]`) === 'delivery');
  undo = await loseAnswerOnce(u, U, 'create');
  await press(u, `${FORM} [type=submit]`, 1800);
  check(`${tag}: сервер создал обращение, но ответ потерялся — страница показывает ошибку связи, а не «успех»`, /Нет связи с сервером/.test(await blockText(u, FORM)) && tickets(buyer) === before + 1 && dealTickets(buyer, A.deal) === 1, await blockText(u, FORM));
  await undo(); sent.length = 0;
  await press(u, `${FORM} [type=submit]`, 400);
  await u.waitForSelector(CARD, { timeout: 12000 }).catch(() => {}); await S.settle(u, 500);
  const t1 = lastTicket(buyer, A.deal), num1 = numberOf(t1);
  text = await modalText(u);
  check(`${tag}: повтор после потерянного ответа не создал второе обращение и открыл уже созданное`, tickets(buyer) === before + 1 && dealTickets(buyer, A.deal) === 1 && count('hochu_service_private.replies', `ticket_id = ${q(t1)}`) === 1 && text.includes(num1), text);
  const create = sent.find(a => a.p_action === 'create');
  check(`${tag}: страница передаёт только сделку, тему, текст, версию и метку повтора — без названия, этапа и роли`, !!create && JSON.stringify(Object.keys(create.p_data).sort()) === '["body","deal_id","id","site_version","topic"]' && create.p_data.deal_id === A.deal, create);
  check(`${tag}: к обращению приложен только текст пользователя — без переписки, условий, цены и контактов`, one(`select body from hochu_service_private.replies where ticket_id = ${q(t1)}`) === LONG && !/65000|гарантия год|@test\.local|\+7/.test(text));
  text = await blockText(u, CARD);
  check(`${tag}: в обращении видны сделка, тема, роль, этап и версия сайта`, /Обращение по сделке/.test(text) && text.includes('№ ' + A.ref) && text.includes(A.title) && /Тема \/ Доставка или получение/.test(text) && /Твоя роль \/ покупатель/.test(text) && text.includes('Этап при обращении / ' + stageLabel) && /Версия сайта \/ .*сборка/.test(text) && /Открыть сделку/.test(text), text);
  check(`${tag}: тема обращения в очереди — «Сделка №… · тема», статус «Новое», номер в прежнем виде`, (await modalText(u)).includes(`Сделка ${A.ref} · Доставка или получение`) && /ГИММИ-\d{5}/.test(num1) && one(`select status || '|' || category from hochu_service_private.tickets where id = ${q(t1)}`) === 'new|deal');
  check(`${tag}: обращение со сведениями о сделке помещается по ширине`, fitOk(await fits(u)), await fits(u));
  check(`${tag}: черновик после отправки удалён с устройства`, await u.evaluate(([uid, deal]) => localStorage.getItem('gimi_deal_help_v123:' + uid + ':' + deal) === null, [buyer.id, A.deal]));
  await shot(u, `${pre}-04-ticket-context`, CARD);

  console.log('  — покупатель: «Назад», открытое обращение вместо нового, двойное нажатие');
  await backArrow(u);
  text = await blockText(u, slotOf(A.deal));
  check(`${tag}: «Назад» из обращения возвращает в карточку сделки, в блоке — открытое обращение`, await u.locator(`${M} #dealFlowPanel`).count() === 1 && text.includes(`Открыто обращение ${num1}`) && /Новое/.test(text) && /Открыть обращение/.test(text) && await u.locator(`${slotOf(A.deal)} [data-help-act=open]`).count() === 0, text || await modalText(u));
  check(`${tag}: блок с открытым обращением помещается по ширине`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-05-deal-open-ticket`, slotOf(A.deal));
  await press(u, `${slotOf(A.deal)} [data-help-act=ticket]`, 400);
  await u.waitForSelector(CARD, { timeout: 12000 }).catch(() => {});
  check(`${tag}: кнопка «Открыть обращение» ведёт в то же обращение`, (await modalText(u)).includes(num1) && await u.locator(CARD).count() === 1);
  await backArrow(u);
  check(`${tag}: и «Назад» снова возвращает в сделку`, await u.locator(`${M} #dealFlowPanel ${`[data-deal-help-v123="${A.deal}"]`}`).count() === 1, await modalText(u));
  await u.evaluate(id => gimiDealHelpV123.open(id), A.deal);
  await u.waitForSelector(`${FORM} [data-help-go]`, { timeout: 12000 }).catch(() => {});
  text = await blockText(u, FORM);
  check(`${tag}: повторная «Помощь по сделке» показывает открытое обращение вместо новой формы`, /уже открыто обращение/.test(text) && text.includes(num1) && await u.locator(`${FORM} form`).count() === 0 && tickets(buyer) === before + 1, text);
  check(`${tag}: сообщение об открытом обращении помещается по ширине`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-06-existing`);
  await press(u, `${FORM} [data-help-back]`, 1500);
  check(`${tag}: кнопка «Назад» из этого окна возвращает в сделку`, await u.locator(`${M} #dealFlowPanel`).count() === 1, await modalText(u));
  calm();
  await openDeal(u, B.deal); await openForm(u, B.deal);
  check(`${tag}: в другой сделке форма пустая — черновики раздельные`, await u.inputValue(`${FORM} [name=body]`) === '' && await u.inputValue(`${FORM} [name=topic]`) === '');
  await fill(u, 'terms', 'Продавец изменил условия после выбора предложения.');
  await u.evaluate(sel => { const b = document.querySelector(sel); b.click(); b.click(); b.form.requestSubmit(); }, `${FORM} [type=submit]`);
  await u.waitForSelector(CARD, { timeout: 12000 }).catch(() => {}); await S.settle(u, 600);
  check(`${tag}: двойное нажатие «Отправить» создаёт одно обращение`, dealTickets(buyer, B.deal) === 1 && tickets(buyer) === before + 2 && /Тема \/ Проблема с условиями/.test(await blockText(u, CARD)), [dealTickets(buyer, B.deal), tickets(buyer) - before]);
  const tB = lastTicket(buyer, B.deal);

  console.log('  — покупатель: гонка двух вкладок и обычная поддержка');
  const C = makeDeal(buyer, owner, `Клавиатура ${n}`); calm();
  await openDeal(u, C.deal); await openForm(u, C.deal);
  await fill(u, 'other', 'Первое описание проблемы из первой вкладки.');
  const viaApi = help(buyer, 'create', { deal_id: C.deal, id: uuid(), topic: 'technical', body: 'То же обращение, отправленное с другого устройства.' });
  await press(u, `${FORM} [type=submit]`, 1800);
  text = await blockText(u, FORM);
  check(`${tag}: если обращение по сделке уже создано в другой вкладке, форма показывает его и не создаёт второе`, viaApi.created === true && dealTickets(buyer, C.deal) === 1 && /новое не создано/.test(text) && text.includes(numberOf(viaApi.ticket.id)) && /Открыть обращение/.test(text), text);
  await press(u, `${FORM} [data-help-go]`, 400);
  await u.waitForSelector(CARD, { timeout: 12000 }).catch(() => {});
  check(`${tag}: из этого сообщения открывается существующее обращение`, (await modalText(u)).includes(numberOf(viaApi.ticket.id)) && /Тема \/ Техническая ошибка/.test(await blockText(u, CARD)));
  await u.evaluate(() => { closeModal(); openSupportV30(); });
  await u.waitForSelector(`${M} .help-label-v123`, { timeout: 12000 }).catch(() => {}); await S.settle(u, 1500, 100);
  text = await modalText(u);
  const cards = await u.locator(`${M} article.support-ticket`).evaluateAll(list => list.map(c => ({ text: c.innerText.replace(/\s*\n+\s*/g, ' / '), label: c.querySelector('.help-label-v123')?.innerText || '' })));
  check(`${tag}: в списке «Поддержка» обращения по сделкам подписаны номером и названием сделки, обычные — без подписи`, cards.length === 5 && cards.filter(c => c.label).length === 3 && cards.find(c => c.text.includes(num1)).label.includes(`Сделка № ${A.ref} · «${A.title}»`) && cards.find(c => c.text.includes('Вопрос про профиль')).label === '' && cards.find(c => c.text.includes('Проблема со сделкой')).label === '' && !cards.some(c => /автор:/.test(c.label)), cards);
  check(`${tag}: список обращений помещается по ширине`, fitOk(await fits(u)), await fits(u));
  await shot(u, `${pre}-07-support-list`, `${M} .help-label-v123`);
  await press(u, `${M} article.support-ticket:has-text("Проблема со сделкой") button`, 1800);
  check(`${tag}: старое обращение по сделке (без привязки) открывается как раньше, без блока сделки и без ошибок`, /Старое обращение по сделке/.test(await modalText(u)) && await u.locator(CARD).count() === 0 && pageErrs(U).length === 0, pageErrs(U).slice(0, 2));
  await u.evaluate(() => openSupportCreateV30()); await S.settle(u, 600);
  await u.fill(`${M} form [name=subject]`, 'Обычный вопрос ' + n); await u.fill(`${M} form [name=body]`, 'Обычное обращение работает как прежде.');
  await press(u, `${M} form [type=submit]`, 2200);
  check(`${tag}: обычное обращение создаётся как прежде и не получает блок сделки`, /Обычный вопрос/.test(await modalText(u)) && await u.locator(CARD).count() === 0 && count('hochu_service_private.tickets', `owner_id = ${q(buyer.id)} and subject = ${q('Обычный вопрос ' + n)}`) === 1 && count('gimi_v123_private.deal_tickets', `owner_id = ${q(buyer.id)}`) === 3, await modalText(u));

  console.log('  — оператор поддержки');
  const P = await open(oper), p = await P.open();
  await p.evaluate(() => openSupportV30(true));
  await p.waitForSelector(`${M} .help-label-v123`, { timeout: 12000 }).catch(() => {}); await S.settle(p, 500);
  const queue = await p.locator(`${M} article.support-ticket`).evaluateAll(list => list.map(c => ({ text: c.innerText.replace(/\s*\n+\s*/g, ' / '), label: c.querySelector('.help-label-v123')?.innerText || '' })));
  const mine = queue.find(c => c.text.includes(num1));
  check(`${tag}: в очереди оператор видит номер обращения, статус, сделку, тему и автора`, !!mine && /Новое/.test(mine.text) && mine.text.includes(`Сделка ${A.ref} · Доставка или получение`) && mine.label.includes(`Сделка № ${A.ref}`) && mine.label.includes(`автор: Тест ${buyer.name} (покупатель)`), mine || queue.slice(0, 3));
  check(`${tag}: очередь оператора помещается по ширине`, fitOk(await fits(p)), await fits(p));
  await shot(p, `${pre}-08-queue`, `${M} .help-label-v123`);
  await press(p, `${M} article.support-ticket:has-text("${num1}") button`, 400);
  await p.waitForSelector(CARD, { timeout: 12000 }).catch(() => {}); await S.settle(p, 1500, 100);
  text = await blockText(p, CARD);
  check(`${tag}: в обращении оператор видит связанную сделку, тему, автора с ролью, этапы, участников и версию сайта`, text.includes('№ ' + A.ref) && text.includes(A.title) && /Тема \/ Доставка или получение/.test(text) && text.includes(`Автор / Тест ${buyer.name} · покупатель`) && text.includes('Этап при обращении / ' + stageLabel) && text.includes('Этап сейчас / ' + stageLabel) && text.includes(`покупатель — Тест ${buyer.name}; продавец — Тест ${owner.name}`) && text.includes(A.deal) && /Версия сайта/.test(text) && !/Открыть сделку/.test(text), text);
  check(`${tag}: оператору не показываются цена, условия, телефон и почта участников`, !/65000|гарантия год|@test\.local|\+7/.test(await modalText(p)));
  check(`${tag}: обращение у оператора помещается по ширине`, fitOk(await fits(p)), await fits(p));
  await shot(p, `${pre}-09-operator-ticket`, CARD);
  const notesBefore = count('public.notifications', `recipient_id = ${q(buyer.id)} and title like 'Поддержка%'`);
  await p.fill(`${M} #growthPanel form textarea[name=body]`, 'Здравствуйте! Уточните, пожалуйста, удобную дату.');
  await press(p, `${M} #growthPanel form:has(textarea[name=body]) [type=submit]`, 400);
  await p.waitForFunction(() => /Уточните, пожалуйста/.test(document.querySelector('.overlay.show .modal .support-thread')?.innerText || ''), null, { timeout: 12000 }).catch(() => {});
  await p.waitForSelector(CARD, { timeout: 8000 }).catch(() => {});
  check(`${tag}: переписку с поддержкой можно прокрутить с клавиатуры, у неё есть имя (аудит 116, п. 697)`, await p.evaluate(m => { const t = document.querySelector(m + ' .support-thread'); t.focus(); return document.activeElement === t && t.getAttribute('aria-label') === 'Переписка с поддержкой'; }, '.overlay.show .modal'));
  check(`${tag}: ответ поддержки работает как прежде: статус «Ждём ответа», автор получил уведомление, блок сделки на месте`, one(`select status from hochu_service_private.tickets where id = ${q(t1)}`) === 'waiting' && count('public.notifications', `recipient_id = ${q(buyer.id)} and title like 'Поддержка%'`) === notesBefore + 1 && await p.locator(CARD).count() === 1, await modalText(p));
  await openDeal(u, A.deal);
  text = await blockText(u, slotOf(A.deal));
  check(`${tag}: у покупателя в сделке — то же обращение с новым статусом`, text.includes(`Открыто обращение ${num1}`) && /Ждём ответа/.test(text), text);
  await p.selectOption(`${M} #growthPanel form select[name=status]`, 'resolved');
  await press(p, `${M} #growthPanel form:has(select[name=status]) [type=submit]`, 2200);
  check(`${tag}: оператор перевёл обращение в «Решено»`, one(`select status from hochu_service_private.tickets where id = ${q(t1)}`) === 'resolved' && one(`select is_open::text from gimi_v123_private.deal_tickets where ticket_id = ${q(t1)}`) === 'false');
  await openDeal(u, A.deal);
  text = await blockText(u, slotOf(A.deal));
  check(`${tag}: после решения в сделке снова кнопка «Помощь по сделке»; старое обращение осталось под своим номером`, await u.locator(`${slotOf(A.deal)} [data-help-act=open]`).count() === 1 && !/Открыто обращение/.test(text) && numberOf(t1) === num1, text);
  await p.evaluate(() => openSupportV30(true)); await S.settle(p, 1800, 500);
  await press(p, `${M} article.support-ticket:has-text("Вопрос про профиль") button`, 1800);
  check(`${tag}: обычное обращение у оператора открывается без блока сделки`, /Не получается поменять город/.test(await modalText(p)) && await p.locator(CARD).count() === 0);

  console.log('  — продавец (владелец магазина)');
  const O = await open(owner), o = await O.open();
  await openDeal(o, A.deal);
  text = await blockText(o, slotOf(A.deal));
  check(`${tag}: продавец видит свой блок помощи; чужое обращение покупателя ему не показывается`, await o.locator(`${slotOf(A.deal)} [data-help-act=open]`).count() === 1 && !text.includes('ГИММИ-') && await o.locator(`${M} #dealFlowPanel [data-team-v120]`).count() === 1, text);
  await openForm(o, A.deal);
  text = await blockText(o, FORM);
  check(`${tag}: продавцу в форму подставлена роль «продавец»`, /Твоя роль \/ продавец/.test(text) && text.includes('№ ' + A.ref) && await o.locator(`${FORM} form`).count() === 1 && tickets(owner) === 0, text);
  check(`${tag}: обращение покупателя продавцу недоступно и напрямую`, /Обращение недоступно/.test(support(owner, 'ticket_get', { id: t1 }).error || '') && JSON.stringify(help(owner, 'ticket', { id: t1 })) === '{"deal":null}');
  await backArrow(o);
  check(`${tag}: «Назад» из формы возвращает продавца в сделку`, await o.locator(`${M} #dealFlowPanel`).count() === 1 && tickets(owner) === 0, await modalText(o));

  console.log('  — сотрудники магазина');
  const E = await open(anna), e = await E.open();
  await e.evaluate(id => gimiTeamV120.openDeal(id), A.deal);
  await e.waitForSelector(`${M} [data-team-deal-v120] [data-deal-help-v123] [data-help-act]`, { timeout: 12000 }).catch(() => {}); await S.settle(e, 500);
  text = await blockText(e, slotOf(A.deal));
  check(`${tag}: назначенный сотрудник видит блок помощи в своей карточке сделки`, /Помощь по сделке/.test(text) && await e.locator(`${M} [data-team-deal-v120] ${`[data-deal-help-v123="${A.deal}"]`} [data-help-act=open]`).count() === 1 && !text.includes('ГИММИ-'), text || await modalText(e));
  check(`${tag}: блок в карточке сотрудника помещается по ширине`, fitOk(await fits(e)), await fits(e));
  await shot(e, `${pre}-10-employee-block`, slotOf(A.deal));
  await openForm(e, A.deal);
  text = await blockText(e, FORM);
  check(`${tag}: сотруднику подставлена роль «сотрудник магазина» с названием магазина`, text.includes(`Твоя роль / сотрудник магазина «${shopName}»`) && text.includes('№ ' + A.ref), text);
  await fill(e, 'person', 'Покупатель не выходит на связь третий день.');
  calm();
  await press(e, `${FORM} [type=submit]`, 400);
  await e.waitForSelector(CARD, { timeout: 12000 }).catch(() => {}); await S.settle(e, 1500, 100);
  const tE = lastTicket(anna, A.deal);
  check(`${tag}: сотрудник отправил обращение по назначенной сделке`, !!tE && one(`select role || '|' || shop_name from gimi_v123_private.deal_tickets where ticket_id = ${q(tE)}`) === `employee|${shopName}` && (await blockText(e, CARD)).includes(`Твоя роль / сотрудник магазина «${shopName}»`), await modalText(e));
  await backArrow(e, 2400);
  await e.waitForSelector(`${M} [data-team-deal-v120] [data-deal-help-v123] [data-help-act]`, { timeout: 12000 }).catch(() => {});
  text = await blockText(e, slotOf(A.deal));
  check(`${tag}: «Назад» возвращает сотрудника в карточку сделки, в блоке — его обращение`, await e.locator(`${M} [data-team-deal-v120]`).count() === 1 && text.includes(`Открыто обращение ${numberOf(tE)}`), text || await modalText(e));
  check(`${tag}: владелец магазина обращение сотрудника не видит`, /Обращение недоступно/.test(support(owner, 'ticket_get', { id: tE }).error || '') && help(owner, 'state', { deal_id: A.deal }).open === null);
  await p.evaluate(() => openSupportV30(true)); await p.waitForSelector(`${M} .help-label-v123`, { timeout: 12000 }).catch(() => {}); await S.settle(p, 1500, 100);
  text = await p.locator(`${M} article.support-ticket:has-text("${numberOf(tE)}") .help-label-v123`).innerText().catch(() => '');
  check(`${tag}: оператор видит, что автор — сотрудник магазина`, text.includes(`автор: Тест ${anna.name} (сотрудник магазина «${shopName}»)`), text);
  const N = await open(boris), nb = await N.open();
  await nb.evaluate(id => gimiTeamV120.openDeal(id), A.deal); await S.settle(nb, 2200, 500);
  check(`${tag}: неназначенный сотрудник не видит ни сделку, ни блок помощи`, await nb.locator(`${M} [data-deal-help-v123]`).count() === 0 && !(await modalText(nb)).includes(A.title), await modalText(nb));
  await nb.evaluate(id => gimiDealHelpV123.open(id), A.deal); await S.settle(nb, 1800, 500);
  text = await modalText(nb);
  check(`${tag}: прямое открытие формы неназначенным сотрудником — отказ без сведений о сделке`, /Сделка недоступна/.test(text) && !text.includes(A.title) && !text.includes(A.ref) && await nb.locator(`${FORM} form`).count() === 0 && /Сделка недоступна/.test(help(boris, 'create', { deal_id: A.deal, id: uuid(), topic: 'other', body: 'Попытка обращения без назначения.' }).error || ''), text);
  /* Снятие ответственного, пока у него открыта форма. */
  const D = makeDeal(buyer, owner, `Наушники ${n}`); team(owner, 'assign', { deal_id: D.deal, employee_id: boris.id, tasks: [], expected: 0 }); calm();
  await nb.evaluate(id => { closeModal(); gimiTeamV120.openDeal(id); }, D.deal);
  await nb.waitForSelector(`${slotOf(D.deal)} [data-help-act=open]`, { timeout: 12000 }).catch(() => {});
  await openForm(nb, D.deal);
  await fill(nb, 'other', 'Текст сотрудника, которого сняли со сделки.');
  team(owner, 'unassign', { deal_id: D.deal, expected: Number(one(`select id from gimi_v120_private.assignments where deal_id = ${q(D.deal)} and ended_at is null`)) });
  await press(nb, `${FORM} [type=submit]`, 1800);
  text = await blockText(nb, FORM);
  check(`${tag}: сотрудник, снятый со сделки при открытой форме, получает отказ — обращение не создано, текст не потерян`, /Сделка недоступна/.test(text) && tickets(boris) === 0 && await nb.inputValue(`${FORM} [name=body]`) === 'Текст сотрудника, которого сняли со сделки.', text);
  team(owner, 'unassign', { deal_id: A.deal, expected: Number(one(`select id from gimi_v120_private.assignments where deal_id = ${q(A.deal)} and ended_at is null`)) });
  await e.evaluate(id => { closeModal(); openSupportTicketV30(id); }, tE);
  await e.waitForSelector(CARD, { timeout: 12000 }).catch(() => {}); await S.settle(e, 1500, 100);
  text = await blockText(e, CARD);
  check(`${tag}: снятый сотрудник читает своё прежнее обращение, но не текущий этап и без перехода в сделку`, text.includes('№ ' + A.ref) && !/Этап сейчас/.test(text) && !/Открыть сделку/.test(text) && /Сделка недоступна/.test(help(anna, 'state', { deal_id: A.deal }).error || ''), text);

  console.log('  — посторонний и гость');
  const X = await open(stranger), x = await X.open();
  await openDeal(x, A.deal, false);
  check(`${tag}: посторонний в чужой сделке не видит блок помощи`, await blockText(x, slotOf(A.deal)) === '' && !(await modalText(x)).includes(A.title), await modalText(x));
  await x.evaluate(id => gimiDealHelpV123.open(id), A.deal); await S.settle(x, 1800, 500);
  text = await modalText(x);
  check(`${tag}: прямое открытие формы посторонним — отказ без сведений о сделке`, /Сделка недоступна/.test(text) && !text.includes(A.ref) && !text.includes(A.title) && await x.locator(`${FORM} form`).count() === 0 && await x.locator(`${FORM} [data-help-retry]`).count() === 0, text);
  const direct = await x.evaluate(async ([deal, ticket]) => { const out = []; for (const [action, data] of [['state', { deal_id: deal }], ['create', { deal_id: deal, id: crypto.randomUUID(), topic: 'other', body: 'Прямой вызов без участия в сделке.' }], ['ticket', { id: ticket }], ['labels', { ids: [ticket] }]]) { const { data: r, error } = await db.rpc('gimi_deal_help_v123', { p_action: action, p_data: data }); out.push(error ? 'error:' + error.message : JSON.stringify(r)); } return out; }, [A.deal, t1]);
  check(`${tag}: прямые вызовы постороннего: сделка недоступна, обращение не создано, чужое обращение и подписи пусты`, /Сделка недоступна/.test(direct[0]) && /Сделка недоступна/.test(direct[1]) && direct[2] === '{"deal":null}' && direct[3] === '{"items":[]}' && tickets(stranger) === 0, direct);
  const G = await S.openBrowser(browser, { desktop, origin: ORIGIN, context }), g = await G.open();
  const guestModule = await g.evaluate(() => typeof gimiDealHelpV123); /* 164.3.78: код кабинета гость не скачивает */
  const guestDirect = await g.evaluate(async deal => { const { data, error } = await db.rpc('gimi_deal_help_v123', { p_action: 'state', p_data: { deal_id: deal } }); return error ? 'error:' + error.message : JSON.stringify(data); }, A.deal);
  check(`${tag}: у гостя формы нет и её код не загружен; прямой вызов отклонён`, guestModule === 'undefined' && await g.locator(FORM).count() === 0 && /^error:/.test(guestDirect) && !guestDirect.includes(A.ref), [await modalText(g), guestDirect]);

  check(`${tag}: ошибок страницы нет`, [U, P, O, E, N, X, G].every(st => pageErrs(st).length === 0), [U, P, O, E, N, X, G].flatMap(pageErrs).slice(0, 3));
  check(`${tag}: необработанных обращений к серверу нет`, [U, P, O, E, N, X, G].every(st => st.unhandled.length === 0), [U, P, O, E, N, X, G].flatMap(st => st.unhandled).slice(0, 5));
  check(`${tag}: итог на сервере — ни одного лишнего обращения`, dealTickets(buyer, A.deal) === 1 && dealTickets(buyer, B.deal) === 1 && dealTickets(buyer, C.deal) === 1 && tickets(owner) === 0 && tickets(anna) === 1 && tickets(boris) === 0 && one(`select status from hochu_service_private.tickets where id = ${q(tB)}`) === 'new');
  for (const st of [U, P, O, E, N, X, G]) await st.ctx.close();
}

/* ====================== 2. Смена аккаунта, выход, медленная сеть ====================== */
async function accounts(browser) {
  console.log('\n=== 2. СМЕНА АККАУНТА И МЕДЛЕННАЯ СЕТЬ ===');
  const n = Date.now() % 100000, buyer = S.addUser('sb' + n), seller = S.addUser('ss' + n);
  const A = makeDeal(buyer, seller, `Сделка для смены аккаунта ${n}`); calm();
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), p = await st.open();
  await openDeal(p, A.deal); await openForm(p, A.deal);
  await fill(p, 'mismatch', 'Черновик покупателя, который не должен попасть продавцу.');
  check('черновик покупателя сохранён на устройстве под его аккаунтом', await p.evaluate(([uid, deal]) => /Черновик покупателя/.test(localStorage.getItem('gimi_deal_help_v123:' + uid + ':' + deal) || ''), [buyer.id, A.deal]));
  let undo = await delay(p, st, 'create', 2500);
  await p.locator(`${FORM} [type=submit]`).click();
  await S.settle(p, 1500, 100);
  await p.evaluate(() => signOut()); await S.settle(p, 600);
  await p.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), seller.email);
  await S.settle(p, 3600, 500); await undo();
  const who = await p.evaluate(() => user?.id || null);
  check('после смены аккаунта во время отправки страница принадлежит новому пользователю и не показывает данные прежнего', who === seller.id && !/Черновик покупателя/.test(await p.evaluate(() => document.body.innerText)) && await p.locator(CARD).count() === 0 && pageErrs(st).length === 0, [who, pageErrs(st).slice(0, 2)]);
  check('обращение, отправленное до смены аккаунта, создано один раз и принадлежит покупателю', dealTickets(buyer, A.deal) === 1 && tickets(seller) === 0);
  await openDeal(p, A.deal);
  let text = await blockText(p, slotOf(A.deal));
  check('продавец на том же устройстве видит свой блок без обращения покупателя', await p.locator(`${slotOf(A.deal)} [data-help-act=open]`).count() === 1 && !text.includes('ГИММИ-'), text);
  await openForm(p, A.deal);
  check('и пустую форму: чужой черновик не подставляется', await p.inputValue(`${FORM} [name=body]`) === '' && await p.inputValue(`${FORM} [name=topic]`) === '' && /Твоя роль \/ продавец/.test(await blockText(p, FORM)));
  await fill(p, 'terms', 'Черновик продавца на общем устройстве.');
  /* Медленный ответ о сделке и выход из аккаунта до его прихода. */
  await p.evaluate(() => closeModal());
  undo = await delay(p, st, 'state', 2000);
  await p.evaluate(id => { gimiDealHelpV123.open(id); }, A.deal); await S.settle(p, 1500, 100);
  await p.evaluate(() => signOut()); await S.settle(p, 3200, 500); await undo();
  text = await p.evaluate(() => document.body.innerText);
  check('выход из аккаунта до ответа сервера: форма с данными сделки не появляется', await p.locator(`${FORM} form`).count() === 0 && !text.includes(A.ref) && await p.evaluate(id => gimiDealHelpV123.state(id) === null, A.deal) && pageErrs(st).length === 0, pageErrs(st).slice(0, 2));
  await p.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), buyer.email); await S.settle(p, 2600, 500);
  await openDeal(p, A.deal);
  text = await blockText(p, slotOf(A.deal));
  check('покупатель после возвращения видит своё открытое обращение, а не черновик продавца', /Открыто обращение ГИММИ-\d{5}/.test(text) && await p.evaluate(([uid, deal]) => localStorage.getItem('gimi_deal_help_v123:' + uid + ':' + deal) === null, [buyer.id, A.deal]) && await p.evaluate(([uid, deal]) => /Черновик продавца/.test(localStorage.getItem('gimi_deal_help_v123:' + uid + ':' + deal) || ''), [seller.id, A.deal]), text);
  /* Сервер отвечает ошибкой при загрузке формы: понятное сообщение и «Повторить». */
  const B = makeDeal(buyer, seller, `Вторая сделка ${n}`); calm();
  await openDeal(p, B.deal);
  undo = await dropOnce(p, 'state');
  await press(p, `${slotOf(B.deal)} [data-help-act=open]`, 1500);
  text = await blockText(p, FORM);
  check('обрыв связи при открытии формы: понятное сообщение и кнопка «Повторить»', /Нет связи с сервером/.test(text) && await p.locator(`${FORM} [data-help-retry]`).count() === 1, text);
  await undo();
  await press(p, `${FORM} [data-help-retry]`, 1800);
  check('«Повторить» открывает форму', await p.locator(`${FORM} form`).count() === 1 && (await blockText(p, FORM)).includes('№ ' + B.ref));
  /* Лимит очереди: отказ сервера показан текстом, введённое не теряется. */
  admin(`update hochu_service_private.tickets set created_at = now() where owner_id = ${q(buyer.id)}`);
  for (let i = 0; i < 4; i += 1) { calm(); support(buyer, 'ticket_create', { id: uuid(), subject: 'Обращение для лимита ' + i, category: 'other', body: 'Заполняем суточный лимит обращений.' }); }
  calm();
  await fill(p, 'technical', 'Шестое обращение за сутки не должно создаться.');
  await press(p, `${FORM} [type=submit]`, 1800);
  text = await blockText(p, FORM);
  check('суточный лимит очереди действует и для помощи по сделке: отказ показан, текст сохранён', /До 5 обращений за сутки/.test(text) && dealTickets(buyer, B.deal) === 0 && await p.inputValue(`${FORM} [name=body]`) === 'Шестое обращение за сутки не должно создаться.' && tickets(buyer) === 5, [text, tickets(buyer)]);
  check('ошибок страницы нет', pageErrs(st).length === 0, pageErrs(st).slice(0, 3));
  await st.ctx.close();
}

/* ====================== 3. Сайт без серверной части v123 (до установки или после отката) ====================== */
async function fallback(browser) {
  console.log('\n=== 3. СЕРВЕРНОЙ ЧАСТИ v123 НЕТ ===');
  const n = Date.now() % 100000, buyer = S.addUser('fb' + n), seller = S.addUser('fs' + n);
  const D = makeDeal(buyer, seller, `Сделка без серверной части ${n}`);
  const plain = uuid(); support(buyer, 'ticket_create', { id: plain, subject: 'Вопрос до обновления', category: 'deal', body: 'Обращение, созданное до обновления.' }); calm();
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
  await st.ctx.route(RPC, route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_deal_help_v123(p_action, p_data) in the schema cache' }) }));
  const p = await st.open();
  await openDeal(p, D.deal, false); await S.settle(p, 800);
  check('окно сделки открывается, блока помощи нет, возвращена прежняя ссылка «Сообщить о проблеме»', await p.locator(`${M} #dealFlowPanel button`).count() > 0 && await p.locator(`${M} [data-deal-help-v123]`).count() === 0 && await p.locator(`${M} #dealFlowPanel [data-support-v61]`).count() === 1, await modalText(p));
  await openDeal(p, D.deal, false);
  check('при повторном открытии модуль больше не обращается к отсутствующей функции, прежняя ссылка на месте', await p.evaluate(() => gimiDealHelpV123.unavailable === true) && await p.locator(`${M} [data-deal-help-v123]`).count() === 0 && await p.locator(`${M} #dealFlowPanel [data-support-v61]`).count() === 1);
  await p.evaluate(() => { closeModal(); openSupportV30(); }); await S.settle(p, 1800, 500);
  check('список обращений работает как прежде', /Вопрос до обновления/.test(await modalText(p)) && await p.locator(`${M} .help-label-v123`).count() === 0);
  await press(p, `${M} article.support-ticket button`, 1800);
  check('обращение открывается как прежде', /Обращение, созданное до обновления/.test(await modalText(p)) && await p.locator(CARD).count() === 0);
  check('ошибок страницы нет', pageErrs(st).length === 0, pageErrs(st).slice(0, 2));
  await st.ctx.close();
}

/* ====================== 4. Соседние части карточки сделки не задеты ====================== */
async function neighbours(browser) {
  console.log('\n=== 4. КАРТОЧКА СДЕЛКИ: СОСЕДНИЕ БЛОКИ ===');
  const n = Date.now() % 100000, buyer = S.addUser('nb' + n), seller = S.addUser('ns' + n);
  const D = makeDeal(buyer, seller, `Сделка с этапами ${n}`); calm();
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), p = await st.open();
  await openDeal(p, D.deal);
  /* Новый аудит, п. 460: помощь — в последней строке «Что-то не так», между спором и отменой; этапы и история — выше. */
  const order = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal #dealFlowPanel > *')].map(e => e.dataset.dealRow || e.className || e.tagName.toLowerCase()));
  const inside = await p.evaluate(() => [...document.querySelector('.overlay.show #dealFlowPanel [data-deal-row="trouble"]').children].map(e => e.dataset.dealHelpV123 !== undefined ? 'help' : e.dataset.action || e.tagName.toLowerCase()));
  check('блок помощи стоит в строке «Что-то не так» и не вытесняет этапы и историю', order.filter(x => x !== 'team-v120').join() === 'g-deal-thing,deal-next-v36,terms,handover,docs,history,trouble' && inside.join() === 'summary,deal-case,help,deal-no', [order, inside]);
  const stepButton = `${M} #dealFlowPanel button[data-action="deal-step"]`;
  const had = await p.locator(stepButton).count();
  if (had) { await press(p, stepButton, 2600); }
  // v122: перед подтверждением условий открывается сводка — подтверждаем её главной кнопкой (без v122 строка ничего не делает)
  if (await p.locator('[data-terms-agree-confirm-v122]').count()) await press(p, '[data-terms-agree-confirm-v122]', 2600);
  check('после шага сделки карточка перерисована, блок помощи остался один', had > 0 && await p.locator(`${M} #dealFlowPanel [data-deal-help-v123]`).count() === 1 && await p.locator(`${M} #dealFlowPanel [data-support-v61]`).count() === 0, [had, await modalText(p)]);
  await openForm(p, D.deal);
  check('в форме показан текущий этап сделки, взятый с сервера', (await blockText(p, FORM)).includes('Этап / ' + await p.evaluate(id => dealStageLabels[gimiDealHelpV123.state(id).deal.stage], D.deal)) && one(`select stage from hochu_workspace_private.flow where deal_id = ${q(D.deal)}`) === await p.evaluate(id => gimiDealHelpV123.state(id).deal.stage, D.deal));
  await p.locator(`${M} .close`).first().click(); await S.settle(p, 600);
  check('закрытие формы крестиком ничего не отправляет', tickets(buyer) === 0 && await p.locator('.overlay.show').count() === 0);
  check('ошибок страницы нет', pageErrs(st).length === 0, pageErrs(st).slice(0, 2));
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    const modes = [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'телефон 430', pre: 'l', context: { viewport: { width: 430, height: 932 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }].filter(m => process.env.MODE === 'all' || (process.env.MODE || 'm').split(',').includes(m.pre));
    if (ONLY.includes('1')) for (const mode of modes) await flow(browser, mode);
    if (ONLY.includes('2')) await accounts(browser);
    if (ONLY.includes('3')) await fallback(browser);
    if (ONLY.includes('4')) await neighbours(browser);
  } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
