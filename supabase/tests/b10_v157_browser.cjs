// ГИММИ 157.10 (CL2-ADM-01, ADM-02, ADM-07, NEW-04, BIZ-02): «Состояние сайта» ведёт в CONTROL → Здоровье с лимитами тарифа,
// приглашение продавцу и подсказки покупателю, пилотная ниша, обложки без платного /render, старая вещь в форме желания,
// оценка в форме предложения, настройки писем и отписка по ссылке. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8962), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('b10b' + n), seller = S.addUser('b10s' + n), owner = S.addUser('b10o' + n);
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  S.admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  const rid = one(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at) values (${q(buyer.id)},'Ноутбук б10-${n}','Для учёбы','Компьютеры','Екатеринбург',60000,now()+interval '30 days','open',now()-interval '30 hours') returning id;`).trim();
  // Второе желание той же категории — без предложений, для очереди «Без предложений».
  const rid3 = one(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at) values (${q(buyer.id)},'Монитор б10-${n}','27 дюймов','Компьютеры','Екатеринбург',25000,now()+interval '30 days','open',now()-interval '30 hours') returning id;`).trim();
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const render = [];
  try {
    /* ---------- NEW-04: старая вещь прямо в форме нового желания ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: ctx });
    let p = await st.open();
    p.on('request', r => { if (/\/storage\/v1\/render\//.test(r.url())) render.push(r.url()); });
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(() => openRequest({ title: 'Смартфон б10 ' + Date.now(), category: 'Электроника' }));
    const form = '.overlay.show .modal form';
    await p.waitForSelector(form + ' [data-trade-new]', { state: 'attached', timeout: 15000 }).catch(() => null);
    check('форма желания: блок «Сдам старый в зачёт» (свёрнут)', await p.evaluate(f => { const d = document.querySelector(f + ' [data-trade-new]'); return !!d && !d.open; }, form));
    // Заполняем форму программно и проходим шаги мастера до публикации.
    await p.evaluate(f => {
      const el = document.querySelector(f);
      el.querySelector('[data-trade-new]').open = true;
      el.elements.trade_model.value = 'Galaxy S21'; el.elements.trade_memory.value = '256 ГБ';
      el.querySelector('[name=trade_condition][value=excellent]').checked = true;
      el.elements.budget.value = '70000'; el.elements.city.value = 'Екатеринбург';
    }, form);
    for (let i = 0; i < 4 && !await p.locator(form + ' [type=submit]').isVisible(); i += 1) {
      const b = p.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first();
      if (!await b.count()) break;
      await b.click();
    }
    await p.locator(form + ' [type=submit]').click();
    const confirm = p.locator('#wishPublishConfirmV42');
    await confirm.waitFor({ timeout: 4000 }).catch(() => null);
    if (await confirm.count()) await confirm.click();
    const newId = await p.waitForFunction(b => requests.find(r => r.buyer_id === b && /^Смартфон б10/.test(r.title))?.id, buyer.id, { timeout: 20000 }).then(h => h.jsonValue()).catch(() => null);
    await p.waitForFunction(() => /Galaxy S21/.test(document.querySelector('.tradein-v157')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    check('зачёт из формы: сохранён после публикации', !!newId && one(`select model||' '||memory||' '||condition from gimmi_trade157_private.wishes where request_id=${q(newId || '00000000-0000-0000-0000-000000000000')}`) === 'Galaxy S21 256 ГБ excellent', newId);
    check('ADM-07: обложки не запрашивают платный /render', render.length === 0, render.slice(0, 2));
    // BIZ-02: настройки писем в окне «Уведомления».
    await p.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openNotificationsV36(); });
    await p.waitForSelector('#mailPrefsV157 [data-mail-kind="offers"]', { timeout: 15000 }).catch(() => null);
    check('уведомления: три переключателя писем, все включены', await p.evaluate(() => [...document.querySelectorAll('#mailPrefsV157 [data-mail-kind]')].filter(x => x.checked).length) === 3);
    await p.evaluate(() => { const d = document.querySelector('.notice-settings-v158'); if (d) d.open = true; }); // 158: настройки свёрнуты под событиями
    // 164.3.88 (п. 261): частота писем о подходящих желаниях.
    check('уведомления: частота писем о новых желаниях — «сразу, но не чаще раза в час»', await p.inputValue('#mailPrefsV157 [data-mail-pace]') === 'hour');
    await p.selectOption('#mailPrefsV157 [data-mail-pace]', 'day');
    await p.waitForFunction(() => !document.querySelector('#mailPrefsV157 [data-mail-pace]').disabled, null, { timeout: 10000 }).catch(() => null);
    check('уведомления: частота сохранена в базе', one(`select wishes from gimmi_mailpref157_private.prefs where user_id=${q(buyer.id)}`) === 'day');
    await p.click('#mailPrefsV157 [data-mail-kind="questions"]');
    await p.waitForFunction(() => !document.querySelector('#mailPrefsV157 [data-mail-kind="questions"]').disabled, null, { timeout: 10000 }).catch(() => null);
    check('уведомления: письма о вопросах выключены в базе', one(`select questions from gimmi_mailpref157_private.prefs where user_id=${q(buyer.id)}`) === 'f');
    await st.ctx.close();

    /* ---------- продавец: оценка в форме предложения ---------- */
    S.runAs(buyer, `select public.gimmi_tradein_v157('set', jsonb_build_object('request_id', ${q(rid)}, 'model', 'MacBook Air M1', 'memory', '8/256', 'condition', 'good'))`);
    st = await S.openBrowser(browser, { origin, startAs: seller, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(id => openOffer(id), rid);
    await p.waitForSelector('#modal [data-trade-offer] [name=trade_est_v157]', { timeout: 15000 }).catch(() => null);
    check('форма предложения: видно старую вещь покупателя и поле оценки', /MacBook Air M1/.test(await p.evaluate(() => document.querySelector('#modal [data-trade-offer]')?.innerText || '')));
    await p.fill('#modal [name=price]', '58000');
    await p.fill('#modal [name=trade_est_v157]', '30 000');
    const desc = p.locator('#modal textarea[name=description]');
    if (await desc.count() && await desc.isVisible()) await desc.fill('Новый, гарантия год');
    await p.locator('#modal form [type=submit]').click();
    await p.waitForFunction(r => offers.some(o => o.request_id === r && o.seller_id === user.id), rid, { timeout: 20000 }).catch(() => null);
    let est = '';
    for (let i = 0; i < 20 && !est; i += 1) { est = one(`select coalesce(max(e.value)::int::text,'') from gimmi_trade157_private.estimates e join public.offers o on o.id=e.offer_id where o.request_id=${q(rid)}`); if (!est) await new Promise(r => setTimeout(r, 300)); }
    check('оценка из формы предложения сохранена: 30 000', est === '30000', est);
    await st.ctx.close();

    /* ---------- BIZ-02: письма о вопросах, настройки и отписка ---------- */
    S.admin(`update gimmi_mailpref157_private.prefs set questions=true where user_id=${q(buyer.id)}`);
    S.admin(`insert into hochu_questions_private.questions (request_id, author_id, body, question_key) values (${q(rid)}, ${q(seller.id)}, 'Какой объём памяти нужен?', 'b10-${n}')`);
    const qm = S.admin(`select kind||'|'||body from gimmi_mail157_private.outbox where recipient=${q(buyer.id)} and request_id=${q(rid)} and kind='question'`);
    check('письма: вопрос продавца — письмо покупателю со ссылкой «Отписаться»', /question\|/.test(qm) && /\?unsubscribe=[0-9a-f-]{36}&kind=questions/.test(qm), qm.slice(0, 200));
    const token = one(`select token from gimmi_mailpref157_private.prefs where user_id=${q(buyer.id)}`);
    st = await S.openBrowser(browser, { origin, context: ctx });
    p = await st.ctx.newPage();
    await p.goto(origin + '?unsubscribe=' + token + '&kind=offers');
    await p.waitForFunction(() => /больше не придут/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 20000 }).catch(() => null);
    check('отписка по ссылке без входа: понятное сообщение, токен убран из адреса', /о новых предложениях больше не придут/.test(await p.evaluate(() => document.getElementById('modal')?.innerText || '')) && !/unsubscribe/.test(p.url()), p.url());
    check('отписка: письма о предложениях выключены, остальные — нет', one(`select offers::text||' '||chosen::text from gimmi_mailpref157_private.prefs where user_id=${q(buyer.id)}`) === 'false true');
    S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) select id, ${q(seller.id)}, 1000, 'Проверка письма' from public.requests where buyer_id=${q(buyer.id)} and title like 'Смартфон б10%' limit 1`);
    S.admin(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): письмо ставится заданием диспетчера
    check('после отписки письмо о предложении не ставится в очередь', one(`select count(*) from gimmi_mail157_private.outbox o join public.requests r on r.id=o.request_id where o.recipient=${q(buyer.id)} and o.kind='offers' and r.title like 'Смартфон б10%'`) === '0');
    await st.ctx.close();

    /* ---------- владелец: «Состояние сайта», лимиты, приглашение, подсказки, ниша ---------- */
    st = await S.openBrowser(browser, { origin, startAs: owner, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isOwner !== 'undefined' && isOwner, null, { timeout: 10000 }).catch(() => null);
    await p.evaluate(() => navigate('owner'));
    await p.waitForSelector('#todayV157 .today-tile-v157', { timeout: 20000 }).catch(() => null);
    await p.click('#owner button:has-text("Состояние сайта")');
    await p.waitForFunction(() => /Лимиты бесплатного тарифа/.test(document.querySelector('[data-c156="health"]')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    const h = await p.evaluate(() => document.querySelector('[data-c156="health"]')?.innerText || '');
    check('«Состояние сайта» открывает CONTROL → Здоровье с лимитами базы и хранилища', /База данных/.test(h) && /Хранилище фото/.test(h) && /из 500/.test(h), h.slice(0, 200));
    check('Здоровье: ссылка на Supabase Usage и счётчик вызовов функций', /Вызовы функций с сервера/.test(h) && await p.locator('[data-c156="health"] a[href*="/usage"]').count() === 1);
    check('прежнее окно статистики доступно в «Подробной аналитике»', await p.locator('.owner-details-v157 [data-go="classic"]').count() === 1);
    await p.evaluate(() => showControlV156('concierge'));
    await p.waitForSelector('[data-c156-form="niche"]', { timeout: 15000 }).catch(() => null);
    // Новый аудит, п. 408: настройка ниши и пояснения свёрнуты под списком, приглашение и подсказки — внутри строки желания.
    await p.click('details:has([data-c156-form="niche"]) > summary');
    await p.selectOption('[data-c156-form="niche"] [name=niche]', 'Компьютеры');
    await p.click('[data-c156-form="niche"] [type=submit]');
    await p.waitForFunction(t => [...document.querySelectorAll('[data-c157-wish]')].some(x => x.innerText.includes(t) && /пилотная ниша/.test(x.innerText)), 'Монитор б10-' + n, { timeout: 15000 }).catch(() => null);
    const box = p.locator('[data-c157-wish]', { hasText: 'Монитор б10-' + n });
    check('пилотная ниша сохранена и желание помечено', one(`select value from gimmi_own157_private.settings where key='pilot_niche'`) === 'Компьютеры' && /пилотная ниша/.test(await box.innerText()));
    await box.locator('[data-c156-act="wish-more"]').click();
    const invite = await box.locator('[data-c156-act="copy"]').first().getAttribute('data-text');
    check('приглашение продавцу: название, бюджет и ссылка на желание', invite.includes('Монитор б10-' + n) && /25\s000 ₽/.test(invite) && invite.includes('?wish=' + rid3), invite);
    check('подсказки покупателю: 4 готовых текста', await box.locator('.c157-tips [data-c156-act="copy"]').count() === 4);
    S.admin(`delete from gimmi_own157_private.settings where key='pilot_niche'`);
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('CONTROL без горизонтальной прокрутки страницы', scroll <= 1, scroll);
    await st.ctx.close();
    check('лимиты: задача ежедневной сверки в диспетчере', one(`select count(*) from gimmi_ops_v151.tasks where name='gimmi-limits-v157' and enabled`) === '1');
    let denied = '';
    try { denied = S.runAs(buyer, `select public.gimmi_owner_v157('usage')`); } catch (e) { denied = String(e.message || e); }
    check('лимиты: посторонний не видит счётчик', /администратор/.test(denied), denied.slice(0, 200));
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_owners where user_id=${q(owner.id)}`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
