/* ГИММИ 164 (новый аудит): предложение продавца после отправки. Код кабинета (build.mjs), окна — по требованию.
   п. 455: пока продавца не выбрали, он может изменить цену, условия и срок (offer-edit-v164.js), до пяти раз; покупатель
   видит «Цена изменена: было → стало». Данные — поле edit в hochu_trade_v55('meta').
   пп. 515, 516: «придержать» и «отвечу позже» рисует offer-pact-v164.js, п. 501: итог отправки — offer-sent-v157.js. */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html;
  const meta = o => tradeOfferMetaV55.get(o.id)?.edit;
  /* Строка о последней смене цены: рост выделен. Цену потом сменили иначе (торги, скидка) — строки нет.
     exact — время числом: лист предложения перерисовывается при любом изменении разметки, «5 мин назад» меняло бы её зря. */
  function changed(o, exact) {
    const e = meta(o);
    if (!e?.was || Number(e.now) !== Number(o.price)) return '';
    return String(H`<p class="${e.now > e.was ? 'expired-v55' : ''}" data-price-changed>Цена изменена: ${C.money(e.was).replace(/\s*₽$/, '')} → <b>${C.money(e.now)}</b>, ${exact ? C.until(e.price_at) : C.ago(e.price_at)}</p>`);
  }
  /* Кнопка продавцу: желание открыто, никого не выбрали, торги не идут. */
  function tools(o, cls = 'mini-link') {
    const r = requests.find(x => x.id === o.request_id);
    if (!user || o.seller_id !== user.id || r?.status !== 'open' || r.is_hidden || C.dealOf(r.id) || !auctionSelectionAllowed(r.id)) return '';
    const button = (action, text) => H`<button type="button" class="${cls}" data-action="${action}" data-offer="${o.id}">${text}</button>`;
    const off = !tradeOfferMetaV55.get(o.id)?.again?.reason && button('offer-off', 'Снять предложение') || ''; // п. 759
    if (meta(o)?.used >= 5) return String(H`<span class="small muted">Пять правок сделаны. О другом договорись в переписке.</span> ${off}`);
    return String(H`${button('offer-edit', 'Изменить предложение')} ${off}`);
  }
  const edit = fn => C.lazy('offer-edit-v164.js', () => window.gimmiOfferEdit).then(fn).catch(e => toast(C.humanError(e)));
  C.actions.on('offer-edit', el => edit(m => m.open(el.dataset.offer, !!el.closest('.chat-modal'), el.dataset.field)));
  C.actions.on('offer-off', el => edit(m => m.off(el.dataset.offer, el.dataset.why, el)));
  const pact = () => C.lazy('offer-pact-v164.js', () => window.gimmiPact);
  const safe = (work, code) => work.catch(e => C.report(code, 'seller-offer-v164', e));
  /* Просьба придержать: пока файла нет — пусто, после загрузки блоки статуса перерисовываются. Нужна автору желания и продавцу, которого просят. */
  const hold = o => {
    if (window.gimmiPact) return gimmiPact.hold(o);
    if (user && (tradeOfferMetaV55.get(o.id)?.hold || requests.find(r => r.id === o.request_id)?.buyer_id === user.id)) safe(pact().then(() => { renderTradeOffersV55(); document.dispatchEvent(new Event('gimmi:states')); }), 'offer-pact');
    return '';
  };
  C.hooks.on('request:shown', ({ id, request }) => {
    if (user && request?.status === 'open') safe(pact().then(m => { renderTradeOffersV55(); return m.wish(id); }), 'offer-pact');
    if (user && offers.some(o => o.request_id === id && o.seller_id === user.id)) safe(C.lazy('offer-rows-v164.js', () => window.gimmiOfferRows).then(m => m.ownAll()), 'offer-own'); // п. 666
  }, { order: 190, module: 'seller-offer-v164' });
  C.hooks.on('offer:sent', x => safe(C.lazy('offer-sent-v157.js', () => window.gimmiOfferSent).then(m => m.paint(x)), 'offer-sent'));
  const reuseNotices=(rows,host)=>{if(rows.some(n=>n.offer_id))void C.lazy('offer-edit-v164.js',()=>window.gimmiOfferEdit).then(m=>m.reuseNotices(rows,host)).catch(e=>C.report('reoffer-notices','seller-offer-v164',e));};
  window.gimmiOffers = { changed, tools, hold, pact, reuseNotices };
})();
