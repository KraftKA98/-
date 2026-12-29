// Аудит 643–741, группа «Репутация покупателя и желание после модерации» (Chromium, телефон 390 px).
//  п. 644 — продавец видит имя и оценку покупателя, который сам ничего не продавал; гость видит то же, что раньше;
//  п. 652 — «Купить снова» зовёт продавца только к желанию из той формы, которую открыла кнопка (и из её черновика);
//  п. 654 — страница человека и кабинет: две подписанные стороны, «пока без сделок» — только когда их правда нет.
//  п. 664 — «Продавцам»: окно и страница называют одни числа, вместо суммы — обычный бюджет, мало желаний — чисел нет.
//  п. 673 — отклонённое желание: «Исправить и отправить снова», до решения его не видит никто другой, модератор видит было и стало.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/buyer_side_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8821), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const until = (p, fn, arg, timeout = 25000) => p.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (p, sel) => p.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/[\s\u00a0]+/g, ' ').trim(), sel);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/buyer-${name}.png` }).catch(e => console.log('  снимок ' + name + ' не вышел: ' + e.message.split('\n')[0])); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch(), all = [];
  const start = async (who, path = '') => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: phone }), p = await st.open(path); all.push(st);
    p.setDefaultTimeout(40000);
    await p.waitForFunction(w => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && (!w || !!user && !!profile), !!who);
    await S.settle(p, 8000, 500); return p;
  };
  const n = Date.now() % 1e6, free = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const person = (key, name) => { const u = S.addUser(key + n); S.admin(`update public.profiles set display_name=${q(name)}, city='Пермь', about='Живу рядом с парком' where id=${q(u.id)}`); return u; };
  const wish = (who, title, category = 'Текстиль', description = 'Нужно к выходным') => { free(); return S.runAs(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(who.id)},${q(title)},${q(description)},${q(category)},'Пермь',5000) returning id`).trim(); };
  const deal = (buyer, seller, title, rating) => {
    const w = wish(buyer, title), o = S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(w)},${q(seller.id)},4000,'Есть в наличии') returning id`).trim();
    S.admin(`set session_replication_role = replica; update public.requests set status='closed' where id=${q(w)}`);
    const d = S.admin(`set session_replication_role = replica; insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,completed_at) values (${q(w)},${q(o)},${q(buyer.id)},${q(seller.id)},'completed',now()) returning id`).trim().split('\n').pop();
    if (rating) S.admin(`insert into hochu_growth_private.buyer_reviews (deal_id,seller_id,buyer_id,rating,comment) values (${q(d)},${q(seller.id)},${q(buyer.id)},${rating},'Пришла вовремя')`);
    return d;
  };
  try {
    const seller = person('bsseller', 'Вело Мастер'), buyer = person('bsbuyer', 'Светлана Мельникова'), fresh = person('bsfresh', 'Олег Новиков');
    deal(buyer, seller, 'Коврик в прихожую ' + n, 4); const again = deal(buyer, seller, 'Штора для ванной ' + n);
    const open = wish(buyer, 'Плед шерстяной ' + n), first = wish(fresh, 'Скатерть льняная ' + n);

    console.log('1. Желание глазами продавца (п. 644)');
    const v = await start(seller), ROW = '#modal .buyer-identity-v50';
    await v.evaluate(id => showRequest(id), open);
    check('покупатель без продаж — с именем и оценкой', await until(v, s => /Светлана Мельникова[\s\S]*4,0 · 1 отзыв о покупателе/.test(document.querySelector(s)?.innerText || ''), ROW), await text(v, ROW));
    await shot(v, 'wish-390');
    const asked = S.rpc(seller, 'gimmi_buyer_card', { p_request: open });
    check('на номер человека вместо номера желания имени нет', asked?.name === 'Светлана Мельникова' && S.rpc(seller, 'gimmi_buyer_card', { p_request: buyer.id }) === null, asked);
    await v.locator(ROW).click();
    console.log('2. Страница человека (пп. 644, 654)');
    const PAGE = '#modal #growthPanel';
    check('страница открылась, строка доверия: «2 покупки завершены»', await until(v, () => /2.покупки завершены/.test(document.querySelector('#modal .trust-line-v157')?.textContent || '')), await text(v, PAGE));
    const page = await text(v, PAGE);
    check('оценка подписана: «4,0 · 1 отзыв продавцов»; обе стороны ниже', /4,0 · 1 отзыв продавцов/.test(page) && /Как о покупателе — 4,0 · 1 отзыв/.test(page) && /Пришла вовремя/.test(page) && /Как о продавце — пока нет/.test(page), page);
    check('ложных «без сделок» и «Открыть оценки» нет', !/без сделок|Открыть оценки|Пока нет отзывов/.test(page), page);
    await shot(v, 'person-390');
    await v.locator(PAGE + ' .profile-reviews-link-v46').click();
    check('нажатие на оценку — «История покупателя», а не ошибка', await until(v, () => /Репутация покупателя/.test(document.getElementById('dialogTitleV138')?.textContent || '') && /Отзывы продавцов \(1\)/.test(document.querySelector('#modal')?.innerText || '')), await text(v, '#modal'));
    await v.evaluate(id => openUserPage(id), fresh.id);
    check('новый человек: «пока без сделок» и «Пока нет отзывов» — по-прежнему', await until(v, () => /пока без сделок/.test(document.querySelector('#modal .trust-line-v157')?.textContent || '')) && /Пока нет отзывов/.test(await text(v, PAGE)), await text(v, PAGE));
    await v.locator(PAGE + ' .profile-reviews-link-v46').click();
    check('и нажатие на «Пока нет отзывов» не ведёт в ошибку', await until(v, () => /Отзывов пока нет/.test(document.querySelector('#modal')?.innerText || '')), await text(v, '#modal'));
    await v.evaluate(id => openUserPage(id), seller.id);
    check('продавец: «2 продажи завершены»', await until(v, () => /2.продажи завершены/.test(document.querySelector('#modal .trust-line-v157')?.textContent || '')), await text(v, PAGE));

    console.log('3. Кабинет (п. 654)');
    const b = await start(buyer);
    await b.evaluate(() => navigate('profile'));
    check('в своём кабинете — отзыв продавца, а не «Пока нет отзывов»', await until(b, () => /4,0 · 1 отзыв продавцов/.test(document.querySelector('#profileContent .profile-reviews-link-v46')?.innerText || '')), await text(b, '#profileContent .profile-hero'));

    console.log('4. «Купить снова» (п. 652)');
    const FORM = '#modal form[data-on-submit*="createRequest"]', LINE = FORM + ' [data-rebuy-line]';
    const calls = () => Number(S.admin(`select count(*) from public.notifications where recipient_id=${q(seller.id)} and title='Покупатель снова зовёт тебя'`));
    const rebuy = async () => { await b.evaluate(() => { closeModal(); openDemandV151(); }); await b.locator(`.dm-card-v151[data-dm-deal="${again}"]:not([open])>summary`).click({ timeout: 40000 }).catch(() => { /* ignore: строка уже раскрыта */ }); const at = b.locator(`.dm-card-v151[data-dm-deal="${again}"] [data-dm-rebuy]`); await at.waitFor(); await at.click(); await b.waitForSelector(LINE); };
    const toPreview = async () => {
      for (let i = 0; i < 4 && !(await b.$('#wishPublishConfirmV42')); i++) { await b.evaluate(sel => document.querySelector(sel).requestSubmit(), FORM); await until(b, () => !!document.querySelector('#wishPublishConfirmV42') || /Шаг 2 из 3/.test(document.querySelector('#modal')?.innerText || ''), null, 4000); }
      return b.waitForSelector('#wishPublishConfirmV42');
    };
    const publish = async title => { free(); await toPreview(); await b.locator('#wishPublishConfirmV42').click(); return until(b, t => requests.some(r => r.title === t && r.status === 'open' && r.buyer_id === user.id) && !document.querySelector('#modal form[data-on-submit*="createRequest"]'), title, 20000); };
    await rebuy();
    check('в форме строка «Позовём первым: Вело Мастер»', /^Позовём первым: Вело Мастер/.test(await text(b, LINE)), await text(b, LINE));
    await shot(b, 'invite-390');
    await b.evaluate(() => closeModal());
    await b.evaluate(t => openRequest({ title: t, category: 'Мебель', city: 'Пермь', budget: 900 }), 'Подсвечник латунный ' + n);
    check('закрыл и открыл другое желание — строки нет', !(await b.$(LINE)), await text(b, FORM));
    check('другое желание опубликовано, продавца не позвали', await publish('Подсвечник латунный ' + n) && calls() === 0, calls());
    await b.evaluate(() => { closeModal(); openRequest(); });
    await b.locator('#modal [data-guest-resume-v121]').first().click();
    check('вернулся к черновику «Купить снова» — строка вернулась', await until(b, s => /Позовём первым: Вело Мастер/.test(document.querySelector(s)?.innerText || ''), LINE), await text(b, FORM));
    await toPreview();
    check('строка видна и на проверке перед публикацией', /Позовём первым: Вело Мастер/.test(await text(b, '#wishPreviewV42 [data-rebuy-line]')), await text(b, '#wishPreviewV42'));
    await shot(b, 'invite-preview-390');
    const asked1 = await publish('Штора для ванной ' + n), told = await until(b, () => /Вело Мастер получит уведомление первым/.test(document.body.innerText));
    check('опубликовал — продавцу ровно одно уведомление', asked1 && told && calls() === 1, [asked1, told, calls()]);
    await rebuy();
    await toPreview(); await b.locator('#wishPreviewV42 [data-rebuy-line] button').click();
    check('крестик убирает строку, форма остаётся на проверке', !(await b.$(LINE)) && !!(await b.$('#wishPublishConfirmV42')));
    check('без приглашения публикуется, второго уведомления нет', await publish('Штора для ванной ' + n) && calls() === 1, calls());

    console.log('5. Гость');
    const g = await start(null);
    await g.evaluate(id => showRequest(id), open);
    check('гость: имени нет, «Профиль виден после входа»', await until(g, s => /Профиль виден после входа/.test(document.querySelector(s)?.innerText || ''), ROW) && !/Светлана/.test(await text(g, '#modal')), await text(g, ROW));

    console.log('6. Отклонённое желание (п. 673)');
    const mod = S.addUser('bsmod' + n, { moderator: true }), bad = wish(fresh, 'Котёнок к празднику ' + n, 'Кошки', 'В подарок ребёнку');
    const hide = id => S.admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: mod.id, role: 'authenticated' }))}, false); select gimmi_moderation.apply('request', ${q(id)}, true, 'forbidden', 'Животное как подарок размещать нельзя'); update gimmi_v151_safety.queue set decided_at = now() - interval '1 minute' where request_id = ${q(id)}`);
    hide(bad);
    const row = () => S.admin(`select r.is_hidden || '|' || q.status || '|' || r.title from public.requests r join gimmi_v151_safety.queue q on q.request_id = r.id where r.id = ${q(bad)}`).trim();
    const bad2 = wish(fresh, 'Щенок к празднику ' + n, 'Собаки', 'В подарок ребёнку'); hide(bad2);
    const f = await start(fresh), HOLD = '#modal .safety-hold-v151', seen = () => S.runAs(seller, `select count(*) from public.requests where id = ${q(bad)}`).trim();
    await f.evaluate(id => showRequest(id), bad);
    check('автор видит причину, пункт правил ссылкой и две кнопки', await until(f, s => { const x = document.querySelector(s); return !!x && /Животное как подарок/.test(x.innerText) && x.querySelector('a[href="./prohibited.html"]')?.textContent.includes('раздел 2') && x.querySelector('[data-action="wish-fix"]')?.textContent === 'Исправить и отправить снова' && x.querySelector('summary')?.textContent === 'Не согласен с решением'; }, HOLD), await text(f, HOLD));
    await S.settle(f, 6000, 500);
    const extra = await f.evaluate(() => [...document.querySelectorAll('#modal .wish-next-v51, #modal .wish-offers-v132, #modal .wish-tools-v33, #modal .insight-v151, #modal [data-action="trade-edit"], #modal aside.next-step-v58, #modal .wish-activity-v32, #modal [data-views-v143]')].filter(x => x.getClientRects().length).map(x => x.className));
    check('лишних блоков нет: предложения, статистика, зачёт, повтор загрузки', !extra.length && !/Повторить загрузку/.test(await text(f, '#modal')), extra);
    await shot(f, 'rejected-390');
    await f.locator(HOLD + ' [data-action="wish-fix"]').click();
    await f.waitForSelector('#modal form [name=title]');
    check('правка — с прежним текстом и кнопкой «Отправить на проверку»', await f.evaluate(() => { const x = document.querySelector('#modal form'); return /^Котёнок к празднику/.test(x.elements.title.value) && /В подарок ребёнку/.test(x.elements.description.value) && [...x.querySelectorAll('button')].some(b => b.textContent.trim() === 'Отправить на проверку') && /До его решения желание видишь только ты/.test(document.getElementById('modal').innerText); }), await text(f, '#modal'));
    await shot(f, 'fix-390');
    await f.evaluate(() => { const x = document.querySelector('#modal form'); x.elements.title.value = 'Ищу котёнка в семью'; x.elements.description.value = 'Есть опыт ухода'; x.requestSubmit(); });
    check('после сохранения — «На проверке», кнопка уже просто «Исправить» (аудит 119, п. 812)', await until(f, s => /На проверке[\s\S]*Исправленное желание ушло на проверку/.test(document.querySelector(s)?.innerText || '') && document.querySelector(s + ' [data-action="wish-fix"]')?.textContent === 'Исправить', HOLD), [await text(f, '#modal'), row()]);
    check('в базе скрыто и ждёт решения; продавец не видит', row() === 'true|pending|Ищу котёнка в семью' && seen() === '0', [row(), seen()]);
    await shot(f, 'resent-390');
    const m = await start(mod);
    await m.evaluate(() => navigate('admin'));
    await S.adminTab(m, 'safety');
    check('модератор видит прошлое решение, было и стало', await until(m, () => [...document.querySelectorAll('#adminSafetyV151 [data-sa-item-v151]')].some(x => /Прошлое решение[\s\S]*Животное как подарок/.test(x.innerText) && /Котёнок к празднику/.test(x.querySelector('[data-sa-was]')?.textContent || '') && /Ищу котёнка в семью/.test(x.querySelector('[data-sa-now]')?.textContent || ''))), await text(m, '#adminSafetyV151'));
    await m.evaluate(() => document.querySelector('[data-sa-fixed]')?.closest('article').scrollIntoView({ block: 'start' })); await shot(m, 'admin-390');
    await m.locator('#adminSafetyV151 [data-sa-item-v151]', { hasText: 'Ищу котёнка в семью' }).locator('[data-sa-decide-v151="approve"]').click();
    for (let i = 0; i < 20 && seen() !== '1'; i++) await S.settle(m, 1000, 200);
    check('одобрил — желание снова видно всем', row() === 'false|approved|Ищу котёнка в семью' && seen() === '1', [row(), seen()]);

    console.log('7. «Продавцам» (п. 664)');
    const WIN = '#modal .seller-stats-v72', STATS = '#sellers [data-s-stats-v100]';
    await g.evaluate(() => { closeModal(); openSellerIntroV72(); });
    check('желаний мало — чисел нет, три шага на месте', await until(g, () => document.querySelectorAll('#modal .seller-steps-v72 li').length === 3) && await text(g, WIN) === '', await text(g, '#modal'));
    S.admin(`set session_replication_role = replica;
      insert into public.requests (buyer_id,title,category,city,budget,expires_at,created_at) select ${q(fresh.id)}, 'Палатка номер '||i, 'Туризм и походы', (array['Пермь','Казань','Уфа'])[1+i%3], 11000+i*150, now()+interval '9 days', now()-i*interval '1 minute' from generate_series(1,81) i;
      insert into public.requests (buyer_id,title,category,city,budget,expires_at) values (${q(fresh.id)}, 'Дворец у моря', 'Диваны и кресла', 'Сочи', 999999999, now()+interval '9 days')`);
    const g2 = await start(null);
    await g2.evaluate(() => openSellerIntroV72());
    await until(g2, s => document.querySelectorAll(s + ' strong').length === 3, WIN);
    const tiles = await g2.evaluate(s => [...document.querySelectorAll(s + ' > div')].map(x => x.innerText.replace(/\s+/g, ' ').trim()), WIN);
    check('окно: желания, города и обычный бюджет вместо суммы', tiles.length === 3 && /^\d+ открыт/.test(tiles[0]) && /^4 города$/.test(tiles[1]) && /^до 1[78] 000 ₽ обычный бюджет$/.test(tiles[2]), tiles);
    for (const width of [320, 390]) {
      await g2.setViewportSize({ width, height: 844 });
      const fit = await g2.evaluate(s => [...document.querySelectorAll(s + ' strong')].every(x => { const r = document.createRange(); r.selectNodeContents(x); return r.getClientRects().length === 1 && x.scrollWidth <= x.clientWidth; }), WIN);
      check(`${width} px: число и ₽ на одной строке`, fit); await shot(g2, 'intro-' + width);
    }
    await g2.evaluate(() => { closeModal(); navigate('sellers'); });
    await until(g2, s => { const n = document.querySelector(s); return n && !n.hidden && !!n.textContent; }, STATS);
    const line = await text(g2, STATS), nums = s => (s.match(/\d[\d ]*/g) || []).map(x => x.trim()).join('|');
    check('страница называет те же числа, что и окно', nums(line) === nums(tiles.join(' · ')) && !/общий бюджет/.test(line), [line, tiles]);
    await g2.evaluate(() => [...document.querySelectorAll('[data-s-cat-v100]')].find(x => x.dataset.sCatV100 === 'Спорт').click());
    check('по категории «Спорт» — своя сводка: 81 желание, 3 города', await until(g2, s => /^81.открытое.желание · 3.города · обычный бюджет — до.1[78].000.₽$/.test(document.querySelector(s).textContent), STATS), await text(g2, STATS));
    await g2.evaluate(() => [...document.querySelectorAll('[data-s-cat-v100]')].find(x => x.dataset.sCatV100 === 'Мебель').click());
    check('в категории желаний мало — чисел нет', await until(g2, s => document.querySelector(s).hidden, STATS), await text(g2, STATS));
    await shot(g2, 'sellers-390');

    check('ошибок страницы нет', all.every(x => !x.pageErrors.length), all.map(x => x.pageErrors));
    if (process.env.SHOTS) for (const colorScheme of ['light', 'dark']) for (const width of [390, 1280]) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: fresh, context: { viewport: { width, height: 900 }, colorScheme } }), p = await st.open(''), tag = `-${width}-${colorScheme}`;
      await p.waitForFunction(() => requestsReadyV138 && !!profile, null, { timeout: 40000 });
      await p.evaluate(id => showRequest(id), bad2); await until(p, s => !!document.querySelector(s), HOLD); await S.settle(p, 5000, 500); await shot(p, 'rejected' + tag);
      await p.evaluate(id => openUserPage(id), buyer.id); await until(p, () => !!document.querySelector('#modal .trust-line-v157')); await S.settle(p, 3000, 300); await shot(p, 'person' + tag);
      await p.evaluate(() => { closeModal(); openSellerIntroV72(); }); await until(p, () => document.querySelectorAll('#modal .seller-stats-v72 strong').length === 3); await S.settle(p, 3000, 300); await shot(p, 'intro' + tag);
      await st.ctx.close();
    }
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
