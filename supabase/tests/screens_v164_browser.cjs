// Большой аудит: вид и удобство экранов (UX-006, UX-009, UX-010, UX-014, FIX-010, DES-003, DES-005, A11Y-003, A11Y-004, BIZ-002).
// Капсула сделки на низком экране (FIX-003, UX-007) — gestures_browser.cjs. Все люди и записи — синтетические, на стенде.
//   STAND_PORT=<порт> STAND_DB=<стенд> node supabase/tests/screens_v164_browser.cjs
const playwright = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.STAND_PORT || process.env.PORT || 8756), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + String(JSON.stringify(extra)).slice(0, 700)); } };
const until = (p, fn, arg, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const part = async (name, run) => { console.log('\n' + name); try { await run(); } catch (e) { check(name + ': сценарий дошёл до конца', false, e.message.split('\n')[0]); } };
const phone = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true }), desk = (width, height) => ({ viewport: { width, height } });
const LONG = 'Профессиональная кофемашина автоматическая с капучинатором и встроенной кофемолкой для офиса на десять мест';
(async () => {
  const server = await S.serve(PORT), browser = await playwright.chromium.launch();
  const [buyer, s1, s2] = ['b', 's', 't'].map(k => S.addUser('screens' + k));
  const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const wish = title => { calm(); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, 'Нужно в хорошем состоянии', 'Мебель', 'Екатеринбург', 25000) returning id`).trim().split('\n')[0]; };
  const offer = (who, id, price) => { calm(); S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(id)}, ${q(who.id)}, ${price}, 'Новый, с чеком и гарантией')`); };
  const sofa = wish('Диван угловой'), long = wish(LONG);
  offer(s1, sofa, 24900); offer(s2, sofa, 21000); offer(s1, long, 23000);
  const open = async (who, context) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !context.isMobile, context }), p = await st.open('');
    await p.waitForFunction(w => typeof requests !== 'undefined' && requestsReadyV138 && (!w || (!!user && profile?.id === user.id)), !!who, { timeout: 30000 });
    return { st, p };
  };
  const show = async (p, id) => { await p.evaluate(id => showRequest(id), id); const ok = await until(p, () => !!document.querySelector('.overlay.show .g-room-bar')); await S.settle(p, 1500, 300); return ok; };
  const wide = p => p.evaluate(() => { const m = document.querySelector('.overlay.show #modal'); return Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, document.documentElement.scrollWidth - screen.width, m ? m.scrollWidth - m.clientWidth : 0); });
  const clean = (st, name) => check(name + ': ошибок страницы нет', !st.pageErrors.length, st.pageErrors);

  for (const [w, h] of [[390, 844], [320, 640]]) await part(`своё желание, ${w}×${h}`, async () => {
    const { st, p } = await open(buyer, phone(w, h));
    check('UX-006: предложения в окне желания', await show(p, sofa));
    const room = await p.evaluate(() => { const bar = document.querySelector('.g-room-bar'), h = bar.querySelector('h2'), seg = bar.querySelector('button'); const a = h?.getBoundingClientRect(), b = seg?.getBoundingClientRect(); return { text: h?.textContent.trim(), row: a && b && a.top < b.bottom && b.top < a.bottom, doors: [...document.querySelectorAll('.overlay.show button')].filter(x => x.checkVisibility() && /^(Смотреть предложения|Сравнить предложения)$/.test(x.textContent.trim())).length }; });
    check('UX-006: «Предложения · 2» и вид списка — одной строкой', room.text === 'Предложения · 2' && (room.row || w < 360), room);
    check('UX-006: вторых дверей к тому же списку нет', room.doors === 0, room);
    check('окно не шире экрана', await wide(p) <= 0, await wide(p));
    await show(p, long);
    const head = await p.evaluate(() => { const h = document.querySelector('.overlay.show .modalhead h2'), r = h.getBoundingClientRect(), x = document.querySelector('.overlay.show .modalhead .close')?.getBoundingClientRect(); return { right: r.right, close: x && x.bottom > r.top + 1 && r.bottom > x.top + 1 ? x.left : 0, title: h.title || h.textContent }; });
    check('FIX-010: длинное название не сдвигает окно и не заходит под «закрыть»', await wide(p) <= 0 && (!head.close || head.right <= head.close + 1), { ...head, wide: await wide(p) });
    await p.evaluate(() => closeModal());
    await p.evaluate(() => { navigate('activity'); setActivityV34('requests'); });
    await until(p, () => !!document.querySelector('#activityContent [data-id]')); await S.settle(p, 1500, 300);
    const top = await p.evaluate(() => { scrollTo(0, 0); const tabs = [...document.querySelectorAll('#activity .activity-tabs-v34 > .tab')].filter(x => x.checkVisibility()).map(x => Math.round(x.getBoundingClientRect().top)); return { first: document.querySelector('#activityContent [data-id]').getBoundingClientRect().top, rows: new Set(tabs).size, n: tabs.length }; });
    check('UX-009: первое желание видно сразу, вкладки — одной строкой', top.first < h * .6 && top.rows === 1 && top.n >= 3, top);
    clean(st, 'покупатель'); await st.ctx.close();
  });

  await part('«Мои дела» на компьютере', async () => {
    const { st, p } = await open(buyer, desk(1280, 800));
    await p.evaluate(() => { navigate('activity'); setActivityV34('requests'); });
    await until(p, () => document.querySelector('#workNav[data-role=buyer]')?.checkVisibility());
    for (const w of [1280, 1440, 1920]) {
      await p.setViewportSize({ width: w, height: 800 }); await S.settle(p, 1500, 200);
      const e = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), logo = r('header .brand'), nav = r('#workNav'), page = r('#activity'), cs = getComputedStyle(document.querySelector('#activity')), last = [...document.querySelectorAll('header .top-actions, header .header-actions, #headerProfileV43')].filter(x => x.checkVisibility()).map(x => x.getBoundingClientRect().right); return { logo: logo.left, nav: nav.left, right: page.right - parseFloat(cs.paddingRight), head: Math.max(...last), tabs: document.querySelector('#activity .activity-tabs-v34').checkVisibility() }; });
      check(`DES-003, ${w}: логотип и меню — по одному левому краю, шапка и страница — по одному правому`, Math.abs(e.logo - e.nav) <= 8 && Math.abs(e.right - e.head) <= 8 && !e.tabs, e);
    }
    clean(st, 'компьютер'); await st.ctx.close();
  });

  await part('поля и зоны касания', async () => {
    const { st, p } = await open(null, phone(390, 844));
    for (const dark of [false, true]) {
      if (dark) { await p.evaluate(() => document.getElementById('themeToggleV78').click()); await until(p, () => document.documentElement.dataset.themeV78 === 'dark' && document.querySelector('link[data-dark-v164]')?.media === 'all'); }
      for (const [page, sel] of [['home', '#homeFeedSearch'], ['catalog', '#search'], ['home', '.wishbar-v64 input']]) {
        await p.evaluate(page => navigate(page), page); await S.settle(p, 1200, 300);
        const name = `${dark ? 'тёмная' : 'светлая'} тема, ${sel}`;
        if (!await p.locator(sel).first().isVisible()) { console.log('      ' + name + ': поле свёрнуто'); continue; }
        await p.keyboard.press('Tab'); await p.locator(sel).first().focus(); await until(p, () => !document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running'), null, 3000);
        const f = await p.evaluate(sel => {
          const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
          const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
          const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
          const back = el => { for (; el; el = el.parentElement) { const c = rgb(getComputedStyle(el).backgroundColor); if (c[3] > 250) return c.slice(0, 3); } return [255, 255, 255]; };
          const el = document.querySelector(sel), ring = [el, el.closest('.wishbar-v64')].filter(Boolean).map(x => [x, getComputedStyle(x)]).find(([, c]) => c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2);
          const ph = getComputedStyle(el, '::placeholder');
          return { ring: !!ring, edge: ring ? ratio(rgb(ring[1].outlineColor).slice(0, 3), back(ring[0].parentElement)) : 0, hint: ratio(rgb(ph.color).slice(0, 3), back(el)), fade: ph.opacity };
        }, sel);
        check(`A11Y-003, ${name}: кольцо выделения видно, контраст от 3`, f.ring && f.edge >= 3, f);
        check(`A11Y-004, ${name}: подсказка читается, контраст от 4,5`, f.hint >= 4.5 && f.fade === '1', f);
      }
    }
    const logo = await p.evaluate(() => document.querySelector('header .brand').getBoundingClientRect().height);
    check('DES-005: логотип — зона касания 44 точки', logo >= 44, logo);
    clean(st, 'гость'); await st.ctx.close();
  });

  await part('крупный текст в браузере', async () => {
    const { st, p } = await open(buyer, phone(390, 844));
    for (const [page, go] of [['главная', () => navigate('home')], ['каталог', () => navigate('catalog')], ['Мои дела', () => navigate('activity')], ['своё желание', null]]) {
      if (go) { await p.evaluate(go); await S.settle(p, 1500, 300); } else await show(p, sofa);
      const size = () => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.overlay.show h2') || document.querySelector('.page.active h2, .page.active h1')).fontSize));
      const was = await size();
      for (const root of ['125%', '150%']) {
        await p.evaluate(v => { document.documentElement.style.fontSize = v; }, root); await S.settle(p, 800, 200);
        const now = await size();
        check(`UX-014, ${page}, ${root}: текст крупнее, вбок страница не едет`, now > was * 1.1 && await wide(p) <= 1, { was, now, wide: await wide(p) });
        const cut = await p.evaluate(() => [...document.querySelectorAll('.bottom .nav,.catalog-kinds-v60 button')].filter(x => x.checkVisibility() && x.scrollWidth > x.clientWidth + 1).map(x => x.textContent.trim()));
        check(`UX-014, ${page}, ${root}: подписи меню и разделов не налезают друг на друга`, !cut.length, cut);
      }
      await p.evaluate(() => { document.documentElement.style.fontSize = ''; });
    }
    clean(st, 'крупный текст'); await st.ctx.close();
  });

  await part('три пустых каталога', async () => {
    /* желаний на стенде много — пустой ответ каталога подставляем */
    const empty = async who => { const o = await open(who, phone(390, 844)); await o.p.evaluate(() => { navigate('catalog'); document.getElementById('catalogRequests').innerHTML = emptyWishMarkup('catalog'); }); return o; };
    const look = p => p.evaluate(() => document.getElementById('catalogRequests').innerText.replace(/\s+/g, ' '));
    let { st, p } = await empty(null), t = await look(p);
    check('BIZ-002, гость: «пока нет открытых желаний» и две кнопки', /В твоём городе пока нет открытых желаний/.test(t) && /Создать первое желание/.test(t) && /Я продаю — сообщите о первом желании/.test(t), t);
    await p.click('#catalogRequests [data-action="empty-notify"]');
    check('BIZ-002: кнопка продавца открывает подписку на разделы', await until(p, () => !!document.querySelector('.overlay.show [data-seller-start-v158]')));
    await p.evaluate(() => { closeModal(); document.getElementById('search').value = 'такого точно нет'; });
    t = await p.evaluate(() => emptyWishMarkup('catalog'));
    check('BIZ-002: с условием поиска — прежний текст', /Совпадений нет/.test(t) && /Создать из поиска/.test(t), t);
    clean(st, 'гость'); await st.ctx.close();
    S.admin(`insert into public.seller_subscriptions (seller_id, category, city) values (${q(s1.id)}, 'Мебель', 'Екатеринбург')`);
    ({ st, p } = await empty(s1)); await until(p, () => subscriptions.length > 0);
    await p.evaluate(() => { document.getElementById('catalogRequests').innerHTML = emptyWishMarkup('catalog'); }); t = await look(p);
    check('BIZ-002, продавец с подпиской: «По твоим разделам пока пусто»', /По твоим разделам пока пусто/.test(t) && /сообщим сразу/.test(t), t);
    await p.click('#catalogRequests [data-action="empty-near"]');
    check('BIZ-002: соседние города — в кабинете продавца', await until(p, () => mode === 'matches'));
    clean(st, 'продавец'); await st.ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
