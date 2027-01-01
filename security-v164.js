/* ГИММИ (новый аудит, пп. 557, 572, 574, 575, 587, 593) · Окна входа и защиты аккаунта.
   Загружается по требованию — gimmiCore.lazy('security-v164.js', () => window.gimmiSecurity): нужен только тому, кто
   регистрируется, пришёл по ссылке из письма или открыл настройки безопасности. В стартовую загрузку не входит.
     mail(email, sent, notes)  — «Проверь почту» после регистрации и при входе с неподтверждённой почтой (п. 557);
     landing(link, recovery)   — человек пришёл по ссылке из письма: чей это ключ входа и входить ли (п. 572);
     recover(), newPassword()  — «Не помню пароль» и новый пароль по ссылке (переехали из stability-v29.js);
     password(), email()       — «Сменить пароль» и «Сменить почту» в настройках (п. 574);
     exit(), left()            — «Выйти»: только здесь или на всех устройствах (п. 587); вышел без связи (п. 711);
     open()                    — «Безопасность»: вход с кодом и устройства с кодами (п. 593, переехало из mfa-v144.js);
     restore(), resetCancel()  — кнопки уведомлений о безопасности (пп. 575, 593).
   Правило нового пароля одно для регистрации, сброса и смены: не короче 10 символов и не из известных утечек.
   Адрес почты на устройстве не хранится — только его отпечаток (как в drafts-v164.js). */
