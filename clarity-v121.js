/* Гимми v121 — понятные статусы ожидания, первый экран карточки и причины недоступных действий.

   1. Статусы. Одна таблица соответствия «состояние на сервере → подпись и чей следующий шаг» для желания,
      предложения, сделки и совместной покупки. Этап сделки, подтверждения сторон, наличие и то, кто написал
      последним, приходят одним чтением public.gimi_states_v121() (только свои записи). Одна и та же подпись
      показывается в карточке, в «Моих делах», в сделке и в уведомлениях. Если данных недостаточно —
      нейтральное «Условия требуют уточнения»; пока данные не получены, остаётся прежняя общая подпись.
   2. Первый экран. Вверху карточки — статус и главное действие; второстепенное (сверка с желанием, заметки,
      история, срок актуальности) убрано в раскрывающиеся блоки. Ничего не удаляется: существующие кнопки и
      блоки переносятся целиком, вместе со своими обработчиками.
   3. Причины. Рядом с недоступным действием — краткая причина и следующий шаг (текстом, не подсказкой при
      наведении). Причина берётся из тех же данных, по которым действие недоступно. Серверные проверки
      остаются прежними: модуль только объясняет. */
(function (root) {
  'use strict';

  const WHO = { you: 'Твой шаг', seller: 'Шаг продавца', buyer: 'Шаг покупателя', sellers: 'Шаг продавцов', both: 'Нужны обе стороны', members: 'Шаг участников', none: '' };
  const make = (key, label, who, hint, action, tone, capsuleLabel) => ({ key, label, ...(capsuleLabel ? { capsuleLabel } : {}), who, whoText: WHO[who] || '', hint: hint || '', action: action || null, tone: tone || (who === 'you' ? 'act' : who === 'none' ? 'done' : 'wait') });

  /* Новый аудит, п. 588: состояния «вторая сторона пока не может отвечать» добавляет модуль кабинета
     (paused-v164.js) через gimiStatesV121.extend — гостю этот код не нужен. */
  let ext = null;
  const extra = (...args) => { if (!ext) return null; try { return ext(...args) || null; } catch (e) { root.gimmiCore?.report('state_ext', 'clarity-v121', e); return null; } };

  /* ---------- Сделка: чистая функция (её же проверяет supabase/tests/states_v121_unit.mjs) ---------- */
  /* d — строка gimi_states_v121().deals; ctx: { deliveryUnknown, service, period } — то, что известно из снимка условий. */
  function dealState(d, ctx) {
    ctx = ctx || {};
    const over = extra('deal', d); if (over) return over;
    const buyer = d.role === 'buyer', other = buyer ? 'seller' : 'buyer';
    const open = { kind: 'deal', id: d.deal_id, label: 'Открыть сделку' }, chat = { kind: 'chat', id: d.offer_id, label: 'Открыть переписку' };
    if (d.dispute) return make('deal_dispute', 'Идёт спор', 'none', 'Ответь второй стороне или закрой спор, если вопрос решён.', open, 'act');
    const stage = d.status === 'cancelled' ? 'cancelled' : d.status === 'completed' ? 'completed' : d.stage;
    switch (stage) {
      case 'cancelled': return make('deal_cancelled', 'Сделка отменена', 'none', 'Причина и подробности сохранены в истории сделки.', open, 'stop');
      case 'completed': return make('deal_completed', 'Сделка завершена', 'none', buyer ? (ctx.reviewed ? 'Спасибо за отзыв.' : 'Можно оставить отзыв продавцу.') : 'История сделки сохранена.', open, 'done');
      case 'selected': {
        const mine = buyer ? d.buyer_agreed : d.seller_agreed, theirs = buyer ? d.seller_agreed : d.buyer_agreed;
        if (d.date_proposed) return make('deal_date', 'Нужно подтвердить дату', 'you', 'Вторая сторона предложила дату передачи. Подтверди её или предложи другую.', open, undefined, 'Подтверди дату');
        if (!mine && d.way) return make('deal_way', (buyer ? 'Продавец' : 'Покупатель') + ' ответил, как передать товар', 'you', 'Согласись или предложи другое в сделке.', open, undefined, 'Согласуй передачу'); // п. 817
        if (!mine && ctx.deliveryUnknown) return make('deal_delivery', 'Нужно согласовать доставку', 'you', 'Подтверди условия и выбери в сделке, как передать товар.', open, 'act', 'Согласуй доставку');
        if (!mine) return make('deal_confirm', 'Требуется подтверждение условий', 'you', 'Проверь цену, получение и срок, затем подтверди условия в сделке.', open, undefined, 'Подтверди условия');
        if (!theirs) return make('deal_wait_confirm', buyer ? 'Продавец подтверждает условия' : 'Покупатель подтверждает условия', other, buyer ? 'Ждём, когда продавец подтвердит условия.' : 'Ждём, когда покупатель подтвердит условия.', chat, undefined, buyer ? 'Ждём продавца' : 'Ждём покупателя');
        return make('deal_unclear', 'Условия требуют уточнения', 'none', 'Открой сделку, чтобы увидеть текущий этап.', open, 'unclear', 'Уточни условия');
      }
      case 'agreed':
        if (d.availability === 'expected' && d.overdue) return make('deal_arrival_overdue', 'Срок поступления требует уточнения', buyer ? 'seller' : 'you', buyer ? 'Ожидаемая дата поступления прошла. Спроси продавца о новом сроке.' : 'Ожидаемая дата поступления прошла. Сообщи покупателю новый срок.', chat, undefined, 'Уточни срок');
        if (d.availability === 'expected') return make('deal_arrival', 'Ожидаем поступление товара', buyer ? 'seller' : 'you', (ctx.period ? 'Продавец ожидает поступление: ' + ctx.period + '. ' : '') + (buyer ? 'Продавец сообщит, когда заказ будет готов.' : 'Отметь в сделке, когда заказ будет готов.'), buyer ? chat : open, undefined, 'Ждём поступления');
        if (ctx.service) return buyer ? make('deal_work_wait', 'Ждём начала работы', 'seller', 'Условия согласованы. Продавец отметит начало работы.', chat) : make('deal_work_start', 'Отметь начало работы', 'you', 'Условия согласованы. Отметь в сделке, когда начнёте работу.', open, undefined, 'Начни работу');
        return buyer ? make('deal_prepare', 'Продавец готовит заказ', 'seller', (ctx.deliveryUnknown ? 'Цена согласована, доставку решите в чате. ' : 'Условия согласованы. ') + 'Продавец сообщит, когда заказ будет готов к передаче или отправлен.', chat, undefined, 'Продавец готовит') : make('deal_prepare_you', 'Подготовь заказ к передаче', 'you', (ctx.deliveryUnknown ? 'Цена согласована, доставку решите в чате. ' : 'Условия согласованы. ') + 'Отметь в сделке, когда заказ готов или отправлен.', open, undefined, 'Подготовь заказ');
      case 'ready': return buyer ? make('deal_receive', 'Заказ готов к передаче', 'you', 'Получи заказ, проверь его и подтверди получение в сделке.', open, undefined, 'Заказ готов') : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Заказ отмечен как готовый. Покупатель подтвердит получение.', chat, undefined, 'Ждём получения');
      case 'shipped': return buyer ? make('deal_receive', 'Заказ отправлен', 'you', 'После получения проверь заказ и подтверди получение в сделке.', open, undefined, 'Заказ отправлен') : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Отправка отмечена. Покупатель подтвердит получение.', chat, undefined, 'Ждём получения');
      case 'started': return buyer ? make('deal_work', 'Продавец выполняет работу', 'seller', 'Продавец отметит, когда работа будет выполнена.', chat, undefined, 'Идёт работа') : make('deal_work_you', 'Отметь выполнение работы', 'you', 'Когда работа будет готова, отметь это в сделке.', open, undefined, 'Отметь готовность');
      case 'work_done': return buyer ? make('deal_check', 'Проверь результат работы', 'you', 'Продавец отметил выполнение. Проверь результат и подтверди его в сделке.', open, undefined, 'Проверь результат') : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Выполнение работы отмечено. Покупатель проверит результат.', chat, undefined, 'Ждём получения');
      case 'received': return buyer ? make('deal_finish', 'Заверши сделку', 'you', 'Получение подтверждено. Заверши сделку — после этого можно оставить отзыв.', open) : make('deal_wait_finish', 'Покупатель завершает сделку', 'buyer', 'Получение подтверждено. Осталось завершение сделки покупателем.', chat, undefined, 'Ждём завершения');
      default: return make('deal_unclear', 'Условия требуют уточнения', 'none', 'Не удалось определить этап сделки. Открой её, чтобы увидеть подробности.', open, 'unclear', 'Уточни условия');
    }
  }

  /* Какое своё действие у участника следующее, но пока недоступно, и почему (для блока причин в сделке). */
  function dealBlocked(d, ctx) {
    ctx = ctx || {};
    const buyer = d.role === 'buyer';
    if (d.dispute || d.status === 'cancelled' || d.status === 'completed') return null;
    if (d.stage === 'selected') {
      const mine = buyer ? d.buyer_agreed : d.seller_agreed, theirs = buyer ? d.seller_agreed : d.buyer_agreed;
      if (!mine || theirs) return null;
      return { label: buyer ? (ctx.service ? 'Работа принята — завершить сделку' : 'Получил — завершить сделку') : (ctx.service ? 'Работа начата' : 'Готов к передаче'), reason: 'Требуется подтверждение условий ' + (buyer ? 'продавцом' : 'покупателем'), next: { kind: 'terms', id: d.deal_id, label: 'Открыть условия' } };
    }
    if (!buyer) return null;
    /* Новый аудит, п. 451: товар покупатель отмечает полученным сам; услугу — после того, как продавец начал работу. */
    if (d.stage === 'agreed' && ctx.service) return { label: 'Работа принята — завершить сделку', reason: 'Продавец ещё не начал работу', next: { kind: 'chat', id: d.offer_id, label: 'Открыть переписку' } };
    return null;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { dealState, dealBlocked, WHO };
  if (typeof document === 'undefined') return;

  /* ---------- Состояния с сервера ---------- */
  const TTL_BASE = 25000, ttl = () => (window.pollIntervalV151 ? pollIntervalV151(TTL_BASE, 120000) : TTL_BASE); /* ГИММИ 151: при live события приходят сами */
  const st = { actor: null, at: 0, ok: false, deals: new Map(), offers: new Map(), miss: '', tries: 0, loading: null, serial: 0, paused: [], sig: '' };
  const safe = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
  const me = () => safe(() => (user ? user.id : null), null);
  const list = name => safe(() => (name === 'requests' ? requests : name === 'offers' ? offers : name === 'deals' ? deals : name === 'crowd' ? crowdV200 : notifications) || [], []);
  const html = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function reset(actor) { st.actor = actor; st.at = 0; st.ok = false; st.deals = new Map(); st.offers = new Map(); st.miss = ''; st.tries = 0; st.paused = []; st.asked = []; st.hidden = []; st.sig = ''; st.serial++; st.loading = null; }
  function load(force) {
    const actor = me();
    if (st.actor !== actor) reset(actor);
    if (!actor || safe(() => !db, true)) return null;
    if (!force && st.at && Date.now() - st.at < ttl()) return null;
    if (st.loading) return st.loading;
    const serial = st.serial;
    st.loading = (async () => {
      let fine = false;
      try {
        const { data, error } = await db.rpc('gimi_states_v121');
        if (me() !== actor || serial !== st.serial) return;
        if (error) throw error;
        const dealsMap = new Map(), offersMap = new Map();
        for (const d of (data && data.deals) || []) dealsMap.set(d.deal_id, d);
        for (const o of (data && data.offers) || []) offersMap.set(o.offer_id, o);
        st.deals = dealsMap; st.offers = offersMap; st.ok = true; fine = true;
        /* п. 588: кто-то стал недоступен или вернулся — списки предложений перерисуются по событию gimmi:states. */
        st.paused = (data && data.paused) || [];
        st.asked = (data && data.asked) || []; // новый аудит, п. 461: свои желания с вопросом продавца без ответа
        st.hidden = (data && data.hidden) || []; // аудит 119, п. 832: скрытые модератором желания, где есть моё предложение
        const sig = [...st.hidden.map(h => h.request_id + h.check), ...st.paused, ...[...offersMap.values()].filter(o => o.seller_off).map(o => o.offer_id), ...st.asked.map(q => q.id)].join();
        if (sig !== st.sig) { st.sig = sig; document.dispatchEvent(new Event('gimmi:states')); }
        judge();
        root.gimmiCore.hooks.run('states:loaded', {}); // новый аудит, п. 433: капсула сделки сверяется с новым состоянием
      } catch { /* Статусы остаются в прежнем общем виде; следующая попытка — чуть позже. */ }
      finally {
        if (me() === actor && serial === st.serial) { st.at = fine ? Date.now() : Date.now() - ttl() + 9000; st.loading = null; schedule(); }
      }
    })();
    return st.loading;
  }
  /* Новый аудит, п. 653: предложение, которое покупатель отклонил, не «ждёт решения» и в счёт на кнопке не идёт. Отметки об
     отказе приходят с условиями предложений (hochu_trade_v55 «meta»): для своих желаний спрашиваем те, которых ещё нет. */
  const declined = o => !!safe(() => tradeOfferMetaV55.get(o.id).feedback, false);
  const removed = o => tradeOfferMetaV55.removed(o.id);
  function judge() {
    const lost = () => list('offers').filter(o => (st.offers.get(o.id) || {}).role === 'buyer' && !tradeOfferMetaV55.has(o.id)), rows = lost(), key = rows.map(o => o.id).join();
    if (key !== st.miss) { st.miss = key; st.tries = 0; }
    if (!key || st.tries++ > 4) return;
    void hydrateTradeOffersV55(rows).then(() => (lost().length ? setTimeout(judge, 1500) : document.dispatchEvent(new Event('gimmi:states')))); // занято другим чтением — чуть позже
  }
  const stale = (delay = 0) => { st.at = Math.min(st.at, Date.now() - ttl() + delay); };
  // Явное обновление может прийти уже после записи второй стороны, пока прежний снимок ещё летит.
  // Дождаться его недостаточно: нужен один новый снимок; обычные фоновые чтения по-прежнему схлопываются.
  function refresh() {
    const actor = me(), serial = st.serial;
    stale();
    if (actor && st.actor === actor && st.loading)
      return st.loading.then(() => actor === me() && serial === st.serial ? load(true) : null);
    return load(true);
  }

  /* ---------- Желание, предложение, совместная покупка ---------- */
  const requestOf = id => list('requests').find(r => r.id === id) || null;
  const localDeal = (requestId, offerId) => safe(() => gimmiCore.dealOf(requestId, offerId)) || null;
  const expired = r => safe(() => requestLifetimeExpired(r), false);
  const period = (from, to) => (from ? safe(() => window.gimiAvailabilityV119.period(from, to || from), '') : '');
  function dealContext(local, request) {
    const goods = request ? safe(() => offerGoodsCategory(request.category), null) : null;
    const unknown = !!local && local.offer_description != null && goods === true && safe(() => offerShippingCost({ description: local.offer_description, price: local.offer_price }) === null, false);
    return { deliveryUnknown: unknown, service: goods === false, reviewed: !!local && safe(() => reviews.some(x => x.deal_id === local.id), false) };
  }
  function dealStateFor(local, request) {
    const uid = me(), participant = !!uid && (local.buyer_id === uid || local.seller_id === uid), row = st.deals.get(local.id);
    const open = participant ? { kind: 'deal', id: local.id, label: 'Открыть сделку' } : null;
    if (participant && row) { const ctx = dealContext(local, request); ctx.period = period(row.expected_from, row.expected_to); return dealState(row, ctx); }
    if (local.status === 'completed') return make('deal_completed', 'Сделка завершена', 'none', '', open, 'done');
    if (local.status === 'cancelled') return make('deal_cancelled', 'Сделка отменена', 'none', '', open, 'stop');
    if (!participant) return make('wish_chosen', 'Продавец выбран', 'none', '', null, 'done');
    return st.ok ? make('deal_unclear', 'Условия требуют уточнения', 'none', 'Открой сделку, чтобы увидеть текущий этап.', open, 'unclear', 'Уточни условия') : null;
  }
  function offerState(o, request) {
    const uid = me(); request = request || requestOf(o.request_id);
    const seller = !!uid && o.seller_id === uid, buyer = !!uid && !!request && request.buyer_id === uid;
    if (!seller && !buyer) return null;
    const local = localDeal(o.request_id, o.id);
    if (local) return local.offer_id === o.id ? dealStateFor(local, request) : make('offer_other', 'Выбрано другое предложение', 'none', seller ? 'Покупатель выбрал другого продавца.' : '', null, 'stop');
    const over = extra('offer', o, st.offers.get(o.id)); if (over) return over;
    if (request && (request.status !== 'open' || request.is_hidden)) return make('wish_closed', 'Желание закрыто', 'none', '', null, request.is_hidden ? 'stop' : 'done');
    const chat = { kind: 'chat', id: o.id, label: 'Открыть переписку' }, card = { kind: 'wish', id: o.request_id, label: 'Открыть предложение' };
    if (removed(o)) return make('offer_removed', seller ? 'Ты снял предложение' : 'Предложение снято', 'none', 'Выбрать его нельзя. Переписка сохранена.', seller ? { kind: 'restore-offer', id: o.id, label: 'Вернуть предложение' } : chat, 'stop');
    if (declined(o) && !(seller && root.gimmiTasks && gimmiTasks.chats(o.id))) return seller ? make('offer_declined', 'Покупатель отклонил', 'none', 'Другие условия можно предложить в переписке.', chat, 'stop') : make('offer_declined', 'Ты отклонил', 'none', 'Передумаешь — верни предложение на рассмотрение.', null, 'stop');
    if (o.valid_until && Date.parse(o.valid_until) <= Date.now()) return seller ? make('offer_expired', 'Срок предложения истёк', 'you', 'Обнови условия, если предложение ещё в силе.', card) : make('offer_expired', 'Срок предложения истёк', 'seller', 'Уточни у продавца, в силе ли условия.', chat);
    const row = st.offers.get(o.id);
    if (!row) return st.ok ? make('offer_unclear', 'Условия требуют уточнения', 'none', 'Открой переписку, чтобы уточнить условия.', chat, 'unclear') : null;
    const when = period(row.expected_from, row.expected_to), expected = row.availability === 'expected';
    if (seller) {
      if (row.last_from === 'buyer') return make('offer_answer', 'Покупатель ждёт ответа', 'you', 'Покупатель написал тебе. Ответь в переписке.', chat);
      if (expected && row.overdue) return make('offer_arrival_overdue', 'Срок поступления требует уточнения', 'you', 'Ожидаемая дата поступления прошла. Укажи новый срок или наличие.', card);
      if (expected) return make('offer_arrival', 'Ожидаем поступление товара', 'you', (when ? 'Ожидается: ' + when + '. ' : '') + (row.wait_answer === 'wait' ? 'Покупатель готов подождать.' : row.wait_answer === 'sooner' ? 'Покупателю нужно раньше.' : 'Отметь поступление, когда товар придёт.'), card, 'wait');
      return make('offer_wait_buyer', 'Ждём решения покупателя', 'buyer', 'Предложение отправлено. Если будут вопросы, покупатель напишет в чат.', chat);
    }
    if (row.last_from === 'buyer') return make('offer_wait_seller', 'Продавец готовит ответ', 'seller', 'Сообщение продавцу отправлено. Ответ появится в переписке и уведомлениях.', chat);
    if (expected && row.overdue) return make('offer_arrival_overdue', 'Срок поступления требует уточнения', 'seller', 'Ожидаемая дата поступления прошла. Спроси продавца о новом сроке.', chat);
    if (expected) return make('offer_arrival', 'Ожидаем поступление товара', 'seller', when ? 'Продавец ожидает поступление: ' + when + '.' : 'Продавец сообщит, когда товар поступит.', chat);
    return make('offer_decide', 'Ждёт твоего решения', 'you', 'Сравни условия и выбери продавца или задай вопрос.', null);
  }
  function wishState(r) {
    const uid = me(), mine = !!uid && r.buyer_id === uid;
    if (r.is_hidden) return make('wish_hidden', 'Скрыто модератором', 'none', '', null, 'stop');
    const local = localDeal(r.id);
    if (local) return dealStateFor(local, r);
    const over = extra('wish', r); if (over) return over;
    /* Новый аудит, п. 464: сначала срок, потом «закрыто». Ночная задача ставит истёкшему желанию status = closed, и раньше
       автор видел красное «Желание закрыто», хотя сам его не закрывал. Теперь — вопрос с двумя ответами: «Да, ищу»
       продлевает прежней функцией, «Уже купил» открывает окно закрытия. Красная метка — только у снятого модератором.
       У закрытого желания смотрим на отметку сервера expired_at: закрытое самим автором истёкшим не считается. */
    if (r.status === 'open' ? expired(r) : r.expired_at) return mine ? { ...make('wish_expired', 'Срок желания вышел', 'you', 'Всё ещё ищешь?', { kind: 'renew', id: r.id, label: 'Да, ищу' }), more: { kind: 'bought', id: r.id, label: 'Уже купил' } } : make('wish_expired', 'Срок желания вышел', 'buyer', '', null, 'done');
    if (r.status !== 'open') return make('wish_closed', 'Желание закрыто', 'none', mine ? 'История желания сохранена.' : '');
    const own = list('offers').filter(o => o.request_id === r.id), live = own.filter(o => !declined(o) && !removed(o));
    /* Аудит 164.3.109, п. 1: торги кончились — новых предложений не будет (сервер их не примет), и статус это говорит. */
    const ended = safe(() => auctionOverV164(r), null);
    if (mine) {
      if (!own.length && ended && ended.best_price == null) return make('wish_auction_over', 'Торги завершены', 'you', 'Ставок не было. Новые предложения к этому желанию уже не придут: торги запускают один раз.', { kind: 'again', id: r.id, label: 'Создать такое же желание' });
      if (!own.length) return make('wish_wait_offers', 'Ждём предложений', 'sellers', 'Продавцы видят желание в каталоге. Новые предложения появятся в уведомлениях.', { kind: 'share', id: r.id, label: 'Поделиться желанием' });
      if (!live.length) {
        const off = own.some(removed);
        if (ended) return make('wish_auction_over', 'Торги завершены', 'you', 'Все предложения ' + (off ? 'сняты или ' : '') + 'отклонены, а новые уже не придут: торги запускают один раз.' + (off ? '' : ' Передумаешь — верни одно из них.'), { kind: 'again', id: r.id, label: 'Создать такое же желание' });
        return make('wish_wait_offers', 'Ждём новых предложений', 'sellers', off ? 'Продавец снял своё предложение. Позови других продавцов.' : 'Прежние предложения отклонены. Новые появятся в уведомлениях.', off ? { kind: 'call-sellers', id: r.id, label: 'Позвать продавцов' } : { kind: 'share', id: r.id, label: 'Поделиться желанием' });
      }
      const asked = live.filter(o => (st.offers.get(o.id) || {}).last_from === 'buyer').length;
      return make('wish_choose', 'Выбери предложение', 'you', 'Сравни условия и уточни доставку перед выбором продавца.' + (asked ? ' По ' + asked + ' из ' + live.length + ' продавец готовит ответ на твой вопрос.' : ''), { kind: 'offers', id: r.id, label: 'Смотреть предложения · ' + live.length });
    }
    const my = uid ? own.find(o => o.seller_id === uid) : null;
    if (my) return offerState(my, r);
    if (ended) return make('wish_auction_over', 'Торги завершены', ended.best_price == null ? 'none' : 'buyer', (ended.best_price == null ? 'Ставок не было.' : 'Покупатель выбирает продавца.') + ' Новые предложения не принимаются.', { kind: 'write', id: r.id, label: 'Написать покупателю' });
    return make('wish_open', 'Ищет предложения', 'sellers', uid ? 'Проверь характеристики и предложи свой вариант.' : 'Войди, чтобы предложить свой вариант.', { kind: 'offer', id: r.id, label: 'Предложить вариант' }, 'open');
  }
  /* Аудит 164.3.117, п. 760: страница желания, пока идут торги. Рамка говорит о торгах и сроке, перебитому продавцу — что есть цена
     ниже. Свою цену и лидера сервер отдаёт только на странице, поэтому в карточках лент — прежняя метка «Идут торги».
     Аудит 119, пп. 810, 828: те же слова — в строках «Моих дел» (offer-rows-v164.js). */
  function tradeState(r, s) {
    const over = s.key === 'wish_auction_over' && safe(() => auctionOverV164(r), null);
    if (over) return over.best_price == null ? s : { ...s, stage: 2 };
    if (!['wish_open', 'wish_wait_offers', 'wish_choose', 'offer_wait_buyer'].includes(s.key) || safe(() => gimmiTradePhase(r), '') !== 'active') return s;
    const t = { ...auctionFeedSummaries.get(r.id), ...cachedAuction(r.id) }, best = t.best_price == null ? null : Number(t.best_price), count = list('offers').filter(o => o.request_id === r.id && !declined(o) && !removed(o)).length;
    const till = 'до ' + gimmiCore.until(t.ends_at), price = best == null ? 'Ставок пока нет.' : 'Лучшая цена — ' + money(best) + '.', trade = { trade: true, stage: best == null && !count ? 1 : 2 };
    if (s.key === 'offer_wait_buyer') {
      if (t.own_price == null) return { ...s, ...trade };
      if (t.is_leader) return { ...make('offer_trade_best', 'Твоя цена лучшая', 'none', `Идут торги, ${till}. Покупатель выберет продавца после них.`, s.action, 'wait'), ...trade };
      return { ...make('offer_trade_low', 'Цену перебили', 'you', `Идут торги, ${till}. ${price}`, t.can_bid ? { kind: 'lower', id: t.own_offer_id, label: 'Снизить цену' } : s.action), ...trade };
    }
    if (r.buyer_id === me()) return { ...make('wish_trade', 'Идут торги', 'sellers', `Идут торги, ${till}. ${price} Выбор продавца — после них.`, s.action), ...trade };
    return { ...make('wish_trade', 'Идут торги', 'none', `Идут торги, ${till}. ${price}`, { ...s.action, label: 'Предложить цену' }, 'open'), ...trade };
  }
  function crowdState(c) {
    const active = c.status === 'open' && new Date(c.ends_at) > new Date() && !c.done, member = !!(c.joined || c.creator);
    const members = Math.max(0, Number(c.members) || 0), target = Math.max(1, Number(c.target_size) || 1), got = members + ' из ' + target;
    const pricing = safe(() => crowdPricingV201(c), null), bids = pricing ? pricing.bids || [] : [], next = pricing ? pricing.next : null, best = 'best_price' in c ? c.best_price : pricing?.best;
    /* Аудит 116, пп. 671, 674, 675: чей ход и чем кончилось — словами. */
    if (c.confirming) return make('crowd_confirm', c.needs_reply ? 'Подтверди покупку' : 'Идёт подтверждение', c.needs_reply ? 'you' : 'members',
      c.aside ? 'Отвечают те, кто был в группе раньше: эта покупка собирается без тебя. Не состоится — будешь в следующей.' : 'Участники отвечают, берут ли товар. Итог придёт уведомлением.');
    if (!active) return make('crowd_closed', c.done ? 'Покупка состоялась' : c.status !== 'open' ? 'Группа закрыта' : (best == null ? 'Не набралось: ' : 'Срок вышел, собралось ') + got, 'none', c.done ? (member ? 'Набор завершён. Условия и предложения продавцов сохранены ниже.' : 'Набор в эту группу завершён.') : 'Никто никому не должен.' + (c.can_extend ? ' Можно продлить сбор на неделю или собрать заново.' : member && !c.creator ? ' Организатор может продлить сбор.' : ''), member ? null : { kind: 'crowds', id: c.id, label: 'Смотреть другие группы' }, c.done ? 'done' : 'stop');
    const join = member ? { kind: 'invite', id: c.id, label: 'Пригласить участников' } : null, uid = me();
    const mine = uid && bids.find(b => b.seller_id === uid && !b.low && Number(b.min_buyers) <= members);
    if (mine) return make('crowd_open', 'Набралось ' + members + ' из ' + mine.min_buyers + ' — открой подтверждение', 'you', 'Участники ждут: после твоего нажатия каждый ответит, берёт ли товар.');
    if (!bids.length) return make('crowd_wait_bids', 'Ждём предложений продавцов', 'sellers', 'Участников: ' + got + '. Продавцы предложат цену за штуку при нужном числе покупателей.', join);
    if (best != null) return make('crowd_price', member ? 'Ждём продавца: он откроет подтверждение' : 'Порог цены достигнут', 'sellers', 'Людей для цены продавца хватает. Присоединение не оформляет покупку: дальше каждый ответит, берёт ли товар.', join, 'wait');
    return make('crowd_gather', 'Группа набирается', 'members', 'Участников: ' + got + '.' + (next && Number(next.missing) > 0 ? ' До цены продавца не хватает: ' + Number(next.missing) + '.' : ''), join);
  }

  /* ---------- Действия рядом со статусом и «следующий шаг» у причины ---------- */
  /* Окно сделки не числится в истории переходов: перед уходом из него в переписку запоминаем его,
     чтобы «Назад» вернул в сделку, а не на страницу под ней. Ключ общий с другими модулями сделки. */
  function reopenDeal(id) { safe(() => enterViewV50('deal-flow:' + id, () => reopenDeal(id)), null); return safe(() => openDealFlow(id), null); }
  function rememberDeal(source) {
    safe(() => {
      const panel = source && source.closest && source.closest('#modal #dealFlowPanel'); if (!panel || typeof enterViewV50 !== 'function' || viewRestoringV50) return;
      const id = panel.dataset.deal; if (!id) return;
      if (viewCurrentV50 && viewCurrentV50.key === 'deal-flow:' + id) return;
      enterViewV50('deal-flow:' + id, () => reopenDeal(id));
      if (typeof viewModalOpenedV50 === 'function') viewModalOpenedV50();
    }, null);
  }
  /* Кнопка перехода к предложениям стоит вверху карточки. Прежний механизм удобства держит на экране элемент с фокусом,
     поэтому фокус переносится на сам раздел предложений — иначе прокрутка возвращается к кнопке. */
  /* Переход к предложениям. Фокус ставится на заголовок раздела, а не на сам список: список бывает выше экрана,
     и тогда при любом изменении видимой области (панель браузера, клавиатура) окно докручивалось бы до его конца. */
  function toOffers() {
    const node = document.getElementById('requestOffers'), host = document.getElementById('modal'); if (!node || !host) return false;
    let head = node.previousElementSibling;
    while (head && !/^H[1-6]$/.test(head.tagName)) head = head.previousElementSibling;
    if (!head) { safe(() => document.activeElement?.blur?.(), null); return safe(() => { scrollToOffersV51(); return true; }, false); }
    head.setAttribute('tabindex', '-1'); head.setAttribute('data-offers-head-v121', '');
    safe(() => head.focus({ preventScroll: true }), null);
    host.scrollTop += head.getBoundingClientRect().top - host.getBoundingClientRect().top - 24;
    return true;
  }
  function run(kind, id, source) {
    const call = (name, ...args) => safe(() => { const fn = window[name]; if (typeof fn === 'function') return fn(...args), true; return false; }, false);
    if (kind === 'deal') return call('showDeal', id);
    if (kind === 'chat') { rememberDeal(source); return call('openChat', id); }
    if (kind === 'wish') return call('showRequest', id);
    if (kind === 'offer') return call('openOffer', id);
    if (kind === 'share') return call('shareWish', id);
    if (kind === 'write') return call('openBuyerChatV50', id);
    if (kind === 'again') return safe(() => { const { id: _, revision, status, ...same } = requestEditPrefill(requestOf(id)); openRequest(same); return true; }, false);
    if (kind === 'lifetime') return call('openRequestLifetime', id);
    if (kind === 'renew') return gimiCloseV117.renew(requestOf(id), source); // код кабинета: своё желание видит только вошедший
    if (kind === 'bought') return call('toggleStatus', id, 'closed');
    if (kind === 'lower') return call('openAuctionBid', id);
    if (kind === 'invite') return call('inviteCrowdV44', id);
    if (kind === 'support') return call('openSupportV30');
    if (kind === 'mywishes') return safe(() => { activityMode = 'requests'; renderActivity(); return true; }, false);
    if (kind === 'crowds') return safe(() => { if (document.querySelector('.overlay.show')) closeModal(); navigate('crowd'); return true; }, false);
    if (kind === 'offers') {
      if (document.getElementById('requestOffers') && safe(() => viewCurrentV50.key === 'request:' + id, false)) return toOffers();
      call('showRequest', id); setTimeout(toOffers, 900); return true;
    }
    if (kind === 'terms') {
      const panel = document.getElementById('dealFlowPanel'), fold = panel && panel.querySelector('.handover-v55 details');
      if (fold) { const row = fold.closest('details.g-deal-row'); if (row) row.open = true; /* новый аудит, п. 460: сводка передачи — в строке «Передача» */ fold.open = true; fold.scrollIntoView({ block: 'center' }); const s = fold.querySelector('summary'); if (s) s.focus({ preventScroll: true }); return true; }
      return call('showDeal', id);
    }
    if (kind === 'quota') {
      const box = source && source.closest('form') && source.closest('form').querySelector('.buyer-quota-v58');
      if (box) { box.scrollIntoView({ block: 'center' }); box.setAttribute('tabindex', '-1'); box.focus({ preventScroll: true }); return true; }
      return call('openBuyerSubscriptionV58');
    }
    if (kind === 'quota-retry') { const box = source && source.closest('form') && source.closest('form').querySelector('.buyer-quota-v58'); if (box) call('loadQuotaIntoV58', box); return true; }
    return false;
  }
  document.addEventListener('click', event => {
    const button = event.target.closest ? event.target.closest('[data-state-action-v121]') : null;
    if (button) { event.preventDefault(); const [kind, id] = button.dataset.stateActionV121.split(':'); run(kind, id, button); return; }
    if (event.target.closest && event.target.closest('.state-action-v121 > button.wish-next-v51')) setTimeout(toOffers, 0); /* после собственного обработчика кнопки */
    if (event.target.closest && event.target.closest('button, .btn')) stale(1500); /* после действия пользователя состояния перечитываются */
  }, true);

  /* ---------- Отрисовка статуса ---------- */
  const chipLabel = s => 'Статус: ' + s.label + (s.whoText && s.key !== 'offer_wait_buyer' ? '. ' + s.whoText : '');
  const setChip = (chip, s) => gimmiCard.setChip(chip, { ...s, aria: chipLabel(s) });
  const chipHtml = s => `<span class="chip state-chip-v121" data-state-v121="${html(s.key)}" data-tone="${html(s.tone)}" aria-label="${html(chipLabel(s))}">${html(s.label)}</span>`;
  const whoHtml = s => (s.whoText && s.key !== 'offer_wait_buyer' ? `<span class="state-who-v121" data-who-v121="${html(s.who)}">${html(s.whoText)}</span>` : '');
  const actionHtml = (a, ghost) => (a ? `<button type="button" class="btn ${ghost ? 'ghost ' : ''}block" data-state-action-v121="${html(a.kind)}:${html(a.id)}"${a.kind === 'restore-offer' ? ` data-action="price-answer" data-offer="${html(a.id)}" data-ok="1"` : a.kind === 'call-sellers' ? ` data-nudge-act="call" data-nudge-v156="${html(a.id)}"` : ''}>${html(a.label)}</button>` : '');
  const whyHtml = (reason, next, id) => `<p class="why-v121" role="note"${id ? ` id="${html(id)}"` : ''}><span class="why-text-v121">${html(reason)}</span>${next ? ` <button type="button" class="mini-link why-next-v121" data-state-action-v121="${html(next.kind)}:${html(next.id || '')}">${html(next.label)}</button>` : ''}</p>`;
  /* Блок статуса: подпись, чей шаг, пояснение, место для главного действия. Перерисовывается только при изменении. */
  function fillBlock(block, s, extra) {
    const sign = [s.key, s.label, s.who, s.hint, s.action ? s.action.kind + s.action.label : '', extra || ''].join('|');
    if (block.dataset.signV121 === sign) {
      /* Прежний код дописывает свой текст в первый абзац блока после загрузки предложений — возвращаем пояснение статуса. */
      const hint = block.querySelector(':scope > .state-hint-v121'); if (hint && hint.textContent !== s.hint) hint.textContent = s.hint;
      return false;
    }
    for (const node of block.querySelectorAll('[data-adopted-v121]')) block.after(node);
    block.dataset.signV121 = sign; block.dataset.stateV121 = s.key; block.classList.add('state-block-v121');
    block.innerHTML = `<div class="state-row-v121">${chipHtml(s)}${whoHtml(s)}</div>${s.hint ? `<p class="state-hint-v121">${html(s.hint)}</p>` : ''}<div class="state-action-v121"></div>${extra || ''}`;
    return true;
  }
  const adopt = (block, node) => { const slot = block.querySelector('.state-action-v121'); if (slot && node && node.parentElement !== slot) { node.dataset.adoptedV121 = '1'; slot.append(node); } };
  const overlay = () => document.querySelector('.overlay.show .modal') || null;
  const viewKey = () => safe(() => String(viewCurrentV50.key || ''), '');

  /* ---------- 1. Карточки желаний в лентах и «Моих делах»: этап и «чей шаг» для модуля карточки ---------- */
  gimmiCard.from('status', r => { const s = wishState(r); return s && { ...s, aria: chipLabel(s) }; });

  /* ---------- 2. Карточка желания: статус и главное действие вверху ---------- */
  function paintWishDetail() {
    const modalNode = overlay(), key = viewKey(); if (!modalNode || !key.startsWith('request:')) return;
    const block = modalNode.querySelector('aside.next-step-v58'); if (!block) return;
    const r = requestOf(key.slice(8)); if (!r) return;
    let s = wishState(r); if (!s) return;
    s = tradeState(r, s);
    if (!s.more && ['wish_wait_offers', 'wish_choose', 'wish_trade'].includes(s.key)) s.more = safe(() => gimmiOwnWish.line(r), '') || null; // п. 778; у гостя кода кабинета нет
    const mine = r.buyer_id === me(), allow = window.gimmiAuctionOfferAllowedV164(r);
    /* Главное действие, как и подпись, ждёт достоверную сводку. */
    if (!mine && s.key === 'wish_open' && !allow) Object.assign(s, { label: 'Проверяем торги…', whoText: '', hint: '', action: null });
    const a = s.action, second = s.more?.kind ? s.more : null;
    for (const button of modalNode.querySelectorAll('button[data-on-click^="openOffer("],button[data-state-action-v121^="offer:"]'))
      if (button.hidden === allow) button.hidden = !allow;
    fillBlock(block, s, second ? '' : s.more); // п. 742: кнопку как разметку не печатаем
    frameSteps(block, s);
    block.toggleAttribute('data-trade-v164', !!s.trade); // срок торгов уже в рамке: панель торгов его не повторяет (п. 762)
    const slot = block.querySelector('.state-action-v121');
    /* Главное действие — существующая кнопка карточки, перенесённая наверх; новой кнопки нет, если есть прежняя. */
    let existing = null;
    const find = sel => modalNode.querySelector(sel + '[data-adopted-v121]') || modalNode.querySelector(sel); // сначала прежняя: на компьютере блок торгов стоит раньше панели действий (п. 688)
    if (a && a.kind === 'offers') { existing = find('button.wish-next-v51'); if (existing && existing.textContent !== a.label) existing.textContent = a.label; }
    else if (a && a.kind === 'offer') { existing = find('button[data-on-click^="openOffer("]'); if (existing && existing.textContent.trim() !== a.label) { existing.textContent = a.label; existing.setAttribute('aria-label', a.label); existing.title = a.label; } }
    else if (a && a.kind === 'restore-offer') { existing = find('button[data-action="price-answer"][data-ok="1"]'); if (existing) { existing.className = 'btn block'; } }
    else if (a && a.kind === 'write') existing = find('button[data-on-click^="openBuyerChatV50("]');
    else if (a && a.kind === 'deal') existing = find('button[data-on-click^="showDeal("]');
    if (existing) adopt(block, existing);
    const own = slot.querySelector('[data-state-action-v121]');
    /* Гимми 141: «Поделиться желанием» — не срочное действие, поэтому кнопка стоит в самом низу карточки, а не над ценой. */
    const share = a && a.kind === 'share' && !existing, low = modalNode.querySelector('[data-share-bottom-v141]');
    if (share) {
      if (own) own.remove();
      if (!low) { const box = document.createElement('div'); box.className = 'share-bottom-v141'; box.dataset.shareBottomV141 = ''; box.innerHTML = actionHtml(a, true); block.parentElement.append(box); }
    } else {
      if (low) low.remove();
      if (a && !existing && !own) slot.insertAdjacentHTML('beforeend', actionHtml(a, false) + actionHtml(second, true));
    }
    if (existing && own) own.remove();
    /* Пока предложений нет, кнопка «Смотреть предложения» не нужна: она остаётся в карточке, но не занимает первый экран. */
    const nextButton = modalNode.querySelector('button.wish-next-v51');
    if (nextButton && mine) { const hide = s.key === 'wish_wait_offers' || s.key === 'wish_auction_over'; if (nextButton.hidden !== hide) nextButton.hidden = hide; }
    foldLifetime(modalNode, r, s, mine);
    /* В строке «категория · город» оставалось прежнее общее слово о состоянии («Активна», «Продавец выбран») — статус теперь один, выше. */
    const tail = modalNode.querySelector('p.muted.small>.ic-pin-v65')?.parentElement.lastChild;
    if (tail && tail.nodeType === 3) { const cut = tail.textContent.replace(/\s*·\s*(Активна|Закрыта|Продавец выбран|Сделка завершена|Сделка отменена|Срок актуальности истёк)\s*$/, ''); if (cut !== tail.textContent) tail.textContent = cut; }
  }
  /* ГИММИ 160 (концепция «Рамка», AUDIT-155): блок статуса на странице желания — большая рамка, над ним путь из четырёх шагов.
     Собранные шаги — как уголки рамки (1 — опубликовано, 2 — есть предложения, 3 — выбран продавец, 4 — сделка),
     текущий отмечен aria-current, золотая точка — если сейчас твой шаг. У закрытого и скрытого желания пути нет. */
  const FRAME_STEPS = ['Желание', 'Предложения', 'Продавец', 'Сделка'];
  function frameSteps(block, s) {
    const stage = s.stage || gimmiCore.stageOf(s.key), you = s.who === 'you' ? '1' : '0';
    if (block.dataset.stageV160 !== String(stage)) block.dataset.stageV160 = String(stage);
    if (!block.classList.contains('g-frame')) block.classList.add('g-frame');
    let path = block.previousElementSibling; if (path && !path.matches('ol.g-steps')) path = null;
    if (!stage) { if (path) path.remove(); return; }
    if (!path) {
      path = document.createElement('ol'); path.className = 'g-steps'; path.setAttribute('aria-label', 'Путь желания');
      path.innerHTML = FRAME_STEPS.map(t => `<li><span>${t}</span></li>`).join('');
      block.before(path);
    }
    if (path.dataset.stage === String(stage) && path.dataset.you === you) return;
    path.dataset.stage = String(stage); path.dataset.you = you;
    [...path.children].forEach((li, i) => {
      li.classList.toggle('is-done', i < stage);
      if (i + 1 === stage) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }
  /* Срок актуальности — настройка: сворачивается, пока до конца срока больше трёх дней. */
  function foldLifetime(modalNode, r, s, mine) {
    const panel = modalNode.querySelector('section.request-lifetime-panel'); if (!panel || !mine) return;
    const left = r.expires_at ? (Date.parse(r.expires_at) - Date.now()) / 86400000 : null, calm = s.key !== 'wish_expired' && left != null && left > 3;
    const fold = panel.parentElement && panel.parentElement.matches('details.fold-v121') ? panel.parentElement : null;
    if (!calm) { if (fold) { fold.before(panel); fold.remove(); } return; }
    if (fold) return;
    const title = ((panel.querySelector('b') || {}).textContent || 'Срок актуальности').replace(/^Желание актуально до /, 'Актуально до ');
    const wrap = document.createElement('details'); wrap.className = 'fold-v121'; wrap.dataset.foldV121 = 'lifetime';
    wrap.innerHTML = `<summary><span>Срок актуальности</span><small>${html(title)}</small></summary>`;
    panel.before(wrap); wrap.append(panel);
  }

  /* ---------- 3. Карточка предложения: статус, главное действие выше, второстепенное — в блоке ---------- */
  const SECONDARY = node => node.matches('.fit-reason-v54, .fit-summary-v41, details.offer-fit, button.mini-link[data-on-click^="openOfferHistoryV54("]') || (node.tagName === 'DIV' && !!node.querySelector(':scope > .trade-offer-tools-v55'));
  function paintOfferCards() {
    for (const card of document.querySelectorAll('article.detailed-offer[data-offer-id]')) {
      const o = list('offers').find(x => x.id === card.dataset.offerId); if (!o) continue;
      const s = offerState(o);
      let line = card.querySelector(':scope > .offer-state-v121');
      if (s) {
        const sign = s.key + '|' + s.label + '|' + s.who;
        if (!line) { line = document.createElement('p'); line.className = 'offer-state-v121'; const rank = card.querySelector(':scope > .offer-rank-v41'); if (rank) rank.after(line); else card.prepend(line); }
        if (line.dataset.signV121 !== sign) { line.dataset.signV121 = sign; line.innerHTML = chipHtml(s) + whoHtml(s); line.title = s.hint; }
      } else if (line) line.remove();
      const anchor = card.querySelector(':scope > details.offer-financial-v59'), primary = card.querySelector(':scope > .card-primary-v34');
      if (anchor && primary && primary.children.length && primary.nextElementSibling !== anchor) anchor.before(primary);
      const extra = [...card.children].filter(SECONDARY);
      if (extra.length) {
        let fold = card.querySelector(':scope > details.offer-more-v121');
        if (!fold) { fold = document.createElement('details'); fold.className = 'fold-v121 offer-more-v121'; fold.innerHTML = '<summary><span>Сверка с желанием, заметка и история</span></summary>'; card.append(fold); }
        for (const node of extra) fold.append(node);
      }
    }
  }

  /* ---------- 4. «Мои дела» → сделки ---------- */
  /* Состояние сделки для строки «Моих дел» (offer-rows-v164.js): этап или null, если сервер его не прислал. */
  function ofDeal(id) {
    const row = st.actor === me() && st.deals.get(id); if (!row) return null;
    const ctx = dealContext(list('deals').find(d => d.id === id), requestOf(row.request_id)); ctx.period = period(row.expected_from, row.expected_to);
    return dealState(row, ctx);
  }
  function paintDealsList() {
    const host = document.getElementById('activityContent'); if (!host || safe(() => activityMode !== 'deals', true)) return;
    /* Раздел пуст, потому что продавец ещё не выбран: причина и следующий шаг. */
    const empty = host.querySelector(':scope > p.empty');
    if (empty && !host.querySelector('.why-v121') && safe(() => !activityArchiveV34 && activityRoleV34 === 'buyer', false)) {
      const uid = me(), mine = list('requests').filter(r => r.buyer_id === uid && r.status === 'open' && !r.is_hidden && !localDeal(r.id) && !expired(r));
      const withOffers = mine.find(r => list('offers').some(o => o.request_id === r.id));
      if (withOffers) empty.insertAdjacentHTML('afterend', whyHtml('Сначала выбери предложение — после выбора продавца здесь появится сделка.', { kind: 'offers', id: withOffers.id, label: 'Открыть предложения' }));
      else if (mine.length) empty.insertAdjacentHTML('afterend', whyHtml('Сделка появится после выбора продавца. Пока ждём предложений по твоим желаниям.', { kind: 'mywishes', id: '', label: 'Мои желания' }));
    }
  }

  /* ---------- 5. Сделка: статус и следующий шаг вверху, причина недоступного действия ---------- */
  function paintDealDialog() {
    const panel = document.getElementById('dealFlowPanel'); if (!panel || panel.classList.contains('loader')) return;
    const next = panel.querySelector('section.deal-next-v36'), id = panel.dataset.deal; if (!next || !id) return;
    const row = st.deals.get(id);
    /* Новый аудит, п. 460: состояние («чей шаг» и одна фраза) стоит внутри карточки «сейчас», а не отдельным блоком над ней.
       Спор, закрытое общение и вопрос «Получилось?» карточка описывает сама (deal-rules-v164.js) — там состояние не дублируем. */
    let block = next.querySelector(':scope > section.deal-state-v121');
    if (!row || panel.dataset.flowOwn) { if (block && !st.loading) block.remove(); return; }
    /* ГИММИ 158 (AUDIT-031): сводка статусов отстаёт от открытой сделки — не показываем противоречивую подсказку, перечитываем. */
    const flowStage = panel.dataset.flowStage, flowAgreed = panel.dataset.flowAgreed;
    if (flowStage && (row.stage !== flowStage || Boolean(row.dispute) !== (panel.dataset.flowCase === '1') || (flowAgreed && flowAgreed !== Boolean(row.buyer_agreed) + '|' + Boolean(row.seller_agreed)))) {
      if (block) block.remove();
      if (!st.loading && Date.now() - st.at > 3000) load(true);
      return;
    }
    const local = list('deals').find(d => d.id === id), request = requestOf(row.request_id), ctx = dealContext(local, request); ctx.period = period(row.expected_from, row.expected_to);
    /* Этап на экране мог обновиться раньше, чем перечитаны состояния: тогда ждём свежих данных. */
    const shown = (panel.dataset.flowRevision || '') + '|' + (next.textContent.length - (block ? block.textContent.length : 0)); // без своего блока внутри карточки
    if (panel.dataset.seenV121 && panel.dataset.seenV121 !== shown) stale();
    panel.dataset.seenV121 = shown;
    const s = dealState(row, ctx), blocked = dealBlocked(row, ctx);
    if (!block) { block = document.createElement('section'); block.className = 'deal-state-v121'; next.prepend(block); }
    /* п. 752: пока ждём вторую сторону, серой кнопки нет — одна строка ожидания и «Написать»; кнопка появится, когда её можно нажать. */
    const why = s.why ? whyHtml(s.why, s.action) : blocked ? actionHtml({ kind: 'chat', id: row.offer_id, label: row.role === 'buyer' ? 'Написать продавцу' : 'Написать покупателю' }) : '';
    fillBlock(block, { ...s, action: null }, why);
  }

  /* ---------- 6. Уведомления: статус желания в заголовке группы ---------- */
  function paintNotifications() {
    const host = document.getElementById('noticePanelV36'); if (!host) return;
    const nodes = host.querySelectorAll('#notificationsList > .notice-group-v36'); if (!nodes.length) return;
    const shown = safe(() => noticeGroupsV36(notifications), []);
    if (shown.length !== nodes.length) return;
    shown.forEach((group, index) => {
      const summary = nodes[index].querySelector(':scope > .notif .notice-wish-v164'), r = group.rid ? requestOf(group.rid) : null; if (!summary) return;
      const uid = me(), involved = r && uid && (r.buyer_id === uid || !!localDeal(r.id) || list('offers').some(o => o.request_id === r.id && o.seller_id === uid));
      const s = involved ? wishState(r) : null; let chip = summary.querySelector('.state-chip-v121');
      if (!s) { if (chip) chip.remove(); return; }
      if (!chip) { chip = document.createElement('span'); chip.className = 'chip state-chip-v121'; summary.append(' ', chip); }
      setChip(chip, s);
    });
  }

  /* ---------- 7. Совместные покупки ---------- */
  function paintCrowd() {
    for (const card of document.querySelectorAll('article.crowd-card-v44[data-crowd-card-v43]')) {
      const c = list('crowd').find(x => x.id === card.dataset.crowdCardV43), title = card.querySelector(':scope > h3'); if (!c || !title) continue;
      const s = crowdState(c); let line = card.querySelector(':scope > .crowd-state-v121');
      if (!line) { line = document.createElement('p'); line.className = 'crowd-state-v121'; title.after(line); }
      if (line.dataset.signV121 !== s.key + s.label) { line.dataset.signV121 = s.key + s.label; line.innerHTML = chipHtml(s); }
    }
    const modalNode = overlay(), key = viewKey(); if (!modalNode || !key.startsWith('crowd:')) return;
    const detail = modalNode.querySelector('section.crowd-detail-v52'), c = list('crowd').find(x => x.id === key.slice(6)); if (!detail || !c || detail.matches('.crowd-visit-v164')) return;
    const s = crowdState(c), member = !!(c.joined || c.creator);
    let block = detail.querySelector(':scope > .crowd-block-v121');
    if (!block) { block = document.createElement('div'); block.className = 'crowd-block-v121'; detail.prepend(block); }
    const closed = s.key === 'crowd_closed' && !member && !c.bids?.some(b => b.seller_id === me());
    const why = closed ? `<div class="blocked-v121"><button type="button" class="btn block" disabled aria-describedby="crowdWhyV121">Присоединиться</button>${whyHtml(c.done ? 'Покупка уже состоялась — набор закрыт.' : 'Группа закрыта для новых участников.', s.action, 'crowdWhyV121')}</div>` : '';
    fillBlock(block, { ...s, action: null }, why);
    /* Главное действие — сразу после цены и набора; характеристики — ниже него. */
    const join = detail.querySelector(':scope > button[data-on-click^="changeCrowdV200("]'), progress = detail.querySelector(':scope > section.crowd-progress-v52'), specs = detail.querySelector(':scope > section.request-details-v51');
    const pivot = join || progress;
    if (specs && pivot && (pivot.compareDocumentPosition(specs) & Node.DOCUMENT_POSITION_PRECEDING)) pivot.after(specs);
  }

  /* ---------- 8. Причины недоступных действий ---------- */
  /* Лимит публикаций: данные — из блока лимита в форме (их вернул сервер); окончательно проверяет сервер при публикации. */
  /* Остаток публикаций берётся из ответа сервера, которым заполнен блок лимита (метка добавляется при отрисовке блока);
     если метки нет — из его текста: «Использовано N из M … Осталось K» либо прежнее «K из M публикаций осталось». */
  safe(() => {
    const base = quotaMarkupV58; if (typeof base !== 'function' || base.v121) return;
    const wrapped = function (data) { const out = base.apply(this, arguments), left = Number(data && data.remaining), limit = Number(data && data.limit); return Number.isFinite(left) && Number.isFinite(limit) ? out + `<span hidden data-quota-left-v121="${left}" data-quota-limit-v121="${limit}"></span>` : out; };
    wrapped.v121 = true; quotaMarkupV58 = wrapped;
  }, null);
  function quotaState(form) {
    const box = form.querySelector('.buyer-quota-v58'); if (!box) return null;
    const mark = box.querySelector('[data-quota-left-v121]');
    if (mark) return { left: Number(mark.dataset.quotaLeftV121), limit: Number(mark.dataset.quotaLimitV121) };
    const strong = box.querySelector('strong'), text = strong ? strong.textContent || '' : '';
    let match = /^\s*Использовано\s+(\d+)\s+из\s+(\d+)/.exec(text);
    if (match) { const rest = /Осталось\s+(\d+)/.exec(box.textContent || ''); return { left: rest ? Number(rest[1]) : Math.max(0, Number(match[2]) - Number(match[1])), limit: Number(match[2]) }; }
    match = /^\s*(\d+)\s+из\s+(\d+)\s+публикаци/.exec(text);
    return match ? { left: Number(match[1]), limit: Number(match[2]) } : null;
  }
  function paintQuota() {
    const modalNode = overlay(), form = modalNode && modalNode.querySelector('form'), box = form && form.querySelector('.buyer-quota-v58');
    if (!form || !box) return;
    const quota = quotaState(form), out = !!quota && quota.left <= 0;
    let note = form.querySelector('.quota-why-v121');
    if (out && !note) {
      box.insertAdjacentHTML('afterend', `<div class="quota-why-v121">${whyHtml('Лимит публикаций исчерпан. Опубликовать не получится, пока не начнётся новый период или не подключена подписка.', { kind: 'quota', id: '', label: 'Сведения о лимите' }, 'quotaWhyV121')}<button type="button" class="mini-link" data-state-action-v121="quota-retry:">Проверить снова</button></div>`);
    } else if (!out && note) note.remove();
    for (const button of form.querySelectorAll('button[type=submit], .wizard-actions-v59 button[data-main-action-v51]')) {
      if (out) { if (button.getAttribute('aria-describedby') !== 'quotaWhyV121') button.setAttribute('aria-describedby', 'quotaWhyV121'); if (button.type === 'submit' && button.getAttribute('aria-disabled') !== 'true') button.setAttribute('aria-disabled', 'true'); }
      else if (button.getAttribute('aria-describedby') === 'quotaWhyV121') { button.removeAttribute('aria-describedby'); button.removeAttribute('aria-disabled'); }
    }
  }
  document.addEventListener('submit', event => {
    const form = event.target; if (!form || !form.querySelector || !form.querySelector('.quota-why-v121')) return;
    const quota = quotaState(form); if (!quota || quota.left > 0) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const note = form.querySelector('.quota-why-v121'); note.scrollIntoView({ block: 'center' });
    safe(() => toast('Лимит публикаций исчерпан. Подробности — в сведениях о лимите.'), null);
  }, true);

  /* Причины для существующих недоступных кнопок без пояснения; текст показывает общий механизм (.disabled-note-v54). */
  const REASONS = [
    { test: b => /^createBuyerOrderV58\(/.test(b.getAttribute('data-on-click') || ''), reason: b => (/уже активна/i.test(b.textContent) ? 'Подписка уже действует: новая понадобится, когда закончатся публикации или срок.' : 'Оформление подписки сейчас недоступно.'), next: b => (/уже активна/i.test(b.textContent) ? null : { kind: 'support', id: '', label: 'Написать в поддержку' }) },
    { test: b => !!b.dataset.compareCountV58, label: () => 'Сравнить: отметь минимум два предложения' },
    { test: b => /^socialDo\(this,'react'/.test(b.getAttribute('data-on-click') || ''), label: b => b.textContent.trim() + ': свою запись оценить нельзя' },
    { test: b => /Page|page|offset/.test(b.getAttribute('data-on-click') || '') && /←|Назад/.test(b.textContent), label: () => 'Назад: это первая страница' },
    { test: b => /Page|page|offset/.test(b.getAttribute('data-on-click') || '') && /→|Дальше/.test(b.textContent), label: () => 'Дальше: это последняя страница' },
  ];
  function paintDisabled() {
    for (const button of document.querySelectorAll('button:disabled')) {
      if (button.dataset.whyV121 || button.closest('.blocked-v121')) continue;
      const rule = REASONS.find(r => safe(() => r.test(button), false)); if (!rule) continue;
      button.dataset.whyV121 = '1';
      if (rule.label) { button.setAttribute('aria-label', rule.label(button)); continue; }
      button.dataset.disabledReasonV54 = rule.reason(button);
      const next = rule.next ? rule.next(button) : null; if (next) button.dataset.disabledNextV121 = next.kind + ':' + (next.id || '') + '|' + next.label;
      /* Общий механизм пояснений следит только за появлением кнопок и атрибутом disabled — показываем причину сразу. */
      safe(() => enhanceDisabledV54(button.parentElement || document), null);
    }
    for (const button of document.querySelectorAll('button[data-why-v121]:not(:disabled)')) { delete button.dataset.whyV121; if (button.dataset.disabledNextV121 !== undefined) delete button.dataset.disabledNextV121; }
    /* «Следующий шаг» рядом с общей причиной: отдельная кнопка после пояснения. */
    for (const link of document.querySelectorAll('.why-step-v121')) { const note = link.previousElementSibling, button = note && note.previousElementSibling; if (!note || !note.classList.contains('disabled-note-v54') || !button || !button.disabled || !button.dataset.disabledNextV121) link.remove(); }
    for (const button of document.querySelectorAll('button:disabled[data-disabled-next-v121]')) {
      const note = button.nextElementSibling; if (!note || !note.classList.contains('disabled-note-v54')) continue;
      if (note.nextElementSibling && note.nextElementSibling.classList.contains('why-step-v121')) continue;
      const [action, label] = button.dataset.disabledNextV121.split('|');
      note.insertAdjacentHTML('afterend', `<button type="button" class="mini-link why-step-v121" data-state-action-v121="${html(action)}">${html(label)}</button>`);
    }
  }

  /* ---------- Запуск ---------- */
  let queued = false, booted = false;   // п. 114
  function paint() {
    queued = false;
    if (st.actor !== me()) reset(me()); /* выход или смена аккаунта: состояния прежнего пользователя не используются */
    if (booted && me() && document.visibilityState !== 'hidden') load(false);   /* ГИММИ 151: скрытая вкладка не опрашивает; при возвращении — stale() и загрузка */
    for (const step of [gimmiCard.paint, paintWishDetail, paintOfferCards, paintDealsList, paintDealDialog, paintNotifications, paintCrowd, paintQuota, paintDisabled]) safe(step, null);
  }
  function schedule() { if (queued) return; queued = true; requestAnimationFrame(paint); }
  function start() {
    const place = '.next-step-v58,.detailed-offer,#requestOffers,#dealFlowPanel,#noticePanelV36,.crowd-card-v44,.crowd-detail-v52,.buyer-quota-v58,#activityContent,.why-step-v121';
    gimmiCore.dom.on(records => {
      // класс и hidden меняются постоянно: нужны только открытие окна и раздела и то, что внутри своих блоков
      if (!records.length || records.some(r => r.type === 'childList' || r.attributeName === 'disabled' || r.target.matches('.overlay,.page,button'))) schedule();
    }, { attributes: ['disabled', 'hidden', 'class'], inside: place,
      match: place + ',form,.overlay,.page,button:disabled,button[data-why-v121],button[data-on-click^="openOffer("],button[data-on-click^="showDeal("],button[data-on-click^="openBuyerChatV50("],button[data-action="price-answer"],.wish-next-v51,.request-lifetime-panel,.ic-pin-v65,button[hidden]' });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { stale(); schedule(); } });
    setInterval(() => { if (document.visibilityState === 'visible' && me()) { if (st.actor !== me()) reset(me()); schedule(); } }, 15000);
    document.addEventListener('gimmi:states', schedule);
    document.addEventListener('gimmi:auctions', schedule);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else setTimeout(start, 0);
  /* CL2-FIX-12: общее обновление данных (кнопка «Обновить», возврат к экрану) сбрасывает и статусы сделок — иначе
     у покупателя до 2 минут висит «Осталось подтверждение второй стороны». */
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
  root.gimmiCore.hooks.on('refresh:done', () => { booted = true; if (me()) { stale(); void load(true); } }, { order: 120, module: 'clarity-v121' });

  /* Аудит 116, п. 735: состояние желания — вместе с окном, а не кадром позже: иначе блок сначала пустой и меняет высоту. */
  for (const point of ['request:shown', 'auction:shown']) root.gimmiCore.hooks.on(point, () => safe(paintWishDetail, null), { order: 10, module: 'clarity-v121' });

  root.gimmiDeclined = declined; // п. 779: полоса своего желания
  root.gimiStatesV121 = { trade: tradeState, wish: wishState, offer: offerState, deal: dealState, ofDeal, crowd: crowdState, blocked: dealBlocked, refresh, loaded: () => st.actor === me() && st.ok, make, paused: () => (st.actor === me() ? st.paused : []),
    asked: () => (st.actor === me() ? st.asked : []), hidden: id => (st.actor === me() && st.hidden?.find(h => h.request_id === id)) || null, extend: fn => { ext = fn; schedule(); }, row: id => (st.actor === me() ? st.deals.get(id) || st.offers.get(id) || null : null) };
})(typeof window !== 'undefined' ? window : globalThis);
