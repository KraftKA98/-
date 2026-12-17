/* ГИММИ 156 (AUD-021): общие помощники ядра. Подключается в <head> до всех модулей.
   gimmiCore.esc(value)        — экранирование HTML (& < > " '), как прежний esc главной;
   gimmiCore.money(n)          — цена как на главной и в карточке желания: «12 000 ₽» (разделитель разрядов ru-RU);
   gimmiCore.rpc(name, args, { timeout, retry, module, fn }) — вызов функции Supabase: таймаут (12 с), один повтор при
                                 сетевой ошибке (retry: 0 — без повтора, для изменяющих вызовов), ошибка → reportError;
                                 возвращает data или бросает ошибку;
   gimmiCore.lazy(file, ready) — ленивая загрузка скрипта: один запрос на файл, адрес с номером сборки (?v=…),
                                 после ошибки можно повторить; ready() — проверка, что раздел появился.
   Имена верхнего уровня (esc, money, lazyScriptV138 и обработчики onclick) остаются: они ссылаются сюда. */
(function () {
  'use strict';
  const W = window;
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ENTITIES[ch]);
  const money = n => Number(n).toLocaleString('ru-RU') + ' ₽';

  const build = () => { try { return document.querySelector('meta[name=gimmi-build]')?.content || '156'; } catch { return '156'; } };
  const loading = new Map();
  function lazy(file, ready) {
    if (!/^[\w.-]+\.js$/.test(String(file))) return Promise.reject(new Error('Неизвестный раздел'));
    if (!loading.has(file)) {
      loading.set(file, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './' + file + '?v=' + build();
        script.onload = () => resolve();
        script.onerror = () => { script.remove(); loading.delete(file); reject(new Error('Проверь интернет и повтори загрузку.')); };
        document.head.append(script);
      }));
    }
    const work = loading.get(file);
    return typeof ready === 'function' ? work.then(() => { const value = ready(); if (!value) throw new Error('Раздел не загрузился'); return value; }) : work;
  }

  const network = error => !!error && !error.code && (error instanceof TypeError || /Failed to fetch|NetworkError|Load failed|network/i.test(String(error.message || error)));
  function deadline(promise, ms) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Сервер отвечает слишком долго'), { name: 'TimeoutError' })), ms); })])
      .finally(() => clearTimeout(timer));
  }
  async function rpc(name, args = {}, options = {}) {
    const { timeout = 12000, retry = 1, module = 'core-helpers-v156', fn = name } = options;
    for (let attempt = 0; ; attempt++) {
      let error;
      try {
        if (typeof db === 'undefined' || !db) throw new Error('Подключение недоступно');
        const result = await deadline(Promise.resolve(db.rpc(name, args)), timeout);
        if (!result?.error) return result?.data;
        error = result.error;
      } catch (thrown) { error = thrown; }
      if (attempt < retry && network(error) && W.navigator?.onLine !== false) { await new Promise(r => setTimeout(r, 600)); continue; }
      if (typeof W.reportError === 'function' && error?.name !== 'AbortError' && !error?.code) W.reportError(network(error) ? 'network_error' : 'caught_error', module, fn, error);
      throw error;
    }
  }
  /* CL2-FIX-10: понятные русские тексты вместо сообщений Supabase Auth и PostgreSQL.
     humanError(err | text) — перевод одной ошибки; humanText(text) — замена известных фраз внутри готового текста (для toast). */
  const PHRASES = [
    [/Invalid login credentials/i, 'Неверная почта или пароль'],
    [/Email not confirmed/i, 'Почта не подтверждена — открой письмо и перейди по ссылке'],
    [/User already registered|already been registered/i, 'Аккаунт с этой почтой уже есть — войди'],
    [/Password should be at least (\d+) characters?\.?/i, (m, n) => 'Пароль должен быть не короче ' + n + ' символов'],
    [/New password should be different from the old password\.?/i, 'Новый пароль должен отличаться от старого'],
    [/Unable to validate email address[^.]*\.?/i, 'Проверь адрес почты'],
    [/Token has expired or is invalid|otp_expired/i, 'Код устарел или неверный — запроси новый'],
    [/(email )?rate limit exceeded|over_(email_send|request|sms_send)_rate_limit|too many requests/i, 'Слишком много попыток — подожди минуту и попробуй снова'],
    [/JWT expired|invalid JWT|refresh_token_not_found|Invalid Refresh Token[^.]*/i, 'Сессия истекла — войди снова'],
    [/invalid input syntax for type uuid[^\n]*/i, 'Неверная ссылка — такой записи нет'],
    [/invalid input syntax for type [a-z ]+[^\n]*/i, 'Проверь введённое значение'],
    [/duplicate key value violates unique constraint[^\n]*/i, 'Такая запись уже есть'],
    [/new row violates row-level security policy[^\n]*|permission denied for [^\n]*/i, 'Нет прав на это действие'],
    [/violates check constraint[^\n]*/i, 'Проверь заполненные поля'],
    [/violates foreign key constraint[^\n]*/i, 'Связанная запись не найдена — обнови страницу'],
    [/null value in column[^\n]*/i, 'Заполни обязательные поля'],
    [/value too long for type[^\n]*/i, 'Слишком длинный текст'],
    [/Public seller profile not found/i, 'Профиль не найден'],
    [/Owner access required/i, 'Нужны права владельца'],
    [/Lockout|mfa_required/i, 'Нужен вход с кодом из приложения'],
    [/canceling statement due to statement timeout/i, 'Сервер отвечает слишком долго — попробуй ещё раз'],
    [/Failed to fetch|NetworkError[^\n]*|Load failed|Network request failed/i, 'Нет связи с сервером — проверь интернет']
  ];
  const CODES = { invalid_credentials: 'Неверная почта или пароль', email_not_confirmed: 'Почта не подтверждена — открой письмо и перейди по ссылке',
    user_already_exists: 'Аккаунт с этой почтой уже есть — войди', weak_password: 'Пароль слишком простой', '22P02': 'Неверная ссылка или значение',
    '23505': 'Такая запись уже есть', '42501': null, P0002: null, '57014': 'Сервер отвечает слишком долго — попробуй ещё раз' };
  function humanText(text) {
    let s = String(text ?? '');
    for (const [re, to] of PHRASES) s = s.replace(re, to);
    return s;
  }
  function humanError(err) {
    if (err == null) return 'Что-то пошло не так — попробуй ещё раз';
    if (typeof err === 'string') return humanText(err);
    const byCode = err.code && CODES[err.code];
    if (byCode) return byCode;
    const msg = humanText(err.message || err.error_description || err.msg || '');
    return msg || 'Что-то пошло не так — попробуй ещё раз';
  }

  W.gimmiCore = Object.freeze({ esc, money, rpc, lazy, humanError, humanText, version: 156 });
})();
