function directoryNormalize(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[’‘`]/g, "'")
    .replace(/[‐‑–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}
/* ГИММИ 157.5 (CL2-PERF-03): справочник городов (cities-data.js, ~73 КБ) больше не грузится на старте.
   Он подгружается при первом обращении к полю города и в простое после показа ленты; индекс строится один раз. */
let cityNameCounts = new Map(),
  citySearchIndex = null;
function citiesReadyV157() {
  return typeof russianCities !== 'undefined' && Array.isArray(russianCities);
}
function loadCitiesV157() {
  return citiesReadyV157() ? Promise.resolve(true) : lazyScriptV138('cities-data.js').then(() => citiesReadyV157());
}
function cityIndexV157() {
  if (citySearchIndex) return citySearchIndex;
  if (!citiesReadyV157()) return [];
  cityNameCounts = new Map();
  for (const [name] of russianCities) {
    const key = directoryNormalize(name);
    cityNameCounts.set(key, (cityNameCounts.get(key) || 0) + 1);
  }
  citySearchIndex = russianCities.map(([name, region, aliases]) => ({
    label: name,
    detail: region,
    value: cityNameCounts.get(directoryNormalize(name)) > 1 ? name + ' (' + region + ')' : name,
    nameKey: directoryNormalize(name),
    key: directoryNormalize([name, region, ...aliases].join(' '))
  }));
  return citySearchIndex;
}
/* ГИММИ 159 (AUDIT-017): на медленной сети или в экономии трафика справочник городов грузится только при вводе города. */
(() => {
  const idle = () => {
    if (gimmiCore.slowNet()) return;
    const go = () => loadCitiesV157().catch(() => {});
    typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 3000);
  };
  if (document.readyState === 'complete') setTimeout(idle, 4000);
  else addEventListener('load', () => setTimeout(idle, 4000), { once: true });
})();
function searchCities(query, limit = 30) {
  const key = directoryNormalize(query).replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim(),
    tokens = key.split(' ').filter(Boolean);
  return cityIndexV157()
    .filter(city => tokens.every(token => city.key.includes(token)))
    .sort(
      (a, b) =>
        (b.nameKey === key) - (a.nameKey === key) ||
        b.nameKey.startsWith(key) - a.nameKey.startsWith(key) ||
        a.label.localeCompare(b.label, 'ru')
    )
    .slice(0, limit);
}
const canonicalBrandIndex = new Map(brandsForCategory('').map(brand => [directoryNormalize(brand), brand]));
for (const [brand, aliases] of Object.entries(brandAliases))
  for (const alias of [brand, ...aliases]) canonicalBrandIndex.set(directoryNormalize(alias), brand);
function canonicalBrand(value) {
  return canonicalBrandIndex.get(directoryNormalize(value)) || value;
}
function searchBrands(query, category, limit = Infinity) {
  const key = directoryNormalize(query);
  return brandsForCategory(category)
    .filter(brand => [brand, ...(brandAliases[brand] || [])].some(alias => directoryNormalize(alias).includes(key)))
    .sort(
      (a, b) =>
        Number(directoryNormalize(b).startsWith(key)) - Number(directoryNormalize(a).startsWith(key)) ||
        a.localeCompare(b, 'ru')
    )
    .slice(0, limit)
    .map(brand => ({ label: brand, value: brand, detail: '' }));
}
function brandMatchesRequest(request, filter) {
  if (!directoryNormalize(filter)) return true;
  const canonical = canonicalBrand(filter),
    aliases = [canonical, ...(brandAliases[canonical] || [])].map(directoryNormalize);
  const structured = gimmiCore.wishAttrs(request).brand;
  if (structured) return aliases.some(alias => directoryNormalize(canonicalBrand(structured)) === alias);
  const text = directoryNormalize([request.title, request.description].join(' '));
  return aliases.some(alias => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^\\p{L}\\p{N}])' + escaped + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text);
  });
}
function cityMatchesRequest(city, filter) {
  return directoryNormalize(city).includes(directoryNormalize(filter));
}
function requestSearchMatches(request, query) {
  const key = directoryNormalize(query);
  if (!key) return true;
  const text = directoryNormalize([request.title, request.description, request.city, request.category].join(' '));
  if (text.includes(key)) return true;
  const canonical = canonicalBrand(query);
  return directoryNormalize(canonical) !== key && brandMatchesRequest(request, canonical);
}
let homeBrandFilter = '';
function updateBrandFilter(input, source) {
  if (source === 'home') {
    homeBrandFilter = input.value;
    homeModelFilter = '';
    renderHomeFeed();
  } else if (catalogDraftV2321) {
    catalogDraftV2321.brand = input.value;
    catalogDraftV2321.model = '';
  }
  const model = input.closest('#homeBrandField,#catalogBrandField')?.querySelector('[name=filterModel]');
  if (model) model.value = '';
}
function brandFieldMarkup(category, value = '', source = '') {
  if (!categoryHasBrand(category) && category) return '';
  const name = source ? 'filterBrand' : 'detail_brand';
  return `<label class="fieldset is-block"><span class="fieldlabel">Бренд / марка</span><input class="field" name="${name}" data-directory="brand" data-category="${categoryEscape(category)}" maxlength="80" placeholder="Начни вводить бренд" value="${categoryEscape(value)}" ${source ? `data-on-input="updateBrandFilter(this,'${source}')"` : ''}><span class="small muted">Можно выбрать из подсказок или указать свой бренд.</span></label>`;
}
function refreshBrandFilter(source) {
  const home = source === 'home',
    host = document.getElementById(home ? 'homeBrandField' : 'catalogBrandField');
  if (!host) return;
  const category = home ? homeCategorySelectedV232 : catalogDraftV2321?.category || '';
  const value = home ? homeBrandFilter : catalogDraftV2321?.brand || '';
  host.innerHTML =
    brandFieldMarkup(category, value, source) +
    modelFilterMarkup(category, value, home ? homeModelFilter : catalogDraftV2321?.model || '', source);
}
function directoryCategory(input) {
  return input.dataset.category || input.closest('form')?.querySelector('[name="category"]')?.value || '';
}
let directorySequence = 0;
/* Новый аудит, п. 497: список закрывается ПОСЛЕ нажатия, которое увело фокус, — иначе окно укорачивалось между
   «нажал» и «отпустил», кнопка уезжала из-под пальца и нажатие пропадало. */
let directoryPressed = false;
for (const type of ['pointerdown', 'pointerup', 'pointercancel'])
  document.addEventListener(type, () => (directoryPressed = type === 'pointerdown'), true);
function attachDirectory(input) {
  if (input.dataset.directoryReady) return;
  input.dataset.directoryReady = 'true';
  const kind = input.dataset.directory,
    city = kind === 'city',
    brand = kind === 'brand';
  const wrapper = document.createElement('div');
  wrapper.className = 'directory-picker';
  wrapper.dataset.kind = kind;
  input.before(wrapper);
  wrapper.append(input);
  const list = document.createElement('div');
  list.id = 'directory-options-' + ++directorySequence;
  list.className = 'directory-options';
  list.role = 'listbox';
  list.hidden = true;
  wrapper.append(list);
  const preview = document.createElement('div');
  preview.className = 'directory-selected';
  preview.hidden = true;
  wrapper.append(preview);
  function showSelection() {
    const badge = brand ? brandBadge(input.value, directoryCategory(input)) : '';
    preview.innerHTML = badge ? badge + '<span>' + categoryEscape(canonicalBrand(input.value)) + '</span>' : '';
    preview.hidden = !badge;
  }
  input.addEventListener('input', showSelection);
  showSelection();
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.autocomplete = 'off';
  if (!input.getAttribute('aria-label') && !input.id)
    input.setAttribute(
      'aria-label',
      city
        ? 'Город'
        : brand
          ? 'Бренд / марка'
          : kind === 'model'
            ? 'Модель'
            : kind === 'generation'
              ? 'Поколение'
              : 'Встроенная память'
    );
  let results = [],
    active = -1;
  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  /* Введено точное название из справочника: список больше не нужен, в поле — галочка. У марок и моделей список остаётся,
     пока есть варианты, начинающиеся так же («iPhone 15» и «iPhone 15 Pro»). */
  function settle() {
    const key = directoryNormalize(input.value),
      exact = !!key && results.some(r => directoryNormalize(r.value) === key),
      longer = !city && results.some(r => directoryNormalize(r.value) !== key && directoryNormalize(r.value).startsWith(key));
    wrapper.toggleAttribute('data-settled', exact);
    return exact && !longer;
  }
  function leave() {
    const end = () => document.activeElement !== input && close();
    if (directoryPressed) document.addEventListener('pointerup', () => setTimeout(end), { once: true });
    else setTimeout(end);
  }
  function highlight() {
    list.querySelectorAll('[role="option"]').forEach((option, i) => {
      option.setAttribute('aria-selected', String(i === active));
      if (i === active) {
        input.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      }
    });
  }
  function choose(index) {
    const chosen = results[index];
    if (!chosen) return;
    input.value = chosen.value;
    close();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  }
  let pendingDraw = 0;
  function draw(showAll = false, open = showAll) {
    const current = ++pendingDraw;
    if (city && !citiesReadyV157()) {
      list.hidden = false;
      results = [];
      active = -1;
      input.setAttribute('aria-expanded', 'true');
      list.innerHTML = '<div class="directory-hint" role="status">Загружаем справочник…</div>';
      loadCitiesV157()
        .then(ok => {
          if (!ok) throw Error();
          if (current === pendingDraw && input.isConnected && document.activeElement === input) draw(showAll, open);
        })
        .catch(() => {
          if (current === pendingDraw && input.isConnected && !list.hidden)
            list.innerHTML =
              '<div class="directory-hint" role="status">Справочник недоступен. Введи город вручную или открой список ещё раз.</div>';
        });
      return;
    }
    const modelKind = !city && modelCategoryKind(directoryCategory(input));
    if (modelKind && !modelsReadyV138(modelKind)) {
      const wait = lazyScriptV138(modelKind + '-model-data.js');
      if (!brand) {
        list.hidden = false;
        results = [];
        active = -1;
        input.setAttribute('aria-expanded', 'true');
        list.innerHTML = '<div class="directory-hint" role="status">Загружаем справочник…</div>';
        const activeDraw = () =>
          current === pendingDraw && input.isConnected && document.activeElement === input && !list.hidden;
        wait
          .then(() => {
            if (!modelsReadyV138(modelKind)) throw Error();
            if (activeDraw()) draw(showAll, open);
          })
          .catch(() => {
            if (activeDraw())
              list.innerHTML =
                '<div class="directory-hint" role="status">Справочник недоступен. Введи значение вручную или открой список ещё раз.</div>';
          });
        return;
      }
      wait.catch(() => {});
    }
    const query = showAll === true ? '' : input.value;
    results = city
      ? searchCities(query)
      : brand
        ? searchBrands(query, directoryCategory(input))
        : searchModelField(input, query);
    active = -1;
    if (settle() && !open) return close();
    const summary = !city
      ? `<div class="directory-summary" role="presentation">${brand ? (directoryNormalize(query) ? 'Найдено брендов' : 'Все бренды') : kind === 'model' ? 'Модели' : kind === 'generation' ? 'Поколения' : 'Варианты памяти'}: ${results.length} · можно прокручивать</div>`
      : '';
    list.innerHTML =
      summary +
      results
        .map(
          (result, i) =>
            `<div role="option" aria-selected="false" id="${list.id}-${i}" data-option="${i}" class="directory-option">${brand ? brandBadge(result.value, directoryCategory(input)) : ''}<div><strong>${categoryEscape(result.label)}</strong>${result.detail ? `<span>${categoryEscape(result.detail)}</span>` : ''}</div></div>`
        )
        .join('') +
      `<div class="directory-hint" role="presentation">${results.length ? (city && results.length === 30 ? 'Уточни название, чтобы сузить список.' : 'Выбери вариант из списка.') : 'Совпадений нет. Можно ввести название вручную.'}</div>`;
    list.scrollTop = 0;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    requestAnimationFrame(() => {
      if (document.activeElement === input && !list.hidden) list.scrollIntoView({ block: 'nearest' });
    });
  }
  input.addEventListener('focus', () => draw(!city));
  input.addEventListener('input', () => draw());
  if (!city) {
    const browse = document.createElement('button');
    browse.type = 'button';
    browse.className = 'directory-browse';
    browse.textContent = brand
      ? 'Все бренды'
      : kind === 'model'
        ? 'Все модели'
        : kind === 'generation'
          ? 'Все поколения'
          : 'Все варианты';
    browse.setAttribute('aria-controls', list.id);
    input.after(browse);
    browse.addEventListener('mousedown', event => event.preventDefault());
    browse.addEventListener('click', () => {
      input.focus();
      draw(true);
    });
  }
  if (brand) {
    syncModelControls(input);
    input.addEventListener('input', () => syncModelControls(input, true));
  }
  if (kind === 'model') {
    const brandInput = (input.closest('#homeBrandField,#catalogBrandField') || input.closest('form'))?.querySelector(
      '[name=filterBrand],[name=detail_brand]'
    );
    if (brandInput) syncModelControls(brandInput);
    input.addEventListener('input', () => syncModelDependents(input));
  }
  input.addEventListener('blur', leave);
  list.addEventListener('mousedown', e => e.preventDefault());
  list.addEventListener('click', e => {
    const option = e.target.closest('[data-option]');
    if (option) choose(Number(option.dataset.option));
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!list.hidden) {
        close();
        event.stopPropagation();
      }
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) draw(!city, true);
      if (results.length) {
        active =
          active < 0
            ? event.key === 'ArrowDown'
              ? 0
              : results.length - 1
            : (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        highlight();
      }
    } else if (event.key === 'Enter' && !list.hidden && active >= 0) {
      event.preventDefault();
      choose(active);
    } else if (event.key === 'Tab') close();
  });
}
function initializeDirectories(root = document) {
  const selector = 'input[name="city"],#homeCityV231,#catalogCityV2321,input[data-directory]';
  if (root.matches?.(selector)) {
    if (!root.dataset.directory) root.dataset.directory = 'city';
    attachDirectory(root);
  }
  root.querySelectorAll?.(selector).forEach(input => {
    if (!input.dataset.directory) input.dataset.directory = 'city';
    attachDirectory(input);
  });
}
document.addEventListener('DOMContentLoaded', () => {
  initializeDirectories();
  /* Аудит, п. 090: общая шина изменений страницы вместо своего наблюдателя. */
  gimmiCore.dom.on(records => {
    for (const record of records)
      for (const node of record.addedNodes) if (node.nodeType === 1) initializeDirectories(node);
  });
});
