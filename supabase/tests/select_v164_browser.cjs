// ГИММИ 164.3.75 (аудит, п. 047, 048, 040) на закрытом стенде, Chromium:
//  · выбор продавца — одно окно из карточки, сравнения, комнаты желания и переписки; всё уточнено — одна строка, иначе полная сводка;
//  · условия сделки, не менявшиеся после выбора, подтверждаются сразу; изменённые — через окно с полной сводкой;
//  · старая ссылка на закрытое или просроченное желание — окно с похожими открытыми желаниями.
// Запуск: STAND_DB=gimi_ci node supabase/tests/select_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8734), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = S.q || (t => "'" + String(t).replace(/'/g, "''") + "'");
const calm = () => S.admin('delete from gimi_launch_private.rate_windows');
const wish = (who, title, category = 'Электроника', city = 'Екатеринбург') => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, '', ${q(category)}, ${q(city)}, 70000) returning id`).trim(); };
const CLEAR = 'Условия предложения:\nЕдиница цены: за штуку\nЦена за единицу, ₽: 65000\nКоличество единиц: 1\nПолучение товара: Самовывоз\nПередача или выполнение в течение дней: 2\n\nНовый, гарантия год';
const offer = (who, w, text = CLEAR) => { calm(); return S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(who.id)}, 65000, ${q(text)}) returning id`).trim(); };
const dealOf = w => S.admin(`select id from public.deals where request_id = ${q(w)}`);
const M = '.overlay.show #modal';
const text = page => page.evaluate(() => document.querySelector('.overlay.show #modal')?.innerText.replace(/\s+/g, ' ') || '');
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const loaded = page => until(page, () => /Продавец: Тест/.test(document.querySelector('[data-summary-seller-v122]')?.textContent || ''));
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return m.scrollWidth <= m.clientWidth + 1; });
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const wait = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 150)); } };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('sb' + n), s1 = S.addUser('sa' + n), s2 = S.addUser('sc' + n);
    const w1 = wish(buyer, 'Телефон ' + n), o1 = offer(s1, w1), o1b = offer(s2, w1, 'Есть новый');
    const w2 = wish(buyer, 'Наушники ' + n), o2 = offer(s1, w2);
    const w3 = wish(buyer, 'Планшет ' + n), o3 = offer(s1, w3);
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), page = await st.open('');
    await page.waitForFunction(() => !!user && !!profile);

    console.log('1. Выбор продавца');
    await page.evaluate(id => selectOffer(id), o1);
    await loaded(page);
    let t = await text(page);
    check('всё уточнено: окно «Выбрать продавца?» — сумма и получение одной строкой', /^← ?Выбрать продавца\?/.test(t) && /65\s000 ₽ · самовывоз/.test(t) && /Желание закроется для новых предложений/.test(t), t);
    check('подробности свёрнуты, полная сводка не давит', await page.evaluate(() => { const d = document.querySelector('.summary-all-v164'); return !!d && !d.open && !document.querySelector('.summary-now-v122'); }));
    await shot(page, 'select-line');
    await page.click('.summary-all-v164 > summary');
    check('«Все условия» раскрываются: цена, срок, получение, что дальше', await page.evaluate(() => /Цена/.test(document.querySelector('.summary-all-v164').innerText) && /Что будет дальше/.test(document.querySelector('.summary-all-v164').innerText)));
    check('окно без горизонтальной прокрутки', await fits(page));
    const buttons = () => page.evaluate(() => [...document.querySelectorAll('.overlay.show .summary-actions-v122 .btn')].filter(b => b.offsetParent).map(b => b.innerText.trim()));
    check('два действия: выбрать или уточнить', (await buttons()).join('|') === 'Выбрать продавца|Уточнить в чате', await buttons());
    await page.evaluate(id => { closeModal(); selectOffer(id); }, o1b);
    await loaded(page);
    t = await text(page);
    check('условия не уточнены: полная сводка «Проверь условия перед выбором» и одна строка о неуказанном (п. 746)', /Проверь условия перед выбором/.test(t) && /Продавец не указал: [^.]*способ получения\./.test(t) && !/—/.test(t.split('Продавец не указал')[0].replace('Проверь', '')) && !(await page.evaluate(() => [...document.querySelectorAll('.summary-all-v164 > summary')].some(x => x.textContent === 'Все условия'))), t);
    check('«Спросить» — в самой сводке, второй такой же кнопки нет', (await buttons()).join('|') === 'Выбрать продавца' && /способ получения\. Спросить/.test(t), await buttons());
    check('открытое окно ничего не выбирает', !dealOf(w1));
    await page.evaluate(id => { closeModal(); selectOffer(id); }, o1);
    await loaded(page);
    S.admin(`set session_replication_role = replica; update public.offers set price = 66000, description = replace(description, '65000', '66000') where id = ${q(o1)}`);
    await page.click(M + ' [data-select-confirm-v122]');
    check('цена изменилась, пока окно открыто: выбора нет, показано «было → стало», заголовок просит проверить', await until(page, () => /Условия изменились/.test(document.querySelector('[data-summary-changed-v122]')?.textContent || '')) && !dealOf(w1) && /Проверь условия перед выбором/.test(await text(page)), await text(page));
    await page.click(M + ' [data-select-confirm-v122]');
    check('после проверки выбор проходит, сделка одна', await wait(() => !!dealOf(w1)) && S.admin(`select count(*) from public.deals where request_id = ${q(w1)}`) === '1');
    await until(page, () => /Продавец выбран/.test(document.getElementById('toast')?.innerText || ''));
    /* Из переписки — то же окно, после выбора остаёмся в переписке. */
    await page.evaluate(async id => { await refreshAll(); await openChat(id); }, o2);
    await page.waitForSelector(M + ' #chatMessages');
    await page.evaluate(id => selectOfferFromChat(id), o2);
    await loaded(page);
    check('из переписки — то же короткое окно', /Выбрать продавца\?/.test(await text(page)), await text(page));
    const before = st.log.filter(x => x === 'RPC gimi_selection_v122').length;
    await page.evaluate(() => { const b = document.querySelector('.overlay.show [data-select-confirm-v122]'); b.click(); b.click(); b.click(); });
    check('тройное нажатие: один запрос выбора, переписка снова открыта', await wait(() => !!dealOf(w2)) && await until(page, () => !!document.querySelector('.overlay.show #chatMessages')) && st.log.filter(x => x === 'RPC gimi_selection_v122').length === before + 1, st.log.filter(x => x === 'RPC gimi_selection_v122').length - before);

    console.log('2. Подтверждение условий сделки');
    const d2 = dealOf(w2);
    await page.evaluate(async id => { closeModal(); await refreshAll(); await openDealFlow(id); }, d2);
    await page.waitForSelector('#dealFlowPanel button[data-step="agree"]');
    await page.evaluate(() => { document.querySelector('#dealFlowPanel [data-deal-row="terms"]').open = true; }); // новый аудит, п. 460: условия — в строке «Условия»
    check('условия сделки видны на том же экране', await until(page, () => /66|65\s000/.test(document.querySelector('[data-deal-terms-v122]')?.innerText || '')), await text(page));
    await page.click('#dealFlowPanel button[data-step="agree"]');
    check('условия не менялись: подтверждены одним нажатием, без окна', await wait(() => S.rpc(buyer, 'gimi_deal_terms_v122', { p_action: 'get', p_data: { deal_id: d2 } }).buyer_agreed === true) && await until(page, () => /Условия подтверждены/.test(document.getElementById('toast')?.innerText || '')) && !(await page.evaluate(() => !!document.querySelector('[data-terms-agree-v122]'))));
    /* Условия изменены после выбора — нужно окно. */
    S.rpc(buyer, 'gimi_selection_v122', { p_action: 'select', p_data: { offer_id: o3, expected: S.rpc(buyer, 'gimi_selection_v122', { p_action: 'terms', p_data: { offer_id: o3 } }).version } });
    const d3 = dealOf(w3), terms = S.rpc(s1, 'gimi_deal_terms_v122', { p_action: 'get', p_data: { deal_id: d3 } });
    S.rpc(s1, 'gimi_deal_terms_v122', { p_action: 'propose', p_data: { deal_id: d3, revision: terms.revision, key: crypto.randomUUID(), terms: { unit: 'piece', unit_price: '64000', delivery: 'Самовывоз' }, comment: 'Скидка' } });
    const pending = S.rpc(buyer, 'gimi_deal_terms_v122', { p_action: 'get', p_data: { deal_id: d3 } });
    S.rpc(buyer, 'gimi_deal_terms_v122', { p_action: 'accept', p_data: { deal_id: d3, change_id: pending.pending.id, revision: pending.revision } });
    await page.evaluate(async id => { closeModal(); await refreshAll(); await openDealFlow(id); }, d3);
    await page.waitForSelector('#dealFlowPanel button[data-step="agree"]');
    await page.click('#dealFlowPanel button[data-step="agree"]');
    check('условия менялись: окно «Проверь условия перед подтверждением», само не подтверждается', await until(page, () => /Проверь условия перед подтверждением/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && S.rpc(buyer, 'gimi_deal_terms_v122', { p_action: 'get', p_data: { deal_id: d3 } }).buyer_agreed !== true, await text(page));

    console.log('3. Старая ссылка на желание');
    const other = S.addUser('so' + n);
    const near = wish(other, 'Кресло рядом ' + n, 'Мебель'), far = wish(other, 'Кресло далеко ' + n, 'Мебель', 'Пермь'), third = wish(other, 'Стул ' + n, 'Мебель');
    const old = wish(other, 'Диван секретный ' + n, 'Мебель'), late = wish(other, 'Шкаф просроченный ' + n, 'Мебель'), hidden = wish(other, 'Полка скрытая ' + n, 'Мебель');
    S.admin(`set session_replication_role = replica; update public.requests set status = 'closed' where id = ${q(old)}; update public.requests set expires_at = now() - interval '1 day' where id = ${q(late)}; update public.requests set is_hidden = true where id = ${q(hidden)}`);
    const G = await S.openBrowser(browser, { origin: ORIGIN }), g = await G.open('?wish=' + old);
    check('закрытое: понятный заголовок и похожие желания той же категории, свой город первым', await until(g, () => document.querySelectorAll('.similar-wish-v164').length >= 3) && await g.evaluate(ids => { const rows = [...document.querySelectorAll('.similar-wish-v164')].map(x => x.dataset.id); return rows.at(-1) === ids.far && rows.includes(ids.near) && rows.includes(ids.third) && !rows.includes(ids.old) && !rows.includes(ids.late) && !rows.includes(ids.hidden); }, { near, far, third, old, late, hidden }) && /Желание закрыто/.test(await text(g)), await text(g));
    check('поверх окна нет второго сообщения', !(await g.evaluate(() => (document.getElementById('toast')?.innerText || '').trim())));
    check('название закрытого желания не раскрывается', !/Диван секретный/.test(await g.content()));
    check('окно без горизонтальной прокрутки, строки не ниже 44 px', await fits(g) && await g.evaluate(() => [...document.querySelectorAll('.similar-wish-v164')].every(x => x.getBoundingClientRect().height >= 44)));
    await shot(g, 'gone');
    await g.click(`.similar-wish-v164[data-id="${near}"]`);
    check('похожее желание открывается', await until(g, name => (document.querySelector('.overlay.show #modal')?.innerText || '').includes(name), 'Кресло рядом ' + n));
    const g2 = await G.open('?wish=' + late);
    check('просроченное: «Срок желания истёк»', await until(g2, () => /Срок желания истёк/.test(document.querySelector('.overlay.show #modal')?.innerText || '')), await text(g2));
    const g3 = await G.open('?wish=' + hidden);
    check('скрытое модератором неотличимо от удалённого, похожих нет', await until(g3, () => /Желание недоступно/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && await g3.evaluate(() => !document.querySelector('.similar-wish-v164')), await text(g3));
    check('ошибок страницы нет', !st.pageErrors.length && !G.pageErrors.length, [st.pageErrors, G.pageErrors]);
    await st.ctx.close(); await G.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
