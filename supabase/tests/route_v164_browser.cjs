// ГИММИ 164 (новый аудит, п. 401) на закрытом стенде, Chromium: у каждого экрана — свой адрес и название вкладки.
//  · каталог с условиями, желание, сделка, чат, профиль → обновить страницу: тот же экран;
//  · «Продавцам» → «Главная» → обновить: главная; «Назад» и «Вперёд» открывают экраны; закрытое окно записей не копит;
//  · в ссылке на продавца только он; текст поиска в адрес не попадает; число непрочитанных в названии остаётся впереди;
//  · вышел — «Назад» не возвращает сделку; другой аккаунт в той же вкладке и гость по адресу сделки её не видят.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/route_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.STAND_PORT || process.env.PORT || 9901), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('rt' + n), seller = S.addUser('rs' + n), other = S.addUser('ro' + n);
    S.admin(`set session_replication_role=replica;
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
        (${q(buyer.id)},'Комод в спальню ${n}','Белый, четыре ящика','Мебель','Казань',18000,now()+interval '20 days','open'),
        (${q(buyer.id)},'Починить кран ${n}','Течёт на кухне','Ремонт техники','Казань',3000,now()+interval '9 days','open'),
        (${q(other.id)},'Самокат детский ${n}','Трёхколёсный','Велосипеды','Казань',6000,now()+interval '9 days','open');
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,is_hidden) values
        (${q(buyer.id)},'Скрытое желание ${n}','Проверка названия','Мебель','Казань',1000,now()+interval '9 days','open',true);
      insert into public.offers (request_id,seller_id,price,description) select id, ${q(seller.id)}, 17000, 'Привезу завтра' from public.requests where buyer_id=${q(buyer.id)} and title like 'Комод%';
      insert into public.offers (request_id,seller_id,price,description) select id, ${q(seller.id)}, 2500, 'Приеду сегодня' from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%';
      insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,${q(buyer.id)},${q(seller.id)},'selected',now() from public.offers where price=2500 and seller_id=${q(seller.id)};
      set session_replication_role=origin`);
    const one = sql => S.admin(sql).trim().split('\n').pop().trim();
    const wish = one(`select id from public.requests where title = ${q('Комод в спальню ' + n)}`), hidden = one(`select id from public.requests where title = ${q('Скрытое желание ' + n)}`),
      foreign = one(`select id from public.requests where title = ${q('Самокат детский ' + n)}`),
      chat = one(`select id from public.offers where price = 17000 and seller_id = ${q(seller.id)}`), deal = one(`select id from public.deals where buyer_id = ${q(buyer.id)}`);

    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
    const page = await st.open('');
    page.setDefaultTimeout(15000);
    /* маршрут «успокоился»: запись истории и адрес соответствуют тому, что на экране */
    const calm = (p = page) => p.waitForFunction(() => {
      if (!window.gimmiRoute) return false;
      const s = gimmiRoute.state();
      return s.here === s.stack[s.idx] && location.pathname + location.search + location.hash === s.address && history.state?.gimmiRouteV164?.i === s.idx;
    }).then(() => true, () => false);
    const at = (p = page) => p.evaluate(() => ({ url: location.search + location.hash, mode, key: document.querySelector('.overlay.show') ? viewCurrentV50?.key : '', title: document.title, idx: gimmiRoute.state().idx }));
    const again = async (p = page) => { await calm(p); await S.reload(p, st); await p.waitForFunction(() => !!window.gimmiRoute && typeof user !== 'undefined' && !!user && requestsReadyV138).catch(() => {}); };
    const opened = (key, p = page) => p.waitForFunction(k => document.querySelector('.overlay.show') && viewCurrentV50?.key === k, key).then(() => true, () => false);

    await page.waitForFunction(i => !!user && requests.some(r => r.id === i) && !!window.gimmiRoute, wish);
    await calm();
    const home = await at();
    check('главная: чистый адрес и прежнее название', home.url === '' && /^ГИММИ — не ищи/.test(home.title), home);

    /* Каталог с условиями */
    await page.evaluate(() => { navigate('catalog'); Object.assign(catalogFilterV2321, { city: 'Казань', max: '20000' }); document.getElementById('search').value = 'секретный поиск'; renderCatalog(); });
    await calm();
    let a = await at();
    const query = new URLSearchParams(a.url);
    check('каталог: адрес с условиями — город и бюджет', query.get('go') === 'catalog' && query.get('city') === 'Казань' && query.get('max') === '20000', a);
    check('текст поиска в адрес и название не попадает', !/секрет|%D1%81%D0%B5%D0%BA/i.test(a.url + a.title) && a.title === 'Каталог желаний · ГИММИ', a);
    await again();
    await page.waitForFunction(() => mode === 'catalog').catch(() => {});
    a = await at();
    check('каталог: после обновления — тот же раздел и те же условия', a.mode === 'catalog' && await page.evaluate(() => catalogFilterV2321.city === 'Казань' && catalogFilterV2321.max === '20000'), a);

    /* Желание */
    await calm();
    const base = (await at()).idx;
    await page.evaluate(i => showRequest(i), wish);
    await calm();
    a = await at();
    check('желание: номер в адресе, название вкладки — по желанию', new URLSearchParams(a.url).get('wish') === wish && a.title === `Комод в спальню ${n} — желание · ГИММИ` && a.idx === base + 1, a);
    await again();
    check('желание: после обновления открыто то же окно', await opened('request:' + wish) && (await at()).mode === 'catalog', await at());
    await calm();
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector('.overlay.show'));
    await calm();
    a = await at();
    check('«Назад»: окно закрыто, раздел и его адрес на месте', a.mode === 'catalog' && !new URLSearchParams(a.url).has('wish') && new URLSearchParams(a.url).get('go') === 'catalog', a);
    await page.goForward();
    check('«Вперёд»: желание открыто снова', await opened('request:' + wish), await at());
    await calm();
    await page.evaluate(() => closeModal());
    await calm();
    a = await at();
    check('закрыл окно — запись снята, а не добавлена', a.idx === base && !new URLSearchParams(a.url).has('wish'), a);
    await page.evaluate(i => showRequest(i), hidden);
    await calm();
    check('скрытое желание: общее название вкладки', (await at()).title === 'Желание · ГИММИ', await at());
    await page.evaluate(() => closeModal());
    await calm();

    /* Сделка, чат, профиль */
    await page.evaluate(i => { navigate('activity'); return openDealFlow(i); }, deal);
    await calm();
    a = await at();
    check('сделка: адрес с номером, название по желанию', new URLSearchParams(a.url).get('deal') === deal && new URLSearchParams(a.url).get('go') === 'activity' && a.title === `Починить кран ${n} — сделка · ГИММИ`, a);
    await again();
    check('сделка: после обновления открыта она же', await opened('deal-flow:' + deal) && (await at()).mode === 'activity', await at());
    await calm();
    await page.evaluate(i => openChat(i), chat);
    await calm();
    a = await at();
    check('чат: адрес с номером, в названии нет имён', new URLSearchParams(a.url).get('chat') === chat && a.title === `Комод в спальню ${n} — чат · ГИММИ` && !/Тест/.test(a.title + a.url), a);
    await again();
    check('чат: после обновления открыт он же', await opened('offer-chat:' + chat), await at());
    await calm();
    await page.evaluate(() => navigate('profile'));
    await calm();
    await again();
    await page.waitForFunction(() => mode === 'profile').catch(() => {});
    a = await at();
    check('профиль: после обновления — профиль', a.mode === 'profile' && a.url === '?go=profile' && a.title === 'Профиль · ГИММИ', a);

    /* «Продавцам» → «Главная» → обновить */
    await calm();
    await page.evaluate(() => navigate('sellers'));
    await calm();
    check('«Продавцам»: прежний адрес #prodavcam', (await at()).url === '#prodavcam', await at());
    await page.evaluate(() => navigate('home'));
    await calm();
    check('«Главная» после «Продавцам»: адрес чистый', (await at()).url === '', await at());
    await again();
    await calm();
    check('обновил главную после «Продавцам» — главная', (await at()).mode === 'home' && (await at()).url === '', await at());

    /* Ссылка на продавца и число непрочитанных */
    await page.evaluate(i => { navigate('catalog'); return showSeller(i); }, seller.id);
    await calm();
    a = await at();
    const link = await page.evaluate(i => sellerPublicLinkV235(i), seller.id);
    check('ссылка на продавца: только он, через общую страницу open/seller/ (п. 613)', link === `${ORIGIN}open/seller/?seller=${seller.id}` && new URLSearchParams(a.url).get('seller') === seller.id, { link, a });
    S.admin(`insert into public.notifications (recipient_id, title, body) values (${q(buyer.id)}, 'Проверка счётчика', 'Одно непрочитанное')`);
    await page.evaluate(() => { closeModal(); return refreshAll(); });
    await page.waitForFunction(() => /^\(1\) /.test(document.title));
    await calm();
    await page.evaluate(() => navigate('activity'));
    await calm();
    a = await at();
    check('закрыл продавца — его нет в адресе; число непрочитанных в названии впереди', !/seller/.test(a.url) && a.title === '(1) Мои дела · ГИММИ', a);

    /* Выход: место забыто */
    await page.evaluate(i => openDealFlow(i), deal);
    await calm();
    await page.evaluate(() => closeModal());
    await calm();
    await page.evaluate(() => signOut('local'));
    await page.waitForFunction(() => !user && mode === 'home');
    await calm();
    check('вышел: адрес главной', (await at()).url === '', await at());
    await page.goBack();
    await calm();
    a = await at();
    check('вышел → «Назад»: сделки и личных разделов нет', !a.key && a.mode === 'home' && !/deal|activity/.test(a.url), a);
    check('ошибок на странице нет', !st.pageErrors.length, st.pageErrors);

    /* Та же вкладка, другой аккаунт: адрес сделки прежнего аккаунта */
    await page.evaluate(v => { sessionStorage.setItem('gimmi_route_v164', JSON.stringify({ u: v.old, f: 0, k: ['page:home'] })); localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v.session); }, { old: buyer.id, session: JSON.stringify(S.session(other)) });
    st.who = other;
    await page.goto(ORIGIN + '?go=activity&deal=' + deal, { waitUntil: 'load' });
    await page.waitForFunction(i => !!window.gimmiRoute && !!user && user.id === i && requestsReadyV138, other.id).catch(async () => check('вход другим аккаунтом', false, await page.evaluate(() => ({ user: user?.id || null, route: !!window.gimmiRoute, ready: requestsReadyV138, token: (localStorage.getItem('sb-vpgzqrwjttyasympoxjm-auth-token') || '').length }))));
    await calm();
    a = await at();
    check('другой аккаунт в той же вкладке: прежнего экрана нет, адрес очищен', !a.key && a.mode === 'home' && a.url === '', a);
    await st.ctx.close();

    /* Гость: личный адрес не открывается, желание по ссылке открывается, «Назад» ведёт на главную */
    const guest = await S.openBrowser(browser, { origin: ORIGIN });
    const g = await guest.open('?deal=' + deal);
    g.setDefaultTimeout(15000);
    await g.waitForFunction(() => !!window.gimmiRoute && requestsReadyV138);
    await calm(g);
    a = await at(g);
    check('гость по адресу сделки: окна нет, адрес очищен', !a.key && a.url === '', a);
    await g.goto(ORIGIN + '?wish=' + foreign, { waitUntil: 'load' });
    check('гость по ссылке на желание: окно желания', await opened('request:' + foreign, g), await at(g).catch(e => String(e)));
    await calm(g);
    a = await at(g);
    check('желание по ссылке: адрес и название', new URLSearchParams(a.url).get('wish') === foreign && a.title === `Самокат детский ${n} — желание · ГИММИ`, a);
    await g.goBack();
    await g.waitForFunction(() => !document.querySelector('.overlay.show') && mode === 'home').catch(() => {});
    await calm(g);
    a = await at(g);
    check('«Назад» из желания по ссылке: главная с чистым адресом, сайт не покинут', a.mode === 'home' && a.url === '' && g.url() === ORIGIN, a);
    check('ошибок на странице гостя нет', !guest.pageErrors.length, guest.pageErrors);
    await guest.ctx.close();
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`route_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
