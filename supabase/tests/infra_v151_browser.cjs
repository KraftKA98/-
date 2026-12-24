// ГИММИ 151 (CL-051, CL-008, CL-052) в браузере на стенде: слой данных, Realtime-маршрутизация, очистка при выходе.
// Realtime на стенде не подключается (stand.cjs глушит веб-сокет), поэтому события Realtime подаются в обработчик
// модуля вручную (gimmiLiveV151._test.handle) — с настоящими строками, только что записанными в базу стенда.
// Запуск: STAND_DB=gimi_infra node supabase/tests/infra_v151_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { q, admin } = S;
const PORT = +(process.env.PORT || 8701), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (tag, name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && typeof user !== 'undefined' && !!user && requests.length > 0, null, { timeout: 30000 });
const CONFIGS = [
  { tag: 'телефон 390 · светлая', desktop: false, dark: false, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
  { tag: 'телефон 390 · тёмная', desktop: false, dark: true, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
  { tag: 'компьютер 1280 · светлая', desktop: true, dark: false, context: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 } },
  { tag: 'компьютер 1280 · тёмная', desktop: true, dark: true, context: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 } }
];

async function scenario(browser, cfg, n) {
  const T = cfg.tag;
  calm();
  const stamp = Date.now() + '' + n;
  const buyer = S.addUser('ib' + stamp), seller = S.addUser('is' + stamp), seller2 = S.addUser('is2' + stamp), other = S.addUser('io' + stamp);
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Наушники с шумоподавлением', 'Нужны новые, с гарантией и чеком.', 'Электроника', 'Екатеринбург', 20000) returning id`).trim();
  const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 18000, 'Новые, гарантия год') returning id`).trim();
  S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Здравствуйте! Есть в наличии.') returning id`);

  const st = await S.openBrowser(browser, { desktop: cfg.desktop, origin: ORIGIN, startAs: buyer, context: cfg.context });
  const consoleErrors = [];
  st.ctx.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|realtime/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
  if (cfg.dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  const page = await st.ctx.newPage(); page.on('pageerror', e => st.pageErrors.push(e.message)); page.on('dialog', d => d.accept());
  await page.goto(ORIGIN, { waitUntil: 'load' }); await ready(page); await S.settle(page, 2500, 500);

  const base = await page.evaluate(() => ({ g: !!window.gData && gData.version, rpc: !!db.rpc.__gimmiV151, live: window.gimmiLiveV151?.state, dark: document.documentElement.dataset.themeV78 || '' }));
  check(T, 'слой данных подключён, db.rpc обёрнут', base.g === 151 && base.rpc, base);
  check(T, 'Realtime на стенде недоступен — состояние connecting/offline, сайт работает на опросах', ['connecting', 'offline'].includes(base.live), base.live);
  if (cfg.dark) check(T, 'тёмная тема включена', base.dark === 'dark', base.dark);
  const mark = st.log.length;
  // Background writes may legitimately invalidate every startup entry.
  // Check the specific read under test immediately after it resolves.
  const cached = await page.evaluate(async id => {
    const read = () => db.rpc('hochu_questions_v249', { p_request_id: id });
    const concurrent = await Promise.all([read(), read(), read()]);
    const again = await read();
    return {
      ok: [...concurrent, again].every(r => r && !r.error),
      personal: gData.keys().some(k => k.startsWith('u|…|rpc:hochu_questions_v249:') && k.includes(id)),
      count: gData.stats().entries
    };
  }, wish);
  check(T, 'кэш личных ответов ведётся по пользователю', cached.personal && cached.count > 0, cached);
  const sent = st.log.slice(mark).filter(x => x === 'RPC hochu_questions_v249').length;
  check(T, 'три одновременных вызова читающей функции и повтор в пределах TTL — один запрос к серверу', cached.ok && sent === 1, { sent });
  // Страницы без ошибок и без горизонтальной прокрутки
  for (const p of ['home', 'catalog', 'activity', 'inbox', 'profile', 'home']) {
    await page.evaluate(x => navigate(x), p); await S.settle(page, 900);
    check(T, `страница ${p}: нет горизонтальной прокрутки`, await noScroll(page));
  }

  // Открытое желание: новое предложение приходит событием Realtime и появляется без перезагрузки
  await page.evaluate(id => showRequest(id), wish); await S.settle(page, 2000, 500);
  const cards = () => page.evaluate(() => document.querySelectorAll('#requestOffers [data-offer-id]').length);
  const before = await cards();
  const offer2 = S.runAs(seller2, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller2.id)}, 17500, 'Новые, доставка завтра') returning id`).trim();
  const row = JSON.parse(admin(`select to_jsonb(o) from public.offers o where id = ${q(offer2)}`));
  const writesBefore = st.log.length;
  await page.evaluate(r => gimmiLiveV151._test.handle('offers', { eventType: 'INSERT', new: r, commit_timestamp: new Date().toISOString() }), row);
  await S.settle(page, 2500, 500);
  const after = await cards();
  check(T, 'событие offers INSERT: новое предложение видно в открытом желании без перезагрузки', after === before + 1 && after >= 2, { before, after });
  const label = await page.evaluate(id => document.querySelector(`#modal [data-wish-activity="${id}"]`)?.textContent || '', wish);
  check(T, 'подпись «N предложений» в окне желания обновлена без запроса', /2 предложения/.test(label), label);
  const extra = st.log.slice(writesBefore);
  check(T, 'событие обработано точечно: без полного обновления (нет повторного чтения таблиц желаний, предложений, сделок)', !extra.some(x => /^GET (requests|offers|deals)$/.test(x)), extra);
  check(T, 'нет горизонтальной прокрутки в окне желания', await noScroll(page));
  if (SHOTS && !cfg.desktop) await page.screenshot({ path: path.join(SHOTS, `wish-live-${cfg.dark ? 'dark' : 'light'}-390.png`) });
  if (SHOTS && cfg.desktop && cfg.dark) await page.screenshot({ path: path.join(SHOTS, 'wish-live-dark-1280.png') });

  // Уведомление: бейдж обновляется по событию
  const nid = admin(`insert into public.notifications (recipient_id, title, body, request_id) values (${q(buyer.id)}, 'Проверка 151', 'Новое событие', ${q(wish)}) returning id`).split('\n').pop().trim();
  const nrow = JSON.parse(admin(`select to_jsonb(n) from public.notifications n where id = ${q(nid)}`));
  await page.evaluate(r => gimmiLiveV151._test.handle('notifications', { eventType: 'INSERT', new: r, commit_timestamp: new Date().toISOString() }), nrow);
  await S.settle(page, 1500, 500);
  const unread = Number(admin(`select count(*) from public.notifications where recipient_id = ${q(buyer.id)} and read_at is null`));
  const badge = await page.evaluate(id => ({ has: notifications.some(x => x.id === id), n: notifications.filter(x => !x.read_at).length, text: document.getElementById('unreadBadge')?.textContent || '' }), nid);
  check(T, 'событие notifications INSERT: уведомление в списке, бейдж равен числу непрочитанных в базе', badge.has && badge.n === unread && Number(badge.text) >= unread, { unread, badge });
  // Чужое уведомление (не мне) игнорируется
  const foreign = await page.evaluate(id => { const s = gimmiLiveV151.stats().ignored; gimmiLiveV151._test.handle('notifications', { eventType: 'INSERT', new: { id: crypto.randomUUID(), recipient_id: id }, commit_timestamp: 'x' }); return gimmiLiveV151.stats().ignored - s; }, other.id);
  check(T, 'уведомление другому пользователю отбрасывается', foreign === 1, foreign);

  // Переписка: сообщение в открытый чат появляется по событию
  await page.evaluate(id => openChat(id), offer); await S.settle(page, 1800, 500);
  const mid = S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Могу привезти сегодня') returning id`).trim();
  const mrow = JSON.parse(admin(`select to_jsonb(m) from public.messages m where id = ${q(mid)}`));
  await page.evaluate(r => gimmiLiveV151._test.handle('messages', { eventType: 'INSERT', new: r, commit_timestamp: new Date().toISOString() }), mrow);
  await S.settle(page, 1500, 500);
  check(T, 'событие messages INSERT: сообщение в открытом чате без обновления', await page.waitForFunction(() => /Могу привезти сегодня/.test(document.getElementById('chatMessages')?.textContent || ''), null, { timeout: 8000 }).then(() => true, () => false));
  check(T, 'нет горизонтальной прокрутки в чате', await noScroll(page));
  if (SHOTS && cfg.desktop && !cfg.dark) await page.screenshot({ path: path.join(SHOTS, 'chat-live-light-1280.png') });
  await page.evaluate(() => closeModal()); await S.settle(page, 1500, 100);

  // Выход: кэш и личные ключи очищены, канал закрыт
  await page.evaluate(() => { try { localStorage.setItem('hochu_draft_v52_' + user.id + '_wish', '{"t":"черновик"}'); localStorage.setItem('gimi_offer_return_v115', '{"r":1}'); } catch {} });
  // keys() masks account IDs. Use an independent marker to detect a stale private entry.
  const seeded = await page.evaluate(async () => {
    await gData.query('infra-signout-marker', async () => 'buyer', {scope:'user', ttl:60000});
    return gData.keys().includes('u|…|infra-signout-marker');
  });
  check(T, 'до выхода в личном кэше есть контрольная запись', seeded);
  await page.evaluate(() => signOut()); await S.settle(page, 2500, 500);
  const out = await page.evaluate(id => ({ user: typeof user !== 'undefined' && user ? user.id : null, keys: gData.keys(), draft: localStorage.getItem('hochu_draft_v52_' + id + '_wish'), ret: localStorage.getItem('gimi_offer_return_v115'), live: gimmiLiveV151.state, theme: localStorage.getItem('gimi-theme-v78') }), buyer.id);
  check(T, 'выход: пользователь сброшен', out.user === null, out.user);
  check(T, 'выход: в кэше нет личных записей прежнего пользователя', !out.keys.includes('u|…|infra-signout-marker') && !out.keys.some(k => k.startsWith('u|') && !k.startsWith('u|…|')) && out.keys.every(k => !k.includes(buyer.id)), out.keys);
  check(T, 'выход: адрес возврата после входа удалён', out.ret === null, out.ret);
  check(T, 'выход: черновик пользователя на устройстве сохранён', out.draft === '{"t":"черновик"}', out.draft);
  check(T, 'выход: Realtime-канал закрыт (offline)', out.live === 'offline', out.live);
  if (cfg.dark) check(T, 'выход: настройка темы сохранена', out.theme === 'dark', out.theme);
  check(T, 'гостевая главная без горизонтальной прокрутки', await noScroll(page));

  // Вход другим пользователем: чужие данные не видны из кэша
  await page.evaluate(async email => { const { error } = await db.auth.signInWithPassword({ email, password: 'stand-password' }); if (error) throw error; }, other.email);
  await page.waitForFunction(id => typeof user !== 'undefined' && user && user.id === id, other.id, { timeout: 15000 }); await S.settle(page, 2500, 500);
  const second = await page.evaluate(() => gData.query('infra-signout-marker', async () => 'other', {scope:'user'}));
  check(T, 'другой аккаунт получает свой ответ по тому же ключу', second === 'other');
  const other2 = await page.evaluate(async () => { const r = await db.rpc('gimi_states_v121'); return { offers: offers.length, deals: deals.length, data: JSON.stringify(r.data || {}).length, live: gimmiLiveV151.state }; });
  check(T, 'вход другим пользователем: предложения и сделки прежнего не видны', other2.offers === 0 && other2.deals === 0, other2);

  check(T, 'нет ошибок страницы (pageerror)', st.pageErrors.length === 0, st.pageErrors);
  check(T, 'нет ошибок в консоли', consoleErrors.length === 0, consoleErrors);
  await st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  try { let i = 0; for (const cfg of CONFIGS) await scenario(browser, cfg, i++); }
  catch (e) { failed++; console.log('FAIL сценарий упал: ' + (e.stack || e.message).slice(0, 800)); }
  finally { await browser.close(); server.close(); }
  console.log(`\ninfra_v151_browser.cjs: пройдено ${passed}, ошибок ${failed}`);
  process.exit(failed ? 1 : 0);
})();
