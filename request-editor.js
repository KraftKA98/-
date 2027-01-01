let requestEditorState = null;
const requestPhotoCache = new Map();
let requestPhotoRefreshQueued = false;
function clearRequestEditor() {
  if (requestEditorState?.busy) return false;
  gimmiDrafts.save('wish');
  if (typeof cleanRequestUploadsV54 === 'function' && requestEditorState)
    void cleanRequestUploadsV54(requestEditorState);
  for (const item of requestEditorState?.files || []) URL.revokeObjectURL(item.url);
  requestEditorState = null;
  return true;
}
function editableWish(request, hidden = false) {
  return (
    !!request &&
    request.buyer_id === user?.id &&
    request.status === 'open' &&
    !!request.is_hidden === hidden &&
    (typeof requestIsCurrent !== 'function' || requestIsCurrent(request)) &&
    !gimmiCore.dealOf(request.id)
  );
}
function requestPhotoPaths(request) {
  return Array.isArray(request?.image_paths)
    ? request.image_paths.filter(path => typeof path === 'string').slice(0, 5)
    : [];
}
/* Фото в окне желания; обложка карточки — в модуле карточки (wish-card-v164.js). */
function requestPhotosMarkup(request) {
  const paths = requestPhotoPaths(request);
  if (!paths.length) return '';
  return `<div class="request-photo-gallery">${paths.map(path => `<a data-request-photo-link="${esc(path)}" target="_blank" rel="noopener" hidden><img data-request-photo="${esc(path)}" loading="lazy" alt="Фото к желанию" hidden></a>`).join('')}</div>`;
}
function queueRequestPhotos() {
  if (requestPhotoRefreshQueued) return;
  requestPhotoRefreshQueued = true;
  Promise.resolve()
    .then(async () => {
      requestPhotoRefreshQueued = false;
      if (!db) return;
      const viewer = user?.id || 'guest';
      if (queueRequestPhotos.viewer !== viewer) {
        requestPhotoCache.clear();
        queueRequestPhotos.viewer = viewer;
      }
      const images = [...document.querySelectorAll('img[data-request-photo]')];
      const paths = [...new Set(images.map(image => image.dataset.requestPhoto))];
      const missing = paths.filter(path => (requestPhotoCache.get(path)?.expires || 0) < Date.now());
      if (missing.length) {
        try {
          const { data, error } = await Promise.race([
            db.storage.from('hochu-request-images').createSignedUrls(missing, 3600),
            new Promise((_, reject) => setTimeout(() => reject(Error('timeout')), 12000))
          ]);
          if (viewer !== (user?.id || 'guest')) return;
          if (!error)
            for (const item of data || [])
              if (item.signedUrl && !item.error)
                requestPhotoCache.set(item.path, { url: item.signedUrl, expires: Date.now() + 3000000 });
        } catch (error) {
          console.warn('Фото желания временно недоступны');
        }
      }
      if (viewer !== (user?.id || 'guest')) return;
      for (const image of document.querySelectorAll('img[data-request-photo]')) {
        const record = requestPhotoCache.get(image.dataset.requestPhoto);
        if (!record || record.expires < Date.now()) {
          if (typeof markRequestPhotoV51 === 'function') markRequestPhotoV51(image, false);
          continue;
        }
        if (typeof prepareRequestPhotoV51 === 'function') prepareRequestPhotoV51(image);
        if (typeof setRequestPhotoSourceV58 === 'function') setRequestPhotoSourceV58(image, record);
        else image.src = record.url;
        if (!image.closest('.request-cover')) image.hidden = false;
        const link = image.closest('a[data-request-photo-link]');
        if (link) {
          link.href = record.url;
          link.hidden = false;
        }
      }
    })
    .catch(() => {});
}
function requestPhotoEditorMarkup() {
  return `<section class="fieldset photo-ask-v81"><span class="fieldlabel">Фото-пример желания</span><p class="photo-ask-lead-v81">Добавь фото или скриншот похожей вещи — продавцу проще понять, что ты ищешь. Без фото на карточке будет рисунок по смыслу.</p><p class="small muted">До 5 фотографий. JPEG, PNG или WebP; большие снимки сожмём сами.</p><label class="btn ghost request-photo-add">＋ Добавить фото или скриншот<input type="file" accept="image/jpeg,image/png,image/webp" multiple data-request-photos data-on-change="addRequestPhotos(this)"></label><div id="requestPhotoDraft" class="request-photo-draft"></div><label class="fieldset is-block" data-photo-why hidden><span class="fieldlabel">Что важно на этом фото?</span><input class="field" name="detail_photo" maxlength="120" disabled placeholder="Например: форма ножек, цвет можно другой"><span class="small muted">Необязательно. Продавцы увидят это в желании.</span></label><div id="requestPhotoNote" class="notice" role="status" hidden></div></section>`;
}
function renderRequestPhotoDraft() {
  const host = $('requestPhotoDraft'),
    state = requestEditorState;
  if (!host || !state) return;
  host.innerHTML = requestPhotoDraftMarkupV54(state);
  /* Новый аудит, п. 465: у названия раздела счётчик «3 из 5»; длинные подсказки — только до первого снимка;
     когда все пять мест заняты, кнопки «Добавить» нет. */
  const count = state.keep.length + state.files.length,
    box = host.parentElement;
  box.firstChild.textContent = 'Фото-пример желания' + (count ? ` · ${count} из 5` : '');
  for (const hint of box.querySelectorAll(':scope > p')) hint.hidden = count > 0;
  box.querySelector('label').style.display = count > 4 ? 'none' : '';
  const why = box.querySelector('[data-photo-why]');
  why.hidden = why.querySelector('input').disabled = !count;
  gimmiDrafts.save('wish');
  gimmiCore.hooks.run('wish:photos', { host, state });
  queueRequestPhotos();
  if (typeof updateWishGuidanceV32 === 'function') updateWishGuidanceV32();
}
/* Новый аудит, п. 465: берём столько снимков, сколько помещается; каждый непринятый файл называем с причиной.
   Раньше лишний или неподходящий файл отменял весь выбор. */
