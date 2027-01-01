// ГИММИ v122-B в браузере: понятная единица цены — формы предложения и желания, показ в списках, карточке, сравнении, переписке.
// Кнопками и полями, на изолированном стенде (stand.cjs): покупатель и продавцы. До рабочего проекта не доходит ни один запрос.
// Запуск: STAND_DB=gimi_v122b MODE=m|s|l|d node supabase/tests/price_unit_v122_browser.cjs [папка для скриншотов]   (ONLY=1,2,3 — выбрать разделы)
//   m — телефон 390, s — телефон 320×568, l — телефон 430, d — компьютер 1440.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8960), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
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
const offerOf = (wish, who) => { const row = one(`select jsonb_build_object('price', price::text, 'description', description) from public.offers where request_id = ${q(wish)} and seller_id = ${q(who.id)}`); return row ? JSON.parse(row) : null; };
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
const open = async (browser, who) => { const st = await S.openBrowser(browser, { desktop: !!SIZE.desktop, origin: ORIGIN, startAs: who, context: SIZE.context }); const page = await st.ctx.newPage(); await page.goto(ORIGIN); await ready(page); await S.settle(page, 1500, 500); return { st, page }; };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await ready(page); await S.settle(page, 1500, 500); };
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${MODE}-${name}.png`) }); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const txt = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s*\n+\s*/g, ' / ').trim(), sel);
const all = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].map(x => (x.textContent || '').replace(/[\u00a0\u202f]/g, ' ').trim()), sel);
const closeAll = page => page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); });
const openWish = async (page, id) => { await closeAll(page); await page.evaluate(id => showRequest(id), id); await S.settle(page, 2300, 500); };
const openForm = async (page, wish) => { await closeAll(page); await page.evaluate(id => openOffer(id), wish); await page.waitForSelector(M + ' [data-unit-form-v122]', { state: 'attached', timeout: 8000 }); await S.settle(page, 1500, 500); };
const fill = async (page, name, value) => { const el = page.locator(`${M} form [name=${name}]`).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.fill(value); await S.settle(page, 1500, 100); };
const total = page => txt(page, M + ' [data-unit-total-v122]');
const send = async (page, wait = 3500) => { await press(page, M + ' form[data-on-submit*="sendOffer"] button[type=submit], ' + M + ' form[data-on-submit*="sendOffer"] button.btn.block:not([type=button])', wait); };
const rpcUrl = name => `**/rest/v1/${name}*`;

/* ====================== 1. Форма предложения: каждая единица цены ====================== */
async function offerForm(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('pub' + n), sellers = ['a', 'b', 'c', 'd', 'e', 'f'].map(x => S.addUser('pus' + x + n));
  console.log(`\n=== 1. ФОРМА ПРЕДЛОЖЕНИЯ · ${SIZE.tag.toUpperCase()} ===`);
  const wGoods = seedWish(buyer, 'Смартфоны для офиса ' + n, { quantity: 3, description: 'Бюджет указан за штуку\n\nНужны новые, с гарантией' });
  const wWork = seedWish(buyer, 'Настройка сети в офисе ' + n, { category: 'Услуги', budget: 20000, description: 'Нужно настроить сеть и роутер' });
  const pages = [];
  const as = async who => { const x = await open(browser, who); pages.push(x); return x; };

  // за штуку
  let { page: p, st } = await as(sellers[0]);
  await openForm(p, wGoods);
  check('в форме есть выбор «Цена указана» с четырьмя единицами', (await all(p, M + ' [name=offer_unit] option')).sort().join('|') === 'за всю работу|за комплект|за час|за штуку', await all(p, M + ' [name=offer_unit] option'));
  check('для товара с бюджетом «за штуку» по умолчанию выбрано «за штуку», поле суммы так и названо', await p.inputValue(M + ' [name=offer_unit]') === 'piece' && await p.getAttribute(M + ' [name=price]', 'aria-label') === 'Цена за штуку, ₽', await p.inputValue(M + ' [name=offer_unit]'));
  check('выбор единицы подписан и доступен с клавиатуры', await p.evaluate(() => { const s = document.querySelector('.overlay.show [name=offer_unit]'); s.focus(); return document.activeElement === s && !!s.closest('label')?.querySelector('.fieldlabel') && s.getAttribute('aria-describedby') === 'unitTotalV122' && document.getElementById('unitTotalV122').getAttribute('role') === 'status'; }));
  await fill(p, 'price', '1500,50');
  check('цена за штуку × количество из желания считается сразу: 1 500,50 × 3 = 4 501,50 ₽', /Итого за 3 шт\.: 4 501,50 ₽ без доставки/.test(await total(p)) && /Бюджет покупателя: 70 000 ₽ за 3 шт\., это 23 333,33 ₽ за штуку\.$/.test(await total(p)), await total(p));
  check('быстрые суммы «в бюджет» скрыты, когда цена умножается на количество', await p.evaluate(() => [...document.querySelectorAll('.overlay.show .quick-v91[aria-label="Быстрый выбор цены"]')].every(x => x.hidden)));
  check('форма без горизонтальной прокрутки', await noScroll(p)); await shot(p, '1-piece');
  await fill(p, 'description', 'Новые телефоны, гарантия год');
  await send(p);
  let o = offerOf(wGoods, sellers[0]);
  check('отправлено: сумма за всё 4501.50, в условиях — единица, цена за единицу и количество', !!o && o.price === '4501.50' && /Единица цены: за штуку\nЦена за единицу, ₽: 1500\.50\nКоличество единиц: 3/.test(o.description) && /Новые телефоны, гарантия год$/.test(o.description), o);

  // ноль, пусто, лишние копейки, комплект без состава
  ({ page: p, st } = await as(sellers[1]));
  await openForm(p, wGoods);
  await fill(p, 'description', 'Комплекты с чехлом и стеклом');
  await fill(p, 'price', '0'); await send(p, 1200);
  check('нулевая цена не отправляется', offerOf(wGoods, sellers[1]) === null && await p.locator(M + ' [data-unit-form-v122]').count() === 1);
  await fill(p, 'price', '10,555'); await send(p, 1200);
  check('три знака копеек не отправляются', offerOf(wGoods, sellers[1]) === null);
  await p.selectOption(M + ' [name=offer_unit]', 'kit'); await S.settle(p, 1500, 100);
  check('для комплекта появляются количество комплектов и состав, поле суммы — «Цена за комплект, ₽»', await p.isVisible(M + ' [name=offer_unit_count]') && await p.isVisible(M + ' [name=offer_unit_kit]') && !(await p.isVisible(M + ' [name=offer_unit_hours]')) && await p.getAttribute(M + ' [name=price]', 'aria-label') === 'Цена за комплект, ₽');
  await fill(p, 'price', '2000'); await fill(p, 'offer_unit_count', '2'); await send(p, 1200);
  check('комплект без состава не отправляется, причина показана', offerOf(wGoods, sellers[1]) === null && /состав комплекта/i.test(await txt(p, M + ' form') + await txt(p, '#toast')), await txt(p, '#toast'));
  await fill(p, 'offer_unit_kit', 'телефон, чехол, защитное стекло');
  check('комплекты: 2 000 × 2 комплекта = 4 000 ₽', /2 000 ₽ × 2 комплекта = 4 000 ₽ без доставки/.test(await total(p)), await total(p));
  await p.evaluate(() => { document.querySelectorAll('.overlay.show :is(.terms-fold-v87,.unit-extras-v122)').forEach(x => { x.open = true; }); });
  await fill(p, 'offer_extras', 'подъём на этаж'); await fill(p, 'price_extras', '300');
  await shot(p, '1-kit'); check('форма комплекта без горизонтальной прокрутки', await noScroll(p));
  await send(p);
  o = offerOf(wGoods, sellers[1]);
  check('комплект отправлен: 4000 за всё, состав и доп. услуга — отдельными строками', !!o && o.price === '4000.00' && /Единица цены: за комплект\nЦена за единицу, ₽: 2000\nКоличество единиц: 2\nСостав комплекта: телефон, чехол, защитное стекло\nДополнительные услуги: подъём на этаж\nСтоимость дополнительных услуг, ₽: 300/.test(o.description), o);

  // за час без часов
  ({ page: p, st } = await as(sellers[2]));
  await openForm(p, wWork);
  check('для услуги по умолчанию «за всю работу»', await p.inputValue(M + ' [name=offer_unit]') === 'job' && await p.getAttribute(M + ' [name=price]', 'aria-label') === 'Цена за всю работу, ₽');
  await p.selectOption(M + ' [name=offer_unit]', 'hour'); await S.settle(p, 1500, 100);
  await fill(p, 'price', '1200'); await fill(p, 'description', 'Настрою сеть и роутер');
  await fill(p, 'offer_unit_duration', '2.5');
  check('оценка мастера показана отдельно, не согласована и не меняет ставку', /оценка мастера: 2,5 ч \(не согласовано\)/.test(await total(p)) && await p.inputValue(M + ' [name=offer_unit_hours]') === '');
  check('за час без часов: «Итоговая сумма не определена», подпись — «Ставка за час, ₽»', /Итоговая сумма не определена: часы не согласованы/.test(await total(p)) && await p.getAttribute(M + ' [name=price]', 'aria-label') === 'Ставка за час, ₽', await total(p));
  await send(p);
  o = offerOf(wWork, sellers[2]);
  check('отправлено: сумма равна ставке, строки «Согласовано часов» нет', !!o && o.price === '1200.00' && /Единица цены: за час\nЦена за единицу, ₽: 1200/.test(o.description) && !/Согласовано часов/.test(o.description) && /Оценка мастера, часов: 2\.5/.test(o.description), o);

  // за час с часами + потеря связи: введённая ставка возвращается в поле
  ({ page: p, st } = await as(sellers[3]));
  await openForm(p, wWork);
  await p.selectOption(M + ' [name=offer_unit]', 'hour'); await S.settle(p, 1500, 100);
  await fill(p, 'price', '1200'); await fill(p, 'offer_unit_hours', '2,5'.replace(',', '.')); await fill(p, 'description', 'Настрою сеть за вечер');
  check('за час с часами: ставка × часы — предполагаемая сумма 3 000 ₽', /Предполагаемая сумма: 1 200 ₽ × 2,5 ч = 3 000 ₽/.test(await total(p)), await total(p));
  let dropped = false; const drop = async route => { if (dropped || route.request().method() !== 'POST') return route.fallback(); dropped = true; await route.abort('internetdisconnected'); };
  await p.route(rpcUrl('rpc/gimi_offer_send_v119'), drop); await p.route(rpcUrl('offers'), drop);
  await send(p, 3000);
  check('сбой связи: предложение не записано, в поле осталась введённая ставка, а не сумма за всё', dropped && offerOf(wWork, sellers[3]) === null && /^1\s?200$/.test((await p.evaluate(() => window.gimiMoneyV121 ? window.gimiMoneyV121.typed(document.querySelector('.overlay.show form [name=price]')) : document.querySelector('.overlay.show form [name=price]').value)).replace(/[  ]/g, ' ').trim()), [dropped, await p.evaluate(() => document.querySelector('.overlay.show form [name=price]')?.value)]);
  await p.unroute(rpcUrl('rpc/gimi_offer_send_v119'), drop); await p.unroute(rpcUrl('offers'), drop);
  if (await p.locator(M + ' form[data-on-submit*="sendOffer"]').count()) await send(p);
  o = offerOf(wWork, sellers[3]);
  check('повтор после сбоя: одно предложение, 1200 × 2,5 = 3000 без повторного умножения', !!o && o.price === '3000.00' && /Цена за единицу, ₽: 1200\nСогласовано часов: 2\.5/.test(o.description) && one(`select count(*) from public.offers where request_id = ${q(wWork)} and seller_id = ${q(sellers[3].id)}`) === '1', o);

  // за всю работу
  ({ page: p, st } = await as(sellers[4]));
  await openForm(p, wWork);
  await fill(p, 'price', '9000'); await fill(p, 'description', 'Сделаю под ключ');
  check('за всю работу: сумма как есть', /Вся работа: 9 000 ₽/.test(await total(p)), await total(p));
  await send(p);
  o = offerOf(wWork, sellers[4]);
  check('отправлено: «Единица цены: за всю работу», цены за единицу нет', !!o && o.price === '9000.00' && /Единица цены: за всю работу/.test(o.description) && !/Цена за единицу/.test(o.description), o);
  for (const x of pages) check(`страница без ошибок (${pages.indexOf(x) + 1})`, pageErrs(x.st).length === 0, pageErrs(x.st));
  for (const x of pages) await x.st.ctx.close();
  return { buyer, sellers, wGoods, wWork };
}

/* ====================== 2. Показ: списки, карточка, сравнение, переписка ====================== */
async function display(browser, seeded) {
  const n = Date.now() % 100000, buyer = S.addUser('pvb' + n), s1 = S.addUser('pvs' + n), s2 = S.addUser('pvt' + n), s3 = S.addUser('pvu' + n);
  console.log(`\n=== 2. ПОКАЗ ЕДИНИЦЫ ЦЕНЫ · ${SIZE.tag.toUpperCase()} ===`);
  const wA = seedWish(buyer, 'Мониторы 27 дюймов ' + n, { quantity: 3, description: 'Бюджет указан за штуку\n\nНужны новые' });
  const wOld = seedWish(buyer, 'Старое желание без единицы ' + n, { budget: 5000 });
  const wHour = seedWish(buyer, 'Репетитор по математике ' + n, { category: 'Услуги', budget: 1500, description: 'Бюджет указан за час\n\nНужен репетитор' });
  const P = T(['Единица цены: за штуку', 'Цена за единицу, ₽: 21000.50', 'Количество единиц: 3', 'Получение товара: Доставка', 'Оплата доставки: По договорённости', 'Дополнительные услуги: настройка', 'Стоимость дополнительных услуг, ₽: 300']);
  const K = T(['Единица цены: за комплект', 'Цена за единицу, ₽: 30000', 'Количество единиц: 2', 'Состав комплекта: монитор и кронштейн', 'Получение товара: Самовывоз']);
  const oP = seedOffer(s1, wA, 63001.50, P), oK = seedOffer(s2, wA, 60000, K), oL = seedOffer(s3, wA, 64000, 'Три монитора, привезу сам');
  const oOld = seedOffer(s1, wOld, 4500, 'Отдам за 4500, почти новый');
  const oH = seedOffer(s1, wHour, 1200, T(['Единица цены: за час', 'Цена за единицу, ₽: 1200', 'Оценка мастера, часов: 2.5'], 'Занимаюсь с 5 по 11 класс'));
  const { st, page: p } = await open(browser, buyer);
  // карточки желаний
  await p.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); }); await S.settle(p, 1500, 500);
  const near = id => p.evaluate(id => document.querySelector(`#activityContent [data-id="${id}"] .offer-text-v164`)?.innerText.match(/за (?:\d+.шт\.|час|комплект|всю работу)/)?.[0] || '', id);
  check('строка желания: бюджет «за 3 шт.» (единица — штука, количество 3)', await near(wA) === 'за 3 шт.', await near(wA));
  check('карточка желания без единицы: пометки в списке нет — она внутри желания', await near(wOld) === '', await near(wOld));
  check('карточка желания с бюджетом за час: «за час»', await near(wHour) === 'за час', await near(wHour));
  check('список без горизонтальной прокрутки', await noScroll(p)); await shot(p, '2-cards');
  // карточка желания и предложения
  await openWish(p, wA);
  check('в карточке желания возле бюджета — «за 3 шт.», спорной строки «Бюджет указан за штуку» нет (п. 656)', await txt(p, M + ' .request-price-v49 [data-unit-near-v122], ' + M + ' .request-price-v49 ~ [data-unit-near-v122]') === 'за 3 шт.' && !(await txt(p, M)).includes('Бюджет указан за штуку') && (await all(p, M + ' .quantity-v55')).includes('3 шт. · 23 333,33 ₽ за штуку'), await all(p, M + ' .quantity-v55'));
  check('автору прежнего желания с пометкой «за штуку» показан вопрос, сумма не пересчитана', /70 000 ₽ — за штуку или за все 3\?/.test(await txt(p, M + ' [data-budget-ask]')) && one(`select budget::int from public.requests where id = ${q(wA)}`) === '70000', await txt(p, M + ' [data-budget-ask]'));
  const cardUnit = id => p.evaluate(id => { const x = document.querySelector(`.overlay.show [data-offer-id="${id}"] .unit-v122`); return x ? x.dataset.unitV122 + '|' + x.textContent.replace(/[  ]/g, ' ') : ''; }, id);
  check('предложение за штуку: рядом с суммой расчёт «21 000,50 ₽ за штуку × 3 шт. = 63 001,50 ₽»', await cardUnit(oP) === 'piece|21 000,50 ₽ за штуку × 3 шт. = 63 001,50 ₽', await cardUnit(oP));
  check('предложение за комплект: «30 000 ₽ за комплект × 2 комплекта = 60 000 ₽»', await cardUnit(oK) === 'kit|30 000 ₽ за комплект × 2 комплекта = 60 000 ₽', await cardUnit(oK));
  check('старое предложение при количестве 3: «за 3 шт.» — из уже имеющихся данных', await cardUnit(oL) === 'lot|за 3 шт.', await cardUnit(oL));
  check('сумма предложения нигде не умножена повторно', await p.evaluate(id => /63[  ]001,50|63[  ]301,50/.test(document.querySelector(`.overlay.show [data-offer-id="${id}"] .offer-brief-v59`).textContent) && !/189[  ]004/.test(document.querySelector(`.overlay.show [data-offer-id="${id}"]`).textContent), oP));
  const rows = await p.evaluate(id => [...document.querySelectorAll(`.overlay.show [data-offer-id="${id}"] .unit-row-v122`)].map(x => (x.querySelector('dt').textContent + ': ' + x.querySelector('dd').textContent).replace(/[  ]/g, ' ')), oP);   // блок свёрнут в «подробнее»: читаем текст разметки
  check('в сводке условий предложения: единица, расчёт и доп. услуги отдельными строками', rows.some(x => /Единица цены: за штуку/.test(x)) && rows.some(x => /Расчёт цены: 21 000,50 ₽ за штуку × 3 шт\./.test(x)) && rows.some(x => /Дополнительные услуги: настройка · 300 ₽/.test(x)), rows);
  check('состав комплекта показан в условиях предложения', (await p.evaluate(id => [...document.querySelectorAll(`.overlay.show [data-offer-id="${id}"] .unit-row-v122`)].map(x => x.textContent).join(' | '), oK)).includes('монитор и кронштейн'));
  check('неизвестная доставка не прибавлена к цене и названа отдельно', await p.evaluate(id => { const t = document.querySelector(`.overlay.show [data-offer-id="${id}"]`).textContent; return /уточнить/i.test(t) && !/с доставкой/.test(document.querySelector(`.overlay.show [data-offer-id="${id}"] .offer-brief-v59`).children[1].querySelector('strong').textContent); }, oP));
  check('карточка желания с предложениями без горизонтальной прокрутки', await noScroll(p)); await shot(p, '2-offers');
  // сравнение
  await p.evaluate(ids => { comparisonRequestId = ids[0]; comparisonOfferIds = new Set(ids.slice(1)); return openOfferComparison(); }, [wA, oP, oK, oL]); await S.settle(p, 2500, 500);
  const cmp = await txt(p, M);
  check('сравнение: строка «Единица цены» для каждого предложения', /Единица цены/.test(cmp) && /21 000,50 ₽ за штуку × 3 шт\. = 63 001,50 ₽/.test(cmp) && /30 000 ₽ за комплект × 2 комплекта = 60 000 ₽ · состав: монитор и кронштейн/.test(cmp) && /за 3 шт\./.test(cmp), cmp.slice(0, 900));
  check('сравнение: доп. услуги отдельной строкой', /Дополнительные услуги/.test(cmp) && /настройка · 300 ₽/.test(cmp));
  check('сравнение без горизонтальной прокрутки страницы', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); await shot(p, '2-compare');
  // старое предложение, количество 1
  await openWish(p, wOld);
  check('старое предложение без единицы: «Не указано, за что цена», без догадок по тексту', await cardUnit(oOld) === 'unknown|Не указано, за что цена' && (await p.evaluate(id => [...document.querySelectorAll(`.overlay.show [data-offer-id="${id}"] dd[data-unit-v122]`)].map(x => x.dataset.unitV122 + '|' + x.textContent).join(''), oOld)) === 'unknown|Не указано: цена за штуку или за всё', await cardUnit(oOld));
  // ставка за час
  await openWish(p, wHour);
  check('ставка за час без часов: показана ставка, а не фиксированная стоимость', await cardUnit(oH) === 'hour|1 200 ₽ за час · количество часов не согласовано · оценка мастера: 2,5 ч (не согласовано)' && /Ставка 1 200 ₽ за час · итог зависит от часов|Ставка за час/.test(await p.evaluate(id => document.querySelector(`.overlay.show [data-offer-id="${id}"]`).textContent.replace(/[  ]/g, ' '), oH)), await cardUnit(oH));
  check('сверка с бюджетом за час идёт по ставке', await p.evaluate(ids => { const r = requests.find(x => x.id === ids[0]), o = offers.find(x => x.id === ids[1]); const c = offerFit(r, o).checks.find(c => /Ставка за час/.test(c.label)); return !!c && c.state === 'match'; }, [wHour, oH]));
  await shot(p, '2-hour');
  // переписка и список переписок
  await closeAll(p); await p.evaluate(id => openChat(id), oP); await S.settle(p, 2600, 500);
  check('в переписке возле суммы — тот же расчёт', (await txt(p, M + ' .chat-offer-summary [data-unit-near-v122]')) === '21 000,50 ₽ за штуку × 3 шт.', await txt(p, M + ' .chat-offer-summary'));
  check('переписка без горизонтальной прокрутки', await noScroll(p)); await shot(p, '2-chat');
  await closeAll(p); await p.evaluate(id => openChat(id), oOld); await S.settle(p, 2600, 500);
  check('в переписке по старому предложению — «Не указано: цена за штуку или за всё»', (await txt(p, M + ' .chat-offer-summary [data-unit-near-v122]')) === 'Не указано: цена за штуку или за всё');
  S.runAs(s1, `insert into public.messages (offer_id, sender_id, body) values (${q(oP)}, ${q(s1.id)}, 'Здравствуйте, готов привезти') returning id`);
  await closeAll(p); await p.evaluate(async () => { await refreshAll(); navigate('inbox'); }); await S.settle(p, 2200, 500);
  /* аудит 164.3.118, п. 850: прежних карточек, где стояла подпись единицы, в списке больше нет — только строки */
  const inbox = await p.evaluate(() => { const l = document.getElementById('chatList'); return { rows: l.querySelectorAll('.inbox-row-v158').length, old: l.querySelectorAll('.card').length, t: l.innerText }; });
  check('список переписок — строками, с ценой', inbox.rows > 0 && !inbox.old && /₽/.test(inbox.t), inbox);
  // «Вместе»: цена за штуку и сумма на всех
  const crowd = await p.evaluate(() => { if (typeof crowdPricePanelV44 !== 'function') return null; const c = { id: 'x', best_price: 1000, members: 3, price_tiers: [], tiers: [] }; let full = '', brief = ''; try { full = crowdPricePanelV44(c, true); brief = crowdPricePanelV44(c, false); } catch (e) { return 'ошибка: ' + e.message; } const t = document.createElement('div'); t.innerHTML = full; return { note: t.querySelector('[data-unit-crowd-v122]')?.textContent.replace(/[  ]/g, ' ') || '', brief: brief.includes('unit-crowd-v122') }; });
  check('«Вместе»: цена за штуку для каждого и сумма на всех участников показаны раздельно', crowd && typeof crowd === 'object' ? /за штуку — одинаковая для каждого участника/.test(crowd.note) && /1 000 ₽ × 3 = 3 000 ₽/.test(crowd.note) && crowd.brief === false : false, crowd);
  check('страница без ошибок', pageErrs(st).length === 0, pageErrs(st));
  await st.ctx.close();

  // продавец видит единицу бюджета в желании и в своей форме
  const { st: st2, page: sp } = await open(browser, s2);
  await openWish(sp, wHour);
  check('продавец видит «за час» у цены, строки «Бюджет указан за час» под ней нет', !(await all(sp, M + ' .budget-note-v51')).length && (await all(sp, M + ' [data-unit-near-v122="wish"]')).includes('за час'), await all(sp, M + ' [data-unit-near-v122]'));
  await openForm(sp, wHour);
  check('в форме предложения по желанию «за час» единица уже выбрана — «за час»', await sp.inputValue(M + ' [name=offer_unit]') === 'hour' && /Бюджет покупателя: 1 500 ₽ за час\./.test(await total(sp)), await total(sp));
  check('страница продавца без ошибок', pageErrs(st2).length === 0, pageErrs(st2));
  await st2.ctx.close();
  void seeded;
}

