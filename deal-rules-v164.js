// ГИММИ (новый аудит): правила сделки в её окне — что делать, когда обычный шаг недоступен.
//  · п. 450 — сделка сорвалась: «Есть ещё N предложений» и «Выбрать другого продавца».
// Подгружается при открытии сделки (gimmiCore.lazy в deal-flow.js), в стартовый объём не входит.
// Данные — поля ответа deal_get; next(s, main) возвращает замену блока «Следующий шаг» или '' (оставить обычный).
(() => {
  const ghost = main => String(main).replace('class="btn block"', 'class="btn ghost block"');

  function next(s, main) {
    if (s.stage === 'cancelled' && s.is_buyer && s.again) {
      const more = /data-action="review-failed"/.test(main) ? ghost(main) : '';
      return window.gimmiAgain.markup({ ...s.again, request_id: s.request_id }) + more;
    }
    return '';
  }

  window.gimmiDealRules = { next };
})();
