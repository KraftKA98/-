// ГИММИ (новый аудит): правила сделки в её окне — что делать, когда обычный шаг недоступен.
//  · п. 450 — сделка сорвалась: «Есть ещё N предложений» и «Выбрать другого продавца»;
//  · п. 456 — «Согласовано 45 000 ₽, было 52 990 ₽»; модератору — сделки, где цена не равна цене чека.
// Подгружается при открытии сделки (gimmiCore.lazy в deal-flow.js), в стартовый объём не входит.
// Данные — поля ответа deal_get; next(s, main) возвращает замену блока «Следующий шаг» или '' (оставить обычный).
(() => {
  const H = gimmiCore.html, money = gimmiCore.money;
  const ghost = main => String(main).replace('class="btn block"', 'class="btn ghost block"');

  function next(s, main) {
    if (s.stage === 'cancelled' && s.is_buyer && s.again) {
      const more = /data-action="review-failed"/.test(main) ? ghost(main) : '';
      return window.gimmiAgain.markup({ ...s.again, request_id: s.request_id }) + more;
    }
    return '';
  }

  /* Согласованная скидка или вариант автоторга: новая цена и прежняя рядом. Нет прежней — '' (обычная цена). */
  const agreed = (price, was) =>
    Number(was) > Number(price) ? String(H`Согласовано ${money(price)}, <small class="muted">было <s>${money(was)}</s></small>`) : '';

  function gaps(v) {
    if (!v.host.isConnected) return;
    const rows = v.data.price_gaps.map(
      g => H`<li><button type="button" class="mini-link" data-action="gap-open" data-deal="${g.deal_id}">${g.title}</button> <span class="small muted">в сделке ${money(g.deal_price)}, в чеке ${money(g.receipt_price)} · ${new Date(g.selected_at).toLocaleDateString('ru-RU')}</span></li>`
    );
    v.host.insertAdjacentHTML(
      'beforeend',
      String(H`<details class="card" data-price-gaps><summary>Цена сделки не равна цене чека: ${rows.length}</summary><p class="small muted">Стороны согласовали скидку, а в условиях осталась прежняя цена. Сайт сам сумму не меняет.</p><ul>${rows}</ul></details>`)
    );
  }
  gimmiCore.actions.on('gap-open', el => openDealProtection(el.dataset.deal));

  window.gimmiDealRules = { next, agreed, gaps };
})();
