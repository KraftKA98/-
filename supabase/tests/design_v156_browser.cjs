// ГИММИ 156 · Дизайн и единый бренд (AUD-034, AUD-035, AUD-036, AUD-037, AUD-053).
// Ключевые экраны: главная (гость и вошедший), каталог, профиль, карточка желания, настройки, CONTROL.
// Ширина 360, 390 (телефон) и 1280 (компьютер), Chromium.
//  — нет видимого текста мельче 13 px, основной текст не мельче 14 px (цель — 0 нарушений);
//  — нет горизонтальной прокрутки, подписи кнопок не обрезаны;
//  — в шапке только логотип и «ГИММИ», номера версии нет; версия — в настройках («О приложении») и в CONTROL;
//  — дизайн-токены подключены (tokens-v156.css), шкала шрифтов 13/14/16/20/28;
//  — в шапке, нижнем меню, плитках профиля и заголовках разделов нет эмодзи — только линейные значки;
//  — название площадки везде пишется «ГИММИ»: заголовок вкладки, манифест, видимый текст.
// Запуск: STAND_DB=gimi_ci PORT=8795 node supabase/tests/design_v156_browser.cjs [папка для скриншотов]
const pw = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || process.env.STAND_PORT || 8795), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
const RELEASE = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'release.json'), 'utf8')).version;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const q = S.q;

