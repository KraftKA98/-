// ГИММИ 164.3.68 (аудит, п. 303): вход и регистрация — один модуль auth-v164.js, остальные — подписчики.
// Проверяется то, что раньше держали 11 обёрток: вкладки, причина входа, неверный пароль, согласия, пароль из утечек,
// письмо для подтверждения и черновик, запасной способ входа (телефон), подсказка при удалении аккаунта.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright'), crypto = require('crypto');
(async () => {
  const port = Number(process.env.STAND_PORT || 8979), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, who = S.addUser('au' + n), browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  const M = '#modal ', email = M + '[name=email]', password = M + '[name=password]', LEAKED = 'password12345';
  const text = (p, sel) => p.evaluate(s => document.querySelector(s)?.textContent.trim() || '', sel);
  const toastText = p => text(p, '#toast');
  const start = async options => {
    const st = await S.openBrowser(browser, { origin, ...options }), p = await st.open();
    st.ranges = 0;
    await st.ctx.route('**/functions/v1/gimi-password-range-v138', route => {
      st.ranges++;
      const hash = crypto.createHash('sha1').update(LEAKED).digest('hex').toUpperCase(), asked = route.request().postData();
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'text/plain', body: (asked === hash.slice(0, 5) ? hash.slice(5) : '0'.repeat(35)) + ':7' });
    });
    await p.waitForFunction(() => typeof db !== 'undefined' && !!db && typeof requestsReadyV138 !== 'undefined' && requestsReadyV138, null, { timeout: 20000 });
    return { st, p };
  };
  const posts = (st, path) => st.log.filter(line => String(line).includes(path)).length;
  try {
    {
      const { st, p } = await start({ context: { viewport: { width: 390, height: 844 } } });
      await p.waitForFunction(() => !!window.gimmiRoute, null, { timeout: 20000 }); // адреса экранов — файл по требованию
      const subs = await p.evaluate(() => ['auth:opened', 'auth:submit', 'auth:done'].map(k => gimmiCore.hooks.count(k)));
      check('модули входа — подписчики: после открытия 6, перед отправкой 2, после входа 3', subs.join() === '6,2,3', subs); // пятый — загрузка кода кабинета, шестой — возврат гостя в переписку; п. 898 добавляет ровно один auth:done для возврата по личной ссылке (route-v164.js)
      // Окно готово сразу, без дорисовки следующими кадрами.
      const now = await p.evaluate(() => { openAuth(); const f = document.querySelector('#modal form.auth-form-v65'); return { tabs: [...f.querySelectorAll('[role=tab]')].map(t => t.textContent + ':' + t.getAttribute('aria-selected')), title: document.querySelector('#modal h2').textContent, fresh: getComputedStyle(f.querySelector('.auth-new-v65')).display }; });
      check('окно сразу целиком: три вкладки, выбрана «Вход», регистрация скрыта', now.tabs.join() === 'Вход:true,Регистрация:false,По телефону:false' && now.title === 'Вход в ГИММИ' && now.fresh === 'none', now);
      // Глазок и ошибка под полем: до 164.3.68 они были только в неиспользуемой копии формы.
      await p.fill(email, who.email); await p.fill(password, 'wrong-password');
      const eye = p.locator(M + '.password-eye-v158'), box = await eye.boundingBox();
      await eye.click();
      check('глазок показывает пароль, площадь нажатия не меньше 44 px', await p.getAttribute(password, 'type') === 'text' && await eye.getAttribute('aria-pressed') === 'true' && box.width >= 44 && box.height >= 44, box);
      await eye.click();
      await p.click(M + 'button[value=login]');
      await p.waitForFunction(() => !document.querySelector('#modal .field-error-v158').hidden, null, { timeout: 8000 });
      const bad = await p.evaluate(() => { const i = document.querySelector('#modal [name=password]'), e = document.getElementById(i.getAttribute('aria-describedby')); return { note: e.textContent, invalid: i.getAttribute('aria-invalid'), border: getComputedStyle(i).borderColor, busy: document.querySelector('#modal form').hasAttribute('aria-busy'), off: document.querySelector('#modal button[value=login]').disabled, open: document.getElementById('overlay').classList.contains('show') }; });
      check('неверный пароль: причина под полем, поле отмечено, окно открыто, кнопка снова доступна', bad.note === 'Неверная почта или пароль' && bad.invalid === 'true' && !bad.busy && !bad.off && bad.open, bad);
      await p.type(password, '1');
      check('исправление пароля убирает ошибку', await p.evaluate(() => document.querySelector('#modal .field-error-v158').hidden && !document.querySelector('#modal [name=password]').hasAttribute('aria-invalid')));
      // Вход: Enter в поле пароля.
      await p.fill(password, 'secret-password'); await p.press(password, 'Enter');
      await p.waitForFunction(() => !!user && !document.getElementById('overlay').classList.contains('show'), null, { timeout: 15000 });
      check('вход по Enter: окно закрыто, аккаунт открыт', await p.evaluate(id => user.id === id, who.id) && /Вход в ГИММИ выполнен/.test(await toastText(p)), await toastText(p));
      check('вход: пароль в сервис проверки утечек не отправляется', st.ranges === 0, st.ranges);
      check('нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
      await st.ctx.close();
    }
    {
      // Регистрация с подтверждением почты и черновиком желания с главной.
      const { st, p } = await start({ confirmEmail: true });
      await p.evaluate(() => { localStorage.setItem('gimi_offer_return_v115', JSON.stringify({ id: '00000000-0000-4000-8000-000000000001', at: Date.now(), wait: '' })); openAuth(); });
      await p.click(M + '[data-auth-tab-v77="signup"]');
      const tab = await p.evaluate(() => { const i = document.querySelector('#modal [name=password]'), first = document.querySelector('#modal form button[type=submit]'); return { title: document.querySelector('#modal h2').textContent, min: i.minLength, auto: i.autocomplete, first: first.value, main: first.classList.contains('primary-v56'), checked: document.querySelectorAll('#modal form input:checked').length, login: getComputedStyle(document.querySelector('#modal button[value=login]')).display }; });
      check('вкладка «Регистрация»: заголовок, 10 символов, Enter создаёт аккаунт, отметки не стоят заранее', tab.title === 'Регистрация в ГИММИ' && tab.min === 10 && tab.auto === 'new-password' && tab.first === 'signup' && tab.main && tab.checked === 0 && tab.login === 'none', tab);
      check('993: на экране регистрации видны все три информационные ссылки', (await Promise.all(['posting-rules','prohibited','recommendations'].map(slug => p.locator(M + 'a[href="./' + slug + '.html"]').isVisible()))).every(Boolean));
      const mail = 'new' + n + '@example.test'; await p.fill(email, mail); await p.fill(password, LEAKED);
      const create = p.locator(M + 'button[value=signup]');
      await create.click();
      // Аудит 116, п. 651: обе пропущенные отметки выделены сразу, причина под ними, подсказки поверх кнопки нет.
      const marks = () => p.evaluate(() => { const f = document.querySelector('#modal form'), n = f.querySelector('#authConsentErrorV165'), b = f.querySelector('button[value=signup]').getBoundingClientRect(), hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return { red: [...f.querySelectorAll('input[type=checkbox][aria-invalid=true]')].map(x => x.name).join(), note: n.hidden ? '' : n.textContent, focus: document.activeElement.name, free: b.bottom <= innerHeight ? !!hit?.closest('button[value=signup]') : true, toast: document.querySelector('.toast.show')?.textContent || '' }; });
      let seen = await marks();
      check('651: без согласий регистрации нет, выделены обе отметки, причина под ними, кнопка не закрыта', seen.red === 'consent_terms,consent' && /Поставь обе/.test(seen.note) && seen.focus === 'consent_terms' && seen.free && !/соглашение|согласие/i.test(seen.toast) && posts(st, '/auth/v1/signup') === 0, seen);
      await p.check(M + '[name=consent_terms]'); seen = await marks();
      check('651: поставил одну — выделена только вторая, названа она', seen.red === 'consent' && /Отметь согласие/.test(seen.note), seen);
      await create.click(); seen = await marks();
      check('затем — согласие на обработку данных', seen.red === 'consent' && seen.focus === 'consent' && posts(st, '/auth/v1/signup') === 0, seen);
      await p.check(M + '[name=consent]'); await create.click();
      await p.waitForFunction(() => /утечк/.test(document.querySelector('#modal .field-error-v158')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
      check('пароль из утечек не принят, причина под полем, запрос проверки один', /встречался в утечках/.test(await text(p, M + '.field-error-v158')) && st.ranges === 1 && posts(st, '/auth/v1/signup') === 0, { note: await text(p, M + '.field-error-v158'), ranges: st.ranges });
      const sent = p.waitForRequest(r => r.url().includes('/auth/v1/signup'), { timeout: 8000 });
      await p.fill(password, 'secret-password-' + n); await create.click();
      const body = JSON.parse((await sent).postData());
      check('регистрация: в запросе — почта, документы согласия', body.email === mail && body.data.gimmi_consent.docs.join() === 'terms,rules,consent,privacy' && body.data.gimmi_consent.source === 'email', body.data);
      const notices = Object.fromEntries(require('../../docs-src/docs.json').docs.filter(d => ['posting-rules','prohibited','recommendations'].includes(d.slug)).map(d => [d.slug,d.revision]));
      check('993: форма передала именно показанные редакции ссылок', JSON.stringify(body.data.gimmi_consent.notices) === JSON.stringify(notices), body.data.gimmi_consent.notices);
      await p.waitForFunction(() => /Подтверди почту/.test(document.querySelector('#modal h2')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
      check('ждём письмо: окно «Подтверди почту» с возвратом в карточку', /вернём тебя в карточку желания/.test(await text(p, '#modal')), await text(p, '#modal'));
      check('возврат привязан к этой почте (сохранён её отпечаток, не адрес)', await p.evaluate(m => { const v = localStorage.getItem('gimi_offer_return_v115') || ''; return /^[0-9a-f]{64}$/.test(JSON.parse(v).wait) && !v.includes(m); }, mail));
      // Удаление аккаунта без пароля: окно входа напоминает о нём и позволяет отменить.
      await p.evaluate(() => deletionLoadV164()); // аудит 119, п. 819: файл по требованию
      await p.evaluate(() => { closeModal(); sessionStorage.setItem('gimi_delete_intent_v133', JSON.stringify({ id: '00000000-0000-4000-8000-000000000002', owner: '00000000-0000-4000-8000-000000000003', token: 'a'.repeat(64), expires_at: new Date(Date.now() + 6e5).toISOString() })); openAuth(); });
      check('подтверждение удаления: пояснение в окне входа', /Сам вход ничего не удаляет/.test(await text(p, '#modal')));
      await p.click(M + '[data-delete-cancel-v133]');
      check('удаление отменяется из окна входа', await p.evaluate(() => !sessionStorage.getItem('gimi_delete_intent_v133') && !document.getElementById('overlay').classList.contains('show')));
      // Не подключённый VK ID виден только на регистрации и не запускает OAuth.
      await p.evaluate(() => openAuth());
      check('VK ID: на вкладке входа заглушка скрыта', !await p.locator('#modal [data-vk-soon]').isVisible());
      await p.click('#modal [data-auth-tab-v77=signup]');
      check('VK ID: на регистрации кнопка видна, неактивна', await p.locator('#modal [data-vk-soon]').isVisible() && await p.locator('#modal [data-vk-soon]').isDisabled());
      await p.evaluate(() => closeModal());
      // Другой способ входа подключается подписчиком и только когда настроен (VK ID сейчас выключен).
      const vk = await p.evaluate(async () => { const loaded = () => !!window.gimmiSocial, row = () => document.querySelectorAll('#modal .auth-new-v65, #modal .social-auth-v73 [data-social-v73="vk"]').length, id = HOCHU_CONFIG.vkAppId; openAuth(); await new Promise(r => setTimeout(r, 300)); const off = row(), idle = loaded(); HOCHU_CONFIG.vkAppId = '1'; openAuth(); for (let i = 0; i < 50 && row() < 2; i++) await new Promise(r => setTimeout(r, 100)); const on = row(); HOCHU_CONFIG.vkAppId = id; closeModal(); return [off, on, idle]; });
      check('кнопка VK ID — только при настройке; без неё код входа не скачивается', vk.join() === '1,2,false', vk);
      // 164.3.88 (п. 251): Яндекс ID — та же кнопка и тот же возврат; без согласий вход не начинается.
      await p.evaluate(() => { HOCHU_CONFIG.yandexAppId = 'app'; openAuth(); });
      let away = null; await p.route('https://oauth.yandex.ru/**', route => { away = new URL(route.request().url()); return route.fulfill({ status: 204 }); });
      await p.click('#modal [data-social-v73="yandex"]'); await S.settle(p);
      check('Яндекс ID: без отметок согласия вход не начинается', away === null && await p.locator('#modal [data-social-v73]').count() === 1);
      await p.evaluate(() => document.querySelectorAll('#modal [name=consent_terms], #modal [name=consent]').forEach(x => { x.checked = true; }));
      await p.click('#modal [data-social-v73="yandex"]'); await p.waitForFunction(() => sessionStorage.getItem('gimi-vk-login-v73')); await S.settle(p);
      const saved = await p.evaluate(() => JSON.parse(sessionStorage.getItem('gimi-vk-login-v73')));
      check('Яндекс ID: переход с PKCE и своей меткой', away?.searchParams.get('client_id') === 'app' && away.searchParams.get('code_challenge_method') === 'S256' && away.searchParams.get('state') === saved.state && saved.provider === 'yandex', String(away));
      await p.evaluate(() => { HOCHU_CONFIG.yandexAppId = ''; sessionStorage.removeItem('gimi-vk-login-v73'); closeModal(); });
      { // Возврат из Яндекса: код уходит на сервер вместе с проверочным словом, из адреса убирается; чужая метка — отказ.
        const q = await p.context().newPage(), sent = [];
        await q.addInitScript(() => {
          let cfg; Object.defineProperty(window, 'HOCHU_CONFIG', { configurable: true, get: () => cfg, set: v => { cfg = { ...v, yandexAppId: 'app' }; } });
          if (/state=mine/.test(location.search)) sessionStorage.setItem('gimi-vk-login-v73', JSON.stringify({ provider: 'yandex', verifier: 'слово', state: 'mine', at: Date.now() }));
        });
        await q.route('**/functions/v1/gimi-social-login-v73', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ status: 401, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":"ya_exchange_failed"}' }); });
        const said = q.waitForFunction(() => /Яндекс не подтвердил вход/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
        await q.goto(new URL('/?code=k1&state=mine', p.url()).href, { waitUntil: 'load' });
        check('возврат из Яндекса: отказ объяснён словами', await said.then(() => true, () => false));
        check('возврат из Яндекса: код и проверочное слово — только на сервер, адрес чист', sent.length === 1 && sent[0].provider === 'yandex' && sent[0].data.code === 'k1' && sent[0].data.code_verifier === 'слово' && !/code=|state=/.test(q.url()), { sent, url: q.url() });
        const strange = q.waitForFunction(() => /Вход не завершён/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 15000 });
        await q.goto(new URL('/?code=k2&state=other', p.url()).href, { waitUntil: 'load' });
        check('возврат с чужой меткой: вход не начинается', await strange.then(() => true, () => false) && sent.length === 1);
        await q.close();
      }
      // «Не помню пароль» и закрытие по Escape.
      await p.evaluate(() => openAuth()); await p.keyboard.press('Escape');
      check('Escape закрывает окно входа', await p.evaluate(() => !document.getElementById('overlay').classList.contains('show')));
      await p.evaluate(() => openAuth()); await p.click(M + '.auth-forgot-v65');
      check('«Не помню пароль» открывает восстановление', /^Восстановление пароля/.test(await text(p, '#modal h2')) && !(await p.locator(M + '.auth-form-v65').count()), await text(p, '#modal h2'));
      check('нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
      await st.ctx.close();
    }
    {
      // 993: настоящая для стенда регистрация запускает INSERT-триггер согласий. Новая форма не показывает «обновили».
      const mail = 'a66docs-' + n + '@example.test';
      const first = await start({ realAuth: true, context: { viewport: { width: 390, height: 844 } } });
      const p = first.p;
      await p.evaluate(() => openAuth());
      await p.click(M + '[data-auth-tab-v77="signup"]');
      await p.fill(email, mail); await p.fill(password, 'secret-password-' + n);
      for (const name of ['consent_terms','consent']) await p.check(M + '[name="' + name + '"]');
      await p.click(M + 'button[value=signup]');
      await p.waitForFunction(mail => user?.email === mail && profile?.id === user.id && requestsReadyV138, mail, { timeout: 30000 });
      await S.settle(p, 5000, 1500);
      const newcomer = S.people[mail.split('@')[0]];
      check('993: после регистрации полоса не появляется, три информационных документа в журнале',
        await p.locator('[data-consent-bar-v157]').count() === 0 &&
        S.admin(`select count(*) from gimmi_v157_private.consents where user_id=${S.q(newcomer.id)} and doc in ('posting-rules','prohibited','recommendations') and kind='notified'`) === '3');
      await first.st.ctx.close();
      const revision = S.admin("select revision from gimmi_v157_private.doc_revisions where doc='prohibited'");
      S.admin("update gimmi_v157_private.doc_revisions set revision=revision+1 where doc='prohibited'");
      try {
        const second = await start({realAuth:true,startAs:newcomer,context:{viewport:{width:390,height:844}}});
        const strip = second.p.locator('[data-consent-bar-v157]');
        await strip.waitFor({timeout:15000});
        check('993: после новой редакции появляется только её уведомление', /Запрещённый контент/.test(await strip.innerText()) && !(await strip.innerText()).includes('Правила размещения'));
        await second.st.ctx.close();
      } finally { S.admin(`update gimmi_v157_private.doc_revisions set revision=${S.q(revision)} where doc='prohibited'`); }
    }
  } finally { await browser.close(); server.close(); }
  console.log(failed ? 'auth_v164: не пройдено ' + failed : 'auth_v164: всё пройдено'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
