/* Гими 69 — вид каталога: список или плитка по две карточки. Выбор запоминается на устройстве. */
(() => {
  const KEY = 'gimi-catalog-view-v69';
  const read = () => { try { return localStorage.getItem(KEY) === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } };
  const page = document.getElementById('catalog'), list = document.getElementById('catalogRequests'), summary = document.getElementById('catalogFilterSummary');
  if (!page || !list || !summary) return;
  const icons = {
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>'
  };
  const row = document.createElement('div');
  row.className = 'view-row-v69';
  summary.before(row);
  row.append(summary);
  row.insertAdjacentHTML('beforeend', `<div class="view-toggle-v69" role="group" aria-label="Вид каталога"><button type="button" data-view-v69="list" aria-label="Списком" title="Списком">${icons.list}</button><button type="button" data-view-v69="grid" aria-label="Плиткой" title="Плиткой">${icons.grid}</button></div>`);
  function apply(view) {
    page.dataset.viewV69 = view;
    for (const button of row.querySelectorAll('[data-view-v69]')) button.setAttribute('aria-pressed', String(button.dataset.viewV69 === view));
  }
  row.addEventListener('click', event => {
    const button = event.target.closest('[data-view-v69]');
    if (!button) return;
    try { localStorage.setItem(KEY, button.dataset.viewV69); } catch { /* хранилище недоступно */ }
    apply(button.dataset.viewV69);
  });
  /* В плитке кнопки «Подробнее» нет: карточка открывается нажатием в любом месте. */
  window.addEventListener('click', event => {
    if (page.dataset.viewV69 !== 'grid' || event.defaultPrevented) return;
    const card = event.target.closest?.('#catalogRequests .wish-card');
    if (!card || event.target.closest('button:not(.photo-retry-v51),a,input,select,details')) return;
    const id = card.dataset.wishId;
    if (!id || typeof showRequest !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    showRequest(id);
  }, true);
  list.addEventListener('keydown', event => {
    if (page.dataset.viewV69 !== 'grid' || event.key !== 'Enter') return;
    const card = event.target.closest('.wish-card');
    if (card?.dataset.wishId && event.target === card) showRequest(card.dataset.wishId);
  });
  new MutationObserver(() => { for (const card of list.querySelectorAll('.wish-card:not([tabindex])')) card.tabIndex = 0; }).observe(list, { childList: true });
  apply(read());
})();
