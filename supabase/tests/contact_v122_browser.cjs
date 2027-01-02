// ГИММИ v122 в браузере: одна кнопка «Связаться» с компактным меню (написать, позвонить через сайт, позвонить по телефону).
// Кнопками, на изолированном стенде (stand.cjs). Браузер — только Chromium (WebKit/Safari на стенде нет).
// Роли: покупатель, продавец, посторонний, гость, сотрудник магазина, ограниченный аккаунт, заблокированная пара.
// Запуск (из рабочей копии): STAND_DB=gimi_v122a MODE=m node supabase/tests/contact_v122_browser.cjs [папка для скриншотов]
//   MODE: m — телефон 390, s — 320×568, l — 430×932, d — компьютер 1440. ONLY=1,2,3,4,5 — разделы.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const MODES = { m: { tag: 'телефон 390', pre: 'm', port: 8910 }, s: { tag: 'телефон 320', pre: 's', port: 8911, context: { viewport: { width: 320, height: 568 } } }, l: { tag: 'телефон 430', pre: 'l', port: 8912, context: { viewport: { width: 430, height: 932 } } }, d: { tag: 'компьютер', pre: 'd', port: 8913, desktop: true } };
const mode = MODES[process.env.MODE || 'm']; if (!mode) throw Error('MODE: m | s | l | d');
const PORT = Number(process.env.PORT || mode.port), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4,5').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + mode.tag + ': ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal', POP = '.contact-pop-v122', T = '[data-contact-v122]';
const NUMBER = '+79995550142', DIGITS = '9995550142';
const flat = text => String(text || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ');
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText || '').then(flat);
const menuText = page => page.evaluate(() => document.querySelector('.contact-pop-v122')?.innerText || '').then(flat);
const row = (page, way) => page.evaluate(w => document.querySelector(`.contact-pop-v122 [data-contact-act-v122="${w}"], .contact-pop-v122 [data-contact-off-v122="${w}"]`)?.innerText || '', way).then(flat);
const can = (page, way) => page.locator(`${POP} [data-contact-act-v122="${way}"]`).count().then(n => n === 1);
const shot = async (page, name) => { if (!SHOTS) return; await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, `${mode.pre}-${name}.png`) }); };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
const until = async (page, fn, arg, ms = 9000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const call = (who, name, action, data = {}) => { try { return S.rpc(who, name, { p_action: action, p_data: data }); } catch (e) { return { error: e.message, code: e.code }; } };
const seedWish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен новый, с гарантией и чеком', 'Электроника', 'Екатеринбург', 70000) returning id`).trim(); };
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const seedOffer = (who, wish) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, 65000, ${q(TERMS)}) returning id`).trim();
const makeDeal = (buyer, seller, title) => { const wish = seedWish(buyer, title), offer = seedOffer(seller, wish); S.rpc(buyer, 'stand_select_offer', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS }); const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана'); return { wish, offer, deal, title }; };
const chats = (a, b) => count('public.hochu_direct_chats_v237', `user_low = least(${q(a.id)}::uuid, ${q(b.id)}::uuid) and user_high = greatest(${q(a.id)}::uuid, ${q(b.id)}::uuid)`);
const chatId = (a, b) => one(`select id from public.hochu_direct_chats_v237 where user_low = least(${q(a.id)}::uuid, ${q(b.id)}::uuid) and user_high = greatest(${q(a.id)}::uuid, ${q(b.id)}::uuid)`);
const block = (a, b) => admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(a.id)}, ${q(b.id)}) on conflict do nothing`);
const unblock = (a, b) => admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(a.id)} and other_id = ${q(b.id)}`);
const endCalls = () => admin(`update hochu_calls_private.calls set state = 'ended', ended_at = clock_timestamp() where state in ('ringing', 'accepted'); delete from hochu_calls_private.slots`);
const forgetCalls = who => admin(`delete from hochu_calls_private.calls where caller_id = ${q(who.id)}`);
const license = who => admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(who.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
const makeShop = (who, name) => admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(who.id)}, ${q(name)}, ${q('https://example.test/' + Date.now())}, 'Екатеринбург') returning id`);
const login = async (page, who) => { await page.fill('.overlay.show input[name=email]', who.email); await page.fill('.overlay.show input[name=password]', 'secret-password'); await page.click('.overlay.show button[type=submit][value=login]'); };
const view = (page, code, arg) => page.evaluate(([c, a]) => { if (document.querySelector('.overlay.show')) closeModal(); window[c](a); }, [code, arg]);
/* Карточки открываем теми же вызовами, что и нажатие на карточку в ленте. */
const openWish = async (page, id) => { await view(page, 'showRequest', id); await S.settle(page, 1500, 500); };
const openDeal = async (page, id) => { await view(page, 'openDealFlow', id); await page.waitForSelector(`${M} #dealFlowPanel:not(.loader)`, { timeout: 15000 }).catch(() => {}); await S.settle(page, 1500, 500); };
/* Новый аудит, п. 460: в сделке один вход в переписку — кнопка «Чат»; меню «Связаться» (звонок, номер) — в шапке переписки. */
const openDealChat = async (page, d) => { await openDeal(page, d.deal); await page.click(`${M} #dealFlowPanel .deal-next-v36 [data-action="deal-chat"]`, { timeout: 8000 }); await page.waitForSelector(`${M} #chatMessages[data-offer-id="${d.offer}"]`, { timeout: 15000 }).catch(() => {}); await S.settle(page, 1500, 500); };
/* Кнопка «Связаться»: первая видимая в открытом окне (или на странице) с нужной карточкой. */
const trigger = (page, key, scope = M) => page.locator(`${scope} ${T}[data-contact-v122^="${key}"]:visible`).first();
const openMenu = async (page, key, scope = M) => {
  if (scope === M && key.startsWith('offer:') && !await trigger(page, key, scope).count()) { // «Комната сделки» (161): карточка в листе
    await S.showOffer(page, key.slice(6));
  }
  if (scope === M && !await trigger(page, key, scope).count()) { await page.evaluate(k => { for (let d = document.querySelector('.overlay.show .modal [data-contact-v122^="' + k + '"]')?.closest('details:not([open])'); d; d = d.parentElement.closest('details:not([open])')) d.open = true; }, key); /* кнопка — в меню «⋯» */ await S.settle(page, 1500, 100); }
  const button = trigger(page, key, scope); await button.scrollIntoViewIfNeeded().catch(() => {}); await button.click({ timeout: 8000 });
  await until(page, () => { const m = document.querySelector('.contact-pop-v122 [role=menu]'); return m && !m.hasAttribute('aria-busy') && m.querySelector('[role=menuitem]'); });
  await S.settle(page, 1500, 100);
};
const closeMenu = async page => { if (await page.locator(POP).count()) { await page.keyboard.press('Escape'); await S.settle(page, 1500, 100); } };
const act = async (page, way, wait = 1500) => { await page.locator(`${POP} [data-contact-act-v122="${way}"]`).click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const step = async (page, name, wait = 1500) => { await page.locator(`${POP} [data-contact-step-v122="${name}"]`).click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const fits = page => page.evaluate(() => {
  const pop = document.querySelector('.contact-pop-v122'), box = pop?.getBoundingClientRect();
  const wide = [...document.querySelectorAll('.contact-pop-v122 *, [data-contact-v122]')].filter(e => e.offsetParent !== null && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).map(e => e.tagName + ':' + (e.innerText || '').slice(0, 30));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, menu: !box || (box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1), wide: wide.slice(0, 5), box: box ? [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom), innerWidth, innerHeight] : null };
});
const fitOk = f => f.page && f.menu && !f.wide.length;
/* Окно (карточка, переписка) не прокручивается по горизонтали. */
const modalFit = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return !!m && m.scrollWidth <= m.clientWidth + 1; });
/* Номер телефона: где он есть на странице и в хранилищах устройства. */
const numberSeen = page => page.evaluate(async digits => {
  const html = document.documentElement.outerHTML, inMenu = (document.querySelector('.contact-wrap-v122')?.outerHTML || '');
  const store = s => { let out = ''; try { for (let i = 0; i < s.length; i += 1) out += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; } catch {} return out; };
  let cached = false; try { for (const name of await caches.keys()) { const cache = await caches.open(name); for (const req of await cache.keys()) { const res = await cache.match(req); if (req.url.includes(digits) || (await res.clone().text()).includes(digits)) cached = true; } } } catch {}
  let idb = 0; try { idb = (await indexedDB.databases()).length; } catch {}
  return { html: html.split(digits).length - 1, menu: inMenu.split(digits).length - 1, local: store(localStorage).includes(digits), session: store(sessionStorage).includes(digits), cached, cookie: document.cookie.includes(digits), idb };
}, DIGITS);
/* Сеть: «запрос не дошёл» и «сервер выполнил, но ответ потерялся». */
const rpcUrl = name => '**/rest/v1/rpc/' + name;
const dropOnce = async (page, name, match = () => true) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || !match(args)) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };
const loseAnswerOnce = async (page, st, name) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used) return route.fallback(); used = true; try { S.rpc(st.who, name, args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };
/* Серверная часть подготовки звонка на стенде не развёрнута: отдаём пустой список серверов, соединение идёт напрямую. */
const iceStub = page => page.route('**/functions/v1/hochu-call-ice-v38', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ iceServers: [] }) }));
const open = (browser, who, extra = {}) => S.openBrowser(browser, { desktop: !!mode.desktop, origin: ORIGIN, startAs: who, context: mode.context || {}, ...extra });
const phone = !mode.desktop;

