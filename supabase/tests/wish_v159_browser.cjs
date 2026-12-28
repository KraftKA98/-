// ГИММИ 159.4 (AUDIT-092, AUDIT-094, AUDIT-104): единая карточка желания, кабинет продавца, карточка-строка каталога.
// Проверяем: у карточек желания на главной, в каталоге, в «Моих делах» и в кабинете продавца один корневой класс g-wish;
// у одной категории везде один значок; название — не больше двух строк; карточка каталога на 390 px не выше 200 px,
// «Хочу то же» — в «⋯»; на 320 px подписи кнопок не обрезаны; в кабинете продавца первая карточка совпадения
// не ниже 600 px и вкладки помещаются на 320 px; на компьютере от 1180 px фильтры — левой колонкой. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8979), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('w9b' + n), seller = S.addUser('w9s' + n), q = S.q;
  const long = 'Очень длинное название желания: профессиональная кофемолка жерновая с точной настройкой помола ' + n;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Велосипед городской ${n}','Семь скоростей','Велосипеды','Екатеринбург',40000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Самокат или беговел ${n}','Для ребёнка','Велосипеды','Екатеринбург',9000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Ноутбук для учёбы ${n}','15–16 дюймов','Ноутбуки','Москва',70000,now()+interval '10 days','open'),
      (${q(buyer.id)},${q(long)},'Для дома','Техника для кухни','Нижний Новгород',1250000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Угловой диван ${n}','В гостиную','Диваны и кресла','Москва',85000,now()+interval '10 days','open');
    insert into public.seller_subscriptions (seller_id,category,city) values (${q(seller.id)},'Велосипеды','Екатеринбург');
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(seller.id)}, 38000, 'Есть в наличии' from public.requests where buyer_id = ${q(buyer.id)} and title like 'Велосипед городской%';
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 600))); if (!ok) failed++; };
  const phone = W => ({ viewport: { width: W, height: 844 }, isMobile: true, hasTouch: true });
  const toCatalog = async p => {
    await p.evaluate(() => navigate('catalog'));
    await p.waitForFunction(() => document.querySelectorAll('#catalogRequests > .wcard-v152').length >= 5, null, { timeout: 20000 }).catch(() => {});
  };
  // Карточки вне экрана не отрисовываются (content-visibility): показываем каждую и меряем.
  const cards = p => p.evaluate(async () => {
    const out = [];
    for (const c of document.querySelectorAll('#catalogRequests > .wcard-v152')) {
      c.scrollIntoView({ block: 'center' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const t = c.querySelector('.wtitle-v152'), lh = parseFloat(getComputedStyle(t).lineHeight);
      const sum = c.querySelector('.wchance-v152 > summary')?.getBoundingClientRect(), act = c.querySelector('.wacts-v152')?.getBoundingClientRect();
      const overlap = !!sum && !!act && sum.right > act.left + 1 && sum.left < act.right - 1 && sum.bottom > act.top + 1 && sum.top < act.bottom - 1;
      out.push({ overlap, mine: /Моё предложение/.test(c.querySelector('.wacts-v152')?.textContent || ''), h: Math.round(c.getBoundingClientRect().height), lines: Math.round(t.scrollHeight > t.clientHeight ? t.clientHeight / lh : t.getBoundingClientRect().height / lh), clamp: t.scrollHeight > t.clientHeight + 1 });
    }
    return out;
  });
  const cut = p => p.evaluate(() => [...document.querySelectorAll('#catalog .wcard-v152 :is(button,summary)')].filter(x => x.getClientRects().length && !x.closest('.wmenu-v152') && !x.matches('.wtitle-v152'))
    .filter(x => x.scrollWidth > x.clientWidth + 1 || [...x.querySelectorAll('*')].some(y => y.scrollWidth > y.clientWidth + 1 && getComputedStyle(y).textOverflow === 'ellipsis')).map(x => x.textContent.trim().slice(0, 24)));
  try {
    /* 1. Продавец на телефоне 390: каталог, значки, кабинет продавца */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: phone(390) });
      const p = await st.open();
      await p.waitForFunction(() => document.querySelectorAll('#homeRequests .g-wish, #homeFeed .g-wish, .g-wish--tile').length > 0, null, { timeout: 20000 }).catch(() => {});
      check('главная: карточки желаний — g-wish g-wish--tile', await p.locator('.g-wish.g-wish--tile[data-category]').count() > 0);
      await toCatalog(p);
      const all = await p.$$eval('#catalogRequests > .wcard-v152', c => c.map(x => x.classList.contains('g-wish') && x.classList.contains('g-wish--row') && x.hasAttribute('data-category')));
      check('каталог: карточки — g-wish g-wish--row с категорией', all.length >= 5 && all.every(Boolean), all);
      const m = await cards(p);
      check('каталог 390: каждая карточка не выше 200 px', m.length >= 5 && m.every(x => x.h <= 200), m.map(x => x.h));
      check('статус «почему» и действия не перекрываются, есть карточка с «Моё предложение»', m.every(x => !x.overlap) && m.some(x => x.mine), m);
      check('название не длиннее двух строк, длинное — с многоточием', m.every(x => x.lines <= 2) && m.some(x => x.clamp), m);
      const acts = await p.evaluate(() => { const c = [...document.querySelectorAll('#catalogRequests > .wcard-v152')].find(x => x.querySelector('.wmi-same-v159'));
        return c && { sameShown: !!c.querySelector('.wacts-v152 .same-v152')?.getClientRects().length, inMenu: c.querySelectorAll('.wmenu-v152 [data-same-v108]').length, heart: !!c.querySelector('.price-tools153 .wfav-v152')?.offsetHeight === favorites.has(c.dataset.wishId) /* новый аудит, п. 426: на телефоне сердечко на фото — только у отслеживаемых, действие есть в «⋯» и в сдвиге строки */, follow: /Следить|Не следить/.test(c.querySelector('.wmenu-v152 [data-follow-v164]')?.textContent || ''),
          share: !!c.querySelector('.price-tools153 button:not(.wfav-v152)')?.getClientRects().length, menuShare: /Поделиться/.test(c.querySelector('.wmenu-v152')?.textContent || '') }; });
      check('«Хочу то же» и «Поделиться» — в «⋯», в строке одно главное действие', acts && !acts.sameShown && acts.inMenu === 1 && !acts.share && acts.menuShare && acts.heart && acts.follow, acts);
      // Значки: у одной категории — один и тот же на всех карточках и местах
      await p.evaluate(() => navigate('home'));
      await p.waitForFunction(() => document.querySelectorAll('.g-wish--tile .wish-avatar svg').length > 0, null, { timeout: 10000 }).catch(() => {});
      const icons = await p.evaluate(() => {
        const by = {};
        for (const c of document.querySelectorAll('.g-wish[data-category]')) {
          const svg = c.querySelector('.wish-avatar svg, .wphoto-v152 .empty-cover-v56 svg'); if (!svg || !c.dataset.category) continue;
          (by[c.dataset.category] ||= new Set()).add(svg.innerHTML.replace(/\s+/g, ''));
        }
        const box = document.createElement('div'); box.innerHTML = gimmiWishArtV159('Велосипеды', 'что угодно'); const want = box.firstElementChild.innerHTML.replace(/\s+/g, '');
        return { cats: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.size])), bike: (by['Велосипеды']?.size || 0) === 1 && by['Велосипеды'].has(want), stroller: gimmiWishArtV159('Коляски и автокресла', '') !== gimmiWishArtV159('Диваны и кресла', '') };
      });
      check('у каждой категории один значок на всех карточках (главная и каталог), автокресло — не мебель', Object.keys(icons.cats).length >= 3 && Object.values(icons.cats).every(x => x === 1) && icons.bike && icons.stroller, icons);
      // Кабинет продавца
      await p.evaluate(() => navigate('matches'));
      await p.waitForFunction(() => !!document.querySelector('#matchingRequests .g-wish'), null, { timeout: 20000 }).catch(() => {});
      await p.evaluate(() => scrollTo(0, 0));
      const cab = await p.evaluate(() => { const f = document.querySelector('#matchingRequests .g-wish'), nav = document.querySelector('#matches .seller-tabs-v157');
        return { top: f && Math.round(f.getBoundingClientRect().top + scrollY), row: f?.classList.contains('g-wish--row'), chips: document.querySelectorAll('#matchMoreV164:not([open]) .seller-chips-v159 .g-chip').length, nav: nav && nav.scrollWidth <= nav.clientWidth + 1,
          ai: document.querySelector('#matches .seller-ai-v159')?.open === false }; });
      check('кабинет продавца 390: первая карточка совпадения не ниже 600 px', cab.top && cab.top <= 600 && cab.row, cab);
      check('четыре раздела — внутри свёрнутого «Ещё», «Подбор по смыслу» свёрнут', cab.chips === 4 && cab.ai, cab);
      await p.locator('#matchingRequests .g-wish [data-action="match-open-v159"]').first().click();
      await p.waitForSelector('.overlay.show .modal', { timeout: 10000 }).catch(() => {});
      check('название в карточке совпадения открывает желание', await p.locator('.overlay.show .modal').count() === 1);
      check('390: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    /* 2. Узкий телефон 320: подписи кнопок целиком, вкладки кабинета помещаются */
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller, context: phone(320) });
      const p = await st.open();
      await toCatalog(p);
      const c320 = await cut(p);
      const m320 = await cards(p);
      check('каталог 320: статус и действия не перекрываются', m320.every(x => !x.overlap), m320);
      check('каталог 320: подписи кнопок не обрезаны, нет горизонтальной прокрутки', c320.length === 0 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), c320);
      await p.evaluate(() => navigate('matches'));
      await p.waitForFunction(() => !!document.querySelector('#matches .seller-tabs-v157 button'), null, { timeout: 10000 }).catch(() => {});
      const tabs = await p.evaluate(() => { const nav = document.querySelector('#matches .seller-tabs-v157'); return { fit: nav.scrollWidth <= nav.clientWidth + 1, text: [...nav.querySelectorAll('button')].map(b => b.textContent).join('|') }; });
      check('кабинет продавца 320: вкладки помещаются без обрезки', tabs.fit && tabs.text === 'Спрос|Предложения|Настройки', tabs);
      check('320: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    /* 3. Покупатель: «Мои дела» — та же карточка с модификатором full */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone(390) });
      const p = await st.open();
      await p.evaluate(() => navigate('activity'));
      await p.waitForSelector('#activityContent .offer-rows-v164'); await p.evaluate(() => { document.getElementById('activityContent').innerHTML = requests.filter(r => r.buyer_id === user.id).map(requestCard).join(''); gimmiCard.paint(); }); /* «Мои дела» — строками (аудит 116, п. 689); полная карточка — запасной вид, если строки не загрузились */
      await p.waitForFunction(() => !!document.querySelector('.g-wish--full'), null, { timeout: 15000 }).catch(() => {});
      const full = await p.evaluate(() => { const c = document.querySelector('.g-wish--full'); const h = c?.querySelector('h3'); return c && { cat: c.dataset.category, clamp: getComputedStyle(h).webkitLineClamp }; });
      check('«Мои дела»: своё желание — g-wish g-wish--full, название до трёх строк', !!full && !!full.cat && full.clamp === '3', full);
      await st.ctx.close();
    }
    /* 4. Компьютер 1440: фильтры — левой колонкой; уже 1180 — снова окно */
    {
      const st = await S.openBrowser(browser, { origin, desktop: true, context: { viewport: { width: 1440, height: 900 } } });
      const p = await st.open();
      await toCatalog(p);
      await p.waitForSelector('#catalogSideV159 #catalogCityV2321', { timeout: 10000 }).catch(() => {});
      const side = await p.evaluate(() => { const a = document.getElementById('catalogSideV159'), r = a?.getBoundingClientRect(), list = document.getElementById('catalogRequests').getBoundingClientRect();
        return a && { w: Math.round(r.width), left: r.right <= list.left, toggle: !!document.getElementById('catalogFiltersToggle')?.getClientRects().length, draft: !!catalogDraftV2321, overlay: document.getElementById('catalogFilterOverlayV2321').hidden }; });
      check('1440: фильтры — колонка 280 px слева от ленты, кнопка «Фильтры» не нужна', side && Math.abs(side.w - 280) <= 1 && side.left && !side.toggle && side.draft && side.overlay, side);
      await p.fill('#catalogSideV159 #catalogCityV2321', 'Москва'); /* новый аудит, п. 407: на компьютере условие действует сразу, кнопки «Показать» в колонке нет */
      await p.waitForFunction(() => { const c = [...document.querySelectorAll('#catalogRequests > .wcard-v152 .where-v152')]; return c.length > 0 && c.every(x => /Москва/.test(x.textContent)); }, null, { timeout: 10000 }).catch(() => {});
      const after = await p.evaluate(() => ({ cities: [...new Set([...document.querySelectorAll('#catalogRequests > .wcard-v152 .where-v152')].map(x => x.textContent.trim()))], draft: !!catalogDraftV2321, city: document.getElementById('catalogCityV2321').value }));
      check('фильтр из колонки применяется к ленте, колонка готова к следующему выбору', after.cities.length === 1 && after.cities[0] === 'Москва' && after.draft && after.city === 'Москва', after);
      await p.setViewportSize({ width: 1000, height: 900 });
      await p.waitForFunction(() => !!document.querySelector('#catalogFilterOverlayV2321 > .mobile-filter-sheet'), null, { timeout: 5000 }).catch(() => {});
      const back = await p.evaluate(() => ({ inOverlay: !!document.querySelector('#catalogFilterOverlayV2321 > .mobile-filter-sheet[role=dialog][aria-modal=true]'), toggle: !!document.getElementById('catalogFiltersToggle')?.getClientRects().length }));
      check('уже 1180 px: панель снова в окне «Фильтры»', back.inOverlay && back.toggle, back);
      await p.click('#catalogFiltersToggle');
      check('окно «Фильтры» открывается как прежде', await p.evaluate(() => !document.getElementById('catalogFilterOverlayV2321').hidden && !!catalogDraftV2321));
      check('1440: нет ошибок на странице', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
  } catch (e) { check('без исключений', false, String(e && e.stack || e)); }
  await browser.close(); server.close();
  console.log(failed ? `FAIL ${failed}` : 'PASS');
  process.exit(failed ? 1 : 0);
})();
