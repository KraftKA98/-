/* Гимми 76 — интерактивный каталог: быстрые подборки, карта спроса, кольцо откликов и плавная перестройка карточек.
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

  const state = { smart: new Set(), band: null, comp: null, map: false, rows: [], loading: false, failedAt: 0 };
  window.resetSmartV138 = () => {
    state.smart.clear();
    state.band = state.comp = null;
    state.map = false;
  };
  window.smartV138 = () => ({ smart: [...state.smart], band: state.band, comp: state.comp, map: state.map });
  const BANDS = [
    [0, 10000, 'до 10 тыс.'],
    [10000, 30000, '10–30 тыс.'],
    [30000, 70000, '30–70 тыс.'],
    [70000, 150000, '70–150 тыс.'],
    [150000, Infinity, 'от 150 тыс.']
  ];
  const COMPS = [
    ['Без предложений', n => n === 0],
    ['1–4 предложения', n => n > 0 && n < 5],
    ['5 и больше', n => n >= 5]
  ];
  const offerCount = row => {
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  const bandOf = row => {
    const b = Number(row.budget) || 0;
    return BANDS.findIndex(([from, to]) => b >= from && b < to);
  };
  const SMART = {
    zero: ['Без конкуренции', row => offerCount(row) === 0],
    urgent: ['Срочные', row => urgentV149(row)],
    day: ['За сутки', row => Date.now() - Date.parse(row.created_at) < 864e5],
    big: ['От 100 000 ₽', row => Number(row.budget) >= 100000]
  };
  const wishesKind = () => typeof catalogKindV60 === 'undefined' || catalogKindV60 === 'wishes';
  const needCounts = () => state.map || state.smart.has('zero') || state.comp != null;
  const motionOn = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const words = (n, one, few, many) =>
    typeof countWordV37 === 'function' ? countWordV37(n, one, few, many) : n + ' ' + many;

  function pass(row) {
    for (const key of state.smart) if (!SMART[key][1](row)) return false;
    if (state.map) return true; /* карта показывает все группы, выбранная ячейка действует только в ленте */
    if (state.band != null && bandOf(row) !== state.band) return false;
    if (state.comp != null) {
      const n = offerCount(row);
      if (n == null || !COMPS[state.comp][1](n)) return false;
    }
    return true;
  }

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

  /* ---------- Разметка: заголовок, подборки, кнопка и панель карты ---------- */
  const title = page.querySelector(':scope > .row h2');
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
  const panel = document.createElement('div');
  panel.id = 'catalogMapV76';
  panel.className = 'map-v76 card';
  panel.hidden = true;
  list.before(status, panel);
  const toggle = page.querySelector('.view-toggle-v69');
  if (toggle)
    toggle.insertAdjacentHTML(
      'beforeend',
      '<button type="button" data-map-v76 aria-pressed="false" aria-label="Карта спроса" title="Карта спроса"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><circle cx="16.5" cy="8" r="3"/><circle cx="18" cy="17.5" r="1.6"/></svg></button>'
    );

  function paintTools() {
    const on = wishesKind();
    tools.hidden = !on;
    const mapButton = page.querySelector('[data-map-v76]');
    if (mapButton) {
      mapButton.hidden = !on;
      mapButton.setAttribute('aria-pressed', String(on && state.map));
    }
    if (on && state.map) page.dataset.mapV76 = '1';
    else delete page.dataset.mapV76;
    if (!on) {
      status.hidden = true;
      panel.hidden = true;
      list.hidden = false;
      return;
    }
    tools.innerHTML =
      Object.keys(SMART)
        .map(
          key =>
            `<button type="button" class="chip-v76" data-smart-v76="${key}" aria-pressed="${state.smart.has(key)}">${SMART[key][0]}</button>`
        )
        .join('') +
      (state.band != null
        ? `<button type="button" class="pill-v76" data-clear-v76="band" aria-label="Убрать условие: бюджет ${BANDS[state.band][2]}">Бюджет ${BANDS[state.band][2]} <span aria-hidden="true">✕</span></button>`
        : '') +
      (state.comp != null
        ? `<button type="button" class="pill-v76" data-clear-v76="comp" aria-label="Убрать условие: ${COMPS[state.comp][0]}">${COMPS[state.comp][0]} <span aria-hidden="true">✕</span></button>`
        : '');
    const waiting = needCounts() && (state.loading || pending().length > 0);
    status.hidden = !(needCounts() && (waiting || state.failedAt));
    status.textContent =
      state.failedAt && !state.loading
        ? 'Сведения о предложениях сейчас недоступны. Подборка может быть неполной.'
        : 'Считаем предложения по желаниям…';
    panel.hidden = !state.map;
    list.hidden = state.map;
  }

  function paintMap() {
    if (!state.map || !wishesKind()) return;
    const cells = COMPS.map(() => BANDS.map(() => 0));
    let unknown = 0;
    const page = pagesV138.get('catalog');
    if (page?.filter.map && (page.failed || page.busy)) {
      panel.innerHTML = loadingPageV138(page);
      return;
    }
    if (page?.filter.map && page.cells)
      for (const item of page.cells) {
        if (item.comp == null) unknown += item.n;
        else cells[item.comp][item.price_band] = item.n;
      }
    else
      for (const row of state.rows) {
        const n = offerCount(row);
        if (n == null) {
          unknown++;
          continue;
        }
        cells[COMPS.findIndex(c => c[1](n))][bandOf(row)]++;
      }
    const top = Math.max(1, ...cells.flat());
    panel.innerHTML =
      `<p class="small muted">Каждый круг — группа желаний под текущие фильтры: чем он больше, тем больше желаний. Янтарный ряд — желания, на которые ещё никто не ответил. Нажми на круг, чтобы открыть группу.${unknown ? ' Ещё считаем: ' + unknown + '.' : ''}</p><div class="map-grid-v76">` +
      COMPS.map(
        (comp, ci) =>
          `<span class="map-axis-v76 map-axis-y-v76">${comp[0]}</span>` +
          BANDS.map((band, bi) => {
            const n = cells[ci][bi],
              size = n ? 30 + Math.sqrt(n / top) * 62 : 0;
            return `<button type="button" class="map-cell-v76${ci === 0 ? ' zero' : ''}" data-cell-v76="${bi},${ci}" ${n ? '' : 'disabled'} aria-label="${comp[0]}, бюджет ${band[2]}: ${words(n, 'желание', 'желания', 'желаний')}"><i style="width:${size}%;height:${size}%">${n || ''}</i></button>`;
          }).join('')
      ).join('') +
      '<span></span>' +
      BANDS.map(band => `<span class="map-axis-v76">${band[2]}</span>`).join('') +
      '</div>';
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
      ctx.v76 = { on, before: on && !list.hidden && !justNavigated ? snapshot() : null };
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
        paintMap();
        paintRings();
        if (!state.map) play(before);
        void ensureCounts();
      }
    },
    { order: 100, module: 'catalog-v76' }
  );

  /* ---------- Кольцо откликов на карточке ---------- */

  function paintRings() {
    for (const card of document.querySelectorAll(cardSelector)) {
      const n = offerCount({ id: card.dataset.wishId });
      let ring = card.querySelector(':scope > .ring-v76');
      if (n == null) {
        ring?.remove();
        continue;
      }
      if (!ring) {
        ring = document.createElement('span');
        ring.className = 'ring-v76';
        ring.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M5 17a9 9 0 1 1 4 3l-6 1z"/><path d="M8 10h8M8 14h5"/></svg><b></b>';
        card.append(ring);
      }
      if (ring.dataset.count === String(n)) continue;
      ring.dataset.count = n;
      ring.classList.toggle('zero', n === 0);
      ring.setAttribute('role', 'img');
      ring.setAttribute(
        'aria-label',
        n ? words(n, 'предложение', 'предложения', 'предложений') : 'Пока нет предложений'
      );
      ring.querySelector('b').textContent = n > 99 ? '99+' : n;
    }
  }
  if (typeof renderWishActivityV32 === 'function') {
    const baseActivity = renderWishActivityV32;
    renderWishActivityV32 = function () {
      const out = baseActivity.apply(this, arguments);
      try {
        paintRings();
      } catch {
        /* кольцо — украшение, лента важнее */
      }
      return out;
    };
  }

  /* ---------- Действия ---------- */
  document.addEventListener(
    'click',
    event => {
      const target = event.target.closest?.(
        '[data-smart-v76],[data-clear-v76],[data-map-v76],[data-cell-v76],.view-toggle-v69 button[data-view-v69]'
      );
      if (!target) return;
      if (target.matches('[data-view-v69]')) {
        /* Переключение «плитка / список» выполняет прежний слой; здесь — выход из карты и плавный переезд карточек. */
        const before = snapshot(),
          wasMap = state.map && page.contains(target);
        if (wasMap) state.map = false;
        requestAnimationFrame(() => {
          if (wasMap) renderCatalog();
          else play(before);
        });
        return;
      }
      if (!page.contains(target) || target.disabled) return;
      if (target.dataset.smartV76) {
        const key = target.dataset.smartV76;
        if (state.smart.has(key)) state.smart.delete(key);
        else state.smart.add(key);
      } else if (target.dataset.clearV76) state[target.dataset.clearV76] = null;
      else if (target.matches('[data-map-v76]')) state.map = !state.map;
      else if (target.dataset.cellV76) {
        const [band, comp] = target.dataset.cellV76.split(',').map(Number);
        state.band = band;
        state.comp = comp;
        state.map = false;
      }
      renderCatalog();
    },
    true
  );

  paintTools();
})();