/* ====================== 1. Покупатель и продавец: предложение, сделка, желание, профиль, чат, звонок ====================== */
async function pair(browser) {
  const n = Date.now() % 100000;
  const [buyer, seller, stranger] = ['cb', 'cs', 'cx'].map(k => S.addUser(k + n));
  console.log(`\n=== 1. ПОКУПАТЕЛЬ И ПРОДАВЕЦ · ${mode.tag.toUpperCase()} ===`);
  const W = seedWish(buyer, `Ноутбук для учёбы ${n}`), O = seedOffer(seller, W), A = makeDeal(buyer, seller, `Телефон в подарок ${n}`);
  call(seller, 'hochu_phone_v39', 'save', { phone: NUMBER, hidden: true });
  const B = await open(browser, buyer), b = await B.open(), SL = await open(browser, seller), s = await SL.open();
  await iceStub(b); await iceStub(s);

  console.log('  — покупатель: карточка предложения');
  await openWish(b, W);
  await b.evaluate(() => { const d = document.querySelector('.overlay.show article.detailed-offer details.card-menu-v34'); if (d) d.open = true; });
  await S.settle(b, 1500, 100);
  let info = await b.evaluate(() => [...document.querySelectorAll('.overlay.show article.detailed-offer [data-contact-v122]')].map(e => ({ t: e.innerText.trim(), pop: e.getAttribute('aria-haspopup'), exp: e.getAttribute('aria-expanded'), on: e.getAttribute('data-on-click') || '' })));
  check('в карточке предложения действие связи — кнопка «Связаться» с признаками меню', info.length >= 1 && info.every(x => /Связаться/.test(x.t) && x.pop === 'menu' && x.exp === 'false') && !/Переписка|Открыть чат/.test(info.map(x => x.t).join()), info);
  await openMenu(b, 'offer:' + O);
  let text = await menuText(b);
  check('меню: написать сообщение, позвонить через сайт; скрытый телефон не предлагается и объяснён', await can(b, 'message') && await can(b, 'call') && !await can(b, 'phone') && /скрыл номер/.test(await row(b, 'phone')) && text.includes('Тест ' + seller.name), text);
  check('кнопка отмечена раскрытой и связана с меню', await trigger(b, 'offer:' + O).getAttribute('aria-expanded') === 'true' && await trigger(b, 'offer:' + O).getAttribute('aria-controls') === 'contactMenuV122');
  check('скрытого номера нет ни в HTML страницы, ни в хранилищах', await numberSeen(b).then(x => x.html === 0 && !x.local && !x.session && !x.cached), await numberSeen(b));
  check('меню и кнопка помещаются по ширине и высоте', fitOk(await fits(b)), await fits(b));
  await shot(b, '01-offer-menu');
  await act(b, 'message', 1800);
  check('«Написать сообщение» открывает переписку по этому предложению', await b.locator(`${M} #chatMessages[data-offer-id="${O}"]`).count() === 1 && await b.locator(POP).count() === 0, await modalText(b));
  info = await b.evaluate(() => ({ old: document.querySelectorAll('.overlay.show .call-button-v38, .overlay.show #callChoiceV40, .overlay.show #phoneContactV39').length, head: document.querySelector('.overlay.show .chat-thread-heading-v36 [data-contact-v122]')?.innerText.trim() }));
  check('в шапке переписки — та же кнопка «Связаться» вместо отдельных значка и панели звонка', info.old === 0 && /Связаться/.test(info.head || ''), info);
  await openMenu(b, 'offer:' + O);
  check('меню в шапке переписки помещается', fitOk(await fits(b)), await fits(b));
  check('окно переписки с кнопкой «Связаться» в шапке не шире экрана', await modalFit(b), await b.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return [m.scrollWidth, m.clientWidth]; }));
  await shot(b, '02-chat-menu');
  await act(b, 'message', 500);
  check('в открытой переписке «Написать сообщение» ставит курсор в поле сообщения', await b.evaluate(() => document.activeElement?.matches('.overlay.show .chat-composer textarea')));
  const before = count('public.messages', `offer_id = ${q(O)}`);
  calm();
  await b.fill(`${M} .chat-composer textarea`, 'Здравствуйте! Есть ли гарантия?'); await b.locator(`${M} .chat-composer button[aria-label="Отправить сообщение"]`).click(); await S.settle(b, 1800, 500);
  check('отправка сообщений внутри переписки работает как раньше', count('public.messages', `offer_id = ${q(O)} and sender_id = ${q(buyer.id)}`) === before + 1 && /Есть ли гарантия/.test(await modalText(b)));
  await b.locator(`${M} .back-arrow-v50`).click(); await S.settle(b, 1200, 500);
  check('стрелка «назад» из переписки возвращает в карточку желания', (await modalText(b)).includes(`Ноутбук для учёбы ${n}`) && await b.locator(`${M} #chatMessages`).count() === 0, await modalText(b));

  console.log('  — покупатель: карточка сделки, телефон');
  await openDeal(b, A.deal);
  info = await b.evaluate(() => ({ chat: [...document.querySelectorAll('.overlay.show #dealFlowPanel button')].filter(e => e.checkVisibility() && /чат|переписк|связаться|написать/i.test(e.textContent)).map(e => e.textContent.trim()), menu: document.querySelectorAll('.overlay.show #dealFlowPanel [data-contact-v122]').length }));
  check('в сделке один вход в переписку — кнопка «Чат»; меню «Связаться» — в шапке переписки (новый аудит, п. 460)', info.chat.join('|') === 'Чат' && info.menu === 0, info);
  await openDealChat(b, A);
  await openMenu(b, 'offer:' + A.offer);
  check('сделка: скрытый телефон — причина вместо действия, номера на странице нет', !await can(b, 'phone') && /скрыл номер/.test(await row(b, 'phone')) && (await numberSeen(b)).html === 0, await menuText(b));
  await closeMenu(b);
  call(seller, 'hochu_phone_v39', 'save', { phone: NUMBER, hidden: false });
  await openMenu(b, 'offer:' + A.offer);
  let seen = await numberSeen(b);
  check('доступный телефон: действие предлагается, но до выбора номера нет ни в HTML, ни в хранилищах', await can(b, 'phone') && seen.html === 0 && !seen.local && !seen.session && !seen.cached, [await menuText(b), seen]);
  let undo = await dropOnce(b, 'hochu_phone_v39');
  await act(b, 'phone', 1200);
  check('обрыв связи при запросе номера: понятное сообщение, номер не показан', /Нет связи с сервером/.test(await menuText(b)) && (await numberSeen(b)).html === 0 && await can(b, 'phone'), await menuText(b));
  await undo();
  await act(b, 'phone', 1200);
  seen = await numberSeen(b);
  check('после явного выбора номер показан ссылкой для звонка только внутри меню', await b.locator(`${POP} a[href="tel:${NUMBER}"]`).count() === 1 && seen.html > 0 && seen.html === seen.menu && !seen.local && !seen.session && !seen.cached && !seen.cookie, seen);
  check('меню с номером помещается', fitOk(await fits(b)), await fits(b));
  await shot(b, '03-deal-phone');
  await b.keyboard.press('Escape'); await S.settle(b, 1500, 100);
  seen = await numberSeen(b);
  check('после закрытия меню номера нет в HTML и хранилищах, фокус вернулся на кнопку', await b.locator(POP).count() === 0 && seen.html === 0 && !seen.local && !seen.session && !seen.cached && await b.evaluate(() => document.activeElement?.hasAttribute('data-contact-v122')), seen);
  await openMenu(b, 'offer:' + A.offer);
  check('при повторном открытии номер снова не подставлен — только действие', await can(b, 'phone') && (await numberSeen(b)).html === 0);
  await closeMenu(b);

  console.log('  — звонок через сайт и управление активным звонком');
  calm(); endCalls(); forgetCalls(buyer);
  await openMenu(b, 'offer:' + A.offer);
  const from = await b.evaluate(() => viewCurrentV50?.key);
  await act(b, 'call', 800);
  /* 158: перед первым звонком — предупреждение, что собеседнику может стать известен IP-адрес. */
  check('перед первым звонком — предупреждение об IP-адресе и согласие', /Перед первым звонком/.test(await modalText(b)) && /IP-адрес/.test(await modalText(b)), await modalText(b));
  await b.locator(`${M} [data-action="call-informed"]`).click({ timeout: 8000 }); await S.settle(b, 2500, 500);
  const ringing = await until(b, () => /Вызываем|Соединяем/.test(document.getElementById('callPanelV38')?.innerText || ''), null, 12000);
  check('«Позвонить через сайт» начинает звонок: панель звонка открыта, на сервере один вызов по этой переписке', ringing && count('hochu_calls_private.calls', `caller_id = ${q(buyer.id)} and callee_id = ${q(seller.id)} and kind = 'offer' and context_id = ${q(A.offer)} and state = 'ringing'`) === 1 && await b.locator(POP).count() === 0, [await b.evaluate(() => document.getElementById('callPanelV38')?.innerText || document.getElementById('toast')?.innerText), B.errors.slice(-3)]);
  await shot(b, '04-call-panel');
  check('после предупреждения открыто то же окно, из которого звонили', await until(b, k => document.getElementById('overlay').classList.contains('show') && viewCurrentV50?.key === k, from, 9000), [from, await b.evaluate(() => viewCurrentV50?.key)]);
  if (ringing) {
    await openMenu(b, 'offer:' + A.offer);
    check('во время звонка меню объясняет, что линия занята, и предлагает показать текущий звонок', !await can(b, 'call') && /уже в звонке/.test(await row(b, 'call')) && await b.locator(`${POP} [data-contact-step-v122="panel"]`).count() === 1 && await can(b, 'message'), await menuText(b));
    await closeMenu(b);
    const incoming = await until(s, () => /Входящий звонок/.test(document.getElementById('callPanelV38')?.innerText || ''), null, 22000); // без Realtime вызов находит проверка раз в 15 секунд
    check('собеседник видит входящий звонок с кнопками «Принять» и «Отклонить»', incoming && await s.locator('#callPanelV38 button', { hasText: 'Принять' }).count() === 1 && await s.locator('#callPanelV38 button', { hasText: 'Отклонить' }).count() === 1, await s.evaluate(() => document.getElementById('callPanelV38')?.innerText));
    if (incoming) {
      await s.locator('#callPanelV38 button', { hasText: 'Принять' }).click();
      const talking = await until(b, () => /Разговор/.test(document.getElementById('callPanelV38')?.innerText || ''), null, 20000);
      check('после «Принять» звонок соединяется у обоих (микрофон имитируется браузером)', talking && await until(s, () => /Разговор/.test(document.getElementById('callPanelV38')?.innerText || ''), null, 8000), [await b.evaluate(() => document.getElementById('callPanelV38')?.innerText), await s.evaluate(() => document.getElementById('callPanelV38')?.innerText || document.getElementById('toast')?.innerText)]);
      const mute = b.locator('#callPanelV38 [data-action="call-mute"]');
      if (await mute.count()) { await mute.click(); await S.settle(b, 1500, 100); }
      check('управление активным звонком сохранено: микрофон выключается кнопкой панели', await b.evaluate(() => document.querySelector('#callPanelV38 [data-action="call-mute"]')?.getAttribute('aria-pressed')) === 'true');
      await b.locator('#callPanelV38 button', { hasText: 'Завершить' }).click(); await S.settle(b, 1500, 500);
      check('«Завершить» закрывает панель и завершает вызов на сервере', await b.locator('#callPanelV38').count() === 0 && count('hochu_calls_private.calls', `caller_id = ${q(buyer.id)} and state in ('ringing', 'accepted')`) === 0);
      await until(s, () => !document.getElementById('callPanelV38'), null, 9000);
    }
  }
  endCalls(); calm();
  await openMenu(b, 'offer:' + A.offer);
  check('после завершения звонок снова доступен', await can(b, 'call'), await menuText(b));
  await closeMenu(b);

  console.log('  — продавец: желание, сделка, профиль покупателя, личный чат');
  await openWish(s, W);
  info = await s.evaluate(() => ({ contact: [...document.querySelectorAll('.overlay.show .request-actions-v49 [data-contact-v122]')].map(e => e.innerText.trim() + '|' + e.dataset.contactV122.split(':')[0] + '|' + (e.getAttribute('aria-label') || '')), old: /Чат с покупателем/.test(document.querySelector('.overlay.show .request-actions-v49')?.innerText || '') }));
  check('в карточке желания у продавца «Чат с покупателем» стал кнопкой «Написать покупателю»', info.contact.length === 1 && /^Написать покупателю\|request\|/.test(info.contact[0]) && !info.old, info);
  /* Главный шаг у продавца — «Открыть переписку»: вторая такая же кнопка ниже скрыта (screens-v159.css). */
  const step1 = s.locator(S.wishAction('.next-step-v58 [data-state-action-v121^="chat:"]')).first();
  check('пока главный шаг — «Открыть переписку», кнопка «Связаться» его не повторяет', await step1.isVisible() && !await trigger(s, 'request:' + W).count());
  await step1.click(); await S.settle(s, 1800, 500);
  check('связь с покупателем из желания открывает существующую переписку по предложению, личный чат не создаётся', await s.locator(`${M} #chatMessages[data-offer-id="${O}"]`).count() === 1 && chats(seller, buyer) === 0 && /Есть ли гарантия/.test(await modalText(s)));
  await openDealChat(s, A);
  await openMenu(s, 'offer:' + A.offer);
  check('продавец в сделке: собеседник — покупатель; номер покупатель не указал — причина названа', (await menuText(s)).includes('Тест ' + buyer.name) && await can(s, 'message') && await can(s, 'call') && /не указал номер/.test(await row(s, 'phone')), await menuText(s));
  await closeMenu(s);
  await view(s, 'openUserPage', buyer.id); await S.settle(s, 1800, 500);
  info = await s.evaluate(() => [...document.querySelectorAll('.overlay.show [data-contact-v122]')].map(e => e.innerText.trim() + '|' + e.dataset.contactV122.split(':')[0]));
  check('на странице пользователя «Написать пользователю» стал кнопкой «Связаться»', info.length === 1 && /^Связаться\|user$/.test(info[0]) && !/Написать пользователю/.test(await modalText(s)), info);
  await openMenu(s, 'user:' + buyer.id);
  text = await menuText(s);
  check('диалога ещё нет: написать можно (новый диалог), звонок и телефон — после начала переписки', await can(s, 'message') && /новый личный диалог/.test(text) && !await can(s, 'call') && /участникам переписки/.test(await row(s, 'call')) && !await can(s, 'phone') && /участникам переписки/.test(await row(s, 'phone')), text);
  check('меню на странице пользователя помещается', fitOk(await fits(s)), await fits(s));
  await shot(s, '05-user-menu');
  await s.locator(`${POP} [data-contact-act-v122="message"]`).dblclick(); await S.settle(s, 2500, 500);
  const chat = chatId(seller, buyer);
  check('двойное нажатие «Написать сообщение» создаёт один личный диалог и открывает его', chats(seller, buyer) === 1 && await s.locator(`${M} #directMessagesV237[data-chat-id="${chat}"]`).count() === 1, [chats(seller, buyer), await modalText(s)]);
  info = await s.evaluate(() => ({ head: document.querySelector('.overlay.show .dm-chat-person [data-contact-v122]')?.dataset.contactV122, old: document.querySelectorAll('.overlay.show .call-button-v38, .overlay.show #callChoiceV40').length }));
  check('в шапке личного чата — кнопка «Связаться» этого диалога', info.head === 'chat:' + chat && info.old === 0, info);
  check('окно личного чата с кнопкой «Связаться» в шапке не шире экрана', await modalFit(s), await s.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return [m.scrollWidth, m.clientWidth]; }));
  await openMenu(s, 'chat:' + chat);
  check('в личном чате: звонок доступен участнику; телефон — только после ответа собеседника (158)', await can(s, 'call') && await can(s, 'message') && /Номер откроется, когда собеседник ответит тебе/.test(await row(s, 'phone')) && fitOk(await fits(s)), [await menuText(s), await fits(s)]);
  await closeMenu(s);
  await s.locator(`${M} .back-arrow-v50`).click(); await S.settle(s, 1500, 500);
  await openMenu(s, 'user:' + buyer.id);
  check('повторно со страницы пользователя: диалог уже существует, новый не предлагается, звонок доступен', await can(s, 'message') && !/новый личный диалог/.test(await menuText(s)) && await can(s, 'call'), await menuText(s));
  await act(s, 'message', 1800);
  check('повторное «Написать сообщение» открывает тот же диалог, дубликат не создан', chats(seller, buyer) === 1 && await s.locator(`${M} #directMessagesV237[data-chat-id="${chat}"]`).count() === 1);
  await view(b, 'showSeller', seller.id); await S.settle(b, 1800, 500);
  info = await b.evaluate(() => [...document.querySelectorAll('.overlay.show .seller-actions-v46 [data-contact-v122]')].map(e => e.innerText.trim() + '|' + e.dataset.contactV122.split(':')[0]));
  check('в профиле продавца значок «Написать пользователю» стал кнопкой «Связаться»', info.length === 1 && /^Связаться\|user$/.test(info[0]), info);
  await openMenu(b, 'user:' + seller.id);
  check('покупатель из профиля продавца: тот же диалог; номер — только после ответа собеседника, на странице его нет', await can(b, 'message') && !await can(b, 'phone') && /Номер откроется, когда собеседник ответит тебе/.test(await row(b, 'phone')) && (await numberSeen(b)).html === 0 && fitOk(await fits(b)), [await menuText(b), await fits(b)]);
  await shot(b, '06-seller-profile-menu');
  await act(b, 'message', 1800);
  check('связь с продавцом из профиля открывает существующий личный чат пары', chats(seller, buyer) === 1 && await b.locator(`${M} #directMessagesV237[data-chat-id="${chat}"]`).count() === 1);

  console.log('  — посторонний у желания: сетевые ошибки и повтор');
  const X = await open(browser, stranger), x = await X.open();
  await openWish(x, W);
  await openMenu(x, 'request:' + W);
  check('посторонний у открытого желания: новый личный диалог с покупателем', await can(x, 'message') && /новый личный диалог/.test(await menuText(x)) && !await can(x, 'call'), await menuText(x));
  undo = await dropOnce(x, 'hochu_direct_chat_open_v237');
  await act(x, 'message', 1500);
  check('запрос не дошёл: понятная ошибка и «Повторить», диалог не создан', /Нет связи с сервером/.test(await menuText(x)) && await x.locator(`${POP} [data-contact-step-v122="message"]`).count() === 1 && chats(stranger, buyer) === 0, await menuText(x));
  await undo();
  undo = await loseAnswerOnce(x, X, 'hochu_direct_chat_open_v237');
  await step(x, 'message', 1500);
  check('сервер создал диалог, но ответ потерялся: снова понятная ошибка и «Повторить»', /Нет связи с сервером/.test(await menuText(x)) && chats(stranger, buyer) === 1, [await menuText(x), chats(stranger, buyer)]);
  await undo();
  await step(x, 'message', 2200);
  check('повтор после потерянного ответа открывает тот же диалог — дубликата нет', chats(stranger, buyer) === 1 && await x.locator(`${M} #directMessagesV237[data-chat-id="${chatId(stranger, buyer)}"]`).count() === 1, [chats(stranger, buyer), await modalText(x)]);
  let direct; try { direct = S.rpc(stranger, 'gimi_contact_v122', { p_kind: 'offer', p_id: O }); } catch (e) { direct = { error: e.message, code: e.code }; }
  let foreign; try { foreign = S.rpc(stranger, 'hochu_phone_v39', { p_action: 'contact', p_data: { kind: 'offer', context_id: A.offer } }); } catch (e) { foreign = { error: e.message, code: e.code }; }
  check('прямой вызов API посторонним по чужому предложению отклоняется, номер не выдаётся', direct.code === '42501' && foreign.code === '42501' && !JSON.stringify([direct, foreign]).includes(DIGITS), [direct, foreign]);

  console.log('  — выход из аккаунта при показанном номере');
  await openDealChat(b, A);
  await openMenu(b, 'offer:' + A.offer);
  await act(b, 'phone', 1200);
  check('номер показан в меню перед выходом', (await numberSeen(b)).menu > 0);
  await b.evaluate(() => signOut()); await S.settle(b, 2500, 500);
  seen = await numberSeen(b);
  check('после выхода меню закрыто, номера нет в HTML и хранилищах', await b.locator(POP).count() === 0 && seen.html === 0 && !seen.local && !seen.session && !seen.cached, seen);
  for (const [st, who] of [[B, 'покупатель'], [SL, 'продавец'], [X, 'посторонний']]) {
    check(`${who}: страница без ошибок и без горизонтальной прокрутки`, pageErrs(st).length === 0 && await st.ctx.pages()[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pageErrs(st));
    await st.ctx.close();
  }
}

