// Новый аудит, пп. 492 и 505: отзыв о покупателе и статистика продавца.
// Отзыв: без оценки кнопка неактивна, сверху кто и за что, метки уходят в текст, после отправки — оценка вместо кнопки,
// повтор отвечает по-русски. Статистика: пока решённых меньше пяти — «ждут решения», потом доля; строки открывают списки.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8744), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(extra)); } };
(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  const buyer = S.addUser('stat492b'), seller = S.addUser('stat492s');
  S.admin(`update public.profiles set display_name='Марина Белова' where id=${q(buyer.id)}`);
  const wish = title => S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, 'Нужен в хорошем состоянии', 'Электроника', 'Екатеринбург', 30000) returning id`).trim();
  const offer = w => S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(seller.id)}, 25000, 'Новый, гарантия год') returning id`).trim();
  const pick = o => { S.runAs(buyer, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`); return S.admin(`select id from public.deals where offer_id=${q(o)}`).trim(); };
  const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const step = (who, d, name) => S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d, step: name, revision: Number(S.admin(`select revision from hochu_workspace_private.flow where deal_id=${q(d)}`)) } });
  const finish = o => { calm(); const d = pick(o); step(buyer, d, 'agree'); step(seller, d, 'agree'); step(seller, d, 'shipped'); step(buyer, d, 'received'); return d; };
  const done = finish(offer(wish('Велосипед городской')));
  offer(wish('Самокат складной')); offer(wish('Наушники полноразмерные'));
  const open = async () => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }), p = await st.open(); await p.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 0 && !!user, null, { timeout: 30000 }); await S.settle(p, 8000, 600); return { st, p }; };
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 }).then(() => true, () => false);
  const stats = async p => { await p.evaluate(() => openSellerStatistics()); await until(p, () => !!document.querySelector('.stat-big-v164')); return p.evaluate(() => ({ big: document.querySelector('.stat-big-v164').innerText.replace(/\s+/g, ' '), bars: [...document.querySelectorAll('.stat-bars-v164>li')].map(li => li.innerText.replace(/\s+/g, ' ').trim() + ' ' + Math.round(100 * li.querySelector('i').getBoundingClientRect().width / li.querySelector('.stat-line-v164').getBoundingClientRect().width)), rows: [...document.querySelectorAll('.stat-rows-v164>li')].map(li => li.innerText.replace(/\s+/g, ' ').trim()), h: [...document.querySelectorAll('button.stat-row-v164')].map(b => b.getBoundingClientRect().height) })); };
  try {
    let { st, p } = await open();
    /* ---------- отзыв ---------- */
    await p.evaluate(id => openArchivedDeal(id), done);
    await until(p, () => !!document.querySelector('[data-action="deal-review-buyer"]'));
    await p.locator('[data-action="deal-review-buyer"]').click(); await until(p, () => !!document.querySelector('#modal [data-review-v158]'));
    const form = await p.evaluate(() => { const f = document.querySelector('#modal [data-review-v158]'); return { stars: f.querySelectorAll('.stars-v158 input').length, picked: !!f.querySelector('input:checked'), off: f.querySelector('[type=submit]').disabled, head: f.querySelector('.g-deal-thing')?.innerText.replace(/\s+/g, ' '), tags: [...f.querySelectorAll('.g-deal-tags button')].map(b => b.textContent) }; });
    check('п. 492: пять звёзд, ни одна не выбрана, «Опубликовать» неактивна', form.stars === 5 && !form.picked && form.off, form);
    check('сверху — кто и за что', /Велосипед городской/.test(form.head) && /Марина Белова/.test(form.head), form.head);
    check('готовые метки', form.tags.join('|') === 'Быстро отвечает|Без опозданий|Всё как договорились', form.tags);
    await p.locator('#modal .stars-v158 label:has(input[value="4"])').click();
    await p.locator('#modal .g-deal-tags button', { hasText: 'Без опозданий' }).click();
    await p.locator('#modal textarea').fill('Приятно иметь дело');
    await p.locator('#modal [type=submit]').click();
    check('после отправки вместо кнопки — «Ты поставил покупателю 4 ★»', await until(p, () => /Ты поставил покупателю 4 ★/.test(document.querySelector('#modal [data-buyer-review-done]')?.innerText || '') && !document.querySelector('[data-action="deal-review-buyer"]')));
    check('в базе оценка, метка и слова', S.admin(`select rating || '|' || comment from hochu_growth_private.buyer_reviews where deal_id=${q(done)}`).trim() === '4|Без опозданий. Приятно иметь дело');
    /* другое устройство: память пуста — повтор отвечает по-русски и запоминается */
    await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('gimmi-buyer-reviews')).forEach(k => localStorage.removeItem(k)));
    await p.evaluate(id => openArchivedDeal(id), done); await until(p, () => !!document.querySelector('[data-action="deal-review-buyer"]'));
    await p.locator('[data-action="deal-review-buyer"]').click(); await until(p, () => !!document.querySelector('#modal [data-review-v158]'));
    await p.locator('#modal .stars-v158 label:has(input[value="1"])').click(); await p.locator('#modal [type=submit]').click();
    check('повтор: «Отзыв уже оставлен», прежняя оценка цела', await until(p, () => /Отзыв уже оставлен/.test(document.querySelector('.toast')?.innerText || '') && /уже оставлен/.test(document.querySelector('#modal [data-buyer-review-done]')?.innerText || '')) && S.admin(`select rating from hochu_growth_private.buyer_reviews where deal_id=${q(done)}`).trim() === '4');
    /* ---------- статистика ---------- */
    let s = await stats(p);
    check('п. 505: решённых меньше пяти — «2 предложения ждут решения», а не проценты', /^2 предложения ждут решения$/.test(s.big), s);
    check('шкала: отправил 3, выбрали 1, завершил 1 — полосы от числа отправленных', s.bars.join('|') === 'Отправил 3 100|Выбрали 1 33|Завершил 1 33', s.bars);
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();

    for (let i = 1; i <= 4; i++) finish(offer(wish('Лампа настольная ' + i)));
    const deals = S.admin(`select string_agg(id::text, ',') from public.deals where seller_id=${q(seller.id)}`).trim().split(',');
    S.runAs(buyer, `select public.hochu_review_seller_v8(${q(deals[0])}, 4, 'Хорошо')`); S.runAs(buyer, `select public.hochu_review_seller_v8(${q(deals[1])}, 5, 'Отлично')`);
    ({ st, p } = await open());
    s = await stats(p);
    check('решённых пять — крупно доля и «выбрали 5 из 7»', s.big === '71 % выбрали 5 из 7', s.big);
    check('оценка с запятой, строки не ниже 44 px', s.rows.some(r => /Оценка 4,5\d? ★ · 2 отзыва/.test(r)) && s.rows.some(r => /Ждут решения 2/.test(r)) && s.h.length >= 3 && s.h.every(h => h >= 44), s);
    await p.locator('[data-action="stat-offers"]').click();
    check('«Ждут решения» открывает мои предложения', await until(p, () => document.getElementById('activity').classList.contains('active') && activityMode === 'offers' && !document.getElementById('overlay').classList.contains('show')));
    await stats(p); await p.locator('.stat-rows-v164 [data-action="my-seller-page"]').click();
    check('«Оценка» открывает свой профиль с отзывами', await until(p, () => /Хорошо|Отлично/.test(document.getElementById('modal').innerText)));
    check('ошибок страницы нет (второй заход)', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
  } finally { await browser.close(); server.close?.(); }
  console.log(`seller_stats_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
