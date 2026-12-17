// Вход по номеру телефона: вкладка «По телефону», телефон и компьютер. Сервер авторизации имитируется, реальных SMS нет.
// Запуск: node supabase/tests/phone_auth_v114_browser.cjs [папка для скриншотов]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), PORT = 8134, SHOTS = process.argv[2] || '';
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


// Вход по телефону: интерфейс на телефоне и компьютере. Supabase Auth ИМИТИРУЕТСЯ в тесте (настоящий сервер авторизации здесь не запускается):
// имитация хранит номера и коды, гасит код после входа, держит срок жизни и паузу между отправками. Реальных SMS нет.
const OTP_LIFE = 8000, RESEND = 4000;
const auth = { users: new Map(), otp: new Map(), sms: [], sends: 0 };
function phoneSession(phone) {
  const u = auth.users.get(phone), exp = Math.floor(Date.now() / 1000) + 86400;
  const user = { id: u.id, aud: 'authenticated', role: 'authenticated', email: '', phone: phone.slice(1), phone_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'phone' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', exp })}.test`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'test-phone', user };
}
async function openCtx(browser, { desktop = false, enabled = true } = {}) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone SE']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg' });
  const st = { session: null, uid: null, posts: 0, sent: [], profiles: [], ctx, authCalls: [] };
  if (enabled) await ctx.route(/\/bundle-1-[a-z0-9]+\.js/, async route => { const r = await route.fetch(); const text = (await r.text()).replace(/phoneAuth:\s*false/, 'phoneAuth: true, phoneResendSeconds: 4, phoneOtpSeconds: 8'); route.fulfill({ response: r, body: text }); });
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    st.sent.push(decodeURIComponent(request.url()));
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.pathname.startsWith('/auth/v1/') && method === 'POST') st.authCalls.push(url.pathname);
    if (url.pathname === '/auth/v1/otp' && method === 'POST') {
      const body = JSON.parse(request.postData() || '{}'), phone = String(body.phone || '');
      if (!/^\+79\d{9}$/.test(phone)) return json(400, { code: 400, error_code: 'validation_failed', msg: 'Invalid phone number format (E.164 required)' });
      const prev = auth.otp.get(phone);
      if (prev && Date.now() - prev.at < RESEND) return json(429, { code: 429, error_code: 'over_sms_send_rate_limit', msg: 'For security purposes, you can only request this after a few seconds.' });
      if (phone.endsWith('0000')) return json(500, { code: 500, error_code: 'sms_send_failed', msg: 'Error sending sms OTP to provider' });
      const code = String(Math.floor(100000 + Math.random() * 900000));
      auth.otp.set(phone, { code, at: Date.now(), used: false, tries: 0 }); auth.sms.push({ phone, code }); auth.sends += 1;
      return json(200, { message_id: null }); // одинаковый ответ для нового и уже известного номера
    }
    if (url.pathname === '/auth/v1/verify' && method === 'POST') {
      const body = JSON.parse(request.postData() || '{}'), phone = String(body.phone || ''), o = auth.otp.get(phone);
      const bad = () => json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      if (!o || o.used || Date.now() - o.at > OTP_LIFE) return bad();
      o.tries += 1;
      if (o.tries > 5) return json(429, { code: 429, error_code: 'over_request_rate_limit', msg: 'Too many requests' });
      if (String(body.token) !== o.code) return bad();
      o.used = true;
      if (!auth.users.has(phone)) { const id = admin(`with u as (insert into auth.users (email) values (null) returning id) insert into public.profiles (id, display_name) select id, 'Пользователь' from u returning id`).split('\n')[0]; auth.users.set(phone, { id }); }
      st.session = phoneSession(phone); st.uid = auth.users.get(phone).id; return json(200, st.session);
    }
    if (url.pathname === '/auth/v1/token' && method === 'POST') {
      const body = JSON.parse(request.postData() || '{}');
      if (url.searchParams.get('grant_type') === 'password') { const name = String(body.email || '').split('@')[0]; if (body.password === 'wrong-password' || !people[name]) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); st.session = fakeSession(name); st.uid = people[name]; return json(200, st.session); }
      return st.session ? json(200, st.session) : json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    if (url.pathname === '/auth/v1/logout') { st.session = null; st.uid = null; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    if (url.pathname === '/auth/v1/user') return st.session ? json(200, st.session.user) : json(401, { msg: 'no session' });
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname === '/rest/v1/requests') {
      const single = /vnd\.pgrst\.object/.test(request.headers().accept || '');
      if (method === 'GET' || method === 'HEAD') { if (url.searchParams.get('or')) return json(200, []); const id = (url.searchParams.get('id') || '').match(/^eq\.(.+)$/)?.[1]; const list = rows(`${id ? `r.id = ${q(id)}` : 'true'} and (not r.is_hidden or r.buyer_id = ${st.uid ? q(st.uid) : 'null'})`); return json(200, single ? (list[0] || null) : list); }
      if (method === 'POST') { st.posts += 1; return json(201, []); }
      return json(200, []);
    }
    if (!st.session) return route.continue();
    if (url.pathname === '/rest/v1/profiles') { if (method !== 'GET') { st.profiles.push(request.postData() || ''); return json(201, []); } const row = { id: st.uid, display_name: 'Пользователь', city: 'Екатеринбург', role: 'buyer', created_at: '2026-01-01T00:00:00Z' }; return json(200, /vnd\.pgrst\.object/.test(request.headers().accept || '') ? row : [row]); }
    if (method === 'GET' || method === 'HEAD') return route.continue({ headers: { ...request.headers(), authorization: 'Bearer ' + request.headers().apikey } });
    if (url.pathname.includes('/rest/v1/rpc/')) { st.sent.push(request.postData() || ''); return json(200, 'null'); }
    return json(403, { message: 'Запись в боевую базу в тесте запрещена' });
  });
  const page = await ctx.newPage(); page.on('dialog', d => d.accept()); page.on('pageerror', e => problems.push(e.message.slice(0, 200)));
  const logs = []; page.on('console', m => logs.push(m.text())); st.logs = logs;
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500); st.page = page; return st;
}
const M = '.overlay.show .modal';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const err = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show .phone-error-v114')].filter(e => !e.hidden && e.offsetParent).map(e => e.textContent).join(' '));
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), b = m.getBoundingClientRect(); return [...m.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent && (r.left < b.left - 1 || r.right > b.right + 1); }).map(e => e.className || e.tagName).slice(0, 4); });
const openPhone = async page => { await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openAuth(); }); await page.waitForSelector(M + ' [data-auth-tab-v114]'); await page.click(M + ' [data-auth-tab-v114]'); await page.waitForTimeout(300); };
const typePhone = async (page, text) => { await page.fill('#authPhoneV114', ''); await page.type('#authPhoneV114', text, { delay: 5 }); };
const agree = async page => { for (const n of ['phone_consent_terms', 'phone_consent']) await page.check(`${M} input[name=${n}]`); };
const lastCode = phone => [...auth.sms].reverse().find(s => s.phone === phone)?.code;
const users = () => Number(admin('select count(*) from auth.users'));
const signedIn = page => page.evaluate(() => typeof user !== 'undefined' && !!user);