/* ====================== 2. Гость: вход с возвращением к выбранному действию ====================== */
async function guest(browser) {
  const n = Date.now() % 100000;
  const [buyer, seller, first, second, third] = ['gb', 'gs', 'ga', 'gc', 'gd'].map(k => S.addUser(k + n));
  console.log(`\n=== 2. ГОСТЬ · ${mode.tag.toUpperCase()} ===`);
  const W = seedWish(buyer, `Велосипед для города ${n}`); seedOffer(seller, W);
  const G = await open(browser, null), g = await G.open();
  await openWish(g, W);
  let info = await g.evaluate(() => [...document.querySelectorAll('.overlay.show [data-contact-v122]')].map(e => e.innerText.trim()));
  check('гость видит в карточке желания кнопку «Написать покупателю»', info.length === 1 && /^Написать покупателю/.test(info[0]), info);
  await openMenu(g, 'request:' + W);
  let text = await menuText(g);
  check('гостю меню предлагает вход: написать и позвонить через сайт, телефона нет', /Войди, чтобы написать или позвонить/.test(text) && await g.locator(`${POP} [data-contact-guest-v122]`).count() === 2 && !/по телефону/.test(text) && fitOk(await fits(g)), [text, await fits(g)]);
  check('для гостя сервер о способах связи не запрашивается', !G.log.includes('RPC gimi_contact_v122') && !G.log.includes('RPC hochu_phone_v39'));
  await shot(g, '07-guest-menu');
  await g.locator(`${POP} [data-contact-guest-v122="message"]`).click(); await S.settle(g, 900);
  text = await modalText(g);
  check('выбор действия открывает вход с пояснением о возвращении', /Войди, чтобы написать пользователю/.test(text) && /После входа вернём тебя к этой карточке/.test(text) && await g.locator('.overlay.show input[name=email]').count() === 1, text);
  await shot(g, '08-guest-auth');
  await login(g, first);
  const back = await until(g, id => !!document.querySelector(`.overlay.show #directMessagesV237`) && typeof user !== 'undefined' && user?.id === id, first.id, 25000);
  check('после входа выполнено выбранное действие: открыт личный диалог с автором желания', back && chats(first, buyer) === 1 && await g.locator(`${M} #directMessagesV237[data-chat-id="${chatId(first, buyer) || 'x'}"]`).count() === 1, [await modalText(g), G.errors.slice(-3)]);
  await g.locator(`${M} .back-arrow-v50`).click(); await S.settle(g, 1500, 500);
  check('«назад» из диалога возвращает в ту же карточку желания', (await modalText(g)).includes(`Велосипед для города ${n}`) && await g.locator(`${M} ${T}[data-contact-v122="request:${W}"]`).count() === 1, await modalText(g));
  check('запомненное действие использовано один раз и удалено с устройства', await g.evaluate(() => localStorage.getItem('gimi_contact_return_v122')) === null);

  console.log('  — гость выбирает звонок из профиля продавца');
  await g.evaluate(() => signOut()); await S.settle(g, 2500, 500);
  await view(g, 'showSeller', seller.id); await S.settle(g, 1800, 500);
  await openMenu(g, 'user:' + seller.id);
  await g.locator(`${POP} [data-contact-guest-v122="call"]`).click(); await S.settle(g, 900);
  check('для звонка вход объясняет то же возвращение', /Войди, чтобы позвонить пользователю через сайт/.test(await modalText(g)), await modalText(g));
  const callsBefore = count('hochu_calls_private.calls');
  await login(g, second);
  const again = await until(g, id => !!document.querySelector('.contact-pop-v122 [role=menuitem]') && !document.querySelector('.contact-pop-v122 [aria-busy]') && typeof user !== 'undefined' && user?.id === id, second.id, 25000);
  text = await menuText(g);
  check('после входа открыты тот же профиль и то же меню; звонок сам не начинается', again && (await modalText(g)).includes('Тест ' + seller.name) && /Ты вошёл|Ты вош|Вход выполнен/.test(text) && count('hochu_calls_private.calls') === callsBefore && chats(second, seller) === 0 && await g.locator('#callPanelV38').count() === 0, [text, await modalText(g)]);
  check('фокус после возвращения стоит в меню на выбранном способе', await g.evaluate(() => !!document.activeElement?.closest('.contact-pop-v122') && /Позвонить через сайт/.test(document.activeElement.innerText || '')), await g.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)));
  check('меню после возвращения помещается', fitOk(await fits(g)), await fits(g));
  await shot(g, '09-guest-return-call');
  await closeMenu(g);
  check('гость: страница без ошибок', pageErrs(G).length === 0, pageErrs(G));
  await G.ctx.close();

  console.log('  — регистрация с подтверждением почты: возвращение в том же браузере');
  const R = await open(browser, null, { confirmEmail: true }), r = await R.open();
  await openWish(r, W);
  await openMenu(r, 'request:' + W);
  await r.locator(`${POP} [data-contact-guest-v122="message"]`).click(); await S.settle(r, 900);
  check('в окне входа сказано, что ссылку из письма нужно открыть в этом же браузере', /открой ссылку из письма в этом же браузере/.test(await modalText(r)), await modalText(r));
  const kept = await r.evaluate(() => JSON.parse(localStorage.getItem('gimi_contact_return_v122') || 'null'));
  check('на устройстве запомнены только карточка и действие — без личных данных', kept && kept.kind === 'request' && kept.id === W && kept.act === 'message' && Object.keys(kept).sort().join() === 'act,at,id,kind,view', kept);
  /* Ссылка из письма открывается новой вкладкой того же браузера уже с сессией. */
  await r.evaluate(v => localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v), JSON.stringify(S.session(third)));
  R.who = third; /* стенд: сессию по ссылке из письма выдаёт сам стенд */
  /* Прежняя вкладка при переходе по ссылке уходит в фон; в проверочном браузере фоновые вкладки считаются видимыми, поэтому состояние задаём явно. */
  await r.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
  const r2 = await R.open();
  const confirmed = await until(r2, () => !!document.querySelector('.overlay.show #directMessagesV237'), null, 25000);
  check('после перехода по ссылке в том же браузере открыт диалог по выбранному действию', confirmed && chats(third, buyer) === 1, [await modalText(r2), R.errors.slice(-3)]);
  check('подтверждение почты: страница без ошибок', pageErrs(R).length === 0, pageErrs(R));
  await R.ctx.close();
}

