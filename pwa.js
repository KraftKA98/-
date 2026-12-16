(() => {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(error => console.warn('PWA: регистрация недоступна', error));
  /* ГИММИ 156 (AUD-027): без сети приложение открывается из кэша — показываем, что данные могут быть не последними. */
  const offlineNote = () => {
    let note = document.getElementById('offlineNoteV156');
    if (navigator.onLine !== false) { note?.remove(); return; }
    if (note || !document.body) return;
    note = document.createElement('div');
    note.id = 'offlineNoteV156'; note.setAttribute('role', 'status');
    note.style.cssText = 'position:fixed;z-index:30;top:calc(8px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);max-width:92vw;padding:6px 14px;border-radius:999px;background:#e8f1ea;color:#24412f;font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.12)';
    note.textContent = 'Нет сети — показана сохранённая версия';
    document.body.append(note);
  };
  addEventListener('offline', offlineNote); addEventListener('online', offlineNote);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', offlineNote, { once: true }); else offlineNote();
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const style = document.createElement('style');
  style.textContent = '.pwa-install{position:fixed;z-index:18;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom));width:min(92vw,480px);box-sizing:border-box;background:#34473d;color:#fff;padding:16px;border-radius:18px;box-shadow:0 8px 35px #0003;font:14px system-ui}.pwa-install p{margin:8px 0 12px;line-height:1.5}.pwa-install button{background:#f4f3ed;color:#26352f;padding:11px 15px;border:0;border-radius:10px;font:inherit;cursor:pointer}.pwa-install .pwa-close{float:right;background:transparent;color:white;font-size:22px;padding:0 3px;min-width:44px;min-height:44px}.pwa-install.pwa-compact{padding:8px;width:min(92vw,320px)}.pwa-compact .pwa-accept{width:calc(100% - 48px);min-height:44px;font-weight:650}';
  document.head.append(style);
  let promptEvent;
  let panel;
  const dismissed = () => {try {return localStorage.getItem('hochu-pwa-dismissed') === '1';} catch {return false;}};
  function show(ios) {
    if (panel || dismissed()) return;
    panel = document.createElement('aside');
    panel.className = 'pwa-install';
    panel.setAttribute('aria-label', 'Установка приложения');
    panel.innerHTML = '<button class="pwa-close" aria-label="Закрыть">×</button>' + (ios
      ? '<strong>ГИММИ — всегда под рукой</strong><p>В Safari нажми «Поделиться», затем «На экран Домой», чтобы установить приложение.</p>'
      : '<button class="pwa-accept" aria-label="Установить ГИММИ на главный экран">Установить ГИММИ</button>');
    if(!ios)panel.classList.add('pwa-compact');
    panel.querySelector('.pwa-close').onclick = () => {panel.remove();panel = null;try {localStorage.setItem('hochu-pwa-dismissed','1');} catch {}};
    const accept = panel.querySelector('.pwa-accept');
    if (accept) accept.onclick = async () => {
      if (!promptEvent) return;
      accept.disabled = true;
      try {await promptEvent.prompt();await promptEvent.userChoice;} catch (error) {console.warn('PWA: установка отменена',error);} finally {promptEvent = null;panel?.remove();panel = null;}
    };
    document.body.append(panel);
  }
  addEventListener('beforeinstallprompt', event => {event.preventDefault();promptEvent = event;show(false);});
  addEventListener('appinstalled', () => {panel?.remove();panel = null;promptEvent = null;});
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) setTimeout(() => show(true), 30000);
})();
