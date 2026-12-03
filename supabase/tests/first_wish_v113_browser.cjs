// Первое желание гостя: текст переживает вход, регистрацию, обновление страницы; публикует человек сам. Телефон и компьютер, локальная тестовая база.
// Запуск: node supabase/tests/first_wish_v113_browser.cjs [папка для скриншотов]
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
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон', who = desktop ? 'g2' : 'g1', pre = desktop ? 'd' : 'm';
      console.log(`${desktop ? 2 : 1}. Гость (${tag}): пример → «Хочу» → вход → черновик → публикация`);
      const s = await openCtx(browser, desktop), p = s.page, before = total();
      await p.click('.wish-hints-v64 button:has-text("Диван в гостиную")'); await want(p);
      const text = await modalText(p);
      check(`${tag}: открылся экран входа с пояснением про желание`, /Вход в Гими/.test(text) && text.includes('Войди, чтобы опубликовать желание “Диван в гостиную”'), text);
      check(`${tag}: сказано, что черновик сохранён и публикует человек сам`, /Черновик сохранён в этом браузере/.test(text) && /публикуешь ты сам/.test(text));
      check(`${tag}: заглушек Telegram и VK «скоро» нет`, await p.locator('.overlay.show [data-social-v73]').count() === 0 && !/скоро/i.test(text), text);
      check(`${tag}: экран входа помещается по ширине`, await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), b = m.getBoundingClientRect(); return [...m.querySelectorAll('*')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= b.left - 1 && r.right <= b.right + 1); }); }));
      await shot(p, pre + '-01-auth');
      check(`${tag}: черновик лежит в браузере, в адресе его нет`, (await stored(p))?.title === 'Диван в гостиную' && !/диван|%D0/i.test(decodeURIComponent(p.url())), p.url());
      await login(p, who, 'wrong-password'); await p.waitForTimeout(1500);
      check(`${tag}: неверный пароль — понятная ошибка, окно входа на месте, черновик цел`, /Вход в Гими/.test(await modalText(p)) && (await stored(p))?.title === 'Диван в гостиную' && (await toastText(p)).length > 3, await toastText(p));
      await p.evaluate(() => closeModal()); await p.waitForTimeout(400);
      check(`${tag}: закрытие входа не стёрло черновик, текст остался в строке`, (await stored(p))?.title === 'Диван в гостиную' && await hero(p) === 'Диван в гостиную');
      await reload(p);
      check(`${tag}: после обновления страницы текст на месте`, await hero(p) === 'Диван в гостиную' && (await stored(p))?.title === 'Диван в гостиную', await hero(p));
      check(`${tag}: до входа ничего не опубликовано`, total() === before && s.posts === 0);
      const leak = s.sent.filter(x => /Диван в гостиную/i.test(x));
      check(`${tag}: текст черновика не уходил на сервер (адреса, журнал, аналитика)`, leak.length === 0, leak.slice(0, 2));
      await want(p); await login(p, who); await waitForm(p);
      const v = await values(p);
      check(`${tag}: после входа открыта обычная форма нового желания с тем же текстом`, /Новое желание/.test(await modalText(p)) && v?.title === 'Диван в гостиную', await modalText(p));
      check(`${tag}: автоматической публикации нет`, total() === before && s.posts === 0);
      check(`${tag}: гостевой черновик передан в форму и убран из общего хранилища`, await stored(p) === null);
      await shot(p, pre + '-02-draft');
      await p.waitForTimeout(2500);
      check(`${tag}: форма открылась один раз и осталась (нет второго окна поверх)`, (await values(p))?.title === 'Диван в гостиную' && await p.locator('.overlay.show .modal form [name=title]').count() === 1);
      await publish(p, { budget: 30000, title: 'Диван в гостиную, серый' });
      const mine = rows(`r.buyer_id = ${q(people[who])}`);
      check(`${tag}: человек отредактировал и опубликовал сам — одно желание, двойное нажатие без дубля`, mine.length === 1 && s.posts === 1 && mine[0]?.title === 'Диван в гостиную, серый' && Number(mine[0]?.budget) === 30000, { n: mine.length, posts: s.posts, t: await modalText(p) });
      await shot(p, pre + '-03-published');
      await reload(p);
      check(`${tag}: после публикации черновик очищен — форма сама не открывается, строка пустая`, await values(p) === null && await hero(p) === '' && await stored(p) === null, { v: await values(p), h: await hero(p) });
      await s.ctx.close();
    }

    console.log('3. Свой длинный текст и регистрация с подтверждением почты (компьютер)');
    { const s = await openCtx(browser, true), p = s.page, before = total(); s.confirm = true;
      const long = 'Ищу большой угловой диван в гостиную серого цвета с ящиком для белья и раскладным механизмом еврокнижка до пятидесяти тысяч';
      await p.fill('#wishInputV64', long); await want(p);
      const kept = long.slice(0, 120), text = await modalText(p), shown = (text.match(/желание “([^”]*)”/) || [])[1] || '';
      check('длинный текст показан коротким превью с многоточием', shown.length <= 60 && shown.endsWith('…') && kept.startsWith(shown.slice(0, -1).trim()), shown);
      await p.click('.overlay.show [data-auth-tab-v77="signup"]');
      await p.fill('.overlay.show input[name=email]', 'b1@test.local'); await p.fill('.overlay.show input[name=password]', 'secret-password');
      for (const n of ['consent_terms', 'consent']) await p.check(`.overlay.show input[name=${n}]`);
      await p.click('.overlay.show button[type=submit][value=signup]'); await p.waitForTimeout(1500);
      const note = await modalText(p);
      check('после регистрации объяснено: подтверди почту в этом же браузере, перенос на другое устройство не обещан', /Подтверди почту/.test(note) && /на этом же устройстве и в этом же браузере/.test(note) && /На другом устройстве или в другом браузере черновика не будет/.test(note), note);
      check('в пояснении нет адреса почты, черновик сохранён', !/b1@test/.test(note) && (await stored(p))?.title === kept && !!(await stored(p))?.wait && !/b1@test/.test(JSON.stringify(await stored(p))));
      await shot(p, 'd-04-confirm-note');
      const token = fakeSession('b1');
      const tab = await s.open(`#access_token=${token.access_token}&refresh_token=${token.refresh_token}&expires_in=86400&expires_at=${token.expires_at}&token_type=bearer&type=signup`);
      await waitForm(tab);
      check('ссылка из письма в новой вкладке того же браузера: открыт черновик с прежним текстом', (await values(tab))?.title === kept && /Новое желание/.test(await modalText(tab)), await modalText(tab));
      check('после подтверждения почты ничего не опубликовано само', total() === before && s.posts === 0);
      check('в адресе новой вкладки нет текста черновика', !/диван/i.test(decodeURIComponent(tab.url())));
      await tab.evaluate(() => closeModal()); await tab.waitForTimeout(600);
      check('человек закрыл черновик без публикации — желание не создано', total() === before);
      await s.ctx.close(); }

    console.log('4. Смена аккаунта');
    { const s = await openCtx(browser, false), p = s.page; s.confirm = true;
      await p.fill('#wishInputV64', 'Подарок маме на юбилей'); await want(p);
      await p.click('.overlay.show [data-auth-tab-v77="signup"]');
      await p.fill('.overlay.show input[name=email]', 'b2@test.local'); await p.fill('.overlay.show input[name=password]', 'secret-password');
      for (const n of ['consent_terms', 'consent']) await p.check(`.overlay.show input[name=${n}]`);
      await p.click('.overlay.show button[type=submit][value=signup]'); await p.waitForTimeout(1200);
      await p.evaluate(() => closeModal()); await p.waitForTimeout(300);
      await p.evaluate(() => openAuth()); await p.waitForTimeout(500); await login(p, 'b3'); await p.waitForTimeout(4000);
      check('черновик ждал другой аккаунт: вошедшему пользователю он не показан и удалён', await values(p) === null && await stored(p) === null && !/Подарок маме/.test(await modalText(p)), await modalText(p));
      await s.ctx.close(); }
    { const s = await openCtx(browser, true), p = s.page;
      await p.fill('#wishInputV64', 'Велосипед горный'); await want(p); await login(p, 'b1'); await waitForm(p);
      check('аккаунт А получил свой черновик', (await values(p))?.title === 'Велосипед горный');
      await p.evaluate(() => closeModal()); await p.waitForTimeout(500);
      await p.evaluate(() => signOut()); await p.waitForTimeout(2500);
      check('после выхода текст прежнего пользователя не лежит в общем черновике и строке', await stored(p) === null && !/Велосипед/.test(await hero(p) || ''), await hero(p));
      await p.evaluate(() => openAuth()); await p.waitForTimeout(500);
      check('экран входа после выхода — обычный, без чужого желания', !/Велосипед/.test(await modalText(p)), await modalText(p));
      await login(p, 'b2'); await p.waitForTimeout(4000);
      check('аккаунту Б черновик аккаунта А не показан', await values(p) === null && !/Велосипед/.test(await modalText(p) + (await hero(p) || '')), await modalText(p));
      await s.ctx.close(); }

    console.log('5. Уже выбранные поля и обычное создание');
    { const s = await openCtx(browser, false), p = s.page;
      await p.evaluate(() => openRequest({ title: 'Кресло-качалка', category: 'Диваны и кресла', city: 'Казань', budget: 7000 })); await p.waitForTimeout(700);
      check('гость с выбранными полями: вход объясняет причину', (await modalText(p)).includes('желание “Кресло-качалка”'));
      await login(p, 'b3'); await waitForm(p);
      const v = await values(p);
      check('категория, город и бюджет вернулись в форму', v?.title === 'Кресло-качалка' && v?.category === 'Диваны и кресла' && v?.city === 'Казань' && String(v?.budget).replace(/\D/g, '') === '7000', v);
      await s.ctx.close(); }
    { const s = await openCtx(browser, false), p = s.page;
      await p.evaluate(() => wantV64()); await p.waitForTimeout(400); await p.evaluate(() => openRequest()); await p.waitForTimeout(600);
      const text = await modalText(p);
      check('гость без текста: обычный экран входа, черновик не создаётся', /Войди, чтобы публиковать желания/.test(text) && await stored(p) === null, text);
      await s.ctx.close(); }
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
