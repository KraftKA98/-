let accountEpochV29 = 0,
  refreshSequenceV29 = 0,
  recoverySessionV29 = null,
  recoveryNoticeV29 = false;
const messageWindowsV29 = new Map();
/* Новый аудит, пп. 557, 572, 574: окна писем, восстановления и смены пароля — в файле по требованию (security-v164.js).
   Ключ входа из ссылки письма забираем из адреса сами (у supabase-js это выключено — detectSessionInUrl): сначала
   выясняем, чей он, и спрашиваем, если на устройстве открыт другой аккаунт. Из адресной строки ключ убирается,
   как только страница разобрана (до этого его читают drafts-v164.js и offer-return-v115.js). */
let linkV164 = null;
{
  const take = () => {
    const hash = new URLSearchParams(location.hash.slice(1));
    if (!['access_token', 'error_code', 'error', 'message'].some(key => hash.has(key))) return false;
    linkV164 = Object.fromEntries(hash);
    return true;
  };
  const strip = () => history.replaceState(history.state, '', location.pathname + location.search);
  if (take()) document.addEventListener('DOMContentLoaded', strip, { once: true });
  /* Ссылку вставили в адрес уже открытой вкладки: страница не перезагружается, меняется только часть после «#». */
  addEventListener('hashchange', () => {
    if (!take()) return;
    strip();
    recoveryNoticeV29 = false;
    recoveryLandingV29();
  });
}
const securityV164 = (name, ...args) =>
  gimmiCore
    .lazy('security-v164.js', () => window.gimmiSecurity)
    .then(windows => windows[name](...args))
    .catch(error => {
      gimmiCore.report('security_window', 'stability-v29', error);
      toast(gimmiCore.humanError(error));
    });
