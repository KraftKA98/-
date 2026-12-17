// Сквозная проверка «Хочу такое же» в браузере: телефон и компьютер, локальная тестовая база.
// Желания (таблица requests) и функции gimi_same_* / gimi_meet_* идут в локальную базу; остальное читается с сервера как гость, запись запрещена.
// Запуск: node supabase/tests/same_v108_browser.cjs [папка для скриншотов]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), PORT = 8131, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: 'gimi_test' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const admin = sql => execFileSync('psql', ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const asUser = (uid, sql) => { try { return { status: 200, body: admin(`${uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid }))}, false);` : 'set role anon;'} ${sql};`).split('\n').filter(Boolean).pop() || 'null' }; } catch (e) { return { status: 400, body: JSON.stringify({ message: (String(e.stderr).match(/ERROR:\s*(.*)/) || [])[1] || 'error', code: 'P0001' }) }; } };
const lit = v => v === null || v === undefined ? 'null' : Array.isArray(v) ? `array[${v.map(x => q(x) + '::uuid').join(',')}]::uuid[]` : typeof v === 'object' ? q(JSON.stringify(v)) + '::jsonb' : q(v);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => { const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(file, (error, data) => { if (error) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(data); }); });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const people = {};
function fakeSession(name) {
  const id = people[name], exp = Math.floor(Date.now() / 1000) + 86400;
  const u = { id, aud: 'authenticated', role: 'authenticated', email: name + '@test.local', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp, email: u.email })}.test`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'test-' + name, user: u };
}
let passed = 0, failed = 0; const problems = [];
function check(name, ok, detail = '') { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + (detail !== '' ? ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : '')); } }
const rows = where => JSON.parse(admin(`select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) from public.requests r where ${where}`));

async function openAs(browser, name, desktop = false, loginName = '', city = 'Екатеринбург') {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg' });
  let session = name ? fakeSession(name) : null, uid = name ? people[name] : null;
  if (session) await ctx.addInitScript(v => { try { localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v); } catch {} }, JSON.stringify(session));
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const fn = url.pathname.match(/\/rest\/v1\/rpc\/(gimi_(?:same|meet)_[a-z0-9_]+)$/);
    if (fn) { const args = JSON.parse(request.postData() || '{}'); const r = asUser(uid, `select to_jsonb(public.${fn[1]}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return json(r.status, r.body); }
    if (url.pathname === '/rest/v1/requests') {
      const single = /vnd\.pgrst\.object/.test(request.headers().accept || '');
      if (method === 'GET' || method === 'HEAD') {
        if (url.searchParams.get('or')) return json(200, []); // вторая страница постраничной загрузки — пустая
        const id = (url.searchParams.get('id') || '').match(/^eq\.(.+)$/)?.[1];
        const list = rows(`${id ? `r.id = ${q(id)}` : 'true'} and (not r.is_hidden or r.buyer_id = ${uid ? q(uid) : 'null'})`);
        return json(200, single ? (list[0] || null) : list);
      }
      if (method === 'POST') {
        if (!uid) return json(401, { message: 'нужен вход' });
        const body = JSON.parse(request.postData() || '{}'), record = Array.isArray(body) ? body[0] : body;
        page.posts = (page.posts || 0) + 1;
        const r = asUser(uid, `insert into public.requests select * from jsonb_populate_record(null::public.requests, ${q(JSON.stringify({ description: '', status: 'open', is_hidden: false, image_paths: [], revision: 0, valid_for_days: 30, quantity: 1, created_at: new Date().toISOString(), ...record }))}::jsonb) where (${q(record.buyer_id)})::uuid = auth.uid() returning to_jsonb(id)`);
        return json(r.status === 200 ? 201 : 409, r.status === 200 ? [] : r.body);
      }
      return json(200, []);
    }
    if (!session && loginName && url.pathname.startsWith('/auth/v1/token') && method === 'POST') { session = fakeSession(loginName); uid = people[loginName]; page.who = loginName; return json(200, session); }
    if (!session) return route.continue();
    if (url.pathname.startsWith('/auth/v1/user')) return json(200, session.user);
    if (url.pathname.startsWith('/auth/v1/token')) return json(200, session);
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname === '/rest/v1/profiles' && method === 'GET') { const row = { id: uid, display_name: 'Тест ' + (name || loginName), city, role: 'buyer', created_at: '2026-01-01T00:00:00Z' }; return json(200, /vnd\.pgrst\.object/.test(request.headers().accept || '') ? row : [row]); }
    if (method === 'GET' || method === 'HEAD') return route.continue({ headers: { ...request.headers(), authorization: 'Bearer ' + request.headers().apikey } });
    if (url.pathname.includes('/rest/v1/rpc/')) return json(200, 'null');
    return json(403, { message: 'Запись в боевую базу в тесте запрещена' });
  });
  const page = await ctx.newPage();
  page.who = name || 'guest'; page.errs = [];
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => { page.errs.push(e.message.slice(0, 200)); problems.push(`${page.who}: ${e.message.slice(0, 200)}`); });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return page;
}
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1500); };
async function openWish(page, id) { await page.evaluate(i => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(i); }, id); await page.waitForTimeout(700); }
async function overflow(page) { return page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); if (!m) return ['нет окна']; const out = []; for (const el of m.querySelectorAll('.same-box-v108, .same-box-v108 *, .same-note-v108, .same-hint-v108')) { const r = el.getBoundingClientRect(), b = m.getBoundingClientRect(); if (r.width && (r.left < b.left - 1 || r.right > b.right + 1)) out.push(el.className + ' вылезает'); if (el.matches('button') && r.height < 36) out.push('мелкая кнопка ' + Math.round(r.height)); } return out; }); }
const formValues = page => page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return f ? { title: f.elements.title.value, category: f.elements.category?.value || '', city: f.elements.city.value, budget: f.elements.budget.value, description: f.elements.description.value, photos: f.querySelectorAll('.photo-draft img, [data-photo-draft] img').length, all: [...f.elements].map(e => e.value || '').join(' | ') } : null; });
async function publish(page, { budget, city, title }) {
  const form = '.overlay.show .modal form';
  const next = async () => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(500); return true; } return false; };
  if (title != null) await page.fill(form + ' [name=title]', title);
  if (!await page.locator(form + ' [name=budget]').isVisible()) await next();
  if (city != null) await page.fill(form + ' [name=city]', city);
  await page.fill(form + ' [name=budget]', String(budget));
  for (let i = 0; i < 3 && !await page.locator(form + ' [type=submit]').isVisible(); i += 1) await next();
  const submit = page.locator(form + ' [type=submit]');
  await submit.scrollIntoViewIfNeeded(); await submit.click(); await page.waitForTimeout(700);
  // Предпросмотр: человек сам подтверждает публикацию. Двойное нажатие — проверка на дубль.
  const confirm = page.locator('#wishPublishConfirmV42');
  if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.dblclick({ delay: 30 }).catch(() => {}); }
  await page.waitForTimeout(3500);
}
const links = () => Number(admin('select count(*) from gimi_same_private.links'));
const total = () => Number(admin('select count(*) from public.requests'));
const sellerCards = page => page.evaluate(() => [...document.querySelectorAll('[data-s-wish-v100]')].map(n => ({ id: n.dataset.sWishV100, title: n.querySelector('b')?.innerText || '', badge: n.querySelector('[data-same-badge-v108]')?.innerText || '' })));
async function goSellers(page) { await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); navigate('sellers'); }); await page.waitForTimeout(1800); }

