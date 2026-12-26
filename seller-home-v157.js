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
  /* Новый аудит, п. 502: на вкладке «Предложения» — кнопка «Кабинет» в заголовке вместо второго ряда вкладок.
     Наблюдатель — только на кнопке вкладки «Предложения» (класс active), без опросов. */
  const tab = document.getElementById('tabOffers'), links = document.querySelector('#activity .activity-links-v158');
  if (tab && links) {
    links.insertAdjacentHTML('beforeend', '<button class="btn ghost" type="button" id="activityDeskV164" data-action="seller-tab-v157" data-tab="settings" aria-label="Кабинет продавца">Кабинет</button>');
    const desk = links.lastChild, sync = () => { desk.hidden = !tab.classList.contains('active'); };
    new MutationObserver(sync).observe(tab, { attributes: true, attributeFilter: ['class'] });
    sync();
  }
})();
