/* ГИММИ 164 (новый аудит): предложение продавца после отправки. Код кабинета (build.mjs), окна — по требованию.
   п. 455: пока продавца не выбрали, он может изменить цену, условия и срок (offer-edit-v164.js), до пяти раз; покупатель
   видит «Цена изменена: было → стало». Данные — поле edit в hochu_trade_v55('meta'). */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html;
  const meta = o => tradeOfferMetaV55.get(o.id)?.edit;
  /* Строка о последней смене цены: рост выделен. Цену потом сменили иначе (торги, скидка) — строки нет.
     exact — время числом: лист предложения перерисовывается при любом изменении разметки, «5 мин назад» меняло бы её зря. */
  function changed(o, exact) {
    const e = meta(o);
    if (!e?.was || Number(e.now) !== Number(o.price)) return '';
    return String(H`<p class="${e.now > e.was ? 'expired-v55' : ''}" data-price-changed>Цена изменена: ${C.money(e.was).replace(/\s*₽$/, '')} → <b>${C.money(e.now)}</b>, ${exact ? new Date(e.price_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : C.ago(e.price_at)}</p>`);
  }
  /* Кнопка продавцу: желание открыто, никого не выбрали, торги не идут. */
  function tools(o, cls = 'mini-link') {
    const r = requests.find(x => x.id === o.request_id);
    if (!user || o.seller_id !== user.id || r?.status !== 'open' || r.is_hidden || C.dealOf(r.id) || !auctionSelectionAllowed(r.id)) return '';
    if (meta(o)?.used >= 5) return '<span class="small muted">Пять правок сделаны. О другом договорись в переписке.</span>';
    return String(H`<button type="button" class="${cls}" data-action="offer-edit" data-offer="${o.id}">Изменить предложение</button>`);
  }
  C.actions.on('offer-edit', el => C.lazy('offer-edit-v164.js', () => window.gimmiOfferEdit).then(m => m.open(el.dataset.offer, !!el.closest('.chat-modal'))).catch(e => toast(C.humanError(e))));
  window.gimmiOffers = { changed, tools };
})();
