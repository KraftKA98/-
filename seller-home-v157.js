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
      nav.innerHTML = '<button type="button" data-action="seller-tab-v157" data-tab="demand">Спрос для меня</button><button type="button" data-action="seller-tab-v157" data-tab="offers" aria-current="page">Мои предложения</button><button type="button" data-action="seller-tab-v157" data-tab="settings">Настройки</button>';
      (document.getElementById('draftViewToggleV59') || bar).after(nav);
    };
    new MutationObserver(syncSellerTabsV157).observe(tab, { attributes: true, attributeFilter: ['class'] });
    syncSellerTabsV157();
  }
})();
