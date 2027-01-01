// Новый аудит, пп. 527 и 603: сообщение, пришедшее во время загрузки переписки, не теряется; закрытые переписки не копятся.
// Сбой 527: пришло сообщение — сайт перечитывает переписку. Если прежнее чтение ещё шло, новое молча отменялось
// (if (s.busy) return), и ответа в открытом окне не было, пока не придёт следующее сообщение.
// Сбой 603: модуль защиты держал в памяти каждую открытую переписку вместе с её окном (+700 элементов на открытие).
// 1) Ответы задержаны на 400 мс; сообщение приходит, пока переписка читается: оно на экране без повторного открытия чата.
// 2) Тот же приём у уведомлений и списка личных чатов: второй вызов во время чтения — один повтор после него.
// 3) 12 раз открыть и закрыть чат: число элементов страницы не растёт.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9407), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('g22m' + n), seller = S.addUser('g22s' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Велосипед ${n}','Описание','Спорт','Екатеринбург',20000,now()+interval '10 days','open');
    insert into public.offers (request_id,seller_id,price,description) select id,${q(seller.id)},18000,'Есть в наличии' from public.requests where buyer_id=${q(buyer.id)};
    insert into public.messages (offer_id,sender_id,body) select o.id,${q(seller.id)},'Сообщение '||g from public.offers o, generate_series(1,30) g where o.seller_id=${q(seller.id)};
    insert into public.notifications (recipient_id,title,body) values (${q(buyer.id)},'Проверка','Уведомление ${n}');
    set session_replication_role=origin`);
  const offer = S.admin(`select id from public.offers where seller_id=${q(seller.id)}`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    let delay = 0, reads = 0, onRead = null, holdDirect = null;
    /* Мобильная сеть: каждый ответ базы приходит через 400 мс. */
    await st.ctx.route(/\/rest\/v1\//, async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === 'OPTIONS' || !delay) return route.fallback();
      if (holdDirect && request.method() === 'POST' && url.pathname.endsWith('/rpc/hochu_direct_inbox_v237')) {
        const held = holdDirect; holdDirect = null; await held;
      }
      if (request.method() !== 'GET' || !/\/rest\/v1\/messages$/.test(url.pathname)) { await sleep(delay); return route.fallback(); }
      /* Чтение переписки: сервер собрал ответ сейчас, а до страницы он идёт ещё 400 мс. */
      const { rows } = S.rest(st.who, 'GET', 'messages', url.searchParams, null, '');
      reads++; if (onRead) { const run = onRead; onRead = null; run(); }
      await sleep(delay);
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(rows) }).catch(() => null);
    });
    const p = await st.open(); await S.noBatch(p); await S.settle(p, 12000, 1200);
    const texts = () => p.evaluate(() => document.getElementById('chatMessages')?.innerText || '');
    const arrive = async text => {
      const id = S.runAs(seller, `insert into public.messages (offer_id,sender_id,body) values (${q(offer)},${q(seller.id)},${q(text)}) returning id`).trim();
      const row = JSON.parse(S.admin(`select to_jsonb(m) from public.messages m where id=${q(id)}`));
      await p.evaluate(r => gimmiLiveV151._test.handle('messages', { eventType: 'INSERT', new: r, commit_timestamp: new Date().toISOString() }), row);
    };

    /* ---------- 1. сообщение приходит, пока переписка читается ---------- */
    delay = 1500; // PERF-007: о «раньше» короткую переписку больше не спрашивают — чтение само должно длиться дольше, чем запись сообщения
    for (const [i, text] of ['Отвечу через минуту ' + n, 'Могу привезти завтра ' + n].entries()) {
      reads = 0;
      /* Сообщение записано и событие подано сразу после того, как чтение переписки ушло с сервера (в ответе его ещё нет);
         сайт перечитывает переписку через 0,3 с — в это время первое чтение ещё не закончено (проверка «есть ли раньше», отметка «прочитано»). */
      const sent = new Promise(done => { onRead = () => arrive(text).then(done, done); });
      await p.evaluate(id => { void openChat(id); }, offer);
      await sent;
      const busy = await p.evaluate(id => getChatStateV37('offer', id)?.busy === true, offer);
      await p.waitForFunction(t => document.getElementById('chatMessages')?.innerText.includes(t), text, { timeout: 6000 }).catch(() => null);
      const seen = await texts();
      check(`сообщение во время чтения переписки (${i + 1}): на экране без повторного открытия чата`, busy && seen.includes(text), { busy, reads, tail: seen.slice(-200) });
      check(`переписка перечитана один раз, а не по кругу (${i + 1})`, reads === 2, reads);
      await p.evaluate(() => closeModal()); await S.settle(p, 4000, 600);
    }

    /* ---------- 2. уведомления и список личных чатов ---------- */
    const before = st.log.length;
    S.admin(`set session_replication_role=replica; insert into public.notifications (recipient_id,title,body) values (${q(buyer.id)},'Вторая проверка','Пришло во время чтения ${n}'); set session_replication_role=origin`);
    const notices = await p.evaluate(async () => { const first = loadNotifications(); await new Promise(r => setTimeout(r, 450)); /* первое чтение уже ушло */ const second = loadNotifications(); await Promise.all([first, second]); return notifications.map(x => x.body); });
    const noticeReads = st.log.slice(before).filter(x => x === 'GET notifications').length;
    check('уведомления: вызов во время чтения даёт один повтор после него', noticeReads === 2 && notices.some(x => x.includes('Пришло во время чтения')), { noticeReads, notices });
    // The first call may otherwise be a legitimate five-second cache hit, not a read in flight.
    await p.evaluate(() => { clearInterval(dmPollTimerV237); dmPollTimerV237 = null; });
    await S.settle(p, 6000, 900);
    const mark = st.log.length;
    let releaseDirect;
    holdDirect = new Promise(resolve => { releaseDirect = resolve; });
    const firstDirect = p.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/rpc/hochu_direct_inbox_v237'), { timeout: 6000 });
    let busyDirect = false;
    try {
      await p.evaluate(() => { gData.invalidate('direct'); void loadDirectInboxV237(true); });
      await firstDirect;
      busyDirect = await p.evaluate(() => dmInboxBusyV237 === true);
      /* As on a new direct message, invalidate the old read and request the list/badge while it is demonstrably in flight. */
      await p.evaluate(() => { gData.invalidate('direct'); void loadDirectInboxV237(true); void dmRefreshBadgeV237(); });
    } finally { releaseDirect(); holdDirect = null; }
    await S.settle(p, 6000, 900);
    const inbox = st.log.slice(mark).filter(x => x === 'RPC hochu_direct_inbox_v237').length;
    check('список личных чатов: два вызова во время чтения — один повтор', busyDirect && inbox === 2, { busyDirect, inbox });
    await p.evaluate(() => dmStartPollingV237());
    delay = 0;

    /* ---------- 3. память: 12 открытий и закрытий ---------- */
    const cdp = await st.ctx.newCDPSession(p);
    await cdp.send('Performance.enable');
    const nodes = async () => { await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'Nodes').value; };
    const cycle = async () => {
      await p.evaluate(id => openChat(id), offer);
      await p.waitForFunction(() => (document.getElementById('chatMessages')?.innerText || '').includes('Сообщение 30'), null, { timeout: 8000 }).catch(() => null);
      await S.settle(p, 3000, 400);
      await p.evaluate(() => closeModal()); await S.settle(p, 2000, 300);
    };
    for (let i = 0; i < 3; i++) await cycle();          // прогрев: кэши и разовые узлы
    const from = await nodes();
    for (let i = 0; i < 12; i++) await cycle();
    const to = await nodes();
    console.log('  элементов страницы до и после 12 открытий чата: ' + from + ' → ' + to);
    check('12 раз открыть и закрыть чат: число элементов страницы не растёт', to - from < 400, { from, to });
    /* ---------- аудит 164.3.118, п. 816: мгновенной связи нет — открытая переписка перечитывается сама ---------- */
    await p.evaluate(id => { void openChat(id); }, offer);
    await p.waitForFunction(() => document.getElementById('chatMessages')?.innerText.includes('Могу привезти завтра'), null, { timeout: 6000 });
    await S.settle(p, 3000, 500);
    const say = text => S.runAs(seller, `insert into public.messages (offer_id,sender_id,body) values (${q(offer)},${q(seller.id)},${q(text)})`);
    const see = (text, timeout) => p.waitForFunction(t => document.getElementById('chatMessages')?.innerText.includes(t), text, { timeout }).then(() => true, () => false);
    const chatReads = () => st.log.filter(x => x === 'GET messages').length, back = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const pollBefore = chatReads();
    say('Без мгновенной связи ' + n);
    const arrived = await p.evaluate(() => gimmiLiveV151.state !== 'live') && await see('Без мгновенной связи ' + n, 14500);
    check('п. 816: связи нет — сообщение появилось само за 12 секунд', arrived && chatReads() > pollBefore, { arrived, readsBefore: pollBefore, readsAfter: chatReads() });
    say('Вернулся на вкладку ' + n); await back();
    check('п. 816: вернулся на вкладку без связи — переписка перечитана сразу', await see('Вернулся на вкладку ' + n, 2500));
    await p.evaluate(() => { gimmiLiveV151.state = 'live'; }); let was = chatReads(); await back(); await S.settle(p, 2000, 500);
    check('п. 816: связь есть — ничего не спрашиваем', chatReads() === was, { was, now: chatReads() });
    await p.evaluate(() => { gimmiLiveV151.state = 'connecting'; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); }); was = chatReads(); await back(); await S.settle(p, 1500, 500);
    check('п. 816: вкладка скрыта — ничего не спрашиваем', chatReads() === was);
    await p.evaluate(() => { delete document.hidden; closeModal(); }); await S.settle(p, 4000, 600);

    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `chat_again_v164_browser: ошибок ${failed}` : 'chat_again_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
