// Первое желание: гостю открывается форма без входа (v121), до входа ничего не публикуется; вошедший публикует сам. Телефон и компьютер, локальная тестовая база.
// Полный путь гостя с v121 — в draft_v121_browser.cjs.
// Запуск: node supabase/tests/first_wish_v113_browser.cjs [папка для скриншотов]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), PORT = 8133, SHOTS = process.argv[2] || '';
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

// Один «браузер» (контекст): гость, вход, неверный пароль, регистрация с подтверждением, выход — без боевой записи.
async function openCtx(browser, desktop = false, startAs = '') {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1440, height: 900 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', timezoneId: 'Asia/Yekaterinburg' });
  const st = { session: startAs ? fakeSession(startAs) : null, uid: startAs ? people[startAs] : null, posts: 0, sent: [], confirm: false, ctx };
  if (st.session) await ctx.addInitScript(v => { try { if (!sessionStorage.getItem('t-init')) { sessionStorage.setItem('t-init', '1'); localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v); } } catch {} }, JSON.stringify(st.session));
  const nameOf = email => String(email || '').split('@')[0];
  await ctx.route('https://vpgzqrwjttyasympoxjm.supabase.co/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    st.sent.push(decodeURIComponent(request.url()) + ' ' + (request.postData() || ''));
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.pathname === '/auth/v1/token' && method === 'POST') {
      const body = JSON.parse(request.postData() || '{}');
      if (url.searchParams.get('grant_type') === 'password') {
        const name = nameOf(body.email);
        if (body.password === 'wrong-password' || !people[name]) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        st.session = fakeSession(name); st.uid = people[name]; return json(200, st.session);
      }
      return st.session ? json(200, st.session) : json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    if (url.pathname === '/auth/v1/signup' && method === 'POST') {
      const name = nameOf(JSON.parse(request.postData() || '{}').email);
      if (st.confirm) return json(200, { id: people[name], aud: 'authenticated', role: 'authenticated', email: name + '@test.local', confirmation_sent_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {}, identities: [{}], created_at: new Date().toISOString() });
      st.session = fakeSession(name); st.uid = people[name]; return json(200, st.session);
    }
    if (url.pathname === '/auth/v1/logout') { st.session = null; st.uid = null; return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
    if (url.pathname === '/auth/v1/user') {
      // Переход по ссылке из письма: сессия появляется по токену из адреса.
      try { const sub = JSON.parse(Buffer.from((request.headers().authorization || '').split('.')[1], 'base64url').toString()).sub; const name = Object.keys(people).find(n => people[n] === sub); if (name) { if (!st.session) { st.session = fakeSession(name); st.uid = sub; } return json(200, fakeSession(name).user); } } catch {}
      return json(401, { msg: 'no session' });
    }
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {});
    if (url.pathname === '/rest/v1/requests') {
      const single = /vnd\.pgrst\.object/.test(request.headers().accept || '');
      if (method === 'GET' || method === 'HEAD') {
        if (url.searchParams.get('or')) return json(200, []);
        const id = (url.searchParams.get('id') || '').match(/^eq\.(.+)$/)?.[1];
        const list = rows(`${id ? `r.id = ${q(id)}` : 'true'} and (not r.is_hidden or r.buyer_id = ${st.uid ? q(st.uid) : 'null'})`);
        return json(200, single ? (list[0] || null) : list);
      }
      if (method === 'POST') {
        if (!st.uid) return json(401, { message: 'нужен вход' });
        const body = JSON.parse(request.postData() || '{}'), record = Array.isArray(body) ? body[0] : body;
        st.posts += 1;
        const r = asUser(st.uid, `insert into public.requests select * from jsonb_populate_record(null::public.requests, ${q(JSON.stringify({ description: '', status: 'open', is_hidden: false, image_paths: [], revision: 0, valid_for_days: 30, quantity: 1, created_at: new Date().toISOString(), ...record }))}::jsonb) where (${q(record.buyer_id)})::uuid = auth.uid() returning to_jsonb(id)`);
        return json(r.status === 200 ? 201 : 409, r.status === 200 ? [] : r.body);
      }
      return json(200, []);
    }
    const fn = url.pathname.match(/\/rest\/v1\/rpc\/(gimi_(?:same|meet)_[a-z0-9_]+)$/);
    if (fn) { const args = JSON.parse(request.postData() || '{}'); const r = asUser(st.uid, `select to_jsonb(public.${fn[1]}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')}))`); return json(r.status, r.body); }
    if (!st.session) return route.continue();
    if (url.pathname === '/rest/v1/profiles' && method === 'GET') { const row = { id: st.uid, display_name: 'Тест', city: 'Екатеринбург', role: 'buyer', created_at: '2026-01-01T00:00:00Z' }; return json(200, /vnd\.pgrst\.object/.test(request.headers().accept || '') ? row : [row]); }
    if (method === 'GET' || method === 'HEAD') return route.continue({ headers: { ...request.headers(), authorization: 'Bearer ' + request.headers().apikey } });
    if (url.pathname.includes('/rest/v1/rpc/')) return json(200, 'null');
    return json(403, { message: 'Запись в боевую базу в тесте запрещена' });
  });
  st.open = async (hash = '') => {
    const page = await ctx.newPage(); page.on('dialog', d => d.accept());
    page.on('pageerror', e => problems.push(e.message.slice(0, 200)));
    await page.goto(`http://localhost:${PORT}/index.html${hash}`, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500); return page;
  };
  st.page = await st.open();
  return st;
}
const KEY = 'gimi_first_wish_v113';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
const hero = page => page.evaluate(() => document.getElementById('wishInputV64')?.value ?? null);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1500); };
const form = '.overlay.show .modal form';
const values = page => page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return f && f.elements.title ? { title: f.elements.title.value, category: f.elements.category?.value || '', city: f.elements.city?.value || '', budget: f.elements.budget?.value || '' } : null; });
const total = () => Number(admin('select count(*) from public.requests'));
const want = async page => { await page.click('#wishBarV64 button[type=submit]'); await page.waitForTimeout(900); };
const login = async (page, name, password = 'secret-password') => { await page.fill('.overlay.show input[name=email]', name + '@test.local'); await page.fill('.overlay.show input[name=password]', password); await page.click('.overlay.show button[type=submit][value=login]'); };
const waitForm = page => page.waitForSelector(form + ' [name=title]', { timeout: 20000 }).then(() => page.waitForTimeout(900)).catch(() => {});
async function publish(page, { budget, title }) {
  const next = async () => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(500); return true; } return false; };
  if (title != null) await page.fill(form + ' [name=title]', title);
  if (!await page.locator(form + ' [name=budget]').isVisible()) await next();
  await page.fill(form + ' [name=budget]', String(budget));
  for (let i = 0; i < 3 && !await page.locator(form + ' [type=submit]').isVisible(); i += 1) await next();
  const submit = page.locator(form + ' [type=submit]'); await submit.scrollIntoViewIfNeeded(); await submit.click(); await page.waitForTimeout(700);
  const confirm = page.locator('#wishPublishConfirmV42');
  if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.dblclick({ delay: 30 }).catch(() => {}); }
  await page.waitForTimeout(3500);
}

