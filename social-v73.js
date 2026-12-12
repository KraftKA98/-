/* Гимми 73 — вход через Telegram и VK ID. Вход работает, когда в config.js заполнены telegramBotId и/или vkAppId,
   а на сервере заданы ключи провайдеров.
   Гимми 102: кнопки видны в окне входа всегда, на обеих вкладках. Пока способ не подключён, на кнопке стоит «скоро»
   и нажатие честно об этом говорит. Значки — нейтральные метки в цветах сайта, не логотипы сервисов. */
(() => {
  const cfg = () => window.HOCHU_CONFIG || {};
  const telegramId = () => String(cfg().telegramBotId || '').trim();
  const vkId = () => String(cfg().vkAppId || '').trim();
  const endpoint = () => String(cfg().supabaseUrl || '').replace(/\/$/, '') + '/functions/v1/gimi-social-login-v73';
  const MESSAGES = { not_configured: 'Этот способ входа ещё не подключён', bad_signature: 'Не удалось подтвердить вход. Попробуй ещё раз', expired: 'Вход устарел. Попробуй ещё раз', vk_exchange_failed: 'VK не подтвердил вход. Попробуй ещё раз' };
  const VK_KEY = 'gimi-vk-login-v73', CONSENT_KEY = 'gimi-consent-v73';
  const random = length => { const bytes = crypto.getRandomValues(new Uint8Array(length)); return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, length); };

  async function finish(provider, data) {
    const response = await fetch(endpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, data }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.token_hash) throw new Error(MESSAGES[result.error] || 'Не удалось войти. Попробуй позже');
    const { error } = await db.auth.verifyOtp({ token_hash: result.token_hash, type: 'magiclink' });
    if (error) throw new Error('Не удалось открыть сессию. Попробуй ещё раз');
    try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* хранилище недоступно */ }
    if (document.getElementById('overlay').classList.contains('show')) closeModal();
    toast(result.is_new ? 'Аккаунт создан. Добро пожаловать в Гимми' : 'Вход в Гимми выполнен');
    await refreshAll();
  }

  /* ---------- Telegram ---------- */
  let telegramReady = null;
  function loadTelegram() {
    if (window.Telegram?.Login) return Promise.resolve();
    telegramReady ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { telegramReady = null; reject(new Error('Не удалось связаться с Telegram')); };
      document.head.append(script);
    });
    return telegramReady;
  }
  function loginTelegram() {
    /* Окно Telegram открывается только из обработчика нажатия, поэтому скрипт загружается заранее. */
    if (!window.Telegram?.Login) { loadTelegram().catch(() => {}); throw new Error('Telegram ещё загружается. Нажми ещё раз'); }
    return new Promise((resolve, reject) => {
      window.Telegram.Login.auth({ bot_id: telegramId(), request_access: true }, user => {
        if (!user) return reject(new Error('Вход через Telegram отменён'));
        finish('telegram', Object.fromEntries(Object.entries(user).map(([key, value]) => [key, String(value)]))).then(resolve, reject);
      });
    });
  }

  /* ---------- VK ID: OAuth 2.1 с PKCE ---------- */
  const redirectUri = () => location.origin + location.pathname;
  async function loginVk() {
    const verifier = random(64), state = random(32);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sessionStorage.setItem(VK_KEY, JSON.stringify({ verifier, state, at: Date.now() }));
    const url = new URL('https://id.vk.com/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: vkId(), redirect_uri: redirectUri(), state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    location.assign(url.href);
  }
  async function resumeVk() {
    const params = new URLSearchParams(location.search), code = params.get('code'), state = params.get('state'), device = params.get('device_id');
    if (!code || !state || !device) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(VK_KEY) || 'null'); sessionStorage.removeItem(VK_KEY); } catch { /* хранилище недоступно */ }
    history.replaceState(history.state, '', redirectUri());
    if (!saved || saved.state !== state || Date.now() - saved.at > 600000) return toast('Вход через VK не завершён. Попробуй ещё раз');
    for (let tries = 0; tries < 40 && !(typeof db !== 'undefined' && db); tries += 1) await new Promise(resolve => setTimeout(resolve, 150));
    try { await finish('vk', { code, state, device_id: device, code_verifier: saved.verifier, redirect_uri: redirectUri() }); }
    catch (error) { toast(String(error.message || error)); }
  }

  /* ---------- Кнопки в окне входа ---------- */
  const openAuthBase = openAuth;
  openAuth = function () {
    const result = openAuthBase.apply(this, arguments);
    const box = document.querySelector('#modal .auth-new-v65');
    const form = box?.closest('form');
    if (!box || !form || form.querySelector('.social-auth-v73')) return result;
    let agreed = false;
    try { agreed = localStorage.getItem(CONSENT_KEY) === '1'; } catch { /* хранилище недоступно */ }
    if (agreed) for (const field of box.querySelectorAll('input[type=checkbox]')) field.checked = true;
    const row = document.createElement('div');
    row.className = 'social-auth-v73';
    const button = (provider, mark, label, ready) => `<button type="button" class="social-btn-v102" data-social-v73="${provider}"${ready ? '' : ' data-soon-v102'}><i class="social-mark-v102" aria-hidden="true">${mark}</i><span>${label}</span>${ready ? '' : '<em>скоро</em>'}</button>`;
    /* Гимми 113: пока ни один способ не подключён, заглушки «скоро» не показываем. */
    if (!telegramId() && !vkId()) return result;
    row.innerHTML = '<span>Или без пароля — через</span>' + button('telegram', 'Tg', 'Telegram', !!telegramId()) + button('vk', 'VK', 'VK ID', !!vkId());
    form.append(row);
    if (telegramId()) loadTelegram().catch(() => {});
    return result;
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-social-v73]');
    if (!button) return;
    if (button.hasAttribute('data-soon-v102')) return toast('Вход через ' + (button.dataset.socialV73 === 'telegram' ? 'Telegram' : 'VK ID') + ' скоро заработает. Пока войди по почте.');
    const form = button.closest('form');
    const missing = form && [form.elements.consent_terms, form.elements.consent].find(field => field && !field.checked);
    if (missing) {
      /* Согласия лежат на вкладке регистрации: если она скрыта, сначала показываем её. */
      if (form.dataset.authV77 === 'login') form.querySelector('[data-auth-tab-v77="signup"]')?.click();
      toast(missing.name === 'consent' ? 'Отметь согласие на обработку персональных данных' : 'Прими соглашение и правила площадки');
      return missing.focus();
    }
    button.disabled = true;
    try { await (button.dataset.socialV73 === 'telegram' ? loginTelegram() : loginVk()); }
    catch (error) { toast(String(error.message || error)); }
    finally { button.disabled = false; }
  });

  resumeVk();
})();
