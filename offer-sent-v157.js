/* ГИММИ 157.7 · CL2-UX-03: итог после отправки предложения.
   Вверху раздела «Чаты» — карточка: что произошло, мини-карточка предложения,
   «Открыть переписку» и «Найти ещё покупателей» (лента в той же категории).
   Карточка не перекрывает экран и закрывается кнопкой ×. */
(() => {
  'use strict';
  const H = gimmiCore.html;
  function paint({ requestId, offerId, price }) {
    const page = document.getElementById('inbox');
    if (!page) return;
    page.querySelector('.offer-sent-v157')?.remove();
    const r = (typeof requests !== 'undefined' ? requests : []).find(x => x.id === requestId);
    const box = document.createElement('section');
    box.className = 'card offer-sent-v157';
    box.setAttribute('role', 'status');
    box.innerHTML = H`<div class="offer-sent-head-v157"><b>Предложение отправлено покупателю</b><button type="button" class="offer-sent-x-v157" data-action="offer-sent-close" aria-label="Закрыть итог">×</button></div>
      <p class="small muted">Обычно отвечают в течение дня. Ответ придёт сюда, в «Чаты», и в уведомления.</p>
      <div class="offer-sent-mini-v157"><span>${r?.title || 'Желание покупателя'}</span><b>${price != null && price !== '' ? gimmiCore.money(price) : ''}</b></div>
      <div class="offer-sent-acts-v157"><button type="button" class="btn" data-action="offer-sent-chat" data-offer="${offerId || ''}">Открыть переписку</button><button type="button" class="btn ghost" data-action="offer-sent-more" data-category="${r?.category || ''}">Найти ещё покупателей</button></div>`;
    const head = page.querySelector('h2');
    head ? head.after(box) : page.prepend(box);
  }
  gimmiCore.hooks.on('offer:sent', paint, { module: 'offer-sent-v157' });
  gimmiCore.actions.on('offer-sent-close', el => el.closest('.offer-sent-v157')?.remove());
  gimmiCore.actions.on('offer-sent-chat', el => {
    const id = el.dataset.offer;
    el.closest('.offer-sent-v157')?.remove();
    if (id && typeof openChat === 'function') openChat(id);
  });
  gimmiCore.actions.on('offer-sent-more', el => {
    const cat = el.dataset.category;
    el.closest('.offer-sent-v157')?.remove();
    // Лента каталога в той же категории — там похожие желания других покупателей.
    if (cat && typeof setCategory === 'function') setCategory(cat); else navigate('catalog');
  });
})();
