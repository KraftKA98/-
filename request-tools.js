// Extra request details use the existing description field, so existing clients
// and server-side matching continue to read the same request shape.
/* Аудит 116, п. 701: что важно на фото-примере — такая же строка описания, поле стоит под снимками (request-editor.js). */
const wishPhotoField = ['photo', 'Важно на фото', 'text'];
function requestFieldDefinitions(category) {
  const group = categoryGroup(category)?.[1];
  if (group === 'Недвижимость')
    return [
      ['intent', 'Что нужно', 'select', ['Купить', 'Снять на длительный срок', 'Снять посуточно']],
      ['property', 'Тип объекта', 'text'],
      ['district', 'Район или ориентир', 'text'],
      ['area', 'Площадь от, м²', 'number'],
      ['rooms', 'Количество комнат', 'text'],
      ['deadline', 'Желаемый срок', 'date']
    ];
  if (group === 'Работа')
    return [
      ['role', 'Твоя цель', 'select', ['Ищу работу', 'Ищу сотрудника']],
      ['schedule', 'График', 'select', ['Полный день', 'По сменам', 'Гибкий график', 'Удалённо', 'Подработка']],
      ['position', 'Должность или специализация', 'text'],
      ['deadline', 'Желаемый срок', 'date']
    ];
  if (group === 'Услуги')
    return [
      ['task', 'Что нужно сделать', 'text'],
      ['scope', 'Объём работы', 'text'],
      ['location', 'Где выполнить', 'text'],
      ['deadline', 'Желаемый срок', 'date']
    ];
  const fields = [
    ['condition', 'Состояние', 'select', ['Новое', 'Б/у', 'Не имеет значения']],
    ['delivery', 'Получение', 'select', ['Самовывоз', 'Доставка', 'Любой вариант']]
  ];
  if (
    ['Электроника', 'Компьютеры', 'Авто', 'Бытовая техника', 'Инструменты', 'Сад', 'Бизнес и оборудование'].includes(
      group
    )
  )
    fields.unshift(['model', 'Модель', 'text']);
  if (group === 'Электроника' || group === 'Компьютеры')
    fields.push(['specs', 'Память и важные характеристики', 'text']);
  if (['Одежда', 'Детские товары'].includes(group)) fields.push(['size', 'Размер', 'text']);
  if (group === 'Авто') fields.push(['year', 'Год выпуска от', 'number'], ['mileage', 'Пробег до, км', 'number']);
  /* п. 700: размеры — числом в сантиметрах; рамку рисует size-frame-v164.js. */
  if (group === 'Мебель') fields.unshift(['width', 'Ширина', 'cm'], ['height', 'Высота', 'cm']);
  fields.push(['deadline', 'Желаемый срок', 'date']);
  if (isCarModelCategory(category))
    return [
      ['model', 'Модель', 'text'],
      ['generation', 'Поколение', 'text'],
      ['year', 'Год выпуска от', 'number'],
      ['mileage', 'Пробег до, км', 'number'],
      ['engine', 'Двигатель', 'text'],
      [
        'gearbox',
        'Коробка передач',
        'select',
        ['Механическая', 'Автоматическая', 'Робот', 'Вариатор', 'Не имеет значения']
      ],
      ...fields.filter(field => !['model', 'year', 'mileage'].includes(field[0]))
    ];
  if (isPhoneModelCategory(category)) {
    fields.splice(1, 0, ['storage', 'Встроенная память', 'text'], ['color', 'Цвет', 'text']);
    for (const field of fields) if (field[0] === 'specs') field[1] = 'Другие характеристики';
  }
  return fields;
}
function requestDetailFieldMarkup([key, label, type, options], category) {
  if (type === 'cm') // options — поле продавца: размер вещи, без «не больше / ровно»
    return `<div class="size-v164"><label class="fieldset"><span class="fieldlabel">${label}, см</span><input class="field" name="detail_${key}" type="number" inputmode="numeric" min="1" max="1000" step="1"></label>${options ? '' : `<select class="field" name="detail_${key}_as" aria-label="${label}: не больше или ровно"><option>не больше</option><option>ровно</option></select>`}</div>${options || key !== 'height' ? '' : '<button type="button" class="g-link" data-action="size-frame">Показать рамкой рядом с человеком</button>'}`;
  return `<label class="fieldset is-block"><span class="fieldlabel">${esc(label)}</span>${type === 'select' ? `<select class="field" name="detail_${key}"><option value="">Не указано</option>${options.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>` : `<input class="field" name="detail_${key}" type="${type}" ${modelFieldAttributes(key, category)} ${type === 'number' ? 'min="0" max="1000000000" step="1"' : type === 'text' ? 'maxlength="120"' : ''}>`}</label>`;
}
function requestDetailsMarkup(category, brand = '') {
  if (!category) return '<p class="small muted">Выбери категорию — появятся подсказки для твоего желания.</p>';
  return (
    '<p class="small muted">Уточни важное, чтобы получать подходящие предложения. Эти поля необязательные.</p>' +
    `<div data-request-brand>${brandFieldMarkup(category, brand)}</div>` +
    requestFieldDefinitions(category)
      .map(field => requestDetailFieldMarkup(field, category))
      .join('')
  );
}
function refreshRequestFields(picker) {
  const form = picker.closest('form');
  if (!form?.querySelector('[data-request-details]')) return;
  const category = picker.querySelector('[name="category"]').value;
  const details = form.querySelector('[data-request-details]');
  // Retain values shared by subcategories in the same main section.
  const group = categoryGroup(category)?.[1] || '';
  const previousCategory = details.querySelector('[name="detail_brand"]')?.dataset.category || '';
  const signature = JSON.stringify(requestFieldDefinitions(category));
  if (details.dataset.group !== group || details.dataset.fieldSignature !== signature) {
    const previous =
      details.dataset.group === group
        ? Object.fromEntries([...details.querySelectorAll('[name^="detail_"]')].map(field => [field.name, field.value]))
        : {};
    const sameKind = modelCategoryKind(previousCategory) === modelCategoryKind(category);
    details.innerHTML = requestDetailsMarkup(category);
    details.dataset.group = group;
    details.dataset.fieldSignature = signature;
    for (const [name, value] of Object.entries(previous)) {
      if (!sameKind && ['detail_model', 'detail_generation', 'detail_storage'].includes(name)) continue;
      const field = details.querySelector(`[name="${name}"]`);
      if (field) field.value = value;
    }
  }
  const brandHost = details.querySelector('[data-request-brand]');
  if (brandHost) {
    const input = brandHost.querySelector('input');
    if (input?.dataset.category !== category) {
      const previous = input?.value || '',
        known = brandsForCategory('').includes(canonicalBrand(previous));
      const keep = !known || brandsForCategory(category).includes(canonicalBrand(previous));
      brandHost.innerHTML = brandFieldMarkup(category, keep ? previous : '');
    }
  }
  refreshRequestBudget(form);
}
function refreshRequestBudget(form) {
  const category = form.querySelector('[name="category"]').value;
  const group = categoryGroup(category)?.[1];
  const intent = form.querySelector('[name="detail_intent"]')?.value;
  const label =
    group === 'Работа'
      ? 'Зарплата в месяц, ₽'
      : group === 'Недвижимость' && intent === 'Снять на длительный срок'
        ? 'Бюджет в месяц до, ₽'
        : group === 'Недвижимость' && intent === 'Снять посуточно'
          ? 'Бюджет за сутки до, ₽'
          : 'Бюджет до, ₽';
  form.querySelector('[data-budget-label]').textContent = label;
  if (typeof updateQuantityFormV55 === 'function') updateQuantityFormV55(form);
}
const requestSize = value => {
  if (!/^\d{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 1000) throw Error('Размер — от 1 до 1000 см');
  return Number(value) + ' см';
};
function requestDescription(formData, category) {
  const lines = [];
  const brand = String(formData.get('detail_brand') || '').trim();
  if (brand && categoryHasBrand(category)) {
    if (brand.length > 80 || /[\r\n]/.test(brand)) throw Error('Проверь название бренда (до 80 символов)');
    lines.push('Бренд / марка: ' + canonicalBrand(brand));
  }
  for (const [key, label, type, options] of [...requestFieldDefinitions(category), wishPhotoField]) {
    const value = String(formData.get('detail_' + key) || '').trim();
    if (!value) continue;
    if (value.length > 120 || (type === 'select' && !options.includes(value))) throw Error('Проверь характеристики');
    if (key === 'year' && (Number(value) < 1886 || Number(value) > new Date().getFullYear() + 1))
      throw Error('Проверь год выпуска');
    if (type === 'number' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1000000000))
      throw Error('Проверь числовые характеристики');
    if (
      type === 'date' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value + 'T00:00:00Z')) ||
        new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value)
    )
      throw Error('Проверь дату');
    lines.push(`${label}: ${type === 'cm' ? `${formData.get(`detail_${key}_as`) === 'ровно' ? 'ровно' : 'не больше'} ${requestSize(value)}` : value}`);
  }
  const intent = String(formData.get('detail_intent') || '');
  if (categoryGroup(category)?.[1] === 'Работа') lines.push('Зарплата указана за месяц');
  else if (intent === 'Снять на длительный срок') lines.push('Бюджет указан за месяц');
  else if (intent === 'Снять посуточно') lines.push('Бюджет указан за сутки');
  const description = [lines.join('\n'), String(formData.get('description') || '').trim()].filter(Boolean).join('\n\n');
  if (description.length > 2000)
    throw Error('Сократи подробности: вместе с характеристиками допускается 2000 символов');
  return description;
}
function requestFormMarkup(prefill = {}) {
  const category = isKnownCategory(prefill.category) ? prefill.category : '';
  return `<form data-on-submit="createRequest(event)" data-on-change="refreshRequestBudget(this)">
    <label class="fieldset is-block"><span class="fieldlabel">Что ты ищешь?</span><input class="field" name="title" maxlength="120" minlength="4" required placeholder="Например, ноутбук для учёбы" value="${esc(prefill.title || '')}"></label>
    <div class="fieldset"><span class="fieldlabel">Категория</span>${categoryPicker(category)}</div>
    <div data-request-details data-group="${esc(categoryGroup(category)?.[1] || '')}">${requestDetailsMarkup(category, prefill.brand)}</div>
    ${typeof quantityFormV55 === 'function' ? quantityFormV55(prefill) : ''}<label class="fieldset is-block"><span class="fieldlabel" data-budget-label>Бюджет до, ₽</span><input class="field" type="number" min="1" max="1000000000" step="1" name="budget" required value="${esc(prefill.budget || '')}"></label>
    <label class="fieldset is-block"><span class="fieldlabel">Город</span><input class="field" name="city" minlength="2" maxlength="100" required value="${esc(prefill.city || profile?.city || '')}"></label>
    <label class="fieldset is-block"><span class="fieldlabel">Дополнительные пожелания</span><textarea class="field" name="description" maxlength="2000" placeholder="Что ещё важно?">${esc(prefill.description || '')}</textarea></label>
    ${!prefill.id && typeof requestLifetimeFieldMarkup === 'function' ? requestLifetimeFieldMarkup(prefill.valid_for_days || 30) : ''}${!prefill.id && window.gimmiTradeV157 ? window.gimmiTradeV157.newPart() : ''}${requestPhotoEditorMarkup()}<p class="small muted">Характеристики войдут в описание. Общая длина — до 2000 символов.</p>
    ${gimmiCore.pdNote()}<button class="btn block" type="submit">Опубликовать желание</button></form>`;
}
function createWishFromSearch(source) {
  const home = source === 'home';
  const title = $(home ? 'homeFeedSearch' : 'search')?.value.trim() || '';
  const category = home ? homeCategorySelectedV232 : catalogFilterV2321.category;
  const city = home ? $('homeCityV231')?.value.trim() : catalogFilterV2321.city;
  openRequest({
    title,
    category,
    city,
    brand: home ? homeBrandFilter : catalogFilterV2321.brand,
    details: { model: home ? homeModelFilter : catalogFilterV2321.model || '' }
  });
}
function resetEmptySearch(source) {
  if (source === 'home') {
    resetHomeFiltersV231();
    return;
  }
  clearCatalogSearchV57();
}
/* BIZ-002: «поиск не нашёл» и «желаний ещё нет» — разные случаи. Без фильтров пусто — зовём первого покупателя и записываем продавца. */
function emptyWishMarkup(source) {
  if (!filterChipsV54(source).length) {
    if (user && subscriptions.some(s => s.enabled))
      return `<div class="empty" data-empty-v164="seller"><h3>По твоим разделам пока пусто</h3><p>Появится желание — сообщим сразу.</p><div class="row empty-acts-v164"><button type="button" class="btn" data-action="empty-near">Посмотреть в соседних городах</button></div></div>`;
    return `<div class="empty" data-empty-v164="market"><h3>В твоём городе пока нет открытых желаний</h3><p>Создай первое — продавцы увидят его и предложат цену.</p>
      <div class="row empty-acts-v164"><button type="button" class="btn" data-action="empty-create">Создать первое желание</button><button type="button" class="btn ghost" data-icon="bell" data-action="empty-notify">Я продаю — сообщите о первом желании</button></div></div>`;
  }
  return `<div class="empty"><h3>Совпадений нет</h3><p>Расскажи, что ищешь, — продавцы смогут предложить варианты.</p><div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn" data-on-click="createWishFromSearch('${source}')">Создать из поиска</button><button class="btn ghost" data-on-click="resetEmptySearch('${source}')">Сбросить фильтры</button></div></div>`;
}
gimmiCore.actions.on('empty-create', () => wantV64());
gimmiCore.actions.on('empty-near', () => openSellerMatches());
gimmiCore.actions.on('empty-notify', () =>
  gimmiCore.lazy('seller-start-v158.js', () => window.gimmiSellerStartV158).then(m => m.open(), e => {
    gimmiCore.report('empty-notify', 'request-tools', e);
    openSubscriptionEditor();
  })
);
let comparisonRequestId = null,
  comparisonOfferIds = new Set();
function toggleOfferComparison(input) {
  if (input.checked && comparisonOfferIds.size >= 3) {
    input.checked = false;
    toast('Можно сравнить до трёх предложений');
    return;
  }
  input.checked ? comparisonOfferIds.add(input.value) : comparisonOfferIds.delete(input.value);
  const button = $('compareOffersButton');
  if (button) {
    button.disabled = comparisonOfferIds.size < 2;
    button.textContent = 'Сравнить (' + comparisonOfferIds.size + '/3)';
  }
}
function openOfferComparison() {
  return openDetailedOfferComparison();
}