(() => {
  'use strict';
  const { esc, actions, report, humanError } = gimmiCore;
  const SUPPORT = 'гими@гими.рф', DAY = 864e5, MIN = 10, WAIT = 60, KEY = 'gimmi_link_wait_v164';
  const LOST = `Потерял телефон или удалил приложение с кодами? Войди с запасного устройства. Если его нет — напиши с почты аккаунта на <b>${SUPPORT}</b>:
 после проверки защиту снимем через 72 часа и заранее предупредим в уведомлениях.`;
  const el = selector => document.querySelector('#modal ' + selector);
  const panel = () => document.getElementById('mfaPanelV144');
  const say = (form, text) => {
    const note = form?.querySelector('[role=alert]');
    if (!note) return;
    note.textContent = text || '';
    note.hidden = !text;
  };
  const mask = email => {
    const text = String(email || ''), at = text.indexOf('@');
    return at < 1 ? '' : text[0] + '***' + text.slice(at);
  };
  /* Вход через другой сервис или по телефону: пароля и почты для входа у аккаунта нет. */
  const social = () => !user?.email || /@login\.xn--c1akap\.xn--p1ai$/i.test(user.email);
  const busy = async (button, work) => {
    if (!button || button.disabled) return;
    button.disabled = true;
    try { await work(); } finally { if (button.isConnected) button.disabled = false; }
  };
  /* MIG-004: во время работ вход открыт, но пароль, почта и коды не меняются: при переезде такая правка могла бы потеряться.
     В открытой форме пишем под кнопкой, иначе — окном. */
  const WORKS = 'Идут работы. Пароль, почту и вход с кодом можно будет поменять чуть позже — войти можно как обычно.';
  const frozen = form => {
    if (!window.gimmiMaintenanceV164?.isActive()) return false;
    if (form?.isConnected && form.querySelector('[role=alert]')) say(form, WORKS);
    else modal({ title: 'Чуть позже', body: `<div class="g-sec" data-sec="works"><p>${WORKS}</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button></div>` });
    return true;
  };
  const waitOf = error => Number(String(error?.message || '').match(/after (\d+) seconds?/i)?.[1]) || 0;
  const reason = error => {
    const text = String(error?.message || ''), code = error?.code;
    if (waitOf(error)) return `Письмо уже отправлено. Следующее можно запросить через ${waitOf(error)} с.`;
    if (/current.?password/i.test(text)) return 'Текущий пароль не подходит.';
    if (code === 'same_password') return 'Новый пароль должен отличаться от старого.';
    if (code === 'email_exists') return 'Эта почта уже используется в другом аккаунте.';
    if (code === 'reauthentication_needed') return 'Для этого действия нужно войти заново: выйди и войди с паролем.';
    if (code === 'insufficient_aal' || /aal2/i.test(text)) return 'Сначала подтверди вход кодом из приложения.';
    if (code === 'session_not_found') return 'Сеанс завершён. Войди заново.';
    return humanError(error);
  };
  gimmiCore.style('security-v164', `.g-sec{display:grid;gap:10px;min-width:0}.g-sec>p,.g-sec>ol,.g-sec>h3,.g-sec>h4{margin:0}.g-sec>ol{padding-left:20px;display:grid;gap:6px}
.g-sec form{display:grid;gap:8px}.g-sec-address{font-size:18px;font-weight:750;overflow-wrap:anywhere;padding:10px 12px;border-radius:var(--g-radius-md);background:var(--g-soft)}
.g-sec-devices{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.g-sec-devices li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md)}
.g-sec .notice{display:grid;gap:8px;justify-items:start}.g-sec .notice p{margin:0}`, 'components');

  /* ── Отпечаток адреса: письмо запрашивали на этом устройстве (п. 572) ── */
  const marks = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter(item => item && Date.now() - item.at < DAY); }
    catch { return []; /* ignore: хранилище недоступно — окно просто спросит */ }
  };
  async function markOf(email) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gimmi-link:' + String(email || '').trim().toLowerCase()));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    } catch { return ''; /* ignore: без шифрования в браузере отметки нет — окно спросит */ }
  }
  async function remember(email) {
    const mark = await markOf(email);
    if (!mark) return;
    try { localStorage.setItem(KEY, JSON.stringify([{ m: mark, at: Date.now() }, ...marks().filter(item => item.m !== mark)].slice(0, 5))); }
    catch (error) { report('link_mark', 'security-v164', error); }
  }
  const requestedHere = async email => {
    const mark = email && await markOf(email);
    return !!mark && marks().some(item => item.m === mark);
  };

  /* ── «Проверь почту» (п. 557) ── */
  let mailTo = '', signedV165 = false, timer = 0;
  function countdown(seconds) {
    clearTimeout(timer);
    const until = Date.now() + seconds * 1000;
    const tick = () => {
      const button = el('[data-action="sec-resend"]');
      if (!button) return;
      const left = Math.ceil((until - Date.now()) / 1000);
      button.disabled = left > 0;
      button.textContent = left > 0 ? `Отправить ещё раз через ${left} с` : 'Отправить ещё раз';
      if (left > 0) timer = setTimeout(tick, 500);
    };
    tick();
  }
  /* Одно окно письма для регистрации и нового пароля (аудит 119, п. 824): адрес целиком — опечатка видна сразу, повтор с ожиданием. */
  function letter(kind, email, sent, lead, body, other, foot) {
    mailTo = String(email || '').trim();
    void remember(mailTo);
    modal({
      title: 'Проверь почту',
      body: `<div class="g-sec" data-sec="${kind}">
<p>${lead}</p>
<p class="g-sec-address">${esc(mailTo)}</p>
${body}
<button class="btn block" type="button" data-main-action-v51 data-action="sec-resend">Отправить ещё раз</button>
${other}
<p class="small" role="status" data-sec-status></p>
<p class="small muted">${foot}</p>
</div>`
    });
    countdown(sent ? WAIT : 0);
  }
  /* signed — человек только что сам поставил обе отметки согласия и отправил эту форму регистрации (п. 651). */
  function mail(email, sent = true, notes = [], signed = false) {
    signedV165 = signed;
    letter('mail', email, sent, sent
      ? 'Подтверди почту: мы отправили письмо со ссылкой на адрес'
      : 'Почта ещё не подтверждена. Письмо со ссылкой мы отправляли на адрес', `<p>Открой письмо и перейди по ссылке — после этого ты войдёшь в ГИММИ.</p>
${notes.join('')}`, '<button class="btn ghost block" type="button" data-action="sec-other-mail">Указать другой адрес</button>', `Письма нет? Загляни в «Спам». Если ты уже регистрировался с этой почтой, письмо не придёт:
<button type="button" class="mini-link" data-action="sec-login">войди</button> или
<button type="button" class="mini-link" data-action="auth-forgot">восстанови пароль</button>.`);
  }
  actions.on('sec-resend', async button => {
    if (button.disabled) return;
    button.disabled = true;
    let wait = WAIT, text = 'Отправили ещё раз. Письмо приходит за пару минут.';
    try {
      const { error } = el('[data-sec="recover-sent"]') ? await askRecovery(mailTo) : await db.auth.resend({ type: 'signup', email: mailTo });
      if (error) throw error;
    } catch (error) {
      wait = waitOf(error);
      text = reason(error);
    }
    const status = el('[data-sec-status]');
    if (status) status.textContent = text;
    countdown(wait);
  });
  actions.on('sec-other-mail', () => {
    openAuth();
    el('[data-auth-tab-v77="signup"]')?.click();
    const field = el('[name=email]');
    if (!field) return;
    /* Аудит 116, п. 651: прежний адрес на месте, курсор в конце; пароль — снова; отметки — только те, что человек сам поставил. */
    field.value = mailTo;
    if (signedV165) for (const name of ['consent_terms', 'consent']) el(`[name=${name}]`).checked = true;
    field.focus();
  });
  actions.on('sec-login', () => {
    const keep = el('[data-sec="mail"], [data-sec="recover-sent"]') ? mailTo : '';
    openAuth();
    const field = el('[name=email]');
    if (field && keep) {
      field.value = keep;
      el('[name=password]')?.focus();
    }
  });
  actions.on('sec-close', () => closeModal());

  /* ── Ссылка из письма устарела: новая — того же вида, а не всегда «сменить пароль» (п. 557) ── */
  function stale(recovery) {
    const inside = !!user && !recovery;
    modal({
      title: 'Ссылка устарела',
      body: `<div class="g-sec" data-sec="stale"><p>Эта ссылка из письма уже использована или её срок вышел.</p>${inside
        ? `<p>Ты уже в аккаунте — делать ничего не нужно. Если ты менял почту, запроси смену ещё раз в настройках.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button>`
        : `<p>${recovery ? 'Введи почту — пришлём новую ссылку для смены пароля.' : 'Введи почту, с которой регистрировался, — пришлём новое письмо для подтверждения.'}</p>
<form data-action-submit="sec-fresh" data-kind="${recovery ? 'recovery' : 'signup'}">
<label class="fieldlabel" for="secFreshMailV164">Электронная почта</label>
<input class="field" id="secFreshMailV164" name="email" type="email" required autocomplete="email" inputmode="email" maxlength="254" placeholder="name@example.ru">
<p class="field-error-v158" role="alert" hidden></p>
<button class="btn block" type="submit">Прислать новую</button></form>
<button class="btn ghost block" type="button" data-action="sec-login">Войти с паролем</button>`}</div>`
    });
  }
  actions.on('sec-fresh', (form, event) => {
    event.preventDefault();
    const email = String(new FormData(form).get('email') || '').trim();
    if (!email) return;
    return busy(form.querySelector('[type=submit]'), async () => {
      if (form.dataset.kind === 'recovery') return sendRecovery(email, form);
      const { error } = await db.auth.resend({ type: 'signup', email });
      if (error) return say(form, reason(error));
      mail(email, true);
    });
  });

  /* ── Восстановление пароля ── */
  function recover(email = '') {
    if (!db) return toast('Подключение недоступно');
    if (!email && el('[data-sec="mail"]')) email = mailTo;
    modal({
      title: 'Восстановление пароля',
      body: `<div class="g-sec" data-sec="recover"><p class="small muted">Введи почту, указанную при регистрации, — пришлём ссылку для нового пароля.</p>
<form data-action-submit="sec-recover">
<label class="fieldlabel" for="secRecoverMailV164">Электронная почта</label>
<input class="field" id="secRecoverMailV164" name="email" type="email" autocomplete="email" inputmode="email" maxlength="254" required value="${esc(email)}">
<p class="field-error-v158" role="alert" hidden></p>${gimmiCore.pdNote()}
<button class="btn block" type="submit">Отправить письмо</button></form></div>`
    });
  }
  function askRecovery(email) {
    const url = new URL(location.href);
    url.search = '?recovery=1';
    url.hash = '';
    return db.auth.resetPasswordForEmail(email, { redirectTo: url.href });
  }
  async function sendRecovery(email, form) {
    if (frozen(form)) return;
    const stamp = accountStampV29(), { error } = await askRecovery(email);
    if (!accountCurrentV29(stamp)) return;
    if (error) {
      const text = waitOf(error) ? reason(error) : 'Не удалось отправить письмо. Попробуй позже: возможно, действует ограничение частоты запросов.';
      return form?.isConnected ? say(form, text) : toast(text);
    }
    letter('recover-sent', user ? user.email : email, true, user
      ? 'Мы отправили ссылку для нового пароля на твою почту'
      : 'Если аккаунт с такой почтой есть, придёт письмо со ссылкой для смены пароля. Адрес', '<p>Открой письмо и перейди по ссылке. Она действует ограниченное время.</p>',
      user ? '<button class="btn ghost block" type="button" data-action="sec-close">Понятно</button>'
        : '<button class="btn ghost block" type="button" data-action="sec-recover-mail">Изменить адрес</button>',
      `Письма нет? Загляни в «Спам».${user ? '' : ' Вспомнил пароль — <button type="button" class="mini-link" data-action="sec-login">вернуться ко входу</button>.'}`);
  }
  actions.on('sec-recover-mail', () => {
    recover(mailTo);
    el('[name=email]')?.focus();
  });
  actions.on('sec-recover', (form, event) => {
    event.preventDefault();
    const email = String(new FormData(form).get('email') || '').trim();
    if (email) return busy(form.querySelector('[type=submit]'), () => sendRecovery(email, form));
  });

  /* ── Новый пароль: одно правило для сброса и смены ── */
  const passwordFields = () => `<label class="fieldlabel" for="secNewPassV164">Новый пароль — не короче ${MIN} символов</label>
<input class="field" id="secNewPassV164" type="password" name="password" minlength="${MIN}" maxlength="128" autocomplete="new-password" required>
<label class="fieldlabel" for="secRepeatPassV164">Повтори новый пароль</label>
<input class="field" id="secRepeatPassV164" type="password" name="repeat" minlength="${MIN}" maxlength="128" autocomplete="new-password" required>`;
  async function passwordProblem(form) {
    const next = form.elements.password.value;
    if (next.length < MIN || next.length > 128) return `Пароль должен быть не короче ${MIN} символов.`;
    if (next !== form.elements.repeat.value) return 'Пароли не совпадают — введи новый пароль ещё раз.';
    return passwordWarningV138(next);
  }
  /* Закрыть входы на остальных устройствах. Смена пароля делает это и сама; здесь — чтобы сработало наверняка и сразу. */
  async function others() {
    try {
      const { error } = await db.auth.signOut({ scope: 'others' });
      if (error) throw error;
      return true;
    } catch (error) {
      report('signout_others', 'security-v164', error);
      return false;
    }
  }
  const changed = () => modal({
    title: 'Пароль изменён',
    body: `<div class="g-sec" data-sec="password-done"><p>Новый пароль сохранён. На других устройствах нужно будет войти заново — уже с новым паролем.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Готово</button></div>`
  });
  function newPassword() {
    if (!user || recoverySessionV29 !== accountStampV29()) return stale(true);
    if (frozen()) return;
    modal({
      title: 'Новый пароль',
      body: `<div class="g-sec" data-sec="new-password"><form data-action-submit="sec-new-password">${passwordFields()}
<p class="field-error-v158" role="alert" hidden></p>
<button class="btn block" type="submit">Сохранить новый пароль</button></form>
<p class="small muted">После смены пароля на других устройствах нужно будет войти заново.</p></div>`
    });
  }
  actions.on('sec-new-password', (form, event) => {
    event.preventDefault();
    if (frozen(form)) return;
    return busy(form.querySelector('[type=submit]'), async () => {
      const stamp = accountStampV29(), next = form.elements.password.value;
      if (!user || recoverySessionV29 !== stamp) return say(form, 'Открой действующую ссылку из письма.');
      const problem = await passwordProblem(form);
      if (!accountCurrentV29(stamp) || recoverySessionV29 !== stamp || !form.isConnected) return;
      if (problem) return say(form, problem);
      if (form.elements.password.value !== next) return say(form, 'Проверь введённый пароль и повтори попытку.');
      const { error } = await db.auth.updateUser({ password: next });
      if (!accountCurrentV29(stamp) || !form.isConnected) return;
      if (error) {
        return say(form, ['same_password', 'weak_password'].includes(error.code) ? reason(error)
          : 'Не удалось изменить пароль. Проверь срок действия ссылки и требования к паролю.');
      }
      recoverySessionV29 = null;
      const clean = new URL(location.href);
      clean.searchParams.delete('recovery');
      clean.hash = '';
      history.replaceState(history.state, '', clean);
      await others();
      if (accountCurrentV29(stamp)) changed();
    });
  });

  /* ── Ссылка из письма (п. 572): ключ уже убран из адреса (stability-v29.js); здесь — чей он и входить ли ── */
  const claimsOf = token => {
    try {
      const raw = atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, ch => ch.charCodeAt(0)))) || {};
    } catch { return {}; /* ignore: это не ключ входа — покажем «Ссылка устарела» */ }
  };
  let asked = null;
  /* п. 716: ссылка плоха, только если так ответил сервер (4xx). Обрыв, тайм-аут и сбой сервера о ссылке ничего не говорят. */
  const refused = error => error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status);
  function unsure(link, back) {
    asked = { link, back }; // ключ живёт только в памяти страницы: ни в адресе, ни на устройстве его нет
    modal({
      title: 'Не получилось проверить ссылку',
      body: `<div class="g-sec" data-sec="link-again"><p>Сервер не ответил — возможно, пропала связь. Новое письмо пока не нужно.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-link-go">Повторить</button>
<p class="small muted">Не закрывай страницу: повторить можно только здесь.</p></div>`
    });
  }
  const again = () => modal({ title: 'Проверяем ссылку', body: '<div class="loader" role="status" data-sec="link-wait">Связь прервалась — пробуем ещё раз…</div>' });
  async function enter(link, back) {
    const check = async () => (await db.auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token })).error;
    let error = await check();
    if (error && !refused(error)) {
      again();
      await new Promise(resolve => setTimeout(resolve, 1500));
      error = await check();
      if (!error && el('[data-sec=link-wait]')) closeModal();
    }
    if (error) return refused(error) ? stale(back) : unsure(link, back);
    if (back) {
      recoverySessionV29 = accountStampV29();
      return newPassword();
    }
    toast(link.type === 'email_change' ? 'Почта подтверждена' : 'Вход в ГИММИ выполнен');
  }
  async function landing(link, recovery) {
    if (!link) return newPassword(); // «?recovery=1» без ключа: страницу открыли повторно
    const back = recovery || link.type === 'recovery';
    if (link.message && !link.access_token && !link.error_code) {
      return modal({
        title: 'Почти готово',
        body: `<div class="g-sec" data-sec="link-half"><p>Ссылка принята. Чтобы почта изменилась, открой ссылку и из второго письма — оно пришло на другой адрес.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button></div>`
      });
    }
    if (link.error || link.error_code || !link.access_token || !link.refresh_token) return stale(back);
    const who = claimsOf(link.access_token);
    if (!who.sub) return stale(back);
    const { data } = await db.auth.getSession(), now = data?.session?.user || null;
    /* Сохранённый на устройстве вход страница узнаёт событием; дожидаемся его, чтобы оно не закрыло наше окно. */
    for (let i = 0; i < 40 && (user?.id || null) !== (now?.id || null); i++) await new Promise(resolve => setTimeout(resolve, 50));
    /* Тот же аккаунт или письмо только что запрашивали здесь — входим без вопроса. */
    if (now?.id === who.sub || (!now && await requestedHere(who.email))) return enter(link, back);
    asked = { link, back };
    const other = esc(mask(who.email) || 'без почты');
    modal({
      title: now ? 'Ссылка открывает другой аккаунт' : 'Ссылка открывает аккаунт',
      body: `<div class="g-sec" data-sec="link">${now
        ? `<p>Сейчас на этом устройстве открыт аккаунт <b>${esc(mask(now.email) || 'без почты')}</b>.</p>
<p>Ссылка из письма входит в другой: <b>${other}</b>.</p>
<p class="small muted">Если ты не просил такое письмо, останься в своём аккаунте: всё, что ты сделаешь после перехода, попадёт в чужой.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-link-stay">Остаться в своём</button>
<button class="btn ghost block" type="button" data-action="sec-link-go">Перейти</button>`
        : `<p>Ссылка из письма входит в аккаунт <b>${other}</b>.</p>
<p class="small muted">Письмо с этой ссылкой запрашивали не на этом устройстве. Если его просил не ты — не входи: всё, что ты сделаешь на сайте, останется в чужом аккаунте.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-link-go">Войти в этот аккаунт</button>
<button class="btn ghost block" type="button" data-action="sec-link-stay">Не входить</button>`}</div>`
    });
  }
  actions.on('sec-link-go', button => busy(button, async () => {
    const wait = asked;
    asked = null;
    if (!wait) return;
    closeModal();
    await enter(wait.link, wait.back);
  }));
  actions.on('sec-link-stay', () => {
    const wait = asked;
    asked = null;
    closeModal();
    toast('Ссылка не использована');
    /* Сеанс из ссылки не нужен — закрываем его на сервере, чтобы ключ из письма больше не работал. */
    if (wait) db.auth.admin.signOut(wait.link.access_token, 'local').catch(error => report('link_drop', 'security-v164', error));
  });

  /* ── «Выйти»: только здесь или на всех устройствах (п. 587) ── */
  function exit() {
    if (!user) return;
    modal({
      title: 'Выйти из аккаунта',
      body: `<div class="g-sec" data-sec="exit"><p>Где выйти?</p>
<label class="growth-check"><input type="checkbox" data-sec-wipe> Это чужое устройство — стереть черновики и избранное</label>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-exit" data-scope="local">Только здесь</button>
<p class="small muted">На других устройствах ты останешься в аккаунте.</p>
<button class="btn ghost block" type="button" data-action="sec-exit" data-scope="global">На всех устройствах</button>
<p class="small muted">Закроем вход везде: в телефоне, на компьютере, в других браузерах. Сработает сразу.</p></div>`
    });
  }
  /* Чужое устройство: стираем всё, где есть номер этого аккаунта, и то, что начато здесь до входа. */
  async function wipe(actor) {
    const own = text => text.includes(actor) || /(?:favorites_|_)guest/.test(text);
    try {
      for (const store of [localStorage, sessionStorage])
        for (const key of Object.keys(store)) if (own(key) || (store.getItem(key) || '').includes(actor)) store.removeItem(key);
      await gimmiDrafts.forgetAccount(actor);
      await gimmiDrafts.forgetAccount('guest');
      toast('Ты вышел. Черновики и избранное с этого устройства стёрты');
    } catch (error) {
      report('exit_wipe', 'security-v164', error);
      toast('Ты вышел, но стереть всё не удалось. Очисти данные сайта в настройках браузера.');
    }
  }
  /* п. 711: сервер не ответил, но ключа входа на устройстве уже нет — это выход, а не «ошибка выхода». */
  const left = () => modal({
    title: 'Ты вышел на этом устройстве',
    body: `<div class="g-sec" data-sec="left"><p>Личных данных здесь больше нет.</p>
<p class="small muted">Связи с сервером не было, поэтому закрыть вход на сервере не удалось. Если беспокоишься — выйди на всех устройствах, когда появится интернет.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button></div>`
  });
  actions.on('sec-exit', button => busy(button, async () => {
    const scope = button.dataset.scope === 'global' ? 'global' : 'local',
      gone = button.closest('.g-sec').querySelector('[data-sec-wipe]').checked && user.id;
    closeModal();
    await signOut(scope);
    if (gone && !user) await wipe(gone);
  }));

  /* ── «Сменить пароль» и «Сменить почту» (п. 574) ── */
  /* Текущий пароль проверяет сервер (не больше пяти ошибок за 15 минут): одного открытого сеанса для смены мало. */
  async function currentOk(form) {
    const ok = await gimmiCore.rpc('gimmi_password_check', { p_password: form.elements.current.value }, { retry: 0, module: 'security-v164' });
    if (ok !== true) say(form, 'Текущий пароль не подходит.');
    return ok === true;
  }
  const noPassword = title => modal({
    title,
    body: `<div class="g-sec" data-sec="no-password"><p>Ты входишь через другой сервис или по номеру телефона — пароля и почты для входа у этого аккаунта нет.</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button></div>`
  });
  function password() {
    if (!requireAuth() || frozen()) return;
    if (social()) return noPassword('Сменить пароль');
    modal({
      title: 'Сменить пароль',
      body: `<div class="g-sec" data-sec="password"><form data-action-submit="sec-password">
<label class="fieldlabel" for="secCurrentPassV164">Текущий пароль</label>
<input class="field" id="secCurrentPassV164" type="password" name="current" maxlength="128" autocomplete="current-password" required>
${passwordFields()}
<p class="field-error-v158" role="alert" hidden></p>
<button class="btn block" type="submit">Сменить пароль</button></form>
<p class="small muted">После смены пароля на других устройствах нужно будет войти заново.</p>
<button class="mini-link" type="button" data-action="sec-forgot-own">Не помню текущий пароль</button></div>`
    });
  }
  actions.on('sec-password', (form, event) => {
    event.preventDefault();
    if (frozen(form)) return;
    return busy(form.querySelector('[type=submit]'), async () => {
      const stamp = accountStampV29(), current = form.elements.current.value, next = form.elements.password.value;
      say(form, '');
      try {
        if (next === current) return say(form, 'Новый пароль должен отличаться от текущего.');
        const problem = await passwordProblem(form);
        if (problem) return say(form, problem);
        if (!(await currentOk(form)) || !accountCurrentV29(stamp) || !form.isConnected || form.elements.password.value !== next) return;
        const { error } = await db.auth.updateUser({ password: next, current_password: current });
        if (error) throw error;
        await others();
        if (accountCurrentV29(stamp)) changed();
      } catch (error) {
        if (form.isConnected) say(form, reason(error));
      }
    });
  });
  actions.on('sec-forgot-own', button => busy(button, () => sendRecovery(user.email, null)));
  function email() {
    if (!requireAuth() || frozen()) return;
    if (social()) return noPassword('Сменить почту');
    modal({
      title: 'Сменить почту',
      body: `<div class="g-sec" data-sec="email"><p>Сейчас: <b>${esc(user.email)}</b></p>
${user.new_email ? `<p class="notice" data-sec-pending>Ждём подтверждения: <b>${esc(user.new_email)}</b>. Открой ссылки из писем — на старом и на новом адресе.</p>` : ''}
<form data-action-submit="sec-email">
<label class="fieldlabel" for="secNewMailV164">Новая почта</label>
<input class="field" id="secNewMailV164" name="email" type="email" autocomplete="email" inputmode="email" maxlength="254" required placeholder="name@example.ru">
<label class="fieldlabel" for="secMailPassV164">Текущий пароль</label>
<input class="field" id="secMailPassV164" type="password" name="current" maxlength="128" autocomplete="current-password" required>
<p class="field-error-v158" role="alert" hidden></p>
<button class="btn block" type="submit">Сменить почту</button></form>
<p class="small muted">Мы отправим письма на старый и на новый адрес. Почта изменится, когда ты подтвердишь её по ссылкам из писем; до этого входи со старой.</p></div>`
    });
  }
  actions.on('sec-email', (form, event) => {
    event.preventDefault();
    if (frozen(form)) return;
    return busy(form.querySelector('[type=submit]'), async () => {
      const stamp = accountStampV29(), next = String(form.elements.email.value || '').trim().toLowerCase();
      const same = gimmiCore.same(); // новый аудит, п. 533: опоздавший ответ не закрывает то, что человек открыл за это время
      say(form, '');
      try {
        if (next === String(user.email || '').toLowerCase()) return say(form, 'Это и есть твоя нынешняя почта.');
        if (!(await currentOk(form)) || !accountCurrentV29(stamp) || !form.isConnected) return;
        const back = new URL(location.href);
        back.search = '';
        back.hash = '';
        const { data, error } = await db.auth.updateUser({ email: next }, { emailRedirectTo: back.href });
        if (error) throw error;
        void remember(next);
        const waiting = !!data?.user?.new_email;
        if (!same()) return void (accountCurrentV29(stamp) && toast(waiting ? 'Письма для смены почты отправлены' : 'Почта изменена'));
        modal({
          title: waiting ? 'Ждём подтверждения' : 'Почта изменена',
          body: `<div class="g-sec" data-sec="email-sent"><p>${waiting
            ? `Мы отправили письма на старый адрес и на <b>${esc(next)}</b>. Открой ссылки в обоих письмах — после этого почта изменится. До тех пор входи со старой почтой.`
            : `Теперь для входа используется <b>${esc(next)}</b>.`}</p>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-close">Понятно</button></div>`
        });
      } catch (error) {
        if (form.isConnected) say(form, reason(error));
      }
    });
  });

  /* ── «Безопасность»: вход с кодом и устройства с кодами (п. 593) ── */
  const codeOf = form => String(new FormData(form).get('code') || '').replace(/\D/g, '');
  const codeField = label => `<label class="fieldset"><span class="fieldlabel">${label}</span>
<input class="field mfa-code-v144" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" placeholder="000000" required></label>
<p role="alert" class="small mfa-alert-v144"></p>`;
  const mfaText = error => {
    const text = String(error?.message || ''), code = error?.code;
    if (code === 'mfa_ip_address_mismatch' || /ip address/i.test(text)) return 'Во время проверки сменилась сеть. Введи код ещё раз.';
    if (code === 'mfa_challenge_expired') return 'Проверка устарела. Введи новый код.';
    if (code === 'mfa_verification_failed' || /invalid totp|invalid code/i.test(text)) return 'Код не подошёл. Проверь, что время на телефоне точное, и введи новый код.';
    if (code === 'too_many_enrolled_mfa_factors') return 'Устройств с кодами уже слишком много — сначала удали лишнее.';
    if (/rate limit|too many/i.test(text)) return 'Слишком много попыток. Подожди минуту и попробуй снова.';
    if (/mfa.*(disabled|not enabled)|enroll.*disabled/i.test(text)) return 'Вход с кодом пока не включён в настройках сервера. Напиши в поддержку.';
    return reason(error);
  };
  async function factors() {
    const { data, error } = await db.auth.mfa.listFactors();
    if (error) throw error;
    const all = (data?.all || []).filter(f => f.factor_type === 'totp').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    return { verified: all.filter(f => f.status === 'verified'), pending: all.filter(f => f.status !== 'verified') };
  }
  /* Код подходит с любого из устройств: проверяем по очереди. null — код принят. */
  async function verifyAny(list, code) {
    let last = null;
    for (const factor of list) {
      let result;
      // Запрос проверки и сам код уходят двумя обращениями. В мобильной сети адрес между ними может смениться — повторяем.
      for (let attempt = 0; attempt < 4; attempt++) {
        result = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
        if (result.error?.code !== 'mfa_ip_address_mismatch') break;
      }
      if (!result.error) return null;
      last = result.error;
      if (last.code !== 'mfa_verification_failed' && !/invalid totp|invalid code/i.test(last.message || '')) break;
    }
    return last || new Error('У аккаунта нет устройства с кодами.');
  }
  const day = value => {
    const date = new Date(value);
    return Number.isFinite(+date) ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  };
  const when = value => new Date(value).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const deviceName = index => index ? 'Запасное устройство' + (index > 1 ? ' ' + index : '') : 'Основное устройство';
  async function resetState() {
    try { return await gimmiCore.rpc('gimmi_mfa_reset', { p_action: 'state' }, { module: 'security-v164' }); }
    catch { return null; /* ignore: ошибку уже записал gimmiCore.rpc; панель покажем без строки о просьбе */ }
  }
  const offMarkup = () => `<h3>Двухфакторная защита</h3><p class="mfa-state-v144 off">Сейчас выключена</p>
<p>С ней для входа нужен не только пароль, но и шестизначный код из приложения на твоём телефоне. Даже если пароль узнает посторонний, войти в аккаунт он не сможет.</p>
<ol class="mfa-steps-v144"><li>Установи на телефон приложение для кодов: «Яндекс Ключ», Google Authenticator или другое с поддержкой TOTP.</li>
<li>Нажми «Включить защиту» и ${matchMedia('(pointer: coarse)').matches ? 'открой ключ в этом приложении' : 'отсканируй QR-код этим приложением'}.</li><li>Введи первый код из приложения — защита включится.</li></ol>
<button type="button" class="btn block" data-main-action-v51 data-action="sec-mfa-enroll" data-mfa-enroll-v144>Включить защиту</button>
<p class="small muted">Защита необязательна. Мы особенно советуем её проверенным продавцам.</p>`;
  const onMarkup = (list, reset) => `<h3>Двухфакторная защита</h3><p class="mfa-state-v144 on">Включена</p>
${reset?.pending ? `<div class="notice" data-sec-reset><p><b>Попросили снять защиту.</b> Поддержка отключит вход с кодом ${esc(when(reset.due_at))}. Это не ты?</p>
<button type="button" class="btn" data-action="sec-reset-cancel">Отменить</button></div>` : ''}
<p>При каждом входе мы спрашиваем код из приложения. Без кода сайт не показывает переписку, сделки и уведомления и не принимает действия.</p>
<h4>Устройства с кодами</h4>
<ul class="g-sec-devices">${list.map((f, i) => `<li><span><b>${deviceName(i)}</b><br><span class="small muted">добавлено ${esc(day(f.created_at))}</span></span>
<button type="button" class="mini-link" data-action="sec-device-ask" data-id="${esc(f.id)}" data-name="${deviceName(i)}">Удалить</button></li>`).join('')}</ul>
<div data-sec-remove hidden></div>
${list.length < 2 ? `<div class="notice" data-sec-spare><p><b>Добавь запасное устройство.</b> Второй телефон или планшет с приложением для кодов:
 потеряешь основной — войдёшь с запасного, без обращения в поддержку.</p>
