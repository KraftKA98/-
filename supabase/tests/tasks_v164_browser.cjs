// ГИММИ 164.3.83 (аудит, п. 073): один центр задач — «Мои дела».
// 1) Число дел одинаково в меню, в блоке «Нужно сделать» и в окне уведомлений — у покупателя, продавца и человека без дел.
// 2) Одно дело — одна строка: напоминание не повторяет действие по сделке, предложения по одному желанию — один выбор.
// 3) Отдельного окна «Мои действия» и вкладки «Нужен ответ» нет, лента уведомлений показывает все события.
// 4) Больше двух дел — «Показать ещё» на месте; сбой сервера — «Повторить», а не пустой список.
// Только локальный стенд. Снимки: node supabase/tests/tasks_v164_browser.cjs [папка]
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path');
const SHOTS = process.argv[2] || '';
(async () => {
  const port = Number(process.env.STAND_PORT || 8991), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, buyer = S.addUser('tk1b' + n), seller = S.addUser('tk1s' + n), empty = S.addUser('tk1e' + n);
  const wish = title => S.admin(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
    values (${q(buyer.id)},${q(title)},'Описание','Спорт','Екатеринбург',5000,now()+interval '10 days','open') returning id`).trim().split('\n').pop();
  const offer = (rid, who = seller) => S.admin(`set session_replication_role=replica; insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(who.id)},4500,'Есть в наличии') returning id`).trim().split('\n').pop();
  const note = (who, title, body, rid, oid, at = '1 minute') => S.admin(`set session_replication_role=replica; insert into public.notifications (recipient_id,title,body,request_id,offer_id,created_at)
    values (${q(who.id)},${q(title)},${q(body)},${rid ? q(rid) : 'null'},${oid ? q(oid) : 'null'},now()-interval '${at}')`);
  const w1 = wish('Велосипед городской'), w2 = wish('Палатка на троих'), w3 = wish('Лыжи беговые');
  const second = S.addUser('tk1t' + n);
  const o1 = offer(w1), o2 = offer(w1, second), o3 = offer(w2), o4 = offer(w3);
  // Сделка по третьему желанию: условия не подтвердил никто — действие «Подтвердить условия» у обеих сторон.
  S.admin(`set session_replication_role=replica; insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) values (${q(w3)},${q(o4)},${q(buyer.id)},${q(seller.id)},'selected',now()-interval '4 days')`);
  note(buyer, 'Новое предложение', 'Первое предложение', w1, o1, '50 minutes'); note(buyer, 'Новое предложение', 'Второе предложение', w1, o2, '40 minutes');
  note(buyer, 'Новое сообщение', 'Продавец написал по палатке', null, o3, '30 minutes'); note(buyer, 'Новое сообщение', 'Продавец написал ещё', null, o3, '20 minutes');
  note(buyer, 'Сделка ждёт следующего шага', 'Этап сделки не менялся три дня', w3, o4, '10 minutes');
  note(buyer, 'Новое предложение', 'Устаревшее: продавец выбран', w3, o4, '60 minutes'); note(buyer, 'Проверка ленты', 'Обычное событие', null, null, '5 minutes');
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const ready = p => p.waitForFunction(() => !!window.gimmiTasks && typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  const settle = p => S.settle(p, 12000, 900);
  const nav = p => p.evaluate(() => { const el = document.getElementById('tasksNavV164'); return el.hidden ? '' : el.textContent.trim(); });
  /* Аудит 116, п. 689: дела — одной строкой с числом, список внутри по нажатию. */
  const block = p => p.evaluate(() => { const h = document.getElementById('attentionV53'); h?.querySelector('[data-action="tasks-unfold"][aria-expanded="false"]')?.click(); return { shown: !!h && !h.hidden, count: h?.querySelector('.attention-count-v97')?.textContent.trim() || '', rows: [...(h?.querySelectorAll('article') || [])].map(a => a.querySelector('strong').innerText.trim() + ' | ' + (a.querySelector('.muted')?.innerText.trim() || '')), links: h?.querySelector('.attention-links-v53')?.innerText || '' }; });
  const bell = p => p.evaluate(async () => { await openNotificationsV36(); const h = document.getElementById('noticePanelV36'); return { line: document.getElementById('noticeTasksV164')?.innerText.trim() || '', tabs: h.querySelectorAll('[aria-label="Тип уведомлений"]').length, events: h.querySelectorAll('#notificationsList article.notif').length, text: h.textContent }; });
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  try {
    /* ---------- покупатель ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }), p = await st.open(); await ready(p); await settle(p);
    const home = await nav(p); await shot(p, 'buyer-home');
    check('покупатель: число дел видно в меню уже на главной', home === '3', home);
    await p.evaluate(() => navigate('activity')); await settle(p); await shot(p, 'buyer-activity');
    let b = await block(p);
    check('покупатель: в «Моих делах» то же число и столько же строк', b.shown && b.count === home && b.rows.length === 3, b);
    check('два предложения по одному желанию — одна строка с названием желания', b.rows.filter(x => /Новые предложения · 2 \| Велосипед городской/.test(x)).length === 1, b.rows);
    check('два сообщения одной переписки — одна строка', b.rows.filter(x => /^Новое сообщение/.test(x)).length === 1, b.rows);
    check('напоминание о сделке не повторяет её действие', b.rows.filter(x => /Условия сделки: всё верно\? \| Лыжи беговые/.test(x)).length === 1 && !b.rows.some(x => /Сделка ждёт/.test(x)), b.rows);
    check('предложение по желанию с выбранным продавцом — не дело и отмечено прочитанным', S.admin(`select count(*) from public.notifications where recipient_id=${q(buyer.id)} and body like 'Устаревшее%' and read_at is not null`).trim() === '1', b.rows);
    let g = await bell(p); await settle(p); await shot(p, 'buyer-bell');
    check('уведомления: то же число дел и ссылка на «Мои дела»', g.line === 'Нужно сделать: 3 →', g.line);
    check('уведомления: одна лента без вкладок, все 7 событий на месте', !g.tabs && g.events === 7 && /Обычное событие/.test(g.text) && /Продавец написал по палатке/.test(g.text), { tabs: g.tabs, events: g.events });
    await p.evaluate(() => { closeModal(); navigate('home'); }); await settle(p); await bell(p);
    await p.locator('#noticeTasksV164 [data-action="tasks-open"]').click(); await p.waitForFunction(() => mode === 'activity' && !document.getElementById('overlay').classList.contains('show'), null, { timeout: 8000 }).catch(() => null); await settle(p);
    check('строка в уведомлениях открывает «Мои дела»', await p.evaluate(() => mode === 'activity' && !document.getElementById('overlay').classList.contains('show') && document.getElementById('attentionV53').getBoundingClientRect().top < innerHeight), await p.evaluate(() => mode));
    await p.locator('#attentionV53 article', { hasText: 'Новые предложения' }).locator('[data-action="task-open"]').click();
    await p.waitForSelector('#overlay.show .modal', { timeout: 10000 }); await settle(p);
    check('«Сравнить и выбрать» открывает желание', await p.evaluate(() => /Велосипед городской/.test(document.getElementById('modal').innerText)), await p.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
    await p.evaluate(() => { closeModal(); navigate('profile'); }); await settle(p);
    check('отдельного окна «Мои действия» и кнопки в профиле нет', await p.evaluate(() => !/Мои действия/.test(document.getElementById('profileContent').innerText) && typeof openMyActionsV33 === 'undefined'), '');
    /* прочитано — дело ушло отовсюду сразу */
    await p.evaluate(async () => { const x = notifications.find(v => /написал ещё/.test(v.body)), y = notifications.find(v => /по палатке/.test(v.body)); await db.from('notifications').update({ read_at: new Date().toISOString() }).in('id', [x.id, y.id]); await loadNotifications(); navigate('activity'); }); await settle(p);
    b = await block(p);
    check('ответ дан — число уменьшилось в меню и в блоке', await nav(p) === '2' && b.count === '2', { nav: await nav(p), b });
    /* много дел: «Показать ещё» на месте */
    for (let i = 1; i <= 6; i++) note(buyer, 'Новое сообщение' + (i === 1 ? ' от продавца по желанию с длинным названием' : ''), 'Ещё одна переписка ' + i, null, offer(wish('Лишнее ' + i)), i + ' minutes');
    await p.evaluate(() => loadNotifications()); await settle(p); b = await block(p);
    check('больше двух дел: две строки и «Показать ещё»', b.count === '8' && b.rows.length === 2 && /Показать ещё 6/.test(b.links), b);
    await p.locator('#attentionV53 [data-action="tasks-more"]').click(); await settle(p); b = await block(p);
    check('«Показать ещё» раскрывает все дела на месте', b.rows.length === 8 && /Свернуть/.test(b.links) && await p.evaluate(() => mode === 'activity' && !document.getElementById('overlay').classList.contains('show')), b);
    /* Новый аудит, п. 469: строка дела — картинка, вопрос и название вещи, справа ответ. Картинки стоят в один столбец,
       тексты начинаются на одной линии, ответ не выходит за край и нажимается пальцем (не ниже 44 px). */
    const cols = await p.evaluate(() => [...document.querySelectorAll('#attentionV53 article')].map(a => {
      const pic = a.querySelector('.task-pic-v164').getBoundingClientRect(), text = a.querySelector('.task-text-v164').getBoundingClientRect(), act = a.querySelector('.task-act-v164 button')?.getBoundingClientRect(), box = a.getBoundingClientRect();
      return { pic: [Math.round(pic.left), Math.round(pic.width), Math.round(pic.height)], text: Math.round(text.left), act: act ? [Math.round(act.right), Math.round(act.height)] : null, right: Math.round(box.right), art: !!a.querySelector('.task-pic-v164 :is(svg, img)') };
    }));
    check('строки дел: у каждой картинка 44×44 в своём столбце, тексты на одной линии', cols.length === 8 && cols.every(c => c.art && c.pic[1] === 44 && c.pic[2] === 44) && new Set(cols.map(c => c.pic[0])).size === 1 && new Set(cols.map(c => c.text)).size === 1, cols);
    check('строки дел: ответ справа, внутри строки и не ниже 44 px', cols.every(c => c.act && c.act[0] <= c.right + 1 && c.act[1] >= 44), cols);
    await shot(p, 'buyer-tasks-open');
    check('страница без ошибок и горизонтальной прокрутки', !st.pageErrors.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), st.pageErrors);
    await st.ctx.close();

    /* ---------- продавец, компьютер ---------- */
    st = await S.openBrowser(browser, { origin, startAs: seller, desktop: true }); p = await st.open(); await ready(p); await settle(p);
    await p.evaluate(() => navigate('activity')); await settle(p); await shot(p, 'seller-activity'); b = await block(p); g = await bell(p);
    check('продавец: одно дело — одно число везде', b.count === '1' && await nav(p) === '1' && /^Нужно сделать: 1 /.test(g.line) && /Условия сделки: всё верно/.test(b.rows[0] || ''), { b, line: g.line, nav: await nav(p) });
    await p.evaluate(() => closeModal());
    /* сбой сервера */
    const cors = { 'access-control-allow-origin': '*' }, bad = { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null };
    let down = true; // стенд сам отвечает через маршруты страницы, поэтому сбой выключаем признаком, а не снятием маршрутов
    for (const name of ['gimmi_batch', 'hochu_outcomes_v33']) await st.ctx.route(new RegExp('/rpc/' + name + '$'), r => (!down || r.request().method() === 'OPTIONS' ? r.fallback() : r.fulfill({ status: 500, headers: cors, contentType: 'application/json', body: JSON.stringify(bad) })));
    await p.evaluate(async () => { attentionCacheV138 = null; window.gData?.clear?.(); await gimmiTasks.load(true); }); await settle(p);
    const fail = await p.evaluate(() => document.getElementById('attentionV53').innerText);
    check('сбой сервера: видно, что загрузилось не всё, есть «Повторить»', /Не всё загрузилось|Часть событий не загрузилась/.test(fail) && /Повторить/.test(fail), fail);
    down = false; await p.locator('#attentionV53 [data-action="tasks-retry"]').click(); await settle(p); b = await block(p);
    check('«Повторить» возвращает дела', b.count === '1', b);
    await st.ctx.close();

    /* ---------- человек без дел ---------- */
    st = await S.openBrowser(browser, { origin, startAs: empty, context: phone }); p = await st.open(); await ready(p); await settle(p);
    await p.evaluate(() => navigate('activity')); await settle(p); b = await block(p); g = await bell(p);
    check('без дел: в меню нет числа, блок скрыт, в уведомлениях — «ничего не ждёт»', await nav(p) === '' && !b.shown && /ничего не ждёт/.test(g.line), { b, line: g.line });
    await st.ctx.close();

    /* ---------- выход и вход другого человека ---------- */
    st = await S.openBrowser(browser, { origin, context: phone }); p = await st.open(); await settle(p);
    check('у гостя числа дел нет', await nav(p) === '' && !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { console.log('FAIL сценарий прерван: ' + error.stack); failed++; }
  await browser.close(); server.close();
  console.log(failed ? 'tasks_v164_browser: не пройдено ' + failed : 'tasks_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
