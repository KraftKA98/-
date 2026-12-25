// Новый аудит, п. 523: обновление данных не сбрасывает ленту и статусы.
// Сбой: любое обновление (после действия, по возвращении на вкладку) заново читало первые 40 желаний, обнуляло предложения
// и перерисовывало ленту целиком. Человек долистал до шестидесятой карточки — лента сжималась до сорока и «прыгала»,
// статус «Выбери предложение» на секунду становился «Ждёт предложений», новые желания вставлялись под палец.
// 1) Долистал до 60+ карточек → обновление: карточек столько же, первая на экране та же и на том же месте,
//    сами карточки — те же узлы (не перерисованы).
// 2) Статус своего желания во время обновления с задержкой 0,8 с не меняется ни на один кадр.
// 3) Новое чужое желание, пока человек листает: в ленту не вставлено, над лентой «+1 новое»; нажатие показывает его первым.
// 4) Изменившаяся карточка перерисована (новое название), соседние — прежние узлы.
// 5) Отфильтрованная лента (поиск) и каталог: то же число карточек и та же первая на экране.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9413), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, me = S.addUser('g22f' + n), other = S.addUser('g22g' + n), seller = S.addUser('g22h' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
      select ${q(other.id)},'Велосипед горный '||lpad(g::text,2,'0')||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open',now()-g*interval '1 minute' from generate_series(1,90) g;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
      values (${q(me.id)},'Моё желание с предложением ${n}','Описание','Спорт','Екатеринбург',5000,now()+interval '10 days','open',now()-interval '30 seconds'),
             (${q(me.id)},'Моё желание без предложений ${n}','Описание','Спорт','Екатеринбург',6000,now()+interval '10 days','open',now()-interval '40 seconds');
    insert into public.offers (request_id,seller_id,price,description)
      select id,${q(seller.id)},4500,'Есть в наличии, привезу завтра' from public.requests where title='Моё желание с предложением ${n}';
    set session_replication_role=origin`);
  const mine = S.admin(`select id from public.requests where title='Моё желание с предложением ${n}'`), bare = S.admin(`select id from public.requests where title='Моё желание без предложений ${n}'`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, sleep = ms => new Promise(done => setTimeout(done, ms));
  try {
    const st = await S.openBrowser(browser, { origin, startAs: me });
    let delay = 0;
    await st.ctx.route(/\/rest\/v1\/rpc\/gimmi_account_snapshot$/, async route => {
      if (route.request().method() !== 'POST' || !delay) return route.fallback();
      const body = S.rpc(st.who, 'gimmi_account_snapshot', JSON.parse(route.request().postData() || '{}'));
      await sleep(delay);
      await route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }).catch(() => null);
    });
    const p = await st.open(); await p.setViewportSize({ width: 1280, height: 800 }); await S.noBatch(p); await S.settle(p, 12000, 1200);
    /* Состояние ленты: сколько карточек, какая первая на экране и где она; mark — сколько узлов пережило обновление. */
    const feed = host => p.evaluate(host => {
      const cards = [...document.querySelectorAll('#' + host + ' > .wish-card[data-wish-id]')], first = cards.find(c => c.getBoundingClientRect().top >= 0);
      return { count: cards.length, first: first?.dataset.wishId || null, title: first?.querySelector('h3')?.textContent.trim() || '', top: first ? Math.round(first.getBoundingClientRect().top) : null, kept: cards.filter(c => c.keptMark).length, y: Math.round(scrollY) };
    }, host);
    const mark = host => p.evaluate(host => document.querySelectorAll('#' + host + ' > .wish-card[data-wish-id]').forEach(c => { c.keptMark = true; }), host);
    const refresh = async () => { await p.evaluate(() => refreshAll()); await S.settle(p, 10000, 700); };
    const more = async (host, want) => {
      for (let i = 0; i < 12 && (await feed(host)).count < want; i++) {
        /* нажатие — в самой странице: кнопку «Показать ещё» лента заменяет при каждой дозагрузке */
        await p.evaluate(host => document.querySelector('#' + host + ' button[data-page-more-v138], #' + host + ' [data-page-more-v138] button')?.click(), host);
        await S.settle(p, 6000, 500);
      }
    };
    const park = (host, index) => p.evaluate(([host, index]) => { const c = document.querySelectorAll('#' + host + ' > .wish-card[data-wish-id]')[index]; if (c) scrollBy({ top: c.getBoundingClientRect().top - 120, behavior: 'instant' }); }, [host, index]);

    /* ---------- 2. статус своего желания не мигает ---------- */
    const chip = id => p.evaluate(id => document.querySelector(`#homeRequests .wish-card[data-wish-id="${id}"] .wish-top .chip`)?.textContent.trim() || '', id);
    const withOffer = await chip(mine), without = await chip(bare);
    check('(посев) у своего желания с предложением статус другой, чем у желания без предложений', withOffer && without && withOffer !== without, { withOffer, without });
    await p.evaluate(id => {
      window.seenChips = new Set(); window.stopChips = false;
      (function tick() { const c = document.querySelector(`#homeRequests .wish-card[data-wish-id="${id}"] .wish-top .chip`); window.seenChips.add(c ? c.textContent.trim() : '(карточки нет)'); if (!window.stopChips) requestAnimationFrame(tick); })();
    }, mine);
    delay = 800; const before = st.http; await refresh(); delay = 0;
    const seen = await p.evaluate(() => { window.stopChips = true; return [...window.seenChips]; });
    console.log('     запросов за одно обновление (вошедший, главная, лента не пролистана): ' + (st.http - before));
    check('во время обновления с задержкой 0,8 с статус «' + withOffer + '» не менялся ни на один кадр', seen.length === 1 && seen[0] === withOffer, seen);

    /* ---------- 1. долистал до 60+ карточек → обновление ---------- */
    await more('homeRequests', 62);
    await park('homeRequests', 50); await S.settle(p, 3000, 400);
    await mark('homeRequests');
    const a = await feed('homeRequests');
    check('(посев) в ленте больше 60 карточек, на экране — пятьдесят первая', a.count >= 62 && a.top >= 0 && a.y > 1000, a);
    const http1 = st.http; await refresh();
    const b = await feed('homeRequests');
    console.log('     запросов за одно обновление (лента пролистана до ' + a.count + ' карточек): ' + (st.http - http1));
    check('после обновления карточек столько же (' + a.count + ')', b.count === a.count, { before: a, after: b });
    check('первая на экране — та же карточка и на том же месте', b.first === a.first && Math.abs(b.top - a.top) <= 2, { before: a, after: b });
    check('карточки не перерисованы: те же узлы', b.kept >= a.count - 1, { kept: b.kept, of: a.count });

    /* ---------- 3. новое чужое желание не вставляется под палец ---------- */
    S.admin(`set session_replication_role=replica;
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(other.id)},'Самокат новый ${n}','Описание','Спорт','Екатеринбург',7000,now()+interval '10 days','open');
      set session_replication_role=origin`);
    const fresh = S.admin(`select id from public.requests where title='Самокат новый ${n}'`);
    await refresh();
    const c = await feed('homeRequests');
    const pill = await p.evaluate(() => { const b = document.getElementById('feedNewV164'); return b ? { text: b.textContent.trim(), label: b.getAttribute('aria-label'), solid: getComputedStyle(b).backgroundImage !== 'none', position: getComputedStyle(b).position, top: Math.round(b.getBoundingClientRect().top), shown: b.getBoundingClientRect().bottom > 0 && b.getBoundingClientRect().top < innerHeight } : null; });
    check('новое чужое желание в ленту не вставлено, карточка на экране не сдвинулась', !(await p.locator(`#homeRequests .wish-card[data-wish-id="${fresh}"]`).count()) && c.first === a.first && Math.abs(c.top - a.top) <= 2 && c.count === a.count, { c, a });
    check('над лентой кнопка «+1 новое» в виде основной кнопки, она видна при пролистанной ленте', pill?.text === '+1 новое' && pill.label === 'Показать новые желания: 1' && pill.solid && pill.position === 'fixed' && pill.shown, pill);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/feed-new-1280.png' });
    await refresh();
    const again = await p.evaluate(() => document.getElementById('feedNewV164')?.textContent.trim());
    check('следующее обновление кнопку не теряет и желание по-прежнему не вставляет', again === '+1 новое' && !(await p.locator(`#homeRequests .wish-card[data-wish-id="${fresh}"]`).count()), again);
    await p.locator('#feedNewV164').click(); await S.settle(p, 10000, 700);
    const d = await p.evaluate(fresh => {
      const host = document.getElementById('homeRequests'), cards = [...host.querySelectorAll(':scope > .wish-card[data-wish-id]')];
      return { pill: !!document.getElementById('feedNewV164'), index: cards.findIndex(c => c.dataset.wishId === fresh), hostTop: Math.round(host.getBoundingClientRect().top), count: cards.length };
    }, fresh);
    check('нажатие: лента поднята к началу, новое желание — среди первых, кнопка убрана', !d.pill && d.index >= 0 && d.index <= 2 && d.hostTop >= -4 && d.hostTop < 400, d);

    /* ---------- 4. изменившаяся карточка перерисована, соседние — нет ---------- */
    await more('homeRequests', 62); await park('homeRequests', 30); await S.settle(p, 3000, 400); await mark('homeRequests');
    const e = await feed('homeRequests');
    S.admin(`set session_replication_role=replica; update public.requests set title='Велосипед шоссейный ${n}', revision=revision+1 where id=${q(e.first)}; set session_replication_role=origin`);
    await refresh();
    const f = await feed('homeRequests');
    check('изменившаяся карточка показала новое название и осталась на месте', f.first === e.first && f.title === 'Велосипед шоссейный ' + n && Math.abs(f.top - e.top) <= 2, { e, f });
    check('перерисована только она: остальные карточки — прежние узлы', f.kept === e.count - 1 && f.count === e.count, { kept: f.kept, of: e.count });

    /* ---------- 5а. отфильтрованная лента (поиск идёт на сервере) ---------- */
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await p.evaluate(() => { const i = document.getElementById('homeFeedSearch'); i.value = 'велосипед горный'; i.dispatchEvent(new Event('input', { bubbles: true })); renderHomeFeed(); });
    await S.settle(p, 8000, 700);
    await more('homeRequests', 62); await park('homeRequests', 45); await S.settle(p, 3000, 400); await mark('homeRequests');
    const g = await feed('homeRequests');
    check('(посев) поиск «велосипед горный»: в ленте 60+ найденных карточек', g.count >= 62 && /Велосипед горный/.test(g.title), g);
    const samples = p.evaluate(() => new Promise(done => { const seen = new Set(), until = Date.now() + 2500; (function tick() { seen.add(document.querySelectorAll('#homeRequests > .wish-card[data-wish-id]').length); if (Date.now() < until) requestAnimationFrame(tick); else done([...seen]); })(); }));
    await refresh();
    const h = await feed('homeRequests'), counts = await samples;
    check('отфильтрованная лента после обновления: карточек столько же, первая на экране та же и там же', h.count === g.count && h.first === g.first && Math.abs(h.top - g.top) <= 2, { g, h });
    check('пока страница перечитывалась, число карточек на экране не менялось', counts.length === 1 && counts[0] === g.count, counts);
    await p.evaluate(() => { const i = document.getElementById('homeFeedSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); renderHomeFeed(); scrollTo({ top: 0, behavior: 'instant' }); });
    await S.settle(p, 8000, 700);

    /* ---------- 5б. каталог ---------- */
    await p.evaluate(() => navigate('catalog')); await S.settle(p, 10000, 800);
    await more('catalogRequests', 62); await park('catalogRequests', 50); await S.settle(p, 3000, 400); await mark('catalogRequests');
    const k = await feed('catalogRequests');
    check('(посев) в каталоге больше 60 карточек, лента пролистана', k.count >= 62 && k.y > 1000 && k.top >= 0, k);
    await refresh();
    const l = await feed('catalogRequests');
    check('каталог после обновления: карточек столько же, первая на экране та же и там же, узлы прежние', l.count === k.count && l.first === k.first && Math.abs(l.top - k.top) <= 2 && l.kept >= k.count - 1, { k, l });

    const errors = [...st.pageErrors, ...st.unhandled].map(String);
    check('ошибок сценария на странице нет', !errors.length, errors.slice(0, 5));
  } catch (error) { console.log('FAIL  тест прерван: ' + (error.stack || error.message)); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `ошибок: ${failed}` : 'п. 523: лента и статусы при обновлении — все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
