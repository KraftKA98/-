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
    const service = [...panel.children].filter(el => el !== list && !el.matches('.notice-tasks-v164, .notice-service-v157') && (el.matches('p.small.muted') || el.matches('button.btn.ghost.block')));
    if (!service.length || (box0 => box0 && box0.previousElementSibling === list && service.every(el => box0.contains(el)))(panel.querySelector(':scope > .notice-service-v157'))) return;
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
