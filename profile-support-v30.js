const supportStatusesV30 = {
    new: 'Новое',
    in_progress: 'В работе',
    waiting: 'Ждём ответа',
    resolved: 'Решено',
    closed: 'Закрыто'
  },
  supportCategoriesV30 = {
    account: 'Аккаунт',
    deal: 'Покупка или сделка',
    technical: 'Ошибка сайта',
    other: 'Другой вопрос'
  };
/* CL2-UX-08: «Удалить аккаунт» — в отдельном разделе «Аккаунт» и красным текстом, чтобы опасное действие не выглядело обычным. */
function fullProfileMenuV36(btn) {
  const group = (title, items) =>
    `<details class="profile-group"><summary data-profile-group="${esc(title)}">${uiIconLabel(title)}<span class="profile-group-count">${items.length}</span></summary><div class="profile-menu-grid">${items.map(([label, action]) => btn(label, action)).join('')}</div></details>`;
  return (
    `<div class="profile-shortcuts">${btn('Поддержка', 'openSupportV30()')}</div>` +
    group('🛍️ Покупки', [
      ['Черновики желаний', 'openRequestDrafts()'],
      ['История просмотров', 'openViewHistory()'],
      ['ГИММИ постоянно', 'openRecurringPurchases()'],
      ['🔖 Сохранённые поиски', 'openSavedSearches()'],
      ['Запросы на мои контакты', 'openContactInbox()'],
      ['Моя репутация покупателя', `openBuyerReputation('${user.id}')`]
    ]) +
    group('🎯 Продажи', [
      ['Подходящие желания и подписки', 'openSellerMatches()'],
      ['Моя подборка по городам, брендам и категориям', 'openDiscovery()'],
      ['Предложения и сделки · статистика', 'openSellerStatistics()'],
      ['Шаблоны ответов', 'openReplyTemplates()'],
      ['🔻 Мои торги', 'openMyAuctions()'],
      ['Публичная репутация продавца', `showSeller('${user.id}')`],
      ...(paidSaleV164() ? [['🔔 PRO · Умные оповещения', 'openProSmartAlertsV192()']] : [])
    ]) +
    group('🏪 Магазин', [
      ['Магазины, каталог и ГИММИ API', 'openShopsHub()'],
      [paidSaleV164() ? 'Импорт, витрина и команда' : 'Мой магазин и импорт', 'openBusinessHub()'],
      ['Сеть магазинов', 'openNetworkHub()'],
      ['🏢 Проверка: компания, ИП, самозанятый', 'openBusinessVerification()']
    ]) +
    group('📊 Аналитика', [
      ['Карта, индекс спроса и прогноз', 'openDemandMap()'],
      ...(paidSaleV164() ? [['📈 PRO · Аналитика спроса', 'openProDemandAnalyticsV191()'], ['Отчёт для производителя', 'openManufacturerReport()']] : [])
    ]) +
    group('📣 Продвижение', [
      ['Закрытые скидки и автоторг', 'openPrivateQuotes()'],
      ['Рекомендации за результат', 'openReferralHub()'],
      ['Табличка с кодом для магазина', 'openPointSigns()'],
      ...(paidSaleV164() ? [['Рекламные кампании магазинов', 'openPromotionV34()']] : [])
    ]) +
    group('👥 Сообщества и интересы', [
      ['Социальный профиль и интересы', 'openSocialSettings()'],
      ['Сообщества', 'openCommunities()']
    ]) +
    group(paidSaleV164() ? '⭐ Тарифы' : 'Мои заказы', [[paidSaleV164() ? 'Тарифы и мои заказы' : 'История услуг площадки', 'openBusinessPlans()']]) +
    group('⚙️ Настройки и безопасность', [
      ['✏️ Редактировать профиль', 'openEditProfile()'],
      ['Подтверждение телефона', 'openPhoneVerification()'],
      ['Чёрный список', 'openBlockedUsers()'],
      ['Очистить неотправленные вложения', 'cleanUnsentFilesV30(this)']
    ]) +
    group('Аккаунт', [['Удалить аккаунт', 'openAccountDeletionV31()']]) +
    (isAdmin || isOwner
      ? group('🛡️ Управление', [
          ...(isAdmin
            ? [
                ['🛡️ Панель модерации', "navigate('admin')"],
                ['Очередь поддержки', 'openSupportV30(true)']
              ]
            : []),
          ...(isOwner ? [['👑 Панель владельца', "navigate('owner')"]] : [])
        ])
      : '') +
    `<div class="profile-footer"><span class="small muted">${esc(user.email || '')}</span>${btn('Выйти', "signOut('ask')")}</div><p class="small muted" data-last-login-v164>${user.last_sign_in_at ? 'Последний вход: ' + esc(new Date(user.last_sign_in_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '. ' : ''}«Выйти» спросит, где закрыть вход: только здесь или на всех устройствах. Если не заходить 30 дней, сайт попросит войти заново.</p>`
  );
}
async function serviceRpcV30(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_service_v30', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function serviceSubmitV30(event, action, values, after) {
  return workspaceAction(event, async (actor, form) => {
    const stamp = accountStampV29(),
      result = await serviceRpcV30(action, gimmiCore.once(form, values(new FormData(form)))); // п. 525: с номером отправки
    if (accountCurrentV29(stamp) && form.isConnected) await after?.(result);
  });
}
function serviceDoV30(button, action, data, after) {
  return workspaceBusy(button, async () => {
    const stamp = accountStampV29();
    await serviceRpcV30(action, data);
    if (accountCurrentV29(stamp) && button.isConnected) await after?.();
  });
}
function ticketNumberV30(n) {
  return 'ГИММИ-' + String(n).padStart(5, '0');
}
function openSupportV30(staff = false, offset = 0, status = '') {
  supportListV138 = { staff, offset, status, stamp: accountStampV29() };
  return growthView(
    staff ? '🛟 Очередь поддержки' : '🛟 Поддержка',
    () => serviceRpcV30(staff ? 'support_queue' : 'tickets', { offset, status }),
    s =>
      `<p class="small muted">${staff ? 'Обращения пользователей. Отвечай от имени поддержки; изменение статуса сохраняется в истории.' : 'Задай вопрос и следи за ответом по номеру обращения. Это переписка внутри сайта; срок ответа пока не установлен.'}</p>${!staff ? '<button class="btn block" data-on-click="openSupportCreateV30()">Новое обращение</button>' : ''}<label class="fieldset"><span class="fieldlabel">Статус</span><select class="field" data-on-change="openSupportV30(${staff},0,this.value)"><option value="">Все статусы</option>${Object.entries(
        supportStatusesV30
      )
        .map(([v, l]) => `<option value="${v}" ${status === v ? 'selected' : ''}>${l}</option>`)
        .join(
          ''
        )}</select></label>${s.items.map(t => `<article class="card support-ticket"><div class="row between"><b>${esc(ticketNumberV30(t.number))}</b><span class="chip">${esc(supportStatusesV30[t.status])}</span></div><h3>${esc(t.subject)}</h3><p class="small muted">${esc(supportCategoriesV30[t.category])} · ${gimmiCore.when(t.updated_at)}</p><button class="btn ghost block" data-on-click="rememberSupportV138('${t.id}');openSupportTicketV30('${t.id}')">Открыть обращение</button></article>`).join('') || '<p class="empty">Обращений с таким статусом нет.</p>'}<div class="row between growth-pager"><button class="btn ghost" ${offset ? '' : 'disabled'} data-on-click="openSupportV30(${staff},${Math.max(0, offset - 30)},'${status}')">Назад</button><button class="btn ghost" ${s.items.length === 30 ? '' : 'disabled'} data-on-click="openSupportV30(${staff},${offset + 30},'${status}')">Дальше</button></div>${!staff && s.staff ? '<button class="btn ghost block" data-on-click="openSupportV30(true)">Очередь поддержки</button>' : ''}`
  );
}
function openSupportCreateV30() {
  if (!requireAuth()) return;
  modal({
    title: '🛟 Новое обращение',
    body: `<p class="notice small">Опиши проблему и нужный результат. Не отправляй пароли, коды из SMS, данные карты и документы.</p><form data-on-submit="serviceSubmitV30(event,'ticket_create',f=>({id:f.get('id'),subject:f.get('subject'),category:f.get('category'),body:f.get('body')}),t=>openSupportTicketV30(t.id))"><input type="hidden" name="id" value="${crypto.randomUUID()}">${growthField('Тема', 'subject', 'text', 'minlength="4" maxlength="120" required')}<select class="field" name="category" aria-label="Тема обращения">${Object.entries(
      supportCategoriesV30
    )
      .map(([v, l]) => `<option value="${v}">${l}</option>`)
      .join(
        ''
      )}</select>${growthField('Что произошло', 'body', 'textarea', 'minlength="10" maxlength="4000" required')}${growthAlert()}${gimmiCore.pdNote()}<button class="btn block" type="submit">Создать обращение</button></form>`
  });
}
function openSupportTicketV30(id) {
  return growthView(
    '🛟 Обращение',
    () => serviceRpcV30('ticket_get', { id }),
    s => {
      const t = s.ticket;
      return `<div class="row between"><b>${esc(ticketNumberV30(t.number))}</b><span class="chip">${esc(supportStatusesV30[t.status])}</span></div><h3>${esc(t.subject)}</h3><p class="small muted">${esc(supportCategoriesV30[t.category])}</p><div class="support-thread" tabindex="0" role="region" aria-label="Переписка с поддержкой">${s.replies.map(r => `<article class="support-reply ${r.staff ? 'from-support' : ''}"><b>${r.staff ? '🛟 Поддержка' : '👤 Автор обращения'}</b><p class="qa-text">${esc(r.body)}</p><span class="small muted">${gimmiCore.when(r.created_at)}</span></article>`).join('')}</div>${t.status !== 'closed' ? `<form data-on-submit="serviceSubmitV30(event,'ticket_reply',f=>({id:'${id}',body:f.get('body')}),()=>openSupportTicketV30('${id}'))">${growthField(s.staff ? 'Ответ поддержки' : 'Твой ответ', 'body', 'textarea', 'minlength="2" maxlength="4000" required')}${growthAlert()}<button class="btn block" type="submit">Отправить ответ</button></form>` : ''}${
        s.staff
          ? `<form data-on-submit="serviceSubmitV30(event,'ticket_status',f=>({id:'${id}',status:f.get('status')}),()=>openSupportTicketV30('${id}'))"><label class="fieldset"><span class="fieldlabel">Изменить статус</span><select class="field" name="status">${Object.entries(
              supportStatusesV30
            )
              .map(([v, l]) => `<option value="${v}" ${t.status === v ? 'selected' : ''}>${l}</option>`)
              .join(
                ''
              )}</select></label>${growthAlert()}<button class="btn ghost block" type="submit">Сохранить статус</button></form>`
          : `<button class="btn gray block" data-on-click="serviceDoV30(this,'ticket_status',{id:'${id}',status:'${t.status === 'closed' || t.status === 'resolved' ? 'in_progress' : 'closed'}'},()=>openSupportTicketV30('${id}'))">${t.status === 'closed' || t.status === 'resolved' ? 'Открыть обращение снова' : 'Закрыть обращение'}</button>`
      }<details><summary>История статусов</summary>${s.events.map(e => `<p class="small">${esc(supportStatusesV30[e.status])} · ${gimmiCore.when(e.created_at)}</p>`).join('')}</details><button class="btn ghost block" data-on-click="backToSupportV138(${s.staff},'${t.id}')">К списку обращений</button>`;
    }
  );
}
