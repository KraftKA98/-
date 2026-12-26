/* Новый аудит, пп. 405, 563, 569, 573: «Верификация» в панели модерации — заявки продавцов на проверку статуса.
   Раньше жила в index.src.html, и её скачивали все. Файл по требованию: загружает admin-tools-v138.js (adminModV158.verify).
   Все права и правила — на сервере: hochu_verification_admin_list_v183, hochu_verification_review_v181, hochu_verification_history_v182, gimmi_names. */
(() => {
  'use strict';
  const { html } = gimmiCore, PAGE = 30;
  const STATUS = { pending: 'На проверке', verified: 'Проверена', rejected: 'Отклонена', revoked: 'Отозвана' };
  const KIND = { ip: 'ИП', self: 'Самозанятый — сверь статус по ИНН на сайте ФНС', company: 'Юридическое лицо' };
  const ACTION = {
    approve: 'Одобрено', reject: 'Отклонено', revoke: 'Проверка отозвана', auto_revoke_profile_type: 'Снято: продавец сменил тип профиля',
    name_changed: 'Имя изменено — на проверку', name_kept: 'Имя изменено, значок на месте', name_back: 'Вернулось сверенное имя'
  };
  const state = { status: 'all', q: '', offset: 0, rows: [], names: [] };
  let host = null;
  const time = at => new Date(at).toLocaleString('ru-RU'), day = at => new Date(at).toLocaleDateString('ru-RU');
  const button = (action, id, label, cls = 'ghost') => html`<button type="button" class="btn ${cls}" data-action="${action}" data-id="${id}">${label}</button>`;
  const person = (id, label) => html`<button type="button" class="mini-link" data-action="admin-person-v158" data-user="${id}">${label}</button>`;

  function frame() {
    const opts = [['all', 'Все статусы'], ...Object.entries(STATUS)];
    return html`<div class="notice">Одобряй только после независимой проверки реестра и полномочий заявителя. Реквизиты видны только модераторам. Не отправляй их в открытые чаты.</div>
<form class="card" data-action-submit="verify-search"><label class="fieldlabel" for="verificationAdminSearch">Название, ИНН, ОГРН или UID продавца</label>
<input class="field" id="verificationAdminSearch" name="q" maxlength="120" placeholder="Например, 7707083893" value="${state.q}">
<label class="fieldlabel" for="verificationAdminStatus">Статус проверки</label>
<select class="field" id="verificationAdminStatus" name="status">${opts.map(([v, t]) => html`<option value="${v}" ${v === state.status ? html.raw('selected') : ''}>${t}</option>`)}</select>
<button class="btn block" type="submit">Найти заявки</button></form>
<div data-verify-names></div>
<div data-verify-stats class="small muted">Считаем заявки…</div><div data-verify-list class="empty">Загружаем заявки…</div><div data-verify-pages></div>`;
  }
  const same = v => (v.same || []).map(d => html`<p class="notice small" data-verify-same>${d.inn ? 'Этот ИНН' : 'Этот ОГРН'} уже подтверждён у ${person(d.seller_id, '«' + d.name + '»')}${d.at ? ' — ' + day(d.at) : ''}. Проверь, не чужие ли это документы.</p>`);
  const name = v => v.name_changed_at
    ? html`<p class="notice small" data-verify-name>Имя изменено ${day(v.name_changed_at)}: было «${v.name_was}», стало «${v.display_name}». Пока ты не решишь, значок проверки скрыт.</p>`
    : v.name_unchecked ? html`<p class="notice small" data-verify-name>Имя «${v.display_name}» при проверке не сверялось: заявку одобрили до этого правила. Не похоже на название из документов — отзови проверку.</p>` : '';
  function card(v) {
    const id = v.seller_id, wait = v.status === 'pending' ? ' · ждёт ' + adminModV158.wait(v.updated_at) : '';
    const decide = v.own ? html`<p class="notice small" data-verify-own>Это твоя заявка — её проверяет другой человек. Модератор один — решает владелец.</p>`
      : v.status === 'pending' ? html`${button('verify-approve', id, 'Одобрить', '')}${button('verify-reject', id, 'Отклонить', 'warn')}`
        : v.status === 'verified' ? button('verify-revoke', id, 'Отозвать проверку', 'warn') : '';
    return html`<div class="card" data-verify-card="${id}"><div class="row between" style="flex-wrap:wrap"><b>${v.legal_name}</b><span class="chip ${v.status === 'verified' ? 'green' : ''}">${STATUS[v.status] || v.status}${wait}</span></div>
${v.display_name ? html`<p>Покупатели видят имя <b>«${v.display_name}»</b> · ${person(id, 'Открыть профиль')}</p>` : ''}${name(v)}${same(v)}
<p class="small muted">${KIND[v.kind] || v.kind}<br>ИНН: ${v.inn}${v.ogrn ? ' · ОГРН: ' + v.ogrn : ''}<br>UID: ${id}<br>Создана: ${time(v.created_at)}<br>Последняя подача или изменение: ${time(v.updated_at)}${v.reviewed_at ? html`<br>Решение: ${time(v.reviewed_at)}` : ''}</p>
${v.review_note ? html`<p class="small"><b>Причина решения:</b> ${v.review_note}</p>` : ''}<div class="row" style="flex-wrap:wrap">${decide}${button('verify-history', id, 'История решений')}</div></div>`;
  }
  async function load() {
    const list = host?.querySelector('[data-verify-list]'), pages = host?.querySelector('[data-verify-pages]'), stats = host?.querySelector('[data-verify-stats]');
    if (!list || !isAdmin || !user) return;
    const stamp = accountStampV29();
    try {
      const { data, error } = await db.rpc('hochu_verification_admin_list_v183', { p_status: state.status, p_search: state.q, p_limit: PAGE, p_offset: state.offset });
      if (error) throw error;
      if (!accountCurrentV29(stamp) || !list.isConnected) return; // ушли с экрана или вышли из аккаунта
      const rows = state.rows = data?.items || [], c = data?.stats || {}, n = x => Number(x) || 0, total = n(data?.total);
      stats.innerHTML = html`<div class="card"><b>Всего: ${n(c.all)}</b><p class="small muted">На проверке: ${n(c.pending)} · Проверены: ${n(c.verified)}<br>Отклонены: ${n(c.rejected)} · Отозваны: ${n(c.revoked)}</p><p class="muted small">Найдено по фильтру: ${total}</p></div>`;
      list.className = '';
      list.innerHTML = rows.length ? rows.map(card).join('') : '<div class="empty">Заявок по выбранному фильтру нет</div>';
      const off = x => x ? '' : html.raw('disabled');
      pages.innerHTML = html`<div class="row" style="flex-wrap:wrap;align-items:center;margin-top:12px"><button type="button" class="btn ghost" data-action="verify-page" data-step="-1" ${off(state.offset)}>← Назад</button><span class="small muted">${total ? state.offset + 1 : 0}–${Math.min(state.offset + rows.length, total)} из ${total}</span><button type="button" class="btn ghost" data-action="verify-page" data-step="1" ${off(data?.has_more)}>Вперёд →</button></div>`;
    } catch (e) {
      if (list.isConnected) list.innerHTML = html`<div class="notice">Заявки не загрузились: ${gimmiCore.humanError(e)}. Обнови страницу.</div>`;
    }
  }
  /* п. 563: имена, похожие на имя команды, — заданные до правила, и разрешение по обращению («ООО „Поддержка плюс“»). */
  async function names() {
    const box = host?.querySelector('[data-verify-names]');
    if (!box || !isAdmin || !user) return;
    try {
      const { data, error } = await db.rpc('gimmi_names', { p_action: 'list', p_data: {} });
      if (error) throw error;
      if (!box.isConnected) return;
      const rows = state.names = data || [];
      box.innerHTML = html`<details class="card" ${rows.length ? html.raw('open') : ''}><summary><b>Имена, похожие на имя команды: ${rows.length}</b></summary>
<p class="small muted">Название настоящей компании разреши, выдуманное замени на нейтральное. Человек получит уведомление.</p>
${rows.map(x => html`<div class="card" data-verify-name-row="${x.user_id}"><b>${x.name}</b><p class="small muted">На ГИММИ с ${day(x.created_at)} · ${person(x.user_id, 'Открыть профиль')}</p><div class="row" style="flex-wrap:wrap">${button('verify-name-keep', x.user_id, 'Разрешить')}${button('verify-name-reset', x.user_id, 'Заменить', 'warn')}</div></div>`)}
<form data-action-submit="verify-name-allow"><p><b>Разрешить имя по обращению</b></p>
<label class="fieldlabel" for="verifyNameUser">UID профиля</label><input class="field" id="verifyNameUser" name="user" maxlength="36" required>
<label class="fieldlabel" for="verifyNameText">Имя</label><input class="field" id="verifyNameText" name="name" maxlength="80" required>
<button class="btn block" type="submit">Разрешить имя</button></form></details>`;
    } catch (e) { if (box.isConnected) box.innerHTML = html`<div class="notice">Имена не загрузились: ${gimmiCore.humanError(e)}</div>`; }
  }
  async function decideName(action, id, name) {
    const note = await why(action === 'allow' ? 'Почему имя можно оставить' : 'Почему имя меняем', 'Например: название по реестру ФНС, номер обращения. Не менее 12 символов — пояснение останется в журнале.');
    if (note === null || !startAction('verify-name:' + id)) return;
    try {
      const { data, error } = await db.rpc('gimmi_names', { p_action: action, p_data: { user_id: id, name, note } });
      if (error) throw error;
      toast(action === 'allow' ? 'Имя разрешено' : 'Имя заменено: ' + data.name);
    } catch (e) { toast('Не получилось: ' + gimmiCore.humanError(e)); }
    finally { endAction('verify-name:' + id); }
    await names();
  }
  /* Решение: пояснение (12–500 символов), при повторе реквизитов — ещё и почему это не чужие документы, затем подтверждение. */
  async function why(title, text) {
    const note = await gimmiCore.ask({ title, text, multiline: true, ok: 'Дальше' });
    if (note === null) return null;
    const s = note.trim();
    if (s.length >= 12 && s.length <= 500) return s;
    toast('Нужно 12–500 символов');
    return null;
  }
  async function decide(id, decision) {
    const v = state.rows.find(x => x.seller_id === id), ok = decision === 'approve';
    if (!v || !user || !isAdmin) return;
    const note = await why(ok ? 'Подтвердить проверку' : 'Причина решения', ok ? 'Укажи источник, дату и результат сверки с реестром (не менее 12 символов). Сверь и имя, которое видят покупатели: «' + (v.display_name || v.legal_name) + '».' : 'Укажи причину решения (не менее 12 символов) — её увидит продавец.');
    if (note === null) return;
    let repeat = null;
    if (ok && v.same?.length) {
      repeat = await why('Реквизиты уже подтверждены у другого', 'Продавец с теми же данными: ' + v.same.map(d => '«' + d.name + '»').join(', ') + '. Напиши, почему это не чужие документы, — например, второй магазин той же компании. Пояснение останется в истории.');
      if (repeat === null) return;
    }
    if (!(await gimmiCore.ask({ title: ok ? 'Реквизиты, название и имя сверены с официальным реестром?' : 'Подтвердить действие?', input: false, ok: 'Да' }))) return;
    if (!startAction('verify:' + id)) return;
    try {
      const { error } = await db.rpc('hochu_verification_review_v181', { p_seller_id: id, p_decision: decision, p_note: note, ...(ok && v.display_name ? { p_name: v.display_name } : {}), ...(repeat ? { p_repeat: repeat } : {}) });
      if (error) throw error;
      toast('Решение сохранено');
    } catch (e) {
      toast('Не получилось: ' + gimmiCore.humanError(e));
    } finally { endAction('verify:' + id); }
    await load();
    void adminModV158.load();
  }
  async function history(id) {
    const same = gimmiCore.same('История решений'); /* новый аудит, п. 533 */
    try {
      const { data, error } = await db.rpc('hochu_verification_history_v182', { p_seller_id: id });
      if (!same()) return;
      if (error) throw error;
      const rows = data || [];
      modal({ title: 'История решений', body: rows.length ? rows.map(x => html`<div class="card"><b>${ACTION[x.action] || x.action}</b><p class="muted small">${time(x.created_at)}</p><p>${x.note}</p>${x.reviewer_id && x.reviewer_id !== id ? html`<p class="muted small">Решение: ${x.reviewer_id}</p>` : ''}</div>`).join('') : '<div class="empty">Решений пока нет</div>' });
    } catch (e) { same(1); toast('Не удалось загрузить историю: ' + gimmiCore.humanError(e)); }
  }
  gimmiCore.actions.on('verify-search', (form, event) => {
    event.preventDefault();
    Object.assign(state, { q: form.elements.q.value.trim(), status: form.elements.status.value, offset: 0 });
    return load();
  });
  gimmiCore.actions.on('verify-page', el => { state.offset = Math.max(0, state.offset + PAGE * Number(el.dataset.step)); return load(); });
  for (const decision of ['approve', 'reject', 'revoke']) gimmiCore.actions.on('verify-' + decision, el => decide(el.dataset.id, decision));
  gimmiCore.actions.on('verify-history', el => history(el.dataset.id));
  gimmiCore.actions.on('verify-name-allow', (form, event) => { event.preventDefault(); return decideName('allow', form.elements.user.value.trim(), form.elements.name.value.trim()); });
  gimmiCore.actions.on('verify-name-keep', el => decideName('allow', el.dataset.id, state.names.find(x => x.user_id === el.dataset.id)?.name));
  gimmiCore.actions.on('verify-name-reset', el => decideName('reset', el.dataset.id));
  window.gimmiVerifyAdmin = { open(box) { host = box; host.innerHTML = frame(); void names(); return load(); } };
})();
