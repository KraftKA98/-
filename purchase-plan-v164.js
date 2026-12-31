// П. 1000. Ленивый экран личного плана: данные не кэшируются ни в URL, ни в хранилище устройства.
(() => {
  'use strict';
  const core = gimmiCore, h = core.html, rub = core.rubWith({ digits: 2 });
  const rpc = (action, data = {}) => core.rpc('gimmi_purchase_plan', { p_action: action, p_data: data }, { module: 'purchase-plan-v164', retry: 0 });
  const states = { open: 'В работе', selected: 'Продавец выбран', completed: 'Завершено', hidden: 'Скрыто', expired: 'Истекло', closed: 'Закрыто' };
  const enabled = () => !!user && window.gimmiV156?.flags?.has('purchase_plan');
  let session = null;
  const isHere = s => session === s && accountCurrentV29(s.stamp) && s.el.isConnected && $('overlay').classList.contains('show');
  const err = (s, e) => { if (isHere(s)) { const el = s.el.querySelector('[data-plan-error]'); el.textContent = core.humanError(e); el.hidden = false; } };
  const footer = '<p class="notice" role="alert" data-plan-error hidden></p>';
  const shell = (key, title, back, body) => {
    if (!enabled()) { toast('Планы покупок пока отключены'); return null; }
    enterViewV50(key, back);
    modal({ title, body: '<section data-purchase-plan>' + body + footer + '</section>' });
    const el = $('modal').querySelector('[data-purchase-plan]');
    if (!el) return null;
    return session = { el, stamp: accountStampV29(), busy: false };
  };
  const btn = (label, action, attrs = '') => '<button type="button" class="btn ghost block" data-action="' + action + '" ' + attrs + '>' + label + '</button>';
  function show(s, html) {
    if (!isHere(s)) return;
    s.el.innerHTML = html + footer;
  }
  async function load(s, action, data, paint, retry) {
    if (!s || s.busy) return;
    s.busy = true;
    try {
      const result = await rpc(action, data);
      if (isHere(s)) paint(result);
    } catch (e) {
      if (isHere(s)) {
        show(s, btn('Повторить загрузку', retry));
        err(s, e);
      }
    } finally { s.busy = false; }
  }
  async function open() {
    const s = shell('purchase-plan', 'Планы покупок', open, '<div class="loader">Загружаем планы…</div>');
    await load(s, 'list', {}, result => show(s,
      '<p class="small muted">Планы видишь только ты. Желания остаются отдельными.</p>' +
      (result.plans.length ? result.plans.map(p => h`<div class="card"><strong>${p.title}</strong><p class="small muted">${rub(p.budget)} · ${core.plural(p.count, 'желание','желания','желаний')}</p><button class="btn ghost block" type="button" data-action="purchase-plan-detail" data-id="${p.id}">Открыть план</button></div>`).join('') :
        '<div class="empty">Собери желания в один план и следи за общим бюджетом.</div>') +
      btn('Создать план', 'purchase-plan-new')), 'purchase-plan-list');
  }
  async function detail(id) {
    const s = shell('purchase-plan:' + id, 'План покупок', () => detail(id), '<div class="loader">Загружаем план…</div>');
    if (!s) return;
    s.id = id;
    await load(s, 'get', { plan_id: id }, result => {
      s.city = result.items.find(i => i.city)?.city || profile?.city || '';
      s.title = result.title; s.budget = result.budget;
      show(s, h`<h3>${result.title}</h3>
        <p><strong>Выбрано на ${rub(result.selected)} из ${rub(result.budget)}</strong></p>
        ${result.unknown ? h`<p class="small muted">У некоторых выбранных сделок нет сохранённой цены (${result.unknown}). Они не вошли в сумму.</p>` : ''}
        <p class="small muted">Сумма по выбранным и завершённым сделкам, без отменённых. Доставка и дополнительные услуги не входят.</p>
        ${core.html.raw(result.items.map(i => h`<div class="card"><button type="button" class="mini-link" data-action="purchase-plan-wish" data-id="${i.id}">${i.title}</button><p class="small muted">${states[i.state] || 'Состояние уточняется'} · ${i.city}</p>
          <p>Бюджет: ${rub(i.budget)}<br>Лучшая сопоставимая цена: ${i.best == null ? '—' : rub(i.best)}${i.selected > 0 ? h`<br>Выбрано на: ${rub(i.selected)}` : ''}</p>
          <button type="button" class="mini-link" data-action="purchase-plan-remove" data-id="${i.id}">Убрать из плана</button></div>`).join('') || '<div class="empty">В плане пока нет желаний.</div>')}
        <p class="small muted">Лучшая цена — только действующие предложения с определённой суммой без доставки и доп. услуг.</p>
        <button type="button" class="btn block" data-action="purchase-plan-add-new">Добавить желание</button>
        <button type="button" class="btn ghost block" data-action="purchase-plan-add-existing">Добавить из моих желаний</button>
        <button type="button" class="btn ghost block" data-action="purchase-plan-edit">Изменить название и бюджет</button>
        <button type="button" class="mini-link" data-action="purchase-plan-delete">Удалить план</button>
        <button type="button" class="btn ghost block" data-action="purchase-plan-list">Все планы</button>`.toString());
    }, 'purchase-plan-retry');
  }
  async function nextChoices(s) {
    if (!s || !isHere(s) || s.busy || !s.more) return;
    s.busy = true;
    const more = s.el.querySelector('[data-action="purchase-plan-more"]');
    more.disabled = true;
    try {
      const data = await rpc('choices', { cursor: s.cursor, ...(s.id ? { plan_id: s.id } : {}) });
      if (data.more && (!data.next_cursor?.id || !data.next_cursor?.created_at)) throw new Error('Обнови страницу и попробуй снова');
      if (!isHere(s)) return;
      const list = s.el.querySelector('[data-plan-choices]');
      // При загрузке новых страниц ранее отмеченные поля остаются в DOM.
      for (const i of data.items) {
        if (s.seen.has(i.id)) continue;
        s.seen.add(i.id);
        list.insertAdjacentHTML('beforeend', h`<label class="fieldset is-block"><input type="checkbox" name="wish" value="${i.id}"> ${i.title} · ${rub(i.budget)}</label>`.toString());
      }
      s.cursor = data.next_cursor; s.more = data.more;
      s.el.querySelector('[data-plan-error]').hidden = true;
      if (!s.seen.size) list.textContent = 'Нет свободных желаний. Можно добавить новое позже.';
      more.hidden = !s.more;
    } catch (e) { err(s, e); }
    finally { s.busy = false; more.disabled = false; }
  }
  function choose(id = null) {
    const create = !id, s = shell(create ? 'purchase-plan:new' : 'purchase-plan:add:' + id, create ? 'Создать план' : 'Добавить желания', () => choose(id),
      '<form data-action-submit="purchase-plan-save">' +
      (create ? '<label class="fieldset is-block"><span class="fieldlabel">Название плана</span><input class="field" name="title" maxlength="100" required></label><label class="fieldset is-block"><span class="fieldlabel">Общий бюджет, ₽</span><input class="field" name="budget" type="number" min="0.01" max="1000000000" step="0.01" required></label>' : '') +
      '<p class="small muted">Выбери свои желания. Уже входящие в другой план не учитываются повторно.</p><div data-plan-choices></div>' +
      btn('Загрузить ещё желания', 'purchase-plan-more') + '<button class="btn block" type="submit">Сохранить</button></form>');
    if (!s) return;
    Object.assign(s, { id, createId: crypto.randomUUID(), more: true, cursor: null, seen: new Set() });
    void nextChoices(s);
  }
  async function save(form, event) {
    event.preventDefault();
    const s = session;
    if (!s || !isHere(s) || s.busy) return;
    const items = new FormData(form).getAll('wish');
    if (items.length > 60) return toast('В плане не больше 60 желаний');
    if (!s.id && !form.reportValidity()) return;
    s.busy = true;
    const button = form.querySelector('button[type=submit]'); button.disabled = true;
    try {
      if (s.id) {
        await rpc('add', { plan_id: s.id, items });
      } else {
        await rpc('create', { plan_id: s.createId, title: form.elements.title.value.trim(), budget: form.elements.budget.value, items });
      }
      if (isHere(s)) await detail(s.id || s.createId);
    } catch (e) { err(s, e); }
    finally { s.busy = false; button.disabled = false; }
  }
  function edit() {
    const current = session;
    if (!current?.id || !isHere(current) || current.busy) return;
    const { id, title, budget } = current;
    const s = shell('purchase-plan:edit:' + id, 'Изменить план', () => detail(id), h`<form data-action-submit="purchase-plan-update">
      <label class="fieldset is-block"><span class="fieldlabel">Название плана</span><input class="field" name="title" maxlength="100" required value="${title}"></label>
      <label class="fieldset is-block"><span class="fieldlabel">Общий бюджет, ₽</span><input class="field" name="budget" type="number" min="0.01" max="1000000000" step="0.01" required value="${budget}"></label>
      <p class="small muted">Желания, предложения и сделки останутся без изменений.</p>
      <button class="btn block" type="submit">Сохранить</button>
      <button class="btn ghost block" type="button" data-action="purchase-plan-cancel-edit">Отмена</button>
      </form>`.toString());
    if (s) s.id = id;
  }
  async function update(form, event) {
    event.preventDefault();
    const s = session;
    if (!s?.id || !isHere(s) || s.busy || !form.reportValidity()) return;
    s.busy = true;
    const button = form.querySelector('button[type=submit]'); button.disabled = true;
    try {
      await rpc('update', { plan_id: s.id, title: form.elements.title.value.trim(), budget: form.elements.budget.value });
      if (isHere(s)) await detail(s.id);
    } catch (e) { err(s, e); }
    finally { s.busy = false; button.disabled = false; }
  }
  async function mutate(action, requestId) {
    const s = session;
    if (!s?.id || !isHere(s) || s.busy) return;
    if (action === 'delete' && !(await core.ask({ title: 'Удалить план?', text: 'Все желания, предложения и сделки останутся на месте.', input: false, danger: true, ok: 'Удалить план' }))) return;
    if (!isHere(s) || s.busy) return;
    s.busy = true;
    try {
      await rpc(action, { plan_id: s.id, ...(requestId ? { request_id: requestId } : {}) });
      if (isHere(s)) await (action === 'delete' ? open() : detail(s.id));
    } catch (e) { err(s, e); } finally { s.busy = false; }
  }
  core.actions.on('purchase-plan-list', open);
  core.actions.on('purchase-plan-detail', el => detail(el.dataset.id));
  core.actions.on('purchase-plan-retry', () => { if (session?.id) void detail(session.id); });
  core.actions.on('purchase-plan-new', () => choose());
  core.actions.on('purchase-plan-more', () => void nextChoices(session));
  core.actions.on('purchase-plan-add-existing', () => { if (session?.id) choose(session.id); });
  core.actions.on('purchase-plan-save', save);
  core.actions.on('purchase-plan-edit', edit);
  core.actions.on('purchase-plan-update', update);
  core.actions.on('purchase-plan-cancel-edit', () => { if (session?.id && !session.busy) void detail(session.id); });
  core.actions.on('purchase-plan-remove', el => void mutate('remove', el.dataset.id));
  core.actions.on('purchase-plan-delete', () => void mutate('delete'));
  core.actions.on('purchase-plan-wish', el => showRequest(el.dataset.id));
  core.actions.on('purchase-plan-add-new', () => {
    const s = session;
    if (s?.id && isHere(s) && enabled()) openRequestEditor(null, { city: s.city, purchasePlan: s.id });
  });
  core.hooks.on('request:published', async ({ request, id, purchasePlan }) => {
    if (!purchasePlan || !user || request?.buyer_id !== user.id) return;
    const stamp = accountStampV29();
    try {
      await rpc('add', { plan_id: purchasePlan, request_id: id });
      if (accountCurrentV29(stamp)) toast('Желание добавлено в план');
    } catch (e) {
      core.report('purchase-plan-add', 'purchase-plan-v164', e);
      if (accountCurrentV29(stamp)) toast('Желание опубликовано, но не добавилось в план. Добавь его из своих желаний.');
    }
  });
  for (const event of ['modal:closed','auth:leave','account:forget-private-views'])
    core.hooks.on(event, () => { session?.el.replaceChildren(); session = null; });
  window.gimmiPurchasePlan = { open };
})();
