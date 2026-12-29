// ГИММИ (новый аудит, п. 500) на закрытом стенде, Chromium: форма предложения на одном экране. Отправка с телефона 390 и 320
// без прокрутки до кнопки, у услуги нет марки, важные условия покупателя раскрывают «Срок и условия», у заказа компании — НДС и документы.
//   STAND_DB=<стенд> STAND_PORT=… node supabase/tests/offer_form_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const F = '.overlay.show #modal form';
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const open = async (page, id) => { await page.evaluate(id => { closeModal(); openOffer(id); }, id); await page.waitForSelector(F + ' [data-unit-form-v122]', { state: 'attached' }); await S.settle(page, 3000, 400); };
/* Кнопка видна целиком прямо сейчас, без прокрутки */
const seen = page => page.evaluate(f => { const b = [...document.querySelectorAll(f + ' [type=submit]')].pop(), r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { name: b.innerText.replace(/\s/g, ' '), top: r.top, bottom: r.bottom, screen: innerHeight, hit: !!at && b.contains(at) }; }, F);
const said = page => page.evaluate(() => document.getElementById('unitTotalV122').innerText.replace(/\s/g, ' '));

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, A = S.addUser('of_a' + n); calm();
    const wish = (title, category, budget, text = 'Описание') => { calm(); return S.runAs(A, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(A.id)}, ${q(title)}, ${q(text)}, ${q(category)}, 'Тюмень', ${budget}) returning id`); };
    const work = wish('Сайт-визитка для цветочной лавки', 'Услуги', 40000), thing = wish('Самокат взрослый', 'Спорт', 15000), strict = wish('Стол письменный', 'Мебель', 9000, 'Нужен устойчивый\nПолучение: Доставка');
    const firm = wish('Футболки с логотипом', 'Одежда', 50000); calm();
    S.rpc(A, 'gimi_corp_save_v145', { p_request: firm, p_data: { quantity: 50, need_by: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), company_name: 'ООО Ромашка', inn: '7707083893', contact_name: 'Иван Петров', need_invoice: true, vat: 'with', need_upd: true } });
    for (const [width, height, colorScheme] of [[390, 844, 'light'], [320, 640, 'light'], [390, 844, 'dark'], [1280, 900, 'light']]) {
      const B = S.addUser('of_b' + width + colorScheme + n), st = await S.openBrowser(browser, { origin: ORIGIN, startAs: B, context: { viewport: { width, height }, colorScheme, ...(width < 700 && { isMobile: true, hasTouch: true }) } }), p = await st.open('');
      await p.waitForFunction(id => typeof user !== 'undefined' && !!user && requests.some(r => r.id === id), work);
      const T = `${width} · ${colorScheme}: `;
      await open(p, work);
      await p.locator(F + ' [type=submit]').last().click();
      check(T + 'пустая цена: своя ошибка и фокус', await until(p, () => {
        const f = document.querySelector('.overlay.show #modal form'), price = f.elements.price;
        return price.getAttribute('aria-invalid') === 'true' && document.activeElement === price && !!document.getElementById(price.dataset.errorV54)?.textContent;
      }), await p.evaluate(() => { const p = document.querySelector('.overlay.show [name=price]'); return { invalid: p.getAttribute('aria-invalid'), active: document.activeElement?.name, note: document.getElementById(p.dataset.errorV54)?.textContent, value: p.value }; }));
      await p.fill(F + ' [name=price]', '38000');
      check(T + 'после цены ошибка снята', await until(p, () => !document.querySelector('.overlay.show [name=price]').hasAttribute('aria-invalid')));
      check(T + 'у услуги нет поля марки', await p.evaluate(f => !document.querySelector(f).elements.detail_brand, F));
      await p.click(F + ' [data-quick-v91]:has-text("−5 %")');
      check(T + '«−5 %» ставит цену, рядом разница словами', await p.inputValue(F + ' [name=price]') === '38000' && /на 2 000 ₽ меньше бюджета/.test(await said(p)), await said(p));
      await p.fill(F + ' [name=description]', 'Сделаю за неделю, правки включены');
      const b = await seen(p);
      check(T + 'кнопка «Предложить 38 000 ₽» видна без прокрутки', b.name === 'Предложить 38 000 ₽' && b.hit && b.bottom <= b.screen + 1, b);
      check(T + 'ничего не вылезает', await p.evaluate(() => { const m = document.getElementById('modal'); return m.scrollWidth <= m.clientWidth + 1; }));
      await shot(p, `form-${width}-${colorScheme}`);
      if (colorScheme === 'light' && width < 700) {
        calm(); await p.locator(F + ' [type=submit]').last().click();
        check(T + 'предложение отправлено из этого же положения', await until(p, () => mode === 'inbox' && !document.querySelector('.overlay.show')) && admin(`select price::int || '|' || (description like '%правки включены') from public.offers where request_id = ${q(work)} and seller_id = ${q(B.id)}`) === '38000|true', admin(`select price, description from public.offers where request_id = ${q(work)} and seller_id = ${q(B.id)}`));
      }
      if (width === 390 && colorScheme === 'light') {
        await open(p, thing);
        check('у товара марка осталась, «Срок и условия» свёрнуты', await p.evaluate(f => { const x = document.querySelector(f); return !!x.elements.detail_brand && !x.querySelector('.terms-fold-v87').open; }, F), await p.evaluate(f => { const x = document.querySelector(f); return [!!x.elements.detail_brand, x.querySelector('.terms-fold-v87').open, [...x.querySelectorAll('.terms-fold-v87 :is(select,input)')].filter(e => e.value).map(e => e.name + '=' + e.value)]; }, F));
        await p.fill(F + ' [name=price]', '16000');
        check('цена выше бюджета названа словами', /на 1 000 ₽ больше бюджета/.test(await said(p)), await said(p));
        await p.waitForFunction(id => !!document.querySelector('[data-corp-offer-form-v145]') || (openOffer(id), false), firm, { polling: 1500, timeout: 15000 }).catch(() => {});
        check('заказ компании по-прежнему спрашивает НДС и документы, условия раскрыты', await p.evaluate(f => { const x = document.querySelector(f); return !!x?.querySelector('[name=corp_ovat]')?.closest('fieldset').checkVisibility() && /УПД/.test(x.innerText) && x.querySelector('.terms-fold-v87').open; }, F));
        await open(p, strict);
        check('покупатель отметил способ получения — условия раскрыты сразу', await p.evaluate(f => document.querySelector(f + ' .terms-fold-v87').open, F));
      }
      check(T + 'без ошибок страницы', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
  } catch (e) { check('прогон без сбоев', false, String(e.stack || e)); }
  await browser.close(); server.close();
  console.log(`\nФорма предложения: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
