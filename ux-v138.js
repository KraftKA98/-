// The modal is reused across views. Keep the original opener for the whole stack.
(() => {
  const overlay = $('overlay'), dialog = $('modal');
  let opener = null, wishId = null;
  const control = 'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],summary,[tabindex]';
  const focus = el => el?.focus({preventScroll:true});
  const visible = el => el.tabIndex >= 0 && el.getClientRects().length > 0 &&
    !el.closest('[hidden],[inert]') && getComputedStyle(el).visibility !== 'hidden';
  const base = modal;
  modal = function (...args) {
    if (!overlay.classList.contains('show')) {
      opener = document.activeElement;
      wishId = viewCurrentV50?.key?.startsWith('request:') ? viewCurrentV50.key.slice(8) : null;
      if(wishId && (!opener || opener===document.body))
        opener = document.querySelector('.page.active [data-wish-id="'+CSS.escape(wishId)+'"]');
    }
    const result = base.apply(this,args);
    dialog.dataset.layout = args[0]?.layout || (dialog.querySelector('form')?'form':dialog.querySelector('.notice,.warn')?'confirm':dialog.querySelectorAll('button').length<=5?'sheet':'info');
    // 164.3.64 (аудит, п. 064): фокус — в микрозадаче, после того как карточка дорисовала содержимое и подписчики
    // отработали. Перенос фокуса заставляет браузер посчитать стили и раскладку; сразу после открытия окна это был
    // лишний полный расчёт (содержимое тут же менялось). Действие человека между открытием и фокусом вклиниться не может.
    if (overlay.classList.contains('show') && !dialog.contains(document.activeElement))
      queueMicrotask(() => {
        if (overlay.classList.contains('show') && !dialog.contains(document.activeElement)) focus(dialog);
      });
    return result;
  };
  new MutationObserver(() => {
    if (overlay.classList.contains('show')) return;
    const target=opener,id=wishId;
    opener=wishId=null;
    requestAnimationFrame(()=>{
      if(overlay.classList.contains('show')||!(document.activeElement===document.body||dialog.contains(document.activeElement)))return;
      if(target?.isConnected && visible(target))focus(target);
      else if(id)focus(document.querySelector('.page.active [data-wish-id="'+CSS.escape(id)+'"]'));
    });
  }).observe(overlay,{attributeFilter:['class']});
  const filter=$('catalogFilterOverlayV2321');
  let origin;
  new MutationObserver(()=>{
    if(filter.hidden){if(origin?.isConnected)focus(origin);origin=null}
    else {origin=document.activeElement;focus(filter.querySelector('button'))}
  }).observe(filter,{attributeFilter:['hidden']});
  // A11Y-008: пустая форма окно не держит (вопрос под чужим желанием есть всегда) — держит введённое: текст, выбор, файл.
  const typed = box => [...box.querySelectorAll('input,textarea,select')].some(el => el.type === 'file' ? el.files.length
    : /^(checkbox|radio)$/.test(el.type) ? el.checked !== el.defaultChecked
      : el.options ? el.selectedIndex !== Math.max(0, [...el.options].findIndex(o => o.defaultSelected)) : el.type !== 'hidden' && el.value !== el.defaultValue);
  document.addEventListener('keydown', event => {
    const sheet = document.querySelector('.wf-sheet-v157[aria-modal="true"]:not([hidden])');
    const layer = sheet || (!filter.hidden && filter);
    if (layer && event.key==='Tab'){
      const items=[...layer.querySelectorAll(control)].filter(visible);
      const idx=items.indexOf(document.activeElement);
      if(idx<0 || (event.shiftKey?idx===0:idx===items.length-1)){
        event.preventDefault();focus(event.shiftKey?items.at(-1):items[0]);
      }
      return;
    }
    if (event.defaultPrevented || event.isComposing) return;
    // UX-001: сообщение о сбое лежит поверх окна — Escape сначала закрывает его (до крестика из окна не дойти клавишей Tab).
    if (event.key==='Escape' && $('toastX').offsetWidth && !document.querySelector('dialog[open]')) { event.preventDefault(); return $('toastX').click(); }
    if (!overlay.classList.contains('show')) return;
    if (event.key === 'Escape') {
      // Never discard an unsent edit, an active chat, or a nested popup.
      // ГИММИ 158 (AUDIT-099): окно входа тоже закрывается — в нём нечего терять.
      const auth = dialog.querySelector('form.auth-form-v65');
      if (document.querySelector('dialog[open],.photo-viewer.show')) return;
      if (!auth && (!viewCurrentV50?.key?.startsWith('request:') ||
          typed(dialog) || dialog.querySelector('[aria-expanded="true"],[role="dialog"],details[open]'))) return;
      event.preventDefault();
      closeModal();
    }
    if (event.key !== 'Tab' || event.metaKey || event.altKey || event.ctrlKey) return;
    const items = Array.from(dialog.querySelectorAll(control)).filter(visible);
    const now = document.activeElement, i = items.indexOf(now), back = event.shiftKey;
    // Новый аудит, п. 442: выделение стоит на заголовке (tabindex="-1", его нет в списке) — идём от него к соседней
    // кнопке, а не в начало окна. Раньше после «Смотреть предложения» Tab возвращал к стрелке «Назад» в самом верху.
    let next = null;
    if (i < 0 && now !== dialog && dialog.contains(now)) {
      const near = items.filter(el => now.compareDocumentPosition(el) & (back ? 2 : 4)); // 2 — раньше в окне, 4 — дальше
      next = back ? near.at(-1) : near[0];
    }
    if (next || i < 0 || (back ? i === 0 : i === items.length-1)) {
      event.preventDefault();
      // Без preventScroll: при переходе через край окно прокручивается к выделенному, рамка не остаётся за экраном.
      (next || (back ? items.at(-1) : items[0]) || dialog).focus({focusVisible:true});
    }
  });
})();

