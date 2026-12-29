// v26 private feature views. Every async response is bound to its viewer and DOM host.
async function growthRpc(action, data = {}) {
  const actor = user?.id;
  const { data: result, error } = await db.rpc('hochu_growth_v26', { p_action: action, p_data: data });
  if (error?.hint === 'owner_deal_reason')
    return gimmiCore.lazy('archive-v164.js', () => window.gimmiArchive).then(m => m.ownerDealRead(action, data, actor));
  if (error) throw error;
  return result;
}
async function growthView(title, load, render) {
  if (!requireAuth()) return;
  const actor = user.id;
  if (!viewOpeningV50) enterViewV50('growth:' + title, () => growthView(title, load, render));
  modal({ title, body: '<section data-workspace-private id="growthPanel" class="loader">Загрузка…</section>' });
  const host = $('growthPanel');
  try {
    const data = await load();
    if (user?.id !== actor || !host.isConnected) return;
    host.className = 'growth-panel';
    host.innerHTML = render(data);
    return { actor, host, data };
  } catch (e) {
    if (user?.id === actor && host.isConnected) {
      host.className = '';
      host.innerHTML = `<p class="notice" role="alert">${esc(workspaceError(e))}</p>`;
    }
  }
}
function growthDo(button, action, data, after) {
  if (!requireAuth()) return;
  return workspaceBusy(button, async actor => {
    const result = await growthRpc(action, data);
    if (user?.id === actor && button.isConnected) await after?.(result);
  });
}
function growthSubmit(event, action, values, after) {
  return workspaceAction(event, async (actor, form) => {
    const result = await growthRpc(action, gimmiCore.once(form, values(new FormData(form)))); // п. 525: с номером отправки
    if (user?.id === actor && form.isConnected) await after?.(result);
  });
}
function growthField(label, name, type = 'text', attrs = '') {
  return `<label class="fieldset"><span class="fieldlabel">${esc(label)}</span>${type === 'textarea' ? `<textarea class="field" name="${name}" ${attrs}></textarea>` : `<input class="field" name="${name}" type="${type}" ${attrs}>`}</label>`;
}
function growthAlert() {
  return '<p class="qa-error" role="alert"></p>';
}
function growthPager(offset, total, fn) {
  return `<div class="row between growth-pager"><button class="btn ghost" ${offset === 0 ? 'disabled' : ''} data-on-click="${fn}(${Math.max(0, offset - 30)})">← Назад</button><span class="small">Всего: ${Number(total) || 0}</span><button class="btn ghost" ${offset + 30 >= total ? 'disabled' : ''} data-on-click="${fn}(${offset + 30})">Дальше →</button></div>`;
}
function growthExternal(url, label) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    return `<a class="btn ghost" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  } catch {
    return '';
  }
}
async function growthOpenRequest(id) {
  if (!requireAuth()) return;
  const actor = user.id;
  let r = requests.find(x => x.id === id);
  if (!r) {
    try {
      const { data, error } = await db
        .from('requests')
        .select(
          requestFieldsV138
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (user?.id !== actor) return;
      if (!data) throw Error('Желание недоступно');
      r = data;
      requests.push(r);
    } catch (e) {
      if (user?.id === actor) toast(workspaceError(e));
      return;
    }
  }
  showRequest(id);
}
