/* Гимми 91 — покупатель публикует желание: бюджет в одно касание. Слой дополняет уже отрисованную форму;
   данные и обработчики остаются прежними. Форма продавца — index.src.html и price-unit-v122.js (новый аудит, п. 500). */
(() => {
  if (!document.body) return;
  const modalNode = () => document.getElementById('modal');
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

  let queued = false;
  function run() { queued = false; try { wishForm(); } catch (error) { console.warn('flow-v91', error); } }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  gimmiCore.dom.on(schedule, { match: 'form,.wizard-progress-v59' }); // аудит, п. 090
  schedule();
})();
