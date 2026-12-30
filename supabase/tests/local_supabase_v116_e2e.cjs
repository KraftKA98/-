// Сквозной путь покупателя и продавца на НАСТОЯЩЕМ локальном Supabase (Docker: база, вход GoTrue, API, хранилище) с почтой в Mailpit.
// Аккаунты вымышленные, создаются через форму регистрации; письмо подтверждения берётся из Mailpit.
// Повторный аудит, п. 15: путь продолжен до конца сделки — выбор продавца, согласие двоих, передача, завершение кругом, отзыв и ответ,
// жалоба и её разбор модератором; по дороге — двойные нажатия, обрыв связи с повтором, два предложения сразу и чужой третий аккаунт.
// Покупатель и продавец — на разных устройствах: телефон ↔ компьютер, во втором проходе наоборот.
// Схема стенда должна совпадать с рабочей базой (scripts/db-fingerprint-v164.sql), сетевые вызовы базы (net.http_post) — заглушены.
// Запуск: LOCAL_SUPABASE_DIR=/путь/к/папке/с/supabase node supabase/tests/local_supabase_v116_e2e.cjs [папка для скриншотов]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
const { wishAction } = require('./stand.cjs');
const http = require('http'), fs = require('fs'), path = require('path'), { execSync, execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), DIR = process.env.LOCAL_SUPABASE_DIR || '/var/tmp/gimi-supa', SHOTS = process.argv[2] || '';
const env = Object.fromEntries(execSync('npx --yes supabase@3.5.0 status -o env', { cwd: DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').map(l => l.match(/^([A-Z_]+)="(.*)"$/)).filter(Boolean).map(m => [m[1], m[2]]));
const API = env.API_URL, ANON = env.ANON_KEY, MAIL = (env.INBUCKET_URL || env.MAILPIT_URL || 'http://127.0.0.1:54324').replace(/\/$/, '');
const PROD = 'https://vpgzqrwjttyasympoxjm.supabase.co', PORT = 8171, ORIGIN = `http://localhost:${PORT}/`, M = '.overlay.show .modal';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const sql = q => execFileSync('psql', ['-X', '-At', '-q', 'postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres', '-c', q], { encoding: 'utf8' }).trim();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const prodKey = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').match(/supabaseKey:\s*'([^']+)'/)[1];
/* Сайт принимает только адрес вида https://….supabase.co; в отдаваемой стенду копии эта проверка заменена на адрес локального API. Файлы репозитория не меняются. */
const GATE = String.raw`/^https:\/\/[^/]+\.supabase\.co\/?$/`, LOCAL_GATE = '/^http:\\/\\/127\\.0\\.0\\.1:\\d+\\/?$/';
if (!fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes(GATE)) throw new Error('в index.html не найдена проверка адреса Supabase');
/* Сайт отдаётся как есть, но адрес и ключ рабочего проекта в сборке заменены на локальные. */
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404); return res.end('not found'); }
    const ext = path.extname(file);
    if (ext === '.js' || ext === '.html') data = Buffer.from(data.toString('utf8').split(PROD).join(API).split(prodKey).join(ANON).split(GATE).join(LOCAL_GATE));
    /* политика содержимого пускает встроенный код только по отпечатку: копия стенда изменена — отпечатки считаем заново */
    if (ext === '.html') { const t = data.toString('utf8'), sha = [...t.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${require('crypto').createHash('sha256').update(m[1]).digest('base64')}'`).join(' '); data = Buffer.from(t.replace(/script-src 'self'/g, `script-src 'self' ${sha}`)); }
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' }); res.end(data);
  });
});
const mailFor = async (email, after) => {
  for (let i = 0; i < 40; i += 1) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:' + email)}`)).json();
    const item = (list.messages || []).find(m => new Date(m.Created).getTime() >= after - 2000);
    if (item) { const full = await (await fetch(`${MAIL}/api/v1/message/${item.ID}`)).json(); const link = ((full.HTML || '') + ' ' + (full.Text || '')).match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+/); return { subject: full.Subject, link: link && link[0].replace(/&amp;/g, '&') }; }
    await new Promise(r => setTimeout(r, 500));
  }
  return null;
};
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const PNG = Buffer.from(execFileSync('python3', ['-c', "import io,base64\nfrom PIL import Image\nb=io.BytesIO(); Image.new('RGB',(320,240),(60,120,200)).save(b,'PNG'); print(base64.b64encode(b.getvalue()).decode())"], { encoding: 'utf8' }).trim(), 'base64');

