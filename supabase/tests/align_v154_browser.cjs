// ГИММИ 154.3 · Выравнивание по сайту: плитки профиля, вкладки «Мои дела», быстрые цены в предложении,
// кнопки настроек, «Обновить» в шапке разделов, полоса разделов, названия в каталоге, версия в настройках.
// Chromium — телефон 390 и 360, компьютер 1280; WebKit (Safari) и Firefox — телефон 390 (в CI обязательны, REQUIRE_ALL_BROWSERS=1).
// Запуск: STAND_DB=gimi_ci node supabase/tests/align_v154_browser.cjs [папка для скриншотов]
const pw = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8719), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
const RELEASE = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'release.json'), 'utf8')).version;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const q = S.q;

/* Сведения о кнопках: размеры, обрезка, число строк текста (без значка) */
const boxes = (page, sel) => page.evaluate(sel => {
  const vis = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const lines = el => { const tops = new Set(); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.data.trim() || n.parentElement.closest('.action-icon')) continue; const r = document.createRange(); r.selectNodeContents(n); for (const x of r.getClientRects()) if (x.width > 0) tops.add(Math.round(x.top + x.height / 2)); } return new Set([...tops].map(t => Math.round(t / 6))).size; };
  return [...document.querySelectorAll(sel)].filter(vis).map(b => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim().replace(/\s+/g, ' '), top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), cut: b.scrollWidth > b.clientWidth + 1, lines: lines(b) }; });
}, sel);
const rowsOf = list => { const m = new Map(); for (const b of list) { const k = [...m.keys()].find(t => Math.abs(t - b.top) <= 2) ?? b.top; if (!m.has(k)) m.set(k, []); m.get(k).push(b); } return [...m.values()]; };

