// ГИММИ v121 в браузере: понятные статусы ожидания, первый экран карточки, причины недоступных действий.
// Кнопками, на изолированном стенде (stand.cjs): покупатель, продавец, второй продавец, посторонний, гость.
// Запуск: STAND_DB=gimi_v121 MODE=m|s|l|d node supabase/tests/clarity_v121_browser.cjs [папка для скриншотов]   (ONLY=1,2,3,4 — выбрать разделы)
//   m — телефон 390, s — телефон 320×568, l — телефон 430, d — компьютер 1440.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8220), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.env.SHOTS || process.argv[2] || '';
const MODE = process.env.MODE || 'm', ONLY = (process.env.ONLY || '1,2,3,4').split(',');
const SIZE = { m: { tag: 'телефон 390', context: { deviceScaleFactor: 1 } }, s: { tag: 'телефон 320', context: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 1 } }, l: { tag: 'телефон 430', context: { viewport: { width: 430, height: 932 }, deviceScaleFactor: 1 } }, d: { tag: 'компьютер', desktop: true, context: {} } }[MODE];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + SIZE.tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const M = '.overlay.show .modal';
const one = sql => admin(sql);
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const PICKUP = 'Условия предложения:\nПолучение товара: Самовывоз\n\nНовый, гарантия год', FREE = 'Новый, гарантия год, привезу сам';
const seedWish = (who, title, f = {}) => { calm(); const d = { title, description: 'Нужен новый, с гарантией и чеком. Цвет чёрный, память 256 ГБ.', category: 'Электроника', city: 'Екатеринбург', budget: 70000, ...f }, c = Object.keys(d); return S.runAs(who, `insert into public.requests (buyer_id, ${c.join(', ')}) values (${q(who.id)}, ${c.map(k => q(d[k])).join(', ')}) returning id`).trim(); };
const seedOffer = (who, wish, text = PICKUP, price = 65000) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(who.id)}, ${price}, ${q(text)}) returning id`).trim();
const say = (who, offer, text) => S.runAs(who, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(who.id)}, ${q(text)}) returning id`);
const makeDeal = (buyer, seller, title, text = PICKUP) => { const wish = seedWish(buyer, title), offer = seedOffer(seller, wish, text); admin('select gimmi_outbox.drain()'); /* уведомление о предложении — до выбора, как на сайте */ S.rpc(buyer, 'gimi_select_offer_v58', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: text }); const deal = one(`select id from public.deals where request_id = ${q(wish)}`); if (!deal) throw Error('сделка не создана'); return { wish, offer, deal, title }; };
const stepAs = (who, deal, step) => S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: deal, step, revision: Number(one(`select revision from hochu_workspace_private.flow where deal_id = ${q(deal)}`)) } });
const press = async (page, selector, wait = 700) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await page.waitForTimeout(wait); };
const ready = page => page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && requests.length > 0, null, { timeout: 30000 }).catch(() => {});
const open = async (browser, who) => { const st = await S.openBrowser(browser, { desktop: !!SIZE.desktop, origin: ORIGIN, startAs: who, context: SIZE.context }); const page = await st.ctx.newPage(); await page.goto(ORIGIN); await ready(page); await S.settle(page, 1500, 500); return { st, page }; };
const reload = async page => { await page.reload({ waitUntil: 'load' }); await ready(page); await S.settle(page, 1500, 500); };
const fresh = async page => { await page.evaluate(() => window.gimiStatesV121.refresh()); await S.settle(page, 500); };
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${MODE}-${name}.png`) }); };
const pageErrs = st => st.pageErrors.filter(e => !e.startsWith('$ is not defined'));
const txt = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / ').trim(), sel);
const closeAll = page => page.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); });
const openWish = async (page, id) => { await closeAll(page); await page.evaluate(id => showRequest(id), id); await S.settle(page, 2200, 500); };
const tab = async (page, mode, extra = '') => { await closeAll(page); await page.evaluate(([mode, extra]) => { navigate('activity'); activityMode = mode; if (extra) (0, eval)(extra); renderActivity(); }, [mode, extra]); await S.settle(page, 1800, 500); };
/* Подписи статуса на всех поверхностях для одной сделки/желания. */
const cardChip = (page, wish) => txt(page, `#activityContent [data-action="wish-row"][data-id="${wish}"] small`);
const dealsChip = (page, deal) => page.evaluate(id => { const c = document.querySelector(`#activityContent [data-action="deal-row"][data-id="${id}"]`); let h = c; while (h && h.tagName !== 'H3') h = h.previousElementSibling; return c ? c.querySelector('small').textContent + '|' + (h?.textContent.replace(/ · \d+$/, '') || '') : ''; }, deal);
const blockOf = (page, sel) => page.evaluate(sel => { const b = document.querySelector(sel); return b ? { chip: b.querySelector('.state-chip-v121')?.textContent || '', who: b.querySelector('.state-who-v121')?.textContent || '', hint: b.querySelector('.state-hint-v121')?.textContent || '', action: [...b.querySelectorAll('.state-action-v121 > *')].filter(x => !x.hidden).map(x => x.innerText.trim()).join(' + '), aria: b.querySelector('.state-chip-v121')?.getAttribute('aria-label') || '' } : null; }, sel);
const surfaces = async (page, d, role) => {
  const out = {};
  if (role === 'buyer') { await tab(page, 'requests', 'activityArchiveV34 = true'); out.card = await cardChip(page, d.wish); } /* после выбора продавца желание закрыто для новых предложений и лежит в архиве желаний */
  await tab(page, 'deals', `activityRoleV34 = '${role}'; activityArchiveV34 = ${d.archive ? 'true' : 'false'}`); out.list = (await dealsChip(page, d.deal)).split('|')[0];
  await closeAll(page); await page.evaluate(id => openDealFlow(id), d.deal); await S.settle(page, 2600, 500); out.dialog = (await blockOf(page, '#dealFlowPanel .deal-next-v36 > .deal-state-v121') || {}).chip;
  if (role === 'buyer') { await openWish(page, d.wish); out.detail = (await blockOf(page, M + ' aside.next-step-v58') || {}).chip; }
  await closeAll(page); return out;
};
const same = (out, label) => Object.values(out).every(v => v === label);

