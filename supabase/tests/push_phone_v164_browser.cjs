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
const eventually = async (fn, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if (fn()) return true; await new Promise(r => setTimeout(r, 200)); } return fn(); };
const calls = (st, name) => st.log.filter(x => x === 'RPC ' + name).length;

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, anna = S.addUser('pa' + n), boris = S.addUser('pb' + n), vera = S.addUser('pv' + n);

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
  } finally { await browser.close(); server.close(); }
  console.log(`push_phone_v164_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
