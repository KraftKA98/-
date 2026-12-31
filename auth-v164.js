/* ГИММИ 164.3.68 (аудит, п. 303) · Вход и регистрация — один модуль: окно с двумя вкладками, проверка и отправка формы.
   Раньше окно собиралось из замены openAuth и ещё шести обёрток, отправка — из пяти. Остальные модули теперь подписываются:
     auth:opened { form, dialog }                — окно показано: добавить пояснение или другой способ входа;
     auth:submit { form, signup, email, data }   — перед запросом; data — что записать в аккаунт при регистрации;
     auth:created                             — сервер создал новый аккаунт (почта, телефон, VK ID, Яндекс ID);
     auth:done   { signup, email, waitingMail, notes } — вход выполнен или ждём подтверждения почты (waitingMail);
                 notes — абзацы для окна «Проверь почту»: что будет с черновиком или карточкой после подтверждения.
   Переопределять openAuth и authSubmit нельзя: счётчик coreOverrides в scripts/ci/arch-budget-v157.mjs.
   Файл стоит рядом с ядром: окно должно открываться, даже если остальные скрипты ещё грузятся. */
(() => {
  'use strict';
  const page = (file, text) => `<a href="./${file}.html" target="_blank" rel="noopener">${text}</a>`;
  const consent = (name, text) =>
    `<label class="auth-consent-v65"><input type="checkbox" name="${name}"><span>${text}</span></label>`;
  const markup = () => `<p class="auth-lead-v65">Войди, чтобы публиковать желания, получать предложения продавцов и переписываться.</p>
<form class="auth-form-v65" data-auth-v77="login">
<div class="auth-tabs-v77" role="tablist" aria-label="Вход или регистрация"><button type="button" role="tab" data-auth-tab-v77="login" aria-selected="true">Вход</button><button type="button" role="tab" data-auth-tab-v77="signup" aria-selected="false">Регистрация</button></div>
<div class="fieldset"><label class="fieldlabel" for="authEmailV65">Электронная почта</label><input class="field" id="authEmailV65" name="email" type="email" required autocomplete="email" inputmode="email" placeholder="name@example.ru"></div>
<div class="fieldset"><label class="fieldlabel" for="authPasswordV65">Пароль</label><div class="password-wrap-v158"><input class="field" id="authPasswordV65" name="password" type="password" minlength="6" required autocomplete="current-password" placeholder="Пароль" aria-describedby="authErrorV164"><button type="button" class="password-eye-v158" data-action="password-eye-v158" aria-label="Показать пароль" aria-pressed="false">${uiIcon('eye', 'only')}</button></div><p class="field-error-v158" id="authErrorV164" hidden></p></div>
<button class="btn block" type="submit" name="action" value="login" data-main-action-v51>Войти</button>
<div class="auth-new-v65"><p>Придумай пароль не короче 10 символов — мы пришлём письмо для подтверждения почты.</p>
${consent('consent_terms', `Принимаю ${page('terms', 'пользовательское соглашение')} и ${page('rules', 'правила площадки')}; мне исполнилось 18 лет`)}
${consent('consent', `Даю согласие на обработку моих персональных данных на условиях ${page('consent', 'Согласия')}`)}
<p class="field-error-v158" id="authConsentErrorV165" role="alert" hidden></p>
<p class="auth-policy-v157">Также ознакомься: ${page('posting-rules', 'Правила размещения')}, ${page('prohibited', 'Запрещённый контент')}, ${page('recommendations', 'Правила рекомендаций')}.</p>
<p class="auth-policy-v157">Как мы обрабатываем данные — ${page('privacy', 'Политика обработки персональных данных')}</p>
<button class="btn ghost block" type="submit" name="action" value="signup">Создать аккаунт</button>${window.HOCHU_CONFIG?.vkAppId ? '' : '<button class="btn ghost block" type="button" data-vk-soon disabled aria-label="Регистрация через VK ID пока недоступна">VK ID · скоро</button>'}</div>
</form>
<button class="mini-link auth-forgot-v65" type="button" data-action="auth-forgot">Не помню пароль</button>`;

  /* Вкладка меняет главную кнопку, подсказку браузеру о пароле и его наименьшую длину. */
  function select(form, kind) {
    const signup = kind === 'signup',
      fresh = form.querySelector('.auth-new-v65'),
      login = form.querySelector('button[value=login]'),
      create = form.querySelector('button[value=signup]'),
      password = form.elements.password;
    form.dataset.authV77 = kind;
    for (const tab of form.querySelectorAll('[data-auth-tab-v77]'))
      tab.setAttribute('aria-selected', String(tab.dataset.authTabV77 === kind));
    /* Enter нажимает первую кнопку отправки в форме, поэтому при регистрации её блок стоит перед кнопкой входа. */
    if (signup) login.before(fresh);
    else login.after(fresh);
    create.classList.toggle('primary-v56', signup);
    create.classList.toggle('ghost', !signup);
    password.autocomplete = signup ? 'new-password' : 'current-password';
    /* №131: новый пароль — не короче 10 символов; вход со старым паролем работает как раньше. */
    password.minLength = signup ? 10 : 6;
    fail(form, '');
    const heading = document.querySelector('#modal .modalhead h2');
    if (heading && /ГИММИ$/.test(heading.textContent))
      heading.textContent = signup ? 'Регистрация в ГИММИ' : 'Вход в ГИММИ';
    const lead = document.querySelector('#modal .auth-lead-v65'); // аудит 116, п. 693: слова совпадают с вкладкой
    if (lead) lead.textContent = lead.textContent.replace(/^(Войди|Создай аккаунт), чтобы/, (signup ? 'Создай аккаунт' : 'Войди') + ', чтобы');
  }
  /* AUDIT-099: причина остаётся под полем пароля, пока её не исправят. */
  function fail(form, text, wrong = false) {
    const note = form.querySelector('.field-error-v158'),
      password = form.elements.password;
    if (note) {
      note.textContent = text;
      note.hidden = !text;
    }
    if (wrong) password?.setAttribute('aria-invalid', 'true');
    else password?.removeAttribute('aria-invalid');
  }

  window.openAuth = function () {
    modal({ title: 'Вход в ГИММИ', body: markup() });
    const dialog = document.getElementById('modal'),
      form = dialog.querySelector('form.auth-form-v65');
    form.addEventListener('submit', window.authSubmit);
    form.addEventListener('input', event => {
      if (event.target.type === 'checkbox') return void agreed(form, false);
      fail(form, '');
    });
    form.addEventListener('click', event => {
      const tab = event.target.closest('[data-auth-tab-v77]');
      if (tab) select(form, tab.dataset.authTabV77);
    });
    gimmiCore.hooks.run('auth:opened', { form, dialog });
  };

  /* Регистрация: отметки согласий и пароль из известных утечек. Наружу уходят первые пять знаков хэша, а не пароль;
     если сервис проверки недоступен, регистрация продолжается. Возвращает false, если отправлять нельзя. */
  /* Аудит 116, п. 651: пропущенные отметки выделены сразу обе, причина — под ними, а не подсказкой поверх кнопки.
     mark = false — человек ставит отметки: снимаем выделение, новых замечаний не делаем. */
  function agreed(form, mark = true) {
    const note = form.querySelector('#authConsentErrorV165'),
      missing = [form.elements.consent_terms, form.elements.consent].filter(field => {
        const wrong = !field.checked && (mark || field.hasAttribute('aria-invalid'));
        field.toggleAttribute('aria-invalid', wrong);
        if (wrong) field.setAttribute('aria-invalid', 'true');
        return wrong;
      });
    note.hidden = !missing.length;
    if (missing.length) note.textContent = missing[1] ? 'Поставь обе отметки: без них аккаунт не создать.' : missing[0].name === 'consent' ? 'Отметь согласие на обработку персональных данных.' : 'Прими соглашение и правила площадки.';
    if (mark) missing[0]?.focus();
    return !missing.length;
  }
  async function passwordAllowed(form, email, password) {
    const stamp = accountStampV29(),
      warning = await passwordWarningV138(password);
    if (!accountCurrentV29(stamp) || !form.isConnected || !document.getElementById('overlay').classList.contains('show')) return false;
    if (warning) {
      toast(warning);
      fail(form, warning, true);
      form.elements.password.focus();
      return false;
    }
    if (form.elements.password.value !== password || form.elements.email.value.trim() !== email) {
      toast('Проверь данные и подтверди регистрацию ещё раз.');
      return false;
    }
    return agreed(form);
  }

  /* Новый аудит, п. 557: окна «Проверь почту» и восстановления пароля — в файле по требованию (security-v164.js). */
  const security = () => gimmiCore.lazy('security-v164.js', () => window.gimmiSecurity);
  const mailWindow = (email, sent, notes, signed) =>
    security().then(
      windows => windows.mail(email, sent, notes, signed),
      error => {
        gimmiCore.report('auth_mail_window', 'auth-v164', error);
        modal({ title: 'Проверь почту', body: `<p>Подтверди почту: открой ссылку из письма, которое мы отправили.</p>${notes.join('')}` });
      }
    );

  window.authSubmit = async function (event) {
    event.preventDefault();
    const form = event.target,
      button = event.submitter || form.querySelector('button[value=login]'),
      signup = button.value === 'signup',
      email = form.elements.email.value.trim(),
      password = form.elements.password.value;
    if (!db || button.disabled || (signup && !agreed(form))) return;
    if (!email || password.length < 6) return toast('Проверь почту и пароль');
    const step = { form, signup, email, data: {}, notes: [], waitingMail: false };
    button.disabled = true;
    form.setAttribute('aria-busy', 'true');
    try {
      if (signup && !(await passwordAllowed(form, email, password))) return;
      if (signup) gimmiCore.preload('security-v164.js');
      gimmiCore.hooks.run('auth:submit', step);
      // Редакции именно этих показанных ссылок. При смене документа сервер не запишет старую как новую.
      let notices = {};
      try { notices = JSON.parse(decodeURIComponent(document.querySelector('meta[name=gimmi-signup-notices]')?.content || '%7B%7D')); }
      catch { /* Нет сведений о редакции — сервер не фиксирует эти уведомления автоматически. */ }
      const consents = { docs: ['terms', 'rules', 'consent', 'privacy'], source: 'email', notices };
      const { data, error } = signup
        ? await db.auth.signUp({ email, password, options: { data: { ...step.data, gimmi_consent: consents } } })
        : await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      /* Занятая почта: сервер отвечает как на новую, но без способов входа (identities пуст) — это не новый аккаунт. */
      if (signup && (data.session || data.user?.identities?.length)) gimmiCore.hooks.run('auth:created');
      step.waitingMail = signup && !data.session;
      closeModal();
      toast(step.waitingMail ? 'Проверь почту и подтверди регистрацию' : 'Вход в ГИММИ выполнен');
      if (!step.waitingMail) await refreshAll();
    } catch (error) {
      /* Пароль верный, но почта не подтверждена — то же окно, что после регистрации: адрес и «Отправить ещё раз». */
      if (!signup && error?.code === 'email_not_confirmed') return void mailWindow(email, false, []);
      const text = gimmiCore.humanError(error);
      toast(text);
      fail(form, text, !signup && error?.code === 'invalid_credentials');
      return;
    } finally {
      button.disabled = false;
      form.removeAttribute('aria-busy');
    }
    await gimmiCore.hooks.runAsync('auth:done', step);
    if (step.waitingMail) await mailWindow(email, true, step.notes, true);
  };

  gimmiCore.actions.on('auth-forgot', button => {
    const email = button.parentElement.querySelector('.auth-form-v65 [name=email]')?.value.trim(); // п. 651: почта уже введена
    security().then(windows => windows.recover(email), error => toast(gimmiCore.humanError(error)));
  });
  gimmiCore.actions.on('password-eye-v158', eye => {
    const input = eye.parentElement?.querySelector('input');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
  });
})();
