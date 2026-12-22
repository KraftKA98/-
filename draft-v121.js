/* Гимми 121 — желание можно начать до входа.
   Гость заполняет обычную форму желания: поля и выбранные фото сохраняются только на этом устройстве.
   Перед публикацией предлагаем войти или зарегистрироваться; после входа открывается та же заполненная форма —
   её проверяет и публикует сам человек отдельным нажатием, лимит публикаций проверяет сервер.
   Черновик, начатый до входа, не подменяет молча черновик аккаунта и не показывается другому аккаунту,
   если ждёт подтверждения почты. Хранится 3 дня; удаляется после перехода в аккаунт или по кнопке. */
(() => {
  'use strict';
  if (typeof openRequestEditor !== 'function' || typeof openAuth !== 'function') return;
  const KEY = 'gimi_guest_wish_v121',
    FIRST_KEY = 'gimi_first_wish_v113',
    NOTE_KEY = 'gimi_wish_draft_note_v121_',
    TTL = 72 * 3600 * 1000,
    META = 'wish_draft_v121';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const safe = gimmiCore.esc;
  const short = title => {
    const text = String(title || '')
      .replace(/\s+/g, ' ')
      .trim();
    return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text;
  };
  const named = draft => (short(draft?.fields?.title) ? '«' + short(draft.fields.title) + '»' : 'без названия');
  const when = stamp => {
    try {
      return new Date(stamp).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  };
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  async function emailMark(email) {
    try {
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(
          'gimi121:' +
            String(email || '')
              .trim()
              .toLowerCase()
        )
      );
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      return '';
    }
  }

  /* ---------- Хранение на устройстве; при недоступном хранилище черновик живёт в памяти вкладки ---------- */
  let memory = null,
    memoryFiles = [],
    storageFailed = false,
    photosFailed = false;
  const valid = draft =>
    !!draft &&
    draft.v === 1 &&
    typeof draft.id === 'string' &&
    /^[0-9a-f-]{36}$/i.test(draft.id) &&
    draft.fields &&
    typeof draft.fields === 'object' &&
    Date.now() - Number(draft.updated) < TTL &&
    Date.now() - Number(draft.updated) > -60000;
  function read() {
    const draft = gimmiCore.drafts.read(KEY);
    if (draft) {
      if (valid(draft)) return draft;
      gimmiCore.drafts.remove(KEY);
      forgetPhotos();
    }
    return valid(memory) ? memory : null;
  }
  function write(draft) {
    memory = draft;
    storageFailed = !gimmiCore.drafts.write(KEY, draft);
    return !storageFailed;
  }
  function forgetPhotos() {
    memoryFiles = [];
    try {
      if (typeof queueDraftMediaV54 === 'function')
        void queueDraftMediaV54(KEY, () => draftMediaTransactionV54('readwrite', store => store.delete(KEY))).catch(
          () => {}
        );
    } catch {
      /* нет хранилища фото */
    }
  }
  function drop() {
    memory = null;
    live = '';
    gimmiCore.drafts.remove(KEY);
    forgetPhotos();
  }
  let photoSignature = '';
  function savePhotos(id, files) {
    memoryFiles = files.slice();
    const signature = JSON.stringify([id, files.map(f => [f.name, f.size, f.lastModified])]);
    if (signature === photoSignature) return Promise.resolve(!photosFailed);
    photoSignature = signature;
    if (typeof queueDraftMediaV54 !== 'function') {
      photosFailed = files.length > 0;
      return Promise.resolve(!photosFailed);
    }
    return queueDraftMediaV54(KEY, () =>
      files.length
        ? putDraftMedia153(KEY, id, files)
        : draftMediaTransactionV54('readwrite', store => store.delete(KEY))
    ).then(
      () => {
        photosFailed = false;
        return true;
      },
      () => {
        photosFailed = files.length > 0;
        if (photoSignature === signature) photoSignature = '';
        return false;
      }
    );
  }
  async function loadPhotos(id) {
    try {
      await ((typeof draftMediaQueuesV54 !== 'undefined' && draftMediaQueuesV54.get(KEY)) || Promise.resolve());
      const record = await draftMediaTransactionV54('readonly', store => store.get(KEY));
      if (record?.id === id && Array.isArray(record.files))
        return record.files.filter(f => f instanceof Blob && f.size > 0);
    } catch {
      /* фото остались только в памяти вкладки */
    }
    return memory?.id === id ? memoryFiles.slice() : [];
  }

  /* ---------- Форма гостя ---------- */
  let live = ''; // черновик, который заполняется в этой вкладке прямо сейчас: его возвращаем в форму без вопросов
  let bound = null; // { form, state, status, paused, timer, initial }
  const currentForm = () => document.querySelector('#modal form');
  const stateFiles = state => {
    try {
      return (
        typeof orderedRequestItemsV54 === 'function'
          ? orderedRequestItemsV54(state)
              .filter(x => x.kind === 'new')
              .map(x => x.item.file)
          : (state.files || []).map(x => x.file)
      ).filter(Boolean);
    } catch {
      return [];
    }
  };
  function statusText(binding, text) {
    if (binding?.status?.isConnected && binding.status.textContent !== text) binding.status.textContent = text;
  }
  function savedNote(binding, okPhotos = true) {
    const photos = stateFiles(binding.state).length;
    if (storageFailed)
      return 'Сохранить черновик на устройстве не получилось (так бывает в приватном режиме). Не закрывай и не обновляй эту вкладку: войди в ней — форма останется заполненной.';
    if (photos && !okPhotos)
      return 'Текст черновика сохранён на этом устройстве, а фото сохранить не удалось: после обновления страницы их нужно будет выбрать заново.';
    return (
      (photos ? 'Черновик и фото сохранены' : 'Черновик сохранён') +
      ' на этом устройстве. Войти или зарегистрироваться понадобится только перед публикацией.'
    );
  }
  function save(binding) {
    if (
      !binding ||
      binding !== bound ||
      binding.paused ||
      signedIn() ||
      !binding.form.isConnected ||
      requestEditorState !== binding.state
    )
      return;
    const fields = draftFieldsV52(binding.form),
      files = stateFiles(binding.state);
    if (!live && JSON.stringify(fields) === binding.initial && !files.length) return; // в форме ещё ничего не меняли
    live = binding.state.id;
    const previous = read();
    write({
      v: 1,
      id: binding.state.id,
      fields,
      updated: Date.now(),
      wait: previous?.id === binding.state.id ? previous.wait || '' : '',
      photos: files.length
    });
    statusText(binding, savedNote(binding));
    void savePhotos(binding.state.id, files).then(ok => {
      if (binding === bound) statusText(binding, savedNote(binding, ok));
    });
  }
  async function fill(binding, draft) {
    const { form, state } = binding;
    const files = await loadPhotos(draft.id);
    if (binding !== bound || !form.isConnected || requestEditorState !== state) return false;
    const fields = draft.fields,
      picker = form.querySelector('.category-picker');
    if (picker && typeof isKnownCategory === 'function' && isKnownCategory(fields.category)) {
      picker.outerHTML = categoryPicker(fields.category);
      const current = form.querySelector('.category-picker');
      if (typeof refreshRequestFields === 'function') refreshRequestFields(current);
      if (typeof refreshGenericBrandFields === 'function') refreshGenericBrandFields(current);
    }
    for (const [name, value] of Object.entries(fields)) {
      const el = form.elements.namedItem(name);
      if (!el || ['category', 'categoryParent', 'categoryChild'].includes(name) || el.type === 'file') continue;
      if (Array.isArray(value)) {
        for (const input of Array.from(el)) if (input.type === 'checkbox') input.checked = value.includes(input.value);
      } else if (el.type === 'checkbox') el.checked = value === true;
      else el.value = String(value ?? '');
    }
    if (fields.alt_v117) form.querySelector('[name=alt_v117]')?.dispatchEvent(new Event('change', { bubbles: true }));
    state.id = draft.id;
    for (const item of state.files) URL.revokeObjectURL(item.url);
    state.files = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    if (typeof renderRequestPhotoDraft === 'function') renderRequestPhotoDraft();
    if (typeof refreshRequestBudget === 'function') refreshRequestBudget(form);
    memoryFiles = files.slice();
    photoSignature = JSON.stringify([draft.id, files.map(f => [f.name, f.size, f.lastModified])]);
    live = draft.id;
    binding.paused = false;
    form.dispatchEvent(new Event('input', { bubbles: true }));
    return { photos: files.length, lost: Math.max(0, Number(draft.photos || 0) - files.length) };
  }
  /* Служебная заметка о сохранении: вместе с остальными заметками формы (их место выбирает оформление формы). */
  function statusBox(form) {
    const box = document.createElement('section');
    box.className = 'draft-recovery-v52 guest-draft-v121';
    box.setAttribute('aria-label', 'Черновик');
    const status = document.createElement('p');
    status.className = 'small muted';
    status.setAttribute('role', 'status');
    box.append(status);
    const notes = form.querySelector('.form-notes-v87');
    if (notes) notes.append(box);
    else form.prepend(box);
    return status;
  }
  /* Вопрос о найденном черновике: всегда наверху формы, на любом шаге. */
  function askBox(form, text, onResume, onDiscard) {
    const box = document.createElement('section');
    box.className = 'guest-ask-v121';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Найден черновик желания');
    const note = document.createElement('p');
    note.textContent = text;
    const actions = document.createElement('div');
    actions.className = 'draft-actions-v52';
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'btn ghost';
    resume.textContent = 'Продолжить черновик';
    resume.dataset.guestResumeV121 = '';
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.className = 'mini-link';
    discard.textContent = 'Удалить черновик';
    discard.dataset.guestDiscardV121 = '';
    resume.onclick = async () => {
      resume.disabled = true;
      try {
        await onResume(box);
      } finally {
        resume.disabled = false;
      }
    };
    discard.onclick = () => onDiscard(box);
    actions.append(resume, discard);
    box.append(note, actions);
    const anchor = form.querySelector(':scope > .wizard-progress-v59');
    if (anchor) anchor.after(box);
    else form.prepend(box);
    return box;
  }
  function bindGuest(prefill) {
    const form = currentForm(),
      state = requestEditorState;
    if (!form || !state || state.editing || !form.elements.title || form.querySelector('.guest-draft-v121')) return;
    try {
      localStorage.removeItem(FIRST_KEY);
      localStorage.removeItem('gimi-pending-wish-v66');
    } catch {
      /* хранилище недоступно */
    } // прежние короткие заметки о тексте заменены полным черновиком
    const status = statusBox(form);
    const binding = (bound = { form, state, status, paused: false, initial: '' });
    const stored = read(),
      hasPrefill = Object.values(prefill || {}).some(Boolean);
    const pristine = JSON.stringify(draftFieldsV52(form));
    binding.initial = hasPrefill ? '' : pristine;
    status.textContent =
      'Желание можно заполнить без входа. Войти или зарегистрироваться понадобится только перед публикацией — форма сохранится на этом устройстве.';
    if (stored && stored.id === live) {
      /* Возврат в форму в этой же вкладке (например, с экрана входа): продолжаем без вопросов. */
      void fill(binding, stored).then(result => {
        if (result) statusText(binding, savedNote(binding));
      });
    } else if (stored) {
      /* На устройстве уже есть черновик: молча не заменяем. Пока человек не выбрал, новый текст не сохраняется. */
      binding.paused = true;
      const different = hasPrefill && String(prefill.title || '').trim() !== String(stored.fields.title || '').trim();
      askBox(
        form,
        `На этом устройстве есть черновик желания ${named(stored)} от ${when(stored.updated)}` +
          (stored.photos ? ', с фото' : '') +
          '. ' +
          (different
            ? 'Новый текст пока не сохраняется, чтобы не стереть прежний: выбери, что сделать с черновиком.'
            : 'Продолжить его или начать заново?'),
        async box => {
          const result = await fill(binding, stored);
          if (!result) return;
          box.remove();
          const text =
            'Черновик восстановлен' +
            (result.photos ? ' вместе с фото' : '') +
            (result.lost ? '. Фото восстановить не удалось — выбери их заново' : '') +
            '. Проверь поля перед публикацией.';
          statusText(binding, text);
          say(text);
        },
        box => {
          drop();
          box.remove();
          binding.paused = false;
          statusText(binding, 'Черновик удалён. Можно заполнить желание заново.');
          say('Черновик удалён');
          if (hasPrefill) save(binding);
        }
      );
    } else if (hasPrefill) save(binding);
    const queue = () => {
      clearTimeout(binding.timer);
      binding.timer = setTimeout(() => save(binding), 300);
    };
    form.addEventListener('input', queue);
    form.addEventListener('change', queue);
    /* Фото обрабатываются не мгновенно: сверяем состав раз в секунду, пока форма открыта. */
    binding.poll = setInterval(() => {
      if (binding !== bound || !form.isConnected) {
        clearInterval(binding.poll);
        return;
      }
      if (!binding.paused && live === state.id && stateFiles(state).length !== memoryFiles.length) save(binding);
    }, 1000);
  }
  /* Вошедший пользователь открыл форму, а на устройстве остался черновик, начатый до входа. */
  function offerDeviceDraft() {
    const form = currentForm(),
      state = requestEditorState,
      stored = read();
    if (
      !form ||
      !state ||
      state.editing ||
      !stored ||
      !form.elements.title ||
      form.querySelector('.guest-ask-v121') ||
      (stored.wait && stored.wait !== userMark)
    )
      return;
    const own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', user.id) : null,
      actor = user.id;
    askBox(
      form,
      `На этом устройстве есть черновик желания ${named(stored)}, начатый до входа (${when(stored.updated)}).` +
        (own && own.id !== stored.id ? ' Если продолжить его, он заменит сохранённый черновик этого аккаунта.' : ''),
      async box => {
        if (user?.id !== actor || !form.isConnected) return;
        if (own && own.id !== stored.id && typeof socialRpc === 'function')
          socialRpc('draft_delete', { id: own.id }).catch(() => {});
        if (await adopt(stored, actor, form)) box.remove();
      },
      box => {
        drop();
        box.remove();
        say('Черновик удалён');
      }
    );
  }
  /* Строка желания на главной по-старому сама открывает форму с введённым текстом сразу после входа.
     Теперь этот текст уже лежит в полном черновике: повторное открытие формы только с названием не нужно
     (а если черновик ждёт другой аккаунт — и недопустимо). */
  let heroTitle = '',
    skipHero = null;
  const openEditorBase = openRequestEditor;
  openRequestEditor = function (id = null, prefill = {}) {
    const asked = String(prefill?.title || '').trim();
    if (
      !id &&
      signedIn() &&
      skipHero &&
      asked &&
      asked === skipHero.title &&
      Date.now() < skipHero.until &&
      !adopting
    ) {
      skipHero = null;
      return;
    }
    if (!id && !signedIn() && asked) heroTitle = asked;
    const result = openEditorBase.apply(this, arguments);
    try {
      if (!id && !signedIn()) bindGuest(prefill);
      else if (!id && signedIn() && !adopting) offerDeviceDraft();
    } catch (error) {
      console.warn('Черновик до входа недоступен');
    }
    return result;
  };

  /* ---------- Публикация гостем: сначала вход ---------- */
  document.addEventListener(
    'submit',
    event => {
      const binding = bound;
      if (!binding || event.target !== binding.form || signedIn()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const form = binding.form;
      if (binding.paused) {
        form.querySelector('.guest-ask-v121')?.scrollIntoView({ block: 'center' });
        form.querySelector('[data-guest-resume-v121]')?.focus();
        return say('Сначала выбери: продолжить прежний черновик или удалить его');
      }
      const invalid = [...form.elements].find(el => el.willValidate && !el.checkValidity());
      if (invalid) {
        try {
          if (typeof focusWishFieldV53 === 'function' && invalid.name) focusWishFieldV53(form, invalid.name);
        } catch {
          /* поле найдёт сам браузер */
        }
        invalid.reportValidity();
        return;
      }
      clearTimeout(binding.timer);
      live = binding.state.id;
      save(binding);
      /* Экран входа — отдельный шаг: «Назад» возвращает в заполненную форму. */
      try {
        if (typeof enterViewV50 === 'function') enterViewV50('auth:wish', () => openAuth());
      } catch {
        /* без истории переходов */
      }
      openAuth();
    },
    true
  );
  window.addEventListener('pagehide', () => {
    if (bound && !signedIn()) {
      clearTimeout(bound.timer);
      save(bound);
    }
  });

  /* Экран входа объясняет, зачем он открылся и что будет с формой. */
  function paintLead() {
    const draft = signedIn() ? null : read();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (!draft || !lead || lead.dataset.guestWishV121) return;
    lead.dataset.guestWishV121 = '1';
    lead.textContent = short(draft.fields.title)
      ? 'Войди или зарегистрируйся, чтобы опубликовать желание ' + named(draft)
      : 'Войди или зарегистрируйся, чтобы опубликовать желание';
    document.querySelector('#modal .auth-draft-v113')?.remove();
    const note = document.createElement('p');
    note.className = 'auth-draft-v113 auth-draft-v121';
    note.textContent = storageFailed
      ? 'Сохранить черновик на устройстве не получилось. Войди в этой же вкладке и не обновляй страницу — форма останется заполненной. При регистрации с подтверждением почты желание придётся ввести заново.'
      : (draft.photos ? 'Заполненная форма и фото сохранены' : 'Заполненная форма сохранена') +
        ' на этом устройстве. После входа откроем её — проверишь и опубликуешь сам.' +
        (photosFailed ? ' Фото сохранить не удалось: после обновления страницы их нужно выбрать заново.' : '');
    lead.after(note);
  }
  const openAuthBase = openAuth;
  openAuth = function () {
    const result = openAuthBase.apply(this, arguments);
    try {
      paintLead();
    } catch {
      /* экран входа без пояснения */
    }
    return result;
  };

  /* Регистрация: отмечаем в аккаунте, что на устройстве остался черновик (только дата, без текста),
     а если нужна почта — привязываем черновик к этому адресу, чтобы он не открылся другому аккаунту. */
  const authSubmitBase = authSubmit;
  /* Вход «видят» все открытые вкладки сайта. Черновик сам открывает только та, где человек вошёл:
     вкладка из письма (в адресе был ключ входа) или вкладка, где только что был открыт экран входа. */
  let hashLogin = /[#&]access_token=/.test(location.hash),
    authSeenAt = 0,
    actedHere = false;
  authSubmit = async function (event) {
    authSeenAt = Date.now();
    const signup = event?.submitter?.value === 'signup',
      draft = signup ? read() : null;
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    let unpatch = null;
    if (draft && typeof db !== 'undefined' && db?.auth?.signUp) {
      const auth = db.auth,
        base = auth.signUp,
        own = Object.prototype.hasOwnProperty.call(auth, 'signUp');
      auth.signUp = function (credentials) {
        return base.call(this, {
          ...credentials,
          options: {
            ...(credentials?.options || {}),
            data: { ...(credentials?.options?.data || {}), [META]: new Date().toISOString() }
          }
        });
      };
      unpatch = () => {
        if (own) auth.signUp = base;
        else delete auth.signUp;
      };
    }
    let result;
    try {
      result = await authSubmitBase.apply(this, arguments);
    } finally {
      unpatch?.();
    }
    authSeenAt = Date.now();
    const waiting = read();
    if (signup && waiting && !signedIn() && !overlayOpen()) {
      write({ ...waiting, wait: await emailMark(email), updated: Date.now() });
      modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Черновик желания ${safe(named(waiting))}${storageFailed ? ' сохранить на устройстве не получилось: после подтверждения почты желание нужно будет ввести заново.' : (waiting.photos && !photosFailed ? ' и фото сохранены' : ' сохранён') + ' на этом устройстве. Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — форма откроется заполненной, а публиковать её будешь ты.'}</p>
<p class="small muted">Если открыть письмо на другом устройстве или в другом браузере, черновика там не будет: он останется здесь и будет ждать 3 дня. Войди здесь — и он откроется.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  /* ---------- После входа ---------- */
  let adopting = false,
    userMark = '',
    lastUser = null,
    timer = 0;
  /* Черновик переходит в аккаунт: дальше работает обычный черновик аккаунта на этом устройстве. */
  async function adopt(draft, actor, openForm = null) {
    if (adopting || !signedIn() || user.id !== actor) return false;
    adopting = true;
    try {
      const files = await loadPhotos(draft.id);
      if (!signedIn() || user.id !== actor) return false;
      const key = draftKeyV52('wish', actor),
        saved = { kind: 'wish', actor, id: draft.id, fields: draft.fields, updated: draft.updated };
      try {
        localStorage.setItem(key, JSON.stringify(saved));
      } catch {
        /* останется в памяти вкладки */
      }
      localDraftPhotosV52.set(key, files);
      try {
        if (typeof queueDraftMediaV54 === 'function')
          await queueDraftMediaV54(key, () =>
            files.length
              ? putDraftMedia153(key, draft.id, files)
              : draftMediaTransactionV54('readwrite', store => store.delete(key))
          );
      } catch {
        /* фото остались в памяти вкладки */
      }
      if (!signedIn() || user.id !== actor) return false;
      let form = openForm;
      if (!form?.isConnected) {
        openRequestEditor(null, {});
        form = currentForm();
      }
      const binding = localDraftBindingsV52.get('wish');
      if (!form?.elements?.title || !binding || binding.form !== form) return false;
      const restored = await restoreLocalDraftV52(binding, 'wish', saved);
      if (restored === false) return false;
      for (const node of form.querySelectorAll('.draft-actions-v52, .guest-draft-v121, .guest-ask-v121')) node.remove();
      drop();
      const lost = Math.max(0, Number(draft.photos || 0) - files.length);
      binding.status.textContent =
        'Черновик, начатый до входа, восстановлен' +
        (files.length ? ' вместе с фото' : '') +
        (lost ? '. Фото восстановить не удалось — выбери их заново' : '') +
        '. Проверь его и опубликуй, когда будешь готов.';
      say('Черновик восстановлен. Проверь его и опубликуй, когда будешь готов');
      return true;
    } finally {
      adopting = false;
    }
  }
  function conflict(draft, own, actor) {
    modal({
      title: 'Два черновика желания',
      body: `<div class="draft-conflict-v121"><p>В этом аккаунте на устройстве уже сохранён черновик ${safe(named(own))} (${safe(when(own.updated))}).</p>
<p>До входа здесь начато новое желание ${safe(named(draft))} (${safe(when(draft.updated))}).</p>
<p class="small muted">На устройстве хранится один черновик желания для аккаунта. Ничего не заменено — выбери, какой оставить.</p>
<button class="btn block" type="button" data-conflict-v121="new">Продолжить новое — прежний черновик удалить</button>
<button class="btn ghost block" type="button" data-conflict-v121="old">Оставить прежний — новое удалить</button>
<button class="btn ghost block" type="button" data-conflict-v121="later">Решить позже</button></div>`
    });
    const host = document.querySelector('#modal .draft-conflict-v121');
    host?.addEventListener('click', async event => {
      const choice = event.target.closest('[data-conflict-v121]')?.dataset.conflictV121;
      if (!choice || !signedIn() || user.id !== actor) return;
      for (const button of host.querySelectorAll('button')) button.disabled = true;
      if (choice === 'new') {
        if (typeof socialRpc === 'function' && own.id !== draft.id)
          socialRpc('draft_delete', { id: own.id }).catch(() => {});
        closeModal();
        await adopt(draft, actor);
      } else if (choice === 'old') {
        drop();
        closeModal();
        openRequestEditor(null, {});
        say('Оставлен прежний черновик. Нажми «Продолжить черновик», чтобы открыть его');
      } else {
        closeModal();
        say('Оба черновика на месте. Новый предложим, когда откроешь форму желания');
      }
    });
  }
  function seenHere(actor) {
    try {
      const stamp = user.user_metadata?.[META];
      if (stamp) localStorage.setItem(NOTE_KEY + actor, stamp);
    } catch {
      /* хранилище недоступно */
    }
  }
  /* Письмо открыли на другом устройстве: объясняем, где остался черновик. */
  function explainOtherDevice(actor) {
    try {
      const stamp = user.user_metadata?.[META],
        age = Date.now() - Date.parse(stamp);
      if (!stamp || !(age >= 0 && age < TTL) || localStorage.getItem(NOTE_KEY + actor) === stamp) return;
      if (typeof requests !== 'undefined' && requests.some(r => r.buyer_id === actor)) return; // желание уже опубликовано
      if (typeof readLocalDraftV52 === 'function' && readLocalDraftV52('wish', actor)) return; // черновик уже в этом аккаунте на этом устройстве
      localStorage.setItem(NOTE_KEY + actor, stamp);
      modal({
        title: 'Черновик остался на другом устройстве',
        body: `<p>Перед регистрацией ты начал заполнять желание. Его черновик сохранён только на том устройстве и в том браузере, где ты его заполнял, — сюда он не передаётся.</p>
<p>Открой сайт там и войди в этот аккаунт: форма откроется заполненной. Черновик ждёт 3 дня.</p>
<p class="small muted">Здесь желание можно создать заново.</p>
<button class="btn block" type="button" onclick="closeModal();openRequest()">Создать желание здесь</button>
<button class="btn ghost block" type="button" onclick="closeModal()">Понятно</button>`
      });
    } catch {
      /* без пояснения */
    }
  }
  async function afterLogin(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const again = () => {
      if (tries < 1200) timer = setTimeout(() => afterLogin(expected, tries + 1), 500);
    };
    userMark = userMark || (await emailMark(user.email));
    if (!signedIn() || user.id !== expected) return;
    const draft = read();
    const profileReady = typeof profile !== 'undefined' && profile && profile.id === expected;
    if (!draft || (draft.wait && draft.wait !== userMark)) {
      /* Своего черновика на этом устройстве нет (или он ждёт другой аккаунт и этому не показывается). */
      if (!draft && user.user_metadata?.[META]) {
        if (overlayOpen() || !profileReady || document.visibilityState === 'hidden') return again();
        explainOtherDevice(expected);
      }
      return;
    }
    seenHere(expected); // черновик на этом устройстве: пояснение про другое устройство здесь не нужно
    if (!actedHere) return; // вошли не в этой вкладке или черновик давний: предложим кнопкой, сами не открываем
    if (document.visibilityState === 'hidden') return again(); // вкладка в фоне подождёт: черновик откроет та, на которую смотрит человек
    if (
      overlayOpen() ||
      (!profileReady && tries < 12) ||
      (typeof requestEditorState !== 'undefined' && requestEditorState?.busy)
    )
      return again();
    const own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', expected) : null;
    if (own && own.id !== draft.id) return conflict(draft, own, expected);
    if (!(await adopt(draft, expected)) && signedIn() && user.id === expected && read()) again();
  }
  /* ---------- Главная: напоминание о черновике с действиями «Продолжить» и «Удалить черновик» ---------- */
  let barSignature = '';
  function paintBar() {
    const anchor = document.getElementById('wishBarV64');
    if (!anchor) return;
    const draft = read(),
      mine = draft && (!signedIn() ? true : !draft.wait || draft.wait === userMark);
    const editing = !!(bound && bound.form.isConnected && overlayOpen()) || adopting;
    const signature = mine && !editing ? [signedIn() ? user.id : 'guest', draft.id, draft.updated].join('|') : '';
    let bar = document.getElementById('guestDraftBarV121');
    if (signature === barSignature && !!bar === !!signature) return;
    barSignature = signature;
    if (!signature) {
      bar?.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('section');
      bar.id = 'guestDraftBarV121';
      bar.className = 'guest-bar-v121';
      bar.setAttribute('aria-label', 'Черновик желания');
      bar.innerHTML =
        '<p></p><div><button type="button" class="btn ghost" data-guest-bar-v121="resume">Продолжить</button><button type="button" class="mini-link" data-guest-bar-v121="discard">Удалить черновик</button></div>';
      bar.addEventListener('click', event => {
        const action = event.target.closest('[data-guest-bar-v121]')?.dataset.guestBarV121,
          stored = read();
        if (!action || !stored) return;
        if (action === 'discard') {
          drop();
          say('Черновик удалён');
          return paintBar();
        }
        if (!signedIn()) {
          live = stored.id;
          openRequestEditor(null, {});
          return;
        }
        const actor = user.id,
          own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', actor) : null;
        if (own && own.id !== stored.id) conflict(stored, own, actor);
        else void adopt(stored, actor);
      });
      anchor.after(bar); // сразу под строкой желания — на первом экране
    }
    bar.querySelector('p').textContent =
      `Черновик желания ${named(draft)}${draft.photos ? ' с фото' : ''} сохранён на этом устройстве` +
      (signedIn() ? ' — он начат до входа.' : '.');
  }
  /* ГИММИ 157.5 (CL2-PERF-05): смена аккаунта — сразу по событию gimmi:account, опрос реже (был раз в 300 мс). */
  const tickV157 = () => {
    const id = signedIn() ? user.id : null;
    if (!id && overlayOpen() && document.querySelector('#modal .auth-lead-v65, #modal .auth-form-v65'))
      authSeenAt = Date.now();
    if (id !== lastUser) {
      lastUser = id;
      userMark = '';
      clearTimeout(timer);
      actedHere = !!id && (hashLogin || Date.now() - authSeenAt < 8000);
      if (id) hashLogin = false;
      skipHero = id && heroTitle ? { title: heroTitle, until: Date.now() + 20000 } : null;
      heroTitle = '';
      if (id) {
        bound = null;
        void afterLogin(id);
      }
    }
    try {
      paintBar();
    } catch {
      /* главная без напоминания */
    }
  };
  document.addEventListener('gimmi:account', () => setTimeout(tickV157, 0));
  setInterval(tickV157, 1000);

  window.gimiGuestWishV121 = { read, drop };
})();
