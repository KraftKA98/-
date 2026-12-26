// ГИММИ 164 (новый аудит, п. 463) · чужое желание на телефоне: фото, цена и требования — на первом экране (Chromium).
//  Порядок: фото или рисунок раздела → цена и срок → раздел и город → требования → слова покупателя → покупатель;
//  внизу закреплены главное действие, «В избранное» и «Поделиться»; строк «Не имеет значения» нет;
//  «1 предложение · видит только покупатель» вместо «Предложений пока нет»; у автора и на широком экране — как было.
//  Если продавец уже ответил на желание, блок состояния остаётся наверху.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/wish_reader_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#overlay.show #modal';
const calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => S.admin(`set session_replication_role = replica; ${sql}`);

/* Где стоят блоки страницы: верх каждого, низ экрана и верх закреплённой полосы. */
const layout = page => page.evaluate(() => {
  const box = document.getElementById('modal'), top = sel => { const el = box.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.height ? Math.round(r.top) : null; };
  const bar = box.querySelector('.wbar-v164'), barBox = bar && !bar.hidden ? bar.getBoundingClientRect() : null, vis = el => !!el && el.getBoundingClientRect().height > 0;
  const specs = [...box.querySelectorAll('.request-details-v51 .spec-list-v51 > div')].filter(vis);
  const lastSpec = specs.length ? Math.round(specs[specs.length - 1].getBoundingClientRect().bottom) : null;
  const photos = [...box.querySelectorAll('.request-photo-gallery a')].filter(vis);
  return {
    reader: box.classList.contains('wish-reader-v158'), stateKey: box.querySelector('aside.next-step-v58')?.dataset.stateV121, stateAction: box.querySelector('aside.next-step-v58 .state-action-v121 button:not([hidden])')?.textContent.trim(),
    art: top('.wart-v164'), photo: top('.request-photo-gallery'), price: top('.request-price-v49'), until: top('.request-lifetime-panel'), meta: top('.wish-side-v157 > p.muted.small'),
    details: top('.request-details-v51'), buyer: top('.buyer-identity-v50'), activity: top('.wish-activity-v32'), state: top('aside.next-step-v58'), steps: top('ol.g-steps'), passport: top('details.passport154'),
    specs: specs.map(x => x.textContent.replace(/\s+/g, ' ').trim()), lastSpec, prose: (box.querySelector('.request-details-v51 .request-prose-v51, .request-details-v51 p') || {}).textContent || '',
    bar: barBox && { top: Math.round(barBox.top), bottom: Math.round(barBox.bottom), main: bar.querySelector('button[data-action="wish-bar-go"]').textContent.trim(), fav: !!bar.querySelector('[data-on-click^="toggleFavorite("]'), share: !!bar.querySelector('[data-on-click^="shareWish("]'), pressed: bar.querySelector('[data-on-click^="toggleFavorite("]')?.getAttribute('aria-pressed') },
    iconsInPrice: !!box.querySelector('.request-price-v49 .quick-card-actions-v45'),
    photoWidth: photos.length ? Math.round(photos[0].getBoundingClientRect().width) : 0, photoCount: photos.length, inner: Math.round(box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) - parseFloat(getComputedStyle(box).paddingRight)),
    activityText: (box.querySelector('.wish-activity-v32') || {}).textContent || '', offersText: (box.querySelector('#requestOffers') || {}).textContent || '',
    vh: innerHeight, wide: box.scrollWidth > box.clientWidth + 1, text: box.innerText
  };
});
const inOrder = list => list.every((v, i) => v != null && (i === 0 || v > list[i - 1]));

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    const A = S.addUser('g14rbuyer'), B = S.addUser('g14rseller'), C = S.addUser('g14rseller2');
    const wish = (title, desc, cat, budget) => { calm(); return S.runAs(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${S.q(A.id)},${S.q(title)},${S.q(desc)},${S.q(cat)},'Екатеринбург',${budget}) returning id`); };
    const WP = wish('Диван раскладной в гостиную', 'Состояние: Новое\nПолучение: Доставка\n\nНужен раскладной диван, жёсткость средняя, ширина до двух метров.', 'Диваны и кресла', 45000);
    const WN = wish('Диван для дачи', 'Состояние: Новое\nПолучение: Доставка\n\nПодойдёт простой, без ящика для белья.', 'Диваны и кресла', 20000);
    const WL = wish('Настольная лампа на прищепке', 'Состояние: Не имеет значения\nПолучение: Любой вариант\n\nТёплый свет, на прищепке.', 'Декор и интерьер', 2500);
    const WS = wish('Починить кран на кухне', 'Что нужно сделать: Заменить смеситель на кухне\nГде выполнить: У меня дома\n\nСмеситель куплен.', 'Ремонт и отделка', 3000);
    const WC = wish('Кресло-качалка', 'Состояние: Б/у\n\nДля веранды.', 'Диваны и кресла', 9000);
    calm(); S.runAs(C, `insert into public.offers (request_id,seller_id,price,description) values (${S.q(WP)},${S.q(C.id)},42000,'Есть в наличии, привезу завтра') returning id`);
    force(`update public.requests set image_paths = array(select ${S.q(A.id)} || '/p' || g || '.jpg' from generate_series(1, 5) g) where id = ${S.q(WP)}`);
    calm(); S.runAs(B, `insert into public.offers (request_id,seller_id,price,description) values (${S.q(WC)},${S.q(B.id)},8500,'Плетёное, почти новое') returning id`);
    check('(посев) пять желаний, одно с пятью фото и чужим предложением, на одно продавец уже ответил', S.admin(`select count(*) from public.requests where buyer_id = ${S.q(A.id)}`) === '5' && S.admin(`select cardinality(image_paths) from public.requests where id = ${S.q(WP)}`) === '5' && S.admin(`select count(*) from public.offers where request_id = ${S.q(WC)} and seller_id = ${S.q(B.id)}`) === '1');

    const open = async (page, id) => {
      await page.evaluate(id => showRequest(id), id);
      await page.waitForSelector(M + ' #requestOffers');
      await page.waitForFunction(() => !!window.gimmiWishReader || !document.getElementById('modal').classList.contains('wish-reader-v158'));
      await S.settle(page, 3000);
    };

    { /* Замечание владельца 26.12.2026: дата словами, описание не повторяет характеристику; своё описание остаётся. */
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A }), page = await st.open('');
      const year = new Date().getFullYear(), draw = (extra, prose) => page.evaluate(([e, t]) => { const d = document.createElement('div'); d.innerHTML = requestDetailsMarkupV51({ category: 'Телефоны и аксессуары', description: 'Цвет: Бурунди\n' + e + '\n\n' + t }); return { rows: [...d.querySelectorAll('.spec-list-v51 > div')].map(x => x.innerText || x.textContent), prose: d.querySelector('.request-prose-v51')?.textContent || '' }; }, [extra, prose]);
      const same = await draw(`Желаемый срок: ${year}-12-31`, 'бурунди.'), next = await draw(`Желаемый срок: ${year + 1}-01-05`, 'Бурунди или серый'), odd = await draw('Желаемый срок: скоро', 'Срочно');
      check('желаемый срок — «31 декабря», на следующий год — с годом, чужой текст не трогаем', same.rows[1] === 'Желаемый срок31 декабря' && next.rows[1].startsWith('Желаемый срок5 января ' + (year + 1)) && odd.rows[1] === 'Желаемый срокскоро', [same, next, odd]);
      check('описание «Бурунди» при «Цвет: Бурунди» не повторяется, другое описание на месте', same.prose === '' && next.prose === 'Бурунди или серый' && odd.prose === 'Срочно', [same, next, odd]);
      await st.ctx.close();
    }

    for (const [tag, viewport] of [['390', { width: 390, height: 844 }], ['320', { width: 320, height: 568 }]]) {
      console.log(`\n=== Продавец, телефон ${tag} ===`);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: B, context: { viewport } });
      const page = await st.open('');
      await open(page, WP);
      let v = await layout(page);
      check(`${tag}: желание с пятью фото — снимок первым, во всю ширину`, v.reader && v.photoCount === 5 && v.photo != null && v.photo < v.price && v.photoWidth >= v.inner * 0.8, v);
      check(`${tag}: порядок — фото, цена, срок, раздел и город, требования, покупатель, число предложений`, inOrder([v.photo, v.price, v.until, v.meta, v.details, v.buyer, v.activity]), v);
      check(`${tag}: шкала этапов, блок «Ищет предложения» и «Паспорт» — ниже главного`, v.steps > v.activity && v.state > v.activity && v.passport > v.state, v);
      check(`${tag}: требования видны без прокрутки — над закреплённой полосой`, v.specs.length === 2 && /Состояние ?Новое/.test(v.specs[0]) && /Получение ?Доставка/.test(v.specs[1]) && v.bar && v.lastSpec <= v.bar.top + 1, v);
      check(`${tag}: внизу закреплены «Предложить вариант», «В избранное» и «Поделиться»`, v.bar && v.bar.main === 'Предложить вариант' && v.bar.fav && v.bar.share && Math.abs(v.bar.bottom - v.vh) <= 1 && !v.iconsInPrice, v);
      check(`${tag}: «1 предложение · видит только покупатель», а не «Предложений пока нет»`, /1 предложение · видит только покупатель/.test(v.activityText) && /Чужие предложения видит только покупатель/.test(v.offersText) && !/Предложений пока нет/.test(v.text), [v.activityText, v.offersText]);
      check(`${tag}: страница помещается по ширине`, !v.wide, v);
      await page.evaluate(() => { document.getElementById('modal').scrollTop = 700; }); await S.settle(page, 400);
      v = await layout(page);
      check(`${tag}: при прокрутке полоса остаётся внизу экрана`, v.bar && Math.abs(v.bar.bottom - v.vh) <= 1, v.bar);

      await open(page, WN);
      v = await layout(page);
      check(`${tag}: без фото — рисунок раздела на месте снимка, требования на первом экране`, v.art != null && v.photo == null && v.art < v.price && inOrder([v.art, v.price, v.until, v.meta, v.details, v.buyer]) && v.bar && v.lastSpec <= v.bar.top + 1, v);
      await open(page, WS);
      v = await layout(page);
      check(`${tag}: услуга — «Что нужно сделать» и «Где выполнить» видны без прокрутки`, v.specs.length === 2 && /Заменить смеситель/.test(v.specs[0]) && v.bar && v.lastSpec <= v.bar.top + 1, v);
      await open(page, WL);
      v = await layout(page);
      check(`${tag}: строк «Не имеет значения» и «Любой вариант» нет, слова покупателя на месте`, v.specs.length === 0 && !/Не имеет значения|Любой вариант/.test(v.text) && /Тёплый свет, на прищепке/.test(v.text), v.specs);
      check(`${tag}: у желания без предложений — «Пока нет предложений», без приписки`, /Пока нет предложений/.test(v.activityText) && !/видит только покупатель/.test(v.text), v.activityText);

      if (tag === '390') {
        await page.click(M + ' .wbar-v164 [data-on-click^="toggleFavorite("]');
        await page.waitForFunction(() => document.querySelector('#modal .wbar-v164 [data-on-click^="toggleFavorite("]')?.getAttribute('aria-pressed') === 'true');
        await S.settle(page, 800);
        v = await layout(page);
        check('390: «В избранное» из полосы работает, полоса на месте', v.bar && v.bar.pressed === 'true' && v.bar.main === 'Предложить вариант' && S.admin(`select count(*) from hochu_social_private.favorites where user_id = ${S.q(B.id)} and request_id = ${S.q(WL)}`) === '1', v.bar);
        await open(page, WC);
        v = await layout(page);
        check('390: продавец уже ответил — блок состояния остаётся наверху, полоса повторяет его действие', v.stateKey !== 'wish_open' && v.state != null && v.state < v.price && v.steps < v.price && !!v.stateAction && v.bar && v.bar.main === v.stateAction && v.bar.main !== 'Предложить вариант', v);
        await open(page, WN);
        await page.click(M + ' .wbar-v164 [data-action="wish-bar-go"]');
        await page.waitForSelector(M + ' form [name=price]');
        check('390: главная кнопка полосы открывает форму предложения', await page.locator(M + ' form [name=price]').isVisible());
        await page.evaluate(() => closeModal()); await S.settle(page, 500);
      }
      check(`${tag}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('\n=== Гость, телефон 390 ===');
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: null, context: { viewport: { width: 390, height: 844 } } });
      const page = await st.open('');
      await open(page, WP);
      const v = await layout(page);
      check('гость: тот же порядок и закреплённая полоса', v.reader && inOrder([v.photo, v.price, v.until, v.meta, v.details, v.buyer]) && v.bar && v.bar.main === 'Предложить вариант' && v.bar.fav && v.bar.share && v.lastSpec <= v.bar.top + 1, v);
      await page.click(M + ' .wbar-v164 [data-action="wish-bar-go"]');
      await S.settle(page, 1500);
      check('гость: «Предложить вариант» ведёт ко входу', /Вход|Войти|Войди|почт/i.test(await page.evaluate(() => document.querySelector('#overlay.show #modal')?.innerText || '')));
      check('гость: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('\n=== Автор и широкий экран — как было ===');
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A, context: { viewport: { width: 390, height: 844 } } });
      const page = await st.open('');
      await open(page, WL);
      const v = await layout(page);
      check('автор: порядок страницы прежний, полосы нет, свои «Не имеет значения» он видит', !v.reader && !v.bar && v.art == null && /Не имеет значения/.test(v.text), v);
      await st.ctx.close();
    }
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: B, desktop: true, context: { viewport: { width: 1280, height: 800 } } });
      const page = await st.open('');
      await open(page, WP);
      const v = await layout(page);
      const cols = await page.evaluate(() => { const a = document.querySelector('#modal > .wish-side-v157').getBoundingClientRect(), b = document.querySelector('#modal > .wish-main-v157').getBoundingClientRect(); return a.right <= b.left + 1 && Math.abs(a.top - b.top) < 4; });
      check('1280: две колонки остались, полосы нет, значки — в строке цены', cols && !v.bar && v.iconsInPrice && v.art == null, v);
      check('1280: приписка о предложениях есть и здесь', /видит только покупатель/.test(v.activityText) && /Чужие предложения видит только покупатель/.test(v.offersText), [v.activityText, v.offersText]);
      check('1280: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
  } catch (e) {
    check('тест прерван: ' + String(e.message || e).split('\n')[0], false, String(e.stack || e).slice(0, 600));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nстраница чужого желания: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
