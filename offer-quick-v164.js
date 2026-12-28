/* ГИММИ 164.3.118 (аудит 164.3.117, п. 777): три быстрых ответа продавца сразу под ценой — доставка, когда, гарантия.
   Отвечать не обязательно. Кнопки меняют обычные поля «Срок и условия», поэтому в предложение уходит то же, что и раньше;
   поправил поле вручную — кнопка это показывает. Прошлые ответы лежат на устройстве и подставляются одной кнопкой, сами — нет. */
(() => {
  'use strict';
  const H = gimmiCore.html,
    KEY = 'gimmi_offer_quick_v164_';
  const ROWS = [
    { key: 'ship', title: 'Доставка', need: offerGoodsCategory, options: [['free', 'Бесплатно'], ['paid', 'За деньги'], ['pickup', 'Самовывоз']] },
    { key: 'when', title: 'Когда', need: () => true, options: [['0', 'Сегодня'], ['1', 'Завтра'], ['7', 'За неделю']] },
    { key: 'sure', title: 'Гарантия', need: offerWarrantyCategory, options: [['yes', 'Есть'], ['no', 'Нет']] }
  ];
  const field = (form, name) => form.elements['offer_' + name];
  /* Что сейчас стоит в полях формы → какие кнопки нажаты. */
  function read(form) {
    const way = field(form, 'delivery')?.value,
      pay = field(form, 'shipping')?.value,
      sure = field(form, 'warranty')?.value;
    return {
      ship: way === 'Самовывоз' ? 'pickup' : !way || !pay ? '' : pay === 'Бесплатно' ? 'free' : 'paid',
      when: field(form, 'handover_days').value,
      sure: !sure ? '' : sure === 'Без гарантии' ? 'no' : 'yes'
    };
  }
  function set(form, name, value) {
    const el = field(form, name);
    if (!el || el.value === value) return;
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function answer(form, key, value) {
    if (key === 'ship') {
      set(form, 'delivery', !value ? '' : value === 'pickup' ? 'Самовывоз' : 'Доставка');
      if (value === 'free' || value === 'paid') set(form, 'shipping', value === 'free' ? 'Бесплатно' : 'По договорённости');
    } else if (key === 'when') set(form, 'handover_days', value);
    else set(form, 'warranty', !value ? '' : value === 'no' ? 'Без гарантии' : 'Продавца');
  }
  function paint(form) {
    const box = form.querySelector('.offer-quick-v164'),
      now = read(form);
    for (const b of box.querySelectorAll('[data-quick]')) {
      const [key, value] = b.dataset.quick.split(':');
      b.setAttribute('aria-pressed', String(now[key] === value));
    }
    const cost = box.querySelector('label'),
      sum = field(form, 'shipping_cost');
    if (cost) {
      cost.hidden = now.ship !== 'paid';
      if (document.activeElement !== cost.control) cost.control.value = sum?.value || '';
    }
    const last = box.querySelector('[data-action=offer-quick-last]');
    if (last) last.hidden = Object.values(now).some(Boolean);
  }
  const words = (saved, rows) =>
    rows.map(r => r.options.find(o => o[0] === saved[r.key]) && (r.key === 'sure' ? 'гарантия ' : r.key === 'ship' && saved.ship !== 'pickup' ? 'доставка ' : '') +
      r.options.find(o => o[0] === saved[r.key])[1].toLowerCase()).filter(Boolean).join(' · ');
  gimmiCore.hooks.on(
    'offer:opened',
    ({ id }) => {
      const form = document.querySelector('#modal form[data-on-submit*="sendOffer"]'),
        r = requests.find(x => x.id === id);
      if (!form || !r || !field(form, 'handover_days') || form.querySelector('.offer-quick-v164')) return;
      const rows = ROWS.filter(row => row.need(r.category)),
        saved = gimmiCore.drafts.read(KEY + user.id),
        again = saved ? words(saved, rows) : '';
      const box = document.createElement('div');
      box.className = 'offer-quick-v164';
      box.innerHTML = String(H`${rows.map(row => H`<div role="group" aria-label="${row.title}"><span>${row.title}</span>${row.options.map(([value, text]) =>
        H`<button type="button" class="chip" data-action="offer-quick" data-quick="${row.key}:${value}" aria-pressed="false">${text}</button>`)}</div>${row.key === 'ship' ? H`<label hidden>Сколько, ₽ <input class="field" inputmode="numeric" maxlength="10" placeholder="можно решить в чате"></label>` : ''}`)}
        ${again ? H`<button type="button" class="mini-link" data-action="offer-quick-last">Как в прошлый раз: ${again}</button>` : ''}`);
      (form.querySelector('[data-unit-form-v122]') || form.querySelector('.offer-price-v164')).after(box); // после быстрых цен и состава комплекта
      const price = box.querySelector('label input');
      price?.addEventListener('input', event => {
        event.stopPropagation(); // не поле формы предложения: значение уходит в «Стоимость доставки»
        const text = price.value.replace(/\D/g, '');
        if (price.value !== text) price.value = text;
        set(form, 'shipping', text ? 'Фиксированная стоимость' : 'По договорённости');
        set(form, 'shipping_cost', text);
      });
      form.addEventListener('change', () => paint(form));
      form.addEventListener('input', () => paint(form));
      form.addEventListener('submit', () => {
        const now = read(form);
        if (Object.values(now).some(Boolean)) gimmiCore.drafts.write(KEY + user.id, now);
      });
      paint(form);
    },
    { order: 150, module: 'offer-quick-v164' } // после единицы цены (price-unit-v122, 140)
  );
  gimmiCore.actions.on('offer-quick', el => {
    const [key, value] = el.dataset.quick.split(':'),
      form = el.closest('form');
    answer(form, key, el.getAttribute('aria-pressed') === 'true' ? '' : value);
    paint(form);
  });
  gimmiCore.actions.on('offer-quick-last', el => {
    const form = el.closest('form'),
      saved = gimmiCore.drafts.read(KEY + user.id) || {};
    for (const b of form.querySelectorAll('[data-quick]')) {
      const [key, value] = b.dataset.quick.split(':');
      if (saved[key] === value) answer(form, key, value);
    }
    paint(form);
    form.querySelector('[data-quick][aria-pressed=true]')?.focus();
  });
})();
