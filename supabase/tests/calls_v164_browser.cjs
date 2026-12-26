// ГИММИ 164.3.74 (аудит, п. 089): звонки через сайт на закрытом стенде — два браузера Chromium с имитацией микрофона.
//  · простой вошедшего: пока Realtime подключён, запросов hochu_calls_v38 нет;
//  · вызов приходит событием Realtime (стенд отвечает за сервер событий), без опроса; разговор: звук идёт в обе стороны;
//  · завершение, отказ, отмена и «Пропущенный звонок»; нет Realtime — вызов находит редкая проверка;
//  · окно перед первым звонком, меню «Связаться», отказ в микрофоне, закрытие страницы.
// Настоящие серверы STUN и настоящий микрофон здесь не участвуют. Запуск: STAND_DB=gimi_ci node supabase/tests/calls_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8733), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0, last = null;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const rpcs = st => st.log.filter(x => x === 'RPC hochu_calls_v38').length;
const PANEL = '#callPanelV38';
const panel = page => page.evaluate(() => document.querySelector('#callPanelV38')?.innerText.replace(/\s+/g, ' ') || '');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const calm = () => S.admin('delete from gimi_launch_private.rate_windows');

/* Сервер событий: отвечает на подключение канала и присылает строки таблицы notifications (как postgres_changes). */
async function realtime(st) {
  const live = { sockets: new Set(), joins: [] };
  await st.ctx.routeWebSocket(/supabase\.co/, ws => {
    live.sockets.add(ws);
    ws.onClose(() => live.sockets.delete(ws));
    ws.onMessage(text => {
      const raw = JSON.parse(text), list = Array.isArray(raw);
      const [join, ref, topic, event, payload] = list ? raw : [raw.join_ref, raw.ref, raw.topic, raw.event, raw.payload];
      const send = (ev, data, r = null) => ws.send(JSON.stringify(list ? [join, r, topic, ev, data] : { topic, event: ev, payload: data, ref: r, join_ref: join }));
      if (live.down) return; // Realtime недоступен: подключение остаётся без ответа
      ws.last ||= {};
      if (event !== 'phx_join') return send('phx_reply', { status: 'ok', response: {} }, ref);
      const wanted = (payload.config?.postgres_changes || []).map((x, i) => ({ id: i + 1, ...x }));
      send('phx_reply', { status: 'ok', response: { postgres_changes: wanted } }, ref);
      live.joins.push({ wanted, emit: (type, record) => {
        const ids = wanted.filter(w => w.table === 'notifications' && w.event === type).map(w => w.id);
        if (ids.length) send('postgres_changes', { ids, data: { schema: 'public', table: 'notifications', type, commit_timestamp: new Date().toISOString(), columns: Object.keys(record).map(name => ({ name, type: 'text' })), record, errors: null } });
      } });
    });
  });
  live.notice = (who, type = 'INSERT') => {
    const row = JSON.parse(S.admin(`select to_jsonb(n) from public.notifications n where recipient_id = '${who.id}' order by created_at desc limit 1`) || 'null');
    if (row) for (const join of live.joins) join.emit(type, row);
    return row;
  };
  return live;
}
const noticeOf = who => S.admin(`select title from public.notifications where recipient_id = '${who.id}' and title in ('Входящий звонок', 'Пропущенный звонок') order by created_at desc limit 1`);
const stateOf = () => S.admin('select state from hochu_calls_private.calls order by created_at desc limit 1');
const wait = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 150)); } };
/* Звук собеседника действительно приходит: растёт число принятых байтов. */
const hears = page => page.evaluate(async () => {
  const pc = window.testPeers.at(-1), bytes = async () => { let n = 0; (await pc.getStats()).forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio') n += r.bytesReceived; }); return n; };
  const from = await bytes();
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 100)); if (await bytes() > from) return true; }
  return false;
});

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('cba' + n), seller = S.addUser('cbs' + n);
    calm();
    const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values ('${buyer.id}', 'Стол', '', 'Мебель', 'Екатеринбург', 9000) returning id`).trim();
    const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values ('${wish}', '${seller.id}', 8000, 'Белый') returning id`).trim();
    const start = async who => {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: { permissions: ['microphone'] } });
      const live = await realtime(st);
      await st.ctx.addInitScript(() => {
        window.testPeers = [];
        const Base = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends Base { constructor(...a) { super(...a); window.testPeers.push(this); } };
      });
      const page = await st.open('');
      await page.evaluate(() => { HOCHU_CONFIG.callIceServers = []; }); // без внешних серверов: соединение внутри компьютера
      await page.waitForFunction(() => !!user && !!profile && window.gimmiLiveV151?.state === 'live', null, { timeout: 30000 });
      return { st, live, page };
    };
    const A = await start(buyer), B = await start(seller);

    console.log('1. Простой');
    check('обе вкладки подключены к событиям и подписаны на свои уведомления', B.live.joins.at(-1).wanted.some(w => w.table === 'notifications' && w.filter === 'recipient_id=eq.' + seller.id), B.live.joins.at(-1).wanted.length);
    await new Promise(r => setTimeout(r, 20000));
    check('за 20 секунд простоя запросов о звонках нет (раньше — каждые 8 секунд)', rpcs(A.st) === 0 && rpcs(B.st) === 0, [rpcs(A.st), rpcs(B.st)]);
    check('код разговора до первого звонка не загружен', await B.page.evaluate(() => !window.gimmiCalls && !document.querySelector('script[src*="calls-v164"]')));

    console.log('2. Звонок из переписки, разговор');
    await A.page.evaluate(id => openChat(id), offer);
    await A.page.click('.overlay.show [data-contact-v122]');
    await A.page.click('[data-contact-act-v122="call"]');
    await A.page.waitForSelector('[data-action="call-informed"]');
    check('перед первым звонком — что узнаёт собеседник и куда обращается браузер', await A.page.evaluate(() => /IP-адрес/.test(document.getElementById('modal').innerText) && /Google LLC и Cloudflare/.test(document.getElementById('modal').innerText)));
    await A.page.click('[data-action="call-informed"]');
    check('у звонящего — «Вызываем…»', await until(A.page, () => /Вызываем/.test(document.querySelector('#callPanelV38')?.innerText || '')), await panel(A.page));
    check('собеседнику создано уведомление «Входящий звонок»', await wait(() => noticeOf(seller) === 'Входящий звонок'), noticeOf(seller));
    B.live.notice(seller);
    check('событие показало входящий вызов с именем звонящего', await until(B.page, name => { const t = document.querySelector('#callPanelV38')?.innerText || ''; return /Входящий звонок/.test(t) && t.includes(name); }, 'Тест ' + buyer.name), await panel(B.page));
    const box = await B.page.evaluate(() => { const r = document.querySelector('#callPanelV38').getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, low: [...document.querySelectorAll('#callPanelV38 .btn')].every(b => b.getBoundingClientRect().height >= 44) }; });
    check('панель помещается на экран телефона, кнопки не меньше 44 px', box.in && box.low, box);
    if (process.env.SHOTS) await B.page.screenshot({ path: process.env.SHOTS + '/call-in.png' });
    await B.page.click(PANEL + ' [data-action="call-accept"]');
    const joined = await Promise.all([A, B].map(x => until(x.page, () => /Разговор · 0:0\d/.test(document.querySelector('#callPanelV38')?.innerText || ''), null, 30000)));
    check('соединение установлено у обоих, идёт счёт времени', joined.every(Boolean), [await panel(A.page), await panel(B.page)]);
    check('звук приходит в обе стороны', await hears(A.page) && await hears(B.page));
    check('уведомление о принятом вызове убрано', !noticeOf(seller) && await B.page.evaluate(() => !notifications.some(x => x.title === 'Входящий звонок')), noticeOf(seller));
    if (process.env.SHOTS) await A.page.screenshot({ path: process.env.SHOTS + '/call-talk.png' });
    await A.page.click(PANEL + ' [data-action="call-mute"]');
    check('микрофон выключается', await A.page.evaluate(() => document.querySelector('[data-action="call-mute"]').getAttribute('aria-pressed') === 'true' && window.testPeers.at(-1).getSenders().every(s => !s.track.enabled)));
    const from = rpcs(A.st); await new Promise(r => setTimeout(r, 11000));
    check('во время разговора — не чаще раза в 5 секунд', rpcs(A.st) - from <= 3 && rpcs(A.st) > from, rpcs(A.st) - from);
    await A.page.click(PANEL + ' [data-action="call-end"]');
    const ended = Date.now();
    check('у собеседника панель закрылась', await until(B.page, () => !document.querySelector('#callPanelV38')), await panel(B.page));
    console.log(`      завершение дошло за ${Date.now() - ended} мс`);
    check('микрофон освобождён, звонок закрыт на сервере', stateOf() === 'ended' && await B.page.evaluate(() => window.testPeers.at(-1).connectionState === 'closed' && !window.gimmiCalls.active && !document.querySelector('audio[playsinline]')), stateOf());
    const idle = [rpcs(A.st), rpcs(B.st)]; await new Promise(r => setTimeout(r, 7000));
    check('после разговора запросы прекратились', rpcs(A.st) === idle[0] && rpcs(B.st) === idle[1], [idle, rpcs(A.st), rpcs(B.st)]);

    console.log('3. Отказ, отмена, пропущенный');
    await B.page.evaluate(id => { localStorage.setItem('gimmi-call-note-v157', '1'); return gimmiCallsEntry.start('offer', id); }, offer);
    await wait(() => noticeOf(buyer) === 'Входящий звонок'); A.live.notice(buyer);
    await A.page.waitForSelector(PANEL + ' [data-action="call-decline"]', { timeout: 15000 });
    await A.page.click(PANEL + ' [data-action="call-decline"]');
    check('отказ: у звонящего панель закрыта и сказано почему', await until(B.page, () => !document.querySelector('#callPanelV38') && /Вызов отклонён/.test(document.getElementById('toast')?.innerText || '')), await panel(B.page));
    check('отклонённый вызов пропущенным не считается', stateOf() === 'declined' && !noticeOf(buyer), [stateOf(), noticeOf(buyer)]);
    calm();
    await A.page.evaluate(id => gimmiCallsEntry.start('offer', id), offer);
    await wait(() => noticeOf(seller) === 'Входящий звонок'); B.live.notice(seller);
    await B.page.waitForSelector(PANEL + ' [data-action="call-accept"]', { timeout: 15000 });
    await A.page.click(PANEL + ' [data-action="call-end"]');
    check('отмена: вызов у собеседника исчез', await until(B.page, () => !document.querySelector('#callPanelV38')), await panel(B.page));
    check('в уведомлениях — «Пропущенный звонок»', await wait(() => noticeOf(seller) === 'Пропущенный звонок'), noticeOf(seller));
    B.live.notice(seller, 'UPDATE');
    await until(B.page, () => notifications.some(x => x.title === 'Пропущенный звонок'));
    await B.page.evaluate(() => openNotificationsV36());
    await B.page.waitForSelector('#modal [data-action="call-notice"]', { state: 'attached', timeout: 10000 });
    await B.page.evaluate(() => document.querySelector('#modal [data-action="call-notice"]').click());
    check('из уведомления открывается переписка, уведомление прочитано', await until(B.page, id => document.getElementById('chatMessages')?.dataset.offerId === id, offer) && await wait(() => S.admin(`select count(*) from public.notifications where recipient_id = '${seller.id}' and title = 'Пропущенный звонок' and read_at is null`) === '0'));
    check('в переписке — «Пропущенный аудиозвонок» с кнопкой «Перезвонить»', await until(B.page, () => !!document.querySelector('.missed-call-v41 [data-action="call-start"]')));

    console.log('3а. Незнакомый: «только от тех, кому отвечал», «Больше не звонить» (новый аудит, п. 571)');
    calm();
    const third = S.addUser('cbt' + n);
    const offer2 = S.runAs(third, `insert into public.offers (request_id, seller_id, price, description) values ('${wish}', '${third.id}', 8500, 'Серый') returning id`).trim();
    // Действующее предложение звонить разрешает (calls_v164_test.sql); здесь — срок предложения вышел.
    S.admin(`set session_replication_role = replica; update public.offers set valid_until = now() - interval '1 day' where id = '${offer2}'`);
    const C = await start(third);
    await C.page.evaluate(id => { localStorage.setItem('gimmi-call-note-v157', '1'); return gimmiCallsEntry.start('offer', id); }, offer2);
    check('продавец с истёкшим предложением, которому покупатель не отвечал: отказ словами, вызова нет', await until(C.page, () => !document.querySelector('#callPanelV38') && /только от тех, кому отвечал/.test(document.getElementById('toast')?.innerText || '')) && S.admin(`select count(*) from hochu_calls_private.calls where caller_id = '${third.id}'`) === '0', await C.page.evaluate(() => document.getElementById('toast')?.innerText));
    await A.page.evaluate(() => { closeModal(); openProfileSettingsV36(); });
    const known = '#modal .g-set [data-set="calls-known"] .g-set-switch';
    await A.page.waitForSelector(known + ':not([hidden])', { timeout: 15000 });
    check('в настройках — «Звонки только от тех, кому я отвечал», у нового человека включено', await A.page.evaluate(sel => document.querySelector(sel).checked && /только от тех, кому я отвечал, и по предложениям/.test(document.querySelector(sel).closest('[data-set]').innerText), known));
    if (process.env.SHOTS) await A.page.screenshot({ path: process.env.SHOTS + '/call-settings.png' });
    await A.page.click(known);
    check('переключил — на сервере «от всех»', await wait(() => S.admin(`select known_only::text || incoming::text from hochu_calls_private.preferences where user_id = '${buyer.id}'`) === 'falsetrue'));
    await A.page.evaluate(() => closeModal());
    calm();
    await C.page.evaluate(id => gimmiCallsEntry.start('offer', id), offer2);
    await wait(() => noticeOf(buyer) === 'Входящий звонок'); A.live.notice(buyer);
    check('на входящем от незнакомого — кнопка «Больше не звонить»', await until(A.page, () => document.querySelector('#callPanelV38 [data-action="call-never"]')?.innerText.trim() === 'Больше не звонить'), await panel(A.page));
    const fit = await A.page.evaluate(() => { const r = document.querySelector('#callPanelV38').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...document.querySelectorAll('#callPanelV38 .btn')].every(b => b.getBoundingClientRect().height >= 44); });
    check('панель с тремя кнопками помещается на экран', fit);
    if (process.env.SHOTS) await A.page.screenshot({ path: process.env.SHOTS + '/call-never.png' });
    await A.page.click(PANEL + ' [data-action="call-never"]');
    check('нажал: панель закрыта, сказано, что будет дальше', await until(A.page, () => !document.querySelector('#callPanelV38') && /больше не сможет тебе звонить/.test(document.getElementById('toast')?.innerText || '')));
    check('вызов отклонён, запрет записан', await wait(() => stateOf() === 'declined' && S.admin(`select count(*) from hochu_calls_private.gimmi_no_calls where user_id = '${buyer.id}' and peer_id = '${third.id}'`) === '1'), stateOf());
    await until(C.page, () => !document.querySelector('#callPanelV38'));
    await C.page.evaluate(id => openChat(id), offer2);
    await C.page.click('.overlay.show [data-contact-v122]');
    check('у звонившего в меню «Связаться» звонок неактивен и названа причина', await until(C.page, () => /попросил больше ему не звонить/.test(document.querySelector('[data-contact-off-v122="call"]')?.innerText || '')), await C.page.evaluate(() => document.querySelector('.contact-menu-v122, [role=menu]')?.innerText));
    if (process.env.SHOTS) await C.page.screenshot({ path: process.env.SHOTS + '/call-off.png' });
    check('ошибок у третьего нет', !C.st.pageErrors.length, C.st.pageErrors);
    await C.st.ctx.close();

    console.log('4. Нет Realtime, нет микрофона, закрытие страницы');
    calm();
    // Realtime не отвечает и каждые 5 секунд подключается заново: отсчёт до проверки не должен начинаться сначала (164.3.80)
    B.live.down = true;
    await B.page.evaluate(() => { closeModal(); let n = 0; (function again() { document.dispatchEvent(new CustomEvent('gimmi:account', { detail: { signedIn: true } })); if (++n < 9) setTimeout(again, 5000); })(); });
    check('Realtime не подключён', await until(B.page, () => gimmiLiveV151.state !== 'live'));
    await A.page.evaluate(id => gimmiCallsEntry.start('offer', id), offer);
    check('без событий вызов находит редкая проверка (до 15 секунд)', await until(B.page, () => /Входящий звонок/.test(document.querySelector('#callPanelV38')?.innerText || ''), null, 25000), await panel(B.page));
    await B.page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('нет', 'NotAllowedError')); });
    await B.page.click(PANEL + ' [data-action="call-accept"]');
    check('микрофон запрещён: понятная причина, звонок закрыт у обоих', await until(B.page, () => /Разреши доступ к микрофону/.test(document.getElementById('toast')?.innerText || '')) && await until(A.page, () => !document.querySelector('#callPanelV38')), await panel(A.page));
    calm();
    await A.page.evaluate(id => gimmiCallsEntry.start('offer', id), offer);
    await wait(() => stateOf() === 'ringing');
    /* Последний запрос переживает страницу (keepalive), но перехват стенда его уже не видит: выполняем то, что она отправила. */
    await A.page.exposeFunction('testLast', (url, options) => { last = { url, ...options }; });
    await A.page.evaluate(() => {
      const fetch0 = window.fetch;
      window.fetch = (url, options) => { if (options?.keepalive) window.testLast(String(url), { ...options }); return fetch0(url, options); };
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
    });
    await wait(() => last);
    const sent = JSON.parse(last?.body || '{}');
    check('закрытие страницы: завершение уходит запросом, который не обрывается вместе с ней', /\/rpc\/hochu_calls_v38$/.test(last?.url || '') && last.method === 'POST' && /^Bearer .+/.test(last.headers.Authorization) && sent.p_action === 'end', last);
    S.rpc(buyer, 'hochu_calls_v38', sent);
    check('звонящий закрыл страницу — вызов не висит', stateOf() === 'ended' && !(await panel(A.page)), stateOf());
    check('ошибок страницы нет', !A.st.pageErrors.length && !B.st.pageErrors.length, [A.st.pageErrors, B.st.pageErrors]);
    await A.st.ctx.close(); await B.st.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
