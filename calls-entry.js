/* ГИММИ 164.3.74 (аудит, п. 089): звонки через сайт — вход в раздел. Разговор, панель и журнал — calls-v164.js, загружаются
   по первому звонку. Постоянного опроса нет: вызов приходит уведомлением «Входящий звонок» (Realtime или снимок аккаунта).
   Пока Realtime не подключён, видимая вкладка раз в 15 секунд спрашивает о вызовах сама. */
(() => {
  'use strict';
  const RING = 'Входящий звонок',
    MISSED = 'Пропущенный звонок';
  const token = crypto.randomUUID(); // эта вкладка: разговор ведёт только она
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const load = () => gimmiCore.lazy('calls-v164.js', () => window.gimmiCalls);
  async function rpc(action, data = {}) {
    const { data: result, error } = await db.rpc('hochu_calls_v38', { p_action: action, p_data: { ...data, token } });
    if (error) throw error;
    return result;
  }
  /* Раздел по действию человека: не загрузился — говорим об этом. */
  async function open(method, ...args) {
    if (!requireAuth()) return;
    const stamp = accountStampV29();
    try {
      const calls = await load();
      if (accountCurrentV29(stamp)) return await calls[method](...args);
    } catch (error) {
      gimmiCore.report('calls_' + method, 'calls-entry', error);
      if (accountCurrentV29(stamp)) toast(workspaceError(error));
    }
  }

  /* ---------- Входящий вызов ---------- */
  const asked = new Set(); // уведомления, по которым уже спросили сервер
  let busy = false;
  async function check() {
    if (busy || !signedIn() || !db || window.gimmiCalls?.active) return;
    busy = true;
    const stamp = accountStampV29();
    try {
      const { call } = await rpc('inbox');
      if (call?.incoming && call.state === 'ringing' && accountCurrentV29(stamp)) (await load()).incoming(call);
    } catch (error) {
      gimmiCore.report('calls_inbox', 'calls-entry', error);
    } finally {
      busy = false;
    }
  }
  function notice(row) {
    if (row?.title !== RING || asked.has(row.id)) return;
    asked.add(row.id);
    void check();
  }
  gimmiCore.hooks.on('notices:loaded', () => notifications.slice(0, 5).forEach(notice), { module: 'calls-entry' });
  document.addEventListener('gimmi:live', event => {
    if (event.detail?.table === 'notifications') notice(event.detail.row);
  });

  let timer = 0;
  function guard() {
    if (!signedIn() || window.gimmiLiveV151?.state === 'live') {
      clearTimeout(timer);
      timer = 0;
      return;
    }
    // 164.3.80: уже заведённый таймер не сдвигаем — иначе при повторных попытках подключиться вопрос всё время откладывался.
    timer ||= setTimeout(async () => {
      timer = 0;
      if (document.visibilityState === 'visible' && window.gimmiLiveV151?.state !== 'live') await check();
      guard();
    }, 15000);
  }
  document.addEventListener('gimmi:account', guard);
  document.addEventListener('visibilitychange', () => {
    guard();
    if (document.visibilityState === 'visible' && window.gimmiLiveV151?.state !== 'live') void check();
  });
  document.addEventListener('gimmi:live-ready', () => window.gimmiLiveV151.on('state', guard)); // live-v151.js — в коде кабинета
  guard();

  /* Браузер разрешает звук только после действия человека: готовим его по первому касанию вошедшего. */
  function unlock() {
    if (!signedIn()) return;
    document.removeEventListener('pointerdown', unlock);
    const Sound = window.AudioContext || window.webkitAudioContext;
    if (!Sound) return;
    try {
      const sound = new Sound();
      window.gimmiCallSound = sound;
      sound.resume().catch(() => {}); // нет звука — остаётся окно вызова
    } catch (error) {
      gimmiCore.report('calls_sound', 'calls-entry', error);
    }
  }
  document.addEventListener('pointerdown', unlock);

  /* ---------- Кнопки ---------- */
  const thread = button => [button.dataset.kind, button.dataset.id];
  gimmiCore.actions.on('call-start', button => void open('start', ...thread(button)));
  gimmiCore.actions.on('call-history', button => void open('history', ...thread(button)));
  gimmiCore.actions.on('call-notice', button => void open('notice', button.dataset.id));

  window.gimmiCallsEntry = Object.freeze({
    rpc,
    token,
    start: (kind, id) => open('start', kind, id),
    isNotice: row => row?.title === RING || row?.title === MISSED
  });
})();
