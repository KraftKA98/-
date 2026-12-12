// Гимми v121 в браузере: единый разбор денежных сумм в настоящих формах.
// Форма предложения (цена с копейками, доставка без копеек), групповая цена «Вместе», правка желания, фильтр каталога.
// Запуск: STAND_DB=gimi_v121 MODE=m|s|d node supabase/tests/money_v121_browser.cjs   (m — телефон 390, s — телефон 320×568, d — компьютер)
const { chromium } = require('playwright');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = 8230, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`;
const MODE = process.env.MODE || 'm';
const SIZE = { m: { tag: 'телефон 390', context: { deviceScaleFactor: 1 } }, s: { tag: 'телефон 320', context: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 } }, d: { tag: 'компьютер', desktop: true, context: {} } }[MODE];
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + SIZE.tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const M = '.overlay.show .modal', form = M + ' form';
const one = sql => admin(sql);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const seedWish = (who, title, f = {}) => { calm(); const d = { title, description: 'Нужен новый, с гарантией и чеком. Цвет чёрный.', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...f }, c = Object.keys(d); return S.runAs(who, `insert into public.requests (buyer_id, ${c.join(', ')}) values (${q(who.id)}, ${c.map(k => q(d[k])).join(', ')}) returning id`).trim(); };
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
const open = async (browser, who) => { const st = await S.openBrowser(browser, { desktop: !!SIZE.desktop, origin: ORIGIN, startAs: who, context: SIZE.context }); const page = await st.ctx.newPage(); await page.goto(ORIGIN); await ready(page); await page.waitForTimeout(1500); return { st, page }; };
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const toast = page => page.evaluate(() => (document.getElementById('toast')?.innerText || '').replace(/ /g, ' '));
/* Состояние денежного поля: что набрано, что получит остальной код, подсказка, ошибка. */
const read = (page, sel) => page.evaluate(sel => { const i = document.querySelector(sel); if (!i) return null; const hint = i.dataset.moneyHintV121 ? document.getElementById(i.dataset.moneyHintV121) : null, shared = i.dataset.errorV54 ? document.getElementById(i.dataset.errorV54) : null; const flat = s => (s || '').replace(/[  ]/g, ' '); return { type: i.type, mode: i.getAttribute('inputmode'), typed: window.gimiMoneyV121.typed(i), value: i.value, hint: flat(hint?.textContent), bad: !!hint?.classList.contains('bad'), shared: flat(shared?.textContent), invalid: i.getAttribute('aria-invalid'), message: flat(i.validationMessage), described: !!hint && (i.getAttribute('aria-describedby') || '').split(/\s+/).includes(hint.id), role: hint?.getAttribute('role') }; }, sel);
const fillOffer = async (page, price, text) => {
  await page.fill(form + ' [name=price]', String(price)); await page.fill(form + ' [name=description]', text);
  for (const el of await page.locator(form + ' select[required], ' + form + ' input[required]').all()) {
    if (!await el.isVisible()) continue;
    if (['file', 'date', 'checkbox', 'radio'].includes(await el.getAttribute('type'))) continue;
    if (await el.inputValue().catch(() => 'x')) continue;
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption({ index: 1 }).catch(() => {}); else await el.fill('1').catch(() => {});
  }
};

/* ====================== 1. Форма предложения ====================== */
async function offerForm(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('mnb' + n), seller = S.addUser('mns' + n);
  console.log(`\n=== 1. ФОРМА ПРЕДЛОЖЕНИЯ · ${SIZE.tag.toUpperCase()} ===`);
  const wish = seedWish(buyer, 'Монитор 27 дюймов ' + n);
  const s = await open(browser, seller), p = s.page, price = form + ' [name=price]';
  await p.evaluate(id => showRequest(id), wish); await p.waitForTimeout(2200);
  await press(p, M + ' [onclick*="openOffer"]', 1400); await press(p, form + ' details.terms-fold-v87 > summary', 400);
  let f = await read(p, price);
  check('поле цены: текстовое с цифровой клавиатурой (с v122 — рубли и копейки: сумма складывается из цены за единицу), подсказка связана с полем для экранного чтеца', f && f.type === 'text' && f.mode === 'decimal' && f.described && f.role === 'status', f);
  const good = [['40000', '40000', 'Сумма: 40 000 ₽'], ['40 000', '40000', 'Сумма: 40 000 ₽'], ['40 000', '40000', 'Сумма: 40 000 ₽'], ['40 000', '40000', 'Сумма: 40 000 ₽'], ['40000 ₽', '40000', 'Сумма: 40 000 ₽'], ['40 000 руб.', '40000', 'Сумма: 40 000 ₽'], ['40 000 рублей', '40000', 'Сумма: 40 000 ₽'], ['₽ 40 000', '40000', 'Сумма: 40 000 ₽'], ['1 250 000 ₽', '1250000', 'Сумма: 1 250 000 ₽'], ['40000,50', '40000.50', 'Сумма: 40 000,50 ₽'], ['40000.50', '40000.50', 'Сумма: 40 000,50 ₽']];
  for (const [raw, value, hint] of good) {
    await p.fill(price, raw); f = await read(p, price);
    check(`«${raw.replace(/ /g, '⍽').replace(/ /g, '⍽')}» → ${value}: набранное не переписано, подсказка «${hint}», ошибки нет`, f.typed === raw && f.value === value && f.hint === hint && !f.invalid && !f.message && !f.bad, f);
  }
  const bad = [['-40000', /не может быть отрицательной/], ['40.000', /Непонятно: это 40 000 ₽ или 40,000/], ['40 тыс', /цифрами/], ['сорок тысяч', /цифрами/], ['1,2,3', /Лишний разделитель/], ['4 00 00', /Проверьте пробелы/], ['40000,505', /не больше двух цифр/], ['0', /больше нуля/], ['9 999 999 999', /не больше 1 000 000 000 ₽/]];
  for (const [raw, reason] of bad) {
    await p.fill(price, raw); f = await read(p, price);
    const shown = f.shared || f.hint;
    check(`«${raw}» отклонено с объяснением, набранное сохранено, сумма молча не подставлена`, f.typed === raw && f.invalid === 'true' && reason.test(f.message) && reason.test(shown) && (f.value === '' || ['0', '9 999 999 999', '40000,50', '40000.50'].includes(raw)), f);
  }
  check('форма с объяснением ошибки без горизонтальной прокрутки', await noScroll(p));
  // набор с клавиатуры: текст не переписывается по ходу ввода
  await p.fill(price, ''); await p.locator(price).pressSequentially('65 000 руб.', { delay: 15 }); f = await read(p, price);
  check('набор с клавиатуры «65 000 руб.»: текст остаётся как набран, сумма распознана', f.typed === '65 000 руб.' && f.value === '65000' && f.hint === 'Сумма: 65 000 ₽', f);
  // непонятная сумма не уходит на сервер
  await fillOffer(p, '65.000', 'Новый монитор, гарантия год'); const writes = s.st.writes.length;
  await press(p, form + ' [type=submit]', 1500); f = await read(p, price);
  check('отправка с непонятной суммой остановлена: запроса на сервер нет, причина названа у поля, фокус в поле, текст сохранён', s.st.writes.length === writes && Number(one(`select count(*) from public.offers where request_id = ${q(wish)}`)) === 0 && /Непонятно/.test(f.shared || f.hint || await toast(p)) && f.typed === '65.000' && await p.evaluate(() => document.activeElement?.name === 'price'), [await toast(p), f, s.st.writes.slice(writes)]);
  check('причина показана один раз (без повтора в подсказке и в строке ошибки формы)', !(f.shared && f.hint), f);
  // доставка: только целые рубли
  const cost = form + ' [name=offer_shipping_cost]';
  await p.selectOption(form + ' [name=offer_delivery]', 'Доставка').catch(() => {}); await p.selectOption(form + ' [name=offer_shipping]', 'Фиксированная стоимость').catch(() => {}); await p.waitForTimeout(400);
  const costShown = await p.locator(cost).isVisible().catch(() => false);
  if (costShown) {
    await p.fill(cost, '1 500,50'); f = await read(p, cost);
    check('стоимость доставки: копейки отклонены с объяснением (поле — целые рубли)', f.mode === 'numeric' && f.invalid === 'true' && /без копеек/.test(f.message), f);
    await p.fill(cost, '1 500 ₽'); f = await read(p, cost);
    check('стоимость доставки «1 500 ₽» → 1500', f.value === '1500' && f.hint === 'Сумма: 1 500 ₽' && !f.invalid, f);
  } else check('поле стоимости доставки открывается выбором «Доставка» → «Фиксированная стоимость»', false, await p.evaluate(() => [...document.querySelectorAll('.overlay.show .modal form select')].map(x => x.name + '=' + x.value)));
  await p.fill(price, '65 000 руб.'); await p.waitForTimeout(200); f = await read(p, price);
  check('после исправления суммы ошибка снята, показана итоговая сумма', !f.invalid && !f.shared && f.hint === 'Сумма: 65 000 ₽', f);
  await press(p, form + ' [type=submit]', 3200);
  const row = one(`select price::text || '|' || description from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`);
  check('отправка «65 000 руб.»: на сервере цена 65000' + (costShown ? ', доставка 1500' : ''), /^65000(\.00)?\|/.test(row) && (!costShown || /1500/.test(row)), [row, await toast(p)]);
  check('продавец: ошибок страницы нет', pageErrs(s.st).length === 0, pageErrs(s.st)); await s.st.ctx.close();
  // покупатель видит ту же сумму
  const b = await open(browser, buyer), bp = b.page;
  await bp.evaluate(id => showRequest(id), wish); await bp.waitForTimeout(2600);
  const shown = await bp.evaluate(() => { const c = document.querySelector('.overlay.show .modal #requestOffers article.detailed-offer'), flat = t => (t || '').replace(/\s+/g, ' '); return { visible: flat(c?.innerText), all: flat(c?.textContent) }; });
  check('покупатель видит ту же сумму: цена 65 000 ₽' + (costShown ? ', итог с доставкой 66 500 ₽' : ''), /65 000 ₽/.test(shown.all) && (!costShown || /66 500 ₽/.test(shown.visible)), shown.visible.slice(0, 400));
  check('покупатель: ошибок страницы нет', pageErrs(b.st).length === 0, pageErrs(b.st)); await b.st.ctx.close();
}

/* ====================== 2. Групповая цена, правка желания, фильтр ====================== */
async function otherForms(browser) {
  const n = Date.now() % 100000, owner = S.addUser('mno' + n), seller = S.addUser('mnt' + n);
  console.log(`\n=== 2. «ВМЕСТЕ», ПРАВКА ЖЕЛАНИЯ, ФИЛЬТР · ${SIZE.tag.toUpperCase()} ===`);
  calm();
  const group = S.rpc(owner, 'hochu_crowd_v43', { p_action: 'create', p_data: { token: one('select gen_random_uuid()'), title: 'Кофемашины оптом ' + n, category: 'Электроника', city: 'Екатеринбург', description: 'Бренд / марка: DeLonghi\nМодель: Magnifica', target: 5, days: 14, wanted_price: null, image_paths: [] } }).id;
  const wish = seedWish(owner, 'Старое желание с бюджетом ' + n, { budget: 70000 });
  const s = await open(browser, seller), p = s.page;
  await p.evaluate(() => navigate('crowd')); await p.waitForTimeout(2000); await p.evaluate(id => openCrowdV43(id), group); await p.waitForTimeout(2600);
  await p.evaluate(id => newCrowdBidV200(id), group); await p.waitForTimeout(900);
  const price = form + ' [name=price]';
  let f = await read(p, price);
  check('групповая цена: поле распознаётся тем же разбором', f && f.type === 'text' && f.mode === 'decimal', f);
  await p.fill(form + ' [name=min]', '3'); await p.fill(price, '58 000,50 ₽'); await p.fill(form + ' [name=details]', 'Опт от трёх штук, гарантия год').catch(() => {});
  f = await read(p, price);
  for (const [raw, value, hint] of [['40000,50', '40000.50', 'Сумма: 40 000,50 ₽'], ['40000.50', '40000.50', 'Сумма: 40 000,50 ₽'], ['1 250 000,5 ₽', '1250000.50', 'Сумма: 1 250 000,50 ₽'], ['58 000,50 ₽', '58000.50', 'Сумма: 58 000,50 ₽']]) {
    await p.fill(price, raw); f = await read(p, price);
    check(`поле с копейками: «${raw}» → ${value}, подсказка «${hint}»`, f.typed === raw && f.value === value && f.hint === hint && !f.invalid && !f.message, f);
  }
  check('форма групповой цены без горизонтальной прокрутки', await noScroll(p));
  await press(p, form + ' button[type=submit], ' + form + ' button.btn.block:not([type=button])', 3000);
  const bid = one(`select unit_price::text from public.hochu_crowd_bids_v200 where campaign_id = ${q(group)} and seller_id = ${q(seller.id)}`);
  check('на сервере цена за единицу 58000.50', bid === '58000.50', [bid, await toast(p)]);
  // фильтр каталога: числовое поле понимает вставку «40 000 ₽»
  await p.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); navigate('catalog'); }); await p.waitForTimeout(1500);
  const pasted = await p.evaluate(() => { const i = document.getElementById('catalogMinV2321') || document.getElementById('homeMinV231'); if (!i) return null; const data = new DataTransfer(); data.setData('text', '40 000 ₽'); const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }); const went = i.dispatchEvent(event); return { type: i.type, value: i.value, prevented: !went }; });
  check('фильтр цены: вставка «40 000 ₽» даёт 40000, поле остаётся числовым', pasted && pasted.type === 'number' && pasted.value === '40000' && pasted.prevented, pasted);
  check('продавец: ошибок страницы нет', pageErrs(s.st).length === 0, pageErrs(s.st)); await s.st.ctx.close();
  // правка старого желания: прежний бюджет показан и понят
  const o = await open(browser, owner), op = o.page;
  await op.evaluate(id => openRequestEditor(id), wish); await op.waitForTimeout(1800);
  const budget = form + ' [name=budget]';
  if (!await op.locator(budget).isVisible().catch(() => false)) { const next = op.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await next.count()) { await next.scrollIntoViewIfNeeded(); await next.click(); await op.waitForTimeout(600); } }
  f = await read(op, budget);
  check('правка старого желания: прежний бюджет 70000 показан и распознан', f && f.typed === '70000' && f.value === '70000' && f.hint === 'Сумма: 70 000 ₽' && f.mode === 'numeric', f);
  await op.fill(budget, '45 000,50'); f = await read(op, budget);
  check('бюджет желания: копейки отклонены с объяснением', f.invalid === 'true' && /без копеек/.test(f.message) && /без копеек/.test(f.shared || f.hint), f);
  await op.fill(budget, '45 000 ₽'); f = await read(op, budget);
  check('бюджет желания «45 000 ₽» → 45000', f.value === '45000' && !f.invalid && f.hint === 'Сумма: 45 000 ₽', f);
  check('форма желания с подсказкой суммы без горизонтальной прокрутки', await noScroll(op));
  check('покупатель: ошибок страницы нет', pageErrs(o.st).length === 0, pageErrs(o.st)); await o.st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try { await offerForm(browser); await otherForms(browser); }
  catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e).toString().slice(0, 900)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
