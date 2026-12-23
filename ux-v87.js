/* Гимми 87 — удобство форм и понятные тексты. Слой дорабатывает уже отрисованную разметку:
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
    const notes = [
      form.querySelector(':scope > .buyer-quota-v58'),
      form.querySelector(':scope > .draft-recovery-v52'),
      form.querySelector(':scope > #socialDraftStatus')
    ].filter(Boolean);
    const box = document.createElement('div');
    box.className = 'form-notes-v87';
    form.append(box);
    for (const note of notes) box.append(note);
    /* Две заметки о черновике говорят об одном: оставляем одну. */
    const device = box.querySelector('.draft-recovery-v52 > p[role="status"]');
    if (device && box.querySelector('#socialDraftStatus') && starts(device, 'Текст и фото черновика сохраняются'))
      device.hidden = true;
  }

  /* ---------- Предложение продавца: цена сразу, условия — по желанию ---------- */
  function offerForm() {
    const terms = modalNode()?.querySelector('form .offer-terms-form:not([data-fold-v87])');
    if (!terms || terms.closest('details')) return;
    terms.dataset.foldV87 = '1';
    if (terms.closest('.quick149')) return;
    const fold = document.createElement('details');
    fold.className = 'terms-fold-v87';
    fold.innerHTML = '<summary>Добавить условия: наличие, доставка, гарантия</summary>';
    terms.before(fold);
    fold.append(terms);
    /* Если условия уже заполнены (правка предложения), блок сразу открыт. */
    fold.open =
      [...terms.querySelectorAll('select')].some(field => field.selectedIndex > 0) ||
      [...terms.querySelectorAll('input')].some(field => field.value);
    const heading = terms.querySelector(':scope > h3');
    if (heading) heading.hidden = true;
  }

  /* ---------- Фильтры каталога: город и бюджет — сразу после категории, быстрый выбор даты ---------- */
  function filters() {
    const details = document.getElementById('detailFiltersV25');
    if (!details || details.querySelector('.date-chips-v87')) return;
    const city = document.getElementById('catalogCityV2321'),
      budget = document.getElementById('catalogMinV2321')?.closest('.home-filter-grid');
    if (!city || !budget) return;
    details.dataset.orderV87 = '1';
    const label = details.parentElement.querySelector('label[for="catalogCityV2321"]'),
      picker = city.closest('.directory-picker');
    if (!details.closest('#advancedV149')) for (const node of [label, picker, budget]) if (node) details.before(node);
    const heading = details.querySelector(':scope > h3'),
      note = details.querySelector(':scope > p');
    if (heading) heading.textContent = 'Дополнительно';
    if (note) note.textContent = 'Желания, где эти данные не указаны, в результат не попадут.';
    const date = details.querySelector('input[type="date"][data-detail-filter="createdSince"]');
    if (date) {
      const chips = document.createElement('div');
      chips.className = 'date-chips-v87';
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'Быстрый выбор даты');
      chips.innerHTML = [
        ['0', 'Сегодня'],
        ['7', 'За неделю'],
        ['30', 'За месяц'],
        ['', 'Любая дата']
      ]
        .map(([days, text]) => `<button type="button" data-days-v87="${days}">${text}</button>`)
        .join('');
      date.closest('label').after(chips);
      chips.addEventListener('click', event => {
        const button = event.target.closest('[data-days-v87]');
        if (!button) return;
        let value = '';
        if (button.dataset.daysV87 !== '') {
          const d = new Date();
          d.setDate(d.getDate() - Number(button.dataset.daysV87));
          value =
            d.getFullYear() +
            '-' +
            String(d.getMonth() + 1).padStart(2, '0') +
            '-' +
            String(d.getDate()).padStart(2, '0');
        }
        date.value = value;
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  /* ---------- Тексты: служебные формулировки — человеческим языком ---------- */
  function texts() {
    const coverage = document.querySelector('.filter-coverage-v54');
    if (starts(coverage, 'По текущему загруженному списку'))
      coverage.textContent = 'Считаем по уже загруженным желаниям.';
    const info = document.getElementById('matchingInfo');
    if (starts(info, 'Активных подписок:')) {
      const numbers = info.textContent.match(/Активных подписок: (\d+)\.\s*Подходящих \S+: (\d+)/);
      if (numbers && Number(numbers[1]) === 0)
        info.innerHTML =
          '<b>Выбери, что ты продаёшь</b><p class="small" style="margin:4px 0 10px">Отметь категории и города — покажем желания покупателей, которые тебе подходят.</p><button type="button" class="btn primary-v56" data-on-click="openSubscriptionEditor()">Настроить подписку</button>';
      else if (numbers)
        info.textContent = `Подписок: ${numbers[1]}. Подходящих желаний: ${numbers[2]}. Сверху — самые близкие по категории, городу и бюджету.`;
    }
  }

  let queued = false;
  function run() {
    queued = false;
    try {
      wishForm();
      offerForm();
      filters();
      texts();
    } catch (error) {
      console.warn('ux-v87', error);
    }
  }
  const schedule = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(run);
    }
  };
  gimmiCore.dom.on(schedule); // аудит, п. 090
  schedule();
})();

/* Гимми 89 — клавиатура на телефоне.
   1. Пока открыто окно формы, страница под ним закреплена: iPhone не может прокрутить её при появлении
      клавиатуры и утащить окно вверх вместе с ней.
   2. После нажатия на поле размер окна пересчитывается ещё несколько раз (iPhone сообщает о клавиатуре
      с задержкой), прокручивается только содержимое окна.
   3. Адрес с ?kb=1 включает строку с размерами для диагностики на реальном телефоне. */
