// ГИММИ 152 · Каталог: лента желаний (списком и плиткой по две), «Вместе дешевле» (созвездия), карточка с фото справа, шанс сделки с объяснением,
// «Хочу то же», «Скрыть», «Предложить». Всё — на закрытом стенде (stand.cjs) и только на данных стенда.
// Телефон 390 и 360, компьютер 1280, светлая и тёмная тема; без ошибок на странице и без горизонтальной прокрутки.
// Запуск: STAND_DB=gimi_ci node supabase/tests/catalog_v152_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8706), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const SMALL = { viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 };

/* ---------- Данные стенда ---------- */
const aged = who => { admin(`update auth.users set created_at = now() - interval '30 days' where id = ${q(who.id)}`); return who; };
const [b1, b2, s1] = ['buyer1', 'buyer2', 'seller1'].map(n => aged(S.addUser('cat152' + n)));
const wish = (who, title, category, desc, budget, extra = '') => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget, quantity) values (${q(who.id)}, ${q(title)}, ${q(desc)}, ${q(category)}, 'Екатеринбург', ${budget}, 1) returning id`).trim(); };
const LONG = 'Новый, в заводской упаковке, с чеком и гарантией магазина. Цвет любой, кроме розового. Заберу сам в пределах города.';
const w1 = wish(b1, 'iPhone 15 Pro 256 ГБ', 'Телефоны и аксессуары', LONG, 98000);
const w2 = wish(b1, 'Велосипед горный 29 дюймов', 'Спорт и отдых', 'Алюминиевая рама', 45000);
const w3 = wish(b2, 'Пылесос робот с влажной уборкой', 'Бытовая техника', LONG, 30000);
const PHOTO = `${b1.id}/${w1}/${require('crypto').randomUUID()}.jpg`;
admin(`insert into storage.objects (id, bucket_id, name, owner) values (gen_random_uuid(), 'hochu-request-images', ${q(PHOTO)}, ${q(b1.id)}) on conflict do nothing`);
// Только стенд: проверку подлинности фото (CL-018) здесь не проходим — у стенда нет загрузчика; ставим путь без триггеров.
admin(`set session_replication_role = replica; update public.requests set image_paths = array[${q(PHOTO)}] where id = ${q(w1)}; set session_replication_role = origin`);
admin(`update public.requests set created_at = now() - interval '3 days' where id = ${q(w2)}`);
calm();
S.runAs(s1, `insert into public.offers (request_id, seller_id, price, description) values (${q(w2)}, ${q(s1.id)}, 44000, 'Есть в наличии, отдам сегодня') returning id`);
const ids = [w1, w2, w3];
check('стенд: три открытых желания и одно предложение', ids.every(id => /^[0-9a-f-]{36}$/.test(id)), ids);
const server_cards = JSON.parse(S.runAs(null, `select public.gimmi_catalog_v152('cards', ${q(JSON.stringify({ ids }))}::jsonb)`));
check('сервер: шанс посчитан для всех трёх, у велосипеда одно предложение', Object.keys(server_cards).length === 3 && server_cards[w2].offers === 1 && server_cards[w1].offers === 0, server_cards);

/* ---------- Вспомогательное ---------- */
async function open(browser, who, { ctx = PHONE, dark = false } = {}) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: ctx });
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  await st.ctx.addInitScript(() => { try { sessionStorage.removeItem('gimmi-catalog-tab-v152'); } catch {} });
  const page = await st.ctx.newPage(), consoleErrors = [];
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => st.pageErrors.push(String(e.message).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text().slice(0, 300)); });
  st.consoleErrors = consoleErrors;
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof requests !== 'undefined', null, { timeout: 30000 }).catch(() => {});
  await S.settle(page, 1200);
  await page.evaluate(() => navigate('catalog'));
  await page.waitForFunction(() => !!window.catalogFeedV152 && document.querySelectorAll('#catalogRequests > .wcard-v152').length > 0, null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll('#catalogRequests [data-wdyn-v152] .wmid-v152:not(:has(.muted))').length > 0 || !!document.querySelector('#catalogRequests .wchance-v152'), null, { timeout: 15000 }).catch(() => {});
  await S.settle(page, 500);
  return { st, page };
}
/* Плитка: сколько карточек в первом ряду, квадратные ли фото, что видно на карточке и не вылезает ли текст. */
const tilesOf = page => page.evaluate(() => {
  const cards = [...document.querySelectorAll('#catalogRequests > .wish-card')], box = el => el.getBoundingClientRect(), top = Math.round(box(cards[0]).top);
  return { n: cards.length, row: cards.filter(c => Math.abs(box(c).top - top) < 3).length, rows: document.querySelectorAll('#catalogRequests > .wcard-v152').length,
    square: cards.every(c => { const p = [...c.children].find(x => x.matches('.request-cover,.empty-cover-v56')); return p && Math.abs(box(p).width - box(p).height) <= 2; }),
    text: cards.map(c => c.innerText.replace(/\s+/g, ' ')), inside: cards.every(c => box(c).left >= -1 && box(c).right <= innerWidth + 1),
    pressed: [...document.querySelectorAll('#catalogViewV163 button')].map(b => b.dataset.look + ':' + b.getAttribute('aria-pressed') + ':' + (b.offsetWidth >= 44 && b.offsetHeight >= 44)) };
});
const look = async (page, name) => { await page.locator(`#catalogViewV163 [data-look="${name}"]`).click(); await S.settle(page, 900); };
const card = id => `#catalogRequests > .wcard-v152[data-wish-id="${id}"]`;
const headRow = page => page.evaluate(() => { /* 157.11 · CL2-UX-05: выбор порядка перенесён в окно «Фильтры»; в шапке ленты — заголовок и подпись под ним */ const hd = document.getElementById('catalogFeedHeadV152'), t = hd?.querySelector('h2'), sel = document.querySelector('#catalogSortChoicesV2321'), sub = hd?.querySelector('.fttl-v152 > p'); if (!t || !sel) return { ok: false }; const a = t.getBoundingClientRect(), c = sub?.getBoundingClientRect(); return { ok: !hd.querySelector('select') && (!c || c.top >= a.bottom - 1), title: Math.round(a.top), sub: c && Math.round(c.top), subText: sub?.innerText }; });
const fullText = page => page.evaluate(async () => {
  const result = [];
  for (const c of document.querySelectorAll('#catalogRequests > .wcard-v152')) {
    // content-visibility:auto: сначала отрисовать каждую карточку, затем измерить реальный текст.
    c.scrollIntoView({ block: 'center' });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const pill = c.querySelector('.wtop-v152 .pill-v152'), where = c.querySelector('.wloc-v152 .where-v152'), chips = [...c.querySelectorAll('.wtop-v152 .chip')];
    const edge = c.getBoundingClientRect();
    const measure = el => {
      if (!el) return false;
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || box.right > edge.right - 4 || box.left < edge.left + 4 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || /…/.test(el.innerText)) return false;
      // 885: разрешён перенос всей категории между словами, но не внутри слова и не за край метки.
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let visible = false;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) for (const m of n.data.matchAll(/[^\s]+/g)) {
        const range = document.createRange(); range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter(r => r.width > 0);
        if (!rects.length) continue;
        visible = true;
        if (new Set(rects.map(r => Math.round(r.top))).size > 1 || rects.some(r => r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1)) return false;
      }
      // Короткие статусы 885 видимы через CSS ::after; полная подпись скрыта только визуально.
      return visible || (!!el.dataset.shortV54 && getComputedStyle(el, '::after').content === JSON.stringify(el.dataset.shortV54));
    };
    result.push({ chips: chips.map(x => x.textContent), cat: pill?.textContent, city: where?.textContent, full: [pill, where, ...chips].every(measure) });
  }
  return result;
});
// Кнопки действий карточки стоят в одну строку (без отдельного ряда значков).
const oneRow = page => page.evaluate(() => [...document.querySelectorAll('#catalogRequests > .wcard-v152 .wacts-v152')].filter(r => r.offsetParent).map(r => { const tops = [...r.children].filter(c => c.offsetParent).map(c => Math.round(c.getBoundingClientRect().top)); return Math.max(...tops) - Math.min(...tops) <= 2 && r.scrollWidth <= r.clientWidth + 1; }));
const noScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
// Карточки вне экрана браузер не отрисовывает (content-visibility), поэтому сначала показываем нужную.
const text = (page, sel) => page.evaluate(async s => { const el = document.querySelector(s); if (!el) return ''; el.scrollIntoView({ block: 'center' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return (el.innerText || '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s*\n+\s*/g, ' / '); }, sel);
const shot = async (page, name, top = true) => { if (!SHOTS) return; if (top) await page.evaluate(() => { const el = document.getElementById('catalogKindsV60'); scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - 140)); }); await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const small = page => page.evaluate(() => [...document.querySelectorAll('#catalog .catalog-kinds-v60 button, #catalog .cview-v163 button, #catalog .wcard-v152 .wacts-v152 .btn, #catalog .wchance-v152 > summary, #catalog .wfav-v152')]
  .filter(b => b.offsetParent && (b.offsetHeight < 44 || b.offsetWidth < 44)) /* размер по вёрстке: анимация появления карточки ненадолго сжимает её */.map(b => (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30)));
async function clean(tag, st, page) {
  check(`${tag}: нет ошибок на странице и в консоли`, !st.pageErrors.length && !st.consoleErrors.length, [...st.pageErrors, ...st.consoleErrors]);
  check(`${tag}: нет горизонтальной прокрутки`, await noScroll(page));
  const stand = st.errors.filter(e => /gimmi_catalog_v152|gimi_same_counts_v108|gimmi_stars_v151/.test(e));
  check(`${tag}: обращения к каталогу без ошибок`, !stand.length, stand);
}

(async () => {
  const server = await S.serve(PORT);
  const browser = await chromium.launch();
  try {
    /* 1. Гость на телефоне: вкладки, карточки, шанс «почему», фото справа, «Предложить» просит войти */
    {
      const { st, page } = await open(browser, null);
      /* 163: одна панель разделов «Желания · Совместная покупка · Идём вместе»; вид ленты — «Списком / Плиткой по две», «Вместе дешевле» — фильтром в закупке */
      const tabs = await page.$$eval('#catalogKindsV60 button', b => b.filter(x => x.offsetParent).map(x => x.innerText.replace(/\s+/g, ' ').trim() + ':' + x.getAttribute('aria-pressed')));
      check('панель «Желания · Совместная покупка · Идём вместе», открыты желания', tabs.join('|') === 'Желания:true|Совместная покупка:false|Идём вместе:false', tabs);
      /* 164: у каталога нет ни пометки сверху, ни подвала; уведомление — в документах; вход с главной — без строки под панелью */
      check('каталог без пометки и без подвала, на главной сохранена ссылка на документы', await page.evaluate(() => !document.querySelector('#catalog > .rec-note-v157') && !document.querySelector('.cfoot-v163') && !document.querySelector('#catalog .g-rec-entry') && document.getElementById('catalogRequests') === [...document.getElementById('catalog').children].filter(x => x.id !== 'crowdMineV164' || !x.hidden).at(-1) /* «Мои группы» — только во вкладке групп */ && !!document.querySelector('#home .foot-v64 a[href="./docs.html"]') && !document.querySelector('#home .foot-rec-v157')));
      {
        /* 164: прямой вход в каталог (?go=catalog), минуя главную, — строка с той же формулировкой под панелью, в потоке; «×» скрывает её */
        const st2 = await S.openBrowser(browser, { origin: ORIGIN, context: PHONE }), p2 = await st2.ctx.newPage();
        await p2.goto(ORIGIN + '?go=catalog', { waitUntil: 'load' }); await p2.waitForFunction(() => typeof mode !== 'undefined' && mode === 'catalog' && !!document.querySelector('#catalog .g-rec-entry'), null, { timeout: 20000 }).catch(() => {});
        const d = await p2.evaluate(() => { const n = document.querySelector('#catalog .g-rec-entry'), a = n?.querySelector('a'), bar = document.getElementById('catalogKindsV60'); return { mode, text: a?.textContent, href: a?.getAttribute('href'), afterBar: n?.previousElementSibling === bar, fixed: n && getComputedStyle(n).position !== 'static' }; });
        check('прямой вход ?go=catalog: строка о рекомендательных технологиях под панелью разделов', d.mode === 'catalog' && d.text === 'На информационном ресурсе применяются рекомендательные технологии' && d.href === './recommendations.html' && d.afterBar && !d.fixed, d);
        await p2.click('#catalog .g-rec-entry button');
        check('«×» скрывает строку и запоминает выбор', await p2.evaluate(() => !document.querySelector('.g-rec-entry') && localStorage.getItem('gimmi-rec-entry-hidden-v164') === '1'));
        await st2.ctx.close();
      }
      check('нижнее меню сайта на месте', await page.locator('.bottom .nav[data-page="catalog"]').count() > 0 || await page.locator('.nav[data-page="catalog"]').count() > 0);
      const shown = await page.$$eval('#catalogRequests > .wcard-v152', c => c.map(x => x.dataset.wishId));
      check('в ленте три настоящих желания стенда в новой карточке', ids.every(id => shown.includes(id)), shown);
      const t1 = await text(page, card(w1)), t2 = await text(page, card(w2));
      check('карточка: категория, город, бюджет', /Телефоны и аксессуары/.test(t1) && /Екатеринбург/.test(t1) && /до 98 000/.test(t1), t1);
      /* 164.3.14 (аудит, п. 039): гостю — только число предложений; статус, «почему» и место в очереди видит продавец */
      check('гость: без места в очереди, у велосипеда значок «Предложений: 1»', !/твоё будет/.test(t1 + t2) && /Предложений: 1/.test(t2) && !/Предложений/.test(t1), [t1, t2]);
      check('гость: на карточке нет статуса «почему» и меню «⋯»', await page.locator('#catalogRequests .wchance-v152').count() === 0 && await page.locator('#catalogRequests .wmore-v152').count() === 0);
      const lite = await page.evaluate(sel => { const c = document.querySelector(sel), vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }; return { n: [...c.querySelectorAll('button,a,summary')].filter(vis).length, h: Math.round(c.getBoundingClientRect().height) }; }, card(w1));
      check('гость на телефоне: не больше трёх нажимаемых элементов, карточка с названием в одну строку не выше 152 px', lite.n <= 3 && lite.h <= 152, lite);
      const geo = await page.evaluate(sel => { const c = document.querySelector(sel), ph = c.querySelector('.wphoto-v152'), tt = c.querySelector('.wtitle-v152'), img = ph?.querySelector('img'); return { right: ph && tt ? ph.getBoundingClientRect().left > tt.getBoundingClientRect().left + 40 : false, img: !!img && !img.hidden && img.naturalWidth > 0 }; }, card(w1));
      check('фото справа от названия и загружено', geo.right && geo.img, geo);
      const full390 = await fullText(page);
      const hr390 = await headRow(page);
      check('390: «Лента желаний» с подписью ниже, порядок — в «Фильтрах»', hr390.ok, hr390);
      await page.evaluate(() => document.getElementById('catalogFeedHeadV152').scrollIntoView({ block: 'center' })); await shot(page, 'head-390', false);
      check('390: категория и город целиком — без многоточий и переносов внутри', full390.length >= 3 && full390.every(x => x.cat && x.city && x.full) && full390.some(x => x.city === 'Екатеринбург'), full390);
      check('без фото — заглушка «Без фото» справа', await page.locator(`${card(w3)} .wphoto-v152 .empty-cover-v56`).count() === 1);
      const rows1 = await oneRow(page);
      check('действия карточки — одной строкой, без отдельного ряда значков', rows1.length >= 3 && rows1.every(Boolean), rows1);
      check('сердечко «В избранное» — рядом с ценой', await page.locator(`${card(w1)} .price-tools153 .wfav-v152`).count() === 1 && await page.locator(`${card(w1)} .wacts-v152 .card-icon-v45`).count() === 0);
      await page.locator(`${card(w3)} .wfav-v152`).click();
      await S.settle(page, 500);
      check('сердечко сохраняет желание в избранное', await page.evaluate(id => favorites.has(id), w3) && await page.locator(`${card(w3)} .wfav-v152.is-saved`).count() === 1);
      await page.locator(`${card(w3)} .wfav-v152`).click();
      await S.settle(page, 1500, 100);
      const sm1 = await small(page);
      check('кнопки и вкладки не меньше 44 пикселей', !sm1.length, sm1);
      await shot(page, '1-guest-feed-390');
      await page.locator(`${card(w3)} .wacts-v152 .primary-v152`).click();
      await S.settle(page, 600);
      const auth = await page.evaluate(() => !!document.querySelector('#overlay.show, .overlay.show, #authModal:not([hidden])'));
      check('гость нажимает «Предложить» — сайт просит войти', auth);
      await page.evaluate(() => typeof closeModal === 'function' && closeModal());
      /* 164.3.106: вместо «Карты спроса» — вид ленты: списком или плиткой по две квадратных карточки */
      check('карты спроса в каталоге нет', await page.evaluate(() => !document.querySelector('#catalog [data-tab-v152="map"],#catalog [data-map-v76],#catalogMapV76') && !/карт[аы] спроса/i.test(document.getElementById('catalog').innerHTML)));
      await look(page, 'grid');
      const g1 = await tilesOf(page);
      check('плитка: по две карточки в ряд, фото квадратные, строк нет', g1.n === 3 && g1.row === 2 && g1.square && !g1.rows && g1.inside, g1);
      check('плитка: название, цена и город на карточке', g1.text.some(t => /iPhone 15 Pro/.test(t) && /98 000/.test(t) && /Екатеринбург/.test(t)), g1.text);
      check('переключатель вида: выбрана плитка, кнопки не меньше 44 пикселей', JSON.stringify(g1.pressed) === '["list:false:true","grid:true:true"]', g1.pressed);
      check('плитка: нет горизонтальной прокрутки', await noScroll(page));
      await shot(page, '2-guest-grid-390');
      await page.locator(`#catalogRequests > .wish-card[data-wish-id="${w2}"] h3`).click();
      await page.waitForFunction(() => document.querySelector('.overlay.show')?.innerText.includes('Велосипед горный'), null, { timeout: 8000 }).catch(() => {});
      check('плитка: нажатие на карточку открывает желание', await page.evaluate(() => !!document.querySelector('.overlay.show')?.innerText.includes('Велосипед горный')));
      await page.evaluate(() => closeModal());
      await S.settle(page, 600);
      await page.reload({ waitUntil: 'load' });
      await S.settle(page, 1200);
      await page.evaluate(() => navigate('catalog'));
      await page.waitForFunction(() => !!window.catalogFeedV152 && document.querySelector('#catalogRequests')?.dataset.v152View === '1' && document.querySelectorAll('#catalogRequests > .wish-card').length > 0, null, { timeout: 20000 }).catch(() => {});
      await S.settle(page, 600);
      const g2 = await tilesOf(page);
      check('выбранный вид сохранился после перезагрузки страницы', g2.row === 2 && !g2.rows && g2.pressed[1] === 'grid:true:true', g2);
      await look(page, 'list');
      const l1 = await tilesOf(page);
      check('обратно списком: по одной карточке в ряд', l1.rows === 3 && l1.row === 1 && l1.pressed[0] === 'list:true:true', l1);
      /* Созвездия для гостя */
      await page.locator('#catalogKindsV60 [data-section="joint"]').click();
      await page.locator('#catalogJointV163 [data-joint="cheaper"]').click();
      await S.settle(page, 1500, 100);
      check('созвездия: гостю — объяснение и «Войти»', /дешевле/.test(await text(page, '#catalogPaneV152')) && await page.locator('[data-stars-login-v152]').count() === 1);
      await shot(page, '3-guest-stars-390');
      /* «Совместные покупки» — прежний список групп внутри «Совместной покупки» */
      await page.locator('#catalogJointV163 [data-state="open"]').click();
      await S.settle(page, 500);
      check('«Совместная покупка» → «Совместные покупки»: прежний список, поиск групп, кнопка «Группа»', await page.evaluate(() => catalogKindV60 === 'crowd' && !document.getElementById('catalogJointV163').hidden && getComputedStyle(document.getElementById('catalogRequests')).display !== 'none' && document.getElementById('search').placeholder === 'Что ищешь?' && /групп/i.test(document.getElementById('catalogCreateV60').textContent || '')));
      await page.locator('#catalogKindsV60 [data-section="wishes"]').click();
      await S.settle(page, 1500, 100);
      check('возврат к желаниям: лента и переключатель вида', await page.evaluate(() => catalogKindV60 === 'wishes' && !document.getElementById('catalogViewV163').hidden && document.getElementById('catalogJointV163').hidden));
      await clean('гость 390', st, page);
      await st.ctx.close();
    }

    /* 2. Продавец на компьютере: «Ты уже предложил», порядок по шансу, созвездия, «Хочу то же», «Скрыть» */
    {
      const { st, page } = await open(browser, s1, { ctx: DESK });
      // Предложения продавца приходят отдельным запросом; ждём, пока они появятся в данных страницы.
      const loaded = await page.waitForFunction(id => typeof offers !== 'undefined' && offers.some(o => o.request_id === id), w2, { timeout: 15000 }).then(() => true, () => false);
      check('предложения продавца загрузились', loaded, await page.evaluate(() => typeof offers === 'undefined' ? 'нет offers' : offers.length));
      await page.waitForFunction(id => /Ты уже предложил/.test(document.querySelector(`#catalogRequests > .wcard-v152[data-wish-id="${id}"]`)?.textContent || ''), w2, { timeout: 5000 }).catch(() => {});
      const offered = await text(page, card(w2));
      check('предложенное желание: «есть твоё» и «Моё предложение»', /есть твоё/.test(offered) && /Моё предложение/.test(offered) && !/Предложить/.test(offered), offered);
      /* 164.3.14 (п. 039): продавцу — место в очереди, статус и «почему», меню «⋯» */
      const t1s = await text(page, card(w1));
      check('продавец: нет предложений — «Ты будешь первым»', /Ты будешь первым/.test(t1s), t1s);
      const ch1 = await page.locator(`${card(w1)} .wchance-v152 summary b`).textContent();
      check('статус на карточке совпадает с расчётом сервера', ch1 === 'Без откликов' && server_cards[w1].offers===0, [ch1, server_cards[w1].chance]);
      await page.locator(`${card(w1)} .wchance-v152 summary`).click();
      const why = await text(page, `${card(w1)} .why-v152`);
      check('«почему» раскрывает признаки и честную оговорку', /Пока нет предложений/.test(why) && /Есть фото/.test(why) && /не гарантия/.test(why), why);
      await page.locator(`${card(w1)} .wchance-v152 summary`).click();
      await page.locator(`${card(w3)} .wmore-v152 > summary`).click();
      const menu = await text(page, `${card(w3)} .wmenu-v152`);
      check('«⋯» открывает «Поделиться» и «Скрыть из ленты»', /Поделиться/.test(menu) && /Скрыть из ленты/.test(menu), menu);
      for (const width of [1024, 1280, 1363, 1440]) {
        await page.setViewportSize({ width, height: 860 });
        await page.waitForFunction(() => !!document.querySelector('.cside-v159 .mobile-filter-content')?.offsetParent);
        const info = await page.evaluate(() => {
          const pane = document.querySelector('.cside-v159 .mobile-filter-content'), label = document.querySelector('#brandRowV164 summary span');
          const bounds = pane.getBoundingClientRect(), box = label.getBoundingClientRect();
          return { box: [box.left, box.right], pane: [bounds.left, bounds.right], scroll: pane.scrollWidth - pane.clientWidth, textScroll: label.scrollWidth - label.clientWidth };
        });
        check(width + ': подписи фильтров видны, горизонтальной прокрутки нет', info.scroll <= 1 && info.textScroll <= 1 && info.box[0] >= info.pane[0] - 1 && info.box[1] <= info.pane[1] + 1, info);
      }
      await page.setViewportSize({ width: 1280, height: 860 });
      const emptyGroups = await page.evaluate(() => {
        const host = document.createElement('div'); host.innerHTML = groupEmptyV149({});
        const full = { create: !!host.querySelector('[data-action="catalog-create"]'), watch: !!host.querySelector('[data-action="crowd-watch"]'), example: /Это пример, а не открытая группа/.test(host.textContent) };
        host.innerHTML = groupEmptyV149({ query: 'Несуществующая группа' });
        return { ...full, reset: !!host.querySelector('[data-action="crowd-search-clear"]') };
      });
      check('пустые группы: понятный пример, создание, уведомление и сброс фильтров', Object.values(emptyGroups).every(Boolean), emptyGroups);

      await shot(page, '1c-seller-menu-1280', false);
      await page.keyboard.press('Escape');
      check('Esc закрывает меню', await page.locator(`${card(w3)} .wmore-v152[open]`).count() === 0);
      /* новый аудит, п. 407: «По шансу» — в общем ряду порядка; на широком экране выбор из колонки действует сразу */ await page.click('#catalogSideV159 #catalogSortChoicesV2321 [data-sort="chance"]'); await page.waitForFunction(() => catalogFeedV152.state().sort === 'chance', null, { timeout: 5000 }).catch(() => {});
      await S.settle(page, 600);
      const order = await page.$$eval('#catalogRequests > .wcard-v152', c => c.map(x => x.dataset.wishId));
      const want = [...ids].sort((a, b) => server_cards[b].priority - server_cards[a].priority || ids.indexOf(b)-ids.indexOf(a));
      check('порядок «Сначала высокий шанс» совпадает с оценками сервера', JSON.stringify(order.filter(id => ids.includes(id))) === JSON.stringify(want), [order, want]);
      check('заголовок ленты: без процентов, число желаний — в строке фильтров (без повтора)', /3 желания/.test(await text(page, '#catalogFilterSummary')) && !/\d+ желани/.test(await text(page, '#catalogFeedHeadV152')) && /Пока никто не ответил/.test(await text(page, '#catalogFeedHeadV152')), await text(page, '#catalogFeedHeadV152'));
      const cols = await page.evaluate(() => getComputedStyle(document.getElementById('catalogRequests')).gridTemplateColumns.split(' ').length);
      check('на компьютере списком — одно желание в строке (аудит 116, п. 696)', cols === 1, cols);
      await shot(page, '4-seller-feed-1280');
      await look(page, 'grid');
      const g3 = await tilesOf(page);
      check('плитка на компьютере: в ряду больше двух карточек, фото квадратные', g3.row === 3 && g3.square && g3.inside, g3);
      await shot(page, '5-seller-grid-1280');
      await page.locator('#catalogKindsV60 [data-section="joint"]').click();
      await page.locator('#catalogJointV163 [data-joint="cheaper"]').click();
      await page.waitForSelector('#catalogPaneV152 [aria-busy="false"]', { timeout: 10000 }).catch(() => {});
      const stars = await text(page, '#catalogPaneV152');
      check('«Вместе дешевле» для вошедшего: список или честное «Сейчас нет открытых групп» и «Мои группы»', !/озвезд/i.test(stars) && (/Сейчас нет открытых групп/.test(stars) || await page.locator('#catalogPaneV152 .scard-v152').count() > 0) && await page.locator('[data-stars-mine-v152]').count() === 1, stars);
      await shot(page, '6-seller-stars-1280');
      await page.locator('#catalogKindsV60 [data-section="wishes"]').click();
      await page.locator('#catalogKindsV60 [data-section="wishes"]').click();
      await look(page, 'list');
      await S.settle(page, 1500, 100);
      check('после «Вместе дешевле» лента: панель вкладки исчезла, карточки видны', await page.evaluate(() => getComputedStyle(document.getElementById('catalogPaneV152')).display === 'none' && !document.getElementById('catalogPaneV152').textContent.trim() && document.querySelectorAll('#catalogRequests > .wcard-v152').length > 0));
      // 159.4 · AUDIT-104: «Хочу то же» — пункт меню «⋯» на любой ширине
      await page.locator(`${card(w3)} .wmore-v152 > summary`).click();
      await page.locator(`${card(w3)} .wmenu-v152 .wmi-same-v159`).click();
      await S.settle(page, 900);
      check('«Хочу то же» открывает свою форму желания с той же категорией', await page.evaluate(() => { const f = document.querySelector('#modal form'); return !!f && /Бытовая техника/.test(f.innerText + ' ' + (f.elements.category?.value || '')); }));
      await page.evaluate(() => closeModal());
      await S.settle(page, 1500, 100);
      calm();
      await page.locator(`${card(w3)} .wmore-v152 > summary`).click();
      await page.locator(`${card(w3)} [data-hide-v152]`).click();
      await page.waitForFunction(id => !document.querySelector(`#catalogRequests > .wcard-v152[data-wish-id="${id}"]`), w3, { timeout: 10000 }).catch(() => {});
      check('«Скрыть» убирает желание из ленты этого продавца', await page.locator(card(w3)).count() === 0);
      check('в базе: скрыто только для продавца, само желание открыто', admin(`select status from public.requests where id = ${q(w3)}`) === 'open');
      await clean('продавец 1280', st, page);
      await st.ctx.close();
    }

    /* 3. Покупатель на маленьком телефоне в тёмной теме: свои желания без шанса, с «Открыть желание» */
    {
      const { st, page } = await open(browser, b1, { ctx: SMALL, dark: true });
      const own = await text(page, card(w1));
      check('своё желание: без шанса и чужих подсказок, с «Открыть желание»', !/Шанс/.test(own) && !/твоё будет/.test(own) && /Открыть желание/.test(own), own);
      // 164.3.92: на своём желании меню «⋯» из одного пункта нет — «Поделиться» стоит кнопкой сразу, 44×44, в строке действий
      const ownShare = await page.evaluate(sel => { const c = document.querySelector(sel), b = c?.querySelector('.wacts-v152 .wshare-v164'), o = c?.querySelector('.wacts-v152 .primary-v152'), rb = b?.getBoundingClientRect(), ro = o?.getBoundingClientRect();
        return { menu: c?.querySelectorAll('.wmore-v152').length, label: b?.getAttribute('aria-label'), act: b?.getAttribute('data-action'), w: b?.offsetWidth /* по вёрстке: анимация появления ненадолго сжимает карточку */, h: b?.offsetHeight, row: !!rb && !!ro && Math.abs(rb.top - ro.top) < 3 && rb.left >= ro.right, fits: !!rb && rb.right <= c.getBoundingClientRect().right + 1 }; }, card(w1));
      check('своё желание: «Поделиться» кнопкой сразу, без «⋯»', ownShare.menu === 0 && ownShare.label === 'Поделиться желанием' && ownShare.act === 'wish-share' && ownShare.w >= 44 && ownShare.h >= 44 && ownShare.row && ownShare.fits, ownShare);
      const other = await text(page, card(w3));
      check('чужое желание: покупателю без статуса продавца (164.3.14), «Хочу то же» — в меню «⋯»', !/Без откликов|Открыто|Новое|твоё будет/.test(other) && await page.locator(`${card(w3)} .wmenu-v152 [data-same-v108]`).count() === 1, other);
      const rows3 = await oneRow(page);
      check('на 360 действия тоже одной строкой', rows3.length >= 2 && rows3.every(Boolean), rows3);
      const full360 = await fullText(page);
      const hr360 = await headRow(page);
      check('360: «Лента желаний» с подписью ниже, порядок — в «Фильтрах»', hr360.ok, hr360);
      await page.evaluate(() => document.getElementById('catalogFeedHeadV152').scrollIntoView({ block: 'center' })); await shot(page, 'head-360', false);
      check('360: категория, город и статус целиком — без многоточий и переносов внутри', full360.length >= 3 && full360.every(x => x.cat && x.city && x.full), full360);
      const tabs3 = await page.evaluate(() => [...document.querySelectorAll('#catalogKindsV60 button')].map(b => ({ t: b.innerText.replace(/\s+/g, ' ').trim(), cut: b.scrollWidth > b.clientWidth + 1 || /…/.test(b.innerText), h: b.offsetHeight })));
      const tabsSame = new Set(tabs3.map(x => x.h)).size === 1;
      check('на 360 подписи разделов целиком (без многоточия), одной высоты 44–56', tabs3.length === 3 && tabsSame && tabs3.every(x => !x.cut && x.h >= 44 && x.h <= 56), tabs3);
      const sm3 = await small(page);
      check('кнопки не меньше 44 пикселей на 360', !sm3.length, sm3);
      await shot(page, '7-buyer-feed-360-dark');
      await look(page, 'grid');
      const g4 = await tilesOf(page);
      check('плитка на 360: по две карточки в ряд, ничего не вылезает', g4.row === 2 && g4.square && g4.inside && await noScroll(page), g4);
      await shot(page, '8-buyer-grid-360-dark');
      await look(page, 'list');
      check('в ленте панель «Вместе дешевле» скрыта', await page.evaluate(() => getComputedStyle(document.getElementById('catalogPaneV152')).display === 'none'));
      /* Главная на 360: «Совместные покупки» и другие плитки — без переноса внутри слова (на iPhone был «покуп-ки») */
      await page.evaluate(() => navigate('home'));
      await S.settle(page, 700);
      const tiles = await page.evaluate(() => [...document.querySelectorAll('#home .paths-v149 button strong')].map(el => {
        const split = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) for (const m of n.data.matchAll(/[^\s]+/g)) {
          const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          const tops = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top)));
          if (tops.size > 1) split.push(m[0]);
        }
        return { t: el.textContent.trim(), hy: getComputedStyle(el).hyphens || getComputedStyle(el).webkitHyphens, split };
      }));
      check('главная 360: слова в плитках не разрываются, автоперенос выключен', tiles.some(x => /Совместные покупки/.test(x.t)) && tiles.every(x => x.hy === 'manual' && !x.split.length), tiles);
      /* «Идём вместе»: те же плашки «Желания · Совместные покупки · Идём вместе», по ним можно вернуться */
      await page.evaluate(() => navigate('meet'));
      await S.settle(page, 600);
      const meetKinds = await page.evaluate(() => [...document.querySelectorAll('#meet .meet-kinds-v152 button')].map(b => `${b.textContent.trim()}:${b.getAttribute('aria-pressed')}:${b.offsetHeight >= 44}`));
      check('«Идём вместе»: плашки на месте, открыта «Идём вместе»', meetKinds.join('|') === 'Желания:false:true|Совместная покупка:false:true|Идём вместе:true:true', meetKinds);
      await page.locator('#meet .meet-kinds-v152 [data-section="joint"]').click();
      await S.settle(page, 700);
      check('«Совместные покупки» из «Идём вместе» открывает каталог совместных покупок', await page.evaluate(() => document.getElementById('catalog').classList.contains('active') && catalogKindV60 === 'crowd' && document.querySelector('#catalogKindsV60 button[aria-pressed="true"]')?.textContent.trim() === 'Совместная покупка'));
      await page.evaluate(() => navigate('meet'));
      await S.settle(page, 500);
      await page.locator('#meet .meet-kinds-v152 [data-section="wishes"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#catalogRequests > .wcard-v152').length > 0, null, { timeout: 20000 }).catch(() => {});
      await S.settle(page, 500);
      check('«Желания» из «Идём вместе» открывает ленту желаний с вкладками', await page.evaluate(() => document.getElementById('catalog').classList.contains('active') && catalogKindV60 === 'wishes' && !document.getElementById('catalogViewV163').hidden));
      await page.locator(`${card(w1)} .wtitle-v152`).click();
      await S.settle(page, 800);
      check('нажатие на название открывает желание', await page.evaluate(() => document.getElementById('overlay')?.classList.contains('show')));
      /* «Ещё действия»: без «Обновить»; повторная загрузка вопросов не добавляет кнопки */
      await page.waitForFunction(() => !!document.querySelector('#modal [data-request-questions] h2') && !document.querySelector('#modal [data-request-questions] .loader'), null, { timeout: 15000 }).catch(() => {});
      const menuBefore = await page.evaluate(() => [...document.querySelectorAll('#modal .more-body-v72 button')].map(b => b.textContent.trim()));
      await page.evaluate(async () => { const id = document.querySelector('#modal [data-request-questions]')?.dataset.requestQuestions; for (let i = 0; i < 3; i++) await loadRequestQuestions(id); });
      await S.settle(page, 600);
      const menuAfter = await page.evaluate(() => [...document.querySelectorAll('#modal .more-body-v72 button')].map(b => b.textContent.trim()));
      const refreshLeft = await page.evaluate(() => [...document.querySelectorAll('#modal button')].filter(b => /^\W*Обновить\s*$/.test(b.textContent.trim())).length);
      check('окно желания: «Обновить» нет, «Ещё действия» не растёт после повторной загрузки', refreshLeft === 0 && menuAfter.length === menuBefore.length && new Set(menuAfter).size === menuAfter.length, { menuBefore, menuAfter, refreshLeft });
      await clean('покупатель 360 тёмная', st, page);
      await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
