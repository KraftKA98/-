// ГИММИ v124 в браузере: отметка «Предложение обновлено» и «Было → Стало» — «Мои дела», список предложений желания, сравнение.
// Кнопками, на изолированном стенде (stand.cjs): телефон 390 и 320, компьютер 1440, вёрстка 430; покупатель, продавцы, посторонний, гость.
// Запуск из рабочей копии: STAND_DB=gimi_v124 node supabase/tests/offer_updated_v124_browser.cjs [папка для скриншотов]   (ONLY=1,2,3 — разделы, MODE=m|s|d)
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT) || 8424, BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
const ONLY = (process.env.ONLY || '1,2,3').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 800))); };
const M = '.overlay.show .modal';
/* Подписи «Было» и «Стало» набраны прописными только оформлением: при сравнении текста приводим их к обычному виду. */
const flat = text => String(text || '').replace(/\u00A0/g, ' ').replace(/\s*\n+\s*/g, ' / ').replace(/БЫЛО/g, 'Было').replace(/СТАЛО/g, 'Стало');
const blockText = async (page, sel) => (await unfold(page, sel), page.evaluate(s => document.querySelector(s)?.innerText || '', sel).then(flat));
const shown = async (page, sel) => (await unfold(page, sel), page.evaluate(s => { const el = document.querySelector(s); return !!el && !el.hidden && el.offsetParent !== null; }, sel));
const toastText = page => page.evaluate(() => document.getElementById('toast')?.innerText || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const one = sql => admin(sql);
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const press = async (page, selector, wait = 700) => { if (!await unfold(page, selector)) await S.hideOffer(page); const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд: посев данных не должен упираться в ограничение частоты */
const TEXT = 'Условия предложения:\nСостояние товара: Новый\nПолучение товара: Самовывоз\nГарантия: Есть\n\nНовый, гарантия год';
const seedWish = (who, title, fields = {}) => { calm(); const f = { title, description: 'Нужен новый, с гарантией', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.requests (buyer_id, ${cols.join(', ')}) values (${q(who.id)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, fields = {}) => { calm(); const f = { price: 65000, description: TEXT, ...fields }, cols = Object.keys(f); return S.runAs(who, `insert into public.offers (request_id, seller_id, ${cols.join(', ')}) values (${q(wish)}, ${q(who.id)}, ${cols.map(k => typeof f[k] === 'string' ? q(f[k]) : f[k]).join(', ')}) returning id`).trim(); };
const api = (who, action, data = {}) => S.rpc(who, 'gimi_offer_updates_v124', { p_action: action, p_data: data });
const avail = (who, action, data) => S.rpc(who, 'gimi_offer_availability_v119', { p_action: action, p_data: data });
const lower = (who, offer, price, expected) => S.rpc(who, 'hochu_auction_lower_v244', { p_offer_id: offer, p_price: price, p_expected_price: expected });
const rev = offer => Number(one(`select revision from gimi_v124_private.revisions where offer_id = ${q(offer)}`));
const seen = (who, offer) => Number(one(`select coalesce((select seen_revision from gimi_v124_private.views where buyer_id = ${q(who.id)} and offer_id = ${q(offer)}), 0)`));
const day = k => one(`select (gimi_v119_private.today() + (${k}))::text`);
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
/* Ожидаемый текст срока считаем здесь независимо от кода сайта. */
const ru = (from, to) => { const [ay, am, ad] = from.split('-').map(Number); if (!to || to === from) return `${ad} ${MONTHS[am - 1]} ${ay}`; const [by, bm, bd] = to.split('-').map(Number); if (ay === by && am === bm) return `${ad}–${bd} ${MONTHS[bm - 1]} ${by}`; if (ay === by) return `${ad} ${MONTHS[am - 1]} — ${bd} ${MONTHS[bm - 1]} ${by}`; return `${ad} ${MONTHS[am - 1]} ${ay} — ${bd} ${MONTHS[bm - 1]} ${by}`; };
/* Закрытие окна возвращает запись истории (history.back): дождаться его, иначе следующая перезагрузка страницы прерывается. */
const closeAll = async page => { await page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); }); await page.waitForFunction(() => !history.state?.gimiBackV63, null, { timeout: 3000 }).catch(() => {}); };
const openWish = async (page, id, wait = 2200) => { await closeAll(page); await page.evaluate(id => showRequest(id), id); await page.waitForTimeout(wait); };
const activity = async (page, wait = 1800) => { await closeAll(page); await page.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); }); await page.waitForTimeout(wait); };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {}); await S.settle(page, 1800, 500); };
const until = async (fn, ms = 9000) => { const end = Date.now() + ms; for (;;) { try { if (await fn()) return true; } catch {} if (Date.now() > end) return false; await new Promise(r => setTimeout(r, 250)); } };
const card = offer => `${M} :is(#requestOffers, .g-room-card) [data-offer-id="${offer}"]`;
/* С версии 161 карточка предложения открывается из строки «Комнаты сделки»: перед обращением к ней нажимаем строку. */
/* Новый аудит, п. 462: в листе суть предложения (вещь, цена, срок) и отметка об изменении стоят сверху, прежняя карточка — ниже. */
const slide = offer => `${M} .g-room-slide.is-now[data-slide="${offer}"]`, lead = offer => slide(offer) + ' .g-room-lead';
const unfold = async (page, sel) => { const m = /\[data-(?:offer-id|slide)="([^"]+)"\]/.exec(sel); if (m) await S.showOffer(page, m[1]); return !!m; };
const rowTag = (page, offer) => page.evaluate(id => document.querySelector(`.overlay.show .g-room-row[data-offer="${id}"] .g-room-tag`)?.textContent || '', offer);
const mark = offer => `${slide(offer)} .g-room-face [data-upd-v124]`;
const wishBox = wish => `#activityContent article.wish-card[data-wish-id="${wish}"] [data-upd-wish-v124]`;
const expand = async (page, sel, wait = 400) => { if (await page.evaluate(s => document.querySelector(s)?.getAttribute('aria-expanded') === 'false', sel)) await press(page, sel, wait); };
const toView = async (page, sel, wait = 1700) => { await unfold(page, sel); await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(wait); };
/* Возврат на вкладку — тот же путь, что и проверка раз в 20 секунд, только без ожидания. */
const comeBack = async (page, wait = 2200) => { await S.settle(page, 3200, 500); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(wait); };
const fits = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show .modal');
  const wide = [...document.querySelectorAll('.upd-v124, .upd-v124 *, .upd-compare-v124, .upd-select-v124, .upd-error-v124, .upd-error-v124 *')].filter(e => e.offsetParent !== null && !e.closest('.offer-comparison-scroll, .g-room-slide:not(.is-now)') && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1 || (!['SPAN', 'B'].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible'))).map(e => (e.className || e.tagName) + ':' + (e.innerText || '').slice(0, 30));
  const small = [...document.querySelectorAll('.upd-v124 button, .upd-error-v124 button')].filter(e => e.offsetParent !== null && e.getBoundingClientRect().height < 43.5).map(e => e.innerText.slice(0, 20) + ':' + Math.round(e.getBoundingClientRect().height));
  return { page: document.documentElement.scrollWidth <= innerWidth + 1, modal: !m || m.scrollWidth <= m.clientWidth + 1, wide, small };
});
const fitOk = f => f.page && f.modal && !f.wide.length && !f.small.length;
const rpcUrl = '**/rest/v1/rpc/gimi_offer_updates_v124';
const intercept = async (page, st, action, mode) => { let used = false; const handler = async route => { let args = {}; try { args = JSON.parse(route.request().postData() || '{}'); } catch {} if ((used && mode !== 'down') || args.p_action !== action) return route.fallback(); used = true; if (mode === 'lost') { try { S.rpc(st.who, 'gimi_offer_updates_v124', args); } catch {} } await route.abort('internetdisconnected'); }; await page.route(rpcUrl, handler); return { undo: () => page.unroute(rpcUrl, handler), used: () => used }; };

