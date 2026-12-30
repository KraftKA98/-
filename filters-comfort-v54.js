function filterStateV54(source, preview = false) {
  if (source === 'home')
    return {
      category: homeCategorySelectedV232,
      brand: homeBrandFilter,
      model: homeModelFilter,
      city: $('homeCityV231')?.value.trim() || '',
      min: $('homeMinV231')?.value || '',
      max: $('homeMaxV231')?.value || '',
      query: $('homeFeedSearch')?.value || '',
      sort: homeSortSelectedV232,
      details: {}
    };
  const base = preview && catalogDraftV2321 ? catalogDraftV2321 : catalogFilterV2321,
    details = { ...(base.details || {}) };
  if (preview)
    for (const field of (
      $('catalogFilterTitleV2321')?.closest('.mobile-filter-sheet') || $('catalogFilterOverlayV2321')
    ).querySelectorAll('[data-detail-filter]'))
      details[field.dataset.detailFilter] = field.value.trim();
  return {
    ...base,
    /* новый аудит, п. 417: запрос, исправленный при нуле совпадений (catalog-feed-v152.js), важнее набранного */
    query: $('search')?.dataset.fixV164 || $('search')?.value || '',
    city: preview ? $('catalogCityV2321').value.trim() : base.city,
    min: preview ? $('catalogMinV2321').value : base.min,
    max: preview ? $('catalogMaxV2321').value : base.max,
    details
  };
}
function filterRangeValidV54(f) {
  return (
    ['min', 'max'].every(k => f[k] === '' || (Number.isFinite(Number(f[k])) && Number(f[k]) >= 0)) &&
    (f.min === '' || f.max === '' || Number(f.min) <= Number(f.max)) &&
    validDetailFilters(f.details || {})
  );
}
function countFilterResultsV54(source, f) {
  if (!filterRangeValidV54(f)) return null;
  const items =
    source === 'home'
      ? [...publicRequests(), ...crowdShownV164().map(c => ({ ...c, budget: c.wanted_price }))]
      : visibleCatalogRequests();
  return items.filter(
    r =>
      categoryMatches(r.category, f.category) &&
      brandMatchesRequest(r, f.brand) &&
      modelMatchesRequest(r, f.model, f.brand) &&
      requestSearchMatches(
        r,
        String(f.query || '')
          .trim()
          .toLocaleLowerCase('ru')
      ) &&
      cityMatchesRequest(r.city, f.city) &&
      matchesDetailFilter(r, f.details || {}) &&
      (f.min === '' || (r.budget != null && Number(r.budget) >= Number(f.min))) &&
      (f.max === '' || (r.budget != null && Number(r.budget) <= Number(f.max))) &&
      auctionFeedMatches(r, source)
  ).length;
}
let filterTypedV54 = 0,
  filterTimerV54;
