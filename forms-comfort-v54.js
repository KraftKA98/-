async function comfortRpcV54(action, data = {}) {
  const r = await db.rpc('hochu_comfort_v54', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
function fieldErrorV54(field, message) {
  if (!field) return;
  const form = field.form || field.closest?.('.mobile-filter-sheet');
  if (!form) return;
  /* Аудит 116, п. 648: точки выбора с одним именем — один вопрос: подсказка одна, после всей группы, и связана с ней. */
  const dots = field.type === 'radio' && field.name ? [...form.querySelectorAll('input[type=radio]')].filter(r => r.name === field.name) : [field];
  let host = field, id = field.dataset.errorV54;
  if (field.type === 'radio') do host = host.parentElement; while (host !== form && !dots.every(r => host.contains(r)));
  if (!id) {
    id = 'field-error-v54-' + crypto.randomUUID();
    for (const r of dots) r.dataset.errorV54 = id;
    const note = document.createElement('span');
    note.id = id;
    note.className = 'field-error-v54';
    note.setAttribute('role', 'alert');
    host.insertAdjacentElement(host === form || host.tagName === 'FIELDSET' ? 'beforeend' : 'afterend', note);
  }
  const note = document.getElementById(id), text = message || friendlyFieldErrorV54(field);
  if (note && note.textContent !== text) note.textContent = text;
  if (host === field) field.setAttribute('aria-invalid', 'true');
  for (const el of new Set([host, dots[0]])) {
    const described = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    described.add(id);
    el.setAttribute('aria-describedby', [...described].join(' '));
  }
  for (let p = field.parentElement; p && p !== form; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
}
function clearFieldErrorV54(field) {
  const note = document.getElementById(field?.dataset?.errorV54);
  if (field?.validity?.valid) {
    if (note) note.textContent = '';
    field.removeAttribute('aria-invalid');
  } else if (note) note.textContent = friendlyFieldErrorV54(field);
}
let firstInvalidV54 = null;
document.addEventListener(
  'invalid',
  e => {
    const field = e.target;
    if (!field.matches?.('input,textarea,select')) return;
    fieldErrorV54(field);
    if (!document.getElementById(field.dataset.errorV54)?.textContent) return;
    e.preventDefault();
    if (firstInvalidV54) return;
    firstInvalidV54 = field;
    // Chromium performs microtask checkpoints between native invalid events. Retain the first field for the whole validation task.
    setTimeout(() => {
      const first = firstInvalidV54;
      firstInvalidV54 = null;
      if (first?.isConnected && !first.validity.valid) {
        if (first.form?.wizardV59 && first.name) focusWishFieldV53(first.form, first.name);
        else first.focus();
      }
    }, 0);
  },
  true
);
document.addEventListener('input', e => {
  if (e.target.dataset?.errorV54) clearFieldErrorV54(e.target);
});
function showUploadProgressV54(form, name, loaded, total, state = 'uploading') {
  if (!form?.isConnected) return;
  let host = form.querySelector('[data-upload-progress-v54]');
  if (!host) {
    host = document.createElement('section');
    host.dataset.uploadProgressV54 = '';
    host.className = 'upload-progress-v54';
    host.setAttribute('role', 'status');
    form.append(host);
  }
  host.replaceChildren();
  const label = document.createElement('span');
  label.textContent =
    name +
    (state === 'done'
      ? ' · Загружено'
      : state === 'failed'
        ? ' · Не загрузилось'
        : total
          ? ' · ' + Math.min(100, Math.round((loaded / total) * 100)) + '%'
          : ' · Загружаем…');
  host.append(label);
  const progress = document.createElement('progress');
  progress.max = total || 1;
  if (total) progress.value = loaded;
  progress.setAttribute('aria-label', 'Загрузка ' + name);
  host.append(progress);
}
async function uploadFileV54(bucket, path, file, form, mime = file.type || 'application/octet-stream') {
  showUploadProgressV54(form, file.name, 0, file.size);
  if (typeof XMLHttpRequest === 'undefined' || !db.auth?.getSession) {
    const result = await db.storage
      .from(bucket)
      .upload(path, file, { contentType: mime, upsert: false, cacheControl: '86400' });
    showUploadProgressV54(form, file.name, result.error ? 0 : file.size, file.size, result.error ? 'failed' : 'done');
    return result;
  }
  try {
    const stamp = accountStampV29(),
      session = await db.auth.getSession();
    if (session.error) throw session.error;
    if (!session.data?.session || !accountCurrentV29(stamp)) throw Error('Войди в аккаунт заново');
    const config = window.HOCHU_CONFIG;
    return await new Promise(resolve => {
      const xhr = new XMLHttpRequest(),
        url =
          config.supabaseUrl.replace(/\/$/, '') +
          '/storage/v1/object/' +
          encodeURIComponent(bucket) +
          '/' +
          path.split('/').map(encodeURIComponent).join('/');
      xhr.open('POST', url);
      xhr.setRequestHeader('Authorization', 'Bearer ' + session.data.session.access_token);
      xhr.setRequestHeader('apikey', config.supabaseKey);
      xhr.setRequestHeader('Content-Type', mime);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=86400');
      /* CL2-PERF-09: сутки — путь уникален, а удалённое фото уходит из кэша CDN не позже чем через день */ xhr.upload.onprogress =
        e => {
          if (accountCurrentV29(stamp))
            showUploadProgressV54(form, file.name, e.loaded, e.lengthComputable ? e.total : 0);
        };
      xhr.onload = () => {
        const ok = xhr.status >= 200 && xhr.status < 300;
        let message = 'Не удалось загрузить файл';
        try {
          const data = JSON.parse(xhr.responseText);
          message = data.message || data.error || message;
        } catch {
          /* ignore: сохранённые данные повреждены — берём значения по умолчанию */
        }
        if (accountCurrentV29(stamp))
          showUploadProgressV54(form, file.name, ok ? file.size : 0, file.size, ok ? 'done' : 'failed');
        resolve(ok ? { data: { path }, error: null } : { error: Error(message) });
      };
      xhr.onerror = () => {
        if (accountCurrentV29(stamp)) showUploadProgressV54(form, file.name, 0, file.size, 'failed');
        resolve({ error: Error('Нет соединения при загрузке файла') });
      };
      xhr.ontimeout = () => {
        if (accountCurrentV29(stamp)) showUploadProgressV54(form, file.name, 0, file.size, 'failed');
        resolve({ error: Error('Загрузка заняла слишком много времени. Повтори попытку') });
      };
      xhr.timeout = 120000;
      xhr.send(file);
    });
  } catch (error) {
    showUploadProgressV54(form, file.name, 0, file.size, 'failed');
    return { error };
  }
}
function fitReasonV54(r, o) {
  const fit = offerFit(r, o),
    same = fit.checks.filter(x => x.state === 'match').map(x => x.label),
    different = fit.checks.filter(x => x.state === 'mismatch').map(x => x.label),
    unknown = fit.checks.filter(x => x.state === 'unknown').map(x => x.label);
  return `<p class="fit-reason-v54">${same.length ? `Совпало: ${esc(same.slice(0, 3).join(', '))}. ` : ''}${different.length ? `Есть отличия: ${esc(different.slice(0, 3).join(', '))}. ` : ''}${unknown.length ? `Уточнить: ${esc(unknown.slice(0, 3).join(', '))}.` : ''}${!fit.checks.length ? 'Недостаточно заполненных характеристик для сопоставления.' : ''}</p>`;
}
function enhanceDisabledV54(root = document) {
  for (const note of root.querySelectorAll('.disabled-note-v54'))
    if (!note.previousElementSibling?.disabled) note.remove();
  for (const button of root.querySelectorAll('button:disabled')) {
    if (
      button.closest('.photo-order-v54') ||
      button.closest('.message-actions-v54') ||
      button.classList.contains('comparison-preferred-v54')
    )
      continue;
    let reason = button.title || button.dataset.disabledReasonV54;
    if (button.id === 'compareOffersButton') reason = 'Отметь минимум два предложения для сравнения.';
    if (!reason) continue;
    let note = button.nextElementSibling;
    if (!note?.classList.contains('disabled-note-v54')) {
      note = document.createElement('span');
      note.className = 'disabled-note-v54 small muted';
      button.insertAdjacentElement('afterend', note);
    }
    if (note.textContent !== reason) note.textContent = reason;
  }
}
function initComfortEnhancementsV54() {
  let queued = false,
    scope = null;
  const enhance = () => {
    const root = scope || document;
    queued = false;
    scope = null;
    enhanceDisabledV54(root);
    cleanupOfferMediaV54();
    if (typeof prepareVoiceButtonV55 === 'function') prepareVoiceButtonV55();
    for (const input of document.querySelectorAll('.chat-composer textarea[name=body]')) growChatTextV54(input);
  };
  const schedule = records => {
    scope = typeof mutationScopeV94 === 'function' ? mutationScopeV94(records, scope) : document;
    if (!scope || queued) return;
    queued = true;
    requestAnimationFrame(enhance);
  };
  gimmiCore.dom.on(schedule, { attributes: ['disabled', 'title'], match: 'button,.chat-composer', inside: 'form' });
  enhance();
  viewportComfortV54();
}
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', initComfortEnhancementsV54, { once: true });
else setTimeout(initComfortEnhancementsV54, 0);

function friendlyFieldErrorV54(field) {
  const v = field.validity;
  if (v?.valueMissing) return field.type === 'radio' ? field.closest('[data-choose]')?.dataset.choose || 'Выбери один вариант' : ({ email: 'Укажи почту', password: 'Введи пароль' })[field.type] || 'Заполни это поле';
  if (v?.badInput) return 'Введи число';
  if (v?.rangeUnderflow) return 'Укажи значение не меньше ' + field.min;
  if (v?.rangeOverflow) return 'Укажи значение не больше ' + field.max;
  if (v?.tooLong) return 'До ' + field.maxLength + ' символов';
  if (v?.tooShort) return 'Не меньше ' + field.minLength + ' символов';
  if (v?.typeMismatch) return field.type === 'email' ? 'Проверь адрес электронной почты' : 'Проверь формат значения';
  if (v?.stepMismatch) return 'Проверь допустимый шаг: ' + field.step;
  return field.validationMessage || 'Проверь значение';
}