/* Желание с торгами (только так продавец сегодня может изменить цену уже отправленного предложения) и двумя предложениями. */
function scene(n, tag) {
  const buyer = S.addUser('upb' + tag + n), seller = S.addUser('ups' + tag + n), seller2 = S.addUser('upt' + tag + n);
  const title = `Электросамокат Ninebot ${tag}${n}`, wish = seedWish(buyer, title);
  S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: wish, p_hours: 24, p_min_step: 100 });
  const o1 = seedOffer(seller, wish), from1 = day(10), to1 = day(14), from2 = day(20), to2 = day(25);
  calm();
  const o2 = S.rpc(seller2, 'gimi_offer_send_v119', { p_offer: { request_id: wish, price: 64000, description: TEXT }, p_availability: { status: 'expected', expected_from: from1, expected_to: to1, note: 'Едет со склада' } }).id;
  return { buyer, seller, seller2, title, wish, o1, o2, from1, to1, from2, to2 };
}
const setTerm = (X, from, to) => avail(X.seller2, 'set', { offer_id: X.o2, status: 'expected', expected_from: from, expected_to: to, note: 'Едет со склада', revision: avail(X.seller2, 'get', { offer_ids: [X.o2] }).items[0].revision });

/* ====================== 1. Полный путь покупателя ====================== */
async function flow(browser, mode) {
  const { tag, pre, desktop = false, context = {} } = mode, n = Date.now() % 100000;
  console.log(`\n=== 1. ПРЕДЛОЖЕНИЕ ОБНОВЛЕНО · ${tag.toUpperCase()} ===`);
  const X = scene(n, pre), { buyer, seller, seller2, wish, o1, o2 } = X;
  const open = who => S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: who, context });
  const A = await open(buyer), a = await A.open();

  console.log('  — новые предложения: отметки нет, просмотр записывается после показа карточки');
  await activity(a);
  check(`${tag}: на карточке желания в «Моих делах» отметки нет — предложения новые, а не изменённые`, !await a.locator(wishBox(wish)).count());
  check(`${tag}: загрузка «Моих дел» просмотром не считается`, seen(buyer, o1) === 0 && seen(buyer, o2) === 0);
  await openWish(a, wish);
  // Замер — до shown(): она открывает карточку продавца, и та на самом деле появляется на экране.
  const before = [seen(buyer, o1), seen(buyer, o2)];
  check(`${tag}: в списке предложений отметок нет`, !await shown(a, mark(o1)) && !await shown(a, mark(o2)));
  await toView(a, lead(o1)); await toView(a, lead(o2));
  check(`${tag}: пока карточки не были на экране, просмотр не записан; после показа — записана версия 1`, (desktop || before.every(x => x === 0)) && await until(() => seen(buyer, o1) === 1 && seen(buyer, o2) === 1), { before, after: [seen(buyer, o1), seen(buyer, o2)] });
  await closeAll(a);

  console.log('  — продавцы изменили условия: отметка в «Моих делах»');
  lower(seller, o1, 63000, 65000); setTerm(X, X.from2, X.to2);
  await reload(a); await activity(a);
  const chip = await blockText(a, wishBox(wish) + ' .upd-chip-v124');
  check(`${tag}: в «Моих делах» на карточке желания — «Обновлено предложений: 2»`, chip === 'Обновлено предложений: 2', chip);
  check(`${tag}: подробности свёрнуты, кнопка «Было → Стало» доступна с клавиатуры и описана`, await a.evaluate(sel => { const b = document.querySelector(sel + ' [data-upd-toggle-v124]'), body = document.querySelector(sel + ' .upd-body-v124'); return !!b && b.tagName === 'BUTTON' && b.getAttribute('aria-expanded') === 'false' && body.hidden && b.getAttribute('aria-controls') === body.id && !!b.getAttribute('aria-label'); }, wishBox(wish)));
  await press(a, wishBox(wish) + ' [data-upd-toggle-v124]', 500);
  const actText = await blockText(a, wishBox(wish));
  check(`${tag}: «Было → Стало» в «Моих делах»: цена 65 000 → 63 000`, /Цена продавца \/ Было ?\/? ?65 000 ₽ \/ Стало ?\/? ?63 000 ₽/.test(actText), actText);
  check(`${tag}: «Было → Стало» в «Моих делах»: срок поступления прежний и новый`, actText.includes(`Наличие / Было / Сейчас нет, ожидается: ${ru(X.from1, X.to1)} / Стало / Сейчас нет, ожидается: ${ru(X.from2, X.to2)}`), actText);
  check(`${tag}: неизменившиеся условия в «Было → Стало» не показаны`, !/Гарантия|Состояние товара|Комментарий о наличии|Фото/.test(actText), actText);
  check(`${tag}: фокус остался на кнопке, состояние «раскрыто» объявлено`, await a.evaluate(sel => document.activeElement === document.querySelector(sel + ' [data-upd-toggle-v124]') && document.activeElement.getAttribute('aria-expanded') === 'true', wishBox(wish)));
  let f = await fits(a); check(`${tag}: «Мои дела» с раскрытыми изменениями помещаются по ширине`, fitOk(f), f);
  await shot(a, pre + '-01-activity');
  check(`${tag}: раскрытие в «Моих делах» просмотром не считается`, seen(buyer, o1) === 1 && seen(buyer, o2) === 1);

  console.log('  — открытие предложений: отметка и «Было → Стало» в карточке');
  await press(a, wishBox(wish) + ' [data-upd-open-v124]', 2600);
  check(`${tag}: «Открыть предложения» открывает желание, строки продавцов помечены «Обновлено» и видны`, await rowTag(a, o1) === 'Обновлено' && await rowTag(a, o2) === 'Обновлено' && await a.evaluate(() => [...document.querySelectorAll('.overlay.show .g-room-row')].some(el => { const box = el.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; })), [await rowTag(a, o1), await rowTag(a, o2)]);
  check(`${tag}: в открытой карточке — отметка об изменении`, await shown(a, mark(o1)) && await shown(a, mark(o2)));
  const cardChip = await blockText(a, mark(o1) + ' .upd-chip-v124');
  check(`${tag}: на карточке — «Предложение обновлено», цена в карточке уже новая`, cardChip === 'Предложение обновлено' && /63 000 ₽/.test(await blockText(a, lead(o1))), cardChip);
  await press(a, mark(o1) + ' [data-upd-toggle-v124]', 1700);   /* покупатель читает раскрытое «Было → Стало» */
  const cardText = await blockText(a, mark(o1));
  check(`${tag}: в карточке «Было 65 000 ₽ → Стало 63 000 ₽»`, /Цена продавца \/ Было ?\/? ?65 000 ₽ \/ Стало ?\/? ?63 000 ₽/.test(cardText), cardText);
  await toView(a, lead(o2), 600);
  await press(a, mark(o2) + ' [data-upd-toggle-v124]', 400);
  const card2 = await blockText(a, mark(o2));
  check(`${tag}: у второго предложения — прежний и новый срок поступления`, card2.includes(ru(X.from1, X.to1)) && card2.includes(ru(X.from2, X.to2)) && !/Цена продавца/.test(card2), card2);
  f = await fits(a); check(`${tag}: карточки с отметкой помещаются по ширине`, fitOk(f), f);
  await shot(a, pre + '-02-card');
  check(`${tag}: после показа карточек записана именно показанная версия`, await until(() => seen(buyer, o1) === 2 && seen(buyer, o2) === 2), [seen(buyer, o1), seen(buyer, o2)]);
  check(`${tag}: до закрытия желания отметка остаётся на экране — «Было → Стало» можно дочитать`, await shown(a, mark(o1)) && await shown(a, mark(o2)));

  console.log('  — продавец меняет условия, пока покупатель смотрит');
  await toView(a, lead(o1), 400);
  lower(seller, o1, 62000, 63000);
  await comeBack(a);
  const liveText = await blockText(a, mark(o1));
  check(`${tag}: карточка обновилась без перезагрузки: новая цена и отметка`, /62 000 ₽/.test(await blockText(a, lead(o1))) && /Предложение обновлено/.test(liveText), liveText);
  check(`${tag}: покупателю сказано, что условия изменились у него на глазах`, /Продавец изменил условия, пока ты смотрел/.test(liveText) && await a.evaluate(sel => document.querySelector(sel + ' [data-upd-toggle-v124]')?.getAttribute('aria-expanded') === 'false', mark(o1)), liveText);
  await S.settle(a, 1600, 500);
  check(`${tag}: новая версия сама просмотренной не считается`, rev(o1) === 3 && seen(buyer, o1) === 2, [rev(o1), seen(buyer, o1)]);
  await press(a, mark(o1) + ' [data-upd-toggle-v124]', 500);
  const liveDiff = await blockText(a, mark(o1));
  check(`${tag}: «Было → Стало» сравнивает с тем, что покупатель видел до этого открытия: 65 000 → 62 000`, /Было ?\/? ?65 000 ₽ \/ Стало ?\/? ?62 000 ₽/.test(liveDiff), liveDiff);
  check(`${tag}: раскрыв изменение, покупатель подтвердил просмотр новой версии`, await until(() => seen(buyer, o1) === 3), seen(buyer, o1));
  await shot(a, pre + '-03-live');

  console.log('  — сравнение и сводка перед выбором');
  await S.hideOffer(a); await press(a, M + ' [data-action="room-view"][data-view="cmp"]', 600); await press(a, M + ' [data-action="room-detail-cmp"]', 2400);
  const cmp = await blockText(a, M + ' [data-upd-compare-v124]'), cmpRow = await blockText(a, M + ' .upd-compare-row-v124');
  check(`${tag}: в сравнении — блок «Продавцы изменили условия» с обоими продавцами`, /Продавцы изменили условия/.test(cmp) && (cmp.match(/Предложение обновлено/g) || []).length === 2 && cmp.includes('Тест ' + seller.name) && cmp.includes('Тест ' + seller2.name), cmp);
  check(`${tag}: в таблице сравнения — строка «Обновления»`, /^Обновления/.test(cmpRow) || (await a.evaluate(() => { const row = document.querySelector('.overlay.show .upd-compare-row-v124'); return !!row && !row.hidden && row.querySelectorAll('.upd-chip-v124').length === 2; })), cmpRow);
  await expand(a, M + ` [data-upd-compare-v124] [data-upd-v124="${o2}"] [data-upd-toggle-v124]`);
  const cmpDiff = await blockText(a, M + ` [data-upd-compare-v124] [data-upd-v124="${o2}"]`);
  check(`${tag}: «Было → Стало» в сравнении совпадает со списком предложений`, cmpDiff.includes(ru(X.from1, X.to1)) && cmpDiff.includes(ru(X.from2, X.to2)), cmpDiff);
  f = await fits(a); check(`${tag}: сравнение с отметками помещается по ширине`, fitOk(f), f);
  await shot(a, pre + '-04-compare');
  await press(a, M + ' .back-arrow-v50', 1800);
  check(`${tag}: «Назад» из сравнения возвращает к желанию, отметки на месте`, await shown(a, mark(o1)) && await shown(a, mark(o2)));
  await a.evaluate(id => selectOffer(id), o1); await S.settle(a, 1500, 500);
  const sum = await blockText(a, M + ' [data-upd-select-v124]');
  check(`${tag}: перед выбором продавца — предупреждение с изменением цены`, /Продавец обновил это предложение/.test(sum) && /Цена продавца: 65 000 ₽ → 62 000 ₽/.test(sum), sum);
  f = await fits(a); check(`${tag}: сводка перед выбором помещается по ширине`, fitOk(f), f);
  await press(a, M + ' .back-arrow-v50', 1500);

  console.log('  — закрытие и повторное открытие: отметка снята');
  await closeAll(a); await S.settle(a, 1800, 500);
  check(`${tag}: после просмотра отметки в «Моих делах» больше нет`, !await a.locator(wishBox(wish)).count(), await blockText(a, wishBox(wish)));
  await openWish(a, wish);
  check(`${tag}: при повторном открытии желания отметок нет`, !await shown(a, mark(o1)) && !await shown(a, mark(o2)));
  await closeAll(a); await reload(a); await activity(a);
  check(`${tag}: после перезагрузки страницы отметок тоже нет`, !await a.locator(wishBox(wish)).count() && (api(buyer, 'marks').items || []).length === 0);

  console.log('  — версия, которую покупатель не видел, остаётся непросмотренной');
  setTerm(X, X.from1, X.to1);
  await reload(a); await openWish(a, wish, 1200);
  check(`${tag}: желание открыто, но обновлённая карточка ниже экрана: отметка не снята`, desktop || (seen(buyer, o2) === 2 && rev(o2) === 3), [seen(buyer, o2), rev(o2)]);
  await closeAll(a); await S.settle(a, 1500, 500); await activity(a, 1200);
  check(`${tag}: в «Моих делах» отметка по-прежнему есть`, desktop || /Предложение обновлено/.test(await blockText(a, wishBox(wish))), await blockText(a, wishBox(wish)));
  check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 2. Роли, сеть, смена аккаунта ====================== */