/* 159.4 · AUDIT-104: на широком экране панель фильтра каталога («.mobile-filter-sheet») стоит в боковой колонке #catalogSideV159, а не в окне — ищем её по заголовку */
function updateFilterPreviewV54(source) {
  const docked = source !== 'home' && document.body.classList.contains('cside-on-v159'),
    overlay =
      source === 'home'
        ? $('homeFiltersV231')
        : $('catalogFilterTitleV2321')?.closest('.mobile-filter-sheet') || $('catalogFilterOverlayV2321');
  if (!overlay || (!docked && (source === 'home' ? overlay : $('catalogFilterOverlayV2321')).hidden)) return;
  const f = filterStateV54(source, true),
    numbers = [...overlay.querySelectorAll('input[type=number]')];
  for (const field of numbers) {
    if (!field.validity.valid) fieldErrorV54(field);
    else clearFieldErrorV54(field);
  }
  const bad = numbers.some(field => !field.validity.valid) || !filterRangeValidV54(f),
    /* аудит 119, п. 807: пока человек набирает число, кнопку не блокируем — проверяем после паузы или ухода с поля */
    typing = bad && Date.now() - filterTypedV54 < 900,
    crowd = source !== 'home' && catalogKindV60 === 'crowd';
  clearTimeout(filterTimerV54);
  if (typing) filterTimerV54 = setTimeout(() => updateFilterPreviewV54(source), 900);
  else if (f.min !== '' && f.max !== '' && Number(f.min) > Number(f.max))
    fieldErrorV54($(source === 'home' ? 'homeMaxV231' : 'catalogMaxV2321'), 'Цена до должна быть не меньше цены от');
  const count = bad ? null : countFilterResultsV54(source, f),
    /* не «последняя в строке»: под серой кнопкой последним становится пояснение (enhanceDisabledV54) */
    button = overlay.querySelector('.mobile-filter-footer .btn:not(.ghost)');
  if (button) {
    button.textContent = bad && !typing
      ? 'Проверь диапазон'
      : count === null
        ? 'Применить фильтры'
        : 'Показать ' + (crowd ? countWordV37(count, 'группу', 'группы', 'групп') : countWordV37(count, 'желание', 'желания', 'желаний'));
    button.disabled = bad && !typing;
    button.title = button.disabled
      ? 'Минимальная цена не должна превышать максимальную. Проверь числовые характеристики.'
      : '';
  }
  let note = overlay.querySelector('[data-filter-coverage-v54]');
  if (!note) {
    note = document.createElement('p');
    note.dataset.filterCoverageV54 = '';
    note.className = 'small muted filter-coverage-v54';
    overlay.querySelector('.mobile-filter-footer').before(note);
  }
  note.textContent = 'По текущему загруженному списку. Количество обновится при поступлении новых объявлений.';
  if (button && count !== null && (remoteV138() || (source === 'catalog' && window.corpFilterV145?.())) && !crowd)
    previewCountV138(source, f, button, note);
}
function filterChipsV54(source) {
  const f = filterStateV54(source),
    rows = [];
  for (const [key, label] of [
    ['query', 'Поиск'],
    ['category', 'Категория'],
    ['city', 'Город'],
    ['brand', 'Бренд'],
    ['model', 'Модель']
  ])
    if (f[key]) rows.push({ key, label: label + ': ' + f[key] });
  if (f.min !== '' || f.max !== '')
    rows.push({
      key: 'budget',
      label: 'Цена ' + (f.min !== '' ? 'от ' + money(f.min) : '') + (f.max !== '' ? ' до ' + money(f.max) : '')
    });
  for (const [key, value] of Object.entries(f.details || {}))
    if (value !== '' && value != null && typeof value !== 'object')
      rows.push({
        key: 'detail:' + key,
        label:
          ({
            condition: 'Состояние',
            gearbox: 'Коробка передач',
            storage: 'Память',
            size: 'Размер',
            yearMin: 'Год от',
            yearMax: 'Год до',
            mileageMax: 'Пробег до',
            createdSince: 'Опубликовано с',
            requestStatus: 'Статус'
          }[key] || 'Характеристика') +
          ': ' +
          value
      });
  /* новый аудит, п. 407: у совместных покупок — только их условия; «Кто покупает» — такая же метка, как остальные */
  if (source !== 'home' && catalogKindV60 !== 'wishes') return rows;
  const who = source !== 'home' && document.querySelector('#corpFilterV145 [aria-pressed=true]:not([data-corp-filter-v145=""])');
  if (who) rows.push({ key: 'who', label: 'Покупают: ' + who.textContent.trim().toLowerCase() });
  for (const [key, label] of [
    ['only', 'Активные торги'],
    ['soon', 'До конца торгов менее суток']
  ])
    if (auctionFeedFilters[source][key]) rows.push({ key: 'auction:' + key, label });
  return rows;
}
function renderFilterChipsV54(source) {
  const anchor = $(source === 'home' ? 'homeFeedCountV231' : 'catalogFilterSummary');
  if (!anchor) return;
  let host = $(source + 'AppliedFiltersV54');
  if (!host) {
    host = document.createElement('div');
    host.id = source + 'AppliedFiltersV54';
    host.className = 'applied-filters-v54';
    host.setAttribute('aria-label', 'Применённые фильтры');
    anchor.after(host);
  }
  host.replaceChildren();
  const rows = filterChipsV54(source),
    on = rows.filter(x => x.key !== 'query').length;
  /* на кнопке — сколько условий включено в листе (запрос из поля поиска виден в самом поле и в счёт не идёт) */
  if (source === 'catalog' && $('catalogFiltersToggle')) $('catalogFiltersToggle').textContent = 'Фильтры' + (on ? ' ' + on : '');
  for (const item of rows) {
    const b = document.createElement('button');
    b.type = 'button';
    /* новый аудит, п. 407: в каталоге включённые условия — тёмные метки (нажатый чип из ui-kit) одной полосой над лентой */
    if (source === 'catalog') b.className = 'g-chip is-on';
    b.textContent = item.label + ' ×';
    b.setAttribute('aria-label', 'Убрать фильтр ' + item.label);
    b.onclick = () => removeFilterV54(source, item.key);
    host.append(b);
  }
  updateFilterPreviewV54(source);
}
function removeFilterV54(source, key) {
  if (key === 'who') return void document.querySelector('#corpFilterV145 [data-corp-filter-v145=""]')?.click();
  if (key.startsWith('auction:')) auctionFeedFilters[source][key.slice(8)] = false;
  else if (source === 'home') {
    if (key === 'category') {
      homeCategorySelectedV232 = '';
      homeBrandFilter = '';
      homeModelFilter = '';
    } else if (key === 'brand') {
      homeBrandFilter = '';
      homeModelFilter = '';
    } else if (key === 'model') homeModelFilter = '';
    else if (key === 'budget') {
      for (const id of ['homeMinV231', 'homeMaxV231']) $(id).value = '';
    } else if (['query', 'city'].includes(key)) $(key === 'query' ? 'homeFeedSearch' : 'homeCityV231').value = '';
  } else {
    const f = catalogFilterV2321;
    if (key === 'category') {
      f.category = '';
      f.brand = '';
      f.model = '';
      f.details = {};
    } else if (key === 'brand') {
      f.brand = '';
      f.model = '';
    } else if (key === 'budget') {
      f.min = '';
      f.max = '';
    } else if (key === 'query') $('search').value = '';
    else if (key.startsWith('detail:')) delete f.details[key.slice(7)];
    else if (['city', 'model'].includes(key)) f[key] = '';
  }
  if (source === 'home') renderHomeFeed();
  else renderCatalog();
}
/* аудит 119, п. 813: сначала выбор запишут его обработчики (категория, подкатегория, марка, «Сбросить»), потом считаем */
for (const event of ['input', 'change', 'click'])
  document.addEventListener(event, e => {
    const source = e.target.closest?.('#homeFiltersV231') ? 'home' : e.target.closest?.('#catalogFilterOverlayV2321') ? 'catalog' : '';
    if (!source) return;
    if (event !== 'click') filterTypedV54 = event === 'input' && e.target.type === 'number' ? Date.now() : 0;
    setTimeout(() => updateFilterPreviewV54(source));
  });