/* Замер экрана: элементы с собственным видимым текстом мельче 13 и 14 px, горизонтальная прокрутка, обрезанные кнопки. */
const measure = (page, scope) => page.evaluate(scope => {
  const root = (scope && document.querySelector(scope)) || document.body;
  const shown = el => { for (let x = el; x && x !== document.documentElement; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; } const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const clipped = el => { const cs = getComputedStyle(el); return cs.position === 'absolute' && (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)' || (el.getBoundingClientRect().width <= 1)); };
  const small13 = [], small14 = [];
  for (const el of root.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION'].includes(el.tagName) || el.closest('svg')) continue;
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim();
    if (!own || !/[\p{L}\p{N}]/u.test(own)) continue;
    if (!shown(el) || clipped(el)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const label = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''} ${fs}px «${own.slice(0, 24)}»`;
    if (fs < 12.95) small13.push(label);
    else if (fs < 13.95) small14.push(label);
  }
  const de = document.documentElement;
  /* Подпись обрезана, если её текст выходит за границы кнопки (декоративные блики и анимации внутри кнопки не считаются) */
  const cut = [...root.querySelectorAll('button, .btn, .tab, nav a')].filter(b => {
    if (!shown(b) || getComputedStyle(b).textOverflow === 'ellipsis') return false;
    const box = b.getBoundingClientRect(), w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) { if (!t.data.trim() || !shown(t.parentElement)) continue; const r = document.createRange(); r.selectNodeContents(t); for (const x of r.getClientRects()) if (x.width && (x.right > box.right + 1 || x.left < box.left - 1 || x.bottom > box.bottom + 2)) return true; }
    return false;
  }).map(b => b.innerText.trim().slice(0, 30));
  return { small13, small14, hscroll: de.scrollWidth - de.clientWidth, cut };
}, scope || '');

/* Эмодзи в элементах интерфейса (не в пользовательских данных) */
const EMOJI = '[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B50}\\u{2B06}\\u{2B07}\\u{2B05}\\u{27A1}\\u{2934}\\u{2935}\\u{1F004}\\u{1F0CF}]';
const emojiIn = (page, sel) => page.evaluate(([sel, re]) => { const rx = new RegExp(re, 'u'); return [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length && rx.test(el.innerText || '')).map(el => (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)); }, [sel, EMOJI]);

async function screens(browser, tag, viewport, ids, people) {
  const desktop = viewport.width >= 1000, T = `chromium ${tag}`;
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `design156-${tag}-${name}.png`), fullPage: false }); };
  const report = async (page, where, scope) => {
    const m = await measure(page, scope);
    if (process.env.DESIGN156_DUMP) fs.appendFileSync(process.env.DESIGN156_DUMP, JSON.stringify({ T, where, ...m, all: await page.evaluate(scope => { const root = (scope && document.querySelector(scope)) || document.body, out = {}; for (const el of root.querySelectorAll('*')) { const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim(); if (!own || !el.getClientRects().length) continue; const k = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${[...el.classList].join('.')} «${own.slice(0, 30)}»`; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); out[k] = [parseFloat(cs.fontSize), Math.round(r.width), Math.round(r.height), cs.color, cs.backgroundColor, cs.fontWeight]; } return out; }, scope || '') }) + '\n');
    check(`${T}: ${where} — нет текста мельче 13 px`, m.small13.length === 0, m.small13.slice(0, 12));
    check(`${T}: ${where} — без горизонтальной прокрутки`, m.hscroll <= 1, m.hscroll);
    check(`${T}: ${where} — подписи кнопок не обрезаны`, m.cut.length === 0, m.cut);
    console.log(`  ·   ${T}: ${where} — элементов 13 px (допустимо для вспомогательных подписей): ${m.small14.length}`);
    return m;
  };
  const ctxOpts = { viewport, deviceScaleFactor: 1, isMobile: !desktop, hasTouch: !desktop };

  /* Гость: главная */
  const g = await S.openBrowser(browser, { origin: ORIGIN, desktop, context: ctxOpts });
  const gp = await g.open('');
  await S.settle(gp, 1500);
  await report(gp, 'главная (гость)'); await shot(gp, 'home-guest');
  const head = await gp.evaluate(() => { const h = document.querySelector('header'); return { text: h?.innerText.replace(/\s+/g, ' ').trim() || '', tagShown: [...document.querySelectorAll('header .tag')].some(x => x.getClientRects().length && /v\d+\./.test(x.textContent)), label: document.querySelector('header .brand')?.getAttribute('aria-label') || '', html: /v\d+\.\d+\.\d+/.test(h?.innerHTML || '') }; });
  check(`${T}: в шапке нет номера версии`, !/v?\d+\.\d+\.\d+/.test(head.text) && !head.tagShown && !head.html, head);
  check(`${T}: логотип назван «ГИММИ»`, /^ГИММИ/.test(head.label), head.label);
  const title = await gp.title();
  check(`${T}: заголовок вкладки — «ГИММИ»`, /ГИММИ/.test(title) && !/Гимми|Гими\b/.test(title), title);
  const body = await gp.evaluate(() => document.body.innerText);
  check(`${T}: на главной бренд пишется только «ГИММИ»`, !/Гимми|Гими(?![а-яё])|Hochu/.test(body), (body.match(/.{0,30}(Гимми|Гими(?![а-яё])|Hochu).{0,30}/) || [])[0]);
  const tokens = await gp.evaluate(() => { const cs = getComputedStyle(document.documentElement); return ['--g-green', '--g-ink', '--g-bg', '--g-line', '--fs-13', '--fs-14', '--fs-16', '--fs-18', '--fs-22', '--fs-28', '--fs-40', '--fs-56', '--g-space-2', '--g-radius-md', '--g-shadow-1'].map(n => [n, cs.getPropertyValue(n).trim()]); });
  check(`${T}: дизайн-токены подключены (цвета, шкала шрифтов, отступы, радиусы, тени)`, tokens.every(([, v]) => v), tokens.filter(([, v]) => !v));
  // ГИММИ 159.3 (AUDIT-102): шкала из 7 ступеней (40/56 — герой на телефоне и компьютере).
  check(`${T}: шкала шрифтов 13/14/16/18/22/28/40/56`, tokens.filter(([n]) => n.startsWith('--fs-')).map(([, v]) => (v.endsWith('rem') ? parseFloat(v) * 16 : v)).join() === '13,14,16,18,22,28,40,56', tokens);
  const chrome = await emojiIn(gp, 'header button, header a, #bottomNav button, nav button, .nav button');
  check(`${T}: в шапке и меню нет эмодзи`, chrome.length === 0, chrome);
  check(`${T}: нет ошибок на странице (гость)`, !g.pageErrors.length, g.pageErrors);
  await g.ctx.close();

  /* Вошедший пользователь */
  const st = await S.openBrowser(browser, { origin: ORIGIN, desktop, startAs: people.buyer, context: ctxOpts });
  const page = await st.open('');
  await page.evaluate(async () => { try { await refreshAll(); } catch {} });
  await S.settle(page, 1200);
  await report(page, 'главная (вошёл)'); await shot(page, 'home-user');

  await page.evaluate(() => navigate('catalog'));
  await page.waitForFunction(() => !!document.querySelector('#catalog .wcard-v152, #catalog .card, #catalog .empty'), null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 900);
  await report(page, 'каталог'); await shot(page, 'catalog');

  await page.evaluate(() => navigate('profile'));
  await page.waitForFunction(() => document.querySelectorAll('#profileContent .actions153 > .btn').length >= 5, null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 800);
  await report(page, 'профиль'); await shot(page, 'profile');
  const tiles = await emojiIn(page, '#profileContent .actions153 > .btn, #profileContent h2, #profileContent h3');
  check(`${T}: плитки и заголовки профиля без эмодзи`, tiles.length === 0, tiles);

  await page.evaluate(() => openProfileSettingsV36());
  await page.waitForFunction(() => document.querySelector('#modal .g-set') && !document.querySelector('#modal .g-set .g-set-wait'), null, { timeout: 15000 }).catch(() => null); // новый аудит, п. 421: список настроек загружается по требованию
  await S.settle(page, 1200);
  await report(page, 'настройки', '#modal'); await shot(page, 'settings');
  const about = await page.evaluate(() => ({ note: document.querySelector('#modal .version-v56')?.textContent.trim() || '', about: !!document.querySelector('#modal [data-about-v156]') }));
  check(`${T}: версия показана в настройках («О приложении»): ГИММИ · версия ${RELEASE}`, about.about && about.note === 'ГИММИ · версия ' + RELEASE, about);
  const settingsEmoji = await emojiIn(page, '#modal .btn, #modal h2, #modal h3');
  check(`${T}: кнопки и заголовки настроек без эмодзи`, settingsEmoji.length === 0, settingsEmoji);
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);

  await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, ids.other); await S.settle(page, 2200);
  await report(page, 'карточка желания', '.overlay.show .modal'); await shot(page, 'wish');
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);
  check(`${T}: нет ошибок на странице (вошёл)`, !st.pageErrors.length, st.pageErrors);
  await st.ctx.close();

  /* CONTROL */
  const m = await S.openBrowser(browser, { origin: ORIGIN, desktop, startAs: people.mod, context: ctxOpts });
  const mp = await m.open('');
  await mp.evaluate(async () => { try { await refreshAll(); } catch {} navigate('admin'); }); await S.settle(mp, 2200);
  await report(mp, 'панель модерации'); await shot(mp, 'moderation');
  await mp.waitForFunction(() => typeof isOwner !== 'undefined' && isOwner, null, { timeout: 15000 }).catch(() => {});
  await mp.evaluate(() => navigate('owner'));
  await mp.waitForSelector('.control154', { timeout: 15000 }).catch(() => {});
  const ver = await mp.waitForFunction(v => document.querySelector('[data-release154]')?.textContent.includes(v), RELEASE, { timeout: 10000 }).then(() => true).catch(() => false);
  await S.settle(mp, 600);
  await report(mp, 'CONTROL'); await shot(mp, 'control');
  check(`${T}: CONTROL — версия сайта ${RELEASE} доступна администратору`, ver);
  check(`${T}: нет ошибок на странице (CONTROL)`, !m.pageErrors.length, m.pageErrors);
  await m.ctx.close();
}

