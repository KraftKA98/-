/* ГИММИ 164 (новый аудит, п. 449): напечатанная фраза желания разбирается тем же разбором, что и сказанная голосом
   (voice-parse-v151.js). Файл загружается по требованию сразу после разбора (wish-voice-v151.js → parser()).
   • parseWishV72 — чем строка «Хочу» и openRequest разбирают фразу: теперь это полный разбор. Прежний короткий
     (core-v72.js) остаётся запасным, пока этот файл не загрузился или если фраза не разобралась.
   • gimmiPhrase.form(form, prefill) — форма нового желания: раздел ставится по названию сразу, без кнопки
     «Выбрать категорию»; понятое из фразы (состояние, срок, количество, размер, память…) попадает в свои поля, а под
     названием стоит строка «Из фразы» с метками — нажатие на метку ведёт к полю, где это можно поправить.
   Заполняются только пустые поля: то, что человек уже ввёл или вернул из черновика, не переписывается.
   Разбор идёт на устройстве, фраза никуда не отправляется. */
(root => {
  'use strict';
  if (root.gimmiPhrase || typeof root.parseWishSpeechV151 !== 'function') return;
  const spare = root.parseWishV72; // короткий разбор из core-v72.js
  let last = null;
  const full = text => {
    text = String(text || '').trim();
    if (!last || last[0] !== text) {
      const p = root.parseWishSpeechV151(text);
      /* Разбор вернул те же слова, но переставил их или добавил запятую («Смартфон iPhone 15 256 ГБ чёрный» →
         «…256 ГБ, чёрный»): во фразе одно название — оставляем его таким, как напечатали. Регистр («iPhone») — от разбора. */
      const bag = s => s.toLowerCase().replace(/ё/g, 'е').split(/[\s,]+/).filter(Boolean).sort().join(' ');
      if (p.title && p.title.toLowerCase() !== text.toLowerCase() && bag(p.title) === bag(text)) p.title = text[0].toUpperCase() + text.slice(1);
      last = [text, p];
    }
    return last[1];
  };
  const dateRu = iso => new Date(iso + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const days = n => [7, 14, 30, 90].find(d => d >= n) || 90;

  /* Фраза → то, чем открывается форма. Название короче четырёх знаков форма не примет — тогда оставляем фразу как есть. */
  function parse(text) {
    const source = String(text || '').trim(),
      p = full(source);
    if (!p.title || p.title.length < 4) return spare ? spare(source) : { title: source };
    const out = { title: p.title },
      more = [];
    if (p.budget) out.budget = p.budget;
    if (p.city) out.city = p.city;
    if (p.category) out.category = p.category;
    if (p.quantity > 1) out.quantity = p.quantity;
    if (p.deadlineDays) out.valid_for_days = days(p.deadlineDays);
    if (p.condition) more.push(p.condition === 'Не имеет значения' ? 'новое или б/у' : p.condition.toLowerCase());
    if (p.deadlineDate) more.push('нужно до ' + dateRu(p.deadlineDate));
    if (more.length) out.more = more; // строка «Распознали» под полем на главной
    return out;
  }
  /* Модель для поля «Модель». Разбор отдаёт в model всё название товара («Телевизор LG», «Смартфон iPhone 15 33829»),
     а по этому полю сайт ищет похожие желания: мусор в нём прячет совпадения. Берём то, что стоит после марки (или с
     первого латинского слова), без длинных чисел; годится только то, что похоже на модель: с цифрой, латиницей или с
     заглавной буквы («Веста»), а не «двухкамерный». */
  /* Четыре отдельные цифры после уже названной модели телефона/планшета —
     чаще цена или год. Не применяем к компьютерам и моделям без номера до них. */
  function phoneTail(p) {
    const model = String(p.model || '');
    if (!['Телефоны и аксессуары', 'Планшеты и электронные книги'].includes(p.category)) return { model };
    const hit = model.match(/^(.+\d.*?)\s+(\d{4})$/);
    if (!hit) return { model };
    const n = Number(hit[2]);
    return { model: hit[1], ...(n >= 1990 && n <= new Date().getFullYear() + 1 ? { year: hit[2] } : { budgetHint: n }) };
  }
  function modelOf(p) {
    const brand = String(p.brand || ''),
      all = phoneTail(p).model,
      at = brand ? all.toLowerCase().indexOf(brand.toLowerCase()) : -1,
      rest = (at >= 0 ? all.slice(at + brand.length) : all.replace(/^(?:[а-яё-]+\s+)+/i, ''))
        .split(/\s+/)
        .filter(w => w && !/^\d{5,}$/.test(w))
        .join(' ');
    return /[a-z0-9]/i.test(rest) || /^[А-ЯЁ]/.test(rest) ? rest.slice(0, 120) : '';
  }
  root.parseWishV72 = parse;
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = { parse, modelOf, phoneTail };
    return;
  }

  const core = root.gimmiCore,
    fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  /* Поле заполняется, только если оно есть, свободно и такое значение ему подходит. */
  function put(form, name, value) {
    const el = form.elements[name];
    if (!el || el.disabled || el.value || value == null || value === '') return false;
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === String(value))) return false;
    el.value = String(value);
    fire(el, 'input');
    fire(el, 'change');
    return true;
  }
  const has = (form, name) => !!form.elements[name]?.value;

  /* Понятое из фразы — в поля формы. То, для чего своего поля нет, дописывается строкой в «Дополнительные пожелания». */
  function fill(form, p) {
    const extra = [],
      specs = [],
      phone = typeof isPhoneModelCategory === 'function' && isPhoneModelCategory(p.category);
    if (p.condition && !has(form, 'detail_condition') && !put(form, 'detail_condition', p.condition))
      extra.push('Состояние: ' + p.condition.toLowerCase());
    if (p.deadlineDate && !has(form, 'detail_deadline') && !put(form, 'detail_deadline', p.deadlineDate))
      extra.push('Нужно до ' + dateRu(p.deadlineDate));
    if (p.urgent) extra.push('Нужно срочно');
    if (p.brand) {
      put(form, 'detail_brand', p.brand);
      put(form, 'detail_model', modelOf(p));
    }
    if (p.storage && !(phone && (has(form, 'detail_storage') || put(form, 'detail_storage', p.storage)))) specs.push(p.storage);
    if (p.ram) specs.push('ОЗУ ' + p.ram);
    if (p.color) specs.push('цвет ' + p.color);
    if (p.diagonal) specs.push('диагональ ' + p.diagonal);
    if (p.tire) specs.push(p.tire);
    if (p.size && !has(form, 'detail_size') && !put(form, 'detail_size', p.size)) specs.push('размер ' + p.size);
    const year = p.year || phoneTail(p).year;
    if (year && !has(form, 'detail_year') && !put(form, 'detail_year', year)) specs.push('год выпуска от ' + year);
    if (p.mileage && !has(form, 'detail_mileage') && !put(form, 'detail_mileage', p.mileage))
      specs.push('пробег до ' + p.mileage + ' км');
    const line = [...new Set(specs)].join(', ').slice(0, 120);
    if (line && !has(form, 'detail_specs') && !put(form, 'detail_specs', line)) extra.push('Характеристики: ' + line);
    if (p.budgetMin) extra.push('Рассматриваю варианты от ' + core.rub(p.budgetMin));
    const desc = form.elements.description,
      lines = desc ? extra.filter(x => !desc.value.includes(x)) : [];
    if (lines.length) {
      desc.value = [desc.value.trim(), lines.join('\n')].filter(Boolean).join('\n').slice(0, 2000);
      fire(desc, 'input');
    }
  }

  /* Строка «Из фразы» под названием: метки показывают то, что сейчас стоит в полях, и ведут к ним. */
  function chips(form, p) {
    const row = document.createElement('div');
    row.className = 'phrase-v164';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Понято из фразы — нажми, чтобы поправить');
    const value = name => String(form.elements[name]?.value || '').trim();
    const paint = () => {
      if (!row.isConnected) return;
      const condition = value('detail_condition') || (form.elements.detail_condition ? '' : p.condition),
        until = value('detail_deadline') || (form.elements.detail_deadline ? '' : p.deadlineDate),
        items = [];
      if (condition) items.push([form.elements.detail_condition ? 'detail_condition' : 'description', condition === 'Не имеет значения' ? 'новое или б/у' : condition.toLowerCase()]);
      if (Number(value('budget')) > 0) items.push(['budget', 'до ' + core.rub(Number(value('budget')))]);
      else if (!p.budget && phoneTail(p).budgetHint) items.push(['budget', 'Бюджет до ' + core.rub(phoneTail(p).budgetHint) + '?', phoneTail(p).budgetHint]);
      if (value('city')) items.push(['city', value('city')]);
      if (/^\d{4}-\d\d-\d\d$/.test(until || ''))
        items.push([form.elements.detail_deadline ? 'detail_deadline' : 'description', 'нужно до ' + dateRu(until)]);
      if (Number(value('quantity')) > 1) items.push(['quantity', value('quantity') + ' шт.']);
      const html = items.length
        ? '<span class="small muted">Из фразы:</span>' +
          items.map(([field, text, amount]) => core.html`<button type="button" class="chip" data-action="phrase-edit" data-field="${field}" data-amount="${amount || ''}" aria-label="${text} — изменить">${text}</button>`).join('')
        : '';
      if (row.dataset.was !== html) {
        row.dataset.was = html;
        row.innerHTML = html;
      }
      row.hidden = !items.length;
    };
    form.elements.title.closest('label').after(row);
    form.addEventListener('input', paint);
    form.addEventListener('change', paint);
    paint();
  }
  core.actions.on('phrase-edit', button => {
    const form = button.closest('form');
    if (!form) return;
    if (button.dataset.field === 'budget' && Number(button.dataset.amount) > 0) put(form, 'budget', Number(button.dataset.amount));
    if (typeof focusWishFieldV53 === 'function') focusWishFieldV53(form, button.dataset.field);
  });
  core.style(
    'phrase-v164',
    '.phrase-v164{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:-4px 0 14px}.phrase-v164[hidden]{display:none}.phrase-v164 .chip{cursor:pointer}.phrase-cat-v164{margin:8px 0 0}',
    'components'
  );

  /* Раздел по названию. Свой выбор человека не трогаем: меняем только пустой раздел и тот, что поставили сами. */
  function category(form, guessed) {
    const title = form.elements.title;
    let auto = guessed || '', // раздел, с которым форму открыл запасной разбор, — тоже подобранный, а не выбранный
      mine = false,
      timer = 0;
    const note = document.createElement('p');
    note.className = 'small muted phrase-cat-v164';
    note.setAttribute('role', 'status');
    note.hidden = true;
    form.querySelector('.category-picker')?.parentElement.append(note);
    const set = found => {
      const now = form.elements.category?.value || '';
      if (!found || found === now || (now && now !== auto)) return;
      mine = true;
      try {
        if (!setWishCategory(form, found)) return;
        auto = found;
        fire(form.elements.category, 'change');
      } finally {
        mine = false;
      }
      note.textContent = 'Раздел подобран по названию — его можно изменить.';
      note.hidden = false;
    };
    const guess = () => {
      const text = title.value.trim();
      if (form.isConnected && text.length >= 4) set(root.guessWishCategoryV151(text));
    };
    title.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(guess, 350);
    });
    form.addEventListener('change', e => {
      if (mine || !e.target.closest?.('.category-picker')) return;
      auto = ''; // человек выбрал раздел сам
      note.hidden = true;
    });
    guess();
    return set;
  }

  function form(form, prefill) {
    if (!form?.isConnected || form.dataset.phraseV164 || !form.elements.title || !form.elements.category) return;
    form.dataset.phraseV164 = '1';
    const said = String(prefill?.said || '').trim(),
      p = said ? full(said) : null,
      set = category(form, said && prefill.category);
    if (!p?.title) return;
    /* Форму мог открыть запасной разбор (этот файл ещё загружался): дополняем то, что он не понял. */
    const title = form.elements.title,
      city = form.elements.city,
      home = typeof profile !== 'undefined' && profile?.city; // город из профиля форма подставляет сама
    if (p.title.length >= 4 && title.value.trim() === String(prefill.title || '').trim() && title.value !== p.title) {
      title.value = p.title;
      fire(title, 'input');
    }
    set(p.category);
    put(form, 'budget', p.budget);
    if (p.city && city && city.value !== p.city && city.value === String(prefill.city || home || '')) {
      city.value = p.city;
      fire(city, 'input');
    }
    const amount = form.elements.quantity,
      term = form.elements.valid_for_days;
    if (p.quantity > 1 && amount && !amount.readOnly && Number(amount.value || 1) === 1) {
      amount.value = p.quantity;
      fire(amount, 'input');
    }
    if (p.deadlineDays && term && term.value === '30' && !prefill.valid_for_days) {
      term.value = String(days(p.deadlineDays));
      fire(term, 'change');
    }
    fill(form, p);
    chips(form, p);
  }
  root.gimmiPhrase = { parse, form };
  document.getElementById('wishInputV64')?.dispatchEvent(new Event('input')); // строка «Распознали» на главной — уже по полному разбору
})(typeof window !== 'undefined' ? window : globalThis);
