// Two catalog feeds share search and product filters. Auctions remain wish-only.
let catalogKindV60 = 'wishes',
  catalogGroupsV60 = [],
  catalogGroupAtV60 = 0,
  catalogGroupAttemptV60 = 0,
  catalogGroupBusyV60 = false,
  catalogGroupErrorV60 = '',
  catalogGroupSequenceV60 = 0,
  catalogKindChosenV164 = false; // п. 743: вкладку выбрали сейчас, а не вспомнили из прошлого захода
function catalogKindKeyV60() {
  return 'gimi_catalog_kind_v60_' + (user?.id || 'guest');
}
function setCatalogKindV60(kind) {
  if (!['wishes', 'crowd'].includes(kind)) return;
  rememberPageV36('catalog');
  catalogKindV60 = kind;
  catalogKindChosenV164 = true;
  try {
    sessionStorage.setItem(catalogKindKeyV60(), kind);
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  renderCatalog();
}
/* Новый аудит, п. 416: совместные покупки — одна вкладка каталога. navigate('crowd') (плитка главной, меню, прежние ссылки
   и уведомления) открывает её; внутри — «Набирают · Завершённые · Мои» и колокольчик, «Как это работает» — в «⋯». */
let crowdStateV164 = 'open',
  crowdListAtV164 = 0,
  crowdListErrorV164 = '',
  crowdMineV164 = null;
const crowdTabV164 = () => mode === 'catalog' && catalogKindV60 === 'crowd' && catalogJointV163 === 'buy';
gimmiCore.hooks.on(
  'navigate:before',
  ctx => {
    if (ctx.page !== 'crowd') return;
    ctx.page = 'catalog';
    catalogKindV60 = 'crowd';
    catalogKindChosenV164 = true;
    catalogJointV163 = 'buy';
    crowdStateV164 = 'open';
    try {
      sessionStorage.setItem(catalogKindKeyV60(), 'crowd');
      sessionStorage.setItem(catalogSectionsV163.key(), 'buy');
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — вкладка откроется и без него */
    }
  },
  { order: 10, module: 'catalog-v60' }
);
gimmiCore.actions.on('crowd-state', el => {
  if (el.dataset.state === 'mine' && !requireAuth()) return;
  crowdStateV164 = el.dataset.state;
  renderCatalog();
  if (crowdStateV164 === 'mine') void loadCrowdV200(true);
});
gimmiCore.actions.on('crowd-watch', () => watchV149());
gimmiCore.actions.on('crowd-all-mine', () => {
  navigate('activity');
  setActivityV34('crowd');
});
gimmiCore.actions.on('crowd-list-retry', () => loadCrowdV200());
gimmiCore.actions.on('crowd-how', el =>
  gimmiCore
    .lazy('crowd-deal-v164.js', () => window.gimmiCrowdDeal)
    .then(m => m.how(el))
    .catch(e => gimmiCore.report('crowd-how', 'catalog-v60', e))
);
const crowdGatherV164 = c => c.status === 'open' && Date.parse(c.ends_at) > Date.now();
function crowdRowsV164() {
  if (crowdStateV164 === 'open') return catalogGroupsV60.filter(c => crowdGatherV164(c) && !workspaceHiddenCards.has(c.id));
  if (crowdStateV164 === 'closed') return crowdV200.filter(c => !crowdGatherV164(c));
  /* аудит 116, п. 668: тот же ответ сервера, что в «Мои дела → Группы»; пока его нет — из общего списка */
  return crowdMineV164 || crowdV200.filter(c => c.creator || c.joined || (user && c.bids?.some(b => b.seller_id === user.id)));
}
/* ГИММИ 163: одна панель разделов «Желания · Совместная покупка · Идём вместе» — общая для каталога и страницы «Идём вместе».
   «Совместная покупка» — прежний вид «crowd»; внутри неё фильтр «Совместные покупки / Вместе дешевле» (catalogJointV163). */
let catalogJointV163 = 'buy';
const catalogSectionsV163 = (() => {
  const list = [
    ['wishes', 'Желания'],
    ['joint', 'Совместная покупка'],
    ['meet', 'Идём вместе']
  ];
  const key = () => 'gimi_catalog_joint_v163_' + (user?.id || 'guest');
  const read = () => {
    try {
      return sessionStorage.getItem(key()) === 'cheaper' ? 'cheaper' : 'buy';
    } catch {
      return 'buy';
    }
  };
  /* Панель: role=group и aria-pressed, как у прежних плашек; активная подложка едет по data-active (sections-v164.css). */
  function bar(el, active) {
    if (!el) return;
    if (!el.dataset.sectionsV163) {
      el.classList.add('catalog-kinds-v60');
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', 'Разделы каталога');
      el.innerHTML = list
        .map(([k, label]) =>
          String(
            gimmiCore.html`<button type="button" data-action="catalog-section" data-section="${k}"><span>${label}</span></button>`
          )
        )
        .join('');
      el.dataset.sectionsV163 = '1';
    }
    el.dataset.active = String(
      Math.max(
        0,
        list.findIndex(x => x[0] === active)
      )
    );
    for (const b of el.querySelectorAll('[data-section]')) {
      const on = b.dataset.section === active;
      b.setAttribute('aria-pressed', String(on));
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    note(el);
  }
  /* 164: уведомление РКН № 149 при прямом входе, минуя главную (подвал главной не виден) */
  const ENTRY = 'gimmi-entry-v164',
    HIDE = 'gimmi-rec-entry-hidden-v164';
  const store = (kind, k, v) => {
    try {
      const s = kind === 'local' ? localStorage : sessionStorage;
      if (v === undefined) return s.getItem(k);
      s.setItem(k, v);
    } catch (e) {
      gimmiCore.report('rec_entry_store', 'catalog-v60', e);
    }
    return null;
  };
  if (!store('session', ENTRY))
    store(
      'session',
      ENTRY,
      /[?&](go=(catalog|chats)|meet)\b/.test(location.search) || /^#(demand|star\/)/.test(location.hash)
        ? 'direct'
        : 'home'
    );
  const showNote = () => store('session', ENTRY) === 'direct' && store('local', HIDE) !== '1';
  function note(el) {
    let n = el.nextElementSibling?.classList.contains('g-rec-entry') ? el.nextElementSibling : null;
    if (!showNote()) {
      n?.remove();
      return;
    }
    if (n) return;
    n = document.createElement('p');
    n.className = 'g-rec-entry';
    n.innerHTML = String(
      gimmiCore.html`<a href="./recommendations.html">На информационном ресурсе применяются рекомендательные технологии</a><button type="button" data-action="rec-entry-hide" aria-label="Скрыть уведомление">×</button>`
    );
    el.after(n);
  }
  const hideNotes = () => {
    for (const n of document.querySelectorAll('.g-rec-entry')) n.remove();
  };
  gimmiCore.actions.on('rec-entry-hide', () => {
    store('local', HIDE, '1');
    hideNotes();
  });
  gimmiCore.hooks.on(
    'navigate:after',
    ({ page, from }) => {
      if (page === 'home' && from && from !== 'home') {
        store('session', ENTRY, 'home');
        hideNotes();
      }
    },
    { order: 150, module: 'catalog-v60' }
  );
  function setJoint(joint) {
    if (!['buy', 'cheaper'].includes(joint)) return;
    catalogJointV163 = joint;
    try {
      sessionStorage.setItem(key(), joint);
    } catch (e) {
      gimmiCore.report('catalog_joint_store', 'catalog-v60', e);
    }
    if (catalogKindV60 !== 'crowd') return setCatalogKindV60('crowd');
    renderCatalog();
  }
  return Object.freeze({ bar, setJoint, read, key });
})();
gimmiCore.actions.on('catalog-section', el => {
  const section = el.dataset.section;
  if (section === 'meet') {
    navigate('meet');
    return;
  }
  setCatalogKindV60(section === 'joint' ? 'crowd' : 'wishes');
  if (mode !== 'catalog') navigate('catalog');
});
gimmiCore.actions.on('catalog-joint', el => catalogSectionsV163.setJoint(el.dataset.joint));
gimmiCore.actions.on('catalog-create', () => newCrowdV200());
function prepareCatalogKindsV60() {
  const page = $('catalog'),
    crowd = catalogKindV60 === 'crowd';
  let bar = $('catalogKindsV60');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'catalogKindsV60';
    page.querySelector(':scope > .row').after(bar);
  }
  catalogSectionsV163.bar(bar, crowd ? 'joint' : 'wishes');
  let joint = $('catalogJointV163');
  if (!joint) {
    joint = document.createElement('div');
    joint.id = 'catalogJointV163';
    joint.className = 'cjoint-v163';
    joint.setAttribute('role', 'group');
    joint.setAttribute('aria-label', 'Вид совместной покупки');
    joint.innerHTML = String(
      gimmiCore.html`<button type="button" class="chip-v76" data-action="catalog-joint" data-joint="buy">Совместные покупки</button><button type="button" class="chip-v76" data-action="catalog-joint" data-joint="cheaper">Вместе дешевле</button>`
    );
    page.querySelector('.catalog-tools-v37').after(joint);
  }
  joint.hidden = !crowd;
  for (const b of joint.querySelectorAll('[data-joint]'))
    b.setAttribute('aria-pressed', String(crowd && b.dataset.joint === catalogJointV163));
  $('crowdHowV164').hidden = !crowd;
  let mine = $('crowdMineV164');
  if (!mine) {
    mine = document.createElement('div');
    mine.id = 'crowdMineV164';
    mine.innerHTML = '<div id="crowdSellerDashboardV216"></div>';
    $('catalogRequests').after(mine);
  }
  mine.hidden = !crowdTabV164() || crowdStateV164 !== 'mine';
  if (!crowd && ['ending', 'collected'].includes(catalogFilterV2321.sort)) catalogFilterV2321.sort = 'new';
  $('catalogAuctionTools').hidden = catalogKindV60 === 'crowd';
  const create = $('catalogCreateV60');
  if (create && create.dataset.kindV60 !== catalogKindV60) {
    create.dataset.kindV60 = catalogKindV60;
    create.hidden = !crowd; // 164.3.111: желание создаёт «Хочу» в навигации — вторая такая же кнопка не нужна
    /* 164.3.19 (п. 042): заголовок совпадает с вкладкой */ const t = $('catalog').querySelector(':scope > .row h2');
    if (t) t.innerHTML = crowd ? 'Совместные <em>покупки</em>' : 'Каталог <em>желаний</em>';
  }
  for (const b of $('catalog').querySelectorAll('.catalog-menu-v37 button'))
    if (/openSaveSearch|openSavedSearches/.test(b.getAttribute('data-on-click') || '')) {
      b.dataset.wishOnlyV60 = 'true';
      b.hidden = catalogKindV60 === 'crowd';
    }
  for (const [id, bound] of [
    ['catalogMinV2321', 'от'],
    ['catalogMaxV2321', 'до']
  ]) {
    const label = $(id)?.parentElement,
      text = label?.firstChild,
      wanted = (catalogKindV60 === 'crowd' ? 'Желаемая цена за единицу ' : 'Бюджет ') + bound + ', ₽';
    if (text?.nodeType === 3 && text.textContent !== wanted) text.textContent = wanted;
  }
  const status = (
    $('catalogFilterTitleV2321')?.closest('.mobile-filter-sheet') || $('catalogFilterOverlayV2321')
  )?.querySelector('[data-detail-filter="requestStatus"]');
  const title = $('catalogFilterTitleV2321'),
    titleText = catalogKindV60 === 'crowd' ? 'Фильтры групп' : 'Фильтры желаний';
  if (title && title.textContent !== titleText) title.textContent = titleText;
  const search = $('search');
  search.placeholder = innerWidth < 700 ? 'Что ищешь?' : catalogKindV60 === 'crowd' ? 'Поиск групп и городов' : 'Поиск по названию и городу';
  search.setAttribute('aria-label', catalogKindV60 === 'crowd' ? 'Поиск групповых покупок' : 'Поиск желаний');
  if (status) {
    status.closest('label').dataset.wishOnlyV60 = 'true';
    status.disabled = catalogKindV60 === 'crowd';
    status.closest('label').hidden = catalogKindV60 === 'crowd';
  }
}
function filteredGroupsV60(f) {
  const details = { ...(f.details || {}) };
  delete details.requestStatus;
  return crowdRowsV164().filter(
    c =>
      categoryMatches(c.category, f.category) &&
      brandMatchesRequest(c, f.brand) &&
      modelMatchesRequest(c, f.model, f.brand) &&
      requestSearchMatches(c, f.query || '') &&
      cityMatchesRequest(c.city, f.city) &&
      matchesDetailFilter(c, details) &&
      (f.min === '' || (c.wanted_price != null && Number(c.wanted_price) >= Number(f.min))) &&
      (f.max === '' || (c.wanted_price != null && Number(c.wanted_price) <= Number(f.max)))
  );
}
function paintCatalogGroupsV60() {
  const host = $('catalogRequests');
  if (!host || catalogKindV60 !== 'crowd') return;
  const f = filterStateV54('catalog'),
    rows = filteredGroupsV60(f),
    knownFirst = (a, b) =>
      a.wanted_price == null ? (b.wanted_price == null ? 0 : 1) : b.wanted_price == null ? -1 : 0;
  rows.sort(
    f.sort === 'ending'
      ? (a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at)
      : f.sort === 'collected'
        ? (a, b) =>
            Math.min(1, (Number(b.members) || 0) / Math.max(1, Number(b.target_size) || 1)) -
              Math.min(1, (Number(a.members) || 0) / Math.max(1, Number(a.target_size) || 1)) ||
            Date.parse(a.ends_at) - Date.parse(b.ends_at)
        : f.sort === 'cheap'
          ? (a, b) => knownFirst(a, b) || Number(a.wanted_price) - Number(b.wanted_price)
          : f.sort === 'expensive'
            ? (a, b) => knownFirst(a, b) || Number(b.wanted_price) - Number(a.wanted_price)
            : (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );
  const listed = crowdStateV164 !== 'open',
    failed = listed ? crowdListErrorV164 : catalogGroupErrorV60,
    waiting = listed ? !crowdListAtV164 && !failed : catalogGroupBusyV60;
  host.innerHTML =
    `<div class="cstate-v164"><div role="group" aria-label="Какие группы показать">${[
      ['open', 'Набирают'],
      ['closed', 'Завершённые'],
      ['mine', 'Мои']
    ]
      .map(
        ([k, t]) =>
          `<button type="button" class="chip-v76" data-action="crowd-state" data-state="${k}" aria-pressed="${k === crowdStateV164}">${t}</button>`
      )
      .join(
        ''
      )}</div><button type="button" class="chip-v76" data-action="crowd-watch" aria-label="Сообщить о новом наборе" title="Сообщить о новом наборе">${uiIcon('bell')}</button></div>` +
    (failed
      ? '<p class="notice" role="status">Не удалось обновить группы. Ранее загруженные записи сохранены.</p><button type="button" class="mini-link" ' +
        (listed ? 'data-action="crowd-list-retry"' : 'data-on-click="loadCatalogGroupsV60(true)"') +
        '>Повторить загрузку</button>'
      : '') +
    (rows.length
      ? catalogMarkupV62(rows, 'crowd', crowdCardV43)
      : waiting
        ? '<p class="loader" role="status">Загружаем группы…</p>'
        : failed
          ? '<p class="small muted">Список пока недоступен. Повтори загрузку.</p>'
          : listed
            ? `<div class="empty" data-guided-v57="true">${crowdStateV164 === 'closed' ? 'Завершённых групп пока нет' : 'Здесь будут группы, которые ты создашь или к которым присоединишься'}</div>`
            : groupEmptyV149(f)) +
    (crowdStateV164 === 'mine'
      ? '<button type="button" class="mini-link" data-action="crowd-all-mine">Архив моих групп</button>'
      : crowdStateV164 === 'open'
        ? hiddenLinkV164('crowd')
        : '');
  $('catalogFilterSummary').textContent =
    failed && !rows.length
      ? 'Совместные покупки · список пока недоступен'
      : 'Совместные покупки · ' +
        { open: 'открытый набор', closed: 'завершённые', mine: 'мои' }[crowdStateV164] +
        ' · ' +
        countWordV37(rows.length, 'группа', 'группы', 'групп') +
        ' · цена за единицу';
  renderFilterChipsV54('catalog');
  void queueCrowdPhotosV43(host);
}
async function loadCatalogGroupsV60(force = false) {
  if (
    !db ||
    !configured ||
    catalogGroupBusyV60 ||
    (!force && catalogGroupAttemptV60 && Date.now() - catalogGroupAttemptV60 < 60000)
  )
    return;
  const stamp = accountStampV29(),
    seq = ++catalogGroupSequenceV60;
  catalogGroupBusyV60 = true;
  catalogGroupAttemptV60 = Date.now();
  catalogGroupErrorV60 = '';
  paintCatalogGroupsV60();
  try {
    let rows = [],
      offset = 0;
    for (;;) {
      const s = await loadDeadlineV601(crowdRpcV43('feed', { offset }), loadTimingV601.page);
      if (!accountCurrentV29(stamp) || seq !== catalogGroupSequenceV60) return;
      if (!Array.isArray(s?.items)) throw Error('Некорректный ответ');
      rows.push(...s.items);
      if (!s.more) break;
      if (!s.items.length) throw Error('Не удалось продолжить список');
      offset += s.items.length;
    }
    catalogGroupsV60 = [...new Map(rows.map(c => [c.id, c])).values()];
    catalogGroupAtV60 = Date.now();
  } catch (e) {
    if (accountCurrentV29(stamp) && seq === catalogGroupSequenceV60)
      catalogGroupErrorV60 = e.message || 'Ошибка загрузки';
  } finally {
    if (seq === catalogGroupSequenceV60) {
      catalogGroupBusyV60 = false;
      if (accountCurrentV29(stamp)) {
        paintCatalogGroupsV60();
        if (!$('catalogFilterOverlayV2321').hidden) updateFilterPreviewV54('catalog');
      }
    }
  }
}
/* ГИММИ 159 (AUDIT-023): подписчик catalog:before вместо обёртки renderCatalog — «Вместе дешевле» рисуется вместо списка желаний. */
gimmiCore.hooks.on(
  'catalog:before',
  ctx => {
    prepareCatalogKindsV60();
    if (!crowdTabV164() && crowdRealtimeTables && !crowdOpenDialogId) crowdStopRealtimeV204();
    if (catalogKindV60 === 'wishes') return;
    ctx.skip = true;
    if (catalogJointV163 === 'cheaper') return;
    /* «Вместе дешевле» рисует catalog-feed-v152 */ paintCatalogGroupsV60();
    if (mode !== 'catalog') return;
    crowdSubscribeV204();
    void loadCatalogGroupsV60();
    /* полный список: завершённые, «Мои» и состояние на карточках (clarity-v121.js) */
    if (Date.now() - crowdListAtV164 > 60000) void loadCrowdV200(crowdStateV164 === 'open');
  },
  { order: 200, module: 'catalog-v60' }
);
const filterCountBaseV60 = countFilterResultsV54;
countFilterResultsV54 = function (source, f) {
  if (source === 'catalog' && catalogKindV60 === 'crowd')
    return filterRangeValidV54(f) && (crowdStateV164 === 'open' ? catalogGroupAtV60 : crowdListAtV164) ? filteredGroupsV60(f).length : null;
  return filterCountBaseV60(source, f);
};
const chipsBaseV60 = filterChipsV54;
filterChipsV54 = function (source) {
  const rows = chipsBaseV60(source);
  return source === 'catalog' && catalogKindV60 === 'crowd'
    ? rows.filter(r => !r.key.startsWith('auction:') && r.key !== 'detail:requestStatus')
    : rows;
};
const filterPreviewBaseV60 = updateFilterPreviewV54;
updateFilterPreviewV54 = function (source) {
  const result = filterPreviewBaseV60(source);
  if (source === 'catalog' && catalogKindV60 === 'crowd') {
    prepareCatalogKindsV60();
    const f = filterStateV54(source, true),
      count = countFilterResultsV54(source, f),
      button = (
        $('catalogFilterTitleV2321')?.closest('.mobile-filter-sheet') || $('catalogFilterOverlayV2321')
      ).querySelector('.mobile-filter-footer .btn:last-child');
    if (
      button &&
      filterRangeValidV54(f) &&
      [
        ...(
          $('catalogFilterTitleV2321')?.closest('.mobile-filter-sheet') || $('catalogFilterOverlayV2321')
        ).querySelectorAll('input[type=number]')
      ].every(field => field.validity.valid)
    ) {
      button.disabled = false;
      button.title = '';
      button.textContent =
        count === null ? 'Применить фильтры' : 'Показать ' + countWordV37(count, 'группу', 'группы', 'групп');
    }
  }
  return result;
};
const accountBaseV60 = setAccountV29;
setAccountV29 = function (next) {
  const changed = (next?.id || null) !== (user?.id || null);
  const result = accountBaseV60(next);
  if (changed) {
    catalogGroupSequenceV60++;
    catalogGroupsV60 = [];
    catalogGroupBusyV60 = false;
    catalogGroupAtV60 = 0;
    catalogGroupAttemptV60 = 0;
    catalogGroupErrorV60 = '';
    try {
      catalogKindV60 = sessionStorage.getItem(catalogKindKeyV60()) === 'crowd' ? 'crowd' : 'wishes';
    } catch {
      catalogKindV60 = 'wishes';
    }
    catalogJointV163 = catalogSectionsV163.read();
  }
  return result;
};
const pageBaseV60 = pageViewV50;
pageViewV50 = function (page) {
  const v = pageBaseV60(page),
    kind = catalogKindV60;
  if (page === 'catalog') {
    const open = v.open;
    v.open = () => {
      catalogKindV60 = kind;
      return open();
    };
  }
  return v;
};
function startCatalogV60() {
  try {
    catalogKindV60 = sessionStorage.getItem(catalogKindKeyV60()) === 'crowd' ? 'crowd' : 'wishes';
    /* 163: прежняя вкладка «Вместе дешевле» каталога теперь — фильтр внутри «Совместной покупки» */ if (
      sessionStorage.getItem('gimmi-catalog-tab-v152') === 'stars'
    ) {
      sessionStorage.removeItem('gimmi-catalog-tab-v152');
      catalogKindV60 = 'crowd';
      sessionStorage.setItem(catalogKindKeyV60(), 'crowd');
      sessionStorage.setItem(catalogSectionsV163.key(), 'cheaper');
    }
  } catch (e) {
    gimmiCore.report('catalog_kind_restore', 'catalog-v60', e);
  }
  catalogJointV163 = catalogSectionsV163.read();
  prepareCatalogKindsV60();
  if (mode === 'catalog') renderCatalog();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startCatalogV60, { once: true });
else startCatalogV60();
/* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll. */
gimmiCore.hooks.on(
  'refresh:done',
  ({ result, stamp }) => {
    if (result !== false && accountCurrentV29(stamp) && mode === 'catalog' && catalogKindV60 === 'crowd')
      void loadCatalogGroupsV60(true);
  },
  { order: 110, module: 'catalog-v60' }
);
const crowdApiBaseV60 = crowdRpcV43;
crowdRpcV43 = async function (action, data = {}) {
  const stamp = accountStampV29(),
    result = await crowdApiBaseV60(action, data);
  if (accountCurrentV29(stamp) && !['feed', 'detail', 'my', 'list'].includes(action)) {
    catalogGroupAtV60 = 0;
    catalogGroupAttemptV60 = 0;
  }
  return result;
};

/* ГИММИ 159 (AUDIT-023): ошибка загрузки ленты показывается подписчиком catalog:after; у главной — прежняя обёртка. */
gimmiCore.hooks.on(
  'catalog:after',
  () => {
    if (feedLoadErrorV601) showLoadFailureV601(feedLoadErrorV601.message, feedLoadErrorV601.bootstrap);
  },
  { order: 50, module: 'catalog-v60' }
);
{
  const base = window.renderHomeFeed;
  window.renderHomeFeed = function (...args) {
    const result = base(...args);
    if (feedLoadErrorV601) showLoadFailureV601(feedLoadErrorV601.message, feedLoadErrorV601.bootstrap);
    return result;
  };
}