let supportListV138 = null, supportBackV138 = null;
function rememberSupportV138(id) {
  supportBackV138 = {...supportListV138, id, top:$('modal').scrollTop};
}
async function backToSupportV138(staff,id) {
  const saved = supportBackV138;
  if (saved?.id !== id || !accountCurrentV29(saved.stamp)) return openSupportV30(staff);
  const result = await openSupportV30(saved.staff,saved.offset,saved.status);
  if (result?.host?.isConnected && accountCurrentV29(saved.stamp)) $('modal').scrollTop = saved.top;
}

// Existing push service sets the notification UUID as its tag. Resolve it using
// the current account's RLS; never navigate to a URL supplied in the push.
(() => {
  let pending=null, busy=false;
  async function follow() {
    if(busy||!pending||!db||!requestsReadyV138)return;
    if(!user){ if(!$('overlay').classList.contains('show'))openAuth(); return; }
    const id=pending, stamp=accountStampV29();
    pending=null;busy=true;
    try {
      const {data:n,error}=await db.from('notifications').select(noticeFieldsV138)
        .eq('recipient_id',user.id).eq('id',id).maybeSingle();
      if(!accountCurrentV29(stamp))return;
      if(error||!n)return toast('Уведомление недоступно для этого аккаунта.');
      if(n.offer_id && !offers.some(o=>o.id===n.offer_id))await refreshAll();
      if(!accountCurrentV29(stamp))return;
      if(!notifications.some(x=>x.id===id)){
        notifications.push(n);
        if(!n.read_at)unreadExtraV138=Math.max(0,unreadExtraV138-1);
      }
      const offer=offers.find(x=>x.id===n.offer_id);
      if(offer&&/^Новое предложение/.test(n.title)){
        return await gimiAvailOpenV119(offer.request_id,offer.id,id);
      }
      // Use the same typed handlers as the bell (offer chat, auction, Q&A, team, support).
      /* п. 475: нажатие на телефоне ведёт туда же, куда кнопка в колокольчике. Кнопка стоит в документе:
         иначе её нажатие не дойдёт до общих обработчиков data-action. */
      if(n.kind)return await (await gimmiCore.lazy('notice-go-v164.js',()=>window.gimmiNoticeGo)).open(n);
      const container=document.createElement('div');
      container.hidden=true;container.innerHTML=notificationActionMarkup(n);document.body.append(container);
      const action=container.querySelector('button');
      if(action)action.click();else await openNotificationsV36();
      container.remove();
    }catch{if(accountCurrentV29(stamp))toast('Не удалось открыть событие. Проверь уведомления.')}
    finally{busy=false;if(pending)void follow()}
  }
  function receive(id){
    if(!uuidV138.test(id||''))return;
    pending=id;
    if(refreshFlightV601)refreshFlightV601.promise.then(follow,()=>{});
    else void follow();
  }
  navigator.serviceWorker?.addEventListener('message',event=>{
    if(event.data?.type==='gimi-notice') receive(event.data.id);
  });
  const url=new URL(location.href),id=url.searchParams.get('notice');
  if(id){
    url.searchParams.delete('notice');history.replaceState(history.state,'',url);
    receive(id);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  gimmiCore.hooks.on('refresh:done',({result})=>{if(pending && user && result!==false)void follow()},{order:140,module:'ux-v138'});
})();
