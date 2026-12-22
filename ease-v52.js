// Local recovery augments account text drafts; no draft publishes itself.
const localDraftBindingsV52 = new Map(),
  localDraftPhotosV52 = new Map();
function draftKeyV52(kind, actor) {
  return 'hochu_draft_v52_' + actor + '_' + kind;
}
function readLocalDraftV52(kind, actor) {
  const value = gimmiCore.drafts.read(draftKeyV52(kind, actor));
  return value?.actor === actor && value.kind === kind && value.fields && typeof value.fields === 'object'
    ? value
    : null;
}
function deleteLocalDraftV52(kind, actor) {
  const key = draftKeyV52(kind, actor);
  gimmiCore.drafts.remove(key);
  localDraftPhotosV52.delete(key);
  if (typeof deleteDraftMediaV54 === 'function') deleteDraftMediaV54(kind, actor);
  const binding = localDraftBindingsV52.get(kind);
  if (binding?.actor === actor) {
    binding.done = true;
    localDraftBindingsV52.delete(kind);
  }
}
function draftFieldsV52(form) {
  const fields = {};
  for (const el of form.elements) {
    if (
      !el.name ||
      ['password', 'email', 'tel'].includes(el.type) ||
      el.autocomplete?.startsWith('cc-') ||
      (el.type === 'radio' && !el.checked) ||
      ['file', 'submit', 'button'].includes(el.type)
    )
      continue;
    if (el.type === 'checkbox' && form.elements.namedItem(el.name)?.length > 1) {
      fields[el.name] ??= [];
      if (el.checked) fields[el.name].push(el.value);
    } else fields[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return fields;
}
function flushLocalDraftV52(kind) {
  const b = localDraftBindingsV52.get(kind);
  if (!b || b.done || user?.id !== b.actor || !b.form.isConnected) return;
  const state = kind === 'wish' ? requestEditorState : crowdDraftV43;
  if (!state || state !== b.state || state.editing || state.published) return;
  const fields = draftFieldsV52(b.form);
  if (!b.dirty && !b.saved && JSON.stringify(fields) === b.initial && !(state.files?.length || state.photos?.length))
    return;
  const key = draftKeyV52(kind, b.actor),
    data = { kind, actor: b.actor, id: state.id || state.token, fields, updated: Date.now() };
  try {
    localStorage.setItem(key, JSON.stringify(data));
    b.saved = true;
    localDraftPhotosV52.set(
      key,
      (kind === 'wish' ? state.files : state.photos).map(p => p.file)
    );
    b.status.textContent = 'Текст черновика сохранён на этом устройстве.';
    if (typeof persistDraftMediaV54 === 'function') persistDraftMediaV54(kind, b);
  } catch {
    b.status.textContent = 'Не удалось сохранить черновик на устройстве. Не закрывай форму до публикации.';
  }
}
function bindLocalDraftV52(form, kind, hasPrefill = false) {
  if (!form || !user) return;
  const actor = user.id,
    state = kind === 'wish' ? requestEditorState : crowdDraftV43;
  const box = document.createElement('section');
  box.className = 'draft-recovery-v52';
  box.setAttribute('aria-label', 'Черновик');
  const status = document.createElement('p');
  status.className = 'small muted';
  status.setAttribute('role', 'status');
  status.textContent = 'Текст и фото черновика сохраняются на этом устройстве, когда хранилище доступно.';
  box.append(status);
  form.prepend(box);
  const binding = {
    actor,
    state,
    form,
    status,
    done: false,
    initial: JSON.stringify(draftFieldsV52(form)),
    dirty: false,
    saved: false
  };
  localDraftBindingsV52.set(kind, binding);
  const saved = readLocalDraftV52(kind, actor);
  if (saved && !hasPrefill) {
    const actions = document.createElement('div');
    actions.className = 'draft-actions-v52';
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'btn ghost';
    resume.textContent = 'Продолжить черновик';
    resume.onclick = async () => {
      if (binding.done || user?.id !== actor || !form.isConnected) return;
      resume.disabled = true;
      try {
        const restored = await restoreLocalDraftV52(binding, kind, saved);
        if (restored !== false) actions.remove();
      } finally {
        resume.disabled = false;
      }
    };
    const discard = document.createElement('button');
    discard.type = 'button';
    discard.className = 'mini-link';
    discard.textContent = 'Удалить черновик';
    discard.onclick = () => {
      if (user?.id !== actor) return;
      try {
        localStorage.removeItem(draftKeyV52(kind, actor));
      } catch {
        /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
      }
      localDraftPhotosV52.delete(draftKeyV52(kind, actor));
      if (typeof deleteDraftMediaV54 === 'function') deleteDraftMediaV54(kind, actor);
      actions.remove();
      status.textContent = 'Можно создать новое объявление.';
      if (kind === 'wish') socialRpc('draft_delete', { id: saved.id }).catch(() => {});
    };
    actions.append(resume, discard);
    box.prepend(actions);
  }
  const save = () => {
    if (localDraftBindingsV52.get(kind) === binding) {
      binding.dirty = true;
      flushLocalDraftV52(kind);
    }
  };
  form.addEventListener('input', save);
  form.addEventListener('change', save);
}
function restoreLocalDraftV52(b, kind, saved) {
  const { form, state, actor } = b;
  if (user?.id !== actor || !form.isConnected || (kind === 'wish' ? requestEditorState : crowdDraftV43) !== state)
    return;
  const fields = saved.fields,
    picker = form.querySelector('.category-picker');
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
    } else if (el.type === 'checkbox') el.checked = value === true;
    else el.value = String(value ?? '');
  }
  if (kind === 'wish') {
    if (fields.alt_v117) form.querySelector('[name=alt_v117]')?.dispatchEvent(new Event('change', { bubbles: true }));
    state.id = saved.id;
    socialDraftContext = { actor, id: state.id, form, data: null };
  } else state.token = saved.id;
  const files = localDraftPhotosV52.get(draftKeyV52(kind, actor)) || [];
  if (kind === 'wish') {
    for (const p of state.files) URL.revokeObjectURL(p.url);
    state.files = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    renderRequestPhotoDraft();
    refreshRequestBudget(form);
  } else {
    for (const p of state.photos) URL.revokeObjectURL(p.url);
    state.photos = files.map(file => ({ file, url: URL.createObjectURL(file), id: crypto.randomUUID(), path: null }));
    renderCrowdDraftV43();
  }
  b.status.textContent = 'Черновик восстановлен. Проверь поля перед публикацией.';
  form.dispatchEvent(new Event('input', { bubbles: true }));
}
function crowdProgressV52(c) {
  const members = Math.max(0, Number(c.members) || 0),
    target = Math.max(1, Number(c.target_size) || 1);
  return `<section class="crowd-progress-v52" aria-label="Сбор участников"><div><strong>👥 ${members} из ${target} участников</strong><span class="small muted">до ${esc(new Date(c.ends_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span></div><progress value="${Math.min(members, target)}" max="${target}" aria-label="Участники группы: ${members} из ${target}"></progress></section>`;
}
function beginSubmitV52(form, label) {
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const feedback = { form, button, label: button?.textContent, html: button?.innerHTML, disabled: button?.disabled };
  form.setAttribute('aria-busy', 'true');
  const old = form.querySelector('[data-submit-feedback-v52]');
  if (old) old.remove();
  if (button) {
    button.textContent = label;
    button.disabled = true;
  }
  return feedback;
}
function failSubmitV52(form, message) {
  if (!form?.isConnected) return;
  let el = form.querySelector('[data-submit-feedback-v52]');
  if (!el) {
    el = document.createElement('p');
    el.dataset.submitFeedbackV52 = '';
    el.className = 'notice submit-error-v52';
    el.setAttribute('role', 'alert');
    form.append(el);
  }
  el.textContent =
    String(message || 'Не удалось отправить') + '. Введённые данные сохранены в форме. Повтори отправку.';
}
function endSubmitV52(feedback, retry) {
  if (!feedback) return;
  const { form, button, label, html, disabled } = feedback;
  form.removeAttribute('aria-busy');
  if (button?.isConnected) {
    button.disabled = disabled;
    if (retry) button.textContent = form.querySelector('[data-submit-feedback-v52]') ? 'Повторить отправку' : label;
    else if (html != null) button.innerHTML = html;
  }
}
window.addEventListener('pagehide', () => {
  flushLocalDraftV52('wish');
  flushLocalDraftV52('crowd');
});

function revealCrowdDealV52(host, data) {
  const signature = JSON.stringify([data.deal_id, data.status, data.my_decision, data.confirmation_deadline]);
  if (host.dataset.dealSeenV52 !== signature) {
    host.dataset.dealSeenV52 = signature;
    const terms = host.closest('.crowd-terms-v52');
    if (terms) terms.open = true;
  }
}
