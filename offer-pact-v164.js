/* ГИММИ 164 (новый аудит, пп. 515, 516): договорённости до выбора продавца. Файл — по требованию (seller-offer-v164.js).
   • п. 515 — «Ещё думаешь? Попроси придержать»: просьба покупателя, ответ продавца, «Пора решить» в назначенный час.
     Данные — поле hold в hochu_trade_v55('meta'), действия — gimmi_offer_hold. Это договорённость, а не бронь;
   • п. 516 — «Нужно проверить? Ответь позже»: обещание продавца на чужом желании и строка «Тимур ищет для тебя» у автора
     (gimmi_promise). Другие продавцы об обещании не знают. */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html, zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  C.style('offer-pact-v164', `
.pact-v164{margin:var(--g-space-3) 0;padding:var(--g-space-3);border:1px solid var(--g-line);border-radius:var(--g-radius-md);background:var(--g-surface)}
.offer-status-v55 .pact-v164 p,.pact-v164 p{margin:0;padding:0;background:none}
.pact-v164 summary{min-height:44px;display:flex;align-items:center;font-weight:600;cursor:pointer}
.pact-v164 summary::after{content:"";flex:none;width:9px;height:9px;margin:0 var(--g-space-1) 4px auto;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}
.pact-v164[open] summary::after{margin-bottom:-4px;transform:rotate(225deg)}
.pact-v164:has(>summary){padding-block:0}
.pact-v164[open]{padding-bottom:var(--g-space-3)}
.pact-v164>div{display:flex;flex-wrap:wrap;gap:var(--g-space-2);margin-top:var(--g-space-2)}
.pact-v164 .btn{min-height:44px;padding:var(--g-space-2) var(--g-space-3);font-size:var(--fs-14)}
.g-room-card .pact-v164{display:none}`, 'screens');
  const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
  const till = iso => 'до ' + C.until(iso).replace(/ · .*|сегодня, /g, '');
  const chips = (action, data, list) => H`<div>${list.map(([text, when]) => H`<button type="button" class="btn ghost" data-action="${action}" ${H.raw(data)} data-until="${when.toISOString()}">${text}</button>`)}</div>`;

  /* ---------- п. 515: придержать ---------- */
  /* Время кнопок не меняется от перерисовки к перерисовке: лист предложения сравнивает разметку. */
  function spans() {
    const now = new Date(), list = [], sat = (6 - now.getDay() + 7) % 7;
    if (now.getHours() < 18) list.push(['До вечера', at(0, 20)]);
    list.push(['До завтра', at(1, 20)]);
    if (sat === 2 || sat === 3 && now.getHours() >= 12) list.push(['До субботы', at(sat, 12)]);
    else list.push(['На три дня', new Date(Math.floor(Date.now() / 36e5) * 36e5 + 3 * 864e5)]);
    return list;
  }
  function hold(o) {
    const m = tradeOfferMetaV55.get(o.id), r = requests.find(x => x.id === o.request_id), h = m?.hold;
    if (!user || !m || !('hold' in m) || m.feedback || r?.status !== 'open' || r.is_hidden || C.dealOf(r.id) || !auctionSelectionAllowed(r.id)) return '';
    const data = `data-offer="${C.esc(o.id)}"`, btn = (action, text, main) => H`<button type="button" class="btn${main ? '' : ' ghost'}" data-action="${action}" ${H.raw(data)}>${text}</button>`;
    const late = h && Date.parse(h.until) <= Date.now(), box = body => String(H`<section class="pact-v164" data-hold="${o.id}">${body}</section>`);
    if (r.buyer_id === user.id) {
      if (!h) return String(H`<details class="pact-v164" data-hold="${o.id}"><summary>Ещё думаешь? Попроси придержать</summary><p class="small muted">Продавец ответит, сможет ли. Это договорённость, а не бронь.</p>${chips('hold-ask', data, spans())}</details>`);
      if (h.answer === false) return box(H`<p>Продавец не может придержать это предложение. Выбрать его можно сейчас.</p>`);
      if (late) return box(H`<p><b>Пора решить.</b> ${h.answer ? 'Продавец держал предложение' : 'Продавец не ответил на просьбу'}, срок вышел.</p><div>${btn('hold-pick', 'Выбираю', 1)}${h.extended ? '' : btn('hold-more', 'Ещё день')}${btn('hold-bad', 'Не подходит')}</div>`);
      return box(H`<p>${h.answer ? H`<b>Продавец придержит ${till(h.until)}.</b> Это договорённость, а не бронь.` : H`Ты просишь придержать ${till(h.until)}. Ждём ответ продавца.`}</p>`);
    }
    if (o.seller_id !== user.id || !h || h.answer === false) return '';
    if (late) return box(H`<p>Срок, до которого ты держал предложение, вышел: покупатель решает.</p>`);
    return box(h.answer ? H`<p><b>Ты держишь предложение ${till(h.until)}.</b></p><div>${btn('hold-no', 'Больше не могу')}</div>`
      : H`<p><b>Покупатель просит придержать ${till(h.until)}.</b> Это договорённость, а не бронь.</p><div>${btn('hold-yes', 'Придержу', 1)}${btn('hold-no', 'Не могу')}</div>`);
  }
  async function act(el, action, said) {
    const id = el.dataset.offer, box = el.closest('.pact-v164');
    if (el.disabled) return;
    for (const b of box.querySelectorAll('button')) b.disabled = true;
    try {
      const res = await C.rpc('gimmi_offer_hold', { p_offer: id, p_action: action, p_until: el.dataset.until || null, p_tz: zone }, { retry: 0, module: 'offer-pact-v164' });
      const m = tradeOfferMetaV55.get(id);
      if (m) m.hold = res.hold;
      toast(said);
    } catch (e) {
      toast(C.humanError(e));
      for (const b of box.querySelectorAll('button')) b.disabled = false;
    }
    await hydrateTradeOffersV55(offers.filter(o => o.id === id));
    renderTradeOffersV55();
    document.dispatchEvent(new Event('gimmi:states')); // лист предложения и группы «Моих предложений» — заново
  }
  C.actions.on('hold-ask', el => act(el, 'ask', 'Просьба отправлена продавцу'));
  C.actions.on('hold-yes', el => act(el, 'yes', 'Покупатель узнает, что ты придержишь'));
  C.actions.on('hold-no', el => act(el, 'no', 'Покупатель узнает, что придержать не выйдет'));
  C.actions.on('hold-more', el => act(el, 'more', 'Ещё день: продавец узнает'));
  C.actions.on('hold-pick', el => selectOffer(el.dataset.offer));
  C.actions.on('hold-bad', el => openOfferFeedbackV55(el.dataset.offer));

  /* ---------- п. 516: отвечу позже ---------- */
  const promise = (id, action, until = null) => C.rpc('gimmi_promise', { p_request: id, p_action: action, p_until: until, p_tz: zone }, { retry: action === 'get' ? 1 : 0, module: 'offer-pact-v164' });
  function times() {
    const now = new Date(), list = [['Через час', new Date(Date.now() + 36e5)]], six = at(0, 18);
    if (six - now > 5.4e6) list.push(['До 18:00', six]);
    list.push(['Завтра до 12:00', at(1, 12)]);
    return list;
  }
  /* Аудит 116, п. 661: «Не нашёл» — тихая строка вместо пропавшего обещания. Имя сервер даёт, только если автор его уже видел. */
  const none = ({ n, name }, id) => H`<p>${n > 1 ? `Проверили ${['двое', 'трое', 'четверо'][n - 2] || C.plural(n, ['продавец', 'продавца', 'продавцов'])} — варианта нет` : H`<b>${name || 'Продавец'}</b> проверил — такого варианта нет`}</p><div><button type="button" class="btn ghost" data-action="invite-seller-v158" data-id="${id}">Отправить ссылку знакомому продавцу</button></div>`;
  let ends = 0;
  /* Строка живёт до самого раннего срока, потом перечитывается. */
  async function wish(id) {
    const r = requests.find(x => x.id === id), place = document.querySelector('#modal .wish-offers-v132'), old = document.querySelector('#modal [data-promise]');
    clearTimeout(ends);
    if (!user || !r || !place || r.status !== 'open' || r.is_hidden || (r.buyer_id !== user.id && myOfferForRequest(id))) return void old?.remove();
    const same = gimmiCore.same(), data = await promise(id, 'get');
    if (!same()) return;
    document.querySelector('#modal [data-promise]')?.remove();
    const mine = `data-promise="${C.esc(id)}"`, main = document.querySelector('#modal aside.next-step-v58') || document.querySelector('#modal .request-actions-v49'), untils = (data.list || [data]).map(x => Date.parse(x.until)).filter(Boolean);
    let html = '';
    if (data.list) gimmiOwnWish.promised(id, untils.length);
    if (data.list) html = (data.list.length || data.checked) && H`<section class="pact-v164" ${H.raw(mine)} role="status">${data.list.map(x => H`<p><b>${x.name || 'Продавец'}</b> ищет для тебя, ответит ${till(x.until)}</p>`)}${data.checked ? none(data.checked, id) : ''}</section>`;
    else if (data.until) html = H`<section class="pact-v164" ${H.raw(mine)}><p><b>Ты обещаешь ответить ${till(data.until)}.</b> Покупатель это видит, за 15 минут напомним.</p><div><button type="button" class="btn ghost" data-action="promise-none" data-id="${id}">Не нашёл</button></div></section>`;
    else if (data.can && !auctionOverV164(r)) html = H`<details class="pact-v164" ${H.raw(mine)}><summary>Нужно проверить? Ответь позже</summary><p class="small muted">Покупатель увидит, что ты ищешь и когда ответишь.</p>${chips('promise-give', `data-id="${C.esc(id)}"`, times())}</details>`;
    if (html) data.list || !main ? place.insertAdjacentHTML('beforebegin', String(html)) : main.insertAdjacentHTML('afterend', String(html));
    if (untils.length) ends = setTimeout(() => same() && wish(id), Math.min(...untils) - Date.now() + 1500);
  }
  async function say(el, action, said) {
    if (el.disabled) return;
    const same = gimmiCore.same();
    el.disabled = true;
    try {
      await promise(el.dataset.id, action, el.dataset.until);
      toast(said);
    } catch (e) {
      toast(C.humanError(e));
      el.disabled = false;
    }
    if (same()) await wish(el.dataset.id);
  }
  C.actions.on('promise-give', el => say(el, 'give', 'Покупатель видит, что ты ищешь'));
  C.actions.on('promise-none', el => say(el, 'none', 'Спасибо, что ответил'));
  window.gimmiPact = { hold, wish, till };
})();
