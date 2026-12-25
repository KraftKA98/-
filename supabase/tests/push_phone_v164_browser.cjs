// Новый аудит, группа «Уведомления на телефон» (пп. 522, 530, 610, 485, 439) на закрытом стенде, Chromium.
// Службы доставки и настоящего устройства здесь нет: подписку браузера изображает подмена PushManager (адрес и ключи
// лежат в localStorage страницы), сервер — настоящие функции базы стенда. Сама доставка на телефон не проверяется.
// Запуск: STAND_DB=<база> PORT=9500 node supabase/tests/push_phone_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 9500), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const q = t => "'" + String(t).replace(/'/g, "''") + "'";
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
const one = sql => S.admin(sql).trim();

/* Подмена уведомлений браузера: подписка переживает перезагрузку и смену аккаунта, как на настоящем устройстве. */
function fakePush() {
  const KEY = 'fake-push', ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ABC[b % 64]).join('');
  const wrap = j => j && ({
    endpoint: j.endpoint, toJSON: () => ({ endpoint: j.endpoint, keys: { p256dh: j.p256dh, auth: j.auth } }),
    unsubscribe: async () => { if (localStorage.getItem('fake-broken')) throw new Error('нет связи'); localStorage.removeItem(KEY); return true; }
  });
  const pushManager = {
    getSubscription: async () => wrap(read()),
    subscribe: async () => { const j = { endpoint: 'https://fcm.googleapis.com/fcm/send/fake-' + rnd(24), p256dh: 'B' + rnd(86), auth: rnd(22) }; localStorage.setItem(KEY, JSON.stringify(j)); return wrap(j); }
  };
  const reg = { pushManager, scope: location.origin + '/', showNotification: async () => {}, addEventListener() {}, update: async () => {}, active: { postMessage() {} } };
  const sw = { ready: Promise.resolve(reg), register: async () => reg, getRegistration: async () => reg, getRegistrations: async () => [reg], addEventListener() {}, removeEventListener() {}, controller: null };
  Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => sw, configurable: true });
  if (!window.PushManager) window.PushManager = function PushManager() {};
  const N = { get permission() { return localStorage.getItem('fake-perm') || 'default'; }, requestPermission: async () => { localStorage.setItem('fake-perm', 'granted'); return 'granted'; } };
  Object.defineProperty(window, 'Notification', { value: N, configurable: true, writable: true });
}
const device = page => page.evaluate(() => JSON.parse(localStorage.getItem('fake-push') || 'null'));
const owner = endpoint => one(`select coalesce((select user_id::text from gimi_private.push_subscriptions_v67 where endpoint = ${q(endpoint)}), '')`);
const openSettings = async page => {
  await page.evaluate(() => { closeModal(); return openNotifications(); });
  await until(page, () => !!document.querySelector('.notice-settings-v158 > summary'));
  await page.click('.notice-settings-v158 > summary');
  await until(page, () => !!document.querySelector('#pushRowV67 strong'));
};
const login = (page, who) => page.evaluate(async email => {
  const { error } = await db.auth.signInWithPassword({ email, password: 'stand-password' });
  if (error) throw error;
  await refreshAll();
}, who.email);
const rowText = page => page.evaluate(() => document.querySelector('#pushRowV67')?.innerText || '');
const eventually = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if (await fn()) return true; await new Promise(r => setTimeout(r, 200)); } return !!(await fn()); };
const calls = (st, name) => st.log.filter(x => x === 'RPC ' + name).length;

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, anna = S.addUser('pa' + n), boris = S.addUser('pb' + n), vera = S.addUser('pv' + n);
    // ключи отправки стенда (ненастоящие): без них база закрывает отправку сразу, не обращаясь к функции
    S.admin(`insert into gimi_private.push_config_v67 (key, value) values ('hook_secret', 'stand-secret-0123456789abcdef'), ('vapid_private', 'stand-private'), ('vapid_public', 'stand-public') on conflict (key) do update set value = excluded.value`);

    // ── п. 522: два человека на одном устройстве ──
    const D = await S.openBrowser(browser, { origin: ORIGIN, startAs: anna });
    await D.ctx.addInitScript(fakePush);
    const p = await D.open('');
    await until(p, () => !!user && !!profile);
    await openSettings(p);
    check('522: у нового человека уведомления выключены, есть кнопка «Включить уведомления»', /Уведомления на этом устройстве/.test(await rowText(p)) && !!(await p.$('#pushRowV67 [data-kind="enable"]')), await rowText(p));
    await p.click('#pushRowV67 [data-kind="enable"]');
    check('522: А включает — «Уведомления включены»', await until(p, () => /Уведомления включены/.test(document.querySelector('#pushRowV67 strong')?.textContent || '')), await rowText(p));
    const dev1 = await device(p);
    check('522: устройство записано за А', !!dev1 && owner(dev1.endpoint) === anna.id, dev1);
    await shot(p, 'push-settings-on');

    // выход: привязка снимается на сервере, подписка браузера остаётся (тому же человеку вернём после входа)
    const t0 = Date.now();
    await p.evaluate(() => signOut());
    await until(p, () => user === null);
    check('522: выход снял привязку устройства на сервере', owner(dev1.endpoint) === '', owner(dev1.endpoint));
    check('522: выход не затянулся', Date.now() - t0 < 4000, Date.now() - t0);
    const before = one(`select count(*) from gimi_private.push_subscriptions_v67 where user_id = ${q(anna.id)}`);
    S.admin(`insert into public.notifications (recipient_id, title, body) values (${q(anna.id)}, 'Новое предложение', 'после выхода')`);
    check('522: событие для вышедшего А — в колокольчике, устройств для отправки у него нет',
      before === '0' && one(`select count(*) from public.notifications where recipient_id = ${q(anna.id)} and body = 'после выхода'`) === '1', before);

    // входит Б: чужие уведомления сами не включаются; «Включить» — без отказа
    const log0 = D.log.length;
    await login(p, boris);
    await until(p, () => !!user && !!profile);
    await until(p, () => localStorage.getItem('gimmi-push-device') === '-'); // проверка при входе закончилась
    check('522: Б вошёл — устройство само к нему не привязалось', owner(dev1.endpoint) === '' && one(`select count(*) from gimi_private.push_subscriptions_v67 where user_id = ${q(boris.id)}`) === '0');
    await openSettings(p);
    check('522: Б видит «Включить уведомления», а не «привязано к другому аккаунту»', !!(await p.$('#pushRowV67 [data-kind="enable"]')) && !/другому аккаунту/.test(await rowText(p)), await rowText(p));
    await p.click('#pushRowV67 [data-kind="enable"]');
    check('522: Б включает — «Уведомления включены»', await until(p, () => /Уведомления включены/.test(document.querySelector('#pushRowV67 strong')?.textContent || '')), await rowText(p));
    const dev2 = await device(p);
    check('522: устройство теперь за Б', !!dev2 && owner(dev2.endpoint) === boris.id, [dev2, D.log.slice(log0).filter(x => /push/.test(x))]);

    // выход без сети: сервер недоступен — рвём подписку в браузере, выход всё равно быстрый
    await D.ctx.route('**/rest/v1/rpc/gimmi_push_device', route => new Promise(() => { void route; }));
    const t1 = Date.now();
    await p.evaluate(() => signOut());
    await until(p, () => user === null);
    check('522: выход без ответа сервера занял не больше 2–3 секунд', Date.now() - t1 < 4500, Date.now() - t1);
    check('522: сервер не ответил — подписка браузера разорвана', await until(p, () => !localStorage.getItem('fake-push'), null, 4000));
    await D.ctx.unroute('**/rest/v1/rpc/gimmi_push_device');

    // худший случай: не удалось ни то ни другое — запись Б осталась. Входит В: прежняя привязка убирается при входе.
    S.admin(`delete from gimi_private.push_subscriptions_v67 where user_id = ${q(boris.id)}`);
    await login(p, boris);
    await until(p, () => !!user && !!profile);
    await until(p, () => !!localStorage.getItem('fake-push'), null, 6000);
    const dev3 = await device(p);
    check('522: тому же человеку после входа уведомления возвращаются сами', !!dev3 && await eventually(() => owner(dev3.endpoint) === boris.id), dev3);
    await p.evaluate(() => localStorage.setItem('fake-broken', '1'));
    await D.ctx.route('**/rest/v1/rpc/gimmi_push_device', route => route.abort());
    await p.evaluate(() => signOut());
    await until(p, () => user === null);
    await D.ctx.unroute('**/rest/v1/rpc/gimmi_push_device');
    await p.evaluate(() => localStorage.removeItem('fake-broken'));
    check('522: выход без сети — запись на сервере осталась (условие проверки)', owner(dev3.endpoint) === boris.id);
    await login(p, vera);
    await until(p, () => !!user && !!profile);
    check('522: вошёл другой человек — привязка прежнего убрана', await eventually(() => owner(dev3.endpoint) === ''), owner(dev3.endpoint));
    check('522: и новому сама не включилась', one(`select count(*) from gimi_private.push_subscriptions_v67 where user_id = ${q(vera.id)}`) === '0');
    check('522: ошибок страницы нет', D.pageErrors.length === 0, D.pageErrors.slice(0, 3));
    await D.ctx.close();

    // отказ сервера не повторяется: за минуту простоя — один запрос (раньше — каждые 5 секунд)
    const R = await S.openBrowser(browser, { origin: ORIGIN, startAs: anna });
    await R.ctx.addInitScript(fakePush);
    await R.ctx.addInitScript(tail => {
      localStorage.setItem('fake-perm', 'granted');
      localStorage.setItem('gimmi-push-device', tail);
      localStorage.setItem('fake-push', JSON.stringify({ endpoint: 'https://evil.example.com/push/abcdef1234567890', p256dh: 'Bkey', auth: 'secret' }));
    }, anna.id.slice(-8));
    await R.ctx.clock.install();
    const r = await R.open('');
    await until(r, () => !!user);
    await r.clock.runFor(61000);
    check('522: сервер отказал — за минуту один запрос привязки, повторов нет', calls(R, 'gimi_push_v67') === 1, R.log.filter(x => /push/.test(x)));
    await R.ctx.close();

    // ── п. 530: «Проверить» отвечает по факту ──
    // Функции отправки и службы доставки на стенде нет: её отчёт базе (gimmi_push.report) подаём сами.
    const T = await S.openBrowser(browser, { origin: ORIGIN, startAs: vera });
    await T.ctx.addInitScript(fakePush);
    const t = await T.open('');
    await until(t, () => !!user && !!profile);
    await openSettings(t);
    await t.click('#pushRowV67 [data-kind="enable"]');
    await until(t, () => !!document.querySelector('#pushRowV67 [data-kind="test"]'));
    const dev = await device(t), subId = one(`select id from gimi_private.push_subscriptions_v67 where endpoint = ${q(dev.endpoint)}`);
    const toastIs = re => until(t, src => new RegExp(src).test(document.getElementById('toast')?.textContent || ''), re.source, 12000);
    const lastSend = () => one(`select id || '|' || cardinality(pending) from gimmi_push.sends where user_id = ${q(vera.id)} and tag = 'test' order by created_at desc limit 1`).split('|');
    const answer = async body => { // отчёт «функции» о проверочном уведомлении
      await eventually(() => lastSend()[0] && one(`select state from gimmi_push.sends where id = ${q(lastSend()[0])}`) === 'wait');
      const [id] = lastSend();
      S.admin(`select gimmi_push.report(${q(JSON.stringify({ key: id, try: 1, ok: [], gone: [], retry: [], ...body }))}::jsonb)`);
    };
    await t.click('#pushRowV67 [data-kind="test"]');
    await answer({ ok: [subId] });
    check('530: служба приняла — «Отправили. Пришло? Если нет — включи заново»', await toastIs(/^Отправили\. Пришло\? Если нет — включи заново$/), await t.evaluate(() => document.getElementById('toast')?.textContent));
    check('530: проверочное уведомление ушло только на это устройство', lastSend()[1] === '0' && one(`select state || ':' || delivered from gimmi_push.sends where id = ${q(lastSend()[0])}`) === 'sent:1', lastSend());
    await shot(t, 'push-test-sent');

    // служба ответила «адрес устарел»: честный ответ, подписка убрана, снова кнопка «Включить уведомления»
    S.admin(`update gimi_private.push_subscriptions_v67 set last_test_at = null where user_id = ${q(vera.id)}`);
    await until(t, () => !document.querySelector('#pushRowV67 [data-kind="test"]')?.disabled);
    await t.click('#pushRowV67 [data-kind="test"]');
    await answer({ gone: [subId] });
    check('530: адрес устарел — «Уведомления устарели, включи заново»', await toastIs(/^Уведомления устарели, включи заново$/), await t.evaluate(() => document.getElementById('toast')?.textContent));
    check('530: после этого — кнопка «Включить уведомления», подписка браузера убрана', await until(t, () => !!document.querySelector('#pushRowV67 [data-kind="enable"]') && !localStorage.getItem('fake-push')), await rowText(t));
    check('530: устаревший адрес удалён на сервере', owner(dev.endpoint) === '');

    // сервер уже не знает это устройство (адрес убрали раньше): тот же честный ответ сразу, без отправки
    await t.click('#pushRowV67 [data-kind="enable"]');
    await until(t, () => !!document.querySelector('#pushRowV67 [data-kind="test"]'));
    const dev5 = await device(t), sends0 = one(`select count(*) from gimmi_push.sends where user_id = ${q(vera.id)}`);
    S.admin(`delete from gimi_private.push_subscriptions_v67 where endpoint = ${q(dev5.endpoint)}`);
    await t.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await t.click('#pushRowV67 [data-kind="test"]');
    check('530: сервер не знает устройство — «Уведомления устарели, включи заново», отправки нет',
      await toastIs(/^Уведомления устарели, включи заново$/) && one(`select count(*) from gimmi_push.sends where user_id = ${q(vera.id)}`) === sends0);

    // служба не приняла за три попытки — так и говорим
    await until(t, () => !!document.querySelector('#pushRowV67 [data-kind="enable"]'));
    await t.click('#pushRowV67 [data-kind="enable"]');
    await until(t, () => !!document.querySelector('#pushRowV67 [data-kind="test"]'));
    await t.click('#pushRowV67 [data-kind="test"]');
    await eventually(() => !!lastSend()[0] && one(`select state from gimmi_push.sends where id = ${q(lastSend()[0])}`) === 'wait');
    S.admin(`update gimmi_push.sends set state = 'lost', done_at = now() where id = ${q(lastSend()[0])}`);
    check('530: потеряно — «Служба доставки сейчас не отвечает»', await toastIs(/^Служба доставки сейчас не отвечает\. Попробуй позже$/), await t.evaluate(() => document.getElementById('toast')?.textContent));
    check('530: адрес и ключ подписки сохранены для служебного сценария', await t.evaluate(async () => { const hit = await (await caches.open('gimmi-push')).match('./push-state'); const j = hit && await hit.json(); const sub = JSON.parse(localStorage.getItem('fake-push')); return !!j && j.endpoint === sub.endpoint && j.auth === sub.auth && /^https:\/\//.test(j.api) && !!j.key; }));
    await t.evaluate(() => signOut());
    await until(t, () => user === null);
    check('530: после выхода сохранённый адрес стёрт', await until(t, async () => !(await (await caches.open('gimmi-push')).match('./push-state'))));
    check('530: ошибок страницы нет', T.pageErrors.length === 0, T.pageErrors.slice(0, 3));
    await T.ctx.close();

    // CONTROL → «Здоровье»: счёт за сутки
    const boss = S.addUser('po' + n);
    S.admin(`insert into public.hochu_owners (user_id) values (${q(boss.id)}) on conflict do nothing`);
    const H = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, desktop: true });
    const h = await H.open('');
    await until(h, () => !!user && !!profile);
    const want = one(`select count(*) filter (where state = 'sent') || ':' || count(*) filter (where state = 'lost') from gimmi_push.sends where created_at > now() - interval '24 hours'`).split(':');
    const text = await h.evaluate(async () => {
      await gimmiCore.lazy('control-v156.js', () => window.gimmiControlV156);
      const host = document.createElement('main'); host.id = 'pushHealth'; document.body.prepend(host);
      window.gimmiControlV156.open(host, 'health');
      for (let i = 0; i < 100 && !document.querySelector('[data-push-health]'); i++) await new Promise(r => setTimeout(r, 100));
      return document.querySelector('[data-push-health]')?.innerText || '';
    }).catch(e => String(e));
    check('530: CONTROL → «Здоровье» показывает отправленные и потерянные за сутки', new RegExp(`Отправлено:\\s*${want[0]}\\b[\\s\\S]*потеряно:\\s*${want[1]}\\b`).test(text) && Number(want[0]) >= 1 && Number(want[1]) >= 1, [text, want]);
    await shot(h, 'push-health');
    await H.ctx.close();

    // ── п. 610: новый текст и кнопка «Включить уведомления» рядом с ним ──
    const OLD = /не подключён|отдельное подключение|GitHub Actions|без SMS и push|не гарантировано/;
    const seller = S.addUser('ps' + n);
    const hintOf = (page, root) => page.evaluate(sel => { const el = document.querySelector(sel + ' gimmi-push-hint'); return el ? el.innerText.trim() : null; }, root);
    for (const width of [390, 1280]) for (const scheme of ['light', 'dark']) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: width > 600, context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } });
      await st.ctx.addInitScript(fakePush);
      const page = await st.open('');
      await until(page, () => !!user && !!profile);
      await page.evaluate(() => navigate('matches'));
      const lead = await page.evaluate(() => document.querySelector('#matches .row.between + p, #matches > p')?.innerText || document.querySelector('#matches')?.innerText.slice(0, 600) || '');
      check(`610 · ${width} · ${scheme}: кабинет продавца — «сообщим в колокольчике и на телефоне», старых слов нет`, /О новых желаниях сообщим в колокольчике и на телефоне/.test(lead) && !OLD.test(lead), lead.slice(0, 300));
      check(`610 · ${width} · ${scheme}: уведомления выключены — рядом кнопка «Включить уведомления»`, await until(page, () => /^Включить уведомления$/.test(document.querySelector('#matches gimmi-push-hint')?.innerText.trim() || '')), await hintOf(page, '#matches'));
      const box = await page.evaluate(() => { const b = document.querySelector('#matches gimmi-push-hint button'); if (!b) return null; const r = b.getBoundingClientRect(), cs = getComputedStyle(b); return { right: Math.round(r.right), w: innerWidth, h: Math.round(r.height), font: cs.fontSize }; });
      check(`610 · ${width} · ${scheme}: кнопка помещается в экран, шрифт из шкалы`, !!box && box.right <= box.w && ['13px', '14px', '16px'].includes(box.font), box);
      await page.evaluate(() => document.querySelector('#matches gimmi-push-hint')?.scrollIntoView({ block: 'center' }));
      await shot(page, `push-hint-${width}-${scheme}`);
      if (width === 390 && scheme === 'light') {
        // окно PRO-оповещений
        await page.evaluate(() => openProSmartAlertsV192());
        await until(page, () => /Новые желания проверяем каждые 15 минут/.test(document.getElementById('modal')?.innerText || ''));
        const pro = await page.evaluate(() => document.getElementById('modal')?.innerText || '');
        check('610: PRO-оповещения — «Новые желания проверяем каждые 15 минут», старых слов нет, кнопка есть', /Новые желания проверяем каждые 15 минут/.test(pro) && !OLD.test(pro) && /Включить уведомления/.test(pro), pro.slice(0, 400));
        await shot(page, 'push-hint-pro');
        await page.evaluate(() => closeModal());
        // согласие: кнопка пропадает везде
        await page.click('#matches gimmi-push-hint button');
        check('610: после согласия — «Уведомления включены», кнопка пропала', await until(page, () => /Уведомления включены/.test(document.getElementById('toast')?.textContent || '') && document.querySelector('#matches gimmi-push-hint')?.innerText.trim() === ''), await hintOf(page, '#matches'));
        check('610: устройство записано за человеком', await eventually(() => one(`select count(*) from gimi_private.push_subscriptions_v67 where user_id = ${q(seller.id)}`) === '1'));
        await page.reload();
        await until(page, () => !!user && !!profile);
        await page.evaluate(() => navigate('matches'));
        check('610: после перезагрузки кнопки нет — уведомления включены', await until(page, () => !!document.querySelector('#matches gimmi-push-hint')) && await eventually(async () => (await hintOf(page, '#matches')) === '', 3000), await hintOf(page, '#matches'));
        S.admin(`delete from gimi_private.push_subscriptions_v67 where user_id = ${q(seller.id)}`);
      }
      check(`610 · ${width} · ${scheme}: ошибок страницы нет`, st.pageErrors.length === 0, st.pageErrors.slice(0, 3));
      await st.ctx.close();
    }
    // браузер без уведомлений сайта (например, iPhone до установки на экран «Домой»): кнопки нет, текст есть
    const U = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller });
    await U.ctx.addInitScript(() => { try { delete window.PushManager; Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); delete window.PushManager; } catch { /* ignore: стенд */ } });
    const u = await U.open('');
    await until(u, () => !!user && !!profile);
    await u.evaluate(() => navigate('matches'));
    check('610: браузер не умеет уведомления — кнопки нет', await u.evaluate(() => !('PushManager' in window)) && (await hintOf(u, '#matches')) === '', await hintOf(u, '#matches'));
    await U.ctx.close();
  } finally { await browser.close(); server.close(); }
  console.log(`push_phone_v164_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