function addRequestPhotos(input) {
  const state = requestEditorState;
  if (!state || state.busy) return;
  const out = [];
  let added = 0;
  for (const file of Array.from(input.files || [])) {
    try {
      validateImage(file, 5);
      if (!file.size) throw Error('пустой файл');
      if (state.keep.length + state.files.length > 4) throw Error('не вошло: больше 5 фото нельзя');
      state.files.push({ file, url: URL.createObjectURL(file) });
      added++;
    } catch (error) {
      out.push(`«${file.name}» — ${error.message.replace('Файл ' + file.name + ' ', '')}`);
    }
  }
  input.value = '';
  renderRequestPhotoDraft();
  const note = $('requestPhotoNote');
  note.hidden = !out.length;
  note.textContent = `Добавили ${added}. Не добавлены: ${out.join('; ')}`;
  if (out.length) toast(`Добавили ${added} из ${added + out.length} — причины под снимками`);
}
function removeRequestPhoto(kind, index) {
  const state = requestEditorState;
  if (!state || state.busy) return;
  if (kind === 'keep') state.keep.splice(index, 1);
  else {
    const [item] = state.files.splice(index, 1);
    if (item) URL.revokeObjectURL(item.url);
  }
  renderRequestPhotoDraft();
}
function requestEditPrefill(request) {
  const result = { ...request, details: {} };
  if (!isKnownCategory(request.category)) return result;
  const blocks = String(request.description || '').split('\n\n'),
    lines = blocks[0].split('\n');
  const definitions = [...requestFieldDefinitions(request.category), wishPhotoField],
    notes = ['Зарплата указана за месяц', 'Бюджет указан за месяц', 'Бюджет указан за сутки'];
  const details = {},
    known = gimmiCore.wishAttrs(request).brand;
  let brand = '';
  for (const line of lines) {
    if (notes.includes(line)) continue;
    if (known && line.trim() === 'Бренд / марка: ' + known) {
      if (!categoryHasBrand(request.category)) return result;
      brand = known;
      continue;
    }
    let definition = definitions.find(([, label]) => line.startsWith(label + ': '));
    if (!definition && line.startsWith('Память и важные характеристики: ') && isPhoneModelCategory(request.category))
      definition = ['specs', 'Память и важные характеристики', 'text'];
    if (!definition) return result;
    const [key, label, type, options] = definition,
      value = line.slice(label.length + 2);
    if (type === 'select' && !options.includes(value)) return result;
    const size = type === 'cm' && value.match(/^(не больше|ровно) (\d{1,4}) см$/);
    if (type === 'cm' && !size) return result;
    if (size) details[key + '_as'] = size[1];
    details[key] = size ? size[2] : value;
  }
  if (!lines[0]) return result;
  if (lines.includes('Бюджет указан за месяц') && details.intent !== 'Снять на длительный срок') return result;
  if (lines.includes('Бюджет указан за сутки') && details.intent !== 'Снять посуточно') return result;
  if (lines.includes('Зарплата указана за месяц') && categoryGroup(request.category)?.[1] !== 'Работа') return result;
  return { ...result, brand, details, description: blocks.slice(1).join('\n\n') };
}
function openRequestEditor(id = null, prefill = {}) {
  // Гимми 121: новое желание можно заполнить без входа — вход понадобится перед публикацией (drafts-v164.js).
  if ((!configured || id) && !requireAuth()) return;
  if (requestEditorState?.busy) return toast('Дождись сохранения');
  const original = id ? requests.find(request => request.id === id) : null;
  // Пп. 673 и 812: скрытое желание — отклонённое или ждущее проверки — автор исправляет сам; оно остаётся скрытым и ждёт модератора.
  const fix = editableWish(original, true);
  if (id && !fix && !editableWish(original)) return toast('Редактировать можно своё активное желание до выбора продавца');
  const values = original ? requestEditPrefill(original) : prefill;
  let body = requestFormMarkup(values);
  if (original)
    body =
      `<p class="small muted">${fix ? 'После исправления желание проверит модератор. До его решения желание видишь только ты.' : 'Изменения увидят продавцы. Полученные предложения сохранятся со своими прежними условиями.'}</p>` +
      body.replace('Опубликовать желание', fix ? 'Отправить на проверку' : 'Сохранить изменения');
  enterViewV50('editor:' + (id || 'new'), () => openRequestEditor(id, prefill));
  modal({ title: fix ? 'Исправить желание' : original ? 'Редактировать желание' : 'Новое желание', body });
  requestEditorState = {
    id: original?.id || crypto.randomUUID(),
    original,
    revision: original?.revision || 0,
    editing: !!original,
    fix,
    keep: requestPhotoPaths(original),
    files: [],
    busy: false,
    actorV54: user?.id || null,
    purchasePlan: !original && user ? prefill.purchasePlan || null : null
  };
  const form = $('modal').querySelector('form');
  if (!original) window.suggestWishCategory?.(form, prefill);
  if (original && !isKnownCategory(original.category)) {
    const option = new Option(original.category, original.category, true, true);
    form.elements.categoryParent.add(option);
    form.elements.category.value = original.category;
  }
  for (const [key, value] of Object.entries(values.details || {})) {
    const field = form.elements['detail_' + key];
    if (field) field.value = value;
  }
  refreshRequestBudget(form);
  renderRequestPhotoDraft();
  if (user && typeof socialBindDraft === 'function') socialBindDraft(form);
  if (typeof bindWishGuidanceV32 === 'function') bindWishGuidanceV32(form);
  if (typeof simplifyWishFormV36 === 'function') simplifyWishFormV36(form);
  addSharingFieldsV49(form, original?.id || null);
  if (!original) gimmiDrafts.attach(form, 'wish', prefill);
  if (user && window.gimmiV156?.flags?.has('other_recipient'))
    gimmiCore.lazy('other-recipient-v164.js', () => window.gimmiRecipient).then(m => m.attach(form, original?.id),
      e => gimmiCore.report('recipient_load', 'request-editor', e));
}
function validateRequestRecord(record, original) {
  if (!isKnownCategory(record.category) && record.category !== original?.category) throw Error('Выбери категорию');
  if (
    record.title.length < 4 ||
    record.title.length > 120 ||
    record.city.length < 2 ||
    record.city.length > 100 ||
    !Number.isFinite(record.budget) ||
    record.budget < 1 ||
    record.budget > 1000000000
  )
    throw Error('Проверь название, город и бюджет');
}
async function removeUnreferencedRequestPhotos(paths) {
  if (!paths.length) return;
  try {
    const { error } = await db.storage.from('hochu-request-images').remove(paths);
    if (error) console.warn('Некоторые удалённые фото ещё находятся в хранилище');
  } catch (error) {
    console.warn('Удаление файлов временно недоступно');
  }
}
async function requestCreatedBeforeV121(id, actor) {
  try {
    const { data, error } = await db.from('requests').select('id').eq('id', id).eq('buyer_id', actor).maybeSingle();
    return !error && data?.id === id && user?.id === actor;
  } catch {
    return false;
  }
}
async function submitRequestEditor(event) {
  event.preventDefault();
  if (!requireAuth()) return;
  const state = requestEditorState;
  if (!state || state.busy) return;
  const form = event.target,
    values = new FormData(form),
    actor = user.id;
  const record = {
    id: state.id,
    buyer_id: actor,
    title: String(values.get('title') || '').trim(),
    category: String(values.get('category') || ''),
    city: String(values.get('city') || '').trim(),
    budget: gimiPriceUnitV122.wishBudget(values),
    description: ''
  };
  const controlStates = [...form.elements].map(control => [control, control.disabled]);
  let uploaded = [],
    late = [],
    createdNow = false,
    known = false,
    feedback = null;
  try {
    record.description = requestDescription(values, record.category);
    validateRequestRecord(record, state.original);
    if (!state.editing) {
      record.quantity = Number(values.get('quantity') || 1);
      if (!Number.isInteger(record.quantity) || record.quantity < 1 || record.quantity > 10000)
        throw Error('Количество — от 1 до 10 000 целых единиц');
      record.valid_for_days = Number(values.get('valid_for_days') || 30);
      if (![7, 14, 30, 90].includes(record.valid_for_days)) throw Error('Проверь срок актуальности');
    }
    state.busy = true;
    if (typeof beginSubmitV52 === 'function') feedback = beginSubmitV52(form, 'Сохраняем…');
    for (const [control] of controlStates) control.disabled = true;
    if (!state.editing) {
      const { data: born, error } = await db
        .from('requests')
        .insert({
          ...record,
          image_paths: [],
          ...(typeof wishAltInsertV117 === 'function' ? wishAltInsertV117(form) : {})
        })
        .select('is_hidden') // ушло ли желание на проверку — тем же ответом, без отдельного чтения
        .maybeSingle();
      // Гимми 121: повтор после потери ответа — желание с этим номером уже создано этим же аккаунтом, второго не будет.
      if (error && !(error.code === '23505' && (await requestCreatedBeforeV121(record.id, actor)))) throw error;
      createdNow = true;
      known = !!born;
      gimmiDrafts.remove('wish', actor, record.id);
      state.editing = true;
      state.original = {
        ...record,
        ...(typeof requestLifetimeCreatedFields === 'function'
          ? requestLifetimeCreatedFields(record.valid_for_days)
          : {}),
        image_paths: [],
        revision: 0,
        status: 'open',
        is_hidden: born?.is_hidden === true,
        created_at: new Date().toISOString()
      };
    }
    let failed = 0;
    const uploadedByV54 = state.uploadedV54 || (state.uploadedV54 = new Map());
    for (const item of state.files) {
      const path =
        item.uploadPathV54 ||
        (item.uploadPathV54 = `${actor}/${record.id}/${window.gimmiSmall?.id() || crypto.randomUUID()}.${imageExt(item.file)}`);
      try {
        if (!uploadedByV54.has(item)) {
          const result =
            typeof uploadFileV54 === 'function'
              ? await uploadFileV54('hochu-request-images', path, item.file, form)
              : await db.storage
                  .from('hochu-request-images')
                  .upload(path, item.file, { contentType: item.file.type, upsert: false });
          if (result.error) {
            /* Новый аудит, п. 538: проверка не ответила за 20 секунд — сохраняем без этого фото, его добавит photo-late-v164.js */
            if (result.late) {
              late.push(path);
              continue;
            }
            const probe = await db.storage.from('hochu-request-images').createSignedUrl(path, 30);
            if (probe.error) throw result.error;
            if (typeof showUploadProgressV54 === 'function')
              showUploadProgressV54(form, item.file.name, item.file.size, item.file.size, 'done');
          }
          uploadedByV54.set(item, path);
        }
        uploaded.push(uploadedByV54.get(item));
      } catch (error) {
        failed++;
      }
    }
    if (failed) throw Error(`Не загрузилось фото: ${failed}. Повторная отправка загрузит только оставшиеся файлы.`);
    let saved = createdNow ? state.original : null;
    if (!createdNow || uploaded.length) {
      const { data, error } = await db.rpc('hochu_request_edit_v240', {
        p_request_id: record.id,
        p_expected_revision: state.revision,
        p_title: record.title,
        p_description: record.description,
        p_category: record.category,
        p_city: record.city,
        p_budget: record.budget,
        p_image_paths:
          typeof orderedRequestPathsV54 === 'function'
            ? orderedRequestPathsV54(state, uploadedByV54)
            : [...state.keep, ...uploaded]
      });
      if (error) throw error;
      saved = data;
      if (!saved?.id) throw Error('Сервер не подтвердил сохранение');
    }
    const removed = requestPhotoPaths(state.original).filter(path => !state.keep.includes(path));
    await removeUnreferencedRequestPhotos(removed);
    const recipientWarning = await window.gimmiRecipient?.save(form, { ...saved, city: record.city }, actor);
    const sharingWarning = [await saveCreationSharingV49(saved.id, values, actor), recipientWarning].filter(Boolean).join(' ');
    if (user?.id !== actor) return;
    state.busy = false;
    gimmiDrafts.remove('wish', actor, record.id);
    if (typeof socialDraftPublished === 'function') socialDraftPublished(state.id);
    if (late.length) {
      /* закрытие формы стирает незакреплённые загрузки — фото, которое ещё проверяется, из списка убираем и запоминаем */
      state.files = state.files.filter(item => !late.includes(item.uploadPathV54) || void URL.revokeObjectURL(item.url));
      void gimmiCore.lazy('photo-late-v164.js', () => window.gimmiPhotoLate).then(m => m.keep('wish', saved.id, late));
    }
    closeModal();
    requests = requests.filter(request => request.id !== saved.id);
    requests.unshift(saved);
    renderAll();
    /* п. 715: карточка и сообщение — сразу, данные о желании уже есть; всё остальное обновится в фоне и окон не тронет */
    void refreshAll();
    showRequest(saved.id);
    if (createdNow) {
      published153(saved);
      gimmiCore.hooks.run('request:published', { id: saved.id, request: saved, held: known ? saved.is_hidden === true : null, purchasePlan: state.purchasePlan });
    }
    const message =
      (createdNow ? 'Желание опубликовано' : 'Изменения сохранены') +
      (state.fix ? '. Желание ушло на проверку' : '') +
      (failed ? `. Не загрузилось фото: ${failed}. Их можно добавить через редактирование.` : '') +
      (late.length ? '. Фото ещё проверяется, добавим сами' : '');
    if (failed) {
      const notice = document.createElement('p');
      notice.className = 'notice';
      notice.textContent = message;
      $('modal').append(notice);
    }
    if (sharingWarning) {
      const note = document.createElement('p');
      note.className = 'notice';
      note.setAttribute('role', 'alert');
      note.textContent = sharingWarning;
      $('modal').append(note);
    }
    toast(message);
  } catch (error) {
    if (typeof cleanRequestUploadsV54 !== 'function') await removeUnreferencedRequestPhotos(uploaded);
    state.busy = false;
    window.measure153?.('PublishError', 1);
    const message =
      (createdNow ? 'Желание уже опубликовано, но фото не сохранены. Повтори сохранение. ' : '') +
      (error.message || 'Не удалось сохранить');
    if (createdNow && feedback) feedback.label = 'Сохранить изменения';
    if (form.isConnected) {
      failSubmitV52(form, message);
      /* аудит 119, п. 805: причина стоит у кнопки, пока форму не начали исправлять (или не отправили снова) */
      form.addEventListener('input', () => {
        form.querySelector('[data-submit-feedback-v52]')?.remove();
        if (feedback && !state.busy) feedback.button.textContent = feedback.label;
      }, { once: true });
    } else toast(message);
  } finally {
    if (typeof endSubmitV52 === 'function') endSubmitV52(feedback, true);
    state.busy = false;
    for (const [control, disabled] of controlStates) if (control.isConnected) control.disabled = disabled;
  }
}
