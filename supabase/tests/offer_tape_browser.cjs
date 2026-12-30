// Новый аудит, пп. 429, 444, 470: своё желание с 2, 12 и 30 предложениями.
// 429 — лента карточек в листе: сдвиг пальцем, стрелки, шкала цен, «Запомнить» с разницами, закрытие смахиванием вниз;
//       цена на кнопке и выбор — всегда у видимой карточки; полоса у левого края отдана жесту «назад»; данные заново не запрашиваются (уходит только прежняя отметка «просмотрено» и «в сети»).
// 444 — на телефоне лист — окно: под ним всё выключено, Tab не выходит наружу; закрыл любым способом или расширил экран — включено.
// 470 — «Сравнить» на телефоне: список с полосами, четыре условия, неизвестная доставка не побеждает, «Спросить о доставке · N».
// Жесты — в эмуляции Chromium, не на настоящем телефоне. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8985), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, buyer = S.addUser('tpb' + n), sellers = Array.from({ length: 30 }, (_, i) => S.addUser('tp' + i + 's' + n));
  const terms = t => 'Условия предложения:\n' + Object.entries(t).map(([k, v]) => k + ': ' + v).join('\n') + '\n\nРасскажу и покажу всё при встрече. ' + 'Подробности о вещи. '.repeat(40);
  const PICK = 'Самовывоз', NEW = { 'Состояние товара': 'Новое' }, USED = { 'Состояние товара': 'Б/у' };
  /* Цена, условия. Итог с доставкой: 20 000 · 22 000 · 24 000 · 26 000 · … ; у 15 000 и 16 000 доставка не названа. */
  const SPEC = [
    [29000, { ...NEW, 'Получение товара': PICK, 'Срок передачи': 'По договорённости', 'Передача или выполнение в течение дней': 4, 'Гарантия': 'Продавца', 'Гарантия, месяцев': 6 }],
    [27000, { ...USED, 'Получение товара': PICK, 'Передача или выполнение в течение дней': 7, 'Гарантия': 'Без гарантии' }],
    [15000, { ...USED, 'Получение товара': 'Доставка' }],
    [31000, { ...NEW, 'Получение товара': 'Доставка', 'Оплата доставки': 'Фиксированная стоимость', 'Стоимость доставки, ₽': 500, 'Передача или выполнение в течение дней': 2, 'Гарантия': 'Производителя', 'Гарантия, месяцев': 24 }],
    [16000, { 'Получение товара': 'Доставка', 'Оплата доставки': 'По договорённости' }],
    ...Array.from({ length: 25 }, (_, i) => [33000 + i * 1000, { ...USED, 'Получение товара': PICK }])
  ];
  const wish = (title, count) => S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},${q(title)},'Семь скоростей','Велосипеды','Екатеринбург',40000,now()+interval '20 days','open');
    ${SPEC.slice(0, count).map(([price, t], i) => `insert into public.offers (request_id,seller_id,price,description,created_at) select id, ${q(sellers[i].id)}, ${price}, ${q(terms(t))}, now() - interval '${i} minutes' from public.requests where buyer_id=${q(buyer.id)} and title=${q(title)};`).join('\n')}
    set session_replication_role=origin`);
  wish('Дюжина ' + n, 12); wish('Пара ' + n, 2); wish('Тридцать ' + n, 30);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const start = async (context, extra = {}) => {
    const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { ...context, ...extra } }), p = await st.open();
    await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 30000 }).catch(() => {});
    return { st, p };
  };
  const phone = w => ({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
  const openWish = async (p, name, rows) => {
    await p.evaluate(t => { sessionStorage.removeItem('gimmi-room-view'); showRequest(requests.find(r => r.title.startsWith(t)).id); }, name);
    await p.waitForFunction(k => document.querySelectorAll('.g-room-row').length === k, rows, { timeout: 20000 });
  };
  /* Дать браузеру закончить: лента стоит и все анимации листа сыграли. */
  const calm = p => p.evaluate(async () => { let same = 0, last = ''; for (let i = 0; i < 300 && same < 20; i++) { await new Promise(requestAnimationFrame); const s = document.querySelector('.g-room-strip'), now = [s?.scrollLeft, document.querySelector('.g-room-slide.is-now')?.scrollTop, innerWidth, !!s, document.querySelector('.g-room-sheet')?.style.transform].join(); same = now === last ? same + 1 : 0; last = now; } });
  const priceOf = (p, price) => p.evaluate(v => document.querySelector(`.g-room-row[data-offer="${offers.find(o => Number(o.price) === v && [...document.querySelectorAll('.g-room-row')].some(r => r.dataset.offer === o.id)).id}"]`).dataset.offer, price);
  const openOffer = async (p, price) => { const id = await priceOf(p, price); await p.evaluate(i => { const row = document.querySelector(`.g-room-row[data-offer="${i}"]`); row.focus(); row.click(); }, id); await rest(p); return id; };
  /* Лента стоит и тяжёлая часть карточки уже у видимого предложения. */
  const rest = p => p.waitForFunction(() => { const s = document.querySelector('.g-room-strip'), now = document.querySelector('.g-room-slide.is-now'); return s && now && now.querySelector('.g-room-card > [data-offer-id]')?.dataset.offerId === now.dataset.slide && !document.querySelector('.g-room-sheet').getAnimations().some(a => a.playState === 'running') && (getComputedStyle(s).overflowX === 'visible' || !s.clientWidth || Math.abs(s.scrollLeft % s.clientWidth) < 1.5); }, null, { timeout: 8000 }).then(() => calm(p));
  const state = p => p.evaluate(() => { const x = s => document.querySelector(s), t = e => e?.textContent.replace(/\s+/g, ' ').trim(), now = x('.g-room-slide.is-now'); if (!now) return null;
    return { title: t(x('#gRoomSheetTitle')), cost: t(now.querySelector('.g-room-cost')), pick: t(x('.g-room-pick')), same: x('.g-room-pick').dataset.offer === now.dataset.slide && now.querySelector('.g-room-send').dataset.offer === now.dataset.slide, scale: x('.g-room-scale').getAttribute('aria-valuetext').replace(/\s+/g, ' '), drop: Number(x('.g-room-scale').style.getPropertyValue('--at')),
      diff: [...now.querySelectorAll('.g-room-diff li')].map(t), kept: t(now.querySelector('p.g-room-diff')) || '', live: document.querySelectorAll('.g-room-slide:not([inert])').length, top: now.scrollTop }; });
  const under = p => p.evaluate(() => { const sheet = document.querySelector('.g-room-sheet'); return { role: sheet?.getAttribute('role'), modal: sheet?.getAttribute('aria-modal'), name: document.getElementById(sheet?.getAttribute('aria-labelledby'))?.textContent, inert: [...document.querySelectorAll('#modal [inert]')].filter(e => !e.closest('.g-room-pane')).length,
    alive: [...document.querySelectorAll('#modal :is(button, a[href], input, select, textarea, [tabindex="0"])')].filter(e => !e.closest('.g-room-pane') && !e.closest('[inert]') && e.offsetParent).length, focus: document.activeElement?.dataset?.offer || '' }; });
  const drag = async (p, from, to, steps = 8) => { // касание пальцем: события идут через браузер, как с экрана
    const c = await p.context().newCDPSession(p), at = k => [{ x: from[0] + (to[0] - from[0]) * k, y: from[1] + (to[1] - from[1]) * k }];
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= steps; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / steps) }); await p.evaluate(() => new Promise(requestAnimationFrame)); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach(); };
  try {
    /* ===== Телефон 390, 12 предложений ===== */
    {
      const { st, p } = await start(phone(390)), calls = [];
      await openWish(p, 'Дюжина', 12); await calm(p);
      const id29 = await openOffer(p, 29000); await calm(p);
      p.on('request', r => { const path = r.url().split('/v1/')[1] || ''; if (/^object\/sign|^(offers|messages|offer_images|requests|profiles)\b|for_requests|reputation/.test(path)) calls.push(r.method() + ' ' + path.slice(0, 120)); });
      const a = await state(p);
      check('429: лист открыт на своём предложении: «4 из 12», «Выбрать за 29 000 ₽», шкала говорит цену и номер', /4 из 12$/.test(a.title) && a.pick === 'Выбрать за 29 000 ₽' && a.same && /^29 000 ₽, .+, 4 из 12$/.test(a.scale) && a.live === 1, a);
      const u = await under(p);
      check('444: лист — окно с именем продавца, под ним ни одной живой кнопки', u.role === 'dialog' && u.modal === 'true' && /\S+, 4 из 12$/.test(u.name) && u.inert > 0 && u.alive === 0, u);
      const out = [];
      for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); const w = await p.evaluate(() => { const e = document.activeElement; return e.closest('.g-room-pane') ? '' : e.tagName + '.' + e.className; }); if (w) out.push(w); }
      check('444: 40 нажатий Tab — ни одного мимо карточки', !out.length, out.slice(0, 5));
      await p.click('.g-room-keep');
      const kept = await state(p);
      check('429: «Запомнить» закрепляет предложение', /Запомнено/.test(kept.kept) && await p.getAttribute('.g-room-keep', 'aria-pressed') === 'true', kept);
      await drag(p, [320, 520], [70, 524]); await rest(p);
      const b = await state(p);
      check('429: сдвиг пальцем влево — следующее по цене; кнопка, шкала и переписка — его', /5 из 12$/.test(b.title) && b.pick === 'Выбрать за 31 500 ₽' && b.same && b.live === 1 && b.drop > a.drop, b);
      check('429: у остальных — разница с запомненным: дороже, раньше, гарантия дольше', b.diff.join('; ') === 'на 2 500 ₽ дороже; на 2 дня раньше; гарантия на 18 мес. дольше', b.diff);
      await drag(p, [70, 520], [330, 524]); await rest(p);
      check('429: сдвиг вправо возвращает назад', /4 из 12$/.test((await state(p)).title), await state(p));
      await drag(p, [8, 520], [300, 522]); await calm(p);
      check('429: сдвиг от левого края (первые 24 px) ленту не листает — он для жеста «назад»', /4 из 12$/.test((await state(p))?.title || ''), await state(p));
      await drag(p, [200, 640], [204, 300]); await calm(p);
      const v = await state(p);
      check('429: вертикальная прокрутка внутри карточки работает и ленту не сдвигает', v.top > 100 && /4 из 12$/.test(v.title), v);
      await drag(p, [200, 400], [203, 620]); await calm(p);
      check('429: движение вниз на прокрученной карточке листает её, а не закрывает лист', !!(await state(p)), 'лист закрылся');
      await p.evaluate(() => { document.querySelector('.is-now').scrollTop = 0; });
      await p.click('[data-action="room-step"][data-step="1"]'); await rest(p);
      const viaBtn = (await state(p)).title;
      await p.focus('.g-room-scale'); await p.keyboard.press('ArrowLeft'); await rest(p);
      const viaKey = (await state(p)).title;
      check('429: замена жесту — кнопки «предыдущее/следующее» и стрелки клавиатуры', /5 из 12$/.test(viaBtn) && /4 из 12$/.test(viaKey), { viaBtn, viaKey });
      await p.focus('#gRoomText'); await p.keyboard.type('аб'); await p.keyboard.press('ArrowLeft'); await calm(p);
      check('429: в поле ответа стрелка двигает курсор, а не ленту', /4 из 12$/.test((await state(p)).title), await state(p));
      const box = await p.evaluate(() => { const r = document.querySelector('.g-room-scale').getBoundingClientRect(); return [r.left, r.top + r.height - 16, r.right]; });
      await drag(p, [box[0] + 60, box[1]], [box[2] - 6, box[1]], 12); await rest(p);
      const far = await state(p);
      check('429: по шкале можно вести пальцем — доехали до самого дорогого', /12 из 12$/.test(far.title) && far.drop === 1 && far.same, far);
      await p.focus('.g-room-scale'); await p.keyboard.press('Home'); await rest(p);
      check('429: Home на шкале — самое дешёвое; доставка не названа — сказано рядом с ценой', /1 из 12$/.test((await state(p)).title) && /доставк/.test(await p.textContent('.is-now .g-room-note')), await state(p));
      check('429: листание не запрашивает заново предложения, переписку и ссылки на фото', !calls.length, calls.slice(0, 5));
      await drag(p, [200, 150], [205, 620], 10);
      await p.waitForFunction(() => !document.querySelector('.g-room-sheet'), null, { timeout: 3000 }).catch(() => {});
      const id15 = await priceOf(p, 15000), closed = await under(p);
      check('429, 444: смахнули вниз — лист закрыт, фон включён, выделение на строке этого продавца', !closed.role && closed.inert === 0 && closed.focus === id15, { closed, id15 });
      check('429: метка «Запомнено» — в списке у того же предложения', /Запомнено/.test(await p.textContent(`.g-room-row[data-offer="${id29}"]`)));
      for (const [how, act] of [['Escape', () => p.keyboard.press('Escape')], ['крестик', () => p.click('.g-room-x')], ['затемнение', () => p.mouse.click(200, 20)]]) {
        await openOffer(p, 27000); await act(); await calm(p);
        const c = await under(p); check(`444: закрыл (${how}) — фон снова работает`, !c.role && c.inert === 0 && c.alive > 5, c);
      }
      await openOffer(p, 27000); await p.setViewportSize({ width: 1280, height: 844 }); await calm(p);
      const wide = await under(p), wideAt = await state(p);
      await p.setViewportSize({ width: 390, height: 844 }); await calm(p);
      const slim = await under(p), slimAt = await state(p);
      check('444: стало широко (список и продавец рядом) — фон включён, лист не окно; обратно — снова окно, продавец тот же', wide.role === 'region' && !wide.modal && wide.inert === 0 && slim.role === 'dialog' && slim.alive === 0 && wideAt.title === slimAt.title && slimAt.same, { wide, slim, wideAt, slimAt });
      await p.keyboard.press('Escape');

      /* 470 */
      await p.click('.g-room-seg-b[data-view="cmp"]');
      const bars = () => p.evaluate(() => [...document.querySelectorAll('.g-room-line')].map(l => ({ price: Number(offers.find(o => o.id === l.dataset.offer).price), val: l.querySelector('.g-room-val').textContent.replace(/\s+/g, ' ').trim(), best: l.classList.contains('is-best'), part: Number(l.querySelector('.g-room-fill').style.getPropertyValue('--part')), text: l.innerText.replace(/\s+/g, ' ') })));
      const s = await bars();
      check('470: список вместо таблицы — все 12, по итогу, полоса — доля бюджета 40 000 ₽', s.length === 12 && !await p.$('.g-room-table') && s.slice(0, 3).map(x => x.price).join() === '27000,29000,31000' && s[0].part === 0.675 && /31 500 ₽/.test(s[2].val), s);
      check('470, 897: 27 000 ₽ — первый известный итог; неизвестная доставка — «от 15 000 ₽», стоит в конце; метки победителя нет ни у кого', s[0].price === 27000 && !s.some(x => x.best) && s.slice(-2).map(x => x.val).join() === 'от 15 000 ₽,от 16 000 ₽', s);
      const moved = await p.evaluate(async () => { document.querySelector('[data-by="time"]').click(); return document.querySelectorAll('.g-room-lines li').length && [...document.querySelectorAll('.g-room-lines li')].filter(l => l.getAnimations().length).length; });
      const t = await bars();
      check('470: «Срок» — строки едут на новые места; первым 2 дня, у неназванного срока — «не указан»', moved > 0 && t[0].best && t[0].price === 31000 && /2 дн\./.test(t[0].val) && t.at(-1).val === 'не указан', { moved, t: t.slice(0, 4) });
      await p.click('[data-by="warranty"]'); const g = await bars();
      check('470: «Гарантия» — 24 мес. впереди; «без гарантии» названо своим именем', g[0].best && /24 мес\./.test(g[0].val) && g.find(x => x.price === 27000).val === 'без гарантии', g.slice(0, 4));
      await p.click('[data-by="rate"]'); const rate = await bars();
      check('470: «Оценка» — отзывов нет ни у кого, лучшего нет', !rate.some(x => x.best) && rate.every(x => x.val === 'пока нет') && await p.getAttribute('[data-by="rate"]', 'aria-pressed') === 'true', rate.slice(0, 3));
      await p.click('[data-by="sum"]');
      await p.waitForSelector('[data-action="room-ask-all"]', { timeout: 10000 });
      check('470: внизу «Спросить о доставке · 2»', (await p.textContent('[data-action="room-ask-all"]')).trim() === 'Спросить о доставке · 2', await p.textContent('.g-room-asks'));
      const count = () => Number(S.admin(`select count(*) from public.messages m join public.offers o on o.id=m.offer_id join public.requests r on r.id=o.request_id where r.buyer_id=${q(buyer.id)} and m.sender_id=${q(buyer.id)} and m.body like '%стоимость доставки%'`).trim());
      await p.click('[data-action="room-ask-all"]'); await p.waitForSelector('dialog.g-ask');
      const text = await p.textContent('dialog.g-ask'); await p.keyboard.press('Escape'); await calm(p);
      check('470: текст вопроса виден до отправки; отмена ничего не отправляет', /стоимость доставки/.test(text) && /2 продавцам/.test(text) && count() === 0, { text, sent: count() });
      await p.click('[data-action="room-ask-all"]'); await p.click('dialog.g-ask button[value="ok"]');
      await p.waitForFunction(() => !document.querySelector('[data-action="room-ask-all"]'), null, { timeout: 15000 }).catch(() => {});
      const asked = S.admin(`select string_agg(o.price::int::text, ',' order by o.price) from public.messages m join public.offers o on o.id=m.offer_id join public.requests r on r.id=o.request_id where r.buyer_id=${q(buyer.id)} and m.sender_id=${q(buyer.id)} and m.body like '%стоимость доставки%'`).trim();
      check('470: вопрос ушёл ровно тем двоим, второй раз спросить не предлагаем', asked === '15000,16000' && !await p.$('[data-action="room-ask-all"]'), asked);
      await p.evaluate(() => { const l = document.querySelector('.g-room-line'); l.focus(); l.click(); }); await rest(p); await p.keyboard.press('Escape'); await calm(p);
      check('444: из «Сравнить» — выделение возвращается на ту же строку', await p.evaluate(() => document.activeElement === document.querySelector('.g-room-line')));
      check('нет ошибок страницы (390)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    /* ===== 320 px, «меньше движения», 2 и 30 предложений ===== */
    for (const [w, name, rows] of [[320, 'Пара', 2], [320, 'Тридцать', 30], [390, 'Тридцать', 30], [390, 'Пара', 2]]) {
      const { st, p } = await start(phone(w), { reducedMotion: 'reduce' });
      await openWish(p, name, rows); await openOffer(p, 27000);
      await p.click('[data-action="room-step"][data-step="1"]'); await rest(p);
      const at = await state(p), fit = await p.evaluate(() => [...document.querySelectorAll('.g-room-ph, .g-room-foot, .g-room-scale, .g-room-slide.is-now, .g-room-pick')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className));
      check(`${w} px, ${rows}: лента листается без анимации, шапка и низ помещаются`, at.pick === 'Выбрать за 29 000 ₽' && at.same && !fit.length, { at, fit });
      await p.click('.g-room-x'); await p.click('.g-room-seg-b[data-view="cmp"]');
      const seen = {};
      for (const by of ['time', 'warranty', 'rate', 'sum']) { await p.click(`[data-by="${by}"]`); seen[by] = await p.evaluate(() => ({ n: document.querySelectorAll('.g-room-line').length, moving: [...document.querySelectorAll('.g-room-lines li')].filter(l => l.getAnimations().length).length, wide: [...document.querySelectorAll('.g-room-cmp, .g-room-cmp > .g-room-seg, .g-room-line')].filter(e => e.scrollWidth > e.clientWidth + 1).length, h: Math.max(...[...document.querySelectorAll('.g-room-line')].map(e => e.offsetHeight)) })); }
      check(`${w} px, ${rows}: все четыре условия, без анимации и обрезки, строка не выше 96 px`, Object.values(seen).every(x => x.n === rows && !x.moving && !x.wide && x.h <= 96), seen);
      const winners = await p.evaluate(() => [...document.querySelectorAll('.g-room-line.is-best')].map(l => Number(offers.find(o => o.id === l.dataset.offer).price)));
      check(`897 · ${w} px, ${rows}: метка только при всех известных итогах и единственном победителе`, JSON.stringify(winners) === JSON.stringify(rows === 2 ? [27000] : []), winners);

      check(`нет ошибок страницы (${w}, ${rows})`, st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    /* ===== Компьютер ===== */
    {
      const { st, p } = await start({ viewport: { width: 1440, height: 900 } });
      await openWish(p, 'Дюжина', 12); await openOffer(p, 27000);
      const u = await under(p), a = await state(p);
      await p.click('.g-room-keep'); await p.keyboard.press('ArrowRight'); await rest(p);
      const b = await state(p), one = await p.evaluate(() => [...document.querySelectorAll('.g-room-slide')].filter(e => e.offsetParent).length);
      check('компьютер: список рядом живой, лист — не окно; стрелка листает, разница с запомненным видна', u.role === 'region' && !u.modal && u.inert === 0 && u.alive > 5 && /3 из 12$/.test(a.title) && /4 из 12$/.test(b.title) && b.same && one === 1 && /на 2 000 ₽ дороже; на 3 дня раньше/.test(b.diff.join('; ')), { u, a, b, one });
      check('компьютер: в списке отмечена строка видимого предложения', await p.evaluate(() => document.querySelector('.g-room-row[aria-expanded="true"]')?.dataset.offer === document.querySelector('.g-room-slide.is-now').dataset.slide));
      await p.click('.g-room-x'); await p.click('.g-room-seg-b[data-view="cmp"]');
      check('компьютер: «Сравнить» — прежняя таблица', !!await p.$('.g-room-table') && !await p.$('.g-room-line'));
      check('нет ошибок страницы (компьютер)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
  } catch (e) { console.log('FAIL исключение ' + (e.stack || e)); failed++; }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `offer_tape: ${failed} FAIL` : 'offer_tape: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
