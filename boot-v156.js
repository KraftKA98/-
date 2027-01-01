/* ГИММИ 156 (AUD-013): один стартовый запрос данных главной.
   Запрос gimmi_home_bootstrap_v156 уходит из <head>, ещё до загрузки основного кода, и идёт параллельно отрисовке.
   Ответ заменяет шесть прежних отдельных вызовов (первая страница ленты, время сервера, счётчики доверия,
   «Вместе дешевле», корпоративные пометки, число откликов, роли вошедшего). Модули не меняются: их вызовы db.rpc
   с теми же аргументами получают готовый ответ (data-v151.js спрашивает claim()), а при любой ошибке или
   несовпадении аккаунта уходит прежний отдельный вызов.
   • Для гостя запрос идёт с публичным ключом; вошедший — со своим действующим токеном из хранилища supabase-js.
     Если токен истёк, запрос откладывается до проверки входа (later) и уходит обычным db.rpc.
   • Ответ хранится в sessionStorage 2 минуты вместе с id аккаунта; смена аккаунта и выход сбрасывают его целиком,
     любое изменяющее действие (data-v151.js) — сохранённую копию. Время сервера и роли из сохранённой копии не берутся.
   • Личные данные в адрес запроса не попадают (тело — пустой JSON). */
(function () {
  'use strict';
  const W = window, KEY = 'gimmi_boot_v156', TTL = 120000, CLAIM_MS = 20000;
  const cfg = W.HOCHU_CONFIG || {};
  const origin = W.gimmiBackendOrigin(cfg), ready = !!origin;
  let state = null;          // { uid, promise, data, fresh, at, used:Set }
  let attempted = new Set(); // аккаунты, для которых запрос уже был на этой странице

  function currentUid() { try { return (typeof user !== 'undefined' && user && user.id) || null; } catch { return null; } }
  /* Сессия supabase-js в localStorage: { uid } для гостя, { uid, token } для действующего входа, null — непонятно (ждём проверки). */
  function storedSession() {
    try {
      const raw = W.localStorage.getItem(W.gimmiBackendStorageKey(cfg));
      if (!raw) return { uid: null };
      const s = JSON.parse(raw), exp = Number(s && s.expires_at) * 1000;
      if (!s || !s.access_token || !s.user || !s.user.id) return null;
      return exp > Date.now() + 60000 ? { uid: s.user.id, token: s.access_token } : null;
    } catch { return { uid: null }; }
  }
  function save(uid, data) {
    try { const copy = { ...data }; delete copy.now; delete copy.roles; W.sessionStorage.setItem(KEY, JSON.stringify({ origin, uid, at: Date.now(), data: copy })); } catch { /* хранилище недоступно — ожидаемо */ }
  }
  function cached(uid) {
    try {
      const saved = JSON.parse(W.sessionStorage.getItem(KEY) || 'null');
      if (saved && saved.origin === origin && saved.uid === uid && Date.now() - saved.at < TTL && saved.data && saved.data.v === 156) return saved.data;
    } catch { /* нет сохранённой копии */ }
    return null;
  }
  function begin(uid, promise, fresh) {
    attempted.add(uid || 'guest');
    const run = { uid, data: null, fresh, at: 0, used: new Set(), promise: null };
    run.promise = promise.then(data => {
      if (!data || data.v !== 156) return null;
      run.data = data; run.at = Date.now();
      if (fresh) save(uid, data);
      return data;
    }, () => null);
    state = run;
    return run;
  }
  function viaFetch(session) {
    const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined;
    return fetch(origin + '/rest/v1/rpc/gimmi_home_bootstrap_v156', {
      method: 'POST', body: '{}', signal, credentials: 'omit',
      headers: { apikey: cfg.supabaseKey, Authorization: 'Bearer ' + (session.token || cfg.supabaseKey), 'Content-Type': 'application/json' }
    }).then(r => r.ok ? r.json() : null);
  }
  function start() {
    if (!ready || typeof fetch !== 'function') return;
    const session = storedSession();
    // 164.3.78 (п. 088): на устройстве есть вход — код кабинета скачивается сразу, вместе с остальными файлами.
    if (!session || session.uid) for (const file of ['windows-v164.js', 'account-v164.js']) W.gimmiCore.preload(file);
    if (!session || navigator.onLine === false) return; // офлайн помечает сохранённую ленту основной код, а не свежая ранняя отрисовка
    const saved = cached(session.uid);
    if (saved) { begin(session.uid, Promise.resolve(saved), false); return; }
    begin(session.uid, viaFetch(session), true);
  }
  /* Отложенный запрос через клиент supabase-js (вход уже проверен). */
  function later(uid) {
    if (state && state.uid === uid) return state;
    if (attempted.has(uid || 'guest') || typeof db === 'undefined' || !db) return null;
    const saved = cached(uid);
    if (saved) return begin(uid, Promise.resolve(saved), false);
    return begin(uid, Promise.resolve(db.rpc('gimmi_home_bootstrap_v156', {})).then(r => (r && !r.error ? r.data : null)), true);
  }
  /* Первая страница ленты — только для того же аккаунта и только до первого завершённого обновления (gimmi:refreshed):
     проход, прерванный определением входа, и следующий за ним получают одну и ту же страницу; кнопка «Обновить»
     после этого всегда читает ленту заново. */
  async function feed(uid) {
    const run = later(uid);
    if (!run || run.used.has('feed') || (run.at && Date.now() - run.at > CLAIM_MS)) return null;
    const data = await run.promise;
    if (!data || state !== run || currentUid() !== uid) return null;
    const part = data.feed;
    return part && Array.isArray(part.rows) && Number.isFinite(Number(part.total)) ? { rows: part.rows, total: Number(part.total) } : null;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pageReady = () => document.readyState !== 'loading' ? Promise.resolve() : new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  /* Ответ для вызова db.rpc(fn, args) из стартового запроса или null (тогда — обычный вызов). */
  function claim(fn, args) {
    const run = state;
    if (!run) return null;
    // Время сервера и общие счётчики не зависят от аккаунта; остальное выдаётся только тому, с чьим токеном шёл запрос.
    const common = fn === 'hochu_request_clock_v248' || fn === 'gimi_trust_stats_v142' || fn === 'gimmi_maintenance_status';
    if (!common && run.uid !== currentUid()) return null;
    if (run.at && Date.now() - run.at > CLAIM_MS) return null;
    args = args || {};
    let pick = null, once = fn;
    if (fn === 'gimmi_maintenance_status' && same(args, {})) pick = d => d.maintenance;
    else if (fn === 'gimi_trust_stats_v142' && same(args, {})) pick = d => d.trust;
    else if (fn === 'gimi_corp_list_v145' && same(args, { p_ids: null })) pick = d => d.corp;
    else if (fn === 'hochu_crowd_v43' && same(args, { p_action: 'feed', p_data: { offset: 0 } })) pick = d => d.crowd;
    else if (fn === 'hochu_request_clock_v248' && same(args, {}) && run.fresh) { once = null; pick = d => d.now ? new Date(Date.parse(d.now) + (Date.now() - run.at)).toISOString() : null; }
    else if (fn === 'hochu_is_admin' && same(args, {}) && run.fresh) pick = d => d.roles ? d.roles.admin === true : null;
    else if (fn === 'hochu_is_owner_v11' && same(args, {}) && run.fresh) pick = d => d.roles ? d.roles.owner === true : null;
    else if (fn === 'hochu_guidance_v32' && args.p_action === 'activity' && args.p_data && Array.isArray(args.p_data.ids) && Object.keys(args.p_data).length === 1) {
      const want = args.p_data.ids.map(String);
      once = null;                              // одна и та же страница ленты перерисовывается несколько раз
      pick = d => {
        const a = d.activity;
        if (!a || !Array.isArray(a.ids) || !Array.isArray(a.rows)) return null;
        const have = new Set(a.ids.map(String));
        if (!want.every(id => have.has(id))) return null;
        const set = new Set(want);
        return a.rows.filter(row => set.has(String(row && row.request_id)));
      };
    }
    if (!pick || (once && run.used.has(once))) return null;
    if (once) run.used.add(once);
    // Готовый ответ отдаём не раньше, чем выполнятся все скрипты страницы: обычный вызов тоже не успел бы раньше,
    // а модули, которые рисуют ответ, могут опираться на функции из скриптов ниже по странице.
    return Promise.all([run.promise, pageReady()]).then(([data]) => {
      if (!data || state !== run || (!common && run.uid !== currentUid())) return null;
      const value = pick(data);
      return value === null || value === undefined ? null : { data: value, error: null, count: null, status: 200, statusText: 'OK' };
    });
  }
  /* Смена аккаунта (next — id нового или null): чужие данные сбрасываются целиком. Первое определение аккаунта после
     загрузки (тот же вошедший, с чьим токеном ушёл запрос) их не сбрасывает. */
  function drop(next) {
    if (next !== undefined) unkeep(next);
    if (next !== undefined && state && state.uid === next) return;
    state = null;
    forget();
  }
  /* Изменяющее действие: сохранённая копия устарела. Ответы этой страницы живут не дольше CLAIM_MS и выдаются один раз. */
  function forget() { try { W.sessionStorage.removeItem(KEY); } catch { /* хранилище недоступно — ожидаемо */ } }
  /* AUD-015: последняя первая страница ленты на случай запуска без сети (до 7 дней, только для того же аккаунта).
     Это те же открытые желания, что видны в ленте; при смене аккаунта копия удаляется. */
  const OFFLINE = 'gimmi_feed_v156', OFFLINE_MS = 7 * 86400000;
  function keep(uid, rows, total) {
    try { if (Array.isArray(rows)) { if (rows.length) W.localStorage.setItem(OFFLINE, JSON.stringify({ origin, uid: uid || null, at: Date.now(), rows: rows.slice(0, 40), total: Number(total) || rows.length })); else W.localStorage.removeItem(OFFLINE); } } catch { /* нет места — без копии */ }
  }
  function offline(uid) {
    try {
      const saved = JSON.parse(W.localStorage.getItem(OFFLINE) || 'null');
      if (saved && saved.origin === origin && saved.uid === (uid || null) && Date.now() - saved.at < OFFLINE_MS && Array.isArray(saved.rows) && saved.rows.length) return { rows: saved.rows, total: Number(saved.total) || saved.rows.length, at: saved.at };
    } catch { /* нет копии */ }
    return null;
  }
  function unkeep(uid) { try { const saved = JSON.parse(W.localStorage.getItem(OFFLINE) || 'null'); if (saved && (saved.origin !== origin || saved.uid !== (uid || null))) W.localStorage.removeItem(OFFLINE); } catch { /* нет копии */ } }
  /* ГИММИ 157.5 (CL2-PERF-01): peek() — ответ стартового запроса для ранней отрисовки ленты, ничего не расходует. */
  const peek = () => state ? { uid: state.uid, promise: state.promise } : null;
  /* 164.3.111: «Повторить» при зависшей загрузке — ленту читаем новым запросом, а не ждём стартовый. */
  const skip = () => { if (state) state.used.add('feed'); };
  W.homeBootV156 = { feed, skip, claim, drop, forget, later, keep, offline, peek, stats: () => ({ uid: state ? state.uid : undefined, fresh: !!(state && state.fresh), ready: !!(state && state.data), used: state ? [...state.used] : [] }) };
  document.addEventListener('gimmi:refreshed', () => { if (state) state.used.add('feed'); });
  start();
})();
