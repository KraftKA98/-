/* ГИММИ 152 — вкладки каталога «Лента · Карта спроса · Вместе дешевле». Здесь только загрузчик: основной код
   (catalog-feed-v152.js) приходит отдельно — когда открывают каталог или при наведении на переход в него. */
(() => {
  let work = null;
  const load = () => work || (work = gimmiCore.lazy('catalog-feed-v152.js').catch(error => { work = null; throw error; }));
  window.catalogV152 = { load };
  if (typeof renderCatalog === 'function') {
    const base = renderCatalog;
    renderCatalog = function () {
      const out = base.apply(this, arguments);
      if (!window.catalogFeedV152 && typeof mode !== 'undefined' && mode === 'catalog') load().catch(() => {});
      return out;
    };
  }
  function intent(event) {
    if(!work && event.target.closest?.('[data-page="catalog"],[data-work="catalog"]'))load().catch(()=>{});
  }
  for (const name of ['pointerover','focusin','pointerdown']) document.addEventListener(name,intent,{passive:true});
})();
