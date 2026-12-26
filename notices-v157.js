/* ГИММИ 157.7 · CL2-UX-06: уведомления — сначала события, служебное одной строкой внизу,
   время пишет gimmiCore.when (п. 611). Разметку рисуют прежние слои (clarity-v36, launch-v62);
   здесь — только перестановка готовых узлов, без изменения их обработчиков. */
(() => {
  'use strict';
  const modal = document.getElementById('modal');
  if (!modal) return;
  function tidy(panel) {
    const list = panel.querySelector('#notificationsList');
    if (!list) return;
    // Служебное — под списком, свёрнуто в одну строку.
    const service = [...panel.children].filter(el => el !== list && !el.matches('.notice-tasks-v164') && (el.matches('p.small.muted') || el.matches('button.btn.ghost.block:not([data-on-click^="olderAlerts"])')));
    const boxed = panel.querySelector(':scope > .notice-service-v157');
    if (boxed && modal.querySelector('.notice-settings-v158')) {
      service.push(...[...boxed.children].slice(1));
      boxed.remove();
    }
    if (!service.length || (box0 => box0 && box0.previousElementSibling === list && service.every(el => box0.contains(el)))(panel.querySelector(':scope > .notice-service-v157'))) return;
    /* п. 494: внизу одна строка «Настройки уведомлений» — служебное переезжает в неё. Список перерисовали — прежнее заменяем. */
    const settings = modal.querySelector('.notice-settings-v158');
    if (settings) {
      let extra = settings.querySelector('.notice-extra-v164');
      if (!extra) settings.append((extra = Object.assign(document.createElement('div'), { className: 'notice-extra-v164' })));
      extra.replaceChildren(...service);
      return;
    }
    const box = panel.querySelector(':scope > .notice-service-v157') || document.createElement('details');
    box.className = 'notice-service-v157';
    if (!box.firstChild) box.innerHTML = '<summary>Настройки и служебное</summary>';
    box.append(...service);
    list.after(box);
  }
  // Наблюдаем только окно (не весь документ): панель уведомлений рисуется внутри него.
  new MutationObserver(() => {
    const panel = modal.querySelector('#noticePanelV36');
    if (panel) tidy(panel);
  }).observe(modal, { childList: true, subtree: true });
})();
