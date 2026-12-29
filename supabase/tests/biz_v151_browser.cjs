// ГИММИ 151 (поток biz) в браузере на изолированном стенде (stand.cjs): раздел «Интеграции» в кабинете продавца (CL-069)
// и партнёрские программы в админке (CL-075). Функция gimmi-integrations-v151 работает здесь же — та же логика
// (integrations-core.mjs), сервисные вызовы идут в базу стенда от роли service_role, «МойСклад» — локальный макет с форматом ответов API.
// Телефон 390 и компьютер 1280, светлая и тёмная тема, без ошибок на странице и без прокрутки вбок.
//   STAND_DB=gimi_biz node supabase/tests/biz_v151_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.STAND_PORT || 8707), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const one = sql => admin(sql);
const M = '#modal';
const TOKEN = 'ms-token-0123456789abcdef'; // ненастоящий токен макета
// Известные ответы с ошибкой стенда, не относящиеся к разделу: подбор желаний (403: стенд не даёт прав на схему auth) и диагностика запуска (400),
// и 400 от функции на заведомо неверный токен — его тест вызывает сам.
const KNOWN = [/rpc\/hochu_matching_requests_v9$/, /rpc\/gimi_launch_v62$/];
let expect400 = false;
KNOWN.push({ test: e => expect400 && /^HTTP 400 .*gimmi-integrations-v151/.test(e) });

/* ---------- Макет API МойСклад (формат ответов JSON API 1.2) ---------- */
let mockDown = 0; // новый аудит, п. 540: код ответа «сервис временно лежит» (0 — работает)
const mock = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname.replace(/^\/api\/remap\/1\.2/, ''), send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = ''; req.on('data', c => { body += c; });
  req.on('end', () => {
    if (mockDown) return send(mockDown, { errors: [{ error: 'Сервис временно недоступен' }] });
    if (req.headers.authorization !== 'Bearer ' + TOKEN) return send(401, { errors: [{ error: 'Ошибка аутентификации', code: 1056 }] });
    if (p === '/entity/organization') return send(200, { meta: { size: 1 }, rows: [{ meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/organization/org-1', type: 'organization' }, id: 'org-1', name: 'ИП Тест' }] });
    if (p === '/entity/counterparty' && req.method === 'GET') return send(200, { meta: { size: 0 }, rows: [] });
    if (p === '/entity/counterparty') return send(200, { meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/counterparty/cp-1', type: 'counterparty' }, id: 'cp-1', name: JSON.parse(body).name });
    if (p === '/entity/assortment') {
      const all = [{ meta: { type: 'product' }, id: 'm1', name: 'Смартфон Apple iPhone 13 128 ГБ', article: 'IP13', salePrices: [{ value: 5499000 }], stock: 3, quantity: 3 },
        { meta: { type: 'product' }, id: 'm2', name: 'Чехол для iPhone 13', salePrices: [{ value: 99000 }], stock: 0, quantity: 0 },
        { meta: { type: 'product' }, id: 'm3', name: 'Наушники беспроводные', salePrices: [{ value: 349000 }], stock: 7, quantity: 7 }];
      const limit = Number(url.searchParams.get('limit')) || 100, offset = Number(url.searchParams.get('offset')) || 0;
      return send(200, { meta: { size: all.length, limit, offset }, rows: all.slice(offset, offset + limit) });
    }
    send(404, { errors: [{ error: 'Неизвестный адрес', code: 1005 }] });
  });
});

/* ---------- Функция интеграций на стенде ---------- */
const svc = async (action, data) => {
  const out = admin(`set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false) is null; select public.gimmi_biz_svc_v151(${q(action)}, ${q(JSON.stringify(data || {}))}::jsonb)`);
  const last = out.split('\n').pop(); return last ? JSON.parse(last) : null;
};
const userFromToken = async token => { try { const sub = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub; return S.people && Object.values(S.people).find(x => x.id === sub) ? { id: sub } : null; } catch { return null; } };
// Новый аудит, п. 594: функция приёма сообщений партнёрских сетей — тот же обработчик (partners-core.mjs), база стенда.
// У сети CityAds на стенде задан секрет подписи, у Admitad — нет.
const HMAC = 'stand-cityads-hmac-secret';
const postbackSvc = async (program, key, data) => JSON.parse(admin(`set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false) is null; select public.gimmi_partners_postback_v151(${q(program)}, ${q(key)}, ${q(JSON.stringify(data))}::jsonb)`).split('\n').pop());
const isAdminToken = async token => { const who = await userFromToken(token); return !!who && admin(`select exists (select 1 from public.hochu_admins where user_id = ${q(who.id)})`) === 't'; };
let service, postback;
async function withFunction(st) {
  await st.ctx.route(/\/functions\/v1\/gimmi-partners-v151/, async route => {
    const r = route.request(), method = r.method();
    const res = await postback(new Request(r.url(), { method, headers: r.headers(), body: ['GET', 'HEAD'].includes(method) ? undefined : r.postDataBuffer() }));
    const headers = Object.fromEntries(res.headers); headers['access-control-allow-origin'] = '*'; headers['access-control-allow-headers'] = '*';
    st.log.push('PARTNERS ' + method + ' ' + res.status);
    return route.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) });
  });
  await st.ctx.route(/\/functions\/v1\/gimmi-integrations-v151/, async route => {
    const r = route.request(), method = r.method();
    const res = await service.handle(new Request(r.url(), { method, headers: r.headers(), body: ['GET', 'HEAD'].includes(method) ? undefined : r.postDataBuffer() }));
    const headers = Object.fromEntries(res.headers); headers['access-control-allow-origin'] = '*'; headers['access-control-allow-headers'] = '*';
    st.log.push('FN ' + method + ' ' + res.status);
    return route.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) });
  });
}

