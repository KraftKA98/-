// ГИММИ 154.1 · Профиль: «Поддержка» и «Идеи для ГИММИ» — отдельным блоком в самом низу, две кнопки в ряд.
// Chromium всегда; WebKit (Safari) и Firefox — если установлены (в CI обязательны, REQUIRE_ALL_BROWSERS=1).
// Телефон 390 (Chromium — ещё 360 и компьютер 1280). Закрытый стенд, вошедший пользователь.
// Запуск: STAND_DB=gimi_ci node supabase/tests/profile_v154_browser.cjs [папка для скриншотов]
const pw = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8717), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };

const state = page => page.evaluate(() => {
  const panel = document.getElementById('profileContent'), foot = panel?.querySelector(':scope > .profile-help-v154');
  const kids = panel ? [...panel.children].map(x => x.className.split(' ')[0] || x.tagName) : [];
  const btns = foot ? [...foot.querySelectorAll('.profile-help-row-v154 > button')] : [];
  const lines = el => { const n = [...el.childNodes].find(x => x.nodeType === 3 && x.data.trim()); if (!n) return 0; const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size; };
  const info = btns.map(b => { const r = b.getBoundingClientRect(); return { key: b.dataset.helpV154, text: b.innerText.trim(), h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), cut: b.scrollWidth > b.clientWidth + 1, lines: lines(b) }; });
  const sc = panel?.querySelector(':scope > .profile-shortcuts');
  return {
    kids, last: kids[kids.length - 1], beforeLast: kids[kids.length - 2], feet: panel?.querySelectorAll('.profile-help-v154').length || 0,
    note: foot?.querySelector('.profile-help-note-v154')?.innerText || '', info,
    inShortcuts: sc ? [...sc.querySelectorAll('button')].filter(b => /openSupportV30/.test(b.getAttribute('data-on-click') || '') || b.matches('[data-ideas-entry-v126]')).length : -1,
    shortcuts: sc ? [...sc.querySelectorAll('button')].map(b => b.innerText.trim()) : [],
    exit: panel?.querySelectorAll('[data-profile-exit]').length || 0, supports: panel?.querySelectorAll('button[data-on-click^="openSupportV30"]').length || 0, ideas: panel?.querySelectorAll('[data-ideas-entry-v126]').length || 0,
    width: innerWidth, scroll: document.documentElement.scrollWidth,
    /* по-настоящему ниже на экране (а не только в разметке): верх блока ниже всех остальных частей профиля */
    visualLast: !!foot && [...panel.children].filter(x => x !== foot && x.getBoundingClientRect().height > 0).every(x => x.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top + 1)
  };
});

