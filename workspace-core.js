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
    : gimmiCore.humanError(error?.message || 'Не удалось выполнить действие');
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
/* Новый аудит, п. 714: «скрытое» и чёрный список читаются после входа и повторяются сами, пока не придут: вместе с обновлением
   данных и при возврате во вкладку. До ответа действует последняя известная копия с этого устройства (только номера, стирается при
   выходе). Ответ дополняем тем, что человек скрыл или вернул, пока он шёл, а не заменяем им всё. */
const workspaceLists = (() => {
  const KEY = 'gimmi_hidden_v164';
  let ready = true, busy = null;
  const missing = error => ['PGRST202', '42883', '3F000'].includes(error?.code); // раздела нет в базе — повторять незачем
  const read = actor => {
    try {
      const x = JSON.parse(localStorage.getItem(KEY));
      return x?.u === actor ? x : {};
    } catch {
      return {}; /* ignore: копии нет или хранилище недоступно */
    }
  };
  const keep = () => {
    try {
      if (user && user.id === workspaceViewer)
        localStorage.setItem(KEY, JSON.stringify({ u: user.id, h: [...workspaceHidden], b: [...workspaceBlocks], c: [...workspaceHiddenCards.values()].map(c => ({ id: c.id, kind: c.kind })) }));
    } catch {
      /* ignore: хранилище недоступно — работаем без копии */
    }
  };
  async function load() {
    if (busy) return;
    const run = (busy = {}); // у каждого входа свой проход: опоздавший ответ прежнего ничего не меняет
    let failed = false;
    const one = async (now, ask, parse, put) => {
      const before = new Map(now());
      try {
        const next = new Map((await ask()).map(parse)), live = new Map(now());
        if (busy !== run) return;
        for (const [id, v] of live) if (!before.has(id)) next.set(id, v);
        for (const id of before.keys()) if (!live.has(id)) next.delete(id);
        put(next);
      } catch (error) {
        if (missing(error)) return;
        failed = true;
        gimmiCore.report('hidden_load', 'workspace-core', error);
      }
    };
    const pairs = ids => () => [...ids()].map(id => [id, 1]);
    await Promise.all([
      one(pairs(() => workspaceHidden), async () => (await workspaceRpc('hidden_list')) || [], r => [r.request_id, 1], m => (workspaceHidden = new Set(m.keys()))),
      one(pairs(() => workspaceBlocks), async () => (await workspaceRpc('block_list')) || [], r => [r.user_id, 1], m => (workspaceBlocks = new Set(m.keys()))),
      one(() => workspaceHiddenCards, async () => {
        const { data, error } = await db.rpc('gimmi_hidden');
        if (error) throw error;
        return Array.isArray(data) ? data : [];
      }, c => [c.id, c], m => (workspaceHiddenCards = m))
    ]);
    if (busy !== run) return;
    busy = null;
    ready = !failed;
    keep();
    document.dispatchEvent(new Event('gimmi:hidden')); // список встреч (meet-v101.js) перерисует себя сам
    renderHomeFeed();
    renderCatalog();
    renderMatches();
  }
  const again = () => {
    if (!ready && user && !document.hidden) void load();
  };
  gimmiCore.hooks.on('refresh:done', again, { module: 'workspace-core' });
  document.addEventListener('visibilitychange', again);
  addEventListener('pagehide', keep);
  return {
    /* Сменился аккаунт: прежние списки убираем; вышел — стираем и копию. */
    start(actor, left) {
      const last = actor ? read(actor) : {};
      workspaceHidden = new Set(last.h);
      workspaceBlocks = new Set(last.b);
      workspaceHiddenCards = new Map((last.c || []).map(c => [c.id, c]));
      busy = null;
      ready = !actor;
      if (actor) void load();
      else if (left)
        try {
          if (JSON.parse(localStorage.getItem(KEY))?.u === left) localStorage.removeItem(KEY);
        } catch {
          /* ignore: хранилище недоступно — копии и не было */
        }
    }
  };
})();
function syncWorkspaceIdentity() {
  const actor = user?.id || null, left = workspaceViewer;
  if (actor === left) return;
  workspaceViewer = actor;
  for (const host of document.querySelectorAll('[data-workspace-private]'))
    host.innerHTML = '<p class="muted">Аккаунт изменился. Открой раздел заново.</p>';
  workspaceLists.start(actor, left);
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
