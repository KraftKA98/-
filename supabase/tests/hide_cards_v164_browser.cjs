// ГИММИ 164.3.115: «Скрыть» для групп и встреч — жестом и кнопкой, «Вернуть», общий список скрытого, после перезагрузки.
// Группы: на главной и в каталоге «Совместная покупка»; свою скрыть нельзя. Встречи: «Идём вместе» → «Актуальные», одна кнопка.
// Касания подаются через CDP; настоящий iPhone этим не заменяется.
// Запуск: STAND_DB=gimi_ci STAND_PORT=9321 node supabase/tests/hide_cards_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8998), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, host = S.addUser('hc1a' + n), me = S.addUser('hc1b' + n), q = S.q;
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const G = 'Кольца вскладчину ' + n, OWN = 'Моя группа ' + n, M = 'Футбол в субботу ' + n, MINE = 'Моя встреча ' + n, WISH = 'Самокат ' + n;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(host.id)}, ${q(WISH)}, 'Описание', 'Велосипеды', 'Екатеринбург', 9000, now()+interval '10 days', 'open');
    insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at)
      select x.u::uuid, x.t, 'Спорт', 'Екатеринбург', 'Описание', 10, now() + interval '5 days' from (values (${q(host.id)}, ${q(G)}), (${q(me.id)}, ${q(OWN)})) x(u, t);
    insert into gimi_meet_private.meets (author_id, title, format, city, needed, description)
      select x.u::uuid, x.t, 'football', 'Екатеринбург', 8, 'Уровень любой, мяч есть.' from (values (${q(host.id)}, ${q(M)}), (${q(me.id)}, ${q(MINE)})) x(u, t);
    set session_replication_role=origin`);
  const marks = () => S.admin(`select count(*) from hochu_workspace_private.hidden_cards where user_id = ${q(me.id)}`).trim();
  const browser = await pw.chromium.launch();
  const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  const HOME = '#homeRequests > .crowd-card-v44', CAT = '#catalogRequests > .crowd-card-v44', MEET = '#meetListV101 > .meet-card-v101';
  const has = (p, sel, title, want = true) => p.waitForFunction(([s, t, w]) => [...document.querySelectorAll(s)].some(x => x.querySelector('h3')?.textContent.trim() === t) === w, [sel, title, want], { timeout: 12000 }).then(() => true, () => false);
  const box = (p, sel, title) => p.evaluate(([s, t]) => { const c = [...document.querySelectorAll(s)].find(x => x.querySelector('h3')?.textContent.trim() === t); c.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, [sel, title]);
  const panel = (p, sel, title) => p.evaluate(([s, t]) => { const c = [...document.querySelectorAll(s)].find(x => x.querySelector('h3')?.textContent.trim() === t), n = document.querySelector('.wswipe-v164'), on = !!n && !n.hidden, r = c?.getBoundingClientRect(), b = on && n.getBoundingClientRect();
    return { shift: c && getComputedStyle(c).translate, open: !!document.querySelector('#overlay.show'), wide: document.documentElement.scrollWidth - innerWidth,
      buttons: on ? [...n.children].filter(x => x.getClientRects().length).map(x => { const k = x.getBoundingClientRect(); return [x.textContent.trim(), k.width >= 64, x.contains(document.elementFromPoint(k.left + k.width / 2, k.top + 24))]; }) : null, line: on ? [Math.round(b.top - r.top), Math.round(b.height - r.height)] : null }; }, [sel, title]);
  const swipe = async (p, drag, sel, title, want) => { let now; for (let i = 0; i < 3; i++) { await S.settle(p, 6000, 700); const b = await box(p, sel, title); await drag(300, b.y + 50, 150, b.y + 53);
    await p.waitForFunction(([s, t, w]) => { const c = [...document.querySelectorAll(s)].find(x => x.querySelector('h3')?.textContent.trim() === t); return c && getComputedStyle(c).translate === w && !c.getAnimations().length; }, [sel, title, want], { timeout: 3000 }).catch(() => {});
    now = await panel(p, sel, title); if (now.shift === want) break; } return now; };
  const undo = async (p, text) => p.waitForFunction(t => document.querySelector('.undo-v57 span')?.textContent === t, text, { timeout: 8000 }).then(() => true, () => false);
  const touches = async p => { const cdp = await p.context().newCDPSession(p), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    return async (x1, y1, x2, y2) => { await send('touchStart', [{ x: x1, y: y1 }]); for (let i = 1; i <= 8; i++) { await send('touchMove', [{ x: x1 + (x2 - x1) * i / 8, y: y1 + (y2 - y1) * i / 8 }]); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))); } await send('touchEnd', []); }; };
  const names = x => x.buttons?.map(b => b[0]).join();
  const good = x => x.buttons?.every(b => b[1] && b[2]) && x.line.every(v => Math.abs(v) <= 1) && x.wide <= 0 && !x.open;
  try {
    const st = await S.openBrowser(browser, { origin, startAs: me, context: PHONE });
    await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-catalog-view-v69', 'list'); } catch { /* ignore: хранилище закрыто — вид по умолчанию */ } });
    const p = await st.open(), drag = await touches(p);
    check('главная: группы видны, жест загружен', await has(p, HOME, G) && await p.waitForFunction(() => !!window.gimmiSwipe, null, { timeout: 8000 }).then(() => true, () => false));

    let now = await swipe(p, drag, HOME, G, '-164px');
    check('главная, чужая группа: «Слежу» и «Скрыть»', now.shift === '-164px' && names(now) === 'Слежу,Скрыть' && good(now), now);
    await shot(p, 'hide-home-group');
    await p.click('.wswipe-v164 [data-action="swipe-hide"]');
    check('«Скрыть»: группа ушла с главной, отметка в базе, есть «Вернуть»', await undo(p, 'Группа скрыта') && await has(p, HOME, G, false) && marks() === '1', marks());
    await p.click('.undo-v57 button');
    check('«Вернуть»: группа снова на главной, отметки нет', await has(p, HOME, G) && marks() === '0', marks());
    now = await swipe(p, drag, HOME, OWN, '-82px');
    check('своя группа: только «Слежу»', now.shift === '-82px' && names(now) === 'Слежу' && good(now), now);

    await p.evaluate(() => { navigate('catalog'); catalogSectionsV163.go?.('joint'); });
    if (!await has(p, CAT, G)) await p.click('[data-action="catalog-section"][data-section="joint"]').catch(() => {});
    now = await has(p, CAT, G) ? await swipe(p, drag, CAT, G, '-164px') : {};
    check('каталог «Совместная покупка»: тот же сдвиг', now.shift === '-164px' && names(now) === 'Слежу,Скрыть' && good(now), now);
    await shot(p, 'hide-catalog-group');
    await p.click('.wswipe-v164 [data-action="swipe-hide"]');
    const link = p.locator('#catalogRequests [data-action="hidden-open"]');
    check('группа ушла из каталога, под списком — «Скрытые группы: 1»', await has(p, CAT, G, false) && await undo(p, 'Группа скрыта') && await link.textContent() === 'Скрытые группы: 1');

    await p.evaluate(() => { document.querySelector('.undo-v57')?.remove(); navigate('meet'); });
    check('«Идём вместе»: встречи видны', await has(p, MEET, M) && await has(p, MEET, MINE));
    now = await swipe(p, drag, MEET, M, '-82px');
    check('встреча: одна кнопка «Скрыть» во всю высоту карточки', now.shift === '-82px' && names(now) === 'Скрыть' && good(now), now);
    await shot(p, 'hide-meet');
    const b = await box(p, MEET, M); await p.touchscreen.tap(60, b.y + 50);
    check('касание сдвинутой встречи закрывает кнопку и встречу не открывает', await p.waitForFunction(() => document.querySelector('.wswipe-v164').hidden, null, { timeout: 4000 }).then(() => true, () => false) && !(await panel(p, MEET, M)).open);
    await swipe(p, drag, MEET, M, '-82px');
    await p.click('.wswipe-v164 [data-action="swipe-hide"]');
    check('встреча скрыта, под списком — «Скрытые встречи: 1»', await undo(p, 'Встреча скрыта') && await has(p, MEET, M, false) && await p.locator('#meetListV101 [data-action="hidden-open"]').textContent() === 'Скрытые встречи: 1' && marks() === '2', marks());
    await S.settle(p, 6000, 700); const o = await box(p, MEET, MINE); await drag(300, o.y + 50, 150, o.y + 53); now = await panel(p, MEET, MINE);
    check('своя встреча не сдвигается', !now.buttons && /^(none|0px)$/.test(now.shift), now);
    await p.evaluate(() => document.querySelector('#overlay.show') && closeModal());

    await S.reload(p, st);
    check('после перезагрузки группа и встреча остаются скрытыми', await has(p, HOME, OWN) && await has(p, HOME, G, false) && await p.evaluate(() => workspaceHiddenCards.size) === 2);
    await p.evaluate(() => navigate('meet'));
    check('встреча скрыта и после перезагрузки', await has(p, MEET, MINE) && await has(p, MEET, M, false));
    await p.evaluate(id => hideDiscoveryRequest(id, document.createElement('button')), S.admin(`select id from public.requests where title = ${q(WISH)}`).trim());
    await p.evaluate(() => document.querySelector('.undo-v57')?.remove());
    await p.click('#meetListV101 [data-action="hidden-open"]');
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#hiddenRequestsV25 article')].map(x => [x.querySelector('.small').textContent, x.querySelector('b').textContent].join(': ')));
    await p.waitForFunction(() => document.querySelectorAll('#hiddenRequestsV25 article').length === 3, null, { timeout: 8000 }).catch(() => {});
    check('окно «Скрытое»: группа, встреча и желание с подписями', (await rows()).sort().join('|') === ['Встреча: ' + M, 'Желание: ' + WISH, 'Совместная покупка: ' + G].sort().join('|'), await rows());
    await shot(p, 'hide-list');
    await p.locator('#hiddenRequestsV25 article', { hasText: M }).locator('button').click();
    check('«Вернуть в ленту» возвращает встречу, остальные на месте', await has(p, MEET, M) && (await rows()).length === 2 && marks() === '1', await rows());
    await p.evaluate(() => closeModal());

    await S.settle(p, 6000, 700); await p.locator(MEET, { hasText: M }).click();
    const inMeet = p.locator('#modal [data-action="card-hide"], .overlay.show [data-action="card-hide"]').first();
    await inMeet.waitFor({ timeout: 8000 }).catch(() => {});
    check('без жеста: в окне встречи есть «Скрыть: неинтересно»', /^Скрыть: неинтересно/.test((await inMeet.textContent()).trim()));
    await inMeet.click();
    check('кнопка скрывает встречу и закрывает окно', await has(p, MEET, M, false) && await undo(p, 'Встреча скрыта') && await p.waitForFunction(() => !document.querySelector('.overlay.show'), null, { timeout: 5000 }).then(() => true, () => false));
    await p.evaluate(() => { document.querySelector('.undo-v57')?.remove(); navigate('home'); });
    const gid = S.admin(`select id from public.hochu_crowd_campaigns_v200 where title = ${q(G)}`).trim();
    await p.evaluate(id => openCrowdV43(id), gid);
    const inGroup = p.locator('#modal [data-action="card-hide"]'); await inGroup.waitFor({ timeout: 8000 }).catch(() => {});
    check('в окне скрытой группы кнопка — «Вернуть в ленту»', await inGroup.textContent() === 'Вернуть в ленту');
    await shot(p, 'hide-group-window');
    await inGroup.click();
    check('и она возвращает группу на главную', await has(p, HOME, G) && marks() === '1', marks());
    check('ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL прогон прерван: ' + (error.stack || error)); }
  S.admin(`set session_replication_role=replica; update public.hochu_crowd_campaigns_v200 set status = 'closed', ends_at = now() - interval '1 hour' where title in (${q(G)}, ${q(OWN)}); update gimi_meet_private.meets set status = 'cancelled' where title in (${q(M)}, ${q(MINE)}); update public.requests set status = 'closed' where buyer_id = ${q(host.id)}; set session_replication_role=origin`);
  await browser.close(); server.close(); console.log(failed ? 'не прошло: ' + failed : 'скрытые группы и встречи: всё прошло'); process.exit(failed ? 1 : 0);
})();
