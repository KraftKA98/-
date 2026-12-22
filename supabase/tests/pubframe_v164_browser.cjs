// ГИММИ 164.3.62 (аудит, п. 070): «Рамка желания» после публикации. Проверяем: показ по точке request:published,
// длительность ≤ 900 мс, не меньше 50 кадров/с при замедлении процессора ×4 (Chromium), пропуск касанием,
// полный показ только первые три раза, при выключенных анимациях — без показа и без загрузки модуля. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8986), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const buyer = S.addUser('pf1b' + (Date.now() % 100000));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  const ready = p => p.waitForFunction(() => typeof user !== 'undefined' && !!user && window.gimmiCore?.hooks, null, { timeout: 20000 });
  const fire = (p, title) => p.evaluate(t => gimmiCore.hooks.run('request:published', { id: '00000000-0000-4000-8000-000000000001', request: { id: '00000000-0000-4000-8000-000000000001', title: t } }), title);
  try {
    const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open(); await ready(p);
    const cdp = await st.ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // 1. Первый показ: кадры считаем по requestAnimationFrame, пока рамка на экране
    await fire(p, 'Велосипед городской');
    await p.waitForSelector('.g-pubframe', { timeout: 10000 });
    const m = await p.evaluate(() => new Promise(resolve => {
      const box = document.querySelector('.g-pubframe'), t0 = performance.now();
      const total = Math.max(...box.getAnimations({ subtree: true }).map(a => { const t = a.effect.getComputedTiming(); return t.endTime; }));
      let frames = 0, worst = 0, last = t0;
      const tick = now => { frames++; worst = Math.max(worst, now - last); last = now; if (box.isConnected) requestAnimationFrame(tick); else resolve({ total, ms: now - t0, frames, worst: Math.round(worst), title: box.querySelector('.g-pubframe-title')?.textContent }); };
      requestAnimationFrame(tick);
    }));
    const fps = m.frames / (m.ms / 1000);
    console.log(`  рамка: ${Math.round(m.ms)} мс, ${m.frames} кадров, ${fps.toFixed(1)} кадров/с, худший кадр ${m.worst} мс (процессор ×4)`);
    check('рамка показана с названием желания', m.title === 'Велосипед городской', m);
    check('длительность анимации не больше 900 мс', m.total <= 900, m);
    check('не меньше 50 кадров/с при процессоре ×4', fps >= 50, { fps, m });
    check('после показа рамка убрана', !(await p.$('.g-pubframe')));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    // 2. Касание пропускает показ
    await fire(p, 'Второе желание');
    await p.waitForSelector('.g-pubframe', { timeout: 10000 });
    await p.locator('.g-pubframe').dispatchEvent('pointerdown');
    check('касание сразу убирает рамку', !(await p.$('.g-pubframe')));
    // 3. Третий показ — есть, четвёртый — нет
    await fire(p, 'Третье желание');
    await p.waitForSelector('.g-pubframe', { timeout: 10000 });
    await p.keyboard.press('Escape');
    check('Escape убирает рамку', !(await p.$('.g-pubframe')));
    await fire(p, 'Четвёртое желание');
    check('с четвёртой публикации рамка не показывается', !(await p.waitForSelector('.g-pubframe', { timeout: 1500 }).catch(() => null)));
    check('без ошибок страницы', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
    // 4. Выключенные анимации: ни показа, ни загрузки модуля
    const st2 = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' } });
    const p2 = await st2.open(); await ready(p2);
    const loads = []; p2.on('request', r => { if (/publish-frame/.test(r.url())) loads.push(r.url()); });
    await fire(p2, 'Тихое желание');
    check('при выключенных анимациях рамки нет', !(await p2.waitForSelector('.g-pubframe', { timeout: 1500 }).catch(() => null)));
    check('при выключенных анимациях модуль не загружается', !loads.length, loads);
    await st2.ctx.close();
  } catch (e) { check('сценарий без исключений', false, String(e.message || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `pubframe_v164: не пройдено ${failed}` : 'pubframe_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