function accountStampV29() {
  return accountEpochV29 + ':' + (user?.id || 'guest');
}
function accountCurrentV29(stamp) {
  return stamp === accountStampV29();
}
function setAccountV29(next) {
  const id = next?.id || null;
  if (id === (user?.id || null)) {
    user = next;
    return;
  }
  if (typeof resetViewNavigationV50 === 'function') resetViewNavigationV50();
  if (typeof resetCrowdFavoritesV45 === 'function') resetCrowdFavoritesV45();
  if (typeof resetCrowdV43 === 'function') resetCrowdV43();
  window.gimmiCalls?.reset();
  discardChatDraftV30();
  resetDataV138();
  accountEpochV29++;
  refreshSequenceV29++;
  user = next;
  window.metricAccount153?.(id);
  profile = null;
  isAdmin = false;
  isOwner = false;
  requests = [];
  offers = [];
  offerImages = [];
  deals = [];
  reviews = [];
  notifications = [];
  subscriptions = [];
  matchingRequests = [];
  ownerUsers = [];
  ownerSearch = '';
  adminReports = [];
  adminSuspensions = [];
  adminReportRequestStates = new Map();
  adminAuditEvents = [];
  adminRequestItems = [];
  adminSection = 'reports';
  directInboxV237 = [];
  dmLastChatV237 = null;
  dmInboxBusyV237 = false;
  dmMessagesBusyV237 = false;
  if (typeof cleanupChatV37 === 'function') cleanupChatV37();
  messageWindowsV29.clear();
  if (typeof wishActivityV32 !== 'undefined') wishActivityV32.clear();
  if (typeof resetOutcomesV33 === 'function') resetOutcomesV33();
  if (typeof resetNavigationV34 === 'function') resetNavigationV34();
  if (typeof resetTariffV35 === 'function') resetTariffV35();
  if (typeof resetClarityV36 === 'function') resetClarityV36();
  gimmiCard.paint();
  recoverySessionV29 = null;
  pendingActions.clear();
  requestPhotoCache.clear();
  aiMatchResults.clear();
  if (requestEditorState) {
    requestEditorState.busy = false;
    clearRequestEditor();
  }
  $('overlay')?.classList.remove('show');
  if ($('modal')) $('modal').innerHTML = '';
  for (const el of document.querySelectorAll(
    '[data-workspace-private],#chatList,#directChatListV237,#profileContent,#activityContent,#notificationsList,#ownerContent,#adminContent'
  ))
    el.innerHTML = '';
  try {
    favorites = new Set(JSON.parse(localStorage.getItem('hochu_favorites_' + (id || 'guest')) || '[]'));
  } catch {
    favorites = new Set();
  }
  updateBadge();
  updateDirectBadgeV238();
}
function cursorBeforeV29(row) {
  if (!row || !/^[a-f\d-]{36}$/i.test(row.id) || !/^[\dT:.+ Z-]{10,50}$/.test(row.created_at))
    throw Error('Некорректная граница страницы');
  return 'created_at.lt.' + row.created_at + ',and(created_at.eq.' + row.created_at + ',id.lt.' + row.id + ')';
}
async function loadReadableRequestsV29(valid = () => true) {
  return firstRequestsV138(valid);
}
async function loadChatWindowLegacyV29(kind, id, { older = false, silent = false } = {}) {
  if (!user) return;
  const stamp = accountStampV29(),
    actor = user.id,
    key = kind + ':' + id,
    host = $(kind === 'direct' ? 'directMessagesV237' : 'chatMessages');
  if (!host || host.dataset[kind === 'direct' ? 'chatId' : 'offerId'] !== id) return;
  let state = messageWindowsV29.get(key);
  if (!state || state.stamp !== stamp || state.host !== host) {
    state = { stamp, host, rows: [], busy: false, more: true };
    messageWindowsV29.set(key, state);
  }
  if (state.busy || (older && !state.more)) return;
  state.busy = true;
  const beforeHeight = host.scrollHeight,
    beforeTop = host.scrollTop;
  try {
    let query = db
      .from(kind === 'direct' ? 'hochu_direct_messages_v237' : 'messages')
      .select(kind === 'direct' ? 'id,sender_id,body,created_at,read_at' : 'id,sender_id,body,created_at')
      .eq(kind === 'direct' ? 'chat_id' : 'offer_id', id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(50);
    if (older && state.rows.length) query = query.or(cursorBeforeV29(state.rows[0]));
    const { data, error } = await query;
    if (!accountCurrentV29(stamp) || !host.isConnected || messageWindowsV29.get(key) !== state) return;
    if (error) throw error;
    const incoming = data || [];
    const overlap = incoming.some(x => state.rows.some(y => y.id === x.id));
    if (!older && (!incoming.length || (state.rows.length && !overlap))) state.rows = [];
    const merged = new Map(state.rows.map(x => [x.id, x]));
    for (const row of incoming) merged.set(row.id, row);
    state.rows = [...merged.values()].sort(
      (a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id.localeCompare(b.id)
    );
    if (older || !state.rows.length || state.rows.length === incoming.length) state.more = incoming.length > 0;
    const signature = state.rows.map(x => x.id + ':' + (x.read_at || '')).join('|') + ':' + state.more;
    if (silent && host.dataset.messageState === signature) {
      if (kind === 'direct' && host.dataset.filesReady !== '1') loadChatFilesV30(id, host, state.rows, stamp);
      return;
    }
    host.dataset.messageState = signature;
    host.innerHTML =
      (state.more
        ? `<button class="btn ghost block" data-on-click="loadChatWindowV29('${kind}','${id}',{older:true})">Загрузить более ранние сообщения</button>`
        : '') +
      (state.rows.length
        ? state.rows
            .map(
              m =>
                `<div class="bubble ${m.sender_id === actor ? '' : 'other'}">${esc(m.body)}${kind === 'direct' ? `<div data-dm-files="${m.id}"></div>` : ''}<div class="small muted">${esc(new Date(m.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</div>${kind === 'direct' && m.sender_id === actor ? `<div class="dm-message-state-v238">${m.read_at ? '✓✓ Прочитано' : '✓ Отправлено'}</div>` : ''}</div>`
            )
            .join('')
        : '<div class="empty">Напиши первое сообщение</div>');
    if (kind === 'direct') {
      host.dataset.filesReady = '0';
      loadChatFilesV30(id, host, state.rows, stamp);
    }
    if (older) host.scrollTop = host.scrollHeight - beforeHeight + beforeTop;
    else host.scrollTop = host.scrollHeight;
    if (kind === 'direct' && !older && incoming.some(x => x.sender_id !== actor && !x.read_at)) {
      const { error } = await db.rpc('hochu_direct_mark_read_v237', { p_chat: id });
      if (!accountCurrentV29(stamp)) return;
      if (!error) dmRefreshBadgeV237();
    }
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected && !silent) toast('Ошибка истории: ' + workspaceError(e));
  } finally {
    state.busy = false;
  }
}
function handleAuthV29(event, session) {
  // Never await Supabase inside its auth callback (including Safari token refresh).
  const before = accountStampV29(),
    wasRecovery = !!recoverySessionV29;
  authObservedV601 = true;
  setAccountV29(session?.user || null);
  if (authWakeV601) authWakeV601();
  if (event === 'SIGNED_OUT' && wasRecovery) {
    recoveryNoticeV29 = true;
    setTimeout(() => securityV164('newPassword'), 0);
  }
  if (event === 'PASSWORD_RECOVERY') {
    recoveryNoticeV29 = true;
    recoverySessionV29 = accountStampV29();
    setTimeout(() => securityV164('newPassword'), 0);
  }
  const changed = before !== accountStampV29();
  if (changed || event === 'USER_UPDATED' || (!refreshFlightV601 && event === 'INITIAL_SESSION')) {
    clearTimeout(authRefreshTimerV601);
    authRefreshTimerV601 = setTimeout(() => {
      authRefreshTimerV601 = null;
      void refreshAll();
    }, 0);
  }
}
/* Человек пришёл по ссылке из письма. true — это восстановление пароля или ссылка с ошибкой: другие входные окна не открываем. */
function recoveryLandingV29() {
  if (recoveryNoticeV29) return true;
  const link = linkV164,
    recovery = new URLSearchParams(location.search).has('recovery');
  if (!link && !recovery) return false;
  linkV164 = null;
  recoveryNoticeV29 = recovery || !link.access_token || link.type === 'recovery';
  void securityV164('landing', link, recovery);
  return recoveryNoticeV29;
}

async function loadChatWindowV29(kind, id, options = {}) {
  return typeof loadChatHistoryV37 === 'function'
    ? loadChatHistoryV37(kind, id, options)
    : loadChatWindowLegacyV29(kind, id, options);
}

// GIMMI v60.1: one auth bootstrap and one feed refresh per account; bounded retries.
const loadTimingV601 = { page: 12000, refresh: 25000, retry: 800, slow: 6000 };
let authObservedV601 = false,
  authBootstrapV601 = null,
  authWakeV601 = null,
  authRefreshTimerV601 = null,
  refreshFlightV601 = null,
  feedLoadErrorV601 = null;
function loadDeadlineV601(task, ms, onTimeout) {
  let timer;
  return Promise.race([
    Promise.resolve(task),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (onTimeout) onTimeout();
        const e = Error('Превышено время ожидания загрузки');
        e.name = 'LoadTimeoutError';
        reject(e);
      }, ms);
    })
  ]).finally(() => clearTimeout(timer));
}
/* 164.3.66 (п. 114): общее обновление данных вошедшего. */
const refreshV164 = {
  done: null, // последний удачный проход: { stamp, from, at }
  off: '', // аккаунт, которому снимок не подходит (функции нет в базе или больше 1000 строк в списке)
  /* Данные могут прийти раньше, чем выполнится последний скрипт страницы. Отрисовка в этот момент падала (account153 —
     в третьем файле сборки), проход считался неудачным, и вошедший видел «Загрузка задерживается» и вторую загрузку
     через 0,8 с. Запросы уходят сразу, ждёт только отрисовка; ленту до этого показывает feed-early-v157. */
  async scripts() {
    if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    if (user) await this.account();
  },
  /* 164.3.78 (аудит, п. 088): код кабинета (сделки, переписка, помощь, команда — список в build.mjs) гость не скачивает.
     Вошедшему он нужен до отрисовки его данных. Не загрузился — сайт работает без этих блоков, следующее обновление
     данных попробует ещё раз. */
  async account() {
    try {
      await loadDeadlineV601(gimmiCore.lazy('account-v164.js'), loadTimingV601.page);
    } catch (error) {
      gimmiCore.report('account_code', 'stability-v29', error);
    }
  },
  /* Новый аудит, п. 528: свои данные этого аккаунта пришли хотя бы раз (метку ставит проход перед отрисовкой) — до тех пор
     «Мои дела» не пишут «0» и «Нет желаний». */
  mine: '',
  own() {
    return this.mine === accountStampV29();
  },
  /* Данные этого аккаунта только что прочитаны целиком и с тех пор ничего не меняли — второй проход подряд не нужен
     (после отправки предложения открываются «Чаты» и раньше перечитывали всё ещё раз). */
  recent(ms = 3000) {
    const last = this.done;
    return !!last && !refreshFlightV601 && last.stamp === accountStampV29() && Date.now() - last.at < ms && gData.lastWrite() < last.from;
  },
  /* «Снимок аккаунта» — профиль, роли, предложения, фото, сделки, отзывы, уведомления, свои желания, подписки, подборка,
     статусы сделок и время сервера одним ответом вместо 14–16 запросов в пять заходов.
     null — функции нет, сбой, чужой аккаунт или больше 1000 строк в списке: тогда идут прежние отдельные запросы. */
  async snapshot(valid) {
    const uid = user?.id;
    if (!uid || this.off === uid) return null;
    try {
      const { data: s, error } = await loadDeadlineV601(db.rpc('gimmi_account_snapshot'), loadTimingV601.page);
      if (error) throw error;
      if (!valid()) return null;
      if (s?.big) this.off = uid;
      if (s?.v === 1 && s.uid === uid && !s.big && s.profile) {
        loadRequestLifetimeClock(s.now);
        if (s.states) gData.prime('gimi_states_v121', s.states);
        return s;
      }
    } catch (error) {
      // Функции ещё нет в базе — до перезагрузки страницы больше не спрашиваем; остальные сбои — только для этого прохода.
      if (['PGRST202', '42883'].includes(error?.code)) this.off = uid;
      gimmiCore.report('account_snapshot', 'stability-v29', error);
    }
    if (valid()) loadRequestLifetimeClock();
    return null;
  }
};
gimmiCore.actions.on('refresh-all', () => void refreshAll());
// Гость открыл окно входа — код кабинета скачивается, пока он вводит данные.
gimmiCore.hooks.on('auth:opened', () => { if (document.readyState !== 'loading') void refreshV164.account(); }, { order: 300, module: 'stability-v29' });
/* Аудит 164.3.117, п. 783: запасная загрузка просит только своё — условием в самом запросе, а не одной защитой строк.
   Иначе у модератора приходит вся база, а у остальных сервер зря перебирает чужие строки. Предложения и фото
   к чужим желаниям — по автору, к своим — по списку желаний, частями по 100. Запрещает чужое по-прежнему RLS. */
