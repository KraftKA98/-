/* Гимми 76 — интерактивный каталог: быстрые подборки, кольцо откликов и плавная перестройка карточек.
   Слой поверх прежних файлов: данные, права, фильтры и обработчики остаются прежними. Число предложений берётся
   тем же запросом, что и подпись «N предложений» на карточке (hochu_guidance_v32 → activity). */
(() => {
  const page = document.getElementById('catalog'),
    list = document.getElementById('catalogRequests');
  if (
    !page ||
    !list ||
    typeof renderCatalog !== 'function' ||
    typeof visibleCatalogRequests !== 'function' ||
    typeof catalogMarkupV62 !== 'function' ||
    typeof wishActivityV32 === 'undefined'
  )
    return;

  const state = { smart: new Set(), rows: [], loading: false, failedAt: 0 };
  window.resetSmartV138 = () => {
    state.smart.clear();
  };
  window.smartV138 = () => ({ smart: [...state.smart] });
  const offerCount = row => {
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  const SMART = {
    zero: ['Без конкуренции', row => offerCount(row) === 0 && !auctionOverV164(row)],
    urgent: ['Срочные', row => urgentV149(row)],
    day: ['За сутки', row => Date.now() - Date.parse(row.created_at) < 864e5],
    big: ['От 100 000 ₽', row => Number(row.budget) >= 100000]
  };
  const wishesKind = () => typeof catalogKindV60 === 'undefined' || catalogKindV60 === 'wishes';
  const needCounts = () => state.smart.has('zero');
  const motionOn = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

  const pass = row => [...state.smart].every(key => SMART[key][1](row));

  /* ---------- Дополнительные условия подмешиваются только на время отрисовки каталога ---------- */
  let inCatalog = false;
  const baseVisible = visibleCatalogRequests;
  visibleCatalogRequests = function () {
    const rows = baseVisible.apply(this, arguments);
    return inCatalog ? rows.filter(pass) : rows;
  };
  const baseMarkup = catalogMarkupV62;
  catalogMarkupV62 = function (rows, kind, card) {
    if (kind === 'wishes') state.rows = rows;
    return baseMarkup.apply(this, arguments);
  };

  /* ---------- Разметка: заголовок и подборки ---------- */
  const title = page.querySelector(':scope > .row .page-title');
  if (title) {
    title.classList.add('title-v76');
    title.innerHTML = 'Каталог <em>желаний</em>';
  }
  const anchor = page.querySelector('.view-row-v69') || document.getElementById('catalogFilterSummary') || list;
  const tools = document.createElement('div');
  tools.id = 'catalogSmartV76';
  tools.className = 'smart-v76';
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', 'Быстрые подборки');
  anchor.before(tools);
  const status = document.createElement('p');
  status.id = 'catalogStatusV76';
  status.className = 'small muted';
  status.setAttribute('role', 'status');
  status.hidden = true;
  list.before(status);

  function paintTools() {
    const on = wishesKind();
    tools.hidden = !on;
    if (!on) {
      status.hidden = true;
      return;
    }
    tools.innerHTML =
      Object.keys(SMART)
        .map(
          key =>
            `<button type="button" class="chip-v76" data-smart-v76="${key}" aria-pressed="${state.smart.has(key)}">${SMART[key][0]}</button>`
        )
        .join('');
    const waiting = needCounts() && (state.loading || pending().length > 0);
    status.hidden = !(needCounts() && (waiting || state.failedAt));
    status.textContent =
      state.failedAt && !state.loading
        ? 'Сведения о предложениях сейчас недоступны. Подборка может быть неполной.'
        : 'Считаем предложения по желаниям…';
  }

  /* ---------- Число предложений для всех желаний под фильтрами (а не только видимых на экране) ---------- */
  function pending() {
    if (remoteV138()) return [];
    return baseVisible()
      .filter(row => {
        const s = wishActivityV32.get(row.id);
        return !s || Date.now() - s.fetched > 300000;
      })
      .map(row => row.id)
      .slice(0, 600);
  }
  async function ensureCounts() {
    if (!needCounts() || state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function')
      return;
    if (state.failedAt && Date.now() - state.failedAt < 60000) return;
    const ids = pending();
    if (!ids.length) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    const current = () => stamp == null || typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp);
    state.loading = true;
    let loaded = false;
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100),
          rows = await guidanceRpcV32('activity', { ids: batch });
        if (!current()) return;
        const found = new Map((rows || []).map(row => [row.request_id, row]));
        for (const id of batch)
          wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
        loaded = true;
      }
      state.failedAt = 0;
    } catch {
      state.failedAt = Date.now();
    } finally {
      state.loading = false;
    }
    if (current() && (loaded || state.failedAt)) renderCatalog();
  }

  /* ---------- Плавная перестройка: карточки переезжают на новые места ---------- */
  const cardSelector = ':is(#catalogRequests,#homeRequests) > .wish-card[data-wish-id]';
  function snapshot() {
    if (!motionOn()) return null;
    const rects = new Map();
    for (const card of document.querySelectorAll('.page.active ' + cardSelector)) {
      const rect = card.getBoundingClientRect();
      if (rect.bottom > -200 && rect.top < innerHeight + 200) rects.set(card.dataset.wishId, rect);
    }
    return rects.size ? rects : null;
  }
  function play(before) {
    if (!before || typeof Element.prototype.animate !== 'function') return;
    let shown = 0;
    for (const card of document.querySelectorAll('.page.active ' + cardSelector)) {
      const rect = card.getBoundingClientRect();
      if (
        rect.bottom < 0 ||
        rect.top > innerHeight ||
        (card.classList.contains('reveal-v64') && !card.classList.contains('in-v64'))
      )
        continue;
      const old = before.get(card.dataset.wishId);
      if (old) {
        const dx = old.left - rect.left,
          dy = old.top - rect.top;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2)
          card.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], {
            duration: 460,
            easing: 'cubic-bezier(.22,.8,.24,1)'
          });
      } else if (shown < 12)
        card.animate(
          [
            { opacity: 0, translate: '0 14px' },
            { opacity: 1, translate: '0 0' }
          ],
          { duration: 360, delay: shown++ * 24, easing: 'ease-out', fill: 'backwards' }
        );
    }
  }

  /* 164.3.64 (аудит, п. 064): если каталог перерисовывается в том же кадре, в котором на него перешли, старые
     карточки на экране ещё не были видны — переезжать нечему. Замер «до» и «после» в этом случае — два лишних полных
     расчёта страницы (~0,4 с на слабом телефоне), поэтому до следующего кадра после перехода плавную перестройку
     не считаем. Фильтры, сортировка и обновление на открытом каталоге анимируются как раньше. */
  let justNavigated = false;
  gimmiCore.hooks.on(
    'navigate:before',
    () => {
      justNavigated = true;
      requestAnimationFrame(() => {
        justNavigated = false;
      });
    },
    { order: 100, module: 'catalog-v76' }
  );

  /* ---------- Каталог: прежняя отрисовка + новые части ---------- */
  /* ГИММИ 159 (AUDIT-023): подписчики catalog:before / catalog:after вместо обёртки renderCatalog. */
  gimmiCore.hooks.on(
    'catalog:before',
    ctx => {
      const on = wishesKind();
      ctx.v76 = { on, before: on && !justNavigated ? snapshot() : null };
      state.rows = [];
      inCatalog = on;
    },
    { order: 100, module: 'catalog-v76' }
  );
  gimmiCore.hooks.on(
    'catalog:after',
    ctx => {
      inCatalog = false;
      if (ctx.error || !ctx.v76) return;
      const { on, before } = ctx.v76;
      paintTools();
      if (on) {
        play(before);
        void ensureCounts();
      }
    },
    { order: 100, module: 'catalog-v76' }
  );

  /* Число предложений — на карточку (кольцо и «Будь первым» рисует модуль карточки). */
  gimmiCard.from('offers', id => offerCount({ id }));

  /* ---------- Действия ---------- */
  document.addEventListener(
    'click',
    event => {
      const target = event.target.closest?.(
        '[data-smart-v76],.view-toggle-v69 button[data-view-v69]'
      );
      if (!target) return;
      if (target.matches('[data-view-v69]')) {
        /* Переключение «плитка / список» выполняет прежний слой; здесь — плавный переезд карточек. */
        const before = snapshot();
        requestAnimationFrame(() => play(before));
        return;
      }
      if (!page.contains(target) || target.disabled) return;
      const key = target.dataset.smartV76;
      if (state.smart.has(key)) state.smart.delete(key);
      else state.smart.add(key);
      renderCatalog();
    },
    true
  );

  paintTools();
})();
