// ГИММИ 157.7 (CL2-DES-13): подсказка установки на iPhone — светлая полоса ≤ 64px, со второго визита,
// не поверх формы, один раз. Только локальный стенд; время ускоряем часами Playwright.
const S = require('./stand.cjs'), pw = require('playwright');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
(async () => {
  const port = Number(process.env.STAND_PORT || 8957), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const run = async (who, visits, setup) => {
    const st = await S.openBrowser(browser, { origin, startAs: S.addUser(who), context: { userAgent: UA, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    await st.ctx.addInitScript(v => { try { if (!sessionStorage.getItem('pwa-test')) { sessionStorage.setItem('pwa-test', '1'); localStorage.setItem('gimmi-pwa-visits-v157', v); } } catch { /* ignore: стенд */ } }, String(visits));
    await st.ctx.clock.install();
    const p = await st.open();
    await p.waitForFunction(() => !!user);
    if (setup) await setup(p);
    await p.clock.runFor(31000);
    const r = await p.evaluate(() => { const a = document.querySelector('.pwa-install'); if (!a) return null; const cs = getComputedStyle(a), b = a.getBoundingClientRect(); return { h: Math.round(b.height), bg: cs.backgroundColor, text: a.textContent }; });
    return { p, st, r };
  };
  try {
    const first = await run('pwa157a', 0);
    check('первый визит: через 30 с подсказки нет', first.r === null, first.r);
    await first.st.ctx.close();

    const second = await run('pwa157b', 1);
    check('второй визит: светлая полоса', !!second.r && second.r.bg === 'rgb(255, 253, 248)', second.r);
    check('высота полосы не больше 64px', !!second.r && second.r.h <= 64, second.r);
    check('кнопка «Как установить»', !!second.r && /Как установить/.test(second.r.text), second.r);
    await second.p.click('.pwa-install .pwa-accept');
    check('инструкция раскрывается по кнопке', /На экран Домой/.test(await second.p.textContent('.pwa-install')));
    await second.p.reload(); await second.p.waitForFunction(() => !!user); await second.p.clock.runFor(31000);
    check('показывается один раз', !(await second.p.$('.pwa-install')));
    await second.st.ctx.close();

    const form = await run('pwa157c', 1, p => p.evaluate(() => { const i = document.querySelector('.page.active input:not([type=hidden]), .page.active textarea'); i?.focus(); return !!i; }));
    check('в форме подсказки нет', form.r === null, form.r);
    await form.st.ctx.close();
  } finally { await browser.close(); server.close(); }
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