(async () => {
  admin('truncate gimi_same_private.links; delete from public.requests; delete from auth.users;');
  for (const name of ['author', 'g1', 'g2', 'b1', 'b2', 'b3']) people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
  admin(`insert into public.requests (buyer_id, title, description, category, city, budget, image_paths, expires_at) values (${q(people.author)}, 'Стул для кухни', '', 'Диваны и кресла', 'Екатеринбург', 3000, '{}', now() + interval '20 days')`);
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    // С v121 гостю сразу открывается форма желания, а вход нужен только перед публикацией.
    // Полный путь гостя (вход, регистрация с подтверждением почты, фото, сбой хранилища, конфликт черновиков, смена аккаунта)
    // проверяет draft_v121_browser.cjs; здесь — короткая проверка, что прежние гарантии v113 сохранились.
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон', pre = desktop ? 'd' : 'm';
      console.log(`${desktop ? 2 : 1}. Гость (${tag}): пример → «Хочу» → форма желания без входа`);
      const s = await openCtx(browser, desktop), p = s.page, before = total();
      /* 164.3.18: примеров под полем больше нет — вводим текст сами */ await p.fill('#wishInputV64', 'Диван в гостиную'); await want(p); await waitForm(p);
      const text = await modalText(p);
      check(`${tag}: гостю открыта форма нового желания с выбранным текстом, а не экран входа`, /Новое желание/.test(text) && !/Вход в ГИММИ/.test(text) && (await values(p))?.title === 'Диван в гостиную', text.slice(0, 200));
      check(`${tag}: сказано, что вход понадобится только перед публикацией`, /понадобится только перед публикацией/.test(text), text.slice(-300));
      check(`${tag}: заглушек внешнего входа «скоро» нет`, await p.locator('.overlay.show [data-social-v73]').count() === 0 && !/скоро/i.test(text), text);
      check(`${tag}: форма помещается по ширине`, await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= innerWidth + 1 && m.scrollWidth <= m.clientWidth + 1; }));
      await shot(p, pre + '-01-guest-form');
      check(`${tag}: в адресе текста желания нет`, !/диван|%D0/i.test(decodeURIComponent(p.url())), p.url());
      check(`${tag}: до входа ничего не опубликовано`, total() === before && s.posts === 0);
      const leak = s.sent.filter(x => /Диван в гостиную/i.test(x));
      check(`${tag}: текст черновика не уходил на сервер (адреса, журнал, аналитика)`, leak.length === 0, leak.slice(0, 2));
      await s.ctx.close();
    }
    console.log('3. Обычное создание вошедшим пользователем');
    for (const desktop of [false, true]) { const s = await openCtx(browser, desktop, 'author'), p = s.page, before = total();
      await p.fill('#wishInputV64', 'Диван для дачи'); await want(p); await waitForm(p);
      check(`вошедший (${desktop ? 'компьютер' : 'телефон'}): форма открывается сразу, как раньше, гостевой черновик не создаётся`, (await values(p))?.title === 'Диван для дачи' && await stored(p) === null, await modalText(p));
      await publish(p, { budget: 2500 }).catch(async e => { console.log('DEBUG', (await modalText(p)).slice(0, 700)); throw e; });
      check(`вошедший (${desktop ? 'компьютер' : 'телефон'}): публикация работает, одно желание`, total() === before + 1 && s.posts === 1, { t: total() - before, posts: s.posts });
      await s.ctx.close(); }
    check('ошибок на страницах нет', problems.length === 0, problems);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n')[0]); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
