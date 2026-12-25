// ГИММИ, новый аудит, пп. 567, 587: ПРЕЖНЯЯ сборка сайта на базе с включённой проверкой входа перед каждым запросом.
// Зачем: миграцию 20270121050300 могут применить раньше, чем опубликуют новый сайт, — прежний сайт обязан работать:
// окно «Подтверди вход» появляется и принимает код, человек без защиты ничего не замечает.
// Ручной запуск (нужна сборка другой версии сайта, поэтому не в CI):
//   STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/access_old_client_v164_browser.cjs [папка с собранной прежней версией]
// Без папки тест сам собирает версию OLD_REF (по умолчанию origin/main) во временной папке.
const S = require('./stand.cjs'), pw = require('playwright'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const { execSync } = require('child_process');
const oldSite = () => {
  if (process.argv[2]) return path.resolve(process.argv[2]);
  const ref = process.env.OLD_REF || 'origin/main', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gimmi-old-'));
  if (!/^[\w./-]+$/.test(ref)) throw new Error('OLD_REF: недопустимое имя версии');
  execSync(`git archive ${ref} | tar -x -C ${JSON.stringify(dir)}`, { cwd: S.ROOT, stdio: 'inherit', shell: '/bin/bash' });
  fs.symlinkSync(fs.realpathSync(path.join(S.ROOT, 'node_modules')), path.join(dir, 'node_modules'));
  execSync('node build.mjs', { cwd: dir, stdio: 'ignore' });
  return dir;
};
(async () => {
  const OLD = oldSite(), port = Number(process.env.STAND_PORT || 9530), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port, '/', { root: OLD }), browser = await pw.chromium.launch();
  const n = Date.now() % 100000, PASS = 'correct-horse-77';
  let failed = 0, passed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (ok) passed++; else failed++; };
  const person = name => S.addUser(name + n, { email: name + n + '@test.local', password: PASS });
  const start = async (options = {}) => {
    const st = await S.openBrowser(browser, { origin, realAuth: true, ...options }), p = await st.open('');
    await p.waitForFunction(() => typeof db !== 'undefined' && !!db);
    return { st, p };
  };
  const signIn = async (p, who) => {
    await p.evaluate(() => { closeModal(); openAuth(); });
    await p.fill('#modal [name=email]', who.email); await p.fill('#modal [name=password]', PASS); await p.click('#modal button[value=login]');
  };
  const loaded = p => p.waitForFunction(() => !!user && profile?.id === user.id, null, { timeout: 25000 }).then(() => true, () => false);

  { const { st, p } = await start();
    check('это прежний сайт: окон из security-v164.js в нём нет', await p.evaluate(() => typeof securityV164 === 'undefined'));
    await st.ctx.close(); }
  check('проверка входа перед запросом на стенде включена', S.preRequest() === 'gimmi_access.pre_request', S.preRequest());

  // 1. Человек без входа с кодом: всё как раньше.
  { const who = person('oa'), { st, p } = await start();
    await signIn(p, who);
    check('без защиты: вход и данные как раньше', await loaded(p) && await p.evaluate(async () => !(await db.rpc('hochu_is_admin')).error && !(await db.from('notifications').select('id')).error));
    check('без защиты: ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close(); }

  // 2. Защита включена, код ещё не введён: прежнее окно «Подтверди вход» появляется и работает.
  { const who = person('ob'), secret = Array.from(crypto.randomBytes(32), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b % 32]).join('');
    S.admin(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
      values (gen_random_uuid(), ${S.q(who.id)}, 'x', 'totp', 'verified', now(), now(), ${S.q(secret)})`);
    const { st, p } = await start();
    await signIn(p, who);
    const from = Date.now(), shown = await p.waitForSelector('#mfaGateV144', { timeout: 60000 }).then(() => true, () => false);
    console.log('     окно кода появилось через ' + Math.round((Date.now() - from) / 100) / 10 + ' с');
    check('с защитой: окно «Подтверди вход» появляется', shown && /Подтверди вход/.test(await p.evaluate(() => document.getElementById('mfaGateV144')?.innerText || '')));
    await p.fill('#mfaGateV144 [name=code]', '000000'); await p.click('#mfaGateV144 [type=submit]');
    await p.waitForFunction(() => (document.querySelector('#mfaGateV144 [role=alert]')?.textContent || '').length > 0, null, { timeout: 8000 }).catch(() => null);
    check('с защитой: неверный код не пускает', /Код не подошёл/.test(await p.textContent('#mfaGateV144 [role=alert]')));
    await p.fill('#mfaGateV144 [name=code]', S.totp(secret)); await p.click('#mfaGateV144 [type=submit]');
    await p.waitForSelector('#mfaGateV144', { state: 'detached', timeout: 20000 }).catch(() => null);
    check('с защитой: верный код — окно закрыто, данные загружены, сервер отвечает',
      await p.locator('#mfaGateV144').count() === 0 && await loaded(p) && await p.evaluate(async () => !(await db.rpc('hochu_is_admin')).error));
    await p.reload({ waitUntil: 'load' });
    check('с защитой: после перезагрузки код повторно не нужен', await loaded(p) && await p.locator('#mfaGateV144').count() === 0);
    await p.evaluate(() => openSecurityV144()); await p.waitForSelector('#mfaPanelV144[aria-busy=false]', { timeout: 15000 }).catch(() => null);
    check('с защитой: прежний раздел «Безопасность» открывается', /Включена/.test(await p.evaluate(() => document.getElementById('mfaPanelV144')?.innerText || '')));
    check('с защитой: ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close(); }

  // 3. Сеанс закрыли с другого устройства. Прежний сайт не умеет открыть вход сам: показывает общий сбой, пока человек
  //    не нажмёт «Выйти» (или пока не истечёт ключ входа). Поэтому включать проверку лучше после публикации нового сайта.
  { const who = person('oc'), { st, p } = await start({ startAs: who });
    await loaded(p);
    S.admin(`delete from auth.sessions where user_id = ${S.q(who.id)}`);
    const answer = await p.evaluate(async () => { const x = await db.from('notifications').select('id'); return [x.error?.code, x.error?.message]; });
    check('закрытый сеанс: сервер отказывает сразу и понятным текстом', answer[0] === '42501' && /Сеанс завершён\. Войди заново/.test(answer[1]), answer);
    await p.evaluate(() => refreshAll().catch(() => null)); await S.settle(p, 6000, 500);
    console.log('     прежний сайт после закрытия сеанса: ' + JSON.stringify(await p.evaluate(() => ({ user: !!user, feed: (document.getElementById('homeRequests')?.innerText || '').slice(0, 90) }))));
    await p.evaluate(() => signOut()); await S.settle(p, 4000, 500);
    const out = await p.evaluate(() => !user);
    await signIn(p, who);
    check('закрытый сеанс: «Выйти» работает, после этого можно войти заново', out && await loaded(p));
    check('закрытый сеанс: ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close(); }

  // 4. Ссылка из письма на прежнем сайте (вход по ключу в адресе выполняет сама библиотека Supabase).
  { const who = person('od'), st = await S.openBrowser(browser, { origin, realAuth: true }), p = await st.ctx.newPage();
    await p.goto(origin + S.linkFor(who, 'magiclink'), { waitUntil: 'load' });
    check('ссылка из письма: вход работает',
      await p.waitForFunction(id => typeof user !== 'undefined' && user?.id === id, who.id, { timeout: 20000 }).then(() => true, () => false) && await loaded(p));
    await st.ctx.close(); }

  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
