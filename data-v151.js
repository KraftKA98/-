/* ГИММИ 151 (CL-051, CL-052): единый слой работы с данными.
   • gData.query(key, loader, {ttl, scope:'user'|'public', tags:[], swr}) — кэш с коротким сроком жизни, объединение одинаковых
     одновременных запросов, повтор при временных сбоях. Ключ личных данных включает id пользователя.
   • gData.invalidate(tagOrPrefix) — сбросить записи по тегу (имя таблицы, 'requests', 'offers'…) или по началу ключа; '*' — всё.
   • gData.clear() — полная очистка (смена аккаунта, выход). gData.stats() — счётчики для проверки.
   • Клиент Supabase оборачивается в момент создания (window.supabase.createClient):
     – db.rpc для белого списка ЧИТАЮЩИХ функций (все STABLE в снимке схемы v150.1 — Postgres не даёт им ничего менять)
       кэшируется на несколько секунд и схлопывает одинаковые одновременные вызовы;
     – любой изменяющий вызов (insert/update/delete/upsert через db.from, любая функция вне белого списка) сбрасывает кэш
       затронутых тегов до и после ответа;
     – чтения (GET/HEAD и функции из белого списка) повторяются при сетевой ошибке, 5xx и 429 с экспоненциальной паузой;
       изменяющие вызовы и ответы 4xx не повторяются (кроме одного повтора после взаимной блокировки, 40P01).
   • pollGateV151(name, normalMs, liveMs) / pollIntervalV151(normalMs, liveMs) — общий помощник для резервных опросов:
     пока Realtime в состоянии live (window.gimmiLiveV151.state), интервалы удлиняются; иначе — прежние.
   • При смене аккаунта кэш очищается полностью; при выходе удаляются служебные «адреса возврата» после входа
     (токен авторизации удаляет сам supabase-js). Черновики и другие данные пользователя на устройстве не удаляются. */
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : globalThis;
  if (W.gData && W.gData.version === 151) return;

  const now = () => Date.now();
  const uidNow = () => { try { return (typeof user !== 'undefined' && user && user.id) || null; } catch { return null; } };

  /* ---------- Белый список читающих функций: имя → срок жизни и теги (таблицы, от которых зависит ответ).
     ttl: 0 — ответ не хранится, но одинаковые одновременные вызовы схлопываются, временные сбои повторяются. ---------- */
  const READ_RPC = {
    gimmi_catalog_v152: { ttl: 8000, tags: ['requests', 'offers', 'catalog'] },
    hochu_is_admin: { ttl: 60000, tags: ['roles'] },
    hochu_is_owner_v11: { ttl: 60000, tags: ['roles'] },
    hochu_direct_inbox_v237: { ttl: 5000, tags: ['hochu_direct_messages_v237', 'hochu_direct_chats_v237', 'direct'] },
    /* Статусы сделок меняет и другая сторона (этапы сделки не приходят через Realtime): только схлопывание одновременных вызовов, без хранения. */
    /* п. 114: снимок аккаунта для общего обновления — всегда свежий. */
    gimmi_account_snapshot: { ttl: 0, tags: ['offers', 'deals', 'requests', 'notifications', 'states'] },
    gimi_states_v121: { ttl: 0, tags: ['offers', 'deals', 'requests', 'messages', 'states'] },
    hochu_questions_v249: { ttl: 8000, tags: ['questions', 'requests'] },
    hochu_auction_feed_v245: { ttl: 5000, tags: ['offers', 'requests', 'auction'] },
    hochu_my_auctions_v245: { ttl: 8000, tags: ['offers', 'requests', 'auction'] },
    hochu_saved_sellers_v247: { ttl: 15000, tags: ['saved_sellers'] },
    hochu_crowd_deal_status_v213: { ttl: 0, tags: ['crowd'] },
    hochu_matching_requests_v9: { ttl: 15000, tags: ['requests', 'subscriptions'] },
    hochu_seller_reputation_v18: { ttl: 30000, tags: ['seller_reviews', 'deals'] },
    gimi_verified_sellers_v140: { ttl: 60000, tags: ['verification'] },
    gimmi_seller_status: { ttl: 60000, tags: ['verification'] },
    gimi_same_counts_v108: { ttl: 15000, tags: ['requests', 'same'] },
    gimi_wish_views_v143: { ttl: 15000, tags: ['views'] },
    gimi_catalog_v138: { ttl: 10000, tags: ['requests', 'offers', 'catalog'] },
    gimi_trust_stats_v142: { ttl: 60000, tags: ['stats'] },
    gimi_photo_marks_v147: { ttl: 60000, tags: ['offer_images', 'photos'] },
    gimi_corp_settings_v145: { ttl: 15000, tags: ['corp'] },
    gimi_corp_list_v145: { ttl: 15000, tags: ['corp'] },
    gimi_corp_feed_v145: { ttl: 15000, tags: ['corp', 'requests'] },
    gimi_request_outcomes_v117: { ttl: 15000, tags: ['requests', 'outcomes'] },
    hochu_verification_history_v182: { ttl: 30000, tags: ['verification'] },
    /* CL2-FIX-08: читающие функции (STABLE в базе), добавленные после v151. */
    gimmi_flags_v156: { ttl: 300000, tags: ['flags'] },
    gimmi_maintenance_status: { ttl: 0, tags: ['maintenance'] },
    gimmi_hidden: { ttl: 0, tags: ['hidden'] }, // п. 714: скрытые группы и встречи
    gimmi_account_state: { ttl: 0, tags: ['roles'] }, // новый аудит, п. 420: состояние своего аккаунта
    /* ГИММИ 158 (AUDIT-025): проверка согласий только читает (STABLE) — без кэша, но и без сброса чужого кэша. */
    gimmi_consent_status_v157: { ttl: 0, tags: ['consent'] },
    /* ГИММИ 158 (AUDIT-037): список переписок — собеседник и последняя реплика. */
    gimmi_offer_threads_v158: { ttl: 5000, tags: ['messages', 'offers'] },
    gimmi_person_v157: { ttl: 30000, tags: ['seller_reviews', 'deals'] }, // PERF-007: без записи здесь чтение сбрасывало весь личный кэш
    gimmi_chat_closed: { ttl: 0, tags: ['states'] },
    gimmi_public_profile_v157: { ttl: 30000, tags: ['seller_reviews', 'deals'] },
    gimmi_buyer_badges_v156: { ttl: 30000, tags: ['deals', 'seller_reviews'] },
    gimmi_buyer_card: { ttl: 30000, tags: ['deals', 'seller_reviews'] }, // аудит 116, п. 644: без записи здесь чтение сбрасывало весь личный кэш
    gimi_budget_hint_v143: { ttl: 30000, tags: ['offers', 'requests'] },
    gimi_mfa_status_v144: { ttl: 0, tags: ['mfa'] },
    gimmi_demand_overview_v151: { ttl: 0, tags: ['demand'] },
    gimmi_biz_stock_hint_v151: { ttl: 0, tags: ['biz'] }
  };
  const STABLE_RPC = Object.freeze(Object.keys(READ_RPC));
  /* ГИММИ 158 (AUDIT-025): чтения карточки желания. В базе они VOLATILE только из-за служебного кэша на сервере
     (доверие, время ответа) — данных пользователя не меняют. Отдельный список: тест infra_v151 сверяет READ_RPC
     со STABLE-функциями, а этот — с перечнем в тесте. Раньше ответ insight сбрасывал весь личный кэш,
     и доверие, «проверенные» и время ответа запрашивались по второму разу. */
  const READ_RPC_SIDE = {
    gimmi_wish_insight_v151: { ttl: 15000, tags: ['requests', 'offers', 'views', 'insight'] },
    gimmi_trust_many_v151: { ttl: 60000, tags: ['trust', 'deals', 'seller_reviews'] },
    gimmi_response_time_v156: { ttl: 60000, tags: ['messages', 'response'] },
    hochu_auction_state_v244: { ttl: 5000, tags: ['offers', 'requests', 'auction'] }
  };
  Object.assign(READ_RPC, READ_RPC_SIDE);
  /* ГИММИ 157.5 (CL2-PERF-04): действия функций с p_action, которые только читают. Одинаковые одновременные вызовы
     идут одним запросом, ответ живёт 3 с. Любое другое действие этих функций — запись и сбрасывает личный кэш. */
  const READ_ACTIONS = {
    hochu_workspace_v25: new Set(['hidden_list', 'block_list', 'preferences_get', 'floor_get', 'templates_get', 'stats', 'trust']),
    hochu_social_v27: new Set(['settings', 'plans', 'drafts', 'business_shops', 'team_get', 'team_invitations', 'storefront_get', 'rules_get', 'shop_requests', 'tasks']),
    hochu_tools_v41: new Set(['presence_settings']),
    gimmi_safety_v151: new Set(['mine', 'chat_rules']),
    /* ГИММИ 158 (AUDIT-025): прошлые исходы продавцов в карточке желания запрашивали два слоя подряд. */
    hochu_outcomes_v33: new Set(['prior', 'actions']), // PERF-007: «Нужно сделать» спрашивали дважды подряд
    hochu_attention_calls_v53: new Set(['list']),
    hochu_growth_v26: new Set(['buyer_reputation']),
    gimmi_stars_v151: new Set(['for_requests']),
    gimmi_choice_reason_v156: new Set(['seller']),
    gimmi_tariffs: new Set(['page'])
  };
  /* Свежесть важнее: схлопываются только одновременные вызовы, ответ не хранится — дело могли закрыть с другого устройства. */
  const READ_FRESH = new Set(['hochu_outcomes_v33:actions', 'hochu_attention_calls_v53:list', 'gimmi_stars_v151:for_requests']);
  const readAction = (name, action) => !!(action && Object.prototype.hasOwnProperty.call(READ_ACTIONS, name) && READ_ACTIONS[name].has(action));
  /* Изменение таблицы затрагивает и производные теги. */
  const TABLE_TAGS = {
    offers: ['offers', 'states', 'auction', 'catalog'], deals: ['deals', 'states', 'seller_reviews'], requests: ['requests', 'states', 'catalog', 'auction', 'same'],
    messages: ['messages', 'states'], offer_images: ['offer_images', 'photos'], seller_reviews: ['seller_reviews'],
    notifications: ['notifications'], hochu_direct_messages_v237: ['direct'], hochu_direct_chats_v237: ['direct'],
    /* ГИММИ 158: подписки продавца меняют подборку «Подходящие желания» (hochu_matching_requests_v9, метка subscriptions). */
    seller_subscriptions: ['seller_subscriptions', 'subscriptions']
  };
  /* Действия функций с параметром p_action, которые по смыслу только читают или отмечают присутствие: кэш не сбрасывают. */
  const QUIET_ACTIONS = new Set(['heartbeat', 'presence', 'get', 'list', 'load', 'state', 'status', 'meta', 'feed', 'stats', 'summary', 'mine', 'poll', 'sync', 'history',
    'favorites', 'hidden_list', 'block_list', 'inbox', 'capabilities', 'sample', 'actions', 'quota', 'activity',
    'older', 'limits', 'chat_flags', 'chat_meta', 'voice_meta']);
  const QUIET_READ_V158 = /^(?:[a-z_]+_get|get_[a-z_]+|prior|suggest|buyer_reputation|seller_reputation|list_[a-z_]+|[a-z_]+_list|check|lookup|preview|count|counts)$/;
  const QUIET_SEEN_V158 = { hochu_social_v27: ['social', 'history'], hochu_outcomes_v33: ['views'] };
  /* Функции, чей побочный эффект не касается кэшируемых данных: часы сервера, звонки, просмотры, диагностика. */
  const QUIET_RPC = { hochu_request_clock_v248: [], hochu_calls_v38: ['calls'], gimi_wish_view_v143: ['views'], gimi_launch_v62: [], gimmi_home_bootstrap_v156: [],
    /* CL2-FIX-08: учёт визита и UTM-метки не меняют кэшируемые данные — общий кэш не сбрасывается. */
    gimmi_visit_v156: [], gimmi_utm_attach_v156: [], gimmi_analytics_revoke: [],
    /* ГИММИ 158 (AUDIT-025): учёт просмотра желания продавцом и показа магазинов не меняет кэшируемые данные. */
    gimmi_wish_track_v151: ['views'], gimi_shops_for_v148: ['shops'],
    /* Пакетный учёт показов карточек в ленте — тоже только просмотры (раньше сбрасывал весь кэш посреди открытия карточки). */
    gimmi_wish_track_many_v151: ['views'],
    /* 164.3.22: отметка дня посещения (повторные визиты, п. 276) — служебная запись, кэш не сбрасывает. */
    gimmi_session: [],
    /* 164.3.76: суммы шагов за день (п. 272). */
    gimmi_step: [],
    /* 164.3.79: приглашение продавца (п. 256) меняет только строку «Приглашений отправлено…» у автора. */
    gimmi_invite: ['views'], gimmi_invite_open: [],
    /* 164.3.68: замер скорости у гостя (каждое седьмое открытие) — раньше при сворачивании вкладки сбрасывал кэш и стартовую копию. */
    gimmi_vitals: [] };

  /* ---------- Кэш ---------- */
  const entries = new Map();   // полный ключ → { value, until, staleUntil, tags:Set }
  const flights = new Map();   // полный ключ → { promise, gen, stale }
  let gen = 0;
  const counters = { hits: 0, misses: 0, coalesced: 0, stored: 0, invalidated: 0, retries: 0, errors: 0, clears: 0, rpcCached: 0, rpcPassed: 0, writes: 0, purgedKeys: 0, batches: 0, batched: 0 };
  const scopeKey = (key, scope, uid) => (scope === 'public' ? 'p|' : 'u|' + (uid || 'guest') + '|') + key;
  const plainKey = full => full.slice(full.startsWith('p|') ? 2 : full.indexOf('|', 2) + 1);
  function cloneData(value) {
    if (value === null || typeof value !== 'object') return value;
    try { return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)); } catch { return value; }
  }
  /* Ответ supabase-js { data, error, count, status }: копируем только данные, чтобы правки массива у одного потребителя не задели другого. */
  function cloneResult(value) {
    if (value && typeof value === 'object' && !Array.isArray(value) && 'data' in value && 'error' in value) return { ...value, data: cloneData(value.data) };
    return cloneData(value);
  }
  const failed = value => !!(value && typeof value === 'object' && !Array.isArray(value) && 'error' in value && value.error);

  /* ---------- Ошибки ---------- */
  const errorListeners = new Set();
  function classify(error, status) {
    const s = Number(status ?? error?.status ?? 0) || 0, code = String(error?.code || ''), text = String(error?.message || error || '');
    if (error?.hint === 'maintenance') return {kind:'maintenance',retry:false,status:s};
    if (error?.name === 'TimeoutError') return {kind:'timeout',retry:true,status:s};
    if (error?.name === 'AbortError') return { kind: 'abort', retry: false, status: s };
    if (s === 429) return { kind: 'rate', retry: true, status: s };
    if (s >= 500 && s !== 501) return { kind: 'server', retry: true, status: s };
    if (!s && (error instanceof TypeError || /Failed to fetch|NetworkError|Load failed|network|fetch failed|ECONNRESET|timed? ?out/i.test(text)) && !code) return { kind: 'network', retry: true, status: 0 };
    if (s === 401 || code === 'PGRST301') return { kind: 'auth', retry: false, status: s };
    if (s === 403 || code === '42501') return { kind: 'forbidden', retry: false, status: s };
    return { kind: s ? 'client' : 'unknown', retry: false, status: s };
  }
  function reportError(info) {
    counters.errors++;
    for (const fn of errorListeners) { try { fn(info); } catch { /* слушатель не должен ломать загрузку */ } }
    try { document.dispatchEvent(new CustomEvent('gimmi:data-error', { detail: info })); } catch { /* вне браузера */ }
  }
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const backoff = (attempt, base, max) => Math.min(max, base * 2 ** attempt) + Math.floor(Math.random() * base / 2);
  const online = () => { try { return navigator.onLine !== false; } catch { return true; } };
  /* Повтор загрузчика: результат { error } или исключение — повторяем только временные сбои. */
  async function withRetry(loader, { retries = 2, base = 400, max = 4000, signal } = {}) {
    for (let attempt = 0; ; attempt++) {
      let result, thrown = null;
      try { result = await loader(); } catch (error) { thrown = error; }
      const problem = thrown || (failed(result) ? result.error : null);
      if (!problem) return result;
      const info = classify(problem, thrown ? thrown.status : result.status);
      if (!info.retry || attempt >= retries || !online() || signal?.aborted) {
        if (info.kind !== 'abort') reportError({ kind: info.kind, status: info.status, code: String(problem?.code || '') });
        if (thrown) throw thrown; return result;
      }
      counters.retries++;
      await sleep(backoff(attempt, base, max));
    }
  }

  async function query(key, loader, options = {}) {
    const scope = options.scope === 'public' ? 'public' : 'user', uid = uidNow();
    const full = scopeKey(String(key), scope, uid), ttl = Math.max(0, Number(options.ttl ?? 15000)), tags = new Set(options.tags || []);
    const hit = entries.get(full), t = now();
    if (!options.force && hit) {
      if (hit.until > t) { counters.hits++; return cloneResult(hit.value); }
      /* Устаревшее, но ещё допустимое значение отдаём сразу и обновляем в фоне. */
      if (hit.staleUntil > t) { counters.hits++; if (!flights.has(full)) void run(); return cloneResult(hit.value); }
    }
    const flight = flights.get(full);
    if (flight && flight.gen === gen && !flight.stale && !options.force) { counters.coalesced++; return flight.promise.then(cloneResult); }
    counters.misses++;
    return run().then(cloneResult);
    function run() {
      const mine = { gen, stale: false, promise: null };
      mine.promise = (options.retry === false ? Promise.resolve().then(loader) : withRetry(loader, options))
        .then(value => {
          if (ttl > 0 && mine.gen === gen && !mine.stale && !failed(value)) {
            // Bound memory on long-running tabs with many search/filter combinations.
            if(entries.size>=200){
              const time=now();
              for(const [key,entry] of entries)if(Math.max(entry.until,entry.staleUntil)<=time)entries.delete(key);
              if(entries.size>=200)entries.delete(entries.keys().next().value);
            }
            entries.set(full, { value, until: now() + ttl, staleUntil: options.swr ? now() + ttl + Number(options.swr) : 0, tags });
            counters.stored++;
          }
          return value;
        })
        .finally(() => { if (flights.get(full) === mine) flights.delete(full); });
      mine.tags = tags;
      flights.set(full, mine);
      return mine.promise;
    }
  }

  /* tag — тег записи или начало ключа; '*' — всё; второй аргумент: 'user' | 'public' | undefined (оба). */
  function invalidate(tag, scope) {
    let count = 0;
    const match = (full, set) => {
      if (scope === 'user' && full.startsWith('p|')) return false;
      if (scope === 'public' && !full.startsWith('p|')) return false;
      return tag === '*' || set?.has(tag) || plainKey(full).startsWith(String(tag));
    };
    for (const [full, entry] of entries) if (match(full, entry.tags)) { entries.delete(full); count++; }
    for (const [full, flight] of flights) if (match(full, flight.tags)) { flight.stale = true; flights.delete(full); }
    counters.invalidated += count;
    return count;
  }
  function invalidateMany(tags) { let n = 0; for (const tag of new Set(tags)) n += invalidate(tag); return n; }
  function clear(reason) {
    gen++; entries.clear(); flights.clear(); primedRpc.clear(); counters.clears++;
    try { document.dispatchEvent(new CustomEvent('gimmi:data-clear', { detail: { reason: reason || '' } })); } catch { /* вне браузера */ }
  }

  /* ---------- Служебные ключи хранилища: удаляются при выходе ----------
     Удаляются только «адреса возврата» после входа (куда вернуть человека): следующему, кто войдёт на этом устройстве,
     они не нужны. Черновики, локальное избранное, согласия, очередь загрузки фото и прочие данные пользователя
     НЕ удаляются: они привязаны к его id и чужому аккаунту не показываются, а удаление стёрло бы его работу. */
  const PERSONAL_KEYS = ['gimi_offer_return_v115', 'gimi_contact_return_v122', 'gimi_ideas_return_v126', 'gimi_meet_return_v106', 'gimi_same_return_v108', 'gimi-seller-pick-v164'];
  function purgeStorage() {
    let removed = 0;
    for (const store of [W.localStorage, W.sessionStorage]) {
      try {
        if (!store) continue;
        for (const key of PERSONAL_KEYS) if (store.getItem(key) !== null) { store.removeItem(key); removed++; }
      } catch { /* хранилище недоступно */ }
    }
    counters.purgedKeys += removed;
    return removed;
  }

  /* ---------- Обёртка клиента Supabase ---------- */
  function stable(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
  }
  function parseBody(init) { try { return typeof init?.body === 'string' ? JSON.parse(init.body) : null; } catch { return null; } }
  /* ГИММИ 156: изменение данных делает сохранённые стартовые данные главной устаревшими. */
  function dropBoot() { try { W.homeBootV156?.forget(); } catch { /* стартовые данные просто не используются */ } }
  /* п. 114: готовый ответ для следующего вызова функции без аргументов (данные уже пришли в составе другого ответа).
     Выдаётся один раз, тому же аккаунту, не позже 10 с и только если с тех пор ничего не меняли. */
  const primedRpc = new Map();
  let lastWriteAt = 0, loud = 0;   // когда данные меняли с этого устройства в последний раз; сколько раз
  const wrote = () => { lastWriteAt = now(); loud++; dropBoot(); primedRpc.clear(); };
  function prime(fn, data) { primedRpc.set(fn, { data, uid: uidNow(), at: now() }); }
  function takePrimed(fn, args) {
    const hit = primedRpc.get(fn);
    if (!hit || (args && Object.keys(args).length)) return null;
    primedRpc.delete(fn);
    return hit.uid === uidNow() && now() - hit.at < 10000 ? hit : null;
  }
  function afterWrite(isRpc, name, init) {
    if (!isRpc) { wrote(); return invalidateMany(TABLE_TAGS[name] || [name]); }
    if (QUIET_RPC[name]) return invalidateMany(QUIET_RPC[name]);
    const body = parseBody(init), action = String(body?.p_action || '');
    if (action && QUIET_ACTIONS.has(action)) return 0;
    /* ГИММИ 158 (AUDIT-025): «желание просмотрено» (история соцраздела, просмотры продавцов) не меняет кэшируемые данные. */
    if (action === 'seen' && QUIET_SEEN_V158[name]) return invalidateMany(QUIET_SEEN_V158[name]);
    /* ГИММИ 158 (AUDIT-024): чтения при открытии карточки (…_get, prior, suggest, buyer_reputation) не сбрасывают личный кэш. */
    if (action && QUIET_READ_V158.test(action)) return 0;
    if (readAction(name, action)) return 0;
    if (name === 'gimmi_wish_decline_v151' && !body?.p_reason) return 0; // PERF-007: без причины — только чтение отметки
    wrote();
    return invalidate('*', 'user') + invalidateMany(['requests', 'offers', 'catalog', 'auction']);   // неизвестный побочный эффект: весь личный кэш
  }
  /* ---------- Общий запрос для мелких чтений (164.3.66, аудит п. 114) ----------
     Вызовы функций из перечня, ушедшие почти одновременно (BATCH_MS), складываются в один запрос gimmi_batch: у вошедшего
     карточка желания делала 25–29 отдельных запросов, и каждый новый адрес браузер ещё и согласует с сервером (CORS).
     Функции вызываются на сервере от имени того же человека, ответ каждой возвращается её вызову как обычно — кэш, повторы
     и сброс кэша работают по-прежнему. Перечень — тот же, что в функции базы (сверяет тест batch_v164). Если общий запрос
     не удался или действия нет в перечне сервера — вызов уходит отдельно, как раньше. Гостю и одиночным вызовам не нужен. */
  const BATCH_MS = 8, BATCH_MAX = 12;
  const BATCH = {
    hochu_growth_v26: 'buyer_reputation', hochu_trade_v55: 'meta voice_meta', hochu_comfort_v54: 'preferred_get chat_meta', hochu_social_v27: 'seen ad_get settings favorites',
    hochu_outcomes_v33: 'seen watch_get prior actions', hochu_guidance_v32: 'activity', hochu_tools_v41: 'presence heartbeat', hochu_calls_v38: 'inbox history',
    hochu_workspace_v25: 'hidden_list block_list', gimmi_tradein_v157: 'get', gimmi_safety_v151: 'mine chat_rules chat_flags', gimmi_stars_v151: 'for_requests',
    gimmi_choice_reason_v156: 'seller', gimi_offer_updates_v124: 'state', gimi_offer_availability_v119: 'get', gimi_wish_match_v117: 'suggest',
    gimmi_seller_absence: 'offers', gimi_multi_reply_v125: 'limits', hochu_chat_tools_v37: 'older', gimmi_tips: 'list', gimmi_decision: 'state', hochu_crowd_favorites_v45: 'ids',
    gimmi_hidden: '', gimmi_account_state: '', gimmi_buyer_card: '', gimmi_chat_closed: '', gimmi_person_v157: '',
    gimi_states_v121: '', gimmi_live_scope: '', gimmi_flags_v156: '', gimi_mfa_status_v144: '', gimmi_consent_status_v157: '', gimi_corp_settings_v145: '', gimmi_publicity_v157: '', gimmi_offer_threads_v158: '', hochu_direct_inbox_v237: '',
    gimi_corp_list_v145: '', gimi_same_counts_v108: '', gimi_verified_sellers_v140: '', gimmi_seller_status: '', gimi_wish_views_v143: '', gimmi_trust_many_v151: '',
    gimmi_response_time_v156: '', gimmi_public_profile_v157: '', hochu_seller_reputation_v18: '', hochu_auction_state_v244: '', hochu_questions_v249: '',
    gimi_request_outcomes_v117: '', gimmi_wish_insight_v151: '', gimmi_wish_reach: '', gimmi_buyer_badges_v156: '', gimmi_biz_stock_hint_v151: '',
    gimmi_wish_track_v151: '', gimi_shops_for_v148: '', gimi_wish_view_v143: '',
    hochu_attention_calls_v53: 'list', gimi_journey_v59: 'quota', gimi_budget_hint_v143: ''
  };
  /* 164.3.82 (п. 114): второстепенные подписи карточки (просмотры, охват, группы, магазины) ждут попутчиков до LATE_MS:
     уходят вместе с ближайшим обычным чтением, а если его нет — общим запросом между собой. */
  const LATE_MS = 500, LATE = new Set(['gimi_wish_views_v143', 'gimmi_wish_reach', 'gimi_shops_for_v148', 'gimmi_stars_v151', 'hochu_guidance_v32',
    'hochu_attention_calls_v53', 'gimi_journey_v59', 'gimi_budget_hint_v143']);
  let batchOff = false;
  /* Код ошибки базы → статус ответа, как это делает PostgREST. */
  function errorStatus(code) {
    const c = String(code || '');
    if (c === '42501' || c.startsWith('28')) return 403;
    if (c === '23503' || c === '23505') return 409;
    if (c === '42883' || c === '42P01') return 404;
    if (c.startsWith('08') || c.startsWith('53')) return 503;
    return /^(?:40|54|55|57|58|XX)/.test(c) ? 500 : 400;
  }
  const reply = (status, body) => new Response(JSON.stringify(body ?? null), { status, headers: { 'Content-Type': 'application/json' } });
  function batching(inner) {
    const queues = new Map();   // токен → вызовы, ждущие отправки
    const alone = item => inner(item.input, item.init).then(item.resolve, item.reject);
    async function flush(key) {
      const list = queues.get(key);
      queues.delete(key);
      if (!list) return;
      clearTimeout(list.timer);
      const live = list.filter(item => !item.init.signal?.aborted || (item.reject(item.init.signal.reason), false));
      if (live.length < 2 || batchOff) { live.forEach(alone); return; }
      let answers = null;
      try {
        const { signal: _own, ...init } = live[0].init;
        if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(12000);
        const res = await inner(live[0].base + 'gimmi_batch', { ...init, body: JSON.stringify({ p_calls: live.map(item => ({ n: item.name, a: item.args })) }) });
        if (res.status === 404) batchOff = true;       // функции в базе ещё нет — до перезагрузки страницы не пробуем
        answers = res.ok ? await res.json() : null;
      } catch (error) {
        live.forEach(item => item.reject(error));      // сеть: повтор решает withRetry каждого вызова
        return;
      }
      if (!Array.isArray(answers) || answers.length !== live.length) { live.forEach(alone); return; }
      counters.batches++; counters.batched += live.length;
      /* Каждый ответ — отдельной задачей: иначе обработчики всех вызовов слились бы в одну длинную. */
      live.forEach((item, i) => setTimeout(() => {
        const a = answers[i];
        if (a?.e) item.resolve(reply(errorStatus(a.e.code), a.e)); else if (a && 'd' in a) item.resolve(reply(200, a.d)); else alone(item);
      }, 0));
    }
    return function (input, init, name, base) {
      const headers = init?.body && typeof init.body === 'string' ? new Headers(init.headers || {}) : null;
      const token = headers?.get('authorization') || '', args = headers ? parseBody(init) : null;
      const spec = Object.prototype.hasOwnProperty.call(BATCH, name) ? BATCH[name] : null;
      if (spec === null || !args || batchOff || gData.batch === false || W.HOCHU_CONFIG && token === 'Bearer ' + W.HOCHU_CONFIG.supabaseKey || !token || hiddenNow()
        || headers.has('prefer') || /pgrst/.test(headers.get('accept') || '') || (spec && !spec.split(' ').includes(String(args.p_action)))) return inner(input, init);
      return new Promise((resolve, reject) => {
        let list = queues.get(token);
        const late = LATE.has(name), wait = ms => { clearTimeout(list.timer); list.late = late; list.timer = setTimeout(() => void flush(token), ms); };
        if (!list) { queues.set(token, list = []); wait(late ? LATE_MS : BATCH_MS); } else if (list.late && !late) wait(BATCH_MS);
        list.push({ input, init, name, base, args, resolve, reject });
        init.signal?.addEventListener?.('abort', () => reject(init.signal.reason), { once: true });
        if (list.length >= BATCH_MAX) void flush(token);
      });
    };
  }
  /* Новый аудит, п. 487: база остановила одно из двух встречных действий (40P01) — оно целиком отменено, повторяем его один раз. */
  async function again(go) {
    const res = await go();
    if (res.status !== 500 || !(await res.clone().text()).includes('"40P01"')) return res;
    counters.retries++;
    await sleep(100 + Math.random() * 200);
    return go();
  }
  /* Предел ожидания ответа: чтение — 12 с, действие — 20 с (новый аудит, п. 534). По истечении запрос прерывается с ошибкой
     TimeoutError — в любом браузере, а не только там, где есть AbortSignal.any. */
  function capped(go, init, outer, ms) {
    if (typeof AbortController === 'undefined') return go(init);
    const c = new AbortController(), stop = () => c.abort(outer.reason);
    let late = null;
    if (outer) { if (outer.aborted) stop(); else outer.addEventListener('abort', stop, { once: true }); }
    setTimeout(() => { late = Object.assign(Error('Сервер не ответил'), { name: 'TimeoutError' }); c.abort(late); }, ms);
    return go({ ...init, signal: c.signal }).catch(error => { throw late || error; });
  }
  /* п. 534: на нажатие сервер молчит 5 с — «Медленная связь, ждём ответ…» на нажатой кнопке (если действие её заблокировало),
     иначе сообщением. Записи без нажатия перед ними (присутствие, отметки о прочтении) человеку не показываются. */
  const SLOW = 'Медленная связь, ждём ответ…';
  let pressed = null, pressedAt = 0;
  W.document?.addEventListener?.('click', event => { pressed = event.target.closest?.('button'); pressedAt = now(); }, true);
  function slowNote() {
    const button = pressed;
    if (now() - pressedAt > 4000) return null;
    let label = null;
    const timer = setTimeout(() => {
      if (button?.isConnected && button.disabled) { label = button.innerHTML; button.textContent = SLOW; } else W.toast?.(SLOW);
    }, 5000);
    return () => { clearTimeout(timer); if (label !== null && button.textContent === SLOW) button.innerHTML = label; };
  }
  /* Новый аудит, п. 528: сервер отверг ключ входа, хотя сайт считал его свежим (часы устройства отстают). Один раз обновляем
     вход и повторяем тот же запрос с новым ключом: ответ 401 значит, что сервер ничего не выполнил. Обновление — одно на все
     запросы и не чаще раза в минуту; пришёл тот же ключ или отказ — запрос больше не повторяется (круга нет). */
  let renewing = null, renewedAt = 0;
  function renewed(used) {
    if (now() - renewedAt > 60000) {
      renewedAt = now();
      renewing = Promise.resolve().then(() => db.auth.refreshSession()).then(r => r.data?.session?.access_token || '', () => '');
    }
    return renewing.then(token => (token && 'Bearer ' + token !== used ? token : ''));
  }
  /* 164.3.111: последний ответ базы был ошибкой сервера (5xx) — тогда о сбое загрузки говорим «на нашей стороне», а не «дело в связи». */
  let downAt = 0;
  function dataFetch(inner) {
    const send = batching(inner);
    const wrapped = async function (input, init) {
      const url = typeof input === 'string' ? input : String(input?.url || input || '');
      const method = String(init?.method || input?.method || 'GET').toUpperCase();
      const m = url.match(/\/rest\/v1\/(rpc\/)?([A-Za-z0-9_]+)/);
      if (!m) return inner(input, init);
      const isRpc = !!m[1], name = m[2];
      const plain = isRpc && method === 'POST' && url.endsWith('/rpc/' + name), base = plain ? url.slice(0, -name.length) : '';
      const go = init2 => (plain ? send(input, init2, name, base) : inner(input, init2));
      const read = method === 'GET' || method === 'HEAD' || (isRpc && (Object.prototype.hasOwnProperty.call(READ_RPC, name)
        || (Object.prototype.hasOwnProperty.call(READ_ACTIONS, name) && readAction(name, parseBody(init)?.p_action)))); // п. 718: чтение с p_action повторяется, как остальные чтения
      if (isRpc && name === 'gimmi_pure_v153') return inner(input,init);
      const outer = init?.signal || input?.signal;
      const call = async ms => {
        const res = await capped(go, init, outer, ms);
        downAt = res?.status >= 500 ? Date.now() : 0;
        if (res?.status !== 401) return res;
        /* п. 528: только запрос с ключом входа человека (не с общим ключом сайта) */
        const headers = new Headers(init?.headers || {}), used = headers.get('authorization') || '';
        const token = used && used !== 'Bearer ' + W.HOCHU_CONFIG?.supabaseKey ? await renewed(used) : '';
        if (!token) return res;
        headers.set('Authorization', 'Bearer ' + token);
        return capped(go, { ...init, headers }, outer, ms);
      };
      if (!read) {
        counters.writes++;
        const before = loud;
        afterWrite(isRpc, name, init);                 // до ответа: параллельное чтение не возьмёт прежнее значение из кэша
        const noted = loud !== before && slowNote();
        try { return await again(() => call(20000)); }
        catch (error) {
          /* п. 534: ответа нет 20 с — действие получает ошибку и возвращает кнопку. Сам сайт запись не повторяет: сервер мог её выполнить. */
          if (error?.name !== 'TimeoutError') throw error;
          return reply(408, { code: '408', message: 'Ответ не пришёл. Проверь, сохранилось ли, и повтори', details: null, hint: null });
        }
        finally { if (noted) noted(); afterWrite(isRpc, name, init); }      // после ответа: сбросить то, что успели прочитать во время записи
      }
      const response = await withRetry(async () => {
        const res = await call(12000);
        if(res.status>=400)W.measure153?.('APIError',1);
        /* Ответ с временной ошибкой превращаем в «ошибку» для повтора; последний ответ возвращаем как есть. */
        return res && (res.status === 429 || (res.status >= 500 && res.status !== 501)) ? { error: { status: res.status }, status: res.status, res } : { res };
      }, { signal: init?.signal || undefined });
      return response.res;
    };
    wrapped.__gimmiV151 = true;
    return wrapped;
  }
  function attachRpc(client) {
    if (!client || typeof client.rpc !== 'function' || client.rpc.__gimmiV151) return client;
    const baseRpc = client.rpc.bind(client);
    const rpc = function (fn, args, opts) {
      const ready = opts ? null : takePrimed(fn, args);
      if (ready) return Promise.resolve({ data: ready.data, error: null, count: null, status: 200, statusText: 'OK' });
      /* ГИММИ 156: ответ из стартового запроса главной (boot-v156.js), если он есть для этого вызова и аккаунта;
         иначе — обычный вызов. .single() и прочие методы построителя всегда идут обычным вызовом. */
      const primed = !opts && W.homeBootV156 ? W.homeBootV156.claim(fn, args) : null;
      if (primed) {
        let fallback = null;
        const real = () => fallback || (fallback = rpc.__plain(fn, args, opts));
        const settled = primed.then(hit => hit || real(), () => real());
        return new Proxy({}, {
          get(_, prop) {
            if (prop === 'then') return (ok, bad) => settled.then(ok, bad);
            if (prop === 'catch') return bad => settled.catch(bad);
            if (prop === 'finally') return fn2 => settled.finally(fn2);
            const b = baseRpc(fn, args, opts), value = b[prop];
            return typeof value === 'function' ? value.bind(b) : value;
          }
        });
      }
      return rpc.__plain(fn, args, opts);
    };
    rpc.__plain = function (fn, args, opts) {
      const spec = Object.prototype.hasOwnProperty.call(READ_RPC, fn) ? READ_RPC[fn]
        : readAction(fn, args?.p_action) ? { ttl: READ_FRESH.has(fn + ':' + args.p_action) ? 0 : 3000, tags: ['actions', fn + ':' + args.p_action] } : null;
      if (!spec || opts?.head || opts?.count || gData.enabled === false) { counters.rpcPassed++; return baseRpc(fn, args, opts); }
      counters.rpcCached++;
      let builder = null, promise = null;
      const raw = () => builder || (builder = baseRpc(fn, args, opts));
      /* Повтор уже выполняет обёртка fetch, поэтому здесь retry:false. */
      const start = () => promise || (promise = query('rpc:' + fn + ':' + stable(args || {}), () => baseRpc(fn, args, opts), { ttl: spec.ttl, scope: 'user', tags: ['rpc', fn, ...spec.tags], retry: false }));
      return new Proxy({}, {
        get(_, prop) {
          if (prop === 'then') return (ok, bad) => start().then(ok, bad);
          if (prop === 'catch') return bad => start().catch(bad);
          if (prop === 'finally') return fn2 => start().finally(fn2);
          /* .single(), .abortSignal() и прочее — обычный некэшированный вызов. */
          const b = raw(), value = b[prop];
          return typeof value === 'function' ? value.bind(b) : value;
        }
      });
    };
    rpc.__gimmiV151 = true;
    client.rpc = rpc;
    return client;
  }
  function hookSupabase(lib) {
    lib = lib || W.supabase;
    if (!lib || typeof lib.createClient !== 'function' || lib.createClient.__gimmiV151) return false;
    const base = lib.createClient;
    const createClient = function (url, key, options) {
      const o = { ...(options || {}) }; o.global = { ...(o.global || {}) };
      const inner = o.global.fetch || ((...a) => W.fetch(...a));
      o.global.fetch = inner.__gimmiV151 ? inner : dataFetch(inner);
      return attachRpc(base.call(this, url, key, o));
    };
    createClient.__gimmiV151 = true;
    try { lib.createClient = createClient; } catch { return false; }
    return true;
  }

  /* ---------- Резервные опросы ---------- */
  const liveNow = () => { try { return W.gimmiLiveV151?.state === 'live'; } catch { return false; } };
  const hiddenNow = () => { try { return document.visibilityState === 'hidden'; } catch { return false; } };
  function pollIntervalV151(normalMs, liveMs) { return liveNow() ? Math.max(normalMs, liveMs || normalMs) : normalMs; }
  const gates = new Map();
  /* true — пора выполнить опрос. Вызывается внутри существующего setInterval: при live пропускает лишние проходы,
     в скрытой вкладке не пускает (кроме { hidden:'allow' }). Допуск 10% — на неточность таймеров. */
  function pollGateV151(name, normalMs, liveMs, options) {
    if (hiddenNow() && options?.hidden !== 'allow') return false;
    const period = pollIntervalV151(normalMs, liveMs), last = gates.get(name) || 0, t = now();
    if (t - last < period - Math.min(period * 0.1, 5000)) return false;
    gates.set(name, t);
    return true;
  }

  const gData = {
    version: 151, enabled: true,
    query, prime, lastWrite: () => lastWriteAt, lastDown: () => downAt, invalidate, invalidateMany, clear, purgeStorage, classify, withRetry,
    onError(fn) { errorListeners.add(fn); return () => errorListeners.delete(fn); },
    stats() { return { ...counters, entries: entries.size, inflight: flights.size, generation: gen }; },
    keys() { return [...entries.keys()].map(k => k.replace(/^u\|[^|]+\|/, 'u|…|')); },
    batch: true, batchList: Object.freeze({ ...BATCH }),
    readRpc: STABLE_RPC,
    readRpcSide: Object.freeze(Object.keys(READ_RPC_SIDE)),
    _hook: hookSupabase, _attach: attachRpc, _fetch: dataFetch, _gates: gates
  };
  W.gData = gData;
  W.pollGateV151 = pollGateV151;
  W.pollIntervalV151 = pollIntervalV151;
  hookSupabase();

  /* ---------- Смена аккаунта и выход ---------- */
  function onAccount(before, after) {
    if (before === after) return;
    try { W.homeBootV156?.drop(after); } catch { /* стартовые данные просто не используются */ }
    clear('account');
    gates.clear();
    if (before && !after) { purgeStorage(before); setTimeout(() => purgeStorage(before), 0); }   // повтор — после внешних обёрток
    try { document.dispatchEvent(new CustomEvent('gimmi:account', { detail: { signedIn: !!after } })); } catch { /* вне браузера */ }
  }
  gData._onAccount = onAccount;
  if (typeof setAccountV29 === 'function' && !setAccountV29.__gimmiV151) {
    const accountBase = setAccountV29;
    const wrapped = function (next) {
      const before = uidNow(), after = next?.id || null;
      const result = accountBase.apply(this, arguments);
      onAccount(before, after);
      return result;
    };
    wrapped.__gimmiV151 = true;
    // eslint-disable-next-line no-global-assign
    setAccountV29 = wrapped;
  }
  // Start the server status and load its optional presentation concurrently.
  if (typeof document !== 'undefined') document.addEventListener?.('DOMContentLoaded', () => {
    if (typeof db === 'undefined' || !db) return;
    const first = Promise.resolve(db.rpc('gimmi_maintenance_status')).catch(error=>({error}));
    void gimmiCore.lazy('maintenance-v164.js', () => W.gimmiMaintenanceV164).then(
      module => module.start(first), error => gimmiCore.report('maintenance', 'data', error));
  }, { once: true });
})();
