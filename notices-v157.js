/* ГИММИ 157.7 · CL2-UX-06: уведомления — сначала события, служебное одной строкой внизу,
   время «5 мин назад / вчера, 21:40». Разметку рисуют прежние слои (clarity-v36, launch-v62);
   здесь — только перестановка готовых узлов, без изменения их обработчиков. */
(() => {
  'use strict';
  const modal = document.getElementById('modal');
  if (!modal) return;
  const STAMP = /· (\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2})(?::\d{2})?$/;
  function tidy(panel) {
    const list = panel.querySelector('#notificationsList');
    if (!list) return;
    // Время: относительное, полное — во всплывающей подсказке (каждая строка — один раз).
    for (const p of list.querySelectorAll('article.notif > p.small:not([data-ago-v157])')) {
      p.dataset.agoV157 = '1';
      const node = [...p.childNodes].reverse().find(x => x.nodeType === 3 && STAMP.test(x.textContent));
      const m = node && node.textContent.match(STAMP);
      if (!m) continue;
      const d = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
      const time = document.createElement('time');
      time.dateTime = d.toISOString(); time.title = d.toLocaleString('ru-RU'); time.textContent = gimmiCore.ago(d, { clock: true });
      node.textContent = node.textContent.replace(STAMP, '· ');
      node.after(time);
    }
    // Служебное — под списком, свёрнуто в одну строку.
    const service = [...panel.children].filter(el => el !== list && !el.matches('.notice-tabs-v36, .notice-service-v157') && (el.matches('p.small.muted') || el.matches('button.btn.ghost.block')));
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
  window.noticeAgoV157 = ago;
})();
