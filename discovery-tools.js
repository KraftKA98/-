let discoveryDetailFilter = {};
function detailValue(request, key) {
  const labels = {
    year: ['Год выпуска от', 'Год выпуска'],
    mileage: ['Пробег до, км', 'Пробег, км'],
    storage: ['Встроенная память'],
    gearbox: ['Коробка передач'],
    condition: ['Состояние'],
    size: ['Размер']
  };
  for (const label of labels[key] || []) {
    const line = String(request.description || '')
      .split(/\r?\n/)
      .find(x => x.startsWith(label + ': '));
    if (line) return line.slice(label.length + 2).trim();
  }
  return '';
}
function matchesDetailFilter(r, f = {}) {
  if (f.createdSince && new Date(r.created_at) < new Date(f.createdSince + 'T00:00:00Z')) return false;
  if (f.requestStatus === 'Активные' && r.status !== 'open') return false;
  if (f.requestStatus === 'Закрытые (только мои)' && r.status !== 'closed') return false;
  const normalize = (key, value) =>
    key === 'storage'
      ? String(value).toLowerCase().replace(/gb|гб/g, 'гб').replace(/\s/g, '')
      : directoryNormalize(value);
  for (const key of ['condition', 'gearbox', 'storage', 'size'])
    if (f[key] && normalize(key, detailValue(r, key)) !== normalize(key, f[key])) return false;
  const year = Number(detailValue(r, 'year')),
    mileage = Number(detailValue(r, 'mileage'));
  if (f.yearMin && (!year || year < Number(f.yearMin))) return false;
  if (f.yearMax && (!year || year > Number(f.yearMax))) return false;
  if (f.mileageMax && (detailValue(r, 'mileage') === '' || mileage > Number(f.mileageMax))) return false;
  return true;
}
function drawDetailFilters() {
  let host = $('detailFiltersV25');
  if (!host) {
    host = document.createElement('section');
    host.id = 'detailFiltersV25';
    $('catalogCategoryChipsV2321').after(host);
  }
  const f = catalogDraftV2321;
  if (!f) return;
  const category = f.category,
    group = categoryGroup(category)?.[1],
    attrs = f.details || {},
    fields = [];
  if (isCarModelCategory(category)) {
    fields.push(
      ['yearMin', 'Год выпуска в желании от', 'number'],
      ['yearMax', 'Год выпуска до', 'number'],
      ['mileageMax', 'Пробег до, км', 'number'],
      ['gearbox', 'Коробка передач', 'select', ['Механическая', 'Автоматическая', 'Робот', 'Вариатор']]
    );
  }
  if (isPhoneModelCategory(category))
    fields.push(['storage', 'Встроенная память', 'select', ['32 ГБ', '64 ГБ', '128 ГБ', '256 ГБ', '512 ГБ', '1 ТБ']]);
  if (['Одежда', 'Детские товары'].includes(group)) fields.push(['size', 'Размер', 'text']);
  if (category && requestFieldDefinitions(category).some(x => x[0] === 'condition'))
    fields.push(['condition', 'Состояние', 'select', ['Новое', 'Б/у', 'Не имеет значения']]);
  fields.push(
    ['createdSince', 'Опубликовано не раньше', 'date'],
    ['requestStatus', 'Статус желания', 'select', ['Активные', 'Закрытые (только мои)']]
  );
  host.innerHTML = fields.length
    ? '<h3>Характеристики желания</h3><p class="small muted">Покажем желания с указанными характеристиками. Старые записи без этих данных не попадут в результат.</p><div class="workspace-grid">' +
      fields
        .map(
          ([key, label, type, options]) =>
            `<label class="fieldset"><span class="fieldlabel">${esc(label)}</span>${type === 'select' ? `<select class="field" data-detail-filter="${key}"><option value="">Любое</option>${options.map(v => `<option ${attrs[key] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : `<input class="field" type="${type}" data-detail-filter="${key}" maxlength="40" ${type === 'number' ? 'min="0" max="1000000000"' : ''} value="${esc(attrs[key] || '')}">`}</label>`
        )
        .join('') +
      '</div>'
    : '';
  for (const field of host.querySelectorAll('[data-detail-filter]'))
    field.addEventListener('change', () => {
      f.details = { ...(f.details || {}), [field.dataset.detailFilter]: field.value.trim() };
    });
}
function validDetailFilters(f) {
  return (
    ![f.yearMin, f.yearMax, f.mileageMax].some(
      v => v !== undefined && v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > 1e9)
    ) && !(f.yearMin && f.yearMax && Number(f.yearMin) > Number(f.yearMax))
  );
}
async function openDiscovery(similarTo = null) {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: similarTo ? 'Похожие желания' : 'Моя подборка',
    body: `<section data-workspace-private id="discoveryV25"><div class="workspace-actions"><button class="btn ghost" data-on-click="openDiscoveryPreferences()">Настроить города, категории и бренды</button><button class="btn ghost" data-on-click="openHiddenRequests()">Скрытые желания</button></div><p class="small muted">До 100 свежих подходящих желаний. Скрытые желания и пользователи из чёрного списка исключены.</p><div id="discoveryResultsV25" class="loader">Загрузка…</div></section>`
  });
  const host = $('discoveryResultsV25');
  try {
    const rows = await workspaceRpc('discover', similarTo ? { similar_to: similarTo } : {});
    if (user?.id !== actor || !host.isConnected) return;
    for (const r of rows) {
      const i = requests.findIndex(x => x.id === r.id);
      if (i >= 0) requests[i] = r;
      else requests.push(r);
    }
    host.innerHTML = rows.length
      ? rows
          .map(
            r =>
              `<div>${requestCard(r)}<button class="mini-link" data-on-click="hideDiscoveryRequest('${r.id}',this)">Скрыть: неинтересно</button></div>`
          )
          .join('')
      : '<p class="empty">Подходящих желаний пока нет. Попробуй расширить настройки.</p>';
    queueRequestPhotos();
    scheduleAuctionFeedLoad(); // «Предложить» появится, когда узнаем о торгах
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
async function hideDiscoveryRequest(id, button) {
  return workspaceBusy(button, async actor => {
    await workspaceRpc('hide_set', { request_id: id, hidden: true });
    if (user?.id !== actor) return;
    workspaceHidden.add(id);
    if (button.closest('#discoveryResultsV25')) button.parentElement.remove();
    renderHomeFeed();
    renderCatalog();
    renderMatches(); // о скрытии говорит одна плашка с «Вернуть» — gimi-v57.js (аудит 116, п. 681)
  });
}
/* 164.3.115: «Скрыть» для групп и встреч. Отметка личная: карточки нет только в общей ленте этого человека, в «Моих» она остаётся. */
async function hideCardV164(kind, id, hidden = true, title = '') {
  if (!requireAuth()) return;
  const stamp = accountStampV29(),
    { error } = await db.rpc('gimmi_hide', { p_kind: kind, p_id: id, p_hidden: hidden });
  if (error) throw error;
  if (!accountCurrentV29(stamp)) return;
  if (hidden) workspaceHiddenCards.set(id, { id, kind, title });
  else workspaceHiddenCards.delete(id);
  renderHomeFeed();
  renderCatalog();
  document.dispatchEvent(new Event('gimmi:hidden'));
  if (hidden) offerUndoV57(kind === 'crowd' ? 'Группа скрыта' : 'Встреча скрыта', () => hideCardV164(kind, id, false));
}
const hideButtonV164 = id => (workspaceHiddenCards.has(id) ? 'Вернуть в ленту' : 'Скрыть: неинтересно');
/* Ссылка под списком: сколько скрыто. Открывает общий список скрытого. */
function hiddenLinkV164(kind) {
  const n = [...workspaceHiddenCards.values()].filter(c => c.kind === kind).length;
  return n ? `<button type="button" class="mini-link" data-action="hidden-open">${kind === 'crowd' ? 'Скрытые группы' : 'Скрытые встречи'}: ${n}</button>` : '';
}
gimmiCore.actions.on('hidden-open', () => openHiddenRequests());
gimmiCore.actions.on('card-hide', el =>
  workspaceBusy(el, async () => {
    const { kind, id, title } = el.dataset,
      listed = el.closest('#hiddenRequestsV25');
    await hideCardV164(kind, id, !workspaceHiddenCards.has(id), title);
    if (listed) el.closest('article').remove();
    else if (el.closest('#modal')) closeModal();
  })
);
async function openHiddenRequests() {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: 'Скрытое',
    body: '<section id="hiddenRequestsV25" data-workspace-private>Загрузка…</section>'
  });
  const host = $('hiddenRequestsV25');
  try {
    const rows = await workspaceRpc('hidden_list');
    if (user?.id !== actor || !host.isConnected) return;
    const cards = [...workspaceHiddenCards.values()].map(
      c =>
        `<article class="card"><p class="small muted">${c.kind === 'crowd' ? 'Совместная покупка' : 'Встреча'}</p><b>${esc(c.title)}</b><button type="button" class="btn ghost block" data-action="card-hide" data-kind="${c.kind}" data-id="${esc(c.id)}">Вернуть в ленту</button></article>`
    );
    host.innerHTML =
      cards.join('') +
        rows
          .map(
            r =>
              `<article class="card"><p class="small muted">Желание</p><b>${esc(r.title)}</b><button class="btn ghost block" data-on-click="restoreHiddenRequest('${r.request_id}',this)">Вернуть в ленту</button></article>`
          )
          .join('') || '<p class="empty">Здесь будет то, что ты скроешь: желания, группы и встречи</p>';
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
async function restoreHiddenRequest(id, button) {
  return workspaceBusy(button, async actor => {
    await workspaceRpc('hide_set', { request_id: id, hidden: false });
    if (user?.id === actor) {
      workspaceHidden.delete(id);
      if (button.isConnected) button.closest('article').remove();
      renderHomeFeed();
      renderCatalog();
      renderMatches();
    }
  });
}
async function openDiscoveryPreferences() {
  if (!requireAuth()) return;
  const actor = user.id;
  modal({
    title: 'Настройки подборки',
    body: '<section id="discoveryPrefsV25" data-workspace-private>Загрузка…</section>'
  });
  const host = $('discoveryPrefsV25');
  try {
    const p = await workspaceRpc('preferences_get');
    if (user?.id !== actor || !host.isConnected) return;
    host.innerHTML = `<form id="discoveryPrefsFormV25"><label class="fieldlabel">Категории (можно выбрать несколько)</label><div class="workspace-categories">${categoryTree.map(([, name]) => `<label><input type="checkbox" name="category" value="${esc(name)}" ${p.categories.includes(name) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}</div><label class="fieldlabel">Города через запятую</label><input class="field" name="cities" maxlength="3000" value="${esc(p.cities.join(', '))}" placeholder="Москва, Казань"><label class="fieldlabel">Бренды через запятую</label><input class="field" name="brands" maxlength="3000" value="${esc(p.brands.join(', '))}" placeholder="Samsung, Apple"><p class="small muted">Пустой список означает любые значения. До 30 значений в списке. Бренд сравнивается с заполненной характеристикой желания.</p><p class="qa-error" role="alert"></p><button class="btn block" type="submit">Сохранить и показать подборку</button></form>`;
    $('discoveryPrefsFormV25').addEventListener('submit', e =>
      workspaceAction(e, async (owner, form) => {
        const f = new FormData(form),
          split = key =>
            String(f.get(key) || '')
              .split(',')
              .map(x => x.trim())
              .filter(Boolean);
        await workspaceRpc('preferences_set', {
          categories: f.getAll('category'),
          cities: split('cities'),
          brands: split('brands').map(canonicalBrand)
        });
        if (user?.id === owner && form.isConnected) openDiscovery();
      })
    );
  } catch (e) {
    if (user?.id === actor && host.isConnected) host.textContent = workspaceError(e);
  }
}
