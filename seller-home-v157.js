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
})();
