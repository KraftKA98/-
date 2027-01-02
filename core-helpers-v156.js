/* ГИММИ 156 (AUD-021): общие помощники ядра. Подключается в <head> до всех модулей.
   gimmiCore.esc(value)        — экранирование HTML (& < > " '), как прежний esc главной;
   gimmiCore.money(n)          — цена как на главной и в карточке желания: «12 000 ₽» (разделитель разрядов ru-RU);
   gimmiCore.rpc(name, args, { timeout, retry, module, fn }) — вызов функции Supabase: таймаут (12 с), один повтор при
                                 сетевой ошибке (retry: 0 — без повтора, для изменяющих вызовов), ошибка → reportError;
                                 возвращает data или бросает ошибку;
   gimmiCore.lazy(file, ready) — ленивая загрузка скрипта: один запрос на файл, адрес с номером сборки (?v=…),
                                 после ошибки можно повторить; ready() — проверка, что раздел появился.
   gimmiCore.preload(file)     — 164.3.78: скачать раздел заранее, не выполняя (выполнит lazy()).
   gimmiCore.pages(make, { size, max }) — ГИММИ 158 (AUDIT-079): все строки запроса PostgREST частями по size (1000),
                                 без молчаливой обрезки на max_rows; make() каждый раз строит запрос с устойчивым порядком.
                                 Возвращает { data, error } как обычный запрос.
   gimmiCore.ask({ title, text, value, input, multiline, readonly, ok, cancel, danger, keep }) — ГИММИ 158 (AUDIT-133): окно вместо
                                 системных окон ввода и подтверждения. Promise: введённый текст или null (отмена); с input:false —
                                 true/false. cancel:null — без кнопки отмены (окно «Скопируй ссылку»). В вопросе без поля курсор
                                 стоит на «Отмена»: случайный Enter ничего не подтверждает. danger — кнопка согласия красная.
                                 min, short, send — новый аудит, п. 719: окно ждёт ответа сервера, текст при сбое на месте.
   gimmiCore.wishAttrs(row)    — 164.3.71: марка, модель и срок покупки желания { brand, model, timing, timing_date }.
   gimmiCore.photoLink(bucket, path) — новый аудит, п. 602: временная ссылка на закрытое фото (Promise). Одна на файл:
                                 просьбы одного мига уходят одним запросом, ссылка помнится до выхода из аккаунта.
   gimmiCore.photoLinks(bucket, paths) — то же списком; недоступное фото — null.
   gimmiCore.dealOf(id, offer) — новый аудит, п. 450: сделка желания (действующая; отменённая — пока желание не открыто снова).
   gimmiCore.pdNote()          — 164: ссылка на Политику обработки ПДн в форме (новая вкладка, ввод не теряется).
   gimmiCore.drafts            — 164.3.53: черновики на устройстве; forgetAccount(id) стирает их тексты и фото.
   gimmiCore.again(key[, run]) — новый аудит, п. 527: пометка «прочитать ещё раз» и один повтор после идущего чтения.
   gimmiCore.same([title])     — новый аудит, п. 533: проверка «человек всё ещё там же» перед показом окна после ответа сервера.
   gimmiCore.once(form, data)  — новый аудит, п. 525: номер отправки формы (client_key), повтор после обрыва не создаёт вторую запись.
   gimmiCore.flung(path, speed, size) — новый аудит, п. 435: жест довёл дело до конца или человек передумал (одно правило на сайт).
   Имена верхнего уровня (esc, money, lazyScriptV138 и обработчики onclick) остаются: они ссылаются сюда. */
