/* Гимми 69 — вид желаний: списком или плиткой по две карточки. Переключатель один и тот же на главной, в каталоге и в избранном
   (п. 640): выбрал на одном экране — так же на остальных, выбор помнит устройство. Пока не выбирали, главная — плиткой,
   каталог, совместные покупки и избранное — списком. window.gimmiLook: get(по умолчанию), set(вид), toggle(подпись) — разметка переключателя. */
(() => {
  const KEYS = ['gimi-catalog-view-v69', 'gimmi-wishes-look-v164']; // первый — главная и «Вместе», второй — желания каталога
  const LISTS = { homeRequests: 'grid', catalogRequests: 'list', favoriteWishesV164: 'list' };
  const get = (byDefault, key = KEYS[0]) => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'list' || saved === 'grid' ? saved : byDefault;
    } catch { return byDefault; /* ignore: хранилище недоступно — вид по умолчанию */ }
  };
  const icon = body => `<svg class="ic-v152" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
  const VIEWS = [
    ['list', 'Списком', icon('<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/>')],
    ['grid', 'Плиткой', icon('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>')]
  ];
  const toggle = name => `<div class="cview-v163 view-toggle-v69" role="group" aria-label="${name}">${VIEWS.map(([key, label, svg]) => `<button type="button" data-action="look" data-view-v69="${key}" aria-pressed="false" aria-label="${label}" title="${label}">${svg}</button>`).join('')}</div>`;
  /* Подпись со счётчиком, рядом с которой встаёт переключатель. */
  for (const [labelId, name] of [['catalogFilterSummary', 'Вид каталога'], ['homeFeedCountV231', 'Вид ленты']]) {
    const label = document.getElementById(labelId);
    if (!label) continue;
    const row = document.createElement('div');
    row.className = 'view-row-v69';
    label.before(row);
    row.append(label);
    row.insertAdjacentHTML('beforeend', toggle(name));
  }
  function paint() {
    for (const [id, byDefault] of Object.entries(LISTS)) {
      const list = document.getElementById(id);
      if (!list) continue;
      const view = get(byDefault), box = id === 'favoriteWishesV164' ? list.parentElement : list.closest('.page') || document;
      list.dataset.viewV69 = view;
      for (const button of box.querySelectorAll('.view-toggle-v69 button')) button.setAttribute('aria-pressed', String(button.dataset.viewV69 === view));
    }
  }
  function set(view) {
    try { for (const key of KEYS) localStorage.setItem(key, view); } catch { /* ignore: хранилище недоступно — вид действует до закрытия страницы */ }
    paint();
    document.dispatchEvent(new CustomEvent('gimmi:look', { detail: view }));
  }
  gimmiCore.actions.on('look', el => set(el.dataset.viewV69));
  /* Кнопки «Подробнее» нет в плитке и у компактной карточки списка: карточка открывается нажатием в любом месте и клавишей Enter. */
  const WHOLE = '[data-view-v69="grid"] > .wish-card, #homeRequests > .wish-card, #favoriteWishesV164 > .wish-card';
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches?.(WHOLE)) return;
    if (event.target.dataset.wishId) showRequest(event.target.dataset.wishId);
  });
  window.addEventListener('click', event => {
    if (event.defaultPrevented || window.gimmiSwipe?.guard(event)) return; // палец только что сдвигал карточку — это не нажатие
    const card = event.target.closest?.(WHOLE);
    if (!card || event.target.closest('button:not(.photo-retry-v51),a,input,select,details')) return;
    const id = card.dataset.wishId;
    if (!id || typeof showRequest !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    showRequest(id);
  }, true);
  /* 164.3.113: сдвиг карточки влево («Слежу», «Скрыть») в каталоге и на главной — вошедшему на устройстве с касаниями. */
  gimmiCore.hooks.on('refresh:done', () => {
    if (typeof user === 'undefined' || !user || !matchMedia('(any-pointer:coarse)').matches) return;
    gimmiCore.lazy('swipe-row-v164.js').catch(error => gimmiCore.report('swipe_load', 'view-v69', error));
  }, { module: 'view-v69' });
  window.gimmiLook = { get, set, toggle, paint, KEYS };
  paint();
})();
