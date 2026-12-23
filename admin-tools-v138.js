async function startAdminPanelV138() {
  const stamp = accountStampV29();
  const el = $('adminContent');
  if (!el) return;
  if (!user || !isAdmin) {
    el.innerHTML =
      '<div class="notice">Нет доступа к панели. Назначь свой UUID администратором через SQL Editor.</div>';
    return;
  }
  el.innerHTML = '<div class="empty">Загрузка модерации…</div>';
  adminInboxV158 = null;
  try {
    const [a, b] = await Promise.all([
      db
        .from('hochu_reports')
        .select('id,reporter_id,target_type,target_id,reason,details,status,created_at,reported_user_id,evidence')
        .order('created_at', { ascending: false })
        .limit(100),
      db.rpc('hochu_admin_suspensions_v10')
    ]);
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    if (a.error) throw a.error;
    if (b.error) throw b.error;
    adminReports = a.data || [];
    adminSuspensions = b.data || [];
    // Состояние самой заявки отдельно от статуса жалобы. Читаем актуальные данные из Supabase.
    const requestIds = [...new Set(adminReports.filter(r => r.target_type === 'request').map(r => r.target_id))];
    adminReportRequestStates = new Map();
    if (requestIds.length) {
      const rs = await db.from('requests').select('id,is_hidden').in('id', requestIds);
      if (!accountCurrentV29(stamp) || !el.isConnected) return;
      if (rs.error) throw rs.error;
      for (const row of rs.data || []) adminReportRequestStates.set(row.id, !!row.is_hidden);
    }
    renderAdminPanel();
    if (adminSection === 'requests') await loadAdminRequests();
    if (adminSection === 'audit') await loadAdminAudit();
  } catch (err) {
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    el.innerHTML = '<div class="notice">Ошибка: ' + esc(err.message) + '</div>';
  }
}
function adminReportCard(r) {
  const isRequest = r.target_type === 'request';
  const known = isRequest && adminReportRequestStates.has(r.target_id);
  const hidden = known && adminReportRequestStates.get(r.target_id);
  const complaintStatus = r.status === 'new' ? 'Открыта' : r.status === 'resolved' ? 'Рассмотрена' : 'Отклонена';
  const requestStatus = !known ? 'Недоступна' : hidden ? '🙈 Скрыта' : '👁️ Видима';
  const kindLabel = ADMIN_REPORT_KINDS_V158[r.target_type] || 'Продавец';
  // ГИММИ 158 (AUDIT-086): у открытой жалобы на видимое желание — «Скрыть и закрыть жалобу» одним подтверждением.
  const hideAndClose = isRequest && known && !hidden && r.status === 'new';
  const requestActions = isRequest
    ? `<button class="btn ghost" data-on-click="adminViewRequest('${r.target_id}')">Открыть желание</button>${known ? (hidden ? `<button class="btn gray" data-on-click="adminAction('show_request','${r.target_id}')">Вернуть заявку</button>` : hideAndClose ? gimmiCore.html`<button class="btn warn" data-action="admin-hide-close-v158" data-report="${r.id}">Скрыть и закрыть жалобу</button>` : `<button class="btn warn" data-on-click="adminAction('hide_request','${r.target_id}')">Скрыть заявку</button>`) : '<span class="muted small">Статус заявки недоступен, действие отключено</span>'}<button class="btn ghost" data-on-click="adminRequestHistory('${r.target_id}')">🕓 История желания</button>`
    : r.target_type === 'seller'
      ? `<button class="btn ghost" data-on-click="showSeller('${r.target_id}')">Профиль</button><button class="btn warn" data-on-click="adminSuspend('${r.target_id}')">Ограничить</button>`
      : r.reported_user_id
        ? gimmiCore.html`<button class="btn ghost" data-action="admin-person-v158" data-user="${r.reported_user_id}">Профиль автора</button><button class="btn warn" data-action="admin-suspend-v158" data-user="${r.reported_user_id}">Ограничить автора</button>`
        : '';
  return `<div class="card"><div class="row between" style="flex-wrap:wrap"><b>${esc(reasons[r.reason] || r.reason)}</b><span class="chip">Жалоба: ${complaintStatus}</span></div>
 ${isRequest ? `<p><span class="chip ${known && !hidden ? 'green' : ''}">Заявка: ${requestStatus}</span></p>` : ''}
 <p class="muted small">${esc(kindLabel)} · ${esc(r.target_id)}<br>${new Date(r.created_at).toLocaleString('ru-RU')}${r.status === 'new' ? ' · ждёт ' + esc(adminModV158.wait(r.created_at)) : ''}</p>
 <p>${esc(r.details || 'Без комментария')}</p>${r.evidence ? gimmiCore.html`<blockquote class="admin-evidence-v158"><span class="small muted">Текст из переписки (снят при жалобе)</span><br>${r.evidence}</blockquote>` : ''}
 <div class="row" style="flex-wrap:wrap">${requestActions}${r.status === 'new' ? `<button class="btn gray" data-on-click="adminAction('resolve_report','${r.id}')">Рассмотрено</button><button class="btn gray" data-on-click="adminAction('dismiss_report','${r.id}')">Отклонить</button>` : ''}</div></div>`;
}
function renderAdminPanel() {
  const el = $('adminContent'),
    open = adminReports.filter(r => r.status === 'new');
  el.innerHTML = `<section id="adminInboxV158" class="card admin-inbox-v158" aria-label="Входящие модерации">${adminModV158.inbox(adminInboxV158)}</section>${adminSectionTabs()}<div id="adminReportsSection" style="display:${adminSection === 'reports' ? 'block' : 'none'}"><div class="card"><b>Жалобы: ${open.length} открытых / ${adminReports.length} последних</b><p class="muted small">Статус жалобы и видимость заявки отображаются отдельно. «Скрыть и закрыть жалобу» скрывает желание и закрывает все открытые жалобы на него.</p></div><h2>Жалобы</h2>${adminModV158.filter()}${adminModV158.filtered().length ? adminModV158.filtered().map(adminReportCard).join('') : '<div class="empty">Жалоб нет</div>'}<h2>Ограниченные аккаунты</h2>${adminSuspensions.length ? adminSuspensions.map(s => `<div class="card"><p class="small">${esc(s.user_id)}</p><b>${esc(s.reason)}</b><p><button class="btn ghost" data-on-click="adminAction('unsuspend_user','${s.user_id}')">Снять ограничение</button></p></div>`).join('') : '<div class="empty">Нет ограниченных аккаунтов</div>'}</div><div id="adminRequestsSection" style="display:${adminSection === 'requests' ? 'block' : 'none'}">${adminRequestsMarkup()}</div><div id="adminAuditSection" style="display:${adminSection === 'audit' ? 'block' : 'none'}">${adminAuditMarkup()}</div><div id="adminVerificationSection" style="display:${adminSection === 'verification' ? 'block' : 'none'}">${verificationAdminMarkup()}</div><div id="adminControlV156" style="display:${adminSection === 'control156' ? 'block' : 'none'}"></div>`;
  if (adminSection === 'control156') openControlV156($('adminControlV156'));
  if (!adminInboxV158) adminModV158.load();
}
// ГИММИ 156: «Метрики и система» (воронка, источники, оценка ГИММИ, пользователи, фото, здоровье, переключатели) — лениво.
function openControlV156(host, section) {
  if (!host) return;
  host.innerHTML = '<div class="loader">Загрузка раздела…</div>';
  lazyScriptV138('control-v156.js')
    .then(() => {
      if (host.isConnected) window.gimmiControlV156.open(host, section);
    })
    .catch(() => {
      if (host.isConnected)
        host.innerHTML =
          '<div class="empty">Раздел не загрузился. <button type="button" class="btn ghost" data-on-click="openControlV156($(\'adminControlV156\'))">Повторить</button></div>';
    });
}
function showControlV156(section) {
  try {
    sessionStorage.setItem('gimmi_control_v156', section);
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  if (isAdmin) {
    adminSection = 'control156';
    if (mode === 'admin') renderAdminPanel();
    else navigate('admin');
    return;
  }
  modal({ title: 'Метрики и система', body: '<div id="ownerControlV156"></div>' });
  openControlV156($('ownerControlV156'), section);
}
async function adminViewRequest(id) {
  let r = requests.find(x => x.id === id);
  if (!r) {
    const { data, error } = await db
      .from('requests')
      .select(
        requestFieldsV138
      )
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return toast('Желание недоступно');
    r = data;
  }
  if (!requests.some(x => x.id === id)) requests.unshift(r);
  showRequest(id);
}
async function adminSuspend(id) {
  if (!isAdmin) return;
  const reason = await gimmiCore.ask({
    title: 'Причина блокировки',
    text: 'Минимум 4 символа',
    value: 'Нарушение правил платформы',
    ok: 'Заблокировать'
  });
  if (reason === null) return;
  await adminAction('suspend_user', id, reason);
}
async function adminAction(action, id, reason = '') {
  if (!isAdmin || !user) return toast('Недостаточно прав');
  if (action === 'hide_request' || action === 'show_request') {
    return openAdminRequestConfirm(action, id);
  }
  if (!(await gimmiCore.ask({ title: 'Подтвердить действие модерации?', input: false, ok: 'Да' }))) return;
  return adminExecuteAction(action, id, reason);
}
async function adminExecuteAction(action, id, reason = '') {
  if (!isAdmin || !user) return toast('Недостаточно прав');
  const key = 'admin:' + action + ':' + id;
  if (!startAction(key)) return false;
  try {
    const { error } = await db.rpc('hochu_admin_action_v10', { p_action: action, p_target: id, p_reason: reason });
    if (error) throw error;
    closeModal();
    toast('Действие выполнено');
    await refreshAll();
    await loadAdminPanel();
    return true;
  } catch (err) {
    toast('Ошибка модерации: ' + (err.message || err));
    return false;
  } finally {
    endAction(key);
  }
}
async function openAdminRequestConfirm(action, id) {
  if (!isAdmin || !user) return toast('Недостаточно прав');
  const key = 'admin:lookup:' + id;
  if (!startAction(key)) return;
  let r;
  try {
    const { data, error } = await db.from('requests').select('id,title,is_hidden').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Желание не найдено');
    r = data;
  } catch (err) {
    toast('Не удалось прочитать заявку: ' + err.message);
    return;
  } finally {
    endAction(key);
  }
  const hiding = action === 'hide_request';
  if (Boolean(r.is_hidden) === hiding) {
    toast(hiding ? 'Заявка уже скрыта' : 'Заявка уже видима');
    return;
  }
  modal({
    title: hiding ? '🙈 Скрыть заявку' : '👁️ Вернуть заявку',
    body: `
 <div class="notice" style="margin:12px 0">${hiding ? 'Заявка будет скрыта от остальных пользователей.' : 'Заявка снова станет видимой в соответствии с её статусом.'}</div>
 <div class="card admin-meta"><b>${esc(r.title)}</b><p class="muted small">ID: ${esc(r.id)}</p></div>
 <form data-on-submit="adminRequestConfirmSubmit(event,'${action}','${r.id}')">
 <label class="fieldlabel" for="adminModerationReason">${hiding ? 'Причина скрытия — обязательно (8–500 символов)' : 'Причина восстановления — по желанию'}</label>
 <textarea id="adminModerationReason" class="field" maxlength="500" ${hiding ? 'minlength="8" required' : ''} rows="3" placeholder="${hiding ? 'Укажи конкретное нарушение правил' : 'Например, нарушение не подтвердилось'}" data-on-input="adminUpdateReasonCounter()"></textarea>
 <div id="adminReasonCounter" class="admin-reason-counter">0 / 500</div>
 <label class="admin-confirm-label"><input id="adminConfirmCheck" type="checkbox" required><span>Подтверждаю действие с заявкой <b>${esc(r.title)}</b></span></label>
 <button class="btn block ${hiding ? 'warn' : ''}" type="submit" id="adminConfirmSubmit">${hiding ? 'Подтвердить скрытие' : 'Подтвердить восстановление'}</button>
 <button class="btn gray block" type="button" style="margin-top:9px" data-on-click="closeModal()">Отмена</button>
 </form>`
  });
}
function adminUpdateReasonCounter() {
  const el = $('adminReasonCounter'),
    value = $('adminModerationReason')?.value || '';
  if (el) el.textContent = value.trim().length + ' / 500';
}
async function adminRequestConfirmSubmit(event, action, id) {
  event.preventDefault();
  if (!user || !isAdmin) return;
  const reason = String($('adminModerationReason')?.value || '').trim();
  if (action === 'hide_request' && (reason.length < 8 || reason.length > 500))
    return toast('Причина скрытия: 8–500 символов');
  if (!$('adminConfirmCheck')?.checked) return toast('Подтверди действие');
  const button = $('adminConfirmSubmit');
  if (button) button.disabled = true;
  const ok = await adminExecuteAction(action, id, reason);
  if (!ok && button) button.disabled = false;
}
async function adminRequestHistory(id) {
  if (!user || !isAdmin) return toast('Недостаточно прав');
  const r = adminRequestItems.find(x => x.id === id) || requests.find(x => x.id === id);
  modal({
    title: '🕓 История желания',
    body: `<p class="muted small admin-meta">${esc(r?.title || id)}</p><div id="adminRequestHistoryBody" class="loader">Загрузка истории…</div>`
  });
  try {
    const { data, error } = await db.rpc('hochu_admin_request_history_v163', { p_request_id: id });
    if (error) throw error;
    const el = $('adminRequestHistoryBody');
    if (!el) return;
    el.className = '';
    el.innerHTML = (data || []).length
      ? (data || [])
          .map(
            item => `<div class="card">
   <b>${item.action === 'hide_request' ? '🙈 Заявка скрыта' : '👁️ Заявка восстановлена'}</b>
   <p class="small muted admin-meta">${esc(new Date(item.created_at).toLocaleString('ru-RU'))}<br>Модератор: ${esc(item.admin_id)}</p>
   ${item.details?.reason ? `<p class="admin-meta"><b>Причина:</b> ${esc(item.details.reason)}</p>` : ''}
   </div>`
          )
          .join('')
      : '<div class="empty">Действий по заявке пока нет</div>';
  } catch (err) {
    const el = $('adminRequestHistoryBody');
    if (el) {
      el.className = 'notice';
      el.textContent = 'Не удалось получить историю: ' + err.message;
    }
  }
}

// Гимми v16.1 — поиск заявок и защищённый журнал администратора.
function adminSectionTabs() {
  const tabs = [
    ['reports', '⚑ Жалобы'],
    ['requests', '📋 Заявки'],
    ['audit', '🕓 История'],
    ['verification', '🏢 Верификация'],
    ['control156', '📊 Метрики и система']
  ];
  return `<div class="row" style="flex-wrap:wrap;margin:12px 0">${tabs.map(([id, label]) => `<button class="btn ${adminSection === id ? '' : 'ghost'}" data-on-click="adminSwitchSection('${id}')">${label}</button>`).join('')}</div>`;
}
function adminSwitchSection(section) {
  if (!isAdmin || !['reports', 'requests', 'audit', 'verification', 'control156'].includes(section)) return;
  adminSection = section;
  renderAdminPanel();
  if (section === 'requests') loadAdminRequests();
  if (section === 'verification') loadVerificationQueue();
  if (section === 'audit') loadAdminAudit();
}
function adminRequestsMarkup() {
  return `<h2>Управление заявками</h2><p class="muted small">Поиск по названию или точному UUID заявки / покупателя. Скрытые заявки выделены отдельно. Все изменения проверяет Supabase.</p>
 <form data-on-submit="adminRequestSearch(event)" class="card" style="margin-bottom:12px">
 <label class="fieldlabel">Название или UUID заявки / покупателя</label>
 <input id="adminRequestSearch" class="field" maxlength="120" placeholder="Например, Тест антиспама" value="${esc(adminRequestQuery)}">
 <label class="fieldlabel" style="display:block;margin-top:10px">Статус</label>
 <select id="adminRequestStatus" class="field">
 <option value="all" ${adminRequestStatus === 'all' ? 'selected' : ''}>Любой статус</option>
 <option value="open" ${adminRequestStatus === 'open' ? 'selected' : ''}>Активные</option>
 <option value="closed" ${adminRequestStatus === 'closed' ? 'selected' : ''}>Закрытые</option>
 <option value="completed" ${adminRequestStatus === 'completed' ? 'selected' : ''}>Завершённые</option>
 <option value="hidden" ${adminRequestStatus === 'hidden' ? 'selected' : ''}>Скрытые модератором</option>
 </select>
 <button class="btn block" type="submit" style="margin-top:12px">🔎 Найти желания</button></form>
 <div id="adminRequestResults"><div class="empty">Загрузка…</div></div>`;
}
function adminRequestSearch(e) {
  e.preventDefault();
  adminRequestQuery = String($('adminRequestSearch')?.value || '')
    .trim()
    .slice(0, 120);
  adminRequestStatus = String($('adminRequestStatus')?.value || 'all');
  adminRequestOffset = 0;
  loadAdminRequests();
}
function adminRequestCard(r) {
  const hidden = !!r.is_hidden;
  const statusLabel = { open: 'Активна', closed: 'Закрыта', completed: 'Завершена' }[r.status] || r.status;
  const stamp = r.created_at ? new Date(r.created_at).toLocaleString('ru-RU') : '';
  return `<div class="card"><div class="row between"><b style="overflow-wrap:anywhere">${esc(r.title)}</b><span class="chip">${hidden ? '🙈 Скрыта' : esc(statusLabel)}</span></div>
 <p class="muted small" style="overflow-wrap:anywhere">${esc(r.id)}<br>Покупатель: ${esc(r.buyer_id)}<br>${esc(r.category || '')} · ${esc(r.city || '')} · ${esc(stamp)}</p>
 <div class="admin-actions"><button class="btn ghost" data-on-click="adminViewRequest('${r.id}')">Открыть</button>
 <button class="btn ghost" data-on-click="adminRequestHistory('${r.id}')">🕓 История</button>
 ${hidden ? `<button class="btn gray" data-on-click="adminAction('show_request','${r.id}')">Вернуть заявку</button>` : `<button class="btn warn" data-on-click="adminAction('hide_request','${r.id}')">Скрыть заявку</button>`}</div></div>`;
}
async function loadAdminRequests(more = false) {
  const stamp = accountStampV29();
  if (!user || !isAdmin || adminSection !== 'requests') return;
  const el = $('adminRequestResults');
  if (!el) return;
  if (!more) {
    adminRequestItems = [];
    adminRequestOffset = 0;
    el.innerHTML = '<div class="empty">Идёт поиск…</div>';
  }
  try {
    let q = db
      .from('requests')
      .select('id,buyer_id,title,category,city,status,is_hidden,created_at')
      .order('created_at', { ascending: false })
      .range(adminRequestOffset, adminRequestOffset + 49);
    if (adminRequestStatus === 'hidden') q = q.eq('is_hidden', true);
    else if (adminRequestStatus !== 'all') q = q.eq('status', adminRequestStatus);
    if (adminRequestQuery) {
      const val = adminRequestQuery;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
      if (isUuid) q = q.or(`id.eq.${val},buyer_id.eq.${val}`);
      else q = q.ilike('title', '%' + val.replace(/[%_]/g, '') + '%');
    }
    const { data, error } = await q;
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    if (error) throw error;
    adminRequestItems = more ? [...adminRequestItems, ...(data || [])] : data || [];
    adminRequestOffset += data?.length || 0;
    adminRequestHasMore = (data || []).length === 50;
    const view = $('adminRequestResults');
    if (!view) return;
    view.innerHTML = adminRequestItems.length
      ? `<p class="muted small">Загружено: ${adminRequestItems.length}</p>${adminRequestItems.map(adminRequestCard).join('')}${adminRequestHasMore ? '<button class="btn ghost block" data-on-click="loadAdminRequests(true)">Показать ещё 50</button>' : ''}`
      : '<div class="empty">Заявки не найдены</div>';
  } catch (err) {
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    const view = $('adminRequestResults');
    if (view) view.innerHTML = `<div class="notice">Ошибка поиска: ${esc(err.message)}</div>`;
  }
}
function adminAuditMarkup() {
  return `<h2>История модерации</h2><p class="muted small">Последние 100 успешных административных действий, полученные через защищённую RPC-функцию.</p>
 <button class="btn ghost" data-on-click="loadAdminAudit()">↻ Обновить историю</button><div id="adminAuditResults" style="margin-top:12px"><div class="empty">Загрузка…</div></div>`;
}
async function loadAdminAudit() {
  const stamp = accountStampV29();
  if (!user || !isAdmin || adminSection !== 'audit') return;
  const el = $('adminAuditResults');
  if (!el) return;
  el.innerHTML = '<div class="empty">Загрузка истории…</div>';
  try {
    const { data, error } = await db.rpc('hochu_admin_audit_list_v161');
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    if (error) throw error;
    adminAuditEvents = data || [];
    el.innerHTML = adminAuditEvents.length
      ? adminAuditEvents
          .map(
            item => `<div class="card">
  <b>${esc(item.action)}</b><p class="muted small" style="overflow-wrap:anywhere">${new Date(item.created_at).toLocaleString('ru-RU')}<br>Администратор: ${esc(item.admin_id)}<br>Объект: ${esc(item.target_id || '—')}</p>
  ${item.details && Object.keys(item.details).length ? `<p class="small" style="overflow-wrap:anywhere">${esc(JSON.stringify(item.details))}</p>` : ''}</div>`
          )
          .join('')
      : '<div class="empty">История пока пуста</div>';
  } catch (err) {
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    el.innerHTML = `<div class="notice">Не удалось прочитать журнал: ${esc(err.message)}. Сначала установи SQL v16.1.</div>`;
  }
}

async function startOwnerPanelV138() {
  const stamp = accountStampV29();
  const el = $('ownerContent');
  if (!el) return;
  if (!user || !isOwner) {
    el.innerHTML = '<div class="empty">Доступ только владельцу</div>';
    return;
  }
  el.innerHTML = '<div class="loader">Загружаем статистику…</div>';
  try {
    // ГИММИ 156 (AUD-077): пользователи ищутся на сервере по страницам, а не загружаются по 500 в браузер.
    const dash = await db.rpc('hochu_owner_dashboard_v11');
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    if (dash.error) throw dash.error;
    const d = dash.data || {};
    ownerUsers = [];
    const count = x => Number(x || 0).toLocaleString('ru-RU');
    const metrics = [
      ['👥 Пользователи', d.users],
      ['📋 Заявки', d.requests],
      ['🛍️ Предложения', d.offers],
      ['🤝 Сделки', d.deals],
      ['🚩 Открытые жалобы', d.open_reports],
      ['🛡️ Модераторы', d.moderators]
    ];
    // CL2-ADM-01: сверху — «Сегодня» (6 чисел) и очереди модерации; прежние блоки v11/v13 — в свёрнутой «Подробной аналитике».
    el.innerHTML =
      '<section class="today-v157" id="todayV157" aria-label="Сегодня"><div class="loader">Считаем…</div></section><details class="owner-more-v157 owner-details-v157"><summary>Подробная аналитика</summary><p class="row"><button type="button" class="btn ghost" data-action="today-go" data-go="classic">Прежнее окно статистики</button></p><div class="owner-grid">' +
      metrics
        .map(
          ([label, n]) =>
            `<div class="card" style="margin:0"><div class="muted small">${esc(label)}</div><div class="g-num-28" style="margin-top:7px">${count(n)}</div></div>`
        )
        .join('') +
      '</div>' +
      '<div id="ownerAnalytics"></div><button class="btn ghost block" style="margin:12px 0" data-on-click="openOwnerProStatsV193()">⭐ PRO · Статистика подписок</button></details><h2 id="people154">👥 Управление пользователями</h2><div id="ownerUsersList"></div>' +
      '<p class="notice">🔐 v15: ограничение кнопок в браузере не заменяет серверные проверки. Перед публичным запуском проверь SQL-аудит RLS, доступы RPC и Storage. Отчёт не изменяет данные.</p>';
    void todayPanelV157(stamp);
    void mountControl(el, stamp);
    renderOwnerUsers();
    await loadOwnerAnalytics();
  } catch (e) {
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    el.innerHTML = `<div class="notice">Ошибка панели владельца: ${esc(e.message)}. Сначала выполни SQL-файл обновления в Supabase.</div>`;
  }
}

/* CL2-ADM-01: «Сегодня» — 6 чисел, каждое ведёт в свой раздел; строка «Входящие модерации» со счётчиками очередей. */
const TODAY_GO_V157 = {
  funnel: () => showControlV156('funnel'),
  concierge: () => showControlV156('concierge'),
  health: () => showControlV156('health'),
  classic: () => healthV149(),
  admin: () => navigate('admin'),
  support: () => openSupportV30(true),
  social: () => openSocialModeration(),
  ads: () => openCampaignReview(),
  cases: () => openCaseQueue(),
  questions: () => openQuestionReports()
};
gimmiCore.actions.on('today-go', el => {
  try {
    TODAY_GO_V157[el.dataset.go]?.();
  } catch (e) {
    gimmiCore.report('today-go', 'admin-tools-v138', e);
  }
});
async function todayPanelV157(stamp) {
  const host = $('todayV157');
  if (!host) return;
  gimmiCore.style(
    'todayCssV157',
    `.today-v157{display:grid;gap:10px;margin:0 0 14px}.today-v157 h2{margin:0}
.today-grid-v157{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}@media(min-width:760px){.today-grid-v157{grid-template-columns:repeat(3,minmax(0,1fr))}}
.today-tile-v157{display:grid;gap:2px;text-align:left;padding:12px 14px;min-height:76px;border-radius:var(--g-radius-md,14px);border:1px solid var(--g-line,#dce4da);background:var(--g-paper,#fffdf8);color:var(--g-green,#2f4a3a);font:inherit;cursor:pointer}
.today-tile-v157 b{font-size:22px;line-height:1.15}.today-tile-v157 span{font-size:14px;color:var(--g-muted,#5f6b60)}.today-tile-v157.is-hot{background:var(--g-moss,#e3ead7);border-color:var(--g-sage,#86a58c)}
.today-queues-v157{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px}.today-queues-v157>span{font-weight:600;color:var(--g-green,#2f4a3a)}
.today-q-v157{min-height:40px;padding:6px 12px;border-radius:999px;border:1px solid var(--g-line,#dce4da);background:#f4f2ea;color:#6f6a5f;font:inherit;font-size:14px;cursor:pointer}
.today-q-v157.is-hot{background:var(--g-moss,#e3ead7);color:var(--g-green,#2f4a3a);font-weight:750;border-color:var(--g-sage,#86a58c)}`
  ); // AUDIT-039: в слой legacy
  try {
    const d = await gimmiCore.rpc(
      'gimmi_control_v157',
      { p_action: 'today', p_data: {} },
      { module: 'admin-tools-v138' }
    );
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const H = gimmiCore.html,
      n = x => Number(x || 0).toLocaleString('ru-RU'),
      q = d.queues || {};
    const mod = ['reports', 'support', 'social', 'ads', 'cases', 'questions'].reduce(
      (a, k) => a + Number(q[k] || 0),
      0
    );
    const tiles = [
      [`${n(d.users_today)} / ${n(d.users_7d)}`, 'новых людей: сегодня / 7 дней', 'funnel'],
      [`${n(d.wishes_today)} / ${n(d.wishes_7d)}`, 'новых желаний: сегодня / 7 дней', 'funnel'],
      [n(d.no_offer_24h), 'желаний без предложений дольше суток', 'concierge', d.no_offer_24h > 0],
      [n(mod), 'дел модерации', 'admin', mod > 0],
      [n(d.errors_24h), 'ошибок за сутки', 'health', d.errors_24h > 0],
      [`${n(d.db_percent)}%`, 'база от лимита 500 МБ', 'health', d.db_percent >= 70]
    ];
    const queues = [
      ['reports', 'Жалобы', 'admin'],
      ['support', 'Поддержка', 'support'],
      ['social', 'Соцраздел', 'social'],
      ['ads', 'Реклама', 'ads'],
      ['cases', 'Претензии', 'cases'],
      ['questions', 'Вопросы', 'questions']
    ];
    host.innerHTML = H`<h2>Сегодня</h2><div class="today-grid-v157">${tiles.map(([v, t, go, hot]) => H`<button type="button" class="today-tile-v157${hot ? ' is-hot' : ''}" data-action="today-go" data-go="${go}"><b>${v}</b><span>${t}</span></button>`)}</div>
   <div class="today-queues-v157" aria-label="Входящие модерации"><span>Входящие модерации:</span>${queues.map(([k, t, go]) => H`<button type="button" class="today-q-v157${Number(q[k]) ? ' is-hot' : ''}" data-action="today-go" data-go="${go}">${t} ${n(q[k])}</button>`)}</div>`;
  } catch (e) {
    if (!host.isConnected) return;
    host.innerHTML = '<p class="notice small">Блок «Сегодня» недоступен: ' + esc(gimmiCore.humanError(e)) + '</p>';
  }
}

// Гимми v13 — только агрегированная аналитика, через проверку роли владельца на сервере.
async function loadOwnerAnalytics() {
  const stamp = accountStampV29();
  const host = $('ownerAnalytics');
  if (!host) return;
  host.innerHTML = '<div class="loader">Загрузка аналитики…</div>';
  try {
    const { data: d, error } = await db.rpc('hochu_owner_analytics_v13');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (error) throw error;
    const num = x => Number(x || 0).toLocaleString('ru-RU');
    const cards = [
      ['Регистрации сегодня', num(d.users_today)],
      ['Регистрации за 7 дней', num(d.users_7d)],
      ['Регистрации за 30 дней', num(d.users_30d)],
      ['Заявки за 30 дней', num(d.requests_30d)],
      ['Предложения за 30 дней', num(d.offers_30d)],
      ['Завершённые сделки', num(d.completed_deals)],
      ['Конверсия заявок в завершённые сделки', num(d.conversion_percent) + '%'],
      ['Расчётный оборот завершённых сделок', gimmiCore.money(Number(d.completed_value) || 0)]
    ];
    const daily = Array.isArray(d.daily) ? d.daily : [];
    const cats = Array.isArray(d.categories) ? d.categories : [];
    const max = Math.max(1, ...daily.map(x => Number(x.requests || 0)), ...daily.map(x => Number(x.users || 0)));
    const maxCat = Math.max(1, ...cats.map(x => Number(x.requests || 0)));
    host.innerHTML =
      '<h2>📊 Аналитика маркетплейса</h2><div class="owner-grid">' +
      cards
        .map(
          ([k, v]) =>
            '<div class="card" style="margin:0"><div class="muted small">' +
            esc(k) +
            '</div><div class="g-num-22" style="margin-top:8px;overflow-wrap:anywhere">' +
            esc(v) +
            '</div></div>'
        )
        .join('') +
      '</div>' +
      '<h2>📈 Последние 14 дней</h2><div class="card"><p class="small muted">Тёмно-зелёный — заявки, светло-зелёный — регистрации. Шкала общая.</p><div style="display:flex;gap:5px;align-items:end;height:150px;overflow-x:auto">' +
      daily
        .map(
          x =>
            '<div style="flex:1;min-width:24px;text-align:center"><div style="height:115px;display:flex;align-items:end;justify-content:center;gap:2px"><div title="Заявки: ' +
            num(x.requests) +
            '" style="width:9px;height:' +
            Math.max(2, Math.round((Number(x.requests || 0) / max) * 110)) +
            'px;background:var(--g-green,#2f4a3a);border-radius:3px 3px 0 0"></div><div title="Регистрации: ' +
            num(x.users) +
            '" style="width:9px;height:' +
            Math.max(2, Math.round((Number(x.users || 0) / max) * 110)) +
            'px;background:var(--g-sage,#86a58c);border-radius:3px 3px 0 0"></div></div><div class="muted g-t-13">' +
            esc(x.day) +
            '</div></div>'
        )
        .join('') +
      '</div></div>' +
      '<h2>🏷️ Категории по количеству заявок</h2><div class="card">' +
      (cats.length
        ? cats
            .map(
              x =>
                '<div style="margin:12px 0"><div class="row between"><span>' +
                esc(x.category) +
                '</span><b>' +
                num(x.requests) +
                '</b></div><div style="background:#e8eddf;border-radius:var(--g-radius-sm,10px);height:9px;margin-top:5px"><div style="height:9px;border-radius:var(--g-radius-sm,10px);background:var(--g-green,#2f4a3a);width:' +
                Math.round((Number(x.requests || 0) / maxCat) * 100) +
                '%"></div></div></div>'
            )
            .join('')
        : '<p class="muted">Пока нет заявок</p>') +
      '</div>' +
      '<p class="notice">Оборот рассчитан по ценам выбранных предложений в завершённых сделках. Платежи не проверяются. Конверсия = завершённые сделки / все созданные заявки; это не конверсия уникальных покупателей.</p>';
    window.gimiCloseV117?.addStats(); // причины закрытия желаний за период
  } catch (e) {
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML =
      '<div class="notice">Аналитика v13 недоступна: ' +
      esc(e.message) +
      '. Выполни SQL-обновление v13 в Supabase.</div>';
  }
}

function renderOwnerUsers() {
  const host = $('ownerUsersList');
  if (!host) return;
  // ГИММИ 156 (AUD-077): серверный поиск с карточкой пользователя (control-v156.js); прежний список — запасной вариант.
  if (!ownerUsers.length) {
    host.innerHTML = '<div class="loader">Загрузка поиска…</div>';
    lazyScriptV138('control-v156.js')
      .then(() => {
        if (host.isConnected) window.gimmiControlV156.mountUsers(host);
      })
      .catch(() => {
        if (host.isConnected)
          host.innerHTML =
            '<div class="empty">Поиск не загрузился. <button type="button" class="btn ghost" data-on-click="renderOwnerUsers()">Повторить</button></div>';
      });
    return;
  }
  const q = ownerSearch.trim().toLowerCase();
  const matches = ownerUsers.filter(u =>
    [u.email, u.display_name, u.user_id].some(v =>
      String(v || '')
        .toLowerCase()
        .includes(q)
    )
  );
  host.innerHTML =
    '<p class="small muted">Найдено: ' +
    matches.length +
    ' (максимум 500 последних пользователей)</p>' +
    (matches.length
      ? matches
          .map(
            u =>
              `<div class="card"><b>${esc(u.display_name || 'Без имени')}</b><p class="small muted" style="overflow-wrap:anywhere">${esc(u.email || 'Email не указан')}<br>${esc(u.user_id)}</p><div class="row" style="flex-wrap:wrap"><span class="chip">${u.is_owner ? '👑 Владелец' : u.is_admin ? '🛡️ Модератор' : 'Пользователь'}</span><span class="chip ${u.is_suspended ? '' : 'green'}">${u.is_suspended ? 'Ограничен' : 'Активен'}</span></div><p class="small muted">Заявок: ${Number(u.requests_count || 0)} · Откликов: ${Number(u.offers_count || 0)} · Сделок: ${Number(u.deals_count || 0)}</p><div class="row" style="flex-wrap:wrap;margin-top:10px">${u.is_owner ? '' : `<button class="btn ${u.is_suspended ? 'ghost' : 'warn'}" data-on-click="ownerToggleSuspension('${u.user_id}',${u.is_suspended})">${u.is_suspended ? 'Разблокировать' : 'Ограничить'}</button><button class="btn gray" data-on-click="ownerToggleModerator('${u.user_id}',${u.is_admin})">${u.is_admin ? 'Снять модератора' : 'Назначить модератором'}</button>`}</div></div>`
          )
          .join('')
      : '<div class="empty">Пользователи не найдены</div>');
}
async function ownerToggleSuspension(id, suspended) {
  if (!isOwner || id === user?.id) return;
  const reason = suspended
    ? ''
    : await gimmiCore.ask({
        title: 'Причина ограничения',
        text: 'Минимум 4 символа',
        value: 'Нарушение правил платформы',
        ok: 'Ограничить'
      });
  if (reason === null || (!suspended && reason.trim().length < 4)) return;
  if (!confirm(suspended ? 'Снять ограничение с пользователя?' : 'Ограничить пользователя?')) return;
  try {
    const { error } = await db.rpc('hochu_owner_user_action_v12', {
      p_action: suspended ? 'unsuspend' : 'suspend',
      p_user_id: id,
      p_reason: reason
    });
    if (error) throw error;
    toast('Изменение сохранено');
    await loadOwnerPanel();
  } catch (e) {
    toast('Ошибка: ' + e.message);
  }
}
async function ownerToggleModerator(id, isModerator) {
  if (!isOwner || id === user?.id) return;
  if (
    !(await gimmiCore.ask({
      title: isModerator ? 'Снять права модератора?' : 'Назначить модератором?',
      input: false,
      ok: 'Да'
    }))
  )
    return;
  try {
    const { error } = await db.rpc('hochu_owner_user_action_v12', {
      p_action: isModerator ? 'remove_admin' : 'add_admin',
      p_user_id: id,
      p_reason: ''
    });
    if (error) throw error;
    toast('Права обновлены');
    await refreshAll();
    await loadOwnerPanel();
  } catch (e) {
    toast('Ошибка: ' + e.message);
  }
}

// Mount only after the existing owner-only RPCs have succeeded.
async function mountControl(host, stamp) {
  const card = (label, body) => `<section class="panel153"><h3>${label}</h3>${body}</section>`;
  const hub = document.createElement('section');
  hub.innerHTML =
    '<h2>ГИММИ CONTROL</h2><div class="control154">' +
    card(
      'Обзор',
      '<a href="#ownerAnalytics">Аналитика и динамика</a><br><a href="#people154">Управление пользователями</a>'
    ) +
    card(
      'Метрики и система',
      [
        ['funnel', 'Воронка'],
        ['sources', 'Источники'],
        ['nps', 'Оценка ГИММИ'],
        ['health', 'Здоровье системы'],
        ['flags', 'Функции']
      ]
        .map(([k, t]) => `<button type="button" class="btn ghost" data-on-click="showControlV156('${k}')">${t}</button>`)
        .join('')
    ) +
    card('Модерация', isAdmin ? workspace.action('admin', 'Жалобы и проверки') : 'Нет прав модератора') +
    card(
      'Продвижение',
      '<div data-audit154>Проверяем отчёт…</div><a href="./guide/">Открыть справочник</a><br><button type="button" class="btn ghost" data-editor154>Редактор статей</button><p>Рекламные кабинеты и поисковый трафик · источник не подключён</p>'
    ) +
    card(
      'Монетизация',
      workspace.action('pro', 'Подписки PRO') + '<p>Поступления на счёт · источник не подключён</p>'
    ) +
    card(
      'Инфраструктура',
      (isAdmin ? workspace.action('ops', 'Фоновые задачи') : 'Нет прав модератора') +
        '<p data-speed155>Проверка размера сборки…</p><a href="https://github.com/KraftKA98/-/actions/workflows/ci-v151.yml" target="_blank" rel="noopener noreferrer">Отчёты о скорости в CI</a>'
    ) +
    card(
      'Версия сайта',
      '<p data-release154>Проверяем версию…</p><a href="https://github.com/KraftKA98/-/commits/main/" rel="noopener noreferrer" target="_blank">История обновлений</a>'
    ) +
    '</div>';
  host.classList.remove('loader');
  host.prepend(hub);
  hub.querySelector('[data-editor154]').addEventListener('click', e => editGuide154(e.currentTarget, stamp));
  await Promise.all(
    ['version', 'seo-report', 'performance'].map(async name => {
      const el = hub.querySelector(
        name === 'performance' ? '[data-speed155]' : name === 'version' ? '[data-release154]' : '[data-audit154]'
      );
      try {
        const res = await fetch('./' + name + '.json', { cache: 'no-store', signal: AbortSignal.timeout(7000) });
        if (!res.ok) throw Error();
        const d = await res.json();
        if (!accountCurrentV29(stamp) || !hub.isConnected) return;
        if (name === 'performance') {
          if (
            d.build !== document.querySelector('meta[name=gimmi-build]')?.content ||
            ![d.html, d.js, d.css].every(Number.isFinite)
          )
            throw Error();
          el.textContent =
            'Стартовая сборка, КиБ gzip · HTML ' +
            Math.ceil(d.html / 1024) +
            ' · JS ' +
            Math.ceil(d.js / 1024) +
            ' · CSS ' +
            Math.ceil(d.css / 1024);
          return;
        }
        el.textContent =
          name === 'version'
            ? 'v' + d.version + ' · ' + d.published + ' · ' + d.commit.slice(0, 8)
            : 'В sitemap · ' + d.pages + ' страниц. Ошибки SEO · ' + d.errors.length;
        /* CL2-ADM-09: пять последних выпусков с тем, что изменилось, и ссылка на откат сайта (workflow в GitHub спросит подтверждение). */
        if (
          name === 'version' &&
          Array.isArray(d.releases) &&
          d.releases.length &&
          !hub.querySelector('[data-releases157]')
        ) {
          const box = document.createElement('details');
          box.dataset.releases157 = '';
          box.className = 'releases-v157';
          box.innerHTML =
            '<summary>Последние выпуски</summary>' +
            d.releases
              .map(r =>
                gimmiCore.html`<article><b>${r.version}</b> <span>${r.title}</span><ul>${r.changes.map(c => gimmiCore.html`<li>${c}</li>`)}</ul></article>`.toString()
              )
              .join('') +
            '<a class="btn ghost" href="https://github.com/KraftKA98/-/actions/workflows/rollback-v151.yml" target="_blank" rel="noopener noreferrer">Откатить сайт к прошлой версии…</a><p class="small muted">Откат запускается в GitHub: выбери «Run workflow» и номер выпуска.</p>';
          el.after(box);
        }
      } catch {
        el.textContent = 'Нет данных';
      }
    })
  );
}

// Pages is published from Git. Keep repository credentials and the commit review on GitHub.
async function editGuide154(button, stamp) {
  if (!accountCurrentV29(stamp) || !isOwner || !button.isConnected) return;
  button.disabled = true;
  try {
    const res = await fetch('./guide-source.json', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw Error();
    const articles = await res.json();
    if (!accountCurrentV29(stamp) || !isOwner || !button.isConnected) return;
    const labels = ['Адрес на латинице', 'Заголовок', 'Краткое описание', 'Первый шаг', 'Второй шаг', 'Третий шаг'];
    modal({
      title: 'Справочник ГИММИ',
      body: `<form id="guideEditor154"><label>Материал<select class="field" name="article"></select></label>
   ${labels.map((label, i) => `<label class="fieldset">${label}${i < 3 ? `<input class="field" name="f${i}" required maxlength="130">` : `<textarea class="field" rows="4" name="f${i}" required maxlength="2500"></textarea>`}</label>`).join('')}
   <p>Изменения публикуются через репозиторий после проверки. Скачай исходник, проверь его и замени guide-source.json в своей ветке GitHub. На сервер ГИММИ черновик не отправляется.</p>
   <button type="submit" class="btn">Скачать изменённый справочник</button>
   <a href="https://github.com/KraftKA98/-/edit/main/guide-source.json" target="_blank" rel="noopener noreferrer">Открыть редактор GitHub ↗</a></form>`
    });
    const form = document.getElementById('guideEditor154'),
      menu = form.elements.article;
    articles.forEach((a, i) => menu.add(new Option(a[1], String(i))));
    menu.add(new Option('Новая статья', String(articles.length)));
    let current = 0,
      dirty = false;
    function populate() {
      const article = articles[current];
      labels.forEach((_, i) => {
        form.elements['f' + i].value = article?.[i] || '';
      });
      form.elements.f0.readOnly = !!article;
      dirty = false;
    }
    populate();
    form.addEventListener('input', e => {
      if (e.target !== menu) dirty = true;
    });
    menu.addEventListener('change', () => {
      if (dirty && !confirm('Перейти к другой статье без сохранения?')) {
        menu.value = String(current);
        return;
      }
      current = Number(menu.value);
      populate();
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (!isOwner || !accountCurrentV29(stamp)) return;
      const values = labels.map((_, i) => form.elements['f' + i].value.trim());
      if (!/^[a-z]+(-[a-z]+)*$/.test(values[0]) || articles.some((a, i) => i !== current && a[0] === values[0]))
        return toast('Проверь уникальность и формат адреса');
      if (values.some(v => !v)) return toast('Заполни все поля');
      const copy = articles.slice();
      copy[current] = [
        ...values,
        articles[current]?.[6] || (articles[current] ? '2026-12-15' : new Date().toISOString().slice(0, 10))
      ];
      const link = document.createElement('a');
      link.download = 'guide-source.json';
      link.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' }));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      dirty = false;
    });
  } catch {
    toast('Не удалось открыть справочник. Повтори позже.');
  } finally {
    button.disabled = false;
  }
}

// ГИММИ 158 (AUDIT-035, AUDIT-086): «Входящие модерации» — все очереди одним списком с числом открытых и сроком ожидания.
const ADMIN_REPORT_KINDS_V158 = {
  request: 'Заявка',
  seller: 'Продавец',
  offer: 'Переписка по предложению',
  message: 'Сообщение в переписке',
  direct: 'Личный чат',
  direct_message: 'Сообщение в личном чате',
  meet: 'Встреча «Идём вместе»',
  crowd: 'Совместная покупка',
  review: 'Отзыв о продавце'
};
const ADMIN_QUEUES_V158 = [
  ['reports', 'Жалобы на желания, продавцов и переписку', 'admin-section-v158', 'reports'],
  ['safety', 'Проверка желаний и предложений', 'admin-section-v158', 'safety'],
  ['chat_safety', 'Сигналы из переписки', 'admin-section-v158', 'safety'],
  ['support', 'Очередь поддержки', 'admin-queue-v158', 'support'],
  ['cases', 'Претензии по сделкам', 'admin-queue-v158', 'cases'],
  ['social', 'Жалобы социального раздела', 'admin-queue-v158', 'social'],
  ['questions', 'Жалобы на вопросы', 'admin-queue-v158', 'questions'],
  ['ads', 'Проверка рекламы', 'admin-queue-v158', 'ads']
];
let adminInboxV158 = null,
  adminReportKindV158 = 'open';
const adminModV158 = {
  wait(at) {
    const h = Math.max(0, (Date.now() - new Date(at).getTime()) / 3600000);
    return h < 1 ? 'меньше часа' : h < 48 ? Math.floor(h) + ' ч' : Math.floor(h / 24) + ' дн';
  },
  inbox(rows) {
    const byQueue = new Map((rows || []).map(x => [x.queue, x]));
    const total = (rows || []).reduce((sum, x) => sum + Number(x.open || 0), 0);
    return gimmiCore.html`<div class="row between"><b>Входящие модерации</b><span class="chip ${total ? '' : 'green'}">${rows ? (total ? 'Открыто: ' + total : 'Всё разобрано') : 'Загрузка…'}</span></div>
 <div class="admin-inbox-list-v158">${ADMIN_QUEUES_V158.map(([queue, label, action, target]) => {
   const x = byQueue.get(queue),
     n = Number(x?.open || 0);
   return gimmiCore.html`<button type="button" class="admin-inbox-row-v158 ${n ? 'has-open' : ''}" data-action="${action}" data-target="${target}"><span>${label}</span><span class="small ${n ? '' : 'muted'}">${rows ? (n ? n + ' · ждёт ' + adminModV158.wait(x.oldest) : 'нет') : ''}</span></button>`;
 })}</div>`;
  },
  async load() {
    const stamp = accountStampV29();
    try {
      const { data, error } = await db.rpc('gimmi_moderation_inbox_v158');
      if (error) throw error;
      if (!accountCurrentV29(stamp)) return;
      adminInboxV158 = data || [];
      const box = $('adminInboxV158');
      if (box) box.innerHTML = String(adminModV158.inbox(adminInboxV158));
    } catch (e) {
      gimmiCore.report('admin-inbox', 'admin-tools-v138', e);
    }
  },
  filtered() {
    const list =
      adminReportKindV158 === 'open'
        ? adminReports.filter(r => r.status === 'new').sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        : adminReportKindV158 === 'chat'
          ? adminReports.filter(r => !['request', 'seller'].includes(r.target_type))
          : adminReportKindV158 === 'all'
            ? adminReports
            : adminReports.filter(r => r.target_type === adminReportKindV158);
    return list;
  },
  filter() {
    const opts = [
      ['open', 'Открытые, старые сверху'],
      ['all', 'Все последние'],
      ['request', 'Желания'],
      ['seller', 'Продавцы'],
      ['chat', 'Переписка']
    ];
    return gimmiCore.html`<div class="admin-report-filter-v158" role="group" aria-label="Какие жалобы показать">${opts.map(([id, label]) => gimmiCore.html`<button type="button" class="btn ${adminReportKindV158 === id ? '' : 'ghost'}" data-action="admin-report-kind-v158" data-kind="${id}" aria-pressed="${adminReportKindV158 === id}">${label}</button>`)}</div>`;
  }
};
gimmiCore.actions.on('admin-report-kind-v158', el => {
  adminReportKindV158 = el.dataset.kind;
  renderAdminPanel();
});
gimmiCore.actions.on('admin-section-v158', el => {
  adminSwitchSection(el.dataset.target);
  document
    .getElementById(el.dataset.target === 'safety' ? 'adminSafetyV151' : 'adminReportsSection')
    ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
});
gimmiCore.actions.on('admin-queue-v158', el => {
  const open = {
    support: () => openSupportV30(true),
    cases: () => openCaseQueue(),
    social: () => openSocialModeration(),
    questions: () => openQuestionReports(),
    ads: () => openCampaignReview()
  }[el.dataset.target];
  try {
    open?.();
  } catch (e) {
    gimmiCore.report('admin-queue', 'admin-tools-v138', e);
  }
});
gimmiCore.actions.on('admin-person-v158', el => {
  try {
    openUserPage(el.dataset.user);
  } catch (e) {
    gimmiCore.report('admin-person', 'admin-tools-v138', e);
  }
});
gimmiCore.actions.on('admin-suspend-v158', el => adminSuspend(el.dataset.user));
gimmiCore.actions.on('admin-hide-close-v158', el => {
  const r = adminReports.find(x => x.id === el.dataset.report);
  if (!r) return;
  modal({
    title: 'Скрыть и закрыть жалобу',
    body: gimmiCore.html`<p class="muted small">Желание будет скрыто от остальных, эта и другие открытые жалобы на него — закрыты.</p>
 <form data-hide-close-v158="${r.id}"><label class="fieldlabel" for="adminHideCloseReason">Причина скрытия — обязательно (8–500 символов)</label>
 <textarea id="adminHideCloseReason" class="field" name="reason" rows="3" minlength="8" maxlength="500" required>${reasons[r.reason] ? 'Жалоба: ' + reasons[r.reason] + '. ' : ''}</textarea>
 <button class="btn warn block" type="submit">Скрыть и закрыть</button><button class="btn gray block" type="button" data-action="admin-close-modal-v158">Отмена</button></form>`
  });
  document.querySelector('[data-hide-close-v158]')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget,
      button = form.querySelector('[type=submit]'),
      reason = form.elements.reason.value.trim();
    if (reason.length < 8) return toast('Причина скрытия: 8–500 символов');
    button.disabled = true;
    try {
      const { error } = await db.rpc('gimmi_report_hide_close_v158', {
        p_report: form.dataset.hideCloseV158,
        p_reason: reason
      });
      if (error) throw error;
      closeModal();
      toast('Желание скрыто, жалоба закрыта');
      adminInboxV158 = null;
      await loadAdminPanel();
    } catch (e) {
      button.disabled = false;
      toast('Ошибка модерации: ' + (e.message || e));
    }
  });
});
gimmiCore.actions.on('admin-close-modal-v158', () => closeModal());
