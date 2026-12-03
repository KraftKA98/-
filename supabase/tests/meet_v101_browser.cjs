// Браузерная проверка раздела «Кто со мной?» на собранном сайте.
// Запросы функций gimi_meet_* перехватываются и выполняются на ЛОКАЛЬНОЙ тестовой базе; вход подменяется тестовой сессией.
// Остальные запросы идут к серверу как от гостя и только на чтение: боевая база не изменяется.
// Запуск: node supabase/tests/meet_v101_browser.cjs [папка для снимков]
const { chromium, devices } = require('playwright');
const { execFile, execFileSync } = require('node:child_process');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const ROOT = path.resolve(__dirname, '../..'), PORT = 8791, SHOTS = process.argv[2] || '';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: 'postgres', PGDATABASE: 'gimi_test' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const admin = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const lit = value => value === null || value === undefined ? 'null' : typeof value === 'number' ? String(value) : typeof value === 'object' ? q(JSON.stringify(value)) + '::jsonb' : q(value);
function callDb(uid, fn, args) {
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;';
  const sql = `${who} select public.${fn}(${Object.entries(args || {}).map(([key, value]) => `${key} => ${lit(value)}`).join(', ')});`;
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

async function openAs(browser, name, desktop = false) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg' });
  const session = name ? fakeSession(name) : null, uid = name ? people[name] : null;
  if (session) await ctx.addInitScript(value => { try { localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', value); } catch {} }, JSON.stringify(session));
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const meet = url.pathname.match(/\/rest\/v1\/rpc\/(gimi_meet_[a-z0-9_]+)$/);
    if (meet) { const result = await callDb(uid, meet[1], JSON.parse(request.postData() || '{}')); return json(result.status, result.body); }
    if (!session) return route.continue(); // гость ходит на сервер как обычный посетитель
    if (url.pathname.startsWith('/auth/v1/user')) return json(200, session.user);
    if (url.pathname.startsWith('/auth/v1/token')) return json(200, session);
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname === '/rest/v1/profiles' && method === 'GET') {
      const row = { id: uid, display_name: 'Тест ' + name, city: 'Екатеринбург', role: 'buyer', created_at: '2026-01-01T00:00:00Z' };
      return json(200, /vnd\.pgrst\.object/.test(request.headers().accept || '') ? row : [row]);
    }
    // Тестовая сессия существует только в браузере: на сервер запросы уходят как гостевые и только на чтение.
    if (method === 'GET' || method === 'HEAD') return route.continue({ headers: { ...request.headers(), authorization: 'Bearer ' + request.headers().apikey } });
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
async function openCard(page, id) { await goMeet(page); await page.click(`[data-meet-card-v101="${id}"]`); await page.waitForSelector(`.overlay.show [data-meet-detail-v101="${id}"]`); await page.waitForTimeout(300); }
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

(async () => {
  admin('truncate gimi_meet_private.meets cascade; truncate public.notifications; delete from auth.users;');
  for (const name of ['author', 'org', 'org2', 'p1', 'p2', 'p3', 'p4']) {
    people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
  }
  await new Promise(resolve => server.listen(PORT, resolve));
  const browser = await chromium.launch();
  try {
    console.log('1. Гость: вход в раздел, пустая лента без выдуманных заявок');
    const guest = await openAs(browser, null);
    const dock = await guest.evaluate(() => { const want = document.querySelector('.bottom .want-dock-v66'), r = want.getBoundingClientRect(); return { visible: r.width > 40 && r.height > 40, centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 40, items: [...document.querySelectorAll('.bottom > *')].filter(n => n.getBoundingClientRect().width > 0).map(n => n.innerText.trim().split('\n').pop()) }; });
    check('кнопка «Хочу» осталась главной в нижнем меню', dock.visible && dock.centered && !dock.items.includes('Кто со мной?'), dock);
    const tile = guest.locator('.home-paths-v32 [data-meet-entry-v101]');
    await tile.scrollIntoViewIfNeeded();
    check('на главной есть плитка «Кто со мной?»', /Кто со мной\?/.test(await tile.innerText()));
    await shot(guest, 'm-01-home-tile');
    check('главная без горизонтальной прокрутки и вылезающих блоков', (await audit(guest)).filter(item => !/мелкая/.test(item)).length === 0, await audit(guest));
    await tile.click(); await guest.waitForTimeout(1200);
    check('плитка открывает раздел', await guest.evaluate(() => mode === 'meet' && document.getElementById('meet').classList.contains('active')));
    check('пустая лента: нет ни одной карточки', await guest.locator('[data-meet-card-v101]').count() === 0 && /Пока никто никого не позвал/.test(await pageText(guest)));
    await shot(guest, 'm-02-empty');
    await guest.click('.meet-head-v101 [data-meet-new-v101]'); await guest.waitForTimeout(500);
    check('гостю при создании предлагается вход', /Вход в Гими/.test(await modalText(guest)));
    await guest.evaluate(() => closeModal());
    check('«Все разделы» содержит «Кто со мной?»', await guest.evaluate(() => { openSectionsV40(); const ok = /Кто со мной\?/.test(document.getElementById('modal').innerText); closeModal(); return ok; }));
    await guest.evaluate(() => arrowBackV50?.()).catch(() => {});

    console.log('2. Автор создаёт футбол');
    const author = await openAs(browser, 'author');
    await goMeet(author);
    await author.click('.meet-head-v101 [data-meet-new-v101]'); await author.waitForSelector('.overlay.show .meet-form-v101');
    await shot(author, 'm-03-create-form');
    check('форма создания без вылезающих блоков', (await audit(author)).length === 0, await audit(author));
    await author.click('.overlay.show .meet-form-v101 [type=submit]'); await author.waitForTimeout(300);
    check('пустая форма не отправляется', await author.locator('.overlay.show .meet-form-v101').count() === 1 && /Напиши, что делаем/.test(await toastText(author)));
    await author.fill('.overlay.show [name=title]', 'Футбол в субботу вечером');
    check('город подставлен из профиля', await author.inputValue('.overlay.show [name=city]') === 'Екатеринбург');
    await author.fill('.overlay.show [name=time_hint]', 'Суббота, вечер');
    await author.fill('.overlay.show [name=needed]', '3');
    await author.fill('.overlay.show [name=budget]', '600');
    await author.fill('.overlay.show [name=description]', 'Играем на искусственном поле, уровень любой');
    await press(author, '.meet-form-v101 [type=submit]');
    const created = await modalText(author);
    check('после публикации открыта карточка желания', /Футбол в субботу вечером/.test(created) && /Собираем желающих/.test(created) && /это вы/.test(created), created);
    const id = admin(`select id from gimi_meet_private.meets where title = 'Футбол в субботу вечером'`);
    check('желание записано в тестовую базу', /^[0-9a-f-]{36}$/.test(id));
    await shot(author, 'm-04-author-detail');

    console.log('3. Гость видит желание, участники отмечают интерес');
    await goMeet(guest);
    const cardText = await guest.locator(`[data-meet-card-v101="${id}"]`).innerText();
    check('карточка: занятие, город, время, бюджет, счётчик, статус', /Футбол/.test(cardText) && /Екатеринбург/.test(cardText) && /Суббота, вечер/.test(cardText) && /до 600 ₽ с человека/.test(cardText) && /1 из 3/.test(cardText) && /Собираем желающих/.test(cardText), cardText);
    await openCard(guest, id);
    check('гость видит кнопку «Я бы сыграл», но не имена и контакты', /Я бы сыграл/.test(await modalText(guest)) && !/79990000000|test\.local|Кто подтвердил/.test(await modalText(guest)));
    await press(guest, '[data-meet-act-v101="interest"]');
    check('гостю при нажатии «Я бы сыграл» предлагается вход', /Вход в Гими/.test(await modalText(guest)));
    await guest.evaluate(() => closeModal());
    const players = {};
    for (const name of ['p1', 'p2', 'p3', 'p4']) {
      players[name] = await openAs(browser, name, name === 'p2');
      await openCard(players[name], id);
      await press(players[name], '[data-meet-act-v101="interest"]');
    }
    check('участник видит, что интерес отмечен', /Вы отметили интерес/.test(await modalText(players.p1)) && /Интерес отмечен/.test(await toastText(players.p4)));
    check('подтверждать до выбора условий нечего', await players.p1.locator('.overlay.show [data-meet-act-v101="confirm"]').count() === 0);
    await goMeet(guest);
    check('счётчик в ленте: 5 из 3 хотят участвовать', /5 из 3/.test(await guest.locator(`[data-meet-card-v101="${id}"]`).innerText()));

    console.log('4. Организаторы предлагают условия, автор выбирает');
    const org = await openAs(browser, 'org');
    await openCard(org, id);
    await press(org, '[data-meet-form-v101="propose"]');
    await shot(org, 'm-05-propose-form');
    check('форма условий без вылезающих блоков', (await audit(org)).length === 0, await audit(org));
    await fillTerms(org, { days: 3, deadlineDays: 4, address: 'ул. Ленина, 5, манеж', price: 550, note: 'Манишки есть' });
    await press(org, '.meet-form-v101 [type=submit]');
    check('срок подтверждения позже начала не принимается', /не позже начала/.test(await toastText(org)) && await org.locator('.overlay.show .meet-form-v101').count() === 1);
    await fillTerms(org, { deadlineDays: 2 });
    await press(org, '.meet-form-v101 [type=submit]');
    check('предложение отправлено, организатор видит его в карточке', /ул\. Ленина, 5, манеж/.test(await modalText(org)) && /Отозвать/.test(await modalText(org)), await modalText(org));
    const org2 = await openAs(browser, 'org2', true);
    await openCard(org2, id);
    await press(org2, '[data-meet-form-v101="propose"]');
    await fillTerms(org2, { days: 3, deadlineDays: 2, address: 'пр. Космонавтов, 12', price: 700 });
    await press(org2, '.meet-form-v101 [type=submit]');
    await openCard(author, id);
    const offers = await modalText(author);
    check('автор видит оба предложения', /ул\. Ленина, 5/.test(offers) && /пр\. Космонавтов, 12/.test(offers) && (offers.match(/Выбрать эти условия/g) || []).length === 2, offers);
    await shot(author, 'm-06-author-offers');
    check('участник не может выбрать условия', await players.p1.evaluate(async meetId => { await window.gimiMeetV101.open(meetId); await new Promise(r => setTimeout(r, 700)); return !document.querySelector('.overlay.show [data-meet-act-v101="accept"]'); }, id));
    const offerId = admin(`select id from gimi_meet_private.proposals where address like 'ул. Ленина%'`);
    await press(author, `[data-meet-act-v101="accept"][data-proposal="${offerId}"]`);
    const chosen = await modalText(author);
    check('автор принял предложение: видны точные условия', /Идёт подтверждение/.test(chosen) && /Условия встречи/.test(chosen) && /ул\. Ленина, 5, манеж/.test(chosen) && /550 ₽ с человека/.test(chosen) && /Подтвердить до/.test(chosen), chosen);

    console.log('5. Подтверждения и гонка за последнее место');
    for (const name of ['p1', 'p2']) { await openCard(players[name], id); await press(players[name], '[data-meet-act-v101="confirm"]'); }
    check('участник подтвердил участие', /Вы подтвердили участие/.test(await modalText(players.p1)));
    await openCard(guest, id);
    const split = await modalText(guest);
    check('интерес и подтверждения показаны раздельно', /5 \/ хотят участвовать/.test(split) && /2 \/ подтвердили/.test(split) && /3 \/ нужно/.test(split), split);
    await shot(guest, 'm-07-guest-terms');
    check('карточка с условиями без вылезающих блоков', (await audit(guest)).length === 0, await audit(guest));
    await openCard(players.p3, id); await openCard(players.p4, id);
    await Promise.all([players.p3, players.p4].map(page => page.evaluate(() => document.querySelector('.overlay.show [data-meet-act-v101="confirm"]').click())));
    await players.p3.waitForTimeout(1500);
    const race = [await modalText(players.p3), await modalText(players.p4)];
    const winner = race.findIndex(text => /Вы подтвердили участие/.test(text)), loser = 1 - winner;
    check('последнее место получил только один', winner >= 0 && /Все места заняты/.test(race[loser]) && /Встать в резерв/.test(race[loser]), race);
    check('в базе ровно 3 подтверждения', admin(`select count(*) from gimi_meet_private.confirmations where meet_id = ${q(id)} and state = 'confirmed'`) === '3');
    const lost = [players.p3, players.p4][loser], won = [players.p3, players.p4][winner];
    check('проигравший гонку получил понятное сообщение', /Последнее место только что заняли|Группа собрана/.test(await toastText(lost)) || /Все места заняты/.test(race[loser]));
    await press(lost, '[data-meet-act-v101="reserve"]');
    check('опоздавший встал в резерв и видит очередь', /Вы в резерве, ваша очередь — 1/.test(await modalText(lost)), await modalText(lost));
    await shot(lost, 'm-08-reserve');
    await openCard(guest, id);
    check('статус «Группа собрана», «Забронировано» ещё нет', /Группа собрана/.test(await modalText(guest)) && !/Организатор подтвердил бронь/.test(await modalText(guest)));

    console.log('6. Отказ освобождает место для резерва');
    await openCard(players.p1, id);
    await press(players.p1, '[data-meet-act-v101="decline"]');
    check('после отказа участник снова может подтвердить', /Место освобождено/.test(await toastText(players.p1)) && await players.p1.locator('.overlay.show [data-meet-act-v101="confirm"],.overlay.show [data-meet-act-v101="reserve"]').count() === 1);
    check('новичок не обходит резерв: p1 предлагается резерв', await players.p1.locator('.overlay.show [data-meet-act-v101="reserve"]').count() === 1);
    await openCard(lost, id);
    check('первый из резерва видит освободившееся место', /Место освободилось — вы первый в резерве/.test(await modalText(lost)));
    check('первый из резерва получил уведомление', /Освободилось место/.test(admin(`select string_agg(title, '|') from public.notifications where recipient_id = ${q(people[lost.who])}`)));
    await press(lost, '[data-meet-act-v101="confirm"]');
    check('резерв подтвердил участие, группа снова собрана', /Вы подтвердили участие/.test(await modalText(lost)) && /Группа собрана/.test(await modalText(lost)));

    console.log('7. Изменение цены сбрасывает подтверждения');
    await openCard(org, id);
    check('организатор видит имена подтвердивших, но не контакты', /Кто подтвердил \(3\)/.test(await modalText(org)) && !/79990000000|test\.local/.test(await org.evaluate(() => document.getElementById('modal').innerHTML)));
    await press(org, '[data-meet-form-v101="change"]');
    await fillTerms(org, { price: 650 });
    await press(org, '.meet-form-v101 [type=submit]');
    const changed = await modalText(org);
    check('цена изменена, подтверждения обнулены', /650 ₽ с человека/.test(changed) && /0 \/ подтвердили/.test(changed) && /Идёт подтверждение/.test(changed), changed);
    await openCard(won, id);
    check('участника просят подтвердить заново', /изменились/.test(await modalText(won)) && await won.locator('.overlay.show [data-meet-act-v101="confirm"]').count() === 1, await modalText(won));
    await shot(won, 'm-09-reconfirm');
    await goMeet(won);
    check('в ленте пометка «подтвердите заново»', /подтвердите заново/.test(await won.locator(`[data-meet-card-v101="${id}"]`).innerText()));
    for (const page of [won, lost, players.p2]) { await openCard(page, id); await press(page, '[data-meet-act-v101="confirm"]'); }
    check('группа собрана заново на новых условиях', admin(`select status from gimi_meet_private.meets where id = ${q(id)}`) === 'group_ready');

    console.log('8. Бронь вручную');
    await openCard(players.p2, id);
    check('участник не видит кнопок организатора', await players.p2.locator('.overlay.show [data-meet-act-v101="mark_booked"],.overlay.show [data-meet-form-v101="change"],.overlay.show [data-meet-form-v101="cancel"]').count() === 0);
    await openCard(org, id);
    await press(org, '[data-meet-act-v101="mark_booked"]');
    await openCard(guest, id);
    check('после отметки организатора статус «Забронировано»', /Забронировано/.test(await modalText(guest)) && /Организатор подтвердил бронь/.test(await modalText(guest)));
    await shot(guest, 'm-10-booked');

    console.log('9. Отмена');
    await goMeet(author);
    await author.click('.meet-head-v101 [data-meet-new-v101]'); await author.waitForSelector('.overlay.show .meet-form-v101');
    await author.locator('.overlay.show .meet-radio-v101', { hasText: 'Кино' }).click();
    check('подсказка названия меняется по формату', /показ/i.test(await author.getAttribute('.overlay.show [name=title]', 'placeholder')));
    await author.fill('.overlay.show [name=title]', 'Кино в пятницу');
    await author.fill('.overlay.show [name=city]', 'Тюмень');
    await author.fill('.overlay.show [name=needed]', '6');
    await press(author, '.meet-form-v101 [type=submit]');
    const cinema = admin(`select id from gimi_meet_private.meets where title = 'Кино в пятницу'`);
    check('для кино кнопка называется «Хочу участвовать»', await players.p1.evaluate(async meetId => { await window.gimiMeetV101.open(meetId); await new Promise(r => setTimeout(r, 700)); return document.querySelector('.overlay.show [data-meet-act-v101="interest"]')?.innerText; }, cinema) === 'Хочу участвовать');
    await press(players.p1, '[data-meet-act-v101="interest"]');
    await goMeet(guest);
    await guest.selectOption('#meetCityV101', 'Тюмень'); await guest.waitForTimeout(900);
    check('фильтр по городу', await guest.locator('[data-meet-card-v101]').count() === 1 && /Кино в пятницу/.test(await pageText(guest)));
    await guest.selectOption('#meetCityV101', ''); await guest.waitForTimeout(700);
    await press(author, '[data-meet-form-v101="cancel"]');
    await author.fill('.overlay.show [name=reason]', 'Зал закрыт');
    await press(author, '.meet-form-v101 [type=submit]');
    check('автор видит отмену с причиной', /Встреча отменена\. Зал закрыт/.test(await modalText(author)), await modalText(author));
    await goMeet(guest);
    check('отменённое показано в ленте со статусом', /Отменено/.test(await guest.locator(`[data-meet-card-v101="${cinema}"]`).innerText()));
    check('участнику пришло уведомление об отмене', /Встреча отменена/.test(admin(`select string_agg(title, '|') from public.notifications where recipient_id = ${q(people.p1)}`)));

    console.log('10. Фильтры ленты');
    await guest.click('#meetFormatsV101 [data-meet-format-v101="football"]'); await guest.waitForTimeout(900);
    check('фильтр по формату', await guest.locator('[data-meet-card-v101]').count() === 1 && /Футбол в субботу/.test(await pageText(guest)));
    await guest.click('#meetFormatsV101 [data-meet-format-v101="karting"]'); await guest.waitForTimeout(900);
    check('пустой фильтр объясняет, что делать', /По этому фильтру пока пусто/.test(await pageText(guest)));
    await guest.click('#meetFormatsV101 [data-meet-format-v101=""]'); await guest.waitForTimeout(700);
    await shot(guest, 'm-11-feed');
    check('лента на телефоне без вылезающих блоков', (await audit(guest)).length === 0, await audit(guest));
    await players.p1.evaluate(() => closeModal()); await goMeet(players.p1);
    await players.p1.click('[data-meet-scope-v101="mine"]'); await players.p1.waitForTimeout(900);
    check('вкладка «Мои» показывает желания участника', await players.p1.locator('[data-meet-card-v101]').count() === 2);

    console.log('11. Встреча состоялась, «Собраться снова»');
    admin(`update gimi_meet_private.proposals set starts_at = now() - interval '1 hour', confirm_deadline = now() - interval '2 hours' where meet_id = ${q(id)} and status = 'accepted'`);
    await openCard(author, id);
    await press(author, '[data-meet-act-v101="mark_done"]');
    check('автор отметил, что встреча состоялась', /Встреча состоялась/.test(await modalText(author)) && await author.locator('.overlay.show [data-meet-act-v101="repeat"]').count() === 1);
    check('участник не видит «Собраться снова»', await players.p2.evaluate(async meetId => { await window.gimiMeetV101.open(meetId); await new Promise(r => setTimeout(r, 700)); return !document.querySelector('.overlay.show [data-meet-act-v101="repeat"]'); }, id));
    await press(author, '[data-meet-act-v101="repeat"]'); await author.waitForTimeout(1200);
    const again = admin(`select id from gimi_meet_private.meets where repeat_of = ${q(id)}`);
    const fresh = await modalText(author);
    check('создано новое желание без подтверждений', /^[0-9a-f-]{36}$/.test(again) && again !== id && /Собираем желающих/.test(fresh) && /1 \/ хотят участвовать/.test(fresh) && !/Условия встречи/.test(fresh), fresh);
    check('в новом желании нет ни подтверждений, ни чужого интереса', admin(`select (select count(*) from gimi_meet_private.confirmations where meet_id = ${q(again)}) || '/' || (select count(*) from gimi_meet_private.interests where meet_id = ${q(again)})`) === '0/1');
    check('прежняя встреча осталась со статусом «состоялась»', admin(`select status from gimi_meet_private.meets where id = ${q(id)}`) === 'done');

    console.log('12. Десктоп, прямая ссылка, кнопка «Назад»');
    const desk = await openAs(browser, 'p2', true);
    await goMeet(desk);
    check('десктоп: карточки в несколько колонок', await desk.evaluate(() => { const cards = [...document.querySelectorAll('[data-meet-card-v101]')]; return cards.length >= 3 && cards[0].getBoundingClientRect().top === cards[1].getBoundingClientRect().top; }));
    check('десктоп: лента без вылезающих блоков', (await audit(desk)).length === 0, await audit(desk));
    await shot(desk, 'd-01-feed');
    await desk.click(`[data-meet-card-v101="${again}"]`); await desk.waitForSelector('.overlay.show [data-meet-detail-v101]'); await desk.waitForTimeout(300);
    check('десктоп: карточка желания без вылезающих блоков', (await audit(desk)).length === 0, await audit(desk));
    await shot(desk, 'd-02-detail');
    await desk.evaluate(() => arrowBackV50()); await desk.waitForTimeout(500);
    check('«Назад» закрывает карточку и оставляет раздел', await desk.evaluate(() => !document.querySelector('.overlay.show') && mode === 'meet'));
    await desk.evaluate(() => { navigate('home'); document.querySelector('.home-paths-v32 [data-meet-entry-v101]').scrollIntoView({ block: 'center' }); }); await desk.waitForTimeout(400);
    await shot(desk, 'd-03-home-tile');
    check('десктоп: главная без вылезающих блоков', (await audit(desk)).filter(item => !/мелкая/.test(item)).length === 0, await audit(desk));
    const linked = await (await desk.context().newPage());
    linked.on('dialog', dialog => dialog.accept());
    await linked.goto(`http://localhost:${PORT}/index.html?meet=${again}`, { waitUntil: 'load' });
    await linked.waitForSelector(`.overlay.show [data-meet-detail-v101="${again}"]`, { timeout: 20000 }).catch(() => {});
    check('прямая ссылка ?meet= открывает желание', await linked.locator(`.overlay.show [data-meet-detail-v101="${again}"]`).count() === 1 && !/meet=/.test(linked.url()));

    console.log('13. Живой счётчик');
    await openCard(guest, again);
    await openCard(players.p3, again);
    await press(players.p3, '[data-meet-act-v101="interest"]');
    await guest.waitForFunction(() => /2\s+хотят участвовать/.test(document.querySelector('.overlay.show .meet-numbers-v101')?.innerText || ''), null, { timeout: 30000 }).catch(() => {});
    check('счётчик у другого посетителя обновился сам', /2 \/ хотят участвовать/.test(await modalText(guest)), await modalText(guest));

    check('ошибок JavaScript на страницах нет', problems.length === 0, problems);
  } catch (error) {
    failed += 1; console.log('FAIL  сценарий прерван — ' + (error.stack || error.message).slice(0, 700));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