async function scenario(browser, kind, tag, viewport) {
  const mobile = kind !== 'firefox' && viewport.width < 600;
  const who = S.addUser(`prof154${kind}${tag}`);
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: { viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, ...(kind !== 'chromium' ? { permissions: [] } : {}) } });
  const page = await st.open(''), T = `${kind} ${tag}`;
  await page.evaluate(() => navigate('profile'));
  await page.waitForFunction(() => !!document.querySelector('#profileContent > .profile-help-v154 [data-help-v154="ideas"]'), null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 1500, 500);
  let s = await state(page);
  check(`${T}: блок «Поддержка · Идеи для ГИММИ» — самый нижний в профиле, сразу после «Сообщества ГИММИ» (и на экране)`, s.last === 'profile-help-v154' && s.beforeLast === 'population-v57' && s.feet === 1 && s.visualLast, s);
  check(`${T}: в блоке две кнопки по порядку — «Поддержка», «Идеи для ГИММИ»`, s.info.map(x => x.key + ':' + x.text).join('|') === 'support:Поддержка|ideas:Идеи для ГИММИ', s.info);
  check(`${T}: кнопки в одну строку, одинаковой ширины, не меньше 44 px, текст целиком без переноса`, s.info.length === 2 && s.info[0].top === s.info[1].top && Math.abs(s.info[0].w - s.info[1].w) <= 1 && s.info.every(x => x.h >= 44 && !x.cut && x.lines === 1) && s.info[1].right <= s.width, s.info);
  check(`${T}: подпись над кнопками`, /мы на связи/.test(s.note), s.note);
  check(`${T}: «Выйти» последняя кнопка профиля`, await page.evaluate(() => {const foot = document.querySelector('#profileContent > .profile-help-v154'), b = foot?.querySelector('[data-profile-exit]'); return !!b && b === foot.lastElementChild && b.getBoundingClientRect().height >= 44 && b.innerText.trim() === 'Выйти'; }));
  check(`${T}: в верхней сетке их больше нет, остальные разделы на месте`, s.inShortcuts === 0 && s.supports === 1 && s.ideas === 1 && ['Кабинет продавца', 'Настройки'].every(t => s.shortcuts.some(x => x.includes(t))), s);
  check(`${T}: без горизонтальной прокрутки`, s.scroll <= s.width + 1, s);
  /* 154.2: «Мои покупки» без повтора; разделы — компактные строки по ширине текста */
  const grid = mode => page.evaluate(m => {
    const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const panel = document.getElementById('profileContent');
    // 164.3.60 (п. 013): от 1280 px «плитка» «Мои покупки» — пункт бокового меню #workNav
    const demand = [...panel.querySelectorAll('.actions153 [data-work="demand"], .profile-shortcuts [data-demand-open-v151]'), ...document.querySelectorAll('#workNav > [data-work="demand"]')].filter(vis).map(b => b.matches('[data-work]') ? 'tile' : 'grid');
    const btns = [...panel.querySelectorAll(':scope > .profile-shortcuts > button')].filter(vis).map(b => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim(), top: Math.round(r.top), h: Math.round(r.height), cut: b.scrollWidth > b.clientWidth + 1 }; });
    const rows = {}; for (const b of btns) (rows[b.top] = rows[b.top] || []).push(b.t);
    return { mode: m, demand, rows: Object.values(rows), btns };
  }, mode);
  const g1 = await grid('buyer');
  const narrow = viewport.width < 600;
  check(`${T}: «Покупатель» — «Мои покупки» один раз (плитка вверху), в сетке разделов повтора нет`, g1.demand.join() === 'tile', g1);
  check(`${T}: разделы компактно — ${narrow ? 'два ряда, без кнопки-одиночки' : 'одна строка'}, кнопки не меньше 44 px, текст целиком`, g1.btns.length === 4 && g1.btns.every(b => b.h >= 44 && !b.cut) && (narrow ? g1.rows.length === 2 && g1.rows.every(r => r.length >= 2) : g1.rows.length === 1) && !/Мои действия/.test(g1.rows.join()), g1);
  if (SHOTS) await page.locator('#profileContent > .profile-shortcuts').screenshot({ path: path.join(SHOTS, `profile-${kind}-${tag}-grid.png`) });
  // ГИММИ 156 (AUD-023): вместо паузы 600 мс ждём перерисовку (медленный WebKit в CI не всегда успевал).
  const settle = async (mode, want) => { let g; for (let i = 0; i < 25; i++) { g = await grid(mode); if (g.demand.join() === want) break; await S.settle(page, 1500, 100); } return g; };
  await page.locator(':is(#profileContent, #workNav) .switch154 [data-work="seller"]:visible').click();
  const g2 = await settle('seller', 'grid');
  check(`${T}: «Продавец» — плитки «Мои покупки» нет, кнопка в сетке разделов видна (раздел не теряется)`, g2.demand.join() === 'grid', g2);
  await page.locator(':is(#profileContent, #workNav) .switch154 [data-work="buyer"]:visible').click();
  let g3 = await settle('buyer', 'tile');
  if (g3.demand.join() !== 'tile') {
    // Эмуляция WebKit в CI изредка теряет первое нажатие на переключатель (в Chromium и Firefox — нет).
    // Пишем состояние для разбора и нажимаем ещё раз; итог проверяется строго.
    const why = await page.evaluate(() => ({ pressed: [...document.querySelectorAll('.switch154 [data-work="buyer"]')].find(b => b.getClientRects().length)?.getAttribute('aria-pressed'), mode: Object.keys(localStorage).filter(k => k.endsWith('/mode')).map(k => localStorage.getItem(k)) }));
    console.log(`warn  ${T}: первое нажатие «Покупатель» не сработало — ${JSON.stringify(why)}; повторное нажатие`);
    await page.locator(':is(#profileContent, #workNav) .switch154 [data-work="buyer"]:visible').click();
    g3 = await settle('buyer', 'tile');
  }
  check(`${T}: снова «Покупатель» — опять ровно одна кнопка «Мои покупки»`, g3.demand.join() === 'tile', g3.demand);
  if (SHOTS) {
    await page.locator('#profileContent > .profile-help-v154').scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollBy(0, 160)); await S.settle(page, 1500, 100);
    await page.screenshot({ path: path.join(SHOTS, `profile-${kind}-${tag}.png`) });
  }

  /* Перерисовка профиля и позднее добавленные блоки: порядок восстанавливается, дублей нет, зацикливания нет */
  await page.evaluate(() => renderProfile()); await S.settle(page, 500);
  await page.evaluate(() => { const d = document.createElement('div'); d.className = 'late-block-test'; document.getElementById('profileContent').append(d); }); await S.settle(page, 600);
  s = await state(page);
  const settled = await page.evaluate(() => new Promise(done => { let n = 0; const o = new MutationObserver(r => { n += r.length; }); o.observe(document.getElementById('profileContent'), { childList: true }); setTimeout(() => { o.disconnect(); done(n); }, 700); }));
  check(`${T}: после перерисовки и позднего блока — снова внизу, без дублей, порядок устойчив`, s.last === 'profile-help-v154' && s.beforeLast === 'population-v57' && s.visualLast && s.feet === 1 && s.supports === 1 && s.ideas === 1 && s.exit === 1 && settled === 0, { kids: s.kids, settled });

  /* Подсказка установки приложения (pwa.js, на iPhone — через 30 с) не должна закрывать нижние кнопки */
  await page.evaluate(() => { const a = document.createElement('aside'); a.className = 'pwa-install'; a.setAttribute('aria-label', 'Установка приложения'); a.innerHTML = '<strong>ГИММИ на главном экране</strong><button type="button" class="pwa-accept">Как установить</button><button type="button" class="pwa-close" aria-label="Закрыть подсказку">×</button>'; document.body.append(a); });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await S.settle(page, 500);
  const free = await page.evaluate(() => [...document.querySelectorAll('#profileContent > .profile-help-v154 button')].map(b => { const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { key: b.dataset.helpV154, free: h === b || b.contains(h), hit: h?.className || h?.tagName }; }));
  check(`${T}: с подсказкой «Установить приложение» кнопки внизу можно прокрутить выше неё и нажать`, free.length === 3 && free.every(x => x.free), free);
  await page.locator('#profileContent [data-help-v154="ideas"]').click({ timeout: 5000 }).then(() => page.evaluate(() => closeModal())).catch(() => check(`${T}: нажатие «Идеи для ГИММИ» при подсказке`, false));
  await S.settle(page, 1500, 100);
  await page.evaluate(() => document.querySelector('body > .pwa-install')?.remove());

  /* Кнопки работают как раньше */
  await page.locator('#profileContent [data-help-v154="support"]').click(); await S.settle(page, 900);
  const sup = await page.evaluate(() => document.getElementById('overlay').classList.contains('show') ? document.getElementById('modal').innerText.slice(0, 300) : '');
  check(`${T}: «Поддержка» открывает поддержку`, /Поддержк|обращени/i.test(sup), sup);
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);
  await page.locator('#profileContent [data-help-v154="ideas"]').click(); await S.settle(page, 900);
  const ide = await page.evaluate(() => document.getElementById('overlay').classList.contains('show') ? document.getElementById('modal').innerText.slice(0, 300) : '');
  check(`${T}: «Идеи для ГИММИ» открывает раздел идей`, /Идеи для ГИММИ/.test(ide), ide);
  await page.locator('.overlay.show .back-arrow-v50').first().click(); await S.settle(page, 900);
  const focusBack = await page.evaluate(() => ({ open: document.getElementById('overlay').classList.contains('show'), key: document.activeElement?.dataset?.helpV154 || document.activeElement?.tagName }));
  check(`${T}: «назад» закрывает раздел идей, фокус снова на кнопке «Идеи для ГИММИ» внизу профиля`, !focusBack.open && focusBack.key === 'ideas', focusBack);
  await page.locator('#profileContent [data-profile-exit]').click(); await S.settle(page, 900);
  check(`${T}: выход открывает выбор устройства`, /Только здесь/.test(await page.locator('#modal').innerText()) && /На всех устройствах/.test(await page.locator('#modal').innerText()));
  check(`${T}: нет ошибок на странице`, !st.pageErrors.length, st.pageErrors);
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
    const sizes = kind === 'chromium' ? [['390', { width: 390, height: 844 }], ['360', { width: 360, height: 760 }], ['1280', { width: 1280, height: 900 }]] : [['390', { width: 390, height: 844 }]];
    for (const [tag, viewport] of sizes) {
      try { await scenario(browser, kind, tag, viewport); } catch (e) { check(`${kind} ${tag}: сценарий без исключений`, false, e.stack || e.message); }
    }
    await browser.close();
  }
  server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
