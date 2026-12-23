// ГИММИ v119 в браузере: наличие в предложении — «В наличии», «Под заказ», «Сейчас нет, ожидается».
// Кнопками, на изолированном стенде (stand.cjs): телефон 390 и 320 пикселей, компьютер; продавец, покупатель, второй продавец, посторонний, гость.
// Запуск: STAND_DB=gimi_v117_b node supabase/tests/availability_v119_browser.cjs [папка для скриншотов]   (ONLY=1,2,3 — выбрать разделы)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8149), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 800))); };
const M = '.overlay.show .modal', form = M + ' form';
/* Неразрывные пробелы внутри дат при сравнении текста приводим к обычным. */
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\u00A0/g, ' ').replace(/\n+/g, ' / ') || '');
/* С версии 161 карточка предложения открывается из строки «Комнаты сделки»: перед обращением к ней нажимаем строку. */
const unfold = async (page, sel) => { const m = /\[data-offer-id="([^"]+)"\]/.exec(sel); if (m) await S.showOffer(page, m[1]); return !!m; };
const blockText = async (page, sel) => (await unfold(page, sel), page.evaluate(s => document.querySelector(s)?.innerText.replace(/\u00A0/g, ' ').replace(/\s*\n+\s*/g, ' / ') || '', sel));
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shotOf = async (page, sel, name) => { if (!SHOTS) return; await unfold(page, sel); const el = page.locator(sel).first(); if (await el.count()) { await el.scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const one = sql => admin(sql);
const press = async (page, selector, wait = 700) => { if (!await unfold(page, selector)) await S.hideOffer(page); const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
/* Давняя гонка при медленной загрузке стилей, не связанная с этой версией (исправлена в chat-comfort-v54.js, оставлено на случай старого кэша). */
const pageErrs = st => st.pageErrors.filter(e => e !== '$ is not defined');
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const seedWish = (who, title, fields = {}) => { calm(); const f = { title, description: '', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.requests (buyer_id, ${cols.join(', ')}) values (${q(who.id)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, fields = {}) => { const f = { price: 65000, description: 'Новый, гарантия год', ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.offers (request_id, seller_id, ${cols.join(', ')}) values (${q(wish)}, ${q(who.id)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning id`).trim(); };
const avail = (who, action, data) => S.rpc(who, 'gimi_offer_availability_v119', { p_action: action, p_data: data });
const day = k => one(`select (gimi_v119_private.today() + (${k}))::text`);
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
/* Ожидаемый текст срока считаем здесь независимо от кода сайта. */
const ru = (from, to) => { const [ay, am, ad] = from.split('-').map(Number); if (!to || to === from) return `${ad} ${MONTHS[am - 1]} ${ay}`; const [by, bm, bd] = to.split('-').map(Number); if (ay === by && am === bm) return `${ad}–${bd} ${MONTHS[bm - 1]} ${by}`; if (ay === by) return `${ad} ${MONTHS[am - 1]} — ${bd} ${MONTHS[bm - 1]} ${by}`; return `${ad} ${MONTHS[am - 1]} ${ay} — ${bd} ${MONTHS[bm - 1]} ${by}`; };
const row = offer => one(`select status || '|' || coalesce(expected_from::text, '') || '|' || coalesce(expected_to::text, '') || '|' || coalesce(note, '') || '|' || revision || '|' || term_revision from gimi_v119_private.availability where offer_id = ${q(offer)}`);
const notices = (who, title, offer) => count('public.notifications', `recipient_id = ${q(who.id)} and title = ${q(title)} and offer_id = ${q(offer)}`);
const openWish = async (page, id, wait = 2200) => { await page.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, id); await page.waitForTimeout(wait); };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(1800); };
const blockOf = offer => `${M} :is(#requestOffers, .g-room-card) [data-offer-id="${offer}"] [data-avail-v119]`;
const waitState = (page, offer, state) => page.waitForFunction(([sel, st]) => { const el = document.querySelector(sel); return el && !el.hidden && el.dataset.state === st && !el.hasAttribute('aria-busy'); }, [blockOf(offer), state], { timeout: 9000 }).then(() => true).catch(() => false);
const fits = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), wide = [...document.querySelectorAll('[data-avail-v119], [data-avail-v119] button, [data-avail-editor-v119], [data-avail-form-block-v119], [data-avail-form-block-v119] input, .avail-compare-v119, .avail-select-v119, .avail-history-v119')].filter(e => e.offsetParent !== null && ((e.tagName !== 'INPUT' && e.scrollWidth > e.clientWidth + 1) || e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (e.parentElement && e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1))).map(e => (e.className || e.tagName) + ':' + (e.innerText || '').slice(0, 30)); return { width: innerWidth, page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide }; });
const fitOk = f => f.page && f.modal && !f.wide.length;
/* Сеть: «запрос не дошёл» и «сервер выполнил, но ответ потерялся». */
const rpcUrl = name => `**/rest/v1/rpc/${name}`;
const dropOnce = async (page, name, filter = () => true) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || route.request().method() !== 'POST' || !filter(args)) return route.fallback(); used = true; await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };
const loseAnswerOnce = async (page, st, name, filter = () => true) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if (used || route.request().method() !== 'POST' || !filter(args)) return route.fallback(); used = true; try { S.rpc(st.who, name, args); } catch (e) { console.log('    (сервер отклонил запрос до потери ответа: ' + e.message.slice(0, 120) + ')'); } await route.abort('internetdisconnected'); }; await page.route(rpcUrl(name), handler); return () => page.unroute(rpcUrl(name), handler); };
const fillOffer = async (page, price, text) => {
  await page.fill(form + ' [name=price]', String(price)); await page.fill(form + ' [name=description]', text);
  for (const el of await page.locator(form + ' select[required], ' + form + ' input[required]').all()) {
    if (!await el.isVisible()) continue;
    if (['file', 'date', 'checkbox', 'radio'].includes(await el.getAttribute('type'))) continue;
    if (await el.inputValue().catch(() => 'x')) continue;
    if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption({ index: 1 }).catch(() => {}); else await el.fill('1').catch(() => {});
  }
};
/* Условия предложения (наличие, доставка, гарантия) свёрнуты: раскрываем, как это делает продавец. */
const openOfferForm = async (page, wish) => { await openWish(page, wish); await press(page, M + ' [onclick*="openOffer"]', 1400); await press(page, form + ' details.terms-fold-v87 > summary', 400); };

/* ====================== 1. Полный путь: продавец → покупатель → изменение срока → поступление ====================== */
async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  const buyer = S.addUser('avb' + n), seller = S.addUser('avs' + n), seller2 = S.addUser('avt' + n), oldSeller = S.addUser('avo' + n), stranger = S.addUser('avx' + n);
  console.log(`\n=== 1. НАЛИЧИЕ · ${tag.toUpperCase()} ===`);
  const title = `Электросамокат Ninebot Max G2 ${n}`, wish = seedWish(buyer, title, { budget: 60000 });
  const from1 = day(10), to1 = day(14), from2 = day(20), note1 = 'Едет со склада поставщика в Москве';
  const open = who => S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context });

  console.log('  — продавец: форма предложения');
  const B = await open(seller), b = await B.open();
  await openOfferForm(b, wish);
  const sel = form + ' [name=offer_availability]', vis = name => b.locator(form + ` [name=${name}]`).isVisible();
  const options = await b.locator(sel + ' option').allInnerTexts();
  check(`${tag}: в форме предложения три варианта наличия, третий назван «Сейчас нет, ожидается»`, ['В наличии', 'Под заказ', 'Сейчас нет, ожидается'].every(x => options.includes(x)) && !options.includes('Ожидается поставка'), options);
  check(`${tag}: пока наличие не выбрано, полей срока и комментария нет`, !await vis('avail_v119_from') && !await vis('avail_v119_to') && !await vis('avail_v119_note'));
  await b.selectOption(sel, 'В наличии'); await b.waitForTimeout(250);
  check(`${tag}: для «В наличии» дата не спрашивается, комментарий доступен`, !await vis('avail_v119_from') && await vis('avail_v119_note'));
  await b.selectOption(sel, 'Ожидается поставка'); await b.waitForTimeout(250);
  check(`${tag}: для «ожидается» появились дата, необязательный конец периода и комментарий; дата обязательна`, await vis('avail_v119_from') && await vis('avail_v119_to') && await vis('avail_v119_note') && await b.evaluate(() => { const f = document.querySelector('#modal form').elements; return f.avail_v119_from.required && !f.avail_v119_to.required && !f.avail_v119_note.required; }));
  const hint = await blockText(b, form + ' [data-avail-form-block-v119]');
  check(`${tag}: продавцу объяснено: дата предполагаемая, это поступление к нему, а не доставка покупателю`, /предполагаемую дату или период, когда товар поступит к (вам|тебе)/.test(hint) && /Срок доставки покупателю указывается отдельно/.test(hint), hint);
  await fillOffer(b, 54000, 'Ninebot Max G2, новый, гарантия год');
  await b.selectOption(sel, 'Ожидается поставка');
  await b.evaluate(() => { document.querySelector('#modal form details.terms-fold-v87').open = false; });
  await press(b, form + ' [type=submit]', 1300);
  check(`${tag}: если блок условий свёрнут, а дата не указана — блок раскрывается и поле даты получает внимание`, await b.evaluate(() => document.querySelector('#modal form details.terms-fold-v87').open && document.activeElement?.name === 'avail_v119_from'), await b.evaluate(() => document.activeElement?.name || document.activeElement?.tagName));
  check(`${tag}: без даты предложение не отправляется`, count('public.offers', `request_id = ${q(wish)}`) === 0 && await b.evaluate(() => !document.querySelector('#modal form')?.elements.avail_v119_from.checkValidity()));
  await b.fill(form + ' [name=avail_v119_from]', day(-2)); await press(b, form + ' [type=submit]', 1300);
  check(`${tag}: прошедшая дата не принимается`, count('public.offers', `request_id = ${q(wish)}`) === 0 && await b.locator(form).count() > 0);
  await b.fill(form + ' [name=avail_v119_from]', from1); await b.fill(form + ' [name=avail_v119_to]', day(5)); await press(b, form + ' [type=submit]', 1600);
  check(`${tag}: конец периода раньше начала — понятная ошибка, ничего не отправлено`, count('public.offers', `request_id = ${q(wish)}`) === 0 && /Конец периода не может быть раньше начала/.test(await toastText(b) + await modalText(b)), (await toastText(b)) + ' | ' + (await modalText(b)).slice(-300));
  await b.fill(form + ' [name=avail_v119_to]', to1); await b.fill(form + ' [name=avail_v119_note]', note1);
  await shotOf(b, form + ' [data-avail-form-block-v119]', pre + '-01-offer-form');
  check(`${tag}: блок срока в форме помещается по ширине`, fitOk(await fits(b)), await fits(b));
  let undo = await dropOnce(b, 'gimi_offer_send_v119'); await press(b, form + ' [type=submit]', 2600); await undo();
  check(`${tag}: обрыв связи при отправке — ничего не создано, форма осталась заполненной`, count('public.offers', `request_id = ${q(wish)}`) === 0 && await b.locator(form + ' [name=avail_v119_from]').count() > 0 && await b.locator(form + ' [name=avail_v119_from]').inputValue() === from1, { toast: await toastText(b) });
  await press(b, form + ' [type=submit]', 4200);
  const offer = one(`select id from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`);
  check(`${tag}: повтор отправил предложение и наличие одной операцией (одна запись)`, count('public.offers', `request_id = ${q(wish)}`) === 1 && row(offer) === `expected|${from1}|${to1}|${note1}|1|1`, { row: offer && row(offer), toast: await toastText(b), errors: B.errors.slice(-3) });
  check(`${tag}: новое предложение не шлёт покупателю отдельного уведомления о наличии`, count('public.notifications', `recipient_id = ${q(buyer.id)} and offer_id = ${q(offer)} and title like 'Продавец %'`) === 0);

  console.log('  — продавец: ответ сервера потерян, повторная отправка');
  const wishLost = seedWish(buyer, `Чехол для самоката ${n}`, { budget: 3000 });
  await reload(b); await openOfferForm(b, wishLost);
  await fillOffer(b, 2500, 'Чехол влагозащитный'); await b.selectOption(sel, 'Ожидается поставка'); await b.fill(form + ' [name=avail_v119_from]', from1);
  undo = await loseAnswerOnce(b, B, 'gimi_offer_send_v119'); await press(b, form + ' [type=submit]', 2600); await undo();
  const lostNow = count('public.offers', `request_id = ${q(wishLost)}`);
  if (await b.locator(form + ' [type=submit]').count()) await press(b, form + ' [type=submit]', 3200);
  const lostText = (await toastText(b)) + ' | ' + (await modalText(b)).slice(-260);
  check(`${tag}: потерянный ответ и повтор не создают второго предложения и второй записи о наличии`, lostNow === 1 && count('public.offers', `request_id = ${q(wishLost)}`) === 1 && count('gimi_v119_private.availability', `offer_id in (select id from public.offers where request_id = ${q(wishLost)})`) === 1 && count('gimi_v119_private.availability_history', `offer_id in (select id from public.offers where request_id = ${q(wishLost)})`) === 1, lostText);
  check(`${tag}: повтор после потерянного ответа завершается как обычная отправка, без технических сообщений`, /Предложение отправлено/.test(lostText) && !/duplicate key|violates|constraint/i.test(lostText) && !await b.locator(form + ' [name=avail_v119_from]').count(), lostText);

  console.log('  — покупатель: карточка предложения и ответ');
  const A = await open(buyer), a = await A.open();
  await openWish(a, wish, 2600);
  const blk = blockOf(offer); await waitState(a, offer, 'expected');
  let text = await blockText(a, blk);
  check(`${tag}: покупатель видит «Сейчас нет, ожидается» и срок`, text.includes('Сейчас нет, ожидается') && text.includes('Предполагаемая дата поступления к продавцу: ' + ru(from1, to1)), text);
  check(`${tag}: дата помечена как предполагаемая; поступление к продавцу отделено от доставки покупателю`, /Дата предполагаемая и может измениться/.test(text) && /срок поступления товара к продавцу, а не доставки (вам|тебе)/.test(text), text);
  check(`${tag}: комментарий продавца показан`, text.includes('Комментарий продавца: ' + note1), text);
  check(`${tag}: покупателю предложены «Готов ждать» и «Нужен раньше» с пояснением, что это не выбор`, await a.locator(blk + ' [data-avail-act=wait]').isVisible() && await a.locator(blk + ' [data-avail-act=sooner]').isVisible() && /Это не выбор продавца и не покупка/.test(text), text);
  check(`${tag}: строка «Наличие» из текста описания не дублирует блок`, await a.evaluate(id => ![...document.querySelectorAll(`#modal [data-offer-id="${id}"] .spec-list-v51 dt`)].some(dt => dt.textContent.trim() === 'Наличие'), offer));
  await shotOf(a, blk, pre + '-02-buyer-card');
  check(`${tag}: блок наличия в карточке помещается по ширине`, fitOk(await fits(a)), await fits(a));
  const dealsBefore = count('public.deals');
  undo = await dropOnce(a, 'gimi_offer_availability_v119', x => x.p_action === 'answer'); await press(a, blk + ' [data-avail-act=wait]', 1500); await undo();
  check(`${tag}: обрыв связи при ответе — ответ не сохранён, кнопки снова доступны, причина названа`, count('gimi_v119_private.wait_answers', `offer_id = ${q(offer)}`) === 0 && await a.locator(blk + ' [data-avail-act=wait]').isEnabled() && /Нет связи с сервером/.test(await toastText(a)), await toastText(a));
  undo = await loseAnswerOnce(a, A, 'gimi_offer_availability_v119', x => x.p_action === 'answer'); await press(a, blk + ' [data-avail-act=wait]', 1500); await undo();
  await press(a, blk + ' [data-avail-act=wait]', 1600);
  text = await blockText(a, blk);
  check(`${tag}: «Готов ждать» сохранён один раз даже после потерянного ответа и повтора`, one(`select answer || '|' || term_revision from gimi_v119_private.wait_answers where offer_id = ${q(offer)}`) === 'wait|1' && notices(seller, 'Покупатель готов ждать', offer) === 1 && /Твой ответ: готов ждать/.test(text), { text, toast: await toastText(a) });
  check(`${tag}: «Готов ждать» не выбирает продавца и не закрывает желание`, count('public.deals') === dealsBefore && one(`select status from public.requests where id = ${q(wish)}`) === 'open' && await a.locator(`${M} .g-room-sheet [data-action="room-select"][data-offer="${offer}"]`).count() > 0);
  await shotOf(a, blk, pre + '-03-buyer-answered');

  console.log('  — продавец: видит ответ, меняет срок');
  await reload(b); await openWish(b, wish, 2600); await waitState(b, offer, 'expected');
  text = await blockText(b, blk);
  check(`${tag}: продавец видит своё предложение с ответом покупателя и действиями`, /Покупатель готов ждать/.test(text) && /Это не выбор продавца/.test(text) && await b.locator(blk + ' [data-avail-act=edit]').isVisible() && await b.locator(blk + ' [data-avail-act=arrived]').isVisible() && !await b.locator(blk + ' [data-avail-act=wait]').count(), text);
  await shotOf(b, blk, pre + '-04-seller-card');
  await b.evaluate(() => { closeModal(); return openNotifications(); }); await b.waitForTimeout(1600);
  for (const tab of await b.locator(M + ' .notice-tabs-v36 button').all()) { if (await b.locator(M + ' [onclick*="gimiAvailOpenV119"]').count()) break; await tab.click(); await b.waitForTimeout(400); }
  await b.evaluate(() => document.querySelectorAll('#modal details').forEach(d => { d.open = true; }));
  check(`${tag}: уведомление продавцу об ответе ведёт к предложению`, await b.locator(M + ' [onclick*="gimiAvailOpenV119"]').count() === 1 && /Открыть предложение/.test(await blockText(b, M + ' [onclick*="gimiAvailOpenV119"]')), (await modalText(b)).slice(0, 400));
  await press(b, M + ' [onclick*="gimiAvailOpenV119"]', 2800);
  check(`${tag}: по кнопке из уведомления открыто желание с этим предложением, уведомление прочитано`, await b.locator(blk).isVisible() && count('public.notifications', `recipient_id = ${q(seller.id)} and offer_id = ${q(offer)} and title = 'Покупатель готов ждать' and read_at is not null`) === 1, { visible: await b.locator(blk).count(), errors: B.errors.slice(-3) });
  await waitState(b, offer, 'expected');
  await press(b, blk + ' [data-avail-act=edit]', 900);
  const ed = M + ' [data-avail-form-v119]';
  check(`${tag}: в правке наличия подставлены текущие значения`, await b.locator(ed + ' [name=avail_status]').inputValue() === 'expected' && await b.locator(ed + ' [name=avail_from]').inputValue() === from1 && await b.locator(ed + ' [name=avail_to]').inputValue() === to1 && await b.locator(ed + ' [name=avail_note]').inputValue() === note1);
  check(`${tag}: продавца предупреждают, что покупателя попросят подтвердить ответ`, /после изменения срока его попросят подтвердить ответ/.test(await modalText(b)));
  await shotOf(b, ed, pre + '-05-editor');
  check(`${tag}: окно правки помещается по ширине`, fitOk(await fits(b)), await fits(b));
  await b.fill(ed + ' [name=avail_from]', ''); await press(b, ed + ' [type=submit]', 700);
  check(`${tag}: правка без даты не сохраняется, причина показана в окне`, row(offer) === `expected|${from1}|${to1}|${note1}|1|1` && /Укажи(те)? предполагаемую дату поступления/.test(await blockText(b, ed + ' [data-avail-error-v119]')));
  await b.fill(ed + ' [name=avail_from]', from2); await b.fill(ed + ' [name=avail_to]', '');
  undo = await loseAnswerOnce(b, B, 'gimi_offer_availability_v119', x => x.p_action === 'set'); await press(b, ed + ' [type=submit]', 1500); await undo();
  check(`${tag}: потерянный ответ при сохранении — окно осталось, названа причина`, await b.locator(ed).count() > 0 && /Нет связи с сервером/.test(await blockText(b, ed + ' [data-avail-error-v119]')), await blockText(b, ed + ' [data-avail-error-v119]'));
  await press(b, ed + ' [type=submit]', 1800);
  const afterRetry = (await b.locator(ed).count()) ? await blockText(b, ed + ' [data-avail-error-v119]') : '';
  if (await b.locator(ed).count()) { /* сервер уже сохранил: окно сообщает, что данные изменились, и подгружает свежие */ await b.waitForTimeout(900); await press(b, ed + ' [type=submit]', 1800); }
  check(`${tag}: срок изменён один раз (одна новая версия, одно уведомление покупателю)`, row(offer) === `expected|${from2}||${note1}|2|2` && notices(buyer, 'Продавец изменил срок поступления', offer) === 1 && count('gimi_v119_private.availability_history', `offer_id = ${q(offer)}`) === 2, { row: row(offer), afterRetry, n: notices(buyer, 'Продавец изменил срок поступления', offer) });
  check(`${tag}: после сохранения продавец вернулся к желанию, блок обновлён`, await b.locator(blk).isVisible() && (await blockText(b, blk)).includes(ru(from2)) && /Ждём подтверждения покупателя/.test(await blockText(b, blk)), await blockText(b, blk));
  check(`${tag}: появилась ссылка «История наличия»`, await b.locator(blk + ' [data-avail-act=history]').isVisible());
  await press(b, blk + ' [data-avail-act=history]', 800);
  const hist = await modalText(b);
  check(`${tag}: история показывает прежний и новый срок и поясняет время`, hist.includes(ru(from1, to1)) && hist.includes(ru(from2)) && /Изменён срок или наличие/.test(hist) && /Указано наличие/.test(hist) && /по часовому поясу (вашего|твоего) устройства/.test(hist), hist);
  await shotOf(b, M + ' .avail-history-v119', pre + '-06-history');
  check(`${tag}: окно истории помещается по ширине`, fitOk(await fits(b)), await fits(b));
  await b.evaluate(() => arrowBackV50()); await b.waitForTimeout(1200);
  check(`${tag}: «Назад» из истории возвращает к желанию`, await b.locator(blk).isVisible(), (await modalText(b)).slice(0, 200));

  console.log('  — покупатель: срок изменился после «Готов ждать»');
  await reload(a);
  await a.evaluate(() => openNotifications()); await a.waitForTimeout(1600);
  for (const tab of await a.locator(M + ' .notice-tabs-v36 button').all()) { if (await a.locator(M + ' [onclick*="gimiAvailOpenV119"]').count()) break; await tab.click(); await a.waitForTimeout(400); }
  await a.evaluate(() => document.querySelectorAll('#modal details').forEach(d => { d.open = true; }));
  const noteText = await modalText(a);
  check(`${tag}: покупатель получил одно уведомление об изменении срока с прежним и новым значением`, await a.locator(M + ' [onclick*="gimiAvailOpenV119"]').count() === 1 && /Продавец изменил срок поступления/.test(noteText) && noteText.includes(ru(from2)), noteText.slice(0, 500));
  await press(a, M + ' [onclick*="gimiAvailOpenV119"]', 3000); await waitState(a, offer, 'expected');
  text = await blockText(a, blk);
  check(`${tag}: по уведомлению открыто предложение; показано «было → стало» и просьба подтвердить`, text.includes('Продавец изменил срок') && text.includes(`Было: ${ru(from1, to1)} → стало: ${ru(from2)}`) && /Подтверди(те)?, что ждать по-прежнему удобно/.test(text) && /Подтверждаю: готов ждать/.test(text), text);
  await shotOf(a, blk, pre + '-07-buyer-changed');
  check(`${tag}: блок с изменением срока помещается по ширине`, fitOk(await fits(a)), await fits(a));
  /* Пока покупатель смотрит, продавец ещё раз меняет срок: ответ на устаревший срок сервер не принимает. */
  const from3 = day(25); calm(); avail(seller, 'set', { offer_id: offer, status: 'expected', expected_from: from3, note: note1 });
  await press(a, blk + ' [data-avail-act=wait]', 2600);
  text = await blockText(a, blk);
  check(`${tag}: ответ на устаревший срок не записан; покупателю показан новый срок`, one(`select term_revision::text from gimi_v119_private.wait_answers where offer_id = ${q(offer)}`) === '1' && text.includes(ru(from3)) && /Подтверждаю: готов ждать/.test(text), { text, toast: await toastText(a) });
  check(`${tag}: повторное изменение срока не плодит уведомления: непрочитанное обновлено`, count('public.notifications', `recipient_id = ${q(buyer.id)} and offer_id = ${q(offer)} and title = 'Продавец изменил срок поступления' and read_at is null`) <= 1 && notices(buyer, 'Продавец изменил срок поступления', offer) <= 2, notices(buyer, 'Продавец изменил срок поступления', offer));
  await press(a, blk + ' [data-avail-act=wait]', 1800);
  text = await blockText(a, blk);
  check(`${tag}: подтверждение на новый срок сохранено`, one(`select answer || '|' || term_revision from gimi_v119_private.wait_answers where offer_id = ${q(offer)}`) === 'wait|3' && /Твой ответ: готов ждать/.test(text) && !/Продавец изменил срок/.test(text), text);
  await press(a, blk + ' [data-avail-act=sooner]', 1800);
  check(`${tag}: ответ можно изменить на «Нужен раньше»; продавец получает уведомление`, one(`select answer from gimi_v119_private.wait_answers where offer_id = ${q(offer)}`) === 'sooner' && /Твой ответ: нужен раньше/.test(await blockText(a, blk)) && notices(seller, 'Покупателю нужно раньше', offer) === 1, await blockText(a, blk));

  console.log('  — срок прошёл');
  admin(`update gimi_v119_private.availability set expected_from = gimi_v119_private.today() - 3, expected_to = null where offer_id = ${q(offer)}`);
  await reload(a); await openWish(a, wish, 2600); await waitState(a, offer, 'overdue');
  text = await blockText(a, blk);
  check(`${tag}: после прошедшей даты покупатель видит «Срок поступления требует уточнения»`, /Срок поступления требует уточнения/.test(text) && !await a.locator(blk + ' [data-avail-act=wait]').count() && await a.locator(blk + ' [data-avail-act=chat]').isVisible(), text);
  await shotOf(a, blk, pre + '-08-overdue');
  await reload(b); await openWish(b, wish, 2600); await waitState(b, offer, 'overdue');
  text = await blockText(b, blk);
  check(`${tag}: продавцу предложено обновить дату или отметить поступление`, /Срок поступления требует уточнения/.test(text) && /Обнови дату или отметь, что товар поступил/.test(text) && await b.locator(blk + ' [data-avail-act=edit]').isVisible() && await b.locator(blk + ' [data-avail-act=arrived]').isVisible(), text);

  console.log('  — продавец: товар поступил');
  await press(b, blk + ' [data-avail-act=arrived]', 500);
  check(`${tag}: «Товар поступил» требует подтверждения вторым нажатием`, row(offer).startsWith('expected|') && /Подтвердить: товар поступил/.test(await blockText(b, blk + ' [data-avail-act=arrived]')));
  await press(b, blk + ' [data-avail-act=arrived]', 1800);
  text = await blockText(b, blk);
  check(`${tag}: после подтверждения — «В наличии», покупателю одно уведомление`, row(offer).startsWith('in_stock|||') && /В наличии/.test(text) && /поступил/.test(text) && notices(buyer, 'Товар поступил к продавцу', offer) === 1 && !await b.locator(blk + ' [data-avail-act=arrived]').count(), { text, row: row(offer) });
  await reload(a); await openWish(a, wish, 2600); await waitState(a, offer, 'in_stock');
  text = await blockText(a, blk);
  check(`${tag}: покупатель видит «В наличии», вопроса о сроке больше нет`, /В наличии/.test(text) && !/Сейчас нет/.test(text) && !await a.locator(blk + ' [data-avail-act=wait]').count() && !await a.locator(blk + ' [data-avail-act=sooner]').count(), text);

  console.log('  — старые предложения, сравнение, сводка выбора');
  const offerOld = seedOffer(oldSeller, wish, { price: 58000, description: 'Привезу завтра, новый' });
  const offer2 = seedOffer(seller2, wish, { price: 56500, description: 'Условия предложения:\nНаличие: В наличии\n\nНовый, чек' });
  calm(); avail(seller, 'set', { offer_id: offer, status: 'expected', expected_from: from2, expected_to: day(27), note: 'Вторая партия' });
  await reload(a); await openWish(a, wish, 3000); await waitState(a, offer, 'expected');
  const oldText = await blockText(a, blockOf(offerOld)), textTerm = await blockText(a, blockOf(offer2));
  check(`${tag}: старое предложение без данных показано нейтрально — «Наличие уточняется»`, /Наличие уточняется/.test(oldText) && !/ожидается|В наличии/.test(oldText) && !await a.locator(blockOf(offerOld) + ' [data-avail-act=wait]').count(), oldText);
  check(`${tag}: старое предложение с наличием в тексте описания показывает его как раньше`, /Наличие: в наличии/.test(textTerm), textTerm);
  check(`${tag}: список предложений помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await press(a, M + ' [data-action="room-view"][data-view="cmp"]', 600); await press(a, M + ' [data-action="room-detail-cmp"]', 2000);
  const cmpRow = await blockText(a, M + ' .avail-compare-row-v119'), cmpBox = await blockText(a, M + ' .avail-compare-v119');
  check(`${tag}: в сравнении есть строка «Наличие и срок» по каждому предложению`, cmpRow.includes('Наличие и срок') && cmpRow.includes('Сейчас нет, ожидается') && cmpRow.includes('предполагаемо ' + ru(from2, day(27))) && /Уточняется/.test(cmpRow) && /В наличии/.test(cmpRow), cmpRow || (await modalText(a)).slice(0, 400));
  check(`${tag}: над таблицей — короткая сводка наличия с пояснением про поступление и доставку`, cmpBox.includes('Сейчас нет, ожидается') && /срок, когда товар появится у продавца, а не срок доставки (вам|тебе)/.test(cmpBox), cmpBox);
  await shotOf(a, M + ' .avail-compare-v119', pre + '-09-compare');
  check(`${tag}: сводка наличия в сравнении помещается по ширине`, fitOk(await fits(a)), await fits(a));
  await a.evaluate(() => arrowBackV50()); await a.waitForTimeout(1200);
  check(`${tag}: «Назад» из сравнения возвращает к желанию`, (await unfold(a, blk), await a.locator(blk).isVisible()), (await modalText(a)).slice(0, 200));
  await a.evaluate(id => openSelectionV58(id), offer); await a.waitForTimeout(1100);
  const selText = await blockText(a, M + ' .avail-select-v119');
  check(`${tag}: в сводке перед выбором сказано, что товара сейчас нет, и назван предполагаемый срок`, /Товара сейчас нет/.test(selText) && selText.includes(ru(from2, day(27))) && /Выбирая продавца, (вы соглашаетесь|ты соглашаешься) ждать поступления/.test(selText) && /срок доставки (вам|тебе) считается отдельно/.test(selText), selText || (await modalText(a)).slice(0, 400));
  await shotOf(a, M + ' .avail-select-v119', pre + '-10-selection');
  check(`${tag}: сводка выбора помещается по ширине`, fitOk(await fits(a)), await fits(a));
  check(`${tag}: открытие сводки ничего не подтверждает`, count('public.deals', `request_id = ${q(wish)}`) === 0);
  await press(a, M + ' [data-select-confirm-v122]', 4000);
  const deal = one(`select id from public.deals where request_id = ${q(wish)}`);
  check(`${tag}: при выборе продавца наличие и срок записаны в условия сделки`, !!deal && one(`select status || '|' || expected_from || '|' || expected_to || '|' || term_revision from gimi_v119_private.deal_terms where deal_id = ${q(deal)}`) === `expected|${from2}|${day(27)}|${one(`select term_revision::text from gimi_v119_private.availability where offer_id = ${q(offer)}`)}`, { deal });
  calm(); avail(seller, 'set', { offer_id: offer, status: 'expected', expected_from: day(40), note: 'Вторая партия' });
  check(`${tag}: позднее изменение срока не меняет записанные условия сделки`, one(`select expected_from::text from gimi_v119_private.deal_terms where deal_id = ${q(deal)}`) === from2);

  console.log('  — старое предложение: продавец указывает наличие; посторонний и гость');
  const O = await open(oldSeller), o = await O.open();
  const wishOpen = seedWish(buyer, `Шлем для самоката ${n}`, { budget: 5000 }), offerOpen = seedOffer(oldSeller, wishOpen, { price: 4500, description: 'Шлем, размер M' });
  await reload(o); await openWish(o, wishOpen, 2600); await waitState(o, offerOpen, 'unknown');
  text = await blockText(o, blockOf(offerOpen));
  check(`${tag}: продавец старого предложения видит «Наличие уточняется» и кнопку «Указать наличие»`, /Наличие уточняется/.test(text) && /Указать наличие/.test(text), text);
  check(`${tag}: в своём предложении нет строки «Уточни у продавца», кнопка «Указать наличие» видна`, !await o.locator(M + ' [data-ask-v158]').count() && await o.locator(blockOf(offerOpen) + ' [data-avail-act=edit]').isVisible());
  await press(o, blockOf(offerOpen) + ' [data-avail-act=edit]', 900);
  await press(o, ed + ' [type=submit]', 600);
  check(`${tag}: без выбора наличия сохранить нельзя`, count('gimi_v119_private.availability', `offer_id = ${q(offerOpen)}`) === 0 && /Выбери(те)? наличие/.test(await blockText(o, ed + ' [data-avail-error-v119]')));
  await o.selectOption(ed + ' [name=avail_status]', 'to_order'); await o.waitForTimeout(200);
  check(`${tag}: для «Под заказ» дата не спрашивается`, !await o.locator(ed + ' [name=avail_from]').isVisible() && await o.locator(ed + ' [name=avail_note]').isVisible());
  await press(o, ed + ' [type=submit]', 1900);
  check(`${tag}: наличие старого предложения сохранено, блок обновлён`, row(offerOpen) === 'to_order||||1|1' && /Под заказ/.test(await blockText(o, blockOf(offerOpen))), { row: row(offerOpen), text: await blockText(o, blockOf(offerOpen)) });
  const X = await open(stranger), x = await X.open();
  await openWish(x, wishOpen, 2400);
  check(`${tag}: посторонний не видит ни чужого предложения, ни его наличия`, !await x.locator(M + ' [data-avail-v119]').count() && (avail(stranger, 'get', { offer_ids: [offerOpen, offer] }).items || []).length === 0 && (avail(stranger, 'get', { request_id: wishOpen }).items || []).length === 0);
  const denied = (who, action, data) => { try { avail(who, action, data); return false; } catch (e) { return e.message; } };
  check(`${tag}: посторонний и второй продавец не могут менять чужое наличие или отвечать за покупателя прямым запросом`, !!denied(stranger, 'set', { offer_id: offerOpen, status: 'in_stock' }) && !!denied(seller2, 'arrived', { offer_id: offer }) && !!denied(stranger, 'answer', { offer_id: offer, answer: 'wait', term_revision: 1 }) && !!denied(seller, 'answer', { offer_id: offer, answer: 'wait', term_revision: 1 }) && !!denied(buyer, 'set', { offer_id: offerOpen, status: 'in_stock' }) && row(offerOpen) === 'to_order||||1|1');
  const G = await S.openBrowser(browser, { desktop, origin: ORIGIN, context }), g = await G.open('?wish=' + wishOpen); await g.waitForSelector(M, { timeout: 15000 }).catch(() => {}); await g.waitForTimeout(2000);
  check(`${tag}: гость не получает данных о наличии и не вызывает функцию`, !await g.locator('[data-avail-v119]').count() && !G.log.includes('RPC gimi_offer_availability_v119') && !!denied(null, 'get', { offer_ids: [offerOpen] }), G.log.filter(l => /v119/.test(l)));

  console.log('  — смена аккаунта на одном устройстве');
  const known = await a.evaluate(id => !!gimiAvailabilityV119.state(id), offer);
  await a.evaluate(() => { closeModal(); return signOut(); }); const rightAfter = await a.evaluate(id => gimiAvailabilityV119.state(id) === null, offer); await a.waitForTimeout(2000);
  check(`${tag}: сразу после выхода данные о наличии не остаются в памяти страницы`, known && rightAfter && await a.evaluate(id => gimiAvailabilityV119.state(id) === null, offer) && !await a.locator('[data-avail-v119]:not([hidden])').count(), { known, rightAfter });

  const all = { A, B, O, X, G };
  check(`${tag}: ошибок страницы и необработанных запросов нет`, !Object.values(all).some(v => pageErrs(v).length || v.unhandled.length), { page: Object.entries(all).map(([k, v]) => k + ':' + pageErrs(v).join('|')), unhandled: Object.values(all).flatMap(v => v.unhandled) });
  for (const v of Object.values(all)) await v.ctx.close();
}

/* ====================== 2. Часовой пояс устройства не сдвигает календарную дату ====================== */
async function zones(browser) {
  console.log('\n=== 2. ЧАСОВЫЕ ПОЯСА ===');
  const n = Date.now() % 100000, buyer = S.addUser('avzb' + n), seller = S.addUser('avzs' + n);
  const wish = seedWish(buyer, `Палатка трёхместная ${n}`, { budget: 20000 }), offer = seedOffer(seller, wish, { price: 18000, description: 'Палатка, новая' });
  const from = day(7), to = day(40); calm(); avail(seller, 'set', { offer_id: offer, status: 'expected', expected_from: from, expected_to: to });
  for (const zone of ['Pacific/Honolulu', 'Asia/Kamchatka', 'Europe/Kaliningrad']) {
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, context: { timezoneId: zone } }), a = await A.open();
    await openWish(a, wish, 2600); await waitState(a, offer, 'expected');
    const text = await blockText(a, blockOf(offer));
    check(`${zone}: срок показан той же календарной датой, что указал продавец`, text.includes('Предполагаемая дата поступления к продавцу: ' + ru(from, to)), text);
    await A.ctx.close();
  }
  /* Продавец в другом поясе: поле даты не мешает указать «сегодня» по времени площадки. */
  const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, context: { timezoneId: 'Pacific/Honolulu' } }), b = await B.open();
  await openWish(b, wish, 2600); await waitState(b, offer, 'expected');
  await press(b, blockOf(offer) + ' [data-avail-act=edit]', 900);
  const ed = M + ' [data-avail-form-v119]', today = day(0);
  await b.fill(ed + ' [name=avail_from]', today); await b.fill(ed + ' [name=avail_to]', ''); await press(b, ed + ' [type=submit]', 1900);
  check('продавец в другом часовом поясе может указать сегодняшнюю дату площадки', row(offer).startsWith(`expected|${today}||`), { row: row(offer), error: await blockText(b, ed + ' [data-avail-error-v119]') });
  await B.ctx.close();
}

/* ====================== 3. Сервер без функции наличия: сайт работает по-старому ====================== */
async function fallback(browser) {
  console.log('\n=== 3. ФУНКЦИИ НА СЕРВЕРЕ НЕТ (ОТКАТ) ===');
  const n = Date.now() % 100000, buyer = S.addUser('avfb' + n), seller = S.addUser('avfs' + n);
  const wish = seedWish(buyer, `Рюкзак походный 60 литров ${n}`, { budget: 9000 });
  const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller }), b = await B.open();
  const gone = route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_offer_send_v119 in the schema cache', details: null, hint: null }) });
  await S.noBatch(b); // иначе чтение наличия уходит общим запросом мимо перехвата
  await b.route(rpcUrl('gimi_offer_send_v119'), gone); await b.route(rpcUrl('gimi_offer_availability_v119'), gone);
  await openOfferForm(b, wish);
  await fillOffer(b, 8000, 'Рюкзак, новый'); await b.selectOption(form + ' [name=offer_availability]', 'Ожидается поставка'); await b.fill(form + ' [name=avail_v119_from]', day(9));
  await press(b, form + ' [type=submit]', 4500);
  const offer = one(`select id from public.offers where request_id = ${q(wish)}`);
  check('без серверной функции предложение уходит прежним способом, наличие остаётся в тексте условий', !!offer && /Наличие: Ожидается поставка/.test(one(`select description from public.offers where id = ${q(offer)}`)) && count('gimi_v119_private.availability', `offer_id = ${q(offer)}`) === 0, { toast: await toastText(b), errors: B.errors.slice(-3) });
  await reload(b); await openWish(b, wish, 2800);
  check('блоки наличия скрыты, страница работает без ошибок', await b.evaluate(() => gimiAvailabilityV119.unavailable && ![...document.querySelectorAll('[data-avail-v119]')].some(e => !e.hidden)) && !pageErrs(B).length, { errs: pageErrs(B) });
  await B.ctx.close();
}

(async () => {
  admin('truncate public.requests cascade'); calm();
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    if (ONLY.includes('1')) for (const mode of [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер', pre: 'd', desktop: true }]) { if (process.env.MODE === 'all' || mode.pre === (process.env.MODE || 'm')) await flow(browser, mode); }
    if (ONLY.includes('2')) await zones(browser);
    if (ONLY.includes('3')) await fallback(browser);
  } catch (error) { failed++; console.log('FAIL  тест прерван: ' + (error.stack || error.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
