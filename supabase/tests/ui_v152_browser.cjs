// ГИММИ 152 · Сквозные проверки интерфейса в трёх браузерах: Chromium всегда; WebKit (Safari) и Firefox — если установлены
// (в CI ставятся все три; REQUIRE_ALL_BROWSERS=1 — обязательно). Закрытый стенд, телефон 390 (Chromium — ещё 360).
//  · главная: слова в плитках («Совместные покупки») не разрываются переносом — на iPhone был «покуп-ки»;
//  · «Идём вместе»: плашки «Желания · Совместные покупки · Идём вместе» и переходы по ним в каталог;
//  · плашка «Вышло обновление»: без новой версии её нет; при новой — есть, «×» прячет, «Обновить» перезагружает.
// Запуск: STAND_DB=gimi_ci node supabase/tests/ui_v152_browser.cjs [папка для скриншотов]
const pw = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8716), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };

async function scenario(browser, kind, tag, viewport) {
  const mobile = kind !== 'firefox';
  const st = await S.openBrowser(browser, { origin: ORIGIN, context: { viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, ...(kind !== 'chromium' ? { permissions: [] } : {}) } });
  const page = await st.ctx.newPage(), T = `${kind} ${tag}`;
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
  let fake = '';
  await page.route(/version\.json\?update-v152=/, async route => {
    const res = await route.fetch(); let body = await res.text();
    if (fake) body = body.replace(/bundle-3-[0-9a-f]{10}\.js/g, `bundle-3-${fake}.js`);
    await route.fulfill({ response: res, body });
  });
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof navigate === 'function' && typeof requests !== 'undefined' && !!window.updateV152, null, { timeout: 30000 }).catch(() => {});
  await S.settle(page, 1200);

  /* Главная: слова в плитках целые */
  await page.evaluate(() => navigate('home')); await S.settle(page, 600);
  const tiles = await page.evaluate(() => [...document.querySelectorAll('#home .paths-v149 button strong')].map(el => {
    const split = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) for (const m of n.data.matchAll(/[^\s]+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      if (new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size > 1) split.push(m[0]);
    }
    const cs = getComputedStyle(el);
    return { t: el.textContent.trim(), hy: cs.hyphens || cs.webkitHyphens, split };
  }));
  check(`${T}: главная — слова в плитках целые, автоперенос выключен`, tiles.some(x => /Совместные покупки/.test(x.t)) && tiles.every(x => x.hy === 'manual' && !x.split.length), tiles);
  /* 164.3.120: «Хочу» в навигации сразу открывает новое желание (просьба владельца); плитки сценариев — прежние (164.3.18) */
  const home164 = await page.evaluate(async () => {
    const box = document.querySelector('#home .paths-v149').getBoundingClientRect();
    const names = [...document.querySelectorAll('#home .home-paths-v32 strong')].map(x => x.textContent.trim());
    const trust = document.querySelector('.wish-trust-v164');
    document.getElementById('wishInputV64').value = ''; document.activeElement?.blur?.();
    window.wantV64(); await new Promise(r => setTimeout(r, 900));
    return { h: Math.round(box.height), w: innerWidth, names, trust: trust?.textContent || '', trustShown: !!trust?.offsetParent,
      focus: document.activeElement?.id || '', form: !!document.querySelector('.overlay.show #modal form [name=title]'), y: Math.round(scrollY) };
  });
  /* 164.3.18: по просьбе владельца — прежние плитки 2×2 с «Покупкой», без строки гарантий и примеров под полем */
  check(`${T}: главная — плитки «Хочу купить», «Совместные покупки», «Идём вместе», «Заказ для компании»`, ['Хочу купить', 'Совместные покупки', 'Идём вместе', 'Заказ для компании'].every(n => home164.names.includes(n)), home164);
  check(`${T}: главная — под полем желания нет строки гарантий и примеров`, !home164.trust && !(await page.locator('.wish-hints-v64').count()), home164);
  check(`${T}: главная — «Хочу» в навигации открывает новое желание, страница не прокручивается`, home164.form && home164.focus !== 'wishInputV64' && home164.y === 0, home164);
  await page.evaluate(() => closeModal());
  await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
  if (SHOTS) await page.locator('#home .paths-v149').screenshot({ path: path.join(SHOTS, `ui-${kind}-${tag}-home.png`) }).catch(() => {});

  /* «Идём вместе»: плашки и переходы */
  await page.evaluate(() => navigate('meet')); await S.settle(page, 700);
  const kinds = await page.evaluate(() => [...document.querySelectorAll('#meet .meet-kinds-v152 button')].map(b => `${b.textContent.trim()}:${b.getAttribute('aria-pressed')}:${b.offsetHeight >= 44}`));
  check(`${T}: «Идём вместе» — та же панель разделов`, kinds.join('|') === 'Желания:false:true|Совместная покупка:false:true|Идём вместе:true:true', kinds);
  await page.locator('#meet .meet-kinds-v152 [data-section="joint"]').click(); await S.settle(page, 700);
  check(`${T}: из «Идём вместе» — в совместные покупки`, await page.evaluate(() => document.getElementById('catalog').classList.contains('active') && catalogKindV60 === 'crowd'));
  await page.locator('#catalogKindsV60 [data-section="meet"]').click(); await S.settle(page, 700);
  check(`${T}: из каталога снова в «Идём вместе» — плашки видны`, await page.evaluate(() => { const b = document.querySelector('#meet .meet-kinds-v152'); return document.getElementById('meet').classList.contains('active') && !!b && b.offsetHeight > 0; }));
  await page.locator('#meet .meet-kinds-v152 [data-section="wishes"]').click(); await S.settle(page, 700);
  check(`${T}: из «Идём вместе» — в желания`, await page.evaluate(() => document.getElementById('catalog').classList.contains('active') && catalogKindV60 === 'wishes'));

  /* Плашка «Вышло обновление» */
  await page.evaluate(() => navigate('home')); await S.settle(page, 1500, 100);
  await page.evaluate(() => window.updateV152.check()); await S.settle(page, 700);
  check(`${T}: та же версия — плашки нет`, await page.locator('#updateV152').count() === 0);
  fake = '0123456789';
  await page.evaluate(() => window.updateV152.check()); await S.settle(page, 700);
  const bar = await page.evaluate(() => { const b = document.getElementById('updateV152'); if (!b) return null; const r = b.getBoundingClientRect(), nav = document.querySelector('.bottom')?.getBoundingClientRect(); return { text: b.innerText, role: b.getAttribute('role'), inView: r.top >= 0 && r.bottom <= innerHeight, aboveNav: !nav || r.bottom <= nav.top + 1, fits: r.left >= 0 && r.right <= innerWidth, btns: [...b.querySelectorAll('button')].map(x => x.offsetHeight >= 44 && x.offsetWidth >= 44) }; });
  check(`${T}: новая версия — плашка «Вышло обновление» с «Обновить»`, !!bar && /Вышло обновление/.test(bar.text) && /Обновить/.test(bar.text) && bar.role === 'status', bar);
  check(`${T}: плашка на экране, над нижним меню, кнопки не меньше 44 px`, !!bar && bar.inView && bar.aboveNav && bar.fits && bar.btns.every(Boolean), bar);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `ui-${kind}-${tag}-update.png`) });
  await page.locator('#updateV152 .update-later-v152').click();
  await page.evaluate(() => window.updateV152.check()); await S.settle(page, 700);
  check(`${T}: «×» прячет плашку, для этой версии больше не показывается`, await page.locator('#updateV152').count() === 0);
  fake = 'abcdefabcd';
  await page.evaluate(() => { window.__beforeReloadV152 = true; window.updateV152.check(); }); await S.settle(page, 700);
  check(`${T}: следующая новая версия — плашка снова есть`, await page.locator('#updateV152').count() === 1);
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#updateV152 .update-go-v152').click()]);
  check(`${T}: «Обновить» перезагружает страницу`, await page.evaluate(() => !window.__beforeReloadV152));
  check(`${T}: нет ошибок на странице`, !errors.length, errors);
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT);
  for (const [kind, type] of [['chromium', pw.chromium], ['webkit', pw.webkit], ['firefox', pw.firefox]]) {
    let browser;
    try { browser = await type.launch(); } catch (e) {
      if (process.env.REQUIRE_ALL_BROWSERS === '1' || kind === 'chromium') check(`${kind}: запуск браузера`, false, e.message.split('\n')[0]);
      else console.log(`skip  ${kind}: не установлен в этой среде`);
      continue;
    }
    const sizes = kind === 'chromium' ? [['390', { width: 390, height: 844 }], ['360', { width: 360, height: 760 }]] : [['390', { width: 390, height: 844 }]];
    for (const [tag, viewport] of sizes) {
      try { await scenario(browser, kind, tag, viewport); } catch (e) { check(`${kind} ${tag}: сценарий без исключений`, false, e.stack || e.message); }
    }
    await browser.close();
  }
  server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
