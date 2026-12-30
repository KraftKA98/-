// ГИММИ 164.3.118 (аудит 164.3.117) на закрытом стенде, Chromium: своё желание на телефоне (пп. 750, 751, 778, 779), торги в рамке
// (760, 762), быстрые ответы продавца (777), вкладки чатов (754), форма обмена и торги — в «Ещё действия».
// Запуск: STAND_DB=gimi_ci node supabase/tests/audit117_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8764), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const wish = (who, title, category = 'Электроника') => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, '', ${q(category)}, 'Екатеринбург', 60000) returning id`).trim(); };
const offer = (who, w, price, text) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(who.id)}, ${price}, ${q(text)}) returning id`).trim(); };
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const M = '.overlay.show #modal';
const text = (page, sel = M) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('qb' + n), s1 = S.addUser('qs' + n), s2 = S.addUser('qt' + n), errors = [];
    S.admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[buyer, s1, s2].map(u => q(u.id)).join()})`);
    const busy = wish(buyer, 'Холодильник двухкамерный с нижней морозильной камерой ' + n), quiet = wish(buyer, 'Настольная лампа ' + n), trade = wish(buyer, 'Монитор для работы ' + n);
    S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: trade, p_hours: 24, p_min_step: 500 });
    offer(s1, busy, 55000, 'Новый, запечатан'); offer(s2, busy, 52000, 'Есть');
    S.admin('select gimmi_outbox.drain()');
    const open = async (who, width) => {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: width > 700, context: { viewport: { width, height: width > 700 ? 900 : 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }) } }), page = await st.open();
      page.on('pageerror', e => errors.push(e.message));
      await until(page, () => typeof requests !== 'undefined' && requestsReadyV138 && !!user && !!profile, null, 30000);
      return page;
    };
    const show = async (page, id) => { await page.evaluate(x => showRequest(x), id); await until(page, () => !!document.querySelector('.overlay.show #modal .next-step-v58')); await S.settle(page, 4000, 900); };

    console.log('— своё желание с предложениями');
    for (const width of [320, 390]) {
      const page = await open(buyer, width); await show(page, busy);
      check(`${width}: полоса внизу — предложения, сравнение, вопрос всем`, await until(page, () => /Предложения\s2.*Сравнить.*Спросить всех/s.test(document.querySelector('.wown-v164')?.innerText || '')), await text(page, '.wown-v164'));
      const at = await page.evaluate(() => { const m = document.querySelector('.overlay.show #modal'), top = s => document.querySelector(s)?.getBoundingClientRect().top; return { inside: [...document.querySelectorAll('.wown-v164 > .btn')].every(b => b.getBoundingClientRect().right <= innerWidth - 12), fits: m.scrollWidth <= m.clientWidth + 1, row: top('.g-room-row'), budget: top('.request-price-v49'), edit: top('.wedit-v164'), cut: [...document.querySelectorAll('.wown-v164 > .btn')].filter(b => b.scrollWidth > b.clientWidth + 1).length }; });
      check(`${width}: первое предложение на первом экране, бюджет — после предложений, «Редактировать» видно`, at.row < 760 && at.budget > at.row && at.edit < at.row, at);
      check(`${width}: окно не шире экрана, подписи кнопок не обрезаны`, at.fits && at.inside && at.cut === 0, at);
      if (width === 390) {
        await page.click('.wown-v164 [data-action="own-compare"]');
        check('«Сравнить» открывает сравнение', await until(page, () => document.querySelector('.overlay.show [data-action="room-view"][data-view="cmp"]')?.getAttribute('aria-pressed') === 'true'));
      }
      await page.context().close();
    }
    {
      const page = await open(buyer, 1280); await show(page, busy);
      check('1280: нижней полосы нет, «Редактировать» — у бюджета', await page.evaluate(() => !document.querySelector('.wown-v164')?.checkVisibility() && !!document.querySelector('.request-price-v49 .wedit-v164')));
      await page.context().close();
    }

    console.log('— пока ответов нет');
    for (const who of [s1, s2]) S.rpc(who, 'gimmi_wish_track_v151', { p_request: quiet, p_kind: 'open' });
    {
      const page = await open(buyer, 390); await show(page, quiet);
      check('рамка говорит, сколько продавцов открыли желание', await until(page, () => /Открыли: 2 продавца/.test(document.querySelector('.next-step-v58')?.innerText || '')), await text(page, '.next-step-v58'));
      const more = await page.evaluate(() => { const box = document.querySelector('.more-v72'); box.open = true; return box.innerText; });
      check('«Торги» и «Сдать старый в зачёт» — в «Ещё действия»', /Включить торги/.test(more) && /Сдать старый в зачёт/.test(more), more);
      await page.click('.more-v72 [data-action="trade-edit"]');
      check('форма обмена открывается там же', await until(page, () => !!document.querySelector('.more-v72 [data-trade-form]')?.checkVisibility()));
      await page.context().close();
    }

    console.log('— торги в рамке');
    offer(s1, trade, 50000, 'Первый'); offer(s2, trade, 45000, 'Второй');
    for (const [name, who, re] of [['автор', buyer, /Идут торги.*Лучшая цена — 45\s000 ₽\. Выбор продавца — после них/s], ['лидер', s2, /Твоя цена лучшая/], ['перебитый', s1, /Цену перебили.*Снизить цену/s]]) {
      const page = await open(who, 390); await show(page, trade);
      const lower = S.wishActionCandidates('aside.next-step-v58 [data-state-action-v121^="lower:"]').join(', ');
      check(`${name}: ${re.source.slice(0, 40)}`, await until(page, ([src, lower, needsLower]) => {
        const state = document.querySelector('.next-step-v58')?.innerText || '';
        // 883: текст рамки остаётся, но видимая кнопка может быть в нижней полосе.
        const actions = [...document.querySelectorAll(lower)].filter(b => !b.hidden && !!b.offsetParent).map(b => b.innerText.trim());
        return new RegExp(src, 's').test([state, ...actions].join(' ')) && (!needsLower || actions.length === 1 && actions[0] === 'Снизить цену');
      }, [re.source, lower, name === 'перебитый']), [await text(page, '.next-step-v58'), await page.locator(S.wishAction('aside.next-step-v58 [data-state-action-v121^="lower:"]')).allTextContents()]);
      if (who === buyer) check('во время торгов закрытая правка места под названием не занимает', await page.evaluate(() => !document.querySelector('p > .wedit-v164')));
      await page.context().close();
    }

    console.log('— быстрые ответы продавца');
    {
      const page = await open(s1, 390); await page.evaluate(id => openOffer(id), quiet);
      const ready = await until(page, () => document.querySelectorAll('.overlay.show [data-action="offer-quick"]').length >= 8);
      check('три строки: доставка, когда, гарантия', ready && /Доставка.*Когда.*Гарантия/s.test(await text(page)), (await text(page)).slice(0, 400));
      await page.context().close();
    }

    console.log('— чаты');
    {
      const page = await open(buyer, 390); await page.evaluate(() => navigate('inbox'));
      check('личных чатов нет — раздел открыт на «По предложениям»', await until(page, () => document.getElementById('offerTabV237').classList.contains('active') && document.querySelectorAll('#chatList .inbox-list-v158 > *').length > 0));
      await page.context().close();
    }

    console.log('— срок вышел, а предложения есть');
    S.admin(`set session_replication_role = replica; update public.requests set expires_at = now() - interval '1 day', expired_at = now(), status = 'closed' where id = ${q(busy)}`);
    {
      const page = await open(buyer, 390); await page.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); });
      check('желание первым в активных, а не в архиве', await until(page, id => document.querySelector('#activityContent [data-action="wish-row"]')?.dataset.id === id, busy), await text(page, '#activityContent'));
      await page.context().close();
    }
    check('ошибок страницы нет', errors.length === 0, errors);
  } catch (e) { failed++; console.log('FAIL  исключение: ' + String(e.stack || e).slice(0, 700)); }
  await browser.close(); server.close?.();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
