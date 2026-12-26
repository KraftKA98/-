/* ГИММИ 164.3.83 (аудит, п. 073): «Мои дела» — единственный центр задач.
   Раньше задачи показывали три места с разными числами: блок «Нужно действие», окно «Мои действия» и вкладка «Нужен ответ»
   в уведомлениях. Теперь список собирается здесь один раз: действия по сделкам и непрочитанные личные чаты (сервер),
   события, которые ждут ответа, и пропущенные звонки. То же число — у «Моих дел» в меню и в окне уведомлений, где
   осталась одна лента событий. Действия выполняют прежние проверенные обработчики: сам модуль ничего не подтверждает. */
(() => {
  'use strict';
  const SHOWN = 5, PAGE = 30, PAGES = 10;
  const st = { stamp: null, actions: null, calls: null, notices: true, more: false, ready: false, open: false, seq: 0, busy: null };
  const LABELS = {
    chat: '💬 Прочитать сообщение и ответить',
    date: '📅 Ответить на предложение даты',
    agree: '🤝 Подтвердить условия',
    handover: '📦 Указать передачу товара или начало работы',
    work_done: '🛠 Указать выполнение работы',
    receive: '✅ Проверить получение товара или результат работы',
    complete: '🏁 Завершить сделку',
    case: 'Идёт спор: ответить или закрыть',
    due: '⏰ Проверить сделку: согласованный срок наступил'
  };
  let rows = [];

  function forget() {
    Object.assign(st, { stamp: accountStampV29(), actions: null, calls: null, notices: true, more: false, ready: false, open: false, busy: null });
    st.seq++;
    rows = [];
  }
  const current = () => !!user && st.stamp === accountStampV29();

  /* 164.3.3 (п. 075): «Новое предложение» по желанию, где продавец уже выбран или желание закрыто, — не задача:
     в список не попадает и помечается прочитанным. */
  const staleOffer = n => {
    if (!n.request_id || !/^(Новое предложение|Покупатель снова выбирает)/.test(n.title || '')) return false;
    const r = requests.find(x => x.id === n.request_id);
    return !!gimmiCore.dealOf(n.request_id) || (!!r && r.status !== 'open');
  };
  function readStale(ids) {
    const at = new Date().toISOString();
    for (const n of notifications) if (ids.includes(n.id)) n.read_at = n.read_at || at;
    queueMicrotask(updateBadge);
    db.from('notifications').update({ read_at: at }).in('id', ids).eq('recipient_id', user.id)
      .then(({ error }) => { if (error) gimmiCore.report('stale-notice', 'tasks-v164', error); });
  }

  /* Одно дело — одна строка: напоминание о сделке не повторяет её же действие, несколько предложений по одному желанию —
     один выбор, несколько сообщений одной переписки — один ответ. */
  function collect() {
    const list = [], seen = new Set(), dealt = new Set(), stale = [];
    for (const x of st.actions || []) {
      if (!x?.id || !LABELS[x.kind] || seen.has(x.kind + ':' + x.id)) continue;
      seen.add(x.kind + ':' + x.id);
      if (x.offer_id) dealt.add((x.kind === 'date' ? 'date:' : 'step:') + x.offer_id);
      list.push({ source: 'action', kind: x.kind, id: x.id, title: x.title, label: LABELS[x.kind] });
    }
    for (const c of st.calls || [])
      if (c?.id && ['direct', 'offer'].includes(c.kind)) list.push({ source: 'call', call: c, title: c.peer_name || 'Пользователь', label: 'Пропущенный звонок' });
    const offersOf = new Map();
    for (const n of notifications) {
      if (!noticeNeedsReplyV36(n)) continue;
      if (staleOffer(n)) { stale.push(n.id); continue; }
      if (['Сделка ждёт следующего шага', 'Получилось?'].includes(n.title) && dealt.has('step:' + n.offer_id)) continue;
      if (n.title === 'Срок сделки · предложена дата' && dealt.has('date:' + n.offer_id)) continue;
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
    if (stale.length) readStale(stale);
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

  const button = (x, i) => x.source === 'call' ? attentionCallButtonsV53(x.call)
    : x.source === 'notice' && !x.wish ? notificationActionMarkup(x.notice)
      : `<button type="button" class="mini-link" data-action="task-open" data-task="${i}">${x.wish ? 'Сравнить и выбрать' : 'Открыть'}</button>`;
  /* Новый аудит, п. 424: у каждой строки дел есть значок (у звонка и уведомления — свой), текст стоит вторым столбцом:
     вторая строка начинается под первой буквой, а не под значком (стили — .attention-v53 в late-v164.css). */
  const mark = x => {
    const label = uiIconLabel(esc(x.label));
    return (label.startsWith('<span class="ui-icon') ? '' : uiIcon(x.source === 'call' ? 'phone' : x.kind === 'case' ? 'alert' : 'bell')) + label;
  };
  function paint() {
    const activity = $('activity');
    if (!activity) return;
    let host = $('attentionV53');
    if (!host) {
      host = document.createElement('section');
      host.id = 'attentionV53';
      host.className = 'attention-v53';
      host.setAttribute('data-workspace-private', '');
      host.setAttribute('aria-label', 'Нужно сделать');
      /* CL2-UX-08: один блок сверху, над вкладками «Моих дел». */
      (activity.querySelector('.activity-tabs-v34') || $('activityToolsV34')).before(host);
    }
    /* новый аудит, п. 420: ограниченному аккаунту сервер отказывает в части чтений — это не сбой, «Повторить» не поможет */
    const partial = st.ready && (!st.actions || !st.calls || !st.notices) && !window.gimmiLimited?.on;
    host.hidden = !user || !st.ready || (!rows.length && !partial);
    if (host.hidden) { host.replaceChildren(); return; }
    const extra = rows.length - SHOWN, list = st.open ? rows : rows.slice(0, SHOWN);
    host.innerHTML = `<div class="row between"><b>${rows.length ? `Нужно сделать <span class="attention-count-v97">${text()}</span>` : 'Не всё загрузилось'}</b>${partial ? '<button type="button" class="mini-link" data-action="tasks-retry">Повторить</button>' : ''}</div>${partial ? '<p class="small" role="alert">Часть событий не загрузилась. Нажми «Повторить».</p>' : ''}${list
      .map((x, i) => `<article><strong>${mark(x)}</strong><span class="small muted">${esc(x.title || '')}</span>${button(x, i)}</article>`).join('')}${
      extra > 0 || st.calls?.length ? `<div class="attention-links-v53">${extra > 0 || st.more ? `<button type="button" class="mini-link" data-action="tasks-more" aria-expanded="${st.open}">${st.open ? 'Свернуть' : `Показать ещё ${extra}${st.more ? '+' : ''}`}</button>` : ''}${st.calls?.length ? '<button type="button" class="mini-link" data-on-click="openAttentionCallsV53()">Пропущенные звонки</button>' : ''}</div>` : ''}`;
  }

  /* В окне уведомлений — одна лента; строка сверху ведёт к делам. */
  const bellLine = () => (!st.ready ? '' : rows.length
    ? `<button type="button" class="btn block" data-action="tasks-open" aria-label="Нужно сделать: ${text()}. Открыть «Мои дела»">Нужно сделать: ${text()} →</button>`
    : '<p class="small muted">Сейчас ничего не ждёт твоего ответа.</p>');
  function paintBell() {
    const line = $('noticeTasksV164');
    if (line) line.innerHTML = bellLine();
  }

  async function open() {
    if (!requireAuth()) return;
    closeModal();
    navigate('activity');
    await load(true);
    if (mode !== 'activity') return;
    if (rows.length) $('attentionV53')?.scrollIntoView({ block: 'start' });
    else if (st.ready) toast('Сейчас ничего не ждёт твоего ответа');
  }

  gimmiCore.actions.on('tasks-open', () => void open());
  gimmiCore.actions.on('tasks-retry', () => { attentionCacheV138 = null; void load(true); });
  gimmiCore.actions.on('tasks-more', async el => {
    st.open = !st.open;
    if (st.open && st.more) {
      el.disabled = true;
      try { await loadRest(); return; } catch (e) { gimmiCore.report('tasks-more', 'tasks-v164', e); toast('Не все дела загрузились. Повтори попытку.'); }
    }
    paint();
  });
  gimmiCore.actions.on('task-open', el => {
    const x = rows[Number(el.dataset.task)];
    if (!x || !current()) return;
    if (x.wish) return void showRequest(x.wish);
    if (x.kind === 'chat') return void openDirectChatV237(x.id);
    if (['date', 'due'].includes(x.kind)) return void openDealScheduleV32(x.id);
    void openDealFlow(x.id);
  });
  gimmiCore.hooks.on('refresh:done', () => { attentionCacheV138 = null; void load(); }, { order: 400, module: 'tasks-v164' });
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

  /* direct — число непрочитанных личных сообщений: изменилось — список чатов на сервере другой. */
  let direct = null;
  window.gimmiTasks = Object.freeze({
    load, recount, open, bellLine,
    count: () => rows.length, rows: () => rows.slice(),
    direct(n) { if (direct !== null && direct !== n && current()) { attentionCacheV138 = null; void load(); } direct = n; }
  });
})();
