// Переезд, часть на сайте (MIG-003, MIG-004, MIG-012): во время работ пароль, почта и коды не меняются; после переезда один раз
// просим включить уведомления заново; черновики с фото переходят со старого адреса на новый кнопкой.
// Старый и новый адрес — 127.0.0.1 и localhost: для браузера это разные сайты. Это Chromium, не настоящий iPhone.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/move_site_v164_browser.cjs [папка для снимков]
const S = require('./stand.cjs'), pw = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
(async () => {
  const port = Number(process.env.STAND_PORT || 9610), NEW = `http://localhost:${port}/`, OLD = `http://127.0.0.1:${port}/`, SHOTS = process.argv[2] || '';
  const server = await S.serve(port), browser = await pw.chromium.launch(), M = '#modal ';
  let passed = 0, failed = 0;
  const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(JSON.stringify(detail)).slice(0, 900))); };
  const group = async (name, run) => { console.log('\n' + name); try { await run(); } catch (e) { failed++; console.log('FAIL  сценарий прерван — ' + String(e.message).split('\n').slice(0, 3).join(' | ')); } };
  const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
  const text = p => p.evaluate(() => document.querySelector('.overlay.show #modal')?.innerText.replace(/\s+/g, ' ') || '');
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
  const works = on => S.admin(`update gimmi_maintenance.state set enabled = ${on}, until_at = ${on ? "now() + interval '1 hour'" : 'null'}`);
  const A = S.addUser('mover' + Date.now() % 100000);

  await group('1. MIG-004 — во время работ вход и чтение открыты, пароль, почта и коды не меняются', async () => {
    const st = await S.openBrowser(browser, { origin: NEW, startAs: A, context: { viewport: { width: 390, height: 844 } } }), p = await st.open();
    await until(p, () => !!user && !!window.gimmiMaintenanceV164);
    const open = name => p.evaluate(async n => { closeModal(); const w = await gimmiCore.lazy('security-v164.js', () => window.gimmiSecurity); await w[n](); }, name);
    await open('password');
    check('без работ форма пароля открывается', await p.locator(M + '[data-action-submit="sec-password"]').count() === 1);
    works(true);
    await p.evaluate(() => gimmiMaintenanceV164.refresh(null, true));
    const asked = st.log.length;
    await p.fill(M + '[name=current]', 'secret-password'); await p.fill(M + '[name=password]', 'correct-horse-77'); await p.fill(M + '[name=repeat]', 'correct-horse-77');
    await p.click(M + '[type=submit]');
    check('уже открытая форма: объяснение под полями, введённое на месте, запроса нет', /Идут работы\. Пароль, почту/.test(await text(p)) && await p.inputValue(M + '[name=password]') === 'correct-horse-77' && !st.log.slice(asked).some(l => /password_check|auth\/v1\/user/.test(String(l))), st.log.slice(asked));
    for (const name of ['password', 'email']) {
      await open(name);
      check(`«${name}»: вместо формы — «Чуть позже»`, /Чуть позже/.test(await text(p)) && await p.locator(M + 'form').count() === 0, await text(p));
    }
    await shot(p, 'works-390');
    await open('open'); await until(p, () => !!document.querySelector('#modal [data-action="sec-mfa-enroll"]'));
    await p.click(M + '[data-action="sec-mfa-enroll"]');
    check('вход с кодом во время работ не включается', /Чуть позже/.test(await text(p)), await text(p));
    works(false);
    await p.evaluate(() => gimmiMaintenanceV164.refresh(null, true));
    await open('email');
    check('работы кончились — форма почты снова открывается', await p.locator(M + '[data-action-submit="sec-email"]').count() === 1);
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  });

  await group('2. MIG-003 — после переезда один раз просим включить уведомления заново', async () => {
    const start = async moved => {
      const st = await S.openBrowser(browser, { origin: NEW, startAs: A, context: { viewport: { width: 390, height: 844 } } });
      await st.ctx.addInitScript(() => {
        const reg = { pushManager: { getSubscription: async () => null }, active: { postMessage() {} }, addEventListener() {}, update: async () => {} };
        Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => ({ ready: Promise.resolve(reg), register: async () => reg, getRegistration: async () => reg, getRegistrations: async () => [reg], addEventListener() {}, removeEventListener() {}, controller: null }), configurable: true });
        Object.defineProperty(window, 'Notification', { value: { permission: 'default', requestPermission: async () => 'denied' }, configurable: true });
      });
      if (moved) await st.ctx.addInitScript(() => { let c; Object.defineProperty(window, 'HOCHU_CONFIG', { get: () => c, set: v => { c = { ...v, moved: true }; }, configurable: true }); });
      const p = await st.open(); await until(p, () => !!user);
      return { st, p };
    };
    let { st, p } = await start(false);
    await S.settle(p, 1500);
    check('до переезда просьбы нет', await p.locator('#pushOfferV72').count() === 0);
    await st.ctx.close();
    ({ st, p } = await start(true));
    check('после переезда вошедший видит просьбу', await until(p, () => /переехал[\s\S]*заново/.test(document.querySelector('#pushOfferV72')?.innerText || '')));
    await shot(p, 'push-moved-390');
    await p.click('#pushOfferV72 [data-kind="no"]');
    await p.reload(); await until(p, () => !!user); await S.settle(p, 1500);
    check('закрыл — больше не спрашиваем', await p.locator('#pushOfferV72').count() === 0);
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  });

  const debug = page => { page.on('console', m => process.env.DEBUG_MOVE && console.log('    [страница] ' + m.text())); page.on('pageerror', e => console.log('    [ошибка] ' + e.message)); };
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gimmi-pages-')), 'pages');
  execFileSync('node', ['scripts/move-pages-v164.mjs', out, OLD, NEW]);
  await group('3. MIG-012 — черновик с тремя фото переходит на новый адрес', async () => {
    const st = await S.openBrowser(browser, { origin: OLD, context: { viewport: { width: 390, height: 844 } } }), seen = [];
    const files = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css' };
    const pages = (pattern, dir) => st.ctx.route(pattern, route => { const name = new URL(route.request().url()).pathname.split('/').pop() || 'index.html'; return route.fulfill({ contentType: files[name.split('.').pop()], body: fs.readFileSync(path.join(out, dir, name), 'utf8') }); });
    await pages(OLD + 'pereezd/**', 'old'); await pages(NEW + 'zabrat/**', 'new/zabrat');
    st.ctx.on('request', r => seen.push(r.url() + ' ' + (r.postData() || '')));
    st.ctx.on('page', debug);
    const p = await st.open();
    await until(p, () => !!window.gimmiDrafts && !!window.gimmiCore);
    const TITLE = 'Ищу синий велосипед для переезда';
    await p.evaluate(title => openRequest({ title }), TITLE);
    await p.waitForSelector('.overlay.show form [name=title]');
    await p.fill('.overlay.show form [name=description]', 'Рост 176, секретная приметка');
    const photo = name => p.evaluate(async n => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#2f6b4f'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText(n, 60, 240); return Array.from(new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .9))).arrayBuffer())); }, name);
    const three = []; for (const n of ['one', 'two', 'three']) three.push({ name: n + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await photo(n)) });
    await p.locator('.overlay.show form input[type=file][accept*="image"]').first().setInputFiles(three);
    const KEY = 'gimi_guest_wish_v121', kept = page => page.evaluate(k => new Promise(done => { const r = indexedDB.open('hochu-device-drafts-v54', 1); r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => done(0); r.onsuccess = () => { const g = r.result.transaction('media').objectStore('media').get(k); g.onsuccess = () => { r.result.close(); done(g.result?.files?.length || 0); }; }; }), KEY);
    let n = 0; for (let i = 0; i < 40 && n < 3; i++) { await S.settle(p, 300); n = await kept(p).catch(() => 0); }
    check('на старом адресе сохранён черновик с тремя фото', n === 3, n);
    // Второй черновик — аккаунта, и то, что переносить нельзя: сеанс и зашифрованный черновик сообщения.
    await p.evaluate(id => {
      const own = { kind: 'wish', actor: id, id: crypto.randomUUID(), fields: { title: 'Ищу лампу из аккаунта' }, updated: Date.now(), photos: 0 };
      localStorage.setItem('hochu_draft_v52_' + id + '_wish', JSON.stringify(own));
      localStorage.setItem('sb-test-auth-token', '{"access_token":"SESSION-KEY"}');
      localStorage.setItem('gimi_secure_draft_x', 'SEALED-TEXT');
    }, A.id);
    await p.goto(OLD + 'pereezd/');
    await p.waitForSelector('#drafts:not([hidden])');
    const before = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    check('страница старого адреса называет число черновиков и честно говорит о сообщениях', /черновики: 2/.test(await p.innerText('main')) && /не переносятся/.test(await p.innerText('main')));
    for (const [w, h, scheme] of [[320, 640, 'light'], [390, 844, 'dark'], [1280, 800, 'light']]) { await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: scheme }); check(`страница помещается: ${w}`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(p, `old-${w}-${scheme}`); }
    await p.setViewportSize({ width: 390, height: 844 });
    const from = seen.length, [q] = await Promise.all([st.ctx.waitForEvent('page'), p.click('#take')]);
    check('новый адрес забрал черновики и фото', await until(q, () => /Забрали черновики: 2, фото: 3/.test(document.getElementById('state').textContent)), await q.innerText('#state'));
    check('старая страница сообщила об итоге', await until(p, () => /Готово.* 2\./.test(document.getElementById('state').textContent)), await p.innerText('#state'));
    await shot(q, 'new-390');
    const moved = await q.evaluate(() => Object.keys(localStorage));
    check('сеанс и зашифрованные сообщения не переданы', !moved.some(k => /auth-token|secure/.test(k)), moved);
    check('в адресах и запросах нет текста черновика', !seen.slice(from).some(x => /приметка|велосипед|лампу/.test(decodeURIComponent(x))), seen.slice(from));
    check('на старом адресе ничего не стёрто', await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())) === before);
    const posts = S.admin('select count(*) from public.requests');
    // Повторное нажатие не портит уже перенесённое, а занятое место не затирается.
    const mine = await q.evaluate(id => { const k = 'hochu_draft_v52_' + id + '_wish', v = { kind: 'wish', actor: id, id: crypto.randomUUID(), fields: { title: 'Начато уже здесь' }, updated: Date.now() }; localStorage.setItem(k, JSON.stringify(v)); return k; }, A.id);
    await q.evaluate(() => { document.getElementById('state').textContent = ''; });
    await p.click('#take');
    await until(q, () => /Забрали/.test(document.getElementById('state').textContent));
    check('начатый на новом адресе черновик цел, прежний лёг в список «Черновики»', await q.evaluate(k => JSON.parse(localStorage.getItem(k)).fields.title === 'Начато уже здесь' && Object.keys(localStorage).some(x => x.startsWith('gimi_draft_archive_v59_') && /лампу/.test(localStorage.getItem(x))), mine));
    await q.evaluate(k => localStorage.removeItem(k), mine);
    await q.goto(NEW);
    await until(q, () => !!window.gimmiDrafts && !!document.querySelector('#guestDraftBarV121'));
    await q.locator('#guestDraftBarV121 button').first().click();
    check('на новом адресе форма открывается заполненной, с тремя фото', await until(q, () => { const f = document.querySelector('.overlay.show form'); return /переезда/.test(f?.elements.title?.value) && f.elements.description.value.includes('приметка') && requestEditorState?.files?.length === 3; }), await text(q));
    await shot(q, 'restored-390');
    check('само ничего не опубликовалось', S.admin('select count(*) from public.requests') === posts);
    await st.ctx.close();
  });

  await group('4. MIG-012 — чужое окно и чужой адрес черновиков не получают и не подсовывают', async () => {
    const ctx = await browser.newContext(), p = await ctx.newPage();
    for (const [pattern, dir] of [[OLD + 'pereezd/**', 'old'], [NEW + 'zabrat/**', 'new/zabrat']]) await ctx.route(pattern, route => { const name = new URL(route.request().url()).pathname.split('/').pop() || 'index.html'; return route.fulfill({ contentType: name.endsWith('js') ? 'text/javascript' : name.endsWith('css') ? 'text/css' : 'text/html', body: fs.readFileSync(path.join(out, dir, name), 'utf8') }); });
    await ctx.route('http://evil.test/**', route => route.fulfill({ contentType: 'text/html', body: '<title>x</title>' }));
    await p.goto('http://evil.test/');
    const [q] = await Promise.all([ctx.waitForEvent('page'), p.evaluate(u => { window.got = []; addEventListener('message', e => got.push(e.data)); window.w = open(u); }, NEW + 'zabrat/')]);
    await q.waitForLoadState();
    await p.evaluate(to => w.postMessage({ type: 'gimmi-drafts', v: 1, drafts: [{ key: 'gimi_guest_wish_v121', value: { v: 1, id: '00000000-0000-4000-8000-000000000001', fields: { title: 'подсунуто' }, updated: Date.now() } }] }, to), NEW);
    await S.settle(q, 700);
    check('посторонний сайт не может подсунуть черновик и не получает ответа', await q.evaluate(() => localStorage.length) === 0 && (await p.evaluate(() => got.length)) === 0);
    await q.close();
    await p.goto(NEW + 'zabrat/');
    check('открытая напрямую страница объясняет, что делать', /старого адреса/.test(await p.innerText('#state')), await p.innerText('#state'));
    await p.goto(OLD + 'pereezd/');
    check('черновиков нет — кнопка одна: «Перейти на новый адрес»', await p.locator('#take').isHidden() && await p.getAttribute('#plain', 'href') === NEW);
    await ctx.close();
  });
  await browser.close(); server.close();
  console.log(`\nmove_site_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
