/* ГИММИ 157.7 · CL2-UX-11: вид желания после выбора продавца.
   Покупателю сверху — карточка выбранного предложения с «Открыть сделку» и «Написать»;
   остальные предложения и элементы сравнения свёрнуты в «Другие предложения (N)».
   Ничего не удаляется: всё раскрывается одной кнопкой. Отказ от сделки — в окне сделки, как раньше.
   Новый аудит, п. 450: сделка сорвалась — здесь же «Есть ещё N предложений» и «Выбрать другого продавца»,
   а у продавца — вопрос «Цена ещё в силе?» с ответами «Да» и «Уже нет». */
(() => {
  'use strict';
  const H = gimmiCore.html;
  /* Сорванная сделка: чем продолжить. Рисуется на желании и в окне отменённой сделки (deal-rules-v164.js). */
  const again = {
    markup(s) {
      if (s.why) return H`<p class="notice small">${s.why}.</p>`;
      const n = Number(s.others) || 0, count = gimmiCore.plural(n, 'предложение', 'предложения', 'предложений');
      const text = s.open
        ? n ? `Желание снова открыто: ${count}.` : 'Желание снова открыто. Новые предложения придут в уведомлениях.'
        : n ? `Есть ещё ${count}. Желание откроется снова с прежними условиями, а продавцы получат вопрос, в силе ли цена.`
          : 'Других предложений пока нет. Желание откроется снова с прежними условиями, и продавцы смогут предложить свои варианты.';
      return H`<p class="small">${text}</p><button type="button" class="btn block" data-main-action-v51 data-action="deal-again" data-request="${s.request_id}" data-open="${s.open ? '1' : ''}">${n ? 'Выбрать другого продавца' : s.open ? 'Открыть желание' : 'Открыть желание снова'}</button>`;
    },
    notice(n) {
      return H`<button class="btn" data-action="price-answer" data-offer="${n.offer_id}" data-ok="1" data-notice="${n.id}">Да, цена в силе</button> <button class="btn ghost" data-action="price-answer" data-offer="${n.offer_id}" data-ok="" data-notice="${n.id}">Уже нет</button>`;
    },
    // Строка у предложения: покупателю — ответ продавца, продавцу — сам вопрос, пока он не ответил «да».
    offer(o, a) {
      if (!a || gimmiCore.dealOf(o.request_id, o.id)) return '';
      const mine = o.seller_id === user?.id, day = new Date(a.at).toLocaleDateString('ru-RU');
      if (a.answer) return H`<p class="small muted">${mine ? 'Ты подтвердил цену' : 'Продавец подтвердил цену'} ${day}</p>`;
      const off = a.reason && (a.reason === 'sold' ? 'товар продан' : mine ? 'ты передумал' : 'передумал'); // п. 759
      if (off && !mine) return H`<p class="small"><b>Продавец снял предложение:</b> ${off}. Выбрать его нельзя, переписка сохранена.</p>`;
      if (!mine) return H`<p class="small muted">${a.answer === false ? 'Продавец ответил: предложение уже не в силе' : 'Спросили продавца, в силе ли цена'}</p>`;
      const no = a.answer === null && H`<button type="button" class="mini-link" data-action="price-answer" data-offer="${o.id}" data-ok="">Уже нет</button>`;
      return H`<p class="small">${off ? `Ты снял предложение: ${off}. Покупатель не может его выбрать.` : a.answer === false ? 'Ты ответил, что предложение уже не в силе.' : 'Покупатель снова выбирает. Твоя цена ещё в силе?'}</p><button type="button" class="mini-link" data-action="price-answer" data-offer="${o.id}" data-ok="1">${a.answer === false ? 'Цена снова в силе' : 'Да, цена в силе'}</button> ${no || ''}`;
    }
  };
  window.gimmiAgain = again;
  gimmiCore.actions.on('deal-again', el => workspaceBusy(el, async actor => {
    const id = el.dataset.request;
    if (!el.dataset.open) await gimmiCore.rpc('hochu_request_set_status_v220', { p_request_id: id, p_status: 'open' }, { retry: 0, module: 'chosen-v157' });
    if (user?.id !== actor) return;
    closeModal();
    /* п. 715: сервер ответил — желание открыто; показываем сразу, остальное обновится в фоне */
    const r = requests.find(x => x.id === id);
    if (r) r.status = 'open';
    void refreshAll();
    showRequest(id);
    scrollToOffersV51();
    if (!el.dataset.open) toast('Желание снова открыто — выбери другого продавца');
  }));
  gimmiCore.actions.on('price-answer', el => workspaceBusy(el, async actor => {
    const { offer, ok, notice } = el.dataset;
    await gimmiCore.rpc('gimmi_offer_price_answer', { p_offer_id: offer, p_ok: !!ok }, { retry: 0, module: 'chosen-v157' });
    if (user?.id !== actor) return;
    toast(ok ? 'Покупатель увидит, что цена в силе' : 'Покупатель увидит, что предложение уже не в силе');
    const o = offers.find(x => x.id === offer);
    if (o) void hydrateTradeOffersV55([o]).then(() => document.dispatchEvent(new Event('gimmi:states')));
    if (!notice) return;
    const { error } = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notice).eq('recipient_id', actor);
    if (error) throw error;
    await loadNotifications();
    if (user?.id === actor && $('noticePanelV36')) renderNotificationsV36();
  }));
  function apply(id, box) {
    const r = (typeof requests !== 'undefined' ? requests : []).find(x => x.id === id);
    const d = (typeof deals !== 'undefined' ? deals : []).find(x => x.request_id === id && x.status !== 'cancelled');
    box.querySelector(':scope > .chosen-top-v157')?.remove();
    if (!r || !d || r.buyer_id !== user?.id) {
      box.classList.remove('chosen-v157', 'chosen-open-v157');
      if (r?.buyer_id === user?.id && gimmiCore.dealOf(id)) {
        const top = document.createElement('section');
        top.className = 'card chosen-top-v157';
        const n = offers.filter(o => o.request_id === id && !deals.some(x => x.offer_id === o.id)).length;
        top.innerHTML = H`<p class="chosen-kicker-v157">Сделка отменена</p>${again.markup({ request_id: id, open: false, others: n })}`;
        box.prepend(top);
      }
      return;
    }
    const o = (typeof offers !== 'undefined' ? offers : []).find(x => x.id === d.offer_id);
    const others = box.querySelectorAll('.detailed-offer:not([data-offer-id="' + CSS.escape(d.offer_id) + '"])').length;
    const card = box.querySelector('.detailed-offer[data-offer-id="' + CSS.escape(d.offer_id) + '"]');
    card?.classList.add('is-chosen-v157');
    const seller = (card?.querySelector('.mini-link[data-on-click^="showSeller"]')?.textContent || '').replace(/\s*→\s*$/, '').trim();
    box.classList.add('chosen-v157');
    const top = document.createElement('section');
    top.className = 'card chosen-top-v157';
    top.innerHTML = H`<p class="chosen-kicker-v157">${d.status === 'completed' ? 'Сделка завершена' : 'Ты выбрал продавца'}</p>
      <div class="chosen-mini-v157"><b>${seller && seller !== 'Профиль продавца' ? seller : 'Продавец'}</b><span>${o?.price != null ? gimmiCore.money(o.price) : ''}</span></div>
      <div class="chosen-acts-v157"><button type="button" class="btn" data-action="chosen-deal" data-deal="${d.id}">Открыть сделку</button><button type="button" class="btn ghost" data-action="chosen-chat" data-offer="${d.offer_id}">Написать</button></div>
      ${others ? H`<button type="button" class="btn ghost block chosen-more-v157" data-action="chosen-more" aria-expanded="false">Другие предложения (${others})</button>` : ''}`;
    box.prepend(top);
  }
  gimmiCore.hooks.on('request:shown', ({ id, request }) => {
    const box = document.getElementById('requestOffers');
    if (!request || !box) return;
    apply(id, box);
    // Блок предложений перерисовывается после загрузки — следим только за ним самим.
    const mo = new MutationObserver(() => {
      if (!box.isConnected) return mo.disconnect();
      if (!box.querySelector(':scope > .chosen-top-v157') && box.dataset.requestId === id) apply(id, box);
    });
    mo.observe(box, { childList: true });
    // ГИММИ 158 (AUDIT-132): окно закрыли — наблюдатель больше не нужен (раньше ждал следующей перерисовки).
    gimmiCore.hooks.once('modal:closed', () => mo.disconnect(), { module: 'chosen-v157' });
  }, { module: 'chosen-v157' });
  // п. 477: заблокировал человека, с которым идёт сделка, — вопрос, отменить ли её (deal-rules-v164.js, по требованию).
  gimmiCore.hooks.on('user:blocked', ({ id }) => gimmiCore.lazy('deal-rules-v164.js', () => window.gimmiDealRules).then(r => r.blocked(id)), { module: 'chosen-v157' });
  gimmiCore.actions.on('chosen-deal', el => { if (typeof openDealFlow === 'function') openDealFlow(el.dataset.deal); });
  gimmiCore.actions.on('chosen-chat', el => { if (typeof openChat === 'function') openChat(el.dataset.offer); });
  gimmiCore.actions.on('chosen-more', el => {
    const box = el.closest('#requestOffers'); if (!box) return;
    const open = box.classList.toggle('chosen-open-v157');
    el.setAttribute('aria-expanded', String(open));
    if (!el.dataset.label) el.dataset.label = el.textContent;
    el.textContent = open ? 'Свернуть другие предложения' : el.dataset.label;
  });
})();
