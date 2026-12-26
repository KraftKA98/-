// Новый аудит, п. 534: действие не «зависает» навсегда, если сервер молчит.
// Сбой: ответа на запись сайт ждал без срока. Кнопка оставалась выключенной, сообщения не было, а замок закрытия был один
// на все желания — помогала только перезагрузка страницы.
// 1) Сервер молчит: через 5 с на нажатой кнопке «Медленная связь, ждём ответ…».
// 2) Через 20 с — «Ответ не пришёл…», кнопки снова активны, подпись прежняя; сам сайт запись не повторяет.
// 3) Пока одно желание «висит», другое закрывается. 4) Повтор отправляет новый запрос, и он проходит.
// 5) Запись без выключенной кнопки: через 5 с сообщение, через 20 с ошибка с кодом 408 вместо вечного ожидания.
// 6) Чтение по-прежнему ограничено 12 секундами и повторяется само.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9403), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('g22w' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Желание '||g||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,2) g;
    insert into public.notifications (recipient_id,title,body) values (${q(buyer.id)},'Проверка','Уведомление ${n}');
    set session_replication_role=origin`);
  const ids = S.admin(`select string_agg(id::text, ',' order by title) from public.requests where buyer_id=${q(buyer.id)}`).split(',');
  const status = id => S.admin(`select status from public.requests where id=${q(id)}`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    /* «Сервер молчит»: запрос принят, ответа нет. Запросы считаем по желаниям. */
    const sent = {}; let silent = new Set(), mute = false, muteRead = false, reads = 0;
    await st.ctx.route(/\/rest\/v1\/rpc\/gimi_request_close_v117$/, route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const id = JSON.parse(route.request().postData() || '{}').p_request_id; sent[id] = (sent[id] || 0) + 1;
      return silent.has(id) ? undefined : route.fallback();
    });
    await st.ctx.route(/\/rest\/v1\/notifications\?/, route => {
      const method = route.request().method();
      if (method === 'PATCH' && mute) return undefined;
      if (method === 'GET' && muteRead) return void reads++;
      return route.fallback();
    });
    const p = await st.open(); await S.noBatch(p); await S.settle(p, 12000, 1200);
    const form = () => p.evaluate(() => {
      const f = document.querySelector('#modal [data-close-form-v117]'); if (!f) return null;
      const skip = f.querySelector('[data-close-skip-v117]'), box = f.querySelector('[data-close-error-v117]');
      return { skip: skip.textContent.trim(), disabled: skip.disabled, error: box.hidden ? '' : box.textContent.trim() };
    });

    /* ---------- 1–2. сервер молчит ---------- */
    silent.add(ids[0]);
    await p.evaluate(id => toggleStatus(id, 'closed'), ids[0]);
    const from = Date.now(); await p.locator('#modal [data-close-skip-v117]').click();
    const early = await form();
    check('сразу после нажатия кнопка выключена, подпись прежняя', early?.disabled === true && early.skip === 'Закрыть без ответа', early);
    await p.waitForFunction(() => /Медленная связь/.test(document.querySelector('#modal [data-close-skip-v117]')?.textContent || ''), null, { timeout: 9000 }).catch(() => null);
    const slow = await form(), slowAt = Date.now() - from;
    check('через 5 секунд на кнопке «Медленная связь, ждём ответ…»', slow?.skip === 'Медленная связь, ждём ответ…' && slowAt > 4500 && slowAt < 7500, { slow, slowAt });

    /* ---------- 3. другое желание в это время закрывается ---------- */
    await p.evaluate(id => toggleStatus(id, 'closed'), ids[1]);
    await p.locator('#modal [data-close-skip-v117]').click();
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 12000 }).catch(() => null);
    check('пока первое желание ждёт ответа, второе закрывается', status(ids[1]) === 'closed' && sent[ids[1]] === 1, { db: status(ids[1]), sent });

    /* ---------- 2. предел 20 секунд ---------- */
    await p.evaluate(id => toggleStatus(id, 'closed'), ids[0]);          // окно того же желания, запрос ещё в пути
    await p.locator('#modal [data-close-skip-v117]').click();
    const again = await p.evaluate(() => document.getElementById('toast')?.textContent || '');
    check('нажатие по тому же желанию до ответа: «Ещё сохраняем…», второго запроса нет', again === 'Ещё сохраняем…' && sent[ids[0]] === 1, { again, sent });
    await p.evaluate(() => { window.__late = 0; window.addEventListener('unhandledrejection', () => { window.__late++; }); });
    await new Promise(done => setTimeout(done, Math.max(0, 20600 - (Date.now() - from))));
    await S.settle(p, 3000, 300);
    check('через 20 секунд сайт запись сам не повторил', sent[ids[0]] === 1 && status(ids[0]) === 'open', { sent, db: status(ids[0]) });
    /* Окно первой попытки заменено новым окном того же желания — ошибка пишется в форму, которая на экране, только если она та же.
       Поэтому проверяем по тому, что видит человек: замок снят и новая попытка уходит. */
    silent = new Set();
    await p.locator('#modal [data-close-skip-v117]').click();
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 12000 }).catch(() => null);
    check('повтор после предела отправляет новый запрос, желание закрыто', sent[ids[0]] === 2 && status(ids[0]) === 'closed', { sent, db: status(ids[0]) });
    await p.waitForFunction(() => !refreshFlightV601, null, { timeout: 20000 }); await S.settle(p, 6000, 600);

    /* ---------- 2 (ещё раз, в одном окне): сообщение и возвращённые кнопки ---------- */
    S.admin(`update public.requests set status='open' where id=${q(ids[0])}`);
    await p.evaluate(() => refreshAll()); await S.settle(p, 6000, 600);
    silent.add(ids[0]); sent[ids[0]] = 0;
    await p.evaluate(id => toggleStatus(id, 'closed'), ids[0]);
    const t1 = Date.now(); await p.locator('#modal [data-close-skip-v117]').click();
    await p.waitForFunction(() => !document.querySelector('#modal [data-close-error-v117]')?.hidden, null, { timeout: 26000 }).catch(() => null);
    const late = await form(), lateAt = Date.now() - t1;
    check('через 20 секунд: «Ответ не пришёл…», кнопка активна, подпись прежняя', /^Ответ не пришёл\. Повтори/.test(late?.error || '') && late.disabled === false && late.skip === 'Закрыть без ответа' && lateAt > 19000 && lateAt < 24000, { late, lateAt });
    silent = new Set();
    await p.locator('#modal [data-close-skip-v117]').click();
    await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 12000 }).catch(() => null);
    check('повтор из того же окна отправляет новый запрос', sent[ids[0]] === 2 && status(ids[0]) === 'closed', { sent, db: status(ids[0]) });
    await p.waitForFunction(() => !refreshFlightV601, null, { timeout: 20000 }); await S.settle(p, 6000, 600);

    /* ---------- 5. запись без выключенной кнопки ---------- */
    mute = true;
    await p.evaluate(() => { window.__toasts = []; new MutationObserver(() => { const t = document.getElementById('toast')?.textContent; if (t && !window.__toasts.includes(t)) window.__toasts.push(t); }).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); });
    const t2 = Date.now();
    const write = await p.evaluate(async () => { document.body.click(); const r = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notifications[0].id); return { code: r.error?.code, message: r.error?.message, status: r.status, toasts: window.__toasts }; });
    const writeAt = Date.now() - t2;
    check('запись без ответа: через 20 с ошибка 408 с понятным текстом, а не вечное ожидание', write.status === 408 && write.code === '408' && /^Ответ не пришёл\. Проверь, сохранилось ли, и повтори/.test(write.message || '') && writeAt > 19000 && writeAt < 24000, { write, writeAt });
    check('и через 5 секунд было сообщение «Медленная связь, ждём ответ…»', write.toasts.includes('Медленная связь, ждём ответ…'), write.toasts);

    /* ---------- 6. чтение: 12 секунд и повтор, как раньше ---------- */
    mute = false; muteRead = true;
    const t3 = Date.now();
    await p.evaluate(() => { window.__read = db.from('notifications').select('id').limit(1).then(r => r, e => ({ thrown: String(e) })); });
    while (reads < 2 && Date.now() - t3 < 20000) await new Promise(done => setTimeout(done, 100));
    const readAt = Date.now() - t3;
    check('чтение без ответа по-прежнему прерывается через 12 секунд и повторяется само', reads === 2 && readAt > 11500 && readAt < 16000, { reads, readAt });
    muteRead = false;
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `write_deadline_v164_browser: ошибок ${failed}` : 'write_deadline_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
