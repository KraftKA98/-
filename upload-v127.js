/* Гимми 127 — состояние загрузки каждого вложения и повтор только неудавшейся загрузки.
   Где работает: файл в личном чате (один на сообщение, как и раньше), голосовое сообщение в личном чате и в переписке
   по предложению, фото в форме предложения (до пяти файлов — место, где несколько файлов уже предусмотрено).
   Что видно по каждому вложению: название, размер, предпросмотр (для фото), состояние и доступные действия.
   Состояния: «Ожидает загрузки» → «Загружается» (настоящий прогресс передачи; без процента, если браузер его не сообщает) →
   «Данные переданы — хранилище сохраняет файл» → «Файл загружен — сохраняем сообщение» → сообщение в переписке.
   При сбое: «Не удалось загрузить» с причиной («Повторить» / «Убрать»), «Отменено» («Повторить» / «Убрать»),
   «Готов к отправке» — файл уже в хранилище, а сообщение не сохранилось (повторная отправка файл заново не загружает).
   Прежняя логика не переписана: модуль оборачивает общую загрузку uploadFileV54, отправку sendChatComfortV54 и вызовы
   сохранения сообщения. Форматы, размеры, число файлов, пути, проверки сервера и защита от дублей — прежние.
   • Загрузка идёт запросом с ключом входа самого пользователя (как и раньше); секретных ключей на странице нет.
   • Отмена, «Убрать», закрытие переписки, выход и смена аккаунта прерывают запрос; поздний ответ ничего не меняет.
   • На устройстве (в хранилище вкладки, отдельно для аккаунта) лежит только отметка о неотправленном вложении:
     название, размер и путь. После перезагрузки по ней показывается честное «выбери файл заново».
   • В аналитику и журналы не попадают ни содержимое, ни названия файлов, ни ключи, ни ссылки. */
