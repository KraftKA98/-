const dealStageLabels = {
  selected: 'Продавец выбран',
  agreement: 'Согласие с условиями',
  agreed: 'Условия согласованы',
  ready: 'Готов к передаче',
  shipped: 'Товар отправлен',
  started: 'Работа начата',
  work_done: 'Работа выполнена',
  received: 'Получение подтверждено',
  completed: 'Сделка завершена',
  returned: 'Возвращена в работу',
  cancelled: 'Сделка отменена'
};
/* Новый аудит, п. 460: экран сделки — одна раскладка (deal-screen-v164.js, по требованию): вещь, карточка «сейчас», строки.
   Другие модули (условия, помощь, сотрудник) дополняют её разметку, поэтому имя функции прежнее. */
function dealFlowMarkup(s) {
  return window.gimmiDealScreen.markup(s);
}
const dealScreenV164 = () => gimmiCore.lazy('deal-screen-v164.js', () => window.gimmiDealScreen);
async function openDealFlow(id) {
  if (!requireAuth()) return;
  if (window.gimmiDesk?.renew(id)) return; // сделка уже открыта рядом с перепиской — обновляем её там, чат не закрываем
  /* 164.3.79: окно сделки — в истории переходов, поэтому «←» из него и из окон поверх него ведёт на шаг назад. */
  enterViewV50('deal-flow:' + id, () => openDealFlow(id));
  modal({
    title: 'Сделка',
    body: '<section data-workspace-private id="dealFlowPanel" class="loader">Загрузка…</section>'
  });
  await fillDealFlow(id, $('dealFlowPanel'));
}
/* Сделка в отведённом месте: в своём окне или рядом с перепиской (chat-desk-v164.js, п. 639). */
async function fillDealFlow(id, host) {
  const actor = user.id;
  try {
    /* Новый аудит, пп. 450–477: правила сделки (отмена, спор, закрытое общение) и сам экран — файлы по требованию, вместе с данными. */
    const [data, screen] = await Promise.all([
      workspaceRpc('deal_get', { deal_id: id }),
      dealScreenV164(),
      gimmiCore.lazy('deal-rules-v164.js', () => window.gimmiDealRules)
    ]);
    if (user?.id !== actor || !host.isConnected) return;
    host.className = '';
    host.innerHTML = dealFlowMarkup(data);
    screen.after(data, host);
  } catch (error) {
    if (user?.id === actor && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(error))}</p><button class="btn ghost" data-on-click="openDealFlow('${id}')">Повторить</button>`;
  }
}
async function updateDealFlow(id, step, revision, button) {
  return workspaceBusy(button, async actor => {
    const run = async (now = step, rev = revision) => {
      const s = await workspaceRpc('deal_step', { deal_id: id, step: now, revision: rev });
      if (user?.id !== actor) return s;
      /* Новый аудит, п. 452: получение, закрытие своего спора и завершение — одно действие на сервере. */
      if (s.stage === 'completed' && typeof priorOffersV33 !== 'undefined') priorOffersV33.clear();
      const d = deals.find(x => x.id === id);
      if (d) d.status = s.stage === 'completed' ? 'completed' : s.stage === 'cancelled' ? 'cancelled' : 'selected';
      const host = $('dealFlowPanel');
      if (host?.dataset.deal === id) {
        host.innerHTML = dealFlowMarkup(s);
        window.gimmiDealScreen.after(s, host);
      }
      toast({ wait: 'Хорошо, спросим позже', return: 'Сделка снова в работе' }[step] || (s.stage === 'completed' ? 'Сделка завершена' : 'Этап сохранён'));
      return s;
    };
    /* Новый аудит, п. 481: завершение — «Проведи, чтобы завершить» в своём окне; оно же потом просит оценку. */
    if (['received', 'settle', 'complete'].includes(step)) return (await dealScreenV164()).finish(id, step, run);
    try {
      await run();
    } catch (e) {
      /* Аудит 116, п. 645: вторая сторона успела раньше — экран перечитывает сделку и говорит, что изменилось. */
      throw user?.id === actor ? await (await dealScreenV164()).stale(e, id) : e;
    }
  });
}
// 164.3.79 (п. 289): «Рассказать, что пошло не так» — тот же бланк отзыва, но о несостоявшейся сделке.
gimmiCore.actions.on('review-failed', el => openReview(el.dataset.deal));