async function edges(browser) {
  const n = Date.now() % 100000;
  console.log('\n=== 2. РОЛИ, СЕТЬ, СМЕНА АККАУНТА · ТЕЛЕФОН 390 ===');
  const X = scene(n, 'e'), { buyer, seller, seller2, wish, o1, o2 } = X, stranger = S.addUser('upx' + n), other = S.addUser('upo' + n);
  const otherWish = seedWish(other, `Наушники ${n}`), o3 = seedOffer(seller, otherWish, { price: 9000 });
  api(buyer, 'seen', { items: [{ offer_id: o1, revision: 1 }, { offer_id: o2, revision: 1 }] });
  lower(seller, o1, 63000, 65000);
  const open = who => S.openBrowser(browser, { origin: ORIGIN, startAs: who });

  console.log('  — продавец, посторонний, гость');
  const B = await open(seller), b = await B.open();
  await openWish(b, wish);
  check('продавец в желании покупателя отметок не видит', !await b.locator(M + ' [data-upd-v124]').count());
  const direct = (page, offer) => page.evaluate(async ([wish, offer]) => { const out = {}; for (const [action, data] of [['marks', {}], ['state', { request_id: wish }], ['seen', { offer_id: offer, revision: 1 }]]) { const r = await db.rpc('gimi_offer_updates_v124', { p_action: action, p_data: data }); out[action] = r.error ? r.error.code : action === 'marks' ? r.data.items.length : 'ok'; } return out; }, [wish, offer]);
  const sellerDirect = await direct(b, o1);
  check('продавец прямыми вызовами не получает отметки покупателя и не может отметить просмотр', sellerDirect.marks === 0 && sellerDirect.state === 'P0002' && sellerDirect.seen === 'P0002', sellerDirect);
  const Z = await open(stranger), z = await Z.open(), strangerDirect = await direct(z, o1);
  check('посторонний: то же самое', strangerDirect.marks === 0 && strangerDirect.state === 'P0002' && strangerDirect.seen === 'P0002', strangerDirect);
  await z.evaluate(() => signOut()); await S.settle(z, 1500, 500);
  const guest = await direct(z, o1);
  check('гость функцию вызвать не может', Object.values(guest).every(v => v !== 'ok' && v !== 0), guest);
  check('чужие попытки ничего не записали', seen(buyer, o1) === 1 && Number(one(`select count(*) from gimi_v124_private.views where offer_id = ${q(o1)}`)) === 1);
  await B.ctx.close(); await Z.ctx.close();

  console.log('  — сеть: запрос не дошёл, ответ потерян');
  const A = await open(buyer), a = await A.open();
  await S.noBatch(a);
  let net = await intercept(a, A, 'state', 'down'); /* чтение повторяется само (data-v151), поэтому связи нет до конца проверки */
  await openWish(a, wish, 2000);
  await until(async () => !!(await blockText(a, M + ' [data-upd-error-v124]')), 25000);
  const note = await blockText(a, M + ' [data-upd-error-v124]');
  check('нет связи при открытии желания: понятное сообщение и «Повторить», список предложений работает', /Не удалось проверить, менялись ли предложения/.test(note) && /Повторить/.test(note) && await a.locator(card(o1)).count() === 1 && !await shown(a, mark(o1)), note);
  let f = await fits(a); check('сообщение об ошибке помещается по ширине', fitOk(f), f);
  check('пока версии не получены, просмотр не записывается', seen(buyer, o1) === 1);
  await net.undo();
  await press(a, M + ' [data-upd-retry-v124]', 1800);
  check('«Повторить»: сообщение исчезло, отметка появилась', !await a.locator(M + ' [data-upd-error-v124]').count() && await shown(a, mark(o1)));
  net = await intercept(a, A, 'seen', 'lost');
  await toView(a, lead(o1), 2200);
  await until(() => net.used());
  check('ответ на отметку просмотра потерян: сервер записал её один раз', net.used() && seen(buyer, o1) === 2 && Number(one(`select count(*) from gimi_v124_private.views where offer_id = ${q(o1)} and buyer_id = ${q(buyer.id)}`)) === 1, [net.used(), seen(buyer, o1)]);
  await net.undo();
  lower(seller, o1, 62000, 63000);
  await closeAll(a); await S.settle(a, 600); await reload(a);
  net = await intercept(a, A, 'seen', 'drop');
  await openWish(a, wish, 1500); await toView(a, lead(o1), 2200);
  await until(() => net.used());
  check('отметка просмотра не дошла до сервера: версия остаётся непросмотренной, ошибок на экране нет', net.used() && seen(buyer, o1) === 2 && !await a.locator(M + ' [data-upd-error-v124]').count(), [net.used(), seen(buyer, o1)]);
  await net.undo();
  check('повтор происходит сам, без действий покупателя', await until(() => seen(buyer, o1) === 3, 12000), seen(buyer, o1));

  console.log('  — сервер без функции (сайт обновлён раньше базы)');
  const C = await open(buyer), c = await C.open();
  await S.noBatch(c); await c.route(rpcUrl, route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.gimi_offer_updates_v124' }) }));
  await activity(c); await openWish(c, wish);
  check('функции на сервере нет: отметок и сообщений об ошибке нет, желание и предложения открываются', !await c.locator(M + ' [data-upd-error-v124]').count() && !await shown(c, mark(o1)) && await c.locator(card(o1)).count() === 1 && pageErrs(C).length === 0, pageErrs(C));
  await C.ctx.close();

  console.log('  — смена аккаунта');
  setTerm(X, X.from2, X.to2); api(buyer, 'seen', { offer_id: o2, revision: 1 }); setTerm(X, X.from1, day(16));
  await closeAll(a); await reload(a); await activity(a);
  check('у покупателя есть отметка в «Моих делах»', /Предложение обновлено/.test(await blockText(a, wishBox(wish))), await blockText(a, wishBox(wish)));
  await a.evaluate(() => signOut()); await S.settle(a, 1500, 500);
  check('после выхода отметок на странице не осталось', !await a.locator('[data-upd-wish-v124], [data-upd-v124]:not([hidden])').count() && await a.evaluate(() => window.gimiOfferUpdatesV124.marks().length === 0));
  await a.evaluate(email => db.auth.signInWithPassword({ email, password: 'stand' }), other.email); await S.settle(a, 2500, 500);
  await activity(a);
  check('другой аккаунт на этом устройстве чужих отметок не видит', await a.locator(`#activityContent article.wish-card[data-wish-id="${otherWish}"]`).count() === 1 && !await a.locator('[data-upd-wish-v124]').count() && await a.evaluate(() => window.gimiOfferUpdatesV124.marks().length === 0));
  await openWish(a, otherWish); await toView(a, lead(o3), 2200);
  await until(() => seen(other, o3) === 1);
  check('просмотр записан для нового аккаунта, у прежнего ничего не изменилось', seen(other, o3) === 1 && seen(buyer, o3) === 0 && seen(buyer, o2) === 1, [seen(other, o3), seen(buyer, o2)]);
  check('ошибок страницы нет', pageErrs(A).length === 0, pageErrs(A));
  await A.ctx.close();
}

/* ====================== 3. Вёрстка 430 и длинные тексты ====================== */
async function layout(browser) {
  const n = Date.now() % 100000;
  console.log('\n=== 3. ВЁРСТКА: 430 ПИКСЕЛЕЙ, ДЛИННЫЕ ТЕКСТЫ ===');
  const buyer = S.addUser('upl' + n), seller = S.addUser('upm' + n);
  const wish = seedWish(buyer, `Кофемашина ${n}`), long = 'Оченьдлинноесловобезпробелов'.repeat(8) + ' и обычный текст, который должен переноситься. '.repeat(6);
  calm();
  const o = S.rpc(seller, 'gimi_offer_send_v119', { p_offer: { request_id: wish, price: 64000, description: TEXT, is_alternative: true, alternative_diff: 'Другой цвет' }, p_availability: { status: 'expected', expected_from: day(5), note: long.slice(0, 280) } }).id;
  api(buyer, 'seen', { offer_id: o, revision: 1 });
  avail(seller, 'set', { offer_id: o, status: 'expected', expected_from: day(40), expected_to: day(90), note: long.slice(20, 300), revision: avail(seller, 'get', { offer_ids: [o] }).items[0].revision });
  /* Правку описания сайт сегодня не даёт: на стенде она выполняется напрямую, защитные триггеры на время правки отключены. */
  admin(`begin; alter table public.offers disable trigger user; alter table public.offers enable trigger zz_offer_revision_v124; update public.offers set description = ${q(TEXT.replace('Гарантия: Есть', 'Гарантия: Нет') + '\n' + long)} where id = ${q(o)}; alter table public.offers enable trigger user; commit`);
  for (const [tag, pre, context] of [['телефон 430', 'w', { viewport: { width: 430, height: 880 } }], ['телефон 320', 'n', { viewport: { width: 320, height: 640 } }]]) {
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, context }), a = await A.open();
    await activity(a);
    await press(a, wishBox(wish) + ' [data-upd-toggle-v124]', 500);
    const text = await blockText(a, wishBox(wish));
    check(`${tag}: в «Было → Стало» отдельные строки условий: гарантия, описание, наличие, комментарий`, /Гарантия \/ Было ?\/? ?Есть \/ Стало ?\/? ?Нет/.test(text) && /Описание продавца/.test(text) && /Наличие \/ Было/.test(text) && /Комментарий о наличии/.test(text), text.slice(0, 500));
    let f = await fits(a); check(`${tag}: длинные тексты в «Моих делах» переносятся, горизонтальной прокрутки нет`, fitOk(f), f);
    await shot(a, pre + '-05-long-activity');
    await press(a, wishBox(wish) + ' [data-upd-open-v124]', 2600);
    await press(a, mark(o) + ' [data-upd-toggle-v124]', 500);
    f = await fits(a); check(`${tag}: длинные тексты в карточке переносятся, горизонтальной прокрутки нет`, fitOk(f), f);
    await shot(a, pre + '-06-long-card');
    check(`${tag}: ошибок страницы нет`, pageErrs(A).length === 0, pageErrs(A));
    await closeAll(a); await A.ctx.close();
    api(buyer, 'seen', { offer_id: o, revision: 1 }); admin(`update gimi_v124_private.views set seen_revision = 1 where offer_id = ${q(o)}`);
  }
}

(async () => {
  calm();
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    if (ONLY.includes('1')) for (const mode of [{ tag: 'телефон 390', pre: 'm' }, { tag: 'телефон 320', pre: 's', context: { viewport: { width: 320, height: 640 } } }, { tag: 'компьютер 1440', pre: 'd', desktop: true }]) { if (process.env.MODE === 'all' || mode.pre === (process.env.MODE || 'm')) await flow(browser, mode); }
    if (ONLY.includes('2')) await edges(browser);
    if (ONLY.includes('3')) await layout(browser);
  } catch (error) { failed++; console.log('FAIL  тест прерван: ' + (error.stack || error.message).slice(0, 900)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
