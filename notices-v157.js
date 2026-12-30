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

/* Closed actions remain in history, but no longer ask for a step that is impossible. */
window.gimmiNoticePast = (() => {
  function state(n) {
    const r = noticeWishV164(n), d = deals.find(x => x.offer_id === n.offer_id && n.offer_id);
    if (d && ['completed', 'cancelled'].includes(d.status) && /^(Заказ (?:отправлен|готов к передаче|получен)|Вторая сторона согласилась|Условия сделки согласованы|Продавец начал работу|Работа выполнена|Сделка перешла на новый этап|Получилось\?|Сделка ждёт|Срок сделки|Наступил согласованный срок|Напоминание о сроке|(?:Покупатель|Продавец) подтвердил)/.test(n.title || ''))
      return d.status === 'completed' ? 'Сделка завершена' : 'Сделка отменена';
    if (/^Новое предложение/.test(n.title || '')) {
      const deal = d || deals.find(x => r && x.request_id === r.id && x.status !== 'cancelled');
      if (deal) return deal.status === 'completed' ? 'Сделка завершена' : deal.status === 'cancelled' ? 'Сделка отменена' : 'Продавец выбран';
      if (r?.status === 'closed') return window.gimmiConsentStateV157?.(true) || '';
    }
    return '';
  }
  function read(ids) {
    if (!user || window.gimmiConsentStateV157?.() !== 'active' || refreshFlightV601) return;
    const stale = notifications.filter(n => !n.read_at && (Array.isArray(ids) ? ids.includes(n.id) : state(n)));
    if (stale.length) {
      const actor = user.id, stamp = accountStampV29(), readAt = new Date().toISOString();
      for (const n of stale) n.read_at = readAt;
      queueMicrotask(updateBadge);
      db.from('notifications').update({ read_at: readAt }).eq('recipient_id', actor).in('id', stale.map(n => n.id)).is('read_at', null)
        .then(({ error }) => { if (error) throw error; })
        .catch(error => {
          if (accountCurrentV29(stamp)) { for (const n of stale) if (n.read_at === readAt) n.read_at = null; updateBadge(); }
          gimmiCore.report('notice-read', 'notices-v157', error);
        });
    }
  }
  return { state, read };
})();
gimmiCore.hooks.on('notices:loaded', window.gimmiNoticePast.read, { module: 'notices-v157' });
gimmiCore.hooks.on('refresh:done', window.gimmiNoticePast.read, { module: 'notices-v157', order: 190 });
