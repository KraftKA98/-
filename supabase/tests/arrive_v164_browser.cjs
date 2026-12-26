// ГИММИ 164.3.61 (аудит, п. 071): «Ответ пришёл». В своём желании новое предложение (со времени прошлого просмотра
// на этом устройстве; при первом просмотре — за трое суток) выезжает с золотой подсветкой ≤0,6 с, у счётчика — «+N новых».
// Повторный просмотр — без выделения. При выключенных анимациях — только подсветка без движения. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8985), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('ar1b' + n), s1 = S.addUser('ar1s' + n), s2 = S.addUser('ar1t' + n), s3 = S.addUser('ar1u' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Велосипед городской ${n}','Семь скоростей','Велосипеды','Екатеринбург',30000,now()+interval '10 days','open');
    insert into public.offers (request_id,seller_id,price,description,created_at) select id, ${q(s1.id)}, 27500, 'Давнее предложение', now()-interval '5 days' from public.requests where buyer_id=${q(buyer.id)};
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s2.id)}, 24000, 'Свежее предложение' from public.requests where buyer_id=${q(buyer.id)};
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  const info = p => p.evaluate(() => {
    const m = document.getElementById('modal');
    return { rows: [...m.querySelectorAll('.g-room-row')].map(r => ({ price: r.querySelector('.g-room-price b').textContent.replace(/\D+/g, ' ').trim().split(' ').pop(), isNew: r.classList.contains('is-new'),
      anim: r.getAnimations().map(a => a.animationName + ':' + a.effect.getTiming().duration), shadow: getComputedStyle(r).boxShadow })),
      badge: m.querySelector('.g-room-new')?.textContent || null, started: window.__arrive || [] };
  });
  const open = async (p, rows) => {
    await p.evaluate(() => { if (typeof closeModal === 'function') closeModal(); });
    await p.evaluate(() => {
      window.__arrive = [];
      if (!window.__arriveOn) { window.__arriveOn = 1; document.addEventListener('animationstart', e => window.__arrive.push(e.animationName + ':' + parseFloat(getComputedStyle(e.target).animationDuration) * 1000 + ':' + (e.target.dataset?.offer || '') + ':' + (parseFloat(getComputedStyle(e.target).animationDelay) || 0))); }
      showRequest(requests.find(r => r.buyer_id === user.id).id);
    });
    await p.waitForFunction(k => document.querySelectorAll('.overlay.show .g-room-row').length === k, rows, { timeout: 15000 });
    return info(p);
  };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open();
    await p.waitForFunction(() => typeof requests !== 'undefined' && requests.some(r => r.buyer_id === user?.id) && offers.length >= 2, null, { timeout: 20000 });
    let a = await open(p, 2);
    const fresh = a.rows.find(r => r.isNew), old = a.rows.filter(r => !r.isNew);
    check('первый просмотр: выделено только свежее предложение', a.rows.filter(r => r.isNew).length === 1 && old.length === 1, a);
    // Строку могут перерисовать посреди анимации (догрузилась переписка) — новая строка продолжает анимацию с того же
    // места (отрицательная задержка), а не начинает заново. Поэтому считаем строки, а повторные старты — только с задержкой < 0.
    const arr = a.started.filter(x => x.startsWith('g-room-arrive:')).map(x => x.split(':'));
    const rows = new Set(arr.map(x => x[2]));
    check('свежее выезжает анимацией не дольше 0,6 с, и только оно', rows.size === 1 && arr.every(x => Number(x[1]) <= 600) && arr.slice(1).every(x => Number(x[3]) < 0), a.started);
    check('счётчик перелистывается', a.started.some(x => x.startsWith('g-room-flip:')), a.started);
    check('счётчик «+1 новое»', a.badge === '+1 новое', a.badge);
    a = await open(p, 2);
    check('повторный просмотр: без выделения, счётчика и анимации', a.rows.every(r => !r.isNew) && !a.badge && !a.started.some(x => /^g-room-(arrive|flip)/.test(x)), a);
    S.admin(`set session_replication_role=replica; insert into public.offers (request_id,seller_id,price,description) select id, ${q(s3.id)}, 22000, 'Пришло только что' from public.requests where buyer_id=${q(buyer.id)}; set session_replication_role=origin`);
    await p.evaluate(() => { if (typeof closeModal === 'function') closeModal(); return refreshAll(); });
    await p.waitForFunction(() => offers.filter(o => requests.some(r => r.id === o.request_id && r.buyer_id === user.id)).length === 3, null, { timeout: 15000 });
    a = await open(p, 3);
    check('новое предложение после обновления выделено, остальные — нет', a.rows.filter(r => r.isNew).length === 1, a);
    check('счётчик «+1 новое» после обновления', a.badge === '+1 новое', a.badge);
    await st.ctx.close();
    /* Выключенные анимации: подсветка есть, движения нет */
    const st2 = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' } });
    const p2 = await st2.open();
    await p2.waitForFunction(() => typeof requests !== 'undefined' && requests.some(r => r.buyer_id === user?.id) && offers.length >= 3, null, { timeout: 20000 });
    a = await open(p2, 3);
    const lit = a.rows.filter(r => r.isNew);
    check('при выключенных анимациях: подсветка без движения', lit.length >= 1 && lit.every(r => !r.anim.length && /inset/.test(r.shadow)) && !a.started.some(x => /^g-room-(arrive|flip)/.test(x)), a);
    check('без ошибок страницы', !st.pageErrors.length && !st2.pageErrors.length, [st.pageErrors, st2.pageErrors]);
    await st2.ctx.close();
  } catch (e) { check('сценарий без исключений', false, String(e.message || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `arrive_v164: не пройдено ${failed}` : 'arrive_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
