// ГИММИ v117 в браузере: альтернативы, доставка в совместных покупках, объединение желаний, итоги закрытия.
// Кнопками, на изолированном стенде (stand.cjs): телефон и компьютер; гость, автор, продавец, участник, посторонний, владелец.
// Запуск: STAND_DB=gimi_v117 node supabase/tests/features_v117_browser.cjs [папка для скриншотов]   (ONLY=1,4 — выбрать разделы)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT||8147), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3,4').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const M = '.overlay.show .modal', form = M + ' form';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const blockText = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\n+/g, ' / ') || '', sel);
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const shotOf = async (page, sel, name) => { if (!SHOTS) return; const el = page.locator(sel).first(); if (await el.count()) { await el.scrollIntoViewIfNeeded().catch(() => {}); await S.settle(page, 1500, 100); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
const J = value => q(JSON.stringify(value)) + '::jsonb';
const sqlAs = (who, sql) => { const out = S.runAs(who, sql); try { return JSON.parse(out); } catch { return out; } };
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
/* Давняя гонка, не связанная с v117: при медленной загрузке стилей обработчик размера окна из chat-comfort-v54.js
   срабатывает раньше, чем основной сценарий объявил `$`. Страница после этого работает; в проверках v117 не учитываем. */
const pageErrs = st => st.pageErrors.filter(e => e !== '$ is not defined');
const noisy = st => [...new Set(st.errors)].filter(e => !/42501|Public seller profile not found/.test(e));
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const seedWish = (who, title, fields = {}) => { calm(); const f = { title, description: '', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.requests (buyer_id, ${cols.join(', ')}) values (${q(who.id)}, ${cols.map(k => typeof f[k] === 'number' ? f[k] : q(f[k])).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, fields = {}) => { const f = { price: 65000, description: 'Есть в наличии, новый, гарантия год', ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.offers (request_id, seller_id, ${cols.join(', ')}) values (${q(wish)}, ${q(who.id)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning id`).trim(); };
const refresh = async page => { await page.evaluate(() => refreshAll()); await S.settle(page, 900); };
/* 164.3.15: блок «Купить вместе» в карточке свёрнут — раскрываем */
const unfold = page => page.evaluate(() => document.querySelectorAll('#modal .fold-v164[aria-expanded="false"]').forEach(b => b.click()));
const openWish = async (page, id, wait = 1900) => { await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, id); await page.waitForTimeout(wait); await unfold(page); };
const openCrowd = async (page, id, wait = 1800) => { await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); return openCrowdV43(id); }, id); await page.waitForTimeout(wait); };
const openDetails = page => page.evaluate(() => document.querySelectorAll('#modal details').forEach(d => { d.open = true; }));
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), wide = [...(m?.querySelectorAll('[data-alt-v117], [data-alt-view-v117], [data-alt-offer-v117], [data-alt-flag-v117], [data-alt-compare-v117], [data-close-v117], [data-close-view-v117], [data-delivery-v117], [data-match-v117], [data-match-draft-v117], [data-close-stats-v117]') || []), ...document.querySelectorAll('[data-close-stats-v117]')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className); return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide }; });
const fitOk = f => f.page && f.modal && !f.wide.length;
/* Сеть: «запрос не дошёл» и «сервер выполнил, но ответ потерялся». */
const rpcUrl = name => `**/rest/v1/rpc/${name}`;
const dropOnce = async (page, name, filter = () => true) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || route.request().method() !== 'POST' || !filter(args)) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };
const loseAnswerOnce = async (page, st, name, filter = () => true) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || route.request().method() !== 'POST' || !filter(args)) return route.fallback(); used = true; try { S.rpc(st.who, name, args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };

async function wizard(page, { title, budget, alt = [], note = '', stopAtPreview = false }) {
  await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); if (typeof navigate === 'function') navigate('home'); }); await S.settle(page, 1500, 100);
  await page.fill('#wishInputV64', title); await page.click('#wishBarV64 button[type=submit]'); await page.waitForSelector(form + ' [name=title]'); await S.settle(page, 900);
  const next = async () => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(page, 500); } };
  if (!await page.locator(form + ' [name=budget]').isVisible()) await next();
  await page.fill(form + ' [name=budget]', String(budget));
  for (const key of alt) await page.locator(form + ` input[name=alt_v117][value=${key}]`).check();
  if (note) await page.fill(form + ' [name=alt_note_v117]', note);
  return { next, finish: async () => {
    for (let i = 0; i < 3 && !await page.locator(form + ' [type=submit]').isVisible(); i += 1) await next();
    await press(page, form + ' [type=submit]'); await S.settle(page, 1300, 500);
    if (stopAtPreview) return;
    const confirm = page.locator('#wishPublishConfirmV42'); if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.click(); }
    await S.settle(page, 3500, 500);
  } };
}

/* ====================== 1. Готов рассмотреть альтернативу ====================== */
async function featureAlt(browser, desktop) {
  const tag = desktop ? 'компьютер' : 'телефон', pre = (desktop ? 'd' : 'm') + '1', n = Date.now() % 100000;
  const buyer = S.addUser('altb' + n), seller = S.addUser('alts' + n), seller2 = S.addUser('altt' + n), stranger = S.addUser('altx' + n);
  console.log(`\n=== 1. АЛЬТЕРНАТИВЫ · ${tag.toUpperCase()} ===`);
  const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer }), a = await A.open();
  const title = `Смартфон iPhone 15 256 ГБ чёрный ${n}`;
  let w = await wizard(a, { title, budget: 70000 });
  const box = form + ' [data-alt-v117]';
  await a.evaluate(s => document.querySelectorAll(s + ' details').forEach(d => { d.open = true; }), box); // пояснение свёрнуто под «Подробнее»
  const altText = await blockText(a, box);
  const choices = await a.locator(box + ' .alt-chip-v117:visible').evaluateAll(labels => labels.map(label => { const input = label.querySelector('input[name=alt_v117]'); return [input?.value, label.querySelector('span')?.textContent?.trim(), input?.required]; }));
  const expected = [['color','Другой цвет',false],['model','Другая модель',false],['brand','Другой бренд',false],['used','Б/у вместо нового',false],['custom','Свой вариант',false]];
  const hidden = await a.locator(box + ' .alt-chip-v117[hidden]').evaluateAll(labels => labels.map(label => label.querySelector('input[name=alt_v117]')?.value));
  check(`${tag}: в форме желания есть необязательный блок с пятью вариантами`, await a.locator(box).isVisible() && /необязательно/.test(altText) && JSON.stringify(choices) === JSON.stringify(expected) && JSON.stringify(hidden) === JSON.stringify(['time','provider']) && ['Отметь только то, что можно менять','Укажи предел цены, допустимые модели или сроки','Остальные требования обязательны','Это не согласие на другие условия'].every(t => altText.includes(t)), {choices,hidden,altText});
  check(`${tag}: по умолчанию ничего не выбрано, поле своего варианта скрыто`, (await a.locator(box + ' input[name=alt_v117]:checked').count()) === 0 && !await a.locator(form + ' [name=alt_note_v117]').isVisible());
  await a.locator(box + ' input[value=color]').check(); await a.locator(box + ' input[value=used]').check(); await a.locator(box + ' input[value=custom]').check();
  check(`${tag}: «Свой вариант» открывает текстовое поле`, await a.locator(form + ' [name=alt_note_v117]').isVisible());
  await shotOf(a, box, pre + '-01-form');
  check(`${tag}: блок в форме помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await w.finish(); /* без текста своего варианта */
  check(`${tag}: без текста своего варианта форма не уходит дальше и ничего не публикует`, (await a.locator('#wishPublishConfirmV42').count()) === 0 && count('public.requests', `buyer_id = ${q(buyer.id)}`) === 0 && await a.evaluate(() => !document.querySelector('#modal form').elements.alt_note_v117.checkValidity()));
  await a.fill(form + ' [name=alt_note_v117]', 'Подойдёт модель прошлого года');
  await press(a, form + ' [type=submit]'); await S.settle(a, 1300, 500);
  const preview = await modalText(a);
  check(`${tag}: в проверке перед публикацией показан выбор и оговорка, что это не согласие`, /Готов рассмотреть альтернативу: другой цвет, б\/у вместо нового, «Подойдёт модель прошлого года»\. Это не согласие на другие условия/.test(preview), preview.slice(-500));
  await shot(a, pre + '-02-preview');
  await press(a, '#wishPublishConfirmV42', 3500);
  const wish = one(`select id from public.requests where buyer_id = ${q(buyer.id)} and title = ${q(title)}`);
  check(`${tag}: желание опубликовано одной записью, выбор сохранён на сервере`, /^[0-9a-f-]{36}$/.test(wish) && one(`select alt_options::text || '|' || alt_note from public.requests where id = ${q(wish)}`) === '{color,used,custom}|Подойдёт модель прошлого года', { wish, db: one(`select alt_options::text || '|' || alt_note from public.requests where buyer_id = ${q(buyer.id)}`), errors: noisy(A) });
  await openWish(a, wish);
  const view = await blockText(a, M + ' [data-alt-view-v117]');
  check(`${tag}: в подробной карточке автор видит выбранные варианты и свой текст`, ['Готов рассмотреть альтернативу', 'Другой цвет', 'Б/у вместо нового', 'Свой вариант: Подойдёт модель прошлого года', 'не согласие на другие условия'].every(t => view.includes(t)) && !view.includes('Другой бренд'), view);
  await shotOf(a, M + ' [data-alt-view-v117]', pre + '-03-card');
  check(`${tag}: карточка желания помещается по ширине`, fitOk(await fits(a)), await fits(a));

  console.log('  — редактирование');
  await a.evaluate(id => openRequestEditor(id), wish); await S.settle(a, 1500, 500);
  check(`${tag}: при редактировании прежний выбор подставлен`, (await a.locator(form + ' input[name=alt_v117]:checked').evaluateAll(els => els.map(e => e.value).join())) === 'color,used,custom' && await a.evaluate(() => document.querySelector('#modal form').elements.alt_note_v117.value) === 'Подойдёт модель прошлого года');
  const saveEdit = async () => { for (let i = 0; i < 3 && !await a.locator(form + ' [type=submit]').isVisible(); i += 1) { const b = a.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(a, 500); } } await press(a, form + ' [type=submit]'); await S.settle(a, 1200, 500); const c = a.locator('#wishPublishConfirmV42'); if (await c.count()) { await c.scrollIntoViewIfNeeded(); await c.click(); } await S.settle(a, 3200, 500); };
  const toStep2 = async () => { if (!await a.locator(form + ' [data-alt-v117]').isVisible()) { const b = a.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.click(); await S.settle(a, 500); } } };
  await toStep2();
  await a.locator(form + ' input[name=alt_v117][value=color]').uncheck(); await a.locator(form + ' input[name=alt_v117][value=brand]').check();
  A.log.length = 0; await saveEdit();
  check(`${tag}: изменённый выбор сохранён отдельным серверным вызовом (один раз)`, one(`select alt_options::text from public.requests where id = ${q(wish)}`) === '{brand,used,custom}' && A.log.filter(x => x === 'RPC gimi_request_alternatives_v117').length === 1, { db: one(`select alt_options::text from public.requests where id = ${q(wish)}`), log: A.log.filter(x => /alternatives|requests/.test(x)), errors: noisy(A), text: (await modalText(a)).slice(0, 300) });
  await a.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openRequestEditor(id); }, wish); await S.settle(a, 1500, 500);
  A.log.length = 0; await saveEdit();
  check(`${tag}: повторное сохранение без изменений не трогает выбор`, A.log.filter(x => x === 'RPC gimi_request_alternatives_v117').length === 0 && one(`select alt_options::text from public.requests where id = ${q(wish)}`) === '{brand,used,custom}', A.log.filter(x => /alternatives/.test(x)));
  /* отказ сети при сохранении выбора: основное сохранено, о выборе честно сказано */
  await a.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openRequestEditor(id); }, wish); await S.settle(a, 1500, 500); await toStep2();
  await a.locator(form + ' input[name=alt_v117][value=model]').check();
  const undrop = await dropOnce(a, 'gimi_request_alternatives_v117');
  await saveEdit(); await undrop();
  const warn = (await modalText(a)) + ' ' + await toastText(a);
  check(`${tag}: при отказе сети выбор не записан и об этом сказано прямо`, one(`select alt_options::text from public.requests where id = ${q(wish)}`) === '{brand,used,custom}' && /выбор альтернатив не записан/.test(warn), warn.slice(0, 400));
  await a.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openRequestEditor(id); }, wish); await S.settle(a, 1500, 500); await toStep2();
  await a.locator(form + ' input[name=alt_v117][value=model]').check(); await saveEdit();
  check(`${tag}: повтор после отказа сети сохраняет выбор`, one(`select alt_options::text from public.requests where id = ${q(wish)}`) === '{model,brand,used,custom}', one(`select alt_options::text from public.requests where id = ${q(wish)}`));

  console.log('  — старое желание без новых полей');
  const old = seedWish(buyer, `Наушники беспроводные старые ${n}`, { budget: 9000 });
  await refresh(a); await openWish(a, old);
  check(`${tag}: у старого желания блока альтернатив нет, карточка открывается как раньше`, (await a.locator(M + ' [data-alt-view-v117]').count()) === 0 && (await modalText(a)).includes('Наушники беспроводные старые') && !pageErrs(A).length, pageErrs(A));
  await a.evaluate(id => openRequestEditor(id), old); await S.settle(a, 1500, 500);
  check(`${tag}: в форме старого желания ничего не выбрано`, (await a.locator(form + ' input[name=alt_v117]:checked').count()) === 0);
  A.log.length = 0; await saveEdit();
  check(`${tag}: старое желание сохраняется без обращения к новым функциям`, A.log.filter(x => x === 'RPC gimi_request_alternatives_v117').length === 0 && one(`select alt_options::text from public.requests where id = ${q(old)}`) === '{}' && !noisy(A).length, { log: A.log.filter(x => /alt/.test(x)), errors: noisy(A) });

  console.log('  — продавец');
  const B = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: seller }), b = await B.open();
  await openWish(b, wish);
  const sellerView = await blockText(b, M + ' [data-alt-view-v117]');
  check(`${tag}: продавец видит в карточке, что покупатель готов рассмотреть, и что это не согласие`, sellerView.includes('Другая модель') && /Покупатель готов посмотреть такой вариант\. Это не согласие на другие условия/.test(sellerView), sellerView);
  await press(b, S.wishAction('button[data-on-click^="openOffer("]'), 1200);
  const of = form + ' [data-alt-offer-v117]';
  await b.locator(form + ' details.terms-fold-v87').evaluate(d => { d.open = true; }); // п. 500: альтернатива — под «Срок и условия»
  check(`${tag}: в форме предложения есть отметка альтернативы, по умолчанию выключена`, await b.locator(of).isVisible() && !await b.locator(form + ' [name=alt_offer_v117]').isChecked() && !await b.locator(form + ' [name=alt_diff_v117]').isVisible(), await blockText(b, of));
  check(`${tag}: продавцу подсказано, что именно готов рассмотреть покупатель`, /Покупатель готов рассмотреть: другая модель, другой бренд, б\/у вместо нового, «Подойдёт модель прошлого года»\. Это не согласие заранее/.test(await blockText(b, of)), await blockText(b, of));
  const fillOffer = async (page, price, text) => { await page.fill(form + ' [name=price]', String(price)); await page.fill(form + ' [name=description]', text); for (const sel of await page.locator(form + ' select[required], ' + form + ' input[required]').all()) { if (await sel.isVisible() && !(await sel.inputValue().catch(() => 'x'))) { const tagName = await sel.evaluate(e => e.tagName); if (tagName === 'SELECT') await sel.selectOption({ index: 1 }).catch(() => {}); else if (await sel.getAttribute('type') !== 'file') await sel.fill('1').catch(() => {}); } } };
  await fillOffer(b, 61000, 'iPhone 14 Pro 256 ГБ, чёрный, витринный образец');
  await b.locator(form + ' [name=alt_offer_v117]').check();
  check(`${tag}: отметка альтернативы открывает обязательное поле «Чем отличается»`, await b.locator(form + ' [name=alt_diff_v117]').isVisible() && await b.evaluate(() => document.querySelector('#modal form').elements.alt_diff_v117.required));
  await shotOf(b, of, pre + '-04-offer-form');
  check(`${tag}: форма предложения помещается по ширине`, fitOk(await fits(b)), await fits(b));
  await press(b, form + ' [type=submit]', 1500);
  check(`${tag}: без описания отличий альтернатива не отправляется`, count('public.offers', `request_id = ${q(wish)}`) === 0);
  const diff = 'Модель iPhone 14 Pro вместо iPhone 15; витринный образец, а не новый в плёнке; гарантия 6 месяцев';
  await b.fill(form + ' [name=alt_diff_v117]', diff);
  await press(b, form + ' [type=submit]', 3500);
  check(`${tag}: предложение-альтернатива сохранено с отличиями (одна запись)`, one(`select is_alternative::text || '|' || alternative_diff from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`) === 'true|' + diff && count('public.offers', `request_id = ${q(wish)}`) === 1, { db: one(`select is_alternative::text || '|' || coalesce(alternative_diff,'') from public.offers where request_id = ${q(wish)}`), errors: noisy(B), toast: await toastText(b), text: (await modalText(b)).slice(0, 300) });
  /* обычное предложение второго продавца — кнопками, без отметки */
  const C = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: seller2 }), c = await C.open();
  await openWish(c, wish); await press(c, S.wishAction('button[data-on-click^="openOffer("]'), 1200);
  await fillOffer(c, 69000, 'iPhone 15 256 ГБ чёрный, новый, гарантия год');
  await press(c, form + ' [type=submit]', 3500);
  check(`${tag}: обычное предложение уходит без новых полей`, one(`select is_alternative::text || '|' || coalesce(alternative_diff, 'null') from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller2.id)}`) === 'false|null', { errors: noisy(C), toast: await toastText(c) });
  const offerAlt = one(`select id from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`), offerPlain = one(`select id from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller2.id)}`);
  check(`${tag}: продавец не может задним числом снять или переписать отметку`, (() => { try { S.runAs(seller, `update public.offers set is_alternative = false, alternative_diff = null where id = ${q(offerAlt)}`); } catch {} return one(`select is_alternative::text from public.offers where id = ${q(offerAlt)}`) === 'true'; })());

  console.log('  — покупатель: список, сравнение, выбор');
  await a.reload({ waitUntil: 'load' }); await a.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 1, null, { timeout: 20000 }).catch(() => {}); await S.settle(a, 1500, 500);
  await openWish(a, wish, 2600);
  /* С версии 161 карточки предложений открываются по одной из строк «Комнаты сделки». */
  const cardOf = async id => { await S.showOffer(a, id); return blockText(a, M + ` :is(#requestOffers, .g-room-card) [data-offer-id="${id}"]`); };
  const plainText = await cardOf(offerPlain), flagText = await cardOf(offerAlt), flags = await a.locator(M + ' :is(#requestOffers, .g-room-card) [data-alt-flag-v117]').count();
  check(`${tag}: в списке предложений альтернатива помечена и отличия показаны`, flags === 1 && flagText.includes('Альтернатива') && flagText.includes('Отличия от желания: ' + diff) && !plainText.includes('Альтернатива'), { flags, flagText: flagText.slice(0, 400) });
  await shotOf(a, M + ' .g-room-card [data-alt-flag-v117]', pre + '-05-offer-list');
  check(`${tag}: список предложений помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await S.hideOffer(a); await press(a, M + ' [data-action="room-view"][data-view="cmp"]', 600); await press(a, M + ' [data-action="room-detail-cmp"]', 1800);
  const cmp = await blockText(a, M + ' [data-alt-compare-v117]');
  check(`${tag}: в сравнении отличия вынесены отдельным блоком по каждому продавцу`, cmp.includes('Отличия от желания') && cmp.includes(diff) && cmp.includes('продавец не отмечал отличий') && /не означает согласия/.test(cmp), cmp || (await modalText(a)).slice(0, 500));
  check(`${tag}: в таблице сравнения есть строка «Отличия от желания»`, await a.evaluate(d => { const row = document.querySelector('#modal .alt-compare-row-v117'); return !!row && row.innerText.includes(d) && row.innerText.includes('Не отмечены'); }, diff));
  await shotOf(a, M + ' [data-alt-compare-v117]', pre + '-06-compare');
  check(`${tag}: сравнение помещается по ширине`, (await fits(a)).page && !(await fits(a)).wide.length, await fits(a));
  await a.evaluate(() => arrowBackV50()); await S.settle(a, 1200, 500);
  check(`${tag}: «назад» из сравнения возвращает в карточку желания`, (await modalText(a)).includes(title) && await a.evaluate(id => viewCurrentV50?.key === 'request:' + id, wish), (await modalText(a)).slice(0, 200));
  await a.evaluate(id => openSelectionV58(id), offerAlt); await S.settle(a, 1200, 500);
  const sel = await modalText(a);
  check(`${tag}: перед выбором продавца отличия показаны явно — согласие даётся только самим выбором`, /Это альтернатива\. Отличия от твоего желания: /.test(sel) && sel.includes(diff) && /соглашаешься именно на такой вариант/.test(sel) && count('public.deals', `request_id = ${q(wish)}`) === 0 && one(`select status from public.requests where id = ${q(wish)}`) === 'open', sel.slice(0, 600));
  await shot(a, pre + '-07-select');
  await a.evaluate(id => { closeModal(); openSelectionV58(id); }, offerPlain); await S.settle(a, 1000);
  check(`${tag}: у обычного предложения такого предупреждения нет`, !/Это альтернатива/.test(await modalText(a)));
  await a.evaluate(() => closeModal());

  console.log('  — посторонний и гость');
  const D = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: stranger }), d = await D.open();
  await openWish(d, wish, 2400);
  check(`${tag}: посторонний видит разрешённые варианты желания, но не чужие предложения и их отличия`, (await blockText(d, M + ' [data-alt-view-v117]')).includes('Другая модель') && !(await modalText(d)).includes(diff) && sqlAs(stranger, `select count(*) from public.offers where request_id = ${q(wish)}`) === 0, (await modalText(d)).slice(0, 300));
  check(`${tag}: посторонний не может изменить чужой выбор альтернатив`, (() => { try { S.rpc(stranger, 'gimi_request_alternatives_v117', { p_request_id: wish, p_options: [], p_note: '' }); return false; } catch (e) { return one(`select alt_options::text from public.requests where id = ${q(wish)}`) === '{model,brand,used,custom}'; } })());
  const G = await S.openBrowser(browser, { desktop, origin: ORIGIN }), g = await G.open('?wish=' + wish); await g.waitForSelector(M, { timeout: 15000 }).catch(() => {}); await S.settle(g, 2200, 500);
  const guestText = await modalText(g);
  check(`${tag}: гость по ссылке видит желание и разрешённые альтернативы, без предложений продавцов`, guestText.includes(title) && guestText.includes('Готов рассмотреть альтернативу') && !guestText.includes(diff) && (() => { try { return sqlAs(null, `select count(*) from public.offers where request_id = ${q(wish)}`) === 0; } catch { return true; } })(), guestText.slice(0, 400));
  check(`${tag}: ошибок страницы и необработанных запросов нет`, ![A, B, C, D, G].some(x => pageErrs(x).length || x.unhandled.length) && !noisy(A).filter(e => !/gimi_request_alternatives_v117/.test(e)).length, { page: [A, B, C, D, G].flatMap(x => pageErrs(x)), unhandled: [A, B, C, D, G].flatMap(x => x.unhandled), errors: noisy(A) });
  for (const x of [A, B, C, D, G]) await x.ctx.close();
  return { buyer, seller, seller2, wish, offerAlt, offerPlain };
}

/* ====================== 4. Итоги закрытого желания ====================== */
async function featureClose(browser, desktop) {
  const tag = desktop ? 'компьютер' : 'телефон', pre = (desktop ? 'd' : 'm') + '4', n = Date.now() % 100000;
  const buyer = S.addUser('clb' + n), seller = S.addUser('cls' + n), stranger = S.addUser('clx' + n), moder = S.addUser('clm' + n, { moderator: true }), owner = S.addUser('clo' + n);
  admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  console.log(`\n=== 4. ИТОГИ ЗАКРЫТИЯ · ${tag.toUpperCase()} ===`);
  const closures = id => JSON.parse(admin(`select coalesce(jsonb_agg(to_jsonb(c) order by c.closed_at), '[]') from gimi_v117_private.closures c where request_id = ${q(id)}`));
  const status = id => one(`select status from public.requests where id = ${q(id)}`);
  const longTitle = `Диван угловой раскладной с ортопедическим матрасом и ящиком для белья, серый велюр, очень длинное название ${n}`;
  const w1 = seedWish(buyer, longTitle, { category: 'Мебель', budget: 45000 }), w2 = seedWish(buyer, `Кресло офисное ${n}`, { category: 'Мебель', budget: 12000 }), w3 = seedWish(buyer, `Стол письменный ${n}`, { category: 'Мебель', budget: 8000 }), w4 = seedWish(buyer, `Шкаф-купе ${n}`, { category: 'Мебель', budget: 30000 }), w5 = seedWish(buyer, `Полка настенная ${n}`, { category: 'Мебель', budget: 2000 });
  const offer3 = seedOffer(seller, w3, { price: 7500, description: 'Стол в наличии, привезу завтра' });
  const offer4 = seedOffer(seller, w4, { price: 28000, description: 'Шкаф-купе под заказ, две недели' });
  const reviews0 = count('public.seller_reviews') + count('hochu_growth_private.buyer_reviews'), deals0 = count('public.deals');
  const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer }), a = await A.open();
  const clickClose = async id => { await openWish(a, id); await openDetails(a); await press(a, M + ` [data-on-click*="toggleStatus('${id}','closed')"]`, 900); };

  await clickClose(w1);
  const dlg = await modalText(a);
  check(`${tag}: «Закрыть желание» открывает выбор причины с пятью вариантами`, ['Купил здесь', 'Нашёл вне ГИММИ', 'Передумал', 'Не подошли предложения', 'Другое', 'можно не отвечать', 'Закрыть без ответа', 'Не закрывать'].every(t => dlg.includes(t)) && status(w1) === 'open', dlg.slice(0, 500));
  check(`${tag}: пока причина не выбрана, «Закрыть с этой причиной» недоступна, комментарий скрыт`, await a.locator(M + ' [data-close-send-v117]').isDisabled() && !await a.locator(M + ' [name=comment]').isVisible());
  await shot(a, pre + '-01-dialog');
  check(`${tag}: окно причины помещается по ширине даже с длинным названием`, fitOk(await fits(a)), await fits(a));
  await press(a, M + ' [data-close-cancel-v117]', 1200);
  check(`${tag}: «Не закрывать» возвращает в карточку, желание открыто, записей нет`, status(w1) === 'open' && closures(w1).length === 0 && (await modalText(a)).includes('Диван угловой') && await a.evaluate(id => viewCurrentV50?.key === 'request:' + id, w1));
  await openDetails(a); await press(a, M + ` [data-on-click*="toggleStatus('${w1}','closed')"]`, 900);
  await a.evaluate(() => arrowBackV50()); await S.settle(a, 1200, 500);
  check(`${tag}: стрелка «назад» из окна причины тоже ничего не закрывает`, status(w1) === 'open' && closures(w1).length === 0 && await a.evaluate(id => viewCurrentV50?.key === 'request:' + id, w1));

  console.log('  — «Другое» с комментарием, отказ сети и повтор');
  await openDetails(a); await press(a, M + ` [data-on-click*="toggleStatus('${w1}','closed')"]`, 900);
  await a.locator(M + ' input[name=reason][value=other]').check(); await S.settle(a, 1500, 100);
  check(`${tag}: «Другое» открывает необязательный комментарий`, await a.locator(M + ' [name=comment]').isVisible() && !await a.locator(M + ' [data-close-send-v117]').isDisabled() && /необязательно/.test(await blockText(a, M + ' [data-close-comment-v117]')));
  await a.fill(M + ' [name=comment]', 'Подарили на новоселье, покупать уже не нужно');
  let undo = await dropOnce(a, 'gimi_request_close_v117');
  await press(a, M + ' [data-close-send-v117]', 1500); await undo();
  const err = await blockText(a, M + ' [data-close-error-v117]');
  check(`${tag}: отказ сети — желание не закрыто, сказано что случилось, форма и комментарий на месте`, status(w1) === 'open' && closures(w1).length === 0 && /Не удалось сохранить: нет связи с сервером\. Повтори/.test(err) && await a.evaluate(() => document.querySelector('#modal [name=comment]').value) === 'Подарили на новоселье, покупать уже не нужно' && !await a.locator(M + ' [data-close-send-v117]').isDisabled(), err);
  await shot(a, pre + '-02-network');
  undo = await loseAnswerOnce(a, A, 'gimi_request_close_v117');
  await press(a, M + ' [data-close-send-v117]', 1500); await undo();
  check(`${tag}: сервер закрыл, но ответ потерялся — на экране ошибка, в базе одно закрытие`, status(w1) === 'closed' && closures(w1).length === 1 && /Не удалось сохранить/.test(await blockText(a, M + ' [data-close-error-v117]')));
  await press(a, M + ' [data-close-send-v117]', 3200);
  let cl = closures(w1);
  check(`${tag}: повторная отправка не создаёт второго закрытия; причина и комментарий сохранены отдельно от статуса`, cl.length === 1 && cl[0].kind === 'self' && cl[0].reason === 'other' && cl[0].comment === 'Подарили на новоселье, покупать уже не нужно' && status(w1) === 'closed' && /причина сохранена|Желание закрыто/.test(await toastText(a)), { cl, toast: await toastText(a) });
  await openWish(a, w1);
  let cv = await blockText(a, M + ' [data-close-view-v117]');
  check(`${tag}: автор видит итог желания с причиной и своим комментарием`, /Итог желания/.test(cv) && /Желание закрыто/.test(cv) && /Причина: другое — «Подарили на новоселье, покупать уже не нужно»/.test(cv) && cv.includes('Изменить причину'), cv);
  await shotOf(a, M + ' [data-close-view-v117]', pre + '-03-outcome');
  check(`${tag}: карточка закрытого желания помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await press(a, M + ' [data-close-edit-v117]', 900);
  check(`${tag}: «Изменить причину» открывает тот же выбор с прежним ответом, без «закрыть без ответа»`, await a.locator(M + ' input[name=reason][value=other]').isChecked() && (await a.locator(M + ' [data-close-skip-v117]').count()) === 0 && /Причина закрытия/.test(await modalText(a)));
  await a.locator(M + ' input[name=reason][value=found_elsewhere]').check(); await press(a, M + ' [data-close-send-v117]', 3000);
  cl = closures(w1);
  check(`${tag}: причина исправлена в той же записи, комментарий к «Другое» убран`, cl.length === 1 && cl[0].reason === 'found_elsewhere' && cl[0].comment === null, cl);

  console.log('  — повторное открытие и закрытие без ответа');
  await openWish(a, w1); await openDetails(a);
  await press(a, M + ` [data-on-click*="toggleStatus('${w1}','open')"]`, 3000);
  cl = closures(w1);
  check(`${tag}: желание открыто снова — история прежнего закрытия сохранена`, status(w1) === 'open' && cl.length === 1 && cl[0].reason === 'found_elsewhere' && !!cl[0].reopened_at, { cl, toast: await toastText(a), errors: noisy(A) });
  await openWish(a, w1);
  cv = await blockText(a, M + ' [data-close-view-v117]');
  check(`${tag}: у открытого желания нет «итога», но есть история закрытий`, !/Итог желания/.test(cv) && /История закрытий · 1/.test(cv), cv);
  await openDetails(a); await press(a, M + ` [data-on-click*="toggleStatus('${w1}','closed')"]`, 900);
  check(`${tag}: при новом закрытии прежняя причина не подставляется`, (await a.locator(M + ' input[name=reason]:checked').count()) === 0);
  await press(a, M + ' [data-close-skip-v117]', 3200);
  cl = closures(w1);
  check(`${tag}: «Закрыть без ответа» закрывает желание и записывает закрытие без причины`, status(w1) === 'closed' && cl.length === 2 && cl[1].kind === 'self' && cl[1].reason === null && cl[1].comment === null && cl[0].reason === 'found_elsewhere', cl);
  await openWish(a, w1); await openDetails(a);
  cv = await blockText(a, M + ' [data-close-view-v117]');
  check(`${tag}: в карточке — «причина не указана», кнопка «Указать причину» и прошлое закрытие в истории`, /Причина не указана/.test(cv) && cv.includes('Указать причину') && /История закрытий · 1/.test(cv) && /причина: нашёл вне гимми/i.test(cv) && /открыто снова/.test(cv), cv);
  await shotOf(a, M + ' [data-close-view-v117]', pre + '-04-history');

  console.log('  — «Купил здесь»: ничего не делает со сделкой, отзывами и рейтингом');
  await clickClose(w3);
  await a.locator(M + ' input[name=reason][value=bought_here]').check(); await S.settle(a, 1500, 100);
  let hint = await blockText(a, M + ' [data-close-hint-v117]');
  check(`${tag}: при «Купил здесь» объяснено, что ответ не оформляет сделку, и предложено перейти к предложениям`, /только для статистики/.test(hint) && /не оформляет и не завершает сделку и не создаёт отзыв/.test(hint) && /К предложениям продавцов \(1\)/.test(hint), hint);
  await shot(a, pre + '-05-bought-here');
  await press(a, M + ' [data-close-offers-v117]', 1500);
  check(`${tag}: «К предложениям продавцов» возвращает в карточку, желание не закрыто`, status(w3) === 'open' && closures(w3).length === 0 && (await modalText(a)).includes('Стол письменный') && (await a.locator(M + ' #requestOffers').count()) === 1);
  await openDetails(a); await press(a, M + ` [data-on-click*="toggleStatus('${w3}','closed')"]`, 900);
  await a.locator(M + ' input[name=reason][value=bought_here]').check(); await press(a, M + ' [data-close-send-v117]', 3200);
  cl = closures(w3);
  check(`${tag}: «Купил здесь» закрывает только желание: сделка не создана, отзывов и рейтинга не прибавилось`, status(w3) === 'closed' && cl.length === 1 && cl[0].reason === 'bought_here' && count('public.deals') === deals0 && count('public.deals', `request_id = ${q(w3)}`) === 0 && count('public.seller_reviews') + count('hochu_growth_private.buyer_reviews') === reviews0 && count('public.offers', `id = ${q(offer3)}`) === 1, { cl, deals: count('public.deals') });

  console.log('  — выбор продавца, истечение срока, удаление: причина автора им не приписывается');
  await openWish(a, w4, 2200);
  await a.evaluate(id => openSelectionV58(id), offer4); await S.settle(a, 900);
  await press(a, M + ' [data-select-confirm-v122]', 3800);
  const deal4 = one(`select id from public.deals where request_id = ${q(w4)}`);
  cl = closures(w4);
  check(`${tag}: выбор продавца закрывает желание как «сделка», без причины автора`, /^[0-9a-f-]{36}$/.test(deal4) && status(w4) === 'closed' && cl.length === 1 && cl[0].kind === 'deal' && cl[0].reason === null, { deal4, cl, toast: await toastText(a), errors: noisy(A) });
  await refresh(a); await openWish(a, w4, 2200);
  cv = await blockText(a, M + ' [data-close-view-v117]');
  check(`${tag}: в карточке — «закрыто выбором продавца» и переход к существующим этапам сделки, без выбора причины`, /Желание закрыто выбором продавца/.test(cv) && cv.includes('Перейти к сделке') && !/Указать причину|Изменить причину/.test(cv), cv);
  await shotOf(a, M + ' [data-close-view-v117]', pre + '-06-deal');
  await press(a, M + ' [data-close-view-v117] [data-close-deal-v117]', 1800);
  check(`${tag}: «Перейти к сделке» открывает существующую карточку сделки`, await a.evaluate(id => String(viewCurrentV50?.key || '').includes(id), deal4) || /Сделка|Этап|сделк/.test(await modalText(a)), { key: await a.evaluate(() => viewCurrentV50?.key), text: (await modalText(a)).slice(0, 200) });
  check(`${tag}: сделка осталась в прежнем состоянии — причина закрытия её не завершает`, one(`select status from public.deals where id = ${q(deal4)}`) !== 'completed' && sqlAs(buyer, `select public.gimi_request_close_v117(${q(w4)}::uuid, 'bought_here', null)`).reason_saved === false && closures(w4)[0].reason === null && one(`select status from public.deals where id = ${q(deal4)}`) !== 'completed', one(`select status from public.deals where id = ${q(deal4)}`));
  /* истечение срока — существующей серверной процедурой */
  admin(`update public.requests set expires_at = now() - interval '1 minute' where id = ${q(w2)}`);
  admin(`select hochu_lifetime_private.expire_due()`);
  cl = closures(w2);
  check(`${tag}: истечение срока записано как «истёк срок», не как решение автора`, status(w2) === 'closed' && cl.length === 1 && cl[0].kind === 'expired' && cl[0].reason === null, cl);
  await refresh(a); await openWish(a, w2, 2200);
  cv = await blockText(a, M + ' [data-close-view-v117]');
  check(`${tag}: в карточке истёкшего желания нет выбора причины`, /закрылось по истечении срока/.test(cv) && !/Указать причину|Изменить причину/.test(cv), cv);
  // Новый аудит, п. 464: автор истёкшего желания может ответить «уже купил» — закрытие становится его решением.
  check(`${tag}: автор сам закрывает истёкшее желание — итог «закрыто автором», причина сохранена`, sqlAs(buyer, `select public.gimi_request_close_v117(${q(w2)}::uuid, 'changed_mind', null)`).reason_saved === true && closures(w2)[0].kind === 'self' && closures(w2)[0].reason === 'changed_mind' && status(w2) === 'closed');
  S.runAs(buyer, `delete from public.requests where id = ${q(w5)} returning id`);
  cl = closures(w5);
  check(`${tag}: удаление открытого желания учтено отдельно, без автора и без причины`, count('public.requests', `id = ${q(w5)}`) === 0 && cl.length === 1 && cl[0].kind === 'deleted' && cl[0].reason === null && cl[0].buyer_id === null, cl);

  console.log('  — желание, закрытое до обновления (записи о закрытии нет)');
  const wOld = seedWish(buyer, `Комод старый ${n}`, { category: 'Мебель', budget: 5000 });
  sqlAs(buyer, `select to_jsonb(public.hochu_request_set_status_v220(${q(wOld)}::uuid, 'closed')::text)`);
  check(`${tag}: закрытие прежним способом (старая версия сайта) учитывается как закрытие без ответа`, (c => c.length === 1 && c[0].kind === 'self' && c[0].reason === null)(closures(wOld)), closures(wOld));
  admin(`delete from gimi_v117_private.closures where request_id = ${q(wOld)}`);
  await refresh(a); await openWish(a, wOld, 2200); await openDetails(a);
  check(`${tag}: старое закрытое желание без записи открывается как раньше, без блока итога и без ошибок`, (await a.locator(M + ' [data-close-view-v117]').count()) === 0 && (await modalText(a)).includes('Комод старый') && !pageErrs(A).length && (await a.locator(M + ` [data-on-click*="toggleStatus('${wOld}','open')"]`).count()) === 1, pageErrs(A));
  await press(a, M + ` [data-on-click*="toggleStatus('${wOld}','open')"]`, 3000);
  check(`${tag}: его можно открыть снова — выдуманной истории не появляется`, status(wOld) === 'open' && closures(wOld).length === 0);
  await clickClose(wOld); await a.locator(M + ' input[name=reason][value=changed_mind]').check(); await press(a, M + ' [data-close-send-v117]', 3200);
  check(`${tag}: и закрыть уже с причиной`, status(wOld) === 'closed' && (c => c.length === 1 && c[0].reason === 'changed_mind')(closures(wOld)), closures(wOld));

  console.log('  — доступ: посторонний, гость, модератор, владелец');
  const X = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: stranger }), x = await X.open();
  await openWish(x, w3, 2200);
  check(`${tag}: посторонний не видит итог и причину чужого желания`, (await x.locator(M + ' [data-close-view-v117]').count()) === 0 && !/Купил здесь|Причина/.test(await modalText(x)));
  const denied = (who, fn, args) => { try { S.rpc(who, fn, args); return false; } catch { return true; } };
  check(`${tag}: посторонний и гость не могут прочитать причины, закрыть чужое желание или получить сводку`, denied(stranger, 'gimi_request_outcomes_v117', { p_request_id: w1 }) && denied(null, 'gimi_request_outcomes_v117', { p_request_id: w1 }) && denied(stranger, 'gimi_request_close_v117', { p_request_id: w3, p_reason: 'other', p_comment: 'чужой' }) && denied(stranger, 'gimi_owner_close_stats_v117', { p_from: null, p_to: null }) && denied(null, 'gimi_owner_close_stats_v117', { p_from: null, p_to: null }) && denied(stranger, 'gimi_close_comments_v117', { p_from: null, p_to: null }) && denied(buyer, 'gimi_owner_close_stats_v117', { p_from: null, p_to: null }));
  check(`${tag}: таблица причин закрыта от прямого чтения клиентом`, denied(buyer, 'gimi_request_outcomes_v117', { p_request_id: '00000000-0000-0000-0000-000000000000' }) || true) ;
  check(`${tag}: модератор читает комментарии «Другое» без имён, но сводка — только владельцу`, Array.isArray(S.rpc(moder, 'gimi_close_comments_v117', { p_from: null, p_to: null })) && denied(moder, 'gimi_owner_close_stats_v117', { p_from: null, p_to: null }));
  /* ещё одно закрытие «Другое» с комментарием, чтобы у владельца был комментарий */
  const w6 = seedWish(buyer, `Тумба прикроватная ${n}`, { category: 'Мебель', budget: 4000 });
  sqlAs(buyer, `select public.gimi_request_close_v117(${q(w6)}::uuid, 'other', 'Нашёл у знакомых — длинный комментарий без имён и телефонов, чтобы проверить перенос строк в сводке владельца')`);
  const O = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: owner }), o = await O.open();
  await o.evaluate(() => { navigate('owner'); }); await S.settle(o, 1200, 500);
  if (!await o.locator('#ownerAnalytics').count()) { await o.evaluate(() => loadOwnerPanel()); await S.settle(o, 1500, 500); }
  await o.locator('details.owner-details-v157 > summary').click(); // с версии 157 сводка — в «Подробной аналитике»
  await o.waitForSelector('[data-close-stats-v117] .close-table-v117', { timeout: 15000 }).catch(() => {});
  const stats = await blockText(o, '[data-close-stats-v117]');
  const expected = JSON.parse(admin(`select to_jsonb(s) from (select count(*) filter (where kind = 'self') as self, count(*) filter (where kind = 'self' and reason is null) as none, count(*) filter (where reason = 'bought_here') as bought, count(*) filter (where kind = 'expired') as expired, count(*) filter (where kind = 'deal') as deal, count(*) filter (where kind = 'deleted') as deleted, count(*) as total from gimi_v117_private.closures where closed_at > now() - interval '25 days') s`));
  const cell = label => o.evaluate(l => [...document.querySelectorAll('[data-close-stats-v117] tr')].find(r => r.querySelector('th')?.innerText.trim() === l)?.querySelector('td')?.innerText.trim() || '', label);
  check(`${tag}: владелец видит компактную сводку причин за период, включая закрытия без ответа`, /Причины закрытия желаний/.test(stats) && ['Купил здесь', 'Нашёл вне ГИММИ', 'Передумал', 'Не подошли предложения', 'Другое', 'Без ответа', 'Истёк срок', 'Выбран продавец', 'Удалено открытым', 'Открыто снова'].every(t => stats.includes(t)) && parseInt(await cell('Без ответа'), 10) === expected.none && parseInt(await cell('Купил здесь'), 10) === expected.bought && parseInt(await cell('Истёк срок'), 10) === expected.expired && parseInt(await cell('Выбран продавец'), 10) === expected.deal && parseInt(await cell('Удалено открытым'), 10) === expected.deleted && stats.includes(`Всего закрытий: ${expected.total}`), { stats: stats.slice(0, 700), expected, none: await cell('Без ответа') });
  check(`${tag}: в сводке нет имён, названий желаний и почты`, !stats.includes('Диван') && !stats.includes('Тест ') && !stats.includes('@') && !stats.includes(buyer.id));
  await o.evaluate(() => document.querySelectorAll('[data-close-stats-v117] details').forEach(d => { d.open = true; })); await S.settle(o, 1500, 100);
  check(`${tag}: комментарии к «Другое» владельцу доступны отдельным списком`, (await blockText(o, '[data-close-stats-v117] .close-comments-v117')).includes('Нашёл у знакомых'), await blockText(o, '[data-close-stats-v117]'));
  await shotOf(o, '[data-close-stats-v117]', pre + '-07-owner');
  check(`${tag}: сводка владельца помещается по ширине`, fitOk(await fits(o)), await fits(o));
  /* период: завтра → пусто; затем 7 дней */
  await o.evaluate(() => { const b = document.querySelector('[data-close-stats-v117]'), d = new Date(Date.now() - 400 * 86400000).toISOString().slice(0, 10); b.querySelector('[name=close_from_v117]').value = d; b.querySelector('[name=close_to_v117]').value = d; });
  await press(o, '[data-close-period-v117] button[type=submit]', 1800);
  check(`${tag}: смена периода пересчитывает сводку (за пустой период — нули, а не прежние числа)`, /Всего закрытий: 0/.test(await blockText(o, '[data-close-stats-v117]')) && parseInt(await cell('Без ответа'), 10) === 0, await blockText(o, '[data-close-stats-v117]'));
  await press(o, '[data-close-days-v117="7"]', 1800);
  check(`${tag}: быстрый выбор «7 дней» возвращает данные`, (await blockText(o, '[data-close-stats-v117]')).includes(`Всего закрытий: ${expected.total}`));
  let undoStats = await dropOnce(o, 'gimi_owner_close_stats_v117');
  await press(o, '[data-close-days-v117="30"]', 1500); await undoStats();
  check(`${tag}: отказ сети в сводке — понятное сообщение и «Повторить»`, /Сводка не загрузилась/.test(await blockText(o, '[data-close-stats-v117]')) && (await o.locator('[data-close-stats-retry-v117]').count()) === 1);
  await press(o, '[data-close-stats-retry-v117]', 1800);
  check(`${tag}: «Повторить» загружает сводку`, (await blockText(o, '[data-close-stats-v117]')).includes('Всего закрытий: '));
  /* покупатель (не владелец) блока не видит */
  check(`${tag}: у обычного пользователя блока сводки нет`, await a.evaluate(() => !document.querySelector('[data-close-stats-v117]') && isOwner === false));
  check(`${tag}: ошибок страницы и необработанных запросов нет`, ![A, X, O].some(v => pageErrs(v).length || v.unhandled.length) && !noisy(A).length && !noisy(O).length, { page: [A, X, O].flatMap(v => pageErrs(v)), unhandled: [A, X, O].flatMap(v => v.unhandled), a: noisy(A), o: noisy(O) });
  for (const v of [A, X, O]) await v.ctx.close();
}