(function () {
  'use strict';
  const W = window;
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ENTITIES[ch]);
  const money = n => Number(n).toLocaleString('ru-RU') + ' ₽';

  const build = () => { try { return document.querySelector('meta[name=gimmi-build]')?.content || '156'; } catch { return '156'; } };
  const loading = new Map();
  const OUTDATED = 'Вышло обновление. Обнови страницу, чтобы открыть раздел.';
  let outdatedAt = 0;
  /* ГИММИ 164.3.35 (аудит, п. 104): адрес раздела с отпечатком содержимого из <meta name="gimmi-lazy"> (пишет build.mjs:
     «имя.js=хэш» → lazy/имя-хэш.js).
     Вкладка, открытая до выпуска, получает файлы своей сборки, а не новые под старым номером. Нет записи — прежний адрес. */
  let lazyNames = null;
  const lazyName = file => {
    if (!lazyNames) {
      lazyNames = new Map();
      const meta = document.querySelector('meta[name=gimmi-lazy]')?.content || '';
      for (const pair of meta.split(' ')) {
        const [key, hash] = pair.split('=');
        if (/^[\w.-]+\.js$/.test(key || '') && /^[0-9a-f]{10}$/.test(hash || '')) lazyNames.set(key, 'lazy/' + key.slice(0, -3) + '-' + hash + '.js');
      }
    }
    return lazyNames.get(file);
  };
  const lazyUrl = file => { const named = lazyName(file); return named ? './' + named : './' + file + '?v=' + build(); };
  /* 164.3.78 (аудит, п. 088): скачать раздел заранее, не выполняя: выполнит его lazy(). */
  function preload(file) {
    const link = document.createElement('link');
    link.rel = 'preload'; link.as = 'script'; link.href = lazyUrl(file); link.setAttribute('fetchpriority', 'low');
    document.head.append(link);
  }
  function lazy(file, ready) {
    if (!/^[\w.-]+\.js$/.test(String(file))) return Promise.reject(new Error('Неизвестный раздел'));
    if (!loading.has(file)) {
      loading.set(file, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = lazyUrl(file);
        script.onload = () => resolve();
        script.onerror = async () => {
          script.remove();
          /* Аудит 164.3.136, FIX-012: сеть есть, а на сайте уже другая версия — дело не в интернете. */
          const changed = navigator.onLine !== false && await Promise.resolve(W.updateV152?.changed?.()).catch(() => false);
          if (changed) outdatedAt = Date.now();
          loading.delete(file);
          reject(changed ? Object.assign(new Error(OUTDATED), { code: 'gimmi_outdated' }) : new Error('Проверь интернет и повтори загрузку.'));
        };
        document.head.append(script);
      }));
    }
    const own = loading.get(file), work = W.gimmiLate?.needs(file) ? own.then(() => W.gimmiLate.load()) : own;
    // ГИММИ 158 (AUDIT-081): раздел не загрузился или не подходит к открытой сборке — сразу проверяем, не вышло ли обновление.
    const stale = error => { try { window.updateV152?.check(); } catch (e) { report('lazy_stale', 'core-helpers', e); } throw error; };
    return (typeof ready === 'function' ? work.then(() => { const value = ready(); if (!value) throw new Error('Раздел не загрузился'); return value; }) : work).catch(stale);
  }

  /* ГИММИ 159 (AUDIT-017): медленная сеть или режим экономии трафика — фоновые догрузки (голос, города) не запускаются,
     разделы грузятся только по действию человека. */
  const slowNet = () => { const c = navigator.connection; return !!c && (c.saveData === true || /(^|-)2g$|^3g$/.test(String(c.effectiveType || ''))); };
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
    [/(?:new row for relation \S+ )?violates check constraint[^\n]*/i, 'Проверь заполненные поля'],
    [/(?:(?:insert|update)[^\n]* on table \S+ )?violates foreign key constraint[^\n]*/i, 'Связанная запись не найдена — обнови страницу'],
    [/null value in column[^\n]*/i, 'Заполни обязательные поля'],
    [/value too long for type[^\n]*/i, 'Слишком длинный текст'],
    [/Public seller profile not found/i, 'Профиль не найден'],
    [/Owner access required/i, 'Нужны права владельца'],
    [/Lockout|mfa_required/i, 'Нужен вход с кодом из приложения'],
    [/deadlock detected/i, 'Два действия совпали — нажми ещё раз'],
    [/canceling statement due to statement timeout/i, 'Сервер отвечает слишком долго — попробуй ещё раз'],
    /* п. 721: имя ошибки перед текстом («TypeError: …») человеку ничего не говорит — убираем у любого сбоя связи */
    [/\b(?:TypeError|TimeoutError|FetchError|AuthRetryableFetchError): /g, ''],
    [/Failed to fetch(?: \([^)]*\))?|NetworkError[^\n]*|Load failed(?: \([^)]*\))?|Network request failed/i, 'Нет связи с сервером — проверь интернет']
  ];
  const CODES = { invalid_credentials: 'Неверная почта или пароль', email_not_confirmed: 'Почта не подтверждена — открой письмо и перейди по ссылке',
    user_already_exists: 'Аккаунт с этой почтой уже есть — войди', weak_password: 'Пароль слишком простой', '22P02': 'Неверная ссылка или значение',
    '23505': 'Такая запись уже есть', '42501': null, P0002: null, '57014': 'Сервер отвечает слишком долго — попробуй ещё раз' };
  function humanText(text) {
    let s = String(text ?? '');
    // FIX-012: у разделов свои тексты сбоя («Раздел не загрузился. Проверь интернет…») — сразу после находки говорим правду.
    if (Date.now() - outdatedAt < 2000 && /загрузи|загрузк|не получилось открыть|проверь интернет/i.test(s)) return OUTDATED;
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

  /* ГИММИ 157.6 (CL2-DEV-02): реестр хуков вместо новых обёрток глобальных функций.
     hooks.on('request:shown', fn, { order }) — подписка (меньше order — раньше); hooks.run(name, ctx) — вызвать всех.
     Ошибка одного подписчика не мешает остальным и уходит в журнал ошибок. Базовые функции вызывают run в своих точках. */
  const hookMap = new Map();
  const hooks = Object.freeze({
    on(name, fn, options) {
      if (typeof fn !== 'function') return () => {};
      const list = hookMap.get(name) || [];
      const item = { fn, order: Number(options?.order) || 0, module: String(options?.module || '') };
      list.push(item); list.sort((a, b) => a.order - b.order); hookMap.set(name, list);
      return () => { const now = hookMap.get(name) || []; const i = now.indexOf(item); if (i >= 0) now.splice(i, 1); };
    },
    run(name, ctx) {
      for (const item of [...(hookMap.get(name) || [])]) {
        try { item.fn(ctx); } catch (error) { report('hook:' + name, item.module || 'hooks', error); }
      }
    },
    /* ГИММИ 159 (AUDIT-023): по очереди с ожиданием — для точек, где следующий шаг ждёт асинхронного подписчика
       (после refreshAll: проверка двухфакторной защиты, возобновление удаления аккаунта). Ошибка подписчика не прерывает остальных. */
    async runAsync(name, ctx) {
      for (const item of [...(hookMap.get(name) || [])]) {
        try { await item.fn(ctx); } catch (error) { report('hook:' + name, item.module || 'hooks', error); }
      }
    },
    count(name) { return (hookMap.get(name) || []).length; },
    /* ГИММИ 158 (AUDIT-132): подписка на один вызов — например, снять наблюдатель при закрытии окна ('modal:closed'). */
    once(name, fn, options) { const off = hooks.on(name, ctx => { off(); fn(ctx); }, options); return off; }
  });
  /* CL2-DEV-05: делегирование событий — один слушатель на документ по атрибуту data-action вместо onclick.
     actions.on('open-offer', (el, event) => …); разметка: <button data-action="open-offer" data-id="…">.
     164.3.84 (п. 135): другие события — data-action-change, -input, -submit, -toggle (event.preventDefault() — за обработчиком). */
  const actionMap = new Map();
  const actions = Object.freeze({
    on(name, fn) { if (typeof fn === 'function') actionMap.set(String(name), fn); },
    has(name) { return actionMap.has(String(name)); }
  });
  const act = attr => event => {
    const el = event.target?.closest?.('[' + attr + ']');
    if (!el) return;
    const name = el.getAttribute(attr), fn = actionMap.get(name);
    if (!fn) return;
    /* п. 713: блок раскрывается и без нажатия (<details open>) — это событие вызывает только своих подписчиков */
    if (attr === 'data-action-toggle' && !['deal-row', 'push-settings', 'speed-report'].includes(name)) return report('toggle:' + name, 'actions', Error('не из списка'));
    try { fn(el, event); } catch (error) { report('action:' + el.getAttribute(attr), 'actions', error); }
  };
  try {
    document.addEventListener('click', act('data-action'));
    for (const type of ['change', 'input', 'submit', 'toggle']) document.addEventListener(type, act('data-action-' + type), type === 'toggle'); // toggle не всплывает
  } catch { /* вне браузера */ }
  /* CL2-DEV-05: html`…` — шаблон с автоматическим экранированием подстановок. Готовую разметку передают как html.raw(…). */
  const RAW = Symbol('gimmiRaw');
  const part = v => v && v[RAW] ? v.value : Array.isArray(v) ? v.map(part).join('') : esc(v);
  function html(strings, ...values) { let out = strings[0]; for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1]; return { [RAW]: true, value: out, toString() { return out; } }; }
  html.raw = value => ({ [RAW]: true, value: String(value ?? ''), toString() { return this.value; } });
  /* CL2-DEV-06: единая запись ошибки (код, модуль, ошибка). Глобальный reportError остаётся псевдонимом. */
  // CL2-UX-13: склонение существительного после числа: plural(5, 'событие', 'события', 'событий') → «5 событий».
  function pluralV157(n, one, few, many) {
    const a = Math.abs(Math.trunc(Number(n) || 0)), d = a % 10, h = a % 100;
    const w = d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
    return a + ' ' + w;
  }
  // Аудит, п. 099: только слово, без числа — вместо 13 копий в модулях: pluralWord(5, 'голос', 'голоса', 'голосов') → «голосов».
  /* 164.3.45 (п. 099): сумма в рублях; digits — знаков после запятой, space — обычные пробелы. */
  function rubV164(n, { digits = 0, space = false } = {}) {
    const v = Number(n) || 0;
    const s = (digits ? v : Math.round(v)).toLocaleString('ru-RU', { maximumFractionDigits: digits });
    return (space ? s.replace(/\s/g, ' ') : s) + ' ₽';
  }
  const rubWithV164 = opts => n => rubV164(n, opts);
  /* 164.3.82 (п. 099): «сколько времени назад» — одна функция для карточек и уведомлений.
     clock — от шести часов показывать день и время: «сегодня, 09:15», «вчера, 21:40», «12 декабря, 09:15». */
  /* Новый аудит, п. 611: день и время без секунд — «сегодня, 09:15», «вчера, 21:40», «завтра, 09:00», «12 декабря, 09:15». */
  const daysV164 = (d, now, start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate())) => Math.round((start(now) - start(d)) / 86400000);
  const clockV164 = value => new Date(value).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); // «09:15»
  function dayTimeV164(d, now) {
    const days = daysV164(d, now);
    const hm = clockV164(d);
    return (days === 0 ? 'сегодня' : days === 1 ? 'вчера' : days === -1 ? 'завтра' : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })) + ', ' + hm;
  }
  function agoV164(value, { clock = false, now = new Date() } = {}) {
    const d = new Date(value), min = Math.max(0, Math.floor((now - d) / 60000)), hours = Math.floor(min / 60);
    if (!Number.isFinite(+d)) return '';
    if (d - now > 6e4) return dayTimeV164(d, now);
    if (min < 1) return 'только что';
    if (min < 60) return min + ' мин назад';
    if (hours < (clock ? 6 : 24)) return hours + ' ч назад';
    if (clock) return dayTimeV164(d, now);
    const days = daysV164(d, now);
    return days < 31 ? pluralV157(Math.max(1, days), 'день', 'дня', 'дней') + ' назад' : d.toLocaleDateString('ru-RU');
  }
  /* п. 611: срок словами — «14 января, 16:01»; в последние сутки ещё и сколько осталось: «сегодня, 16:01 · ещё 5 ч». */
  function untilV164(value, now = new Date()) {
    const d = new Date(value), min = Math.round((d - now) / 60000);
    return Number.isFinite(+d) ? dayTimeV164(d, now) + (min > 0 && min <= 1440 ? ' · ещё ' + (min < 90 ? min + ' мин' : Math.round(min / 60) + ' ч') : '') : '';
  }
  /* День без времени: «24 декабря». */
  /* year — добавить год, если он не текущий: «31 декабря», но «5 января 2027 г.»; 'full' — год всегда («на ГИММИ с 27 декабря 2026 г.») */
  /* «Декабрь 2026» — заголовок месяца. */
  const monthV164 = value => { const t = new Date(value).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s*г\.$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const dayV164 = (value, year) => { const d = new Date(value); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(year === 'full' || (year && d.getFullYear() !== new Date().getFullYear()) ? { year: 'numeric' } : {}) }); };
  /* «Сегодня», «Вчера», «12 декабря» — строка дня в переписке (п. 490). */
  const dayNameV164 = value => ['Сегодня', 'Вчера'][daysV164(new Date(value), new Date())] || dayV164(value, true);
  /* Коротко для списков: «09:15», «вчера», «25.12». */
  const stampV164 = value => {
    const d = new Date(value), days = Number.isFinite(+d) ? daysV164(d, new Date()) : null;
    return days === null ? '' : days <= 0 ? clockV164(d) : days === 1 ? 'вчера' : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  };
  /* п. 611: время разметкой, точное — в подсказке; deadline — это срок, а не событие. Одна функция на все экраны;
     панель управления и выгрузки показывают точное время сами. */
  function whenV164(value, deadline) {
    const d = new Date(value);
    return html.raw(Number.isFinite(+d) ? `<time datetime="${d.toISOString()}" title="${d.toLocaleString('ru-RU')}">${deadline ? untilV164(d) : agoV164(d, { clock: true })}</time>` : '');
  }
  function uuidV164() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch { /* ignore: нет randomUUID — из случайных байтов */ }
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  function pluralWordV164(n, one, few, many) { return pluralV157(n, one, few, many).replace(/^\d+ /, ''); }
  // CL2-DES-14: фирменный значок состояния на основе рамки логотипа ГИММИ.
  // 1 уголок — желание опубликовано, 2 — есть предложения, 3 — выбран продавец, рамка замкнута — сделка завершена;
  // золотая точка внутри — «нужно твоё действие».
  function statusMarkV157(stage, act) {
    const n = Math.max(1, Math.min(4, Number(stage) || 1));
    const c = ['M3 9V3h6', 'M15 3h6v6', 'M21 15v6h-6', 'M9 21H3v-6'];
    const paths = c.map((d, i) => `<path d="${d}" stroke="${i < n ? (i % 2 ? '#86a58c' : '#2f4a3a') : '#d6dfd2'}"/>`).join('');
    return `<svg class="status-mark-v157" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke-width="2.4" stroke-linecap="round">${paths}${act ? '<circle cx="12" cy="12" r="3" fill="#c9a25a" stroke="none"/>' : ''}</svg>`;
  }
  function stageOfV157(key) {
    const k = String(key || '');
    if (k === 'deal_completed') return 4;
    if (/^(wish_closed|wish_hidden|deal_cancelled|crowd_)/.test(k)) return 0;
    if (k === 'wish_chosen' || k.startsWith('deal_')) return 3;
    if (k === 'wish_choose' || k.startsWith('offer_')) return 2; // п. 760: предложение отправлено — шаг «Предложения»
    return 1;
  }
  function report(code, module, error) {
    try { if (typeof W.reportError === 'function') W.reportError('caught_error', String(module || 'core'), String(code || 'error'), error); } catch { /* ignore: журнал ошибок недоступен */ }
  }

  async function pages(make, { size = 1000, max = 20 } = {}) {
    const data = [];
    for (let page = 0; page < max; page++) {
      const { data: rows, error } = await make().range(page * size, page * size + size - 1);
      if (error) return { data: null, error };
      data.push(...(rows || []));
      if (!rows || rows.length < size) return { data, error: null };
    }
    report('pages_limit', 'core', new Error('Прочитано ' + data.length + ' строк, остальное не загружено'));
    return { data, error: null };
  }

  /* Новый аудит, п. 441: у окна своё имя стиля g-ask (прежнее ask-v158 совпадало с полоской «Уточни у продавца», и её
     отступ уводил окно в левый верхний угол), окно названо своим заголовком (aria-labelledby), а в вопросе без поля
     курсор стоит на «Отмена».
     п. 719: min — короче нельзя, окно просит дописать и текст не стирает; send(текст) — окно ждёт ответа сервера: закрывается
     после успеха и отдаёт ответ, а при сбое показывает ошибку на месте. */
  let askCount = 0;
  /* Повторный аудит, п. 15: второе касание двойного нажатия не достаётся окну, которое только что открылось, и форме под окном,
     которое только что закрылось: раньше оно отвечало «Оставить как есть» или возвращало желание к правке. */
  function noEcho() {
    const end = performance.now() + 400;
    const stop = e => { if (e.timeStamp <= end && (e.detail > 1 || e.pointerType === 'touch')) { e.preventDefault(); e.stopImmediatePropagation(); } };
    W.addEventListener('click', stop, true);
    setTimeout(() => W.removeEventListener('click', stop, true), 450);
  }
  function ask(o = {}) {
    const d = document.createElement('dialog'), asText = o.input !== false, id = 'gAsk' + (++askCount);
    d.className = 'g-ask';
    d.setAttribute('aria-labelledby', id);
    /* keep — главная кнопка «оставить как есть» (cancel), действие (ok) — вторая и тихая. */
    const yes = '<button class="btn' + (o.keep ? ' ghost' : o.danger ? ' warn' : '') + '" value="ok">' + esc(o.ok || 'Готово') + '</button>',
      no = o.cancel === null ? '' : '<button class="btn' + (o.keep ? '' : ' ghost') + '" value="cancel" formnovalidate' + (asText ? '' : ' autofocus') + '>' + esc(o.cancel || 'Отмена') + '</button>';
    d.innerHTML = '<form method="dialog"><h3 id="' + id + '">' + esc(o.title || '') + '</h3>' + (o.text ? '<p class="small muted">' + esc(o.text) + '</p>' : '') +
      (asText ? (o.multiline ? '<textarea class="field" rows="4" maxlength="500"></textarea>' : '<input class="field">') : '') + (o.send || o.min ? '<p class="small g-ask-note" role="alert"></p>' : '') +
      '<div class="g-ask-actions">' + (o.keep ? no + yes : yes + no) + '</div></form>';
    const field = d.querySelector('input,textarea');
    if (field) { field.value = String(o.value ?? ''); field.readOnly = !!o.readonly; field.setAttribute('aria-label', o.title || 'Ответ'); }
    document.body.append(d);
    noEcho();
    d.showModal();
    if (field) { field.focus(); if (!o.send) field.select(); }   // свой неотправленный текст не выделяем: клавиша стёрла бы его
    let job = null, sent = null;
    if (o.send || o.min) {
      const note = d.querySelector('.g-ask-note'), buttons = [...d.querySelectorAll('button')], main = d.querySelector('[value=ok]'), name = main.textContent;
      const wait = on => {
        d.toggleAttribute('data-busy', on);
        for (const b of buttons) b.disabled = on;
        if (field) field.readOnly = on;
        main.textContent = on ? 'Отправляем…' : name;
      };
      const work = async text => {
        wait(true); note.textContent = '';
        try { return (await o.send(text)) ?? true; }
        catch (e) { d.isConnected ? note.textContent = humanError(e) : W.toast(humanError(e)); return null; }
        finally { job = null; wait(false); }
      };
      d.addEventListener('cancel', e => { if (job) e.preventDefault(); });
      d.firstChild.addEventListener('submit', async e => {
        if (e.submitter?.value === 'cancel') return;
        const text = field ? field.value.trim() : '';
        if (text.length < o.min) { e.preventDefault(); note.textContent = o.short || 'Напиши подробнее — хотя бы ' + pluralV157(o.min, 'знак', 'знака', 'знаков'); field.focus(); return; }
        if (!o.send) return;
        e.preventDefault();
        if (job) return;
        sent = await (job = work(text));
        if (sent !== null) d.close(); else (field || main).focus();
      });
    }
    return new Promise(done => d.addEventListener('close', () => {
      const ok = d.returnValue === 'ok';
      noEcho();
      d.remove();
      done(o.send ? job || sent : asText ? (ok ? field.value : null) : ok);
    }, { once: true }));
  }

  /* ГИММИ 159.3 (AUDIT-039): стили, которые модуль добавляет сам, — в слой каскада (по умолчанию legacy, как прежние файлы).
     Один раз на id: повторный вызов возвращает уже добавленный элемент. */
  const style = (id, css, layer = 'legacy') => {
    let node = id ? document.getElementById(id) : null;
    if (node) return node;
    node = document.createElement('style');
    if (id) node.id = id;
    node.textContent = `@layer ${layer}{${css}}`;
    document.head.append(node);
    return node;
  };
  const pdNote = () => html`<p class="g-pd-note">Как мы обрабатываем данные — <a href="./privacy.html" target="_blank" rel="noopener">Политика обработки персональных данных</a></p>`;
  // Аудит, п. 090: одна шина изменений страницы вместо своего наблюдателя за всем документом в каждом модуле.
  // gimmiCore.dom.on(fn, { attributes: [...], text: true }) — fn(records) получает изменения состава (childList),
  // а также атрибутов из своего списка и текста, если они заказаны; чужие записи модулю не передаются.
  // PERF-001: { match: 'селектор' } — звать, только когда на страницу добавлено подходящее (или у него сменился заказанный
  // атрибут); { inside: 'селектор' } — ещё и когда меняется содержимое подходящего. Второй аргумент fn — seek(селектор):
  // готовый список добавленных элементов, общий на всех. Данные или аккаунт сменились без перерисовки — каждый такой модуль
  // получает один проход с пустым списком записей: seek тогда ищет по всей странице.
  const domSubs = new Map();
  let domObs = null;
  function domOptions() {
    const names = new Set(); let text = false;
    for (const o of domSubs.values()) { o.attributes.forEach(n => names.add(n)); text = text || o.text; }
    return { childList: true, subtree: true, ...(names.size ? { attributes: true, attributeFilter: [...names] } : {}), ...(text ? { characterData: true } : {}) };
  }
  function domStart() {
    if (typeof MutationObserver !== 'function' || !document.body) return;
    domObs = domObs || new MutationObserver(records => {
      const list = [], rest = [], added = new Set(), places = new Set(), found = new Map();
      for (const r of records) {
        if (r.type !== 'childList') { rest.push(r); continue; }
        list.push(r); places.add(r.target);
        for (const n of r.addedNodes) if (n.nodeType === 1 && n.isConnected) added.add(n);
      }
      for (const n of added) for (let p = n.parentElement; p; p = p.parentElement) if (added.has(p)) { added.delete(n); break; }
      const once = (key, make) => { if (!found.has(key)) found.set(key, make()); return found.get(key); };
      const seek = sel => once(sel, () => {
        const out = [];
        for (const n of added) { if (n.matches(sel)) out.push(n); if (n.firstElementChild) out.push(...n.querySelectorAll(sel)); }
        return out;
      });
      const touched = sel => once('<' + sel, () => [...places].some(n => n.closest?.(sel)));
      for (const [fn, o] of [...domSubs]) {
        try {
          const near = o.match && (r => r.target.matches?.(o.match) || (o.inside && r.target.closest?.(o.inside)));
          const own = rest.filter(r => (r.type === 'attributes' ? o.attributes.includes(r.attributeName) : o.text) && (!near || near(r)));
          const use = list.length && (!near || seek(o.match).length || (o.inside && touched(o.inside))) ? [...list, ...own] : own;
          if (use.length) fn(use, seek);
        } catch (e) { report('dom_bus', 'core-helpers', e); }
      }
    });
    domObs.observe(document.body, domOptions());   // повторный вызов для того же узла только обновляет список
  }
  const domSweep = () => {
    for (const [fn, o] of [...domSubs]) if (o.match) try { fn([], sel => [...document.querySelectorAll(sel)]); } catch (e) { report('dom_bus', 'core-helpers', e); }
  };
  document.addEventListener('gimmi:refreshed', domSweep);
  document.addEventListener('gimmi:account', domSweep);
  const dom = Object.freeze({
    on(fn, { attributes = [], text = false, match = '', inside = '' } = {}) {
      if (typeof fn !== 'function') return () => {};
      domSubs.set(fn, { attributes: [...attributes], text: !!text, match, inside });
      if (document.body) domStart(); else document.addEventListener('DOMContentLoaded', domStart, { once: true });
      return () => domSubs.delete(fn);
    }
  });
  /* 164.3.53 (п. 301): черновики на устройстве — тексты в localStorage под прежними ключами, фото в IndexedDB (drafts-v164.js). */
  const drafts = Object.freeze({
    read(key) { try { const raw = localStorage.getItem(key); return raw == null ? null : JSON.parse(raw); } catch { return null; } },
    write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
    remove(key) { try { localStorage.removeItem(key); } catch { /* ignore: хранилище недоступно */ } },
    keys(part) { try { return Object.keys(localStorage).filter(k => k.includes(part)); } catch { return []; } },
    // При удалении аккаунта: тексты и фото черновиков с его id.
    async forgetAccount(actor) {
      if (!/^[0-9a-f-]{36}$/i.test(String(actor || ''))) return 0;
      const own = drafts.keys(actor); own.forEach(drafts.remove);
      let n = own.length;
      try {
        n += await window.gimmiDrafts.forgetAccount(actor);
      } catch (e) { report('drafts_forget', 'core-helpers', e); }
      return n;
    }
  });
  /* 164.3.71 (аудит, п. 091): марка, модель и срок покупки — поле желания attributes, его вычисляет база (gimmi_wish_attributes).
     Описание разбирается только здесь и только у записи без поля: предпросмотр, группа, шаблон спроса, данные прежней версии. */
  function wishAttrs(row) {
    if (row?.attributes) return { brand: '', model: '', timing: '', timing_date: '', ...row.attributes };
    const text = String(row?.description || '');
    const line = label => (text.match(new RegExp('^[ \\t]*' + label + '[ \\t]*:[ \\t]*([^\\r\\n]+)', 'm'))?.[1] || '').trim();
    const when = /^Срок покупки: (Сегодня|На этой неделе|Не спешу)(?:\r?\nДата выбора срока: (\d{4}-\d\d-\d\d))?(?:\r?\n|$)/.exec(text) || [];
    return { brand: line('Бренд / марка'), model: line('Модель'), timing: when[1] || '', timing_date: when[2] || '' };
  }
  /* Новый аудит, п. 602: закрытые фото (предложения, профиль). Раньше каждая перерисовка просила новую ссылку на каждое фото:
     20 запросов на одно открытие желания, а новый адрес заставлял браузер скачивать то же фото заново. Ссылка живёт час,
     отдаём её 50 минут — только из памяти вкладки: на устройстве не сохраняется, при смене аккаунта забывается. */
  const photoLinks = new Map();
  let photoAsk = null, photoOwner = '';
  async function photoFlush() {
    const work = photoAsk;
    photoAsk = null;
    await Promise.all([...work].map(async ([bucket, list]) => {
      try {
        const { data, error } = await db.storage.from(bucket).createSignedUrls(list.map(x => x.path), 3600);
        if (error) throw error;
        const urls = new Map((data || []).map(d => [d.path, d.signedUrl]));
        for (const x of list) urls.get(x.path) ? x.done(urls.get(x.path)) : x.fail(Error('Фото недоступно'));
      } catch (e) { for (const x of list) x.fail(e); }
    }));
  }
  function photoLink(bucket, path) {
    const owner = (typeof user !== 'undefined' && user?.id) || '', key = bucket + '/' + path;
    if (photoOwner !== owner) { photoLinks.clear(); photoOwner = owner; }
    const known = photoLinks.get(key);
    if (known?.until > Date.now()) return known.url;
    const url = new Promise((done, fail) => {
      if (!photoAsk) { photoAsk = new Map(); setTimeout(photoFlush); }
      if (!photoAsk.has(bucket)) photoAsk.set(bucket, []);
      photoAsk.get(bucket).push({ path, done, fail });
    });
    photoLinks.set(key, { until: Date.now() + 50 * 60e3, url });
    url.catch(() => { if (photoLinks.get(key)?.url === url) photoLinks.delete(key); }); // не вышло — в следующий раз спросим снова
    return url;
  }
  const linksOf = async (bucket, paths) => (await Promise.allSettled(paths.map(p => photoLink(bucket, p)))).map(x => x.value || null);
  globalThis.document?.addEventListener?.('gimmi:account', () => photoLinks.clear()); // модуль читают и тесты без страницы
  /* Новый аудит, п. 450: сделка желания. Занимает желание действующая (идёт или завершена); отменённую показываем, только пока
     желание не открыто снова. offerId — для строки одного предложения: у сорванной сделки её предложение своё место помнит. */
  function dealOf(requestId, offerId) {
    const all = typeof deals === 'undefined' ? [] : deals.filter(d => d.request_id === requestId), live = all.find(d => d.status !== 'cancelled');
    if (live || !all.length) return live;
    const own = offerId && all.find(d => d.offer_id === offerId), r = requests.find(x => x.id === requestId);
    return own || (r && (r.status === 'open' || r.expired_at) ? undefined : all[0]);
  }
  /* Новый аудит, п. 527: «прочитать ещё раз». Чтение уже идёт, а данные изменились (пришло сообщение) — again(ключ) ставит
     пометку; когда чтение закончилось, again(ключ, повтор) снимает её и повторяет один раз. */
  const marks = new Set();
  const again = (key, run) => (run ? marks.delete(key) && run() : marks.add(key));
  /* Новый аудит, п. 533: проверка перед показом окна, которое ждало ответ сервера.
     Проверяем не только место и аккаунт, но и поколение места: уход и возвращение в то же окно
     не дают опоздавшему ответу перехватить его. Перерисовка на том же месте не отменяет ответ.
     same(1) убирает только собственную заготовку. */
  const viewOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const viewPlace = () => (viewCurrentV50?.key || 'page:' + mode) + (viewOpen() ? '|' + (document.querySelector('#modal .modalhead h2')?.textContent || '').replace(/[^\p{L}\p{N}]+/gu, '') : '');
  let lastPlace = null, placeGeneration = 0;
  function trackPlace() {
    const next = viewPlace();
    if (lastPlace !== next) { lastPlace = next; placeGeneration++; }
    return placeGeneration;
  }
  /* Хуки уже существуют: не нужен ни наблюдатель за всем документом, ни свой таймер навигации. */
  for (const event of ['view:entered', 'modal:opened', 'modal:closed', 'navigate:after'])
    hooks.on(event, () => { if (lastPlace !== null) trackPlace(); }, { module: 'core-helpers-v156', order: -500 });
  const same = title => {
    let placed = 0, note = 0;
    if (title != null && !viewOpen()) {
      W.modal({ title, body: '<div class="loader">Загружаем…</div>' });
      placed = 1;
    }
    const stamp = accountStampV29(), generation = trackPlace();
    const current = () => trackPlace() === generation && accountCurrentV29(stamp);
    /* Подсказка о медленном ответе тоже относится только к месту, где запрос начали. */
    if (title != null && !placed) note = setTimeout(() => { if (current()) W.toast('Загружаем…'); }, 700);
    return end => {
      clearTimeout(note);
      const ok = current();
      if (ok && end && placed) W.closeModal();
      return ok;
    };
  };
  /* Новый аудит, п. 525: номер отправки формы. once(форма, данные) дописывает к данным client_key — один и тот же, пока данные
     те же и ответа «готово» не было; сервер по нему узнаёт повтор после оборванного ответа и вторую запись не создаёт
     (gimmi_once в базе). once.done(форма) после успеха забывает номер; once.lost(ошибка) — текст для человека, когда ответа не было. */
  const once = (form, data) => {
    const text = JSON.stringify(data);
    if (form.sendText !== text) { form.sendText = text; form.sendKey = uuidV164(); }
    return { ...data, client_key: form.sendKey };
  };
  once.done = form => { if (form) form.sendText = form.sendKey = ''; };
  once.lost = error => (error?.code === '408' || error?.name === 'TimeoutError' || network(error) ? 'Не знаем, дошло ли. Нажми ещё раз — второй записи не будет.' : '');
  /* Новый аудит, п. 435: одно решение на все жесты — «бросил» или «передумал». Считаем, куда вещь долетела бы сама
     (скорость, пикселей в миллисекунду), и сравниваем с порогом: 120 px или 35 % размера, что меньше. */
  const flung = (path, speed, size) => path + speed * 170 > Math.min(120, size * 0.35);
  W.gimmiCore = Object.freeze({ flung, again, same, once, dealOf, photoLink, photoLinks: linksOf, wishAttrs, dom, drafts, esc, money, pdNote, rpc, lazy, preload, pages, ask, humanError, humanText, hooks, actions, html, report, slowNet, style, when: whenV164, until: untilV164, day: dayV164, dayName: dayNameV164, clock: clockV164, stamp: stampV164, month: monthV164, plural: pluralV157, pluralWord: pluralWordV164, rub: rubV164, ago: agoV164, rubWith: rubWithV164, uuid: uuidV164, statusMark: statusMarkV157, stageOf: stageOfV157, version: 157 });
})();
