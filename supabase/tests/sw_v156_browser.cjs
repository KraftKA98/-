// ГИММИ 156 (AUD-015): служебный скрипт.
// Установка кладёт в кэш оболочку и все собранные файлы из version.json; повторное открытие берёт их из кэша;
// раздел по требованию (file.js?v=<сборка>) кэшируется; без сети открывается главная с сохранённой лентой и пометкой.
// Нужна собранная страница (node build.mjs). Запуск: STAND_DB=gimi_ci STAND_PORT=8791 node supabase/tests/sw_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./stand.cjs');

(async () => {
  const port = Number(process.env.STAND_PORT || 9158), origin = 'http://localhost:' + port + '/';
  const manifest = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'version.json'), 'utf8'));
  const server = await S.serve(port);
  const stamp = Date.now().toString(36);
  const buyer = S.addUser('sw' + stamp);
  S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Лента без сети ${stamp}', 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 9000) returning id`);
  // Геометрический посев принадлежит другому пользователю: реальные публикации buyer проверяют RLS и антиспам.
  const scrollBuyer = S.addUser('swscroll' + stamp);
  S.admin(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget) select ${S.q(scrollBuyer.id)}, 'Карточка каталога ${stamp} ' || i, 'Проверка прокрутки', 'Электроника', 'Екатеринбург', 10000 from generate_series(1,12) i`);
  const browser = await chromium.launch();
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log('ok  ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e.message || e).split('\n')[0].slice(0, 300)); } };
  try {
    const st = await S.openBrowser(browser, { origin, context: { serviceWorkers: 'allow' } });
    // Без сети: запросы к API стенда (они перехватываются в браузере) тоже обрываются.
    let off = false;
    await st.ctx.route(/supabase\.co/, route => (off ? route.abort('internetdisconnected') : route.fallback()));
    const offline = async value => { off = value; await st.ctx.setOffline(value); };
    const page = await st.ctx.newPage();
    page.on('pageerror', e => st.pageErrors.push(e.message));
    await page.goto(origin);
    await page.waitForSelector('#homeRequests .wish-card', { timeout: 30000 });
    const cachedNames = () => page.evaluate(async () => { const out = []; for (const key of await caches.keys()) { const c = await caches.open(key); for (const r of await c.keys()) out.push(new URL(r.url).pathname.split('/').pop() + new URL(r.url).search); } return out; });
    let names = [];
    for (let i = 0; i < 60; i++) { names = await cachedNames().catch(() => []); if (names.includes('') && manifest.assets.every(a => names.includes(a))) break; await S.settle(page, 500); }

    await check('установка: в кэше оболочка и все собранные файлы из version.json', async () => {
      assert(names.includes(''), 'нет оболочки: ' + names.join(', '));
      for (const a of manifest.assets) assert(names.includes(a), 'нет ' + a);
      assert(names.includes('offline.html'));
      assert(names.some(n => /^supabase-js-\d+\.\d+\.\d+\.js$/.test(n)), 'нет клиента Supabase');
    });

    const fromWorker = [], fromNet = [];
    page.on('response', r => { const u = new URL(r.url()); if (u.origin + '/' === origin && /bundle-\d+-[0-9a-f]{10}\.(js|css)$/.test(u.pathname)) (r.fromServiceWorker() ? fromWorker : fromNet).push(u.pathname); });
    await page.reload();
    await page.waitForSelector('#homeRequests .wish-card', { timeout: 30000 });
    await check('повторное открытие: страница под управлением служебного скрипта, собранные файлы из кэша', async () => {
      assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
      assert(fromWorker.length >= manifest.assets.length - 1, 'из кэша: ' + fromWorker.length + ', из сети: ' + fromNet.join(', '));
      assert.deepEqual(fromNet, []);
    });

    await check('раздел по требованию кэшируется по имени с отпечатком', async () => {
      await page.evaluate(() => gimmiCore.lazy('alice-v146.js', () => window.openAliceV146));
      // 164.3.35 (п. 104): раздел грузится по имени с отпечатком из <meta name="gimmi-lazy">.
      const name = await page.evaluate(() => (document.querySelector('meta[name=gimmi-lazy]').content.match(/alice-v146\.js=([0-9a-f]{10})/) || [])[1]).then(h => h && 'alice-v146-' + h + '.js');
      assert.match(name || '', /^alice-v146-[0-9a-f]{10}\.js$/);
      for (let i = 0; i < 20 && !(await cachedNames()).includes(name); i++) await S.settle(page, 1500, 100);
      assert((await cachedNames()).includes(name));
    });

    await check('без сети: главная открывается, лента из сохранённой копии с пометкой «нет сети»', async () => {
      await page.evaluate(() => sessionStorage.removeItem('gimmi_boot_v156'));   // стартовая копия живёт 2 минуты
      await offline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#offlineFeedV156', { timeout: 30000 });
      assert.match(await page.locator('#offlineFeedV156').textContent(), /Нет сети/);
      await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).waitFor({ timeout: 15000 });
      assert(await page.locator('#home.active h1').isVisible(), 'без сети не виден H1 главной');
      assert.equal(await page.locator('h1:visible').count(), 1, 'видимых заголовков h1: ' + await page.locator('h1:visible').count());
    });

    await check('сеть вернулась: пометка убирается, лента обновляется', async () => {
      await offline(false);
      await page.evaluate(() => dispatchEvent(new Event('online')));
      await page.waitForSelector('#offlineFeedV156', { state: 'detached', timeout: 30000 });
      assert.equal(await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).count(), 1);
    });

    // FIX-009: «Мои дела» без сети не висят на «Загружаем…», а связь вернулась — список приходит сам.
    await check('«Мои дела» без сети: понятное сообщение и «Повторить», со связью список приходит сам', async () => {
      const mine = await S.openBrowser(browser, { origin, startAs: buyer, context: { serviceWorkers: 'allow' } });
      let down = false;
      await mine.ctx.route(/supabase\.co/, route => (down ? route.abort('internetdisconnected') : route.fallback()));
      const p = await mine.ctx.newPage();
      await p.goto(origin);
      await p.waitForFunction(() => navigator.serviceWorker.controller && typeof user !== 'undefined' && user && refreshV164.own(), null, { timeout: 40000 });
      await S.settle(p, 8000, 800);
      down = true; await mine.ctx.setOffline(true);
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.waitForSelector('#offlineFeedV156', { timeout: 30000 });
      await p.locator('.bottom .nav[data-page=activity]').click();
      const say = p.locator('#activity', { hasText: 'Нет сети. Твои дела появятся, когда связь вернётся' });
      await say.waitFor({ timeout: 20000 });
      assert(await p.locator('#activity button[data-action="activity-again"]').isVisible());
      down = false; await mine.ctx.setOffline(false);
      await p.locator('#activity', { hasText: 'Лента без сети ' + stamp }).waitFor({ timeout: 30000 });
      await mine.ctx.close();
    });

    await check('каталог без сети: сразу предупреждение о сохранённых желаниях, при переходе оно следует за лентой', async () => {
      await page.goto(origin + '?go=catalog', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#catalogRequests .wish-card', { timeout: 30000 });
      await offline(true);
      const note = page.locator('#catalog #offlineFeedV156');
      await note.waitFor({ timeout: 15000 });
      assert.match(await note.innerText(), /Нет сети.*Показаны сохранённые желания.*могут быть неактуальны/);
      assert.equal(await page.locator('#offlineFeedV156').count(), 1);
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert(await note.isVisible(), 'пометка каталога скрыта при ' + width);
      }
      await check('959: строка поиска полностью доступна при прокрутке без сети', async () => {
        for (const width of [320,390]) {
          await page.setViewportSize({ width, height: 844 });
          await page.evaluate(() => scrollTo(0,600));
          await page.waitForFunction(() => scrollY >= 500);
          const hit = await page.locator('#search').evaluate(el => {
            const r = el.getBoundingClientRect(), connection = document.querySelector('#connectionV57').getBoundingClientRect();
            const hits = [r.top+2,r.top+r.height/2,r.bottom-2].map(y => el.contains(document.elementFromPoint(r.left+r.width/2,y)));
            return {hits,top:r.top,bottom:connection.bottom,overflow:document.documentElement.scrollWidth > innerWidth+1};
          });
          assert(hit.hits.every(Boolean) && hit.top >= hit.bottom-1 && !hit.overflow, JSON.stringify(hit));
        }
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#catalogRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await note.waitFor({ timeout: 30000 });
      await page.locator('#catalogRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).waitFor();
      await page.evaluate(() => navigate('home'));
      await page.locator('#home #offlineFeedV156').waitFor();
      await page.evaluate(() => navigate('catalog'));
      await note.waitFor();
      S.runAs(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${S.q(buyer.id)}, 'Лента снова на связи ${stamp}', 'Новое', 'Телефоны и аксессуары', 'Екатеринбург', 10000) returning id`);
      assert.equal(await page.locator('#catalogRequests .wish-card', { hasText: 'Лента снова на связи ' + stamp }).count(), 0);
      await offline(false);
      await note.waitFor({ state: 'detached', timeout: 30000 });
      await page.locator('#catalogRequests .wish-card', { hasText: 'Лента снова на связи ' + stamp }).waitFor({ timeout: 30000 });
      assert.equal(await page.locator('#offlineFeedV156').count(), 0);
      await page.evaluate(() => navigate('home'));
    });
    await check('каталог без сети при пустой сохранённой копии: явно нет данных, после восстановления — снова реальные карточки', async () => {
      await page.evaluate(() => { localStorage.removeItem('gimmi_feed_v156'); sessionStorage.removeItem('gimmi_boot_v156'); });
      await offline(true);
      await page.goto(origin + '?go=catalog', { waitUntil: 'domcontentloaded' });
      const failure = page.locator('#catalogRequests [data-load-failure-v601]');
      await failure.filter({ hasText: 'нет сохранённых желаний' }).waitFor({ timeout: 30000 });
      assert.match(await failure.innerText(), /Нет подключения к интернету.*нет сохранённых желаний/);
      assert.equal(await page.locator('#offlineFeedV156').count(), 0);
      assert.equal(await page.locator('#catalogRequests .wish-card').count(), 0);
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert(await failure.isVisible(), 'нет сообщения об отсутствии копии при ' + width);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await offline(false);
      await page.locator('#catalogRequests .wish-card', { hasText: 'Лента снова на связи ' + stamp }).waitFor({ timeout: 30000 });
      assert.equal(await failure.count(), 0);
      await page.evaluate(() => navigate('home'));
    });

    // Новый аудит, п. 404: без сети — одна тонкая полоса. На экране она под шапкой, в окне — в его заголовке, под
    // «Назад» и «×»; про введённый текст говорит только в окне с начатой формой; связь вернулась — «Снова на связи»
    // на две секунды, данные обновляются сами.
    const strips = () => page.evaluate(() => {
      const seen = [...document.querySelectorAll('#connectionV33,#connectionV57,body>[role=status],.app>[role=status],.modalhead>[role=status]')].filter(e => e.getClientRects().length);
      const own = q => { const e = document.querySelector(q); if (!e?.getClientRects().length) return null; const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === e || e.contains(t); };
      const s = seen[0], r = s?.getBoundingClientRect(), head = document.querySelector('.app > header').getBoundingClientRect(), title = document.querySelector('#modal .modalhead h2')?.getBoundingClientRect();
      return { n: seen.length, id: s?.id, role: s?.getAttribute('role'), where: s?.parentElement.className, h: r && Math.round(r.height), top: r && Math.round(r.top), headBottom: Math.round(head.bottom), titleBottom: title && Math.round(title.bottom), text: s?.innerText.replace(/\s+/g, ' ').trim(), retry: !!s?.querySelector('button'), back: own('#modal .back-arrow-v50'), close: own('#modal .close'), open: document.getElementById('overlay').classList.contains('show') };
    });
    await check('без сети: одна полоса 44 px под шапкой — «Нет интернета», «Повторить»', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => { scrollTo(0, 0); });
      await offline(true);
      await page.waitForSelector('#connectionV57:not([hidden])', { timeout: 10000 });
      const a = await strips();
      assert.equal(a.n, 1, JSON.stringify(a));
      assert.deepEqual([a.id, a.role, a.h, a.text, a.retry], ['connectionV57', 'status', 44, 'Нет интернета Повторить', true], JSON.stringify(a));
      assert(a.top >= a.headBottom - 1, 'полоса лежит на шапке: ' + JSON.stringify(a));
    });
    await check('без сети в окне: полоса в заголовке окна, «Назад» и «×» нажимаются', async () => {
      await page.evaluate(t => showRequest(requests.find(r => r.title === t).id), 'Лента без сети ' + stamp);
      await page.waitForSelector('#modal .modalhead > #connectionV57', { timeout: 10000 });
      const a = await strips();
      assert.equal(a.n, 1, JSON.stringify(a));
      assert.deepEqual([a.where, a.h, a.back, a.close, a.text], ['modalhead', 44, true, true, 'Нет интернета Повторить'], JSON.stringify(a));
      assert(a.top >= a.titleBottom - 1, 'полоса закрывает заголовок окна: ' + JSON.stringify(a));
      await page.locator('#modal .modalhead .close').click();
      await page.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 5000 });
      const b = await strips();
      assert.deepEqual([b.n, b.where, b.open], [1, 'app', false], JSON.stringify(b));
    });
    await check('про введённый текст полоса говорит только в окне с начатой формой', async () => {
      // Окно с формой открываем общей функцией modal(): разделы по требованию (вход, новое желание) без сети не грузятся.
      await page.evaluate(() => modal({ title: 'Заметка', body: '<form><label class="fieldlabel" for="note404">Текст</label><textarea class="field" id="note404" name="note"></textarea></form>' }));
      await page.waitForSelector('#modal .modalhead > #connectionV57', { timeout: 10000 });
      assert.equal((await strips()).text, 'Нет интернета Повторить');
      await page.locator('#note404').fill('Самокат для города');
      await page.waitForFunction(() => /текст останется/.test(document.getElementById('connectionV57').textContent), null, { timeout: 5000 });
      const a = await strips();
      assert.deepEqual([a.n, a.back, a.close, a.text], [1, true, true, 'Нет интернета. Не закрывай окно — текст останется Повторить'], JSON.stringify(a));
    });
    await check('связь вернулась: «Снова на связи» на две секунды, данные обновляются сами, текст в форме цел', async () => {
      await page.evaluate(() => { window.__done404 = 0; gimmiCore.hooks.on('refresh:done', () => window.__done404++); });
      await offline(false);
      await page.waitForFunction(() => /Снова на связи/.test(document.getElementById('connectionV57').textContent) && !document.getElementById('connectionV57').hidden, null, { timeout: 5000 });
      const a = await strips();
      assert.deepEqual([a.n, a.text, a.retry], [1, 'Снова на связи', false], JSON.stringify(a));
      const t0 = Date.now();
      await page.waitForFunction(() => document.getElementById('connectionV57')?.hidden !== false, null, { timeout: 6000 });
      assert(Date.now() - t0 < 4000, 'полоса висит дольше двух секунд: ' + (Date.now() - t0));
      await page.waitForFunction(() => window.__done404 > 0, null, { timeout: 20000 });
      assert.equal(await page.locator('#note404').inputValue(), 'Самокат для города');
      assert.equal((await strips()).n, 0);
      await page.evaluate(() => closeModal());
    });

    await check('другие страницы без сети — offline.html', async () => {
      await offline(true);
      const other = await st.ctx.newPage();
      await other.goto(origin + 'privacy.html').catch(() => {});
      assert.match(await other.content(), /offline|сети|интернет/i);
      await other.close();
      await offline(false);
    });

    await check('копия ленты другого аккаунта без сети не показывается', async () => {
      // п. 404: когда связь вернулась, лента обновляется сама — дожидаемся, чтобы обновление не переписало копию после нас.
      await page.evaluate(() => refreshAll()).catch(() => {});
      await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('gimmi_feed_v156')); s.uid = '00000000-0000-4000-8000-000000000001'; localStorage.setItem('gimmi_feed_v156', JSON.stringify(s)); sessionStorage.clear(); });
      await offline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await S.settle(page, 6000, 500);
      assert.equal(await page.locator('#offlineFeedV156').count(), 0);
      assert.equal(await page.locator('#homeRequests .wish-card', { hasText: 'Лента без сети ' + stamp }).count(), 0);
      await offline(false);
    });
    await st.ctx.close();
    server.close();

    /* Новый аудит, п. 720: выпуск при плохой связи. «Следующая версия» — та же сборка с другим номером и другим именем одного
       файла; папку сайта подменяем ссылкой. Не докачался один файл — без сети открывается прежняя версия; докачался — в кэше
       только новая и полная. */
    const box = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gimmi-sw-')), live = path.join(box, 'live'), next = path.join(box, 'next');
    const put = to => { fs.rmSync(live, { force: true }); fs.symlinkSync(to, live); };
    const build = '00000000000000aa', big = manifest.assets.find(a => /^bundle-3-.*\.js$/.test(a)), renamed = 'bundle-3-00000000aa.js';
    fs.mkdirSync(next);
    for (const f of fs.readdirSync(S.ROOT)) if (!['.git', 'node_modules', 'supabase', 'index.html', 'sw.js', 'version.json', big].includes(f)) fs.symlinkSync(path.join(S.ROOT, f), path.join(next, f));
    const text = f => fs.readFileSync(path.join(S.ROOT, f), 'utf8').replaceAll(manifest.build, build).replaceAll(big, renamed);
    for (const f of ['index.html', 'sw.js', 'version.json']) fs.writeFileSync(path.join(next, f), text(f));
    put(S.ROOT);
    const server2 = await S.serve(port, '/', { root: live });
    try {
      for (const broken of [true, false]) {
        const s2 = await S.openBrowser(browser, { origin, context: { serviceWorkers: 'allow' } });
        let cut = false; await s2.ctx.route(/supabase\.co/, route => (cut ? route.abort('internetdisconnected') : route.fallback()));
        const net = async on => { cut = !on; await s2.ctx.setOffline(!on); };
        const p = await s2.ctx.newPage();
        const kept = () => p.evaluate(async () => { const out = {}; for (const k of (await caches.keys()).filter(k => k.startsWith('gimi-pwa-'))) out[k.slice(9)] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname.slice(1)); return out; }).catch(() => ({}));
        const wait = async ok => { let c; for (let i = 0; i < 80; i++) { c = await kept(); if (ok(c)) return c; await S.settle(p, 400, 100); } return c; };
        const shown = () => p.evaluate(() => document.querySelector('meta[name=gimmi-build]')?.content || document.title);
        const whole = (c, id, list) => !!c[id]?.includes('') && list.every(a => c[id].includes(a)), newer = manifest.assets.map(a => (a === big ? renamed : a));
        fs.rmSync(path.join(next, renamed), { force: true });
        put(S.ROOT);
        await p.goto(origin);
        await wait(c => whole(c, manifest.build, manifest.assets));
        put(next); if (!broken) fs.writeFileSync(path.join(next, renamed), fs.readFileSync(path.join(S.ROOT, big)));
        await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
        const active = () => p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !r.installing && !r.waiting)).catch(() => false);
        await wait(c => !!c[build]); for (let i = 0; i < 60 && !await active(); i++) await S.settle(p, 400, 100);
        if (broken) await check('выпуск, один файл не докачался: прежняя полная копия на месте, без сети открывается она', async () => {
          const c = await kept();
          assert(whole(c, manifest.build, manifest.assets), 'прежняя копия стёрта: ' + JSON.stringify(Object.keys(c)));
          assert(!c[build].includes(''), 'неполная оболочка сохранена');
          await net(false); await p.goto(origin, { waitUntil: 'domcontentloaded' });
          assert.equal(await shown(), manifest.build);
          assert(await p.waitForFunction(() => typeof gimmiCore === 'object' && typeof showRequest === 'function', null, { timeout: 15000 }).then(() => true, () => false), 'страница без сети не работает');
          await net(true);
          fs.writeFileSync(path.join(next, renamed), fs.readFileSync(path.join(S.ROOT, big)));
          await p.goto(origin);
          const after = await wait(x => whole(x, build, newer) && !x[manifest.build]);
          assert.deepEqual(Object.keys(after), [build], 'после докачки: ' + JSON.stringify(Object.keys(after)));
          assert(whole(after, build, newer), 'новая копия неполная');
        });
        else await check('обычный выпуск: в кэше только новая версия, полная, и без сети открывается она', async () => {
          const c = await wait(x => whole(x, build, newer) && !x[manifest.build]);
          assert.deepEqual(Object.keys(c), [build]);
          assert(whole(c, build, newer), 'новая копия неполная');
          await net(false); await p.goto(origin, { waitUntil: 'domcontentloaded' });
          assert.equal(await shown(), build);
        });
        await s2.ctx.close();
      }
    } finally { server2.close(); fs.rmSync(box, { recursive: true, force: true }); }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed ? `\nИтого: ${failed} не пройдено` : '\nИтого: всё пройдено');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
