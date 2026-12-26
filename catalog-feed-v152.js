/* ГИММИ 152 — каталог желаний: лента и «Карта спроса» в разделе «Желания», «Вместе дешевле» — в «Совместной покупке» (163).
   Карточка как в макете: фото справа, бюджет и срок, число предложений, шанс сделки с объяснением, «Хочу то же».
   Слой поверх прежних модулей: фильтры, поиск, подборки, избранное, переходы, права и данные остаются прежними.
   Шанс и карта считаются на сервере (gimmi_catalog_v152) только по настоящим желаниям; людей и контакты не показывают. */
(() => {
  if (window.catalogFeedV152) return;
  const page = document.getElementById('catalog'),
    list = document.getElementById('catalogRequests');
  if (!page || !list || typeof renderCatalog !== 'function' || typeof catalogMarkupV62 !== 'function') return;

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const h = text =>
    String(text ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const words = (n, one, few, many) => n + ' ' + plural(n, one, few, many);
  const rub = gimmiCore.rubWith({ space: true });
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const me = () => (signedIn() ? user.id : null);
  const dbReady = () => typeof db !== 'undefined' && !!db;
  const onCatalog = () => typeof mode === 'undefined' || mode === 'catalog';
  const wishesKind = () => typeof catalogKindV60 === 'undefined' || catalogKindV60 === 'wishes';
  const store = (key, value) => {
    try {
      if (value == null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, value);
    } catch {
      /* хранилище недоступно */
    }
  };
  const stored = key => {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const I = {
    feed: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    map: '<path d="M9 4.5 3.5 6.8v12.7L9 17.2l6 2.3 5.5-2.3V4.5L15 6.8z"/><path d="M9 4.5v12.7M15 6.8v12.7"/>',
    stars:
      '<path d="M6.5 7.5l9-2.2M7 8.4l7.6 7.2M13.2 17.2l-6.4.7"/><circle cx="6" cy="7.4" r="2.1"/><circle cx="17.2" cy="5" r="1.6"/><circle cx="15.6" cy="16.4" r="2.6"/><circle cx="5.6" cy="18" r="1.4"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    eyeoff:
      '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.6 9.6 0 0 1 12 5c5 0 9 5 9 7a10.8 10.8 0 0 1-2.6 3.4M6.3 6.3C4.2 7.7 3 9.8 3 12c0 2 4 7 9 7a9.5 9.5 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    dots: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    heart: '<path d="M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 8a4 4 0 0 1 7 2.4C19 15.6 12 20 12 20z"/>',
    share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'
  };
  const ic = (name, cls = 'ic-v152') =>
    `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${I[name]}</svg>`;
  /* 163: вид раздела «Желания» — лента или карта спроса; «Вместе дешевле» — фильтр внутри «Совместной покупки» (catalog-v60). */
  const VIEWS = [
    ['feed', 'Списком', 'feed'],
    ['map', 'Карта спроса', 'map']
  ];
  const cheaper = () => !wishesKind() && typeof catalogJointV163 !== 'undefined' && catalogJointV163 === 'cheaper';
  const view = () => (wishesKind() ? S.tab : cheaper() ? 'stars' : null);

  const S = {
    tab: stored('gimmi-catalog-tab-v152') === 'map' ? 'map' : 'feed',
    /* новый аудит, п. 407: порядок один — в общем состоянии фильтра (catalogFilterV2321.sort), «По шансу» больше не живёт отдельно */
    get sort() {
      return typeof catalogFilterV2321 !== 'undefined' && catalogFilterV2321.sort === 'chance' ? 'chance' : 'default';
    },
    rows: [],
    cards: new Map(),
    same: new Map(),
    open: new Set(),
    loading: false,
    failedAt: 0,
    map: { days: 7, city: '', data: null, key: '', busy: false, failed: '', at: 0 },
    stars: { list: null, key: '', busy: false, failed: '', at: 0 }
  };
  let ready = false;
  const info = id => S.cards.get(id)?.info || null;
  const chanceOf = row => {
    const x = info(row.id);
    return x ? Number(x.priority) : null;
  };

  /* ---------- Разметка раздела: переключатель «Списком / Карта», заголовок ленты, панель карты и «Вместе дешевле» ---------- */
  /* Переключатель стоит в строке итогов рядом с прежним «плитка/список» (в ленте желаний тот скрыт): карта — в одно нажатие. */
  const viewRow = page.querySelector('.view-row-v69');
  const views = document.createElement('div');
  views.id = 'catalogViewV163';
  views.className = 'cview-v163';
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Вид желаний');
  views.innerHTML = VIEWS.map(
    ([key, label, icon]) =>
      `<button type="button" data-tab-v152="${key}" aria-pressed="false" aria-label="${label}" title="${label}">${ic(icon)}</button>`
  ).join('');
  (viewRow || document.getElementById('catalogFilterSummary') || list).append(views);
  const pane = document.createElement('section');
  pane.id = 'catalogPaneV152';
  pane.className = 'cpane-v152';
  pane.hidden = true;
  (viewRow || list).after(pane);
  const head = document.createElement('div');
  head.id = 'catalogFeedHeadV152';
  head.className = 'fhead-v152';
  (viewRow || document.getElementById('catalogFilterSummary') || list).before(head);
  /* «Вместе дешевле» показывается под фильтром «Совместные покупки / Вместе дешевле» */
  const placePane = v => {
    const anchor = v === 'stars' ? document.getElementById('catalogJointV163') : viewRow;
    if (anchor && pane.previousElementSibling !== anchor) anchor.after(pane);
  };

  /* Карточки в ленте каталога идут одной колонкой на телефоне и двумя на широком экране; прежний выбор «плитка/список»
     сохраняется и снова действует в разделе «Вместе» и на главной. */
  const savedView = () => {
    try {
      return localStorage.getItem('gimi-catalog-view-v69') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  };

  function paintFrame() {
    const v = view();
    views.hidden = !wishesKind();
    for (const b of views.querySelectorAll('[data-tab-v152]'))
      b.setAttribute('aria-pressed', String(wishesKind() && b.dataset.tabV152 === S.tab));
    if (v !== 'feed' && v !== 'map') {
      if (v) page.dataset.tabV152 = v;
      else delete page.dataset.tabV152;
      head.hidden = true;
      if (list.dataset.viewV69 !== savedView() && list.dataset.v152View) list.dataset.viewV69 = savedView();
      delete list.dataset.v152View;
      if (!v) {
        pane.hidden = true;
        return false;
      }
      placePane(v);
      pane.hidden = false;
      return true;
    }
    page.dataset.tabV152 = v;
    list.dataset.v152View = '1';
    if (list.dataset.viewV69 !== 'list') list.dataset.viewV69 = 'list';
    placePane(v);
    pane.hidden = v === 'feed';
    if (pane.hidden && pane.innerHTML) pane.innerHTML = '';
    head.hidden = v !== 'feed';
    return true;
  }

  /* ---------- Карточка желания: вид «строка каталога» (сама карточка — wish-card-v164.js) ---------- */
  const { ago } = gimmiCore;
  const shortDate = day => {
    const d = new Date(day + (day.length === 10 ? 'T12:00:00' : ''));
    return Number.isFinite(+d)
      ? d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '')
      : '';
  };
  function termFact(r) {
    const end = typeof purchaseEndV149 === 'function' ? purchaseEndV149(r) : '';
    if (end) {
      const today = typeof dayV149 === 'function' ? dayV149() : new Date().toISOString().slice(0, 10);
      return ['Покупка', end < today ? 'прошёл' : end === today ? 'сегодня' : 'до ' + shortDate(end)];
    }
    if (r.expires_at) return ['Актуально', 'до ' + shortDate(r.expires_at)];
    return null;
  }
  const showsSame = x => x && (x.derived ? x.n >= 2 : x.n >= 1);
  function sameFact(r) {
    const x = S.same.get(r.id);
    if (!showsSame(x)) return '';
    return `<div title="Отдельные активные запросы, созданные кнопкой «Хочу то же» с этой карточки"><span class="lbl-v152">Хотят то же</span><b>${Number(x.n)}</b></div>`;
  }
  /* 164.3.14 (аудит, п. 039): статус обработки, «почему» и место в очереди видит только продавец
     (магазин или тот, кто уже делал предложения); гостю и покупателю — короткий значок с числом предложений. */
  const sellerView = () =>
    signedIn() &&
    ((typeof profile !== 'undefined' && profile?.seller_type === 'business') ||
      (typeof offers !== 'undefined' && Array.isArray(offers) && offers.some(o => o.seller_id === me())));
  const queueText = n =>
    n ? `Предложений: <b>${n}</b> · твоё будет ${n + 1}-м` : 'Предложений пока нет — <b>твоё будет первым</b>';
  function dyn(r) {
    const mine = r.buyer_id === me(),
      x = info(r.id),
      cached = S.cards.has(r.id);
    const offered = !mine && typeof myOfferForRequest === 'function' && signedIn() && !!myOfferForRequest(r.id);
    if (mine) return '';
    if (!x) {
      if (cached) return '';
      return `<div class="wmid-v152"><span class="wslots-v152 muted">${S.failedAt ? 'Сведения недоступны <button class="mini-link" data-retry153>Повторить</button>' : 'Считаем предложения…'}</span></div>`;
    }
    const n = Math.max(0, Number(x.offers) || 0);
    if (!sellerView())
      return n
        ? `<div class="wmid-v152 wmid-lite-v164"><span class="wslots-v152 wcount-v164" title="Сколько продавцов уже ответили">${ic('check')}Предложений: <b>${n}</b></span></div>`
        : '';
    const slots = mine
      ? n
        ? `Предложений: <b>${n}</b>`
        : 'Предложений пока нет'
      : offered
        ? `${ic('check')}Ты уже предложил цену · всего предложений: <b>${Math.max(n, 1)}</b>`
        : queueText(n);
    const factors = (x.factors || []).filter(f => !String(f.t).includes('срочно') || urgentV149(r));
    const end = purchaseEndV149(r);
    const status =
      end && end < dayV149()
        ? 'Уточнить срок'
        : urgentV149(r)
          ? 'Покупка в ближайшие дни'
          : !n
            ? 'Без откликов'
            : Date.parse(r.created_at) > Date.now() - 86400000
              ? 'Новое'
              : 'Открыто';
    const chance = `<details class="wchance-v152" data-chance-v152="${h(r.id)}"${S.open.has(r.id) ? ' open' : ''}>
      <summary><b>${h(status)}</b><span class="why-l-v152">почему</span>${ic('down')}</summary>
      <div class="why-v152">${status === 'Уточнить срок' ? '<p>Желаемая дата прошла. Уточни планы покупателя.</p>' : ''}
      ${factors.map(f => `<p>${h(f.t)}</p>`).join('')}<p class="fn">Признаки актуальности — не гарантия сделки.</p></div></details>`;
    return `<div class="wmid-v152"><span class="wslots-v152">${slots}</span>${chance}</div>`;
  }
  /* Одна строка действий: главное действие, «Хочу то же» и «⋯» с остальным (напомнить, поделиться, скрыть). */
  const item = (icon, label, onclick, extra = '') =>
    `<button type="button" class="wmi-v152" role="menuitem" data-on-click="${onclick}"${extra}>${ic(icon)}<span>${label}</span></button>`;
  const more = items =>
    `<details class="wmore-v152"><summary class="btn ghost" aria-label="Ещё действия" title="Ещё действия">${ic('dots')}</summary><div class="wmenu-v152" role="menu">${items.join('')}</div></details>`;
  const label = text => `<span class="t-v152">${text}</span>`;
  const main = text => gimmiCard.icon(text) + label(text);
  function actions(r) {
    const mine = r.buyer_id === me(),
      id = h(r.id);
    const share = typeof shareWish === 'function' ? item('share', 'Поделиться', `shareWish('${id}')`) : '';
    /* На своём желании в «⋯» было бы одно действие, поэтому «Поделиться» стоит кнопкой сразу. */
    if (mine)
      return `<div class="wacts-v152"><button type="button" class="btn primary-v152" data-on-click="showRequest('${id}')">${main('Открыть желание')}</button>${share ? `<button type="button" class="btn ghost wshare-v164" aria-label="Поделиться желанием" title="Поделиться" data-action="wish-share" data-id="${id}">${ic('share')}</button>` : ''}</div>`;
    const open = r.status === 'open' && !r.is_hidden && (typeof requestIsCurrent !== 'function' || requestIsCurrent(r));
    const offered = signedIn() && typeof myOfferForRequest === 'function' && !!myOfferForRequest(r.id);
    const first = !open
      ? `<button type="button" class="btn ghost" data-on-click="showRequest('${id}')">${main('Подробнее')}</button>`
      : offered
        ? `<button type="button" class="btn ghost primary-v152" data-on-click="showRequest('${id}')">${main('Моё предложение')}</button>`
        : `<button type="button" class="btn primary-v152" data-on-click="${signedIn() && typeof quickV149 === 'function' ? 'quickV149' : 'openOffer'}('${id}')">${main('Предложить')}</button>`;
    const later =
      open && !offered && signedIn() && typeof laterV149 === 'function'
        ? item('clock', 'Напомнить позже', `laterV149('${id}')`)
        : '';
    const same = open
      ? `<button type="button" class="btn ghost same-v152" data-same-v108="${id}">${ic('plus')}${label('Хочу то же')}</button>`
      : '';
    /* 159.4 · AUDIT-104: на телефоне «Хочу то же» уходит в «⋯» (кнопка в строке скрыта стилями), на компьютере — наоборот. */
    const sameItem = open
      ? `<button type="button" class="wmi-v152 wmi-same-v159" role="menuitem" data-same-v108="${id}">${ic('plus')}<span>Хочу то же</span></button>`
      : '';
    const hide = item(
      'eyeoff',
      'Скрыть из ленты',
      signedIn() && typeof hideDiscoveryRequest === 'function' ? `hideDiscoveryRequest('${id}',this)` : 'requireAuth()',
      ' data-hide-v152'
    );
    /* 164.3.14 (п. 039): у гостя меню «⋯» нет — «Хочу то же» и «Поделиться» есть в окне желания. */
    if (!signedIn()) return `<div class="wacts-v152">${first}${same}</div>`;
    /* новый аудит, п. 426: «Слежу» и «Скрыть» открывает и сдвиг строки влево, но оба действия остаются здесь — жест сам по себе не виден */
    const follow = item('heart', typeof favorites !== 'undefined' && favorites.has?.(r.id) ? 'Не следить' : 'Следить', `toggleFavoriteFromFeed('${id}')`, ' data-follow-v164');
    return `<div class="wacts-v152">${first}${same}${more([follow, sameItem, later, share, hide].filter(Boolean))}</div>`;
  }
  const actsOf = actions;
  /* Сердечко «В избранное» — в углу фото, как в каталогах магазинов. */
  function heart(r) {
    const saved = typeof favorites !== 'undefined' && favorites.has?.(r.id),
      id = h(r.id);
    return `<button type="button" class="wfav-v152${saved ? ' is-saved' : ''}" data-favorite-kind-v45="wish" data-favorite-id-v45="${id}" aria-pressed="${!!saved}" aria-label="${saved ? 'Убрать из избранного' : 'В избранное'}" title="${saved ? 'Убрать из избранного' : 'В избранное'}" data-on-click="toggleFavoriteFromFeed('${id}')"><span aria-hidden="true">${saved ? '♥' : '♡'}</span></button>`;
  }
  function row(r, p, attrs) {
    const id = h(r.id),
      status = gimmiCard.baseStatus(r),
      term = termFact(r);
    const many = typeof quantityForV55 === 'function' && quantityForV55(r) > 1;
    const tags = [
      typeof urgentV149 === 'function' && urgentV149(r) ? '<span class="tag-v152 hot">Срочно</span>' : '',
      typeof quantityMarkupV55 === 'function' ? quantityMarkupV55(r) : '',
      typeof auctionFeedBadgeMarkup === 'function' ? auctionFeedBadgeMarkup(r) : ''
    ].join('');
    return (
      `<article class="card wish-card wcard-v152 g-wish g-wish--row" ${attrs}>` +
      /* 152.7: категория и город — полностью, без многоточий; статус справа (при нехватке места — целиком ниже). */
      `<div class="wish-top wtop-v152"><span class="pill-v152">${h(r.category || 'Другое')}</span>${p.mine || status ? gimmiCard.statusChip(p.s, p.mine ? 'Моё' : status) : ''}${p.mine && status ? gimmiCard.statusChip(null, status) : ''}${p.holdChip}</div>` +
      `<div class="whead-v152"><div class="wtxt-v152"><h3><button type="button" class="wtitle-v152" data-on-click="showRequest('${id}')">${h(r.title)}</button></h3>${p.corp}${p.keep}` +
      `<p class="wloc-v152"><span class="where-v152"><svg class="pin-v152" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>${h(r.city || 'Город не указан')}</span><span class="ago-v152"><svg class="clock-v152" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>${h(ago(r.created_at))}</span></p>` +
      `<div class="wish-meta wfacts-v152"><div class="wish-budget"><span class="lbl-v152">${many ? 'Общий бюджет' : 'Бюджет'}</span><b>до ${h(typeof money === 'function' ? money(r.budget) : rub(r.budget))}</b>${p.unit}</div><div class="price-tools153">${heart(r)}${signedIn() ? `<button type="button" aria-label="Поделиться" data-on-click="shareWish('${id}')">${ic('share')}</button>` : ''}</div>${term ? `<div><span class="lbl-v152">${term[0]}</span><b>${h(term[1])}</b></div>` : ''}<span data-wsame-v152="${id}">${sameFact(r)}</span></div>${p.group}</div>` +
      `<div class="wphoto-v152">${gimmiCard.cover(r)}</div></div>` +
      (tags ? `<div class="wtags-v152">${tags}</div>` : '') +
      (html => `<div data-wdyn-v152="${id}" data-sig="${gimmiCard.hash(html)}">${html}</div>`)(dyn(r)) +
      p.activity +
      (acts => `<div data-wact-v152="${id}" data-sig="${gimmiCard.hash(acts)}">${acts}</div></article>`)(actsOf(r))
    );
  }

  /* 164.3.14 (п. 039): место в очереди — в окне «Предложить», а не на каждой карточке ленты. */
  gimmiCore.hooks.on(
    'offer:opened',
    ({ id }) => {
      const form = document.querySelector('#modal form[data-on-submit*="sendOffer"]'),
        x = info(id);
      if (!form || !x || sellerView() || form.querySelector('.wqueue-v164')) return;
      const p = document.createElement('p');
      p.className = 'wqueue-v164 small muted';
      p.innerHTML = queueText(Math.max(0, Number(x.offers) || 0));
      form.prepend(p);
    },
    { order: 200, module: 'catalog-feed-v152' }
  );

  /* ---------- Подмена карточки и порядок «по шансу» только в ленте желаний каталога ---------- */
  window.clearFeed153 = () => {
    S.rows = [];
  };
  const baseMarkup = catalogMarkupV62;
  catalogMarkupV62 = function (rows, kind) {
    if (kind !== 'wishes' || !wishesKind() || !ready) return baseMarkup.apply(this, arguments);
    S.rows = rows;
    const out =
      S.sort === 'chance' && !remoteV138()
        ? rows
            .map((row, i) => [row, i])
            .sort(
              (a, b) =>
                (chanceOf(b[0]) ?? -1) - (chanceOf(a[0]) ?? -1) ||
                Date.parse(b[0].created_at) - Date.parse(a[0].created_at) ||
                String(b[0].id).localeCompare(String(a[0].id))
            )
            .map(x => x[0])
        : rows;
    return baseMarkup.call(this, out, kind, r => gimmiCard.html(r, 'row'));
  };

  /* ---------- Данные карточек: число предложений, шанс и «Хочу то же» ---------- */
  async function ensureCards() {
    if (S.loading) {
      S.queued = true;
      return;
    }
    if (!dbReady() || !onCatalog() || S.tab !== 'feed' || !wishesKind()) return;
    if (S.failedAt && Date.now() - S.failedAt < 60000) return;
    const now = Date.now();
    const need = S.rows
      .map(r => r.id)
      .filter(id => UUID.test(String(id)) && (!S.cards.has(id) || now - S.cards.get(id).at > 120000));
    if (!need.length) return;
    S.loading = true;
    let changed = false;
    try {
      for (let i = 0; i < need.length; i += 100) {
        const batch = need.slice(i, i + 100);
        const [cards, same] = await Promise.all([
          db.rpc('gimmi_catalog_v152', { p_action: 'cards', p_data: { ids: batch } }),
          db.rpc('gimi_same_counts_v108', { p_ids: batch }).then(
            x => x,
            () => ({ error: true })
          )
        ]);
        if (cards.error) throw cards.error;
        const at = Date.now();
        for (const id of batch) S.cards.set(id, { info: cards.data?.[id] || null, at });
        if (!same.error) for (const id of batch) S.same.set(id, same.data?.[id] || null);
        changed = true;
      }
      S.failedAt = 0;
    } catch {
      S.failedAt = Date.now();
    } finally {
      S.loading = false;
      if (S.queued) {
        S.queued = false;
        queueMicrotask(ensureCards);
      }
    }
    if (!onCatalog() || !wishesKind()) return;
    if (changed && S.sort === 'chance') renderCatalog();
    else {
      gimmiCard.paint('row');
      paintHead();
    }
  }
  /* Число предложений, признаки и действия пришли позже строки — их сверяет проход модуля карточки. */
  function fillRow(card, r) {
    const set = (box, html) => {
      const sig = gimmiCard.hash(html);
      if (!box || box.dataset.sig === sig) return;
      box.innerHTML = html;
      box.dataset.sig = sig;
    };
    set(card.querySelector('[data-wdyn-v152]'), dyn(r));
    const acts = card.querySelector('[data-wact-v152]');
    if (acts && !acts.contains(document.activeElement) && !acts.querySelector('.wmore-v152[open]')) set(acts, actsOf(r));
    const same = card.querySelector('[data-wsame-v152]'),
      fact = sameFact(r);
    if (same && same.innerHTML !== fact) same.innerHTML = fact;
  }
  gimmiCard.view('row', { html: row, fill: fillRow, state: (r, p) => p.mine || !!gimmiCard.baseStatus(r) });
  function paintHead() {
    if (S.tab !== 'feed') return;
    const rows = S.rows,
      others = rows.filter(r => r.buyer_id !== me());
    const known = others.map(r => info(r.id)).filter(Boolean);
    const zero = known.filter(x => Number(x.offers) === 0).length;
    const v76 = page.dataset.mapV76 === '1';
    const sub = !rows.length ? '' : zero ? 'Без предложений среди загруженных · ' + zero : '';
    const html =
      `<div class="fttl-v152"><h3>${v76 ? 'Бюджет × конкуренция' : 'Лента желаний'}</h3>${sub ? `<p class="small muted">${h(sub)}</p>` : ''}</div>` +
      (v76 ? '<button type="button" class="btn ghost" data-v76-off-v152>Показать карточки</button>' : '');
    if (head.dataset.sig !== html) {
      head.innerHTML = html;
      head.dataset.sig = html;
    }
    if (corpSlot) {
      // «Кто покупает» (корпоративные / частные) — в окне «Фильтры».
      const corpBar = document.getElementById('corpFilterV145');
      if (corpBar && corpBar.parentElement !== corpSlot) corpSlot.append(corpBar);
      corpSlot.hidden = !corpBar;
    }
  }

  /* ---------- Карта спроса: соты-категории в выбранном городе за период ---------- */
  async function loadMap(force) {
    const key = S.map.days + '|' + S.map.city.toLocaleLowerCase('ru');
    if (
      !dbReady() ||
      (S.map.busy && S.map.pending === key) ||
      (!force && S.map.key === key && S.map.data && Date.now() - S.map.at < 60000)
    )
      return;
    S.map.controller?.abort();
    const controller = (S.map.controller = new AbortController());
    const turn = Symbol();
    S.map.turn = turn;
    S.map.pending = key;
    S.map.data = null;
    S.map.busy = true;
    S.map.failed = '';
    paintMap();
    try {
      const request = db.rpc('gimmi_catalog_v152', { p_action: 'map', p_data: { days: S.map.days, city: S.map.city } });
      const { data, error } = await loadDeadlineV601(request.abortSignal(controller.signal), 15000, () =>
        controller.abort()
      );
      if (error) throw error;
      if (turn !== S.map.turn) return;
      S.map.data = data;
      S.map.key = key;
      S.map.at = Date.now();
    } catch {
      if (turn !== S.map.turn) return;
      S.map.failed = 'Карта спроса сейчас недоступна. Проверь интернет и повтори.';
    } finally {
      if (turn === S.map.turn) S.map.busy = false;
    }
    paintMap();
  }
  function hexes(cats) {
    const width = Math.min(820, pane.clientWidth || page.clientWidth || 360),
      cols = width < 440 ? 2 : width < 720 ? 3 : 4,
      top = Math.max(1, ...cats.map(c => Number(c.n) || 0));
    const rows = [];
    for (let i = 0; i < cats.length; i += cols) rows.push(cats.slice(i, i + cols));
    return `<div class="hex-v152" style="--cols:${cols}">${rows
      .map(
        (row, ri) =>
          `<div class="hexrow-v152${ri % 2 ? ' odd' : ''}">${row
            .map(c => {
              const n = Number(c.n) || 0,
                p = Math.round(18 + (72 * n) / top),
                free = Number(c.no_offers) || 0;
              const label = `${c.category}: ${words(n, 'желание', 'желания', 'желаний')}${free ? ', без предложений ' + free : ''}${c.budget ? ', медианный бюджет ' + rub(c.budget) : ''}. Показать в ленте`;
              return `<button type="button" class="hexcell-v152${p > 55 ? ' dark' : ''}" style="--p:${p}%" data-hex-v152="${h(c.category)}" aria-label="${h(label)}" title="${h(label)}"><span class="hc-name">${h(c.category)}</span><b>${n}</b>${c.budget ? `<span class="hc-sub">~${h(rub(c.budget))}</span>` : ''}${free ? `<i class="hc-free" aria-hidden="true">${free}</i>` : ''}</button>`;
            })
            .join('')}</div>`
      )
      .join('')}</div>`;
  }
  function paintMap() {
    if (view() !== 'map') return;
    const d = S.map.data,
      days = [
        [1, '24 часа'],
        [7, '7 дней'],
        [30, '30 дней']
      ];
    const cities = d && Array.isArray(d.cities) ? d.cities : [];
    const scope = S.map.city ? `в городе ${S.map.city}` : 'во всех городах';
    let body;
    if (S.map.failed)
      body = `<div class="empty"><p>${h(S.map.failed)}</p><button type="button" class="btn ghost" data-map-retry-v152>Повторить</button></div>`;
    else if (!d) body = '<div class="mskel-v152" aria-busy="true"><span></span><span></span><span></span></div>';
    else if (!d.cats?.length)
      body = `<div class="empty"><p>За этот период ${h(scope)} новых открытых желаний нет.</p><p class="small muted">Попробуй период подлиннее или другой город.</p></div>`;
    else
      body = `<p class="msum-v152"><b>${words(Number(d.total) || 0, 'желание', 'желания', 'желаний')}</b> ${h(scope)} · без предложений <b>${Number(d.no_offers) || 0}</b></p>${hexes(d.cats)}<p class="small muted mlegend-v152"><span class="lg-cell"></span> темнее — больше желаний · <span class="lg-free">N</span> ещё без предложений · ~ медианный бюджет. Нажми на соту — лента покажет эту категорию.</p>`;
    pane.innerHTML =
      `<div class="phead-v152"><h3>Карта спроса</h3><p class="small muted">Что ищут покупатели прямо сейчас: только открытые желания, только числа — без имён и контактов.</p></div>` +
      `<div class="mchips-v152" role="group" aria-label="Период">${days.map(([v, l]) => `<button type="button" class="chip-v152" data-days-v152="${v}" aria-pressed="${S.map.days === v}">${l}</button>`).join('')}</div>` +
      `<div class="mchips-v152 scroll" role="group" aria-label="Город"><button type="button" class="chip-v152" data-city-v152="" aria-pressed="${!S.map.city}">Все города</button>${cities.map(c => `<button type="button" class="chip-v152" data-city-v152="${h(c.city)}" aria-pressed="${S.map.city.toLocaleLowerCase('ru') === String(c.city).toLocaleLowerCase('ru')}">${h(c.city)} <span class="muted">${Number(c.n) || 0}</span></button>`).join('')}${S.map.city && !cities.some(c => String(c.city).toLocaleLowerCase('ru') === S.map.city.toLocaleLowerCase('ru')) ? `<button type="button" class="chip-v152" data-city-v152="${h(S.map.city)}" aria-pressed="true">${h(S.map.city)}</button>` : ''}</div>` +
      `<div class="mbody-v152" aria-live="polite" aria-busy="${S.map.busy}">${body}</div>` +
      (page.querySelector('[data-map-v76]')
        ? '<button type="button" class="btn ghost block mv76-v152" data-v76-on-v152>Другой разрез: бюджет × конкуренция</button>'
        : '');
  }

  /* ---------- «Вместе дешевле» (созвездия): группы покупателей, которым выгоднее купить вместе ---------- */
  const STATUS = {
    collecting: 'Сбор участников',
    offer: 'Есть предложение',
    threshold: 'Порог достигнут',
    confirming: 'Подтверждение',
    completed: 'Завершено',
    expired: 'Истекло'
  };
  async function loadStars(force) {
    const S2 = S.stars,
      city = typeof catalogFilterV2321 !== 'undefined' ? String(catalogFilterV2321.city || '').trim() : '';
    const key = me() + '|' + city;
    if (
      !signedIn() ||
      !window.starsV151 ||
      S2.busy ||
      (!force && S2.key === key && S2.list && Date.now() - S2.at < 60000)
    )
      return;
    S2.busy = true;
    S2.failed = '';
    paintStars();
    try {
      const [list, screens] = await Promise.all([
        window.starsV151.call('demand', city ? { city } : {}),
        window.starsV151.screens().catch(() => null)
      ]);
      if (key !== me() + '|' + city) return;
      S2.list = Array.isArray(list) ? list : [];
      S2.sky = screens?.sky || null;
      S2.key = key;
      S2.city = city;
      S2.at = Date.now();
    } catch (e) {
      S2.failed =
        e?.message && /[а-яё]/i.test(e.message)
          ? e.message
          : 'Группы «Вместе дешевле» сейчас недоступны. Проверь интернет и повтори.';
    } finally {
      S2.busy = false;
    }
    paintStars();
  }
  function starCard(x) {
    const st = x.stats || {},
      sky = S.stars.sky,
      active = Number(st.active) || 0,
      people = Number(st.participants) || 0;
    const pic = sky
      ? sky(x.id, {
          active,
          pending: Number(st.pending) || 0,
          interested: Math.max(0, (Number(st.interested) || 0) - people),
          w: 240,
          h: 96,
          label: words(people, 'участник', 'участника', 'участников')
        })
      : '';
    return (
      `<article class="card scard-v152">${pic ? `<div class="ssky-v152">${pic}</div>` : ''}<div class="sbody-v152"><span class="small muted">${h(STATUS[x.status] || '')}${x.place ? ' · ' + h(x.place) : ''}</span><h4>${h(x.title)}</h4>` +
      `<p class="small muted">${words(people, 'участник', 'участника', 'участников')}${st.units_interested ? ' · ' + Number(st.units_interested) + ' шт. в спросе' : ''}${st.budget_min ? ` · бюджеты ${h(rub(st.budget_min))}–${h(rub(st.budget_max))}` : ''}</p>` +
      (x.my_offer
        ? `<p class="small"><b>Твоё предложение:</b> ${x.my_offer.current_price != null ? 'сейчас ' + h(rub(x.my_offer.current_price)) : 'ступень ещё не набрана'}</p>`
        : '') +
      `<button type="button" class="btn ghost block" data-sv151-open="${h(x.id)}">Открыть</button></div></article>`
    );
  }
  function paintStars() {
    if (view() !== 'stars') return;
    const S2 = S.stars,
      intro = `<div class="phead-v152"><h3>Вместе дешевле</h3><p class="small muted">Покупатели с похожими желаниями объединяются в группу — продавец даёт цену ниже за объём, и всем выходит дешевле. Чем больше участников, тем ниже ступень цены.</p></div>`;
    if (!signedIn()) {
      pane.innerHTML =
        intro +
        '<div class="empty sguest-v152"><p>Войди, чтобы видеть группы покупателей, присоединяться к ним и делать групповые предложения.</p><button type="button" class="btn" data-stars-login-v152>Войти</button></div>';
      return;
    }
    if (!window.starsV151) {
      pane.innerHTML = intro + '<div class="empty"><p>Раздел «Вместе дешевле» сейчас недоступен.</p></div>';
      return;
    }
    let body;
    if (S2.failed)
      body = `<div class="empty"><p>${h(S2.failed)}</p><button type="button" class="btn ghost" data-stars-retry-v152>Повторить</button></div>`;
    else if (!S2.list) body = '<div class="mskel-v152" aria-busy="true"><span></span><span></span></div>';
    else if (!S2.list.length)
      body = `<div class="empty"><p>Сейчас нет открытых групп${S2.city ? ' в городе ' + h(S2.city) : ''}.</p><p class="small muted">Группа появляется, когда хотя бы трое покупателей ищут похожий товар в одном городе или регионе с похожим бюджетом.</p></div>`;
    else
      body = `<p class="small muted">Только числа: участники, объём и округлённые бюджеты — без имён и ссылок на желания.${S2.city ? ' Город из фильтров: ' + h(S2.city) + '.' : ''}</p><div class="scards-v152">${S2.list.map(starCard).join('')}</div>`;
    pane.innerHTML =
      intro +
      `<div class="sacts-v152"><button type="button" class="btn ghost" data-stars-mine-v152>Мои группы</button></div><div aria-live="polite" aria-busy="${S2.busy}">${body}</div>`;
  }

  /* ---------- Каталог: прежняя отрисовка + вкладки ---------- */
  /* ГИММИ 159 (AUDIT-023): подписчик catalog:after вместо обёртки renderCatalog. */
  gimmiCore.hooks.on(
    'catalog:after',
    ctx => {
      if (ctx.error || !ready) return;
      try {
        if (paintFrame()) {
          const v = view();
          if (v === 'feed') {
            paintHead();
            void ensureCards();
          } else if (v === 'map') {
            paintMap();
            if (onCatalog()) void loadMap();
          } else {
            paintStars();
            if (onCatalog()) void loadStars();
          }
        }
      } catch (e) {
        if (typeof console !== 'undefined') console.warn('catalog v152', e);
      }
    },
    { order: 300, module: 'catalog-feed-v152' }
  );
  function setTab(tab) {
    /* прежнее имя вкладки «Вместе дешевле» ведёт в «Совместную покупку» */
    if (tab === 'stars') {
      if (typeof catalogSectionsV163 !== 'undefined') catalogSectionsV163.setJoint('cheaper');
      return;
    }
    if (!VIEWS.some(t => t[0] === tab)) return;
    S.tab = tab;
    store('gimmi-catalog-tab-v152', tab);
    if (!wishesKind() && typeof setCatalogKindV60 === 'function') setCatalogKindV60('wishes');
    else renderCatalog();
    if (tab !== 'feed') pane.scrollIntoView?.({ block: 'nearest' });
  }

  /* ---------- Действия ---------- */
  page.addEventListener('click', event => {
    if (event.target.closest?.('[data-retry153]')) {
      S.failedAt = 0;
      void ensureCards();
      return;
    }
    const t = event.target.closest?.(
      'button[data-tab-v152],[data-days-v152],[data-city-v152],[data-hex-v152],[data-map-retry-v152],[data-stars-retry-v152],[data-stars-login-v152],[data-stars-mine-v152],[data-v76-on-v152],[data-v76-off-v152]'
    );
    if (!t || !page.contains(t)) return;
    if (t.dataset.tabV152) {
      if (t.dataset.tabV152 === 'feed' && S.tab === 'feed' && page.dataset.mapV76 === '1')
        page.querySelector('[data-map-v76]')?.click();
      return setTab(t.dataset.tabV152);
    }
    if (t.dataset.daysV152) {
      S.map.days = Number(t.dataset.daysV152) || 7;
      return void loadMap();
    }
    if (t.matches('[data-city-v152]')) {
      S.map.city = t.dataset.cityV152 || '';
      return void loadMap();
    }
    if (t.matches('[data-map-retry-v152]')) return void loadMap(true);
    if (t.matches('[data-stars-retry-v152]')) return void loadStars(true);
    if (t.matches('[data-stars-login-v152]')) {
      if (typeof requireAuth === 'function') requireAuth();
      return;
    }
    if (t.matches('[data-stars-mine-v152]')) return void window.starsV151?.openMine?.();
    if (t.matches('[data-v76-on-v152]')) {
      S.tab = 'feed';
      store('gimmi-catalog-tab-v152', 'feed');
      if (page.dataset.mapV76 !== '1') page.querySelector('[data-map-v76]')?.click();
      else renderCatalog();
      return;
    }
    if (t.matches('[data-v76-off-v152]')) {
      page.querySelector('[data-map-v76]')?.click();
      return;
    }
    if (t.dataset.hexV152 != null && typeof catalogFilterV2321 !== 'undefined') {
      const f = catalogFilterV2321;
      f.category = t.dataset.hexV152;
      f.brand = '';
      f.model = '';
      f.details = {};
      if (S.map.city) f.city = S.map.city;
      if (typeof toast === 'function')
        toast(`Лента: ${t.dataset.hexV152}${S.map.city ? ', ' + S.map.city : ''}. Условие можно убрать в фильтрах.`);
      setTab('feed');
      list.scrollIntoView?.({ block: 'start' });
    }
  });
  /* 157.11 · CL2-UX-05: «Кто покупает» — внутри окна «Фильтры», над лентой остаются поиск и один ряд чипов.
     Новый аудит, п. 407: порядок ленты — один ряд в том же окне (index.src.html), отдельного списка «По приоритету» больше нет. */
  const filterBox = document.querySelector('#catalogFilterOverlayV2321 .mobile-filter-content');
  let corpSlot = null;
  if (filterBox) {
    corpSlot = document.createElement('div');
    corpSlot.id = 'catalogCorpSlotV157';
    corpSlot.className = 'fsort-slot-v157';
    corpSlot.hidden = true;
    corpSlot.innerHTML = '<div class="mobile-filter-label">Кто покупает</div>';
    filterBox.insertBefore(corpSlot, filterBox.querySelector('#catalogAuctionTools'));
  }
  list.addEventListener(
    'toggle',
    event => {
      const d = event.target;
      if (!d.matches?.('[data-chance-v152]')) return;
      if (d.open) S.open.add(d.dataset.chanceV152);
      else S.open.delete(d.dataset.chanceV152);
    },
    true
  );
  gimmiCore.actions.on('wish-share', el => shareWish(el.dataset.id));
  /* Меню «⋯»: закрывается после выбора, при нажатии вне меню и по Esc; открыто только одно. */
  document.addEventListener('click', event => {
    for (const d of list.querySelectorAll('.wmore-v152[open]'))
      if (!d.contains(event.target) || event.target.closest('.wmi-v152')) d.open = false;
  });
  list.addEventListener(
    'toggle',
    event => {
      const d = event.target;
      if (!d.matches?.('.wmore-v152') || !d.open) return;
      for (const other of list.querySelectorAll('.wmore-v152[open]')) if (other !== d) other.open = false;
    },
    true
  );
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const d = list.querySelector('.wmore-v152[open]');
    if (!d) return;
    d.open = false;
    d.querySelector('summary')?.focus();
  });
  /* Нажатие на свободное место карточки открывает желание — как раньше в плитке. */
  list.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const card = event.target.closest?.('.wcard-v152[data-wish-id]');
    if (!card || event.target.closest('button,a,input,select,textarea,label,details,summary')) return;
    if (typeof showRequest === 'function') showRequest(card.dataset.wishId);
  });
  list.addEventListener('keydown', event => {
    const card = event.target;
    if (event.key === 'Enter' && card.matches?.('.wcard-v152[data-wish-id]') && typeof showRequest === 'function') {
      event.preventDefault();
      showRequest(card.dataset.wishId);
    }
  });
  /* Предложения продавца приходят своим запросом и могут прийти позже ленты: тогда обновляем строку и кнопки карточек. */
  let offersRef = null;
  setInterval(() => {
    if (
      !ready ||
      document.hidden ||
      !onCatalog() ||
      view() !== 'feed' ||
      typeof offers === 'undefined' ||
      offers === offersRef
    )
      return;
    offersRef = offers;
    gimmiCard.paint('row');
  }, 1500);
  /* Ширина влияет на число сот в ряду. */
  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (view() === 'map' && onCatalog()) paintMap();
    }, 200);
  });

  /* ---------- 159.4 · AUDIT-104: фильтры — левой колонкой на широком экране ----------
     Та же панель «Фильтры желаний»: от 1180 px она переносится из окна в колонку слева от ленты и всегда открыта;
     уже экран — возвращается в окно. Состояние фильтров общее (catalogFilterV2321), черновик колонки — его копия. */
  const wideV159 = matchMedia('(min-width:1180px)');
  let sideV159 = null;
  const byIdV159 = id => document.getElementById(id);
  function primeSideV159() {
    try {
      catalogDraftV2321 = { ...catalogFilterV2321, details: { ...(catalogFilterV2321.details || {}) } };
      byIdV159('catalogCityV2321').value = catalogDraftV2321.city || '';
      byIdV159('catalogMinV2321').value = catalogDraftV2321.min || '';
      byIdV159('catalogMaxV2321').value = catalogDraftV2321.max || '';
      drawCatalogFilterChoicesV2321();
    } catch (e) {
      gimmiCore.report('catalog_side_prime', 'catalog-feed-v152', e);
    }
  }
  function placeSideV159() {
    const overlay = byIdV159('catalogFilterOverlayV2321'),
      cat = byIdV159('catalog');
    const sheet = document.querySelector(
      '#catalogFilterOverlayV2321 > .mobile-filter-sheet, #catalogSideV159 > .mobile-filter-sheet'
    );
    if (!overlay || !cat || !sheet) return;
    /* innerWidth — на случай, когда браузер сообщает о смене ширины позже (WebKit): колонка только на широком экране сейчас */
    if (wideV159.matches && innerWidth >= 1180) {
      if (!sideV159) {
        sideV159 = document.createElement('aside');
        sideV159.id = 'catalogSideV159';
        sideV159.className = 'cside-v159';
      }
      if (sideV159.parentNode !== cat) cat.prepend(sideV159);
      if (sheet.parentNode !== sideV159) {
        if (!overlay.hidden) closeCatalogFiltersV2321();
        sheet.setAttribute('role', 'region');
        sheet.removeAttribute('aria-modal');
        sideV159.append(sheet);
      }
      document.body.classList.add('cside-on-v159');
      if (!catalogDraftV2321) primeSideV159();
    } else if (sheet.parentNode === sideV159) {
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      overlay.append(sheet);
      document.body.classList.remove('cside-on-v159');
      if (overlay.hidden) catalogDraftV2321 = null; // окно уже открыто — черновик нужен ему
    }
  }
  wideV159.addEventListener('change', placeSideV159);
  /* После «Показать желания» окно закрывается и черновик сбрасывается — в колонке готовим новый */
  gimmiCore.hooks.on('catalog:after', placeSideV159, { module: 'catalog-feed-v152' });
  /* Кнопка «Все категории» на главной открывает окно; на широком экране вместо окна — колонка */
  const overlayV159 = byIdV159('catalogFilterOverlayV2321');
  if (overlayV159)
    new MutationObserver(() => {
      if (overlayV159.hidden || !document.body.classList.contains('cside-on-v159')) return;
      placeSideV159(); // экран мог уже сузиться, а событие смены ширины ещё не пришло — тогда панель возвращается в окно
      if (document.body.classList.contains('cside-on-v159')) {
        overlayV159.hidden = true;
        document.body.classList.remove('filter-open-v232');
      }
      byIdV159('catalogCityV2321')?.focus({ preventScroll: true });
    }).observe(overlayV159, { attributes: true, attributeFilter: ['hidden'] });

  /* ---------- Новый аудит, п. 407: фильтры на один экран ----------
     Лист — строки «название · значение», один ряд порядка, «Кто покупает» и два переключателя торгов (разметка — index.src.html).
     На компьютере колонка открыта всегда, поэтому условие действует сразу: поменял поле или выбрал значение — лента перестроилась;
     набор в поле ждёт паузу 0,4 с, неверный диапазон не применяется (поле уже подсвечено — filters-comfort-v54). */
  gimmiCore.style(
    'catalog-filters-v164',
    '#catalogSortChoicesV2321,.fsort-slot-v157 .corp-filter-v145{display:flex;flex-wrap:wrap;gap:6px;overflow:visible}' +
      '#catalogSortChoicesV2321>.g-chip,.fsort-slot-v157 .corp-filter-btn-v145{flex:1 1 auto;justify-content:center;padding-inline:8px}' +
      '.cside-v159 .mobile-filter-footer>.btn:last-child,.cside-v159 .filter-coverage-v54{display:none}' +
      '#catalogAppliedFiltersV54>.g-chip{flex:0 1 auto;min-width:0;white-space:normal;text-align:left}',
    'screens'
  );
  const sheetV164 = byIdV159('catalogCityV2321')?.closest('.mobile-filter-sheet');
  const dockedV164 = () => document.body.classList.contains('cside-on-v159');
  let sideTimer = 0,
    sideSeen = '';
  const sideSig = f =>
    JSON.stringify([f.category, f.city, f.brand, f.model, f.sort].map(x => x || '').concat(String(f.min ?? ''), String(f.max ?? ''), Object.entries(f.details || {}).filter(x => x[1] !== '' && x[1] != null).sort()));
  const sideNext = () => {
    const d = catalogDraftV2321;
    return { ...d, details: { ...(d.details || {}) }, city: byIdV159('catalogCityV2321').value.trim(), min: byIdV159('catalogMinV2321').value, max: byIdV159('catalogMaxV2321').value };
  };
  function applySide() {
    sideTimer = 0;
    const d = catalogDraftV2321;
    if (!d) return;
    byIdV159('brandLabelV164').textContent = [d.brand, d.model].filter(Boolean).join(' ') || 'Любая';
    if (!dockedV164()) return;
    const next = sideNext(),
      low = byIdV159('catalogMinV2321'),
      high = byIdV159('catalogMaxV2321');
    /* кнопки «Показать» в колонке нет — о неверной сумме говорит само поле */
    for (const field of [low, high])
      if (field.validity.valid) clearFieldErrorV54(field);
      else fieldErrorV54(field);
    if (next.min !== '' && next.max !== '' && Number(next.min) > Number(next.max)) fieldErrorV54(high, 'Цена до должна быть не меньше цены от');
    if (!filterRangeValidV54(next) || sideSig(next) === sideSig(catalogFilterV2321)) return;
    sideSeen = sideSig(next);
    Object.assign(catalogFilterV2321, next);
    renderCatalog();
  }
  for (const type of ['input', 'change', 'click'])
    sheetV164?.addEventListener(type, event => {
      clearTimeout(sideTimer);
      sideTimer = setTimeout(applySide, event.type === 'input' ? 400 : 0);
    });
  gimmiCore.hooks.on(
    'catalog:after',
    () => {
      if (corpSlot && !wishesKind()) corpSlot.hidden = true;
      if (!dockedV164() || !catalogDraftV2321) return;
      /* условие сняли меткой над лентой или сменили извне (сохранённый поиск, карта, цена из запроса) — колонка показывает то, что действует;
         фоновая перерисовка без смены условий колонку не трогает (незаконченный ввод остаётся) */
      const now = sideSig(catalogFilterV2321);
      if (now === sideSeen) return;
      clearTimeout(sideTimer);
      sideTimer = 0;
      sideSeen = now;
      primeSideV159();
    },
    { order: 310, module: 'catalog-feed-v152' }
  );

  /* ---------- Новый аудит, п. 426: сдвиг строки влево открывает «Слежу» и «Скрыть» ----------
     Только касание, только вошедшему (гостю «Скрыть» недоступно), только строка каталога. Вертикальную прокрутку ведёт сам браузер
     (touch-action: pan-y) и забирает жест себе — тогда строка не трогается. Вправо жест не занят, касание у края экрана не берём:
     там системные «назад» и «вперёд». Кнопки — одна общая панель под сдвинутой строкой, в разметку карточки ничего не добавляется.
     Оба действия есть и в «⋯»; при «меньше движения» строка встаёт на место без пружины, а подсказка — текстом. */
  const SW = { wide: 164, card: null, id: '', x: 0, open: false, drag: null, panel: null, endAt: 0, hinted: false, timer: 0 };
  const stillV164 = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motionV64 === 'off';
  const springV164 = () => (stillV164() ? 'none' : '.38s cubic-bezier(.2,1.4,.4,1)');
  gimmiCore.style(
    'catalog-swipe-v164',
    '#catalogRequests>.g-wish--row{touch-action:pan-y pinch-zoom}' +
      '.wswipe-v164{position:fixed;z-index:1;display:flex;justify-content:flex-end;gap:8px;overflow:hidden;box-sizing:border-box}' +
      '.wswipe-v164>button{flex:0 0 74px;display:grid;place-content:center;justify-items:center;gap:6px;padding:0;border:0;border-radius:var(--g-radius-md,14px);background:var(--g-mist);color:var(--g-green);font:inherit;font-size:14px;font-weight:600;cursor:pointer}' +
      '.wswipe-v164>button:first-child{background:var(--g-pine);color:var(--g-surface)}' +
      '.wswipe-v164>button[aria-pressed=true] svg{fill:currentColor}' +
      '.wswipe-v164>button:focus-visible{outline:3px solid var(--g-green);outline-offset:-3px}' +
      '.wswipe-v164 svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
      '@media (pointer:coarse){#catalog.swipe-v164 #catalogRequests>.g-wish--row .wfav-v152:not(.is-saved){display:none}}',
    'screens'
  );
  const swipeRow = t => t.closest?.('#catalogRequests > .g-wish--row');
  function swipePanel() {
    if (SW.panel) return SW.panel;
    const el = document.createElement('div');
    el.className = 'wswipe-v164';
    el.hidden = true;
    el.innerHTML = `<button type="button" data-action="swipe-follow">${ic('heart', '')}<span>Слежу</span></button><button type="button" data-action="swipe-hide">${ic('eyeoff', '')}<span>Скрыть</span></button>`;
    document.body.append(el);
    return (SW.panel = el);
  }
  function swipeSet(x, smooth) {
    const card = SW.card,
      panel = swipePanel();
    if (!card) return;
    SW.x = x;
    card.style.transition = smooth ? 'translate ' + springV164() : 'none';
    card.style.translate = x ? x + 'px 0' : '';
    panel.style.transition = smooth ? 'width ' + springV164() : 'none';
    panel.style.width = Math.max(0, -x) + 'px';
  }
  function swipeTake(card) {
    if (SW.card === card) return; // панель уже стоит под этой строкой
    swipeClose(true);
    const box = card.getBoundingClientRect(),
      panel = swipePanel();
    SW.card = card;
    SW.id = card.dataset.wishId || '';
    panel.style.top = box.top + 'px';
    panel.style.height = box.height + 'px';
    panel.style.right = Math.max(0, document.documentElement.clientWidth - box.right) + 'px';
    panel.firstElementChild.setAttribute('aria-pressed', String(typeof favorites !== 'undefined' && !!favorites.has?.(SW.id)));
    panel.hidden = false;
  }
  function swipeClose(now) {
    const card = SW.card;
    if (!card) return;
    SW.open = false;
    swipeSet(0, !now);
    const done = () => {
      if (SW.card !== card || SW.x || SW.drag?.on) return; // палец ещё может лежать на экране (долгое касание мимо) — это не новый сдвиг
      card.style.transition = '';
      swipePanel().hidden = true;
      SW.card = null;
      SW.id = '';
    };
    if (now || stillV164()) done();
    else setTimeout(done, 420);
  }
  list.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary || !signedIn() || !wishesKind()) return;
    const card = swipeRow(event.target);
    if (!card || event.clientX < 24 || event.clientX > innerWidth - 24) return;
    SW.drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, from: SW.open && SW.card === card ? -SW.wide : 0, on: false, shut: SW.endAt === event.timeStamp };
  });
  list.addEventListener('pointermove', event => {
    const d = SW.drag;
    if (!d || event.pointerId !== d.id) return;
    const dx = event.clientX - d.x,
      dy = event.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) return void (SW.drag = null); // это прокрутка
      if (Math.abs(dx) < 10) return;
      if (dx > 0 && !d.from) return void (SW.drag = null); // вправо жест не занят
      d.on = true; // касание и так ведёт тот узел, с которого началось, — отдельно захватывать указатель не нужно
      swipeTake(d.card);
    }
    d.v = (event.clientX - (d.last ?? d.x)) / Math.max(1, event.timeStamp - (d.at || 0)); // скорость пальца — для общего решения gimmiCore.flung (п. 435)
    d.last = event.clientX;
    d.at = event.timeStamp;
    const x = Math.min(0, d.from + dx);
    swipeSet(x < -SW.wide ? -SW.wide - (-SW.wide - x) * 0.3 : x, false); // дальше кнопок — с сопротивлением
  });
  const swipeEnd = event => {
    const d = SW.drag;
    if (!d || event.pointerId !== d.id) return;
    SW.drag = null;
    SW.endAt = d.on || d.from || d.shut ? event.timeStamp : SW.endAt; // shut: это касание закрыло кнопки другой строки — и долгое тоже ничего не нажмёт
    if (!d.on) return void (d.from && swipeClose()); // касание открытой строки просто закрывает кнопки
    const v = event.timeStamp - d.at > 90 ? 0 : d.v; // палец остановился — скорости нет
    const open = event.type === 'pointerup' && (d.from ? !gimmiCore.flung(SW.x + SW.wide, v, SW.wide) : gimmiCore.flung(-SW.x, -v, SW.wide));
    if (!open) return void swipeClose();
    SW.open = true;
    swipeSet(-SW.wide, true); // упругий доезд до кнопок
  };
  list.addEventListener('pointerup', swipeEnd);
  list.addEventListener('pointercancel', swipeEnd);
  /* палец отпущен после сдвига или кнопки закрыты касанием мимо — это не нажатие на то, что оказалось под пальцем */
  list.addEventListener('click', event => {
    if (!SW.endAt || event.timeStamp - SW.endAt > 350) return;
    event.stopPropagation();
    event.preventDefault();
  }, true);
  document.addEventListener('pointerdown', event => {
    if (event.isPrimary) SW.drag = null; // прежнее касание могло оборваться без pointerup (строку перерисовали под пальцем)
    if (!SW.card || event.target.closest?.('.wswipe-v164') || swipeRow(event.target) === SW.card) return;
    if (SW.open) SW.endAt = event.timeStamp;
    swipeClose();
  }, true);
  addEventListener(
    'scroll',
    () => {
      if (SW.card && !SW.drag) swipeClose(true);
      if (!SW.hinted && !SW.timer && onCatalog()) SW.timer = setTimeout(swipeHint, 700);
    },
    { passive: true }
  );
  gimmiCore.hooks.on('navigate:before', () => swipeClose(true), { module: 'catalog-feed-v152' });
  gimmiCore.actions.on('swipe-follow', () => {
    const id = SW.id,
      was = favorites.has(id);
    swipeClose(true);
    if (!id) return;
    Promise.resolve(toggleFavoriteFromFeed(id))
      .then(() => {
        if (!was && favorites.has(id) && typeof offerUndoV57 === 'function') offerUndoV57('Слежу за желанием', () => toggleFavoriteFromFeed(id));
      })
      .catch(error => gimmiCore.report('swipe_follow', 'catalog-feed-v152', error));
  });
  gimmiCore.actions.on('swipe-hide', el => {
    const id = SW.id;
    swipeClose(true);
    if (id && typeof hideDiscoveryRequest === 'function') Promise.resolve(hideDiscoveryRequest(id, el)).catch(error => gimmiCore.report('swipe_hide', 'catalog-feed-v152', error));
  });
  /* первый раз — показать жест: верхняя строка на миг сдвигается и возвращается (при «меньше движения» — одна строка текста) */
  function swipeHint() {
    SW.timer = 0;
    if (SW.hinted) return;
    if (!matchMedia('(pointer:coarse)').matches) return void (SW.hinted = true); // без касаний жеста нет — и подсказывать нечего
    if (SW.card || !signedIn() || !onCatalog() || !wishesKind() || S.tab !== 'feed') return;
    /* строка, которая сейчас на виду (шапка каталога на телефоне высокая — первая строка может начинаться у нижнего края) */
    const card = [...list.querySelectorAll(':scope > .g-wish--row')].slice(0, 12).find(c => {
      const box = c.getBoundingClientRect();
      return box.top >= 60 && box.top <= innerHeight - 200;
    });
    if (!card) return; // ни одной строки на виду — попробуем после прокрутки
    SW.hinted = true;
    try {
      if (localStorage.getItem('gimmi-swipe-hint-v164')) return;
      localStorage.setItem('gimmi-swipe-hint-v164', '1');
    } catch {
      return; /* хранилище недоступно — подсказку не показываем, чтобы не повторять её каждый раз */
    }
    if (stillV164()) return void toast('Сдвинь строку влево — «Слежу» или «Скрыть»');
    swipeTake(card);
    swipeSet(-74, true);
    setTimeout(() => void (SW.card === card && !SW.open && !SW.drag && swipeClose()), 900);
  }
  gimmiCore.hooks.on(
    'catalog:after',
    () => {
      page.classList.toggle('swipe-v164', signedIn());
      swipeClose(true);
      if (!SW.hinted && !SW.timer) SW.timer = setTimeout(swipeHint, 1200);
    },
    { order: 330, module: 'catalog-feed-v152' }
  );

  /* ---------- Новый аудит, п. 417: поиск сам исправляет запрос, когда точных совпадений ноль ----------
     Порядок: цена («до 4000») уходит из слов в бюджет; чужая раскладка переводится; для слова с опечаткой база подбирает
     похожее из названий и категорий (gimmi_search_fix). Поле поиска не трогаем: человек видит свой текст, а над лентой —
     «Показаны желания по запросу «велосипед» · Искать «велосипида»». Исправленный запрос лежит в data-fix-v164 поля:
     его читают renderCatalog и filterStateV54. Верный запрос сюда не попадает: исправляем только при нуле совпадений. */
  const FX = { tried: new Set(), from: '', back: null, timer: 0, busy: '', plan: null };
  const KEYS_EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`",
    KEYS_RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';
  const flipKeys = text => {
    const low = text.toLowerCase(),
      toRu = /[a-z]/.test(low) && !/[а-яё]/.test(low);
    if (!toRu && (!/[а-яё]/.test(low) || /[a-z]/.test(low))) return '';
    const from = toRu ? KEYS_EN : KEYS_RU,
      to = toRu ? KEYS_RU : KEYS_EN;
    return [...low].map(c => (from.includes(c) ? to[from.indexOf(c)] : c)).join('');
  };
  /* «букет до 4000», «от 2 тыс до 5к» → слова отдельно, суммы отдельно */
  const PRICE = /(?:^|\s)(до|не дороже|дешевле|от)\s*(\d(?:[\d \u00a0]*\d)?)(к(?![а-яё])|\s*тыс\.?|\s*млн)?\s*(?:₽|руб(?:лей|ля|\.)?|р\.?(?![а-яё]))?(?=\s|$)/i;
  const priceOut = text => {
    const out = { text };
    for (let m, i = 0; i < 2 && (m = out.text.match(PRICE)); i++) {
      const sum = Math.round(parseFloat(m[2].replace(/[\s\u00a0]/g, '')) * (/млн/i.test(m[3] || '') ? 1e6 : m[3] ? 1e3 : 1));
      if (!(sum >= 1 && sum <= 1e9)) break;
      out[/^от$/i.test(m[1]) ? 'min' : 'max'] = String(sum);
      out.text = out.text.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    }
    return out.text !== text && out.text.length > 1 ? out : null;
  };
  const fixWords = text => (text ? searchWordsV149(text).split(' ').filter(Boolean) : []);
  async function fixPlan(raw) {
    const cut = priceOut(raw),
      text = cut ? cut.text : raw,
      alt = flipKeys(text);
    let known = null;
    try {
      const { data, error } = await db.rpc('gimmi_search_fix', { p_words: [...new Set([...fixWords(text), ...fixWords(alt)])].slice(0, 12) });
      if (error) throw error;
      known = new Map((data || []).map(x => [x.word, x]));
    } catch (e) {
      gimmiCore.report('search_fix', 'catalog-feed-v152', e);
    }
    /* база недоступна — пробуем по очереди то, что умеем сами: цену и раскладку */
    if (!known) return [cut && text, alt].filter(Boolean).map(q => ({ q, cut }));
    const sure = t => fixWords(t).length > 0 && fixWords(t).every(w => known.get(w)?.known);
    const mend = t => {
      let fixed = 0,
        lost = !t;
      const out = t.split(/\s+/).map(token => {
        const w = fixWords(token),
          k = w.length === 1 ? known.get(w[0]) : null;
        if (w.every(x => known.get(x)?.known)) return token;
        if (k?.near) return fixed++, k.near;
        lost = true;
        return token;
      });
      return fixed && !lost ? out.join(' ') : '';
    };
    const q = (cut && sure(text) && text) || (sure(alt) && alt) || mend(text) || mend(alt);
    return q ? [{ q, cut }] : [];
  }
  const fixInput = () => byIdV159('search');
  const fixKey = raw => [raw, catalogFilterV2321.city, catalogFilterV2321.category, catalogFilterV2321.min, catalogFilterV2321.max].join('|');
  function fixDrop(asIs) {
    const input = fixInput(),
      was = !!input?.dataset.fixV164;
    if (FX.back) Object.assign(catalogFilterV2321, FX.back);
    if (asIs && FX.from) FX.tried.add(fixKey(FX.from));
    if (input) delete input.dataset.fixV164;
    FX.from = '';
    FX.back = FX.plan = null;
    return was;
  }
  function fixTry() {
    const input = fixInput(),
      next = FX.plan?.shift();
    if (!input || !next) return fixDrop(true) && renderCatalog();
    if (FX.back) Object.assign(catalogFilterV2321, FX.back);
    FX.back = next.cut ? { min: catalogFilterV2321.min, max: catalogFilterV2321.max } : null;
    if (next.cut) Object.assign(catalogFilterV2321, next.cut.min ? { min: next.cut.min } : {}, next.cut.max ? { max: next.cut.max } : {});
    input.dataset.fixV164 = next.q;
    renderCatalog();
  }
  function fixNote() {
    const input = fixInput(),
      shown = input?.dataset.fixV164 || '';
    let note = byIdV159('catalogFixV164');
    if (!shown) return void note?.remove();
    if (!note) {
      note = document.createElement('p');
      note.id = 'catalogFixV164';
      note.className = 'small muted';
      note.setAttribute('role', 'status');
      input.closest('.catalog-tools-v37').after(note);
    }
    const sums = FX.back ? [FX.back.min !== catalogFilterV2321.min && 'от ' + rub(catalogFilterV2321.min), FX.back.max !== catalogFilterV2321.max && 'до ' + rub(catalogFilterV2321.max)].filter(Boolean).join(' ') : '';
    const html = `Показаны желания по запросу «${h(shown)}»${sums ? ' ' + h(sums) : ''} · <button type="button" class="mini-link" data-action="search-as-is">Искать «${h(FX.from)}»</button>`;
    if (note.dataset.sig !== html) {
      note.innerHTML = html;
      note.dataset.sig = html;
    }
  }
  gimmiCore.actions.on('search-as-is', () => {
    fixDrop(true);
    renderCatalog();
  });
  gimmiCore.hooks.on(
    'catalog:after',
    ctx => {
      const input = fixInput();
      if (ctx.error || !input || typeof catalogKindV60 === 'undefined') return;
      const raw = input.value.trim();
      /* запрос поменяли или стёрли — исправление больше не действует */
      if (FX.from && raw !== FX.from) return void (fixDrop(false) && renderCatalog());
      clearTimeout(FX.timer);
      const page = remoteResultsV138('catalog');
      if (page && (page.busy || page.total == null)) return fixNote();
      const empty = catalogKindV60 === 'wishes' && (page ? page.total === 0 : !byIdV159('catalogRequests').querySelector('[data-wish-id]'));
      /* исправленный запрос тоже пуст — пробуем следующий способ или возвращаем как было */
      if (input.dataset.fixV164 && empty) return void fixTry();
      fixNote();
      if (!raw || !empty || input.dataset.fixV164 || FX.busy === raw || FX.tried.has(fixKey(raw))) return;
      /* ждём паузу в наборе: пока человек печатает, запрос не трогаем */
      FX.timer = setTimeout(async () => {
        FX.busy = raw;
        const plan = await fixPlan(raw);
        FX.busy = '';
        if (fixInput()?.value.trim() !== raw || !onCatalog()) return;
        if (!plan.length) return void FX.tried.add(fixKey(raw));
        FX.from = raw;
        FX.plan = plan;
        fixTry();
      }, 600);
    },
    { order: 320, module: 'catalog-feed-v152' }
  );
  /* набор в поле — раньше общего обработчика: прежнее исправление снимается до перерисовки */
  fixInput()?.addEventListener('input', () => void fixDrop(false));

  /* ---------- Запуск: ждём стили (они приходят отдельным файлом без блокировки), затем перерисовываем каталог ---------- */
  const styled = () => getComputedStyle(page).getPropertyValue('--catalog-v152').trim() === '1';
  const started = Date.now();
  function start() {
    if (!styled() && Date.now() - started < 8000) return void setTimeout(start, 120);
    ready = true;
    window.catalogFeedV152 = {
      tab: () => view() || S.tab,
      setTab,
      state: () => ({ tab: S.tab, sort: S.sort, cards: S.cards.size, failedAt: S.failedAt }),
      refresh: () => {
        S.cards.clear();
        S.same.clear();
        S.map.data = null;
        S.stars.list = null;
        renderCatalog();
      }
    };
    // 164.3.65 (п. 064): модуль могли подгрузить заранее, пока открыта главная, — тогда рисовать нечего:
    // каталог нарисуется один раз, при переходе в него.
    if (onCatalog()) renderCatalog();
  }
  start();
})();