/* ====================== 1. Статусы желания и предложения, первый экран ====================== */
async function wishes(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('clb' + n), seller = S.addUser('cls' + n), seller2 = S.addUser('clt' + n), stranger = S.addUser('clx' + n);
  console.log(`\n=== 1. ЖЕЛАНИЯ И ПРЕДЛОЖЕНИЯ · ${SIZE.tag.toUpperCase()} ===`);
  const LONG = 'Смартфон Samsung Galaxy S24 Ultra 512 ГБ титановый серый, новый, с гарантией производителя и чеком ' + n;
  const wA = seedWish(buyer, 'Наушники Sony WH-1000XM5 ' + n), wB = seedWish(buyer, LONG), wP = seedWish(buyer, 'Часы с фото ' + n);
  const o1 = seedOffer(seller, wB), o2 = seedOffer(seller2, wB, FREE, 63000);
  const photoPath = `${buyer.id}/${wP}/11111111-1111-4111-8111-111111111111.png`; let photo = true; try { admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-request-images', ${q(photoPath)}, ${q(buyer.id)}) on conflict do nothing`); S.markPhoto('hochu-request-images', photoPath); admin(`update public.requests set image_paths = array[${q(photoPath)}] where id = ${q(wP)}`); } catch (e) { photo = false; console.log('  (фото на стенде посеять не удалось: ' + e.message.slice(0, 120) + ')'); }
  const b = await open(browser, buyer), p = b.page;
  await tab(p, 'requests');
  check('«Мои дела»: желание без предложений — «Ждём предложений»', await cardChip(p, wA) === 'Ждём предложений', await cardChip(p, wA));
  check('«Мои дела»: желание с предложениями — «Выбери предложение», справа число предложений', await cardChip(p, wB) === 'Выбери предложение' && await txt(p, `#activityContent [data-id="${wB}"] .offer-sum-v164 > small`) === '2 предложения', [await cardChip(p, wB), await txt(p, `#activityContent article.wish-card[data-wish-id="${wB}"] .wish-footer > button.btn.block`)]);
  check('желание, где шаг твой, стоит в группе «Твой шаг», ожидающее — в «Ждём продавцов»', await p.evaluate(([a, b]) => { const under = id => { let h = document.querySelector(`#activityContent [data-id="${id}"]`); while (h && h.tagName !== 'H3') h = h.previousElementSibling; return h?.textContent || ''; }; return /^Твой шаг · \d+$/.test(under(b)) && /^Ждём продавцов · \d+$/.test(under(a)); }, [wA, wB]));
  check('«Мои дела» с длинным названием без горизонтальной прокрутки', await noScroll(p));
  await shot(p, '1-activity');
  // желание без предложений
  await openWish(p, wA); let blk = await blockOf(p, M + ' aside.next-step-v58');
  check('карточка желания без предложений: «Ждём предложений», шаг продавцов; «Поделиться желанием» — внизу карточки, не в блоке статуса', blk && blk.chip === 'Ждём предложений' && blk.who === 'Шаг продавцов' && !blk.action && (await txt(p, M + ' [data-share-bottom-v141] [data-state-action-v121^="share:"]')) === 'Поделиться желанием', blk);
  check('кнопка «Смотреть предложения» не занимает первый экран, пока предложений нет (остаётся в карточке скрытой)', await p.evaluate(() => { const x = document.querySelector('.overlay.show .modal button.wish-next-v51'); return !!x && x.hidden; }));
  check('в строке «категория · город» не осталось прежнего слова о состоянии', !/Активна|Закрыта/.test(await txt(p, M + ' aside.next-step-v58 + p.muted.small')), await txt(p, M + ' aside.next-step-v58 + p.muted.small'));
  // желание с предложениями: первый экран
  await openWish(p, wB); blk = await blockOf(p, M + ' aside.next-step-v58');
  check('карточка желания с предложениями: «Выбери предложение», твой шаг, главное действие — «Смотреть предложения · 2»', blk && blk.chip === 'Выбери предложение' && blk.who === 'Твой шаг' && blk.action === 'Смотреть предложения · 2' && /Сравни условия/.test(blk.hint), blk);
  const first = await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), b = m.querySelector('aside.next-step-v58 button.wish-next-v51'), price = m.querySelector('.request-price-v49'), title = m.querySelector('.modalhead h2'); const h = window.innerHeight; return { button: !!b && b.getBoundingClientRect().bottom <= h, title: !!title && title.getBoundingClientRect().top >= 0, priceTop: price ? Math.round(price.getBoundingClientRect().top) : null, h }; });
  check('первый экран карточки: название, статус и главное действие видны без прокрутки', first.button && first.title, first);
  { const o = await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), y = s => { const x = m.querySelector(s); return x ? Math.round(x.getBoundingClientRect().top) : null; }; return { status: y('aside.next-step-v58'), offers: y('#requestOffers'), price: y('.request-price-v49'), text: [...m.querySelectorAll('.request-price-v49 .price')].some(x => getComputedStyle(x, '::before').content.includes('Бюджет до') || /Бюджет до/.test(x.innerText)) || /Бюджет до/.test(m.textContent) }; });
    check('желание с предложениями: сразу после статуса — предложения, бюджет сохранён ниже', o.status !== null && o.offers !== null && o.price !== null && o.status < o.offers && o.offers < o.price && o.text, o); }
  check('срок актуальности свёрнут в раскрывающийся блок и не потерян', await p.evaluate(() => { const f = document.querySelector('.overlay.show .modal details.fold-v121[data-fold-v121="lifetime"]'); return !!f && !f.open && !!f.querySelector('section.request-lifetime-panel button') && /Актуально/.test(f.querySelector('summary').textContent); }));
  await press(p, M + ' details.fold-v121[data-fold-v121="lifetime"] > summary', 300);
  check('раскрытый блок срока: кнопка «Подтвердить / продлить» доступна', await p.locator(M + ' details.fold-v121[data-fold-v121="lifetime"] section.request-lifetime-panel button').first().isVisible());
  check('карточка желания с длинным названием без горизонтальной прокрутки', await noScroll(p));
  await shot(p, '1-wish-first');
  await press(p, M + ' aside.next-step-v58 button.wish-next-v51', 900);
  const led = await p.evaluate(() => { const o = document.getElementById('requestOffers'), m = document.querySelector('.overlay.show .modal'); const r = o.getBoundingClientRect(); return { top: Math.round(r.top), scroll: Math.round(m.scrollTop), h: window.innerHeight }; });
  check('главное действие ведёт к предложениям и фокус переходит на раздел предложений', led.top < led.h && led.top > -60 && led.scroll > 100 && await p.evaluate(() => document.activeElement?.hasAttribute('data-offers-head-v121') && document.activeElement.nextElementSibling !== null), led);
  await S.settle(p, 1200, 500);
  { const kept = await p.evaluate(() => { const o = document.getElementById('requestOffers'), m = document.querySelector('.overlay.show .modal'); const r = o.getBoundingClientRect(); return { top: Math.round(r.top), scroll: Math.round(m.scrollTop), h: window.innerHeight, focus: (document.activeElement?.id || document.activeElement?.tagName || '') + '.' + (document.activeElement?.className || '') }; });
    check('прокрутка к предложениям не возвращается назад', kept.top < kept.h && kept.top > -60, { led, kept });
    /* Изменение видимой области (панель браузера на телефоне, клавиатура) не должно уводить окно к концу длинного списка. */
    await p.evaluate(() => { window.dispatchEvent(new Event('resize')); window.visualViewport?.dispatchEvent(new Event('resize')); window.visualViewport?.dispatchEvent(new Event('scroll')); }); await S.settle(p, 1500, 100);
    const after = await p.evaluate(() => { const r = document.getElementById('requestOffers').getBoundingClientRect(); return { top: Math.round(r.top), scroll: Math.round(document.querySelector('.overlay.show .modal').scrollTop), h: window.innerHeight }; });
    check('после изменения видимой области раздел предложений остаётся на месте', after.top < after.h && after.top > -60 && Math.abs(after.scroll - kept.scroll) < 8, { kept, after }); }
  // карточки предложений
  const cardInfo = id => p.evaluate(id => { const c = document.querySelector(`.overlay.show .modal article.detailed-offer[data-offer-id="${id}"]`); if (!c) return null; const kids = [...c.children], idx = sel => kids.findIndex(k => k.matches(sel)); const fold = c.querySelector(':scope > details.offer-more-v121'); return { state: c.querySelector(':scope > .offer-state-v121 .state-chip-v121')?.textContent || '', who: c.querySelector(':scope > .offer-state-v121 .state-who-v121')?.textContent || '', primary: idx('.card-primary-v34'), financial: idx('details.offer-financial-v59'), brief: idx('.offer-brief-v59'), fold: !!fold && !fold.open, inFold: fold ? [...fold.children].filter(k => k.tagName !== 'SUMMARY').length : 0, history: !!fold && !!fold.querySelector('button[data-on-click^="openOfferHistoryV54("]'), loose: kids.filter(k => k.matches('.fit-reason-v54, .fit-summary-v41, details.offer-fit')).length, primaryText: c.querySelector(':scope > .card-primary-v34')?.innerText.trim() || '', height: Math.round(c.getBoundingClientRect().height), primaryOffset: Math.round((c.querySelector(':scope > .card-primary-v34')?.getBoundingClientRect().bottom || 0) - c.getBoundingClientRect().top) }; }, id);
  /* С 161 предложения показаны строками продавцов, полная карточка открывается в листе. */
  const cardOf = async id => { await S.showOffer(p, id, 900); return cardInfo(id); };
  let c2 = await cardOf(o2), c1 = await cardOf(o1);
  check('предложение: статус «Ждёт твоего решения», твой шаг', c1 && c1.state === 'Ждёт твоего решения' && c1.who === 'Твой шаг' && c2.state === 'Ждёт твоего решения', [c1, c2]);
  check('предложение: «Выбрать продавца» стоит сразу после сути, цены и наличия — до раскрывающихся подробностей', /Выбрать продавца$/.test(c1.primaryText) && c1.brief >= 0 && c1.brief < c1.primary && c1.primary < c1.financial, c1);
  const sheet = await p.evaluate(id => { const s = document.querySelector('.overlay.show .g-room-sheet'), brief = s?.querySelector(`.g-room-slide[data-slide="${id}"] .g-room-lead`), b = s?.querySelector('[data-action="room-select"]'); if (!brief || !b) return null; const r = b.getBoundingClientRect(); return { text: brief.innerText.replace(/\s+/g, ' '), brief: Math.round(brief.getBoundingClientRect().top), button: b.innerText.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), h: window.innerHeight }; }, o1);
  check('предложение: что предлагается и итог с доставкой видны сразу, выше кнопки выбора', !!sheet && /Новый, гарантия год/.test(sheet.text) && /65 000 ₽ самовывоз/.test(sheet.text.replace(/\u00a0/g, ' ')) && sheet.brief < sheet.top, sheet);
  check('предложение: сверка с желанием, заметка и история убраны в один раскрывающийся блок и сохранены', c1.fold && c1.inFold >= 3 && c1.history && c1.loose === 0, c1);
  check('предложение: «Выбрать за 65 000 ₽» закреплено внизу листа и видно без прокрутки', !!sheet && /^Выбрать за 65\s000\s₽$/.test(sheet.button) && sheet.top > 0 && sheet.bottom <= sheet.h, sheet);
  await press(p, `${M} article.detailed-offer[data-offer-id="${o1}"] > details.offer-more-v121 > summary`, 300);
  await press(p, `${M} article.detailed-offer[data-offer-id="${o1}"] > details.offer-more-v121 button[data-on-click^="openOfferHistoryV54("]`, 1500);
  check('действие из раскрытого блока работает (история условий открылась)', /Истори/.test(await txt(p, M + ' .modalhead h2')), await txt(p, M + ' .modalhead h2'));
  await press(p, '.overlay.show .back-arrow-v50', 1500);
  check('«назад» возвращает в карточку желания', (await txt(p, M + ' .modalhead h2')).includes('Samsung Galaxy'), await txt(p, M + ' .modalhead h2'));
  // вопрос покупателя → «Продавец готовит ответ»
  say(buyer, o1, 'Есть ли чек?'); await fresh(p); await openWish(p, wB);
  blk = await blockOf(p, M + ' aside.next-step-v58');
  c2 = await cardOf(o2); c1 = await cardOf(o1);
  check('после вопроса покупателя: предложение — «Продавец готовит ответ», шаг продавца; второе не изменилось', c1.state === 'Продавец готовит ответ' && c1.who === 'Шаг продавца' && c2.state === 'Ждёт твоего решения', [c1, c2]);
  check('в карточке желания пояснение упоминает ожидаемый ответ', /По 1 из 2 продавец готовит ответ/.test(blk.hint), blk);
  if (photo) { await openWish(p, wP); check('желание с фото: фото на первом экране', await p.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), g = m.querySelector('.request-photos, [data-request-photos], .photo-grid, .request-gallery, img'); return !!g && g.getBoundingClientRect().top < window.innerHeight; }), await p.evaluate(() => document.querySelector('.overlay.show .modal')?.innerHTML.match(/class="[^"]*(photo|gallery)[^"]*"/g)?.slice(0, 5))); await shot(p, '1-wish-photo'); }
  check('покупатель: ошибок страницы нет', pageErrs(b.st).length === 0, pageErrs(b.st)); await b.st.ctx.close();

  // продавец
  const s = await open(browser, seller), sp = s.page;
  await openWish(sp, wB); blk = await blockOf(sp, M + ' aside.next-step-v58');
  check('продавец (покупатель написал): «Покупатель ждёт ответа», твой шаг, действие — открыть переписку', blk && blk.chip === 'Покупатель ждёт ответа' && blk.who === 'Твой шаг' && blk.action === 'Открыть переписку', blk);
  await press(sp, M + ' aside.next-step-v58 [data-state-action-v121]', 1800);
  check('действие рядом со статусом открывает переписку', await sp.evaluate(() => !!document.querySelector('.overlay.show .chat-composer, .overlay.show textarea[name=body]')), await txt(sp, M + ' .modalhead h2'));
  await press(sp, '.overlay.show .back-arrow-v50', 1500);
  check('«назад» из переписки возвращает к желанию', (await txt(sp, M + ' .modalhead h2')).includes('Samsung Galaxy'), await txt(sp, M + ' .modalhead h2'));
  await tab(sp, 'offers');
  await sp.waitForSelector(`.offer-row-v164[data-offer="${o1}"]`); // п. 502: карточка раскрывается из строки
  check('в строке предложения — тот же статус', /Покупатель ждёт ответа/.test(await txt(sp, `.offer-row-v164[data-offer="${o1}"]`)));
  await press(sp, `.offer-row-v164[data-offer="${o1}"]`, 1500);
  check('«Мои дела» → предложения: тот же статус в карточке предложения', await txt(sp, `#activityContent article.detailed-offer[data-offer-id="${o1}"] > .offer-state-v121 .state-chip-v121`) === 'Покупатель ждёт ответа', await txt(sp, `#activityContent article.detailed-offer[data-offer-id="${o1}"] > .offer-state-v121`));
  check('«Мои дела» → предложения без горизонтальной прокрутки', await noScroll(sp));
  say(seller, o1, 'Да, чек есть'); await fresh(sp); await openWish(sp, wB); blk = await blockOf(sp, M + ' aside.next-step-v58');
  check('после ответа продавца: «Ждём решения покупателя»', blk.chip === 'Ждём решения покупателя' && blk.action === 'Открыть переписку', blk);
  check('продавец: ошибок страницы нет', pageErrs(s.st).length === 0, pageErrs(s.st)); await s.st.ctx.close();

  // посторонний и гость
  const x = await open(browser, stranger), xp = x.page;
  await openWish(xp, wA); blk = await blockOf(xp, M + ' aside.next-step-v58');
  check('посторонний продавец: «Ищет предложения», главное действие — существующая кнопка «Предложить вариант» наверху', blk && blk.chip === 'Ищет предложения' && /Предложить/.test(blk.action) && await xp.evaluate(() => !!document.querySelector('.overlay.show .modal aside.next-step-v58 .state-action-v121 > button[data-on-click^="openOffer("]')) && await xp.evaluate(() => document.querySelectorAll('.overlay.show .modal button[data-on-click^="openOffer("]').length === 1), blk);
  /* Новый аудит, п. 463: на телефоне блок «Ищет предложения» стоит ниже требований, а главное действие закреплено внизу экрана
     (полоса .wbar-v164 нажимает ту же кнопку блока состояния); на широком экране — прежняя кнопка наверху. */
  await xp.waitForFunction(() => !!window.gimmiWishReader);
  check('посторонний: главное действие на первом экране', await xp.evaluate(() => [...document.querySelectorAll('.overlay.show .modal aside.next-step-v58 button[data-on-click^="openOffer("], .overlay.show .modal .wbar-v164 [data-action="wish-bar-go"]')].some(b => { const r = b.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && /Предложить/.test(b.textContent); })));
  await press(xp, M + ' aside.next-step-v58 button[data-on-click^="openOffer("]', 1500);
  check('перенесённая кнопка открывает форму предложения', await xp.evaluate(() => !!document.querySelector('.overlay.show .modal form [name=price]')));
  await press(xp, '.overlay.show .back-arrow-v50', 1500);
  check('«назад» из формы предложения возвращает в карточку желания со статусом', (await blockOf(xp, M + ' aside.next-step-v58') || {}).chip === 'Ищет предложения');
  check('посторонний: чужих состояний нет (сервер вернул пустые списки)', await xp.evaluate(async () => { const { data } = await db.rpc('gimi_states_v121'); return data.deals.length === 0 && data.offers.length === 0; }));
  check('посторонний: ошибок страницы нет', pageErrs(x.st).length === 0, pageErrs(x.st)); await x.st.ctx.close();
  const g = await open(browser, null), gp = g.page;
  await gp.evaluate(() => navigate('catalog')); await S.settle(gp, 1500, 500);
  check('гость: в каталоге желание «Ищет предложения», запросов состояний без входа нет', await gp.evaluate(id => document.querySelector(`article.wish-card[data-wish-id="${id}"] .wish-top .chip`)?.textContent === 'Ищет предложения', wA) && !g.st.log.some(l => /gimi_states_v121/.test(JSON.stringify(l))), g.st.log.filter(l => /gimi_states/.test(JSON.stringify(l))).slice(0, 2));
  await openWish(gp, wA); blk = await blockOf(gp, M + ' aside.next-step-v58');
  check('гость: в карточке статус и подсказка войти', blk && blk.chip === 'Ищет предложения' && /Войди/.test(blk.hint), blk);
  check('гость: ошибок страницы нет', pageErrs(g.st).length === 0, pageErrs(g.st)); await g.st.ctx.close();
}

