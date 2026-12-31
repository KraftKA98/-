// ГИММИ 164.3.66 (аудит, п. 114): вошедший делает меньше запросов — снимок аккаунта и общий запрос мелких чтений.
// 1) Перечень функций на сайте совпадает с перечнем в функции базы gimmi_batch.
// 2) Главная вошедшего загружается с первого раза, даже если последний скрипт страницы пришёл позже данных.
// 3) Данные из снимка — те же, что из прежних отдельных запросов; без функции в базе сайт работает прежним способом.
// 4) Карточка: чтения уходят вместе; сбой общего запроса или ошибка одного вызова не мешают остальным.
// 5) Второй проход обновления подряд не нужен, а после записи — нужен.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const port = Number(process.env.STAND_PORT || 8985), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('bt1b' + n), seller = S.addUser('bt1s' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Желание '||g||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,3) g;
    insert into public.requests (buyer_id,title,description,category,city,budget,status) values (${q(buyer.id)},'Закрытое ${n}','Описание','Спорт','Екатеринбург',500,'closed');
    insert into public.offers (request_id,seller_id,price,description) select id,${q(seller.id)},900,'Есть в наличии' from public.requests where buyer_id=${q(buyer.id)};
    insert into public.offer_images (offer_id,path) select o.id,${q(seller.id + '/a.png')} from public.offers o where o.seller_id=${q(seller.id)} limit 1;
    insert into public.notifications (recipient_id,title,body) values (${q(seller.id)},'Проверка','Уведомление ${n}');
    insert into public.seller_subscriptions (seller_id,category,city,enabled) values (${q(seller.id)},'Спорт','',true);
    set session_replication_role=origin`);
  const rid = S.admin(`select id from public.requests where buyer_id=${q(buyer.id)} and status='open' order by title limit 1`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, cors = { 'access-control-allow-origin': '*' };
  const deny = (st, name, status, body) => st.ctx.route(new RegExp('/rpc/' + name + '$'), r => (r.request().method() === 'OPTIONS' ? r.fallback() : r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })));
  const state = p => p.evaluate(() => ({ profile, isAdmin, isOwner, offers, offerImages, deals, reviews, notifications, subscriptions, unreadExtraV138,
    own: [ownPage153?.total, ownPage153?.more], matching: matchingRequests.map(m => m.id).sort(), requests: requests.map(r => JSON.stringify(Object.entries(r).sort())).sort() }));
  const count = (st, name) => st.log.filter(x => x === 'RPC ' + name).length;
  try {
    // Перечень — из самой базы: миграции правят функцию и частями, не только целиком.
    const sql = S.admin("select pg_get_functiondef('public.gimmi_batch(jsonb)'::regprocedure)");
    const spec = JSON.parse(sql.split('$json$')[1]);

    /* ---------- главная: последний файл сценариев задержан, данные приходят раньше ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: seller, context: ctx });
    const last = (fs.readFileSync(path.join(S.ROOT, 'index.html'), 'utf8').match(/bundle-\d+-[0-9a-f]+\.js/g) || []).pop();
    let shown = '';
    await st.ctx.route('**/' + last, async r => { await new Promise(done => setTimeout(done, 1500)); await r.continue(); });
    await st.ctx.exposeFunction('noteFailure', text => { shown = shown || text; });
    await st.ctx.addInitScript(() => new MutationObserver(() => { const el = document.querySelector('[data-load-failure-v601]'); if (el) window.noteFailure(el.innerText); }).observe(document, { childList: true, subtree: true }));
    let p = await st.open(); await S.settle(p, 12000, 1200);
    check('главная вошедшего: данные раньше скриптов — без «Загрузка задерживается» и второй загрузки', !shown && count(st, 'gimmi_account_snapshot') === 1 && !st.pageErrors.length, { shown, snaps: count(st, 'gimmi_account_snapshot'), errors: st.pageErrors });
    const list = await p.evaluate(() => gData.batchList);
    const same = Object.keys(spec).length === Object.keys(list).length && Object.entries(spec).every(([k, v]) => k in list && (v.act || []).slice().sort().join(' ') === list[k].split(' ').filter(Boolean).sort().join(' '));
    check('перечень общего запроса на сайте и в базе один и тот же', same, { site: Object.keys(list).length, db: Object.keys(spec).length });
    check('таблицы аккаунта отдельными запросами не читаются', !st.log.some(x => /^(GET|HEAD) (profiles|offer_images|deals|seller_reviews|notifications|seller_subscriptions|hochu_direct_chats_v237)$/.test(x)), st.log);
    const home = st.http; console.log('  главная вошедшего, запросов: ' + home + ' (в том числе разовые: визит, источник, посещение за день)');
    check('главная вошедшего: не больше 12 запросов', home <= 12, st.log);
    const withSnap = await state(p);

    /* ---------- карточка: чтения вместе ---------- */
    const before = st.http; await p.evaluate(id => showRequest(id), rid); await p.waitForSelector('#overlay.show .modal', { timeout: 15000 }); await S.settle(p, 12000, 1200);
    const card = await p.evaluate(() => ({ text: document.getElementById('modal').innerText.length, batches: gData.stats().batches, batched: gData.stats().batched }));
    console.log('  карточка у продавца, запросов: ' + (st.http - before) + ', вызовов внутри общих: ' + card.batched);
    check('карточка у продавца: не больше 14 запросов, чтения ушли вместе', st.http - before <= 14 && card.batches >= 2 && card.batched >= 12, { http: st.http - before, ...card });

    /* ---------- ошибка одного вызова и обычный ответ другого ---------- */
    const pair = await p.evaluate(async id => { const [a, b] = await Promise.all([db.rpc('hochu_questions_v249', { p_request_id: 'не-uuid' }), db.rpc('gimmi_public_profile_v157', { p_user_id: id })]); return { code: a.error?.code, status: a.status, ok: !b.error && !!b.data }; }, seller.id);
    check('ошибка одного вызова не мешает другому: код и статус как у отдельного запроса', pair.code === '22P02' && pair.status === 400 && pair.ok, pair);

    /* ---------- второй проход подряд ---------- */
    const twice = await p.evaluate(async () => { closeModal(); await refreshAll(); const fresh = refreshV164.recent(); await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notifications[0].id); return { fresh, afterWrite: refreshV164.recent() }; });
    check('сразу после обновления второй проход не нужен, после записи — нужен', twice.fresh === true && twice.afterWrite === false, twice);
    await st.ctx.close();
    S.admin(`update public.notifications set read_at=null where recipient_id=${q(seller.id)}`);

    /* ---------- функций в базе нет: прежний способ, те же данные ---------- */
    st = await S.openBrowser(browser, { origin, startAs: seller, context: ctx });
    const missing = { code: 'PGRST202', message: 'Could not find the function', details: null, hint: null };
    for (const name of ['gimmi_account_snapshot', 'gimmi_batch', 'gimmi_live_scope']) await deny(st, name, 404, missing);
    p = await st.open(); await p.waitForFunction(() => !!profile && subscriptions.length > 0, null, { timeout: 15000 }).catch(() => null); await S.settle(p, 12000, 1200);
    const old = await state(p), diff = Object.keys(old).filter(k => JSON.stringify(old[k]) !== JSON.stringify(withSnap[k]));
    check('без функций в базе данные те же, что из снимка', !diff.length && old.offers.length === 4 && old.offerImages.length === 1, diff.map(k => [k, withSnap[k], old[k]]));
    await p.evaluate(id => showRequest(id), rid); await p.waitForSelector('#overlay.show .modal', { timeout: 15000 }); await S.settle(p, 12000, 1200);
    const plain = await p.evaluate(() => ({ text: document.getElementById('modal').innerText.length, batches: gData.stats().batches }));
    check('без общего запроса карточка показывает то же (вызовы уходят по одному)', plain.batches === 0 && Math.abs(plain.text - card.text) < 40, { plain, card });
    await st.ctx.close();

    /* ---------- общий запрос отвечает ошибкой сервера ---------- */
    st = await S.openBrowser(browser, { origin, startAs: seller, context: ctx });
    await deny(st, 'gimmi_batch', 500, { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null });
    p = await st.open(); await S.settle(p, 12000, 1200);
    await p.evaluate(id => showRequest(id), rid); await p.waitForSelector('#overlay.show .modal', { timeout: 15000 }); await S.settle(p, 12000, 1200);
    const broken = await p.evaluate(() => document.getElementById('modal').innerText.length);
    check('сбой общего запроса: вызовы повторяются по одному, карточка полная', Math.abs(broken - card.text) < 40, { broken, card: card.text });
    await st.ctx.close();

    /* ---------- публикация желания (164.3.82–83): только что записанное не перечитывается, мелкие подписи уходят вместе ---------- */
    st = await S.openBrowser(browser, { origin, startAs: buyer, desktop: true });
    const net = []; st.ctx.on('request', r => { const m = r.url().match(/\/rest\/v1\/(.+)$/); if (m && r.method() !== 'OPTIONS') net.push(r.method() + ' ' + decodeURIComponent(m[1])); });
    p = await st.open();
    // Измеряем запросы именно публикации. Независимый 12-секундный опрос чатов может попасть в окно
    // на медленном стенде; его поведение проверяется отдельно в chat_again_v164_browser.cjs.
    // Любой запрос чатов, вызванный самой публикацией, остаётся в журнале и учитывается.
    await p.evaluate(() => { clearInterval(dmPollTimerV237); dmPollTimerV237 = null; });
    await S.settle(p, 12000, 1200);
    const M = '.overlay.show .modal form', title = 'Диван угловой ' + n, from = net.length;
    await p.fill('#wishInputV64', title); await p.click('#wishBarV64 button[type=submit]'); await p.waitForSelector(M + ' [name=title]');
    const next = async () => { const b = p.locator(M + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) await b.click(); };
    await S.settle(p, 6000, 600);
    if (!await p.locator(M + ' [name=budget]').isVisible()) await next();
    await p.locator(M + ' [name=budget]').fill('45000');
    for (let i = 0; i < 3 && !await p.locator(M + ' [type=submit]').isVisible(); i++) await next();
    await p.locator(M + ' [type=submit]').click();
    const confirm = p.locator('#wishPublishConfirmV42'); await confirm.waitFor({ timeout: 4000 }).then(() => confirm.click(), () => {});
    await p.waitForSelector('#modal [data-published-v158]', { timeout: 15000 }); await S.settle(p, 9000, 1500);
    const sent = net.slice(from); console.log('  публикация желания, запросов: ' + sent.length);
    check('желание опубликовано один раз', S.admin(`select count(*) from public.requests where buyer_id=${q(buyer.id)} and title=${q(title)}`) === '1', sent);
    // Общий запрос собирает вызовы, ушедшие почти одновременно: на медленной машине тех же вызовов столько же, а общих запросов больше.
    // Поэтому отдельно считаются прочие запросы (это число от скорости почти не зависит) и все вместе — с запасом.
    const single = sent.filter(x => !/rpc\/gimmi_batch$/.test(x));
    check('публикация желания: не больше 11 отдельных запросов и 16 всего', single.length <= 11 && sent.length <= 16, sent.map(x => x.slice(0, 40) + (x.match(/[?&]id=[^&]*/) || "")));
    check('после публикации нет чтений того, что уже известно', !sent.some(x => /^GET .*select=(is_hidden|id,alt_options|id,is_alternative)(&|$)/.test(x)), sent.filter(x => x.startsWith('GET')));
    check('охват и просмотры видны, ошибок страницы нет', await p.waitForSelector('#modal [data-reach-v164]', { timeout: 6000 }).then(() => true, () => false) && !st.pageErrors.length, st.pageErrors);
    // Новый аудит, п. 511: заголовок не обещает продавцов, а при нуле подписанных текст с ним не спорит.
    const done = await p.evaluate(() => document.querySelector('#modal [data-published-v158]').innerText.replace(/\s+/g, ' '));
    check('после публикации: «Желание опубликовано», без «Продавцы уже видят»; подписанных нет — сказано прямо и что сделать', /^Желание опубликовано Оно в каталоге\./.test(done) && !/Продавцы уже видят|Готово!/.test(done)
      && /Продавцов с подпиской на эту категорию в твоём городе пока нет, поэтому предложения могут прийти не сразу\..*кнопка «Поделиться»/.test(done), done);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/published-390.png' });
    await p.evaluate(() => dmStartPollingV237());
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; } finally { await browser.close(); server.close(); }
  console.log(failed ? `batch_v164: не пройдено ${failed}` : 'batch_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
