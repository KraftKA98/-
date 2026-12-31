/* ГИММИ 154.1 · «Поддержка» и «Идеи для Гимми» — отдельным блоком в самом низу профиля.
   Кнопки поддержки создают прежние модули (clarity-v36 и ideas-v126) внутри .profile-shortcuts; здесь их только переносят,
   обработчики и атрибуты остаются прежними. Блок стоит после «Сообщества Гимми» (порядок держит и pure-v153). */
(() => {
  const FOOT = 'profile-help-v154';
  function place(panel) {
    /* Перенос узла снимает с него фокус — если фокус был на переносимой кнопке, он возвращается на неё же. */
    const had = document.activeElement;
    try { move(panel); } finally {
      if (had && had !== document.body && had.isConnected && document.activeElement !== had && panel.contains(had)) had.focus({ preventScroll: true });
    }
  }
  function move(panel) {
    const shortcuts = panel.querySelector(':scope > .profile-shortcuts');
    const support = shortcuts?.querySelector('button[data-on-click^="openSupportV30"]');
    const ideas = shortcuts?.querySelector('[data-ideas-entry-v126]');
    let foot = panel.querySelector(`:scope > .${FOOT}`);
    if (support || ideas) {
      if (!foot) {
        foot = document.createElement('section');
        foot.className = FOOT;
        foot.setAttribute('aria-label', 'Помощь и идеи');
        foot.innerHTML = '<p class="profile-help-note-v154">Вопрос, проблема или идея — мы на связи</p><div class="profile-help-row-v154"></div>';
      }
      const row = foot.querySelector('.profile-help-row-v154');
      for (const [b, key] of [[support, 'support'], [ideas, 'ideas']]) {
        if (!b) continue;
        row.querySelector(`[data-help-v154="${key}"]`)?.remove();
        b.dataset.helpV154 = key;
        b.classList.remove('block');
        b.removeAttribute('style');
      }
      row.append(...['support', 'ideas'].map(k => row.querySelector(`[data-help-v154="${k}"]`) || (k === 'support' ? support : ideas)).filter(Boolean));
    }
    if (!foot) return;
    if (!foot.querySelector('.profile-help-row-v154 button')) { foot.remove(); return; }
    if (user && !foot.querySelector('[data-profile-exit]')) foot.insertAdjacentHTML('beforeend', `<button type="button" class="btn ghost block" data-profile-exit data-on-click="signOut('ask')">Выйти</button>`);
    if (foot !== panel.lastElementChild) panel.append(foot);
    const population = panel.querySelector(':scope > .population-v57');
    if (population && population.nextElementSibling !== foot) foot.before(population);
  }
  function watch() {
    const panel = document.getElementById('profileContent');
    if (!panel) return;
    place(panel);
    new MutationObserver(() => place(panel)).observe(panel, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, { once: true }); else watch();
})();
