/* CL2-DES-07: шапка переписки по предложению — имя собеседника и его роль вместо слова «Переписка».
   Кнопка отправки стоит в одной строке с полем ввода (стили в a11y-v157.css). */
(() => {
  const box = document.getElementById('modal');
  if (!box) return;
  const names = new Map(), speed = new Map();
  async function paint() {
    const form = box.querySelector('form.chat-composer[data-recover^="chat-offer-"]');
    const title = document.getElementById('dialogTitleV138');
    if (!form || !title || title.dataset.chatHeadV157 || typeof user === 'undefined' || !user) return;
    const id = form.dataset.recover.slice('chat-offer-'.length);
    const offer = (typeof offers !== 'undefined' ? offers : []).find((x) => x.id === id);
    if (!offer) return;
    const wish = (typeof requests !== 'undefined' ? requests : []).find((x) => x.id === offer.request_id);
    const mine = offer.seller_id === user.id, other = mine ? wish?.buyer_id : offer.seller_id;
    if (!other) return;
    title.dataset.chatHeadV157 = '1';
    let name = names.get(other);
    if (name === undefined) {
      try { const res = await db.rpc('gimmi_public_profile_v157', { p_user_id: other }); name = res?.data?.display_name || ''; }
      catch (e) { name = ''; gimmiCore.report('chat-head', 'chat-head-v157', e); }
      names.set(other, name);
    }
    if (!title.isConnected || !box.contains(form)) return;
    const role = mine ? 'покупатель' : 'продавец';
    title.innerHTML = gimmiCore.html`<span class="chat-head-v157"><b>${name || (mine ? 'Покупатель' : 'Продавец')}</b><small>${role}${wish?.title ? ' · ' + wish.title : ''}</small></span>`;
    title.setAttribute('title', 'Переписка');
    extras(form, offer, wish, mine);
    // 157.11: у продавца — как быстро он обычно отвечает (медиана за 180 дней, если предложений не меньше трёх).
    if (!mine) {
      let min = speed.get(other);
      if (min === undefined) {
        try { min = (await gimmiCore.rpc('gimmi_person_v157', { p_user_id: other }, { module: 'chat-head-v157' }))?.response_min ?? null; }
        catch (e) { min = null; gimmiCore.report('chat-speed', 'chat-head-v157', e); }
        speed.set(other, min);
      }
      const text = typeof responseTextV157 === 'function' ? responseTextV157(min) : '';
      const small = title.querySelector('.chat-head-v157 small');
      if (text && small && title.isConnected) small.textContent = role + ' · ' + text;
    }
  }
  /* 157.11 · CL2-DES-07: закреплённая мини-карточка предложения над перепиской и быстрые фразы над полем ввода.
     Фраза только подставляется в поле — отправляет человек сам. */
  const CHIPS_BUYER = ['Когда сможешь отправить?', 'Есть гарантия?', 'Пришли, пожалуйста, фото', 'Договорились'];
  const CHIPS_SELLER = ['Да, есть в наличии', 'Могу отправить сегодня', 'Сейчас пришлю фото', 'Договорились'];
  function extras(form, offer, wish, mine) {
    const scroll = box.querySelector('.chat-scroll');
    if (scroll && !box.querySelector('.chat-pin-v157')) {
      const pin = document.createElement('button');
      pin.type = 'button'; pin.className = 'chat-pin-v157'; pin.dataset.action = 'chat-pin';
      pin.innerHTML = gimmiCore.html`<span>${wish?.title || 'Предложение'}</span><b>${typeof money === 'function' ? money(offer.price) : offer.price + ' ₽'}</b>`;
      pin.setAttribute('aria-label', 'Показать предложение целиком');
      scroll.before(pin);
    }
    if (!form.previousElementSibling?.classList.contains('chat-chips-v157')) {
      const row = document.createElement('div');
      row.className = 'chat-chips-v157'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Быстрые фразы');
      row.innerHTML = (mine ? CHIPS_SELLER : CHIPS_BUYER).map(t => gimmiCore.html`<button type="button" class="chip" data-action="chat-chip" data-text="${t}">${t}</button>`).join('');
      form.before(row);
    }
  }
  gimmiCore.actions.on('chat-pin', () => box.querySelector('.chat-offer-summary')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  gimmiCore.actions.on('chat-chip', el => {
    const field = box.querySelector('form.chat-composer textarea[name=body]');
    if (!field) return;
    field.value = field.value.trim() ? field.value.trim() + ' ' + el.dataset.text : el.dataset.text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  });
  new MutationObserver(() => { paint().catch((e) => gimmiCore.report('chat-head', 'chat-head-v157', e)); }).observe(box, { childList: true });
})();
