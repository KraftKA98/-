require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), PORT = 8135, SHOTS = process.argv[2] || '';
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
  for (const name of ['author', 'b1']) people[name] = admin(`with u as (insert into auth.users (email) values (${q(name + '@test.local')}) returning id) insert into public.profiles (id, display_name, phone) select id, ${q('Тест ' + name)}, '+79990000000' from u returning id`).split('\n')[0];
  const XT = '<img src=x onerror="window.__xss=1">Диван', XD = '<script>window.__xss=2</script><svg onload="window.__xss=3"></svg> описание';
  admin(`insert into public.requests (buyer_id, title, description, category, city, budget, image_paths, expires_at) values (${q(people.author)}, ${q(XT)}, ${q(XD)}, 'Диваны и кресла', '<b>Екб</b>', 3000, '{}', now() + interval '20 days')`);
  const xid = admin('select id from public.requests limit 1');
  await new Promise(r => server.listen(PORT, r));
  const browser = await chromium.launch();
  try {
    console.log('А. Пользовательский текст показывается как текст, а не выполняется');
    for (const desktop of [false, true]) { const tag = desktop ? 'компьютер' : 'телефон', s = await openCtx(browser, desktop, 'b1'), p = s.page;
      await s.ctx.route('**/rest/v1/notifications*', route => route.request().method() === 'GET' ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'content-range': '0-0/1' }, body: JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', recipient_id: people.b1, title: XT, body: XD, kind: 'system', is_read: false, read_at: null, created_at: new Date().toISOString(), link: null, meta: {} }]) }) : route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
      await reload(p);
      const probe = () => p.evaluate(() => ({ x: window.__xss, img: !!document.querySelector('img[src="x"]'), svg: !!document.querySelector('svg[onload]'), script: [...document.scripts].some(sc => /__xss/.test(sc.textContent) && !/probe/.test(sc.textContent) && sc.textContent.length < 60) }));
      const clean = v => v.x === undefined && !v.img && !v.svg && !v.script;
      check(`${tag}: главная и лента — разметка из названия не выполнена`, clean(await probe()) && await p.evaluate(() => document.body.innerText.includes('<img src=x')), await probe());
      await p.evaluate(() => navigate('catalog')); await p.waitForTimeout(900);
      check(`${tag}: каталог`, clean(await probe()), await probe());
      await p.evaluate(i => showRequest(i), xid); await p.waitForTimeout(1200);
      check(`${tag}: карточка желания (название, описание, город)`, clean(await probe()) && /<img src=x/.test(await modalText(p)), (await modalText(p)).slice(0, 200));
      await p.evaluate(() => { closeModal(); return openNotifications(); }); await p.waitForTimeout(1500);
      const nt = await modalText(p);
      check(`${tag}: список уведомлений`, clean(await probe()), { probe: await probe(), text: nt.slice(0, 160) });
      await s.ctx.close(); }

    console.log('Б. Загрузка фото в желание: безопасные тестовые файлы');
    const s = await openCtx(browser, true, 'author'), p = s.page, uploads = [];
    await s.ctx.route('**/storage/v1/object/**', route => { const r = route.request(); if (r.method() === 'POST' || r.method() === 'PUT') { const b = r.postDataBuffer() || Buffer.alloc(0); uploads.push({ path: new URL(r.url()).pathname.split('/').slice(4).join('/'), type: r.headers()['content-type'], size: b.length, magic: b.subarray(0, 3).toString('hex') }); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ Key: 'ok', Id: 'x' }) }); } return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }); });
    const jpeg = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#7a9'; g.fillRect(0, 0, 900, 600); g.fillStyle = '#234'; g.fillRect(100, 100, 300, 200); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }), 'base64');
    const files = {
      good: { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: jpeg },
      broken: { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg.subarray(0, 200), Buffer.alloc(3000, 0x41)]) },
      empty: { name: 'empty.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) },
      big: { name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg, Buffer.alloc(26 * 1024 * 1024, 0)]) },
      text: { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('Это обычный текстовый файл, переименованный в .jpg\n'.repeat(40), 'utf8') },
      svg: { name: 'pic.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>') },
      txt: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('текст') }
    };
    const pick = async key => {
      await p.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openRequest({ title: 'Диван для дачи' }); }); await p.waitForSelector(form + ' [name=title]'); await p.waitForTimeout(600);
      const input = p.locator(form + ' input[type=file]').first();
      await input.setInputFiles(files[key]); await p.waitForTimeout(1500);
      return p.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); const imgs = [...f.querySelectorAll('img')].filter(i => /^blob:/.test(i.src)); return { count: typeof requestEditorState !== 'undefined' ? requestEditorState.files.length : -1, previews: imgs.length, decoded: imgs.filter(i => i.complete && i.naturalWidth > 0).length, msg: [...f.querySelectorAll('[role=alert], .field-error-v54, .error')].map(e => e.textContent.trim()).filter(Boolean).join(' | ').slice(0, 160), toast: document.getElementById('toast')?.innerText || '' }; });
    };
    let r = await pick('good'); check('обычный JPEG принят, превью показано', r.count === 1 && r.decoded === 1, r);
    r = await pick('empty'); check('пустой файл отклонён с понятной ошибкой', r.count === 0 && /Пустой файл/.test(r.msg + r.toast), r);
    r = await pick('big'); check('файл больше 25 МБ отклонён с понятной ошибкой', r.count === 0 && (r.msg + r.toast).length > 5, r);
    r = await pick('svg'); check('SVG (может содержать сценарии) отклонён', r.count === 0, r);
    r = await pick('txt'); check('текстовый файл .txt отклонён', r.count === 0, r);
    r = await pick('broken'); const brokenAccepted = r.count === 1; check('повреждённая картинка НЕ принимается формой', !brokenAccepted, r);
    r = await pick('text'); const textAccepted = r.count === 1; check('текст, переименованный в .jpg, НЕ принимается формой', !textAccepted, r);
    if (textAccepted) { uploads.length = 0; await publish(p, { budget: 5000 }); await p.waitForTimeout(1500);
      check('…и такой файл НЕ уходит в хранилище при публикации', uploads.length === 0, uploads);
      check('страница при этом не сломалась', problems.length === 0, problems); }
    r = await pick('good'); uploads.length = 0; await publish(p, { budget: 5000 }); await p.waitForTimeout(2000);
    check('обычное фото при публикации уходит в хранилище как настоящий JPEG (пересохранённый)', uploads.length === 1 && uploads[0].magic === 'ffd8ff' && uploads[0].type === 'image/jpeg' && s.posts === 1, { uploads, posts: s.posts });
    await s.ctx.close();
    check('ошибок на страницах нет', problems.length === 0, problems);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n')[0]); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(0);
})();
