/* ГИММИ 151 (CL-008, CL-052): обновления в реальном времени через Supabase Realtime.
   Один канал на вошедшего пользователя (postgres_changes — Supabase доставляет строку только тем, кому её разрешает
   SELECT-политика RLS; где можно, добавлен фильтр по своему id):
     messages INSERT (offer_id из своих) · offers INSERT/UPDATE (свои желания и seller_id = я) · notifications INSERT/UPDATE (recipient_id = я) · deals INSERT/UPDATE
     (buyer_id = я и seller_id = я) · requests UPDATE (buyer_id = я) · hochu_direct_messages_v237 INSERT.
   Плюс маленький канал на открытое чужое желание (requests UPDATE, id = открытое) — пока открыто окно желания.
   Обработчики вызывают существующие загрузчики (loadNotifications, dmRefreshBadgeV237, loadMessages, loadDirectMessagesV237,
   loadDetailedRequestOffers, gimiStatesV121.refresh, renderAll с задержкой) и сбрасывают кэш gData по тегам.
   Повторы отбрасываются (id строки + время фиксации). В скрытой вкладке сетевые догрузки откладываются до возвращения.
   После обрыва — переподключение с паузой 2…60 с и один догоняющий проход (refreshAll + бейджи + открытые чаты).
   DB-001: при включённом live_topic вместо подписок на таблицы — одна закрытая тема «user:<id>» (gimmi_live.tell): в событии только
   номера, саму строку берём запросом. Тема дважды не подключилась — до перезагрузки работаем по-прежнему.
   Публично: window.gimmiLiveV151 = { state: 'live'|'connecting'|'offline', on(type, fn) } и событие
   document 'gimmi:live' { detail: { table, type, row } }. Отдельного индикатора нет: обрыв сети показывает плашка gimi-v57. */
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : globalThis;
  if (W.gimmiLiveV151) return;

  /* Глобалы встроенного скрипта объявлены через let: читаем их по имени, а не через window. */
  const me = () => {
    try {
      return (typeof user !== 'undefined' && user && user.id) || null;
    } catch {
      return null;
    }
  };
  const client = () => {
    try {
      return (typeof db !== 'undefined' && db) || null;
    } catch {
      return null;
    }
  };
  const fn = name => (typeof W[name] === 'function' ? W[name] : null);
  const call = (name, ...args) => {
    const f = fn(name);
    if (!f) return undefined;
    try {
      const r = f(...args);
      if (r && typeof r.catch === 'function') r.catch(() => {});
      return r;
    } catch {
      return undefined;
    }
  };
  const el = id => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const hidden = () => {
    try {
      return document.visibilityState === 'hidden';
    } catch {
      return false;
    }
  };
  const overlayOpen = () => !!el('overlay')?.classList.contains('show');

  const listeners = new Map();
  const counters = { events: 0, duplicates: 0, ignored: 0, catchups: 0, reconnects: 0, subscribed: 0, deferred: 0 };
  const api = {
    state: 'offline',
    on(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
      return () => listeners.get(type)?.delete(handler);
    },
    stats() {
      return { ...counters, state: api.state, channel: !!channel, wish: wishId ? 1 : 0 };
    },
    restart() {
      stop();
      schedule(0);
    },
    stop() {
      stop();
    }
  };
  W.gimmiLiveV151 = api;
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('gimmi:live-ready')); // ждёт calls-entry.js

  let wishSeq = 0,
    loads = 0,
    rebinding = false,
    byTopic = false,
    channel = null,
    channelUid = null,
    wishChannel = null,
    wishId = null,
    seq = 0,
    attempts = 0;
  let retryTimer = null,
    startTimer = null,
    lostAt = 0,
    everLive = false,
    lastSyncAt = 0;
  const seen = new Map(); // ключ события → время получения
  const dirty = new Set(); // отложенные в скрытой вкладке догрузки
  const timers = new Map(); // дебаунсы

  function setState(next) {
    if (api.state === next) return;
    api.state = next;
    try {
      document.documentElement.dataset.liveV151 = next;
    } catch {
      /* вне браузера */
    }
    emit('state', { state: next });
  }
  function emit(type, detail) {
    for (const key of [type, '*'])
      for (const handler of listeners.get(key) || []) {
        try {
          handler(detail);
        } catch {
          /* чужой обработчик */
        }
      }
  }
  function later(key, ms, work) {
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        work();
      }, ms)
    );
  }

  /* ---------- Повторы: id + время фиксации (или изменения) ---------- */
  function duplicate(table, type, row, payload) {
    /* Время фиксации есть в каждом событии Realtime; без него для UPDATE сравниваем всё содержимое строки. */
    const stamp = payload?.commit_timestamp || (type === 'UPDATE' ? JSON.stringify(row) : row.created_at || '');
    const key = table + '|' + type + '|' + row.id + '|' + stamp;
    if (seen.has(key)) return true;
    seen.set(key, Date.now());
    if (seen.size > 600) {
      const cut = Date.now() - 10 * 60000;
      for (const [k, t] of seen) if (t < cut || seen.size > 400) seen.delete(k);
    }
    return false;
  }

  /* ---------- Слияние строки в загруженный массив (только известные поля, форма массива не меняется) ---------- */
  const SHAPES = {
    offers: ['id', 'request_id', 'seller_id', 'price', 'description', 'created_at', 'valid_until'],
    deals: [
      'id',
      'request_id',
      'offer_id',
      'buyer_id',
      'seller_id',
      'status',
      'selected_at',
      'completed_at',
      'quantity',
      'offer_price',
      'offer_description'
    ]
  };
  const pick = (row, keys) => Object.fromEntries(keys.filter(k => k in row).map(k => [k, row[k]]));
  function merge(list, row, keys, insert) {
    if (!Array.isArray(list) || !row?.id) return false;
    const old = list.find(x => x.id === row.id);
    if (old) {
      Object.assign(old, keys ? pick(row, keys) : pickExisting(old, row));
      return true;
    }
    if (insert) {
      list.unshift(keys ? pick(row, keys) : row);
      return true;
    }
    return false;
  }
  const pickExisting = (old, row) =>
    Object.fromEntries(
      Object.keys(row)
        .filter(k => k in old)
        .map(k => [k, row[k]])
    );
  const arr = name => {
    try {
      switch (name) {
        case 'offers':
          return typeof offers !== 'undefined' ? offers : null;
        case 'deals':
          return typeof deals !== 'undefined' ? deals : null;
        case 'requests':
          return typeof requests !== 'undefined' ? requests : null;
        case 'notifications':
          return typeof notifications !== 'undefined' ? notifications : null;
        case 'offerImages':
          return typeof offerImages !== 'undefined' ? offerImages : null;
      }
    } catch {
      /* ещё не объявлено */
    }
    return null;
  };
  const currentMode = () => {
    try {
      return typeof mode !== 'undefined' ? mode : '';
    } catch {
      return '';
    }
  };

  /* ---------- Точечные обновления ---------- */
  const openWish = () => el('requestOffers')?.dataset.requestId || null;
  const renderSoon = () =>
    later('render', 2000, () => {
      if (me()) call('renderAll');
    });
  const statesSoon = () =>
    later('states', 1500, () => {
      try {
        W.gimiStatesV121?.refresh?.();
      } catch {
        /* модуль не загружен */
      }
    });
  function redrawWish(requestId) {
    if (!requestId || openWish() !== requestId) return;
    later('wish:' + requestId, 400, () => {
      if (openWish() === requestId) call('loadDetailedRequestOffers', requestId);
    });
  }
  function notices() {
    later('notices', 500, () => {
      if (!me()) return;
      const uid = me(),
        panel = el('noticePanelV36');
      Promise.resolve(call('loadNotifications'))
        .then(() => {
          if (uid !== me() || !panel?.isConnected || !panel.closest('.overlay.show')) return;
          const top = el('modal')?.scrollTop;
          call('renderNotificationsV36');
          if (top != null && el('modal')) el('modal').scrollTop = top;
        })
        .catch(() => {})
        .finally(() => call('updateBadge'));
    });
  }
  function direct(chatId) {
    later('direct', 500, () => {
      if (!me()) return;
      const chat = el('directMessagesV237');
      if (chatId && chat && chat.dataset.chatId === chatId && overlayOpen())
        call('loadDirectMessagesV237', chatId, true);
      let inboxDirect = false;
      try {
        inboxDirect = currentMode() === 'inbox' && typeof inboxModeV237 !== 'undefined' && inboxModeV237 === 'direct';
      } catch {
        /* нет */
      }
      if (inboxDirect) call('loadDirectInboxV237', true);
      else call('dmRefreshBadgeV237');
    });
  }
  function offerChat(offerId) {
    if (el('chatMessages')?.dataset.offerId !== offerId) return;
    later('chat:' + offerId, 300, () => {
      if (el('chatMessages')?.dataset.offerId === offerId) call('loadMessages', offerId);
    });
  }
  function offerPhotos(offerId, requestId) {
    /* Фотографии нового предложения записываются сразу после строки предложения. */
    later('photos:' + offerId, 1500, async () => {
      const d = client(),
        list = arr('offerImages'),
        who = me();
      if (!d || !who || !Array.isArray(list)) return;
      try {
        const { data, error } = await d
          .from('offer_images')
          .select('id,offer_id,path,created_at')
          .eq('offer_id', offerId)
          .order('created_at');
        if (error || me() !== who || !Array.isArray(data) || !data.length) return;
        for (const row of data) if (!list.some(x => x.id === row.id)) list.push(row);
        redrawWish(requestId);
      } catch {
        /* фото подгрузятся при следующем обновлении */
      }
    });
  }

  /* Подпись «N предложений · последнее …» на карточках и в окне желания — без запроса к серверу. */
  function activity(row) {
    try {
      if (typeof wishActivityV32 === 'undefined' || !wishActivityV32.has(row.request_id)) return;
      const s = wishActivityV32.get(row.request_id);
      if (s.unavailable) return;
      wishActivityV32.set(row.request_id, {
        ...s,
        offer_count: Math.max(0, Number(s.offer_count) || 0) + 1,
        last_at: row.created_at || new Date().toISOString()
      });
      call('renderWishActivityV32');
    } catch {
      /* подпись обновится при следующей загрузке */
    }
  }
  function route(table, type, row) {
    const self = me();
    switch (table) {
      case 'notifications':
        if (row.recipient_id && row.recipient_id !== self) return false;
        merge(arr('notifications'), row, null, false);
        if (hidden()) {
          dirty.add('notifications');
          call('updateBadge');
          return true;
        }
        notices();
        return true;
      case 'hochu_direct_chats_v237':
        if (row.user_low !== self && row.user_high !== self) return false;
        widen('chat', row.id);
        direct(null);
        return true;
      case 'hochu_direct_messages_v237':
        if (hidden()) {
          dirty.add('direct');
          return true;
        }
        direct(row.chat_id);
        return true;
      case 'messages':
        if (hidden()) {
          dirty.add('chat');
          return true;
        }
        offerChat(row.offer_id);
        return true;
      case 'offers': {
        const list = arr('offers');
        const added = merge(list, row, SHAPES.offers, type === 'INSERT');
        if (type === 'INSERT') widen('offer', row.id);
        if (type === 'INSERT' && added) {
          if (row.request_id && !(arr('requests') || []).some(r => r.id === row.request_id))
            call('includeRequestsV138', [row.request_id], () => me() === self);
          offerPhotos(row.id, row.request_id);
          activity(row);
        }
        statesSoon();
        renderSoon();
        if (hidden()) {
          dirty.add('wish');
          return true;
        }
        redrawWish(row.request_id);
        return true;
      }
      case 'deals':
        if (row.buyer_id !== self && row.seller_id !== self) return false;
        merge(arr('deals'), row, SHAPES.deals, true);
        statesSoon();
        renderSoon();
        if (hidden()) {
          dirty.add('wish');
          return true;
        }
        redrawWish(row.request_id);
        return true;
      case 'requests':
        if (row.buyer_id !== self && row.id !== wishId) return false;
        if (type === 'INSERT') {
          widen('req', row.id);
          return true;
        }
        merge(arr('requests'), row, null, false);
        statesSoon();
        renderSoon();
        if (!hidden()) redrawWish(row.id);
        else dirty.add('wish');
        return true;
    }
    return false;
  }

  function handle(table, payload) {
    const type = payload?.eventType || payload?.type || '',
      row = payload?.new && Object.keys(payload.new).length ? payload.new : null;
    if (!row || !row.id) {
      counters.ignored++;
      return;
    }
    if (channelUid !== me()) {
      counters.ignored++;
      return;
    } // событие старого аккаунта
    if (duplicate(table, type, row, payload)) {
      counters.duplicates++;
      return;
    }
    counters.events++;
    try {
      W.gData?.invalidateMany?.([
        table,
        ...(table === 'hochu_direct_messages_v237' ? ['direct'] : []),
        ...(['offers', 'deals', 'requests', 'messages'].includes(table) ? ['states'] : [])
      ]);
    } catch {
      /* кэш необязателен */
    }
    const routed = route(table, type, row);
    if (!routed) {
      counters.ignored++;
      return;
    }
    if (hidden()) counters.deferred++;
    const detail = { table, type, row };
    emit(table, detail);
    try {
      document.dispatchEvent(new CustomEvent('gimmi:live', { detail }));
    } catch {
      /* вне браузера */
    }
  }

  /* ---------- Догоняющий проход после обрыва или возвращения ---------- */
  function catchUp(reason) {
    if (!me()) return;
    counters.catchups++;
    try {
      W.gData?.invalidate?.('*', 'user');
    } catch {
      /* кэш необязателен */
    }
    const since = Date.now() - lastSyncAt;
    if (since > 5000) call('refreshAll'); // заново: желания, предложения, сделки, уведомления
    call('dmRefreshBadgeV237');
    const chat = el('chatMessages')?.dataset.offerId;
    if (chat) call('loadMessages', chat);
    const dm = el('directMessagesV237')?.dataset.chatId;
    if (dm && overlayOpen()) call('loadDirectMessagesV237', dm, true);
    statesSoon();
    emit('catchup', { reason });
  }
  function flushDirty() {
    if (!dirty.size || hidden()) return;
    const work = new Set(dirty);
    dirty.clear();
    if (work.has('notifications')) notices();
    if (work.has('direct')) direct(el('directMessagesV237')?.dataset.chatId || null);
    if (work.has('chat')) {
      const chat = el('chatMessages')?.dataset.offerId;
      if (chat) offerChat(chat);
    }
    if (work.has('wish')) {
      const id = openWish();
      if (id) redrawWish(id);
    }
  }

  /* ---------- Канал ---------- */
  /* Аудит, п. 148 (164.3.39): без подписок «на всё». Сообщения — по своим предложениям, предложения — по своим
     желаниям и своим id продавца, личные сообщения — по своим чатам. Списки id берутся одним запросом при подключении
     и пополняются событиями (новое желание, предложение, чат) — тогда канал пересобирается с задержкой. */
  let topicFails = 0;
  const topicOn = () => topicFails < 2 && !!W.gimmiV156?.flags?.has?.('live_topic');
  const FULL = { offers: SHAPES.offers.join(','), deals: SHAPES.deals.join(','), requests: '*' };
  const incoming = new Map();
  function told({ payload: p } = {}) {
    if (!p?.row?.id) return;
    if (!FULL[p.table]) return handle(p.table, { type: p.type, new: p.row, commit_timestamp: p.at });
    const key = p.table + p.row.id,
      type = incoming.get(key) === 'INSERT' ? 'INSERT' : p.type,
      uid = channelUid;
    incoming.set(key, type);
    later(key, 200, async () => {
      incoming.delete(key);
      const { data, error } = await client().from(p.table).select(FULL[p.table]).eq('id', p.row.id).maybeSingle();
      if (error) gimmiCore.report('live_row', 'live-v151', error);
      if (data && uid === channelUid) handle(p.table, { type, new: data, commit_timestamp: p.at });
    });
  }
  const CHUNK = 100,
    LIMIT = 500; // фильтр in. принимает до 100 значений; на канал — до 5 частей
  const scope = { req: new Set(), offer: new Set(), chat: new Set(), uid: null, at: 0 };
  const chunks = set => {
    const all = [...set].slice(0, LIMIT),
      out = [];
    for (let i = 0; i < all.length; i += CHUNK) out.push(all.slice(i, i + CHUNK));
    return out;
  };
  const UUID = /^[0-9a-f-]{36}$/i;
  async function loadScope(uid) {
    /* Переподключения после обрыва не перечитывают списки чаще раза в 5 минут: новые id всё равно добавляют события. */
    if (scope.uid === uid && Date.now() - scope.at < 300000) return;
    const d = client();
    scope.uid = uid;
    scope.at = Date.now();
    scope.req.clear();
    scope.offer.clear();
    scope.chat.clear();
    if (!d?.from) return;
    /* Запрос строится внутри try: сбой списка не мешает подключиться с фильтрами по своему id. */
    const take = async (table, set, f) => {
      try {
        const { data, error } = await f(d.from(table).select('id'))
          .order(table === 'hochu_direct_chats_v237' ? 'last_message_at' : 'created_at', {
            ascending: false,
            nullsFirst: false
          })
          .limit(LIMIT);
        if (!error && Array.isArray(data)) for (const r of data) if (UUID.test(String(r.id || ''))) set.add(r.id);
      } catch (e) {
        gimmiCore.report('live_scope', 'live-v151', e);
      }
    };
    /* 164.3.66 (п. 114): списки id — одним вызовом; если его нет или он не ответил — прежними запросами. */
    if (d.rpc) {
      const { data, error } = await d.rpc('gimmi_live_scope');
      if (!error && data?.req) {
        for (const kind of ['req', 'offer', 'chat']) for (const id of data[kind] || []) if (UUID.test(id)) scope[kind].add(id);
        return;
      }
    }
    await take('requests', scope.req, q => q.eq('buyer_id', uid));
    await Promise.all([
      take('offers', scope.offer, q => q.eq('seller_id', uid)),
      scope.req.size && take('offers', scope.offer, q => q.in('request_id', [...scope.req].slice(0, 200))),
      take('hochu_direct_chats_v237', scope.chat, q => q)
    ]);
  }
  /* Новое желание, предложение или чат — пополнить список и пересобрать канал (раз в 1,5 с). */
  function widen(kind, id) {
    if (!UUID.test(String(id || '')) || scope[kind].has(id)) return;
    /* п. 816: новое — в начало: на канал уходят первые 500 */
    const old = [...scope[kind]];
    scope[kind].clear();
    for (const x of [id, ...old]) scope[kind].add(x);
    later('rebind', 1500, () => {
      if (!byTopic && channel && me() === channelUid) rebind();
    });
  }
  function bindings(ch, uid) {
    if (byTopic) return ch.on('broadcast', { event: 'row' }, told);
    const on = (table, events, filter) => {
      for (const event of events.split(' '))
        ch.on('postgres_changes', { event, schema: 'public', table, filter }, payload => handle(table, payload));
    };
    const ins = (table, col, set) => {
      for (const part of chunks(set))
        on(table, table === 'offers' ? 'INSERT UPDATE' : 'INSERT', col + '=in.(' + part.join(',') + ')');
    };
    ins('messages', 'offer_id', scope.offer);
    ins('offers', 'request_id', scope.req);
    ins('hochu_direct_messages_v237', 'chat_id', scope.chat);
    const IU = 'INSERT UPDATE';
    on('offers', IU, 'seller_id=eq.' + uid);
    on('notifications', IU, 'recipient_id=eq.' + uid);
    on('deals', IU, 'buyer_id=eq.' + uid);
    on('deals', IU, 'seller_id=eq.' + uid);
    on('requests', IU, 'buyer_id=eq.' + uid);
    on('hochu_direct_chats_v237', 'INSERT', 'user_low=eq.' + uid);
    on('hochu_direct_chats_v237', 'INSERT', 'user_high=eq.' + uid);
    return ch;
  }
  /* Пересборка канала с новыми фильтрами; события, пришедшие в паузе, догоняются бейджем и открытыми чатами. */
  function rebind() {
    const uid = channelUid,
      keep = lostAt;
    stop(true);
    channelUid = uid;
    lostAt = keep;
    rebinding = true;
    open();
  }
  function start() {
    clearTimeout(startTimer);
    startTimer = null;
    const d = client(),
      uid = me();
    if (!d || typeof d.channel !== 'function' || !uid) {
      setState('offline');
      return;
    }
    if (channelUid === uid && (channel || api.state === 'connecting')) return;
    stop(true);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setState('offline');
      return;
    }
    channelUid = uid;
    setState('connecting');
    const token = ++loads;
    /* переключатели не ответили за 4 с — подключаемся прежним способом */
    Promise.race([W.gimmiV156?.loadFlags?.(), new Promise(done => W.gimmiV156?.loadFlags ? setTimeout(done, 4000) : done())])
      .then(() => {
        byTopic = topicOn();
        return byTopic ? d.realtime.setAuth() : loadScope(uid);
      })
      .catch(e => gimmiCore.report('live_scope', 'live-v151', e))
      .then(() => {
        if (token === loads && channelUid === uid && !channel) open();
      });
  }
  function open() {
    const d = client(),
      uid = channelUid;
    if (!d || !uid) return;
    channelUid = uid;
    const mine = ++seq;
    setState('connecting');
    let ch;
    try {
      ch = bindings(byTopic ? d.channel('user:' + uid, { config: { private: true } }) : d.channel('gimmi-live-v151-' + uid + '-' + mine), uid);
    } catch {
      channel = null;
      setState('offline');
      schedule();
      return;
    }
    channel = ch;
    ch.subscribe(status => {
      if (channel !== ch || mine !== seq) return;
      if (status === 'SUBSCRIBED') {
        counters.subscribed++;
        attempts = topicFails = 0;
        clearTimeout(retryTimer);
        retryTimer = null;
        const was = lostAt;
        lostAt = 0;
        setState('live');
        if (rebinding) {
          rebinding = false;
          call('dmRefreshBadgeV237');
          const chat = el('chatMessages')?.dataset.offerId;
          if (chat) offerChat(chat);
        }
        /* Первое подключение сразу после загрузки страницы ничего не пропустило; после обрыва — один догоняющий проход. */
        if (was || (everLive === false && Date.now() - lastSyncAt > 20000)) catchUp(was ? 'reconnect' : 'late-start');
        everLive = true;
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (byTopic && status !== 'CLOSED' && navigator.onLine !== false) topicFails++;
        if (!lostAt) lostAt = Date.now();
        setState(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'connecting');
        schedule();
      }
    });
  }
  /* Переподключение: 2, 4, 8 … 60 с. Если библиотека сама восстановит канал раньше — таймер снимается на SUBSCRIBED. */
  function schedule(delay) {
    if (retryTimer) return;
    const wait = delay ?? Math.min(60000, 2000 * 2 ** Math.min(attempts, 5));
    attempts++;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (api.state === 'live' || !me()) return;
      counters.reconnects++;
      const keepLost = lostAt;
      stop(true);
      lostAt = keepLost || Date.now();
      start();
    }, wait);
  }
  function stop(quiet) {
    const d = client(),
      ch = channel;
    channel = null;
    channelUid = null;
    loads++;
    if (ch && d?.removeChannel) {
      try {
        void Promise.resolve(d.removeChannel(ch)).catch(() => {});
      } catch {
        /* уже закрыт */
      }
    }
    if (!quiet) {
      dropWish();
      clearTimeout(retryTimer);
      retryTimer = null;
      attempts = 0;
      lostAt = 0;
      everLive = false;
      dirty.clear();
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      incoming.clear();
    }
    setState('offline');
  }

  /* ---------- Открытое чужое желание ---------- */
  function watchWish(id) {
    const d = client(),
      uid = me();
    if (!d || !uid || !id || id === wishId) return;
    const own = (arr('requests') || []).find(r => r.id === id)?.buyer_id === uid;
    dropWish();
    if (own) return; // своё желание уже приходит по buyer_id
    wishId = id;
    try {
      wishChannel = d
        .channel('gimmi-live-wish-v151-' + id + '-' + ++wishSeq)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'requests', filter: 'id=eq.' + id },
          payload => {
            if (channelUid === me()) handle('requests', payload);
          }
        )
        .subscribe();
    } catch {
      wishChannel = null;
    }
  }
  function dropWish() {
    const d = client(),
      ch = wishChannel;
    wishChannel = null;
    wishId = null;
    if (ch && d?.removeChannel) {
      try {
        void Promise.resolve(d.removeChannel(ch)).catch(() => {});
      } catch {
        /* уже закрыт */
      }
    }
  }

  /* ---------- Подключение к сайту ---------- */
  function wire() {
    /* ГИММИ 159 (AUDIT-023): подписчики хуков вместо обёрток refreshAll и showRequest. */
    if (!wire.hooked) {
      wire.hooked = true;
      gimmiCore.hooks.on(
        'refresh:done',
        () => {
          lastSyncAt = Date.now();
        },
        { order: 190, module: 'live-v151' }
      );
      gimmiCore.hooks.on(
        'request:shown',
        ({ id }) => {
          if (me()) watchWish(String(id || ''));
        },
        { order: 210, module: 'live-v151' }
      );
    }
    const overlay = el('overlay');
    if (overlay && typeof MutationObserver === 'function')
      new MutationObserver(() => {
        if (!overlay.classList.contains('show') && wishChannel) dropWish();
      }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    /* Смена аккаунта всегда запускает полную загрузку (handleAuthV29 → refreshAll): первое подключение её не повторяет. */
    document.addEventListener('gimmi:account', () => {
      stop();
      lastSyncAt = Date.now();
      if (me()) {
        clearTimeout(startTimer);
        startTimer = setTimeout(start, 50);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!hidden()) {
        flushDirty();
        if (me() && !channel) start();
      }
    });
    W.addEventListener('offline', () => {
      if (channel) {
        if (!lostAt) lostAt = Date.now();
        setState('offline');
      }
    });
    W.addEventListener('online', () => {
      if (me() && api.state !== 'live') {
        clearTimeout(retryTimer);
        retryTimer = null;
        attempts = 0;
        const keep = lostAt || Date.now();
        stop(true);
        lostAt = keep;
        start();
      }
    });
    W.addEventListener('pagehide', () => {
      stop();
    });
    W.addEventListener('pageshow', event => {
      if (event.persisted && me()) {
        lastSyncAt = 0;
        start();
      }
    });
    if (me()) {
      lastSyncAt = Date.now();
      start();
    }
  }
  api._test = {
    handle,
    catchUp,
    start,
    stop,
    watchWish,
    dropWish,
    flushDirty,
    seen,
    dirty,
    scope,
    get lastSyncAt() {
      return lastSyncAt;
    },
    set lastSyncAt(v) {
      lastSyncAt = v;
    }
  };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire, { once: true });
    else wire();
  }
})();
