/* GitHub Pages cannot set frame-ancestors. Fail closed before any application code runs. */
(() => {
  'use strict';
  if (window.self === window.top) {
    document.documentElement.setAttribute('data-gimi-top-v133', '');
    return;
  }
  window.stop();
  // Navigation is of this frame only; it never tries to navigate the containing website.
  window.location.replace('about:blank');
})();