function ownRowsV164(uid = user.id) {
  const pages = gimmiCore.pages,
    byParts = async (ids, make) => {
      const data = [];
      for (let i = 0; i < ids.length; i += 100) {
        const part = await pages(() => make(ids.slice(i, i + 100)));
        if (part.error) return part;
        data.push(...part.data);
      }
      return { data, error: null };
    },
    offer = () => db.from('offers').select('id,request_id,seller_id,price,description,created_at,valid_until').order('created_at', { ascending: false }).order('id'),
    mine = q => q.or(`buyer_id.eq.${uid},seller_id.eq.${uid}`),
    offersOwn = (async () => {
      const [sent, wishes] = await Promise.all([
        pages(() => offer().eq('seller_id', uid)),
        pages(() => db.from('requests').select('id').eq('buyer_id', uid).order('id'))
      ]);
      if (sent.error || wishes.error) return sent.error ? sent : wishes;
      const got = await byParts(wishes.data.map(r => r.id), ids => offer().in('request_id', ids));
      if (got.error) return got;
      return { data: [...sent.data, ...got.data].sort((a, b) => b.created_at.localeCompare(a.created_at)), error: null };
    })();
  return [
    offersOwn,
    offersOwn.then(rows => rows.error ? rows : byParts(rows.data.map(o => o.id), ids =>
      db.from('offer_images').select('id,offer_id,path,created_at').in('offer_id', ids).order('created_at').order('id'))),
    pages(() => mine(db.from('deals').select('id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at,quantity,offer_price,offer_description')).order('selected_at', { ascending: false }).order('id')),
    ownReviewsV164(uid)
  ];
}
/* п. 747: отзывы, где человек — автор или продавец, все до одного. «Последние 500 на сайте» однажды не вмещали бы свой отзыв,
   и сайт просил бы оставить его второй раз. */
