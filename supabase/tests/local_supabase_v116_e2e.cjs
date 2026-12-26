// Сквозной путь покупателя и продавца на НАСТОЯЩЕМ локальном Supabase (Docker: база, вход GoTrue, API, хранилище) с почтой в Mailpit.
// Аккаунты вымышленные, создаются через форму регистрации; письмо подтверждения берётся из Mailpit.
// Запуск: LOCAL_SUPABASE_DIR=/путь/к/папке/с/supabase node supabase/tests/local_supabase_v116_e2e.cjs [папка для скриншотов]
require('./prod-guard.cjs'); // CL2-FIX-04: без GIMMI_ALLOW_PROD=1 рабочий проект недоступен
const { chromium, devices } = require('playwright');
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

async function context(browser, desktop) {
  const ctx = await browser.newContext({ ...(desktop ? { viewport: { width: 1366, height: 850 } } : devices['iPhone 13']), serviceWorkers: 'block', locale: 'ru-RU', permissions: ['clipboard-read', 'clipboard-write'] });
  const st = { ctx, leaks: [], pageErrors: [], hosts: new Set() };
  await ctx.route(/supabase\.co/, route => { st.leaks.push(route.request().method() + ' ' + route.request().url().slice(0, 80)); route.abort(); });
  ctx.on('request', r => { try { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol)) st.hosts.add(u.host); } catch { /* не адрес */ } });
  if (!desktop) await ctx.addInitScript(() => { window.__shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared.push(d); } }); });
  st.open = async (url = ORIGIN) => { const page = await ctx.newPage(); page.on('dialog', d => d.accept()); page.on('pageerror', e => st.pageErrors.push(e.message.slice(0, 160) + ' @ ' + String(e.stack || '').split('\n').slice(1, 4).join(' | ').slice(0, 400))); await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1500); return page; };
  return st;
}
async function signup(page, email) {
  await page.click(M + ' [data-auth-tab-v77="signup"]'); await page.fill(M + ' input[name=email]', email); await page.fill(M + ' input[name=password]', 'Local-stand-pass-1');
  for (const name of ['consent_terms', 'consent']) await page.check(`${M} input[name=${name}]`);
  const at = Date.now(); await page.click(M + ' button[type=submit][value=signup]'); await page.waitForTimeout(2000); return at;
}

