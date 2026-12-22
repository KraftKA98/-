// Браузерная проверка раздела «Идём вместе» на собранном сайте.
// Запросы функций gimi_meet_* перехватываются и выполняются на ЛОКАЛЬНОЙ тестовой базе; вход подменяется тестовой сессией.
// Оплата — только тестовая имитация провайдера (gimi_meet_test_pay_v102) на локальной базе; денег и карт нет.
// Изолированный стенд без внешних запросов. Подготовка: supabase/tests/ci/make-stand.sh gimmi_meet_test
// Запуск: node supabase/tests/meet_v102_browser.cjs [папка для снимков]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const { execFile, execFileSync } = require('node:child_process');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const ROOT = path.resolve(__dirname,'../..'), PORT = +(process.env.STAND_PORT || 9191), SHOTS = process.argv[2] || '';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: 'postgres', PGDATABASE: 'gimmi_meet_test' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const admin = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const lit = value => value === null || value === undefined ? 'null' : typeof value === 'number' ? String(value) : typeof value === 'object' ? q(JSON.stringify(value)) + '::jsonb' : q(value);
// Вызовы теста «в обход интерфейса» за взрослого участника: согласие добавляется автоматически.
// Запросы самой страницы идут через callDbRaw — как есть, чтобы проверять, что интерфейс сам передаёт подтверждения.
function callDb(uid, fn, args) {
  if (fn === 'gimi_meet_v101' && ['pay_start', 'reserve', 'confirm'].includes(args?.p_action) && !('adult' in (args.p_data || {})) && !args.p_data?.bare) {
    args = { ...args, p_data: { ...args.p_data, adult: true, rules: true, rules_version: admin(`select value from gimi_meet_private.config where key = 'rules_version'`) } };
  }
  if (args?.p_data?.bare) { const { bare, ...rest } = args.p_data; args = { ...args, p_data: rest }; }
  return callDbRaw(uid, fn, args);
}
function callDbRaw(uid, fn, args) {
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;';
  const sql = `${who} select to_jsonb(public.${fn}(${Object.entries(args || {}).map(([key, value]) => `${key} => ${lit(value)}`).join(', ')}));`;
  return new Promise(resolve => execFile('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8' }, (error, stdout, stderr) => {
    if (error) return resolve({ status: 400, body: JSON.stringify({ message: (String(stderr).match(/ERROR:\s*(.*)/) || [])[1] || 'error', code: 'P0001' }) });
    const line = stdout.trim().split('\n').filter(Boolean).pop() || 'null';
    resolve({ status: 200, body: line });
  }));
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(file, (error, data) => { if (error) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
});

