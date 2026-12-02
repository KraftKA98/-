/* Гими 87 — удобство форм и понятные тексты. Слой дорабатывает уже отрисованную разметку:
   данные, права и обработчики остаются прежними. */
(() => {
  if (!document.body) return;
  const modalNode = () => document.getElementById('modal');
  const starts = (node, text) => !!node && node.textContent.trim().startsWith(text);

  /* ---------- Форма желания: сначала поле, служебные заметки — в конце ---------- */
  function wishForm() {
    const form = modalNode()?.querySelector('form:not([data-order-v87])');
    if (!form || !form.querySelector('.wizard-progress-v59')) return;
    form.dataset.orderV87 = '1';
    const notes = [form.querySelector(':scope > .buyer-quota-v58'), form.querySelector(':scope > .draft-recovery-v52'), form.querySelector(':scope > #socialDraftStatus')].filter(Boolean);
    const box = document.createElement('div');
    box.className = 'form-notes-v87';
    form.append(box);
    for (const note of notes) box.append(note);
    /* Две заметки о черновике говорят об одном: оставляем одну. */
    const device = box.querySelector('.draft-recovery-v52 > p[role="status"]');
    if (device && box.querySelector('#socialDraftStatus') && starts(device, 'Текст и фото черновика сохраняются')) device.hidden = true;
  }

  /* ---------- Предложение продавца: цена сразу, условия — по желанию ---------- */
  function offerForm() {
    const terms = modalNode()?.querySelector('form .offer-terms-form:not([data-fold-v87])');
    if (!terms || terms.closest('details')) return;
    terms.dataset.foldV87 = '1';
    const fold = document.createElement('details');
    fold.className = 'terms-fold-v87';
    fold.innerHTML = '<summary>Добавить условия: наличие, доставка, гарантия</summary>';
    terms.before(fold);
    fold.append(terms);
    /* Если условия уже заполнены (правка предложения), блок сразу открыт. */
    fold.open = [...terms.querySelectorAll('select')].some(field => field.selectedIndex > 0) || [...terms.querySelectorAll('input')].some(field => field.value);
    const heading = terms.querySelector(':scope > h3');
    if (heading) heading.hidden = true;
  }

  /* ---------- Фильтры каталога: город и бюджет — сразу после категории, быстрый выбор даты ---------- */
  function filters() {
    const details = document.getElementById('detailFiltersV25');
    if (!details || details.dataset.orderV87) return;
    const city = document.getElementById('catalogCityV2321'), budget = document.getElementById('catalogMinV2321')?.closest('.home-filter-grid');
    if (!city || !budget || details.parentElement !== budget.parentElement) return;
    details.dataset.orderV87 = '1';
    const label = details.parentElement.querySelector('label[for="catalogCityV2321"]'), picker = city.closest('.directory-picker');
    for (const node of [label, picker, budget]) if (node) details.before(node);
    const heading = details.querySelector(':scope > h3'), note = details.querySelector(':scope > p');
    if (heading) heading.textContent = 'Дополнительно';
    if (note) note.textContent = 'Желания, где эти данные не указаны, в результат не попадут.';
    const date = details.querySelector('input[type="date"][data-detail-filter="createdSince"]');
    if (date) {
      const chips = document.createElement('div');
      chips.className = 'date-chips-v87'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Быстрый выбор даты');
      chips.innerHTML = [['0', 'Сегодня'], ['7', 'За неделю'], ['30', 'За месяц'], ['', 'Любая дата']].map(([days, text]) => `<button type="button" data-days-v87="${days}">${text}</button>`).join('');
      date.closest('label').after(chips);
      chips.addEventListener('click', event => {
        const button = event.target.closest('[data-days-v87]');
        if (!button) return;
        let value = '';
        if (button.dataset.daysV87 !== '') { const d = new Date(); d.setDate(d.getDate() - Number(button.dataset.daysV87)); value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
        date.value = value;
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  /* ---------- Тексты: служебные формулировки — человеческим языком ---------- */
  function texts() {
    const attention = document.querySelector('#attentionV53 > p.small.muted');
    if (starts(attention, 'Показано до 5 пунктов')) attention.textContent = 'Здесь только самое срочное. Остальное — во «Всех действиях» и уведомлениях.';
    const coverage = document.querySelector('.filter-coverage-v54');
    if (starts(coverage, 'По текущему загруженному списку')) coverage.textContent = 'Считаем по уже загруженным желаниям.';
    const info = document.getElementById('matchingInfo');
    if (starts(info, 'Активных подписок:')) {
      const numbers = info.textContent.match(/Активных подписок: (\d+)\.\s*Подходящих \S+: (\d+)/);
      if (numbers && Number(numbers[1]) === 0) info.innerHTML = '<b>Выбери, что ты продаёшь</b><p class="small" style="margin:4px 0 10px">Отметь категории и города — покажем желания покупателей, которые тебе подходят.</p><button type="button" class="btn primary-v56" onclick="openSubscriptionEditor()">Настроить подписку</button>';
      else if (numbers) info.textContent = `Подписок: ${numbers[1]}. Подходящих желаний: ${numbers[2]}. Сверху — самые близкие по категории, городу и бюджету.`;
    }
  }

  let queued = false;
  function run() { queued = false; try { wishForm(); offerForm(); filters(); texts(); } catch (error) { console.warn('ux-v87', error); } }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();

/* Гими 88 — клавиатура на телефоне. iPhone меняет видимую область с задержкой и не всегда сообщает об этом,
   поэтому размер окна формы пересчитывается ещё несколько раз после нажатия на поле, а само поле
   прокручивается в видимую часть окна. */
(() => {
  if (typeof viewportComfortV54 !== 'function') return;
  const timers = [];
  const settle = field => {
    while (timers.length) clearTimeout(timers.pop());
    for (const delay of [60, 220, 420, 700, 1100]) timers.push(setTimeout(() => {
      try { viewportComfortV54(); } catch { /* пересчёт повторится при следующем событии */ }
      if (delay >= 420 && field.isConnected && document.activeElement === field) {
        const box = field.closest('#modal,.mobile-filter-content');
        if (!box) return;
        const r = field.getBoundingClientRect(), m = box.getBoundingClientRect(), view = window.visualViewport;
        /* Видимая часть окна: пересечение окна формы и области над клавиатурой. */
        const top = Math.max(m.top, view ? view.offsetTop : 0), bottom = Math.min(m.bottom, view ? view.offsetTop + view.height : innerHeight);
        if (r.top < top + 56 || r.bottom > bottom - 24) box.scrollTop += r.top - top - Math.max(56, (bottom - top - r.height) / 3);
      }
    }, delay));
  };
  document.addEventListener('focusin', event => {
    const field = event.target;
    if (field?.matches?.('input,textarea,select') && field.closest('#modal,.mobile-filter-sheet')) settle(field);
  });
  document.addEventListener('focusout', () => setTimeout(() => { try { viewportComfortV54(); } catch { /* не критично */ } }, 250));
})();
