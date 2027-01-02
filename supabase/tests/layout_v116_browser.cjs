// Обход вёрстки на изолированном стенде: главная, каталог и фильтры, карточка, вход, черновик, предложение, чат, «Идём вместе».
// Размеры: телефон 320×568, телефон 390×844 (эмуляция iPhone 13), компьютер 1366×850.
// Запуск: node supabase/tests/layout_v116_browser.cjs [папка для скриншотов]
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8151), ORIGIN = `http://localhost:${PORT}/gimi/`, SHOTS = process.env.SHOTS || process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900))); };
const M = '.overlay.show .modal';
const SIZES = [
  { tag: 'телефон 320', pre: 's', context: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } } },
  { tag: 'телефон 390', pre: 'm', context: {} },
  { tag: 'компьютер 1366', pre: 'd', desktop: true, context: { viewport: { width: 1366, height: 850 } } }
];
/* Измерения прямо на странице. */
const measure = page => page.evaluate(() => {
  const W = window.innerWidth, H = window.innerHeight, out = { hscroll: document.documentElement.scrollWidth - W, wide: [], clipped: [], covered: [], loading: 0 };
  const visible = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
  const scrollsX = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll' || o === 'hidden') && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const name = el => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + String(el.className?.baseVal ?? el.className).split(/\s+/).slice(0, 2).join('.') + ' “' + (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30) + '”');
  const scope = document.querySelector('.overlay.show .modal') || document.querySelector('.page.active') || document.body;
  for (const el of scope.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > W + 1.5 || r.left < -1.5) && !scrollsX(el) && getComputedStyle(el).position !== 'fixed' && !el.closest('.stage-inner-v64') /* декоративные наклонные карточки героя */ && out.wide.length < 6) out.wide.push(name(el) + ' ' + Math.round(r.left) + '…' + Math.round(r.right));
    if (el.matches('button,.btn,.chip,h1,h2,h3,label,a,summary,strong') && el.children.length < 3 && !el.matches('.want-v64')) {
      const cs = getComputedStyle(el), cutX = el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && cs.whiteSpace !== 'normal' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll';
      const cutY = el.matches('button,.btn,.chip') && el.scrollHeight > el.clientHeight + 3 && cs.overflowY !== 'visible' && !cs.webkitLineClamp?.match(/\d/);
      if ((cutX || cutY) && (el.innerText || '').trim() && out.clipped.length < 6) out.clipped.push(name(el) + (cutX ? ' по ширине ' + el.scrollWidth + '>' + el.clientWidth : ' по высоте ' + el.scrollHeight + '>' + el.clientHeight));
    }
  }
  /* Кнопки и поля, которые после прокрутки к ним всё равно закрыты другим слоем (нижняя навигация, плашки). */
  /* Главные кнопки: после прокрутки к ним не должны оставаться под нижней навигацией или другим слоем. */
  for (const el of scope.querySelectorAll('[data-main-action-v51]:not([disabled]),button[type=submit]:not([disabled]),.btn.block:not([disabled]),.chat-composer button,.chat-composer textarea')) {
    if (!visible(el) || el.closest('[hidden],[inert],details:not([open])')) continue;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect(); if (r.bottom < 1 || r.top > H - 1) { if (out.covered.length < 6) out.covered.push(name(el) + ' не докручивается'); continue; }
    const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + r.width / 2, r.bottom - 4], [r.left + r.width / 2, r.top + 4]].map(([x, y]) => document.elementFromPoint(Math.min(W - 2, Math.max(1, x)), Math.min(H - 2, Math.max(1, y))));
    const bad = pts.find(top => top && top !== el && !el.contains(top) && !top.contains(el));
    if (bad && out.covered.length < 6) out.covered.push(name(el) + ' ← ' + name(bad));
  }
  out.loading = [...document.querySelectorAll('.request-cover')].filter(c => visible(c) && c.querySelector('img[hidden]') && c.querySelector('img:not([hidden])')).length;
  out.loadingOnly = [...document.querySelectorAll('.request-cover')].filter(c => visible(c) && c.querySelector('img[hidden]') && !c.querySelector('img:not([hidden])')).length;
  scope.scrollTop = 0; window.scrollTo(0, 0);
  return out;
});
(async () => {
  admin(`truncate public.requests cascade`);
  const n = Date.now() % 100000, buyer = S.addUser('lbuyer' + n), seller = S.addUser('lseller' + n);
  const mk = (title, extra = '', owner = buyer) => { const id = S.runAs(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner.id)},${q(title)},'Нужен в хорошем состоянии, желательно с доставкой до подъезда и гарантией от продавца.','Электроника','Екатеринбург',45000) returning id`).trim(); if (extra === 'photos') { const paths = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'].map(u => `${buyer.id}/${id}/${u}.png`); for (const name of paths) admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-request-images', ${q(name)}, ${q(buyer.id)}) on conflict do nothing`); paths.forEach(x => S.markPhoto('hochu-request-images', x)); admin(`update public.requests set image_paths = array[${paths.map(q).join(',')}] where id = ${q(id)}`); } return id; };
  const wish = mk('Игровой ноутбук с видеокартой не хуже RTX 4060 и экраном 16 дюймов, можно б/у в отличном состоянии', 'photos');
  const other = S.addUser('lbuyer2' + n); mk('Диван', '', other); mk('Сверхдлинноесловобезпробеловдляпроверкипереносавкарточкежеланиянаузкомэкране', '', other);
  const offer = S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(wish)},${q(seller.id)},42000,'Есть такой ноутбук, привезу завтра, гарантия полгода') returning id`).trim();
  S.runAs(seller, `insert into public.messages (offer_id,sender_id,body) values (${q(offer)},${q(seller.id)},'Здравствуйте! Могу показать сегодня вечером, очень длинное сообщение чтобы проверить перенос строк в переписке на узком экране телефона.') returning id`);
  const meet = S.runAs(buyer, `select public.gimi_meet_v101('create', ${q(JSON.stringify({ title: 'Книжный клуб: обсуждаем роман и пьём чай в антикафе', format: 'book', city: 'Екатеринбург', needed: 4, budget: 600 }))}::jsonb)`);
  const server = await S.serve(PORT, '/gimi/'), browser = await chromium.launch(), allErrors = [];
  try {
    for (const size of SIZES.filter(x => !process.env.MODE || process.env.MODE.split(',').includes(x.pre))) {
      console.log(`\n=== ${size.tag} ===`);
      const screen = async (page, name, { wide = true, covered = true } = {}) => {
        await S.settle(page, 700); const m = await measure(page);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${size.pre}-${name}.png`) });
        check(`${size.tag} · ${name}: нет горизонтальной прокрутки и вылезающих блоков`, m.hscroll <= 1 && (!wide || m.wide.length === 0), { hscroll: m.hscroll, wide: m.wide });
        check(`${size.tag} · ${name}: текст кнопок и заголовков не обрезан`, m.clipped.length === 0, m.clipped);
        if (covered) check(`${size.tag} · ${name}: кнопки и поля не перекрыты другими слоями`, m.covered.length === 0, m.covered);
        return m;
      };
      const G = await S.openBrowser(browser, { desktop: !!size.desktop, origin: ORIGIN, context: size.context }), g = await G.open();
      await screen(g, '01-главная-гость');
      await g.evaluate(() => navigate('catalog')); await S.settle(g, 2500, 500);
      const cat = await screen(g, '02-каталог');
      /* Фото ниже экрана грузится, когда до него доходят: прокручиваем к нему и ждём. */
      const cover = g.locator('.page.active .request-cover:has(img)').first();
      if (await cover.count()) { await cover.scrollIntoViewIfNeeded(); await g.waitForFunction(() => { const c = document.querySelector('.page.active .request-cover:has(img)'); return !c || !!c.querySelector('img:not([hidden])'); }, null, { timeout: 8000 }).catch(() => {}); }
      Object.assign(cat, await g.evaluate(() => { const seen = [...document.querySelectorAll('.page.active .request-cover')].filter(c => { const r = c.getBoundingClientRect(); return r.width > 2 && r.top < innerHeight && r.bottom > 0; }); return { loading: seen.filter(c => c.querySelector('img[hidden]') && c.querySelector('img:not([hidden])')).length, loadingOnly: seen.filter(c => c.querySelector('img[hidden]') && !c.querySelector('img:not([hidden])')).length }; }));
      check(`${size.tag} · каталог: подпись «Загружаем фото…» не остаётся после загрузки`, cat.loading === 0 && cat.loadingOnly === 0, cat);
      const filterBtn = g.locator('[data-on-click*="openMobileFilters"], .mobile-filter-toggle, [data-open-filters]').first();
      if (!size.desktop && await filterBtn.count() && await filterBtn.isVisible()) { await filterBtn.click(); await screen(g, '03-фильтры'); await g.evaluate(() => (typeof closeMobileFilters === 'function' ? closeMobileFilters() : document.querySelector('.mobile-filter-content [data-on-click*="close"]')?.click())); }
      await g.evaluate(id => showRequest(id), wish); await g.waitForSelector(M); await S.settle(g, 2500, 500);
      const card = await screen(g, '04-карточка-гость');
      check(`${size.tag} · карточка: подпись «Загружаем фото…» не остаётся после загрузки`, await g.evaluate(() => { const box = document.querySelector('.overlay.show .modal'); return ![...box.querySelectorAll('*')].some(el => el.children.length === 0 && /Загружаем фото/.test(el.textContent) && el.getBoundingClientRect().height > 0) && ![...box.querySelectorAll('.request-cover,.request-photo-gallery')].some(c => /Загружаем фото/.test(getComputedStyle(c, '::before').content) || /Загружаем фото/.test(getComputedStyle(c, '::after').content)); }), card);
      await g.locator(S.wishAction('button[data-on-click^="openOffer("]')).first().click(); await S.settle(g, 600);
      await g.evaluate(() => { closeModal(); openAuth(); }); await g.waitForSelector(M + ' input[name=email]'); // BIZ-004: гость сначала заполняет предложение, вход — перед отправкой
      await screen(g, '05-вход');
      await g.locator(M + ' input[name=email]').focus();
      const vp = g.viewportSize(); await g.setViewportSize({ width: vp.width, height: Math.max(260, vp.height - (size.desktop ? 0 : 290)) }); await S.settle(g, 500);
      const kb = await g.evaluate(() => { const f = document.querySelector('.overlay.show .modal input[name=password]'), b = document.querySelector('.overlay.show .modal button[type=submit][value=login]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { reach: r.top >= 0 && r.bottom <= innerHeight, top: t === b || b.contains(t), f: !!f }; });
      if (SHOTS) await g.screenshot({ path: path.join(SHOTS, `${size.pre}-05b-вход-клавиатура.png`) });
      check(`${size.tag} · вход при уменьшенной высоте (имитация клавиатуры): до кнопки «Войти» можно докрутить, она не перекрыта`, kb.reach && kb.top, kb);
      await g.setViewportSize(vp);
      await g.locator(M + ' [data-auth-tab-v77="signup"]').click(); await screen(g, '06-регистрация');
      const phoneTab = g.locator(M + ' [data-auth-tab-v77="phone"], ' + M + ' [data-auth-tab-v114]').first(); if (await phoneTab.count()) { await phoneTab.click(); await screen(g, '07-вход-по-телефону'); }
      allErrors.push(...G.pageErrors); await G.ctx.close();

      const B = await S.openBrowser(browser, { desktop: !!size.desktop, origin: ORIGIN, startAs: buyer, context: size.context }), b = await B.open();
      await screen(b, '08-главная-покупатель');
      await b.fill('#wishInputV64', 'Диван угловой серый'); await b.click('#wishBarV64 button[type=submit]'); await b.waitForSelector(M + ' form [name=title]'); await S.settle(b, 900);
      await screen(b, '09-черновик-шаг1');
      for (let i = 0; i < 3; i += 1) { const next = b.locator(M + ' form .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (!await next.count() || await b.locator(M + ' form [type=submit]').isVisible()) break; await next.scrollIntoViewIfNeeded(); await next.click(); await S.settle(b, 500); await screen(b, '09-черновик-шаг' + (i + 2)); }
      await b.evaluate(() => closeModal()); await S.settle(b, 1500, 100);
      await b.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, wish); await S.settle(b, 2500, 500); await screen(b, '10-карточка-покупатель-с-предложением');
      await b.evaluate(id => { closeModal(); openChat(id); }, offer); await b.waitForSelector(M + ' form[data-on-submit*="sendMessage"]'); await S.settle(b, 1500, 500); await screen(b, '11-чат');
      await b.locator(M + ' form[data-on-submit*="sendMessage"] textarea').focus(); const vp2 = b.viewportSize(); await b.setViewportSize({ width: vp2.width, height: Math.max(260, vp2.height - (size.desktop ? 0 : 290)) }); await S.settle(b, 600);
      const chat = await b.evaluate(() => { const t = document.querySelector('.overlay.show .modal form[data-on-submit*="sendMessage"] textarea'), s = document.querySelector('.overlay.show .modal button[aria-label="Отправить сообщение"]'), r = t.getBoundingClientRect(), r2 = s.getBoundingClientRect(), top = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2); return { field: r.top >= 0 && r.bottom <= innerHeight + 3, send: r2.bottom <= innerHeight + 3 && /* 320×278: рамка поля может уйти на 1–2 точки */ (top === s || s.contains(top)), rect: [Math.round(r.top), Math.round(r.bottom), innerHeight] }; });
      if (SHOTS) await b.screenshot({ path: path.join(SHOTS, `${size.pre}-11b-чат-клавиатура.png`) });
      check(`${size.tag} · чат при уменьшенной высоте (имитация клавиатуры): поле и кнопка отправки видны`, chat.field && chat.send, chat);
      await b.setViewportSize(vp2);
      await b.evaluate(() => { closeModal(); navigate('meet'); }); await S.settle(b, 2500, 500); await screen(b, '12-идём-вместе-лента');
      const meetCard = b.locator('[data-meet-open-v101], .meet-card-v101').first(); if (await meetCard.count()) { await meetCard.click(); await S.settle(b, 1500, 500); await screen(b, '13-идём-вместе-карточка'); await b.evaluate(() => document.querySelector('.overlay.show') && closeModal()); }
      const create = b.locator('[data-meet-create-v101], [data-on-click*="meetCreate"], .meet-create-v101').first(); if (await create.count() && await create.isVisible()) { await create.click(); await S.settle(b, 900); await screen(b, '14-идём-вместе-форма'); }
      allErrors.push(...B.pageErrors); await B.ctx.close();

      const C = await S.openBrowser(browser, { desktop: !!size.desktop, origin: ORIGIN, startAs: S.addUser('lsel2' + size.pre + n), context: size.context }), c = await C.open('?wish=' + wish);
      await c.waitForSelector(S.wishAction('button[data-on-click^="openOffer("]'), { timeout: 15000 }); await c.locator(S.wishAction('button[data-on-click^="openOffer("]')).first().click(); await c.waitForSelector(M + ' form [name=price]'); await screen(c, '15-форма-предложения');
      /* Состояние ошибки: база не отвечает. */
      await C.ctx.route('**/rest/v1/requests*', route => route.abort()); await C.ctx.route('**/rest/v1/rpc/**', route => route.abort());
      const e = await C.open(); await e.evaluate(() => navigate('catalog')); await S.settle(e, 1200, 500); const early = await e.evaluate(() => document.querySelector('#catalog [data-feed-state-v116]')?.dataset.feedStateV116 || document.querySelector('#catalog .empty')?.innerText.slice(0, 40) || ''); check(`${size.tag} · пока желания не загрузились, каталог показывает загрузку, а не «Такого желания пока нет»`, early === 'loading' || early === 'error', early);
      /* Без базы сайт сначала показывает сохранённые желания, а «Повторить» — примерно через 1,5 с после них. Поэтому ждём само сообщение: предел прежний, 13 с. */
      const SAID = 'не удалось|повтор|нет соединения|ошибк|попробуй|обнов';
      await e.waitForFunction(re => new RegExp(re, 'i').test((document.querySelector('.page.active')?.innerText || '') + ' ' + (document.getElementById('toast')?.innerText || '')), SAID, { timeout: 13000 }).catch(() => { /* ignore: итог скажет проверка ниже */ }); await S.settle(e, 1500, 500);
      const errText = await e.evaluate(() => document.querySelector('.page.active')?.innerText.replace(/\n+/g, ' / ').slice(0, 6000) || '');
      await screen(e, '16-каталог-база-недоступна', { covered: false });
      check(`${size.tag} · база недоступна: страница не пустая и не висит на «Загрузка…» молча`, errText.length > 40 && new RegExp(SAID, 'i').test(errText + ' ' + await e.evaluate(() => document.getElementById('toast')?.innerText || '')), errText);
      allErrors.push(...C.pageErrors.filter(x => !/Failed to fetch|NetworkError/i.test(x))); await C.ctx.close();
    }
    check('ошибок страницы (включая «$ is not defined») за весь обход нет', allErrors.length === 0, allErrors);
  } catch (error) { failed += 1; console.log('FAIL  обход прерван — ' + error.message.split('\n').slice(0, 3).join(' ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}` + (meet ? '' : ''));
  process.exit(failed ? 1 : 0);
})();
