/* Гимми 95 — на главной вместо выдуманного примера показываются настоящие желания.
   Покупателю и гостю — свежие желания, на которые уже отвечают продавцы; продавцу — те, у которых ближе срок. Торопим только
   тогда, когда до конца меньше двух суток (аудит 116, п. 685).
   Карточка меняется раз в минуту, по нажатию открывается само желание. Чужие цены не показываются: их видит только автор.
   Хватает одного желания, свои тоже считаются; прежняя демонстрация остаётся, только когда открытых желаний нет совсем.
   Данные только читаются. */
(() => {
  const stage = document.querySelector('#heroV64 .stage-v64'), inner = stage?.querySelector('.stage-inner-v64');
  const tag = stage?.querySelector('.demo-tag-v64');
  const cards = inner && {
    wish: inner.querySelector('.fc-wish-v64'), o1: inner.querySelector('.fc-o1-v64'),
    o2: inner.querySelector('.fc-o2-v64'), o3: inner.querySelector('.fc-o3-v64')
  };
  if (!stage || !tag || !cards || Object.values(cards).some(card => !card)) return;

  /* 164.3.69 (п. 036): на компьютере здесь «Путь желания» — сцена скрыта, лишних запросов и работы нет. */
  const wide = matchMedia('(min-width:1024px)'), hidden = () => wide.matches;
  const MINUTE = 60000, NEED = 1, KEEP = 5;
  const demo = { tag: tag.textContent, html: Object.fromEntries(Object.entries(cards).map(([key, card]) => [key, card.innerHTML])) };
  const state = { list: [], index: 0, id: null, loading: false, asked: new Set() };

  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const now = () => typeof requestLifetimeNow === 'function' ? requestLifetimeNow() : Date.now();
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const rows = () => typeof requests !== 'undefined' && Array.isArray(requests) ? requests : [];
  const isSeller = () => {
    const id = me(); if (!id) return false;
    if (typeof profile !== 'undefined' && profile?.seller_type === 'business') return true;
    return typeof offers !== 'undefined' && Array.isArray(offers) && offers.some(offer => offer.seller_id === id);
  };
  const count = row => {
    if (typeof wishActivityV32 === 'undefined') return null;
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  const open = () => {
    const t = now();
    return rows().filter(row => row && row.status === 'open' && !row.is_hidden && !row.expired_at && String(row.title || '').trim()
      && (!row.expires_at || Date.parse(row.expires_at) > t));
  };

  /* Продавцу — те, у кого срок ближе всего к концу; остальным — сначала с откликами, потом самые свежие. */
  function pick() {
    const list = open();
    const end = row => row.expires_at ? Date.parse(row.expires_at) : Infinity;
    if (isSeller()) return list.sort((a, b) => end(a) - end(b) || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, KEEP);
    return list.sort((a, b) => (count(b) || 0) - (count(a) || 0) || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, KEEP);
  }

  /* Число предложений — тем же запросом, что и в каталоге; один раз на желание. */
  async function loadCounts() {
    if (hidden() || state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function' || typeof wishActivityV32 === 'undefined') return;
    const ids = open().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 40).map(row => row.id)
      .filter(id => !wishActivityV32.has(id) && !state.asked.has(id));
    if (!ids.length) return;
    state.loading = true; ids.forEach(id => state.asked.add(id));
    try {
      const found = new Map((await guidanceRpcV32('activity', { ids }) || []).map(row => [row.request_id, row]));
      for (const id of ids) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
    } catch { /* без числа предложений сцена показывает дату публикации */ }
    state.loading = false;
    refresh();
  }

  const el = (name, text, className) => { const node = document.createElement(name); if (className) node.className = className; node.textContent = text; return node; };
  const fill = (card, ...nodes) => card.replaceChildren(...nodes.filter(Boolean));
  function publishedDay(row) {
    const days = Math.floor((now() - Date.parse(row.created_at)) / 86400000);
    return days <= 0 ? 'Сегодня' : days === 1 ? 'Вчера' : days + ' ' + plural(days, 'день', 'дня', 'дней') + ' назад';
  }
  function left(row) {
    const ms = Date.parse(row.expires_at) - now();
    if (ms < 86400000) return 'Меньше суток';
    const days = remainingV149(row.expires_at); return days + ' ' + plural(days, 'день', 'дня', 'дней');
  }
  const soon = row => !!row.expires_at && Date.parse(row.expires_at) - now() < 2 * 86400000;

  function showDemo() {
    if (!stage.dataset.liveV95) return;
    for (const [key, card] of Object.entries(cards)) card.innerHTML = demo.html[key];
    tag.textContent = demo.tag; delete stage.dataset.liveV95; delete stage.dataset.liveWish; state.id = null;
    stage.setAttribute('aria-hidden', 'true');
    for (const name of ['role', 'tabindex', 'aria-label']) inner.removeAttribute(name);
  }

  function show(row) {
    const own = !!me() && row.buyer_id === me(), seller = isSeller() && !own, n = count(row), title = String(row.title).trim(), city = String(row.city || '').trim();
    const who = el('div', '', 'who-v64'); who.append(el('i', title.charAt(0).toUpperCase()), el('small', own ? 'Твоё желание' : city ? 'Покупатель · ' + city : 'Покупатель'));
    /* Аудит 117, п. 5: сцена говорит о торгах то же, что карточка и страница желания; пока о них не ответили — без приглашений */
    const trade = gimmiTradePhase(row), over = trade === 'ended', known = trade !== 'wait';
    const budget = Number(row.budget) > 0 ? 'Бюджет до ' + Number(row.budget).toLocaleString('ru-RU') + ' ₽' : 'Бюджет обсуждается';
    fill(cards.wish, who, el('small', 'Желание'), el('b', title), el('span', budget, 'tag-v64'), el('span', 'Открыть желание', 'open-v95'));

    if (n > 0) fill(cards.o1, el('small', 'Продавцы уже ответили'), el('b', n + ' ' + plural(n, 'предложение', 'предложения', 'предложений')), el('span', own ? 'Открой и сравни условия' : 'Автор сравнивает условия'));
    else if (over) fill(cards.o1, el('small', 'Торги завершены'), el('b', 'Ставок не было'), el('span', 'Новые предложения не принимаются'));
    else if (n === 0 && own) fill(cards.o1, el('small', 'Предложений пока нет'), el('b', 'Ждём продавцов'), el('span', 'Оно уже в каталоге'));
    else if (n === 0 && !known) fill(cards.o1, el('small', 'Опубликовано'), el('b', publishedDay(row)), el('span', 'Предложений пока нет'));
    else if (n === 0) fill(cards.o1, el('small', 'Предложений пока нет'), el('b', 'Будь первым'), el('span', 'Автор сразу увидит ответ'));
    else fill(cards.o1, el('small', 'Опубликовано'), el('b', publishedDay(row)), el('span', 'Продавцы предлагают цену'));

    const can = known && !over, hurry = seller && can && soon(row),
      badge = el('em', over ? 'Торги завершены' : trade === 'active' ? 'Идут торги' : hurry ? 'Успей предложить' : seller && can ? 'Ждёт предложений' : can ? 'Открыто для предложений' : 'Желание опубликовано');
    if (row.expires_at) fill(cards.o2, badge, el('small', seller && can ? 'Можно ответить ещё' : 'Актуально ещё'), el('b', left(row)),
      el('span', 'до ' + new Date(row.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })));
    else fill(cards.o2, badge, el('small', 'Срок'), el('b', 'Без ограничения'), el('span', 'Пока автор не выберет'));

    fill(cards.o3, el('small', 'Где нужно'), el('b', city || 'Любой город'), el('span', String(row.category || 'Категория не указана')));

    tag.textContent = hurry ? 'Скоро закроется' : 'Сейчас на ГИММИ';
    stage.dataset.liveV95 = '1'; stage.dataset.liveWish = state.id = row.id;
    if (!known) scheduleAuctionFeedLoad();
    stage.removeAttribute('aria-hidden');
    inner.setAttribute('role', 'link'); inner.tabIndex = 0; inner.setAttribute('aria-label', 'Открыть желание: ' + title);
  }

  /* Список обновляется вместе с данными; показанное желание не скачет, пока оно остаётся в списке. */
  function refresh() {
    if (hidden()) return;
    state.list = pick();
    if (state.list.length < NEED) return showDemo();
    const at = state.list.findIndex(row => row.id === state.id);
    state.index = at >= 0 ? at : 0;
    show(state.list[state.index]);
  }
  function next() {
    if (document.hidden || hidden()) return;
    state.list = pick();
    if (state.list.length < NEED) return showDemo();
    const at = state.list.findIndex(row => row.id === state.id);
    state.index = (at + 1) % state.list.length;
    const row = state.list[state.index];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(row);
    stage.classList.add('swap-v95');
    setTimeout(() => { show(row); stage.classList.remove('swap-v95'); }, 320);
  }

  const openCurrent = () => { if (state.id && typeof showRequest === 'function') showRequest(state.id); };
  inner.addEventListener('click', openCurrent);
  inner.addEventListener('keydown', event => { if (state.id && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openCurrent(); } });

  let queued = 0;
  const schedule = () => { if (!queued) queued = setTimeout(() => { queued = 0; refresh(); void loadCounts(); }, 400); };
  const feed = document.getElementById('homeRequests');
  if (feed) new MutationObserver(schedule).observe(feed, { childList: true });
  schedule();
  wide.addEventListener('change', schedule);
  document.addEventListener('gimmi:auctions', schedule);
  setInterval(next, MINUTE);
})();