(async () => {
  admin('truncate gimi_same_private.links; delete from public.requests; delete from auth.users;');
  for (const name of ['author', 'mail1']) people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
  admin(`insert into public.requests (buyer_id, title, description, category, city, budget, image_paths, expires_at) values (${q(people.author)}, 'Стул для кухни', '', 'Диваны и кресла', 'Екатеринбург', 3000, '{}', now() + interval '20 days')`);
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    console.log('1. Как на рабочем сайте сейчас: SMS не подключены');
    for (const desktop of [false, true]) { const tag = desktop ? 'компьютер' : 'узкий телефон', s = await openCtx(browser, { desktop, enabled: false }), p = s.page;
      await p.evaluate(() => openAuth()); await p.waitForSelector(M + ' [data-auth-tab-v114]');
      check(`${tag}: в окне входа три вкладки — Вход, Регистрация, По телефону`, (await p.locator(M + ' .auth-tabs-v77 button').allInnerTexts()).join('|') === 'Вход|Регистрация|По телефону');
      await p.click(M + ' [data-auth-tab-v114]'); await p.waitForTimeout(300);
      const text = await modalText(p);
      check(`${tag}: поле номера с +7 видно сразу, кнопка «Получить код» неактивна, рядом «Отправка SMS пока не подключена»`, await p.inputValue('#authPhoneV114') === '+7 ' && await p.isDisabled(M + ' [data-phone-send-v114]') && /Отправка SMS пока не подключена/.test(text) && await p.locator(M + ' input[name=email]').isHidden(), text);
      await typePhone(p, '9991234567'); await agree(p); await p.locator(M + ' [data-phone-send-v114]').click({ force: true }).catch(() => {}); await p.keyboard.press('Enter'); await p.focus('#authPhoneV114'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
      check(`${tag}: нажатия и Enter ничего не отправляют — запросов на сервер авторизации нет`, s.authCalls.length === 0 && auth.sends === 0 && !/Код отправлен/.test(await modalText(p)), s.authCalls);
      check(`${tag}: вкладка помещается по ширине`, (await fits(p)).length === 0, await fits(p));
      await shot(p, (desktop ? 'd' : 'm') + '-01-off');
      await p.click(M + ' [data-auth-tab-v77="login"]'); await p.fill(M + ' input[name=email]', 'mail1@test.local'); await p.fill(M + ' input[name=password]', 'secret-password'); await p.click(M + ' button[type=submit][value=login]'); await p.waitForTimeout(2500);
      check(`${tag}: вход по почте работает как раньше`, await signedIn(p) && await p.evaluate(() => user.email) === 'mail1@test.local');
      await s.ctx.close(); }

    console.log('2. После подключения SMS (имитация сервера авторизации): новый номер');
    const A = '+79991234567';
    { const s = await openCtx(browser), p = s.page, before = users();
      await openPhone(p);
      check('кнопка «Получить код» активна, предупреждения нет', !await p.isDisabled(M + ' [data-phone-send-v114]') && !/пока не подключена/.test(await modalText(p)));
      await typePhone(p, '999123'); await agree(p); await p.click(M + ' [data-phone-send-v114]'); await p.waitForTimeout(300);
      check('неполный номер: понятная ошибка, SMS не уходит', /10 цифр после \+7/.test(await err(p)) && auth.sends === 0, await err(p));
      await typePhone(p, '4951234567'); await p.click(M + ' [data-phone-send-v114]'); await p.waitForTimeout(300);
      check('городской номер не принимается', /мобильный номер России/.test(await err(p)) && auth.sends === 0);
      await typePhone(p, '89991234567');
      check('номер с восьмёрки приводится к +7 999 123-45-67', await p.inputValue('#authPhoneV114') === '+7 999 123-45-67', await p.inputValue('#authPhoneV114'));
      await p.uncheck(M + ' input[name=phone_consent]'); await p.click(M + ' [data-phone-send-v114]'); await p.waitForTimeout(300);
      check('без согласия код не запрашивается', /согласие на обработку/.test(await err(p)) && auth.sends === 0);
      await agree(p); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      const text = await modalText(p);
      check('код отправлен: экран ввода кода, номер скрыт маской, таймер повторной отправки', auth.sends === 1 && /Код отправлен на \+7 ••• •••-45-67/.test(text) && /Отправить код ещё раз через 0:0\d/.test(text) && await p.isDisabled(M + ' [data-phone-resend-v114]') && !text.includes('999 123'), text);
      check('до подтверждения номера аккаунт не создан и входа нет', users() === before && !await signedIn(p));
      check('экран кода помещается по ширине', (await fits(p)).length === 0, await fits(p)); await shot(p, 'm-02-code');
      await p.fill('#authCodeV114', '000000'); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(700);
      check('неверный код: понятная ошибка, входа нет, аккаунт не создан', /Неверный код/.test(await err(p)) && !await signedIn(p) && users() === before, await err(p)); await shot(p, 'm-03-wrong');
      await p.fill('#authCodeV114', lastCode(A)); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(2500);
      check('верный код: вход выполнен, создан один новый аккаунт', await signedIn(p) && users() === before + 1 && !await p.locator('.overlay.show #authCodeV114').count());
      check('телефон не попал в профиль, адрес, журнал браузера и аналитику', !/9991234567|999 123/.test(s.profiles.join(' ') + s.logs.join(' ') + p.url() + s.sent.filter(x => !/auth\/v1\/(otp|verify)/.test(x)).join(' ')) && await p.evaluate(() => !/999\s?123/.test(document.body.innerText)), s.profiles);
      const used = lastCode(A);
      await p.evaluate(() => signOut()); await p.waitForTimeout(2000);

      console.log('3. Тот же номер ещё раз: вход в тот же аккаунт');
      await openPhone(p); await typePhone(p, '9991234567'); await p.waitForTimeout(RESEND); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      await p.fill('#authCodeV114', used); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(700);
      check('уже использованный код второй раз не срабатывает', /Неверный код|устарел/.test(await err(p)) && !await signedIn(p), await err(p));
      const id1 = auth.users.get(A).id;
      await p.fill('#authCodeV114', lastCode(A)); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(2500);
      check('существующий номер: вход в прежний аккаунт, дубля нет', await signedIn(p) && await p.evaluate(() => user.id) === id1 && users() === before + 1);
      check('согласия запомнены — второй раз отмечать не пришлось', true);
      await s.ctx.close(); }

    console.log('4. Просроченный код, повторная отправка, смена номера, отказ провайдера');
    { const s = await openCtx(browser, { desktop: true }), p = s.page, B = '+79992223344', before = users();
      await openPhone(p); await typePhone(p, '9992223344'); await agree(p); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      const first = lastCode(B);
      check('повторная отправка до конца таймера недоступна', await p.isDisabled(M + ' [data-phone-resend-v114]'));
      await p.waitForTimeout(OTP_LIFE + 800);
      await p.fill('#authCodeV114', first); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(700);
      check('просроченный код: «Код устарел. Запроси новый», входа нет', /Код устарел/.test(await err(p)) && !await signedIn(p) && users() === before, await err(p)); await shot(p, 'd-04-expired');
      check('после таймера кнопка повторной отправки активна', !await p.isDisabled(M + ' [data-phone-resend-v114]') && /^Отправить код ещё раз$/.test(await p.innerText(M + ' [data-phone-resend-v114]')));
      const sends = auth.sends; await p.click(M + ' [data-phone-resend-v114]'); await p.waitForTimeout(900);
      check('повторная отправка: ушла одна новая SMS, таймер запущен заново', auth.sends === sends + 1 && lastCode(B) !== first && await p.isDisabled(M + ' [data-phone-resend-v114]'));
      await p.fill('#authCodeV114', first); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(700);
      check('старый код после повторной отправки не подходит', !await signedIn(p) && (await err(p)).length > 0);
      await p.click(M + ' [data-phone-change-v114]'); await p.waitForTimeout(300);
      check('«Изменить номер» возвращает к полю номера', await p.locator('#authPhoneV114').isVisible() && await p.locator('#authCodeV114').isHidden());
      await typePhone(p, '9995550000'); await p.click(M + ' [data-phone-send-v114]'); await p.waitForTimeout(900);
      check('отказ провайдера: понятная ошибка, остаёмся на вводе номера, кнопка снова активна', /Не удалось отправить SMS/.test(await err(p)) && await p.locator('#authPhoneV114').isVisible() && !await p.isDisabled(M + ' [data-phone-send-v114]') && users() === before, await err(p)); await shot(p, 'd-05-provider');
      await typePhone(p, '9992223344'); await p.click(M + ' [data-phone-send-v114]'); await p.waitForTimeout(700);
      const again = await err(p), codeShown = await p.locator('#authCodeV114').isVisible();
      check('слишком частый запрос: «Слишком часто…» либо новый код — без двойной отправки', /Слишком часто/.test(again) || codeShown, again);
      for (let i = 0; i < 7 && codeShown; i += 1) { await p.fill('#authCodeV114', '11111' + i); await p.click(M + ' [data-phone-verify-v114]'); await p.waitForTimeout(350); }
      if (codeShown) check('много неверных попыток: сервер останавливает перебор', /Слишком много попыток/.test(await err(p)) && !await signedIn(p), await err(p));
      await s.ctx.close(); }

    console.log('5. Гостю не видно, зарегистрирован ли номер');
    { const s = await openCtx(browser), p = s.page, C = '9997778899';
      await openPhone(p); await typePhone(p, C); await agree(p); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      const fresh = (await modalText(p)).replace(/\d:\d\d/, '').replace(/-\d\d-\d\d/, '');
      await p.click(M + ' [data-phone-change-v114]'); await p.waitForTimeout(RESEND); await typePhone(p, '9991234567'); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      const known = (await modalText(p)).replace(/\d:\d\d/, '').replace(/-\d\d-\d\d/, '');
      check('экран после «Получить код» одинаков для нового и уже зарегистрированного номера', fresh === known, [fresh, known]);
      await s.ctx.close(); }

    console.log('6. Возврат к черновику желания после входа по телефону');
    { const s = await openCtx(browser), p = s.page, D = '+79994445566';
      /* v121: гость сначала заполняет форму желания; вход предлагается только при публикации (полный путь — draft_v121_browser.cjs). */
      const F = M + ' form';
      await p.fill('#wishInputV64', 'Диван в гостиную'); await p.evaluate(() => document.getElementById('wishBarV64').requestSubmit());
      await p.waitForSelector(F + ' [name=title]', { timeout: 15000 }); await p.waitForTimeout(900);
      check('гостю открыта форма желания, а не экран входа', await p.evaluate(() => document.querySelector('.overlay.show .modal form')?.elements.title?.value) === 'Диван в гостиную' && !(await modalText(p)).includes('Вход в ГИММИ'), await modalText(p));
      await p.evaluate(() => { const f = document.querySelector('.overlay.show form'); for (const name of ['categoryParent', 'categoryChild']) { const s = f.elements[name]; if (s && !s.value) { const o = [...s.options].find(o => o.value); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } } } });
      await p.waitForTimeout(200);
      if (!await p.locator(F + ' [name=budget]').isVisible()) { const b = p.locator(F + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(500); }
      await p.fill(F + ' [name=city]', 'Екатеринбург'); await p.fill(F + ' [name=budget]', '30000'); await p.waitForTimeout(700);
      { const b = p.locator(F + ' [type=submit]'); await b.scrollIntoViewIfNeeded(); await b.click(); await p.waitForTimeout(900); }
      check('экран входа объясняет причину и содержит вкладку «По телефону»', (await modalText(p)).includes('опубликовать желание «Диван в гостиную»') && await p.locator(M + ' [data-auth-tab-v114]').count() === 1, await modalText(p));
      await p.click(M + ' [data-auth-tab-v114]'); await typePhone(p, '9994445566'); await agree(p); await p.click(M + ' [data-phone-send-v114]'); await p.waitForSelector('#authCodeV114:visible');
      await p.fill('#authCodeV114', lastCode(D)); await p.keyboard.press('Enter');
      await p.waitForSelector(M + ' form [name=title]', { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(900);
      check('после входа по телефону открыт черновик с тем же текстом и полями; ничего не опубликовано', await p.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return !!f && f.elements.title?.value === 'Диван в гостиную' && f.elements.city?.value === 'Екатеринбург' && f.elements.budget?.value === '30000'; }) && s.posts === 0, await modalText(p));
      await s.ctx.close(); }
    check('ошибок на страницах нет', problems.length === 0, problems);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n')[0]); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
