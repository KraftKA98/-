/* Гимми 69 — вид ленты: плитка по две карточки (по умолчанию) или список. Выбор общий для главной и каталога и запоминается на устройстве. */
(() => {
  const KEY = 'gimi-catalog-view-v69';
  const read = () => { try { return localStorage.getItem(KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } };
  const icons = {
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>'
  };
  const feeds = [];
  /* label — подпись со счётчиком, рядом с которой встаёт переключатель. */
  for (const [listId, labelId, name] of [['catalogRequests', 'catalogFilterSummary', 'Вид каталога'], ['homeRequests', 'homeFeedCountV231', 'Вид ленты']]) {
    const list = document.getElementById(listId), label = document.getElementById(labelId);
    if (!list || !label) continue;
    const row = document.createElement('div');
    row.className = 'view-row-v69';
    label.before(row);
    row.append(label);
    row.insertAdjacentHTML('beforeend', `<div class="view-toggle-v69" role="group" aria-label="${name}"><button type="button" data-view-v69="grid" aria-label="Плиткой" title="Плиткой">${icons.grid}</button><button type="button" data-view-v69="list" aria-label="Списком" title="Списком">${icons.list}</button></div>`);
    feeds.push({ list, row });
    new MutationObserver(() => { for (const card of list.querySelectorAll('.wish-card:not([tabindex])')) card.tabIndex = 0; }).observe(list, { childList: true });
    list.addEventListener('keydown', event => {
      if (list.dataset.viewV69 !== 'grid' || event.key !== 'Enter') return;
      const card = event.target.closest('.wish-card');
      if (card?.dataset.wishId && event.target === card) showRequest(card.dataset.wishId);
    });
  }
  if (!feeds.length) return;
  function apply(view) {
    for (const { list, row } of feeds) {
      list.dataset.viewV69 = view;
      for (const button of row.querySelectorAll('button[data-view-v69]')) button.setAttribute('aria-pressed', String(button.dataset.viewV69 === view));
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('.view-toggle-v69 button[data-view-v69]');
    if (!button) return;
    try { localStorage.setItem(KEY, button.dataset.viewV69); } catch { /* хранилище недоступно */ }
    apply(button.dataset.viewV69);
  });
  /* В плитке кнопки «Подробнее» нет: карточка открывается нажатием в любом месте. */
  window.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const card = event.target.closest?.('[data-view-v69="grid"] > .wish-card');
    if (!card || event.target.closest('button:not(.photo-retry-v51),a,input,select,details')) return;
    const id = card.dataset.wishId;
    if (!id || typeof showRequest !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    showRequest(id);
  }, true);
  apply(read());
})();
