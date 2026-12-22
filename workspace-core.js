// v25 account-scoped helpers. Private data stays on the server.
let workspaceViewer = null,
  workspaceHidden = new Set(),
  workspaceBlocks = new Set();
async function workspaceRpc(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_workspace_v25', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function workspaceError(error) {
  return ['PGRST202', '42883', '3F000'].includes(error?.code)
    ? 'Серверное обновление ещё не установлено. Обратись к владельцу сайта.'
    : error?.message || 'Не удалось выполнить действие';
}
async function workspaceAction(event, work) {
  event?.preventDefault();
  const form = event?.currentTarget;
  if (form?.dataset.busy) return;
  const actor = user?.id;
  if (!actor || !requireAuth()) return;
  const buttons = form ? [...form.querySelectorAll('button')] : [];
  if (form) form.dataset.busy = '1';
  buttons.forEach(b => (b.disabled = true));
  try {
    await work(actor, form);
  } catch (error) {
    if (user?.id === actor) {
      const host = form?.querySelector('[role=alert]');
      if (host && form.isConnected) host.textContent = workspaceError(error);
      else toast(workspaceError(error));
    }
  } finally {
    if (form) delete form.dataset.busy;
    buttons.forEach(b => {
      if (b.isConnected) b.disabled = false;
    });
  }
}
function syncWorkspaceIdentity() {
  const actor = user?.id || null;
  if (actor === workspaceViewer) return;
  workspaceViewer = actor;
  workspaceHidden = new Set();
  workspaceBlocks = new Set();
  for (const host of document.querySelectorAll('[data-workspace-private]'))
    host.innerHTML = '<p class="muted">Аккаунт изменился. Открой раздел заново.</p>';
  if (actor) loadWorkspaceIdentity(actor);
}
async function loadWorkspaceIdentity(actor) {
  try {
    const [hidden, blocked] = await Promise.all([workspaceRpc('hidden_list'), workspaceRpc('block_list')]);
    if (user?.id !== actor) return;
    workspaceHidden = new Set((hidden || []).map(r => r.request_id));
    workspaceBlocks = new Set((blocked || []).map(r => r.user_id));
    renderHomeFeed();
    renderCatalog();
    renderMatches();
  } catch (error) {
    /* Existing features remain available until v25 server installation. */
  }
}
function workspaceRequestVisible(r) {
  return !workspaceHidden.has(r.id) && !workspaceBlocks.has(r.buyer_id);
}
function workspaceBusy(button, work) {
  if (button.disabled) return;
  const actor = user?.id;
  button.disabled = true;
  return Promise.resolve()
    .then(() => work(actor))
    .catch(e => {
      if (user?.id === actor) toast(workspaceError(e));
    })
    .finally(() => {
      if (button.isConnected) button.disabled = false;
    });
}
