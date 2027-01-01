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
  // Новый аудит, п. 418: раздел CONTROL — свой экран, жалоб он не ждёт.
  if (adminSection === 'control156') renderAdminPanel();
  try {
    // После решения список перечитывается на столько же строк, сколько уже показано: место в списке не теряется.
    const [rows, b] = await Promise.all([
      adminModV158.fetch(0, Math.min(1000, Math.max(adminModV158.PAGE, adminReports.length))),
      db.rpc('gimmi_suspensions'),
      adminModV158.load()
    ]);
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    if (b.error) throw b.error;
    adminSuspensions = b.data || [];
    adminReportRequestStates = new Map();
    await adminModV158.describe(rows);
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    adminReports = rows;
    if (adminSection !== 'control156' || !$('adminControlV156')) renderAdminPanel();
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
  // ГИММИ 164.3.88 (аудит, пп. 170 и 179): все меры — в одном окне с пунктом правил (moderation-v164.js).
  const measure = (label, cls, extra = {}) =>
    gimmiCore.html`<button type="button" class="btn ${cls}" data-action="moderate" data-kind="${extra.kind || r.target_type}" data-id="${extra.id || r.target_id}" data-step="${extra.step || ''}" data-report="${r.status === 'new' ? r.id : ''}" data-why="${r.reason}">${label}</button>`;
  // Новый аудит, п. 419: название вместо одного кода; открытую жалобу разбирают в окне «по одной».
  const title = adminModV158.titles.get(r.target_id);
  // Аудит 118, п. 844: жалобу на себя и свою решает другой — вместо кнопок решения причина словами (её даёт сервер).
  const own = adminModV158.own[r.id];
  const review = r.status === 'new' ? gimmiCore.html`<button type="button" class="btn" data-action="report-review" data-id="${r.id}">Разобрать</button>` : '';
  const requestActions = isRequest
    ? gimmiCore.html`<button class="btn ghost" data-on-click="adminViewRequest('${r.target_id}')">Открыть желание</button>
      ${known && !own ? (hidden ? '' : hideAndClose ? measure('Скрыть и закрыть жалобу', 'warn', { step: 'request' }) : measure('Скрыть желание', 'warn', { step: 'request' })) : ''}
      ${own ? '' : measure('Материал и меры', 'ghost')}<button class="btn ghost" data-on-click="adminRequestHistory('${r.target_id}')">🕓 История желания</button>`
    : r.target_type === 'seller'
      ? gimmiCore.html`<button class="btn ghost" data-on-click="showSeller('${r.target_id}')">Профиль</button>${own ? '' : [measure('Материал и меры', 'ghost'), measure('Ограничить', 'warn', { step: 'user' })]}`
      : r.reported_user_id
        ? gimmiCore.html`<button class="btn ghost" data-action="admin-person-v158" data-user="${r.reported_user_id}">Профиль автора</button>${!own && ['offer', 'message', 'review'].includes(r.target_type) ? measure('Материал и меры', 'ghost') : ''}${own ? '' : measure('Ограничить автора', 'warn', { kind: 'seller', id: r.reported_user_id, step: 'user' })}`
        : '';
  return `<div class="card"><div class="row between" style="flex-wrap:wrap"><b>${esc(reasons[r.reason] || r.reason)}</b><span class="chip">Жалоба: ${complaintStatus}</span></div>${own ? gimmiCore.html`<p class="notice small" data-report-own>${own}</p>` : ''}
 ${isRequest ? `<p><span class="chip ${known && !hidden ? 'green' : ''}">Заявка: ${requestStatus}</span></p>` : ''}
 <p class="muted small">${esc(kindLabel)}${title ? ' · «' + esc(title) + '»' : ''}<br>Номер: ${esc(r.target_id)}<br>${new Date(r.created_at).toLocaleString('ru-RU')}${r.status === 'new' ? ' · ждёт ' + esc(adminModV158.wait(r.created_at)) : r.reviewed_at ? '<br>Решение: ' + new Date(r.reviewed_at).toLocaleString('ru-RU') : ''}</p>
 <p>${esc(r.details || 'Без комментария')}</p>${r.evidence ? gimmiCore.html`<blockquote class="admin-evidence-v158"><span class="small muted">Текст из переписки (снят при жалобе)</span><br>${r.evidence}</blockquote>` : ''}
 <div class="row" style="flex-wrap:wrap">${own ? '' : review}${requestActions}${own ? '' : r.status === 'new' ? `<button class="btn gray" data-on-click="adminAction('resolve_report','${r.id}')">Закрыть: меры приняты</button><button class="btn gray" data-on-click="adminAction('dismiss_report','${r.id}')">Нарушения нет</button>` : `<button type="button" class="btn gray" data-action="report-reopen" data-id="${r.id}">Пересмотреть</button>`}</div></div>`;
}
function renderAdminPanel() {
  const el = $('adminContent'),
    control = adminSection === 'control156';
  /* Новый аудит, п. 418: раздел CONTROL — свой экран: название раздела в заголовке, срок и сразу цифры. Входящие и вкладки
     модерации остаются на экране «Модерация»; сюда они не выводятся, обратно ведёт ссылка «Модерация» в заголовке раздела. */
  gimmiCore.style('adminControlV164', `@media (min-width:900px){.page-back-row-v50:has(button:not([hidden]))~#main>#admin.page.active>.row>h2{padding-left:64px}}
.admin-control-v164>.row,.admin-control-v164>p{display:none}
.admin-inbox-v158>summary{margin:0;display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:28px;cursor:pointer;list-style:none}
.admin-inbox-v158>summary::-webkit-details-marker{display:none}.admin-inbox-v158>summary>span{color:var(--g-warn-ink);font-size:14px;text-align:right}
.admin-inbox-v158>summary::after{content:"›";color:var(--g-muted-2)}.admin-inbox-v158[open]>summary::after{rotate:90deg}
.admin-pick-v165{display:none;max-width:100%;min-width:0;min-height:44px;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:22px;cursor:pointer}
.admin-pick-v165 option{color:var(--g-text);background:var(--g-paper);font-size:16px;font-weight:400}
.admin-log-v165 summary{display:inline-flex;align-items:center;min-height:44px;color:var(--g-muted);font-size:14px;cursor:pointer}
@media(max-width:1279px){#admin>.row{flex-wrap:nowrap}#admin>.row h2{min-width:0;margin:0}#admin>.row h2>span,#admin>p,#adminContent>.admin-tabs-v164{display:none}.admin-pick-v165{display:block}
.admin-inbox-v158{margin:8px 0 14px;padding:12px 14px}#adminContent>div>h2:first-child,.ops151-head>h2{display:none}}`, 'screens');
  $('admin')?.classList.toggle('admin-control-v164', control);
  if (control) {
    el.innerHTML = '<div id="adminControlV156"></div>';
    return openControlV156($('adminControlV156'));
  }
  el.innerHTML = `<details id="adminInboxV158" class="card admin-inbox-v158"${adminModV158.unfold() ? ' open' : ''} aria-label="Входящие модерации">${adminModV158.inbox(adminInboxV158)}</details>${adminSectionTabs()}<div id="adminReportsSection" style="display:${adminSection === 'reports' ? 'block' : 'none'}"><div class="card" id="adminReportsTopV164">${adminModV158.top()}</div>${adminModV158.find()}<h2>Жалобы</h2>${adminModV158.filter()}<div id="adminReportsListV164">${adminModV158.list()}</div><h2 id="adminLimitsV164">Ограниченные аккаунты</h2>${adminModV158.limits()}</div><div id="adminRequestsSection" style="display:${adminSection === 'requests' ? 'block' : 'none'}">${adminRequestsMarkup()}</div><div id="adminAuditSection" style="display:${adminSection === 'audit' ? 'block' : 'none'}">${adminAuditMarkup()}</div><div id="adminVerificationSection" style="display:${adminSection === 'verification' ? 'block' : 'none'}"></div>`;
  if (adminSection === 'verification') adminModV158.verify();
  if (!adminInboxV158) adminModV158.load();
  adminModV158.head();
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
          '<div class="empty">Раздел не загрузился. <button type="button" class="btn ghost" data-on-click="openControlV156(this.parentElement.parentElement)">Повторить</button></div>';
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
    else {
      adminModV158.toControl = true;
      navigate('admin');
    }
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
// Рассмотреть или отклонить жалобу; меры к самому материалу — окно «Материал и меры».
// Новый аудит, п. 486: решение по жалобе одно; второй модератор видит, что вопрос закрыт, и список обновляется.
async function adminAction(action, id) {
  if (!isAdmin || !user) return toast('Недостаточно прав');
  // Новый аудит, п. 419: подтверждение называет действие и говорит, что будет с публикацией.
  const say = {
    resolve_report: ['Закрыть жалобу: меры приняты?', 'Жалоба будет отмечена как верная. Сама публикация не изменится — скрыть её можно кнопкой «Скрыть».', 'Закрыть жалобу', 'Жалоба закрыта: меры приняты'],
    dismiss_report: ['Закрыть жалобу: нарушения нет?', 'Публикация останется на сайте, автор ничего не узнает.', 'Нарушения нет', 'Жалоба закрыта: нарушения нет']
  }[action] || ['Подтвердить действие модерации?', '', 'Да', 'Действие выполнено'];
  if (!(await gimmiCore.ask({ title: say[0], text: say[1], input: false, ok: say[2] }))) return;
  const key = 'admin:' + action + ':' + id;
  if (!startAction(key)) return;
  try {
    const { error } = await db.rpc('hochu_admin_action_v10', { p_action: action, p_target: id, p_reason: '' });
    if (error) throw error;
    toast(say[3]);
    adminInboxV158 = null;
    await loadAdminPanel();
  } catch (err) {
    toast((err.hint === 'report_decided' ? '' : 'Ошибка модерации: ') + (err.message || err));
    if (err.hint === 'report_decided') await adminModV158.reload();
  } finally {
    endAction(key);
  }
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
  return `<div class="row admin-tabs-v164">${tabs.map(([id, label]) => `<button class="btn ${adminSection === id ? '' : 'ghost'}" data-on-click="adminSwitchSection('${id}')">${label}</button>`).join('')}</div>`;
}
function adminSwitchSection(section) {
  if (!isAdmin || !['reports', 'requests', 'audit', 'verification', 'control156'].includes(section)) return;
  adminSection = section;
  renderAdminPanel();
  if (section === 'requests') loadAdminRequests();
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
 <button type="button" class="btn ghost" data-action="moderate" data-kind="request" data-id="${esc(r.id)}">Материал и меры</button></div></div>`;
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
/* п. 672: действия — словами; служебное имя и номера — под «Подробнее». Нового действия нет в списке — «Другое действие». */
const ADMIN_DID_V165 = {
  hide_request: 'Скрыто желание', show_request: 'Желание возвращено', hide_offer: 'Скрыто предложение', show_offer: 'Предложение возвращено',
  hide_review: 'Скрыт отзыв', show_review: 'Отзыв возвращён', hide_photo: 'Скрыто фото', show_photo: 'Фото возвращено',
  suspend_user: 'Аккаунт ограничен', unsuspend_user: 'Ограничение снято', add_admin: 'Назначен модератор', remove_admin: 'Снят модератор',
  resolve_report: 'Жалоба закрыта: меры приняты', dismiss_report: 'Жалоба закрыта: нарушения нет', reopen_report: 'Жалоба открыта снова',
  remind_deal: 'Напоминание сторонам сделки', flag_on: 'Включена функция', flag_off: 'Выключена функция', retention_on: 'Включён срок хранения', retention_off: 'Выключен срок хранения',
  photo_copy_review_v156: 'Проверено совпадение фото', name_allow: 'Имя разрешено', name_reset: 'Имя сброшено'
};
function adminAuditMarkup() {
  return `<h2>История модерации</h2><p class="muted small">Последние 100 действий.</p>
 <select class="field" id="adminAuditKind" aria-label="Какие действия показать" data-action-change="audit-kind"><option value="">Все действия модераторов</option><option value="settings">Права и настройки</option></select>
 <button class="btn ghost" style="margin-top:8px" data-on-click="loadAdminAudit()">↻ Обновить историю</button><div id="adminAuditResults" style="margin-top:12px"><div class="empty">Загрузка…</div></div>`;
}
gimmiCore.actions.on('audit-kind', () => loadAdminAudit());
// ADM-005: «Права и настройки» — назначения, переключатели, сроки хранения. Прежний сервер отбора не знает — отбираем назначения сами.
const auditRows = async kind => {
  if (!kind) return db.rpc('hochu_admin_audit_list_v161');
  const own = await db.rpc('hochu_admin_audit_list_v161', { p_kind: kind });
  if (!['PGRST202', '42883'].includes(own.error?.code)) return own; // второй код — от самой базы
  const all = await db.rpc('hochu_admin_audit_list_v161');
  return { ...all, data: (all.data || []).filter(x => /_admin$/.test(x.action)) };
};
async function loadAdminAudit() {
  const stamp = accountStampV29();
  if (!user || !isAdmin || adminSection !== 'audit') return;
  const el = $('adminAuditResults');
  if (!el) return;
  el.innerHTML = '<div class="empty">Загрузка истории…</div>';
  try {
    const kind = $('adminAuditKind')?.value || '';
    const [{ data, error }] = await Promise.all([auditRows(kind), kind && lazyScriptV138('control-v156.js')]);
    if (!accountCurrentV29(stamp) || !el.isConnected || kind !== ($('adminAuditKind')?.value || '')) return;
    if (error) throw error;
    adminAuditEvents = data || [];
    el.innerHTML = adminAuditEvents.length
      ? adminAuditEvents
          .map(
            item => {
              const { rule, reason, note, _who: who, _whom: whom, ...rest } = item.details || {};
              const what = whom || rest.label || (rest.key && window.gimmiControlV156?.flagName({ key: rest.key }));
              return gimmiCore.html`<div class="card admin-log-v165"><b>${ADMIN_DID_V165[item.action] || 'Другое действие'}${what ? ': ' + what : ''}</b><p class="muted small">${new Date(item.created_at).toLocaleString('ru-RU')}${item.admin_id === user.id ? ' · ты' : who ? ' · ' + who : ''}</p>${reason || note ? gimmiCore.html`<p class="small">${reason || note}</p>` : ''}
  <details><summary>Подробнее</summary><p class="muted small admin-meta">Действие: ${item.action}<br>Кто: ${item.admin_id}<br>Объект: ${item.target_id || '—'}${rule ? gimmiCore.html`<br>Пункт правил: ${rule}` : ''}${Object.keys(rest).length ? gimmiCore.html`<br>${JSON.stringify(rest)}` : ''}</p></details></div>`;
            }
          )
          .join('')
      : '<div class="empty">История пока пуста</div>';
  } catch (err) {
    if (!accountCurrentV29(stamp) || !el.isConnected) return;
    el.innerHTML = `<div class="notice">Не удалось прочитать журнал: ${esc(err.message)}. Обнови страницу.</div>`;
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
      '<section class="today-v157" id="todayV157" aria-label="Сегодня"><div class="loader">Считаем…</div></section><p class="small muted" id="todaySite"></p><details class="owner-more-v157 owner-details-v157"><summary>Подробная аналитика</summary><p class="row"><button type="button" class="btn ghost" data-action="today-go" data-go="classic">Прежнее окно статистики</button></p><div class="owner-grid">' +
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
  waiting: () => showControlV156('concierge:day'),
  deals: () => showControlV156('market'),
  health: () => showControlV156('health'),
  classic: () => healthV149(),
  admin: () => navigate('admin'),
  support: () => openSupportV30(true),
  social: () => openSocialModeration(),
  ads: () => openCampaignReview(),
  cases: () => openCaseQueue(),
  questions: () => openQuestionReports(),
  verification: () => {
    adminSection = 'verification';
    navigate('admin');
  }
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
      'gimmi_control',
      { p_action: 'today', p_data: {} },
      { module: 'admin-tools-v138' }
    );
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const H = gimmiCore.html,
      n = x => Number(x || 0).toLocaleString('ru-RU'),
      q = d.queues || {},
      old = d.queues_oldest || {};
    // Новый аудит, п. 405: сумма и состав — те же, что во «Входящих модерации» (одна функция базы gimmi_moderation.queues).
    const mod = Object.values(q).reduce((a, x) => a + Number(x || 0), 0);
    // ADM-001, ADM-002, BIZ-001: сделки без движения, копии, задачи и связь с авторами. Прежний сервер этих полей не даёт — плиток нет.
    const hours = v => (v ? (Date.now() - Date.parse(v)) / 36e5 : Infinity);
    const span = h => (h === Infinity ? 'нет' : h < 48 ? Math.floor(h) + ' ч' : Math.floor(h / 24) + ' дн');
    const b = d.backup, w = d.delivery, r = d.reach;
    const more = [
      ...(d.stalled ? [[n(d.stalled.n), 'сделок без движения дольше 3 дней' + (d.stalled.n ? ', самая старая — ' + span(hours(d.stalled.oldest)) : ''), 'deals', d.stalled.n > 0]] : []),
      ...(b ? [[span(Math.max(hours(b.db), hours(b.files))), `копии базы и файлов; восстановление проверено: ${span(hours(b.check))}${b.check && !b.check_ok ? ', не прошло' : ''}`, 'health', Math.max(hours(b.db), hours(b.files), hours(b.check)) > 36 || !b.check_ok]] : []),
      ...(w ? [[n(Number(w.task_errors) + Number(w.push_lost)), `сбоев: фоновые задачи ${n(w.task_errors)}, уведомления ${n(w.push_lost)}${hours(w.tick_at) > 1 ? '; задачи стоят больше часа' : ''}`, 'health', w.task_errors > 0 || w.push_lost > 0 || hours(w.tick_at) > 1]] : [])
    ];
    const notes = [
      r && `Авторы открытых желаний, которым придёт уведомление вне сайта: ${n(r.reached)} из ${n(r.authors)}${r.authors ? ' (' + Math.round((r.reached * 100) / r.authors) + '%)' : ''}. Писем в очереди: ${n(d.mail_queue)}.`,
      d.counted && 'Не считаются желания команды, скрытые и ограниченных аккаунтов.'
    ].filter(Boolean);
    const tiles = [
      [`${n(d.users_today)} / ${n(d.users_7d)}`, 'новых людей: сегодня / 7 дней', 'funnel'],
      [`${n(d.wishes_today)} / ${n(d.wishes_7d)}`, 'новых желаний: сегодня / 7 дней', 'funnel'],
      [n(d.no_offer_24h), 'желаний без предложений дольше суток', d.counted ? 'waiting' : 'concierge', d.no_offer_24h > 0],
      ...more.slice(0, 1),
      [n(mod), 'дел модерации', 'admin', mod > 0],
      [n(d.errors_24h), 'ошибок за сутки', 'health', d.errors_24h > 0],
      [`${n(d.db_percent)}%`, 'база от лимита 500 МБ', 'health', d.db_percent >= 70],
      ...more.slice(1)
    ];
    const queues = [
      ['reports', 'Жалобы', 'admin'],
      ['verification', 'Проверка продавцов', 'verification'],
      ['safety', 'Проверка публикаций', 'admin'],
      ['chat_safety', 'Сигналы из переписки', 'admin'],
      ['support', 'Поддержка', 'support'],
      ['social', 'Соцраздел', 'social'],
      ['ads', 'Реклама', 'ads'],
      ['cases', 'Претензии', 'cases'],
      ['questions', 'Вопросы', 'questions'],
      ['suspensions', 'Ограничения старше 90 дней', 'admin']
    ];
    host.innerHTML = H`<h2>Сегодня</h2><div class="today-grid-v157">${tiles.map(([v, t, go, hot]) => H`<button type="button" class="today-tile-v157${hot ? ' is-hot' : ''}" data-action="today-go" data-go="${go}"><b>${v}</b><span>${t}</span></button>`)}</div>
   <div class="today-queues-v157" aria-label="Входящие модерации"><span>Входящие модерации:</span>${queues.map(([k, t, go]) => H`<button type="button" class="today-q-v157${Number(q[k]) ? ' is-hot' : ''}" data-action="today-go" data-go="${go}">${t} ${n(q[k])}${Number(q[k]) && old[k] ? ' · ждёт ' + adminModV158.wait(old[k]) : ''}</button>`)}</div>
    ${notes.length ? H`<p class="small muted">${notes.join(' ')}</p>` : ''}`;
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
      '<h2>📈 Последние 14 дней</h2><div class="card"><p class="small muted">Тёмно-зелёный — заявки, светло-зелёный — регистрации. Шкала общая.' + (d.tz ? ' Сутки — по Екатеринбургу.' : '') + '</p><div style="display:flex;gap:5px;align-items:end;height:150px;overflow-x:auto">' +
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
      '<p class="notice">Оборот, ₽, рассчитан по ' +
       (d.counted ? 'ценам, записанным в завершённых сделках' : 'ценам выбранных предложений в завершённых сделках') + '. Платежи не проверяются.' + (d.counted ? ' Заявки команды, скрытые и ограниченных аккаунтов не считаются.' : '') + ' Конверсия = завершённые сделки / все созданные заявки; это не конверсия уникальных покупателей.</p>';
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
async function ownerToggleSuspension(id, suspended, done = loadOwnerPanel) {
  if (!isOwner || id === user?.id) return;
  await adminModV158.measure({ kind: 'seller', id, step: 'user', hide: !suspended, done });
}
async function ownerToggleModerator(id, isModerator, { name = '', done = loadOwnerPanel } = {}) {
  if (!isOwner || id === user?.id) return;
  // ADM-005: причина обязательна и остаётся в «Истории».
  const reason = await gimmiCore.ask({
    title: (isModerator ? 'Снять права модератора' : 'Назначить модератором') + (name ? ': ' + name : '') + '?',
    text: 'Напиши коротко, почему: причина останется в «Истории».',
    min: 5,
    ok: isModerator ? 'Снять' : 'Назначить'
  });
  if (!reason) return;
  try {
    const { error } = await db.rpc('hochu_owner_user_action_v12', {
      p_action: isModerator ? 'remove_admin' : 'add_admin',
      p_user_id: id,
      p_reason: reason.slice(0, 200)
    });
    if (error) throw error;
    toast('Права обновлены');
    await refreshAll();
    await done();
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
  // ADM-001: сводка дня — первая, перечень разделов — под ней.
  $('todaySite').after(hub);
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
        if (name === 'version' && $('todaySite')) $('todaySite').textContent = `Сайт отвечает · версия ${d.version} от ${d.published}`;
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
  ['verification', 'Проверка продавцов', 'admin-section-v158', 'verification'],
  ['support', 'Очередь поддержки', 'admin-queue-v158', 'support'],
  ['cases', 'Претензии по сделкам', 'admin-queue-v158', 'cases'],
  ['social', 'Жалобы социального раздела', 'admin-queue-v158', 'social'],
  ['questions', 'Жалобы на вопросы', 'admin-queue-v158', 'questions'],
  ['ads', 'Проверка рекламы', 'admin-queue-v158', 'ads'],
  ['suspensions', 'Ограничения старше 90 дней', 'admin-section-v158', 'limits']
];
let adminInboxV158 = null,
  adminReportKindV158 = 'open';
const adminModV158 = {
  /* Аудит 116, п. 672: на телефоне и планшете раздел выбирают в заголовке, как в CONTROL; очереди — одной строкой, которая
     раскрывается. Целиком список очередей раскрыт только при первом входе в панель, на компьютере — всегда.
     Разделы берём из вкладок: часть из них добавляют другие модули (фото, магазины, безопасность, фоновые задачи). */
  first: true,
  unfold() {
    if (adminSection !== 'reports') adminModV158.first = false;
    return adminModV158.first || innerWidth >= 1280;
  },
  head() {
    const h = document.querySelector('#admin>.row h2');
    if (!h) return;
    if (!h.firstElementChild) h.innerHTML = '<span>Панель модерации</span><select class="admin-pick-v165" data-action-change="admin-pick" aria-label="Раздел модерации"></select>';
    const pick = h.lastElementChild,
      list = [...document.querySelectorAll('#adminContent>.admin-tabs-v164>button')].map(b => [b.dataset.onClick.match(/'(\w+)'/)?.[1], b.textContent.replace(/^[^\p{L}]+/u, '').trim()]);
    const key = JSON.stringify(list);
    if (pick.dataset.key !== key) {
      pick.dataset.key = key;
      pick.replaceChildren(...list.map(([id, name]) => new Option(name, id)));
    }
    pick.value = adminSection;
  },
  /* Новый аудит, п. 419: названия желаний для списка жалоб и окно «по одной» (report-review-v164.js) — файл по требованию. */
  titles: new Map(),
  review(report) {
    return gimmiCore
      .lazy('report-review-v164.js', () => window.gimmiReportReview)
      .then(() => window.gimmiReportReview.open({ report, done: adminModV158.reload }))
      .catch(e => {
        gimmiCore.report('review-open', 'admin-tools-v138', e);
        toast('Разбор жалоб не загрузился. Повтори');
      });
  },
  wait(at) {
    const h = Math.max(0, (Date.now() - new Date(at).getTime()) / 3600000);
    return h < 1 ? 'меньше часа' : h < 48 ? Math.floor(h) + ' ч' : Math.floor(h / 24) + ' дн';
  },
  inbox(rows) {
    const byQueue = new Map((rows || []).map(x => [x.queue, x]));
    const total = (rows || []).reduce((sum, x) => sum + Number(x.open || 0), 0);
    const oldest = (rows || []).filter(x => Number(x.open) && x.oldest).map(x => x.oldest).sort((a, b) => new Date(a) - new Date(b))[0];
    return gimmiCore.html`<summary><b>${rows ? (total ? 'Ждут решения · ' + total : 'Всё разобрано') : 'Входящие модерации'}</b><span>${rows ? (oldest ? 'старшее — ' + adminModV158.wait(oldest) : '') : 'Загрузка…'}</span></summary>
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
      const box = $('adminInboxV158'),
        top = $('adminReportsTopV164');
      if (box) box.innerHTML = String(adminModV158.inbox(adminInboxV158));
      if (top) top.innerHTML = String(adminModV158.top());
      adminModV158.head();
    } catch (e) {
      gimmiCore.report('admin-inbox', 'admin-tools-v138', e);
    }
  },
  /* Аудит 118, п. 847: список жалоб сервер отдаёт порциями и сразу по выбранному отбору. «Открытые» — от самой старой;
     отбор по виду — сначала открытые этого вида, тоже от самой старой, за ними рассмотренные, свежие первыми. */
  PAGE: 100,
  total: 0,
  opened: 0, // сколько в этом отборе открытых
  async fetch(from, size) {
    const kind = adminReportKindV158,
      fields = 'id,reporter_id,target_type,target_id,reason,details,status,created_at,reviewed_at,reported_user_id,evidence';
    const part = async (fresh, at, n) => {
      let q = db.from('hochu_reports').select(fields, { count: 'exact', head: !n });
      if (fresh !== null) q = fresh ? q.eq('status', 'new') : q.neq('status', 'new');
      if (kind === 'chat') q = q.not('target_type', 'in', '(request,seller)');
      else if (kind !== 'all' && kind !== 'open') q = q.eq('target_type', kind);
      if (n) q = q.order('created_at', { ascending: !!fresh }).order('id').range(at, at + n - 1);
      const { data, error, count } = await q;
      if (error) throw error;
      return [data || [], count || 0];
    };
    if (kind === 'all' || kind === 'open') {
      const [rows, total] = await part(kind === 'open' || null, from, size);
      adminModV158.total = total;
      return rows;
    }
    let rows = [];
    if (!from || from < adminModV158.opened) [rows, adminModV158.opened] = await part(true, from, size);
    const [more, rest] = await part(false, Math.max(0, from - adminModV158.opened), size - rows.length);
    adminModV158.total = adminModV158.opened + rest;
    return [...rows, ...more];
  },
  own: {},
  /* Названия желаний, видно ли желание сейчас, и какие жалобы решит другой (п. 844). */
  async describe(rows) {
    const ids = [...new Set(rows.filter(r => r.target_type === 'request').map(r => r.target_id))],
      own = rows.length ? db.rpc('gimmi_report_own', { p_ids: rows.map(r => r.id) }) : { data: {} };
    // Состояние самой заявки отдельно от статуса жалобы. Читаем актуальные данные из Supabase.
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await db.from('requests').select('id,is_hidden,title').in('id', ids.slice(i, i + 100));
      if (error) throw error;
      for (const row of data || []) {
        adminReportRequestStates.set(row.id, !!row.is_hidden);
        adminModV158.titles.set(row.id, row.title);
      }
    }
    // База без этой функции (сайт вышел раньше): пометок нет, решение всё равно проверяет сервер.
    Object.assign(adminModV158.own, Object.fromEntries(rows.map(r => [r.id, ''])), (await own).data || {});
  },
  /* Число открытых — из той же сводки, что и «Ждут решения» вверху. */
  top() {
    // Сводка не ответила — берём число из самого списка открытых.
    const n = adminInboxV158 ? Number(adminInboxV158.find(x => x.queue === 'reports')?.open || 0) : adminReportKindV158 === 'open' ? adminModV158.total : null;
    const head = n === null ? 'число открытых не загрузилось' : gimmiCore.plural(n, 'открытая', 'открытые', 'открытых');
    return gimmiCore.html`<b>Жалобы: ${head}</b><p class="muted small">По одной — сам материал, автор и два решения. Список ниже — для поиска и пересмотра.</p>
      <button type="button" class="btn block" data-action="report-review" ${n === 0 ? gimmiCore.html.raw('disabled') : ''}>Разобрать по одной${n ? ' · ' + n : ''}</button>`;
  },
  list() {
    const n = adminReports.length,
      all = Math.max(n, adminModV158.total);
    if (!n) return '<div class="empty">Жалоб нет</div>';
    return adminReports.map(adminReportCard).join('') + gimmiCore.html`<p class="muted small" data-reports-shown>Показано ${n} из ${all}</p>${n < all ? gimmiCore.html`<button type="button" class="btn gray block" data-action="admin-reports-more">Показать ещё</button>` : ''}`;
  },
  /* Следующая порция; again — отбор сменили, список сначала. */
  async more(again) {
    const kind = adminReportKindV158,
      stamp = accountStampV29(),
      box = $('adminReportsListV164');
    if (again) {
      adminReports = [];
      if (box) box.innerHTML = '<div class="loader">Загружаем жалобы…</div>';
    }
    try {
      const rows = await adminModV158.fetch(adminReports.length, adminModV158.PAGE);
      await adminModV158.describe(rows);
      if (!accountCurrentV29(stamp) || kind !== adminReportKindV158) return;
      const have = new Set(adminReports.map(r => r.id));
      adminReports = [...adminReports, ...rows.filter(r => !have.has(r.id))];
    } catch (e) {
      if (!accountCurrentV29(stamp) || kind !== adminReportKindV158) return;
      gimmiCore.report('admin-reports', 'admin-tools-v138', e);
      toast('Жалобы не загрузились. Проверь связь и повтори');
      if (again) adminModV158.total = 0;
    }
    const now = $('adminReportsListV164');
    if (now) now.innerHTML = String(adminModV158.list());
  },
  /* ГИММИ 164.3.88: окно мер (moderation-v164.js) — файл по требованию. */
  measure(o) {
    return gimmiCore
      .lazy('moderation-v164.js')
      .then(() => gimmiModeration.open({ done: adminModV158.reload, ...o }))
      .catch(e => {
        gimmiCore.report('moderate-open', 'admin-tools-v138', e);
        toast('Окно мер не загрузилось. Повтори');
      });
  },
  /* Новый аудит, пп. 405, 569: заявки продавцов — отдельный файл по требованию. */
  verify() {
    const host = $('adminVerificationSection');
    host.innerHTML = '<div class="loader">Загружаем заявки…</div>';
    return gimmiCore
      .lazy('verify-admin-v164.js', () => window.gimmiVerifyAdmin)
      .then(() => host.isConnected && window.gimmiVerifyAdmin.open(host))
      .catch(e => {
        gimmiCore.report('verify-open', 'admin-tools-v138', e);
        host.innerHTML = '<div class="notice">Раздел не загрузился. Проверь связь и открой его снова.</div>';
      });
  },
  async reload() {
    adminInboxV158 = null;
    if (adminSection === 'requests') return loadAdminRequests();
    await loadAdminPanel();
  },
  find() {
    return gimmiCore.html`<details class="card"><summary>Найти материал по ссылке или номеру</summary><p class="muted small">Например, по заявлению правообладателя. Подойдёт ссылка на желание или номер (UUID) из карточки.</p>
 <form data-action-submit="moderate-find"><label class="fieldlabel" for="modFindKind">Что это</label><select id="modFindKind" class="field" name="kind"><option value="request">Желание</option><option value="offer">Предложение</option><option value="review">Отзыв</option><option value="seller">Профиль</option>
 <option value="meet">Встреча</option><option value="crowd">Совместная покупка</option></select>
 <label class="fieldlabel" for="modFindId">Ссылка или номер</label><input id="modFindId" class="field" name="id" maxlength="300" required><button class="btn block" type="submit">Открыть</button></form></details>`;
  },
  limits() {
    if (!adminSuspensions.length) return '<div class="empty">Нет ограниченных аккаунтов</div>';
    const day = at => new Date(at).toLocaleDateString('ru-RU');
    return adminSuspensions
      .map(
        s => gimmiCore.html`<div class="card"><div class="row between" style="flex-wrap:wrap"><b>${s.name}</b>${s.due ? gimmiCore.html`<span class="chip">Пора пересмотреть</span>` : ''}</div>
 <p class="small">${s.rule_title ? s.rule_title + '. ' : ''}${s.reason}</p><p class="muted small">Ограничен с ${day(s.created_at)}${s.reviewed_at ? ', пересмотрен ' + day(s.reviewed_at) : ''}</p>
 <div class="row" style="flex-wrap:wrap"><button type="button" class="btn ghost" data-action="moderate" data-kind="seller" data-id="${s.user_id}" data-step="user" data-hide="0">Снять ограничение</button>
    ${s.due ? gimmiCore.html`<button type="button" class="btn gray" data-action="moderate" data-kind="seller" data-id="${s.user_id}" data-step="user">Оставить в силе</button>` : ''}</div></div>`
      )
      .join('');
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
/* Вкладки «Безопасность», «Магазины», «Проверка фото», «Фоновые задачи» дописывают их модули, когда загрузятся, — список на телефоне
   дополняется следом: вкладок там не видно, без этого раздел был бы недоступен. */
gimmiCore.dom.on(() => { if (document.querySelector('#admin .admin-pick-v165')) adminModV158.head(); }, { match: '.admin-pick-v165,.admin-tabs-v164,.admin-tabs-v164>button' });
gimmiCore.actions.on('admin-pick', el => {
  adminModV158.first = false;
  adminSwitchSection(el.value);
  scrollTo({ top: 0 });
});
gimmiCore.actions.on('admin-report-kind-v158', el => {
  adminReportKindV158 = el.dataset.kind;
  for (const b of el.parentElement.children) {
    b.classList.toggle('ghost', b !== el);
    b.setAttribute('aria-pressed', String(b === el));
  }
  return adminModV158.more(true);
});
gimmiCore.actions.on('admin-reports-more', async el => {
  el.disabled = true;
  await adminModV158.more();
});
gimmiCore.actions.on('admin-section-v158', el => {
  const limits = el.dataset.target === 'limits';
  adminModV158.first = false;
  adminSwitchSection(limits ? 'reports' : el.dataset.target);
  if (!limits && innerWidth < 1280) return scrollTo({ top: 0 }); // раздел начинается сразу под заголовком
  document
    .getElementById(limits ? 'adminLimitsV164' : { safety: 'adminSafetyV151', verification: 'adminVerificationSection' }[el.dataset.target] || 'adminReportsSection')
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
gimmiCore.actions.on('report-reopen', async el => {
  /* новый аудит, п. 719: окно ждёт ответа, причина при сбое не теряется */
  let stale = false;
  const send = async reason => {
    const { error } = await db.rpc('hochu_admin_action_v10', { p_action: 'reopen_report', p_target: el.dataset.id, p_reason: reason });
    stale = error?.hint === 'report_decided';
    if (error) throw error;
  };
  const done = await gimmiCore.ask({
    title: 'Пересмотреть решение по жалобе',
    text: 'Жалоба снова станет открытой. Напиши почему (8–500 символов) — причина останется в журнале.',
    multiline: true,
    ok: 'Открыть снова',
    min: 8,
    short: 'Напиши причину: 8–500 символов',
    send
  });
  if (!done) return stale && adminModV158.reload();
  toast('Жалоба снова открыта');
  adminInboxV158 = null;
  await loadAdminPanel();
});
gimmiCore.actions.on('report-review', el => adminModV158.review(el.dataset.id || ''));
/* Новый аудит, п. 418: CONTROL открывают showControlV156 и вкладка «Метрики и система». Кнопки «Модерация» в профиле и в
   кабинете ведут к жалобам, а не к разделу цифр, который смотрели в прошлый раз. */
gimmiCore.hooks.on(
  'navigate:before',
  ctx => {
    if (ctx.page === 'admin' && ctx.from !== 'admin' && adminSection === 'control156' && !adminModV158.toControl) adminSection = 'reports';
    adminModV158.toControl = false;
    if (ctx.page === 'admin' && ctx.from !== 'admin') adminModV158.first = true;
  },
  { module: 'admin-tools-v138' }
);
gimmiCore.actions.on('moderate', el => {
  const { kind, id, step, report, why, hide } = el.dataset;
  return adminModV158.measure({ kind, id, step, report, why, hide: hide !== '0' });
});
gimmiCore.actions.on('moderate-find', (form, event) => {
  event.preventDefault();
  const id = form.elements.id.value.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
  if (!id) return toast('В ссылке нет номера материала');
  return adminModV158.measure({ kind: form.elements.kind.value, id: id.toLowerCase() });
});
