/* Гимми 63.0 — системная кнопка «Назад» (браузер, жест Android, PWA) возвращает на предыдущий экран приложения. */
(() => {
  if (!window.history?.pushState) return;
  const KEY = 'gimiBackV63';
  let hasEntry = !!history.state?.[KEY];
  let pendingRemoval = false;
  let handling = false;
  let timer = 0;

  const overlayOpen = () => !!$('overlay')?.classList.contains('show');
  const catalogFiltersOpen = () => { const node = $('catalogFilterOverlayV2321'); return !!node && !node.hidden; };
  const homeFiltersOpen = () => { const node = $('homeFiltersV231'); return !!node && !node.hidden; };
  const photoOpen = () => !!$('photoViewerV56');
  const canGoBack = () => photoOpen() || catalogFiltersOpen() || homeFiltersOpen() || overlayOpen() || viewFramesV50.length > 0 || mode !== 'home';

  async function goBack() {
    if (photoOpen()) return closePhotoViewerV56();
    if (catalogFiltersOpen()) return closeCatalogFiltersV2321();
    if (homeFiltersOpen()) return closeHomeFiltersV232();
    if (overlayOpen() || viewFramesV50.length) return arrowBackV50();
    if (mode !== 'home') return navigate('home');
  }

  /* Держим ровно одну служебную запись истории, пока в приложении есть куда возвращаться. */
  function sync() {
    if (handling || pendingRemoval) return;
    const can = canGoBack();
    if (can && !hasEntry) {
      history.pushState({ ...(history.state || {}), [KEY]: 1 }, '');
      hasEntry = true;
    } else if (!can && hasEntry) {
      hasEntry = false;
      pendingRemoval = true;
      history.back();
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(sync, 80);
  }

  addEventListener('popstate', async event => {
    if (pendingRemoval) {
      pendingRemoval = false;
      hasEntry = !!event.state?.[KEY];
      schedule();
      return;
    }
    if (event.state?.[KEY]) {
      /* Кнопка «Вперёд»: запись снова активна, экран не меняем. */
      hasEntry = true;
      schedule();
      return;
    }
    hasEntry = false;
    if (handling) return;
    handling = true;
    try {
      await goBack();
    } catch (error) {
      console.warn('Гимми: не удалось вернуться назад', error);
    } finally {
      handling = false;
      schedule();
    }
  });

  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  schedule();
})();