(() => {
  const overlay = document.getElementById('overlay');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (overlay && touch) {
    let lockedAt = null,
      lockedPage = '';
    // ГИММИ 158 (AUDIT-132): один постоянный счётчик действий человека вместо трёх новых слушателей на каждое закрытие окна.
    let userMoved = 0;
    for (const type of ['touchstart', 'wheel', 'keydown'])
      addEventListener(
        type,
        () => {
          userMoved++;
        },
        { passive: true }
      );
    const page = () => document.querySelector('.page.active')?.id || '';
    const sync = () => {
      const open = overlay.classList.contains('show'),
        body = document.body.style;
      if (open && lockedAt === null) {
        lockedAt = window.scrollY;
        lockedPage = page();
        body.position = 'fixed';
        body.top = -lockedAt + 'px';
        body.left = '0';
        body.right = '0';
        body.width = '100%';
      } else if (!open && lockedAt !== null) {
        const y = page() === lockedPage ? lockedAt : 0;
        lockedAt = null;
        body.position = '';
        body.top = '';
        body.left = '';
        body.right = '';
        body.width = '';
        window.scrollTo({ top: y, behavior: 'instant' });
        /* Пока окно было открыто, страница считалась прокрученной к началу, и прежний код может
           вернуть её туда. Удерживаем место, пока человек сам не начал прокручивать. */
        const from = lockedPage;
        const moved = userMoved;
        for (const delay of [180, 360, 620, 950, 1300])
          setTimeout(() => {
            if (userMoved === moved && lockedAt === null && page() === from && Math.abs(window.scrollY - y) > 4)
              window.scrollTo({ top: y, behavior: 'instant' });
          }, delay);
      }
    };
    new MutationObserver(sync).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    sync();
  }
  /* Клавиатура открыта только тогда, когда курсор стоит в текстовом поле. В остальное время размер окна
     берётся от полного экрана: после закрытия клавиатуры iPhone может ещё долго сообщать прежний,
     уменьшенный размер видимой области, и окно оставалось бы маленьким. */
  const typing = (el = document.activeElement) => {
    return (
      !!el &&
      (el.matches?.('textarea,[contenteditable="true"]') ||
        (el.matches?.('input') && !/^(checkbox|radio|file|range|button|submit|reset|color|image)$/.test(el.type || '')))
    );
  };
  const release = () => {
    if (typing()) return;
    const root = document.documentElement.style;
    // 164.3.64 (п. 064): снимаем, только если записано, — без лишних обращений к стилю <html>.
    if (root.getPropertyValue('--viewport-height-v54')) root.removeProperty('--viewport-height-v54');
    if (root.getPropertyValue('--viewport-top-v54')) root.removeProperty('--viewport-top-v54');
  };
  const measure = () => {
    try {
      if (typeof viewportComfortV54 === 'function') viewportComfortV54();
    } catch {
      /* пересчёт повторится при следующем событии */
    }
    release();
  };
  /* Прежний код обновляет размер по этим же событиям; наш обработчик подключён позже и идёт следом. */
  window.visualViewport?.addEventListener('resize', release);
  window.visualViewport?.addEventListener('scroll', release);
  window.addEventListener('resize', release);
  document.addEventListener('focusin', () => setTimeout(release, 0));
  const timers = [];
  document.addEventListener('focusin', event => {
    const field = event.target;
    if (!field?.matches?.('input,textarea,select') || !field.closest('#modal,.mobile-filter-sheet')) return;
    while (timers.length) clearTimeout(timers.pop());
    for (const delay of [60, 220, 450, 750, 1100])
      timers.push(
        setTimeout(() => {
          if (document.activeElement === field) measure();
        }, delay)
      );
  });
  document.addEventListener('input', ({ target }) => {
    if (target.closest?.('#auctionSetupForm,#auctionBidForm')) requestAnimationFrame(measure);
  });
  /* Клавиатура убирается с анимацией, и iPhone сообщает новый размер не сразу: проверяем несколько раз,
     пока окно не вернётся к полной высоте. */
  const after = [];
  document.addEventListener('focusout', event => {
    // 164.3.64 (п. 064): клавиатура бывает только у текстовых полей — уход фокуса с карточки, кнопки или окна
    // замеров не запускает (раньше каждое нажатие на карточку давало семь пересчётов страницы за 2,2 с).
    if (!typing(event.target)) return;
    while (after.length) clearTimeout(after.pop());
    for (const delay of [80, 250, 450, 700, 1000, 1500, 2200]) after.push(setTimeout(measure, delay));
  });

  if (new URLSearchParams(location.search).has('kb')) {
    const line = document.createElement('div');
    line.style.cssText =
      'position:fixed;left:0;right:0;top:0;z-index:9999;padding:4px 8px;background:#000c;color:#fff;font:11px/1.3 monospace;pointer-events:none;white-space:pre-wrap';
    document.body.append(line);
    const show = () => {
      const v = window.visualViewport,
        m = document.getElementById('modal')?.getBoundingClientRect(),
        f = document.activeElement?.getBoundingClientRect?.(),
        o = document.getElementById('overlay')?.getBoundingClientRect();
      const n = x => Math.round(x);
      line.style.top = (v ? v.offsetTop : 0) + 'px';
      line.textContent = `vv h=${v ? n(v.height) : '-'} top=${v ? n(v.offsetTop) : '-'} pageTop=${v ? n(v.pageTop) : '-'} | inner=${innerHeight} scrollY=${n(scrollY)}\noverlay ${o ? n(o.top) + '..' + n(o.bottom) : '-'} | modal ${m ? n(m.top) + '..' + n(m.bottom) : '-'} st=${n(document.getElementById('modal')?.scrollTop || 0)} | field ${f ? n(f.top) + '..' + n(f.bottom) : '-'} | body ${document.body.style.position || 'static'}`;
    };
    setInterval(show, 300);
  }
})();