const D = require('./deal_screen_lib.cjs');
const q = v => `'${String(v).replace(/'/g, "''")}'`, FORM = M + ' form', PASS = 'Local-stand-pass-1', LIMIT = 25000;
const until = (page, fn, arg, timeout = LIMIT) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const see = (page, re, timeout) => until(page, r => new RegExp(r).test(document.querySelector('.overlay.show .modal')?.innerText.replace(/\s+/g, ' ') || ''), re.source, timeout);
const rows = async (query, want, timeout = 12000) => { let v = ''; for (const end = Date.now() + timeout; Date.now() < end; await new Promise(r => setTimeout(r, 250))) { v = sql(query); if (want instanceof RegExp ? want.test(v) : v === want) break; } return v; };
const calm = page => page.evaluate(() => Promise.race([Promise.all([...document.querySelectorAll('.overlay.show')].flatMap(e => e.getAnimations({ subtree: true })).filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 1500))]));
const press = async (page, sel, n = 0) => { const b = page.locator(sel).nth(n); await b.waitFor({ state: 'visible', timeout: LIMIT }); await calm(page); await b.scrollIntoViewIfNeeded(); await b.click(); };
const drain = () => sql('select gimmi_outbox.drain()');
/* Запрос к локальному API ключом настоящего сеанса человека: проверка прав без интерфейса. */
const api = async (token, pathname, body, method) => { const r = await fetch(API + pathname, { method: method || (body ? 'POST' : 'GET'), headers: { apikey: ANON, authorization: 'Bearer ' + (token || ANON), 'content-type': 'application/json', prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); let data = null; try { data = await r.json(); } catch { /* ответ без тела */ } return { status: r.status, data }; };
const rpc = (token, name, body) => api(token, '/rest/v1/rpc/' + name, body);
const tokenOf = page => page.evaluate(() => db.auth.getSession().then(r => r.data.session.access_token));

async function context(browser, desktop) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1366, height: 850 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', permissions: ['clipboard-read', 'clipboard-write'] });
  const st = { ctx, desktop, leaks: [], pageErrors: [], hosts: new Set() };
  await ctx.route(/supabase\.co/, route => { st.leaks.push(route.request().method() + ' ' + route.request().url().slice(0, 80)); route.abort(); });
  ctx.on('request', r => { try { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol)) st.hosts.add(u.host); } catch { /* не адрес */ } });
  if (!desktop) await ctx.addInitScript(() => { window.__shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared.push(d); } }); });
  st.open = async (url = ORIGIN) => { const page = await ctx.newPage(); page.setDefaultTimeout(LIMIT); page.on('dialog', d => d.accept()); page.on('pageerror', e => st.pageErrors.push(e.message.slice(0, 160) + ' @ ' + String(e.stack || '').split('\n').slice(1, 4).join(' | ').slice(0, 400))); await page.goto(url, { waitUntil: 'load' }); await until(page, () => typeof db !== 'undefined' && typeof showRequest === 'function'); return page; };
  return st;
}
/* Браузер без экрана считает видимыми все вкладки; у человека прежняя вкладка уходит в фон — и черновик не забирает (drafts-v164.js). */
const toBack = page => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); });
async function signup(page, email) {
  await press(page, M + ' [data-auth-tab-v77="signup"]'); await page.fill(M + ' input[name=email]', email); await page.fill(M + ' input[name=password]', PASS);
  for (const name of ['consent_terms', 'consent']) await page.check(`${M} input[name=${name}]`);
  const at = Date.now(); await press(page, M + ' button[type=submit][value=signup]'); await see(page, /Подтверди почту/); return at;
}

