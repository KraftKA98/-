// ГИММИ 164 (новый аудит, п. 463) · чужое желание на телефоне: фото, цена и требования — на первом экране (Chromium).
//  Порядок: фото или рисунок раздела → цена и срок → раздел и город → требования → слова покупателя → покупатель;
//  внизу закреплены главное действие, «В избранное» и «Поделиться»; строк «Не имеет значения» нет;
//  «1 предложение · видит только покупатель» вместо «Предложений пока нет»; у автора — как было.
//  Компьютер от 1024 (аудит 116, п. 688): слева фото 300 px и рядом бюджет, срок, требования, описание — без прокрутки; справа одна
//  панель действий: «Предложить вариант», «Ответь позже», «Знаю, где купить», «Не моё», «Уже предложили: 1»; окно сузили — порядок телефона.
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
    visiblePrimary: [...box.querySelectorAll("aside.next-step-v58 .state-action-v121 button, .wbar-v164 [data-action=wish-bar-go]")].filter(b => vis(b) && b.textContent.trim() === bar?.querySelector("[data-action=wish-bar-go]")?.textContent.trim()).length,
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
      await page.waitForSelector(M + ' #requestOffers', { state: 'attached' }); // на компьютере пустой раздел чужих предложений скрыт (п. 688)
      await page.waitForFunction(() => !!window.gimmiWishReader || !document.getElementById('modal').classList.contains('wish-reader-v158'));
      await S.settle(page, 3000);
    };

    { /* Замечание владельца 26.12.2026: дата словами, описание не повторяет характеристику; своё описание остаётся. */
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A }), page = await st.open('');
      const year = await page.evaluate(() => new Date().getFullYear()), draw = (extra, prose) => page.evaluate(([e, t]) => { const d = document.createElement('div'); d.innerHTML = requestDetailsMarkupV51({ category: 'Телефоны и аксессуары', description: 'Цвет: Бурунди\n' + e + '\n\n' + t }); return { rows: [...d.querySelectorAll('.spec-list-v51 > div')].map(x => x.innerText || x.textContent), prose: d.querySelector('.request-prose-v51')?.textContent || '' }; }, [extra, prose]);
      const same = await draw(`Желаемый срок: ${year}-12-31`, 'бурунди.'), next = await draw(`Желаемый срок: ${year + 1}-01-05`, 'Бурунди или серый'), odd = await draw('Желаемый срок: скоро', 'Срочно');
      check('желаемый срок — «31 декабря», на следующий год — с годом, чужой текст не трогаем', same.rows[1] === 'Желаемая дата получения31 декабря' && next.rows[1].startsWith('Желаемая дата получения5 января ' + (year + 1)) && odd.rows[1] === 'Желаемая дата полученияскоро', [same, next, odd]);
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
      check(`${tag}: только одна видимая главная кнопка`, v.visiblePrimary === 1, v);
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
      check('гость: единственная главная кнопка', v.visiblePrimary === 1, v);
      check('гость: тот же порядок и закреплённая полоса', v.reader && inOrder([v.photo, v.price, v.until, v.meta, v.details, v.buyer]) && v.bar && v.bar.main === 'Предложить вариант' && v.bar.fav && v.bar.share && v.lastSpec <= v.bar.top + 1, v);
      await page.click(M + ' .wbar-v164 [data-action="wish-bar-go"]');
      await S.settle(page, 1500);
      check('гость: «Предложить вариант» ведёт ко входу', /Вход|Войти|Войди|почт/i.test(await page.evaluate(() => document.querySelector('#overlay.show #modal')?.innerText || '')));
      check('гость: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }

    console.log('\n=== Автор — как было ===');
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A, context: { viewport: { width: 390, height: 844 } } });
      const page = await st.open('');
      await open(page, WL);
      const v = await layout(page);
      check('автор: порядок страницы прежний, полосы нет, свои «Не имеет значения» он видит', !v.reader && !v.bar && v.art == null && /Не имеет значения/.test(v.text), v);
      await st.ctx.close();
    }
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A, desktop: true, context: { viewport: { width: 1280, height: 800 } } });
      const page = await st.open('');
      await open(page, WP);
      const got = await page.evaluate(() => ({ own: document.getElementById('modal').classList.contains('wish-reader-v158'), moved: document.querySelectorAll('#modal .wact-v164, #modal .wtop-v164').length, offers: document.querySelector('#modal .wish-offers-v132').getBoundingClientRect().height, count: /42\s?000/.test(document.querySelector('#modal .wish-offers-v132').innerText) }));
      check('автор, 1280: его окно не изменилось — панели нет, предложения видны', !got.own && !got.moved && got.offers > 100 && got.count, got);
      await st.ctx.close();
    }

    /* п. 688: компьютер */
    const panel = page => page.evaluate(() => {
      const box = document.getElementById('modal'), rect = el => { const r = el?.getBoundingClientRect(); return r && r.height ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width) } : null; };
      const q = s => box.querySelector(s), act = q('.wact-v164'), text = el => el?.textContent.replace(/\s+/g, ' ').trim() || '';
      return { box: rect(box), photo: rect(q('.request-photo-gallery a')), price: rect(q('.request-price-v49')), specs: [...box.querySelectorAll('.request-details-v51 .spec-list-v51 > div')].map(rect), prose: rect(q('.request-details-v51 .request-prose-v51')),
        act: rect(act), questions: rect(q('.request-questions')), offers: rect(q('.wish-offers-v132')), activity: rect(q('.wish-activity-v32')), bar: rect(q('.wbar-v164')), icons: !!q('.request-price-v49 .quick-card-actions-v45'),
        buttons: [...(act?.querySelectorAll('button, summary') || [])].filter(b => rect(b)).map(text), count: text(act?.querySelector('.wcount-v164')), lines: (box.innerText.match(/видит только покупатель/g) || []).length, wide: box.scrollWidth > box.clientWidth + 1 };
    });
    for (const [who, startAs, width, height] of [['продавец', B, 1280, 800], ['продавец', B, 1440, 900], ['гость', null, 1280, 800], ['гость', null, 1440, 900], ['продавец', B, 1024, 768]]) {
      const tag = `${who}, ${width}`;
      console.log(`\n=== ${tag} ===`);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs, desktop: true, context: { viewport: { width, height } } });
      const page = await st.open('');
      await open(page, WP);
      await page.waitForFunction(seller => { const a = document.querySelector('#modal .wact-v164'); return a?.querySelector('.g-tips') && a.querySelector('.wcount-v164') && (!seller || a.querySelector('.decline-v151')); }, !!startAs).catch(() => {});
      const v = await panel(page), end = Math.min(v.box.b, height);
      check(`${tag}: фото слева (до 300 px), бюджет — справа от него, на той же высоте`, v.photo && v.photo.w <= 301 && v.photo.w >= 200 && v.price && v.price.l >= v.photo.r && v.price.t < v.photo.b && (width < 1280 || v.photo.w >= 299), v);
      check(`${tag}: требования и начало описания видны без прокрутки`, v.specs.length === 2 && v.specs.every(r => r && r.b <= end) && v.prose && v.prose.t + 24 <= end, v);
      check(`${tag}: справа одна панель, главное действие — «Предложить вариант»`, v.act && v.act.l >= v.price.r && v.buttons[0] === 'Предложить вариант' && v.buttons.includes('Знаю, где купить') && !v.bar && v.icons, v);
      check(`${tag}: «Уже предложили: 1» — один раз; пустого раздела чужих предложений нет`, /^Уже предложили: 1\. Условия видит только покупатель/.test(v.count) && v.lines === 1 && !v.offers && !v.activity, v);
      check(`${tag}: вопросы и ответы — ниже панели в той же колонке`, v.questions && v.questions.t >= v.act.b && Math.abs(v.questions.l - v.act.l) <= 1 && !v.wide, v);
      if (startAs && width === 1280) {
        check('продавец: есть «Ответь позже» и «Не моё»', v.buttons.some(t => /Ответь позже/.test(t)) && v.buttons.includes('Не моё'), v.buttons);
        await page.locator(M + ' .wact-v164 button', { hasText: 'Не моё' }).click();
        check('«Не моё» открывает прежний выбор причины', await page.waitForFunction(() => document.querySelectorAll('#modal .wact-v164 .decline-v151 [data-decline-v151], #modal .wact-v164 .decline-v151 button').length > 2).then(() => true, () => false));
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => !document.querySelector('#modal .wact-v164'));
        await S.settle(page, 1500);
        const p = await layout(page);
        check('окно сузили до телефона: порядок телефона и полоса внизу', inOrder([p.photo, p.price, p.until, p.meta, p.details, p.buyer, p.activity, p.steps, p.state]) && p.bar && p.bar.main === 'Предложить вариант', p);
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.waitForFunction(() => document.querySelector('#modal .wact-v164 .next-step-v58') && document.querySelector('#modal .wact-v164 .g-tips'));
        await S.settle(page, 1500);
        const back = await panel(page);
        check('снова широко: панель и фото на прежних местах', back.photo && back.photo.w === v.photo.w && back.act && back.buttons[0] === 'Предложить вариант' && back.icons, back);
        await open(page, WC);
        const own = await panel(page);
        check('продавец уже ответил: его предложение видно, раздел на месте', !!own.offers && await page.evaluate(() => /8\s?500/.test(document.getElementById('requestOffers').textContent)), own);
        force(`insert into hochu_auction_private.auctions (request_id, buyer_id, starts_at, ends_at, min_step) select id, buyer_id, now() - interval '1 hour', now() + interval '1 day', 100 from public.requests where id = ${S.q(WS)}`);
        await open(page, WS);
        await page.waitForFunction(() => /Идут торги/.test(document.querySelector('#modal .auction-panel')?.textContent || '') && document.querySelector('#modal .wact-v164 .g-tips'));
        await S.settle(page, 1500);
        const trade = await panel(page);
        check('идут торги: главное действие одно на странице — «Предложить цену» (п. 762)', trade.buttons.filter(t => /^Предложить/.test(t)).join() === 'Предложить цену' && await page.evaluate(() => !/Предложить/.test(document.querySelector('#modal .auction-panel').textContent)), trade.buttons);
        await open(page, WN);
        const none = await panel(page);
        check('предложений нет: строки «Уже предложили» нет, рисунок вместо фото не показан', !none.count && !none.photo && none.price && none.act, none);
      }
      await open(page, WP);
      await page.locator(M + ' .wact-v164 button', { hasText: 'Знаю, где купить' }).click();
      check(`${tag}: «Знаю, где купить» работает`, await page.waitForFunction(seller => seller ? !!document.querySelector('dialog.g-tip-form[open] textarea') : /Вход|Войти|Войди/.test(document.querySelector('#overlay.show #modal')?.innerText || ''), !!startAs).then(() => true, () => false));
      if (startAs) { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]')); }
      await open(page, WP);
      await page.locator(M + ' .wact-v164 button', { hasText: 'Предложить вариант' }).click();
      check(`${tag}: «Предложить вариант» ${startAs ? 'открывает форму' : 'ведёт ко входу'}`, await page.waitForFunction(seller => seller ? !!document.querySelector('#overlay.show #modal form [name=price]') : /Вход|Войти|Войди|почт/i.test(document.querySelector('#overlay.show #modal')?.innerText || ''), !!startAs).then(() => true, () => false));
      check(`${tag}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors);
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
