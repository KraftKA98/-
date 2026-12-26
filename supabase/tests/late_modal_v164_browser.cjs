// Новый аудит, п. 533: опоздавшее окно не закрывает то, что человек открыл за время ожидания.
// Сбой: окно показывалось после ответа сервера без проверки. Человек нажимал «Срок желания», не дожидался, открывал
// «Новое желание» и писал — через пару секунд ответ приходил, и окно срока заменяло форму вместе с набранным текстом.
// 1) Три разных окна (срок желания, распространение данных, аналитика спроса): ответ задержан на 2,5 с, человек открывает
//    «Новое желание» и пишет 4 секунды — форма и текст на месте, опоздавшее окно не появилось.
// 2) Пока ответа нет, сразу видно окно-заготовку «Загружаем…»; дождался — на его месте настоящее окно.
// 3) Ошибка ответа: заготовка убрана, показано сообщение. 4) Закрыл заготовку до ответа — окно не всплывает.
// 5) Кнопка нажата из открытого окна (карточка желания): карточка на месте, через 0,7 с «Загружаем…», потом окно срока.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9409), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('g22l' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Самокат ${n}','Описание','Спорт','Екатеринбург',9000,now()+interval '10 days','open');
    set session_replication_role=origin`);
  const wish = S.admin(`select id from public.requests where buyer_id=${q(buyer.id)}`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    /* Задержка ответа: какой запрос, на сколько, чем ответить (null — как обычно). */
    let hold = null, served = 0;
    await st.ctx.route(/\/rest\/v1\//, async route => {
      const request = route.request();
      if (request.method() === 'OPTIONS' || !hold || !hold.match(request)) return route.fallback();
      const now = hold; if (now.once) hold = null;
      await sleep(now.ms);
      served++;
      if (now.fail) return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST100', message: 'сбой стенда', details: null, hint: null }) }).catch(() => null);
      return route.fallback();
    });
    const p = await st.open(); await S.noBatch(p); await S.settle(p, 12000, 1200);
    const lifetimeRead = r => r.method() === 'GET' && /\/rest\/v1\/requests\?/.test(r.url()) && r.url().includes('id=eq.' + wish);
    const rpc = name => r => r.method() === 'POST' && r.url().endsWith('/rpc/' + name);
    const view = () => p.evaluate(() => ({
      shown: document.getElementById('overlay').classList.contains('show'), title: document.querySelector('#modal .modalhead h2')?.textContent || '',
      typed: document.querySelector('#modal form [name=title]')?.value ?? null, loader: document.querySelector('#modal .loader')?.textContent || '',
      form: !!document.getElementById('requestLifetimeForm'), toast: getComputedStyle(document.getElementById('toast')).display !== 'none' ? document.getElementById('toast').textContent : ''
    }));
    const text = 'Хочу велосипед для ребёнка';

    /* ---------- 1. три окна: ответ опоздал, человек уже пишет желание ---------- */
    const cases = [
      ['срок желания', id => { void openRequestLifetime(id); }, lifetimeRead],
      ['распространение данных', () => { void openPublicityV157(); }, rpc('gimmi_publicity_v157')],
      ['аналитика спроса', () => { void openProDemandAnalyticsV191(); }, rpc('hochu_pro_demand_analytics_v191')]
    ];
    for (const [name, open, match] of cases) {
      await p.evaluate(() => { if (document.getElementById('overlay').classList.contains('show')) closeModal(); navigate('home'); }); await S.settle(p, 3000, 400);
      served = 0; hold = { match, ms: 2500, once: true };
      await p.evaluate(open, wish);
      await sleep(300);
      await p.evaluate(() => openRequest());
      await p.waitForSelector('#overlay.show #modal form [name=title]', { timeout: 5000 });
      await p.locator('#modal form [name=title]').click();
      await p.keyboard.type(text, { delay: 150 });           // около четырёх секунд — ответ приходит посреди набора
      await S.settle(p, 3000, 500);
      const after = await view();
      check(`${name}: запрос был и ответил с задержкой`, served === 1, served);
      check(`${name}: форма «Новое желание» и набранный текст на месте`, after.shown && after.title === 'Новое желание' && after.typed === text, after);
    }
    await p.evaluate(() => closeModal()); await S.settle(p, 3000, 400);

    /* ---------- 2. окно-заготовка, потом настоящее окно ---------- */
    await p.evaluate(() => navigate('home')); await S.settle(p, 3000, 400);
    const calm = await view();
    hold = { match: lifetimeRead, ms: 2500, once: true };
    await p.evaluate(id => { void openRequestLifetime(id); }, wish);
    const early = await view();
    check('подготовка: окон нет', calm.shown === false, calm);
    check('сразу после нажатия — окно-заготовка «Загружаем…» с заголовком будущего окна', early.shown && early.title === 'Подтвердить актуальность' && early.loader === 'Загружаем…' && !early.form, early);
    await p.waitForSelector('#requestLifetimeForm', { timeout: 6000 }).catch(() => null);
    const ready = await view();
    check('ответ пришёл — на месте заготовки настоящее окно', ready.shown && ready.title === 'Подтвердить актуальность' && ready.form && !ready.loader, ready);
    await p.evaluate(() => closeModal()); await S.settle(p, 2000, 300);

    /* ---------- 3. ошибка ответа ---------- */
    hold = { match: lifetimeRead, ms: 800, once: true, fail: true };
    await p.evaluate(id => { void openRequestLifetime(id); }, wish);
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 30000 }).catch(() => null);
    const broken = await view();
    check('ошибка ответа: заготовка убрана, показано сообщение', !broken.shown && !!broken.toast, broken);
    hold = null; await S.settle(p, 3000, 400);

    /* ---------- 4. человек закрыл заготовку до ответа ---------- */
    hold = { match: lifetimeRead, ms: 1500, once: true };
    await p.evaluate(id => { void openRequestLifetime(id); }, wish);
    await sleep(300); await p.evaluate(() => closeModal());
    await sleep(1800); await S.settle(p, 2000, 300);
    const closed = await view();
    check('закрыл заготовку до ответа — окно не всплывает', !closed.shown, closed);

    /* ---------- 5. кнопка в открытом окне ---------- */
    await p.evaluate(id => showRequest(id), wish); await p.waitForSelector('#overlay.show #modal', { timeout: 8000 }); await S.settle(p, 6000, 600);
    const card = await view();
    hold = { match: lifetimeRead, ms: 2500, once: true };
    await p.evaluate(id => { void openRequestLifetime(id); }, wish);
    await sleep(1200);
    const waiting = await view();
    check('кнопка в карточке: карточка на месте, через 0,7 с сообщение «Загружаем…»', waiting.shown && waiting.title === card.title && waiting.toast === 'Загружаем…', { card, waiting });
    await p.waitForSelector('#requestLifetimeForm', { timeout: 6000 }).catch(() => null);
    const over = await view();
    check('ответ пришёл — окно срока показано', over.form && over.title === 'Подтвердить актуальность', over);
    /* Окно с эмодзи в заголовке: оформление убирает значок уже после открытия — проверка «то же окно» должна его узнать. */
    await p.evaluate(() => { closeModal(); void openProSmartAlertsV192(); });
    await p.waitForFunction(() => !/Проверяем статус подписки/.test(document.getElementById('modal').innerText), null, { timeout: 8000 }).catch(() => null);
    const pro = await p.evaluate(() => ({ shown: document.getElementById('overlay').classList.contains('show'), title: document.querySelector('#modal .modalhead h2')?.textContent.trim(), text: document.getElementById('modal').innerText.replace(/\s+/g, ' ').slice(0, 200) }));
    check('окно «PRO · Умные оповещения» (эмодзи в заголовке) после ответа показывает содержимое, а не «Проверяем…»', pro.shown && /PRO · Умные оповещения/.test(pro.title) && !/Проверяем статус подписки/.test(pro.text), pro);
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `late_modal_v164_browser: ошибок ${failed}` : 'late_modal_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
