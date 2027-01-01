// ГИММИ 164.3.120 (просьбы владельца по снимкам с телефона), Chromium на закрытом стенде:
//  · своё желание: «за штуку» — рядом с ценой, колокольчик и «Поделиться» — в той же строке справа, отдельных строк у них нет;
//  · колокольчик включает и выключает уведомления о новых предложениях, пояснение — в «Активности желания»;
//  · стрелка «назад» и «Назад» браузера возвращают в то окно, откуда человек пришёл, даже если новое окно в историю не записалось;
//  · «Хочу» в нижнем меню главной открывает новое желание с любого места страницы.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/own_row_back_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8791), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const wish = (who, title, text) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, ${q(text)}, 'Электроника', 'Екатеринбург', 100000) returning id`).trim(); };
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const title = page => page.evaluate(() => document.getElementById('overlay').classList.contains('show') ? document.querySelector('#modal .modalhead h2').textContent : 'страница ' + mode);
const named = (page, t) => until(page, x => document.getElementById('overlay').classList.contains('show') && document.querySelector('#modal .modalhead h2')?.textContent === x, t);
const row = page => page.evaluate(() => {
  const box = s => { const r = document.querySelector('#modal .request-price-v49 ' + s)?.getBoundingClientRect(); return r && r.width ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null; };
  const range = document.createRange(), price = document.querySelector('#modal .request-price-v49 .price'); range.selectNodeContents(price);
  return { price: { r: range.getBoundingClientRect().right, b: box('.price').b }, unit: box('.unit-near-v122'), bell: box('[data-wish-bell]'), share: box('[data-on-click^="shareWish("]'), edit: box('.wedit-v164'),
    tools: document.getElementById('wishToolsV33')?.getBoundingClientRect().height, wide: document.getElementById('modal').scrollWidth - document.getElementById('modal').clientWidth };
});

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('ob' + n), seller = S.addUser('os' + n);
    S.admin(`update auth.users set created_at = now() - interval '90 days' where id in (${q(buyer.id)}, ${q(seller.id)})`);
    const one = wish(buyer, 'Телефон ' + n, 'Бюджет указан за штуку'), bare = wish(buyer, 'Лампа ' + n, '');
    const open = async (who, width) => {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: width > 700, context: { viewport: { width, height: 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }) } }), page = await st.open();
      await until(page, () => typeof requests !== 'undefined' && requestsReadyV138 && !!user && !!profile, null, 30000);
      return { st, page };
    };
    const show = async (page, id) => { await page.evaluate(x => showRequest(x), id); await until(page, () => !!document.querySelector('#modal [data-wish-bell]') && !!document.querySelector('#modal .insight-v151[data-ready]')); await S.settle(page, 3000, 500); };

    console.log('— строка с ценой');
    for (const width of [390, 320, 1280]) {
      const { st, page } = await open(buyer, width);
      await show(page, one);
      const a = await row(page);
      check(`${width}: «за штуку» сразу за ценой`, a.unit && a.unit.l - a.price.r >= 0 && a.unit.l - a.price.r < 24 && a.unit.t < a.price.b, a);
      check(`${width}: колокольчик и «Поделиться» справа в той же строке`, a.bell && a.share && a.bell.t < a.price.b && Math.abs(a.bell.t - a.share.t) < 2 && a.bell.r <= a.share.l && a.bell.l >= a.unit.l, a);
      check(`${width}: «Редактировать» — следующей строкой, отдельной строки у колокольчика нет, окно не шире экрана`, a.edit && a.edit.t >= a.bell.b && !a.tools && a.wide <= 0, a);
      await show(page, bare);
      const b = await row(page);
      check(`${width}: «Бюджет: за штуку или за всё — не указано» — строкой под ценой, кнопки на месте`, b.unit && b.unit.t >= b.price.b && b.bell.t < b.price.b, b);
      if (width === 390) {
        const on = () => page.evaluate(() => document.querySelector('#modal [data-wish-bell]')?.getAttribute('aria-pressed')), was = await on();
        await page.click('#modal [data-wish-bell]');
        check('колокольчик переключается на месте и остаётся один', (await until(page, x => document.querySelector('#modal [data-wish-bell]')?.getAttribute('aria-pressed') !== x, was)) && await page.evaluate(() => document.querySelectorAll('#modal [data-wish-bell]').length === 1 && !!document.querySelector('.request-price-v49 [data-wish-bell]')), await on());
        check('выбор сохранён на сервере', (await page.evaluate(async id => String((await outcomesRpcV33('watch_get', { id })).enabled), bare)) === (was === 'true' ? 'false' : 'true'));
        check('пояснение об уведомлениях — в «Активности желания»', await page.evaluate(() => /О новых предложениях сообщим/.test(document.querySelector('#modal .insight-foot-v151').textContent)));
      }
      check(`${width}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    {
      const { st, page } = await open(seller, 390);
      await page.evaluate(x => showRequest(x), one); await until(page, () => !!document.querySelector('#modal .request-price-v49 .unit-near-v122')); await S.settle(page, 3000, 500);
      const a = await row(page);
      check('чужое желание: «за штуку» тоже рядом с ценой', a.unit && a.unit.l - a.price.r >= 0 && a.unit.l - a.price.r < 24 && a.unit.t < a.price.b, a);

      check('чужое желание: строки «Бюджет указан за штуку» под ценой нет', await page.evaluate(() => !/Бюджет указан/.test(document.getElementById('modal').innerText)));

      console.log('— «назад» возвращает туда, откуда пришёл');
      const DESK = 'Кабинет продавца', desk = async () => { await page.evaluate(() => { closeModal(); navigate('profile'); }); await S.settle(page, 300); await page.evaluate(() => openSellerCabinetV36()); await named(page, DESK); await until(page, () => !!document.querySelector('#modal .desk-tile-v164')); };
      const tile = fn => page.evaluate(f => document.querySelector(`#modal [data-action="desk-tile"][data-fn="${f}"]`).click(), fn), arrow = () => page.click('#modal .back-arrow-v50');
      for (const [fn, name] of [['openPointSigns', 'Табличка для магазина'], ['openReplyTemplates', 'Шаблоны ответов'], ['openSellerStatistics', 'Статистика продавца'], ['openBusinessVerification', 'Проверка статуса продавца'], ['openPrivateQuotes', 'Закрытые скидки и автоторг']]) {
        await desk(); await tile(fn);
        const came = await named(page, name); await arrow();
        check(`${name} → стрелка → кабинет`, came && await named(page, DESK), await title(page));
      }
      await arrow();
      check('из кабинета стрелка ведёт на профиль', await until(page, () => !document.getElementById('overlay').classList.contains('show') && mode === 'profile'), await title(page));
      await S.settle(page, 500); await desk(); await S.settle(page, 500); await tile('openBusinessVerification'); await named(page, 'Проверка статуса продавца'); await S.settle(page, 500);
      await page.goBack();
      check('«Назад» браузера — тоже в кабинет', await named(page, DESK), await title(page));
      await S.settle(page, 500); await page.goBack();
      check('ещё раз «Назад» — на профиль, сайт не закрывается', await until(page, () => !document.getElementById('overlay').classList.contains('show') && mode === 'profile'), await title(page));
      await desk(); await tile('openPointSigns'); await named(page, 'Табличка для магазина'); await until(page, () => !!document.querySelector('#modal [data-action="point-shop-v164"]'));
      await page.click('#modal [data-action="point-shop-v164"]');
      const shop = await named(page, 'Мой магазин'); await arrow(); const sign = await named(page, 'Табличка для магазина'); await arrow();
      check('кабинет → табличка → магазин: стрелка проходит тот же путь обратно', shop && sign && await named(page, DESK), await title(page));
      await page.evaluate(() => { closeModal(); openProfileSettingsV36(); }); await named(page, 'Настройки'); await S.settle(page, 500);
      await page.evaluate(() => [...document.querySelectorAll('#modal button')].find(b => /Чёрный список/.test(b.textContent)).click());
      const list = await named(page, 'Чёрный список'); await arrow();
      check('Настройки → Чёрный список → стрелка → Настройки', list && await named(page, 'Настройки'), await title(page));

      console.log('— «Хочу»');
      await page.evaluate(() => { closeModal(); navigate('home'); }); await S.settle(page, 800);
      await page.evaluate(() => scrollTo(0, 900)); await S.settle(page, 500);
      const y = await page.evaluate(() => Math.round(scrollY));
      await page.click('.bottom .want-dock-v66');
      const form = await until(page, () => !!document.querySelector('.overlay.show #modal form [name=title]'));
      check('«Хочу» в середине главной открывает форму', form && y > 300);
      await page.evaluate(() => closeModal());
      check('закрыл форму — главная на том же месте', await until(page, v => Math.abs(scrollY - v) < 40, y, 3000), [y, await page.evaluate(() => scrollY)]);
      await page.evaluate(() => { document.getElementById('wishInputV64').value = 'Кофемашина'; });
      await page.click('.bottom .want-dock-v66');
      check('набранное в поле главной переносится в форму', await until(page, () => document.querySelector('.overlay.show #modal form [name=title]')?.value === 'Кофемашина'));
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('— гость');
    S.admin(`set session_replication_role=replica; update public.requests set description = 'Модель: Аэро' || chr(10) || 'Бюджет указан за штуку' where id = ${q(one)}`);
    const old = wish(buyer, 'Квартира ' + n, ''); S.admin(`set session_replication_role=replica; update public.requests set description = 'Бюджет указан за месяц' where id = ${q(old)}`);
    for (const width of [390, 1280]) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, desktop: width > 700, context: { viewport: { width, height: 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }) } }), page = await st.open();
      await until(page, () => typeof requests !== 'undefined' && requestsReadyV138, null, 30000);
      for (const [id, unit] of [[one, 'за штуку'], [old, 'за месяц']]) {
        await page.evaluate(x => showRequest(x), id); await S.settle(page, 3000, 500);
        const see = await page.evaluate(() => ({ unit: [...document.querySelectorAll('#modal .request-price-v49 .unit-near-v122')].map(x => x.textContent).join('|'), text: document.getElementById('modal').innerText, empty: [...document.querySelectorAll('#modal .request-details-v51')].some(x => !x.childElementCount) }));
        check(`гость, ${width}: «${unit}» у цены один раз, строки «Бюджет указан…» нет`, see.unit === unit && !/Бюджет указан/.test(see.text) && !see.empty, see);
        /* После торгов раздела предложений в окне нет: единица у цены всё равно стоит. */
        await page.evaluate(x => { document.querySelector('#modal .wish-offers-v132')?.remove(); document.querySelector('#modal .unit-near-v122')?.remove(); }, id); await S.settle(page, 1500, 400);
        check(`гость, ${width}: без раздела предложений «${unit}» тоже у цены`, await until(page, u => document.querySelector('#modal .request-price-v49 .unit-near-v122')?.textContent === u, unit, 3000));
      }
      { await page.evaluate(x => showRequest(x), one); await S.settle(page, 3000, 500); const a = await row(page); check(width + ': гость: единица сразу за ценой', a.unit && a.unit.l - a.price.r >= 0 && a.unit.l - a.price.r < 24 && a.unit.t < a.price.b, a); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/guest.png' }); }
      check(`гость, ${width}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nown_row_back_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
