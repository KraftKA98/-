/* ГИММИ 164.3.73 (аудит, п. 301): один модуль черновиков вместо шести (ease-v52, draft-media-v54, journey-v59, first-wish-v113,
   draft-v121, secure-drafts).
   • У каждого черновика один ключ: текст — localStorage, фото и файлы — IndexedDB под тем же ключом. Ключи и формат прежние,
     поэтому черновики, сохранённые до этого выпуска, открываются без переноса:
       hochu_draft_v52_<аккаунт>_<wish|crowd|meet>          — черновик аккаунта, который заполняется сейчас;
       gimi_draft_archive_v59_<аккаунт>_<wish|crowd|meet>_<id> — остальные черновики аккаунта («Мои дела» → «Черновики»);
       gimi_guest_wish_v121                               — желание, начатое до входа (3 дня).
   • Новый черновик не стирает прежний: прежний переходит в список «Черновики».
   • Желание, начатое до входа, после входа открывается той же заполненной формой. Публикует человек сам.
   • Черновики сообщений и предложений (внизу файла) шифруются ключом устройства и лежат отдельно.
   Наружу — window.gimmiDrafts; ничего не отправляется и не публикуется само. */
(() => {
  'use strict';
  const store = gimmiCore.drafts,
    safe = gimmiCore.esc,
    KINDS = ['wish', 'crowd', 'meet'],
    UUID = /^[0-9a-f-]{36}$/i,
    GUEST = 'gimi_guest_wish_v121',
    PREV = GUEST + '_prev', // новый аудит, п. 403: прежний черновик гостя, пока в форме новый текст
    GUEST_TTL = 72 * 3600 * 1000,
    ARCHIVE = 'gimi_draft_archive_v59_',
    NOTE = 'gimi_wish_draft_note_v121_',
    META = 'wish_draft_v121';
  const ownKey = (kind, actor) => 'hochu_draft_v52_' + actor + '_' + kind;
  const archiveKey = (kind, id, actor) => ARCHIVE + actor + '_' + kind + '_' + id;
  const accountId = () => (typeof user !== 'undefined' && user?.id) || null;
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const failed = (code, error) => gimmiCore.report(code, 'drafts-v164', error);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* Поля, которые форма получила позже (догруженные разделы), изменением человека не считаются. */
  const differs = (before, now) => Object.keys(before).some(name => !same(before[name], now[name]));

  /* ---------- Хранилище устройства ---------- */
  const bases = new Map();
  function base(name, area, options) {
    if (!bases.has(name)) {
      const opening = new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) throw Error('Хранилище устройства недоступно');
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(area, options);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || Error('Хранилище устройства недоступно'));
        request.onblocked = () => reject(Error('Закрой старую вкладку сайта'));
      });
      bases.set(name, opening);
      opening.catch(() => bases.delete(name)); // следующая попытка откроет хранилище заново
    }
    return bases.get(name);
  }
  async function use(name, area, options, mode, work) {
    const opened = await base(name, area, options);
    return new Promise((resolve, reject) => {
      const tx = opened.transaction(area, mode),
        request = work(tx.objectStore(area));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error || request.error || Error('Запись на устройство прервана'));
    });
  }
  const media = (mode, work) => use('hochu-device-drafts-v54', 'media', { keyPath: 'key' }, mode, work);
  const forget = key => media('readwrite', area => area.delete(key));

  /* ---------- Фото и файлы ---------- */
  const queues = new Map(), // ключ → последняя запись: читаем и копируем только после неё
    marks = new Map(), // ключ → что уже записано
    kept = new Map(); // ключ → { id, files, docs }: запас на случай, если хранилище не приняло файлы
  function queue(key, job) {
    const next = (queues.get(key) || Promise.resolve()).then(job, job);
    queues.set(key, next);
    const done = () => queues.get(key) === next && queues.delete(key);
    next.then(done, done);
    return next;
  }
  /* Часть браузеров на WebKit не сохраняет File и Blob: тогда пишем байты под тем же ключом. */
  async function putMedia(key, id, files, docs) {
    const put = value => media('readwrite', area => area.put({ key, id, updated: Date.now(), ...value }));
    try {
      return await put({ files, docs });
    } catch (error) {
      if (error.name === 'QuotaExceededError') throw error;
      const bytes = async f => ({
        name: f.name || 'photo',
        type: f.type,
        modified: f.lastModified,
        bytes: await f.arrayBuffer()
      });
      return put({
        files: await Promise.all(files.map(bytes)),
        docs: await Promise.all(docs.map(async d => ({ kind: d.kind, file: await bytes(d.file) }))),
        binary153: true
      });
    }
  }
  async function readMedia(key, id) {
    let row = null,
      broken = false;
    try {
      row = await media('readonly', area => area.get(key));
    } catch {
      broken = true; // решает тот, кто читает: показать «выбери фото заново» или не трогать черновик
    }
    if (row?.id !== id) row = kept.get(key)?.id === id ? kept.get(key) : null;
    const file = f => (row.binary153 ? new File([f.bytes], f.name, { type: f.type, lastModified: f.modified }) : f);
    return {
      broken: broken && !row,
      files: (row?.files || []).map(file).filter(f => f instanceof Blob && f.size > 0),
      docs: (row?.docs || []).map(d => ({ kind: d.kind, file: file(d.file) })).slice(0, 5)
    };
  }
  async function loadMedia(key, id) {
    await Promise.resolve(queues.get(key)).catch(() => {}); // ошибка записи уже показана в форме
    return readMedia(key, id);
  }
  function erase(key) {
    store.remove(key);
    kept.delete(key);
    marks.delete(key);
    queue(key, () => forget(key)).catch(() => {}); // нет хранилища фото — стирать нечего
  }

  /* ---------- Черновики аккаунта ---------- */
  const validOwn = (draft, kind, actor) =>
    draft?.actor === actor && draft.kind === kind && draft.fields && typeof draft.fields === 'object' ? draft : null;
  const readOwn = (kind, actor) => validOwn(store.read(ownKey(kind, actor)), kind, actor);
  function list(actor) {
    const rows = KINDS.map(kind => readOwn(kind, actor)).filter(Boolean);
    for (const key of store.keys(ARCHIVE + actor + '_')) {
      const draft = store.read(key);
      if (!KINDS.includes(draft?.kind) || !validOwn(draft, draft.kind, actor) || !UUID.test(draft.id)) continue;
      if (!rows.some(row => row.kind === draft.kind && row.id === draft.id)) rows.push({ ...draft, archived: true });
    }
    return rows.sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
  }
  /* Прежний черновик уступает место новому и остаётся в списке — вместе с фото. null — на устройстве нет места. */
  function archive(kind, draft, from = ownKey(kind, draft.actor), to = archiveKey(kind, draft.id, draft.actor)) {
    const row = { ...draft, archived: true, photo_count: Number(draft.photos) || 0 };
    if (!store.write(to, row)) return null;
    return queue(from === PREV ? to : from, async () => {
      const { files, docs, broken } = await readMedia(from, draft.id);
      if (broken && globalThis.indexedDB && row.photo_count) throw Error('Не удалось проверить сохранённые фото. Повтори попытку.');
      if (!files.length && !docs.length) return;
      kept.set(to, { id: draft.id, files, docs });
      await putMedia(to, draft.id, files, docs);
      store.write(to, { ...row, photo_count: files.length });
    });
  }
  async function makeRoom(kind, actor, id) {
    const own = readOwn(kind, actor);
    if (!own || own.id === id) return false;
    const parked = archive(kind, own);
    if (!parked) throw Error('На устройстве не хватает места для второго черновика.');
    await parked;
    erase(ownKey(kind, actor));
    return true;
  }
  function remove(kind, actor, id = null) {
    const current = readOwn(kind, actor),
      target = id || current?.id;
    if (!id || !current || current.id === id) erase(ownKey(kind, actor));
    if (UUID.test(target)) erase(archiveKey(kind, target, actor));
    const b = bindings.get(kind);
    if (b?.actor === actor && (!id || idOf(b) === id)) {
      b.done = true;
      bindings.delete(kind);
    }
  }

  /* ---------- Черновик до входа. Если хранилище недоступно, он живёт в памяти вкладки ---------- */
  let memory = null,
    storageFailed = false,
    photosFailed = false,
    live = ''; // черновик, который заполняется в этой вкладке: его возвращаем в форму без вопросов
  const fresh = draft => {
    const age = Date.now() - Number(draft?.updated);
    return draft?.v === 1 && UUID.test(draft.id) && draft.fields && age < GUEST_TTL && age > -60000 ? draft : null;
  };
  function readGuest(key = GUEST) {
    const draft = store.read(key);
    if (draft && !fresh(draft)) erase(key);
    return fresh(draft) || (storageFailed && key === GUEST ? fresh(memory) : null);
  }
  /* Новый аудит, п. 403: у гостя два места — текущий черновик и отложенный (PREV). Фото переезжают вместе с текстом,
     все переезды стоят в одной очереди — у текущего.
     park: новый текст занимает место черновика, прежний ждёт рядом. false — отложить некуда (нет места на устройстве). */
  function park(previous, id) {
    const prev = readGuest(PREV);
    if (prev && prev.id !== id && !previous.edited) return true; // фраза, к которой не притронулись, не вытесняет отложенный черновик
    const moved = archive('wish', previous, GUEST, PREV);
    moved?.catch(error => failed('guest_prev', error));
    return !!moved;
  }
  function writeGuest(draft) {
    memory = draft;
    storageFailed = !store.write(GUEST, draft);
    return !storageFailed;
  }
  function dropGuest() {
    memory = null;
    live = '';
    erase(GUEST);
    const prev = readGuest(PREV),
      moved = prev && archive('wish', prev, PREV, GUEST); // отложенный черновик — снова текущий: о нём напомнит главная
    if (moved) {
      store.remove(PREV);
      moved.then(() => erase(PREV), error => failed('guest_prev', error));
    }
    paintBar();
  }

  /* ---------- Форма ---------- */
  const bindings = new Map();
  let quiet = false; // человек уже выбрал черновик — вопросы о других не показываем
  let meetState = null; // форма «Позвать людей» своего состояния не держит: здесь только номер черновика
  const stateOf = kind => (kind === 'wish' ? requestEditorState : kind === 'meet' ? meetState : crowdDraftV43);
  const idOf = b => b.state.id || b.state.token;
  const alive = b =>
    !b.done && bindings.get(b.kind) === b && accountId() === b.actor && b.form.isConnected && stateOf(b.kind) === b.state;
  function fieldsOf(form) {
    const fields = {};
    for (const el of form.elements) {
      if (
        !el.name ||
        ['password', 'email', 'tel', 'file', 'submit', 'button'].includes(el.type) ||
        el.autocomplete?.startsWith('cc-') ||
        (el.type === 'radio' && !el.checked)
      )
        continue;
      if (el.type === 'checkbox' && form.elements.namedItem(el.name)?.length > 1) {
        fields[el.name] ??= [];
        if (el.checked) fields[el.name].push(el.value);
      } else fields[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    }
    return fields;
  }
  function attachments(b) {
    const photos =
      b.kind === 'wish'
        ? orderedRequestItemsV54(b.state)
            .filter(x => x.kind === 'new')
            .map(x => x.item.file)
        : b.state.photos.map(p => p.file);
    return { files: photos, docs: (b.form.corpFilesV145?.add || []).slice() };
  }
  function note(b, text, loud = false) {
    if (!b.status.isConnected) return;
    if (loud) b.status.hidden = false; // спокойную заметку форма прячет: о том же говорит заметка аккаунта
    if (b.status.textContent !== text) b.status.textContent = text;
  }
  function savedText(b, count, ok = true) {
    if (b.actor)
      return ok
        ? count
          ? 'Текст и вложения сохранены на этом устройстве.'
          : 'Текст черновика сохранён на этом устройстве.'
        : 'Вложения не сохранились. После перезагрузки выбери их заново.';
    if (storageFailed)
      return 'Сохранить черновик на устройстве не получилось (так бывает в приватном режиме). Не закрывай и не обновляй эту вкладку: войди в ней — форма останется заполненной.';
    if (!ok)
      return 'Текст черновика сохранён на этом устройстве, а фото сохранить не удалось: после обновления страницы их нужно будет выбрать заново.';
    return (
      (count ? 'Черновик и фото сохранены' : 'Черновик сохранён') +
      ' на этом устройстве. Войти понадобится только перед публикацией.'
    );
  }
  /* Сохранить открытую форму. Вызывается при каждой правке, смене фото, закрытии окна и уходе со страницы. */
  function save(kind) {
    const b = bindings.get(kind);
    if (!b || !b.before || b.paused || !alive(b) || b.state.editing || b.state.published) return;
    const id = idOf(b),
      fields = fieldsOf(b.form),
      step = b.form.wizardV59?.step, // новый аудит, п. 466: «Продолжить» вернёт на шаг, где человек остановился
      { files, docs } = attachments(b),
      count = files.length + docs.length,
      touched = count > 0 || differs(b.before, fields);
    if (!b.saved && !touched && !b.filled) return;
    if (b.actor) {
      const previous = readOwn(kind, b.actor);
      if (previous && previous.id !== id) {
        if (!touched) return; // форму только открыли: сохранённый черновик остаётся на месте
        const parked = archive(kind, previous);
        if (!parked)
          return note(b, 'На устройстве не хватает места: этот текст не сохранён. Не закрывай форму до публикации.', true);
        parked.catch(error => failed('archive', error));
      }
      if (!store.write(b.key, { kind, actor: b.actor, id, fields, updated: Date.now(), photos: files.length, step }))
        return note(b, 'Не удалось сохранить черновик на устройстве. Не закрывай форму до публикации.', true);
    } else {
      const previous = readGuest(),
        own = previous?.id === id;
      if (previous && !own && !park(previous, id))
        return note(b, 'На устройстве не хватает места: этот текст не сохранён. Не закрывай форму до публикации.', true);
      live = id;
      writeGuest({
        v: 1,
        id,
        fields,
        updated: Date.now(),
        wait: own ? previous.wait || '' : '',
        photos: files.length,
        step,
        edited: touched || (own && previous.edited) // человек что-то изменил в форме или добавил фото
      });
    }
    b.saved = true;
    const mark = JSON.stringify([
      id,
      docs.map(d => [d.kind, d.file.name, d.file.size, d.file.lastModified]),
      files.map(f => [f.name, f.size, f.lastModified])
    ]);
    if (marks.get(b.key) === mark) return note(b, savedText(b, count));
    marks.set(b.key, mark);
    kept.set(b.key, { id, files, docs });
    note(b, count ? 'Текст сохранён. Сохраняем фото на устройстве…' : savedText(b, 0), storageFailed);
    const finish = ok => {
      if (marks.get(b.key) !== mark) return; // за это время состав фото снова изменился
      if (!ok) marks.delete(b.key);
      if (!b.actor) photosFailed = !ok && count > 0;
      if (count && alive(b)) note(b, savedText(b, count, ok), !ok);
    };
    queue(b.key, () => (count ? putMedia(b.key, id, files, docs) : forget(b.key))).then(
      () => finish(true),
      () => finish(false)
    );
  }
  /* Единственное место, где черновик возвращается в форму: свой, из списка, из аккаунта и начатый до входа. */
  async function restore(b, draft, key) {
    const before = fieldsOf(b.form),
      { files, docs } = key ? await loadMedia(key, draft.id) : { files: [], docs: [] };
    if (!alive(b)) return null;
    if (differs(before, fieldsOf(b.form))) {
      note(b, 'Форма изменилась. Нажми «Продолжить» ещё раз, если хочешь заменить введённые поля.', true);
      return null;
    }
    const { form, state, kind } = b,
      fields = draft.fields;
    gimmiCore.hooks.run('draft:restore', { kind, form, state, fields });
    b.paused = true; // поля меняются по одному: сохраняем, когда у формы уже номер этого черновика
    const picker = form.querySelector('.category-picker');
    if (picker && isKnownCategory(fields.category)) {
      picker.outerHTML = categoryPicker(fields.category);
      const current = form.querySelector('.category-picker');
      refreshRequestFields(current);
      refreshGenericBrandFields(current);
    }
    for (const [name, value] of Object.entries(fields)) {
      const el = form.elements.namedItem(name);
      if (!el || ['category', 'categoryParent', 'categoryChild'].includes(name) || el.type === 'file') continue;
      if (Array.isArray(value)) {
        for (const input of Array.from(el)) if (input.type === 'checkbox') input.checked = value.includes(input.value);
      } else if (el.type === 'checkbox') el.checked = [true, 'true', 'on'].includes(value);
      else el.value = String(value ?? '');
    }
    /* Аудит 116, п. 677: день из черновика мог пройти — просим выбрать новый, а не публикуем вчерашний. */
    const date = kind === 'meet' && form.elements.date,
      past = !!date && !!date.value && date.value < date.min;
    if (past) date.value = '';
    if (fields.alt_v117) form.querySelector('[name=alt_v117]')?.dispatchEvent(new Event('change', { bubbles: true }));
    if (docs.length && form.corpFilesV145) {
      form.corpFilesV145.add = docs;
      form.dispatchEvent(new Event('restore-corp-files'));
    }
    const photos = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    if (kind === 'wish') state.id = draft.id;
    else state.token = draft.id;
    b.saved = true;
    b.paused = false;
    if (kind === 'wish') {
      if (b.actor) {
        socialDraftContext = { actor: b.actor, id: draft.id, form, data: null };
        socialDraftKnown.add(draft.id);
      }
      for (const p of state.files) URL.revokeObjectURL(p.url);
      state.files = photos;
      renderRequestPhotoDraft();
      refreshRequestBudget(form);
    } else {
      for (const p of state.photos) URL.revokeObjectURL(p.url);
      state.photos = photos.map(p => ({ ...p, id: crypto.randomUUID(), path: null }));
      if (kind === 'crowd') renderCrowdDraftV43();
    }
    if (draft.step) showWizardStepV59(form, draft.step > 1 ? 2 : 1); // третий шаг — проверка, её собирают заново
    form.dispatchEvent(new Event('input', { bubbles: true }));
    const count = Number(draft.photo_count ?? draft.photos) || 0;
    return { photos: files.length, lost: Math.max(0, count - files.length), past };
  }
  const restoredText = ({ photos, lost, past }, lead = 'Черновик восстановлен') =>
    lead +
    (photos ? ' вместе с фото' : '') +
    (lost ? '. Фото восстановить не удалось — выбери их заново' : '') +
    (past ? '. День встречи уже прошёл — выбери новый' : '') +
    '. Проверь поля перед публикацией.';
  async function openWith(kind, draft, key) {
    if (kind === 'meet') await lazyScriptV138('meet-v101.js');
    else await gimmiLate.load(); // форма должна открыться в том же вызове
    quiet = true;
    try {
      if (kind === 'wish') openRequest();
      else if (kind === 'meet') window.gimiMeetV101.openCreate();
      else newCrowdV200();
    } finally {
      quiet = false;
    }
    const b = bindings.get(kind);
    if (!b || !alive(b)) return null;
    await b.ready;
    const result = await restore(b, draft, key);
    return result && { ...result, b };
  }

  /* Форма нового желания или группы открыта. Поля, которые добавляют другие модули, появляются в том же вызове —
     поэтому исходный вид формы запоминаем сразу после него. */
  function attach(form, kind, prefill = {}) {
    if (kind === 'meet') meetState = { token: crypto.randomUUID(), photos: [] };
    const state = stateOf(kind),
      actor = accountId();
    if (!form || !state || state.editing || (!actor && kind !== 'wish')) return;
    const box = document.createElement('section');
    box.className = 'draft-recovery-v52' + (actor ? '' : ' guest-draft-v121');
    box.setAttribute('aria-label', 'Черновик');
    const status = document.createElement('p');
    status.className = 'small muted';
    status.setAttribute('role', 'status');
    status.textContent = kind === 'meet'
      ? 'Текст сохраняется на этом устройстве, когда хранилище доступно.'
      : actor
      ? 'Текст и фото черновика сохраняются на этом устройстве, когда хранилище доступно.'
      : 'Заполни без регистрации — войти понадобится только перед публикацией.';
    box.append(status);
    form.prepend(box);
    const b = {
      kind,
      actor,
      key: actor ? ownKey(kind, actor) : GUEST,
      form,
      state,
      status,
      before: null, // поля сразу после открытия
      filled: Object.values(prefill || {}).some(Boolean),
      saved: false,
      paused: false,
      done: false
    };
    bindings.set(kind, b);
    const changed = () => save(kind);
    form.addEventListener('input', changed);
    form.addEventListener('change', changed);
    const silent = quiet;
    b.ready = Promise.resolve().then(() => {
      if (!alive(b)) return;
      b.before = fieldsOf(form);
      if (!actor) guestForm(b, prefill);
      else if (!silent) ownForm(b);
    });
    paintBar();
    return state;
  }
  /* Вопрос о найденном черновике: всегда наверху формы, на любом шаге. */
  function ask(form, text, onResume, onDiscard, row) {
    const box = document.createElement('section');
    box.className = row ? 'guest-bar-v121' : 'guest-ask-v121';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Найден черновик');
    box.innerHTML =
      '<p></p><div class="draft-actions-v52"><button type="button" class="btn ghost" data-guest-resume-v121>Продолжить</button><button type="button" class="mini-link" data-guest-discard-v121>Удалить черновик</button></div>';
    box.firstChild.textContent = text;
    const [resume, discard] = box.querySelectorAll('button');
    if (row) {
      resume.textContent = 'Открыть';
      discard.textContent = '×';
      discard.className = resume.className;
      discard.setAttribute('aria-label', 'Удалить черновик');
    }
    resume.addEventListener('click', async () => {
      resume.disabled = true;
      try {
        if (await onResume()) box.remove();
      } finally {
        resume.disabled = false;
      }
    });
    discard.addEventListener('click', async () => {
      const sure = { title: 'Удалить черновик?', text: text + ' сотрётся с этого устройства.', input: false, ok: 'Удалить', danger: true };
      if (row && !(await gimmiCore.ask(sure))) return;
      onDiscard();
      box.remove();
      toast('Черновик удалён');
    });
    const steps = form.querySelector(':scope > .wizard-progress-v59');
    if (steps) steps.after(box);
    else form.prepend(box);
  }
  const short = text => {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text;
  };
  const named = draft => (short(draft.fields.title) ? '«' + short(draft.fields.title) + '»' : 'без названия');
  const when = stamp =>
    new Date(stamp).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  function ownForm(b) {
    const { form, kind, actor } = b,
      own = readOwn(kind, actor),
      guest = kind === 'wish' ? readGuest() : null;
    /* На устройстве остался черновик, начатый до входа. Чужой (ждёт подтверждения другой почты) не показываем.
       Вопрос всегда один: остальные черновики лежат в «Моих делах». */
    if (guest && (!guest.wait || guest.wait === mark))
      return ask(
        form,
        `Есть черновик желания ${named(guest)}, начатый до входа (${when(guest.updated)}).` +
          (own && own.id !== guest.id ? ' Прежний черновик останется в «Моих делах».' : ''),
        () => adopt(guest, actor, b),
        dropGuest
      );
    if (own && !b.filled)
      ask(
        form,
        `Есть черновик ${named(own)} от ${when(own.updated)}${own.photos ? ', с фото' : ''}. Продолжить его или начать заново?`,
        async () => {
          /* Пока решали, новый текст мог занять место черновика: тогда он уже в списке, под своим ключом. */
          const now = list(actor).find(d => d.kind === kind && d.id === own.id);
          if (!now || !alive(b)) return false;
          const result = await restore(b, now, now.archived ? archiveKey(kind, now.id, actor) : ownKey(kind, actor));
          if (result) note(b, restoredText(result), true);
          return result;
        },
        () => {
          remove(kind, actor, own.id);
          if (kind === 'wish') socialRpc('draft_delete', { id: own.id }).catch(error => failed('account_draft', error));
          note(b, 'Черновик удалён. Можно заполнить форму заново.');
        }
      );
  }

  /* ---------- Желание до входа ---------- */
  /* Отложенный черновик — одной строкой над формой: «Черновик «Диван угловой» · Открыть · ×». «Открыть» возвращает его
     вместе с фото, а то, что было в форме, занимает его место (это делает save: чужой черновик он не затирает). */
  function offerPrev(b) {
    const prev = readGuest(PREV);
    if (prev)
      ask(
        b.form,
        `Черновик ${named(prev)}${prev.photos ? ' с фото' : ''}`,
        async () => {
          const result = await restore(b, prev, PREV);
          if (!result) return null;
          if (readGuest(PREV)?.id === prev.id) erase(PREV);
          note(b, restoredText(result), true);
          offerPrev(b);
          return result;
        },
        () => erase(PREV),
        true
      );
  }
  const opened = new WeakSet(); // с чем форма уже открывалась
  function guestForm(b, prefill) {
    let stored = readGuest();
    /* Новый аудит, п. 403: пришёл новый текст — в форме остаётся он, а прежний черновик ждёт рядом. Без вопросов
       черновик возвращается, только если поле было пустым или текст тот же. */
    const text = !opened.has(prefill) && String(prefill.title || '').trim();
    opened.add(prefill); // та же форма, открытая повторно («Назад» с экрана входа), — не новый текст
    if (stored && text && text !== String(stored.fields.title || '').trim() && park(stored, idOf(b))) {
      store.remove(GUEST);
      stored = memory = null;
    }
    if (!stored || stored.id === live) offerPrev(b);
    if (!stored) return void (b.filled && save('wish'));
    if (stored.id === live)
      return void restore(b, stored, GUEST).then(result => {
        if (result) note(b, savedText(b, result.photos));
      });
    /* На устройстве уже есть черновик: молча не заменяем. Пока человек не выбрал, новый текст не сохраняется. */
    b.paused = true;
    ask(
      b.form,
      `Есть черновик желания ${named(stored)} от ${when(stored.updated)}${stored.photos ? ', с фото' : ''}. Продолжить его или начать заново?`,
      async () => {
        const result = await restore(b, stored, GUEST);
        if (result) {
          note(b, restoredText(result));
          toast(restoredText(result));
        }
        return result;
      },
      () => {
        dropGuest();
        b.paused = false;
        note(b, 'Черновик удалён. Можно заполнить желание заново.');
        save('wish');
      }
    );
  }
  /* Публикация гостем: сначала вход. */
  document.addEventListener(
    'submit',
    event => {
      const b = bindings.get('wish');
      if (!b || b.actor || accountId() || event.target !== b.form) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const form = b.form;
      if (b.paused) {
        form.querySelector('.guest-ask-v121')?.scrollIntoView({ block: 'center' });
        form.querySelector('[data-guest-resume-v121]')?.focus();
        return toast('Сначала выбери: продолжить прежний черновик или удалить его');
      }
      const invalid = [...form.elements].find(el => el.willValidate && !el.checkValidity());
      if (invalid) {
        if (invalid.name) focusWishFieldV53(form, invalid.name);
        return invalid.reportValidity();
      }
      b.filled = true;
      save('wish');
      /* Экран входа — отдельный шаг: «Назад» возвращает в заполненную форму. */
      enterViewV50('auth:wish', () => openAuth());
      openAuth();
    },
    true
  );
  /* Экран входа объясняет, зачем он открылся и что будет с формой. */
  gimmiCore.hooks.on(
    'auth:opened',
    () => {
      authSeenAt = Date.now();
      const draft = accountId() ? null : readGuest(),
        lead = document.querySelector('#modal .auth-lead-v65');
      if (!draft || !lead) return;
      lead.textContent =
        'Войди или зарегистрируйся, чтобы опубликовать желание' + (short(draft.fields.title) ? ' ' + named(draft) : '');
      const text = document.createElement('p');
      text.className = 'auth-draft-v113 auth-draft-v121';
      text.textContent = storageFailed
        ? 'Сохранить черновик на устройстве не получилось. Войди в этой же вкладке и не обновляй страницу — форма останется заполненной. При регистрации с подтверждением почты желание придётся ввести заново.'
        : (draft.photos ? 'Заполненная форма и фото сохранены' : 'Заполненная форма сохранена') +
          ' на этом устройстве. После входа откроем её — проверишь и опубликуешь сам.' +
          (photosFailed ? ' Фото сохранить не удалось: после обновления страницы их нужно выбрать заново.' : '');
      lead.after(text);
    },
    { order: 104, module: 'drafts-v164' }
  );

  /* ---------- Вход ----------
     Вход «видят» все открытые вкладки сайта. Черновик сама открывает только та, где человек вошёл: вкладка из письма
     (в адресе был ключ входа) или вкладка, где только что был открыт экран входа. */
  let hashLogin = /[#&]access_token=/.test(location.hash),
    authSeenAt = 0,
    actedHere = false,
    returning = false, // черновик ждёт своей очереди: другие возвраты после входа откроются после него
    adopting = false,
    mark = '',
    watch = 0;
  async function emailMark(email) {
    try {
      const text = 'gimi121:' + String(email || '').trim().toLowerCase(),
        digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      return ''; // без шифрования в браузере черновик не привязывается к почте
    }
  }
  /* Регистрация: отмечаем в аккаунте, что на устройстве остался черновик (только дата, без текста),
     а если нужна почта — привязываем черновик к этому адресу, чтобы он не открылся другому аккаунту. */
  const order = { order: 115, module: 'drafts-v164' };
  gimmiCore.hooks.on(
    'auth:submit',
    ({ signup, data }) => {
      authSeenAt = Date.now();
      if (signup && readGuest()) data[META] = new Date().toISOString();
    },
    order
  );
  gimmiCore.hooks.on(
    'auth:done',
    async ({ email, waitingMail, notes }) => {
      authSeenAt = Date.now();
      const draft = readGuest();
      if (!waitingMail || !draft || accountId()) return;
      writeGuest({ ...draft, wait: await emailMark(email), updated: Date.now() });
      /* Новый аудит, п. 557: пояснение о черновике — абзацем в общем окне «Проверь почту», а не отдельным окном. */
      notes.push(`<p>Черновик желания ${safe(named(draft))}${storageFailed ? ' сохранить на устройстве не получилось: после подтверждения почты желание нужно будет ввести заново.' : (draft.photos && !photosFailed ? ' и фото сохранены' : ' сохранён') + ' на этом устройстве. Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — форма откроется заполненной, а публиковать её будешь ты.'}</p>
<p class="small muted">Если открыть письмо на другом устройстве или в другом браузере, черновика там не будет: он останется здесь и будет ждать 3 дня. Войди здесь — и он откроется.</p>`);
    },
    order
  );
  const authShown = () => !!document.querySelector('#modal :is(.auth-lead-v65, .auth-form-v65)');
  gimmiCore.hooks.on(
    'modal:closed',
    () => {
      if (!accountId() && authShown()) authSeenAt = Date.now();
      paintBar();
    },
    order
  );
  function onAccount() {
    const id = accountId();
    clearTimeout(watch);
    mark = '';
    if (overlayOpen() && authShown()) authSeenAt = Date.now();
    actedHere = !!id && (hashLogin || Date.now() - authSeenAt < 8000);
    if (id) hashLogin = false;
    returning = actedHere && !!readGuest();
    paintBar();
    if (id) void afterLogin(id);
  }
  document.addEventListener('gimmi:account', () => setTimeout(onAccount, 0));

  async function afterLogin(expected, tries = 0) {
    clearTimeout(watch);
    const here = () => accountId() === expected;
    const again = () => {
      if (tries < 1200) watch = setTimeout(() => void afterLogin(expected, tries + 1), 500);
      else returning = false;
    };
    if (!here()) return;
    mark ||= await emailMark(user.email);
    if (!here()) return;
    paintBar();
    const draft = readGuest(),
      ready = profile?.id === expected,
      hidden = document.visibilityState === 'hidden';
    if (!draft || (draft.wait && draft.wait !== mark)) {
      /* Своего черновика здесь нет (или он ждёт другой аккаунт и этому не показывается). */
      returning = false;
      if (draft || !user.user_metadata?.[META]) return;
      return overlayOpen() || !ready || hidden ? again() : elsewhere(expected);
    }
    const stamp = user.user_metadata?.[META];
    if (stamp) store.write(NOTE + expected, stamp); // черновик здесь: про другое устройство не рассказываем
    if (!actedHere) return; // вошли не в этой вкладке или черновик давний: предложим кнопкой, сами не открываем
    if (hidden || overlayOpen() || (!ready && tries < 12) || requestEditorState?.busy) return again();
    const done = await adopt(draft, expected);
    if (done === false && here() && readGuest()) return again();
    returning = false;
  }
  /* Черновик переходит в аккаунт: дальше он сохраняется как обычный черновик аккаунта. Прежний остаётся в списке. */
  async function adopt(draft, actor, b = null) {
    if (adopting || accountId() !== actor) return false;
    adopting = true;
    try {
      let other;
      try {
        other = await makeRoom('wish', actor, draft.id);
      } catch (error) {
        toast(error.message + ' Оба черновика на месте.');
        return null;
      }
      if (accountId() !== actor) return false;
      const opened = b ? await restore(b, draft, GUEST) : await openWith('wish', draft, GUEST);
      if (!opened) return false;
      note(b || opened.b, restoredText(opened, 'Черновик, начатый до входа, восстановлен'), true);
      dropGuest();
      toast(
        'Черновик восстановлен. Проверь его и опубликуй, когда будешь готов' +
          (other ? '. Прежний черновик — в «Моих делах»' : '')
      );
      return true;
    } finally {
      adopting = false;
      paintBar();
    }
  }
  /* Письмо открыли на другом устройстве: объясняем один раз, где остался черновик. */
  function elsewhere(actor) {
    const stamp = user.user_metadata[META],
      age = Date.now() - Date.parse(stamp),
      seen = store.read(NOTE + actor);
    if (!(age >= 0 && age < GUEST_TTL) || seen === stamp) return;
    if (requests.some(r => r.buyer_id === actor) || readOwn('wish', actor)) return; // желание опубликовано или черновик уже здесь
    store.write(NOTE + actor, stamp);
    modal({
      title: 'Черновик остался на другом устройстве',
      body: `<p>Перед регистрацией ты начал заполнять желание. Его черновик сохранён только на том устройстве и в том браузере, где ты его заполнял, — сюда он не передаётся.</p>
<p>Открой сайт там и войди в этот аккаунт: форма откроется заполненной. Черновик ждёт 3 дня.</p>
<p class="small muted">Здесь желание можно создать заново.</p>
<button class="btn block" type="button" data-action="draft-new">Создать желание здесь</button>
<button class="btn ghost block" type="button" data-action="draft-close">Понятно</button>`
    });
  }

  /* ---------- Главная: напоминание о черновике, начатом до входа ---------- */
  function paintBar() {
    const draft = readGuest(),
      actor = accountId(),
      b = bindings.get('wish'),
      editing = adopting || (!!b && !b.actor && b.form.isConnected && overlayOpen()),
      anchor = document.getElementById('wishBarV64');
    let bar = document.getElementById('guestDraftBarV121');
    if (!anchor || !draft || editing || (actor && draft.wait && draft.wait !== mark)) return bar?.remove();
    if (!bar) {
      bar = document.createElement('section');
      bar.id = 'guestDraftBarV121';
      bar.className = 'guest-bar-v121';
      bar.setAttribute('aria-label', 'Черновик желания');
      bar.innerHTML =
        '<p></p><div><button type="button" class="btn ghost" data-action="guest-draft" data-guest-bar-v121="resume">Продолжить</button><button type="button" class="mini-link" data-action="guest-draft" data-guest-bar-v121="discard">Удалить черновик</button></div>';
      anchor.after(bar); // сразу под строкой желания — на первом экране
    }
    bar.firstChild.textContent =
      `Черновик желания ${named(draft)}${draft.photos ? ' с фото' : ''} сохранён на этом устройстве` +
      (actor ? ' — он начат до входа.' : '.');
  }
  gimmiCore.actions.on('guest-draft', button => {
    const draft = readGuest();
    if (!draft) return paintBar();
    if (button.dataset.guestBarV121 === 'discard') {
      dropGuest();
      return toast('Черновик удалён');
    }
    if (accountId()) return void adopt(draft, accountId());
    live = draft.id;
    openRequest();
  });
  window.addEventListener('storage', event => {
    if (event.key === GUEST) paintBar(); // черновик изменили в другой вкладке
  });

  /* ---------- «Мои дела» → «Черновики» ---------- */
  const view = {
    open: false,
    reset() {
      view.open = false;
      serial++;
      remote.clear();
    },
    set(value) {
      view.open = !!value;
      renderActivity();
    },
    render: renderDrafts,
    toggle
  };
  const remote = new Map(); // черновики, сохранённые в аккаунте
  let serial = 0;
  function card(d) {
    const inAccount = !d.fields,
      label = inAccount ? 'Покупка · в аккаунте' : { crowd: 'Совместная покупка', meet: 'Встреча' }[d.kind] || 'Покупка',
      data = `data-kind="${safe(d.kind || '')}" data-id="${safe(d.id || '')}"`,
      stamp = gimmiCore.ago(d.updated_at || d.updated, { clock: true });
    return `<article class="card draft-card-v59"><span class="chip">Черновик · ${label}</span><h3>${safe((d.fields || d.data)?.title || 'Без названия')}</h3><p class="small muted">${safe(stamp)}</p><div class="row"><button type="button" class="btn" data-main-action-v51 data-action="draft-continue" ${data}>Продолжить</button><button type="button" class="btn ghost" data-action="draft-delete" ${data}>${inAccount ? 'Удалить из аккаунта' : 'Удалить с устройства'}</button></div></article>`;
  }
  function renderDrafts() {
    const seq = ++serial,
      stamp = accountStampV29(),
      rows = list(user.id);
    $('activityContent').innerHTML =
      '<h3>На этом устройстве</h3><p class="small muted">Черновики не расходуют лимит и не публикуются автоматически.</p>' +
      (rows.map(card).join('') ||
        '<div class="empty">На устройстве пока нет черновиков.<p class="small muted">Начни новое желание — незавершённую запись можно будет продолжить здесь.</p><button class="btn ghost" type="button" data-action="draft-new">Создать желание</button></div>') +
      '<section id="accountDraftListV59"><p class="loader">Загружаем черновики аккаунта…</p></section>';
    const host = $('accountDraftListV59'),
      current = () => accountCurrentV29(stamp) && seq === serial && host.isConnected && view.open;
    socialRpc('drafts').then(
      found => {
        if (!current()) return;
        const others = (Array.isArray(found) ? found : []).filter(
          d => !rows.some(row => row.kind === 'wish' && row.id === d.id) && !requests.some(r => r.id === d.id)
        );
        for (const d of others) remote.set(d.id, d);
        host.innerHTML = others.length
          ? '<h3>В аккаунте</h3><p class="small muted">Фото восстанавливаются на устройстве, где они были добавлены.</p>' +
            others.map(card).join('')
          : '<p class="small muted">Других черновиков в аккаунте нет.</p>';
      },
      () => {
        if (current())
          host.innerHTML =
            '<p class="small muted">Не удалось загрузить черновики аккаунта.</p><button class="mini-link" type="button" data-action="draft-view" data-on="1">Повторить</button>';
      }
    );
  }
  /* CL2-UX-08: черновики — фильтр внутри вкладки «Желания», под вкладками, а не второй ряд вкладок над ними. */
  function toggle() {
    let bar = $('draftViewToggleV59');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'draftViewToggleV59';
      bar.className = 'activity-view-v59';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Опубликованное и черновики');
      bar.innerHTML =
        '<button type="button" data-action="draft-view" data-on="">Опубликованные</button><button type="button" data-action="draft-view" data-on="1">Черновики</button>';
    }
    const tabs = $('activity').querySelector('.activity-tabs-v34');
    const at = $('activityShowV164') || tabs; // кнопка «Показать: …» (п. 629) стоит сразу под вкладками
    if (bar.previousElementSibling !== at) at.after(bar);
    bar.hidden = !user || (!view.open && activityMode !== 'requests');
    for (const button of bar.children) button.setAttribute('aria-pressed', String(view.open === !!button.dataset.on));
  }
  const busy = (button, work) =>
    workspaceBusy(button, async actor => {
      const stamp = accountStampV29();
      if (actor) await work(actor, () => accountCurrentV29(stamp));
    });
  async function continueOwn(kind, id, actor, current) {
    const draft = list(actor).find(d => d.kind === kind && d.id === id);
    if (!draft) return toast('Черновик уже удалён');
    const key = draft.archived ? archiveKey(kind, id, actor) : ownKey(kind, actor);
    await makeRoom(kind, actor, id);
    if (!current()) return;
    const opened = await openWith(kind, draft, key);
    if (opened) note(opened.b, restoredText(opened), true);
  }
  async function continueRemote(id, actor, current) {
    const draft = remote.get(id);
    if (!draft) return;
    const { data, error } = await db.from('requests').select('id').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!current()) return;
    if (data) {
      toast('Желание уже опубликовано');
      return growthOpenRequest(id);
    }
    await makeRoom('wish', actor, id);
    if (!current()) return;
    const opened = await openWith('wish', { id, fields: draft.data || {} }, null);
    if (opened) note(opened.b, restoredText(opened), true);
  }
  gimmiCore.actions.on('draft-view', button => view.set(button.dataset.on));
  gimmiCore.actions.on('draft-close', () => closeModal());
  gimmiCore.actions.on('draft-new', () => {
    if (overlayOpen()) closeModal();
    openRequest();
  });
  gimmiCore.actions.on('draft-continue', button => {
    const { kind, id } = button.dataset;
    void busy(button, (actor, current) => (kind ? continueOwn(kind, id, actor, current) : continueRemote(id, actor, current)));
  });
  gimmiCore.actions.on('draft-delete', button => {
    const { kind, id } = button.dataset;
    void busy(button, async (actor, current) => {
      if (kind) remove(kind, actor, id);
      else {
        await socialRpc('draft_delete', { id });
        remote.delete(id);
      }
      if (current()) renderActivity();
    });
  });

  /* ---------- Черновики сообщений и предложений ----------
     Шифруются ключом, который хранится только на этом устройстве и не извлекается. Файлы не запоминаются, ничего не отправляется само. */
  const composers = new WeakMap(),
    pending = new Set(),
    errors = new Set();
  const COMPOSER_TTL = 30 * 86400000,
    GUEST_OFFER_TTL = 86400000;
  const cell = (method, ...args) =>
    use('gimmi-composers', 'drafts', undefined, method.startsWith('get') ? 'readonly' : 'readwrite', area =>
      area[method](...args)
    );
  async function deviceKey(actor) {
    const id = 'key/' + actor,
      existing = await cell('get', id);
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    try {
      await cell('add', key, id);
      return key;
    } catch {
      return cell('get', id); // ключ только что создала другая вкладка
    }
  }
  const OFFER_FIELDS =
    /^(price|description|min|details|delivery|condition|warranty|model|brand|alt_diff_v117|alternative_note|(detail|offer)_\w+)$/;
  const coder = new TextEncoder();
  async function seal(id, key, values) {
    const iv = crypto.getRandomValues(new Uint8Array(12)),
      cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: coder.encode(id) }, await key, coder.encode(JSON.stringify(values)));
    return { iv, cipher, at: Date.now() };
  }
  const unseal = async (id, key, row) =>
    JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv, additionalData: coder.encode(id) }, await key, row.cipher)
      )
    );
  /* п. 776: сообщение, которое пишут не в форме чата (лист предложения), лежит в том же черновике, что и сама переписка. */
  const noteId = name => accountId() + '/' + name;
  let noteLine = Promise.resolve();
  function writeNote(name, body) {
    if (!accountId()) return;
    const id = noteId(name),
      actor = accountId();
    const job = (noteLine = noteLine
      .then(async () => (body.trim() ? cell('put', await seal(id, deviceKey(actor), { body }), id) : cell('delete', id)))
      .catch(e => failed('note_write', e)));
    pending.add(job);
    void job.finally(() => pending.delete(job));
  }
  async function readNote(name) {
    if (!accountId()) return '';
    const id = noteId(name),
      actor = accountId();
    try {
      await noteLine;
      const row = await cell('get', id);
      if (!row || Date.now() - row.at > COMPOSER_TTL) return '';
      const text = (await unseal(id, deviceKey(actor), row)).body || '';
      return accountId() === actor ? text : '';
    } catch (e) {
      failed('note_read', e);
      return '';
    }
  }
  function bind(root) {
    const form = root.querySelector('form[data-recover]');
    if (!form || composers.has(form)) return;
    const actor = user?.id || 'guest', // предложение можно заполнить и до входа
      id = actor + '/' + form.dataset.recover,
      early = 'guest/' + form.dataset.recover,
      chat = form.dataset.recover.startsWith('chat');
    if (chat && !user) return;
    const current = () => (user?.id || 'guest') === actor && form.isConnected;
    const fields = () =>
      Array.from(form.elements).filter(
        e =>
          e.name &&
          (chat ? e.name === 'body' : OFFER_FIELDS.test(e.name)) &&
          /^(textarea|text|number|select-one|date)$/.test(e.type)
      );
    const status = document.createElement('small');
    status.className = 'recovery154';
    status.setAttribute('role', 'status');
    form.append(status);
    const key = deviceKey(actor);
    let rev = 0,
      line = Promise.resolve();
    const persist = (clear = false) => {
      const n = ++rev,
        values = clear ? {} : Object.fromEntries(fields().map(e => [e.name, e.value])),
        empty = !Object.values(values).some(Boolean);
      if (!clear) status.textContent = 'Сохраняется…';
      const job = (line = line
        .then(async () => {
          if (n !== rev) return;
          if (!chat && !empty) values.__alternative = !!form.elements.alt_offer_v117?.checked;
          if (empty) await cell('delete', id);
          else {
            const row = await seal(id, key, values);
            if (n === rev) await cell('put', row, id);
          }
          if (n !== rev) return;
          errors.delete(status);
          delete status.dataset.bad;
          if (current()) status.textContent = empty ? '' : 'Сохранено на устройстве';
        })
        .catch(() => {
          if (!current()) return;
          status.textContent = 'Не удалось сохранить черновик';
          status.dataset.bad = '1';
          errors.add(status);
        }));
      pending.add(job);
      void job.finally(() => pending.delete(job));
    };
    composers.set(form, persist);
    form.addEventListener('input', e => {
      if (e.isTrusted) form.querySelector(':scope > [data-offer-draft]')?.remove(); // начал заново — прежний черновик уже заменён
      if (current() && fields().includes(e.target)) persist();
    });
    /* Заполнено до входа на этом устройстве и только что — возвращаем сразу; такой черновик нужен один раз. */
    const before = user && !chat ? cell('get', early).then(row => (row && Date.now() - row.at < GUEST_OFFER_TTL ? row : null)) : null;
    Promise.all([key, cell('get', id), before])
      .then(async ([secret, own, guest]) => {
        const row = guest || own,
          from = guest ? early : id;
        if (!row || rev || !current()) return;
        if (Date.now() - row.at > COMPOSER_TTL) return cell('delete', id);
        const values = await unseal(from, guest ? deviceKey('guest') : secret, row);
        if (!current() || rev) return;
        const bar = document.createElement('p'); // у предложения — сверху, как в форме желания
        const resume = document.createElement('button');
        resume.type = 'button';
        resume.className = 'mini-link';
        resume.textContent = chat ? 'Вернуть черновик' : 'Вернуть';
        resume.addEventListener('click', () => {
          if (!current() || rev) return;
          for (const e of fields())
            if (typeof values[e.name] === 'string' && e.value !== values[e.name]) {
              e.value = values[e.name];
              if (!chat) e.dispatchEvent(new Event(e.type === 'select-one' ? 'change' : 'input', { bubbles: true }));
            }
          const alternative = form.elements.alt_offer_v117;
          if (chat) growChatTextV54(form.elements.body);
          else if (alternative) {
            alternative.checked = !!values.__alternative;
            alternative.dispatchEvent(new Event('change', { bubbles: true }));
          }
          bar.remove();
          status.textContent = guest ? 'Вернули то, что было заполнено до входа' : 'Черновик восстановлен';
        });
        if (chat) return status.replaceChildren(resume);
        if (guest) {
          resume.click();
          persist();
          return cell('delete', early);
        }
        bar.className = 'notice small';
        bar.dataset.offerDraft = '';
        bar.setAttribute('role', 'status');
        bar.append('Есть черновик от ', when(row.at), '. ', resume);
        form.prepend(bar);
      })
      .catch(() => {
        if (current() && !rev) status.textContent = 'Черновики недоступны';
      });
  }

  /* ---------- Наружу ---------- */
  const saveForms = () => KINDS.forEach(save);
  window.addEventListener('pagehide', saveForms);
  /* Сохранить всё перед обновлением страницы. false — что-то сохранить не удалось. */
  async function flush() {
    saveForms();
    while (pending.size) await Promise.all([...pending]);
    for (const el of errors) if (!el.isConnected) errors.delete(el);
    if (errors.size) toast('Черновик не сохранён. Проверь данные перед обновлением.');
    return !errors.size;
  }
  /* Удаление аккаунта: фото и файлы черновиков, зашифрованные черновики сообщений и их ключ. Возвращает число стёртых записей. */
  async function forgetAccount(actor) {
    let count = 0;
    const own = key => String(key).includes(actor);
    for (const key of [...kept.keys()].filter(own)) kept.delete(key);
    for (const key of (await media('readonly', area => area.getAllKeys())).filter(own)) {
      await forget(key);
      count++;
    }
    for (const key of (await cell('getAllKeys')).filter(own)) {
      await cell('delete', key);
      count++;
    }
    return count;
  }
  /* Прежние короткие заметки о тексте желания (до 164.3.73) заменены черновиком до входа. */
  for (const key of ['gimi_first_wish_v113', 'gimi-pending-wish-v66']) store.remove(key);

  window.gimmiDrafts = Object.freeze({
    attach,
    save,
    remove,
    list,
    fields: fieldsOf,
    guest: Object.freeze({ read: readGuest, drop: dropGuest }),
    get returning() {
      return returning;
    },
    settled: () => Promise.allSettled([...queues.values()]),
    view,
    bind,
    clear: form => composers.get(form)?.(true),
    note: Object.freeze({ read: readNote, write: writeNote }),
    flush,
    forgetAccount
  });
  paintBar();
  if (accountId()) onAccount();
})();
