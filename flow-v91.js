/* Гимми 91 — два главных пути: покупатель публикует желание, продавец отвечает.
   Слой переставляет и дополняет уже отрисованные формы; данные и обработчики остаются прежними. */
(() => {
  if (!document.body) return;
  const modalNode = () => document.getElementById('modal');
  const money = n => Number(n).toLocaleString('ru-RU').replace(/ |,/g, ' ') + ' ₽';
  const setValue = (field, value) => { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true })); };
  const chipRow = (label, items) => { const row = document.createElement('div'); row.className = 'quick-v91'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', label); row.innerHTML = items.map(([value, text]) => `<button type="button" data-quick-v91="${value}">${text}</button>`).join(''); return row; };

  /* ---------- Покупатель: бюджет в одно касание, без служебных пояснений ---------- */
  function wishForm() {
    const form = modalNode()?.querySelector('form:not([data-flow-v91])');
    if (!form || !form.querySelector('.wizard-progress-v59')) return;
    form.dataset.flowV91 = '1';
    const budget = form.querySelector('input[name="budget"]');
    if (budget) {
      const row = chipRow('Быстрый выбор бюджета', [[5000, 'до 5 000'], [15000, 'до 15 000'], [30000, 'до 30 000'], [50000, 'до 50 000'], [100000, 'до 100 000']]);
      budget.closest('label')?.after(row);
      row.addEventListener('click', event => { const b = event.target.closest('[data-quick-v91]'); if (b) setValue(budget, b.dataset.quickV91); });
    }
    for (const note of form.querySelectorAll('[data-wizard-step-v59="2"] > p.small.muted')) {
      const text = note.textContent.trim();
      if (text.startsWith('Категория обязательна перед публикацией') || text.startsWith('Характеристики войдут в описание')) note.hidden = true;
    }
  }

  /* ---------- Продавец: цена и описание сверху, подсказка от бюджета покупателя ---------- */
  function offerForm() {
    const form = modalNode()?.querySelector('form[onsubmit^="sendOffer"]:not([data-flow-v91])');
    if (!form) return;
    form.dataset.flowV91 = '1';
    const price = form.querySelector('input[name="price"]'), priceBox = price?.closest('.fieldset');
    const text = form.querySelector('textarea[name="description"]')?.closest('.fieldset'), photos = form.querySelector('input[name="photos"]')?.closest('.fieldset');
    const until = form.querySelector('input[name="valid_until"]')?.closest('label'), fold = form.querySelector('.terms-fold-v87');
    if (!price || !priceBox) return;
    /* Обязательное — сразу: цена, что предлагаешь, фото. Остальное ниже. */
    let anchor = priceBox;
    for (const node of [text, photos]) if (node) { anchor.after(node); anchor = node; }
    if (until && fold) fold.append(until);
    const id = (form.getAttribute('onsubmit') || '').match(/'([0-9a-f-]{36})'/)?.[1];
    const wish = id && typeof requests !== 'undefined' ? requests.find(r => r.id === id) : null, limit = Number(wish?.budget) || 0;
    if (limit > 0 && !form.querySelector('[data-auction-form] input')) {
      const round = n => n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n);
      const row = chipRow('Быстрый выбор цены', [[limit, 'В бюджет — ' + money(limit)], [round(limit * .95), 'На 5% ниже'], [round(limit * .9), 'На 10% ниже']]);
      priceBox.after(row);
      row.addEventListener('click', event => { const b = event.target.closest('[data-quick-v91]'); if (b) setValue(price, b.dataset.quickV91); });
      const hint = document.createElement('p');
      hint.className = 'small muted budget-hint-v91'; hint.textContent = 'Бюджет покупателя — до ' + money(limit) + '.';
      priceBox.before(hint);
    }
  }

  let queued = false;
  function run() { queued = false; try { wishForm(); offerForm(); } catch (error) { console.warn('flow-v91', error); } }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();
