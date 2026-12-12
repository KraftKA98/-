/* Гимми v123 — текст голосового сообщения: «Показать текст».
   Под проигрывателем голосового (voice-v55.js) добавляется отдельный блок с кнопкой; сам проигрыватель и соседние
   элементы управления не трогаются. Текст запрашивается только по явному нажатию.
   • Страница передаёт серверу только вид переписки и идентификатор сообщения — без ссылок и путей к файлу.
   • Права проверяет сервер при каждом показе. Готовый текст хранится на сервере и повторно не распознаётся.
   • Перед первой отправкой записи на распознавание пользователю называют сервис и место обработки и просят согласие.
   • Сервис распознавания пока не подключён: по нажатию показывается «Расшифровка пока недоступна» с пояснением.
   На устройстве хранится только отметка о согласии (отдельно для аккаунта); тексты на устройстве не сохраняются. */
(() => {
  'use strict';
  if (typeof db === 'undefined' || !document.getElementById('modal')) return;
  const FN = 'gimi-voice-text-v123', RPC = 'gimi_voice_text_v123', CONSENT = 'gimi_voice_text_v123:';
  const POLL_MS = 3000, POLL_MAX = 100, INFO_OK_MS = 5 * 60 * 1000, INFO_OFF_MS = 60 * 1000;
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const stampNow = () => typeof accountStampV29 === 'function' ? accountStampV29() : String(me());
  const current = stamp => typeof accountCurrentV29 === 'function' ? accountCurrentV29(stamp) : stamp === String(me());
  const missing = error => ['PGRST202', '42883', '3F000'].includes(error?.code) || /Could not find the function|does not exist/i.test(error?.message || '');
  const items = new Map();    // «отметка аккаунта|вид|сообщение» → состояние блока
  const known = new Set();    // сообщения, у которых был показан проигрыватель: это голосовые
  const drawn = new WeakMap(); // что уже нарисовано в блоке — чтобы не перерисовывать без изменений
  let owner = null, infoCache = null;

  /* ---------- Сервер ---------- */
  async function getText(kind, id) {
    const { data, error } = await db.rpc(RPC, { p_action: 'get', p_data: { kind, message_id: id } });
    if (error) throw error;
    return data || { status: 'none' };
  }
  async function invoke(body) {
    if (!db.functions?.invoke) return { status: 'unavailable', reason: 'not_deployed' };
    const { data, error } = await db.functions.invoke(FN, { body });
    if (!error) return data && typeof data === 'object' && data.status ? data : { status: 'unavailable', reason: 'not_deployed' };
    const response = error.context, code = Number(response?.status) || 0;
    if (!code) throw Object.assign(new Error('Нет связи с сервером'), { offline: true });
    if (code === 404) return { status: 'unavailable', reason: 'not_deployed' };
    let parsed = null;
    try { parsed = await response.clone().json(); } catch { /* ответ без тела */ }
    if (parsed && typeof parsed === 'object' && parsed.status) return parsed;
    if (code === 401) return { status: 'auth' };
    if (code === 403) return { status: 'forbidden' };
    throw new Error('Сервер не ответил');
  }
  async function info(stamp) {
    if (infoCache && infoCache.stamp === stamp && Date.now() - infoCache.at < (infoCache.data.status === 'available' ? INFO_OK_MS : INFO_OFF_MS)) return infoCache.data;
    const data = await invoke({ action: 'info' });
    if (current(stamp)) infoCache = { stamp, at: Date.now(), data };
    return data;
  }

  /* ---------- Согласие на отправку записи во внешний сервис: отметка на устройстве, отдельно для аккаунта ---------- */
  const consentMark = provider => [provider?.title, provider?.where, provider?.external ? 1 : 0].join('|');
  const consentMemory = new Map();
  function consented(provider) {
    const uid = me(); if (!uid) return false;
    let mark = consentMemory.get(uid) || '';
    try { mark = localStorage.getItem(CONSENT + uid) || mark; } catch { /* хранилище недоступно — согласие действует до закрытия вкладки */ }
    return mark === consentMark(provider);
  }
  function remember(provider) {
    const uid = me(); if (!uid) return;
    consentMemory.set(uid, consentMark(provider));
    try { localStorage.setItem(CONSENT + uid, consentMark(provider)); } catch { /* останется в памяти вкладки */ }
  }

  /* ---------- Отрисовка блока ---------- */
  const keyOf = (stamp, kind, id) => stamp + '|' + kind + '|' + id;
  const blocksOf = (kind, id) => [...document.querySelectorAll(`[data-voice-text-v123="${CSS.escape(id)}"]`)].filter(block => block.dataset.kind === kind);
  const button = (act, text, cls = 'mini-link') => `<button type="button" class="${cls}" data-voice-text-act="${act}">${text}</button>`;
  const whereText = provider => provider?.external
    ? `в сервис распознавания речи «${safe(provider.title)}»${provider.where ? ' (' + safe(provider.where) + ')' : ''}`
    : `на распознавание на серверах Гимми${provider?.where ? ' (' + safe(provider.where) + ')' : ''}`;
  const OFF = {
    disabled: 'Распознавание речи сейчас выключено. Запись никуда не отправлялась — её можно прослушать как обычно.',
    default: 'Распознавание речи на сайте ещё не подключено. Запись никуда не отправлялась — её можно прослушать как обычно.'
  };
  function markup(item) {
    const state = text => `<p class="small voice-text-state-v123" role="status">${text}</p>`;
    switch (item?.phase) {
      case 'loading': return state('Проверяем…');
      case 'consent': return `<div class="small voice-text-consent-v123" role="group" aria-label="Согласие на распознавание"><p>Чтобы получить текст, запись будет отправлена ${whereText(item.provider)}. Готовый текст сохранится в Гимми и будет виден участникам этой переписки.</p>${button('agree', 'Отправить на распознавание', 'btn ghost')}${button('hide', 'Не отправлять')}</div>`;
      case 'pending': return state('Текст готовится… Обычно это занимает до минуты.') + `<div class="voice-text-actions-v123">${button('hide', 'Скрыть')}</div>`;
      case 'ready': return `<p class="voice-text-body-v123" lang="${safe(item.language || 'ru')}">${item.text ? safe(item.text) : '<span class="muted">Речь в записи не распознана.</span>'}</p><p class="small voice-text-note-v123">Распознано автоматически${item.providerTitle ? ' · ' + safe(item.providerTitle) : ''}. Возможны неточности — сверяйте важное с записью.</p><div class="voice-text-actions-v123">${button('hide', 'Скрыть текст')}</div>`;
      case 'failed': return state(item.retry ? 'Не удалось получить текст.' : 'Не удалось получить текст. Попробуйте позже.') + `<div class="voice-text-actions-v123">${item.retry ? button('retry', 'Повторить') : ''}${button('hide', 'Скрыть')}</div>`;
      case 'unavailable': return `<p class="small voice-text-state-v123" role="status"><b>Расшифровка пока недоступна</b></p><p class="small voice-text-note-v123">${OFF[item.reason] || OFF.default}</p><div class="voice-text-actions-v123">${button('hide', 'Скрыть')}</div>`;
      case 'unsupported': return state(item.reason === 'duration' ? `Запись длиннее ${Number(item.limit) || 180} секунд — такие пока не распознаются.` : item.reason === 'size' ? 'Запись слишком большая для распознавания.' : 'Этот формат записи пока не распознаётся.') + `<div class="voice-text-actions-v123">${button('hide', 'Скрыть')}</div>`;
      case 'limited': return state(item.reason === 'budget' ? 'На сегодня общий лимит расшифровок исчерпан. Попробуйте завтра.' : 'Слишком много расшифровок за короткое время. Попробуйте позже.') + `<div class="voice-text-actions-v123">${button('hide', 'Скрыть')}</div>`;
      case 'gone': return state('Запись недоступна.');
      case 'error': return state(safe(item.message || 'Не удалось получить текст.')) + `<div class="voice-text-actions-v123">${button('retry', 'Повторить')}${button('hide', 'Скрыть')}</div>`;
      default: return button('show', 'Показать текст');
    }
  }
  function draw(kind, id, stamp) {
    const item = items.get(keyOf(stamp, kind, id));
    let changed = false;
    for (const block of blocksOf(kind, id)) {
      const html = markup(item);
      if (drawn.get(block) === html) continue;
      const act = block.contains(document.activeElement) ? document.activeElement.dataset?.voiceTextAct : '';
      drawn.set(block, html); block.innerHTML = html; changed = true;
      if (act) (block.querySelector(`[data-voice-text-act="${act}"]`) || block.querySelector('[data-voice-text-act]'))?.focus({ preventScroll: true });
    }
    if (changed) keepBottom();
  }
  /* Блок меняет высоту переписки. Если она была прижата к последним сообщениям, оставляем её прижатой —
     тем же способом, что и сама переписка; иначе при следующем нажатии список сдвинется под пальцем. */
  function keepBottom() {
    try {
      const chat = typeof currentVisibleChatV54 === 'function' ? currentVisibleChatV54() : null;
      if (chat?.followBottom && typeof positionChatV37 === 'function') positionChatV37(chat, null, true);
    } catch { /* положение переписки не изменится */ }
  }
  function set(kind, id, stamp, patch) {
    if (!current(stamp)) return null;
    const key = keyOf(stamp, kind, id), item = { ...(items.get(key) || {}), ...patch };
    items.set(key, item); draw(kind, id, stamp);
    return item;
  }

  /* ---------- Ход работы ---------- */
  const failure = (kind, id, stamp, error) => set(kind, id, stamp, { phase: 'error', busy: false, message: error?.offline || (!error?.code && /Failed to fetch|NetworkError|Load failed/i.test(String(error?.message || ''))) ? 'Нет связи с сервером. Проверьте интернет и повторите.' : /[а-яё]/i.test(String(error?.message || '')) ? String(error.message) : 'Не удалось получить текст. Повторите попытку.' });
  function apply(kind, id, stamp, got) {
    if (got.status === 'ready') { stopPoll(keyOf(stamp, kind, id)); set(kind, id, stamp, { phase: 'ready', busy: false, text: String(got.text || ''), language: got.language || '', providerTitle: got.provider_title || '' }); return true; }
    if (got.status === 'pending') { set(kind, id, stamp, { phase: 'pending', busy: false }); poll(kind, id, stamp); return true; }
    if (got.status === 'failed' && !got.can_retry) { stopPoll(keyOf(stamp, kind, id)); set(kind, id, stamp, { phase: 'failed', busy: false, retry: false }); return true; }
    return false;
  }
  async function show(kind, id, force = false) {
    const stamp = stampNow(), key = keyOf(stamp, kind, id);
    if (!me() || items.get(key)?.busy) return;
    set(kind, id, stamp, { phase: 'loading', busy: true });
    try {
      const got = await getText(kind, id);
      if (!current(stamp)) return;
      if (apply(kind, id, stamp, got)) return;
      /* Текста ещё нет (или прошлая попытка не удалась): нужно распознавание. */
      const about = await info(stamp);
      if (!current(stamp)) return;
      if (about.status === 'auth') return set(kind, id, stamp, { phase: 'error', busy: false, message: 'Сессия истекла. Войдите заново и повторите.' });
      if (about.status !== 'available') return set(kind, id, stamp, { phase: 'unavailable', busy: false, reason: about.reason || '' });
      if (!force && !consented(about.provider)) return set(kind, id, stamp, { phase: 'consent', busy: false, provider: about.provider });
      remember(about.provider);
      const started = await invoke({ action: 'start', kind, message_id: id });
      if (!current(stamp)) return;
      switch (started.status) {
        case 'pending': set(kind, id, stamp, { phase: 'pending', busy: false }); poll(kind, id, stamp); return;
        case 'ready': { const ready = await getText(kind, id); if (current(stamp) && !apply(kind, id, stamp, ready)) set(kind, id, stamp, { phase: 'failed', busy: false, retry: true }); return; }
        case 'failed': return set(kind, id, stamp, { phase: 'failed', busy: false, retry: !!started.can_retry });
        case 'unsupported': return set(kind, id, stamp, { phase: 'unsupported', busy: false, reason: started.reason, limit: started.limit_seconds });
        case 'limited': return set(kind, id, stamp, { phase: 'limited', busy: false, reason: started.reason });
        case 'forbidden': return set(kind, id, stamp, { phase: 'gone', busy: false });
        case 'auth': return set(kind, id, stamp, { phase: 'error', busy: false, message: 'Сессия истекла. Войдите заново и повторите.' });
        default: infoCache = null; return set(kind, id, stamp, { phase: 'unavailable', busy: false, reason: started.reason || '' });
      }
    } catch (error) {
      if (!current(stamp)) return;
      if (missing(error)) return set(kind, id, stamp, { phase: 'unavailable', busy: false, reason: 'not_ready' });
      if (error?.code === '42501') return set(kind, id, stamp, { phase: 'gone', busy: false });
      failure(kind, id, stamp, error);
    }
  }
  /* Пока текст готовится, спрашиваем сервер раз в несколько секунд — только пока блок на экране. */
  const timers = new Map();
  function stopPoll(key) { clearTimeout(timers.get(key)); timers.delete(key); }
  function poll(kind, id, stamp, tries = 0) {
    const key = keyOf(stamp, kind, id);
    if (timers.has(key) && tries === 0) return;
    timers.set(key, setTimeout(async () => {
      timers.delete(key);
      if (!current(stamp) || items.get(key)?.phase !== 'pending' || !blocksOf(kind, id).length) return;
      if (tries >= POLL_MAX) return void set(kind, id, stamp, { phase: 'failed', retry: true });
      try {
        const got = await getText(kind, id);
        if (!current(stamp) || items.get(key)?.phase !== 'pending') return;
        if (got.status === 'ready' || got.status === 'pending' || (got.status === 'failed' && !got.can_retry)) { if (apply(kind, id, stamp, got) && got.status === 'pending') poll(kind, id, stamp, tries + 1); return; }
        set(kind, id, stamp, { phase: 'failed', retry: true });
      } catch (error) {
        if (!current(stamp)) return;
        if (error?.code === '42501') return void set(kind, id, stamp, { phase: 'gone' });
        poll(kind, id, stamp, tries + 1);   /* сбой связи: спросим ещё раз */
      }
    }, POLL_MS));
  }

  /* Переписка сама прижимается к последним сообщениям и может сдвинуться между нажатием и отпусканием кнопки мыши.
     Тогда браузер отдаёт щелчок не кнопке, а её общему предку. Нажатие, начатое на кнопке и законченное
     в той же точке экрана, засчитываем этой кнопке. */
  let armed = null;
  document.addEventListener('pointerdown', event => {
    const control = event.target.closest?.('[data-voice-text-act]');
    armed = control ? { control, x: event.clientX, y: event.clientY, at: Date.now() } : null;
  }, true);
  document.addEventListener('click', event => {
    let control = event.target.closest?.('[data-voice-text-act]');
    if (!control && armed && armed.control.isConnected && Date.now() - armed.at < 1500 && event.target.contains?.(armed.control) && Math.hypot(event.clientX - armed.x, event.clientY - armed.y) < 8) control = armed.control;
    armed = null;
    const block = control?.closest('[data-voice-text-v123]');
    if (!block || control.disabled) return;
    event.preventDefault();
    const kind = block.dataset.kind, id = block.dataset.voiceTextV123, stamp = stampNow(), act = control.dataset.voiceTextAct;
    if (act === 'hide') { stopPoll(keyOf(stamp, kind, id)); items.delete(keyOf(stamp, kind, id)); draw(kind, id, stamp); return; }
    show(kind, id, act === 'agree');
  });

  /* ---------- Блок под проигрывателем ---------- */
  function decorate() {
    const uid = me();
    if (owner !== uid) { owner = uid; items.clear(); known.clear(); infoCache = null; for (const key of [...timers.keys()]) stopPoll(key); }
    if (!uid) { document.querySelectorAll('[data-voice-text-v123]').forEach(block => block.remove()); return; }
    const stamp = stampNow();
    if (known.size > 4000) known.clear();
    for (const cell of document.querySelectorAll('#chatMessages [data-voice-message-v55], #directMessagesV237 [data-voice-message-v55]')) {
      const id = cell.dataset.voiceMessageV55, kind = cell.closest('#directMessagesV237') ? 'direct' : 'offer', key = keyOf(stamp, kind, id);
      if (!id) continue;
      if (cell.firstElementChild) known.add(key);
      if (!known.has(key) || cell.parentElement.querySelector(`:scope > [data-voice-text-v123="${CSS.escape(id)}"]`)) continue;
      const block = document.createElement('div');
      block.className = 'voice-text-v123'; block.dataset.voiceTextV123 = id; block.dataset.kind = kind;
      cell.insertAdjacentElement('afterend', block);   /* после проигрывателя и его кнопок, сам проигрыватель не меняется */
      draw(kind, id, stamp);
      if (items.get(key)?.phase === 'pending') poll(kind, id, stamp);
    }
  }
  const safely = () => { try { decorate(); } catch { /* блок появится при следующем обновлении переписки */ } };
  if (typeof loadVoiceMessagesV55 === 'function') {
    const base = loadVoiceMessagesV55;
    loadVoiceMessagesV55 = async function () {
      const result = await base.apply(this, arguments);
      safely();
      return result;
    };
  }
  if (typeof MutationObserver === 'function') {
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; setTimeout(() => { queued = false; safely(); }, 60); }).observe(document.getElementById('modal'), { childList: true, subtree: true });
  }

  window.gimiVoiceTextV123 = { refresh: safely, state: (kind, id) => { const item = items.get(keyOf(stampNow(), kind, id)); return item ? item.phase : 'idle'; } };
})();