(async () => {
  await new Promise(r => server.listen(PORT, r)); const browser = await chromium.launch();
  try {
    console.log('0. Куда смотрит сборка');
    check('локальный Supabase отвечает: вход требует подтверждения почты, вход по телефону выключен', await fetch(`${API}/auth/v1/settings`, { headers: { apikey: ANON } }).then(r => r.json()).then(s => s.mailer_autoconfirm === false && s.external.email === true && s.external.phone === false));
    const P = await context(browser, true), probe = await P.open();
    const cfg = await probe.evaluate(() => ({ url: window.HOCHU_CONFIG?.supabaseUrl, storage: db.storage.from('hochu-request-images').getPublicUrl('x/y.png').data.publicUrl, rest: db.rest?.url || '', auth: db.auth?.url || '' }));
    check('сборка на стенде указывает на локальный API', cfg.url === API && cfg.rest.startsWith(API) && cfg.auth.startsWith(API), cfg);
    check('хранилище в сборке — локальное', cfg.storage.startsWith(API + '/storage/'), cfg.storage);
    check('в отдаваемых файлах сайта не осталось адреса и ключа рабочего проекта', await probe.evaluate(async (bad) => { const names = [...document.querySelectorAll('script[src]')].map(s => s.src).filter(s => s.startsWith(location.origin)); const texts = await Promise.all([location.href, ...names].map(u => fetch(u).then(r => r.text()))); return !texts.some(t => bad.some(b => t.includes(b))); }, ['vpgzqrwjttyasympoxjm', prodKey]));
    await P.ctx.close();

    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон (эмуляция iPhone 13)', pre = desktop ? 'd' : 'm', n = Date.now() % 1000000;
      const buyerMail = `pokupatel${n}@stand.test`, sellerMail = `prodavec${n}@stand.test`, title = `Диван угловой серый ${desktop ? 'д' : 'т'}${n}`;
      console.log(`\n=== ${tag} ===\n1. Покупатель: желание до входа → регистрация → письмо → черновик`);
      const B = await context(browser, desktop), b = await B.open();
      await b.fill('#wishInputV64', title); await b.click('#wishBarV64 button[type=submit]'); await b.waitForSelector(M + ' input[name=email]');
      check(`${tag}: экран входа объясняет, зачем войти`, (await modalText(b)).includes('Войди, чтобы опубликовать желание “' + title.slice(0, 20)));
      await b.evaluate(() => closeModal()); await b.goto(ORIGIN + '#catalog'); await b.goBack().catch(() => {}); await b.reload({ waitUntil: 'load' }); await b.waitForSelector('#wishInputV64'); await b.waitForTimeout(1200);
      check(`${tag}: отмена входа, «назад» и обновление страницы черновик не стирают`, await b.inputValue('#wishInputV64') === title, await b.inputValue('#wishInputV64'));
      await b.click('#wishBarV64 button[type=submit]'); await b.waitForSelector(M + ' input[name=email]');
      const at = await signup(b, buyerMail);
      check(`${tag}: после регистрации показано «Подтверди почту», сессии ещё нет`, /Подтверди почту/.test(await modalText(b)) && await b.evaluate(() => !user), await modalText(b));
      const mail = await mailFor(buyerMail, at);
      check(`${tag}: письмо подтверждения пришло в Mailpit и содержит ссылку`, !!mail?.link, mail);
      const b2 = await B.open(mail.link); await b2.waitForSelector(M + ' form [name=title]', { timeout: 25000 }).catch(() => {}); await b2.waitForTimeout(1200);
      const draft = await b2.evaluate(() => ({ user: !!user, title: document.querySelector('.overlay.show .modal form [name=title]')?.value || '', category: document.querySelector('.overlay.show .modal form [name=category]')?.value || '', modal: (document.querySelector('.overlay.show .modal')?.innerText || '').slice(0, 160), ls: localStorage.getItem('gimi_first_wish_v113') }));
      check(`${tag}: ссылка из письма в новой вкладке: вход выполнен, открыт черновик с тем же текстом`, draft.user && draft.title === title, draft);
      check(`${tag}: автоматически ничего не опубликовано`, sql(`select count(*) from public.requests where title = '${title}'`) === '0');
      await shot(b2, pre + '-1-draft');
      const next = async () => { const x = b2.locator(M + ' form .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await x.count()) { await x.scrollIntoViewIfNeeded(); await x.click(); await b2.waitForTimeout(500); } };
      await b2.locator(M + ' form input[type=file]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PNG }); await b2.waitForTimeout(1200);
      for (let i = 0; i < 3 && !await b2.locator(M + ' form [name=budget]').isVisible(); i += 1) await next();
      if (!await b2.locator(M + ' form [name=budget]').isVisible()) { await shot(b2, pre + '-x-stuck'); throw new Error('форма не перешла к условиям: ' + (await modalText(b2)).slice(0, 500) + ' | кнопки: ' + await b2.evaluate(() => [...document.querySelectorAll('.overlay.show .modal form button')].filter(x => x.offsetParent).map(x => x.innerText.trim() + '[' + [...x.attributes].map(a => a.name).join(',') + ']').join('; '))); }
      await b2.fill(M + ' form [name=budget]', '45000');
      const city = b2.locator(M + ' form [name=city]'); if (await city.isVisible() && !await city.inputValue()) { await city.fill('Екатеринбург'); await b2.waitForTimeout(500); const pick = b2.locator(M + ' form :is([data-city], .city-option, [role=option], li, button):visible', { hasText: /^\s*Екатеринбург/ }).first(); if (await pick.count()) await pick.click().catch(() => {}); await b2.waitForTimeout(300); }
      for (let i = 0; i < 3 && !await b2.locator(M + ' form [type=submit]').isVisible(); i += 1) await next();
      const sub = b2.locator(M + ' form [type=submit]').first(); await sub.scrollIntoViewIfNeeded(); await sub.click(); await b2.waitForTimeout(800);
      const confirm = b2.locator('#wishPublishConfirmV42'); if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.click(); }
      await b2.waitForTimeout(5000);
      const wish = sql(`select id from public.requests where title = '${title}'`);
      const photo = sql(`select coalesce(image_paths[1],'') from public.requests where title = '${title}'`);
      check(`${tag}: покупатель сам нажал «Опубликовать» — желание создано`, /^[0-9a-f-]{36}$/.test(wish), { wish, toast: await b2.evaluate(() => document.getElementById('toast')?.innerText), text: (await modalText(b2)).slice(0, 200) });
      check(`${tag}: фото загружено в локальное хранилище и привязано к желанию`, !!photo && sql(`select count(*) from storage.objects where bucket_id='hochu-request-images' and name='${photo}'`) === '1', photo);
      const stored = photo ? await fetch(`${API}/storage/v1/object/public/hochu-request-images/${photo}`) : null;
      check(`${tag}: фото отдаётся хранилищем как картинка`, !!stored && stored.status === 200 && /^image\//.test(stored.headers.get('content-type') || ''), stored && [stored.status, stored.headers.get('content-type')]);

      console.log('2. Ссылка «Поделиться» и продавец');
      await b2.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, wish); await b2.waitForSelector(M + ' [data-on-click*="shareWish"]'); await b2.locator(M + ' [data-on-click*="shareWish"]').first().click();
      /* Новый аудит, п. 509: окно «Отправить желание»; ссылка — в конце текста, с меткой share=1. */
      await b2.locator(`dialog.wsend-v164 [data-share-go="${desktop ? 'copy' : 'send'}"]`).click(); await b2.waitForTimeout(1000);
      const link = ((desktop ? await b2.evaluate(() => navigator.clipboard.readText()) : await b2.evaluate(() => window.__shared[0]?.text || '')).match(/https?:\/\/\S+$/) || [''])[0];
      check(`${tag}: «Поделиться» выдаёт ссылку на эту карточку на адресе стенда`, link === `${ORIGIN}open/?wish=${wish}&share=1`, link);
      /* ГИММИ 140: ссылка ведёт на отдельную страницу желания; на стенде её нет, поэтому гость открывает желание так же, как это делает кнопка на той странице. */
      const Sx = await context(browser, desktop), s = await Sx.open(`${ORIGIN}?wish=${wish}`); await s.waitForSelector(M + ' [data-on-click*="openOffer"]', { timeout: 20000 });
      const card = await modalText(s);
      check(`${tag}: чистый браузер по ссылке видит именно эту карточку, без почты покупателя`, card.includes(title) && !card.includes(buyerMail) && !/<!doctype|<html/i.test(card), card.slice(0, 200));
      await s.waitForTimeout(2000);
      check(`${tag}: фото в карточке у гостя загрузилось`, await s.evaluate(() => [...document.querySelectorAll('.overlay.show .modal .request-photo-gallery img')].some(i => !i.hidden && i.naturalWidth > 0)));
      await shot(s, pre + '-2-guest-card');
      await s.locator(M + ' [data-on-click*="openOffer"]').first().click(); await s.waitForSelector(M + ' input[name=email]');
      const at2 = await signup(s, sellerMail), mail2 = await mailFor(sellerMail, at2);
      check(`${tag}: продавцу пришло письмо подтверждения`, !!mail2?.link, mail2);
      const s2 = await Sx.open(mail2.link); await s2.waitForSelector(M + ' form [name=price]', { timeout: 25000 }).catch(() => {}); await s2.waitForTimeout(800);
      const back = await modalText(s2);
      check(`${tag}: после подтверждения почты продавец в той же карточке, открыта форма ответа`, /Предложить вариант/.test(back) && back.includes(title), back.slice(0, 240));
      check(`${tag}: автоматически предложение не отправлено`, sql(`select count(*) from public.offers where request_id = '${wish}'`) === '0');
      await shot(s2, pre + '-3-offer-form');
      await s2.fill(M + ' form [name=price]', '42000'); await s2.fill(M + ' form [name=description]', 'Есть такой диван в наличии, привезу завтра.');
      const send = s2.locator(M + ' form [type=submit]').first(); await send.scrollIntoViewIfNeeded(); await send.click(); await s2.waitForTimeout(4000);
      const offer = sql(`select id from public.offers where request_id = '${wish}'`);
      check(`${tag}: продавец вручную отправил предложение`, /^[0-9a-f-]{36}$/.test(offer), { toast: await s2.evaluate(() => document.getElementById('toast')?.innerText), text: (await modalText(s2)).slice(0, 240) });

      console.log('3. Покупатель видит предложение и открывает чат');
      await b2.reload({ waitUntil: 'load' }); await b2.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 0, null, { timeout: 25000 }).catch(() => {}); await b2.waitForTimeout(1500);
      await b2.evaluate(id => showRequest(id), wish); await b2.waitForTimeout(2000);
      check(`${tag}: покупатель видит предложение в карточке`, /42[\s ]000/.test(await modalText(b2)), (await modalText(b2)).slice(0, 300));
      check(`${tag}: покупателю записано уведомление о предложении`, Number(sql(`select count(*) from public.notifications n join public.requests r on r.buyer_id = n.recipient_id where r.id = '${wish}'`)) >= 1);
      await b2.evaluate(id => { closeModal(); openChat(id); }, offer); await b2.waitForSelector(M + ' form[data-on-submit*="sendMessage"] textarea', { timeout: 15000 });
      await b2.fill(M + ' form[data-on-submit*="sendMessage"] textarea', 'Здравствуйте! Когда можно посмотреть?'); await b2.click(M + ' button[aria-label="Отправить сообщение"]'); await b2.waitForTimeout(2500);
      await s2.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openChat(id); }, offer); await s2.waitForSelector(M + ' form[data-on-submit*="sendMessage"] textarea', { timeout: 15000 }); await s2.waitForTimeout(1500);
      check(`${tag}: покупатель открыл чат и написал; продавец видит сообщение`, /Когда можно посмотреть/.test(await modalText(s2)), (await modalText(s2)).slice(0, 300));
      await s2.fill(M + ' form[data-on-submit*="sendMessage"] textarea', 'Добрый день, сегодня в 19:00.'); await s2.click(M + ' button[aria-label="Отправить сообщение"]'); await s2.waitForTimeout(2500);
      check(`${tag}: в чате два сообщения — по одному от каждого`, sql(`select count(distinct sender_id)||'/'||count(*) from public.messages where offer_id = '${offer}'`) === '2/2');
      await shot(s2, pre + '-4-chat');
      const Z = await context(browser, desktop), z = await Z.open(); await z.evaluate(() => openAuth()); await z.waitForSelector(M + ' input[name=email]');
      await z.fill(M + ' input[name=email]', sellerMail); await z.fill(M + ' input[name=password]', 'Local-stand-pass-1'); await z.click(M + ' button[type=submit][value=login]');
      await z.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 15000 }).catch(() => {});
      check(`${tag}: повторный вход по почте и паролю работает`, await z.evaluate(() => !!user));
      check(`${tag}: посторонний третий аккаунт не видит чужую переписку (проверка через API от его имени невозможна — у третьего нет аккаунта; гость получает пусто)`, await fetch(`${API}/rest/v1/messages?select=id`, { headers: { apikey: ANON } }).then(async r => r.status >= 400 || (await r.json()).length === 0));
      const all = [B, Sx, Z];
      check(`${tag}: ни одного обращения к рабочему проекту`, all.every(x => x.leaks.length === 0), all.flatMap(x => x.leaks));
      check(`${tag}: ошибок страницы нет`, all.every(x => x.pageErrors.length === 0), all.flatMap(x => x.pageErrors));
      console.log('   адреса, к которым обращалась страница: ' + [...new Set(all.flatMap(x => [...x.hosts]))].join(', '));
      for (const x of all) await x.ctx.close();
    }
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n').slice(0, 2).join(' ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
})();
