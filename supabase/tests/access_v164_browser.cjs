// ГИММИ, новый аудит, пп. 557, 567, 572, 574, 575, 587, 593: вход и защита аккаунта — в браузере на локальном стенде.
// Стенд в режиме «настоящего входа» (stand.cjs, realAuth): сеансы лежат в auth.sessions, в ключе входа есть session_id и aal,
// перед каждым запросом к данным вызывается та же функция gimmi_access.pre_request, что и у PostgREST, пароли и коды
// приложения проверяются по-настоящему. Письма стенд не отправляет: проверяется, что сайт их запросил (S.auth.mail).
// Только локальный стенд. Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/access_v164_browser.cjs [папка для снимков]
const S = require('./stand.cjs'), pw = require('playwright'), crypto = require('crypto');
(async () => {
  const port = Number(process.env.STAND_PORT || 9510), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const SHOTS = process.argv[2] || '', n = Date.now() % 100000, browser = await pw.chromium.launch();
  let failed = 0, passed = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (ok) passed++; else failed++; };
  const M = '#modal ', PASS = 'correct-horse-77', LEAKED = 'password12345';
  const person = (name, extra = {}) => S.addUser(name + n, { email: name + n + '@test.local', password: PASS, ...extra });
  const one = sql => S.admin(sql);
  const sessions = who => Number(one(`select count(*) from auth.sessions where user_id = ${S.q(who.id)}`));
  const mail = (type, who) => S.auth.mail.filter(m => (!type || m.type === type) && (!who || m.email === String(who.email || who).toLowerCase())).length;
  const drain = () => one('select gimmi_outbox.drain()');
  const start = async (options = {}) => {
    const st = await S.openBrowser(browser, { origin, realAuth: true, context: { viewport: { width: 390, height: 844 } }, ...options });
    await st.ctx.route('**/functions/v1/gimi-password-range-v138', route => {
      const hash = crypto.createHash('sha1').update(LEAKED).digest('hex').toUpperCase(), asked = route.request().postData();
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'text/plain', body: (asked === hash.slice(0, 5) ? hash.slice(5) : '0'.repeat(35)) + ':7' });
    });
    const p = await st.open(options.suffix || '');
    await p.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof gimmiCore !== 'undefined', null, { timeout: 20000 });
    return { st, p };
  };
  const modalText = p => p.evaluate(() => document.getElementById('overlay').classList.contains('show') ? document.getElementById('modal').innerText.replace(/\s+/g, ' ').trim() : '');
  const title = p => p.evaluate(() => document.getElementById('overlay').classList.contains('show') ? document.querySelector('#modal h2')?.textContent.trim() || '' : '');
  const waitTitle = (p, re) => p.waitForFunction(source => document.getElementById('overlay').classList.contains('show') && new RegExp(source).test(document.querySelector('#modal h2')?.textContent || ''), re.source, { timeout: 15000 }).catch(() => {});
  const toast = p => p.evaluate(() => document.getElementById('toast')?.textContent.trim() || '');
  const signed = (p, who) => p.waitForFunction(id => (user?.id || null) === id, who ? who.id : null, { timeout: 15000 }).then(() => true, () => false);
  const loaded = p => p.waitForFunction(() => !!user && profile?.id === user.id, null, { timeout: 20000 }).then(() => true, () => false);
  const signIn = async (p, who, password = PASS) => {
    await p.evaluate(() => { closeModal(); openAuth(); });
    await p.fill(M + '[name=email]', who.email); await p.fill(M + '[name=password]', password);
    await p.click(M + 'button[value=login]');
  };
  const signUp = async (p, email, password = PASS) => {
    await p.evaluate(() => { closeModal(); openAuth(); });
    await p.click(M + '[data-auth-tab-v77="signup"]');
    await p.fill(M + '[name=email]', email); await p.fill(M + '[name=password]', password);
    for (const name of ['consent_terms', 'consent']) await p.check(`${M}input[name=${name}]`);
    await p.click(M + 'button[value=signup]');
  };
  const settings = async p => { await p.evaluate(() => { closeModal(); navigate('profile'); openProfileSettingsV36(); }); await p.waitForSelector(M + '[data-mfa-open-v144]', { timeout: 10000 }); };
  const calls = (st, re, from = 0) => st.log.slice(from).filter(line => re.test(String(line)));
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const factor = (who, name = 'Основное', status = 'verified') => {
    const secret = Array.from(crypto.randomBytes(32), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b % 32]).join('');
    one(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), ${S.q(who.id)}, ${S.q(name)}, 'totp', ${S.q(status)}, now(), now(), ${S.q(secret)})`);
    return secret;
  };
  const group = async (name, run) => {
    console.log('\n' + name);
    try { await run(); } catch (error) { failed++; console.log('FAIL  сценарий прерван — ' + String(error.message).split('\n').slice(0, 3).join(' | ')); }
  };

  check('стенд вызывает проверку входа перед каждым запросом, как PostgREST', S.preRequest() === 'gimmi_access.pre_request', S.preRequest());

  await group('1. п. 557 — «Проверь почту» после регистрации', async () => {
    const { st, p } = await start({ confirmEmail: true }), fresh = 'new' + n + '@test.local', taken = person('taken');
    await p.clock.install();
    const before = S.auth.mail.length;
    await signUp(p, fresh);
    await waitTitle(p, /Проверь почту/);
    let text = await modalText(p);
    check('после регистрации окно не закрывается, а меняется на «Проверь почту» с адресом', await title(p) === 'Проверь почту' && await p.textContent(M + '.g-sec-address') === fresh && /Подтверди почту/.test(text), text.slice(0, 200));
    check('в окне одна подсказка для всех: если уже регистрировался — письмо не придёт', /Если ты уже регистрировался с этой почтой, письмо не придёт: войди или восстанови пароль/.test(text) && /Загляни в «Спам»/.test(text), text);
    check('письмо для подтверждения запрошено один раз', S.auth.mail.length === before + 1 && mail('signup', fresh) === 1, S.auth.mail.slice(before));
    const button = M + '[data-action="sec-resend"]';
    check('«Отправить ещё раз» ждёт минуту и показывает отсчёт', await p.isDisabled(button) && /^Отправить ещё раз через (5\d|60) с$/.test(await p.textContent(button)), await p.textContent(button));
    const big = await p.evaluate(() => { const s = getComputedStyle(document.querySelector('#modal .g-sec-address')); return { size: s.fontSize, weight: s.fontWeight, fits: document.querySelector('#modal').scrollWidth <= document.querySelector('#modal').clientWidth + 1 }; });
    check('адрес показан крупно (18 px, жирно) и помещается по ширине телефона', big.size === '18px' && Number(big.weight) >= 700 && big.fits, big);
    await shot(p, '557-mail-390');
    await p.clock.fastForward(30000);
    check('через полминуты кнопка ещё недоступна, отсчёт идёт', await p.isDisabled(button) && /через (2\d|30) с/.test(await p.textContent(button)), await p.textContent(button));
    await p.clock.fastForward(31000);
    await p.waitForFunction(() => !document.querySelector('#modal [data-action="sec-resend"]').disabled, null, { timeout: 5000 }).catch(() => {});
    check('через минуту кнопка доступна', !(await p.isDisabled(button)) && await p.textContent(button) === 'Отправить ещё раз', await p.textContent(button));
    await p.click(button);
    await p.waitForFunction(() => /Отправили ещё раз/.test(document.querySelector('#modal [data-sec-status]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    check('повторное письмо ушло, отсчёт начался заново', mail('signup', fresh) === 2 && calls(st, /AUTH POST resend/).length === 1 && await p.isDisabled(button), [S.auth.mail.slice(before), await p.textContent(M + '[data-sec-status]')]);
    // Почтовый сервис ограничивает частоту: кнопка честно показывает, сколько ждать.
    await p.clock.fastForward(61000);
    await p.waitForFunction(() => !document.querySelector('#modal [data-action="sec-resend"]').disabled, null, { timeout: 5000 }).catch(() => {});
    S.auth.resendWait = 37;
    await p.click(button);
    await p.waitForFunction(() => /через 37 с/.test(document.querySelector('#modal [data-sec-status]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    check('сервер просит подождать: срок назван, кнопка ждёт столько же, лишнее письмо не ушло', /Следующее можно запросить через 37 с/.test(await p.textContent(M + '[data-sec-status]')) && /через 3[5-7] с/.test(await p.textContent(button)) && await p.isDisabled(button) && mail('signup', fresh) === 2, [await p.textContent(M + '[data-sec-status]'), await p.textContent(button)]);
    S.auth.resendWait = 0;
    const shape = text.replace(fresh, '@').replace(/через \d+ с/, '');
    await p.click(M + '[data-action="sec-other-mail"]');
    check('«Указать другой адрес» возвращает к регистрации', await p.evaluate(() => document.querySelector('#modal form.auth-form-v65')?.dataset.authV77 === 'signup'));
    // Аудит 116, п. 651: опечатку правят на месте — адрес и свои отметки вернулись, пароль нужен снова.
    const back = await p.evaluate(() => { const f = document.querySelector('#modal form.auth-form-v65'), e = f.elements; return { email: e.email.value, password: e.password.value, ticks: e.consent_terms.checked && e.consent.checked, focus: document.activeElement === e.email }; });
    check('651: прежний адрес и отметки на месте, пароль пуст, курсор в поле почты', back.email === fresh && back.password === '' && back.ticks && back.focus, { back, fresh });
    await p.keyboard.type('x');
    check('651: курсор в конце адреса', await p.inputValue(M + '[name=email]') === fresh + 'x', await p.inputValue(M + '[name=email]'));
    // Занятый адрес: то же окно, письма нет — по окну нельзя узнать, есть ли аккаунт.
    const sent = S.auth.mail.length;
    await signUp(p, taken.email);
    await waitTitle(p, /Проверь почту/);
    text = await modalText(p);
    check('занятый адрес — то же окно слово в слово, письмо не отправлено, аккаунт не тронут', text.replace(taken.email, '@').replace(/через \d+ с/, '') === shape && S.auth.mail.length === sent && await p.evaluate(() => !user), [text.slice(0, 160), shape.slice(0, 160)]);
    // Вход с неподтверждённой почтой: то же окно, письмо можно запросить сразу.
    await signIn(p, { email: fresh });
    await waitTitle(p, /Проверь почту/);
    text = await modalText(p);
    check('вход с неподтверждённой почтой — то же окно с адресом, «Отправить ещё раз» доступна сразу', /Почта ещё не подтверждена/.test(text) && await p.textContent(M + '.g-sec-address') === fresh && !(await p.isDisabled(button)), text.slice(0, 200));
    await p.click(M + '[data-action="sec-login"]');
    check('«войди» из подсказки открывает вход с уже вписанной почтой', await p.inputValue(M + '[name=email]') === fresh && await title(p) === 'Вход в ГИММИ');
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  });

  await group('2. п. 557 — устаревшая ссылка из письма', async () => {
    const who = person('late', { confirmed: false });
    const { st, p } = await start({ suffix: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' });
    await waitTitle(p, /Ссылка устарела/);
    let text = await modalText(p);
    check('старая ссылка подтверждения: «Ссылка устарела» и «Прислать новую», а не смена пароля', await title(p) === 'Ссылка устарела' && /Прислать новую/.test(text) && /новое письмо для подтверждения/.test(text) && await p.locator(M + '[type=password]').count() === 0, text);
    check('из адресной строки ошибка ссылки убрана', !p.url().includes('#') && !/error/.test(p.url()), p.url());
    await shot(p, '557-stale-390');
    const sent = mail('signup', who);
    await p.fill(M + '[name=email]', who.email); await p.click(M + 'form[data-action-submit="sec-fresh"] [type=submit]');
    await waitTitle(p, /Проверь почту/);
    check('«Прислать новую» отправляет письмо подтверждения и показывает «Проверь почту»', mail('signup', who) === sent + 1 && await p.textContent(M + '.g-sec-address') === who.email && calls(st, /AUTH POST recover/).length === 0, S.auth.mail.slice(-2));
    await st.ctx.close();
    const next = await start({ suffix: '?recovery=1#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' });
    await waitTitle(next.p, /Ссылка устарела/);
    text = await modalText(next.p);
    const old = mail('recovery', who);
    await next.p.fill(M + '[name=email]', who.email); await next.p.click(M + 'form[data-action-submit="sec-fresh"] [type=submit]');
    await waitTitle(next.p, /Проверь почту/);
    check('старая ссылка смены пароля: новая — тоже для смены пароля', /новую ссылку для смены пароля/.test(text) && mail('recovery', who) === old + 1 && /Если аккаунт с такой почтой есть/.test(await modalText(next.p)), [text, await modalText(next.p)]);
    check('ошибок на странице нет', st.pageErrors.length + next.st.pageErrors.length === 0, [st.pageErrors, next.st.pageErrors]);
    await next.st.ctx.close();
  });

  await group('3. п. 572 — ссылка с ключом входа не меняет аккаунт молча', async () => {
    const mine = person('mine'), other = person('other');
    const { st, p } = await start({ startAs: mine });
    check('на устройстве открыт свой аккаунт', await signed(p, mine));
    const tab = await st.ctx.newPage(); tab.on('pageerror', e => st.pageErrors.push(String(e.message)));
    await tab.goto(origin + S.linkFor(other, 'magiclink'), { waitUntil: 'load' });
    await waitTitle(tab, /Ссылка открывает другой аккаунт/);
    let text = await modalText(tab);
    check('чужая ссылка: окно «Ссылка открывает другой аккаунт» с двумя почтами под звёздочками', text.includes(mine.email[0] + '***@test.local') && text.includes(other.email[0] + '***@test.local') && !text.includes(mine.email) && !text.includes(other.email) && /Остаться в своём/.test(text) && /Перейти/.test(text), text);
    check('ключ из адресной строки убран сразу, аккаунт не сменился', !/access_token|refresh_token/.test(tab.url()) && await tab.evaluate(id => user?.id === id, mine.id), tab.url());
    await shot(tab, '572-other-390');
    const had = sessions(other);
    await tab.click(M + '[data-action="sec-link-stay"]');
    await tab.waitForFunction(() => !document.getElementById('overlay').classList.contains('show'), null, { timeout: 8000 }).catch(() => {});
    await S.settle(tab, 2000, 300);
    check('«Остаться в своём»: аккаунт прежний, сеанс из ссылки закрыт на сервере', await tab.evaluate(id => user?.id === id, mine.id) && sessions(other) === had - 1 && calls(st, /AUTH POST logout\?scope=local/).length === 1, [had, sessions(other), calls(st, /AUTH/)]);
    /* Ссылку вставили в адрес уже открытой вкладки: страница не перезагружается, меняется только часть после «#». */
    await tab.evaluate(hash => { location.hash = hash; }, S.linkFor(other, 'magiclink'));
    await waitTitle(tab, /Ссылка открывает другой аккаунт/);
    check('ссылка, вставленная в открытую вкладку: то же окно, ключ из адреса убран', await title(tab) === 'Ссылка открывает другой аккаунт' && !/access_token/.test(tab.url()) && await tab.evaluate(id => user?.id === id, mine.id), [await title(tab), tab.url()]);
    await tab.click(M + '[data-action="sec-link-go"]');
    check('«Перейти»: открыт аккаунт из ссылки', await signed(tab, other) && await loaded(tab));
    // Ссылка своего же аккаунта — без вопроса.
    /* В той же вкладке, но с перезагрузкой страницы (новая вкладка на стенде начинала бы с исходного аккаунта). */
    await tab.goto(origin + '?again=1' + S.linkFor(other, 'magiclink'), { waitUntil: 'load' });
    await tab.waitForFunction(() => typeof user !== 'undefined' && !!user && !location.hash, null, { timeout: 15000 }).catch(() => {});
    await S.settle(tab, 3000, 500);
    check('ссылка в уже открытый аккаунт входит без вопроса', await signed(tab, other) && !/Ссылка открывает/.test(await modalText(tab)) && !/access_token/.test(tab.url()), await modalText(tab));
    await st.ctx.close();

    // Гость: письмо запрашивали не здесь — окно с одной почтой.
    const guest = await start({ suffix: S.linkFor(other, 'magiclink') });
    await waitTitle(guest.p, /Ссылка открывает аккаунт/);
    text = await modalText(guest.p);
    check('гость: окно с одной почтой под звёздочками, вход не выполнен', await title(guest.p) === 'Ссылка открывает аккаунт' && text.includes(other.email[0] + '***@test.local') && !text.includes(other.email) && await guest.p.evaluate(() => !user) && !/access_token/.test(guest.p.url()), text);
    await shot(guest.p, '572-guest-390');
    await guest.p.click(M + '[data-action="sec-link-stay"]');
    await S.settle(guest.p, 1500, 300);
    check('гость, «Не входить»: остался гостем', await guest.p.evaluate(() => !user && !localStorage.getItem('sb-vpgzqrwjttyasympoxjm-auth-token')));
    await guest.st.ctx.close();

    // Письмо только что запросили на этом устройстве (регистрация) — вход без вопроса.
    const here = await start({ confirmEmail: true }), fresh = 'here' + n + '@test.local';
    await signUp(here.p, fresh);
    await waitTitle(here.p, /Проверь почту/);
    const made = S.people['here' + n];
    one(`update auth.users set email_confirmed_at = now() where id = ${S.q(made.id)}`);
    check('на устройстве хранится только отпечаток адреса, не сам адрес', await here.p.evaluate(mail => { const raw = localStorage.getItem('gimmi_link_wait_v164') || ''; return /"m":"[0-9a-f]{64}"/.test(raw) && !raw.includes(mail) && !raw.includes(mail.split('@')[0]); }, fresh), await here.p.evaluate(() => localStorage.getItem('gimmi_link_wait_v164')));
    const tab2 = await here.st.ctx.newPage(); tab2.on('pageerror', e => here.st.pageErrors.push(String(e.message)));
    await tab2.goto(origin + S.linkFor(made, 'signup'), { waitUntil: 'load' });
    check('письмо запрашивали здесь и почта совпала: вход без вопроса', await signed(tab2, made) && !/Ссылка открывает/.test(await modalText(tab2)) && !/access_token/.test(tab2.url()), await modalText(tab2));
    check('ошибок на странице нет', st.pageErrors.length + guest.st.pageErrors.length + here.st.pageErrors.length === 0, [st.pageErrors, guest.st.pageErrors, here.st.pageErrors]);
    await here.st.ctx.close();
  });

  await group('4. пп. 557, 574 — новый пароль по ссылке: то же правило, что при регистрации', async () => {
    const who = person('reset');
    const elsewhere = S.login(who);
    const { st, p } = await start();
    await p.evaluate(() => openAuth()); await p.fill(M + '[name=email]', who.email); await p.click(M + '[data-action="auth-forgot"]');
    await waitTitle(p, /Восстановление пароля/);
    check('651: почта из формы входа уже подставлена', await p.inputValue(M + '[name=email]') === who.email, await p.inputValue(M + '[name=email]'));
    await p.fill(M + '[name=email]', who.email); await p.click(M + 'form[data-action-submit="sec-recover"] [type=submit]');
    await waitTitle(p, /Проверь почту/);
    check('«Не помню пароль»: письмо запрошено, ответ не говорит, есть ли аккаунт', mail('recovery', who) === 1 && /Если аккаунт с такой почтой есть/.test(await modalText(p)), await modalText(p));
    /* Аудит 119, п. 824: адрес виден, есть повтор с ожиданием и «Изменить адрес» */
    const again = p.locator(M + '[data-action="sec-resend"]');
    check('824: в окне письма — адрес целиком, «Отправить ещё раз через N с», «Изменить адрес» и вход ссылкой', (await p.textContent(M + '.g-sec-address')).trim() === who.email && await again.isDisabled() && /через \d+ с/.test(await again.textContent()) && await p.locator(M + '[data-action="sec-recover-mail"]').innerText() === 'Изменить адрес' && await p.locator(M + '.mini-link[data-action="sec-login"]').count() === 1, await modalText(p));
    await shot(p, '824-recover-390');
    await p.click(M + '[data-action="sec-recover-mail"]'); await waitTitle(p, /Восстановление пароля/);
    check('824: «Изменить адрес» — форма с прежним адресом', await p.inputValue(M + '[name=email]') === who.email, await modalText(p));
    await p.fill(M + '[name=email]', 'net' + who.email); await p.click(M + 'form[data-action-submit="sec-recover"] [type=submit]'); await waitTitle(p, /Проверь почту/);
    check('824: чужого адреса сайт не выдаёт — тот же ответ, письма нет', (await p.textContent(M + '.g-sec-address')).trim() === 'net' + who.email && /Если аккаунт с такой почтой есть/.test(await modalText(p)) && mail('recovery', who) === 1, await modalText(p));
    await p.click(M + '[data-action="sec-recover-mail"]'); await p.fill(M + '[name=email]', who.email); await p.click(M + 'form[data-action-submit="sec-recover"] [type=submit]'); await waitTitle(p, /Проверь почту/);
    await p.waitForFunction(m => !document.querySelector(m + '[data-action="sec-resend"]').disabled, M, { timeout: 70000 });
    const before = mail('recovery', who), signups = calls(st, /AUTH POST resend/).length; await again.click();
    await p.waitForFunction(m => /Отправили ещё раз/.test(document.querySelector(m + '[data-sec-status]')?.textContent || ''), M, { timeout: 8000 }).catch(() => {});
    check('824: повтор отправил письмо для нового пароля и снова просит подождать', mail('recovery', who) === before + 1 && calls(st, /AUTH POST resend/).length === signups && await again.isDisabled(), [mail('recovery', who), before, await modalText(p)]);
    await p.goto(origin + '?recovery=1' + S.linkFor(who, 'recovery'), { waitUntil: 'load' });
    await waitTitle(p, /Новый пароль/);
    check('ссылка из письма открывает «Новый пароль» (письмо запрашивали здесь — без вопроса)', await title(p) === 'Новый пароль' && await signed(p, who) && !/access_token/.test(p.url()), [await title(p), p.url()]);
    const form = M + 'form[data-action-submit="sec-new-password"] ', alert = form + '[role=alert]';
    const attempt = async (a, b) => { await p.fill(form + '[name=password]', a); await p.fill(form + '[name=repeat]', b); await p.evaluate(() => document.querySelector('#modal form[data-action-submit="sec-new-password"]').requestSubmit()); await S.settle(p, 1500, 300); return p.textContent(alert); };
    check('поле нового пароля требует не меньше 10 символов (раньше — 8)', await p.getAttribute(form + '[name=password]', 'minlength') === '10' && /не короче 10 символов/.test(await modalText(p)));
    const puts = () => calls(st, /AUTH PUT user/).length;
    await p.evaluate(() => { for (const f of document.querySelectorAll('#modal form[data-action-submit="sec-new-password"] input')) f.removeAttribute('minlength'); });
    check('пароль из 9 символов не принимается и на сервер не уходит', /не короче 10 символов/.test(await attempt('short-999', 'short-999')) && puts() === 0);
    check('пароли не совпали — не принимается', /не совпадают/.test(await attempt('long-enough-1', 'long-enough-2')) && puts() === 0);
    check('пароль из известных утечек не принимается', (await attempt(LEAKED, LEAKED)).length > 10 && puts() === 0, await p.textContent(alert));
    await p.fill(form + '[name=password]', 'brand-new-pass-1'); await p.fill(form + '[name=repeat]', 'brand-new-pass-1'); await p.click(form + '[type=submit]');
    await waitTitle(p, /Пароль изменён/);
    const text = await modalText(p);
    check('пароль сохранён; сказано, что на других устройствах нужно войти заново', /На других устройствах нужно будет войти заново/.test(text) && puts() === 1 && !p.url().includes('recovery'), [text, p.url()]);
    check('сеансы на других устройствах закрыты', Number(one(`select count(*) from auth.sessions where id = ${S.q(JSON.parse(Buffer.from(elsewhere.access_token.split('.')[1], 'base64url')).session_id)}`)) === 0 && sessions(who) === 1, sessions(who));
    await shot(p, '574-password-done-390');
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  });

  await group('5. п. 567 — код второго шага до загрузки данных; сервер отказывает каждому запросу', async () => {
    const who = person('mfa'), plain = person('plain'), secret = factor(who);
    one(`insert into public.notifications (recipient_id, title, body) values (${S.q(who.id)}, 'Проверка', 'личное')`);
    const { st, p } = await start();
    const from = st.log.length;
    await signIn(p, who);
    await p.waitForSelector('#mfaGateV144', { timeout: 15000 }).catch(() => {});
    await S.settle(p, 2500, 400);
    const gateText = await p.evaluate(() => document.getElementById('mfaGateV144')?.innerText || '');
    check('после пароля сайт спрашивает код и закрывает кабинет', /Подтверди вход/.test(gateText) && /гими@гими\.рф/.test(gateText) && /72 часа/.test(gateText), gateText);
    const empty = await p.evaluate(() => ({ profile: profile === null, notifications: notifications.length, deals: deals.length, offers: offers.length }));
    const asked = calls(st, /^(RPC|GET|POST|PATCH|DELETE) /, from).filter(line => !/gimi_mfa_status_v144|gimmi_consent_|gimi_launch_v62|gimmi_home_bootstrap_v156|gimmi_error/.test(line));
    check('до ввода кода данные аккаунта на страницу не попали', empty.profile && empty.notifications === 0 && empty.deals === 0 && empty.offers === 0, empty);
    check('до ввода кода сайт сам не запрашивает данные аккаунта (снимок, профиль, уведомления)', !asked.some(line => /gimmi_account_snapshot|profiles|notifications|deals|hochu_is_admin/.test(line)), asked);
    await shot(p, '567-gate-390');
    const refused = await p.evaluate(async () => {
      const out = {};
      const a = await db.rpc('hochu_is_admin'); out.rpc = [a.error?.code, a.error?.hint, a.error?.message];
      const b = await db.from('notifications').select('id'); out.table = [b.error?.code, b.error?.hint, (b.data || []).length];
      const c = await db.from('requests').select('id').limit(1); out.feed = [c.error?.code, c.error?.hint];
      const d = await db.rpc('gimi_mfa_status_v144'); out.status = [d.error?.code || null, d.data?.enabled];
      const e = await db.rpc('gimmi_consent_status_v157'); out.docs = e.error?.code || null;
      return out;
    });
    check('сервер отказывает любому запросу без кода: функция, своя таблица, общая лента', refused.rpc[0] === '42501' && refused.rpc[1] === 'mfa_required' && /Подтверди вход кодом/.test(refused.rpc[2]) && refused.table[1] === 'mfa_required' && refused.table[2] === 0 && refused.feed[1] === 'mfa_required', refused);
    check('исключения работают без кода: состояние защиты и принятие документов', refused.status[0] === null && refused.status[1] === true && refused.docs === null, refused);
    await p.fill('#mfaGateV144 [name=code]', '000000'); await p.click('#mfaGateV144 [type=submit]');
    await p.waitForFunction(() => (document.querySelector('#mfaGateV144 [role=alert]')?.textContent || '').length > 0, null, { timeout: 8000 }).catch(() => {});
    check('неверный код не пускает', /Код не подошёл/.test(await p.textContent('#mfaGateV144 [role=alert]')) && await p.evaluate(() => profile === null));
    await p.fill('#mfaGateV144 [name=code]', S.totp(secret)); await p.click('#mfaGateV144 [type=submit]');
    await p.waitForSelector('#mfaGateV144', { state: 'detached', timeout: 15000 }).catch(() => {});
    check('верный код: кабинет открыт, данные загружены', await loaded(p) && await p.locator('#mfaGateV144').count() === 0 && await p.evaluate(() => notifications.some(x => x.title === 'Проверка')), await p.evaluate(() => [profile?.id, notifications.length]));
    const after = await p.evaluate(async () => { const a = await db.rpc('hochu_is_admin'); const b = await db.from('notifications').select('id'); return [a.error?.code || null, (b.data || []).length]; });
    check('после кода сервер отвечает как обычно', after[0] === null && after[1] >= 1, after);
    await p.reload({ waitUntil: 'load' });
    check('после перезагрузки код повторно не спрашивается', await loaded(p) && await p.locator('#mfaGateV144').count() === 0);
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();

    // Защиту включили на другом устройстве: здесь сохранённый вход о ней не знает — сервер отказывает, сайт спрашивает код.
    const late = person('late2'), dev = await start({ startAs: late });
    check('без защиты кабинет открыт', await loaded(dev.p) && await dev.p.locator('#mfaGateV144').count() === 0);
    const lateSecret = factor(late);
    await dev.p.evaluate(() => refreshAll());
    await dev.p.waitForSelector('#mfaGateV144', { timeout: 15000 }).catch(() => {});
    check('защиту включили на другом устройстве: по отказу сервера сайт спрашивает код и здесь', await dev.p.locator('#mfaGateV144').count() === 1);
    await dev.p.fill('#mfaGateV144 [name=code]', S.totp(lateSecret)); await dev.p.click('#mfaGateV144 [type=submit]');
    await dev.p.waitForSelector('#mfaGateV144', { state: 'detached', timeout: 15000 }).catch(() => {});
    check('после кода работа продолжается', await dev.p.evaluate(async () => !(await db.rpc('hochu_is_admin')).error));
    await dev.st.ctx.close();

    // У кого защиты нет, для того ничего не меняется.
    const free = await start();
    await signIn(free.p, plain);
    check('без защиты: вход сразу, код не спрашивается, данные загружены', await loaded(free.p) && await free.p.locator('#mfaGateV144').count() === 0 && await free.p.evaluate(async () => !(await db.rpc('hochu_is_admin')).error));
    check('гость читает ленту как раньше', await (async () => { const g = await start(); const ok = await g.p.evaluate(async () => { const r = await db.from('requests').select('id').limit(1); return !r.error; }); await g.st.ctx.close(); return ok; })());
    check('ошибок на странице нет', dev.st.pageErrors.length + free.st.pageErrors.length === 0, [dev.st.pageErrors, free.st.pageErrors]);
    await free.st.ctx.close();
  });

  await group('6. п. 587 — «Выйти»: только здесь или на всех устройствах; закрытый сеанс перестаёт работать сразу', async () => {
    const who = person('exit');
    one(`insert into public.notifications (recipient_id, title, body) values (${S.q(who.id)}, 'Личное', 'видно только мне')`);
    const a = await start({ startAs: who }), b = await start({ startAs: who }), c = await start({ startAs: who });
    check('три устройства одного человека в аккаунте', await loaded(a.p) && await loaded(b.p) && await loaded(c.p) && sessions(who) === 3, sessions(who));
    await settings(a.p);
    const foot = await a.p.evaluate(() => document.querySelector('#modal [data-last-login-v164]')?.textContent || '');
    check('в настройках сказано, что «Выйти» спросит, где закрыть вход', /только здесь или на всех устройствах/.test(foot), foot);
    await a.p.click(M + '.g-set [data-go="exit"]');
    await waitTitle(a.p, /Выйти из аккаунта/);
    let text = await modalText(a.p);
    check('«Выйти» спрашивает: «Только здесь» или «На всех устройствах»', /Только здесь/.test(text) && /На всех устройствах/.test(text) && await a.p.evaluate(() => !!user), text);
    await shot(a.p, '587-exit-390');
    await a.p.click(M + '[data-action="sec-exit"][data-scope="local"]');
    check('«Только здесь»: это устройство вышло, остальные сеансы целы', await signed(a.p, null) && sessions(who) === 2 && calls(a.st, /AUTH POST logout\?scope=local/).length === 1, [sessions(who), calls(a.st, /AUTH/)]);
    check('другое устройство продолжает работать', await b.p.evaluate(async () => { const r = await db.from('notifications').select('title'); return !r.error && r.data.some(x => x.title === 'Личное'); }));
    // На всех устройствах: устройство C закрывает вход везде, B узнаёт об этом при первом же запросе.
    // Ключ устройства B запоминаем заранее: ответ сервера на закрытый сеанс проверяется этим ключом, даже если страница B
    // успела сама заметить закрытие и убрать сеанс (тогда её обычный запрос ушёл бы уже от гостя).
    const keyB = await b.p.evaluate(async () => (await db.auth.getSession()).data.session?.access_token || '');
    await settings(c.p);
    await c.p.click(M + '.g-set [data-go="exit"]');
    await waitTitle(c.p, /Выйти из аккаунта/);
    await c.p.click(M + '[data-action="sec-exit"][data-scope="global"]');
    // Подпись появляется после обновления данных гостя — ждём её, а не только смену аккаунта (под нагрузкой это разные моменты).
    await c.p.waitForFunction(() => /на всех устройствах/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    check('«На всех устройствах»: сеансов не осталось', await signed(c.p, null) && sessions(who) === 0 && calls(c.st, /AUTH POST logout\?scope=global/).length === 1 && /на всех устройствах/.test(await toast(c.p)), [sessions(who), await toast(c.p), calls(c.st, /AUTH/), await c.p.evaluate(() => user?.id || null)]);
    const answer = await b.p.evaluate(async key => { const r = await db.from('notifications').select('title').setHeader('Authorization', 'Bearer ' + key); return [r.error?.code, r.error?.hint, r.error?.message, (r.data || []).length]; }, keyB);
    check('сервер сразу отказывает закрытому сеансу: «Сеанс завершён. Войди заново»', answer[0] === '42501' && answer[1] === 'session_ended' && /Сеанс завершён\. Войди заново/.test(answer[2]) && answer[3] === 0, answer);
    await b.p.waitForFunction(() => !user && !!document.querySelector('#modal form.auth-form-v65'), null, { timeout: 15000 }).catch(() => {});
    const gone = await b.p.evaluate(() => ({ user: !user, profile: profile === null, notices: notifications.length, deals: deals.length, auth: !!document.querySelector('#modal form.auth-form-v65'), stored: !localStorage.getItem('sb-vpgzqrwjttyasympoxjm-auth-token'), toast: document.getElementById('toast')?.textContent || '' }));
    check('на закрытом устройстве данные убраны и открыт вход с пояснением', gone.user && gone.profile && gone.notices === 0 && gone.deals === 0 && gone.auth && gone.stored && /Сеанс завершён\. Войди заново/.test(gone.toast), gone);
    await shot(b.p, '587-ended-390');
    await S.settle(b.p, 3000, 400);
    check('гостем сайт работает дальше: лента читается, окно входа одно', await b.p.evaluate(async () => !(await db.from('requests').select('id').limit(1)).error && document.querySelectorAll('#modal form.auth-form-v65').length === 1));
    await b.p.fill(M + '[name=email]', who.email); await b.p.fill(M + '[name=password]', PASS); await b.p.click(M + 'button[value=login]');
    check('можно войти заново', await signed(b.p, who) && await loaded(b.p));
    /* Свой «Выйти» и запрос, отправленный за мгновение до него: сервер уже закрыл сеансы, ответ на «Выйти» ещё в пути,
       а на прежний запрос приходит отказ «сеанс завершён». Это не чужое закрытие: окно входа с «Сеанс завершён» не нужно. */
    const d = await start({ startAs: who });
    await loaded(d.p);
    await d.st.ctx.route('**/rest/v1/notifications*', async route => { await new Promise(resolve => setTimeout(resolve, 1000)); return route.fallback(); });
    await d.st.ctx.route('**/auth/v1/logout*', async route => {
      one(`delete from auth.sessions where user_id = ${S.q(who.id)}`);
      await new Promise(resolve => setTimeout(resolve, 2200));
      return route.fallback();
    });
    const race = await d.p.evaluate(async () => {
      const early = db.from('notifications').select('id').then(r => r.error?.hint || 'без отказа');
      await new Promise(resolve => setTimeout(resolve, 150));
      await signOut('global');
      const hint = await early;
      await new Promise(resolve => setTimeout(resolve, 1500));
      return { hint, user: !!user, auth: !!document.querySelector('#modal form.auth-form-v65'), toast: document.getElementById('toast')?.textContent || '' };
    });
    check('свой «Выйти»: отказ на запрос, отправленный до выхода, не открывает вход с «Сеанс завершён»',
      race.hint === 'session_ended' && !race.user && !race.auth && /вышел на всех устройствах/.test(race.toast), race);
    check('ошибок на странице нет', a.st.pageErrors.length + b.st.pageErrors.length + c.st.pageErrors.length + d.st.pageErrors.length === 0, [a.st.pageErrors, b.st.pageErrors, c.st.pageErrors, d.st.pageErrors]);
    await a.st.ctx.close(); await b.st.ctx.close(); await c.st.ctx.close(); await d.st.ctx.close();
  });

  await group('7. пп. 574, 575 — «Сменить пароль» и «Сменить почту» в настройках, уведомление и «Вернуть доступ»', async () => {
    const who = person('change'), busy = person('busy'), social = person('soc');
    /* Вход через другой сервис: служебный адрес и отметка social_key (так аккаунт создаёт функция входа). */
    social.email = 'soc' + n + '@login.xn--c1akap.xn--p1ai';
    one(`update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"social_key":"vk:1"}'::jsonb, email = ${S.q(social.email)} where id = ${S.q(social.id)}`);
    const far = S.login(who);
    const { st, p } = await start({ startAs: who });
    await loaded(p); await settings(p);
    // Новый аудит, п. 421: настройки — один список; пароль и почта — в группе «Вход и защита».
    const box = await p.evaluate(() => { const g = document.querySelector('#modal .g-set-group[aria-label="Вход и защита"]'); return g ? [...g.querySelectorAll('.g-set-name')].map(x => x.textContent.trim()) : null; });
    check('«Вход и защита»: есть «Сменить пароль» и «Сменить почту»', !!box && box.includes('Сменить пароль') && box.includes('Сменить почту'), box);
    await shot(p, '574-settings-390');
    await p.click(M + '[data-action="sec-open"][data-name="password"]');
    await waitTitle(p, /Сменить пароль/);
    const form = M + 'form[data-action-submit="sec-password"] ', alert = form + '[role=alert]', puts = () => calls(st, /AUTH PUT user/).length;
    check('форма: текущий пароль, новый, повтор', await p.locator(form + 'input[type=password]').count() === 3 && await p.getAttribute(form + '[name=password]', 'minlength') === '10');
    await shot(p, '574-password-390');
    const attempt = async (cur, a, b) => { await p.fill(form + '[name=current]', cur); await p.fill(form + '[name=password]', a); await p.fill(form + '[name=repeat]', b); await p.evaluate(() => { const f = document.querySelector('#modal form[data-action-submit="sec-password"]'); for (const i of f.querySelectorAll('input')) i.removeAttribute('minlength'); f.requestSubmit(); }); await p.waitForFunction(() => !document.querySelector('#modal form[data-action-submit="sec-password"] [type=submit]')?.disabled, null, { timeout: 10000 }).catch(() => {}); await S.settle(p, 800, 200); return (await p.locator(alert).count()) ? p.textContent(alert) : ''; };
    check('неверный текущий пароль: отказ, пароль не меняется', /Текущий пароль не подходит/.test(await attempt('wrong-password-1', 'next-password-1', 'next-password-1')) && puts() === 0, await p.textContent(alert));
    check('новый пароль короче 10 символов не принимается', /не короче 10 символов/.test(await attempt(PASS, 'short-999', 'short-999')) && puts() === 0);
    check('повтор не совпал — не принимается', /не совпадают/.test(await attempt(PASS, 'next-password-1', 'next-password-2')) && puts() === 0);
    check('пароль из известных утечек не принимается', (await attempt(PASS, LEAKED, LEAKED)).length > 10 && puts() === 0);
    check('тот же пароль не принимается', /должен отличаться/.test(await attempt(PASS, PASS, PASS)) && puts() === 0);
    await p.fill(form + '[name=current]', PASS); await p.fill(form + '[name=password]', 'next-password-1'); await p.fill(form + '[name=repeat]', 'next-password-1'); await p.click(form + '[type=submit]');
    await waitTitle(p, /Пароль изменён/);
    const text = await modalText(p);
    check('пароль изменён; сказано про другие устройства; текущий пароль ушёл на сервер вместе с новым', /На других устройствах нужно будет войти заново/.test(text) && puts() === 1 && await p.evaluate(id => user?.id === id, who.id), text);
    check('сеанс на другом устройстве закрыт, этот — остался', Number(one(`select count(*) from auth.sessions where id = ${S.q(JSON.parse(Buffer.from(far.access_token.split('.')[1], 'base64url')).session_id)}`)) === 0 && sessions(who) === 1, sessions(who));
    check('старый пароль больше не подходит, новый — подходит', one(`select (encrypted_password = extensions.crypt(${S.q(PASS)}, encrypted_password))::text || ',' || (encrypted_password = extensions.crypt('next-password-1', encrypted_password))::text from auth.users where id = ${S.q(who.id)}`) === 'false,true');
    // п. 575: уведомление о смене пароля и «Вернуть доступ».
    drain();
    const notice = one(`select title || ' | ' || body from public.notifications where recipient_id = ${S.q(who.id)} and title like 'Безопасность:%' order by created_at desc limit 1`);
    check('пришло уведомление «пароль изменён … Это не ты?»', /^Безопасность: пароль изменён \| Пароль изменён .*Это не ты\?.*Вернуть доступ/.test(notice), notice);
    const other = S.login(who);
    await p.evaluate(() => { closeModal(); return refreshAll(); });
    await p.evaluate(() => openNotificationsV36());
    await p.waitForSelector('[data-action="sec-open"][data-name="restore"]', { timeout: 10000 }).catch(() => {});
    check('в уведомлении есть кнопка «Вернуть доступ»', await p.locator('[data-action="sec-open"][data-name="restore"]').count() >= 1 && /Вернуть доступ/.test(await p.locator('[data-action="sec-open"][data-name="restore"]').first().textContent()));
    await shot(p, '575-notice-390');
    await p.locator('[data-action="sec-open"][data-name="restore"]').first().click();
    await waitTitle(p, /Вернуть доступ/);
    check('окно «Вернуть доступ» объясняет, что будет сделано', /закроем вход на всех других устройствах/.test(await modalText(p)) && /ссылку для нового пароля/.test(await modalText(p)), await modalText(p));
    await shot(p, '575-restore-390');
    const sent = mail('recovery', who);
    await p.click(M + '[data-action="sec-restore"]');
    await waitTitle(p, /Проверь почту/);
    check('«Вернуть доступ»: другие сеансы закрыты, письмо для нового пароля запрошено на почту аккаунта', sessions(who) === 1 && Number(one(`select count(*) from auth.sessions where id = ${S.q(JSON.parse(Buffer.from(other.access_token.split('.')[1], 'base64url')).session_id)}`)) === 0 && mail('recovery', who) === sent + 1 && (await modalText(p)).includes(who.email) && calls(st, /AUTH POST logout\?scope=others/).length >= 2, [sessions(who), await modalText(p), calls(st, /AUTH/)]);
    // Смена почты.
    await settings(p); await p.click(M + '[data-action="sec-open"][data-name="email"]');
    await waitTitle(p, /Сменить почту/);
    const eform = M + 'form[data-action-submit="sec-email"] ', ealert = eform + '[role=alert]', next = 'moved' + n + '@test.local';
    const etry = async (address, pass) => { await p.fill(eform + '[name=email]', address); await p.fill(eform + '[name=current]', pass); await p.click(eform + '[type=submit]'); await p.waitForFunction(() => { const f = document.querySelector('#modal form[data-action-submit="sec-email"]'); return !f || !f.querySelector('[type=submit]').disabled; }, null, { timeout: 10000 }).catch(() => {}); await S.settle(p, 800, 200); return (await p.locator(ealert).count()) ? p.textContent(ealert) : ''; };
    await shot(p, '574-email-390');
    check('смена почты: неверный текущий пароль — отказ, письма не уходят', /Текущий пароль не подходит/.test(await etry(next, 'wrong-password-1')) && mail('email_change_new') === 0);
    check('смена почты: занятый адрес — отказ', /уже используется/.test(await etry(busy.email, 'next-password-1')) && mail('email_change_new') === 0, await p.textContent(ealert).catch(() => ''));
    await etry(next, 'next-password-1');
    await waitTitle(p, /Ждём подтверждения/);
    check('смена почты: письма ушли на старый и на новый адрес, окно «Ждём подтверждения»', mail('email_change_current', who) === 1 && mail('email_change_new', next) === 1 && (await modalText(p)).includes(next) && /До тех пор входи со старой почтой/.test(await modalText(p)), [S.auth.mail.slice(-2), await modalText(p)]);
    check('почта аккаунта до подтверждения прежняя', one(`select email || ',' || email_change from auth.users where id = ${S.q(who.id)}`) === who.email + ',' + next);
    await shot(p, '574-email-wait-390');
    await settings(p);
    check('в настройках строка «ждём подтверждения»', /Сменить почту\s*ждём подтверждения/.test(await p.textContent(M + '[data-action="sec-open"][data-name="email"]')), await p.textContent(M + '[data-action="sec-open"][data-name="email"]'));
    await p.click(M + '[data-action="sec-open"][data-name="email"]');
    await waitTitle(p, /Сменить почту/);
    check('в окне смены почты видно, какой адрес ждёт подтверждения', (await p.textContent(M + '[data-sec-pending]')).includes(next));
    drain();
    const asked = one(`select count(*) from public.notifications where recipient_id = ${S.q(who.id)} and title = 'Безопасность: запрошена смена почты'`);
    check('о запросе смены почты пришло уведомление', asked === '1', asked);
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
    // Вход через другой сервис: пароля и почты для входа нет — кнопок нет.
    const soc = await start({ startAs: social });
    await loaded(soc.p); await settings(soc.p);
    check('вход через другой сервис: «Сменить пароль» и «Сменить почту» не показаны', await soc.p.locator(M + '[data-action="sec-open"]').count() === 0 && await soc.p.locator(M + '[data-mfa-open-v144]').count() === 1);
    await soc.st.ctx.close();
  });

  await group('8. п. 593 — запасное устройство для кодов, удаление только с кодом, снятие защиты через поддержку', async () => {
    const who = person('spare'), staff = S.addUser('staff' + n, { moderator: true });
    const { st, p } = await start({ startAs: who });
    await loaded(p); await settings(p);
    await p.click(M + '[data-mfa-open-v144]');
    await p.waitForSelector('#mfaPanelV144[aria-busy=false]', { timeout: 15000 });
    check('«Безопасность»: защита выключена, три шага', /Сейчас выключена/.test(await p.textContent('#mfaPanelV144')) && await p.locator('.mfa-steps-v144 li').count() === 3);
    const enroll = async button => {
      await p.click(button);
      await p.waitForSelector('[data-mfa-confirm-v144]', { timeout: 15000 });
      return (await p.textContent('.mfa-secret-v144 code')).replace(/\s/g, '');
    };
    const main = await enroll('[data-mfa-enroll-v144]');
    check('показан QR-код и ключ', await p.locator('.mfa-qr-v144 svg').count() === 1 && main.length >= 16);
    /* Аудит 119, п. 825: на телефоне первой стоит кнопка приложения для кодов, на компьютере порядок прежний — сначала QR */
    const order = page => page.evaluate(() => { const at = s => { const x = document.querySelector('#mfaPanelV144 ' + s); return x ? Math.round(x.getBoundingClientRect().top) : null; }; return { app: at('[data-mfa-app]'), href: document.querySelector('[data-mfa-app]')?.href || '', qr: at('.mfa-qr-v144'), key: at('.mfa-secret-v144'), text: document.getElementById('mfaPanelV144').innerText.replace(/\s+/g, ' ') }; });
    const near = await order(p);
    check('825: на телефоне первой — «Открыть в приложении для кодов» (otpauth), ниже ключ, ещё ниже QR с подписью «для другого устройства»', near.app !== null && near.app < near.key && near.key < near.qr && near.href.startsWith('otpauth://totp/') && near.href.includes('secret=' + main) && /Открыть в приложении для кодов/.test(near.text) && /Скопировать ключ/.test(near.text) && /Если включаешь для другого устройства/.test(near.text), near);
    const face = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('[data-mfa-app]')); return [c.textDecorationLine, c.textAlign, c.justifyContent]; });
    check('825: ссылка выглядит кнопкой — без подчёркивания, по центру', face.join() === 'none,center,center', face);
    await shot(p, '825-phone-390');
    {
      const t = await start({ startAs: person('wide'), desktop: true, context: { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false } });
      await loaded(t.p); await settings(t.p); await t.p.click(M + '[data-mfa-open-v144]'); await t.p.waitForSelector('#mfaPanelV144[aria-busy=false]', { timeout: 15000 });
      await t.p.click('[data-mfa-enroll-v144]'); await t.p.waitForSelector('[data-mfa-confirm-v144]', { timeout: 15000 });
      const wide = await order(t.p);
      check('825: на компьютере кнопки приложения нет, QR выше ключа', wide.app === null && wide.qr !== null && wide.qr < wide.key, wide);
      await shot(t.p, '825-desktop-1366'); await t.st.ctx.close();
    }
    await p.fill('[data-mfa-confirm-v144] [name=code]', '000000'); await p.click('[data-mfa-confirm-v144] [type=submit]');
    await p.waitForFunction(() => (document.querySelector('[data-mfa-confirm-v144] [role=alert]')?.textContent || '').length > 0, null, { timeout: 8000 }).catch(() => {});
    check('неверный код не включает защиту', /Код не подошёл/.test(await p.textContent('[data-mfa-confirm-v144] [role=alert]')));
    await p.fill('[data-mfa-confirm-v144] [name=code]', S.totp(main)); await p.click('[data-mfa-confirm-v144] [type=submit]');
    await p.waitForSelector('.mfa-state-v144.on', { timeout: 15000 });
    let text = await p.evaluate(() => document.getElementById('mfaPanelV144').innerText.replace(/\s+/g, ' '));
    check('после включения сайт предлагает «Добавь запасное устройство»', /Добавь запасное устройство/.test(text) && await p.locator('[data-sec-spare] [data-action="sec-mfa-enroll"]').count() === 1, text);
    check('в списке одно устройство — «Основное устройство» с датой', await p.locator('.g-sec-devices li').count() === 1 && /Основное устройство добавлено \d+ .+ \d{4}/.test(text), text);
    check('памятка: потерял телефон — запасное устройство или поддержка, защита снимается через 72 часа', /Войди с запасного устройства/.test(text) && /гими@гими\.рф/.test(text) && /через 72 часа/.test(text), text);
    await shot(p, '593-panel-one-390');
    const spare = await enroll('[data-sec-spare] [data-action="sec-mfa-enroll"]');
    check('у запасного устройства свой ключ, и это объяснено', spare !== main && /У запасного устройства свой QR-код/.test(await p.textContent('#mfaPanelV144')), await p.textContent('#mfaPanelV144'));
    { const far = await order(p); check('825: запасное устройство — другой телефон: сначала QR, кнопки приложения нет', far.app === null && far.qr < far.key, far); }
    await shot(p, '593-spare-enroll-390');
    await p.fill('[data-mfa-confirm-v144] [name=code]', S.totp(spare)); await p.click('[data-mfa-confirm-v144] [type=submit]');
    await p.waitForFunction(() => document.querySelectorAll('.g-sec-devices li').length === 2, null, { timeout: 15000 }).catch(() => {});
    text = await p.evaluate(() => document.getElementById('mfaPanelV144').innerText.replace(/\s+/g, ' '));
    check('запасное устройство добавлено: в списке два, у каждого дата и «Удалить»', await p.locator('.g-sec-devices li').count() === 2 && /Запасное устройство добавлено/.test(text) && await p.locator('.g-sec-devices [data-action="sec-device-ask"]').count() === 2 && Number(one(`select count(*) from auth.mfa_factors where user_id = ${S.q(who.id)} and status = 'verified'`)) === 2, text);
    await shot(p, '593-panel-two-390');
    drain();
    check('о новом устройстве пришло уведомление', one(`select count(*) from public.notifications where recipient_id = ${S.q(who.id)} and title in ('Безопасность: включён вход с кодом', 'Безопасность: добавлено устройство для кодов')`) === '2', one(`select string_agg(title, '; ') from public.notifications where recipient_id = ${S.q(who.id)}`));
    // Вход на другом устройстве с кодом запасного.
    const second = await start();
    await signIn(second.p, who);
    await second.p.waitForSelector('#mfaGateV144', { timeout: 15000 });
    await second.p.fill('#mfaGateV144 [name=code]', S.totp(spare)); await second.p.click('#mfaGateV144 [type=submit]');
    await second.p.waitForSelector('#mfaGateV144', { state: 'detached', timeout: 15000 }).catch(() => {});
    check('при входе подходит код запасного устройства', await loaded(second.p) && await second.p.locator('#mfaGateV144').count() === 0, await second.p.evaluate(() => document.querySelector('#mfaGateV144 [role=alert]')?.textContent));
    await second.st.ctx.close();
    // Удаление устройства — только с кодом.
    await p.locator('.g-sec-devices [data-action="sec-device-ask"]').nth(1).click();
    const rform = 'form[data-action-submit="sec-device-remove"] ';
    await p.waitForSelector(rform + '[name=code]');
    await p.fill(rform + '[name=code]', '000000'); await p.click(rform + '[type=submit]');
    await p.waitForFunction(() => (document.querySelector('form[data-action-submit="sec-device-remove"] [role=alert]')?.textContent || '').length > 0, null, { timeout: 8000 }).catch(() => {});
    check('без верного кода устройство не удаляется', /Код не подошёл/.test(await p.textContent(rform + '[role=alert]')) && Number(one(`select count(*) from auth.mfa_factors where user_id = ${S.q(who.id)}`)) === 2);
    await p.fill(rform + '[name=code]', S.totp(main)); await p.click(rform + '[type=submit]');
    await p.waitForFunction(() => document.querySelectorAll('.g-sec-devices li').length === 1, null, { timeout: 15000 }).catch(() => {});
    check('с кодом запасное устройство удалено, основное осталось, защита включена', await p.locator('.g-sec-devices li').count() === 1 && one(`select string_agg(secret, ',') from auth.mfa_factors where user_id = ${S.q(who.id)} and status = 'verified'`) === main && await p.locator('.mfa-state-v144.on').count() === 1);
    // Поддержка просит снять защиту: 72 часа и уведомление с отменой.
    let refused = '';
    try { S.rpc(staff, 'gimmi_mfa_reset', { p_action: 'request', p_data: { user: who.id, note: 'модератор' } }); } catch (e) { refused = e.message; }
    check('модератору сервер отказывает: просит только владелец площадки', /только владелец площадки/.test(refused) && one('select count(*) from gimmi_access.mfa_resets') === '0', refused);
    // Владелец площадки ставит просьбу кнопкой в панели: окно показывает, что недавно меняли в аккаунте.
    one(`insert into public.hochu_owners (user_id) values (${S.q(staff.id)}) on conflict do nothing`);
    const desk = await start({ startAs: staff, context: { viewport: { width: 1280, height: 900 } } }), d = desk.p, row = `#adminControlV156 [data-c156-user="${who.id}"] `;
    await d.waitForFunction(() => !!user && profile?.id === user.id, null, { timeout: 20000 }).catch(() => {});
    await d.evaluate(() => navigate('owner'));
    await d.waitForFunction(() => typeof showControlV156 === 'function', null, { timeout: 20000 }).catch(() => {});
    await d.evaluate(() => showControlV156('users'));
    await d.waitForSelector('#adminControlV156 [data-c156-form="search"] [name=q]', { timeout: 15000 }).catch(() => {});
    await d.fill('#adminControlV156 [data-c156-form="search"] [name=q]', who.id); await d.click('#adminControlV156 [data-c156-form="search"] [type=submit]');
    await d.waitForSelector(row, { timeout: 15000 }).catch(() => {});
    await d.click(row + '.c156-more summary'); await d.click(row + '[data-c156-act="mfa-reset"]');
    await d.waitForSelector('dialog.g-ask', { timeout: 10000 }).catch(() => {});
    const asked = await d.evaluate(() => document.querySelector('dialog.g-ask')?.innerText.replace(/\s+/g, ' ') || '');
    check('панель владельца: окно «Снять вход с кодом через 72 часа?» показывает недавние события аккаунта',
      /Снять вход с кодом через 72 часа\?/.test(asked) && /За 30 дней в аккаунте: .*(включён вход с кодом|добавлено устройство для кодов)/.test(asked) && /не снимай, спроси владельца площадки/.test(asked), asked);
    await shot(d, '593-owner-ask-1280');
    await d.fill('dialog.g-ask input', 'да'); await d.click('dialog.g-ask button[value=ok]');
    /* новый аудит, п. 719: окно остаётся открытым, и дописать можно там же */
    const short = await d.evaluate(() => { const w = document.querySelector('dialog.g-ask'); return w && [w.querySelector('[role=alert]')?.textContent, w.querySelector('input').value]; });
    check('без записи о проверке просьба не ставится, окно просит дописать', one('select count(*) from gimmi_access.mfa_resets') === '0' && /Запиши, как проверил/.test(short?.[0]) && short[1] === 'да', short);
    await d.fill('dialog.g-ask input', 'письмо с почты аккаунта, три вопроса'); await d.click('dialog.g-ask button[value=ok]');
    await d.waitForFunction(() => /снимется/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
    const due = JSON.parse(one(`select coalesce((select jsonb_build_object('due_at', due_at, 'note', note, 'by', asked_by) from gimmi_access.mfa_resets where user_id = ${S.q(who.id)} and cancelled_at is null and done_at is null), '{}'::jsonb)`));
    const hours = Math.round((Date.parse(due.due_at) - Date.now()) / 36e5);
    check('владелец площадки просит снять защиту: срок — через 72 часа, запись о проверке сохранена, защита пока на месте',
      hours === 72 && due.note === 'письмо с почты аккаунта, три вопроса' && due.by === staff.id && Number(one(`select count(*) from auth.mfa_factors where user_id = ${S.q(who.id)}`)) === 1 && /Готово: вход с кодом снимется/.test(await toast(d)), due);
    await d.click(row + '[data-c156-act="mfa-reset"]'); await d.waitForSelector('dialog.g-ask', { timeout: 10000 }).catch(() => {});
    check('повторное нажатие: «Просьба уже есть» и предложение отменить', /Просьба уже есть/.test(await d.evaluate(() => document.querySelector('dialog.g-ask')?.innerText || '')));
    await d.click('dialog.g-ask button[value=cancel]');
    check('панель владельца: ошибок на странице нет', desk.st.pageErrors.length === 0, desk.st.pageErrors);
    await desk.st.ctx.close();
    drain();
    const told = one(`select title || ' | ' || body from public.notifications where recipient_id = ${S.q(who.id)} and title like '%попросили снять%'`);
    check('человеку пришло уведомление «Попросили снять защиту. Это не ты?»', /попросили снять вход с кодом \| Попросили снять защиту: поддержка отключит вход с кодом .*Это не ты\?.*Отменить/.test(told), told);
    await p.evaluate(() => { closeModal(); return refreshAll(); });
    await p.evaluate(() => openNotificationsV36());
    await p.waitForSelector('[data-action="sec-open"][data-name="resetCancel"]', { timeout: 10000 }).catch(() => {});
    check('в уведомлении кнопка «Отменить»', /Отменить/.test(await p.locator('[data-action="sec-open"][data-name="resetCancel"]').first().textContent().catch(() => '')));
    await settings(p); await p.click(M + '[data-mfa-open-v144]');
    await p.waitForSelector('#mfaPanelV144 [data-sec-reset]', { timeout: 15000 }).catch(() => {});
    text = await p.evaluate(() => document.getElementById('mfaPanelV144').innerText.replace(/\s+/g, ' '));
    check('в «Безопасности» видно, что защиту попросили снять, и когда', /Попросили снять защиту\. Поддержка отключит вход с кодом .+ Это не ты\?/.test(text), text);
    await shot(p, '593-reset-390');
    await p.click('#mfaPanelV144 [data-action="sec-reset-cancel"]');
    await p.waitForFunction(() => !document.querySelector('#mfaPanelV144 [data-sec-reset]') && document.getElementById('mfaPanelV144')?.getAttribute('aria-busy') === 'false', null, { timeout: 15000 }).catch(() => {});
    check('«Отменить»: просьба отменена, защита остаётся', one(`select count(*) filter (where cancelled_at is not null) || ',' || count(*) filter (where done_at is not null) from gimmi_access.mfa_resets where user_id = ${S.q(who.id)}`) === '1,0' && /остаётся включён/.test(await toast(p)) && Number(one(`select count(*) from auth.mfa_factors where user_id = ${S.q(who.id)}`)) === 1, await toast(p));
    // Отключение защиты целиком — тоже с кодом.
    await p.click('.mfa-off-v144 summary');
    await p.fill('[data-mfa-disable-v144] [name=code]', S.totp(main)); await p.click('[data-mfa-disable-v144] [type=submit]');
    await p.waitForSelector('.mfa-state-v144.off', { timeout: 15000 }).catch(() => {});
    check('защита отключается с кодом; после этого код при работе не нужен', Number(one(`select count(*) from auth.mfa_factors where user_id = ${S.q(who.id)}`)) === 0 && await p.locator('#mfaGateV144').count() === 0 && await p.evaluate(async () => !(await db.rpc('hochu_is_admin')).error));
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  });

  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  console.log(failed ? 'access_v164_browser: есть ошибки' : 'access_v164_browser: всё пройдено');
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error('FAIL', error); process.exit(1); });