<button type="button" class="btn" data-action="sec-mfa-enroll">Добавить запасное устройство</button></div>`
    : list.length < 5 ? '<button type="button" class="btn ghost block" data-action="sec-mfa-enroll">Добавить ещё одно устройство</button>' : ''}
<details class="mfa-off-v144"><summary>Отключить защиту</summary><form data-action-submit="sec-mfa-off" data-mfa-disable-v144>
<p class="small">Чтобы отключить защиту, введи текущий код из приложения. После отключения для входа будет достаточно пароля.</p>
${codeField('Код из приложения')}<button type="submit" class="btn warn block">Отключить защиту</button></form></details>
<p class="small muted">${LOST}</p>`;
  async function open() {
    if (!requireAuth()) return;
    const stamp = accountStampV29();
    modal({ title: 'Безопасность', body: '<section id="mfaPanelV144" class="g-sec" data-workspace-private aria-busy="true">Загрузка…</section>' });
    const host = panel();
    try {
      const [f, reset] = await Promise.all([factors(), resetState()]);
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = f.verified.length ? onMarkup(f.verified, reset) : offMarkup();
    } catch (error) {
      if (host.isConnected) host.innerHTML = `<p role="alert">${esc(mfaText(error))}</p><button type="button" class="btn ghost block" data-mfa-open-v144>Повторить</button>`;
    }
  }
  actions.on('sec-mfa-enroll', button => busy(button, async () => {
    if (!requireAuth() || frozen()) return;
    const stamp = accountStampV29(), host = panel();
    try {
      const f = await factors(), spare = f.verified.length > 0;
      for (const old of f.pending) await db.auth.mfa.unenroll({ factorId: old.id }); // незавершённые прошлые попытки
      const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: (spare ? 'Запасное ' : 'ГИММИ ') + new Date().toISOString().slice(0, 19) });
      if (error) throw error;
      if (!accountCurrentV29(stamp) || !host?.isConnected) return;
      let qr = '';
      try {
        await lazyScriptV138('qrcode-generator-1.4.4.js');
        const code = qrcode(0, 'M');
        code.addData(data.totp.uri);
        code.make();
        qr = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      } catch { /* ignore: останется ключ текстом */ }
      const secret = String(data.totp.secret || '').replace(/(.{4})/g, '$1 ').trim(), uri = String(data.totp.uri || '');
      /* Аудит 119, п. 825: на телефоне свой экран не отсканировать — ключ передаёт ссылка otpauth:, QR-код нужен другому устройству.
         Для запасного устройства порядок прежний: его и подключают сканированием. */
      const here = !spare && matchMedia('(pointer: coarse)').matches && uri.startsWith('otpauth://'),
        picture = qr ? `<div class="mfa-qr-v144" role="img" aria-label="QR-код для приложения с кодами">${qr}</div>` : '',
        key = `<p class="mfa-secret-v144"><code>${esc(secret)}</code><button type="button" class="mini-link" data-action="sec-mfa-copy" data-secret="${esc(data.totp.secret)}">Скопировать ключ</button></p>`;
      host.innerHTML = `<h3>${spare ? 'Запасное устройство' : 'Подключение защиты'}</h3>
${spare ? '<p class="small">У запасного устройства свой QR-код — прежний к нему не подойдёт. Для входа подойдёт код с любого из устройств.</p>' : ''}
${here ? `<p><b>Шаг 1.</b> Передай ключ приложению для кодов на этом телефоне.</p>
<a class="btn g-btn block" data-main-action-v51 data-mfa-app href="${esc(uri)}">Открыть в приложении для кодов</a>
<p class="small">Ничего не открылось? Скопируй ключ и вставь его в приложение: «Ввести ключ вручную».</p>${key}
<p class="small">Если включаешь для другого устройства — отсканируй им этот QR-код:</p>${picture}`
  : `<p><b>Шаг 1.</b> Открой приложение для кодов${spare ? ' на втором устройстве' : ''} и отсканируй QR-код.</p>${picture}
<p class="small">Не получается отсканировать? Выбери в приложении «Ввести ключ вручную» и введи:</p>${key}`}
<form data-action-submit="sec-mfa-confirm" data-mfa-confirm-v144="${esc(data.id)}"${spare ? ' data-spare="1"' : ''}>
<p><b>Шаг 2.</b> Введи шестизначный код, который показывает приложение.</p>${codeField('Код из приложения')}
<button type="submit" class="btn block">${spare ? 'Подтвердить и добавить' : 'Подтвердить и включить'}</button></form>
<p class="small muted">Пока код не подтверждён, ${spare ? 'устройство не добавлено' : 'защита не включена'}. Ключ и QR-код никому не показывай.</p>`;
      host.querySelector(here ? '[data-mfa-app]' : '[name=code]')?.focus(); // на телефоне клавиатура не закрывает кнопку
    } catch (error) {
      toast(mfaText(error));
    }
  }));
  actions.on('sec-mfa-copy', button => navigator.clipboard?.writeText(button.dataset.secret)
    .then(() => toast('Ключ скопирован'), () => toast('Не удалось скопировать — введи ключ вручную')));
  /* Шесть цифр из формы или null с подсказкой под полем. */
  const sixDigits = form => {
    const note = form.querySelector('[role=alert]'), code = codeOf(form);
    note.textContent = code.length === 6 ? '' : 'Введи шесть цифр кода.';
    return code.length === 6 ? code : null;
  };
  actions.on('sec-mfa-confirm', (form, event) => {
    event.preventDefault();
    if (frozen(form)) return;
    return busy(form.querySelector('[type=submit]'), async () => {
      const code = sixDigits(form), stamp = accountStampV29();
      if (!code) return;
      const failed = await verifyAny([{ id: form.dataset.mfaConfirmV144 }], code);
      if (failed) {
        if (form.isConnected) form.querySelector('[role=alert]').textContent = mfaText(failed);
        return;
      }
      if (!accountCurrentV29(stamp)) return;
      toast(form.dataset.spare ? 'Запасное устройство добавлено' : 'Двухфакторная защита включена');
      if (form.isConnected) await open();
    });
  });
  actions.on('sec-device-ask', button => {
    const host = panel(), slot = host?.querySelector('[data-sec-remove]');
    if (!slot) return;
    const last = host.querySelectorAll('.g-sec-devices li').length < 2;
    slot.hidden = false;
    slot.innerHTML = `<form data-action-submit="sec-device-remove" data-id="${esc(button.dataset.id)}">
<p class="small">Чтобы удалить «${esc(button.dataset.name)}», введи код из приложения — с любого своего устройства.${last
      ? ' Это единственное устройство: вместе с ним отключится вход с кодом.' : ''}</p>
${codeField('Код из приложения')}<button type="submit" class="btn warn block">Удалить устройство</button></form>`;
    slot.querySelector('[name=code]')?.focus();
  });
  /* Удаление устройства и отключение защиты — только после свежего кода: одного пароля или открытой вкладки мало. */
  async function removeFactors(form, pick, done) {
    if (frozen(form)) return;
    const code = sixDigits(form), stamp = accountStampV29();
    if (!code) return;
    try {
      const f = await factors();
      if (!f.verified.length) return open();
      const failed = await verifyAny(f.verified, code);
      if (failed) throw failed;
      for (const id of pick(f.verified)) {
        const { error } = await db.auth.mfa.unenroll({ factorId: id });
        if (error) throw error;
      }
      const { error } = await db.auth.refreshSession();
      if (error) report('mfa_refresh', 'security-v164', error); // сеанс обновится при следующем запросе
      if (!accountCurrentV29(stamp)) return;
      toast(done);
      if (form.isConnected) await open();
    } catch (error) {
      if (form.isConnected) form.querySelector('[role=alert]').textContent = mfaText(error);
    }
  }
  actions.on('sec-device-remove', (form, event) => {
    event.preventDefault();
    return busy(form.querySelector('[type=submit]'), () => removeFactors(form, () => [form.dataset.id], 'Устройство удалено'));
  });
  actions.on('sec-mfa-off', (form, event) => {
    event.preventDefault();
    return busy(form.querySelector('[type=submit]'), () => removeFactors(form, list => list.map(f => f.id), 'Двухфакторная защита отключена'));
  });

  /* ── Кнопки уведомлений о безопасности (пп. 575, 593) ── */
  async function resetCancel() {
    if (!requireAuth()) return;
    try {
      const done = await gimmiCore.rpc('gimmi_mfa_reset', { p_action: 'cancel' }, { retry: 0, module: 'security-v164' });
      toast(done?.changed ? 'Просьба отменена: вход с кодом остаётся включён' : 'Активной просьбы нет — вход с кодом не изменится');
      if (panel()?.isConnected) await open();
    } catch (error) {
      toast(reason(error));
    }
  }
  actions.on('sec-reset-cancel', button => busy(button, resetCancel));
  function restore() {
    if (!requireAuth()) return;
    const plain = !social();
    modal({
      title: 'Вернуть доступ',
      body: `<div class="g-sec" data-sec="restore"><p>Если пароль или настройки входа менял не ты, сделаем так:</p>
<ol><li>закроем вход на всех других устройствах — посторонний сразу потеряет доступ;</li>
<li>${plain ? 'пришлём на твою почту ссылку для нового пароля.' : 'проверь, кто ещё может войти в сервис, через который ты входишь в ГИММИ.'}</li></ol>
<button class="btn block" type="button" data-main-action-v51 data-action="sec-restore">${plain ? 'Закрыть другие входы и сменить пароль' : 'Закрыть другие входы'}</button>
<button class="btn ghost block" type="button" data-action="sec-close">Это был я</button></div>`
    });
  }
  actions.on('sec-restore', button => busy(button, async () => {
    const closed = await others();
    toast(closed ? 'Входы на других устройствах закрыты' : 'Не удалось закрыть другие входы — попробуй ещё раз');
    if (!closed) return;
    if (social()) return closeModal();
    await sendRecovery(user.email, null);
  }));

  window.gimmiSecurity = Object.freeze({ mail, landing, recover, newPassword, password, email, exit, left, open, restore, resetCancel });
})();