async function scenario(browser, kind, tag, viewport, ids) {
  const mobile = kind !== 'firefox' && viewport.width < 600, narrow = viewport.width < 600;
  const who = S.addUser(`align154${kind}${tag}`);
  S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, 'Робот-пылесос с влажной уборкой', 'Новый, с гарантией', 'Бытовая техника', 'Екатеринбург', 30000) returning id`);
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: { viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, ...(kind !== 'chromium' ? { permissions: [] } : {}) } });
  const page = await st.open(''), T = `${kind} ${tag}`;
  const noScroll = async where => { const s = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); check(`${T}: ${where} — без горизонтальной прокрутки`, s[0] <= s[1] + 1, s); };

  /* 1. Профиль: плитки разделов — ровная сетка */
  await page.evaluate(() => navigate('profile'));
  await page.waitForFunction(() => document.querySelectorAll('#profileContent .actions153 > .btn').length >= 5, null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 800);
  // 164.3.60 (п. 013): от 1280 px разделы и переключатель — в боковом меню (как в «Моих делах»), там они идут строками.
  const side = await page.evaluate(() => { const n = document.getElementById('workNav'); return !!n && getComputedStyle(n).display !== 'none'; });
  const navRoot = side ? '#workNav' : '#profileContent', tileSel = side ? '#workNav > .btn' : '#profileContent .actions153 > .btn';
  for (const mode of ['buyer', 'seller']) {
    if (mode === 'seller') { await page.locator(`${navRoot} .switch154 [data-work="seller"]`).click(); await S.settle(page, 600); }
    const tiles = await boxes(page, tileSel);
    const rows = rowsOf(tiles), cols = narrow || side ? 1 : 4; // 164.3.24 (п. 007): на телефоне — списком строк
    const hs = tiles.map(x => x.h), ws = tiles.map(x => x.w);
    check(`${T}: профиль (${mode === 'buyer' ? 'покупатель' : 'продавец'}) — плитки одной высоты и ширины, по ${cols} в ряд (на телефоне и в боковом меню — строками), текст в одну строку и целиком`,
      tiles.length >= 5 && Math.max(...hs) - Math.min(...hs) <= 1 && Math.max(...ws) - Math.min(...ws) <= 1 && Math.min(...hs) >= 44 && rows.every((r, i) => r.length === cols || (i === rows.length - 1 && r.length <= cols)) && tiles.every(x => !x.cut && x.lines === 1),
      { rows: rows.map(r => r.map(x => `${x.t}:${x.w}x${x.h}/${x.lines}${x.cut ? '/cut' : ''}`)) });
    if (SHOTS) await page.locator(side ? '#workNav' : '#profileContent .actions153').first().screenshot({ path: path.join(SHOTS, `align-${kind}-${tag}-tiles-${mode}.png`) });
  }
  await page.locator(`${navRoot} .switch154 [data-work="buyer"]`).click(); await S.settle(page, 500);
  /* Новый аудит, п. 424: отступ до слова задаёт сам значок, поэтому в строке со своим зазором (gap) он не должен удвоиться:
     «Пока нет отзывов», заголовки разделов профиля, кнопки разделов — везде 6–8 px (раньше было 0 или 13–14). */
  const iconGaps = root => page.evaluate(sel => [...document.querySelectorAll(sel + ' .ui-icon,' + sel + ' .action-icon')].filter(i => i.getClientRects().length && !i.parentElement.matches('.ui-icon,.action-icon')).map(i => {
    let c = null;
    for (let n = i.nextSibling; n && !c; n = n.nextSibling) {
      const t = n.nodeType === 3 ? n : n.nodeType === 1 && n.getClientRects().length && !n.matches('.ui-icon,.action-icon') ? document.createTreeWalker(n, NodeFilter.SHOW_TEXT, { acceptNode: x => (x.data.trim() && x.parentElement.getClientRects().length ? 1 : 2) }).nextNode() : null;
      if (t && t.data.trim()) { const r = document.createRange(), k = t.data.search(/\S/); r.setStart(t, k); r.setEnd(t, k + 1); c = r.getBoundingClientRect(); }
    }
    const r = i.getBoundingClientRect();
    return c && Math.abs((c.top + c.bottom) / 2 - (r.top + r.bottom) / 2) < r.height ? { text: i.parentElement.textContent.trim().slice(0, 24), gap: Math.round((c.left - r.right) * 10) / 10 } : null;
  }).filter(Boolean), root);
  const gapsOk = list => list.every(x => x.gap >= 4.5 && x.gap <= 9.5);
  const profileGaps = [...await iconGaps('#profile'), ...(side ? await iconGaps('#workNav') : [])];
  check(`${T}: профиль — от значка до слова 6–8 px, в строках со своим зазором отступ не удвоен`, profileGaps.length >= 3 && gapsOk(profileGaps), profileGaps.filter(x => x.gap < 4.5 || x.gap > 9.5).concat({ всего: profileGaps.length }));
  await noScroll('профиль');

  /* 2. «Мои дела»: вкладки — на телефоне две ровные строки (2 + 3), слова не рвутся */
  await page.evaluate(() => { navigate('activity'); setActivityV34('requests'); }); await S.settle(page, 1200);
  /* DES-003: на широком экране разделы — в боковом меню, вкладок над списком нет (и то и другое сразу было повтором) */
  const nav = await page.evaluate(() => !!document.querySelector('#workNav[data-role=buyer]')?.checkVisibility());
  const tabs = nav ? (await boxes(page, '#workNav > .btn')).map(x => ({ ...x })) : await boxes(page, '#activity .activity-tabs-v34 > .tab');
  const trows = rowsOf(tabs);
  /* 164.3.16 (аудит, п. 079): вкладки пустых разделов скрыты; раскладка по числу видимых — 5 → 2+3, 4 → 2+2, 3 → одна строка */
  const want = { 5: '2,3', 4: '2,2', 3: '3', 2: '2', 1: '1' }[tabs.length];
  await page.waitForFunction(() => document.getElementById('tabCrowd')?.hidden, null, { timeout: 8000 }).catch(() => {});
  const shownTabs = await page.evaluate(() => [...document.querySelectorAll('#activity .activity-tabs-v34 > .tab')].filter(b => !b.hidden).map(b => b.firstChild.textContent.trim()).join('|'));
  check(`${T}: «Мои дела» — у покупателя с одним желанием без предложений и групп скрыты «Предложения» и «Группы»`, shownTabs === 'Желания|Сделки|Избранное', shownTabs);
  check(`${T}: «Мои дела» — ${narrow ? 'ровные строки вкладок по числу видимых' : 'вкладки в одну строку'}, каждая в одну строку и целиком`,
    tabs.length >= 2 && tabs.every(x => x.lines === 1 && !x.cut) && (narrow ? trows.map(r => r.length).join() === want && trows.every(r => Math.max(...r.map(x => x.h)) - Math.min(...r.map(x => x.h)) <= 1) : nav ? tabs.length >= 7 && trows.every(r => r.length === 1) && await page.evaluate(() => !document.querySelector('#activity .activity-tabs-v34').checkVisibility()) : trows.length === 1),
    trows.map(r => r.map(x => `${x.t}:${x.w}x${x.h}/${x.lines}`)));
  if (SHOTS && !nav) await page.locator('#activity .activity-tabs-v34').screenshot({ path: path.join(SHOTS, `align-${kind}-${tag}-activity.png`) });
  await noScroll('«Мои дела»');

  /* 3. Предложить вариант: быстрые цены целиком внутри окна */
  await page.evaluate(id => openOffer(id), ids.other); await S.settle(page, 1500);
  const chips = await boxes(page, '#modal .quick-v91 > button');
  const mr = await page.evaluate(() => { const r = document.querySelector('#modal .quick-v91')?.getBoundingClientRect(); return r ? Math.round(r.right) : -1; });
  check(`${T}: «Предложить вариант» — все три быстрые цены видны целиком, не за краем`, chips.length === 3 && chips.every(x => x.right <= mr + 1 && x.right <= viewport.width && !x.cut), { chips, mr });
  if (SHOTS) await page.locator('#modal .quick-v91').screenshot({ path: path.join(SHOTS, `align-${kind}-${tag}-quick.png`) });
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);

  /* 4. Настройки (новый аудит, п. 421): один список — строки одной ширины и с одного края, название слева; версия — текущая */
  await page.evaluate(() => openProfileSettingsV36()); await page.mouse.move(1, viewport.height - 1);
  await page.waitForFunction(() => document.querySelector('#modal .g-set') && !document.querySelector('#modal .g-set .g-set-wait'), null, { timeout: 15000 }).catch(() => null); await S.settle(page, 1200);
  const set = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#modal .g-set .g-set-row')].map(b => { const r = b.getBoundingClientRect(), name = b.querySelector('.g-set-name').getBoundingClientRect(); return { t: b.innerText.trim().slice(0, 40), l: Math.round(r.left), w: Math.round(r.width), pad: Math.round(name.left - r.left) }; });
    // строки внутри группы идут вплотную (их делит линия), поэтому промежутки одинаковые
    const gaps = [...document.querySelectorAll('#modal .g-set-list')].flatMap(g => { const seq = [...g.querySelectorAll('.g-set-row')]; return seq.slice(1).map((b, i) => +(b.getBoundingClientRect().top - seq[i].getBoundingClientRect().bottom).toFixed(1)); });
    return { rows, gaps, note: document.querySelector('#modal .version-v56')?.textContent || '' };
  });
  check(`${T}: настройки — все строки списка одной ширины и с одного края, названия с одним отступом слева`,
    set.rows.length >= 15 && set.rows.every(x => Math.abs(x.l - set.rows[0].l) <= 1 && Math.abs(x.w - set.rows[0].w) <= 1 && x.pad === set.rows[0].pad), set);
  check(`${T}: настройки — между строками одинаковые промежутки`, set.gaps.length >= 10 && Math.max(...set.gaps) - Math.min(...set.gaps) <= 1.5, set.gaps);
  check(`${T}: настройки — показана текущая версия сайта (${RELEASE})`, set.note === 'ГИММИ · версия ' + RELEASE, set.note);
  if (SHOTS) await page.locator('#modal').screenshot({ path: path.join(SHOTS, `align-${kind}-${tag}-settings.png`) });
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);

  /* 5. «Обновить» — значок и текст в одну строку; строка вкладки одной высоты. Отдельной страницы «Совместные покупки»
     больше нет (новый аудит, п. 416): кнопку смотрим в «Избранных продавцах», строку — во вкладке каталога. */
  await page.evaluate(() => navigate('saved-sellers')); await S.settle(page, 1500);
  const ref = await page.evaluate(() => {
    const b = [...document.querySelectorAll('#saved-sellers .row.between > .btn')].find(x => /Обновить/.test(x.textContent) && x.getClientRects().length);
    if (!b) return null;
    const i = b.querySelector('.action-icon')?.getBoundingClientRect(), r = b.getBoundingClientRect();
    const n = [...b.childNodes].find(x => x.nodeType === 3 && x.data.trim()), rg = document.createRange(); rg.selectNodeContents(n); const t = rg.getBoundingClientRect();
    return { h: Math.round(r.height), iconMid: i ? Math.round(i.top + i.height / 2) : null, textMid: Math.round(t.top + t.height / 2), iconRight: i ? Math.round(i.right) : null, textLeft: Math.round(t.left), icons: [...b.querySelectorAll('svg')].filter(x => x.getClientRects().length).length, label: b.textContent.trim() };
  });
  check(`${T}: «Избранные продавцы» — у «Обновить» значок слева от текста на одной линии, кнопка не выше 48 px`, !!ref && ref.iconMid !== null && Math.abs(ref.iconMid - ref.textMid) <= 3 && ref.iconRight <= ref.textLeft && ref.h <= 48, ref);
  // Новый аудит, п. 424: у «Обновить» одна стрелка (раньше рядом стояли значок кнопки и значок вместо символа «↻»),
  // а значок в заголовке окна не касается слова: отступ задаёт сам значок, около 0,4 размера текста.
  check(`${T}: у «Обновить» один значок, символа «↻» в подписи нет`, !!ref && ref.icons === 1 && ref.label === 'Обновить' && ref.textLeft - ref.iconRight >= 5 && ref.textLeft - ref.iconRight <= 9, ref);
  await page.evaluate(() => openNotificationsV36());
  await page.waitForSelector('#overlay.show .modalhead h2 > .ui-icon', { timeout: 10000 }).catch(() => {});
  const head = await page.evaluate(() => {
    const h = document.querySelector('#modal .modalhead h2'), i = h?.querySelector(':scope > .ui-icon'), n = i && [...h.childNodes].find(x => x.nodeType === 3 && x.data.trim());
    if (!n) return null;
    const rg = document.createRange(); rg.setStart(n, n.data.search(/\S/)); rg.setEnd(n, n.data.search(/\S/) + 1);
    return { text: h.textContent.trim(), gap: Math.round((rg.getBoundingClientRect().left - i.getBoundingClientRect().right) * 10) / 10, size: parseFloat(getComputedStyle(h).fontSize) };
  });
  check(`${T}: заголовок окна «Уведомления» — между значком и словом около 0,4 размера текста`, !!head && head.gap >= 5 && head.gap <= head.size * 0.4 + 1.5, head);
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);
  await page.evaluate(() => navigate('crowd')); await S.settle(page, 1500);
  const strip = await page.evaluate(() => [...document.querySelectorAll('#catalog .cstate-v164 .chip-v76')].filter(x => x.getClientRects().length).map(x => { const k = x.getBoundingClientRect(); return { t: x.innerText.trim(), top: Math.round(k.top), h: Math.round(k.height) }; }));
  const barRows = rowsOf(strip);
  check(`${T}: совместные покупки: «Набирают · Завершённые · Мои · Вместе дешевле» и колокольчик — в одном ряду одной высоты`, strip.length === 5 && barRows.length === 1 && barRows.every(r => Math.max(...r.map(x => x.h)) - Math.min(...r.map(x => x.h)) <= 1), strip);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `align-${kind}-${tag}-crowd.png`) });

  /* 6. Каталог: названия желаний без автоматических дефисов посреди слова */
  await page.evaluate(() => { navigate('catalog'); setCatalogKindV60('wishes'); });
  await page.waitForFunction(() => !!document.querySelector('.wcard-v152 h3'), null, { timeout: 15000 }).catch(() => {});
  const hy = await page.evaluate(() => [...document.querySelectorAll('.wcard-v152 h3')].map(h => { const cs = getComputedStyle(h); return cs.hyphens || cs.webkitHyphens; }));
  check(`${T}: каталог — названия желаний переносятся по словам, без дефисов`, hy.length > 0 && hy.every(x => x === 'manual'), hy);
  const catalogGaps = await iconGaps('#catalog');
  check(`${T}: каталог — от значка до слова 6–8 px (чип «Только корпоративные», метки на карточках)`, gapsOk(catalogGaps), catalogGaps.filter(x => x.gap < 4.5 || x.gap > 9.5).concat({ всего: catalogGaps.length }));
  await noScroll('каталог');
  check(`${T}: нет ошибок на странице`, !st.pageErrors.length, st.pageErrors);
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT);
  const other = S.addUser('align154other');
  const ids = { other: S.runAs(other, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(other.id)}, 'iPhone 15 Pro 256 ГБ', 'Новый, с чеком', 'Телефоны и аксессуары', 'Екатеринбург', 98000) returning id`).trim() };
  for (const [kind, type] of [['chromium', pw.chromium], ['webkit', pw.webkit], ['firefox', pw.firefox]]) {
    let browser;
    try { browser = await type.launch(); } catch (e) {
      if (process.env.REQUIRE_ALL_BROWSERS === '1' || kind === 'chromium') check(`${kind}: запуск браузера`, false, e.message.split('\n')[0]);
      else console.log(`skip  ${kind}: не установлен в этой среде`);
      continue;
    }
    const sizes = kind === 'chromium' ? [['390', { width: 390, height: 844 }], ['360', { width: 360, height: 760 }], ['1280', { width: 1280, height: 900 }]] : [['390', { width: 390, height: 844 }]];
    for (const [tag, viewport] of sizes) {
      try { await scenario(browser, kind, tag, viewport, ids); } catch (e) { check(`${kind} ${tag}: сценарий без исключений`, false, e.stack || e.message); }
    }
    await browser.close();
  }
  server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