/* ====================== 3. Причины недоступности и следующий шаг ====================== */
async function reasons(browser) {
  const n = Date.now() % 100000;
  const [buyer, seller, stranger, third] = ['rb', 'rs', 'rx', 'rt'].map(k => S.addUser(k + n));
  console.log(`\n=== 3. ПРИЧИНЫ И СЛЕДУЮЩИЙ ШАГ · ${mode.tag.toUpperCase()} ===`);
  const A = makeDeal(buyer, seller, `Пылесос для дома ${n}`), W = seedWish(buyer, `Кресло в офис ${n}`);
  call(seller, 'hochu_phone_v39', 'save', { phone: NUMBER, hidden: false });
  const B = await open(browser, buyer), b = await B.open();
  await openDealChat(b, A);
  const key = 'offer:' + A.offer;

  console.log('  — блокировка');
  block(seller, buyer);
  await openMenu(b, key);
  let text = await menuText(b);
  check('блокировка: написать, позвонить и узнать номер нельзя — причина названа, номера на странице нет', !await can(b, 'message') && !await can(b, 'call') && !await can(b, 'phone') && /ограничил общение/.test(await row(b, 'message')) && /ограничил общение/.test(await row(b, 'call')) && (await numberSeen(b)).html === 0, text);
  check('блокировка: меню помещается', fitOk(await fits(b)), await fits(b));
  await shot(b, '10-blocked');
  calm();
  check('причина совпадает с сервером: сообщение заблокированной пары отклоняется', (() => { try { S.runAs(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(A.offer)}, ${q(buyer.id)}, 'Проверка') returning id`); return false; } catch (e) { return /ограничено/.test(e.message); } })());
  await step(b, 'read', 1800);
  check('следующий шаг при блокировке — открыть переписку для чтения', await b.locator(`${M} #chatMessages[data-offer-id="${A.offer}"]`).count() === 1);
  unblock(seller, buyer);
  await openDealChat(b, A);

  console.log('  — входящие отключены, занято, лимит звонков');
  call(seller, 'hochu_calls_v38', 'preferences', { incoming: false });
  await openMenu(b, key);
  check('входящие отключены: звонок недоступен с причиной, написать и телефон остаются', !await can(b, 'call') && /отключил входящие звонки/.test(await row(b, 'call')) && await can(b, 'message') && await can(b, 'phone'), await menuText(b));
  await closeMenu(b);
  call(seller, 'hochu_calls_v38', 'preferences', { incoming: true });
  const other = chatId(seller, third) || S.rpc(third, 'hochu_direct_chat_open_v237', { p_other: seller.id });
  admin(`with c as (insert into hochu_calls_private.calls (id, caller_id, callee_id, kind, context_id, state, caller_token, callee_token, accepted_at, callee_seen) values (gen_random_uuid(), ${q(third.id)}, ${q(seller.id)}, 'direct', ${q(other)}, 'accepted', gen_random_uuid(), gen_random_uuid(), clock_timestamp(), clock_timestamp()) returning id) insert into hochu_calls_private.slots select u, c.id from c, unnest(array[${q(third.id)}, ${q(seller.id)}]::uuid[]) u`);
  await openMenu(b, key);
  check('собеседник в другом звонке: «уже в звонке» и шаг «Проверить ещё раз»', !await can(b, 'call') && /уже в звонке/.test(await row(b, 'call')) && await b.locator(`${POP} [data-contact-step-v122="refresh"]`).count() === 1, await menuText(b));
  await shot(b, '11-busy');
  endCalls();
  await step(b, 'refresh', 1500);
  check('«Проверить ещё раз» обновляет меню: звонок снова доступен', await can(b, 'call'), await menuText(b));
  await closeMenu(b);
  for (let i = 0; i < 5; i += 1) admin(`insert into hochu_calls_private.calls (id, caller_id, callee_id, kind, context_id, state, caller_token, created_at, ended_at) values (gen_random_uuid(), ${q(buyer.id)}, ${q(seller.id)}, 'offer', ${q(A.offer)}, 'ended', gen_random_uuid(), clock_timestamp() - interval '${i + 1} minutes', clock_timestamp())`);
  await openMenu(b, key);
  check('лимит звонков: причина и время, когда можно повторить', !await can(b, 'call') && /Слишком много звонков/.test(await row(b, 'call')) && /Повторить можно после (\d{1,2} [а-я]+, )?\d{2}:\d{2}/.test(await row(b, 'call')) && await can(b, 'message'), await menuText(b));
  check('меню с причиной и временем помещается', fitOk(await fits(b)), await fits(b));
  await closeMenu(b);
  forgetCalls(buyer);

  console.log('  — сетевая ошибка и сервер без обновления');
  let undo = await dropOnce(b, 'gimi_contact_v122');
  await trigger(b, key).click(); await S.settle(b, 1500, 500);
  check('нет связи при открытии меню: понятное сообщение и «Повторить»', /Нет связи с сервером/.test(await menuText(b)) && await b.locator(`${POP} [data-contact-step-v122="refresh"]`).count() === 1, await menuText(b));
  await undo();
  await step(b, 'refresh', 1500);
  check('«Повторить» загружает способы связи', await can(b, 'message') && await can(b, 'call'), await menuText(b));
  await closeMenu(b);
  const lost = async route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_contact_v122' }) });
  await b.route(rpcUrl('gimi_contact_v122'), lost);
  await openMenu(b, key);
  check('сервер без новой функции (порядок выкладки, откат): меню оставляет прежние действия', await can(b, 'message') && await can(b, 'call') && await can(b, 'phone') && (await numberSeen(b)).html === 0, await menuText(b));
  await act(b, 'message', 1800);
  check('и «Написать сообщение» выполняет прежнее действие кнопки — открывает переписку', await b.locator(`${M} #chatMessages[data-offer-id="${A.offer}"]`).count() === 1);
  await b.unroute(rpcUrl('gimi_contact_v122'), lost);

  console.log('  — посторонний: скрытое желание, лимит диалогов, ограниченный аккаунт');
  const X = await open(browser, stranger), x = await X.open();
  await openWish(x, W);
  admin(`update public.requests set is_hidden = true where id = ${q(W)}`);
  await openMenu(x, 'request:' + W);
  text = await menuText(x);
  check('желание скрыли, пока карточка открыта: причина и шаг «Смотреть другие желания», покупатель не назван', /скрыто или недоступно/.test(text) && !text.includes('Тест ' + buyer.name) && await x.locator(`${POP} [data-contact-step-v122="catalog"]`).count() === 1 && !await can(x, 'message'), text);
  await shot(x, '12-hidden-wish');
  await step(x, 'catalog', 1200);
  check('шаг ведёт в каталог желаний', await x.evaluate(() => mode === 'catalog' && !document.querySelector('.overlay.show')));
  admin(`update public.requests set is_hidden = false where id = ${q(W)}`);
  const crowd = Array.from({ length: 10 }, (_, i) => S.addUser(`rc${i}x${n}`));
  for (const c of crowd) S.rpc(stranger, 'hochu_direct_chat_open_v237', { p_other: c.id });
  await view(x, 'openUserPage', seller.id); await S.settle(x, 1800, 500);
  await openMenu(x, 'user:' + seller.id);
  text = await menuText(x);
  check('лимит новых диалогов: причина, время повтора и шаг «Открыть мои чаты»', !await can(x, 'message') && /Лимит новых диалогов — 10 за 24 часа/.test(text) && /Повторить можно после/.test(await row(x, 'message')) && await x.locator(`${POP} [data-contact-step-v122="inbox"]`).count() === 1, text);
  check('причина совпадает с сервером: новый диалог отклоняется', (() => { try { S.rpc(stranger, 'hochu_direct_chat_open_v237', { p_other: seller.id }); return false; } catch (e) { return /Лимит новых диалогов/.test(e.message); } })() && chats(stranger, seller) === 0);
  check('меню с лимитом помещается', fitOk(await fits(x)), await fits(x));
  await shot(x, '13-dialog-limit');
  await step(x, 'inbox', 1500);
  check('шаг ведёт в раздел чатов', await x.evaluate(() => mode === 'inbox'));
  await view(x, 'openUserPage', seller.id); await S.settle(x, 1800, 500);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(stranger.id)}, 'Проверка ограничения на стенде') on conflict do nothing`);
  await trigger(x, 'user:' + seller.id).click(); await S.settle(x, 1800, 500);
  text = await menuText(x);
  check('ограниченный аккаунт: меню объясняет, что связь закрыта; действий нет', /ограничен/.test(text) && !await can(x, 'message') && !await can(x, 'call') && !await can(x, 'phone'), text);
  await shot(x, '14-restricted');
  await closeMenu(x);
  admin(`delete from public.hochu_suspensions where user_id = ${q(stranger.id)}`);
  for (const [st, who] of [[B, 'покупатель'], [X, 'посторонний']]) { check(`${who}: страница без ошибок и без горизонтальной прокрутки`, pageErrs(st).length === 0 && await st.ctx.pages()[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pageErrs(st)); await st.ctx.close(); }
}

/* ====================== 4. Сотрудник магазина ====================== */
async function staff(browser) {
  const n = Date.now() % 100000;
  const [buyer, owner, anna] = ['sb', 'so', 'sa'].map(k => S.addUser(k + n));
  console.log(`\n=== 4. СОТРУДНИК МАГАЗИНА · ${mode.tag.toUpperCase()} ===`);
  license(owner); const shop = makeShop(owner, 'Техномир ' + n);
  call(owner, 'hochu_social_v27', 'team_invite', { shop_id: shop, user_id: anna.id, role: 'manager' }); call(anna, 'hochu_social_v27', 'team_accept', { shop_id: shop, accept: true });
  const A = makeDeal(buyer, owner, `Монитор для работы ${n}`);
  call(buyer, 'hochu_phone_v39', 'save', { phone: NUMBER, hidden: false });
  calm();
  const assigned = call(owner, 'gimi_deal_team_v120', 'assign', { deal_id: A.deal, employee_id: anna.id, tasks: ['chat', 'prepare'] });
  check('сотрудник назначен на сделку с задачей «переписка»', !assigned.error, assigned);
  const E = await open(browser, anna), e = await E.open();
  await e.evaluate(() => openBusinessHub());
  await e.waitForSelector(`${M} [data-team-hub=tasks]`, { timeout: 12000 }).catch(() => {});
  await e.locator(`${M} [data-team-hub=tasks]`).click(); await S.settle(e, 1800, 500);
  await e.locator(`${M} [data-team-open="${A.deal}"]`).click(); await S.settle(e, 2000, 500);
  let info = await e.evaluate(() => [...document.querySelectorAll('.overlay.show [data-team-deal-v120] [data-contact-v122]')].map(b => b.innerText.trim() + '|' + b.dataset.contactV122));
  check('в сделке сотрудника «Переписка с покупателем» стала кнопкой «Написать покупателю»', info.length === 1 && info[0] === 'Написать покупателю|deal:' + A.deal, info);
  await openMenu(e, 'deal:' + A.deal);
  let text = await menuText(e);
  check('сотрудник: написать можно; звонок и номер покупателя — только у владельца магазина, это объяснено', await can(e, 'message') && !await can(e, 'call') && !await can(e, 'phone') && /только владелец магазина/.test(await row(e, 'call')) && /только владельцу магазина/.test(await row(e, 'phone')) && /от имени магазина/.test(text) && (await numberSeen(e)).html === 0, text);
  check('меню сотрудника помещается', fitOk(await fits(e)), await fits(e));
  await shot(e, '15-staff-menu');
  await act(e, 'message', 1800);
  check('«Написать сообщение» открывает переписку сделки сотрудника (прежнее окно)', await e.locator(`${M} [data-team-chat-v120="${A.deal}"]`).count() === 1, await modalText(e));
  await e.fill(`${M} [data-team-chat-form] textarea`, 'Добрый день! Заказ собираем.'); await e.locator(`${M} [data-team-chat-form] [type=submit]`).click(); await S.settle(e, 1800, 500);
  check('сообщение сотрудника уходит как раньше', count('public.messages', `offer_id = ${q(A.offer)} and sender_id = ${q(anna.id)}`) === 1);
  call(owner, 'gimi_deal_team_v120', 'unassign', { deal_id: A.deal });
  let gone; try { gone = S.rpc(anna, 'gimi_contact_v122', { p_kind: 'deal', p_id: A.deal }); } catch (err) { gone = { error: err.message, code: err.code }; }
  check('снятый сотрудник: способы связи по сделке сервер больше не выдаёт', gone.code === '42501', gone);
  const O = await open(browser, owner), o = await O.open();
  await openDealChat(o, A);
  await openMenu(o, 'offer:' + A.offer);
  check('владелец магазина — обычный продавец: написать, позвонить и запросить открытый номер покупателя', await can(o, 'message') && await can(o, 'call') && await can(o, 'phone') && (await numberSeen(o)).html === 0, await menuText(o));
  await closeMenu(o);
  for (const [st, who] of [[E, 'сотрудник'], [O, 'владелец']]) { check(`${who}: страница без ошибок и без горизонтальной прокрутки`, pageErrs(st).length === 0 && await st.ctx.pages()[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pageErrs(st)); await st.ctx.close(); }
}

/* ====================== 5. Клавиатура, экранный диктор, закрытие, «назад», вёрстка ====================== */
async function access(browser) {
  const n = Date.now() % 100000;
  const [buyer, seller] = ['ab', 'as'].map(k => S.addUser(k + n));
  console.log(`\n=== 5. КЛАВИАТУРА, ДОСТУПНОСТЬ, «НАЗАД» · ${mode.tag.toUpperCase()} ===`);
  const A = makeDeal(buyer, seller, `Очень длинное название сделки для проверки переноса строк и ширины меню на маленьком экране ${n}`);
  admin(`update public.profiles set display_name = ${q('Константин Константинопольский-Задунайский ' + n)} where id = ${q(seller.id)}`);
  call(seller, 'hochu_phone_v39', 'save', { phone: NUMBER, hidden: true });
  const B = await open(browser, buyer), b = await B.open(), key = 'offer:' + A.offer;
  await iceStub(b);
  await openDealChat(b, A);
  const focusTrigger = () => b.evaluate(k => { const el = [...document.querySelectorAll('.overlay.show [data-contact-v122]')].find(e => e.dataset.contactV122 === k && e.offsetParent !== null); el.scrollIntoView({ block: 'center' }); el.focus(); return el.tagName; }, key);
  const active = () => b.evaluate(() => { const a = document.activeElement; return { role: a?.getAttribute('role'), text: (a?.innerText || '').replace(/\s+/g, ' ').slice(0, 60), off: a?.getAttribute('aria-disabled'), trigger: !!a?.hasAttribute?.('data-contact-v122'), inMenu: !!a?.closest?.('.contact-pop-v122') }; });
  const ready = () => until(b, () => { const m = document.querySelector('.contact-pop-v122 [role=menu]'); return m && !m.hasAttribute('aria-busy') && m.querySelector('[role=menuitem]'); });

  check('кнопка «Связаться» — настоящая кнопка', await focusTrigger() === 'BUTTON');
  await b.keyboard.press('Enter'); await ready(); await S.settle(b, 1500, 100);
  let a = await active();
  check('Enter открывает меню, фокус — на первом доступном способе', a.role === 'menuitem' && /Написать сообщение/.test(a.text) && a.inMenu, a);
  const roles = await b.evaluate(() => { const m = document.querySelector('.contact-pop-v122 [role=menu]'); const t = document.querySelector('[data-contact-v122][aria-expanded=true]'); return { labelled: !!document.getElementById(m.getAttribute('aria-labelledby'))?.innerText, items: [...m.children].every(c => c.getAttribute('role') === 'menuitem'), count: m.children.length, off: [...m.querySelectorAll('[data-contact-off-v122]')].every(c => c.getAttribute('aria-disabled') === 'true'), status: !!document.querySelector('.contact-pop-v122 [role=status][aria-live]'), controls: t?.getAttribute('aria-controls') === m.id, popup: t?.getAttribute('aria-haspopup') }; });
  check('для экранного диктора: меню с подписью, пункты меню, недоступные отмечены, кнопка связана с меню', roles.labelled && roles.items && roles.count >= 3 && roles.off && roles.status && roles.controls && roles.popup === 'menu', roles);
  check('длинное имя собеседника переносится, меню помещается', (await menuText(b)).includes('Константинопольский') && fitOk(await fits(b)), await fits(b));
  await shot(b, '16-keyboard-menu');
  await b.keyboard.press('ArrowDown'); a = await active();
  check('стрелка вниз переводит на следующий пункт', a.role === 'menuitem' && /Позвонить через сайт/.test(a.text), a);
  await b.keyboard.press('ArrowDown'); a = await active();
  check('недоступный способ читается с клавиатуры вместе с причиной', a.off === 'true' && /скрыл номер/.test(a.text), a);
  await b.keyboard.press('Enter'); await S.settle(b, 1500, 100);
  check('Enter на недоступном способе ничего не делает', await b.locator(POP).count() === 1 && (await numberSeen(b)).html === 0);
  await b.keyboard.press('End'); const last = await active(); await b.keyboard.press('ArrowDown'); a = await active();
  check('End — последний пункт, со стрелкой вниз фокус идёт по кругу', last.role === 'menuitem' && /Написать сообщение/.test(a.text), [last, a]);
  await b.keyboard.press('ArrowUp'); a = await active(); await b.keyboard.press('Home'); const first = await active();
  check('стрелка вверх и Home работают', a.text === last.text && /Написать сообщение/.test(first.text), [a, first]);
  await b.keyboard.press('Escape'); await S.settle(b, 1500, 100); a = await active();
  check('Escape закрывает меню, переписка остаётся, фокус возвращается на кнопку', await b.locator(POP).count() === 0 && a.trigger && await b.locator(`${M} #chatMessages`).count() === 1 && await b.evaluate(() => document.activeElement.getAttribute('aria-expanded')) === 'false', a);
  await b.keyboard.press('Space'); await ready(); await S.settle(b, 1500, 100);
  check('пробел тоже открывает меню', await b.locator(POP).count() === 1 && (await active()).inMenu);
  await b.keyboard.press('Tab'); await S.settle(b, 1500, 100); a = await active();
  check('Tab закрывает меню и возвращает фокус на кнопку', await b.locator(POP).count() === 0 && a.trigger, a);
  await b.keyboard.press('ArrowDown'); await ready(); await S.settle(b, 1500, 100);
  check('стрелка вниз на кнопке открывает меню', await b.locator(POP).count() === 1);
  await b.keyboard.press('ArrowDown'); await b.keyboard.press('Space'); await S.settle(b, 2500, 500);
  /* первый звонок в этом браузере начинается с предупреждения об IP-адресе (158) */
  const started = await until(b, () => !!document.getElementById('callPanelV38') || !!document.querySelector('.overlay.show [data-action="call-informed"]') || /микрофон|соединени|звонк/i.test(document.getElementById('toast')?.innerText || ''), null, 6000);
  check('пробел на пункте меню выполняет действие (звонок через сайт начат с клавиатуры)', await b.locator(POP).count() === 0 && started, await b.evaluate(() => document.getElementById('toast')?.innerText));
  await b.evaluate(() => { if (typeof finishCallV38 === 'function') finishCallV38('end'); }); await S.settle(b, 800); endCalls(); calm();

  console.log('  — закрытие: нажатие вне меню, двойное нажатие, «назад»');
  await openDealChat(b, A);
  await trigger(b, key).scrollIntoViewIfNeeded(); await trigger(b, key).dblclick(); await ready(); await S.settle(b, 1500, 100);
  check('двойное нажатие на «Связаться» оставляет одно открытое меню', await b.locator(POP).count() === 1 && await b.locator('.contact-wrap-v122').count() === 1);
  if (phone) {
    check('на телефоне меню — лист у нижнего края с кнопкой «Закрыть»', await b.evaluate(() => { const p = document.querySelector('.contact-pop-v122').getBoundingClientRect(); return innerHeight - p.bottom < 40 && p.left <= 12; }) && await b.locator(`${POP} .contact-close-v122:visible`).count() === 1);
    await b.waitForFunction(from => Date.now() - from > 450, Date.now()); await b.mouse.click(20, 20); await S.settle(b, 1500, 100); // первые 0,4 с подложка не слушает: защита от двойного касания
    check('нажатие мимо листа закрывает меню, карточка под ним не срабатывает, фокус — на кнопке', await b.locator(POP).count() === 0 && await b.locator(`${M} #chatMessages`).count() === 1 && (await active()).trigger);
    await openMenu(b, key);
    await b.locator(`${POP} .contact-close-v122`).click(); await S.settle(b, 1500, 100);
    check('кнопка «Закрыть» закрывает меню и возвращает фокус', await b.locator(POP).count() === 0 && (await active()).trigger);
  } else {
    check('на компьютере меню открывается рядом с кнопкой', await b.evaluate(() => { const p = document.querySelector('.contact-pop-v122').getBoundingClientRect(), t = document.querySelector('[data-contact-v122][aria-expanded=true]').getBoundingClientRect(); return Math.abs(p.top - t.bottom) < 12 || Math.abs(t.top - p.bottom) < 12; }));
    await b.locator(`${M} .modalhead h2`).click(); await S.settle(b, 1500, 100);
    check('нажатие вне меню закрывает его, переписка остаётся', await b.locator(POP).count() === 0 && await b.locator(`${M} #chatMessages`).count() === 1);
  }
  await openMenu(b, key);
  await b.goBack().catch(() => {}); await S.settle(b, 900);
  /* Новый аудит, п. 460: переписка открыта из сделки, поэтому системное «назад» — шаг назад по сайту: меню закрыто, на экране сделка или переписка, окно не пропало. */
  check('системная кнопка «назад» закрывает меню; на экране остаётся сделка или переписка', await b.locator(POP).count() === 0 && await b.locator(`${M} #chatMessages, ${M} #dealFlowPanel`).count() === 1, await modalText(b));
  if (!await b.locator(`${M} #chatMessages`).count()) await openDealChat(b, A);
  await openMenu(b, key);
  await b.evaluate(() => arrowBackV50()); await S.settle(b, 600);
  const stay = await b.locator(POP).count() === 0 && await b.locator(`${M} #chatMessages`).count() === 1;
  await b.evaluate(() => arrowBackV50()); await S.settle(b, 900);
  check('«назад» сначала закрывает меню, следующим нажатием — переписку', stay && await b.locator(`${M} #chatMessages`).count() === 0);

  console.log('  — вёрстка: низкий экран, поле сообщения, список сохранённых продавцов');
  await view(b, 'openChat', A.offer); await S.settle(b, 1800, 500);
  const size = b.viewportSize(), shown = () => b.evaluate(k => [...document.querySelectorAll('.overlay.show .modal [data-contact-v122^="' + k + '"]')].some(e => e.getClientRects().length), key);
  /* Новый аудит, п. 438: пока клавиатура открыта (курсор в поле, экран стал заметно ниже), строка с кнопкой «Связаться»
     убрана — над перепиской остаются имя и товар. Клавиатура закрылась — кнопка на прежнем месте. */
  const before = await shown();
  await b.locator(`${M} .chat-composer textarea`).focus();
  await b.setViewportSize({ width: size.width, height: 300 }); await S.settle(b, 1500, 100); /* как при открытой экранной клавиатуре */
  const typing = await shown();
  await b.setViewportSize(size); await S.settle(b, 1500, 100);
  check('чат: с открытой клавиатурой «Связаться» не занимает место, без клавиатуры — на месте', before && !typing && await shown(), { before, typing });
  /* Низкий экран без клавиатуры (телефон на боку, курсор не в поле): кнопка видна, меню открывается и помещается. */
  await b.evaluate(() => document.activeElement?.blur?.());
  await b.setViewportSize({ width: size.width, height: 300 }); await S.settle(b, 1500, 100);
  await openMenu(b, key);
  const low = await fits(b);
  check('при малой высоте экрана меню целиком в видимой области и прокручивается внутри', fitOk(low) && await b.evaluate(() => { const p = document.querySelector('.contact-pop-v122'); return p.scrollHeight <= p.clientHeight + 1 || getComputedStyle(p).overflowY === 'auto'; }), low);
  check('фокус — в меню, а не в поле сообщения', await b.evaluate(() => !document.activeElement?.matches('textarea') && !!document.activeElement?.closest('.contact-pop-v122')));
  await shot(b, '17-low-height');
  await closeMenu(b);
  await b.setViewportSize(size); await S.settle(b, 1500, 100);
  S.runAs(buyer, `insert into public.saved_sellers (user_id, seller_id) values (${q(buyer.id)}, ${q(seller.id)}) returning seller_id`);
  await b.evaluate(() => { closeModal(); navigate('saved-sellers'); }); await S.settle(b, 2500, 500);
  const onPage = await b.evaluate(() => [...document.querySelectorAll('#savedSellerList [data-contact-v122]')].map(e => e.innerText.trim() + '|' + e.dataset.contactV122.split(':')[0]));
  check('в списке сохранённых продавцов «Написать» стал кнопкой «Связаться»', onPage.length === 1 && /^Связаться\|user$/.test(onPage[0]), [onPage, await b.evaluate(() => document.getElementById('savedSellerList')?.innerText.slice(0, 200))]);
  if (onPage.length) {
    await openMenu(b, 'user:' + seller.id, '#savedSellerList');
    check('меню на странице (не в окне) помещается, способы связи загружены', fitOk(await fits(b)) && await can(b, 'message'), [await fits(b), await menuText(b)]);
    await shot(b, '18-page-menu');
    await b.goBack().catch(() => {}); await S.settle(b, 900);
    check('системная «назад» на странице закрывает меню', await b.locator(POP).count() === 0);
    await b.evaluate(() => navigate('saved-sellers')); await S.settle(b, 2000, 500);
    await openMenu(b, 'user:' + seller.id, '#savedSellerList');
    await b.keyboard.press('Escape'); await S.settle(b, 1500, 100);
    check('Escape на странице закрывает меню и возвращает фокус на кнопку', await b.locator(POP).count() === 0 && (await active()).trigger);
  }
  check('страница без ошибок и без горизонтальной прокрутки', pageErrs(B).length === 0 && await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), pageErrs(B));
  await B.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  try {
    if (ONLY.includes('1')) await pair(browser);
    if (ONLY.includes('2')) await guest(browser);
    if (ONLY.includes('3')) await reasons(browser);
    if (ONLY.includes('4')) await staff(browser);
    if (ONLY.includes('5')) await access(browser);
  } catch (error) { failed += 1; console.log('FAIL  прогон прерван: ' + (error.stack || error).toString().slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
