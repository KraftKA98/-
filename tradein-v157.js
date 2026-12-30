/* ГИММИ 157.9 · CL2-NEW-04: «Сдам старый в зачёт».
   Блок в странице желания: покупатель описывает старую вещь (модель, память, состояние), продавец называет
   предварительную оценку, покупатель видит доплату у каждого предложения и может отсортировать по ней.
   Подписчик request:shown и data-action, без обёрток глобальных функций. */
(() => {
  'use strict';
  const H = gimmiCore.html,
    STATE = { excellent: 'отличное', good: 'хорошее', fair: 'есть следы износа' };
  const cache = new Map();
  const tradeRpcV157 = (action, data) =>
    gimmiCore.rpc('gimmi_tradein_v157', { p_action: action, p_data: data }, { module: 'tradein-v157' });
  const say = t => {
    if (typeof toast === 'function') toast(t);
  };
  const { rub: money } = gimmiCore;
  const pay = o => {
    const t = cache.get(o?.request_id),
      e = t?.estimates?.[o.id];
    return e == null ? null : Number(o.price) - Number(e);
  };
  function form(id, t) {
    return H`<form class="tradein-form-v157" data-trade-form="${id}">
      <label class="fieldlabel">Модель<input class="field" name="model" required minlength="2" maxlength="120" value="${t?.model || ''}" placeholder="Например, iPhone 12"></label>
      <label class="fieldlabel">Память или вариант<input class="field" name="memory" maxlength="40" value="${t?.memory || ''}" placeholder="128 ГБ"></label>
      <fieldset class="tradein-state-v157"><legend>Состояние</legend>${Object.entries(STATE).map(([k, v]) => H`<label><input type="radio" name="condition" value="${k}" required ${(t?.condition || 'good') === k ? H.raw('checked') : ''}> ${v}</label>`)}</fieldset>
      <label class="fieldlabel">Что важно знать<input class="field" name="note" maxlength="300" value="${t?.note || ''}" placeholder="Например, есть царапина на корпусе"></label>
      <p class="small muted">Фото старой вещи покажешь продавцу в переписке. Оценка продавца предварительная — окончательная при осмотре.</p>
      <button class="btn" type="submit">Сохранить</button></form>`;
  }
  function block(id, request, t) {
    const mine = request?.buyer_id === user?.id,
      own = (typeof offers !== 'undefined' ? offers : []).find(o => o.request_id === id && o.seller_id === user?.id);
    if (!t)
      return mine && request.status === 'open' && !request.is_hidden
        ? H`<section class="tradein-v157"><button type="button" class="btn ghost block" data-action="trade-edit" data-request="${id}">Сдать старый в зачёт</button><div data-trade-slot></div></section>`
        : '';
    const est = own ? t.estimates?.[own.id] : null;
    return H`<section class="tradein-v157"><h3>Сдаю в зачёт</h3><p><b>${t.model}</b>${t.memory ? ', ' + t.memory : ''} · состояние: ${STATE[t.condition] || t.condition}</p>${t.note ? H`<p class="small muted">${t.note}</p>` : ''}
      ${mine ? H`<div class="row"><button type="button" class="btn ghost" data-action="trade-edit" data-request="${id}">Изменить</button><button type="button" class="btn gray" data-action="trade-clear" data-request="${id}">Убрать</button></div>` : ''}
      ${own ? H`<form class="tradein-est-v157" data-trade-est="${own.id}"><label class="fieldlabel">Твоя оценка старой вещи, ₽<input class="field" name="value" inputmode="numeric" pattern="[0-9 ]*" maxlength="12" value="${est == null ? '' : Math.round(est)}" placeholder="Например, 20000"></label><button class="btn ghost" type="submit">${est == null ? 'Оценить' : 'Изменить оценку'}</button>${est == null ? '' : H`<span class="small">Доплата покупателя: <b>${money(own.price - est)}</b></span>`}</form>` : ''}
      <div data-trade-slot></div></section>`;
  }
  function offerLines(id) {
    const t = cache.get(id),
      box = document.getElementById('requestOffers');
    if (!box || !t || !t.mine) return;
    for (const card of document.querySelectorAll('#requestOffers .detailed-offer[data-offer-id],.g-room-card .detailed-offer[data-offer-id]')) {
      const o = (typeof offers !== 'undefined' ? offers : []).find(x => x.id === card.dataset.offerId),
        p = pay(o);
      card.querySelector('.tradein-pay-v157')?.remove();
      if (p == null) continue;
      const line = document.createElement('p');
      line.className = 'tradein-pay-v157';
      line.innerHTML = H`Зачёт старого: −${money(t.estimates[o.id])} · <b>доплата ${money(p)}</b>`;
      (card.querySelector('.card-primary-v34') || card.lastElementChild)?.before(line);
    }
  }
  async function show(id, request) {
    const m = document.getElementById('modal');
    if (!m || !request) return;
    let t = null;
    try {
      t = await tradeRpcV157('get', { request_id: id });
    } catch (e) {
      gimmiCore.report('trade-get', 'tradein-v157', e);
      return;
    }
    if (!t?.model) t = null; // нет старой вещи: сервер отвечает null (на стенде — пустым объектом)
    if (t) cache.set(id, t);
    else cache.delete(id);
    if (
      !m.isConnected ||
      !m.querySelector('#requestOffers') ||
      (document.getElementById('requestOffers')?.dataset.requestId &&
        document.getElementById('requestOffers').dataset.requestId !== id)
    )
      return;
    m.querySelector('.tradein-v157')?.remove();
    const markup = String(block(id, request, t));
    if (markup) {
      const holder = document.createElement('div');
      holder.innerHTML = markup;
      const anchor = m.querySelector('.wish-offers-v132') || m.querySelector('#requestOffers');
      /* п. 633: у автора наверху — предложения, зачёт под ними; продавцу он нужен до предложения — остаётся сверху. */
      (anchor?.parentElement || m).insertBefore(holder.firstElementChild, (request.buyer_id === user?.id ? anchor?.nextElementSibling : anchor) || null);
    }
    offerLines(id);
  }
  gimmiCore.hooks.on(
    'request:shown',
    ({ id, request }) => {
      void show(id, request);
      const box = document.getElementById('requestOffers');
      if (!box) return;
      const mo = new MutationObserver(() => {
        if (!box.isConnected || box.dataset.requestId !== id) return mo.disconnect();
        offerLines(id);
      });
      mo.observe(box, { childList: true });
      // ГИММИ 158 (AUDIT-132): окно закрыли — наблюдатель больше не нужен (раньше ждал следующей перерисовки).
      gimmiCore.hooks.once('modal:closed', () => mo.disconnect(), { module: 'tradein-v157' });
    },
    { module: 'tradein-v157' }
  );
  const request = id => (typeof requests !== 'undefined' ? requests : []).find(r => r.id === id);
  gimmiCore.actions.on('trade-edit', el => {
    const slot = el.closest('.tradein-v157')?.querySelector('[data-trade-slot]');
    if (!slot) return;
    slot.innerHTML = slot.childElementCount ? '' : String(form(el.dataset.request, cache.get(el.dataset.request)));
    slot.querySelector('input')?.focus();
  });
  gimmiCore.actions.on('trade-clear', async el => {
    if (!confirm('Убрать старую вещь из желания? Оценки продавцов тоже пропадут из сравнения.')) return;
    el.disabled = true;
    try {
      await tradeRpcV157('clear', { request_id: el.dataset.request });
      say('Убрано');
      void show(el.dataset.request, request(el.dataset.request));
    } catch (e) {
      el.disabled = false;
      say(gimmiCore.humanError(e));
    }
  });
  document.addEventListener('submit', async e => {
    const f = e.target.closest?.('[data-trade-form], [data-trade-est]');
    if (!f) return;
    e.preventDefault();
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      if (f.dataset.tradeForm) {
        const d = Object.fromEntries(new FormData(f));
        await tradeRpcV157('set', {
          request_id: f.dataset.tradeForm,
          model: d.model,
          memory: d.memory,
          condition: d.condition,
          note: d.note
        });
        say('Сохранено — продавцы увидят и смогут оценить');
        void show(f.dataset.tradeForm, request(f.dataset.tradeForm));
      } else {
        const raw = String(new FormData(f).get('value') || '').replace(/\D/g, '');
        const o = (typeof offers !== 'undefined' ? offers : []).find(x => x.id === f.dataset.tradeEst);
        await tradeRpcV157('estimate', { offer_id: f.dataset.tradeEst, value: raw });
        say(raw ? 'Оценка сохранена' : 'Оценка убрана');
        if (o) void show(o.request_id, request(o.request_id));
      }
    } catch (err) {
      btn.disabled = false;
      say(gimmiCore.humanError(err));
    }
  });
  /* 157.10: старая вещь — сразу в форме нового желания (сохраняется после публикации, подписчик request:published),
     оценка — сразу в форме предложения (сохраняется после отправки, подписчик offer:sent). */
  let pendingWish = null;
  const pendingEst = new Map();
  function newPart() {
    return String(H`<details class="tradein-new-v157" data-trade-new><summary>Сдам старый в зачёт <span class="small muted">— необязательно</span></summary>
      <p class="small muted">Опиши вещь, которую готов отдать в счёт оплаты: продавцы оценят её, и ты увидишь доплату по каждому предложению.</p>
      <label class="fieldlabel">Модель<input class="field" name="trade_model" maxlength="120" placeholder="Например, iPhone 12"></label>
      <label class="fieldlabel">Память или вариант<input class="field" name="trade_memory" maxlength="40" placeholder="128 ГБ"></label>
      <fieldset class="tradein-state-v157"><legend>Состояние</legend>${Object.entries(STATE).map(([k, v]) => H`<label><input type="radio" name="trade_condition" value="${k}" ${k === 'good' ? H.raw('checked') : ''}> ${v}</label>`)}</fieldset>
      <label class="fieldlabel">Что важно знать<input class="field" name="trade_note" maxlength="300" placeholder="Например, есть царапина на корпусе"></label></details>`);
  }
  // Значения формы запоминаются при отправке: окно закрывается раньше, чем приходит id опубликованного желания.
  document.addEventListener(
    'submit',
    e => {
      const box = e.target.querySelector?.('[data-trade-new]');
      if (!box) return;
      if (box.hidden) { pendingWish=null; return; }
      const f = e.target.elements,
        model = String(f.trade_model?.value || '').trim();
      pendingWish =
        model.length >= 2
          ? {
              model,
              memory: String(f.trade_memory?.value || '').trim(),
              condition: f.trade_condition?.value || 'good',
              note: String(f.trade_note?.value || '').trim(),
              at: Date.now()
            }
          : null;
    },
    true
  );
  gimmiCore.hooks.on(
    'request:published',
    async ({ id, request }) => {
      const t = pendingWish;
      pendingWish = null;
      if (!t || Date.now() - t.at > 600000) return;
      try {
        await tradeRpcV157('set', {
          request_id: id,
          model: t.model,
          memory: t.memory,
          condition: t.condition,
          note: t.note
        });
        void show(id, request);
      } catch (e) {
        gimmiCore.report('trade-new', 'tradein-v157', e);
        say('Желание опубликовано, но старую вещь не сохранили — добавь её на странице желания');
      }
    },
    { module: 'tradein-v157' }
  );
  gimmiCore.hooks.on(
    'offer:form',
    async ({ id, form }) => {
      if (!form || form.querySelector('[data-trade-offer]')) return;
      let t = cache.get(id);
      if (!t) {
        try {
          t = await tradeRpcV157('get', { request_id: id });
        } catch (e) {
          gimmiCore.report('trade-get', 'tradein-v157', e);
          return;
        }
      }
      if (!t?.model || !form.isConnected) return;
      const box = document.createElement('fieldset');
      box.className = 'tradein-offer-v157';
      box.dataset.tradeOffer = id;
      box.innerHTML =
        String(H`<legend>Покупатель сдаёт в зачёт</legend><p class="small"><b>${t.model}</b>${t.memory ? ', ' + t.memory : ''} · состояние: ${STATE[t.condition] || t.condition}</p>${t.note ? H`<p class="small muted">${t.note}</p>` : ''}
      <label class="fieldlabel">Твоя оценка старой вещи, ₽ — необязательно<input class="field" name="trade_est_v157" inputmode="numeric" pattern="[0-9 ]*" maxlength="12" placeholder="Например, 20000"></label>`);
      box.addEventListener('input', () =>
        pendingEst.set(id, String(form.elements.trade_est_v157?.value || '').replace(/\D/g, ''))
      );
      (form.querySelector('[type=submit]') || form.lastElementChild)?.before(box);
    },
    { module: 'tradein-v157' }
  );
  gimmiCore.hooks.on(
    'offer:sent',
    async ({ requestId, offerId }) => {
      const value = pendingEst.get(requestId);
      pendingEst.delete(requestId);
      if (!value || !offerId) return;
      try {
        await tradeRpcV157('estimate', { offer_id: offerId, value });
      } catch (e) {
        gimmiCore.report('trade-est', 'tradein-v157', e);
        say('Предложение отправлено, но оценку не сохранили — укажи её на странице желания');
      }
    },
    { module: 'tradein-v157' }
  );
  // Для сортировки предложений «по доплате» (offer-details.js) и форм желания и предложения.
  window.gimmiTradeV157 = {
    pay,
    newPart,
    has: id => !!Object.keys(cache.get(id)?.estimates || {}).length && !!cache.get(id)?.mine
  };
})();
