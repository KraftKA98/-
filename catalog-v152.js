/* ГИММИ 152 — вкладки каталога «Лента · Карта спроса · Вместе дешевле». Здесь только загрузчик: основной код
   (catalog-feed-v152.js) приходит отдельно — когда открывают каталог или при наведении на переход в него. */
(() => {
  let work = null;
  const load = () => work || (work = gimmiCore.lazy('catalog-feed-v152.js').catch(error => { work = null; throw error; }));
  window.catalogV152 = { load };
  /* ГИММИ 159 (AUDIT-023): подписчик catalog:after вместо обёртки renderCatalog. */
  gimmiCore.hooks.on('catalog:after', ctx => {
    if (!ctx.error && !window.catalogFeedV152 && typeof mode !== 'undefined' && mode === 'catalog') load().catch(() => {});
  }, { order: 200, module: 'catalog-v152' });
  function intent(event) {
    if(!work && event.target.closest?.('[data-page="catalog"],[data-work="catalog"]'))load().catch(()=>{});
  }
  for (const name of ['pointerover','focusin','pointerdown']) document.addEventListener(name,intent,{passive:true});
  /* 164.3.65 (аудит, п. 064): когда главная загружена и браузер свободен, модуль подгружается заранее. Раньше он приходил
     после перехода, и каталог рисовался дважды: сначала прежним списком, через секунду — лентой. На медленной сети и
     при экономии трафика заранее не грузим — как раньше, по переходу. */
  let planned = false;
  gimmiCore.hooks.on('refresh:done', () => {
    if (planned || work || gimmiCore.slowNet()) return;
    planned = true;
    const go = () => load().catch(e => gimmiCore.report('catalog_preload', 'catalog-v152', e));
    if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 6000 });
    else setTimeout(go, 3000);
  }, { order: 900, module: 'catalog-v152' });
})();
