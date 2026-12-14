// ГИММИ 151 (CL-052): замер запросов к Supabase на стенде — покупатель с открытым желанием и предложением,
// продавец с открытой перепиской. Считаются все HTTP-запросы страницы к *.supabase.co (стенд их перехватывает).
// Запуск: STAND_DB=gimi_infra LIVE=0|1 VIS=180 HID=120 PORT=8701 node supabase/tests/infra_v151_perf.cjs [путь к stand.cjs] > out.json
//   LIVE=1 — эмуляция состояния Realtime «live» (на стенде Realtime не работает): gimmiLiveV151.state подменяется на 'live'.
//   Путь к stand.cjs позволяет замерить другую сборку (например, базовый коммит в отдельной папке).
const path = require('path');
const { chromium } = require('playwright');
const S = require(process.argv[2] ? path.resolve(process.argv[2]) : './stand.cjs'), { q } = S;
const PORT = +(process.env.PORT || 8701), ORIGIN = `http://localhost:${PORT}/`;
const VIS = +(process.env.VIS || 180), HID = +(process.env.HID || 120), LIVE = process.env.LIVE === '1';
const calm = () => { try { S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} };

async function run(browser, role, who, wish, offer) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: { deviceScaleFactor: 1 } });
  const page = await st.ctx.newPage(), reqs = [];
  page.on('request', r => { if (/supabase\.co/.test(r.url()) && !/^wss?:/.test(r.url())) reqs.push({ t: Date.now(), u: r.url().replace(/\?.*/, '').replace(/.*supabase\.co/, ''), m: r.method() }); });
  page.on('pageerror', e => st.pageErrors.push(e.message));
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(id => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && typeof user !== 'undefined' && !!user && offers.some(o => o.id === id), offer, { timeout: 60000 });
  /* Первая полная загрузка должна закончиться: по её завершении сайт может сменить окно (приглашения, восстановление). */
  await page.waitForFunction(() => typeof refreshFlightV601 === 'undefined' || !refreshFlightV601, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  if (LIVE) await page.evaluate(() => { if (window.gimmiLiveV151) Object.defineProperty(window.gimmiLiveV151, 'state', { configurable: true, get: () => 'live', set() {} }); });
  const isOpen = () => page.evaluate(role => document.getElementById('overlay')?.classList.contains('show') && (role === 'buyer' ? !!document.querySelector('#modal #requestOffers [data-offer-id]') : !!document.querySelector('#modal #chatMessages')), role);
  for (let i = 0; i < 3; i++) {
    if (role === 'buyer') await page.evaluate(id => showRequest(id), wish); else await page.evaluate(id => openChat(id), offer);
    await page.waitForTimeout(5000);
    if (await isOpen()) break;
  }
  const openedAtStart = await isOpen();
  const initial = reqs.length, mark = reqs.length;
  await page.waitForTimeout(VIS * 1000);
  const visible = reqs.slice(mark);
  /* Сценарий действительно открыт до конца замера: окно желания с предложениями или переписка. */
  const opened = await page.evaluate(role => ({ ok: document.getElementById('overlay')?.classList.contains('show') && (role === 'buyer' ? !!document.querySelector('#modal #requestOffers [data-offer-id]') : !!document.querySelector('#modal #chatMessages')), title: document.querySelector('#modal .modalhead h2')?.textContent || '' }), role);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const mark2 = reqs.length;
  await page.waitForTimeout(HID * 1000);
  const hiddenReqs = reqs.slice(mark2);
  const kinds = list => Object.entries(list.reduce((a, r) => { const k = r.m + ' ' + r.u; a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const state = await page.evaluate(() => ({ live: window.gimmiLiveV151?.state || null, data: window.gData?.stats?.() || null }));
  await st.ctx.close();
  return { role, openedAtStart, opened, initial, visible: visible.length, hidden: hiddenReqs.length, visibleKinds: kinds(visible), hiddenKinds: kinds(hiddenReqs), state, pageErrors: st.pageErrors.slice(0, 5), standErrors: st.errors.slice(0, 5) };
}

(async () => {
  calm();
  const buyer = S.addUser('perfb' + Date.now()), seller = S.addUser('perfs' + Date.now());
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Замер: смартфон', 'Нужен новый, с гарантией и чеком. Цвет чёрный.', 'Электроника', 'Екатеринбург', 70000) returning id`).trim();
  const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 65000, 'Новый, гарантия год, привезу сам') returning id`).trim();
  S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Здравствуйте! Есть в наличии.') returning id`);
  S.runAs(buyer, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(buyer.id)}, 'Добрый день, а чек будет?') returning id`);
  const server = await S.serve(PORT), browser = await chromium.launch();
  try {
    const out = await Promise.all([run(browser, 'buyer', buyer, wish, offer), run(browser, 'seller', seller, wish, offer)]);
    console.log(JSON.stringify({ live: LIVE, vis: VIS, hid: HID, stand: process.argv[2] || 'own', results: out }, null, 1));
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