const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const shot = async (page, name, sel) => { if (!SHOTS) return; if (sel) await page.locator(sel).screenshot({ path: path.join(SHOTS, name + '.png') }); else await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const chips = page => page.evaluate(() => [...document.querySelectorAll('#modal .biz-card-v151')].map(c => c.querySelector('h3').textContent + ':' + c.querySelector('.biz-chip-v151').textContent));
const chipOf = (page, k) => page.evaluate(k => document.querySelector(`#modal [data-biz-card-v151="${k}"] .biz-chip-v151`)?.textContent || '', k);
const toastText = page => page.evaluate(() => document.getElementById('toast')?.textContent || '');
const until = async (what, fn, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 250)); } throw Error('не дождались: ' + what); };
const VIEW = { phone: { context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }, desk: { desktop: true, context: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 } } };

async function open(browser, who, view, dark) {
  const st = await S.openBrowser(browser, { desktop: !!view.desktop, origin: ORIGIN, startAs: who, context: view.context });
  await withFunction(st);
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  const page = await st.open();
  const consoleErrors = []; page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  // Ответ с ошибкой браузер дублирует строкой «Failed to load resource» — её сопоставляем с адресом ниже.
  page.on('response', r => { if (r.status() >= 400) consoleErrors.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 160)); });
  consoleErrors.clean = () => { const bad = consoleErrors.filter(e => e.startsWith('HTTP ') && !KNOWN.some(k => k.test(e))); return consoleErrors.filter(e => !e.startsWith('Failed to load resource') && !(e.startsWith('HTTP ') && !bad.includes(e))).concat(consoleErrors.filter(e => e.startsWith('Failed to load resource')).length > consoleErrors.filter(e => e.startsWith('HTTP ')).length ? ['лишние ошибки загрузки'] : []); };
  await page.waitForFunction(() => typeof user !== 'undefined' && !!user && !!window.gimmiBizV151, null, { timeout: 20000 });
  return { st, page, consoleErrors };
}
const openIntegrations = async page => {
  await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openSellerCabinetV36(); });
  await page.locator(M + ' [data-biz-open-v151]').click();
  await page.waitForSelector(M + ' .biz-card-v151', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('#modal [aria-busy="true"].biz-cards-v151'));
};

