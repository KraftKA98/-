// ГИММИ 151 · «Созвездия» (CL-017) и групповые предложения (CL-022) в браузере, на закрытом стенде (stand.cjs).
// Покупатель видит плашку на своём желании, открывает созвездие и присоединяется, затем видит ступени цены;
// продавец видит обезличенный спрос и публикует предложение со ступенями; ссылка #star/<id> для гостя и участника.
// Телефон 390 и компьютер 1280, светлая и тёмная тема; без ошибок на странице и без горизонтальной прокрутки.
// Запуск: STAND_DB=gimi_stars node supabase/tests/stars_v151_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8705), ORIGIN = `http://localhost:${PORT}/`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 };
const M = '#modal';

/* ---------- Данные стенда: служебная запись площадки, три покупателя с похожими желаниями, продавец ---------- */
const CAT = 'Наушники';
const TITLE_RE = 'WH-1000XM5';
// Повторный запуск: убираем свои прошлые созвездия и желания этого сценария (только стенд).
try { admin(`delete from public.hochu_crowd_campaigns_v200 c using gimmi_v151_stars.stars s where s.campaign_id = c.id and s.category = ${q(CAT)} and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id)`); } catch (e) { console.log('очистка созвездий: ' + e.message); }
try { admin(`update public.requests set status = 'closed' where category = ${q(CAT)} and title like ${q('%' + TITLE_RE + '%')} and status = 'open'`); } catch (e) { console.log('очистка желаний: ' + e.message); }
let owner = admin(`select user_id from public.hochu_owners order by created_at, user_id limit 1`);
if (!owner) { owner = S.addUser('owner151').id; admin(`insert into public.hochu_owners (user_id, created_at) values (${q(owner)}, now() - interval '10 years')`); }
const aged = who => { admin(`update auth.users set created_at = now() - interval '30 days' where id = ${q(who.id)}`); return who; };
const [b1, b2, b3, s1] = ['buyer1', 'buyer2', 'buyer3', 'seller1'].map(n => aged(S.addUser('sv151' + n)));
const DESC = 'Бренд / марка: Sony\nМодель: WH-1000XM5\nСостояние: Новое\nЧёрные, с чеком и гарантией.';
const wish = (who, title, budget) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget, quantity) values (${q(who.id)}, ${q(title)}, ${q(DESC)}, ${q(CAT)}, 'Екатеринбург', ${budget}, 1) returning id`).trim(); };
const w1 = wish(b1, 'Наушники Sony WH-1000XM5', 32000);
const w2 = wish(b2, 'Sony WH-1000XM5 новые', 30000);
const w3 = wish(b3, 'Беспроводные Sony WH-1000XM5', 31000);
admin(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): поиск созвездий — заданием диспетчера
const star = admin(`select s.id from gimmi_v151_stars.stars s join gimmi_v151_stars.candidates c on c.star_id = s.id where c.request_id = ${q(w3)} and s.status = 'open'`);
check('три похожих желания — созвездие создано при публикации', /^[0-9a-f-]{36}$/.test(star), star);
const names = [b1, b2, b3].map(b => 'Тест ' + b.name);

/* ---------- Вспомогательное ---------- */
async function open(browser, who, { ctx = PHONE, dark = false, hash = '' } = {}) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: ctx });
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  const page = await st.ctx.newPage(), consoleErrors = [];
  page.on('dialog', d => d.accept());
  page.on('pageerror', e => st.pageErrors.push(String(e.message).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text().slice(0, 300)); });
  st.consoleErrors = consoleErrors;
  await page.goto(ORIGIN + hash, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db && !!window.starsV151, null, { timeout: 30000 }).catch(() => {});
  await S.settle(page, 1800);
  return { st, page };
}
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const text = (page, sel) => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/ /g, ' ').replace(/\s*\n+\s*/g, ' / '), sel);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const waitStar = page => page.waitForSelector(`${M} .sv151-page`, { timeout: 15000 }).then(() => S.settle(page, 1500, 100));
async function clean(tag, st, page) {
  check(`${tag}: нет ошибок на странице и в консоли`, !st.pageErrors.length && !st.consoleErrors.length, [...st.pageErrors, ...st.consoleErrors]);
  check(`${tag}: нет горизонтальной прокрутки`, await noScroll(page));
  const stand = st.errors.filter(e => /gimmi_stars_v151/.test(e));
  check(`${tag}: обращения к созвездиям без ошибок`, !stand.length, stand);
}

(async () => {
  const browser = await chromium.launch();
  const server = await S.serve(PORT);
  try {
    /* 1. Покупатель на телефоне, светлая тема: плашка на своём желании → созвездие → присоединиться */
    {
      const { st, page } = await open(browser, b1);
      await page.evaluate(() => { navigate('activity'); activityMode = 'requests'; renderActivity(); });
      await page.waitForFunction(id => /объединиться/.test(document.querySelector(`#activityContent [data-wish-id="${id}"]`)?.innerText || ''), w1, { timeout: 15000 }).catch(() => {});
      const plaque = await text(page, `#activityContent [data-wish-id="${w1}"]`);
      check('«хотят то же — объединиться?» в строке своего желания', /хотят то же|объединиться/i.test(plaque), plaque);
      if (!plaque) console.log('  диагностика:', JSON.stringify(await page.evaluate(async id => ({
        cards: document.querySelectorAll(`[data-wish-id="${id}"]`).length,
        inRequests: (typeof requests !== 'undefined' && Array.isArray(requests)) ? requests.filter(r => r.id === id).map(r => ({ status: r.status, mine: r.buyer_id === user?.id })) : 'нет списка',
        cache: window.starsV151.state(id),
        server: await window.starsV151.call('for_requests', { ids: [id] }).then(d => !!d?.[id], e => 'ошибка ' + e.message),
      }), w1)));
      await page.locator(`#activityContent [data-wish-id="${w1}"]`).click(); /* кнопка группы — внутри желания (аудит 116, п. 689) */
      await page.locator(`#modal [data-sv151-box] [data-sv151-open]:visible`).first().click({ timeout: 15000 });
      await waitStar(page);
      const t = await text(page, `${M} .sv151-page`);
      check('экран созвездия: участники, объём спроса, бюджеты, статус', /Участник/i.test(t) && /спрос/i.test(t) && /Сбор/i.test(t), t.slice(0, 400));
      check('предложение присоединиться со своим желанием', await page.locator(`${M} form[data-sv151-join] input[value="${w1}"]`).count() === 1);
      check('созвездие нарисовано (SVG с подписью для чтецов)', await page.evaluate(() => !!document.querySelector('#modal svg.sv151-sky[aria-label]')));
      await page.locator(`${M} form[data-sv151-join] [type=submit]`).click();
      await page.waitForSelector(`${M} .sv151-me.is-member`, { timeout: 10000 }).catch(() => {});
      check('после «Присоединиться» — «Ты в группе» и кнопка выхода', /Ты в группе/.test(await text(page, `${M} .sv151-me`)) && await page.locator(`${M} [data-sv151-act="leave"]`).count() === 1);
      check('в базе участие активно и попало в участники «Толпой»', admin(`select count(*) from gimmi_v151_stars.members m join gimmi_v151_stars.stars s on s.id = m.star_id join public.hochu_crowd_members_v200 c on c.campaign_id = s.campaign_id and c.buyer_id = m.buyer_id where m.star_id = ${q(star)} and m.buyer_id = ${q(b1.id)} and m.status = 'active'`) === '1');
      await S.settle(page, 3600); /* подсказка «Ты в созвездии» исчезает; снимок — с созвездием сверху */
      await page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); if (m) m.scrollTop = 0; document.querySelector('#modal .sv151-hero')?.scrollIntoView({ block: 'start' }); });
      await S.settle(page, 500);
      await shot(page, '1-buyer-joined-390-light');
      await clean('покупатель 390 светлая', st, page);
      await st.ctx.close();
    }
    calm(); S.rpc(b2, 'gimmi_stars_v151', { p_action: 'join', p_data: { id: star, request_id: w2 } });

    /* 2. Продавец на компьютере, тёмная тема: спрос из меню профиля → предложение со ступенями */
    {
      const { st, page } = await open(browser, s1, { ctx: DESK, dark: true });
      check('тёмная тема включена', await page.evaluate(() => document.documentElement.dataset.themeV78 === 'dark'));
      await page.evaluate(() => navigate('profile')); await S.settle(page, 1200);
      check('в профиле, в «Покупках», — «Мои созвездия»', await page.locator('#profileContent [data-on-click*="starsV151.openMine"]').count() === 1);
      await page.locator('#profileContent [data-on-click*="openSellerCabinetV36"]').first().click(); await S.settle(page, 900);
      const viaMenu = await page.evaluate(() => { const b = document.querySelector('#modal [data-on-click*="starsV151.openDemand"]'); if (!b) return false; b.closest('details')?.setAttribute('open', ''); b.click(); return true; });
      check('пункт «Созвездия · коллективный спрос» в кабинете продавца, раздел «Продажи»', viaMenu);
      if (!viaMenu) await page.evaluate(() => starsV151.openDemand());
      await page.waitForSelector(`${M} .sv151-card`, { timeout: 15000 }).catch(() => {});
      const list = await text(page, `${M} [data-sv151-list]`);
      check('продавец видит спрос: число участников, объём и диапазон бюджетов', /WH-1000XM5/.test(list) && /2 участ/.test(list) && /шт\. в спросе/.test(list) && /бюджеты/.test(list), list.slice(0, 400));
      const html = await page.evaluate(() => document.querySelector('#modal').innerHTML);
      check('в спросе нет имён покупателей и ссылок на их желания', !names.some(n => html.includes(n)) && ![w1, w2, w3].some(w => html.includes(w)));
      await page.locator(`${M} .sv151-card [data-sv151-open="${star}"]`).first().click();
      await waitStar(page);
      check('продавец не видит чужих цен и может сделать предложение', await page.locator(`${M} [data-sv151-act="offer"]`).count() === 1 && await page.locator(`${M} .sv151-offer`).count() === 0);
      const starHtml = await page.evaluate(() => document.querySelector('#modal').innerHTML);
      check('на экране созвездия у продавца тоже нет имён покупателей', !names.some(n => starHtml.includes(n)));
      await page.locator(`${M} [data-sv151-act="offer"]`).click();
      await page.waitForSelector(`${M} form[data-sv151-offer]`, { timeout: 8000 });
      const f = `${M} form[data-sv151-offer]`;
      await page.fill(`${f} [name=base_price]`, '30000');
      await page.locator(`${f} [name=tier_min]`).nth(0).fill('3');
      await page.locator(`${f} [name=tier_price]`).nth(0).fill('27000');
      await page.locator(`${f} [name=tier_min]`).nth(1).fill('4');
      await page.locator(`${f} [name=tier_price]`).nth(1).fill('25000');
      await page.fill(`${f} [name=max_buyers]`, '10');
      await page.fill(`${f} [name=stock]`, '12');
      await page.fill(`${f} [name=details]`, 'Оригинал, гарантия 1 год, доставка по Екатеринбургу бесплатно.');
      await S.settle(page, 1500, 100);
      const prev = await text(page, `${f} [data-sv151-preview]`);
      check('живой предпросмотр лестницы цен в форме', /27 000/.test(prev) && /25 000/.test(prev) && /3 000/.test(prev), prev);
      await page.locator(`${f} [data-sv151-preview]`).evaluate(n => n.scrollIntoView({ block: 'center' })); await S.settle(page, 1500, 100);
      await shot(page, '2-seller-offer-form-1280-dark');
      await page.locator(`${f} [type=submit]`).click();
      await page.waitForSelector(`${M} .sv151-offer.is-mine`, { timeout: 15000 }).catch(() => {});
      const mine = await text(page, `${M} .sv151-offer.is-mine`);
      check('предложение опубликовано: ступени, экономия, заполнение и запас', /27 000/.test(mine) && /25 000/.test(mine) && /−3 000/.test(mine) && /−5 000/.test(mine) && /12/.test(mine), mine.slice(0, 500));
      check('в базе: 2 ступени = 2 ставки «Толпой»', admin(`select count(*) from gimmi_v151_stars.offer_tiers t join gimmi_v151_stars.offers o on o.id = t.offer_id where o.star_id = ${q(star)} and o.seller_id = ${q(s1.id)} and t.active and t.bid_id is not null`) === '2');
      check('уведомление участникам о групповом предложении', admin(`select count(*) from public.notifications where recipient_id in (${q(b1.id)}, ${q(b2.id)}) and title like '✨ Вместе дешевле · Групповое предложение%'`) === '2');
      await clean('продавец 1280 тёмная', st, page);
      await st.ctx.close();
    }

    /* 3. Участник по ссылке #star/<id> на компьютере, светлая тема: видит ступени и текущую цену */
    {
      const { st, page } = await open(browser, b1, { ctx: DESK, hash: '#star/' + star });
      await waitStar(page);
      const t = await text(page, `${M} .sv151-page`);
      check('ссылка #star/<id> открывает созвездие', /WH-1000XM5/.test(t), t.slice(0, 200));
      check('участник видит ступени 27 000 (от 3) и 25 000 (от 4), экономию от цены для одного 30 000', /27 000/.test(t) && /25 000/.test(t) && /3 000/.test(t) && /5 000/.test(t) && /30 000/.test(t), t.slice(0, 900));
      check('подсказка до следующей ступени: ещё 1 участник', /ещё 1/i.test(t), t.slice(0, 900));
      check('статус «Есть предложение»', await page.evaluate(() => /предложение/i.test(document.querySelector('#modal .sv151-steps .is-now')?.textContent || '')));
      check('хэш ссылки убран после открытия', await page.evaluate(() => !/star\//.test(location.hash)));
      await shot(page, '3-buyer-tiers-1280-light');
      await clean('участник 1280 светлая', st, page);
      await st.ctx.close();
    }

    /* 4. Гость по ссылке на телефоне, тёмная тема: просьба войти */
    {
      const { st, page } = await open(browser, null, { dark: true, hash: '#star/' + star });
      await page.waitForSelector(`${M} .sv151-guest`, { timeout: 15000 }).catch(() => {});
      await page.waitForSelector(`${M} [data-star-want]`, { timeout: 15000 }).catch(() => {});
      check('гость по ссылке видит товар, «Хочу такой же» и вход (новый аудит, п. 409)', /WH-1000XM5[\s\S]*Хочу такой же[\s\S]*войти/.test(await text(page, `${M} .sv151-guest`)) && await page.locator(`${M} [data-sv151-login]`).count() === 1);
      check('гостю не показаны цены и участники', !/27 000/.test(await text(page, M)));
      await clean('гость 390 тёмная', st, page);
      await st.ctx.close();
    }

    /* 5. Третий покупатель на телефоне, тёмная тема: видит предложение до вступления, вступает — порог достигнут */
    {
      const { st, page } = await open(browser, b3, { dark: true });
      await page.evaluate(id => showRequest(id), w3);
      await page.waitForSelector(`${M} [data-sv151-box]`, { timeout: 15000 }).catch(() => {});
      check('в открытом своём желании — блок созвездия и отметка о групповом предложении', /групповое предложение/.test(await text(page, `${M} [data-sv151-box]`)), await text(page, `${M} [data-sv151-box]`));
      await page.locator(`${M} [data-sv151-box] [data-sv151-open]`).first().click();
      await waitStar(page);
      check('кандидат видит предложение и ступени до вступления', await page.locator(`${M} .sv151-offer .sv151-tier`).count() >= 3);
      await page.locator(`${M} form[data-sv151-join] [type=submit]`).click();
      await page.waitForSelector(`${M} .sv151-me.is-member`, { timeout: 10000 }).catch(() => {});
      const t = await text(page, `${M} .sv151-page`);
      check('после вступления третьего: цена 27 000, до 25 000 — ещё 1, статус «Порог достигнут»', /27 000/.test(t) && /ещё 1/i.test(t) && /Порог достигнут/i.test(await text(page, `${M} .sv151-steps .is-now`)), t.slice(0, 900));
      check('в базе: три активных участника «Толпой», ступень от 3 достигнута', admin(`select count(*) from public.hochu_crowd_members_v200 c join gimmi_v151_stars.stars s on s.campaign_id = c.campaign_id where s.id = ${q(star)}`) === '3');
      await S.settle(page, 3600);
      await page.locator(`${M} .sv151-offer`).first().scrollIntoViewIfNeeded();
      await shot(page, '4-buyer-threshold-390-dark');
      await clean('покупатель 390 тёмная', st, page);
      await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
