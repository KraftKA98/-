/* Вход через VK ID и Яндекс ID (164.3.88, аудит, п. 251). Файл по требованию: его скачивают, только когда в config.js задан
   vkAppId или yandexAppId (заглушка — fixes-v158.js); до абзаца в Политике и Согласии оба поля пустые. */
(() => {
  if (window.gimmiSocial) return;
  const cfg = () => window.HOCHU_CONFIG || {};
  /* Оба сервиса — OAuth с PKCE и возвратом на ту же страницу. */
  const SERVICES = {
    vk: { name: 'VK ID', mark: 'VK', app: () => String(cfg().vkAppId || '').trim(), url: 'https://id.vk.com/authorize' },
    yandex: { name: 'Яндекс ID', mark: 'Я', app: () => String(cfg().yandexAppId || '').trim(), url: 'https://oauth.yandex.ru/authorize' }
  };
  const endpoint = () => String(cfg().supabaseUrl || '').replace(/\/$/, '') + '/functions/v1/gimi-social-login-v73';
  const MESSAGES = {
    not_configured: 'Этот способ входа ещё не подключён', vk_exchange_failed: 'VK не подтвердил вход. Попробуй ещё раз', ya_exchange_failed: 'Яндекс не подтвердил вход. Попробуй ещё раз',
    account_conflict: 'Этот вход связан с другим аккаунтом. Напиши в поддержку — поможем разобраться'
  };
  const VK_KEY = 'gimi-vk-login-v73', CONSENT_KEY = 'gimi-consent-v73';
  const random = length => { const bytes = crypto.getRandomValues(new Uint8Array(length)); return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, length); };

  async function finish(provider, data) {
    const response = await fetch(endpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, data }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.token_hash) throw new Error(MESSAGES[result.error] || 'Не удалось войти. Попробуй позже');
    const { error } = await db.auth.verifyOtp({ token_hash: result.token_hash, type: 'magiclink' });
    if (error) throw new Error('Не удалось открыть сессию. Попробуй ещё раз');
    if (result.is_new) gimmiCore.hooks.run('auth:created');
    await window.gimmiConsentAcceptV157?.(provider); /* CL2-LAW-02: отметки формы — в журнал на сервере */
    try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* хранилище недоступно */ }
    if (document.getElementById('overlay').classList.contains('show')) closeModal();
    toast(result.is_new ? 'Аккаунт создан. Добро пожаловать в ГИММИ' : 'Вход в ГИММИ выполнен');
    await refreshAll();
  }

  const redirectUri = () => location.origin + location.pathname;
  async function login(provider) {
    const verifier = random(64), state = random(32);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sessionStorage.setItem(VK_KEY, JSON.stringify({ provider, verifier, state, at: Date.now() }));
    const url = new URL(SERVICES[provider].url);
    url.search = new URLSearchParams({ response_type: 'code', client_id: SERVICES[provider].app(), redirect_uri: redirectUri(), state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    location.assign(url.href);
  }
  async function resume(search) {
    const params = new URLSearchParams(search), code = params.get('code'), state = params.get('state'), device = params.get('device_id');
    if (!code || !state) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(VK_KEY) || 'null'); sessionStorage.removeItem(VK_KEY); } catch { /* хранилище недоступно */ }
    history.replaceState(history.state, '', redirectUri());
    if (!saved || saved.state !== state || Date.now() - saved.at > 600000) return toast('Вход не завершён. Попробуй ещё раз');
    for (let tries = 0; tries < 40 && !(typeof db !== 'undefined' && db); tries += 1) await new Promise(resolve => setTimeout(resolve, 150));
    try { await finish(saved.provider === 'yandex' ? 'yandex' : 'vk', { code, state, device_id: device || '', code_verifier: saved.verifier, redirect_uri: redirectUri() }); }
    catch (error) { toast(String(error.message || error)); }
  }

  /* ---------- Кнопки в окне входа ---------- */
  function mount(form) {
    /* Гимми 113: пока ни один способ не подключён, заглушки «скоро» не показываем. */
    const ready = Object.keys(SERVICES).filter(key => SERVICES[key].app());
    if (!ready.length || !form.isConnected || form.querySelector('.social-auth-v73')) return;
    /* CL2-LAW-08: прежнее согласие не отмечает галочки само — человек ставит их заново. */
    const row = document.createElement('div');
    row.className = 'social-auth-v73';
    row.innerHTML = '<span>Или без пароля — через</span>' + ready.map(key => `<button type="button" class="social-btn-v102" data-social-v73="${key}"><i class="social-mark-v102" aria-hidden="true">${SERVICES[key].mark}</i><span>${SERVICES[key].name}</span></button>`).join('');
    form.append(row);
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-social-v73]');
    const service = button && SERVICES[button.dataset.socialV73];
    if (!service) return;
    if (!service.app()) return toast('Этот способ входа пока не подключён. Войди по почте.');
    const form = button.closest('form');
    const missing = form && [form.elements.consent_terms, form.elements.consent].find(field => field && !field.checked);
    if (missing) {
      /* Согласия лежат на вкладке регистрации: если она скрыта, сначала показываем её. */
      if (form.dataset.authV77 === 'login') form.querySelector('[data-auth-tab-v77="signup"]')?.click();
      toast(missing.name === 'consent' ? 'Отметь согласие на обработку персональных данных' : 'Прими соглашение и правила площадки');
      return missing.focus();
    }
    button.disabled = true;
    try { await login(button.dataset.socialV73); }
    catch (error) { toast(String(error.message || error)); }
    finally { button.disabled = false; }
  });

  window.gimmiSocial = { mount, resume };
})();
