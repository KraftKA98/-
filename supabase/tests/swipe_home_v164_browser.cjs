// ГИММИ 164.3.113: сдвиг карточки влево на главной — как в каталоге (новый аудит, п. 426).
// Желание: «Слежу» и «Скрыть», оба действия можно вернуть. Группа: те же две кнопки (164.3.115). Встречи, свои группы и список скрытого — hide_cards_v164_browser.cjs.
// Касание сдвинутой карточки и касание мимо только закрывают кнопки; обычное касание по-прежнему открывает желание.
// Прокрутку вверх-вниз жест не цепляет; вправо и от края экрана не занят; в виде плиткой и у гостя жеста нет.
// Ленту перерисовали при открытых кнопках — кнопки убираются, а не остаются висеть над чужой карточкой.
// Касания подаются через CDP, как в catalog_tools_v164_browser.cjs. Настоящий iPhone этим не заменяется.
// Запуск: STAND_DB=gimi_ci STAND_PORT=9321 node supabase/tests/swipe_home_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8998), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('sh1b' + n), seller = S.addUser('sh1s' + n), q = S.q;
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  /* Лента стенда — только эти желания: остальные на время теста скрываются и возвращаются в конце. */
  const parked = S.admin(`set session_replication_role=replica; update public.requests set is_hidden = true where status = 'open' and not is_hidden returning id`).split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x));
  const GROUP = 'Группа сдвига ' + n, WISH = 'Букет роз', ALL = [WISH, 'Велосипед', 'Лампа'];
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
    select ${q(buyer.id)}, x.t, 'Описание', x.c, 'Екатеринбург', x.b, now()+interval '10 days', 'open', now() - (x.o || ' minutes')::interval
      from (values ('${WISH}','Букеты и цветы',5200,1), ('Велосипед','Велосипеды',45000,2), ('Лампа','Освещение',3500,3)) x(t,c,b,o);
    insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at)
      values (${q(buyer.id)}, ${q(GROUP)}, 'Спорт', 'Екатеринбург', 'Описание', 10, now() + interval '5 days');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const touches = async p => { const cdp = await p.context().newCDPSession(p), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    return async (x1, y1, x2, y2, steps = 8) => { await send('touchStart', [{ x: x1, y: y1 }]); for (let i = 1; i <= steps; i++) { await send('touchMove', [{ x: x1 + (x2 - x1) * i / steps, y: y1 + (y2 - y1) * i / steps }]); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))); } await send('touchEnd', []); }; };
  const box = (p, title) => p.evaluate(t => { const c = [...document.querySelectorAll('#homeRequests > .card')].find(x => x.querySelector('h3')?.textContent.trim() === t); c.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, id: c.dataset.wishId || c.dataset.crowdCardV43 }; }, title);
  const state = (p, title) => p.evaluate(t => { const c = [...document.querySelectorAll('#homeRequests > .card')].find(x => x.querySelector('h3')?.textContent.trim() === t), panel = document.querySelector('.wswipe-v164'), on = !!panel && !panel.hidden && panel.getBoundingClientRect().width > 1, r = c?.getBoundingClientRect(), b = on && panel.getBoundingClientRect();
    return { shift: c ? getComputedStyle(c).translate : 'нет', moved: [...document.querySelectorAll('#homeRequests > .card')].filter(x => x.style.translate).length, y: Math.round(scrollY), x: Math.round(scrollX), open: !!document.querySelector('#overlay.show'),
      panel: on ? [...panel.children].filter(x => x.getClientRects().length).map(x => { const k = x.getBoundingClientRect(); return [x.textContent.trim(), Math.round(k.width), Math.round(k.height), x.getAttribute('aria-pressed'), x.contains(document.elementFromPoint(k.left + k.width / 2, k.top + 30))]; }) : null,
      line: on ? [Math.round(b.top - r.top), Math.round(b.height - r.height)] : null }; }, title);
  const settled = (p, title, want) => p.waitForFunction(([t, w]) => { const c = [...document.querySelectorAll('#homeRequests > .card')].find(x => x.querySelector('h3')?.textContent.trim() === t); if (!c) return false; const now = getComputedStyle(c).translate; return (w === 'none' ? !c.style.translate && /^(none|0px)$/.test(now) : now === w) && !c.getAnimations().length; }, [title, want], { timeout: 4000 }).then(() => true, () => false);
  const gone = p => p.waitForFunction(() => !document.querySelector('.wswipe-v164') || document.querySelector('.wswipe-v164').hidden, null, { timeout: 3000 }).then(() => true, () => false);
  const openCard = async (p, drag, title, want = '-164px') => { for (let i = 0; i < 3; i++) { await S.settle(p, 6000, 700); const b = await box(p, title); await drag(300, b.y + 60, 150, b.y + 64); if (await settled(p, title, want)) return b; await p.evaluate(() => scrollBy(0, 2)); } return box(p, title); };
  const undo = p => p.waitForFunction(() => document.querySelector('.undo-v57 span')?.textContent, null, { timeout: 8000 }).then(x => x.jsonValue(), () => '');
  const wishes = (p, want) => p.waitForFunction(w => JSON.stringify([...document.querySelectorAll('#homeRequests > .wish-card h3')].map(x => x.textContent.trim()).sort()) === w, JSON.stringify([...want].sort()), { timeout: 8000 }).then(() => true, () => false);
  const start = async (options, look = 'list') => {
    const st = await S.openBrowser(browser, { origin, ...options });
    await st.ctx.addInitScript(v => { try { localStorage.setItem('gimi-catalog-view-v69', v); } catch { /* ignore: хранилище закрыто — вид по умолчанию */ } }, look);
    const p = await st.open(); await p.waitForSelector('#homeRequests > .wish-card[data-wish-id]', { timeout: 20000 });
    await p.waitForFunction(t => [...document.querySelectorAll('#homeRequests > .crowd-card-v44 h3')].some(x => x.textContent.trim() === t), GROUP, { timeout: 15000 });
    await S.settle(p, 12000, 1000); return { st, p, drag: await touches(p) };
  };
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  const clean = (name, st) => check(name + ': ошибок страницы нет', !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
  try {
    {
      const { st, p, drag } = await start({ startAs: seller, context: PHONE });
      check('вошедшему на телефоне жест загружен вместе с главной', await p.waitForFunction(() => !!window.gimmiSwipe, null, { timeout: 8000 }).then(() => true, () => false));
      let b = await box(p, WISH), a = await state(p, WISH);
      await drag(200, b.y + 40, 204, b.y - 220);
      await p.waitForFunction(y => Math.abs(scrollY - y) > 60, a.y, { timeout: 4000 }).catch(() => {});
      let now = await state(p, WISH);
      check('прокрутка вверх-вниз по карточкам листает страницу и карточки не цепляет', Math.abs(now.y - a.y) > 60 && !now.moved && !now.panel, { a, now });
      await S.settle(p, 6000, 600); b = await box(p, WISH);
      await drag(150, b.y + 60, 300, b.y + 62); const right = await state(p, WISH);
      await drag(384, b.y + 60, 200, b.y + 62); const edge = await state(p, WISH);
      check('вправо и от края экрана жест не занят', !right.moved && !right.panel && !edge.moved && !edge.panel, { right, edge });
      await p.evaluate(() => document.querySelector('#overlay.show') && closeModal());

      b = await openCard(p, drag, WISH); now = await state(p, WISH);
      check('желание: сдвиг влево открывает «Слежу» и «Скрыть» во всю высоту карточки, обе нажимаются', now.shift === '-164px' && now.moved === 1 && now.x === 0 && now.panel?.map(x => x[0]).join() === 'Слежу,Скрыть' && now.panel.every(x => x[1] >= 64 && x[2] >= 100 && x[4]) && now.line.every(x => Math.abs(x) <= 1), now);
      await shot(p, 'swipe-home-wish');
      await p.touchscreen.tap(60, b.y + 60);
      check('касание сдвинутой карточки только закрывает кнопки, желание не открывается', await settled(p, WISH, 'none') && await gone(p) && !(await state(p, WISH)).open, await state(p, WISH));
      await openCard(p, drag, WISH);
      const other = await p.evaluate(() => { const r = [...document.querySelectorAll('#homeRequests > .wish-card')].map(x => [x, x.getBoundingClientRect()]).find(([x, r]) => !x.style.translate && r.bottom > 160 && r.top < innerHeight - 200)[1]; return { x: r.left + 40, y: Math.max(r.top + 12, 120) }; });
      await p.touchscreen.tap(other.x, other.y);
      check('касание другой карточки только закрывает кнопки', await settled(p, WISH, 'none') && await gone(p) && !(await state(p, WISH)).open, await state(p, WISH));

      b = await openCard(p, drag, WISH); await p.click('.wswipe-v164 [data-action="swipe-follow"]');
      check('«Слежу»: желание в избранном, есть «Вернуть»', await undo(p) === 'Слежу за желанием' && await p.evaluate(id => favorites.has(id), b.id));
      await p.click('.undo-v57 button');
      check('«Вернуть» снимает отслеживание', await p.waitForFunction(id => !favorites.has(id), b.id, { timeout: 8000 }).then(() => true, () => false));
      await p.evaluate(() => document.querySelector('.undo-v57')?.remove());

      await openCard(p, drag, WISH); await p.click('.wswipe-v164 [data-action="swipe-hide"]');
      check('«Скрыть»: желание ушло с главной, кнопки закрыты', await wishes(p, ALL.filter(x => x !== WISH)) && await undo(p) === 'Желание скрыто' && await gone(p));
      await p.click('.undo-v57 button');
      check('«Вернуть» возвращает желание на главную', await wishes(p, ALL));

      b = await openCard(p, drag, GROUP); now = await state(p, GROUP);
      check('группа: сдвиг открывает «Слежу» и «Скрыть»', now.shift === '-164px' && now.panel?.map(x => x[0]).join() === 'Слежу,Скрыть' && now.panel[0][1] >= 64 && now.panel[0][3] === 'false' && now.panel[0][4], now);
      await shot(p, 'swipe-home-group');
      await p.evaluate(() => document.querySelector('.undo-v57')?.remove());
      await p.click('.wswipe-v164 [data-action="swipe-follow"]');
      check('группа: «Слежу» добавляет её в избранное, есть «Вернуть»', await undo(p) === 'Слежу за группой' && await p.evaluate(id => crowdSavedV45.has(id), b.id));
      await p.click('.undo-v57 button');
      check('группа: «Вернуть» убирает из избранного', await p.waitForFunction(id => !crowdSavedV45.has(id), b.id, { timeout: 8000 }).then(() => true, () => false));

      await openCard(p, drag, WISH);
      await p.evaluate(t => { const r = requests.find(x => x.title === t); r.budget = 5300; renderHomeFeed(); }, WISH);
      check('ленту перерисовали при открытых кнопках — кнопки убраны, карточка на месте', await gone(p) && await settled(p, WISH, 'none'), await state(p, WISH));

      await S.settle(p, 6000, 700); b = await box(p, WISH); await p.touchscreen.tap(b.x + 60, b.y + 60);
      check('обычное касание по-прежнему открывает желание', await p.waitForSelector('#overlay.show', { timeout: 6000 }).then(() => true, () => false));
      await p.evaluate(() => closeModal()); await p.waitForFunction(() => !document.querySelector('#overlay.show'), null, { timeout: 6000 }).catch(() => {});
      await p.evaluate(() => document.querySelector('#home [data-action="look"][data-view-v69="grid"]').click()); await S.settle(p, 6000, 700);
      b = await box(p, WISH); await drag(b.x + b.w - 30, b.y + 60, b.x + b.w - 170, b.y + 62); now = await state(p, WISH);
      check('плиткой по две карточки жеста нет', !now.moved && !now.panel, now);
      clean('телефон', st); await st.ctx.close();
    }
    {
      const { st, p, drag } = await start({ context: PHONE }), b = await box(p, WISH);
      await drag(300, b.y + 60, 150, b.y + 62); const now = await state(p, WISH);
      check('гость: жеста нет и его файл не скачан', !now.moved && !now.panel && await p.evaluate(() => !window.gimmiSwipe && !performance.getEntriesByType('resource').some(x => /swipe-row/.test(x.name))), now);
      clean('гость', st); await st.ctx.close();
    }
  } catch (error) { failed++; console.log('FAIL прогон прерван: ' + (error.stack || error)); }
  if (parked.length) S.admin(`set session_replication_role=replica; update public.requests set is_hidden = false where id in (${parked.map(q).join(',')}); set session_replication_role=origin`);
  S.admin(`set session_replication_role=replica; update public.hochu_crowd_campaigns_v200 set status = 'closed', ends_at = now() - interval '1 hour' where title = ${q(GROUP)}; update public.requests set status = 'closed' where buyer_id = ${q(buyer.id)}; set session_replication_role=origin`);
  await browser.close(); server.close(); console.log(failed ? 'не прошло: ' + failed : 'сдвиг карточек на главной: всё прошло'); process.exit(failed ? 1 : 0);
})();
