// ГИММИ 164.3.63 (аудит, п. 069): «карточка → желание». Окно желания вырастает из нажатой карточки за 0,32 с
// (только transform и opacity — поток компоновки), открытие не из карточки — прежний вид, при выключенных анимациях —
// без перехода. На время перехода размытие фона выключено (оно съедало больше половины кадров) и потом возвращается.
// Кадры печатаются для сведения: их число зависит от машины, поэтому порог 50 кадров/с здесь не проверяется.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8987), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('mo1b' + n), viewer = S.addUser('mo1v' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Кофемашина рожковая ${n}','Для дома','Бытовая техника','Екатеринбург',40000,now()+interval '10 days','open');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  const openFromCard = async p => {
    await p.waitForFunction(t => typeof requests !== 'undefined' && requests.some(r => r.title === t), `Кофемашина рожковая ${n}`, { timeout: 20000 });
    const card = `.g-wish[data-wish-id="${await p.evaluate(t => requests.find(r => r.title === t).id, `Кофемашина рожковая ${n}`)}"]`;
    await p.evaluate(() => navigate('catalog'));
    await p.locator(card).locator('visible=true').first().waitFor({ timeout: 20000 });
    await p.evaluate(() => { window.__morph = null; const watch = () => { const m = document.querySelector('.overlay.show .modal'); const a = m?.getAnimations().find(x => x.id === 'wish-morph-v164'); if (a) { const glass = () => ['header', '.overlay.show'].map(s => getComputedStyle(document.querySelector(s)).backdropFilter).join(); const blurAt = glass(); const t0 = performance.now(); let frames = 0, worst = 0, last = t0; const tick = now => { frames++; worst = Math.max(worst, now - last); last = now; if (a.playState === 'running') requestAnimationFrame(tick); else window.__morph = { frames, ms: now - t0, worst: Math.round(worst), dur: a.effect.getTiming().duration, blur: blurAt, props: [...new Set(a.effect.getKeyframes().flatMap(k => Object.keys(k).filter(x => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))))].sort().join() }; }; requestAnimationFrame(tick); } else if (!window.__morphStop) requestAnimationFrame(watch); }; window.__morphStop = false; requestAnimationFrame(watch); setTimeout(() => { window.__morphStop = true; }, 3000); });
    const el = p.locator(card).locator('visible=true').first();
    if (p.__trace) await browser.startTracing(p, { categories: ['disabled-by-default-devtools.timeline.frame', 'devtools.timeline', 'blink.animations', 'cc'] });
    await el.click({ position: { x: 24, y: 24 } });
    await p.waitForSelector('.overlay.show .modal', { timeout: 15000 });
    await p.waitForFunction(() => window.__morph || window.__morphStop, null, { timeout: 5000 }).catch(() => {});
    const out = await p.evaluate(() => window.__morph);
    if (p.__trace) {
      const ev = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
      // Окно самого перехода — по событиям анимации; кадры — отрисованные компоновщиком (DrawFrame) и пропущенные
      const b = ev.find(e => e.name === 'Animation' && e.ph === 'b' && !e.args?.data?.displayName && /id='modal'/.test(e.args?.data?.nodeName || '')); // у анимации из скрипта имени в трассе нет
      const key = b && JSON.stringify(b.id2 || b.id), end = b && ev.find(e => e.name === 'Animation' && e.ph === 'e' && JSON.stringify(e.id2 || e.id) === key && e.ts > b.ts);
      if (b && end && out) {
        const inWin = name => ev.filter(e => e.name === name && e.ts >= b.ts && e.ts <= end.ts).length;
        Object.assign(out, { drawn: inWin('DrawFrame'), dropped: inWin('DroppedFrame'), winMs: (end.ts - b.ts) / 1000 });
      }
    }
    return out;
  };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: viewer, context: { viewport: { width: 1280, height: 860 } } });
    const p = await st.open(); p.__trace = true;
    await p.waitForFunction(() => typeof navigate === 'function' && typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
    const m = await openFromCard(p);
    const fps = m ? m.frames / (m.ms / 1000) : 0;
    const cfps = m && m.winMs ? m.drawn / (m.winMs / 1000) : 0;
    if (m) console.log(`  переход: ${Math.round(m.winMs || m.ms)} мс; компоновщик — ${m.drawn} кадров (${cfps.toFixed(1)} кадров/с), пропущено ${m.dropped}; главный поток — ${fps.toFixed(1)} кадров/с (там идёт отрисовка содержимого окна)`);
    check('окно желания вырастает из нажатой карточки', !!m, m);
    check('переход 280–350 мс', m && m.dur >= 280 && m.dur <= 350, m);
    check('анимируются только transform и opacity', m && m.props === 'opacity,transform', m);
    check('на время перехода размытие фона и шапки выключено', m && m.blur === 'none,none', m);
    const blurAfter = await p.evaluate(() => { const o = document.querySelector('.overlay.show'); const h = document.querySelector('header'); return { css: getComputedStyle(o).backdropFilter, head: getComputedStyle(h).backdropFilter, inline: o.style.backdropFilter + h.style.backdropFilter }; });
    check('после перехода размытие вернулось', /blur/.test(blurAfter.css) && /blur/.test(blurAfter.head) && !blurAfter.inline, blurAfter);
    await p.evaluate(() => closeModal());
    // Открытие не из карточки (ссылка, клавиатура) — прежний вид
    await p.evaluate(id => showRequest(id), await p.evaluate(t => requests.find(r => r.title === t)?.id, `Кофемашина рожковая ${n}`));
    await p.waitForSelector('.overlay.show .modal', { timeout: 15000 });
    check('открытие не из карточки — без перехода', !(await p.evaluate(() => document.querySelector('.overlay.show .modal').getAnimations().some(a => a.id === 'wish-morph-v164'))));
    await p.evaluate(() => closeModal());
    check('без ошибок страницы', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
    const st2 = await S.openBrowser(browser, { origin, startAs: viewer, context: { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' } });
    const p2 = await st2.open();
    await p2.waitForFunction(() => typeof navigate === 'function' && typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
    check('при выключенных анимациях — без перехода', !(await openFromCard(p2)));
    await st2.ctx.close();
  } catch (e) { check('сценарий без исключений', false, String(e.message || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `morph_v164: не пройдено ${failed}` : 'morph_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
