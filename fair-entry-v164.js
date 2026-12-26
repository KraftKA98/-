// ГИММИ (новый аудит): входы в разделы торгов и совместных покупок, которые нужны только вошедшему и не при каждом заходе.
// Здесь только подписчики точек ядра; сами окна и подсказки — в файлах по требованию.
//  · п. 568 — торги: снятые ставки, «Отозвать ставку», вопрос о слишком низкой цене (auction-fair-v164.js).
(() => {
  'use strict';
  const fair = () => gimmiCore.lazy('auction-fair-v164.js', () => window.gimmiAuctionFair);
  const fail = e => gimmiCore.report('fair_entry', 'fair-entry-v164', e);
  gimmiCore.hooks.on('auction:shown', c => { if (c.state.status !== 'none') fair().then(m => m.paint(c)).catch(fail); }, { module: 'fair-entry-v164' });
  gimmiCore.hooks.on('auction:form', c => { fair().then(m => m.guard(c)).catch(fail); }, { module: 'fair-entry-v164' });
})();