(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const MOCK = `http://127.0.0.1:${mock.address().port}`;
  const { createService } = await import(path.join(S.ROOT, 'supabase/functions/gimmi-integrations-v151/integrations-core.mjs'));
  const { createPostbackHandler } = await import(path.join(S.ROOT, 'supabase/functions/gimmi-partners-v151/partners-core.mjs'));
  postback = createPostbackHandler({ svc: postbackSvc, hmacSecrets: { cityads: HMAC }, isAdmin: isAdminToken, origins: ['https://site.example'] });
  service = createService({ origins: ['https://site.example'], svc, userFromToken, secondStep: async () => 'ok', key: crypto.randomBytes(24).toString('hex'), bases: { moysklad: MOCK + '/api/remap/1.2' }, fetch });
  const server = await S.serve(PORT);
  const browser = await chromium.launch();

  /* Подготовка стенда: всё выключено, как после применения миграции. */
  one(`update gimmi_v151_biz.providers set enabled = false; delete from gimmi_v151_biz.programs where title like 'Тест v151%'; delete from gimi_v148_private.feeds where shop = 'Тест v151 магазин'; update gimi_v148_private.settings set wait_hours = 24; delete from gimmi_v151_biz.integrations where seller_id in (select id from auth.users where email like 'biz151%')`);
  const seller = S.addUser('biz151seller'), buyer = S.addUser('biz151buyer'), owner = S.addUser('biz151owner', { moderator: true });
  one(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  try { admin('truncate gimi_launch_private.rate_windows'); } catch {}
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Куплю iPhone 13 128 ГБ', 'Нужен новый, в коробке, с чеком. Цвет любой.', 'Электроника', 'Екатеринбург', 60000) returning id`).trim();
  check('желание покупателя создано', /^[0-9a-f-]{36}$/.test(wish), wish);
  S.rpc(owner, 'gimi_shops_admin_v148', { p_action: 'feed_save', p_data: { url: 'https://shop.example.com/feed.csv', shop: 'Тест v151 магазин', advertiser: '', erid: '', subid_param: 'subid', enabled: true } });
  const feedId = one(`select id from gimi_v148_private.feeds where shop = 'Тест v151 магазин' order by created_at desc limit 1`);

  /* 1. Продавец, телефон 390, светлая: всё выключено — «Скоро», формы нет. */
  {
    const { st, page, consoleErrors } = await open(browser, seller, VIEW.phone, false);
    await page.evaluate(() => openSellerCabinetV36());
    const entry = await page.locator(M + ' [data-biz-open-v151]').innerText().catch(() => '');
    check('кабинет продавца: есть вход «Интеграции · 1С, МойСклад, amoCRM, Битрикс24»', /Интеграции/.test(entry) && /1С/.test(entry) && /Битрикс24/.test(entry), entry);
    await openIntegrations(page);
    const c = await chips(page);
    check('все четыре сервиса — «Скоро», пока выключены на площадке', c.length === 4 && c.every(x => /Скоро/.test(x)), c);
    check('при «Скоро» нет форм и кнопок подключения', await page.locator(M + ' .biz-form-v151, ' + M + ' [data-biz-act-v151]').count() === 0);
    check('пояснение «в подготовке» показано', /в подготовке/.test(await page.locator(M + ' .biz-note-v151').innerText()));
    check('390: без прокрутки вбок', await noScroll(page));
    await shot(page, 'seller-integrations-soon-390-light');
    check('390 светлая: нет ошибок на странице', !st.pageErrors.length && !consoleErrors.clean().length, st.pageErrors.concat(consoleErrors.clean()));
    await st.ctx.close();
  }

  /* 2. Владелец, компьютер 1280, светлая: партнёрские программы во вкладке «Магазины». */
  {
    const { st, page, consoleErrors } = await open(browser, owner, VIEW.desk, false);
    await page.waitForFunction(() => isAdmin && isOwner, null, { timeout: 15000 });
    await page.evaluate(() => navigate('admin'));
    await page.waitForSelector('#adminContent button[data-on-click^="adminSwitchSection("]', { timeout: 20000 });
    await page.evaluate(() => adminSwitchSection('shops'));
    await page.waitForSelector('#adminPartnersV151 h2', { timeout: 20000 });
    const P = '#adminPartnersV151';
    check('админка: раздел «Партнёрские программы» под «Похожее в магазинах»', await page.evaluate(() => document.getElementById('adminShopsV148')?.nextElementSibling?.id === 'adminPartnersV151'));
    await page.locator(`${P} [data-biz-wait-v151] [name=wait_hours]`).fill('36');
    await page.locator(`${P} [data-biz-wait-v151] [type=submit]`).click();
    await until('ожидание сохранено', () => one('select wait_hours from gimi_v148_private.settings') === '36');
    await page.waitForFunction(() => !document.querySelector('#adminPartnersV151 [data-biz-wait-v151] [type=submit]:disabled'));
    check('ожидание до показа партнёрских товаров меняется в настройках (24 → 36 ч)', true);
    const nf = `${P} form[data-biz-prog-v151=""]`;
    await page.locator(`${nf} [name=title]`).fill('Тест v151 Admitad');
    await page.locator(`${nf} [name=link_template]`).fill('https://ad.admitad.com/g/test151/?ulp={url}&subid={subid}');
    await page.locator(`${nf} [type=submit]`).click();
    const prog = await until('программа создана', () => one(`select id || '|' || enabled from gimmi_v151_biz.programs where title = 'Тест v151 Admitad'`));
    check('программа создаётся выключенной (коммерческие подключения выключены)', prog.endsWith('|false'), prog);
    const pid = prog.split('|')[0];
    await page.waitForSelector(`${P} form[data-biz-prog-v151="${pid}"]`);
    await page.locator(`${P} form[data-biz-prog-v151="${pid}"] summary`).click();
    await page.locator(`${P} form[data-biz-prog-v151="${pid}"] [data-biz-padm-v151=secret]`).click();
    const pb = await until('секрет показан', () => page.evaluate(id => { const t = document.querySelector(`#adminPartnersV151 form[data-biz-prog-v151="${id}"] .biz-code-v151`)?.textContent || ''; return /key=[0-9a-f]{48}/.test(t) ? t : ''; }, pid));
    const key = pb.match(/key=([0-9a-f]{48})/)[1];
    check('адрес постбэка Admitad с макросами и секретом (показан один раз)', /payment_status=\[\[\[payment_status\]\]\]/.test(pb) && /subid=\[\[\[subid\]\]\]/.test(pb), pb);
    check('в базе только sha256 секрета', one(`select postback_hash = encode(extensions.digest(${q(key)}, 'sha256'), 'hex') and postback_hash <> ${q(key)} from gimmi_v151_biz.programs where id = ${q(pid)}`) === 't');
    // Новый аудит, п. 594: подпись сообщений. Сеть берётся из программы; у CityAds на стенде секрет задан, у Admitad — нет.
    const cardText = id => page.locator(`${P} form[data-biz-prog-v151="${id}"]`).innerText();
    check('в адресе сообщения названия сети больше нет', !/[?&]network=/.test(pb), pb);
    check('карточка программы Admitad: «Только ключ в адресе» и пояснение', /Только ключ в адресе/.test(await cardText(pid)) && /подпись не проверяется/.test(await cardText(pid)), await cardText(pid));
    await page.locator(`${nf} [name=network]`).selectOption('cityads');
    await page.locator(`${nf} [name=title]`).fill('Тест v151 CityAds');
    await page.locator(`${nf} [type=submit]`).click();
    const pid2 = await until('вторая программа создана', () => one(`select id from gimmi_v151_biz.programs where title = 'Тест v151 CityAds'`));
    await page.waitForSelector(`${P} form[data-biz-prog-v151="${pid2}"]`);
    check('карточка программы CityAds: «Подпись включена»', /Подпись включена/.test(await cardText(pid2)) && !/Только ключ в адресе/.test(await cardText(pid2)), await cardText(pid2));
    const key2 = 'c'.repeat(48); one(`update gimmi_v151_biz.programs set postback_hash = encode(extensions.digest(${q(key2)}, 'sha256'), 'hex') where id = ${q(pid2)}`);
    const send = async params => (await postback(new Request('https://fn.example/functions/v1/gimmi-partners-v151?' + new URLSearchParams(params)))).status;
    const sign = params => crypto.createHmac('sha256', HMAC).update(Object.keys(params).filter(k => k !== 'sign' && k !== 'key').sort().map(k => `${k}=${params[k]}`).join('&')).digest('hex');
    const convs = id => one(`select count(*) || ':' || coalesce(string_agg(external_id || '=' || status, ',' order by external_id), '') from gimmi_v151_biz.conversions where program_id = ${q(id)}`);
    const buy = { program: pid2, key: key2, action_id: 'c-1', status: 'approved', order_sum: '5000', commission: '150' };
    const refusals = [await send(buy), await send({ ...buy, network: 'admitad' }), await send({ ...buy, network: 'admitad', sign: '0'.repeat(64) }), await send({ ...buy, sign: '0'.repeat(64) }), await send({ ...buy, commission: '9999', sign: sign(buy) })];
    check('CityAds (секрет задан): без подписи, с чужим названием сети, с неверной подписью и с подменённой суммой — отказ, в базе пусто', refusals.join() === '403,403,403,403,403' && convs(pid2) === '0:', [refusals, convs(pid2)]);
    check('CityAds: с верной подписью — принято и записано в базу', await send({ ...buy, sign: sign(buy) }) === 200 && convs(pid2) === '1:c-1=approved', convs(pid2));
    const plain = { program: pid, key, admitad_id: 'a-1', payment_status: 'pending', payment_sum: '50' };
    check('Admitad (секрета нет): по ключу программы принимается как раньше, чужое название сети ничего не меняет', await send(plain) === 200 && await send({ ...plain, admitad_id: 'a-2', network: 'cityads' }) === 200 && convs(pid) === '2:a-1=pending,a-2=pending', convs(pid));
    check('Admitad: неверный ключ программы — отказ', await send({ ...plain, key: 'x'.repeat(48), admitad_id: 'a-3' }) === 403 && convs(pid) === '2:a-1=pending,a-2=pending');
    const ff = `${P} form[data-biz-feed-v151="${feedId}"]`;
    check('фид без erid помечен «не показывается»', /Без erid/.test(await page.locator(ff).innerText()));
    await page.locator(`${ff} [name=format]`).selectOption('csv');
    check('CSV: появляются поля сопоставления колонок', await page.locator(`${ff} [data-biz-csv-v151]`).isVisible());
    for (const [k, v] of [['id', 'sku'], ['name', 'title'], ['price', 'price'], ['url', 'link']]) await page.locator(`${ff} [name=map_${k}]`).fill(v);
    await page.locator(`${ff} [name=program_id]`).selectOption(pid);
    await page.locator(`${ff} [name=cities]`).fill('Екатеринбург, Москва');
    await page.locator(`${ff} [type=submit]`).click();
    const fx = await until('фид сохранён', () => one(`select format || '|' || (csv_map->>'name') || '|' || array_to_string(cities, ',') || '|' || (program_id = ${q(pid)}) from gimi_v148_private.feeds where id = ${q(feedId)} and format = 'csv'`));
    check('фид: формат CSV, колонки, города и программа сохранены', fx === 'csv|title|Екатеринбург,Москва|true', fx);
    await page.waitForSelector(`${P} .biz-totals-v151`);
    await page.locator(`${P} [data-biz-padm-v151=days][data-days="30"]`).click();
    await page.waitForSelector(`${P} [data-biz-padm-v151=days][data-days="30"][aria-pressed=true]`);
    check('статистика: переключение 7/30/90 дней, без персональных данных', /обезличенные/.test(await page.locator(P).innerText()));
    await page.locator(`${P} [data-biz-providers-v151] [name=moysklad]`).check();
    await page.locator(`${P} [data-biz-providers-v151] [type=submit]`).click();
    await until('МойСклад включён', () => one(`select enabled from gimmi_v151_biz.providers where provider = 'moysklad'`) === 't');
    check('владелец включает МойСклад для продавцов; остальные остаются выключены', one(`select string_agg(provider || ':' || enabled, ',' order by sort) from gimmi_v151_biz.providers`) === 'moysklad:true,onec:false,amocrm:false,bitrix24:false');
    check('1280: без прокрутки вбок', await noScroll(page));
    await S.settle(page, 1500, 100);
    await shot(page, 'admin-partners-1280-light', P);
    check('1280 светлая (админка): нет ошибок на странице', !st.pageErrors.length && !consoleErrors.clean().length, st.pageErrors.concat(consoleErrors.clean()));
    await st.ctx.close();
  }

  /* 3. Владелец, телефон 390, тёмная: раздел помещается в экран. */
  {
    const { st, page, consoleErrors } = await open(browser, owner, VIEW.phone, true);
    await page.waitForFunction(() => isAdmin && isOwner, null, { timeout: 15000 });
    await page.evaluate(() => navigate('admin'));
    await page.waitForSelector('#adminContent button[data-on-click^="adminSwitchSection("]', { state: 'attached', timeout: 20000 });
    await page.evaluate(() => adminSwitchSection('shops'));
    await page.waitForSelector('#adminPartnersV151 .biz-totals-v151', { timeout: 20000 });
    check('390 тёмная: тема включена', await page.evaluate(() => document.documentElement.dataset.themeV78 === 'dark'));
    check('390 тёмная (админка): без прокрутки вбок', await noScroll(page));
    check('390 тёмная (админка): нет ошибок на странице', !st.pageErrors.length && !consoleErrors.clean().length, st.pageErrors.concat(consoleErrors.clean()));
    await st.ctx.close();
  }

  /* 4. Продавец, телефон 390, светлая: подключение МойСклад, маска, журнал, остатки, подсказка в отклике, удаление токена. */
  {
    const { st, page, consoleErrors } = await open(browser, seller, VIEW.phone, false);
    await openIntegrations(page);
    check('МойСклад — «Не подключено» с формой; остальные — «Скоро»', (await chips(page)).join(',') === 'МойСклад:Не подключено,1С:Скоро,amoCRM:Скоро,Битрикс24:Скоро', await chips(page));
    const F = M + ' [data-biz-form-v151=moysklad]';
    expect400 = true;
    await page.locator(F + ' [name=token]').fill('плохой токен');
    await page.locator(F + ' [type=submit]').click();
    await until('ошибка формы', async () => /токен МойСклад/.test(await toastText(page)));
    check('неверный формат токена — понятная ошибка, в базу ничего не пишется', one(`select count(*) from gimmi_v151_biz.integrations where seller_id = ${q(seller.id)}`) === '0');
    await page.locator(F + ' [name=token]').fill(TOKEN);
    await page.locator(F + ' [type=submit]').click();
    await until('подключено', async () => (await chipOf(page, 'moysklad')) === 'Подключено');
    check('МойСклад подключён и проверен (статус «Подключено»)', true);
    const facts = await page.locator(M + ' [data-biz-card-v151=moysklad] .biz-facts-v151').innerText();
    check('видна только маска токена ••••cdef', /••••cdef/.test(facts), facts);
    const leak = await page.evaluate(t => document.documentElement.outerHTML.includes(t) || JSON.stringify(localStorage).includes(t) || JSON.stringify(sessionStorage).includes(t), TOKEN);
    check('токена нет ни на странице, ни в хранилище браузера', !leak);
    check('в базе токен зашифрован (нет открытого текста)', one(`select secret_enc is not null and position(${q(TOKEN)} in encode(secret_enc, 'escape')) = 0 and position(${q(TOKEN)} in config::text) = 0 from gimmi_v151_biz.integrations where seller_id = ${q(seller.id)}`) === 't');
    check('клиент не читает токен даже напрямую', (() => { try { S.runAs(seller, 'select secret_enc from gimmi_v151_biz.integrations'); return false; } catch { return true; } })());
    await page.locator(M + ' [data-biz-act-v151=sync][data-p=moysklad]').click();
    await until('остатки загружены', async () => /Остатки обновлены/.test(await toastText(page)));
    check('«Обновить остатки»: импорт ассортимента из МойСклад', Number(one(`select count(*) from gimmi_v151_biz.stock s join gimmi_v151_biz.integrations i on i.id = s.integration_id where i.seller_id = ${q(seller.id)}`)) >= 2);
    await page.locator(M + ' [data-biz-journal-v151=moysklad] summary').click();
    await page.waitForSelector(M + ' .biz-log-v151 li');
    const log = await page.locator(M + ' .biz-log-v151').innerText();
    check('журнал событий: сохранение токена, проверка и импорт', /Токен сохранён/.test(log) && /Импорт/.test(log), log);
    check('390: без прокрутки вбок (подключено)', await noScroll(page));
    await page.evaluate(() => { document.querySelector('#modal').scrollTop = 0; const t = document.getElementById('toast'); if (t) t.style.display = 'none'; });
    await shot(page, 'seller-integrations-connected-390-light');
    // Подсказка в форме отклика.
    await page.evaluate(async () => { closeModal(); await refreshAll(); });
    await page.waitForFunction(id => requests.some(r => r.id === id), wish, { timeout: 15000 });
    await page.evaluate(id => openOffer(id), wish);
    await page.waitForSelector(M + ' .biz-hint-v151', { timeout: 15000 });
    const hint = await page.locator(M + ' .biz-hint-v151').innerText();
    check('форма отклика: «Есть у тебя на складе» с товаром из МойСклад', /iPhone 13/.test(hint) && /Это видишь только ты/.test(hint) && !/Чехол/.test(hint), hint);
    await page.locator(M + ' .biz-hint-v151').scrollIntoViewIfNeeded();
    check('подсказка стоит над полем цены', await page.evaluate(() => { const h = document.querySelector('#modal .biz-hint-v151'), p = document.querySelector('#modal [name=price]'); return !!(h.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    await shot(page, 'seller-offer-hint-390-light');
    await page.locator(M + ' [data-biz-fill-v151="0"]').click();
    check('«Подставить» заполняет цену и пустое описание', await page.evaluate(() => { const f = document.querySelector('#modal form'); return f.price.value === '54990' && /iPhone 13/.test(f.description.value); }));
    check('390: форма отклика с подсказкой без прокрутки вбок', await noScroll(page));
    const other = S.addUser('biz151other');
    check('чужой продавец подсказку не получает', JSON.parse(S.runAs(other, `select public.gimmi_biz_stock_hint_v151(${q(wish)})`)).items.length === 0);
    // Пауза и удаление токена.
    await openIntegrations(page);
    // Новый аудит, п. 540: сервис временно лежит — «Проверить» не переводит подключение в «Ошибку».
    mockDown = 503;
    await page.locator(M + ' [data-biz-act-v151=check][data-p=moysklad]').click();
    await until('сообщение о недоступности', async () => /Сервис сейчас не отвечает/.test(await toastText(page)));
    check('«Проверить» при лежащем сервисе: «Сервис сейчас не отвечает», подключение остаётся «Подключено»', (await chipOf(page, 'moysklad')) === 'Подключено' && one(`select status || '|' || last_error from gimmi_v151_biz.integrations where seller_id = ${q(seller.id)}`) === 'ok|' && !(await page.locator(M + ' [data-biz-card-v151=moysklad] .biz-error-v151').count()), await toastText(page));
    check('продавцу при временном сбое уведомление не приходит', one(`select count(*) from public.notifications where recipient_id = ${q(seller.id)} and title like 'Обмен с %'`) === '0');
    mockDown = 0;
    await page.waitForFunction(() => !document.querySelector('#modal [data-biz-act-v151=check]:disabled'));
    await page.locator(M + ' [data-biz-act-v151=check][data-p=moysklad]').click();
    await until('проверка прошла', async () => /Подключение работает/.test(await toastText(page)));
    check('сервис ответил — «Подключение работает»', (await chipOf(page, 'moysklad')) === 'Подключено');
    await page.locator(M + ' [data-biz-act-v151=pause][data-p=moysklad]').click();
    await until('пауза', async () => (await chipOf(page, 'moysklad')) === 'Пауза');
    await page.locator(M + ' [data-biz-act-v151=resume][data-p=moysklad]').click();
    await until('возобновлено', async () => (await chipOf(page, 'moysklad')) === 'Подключено');
    check('пауза и возобновление синхронизации', true);
    await page.locator(M + ' [data-biz-act-v151=forget][data-p=moysklad]').click();
    await until('токен удалён', async () => (await chipOf(page, 'moysklad')) === 'Нужен доступ');
    check('«Удалить токен»: статус «Нужен доступ», секрет стёрт в базе', one(`select secret_enc is null and secret_ref is null and secret_mask = '' from gimmi_v151_biz.integrations where seller_id = ${q(seller.id)}`) === 't');
    check('390 светлая (продавец): нет ошибок на странице', !st.pageErrors.length && !consoleErrors.clean().length, st.pageErrors.concat(consoleErrors.clean()));
    await st.ctx.close();
  }

  /* 5. Продавец, компьютер 1280, тёмная: снова подключить и «Отключить и удалить». */
  {
    const { st, page, consoleErrors } = await open(browser, seller, VIEW.desk, true);
    await openIntegrations(page);
    check('1280 тёмная: тема включена', await page.evaluate(() => document.documentElement.dataset.themeV78 === 'dark'));
    await page.locator(M + ' [data-biz-card-v151=moysklad] [data-biz-settings-v151] summary').click();
    await page.locator(M + ' [data-biz-form-v151=moysklad] [name=token]').fill(TOKEN);
    await page.locator(M + ' [data-biz-form-v151=moysklad] [type=submit]').click();
    await until('подключено снова', async () => (await chipOf(page, 'moysklad')) === 'Подключено');
    check('после удаления токена можно подключить заново', true);
    check('1280 тёмная: без прокрутки вбок', await noScroll(page));
    await shot(page, 'seller-integrations-1280-dark');
    await page.locator(M + ' [data-biz-act-v151=delete][data-p=moysklad]').click();
    await until('удалено', async () => (await chipOf(page, 'moysklad')) === 'Не подключено');
    check('«Отключить и удалить»: подключение, остатки и журнал удалены', one(`select count(*) from gimmi_v151_biz.integrations where seller_id = ${q(seller.id)}`) === '0' && one(`select count(*) from gimmi_v151_biz.stock where seller_id = ${q(seller.id)}`) === '0');
    check('1280 тёмная (продавец): нет ошибок на странице', !st.pageErrors.length && !consoleErrors.clean().length, st.pageErrors.concat(consoleErrors.clean()));
    await st.ctx.close();
  }

  /* Возвращаем стенд в исходное состояние. */
  one(`update gimmi_v151_biz.providers set enabled = false; update gimi_v148_private.settings set wait_hours = 24; delete from gimmi_v151_biz.programs where title like 'Тест v151%'; delete from gimi_v148_private.feeds where shop = 'Тест v151 магазин'`);
  await browser.close(); server.close(); mock.close();
  console.log(`\n${passed} ok, ${failed} fail`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

