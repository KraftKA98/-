// пп. 638–642: на компьютере рядом список чатов, переписка и сделка; один переключатель «списком / плиткой» на главной,
// в каталоге и в избранном; недавно просмотренные желания на главной — только в памяти страницы.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8747), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(extra)); } };
(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  const buyer = S.addUser('desk638b'), seller = S.addUser('desk638s');
  S.admin(`update public.profiles set display_name='Марина Белова' where id=${q(buyer.id)}; update public.profiles set display_name='Олег Седов' where id=${q(seller.id)}`);
  const wish = (who, title) => S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен в хорошем состоянии', 'Электроника', 'Екатеринбург', 30000) returning id`).trim();
  const give = r => S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(r)}, ${q(seller.id)}, 25000, 'Новый, гарантия год') returning id`).trim();
  const w1 = wish(buyer, 'Велосипед городской'), w2 = wish(buyer, 'Чайник стеклянный'), o1 = give(w1), o2 = give(w2);
  const s1 = wish(seller, 'Лампа настольная'), s2 = wish(seller, 'Кресло рабочее');
  for (const [o, body] of [[o1, 'Велосипед в наличии'], [o2, 'Чайник привезу завтра']]) S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(seller.id)}, ${q(body)})`);
  S.runAs(buyer, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o1)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o1)}))->'version'))`);
  const dm = S.runAs(seller, `select public.hochu_direct_chat_open_v237(${q(buyer.id)})`).trim();
  S.runAs(seller, `select public.hochu_direct_send_v237(${q(dm)}, 'Напишу, когда выеду')`);
  const start = async context => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, desktop: !context.isMobile, context }), p = await st.open(); await p.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 1 && !!user && deals.length > 0, null, { timeout: 30000 }); await S.settle(p, 8000, 600); return { st, p }; };
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 }).then(() => true, () => false);
  const desk = p => p.evaluate(() => ({ list: [...document.querySelectorAll('.is-list .inbox-row-v158')].map(x => x.innerText.replace(/\s+/g, ' ')), now: document.querySelector('.is-list [aria-current=true]')?.dataset.id, deal: document.querySelector('.is-deal')?.innerText.replace(/\s+/g, ' ').slice(0, 80), panels: document.querySelectorAll('#dealFlowPanel').length, wide: document.documentElement.scrollWidth > innerWidth,
    boxes: [...document.querySelectorAll('.is-list, #modal, .is-deal')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }), role: document.getElementById('overlay').getAttribute('aria-modal') + '/' + document.getElementById('modal').getAttribute('aria-modal') }));
  try {
    /* ---------- компьютер: чаты и сделка ---------- */
    let { st, p } = await start({ viewport: { width: 1280, height: 860 } });
    await p.evaluate(id => openChat(id), o1);
    const ready = await until(p, () => document.querySelector('.is-deal .deal-next-v36') && document.querySelectorAll('.is-list .inbox-row-v158').length === 2);
    let v = await desk(p);
    check('п. 638: слева список чатов, открытый отмечен', ready && v.now === o1 && v.list.some(t => /Чайник привезу завтра/.test(t)), v);
    check('п. 639: справа сделка по этому предложению', /Сделка/.test(v.deal) && /Велосипед городской/.test(v.deal) && v.panels === 1, v);
    check('три части не налезают друг на друга и видны целиком', !v.wide && v.boxes.length === 3 && v.boxes.every((b, i) => b[0] >= (i ? v.boxes[i - 1][1] : 0) && b[1] <= 1280), v.boxes);
    check('для экранного чтеца это одно окно', v.role === 'true/null', v.role);
    await p.locator(`.is-list .inbox-row-v158[data-id="${o2}"]`).click();
    await until(p, id => document.querySelector('.is-list [aria-current=true]')?.dataset.id === id && /Чайник привезу/.test(document.getElementById('chatMessages')?.innerText), o2);
    v = await desk(p);
    check('другой чат открывается из списка; сделки по нему нет — и панели нет', v.now === o2 && !v.deal && v.panels === 0, v);
    await p.locator('.is-list [data-kind=direct]').click();
    check('«Личные» — личные чаты', await until(p, () => /Напишу, когда выеду/.test(document.querySelector('.is-list')?.innerText)), await desk(p));
    await p.locator(`.is-list .inbox-row-v158[data-id="${dm}"]`).click();
    check('личный чат открывается рядом со списком', await until(p, id => document.querySelector('.is-list [aria-current=true]')?.dataset.id === id && document.getElementById('directMessagesV237'), dm), await desk(p));
    await p.locator('#modal .back-arrow-v50').click();
    check('«Назад» возвращает к прежней переписке', await until(p, id => document.querySelector('.is-list [aria-current=true]')?.dataset.id === id, o2), await desk(p));
    await p.evaluate(id => openDealFlow(deals.find(d => d.offer_id === id).id), o1);
    await until(p, () => document.querySelector('#modal #dealFlowPanel .deal-next-v36'));
    v = await desk(p);
    check('окно сделки открывается одно, без боковых панелей', !v.list.length && !v.deal && v.panels === 1 && v.role === 'null/true', v);
    await p.locator('#modal [data-action=deal-chat]').first().click();
    check('«Чат» из сделки — снова рядом', await until(p, () => document.querySelector('.is-deal .deal-next-v36') && document.querySelector('.is-list')));
    await p.keyboard.press('Escape');
    if (await p.evaluate(() => document.getElementById('overlay').classList.contains('show'))) await p.evaluate(() => closeModal());
    v = await desk(p); check('закрыли переписку — панелей нет', !v.list.length && v.panels === 0 && !(await p.evaluate(() => document.getElementById('overlay').classList.contains('desk-v164'))), v);
    /* окно сузили: список ушёл, переписка осталась */
    await p.evaluate(id => openChat(id), o1); await until(p, () => !!document.querySelector('.is-deal'));
    await p.setViewportSize({ width: 1100, height: 860 }); check('уже 1280 px — остаётся список, сделка скрывается', await until(p, () => document.querySelector('.is-list') && !document.querySelector('.is-deal')));
    await p.setViewportSize({ width: 900, height: 860 }); check('уже 1024 px — одно окно, переписка на месте', await until(p, () => !document.querySelector('.desk-side-v164') && document.querySelector('#modal.chat-modal #chatMessages')));
    check('компьютер: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();

    /* ---------- телефон ---------- */
    ({ st, p } = await start({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }));
    await p.evaluate(id => openChat(id), o1); await until(p, () => /Велосипед в наличии/.test(document.getElementById('chatMessages')?.innerText));
    check('на телефоне переписка — одно окно, как прежде', await p.evaluate(() => !document.querySelector('.desk-side-v164') && !window.gimmiDesk));
    await p.evaluate(ids => { closeModal(); ids.forEach(id => favorites.add(id)); navigate('activity'); setActivityV34('favorites'); }, [s1, s2]);
    await until(p, () => document.querySelectorAll('#favoriteWishesV164 > .wish-card').length === 2);
    const tiles = () => p.evaluate(() => { const c = [...document.querySelectorAll('#favoriteWishesV164 > .wish-card')].map(x => x.getBoundingClientRect()); return { look: document.getElementById('favoriteWishesV164').dataset.viewV69, row: Math.abs(c[0].top - c[1].top) < 2, on: document.querySelector('.fav-wishes-v164 [aria-pressed=true]')?.dataset.viewV69, wide: document.documentElement.scrollWidth > innerWidth, h: Math.round(document.querySelector('.fav-wishes-v164 .view-toggle-v69 button').getBoundingClientRect().height) }; });
    let t = await tiles(); check('п. 640: избранное сначала списком, переключатель есть', t.look === 'list' && t.on === 'list' && !t.row && t.h >= 44, t);
    await p.locator('.fav-wishes-v164 [data-view-v69=grid]').click();
    await until(p, () => [...document.querySelectorAll('#favoriteWishesV164 > .wish-card')].every(x => { const c = getComputedStyle(x); return c.opacity === '1' && /^(none|0px( 0px)?)$/.test(c.translate); })); t = await tiles(); // вторая карточка въезжает: меряем после появления
    check('«Плиткой» — по две карточки в ряд, без прокрутки вбок', t.look === 'grid' && t.on === 'grid' && t.row && !t.wide, t);
    await p.evaluate(() => navigate('catalog'));
    check('в каталоге тот же вид', await until(p, () => document.getElementById('catalogRequests').dataset.viewV69 === 'grid'));
    await p.evaluate(() => navigate('home')); await p.locator('#home .view-toggle-v69 [data-view-v69=list]').click();
    check('на главной — тот же переключатель, выбор общий', await p.evaluate(() => document.getElementById('homeRequests').dataset.viewV69 === 'list' && gimmiLook.get('grid') === 'list'));

    /* недавно просмотренные */
    check('п. 642: пока ничего не открывали — строки нет', await p.evaluate(() => document.querySelector('.recent-v164').hidden));
    await p.evaluate(([a, b, own]) => { showRequest(a); showRequest(b); showRequest(own); showRequest(a); closeModal(); }, [s1, s2, w2]);
    const recent = () => p.evaluate(() => ({ hidden: document.querySelector('.recent-v164').hidden, ids: [...document.querySelectorAll('.recent-v164 [data-id]')].map(x => x.dataset.id), wide: document.documentElement.scrollWidth > innerWidth, saved: JSON.stringify({ ...localStorage, ...sessionStorage }).includes('recent') }));
    let r = await recent(); check('открытые желания — новые первыми, без повторов и без своих; в хранилище браузера ничего', !r.hidden && r.ids.join() === [s1, s2].join() && !r.wide && !r.saved, r);
    await p.locator(`.recent-v164 [data-id="${s2}"]`).click(); check('нажатие открывает желание', await until(p, id => viewCurrentV50?.key === 'request:' + id, s2));
    await p.evaluate(() => closeModal()); await p.locator('[data-action=recent-clear]').click(); r = await recent(); check('«Очистить» убирает строку', r.hidden && !r.ids.length, r);
    check('телефон: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
  } finally { await browser.close(); server.close?.(); }
  console.log(`desk_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
