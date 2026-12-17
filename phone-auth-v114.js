/* Гимми 114 — вход и регистрация по номеру телефона с одноразовым SMS-кодом.
   Код создаёт, проверяет и гасит Supabase Auth (signInWithOtp / verifyOtp); браузер кода не знает.
   Пока в config.js нет phoneAuth: true, кнопка «Получить код» неактивна и запросов на сервер нет.
   Номер и код не пишутся в адрес, журнал и аналитику. */
(() => {
  'use strict';
  const config = () => window.HOCHU_CONFIG || {};
  const enabled = () => config().phoneAuth === true;
  const seconds = (key, fallback) => { const n = Number(config()[key]); return Number.isFinite(n) && n >= 1 && n <= 3600 ? Math.round(n) : fallback; };
  const CONSENT_KEY = 'gimi-consent-v73';
  const state = { step: 'phone', phone: '', sentAt: 0, busy: false, tick: 0 };

  /* +7 и десять цифр мобильного номера. Сервер проверяет формат ещё раз. */
  function digits(value) {
    const text = String(value || '').trim();
    let d = text.replace(/\D/g, '');
    if (text.startsWith('+') && d[0] === '7') d = d.slice(1);
    /* Мобильный номер начинается с 9: лишняя 8 или 7 в начале — это привычный код страны. */
    if (d[0] === '8' || d[0] === '7') d = d.slice(1);
    return d.slice(0, 10);
  }
  function pretty(d) {
    let out = '+7';
    if (d.length) out += ' ' + d.slice(0, 3);
    if (d.length > 3) out += ' ' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 8);
    if (d.length > 8) out += '-' + d.slice(8, 10);
    return d.length ? out : '+7 ';
  }
  const valid = d => /^9\d{9}$/.test(d);
  const masked = phone => '+7 ••• •••-' + phone.slice(-4, -2) + '-' + phone.slice(-2);
  const clock = left => Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');

  function message(error, stage) {
    const code = String(error?.code || error?.error_code || ''), status = Number(error?.status) || 0, text = String(error?.message || '');
    if (code === 'phone_provider_disabled' || /phone.*(disabled|not enabled)|unsupported phone provider/i.test(text)) return 'Вход по телефону пока не подключён. Войди по почте.';
    if (status === 429 || /rate_limit/.test(code) || /rate limit|too many|security purposes/i.test(text)) return stage === 'verify' ? 'Слишком много попыток. Подожди минуту и запроси новый код.' : 'Слишком часто. Подожди минуту и попробуй снова.';
    if (stage === 'verify') {
      if (code === 'otp_expired' || status === 401 || status === 403 || /expired|invalid/i.test(text)) {
        return Date.now() - state.sentAt > seconds('phoneOtpSeconds', 300) * 1000 ? 'Код устарел. Запроси новый.' : 'Неверный код. Проверь SMS и попробуй ещё раз. Если код не подходит — запроси новый.';
      }
      return 'Не удалось проверить код. Попробуй ещё раз.';
    }
    if (code === 'validation_failed' || /invalid phone|phone number/i.test(text)) return 'Проверь номер: нужен мобильный номер России, 10 цифр после +7.';
    if (code === 'signup_disabled') return 'Регистрация временно закрыта. Попробуй позже.';
    return 'Не удалось отправить SMS. Попробуй позже или войди по почте.';
  }

  const pane = () => document.querySelector('#modal [data-phone-pane-v114]');
  const part = name => pane()?.querySelector(`[data-phone-${name}-v114]`);
  function fail(text) {
    for (const box of pane()?.querySelectorAll('.phone-error-v114') || []) { box.textContent = text || ''; box.hidden = !text; }
  }
  function busy(on, button, label) {
    state.busy = on;
    if (!button) return;
    if (on) { button.dataset.labelV114 = button.textContent; button.textContent = label; button.disabled = true; }
    else { button.textContent = button.dataset.labelV114 || button.textContent; button.disabled = button.hasAttribute('data-phone-send-v114') && !enabled(); }
  }
  function show(step) {
    state.step = step;
    const root = pane();
    if (!root) return;
    for (const box of root.querySelectorAll('[data-phone-step-v114]')) box.hidden = box.dataset.phoneStepV114 !== step;
    fail('');
    if (step === 'code') {
      part('shown').textContent = masked(state.phone);
      const input = root.querySelector('#authCodeV114');
      input.value = '';
      setTimeout(() => input.focus(), 60);
      countdown();
    } else clearInterval(state.tick);
  }
  function countdown() {
    clearInterval(state.tick);
    const paint = () => {
      const button = part('resend');
      if (!button) return clearInterval(state.tick);
      const left = Math.ceil(seconds('phoneResendSeconds', 60) - (Date.now() - state.sentAt) / 1000);
      button.disabled = left > 0 || state.busy;
      button.textContent = left > 0 ? 'Отправить код ещё раз через ' + clock(left) : 'Отправить код ещё раз';
      if (left <= 0) clearInterval(state.tick);
    };
    paint();
    state.tick = setInterval(paint, 500);
  }

  async function send(button) {
    if (!enabled() || state.busy || typeof db === 'undefined' || !db) return;
    const root = pane(), input = root.querySelector('#authPhoneV114'), d = digits(input.value);
    if (state.step === 'phone') {
      if (!valid(d)) { fail('Проверь номер: нужен мобильный номер России, 10 цифр после +7.'); input.focus(); return; }
      const missing = [root.querySelector('[name=phone_consent_terms]'), root.querySelector('[name=phone_consent]')].find(field => field && !field.checked);
      if (missing) { fail(missing.name === 'phone_consent' ? 'Отметь согласие на обработку персональных данных.' : 'Прими соглашение и правила площадки.'); missing.focus(); return; }
      state.phone = '+7' + d;
    }
    fail('');
    busy(true, button, 'Отправляем…');
    try {
      const { error } = await db.auth.signInWithOtp({ phone: state.phone, options: { channel: 'sms', shouldCreateUser: true } });
      if (error) throw error;
      try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* хранилище недоступно */ }
      state.sentAt = Date.now();
      busy(false, button);
      show('code');
    } catch (error) {
      busy(false, button);
      if (state.step === 'code') countdown();
      fail(message(error, 'send'));
    }
  }
  async function verify(button) {
    if (!enabled() || state.busy || typeof db === 'undefined' || !db) return;
    const input = pane().querySelector('#authCodeV114'), token = input.value.replace(/\D/g, '');
    if (token.length < 4) { fail('Введи код из SMS.'); input.focus(); return; }
    fail('');
    busy(true, button, 'Проверяем…');
    try {
      const { data, error } = await db.auth.verifyOtp({ phone: state.phone, token, type: 'sms' });
      if (error) throw error;
      if (!data?.session) throw Object.assign(Error('no session'), { status: 401 });
      await window.gimmiConsentAcceptV157?.('phone'); /* CL2-LAW-02: отметки формы — в журнал на сервере */
      busy(false, button);
      clearInterval(state.tick);
      state.step = 'phone'; state.phone = ''; state.sentAt = 0;
      closeModal();
      toast('Вход в ГИММИ выполнен');
      await refreshAll();
    } catch (error) {
      busy(false, button);
      countdown();
      fail(message(error, 'verify'));
      input.select();
    }
  }

  /* ---------- Вкладка в существующем окне входа ---------- */
  function mount(attempt = 0) {
    const form = document.querySelector('#modal form.auth-form-v65');
    if (!form) return;
    const tabs = form.querySelector('.auth-tabs-v77');
    if (!tabs) { if (attempt < 40) requestAnimationFrame(() => mount(attempt + 1)); return; }
    if (tabs.querySelector('[data-auth-tab-v114]')) return;
    const tab = document.createElement('button');
    tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.dataset.authTabV114 = 'phone'; tab.setAttribute('aria-selected', 'false'); tab.textContent = 'По телефону';
    tabs.append(tab);
    tabs.classList.add('auth-tabs-v114');
    const on = enabled(); /* CL2-LAW-08: отметки не ставятся заранее */
    const box = document.createElement('div');
    box.className = 'phone-pane-v114'; box.dataset.phonePaneV114 = ''; box.hidden = true;
    box.innerHTML = `<div data-phone-step-v114="phone">
<div class="fieldset"><label class="fieldlabel" for="authPhoneV114">Номер телефона</label><input class="field" id="authPhoneV114" type="tel" inputmode="tel" autocomplete="tel" maxlength="18" value="+7 " placeholder="+7 999 123-45-67"></div>
<label class="auth-consent-v65"><input type="checkbox" name="phone_consent_terms"><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>
<label class="auth-consent-v65"><input type="checkbox" name="phone_consent"><span>Даю согласие на обработку моих персональных данных на условиях <a href="./consent.html" target="_blank" rel="noopener">Согласия</a></span></label>
<p class="auth-policy-v157">Как мы обрабатываем данные — <a href="./privacy.html" target="_blank" rel="noopener">Политика обработки персональных данных</a></p>
<p class="phone-error-v114" role="alert" hidden></p>
<button class="btn block primary-v56" type="button" data-phone-send-v114${on ? '' : ' disabled aria-describedby="phoneOffV114"'}>Получить код</button>
${on ? '<p class="phone-hint-v114">Пришлём SMS с кодом. Номер виден только тебе — в профиле его нет.</p>' : '<p class="phone-off-v114" id="phoneOffV114">Отправка SMS пока не подключена</p><p class="phone-hint-v114">Пока войди по почте — вкладки «Вход» и «Регистрация».</p>'}
</div>
<div data-phone-step-v114="code" hidden>
<p class="phone-sent-v114">Код отправлен на <strong data-phone-shown-v114></strong></p>
<div class="fieldset"><label class="fieldlabel" for="authCodeV114">Код из SMS</label><input class="field phone-code-v114" id="authCodeV114" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="••••••"></div>
<p class="phone-error-v114" role="alert" hidden></p>
<button class="btn block primary-v56" type="button" data-phone-verify-v114>Войти</button>
<div class="phone-more-v114"><button class="mini-link" type="button" data-phone-resend-v114 disabled>Отправить код ещё раз</button><button class="mini-link" type="button" data-phone-change-v114>Изменить номер</button></div>
</div>`;
    tabs.after(box);
    const forgot = document.querySelector('#modal .auth-forgot-v65');
    const select = active => {
      form.dataset.phoneV114 = active ? 'on' : 'off';
      box.hidden = !active;
      tab.setAttribute('aria-selected', String(active));
      if (forgot) forgot.style.display = active ? 'none' : '';
      if (!active) return;
      for (const other of tabs.querySelectorAll('[data-auth-tab-v77]')) other.setAttribute('aria-selected', 'false');
      const heading = document.querySelector('#modal .modalhead h2');
      if (heading && /(Гимми|ГИММИ)$/.test(heading.textContent)) heading.textContent = 'Вход в ГИММИ';
      /* Код уже отправлен и ещё действует — возвращаем на ввод кода. */
      const alive = state.phone && state.sentAt && Date.now() - state.sentAt < seconds('phoneOtpSeconds', 300) * 1000;
      show(alive && enabled() ? 'code' : 'phone');
      if (!alive) setTimeout(() => { const input = box.querySelector('#authPhoneV114'); input.focus(); input.setSelectionRange(input.value.length, input.value.length); }, 60);
    };
    tabs.addEventListener('click', event => {
      if (event.target.closest('[data-auth-tab-v114]')) select(true);
      else if (event.target.closest('[data-auth-tab-v77]')) select(false);
    });
    const phone = box.querySelector('#authPhoneV114');
    phone.addEventListener('input', () => { phone.value = pretty(digits(phone.value)); fail(''); });
    box.querySelector('#authCodeV114').addEventListener('input', event => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 8); fail(''); });
    box.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.target.tagName !== 'INPUT' || event.target.type === 'checkbox') return;
      event.preventDefault(); /* иначе Enter отправит форму входа по почте */
      if (state.step === 'code') verify(part('verify')); else send(part('send'));
    });
    box.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.hasAttribute('data-phone-send-v114')) send(target);
      else if (target.hasAttribute('data-phone-verify-v114')) verify(target);
      else if (target.hasAttribute('data-phone-resend-v114')) send(target);
      else if (target.hasAttribute('data-phone-change-v114')) { state.sentAt = 0; show('phone'); phone.focus(); }
    });
  }
  const openAuthBase = openAuth;
  openAuth = function () { const result = openAuthBase.apply(this, arguments); mount(); return result; };
})();
