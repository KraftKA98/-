/* ГИММИ 152 — вкладки каталога «Лента · Карта спроса · Вместе дешевле». Здесь только загрузчик: основной код
   (catalog-feed-v152.js) приходит отдельно — когда открывают каталог или когда браузер свободен. */
(() => {
  let work = null;
  const load = () => work || (work = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = './catalog-feed-v152.js?v=153.0.0';
    s.onload = ok;
    s.onerror = () => { s.remove(); work = null; fail(); };
    document.head.append(s);
  }));
  window.catalogV152 = { load };
  if (typeof renderCatalog === 'function') {
    const base = renderCatalog;
    renderCatalog = function () {
      const out = base.apply(this, arguments);
      if (!window.catalogFeedV152 && typeof mode !== 'undefined' && mode === 'catalog') load().catch(() => {});
      return out;
    };
  }
  const idle = window.requestIdleCallback || (f => setTimeout(f, 2500));
  addEventListener('load', () => idle(() => load().catch(() => {}), { timeout: 5000 }), { once: true });
})();