/* ====================== 2. Сделка: один статус на всех экранах, причины ====================== */
async function dealsFlow(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('cdb' + n), seller = S.addUser('cds' + n);
  console.log(`\n=== 2. СДЕЛКА · ${SIZE.tag.toUpperCase()} ===`);
  const A = makeDeal(buyer, seller, 'Робот-пылесос Roborock ' + n), U = makeDeal(buyer, seller, 'Игровая приставка ' + n, FREE);
  const b = await open(browser, buyer), s = await open(browser, seller), p = b.page, sp = s.page;
  let ob = await surfaces(p, A, 'buyer'), os = await surfaces(sp, A, 'seller');
  check('сделка создана: у покупателя везде «Требуется подтверждение условий» (карточка, список сделок, сделка, желание)', same(ob, 'Требуется подтверждение условий'), ob);
  check('у продавца — то же в списке сделок и в сделке', same(os, 'Требуется подтверждение условий'), os);
  await tab(p, 'requests', 'activityArchiveV34 = true');
  check('сделка без известной доставки: «Нужно согласовать доставку»', await cardChip(p, U.wish) === 'Нужно согласовать доставку', await cardChip(p, U.wish));
  await openWish(p, U.wish); let blk = await blockOf(p, M + ' aside.next-step-v58');
  check('в карточке желания со сделкой без доставки: нужны обе стороны; действие — «Открыть переписку»; кнопка сделки осталась в карточке', blk.chip === 'Нужно согласовать доставку' && blk.who === 'Нужны обе стороны' && blk.action === 'Открыть переписку' && await p.evaluate(() => !!document.querySelector('.overlay.show .modal button[data-on-click^="showDeal("]')), blk);
  await openWish(p, A.wish); blk = await blockOf(p, M + ' aside.next-step-v58');
  check('в карточке желания со сделкой: главное действие — существующая кнопка сделки, перенесённая к статусу (новая кнопка не создаётся)', blk.chip === 'Требуется подтверждение условий' && blk.who === 'Твой шаг' && await p.evaluate(() => !!document.querySelector('.overlay.show .modal aside.next-step-v58 .state-action-v121 > button[data-on-click^="showDeal("]') && !document.querySelector('.overlay.show .modal aside.next-step-v58 .state-action-v121 > [data-state-action-v121]')), blk);
  await press(p, M + ' aside.next-step-v58 .state-action-v121 > button[data-on-click^="showDeal("]', 2600);
  check('перенесённая кнопка открывает сделку', await p.evaluate(() => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36')));
  // сделка: статус и следующий шаг вверху
  await closeAll(p); await p.evaluate(id => openDealFlow(id), A.deal); await S.settle(p, 2600, 500);
  const top = await p.evaluate(() => { const panel = document.getElementById('dealFlowPanel'), k = [...panel.children]; const btn = panel.querySelector('.deal-next-v36 [data-action="deal-step"]'); return { first: k[0]?.className || '', second: k[1]?.className || '', button: btn ? btn.innerText.trim() : '', onScreen: !!btn && btn.getBoundingClientRect().bottom <= window.innerHeight, stage: panel.querySelector('.deal-next-v36 .g-deal-stage')?.textContent.trim() || '', state: !!panel.querySelector('.deal-next-v36 > .deal-state-v121:first-child') }; });
  /* Новый аудит, п. 460: сверху вещь, под ней одна карточка «сейчас» — состояние сделки стоит в ней первым, главное действие — на первом экране. */
  check('сделка: вещь, под ней карточка «сейчас» с состоянием и главным действием — на первом экране', /g-deal-thing/.test(top.first) && /deal-next-v36/.test(top.second) && top.state && /Подтвердить/.test(top.button) && top.onScreen, top);
  check('этап назван под полоской этапов, рядом — следующий', top.stage === 'Этап 1 из 6: Продавец выбран · дальше — условия', top);
  check('сделка без горизонтальной прокрутки', await noScroll(p)); await shot(p, '2-deal-selected');
  // покупатель подтверждает кнопкой
  await press(p, '#dealFlowPanel .deal-next-v36 [data-step="agree"]', 2600);
  // v122: перед подтверждением условий открывается сводка — подтверждаем её главной кнопкой (без v122 строки ниже ничего не делают)
  if (await p.locator('[data-terms-agree-confirm-v122]').count()) await press(p, '[data-terms-agree-confirm-v122]', 2600);
  await p.waitForFunction(() => document.querySelector('#dealFlowPanel .deal-next-v36 > .deal-state-v121 .state-chip-v121')?.textContent === 'Продавец подтверждает условия', null, { timeout: 9000 }).catch(() => {});
  blk = await blockOf(p, '#dealFlowPanel .deal-next-v36 > .deal-state-v121');
  check('после подтверждения кнопкой статус в открытой сделке обновился сам: «Продавец подтверждает условия», шаг продавца', blk && blk.chip === 'Продавец подтверждает условия' && blk.who === 'Шаг продавца', blk);
  let why = await p.evaluate(() => { const w = document.querySelector('#dealFlowPanel .deal-next-v36 > .deal-state-v121 .blocked-v121'); if (!w) return null; const btn = w.querySelector('button[disabled]'), note = document.getElementById(btn.getAttribute('aria-describedby')); return { button: btn.innerText.trim(), note: note?.innerText.replace(/\s+/g, ' ').trim() || '', role: note?.getAttribute('role'), next: w.querySelector('.why-next-v121')?.innerText.trim() || '', visible: note ? getComputedStyle(note).display !== 'none' && note.getBoundingClientRect().height > 0 : false }; });
  check('недоступное «Получил — завершить сделку»: причина текстом рядом и следующий шаг', why && why.button === 'Получил — завершить сделку' && /Пока недоступно: требуется подтверждение условий продавцом/.test(why.note) && why.next === 'Открыть условия' && why.role === 'note' && why.visible, why);
  await press(p, '#dealFlowPanel .blocked-v121 .why-next-v121', 600);
  check('«Открыть условия» раскрывает условия выбранного предложения', await p.evaluate(() => { const d = document.querySelector('#dealFlowPanel .handover-v55 details'); return !!d && d.open && d.closest('details.g-deal-row').open && d.getBoundingClientRect().top < window.innerHeight; }));
  ob = await surfaces(p, A, 'buyer'); await fresh(sp); os = await surfaces(sp, A, 'seller');
  check('покупатель подтвердил: у него везде «Продавец подтверждает условия»', same(ob, 'Продавец подтверждает условия'), ob);
  check('у продавца везде «Требуется подтверждение условий» (его шаг)', same(os, 'Требуется подтверждение условий'), os);
  stepAs(seller, A.deal, 'agree'); await fresh(p); await fresh(sp); ob = await surfaces(p, A, 'buyer'); os = await surfaces(sp, A, 'seller');
  check('условия согласованы: покупателю везде «Продавец готовит заказ»', same(ob, 'Продавец готовит заказ'), ob);
  check('продавцу везде «Подготовь заказ к передаче»', same(os, 'Подготовь заказ к передаче'), os);
  await p.evaluate(id => openDealFlow(id), A.deal); await S.settle(p, 2600, 500);
  /* Новый аудит, п. 451: отметку продавца ждать не нужно. */
  check('условия согласованы: «Получил — завершить сделку» доступно, недоступной копии нет', await p.evaluate(() => /Получил — завершить сделку/.test(document.querySelector('#dealFlowPanel .deal-next-v36 button.btn:not([disabled])')?.innerText || '') && !document.querySelector('#dealFlowPanel .blocked-v121')));
  /* Новый аудит, пп. 481 и 543: «Получил» только открывает окно «Проведи, чтобы завершить»; закрыли его — сделка не завершена. */
  await press(p, '#dealFlowPanel .deal-next-v36 [data-step="received"]', 600);
  const asked = await p.evaluate(() => !!document.querySelector('dialog.g-deal-finish[open] .g-slide-knob'));
  await p.keyboard.press('Escape'); await S.settle(p, 1500, 300);
  check('«Получил» сначала спрашивает; окно закрыли — сделка не завершена', asked && await p.evaluate(() => !document.querySelector('dialog.g-deal-finish')) && one(`select f.stage || ':' || d.status from hochu_workspace_private.flow f join public.deals d on d.id = f.deal_id where f.deal_id = ${q(A.deal)}`) === 'agreed:selected', asked);
  await press(p, '#dealFlowPanel .deal-next-v36 [data-action="deal-chat"]', 1800);
  check('кнопка «Чат» открывает переписку по сделке', await p.evaluate(() => !!document.querySelector('.overlay.show .chat-composer, .overlay.show textarea[name=body]')));
  await press(p, '.overlay.show .back-arrow-v50', 1800);
  check('«назад» из переписки возвращает в сделку', await p.evaluate(() => !!document.querySelector('.overlay.show #dealFlowPanel')), await txt(p, M + ' .modalhead h2'));
  // ожидаемое поступление по условиям сделки
  admin(`insert into gimi_v119_private.deal_terms (deal_id, status, expected_from, expected_to, term_revision) values (${q(A.deal)}, 'expected', gimi_v119_private.today() + 4, gimi_v119_private.today() + 8, 1) on conflict (deal_id) do update set status = 'expected', expected_from = excluded.expected_from, expected_to = excluded.expected_to`);
  await fresh(p); await tab(p, 'requests', 'activityArchiveV34 = true');
  check('ожидаемое поступление по сделке: «Ожидаем поступление товара»', await cardChip(p, A.wish) === 'Ожидаем поступление товара', await cardChip(p, A.wish));
  admin(`update gimi_v119_private.deal_terms set expected_from = gimi_v119_private.today() - 6, expected_to = gimi_v119_private.today() - 2 where deal_id = ${q(A.deal)}`);
  await fresh(p); await tab(p, 'requests', 'activityArchiveV34 = true');
  check('срок поступления прошёл: «Срок поступления требует уточнения»', await cardChip(p, A.wish) === 'Срок поступления требует уточнения', await cardChip(p, A.wish));
  admin(`delete from gimi_v119_private.deal_terms where deal_id = ${q(A.deal)}`);
  stepAs(seller, A.deal, 'ready'); await fresh(p); await fresh(sp); ob = await surfaces(p, A, 'buyer'); os = await surfaces(sp, A, 'seller');
  check('заказ готов: покупателю «Заказ готов к передаче», продавцу «Ждём подтверждения получения»', same(ob, 'Заказ готов к передаче') && same(os, 'Ждём подтверждения получения'), [ob, os]);
  // уведомления
  await closeAll(p); await p.evaluate(() => openNotifications()); await S.settle(p, 2500, 500);
  const notes = await p.evaluate(() => [...document.querySelectorAll('#notificationsList > .notice-group-v36 > .notif .notice-wish-v164')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const all = notes; // 164.3.83: одна лента без вкладок
  check('уведомления: у группы событий желания тот же статус, что в карточке', all.some(t => t.includes('Roborock') && t.includes('Заказ готов к передаче')) && all.some(t => t.includes('приставка') && t.includes('Нужно согласовать доставку')), all);
  check('уведомления без горизонтальной прокрутки', await noScroll(p)); await shot(p, '2-notices');
  /* Новый аудит, п. 451: получение и завершение — одно действие; этап «получено» остался только у прежних сделок. */
  admin(`update hochu_workspace_private.flow set stage = 'received', revision = revision + 1 where deal_id = ${q(A.deal)}; insert into hochu_workspace_private.events (deal_id, actor_id, stage) values (${q(A.deal)}, ${q(buyer.id)}, 'received')`); await fresh(p); await fresh(sp); ob = await surfaces(p, A, 'buyer'); os = await surfaces(sp, A, 'seller');
  check('получение подтверждено: покупателю «Заверши сделку», продавцу «Покупатель завершает сделку»', same(ob, 'Заверши сделку') && same(os, 'Покупатель завершает сделку'), [ob, os]);
  stepAs(buyer, A.deal, 'complete'); await reload(p); await reload(sp);
  ob = await surfaces(p, { ...A, archive: true }, 'buyer'); os = await surfaces(sp, { ...A, archive: true }, 'seller');
  check('сделка завершена: «Сделка завершена» у обоих (в архиве)', Object.values(ob).filter(Boolean).every(v => v === 'Сделка завершена') && ob.list === 'Сделка завершена' && os.list === 'Сделка завершена', [ob, os]);
  // сбой чтения состояний и неизвестный этап
  await S.noBatch(p); await p.route('**/rest/v1/rpc/gimi_states_v121', route => route.abort());
  await reload(p); await tab(p, 'requests', 'activityArchiveV34 = true');
  check('состояния не загрузились: остаётся прежняя общая подпись, ошибок нет', await cardChip(p, U.wish) === 'Продавец выбран' && pageErrs(b.st).length === 0, [await cardChip(p, U.wish), pageErrs(b.st)]);
  await p.unroute('**/rest/v1/rpc/gimi_states_v121');
  const real = await p.evaluate(() => db.rpc('gimi_states_v121').then(r => r.data));
  for (const d of real.deals) if (d.deal_id === U.deal) d.stage = 'новый этап';
  await p.route('**/rest/v1/rpc/gimi_states_v121', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(real) }));
  await fresh(p); await tab(p, 'requests', 'activityArchiveV34 = true');
  check('неизвестный этап: нейтральное «Условия требуют уточнения»', await cardChip(p, U.wish) === 'Условия требуют уточнения', await cardChip(p, U.wish));
  await p.unroute('**/rest/v1/rpc/gimi_states_v121'); await fresh(p); await tab(p, 'requests', 'activityArchiveV34 = true');
  check('после восстановления чтения статус снова точный', await cardChip(p, U.wish) === 'Нужно согласовать доставку', await cardChip(p, U.wish));
  // смена аккаунта: состояния прежнего пользователя не остаются
  await p.evaluate(() => signOut()); await S.settle(p, 1500, 500);
  check('после выхода состояния прежнего аккаунта очищены', await p.evaluate(id => !window.gimiStatesV121.row(id) && !window.gimiStatesV121.loaded(), U.deal));
  check('покупатель и продавец: ошибок страницы нет', pageErrs(b.st).length === 0 && pageErrs(s.st).length === 0, [pageErrs(b.st), pageErrs(s.st)]);
  await b.st.ctx.close(); await s.st.ctx.close();
}

/* ====================== 3. Причины недоступных действий ====================== */
async function reasons(browser) {
  const n = Date.now() % 100000, buyer = S.addUser('crb' + n), seller = S.addUser('crs' + n), lonely = S.addUser('crl' + n), stranger = S.addUser('crx' + n);
  console.log(`\n=== 3. ПРИЧИНЫ НЕДОСТУПНЫХ ДЕЙСТВИЙ · ${SIZE.tag.toUpperCase()} ===`);
  const w1 = seedWish(buyer, 'Ноутбук для учёбы ' + n); seedOffer(seller, w1); const w2 = seedWish(lonely, 'Велосипед горный ' + n);
  const b = await open(browser, buyer), p = b.page;
  await tab(p, 'deals', "activityRoleV34 = 'buyer'; activityArchiveV34 = false");
  let why = await p.evaluate(() => { const w = document.querySelector('#activityContent .why-v121'); return w ? { text: w.querySelector('.why-text-v121').textContent, next: w.querySelector('.why-next-v121')?.textContent || '' } : null; });
  check('раздел сделок пуст: «Сначала выбери предложение» и переход к предложениям', why && /Сначала выбери предложение/.test(why.text) && why.next === 'Открыть предложения', why);
  await press(p, '#activityContent .why-next-v121', 2600);
  check('«Открыть предложения» открывает желание с предложениями', await p.evaluate(() => !!document.querySelector('.overlay.show .modal #requestOffers article.detailed-offer')) && (await txt(p, M + ' .modalhead h2')).includes('Ноутбук'));
  // лимит публикаций
  admin(`insert into gimi_buyer_private.publications (user_id, kind, item_id, created_at) select ${q(buyer.id)}, 'wish', gen_random_uuid(), clock_timestamp() from generate_series(1, 30)`);
  await closeAll(p); await p.evaluate(() => openRequest()); await S.settle(p, 2500, 500);
  const quota = await p.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'), n = f?.querySelector('.quota-why-v121'); const sub = f ? [...f.querySelectorAll('button[type=submit]')] : []; return { box: f?.querySelector('.buyer-quota-v58 strong')?.textContent || '', note: n?.innerText.replace(/\s+/g, ' ').trim() || '', next: n?.querySelector('.why-next-v121')?.textContent || '', aria: sub.map(x => x.getAttribute('aria-disabled') + '/' + x.getAttribute('aria-describedby')), noteId: n?.querySelector('.why-v121')?.id }; });
  check('лимит исчерпан: рядом с формой причина «Лимит публикаций исчерпан» и шаг «Сведения о лимите»', /^Использовано 31 из 30/.test(quota.box) && /Лимит публикаций исчерпан/.test(quota.note) && quota.next === 'Сведения о лимите' && quota.noteId === 'quotaWhyV121', quota);
  check('кнопка отправки связана с причиной для экранного чтеца', quota.aria.length > 0 && quota.aria.every(a => a === 'true/quotaWhyV121'), quota);
  const before = Number(one(`select count(*) from public.requests where buyer_id = ${q(buyer.id)}`));
  const writes = b.st.writes.length;
  await p.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); f.elements.title.value = 'Желание сверх лимита'; f.requestSubmit ? f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) : null; }); await S.settle(p, 900);
  check('отправка при исчерпанном лимите не уходит на сервер, причина названа', Number(one(`select count(*) from public.requests where buyer_id = ${q(buyer.id)}`)) === before && b.st.writes.length === writes && /Лимит публикаций.*исчерпан/.test(await p.evaluate(() => document.getElementById('toast')?.innerText || '')), await p.evaluate(() => document.getElementById('toast')?.innerText || ''));
  await press(p, M + ' .quota-why-v121 .why-next-v121', 500);
  check('«Сведения о лимите» переводит к блоку лимита', await p.evaluate(() => document.activeElement?.classList.contains('buyer-quota-v58')));
  admin(`delete from gimi_buyer_private.publications where user_id = ${q(buyer.id)} and kind = 'wish' and item_id not in (select id from public.requests)`);
  await press(p, M + ' .quota-why-v121 [data-state-action-v121^="quota-retry"]', 1800);
  check('после появления свободных публикаций «Проверить снова» снимает причину и ограничение', await p.evaluate(() => { const f = document.querySelector('.overlay.show .modal form'); return !f.querySelector('.quota-why-v121') && ![...f.querySelectorAll('button[type=submit]')].some(x => x.getAttribute('aria-disabled') === 'true'); }), await txt(p, M + ' .buyer-quota-v58 strong'));
  check('форма желания с причиной без горизонтальной прокрутки', await noScroll(p));
  check('покупатель: ошибок страницы нет', pageErrs(b.st).length === 0, pageErrs(b.st)); await b.st.ctx.close();
  const l = await open(browser, lonely), lp = l.page;
  await tab(lp, 'deals', "activityRoleV34 = 'buyer'; activityArchiveV34 = false");
  why = await lp.evaluate(() => { const w = document.querySelector('#activityContent .why-v121'); return w ? { text: w.querySelector('.why-text-v121').textContent, next: w.querySelector('.why-next-v121')?.textContent || '' } : null; });
  check('сделок нет и предложений ещё нет: «ждём предложений» и переход к своим желаниям', why && /ждём предложений/.test(why.text) && why.next === 'Мои желания', why);
  await press(lp, '#activityContent .why-next-v121', 1500);
  check('«Мои желания» открывает вкладку желаний', await lp.evaluate(id => !!document.querySelector(`#activityContent [data-action="wish-row"][data-id="${id}"]`), w2));
  await lp.evaluate(() => openBuyerSubscriptionV58()); await S.settle(lp, 2500, 500);
  const sub = await lp.evaluate(() => { const m = document.querySelector('.overlay.show .modal'), b = m.querySelector('[data-action="tariffs-buyer"]'); return { title: m.querySelector('.modalhead h2')?.innerText || '', order: !!b && !b.disabled, dead: [...m.querySelectorAll('button:disabled')].filter(x => !x.nextElementSibling?.classList.contains('disabled-note-v54')).length }; });
  check('тарифы: одна страница, заявка на подписку доступна, недоступных кнопок без причины нет', /Тарифы/.test(sub.title) && sub.order && sub.dead === 0, sub);
  check('второй покупатель: ошибок страницы нет', pageErrs(l.st).length === 0, pageErrs(l.st)); await l.st.ctx.close();
}

