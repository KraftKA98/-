/* GitHub Pages cannot set frame-ancestors. Runs synchronously in <head> before any application code.
   ГИММИ 156 (AUD-048): страница видна сразу и без JavaScript. Скрываем её только когда встраивание в чужую рамку
   действительно обнаружено: атрибут data-gimi-framed-v156 включает правило html[data-gimi-framed-v156]{visibility:hidden}
   до первой отрисовки. В рамке без разрешения на скрипты (sandbox) приложение не работает: все действия — на JS. */
(() => {
  'use strict';
  let framed = true;
  try { framed = window.self !== window.top; } catch { framed = true; }
  if (!framed) {
    document.documentElement.setAttribute('data-gimi-top-v133', '');
    return;
  }
  document.documentElement.setAttribute('data-gimi-framed-v156', '');
  window.stop();
  // Navigation is of this frame only; it never tries to navigate the containing website.
  window.location.replace('about:blank');
})();

/* ГИММИ 158 (AUDIT-134): поддерживаемые браузеры — Chrome/Edge 105+, Safari 15.4+, Firefox 121+ (docs/browsers.md).
   В более старом браузере страница не остаётся пустой без объяснения: сверху появляется понятная строка.
   crypto.randomUUID есть не везде (например, на странице без https) — запасной вариант на getRandomValues. */
(() => {
  'use strict';
  const c = window.crypto;
  if (c && c.getRandomValues && !c.randomUUID) c.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, d => (d ^ c.getRandomValues(new Uint8Array(1))[0] & 15 >> d / 4).toString(16));
  let modern = false;
  try { modern = !!(Array.prototype.at && Object.hasOwn && window.HTMLDialogElement && CSS.supports('selector(:has(a))')); } catch { modern = false; }
  if (modern) return;
  document.documentElement.setAttribute('data-gimmi-old-browser', '');
  const show = () => {
    if (document.getElementById('oldBrowserV158')) return;
    const bar = document.createElement('div');
    bar.id = 'oldBrowserV158';
    bar.setAttribute('role', 'alert');
    bar.textContent = 'Браузер устарел, и часть ГИММИ может не работать. Обнови его: нужен Chrome или Edge 105+, Safari 15.4+ или Firefox 121+.';
    Object.assign(bar.style, { position: 'sticky', top: '0', zIndex: '9999', padding: '12px 16px', background: '#fff4d6', color: '#3b2f12', font: '15px/1.4 system-ui, sans-serif', textAlign: 'center', borderBottom: '1px solid #e8d49a' });
    document.body.prepend(bar);
  };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
})();

