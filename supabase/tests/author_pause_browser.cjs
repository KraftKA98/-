// ГИММИ, новый аудит, п. 588: «вторая сторона пока не может отвечать».
// Модератор ограничил продавца — у покупателя его предложение в конце списка с меткой «Недоступно», кнопки «Выбрать»
// нет; ограничение сняли — кнопка вернулась. Модератор ограничил автора — ответивший продавец видит «Автор пока не
// может отвечать», гость желания в каталоге не видит; сняли — желание снова открыто. Причина нигде не названа.
// Только локальный стенд. Снимки экрана — в папку из первого аргумента (ширина 390 и 1280, светлая и тёмная тема).
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9110), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const shots = process.argv[2] || '';
  const n = Date.now() % 100000, q = S.q;
  const buyer = S.addUser('p8b' + n), s1 = S.addUser('p8s' + n), s2 = S.addUser('p8t' + n), s3 = S.addUser('p8u' + n), author = S.addUser('p8a' + n), mod = S.addUser('p8m' + n, { moderator: true });
  const one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Велосипед городской ${n}','Семь скоростей','Велосипеды','Екатеринбург',30000,now()+interval '10 days','open'),
      (${q(author.id)},'Самокат детский ${n}','Для ребёнка шести лет','Велосипеды','Екатеринбург',9000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Починить стиральную машину ${n}','Не сливает воду','Ремонт техники','Екатеринбург',5000,now()+interval '5 days','closed');
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s3.id)}, 3800, 'Выезд сегодня' from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%';
    insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,${q(buyer.id)},${q(s3.id)},'selected',now() from public.offers where seller_id=${q(s3.id)};
    insert into public.offers (request_id,seller_id,price,description,created_at) select id, ${q(s1.id)}, 27500, 'Новый, привезём завтра', now()-interval '2 hours' from public.requests where buyer_id=${q(buyer.id)};
    insert into public.offers (request_id,seller_id,price,description,created_at) select id, ${q(s2.id)}, 24000, 'Один сезон, самовывоз', now()-interval '1 hour' from public.requests where buyer_id=${q(buyer.id)};
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 8000, 'Есть синий и красный' from public.requests where buyer_id=${q(author.id)};
    set session_replication_role=origin`);
  const wish = one(`select id from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%'`), deal = one(`select id from public.deals where seller_id=${q(s3.id)}`), wishA = one(`select id from public.requests where buyer_id=${q(author.id)}`);
  const o1 = one(`select id from public.offers where request_id=${q(wish)} and seller_id=${q(s1.id)}`), o2 = one(`select id from public.offers where request_id=${q(wish)} and seller_id=${q(s2.id)}`);
  const oA = one(`select id from public.offers where request_id=${q(wishA)}`);
  const limit = (who, on) => S.rpc(mod, 'gimmi_moderate', on ? { p_kind: 'user', p_target: who.id, p_hide: true, p_rule: 'talk', p_reason: 'Проверка 588: грубость в переписке' } : { p_kind: 'user', p_target: who.id, p_hide: false });
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const HIDE = /заблок|огранич|наруш|модерат|грубост/i;
  const room = p => p.evaluate(() => [...document.querySelectorAll('.overlay.show .g-room-row')].map(r => ({ id: r.dataset.offer, off: r.classList.contains('is-off'), tag: r.querySelector('.g-room-tag')?.textContent || '' })));
  const openSheet = async (p, id) => {
    await p.locator(`.g-room-row[data-offer="${id}"]`).click();
    await p.waitForFunction(i => document.querySelector('.overlay.show .g-room-sheet .g-room-card > .detailed-offer')?.dataset.offerId === i, id, { timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => (document.querySelector('.overlay.show .g-room-sheet .g-room-foot')?.textContent || '').trim().length > 0, null, { timeout: 15000 }).catch(() => {});
    return p.evaluate(i => { const s = document.querySelector('.overlay.show .g-room-sheet'); return { select: !!s?.querySelector('.g-room-foot [data-action="room-select"]'), foot: s?.querySelector('.g-room-foot')?.innerText.trim() || '', chip: s?.querySelector(`article.detailed-offer[data-offer-id="${i}"] .state-chip-v121`)?.textContent || '', old: document.querySelectorAll(`button[data-on-click*="selectOffer('${i}'"]`).length }; }, id);
  };
  // Escape закрывает лист продавца (не всё окно) — ждём, пока лист исчезнет.
  const shut = async p => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.overlay.show .g-room-sheet'), null, { timeout: 10000 }).catch(() => {}); };
  const login = async (who, opts = {}) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, ...opts });
    if (opts.dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch { /* ignore: тема по умолчанию */ } });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => window.gimiStatesV121?.loaded(), null, { timeout: 20000 }).catch(() => {});
    return { st, p };
  };
  const openWish = async (p, id) => {
    await p.evaluate(i => showRequest(i), id);
    await p.waitForFunction(() => document.querySelectorAll('.overlay.show .g-room-row').length === 2, null, { timeout: 20000 }).catch(() => {});
  };
  try {
    /* ---------- 1. Продавец ограничен: покупатель ---------- */
    limit(s2, true);
    let { st, p } = await login(buyer);
    await openWish(p, wish);
    await p.waitForFunction(i => document.querySelector(`.overlay.show .g-room-row[data-offer="${i}"]`)?.classList.contains('is-off'), o2, { timeout: 15000 }).catch(() => {});
    check('покупатель: в «Моих делах» желание по-прежнему зовёт выбрать (доступный продавец есть)', await p.evaluate(id => window.gimiStatesV121.wish(requests.find(r => r.id === id)).key, wish) === 'wish_choose');
    let rows = await room(p);
    check('покупатель: предложение недоступного продавца — последним, с меткой «Недоступно»', rows.length === 2 && rows[1].id === o2 && rows[1].off && rows[1].tag === 'Недоступно' && rows[0].id === o1 && !rows[0].off, rows);
    let sheet = await openSheet(p, o2);
    check('покупатель: у недоступного продавца нет «Выбрать», есть нейтральная строка', !sheet.select && /Продавец сейчас недоступен/.test(sheet.foot) && sheet.old === 0, sheet);
    check('покупатель: статус предложения — «Недоступно»', sheet.chip === 'Недоступно', sheet);
    const text = await p.evaluate(() => document.querySelector('.overlay.show .modal').innerText);
    check('покупатель: причина не названа', !HIDE.test(text), text.match(HIDE));
    if (shots) await p.screenshot({ path: `${shots}/588-buyer-off-390-light.png` });
    await shut(p);
    sheet = await openSheet(p, o1);
    check('покупатель: у доступного продавца «Выбрать продавца» на месте', sheet.select, sheet);
    await shut(p);
    // Прямой вызов выбора (старая страница в кэше): нейтральный отказ базы, сделки нет.
    const refuse = await p.evaluate(async id => { const { error } = await db.rpc('gimi_select_offer_v58', { p_offer_id: id, p_expected_price: 24000, p_expected_description: 'Один сезон, самовывоз' }); return error ? error.message : 'ok'; }, o2);
    check('выбор недоступного продавца: отказ «Продавец сейчас недоступен…», сделки нет', refuse === 'Продавец сейчас недоступен. Выбери другое предложение.' && one(`select count(*) from public.deals where request_id=${q(wish)}`) === '0', refuse);

    /* ---------- 2. Ограничение сняли: всё вернулось без перезагрузки страницы ---------- */
    limit(s2, false);
    await p.evaluate(() => refreshAll());
    await p.waitForFunction(i => { const r = document.querySelector(`.overlay.show .g-room-row[data-offer="${i}"]`); return r && !r.classList.contains('is-off'); }, o2, { timeout: 20000 }).catch(() => {});
    rows = await room(p);
    check('сняли ограничение: метки «Недоступно» нет, предложений по-прежнему два', rows.length === 2 && rows.every(r => !r.off && r.tag !== 'Недоступно'), rows);
    sheet = await openSheet(p, o2);
    check('сняли ограничение: «Выбрать продавца» вернулась', sheet.select && sheet.chip !== 'Недоступно', sheet);
    await shut(p);
    await p.evaluate(() => closeModal()); await p.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 10000 }).catch(() => {});

    /* ---------- 2а. Идёт сделка, продавец ограничен: уведомление и «Поддержка» ---------- */
    const dealBlock = async () => { await p.evaluate(() => refreshAll()); await p.evaluate(id => openDealFlow(id), deal); await S.settle(p, 2600, 500); return p.evaluate(() => { const b = document.querySelector('#dealFlowPanel .deal-next-v36 > .deal-state-v121'); return { chip: b?.querySelector('.state-chip-v121')?.textContent || '', hint: b?.querySelector('.state-hint-v121')?.textContent || '', why: b?.querySelector('.why-text-v121')?.textContent || '', support: b?.querySelector('[data-state-action-v121^="support:"]')?.textContent || '', rest: (() => { const c = document.getElementById('dealFlowPanel').cloneNode(true); for (const x of c.querySelectorAll('.deal-state-v121, [data-handover-v55]')) x.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); })() }; }); };
    const before = await dealBlock();
    check('сделка до ограничения: обычный статус, строки про вторую сторону нет', before.chip && before.chip !== 'Вторая сторона пока не может отвечать' && !before.support, before);
    await p.evaluate(() => closeModal());
    limit(s3, true);
    const off = await dealBlock();
    check('сделка, вторая сторона ограничена: «Вторая сторона пока не может отвечать», «Сделка не отменена», кнопка «Поддержка»', off.chip === 'Вторая сторона пока не может отвечать' && /Сделка не отменена/.test(off.hint) && off.support === 'Поддержка', off);
    check('сделка: причина не названа', !HIDE.test(off.chip + off.hint + off.why), off);
    // Сводку передачи сравнением не проверяем: пока одна из сторон ограничена, её и раньше закрывало прежнее правило
    // (hochu_comfort_private.access → allowed_pair), окно пишет «Не удалось загрузить сводку передачи».
    check('сделка: остальное окно сделки (этапы, условия, кнопки) — как до ограничения', off.rest === before.rest && off.rest.length > 50, { before: before.rest.slice(0, 300), off: off.rest.slice(0, 300) });
    const note = one(`select count(*)||'|'||coalesce(max(title),'')||'|'||coalesce(max(body),'') from public.notifications where recipient_id=${q(buyer.id)} and title like 'Вторая сторона сделки пока%'`);
    check('сделка: покупателю одно нейтральное уведомление со словом «Поддержку»', /^1\|Вторая сторона сделки пока не может отвечать\|/.test(note) && /Поддержку/.test(note) && !HIDE.test(note), note);
    if (shots) await p.screenshot({ path: `${shots}/588-deal-off-390-light.png` });
    await p.click('#dealFlowPanel .deal-next-v36 > .deal-state-v121 [data-state-action-v121^="support:"]'); await S.settle(p, 1500, 300);
    check('сделка: «Поддержка» открывает обращение в поддержку', await p.evaluate(() => /поддержк/i.test(document.querySelector('.overlay.show .modal')?.innerText || '')), await p.evaluate(() => (document.querySelector('.overlay.show .modal')?.innerText || '').slice(0, 200)));
    await p.evaluate(() => closeModal());
    limit(s3, false);
    const back = await dealBlock();
    check('сделка, ограничение сняли: прежний статус, уведомление «снова на связи»', back.chip === before.chip && !back.support && one(`select count(*) from public.notifications where recipient_id=${q(buyer.id)} and title = 'Вторая сторона сделки снова на связи'`) === '1', back);
    await st.ctx.close();

    /* ---------- 3. Автор ограничен: ответивший продавец и гость ---------- */
    limit(author, true);
    check('автор ограничен: желание закрыто на время, отметка паузы есть', one(`select r.status||' '||(select count(*) from gimmi_market.paused_wishes p where p.request_id=r.id) from public.requests r where r.id=${q(wishA)}`) === 'closed 1');
    ({ st, p } = await login(s1));
    await p.evaluate(() => { navigate('activity'); activityMode = 'offers'; renderActivity(); });
    await p.click(`.offer-row-v164[data-offer="${oA}"]`); // п. 502: карточка раскрывается из строки
    const chipSel = `#activityContent article.detailed-offer[data-offer-id="${oA}"] > .offer-state-v121 .state-chip-v121`;
    await p.waitForFunction(sel => /Автор пока не может отвечать/.test(document.querySelector(sel)?.textContent || ''), chipSel, { timeout: 20000 }).catch(() => {});
    const seller = await p.evaluate(sel => ({ chip: document.querySelector(sel)?.textContent || '', hint: document.querySelector(sel)?.closest('.offer-state-v121')?.title || '', page: document.querySelector(sel)?.closest('article')?.innerText || '' }), chipSel);
    check('продавец, который уже ответил: «Автор пока не может отвечать», предложение сохранено', seller.chip === 'Автор пока не может отвечать' && /предложение сохранено/i.test(seller.hint), { chip: seller.chip, hint: seller.hint });
    check('продавец: предложение осталось «в работе», причина в статусе не названа', seller.page.length > 20 && !HIDE.test(seller.chip + ' ' + seller.hint), (seller.chip + ' ' + seller.hint).match(HIDE));
    if (shots) { await p.evaluate(sel => { const c = document.querySelector(sel), y = c.getBoundingClientRect().top + scrollY - 140; scrollTo(0, y); }, chipSel); await p.screenshot({ path: `${shots}/588-seller-paused-390-light.png` }); }
    // Само желание: продавец видит «Автор пока не может отвечать», а не «Желание закрыто»; отправить новое предложение негде.
    await p.evaluate(i => showRequest(i), wishA);
    await p.waitForFunction(() => /Автор пока не может отвечать/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
    const wishPage = await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), text = (m?.innerText || '').replace(/\s+/g, ' '), at = text.indexOf('Желание закрыто'); return { paused: /Автор пока не может отвечать/.test(text), closed: at < 0 ? '' : text.slice(Math.max(0, at - 80), at + 60), send: [...(m?.querySelectorAll('button') || [])].filter(b => /Предложить|Отправить предложение/i.test(b.textContent) && !b.disabled && b.offsetParent).map(b => b.textContent.trim().slice(0, 40)) }; });
    check('продавец открывает желание на паузе: «Автор пока не может отвечать», не «Желание закрыто», кнопки «Предложить» нет', wishPage.paused && !wishPage.closed && !wishPage.send.length, wishPage);
    if (shots) await p.screenshot({ path: `${shots}/588-seller-wish-390-light.png` });
    await st.ctx.close();
    // Гость и посторонний продавец желания не видят вовсе.
    const guest = await S.openBrowser(browser, { origin });
    const g = await guest.open();
    await g.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 20000 });
    const seen = await g.evaluate(async id => { const { data } = await db.from('requests').select('id').eq('id', id); return (data || []).length; }, wishA);
    check('гость: желания ограниченного автора в каталоге нет', seen === 0, seen);
    await guest.ctx.close();

    /* ---------- 4. Сняли ограничение с автора ---------- */
    limit(author, false);
    check('автор вернулся: желание снова открыто, срок не сгорел, отметки паузы нет', one(`select r.status||' '||(r.expires_at > now()+interval '9 days')::text||' '||(select count(*) from gimmi_market.paused_wishes) from public.requests r where r.id=${q(wishA)}`) === 'open true 0');

    /* ---------- 5. Снимки экрана: 390 и 1280, светлая и тёмная тема (продавец снова ограничен) ---------- */
    if (shots) {
      limit(s2, true);
      for (const [w, dark] of [[390, true], [1280, false], [1280, true]]) {
        ({ st, p } = await login(buyer, { desktop: w > 600, dark, context: w > 600 ? { viewport: { width: w, height: 900 }, colorScheme: dark ? 'dark' : 'light' } : { colorScheme: dark ? 'dark' : 'light' } }));
        await openWish(p, wish);
        await p.waitForFunction(i => document.querySelector(`.overlay.show .g-room-row[data-offer="${i}"]`)?.classList.contains('is-off'), o2, { timeout: 15000 }).catch(() => {});
        await openSheet(p, o2);
        await p.screenshot({ path: `${shots}/588-buyer-off-${w}-${dark ? 'dark' : 'light'}.png` });
        await st.ctx.close();
      }
      limit(s2, false);
    }
  } catch (e) { failed++; console.log('FAIL исключение: ' + (e && e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `\nНе прошло проверок: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