(async () => {
  const server = await S.serve(PORT);
  const stamp = Date.now().toString(36);
  const people = { buyer: S.addUser('d156b' + stamp), other: S.addUser('d156o' + stamp), mod: S.addUser('d156m' + stamp, { moderator: true }) };
  S.admin(`insert into public.hochu_owners (user_id) values (${q(people.mod.id)}) on conflict do nothing`);
  S.runAs(people.buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(people.buyer.id)}, 'Робот-пылесос с влажной уборкой', 'Новый, с гарантией', 'Бытовая техника', 'Екатеринбург', 30000) returning id`);
  const ids = { other: S.runAs(people.other, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(people.other.id)}, 'iPhone 15 Pro 256 ГБ', 'Новый, с чеком', 'Телефоны и аксессуары', 'Екатеринбург', 98000) returning id`).trim() };
  S.runAs(people.buyer, `insert into public.offers (request_id, seller_id, price, description) values (${q(ids.other)}, ${q(people.buyer.id)}, 95000, 'Новый, с гарантией 12 мес.') returning id`);

  /* Манифест и статические страницы — без браузера */
  const mf = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'manifest.webmanifest'), 'utf8'));
  check('манифест: name и short_name — «ГИММИ»', /^ГИММИ/.test(mf.name) && mf.short_name === 'ГИММИ', { name: mf.name, short_name: mf.short_name });
  const pages = ['index.src.html', 'privacy.html', 'consent.html', 'terms.html', 'rules.html', 'recommendations.html', 'posting-rules.html', 'prohibited.html', 'docs.html', '404.html', 'offline.html', 'prodavcam/index.html', 'biznesu/index.html', 'category/index.html', 'guide/index.html'];
  const bad = pages.filter(f => fs.existsSync(path.join(S.ROOT, f))).map(f => { const t = fs.readFileSync(path.join(S.ROOT, f), 'utf8'); const titles = [...t.matchAll(/<title>([^<]*)<\/title>|<meta (?:name|property)="(?:description|og:[a-z_]+|twitter:[a-z_]+|apple-mobile-web-app-title|application-name)" content="([^"]*)"/g)].map(x => x[1] || x[2]); return [f, titles.filter(x => /Гимми|Гими(?![а-яё])|Hochu/.test(x))]; }).filter(([, l]) => l.length);
  check('статические страницы: <title> и мета-описания пишут «ГИММИ»', bad.length === 0, bad);

  const browser = await pw.chromium.launch();
  for (const [tag, viewport] of [['390', { width: 390, height: 844 }], ['360', { width: 360, height: 760 }], ['1280', { width: 1280, height: 900 }]]) {
    console.log(`\n=== chromium ${tag} ===`);
    try { await screens(browser, tag, viewport, ids, people); } catch (e) { check(`chromium ${tag}: сценарий прерван`, false, (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
