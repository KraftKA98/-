// Новый аудит, п. 528: сайт не ломается, если на устройстве отстают часы.
// Сбой: ключ входа живёт час, сайт меняет его по часам устройства. Часы отстают — сайт считает ключ свежим, сервер его уже
// отвергает (401 «JWT expired»), обновить вход сайт не пробовал: «ГИММИ сейчас не отвечает», в «Моих делах» — «Желания 0».
// 1) Часы на 2 часа назад, ключ истёк 30 минут назад: одно обновление входа, свои 25 желаний на месте, сообщения о сбое нет,
//    сдвиг часов записан в журнал.
// 2) Сервер отвергает и новый ключ: обновление входа одно (круга нет), «Вход истёк. Войди снова.» с кнопкой «Войти»,
//    в «Моих делах» — «Не удалось загрузить», а не «Нет желаний в работе» и не «0».
// 3) Запись, на которую сервер ответил 401, повторяется с новым ключом один раз и проходит.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 9405), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('g22c' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
      select ${q(buyer.id)},'Желание '||g||' ${n}','Описание','Спорт','Екатеринбург',1000*g,now()+interval '10 days','open' from generate_series(1,25) g;
    insert into public.notifications (recipient_id,title,body) values (${q(buyer.id)},'Проверка','Уведомление ${n}');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' }, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const SHIFT = 2 * 3600 * 1000;
  /* Вошедший с ключом, который истёк 30 минут назад; часы страницы отстают на 2 часа — для неё ключ «живёт ещё полтора часа». */
  const open = async rejectAll => {
    const st = await S.openBrowser(browser, { origin, startAs: buyer });
    const exp = Math.floor(Date.now() / 1000) - 1800, base = S.session(buyer);
    const old = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: buyer.id, role: 'authenticated', exp, email: buyer.email })}.old`;
    const stats = { refreshes: 0, denied: 0, old };
    await st.ctx.addInitScript(shift => {
      const Real = Date, real = Real.now.bind(Real);
      window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(real() - shift); } static now() { return real() - shift; } };
    }, SHIFT);
    await st.ctx.addInitScript(v => { try { if (!sessionStorage.getItem('clock-init')) { sessionStorage.setItem('clock-init', '1'); localStorage.setItem('sb-vpgzqrwjttyasympoxjm-auth-token', v); } } catch { /* хранилище недоступно */ } },
      JSON.stringify({ ...base, access_token: old, expires_at: exp, expires_in: 3600 }));
    await st.ctx.route(/supabase\.co\//, route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === 'OPTIONS') return route.fallback();
      if (url.pathname === '/auth/v1/token') { stats.refreshes++; return route.fallback(); }
      if (!url.pathname.startsWith('/rest/v1/')) return route.fallback();
      const auth = (request.headers().authorization || '').replace(/^Bearer /, '');
      let personal = false; try { personal = !!JSON.parse(Buffer.from(auth.split('.')[1] || '', 'base64url').toString()).sub; } catch { /* общий ключ сайта */ }
      if (auth === old || (rejectAll && personal)) { stats.denied++; return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST301', message: 'JWT expired', details: null, hint: null }) }); }
      return route.fallback();
    });
    const p = await st.open(); await S.settle(p, 15000, 1500);
    return { st, p, stats };
  };
  try {
    /* ---------- 1. часы отстают, вход обновляется сам ---------- */
    let { st, p, stats } = await open(false);
    const skew = await p.evaluate(() => Math.round((Date.now() - performance.timeOrigin - performance.now()) / 60000));
    await p.evaluate(() => navigate('activity')); await S.settle(p, 8000, 800);
    const seen = await p.evaluate(() => ({
      mine: requests.filter(r => r.buyer_id === user?.id).length, profile: !!profile, failure: document.querySelector('[data-load-failure-v601]')?.innerText || '',
      tab: document.querySelector('#tabRequests .tab-count-v56')?.textContent || '', cards: document.querySelectorAll('#activityContent [data-action="wish-row"]').length,
      empty: document.querySelector('#activityContent .empty')?.innerText || '', journal: diagnosticLocalV62.filter(x => x.module === 'clock').map(x => x.code + ':' + x.fn), token: null
    }));
    check('подготовка: часы страницы отстают на два часа', skew <= -119 && skew >= -121, skew);
    check('одно обновление входа', stats.refreshes === 1, stats);
    check('свои желания на месте: 25, профиль загружен', seen.mine === 25 && seen.profile, seen);
    check('сообщения о сбое нет', !seen.failure && !seen.empty, seen);
    check('в «Моих делах» — «Желания 25» и строки', seen.tab === '25' && seen.cards > 0, seen);
    check('сдвиг часов записан в журнал (без личных данных)', seen.journal.join() === 'caught_error:behind', seen.journal);
    console.log('  отказов 401 до обновления входа: ' + stats.denied);
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);

    /* ---------- 3. запись с отвергнутым ключом повторяется один раз ---------- */
    const writes = st.writes.length;
    const fresh = await p.evaluate(async () => (await db.auth.getSession()).data.session.access_token);
    let once = 0;
    await st.ctx.route(/\/rest\/v1\/notifications\?/, route => {
      if (route.request().method() !== 'PATCH' || once++) return route.fallback();
      return route.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST301', message: 'JWT expired', details: null, hint: null }) });
    });
    /* через минуту после прошлого обновления входа (внутри минуты сайт его не повторяет) */
    await p.evaluate(() => { const D = Date, now = D.now.bind(D); D.now = () => now() + 61000; });
    const write = await p.evaluate(async () => { const r = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notifications[0].id); return { error: r.error?.message || null, status: r.status }; });
    const read = S.admin(`select count(*) from public.notifications where recipient_id=${q(buyer.id)} and read_at is not null`);
    check('запись после 401: вход обновлён, запрос повторён один раз и прошёл', !write.error && once === 2 && stats.refreshes === 2 && read === '1' && st.writes.length - writes === 1, { write, once, stats, read, writes: st.writes.length - writes });
    check('повтор ушёл уже с новым ключом', fresh !== stats.old, null);
    await st.ctx.close();

    /* ---------- 2. сервер отвергает и новый ключ ---------- */
    ({ st, p, stats } = await open(true));
    await p.waitForSelector('[data-load-failure-v601]', { timeout: 20000 }).catch(() => null);
    await p.waitForFunction(() => /Вход истёк|не отвечает|интернет/.test(document.querySelector('[data-load-failure-v601]')?.innerText || ''), null, { timeout: 20000 }).catch(() => null);
    await p.evaluate(() => navigate('activity')); await S.settle(p, 8000, 800);
    const dead = await p.evaluate(() => ({
      failure: document.querySelector('[data-load-failure-v601] p')?.innerText || '', button: document.querySelector('[data-load-failure-v601] .btn')?.innerText || '',
      tab: document.querySelector('#tabRequests .tab-count-v56')?.textContent ?? null, activity: document.getElementById('activityContent').innerText
    }));
    check('сервер отверг и новый ключ: «Вход истёк. Войди снова.» с кнопкой «Войти», а не «ГИММИ не отвечает»', dead.failure === 'Вход истёк. Войди снова.' && dead.button === 'Войти', dead);
    check('обновление входа — одно, по кругу не идёт', stats.refreshes === 1, stats);
    check('в «Моих делах» — «Не удалось загрузить», а не «Нет желаний» и не «0»', /Не удалось загрузить/.test(dead.activity) && !/Нет желаний/.test(dead.activity) && dead.tab === null, dead);
    const before = stats.refreshes;
    await p.evaluate(() => { navigate('home'); document.querySelector('[data-load-failure-v601] .btn').click(); });
    await p.waitForSelector('#overlay.show #modal input[type=email], #overlay.show #modal input[type=password]', { timeout: 10000 }).catch(() => null);
    const auth = await p.evaluate(() => ({ user: !!user, form: !!document.querySelector('#overlay.show #modal input') }));
    check('кнопка «Войти» открывает окно входа', auth.form && !auth.user && stats.refreshes === before, { auth, stats });
    await st.ctx.close();
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `clock_behind_v164_browser: ошибок ${failed}` : 'clock_behind_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
