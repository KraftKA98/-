// v25 account-scoped helpers. Private data stays on the server.
let workspaceViewer = null,
  workspaceHidden = new Set(),
  workspaceHiddenCards = new Map(), // 164.3.115: скрытые группы и встречи — номер → { kind: 'crowd' | 'meet', title }
  workspaceBlocks = new Set();
async function workspaceRpc(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_workspace_v25', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function workspaceError(error) {
  return ['PGRST202', '42883', '3F000'].includes(error?.code)
    ? 'Сайт сейчас обновляется. Попробуй через несколько минут.'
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
    gimmiCore.once.done(form); // новый аудит, п. 525: ответ «готово» получен — следующая отправка формы уже новая запись
  } catch (error) {
    if (user?.id === actor) {
      /* п. 525: форма отправляла номер (gimmiCore.once), а ответа не было — повтор безопасен, так и говорим */
      const host = form?.querySelector('[role=alert]'),
        text = (form?.sendKey && gimmiCore.once.lost(error)) || workspaceError(error);
      if (host && form.isConnected) host.textContent = text;
      else toast(text);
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
  workspaceHiddenCards = new Map();
  workspaceBlocks = new Set();
  for (const host of document.querySelectorAll('[data-workspace-private]'))
    host.innerHTML = '<p class="muted">Аккаунт изменился. Открой раздел заново.</p>';
  if (actor) loadWorkspaceIdentity(actor);
}
async function loadWorkspaceIdentity(actor) {
  try {
    const [hidden, blocked, cards] = await Promise.all([workspaceRpc('hidden_list'), workspaceRpc('block_list'), db.rpc('gimmi_hidden')]);
    if (user?.id !== actor) return;
    workspaceHidden = new Set((hidden || []).map(r => r.request_id));
    workspaceBlocks = new Set((blocked || []).map(r => r.user_id));
    workspaceHiddenCards = new Map((Array.isArray(cards.data) ? cards.data : []).map(c => [c.id, c]));
    document.dispatchEvent(new Event('gimmi:hidden')); // список встреч (meet-v101.js) перерисует себя сам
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
