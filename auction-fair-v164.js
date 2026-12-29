// ГИММИ (новый аудит, п. 568): ложная ставка не срывает торги.
//  · в панели торгов — что стало со своей ставкой (отклонена, отозвана, на проверке), «Отозвать ставку» в первые
//    10 минут, история снятых ставок и подсказка покупателю, как снять ложную цену;
//  · перед отправкой цены вдвое ниже лучшей или ниже трети бюджета — вопрос «Точно 1 ₽ за всё?».
// Загружается по требованию (fair-entry-v164.js) в точках ядра auction:shown и auction:form; в стартовый объём не входит.
(() => {
  'use strict';
  const H = gimmiCore.html;
  const when = at => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const WHAT = {
    rejected: m => `покупатель отклонил ${m.own ? 'твою ставку' : 'ставку'} ${money(m.price)}`,
    restored: m => `покупатель вернул ${m.own ? 'твою ставку' : 'ставку'} ${money(m.price)} в торги`,
    withdrawn: m => `${m.own ? 'ты отозвал' : 'продавец отозвал'} ставку ${money(m.price)}`,
    rebid: m => `${m.own ? 'ты поставил' : 'продавец поставил'} цену заново: ${money(m.price)}`
  };
  const OWN = {
    rejected: 'Покупатель отклонил твою ставку — в торгах она не участвует.',
    withdrawn: 'Ты отозвал ставку. Поставь цену заново, пока идут торги.',
    review: 'Твоя ставка на проверке и пока не участвует в торгах.',
    offer_removed: 'Ты снял предложение. Оно не участвует в итогах торгов.',
    paused: 'Твоя ставка сейчас не участвует в торгах.'
  };

  function markup(request, state) {
    const mine = request.buyer_id === user?.id, active = state.status === 'active', marks = state.marks || [];
    const own = !mine && OWN[state.own_state] ? H`<p class="notice small" data-fair-own>${OWN[state.own_state]}</p>` : '';
    const undo = state.can_withdraw
      ? H`<button type="button" class="btn ghost block" data-action="auction-withdraw" data-offer="${state.own_offer_id}" data-price="${state.own_price}">Отозвать ставку</button><p class="small muted">Если ошибся в цене: до ${new Date(state.withdraw_until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}, один раз за торги.</p>`
      : '';
    const hint = mine && active && Number(state.offer_count) > 0
      ? H`<p class="small muted" data-fair-hint>Ставка похожа на шутку или ошибку? Нажми «Отклонить с причиной» у этого предложения — лучшая цена пересчитается, и продавцы смогут торговаться дальше.</p>`
      : '';
    const rows = marks.map(m => H`<li>${when(m.at)} — ${(WHAT[m.kind] || (() => 'ставка изменена'))(m)}${m.reason ? ': ' + m.reason : ''}${m.note ? ' («' + m.note + '»)' : ''}</li>`);
    const history = rows.length
      ? H`<details data-fair-marks${marks.some(m => m.own) ? ' open' : ''}><summary class="small">Снятые ставки · ${rows.length}</summary><ul class="small muted">${rows}</ul></details>`
      : '';
    return String(H`${own}${undo}${hint}${history}`);
  }

  function paint({ panels, request, state }) {
    for (const panel of panels) {
      if (!panel.isConnected) continue;
      panel.querySelector('[data-fair]')?.remove();
      const html = markup(request, state);
      if (html) {
        const box = document.createElement('div');
        box.dataset.fair = '';
        box.innerHTML = html;
        panel.append(box);
      }
      const bid = panel.querySelector('[data-auction-bid]');
      if (bid && state.own_state === 'withdrawn') bid.textContent = 'Поставить цену заново';
    }
  }

  /* Вопрос перед отправкой подозрительно низкой цены. Слушатель стоит на самой форме в фазе перехвата, поэтому срабатывает
     раньше обычной отправки; после «Да» форма отправляется ещё раз уже без вопроса. */
  function guard({ form, state }) {
    if (!form || form.dataset.fairGuard) return;
    form.dataset.fairGuard = '1';
    const request = requests.find(r => r.id === state.request_id);
    form.addEventListener('submit', event => {
      const price = Number(form.elements.price?.value), best = Number(state.best_price), budget = Number(request?.budget);
      const low = price > 0 && ((state.best_price != null && price < best / 2) || (budget > 0 && price < budget / 3));
      if (!low || form.dataset.fairSure === String(price)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      gimmiCore.ask({
        input: false,
        title: `Точно ${money(price)} за всё?`,
        text: (state.best_price != null ? `Лучшая цена сейчас — ${money(best)}. ` : budget > 0 ? `Бюджет покупателя — ${money(budget)}. ` : '') +
          'Поднять цену потом нельзя. Ошибочную ставку можно отозвать только в первые 10 минут.',
        ok: 'Да, цена верная',
        cancel: 'Исправить цену'
      }).then(yes => {
        if (!form.isConnected) return;
        if (!yes) return form.elements.price.focus();
        form.dataset.fairSure = String(price);
        form.requestSubmit();
      });
    }, true);
  }

  gimmiCore.actions.on('auction-withdraw', async el => {
    const id = el.dataset.offer, offer = offers.find(o => o.id === id);
    if (!offer || el.disabled || !requireAuth()) return;
    const yes = await gimmiCore.ask({
      input: false,
      title: `Отозвать ставку ${money(el.dataset.price)}?`,
      text: 'Если до этого ты уже ставил цену выше, она вернётся. Если это первая ставка — она перестанет участвовать, и ты поставишь цену заново. Отозвать можно один раз за торги.',
      ok: 'Отозвать ставку'
    });
    if (!yes) return;
    const owner = user.id;
    el.disabled = true;
    try {
      const data = await gimmiCore.rpc('gimmi_auction_withdraw', { p_offer_id: id }, { retry: 0, module: 'auction-fair' });
      if (user?.id !== owner) return;
      auctionStore(data, owner);
      offer.price = data.own_price;
      toast('Ставка отозвана');
      await loadAuctionPanel(offer.request_id);
    } catch (error) {
      toast(error.message || 'Не удалось отозвать ставку');
      if (el.isConnected) el.disabled = false;
    }
  });

  window.gimmiAuctionFair = { paint, guard, markup };
})();