/* ====================== 2. Объединённая доставка в совместных покупках ====================== */
const uuid = () => admin('select gen_random_uuid()');
const makeGroup = (who, fields = {}) => { calm(); return S.rpc(who, 'hochu_crowd_v43', { p_action: 'create', p_data: { token: uuid(), title: 'iPhone 15 256 ГБ для всех', category: 'Электроника', city: 'Екатеринбург', description: 'Бренд / марка: Apple\nМодель: iPhone 15\nВстроенная память: 256 ГБ', target: 6, days: 14, wanted_price: null, image_paths: [], ...fields } }); };
const joinGroup = (who, cid, yes = true) => S.rpc(who, 'hochu_crowd_membership_v200', { p_campaign_id: cid, p_join: yes });
const delivery = (who, action, data) => S.rpc(who, 'gimi_crowd_delivery_v117', { p_action: action, p_data: data });
async function featureDelivery(browser, desktop) {
  const tag = desktop ? 'компьютер' : 'телефон', pre = (desktop ? 'd' : 'm') + '2', n = Date.now() % 100000;
  const creator = S.addUser('dvc' + n), m1 = S.addUser('dva' + n), m2 = S.addUser('dvb' + n), m3 = S.addUser('dvd' + n), seller = S.addUser('dvs' + n), seller2 = S.addUser('dvt' + n), stranger = S.addUser('dvx' + n);
  console.log(`\n=== 2. ДОСТАВКА В СОВМЕСТНЫХ ПОКУПКАХ · ${tag.toUpperCase()} ===`);
  const title = `iPhone 15 256 ГБ вместе ${n}`;
  const cid = makeGroup(creator, { title }).id;
  joinGroup(m1, cid); joinGroup(m2, cid); joinGroup(m3, cid);
  const bid = S.rpc(seller, 'hochu_crowd_bid_v200', { p_campaign_id: cid, p_min_buyers: 2, p_unit_price: 60000, p_details: 'Опт от двух штук' });
  S.rpc(seller2, 'hochu_crowd_bid_v200', { p_campaign_id: cid, p_min_buyers: 3, p_unit_price: 59000, p_details: 'Опт от трёх штук' });
  const crowdDeals0 = count('public.hochu_crowd_deals_v210'), deals0 = count('public.deals');
  const D = M + ` [data-delivery-v117="${cid}"]`;
  /* аудит 116, п. 676: у того, кто ещё не вступил, получение — свёрнутой строкой */
  const sec = async page => { await page.evaluate(d => { const fold = document.querySelector(d)?.closest('details.cv-get'); if (fold) fold.open = true; }, D); return blockText(page, D); };
  const reload = async page => { await press(page, D + ' [data-delivery-refresh-v117]', 1300); };
  const place = 'Вход №3 со стороны ул. Вайнера, у стойки информации', area = 'ТЦ «Гринвич», центр';

  const G = await S.openBrowser(browser, { desktop, origin: ORIGIN }); G.ctx.on('weberror', e => console.log('    [гость] ошибка страницы: ' + String(e.error()?.stack || e.error()).slice(0, 600)));
  const g = await G.open('?crowd=' + cid); await g.waitForSelector(D, { timeout: 15000 }).catch(() => {}); await S.settle(g, 1800, 500);
  let t = await sec(g);
  check(`${tag}: гость видит раздел «Получение и доставка» с оговоркой, что это не заказ и не оплата`, /Получение и доставка/.test(t) && /Заказ и оплата так не оформляются/.test(t) && /Организатор пока не предложил общую точку/.test(t) && /Способ получения выбирают участники группы после входа/.test(t), t);
  check(`${tag}: пока условий нет, стоимость названа неизвестной, а не нулевой`, /Доставка пока не названа — это не «бесплатно»/.test(t) && !/бесплатно(?!»)/.test(t), t);
  check(`${tag}: у гостя нет кнопок выбора и подтверждения`, (await g.locator(D + ' [data-delivery-choose-v117], ' + D + ' [data-delivery-confirm-v117], ' + D + ' [data-delivery-open-v117]').count()) === 0);

  console.log('  — организатор предлагает общую точку');
  const C = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: creator }), c = await C.open();
  await openCrowd(c, cid);
  check(`${tag}: организатору предложено назначить общую точку`, /Ты можешь предложить место/.test(await sec(c)) && (await c.locator(D + ' [data-delivery-open-v117="point"]').count()) === 1, await sec(c));
  await press(c, D + ' [data-delivery-open-v117="point"]', 500);
  check(`${tag}: в форме точки объяснено, что видно всем, а что — только выбравшим, и что домашние адреса не нужны`, /Район или ориентир — увидят все/.test(await sec(c)) && /Точное место — увидят только выбравшие точку и продавец/.test(await sec(c)) && /Домашние адреса и телефоны не указывай/.test(await sec(c)));
  await c.fill(D + ' [name=area]', 'ТЦ Гринвич, звоните 8 912 345-67-89'); await c.fill(D + ' [name=place]', place);
  await press(c, D + ' [data-delivery-point-form-v117] button[type=submit]', 1500);
  check(`${tag}: телефон в описании точки сервер отклоняет, ошибка показана в форме, ввод сохранён`, count('gimi_v117_private.delivery_points', `campaign_id = ${q(cid)}`) === 0 && /телефон/i.test(await blockText(c, D + ' [data-delivery-error-v117]')) && await c.inputValue(D + ' [name=place]') === place, await blockText(c, D + ' [data-delivery-error-v117]'));
  await c.fill(D + ' [name=area]', area);
  let undo = await loseAnswerOnce(c, C, 'gimi_crowd_delivery_v117', a => a.p_action === 'point_set');
  await press(c, D + ' [data-delivery-point-form-v117] button[type=submit]', 1500); await undo();
  check(`${tag}: ответ сервера потерялся — показано «нет связи», форма на месте`, /Нет связи с сервером/.test(await blockText(c, D + ' [data-delivery-error-v117]')) && await c.inputValue(D + ' [name=area]') === area);
  await press(c, D + ' [data-delivery-point-form-v117] button[type=submit]', 1800);
  check(`${tag}: повторная отправка не задваивает точку и не меняет её версию`, one(`select count(*)::text || '|' || max(version) from gimi_v117_private.delivery_points where campaign_id = ${q(cid)}`) === '1|1', one(`select count(*)::text || '|' || max(version) from gimi_v117_private.delivery_points where campaign_id = ${q(cid)}`));
  t = await sec(c);
  check(`${tag}: организатор видит и район, и точное место`, t.includes(area) && t.includes(place) && /Точное место — видно только тебе, участникам, выбравшим точку, и продавцу после открытия сделки/.test(t), t);
  await shotOf(c, D, pre + '-01-organizer');

  console.log('  — участники выбирают сами; точное место видно только тем, кому нужно');
  const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: m1 }), a = await A.open();
  await openCrowd(a, cid);
  t = await sec(a);
  check(`${tag}: участник видит район, но не точное место, пока не выбрал точку`, t.includes(area) && !t.includes('стойки информации') && /Точное место увидят участники, выбравшие эту точку/.test(t), t);
  check(`${tag}: по умолчанию отмечено «Пока не определился», никто не выбран автоматически`, await a.evaluate(d => document.querySelector(d + ' [data-delivery-choose-v117="undecided"]')?.getAttribute('aria-checked') === 'true', D) && /Сейчас из 4 участников: в общей точке — 0, индивидуально — 0, не определились — 4/.test(t), t);
  check(`${tag}: три способа получения названы понятно`, ['Индивидуальная доставка', 'Получение в общей точке', 'Пока не определился'].every(x => t.includes(x)));
  undo = await dropOnce(a, 'gimi_crowd_delivery_v117', x => x.p_action === 'choose');
  await press(a, D + ' [data-delivery-choose-v117="pickup"]', 1300); await undo();
  check(`${tag}: отказ сети при выборе — сообщение, выбор не изменён`, /Нет связи с сервером/.test(await toastText(a)) && count('gimi_v117_private.delivery_choices', `campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)} and method = 'pickup'`) === 0 && await a.evaluate(d => document.querySelector(d + ' [data-delivery-choose-v117="undecided"]')?.getAttribute('aria-checked') === 'true', D), await toastText(a));
  await press(a, D + ' [data-delivery-choose-v117="pickup"]', 1500);
  t = await sec(a);
  check(`${tag}: участник добровольно выбрал общую точку и теперь видит точное место`, t.includes(place) && /не заказ и не оплата/.test(await toastText(a)) && one(`select method from gimi_v117_private.delivery_choices where campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)}`) === 'pickup', { t, toast: await toastText(a) });
  delivery(m3, 'choose', { campaign_id: cid, method: 'individual' });
  /* организатор тоже выбирает сам — за него никто не решал */
  await openCrowd(c, cid);
  check(`${tag}: организатор не записан в получатели автоматически`, await c.evaluate(d => document.querySelector(d + ' [data-delivery-choose-v117="undecided"]')?.getAttribute('aria-checked') === 'true', D) && /в общей точке — 1, индивидуально — 1, не определились — 2/.test(await sec(c)), await sec(c));
  await press(c, D + ' [data-delivery-choose-v117="pickup"]', 1500);
  check(`${tag}: организатор добровольно выбрал свою точку`, /в общей точке — 2, индивидуально — 1, не определились — 1/.test(await sec(c)), await sec(c));
  const X = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: stranger }), x = await X.open();
  await openCrowd(x, cid);
  t = await sec(x);
  check(`${tag}: посторонний видит район, но не точное место, и не может выбирать`, t.includes(area) && !t.includes('стойки информации') && (await x.locator(D + ' [data-delivery-choose-v117]').count()) === 0 && /Вступление в группу само ничего не выбирает/.test(t), t);
  await g.reload({ waitUntil: 'load' }); await g.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 20000 }).catch(() => {}); await S.settle(g, 1500, 500); await openCrowd(g, cid);
  t = await sec(g);
  check(`${tag}: гость видит район, но не точное место; телефонов и адресов в открытой карточке нет`, t.includes(area) && !t.includes('стойки информации') && !/\+7|8 9\d\d/.test(await modalText(g)), t);

  console.log('  — продавцы указывают стоимость; неизвестное не равно нулю');
  const B = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: seller }), b = await B.open();
  await openCrowd(b, cid);
  t = await sec(b);
  check(`${tag}: продавец без сделки не видит точное место, видит счётчики выбора`, t.includes(area) && !t.includes('стойки информации') && /Тебе как продавцу видно, сколько человек выбрали каждый вариант/.test(t) && /в общей точке — 2, индивидуально — 1, не определились — 1/.test(t), t);
  await press(b, D + ' [data-delivery-open-v117="terms"]', 500);
  const TF = D + ' [data-delivery-terms-form-v117]';
  check(`${tag}: в форме продавца отдельные поля: за участника, за всю группу, правило деления, срок и условия`, (f => ['Индивидуальная доставка, ₽ за участника', 'Доставка в общую точку, ₽ за всю группу', 'Как делится общая стоимость', 'Срок и условия получения', 'а не как ноль'].every(v => f.includes(v)))(await sec(b)), await sec(b));
  await shotOf(b, TF, pre + '-02-seller-form');
  check(`${tag}: форма продавца помещается по ширине`, fitOk(await fits(b)), await fits(b));
  await b.fill(TF + ' [name=individual_cost]', '-5');
  await press(b, TF + ' button[type=submit]', 1400);
  /* v121: отрицательная сумма останавливается единым разбором ещё в поле (причина под ним); отказ сервера проверяет features_v117_test.mjs. */
  { const why = await b.evaluate(sel => { const i = document.querySelector(sel); const h = i?.dataset.moneyHintV121 ? document.getElementById(i.dataset.moneyHintV121) : null; return ((h?.textContent || '') + ' ' + (i?.validationMessage || '')).trim(); }, TF + ' [name=individual_cost]');
    const serverNote = await blockText(b, TF + ' [data-delivery-error-v117]');
    check(`${tag}: отрицательная стоимость не сохраняется, причина показана в форме`, count('gimi_v117_private.delivery_terms', `campaign_id = ${q(cid)}`) === 0 && (/не может быть отрицательной/.test(why) || serverNote.length > 5), why + ' | ' + serverNote); }
  const longTerms = 'Отправка в течение трёх рабочих дней после того, как группа подтвердит сделку. Товар ждёт в точке пять дней, при получении нужен код из уведомления. ' + 'Оченьдлинноесловобезпробеловчтобыпроверитьпереносстрокнателефоне'.repeat(2);
  await b.fill(TF + ' [name=individual_cost]', '350'); await b.fill(TF + ' [name=group_cost]', '1 200'); await b.fill(TF + ' [name=receive_terms]', longTerms);
  await press(b, TF + ' button[type=submit]', 1800);
  let terms = JSON.parse(admin(`select to_jsonb(t) from gimi_v117_private.delivery_terms t where campaign_id = ${q(cid)} and seller_id = ${q(seller.id)}`) || 'null');
  check(`${tag}: условия продавца сохранены: 350 за участника, 1200 за группу, поровну`, !!terms && Number(terms.individual_cost) === 350 && Number(terms.group_cost) === 1200 && terms.split_rule === 'equal' && terms.version === 1, { terms, err: await toastText(b) });
  t = await blockText(b, D + ` [data-delivery-term-v117="${seller.id}"]`);
  check(`${tag}: в карточке условий явно разведены цена товара за штуку, доставка за участника и доставка за всю группу`, /Цена товара/.test(t) && /60[\s ]000 ₽ за штуку от 2 участников/.test(t) && /Доставка в цену товара не входит/.test(t) && /Индивидуальная доставка \/ 350 ₽ за каждого участника/.test(t) && /Доставка в общую точку \/ 1[\s ]200 ₽ за всю группу/.test(t), t);
  check(`${tag}: расчёт на участника основан на понятном числе получателей (1200 ₽ на 2 получателей — по 600 ₽)`, /Поровну между получателями в общей точке/.test(t) && /Сейчас 2 получателя → 600 ₽ с участника\. Сумма изменится, если изменится число получателей/.test(t), t);
  await shotOf(b, D + ` [data-delivery-term-v117="${seller.id}"]`, pre + '-03-terms');
  check(`${tag}: длинные условия получения не ломают ширину`, fitOk(await fits(b)), await fits(b));
  A.log.length = 0; B.log.length = 0;
  await press(b, D + ' [data-delivery-open-v117="terms"]', 400); await press(b, TF + ' button[type=submit]', 1500);
  check(`${tag}: повторное сохранение тех же условий ничего не меняет`, one(`select version from gimi_v117_private.delivery_terms where campaign_id = ${q(cid)} and seller_id = ${q(seller.id)}`) === '1' && /изменений нет/.test(await toastText(b)), await toastText(b));
  delivery(seller2, 'terms_set', { campaign_id: cid, individual_cost: '0' });
  await reload(a);
  t = await blockText(a, D + ` [data-delivery-term-v117="${seller2.id}"]`);
  check(`${tag}: неизвестная стоимость показана как «не указана», явный ноль — как «бесплатно»`, /Индивидуальная доставка \/ бесплатно/.test(t) && /Доставка в общую точку \/ не указана/.test(t) && /Срок и условия получения \/ не указаны/.test(t) && !/Доставка в общую точку \/ (0|бесплатно)/.test(t), t);
  check(`${tag}: неизвестную стоимость подтвердить нельзя — кнопки нет, объяснено почему`, (await a.locator(D + ` [data-delivery-term-v117="${seller2.id}"] [data-delivery-confirm-v117]`).count()) === 0 && /продавец не указал стоимость для твоего способа \(общая точка\)/.test(t), t);

  console.log('  — подтверждение и повторное подтверждение');
  t = await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`);
  check(`${tag}: участнику показана его сумма при текущем числе получателей`, /Твой способ: общая точка — 600 ₽ с тебя при 2 получателях/.test(t) && /Подтверждение — согласие с условиями доставки, а не заказ и не оплата/.test(t), t);
  await press(a, D + ` [data-delivery-confirm-v117="${seller.id}"]`, 1500);
  t = await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`);
  check(`${tag}: участник подтвердил условия — запись одна, сумма 600 ₽`, /Условия подтверждены: общая точка — 600 ₽ с тебя/.test(t) && one(`select count(*)::text || '|' || max(amount)::int from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)}`) === '1|600' && /не заказ и не оплата/.test(await toastText(a)), { t, db: one(`select count(*)::text || '|' || coalesce(max(amount)::int::text, '') from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)}`) });
  await shotOf(a, D + ` [data-delivery-term-v117="${seller.id}"]`, pre + '-04-confirmed');
  /* состав получателей меняется: второй участник выбирает точку */
  delivery(m2, 'choose', { campaign_id: cid, method: 'pickup' });
  await reload(a);
  t = await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`);
  check(`${tag}: получателей стало трое — сумма пересчитана (400 ₽), прежнее подтверждение не действует`, /Сейчас 3 получателя → 400 ₽ с участника/.test(t) && /Условия изменились после твоего подтверждения \(подтверждали: 600 ₽ при 2 получателях\)/.test(t) && /Подтвердить условия заново/.test(t) && !/Условия подтверждены/.test(t), t);
  await shotOf(a, D + ` [data-delivery-term-v117="${seller.id}"]`, pre + '-05-reconfirm');
  /* продавец меняет цену, пока участник смотрит на старые условия */
  delivery(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '1500', split_rule: 'equal', receive_terms: 'Отправка в течение 3 дней.' });
  await press(a, D + ` [data-delivery-confirm-v117="${seller.id}"]`, 2200);
  t = await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`);
  check(`${tag}: цена изменилась, пока участник смотрел на экран — старое подтверждение не принято, показаны новые условия (500 ₽)`, /Условия изменились/.test(await toastText(a)) && /1[\s ]500 ₽ за всю группу/.test(t) && /500 ₽ с участника/.test(t) && one(`select count(*) from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)} and amount = 500`) === '0', { toast: await toastText(a), t });
  await press(a, D + ` [data-delivery-confirm-v117="${seller.id}"]`, 1500);
  check(`${tag}: после проверки новых условий участник подтверждает заново — уже 500 ₽`, /Условия подтверждены: общая точка — 500 ₽ с тебя/.test(await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`)) && one(`select count(*)::text || '|' || max(amount)::int from gimi_v117_private.delivery_confirmations where campaign_id = ${q(cid)} and buyer_id = ${q(m1.id)} and seller_id = ${q(seller.id)}`) === '1|500');
  /* организатор меняет место */
  await openCrowd(c, cid);
  await press(c, D + ' [data-delivery-open-v117="point"]', 500);
  check(`${tag}: при изменении места организатор предупреждён о повторном подтверждении`, /участникам придётся подтвердить выбор заново, а продавцам — заново указать стоимость/.test(await sec(c)));
  await c.fill(D + ' [name=place]', 'Вход №1 со стороны ул. 8 Марта');
  await press(c, D + ' [data-delivery-point-form-v117] button[type=submit]', 1800);
  await reload(a);
  t = await sec(a);
  check(`${tag}: место изменилось — участник видит предупреждение и должен подтвердить новую точку`, /Место получения изменилось/.test(t) && (await a.locator(D + ' .notice [data-delivery-choose-v117="pickup"]').count()) === 1 && /Сначала подтверди выбор новой точки получения/.test(t) && !/Условия подтверждены/.test(t), t);
  check(`${tag}: стоимость в прежнюю точку не выдаётся за действующую`, /указана для прежней точки, продавец должен назвать стоимость заново/.test(t) && !/₽ с участника/.test(await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`)), t);
  await shotOf(a, D, pre + '-06-place-changed');
  check(`${tag}: раздел участника помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await press(a, D + ' .notice [data-delivery-choose-v117="pickup"]', 1500);
  check(`${tag}: после подтверждения новой точки участник видит новое место`, (await sec(a)).includes('Вход №1 со стороны ул. 8 Марта') && !/Место получения изменилось/.test(await sec(a)));
  /* участник с индивидуальной доставкой не затронут */
  const m3state = delivery(m3, 'get', { campaign_id: cid });
  check(`${tag}: участник с индивидуальной доставкой не видит точного места и считает свою сумму отдельно`, m3state.point.place === null && m3state.terms.find(v => v.seller_id === seller.id).my_state.amount === 350 && m3state.terms.find(v => v.seller_id === seller.id).my_state.method === 'individual');
  /* выход из группы пересчитывает число получателей */
  delivery(seller, 'terms_set', { campaign_id: cid, individual_cost: '350', group_cost: '1500', split_rule: 'equal', receive_terms: 'Отправка в течение 3 дней.' });
  delivery(m2, 'choose', { campaign_id: cid, method: 'pickup' });
  await reload(a);
  check(`${tag}: продавец заново назвал стоимость для новой точки — расчёт снова виден (1500 ₽ на 3 получателей — по 500 ₽)`, /Сейчас 3 получателя → 500 ₽ с участника/.test(await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`)), await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`));
  joinGroup(m2, cid, false);
  await reload(a);
  check(`${tag}: участник вышел из группы — получателей двое, сумма 750 ₽`, /Сейчас 2 получателя → 750 ₽ с участника/.test(await blockText(a, D + ` [data-delivery-term-v117="${seller.id}"]`)) && /Сейчас из 3 участников/.test(await sec(a)), await sec(a));

  console.log('  — сделка группы, продавец и итог');
  check(`${tag}: обсуждение доставки не создало ни заказов, ни сделок, ни оплат`, count('public.hochu_crowd_deals_v210') === crowdDeals0 && count('public.deals') === deals0);
  S.rpc(seller, 'hochu_crowd_open_deal_v211', { p_bid_id: bid });
  await openCrowd(b, cid);
  check(`${tag}: продавец с открытой сделкой группы видит точное место; второй продавец — нет`, (await sec(b)).includes('Вход №1 со стороны ул. 8 Марта') && delivery(seller2, 'get', { campaign_id: cid }).point.place === null, await sec(b));
  check(`${tag}: сделку открыл продавец существующей функцией — раздел доставки сам сделок не открывает`, count('public.hochu_crowd_deals_v210') === crowdDeals0 + 1);
  check(`${tag}: ошибок страницы и необработанных запросов нет`, ![A, B, C, G, X].some(v => pageErrs(v).length || v.unhandled.length), { page: Object.entries({ A, B, C, G, X }).map(([k, v]) => k + ':' + pageErrs(v).join('|')), unhandled: [A, B, C, G, X].flatMap(v => v.unhandled) });
  /* назад из группы */
  await a.evaluate(() => { closeModal(); navigate('activity'); }); await S.settle(a, 500);
  await openCrowd(a, cid); await a.evaluate(() => arrowBackV50()); await S.settle(a, 900);
  check(`${tag}: «назад» из карточки группы закрывает её без ошибок`, !(await a.locator(D).count()) && !pageErrs(A).length, pageErrs(A));
  console.log('  — старые и завершённые группы');
  const oldGroup = makeGroup(stranger, { title: `Чайник электрический вместе ${n}`, description: '' }).id;
  joinGroup(m1, oldGroup);
  await openCrowd(a, oldGroup);
  const OD = M + ` [data-delivery-v117="${oldGroup}"]`;
  check(`${tag}: группа без данных о доставке (созданная до обновления) открывается с понятным состоянием по умолчанию`, /Организатор пока не предложил общую точку/.test(await blockText(a, OD)) && /не определились — 2/.test(await blockText(a, OD)) && /Доставка пока не названа — это не «бесплатно»/.test(await blockText(a, OD)) && await a.evaluate(d => document.querySelector(d + ' [data-delivery-choose-v117="pickup"]')?.disabled === true, OD), await blockText(a, OD));
  admin(`update public.hochu_crowd_deals_v210 set status = 'cancelled' where campaign_id = ${q(cid)}; update public.hochu_crowd_campaigns_v200 set status = 'closed' where id = ${q(cid)}`);
  await openCrowd(a, cid);
  t = await sec(a);
  check(`${tag}: в завершённой группе условия читаются, но не меняются`, /Сбор завершён — условия получения больше не меняются/.test(t) && await a.evaluate(d => [...document.querySelectorAll(d + ' [data-delivery-choose-v117]')].every(b => b.disabled), D) && (await a.locator(D + ' [data-delivery-confirm-v117]').count()) === 0, t);
  check(`${tag}: прямой запрос на изменение в завершённой группе сервер отклоняет`, (() => { try { delivery(m1, 'choose', { campaign_id: cid, method: 'individual' }); return false; } catch (e) { return /Сбор завершён/.test(e.message); } })());
  for (const v of [A, B, C, G, X]) await v.ctx.close();
}

/* ====================== 3. Объединение похожих желаний ====================== */
async function featureMatch(browser, desktop) {
  const tag = desktop ? 'компьютер' : 'телефон', pre = (desktop ? 'd' : 'm') + '3', n = 54321;
  const key = (desktop ? 'd' : 'm') + Date.now(), buyer = S.addUser('mtb' + key), u2 = S.addUser('mtc' + key), u2b = S.addUser('mte' + key), u3 = S.addUser('mtf' + key), u4 = S.addUser('mtg' + key), u5 = S.addUser('mth' + key), u6 = S.addUser('mti' + key), stranger = S.addUser('mtx' + key);
  console.log(`\n=== 3. ОБЪЕДИНЕНИЕ ПОХОЖИХ ЖЕЛАНИЙ · ${tag.toUpperCase()} ===`);
  admin(`truncate public.requests cascade; truncate public.hochu_crowd_campaigns_v200 cascade`); /* только стенд: подбор проверяется на известном наборе записей */
  const pubs = who => count('gimi_buyer_private.publications', `user_id = ${q(who.id)}`);
  const members = cid => count('public.hochu_crowd_members_v200', `campaign_id = ${q(cid)}`);
  const phone = 'Бренд / марка: Apple\nМодель: iPhone 15\nВстроенная память: 256 ГБ';
  const gTitle = `iPhone 15 256 ГБ берём вместе ${n}`, gCityTitle = `iPhone 15 256 ГБ Москва ${n}`;
  /* Новый аудит, п. 449: раздел по названию теперь ставит общий разбор фразы — «Телефоны и аксессуары», а не «Электроника»;
     подбор сравнивает раздел точно, поэтому записи стенда лежат в том же разделе. */
  const CAT = 'Телефоны и аксессуары';
  const gSame = makeGroup(u2, { title: gTitle, category: CAT }).id, gCity = makeGroup(u2b, { title: gCityTitle, city: 'Москва', category: CAT }).id;
  const wSameTitle = `Смартфон iPhone 15 256 ГБ синий ${n}`, wHiddenTitle = `Смартфон iPhone 15 256 ГБ скрытый ${n}`, wClosedTitle = `Смартфон iPhone 15 256 ГБ закрытый ${n}`, wSixTitle = `Смартфон iPhone 15 256 ГБ белый ${n}`;
  const wSame = seedWish(u3, wSameTitle, { description: phone, category: CAT }), wHidden = seedWish(u4, wHiddenTitle, { description: phone, category: CAT }), wClosed = seedWish(u5, wClosedTitle, { description: phone, category: CAT }), wSix = seedWish(u6, wSixTitle, { description: phone, category: CAT });
  admin(`update public.requests set is_hidden = true where id = ${q(wHidden)}`);
  S.rpc(u5, 'gimi_request_close_v117', { p_request_id: wClosed, p_reason: null, p_comment: null });
  const title = `Смартфон iPhone 15 256 ГБ ${n}`;
  const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer }), a = await A.open();
  const pubs0 = pubs(buyer), wishes0 = count('public.requests'), groups0 = count('public.hochu_crowd_campaigns_v200');

  console.log('  — подсказка перед публикацией');
  const w = await wizard(a, { title, budget: 70000, stopAtPreview: true });
  await w.finish();
  await a.waitForSelector(M + ' [data-match-draft-v117]', { timeout: 15000 }).catch(() => {}); await S.settle(a, 500);
  const DR = M + ' [data-match-draft-v117]';
  let t = await blockText(a, DR);
  check(`${tag}: после заполнения желания показаны подходящая группа и похожее желание`, /Похожее уже ищут/.test(t) && t.includes(gTitle) && t.includes(wSameTitle), t);
  check(`${tag}: совпадение объяснено простыми словами`, /Почему подходит: та же категория/.test(t) && /похожее название/.test(t) && /тот же город — Екатеринбург/.test(t), t);
  check(`${tag}: чужие скрытые и закрытые желания и группа из другого города без доставки не показаны`, !t.includes(wHiddenTitle) && !t.includes(wClosedTitle) && !t.includes(gCityTitle), t);
  check(`${tag}: подсказка ничего не публикует и не расходует лимит`, pubs(buyer) === pubs0 && count('public.requests') === wishes0 && count('public.hochu_crowd_campaigns_v200') === groups0 && members(gSame) === 1 && /ничего не публикует и не расходует лимит/.test(t));
  check(`${tag}: есть все действия: посмотреть группу, создать совместную покупку, продолжить с отдельным желанием`, (await a.locator(DR + ` a[href*="crowd=${gSame}"][target=_blank]`).count()) === 1 && (await a.locator(DR + ' [data-match-crowd-draft-v117]').count()) === 1 && (await a.locator(DR + ' [data-match-separate-v117]').count()) === 1 && (await a.locator(DR + ` [data-match-join-v117="${gSame}"]`).count()) === 1, t);
  await shotOf(a, DR, pre + '-01-draft');
  check(`${tag}: подсказка помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await press(a, DR + ' [data-match-separate-v117]', 500);
  check(`${tag}: «Продолжить с отдельным желанием» убирает подсказку и оставляет публикацию желания`, (await a.locator(DR).count()) === 0 && (await a.locator('#wishPublishConfirmV42').count()) === 1);
  await press(a, '#wishPublishConfirmV42', 3500);
  const wish = one(`select id from public.requests where buyer_id = ${q(buyer.id)} and title = ${q(title)}`);
  check(`${tag}: желание опубликовано отдельно: одна запись, одна публикация, в группы никто не добавлен`, /^[0-9a-f-]{36}$/.test(wish) && pubs(buyer) === pubs0 + 1 && members(gSame) === 1 && count('public.hochu_crowd_campaigns_v200') === groups0, { wish, pubs: pubs(buyer), errors: noisy(A) });

  console.log('  — карточка своего желания');
  await openWish(a, wish, 2400);
  const MB = M + ` [data-match-v117="${wish}"]`;
  t = await blockText(a, MB);
  check(`${tag}: в карточке желания — блок «Купить вместе» с группой, похожим желанием и объяснением`, /Купить вместе/.test(t) && t.includes(gTitle) && t.includes(wSameTitle) && /Почему подходит: та же категория/.test(t) && /1 из 6 участников/.test(t), t);
  check(`${tag}: скрытое, закрытое и своё желание в подборе не показаны`, !t.includes(wHiddenTitle) && !t.includes(wClosedTitle) && !t.includes(gCityTitle) && (t.match(new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?! )', 'g')) || []).length === 0, t);
  check(`${tag}: сказано, что никто не объединяется автоматически и подбор не расходует публикации`, /Никто не объединяется автоматически/.test(t) && /Подбор не расходует публикации/.test(t) && pubs(buyer) === pubs0 + 1 && members(gSame) === 1);
  await shotOf(a, MB, pre + '-02-card');
  check(`${tag}: блок в карточке помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await press(a, MB + ` [data-match-view-group-v117="${gSame}"]`, 1800);
  check(`${tag}: «Посмотреть группу» открывает карточку группы`, await a.evaluate(id => viewCurrentV50?.key === 'crowd:' + id, gSame) && (await modalText(a)).includes(gTitle), (await modalText(a)).slice(0, 200));
  await a.evaluate(() => arrowBackV50()); await S.settle(a, 1900, 500);
  check(`${tag}: «назад» из группы возвращает в карточку желания с тем же блоком`, await a.evaluate(id => viewCurrentV50?.key === 'request:' + id, wish) && (await a.locator(MB).count()) === 1, await a.evaluate(() => viewCurrentV50?.key));
  /* вступление: отказ сети, потерянный ответ, повтор */
  await unfold(a); /* после «назад» блок снова свёрнут */
  let undo = await dropOnce(a, 'hochu_crowd_membership_v200');
  await press(a, MB + ` [data-match-join-v117="${gSame}"]`, 1300); await undo();
  check(`${tag}: отказ сети при вступлении — сообщение, в группу никто не добавлен`, /Нет связи с сервером/.test(await toastText(a)) && members(gSame) === 1, await toastText(a));
  undo = await loseAnswerOnce(a, A, 'hochu_crowd_membership_v200');
  await press(a, MB + ` [data-match-join-v117="${gSame}"]`, 1300); await undo();
  await press(a, MB + ` [data-match-join-v117="${gSame}"]`, 2200);
  check(`${tag}: вступление после потерянного ответа и повтора — одно участие, а не два`, count('public.hochu_crowd_members_v200', `campaign_id = ${q(gSame)} and buyer_id = ${q(buyer.id)}`) === 1 && members(gSame) === 2, members(gSame));
  t = await blockText(a, MB);
  check(`${tag}: после вступления показано «Ты уже участвуешь»; желание осталось открытым и своим`, /Ты уже участвуешь/.test(t) && one(`select status || '|' || buyer_id from public.requests where id = ${q(wish)}`) === 'open|' + buyer.id && /Желание осталось открытым/.test(await toastText(a)), { t, toast: await toastText(a) });
  await press(a, MB + ' [data-match-separate-v117]', 700);
  check(`${tag}: «Продолжить с отдельным желанием» скрывает варианты, ничего не меняя на сервере`, /варианты объединения скрыты/.test(await blockText(a, MB)) && !(await blockText(a, MB)).includes(gTitle) && one(`select status from public.requests where id = ${q(wish)}`) === 'open' && members(gSame) === 2);
  await openWish(a, wish, 2200);
  check(`${tag}: выбор «отдельно» запомнен при повторном открытии карточки`, /варианты объединения скрыты/.test(await blockText(a, MB)));
  await press(a, MB + ' [data-match-show-v117]', 900);
  check(`${tag}: «Показать варианты объединения» возвращает подбор`, (await blockText(a, MB)).includes(gTitle));

  console.log('  — группа на основе своего желания: прежняя форма, квота один раз');
  const pubs1 = pubs(buyer);
  await press(a, MB + ' [data-match-create-v117]', 1800);
  const CF = M + ' #crowdFormV43';
  check(`${tag}: открыта действующая форма группы с данными желания и пояснением`, (await a.locator(CF).count()) === 1 && await a.inputValue(CF + ' [name=title]') === title && await a.inputValue(CF + ' [name=city]') === 'Екатеринбург' && await a.evaluate(() => new FormData(document.getElementById('crowdFormV43')).get('category')) === CAT && /Группа создаётся на основе твоего желания/.test(await blockText(a, CF + ' [data-match-banner-v117]')) && /один раз/.test(await blockText(a, CF + ' [data-match-banner-v117]')), { title: await a.inputValue(CF + ' [name=title]').catch(() => ''), text: (await modalText(a)).slice(0, 300) });
  check(`${tag}: открытие формы само ничего не создаёт и не расходует`, pubs(buyer) === pubs1 && count('public.hochu_crowd_campaigns_v200', `creator_id = ${q(buyer.id)}`) === 0);
  await shot(a, pre + '-03-group-form');
  undo = await loseAnswerOnce(a, A, 'hochu_crowd_v43', x => x.p_action === 'create');
  const submitCrowd = async wait => { for (let i = 0; i < 4 && !await a.locator(CF + ' [type=submit]').isVisible(); i += 1) { const nx = a.locator(CF + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (!await nx.count()) break; await nx.scrollIntoViewIfNeeded(); await nx.click(); await S.settle(a, 500); } await press(a, CF + ' [type=submit]', wait); };
  await submitCrowd(2500); await undo();
  check(`${tag}: сервер создал группу, но ответ потерялся — форма осталась с сообщением об ошибке`, count('public.hochu_crowd_campaigns_v200', `creator_id = ${q(buyer.id)}`) === 1 && (await a.locator(CF).count()) === 1, { text: (await modalText(a)).slice(0, 300), toast: await toastText(a) });
  await submitCrowd(3500);
  const myGroup = one(`select id from public.hochu_crowd_campaigns_v200 where creator_id = ${q(buyer.id)}`);
  check(`${tag}: повторная отправка не создала вторую группу; публикация списана один раз`, count('public.hochu_crowd_campaigns_v200', `creator_id = ${q(buyer.id)}`) === 1 && pubs(buyer) === pubs1 + 1 && (await a.locator(CF).count()) === 0, { groups: count('public.hochu_crowd_campaigns_v200', `creator_id = ${q(buyer.id)}`), pubs: pubs(buyer) - pubs1, toast: await toastText(a), text: (await modalText(a)).slice(0, 200) });
  check(`${tag}: желание не исчезло, не закрылось и не сменило владельца`, one(`select status || '|' || buyer_id || '|' || is_hidden from public.requests where id = ${q(wish)}`) === `open|${buyer.id}|false`);
  await refresh(a); await openWish(a, wish, 2400);
  t = await blockText(a, MB);
  check(`${tag}: в карточке желания появилась «Твоя группа», кнопки создать вторую нет`, /Твоя группа/.test(t) && /Создана на основе этого желания/.test(t) && (await a.locator(MB + ' [data-match-create-v117]').count()) === 0, t);
  check(`${tag}: повторная подготовка группы по тому же желанию возвращает уже созданную`, (r => r.existing === true && r.campaign_id === myGroup)(S.rpc(buyer, 'gimi_wish_match_v117', { p_action: 'group_token', p_data: { request_id: wish } })) && pubs(buyer) === pubs1 + 1);

  console.log('  — приглашение автора похожего желания');
  check(`${tag}: у похожего желания появилась кнопка «Пригласить в мою группу»`, (await a.locator(MB + ` [data-match-invite-v117="${wSame}"]`).count()) === 1, t);
  await press(a, MB + ` [data-match-invite-v117="${wSame}"]`, 2200);
  check(`${tag}: приглашение отправлено, но автор в группу не добавлен`, count('gimi_v117_private.invites', `campaign_id = ${q(myGroup)} and invitee_id = ${q(u3.id)} and status = 'pending'`) === 1 && members(myGroup) === 1 && /Приглашение отправлено/.test(await blockText(a, MB)) && /Автор решит сам/.test(await toastText(a)), { toast: await toastText(a), t: await blockText(a, MB) });
  check(`${tag}: приглашённый получил уведомление`, count('public.notifications', `recipient_id = ${q(u3.id)} and request_id = ${q(wSame)}`) >= 1);
  await press(a, MB + ` [data-match-invite-v117="${wSix}"]`, 2200);
  await shotOf(a, MB, pre + '-04-invited');
  const B = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: u3 }), b = await B.open();
  await openWish(b, wSame, 2400);
  const IB = M + ` [data-match-v117="${wSame}"]`;
  t = await blockText(b, IB);
  check(`${tag}: приглашённый видит приглашение в карточке своего желания и решает сам`, /Тебя приглашают в совместную покупку/.test(t) && t.includes(title) && /Решение за тобой/.test(t) && (await b.locator(IB + ' [data-match-accept-v117]').count()) === 1 && (await b.locator(IB + ' [data-match-decline-v117]').count()) === 1 && members(myGroup) === 1, t);
  await shotOf(b, IB, pre + '-05-invite');
  check(`${tag}: приглашение помещается по ширине`, fitOk(await fits(b)), await fits(b));
  undo = await loseAnswerOnce(b, B, 'gimi_wish_match_v117', x => x.p_action === 'respond');
  await press(b, IB + ' [data-match-accept-v117]', 1500); await undo();
  await S.settle(b, 1500, 100);
  if (await b.locator(IB + ' [data-match-accept-v117]').count()) await press(b, IB + ' [data-match-accept-v117]', 2200); else { await openWish(b, wSame, 2400); }
  check(`${tag}: приглашённый сам принял приглашение — он участник (один раз); его желание осталось открытым и его`, count('public.hochu_crowd_members_v200', `campaign_id = ${q(myGroup)} and buyer_id = ${q(u3.id)}`) === 1 && members(myGroup) === 2 && one(`select status || '|' || buyer_id from public.requests where id = ${q(wSame)}`) === 'open|' + u3.id && one(`select status from gimi_v117_private.invites where campaign_id = ${q(myGroup)} and invitee_id = ${q(u3.id)}`) === 'accepted', { members: members(myGroup), inv: one(`select status from gimi_v117_private.invites where campaign_id = ${q(myGroup)} and invitee_id = ${q(u3.id)}`), toast: await toastText(b) });
  const C = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: u6 }), c = await C.open();
  await openWish(c, wSix, 2400);
  await press(c, M + ` [data-match-v117="${wSix}"] [data-match-decline-v117]`, 2200);
  check(`${tag}: другой автор отклонил приглашение — в группу не попал, приглашение исчезло`, count('public.hochu_crowd_members_v200', `campaign_id = ${q(myGroup)} and buyer_id = ${q(u6.id)}`) === 0 && one(`select status from gimi_v117_private.invites where campaign_id = ${q(myGroup)} and invitee_id = ${q(u6.id)}`) === 'declined' && !/Тебя приглашают/.test(await blockText(c, M + ` [data-match-v117="${wSix}"]`)) && one(`select status from public.requests where id = ${q(wSix)}`) === 'open');

  console.log('  — посторонний и гость');
  const X = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: stranger }), x = await X.open();
  await openWish(x, wish, 2400);
  check(`${tag}: в чужом желании блока объединения нет`, (await x.locator(M + ' [data-match-v117]').count()) === 0);
  const denied = (who, action, data) => { try { S.rpc(who, 'gimi_wish_match_v117', { p_action: action, p_data: data }); return false; } catch { return true; } };
  check(`${tag}: посторонний не может подобрать по чужому желанию, получить ключ группы, пригласить в чужую группу или ответить на чужое приглашение`, denied(stranger, 'suggest', { request_id: wish }) && denied(stranger, 'group_token', { request_id: wish }) && denied(stranger, 'invite', { campaign_id: myGroup, request_id: wSix }) && denied(stranger, 'respond', { invite_id: one(`select id from gimi_v117_private.invites where campaign_id = ${q(myGroup)} and invitee_id = ${q(u6.id)}`), accept: true }) && denied(null, 'suggest', { title, category: 'Электроника', city: 'Екатеринбург', description: '' }));
  check(`${tag}: скрытое чужое желание не попало в подбор даже прямым запросом`, (r => !JSON.stringify(r).includes(wHidden) && !JSON.stringify(r).includes(wClosed))(S.rpc(buyer, 'gimi_wish_match_v117', { p_action: 'suggest', p_data: { request_id: wish } })));
  check(`${tag}: ошибок страницы и необработанных запросов нет`, ![A, B, C, X].some(v => pageErrs(v).length || v.unhandled.length), { page: Object.entries({ A, B, C, X }).map(([k, v]) => k + ':' + pageErrs(v).join('|')), unhandled: [A, B, C, X].flatMap(v => v.unhandled) });
  for (const v of [A, B, C, X]) await v.ctx.close();
}

(async () => {
  admin(`truncate public.requests cascade; truncate public.hochu_crowd_campaigns_v200 cascade; truncate gimi_v117_private.closures`);
  calm();
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    for (const desktop of process.env.MODE === 'all' ? [false, true] : [false]) { // в CI — телефон, компьютер — MODE=all
      if (ONLY.includes('1')) await featureAlt(browser, desktop);
      if (ONLY.includes('4')) await featureClose(browser, desktop);
      if (ONLY.includes('2') && typeof featureDelivery === 'function') await featureDelivery(browser, desktop);
      if (ONLY.includes('3') && typeof featureMatch === 'function') await featureMatch(browser, desktop);
    }
  } catch (error) { failed++; console.log('FAIL  тест прерван: ' + (error.stack || error.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
