// ГИММИ 164.3.86 (аудит, п. 206 и 220): что обязано быть на экране до включения партнёрской рекламы и оплаты тарифов.
// 1) Похожее в магазинах: слово «Реклама», по «i» — рекламодатель и erid, ссылка с rel="sponsored"; телефон и компьютер, обе темы.
// 2) Заказ до кнопки «Оплатить»: исполнитель и ИНН (те же, что в Соглашении), цена, срок, возврат, чек; без сведений оплата закрыта.
// Реклама и оплата на сайте выключены: ответы сервера здесь подставные. Только закрытый стенд.
// Снимки: node supabase/tests/before_paid_v164_browser.cjs [папка]
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path'), fs = require('fs');
const SHOTS = process.argv[2] || process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const port = Number(process.env.STAND_PORT || 8996), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const q = S.q, n = Date.now() % 100000, buyer = S.addUser('paid' + n), browser = await pw.chromium.launch(), order = '00000000-0000-4000-a000-0000000' + String(10000 + n % 90000);
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 600))); if (!ok) failed++; };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Кофемашина для дома','Рожковая, до 30 см','Кофемашины','Екатеринбург',45000) returning id`).trim();
  S.admin(`insert into hochu_guidance_private.tariff_orders (id, user_id, items, snapshot, note, status, amount_minor, terms, expires_at) values (${q(order)}, ${q(buyer.id)}, '{"buyer_month":1}',
    '{"lines":[{"code":"buyer_month","title":"Подписка покупателя · 25 публикаций на 30 дней","qty":1,"unit_minor":19900}]}', '', 'approved', 19900, 'Доступ на 30 дней', now() + interval '7 days')`);
  S.admin(`update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale'`);
  const item = { id: crypto.randomUUID(), name: 'Кофемашина рожковая', price: 39990, shop: 'Тестовый магазин', picture: '', advertiser: 'ООО «Тестовый рекламодатель», ИНН 0000000000', erid: 'TEST-erid-123' };
  const json = body => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  const open = async (options, theme) => {
    const st = await S.openBrowser(browser, { origin, startAs: buyer, ...options }), p = await st.ctx.newPage(), errors = [];
    p.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    await S.noBatch(p);
    await p.route('**/rest/v1/rpc/gimi_shops_for_v148', r => r.fulfill(json({ show: true, has_offers: false, items: [item] })));
    await p.route('**/functions/v1/hochu-payments-v35', r => r.fulfill(json({ enabled: true, test: true, methods: ['sbp', 'bank_card'], sbp: true, methods_known: true, message: '' })));
    await p.addInitScript(t => localStorage.setItem('gimi-theme-v78', t), theme);
    await p.goto(origin, { waitUntil: 'load' });
    await p.waitForFunction(() => typeof user !== 'undefined' && !!user && !!db, null, { timeout: 20000 });
    await p.waitForFunction(() => paidSaleV164(), null, {timeout:15000});
    await S.settle(p, 4000, 500);
    return { st, p, errors };
  };
  const phone = { context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }, desktop = { desktop: true, context: { viewport: { width: 1280, height: 850 } } };
  try {
    for (const [tag, options, theme] of [['телефон светлая', phone, 'light'], ['телефон тёмная', phone, 'dark'], ['компьютер светлая', desktop, 'light']]) {
      const { st, p, errors } = await open(options, theme);
      await p.evaluate(id => showRequest(id), wish);
      const box = p.locator('#modal [data-shops-v148]');
      await box.waitFor({ timeout: 15000 });
      const label = box.locator('.shops-ad-v148').first(), about = box.locator('.shops-about-v148'), info = box.locator('[data-shops-act="info"]');
      check(tag + ': пометка «Реклама» видна', await label.isVisible() && (await label.textContent()).trim() === 'Реклама');
      const size = await info.boundingBox();
      check(tag + ': «i» — заметная кнопка с подписью', size && size.width >= 24 && size.height >= 24 && await info.getAttribute('aria-label') === 'О рекламе', size);
      await info.scrollIntoViewIfNeeded(); await info.click();
      const text = await about.innerText().catch(() => '');
      check(tag + ': по «i» — рекламодатель, ИНН и идентификатор', await about.isVisible() && /Реклама\./.test(text) && /ООО «Тестовый рекламодатель», ИНН/.test(text) && /erid: TEST-erid-123/.test(text), text);
      const link = box.locator('.shops-card-v148').first();
      check(tag + ': переход помечен как рекламный и идёт через счётчик', /sponsored/.test(await link.getAttribute('rel')) && /gimi-go-v148/.test(await link.getAttribute('href')), await link.getAttribute('href'));
      await shot(p, 'ad-' + tag.replace(' ', '-'));

      await p.evaluate(async id => { closeModal(); await openBusinessPlans(); }, order);
      await p.waitForFunction(() => typeof openTariffOrderV35 === 'function', null, { timeout: 15000 });
      await p.evaluate(id => openTariffOrderV35(id), order);
      const host = p.locator('#tariffOrderV35'), pay = host.locator('[data-tariff-pay-v164]');
      await p.waitForFunction(() => { const x = document.querySelector('[data-tariff-payee-v164]'); return x && !/Загружаем/.test(x.textContent); }, null, { timeout: 15000 });
      const seen = await host.innerText(), terms = await p.evaluate(async () => new DOMParser().parseFromString(await (await fetch('./terms.html')).text(), 'text/html').querySelector('.req').textContent);
      const inn = (seen.match(/ИНН (\d{10,12})/) || [])[1];
      check(tag + ': исполнитель и ИНН — как в Соглашении', !!inn && terms.includes('ИНН ' + inn), seen);
      check(tag + ': цена, срок, порядок подключения и возврата', /199\s*₽/.test(seen) && /30 дней/.test(seen) && /включится сразу/.test(seen) && await host.locator('a[href="./paid.html#refund"]').count() === 1, seen);
      check(tag + ': сказано про чек и получателя почты', /кассового чека/.test(seen) && /ЮМани/.test(seen));
      check(tag + ': отметка о согласии не стоит заранее, без неё платёж не создаётся', !(await p.locator('#tariffConsentV35').isChecked()));
      check(tag + ': строка согласия не разваливается на колонки', await p.evaluate(() => { const l = document.querySelector('.tariff-consent-v35'); return l.children.length === 2 && ![...l.childNodes].some(x => x.nodeType === 3 && x.textContent.trim()); }));
      const above = await p.evaluate(() => { const a = document.querySelector('.tariff-terms-v164'), b = document.querySelector('[data-tariff-pay-v164]'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
      check(tag + ': сведения стоят до кнопки оплаты', above && await pay.isEnabled());
      await host.locator('.tariff-terms-v164').scrollIntoViewIfNeeded(); await shot(p, 'order-' + tag.replace(' ', '-'));
      check(tag + ': нет горизонтальной прокрутки', await p.evaluate(() => { const m = document.getElementById('modal'); return m.scrollWidth <= m.clientWidth + 1; }));
      if (tag === 'телефон светлая') {
        await p.route('**/terms.html', r => r.abort());
        await p.evaluate(id => openTariffOrderV35(id), order);
        await p.waitForFunction(() => /не загрузились/.test(document.querySelector('[data-tariff-payee-v164]')?.textContent || ''), null, { timeout: 15000 });
        check('без сведений об исполнителе оплатить нельзя', await pay.isDisabled());
      }
      check(tag + ': без ошибок', errors.length === 0, errors);
      await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL сценарий прерван: ' + (e.stack || e)); }
  finally { S.admin(`update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`); await browser.close(); server.close(); }
  console.log(failed ? `before_paid_v164: не пройдено ${failed}` : 'before_paid_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
