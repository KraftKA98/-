/* ГИММИ 156 (AUD-011): точка входа раздела «Алиса». Сам раздел (alice-v146.js) загружается при первом открытии,
   по ссылке из навыка (?alice=1) или после него. Кнопка в профиле появляется как прежде. */
(function () {
  'use strict';
  let work = null;
  const load = () => work || (work = gimmiCore.lazy('alice-v146.js', () => window.openAliceV146 !== stub && window.openAliceV146).catch(error => { work = null; throw error; }));
  const failed = () => { if (typeof toast === 'function') toast('Не удалось загрузить раздел. Проверь интернет и повтори.'); };
  const stub = () => load().then(open => { observer.disconnect(); return open(); }).catch(failed);
  window.openAliceV146 = stub;
  document.addEventListener('click', e => {
    const open = e.target.closest && e.target.closest('[data-alice-open-v146]');
    if (!open || window.openAliceV146 !== stub) return;   // после загрузки нажатия обрабатывает сам раздел
    e.stopImmediatePropagation();
    void stub();
  }, true);
  let timer = 0;
  function paint() {
    if (window.openAliceV146 !== stub) return;
    const shortcuts = document.querySelector('#profile .profile-shortcuts');
    if (shortcuts && !shortcuts.querySelector('[data-alice-open-v146]')) {
      const b = document.createElement('button'); b.type = 'button'; b.className = shortcuts.querySelector('button')?.className || 'btn ghost'; b.dataset.aliceOpenV146 = ''; b.textContent = '🎙 Алиса'; shortcuts.append(b);
    }
  }
  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(paint, 120); });
  // ГИММИ 158 (AUDIT-026): кнопка живёт только в профиле — наблюдаем страницу профиля, а не весь документ.
  const profilePage = document.getElementById('profile');
  if (profilePage) observer.observe(profilePage, { childList: true, subtree: true });
  // Ссылка из навыка: раздел сам дождётся входа и откроется.
  if (new URLSearchParams(location.search).get('alice') === '1') load().then(() => observer.disconnect(), failed);
})();
