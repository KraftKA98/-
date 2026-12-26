// Новый аудит, п. 521: после действия человек всегда видит его результат.
// Сбой: действие случилось, пока шло обновление данных. Обновление прочитало базу ДО действия, а действие вместо нового
// чтения получало ответ идущего — желание оставалось «открытым» на экране, хотя в базе закрыто. Замок «идёт закрытие» был
// один на все желания и держался до конца обновления: второе закрытие подряд молча пропадало.
// 1) Обновление идёт (ответ задержан на 4,5 с и собран до действия) → закрыть желание → после ответа карточки в работе нет.
// 2) Закрыть два желания подряд (обновление после первого ещё идёт): в базе закрыты оба.
// 3) Повторное нажатие, пока сам запрос закрытия не ответил: «Ещё сохраняем…», запрос один.
// 4) Без действия второе обновление во время идущего по-прежнему не создаёт лишнего прохода.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9401), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('g22r' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Желание '||g||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,4) g;
    set session_replication_role=origin`);
  const ids = S.admin(`select string_agg(id::text, ',' order by title) from public.requests where buyer_id=${q(buyer.id)}`).split(',');
  const status = id => S.admin(`select status from public.requests where id=${q(id)}`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, sleep = ms => new Promise(done => setTimeout(done, ms));
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    /* Задержанный ответ собирается в момент запроса (как у настоящего сервера), а приходит через 4,5 секунды. */
    const held = new Set(); let closes = 0, closeDelay = 0;
    await st.ctx.route(/\/rest\/v1\/(rpc\/gimmi_account_snapshot$|requests\?)/, async route => {
      const request = route.request(), url = new URL(request.url()), snap = /rpc\//.test(url.pathname), kind = snap ? 'snap' : 'feed';
      if (request.method() !== (snap ? 'POST' : 'GET') || !held.delete(kind)) return route.fallback();
      let body, extra = {};
      if (snap) body = S.rpc(st.who, 'gimmi_account_snapshot', JSON.parse(request.postData() || '{}'));
      else {
        const { rows, count } = S.rest(st.who, 'GET', 'requests', url.searchParams, null, request.headers().prefer || '');
        body = rows; if (count !== null && count !== undefined) extra = { 'content-range': `${rows.length ? '0-' + (rows.length - 1) : '*'}/${count}` };
      }
      await sleep(4500);
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { ...cors, ...extra }, body: JSON.stringify(body) }).catch(() => null);
    });
    await st.ctx.route(/\/rest\/v1\/rpc\/gimi_request_close_v117$/, async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      closes++; if (closeDelay) await sleep(closeDelay);
      return route.fallback();
    });
    const p = await st.open(); await S.noBatch(p); await S.settle(p, 12000, 1200);
    await p.evaluate(() => navigate('activity')); await S.settle(p, 8000, 600);
    const shown = id => p.evaluate(id => ({ status: requests.find(r => r.id === id)?.status || null, flight: !!refreshFlightV601 }), id);
    const close = async id => {
      await p.evaluate(id => toggleStatus(id, 'closed'), id);
      await p.locator('#modal [data-close-skip-v117]').click();
    };
    const calm = () => p.waitForFunction(() => !refreshFlightV601 && !document.getElementById('overlay').classList.contains('show'), null, { timeout: 30000 }).then(() => S.settle(p, 8000, 600));
    check('подготовка: четыре своих желания открыты', (await p.evaluate(() => requests.filter(r => r.buyer_id === user.id && r.status === 'open').length)) === 4, await shown(ids[0]));

    /* ---------- 1. действие во время обновления ---------- */
    held.add('snap'); held.add('feed');
    await p.evaluate(() => { window.__passes = 0; gimmiCore.hooks.on('refresh:done', () => { window.__passes++; }); void refreshAll(); });
    await p.waitForFunction(() => !!refreshFlightV601, null, { timeout: 5000 });
    await sleep(300);                       // чтение ушло и собрано до действия
    const t0 = Date.now(); await close(ids[0]); await calm();
    const one = await shown(ids[0]);
    check('действие во время обновления: в базе желание закрыто', status(ids[0]) === 'closed', status(ids[0]));
    check('после ответа желание на экране закрыто (а не «открыто» из чтения до действия)', one.status === 'closed', one);
    check('ради этого сделан ровно один проход сверх идущего', (await p.evaluate(() => window.__passes)) === 2, await p.evaluate(() => window.__passes));
    console.log('  от нажатия до верных данных на экране: ' + (Date.now() - t0) + ' мс (ответ идущего обновления задержан на 4,5 с)');

    /* ---------- 2. два закрытия подряд ---------- */
    held.add('snap'); held.add('feed');     // обновление после первого закрытия идёт 4,5 с
    await close(ids[1]);
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 15000 });
    await close(ids[2]);
    await calm();
    check('два закрытия подряд: в базе закрыты оба', status(ids[1]) === 'closed' && status(ids[2]) === 'closed', [status(ids[1]), status(ids[2])]);
    const both = [await shown(ids[1]), await shown(ids[2])];
    check('и на экране закрыты оба', both.every(x => x.status === 'closed'), both);

    /* ---------- 3. повторное нажатие, пока запрос закрытия не ответил ---------- */
    closes = 0; closeDelay = 1500;
    await p.evaluate(() => { window.__toasts = []; new MutationObserver(() => { const t = document.getElementById('toast')?.textContent; if (t && !window.__toasts.includes(t)) window.__toasts.push(t); }).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); });
    await close(ids[3]);
    await close(ids[3]);                    // окно открыто заново, запрос первого нажатия ещё в пути
    await p.waitForFunction(() => window.__toasts.length > 0, null, { timeout: 5000 }).catch(() => null);
    const toasts = await p.evaluate(() => window.__toasts);
    closeDelay = 0; await sleep(1700); await p.evaluate(() => closeModal()); await calm();
    check('повторное нажатие во время запроса: «Ещё сохраняем…» и один запрос', toasts.includes('Ещё сохраняем…') && closes === 1 && status(ids[3]) === 'closed', { toasts, closes, db: status(ids[3]) });

    /* ---------- 4. без действия лишнего прохода нет ---------- */
    held.add('snap'); held.add('feed');
    const quiet = await p.evaluate(async () => { window.__passes = 0; const a = refreshAll(), b = refreshAll(); await Promise.all([a, b]); return window.__passes; });
    check('два обновления подряд без действия — по-прежнему один проход', quiet === 1, quiet);
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `refresh_again_v164_browser: ошибок ${failed}` : 'refresh_again_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
