// The HTML form and navigation can become interactive while the application is still in flight.
// Retain only the user's last navigation or form intent. Never replay writes or permission prompts.
(() => {
  let pending;
  function hold(event) {
    const target = event.type==='submit' ? event.target.closest('#wishBarV64') :
      event.target.closest?.('.bottom button, .wish-hints-v64 button, header button[data-on-click]');
    if(!target)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    pending?.removeAttribute('aria-busy');
    pending=target;
    pending.setAttribute('aria-busy','true');
  }
  document.addEventListener('submit',hold,true);
  document.addEventListener('click',hold,true);
  document.addEventListener('DOMContentLoaded',()=>{
    document.removeEventListener('submit',hold,true);
    document.removeEventListener('click',hold,true);
    if(!pending?.isConnected)return;
    pending.removeAttribute('aria-busy');
    window.gimmiLate?.gate(); // нажатие повторяется раньше, чем экраны закрыты до прихода кода окон
    // ГИММИ 158 (AUDIT-131): если основной код ещё не готов к DOMContentLoaded, нажатие повторяем после load, а не теряем.
    const replay=()=>{if(!pending?.isConnected||typeof window.submitWishBarV64!=='function')return false;if(pending.id==='wishBarV64')pending.requestSubmit();else pending.click();return true};
    if(!replay())addEventListener('load',replay,{once:true});
  },{once:true});
})();
