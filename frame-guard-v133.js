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
