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
function dealFlowMarkup(s) {
  return (
    (s.case || (s.contact && !['completed', 'cancelled'].includes(s.stage)) ? '' : dealProgress153(s)) +
    (typeof handoverCardV55 === 'function' && !s.contact ? handoverCardV55(s) : '') +
    dealMarkupV36(s) +
    (typeof openOfferHistoryV54 === 'function' && s.offer_id
      ? `<button type="button" class="btn ghost block" data-on-click="openOfferHistoryV54('${s.offer_id}')">История условий и цены</button>`
      : '')
  );
}
async function openDealFlow(id) {
  if (!requireAuth()) return;
  const actor = user.id;
  /* 164.3.79: окно сделки — в истории переходов, поэтому «←» из него и из окон поверх него ведёт на шаг назад. */
  enterViewV50('deal-flow:' + id, () => openDealFlow(id));
  modal({
    title: 'Этапы сделки',
    body: '<section data-workspace-private id="dealFlowPanel" class="loader">Загрузка…</section>'
  });
  const host = $('dealFlowPanel');
  try {
    /* Новый аудит, пп. 450–477: правила сделки (отмена, спор, закрытое общение) — файл по требованию, вместе с данными. */
    const [data] = await Promise.all([
      workspaceRpc('deal_get', { deal_id: id }),
      gimmiCore.lazy('deal-rules-v164.js', () => window.gimmiDealRules).catch(e => gimmiCore.report('deal_rules', 'deal-flow', e))
    ]);
    if (user?.id !== actor || !host.isConnected) return;
    host.className = '';
    host.innerHTML = dealFlowMarkup(data);
    if (typeof loadHandoverV55 === 'function') void loadHandoverV55(id, host);
    loadGrowthDealExtras(id, host);
    refreshDealNextV36(data, host);
  } catch (error) {
    if (user?.id === actor && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(error))}</p><button class="btn ghost" data-on-click="openDealFlow('${id}')">Повторить</button>`;
  }
}
async function updateDealFlow(id, step, revision, button) {
  return workspaceBusy(button, async actor => {
    if (
      ['received', 'settle', 'complete'].includes(step) &&
      !confirm(
        {
          received: 'Товар получен или работа принята? Сделка будет завершена, после этого можно оставить отзыв.',
          settle: 'Вопрос решён? Твой спор закроется, сделка будет завершена.'
        }[step] || 'Завершить сделку и открыть возможность оставить отзыв?'
      )
    )
      return;
    const s = await workspaceRpc('deal_step', { deal_id: id, step, revision });
    if (user?.id !== actor) return;
    /* Новый аудит, п. 452: получение, закрытие своего спора и завершение — одно действие на сервере. */
    if (s.stage === 'completed' && typeof priorOffersV33 !== 'undefined') priorOffersV33.clear();
    const d = deals.find(x => x.id === id);
    if (d) d.status = s.stage === 'completed' ? 'completed' : s.stage === 'cancelled' ? 'cancelled' : 'selected';
    if (button.isConnected) {
      $('dealFlowPanel').innerHTML = dealFlowMarkup(s);
      if (typeof loadHandoverV55 === 'function') void loadHandoverV55(id, $('dealFlowPanel'));
      loadGrowthDealExtras(id, $('dealFlowPanel'));
      refreshDealNextV36(s, $('dealFlowPanel'));
    }
    toast({ wait: 'Хорошо, спросим позже', return: 'Сделка снова в работе' }[step] || (s.stage === 'completed' ? 'Сделка завершена' : 'Этап сохранён'));
    if (
      s.stage === 'completed' &&
      s.is_buyer &&
      step !== 'complete' &&
      typeof openReview === 'function' &&
      !reviews.some(r => r.deal_id === id)
    )
      setTimeout(() => openReview(id), 400);
  });
}
// 164.3.79 (п. 289): «Рассказать, что пошло не так» — тот же бланк отзыва, но о несостоявшейся сделке.
gimmiCore.actions.on('review-failed', el => openReview(el.dataset.deal));
function openDealCancellation(id, revision) {
  modal({
    title: 'Отмена сделки',
    body: `<form data-workspace-private id="dealCancelForm"><label class="fieldlabel">Причина, которую увидит второй участник</label><textarea class="field" name="reason" minlength="5" maxlength="500" required></textarea><p class="small muted">Отмена не возвращает деньги автоматически. После отмены продолжить сделку нельзя. Вторая сторона ещё 14 дней сможет открыть претензию, а если отменяет продавец — покупатель сможет оставить отзыв о несостоявшейся сделке.</p><p role="alert" class="qa-error"></p><button class="btn warn block" type="submit">Подтвердить отмену</button><button class="btn ghost block" type="button" data-on-click="openDealFlow('${id}')">Назад к сделке</button></form>`
  });
  $('dealCancelForm').addEventListener('submit', event =>
    workspaceAction(event, async (actor, form) => {
      await workspaceRpc(
        'deal_step',
        gimmiCore.once(form, { deal_id: id, step: 'cancel', revision, reason: new FormData(form).get('reason') }) // п. 525
      );
      if (user?.id === actor && form.isConnected) {
        const d = deals.find(x => x.id === id);
        if (d) d.status = 'cancelled';
        await openDealFlow(id);
      }
    })
  );
}
