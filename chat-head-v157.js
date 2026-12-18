/* CL2-DES-07: шапка переписки по предложению — имя собеседника и его роль вместо слова «Переписка».
   Кнопка отправки стоит в одной строке с полем ввода (стили в a11y-v157.css). */
(() => {
  const box = document.getElementById('modal');
  if (!box) return;
  const names = new Map();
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
  }
  new MutationObserver(() => { paint().catch((e) => gimmiCore.report('chat-head', 'chat-head-v157', e)); }).observe(box, { childList: true });
})();