function ownReviewsV164(uid = user.id) {
  return gimmiCore.pages(() => db.from('seller_reviews').select('id,deal_id,buyer_id,seller_id,rating,comment,created_at')
    .or(`buyer_id.eq.${uid},seller_id.eq.${uid}`).order('created_at', { ascending: false }).order('id'));
}
async function resolveAuthV601() {
  if (authObservedV601) return;
  if (authBootstrapV601) return authBootstrapV601;
  let pending = true;
  const observed = new Promise(resolve => {
    authWakeV601 = resolve;
  });
  // Session is UI context only. Every data request still uses Supabase JWT + existing RLS.
  authBootstrapV601 = loadDeadlineV601(
    Promise.race([
      observed,
      Promise.resolve()
        .then(() => db.auth.getSession())
        .then(result => {
          if (!pending || authObservedV601) return;
          if (result.error) throw result.error;
          setAccountV29(result.data?.session?.user || null);
          authObservedV601 = true;
        })
    ]),
    loadTimingV601.page
  ).finally(() => {
    pending = false;
    authBootstrapV601 = null;
    authWakeV601 = null;
  });
  return authBootstrapV601;
}
/* 164.3.111: bootstrap === 'slow' — загрузка ещё идёт, но долго: знак продолжает двигаться, «Повторить» начинает заново. */
function showLoadFailureV601(message, bootstrap = false) {
  if (bootstrap === 'slow' && requestsReadyV138) return clearLoadFailureV601(); // желания уже пришли
  feedLoadErrorV601 = { message, bootstrap };
  for (const id of ['homeRequests', 'catalogRequests']) {
    const host = $(id);
    if (!host) continue;
    host.querySelectorAll(':scope > .loader,:scope > [data-feed-state-v116]').forEach(n => n.remove());
    host.querySelector('[data-load-failure-v601]')?.remove();
    const panel = document.createElement('div');
    panel.className = 'notice';
    panel.dataset.loadFailureV601 = 'true';
    panel.setAttribute('role', 'status');
    const text = document.createElement('p'), mark = document.createElement('span');
    text.textContent = message;
    mark.className = 'g-load';
    mark.setAttribute('aria-hidden', 'true');
    if (bootstrap === 'slow') panel.append(mark);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ghost';
    /* Новый аудит, п. 528: сервер не принимает ключ входа и после обновления — не «Повторить», а «Войти». */
    b.textContent = bootstrap === 'auth' ? 'Войти' : 'Повторить';
    b.onclick = () =>
      bootstrap === 'auth' ? db.auth.signOut({ scope: 'local' }).finally(() => openAuth()) : bootstrap === 'slow' ? feedAgainV164() : bootstrap ? location.reload() : refreshAll();
    panel.append(text, b);
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'mini-link';
    check.textContent = 'Проверка подключения';
    check.onclick = () => {
      if (typeof openConnectionCheckV62 === 'function') openConnectionCheckV62();
    };
    panel.append(check);
    host.prepend(panel);
  }
  if (bootstrap !== 'slow') feedWordV164('Не загружено');
  const count = $('homeFeedCountV231');
  if (count)
    count.textContent = bootstrap === 'slow' ? '' : requests.length ? 'Показаны ранее загруженные желания' : 'Не удалось загрузить желания';
}
function clearLoadFailureV601() {
  feedLoadErrorV601 = null;
  document.querySelectorAll('[data-load-failure-v601]').forEach(n => n.remove());
}
/* «Повторить», пока прежняя загрузка висит: обычное обновление присоединилось бы к ней и ждало вместе с ней. Бросаем её и её
   стартовый запрос и начинаем новую. Не определён даже вход — ждёт сам клиент входа, помогает только перезагрузка страницы. */
