// Аудит 164.3.118, пп. 848, 849, 852, 853, 854: шторка под окном и фон просмотра фото тёмные в обеих темах, полоса прокрутки
// под шторкой того же цвета, недоступная светлая кнопка бледная, ссылка в пометке своего сообщения читается;
// знак на странице 404 виден в тёмной теме, в «Категориях» между кнопками и разделами есть отступ.
// Светлая и тёмная тема, 390 и 1280 (полоса прокрутки — ещё 1366). Только локальный стенд.
//   STAND_DB=<стенд> STAND_PORT=8990 [SHOT=папка] [TAG=до] node supabase/tests/shade_v164_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs'), { q, admin } = S;
const PORT = Number(process.env.STAND_PORT || 8990), ORIGIN = `http://localhost:${PORT}/`, SHOT = process.env.SHOT || '', TAG = process.env.TAG || 'после';
let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' — ' + JSON.stringify(extra))); if (!ok) failed++; };
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const lum = ([r, g, b]) => { const f = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const over = (top, under) => under.map((c, i) => top[i] * top[3] + c * (1 - top[3]));
(async () => {
  const server = await S.serve(PORT), n = Date.now() % 1e6;
  const buyer = S.addUser('shb' + n), seller = S.addUser('shs' + n);
  const as = (who, sql) => { calm(); return S.runAs(who, sql).trim(); };
  const wish = as(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Велосипед ${n}','Городской, рама 19','Спорт','Екатеринбург',20000) returning id`);
  const lot = as(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Ноутбук ${n}','Для учёбы','Электроника','Екатеринбург',50000) returning id`);
  as(buyer, `select public.hochu_auction_start_v244(${q(lot)}::uuid, 24, 500)`);
  const offer = as(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(wish)},${q(seller.id)},18000,'Есть в наличии, привезу') returning id`);
  const said = as(seller, `insert into public.messages (offer_id,sender_id,body) values (${q(offer)},${q(seller.id)},'Переведи предоплату на карту 2202 2006 1234 5678, потом отправлю') returning id`);
  // Полоса прокрутки занимает место, как на Windows: без этого ключа в тестовом браузере её нет.
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const lens = await (await browser.newContext()).newPage();
  const pixel = async (png, points) => lens.evaluate(async ([src, pts]) => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return pts.map(([a, b]) => [...x.getImageData(a, b, 1, 1).data].slice(0, 3)); }, [png.toString('base64'), points]);
  // Цвет любого элемента числом: [r, g, b, прозрачность].
  const css = (p, sel, prop = 'backgroundColor', pseudo = null) => p.evaluate(([s, k, ps]) => { const el = typeof s === 'string' ? document.querySelector(s) : null; if (!el) return null; const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), v = getComputedStyle(el, ps)[k]; c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const m = v.match(/[\d.]+/g).map(Number), d = [...c.getImageData(0, 0, 1, 1).data]; return /^rgba?\(/.test(v) ? [m[0], m[1], m[2], m[3] ?? 1] : [d[0], d[1], d[2], d[3] / 255]; }, [sel, prop, pseudo]);
  try {
    for (const theme of ['light', 'dark']) for (const width of [390, 1280, 1366]) {
      const phone = width < 700, at = `${width} ${theme === 'dark' ? 'тёмная' : 'светлая'}: `;
      const open = async who => {
        const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !phone, context: { viewport: { width, height: phone ? 844 : 800 }, colorScheme: theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) } });
        const p = await st.open(); await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll()); await S.settle(p, 1500, 300); return { st, p };
      };
      const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: `${SHOT}/${name}-${width}-${theme}-${TAG}.png` }); };
      let { st, p } = await open(buyer);
      const page = await css(p, 'body'), plain = JSON.stringify(await css(p, 'html'));

      /* 852, 849: окно желания — страница под шторкой темнее окна, справа нет полосы другого цвета. */
      await p.evaluate(id => showRequest(id), wish); await until(p, () => document.querySelector('#overlay.show .modal h2, #overlay.show .modalhead')); await S.settle(p, 1500, 400);
      const shade = await css(p, '#overlay'), win = await css(p, '#modal');
      check(at + '849: страница под шторкой темнее окна и не светлее самой страницы', lum(over(shade, page)) < lum(win) && lum(over(shade, page)) <= lum(page), { shade, win, page });
      await shot(p, 'window');
      if (!phone) {
        const png = await p.screenshot(), h = 400, gap = await p.evaluate(() => innerWidth - document.documentElement.clientWidth || innerWidth - document.getElementById('overlay').getBoundingClientRect().right);
        const [strip, near] = await pixel(png, [[width - 5, h], [width - 30, h]]);
        // У страницы по краям свой мягкий отсвет (body::before), поэтому допуск — 14 ступеней из 255: глазом границы нет.
        check(at + '852: полоса прокрутки под шторкой того же цвета', gap > 8 && strip.every((c, i) => Math.abs(c - near[i]) <= 14), { gap, strip, near });
      }
      await p.evaluate(() => closeModal()); await S.settle(p, 1000, 300);
      if (!phone) check(at + '852: окно закрыто — фон страницы прежний', JSON.stringify(await css(p, 'html')) === plain, await css(p, 'html'));
      if (width === 1366) { await st.ctx.close(); continue; }

      /* 853: своё желание во время торгов — «Редактировать» недоступна и выглядит так же, как другие недоступные кнопки. */
      await p.evaluate(id => showRequest(id), lot); await until(p, () => [...document.querySelectorAll('#modal .btn:disabled')].some(b => /Редактировать/.test(b.textContent))); await S.settle(p, 1500, 300);
      const btn = await p.evaluate(() => {
        const edit = [...document.querySelectorAll('#modal .btn:disabled')].find(b => /Редактировать/.test(b.textContent)); if (!edit) return null;
        const row = document.createElement('div'); row.innerHTML = '<button class="btn ghost" id="shOn">Дальше</button><button class="btn ghost" id="shOff" disabled>Назад</button><button class="btn" id="shBase" disabled>Назад</button>'; edit.closest('#modal').append(row);
        const look = b => { const c = getComputedStyle(b); return [c.color, c.backgroundColor, c.opacity].join(' '); }, box = document.createElement('div'); box.className = 'page active'; document.querySelector('.app').append(box); box.innerHTML = row.innerHTML.replace(/id="sh/g, 'id="pg');
        const out = { edit: look(edit), on: look(document.getElementById('shOn')), off: look(document.getElementById('shOff')), base: look(document.getElementById('shBase')), pageOn: look(document.getElementById('pgOn')), pageOff: look(document.getElementById('pgOff')) };
        edit.scrollIntoView({ block: 'center' }); row.remove(); box.remove(); return out;
      });
      check(at + '853: «Редактировать» во время торгов бледная, как любая недоступная; рабочая — прежняя', btn && btn.edit === btn.base && btn.off === btn.base && btn.on !== btn.base && btn.pageOff === btn.base && btn.pageOn === btn.on, btn);
      await S.settle(p, 800, 200); await shot(p, 'disabled');

      /* 849: просмотр фото — почти чёрный фон, значки и подписи светлые. */
      await p.evaluate(() => { const g = document.createElement('div'), c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); x.fillStyle = 'teal'; x.fillRect(0, 0, 900, 600); g.className = 'photo-grid'; g.innerHTML = '<img alt="Фото"><img alt="Фото 2">'; for (const i of g.children) i.src = c.toDataURL(); document.getElementById('modal').append(g); showPhotoGroupV56(g.firstElementChild); });
      await S.settle(p, 1000, 200);
      const V = '.photo-viewer-v56', back = await css(p, V), solid = over(back, page), words = [await css(p, V + ' .photo-toolbar-v56 span', 'color'), await css(p, V + ' button', 'color'), await css(p, V + ' button svg', 'stroke')], disc = over(await css(p, V + ' button'), solid);
      check(at + '849: просмотр фото на почти чёрном, подписи и значки светлые', lum(solid) < 0.03 && words.every(c => contrast(c, solid) >= 7 && contrast(c, disc) >= 4.5), { back, words, disc });
      await shot(p, 'photo');
      await p.evaluate(() => closePhotoViewerV56());

      /* 849: остальные шторки — тот же цвет. Вид берём у их же классов. */
      const list = { 'фильтры': 'mobile-filter-backdrop', 'голосовой ввод': 'wv-backdrop-v151', 'помощник формы': 'wf-shade-v157', '«Связаться»': 'contact-sheet-v122 > contact-backdrop-v122' };
      for (const [name, path] of Object.entries(list)) {
        await p.evaluate(x => { let to = document.body; for (const c of x.split(' > ')) { const d = document.createElement('div'); d.className = c; d.dataset.sh = ''; to.append(d); to = d; } to.id = 'shProbe'; }, path);
        const c = await css(p, '#shProbe'); check(at + '849: ' + name + ' — шторка не светлее страницы', c && c[3] > 0.3 && lum(over(c, page)) <= lum(page), c);
        await p.evaluate(() => document.querySelectorAll('[data-sh]').forEach(x => x.remove()));
      }
      const board = await p.evaluate(() => { const d = document.createElement('div'); d.id = 'galleryPhotoV41'; d.innerHTML = '<p>1 / 2</p>'; document.body.append(d); });
      const bg = await css(p, '#galleryPhotoV41'), ink = await css(p, '#galleryPhotoV41 p', 'color'); await p.evaluate(() => document.getElementById('galleryPhotoV41').remove());
      check(at + '849: фото в подборке — тёмный фон, светлая подпись', board === undefined && lum(over(bg, page)) < 0.03 && contrast(ink, over(bg, page)) >= 7, { bg, ink });
      await p.evaluate(() => { closeModal(); gimmiCore.ask({ title: 'Удалить желание?', text: 'Вернуть его будет нельзя.' }); }); await p.waitForSelector('dialog.g-ask[open]');
      const ask = await css(p, 'dialog.g-ask', 'backgroundColor', '::backdrop'), dlg = await css(p, 'dialog.g-ask');
      check(at + '849: подтверждение — фон темнее окна', ask && ask[3] > 0.3 && lum(over(ask, page)) <= lum(page) && lum(over(ask, page)) < lum(dlg), { ask, dlg });
      await S.settle(p, 800, 300); await shot(p, 'ask');
      await st.ctx.close();

      /* 848: своё помеченное сообщение — все слова и кнопки в плашке читаются. */
      ({ st, p } = await open(seller));
      await p.evaluate(id => openChat(id), offer);
      const flag = `[data-chat-message-v37="${said}"] .safety-flag-v151`;
      await until(p, s => document.querySelector(s + ' .mini-link, ' + s + ' button'), flag, 20000); await S.settle(p, 3000, 400);
      const seen = await p.evaluate(s => { const f = document.querySelector(s); if (!f) return []; const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), px = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, bg = px(getComputedStyle(f).backgroundColor); return [...f.querySelectorAll('b,p,span,button,.mini-link')].filter(x => x.innerText?.trim()).map(x => ({ text: x.innerText.trim().slice(0, 30), color: px(getComputedStyle(x).color), bg })); }, flag);
      check(at + '848: в пометке своего сообщения контраст каждой строки не ниже 4,5', seen.length > 1 && seen.every(x => contrast(x.color, x.bg) >= 4.5), seen.map(x => [x.text, +contrast(x.color, x.bg).toFixed(2)]));
      await p.evaluate(s => document.querySelector(s)?.scrollIntoView({ block: 'center' }), flag); await S.settle(p, 800, 200); await shot(p, 'flag');
      check(at + 'нет ошибок страницы', !st.pageErrors.length, st.pageErrors);
      await st.ctx.close();
    }
    /* 854: страницы вне приложения. */
    for (const theme of ['light', 'dark']) for (const width of [390, 1440]) {
      const at = `${width} ${theme === 'dark' ? 'тёмная' : 'светлая'}: `, ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: theme }), p = await ctx.newPage();
      await p.goto(ORIGIN + '404.html'); await p.waitForSelector('svg .b');
      const mark = await css(p, 'svg .b', 'fill'), back = await css(p, 'body');
      check(at + '854: на странице 404 левая половина знака видна', contrast(mark, back) >= 4.5, [mark, back]);
      if (SHOT) await p.screenshot({ path: `${SHOT}/lost-${width}-${theme}-${TAG}.png` });
      await p.goto(ORIGIN + 'category/'); await p.waitForSelector('.actions + .cats');
      const gap = await p.evaluate(() => document.querySelector('.actions + .cats').getBoundingClientRect().top - document.querySelector('.actions').getBoundingClientRect().bottom);
      check(at + '854: в «Категориях» между кнопками и разделами 16–24 точки', gap >= 16 && gap <= 24, gap);
      if (SHOT) await p.screenshot({ path: `${SHOT}/category-${width}-${theme}-${TAG}.png` });
      await ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
