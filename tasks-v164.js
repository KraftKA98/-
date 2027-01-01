/* ГИММИ 164.3.83 (аудит, п. 073): «Мои дела» — единственный центр задач.
   Раньше задачи показывали три места с разными числами: блок «Нужно действие», окно «Мои действия» и вкладка «Нужен ответ»
   в уведомлениях. Теперь список собирается здесь один раз: действия по сделкам и непрочитанные личные чаты (сервер),
   события, которые ждут ответа, и пропущенные звонки. То же число — у «Моих дел» в меню и в окне уведомлений, где
   осталась одна лента событий. Действия выполняют прежние проверенные обработчики: сам модуль ничего не подтверждает. */
(() => {
  'use strict';
  const PAGE = 30, PAGES = 10;
  const st = { stamp: null, actions: null, calls: null, notices: true, more: false, ready: false, open: false, seq: 0, busy: null, chats: {} };
  /* Виды дел с сервера, которые знает сайт; подписи, фото и ответ в строке — в tasks-list-v164.js (новый аудит, п. 469). */
  const ASKS = { 'Срок сделки · предложена дата': 'date:', 'Продавец предложил изменить условия сделки': 'terms:' };
  const KINDS = ['chat', 'date', 'agree', 'handover', 'work_done', 'receive', 'complete', 'case', 'due', 'terms', 'staff', 'moved', 'seat', 'crowd', 'crowdopen'];
  let rows = [];
  const gone = new Set(); // дела, на которые только что ответили в строке: «вид:id»

  function forget() {
    Object.assign(st, { stamp: accountStampV29(), actions: null, calls: null, notices: true, more: false, ready: false, open: false, busy: null, chats: {} });
    st.seq++;
    rows = [];
    gone.clear();
  }
  const current = () => !!user && st.stamp === accountStampV29();

  /* 164.3.3 (п. 075): «Новое предложение» по желанию, где продавец уже выбран или желание закрыто, — не задача:
     в список не попадает и помечается прочитанным. */
  const offerNotice = n => !!n.request_id && /^(Новое предложение|Покупатель снова выбирает)/.test(n.title || '');
  const staleOffer = n => {
    if (!offerNotice(n)) return false;
    const r = requests.find(x => x.id === n.request_id);
    return !!gimmiCore.dealOf(n.request_id) || (!!r && r.status !== 'open');
  };


  /* Одно дело — одна строка: напоминание о сделке не повторяет её же действие, несколько предложений по одному желанию —
     один выбор, несколько сообщений одной переписки — один ответ. */
  function collect() {
    const list = [], seen = new Set(), dealt = new Set(), stale = [], told = new Set();
    const paused = ['revoking','revoked','resuming'].includes(window.gimmiConsentStateV157?.());
    for (const x of st.actions || []) {
      if (!x?.id || !KINDS.includes(x.kind) || seen.has(x.kind + ':' + x.id)) continue;
      seen.add(x.kind + ':' + x.id);
      if (x.offer_id) dealt.add((['date', 'terms'].includes(x.kind) ? x.kind + ':' : 'step:') + x.offer_id);
      if (gone.has(x.kind + ':' + x.id)) continue; // только что ответили в строке: уведомление о том же деле тоже не показываем
      list.push({ source: 'action', ...x });
    }
    for (const c of st.calls || [])
      if (c?.id && ['direct', 'offer'].includes(c.kind)) list.push({ source: 'call', call: c, title: c.peer_name || 'Пользователь' });
    for (const id of window.gimmiSafetyV151.fixes()) if (requests.some(r => r.id === id)) list.push({ source: 'fix', id, request_id: id }); // аудит 119, п. 815
    const offersOf = new Map();
    for (const n of notifications) {
      /* п. 473: приглашение в команду и запрос контактов ждут ответа прямо в уведомлении (notice-go-v164.js). */
      if (!noticeNeedsReplyV36(n) && (n.read_at || !['invite', 'contact'].includes(n.kind))) continue;
      if (n.offer_id && /^Новое сообщение/.test(n.title)) told.add(n.offer_id);
      if (st.crowd && n.kind === 'crowd') continue; // аудит 116, п. 671: это дело сервер отдаёт по состоянию покупки
      // Отзыв согласия временно закрывает желания. Это не выполненное дело, а пауза.
      if (paused && offerNotice(n)) continue;
      if (staleOffer(n)) { stale.push(n.id); continue; }
      if (['Сделка ждёт следующего шага', 'Получилось?'].includes(n.title) && dealt.has('step:' + n.offer_id)) continue;
      /* п. 476: одна строка. Аудит 116, п. 650: сервер такого дела больше не называет — ответили в самой сделке или она закрыта. */
      const ask = ASKS[n.title];
      if (ask && (dealt.has(ask + n.offer_id) || (st.actions && !st.more))) continue;
      const wish = /^Новое предложение/.test(n.title || '') && n.request_id;
      if (wish && offersOf.has(wish)) { offersOf.get(wish).count++; continue; }
      const key = 'notice:' + (n.qa_event || n.auction_event || n.request_event || n.title) + ':' + (n.offer_id || n.request_id || n.id);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = { source: 'notice', notice: n, title: n.body || n.title, label: n.title, count: 1 };
      if (wish) offersOf.set(wish, row);
      list.push(row);
    }
    for (const [wish, row] of offersOf) if (row.count > 1) {
      row.label = 'Новые предложения · ' + row.count;
      row.title = requests.find(r => r.id === wish)?.title || row.title;
      row.wish = wish;
    }
    /* Новый аудит, п. 454: непрочитанная переписка — дело, даже если уведомление о ней уже погашено. */
    for (const id in st.chats) if (!told.has(id)) list.push({ source: 'msg', id, label: 'Новое сообщение' });
    if (stale.length) window.gimmiNoticePast?.read(stale);
    return list;
  }

  const text = () => (rows.length > 99 ? '99+' : rows.length + (st.more ? '+' : ''));
  function recount() {
    if (st.stamp !== accountStampV29()) forget();
    rows = current() && st.ready ? collect() : [];
    const nav = $('tasksNavV164');
    if (nav) {
      nav.hidden = !rows.length;
      nav.textContent = rows.length ? text() : '';
      nav.setAttribute('aria-label', rows.length ? 'нужно сделать: ' + text() : '');
    }
    paint();
    paintBell();
    paintHome();
    updateDirectBadgeV238();
  }

  /* Сервер отвечает раз в 12 с (attentionReadV138); уведомления уже в памяти — их перечитываем только на самом экране. */
  function load(withNotices = false) {
    if (!user || !db) { recount(); return Promise.resolve(); }
    if (st.stamp !== accountStampV29()) forget();
    const seq = ++st.seq, stamp = st.stamp;
    st.busy = attentionReadV138(() => Promise.allSettled([
      outcomesRpcV33('actions', { offset: 0 }),
      withNotices ? loadNotifications() : Promise.resolve(),
      attentionCallsRpcV53('list', { offset: 0 })
    ])).then(([actions, notices, calls]) => {
      if (seq !== st.seq || !accountCurrentV29(stamp)) return;
      const ok = r => r.status === 'fulfilled' && Array.isArray(r.value?.rows);
      st.actions = ok(actions) ? actions.value.rows : null;
      st.more = ok(actions) && !!actions.value.more;
      if (ok(actions)) { st.chats = actions.value.chats || {}; st.crowd = actions.value.crowd; }
      st.calls = ok(calls) ? calls.value.rows : null;
      st.notices = notices.status === 'fulfilled';
      st.ready = true;
      recount();
    });
    return st.busy;
  }
  /* Развёрнутый список показывает всё: сервер отдаёт действия по 30. */
  async function loadRest() {
    const stamp = st.stamp;
    for (let page = 1; st.more && page < PAGES; page++) {
      const next = await outcomesRpcV33('actions', { offset: page * PAGE });
      if (!accountCurrentV29(stamp)) return;
      st.actions = [...(st.actions || []), ...(next.rows || [])];
      st.more = !!next.more;
    }
    recount();
  }

  /* Новый аудит, п. 469: сам список (фото, короткий вопрос, ответ в строке) рисует tasks-list-v164.js — он нужен только
     на экране «Мои дела», поэтому загружается при первом входе на него. */
  const view = { st, rows: () => rows, text, load, loadRest, current, recount, gone };
  function paint() {
    if ((mode !== 'activity' && !$('attentionV53')) || !$('activity')) return;
    gimmiCore.lazy('tasks-list-v164.js', () => window.gimmiTaskList).then(list => list.paint(view)).catch(e => gimmiCore.report('tasks-list', 'tasks-v164', e));
  }

  /* В окне уведомлений — одна лента; строка сверху ведёт к делам. */
  const bellLine = () => (!st.ready ? '' : rows.length
    ? `<button type="button" class="btn block" data-action="tasks-open" aria-label="Нужно сделать: ${text()}. Открыть «Мои дела»">Нужно сделать: ${text()} →</button>`
    : '<p class="small muted">Пока тихо. Напишем, когда придёт предложение или ответ.</p>');
  function paintBell() {
    const line = $('noticeTasksV164');
    if (line) line.innerHTML = bellLine();
  }

  /* UX-010: участники общей покупки отвечают к сроку — пока ответа нет, дело стоит строкой вверху главной. */
  function paintHome() {
    const x = rows.find(r => r.kind === 'crowd' && r.info?.campaign);
    let line = $('crowdTaskV164');
    if (!x) return void line?.remove();
    if (!line) {
      line = document.createElement('button');
      line.id = 'crowdTaskV164';
      line.type = 'button';
      line.className = 'btn ghost block';
      line.dataset.action = 'crowd-task';
      $('home').prepend(line);
    }
    line.dataset.id = x.info.campaign;
    const words = `Подтверди общую покупку «${x.title}» до ${new Date(x.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`;
    if (line.textContent !== words) line.textContent = words;
  }
  gimmiCore.actions.on('crowd-task', el => openCrowdV43(el.dataset.id));

  async function open() {
    if (!requireAuth()) return;
    closeModal();
    activityFocusV164 = false;
    navigate('activity');
    st.show = true; // список дел раскрыт сразу (tasks-list-v164.js)
    await load(true);
    if (mode !== 'activity') return;
    if (rows.length) $('attentionV53')?.scrollIntoView({ block: 'start' });
    else if (st.ready) toast('Сейчас ничего не ждёт твоего ответа');
  }

  gimmiCore.actions.on('tasks-open', () => void open());
  gimmiCore.hooks.on('refresh:done', () => { attentionCacheV138 = null; void load(); }, { order: 400, module: 'tasks-v164' });
  /* Новый аудит, п. 433: идёт сделка — капсула над меню (файл по требованию; дальше она сверяется сама). */
  gimmiCore.hooks.on('states:loaded', () => {
    if (window.gimmiCapsule || !deals.some(d => d.status === 'selected')) return;
    gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).then(() => gimmiCore.lazy('capsule-v164.js', () => window.gimmiCapsule))
      .then(c => c.sync(), e => gimmiCore.report('capsule', 'tasks-v164', e));
  }, { module: 'tasks-v164' });
  /* Новый аудит, п. 420: ограничен ли аккаунт. Спрашиваем один раз после входа и снова, когда пришло уведомление о решении
     модератора; полоса, окно с причиной и «Возразить» — в limited-v164.js (по требованию, только ограниченному). */
  let limitFor = '', limitNotice = '';
  const limitCheck = () => {
    const actor = user?.id, notice = notifications.find(n => /^(Аккаунт ограничен|Ограничение аккаунта)/.test(n.title || ''))?.id || '';
    if (!actor || (limitFor === actor && limitNotice === notice)) return;
    limitFor = actor; limitNotice = notice;
    db.rpc('gimmi_account_state').then(({ data, error }) => {
      if (error) throw error;
      if (user?.id !== actor || !(data?.restricted || window.gimmiLimited)) return;
      return gimmiCore.lazy('limited-v164.js', () => window.gimmiLimited).then(limited => { if (user?.id === actor) { limited.set(data, actor); paint(); } });
    }).catch(e => { limitFor = ''; gimmiCore.report('account-state', 'tasks-v164', e); });
  };
  gimmiCore.hooks.on('refresh:done', limitCheck, { order: 410, module: 'tasks-v164' });
  gimmiCore.hooks.on('notices:loaded', limitCheck, { module: 'tasks-v164' });
  /* п. 671: пришло уведомление о совместной покупке — её дела могли измениться. */
  let crowdLast;
  gimmiCore.hooks.on('notices:loaded', () => {
    const id = notifications.find(n => n.kind === 'crowd')?.id;
    if (crowdLast !== undefined && id !== crowdLast) { attentionCacheV138 = null; void load(); }
    crowdLast = id || '';
  }, { module: 'tasks-v164' });

  /* Новый аудит, п. 454: переписку по предложению открыли и дочитали — сервер ставит отметку и гасит уведомления
     «Новое сообщение» по ней; число у «Чатов», строка переписки и дело «ответить» гаснут сразу. */
  const reading = new Set();
  const seen = id => {
    const stamp = st.stamp, fresh = n => n.offer_id === id && !n.read_at && /^Новое сообщение/.test(n.title);
    if (reading.has(id) || !current() || (!st.chats[id] && !notifications.some(fresh))) return;
    reading.add(id);
    db.rpc('gimmi_chat_read', { p_offer: id }).then(({ data, error }) => {
      if (error) throw error;
      if (!accountCurrentV29(stamp)) return;
      const at = new Date().toISOString();
      for (const n of notifications) if (fresh(n)) n.read_at = at;
      st.chats = data?.chats || {};
      attentionCacheV138 = null;
      updateBadge(); // пересчитывает и дела, и число у «Чатов»
    }).catch(e => gimmiCore.report('chat-read', 'tasks-v164', e)).finally(() => reading.delete(id));
  };
  gimmiCore.hooks.on('chat:seen', ({ id }) => seen(id), { module: 'tasks-v164' });
  /* Уведомление о сообщении приходит позже самого сообщения: переписка открыта и дочитана — гасим и его. */
  gimmiCore.hooks.on('notices:loaded', () => {
    const key = String(viewCurrentV50?.key || ''), s = key.startsWith('offer-chat:') && getChatStateV37('offer', key.slice(11));
    if (s && s.followBottom && !s.gap && document.visibilityState === 'visible') seen(s.id);
  }, { module: 'tasks-v164' });

  /* direct — число непрочитанных личных сообщений: изменилось — список чатов на сервере другой. */
  let direct = null;
  window.gimmiTasks = Object.freeze({
    load, recount, open, bellLine,
    count: () => rows.length, rows: () => rows.slice(),
    /* непрочитанное в переписках по предложениям: всего или в одной */
    chats: id => (!current() ? 0 : id ? st.chats[id] || 0 : Object.values(st.chats).reduce((a, b) => a + b, 0)),
    direct(n) { if (direct !== null && direct !== n && current()) { attentionCacheV138 = null; void load(); } direct = n; }
  });
})();