const b64 = object => Buffer.from(JSON.stringify(object)).toString('base64url');
const people = {};
function fakeSession(name) {
  const id = people[name], exp = Math.floor(Date.now() / 1000) + 86400;
  const userObject = { id, aud: 'authenticated', role: 'authenticated', email: name + '@test.local', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp, email: userObject.email })}.test`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'test-' + name, user: userObject };
}

let passed = 0, failed = 0;
const problems = [];
function check(name, ok, detail = '') { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + (detail ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : '')); } }

async function openAs(browser, name, desktop = false, loginName = '') {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg' });
  let session = name ? fakeSession(name) : null, uid = name ? people[name] : null;
  if (session) await ctx.addInitScript(value => { try { localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', value); } catch {} }, JSON.stringify(session));
  await ctx.routeWebSocket(/supabase\.co/,()=>{});
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const meet = url.pathname.match(/\/rest\/v1\/rpc\/(gimi_meet_[a-z0-9_]+)$/);
    if (meet) { const result = await callDbRaw(uid, meet[1], JSON.parse(request.postData() || '{}')); return json(result.status, result.body); }
    // Гость, который может войти: форма входа получает тестовую сессию, дальше страница работает как участник.
    if (!session && loginName && url.pathname.startsWith('/auth/v1/token') && method === 'POST') { session = fakeSession(loginName); uid = people[loginName]; page.who = loginName; return json(200, session); }
    if (!session) return json(200, []);
    if (url.pathname.startsWith('/auth/v1/user')) return json(200, session.user);
    if (url.pathname.startsWith('/auth/v1/token')) return json(200, session);
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname === '/rest/v1/notifications') {
      // Уведомления участника — из тестовой базы, чтобы проверить переход из уведомления в карточку.
      if (method !== 'GET') return json(200, []);
      return json(200, admin(`select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'offer_id', null, 'request_id', null, 'read_at', null, 'created_at', created_at, 'auction_event', null, 'request_event', null, 'question_id', null, 'qa_event', null) order by created_at desc), '[]'::jsonb) from public.notifications where recipient_id = ${q(uid)}`));
    }
    if (url.pathname === '/rest/v1/profiles' && method === 'GET') {
      const row = { id: uid, display_name: 'Тест ' + (name || loginName), city: 'Екатеринбург', role: 'buyer', created_at: '2026-01-01T00:00:00Z' };
      return json(200, /vnd\.pgrst\.object/.test(request.headers().accept || '') ? row : [row]);
    }
    if (method==='GET'||method==='HEAD')return json(200,[]);
    if (url.pathname.includes('/rest/v1/rpc/')) return json(200, 'null');
    return json(403, { message: 'Запись в боевую базу в тесте запрещена' });
  });
  const page = await ctx.newPage();
  page.who = name || 'guest'; page.errs = [];
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => { page.errs.push(error.message.slice(0, 200)); problems.push(`${page.who}: ${error.message.slice(0, 200)}`); });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db && !!window.gimiMeetV101, null, { timeout: 20000 });
  if (name) await page.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  return page;
}
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const pageText = page => page.evaluate(() => document.querySelector('.page.active')?.innerText.replace(/\n+/g, ' / ') || '');
const toastText = page => page.evaluate(() => { const t = document.getElementById('toast'); return t && t.style.display !== 'none' ? t.textContent : ''; });
async function goMeet(page) { await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); navigate('meet'); window.gimiMeetV101.reload(); }); await page.waitForTimeout(900); }
async function openCard(page, id) { await goMeet(page); /* закрытых встреч в общей ленте нет — их открываем как по прямой ссылке */ if (await page.locator(`[data-meet-card-v101="${id}"]`).count()) await page.click(`[data-meet-card-v101="${id}"]`); else await page.evaluate(meetId => window.gimiMeetV101.open(meetId), id); await page.waitForSelector(`.overlay.show [data-meet-detail-v101="${id}"]`); await page.waitForTimeout(300); }
async function press(page, selector) {
  const button = page.locator('.overlay.show .modal ' + selector).first();
  await button.scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await button.click(); await page.waitForTimeout(900);
}
async function audit(page) {
  return page.evaluate(() => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('горизонтальная прокрутка: ' + document.documentElement.scrollWidth);
    const scope = document.querySelector('.overlay.show .modal') || document.querySelector('.page.active');
    for (const el of scope.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('footer,[class*="foot-"]')) continue; // подвал сайта — вне раздела
      let clipped = false;
      for (let a = el.parentElement; a && a !== scope.parentElement; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') { clipped = true; break; } }
      if (!clipped && (r.right > innerWidth + 2 || r.left < -2)) out.push('за экраном: ' + el.tagName + '.' + String(el.className).slice(0, 40));
      if (el.matches('button,a,select,input:not([type=radio])') && getComputedStyle(el).display !== 'none' && r.height < 36 && !el.matches('.mini-link,.close,.back-arrow-v50')) out.push('мелкая цель нажатия: ' + el.tagName + ' «' + (el.innerText || el.name || '').slice(0, 20) + '» ' + Math.round(r.height));
    }
    return [...new Set(out)].slice(0, 8);
  });
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); }
async function fillTerms(page, { days, deadlineDays, address, price, note }) {
  const stamp = offset => { const d = new Date(Date.now() + offset * 86400000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  // Часовой пояс браузера в тесте — Екатеринбург; значение для поля считаем в нём же.
  const local = offset => page.evaluate(ms => { const d = new Date(Date.now() + ms); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }, offset * 86400000);
  void stamp;
  if (days) await page.fill('.overlay.show [name=starts_at]', await local(days));
  if (deadlineDays) await page.fill('.overlay.show [name=confirm_deadline]', await local(deadlineDays));
  if (address) await page.fill('.overlay.show [name=address]', address);
  if (price !== undefined) await page.fill('.overlay.show [name=price]', String(price));
  if (note) await page.fill('.overlay.show [name=note]', note);
}
const hook = (eventId, kind, paymentId, amount) => admin(`set role service_role; select public.gimi_meet_pay_webhook_v102(${q(JSON.stringify({ event_id: eventId, kind, payment_id: admin(`select provider_payment_id from gimi_meet_private.payments where id = ${q(paymentId)}`), amount }))}::jsonb)`);
const count = (table, where) => admin(`select count(*) from gimi_meet_private.${table} where ${where}`);
const payOf = (id, name, status) => admin(`select id from gimi_meet_private.payments where meet_id = ${q(id)} and user_id = ${q(people[name])} ${status ? `and status = ${q(status)}` : ''} order by created_at desc limit 1`);
const future = hours => new Date(Date.now() + hours * 3600000).toISOString();
// Открыть условия перед оплатой и перейти на тестовую страницу провайдера
async function toProvider(page, id) {
  await openCard(page, id);
  await press(page, '[data-meet-form-v101="pay"]');
  await page.waitForSelector('.overlay.show [data-meet-pay-v101]');
  await agree(page);
  await press(page, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
  await page.waitForSelector('.overlay.show [data-meet-provider-box-v101]');
}
async function agree(page) { for (const name of ['adult', 'rules']) await page.check(`.overlay.show [data-meet-pay-v101] input[name=${name}]`); }
async function payOk(page, id) { await toProvider(page, id); await press(page, '[data-meet-test-v101="succeed"]'); }

(async () => {
  if(!['127.0.0.1','localhost'].includes(env.PGHOST) && !env.PGHOST.startsWith('/'))throw Error('Нужен локальный стенд');
  if(admin('select count(*) from auth.users')!=='0')throw Error('Сначала подготовьте чистый стенд');
  admin("insert into gimi_meet_private.config(key,value) values ('pay_mode','test'),('rules_version','2026-12-03'),('deposit_percent','30') on conflict (key) do update set value = excluded.value");
  admin("grant execute on function public.gimi_meet_test_pay_v102(text, uuid) to authenticated");
  check('тестовая база в режиме тестовой оплаты', admin(`select value from gimi_meet_private.config where key = 'pay_mode'`).replace(/"/g, '') === 'test');
  for (const name of ['author', 'org', 'p1', 'p2', 'p3', 'p4', 'link1', 'link2', 'kid', 'next1']) {
    people[name] = admin(`with u as (insert into auth.users (id,email) values (gen_random_uuid(),${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name) select id, ${q('Тест ' + name)} from u returning id`).split('\n')[0];
  }
  await new Promise(resolve => server.listen(PORT, resolve));
  const browser = await chromium.launch();
  try {
    console.log('1. Гость: вход в раздел, пустая лента');
    const guest = await openAs(browser, null);
    const dock = await guest.evaluate(() => { const want = document.querySelector('.bottom .want-dock-v66'), r = want.getBoundingClientRect(); return { visible: r.width > 40 && r.height > 40, centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40 }; });
    check('кнопка «Хочу» осталась главной в нижнем меню', dock.visible && dock.centered, dock);
    const tile = guest.locator('.home-paths-v32 [data-meet-entry-v101]');
    await tile.scrollIntoViewIfNeeded();
    check('на главной есть плитка «Идём вместе»', /Идём вместе/.test(await tile.innerText()));
    await tile.click(); await guest.waitForTimeout(1200);
    check('плитка открывает раздел', await guest.evaluate(() => mode === 'meet' && document.getElementById('meet').classList.contains('active')));
    check('пустая лента: нет ни одной карточки', await guest.locator('[data-meet-card-v101]').count() === 0);
    check('в разделе сказано про Приём авансов через ГИММИ не подключён и 18+', /Приём авансов через ГИММИ не подключён/.test(await pageText(guest)) && /только пользователи 18\+/.test(await pageText(guest)), await pageText(guest));
    await guest.click('#meet [data-meet-new-v101]'); await guest.waitForTimeout(500);
    check('гостю при создании предлагается вход', /Вход в ГИММИ/.test(await modalText(guest)));
    await guest.evaluate(() => closeModal());

    console.log('2. Автор создаёт футбол');
    const author = await openAs(browser, 'author');
    await goMeet(author);
    await author.click('#meet [data-meet-new-v101]'); await author.waitForSelector('.overlay.show .meet-form-v101');
    check('в форме создания указано 18+', /18\+/.test(await modalText(author)));
    check('форма создания без вылезающих блоков', (await audit(author)).length === 0, await audit(author));
    await author.fill('.overlay.show [name=title]', 'Футбол в субботу вечером');
    check('дата встречи выбирается в календаре, поля «примерно» нет', await author.getAttribute('.overlay.show [name=date]', 'type') === 'date' && await author.locator('.overlay.show [name=time_hint]').count() === 0);
    await press(author, '.meet-form-v101 [type=submit]');
    check('без даты желание не создаётся', /Выбери дату встречи/.test(await toastText(author)) && await author.locator('.overlay.show .meet-form-v101').count() === 1);
    const meetDate = await author.evaluate(() => { const d = new Date(Date.now() + 5 * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
    await author.fill('.overlay.show [name=date]', meetDate);
    await author.fill('.overlay.show [name=needed]', '3');
    await author.fill('.overlay.show [name=budget]', '600');
    await press(author, '.meet-form-v101 [type=submit]');
    const id = admin(`select id from gimi_meet_private.meets where title = 'Футбол в субботу вечером'`);
    const hint = admin(`select time_hint from gimi_meet_private.meets where id = ${q(id)}`);
    check('в карточке дата словами: ' + hint, /^[а-я]{2}, \d{1,2} [а-я]+/.test(hint) && (await modalText(author)).includes(hint));
    await goMeet(guest); await guest.evaluate(() => navigate('catalog')); await guest.waitForTimeout(1500);
    const kinds = await guest.evaluate(() => { const bs = [...document.querySelectorAll('#catalogKindsV60 button')].filter(b => b.offsetParent); const r = bs.map(b => b.getBoundingClientRect()); return { names: bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()), row: r.every(x => Math.abs(x.top - r[0].top) < 2), fits: bs.every(b => b.scrollWidth <= b.clientWidth + 1) }; });
    check('в каталоге одна панель: Желания, Совместная покупка, Идём вместе', kinds.names.join('|') === 'Желания|Совместная покупка|Идём вместе' && kinds.row && kinds.fits, kinds);
    await shot(guest, 'm-00-catalog-kinds');
    await guest.click('#catalogKindsV60 [data-section="meet"]'); await guest.waitForTimeout(900);
    check('кнопка каталога открывает раздел «Идём вместе»', await guest.evaluate(() => mode === 'meet'));
    check('желание создано', /^[0-9a-f-]{36}$/.test(id) && /Собираем группу/.test(await modalText(author)) && /предварительно: /.test(await modalText(author)));

    console.log('3. «Мне интересно»: бесплатно, без места и без оплаты');
    await openCard(guest, id);
    check('гость видит «Мне интересно», без имён и контактов', /Мне интересно/.test(await modalText(guest)) && !/79990000000|test\.local|Кто занял место/.test(await modalText(guest)));
    await press(guest, '[data-meet-act-v101="interest"]');
    check('гостю при нажатии «Мне интересно» предлагается вход', /Вход в ГИММИ/.test(await modalText(guest)));
    await guest.evaluate(() => closeModal());
    const players = {};
    for (const name of ['p1', 'p2', 'p3', 'p4']) {
      players[name] = await openAs(browser, name, name === 'p2');
      await openCard(players[name], id);
      await press(players[name], '[data-meet-act-v101="interest"]');
    }
    const p1 = players.p1, p2 = players.p2;
    check('отметка поставлена и видна', /Тебе интересно · снять отметку/.test(await modalText(p1)) && /Мне интересно/.test(await toastText(players.p4)), await modalText(p1));
    check('интерес не занял место и не создал платёж', count('interests', `meet_id = ${q(id)}`) === '5' && count('confirmations', `meet_id = ${q(id)}`) === '0' && count('payments', '1=1') === '0');
    check('после «Мне интересно» не открылась оплата', await p1.locator('.overlay.show [data-meet-pay-v101], .overlay.show [data-meet-provider-box-v101]').count() === 0);
    check('до выбора условий основная кнопка видна, но выключена, и объяснено почему', await p1.locator('.overlay.show [data-meet-form-v101="pay"], .overlay.show [data-meet-act-v101="pay_start"]').count() === 0 && await p1.locator('.overlay.show .meet-join-v101 button:disabled').innerText() === 'Бронь недоступна' && /Занять место пока нельзя: ещё не выбраны место, дата, время и цена/.test(await modalText(p1)));
    check('этапы показаны отдельно: группа и площадка', /1\. Группа \/ собираем \/ 2\. Площадка \/ после сбора группы/.test(await modalText(p1)), await modalText(p1));
    await shot(p1, 'm-01-interest-only');
    await press(players.p4, '[data-meet-act-v101="uninterest"]');
    check('отметку можно снять', count('interests', `meet_id = ${q(id)}`) === '4' && /Отметка снята/.test(await toastText(players.p4)));
    await press(players.p4, '[data-meet-act-v101="interest"]');
    check('платить без условий нельзя и в обход интерфейса', (await callDb(people.p1, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id } })).status === 400 && count('payments', '1=1') === '0');

    console.log('4. Организатор предлагает условия, автор выбирает');
    const org = await openAs(browser, 'org');
    await openCard(org, id);
    await press(org, '[data-meet-form-v101="propose"]');
    check('в форме условий поле «Срок сбора группы»', /Срок сбора группы/.test(await modalText(org)));
    // Сценарий про «в названии суббота, а встреча в воскресенье» не должен зависеть от дня запуска теста:
    // берём ближайшее (не раньше чем через 3 дня) воскресенье по времени Екатеринбурга, в котором работает страница.
    const ekbDay = offset => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Yekaterinburg' }).format(new Date(new Date(Date.now() + offset * 86400000).setMinutes(0, 0, 0)));
    let sunday = 3; while (ekbDay(sunday) !== 'Sun') sunday += 1;
    await fillTerms(org, { days: sunday, deadlineDays: sunday - 1, address: 'ул. Ленина, 5, манеж', price: 500, note: 'Манишки есть' });
    await press(org, '.meet-form-v101 [type=submit]');
    await openCard(author, id);
    const offerId = admin(`select id from gimi_meet_private.proposals where meet_id = ${q(id)}`);
    await press(author, `[data-meet-act-v101="accept"][data-proposal="${offerId}"]`);
    const chosen = await modalText(author);
    check('автору подсказано обновить название: в нём суббота, а встреча в воскресенье', /В названии — суббота, а встреча назначена на воскресенье, \d+ [а-я]+/.test(chosen) && await author.locator('.overlay.show .meet-dayclash-v101 [data-meet-form-v101="rename"]').count() === 1 && /Футбол в субботу вечером/.test(chosen), chosen);
    await openCard(guest, id);
    const clashGuest = await modalText(guest);
    check('название не изменено молча; участнику показан настоящий день, без кнопки правки', /Футбол в субботу вечером/.test(clashGuest) && /встреча назначена на воскресенье/.test(clashGuest) && await guest.locator('.overlay.show [data-meet-form-v101="rename"]').count() === 0, clashGuest);
    check('в карточке основная дата — из условий, пожелание «предварительно» больше не показывается', !/предварительно/.test(clashGuest) && (clashGuest.match(/вс, \d+ [а-я]+ в \d\d:00/g) || []).length >= 2, clashGuest);
    await shot(guest, 'm-01b-day-clash');
    await goMeet(guest);
    const feedDate = await guest.locator(`[data-meet-card-v101="${id}"]`).innerText();
    check('в ленте та же дата из условий', /вс, \d+ [а-я]+ в \d\d:00/.test(feedDate) && !/предварительно/.test(feedDate), feedDate);
    check('условия выбраны: видны место, время, цена, аванс 30% и срок', /Собираем группу/.test(chosen) && /ул\. Ленина, 5, манеж/.test(chosen) && /500 ₽ с человека/.test(chosen) && /Аванс 30%/.test(chosen) && /150 ₽ сейчас, 350 ₽ на месте/.test(chosen) && /Сбор до/.test(chosen), chosen);

    console.log('4a. Срок сбора и название');
    await openCard(author, id);
    await press(author, '.meet-dayclash-v101 [data-meet-form-v101="rename"]');
    check('в форме названия объяснено, зачем его править', /Встреча назначена на воскресенье/.test(await modalText(author)) && await author.inputValue('.overlay.show [name=title]') === 'Футбол в субботу вечером');
    await author.fill('.overlay.show [name=title]', 'Футбол в воскресенье вечером');
    await press(author, '.meet-form-v101 [type=submit]');
    check('автор обновил название — подсказка исчезла', /Футбол в воскресенье вечером/.test(await modalText(author)) && await author.locator('.overlay.show .meet-dayclash-v101').count() === 0 && admin(`select title from gimi_meet_private.meets where id = ${q(id)}`) === 'Футбол в воскресенье вечером', await modalText(author));
    check('чужой человек название изменить не может', (await callDb(people.p1, 'gimi_meet_v101', { p_action: 'rename', p_data: { id, title: 'Чужое название' } })).status === 400);
    await openCard(org, id);
    await press(org, '[data-meet-form-v101="change"]');
    const startValue = await org.inputValue('.overlay.show [name=starts_at]');
    await org.fill('.overlay.show [name=confirm_deadline]', startValue);
    await press(org, '.meet-form-v101 [type=submit]');
    check('форма не даёт поставить срок сбора на время начала', /Срок сбора должен быть раньше начала встречи/.test(await toastText(org)) && await org.locator('.overlay.show .meet-form-v101').count() === 1);
    check('сервер тоже отклоняет срок сбора на время начала', /раньше начала встречи/.test((await callDb(people.org, 'gimi_meet_v101', { p_action: 'change_terms', p_data: { id, confirm_deadline: new Date(startValue).toISOString() } })).body));
    await org.evaluate(() => closeModal());
    // Старая запись: срок сбора равен началу (как у опубликованного примера). Создаём её напрямую в тестовой базе.
    const legacy = JSON.parse((await callDb(people.author, 'gimi_meet_v101', { p_action: 'create', p_data: { title: 'Старая запись с неверным сроком', format: 'football', city: 'Екатеринбург', needed: 4 } })).body).id;
    await callDb(people.org, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: legacy, starts_at: future(72), confirm_deadline: future(48), address: 'Старый зал, ул. Прежняя, 1', price: 800 } });
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'accept', p_data: { id: legacy, proposal_id: admin(`select id from gimi_meet_private.proposals where meet_id = ${q(legacy)}`) } });
    admin(`update gimi_meet_private.proposals set confirm_deadline = starts_at where meet_id = ${q(legacy)}`);
    await openCard(p1, legacy);
    const legacyText = await modalText(p1);
    check('старая запись: участнику сказано, что организатор должен исправить срок, время не выдумано', /Срок сбора совпадает с началом встречи/.test(legacyText) && /Сбор до \/ нужно исправить/.test(legacyText) && await p1.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 0 && await p1.locator('.overlay.show .meet-join-v101 button:disabled').count() === 1, legacyText);
    check('старая запись: сервер не принимает новые подтверждения', /Организатор должен исправить условия/.test((await callDb(people.p1, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id: legacy } })).body) && count('payments', `meet_id = ${q(legacy)}`) === '0');
    await shot(p1, 'm-01c-legacy-deadline');
    await openCard(org, legacy);
    await press(org, '[data-meet-form-v101="change"]');
    check('организатору предложено исправить срок, поле срока пустое', /Сейчас срок совпадает с началом — выбери время/.test(await modalText(org)) && await org.inputValue('.overlay.show [name=confirm_deadline]') === '');
    await fillTerms(org, { deadlineDays: 2 });
    await press(org, '.meet-form-v101 [type=submit]');
    await openCard(p1, legacy);
    check('после исправления срока место снова можно занять', await p1.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 1 && !/нужно исправить/.test(await modalText(p1)));
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'cancel', p_data: { id: legacy, reason: 'Проверка завершена' } });

    console.log('5. Два действия на карточке и условия перед оплатой (телефон)');
    await openCard(p1, id);
    const two = await p1.evaluate(() => {
      const m = document.querySelector('.overlay.show .modal'), join = m.querySelector('[data-meet-form-v101="pay"]'), like = m.querySelector('[data-meet-act-v101="uninterest"],[data-meet-act-v101="interest"]');
      const a = join.getBoundingClientRect(), b = like.getBoundingClientRect(), sa = getComputedStyle(join), sb = getComputedStyle(like);
      return { join: join.innerText, like: like.innerText, stacked: a.bottom <= b.top && Math.abs(a.left - b.left) < 2 && Math.abs(a.width - b.width) < 2, wide: a.width > innerWidth * .7, differ: sa.backgroundColor !== sb.backgroundColor };
    });
    check('кнопка «Участвую · аванс 30% · 150 ₽» — сумма посчитана из цены', two.join === 'Участвую · аванс 30% · 150 ₽', two);
    check('на телефоне два действия одно под другим и выглядят по-разному', two.stacked && two.wide && two.differ, two);
    const brief = await p1.evaluate(() => { const b = document.querySelector('.overlay.show .meet-brief-v101'), j = document.querySelector('.overlay.show [data-meet-form-v101="pay"]'), t = document.querySelector('.overlay.show .meet-join-v101 .meet-test-v101'); return { text: b.innerText.replace(/\n+/g, ' / '), near: j.getBoundingClientRect().top - b.getBoundingClientRect().bottom < 90, test: t ? t.innerText : '', testAbove: !!t && t.getBoundingClientRect().bottom <= j.getBoundingClientRect().top }; });
    check('рядом с основной кнопкой: место, время, срок, сумма сейчас и остаток', /Где \/ ул\. Ленина, 5, манеж \/ Когда \/ вс, \d+ [а-я]+ в \d\d:00 \/ Сбор до \/ сб, \d+ [а-я]+ в \d\d:00 \/ Сейчас \/ 150 ₽ — аванс 30% \/ На месте \/ 350 ₽/.test(brief.text) && brief.near, brief);
    check('тестовый режим помечен до нажатия кнопки', /Тестовый режим\. Деньги не списываются/.test(brief.test) && brief.testAbove, brief);
    check('карточка с двумя действиями без вылезающих блоков', (await audit(p1)).length === 0, await audit(p1));
    await p1.locator('.overlay.show .meet-interest-v101').scrollIntoViewIfNeeded(); await p1.waitForTimeout(250);
    await shot(p1, 'm-02-two-actions');
    await press(p1, '[data-meet-form-v101="pay"]');
    const sheet = await modalText(p1);
    check('перед оплатой показаны все условия и та же дата', /Футбол в воскресенье вечером/.test(sheet) && /Когда \/ вс, \d+ [а-я]+ в \d\d:00/.test(sheet) && /ул\. Ленина, 5, манеж/.test(sheet) && /500 ₽ с человека/.test(sheet) && /Сбор до/.test(sheet) && /Манишки есть/.test(sheet), sheet);
    check('перед оплатой показаны 30%: 150 сейчас, 350 на месте, всего 500', /Сейчас — аванс 30% \/ 150 ₽/.test(sheet) && /На месте — остаток \/ 350 ₽/.test(sheet) && /Всего с человека \/ 500 ₽/.test(sheet), sheet);
    check('перед оплатой показаны правила возврата', /Когда аванс вернётся полностью/.test(sheet) && /группа не набралась/.test(sheet) && /площадка не подтвердила бронь/.test(sheet), sheet);
    const boxes = await p1.evaluate(() => [...document.querySelectorAll('.overlay.show [data-meet-pay-v101] input[type=checkbox]')].map(b => ({ name: b.name, on: b.checked, text: b.closest('label').innerText.trim() })));
    check('две отдельные галочки, обе изначально пустые', boxes.length === 2 && boxes.every(b => !b.on) && boxes[0].text === 'Подтверждаю, что мне исполнилось 18 лет' && boxes[1].text === 'Я прочитал(а) и принимаю правила участия', boxes);
    check('рядом ссылка на действующие правила и их редакция; галочка не выдаётся за проверку возраста', await p1.locator('.overlay.show .meet-consent-v101 a[href="./rules.html#meet"]').count() === 1 && /редакция от 3 декабря 2026/.test(sheet) && /ГИММИ не проверяет документы/.test(sheet), sheet);
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('без галочек оплата не начинается', /Отметь, что тебе исполнилось 18 лет/.test(await toastText(p1)) && count('payments', '1=1') === '0' && await p1.locator('.overlay.show [data-meet-pay-v101]').count() === 1);
    await p1.check('.overlay.show [data-meet-pay-v101] input[name=adult]');
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('только с галочкой 18+ оплата не начинается', /Отметь, что принимаете правила участия/.test(await toastText(p1)) && count('payments', '1=1') === '0');
    await p1.uncheck('.overlay.show [data-meet-pay-v101] input[name=adult]'); await p1.check('.overlay.show [data-meet-pay-v101] input[name=rules]');
    await p1.waitForTimeout(400);
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('только с галочкой правил оплата не начинается', /Отметь, что тебе исполнилось 18 лет/.test(await toastText(p1)) && count('payments', '1=1') === '0', [await toastText(p1), count('payments', '1=1'), await p1.evaluate(() => [...document.querySelectorAll('.overlay.show [data-meet-pay-v101] input[type=checkbox]')].map(b => b.checked))]);
    const bare = data => callDbRaw(people.p1, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id, ...data } });
    const version = admin(`select value from gimi_meet_private.config where key = 'rules_version'`);
    check('сервер отклоняет запись без любой из галочек и со старой версией правил', /исполнилось 18 лет/.test((await bare({})).body) && /исполнилось 18 лет/.test((await bare({ rules: true, rules_version: version })).body) && /Примите правила участия/.test((await bare({ adult: true, rules_version: version })).body) && /обновились/.test((await bare({ adult: true, rules: true, rules_version: '2020-01-01' })).body) && count('payments', '1=1') === '0' && count('consents', '1=1') === '0');
    await p1.check('.overlay.show [data-meet-pay-v101] input[name=adult]');
    check('явная пометка тестового режима', /Тестовый режим\. Настоящая оплата не подключена/.test(sheet));
    check('просмотр условий ещё не создал платёж и не занял место', count('payments', '1=1') === '0');
    check('экран условий без вылезающих блоков', (await audit(p1)).length === 0, await audit(p1));
    await shot(p1, 'm-03-pay-terms');
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    await p1.waitForSelector('.overlay.show [data-meet-provider-box-v101]');
    const prov = await modalText(p1);
    check('страница оплаты помечена как тестовая, без списания', /Тестовая оплата — деньги не списываются/.test(prov) && /Данные карты не нужны/.test(prov) && /К оплате сейчас \/ 150 ₽/.test(prov), prov);
    check('полей для данных карты нет', await p1.locator('.overlay.show .modal input, .overlay.show .modal textarea').count() === 0);
    check('идёт отсчёт удержания места', /Место держим за тобой ещё \/? ?\d+:\d\d/.test(prov), prov);
    check('сохранены версия правил и время принятия', admin(`select rules_version || '|' || adult_confirmed || '|' || (accepted_at > now() - interval '1 minute') || '|' || action from gimi_meet_private.consents where user_id = ${q(people.p1)} and meet_id = ${q(id)}`) === version + '|true|true|pay_start');
    check('удержание создано, но место ещё не оплачено', count('payments', `meet_id = ${q(id)} and status = 'pending' and amount = 150`) === '1' && count('confirmations', `meet_id = ${q(id)}`) === '0');
    check('страница оплаты без вылезающих блоков', (await audit(p1)).length === 0, await audit(p1));
    await shot(p1, 'm-04-test-provider');
    // Пользователь «вернулся на сайт», не оплатив: место не должно стать оплаченным
    await p1.reload({ waitUntil: 'load' }); await p1.waitForFunction(() => typeof user !== 'undefined' && !!user && !!window.gimiMeetV101, null, { timeout: 20000 }); await p1.waitForTimeout(1200);
    await openCard(p1, id);
    const back = await modalText(p1);
    check('возврат на сайт без подтверждения провайдера не даёт место', /Заверши оплату аванса 150 ₽/.test(back) && !/Место за тобой/.test(back) && count('confirmations', `meet_id = ${q(id)}`) === '0', back);
    await openCard(guest, id);
    check('другие видят «оплачивают сейчас», а не занятое место', /0 \/ заняли место/.test(await modalText(guest)) && /1 \/ оплачивают сейчас/.test(await modalText(guest)), await modalText(guest));
    await press(p1, '[data-meet-provider-v101]');
    await press(p1, '[data-meet-test-v101="succeed"]');
    const paid = await modalText(p1);
    check('после подтверждения провайдера место за участником', /Место за тобой\. Аванс 150 ₽ внесён, на месте — 350 ₽/.test(paid) && /Оплата подтверждена/.test(await toastText(p1)), paid);
    check('успешная оплата подтвердила ровно одно место', count('confirmations', `meet_id = ${q(id)} and state = 'confirmed'`) === '1' && count('payments', `meet_id = ${q(id)} and status = 'paid'`) === '1');
    check('оплатившему не предлагают платить ещё раз', await p1.locator('.overlay.show [data-meet-form-v101="pay"], .overlay.show [data-meet-act-v101="pay_start"]').count() === 0);
    await shot(p1, 'm-05-paid');
    const p1pay = payOf(id, 'p1', 'paid');
    hook('dup-1', 'payment.succeeded', p1pay, 150); hook('dup-1', 'payment.succeeded', p1pay, 150); hook('dup-2', 'payment.succeeded', p1pay, 150);
    check('повторные уведомления провайдера не дублируют оплату и место', count('confirmations', `meet_id = ${q(id)} and state = 'confirmed'`) === '1' && count('payments', `meet_id = ${q(id)}`) === '1' && count('payments', `meet_id = ${q(id)} and status = 'paid'`) === '1');
    check('повторный старт оплаты не создаёт второй платёж', (await callDb(people.p1, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id } })).status === 200 && count('payments', `meet_id = ${q(id)}`) === '1');

    console.log('6. Сбой, отказ и истёкшее время оплаты освобождают место (десктоп)');
    await openCard(p2, id);
    const twoDesk = await p2.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), a = m.querySelector('[data-meet-form-v101="pay"]').getBoundingClientRect(), b = m.querySelector('[data-meet-act-v101="uninterest"]').getBoundingClientRect(); return a.bottom <= b.top; });
    check('десктоп: два действия различимы и не сливаются', twoDesk);
    check('десктоп: карточка без вылезающих блоков', (await audit(p2)).length === 0, await audit(p2));
    await shot(p2, 'd-01-two-actions');
    await press(p2, '[data-meet-form-v101="pay"]');
    check('десктоп: экран условий без вылезающих блоков', (await audit(p2)).length === 0, await audit(p2));
    await shot(p2, 'd-02-pay-terms');
    await agree(p2);
    await press(p2, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    await p2.waitForSelector('.overlay.show [data-meet-provider-box-v101]');
    check('десктоп: страница оплаты без вылезающих блоков', (await audit(p2)).length === 0, await audit(p2));
    await shot(p2, 'd-03-test-provider');
    await press(p2, '[data-meet-test-v101="fail"]');
    const failedPay = await modalText(p2);
    check('сбой оплаты: место освобождено, можно повторить', /Оплата не прошла — место освобождено/.test(failedPay) && await p2.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 1 && count('confirmations', `meet_id = ${q(id)}`) === '1', failedPay);
    await toProvider(p2, id);
    await press(p2, '[data-meet-act-v101="pay_cancel"]');
    check('отказ от оплаты: место освобождено', /Оплата отменена, место освобождено/.test(await toastText(p2)) && count('payments', `meet_id = ${q(id)} and status = 'pending'`) === '0' && await p2.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 1);
    await toProvider(p2, id);
    admin(`update gimi_meet_private.payments set hold_until = now() - interval '1 minute' where meet_id = ${q(id)} and status = 'pending'`);
    await openCard(guest, id);
    check('истёкшее удержание: место снова свободно для других', !/оплачивают сейчас/.test(await modalText(guest)) && /1 \/ заняли место/.test(await modalText(guest)), await modalText(guest));
    await openCard(p2, id);
    check('истёкшее время оплаты: участнику сказано, что место освобождено', /Время на оплату истекло — место освобождено/.test(await modalText(p2)) && await p2.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 1, await modalText(p2));
    await payOk(p2, id);
    check('после повторной попытки оплата прошла, мест занято 2', /Место за тобой/.test(await modalText(p2)) && count('confirmations', `meet_id = ${q(id)} and state = 'confirmed'`) === '2');
    await shot(p2, 'd-04-paid');

    console.log('7. Двое на последнее место, резерв без оплаты');
    const racers = [players.p3, players.p4];
    for (const page of racers) { await openCard(page, id); await press(page, '[data-meet-form-v101="pay"]'); await agree(page); }
    await Promise.all(racers.map(page => page.evaluate(() => document.querySelector('.overlay.show [data-meet-pay-v101] [data-meet-act-v101="pay_start"]').click())));
    await players.p3.waitForTimeout(1800);
    const onPay = await Promise.all(racers.map(page => page.locator('.overlay.show [data-meet-provider-box-v101]').count()));
    const w = onPay.indexOf(1), won = racers[w], lost = racers[1 - w];
    check('последнее место удержано только за одним', onPay[0] + onPay[1] === 1 && count('payments', `meet_id = ${q(id)} and status = 'pending'`) === '1', onPay);
    const lostText = await modalText(lost);
    check('второму предложен резерв без оплаты', /Последнее место только что заняли/.test(await toastText(lost)) && /Все места заняты/.test(lostText) && /Встать в резерв — без оплаты/.test(lostText) && await lost.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 0, lostText);
    await shot(lost, 'm-06-full-reserve-offer');
    await press(lost, '[data-meet-form-v101="reserve"]');
    const reserveSheet = await modalText(lost);
    check('перед резервом те же две пустые галочки, без суммы к оплате', /Резерв бесплатный и место не занимает/.test(reserveSheet) && !/Сейчас — аванс/.test(reserveSheet) && await lost.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]:checked').count() === 0 && await lost.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]').count() === 2, reserveSheet);
    await press(lost, '[data-meet-pay-v101] [data-meet-act-v101="reserve"]');
    check('без галочек в резерв не встать', /Отметь, что тебе исполнилось 18 лет/.test(await toastText(lost)) && count('confirmations', `user_id = ${q(people[lost.who])}`) === '0' && /Примите правила участия|исполнилось 18/.test((await callDbRaw(people[lost.who], 'gimi_meet_v101', { p_action: 'reserve', p_data: { id } })).body));
    await agree(lost);
    await press(lost, '[data-meet-pay-v101] [data-meet-act-v101="reserve"]');
    check('в резерве: очередь видна, платёж не создан', /Ты в резерве, твоя очередь — 1\. Платить не нужно/.test(await modalText(lost)) && count('payments', `user_id = ${q(people[lost.who])}`) === '0', await modalText(lost));
    await press(won, '[data-meet-test-v101="succeed"]');
    check('в базе ровно 3 оплаченных места при 3 нужных — переполнения нет', count('confirmations', `meet_id = ${q(id)} and state = 'confirmed'`) === '3' && count('payments', `meet_id = ${q(id)} and status = 'paid'`) === '3');
    await openCard(guest, id);
    const ready = await modalText(guest);
    check('«Группа собрана», но «зал забронирован» не показан', /Группа собрана, ждём бронь/.test(ready) && /1\. Группа \/ собрана \/ 2\. Площадка \/ ждём бронь/.test(ready) && /организатор подтверждает площадку и отмечает это отдельно/.test(ready) && !/Площадка подтверждена/.test(ready), ready);
    await shot(guest, 'm-07-group-ready');

    console.log('8. Отказ с возвратом; «Возвращено» только после подтверждения');
    await openCard(p1, id);
    await press(p1, '[data-meet-act-v101="decline"]');
    const refunding = await modalText(p1);
    check('после отказа: «возврат оформляется», а не «возвращено»', /Возврат 150 ₽ оформляется/.test(refunding) && !/Возвращено \d/.test(refunding) && /возврат аванса оформляется/.test(await toastText(p1)), refunding);
    check('в базе возврат ждёт подтверждения', count('payments', `id = ${q(p1pay)} and status = 'refund_pending'`) === '1');
    await goMeet(p1);
    check('в ленте пометка «Возврат аванса оформляется»', /Возврат аванса оформляется/.test(await p1.locator(`[data-meet-card-v101="${id}"]`).innerText()));
    await shot(p1, 'm-08-refund-pending-feed');
    await openCard(p1, id);
    await shot(p1, 'm-09-refund-pending');
    await press(p1, '[data-meet-test-v101="refund_done"]');
    check('после подтверждения провайдера: «Возвращено 150 ₽»', /Возвращено 150 ₽/.test(await modalText(p1)) && count('payments', `id = ${q(p1pay)} and status = 'refunded'`) === '1', await modalText(p1));
    await shot(p1, 'm-10-refunded');
    hook('ref-dup', 'refund.succeeded', p1pay, 150); hook('ref-dup', 'refund.succeeded', p1pay, 150); hook('ref-dup-2', 'refund.succeeded', p1pay, 150); hook('late-ok', 'payment.succeeded', p1pay, 150);
    check('повторные уведомления не дублируют возврат и не возвращают место', count('payments', `id = ${q(p1pay)} and status = 'refunded'`) === '1' && count('payments', `user_id = ${q(people.p1)}`) === '1' && count('confirmations', `meet_id = ${q(id)} and user_id = ${q(people.p1)} and state = 'confirmed'`) === '0');
    await openCard(lost, id);
    check('первый из резерва видит освободившееся место и уведомление', /Место освободилось — твоя очередь в резерве/.test(await modalText(lost)) && /Освободилось место/.test(admin(`select string_agg(title, '|') from public.notifications where recipient_id = ${q(people[lost.who])}`)), await modalText(lost));
    check('новичок не обходит резерв', (JSON.parse((await callDb(people.p1, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id } })).body).result) !== 'hold');
    await press(lost, '[data-meet-form-v101="pay"]');
    check('при оплате из резерва галочки снова пустые', await lost.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]:checked').count() === 0);
    await agree(lost);
    await press(lost, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    await press(lost, '[data-meet-test-v101="succeed"]');
    check('резерв оплатил аванс и занял место', /Место за тобой/.test(await modalText(lost)) && count('confirmations', `meet_id = ${q(id)} and state = 'confirmed'`) === '3');

    console.log('9. Изменение условий после оплаты');
    await openCard(org, id);
    check('организатор видит имена занявших место, но не контакты', /Кто занял место \(3\)/.test(await modalText(org)) && !/79990000000|test\.local/.test(await org.evaluate(() => document.getElementById('modal').innerHTML)));
    await press(org, '[data-meet-form-v101="change"]');
    check('форма изменения предупреждает про оплативших', /каждый оплативший сам примет новые условия или вернёт аванс/.test(await modalText(org)));
    await fillTerms(org, { price: 600 });
    await press(org, '.meet-form-v101 [type=submit]');
    check('после изменения цены занятых мест 0 — подтверждение не перенесено молча', /600 ₽ с человека/.test(await modalText(org)) && /0 \/ заняли место/.test(await modalText(org)), await modalText(org));
    await openCard(won, id);
    const stale = await modalText(won);
    check('оплатившему показаны новые условия и выбор', /Условия изменились после твоей оплаты/.test(stale) && /600 ₽ с человека/.test(stale) && /Согласен с новыми условиями/.test(stale) && /Отказаться и вернуть 150 ₽/.test(stale) && /на месте — 450 ₽/.test(stale), stale);
    check('экран выбора без вылезающих блоков', (await audit(won)).length === 0, await audit(won));
    await shot(won, 'm-11-terms-changed');
    await goMeet(won);
    check('в ленте пометка «нужно твоё решение»', /нужно твоё решение/.test(await won.locator(`[data-meet-card-v101="${id}"]`).innerText()));
    await openCard(won, id);
    await press(won, '[data-meet-act-v101="reconfirm"]');
    check('согласие с новыми условиями сохраняет место без второй оплаты', /Место за тобой/.test(await modalText(won)) && count('payments', `user_id = ${q(people[won.who])}`) === '1', await modalText(won));
    await openCard(p2, id);
    await press(p2, '[data-meet-act-v101="decline"]');
    check('несогласный отказался: запущен полный возврат', /Возврат 150 ₽ оформляется/.test(await modalText(p2)) && count('payments', `user_id = ${q(people.p2)} and status = 'refund_pending' and amount = 150`) === '1', await modalText(p2));
    await shot(p2, 'd-05-refund-after-change');
    await openCard(lost, id); await press(lost, '[data-meet-act-v101="reconfirm"]');
    await openCard(p1, id);
    check('новому участнику аванс считается от новой цены: 180 ₽', (await p1.locator('.overlay.show [data-meet-form-v101="pay"]').innerText()) === 'Участвую · аванс 30% · 180 ₽' && /Сейчас \/ 180 ₽ — аванс 30% \/ На месте \/ 420 ₽/.test(await modalText(p1)));
    await payOk(p1, id);
    check('группа собрана заново на новых условиях', admin(`select status from gimi_meet_private.meets where id = ${q(id)}`) === 'group_ready' && count('payments', `meet_id = ${q(id)} and status = 'paid' and user_id = ${q(people.p1)} and amount = 180`) === '1');

    console.log('10. Бронь отмечает только организатор');
    await openCard(p1, id);
    check('участник не видит кнопок организатора', await p1.locator('.overlay.show [data-meet-act-v101="mark_booked"],.overlay.show [data-meet-form-v101="change"],.overlay.show [data-meet-form-v101="cancel"],.overlay.show [data-meet-act-v101="no_booking"]').count() === 0);
    await openCard(org, id);
    check('у организатора есть «Площадка не подтвердила бронь»', await org.locator('.overlay.show [data-meet-act-v101="no_booking"]').count() === 1);
    await shot(org, 'm-12-organizer');
    await press(org, '[data-meet-act-v101="mark_booked"]');
    await openCard(guest, id);
    check('после отметки организатора статус «Площадка подтверждена»', /Площадка подтверждена/.test(await modalText(guest)) && /2\. Площадка \/ подтверждена/.test(await modalText(guest)), await modalText(guest));

    console.log('11. Площадка не подтвердила бронь и отмена автором: полный возврат всем');
    const make = async (title, needed) => JSON.parse((await callDb(people.author, 'gimi_meet_v101', { p_action: 'create', p_data: { title, format: 'karting', city: 'Тюмень', needed, budget: 1200 } })).body).id;
    const kart = await make('Картинг в пятницу', 2);
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: kart, starts_at: future(72), confirm_deadline: future(48), address: 'Картинг-центр, ул. Гоночная, 1', price: 1000 } });
    check('аванс 30% от 1000 ₽ — 300 ₽', (await (async () => { await openCard(p1, kart); return p1.locator('.overlay.show [data-meet-form-v101="pay"]').innerText(); })()) === 'Участвую · аванс 30% · 300 ₽');
    await payOk(p1, kart); await payOk(players.p3, kart);
    check('группа собрана на картинге', admin(`select status from gimi_meet_private.meets where id = ${q(kart)}`) === 'group_ready');
    await openCard(author, kart);
    await press(author, '[data-meet-act-v101="no_booking"]');
    check('встреча закрыта, оба аванса ушли на возврат', count('payments', `meet_id = ${q(kart)} and status = 'refund_pending' and amount = 300`) === '2' && count('payments', `meet_id = ${q(kart)} and status = 'paid'`) === '0', await modalText(author));
    await openCard(p1, kart);
    const closed = await modalText(p1);
    check('участник видит причину и «возврат оформляется»', /Возврат 300 ₽ оформляется/.test(closed) && !/Возвращено \d/.test(closed) && !/заняли место/.test(closed) && /Мест и брони нет/.test(closed), closed);
    await shot(p1, 'm-13-no-booking-refund');
    check('участнику пришло уведомление', /возврат|верн/i.test(admin(`select string_agg(title || ' ' || body, '|') from public.notifications where recipient_id = ${q(people.p1)}`)));
    const bowl = await make('Боулинг в воскресенье', 4);
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: bowl, starts_at: future(72), confirm_deadline: future(48), address: 'Боулинг «Шар», пр. Мира, 3', price: 800 } });
    await payOk(p2, bowl);
    await openCard(author, bowl);
    await press(author, '[data-meet-form-v101="cancel"]');
    check('форма отмены обещает полный возврат авансов', /Внесённые авансы вернутся участникам полностью/.test(await modalText(author)));
    await author.fill('.overlay.show [name=reason]', 'Зал закрыт');
    await press(author, '.meet-form-v101 [type=submit]');
    check('отмена автором: аванс 240 ₽ ушёл на возврат', /Встреча отменена\. Зал закрыт/.test(await modalText(author)) && count('payments', `meet_id = ${q(bowl)} and status = 'refund_pending' and amount = 240`) === '1', await modalText(author));
    await openCard(p2, bowl);
    await press(p2, '[data-meet-test-v101="refund_done"]');
    check('после подтверждения возврата — «Возвращено 240 ₽»', /Возвращено 240 ₽/.test(await modalText(p2)), await modalText(p2));
    await shot(p2, 'd-06-refunded-after-cancel');

    console.log('12. Группа не набралась к сроку');
    const late = await make('Квиз в среду', 5);
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: late, starts_at: future(72), confirm_deadline: future(48), address: 'Бар «Вопрос», ул. Умная, 7', price: 400 } });
    await payOk(players.p4, late);
    admin(`update gimi_meet_private.proposals set confirm_deadline = now() - interval '1 minute' where meet_id = ${q(late)} and status = 'accepted'`);
    await openCard(players.p4, late);
    const expired = await modalText(players.p4);
    check('срок прошёл, группа не набралась: встреча закрыта, аванс на возврате', admin(`select status from gimi_meet_private.meets where id = ${q(late)}`) === 'expired' && /Возврат 120 ₽ оформляется/.test(expired) && count('payments', `meet_id = ${q(late)} and status = 'refund_pending'`) === '1', expired);
    await shot(players.p4, 'm-14-expired-refund');

    console.log('13. Бесплатная встреча, лента, «Состоялось», прямая ссылка');
    const free = await make('Настолки в четверг', 3);
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: free, starts_at: future(72), confirm_deadline: future(48), address: 'Антикафе, ул. Тихая, 2', price: 0 } });
    await openCard(p1, free);
    check('бесплатная встреча: «Участвую · бесплатно», без оплаты', (await p1.locator('.overlay.show [data-meet-form-v101="join"]').innerText()) === 'Участвую · бесплатно' && await p1.locator('.overlay.show [data-meet-form-v101="pay"]').count() === 0);
    await press(p1, '[data-meet-form-v101="join"]');
    check('бесплатная запись тоже требует две галочки', await p1.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]').count() === 2 && /Встреча бесплатная: аванс не нужен/.test(await modalText(p1)));
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('без галочек бесплатная запись не проходит', count('confirmations', `meet_id = ${q(free)}`) === '0');
    await agree(p1);
    await press(p1, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('бесплатное участие подтверждено без платежа', /Ты участвуешь/.test(await modalText(p1)) && count('payments', `meet_id = ${q(free)}`) === '0' && count('confirmations', `meet_id = ${q(free)} and state = 'confirmed'`) === '1', await modalText(p1));
    await goMeet(guest);
    await shot(guest, 'm-15-feed');
    check('лента на телефоне без вылезающих блоков', (await audit(guest)).length === 0, await audit(guest));
    const activeFeed = await pageText(guest);
    check('в общей ленте только актуальные встречи: отменённых и истёкших нет', !/Отменено|Срок истёк/.test(activeFeed) && !/Картинг в пятницу|Боулинг в воскресенье|Квиз в среду/.test(activeFeed) && /Настолки в четверг/.test(activeFeed), activeFeed);
    check('обещания «встреча состоится» больше нет', !/встреча состоится/.test(activeFeed) && /Сначала собираем группу, потом организатор подтверждает площадку/.test(await guest.locator('.meet-lead-v101').textContent())); // 164.3.19: описание — в свёрнутом «Как это работает»
    await guest.click('[data-meet-scope-v101="history"]'); await guest.waitForTimeout(900);
    const past = await pageText(guest);
    check('отменённые встречи остались в «Истории»', /Картинг в пятницу/.test(past) && /Боулинг в воскресенье/.test(past) && /Квиз в среду/.test(past) && /Отменено/.test(past), past);
    check('в отменённой карточке нет «N из M заняли место»', !/заняли место/.test(past) && !/\d+ из \d+/.test(past) && /Мест и брони нет/.test(past), past);
    await shot(guest, 'm-16-history');
    const linkedPast = await guest.context().newPage();
    await linkedPast.goto(`http://localhost:${PORT}/index.html?meet=${kart}`, { waitUntil: 'load' });
    await linkedPast.waitForSelector(`.overlay.show [data-meet-detail-v101="${kart}"]`, { timeout: 20000 }).catch(() => {});
    const pastCard = await modalText(linkedPast);
    check('отменённая встреча открывается по прямой ссылке, без действующих мест и кнопок участия', /Встреча отменена\. Площадка не подтвердила бронь/.test(pastCard) && !/заняли место/.test(pastCard) && await linkedPast.locator('.overlay.show [data-meet-form-v101="pay"], .overlay.show [data-meet-act-v101="interest"]').count() === 0, pastCard);
    await linkedPast.close();
    await guest.click('[data-meet-scope-v101="active"]'); await guest.waitForTimeout(900);
    await guest.click('#meetFormatsV101 [data-meet-format-v101="football"]'); await guest.waitForTimeout(900);
    check('фильтр по формату работает', await guest.locator('[data-meet-card-v101]').count() === 1 && /Футбол в /.test(await pageText(guest)));
    await guest.click('#meetFormatsV101 [data-meet-format-v101=""]'); await guest.waitForTimeout(700);
    await goMeet(p1); await p1.click('[data-meet-scope-v101="mine"]'); await p1.waitForTimeout(900);
    check('вкладка «Мои» показывает встречи участника', await p1.locator('[data-meet-card-v101]').count() >= 3);
    admin(`update gimi_meet_private.proposals set starts_at = now() - interval '1 hour', confirm_deadline = now() - interval '2 hours' where meet_id = ${q(id)} and status = 'accepted'`);
    await openCard(author, id);
    await press(author, '[data-meet-act-v101="mark_done"]');
    check('автор отметил, что встреча состоялась; авансы не возвращаются', /Встреча состоялась/.test(await modalText(author)) && count('payments', `meet_id = ${q(id)} and status = 'paid'`) === '3');
    await press(author, '[data-meet-act-v101="repeat"]'); await author.waitForTimeout(1200);
    const again = admin(`select id from gimi_meet_private.meets where repeat_of = ${q(id)}`);
    check('«Собраться снова» не переносит места и авансы', /^[0-9a-f-]{36}$/.test(again) && count('confirmations', `meet_id = ${q(again)}`) === '0' && count('payments', `meet_id = ${q(again)}`) === '0');
    const desk = await openAs(browser, 'p3', true);
    await goMeet(desk);
    check('десктоп: лента без вылезающих блоков', (await audit(desk)).length === 0, await audit(desk));
    await shot(desk, 'd-07-feed');
    const linked = await desk.context().newPage();
    linked.on('dialog', dialog => dialog.accept());
    await linked.goto(`http://localhost:${PORT}/index.html?meet=${again}`, { waitUntil: 'load' });
    await linked.waitForSelector(`.overlay.show [data-meet-detail-v101="${again}"]`, { timeout: 20000 }).catch(() => {});
    check('прямая ссылка ?meet= открывает желание', await linked.locator(`.overlay.show [data-meet-detail-v101="${again}"]`).count() === 1);

    console.log('13a. Ссылка на встречу: гость, вход с возвратом в карточку, отменённая встреча');
    const linkMeet = JSON.parse((await callDb(people.author, 'gimi_meet_v101', { p_action: 'create', p_data: { title: 'Волейбол для проверки ссылки', format: 'sport', city: 'Екатеринбург', needed: 6 } })).body).id;
    await callDb(people.org, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: linkMeet, starts_at: future(96), confirm_deadline: future(72), address: 'Спортзал, ул. Мячная, 4', price: 400 } });
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'accept', p_data: { id: linkMeet, proposal_id: admin(`select id from gimi_meet_private.proposals where meet_id = ${q(linkMeet)}`) } });
    await openCard(author, linkMeet);
    await author.evaluate(() => { window.__shared = null; navigator.share = async data => { window.__shared = data; }; });
    await press(author, '[data-meet-share-v101]');
    const shared = await author.evaluate(() => window.__shared);
    check('«Поделиться ссылкой» даёт ссылку именно на эту встречу', !!shared && shared.url === `http://localhost:${PORT}/index.html?meet=${linkMeet}` && /Волейбол для проверки ссылки/.test(shared.title), shared);
    for (const desktop of [false, true]) {
      const tag = desktop ? 'десктоп' : 'телефон', who = desktop ? 'link2' : 'link1';
      const visitor = await openAs(browser, null, desktop, who);
      await visitor.goto(shared.url, { waitUntil: 'load' });
      await visitor.waitForSelector(`.overlay.show [data-meet-detail-v101="${linkMeet}"]`, { timeout: 20000 }).catch(() => {});
      const landed = await modalText(visitor);
      check(`${tag}: гость по ссылке попадает в карточку встречи, а не на главную или в ленту`, await visitor.locator(`.overlay.show [data-meet-detail-v101="${linkMeet}"]`).count() === 1 && /Волейбол для проверки ссылки/.test(landed) && /Спортзал, ул\. Мячная, 4/.test(landed) && /Участвую · аванс 30% · 120 ₽/.test(landed) && /Мне интересно/.test(landed), landed);
      check(`${tag}: карточка по ссылке без вылезающих блоков`, (await audit(visitor)).length === 0, await audit(visitor));
      await shot(visitor, (desktop ? 'd' : 'm') + '-20-guest-link');
      await press(visitor, desktop ? '[data-meet-act-v101="interest"]' : '[data-meet-form-v101="pay"]');
      check(`${tag}: для «${desktop ? 'Мне интересно' : 'Участвую'}» гостю предложен вход`, /Вход в ГИММИ/.test(await modalText(visitor)));
      await visitor.fill('.overlay.show input[name=email]', who + '@test.local');
      await visitor.fill('.overlay.show input[name=password]', 'secret-password');
      await visitor.click('.overlay.show button[type=submit][value=login]');
      await visitor.waitForSelector(`.overlay.show [data-meet-detail-v101="${linkMeet}"]`, { timeout: 20000 }).catch(() => {});
      await visitor.waitForTimeout(800);
      const afterLogin = await modalText(visitor);
      check(`${tag}: после входа открыта та же карточка`, await visitor.evaluate(() => typeof user !== 'undefined' && !!user && mode === 'meet') && await visitor.locator(`.overlay.show [data-meet-detail-v101="${linkMeet}"]`).count() === 1, afterLogin);
      check(`${tag}: после входа ничего не сделано за человека — ни интереса, ни записи, ни оплаты`, count('interests', `meet_id = ${q(linkMeet)} and user_id = ${q(people[who])}`) === '0' && count('confirmations', `user_id = ${q(people[who])}`) === '0' && count('payments', `user_id = ${q(people[who])}`) === '0' && count('consents', `user_id = ${q(people[who])}`) === '0' && /Мне интересно/.test(afterLogin) && !/снять отметку/.test(afterLogin) && await visitor.locator('.overlay.show [data-meet-pay-v101], .overlay.show [data-meet-provider-box-v101]').count() === 0, afterLogin);
      await press(visitor, '[data-meet-form-v101="pay"]');
      check(`${tag}: галочки после входа пустые`, await visitor.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]').count() === 2 && await visitor.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]:checked').count() === 0);
      check(`${tag}: экран с галочками без вылезающих блоков`, (await audit(visitor)).length === 0, await audit(visitor));
      await shot(visitor, (desktop ? 'd' : 'm') + '-21-consent');
      await agree(visitor);
      await press(visitor, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
      await press(visitor, '[data-meet-test-v101="succeed"]');
      check(`${tag}: тестовая запись взрослого проходит, согласие сохранено`, /Место за тобой/.test(await modalText(visitor)) && count('payments', `user_id = ${q(people[who])} and status = 'paid'`) === '1' && count('consents', `user_id = ${q(people[who])} and meet_id = ${q(linkMeet)}`) === '1', await modalText(visitor));
      await visitor.context().close();
    }
    const goneGuest = await openAs(browser, null);
    await goneGuest.goto(`http://localhost:${PORT}/index.html?meet=${kart}`, { waitUntil: 'load' });
    await goneGuest.waitForSelector(`.overlay.show [data-meet-detail-v101="${kart}"]`, { timeout: 20000 }).catch(() => {});
    const goneText = await modalText(goneGuest);
    check('отменённая встреча по ссылке: «Отменено» и переход к актуальным', /Отменено/.test(goneText) && /Встреча отменена/.test(goneText) && /Картинг/.test(goneText) && await goneGuest.locator('.overlay.show [data-meet-active-v101]').count() === 1, goneText);
    await shot(goneGuest, 'm-22-cancelled-link');
    await press(goneGuest, '[data-meet-active-v101]');
    check('кнопка ведёт в ленту актуальных встреч', await goneGuest.evaluate(() => mode === 'meet' && !document.querySelector('.overlay.show')) && await goneGuest.locator('[data-meet-card-v101]').count() > 0 && !/Отменено/.test(await pageText(goneGuest)));
    await goneGuest.context().close();

    console.log('13b. Младше 18 и обновление правил');
    admin(`insert into gimi_meet_private.age_blocks (user_id, note) values (${q(people.kid)}, 'тест: подтверждённо младше 18')`);
    const kid = await openAs(browser, 'kid');
    await openCard(kid, linkMeet);
    const kidText = await modalText(kid);
    check('аккаунт с подтверждённым возрастом младше 18: кнопок участия нет, объяснение есть', /Участие во встречах доступно только с 18 лет/.test(kidText) && await kid.locator('.overlay.show [data-meet-form-v101="pay"], .overlay.show [data-meet-form-v101="join"], .overlay.show [data-meet-form-v101="reserve"]').count() === 0 && await kid.locator('.overlay.show [data-meet-act-v101="interest"]').count() === 1, kidText);
    await shot(kid, 'm-23-minor');
    check('сервер не допускает его даже с обеими галочками', /только с 18 лет/.test((await callDb(people.kid, 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id: linkMeet } })).body) && /только с 18 лет/.test((await callDb(people.kid, 'gimi_meet_v101', { p_action: 'reserve', p_data: { id: linkMeet } })).body) && count('payments', `user_id = ${q(people.kid)}`) === '0' && count('consents', `user_id = ${q(people.kid)}`) === '0');
    await press(kid, '[data-meet-act-v101="interest"]');
    check('«Мне интересно» для него работает как раньше', count('interests', `meet_id = ${q(linkMeet)} and user_id = ${q(people.kid)}`) === '1');
    await kid.context().close();
    await openCard(players.p3, linkMeet);
    await press(players.p3, '[data-meet-form-v101="pay"]');
    await agree(players.p3);
    admin(`update gimi_meet_private.config set value = '2026-12-20' where key = 'rules_version'`);
    await press(players.p3, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('правила обновились, пока экран был открыт: запись не прошла, просят принять новую редакцию', /Правила участия обновились/.test(await toastText(players.p3)) && count('payments', `meet_id = ${q(linkMeet)} and user_id = ${q(people.p3)}`) === '0', await toastText(players.p3));
    await players.p3.waitForSelector(`.overlay.show [data-meet-detail-v101="${linkMeet}"]`);
    await press(players.p3, '[data-meet-form-v101="pay"]');
    check('при следующей записи показана новая редакция и пустые галочки', /редакция от 20 декабря 2026/.test(await modalText(players.p3)) && await players.p3.locator('.overlay.show [data-meet-pay-v101] input[type=checkbox]:checked').count() === 0, await modalText(players.p3));
    await agree(players.p3);
    await press(players.p3, '[data-meet-pay-v101] [data-meet-act-v101="pay_start"]');
    check('после принятия новой редакции запись проходит, сохранена новая версия', await players.p3.locator('.overlay.show [data-meet-provider-box-v101]').count() === 1 && admin(`select rules_version from gimi_meet_private.consents where user_id = ${q(people.p3)} and meet_id = ${q(linkMeet)}`) === '2026-12-20');
    await press(players.p3, '[data-meet-act-v101="pay_cancel"]');

    console.log('13c. Книжный клуб вместо картинга');
    await goMeet(author);
    const chips = await author.evaluate(() => [...document.querySelectorAll('#meetFormatsV101 [data-meet-format-v101]')].map(b => b.innerText.trim()));
    check('в фильтрах «Книжный клуб», «Картинга» нет', chips.includes('Книжный клуб') && !chips.includes('Картинг'), chips);
    check('в разделе пример про книжный клуб, не про картинг', /в книжный клуб/.test(await author.locator('.meet-lead-v101').textContent()) && !/картинг/i.test((await pageText(author)).split('/')[1] || ''));
    await author.click('#meet [data-meet-new-v101]'); await author.waitForSelector('.overlay.show .meet-form-v101');
    const radios = await author.evaluate(() => [...document.querySelectorAll('.overlay.show .meet-radio-v101')].map(r => r.innerText.trim()));
    check('в форме создания «Книжный клуб», «Картинга» нет', radios.includes('Книжный клуб') && !radios.includes('Картинг'), radios);
    await author.locator('.overlay.show .meet-radio-v101', { hasText: 'Книжный клуб' }).click();
    check('подсказка названия — про книгу', /книг/i.test(await author.getAttribute('.overlay.show [name=title]', 'placeholder')));
    await author.fill('.overlay.show [name=title]', 'Читаем «Мастера и Маргариту»');
    await author.fill('.overlay.show [name=date]', await author.evaluate(() => { const d = new Date(Date.now() + 6 * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }));
    await author.fill('.overlay.show [name=needed]', '5');
    await press(author, '.meet-form-v101 [type=submit]');
    const bookId = admin(`select id from gimi_meet_private.meets where format = 'book'`);
    check('встреча книжного клуба создана', /^[0-9a-f-]{36}$/.test(bookId) && /Книжный клуб/.test(await modalText(author)), await modalText(author));
    await shot(author, 'm-24-book-club');
    const oldKart = JSON.parse((await callDb(people.org, 'gimi_meet_v101', { p_action: 'create', p_data: { title: 'Старый картинг в субботу', format: 'karting', city: 'Екатеринбург', needed: 4 } })).body).id;
    await goMeet(guest);
    await guest.click('#meetFormatsV101 [data-meet-format-v101="book"]'); await guest.waitForTimeout(900);
    const bookFeed = await pageText(guest);
    check('фильтр «Книжный клуб» показывает книжный клуб и не показывает картинг', await guest.locator('[data-meet-card-v101]').count() === 1 && /Мастера и Маргариту/.test(bookFeed) && !/Старый картинг/.test(bookFeed), bookFeed);
    await shot(guest, 'm-25-book-filter');
    await guest.click('#meetFormatsV101 [data-meet-format-v101=""]'); await guest.waitForTimeout(900);
    const oldCard = await guest.locator(`[data-meet-card-v101="${oldKart}"]`).innerText();
    check('старая карточка картинга на месте в общей ленте и подписана «Картинг»', /Картинг/.test(oldCard) && /Старый картинг в субботу/.test(oldCard), oldCard);
    const oldLink = await guest.context().newPage();
    await oldLink.goto(`http://localhost:${PORT}/index.html?meet=${oldKart}`, { waitUntil: 'load' });
    await oldLink.waitForSelector(`.overlay.show [data-meet-detail-v101="${oldKart}"]`, { timeout: 20000 }).catch(() => {});
    check('ссылка на старую встречу по картингу работает', /Старый картинг в субботу/.test(await modalText(oldLink)) && /Картинг/.test(await modalText(oldLink)) && admin(`select format from gimi_meet_private.meets where id = ${q(oldKart)}`) === 'karting');
    await oldLink.close();
    const deskBook = await openAs(browser, 'p2', true);
    await goMeet(deskBook);
    await deskBook.click('#meetFormatsV101 [data-meet-format-v101="book"]'); await deskBook.waitForTimeout(900);
    check('десктоп: фильтр «Книжный клуб» работает, лента без вылезающих блоков', await deskBook.locator('[data-meet-card-v101]').count() === 1 && (await audit(deskBook)).length === 0, await audit(deskBook));
    await shot(deskBook, 'd-25-book-filter');
    await deskBook.context().close();

    console.log('13d. «Позовите на следующую»');
    const mk = async (who, data) => JSON.parse((await callDb(people[who], 'gimi_meet_v101', { p_action: 'create', p_data: { needed: 4, city: 'Екатеринбург', ...data } })).body).id;
    const fullMeet = await mk('author', { title: 'Футбол в четверг вечером', format: 'football', needed: 2 });
    await callDb(people.org, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: fullMeet, starts_at: future(96), confirm_deadline: future(72), address: 'Манеж, ул. Полевая, 2', price: 0 } });
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'accept', p_data: { id: fullMeet, proposal_id: admin(`select id from gimi_meet_private.proposals where meet_id = ${q(fullMeet)}`) } });
    for (const who of ['p1', 'p2']) await callDb(people[who], 'gimi_meet_v101', { p_action: 'pay_start', p_data: { id: fullMeet } });
    const snap = id => admin(`select (select count(*) from gimi_meet_private.interests where meet_id = ${q(id)}) || '/' || (select count(*) from gimi_meet_private.confirmations where meet_id = ${q(id)}) || '/' || (select count(*) from gimi_meet_private.payments where meet_id = ${q(id)})`);
    const subs = (who, where = `status = 'active'`) => count('next_subs', `user_id = ${q(people[who])} and ${where}`);
    const notices = who => admin(`select count(*) from public.notifications where recipient_id = ${q(people[who])} and title = 'Идём вместе: новый сбор'`);
    const before107 = snap(fullMeet), waiter = players.p3;
    await openCard(waiter, fullMeet);
    const fullText = await modalText(waiter);
    check('заполненная карточка: мест нет, кнопка «Позовите на следующую» есть', /Все места заняты/.test(fullText) && await waiter.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1 && /Место не бронируется/.test(fullText), fullText);
    check('карточка с новой кнопкой без вылезающих блоков', (await audit(waiter)).length === 0, await audit(waiter));
    await shot(waiter, 'm-30-next-button');
    await press(waiter, '[data-meet-next-v101="on"]');
    const onText = await modalText(waiter);
    check('после нажатия: «Сообщим, когда появится новый сбор на футбол в Екатеринбурге»', /Сообщим, когда появится новый сбор на футбол в Екатеринбурге/.test(onText) && await waiter.locator('.overlay.show [data-meet-next-v101="off"]').innerText() === 'Отменить уведомление', onText);
    check('подписка одна; место, интерес и оплата не тронуты', subs('p3') === '1' && snap(fullMeet) === before107 && count('confirmations', `meet_id = ${q(fullMeet)} and user_id = ${q(people.p3)}`) === '0', [subs('p3'), snap(fullMeet), before107]);
    await shot(waiter, 'm-31-next-on');
    for (let i = 0; i < 3; i += 1) await callDbRaw(people.p3, 'gimi_meet_next_v107', { p_action: 'on', p_id: fullMeet });
    check('повторные нажатия не создают дублей', count('next_subs', `user_id = ${q(people.p3)}`) === '1');
    await press(waiter, '[data-meet-next-v101="off"]');
    check('«Отменить уведомление» снимает подписку и возвращает кнопку', subs('p3') === '0' && /Уведомление отменено/.test(await toastText(waiter)) && await waiter.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1);
    const quiet = await mk('org', { title: 'Футбол, пока никто не ждёт', format: 'football' });
    check('после отмены уведомление не приходит', notices('p3') === '0');
    await callDb(people.org, 'gimi_meet_v101', { p_action: 'cancel', p_data: { id: quiet, reason: 'проверка' } });
    await openCard(waiter, fullMeet);
    await press(waiter, '[data-meet-next-v101="on"]');
    check('подписаться заново можно', subs('p3') === '1');

    const deskWaiter = await openAs(browser, 'p4', true);
    await openCard(deskWaiter, kart);
    check('десктоп, отменённая карточка: «Отменено» и кнопка «Позовите на следующую»', /Отменено/.test(await modalText(deskWaiter)) && await deskWaiter.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1 && (await audit(deskWaiter)).length === 0, await audit(deskWaiter));
    await press(deskWaiter, '[data-meet-next-v101="on"]');
    const kartCity = admin(`select city from gimi_meet_private.meets where id = ${q(kart)}`);
    check('десктоп: подписка с отменённой карточки берёт её город и формат', /Сообщим, когда появится новый сбор на картинг в /.test(await modalText(deskWaiter)) && count('next_subs', `user_id = ${q(people.p4)} and status = 'active' and format = 'karting' and city = ${q(kartCity)}`) === '1', await modalText(deskWaiter));
    await shot(deskWaiter, 'd-31-next-cancelled');
    await openCard(deskWaiter, linkMeet);
    await press(deskWaiter, '[data-meet-next-v101="on"]');
    check('десктоп: активная карточка — подписка на другой формат отдельная', subs('p4') === '2' && /на спорт в Екатеринбурге/.test(await modalText(deskWaiter)), await modalText(deskWaiter));

    const nextGuest = await openAs(browser, null, false, 'next1');
    await nextGuest.goto(`http://localhost:${PORT}/index.html?meet=${fullMeet}`, { waitUntil: 'load' });
    await nextGuest.waitForSelector(`.overlay.show [data-meet-detail-v101="${fullMeet}"]`, { timeout: 20000 }).catch(() => {});
    check('гость видит кнопку в карточке', await nextGuest.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1);
    await press(nextGuest, '[data-meet-next-v101="on"]');
    check('гостю для подписки предложен вход', /Вход в ГИММИ/.test(await modalText(nextGuest)));
    await nextGuest.fill('.overlay.show input[name=email]', 'next1@test.local');
    await nextGuest.fill('.overlay.show input[name=password]', 'secret-password');
    await nextGuest.click('.overlay.show button[type=submit][value=login]');
    await nextGuest.waitForSelector(`.overlay.show [data-meet-detail-v101="${fullMeet}"]`, { timeout: 20000 }).catch(() => {});
    await nextGuest.waitForTimeout(800);
    check('после входа та же карточка, подписки нет — её не оформили за человека', await nextGuest.locator(`.overlay.show [data-meet-detail-v101="${fullMeet}"]`).count() === 1 && count('next_subs', `user_id = ${q(people.next1)}`) === '0' && await nextGuest.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1, await modalText(nextGuest));
    await nextGuest.context().close();

    await mk('org', { title: 'Волейбол, другой формат', format: 'sport', city: 'Тюмень' });
    await mk('org', { title: 'Футбол в другом городе', format: 'football', city: 'Тюмень' });
    await mk('org', { title: 'Кино, другой формат', format: 'cinema' });
    await callDb(people.author, 'gimi_meet_v101', { p_action: 'rename', p_data: { id: fullMeet, title: 'Футбол в четверг после работы' } });
    await callDb(people.org, 'gimi_meet_v101', { p_action: 'propose', p_data: { id: fullMeet, starts_at: future(100), confirm_deadline: future(72), address: 'Манеж, ул. Полевая, 2', price: 0 } });
    check('другой город, другой формат и правки текущей встречи уведомлений не дают', notices('p3') === '0' && subs('p3') === '1' && notices('p4') === '0', [notices('p3'), notices('p4')]);
    const mine = await mk('p3', { title: 'Футбол от самого ждущего', format: 'football' });
    check('своя же новая встреча не считается «следующей»', notices('p3') === '0' && subs('p3') === '1');
    await callDb(people.p3, 'gimi_meet_v101', { p_action: 'cancel', p_data: { id: mine, reason: 'проверка' } });
    const fresh = await mk('org', { title: 'Футбол в среду на новом поле', format: 'football', city: 'екатеринбург' });
    check('подходящая новая встреча: ровно одно уведомление, подписка завершена', notices('p3') === '1' && subs('p3') === '0' && subs('p3', `status = 'sent' and sent_meet_id = ${q(fresh)}`) === '1' && notices('p1') === '0', [notices('p3'), subs('p3')]);
    await mk('org', { title: 'Ещё один футбол позже', format: 'football' });
    check('следующие встречи повторно не уведомляют; чужие подписки не тронуты', notices('p3') === '1' && subs('p4') === '2');
    await waiter.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); return openNotifications(); });
    await waiter.waitForTimeout(1200);
    if (!await waiter.locator('.overlay.show [data-meet-notice-v101]').count()) { await waiter.evaluate(() => setNoticeTabV36(noticeTabV36 === 'reply' ? 'other' : 'reply')); await waiter.waitForTimeout(400); }
    const noticeText = await modalText(waiter);
    check('уведомление в общем списке уведомлений ГИММИ, с кнопкой «Открыть встречу»', /Идём вместе: новый сбор/.test(noticeText) && /Футбол в среду на новом поле/.test(noticeText) && await waiter.locator('.overlay.show [data-meet-notice-v101]').count() === 1, noticeText);
    await shot(waiter, 'm-32-next-notice');
    await press(waiter, '[data-meet-notice-v101]');
    await waiter.waitForSelector(`.overlay.show [data-meet-detail-v101="${fresh}"]`, { timeout: 15000 }).catch(() => {});
    const freshText = await modalText(waiter);
    check('кнопка из уведомления ведёт прямо в карточку новой встречи', await waiter.locator(`.overlay.show [data-meet-detail-v101="${fresh}"]`).count() === 1 && /Футбол в среду на новом поле/.test(freshText) && await waiter.evaluate(() => mode === 'meet'), freshText);
    check('в новой карточке человек не записан и не отмечен; кнопка снова доступна', /Мне интересно/.test(freshText) && !/снять отметку/.test(freshText) && count('confirmations', `meet_id = ${q(fresh)}`) === '0' && count('interests', `meet_id = ${q(fresh)} and user_id = ${q(people.p3)}`) === '0' && await waiter.locator('.overlay.show [data-meet-next-v101="on"]').count() === 1, freshText);
    await shot(waiter, 'm-33-next-opened');
    await press(waiter, '[data-meet-act-v101="interest"]');
    check('«Мне интересно» рядом работает как раньше и подписку не создаёт', count('interests', `meet_id = ${q(fresh)} and user_id = ${q(people.p3)}`) === '1' && subs('p3') === '0' && /снять отметку/.test(await modalText(waiter)));
    await deskWaiter.context().close();

    console.log('14. Целостность');
    check('ни в одной встрече занятых мест не больше нужного', admin(`select count(*) from gimi_meet_private.meets m where (select count(*) from gimi_meet_private.confirmations c where c.meet_id = m.id and c.state = 'confirmed') > m.needed`) === '0');
    check('у каждого участника не больше одного действующего платежа на встречу', admin(`select count(*) from (select 1 from gimi_meet_private.payments where status in ('pending','paid') group by meet_id, user_id having count(*) > 1) x`) === '0');
    check('каждое уведомление провайдера обработано один раз', admin(`select count(*) = count(distinct event_id) from gimi_meet_private.provider_events`) === 't');
    check('ошибок JavaScript на страницах нет', problems.length === 0, problems);
  } catch (error) {
    failed += 1; console.log('FAIL  сценарий прерван — ' + (error.stack || error.message).slice(0, 700));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