/* Форма желания: до шага «Проверка» с бюджетом и городом. */
async function fill(page, budget) {
  const shown = sel => page.locator(FORM + ' ' + sel).first().isVisible();
  const next = async () => { const x = page.locator(FORM + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await x.count()) { await calm(page); await x.click(); await calm(page); } };
  for (let i = 0; i < 4 && !await shown('[name=budget]'); i += 1) await next();
  await page.fill(FORM + ' [name=budget]', budget);
  const city = page.locator(FORM + ' [name=city]'); if (await city.isVisible() && !await city.inputValue()) await city.fill('Екатеринбург');
  for (let i = 0; i < 3 && !await shown('[type=submit]'); i += 1) await next();
}

async function scenario(browser, buyerDesktop) {
  const tag = buyerDesktop ? 'покупатель на компьютере, продавец на телефоне' : 'покупатель на телефоне, продавец на компьютере', pre = buyerDesktop ? 'd' : 'm', n = Date.now() % 1000000;
  const buyerMail = `pokupatel${n}@stand.test`, sellerMail = `prodavec${n}@stand.test`, otherMail = `postoronniy${n}@stand.test`, title = `Диван угловой серый ${pre}${n}`;
  console.log(`\n=== ${tag} (эмуляция) ===\n1. Покупатель: желание до входа → регистрация → письмо → черновик`);
  const B = await context(browser, buyerDesktop), b0 = await B.open();
  const start = async () => { await press(b0, '#wishBarV64 button[type=submit]'); await b0.waitForSelector(FORM + ' [name=title]'); };
  await b0.fill('#wishInputV64', title); await start();
  check('гость заполняет желание до входа, название перенесено', await b0.inputValue(FORM + ' [name=title]') === title);
  await b0.evaluate(() => closeModal()); await b0.reload({ waitUntil: 'load' }); await b0.waitForSelector('#wishInputV64');
  const saved = b0.locator('main button:visible', { hasText: /^Продолжить$/ }).first();
  check('закрытая форма и обновление страницы черновик не стирают', await saved.waitFor({ timeout: 8000 }).then(() => b0.evaluate(t => document.querySelector('main').innerText.includes(`Черновик желания «${t}» сохранён`), title), () => false));
  await saved.click(); await b0.waitForSelector(FORM + ' [name=title]'); await until(b0, t => document.querySelector('.overlay.show .modal form [name=title]').value === t, title);
  await fill(b0, '45000'); await press(b0, FORM + ' [type=submit]'); await b0.waitForSelector(M + ' input[name=email]');
  check('экран входа объясняет, зачем войти', (await modalText(b0)).includes(`Войди или зарегистрируйся, чтобы опубликовать желание «${title}»`), await modalText(b0));
  const at = await signup(b0, buyerMail);
  check('после регистрации показано «Подтверди почту», сеанса ещё нет', /Подтверди почту/.test(await modalText(b0)) && await b0.evaluate(() => !user), await modalText(b0));
  const mail = await mailFor(buyerMail, at);
  check('письмо подтверждения пришло и содержит ссылку', !!mail?.link, mail);
  await toBack(b0);
  const b = await B.open(mail.link); await b.waitForSelector(FORM + ' [name=title]').catch(() => {});
  check('ссылка из письма в новой вкладке: вход выполнен, открыт черновик с тем же текстом', await until(b, t => !!user && document.querySelector('.overlay.show .modal form [name=title]')?.value === t, title), await modalText(b));
  check('само ничего не опубликовано', sql(`select count(*) from public.requests where title = ${q(title)}`) === '0');
  await shot(b, pre + '-1-draft');
  await b.locator(FORM + ' input[type=file]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG });
  await until(b, () => document.querySelectorAll('.overlay.show .modal form img').length > 0, null, 6000); await shot(b, pre + '-1b-photo');
  await fill(b, '45000');
  await press(b, FORM + ' [type=submit]');
  await until(b, () => document.querySelector('#wishPublishConfirmV42') || document.querySelector('[data-published-v158]'), null, 6000);
  /* двойное нажатие открывает вопрос об имени и не отвечает на него вторым касанием */
  await b.locator('#wishPublishConfirmV42').waitFor(); await calm(b); await b.locator('#wishPublishConfirmV42').scrollIntoViewIfNeeded(); await b.locator('#wishPublishConfirmV42').dblclick();
  await b.waitForSelector('dialog.g-ask[open] input'); await b.fill('dialog.g-ask[open] input', 'Анна');
  check('перед первой публикацией сайт один раз спрашивает имя', sql(`select count(*) from public.requests where title = ${q(title)}`) === '0');
  /* двойное нажатие: публикация одна */
  await b.dblclick('dialog.g-ask[open] [value=ok]');
  const wish = await rows(`select id from public.requests where title = ${q(title)}`, /^[0-9a-f-]{36}$/, 20000);
  check('двойное нажатие публикует одно желание, имя сохранено', /^[0-9a-f-]{36}$/.test(wish) && sql(`select count(*) from public.requests where title = ${q(title)}`) === '1' && sql(`select display_name from public.profiles where id = (select buyer_id from public.requests where title = ${q(title)})`) === 'Анна', { wish, text: (await modalText(b)).slice(0, 400), toast: await b.evaluate(() => document.getElementById('toast')?.innerText) });
  const photo = await rows(`select coalesce(image_paths[1],'') from public.requests where id = ${q(wish)}`, /.+/, 15000);
  check('фото загружено в хранилище и привязано к желанию', !!photo && sql(`select count(*) from storage.objects where bucket_id = 'hochu-request-images' and name = ${q(photo)}`) === '1', photo);
  await shot(b, pre + '-2-published');
  await deal(browser, { B, b, wish, title, buyerMail, sellerMail, otherMail, tag, pre });
}

async function deal(browser, ctx) {
  const { B, b, wish, title, buyerMail, sellerMail, otherMail, pre } = ctx;
  console.log('2. Продавец: ссылка, регистрация, предложение');
  await b.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, wish); await b.waitForSelector(M + ' [data-on-click*="shareWish"]'); await b.locator(M + ' [data-on-click*="shareWish"]').first().evaluate(e => e.click());
  await press(b, `dialog.wsend-v164 [data-share-go="${B.desktop ? 'copy' : 'send'}"]`);
  await until(b, () => (window.__shared ? window.__shared.length : /скопир/i.test(document.getElementById('toast')?.innerText || '')), null, 6000);
  const link = ((B.desktop ? await b.evaluate(() => navigator.clipboard.readText()) : await b.evaluate(() => window.__shared[0]?.text || '')).match(/https?:\/\/\S+$/) || [''])[0];
  check('«Поделиться» выдаёт ссылку на эту карточку на адресе стенда', link === `${ORIGIN}open/?wish=${wish}&share=1`, link);
  const Sx = await context(browser, !B.desktop), s0 = await Sx.open(`${ORIGIN}?wish=${wish}`); await s0.waitForSelector(wishAction('button[data-on-click^="openOffer("]'));
  const card = await modalText(s0);
  check('чистый браузер по ссылке видит именно эту карточку, без почты покупателя', card.includes(title) && !card.includes(buyerMail), card.slice(0, 200));
  check('фото в карточке у гостя загрузилось', await until(s0, () => [...document.querySelectorAll('.overlay.show .modal .request-photo-gallery img')].some(i => !i.hidden && i.naturalWidth > 0)));
  await shot(s0, pre + '-3-guest-card');
  await press(s0, wishAction('button[data-on-click^="openOffer("]')); await s0.waitForSelector(M + ' input[name=email]');
  const at = await signup(s0, sellerMail), mail = await mailFor(sellerMail, at);
  await toBack(s0);
  const s = await Sx.open(mail.link); await s.waitForSelector(FORM + ' [name=price]').catch(() => {});
  check('после подтверждения почты продавец в той же карточке, открыта форма ответа', await see(s, /Предложить вариант/) && (await modalText(s)).includes(title), (await modalText(s)).slice(0, 300));
  check('само предложение не отправлено', sql(`select count(*) from public.offers where request_id = ${q(wish)}`) === '0');
  await s.fill(FORM + ' [name=price]', '42000'); await s.fill(FORM + ' [name=description]', 'Есть такой диван в наличии, привезу завтра.');
  await press(s, FORM + ' [type=submit]'); await s.waitForSelector('dialog.g-ask[open] input');
  check('перед первым предложением сайт один раз спрашивает имя и ничего не отправляет', sql(`select count(*) from public.offers where request_id = ${q(wish)}`) === '0');
  /* обрыв связи: предложение не потеряно, повтор отправляет один раз */
  await s.fill('dialog.g-ask[open] input', 'Магазин Кроха'); await Sx.ctx.setOffline(true); await s.click('dialog.g-ask[open] [value=ok]'); await until(s, () => /связ|интернет|сет/i.test(document.querySelector('dialog.g-ask[open]')?.innerText || ''), null, 40000); await shot(s, pre + '-4a-name-offline');
  if (await s.locator('dialog.g-ask[open]').count()) { await s.fill('dialog.g-ask[open] input', 'Магазин Кроха'); await Sx.ctx.setOffline(false); await s.click('dialog.g-ask[open] [value=ok]'); await rows(`select display_name from public.profiles where id in (select id from auth.users where email = ${q(sellerMail)})`, 'Магазин Кроха'); }
  const offer = await rows(`select id from public.offers where request_id = ${q(wish)}`, /^[0-9a-f-]{36}/, 20000);
  check('связь вернулась: имя сохранено, предложение отправлено одно', /^[0-9a-f-]{36}$/.test(offer), { offer, text: (await modalText(s)).slice(0, 400) });

  console.log('3. Третий аккаунт: второе предложение и чужие данные');
  const Z = await context(browser, true), z0 = await Z.open(); await z0.evaluate(() => openAuth()); const at3 = await signup(z0, otherMail), mail3 = await mailFor(otherMail, at3), z = (await toBack(z0), await Z.open(mail3.link));
  check('третий аккаунт вошёл', await until(z, () => !!user));
  const zt = await tokenOf(z), bt = await tokenOf(b), stt = await tokenOf(s);
  const uid = t => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub, [buyer, seller, other] = [bt, stt, zt].map(uid);
  const second = await api(zt, '/rest/v1/offers', { request_id: wish, seller_id: other, price: 41000, description: 'Похожий диван, есть доставка' });
  check('второй продавец тоже отвечает на желание', second.status === 201, second);
  const own = await api(zt, `/rest/v1/offers?id=eq.${offer}&select=id,price`);
  check('чужое предложение третьему не видно', own.status === 200 && own.data.length === 0, own);

  console.log('4. Покупатель: уведомление, карточка, чат');
  drain();
  check('покупателю записано уведомление о предложении', Number(await rows(`select count(*) from public.notifications where recipient_id = ${q(buyer)}`, /[1-9]/)) >= 1);
  await b.reload({ waitUntil: 'load' }); await until(b, () => typeof offers !== 'undefined' && offers.length > 1);
  await b.evaluate(id => showRequest(id), wish);
  check('покупатель видит оба предложения', await see(b, /42\s?000/) && await see(b, /41\s?000/), (await modalText(b)).slice(0, 500));
  await shot(b, pre + '-5-offers');
  const CHAT = M + ' form[data-on-submit*="sendMessage"] textarea', SEND = M + ' button[aria-label="Отправить сообщение"]';
  const say = async (page, words) => { await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openChat(id); }, offer); await page.waitForSelector(CHAT); await page.fill(CHAT, words); await press(page, SEND); return rows(`select count(*) from public.messages where offer_id = ${q(offer)} and body = ${q(words)}`, '1'); };
  check('покупатель написал в чат', await say(b, 'Здравствуйте! Когда можно посмотреть?') === '1');
  check('продавец ответил', await say(s, 'Добрый день, сегодня в 19:00.') === '1');
  check('продавец видит вопрос покупателя', await see(s, /Когда можно посмотреть/));
  await shot(s, pre + '-6-chat');
  const spy = await api(zt, `/rest/v1/messages?offer_id=eq.${offer}&select=body`), put = await api(zt, '/rest/v1/messages', { offer_id: offer, sender_id: other, body: 'Чужой' });
  check('посторонний не читает переписку и не пишет в неё', spy.status === 200 && spy.data.length === 0 && put.status >= 400 && sql(`select count(*) from public.messages where offer_id = ${q(offer)}`) === '2', { spy, put });

  console.log('5. Выбор продавца');
  const grab = await rpc(zt, 'gimi_selection_v122', { p_action: 'select', p_data: { offer_id: offer } });
  check('выбрать за покупателя посторонний не может', grab.status >= 400 && sql(`select count(*) from public.deals where offer_id = ${q(offer)}`) === '0', grab);
  await b.evaluate(id => { closeModal(); openSelectionV58(id); }, offer);
  const pickBtn = b.locator(M + ' [data-select-confirm-v122]'); await pickBtn.waitFor({ state: 'visible' }); await until(b, () => !document.querySelector('.overlay.show [data-select-confirm-v122]').disabled);
  check('перед выбором показана сводка условий с ценой', /42\s?000/.test(await modalText(b)), (await modalText(b)).slice(0, 500)); await shot(b, pre + '-7-selection');
  await calm(b); await pickBtn.scrollIntoViewIfNeeded(); await pickBtn.dblclick();
  const dealId = await rows(`select id from public.deals where offer_id = ${q(offer)}`, /^[0-9a-f-]{36}$/);
  check('двойное нажатие «Выбрать» — одна сделка, у желания один выбранный продавец', /^[0-9a-f-]{36}$/.test(dealId) && sql(`select count(*) from public.deals where request_id = ${q(wish)}`) === '1', { dealId, text: (await modalText(b)).slice(0, 400) });
  const race = await rpc(bt, 'gimi_selection_v122', { p_action: 'select', p_data: { offer_id: second.data?.[0]?.id } });
  check('второго продавца к тому же желанию не выбрать', race.status >= 400 && sql(`select count(*) from public.deals where request_id = ${q(wish)}`) === '1', race);

  console.log('6. Сделка: согласие двоих, передача, завершение');
  const stage = () => sql(`select f.stage || ':' || d.status from public.deals d join hochu_workspace_private.flow f on f.deal_id = d.id where d.id = ${q(dealId)}`);
  const stageIs = want => rows(`select f.stage || ':' || d.status from public.deals d join hochu_workspace_private.flow f on f.deal_id = d.id where d.id = ${q(dealId)}`, want);
  const open = async page => { await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openDealFlow(id); }, dealId); await page.waitForSelector('.overlay.show #dealFlowPanel .deal-next-v36 .btn'); };
  const act = async page => { await open(page); const btn = page.locator('.overlay.show #dealFlowPanel .deal-next-v36 .btn:visible').first(); await calm(page); await btn.scrollIntoViewIfNeeded(); await btn.click(); };
  const strange = await rpc(zt, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: dealId, step: 'agree', revision: 0 } });
  check('посторонний не двигает чужую сделку', strange.status >= 400 && stage() === 'selected:selected' || /selected/.test(stage()), { strange, stage: stage() });
  await act(b); await shot(b, pre + '-8-deal');
  await act(s); await shot(s, pre + '-9-deal-seller');
  check('согласие двоих: сделка согласована', /^agreed/.test(await stageIs(/^agreed/)), stage());
  await act(s); await shot(s, pre + '-10-ready');
  check('продавец отметил готовность к передаче', /^ready/.test(await stageIs(/^ready/)), { stage: stage(), text: (await modalText(s)).slice(0, 600) });
  await open(b); await act(b); await b.waitForSelector(D.FINISH); await shot(b, pre + '-11-finish');
  await D.slide(b, 0.5); check('круг отпущен на середине — сделка не завершена', /^ready/.test(stage()), stage());
  await D.slide(b); check('круг доведён — сделка завершена', /^completed:/.test(await stageIs(/^completed:/)), stage());
  const again = await rpc(bt, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: dealId, step: 'received', revision: Number(sql(`select revision from hochu_workspace_private.flow where deal_id = ${q(dealId)}`)) } });
  check('повторное завершение ничего не меняет', /^completed:/.test(stage()), again);

  console.log('7. Отзыв, ответ на отзыв, жалоба');
  const early = await rpc(zt, 'hochu_review_seller_v8', { p_deal_id: dealId, p_rating: 1, p_comment: 'Не покупал' });
  check('отзыв по чужой сделке не принят', early.status >= 400 && sql('select count(*) from public.seller_reviews where deal_id = ' + q(dealId)) === '0', early);
  await b.waitForSelector(D.FINISH + ' input[name=rating]', { state: 'attached' }); await shot(b, pre + '-12-rate');
  await b.locator(D.FINISH + ' .stars-v158 label').last().click(); await b.locator(D.FINISH + ' [data-finish-tag]').first().click(); await b.fill(D.FINISH + ' [name=comment]', 'Диван как на фото, спасибо!'); await b.locator(D.FINISH + ' [type=submit]').dblclick();
  const review = await rows(`select rating || ':' || comment from public.seller_reviews where deal_id = ${q(dealId)}`, /./);
  check('отзыв сохранён один раз: пять звёзд, метка и слова', /^5:.*Диван как на фото/.test(review) && sql('select count(*) from public.seller_reviews where deal_id = ' + q(dealId)) === '1', { review, text: await b.evaluate(() => document.querySelector('dialog.g-deal-finish')?.innerText) });
  const rid = sql(`select id from public.seller_reviews where deal_id = ${q(dealId)}`), reply = await rpc(stt, 'gimmi_review_reply', { p_review: rid, p_body: 'Спасибо, приходите ещё!' }), notMine = await rpc(zt, 'gimmi_review_reply', { p_review: rid, p_body: 'Чужой ответ' });
  check('продавец отвечает на отзыв, посторонний — нет', reply.status < 300 && notMine.status >= 400, { reply, notMine });
  await b.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openChat(id); }, offer); await b.waitForSelector(CHAT); await b.locator(M + ' [data-action="report-chat-v158"]').first().evaluate(e => e.click());
  await b.waitForSelector(M + ' form[data-report-v158]'); await b.fill(M + ' form[data-report-v158] textarea', 'Проверка жалобы на стенде'); await shot(b, pre + '-13-report'); await press(b, M + ' form[data-report-v158] [type=submit]');
  const report = await rows(`select id from public.hochu_reports where reporter_id = ${q(buyer)}`, /^[0-9a-f-]{36}$/);
  check('жалоба на собеседника отправлена', /^[0-9a-f-]{36}$/.test(report), (await modalText(b)).slice(0, 500));
  const peek = await api(zt, `/rest/v1/hochu_reports?id=eq.${report}&select=id`), sellerPeek = await api(stt, `/rest/v1/hochu_reports?id=eq.${report}&select=id`);
  check('жалобу не видит ни посторонний, ни тот, на кого жалуются', [peek, sellerPeek].every(x => x.status >= 400 || x.data.length === 0), { peek, sellerPeek });
  const inboxNo = await rpc(zt, 'gimmi_moderation_inbox_v158', {});
  check('очередь модерации закрыта для обычного человека', inboxNo.status >= 400 || JSON.stringify(inboxNo.data).length < 30, inboxNo);
  sql(`insert into public.hochu_admins(user_id) values (${q(other)})`);
  const inbox = await rpc(zt, 'gimmi_moderation_inbox_v158', {});
  const queue = inbox.data?.find?.(x => x.queue === 'reports'), one = await rpc(zt, 'gimmi_report_review', { p_report: report });
  check('модератор видит жалобу в очереди и открывает её', queue?.open >= 1 && one.status === 200 && JSON.stringify(one.data).includes('Проверка жалобы на стенде'), { queue, one });
  sql(`delete from public.hochu_admins where user_id = ${q(other)}`);

  console.log('8. Повторный вход и выход');
  drain();
  const all = [B, Sx, Z];
  for (const x of all) for (const p of x.ctx.pages()) await p.close();
  const L = await context(browser, !B.desktop), l = await L.open(); await l.evaluate(() => openAuth()); await l.waitForSelector(M + ' input[name=email]');
  await l.fill(M + ' input[name=email]', sellerMail); await l.fill(M + ' input[name=password]', 'neverniy-parol'); await press(l, M + ' button[type=submit][value=login]');
  check('неверный пароль: понятный отказ, входа нет', await see(l, /[Нн]еверн|не подош/) && await l.evaluate(() => !user), await modalText(l));
  await l.fill(M + ' input[name=password]', PASS); await press(l, M + ' button[type=submit][value=login]');
  check('вход по почте и паролю работает', await until(l, () => typeof user !== 'undefined' && !!user));
  all.push(L);
  check('ни одного обращения к рабочему проекту', all.every(x => x.leaks.length === 0), all.flatMap(x => x.leaks));
  check('ошибок страницы нет', all.every(x => x.pageErrors.length === 0), all.flatMap(x => x.pageErrors));
  console.log('   адреса, к которым обращалась страница: ' + [...new Set(all.flatMap(x => [...x.hosts]))].join(', '));
  for (const x of all) await x.ctx.close();
}

(async () => {
  await new Promise(r => server.listen(PORT, r)); const browser = await chromium.launch();
  try {
    console.log('0. Куда смотрит сборка');
    check('локальный Supabase отвечает: вход требует подтверждения почты, вход по телефону выключен', await fetch(`${API}/auth/v1/settings`, { headers: { apikey: ANON } }).then(r => r.json()).then(s => s.mailer_autoconfirm === false && s.external?.phone === false).catch(() => false));
    const P = await context(browser, true), probe = await P.open();
    const cfg = await probe.evaluate(() => ({ url: window.HOCHU_CONFIG?.supabaseUrl, storage: db.storage.from('hochu-request-images').getPublicUrl('x/y.png').data.publicUrl }));
    check('сборка и хранилище на стенде — локальные', cfg.url === API && cfg.storage.startsWith(API + '/storage/'), cfg);
    await P.ctx.close();
    for (const desktop of process.env.ONLY ? [process.env.ONLY === 'd'] : [false, true]) await scenario(browser, desktop);
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.stack.split('\n').slice(0, 6).join(' ')); for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `${SHOTS || '/tmp'}/crash-${browser.contexts().indexOf(c)}-${i}.png` }).catch(() => { /* вкладка закрыта */ }); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
})();
