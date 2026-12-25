const scheduleEventNamesV32 = {
  propose: 'Предложена дата',
  accept: 'Дата согласована',
  decline: 'Предложение отклонено',
  withdraw: 'Предложение отозвано',
  delay: 'Сообщение о задержке'
};
function scheduleDateV32(at) {
  return at
    ? new Date(at).toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : 'Ещё не согласована';
}
function scheduleSubmitV32(event, deal, revision) {
  return workspaceAction(event, async (actor, form) => {
    const f = new FormData(form),
      date = new Date(f.get('at'));
    if (!Number.isFinite(date.getTime())) throw Error('Проверь дату и время');
    const stamp = accountStampV29();
    await guidanceRpcV32('propose', gimmiCore.once(form, { deal_id: deal, revision, at: date.toISOString(), note: f.get('note') })); // п. 525
    if (accountCurrentV29(stamp) && form.isConnected) await openDealScheduleV32(deal);
  });
}
function scheduleDoV32(button, action, deal, revision) {
  return workspaceBusy(button, async () => {
    const stamp = accountStampV29();
    await guidanceRpcV32(action, { deal_id: deal, revision });
    if (accountCurrentV29(stamp) && button.isConnected) await openDealScheduleV32(deal);
  });
}
function scheduleDelayV32(event, deal, revision) {
  return workspaceAction(event, async (actor, form) => {
    const stamp = accountStampV29();
    await guidanceRpcV32('delay', gimmiCore.once(form, { deal_id: deal, revision, note: new FormData(form).get('note') })); // п. 525
    if (accountCurrentV29(stamp) && form.isConnected) await openDealScheduleV32(deal);
  });
}
function openDealScheduleV32(id) {
  return growthView(
    '📅 Дата передачи или выполнения',
    () => guidanceRpcV32('get', { deal_id: id }),
    s =>
      `<div class="schedule-agreed-v32"><span class="small muted">Согласованная дата</span><h3>${esc(scheduleDateV32(s.agreed_at))}</h3>${s.agreed_at && new Date(s.agreed_at) < new Date() && s.active ? '<p class="small">Согласованное время уже наступило. Это не подтверждает задержку или факт передачи.</p>' : ''}</div><p class="small muted">Время показано в часовом поясе устройства. Новая дата вступит в силу после подтверждения второй стороной. Получение товара или работы подтверждается отдельно.</p>${s.delay_note ? `<p class="notice qa-text">Сообщение о задержке: ${esc(s.delay_note)}</p>` : ''}${s.proposal_at ? `<article class="card"><b>Предложенная дата: ${esc(scheduleDateV32(s.proposal_at))}</b><p class="small muted">${s.own_proposal ? 'Ожидает подтверждения второй стороны' : 'Предложена второй стороной'}</p>${s.active ? `<div class="workspace-actions">${s.own_proposal ? `<button class="btn gray" data-on-click="scheduleDoV32(this,'withdraw','${id}',${s.revision})">Отозвать дату</button>` : `<button class="btn" data-on-click="scheduleDoV32(this,'accept','${id}',${s.revision})">Подтвердить дату</button><button class="btn gray" data-on-click="scheduleDoV32(this,'decline','${id}',${s.revision})">Отклонить дату</button>`}</div>` : ''}</article>` : ''}${s.active ? `<h3>${s.agreed_at ? 'Предложить перенос' : 'Предложить дату'}</h3><form data-on-submit="scheduleSubmitV32(event,'${id}',${s.revision})">${growthField('Дата и время на твоём устройстве', 'at', 'datetime-local', 'required')}${growthField(s.agreed_at ? 'Причина переноса' : 'Комментарий (необязательно)', 'note', 'textarea', `maxlength="500" ${s.agreed_at ? 'minlength="4" required' : ''}`)}${growthAlert()}<button class="btn block" type="submit">Предложить дату второй стороне</button></form>${s.agreed_at ? `<details><summary>Сообщить о задержке</summary><form data-on-submit="scheduleDelayV32(event,'${id}',${s.revision})">${growthField('Что изменилось', 'note', 'textarea', 'minlength="4" maxlength="500" required')}${growthAlert()}<button class="btn ghost block" type="submit">Отправить сообщение о задержке</button></form></details>` : ''}` : '<p class="notice">Передача уже подтверждена или сделка закрыта. Здесь сохранена история сроков.</p>'}<p class="small muted">Напоминания приходят внутри сайта: в пределах суток до срока и после его наступления. Проверка выполняется примерно раз в 5 минут. Push не подключён.</p><details><summary>История согласования</summary>${s.events.map(e => `<article class="small schedule-event-v32"><b>${esc(scheduleEventNamesV32[e.kind] || e.kind)}</b> · ${e.own ? 'Ты' : 'Вторая сторона'}<p>${esc(scheduleDateV32(e.at))}</p>${e.note ? `<p class="qa-text">${esc(e.note)}</p>` : ''}<span class="muted">${esc(new Date(e.created_at).toLocaleString('ru-RU'))}</span></article>`).join('') || '<p class="small muted">Изменений даты пока нет.</p>'}</details><button class="btn ghost block" data-on-click="openDealFlow('${id}')">К этапам сделки</button>`
  );
}
