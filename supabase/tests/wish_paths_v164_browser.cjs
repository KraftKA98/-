// Аудит 119: путь покупателя от формы желания до выбора и аккаунта. Только локальный стенд.
// 805: отказ публикации и обрыв связи — причина целиком на экране у кнопки и через 5 секунд, одна, по-русски; «Повторить отправку»
//      отправляет сразу; правка формы убирает причину; вопрос к желанию и профиль — тоже без английских слов, пустое имя — «Укажи имя».
// Запуск: STAND_DB=<база> STAND_PORT=9330 node supabase/tests/wish_paths_v164_browser.cjs   (ONLY=805 — одна часть, SHOTS=<папка> — снимки)
const S = require('./stand.cjs'), pw = require('playwright'), q = S.q;
(async () => {
  const port = Number(process.env.STAND_PORT || 9330), origin = 'http://localhost:' + port + '/', server = await S.serve(port), browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const n = Date.now() % 100000, buyer = S.addUser('wp1b' + n), seller = S.addUser('wp1s' + n), other = S.addUser('wp1o' + n);
  const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const raw = sql => S.admin('set session_replication_role=replica; ' + sql);
  const until = (p, fn, arg, ms = 9000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  const open = async (who, width = 390, path = '', more = {}) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, desktop: width > 700, cookieChoice: 'necessary', ...more, context: { viewport: { width, height: width > 700 ? 768 : 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }), ...(more.context || {}) } });
    const p = await st.open(path); p.st = st; p.setDefaultTimeout(9000);
    await until(p, x => typeof requests !== 'undefined' && requestsReadyV138 && (!x || (user && profile?.id === user.id)), !!who, 30000);
    return p;
  };
  const wish = (title, o = {}) => { calm(); return S.runAs(o.by || buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q((o.by || buyer).id)},${q(title)},${q(o.text || '')},${q(o.category || 'Электроника')},'Екатеринбург',${o.budget || 60000}) returning id`); };
  const offer = (who, request, price, text = 'Новый, гарантия год') => { calm(); return S.runAs(who, `insert into public.offers (request_id,seller_id,price,description) values (${q(request)},${q(who.id)},${price},${q(text)}) returning id`); };
  const M = '.overlay.show .modal', btn = (p, text) => p.locator(M + ' button:visible', { hasText: text }).last();
  const part = async (name, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
    try { await fn(); } catch (e) { check(name + ' · сценарий дошёл до конца', false, String(e.stack).slice(0, 700)); }
    for (const c of browser.contexts()) await c.close();
  };
  /* Связь рвётся для запросов к базе и функциям: страница остаётся. */
  const cut = p => p.route(/\/(rest|functions)\/v1\//, r => r.abort('internetdisconnected')), mend = p => p.unroute(/\/(rest|functions)\/v1\//);
  const ENGLISH = /[A-Za-z]{4,}/;

  for (const width of [390, 1366]) await part('805', async () => {
    const p = await open(buyer, width);
    const form = async title => {
      await p.evaluate(() => openRequest()); await p.waitForSelector(M + ' form [name=title]');
      await p.fill(M + ' [name=title]', title); await p.selectOption(M + ' [name=categoryParent]', 'Другое'); await p.locator(M + ' [name=title]').blur();
      await btn(p, 'Далее: условия').click(); await p.fill(M + ' [name=budget]', '9000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
      await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm(); await p.click('#wishPublishConfirmV42');
    };
    /* причина: видна целиком, одна, рядом с кнопкой */
    const reason = () => p.evaluate(m => { const el = document.querySelector(m + ' [data-submit-feedback-v52]'); if (!el) return null; const r = el.getBoundingClientRect(), box = document.querySelector(m).getBoundingClientRect(), b = document.querySelector(m + ' form [type=submit]').getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.bottom - 6);
      return { text: el.textContent, seen: r.top >= Math.max(0, box.top) - 1 && r.bottom <= Math.min(innerHeight, box.bottom) + 1 && el.contains(top), gap: Math.round(b.top - r.bottom), button: document.querySelector(m + ' form [type=submit]').textContent,
        alerts: [...document.querySelectorAll(m + ' [role=alert]')].filter(x => x.checkVisibility() && x.textContent.trim()).length, toast: document.querySelector('#toast.show')?.textContent || '' }; }, M);
    const lasting = async () => { await p.waitForSelector(M + ' [data-submit-feedback-v52]:not([data-submit-feedback-v52=""])', { timeout: 25000 }); await p.evaluate(() => new Promise(done => setTimeout(done, 5000))); return reason(); };
    await form('Травматический пистолет без лицензии');
    let r = await lasting();
    check(`805 · ${width}: запрещённый товар — причина через 5 секунд целиком на экране, у кнопки, одна`, !!r && r.seen && /Публикацию нельзя разместить/.test(r.text) && r.gap >= 0 && r.gap < 420 && r.alerts === 1 && !r.toast, r);
    await shot(p, '805-reject-' + width);
    await p.fill(M + ' [name=budget]', '9100');
    check(`805 · ${width}: начал исправлять — причина ушла, кнопка снова «Проверить желание»`, await p.evaluate(m => !document.querySelector(m + ' [data-submit-feedback-v52]') && document.querySelector(m + ' form [type=submit]').textContent === 'Проверить желание', M), await reason());
    await p.evaluate(() => { closeModal(); }); await p.waitForSelector(M, { state: 'detached', timeout: 3000 }).catch(() => {});
    const title = 'Самокат ' + width + ' ' + n;
    await p.evaluate(() => { document.querySelector('#modal').replaceChildren(); });
    await p.reload(); await until(p, () => typeof requests !== 'undefined' && requestsReadyV138 && user && profile?.id === user.id, null, 30000);
    await p.evaluate(() => gimmiDrafts.remove('wish', user.id));
    await p.evaluate(() => openRequest()); await p.waitForSelector(M + ' form [name=title]');
    await p.fill(M + ' [name=title]', title); await p.selectOption(M + ' [name=categoryParent]', 'Другое'); await p.locator(M + ' [name=title]').blur();
    await btn(p, 'Далее: условия').click(); await p.fill(M + ' [name=budget]', '9000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
    await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm();
    await cut(p); await p.click('#wishPublishConfirmV42');
    r = await lasting();
    check(`805 · ${width}: нет связи — причина целиком на экране, без английских слов`, !!r && r.seen && r.gap >= 0 && /Нет связи/.test(r.text) && !ENGLISH.test(r.text) && r.alerts === 1 && r.button === 'Повторить отправку', r);
    await shot(p, '805-offline-' + width);
    await mend(p); await btn(p, 'Повторить отправку').click();
    check(`805 · ${width}: «Повторить отправку» отправляет сразу — желание одно, предпросмотра нет`, await until(p, t => document.querySelector('.overlay.show .modal h2')?.textContent.includes(t) && !document.querySelector('#wishPreviewV42'), title, 15000) && S.admin(`select count(*) from public.requests where title = ${q(title)}`) === '1', await reason());
    if (width === 390) {
      const w = wish('Вопросы ' + n, { by: other });
      await p.goto(origin + '?wish=' + w); await p.waitForSelector('[data-on-submit^="submitRequestQuestion"] textarea', { timeout: 20000 });
      await p.fill('[data-on-submit^="submitRequestQuestion"] textarea', 'Какой цвет подойдёт?'); await cut(p); await p.click('[data-on-submit^="submitRequestQuestion"] [type=submit]');
      const asked = await until(p, () => !!document.querySelector('[data-on-submit^="submitRequestQuestion"] [role=alert]').textContent, null, 20000), text = await p.textContent('[data-on-submit^="submitRequestQuestion"] [role=alert]');
      check('805 · вопрос к желанию без связи — по-русски', asked && /Нет связи/.test(text) && !ENGLISH.test(text), text);
      await mend(p); await p.evaluate(() => { closeModal(); });
      await p.evaluate(() => openEditProfile()); await p.waitForSelector(M + ' [name=name]'); await p.fill(M + ' [name=name]', '   '); await btn(p, 'Сохранить').click();
      check('805 · профиль с пустым именем — «Укажи имя» под полем, имя в базе прежнее', await until(p, () => document.querySelector('.overlay.show .modal .field-error-v54')?.textContent === 'Укажи имя', null, 4000) && S.admin(`select display_name from public.profiles where id = ${q(buyer.id)}`).trim().length > 1, await p.evaluate(m => document.querySelector(m).innerText, M));
      check('805 · сообщение базы про таблицу целиком переводится', await p.evaluate(() => gimmiCore.humanError('new row for relation "profiles" violates check constraint "profiles_display_name_check"')) === 'Проверь заполненные поля');
    }
    check(`805 · ${width}: ошибок страницы нет`, !p.st.pageErrors.length && !p.st.unhandled.length, p.st.pageErrors.concat(p.st.unhandled));
  });

  await browser.close(); server.close();
  console.log('wish_paths_v164: ' + (failed ? 'не пройдено ' + failed : 'всё пройдено'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