(() => {
  'use strict';
  if (typeof uploadFileV54 !== 'function' || typeof sendChatComfortV54 !== 'function' || typeof accountStampV29 !== 'function' || typeof db === 'undefined' || !document.getElementById('modal')) return;

  const FILES = 'hochu-chat-files-v30', VOICE = 'hochu-voice-v55', PHOTOS = 'hochu-offer-images';
  const KEY = 'gimi_upload_v127:', MARK_TTL = 24 * 3600 * 1000;
  const STALL_MS = 60000, ANSWER_MS = 90000;
  const items = new Set(), byDraft = new WeakMap();
  let counter = 0;

  /* ---------- Тексты ---------- */
  const T = {
    waiting: 'Ожидает загрузки', waitingHint: 'Загрузка начнётся при отправке сообщения.',
    uploading: 'Загружается', checking: 'Проверяем, сохранился ли файл…',
    stored: 'Данные переданы — хранилище сохраняет файл…', saving: 'Файл загружен — сохраняем сообщение…',
    ready: 'Готов к отправке', failed: 'Не удалось загрузить', cancelled: 'Отменено',
    readyHint: 'Файл уже в хранилище. Нажми «Отправить» — повторно он загружаться не будет.',
    existedHint: 'Файл уже был в хранилище — повторная передача не понадобилась. Нажми «Отправить».',
    cancelledHint: 'Загрузка остановлена. Вложение осталось в сообщении: можно повторить или убрать.',
    network: 'Нет соединения с интернетом. Проверь связь и нажми «Повторить».',
    stalled: 'Сеть не отвечает: передача остановилась. Проверь связь и нажми «Повторить».',
    cancel: 'Загрузка отменена',
    session: 'Вход в аккаунт истёк. Войди заново и повтори загрузку.',
    sessionNet: 'Не удалось подтвердить вход: нет связи. Проверь интернет и нажми «Повторить».',
    denied: 'Нет доступа: переписка недоступна, аккаунт ограничен или достигнут предел числа файлов.',
    tooBig: 'Файл больше допустимого размера.', badType: 'Формат файла не поддерживается.',
    rate: 'Слишком много загрузок подряд. Подожди минуту и нажми «Повторить».'
  };
  const short = (text, max = 60) => { const s = String(text || '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s; };
  const sizeText = bytes => { const n = Number(bytes) || 0; return n >= 1048576 ? (Math.round(n / 104857.6) / 10).toLocaleString('ru-RU') + ' МБ' : Math.max(1, Math.ceil(n / 1024)) + ' КБ'; };
  const quoted = item => item.kind === 'voice' ? 'Голосовое сообщение' : 'Файл «' + short(item.name, 40) + '»';
  const sentence = text => { const s = String(text || '').trim(); return !s || /[.!?…»]$/.test(s) ? s : s + '.'; };
  const lostAnswer = error => /failed to fetch|networkerror|load failed|network request failed|fetch/i.test(String(error?.message || error || '')) || navigator.onLine === false;

  /* ---------- Отметка о неотправленном вложении (хранилище вкладки, отдельно для аккаунта) ---------- */
  function marks(actor) { try { const data = JSON.parse(sessionStorage.getItem(KEY + actor) || '{}'); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; } catch { return {}; } }
  function writeMarks(actor, data) { try { if (Object.keys(data).length) sessionStorage.setItem(KEY + actor, JSON.stringify(data)); else sessionStorage.removeItem(KEY + actor); } catch { /* хранилище недоступно: после перезагрузки пояснения не будет */ } }
  function saveMark(item) {
    if (!item.actor || !item.chatId || item.dead) return;
    const data = marks(item.actor);
    data[item.chatKind + ':' + item.chatId] = { kind: item.kind, name: short(item.name, 120), size: item.size, stage: item.state, path: item.attempted ? item.path || null : null, at: Date.now() };
    writeMarks(item.actor, data);
  }
  function dropMark(actor, chatKey) { if (!actor) return; const data = marks(actor); if (chatKey in data) { delete data[chatKey]; writeMarks(actor, data); } }

  /* ---------- Панель вложений в форме сообщения ---------- */
  const chatOf = form => { const s = typeof currentVisibleChatV54 === 'function' ? currentVisibleChatV54() : null; return s && form && form.isConnected && form.closest('#modal') ? s : null; };
  const keepBottom = () => { try { const s = typeof currentVisibleChatV54 === 'function' ? currentVisibleChatV54() : null; if (s?.followBottom && typeof positionChatV37 === 'function') positionChatV37(s, null, true); } catch { /* положение переписки не критично */ } };
  function trayOf(form, create = true) {
    let tray = form.querySelector(':scope > [data-upload-tray-v127]');
    if (tray || !create) return tray;
    tray = document.createElement('section');
    tray.dataset.uploadTrayV127 = ''; tray.className = 'upload-tray-v127'; tray.setAttribute('aria-label', 'Вложения к сообщению');
    tray.innerHTML = '<p class="upload-alert-v127" data-upload-alert-v127 role="alert" hidden></p><div class="upload-notice-v127" data-upload-notice-v127 role="status" hidden></div><ul class="upload-list-v127" data-upload-list-v127></ul><p class="upload-live-v127" data-upload-live-v127 role="status" aria-live="polite"></p>';
    const anchor = form.querySelector(':scope > .dm-attachment-row') || form.querySelector(':scope > [data-voice-panel-v55]') || form.querySelector(':scope > [data-reply-draft-v54]');
    if (anchor) anchor.after(tray); else form.prepend(tray);
    return tray;
  }
  function tidyTray(form) {
    const tray = form?.isConnected ? trayOf(form, false) : null; if (!tray) return;
    const has = !!tray.querySelector('[data-upload-item-v127]');
    form.classList.toggle('has-upload-v127', has);
    tray.querySelector('[data-upload-list-v127]').hidden = !has;
  }
  /* Объявления для экранного чтеца: только смена состояния, не чаще одного раза в 0,4 с; проценты не объявляются. */
  function announce(form, text) {
    const live = form?.isConnected ? trayOf(form).querySelector('[data-upload-live-v127]') : null; if (!live) return;
    clearTimeout(live.timerV127); live.timerV127 = setTimeout(() => { if (live.isConnected) live.textContent = text; }, 400);
  }
  function alertPick(form, text) {
    const note = trayOf(form, !!text)?.querySelector('[data-upload-alert-v127]'); if (!note) return;
    note.textContent = text || ''; note.hidden = !text; keepBottom();
  }

  function build(item) {
    const row = document.createElement('li');
    row.className = 'upload-item-v127'; row.dataset.uploadItemV127 = item.id; row.dataset.uploadKindV127 = item.kind; row.tabIndex = -1;
    const thumb = document.createElement('span'); thumb.className = 'upload-thumb-v127'; thumb.setAttribute('aria-hidden', 'true');
    if (item.previewUrl) { const img = document.createElement('img'); img.alt = ''; img.src = item.previewUrl; thumb.append(img); } else thumb.textContent = item.kind === 'voice' ? '🎤' : '📄';
    const main = document.createElement('span'); main.className = 'upload-main-v127';
    const name = document.createElement('span'); name.className = 'upload-name-v127'; name.dataset.uploadNameV127 = ''; name.textContent = item.name; name.title = item.name;
    const meta = document.createElement('span'); meta.className = 'upload-meta-v127';
    meta.innerHTML = '<span data-upload-size-v127></span> · <b data-upload-status-v127></b> <span data-upload-percent-v127 aria-hidden="true"></span>';
    meta.querySelector('[data-upload-size-v127]').textContent = sizeText(item.size);
    const bar = document.createElement('progress'); bar.dataset.uploadBarV127 = ''; bar.max = 100; bar.hidden = true; bar.setAttribute('aria-label', 'Загрузка: ' + short(item.name, 60));
    const reason = document.createElement('span'); reason.className = 'upload-reason-v127'; reason.dataset.uploadReasonV127 = '';
    main.append(name, meta, bar, reason);
    const actions = document.createElement('span'); actions.className = 'upload-actions-v127'; actions.dataset.uploadActionsV127 = '';
    row.append(thumb, main, actions);
    item.row = row;
    trayOf(item.form).querySelector('[data-upload-list-v127]').append(row);
  }
  const ACTIONS = { cancel: ['Отменить', 'Отменить загрузку: '], retry: ['Повторить', 'Повторить загрузку: '], remove: ['Убрать', 'Убрать из сообщения: '] };
  function actionsFor(item) {
    if (item.state === 'uploading' || item.state === 'stored') return ['cancel'];
    if (item.state === 'failed' || item.state === 'cancelled') return ['retry', 'remove'];
    if (item.state === 'saving') return [];
    /* У голосового до отправки своя кнопка «Удалить запись» в панели записи; «Убрать» здесь — после сбоя. */
    return item.kind === 'voice' && !item.note ? [] : ['remove'];
  }
  function paint(item) {
    const row = item.row; if (!row || item.dead) return;
    const state = item.state, percent = state === 'uploading' && item.total ? Math.min(100, Math.floor(item.loaded / item.total * 100)) : null;
    if (row.dataset.uploadStateV127 !== state || item.repaint) {
      const inside = row.contains(document.activeElement);
      row.dataset.uploadStateV127 = state; item.repaint = false;
      row.querySelector('[data-upload-status-v127]').textContent = state === 'uploading' ? (item.checking ? T.checking : T.uploading + (item.total ? '' : '…')) : T[state];
      const hint = state === 'waiting' ? T.waitingHint : state === 'failed' ? sentence(item.reason) : state === 'cancelled' ? T.cancelledHint : state === 'ready' ? item.note || T.readyHint : '';
      const reason = row.querySelector('[data-upload-reason-v127]'); reason.textContent = hint; reason.hidden = !hint;
      /* Общую подсказку чат прячет, а причину несохранённого сообщения (item.note) показывает всегда. */
      reason.toggleAttribute('data-upload-hint', state === 'waiting' || (state === 'ready' && !item.note));
      const host = row.querySelector('[data-upload-actions-v127]'); host.replaceChildren();
      /* Кнопки создаются заново при каждой смене состояния: прежняя отправка отключает все кнопки формы на время запроса. */
      for (const act of actionsFor(item)) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'mini-link upload-act-v127'; button.dataset.uploadActV127 = act;
        button.textContent = ACTIONS[act][0]; button.setAttribute('aria-label', ACTIONS[act][1] + (item.kind === 'voice' ? 'голосовое сообщение' : short(item.name, 60)));
        host.append(button);
      }
      /* Фокус не перехватывается: возвращаем его в строку, только если он уже был в ней и кнопка под ним исчезла. */
      if (inside && !row.contains(document.activeElement)) (host.querySelector('button') || row).focus({ preventScroll: true });
      keepBottom();
    }
    const bar = row.querySelector('[data-upload-bar-v127]'), busy = state === 'uploading' || state === 'stored' || state === 'saving';
    bar.hidden = !busy;
    if (busy) { if (percent === null) bar.removeAttribute('value'); else bar.value = percent; }
    row.querySelector('[data-upload-percent-v127]').textContent = percent === null ? '' : percent + '%';
  }
  function setState(item, state, extra = {}) {
    if (item.dead) return;
    const changed = item.state !== state;
    Object.assign(item, { checking: false, note: '', reason: '' }, extra, { state });
    if (state !== 'uploading') { item.loaded = 0; item.total = 0; }
    item.repaint = true; paint(item); saveMark(item);
    if (!changed && state !== 'ready') return;
    if (state === 'uploading' && !item.checking) announce(item.form, quoted(item) + ': загрузка началась.');
    else if (state === 'failed') announce(item.form, quoted(item) + ': не удалось загрузить. ' + sentence(item.reason) + ' Можно повторить или убрать.');
    else if (state === 'cancelled') announce(item.form, quoted(item) + ': загрузка отменена.');
    else if (state === 'ready' && item.note) announce(item.form, quoted(item) + ': ' + item.note);
  }
  function progress(item, loaded, total) {
    if (item.dead || item.state !== 'uploading') return;
    item.loaded = loaded || 0; item.total = total || 0;
    const now = performance.now(); if (now - (item.paintedAt || 0) < 120 && item.loaded < item.total) return;
    item.paintedAt = now; if (item.total && !item.percentShown) { item.percentShown = true; item.repaint = true; }
    paint(item);
  }

  /* ---------- Появление и уход вложения ---------- */
  function adopt(kind, draft, form, file, name, context) {
    if (!draft || !form?.isConnected || !file) return null;
    let item = byDraft.get(draft);
    if (item && !item.dead) return item;
    item = { id: 'u' + (++counter), kind, draft, form, file, name, size: file.size, bucket: kind === 'voice' ? VOICE : FILES, state: 'waiting', loaded: 0, total: 0, gen: 0,
      stamp: accountStampV29(), actor: typeof user !== 'undefined' && user ? user.id : null, chatKind: context?.kind || null, chatId: context?.id || null,
      path: draft.path || null, attempted: false, promise: null, abort: null, dead: false, previewUrl: null };
    if (kind === 'file' && /^image\//.test(draft.mime || '')) { try { item.previewUrl = URL.createObjectURL(file); } catch { /* без предпросмотра */ } }
    items.add(item); byDraft.set(draft, item);
    alertPick(form, ''); hideNotice(form);
    build(item); setState(item, 'waiting'); tidyTray(form);
    return item;
  }
  function dispose(item, why) {
    if (!item || item.dead) return;
    const flying = item.promise, form = item.form;
    item.dead = true; items.delete(item); item.gen++;
    if (item.abort) item.abort('removed');
    if (item.previewUrl) { try { URL.revokeObjectURL(item.previewUrl); } catch { /* уже освобождён */ } item.previewUrl = null; }
    dropMark(item.actor, item.chatKind + ':' + item.chatId);
    const inside = item.row?.contains(document.activeElement);
    item.row?.remove(); item.row = null;
    if (form?.isConnected) {
      tidyTray(form); keepBottom();
      if (why === 'sent') announce(form, item.kind === 'voice' ? 'Голосовое сообщение отправлено.' : 'Сообщение с файлом «' + short(item.name, 40) + '» отправлено.');
      else if (why === 'removed') announce(form, quoted(item) + ': убрано из сообщения.');
      if (inside) (item.kind === 'voice' ? form.querySelector('[data-voice-start-v55]') : form.elements.attachment)?.focus?.({ preventScroll: true });
    }
    /* Запрос прерван, но хранилище могло успеть сохранить файл: убираем его, если он не привязан к сообщению (это проверяет сервер). */
    if (flying && why !== 'sent' && item.path) flying.finally(() => { if (accountCurrentV29(item.stamp)) void db.storage.from(item.bucket).remove([item.path]).catch(() => {}); });
  }
  const usable = item => !!item && !item.dead && accountCurrentV29(item.stamp) && item.form.isConnected && (item.kind === 'voice' ? typeof voiceDraftV55 !== 'undefined' && voiceDraftV55 === item.draft : typeof chatDraftV30 !== 'undefined' && chatDraftV30 === item.draft);
  const itemsOf = form => [...items].filter(item => item.form === form && !item.dead);

  /* ---------- Передача файла в хранилище: настоящий прогресс, отмена, истёкший вход ---------- */
  function reasonOf(status, info) {
    const message = String(info?.message || info?.error || '').trim(), code = String(info?.statusCode || info?.code || status);
    if (status === 413 || code === '413' || /exceeded the maximum allowed size|payload too large/i.test(message)) return T.tooBig;
    if (status === 415 || code === '415' || /mime type .* is not supported|invalid_mime_type/i.test(message)) return T.badType;
    if (/слишком много/i.test(message) || status === 429) return T.rate;
    if (/row-level security|not authorized|unauthorized|access denied/i.test(message) || status === 403 || status === 401) return T.denied;
    if (/[а-яё]/i.test(message)) return short(message, 160);
    return 'Хранилище не приняло файл (код ' + status + '). Повтори попытку позже.';
  }
  const expired = (status, info) => [400, 401, 403].includes(status) && /jwt expired|"exp" claim|token is expired|invalid jwt|jwt malformed|invalid token/i.test(String(info?.message || '') + ' ' + String(info?.error || ''));
  const exists = (status, info) => (status === 409 || String(info?.statusCode) === '409') && /already exists|duplicate/i.test(String(info?.message || '') + ' ' + String(info?.error || ''));
  function transfer(item, bucket, path, mime) {
    const gen = ++item.gen;
    return new Promise(resolve => {
      let settled = false, xhr = null, watchdog = 0, refreshed = false;
      const done = result => { if (settled) return; settled = true; clearTimeout(watchdog); item.abort = null; resolve(result); };
      const fail = (text, flags) => done({ data: null, error: Object.assign(Error(text), flags || {}) });
      const arm = ms => { clearTimeout(watchdog); watchdog = setTimeout(() => { const active = xhr; fail(T.stalled, { stalledV127: true }); try { active?.abort(); } catch { /* запрос уже завершён */ } }, ms); };
      item.abort = () => { const active = xhr; fail(T.cancel, { cancelledV127: true }); try { active?.abort(); } catch { /* запрос уже завершён */ } };
      const live = () => !settled && item.gen === gen && !item.dead;
      const start = async () => {
        let token = '';
        try {
          const session = await db.auth.getSession();
          if (!live()) return;
          if (session.error) throw session.error;
          token = session.data?.session?.access_token || '';
        } catch (error) { return fail(lostAnswer(error) ? T.sessionNet : T.session, { authV127: true }); }
        if (!token || !accountCurrentV29(item.stamp)) return fail(T.session, { authV127: true });
        const config = window.HOCHU_CONFIG;
        xhr = new XMLHttpRequest();
        xhr.open('POST', config.supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + path.split('/').map(encodeURIComponent).join('/'));
        xhr.setRequestHeader('Authorization', 'Bearer ' + token);
        xhr.setRequestHeader('apikey', config.supabaseKey);
        xhr.setRequestHeader('Content-Type', mime);
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.upload.onprogress = event => { if (!live()) return; arm(STALL_MS); progress(item, event.lengthComputable ? event.loaded : 0, event.lengthComputable ? event.total : 0); };
        xhr.upload.onload = () => { if (!live()) return; arm(ANSWER_MS); setState(item, 'stored'); };
        xhr.onload = async () => {
          if (!live()) return;
          const status = xhr.status; let info = null;
          try { info = JSON.parse(xhr.responseText); } catch { /* ответ без тела */ }
          if (status >= 200 && status < 300) return done({ data: { path }, error: null });
          /* Файл по этому пути уже лежит: значит, прошлая попытка дошла до хранилища, а ответ потерялся. Повторно не передаём. */
          if (exists(status, info)) return done({ data: { path }, error: null, existedV127: true });
          if (expired(status, info) && !refreshed) {
            refreshed = true; clearTimeout(watchdog);
            try {
              const fresh = await db.auth.refreshSession();
              if (!live()) return;
              if (!fresh.error && fresh.data?.session && accountCurrentV29(item.stamp)) { setState(item, 'uploading'); return start(); }
              return fail(lostAnswer(fresh.error) ? T.sessionNet : T.session, { authV127: true });
            } catch (error) { return fail(lostAnswer(error) ? T.sessionNet : T.session, { authV127: true }); }
          }
          let text = expired(status, info) ? T.session : reasonOf(status, info);
          if (text === T.denied) {
            /* п. 584: сервер называет одну причину — «Переписка закрыта», «Аккаунт ограничен» или предел на сутки */
            clearTimeout(watchdog);
            try { text = (await db.rpc('gimmi_upload_why', { p_bucket: bucket, p_path: path })).data || text; } catch (e) { gimmiCore.report('upload_why', 'upload-v127', e); }
            if (!live()) return;
          }
          fail(text, { statusV127: status });
        };
        xhr.onerror = () => fail(T.network, { networkV127: true });
        xhr.onabort = () => fail(T.cancel, { cancelledV127: true });
        arm(STALL_MS);
        xhr.send(item.file);
      };
      start();
    });
  }
  function runUpload(item, bucket, path, mime) {
    if (item.promise) return item.promise; /* вторая загрузка того же файла не начинается: ждём уже идущую */
    item.bucket = bucket; item.path = path; item.attempted = true; item.percentShown = false;
    setState(item, 'uploading');
    const promise = transfer(item, bucket, path, mime).then(result => {
      if (item.promise === promise) item.promise = null;
      if (item.dead) return result;
      if (!result.error) setState(item, 'ready', result.existedV127 ? { note: T.existedHint } : {});
      else if (result.error.cancelledV127) setState(item, 'cancelled');
      else setState(item, 'failed', { reason: result.error.message });
      return result;
    });
    item.promise = promise;
    return promise;
  }

  /* ---------- Действия в строке вложения ---------- */
  function pathFor(item) {
    const d = item.draft;
    if (item.kind === 'voice') { d.path ||= item.actor + '/' + d.kind + '/' + d.id + '/' + crypto.randomUUID() + '.' + d.format.ext; return d.path; }
    d.path ||= item.actor + '/' + item.chatId + '/' + crypto.randomUUID() + '.' + d.ext; return d.path;
  }
  const mimeFor = item => item.kind === 'voice' ? item.draft.format.mime : item.draft.mime;
  const sendingNow = item => item.kind === 'voice' ? !!item.draft.busy : !!item.draft.sending;
  /* «Повторить»: загружается только этот файл. Сообщение не отправляется — оно уйдёт по кнопке отправки, уже без загрузки. */
  function retry(item) {
    if (!usable(item) || item.promise || sendingNow(item) || !item.actor || !item.chatId) return;
    const d = item.draft, path = pathFor(item), tried = item.kind === 'voice' ? !!d.attempted : !!d.uploadAttempted, gen = ++item.gen;
    const job = (async () => {
      if (tried) {
        /* Прошлая попытка могла дойти до хранилища: сначала проверяем, чтобы не передавать файл второй раз. */
        item.path = path; item.attempted = true; item.abort = () => { item.gen++; setState(item, 'cancelled'); };
        setState(item, 'uploading', { checking: true });
        let probe;
        try { probe = await db.storage.from(item.bucket).createSignedUrl(path, 30); } catch (error) { probe = { error }; }
        if (item.dead || item.gen !== gen) return { data: null, error: Object.assign(Error(T.cancel), { cancelledV127: true }) };
        item.abort = null;
        if (!probe.error) { d.uploaded = true; item.promise = null; setState(item, 'ready', { note: T.existedHint }); return { data: { path }, error: null }; }
      }
      if (item.kind === 'voice') d.attempted = true; else d.uploadAttempted = true;
      item.promise = null;
      const result = await runUpload(item, item.bucket, path, mimeFor(item));
      if (!result.error && !item.dead) d.uploaded = true;
      return result;
    })();
    if (tried) { item.promise = job; job.finally(() => { if (item.promise === job) item.promise = null; }); }
    return job;
  }
  function cancel(item) {
    if (!item || item.dead || !item.abort) return;
    item.abort('cancel');
  }
  function remove(item) {
    if (!item || item.dead) return;
    const form = item.form, chat = item.unsure && item.chatKind ? [item.chatKind, item.chatId] : null;
    if (item.kind === 'voice') { if (typeof cleanupVoiceV55 === 'function' && voiceDraftV55 === item.draft) cleanupVoiceV55(); else dispose(item, 'removed'); }
    else if (typeof removeChatFileV30 === 'function' && chatDraftV30 === item.draft) removeChatFileV30(form); else dispose(item, 'removed');
    /* Ответ о сохранении сообщения не пришёл: оно могло сохраниться. Обновляем переписку, чтобы показать, как есть на самом деле. */
    if (chat && typeof reloadChatAfterSendV94 === 'function') { try { reloadChatAfterSendV94(chat[0], chat[1]); } catch { /* переписка обновится позже */ } }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-upload-act-v127]'); if (!button || button.disabled) return;
    const row = button.closest('[data-upload-item-v127]'), item = [...items].find(entry => entry.row === row);
    if (!item) return;
    event.preventDefault();
    if (button.dataset.uploadActV127 === 'cancel') cancel(item);
    else if (button.dataset.uploadActV127 === 'retry') void retry(item);
    else remove(item);
  });

  /* Новый аудит, п. 538: на устройстве запомнены фото, проверка которых не ответила, — повторяем только проверку. */
  gimmiCore.hooks.on('refresh:done', () => {
    let late;
    try { late = localStorage.getItem('gimmi_photo_late_v164'); } catch (e) { late = null; /* ignore: хранилище браузера недоступно — запомненных фото нет */ }
    if (late) void gimmiCore.lazy('photo-late-v164.js', () => window.gimmiPhotoLate).then(m => m.retry());
  });

  /* ---------- Обёртки прежней логики ---------- */
  /* Общая загрузка: для вложения сообщения — своя передача с прогрессом и отменой; для остальных форм — прежняя. */
  const uploadBase = uploadFileV54;
  uploadFileV54 = function (bucket, path, file, form, mime) {
    const item = (bucket === FILES || bucket === VOICE) && typeof XMLHttpRequest !== 'undefined' ? itemsOf(form).find(entry => entry.file === file || entry.draft?.file === file) : null;
    /* Фото перед отправкой очищается, и в черновике лежит уже новый файл: передаём его, строка вложения — та же (с 133 фото шло мимо неё). */
    if (item) item.file = file;
    if (!item) return photoUpload(this, arguments) || uploadBase.apply(this, arguments);
    return runUpload(item, bucket, path, mime || file.type || 'application/octet-stream');
  };
  /* Прежняя строка прогресса формы: для вложения сообщения её заменяет строка вложения. */
  if (typeof showUploadProgressV54 === 'function') {
    const progressBase = showUploadProgressV54;
    showUploadProgressV54 = function (form, name, loaded, total, state) {
      const item = form ? itemsOf(form).find(entry => entry.file?.name === name) : null;
      if (!item) { photoProgress(form, name, loaded, total, state); return progressBase.apply(this, arguments); }
      /* Прежняя отправка проверила хранилище после потерянного ответа и нашла файл: он уже загружен. */
      if (state === 'done' && item.state !== 'saving' && !item.promise) setState(item, 'ready', { note: T.existedHint });
    };
  }
  /* Предпросмотр выбранного файла: вместо прежней плашки — строка вложения с состоянием. */
  if (typeof showChatPreviewV54 === 'function') {
    const previewBase = showChatPreviewV54;
    showChatPreviewV54 = function (draft) {
      const form = draft?.form, chat = form ? chatOf(form) : null;
      if (!chat || chat.kind !== 'direct' || !draft.file) return previewBase.apply(this, arguments);
      form.querySelector('[data-attachment-preview-v54]')?.remove();
      adopt('file', draft, form, draft.file, draft.name || draft.file.name, chat);
    };
  }
  /* Выбор файла: понятная причина отказа (формат, размер, пустой файл) — до прежней общей проверки. */
  if (typeof chooseChatFileV30 === 'function') {
    const chooseBase = chooseChatFileV30;
    chooseChatFileV30 = function (input) {
      const form = input?.form, file = input?.files?.[0];
      if (form && file && !(typeof hasVoiceDraftV55 === 'function' && hasVoiceDraftV55(form))) {
        const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
        const why = typeof chatFileTypesV30 !== 'undefined' && !chatFileTypesV30[ext] ? 'формат не поддерживается. Можно прикрепить JPG, PNG, WebP, PDF, TXT, DOCX или XLSX'
          : !file.size ? 'файл пустой' : file.size > 10485760 ? 'размер ' + sizeText(file.size) + ' — больше допустимых 10 МБ' : '';
        if (why) { input.value = ''; alertPick(form, 'Файл «' + short(file.name, 60) + '» не добавлен: ' + why + '.'); return; }
        alertPick(form, '');
      }
      return chooseBase.apply(this, arguments);
    };
  }
  if (typeof discardChatDraftV30 === 'function') {
    const discardBase = discardChatDraftV30;
    discardChatDraftV30 = function () {
      const item = typeof chatDraftV30 !== 'undefined' && chatDraftV30 ? byDraft.get(chatDraftV30) : null;
      const result = discardBase.apply(this, arguments);
      if (item) dispose(item, 'removed');
      return result;
    };
  }
  /* Голосовое: строка вложения появляется, когда запись готова; уходит вместе с записью. */
  if (typeof voicePanelV55 === 'function') {
    const panelBase = voicePanelV55;
    voicePanelV55 = function (d) {
      const result = panelBase.apply(this, arguments);
      try { if (d && d.phase === 'ready' && d.file && d.form?.isConnected && voiceDraftV55 === d) adopt('voice', d, d.form, d.file, 'Голосовое сообщение · ' + voiceFormatV55(d.duration), { kind: d.kind, id: d.id }); } catch { /* строка вложения не обязательна для записи */ }
      return result;
    };
  }
  if (typeof cleanupVoiceV55 === 'function') {
    const cleanupBase = cleanupVoiceV55;
    cleanupVoiceV55 = function () {
      const d = typeof voiceDraftV55 !== 'undefined' ? voiceDraftV55 : null, item = d ? byDraft.get(d) : null;
      const result = cleanupBase.apply(this, arguments);
      if (item) dispose(item, d.sent ? 'sent' : 'removed');
      return result;
    };
  }
  /* Сохранение сообщения — отдельный этап после передачи файла: показываем его и запоминаем причину сбоя. */
  async function saving(item, call) {
    setState(item, 'saving'); item.saved = false; item.saveError = null;
    try { const result = await call(); item.saved = true; return result; } catch (error) { item.saveError = error || Error('Не удалось сохранить сообщение'); throw error; }
  }
  if (typeof comfortRpcV54 === 'function') {
    const comfortBase = comfortRpcV54;
    comfortRpcV54 = function (action, data) {
      const item = action === 'send' && data?.path ? [...items].find(entry => entry.kind === 'file' && entry.path === data.path && !entry.dead) : null;
      return item ? saving(item, () => comfortBase.apply(this, arguments)) : comfortBase.apply(this, arguments);
    };
  }
  if (typeof tradeRpcV55 === 'function') {
    const tradeBase = tradeRpcV55;
    tradeRpcV55 = function (action, data) {
      const item = action === 'voice_send' && data?.path ? [...items].find(entry => entry.kind === 'voice' && entry.path === data.path && !entry.dead) : null;
      return item ? saving(item, () => tradeBase.apply(this, arguments)) : tradeBase.apply(this, arguments);
    };
  }
  /* Отправка: прежний обработчик вызывается как есть; после него строка вложения показывает, на каком этапе остановилось. */
  const sendBase = sendChatComfortV54;
  sendChatComfortV54 = function (event, kind, id) {
    const form = event?.currentTarget?.matches?.('form') ? event.currentTarget : event?.target;
    const item = form?.matches?.('form') ? itemsOf(form)[0] : null;
    /* Отправка уже идёт (двойное нажатие): прежний обработчик сам отклонит повтор; состояние вложения не трогаем. */
    if (!item || sendingNow(item)) return sendBase.apply(this, arguments);
    const button = form.querySelector('button[type="submit"],button:not([type])');
    if (button && !form.querySelector('[data-submit-feedback-v52]') && !button.disabled) { if (!button.getAttribute('aria-label')) button.setAttribute('aria-label', 'Отправить сообщение'); item.sendLabel = button.innerHTML; }
    item.saved = false; item.saveError = null; item.note = '';
    const done = () => afterSend(item, form, button);
    let result;
    try { result = sendBase.apply(this, arguments); } catch (error) { done(); throw error; }
    return Promise.resolve(result).finally(done);
  };
  function afterSend(item, form, button) {
    if (item.dead) return;
    if (item.saved) return dispose(item, 'sent');
    const d = item.draft, explained = !!item.saveError || item.state === 'failed' || item.state === 'cancelled';
    if (explained && form.isConnected) {
      /* Что случилось и что делать, сказано в строке вложения: общее красное сообщение формы не дублируется,
         кнопка отправки остаётся прежней (форма на телефоне не растёт). Отмена — вообще не ошибка. */
      form.querySelector('[data-submit-feedback-v52]')?.remove();
      if (button?.isConnected && item.sendLabel != null) button.innerHTML = item.sendLabel;
    }
    if (item.saveError) {
      /* Файл в хранилище, сообщение не сохранено. Если ответа не было, оно могло сохраниться: повтор не создаст дубль. */
      item.unsure = lostAnswer(item.saveError);
      const why = item.unsure ? 'Ответ сервера не получен: сообщение могло сохраниться. Нажми «Отправить» ещё раз — дубля не будет, файл повторно не загружается.'
        : 'Сообщение не сохранено: ' + sentence(short(item.saveError.message || 'сервер отклонил запрос', 160)) + ' Файл уже в хранилище — при повторной отправке он не загружается заново.';
      return setState(item, 'ready', { note: why });
    }
    if (item.state === 'saving' || item.state === 'stored' || item.state === 'uploading' && !item.promise) setState(item, d.uploaded ? 'ready' : 'waiting');
  }

  /* ---------- После перезагрузки: честное пояснение вместо «восстановления» ---------- */
  /* Отметка могла попасть в другую вкладку вместе с её копией (вкладку продублировали), пока вложение ещё ждёт отправки
     в исходной. Перед очисткой спрашиваем остальные вкладки: если вложение там живо, здесь ничего не трогаем. */
  let channel = null;
  try { channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('gimi_upload_v127') : null; } catch { channel = null; }
  if (channel) channel.onmessage = event => { const path = event.data?.ask; if (path && [...items].some(item => !item.dead && item.path === path)) channel.postMessage({ alive: path }); };
  function heldElsewhere(path) {
    if (!channel || !path) return Promise.resolve(false);
    return new Promise(resolve => {
      const done = value => { channel.removeEventListener('message', listen); clearTimeout(timer); resolve(value); };
      const listen = event => { if (event.data?.alive === path) done(true); };
      const timer = setTimeout(() => done(false), 300);
      channel.addEventListener('message', listen);
      channel.postMessage({ ask: path });
    });
  }
  function hideNotice(form) { const note = trayOf(form, false)?.querySelector('[data-upload-notice-v127]'); if (note) { note.hidden = true; note.replaceChildren(); } }
  function showNotice(form, mark, verdict) {
    const note = trayOf(form).querySelector('[data-upload-notice-v127]'), voice = mark.kind === 'voice', name = short(mark.name, 60);
    const text = document.createElement('p');
    text.textContent = verdict === 'unknown'
      ? (voice ? 'Не удалось проверить, отправлено ли голосовое сообщение.' : 'Не удалось проверить, отправлен ли файл «' + name + '».') + ' Обнови переписку: если сообщения нет, ' + (voice ? 'запиши голосовое заново.' : 'выбери файл заново.')
      : voice ? 'Голосовое сообщение не отправлено. После перезагрузки страницы запись недоступна — запиши её заново.'
        : 'Файл «' + name + '» (' + sizeText(mark.size) + ') не отправлен. После перезагрузки страницы браузер не отдаёт выбранный файл — выбери его заново.';
    note.replaceChildren(text);
    const actions = document.createElement('span'); actions.className = 'upload-actions-v127';
    if (!voice && form.elements.attachment) { const pick = document.createElement('button'); pick.type = 'button'; pick.className = 'mini-link upload-act-v127'; pick.textContent = 'Выбрать файл'; pick.onclick = () => form.elements.attachment.click(); actions.append(pick); }
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'mini-link upload-act-v127'; ok.textContent = 'Понятно'; ok.setAttribute('aria-label', 'Скрыть сообщение о неотправленном вложении');
    ok.onclick = () => { const inside = note.contains(document.activeElement); hideNotice(form); if (inside) form.elements.body?.focus({ preventScroll: true }); keepBottom(); };
    actions.append(ok); note.append(actions); note.hidden = false; keepBottom();
  }
  async function recall(form) {
    const chat = chatOf(form), actor = typeof user !== 'undefined' && user ? user.id : null;
    if (!chat || !actor || form.dataset.uploadRecallV127) return;
    form.dataset.uploadRecallV127 = '1';
    const key = chat.kind + ':' + chat.id, mark = marks(actor)[key];
    if (!mark) return;
    dropMark(actor, key);
    if (!(Date.now() - Number(mark.at) < MARK_TTL) || itemsOf(form).length) return;
    const stamp = accountStampV29(), bucket = mark.kind === 'voice' ? VOICE : FILES;
    let verdict = 'lost';
    if (mark.path && typeof mark.path === 'string' && mark.path.startsWith(actor + '/')) {
      if (await heldElsewhere(mark.path)) return;
      /* Удаляется только файл, который не привязан к сообщению и принадлежит этому аккаунту, — это проверяет сервер.
         Если удалять нечего, а файл есть, значит, сообщение сохранилось: пояснение не нужно. */
      try {
        const gone = await db.storage.from(bucket).remove([mark.path]);
        if (gone.error) verdict = 'unknown';
        else if (!(gone.data || []).length) { const probe = await db.storage.from(bucket).createSignedUrl(mark.path, 30); verdict = !probe.error ? 'sent' : /not.?found|does not exist|404/i.test(String(probe.error.message || '') + String(probe.error.statusCode || probe.error.status || '')) ? 'lost' : 'unknown'; }
      } catch { verdict = 'unknown'; }
    }
    if (!accountCurrentV29(stamp) || !form.isConnected || itemsOf(form).length) return;
    if (verdict === 'sent') { if (typeof reloadChatAfterSendV94 === 'function') { try { reloadChatAfterSendV94(chat.kind, chat.id); } catch { /* переписка обновится позже */ } } return; }
    showNotice(form, mark, verdict);
  }

  /* ---------- Фото в форме предложения: несколько файлов. Состояние каждого и «Повторить» только для неудавшегося. ---------- */
  const photoEntry = (form, file) => form?.offerMediaV54?.files?.find(entry => entry.file === file) || null;
  function photoState(state, p) {
    if (p.skip) return ['skipped', 'Пропущено', ''];
    if (p.attached) return ['done', 'Загружено', ''];
    if (p.activeV127) return ['uploading', p.activeV127.phase === 'check' ? 'Данные переданы — файл проверяется…' : 'Загружается' + (p.activeV127.total ? '' : '…'), ''];
    if (p.attachingV127) return ['saving', 'Файл загружен — прикрепляем к предложению…', ''];
    if (p.error) return ['failed', p.uploaded ? 'Не удалось прикрепить' : 'Не удалось загрузить', (/[а-яё]/i.test(p.error) ? sentence(short(p.error, 160)) : 'Хранилище не приняло файл. Повтори попытку.') + (state.id ? ' Остальные фото не пострадали.' : '')];
    return ['waiting', p.uploaded ? 'Готов к отправке' : 'Ожидает загрузки', ''];
  }
  function decoratePhotos(form) {
    const state = form?.offerMediaV54, host = form?.querySelector('[data-offer-photo-preview-v54]'); if (!state || !host) return;
    const figures = [...host.querySelectorAll(':scope > figure')];
    state.files.forEach((p, index) => {
      const figure = figures[index], caption = figure?.querySelector('figcaption'); if (!caption) return;
      const [code, label, hint] = photoState(state, p), percent = p.activeV127?.total && p.activeV127.phase !== 'check' ? Math.min(100, Math.floor(p.activeV127.loaded / p.activeV127.total * 100)) : null;
      figure.classList.add('upload-photo-v127'); figure.dataset.uploadPhotoV127 = code;
      caption.replaceChildren();
      const name = document.createElement('span'); name.className = 'upload-name-v127'; name.textContent = p.file.name; name.title = p.file.name;
      const meta = document.createElement('span'); meta.className = 'upload-meta-v127';
      const size = document.createElement('span'); size.textContent = sizeText(p.file.size);
      const status = document.createElement('b'); status.dataset.uploadStatusV127 = ''; status.textContent = label;
      meta.append(size, ' · ', status);
      if (percent !== null) { const shown = document.createElement('span'); shown.setAttribute('aria-hidden', 'true'); shown.textContent = ' ' + percent + '%'; meta.append(shown); }
      caption.append(name, meta);
      if (code === 'uploading') { const bar = document.createElement('progress'); bar.max = 100; if (percent !== null) bar.value = percent; bar.setAttribute('aria-label', 'Загрузка: ' + short(p.file.name, 60)); caption.append(bar); }
      if (hint) { const reason = document.createElement('span'); reason.className = 'upload-reason-v127'; reason.textContent = hint; caption.append(reason); }
      figure.querySelector('[data-upload-photo-retry-v127]')?.remove();
      if (code === 'failed' && state.id) {
        const again = document.createElement('button'); again.type = 'button'; again.className = 'mini-link upload-act-v127'; again.dataset.uploadPhotoRetryV127 = '';
        again.textContent = 'Повторить'; again.setAttribute('aria-label', 'Повторить загрузку: ' + short(p.file.name, 60)); again.disabled = !!state.busy;
        again.onclick = () => void retryPhoto(form, p);
        caption.after(again);
      }
    });
  }
  if (typeof renderOfferPhotosV54 === 'function') {
    const renderBase = renderOfferPhotosV54;
    renderOfferPhotosV54 = function (form) {
      const index = [...(form?.querySelectorAll('[data-offer-photo-preview-v54] > figure') || [])].findIndex(figure => figure.contains(document.activeElement));
      const result = renderBase.apply(this, arguments);
      try { decoratePhotos(form); if (index >= 0) form.querySelectorAll('[data-offer-photo-preview-v54] > figure')[index]?.querySelector('button:not([disabled])')?.focus({ preventScroll: true }); } catch { /* прежний вид подписей остаётся */ }
      return result;
    };
  }
  /* Загрузку фото ведёт прежняя общая логика (сжатие, проверка содержимого); здесь — только отметка, какое фото сейчас передаётся. */
  function photoUpload(self, args) {
    const [bucket, , file, form] = args, p = bucket === PHOTOS ? photoEntry(form, file) : null;
    if (!p) return null;
    p.activeV127 = { loaded: 0, total: 0, phase: 'send' }; decoratePhotos(form);
    return Promise.resolve(uploadBase.apply(self, args)).finally(() => { p.activeV127 = null; if (form.isConnected) decoratePhotos(form); });
  }
  function photoProgress(form, name, loaded, total, state) {
    const p = form?.offerMediaV54?.files?.find(entry => entry.activeV127 && entry.file.name === name); if (!p) return;
    const done = state === 'done' || !!total && loaded >= total;
    Object.assign(p.activeV127, { loaded, total, phase: done ? 'check' : 'send' });
    const now = performance.now(); if (!done && now - (p.paintedV127 || 0) < 120) return;
    p.paintedV127 = now; decoratePhotos(form);
  }
  /* «Повторить» у одного фото: загружается и прикрепляется только оно — так же, как это делает прежняя отправка формы. */
  async function retryPhoto(form, p) {
    const state = form.offerMediaV54;
    if (!state?.id || state.busy || p.attached || p.skip || !state.files.includes(p) || typeof requireAuth !== 'function' || !requireAuth()) return;
    const stamp = accountStampV29(), actor = user.id, controls = [...form.elements].map(el => [el, el.disabled]);
    state.busy = true; controls.forEach(([el]) => { el.disabled = true; }); p.error = ''; form.setAttribute('aria-busy', 'true'); renderOfferPhotosV54(form);
    try {
      p.path ||= actor + '/' + state.id + '/' + crypto.randomUUID() + '.' + imageExt(p.file);
      if (!p.uploaded) {
        const result = await uploadFileV54(PHOTOS, p.path, p.file, form);
        if (result.error) { const probe = await db.storage.from(PHOTOS).createSignedUrl(p.path, 30); if (probe.error) throw result.error; const verified = await window.gimiVerifyPhotoV133(PHOTOS, p.path); if (verified.error) throw verified.error; }
        p.uploaded = true;
      }
      if (!accountCurrentV29(stamp) || !form.isConnected) return;
      p.attachingV127 = true; decoratePhotos(form);
      const existing = await db.from('offer_images').select('id').eq('offer_id', state.id).eq('path', p.path).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data) { const saved = await db.from('offer_images').insert({ offer_id: state.id, path: p.path }); if (saved.error) throw saved.error; }
      p.attached = true; p.error = '';
    } catch (error) { p.error = error?.message || 'Не загрузилось фото'; }
    finally {
      p.attachingV127 = false; state.busy = false; form.removeAttribute('aria-busy');
      controls.forEach(([el, disabled]) => { if (el.isConnected) el.disabled = disabled; });
      if (accountCurrentV29(stamp) && form.isConnected) {
        form.querySelector('[data-upload-progress-v54]')?.remove();
        renderOfferPhotosV54(form);
        /* Все фото на месте — форму завершает прежняя отправка: загружать ей уже нечего. */
        if (state.files.every(entry => entry.attached || entry.skip) && !state.sent) form.requestSubmit();
      }
    }
  }

  /* ---------- Появление формы сообщения ---------- */
  function watch() {
    const form = document.querySelector('#overlay.show #modal.chat-modal form.chat-composer');
    if (form && !form.dataset.uploadRecallV127) void recall(form);
  }
  new MutationObserver(watch).observe(document.getElementById('modal'), { childList: true, attributes: true, attributeFilter: ['class'] });
  watch();

  window.gimiUploadV127 = { pending: form => itemsOf(form).length, states: form => itemsOf(form).map(item => item.state) };
})();
