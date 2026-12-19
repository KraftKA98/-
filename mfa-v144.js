/* Гимми 144: двухфакторная защита (код из приложения-аутентификатора, TOTP).
   Раздел «Безопасность» в настройках профиля, запрос кода при входе, ненавязчивая рекомендация продавцам.
   Сервер сам проверяет уровень входа для денег, тарифов, контактов, выгрузки данных и удаления аккаунта. */
(() => {
  'use strict';
  const SUPPORT = 'гими@гими.рф';
  const LOST = `Потеряли телефон или удалили приложение с кодами? Напиши с адреса почты твоего аккаунта на <b>${SUPPORT}</b> — после проверки, что аккаунт твой, защиту отключим.`;
  const codeOf = form => String(new FormData(form).get('code') || '').replace(/\D/g, '');
  const text = error => {
    const m = String(error?.message || '');
    if (error?.code === 'mfa_ip_address_mismatch' || /ip address/i.test(m)) return 'Во время проверки сменилась сеть. Введи код ещё раз.';
    if (error?.code === 'mfa_challenge_expired') return 'Проверка устарела. Введи новый код.';
    if (/invalid totp|invalid code|mfa_verification_failed/i.test(m) || error?.code === 'mfa_verification_failed') return 'Код не подошёл. Проверь, что время на телефоне точное, и введи новый код.';
    if (/rate limit|too many/i.test(m)) return 'Слишком много попыток. Подождите минуту и попробуй снова.';
    if (/mfa.*(disabled|not enabled)|enroll.*disabled/i.test(m)) return 'Двухфакторная защита пока не включена в настройках сервера. Напиши в поддержку.';
    if (/aal2|insufficient_aal/i.test(m)) return 'Сначала подтверди вход кодом из приложения.';
    return m || 'Не удалось выполнить действие. Попробуй ещё раз.';
  };
  // Запрос проверки и сам код уходят двумя обращениями. В мобильной сети адрес между ними может смениться — тогда повторяем.
  async function verifyCode(factorId, code) {
    let result;
    for (let attempt = 0; attempt < 4; attempt++) {
      result = await db.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error?.code !== 'mfa_ip_address_mismatch') break;
    }
    return result;
  }
  const codeField = label => `<label class="fieldset"><span class="fieldlabel">${label}</span><input class="field mfa-code-v144" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" placeholder="000000" required></label><p role="alert" class="small mfa-alert-v144"></p>`;

  /* ── Раздел «Безопасность» ─────────────────────────────────────────── */
  async function factors() {
    const { data, error } = await db.auth.mfa.listFactors();
    if (error) throw error;
    const all = (data?.all || []).filter(f => f.factor_type === 'totp');
    return { verified: all.filter(f => f.status === 'verified'), pending: all.filter(f => f.status !== 'verified') };
  }
  async function openSecurity() {
    if (!requireAuth()) return;
    const stamp = accountStampV29();
    modal({ title: '🔐 Безопасность', body: '<section id="mfaPanelV144" data-workspace-private aria-busy="true">Загрузка…</section>' });
    const host = $('mfaPanelV144');
    try {
      const f = await factors();
      if (!accountCurrentV29(stamp) || !host.isConnected) return;
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = f.verified.length ? onMarkup() : offMarkup();
    } catch (error) { if (host.isConnected) host.innerHTML = `<p role="alert">${esc(text(error))}</p><button type="button" class="btn ghost block" data-mfa-open-v144>Повторить</button>`; }
  }
  const offMarkup = () => `<h3>Двухфакторная защита</h3><p class="mfa-state-v144 off">Сейчас выключена</p>
    <p>С ней для входа нужен не только пароль, но и шестизначный код из приложения на твоём телефоне. Даже если пароль узнает посторонний, войти в аккаунт он не сможет.</p>
    <ol class="mfa-steps-v144"><li>Установите на телефон приложение для кодов: «Яндекс Ключ», Google Authenticator или другое с поддержкой TOTP.</li><li>Нажми «Включить защиту» и отсканируй QR-код этим приложением.</li><li>Введи первый код из приложения — защита включится.</li></ol>
    <button type="button" class="btn block" data-mfa-enroll-v144>Включить защиту</button>
    <p class="small muted">Защита необязательна. Мы особенно советуем её проверенным продавцам и тем, у кого подключён платный тариф.</p>`;
  const onMarkup = () => `<h3>Двухфакторная защита</h3><p class="mfa-state-v144 on">✓ Включена</p>
    <p>При каждом входе мы спрашиваем код из приложения на твоём телефоне. Оплата, тарифы, изменение телефона, пароля и почты, выгрузка данных и удаление аккаунта доступны только после входа с кодом.</p>
    <details class="mfa-off-v144"><summary>Отключить защиту</summary><form data-mfa-disable-v144><p class="small">Чтобы отключить защиту, введи текущий код из приложения. После отключения для входа будет достаточно пароля.</p>${codeField('Код из приложения')}<button type="submit" class="btn warn block">Отключить защиту</button></form></details>
    <p class="small muted">${LOST}</p>`;

  async function enroll(button) {
    if (button.disabled || !requireAuth()) return;
    button.disabled = true;
    const stamp = accountStampV29(), host = $('mfaPanelV144');
    try {
      const f = await factors();
      if (f.verified.length) return openSecurity();
      for (const old of f.pending) await db.auth.mfa.unenroll({ factorId: old.id }); // незавершённые прошлые попытки
      const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ГИММИ ' + new Date().toISOString().slice(0, 19) });
      if (error) throw error;
      if (!accountCurrentV29(stamp) || !host?.isConnected) return;
      let qr = '';
      try { await lazyScriptV138('qrcode-generator-1.4.4.js'); const code = qrcode(0, 'M'); code.addData(data.totp.uri); code.make(); qr = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { /* останется ключ текстом */ }
      const secret = String(data.totp.secret || '').replace(/(.{4})/g, '$1 ').trim();
      host.innerHTML = `<h3>Подключение защиты</h3>
        <p><b>Шаг 1.</b> Открой приложение для кодов и отсканируй QR-код.</p>
        ${qr ? `<div class="mfa-qr-v144" role="img" aria-label="QR-код для приложения с кодами">${qr}</div>` : ''}
        <p class="small">Не получается отсканировать? Выбери в приложении «Ввести ключ вручную» и введи:</p>
        <p class="mfa-secret-v144"><code>${esc(secret)}</code><button type="button" class="mini-link" data-mfa-copy-v144="${esc(data.totp.secret)}">Скопировать</button></p>
        <form data-mfa-confirm-v144="${esc(data.id)}"><p><b>Шаг 2.</b> Введи шестизначный код, который показывает приложение.</p>${codeField('Код из приложения')}<button type="submit" class="btn block">Подтвердить и включить</button></form>
        <p class="small muted">Пока код не подтверждён, защита не включена. Ключ и QR-код никому не показывайте.</p>`;
      host.querySelector('[name=code]')?.focus();
    } catch (error) { toast(text(error)); }
    finally { if (button.isConnected) button.disabled = false; }
  }
  async function confirm(form) {
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('[role=alert]'), code = codeOf(form), stamp = accountStampV29();
    if (button.disabled) return;
    if (code.length !== 6) { alert.textContent = 'Введи шесть цифр кода.'; return; }
    button.disabled = true; alert.textContent = '';
    try {
      const { error } = await verifyCode(form.dataset.mfaConfirmV144, code);
      if (error) throw error;
      status = null;
      if (!accountCurrentV29(stamp)) return;
      toast('Двухфакторная защита включена');
      if (form.isConnected) await openSecurity();
      hideHint();
    } catch (error) { if (form.isConnected) alert.textContent = text(error); }
    finally { if (button.isConnected) button.disabled = false; }
  }
  async function disable(form) {
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('[role=alert]'), code = codeOf(form), stamp = accountStampV29();
    if (button.disabled) return;
    if (code.length !== 6) { alert.textContent = 'Введи шесть цифр кода.'; return; }
    button.disabled = true; alert.textContent = '';
    try {
      const f = await factors();
      if (!f.verified.length) return openSecurity();
      // Отключение — только после свежего кода: одного пароля или открытой вкладки недостаточно.
      const check = await verifyCode(f.verified[0].id, code);
      if (check.error) throw check.error;
      for (const factor of f.verified) { const { error } = await db.auth.mfa.unenroll({ factorId: factor.id }); if (error) throw error; }
      try { await db.auth.refreshSession(); } catch { /* сессия обновится при следующем запросе */ }
      status = null;
      if (!accountCurrentV29(stamp)) return;
      toast('Двухфакторная защита отключена');
      if (form.isConnected) await openSecurity();
    } catch (error) { if (form.isConnected) alert.textContent = text(error); }
    finally { if (button.isConnected) button.disabled = false; }
  }

  /* ── Код при входе ─────────────────────────────────────────────────── */
  let gateBusy = false, gateFor = '';
  const gate = () => document.getElementById('mfaGateV144');
  function hideGate() { gate()?.remove(); gateFor = ''; document.documentElement.classList.remove('mfa-locked-v144'); }
  function showGate(factorId) {
    if (gate() && gateFor === user?.id) return;
    hideGate(); gateFor = user?.id || '';
    const box = document.createElement('div');
    box.id = 'mfaGateV144'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'mfaGateTitleV144');
    box.innerHTML = `<form class="mfa-gate-card-v144" data-mfa-gate-v144="${esc(factorId)}"><h2 id="mfaGateTitleV144">Подтверди вход</h2>
      <p>Пароль принят. У аккаунта включена двухфакторная защита — введи шестизначный код из приложения на твоём телефоне.</p>
      ${codeField('Код из приложения')}<button type="submit" class="btn block">Войти</button>
      <button type="button" class="btn ghost block" data-mfa-signout-v144>Выйти из аккаунта</button>
      <p class="small muted">${LOST}</p></form>`;
    document.body.append(box); document.documentElement.classList.add('mfa-locked-v144');
    box.querySelector('[name=code]')?.focus();
  }
  async function checkGate() {
    if (gateBusy || typeof db === 'undefined' || !db?.auth?.mfa) return;
    if (!user) { hideGate(); return; }
    gateBusy = true;
    try {
      const actor = user.id, { data, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error || user?.id !== actor) return;
      if (data?.currentLevel === 'aal1' && data?.nextLevel === 'aal2') {
        const f = await factors();
        if (user?.id !== actor) return;
        if (f.verified.length) showGate(f.verified[0].id); else hideGate();
      } else hideGate();
    } catch { /* нет сети: сервер всё равно не пропустит защищённые действия без кода */ }
    finally { gateBusy = false; }
  }
  async function passGate(form) {
    const button = form.querySelector('[type=submit]'), alert = form.querySelector('[role=alert]'), code = codeOf(form);
    if (button.disabled) return;
    if (code.length !== 6) { alert.textContent = 'Введи шесть цифр кода.'; return; }
    button.disabled = true; alert.textContent = '';
    try {
      const { error } = await verifyCode(form.dataset.mfaGateV144, code);
      if (error) throw error;
      status = null; hideGate(); toast('Вход подтверждён');
      await refreshAll();
    } catch (error) { if (form.isConnected) { alert.textContent = text(error); form.querySelector('[name=code]').select(); } }
    finally { if (button.isConnected) button.disabled = false; }
  }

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
      box.innerHTML = '<button type="button" class="btn ghost block" data-mfa-open-v144>'+uiIcon('lock')+'Безопасность: двухфакторная защита</button><button type="button" class="btn ghost block" data-export-v144>⬇️ Скачать мои данные</button>';
      section.prepend(box);
    }
    return result;
  };
  const baseProfile = renderProfile;
  renderProfile = function () { const result = baseProfile.apply(this, arguments); void hint(); return result; };
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll; проверка входа второго шага ожидается до следующих подписчиков. */
  gimmiCore.hooks.on('refresh:done', () => checkGate(), { order: 150, module: 'mfa-v144' });

  document.addEventListener('click', event => {
    const t = event.target;
    if (t.closest?.('[data-mfa-open-v144]')) { hideHint(); void openSecurity(); }
    const enrollButton = t.closest?.('[data-mfa-enroll-v144]'); if (enrollButton) void enroll(enrollButton);
    const copy = t.closest?.('[data-mfa-copy-v144]'); if (copy) navigator.clipboard?.writeText(copy.dataset.mfaCopyV144).then(() => toast('Ключ скопирован'), () => toast('Не удалось скопировать — введи ключ вручную'));
    if (t.closest?.('[data-mfa-later-v144]')) { try { localStorage.setItem(hintKey(), '1'); } catch { /* no storage */ } hideHint(); }
    if (t.closest?.('[data-mfa-signout-v144]')) { hideGate(); void signOut(); }
  });
  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.matches?.('[data-mfa-confirm-v144]')) { event.preventDefault(); void confirm(form); }
    else if (form.matches?.('[data-mfa-disable-v144]')) { event.preventDefault(); void disable(form); }
    else if (form.matches?.('[data-mfa-gate-v144]')) { event.preventDefault(); void passGate(form); }
  });
  // Вход в другой вкладке, обновление сессии, выход: перепроверяем, нужен ли код.
  const watch = setInterval(() => {
    if (typeof db === 'undefined' || !db?.auth) return;
    clearInterval(watch);
    db.auth.onAuthStateChange(event => { if (['SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED', 'MFA_CHALLENGE_VERIFIED', 'USER_UPDATED'].includes(event)) setTimeout(() => { if (!user) { status = null; hideGate(); hideHint(); } else void checkGate(); }, 0); });
    void checkGate();
  }, 300);
  window.openSecurityV144 = openSecurity;
})();