function feedAgainV164() {
  if (!authObservedV601) return location.reload();
  if (refreshFlightV601) refreshFlightV601.active = false;
  refreshFlightV601 = null;
  refreshSequenceV29++;
  homeBootV156.skip();
  return refreshAll();
}
/* Последнее слово строки над каталогом («Все категории · Новые · …»), пока числа ещё нет. */
function feedWordV164(word) {
  const line = $('catalogFilterSummary');
  if (line?.textContent && !requestsReadyV138) line.textContent = line.textContent.replace(/[^·]*$/, ' ' + word);
}
/* Пустое место ленты на время прохода: после «Повторить» снова видно, что идёт загрузка. */
function feedWaitV164() {
  if (requestsReadyV138) return;
  feedWordV164('Загружаем…');
  for (const id of ['homeRequests', 'catalogRequests']) {
    const host = $(id);
    if (host && !host.childElementCount) host.innerHTML = '<div class="loader" role="status">Загружаем желания…</div>';
  }
}
function refreshSingleFlightV601() {
  // п. 114: refresh:done — один раз на проход
  const current = accountStampV29(),
    flight = refreshFlightV601;
  /* Новый аудит, п. 521: данные меняли уже после начала идущего прохода — он прочитал базу до действия. Ждём его и сразу
     делаем ещё один, один на всех ждущих; без записи с тех пор — как раньше, ответ идущего. */
  if (flight && flight.stamp === current)
    return gData.lastWrite() < flight.from
      ? flight.done
      : flight.next || (flight.next = flight.promise.then(refreshSingleFlightV601));
  if (flight) flight.active = false;
  const run = { stamp: current, active: true, promise: null, from: Date.now() };
  refreshFlightV601 = run;
  const slow = setTimeout(() => {
    if (refreshFlightV601 === run && !requestsReadyV138) showLoadFailureV601('Загружаем дольше обычного — похоже, связь медленная. Можно подождать или начать заново.', 'slow');
  }, loadTimingV601.slow);
  // Assign the promise before starting: auth events cannot create a second same-account run.
  run.promise = Promise.resolve()
    .then(async () => {
      clearLoadFailureV601();
      feedWaitV164();
      const from = run.from;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await loadDeadlineV601(refreshPassV601(run), loadTimingV601.refresh, () => {
            run.active = false;
          });
          if (!run.active) return false;
          if (result) refreshV164.done = { stamp: run.stamp, from, at: Date.now() };
          clearLoadFailureV601();
          return result;
        } catch (error) {
          if (refreshFlightV601 !== run || !accountCurrentV29(run.stamp)) return false;
          // Invalidate the timed-out pass before a retry; late replies cannot paint the UI.
          run.active = false;
          refreshSequenceV29++;
          if (attempt === 0) {
            showLoadFailureV601('Загрузка задерживается. Повторяем попытку…', 'slow');
            await new Promise(resolve => setTimeout(resolve, loadTimingV601.retry));
            if (refreshFlightV601 !== run || !accountCurrentV29(run.stamp)) return false;
            run.active = true;
            continue;
          }
          if (typeof recordDiagnosticV62 === 'function')
            recordDiagnosticV62(error.name === 'LoadTimeoutError' ? 'feed_timeout' : 'feed_failure');
          if (typeof feedFailureV57 === 'function') feedFailureV57();
          if (gData.classify(error, error?.status).kind === 'auth' || /JWT/.test(error?.message)) showLoadFailureV601('Вход истёк. Войди снова.', 'auth');
          else
            showLoadFailureV601(
              navigator.onLine === false
                ? 'Нет подключения к интернету. Проверь соединение и повтори попытку.'
                : gData.lastDown() >= from || error?.name !== 'LoadTimeoutError' && !['timeout', 'network'].includes(gData.classify(error, error?.status).kind)
                  ? 'ГИММИ сейчас не отвечает. Это на нашей стороне — попробуй через минуту.'
                  : 'Не получилось загрузить желания: ответ не пришёл. Возможно, дело в связи — попробуй другую сеть или отключи VPN.'
            );
          /* ГИММИ 158 (AUDIT-143): сбой сервера — не совет «проверь интернет» */ return false;
        }
      }
    })
    .finally(() => {
      clearTimeout(slow);
      run.active = false;
      if (refreshFlightV601 === run) refreshFlightV601 = null;
    });
  run.done = run.promise.then(async result => {
    await gimmiCore.hooks.runAsync('refresh:done', { result, stamp: current });
    return result;
  });
  return run.done;
}