/* ====================== 4. Совместные покупки ====================== */
async function crowd(browser) {
  const n = Date.now() % 100000, owner = S.addUser('cgo' + n), seller = S.addUser('cgs' + n), stranger = S.addUser('cgx' + n);
  console.log(`\n=== 4. СОВМЕСТНЫЕ ПОКУПКИ · ${SIZE.tag.toUpperCase()} ===`);
  const uuid = () => one('select gen_random_uuid()');
  const group = title => { calm(); return S.rpc(owner, 'hochu_crowd_v43', { p_action: 'create', p_data: { token: uuid(), title, category: 'Электроника', city: 'Екатеринбург', description: 'Бренд / марка: Apple\nМодель: iPhone 15\nВстроенная память: 256 ГБ', target: 6, days: 14, wanted_price: null, image_paths: [] } }).id; };
  const g1 = group('iPhone 15 256 ГБ для всех ' + n), g2 = group('Закрытая группа на наушники ' + n), g3 = group('Группа с предложением продавца и очень длинным названием для проверки переноса ' + n);
  S.rpc(seller, 'hochu_crowd_bid_v200', { p_campaign_id: g3, p_min_buyers: 3, p_unit_price: 58000, p_details: 'Опт от трёх штук' });
  admin(`set session_replication_role = replica; update public.hochu_crowd_campaigns_v200 set ends_at = now() - interval '1 hour' where id = ${q(g2)}; set session_replication_role = origin`);
  const x = await open(browser, stranger), p = x.page;
  await p.evaluate(() => navigate('crowd')); await S.settle(p, 2500, 500);
  const chip = id => p.evaluate(id => document.querySelector(`article.crowd-card-v44[data-crowd-card-v43="${id}"] > .crowd-state-v121 .state-chip-v121`)?.textContent || '', id);
  check('список групп: без предложений — «Ждём предложений продавцов»; с предложением — «Группа набирается»', await chip(g1) === 'Ждём предложений продавцов' && await chip(g3) === 'Группа набирается', [await chip(g1), await chip(g3)]);
  check('список групп без горизонтальной прокрутки', await noScroll(p));
  await p.evaluate(id => openCrowdV43(id), g3); await S.settle(p, 2800, 500);
  /* аудит 116, п. 676: кто ещё не вступил, видит рамку с ценой и набором, три шага и закреплённую кнопку */
  let info = await p.evaluate(() => { const d = document.querySelector('.overlay.show .modal section.crowd-visit-v164'), k = [...d.children], i = sel => k.findIndex(x => x.matches(sel)), join = d.querySelector('.cv-foot button[data-on-click^="changeCrowdV200("]'); return { first: k[0].className, frame: d.querySelector('.cv-frame').innerText.replace(/\s+/g, ' '), steps: d.querySelectorAll('.cv-steps li').length, specs: i('section.request-details-v51'), top: i('.cv-top'), last: k.at(-1).className, joinText: join?.innerText.trim(), joinOnScreen: !!join && join.getBoundingClientRect().bottom <= window.innerHeight }; });
  check('группа: сверху рамка — цена, сколько не хватает, набор и срок; шагов три', info.first === 'cv-top' && /Ещё \d+ человека? — и цена 58\s000 ₽/.test(info.frame) && /1 из \d+ участников до/.test(info.frame) && info.steps === 3, info);
  check('группа: характеристики — ниже цены, «Присоединиться» закреплена внизу и видна сразу', info.specs > info.top && info.last === 'cv-foot' && info.joinText === 'Присоединиться' && info.joinOnScreen, info);
  check('группа с длинным названием без горизонтальной прокрутки', await noScroll(p)); await shot(p, '4-crowd');
  await closeAll(p); await p.evaluate(id => openCrowdV43(id), g2); await S.settle(p, 2800, 500);
  info = await p.evaluate(() => { const d = document.querySelector('.overlay.show .modal section.crowd-detail-v52'), w = d.querySelector('.crowd-block-v121 .blocked-v121'); const btn = w?.querySelector('button[disabled]'); return { chip: d.querySelector('.crowd-block-v121 .state-chip-v121')?.textContent, button: btn?.innerText.trim(), note: w?.querySelector('.why-text-v121')?.textContent, next: w?.querySelector('.why-next-v121')?.textContent, described: btn ? !!document.getElementById(btn.getAttribute('aria-describedby')) : false, realJoin: !!d.querySelector(':scope > button[data-on-click^="changeCrowdV200("]') }; });
  check('закрытая группа: недоступное «Присоединиться» с причиной «Группа закрыта для новых участников» и шагом «Смотреть другие группы»', /^Не набралось: 1 из \d+$/.test(info.chip) && info.button === 'Присоединиться' && /закрыта для новых участников/.test(info.note) && info.next === 'Смотреть другие группы' && info.described && !info.realJoin, info);
  check('причина совпадает с настоящей проверкой: сервер тоже не даёт присоединиться', (() => { try { S.rpc(stranger, 'hochu_crowd_membership_v200', { p_campaign_id: g2, p_join: true }); return false; } catch { return true; } })());
  await press(p, M + ' .crowd-block-v121 .why-next-v121', 1500);
  check('«Смотреть другие группы» закрывает карточку и показывает список групп', await p.evaluate(() => !document.querySelector('.overlay.show') && !!document.querySelector('article.crowd-card-v44')));
  check('посторонний: ошибок страницы нет', pageErrs(x.st).length === 0, pageErrs(x.st)); await x.st.ctx.close();
  const o = await open(browser, owner), op = o.page;
  await op.evaluate(() => navigate('crowd')); await S.settle(op, 2000, 500); await op.evaluate(id => openCrowdV43(id), g2); await S.settle(op, 2800, 500);
  check('организатор закрытой группы: статус есть, недоступной кнопки присоединения нет', await op.evaluate(() => { const d = document.querySelector('.overlay.show .modal section.crowd-detail-v52'); return /^Не набралось: 1 из \d+$/.test(d.querySelector('.crowd-block-v121 .state-chip-v121')?.textContent) && !d.querySelector('.blocked-v121'); }));
  check('организатор: ошибок страницы нет', pageErrs(o.st).length === 0, pageErrs(o.st)); await o.st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    if (ONLY.includes('1')) await wishes(browser);
    if (ONLY.includes('2')) await dealsFlow(browser);
    if (ONLY.includes('3')) await reasons(browser);
    if (ONLY.includes('4')) await crowd(browser);
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e).toString().slice(0, 900)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`); process.exit(failed ? 1 : 0);
})();
