// Аудит 643–741, группа «Репутация покупателя и желание после модерации» (Chromium, телефон 390 px).
//  п. 644 — продавец видит имя и оценку покупателя, который сам ничего не продавал; гость видит то же, что раньше;
//  п. 654 — страница человека и кабинет: две подписанные стороны, «пока без сделок» — только когда их правда нет.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/buyer_side_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8821), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const until = (p, fn, arg, timeout = 12000) => p.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (p, sel) => p.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/[\s\u00a0]+/g, ' ').trim(), sel);
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/buyer-${name}.png` }); };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch(), all = [];
  const start = async (who, path = '') => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: phone }), p = await st.open(path); all.push(st);
    p.setDefaultTimeout(15000);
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
    deal(buyer, seller, 'Коврик в прихожую ' + n, 4); deal(buyer, seller, 'Штора для ванной ' + n);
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

    console.log('4. Гость');
    const g = await start(null);
    await g.evaluate(id => showRequest(id), open);
    check('гость: имени нет, «Профиль виден после входа»', await until(g, s => /Профиль виден после входа/.test(document.querySelector(s)?.innerText || ''), ROW) && !/Светлана/.test(await text(g, '#modal')), await text(g, ROW));

    check('ошибок страницы нет', all.every(x => !x.pageErrors.length), all.map(x => x.pageErrors));
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