/* ====================== 3. Форма желания ====================== */
async function wishForm(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('pwb' + n), seller = S.addUser('pws' + n);
  console.log(`\n=== 3. ФОРМА ЖЕЛАНИЯ · ${SIZE.tag.toUpperCase()} ===`);
  const wEdit = seedWish(buyer, 'Чехлы для телефонов ' + n, { quantity: 4, description: 'Бюджет указан за штуку\n\nНужны чехлы для телефонов' });
  const wKit = seedWish(buyer, 'Наборы посуды ' + n, { quantity: 4, description: 'Бюджет указан за комплект\n\nНужны наборы' });
  const wLegacy = seedWish(buyer, 'Старое желание ' + n, { description: 'Нужен хороший, не очень дорогой' });
  const { st, page: p } = await open(browser, buyer);
  await p.evaluate(() => openRequestEditor()); await S.settle(p, 1800, 500);
  const unitBox = M + ' form [data-unit-wish-v122]';
  check('в новом желании есть выбор «Бюджет указан» с четырьмя единицами', (await all(p, unitBox + ' option')).sort().join('|') === 'за всю работу|за комплект|за час|за штуку' && await p.getAttribute(unitBox + ' select', 'aria-label') === 'За что указан бюджет', await all(p, unitBox + ' option'));
  const made = await p.evaluate(() => { const f = new FormData(); f.set('budget_unit', 'kit'); f.set('description', 'Нужны наборы'); const a = requestDescription(f, 'Электроника'); f.set('budget_unit', ''); const b = requestDescription(f, 'Электроника'); return [a, b]; });
  check('выбранная единица записывается пометкой в описание, без выбора описание прежнее', /^(.*\n)?Бюджет указан за комплект\n\nНужны наборы$/s.test(made[0]) && made[1] === 'Нужны наборы', made);
  check('новая форма без горизонтальной прокрутки', await noScroll(p)); await shot(p, '3-new');
  await closeAll(p);
  // аудит 116, п. 656: несколько штук — «за 1 шт.» или «за все N», итог словами, в базе всегда сумма за всё
  const seg = name => p.locator(unitBox + ' [role=radiogroup] label', { hasText: name }), sum = () => txt(p, unitBox + ' [data-budget-total]'), label = () => txt(p, M + ' form [data-budget-label]');
  const step2 = async () => { await p.evaluate(() => showWizardStepV59(document.querySelector('.overlay.show form'), 2)); await S.settle(p, 500); };
  const said = text => p.waitForFunction(t => document.querySelector('.overlay.show form [data-budget-total]')?.textContent.replace(/\u00a0/g, ' ').includes(t), text, { timeout: 5000 }).then(() => true, () => false);
  const newWish = async title => { await closeAll(p); await p.evaluate(t => openRequest({ title: t, category: 'Электроника', city: 'Екатеринбург' }), title); await S.settle(p, 1500, 500); await step2(); };
  await newWish('Стулья складные ' + n);
  check('количество стоит выше бюджета, при одной штуке — прежний список', await p.evaluate(() => { const e = document.querySelector('.overlay.show form').elements; return !!(e.quantity.compareDocumentPosition(e.budget) & 4) && !e.budget_unit.hidden && e.budget_for[0].disabled; }));
  await fill(p, 'quantity', '4'); await fill(p, 'budget', '5000');
  check('4 штуки: вместо списка — «за 1 шт.» и «за все 4», итог «5 000 ₽ × 4 шт. = 20 000 ₽ за всё»', await said('5 000 ₽ × 4 шт. = 20 000 ₽ за всё') && await seg('за 1 шт.').isVisible() && await seg('за все 4').isVisible() && !await p.isVisible(unitBox + ' select') && await label() === 'Бюджет за 1 шт. до, ₽', [await sum(), await label()]);
  check('форма с двумя вариантами без горизонтальной прокрутки', await noScroll(p)); await shot(p, '3-four');
  await seg('за все 4').click();
  check('«за все 4»: подпись и итог говорят об общей сумме', await said('5 000 ₽ за 4 шт. — это 1 250 ₽ за штуку') && await label() === 'Общий бюджет за 4 шт., ₽', [await sum(), await label()]);
  await seg('за 1 шт.').click(); await said('20 000');
  const draft = await p.evaluate(() => gimmiDrafts.fields(document.querySelector('.overlay.show form')));
  check('в черновике — набранная сумма и выбранный вариант', draft.budget === '5000' && draft.budget_for === 'one' && draft.quantity === '4', draft);
  await p.evaluate(() => document.querySelector('.overlay.show form').requestSubmit()); await p.waitForSelector('#wishPreviewV42');
  check('на проверке — 20 000 ₽ и 5 000 ₽ за штуку, противоречивой строки нет', (t => /20 000 ₽.*4 шт\. · 5 000 ₽ за штуку/.test(t) && !/Бюджет указан/.test(t))(await txt(p, '#wishPreviewV42 article')), await txt(p, '#wishPreviewV42 article'));
  calm(); await p.evaluate(() => confirmWishV42(document.querySelector('#wishPreviewV42 [data-on-click^="confirmWishV42"]'))); await S.settle(p, 4500, 500);
  const four = JSON.parse(one(`select jsonb_build_object('id', id, 'budget', budget::int, 'quantity', quantity, 'text', coalesce(description, '')) from public.requests where title = ${q('Стулья складные ' + n)}`) || '{}');
  check('в базе — общий бюджет 20 000 за 4 штуки, без пометки', four.budget === 20000 && four.quantity === 4 && !/Бюджет указан/.test(four.text), four);
  await closeAll(p); await p.evaluate(id => openRequestEditor(id), four.id); await S.settle(p, 2000, 500);
  check('правка: сумма за всё не умножается второй раз — выбрано «за все 4»', await said('20 000 ₽ за 4 шт. — это 5 000 ₽ за штуку') && await p.isChecked(M + ' [name=budget_for][value=all]'), await sum());
  await closeAll(p); await p.evaluate(id => { const { id: _, revision, status, ...same } = requestEditPrefill(requests.find(r => r.id === id)); openRequest(same); }, four.id); await S.settle(p, 1500, 500); await step2();
  check('повтор желания: та же общая сумма и «за все 4»', await said('20 000 ₽ за 4 шт. — это 5 000 ₽ за штуку'), await sum());
  /* сумма набрана раньше количества — не толкуем её сами */
  await newWish('Полки ' + n); await fill(p, 'budget', '5000'); await fill(p, 'quantity', '4');
  check('сумма набрана до количества: форма просит выбрать и без ответа дальше не идёт', await said('5 000 ₽ — за штуку или за все 4?') && !await p.evaluate(() => document.querySelector('.overlay.show form').checkValidity()), await sum());
  await closeAll(p);
  // прежнее желание с пометкой «за штуку»: при правке спрашиваем, ответ сохраняется
  await openWish(p, wEdit); await press(p, M + ' [data-action="budget-ask"]', 0); await S.settle(p, 2000, 500);
  check('«Уточнить» открывает правку с вопросом, пометки в тексте описания нет', await said('70 000 ₽ — за штуку или за все 4?') && !/Бюджет указан/.test(await p.inputValue(M + ' form [name=description]')), await sum());
  await seg('за 1 шт.').click(); await said('280 000'); await shot(p, '3-edit');
  await p.evaluate(() => document.querySelector('.overlay.show .modal form').requestSubmit()); await S.settle(p, 4500, 500);
  const saved = one(`select budget::int || '|' || description from public.requests where id = ${q(wEdit)}`);
  check('ответ «за 1 шт.» сохранён общей суммой, пометка убрана, текст не изменился', saved === '280000|Нужны чехлы для телефонов', saved);
  await closeAll(p);
  // комплект: прежний список остаётся
  await p.evaluate(id => openRequestEditor(id), wKit); await S.settle(p, 2000, 500);
  check('комплекты: список единиц на месте, подпись называет комплекты', await p.isVisible(unitBox + ' select') && await p.inputValue(M + ' form [name=budget_unit]') === 'kit' && await label() === 'Общий бюджет за 4 комплекта, ₽' && !await seg('за 1 шт.').isVisible(), await label());
  await p.selectOption(M + ' form [name=budget_unit]', 'job'); await p.evaluate(() => document.querySelector('.overlay.show .modal form').requestSubmit()); await S.settle(p, 4500, 500);
  const kit = one(`select description from public.requests where id = ${q(wKit)}`);
  check('сохранено: пометка заменена на «за всю работу», пометка одна', kit === 'Бюджет указан за всю работу\n\nНужны наборы', kit);
  await closeAll(p);
  // старое желание: единица не подставляется догадкой
  await p.evaluate(id => openRequestEditor(id), wLegacy); await S.settle(p, 2000, 500);
  check('старое желание: в выборе «не указано», единица не угадывается', await p.inputValue(M + ' form [name=budget_unit]') === '' && /не указано/.test((await all(p, M + ' form [name=budget_unit] option')).join('|')));
  await closeAll(p);
  check('страница без ошибок', pageErrs(st).length === 0, pageErrs(st));
  await st.ctx.close();
  // продавец: то же число и в желании, и в форме предложения
  const { st: st3, page: sp } = await open(browser, seller);
  await openWish(sp, four.id);
  check('продавец видит «20 000 ₽ за 4 шт. · 5 000 ₽ за штуку»', (await txt(sp, M + ' .request-price-v49 .price')).includes('20 000 ₽') && (await all(sp, M + ' [data-unit-near-v122="wish"]')).includes('за 4 шт.') && (await all(sp, M + ' .quantity-v55')).includes('4 шт. · 5 000 ₽ за штуку') && !await sp.locator(M + ' [data-budget-ask], ' + M + ' [data-unit-note-v122]').count(), [await txt(sp, M + ' .request-price-v49'), await all(sp, M + ' .quantity-v55')]);
  await openForm(sp, four.id);
  check('в форме предложения бюджет назван так же', /Бюджет покупателя: 20 000 ₽ за 4 шт\., это 5 000 ₽ за штуку\.$/.test(await total(sp)), await total(sp));
  await st3.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    let seeded = null;
    if (ONLY.includes('1')) seeded = await offerForm(browser);
    if (ONLY.includes('2')) await display(browser, seeded);
    if (ONLY.includes('3')) await wishForm(browser);
  } catch (error) { failed++; console.log('FAIL  ' + SIZE.tag + ' · тест прерван — ' + (error.stack || error).toString().slice(0, 900)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
