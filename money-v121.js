/* Гимми v121 — единый разбор денежных сумм.
   Поля цены и бюджета принимают привычную запись: 40000, 40 000 (в том числе с неразрывным и узким пробелом),
   40000 ₽, 40 000 руб., а там, где допустимы копейки, — 40000,50 и 40000.50.
   Отрицательные, неоднозначные и нераспознаваемые значения отклоняются с объяснением — сумма молча не меняется.
   Диапазон и точность каждого поля берутся из его прежних атрибутов (min, max, step). Сервер проверяет значение независимо.
   Под полем показывается однозначная итоговая сумма. Расчёты — в целых копейках, без дробной арифметики. */
(() => {
  'use strict';
  const GROUP = '[\\u0020\\u00A0\\u202F\\u2009\\u2007]';          // пробел, неразрывный, узкий неразрывный, тонкий, цифровой
  const CURRENCY = new RegExp('(?:' + GROUP + ')*(?:₽|руб(?:лей|ля|ль)?\\.?|р\\.?|rub\\.?)$', 'i');
  const SPACE = new RegExp(GROUP, 'g'), SPLIT = new RegExp(GROUP + '+');
  const NBSP = ' ';
  const bad = error => ({ ok: false, empty: false, error });

  /* Текст атрибута (min/max) → копейки. Атрибуты пишет код сайта, поэтому допускается обычная запись числа. */
  function attrMinor(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number * 100) : null;
  }
  /* Копейки → «40 000 ₽» или «40 000,50 ₽». */
  function format(minor) {
    if (minor === null || minor === undefined || !Number.isFinite(Number(minor))) return '';
    const value = Math.round(Number(minor)), rub = Math.trunc(value / 100), kop = Math.abs(value % 100);
    return String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) + (kop ? ',' + String(kop).padStart(2, '0') : '') + NBSP + '₽';
  }
  /* Разбор суммы. decimals: 0 — только рубли, 2 — допустимы копейки. min/max — в копейках или null. */
  function parse(raw, { decimals = 0, min = null, max = null, required = false, words = false } = {}) {
    let text = String(raw ?? '').replace(/[−‒–—]/g, '-').replace(/^[\s    ]+|[\s    ]+$/g, '');
    if (!text) return required ? { ok: false, empty: true, error: 'Укажи сумму' } : { ok: true, empty: true, value: '', minor: null, text: '' };
    text = text.replace(CURRENCY, '').replace(/^₽/, '').replace(/^[\s    ]+|[\s    ]+$/g, '');
    if (!text) return bad('Укажи сумму цифрами, например 40 000');
    if (text.startsWith('-')) return bad('Сумма не может быть отрицательной');
    if (text.startsWith('+')) return bad('Убери знак «+» перед суммой');
    /* Новый аудит, п. 449: в поле бюджета (words) понятны «15к», «15 тыс», «1,5 млн» — итог виден под полем: «Сумма: 15 000 ₽». */
    const short = words && text.match(/^(.*\d)\s*(?:[кk]|т\.?|ты[сщ][а-я]*\.?|(м)(?:лн|иллион[а-я]*)\.?)$/i);
    if (short) text = short[1];
    if (!new RegExp('^(?:[0-9.,]|' + GROUP + ')+$').test(text)) return bad('Сумму нужно указать цифрами, например 40 000');
    const marks = text.match(/[.,]/g) || [];
    if (marks.length > 1) return bad('Лишний разделитель: оставь одну запятую перед копейками, а тысячи отделяй пробелом');
    let whole = text, cents = '';
    if (marks.length === 1) {
      [whole, cents] = text.split(/[.,]/);
      whole = whole.replace(/[\s    ]+$/, '');
      if (!whole) return bad('Перед запятой нужна сумма в рублях');
      if (!/^\d+$/.test(cents)) return bad('После запятой укажи копейки — одну или две цифры');
      if (cents.length === 3 && /^\d{1,3}$/.test(whole)) return bad(`Непонятно: это ${format(Number(whole + cents) * 100)} или ${whole},${cents}? Напиши тысячи без точки и запятой: ${whole}${NBSP}${cents}`);
      if (cents.length > 2) return bad('Копейки — не больше двух цифр после запятой');
    }
    let digits = whole;
    if (SPACE.test(whole)) {
      SPACE.lastIndex = 0;
      const groups = whole.split(SPLIT);
      if (!/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some(part => !/^\d{3}$/.test(part))) return bad('Проверь пробелы: тысячи отделяются по три цифры, например 40 000');
      digits = groups.join('');
    }
    SPACE.lastIndex = 0;
    if (!/^\d+$/.test(digits)) return bad('Сумму нужно указать цифрами, например 40 000');
    digits = digits.replace(/^0+(?=\d)/, '');
    if (digits.length > 12) return bad('Слишком большая сумма');
    let kop = Number((cents + '00').slice(0, 2));
    const minor = (Number(digits) * 100 + kop) * (short ? short[2] ? 1e6 : 1e3 : 1);
    if (short) { digits = String(minor / 100); kop = 0; }
    const value = kop ? `${digits}.${String(kop).padStart(2, '0')}` : digits;
    const out = error => ({ ok: false, empty: false, error, value, minor });   // запись понятна, но сумма не подходит полю
    if (!decimals && kop) return out('В этом поле сумма указывается без копеек — целыми рублями');
    if (min !== null && minor < min) return out(minor === 0 ? 'Сумма должна быть больше нуля' : `Сумма — не меньше ${format(min)}`);
    if (max !== null && minor > max) return out(`Сумма — не больше ${format(max)}`);
    return { ok: true, empty: false, value, minor, text: format(minor) };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { parse, format, attrMinor };
  if (typeof document === 'undefined') return;

  /* ---------- Какие поля считаются денежными ---------- */
  const NAMES = new Set(['budget', 'price', 'wanted_price', 'offer_shipping_cost', 'amount', 'threshold', 'min_budget', 'max_budget']);
  const TEXT_FIELDS = { individual_cost: { min: 0, max: 100000000, decimals: 2 }, group_cost: { min: 0, max: 1000000000, decimals: 2 } };   // доставка совместной покупки: уже текстовые поля
  const PASTE_ONLY = new Set(['homeMinV231', 'homeMaxV231', 'catalogMinV2321', 'catalogMaxV2321']);                                        // фильтры цены: остаются числовыми, понимают вставку
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const typed = input => native.get.call(input);                                                                                           // то, что человек видит в поле
  function moneyField(input) {
    if (!(input instanceof HTMLInputElement)) return false;
    if (input.dataset.moneyV121) return true;
    const name = input.name || '';
    if (TEXT_FIELDS[name] && input.type === 'text' && input.getAttribute('inputmode') === 'decimal') return true;
    if (input.type !== 'number' || PASTE_ONLY.has(input.id)) return false;
    if (NAMES.has(name) || name.startsWith('price_')) return true;
    if (name === 'step' && input.getAttribute('step') === '0.01' && input.getAttribute('min') === '0.01') return true;                    // минимальный шаг торгов
    if ((name === 'min' || name === 'max') && input.getAttribute('inputmode') === 'decimal') return true;                                  // диапазон бюджета в подписке продавца
    return false;
  }
  const WORDS = new Set(['budget', 'wanted_price']); // «2 тыс» — бюджет желания и цена группы (п. 449; аудит 116, п. 678)
  function options(input) {
    const fixed = TEXT_FIELDS[input.name] && !input.hasAttribute('min') ? TEXT_FIELDS[input.name] : null;
    if (fixed) return { decimals: fixed.decimals, min: fixed.min, max: fixed.max, required: input.required };
    return { decimals: /\./.test(input.getAttribute('step') || '') ? 2 : 0, min: attrMinor(input.getAttribute('min')), max: attrMinor(input.getAttribute('max')), required: input.required, words: WORDS.has(input.name) };
  }
  let serial = 0;
  function hintOf(input) {
    let hint = input.dataset.moneyHintV121 ? document.getElementById(input.dataset.moneyHintV121) : null;
    if (hint?.isConnected && hint.parentElement === input.parentElement) return hint;
    hint?.remove();
    hint = document.createElement('span');
    hint.className = 'money-hint-v121'; hint.id = 'moneyHintV121-' + (++serial); hint.setAttribute('role', 'status');
    input.dataset.moneyHintV121 = hint.id;
    const described = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && !id.startsWith('moneyHintV121-'));
    input.setAttribute('aria-describedby', [...described, hint.id].join(' '));
    input.insertAdjacentElement('afterend', hint);
    return hint;
  }
  /* Поле становится текстовым: в нём можно набрать и вставить «40 000 ₽». Набранное не переписывается.
     Остальной код сайта читает из поля уже распознанное число («40000» или «40000.50»), а при непонятной записи — пусто,
     как это было у числового поля. Так сумма не может молча превратиться в другую. */
  function upgrade(input) {
    if (input.dataset.moneyV121) return;
    input.dataset.moneyV121 = '1';
    if (input.type === 'number') {
      const value = typed(input);
      input.type = 'text';
      if (value && typed(input) !== value) native.set.call(input, value);
    }
    input.setAttribute('inputmode', options(input).decimals ? 'decimal' : 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('maxlength', '24');
    Object.defineProperty(input, 'value', {
      configurable: true, enumerable: true,
      get() { const result = parse(typed(this), { decimals: 2, words: WORDS.has(this.name) }); return result.value ?? ''; },
      set(next) { native.set.call(this, next === null || next === undefined ? '' : String(next)); check(this); }
    });
    check(input);
  }
  /* Проверка поля: подсказка с итоговой суммой или причина отказа. Набранный текст не меняется. */
  function check(input) {
    const result = parse(typed(input), options(input)), hint = hintOf(input);
    if (input.disabled) { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); hint.textContent = ''; hint.classList.remove('bad'); return result; }
    const wrong = !result.ok && !result.empty;
    input.setCustomValidity(wrong ? result.error : '');
    /* Если под полем уже есть общая строка ошибки формы, причина показывается в ней — без повтора. */
    const shared = input.dataset.errorV54 ? document.getElementById(input.dataset.errorV54) : null;
    if (wrong || (shared?.textContent && input.validity.valueMissing)) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (shared && !result.empty) { const note = wrong ? result.error : ''; if (shared.textContent !== note) shared.textContent = note; }
    hint.classList.toggle('bad', wrong && !shared);
    const text = wrong ? (shared ? '' : result.error) : result.empty ? '' : 'Сумма: ' + result.text;
    if (hint.textContent !== text) hint.textContent = text;
    return result;
  }
  const fields = (root = document) => [...root.querySelectorAll('input[data-money-v121]')];
  const wrongField = root => fields(root).find(input => { if (input.disabled) return false; const result = check(input); return !result.ok && !result.empty; }) || null;
  function report(form, input) {
    try {
      if (typeof focusWishFieldV53 === 'function' && form?.elements?.title && form.elements.city && input.name) focusWishFieldV53(form, input.name);
      for (let fold = input.closest('details'); fold; fold = fold.parentElement?.closest('details')) fold.open = true;
      input.focus(); input.scrollIntoView({ block: 'center' });
      if (typeof toast === 'function' && !form?.wizardV59) toast(input.validationMessage || 'Проверь сумму');
    } catch { /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */ }
  }
  function scan(root = document) {
    for (const input of root.querySelectorAll?.('input') || []) if (!input.dataset.moneyV121 && moneyField(input)) upgrade(input);
  }

  document.addEventListener('input', event => { if (event.target?.dataset?.moneyV121) check(event.target); }, true);
  document.addEventListener('change', event => { if (event.target?.dataset?.moneyV121) check(event.target); }, true);
  /* Данные формы: в них попадает распознанное число, а не набранный текст. */
  const formDataEvents = typeof FormDataEvent === 'function';
  document.addEventListener('formdata', event => {
    const form = event.target; if (!(form instanceof HTMLFormElement)) return;
    for (const input of fields(form)) if (input.name && !input.disabled && event.formData.has(input.name)) event.formData.set(input.name, input.value);
  }, true);
  /* Старые браузеры без события formdata: распознанная сумма записывается в поле перед нажатием кнопки. */
  const settle = root => { for (const input of fields(root)) { const value = input.value; if (value && typed(input) !== value) native.set.call(input, value); } };
  /* Нераспознанная сумма не отправляется: главная кнопка формы объясняет, что исправить. */
  document.addEventListener('click', event => {
    const button = event.target?.closest?.('button, input[type=button], input[type=submit]');
    if (!button || button.disabled) return;
    const form = button.form || button.closest('form'); if (!form) return;
    if (button.type !== 'submit') {
      const main = button.matches('[data-main-action-v51], .btn:not(.ghost):not(.warn):not(.tab):not(.chip)') && !/^\s*(назад|отмена|отменить|закрыть|вернуться)/i.test(button.textContent || '');
      if (main) {
        const input = wrongField(form);
        if (input) { event.preventDefault(); event.stopImmediatePropagation(); report(form, input); return; }
      }
    }
    if (!formDataEvents) settle(form);
  }, true);
  document.addEventListener('submit', event => {
    const form = event.target; if (!(form instanceof HTMLFormElement)) return;
    const input = wrongField(form);
    if (input) { event.preventDefault(); event.stopImmediatePropagation(); report(form, input); return; }
    if (!formDataEvents) settle(form);
  }, true);
  /* Фильтры цены остаются числовыми полями; вставка «40 000 ₽» в них распознаётся тем же разбором. */
  document.addEventListener('paste', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !PASTE_ONLY.has(input.id)) return;
    const result = parse(event.clipboardData?.getData('text') ?? '', { decimals: 0, min: 0, max: null });
    if (!result.ok || result.empty) return;
    event.preventDefault();
    input.value = result.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);

  let queued = false;
  const queue = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; scan(); }); };
  /* Новые формы подхватываются сразу; изменение ограничений поля (шаг и максимум во время торгов) сразу отражается в подсказке. */
  gimmiCore.dom.on((records, seek) => {
    if (seek('input').length) queue();
    for (const record of records) {
      if (record.type === 'childList') continue;
      const input = record.target;
      if (input?.dataset?.moneyV121) check(input); else if (record.attributeName === 'type') queue();
    }
  }, { attributes: ['type', 'step', 'min', 'max', 'disabled', 'required', 'data-error-v54'], match: 'input' });   // data-error-v54: под полем появилась общая строка ошибки формы — причина остаётся только в ней
  scan();
  window.gimiMoneyV121 = { parse, format, check, scan, typed };
})();