(async () => {
  admin('truncate gimi_same_private.links; delete from public.requests; delete from auth.users;');
  for (const name of ['author', 'seller', 'g1', 'g2', 'b1', 'b2']) people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
  const seed = (title, extra = {}) => admin(`insert into public.requests (buyer_id, title, description, category, city, budget, image_paths, expires_at) values (${q(people.author)}, ${q(title)}, ${q(extra.description || '')}, 'Диваны и кресла', ${q(extra.city || 'Екатеринбург')}, ${extra.budget || 45000}, ${extra.photos ? `array['${people.author}/x/secret-photo.jpg']` : `'{}'`}, now() + interval '20 days') returning id`);
  const SECRET = 'Звоните Ольге 8 912 345-67-89, ул. Малышева 31, кв. 7, после 19:00';
  const src = seed('Ищу угловой диван в Екатеринбурге до 45 000 ₽', { description: SECRET, photos: true });
  const personal = seed('Диван, звоните 8 912 345-67-89 Ольга');
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    console.log('1. Гость (телефон): кнопка → вход → черновик → бюджет → публикация');
    const guest = await openAs(browser, null, false, 'g1', 'Екатеринбург');
    if (process.env.DEBUG108) console.log('DEBUG', await guest.evaluate(() => ({ n: typeof requests !== 'undefined' ? requests.length : -1, titles: (requests || []).map(r => r.title).slice(0, 5) })), guest.errs);
    await openWish(guest, src);
    check('в карточке чужого открытого желания есть кнопка «Хочу такое же»', await guest.locator('.overlay.show [data-same-v108]').count() === 1 && (await guest.locator('.overlay.show [data-same-v108]').innerText()) === 'Хочу такое же', await modalText(guest));
    check('кнопка и пояснение помещаются на экране телефона', (await overflow(guest)).length === 0, await overflow(guest));
    await guest.locator('.overlay.show [data-same-v108]').scrollIntoViewIfNeeded(); await shot(guest, 'm-01-button');
    const before = total();
    await guest.click('.overlay.show [data-same-v108]'); await guest.waitForTimeout(900);
    check('гостю предложен вход, ничего не создано', /Вход в ГИММИ/.test(await modalText(guest)) && total() === before);
    await guest.fill('.overlay.show input[name=email]', 'g1@test.local'); await guest.fill('.overlay.show input[name=password]', 'secret-password');
    await guest.click('.overlay.show button[type=submit][value=login]');
    await guest.waitForSelector('.overlay.show .modal form [name=budget]', { timeout: 20000 }).catch(() => {});
    await guest.waitForTimeout(800);
    const draft = await formValues(guest);
    check('после входа открыт черновик нового желания', !!draft && /Новое желание/.test(await modalText(guest)), await modalText(guest));
    check('подставлены нейтральное название и категория', draft?.title === 'Угловой диван' && draft?.category === 'Диваны и кресла', draft);
    check('бюджет пуст — его указывает сам человек; описание и фото не скопированы', draft?.budget === '' && draft?.description === '' && draft?.photos === 0, draft);
    check('в форме нет телефона, адреса, имени автора и текста чужого описания', !!draft && !/912|Малышев|Ольг|Звоните|45 ?000|Тест author/.test(draft.all + ' ' + await modalText(guest)), draft?.all);
    check('пояснение: это отдельный запрос, описание, фото и контакты не копируются', /Это ваш отдельный запрос/.test(await modalText(guest)) && /не копируются/.test(await modalText(guest)));
    check('после входа ничего не опубликовано автоматически', total() === before && links() === 0);
    check('черновик помещается на экране телефона', (await overflow(guest)).length === 0, await overflow(guest));
    await shot(guest, 'm-02-draft');
    await publish(guest, { budget: 40000 });
    const mine = rows(`r.buyer_id = ${q(people.g1)}`);
    check('после публикации создано одно желание (двойное нажатие не дало дубль)', mine.length === 1 && guest.posts === 1, { rows: mine.length, posts: guest.posts, text: await modalText(guest) });
    check('это отдельный запрос со своим бюджетом, без чужих данных', mine[0]?.title === 'Угловой диван' && Number(mine[0]?.budget) === 40000 && mine[0]?.id !== src && !/912|Малышев|Ольг/.test(JSON.stringify(mine[0])) && (mine[0]?.image_paths || []).length === 0, mine[0]);
    check('связь с исходной карточкой сохранена один раз', links() === 1 && admin(`select source_request_id from gimi_same_private.links where request_id = ${q(mine[0]?.id)}`) === src);
    check('исходное желание не изменилось', JSON.stringify(rows(`r.id = ${q(src)}`)[0]).includes('Малышева 31') && rows(`r.id = ${q(src)}`)[0].status === 'open');
    await shot(guest, 'm-03-published');
    await openWish(guest, mine[0].id);
    check('в своём желании кнопки «Хочу такое же» нет', await guest.locator('.overlay.show [data-same-v108]').count() === 0 && /Угловой диван/.test(await modalText(guest)), await modalText(guest));
    check('ошибок на странице нет', guest.errs.length === 0, guest.errs);

    console.log('2. Продавец (компьютер): отдельный запрос и пометка');
    const seller = await openAs(browser, 'seller', true);
    await goSellers(seller);
    let cards = await sellerCards(seller);
    check('продавец видит новый запрос отдельной карточкой рядом с исходной', cards.some(c => c.id === mine[0].id && c.title === 'Угловой диван') && cards.some(c => c.id === src), cards);
    check('на исходной карточке пометка «1 покупатель ищет похожее в Екатеринбурге»', cards.find(c => c.id === src)?.badge === '1 покупатель ищет похожее в Екатеринбурге', cards);
    check('на единственной производной карточке пометки нет', cards.find(c => c.id === mine[0].id)?.badge === '', cards);
    await openWish(seller, mine[0].id);
    const sellerView = await modalText(seller);
    check('продавец открывает отдельный запрос: свой бюджет, свой чат, без данных исходного автора', /Угловой диван/.test(sellerView) && /40\s?000/.test(sellerView) && /Связаться/.test(sellerView) && !/912|Малышев|Ольг/.test(sellerView), sellerView);

    console.log('3. Вошедший покупатель (компьютер) и второй гость: пересчёт');
    const b1 = await openAs(browser, 'b1', true, '', 'Екатеринбург');
    await openWish(b1, src);
    check('компьютер: кнопка видна и помещается', await b1.locator('.overlay.show [data-same-v108]').count() === 1 && (await overflow(b1)).length === 0, await overflow(b1));
    await b1.locator('.overlay.show [data-same-v108]').scrollIntoViewIfNeeded(); await shot(b1, 'd-01-button');
    await b1.click('.overlay.show [data-same-v108]'); await b1.waitForSelector('.overlay.show .modal form [name=budget]', { timeout: 15000 }).catch(() => {});
    const d1 = await formValues(b1);
    check('вошедшему форма открывается сразу, с тем же нейтральным названием', d1?.title === 'Угловой диван' && d1?.budget === '' && total() === before + 1, d1);
    await shot(b1, 'd-02-draft');
    await publish(b1, { budget: 52000, title: 'Угловой диван серый' });
    check('второй покупатель опубликовал свой запрос, дубля нет', rows(`r.buyer_id = ${q(people.b1)}`).length === 1 && b1.posts === 1 && links() === 2);
    await reload(seller); await goSellers(seller);
    cards = await sellerCards(seller);
    check('пометка пересчитана: «2 покупателя ищут похожее в Екатеринбурге» на исходной и производных', cards.find(c => c.id === src)?.badge === '2 покупателя ищут похожее в Екатеринбурге' && cards.filter(c => c.badge === '2 покупателя ищут похожее в Екатеринбурге').length === 3, cards);
    await seller.locator(`[data-s-wish-v100="${src}"]`).scrollIntoViewIfNeeded(); await shot(seller, 'd-03-seller-badge');
    const phoneSeller = await openAs(browser, 'seller', false);
    await goSellers(phoneSeller);
    check('телефон: пометка видна продавцу и не ломает карточку', (await sellerCards(phoneSeller)).find(c => c.id === src)?.badge === '2 покупателя ищут похожее в Екатеринбурге' && await phoneSeller.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await phoneSeller.locator(`[data-s-wish-v100="${src}"]`).scrollIntoViewIfNeeded(); await shot(phoneSeller, 'm-04-seller-badge');
    await phoneSeller.context().close();
    await openWish(seller, src);
    check('в карточке пометка с оговоркой, что это не спрос по всему городу', /2 покупателя ищут похожее в Екатеринбурге — считаем только отдельные запросы, созданные этой кнопкой/.test(await modalText(seller)), await modalText(seller));
    // второй запрос того же покупателя и запрос в другом городе
    await openWish(b1, src); await b1.click('.overlay.show [data-same-v108]'); await b1.waitForTimeout(1200);
    if (!await b1.locator('.overlay.show .modal form [name=budget]').count()) console.log('DEBUG b1', await b1.evaluate(() => ({ toast: document.getElementById('toast').textContent, busy: requestEditorState?.busy, editing: requestEditorState?.editing, modal: document.querySelector('.overlay.show .modal')?.innerText.slice(0, 200) })));
    await publish(b1, { budget: 30000, title: 'Угловой диван запасной' });
    const b2 = await openAs(browser, 'b2', false, '', 'Тюмень');
    await openWish(b2, src); await b2.click('.overlay.show [data-same-v108]'); await b2.waitForTimeout(1500);
    if (!await b2.locator('.overlay.show .modal form [name=budget]').count()) console.log('DEBUG b2', await b2.evaluate(() => ({ toast: document.getElementById('toast').textContent, user: !!user, n: requests.length, modal: document.querySelector('.overlay.show .modal')?.innerText.slice(0, 300) })), b2.errs);
    const d2 = await formValues(b2);
    check('город в форме — из профиля самого покупателя, а не из чужой карточки', d2?.city === 'Тюмень', d2);
    await publish(b2, { budget: 61000 });
    await reload(seller); await goSellers(seller); cards = await sellerCards(seller);
    const other = rows(`r.buyer_id = ${q(people.b2)}`)[0];
    check('второй запрос того же покупателя и запрос в другом городе число не увеличили', links() === 4 && cards.find(c => c.id === src)?.badge === '2 покупателя ищут похожее в Екатеринбурге' && cards.find(c => c.id === other.id)?.badge === '', cards);
    admin(`update public.requests set status = 'closed' where buyer_id = ${q(people.b1)}`);
    await reload(seller); await goSellers(seller); cards = await sellerCards(seller);
    check('покупатель закрыл свои желания — пометка пересчитана до 1', cards.find(c => c.id === src)?.badge === '1 покупатель ищет похожее в Екатеринбурге' && !cards.some(c => /серый|запасной/.test(c.title)), cards);
    admin(`update public.requests set city = 'Екатеринбург' where id = ${q(other.id)}`);
    await reload(seller); await goSellers(seller); cards = await sellerCards(seller);
    check('покупатель сменил город на Екатеринбург — пометка снова 2', cards.find(c => c.id === src)?.badge === '2 покупателя ищут похожее в Екатеринбурге', cards);
    admin(`update public.requests set status = 'closed' where id = ${q(src)}`);
    await reload(seller); await goSellers(seller); cards = await sellerCards(seller);
    check('исходное желание закрыли: отдельные запросы остались в ленте продавца и открываются', !cards.some(c => c.id === src) && cards.some(c => c.id === mine[0].id) && cards.some(c => c.id === other.id), cards);
    await openWish(seller, other.id);
    check('отдельный запрос после закрытия исходного работает: карточка и чат на месте', /61\s?000/.test(await modalText(seller)) && /Связаться/.test(await modalText(seller)), await modalText(seller));

    console.log('4. Личные данные в названии, обычное создание, закрытые желания');
    const g2 = await openAs(browser, null, true, 'g2', 'Пермь');
    await openWish(g2, personal);
    await g2.click('.overlay.show [data-same-v108]'); await g2.waitForTimeout(800);
    await g2.fill('.overlay.show input[name=email]', 'g2@test.local'); await g2.fill('.overlay.show input[name=password]', 'secret-password');
    await g2.click('.overlay.show button[type=submit][value=login]');
    await g2.waitForSelector('.overlay.show .modal form [name=budget]', { timeout: 20000 }).catch(() => {});
    await g2.waitForTimeout(800);
    const d3 = await formValues(g2);
    check('компьютер, гость: после входа возвращён в черновик', !!d3);
    check('название с телефоном и именем не подставлено: поле пустое, есть подсказка', d3?.title === '' && d3?.category === 'Диваны и кресла' && /Название не подставили/.test(await modalText(g2)) && !/912|Ольг/.test(d3.all), d3);
    await shot(g2, 'd-04-empty-title');
    const count0 = total();
    await g2.locator('.overlay.show .modal form [type=submit]').click().catch(() => {}); await g2.waitForTimeout(1200);
    check('с пустым названием желание не публикуется', total() === count0);
    await g2.evaluate(() => { closeModal(); openRequestEditor(); }); await g2.waitForSelector('.overlay.show .modal form [name=budget]', { state: 'attached' });
    check('обычная форма нового желания без пометок «Хочу такое же»', await g2.locator('.overlay.show [data-same-note-v108]').count() === 0);
    await g2.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); const p = f.querySelector('.category-picker'); if (p) { p.outerHTML = categoryPicker('Диваны и кресла'); refreshRequestFields(f.querySelector('.category-picker')); } });
    await publish(g2, { budget: 20000, title: 'Обычное желание без кнопки' });
    check('обычное желание создаётся как раньше и ни с чем не связывается', rows(`r.title = 'Обычное желание без кнопки'`).length === 1 && links() === 4, { made: rows(`r.title = 'Обычное желание без кнопки'`).length, links: links(), text: await modalText(g2) });
    await reload(g2); await openWish(g2, src);
    check('в закрытом желании кнопки нет', await g2.locator('.overlay.show [data-same-v108]').count() === 0);
    check('ошибок на страницах нет', problems.length === 0, problems);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n')[0]); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
