/* CL2-UX-07: один «Кабинет продавца» с тремя разделами. Вкладки стоят на странице подходящего спроса и в окне
   инструментов продавца и ведут в прежние экраны: подборку спроса, «Мои дела → Предложения» и настройки кабинета. */
(() => {
  const open = {
    demand: () => openSellerMatches(),
    offers: () => { navigate('activity'); setActivityV34('offers'); },
    settings: () => openSellerCabinetV36()
  };
  gimmiCore.actions.on('seller-tab-v157', (el) => {
    const go = open[el.dataset.tab];
    if (!go || el.getAttribute('aria-current') === 'page') return;
    try { go(); } catch (e) { gimmiCore.report('seller-tab', 'seller-home-v157', e); }
  });
  /* ГИММИ 159.4 (AUDIT-094): «Очередь», «Мои торги», «Подборка», «Скрытые» — чипы над списком вместо четырёх широких кнопок;
     ведут в те же окна. Название желания в карточке совпадения открывает его («Подробнее» — нажатием на карточку). */
  const more = { queue: () => queueV149(), auctions: () => openMyAuctions(), discovery: () => openDiscovery(), hidden: () => openHiddenRequests() };
  gimmiCore.actions.on('seller-more-v159', (el) => {
    try { more[el.dataset.go]?.(); } catch (e) { gimmiCore.report('seller-more', 'seller-home-v157', e); }
  });
  gimmiCore.actions.on('match-open-v159', (el) => {
    try { showRequest(el.dataset.id); } catch (e) { gimmiCore.report('match-open', 'seller-home-v157', e); }
  });
  /* 157.11: «Мои дела → Предложения» — тоже раздел кабинета: над списком те же три вкладки, текущая — «Мои предложения».
     Наблюдатель — только на кнопке вкладки «Предложения» (класс active), без опросов. */
  const tab = document.getElementById('tabOffers'), bar = document.querySelector('#activity .activity-tabs-v34');
  if (tab && bar) {
    const syncSellerTabsV157 = () => {
      const on = tab.classList.contains('active');
      let nav = document.getElementById('activitySellerTabsV157');
      if (!on) { nav?.remove(); return; }
      if (nav) return;
      nav = document.createElement('nav');
      nav.id = 'activitySellerTabsV157'; nav.className = 'seller-tabs-v157'; nav.setAttribute('aria-label', 'Разделы кабинета продавца');
      nav.innerHTML = '<button type="button" data-action="seller-tab-v157" data-tab="demand" aria-label="Спрос для меня">Спрос</button><button type="button" data-action="seller-tab-v157" data-tab="offers" aria-current="page" aria-label="Мои предложения">Предложения</button><button type="button" data-action="seller-tab-v157" data-tab="settings">Настройки</button>';
      (document.getElementById('draftViewToggleV59') || bar).after(nav);
    };
    new MutationObserver(syncSellerTabsV157).observe(tab, { attributes: true, attributeFilter: ['class'] });
    syncSellerTabsV157();
  }
})();
