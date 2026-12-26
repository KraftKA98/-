// ГИММИ 151 (CL-056): сквозная проверка основных сценариев на изолированном стенде (stand.cjs, локальная база).
// Регистрация, вход/выход, создание желания, предложение продавца, чат, уведомления, выбор продавца (сделка),
// права доступа (RLS), административная панель, мобильная и компьютерная версии, ошибки консоли, горизонтальная прокрутка.
// Браузеры: chromium всегда; webkit и firefox — если установлены (в CI ставятся все три; REQUIRE_ALL_BROWSERS=1 — обязательно).
// Запуск: STAND_DB=gimi_full STAND_PORT=8790 node supabase/tests/core_v151_browser.cjs [папка скриншотов]
const pw = require('playwright');
const S = require('./stand.cjs');
const fs = require('fs');
const PORT = +(process.env.STAND_PORT || 8790), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const failures = [];
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; failures.push(name); console.log('FAIL  ' + name + (extra ? ' — ' + String(extra).slice(0, 300) : '')); } };
const sqlOk = (name, fn) => { try { fn(); ok(true, name); } catch (e) { ok(false, name, e.message); } };
const sqlDenied = (name, fn) => { try { fn(); ok(false, name, 'запрос прошёл, а должен быть отклонён'); } catch (e) { ok(/permission|denied|violates row-level|authorization|42501|not allowed|запрещ/i.test(e.message + (e.code || '')), name, e.message); } };
const hscroll = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// Для диагностики: элементы, выходящие за правый край окна (самые глубокие), с классами и шириной.
const overflowers = page => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; for (const el of document.querySelectorAll('body *')) { const r = el.getBoundingClientRect(); if (r.width && r.right > W + 0.5 && getComputedStyle(el).position !== 'fixed' && ![...el.children].some(c => c.getBoundingClientRect().right > W + 0.5)) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${[...el.classList].slice(0, 3).join('.')} right=${Math.round(r.right)} w=${Math.round(r.width)}`); } return out.slice(0, 6).join(' ; '); });

(async () => {
  const server = await S.serve(PORT);
  const stamp = Date.now().toString(36);
  const buyer = S.addUser('buyer' + stamp), seller = S.addUser('seller' + stamp), other = S.addUser('other' + stamp), mod = S.addUser('mod' + stamp, { moderator: true });

  // ---------- Права доступа (RLS) на уровне базы ----------
  console.log('=== Права доступа ===');
  let wishId = null, offerId = null;
  sqlOk('покупатель создаёт желание', () => { wishId = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Смартфон для проверки ядра', 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 50000) returning id`); });
  sqlDenied('гость не может создать желание', () => S.runAs(null, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Гостевое желание', '', 'Телефоны и аксессуары', 'Екатеринбург', 1000) returning id`));
  sqlDenied('нельзя создать желание от чужого имени', () => S.runAs(other, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Чужое желание', '', 'Телефоны и аксессуары', 'Екатеринбург', 1000) returning id`));
  // Прямого UPDATE у пользователей нет (правка — через RPC с проверками); допустим и отказ, и 0 изменённых строк.
  sqlOk('чужой пользователь не может изменить желание', () => { let n = '0'; try { n = S.runAs(other, `with u as (update public.requests set title='Взлом' where id=${S.q(wishId)} returning 1) select count(*) from u`); } catch (e) { if (!/permission|denied/i.test(e.message)) throw e; } if (n !== '0') throw Error('изменено строк: ' + n); });
  sqlOk('продавец отправляет предложение', () => { offerId = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${S.q(wishId)}, ${S.q(seller.id)}, 48000, 'Новый, с гарантией 12 мес.') returning id`); });
  sqlDenied('покупатель не может откликнуться на своё желание', () => S.runAs(buyer, `insert into public.offers (request_id, seller_id, price, description) values (${S.q(wishId)}, ${S.q(buyer.id)}, 1000, 'Сам себе') returning id`));
  sqlOk('продавец пишет в чат предложения', () => S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${S.q(offerId)}, ${S.q(seller.id)}, 'Здравствуйте! Есть в наличии.') returning id`));
  sqlOk('посторонний не видит переписку', () => { const n = S.runAs(other, `select count(*) from public.messages where offer_id=${S.q(offerId)}`); if (n !== '0') throw Error('видно сообщений: ' + n); });
  sqlOk('посторонний не видит чужие уведомления', () => { const n = S.runAs(other, `select count(*) from public.notifications where recipient_id=${S.q(buyer.id)}`); if (n !== '0') throw Error('видно: ' + n); });
  sqlOk('покупатель получил уведомление о предложении', () => { const n = S.runAs(buyer, `select count(*) from public.notifications where recipient_id=${S.q(buyer.id)}`); if (+n < 1) throw Error('уведомлений: ' + n); });
  sqlOk('гость не видит сделки', () => { let n = '0'; try { n = S.runAs(null, 'select count(*) from public.deals'); } catch (e) { if (!/permission|denied/i.test(e.message)) throw e; } if (n !== '0') throw Error('видно: ' + n); });

  // ---------- Браузеры ----------
  const kinds = [['chromium', pw.chromium], ['webkit', pw.webkit], ['firefox', pw.firefox]];
  for (const [kind, type] of kinds) {
    let browser;
    try { browser = await type.launch(); } catch (e) {
      if (process.env.REQUIRE_ALL_BROWSERS === '1' || kind === 'chromium') ok(false, `${kind}: запуск браузера`, e.message.split('\n')[0]);
      else console.log(`skip  ${kind}: не установлен в этой среде`);
      continue;
    }
    const sizes = kind === 'chromium' ? [['360', { viewport: { width: 360, height: 760 } }], ['390', null], ['1280', { viewport: { width: 1280, height: 860 } }]] : [['390', { viewport: { width: 390, height: 844 } }], ['1280', { viewport: { width: 1280, height: 860 } }]];
    for (const [label, ctxOpts] of sizes) {
      const desktop = label === '1280';
      // WebKit и Firefox не поддерживают разрешения буфера обмена из стенда; Firefox — режим isMobile.
      const ctxOver = { ...(ctxOpts || {}), ...(kind !== 'chromium' ? { permissions: [] } : {}), ...(kind === 'firefox' ? { isMobile: false, hasTouch: false } : {}) };
      console.log(`=== ${kind} · ${label} ===`);
      // Гость
      const g = await S.openBrowser(browser, { desktop, origin: ORIGIN, context: ctxOver });
      const gp = await g.open();
      ok(await gp.locator('body').isVisible(), `${kind} ${label}: главная открывается гостю`);
      { const h = await hscroll(gp); ok(h <= 1, `${kind} ${label}: нет горизонтальной прокрутки (гость)`, h + ' px: ' + (h > 1 ? await overflowers(gp) : '')); }
      ok(/ГИММИ/.test(await gp.title() + await gp.locator('body').innerText()), `${kind} ${label}: название площадки на странице`);
      if (kind === 'chromium' && label === '390') {
        // Регистрация и вход через клиент сайта (стенд эмулирует Supabase Auth)
        const email = 'reg' + stamp + '@test.local';
        const reg = await gp.evaluate(async e => { const r = await db.auth.signUp({ email: e, password: 'Stand-Pass-151!' }); return r.error ? r.error.message : 'ok'; }, email);
        ok(reg === 'ok', 'регистрация через клиент сайта', reg);
        await gp.evaluate(() => db.auth.signOut()).catch(() => {});
        const login = await gp.evaluate(async e => { const r = await db.auth.signInWithPassword({ email: e, password: 'Stand-Pass-151!' }); if (r.error) return r.error.message; await refreshAll(); return user ? 'ok' : 'нет пользователя'; }, email);
        ok(login === 'ok', 'вход по паролю, refreshAll без ошибок', login);
        const out = await gp.evaluate(async () => { await signOut(); return user === null ? 'ok' : 'пользователь остался'; }).catch(e => e.message);
        ok(out === 'ok', 'выход из аккаунта', out);
      }
      ok(!g.pageErrors.length, `${kind} ${label}: нет ошибок JS у гостя`, g.pageErrors.join(' || '));
      await g.ctx.close();

      // Покупатель
      const b = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer, context: ctxOver });
      const bp = await b.open();
      ok(await bp.evaluate(() => !!user), `${kind} ${label}: покупатель вошёл`);
      const seen = await bp.evaluate(async id => { await refreshAll(); return requests.some(r => r.id === id); }, wishId);
      ok(seen, `${kind} ${label}: своё желание загружено`);
      await bp.evaluate(id => showRequest(id), wishId); await S.settle(bp, 1500, 500);
      const modalText = await bp.locator('#modal').innerText().catch(() => '');
      ok(/Смартфон для проверки ядра/.test(modalText), `${kind} ${label}: карточка желания открывается`);
      ok(/48[\s ]?000/.test(modalText), `${kind} ${label}: предложение продавца видно в карточке`, modalText.slice(0, 200));
      if (SHOTS && kind === 'chromium') await bp.screenshot({ path: `${SHOTS}/core-wish-${label}.png` });
      await bp.evaluate(() => closeModal());
      /* новый аудит, пп. 454, 462: желание открыто, сообщение продавца показано в листе — его уведомление прочитано, остальные на месте */
      const box = await bp.evaluate(async () => { await loadNotifications(); return { all: notifications.length, message: notifications.filter(n => n.title === 'Новое сообщение' && !n.read_at).length }; });
      ok(box.all >= 1, `${kind} ${label}: уведомления загружаются (всего ${box.all})`);
      if (desktop) ok(box.message === 0, `${kind} ${label}: показанное сообщение отмечено прочитанным`, JSON.stringify(box)); // на телефоне сообщение видно только в открытом листе
      await bp.evaluate(id => openChat(id), offerId); await S.settle(bp, 1500, 500);
      const chat = await bp.locator('#modal').innerText().catch(() => '');
      ok(/Есть в наличии/.test(chat), `${kind} ${label}: чат открывается, сообщение продавца видно`);
      await bp.evaluate(() => closeModal());
      for (const pageName of ['catalog', 'activity', 'profile']) {
        await bp.evaluate(p => navigate(p), pageName).catch(() => {}); await S.settle(bp, 700);
        { const h = await hscroll(bp); ok(h <= 1, `${kind} ${label}: нет горизонтальной прокрутки (${pageName})`, h + ' px: ' + (h > 1 ? await overflowers(bp) : '')); }
      }
      ok(!b.pageErrors.length, `${kind} ${label}: нет ошибок JS у покупателя`, b.pageErrors.join(' || '));
      await b.ctx.close();
    }
    if (kind === 'chromium') {
      // Выбор продавца → сделка (один раз, телефон)
      const b = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
      const bp = await b.open();
      await bp.evaluate(async () => { await refreshAll(); });
      // Тот же вызов, что делает selectOffer после подтверждения (gimi_select_offer_v58 с ожидаемой ценой и условиями).
      const sel = await bp.evaluate(async id => { await refreshAll(); const o = offers.find(z => z.id === id); const x = { price: o.price, description: o.description }; const { error } = await db.rpc('gimi_select_offer_v58', { p_offer_id: id, p_expected_price: x.price, p_expected_description: x.description }); if (error) return 'ошибка: ' + error.message; await refreshAll(); return deals.map(d => d.status).join(','); }, offerId).catch(e => 'ошибка: ' + e.message);
      const st = S.admin(`select coalesce(string_agg(status, ','), '') from public.deals where offer_id=${S.q(offerId)}`);
      ok(!/ошибка/.test(sel) && st === 'selected', 'выбор продавца создаёт сделку со статусом «selected»', sel + ' / в базе: ' + st);
      ok(!b.pageErrors.length, 'нет ошибок JS при выборе продавца', b.pageErrors.join(' || '));
      await b.ctx.close();
      sqlOk('продавец видит сделку, посторонний — нет', () => { const s = S.runAs(seller, `select count(*) from public.deals where offer_id=${S.q(offerId)}`); const o = S.runAs(other, `select count(*) from public.deals where offer_id=${S.q(offerId)}`); if (s !== '1' || o !== '0') throw Error(`продавец ${s}, посторонний ${o}`); });
      // Админ-панель
      for (const desktop of [false, true]) {
        const m = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: mod });
        const mp = await m.open();
        await mp.evaluate(async () => { await refreshAll(); navigate('admin'); }); await S.settle(mp, 2500, 500);
        const adm = await mp.locator('#adminContent').innerText().catch(() => '');
        ok(adm.trim().length > 20, `админ-панель открывается модератору (${desktop ? '1280' : '390'})`, adm.slice(0, 120));
        ok((await hscroll(mp)) <= 1, `админ-панель без горизонтальной прокрутки (${desktop ? '1280' : '390'})`);
        if (SHOTS) await mp.screenshot({ path: `${SHOTS}/core-admin-${desktop ? 1280 : 390}.png` });
        ok(!m.pageErrors.length, `нет ошибок JS в админ-панели (${desktop ? '1280' : '390'})`, m.pageErrors.join(' || '));
        await m.ctx.close();
      }
      const u = await S.openBrowser(browser, { origin: ORIGIN, startAs: other });
      const up = await u.open();
      const denied = await up.evaluate(async () => { await refreshAll(); navigate('admin'); await new Promise(r => setTimeout(r, 1200)); return isAdmin ? 'isAdmin=true' : 'ok'; });
      ok(denied === 'ok', 'обычный пользователь не получает прав администратора', denied);
      await u.ctx.close();
    }
    await browser.close();
  }
  server.close();
  console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
  if (fail) console.log('Не пройдено:\n- ' + failures.join('\n- '));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
