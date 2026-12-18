/* ГИММИ 157.11 · CL2-DES-14: счётчик непрочитанного на значке вкладки и в заголовке страницы, на значке приложения (PWA).
   Источник — тот же #unreadBadge в меню (updateBadge): наблюдатель только на этом узле, без опросов. */
(() => {
  'use strict';
  const el = document.getElementById('unreadBadge');
  const link = document.querySelector('link[rel="icon"][type="image/svg+xml"]') || document.querySelector('link[rel="icon"]');
  if (!el || !link) return;
  const plain = link.href, baseTitle = () => document.title.replace(/^\(\d+\+?\)\s*/, '');
  let img = null, last = -1;
  const loadIconV157 = () => img || (img = new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = plain; }));
  async function draw(n) {
    if (!n) { link.href = plain; return; }
    const size = 64, c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d');
    try { x.drawImage(await loadIconV157(), 0, 0, size, size); } catch (e) { gimmiCore.report('badge-icon', 'badge-v157', e); }
    // Счётчик — в правом верхнем углу, как метка в меню (красный круг, белая цифра).
    const t = n > 9 ? '9+' : String(n);
    x.fillStyle = '#c23a3a'; x.beginPath(); x.arc(44, 20, 20, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 26px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 44, 21);
    link.href = c.toDataURL('image/png');
  }
  function sync() {
    const n = el.style.display === 'none' ? 0 : Number(String(el.textContent).replace(/\D/g, '')) || 0;
    if (n === last) return;
    last = n;
    document.title = (n ? `(${n > 99 ? '99+' : n}) ` : '') + baseTitle();
    void draw(n).catch(e => gimmiCore.report('badge-draw', 'badge-v157', e));
    try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => { /* ignore: значок приложения не поддерживается */ }); }
    catch (e) { gimmiCore.report('badge-app', 'badge-v157', e); }
  }
  new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  sync();
  window.gimmiBadgeV157 = { sync };
})();
