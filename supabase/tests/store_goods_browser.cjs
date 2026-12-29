// Аудит 119, п. 835 на закрытом стенде, Chromium: витрина магазина целиком, глазами гостя.
//  · 200 товаров в наличии → «Товары в наличии: 200», по 40 с «Показать ещё», последняя порция открывается;
//  · поиск по названию — только когда товаров больше сорока; пусто — словами; «Хочу такой» берёт нужный товар и после поиска;
//  · 390 и 1280, светлая и тёмная.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/store_goods_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12135), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1000, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, boss = S.addUser('goods' + n);
    admin(`insert into hochu_social_private.licenses(user_id,plan,valid_until,reason) values (${q(boss.id)},'business',now()+interval '30 days','Стенд: витрина') on conflict(user_id) do update set plan=excluded.plan,valid_until=excluded.valid_until`);
    const store = (slug, count) => {
      const shop = admin(`insert into hochu_growth_private.shops (owner_id,name,url,city,active) values (${q(boss.id)},'Сфера звука','https://shop.example/','Пермь',true) returning id`).split('\n')[0];
      admin(`insert into hochu_growth_private.products (shop_id,sku,title,category,brand,price,stock,url,active) select ${q(shop)},'S'||i,case when i % 50 = 0 then 'Усилитель ламповый ' else 'Колонка полочная ' end||lpad(i::text,3,'0'),'Электроника','',1000+i,1,'https://shop.example/'||i,true from generate_series(1,${count}) i;
        insert into hochu_social_private.storefronts (shop_id,slug,about,color,enabled) values (${q(shop)},${q(slug)},'Звук для дома','#526f5b',true)`);
      return shop;
    };
    const big = 'sfera-' + n, small = 'mini-' + n;
    store(big, 200); store(small, 12);
    const state = page => page.evaluate(() => { const m = document.querySelector('.overlay.show #modal'); return { text: m.innerText.replace(/[\s\u00a0]+/g, ' '), rows: m.querySelectorAll('.store-goods-v164 li').length, more: m.querySelector('[data-action="store-more"]')?.textContent || '', find: !!m.querySelector('#storeFindV164'), wide: m.scrollWidth - m.clientWidth, last: [...m.querySelectorAll('.store-goods-v164 b')].at(-1)?.textContent }; });
    const rows = (page, count) => until(page, k => document.querySelectorAll('.overlay.show .store-goods-v164 li').length === k, count);
    for (const [width, height, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [1280, 900, 'light'], [1280, 900, 'dark']]) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, desktop: width > 600, context: { viewport: { width, height }, colorScheme: scheme } }), page = await st.open('?store=' + big), tag = `${width}, ${scheme === 'dark' ? 'тёмная' : 'светлая'}`;
      await rows(page, 40);
      let s = await state(page);
      check(`${tag}: «Товары в наличии: 200», первая порция — 40, есть поиск и «Показать ещё 40»`, /Товары в наличии: 200/.test(s.text) && s.rows === 40 && s.more === 'Показать ещё 40' && s.find && s.wide <= 0, s);
      await shot(page, `store-${width}-${scheme}`);
      if (scheme === 'light') {
        for (const k of [80, 120, 160, 200]) { await page.click('[data-action="store-more"]'); await rows(page, k); }
        s = await state(page);
        check(`${tag}: последняя порция открылась, кнопки больше нет`, s.rows === 200 && !s.more && s.last === 'Усилитель ламповый 200', s);
        check(`${tag}: фокус — на первом товаре новой порции`, await page.evaluate(() => [...document.querySelectorAll('.store-goods-v164 li')].indexOf(document.activeElement)) === 160);
        await page.fill('#storeFindV164', 'УСИЛИТЕЛЬ'); await rows(page, 4); s = await state(page);
        check(`${tag}: поиск — «Нашлось: 4», общее число прежнее, поле и фокус на месте`, /Товары в наличии: 200/.test(s.text) && /Нашлось: 4/.test(s.text) && s.rows === 4 && !s.more && await page.evaluate(() => document.activeElement.id) === 'storeFindV164', s);
        await shot(page, `store-find-${width}`);
        await page.fill('#storeFindV164', 'холодильник'); await rows(page, 0); s = await state(page);
        check(`${tag}: ничего не нашлось — словами`, /С таким названием ничего нет/.test(s.text), s);
        await page.fill('#storeFindV164', ''); await rows(page, 40);
        await page.fill('#storeFindV164', 'усилитель ламповый 1'); await rows(page, 2);
        const picked = await page.evaluate(() => { let got = null; const was = openRequest; openRequest = x => { got = x; }; document.querySelectorAll('.store-goods-v164 [data-action="store-want"]')[1].click(); openRequest = was; return got; });
        check(`${tag}: «Хочу такой» берёт товар из найденного`, picked?.title === 'Усилитель ламповый 150', picked);
      }
      check(`${tag}: ошибок на странице нет`, !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
      await st.ctx.close();
    }
    const st = await S.openBrowser(browser, { origin: ORIGIN, context: { viewport: { width: 390, height: 844 } } }), page = await st.open('?store=' + small);
    await rows(page, 12); const s = await state(page);
    check('12 товаров: ни поиска, ни «Показать ещё»', /Товары в наличии: 12/.test(s.text) && s.rows === 12 && !s.more && !s.find, s);
  } catch (error) { failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
