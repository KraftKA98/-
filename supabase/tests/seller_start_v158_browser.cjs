// ГИММИ 158 (AUDIT-106): новый продавец → «Что ты продаёшь и где» → подписка на раздел → видит подходящие желания
// (в т. ч. из подкатегорий) → «Предложить» открывает форму предложения. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8972), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('ssb' + n), seller = S.addUser('sss' + n), q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Смартфон старт ${n}','Новый','Телефоны и аксессуары','Екатеринбург',30000,now()+interval '30 days','open'),
      (${q(buyer.id)},'Диван старт ${n}','Угловой','Мебель','Екатеринбург',40000,now()+interval '30 days','open');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: seller, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open();
    await p.waitForFunction(() => !!user && typeof profile !== 'undefined' && !!profile); await p.evaluate(() => refreshAll());
    await p.evaluate(() => navigate('sellers'));
    await p.click('[data-s-start-v100]');
    await p.waitForSelector('[data-seller-start-v158]', { timeout: 15000 }).catch(() => null);
    const form = await p.evaluate(() => ({ title: document.getElementById('dialogTitleV138')?.innerText || '', cats: document.querySelectorAll('[data-seller-start-v158] [name=cat]').length, city: document.querySelector('[data-seller-start-v158] [name=city]')?.value }));
    check('после «Выбрать категории» — экран «Что ты продаёшь и где» с разделами и городом из профиля (анкеты по пути нет)', form.title === 'Что ты продаёшь и где' && form.cats >= 20 && form.city === 'Екатеринбург', form);
    await p.click('[data-seller-start-v158] [type=submit]');
    check('без раздела — подсказка, подписок нет', /хотя бы один раздел/.test(await p.innerText('[data-seller-start-error]')) && one(`select count(*) from public.seller_subscriptions where seller_id=${q(seller.id)}`) === '0');
    for (const name of ['Электроника', 'Мебель', 'Спорт']) await p.locator('.seller-tile-v164', { hasText: name }).first().click();
    check('отмечены три раздела', await p.locator(`[data-seller-start-v158] [name=cat]:checked`).count() === 3);
    check('больше трёх разделов выбрать нельзя', await p.locator('[data-seller-start-v158] [name=cat]:disabled').count() >= 17);
    await p.click('[data-seller-start-v158] [type=submit]');
    await p.waitForSelector('[data-seller-start-done-v158]', { timeout: 15000 }).catch(() => null);
    check('сохранены три подписки на разделы в городе', one(`select string_agg(category||'/'||city, ',' order by category) from public.seller_subscriptions where seller_id=${q(seller.id)}`) === 'Мебель/Екатеринбург,Спорт/Екатеринбург,Электроника/Екатеринбург');
    const found = await p.evaluate(() => document.querySelector('[data-seller-start-done-v158]')?.innerText || '');
    check('сразу видны подходящие желания, включая подкатегорию раздела', found.includes('Смартфон старт') && found.includes('Диван старт'), found.slice(0, 300));
    await p.locator('[data-action="seller-start-offer-v158"]').first().click();
    await p.waitForSelector('#modal form[data-on-submit*="sendOffer"]', { timeout: 10000 }).catch(() => null);
    check('«Предложить» открывает форму предложения', await p.locator('#modal form[data-on-submit*="sendOffer"]').count() === 1);
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('без горизонтальной прокрутки', scroll <= 1, scroll);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
