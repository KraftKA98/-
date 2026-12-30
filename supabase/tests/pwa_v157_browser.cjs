// ГИММИ 157.7 (CL2-DES-13): подсказка установки на iPhone — светлая полоса ≤ 64px, со второго визита,
// не поверх формы, один раз. Только локальный стенд; время ускоряем часами Playwright.
const S = require('./stand.cjs'), pw = require('playwright');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
(async () => {
  const port = Number(process.env.STAND_PORT || 8957), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const run = async (who, visits, setup, ua = UA, currentDocs = true) => {
    const st = await S.openBrowser(browser, { origin, startAs: S.addUser(who), currentDocs, context: { userAgent: ua, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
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

    const second = await run('pwa157b', 1, null, UA, false); // pending consent must coexist with the install hint
    check('второй визит: светлая полоса', !!second.r && second.r.bg === 'rgb(255, 253, 248)', second.r);
    check('высота полосы не больше 64px', !!second.r && second.r.h <= 64, second.r);
    check('кнопка «Как установить»', !!second.r && /Как установить/.test(second.r.text), second.r);
    const separate = await second.p.evaluate(() => {
      const notice = document.querySelector('[data-consent-bar-v157]'), hint = document.querySelector('.pwa-install');
      return !!notice && !!hint && notice.getBoundingClientRect().bottom <= hint.getBoundingClientRect().top;
    });
    check('непринятые документы видны отдельно от подсказки установки', separate);
    await second.p.click('.pwa-install .pwa-accept');
    // Новый аудит, п. 439: по кнопке — три шага со значками (общая подсказка ios-install-v164.js, грузится по требованию)
    const guide = p => p.waitForFunction(() => !!document.querySelector('.pwa-install .ios-guide-v164 li'), null, { timeout: 15000 }).then(() => p.evaluate(() => {
      const g = document.querySelector('.pwa-install .ios-guide-v164'), bar = document.querySelector('.pwa-install').getBoundingClientRect();
      return { kind: g.dataset.iosGuide, steps: [...g.querySelectorAll('li')].map(li => li.innerText.replace(/\s+/g, ' ').trim()), icons: g.querySelectorAll('li svg').length, text: g.innerText, top: Math.round(bar.top), bottom: Math.round(bar.bottom), left: Math.round(bar.left), right: Math.round(bar.right), w: innerWidth, h: innerHeight };
    }), () => null);
    const old = await guide(second.p);
    check('инструкция раскрывается по кнопке: три шага со значками', !!old && old.steps.length === 3 && old.icons === 3 && /На экран „Домой“/.test(old.text) && /об ответе продавца/.test(old.text), old);
    check('Safari 17: первый шаг — «Поделиться»', !!old && old.kind === 'old' && /^Нажми «Поделиться»/.test(old.steps[0]), old && old.steps);
    check('раскрытая полоса помещается в экран', !!old && old.top >= 0 && old.bottom <= old.h && old.left >= 0 && old.right <= old.w, old);
    if (process.env.SHOTS) await second.p.screenshot({ path: process.env.SHOTS + '/ios-guide-bar-390-light-17.png' });
    await second.p.reload(); await second.p.waitForFunction(() => !!user); await second.p.clock.runFor(31000);
    check('показывается один раз', !(await second.p.$('.pwa-install')));
    await second.st.ctx.close();

    // Safari 26: «Поделиться» в обычном виде спрятано за «•••» — начинаем с него
    const fresh = await run('pwa157d', 1, null, UA.replace('Version/17.0', 'Version/26.0'));
    check('Safari 26: полоса та же, не выше 64px', !!fresh.r && fresh.r.h <= 64 && /Как установить/.test(fresh.r.text), fresh.r);
    await fresh.p.click('.pwa-install .pwa-accept');
    const now = await guide(fresh.p);
    check('Safari 26: первый шаг — «•••» с подсказкой про «Поделиться»', !!now && now.kind === 'new' && /^Нажми «•••» рядом с адресом сайта\. Видишь «Поделиться» сразу — начни с него\.$/.test(now.steps[0]) && /«Поделиться»/.test(now.steps[1]) && /На экран „Домой“/.test(now.steps[2]), now && now.steps);
    check('Safari 26: раскрытая полоса помещается в экран', !!now && now.top >= 0 && now.bottom <= now.h && now.left >= 0 && now.right <= now.w, now);
    if (process.env.SHOTS) await fresh.p.screenshot({ path: process.env.SHOTS + '/ios-guide-bar-390-light-26.png' });
    await fresh.st.ctx.close();

    const form = await run('pwa157c', 1, p => p.evaluate(() => { const i = document.querySelector('.page.active input:not([type=hidden]), .page.active textarea'); i?.focus(); return !!i; }));
    check('в форме подсказки нет', form.r === null, form.r);
    await form.st.ctx.close();
  } finally { await browser.close(); server.close(); }
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
