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
  cancelled: 'Сделка отменена'
};
function dealStepButtons(s) {
  if (['completed', 'cancelled'].includes(s.stage)) return '';
  const actions = [];
  if (s.stage === 'selected' && !(s.is_buyer ? s.buyer_agreed : s.seller_agreed))
    actions.push(['agree', 'Подтвердить согласованные условия']);
  if (!s.is_buyer && s.stage === 'agreed')
    actions.push(
      ...(s.service
        ? [['started', 'Работа начата']]
        : [
            ['ready', 'Готов к передаче'],
            ['shipped', 'Товар отправлен']
          ])
    );
  if (!s.is_buyer && !s.service && s.stage === 'ready') actions.push(['shipped', 'Товар отправлен']);
  if (!s.is_buyer && s.service && s.stage === 'started') actions.push(['work_done', 'Работа выполнена']);
  if (s.is_buyer && ((!s.service && ['ready', 'shipped'].includes(s.stage)) || (s.service && s.stage === 'work_done')))
    actions.push(['received', s.service ? 'Работа принята — завершить сделку' : 'Получил — завершить сделку']);
  if (s.is_buyer && s.stage === 'received') actions.push(['complete', 'Завершить сделку']);
  return (
    actions
      .map(
        ([step, label]) =>
          `<button class="btn block" data-on-click="updateDealFlow('${s.deal_id}','${step}',${Number(s.revision)},this)">${label}</button>`
      )
      .join('') +
    `<button class="btn warn block" data-on-click="openDealCancellation('${s.deal_id}',${Number(s.revision)})">Отменить сделку с причиной</button>`
  );
}
function dealFlowMarkup(s) {
  return (
    dealProgress153(s) +
    (typeof handoverCardV55 === 'function' ? handoverCardV55(s) : '') +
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
    const data = await workspaceRpc('deal_get', { deal_id: id });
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
      ['received', 'complete'].includes(step) &&
      !confirm(
        step === 'received'
          ? 'Товар получен или работа принята? Сделка будет завершена, после этого можно оставить отзыв.'
          : 'Завершить сделку и открыть возможность оставить отзыв?'
      )
    )
      return;
    let s = await workspaceRpc('deal_step', { deal_id: id, step, revision });
    if (user?.id !== actor) return;
    /* 164.3.17 (аудит, п. 048): получение и завершение — одним нажатием покупателя */ if (
      step === 'received' &&
      s.stage === 'received'
    ) {
      s = await workspaceRpc('deal_step', { deal_id: id, step: 'complete', revision: Number(s.revision) });
      if (user?.id !== actor) return;
    }
    if (s.stage === 'completed' && typeof priorOffersV33 !== 'undefined') priorOffersV33.clear();
    const d = deals.find(x => x.id === id);
    if (d) d.status = s.stage === 'completed' ? 'completed' : s.stage === 'cancelled' ? 'cancelled' : 'selected';
    if (button.isConnected) {
      $('dealFlowPanel').innerHTML = dealFlowMarkup(s);
      if (typeof loadHandoverV55 === 'function') void loadHandoverV55(id, $('dealFlowPanel'));
      loadGrowthDealExtras(id, $('dealFlowPanel'));
      refreshDealNextV36(s, $('dealFlowPanel'));
    }
    toast(s.stage === 'completed' ? 'Сделка завершена' : 'Этап сохранён');
    if (
      s.stage === 'completed' &&
      s.is_buyer &&
      step === 'received' &&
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
    body: `<form data-workspace-private id="dealCancelForm"><label class="fieldlabel">Причина, которую увидит второй участник</label><textarea class="field" name="reason" minlength="5" maxlength="500" required></textarea><p class="small muted">Отмена не возвращает деньги автоматически. После отмены завершить сделку и оставить отзыв нельзя.</p><p role="alert" class="qa-error"></p><button class="btn warn block" type="submit">Подтвердить отмену</button><button class="btn ghost block" type="button" data-on-click="openDealFlow('${id}')">Назад к сделке</button></form>`
  });
  $('dealCancelForm').addEventListener('submit', event =>
    workspaceAction(event, async (actor, form) => {
      await workspaceRpc('deal_step', {
        deal_id: id,
        step: 'cancel',
        revision,
        reason: new FormData(form).get('reason')
      });
      if (user?.id === actor && form.isConnected) {
        const d = deals.find(x => x.id === id);
        if (d) d.status = 'cancelled';
        await openDealFlow(id);
      }
    })
  );
}
