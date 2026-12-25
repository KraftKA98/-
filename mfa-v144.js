/* Гимми 144: двухфакторная защита (код из приложения-аутентификатора, TOTP): запрос кода при входе и рекомендация продавцам.
   Новый аудит (пп. 567, 574, 575, 587, 593): раздел «Безопасность», смена пароля и почты, окно выхода — в security-v164.js
   (по требованию). Здесь остаётся то, что нужно сразу: код до загрузки данных, ответ на отказ сервера («нужен код»,
   «сеанс завершён») и кнопки в настройках. Сервер проверяет уровень входа перед каждым запросом (gimmi_access.pre_request). */
(() => {
  'use strict';
  const SUPPORT = 'гими@гими.рф';
  const LOST = `Нет под рукой телефона с кодами? Подойдёт код с запасного устройства. Если его нет — напиши с почты аккаунта на <b>${SUPPORT}</b>: после проверки защиту снимем через 72 часа.`;
  const WINDOWS = ['open', 'password', 'email', 'restore', 'resetCancel'];
  const text = error => {
    const m = String(error?.message || '');
    if (error?.code === 'mfa_ip_address_mismatch' || /ip address/i.test(m)) return 'Во время проверки сменилась сеть. Введи код ещё раз.';
    if (error?.code === 'mfa_challenge_expired') return 'Проверка устарела. Введи новый код.';
    if (wrongCode(error)) return 'Код не подошёл. Проверь, что время на телефоне точное, и введи новый код.';
    if (/rate limit|too many/i.test(m)) return 'Слишком много попыток. Подожди минуту и попробуй снова.';
    return gimmiCore.humanError(error);
  };
  const wrongCode = error => error?.code === 'mfa_verification_failed' || /invalid totp|invalid code/i.test(String(error?.message || ''));
  // Запрос проверки и сам код уходят двумя обращениями. В мобильной сети адрес между ними может смениться — тогда повторяем.
  async function verifyCode(factorId, code) {
    let result;
    for (let attempt = 0; attempt < 4; attempt++) {
      result = await db.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error?.code !== 'mfa_ip_address_mismatch') break;
    }
    return result;
  }

  /* ── Код при входе ─────────────────────────────────────────────────── */
  let gateWork = null, gateFor = '', gateIds = [];
  const gate = () => document.getElementById('mfaGateV144');
  function hideGate() { gate()?.remove(); gateFor = ''; document.documentElement.classList.remove('mfa-locked-v144'); }
  function showGate(ids) {
    gateIds = ids;
    if (gate() && gateFor === user?.id) return;
    hideGate(); gateFor = user?.id || '';
    const box = document.createElement('div');
    box.id = 'mfaGateV144'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'mfaGateTitleV144');
    box.innerHTML = `<form class="mfa-gate-card-v144" data-mfa-gate-v144 data-action-submit="mfa-gate"><h2 id="mfaGateTitleV144">Подтверди вход</h2>
      <p>Пароль принят. У аккаунта включена двухфакторная защита — введи шестизначный код из приложения на твоём телефоне.</p>
      <label class="fieldset"><span class="fieldlabel">Код из приложения</span><input class="field mfa-code-v144" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" placeholder="000000" required></label><p role="alert" class="small mfa-alert-v144"></p>
      <button type="submit" class="btn block">Войти</button>
      <button type="button" class="btn ghost block" data-mfa-signout-v144 data-action="mfa-exit">Выйти из аккаунта</button>
      <p class="small muted">${LOST}</p></form>`;
    document.body.append(box); document.documentElement.classList.add('mfa-locked-v144');
    box.querySelector('[name=code]')?.focus();
  }
  /* true — без кода дальше нельзя, окно показано. force — сервер уже отказал: список устройств с кодами читаем заново,
     даже если по сохранённому на устройстве входу код не нужен (защиту включили на другом устройстве). */
  async function look(force) {
    if (typeof db === 'undefined' || !db?.auth?.mfa) return false;
    if (!user) { hideGate(); return false; }
    try {
      const actor = user.id, { data, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || user?.id !== actor) return !!gate();
      if (data?.currentLevel === 'aal2' || (!force && data?.nextLevel !== 'aal2')) { hideGate(); return false; }
      const list = await db.auth.mfa.listFactors();
      if (list.error || user?.id !== actor) return !!gate();
      /* Пока читали список, человек мог ввести код в уже открытом окне — тогда окно не возвращаем. */
      if ((await db.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel === 'aal2') { hideGate(); return false; }
      const ids = (list.data?.totp || []).filter(f => f.status === 'verified').map(f => f.id);
      if (ids.length) showGate(ids); else hideGate();
      return ids.length > 0;
    } catch { return !!gate(); /* ignore: нет сети — сервер всё равно не отдаст данные без кода */ }
  }
  function checkGate(force) {
    gateWork ||= look(force).finally(() => { gateWork = null; });
    return gateWork;
  }
  gimmiCore.actions.on('mfa-gate', async (form, event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('[role=alert]'), code = String(new FormData(form).get('code') || '').replace(/\D/g, '');
    if (button.disabled) return;
    if (code.length !== 6) { alert.textContent = 'Введи шесть цифр кода.'; return; }
    button.disabled = true; alert.textContent = '';
    try {
      /* Код подходит с любого устройства — основного или запасного (п. 593): проверяем по очереди. */
      let failed = null;
      for (const id of gateIds) {
        failed = (await verifyCode(id, code)).error;
        if (!failed || !wrongCode(failed)) break;
      }
      if (failed) throw failed;
      status = null; hideGate(); toast('Вход подтверждён');
      await refreshAll();
    } catch (error) { if (form.isConnected) { alert.textContent = text(error); form.querySelector('[name=code]').select(); } }
    finally { if (button.isConnected) button.disabled = false; }
  });
  gimmiCore.actions.on('mfa-exit', () => { hideGate(); void signOut('local'); });

  /* ── Сервер отказал запросу (diagnostics-v62.js): нужен код или сеанс закрыт с другого устройства (пп. 567, 587) ── */
  let endedAt = 0;
  document.addEventListener('gimmi:access', event => {
    if (!user || typeof db === 'undefined' || !db) return;
    if (event.detail === 'mfa_required') return void (gate() || checkGate(true)); // окно уже открыто — перечитывать нечего
    if (event.detail !== 'session_ended' || Date.now() - endedAt < 15000) return;
    endedAt = Date.now();
    /* Свой выход отсеян раньше (diagnostics-v62.js). Остаётся отказ на запрос прежнего аккаунта или уже закрытого входа:
       смотрим, остался ли вход на устройстве, и спрашиваем службу входа, жив ли нынешний сеанс. Закрытый сеанс
       библиотека убирает с устройства сама (событие выхода очищает данные аккаунта). */
    const actor = user.id;
    (async () => {
      const { data } = await db.auth.getSession();
      if (!data?.session || user?.id !== actor) return; // вышел сам или сменил аккаунт — окно входа не нужно
      const live = await db.auth.getUser();
      if (live.data?.user || live.error?.name !== 'AuthSessionMissingError') return void (endedAt = 0); // сеанс жив или служба входа не ответила
      hideGate();
      if (user) setAccountV29(null);
      navigate('home'); openAuth(); toast('Сеанс завершён. Войди заново.');
    })().catch(error => gimmiCore.report('session_ended', 'mfa-v144', error));
  });

  /* ── Рекомендация продавцам ────────────────────────────────────────── */
  let status = null, statusFor = '';
  const hintKey = () => 'gimi_mfa_hint_v144_' + (user?.id || '');
  function hideHint() { document.getElementById('mfaHintV144')?.remove(); }
  async function hint() {
    if (!user || typeof db === 'undefined' || !db) return hideHint();
    try { if (localStorage.getItem(hintKey())) return hideHint(); } catch { /* без хранилища подсказка покажется снова */ }
    const actor = user.id;
    try {
      if (!status || statusFor !== actor) { const { data, error } = await db.rpc('gimi_mfa_status_v144'); if (error) return; status = data; statusFor = actor; }
    } catch { return; }
    const page = document.getElementById('profile');
    if (user?.id !== actor || !status?.recommend || status.enabled || !page?.classList.contains('active')) return hideHint();
    if (document.getElementById('mfaHintV144')) return;
    const card = document.createElement('aside');
    card.id = 'mfaHintV144'; card.className = 'mfa-hint-v144';
    card.innerHTML = '<p><b>'+uiIcon('lock')+'Защити аккаунт продавца</b><br>Включи вход с кодом из приложения: посторонний не войдёт, даже если узнает пароль. Это займёт пару минут.</p><div class="row"><button type="button" class="btn" data-mfa-open-v144>Включить защиту</button><button type="button" class="btn ghost" data-mfa-later-v144>Не сейчас</button></div>';
    page.prepend(card);
  }

  /* ── Подключение к существующему интерфейсу ────────────────────────── */
  const baseSettings = openProfileSettingsV36;
  openProfileSettingsV36 = function () {
    const result = baseSettings.apply(this, arguments);
    const section = $('modal')?.querySelector('[data-workspace-private]');
    if (user && section && !section.querySelector('[data-mfa-open-v144]')) {
      const box = document.createElement('div'); box.className = 'security-v144';
      /* п. 574: пароль и почта для входа есть только у того, кто входит по почте (не через другой сервис и не по телефону). */
      const own = user.email && !/@login\.xn--c1akap\.xn--p1ai$/i.test(user.email);
      box.innerHTML = '<button type="button" class="btn ghost block" data-mfa-open-v144>'+uiIcon('lock')+'Безопасность: двухфакторная защита</button>'
        + (own ? '<button type="button" class="btn ghost block" data-action="sec-open" data-name="password">'+uiIcon('key')+'Сменить пароль</button><button type="button" class="btn ghost block" data-action="sec-open" data-name="email">'+uiIcon('mail')+'Сменить почту'+(user.new_email ? ' — ждём подтверждения' : '')+'</button>' : '')
        + '<button type="button" class="btn ghost block" data-export-v144>⬇️ Скачать мои данные</button>';
      section.prepend(box);
    }
    return result;
  };
  const baseProfile = renderProfile;
  renderProfile = function () { const result = baseProfile.apply(this, arguments); void hint(); return result; };
  /* Код спрашиваем до загрузки данных (refresh:start останавливает проход) и перепроверяем после неё. */
  gimmiCore.hooks.on('refresh:start', async pass => { watch(); if (await checkGate()) pass.stop = true; }, { order: 150, module: 'mfa-v144' });
  gimmiCore.hooks.on('refresh:done', () => checkGate(), { order: 150, module: 'mfa-v144' });
  /* Окна security-v164.js: «Безопасность», смена пароля и почты, кнопки уведомлений «Вернуть доступ» и «Отменить». */
  gimmiCore.actions.on('sec-open', button => { if (WINDOWS.includes(button.dataset.name)) void securityV164(button.dataset.name); });

  document.addEventListener('click', event => {
    const t = event.target;
    if (t.closest?.('[data-mfa-open-v144]')) { hideHint(); void securityV164('open'); }
    if (t.closest?.('[data-mfa-later-v144]')) { try { localStorage.setItem(hintKey(), '1'); } catch { /* no storage */ } hideHint(); }
  });
  // Вход в другой вкладке, обновление сессии, выход: перепроверяем, нужен ли код.
  let watching = false;
  function watch() {
    if (watching || typeof db === 'undefined' || !db?.auth) return;
    watching = true;
    db.auth.onAuthStateChange(event => { if (['SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED', 'MFA_CHALLENGE_VERIFIED', 'USER_UPDATED'].includes(event)) setTimeout(() => {
      /* SIGNED_IN приходит и при возврате на вкладку — по нему ничего не перечитываем. */
      if (event !== 'SIGNED_IN') status = null;
      if (!user) { hideGate(); hideHint(); return; }
      void checkGate();
      if (event === 'MFA_CHALLENGE_VERIFIED') void hint();
    }, 0); });
    void checkGate();
  }
  watch();
  window.openSecurityV144 = () => securityV164('open');
})();
