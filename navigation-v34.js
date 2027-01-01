// Navigation only. Existing RPCs continue to enforce permissions and deal transitions.
let activityArchiveV34 = false,
  activityRoleV34 = 'buyer',
  activityPageV34 = 0,
  activitySequenceV34 = 0,
  activityRolePickedV158 = false,
  /* Аудит 116, п. 663: вкладку выбрал человек (или ссылка). Пока не выбирал — открываем по данным; помним до выхода. */
  activityPickedV164 = false,
  /* Новый аудит, п. 406: раздел открыт из профиля или по ссылке — заголовок называет его, дела свёрнуты в строку. */
  activityFocusV164 = false;
function resetNavigationV34() {
  activityFocusV164 = false;
  activityPickedV164 = false;
  activityMode = 'requests';
  activityArchiveV34 = false;
  activityRoleV34 = 'buyer';
  activityRolePickedV158 = false;
  activityPageV34 = 0;
  activitySequenceV34++;
  gimmiDrafts.view.reset();
}
function setActivityV34(value) {
  if (!['requests', 'offers', 'deals', 'favorites', 'crowd'].includes(value)) return;
  gimmiDrafts.view.open = false;
  activityMode = value;
  activityPickedV164 = true;
  activityArchiveV34 = false;
  activityPageV34 = 0;
  renderActivity();
}
function setArchiveV34(value) {
  activityArchiveV34 = !!value;
  activityPageV34 = 0;
  renderActivity();
}
function setDealRoleV34(value) {
  if (!['buyer', 'seller'].includes(value)) return;
  activityRoleV34 = value;
  activityRolePickedV158 = true;
  activityPageV34 = 0;
  renderActivity();
}
/* п. 751: срок вышел, а предложения есть — вопрос «Всё ещё ищешь?» ждёт ответа автора, в архив такое желание не прячем. */
window.gimmiWishAsks = r =>
  !!user &&
  r.buyer_id === user.id &&
  !r.is_hidden &&
  (r.status === 'open' ? requestLifetimeExpired(r) : !!r.expired_at) &&
  !gimmiCore.dealOf(r.id) &&
  offers.some(o => o.request_id === r.id && !tradeOfferMetaV55.get(o.id)?.feedback);
function archiveWishV34(r) {
  if (window.gimmiWishAsks(r)) return false;
  return !!(
    r.status === 'closed' ||
    (r.is_hidden && !window.gimmiSafetyV151?.waits(r.id)) ||
    requestLifetimeExpired(r)
  );
}
const dealOpenV164 = d => [d.buyer_id, d.seller_id].includes(user.id) && !['completed', 'cancelled'].includes(d.status);
function archiveOfferV34(o) {
  const r = requests.find(r => r.id === o.request_id),
    d = gimmiCore.dealOf(o.request_id, o.id);
  if (d) return d.offer_id !== o.id || ['completed', 'cancelled'].includes(d.status);
  // Новый аудит, п. 588: желание на паузе (автор пока не может отвечать) — предложение остаётся «в работе».
  if (r && window.gimiStatesV121?.paused().includes(r.id)) return false;
  const h = window.gimiStatesV121?.hidden(o.request_id); // аудит 119, п. 832: скрыто модератором; на проверке — ещё в работе
  return h ? !h.check : r ? archiveWishV34(r) : false;
}
function moreMenuV34(label, body) {
  return `<details class="card-menu-v34"><summary aria-label="${esc(label)}" title="${esc(label)}">${uiIcon('more', 'only')}</summary><div class="card-menu-body-v34">${body}</div></details>`;
}
function wishMenuV34(r) {
  return quickCardActionsV45('wish', r.id, favorites.has(r.id));
}
/* DEV-003: точка ядра «карточка предложения нарисована» — offer:card {html, offer, request, deal, mine}: подписчик меняет ctx.html. */
function compactOfferCardV34(offer, request, deal, mine) {
  const t = offerTerms(offer),
    count = offerImages.filter(i => i.offer_id === offer.id).length,
    canChoose = mine && request?.status === 'open' && !request.is_hidden && !deal && !tradeOfferMetaV55.removed(offer.id),
    chosen = deal?.offer_id === offer.id;
  const html = `<article class="card detailed-offer" data-offer-id="${esc(offer.id)}"><div class="small muted">${esc(request?.title || 'Желание')}</div><div class="row between"><button class="mini-link" data-on-click="showSeller('${offer.seller_id}')">${esc(offerReputation(offer)?.name || 'Профиль продавца')} →</button>${presenceMarkupV41(offer.seller_id)}${moreMenuV34('Действия с предложением', `<button class="btn ghost block" data-on-click="clarifyOffer('${offer.id}')">Уточнить условия</button>${canChoose || chosen ? `<button class="btn ghost block" data-on-click="openChat('${offer.id}')">Переписка</button>` : ''}`)}</div><p class="small" data-offer-rating="${esc(offer.seller_id)}">${esc(offerRatingText(offer))}</p>${chosen ? (deal.status === 'cancelled' ? '<span class="chip">Сделка отменена</span>' : '<span class="chip green">✓ Выбранное предложение</span>') : ''}${typeof preferredOfferBadgeV54 === 'function' ? preferredOfferBadgeV54(offer) : ''}${offerBadgesV33(offer)}${offerSummaryV50(offer, request?.category || '', true)}<details class="offer-info-v34"><summary>Описание и характеристики</summary>${offerDescriptionMarkupV51(offer, request?.category || '')}</details>${request && typeof fitReasonV54 === 'function' ? fitReasonV54(request, offer) : ''}${request ? offerFitMarkup(request, offer) : ''}${count ? `<div class="photo-grid stable-photo-grid-v51" style="--photo-rows-v51:${Math.ceil(Math.min(count, 5) / 2)}" id="gallery-${offer.id}">Загрузка фото…</div>` : ''}<div data-trade-offer-tools-v55="${offer.id}">${typeof tradeOfferToolsV55 === 'function' ? tradeOfferToolsV55(offer) : ''}</div><button type="button" class="mini-link" data-on-click="openOfferHistoryV54('${offer.id}')">История условий</button><div class="card-primary-v34${canChoose ? ' pair-v158' : ''}">${canChoose ? `<button class="btn ghost block" type="button" data-action="offer-write-v158" data-offer="${esc(offer.id)}">Написать</button><button class="btn block" data-auction-select="${offer.request_id}" data-on-click="selectOffer('${offer.id}')">Выбрать продавца</button>` : chosen ? `<button class="btn block" data-on-click="showDeal('${deal.id}')">Открыть сделку</button>` : `<button class="btn block" data-on-click="openChat('${offer.id}')">Открыть чат</button>`}</div></article>`;
  const ctx = { html, offer, request, deal, mine };
  gimmiCore.hooks.run('offer:card', ctx);
  return ctx.html;
}
function renderActivityV34() {
  const drafts = gimmiDrafts.view;
  if (!user) drafts.open = false;
  if (drafts.open) {
    activitySequenceV34++;
    $('activityToolsV34').replaceChildren();
    drafts.render();
  } else renderActivityListV34();
  $('activity').querySelector('.activity-tabs-v34').hidden = false;
  drafts.toggle();
  if (mode === 'activity') workspace.sync(mode); // п. 763: отметка раздела в боковом меню
  activityTitleV164();
  window.activityTrimV164?.();
  activityShowV164();
}
/* DES-003: рядом с боковым меню вкладок нет — раздел и число записей называет заголовок. Числа считает design-v56. */
const activityWideV164 = matchMedia('(min-width:1280px)');
const activityTitleV164 = () => {
  const wide = activityWideV164.matches && $('workNav')?.dataset.role === 'buyer' && !$('workNav').hidden,
    name = (wide || activityFocusV164) && { requests: 'Мои желания', offers: 'Мои предложения', deals: 'Мои сделки', favorites: 'Избранное', crowd: 'Мои группы' }[activityMode],
    count = wide && !gimmiDrafts.view.open && $('activity').querySelector('.tab.active .tab-count-v56')?.textContent,
    text = (name || 'Мои дела') + (name && count > 0 ? ' · ' + count : ''),
    title = $('activity').querySelector('.page-title');
  if (title.textContent !== text) title.textContent = text;
};
/* UX-009: «Собрать в план» — в меню «⋯», а рядом с боковым меню — кнопкой в заголовке. */
const activityPlanV164 = (show = !!$('activityPlanV164')) => {
  let button = $('activityPlanV164');
  if (!show) return button?.remove();
  if (!button) {
    button = document.createElement('button');
    button.id = 'activityPlanV164';
    button.type = 'button';
    button.dataset.action = 'purchase-plan-open';
    button.dataset.icon = 'list';
    button.textContent = 'Собрать в план';
  }
  const wide = activityWideV164.matches;
  button.className = 'btn ghost' + (wide ? '' : ' block');
  if (wide) $('activityMoreV164').before(button);
  else $('activityMoreV164').lastElementChild.append(button);
};
activityWideV164.addEventListener('change', () => (activityPlanV164(), activityTitleV164()));
/* п. 629: под вкладками одна кнопка «Показать: в работе» вместо трёх рядов переключателей. Сами переключатели прежние:
   раскрываются по нажатию и закрываются, как только сделан выбор. */
let activityShowOpenV164 = false,
  activityShownV164 = '';
function activityShowV164() {
  const page = $('activity'),
    drafts = gimmiDrafts.view.open;
  let button = $('activityShowV164');
  if (!button) {
    button = document.createElement('button');
    button.id = 'activityShowV164';
    button.type = 'button';
    button.className = 'g-chip activity-show-v164';
    button.dataset.action = 'activity-show';
    page.querySelector('.activity-tabs-v34').after(button);
    gimmiDrafts.view.toggle();
  }
  const groups = [...page.querySelectorAll('#draftViewToggleV59,#activityToolsV34 .activity-filter-v34[role=group]')].filter(x => !x.hidden),
    text = (activityMode === 'deals' ? (activityRoleV34 === 'buyer' ? 'покупки' : 'продажи') + ', ' : '') + (drafts ? 'черновики' : activityArchiveV34 ? 'архив' : 'в работе'),
    now = activityMode + text;
  if (now !== activityShownV164) activityShowOpenV164 = false;
  activityShownV164 = now;
  button.hidden = !user || !groups.length;
  button.textContent = 'Показать: ' + text;
  button.setAttribute('aria-expanded', String(activityShowOpenV164));
  page.toggleAttribute('data-show-open', activityShowOpenV164);
}
gimmiCore.actions.on('activity-show', () => {
  activityShowOpenV164 = !activityShowOpenV164;
  activityShowV164();
});
let activityWaitV164 = 0;
gimmiCore.actions.on('activity-again', () => {
  activityWaitV164 = 0;
  renderActivity();
  void refreshAll();
});
gimmiCore.actions.on('purchase-plan-open', () => {
  const stamp = accountStampV29(), same = gimmiCore.same();
  void gimmiCore.lazy('purchase-plan-v164.js', () => window.gimmiPurchasePlan).then(m => {
    if (accountCurrentV29(stamp) && same()) m.open();
  }).catch(e => { gimmiCore.report('purchase-plan', 'navigation-v34', e); if (same()) toast('Не удалось открыть планы. Попробуй ещё раз.'); });
});
/* Строки «Моих дел» — файл по требованию (offer-rows-v164.js); не загрузился — прежние карточки. */
const activityRowsV164 = (host, serial, show, plain) => {
  if (window.gimmiOfferRows) return show(gimmiOfferRows);
  host.innerHTML = '<div class="loader">Загружаем твои дела…</div>';
  gimmiCore.lazy('offer-rows-v164.js', () => window.gimmiOfferRows).then(m => serial === activitySequenceV34 && show(m)).catch(e => {
    gimmiCore.report('offer-rows', 'navigation-v34', e);
    if (serial === activitySequenceV34) plain();
  });
};
function renderActivityListV34() {
  const serial = ++activitySequenceV34;
  /* п. 663: желаний в работе нет, а предложения есть — это продавец: сразу его предложения. Аудит 119, п. 822: есть своя
     покупка (или только сделки) — сразу «Сделки». */
  if (user && activityMode === 'requests' && !activityPickedV164 && !activityFocusV164 && !activityArchiveV34 && refreshV164.own() &&
    !requests.some(r => r.buyer_id === user.id && !archiveWishV34(r))) {
    const open = deals.filter(dealOpenV164);
    if (open.some(d => d.buyer_id === user.id)) activityMode = 'deals';
    else if (offers.some(o => o.seller_id === user.id && !archiveOfferV34(o))) activityMode = 'offers';
    else if (open.length) activityMode = 'deals';
  }
  ['Requests', 'Offers', 'Deals', 'Favorites', 'Crowd'].forEach(k => {
    const tab = $('tab' + k);
    if (tab) {
      const active = activityMode === k.toLowerCase();
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
  });
  const host = $('activityContent'),
    tools = $('activityToolsV34');
  if (!host || !tools) return;
  $('activityMoreV164').hidden = !user;
  if (!user || activityMode !== 'requests') activityPlanV164(false);
  tools.innerHTML = '';
  void window.gimmiTasks?.load(true); // «Нужно сделать» (tasks-v164.js, есть только у вошедшего)
  if (!user) {
    host.innerHTML =
      '<div class="empty">Войди, чтобы видеть свои желания, предложения и сделки.</div><button class="btn block" data-on-click="openAuth()">Войти</button>';
    return;
  }
  const states = `<div class="activity-filter-v34" role="group" aria-label="Состояние записей"><button class="btn ${activityArchiveV34 ? 'ghost' : ''}" data-on-click="setArchiveV34(false)" aria-pressed="${!activityArchiveV34}">В работе</button>
      <button class="btn ${activityArchiveV34 ? '' : 'ghost'}" data-on-click="setArchiveV34(true)" aria-pressed="${activityArchiveV34}">Архив</button></div>`;
  if (!['favorites', 'offers'].includes(activityMode)) tools.innerHTML = states; // у предложений «Архив» — последней строкой (п. 502)
  if (activityMode === 'crowd') {
    loadMyCrowdV43(host, serial);
    return;
  }
  if (activityMode === 'deals' && !activityRolePickedV158 && user) {
    /* ГИММИ 158 (AUDIT-085): роль по умолчанию — та, где есть сделки в работе */ const mine = deals.filter(dealOpenV164);
    if (!mine.some(d => d.buyer_id === user.id) && mine.some(d => d.seller_id === user.id)) activityRoleV34 = 'seller';
  }
  if (activityMode === 'deals') {
    tools.innerHTML += `<div class="activity-filter-v34" role="group" aria-label="Роль в сделке"><button class="btn ${activityRoleV34 === 'buyer' ? '' : 'ghost'}" data-on-click="setDealRoleV34('buyer')" aria-pressed="${activityRoleV34 === 'buyer'}">Покупки</button><button class="btn ${activityRoleV34 === 'seller' ? '' : 'ghost'}" data-on-click="setDealRoleV34('seller')" aria-pressed="${activityRoleV34 === 'seller'}">Продажи</button></div>`;
    tools.innerHTML += `<button class="mini-link" data-on-click="openFullArchiveV34()">Поиск и подробные фильтры сделок</button>`;
    loadActivityDealsV34(host, serial);
    return;
  }
  /* Новый аудит, п. 528: свои данные ещё ни разу не пришли — не «Нет желаний в работе», а загрузка или честный сбой. */
  if (activityMode !== 'favorites' && !refreshV164.own()) {
    /* FIX-009: сети нет или ответа нет 9 с — так и говорим. Сеть вернулась — данные обновятся сами, и список нарисуется. */
    activityWaitV164 ||= Date.now();
    const left = activityWaitV164 + 9000 - Date.now();
    const lost = text => (host.innerHTML = `<div class="empty" role="status">${text} <button class="btn ghost" type="button" data-action="activity-again">Повторить</button></div>`),
      noNet = () => lost('Нет сети. Твои дела появятся, когда связь вернётся.');
    if (navigator.onLine === false || (left <= 0 && !feedLoadErrorV601)) return void noNet();
    if (feedLoadErrorV601) return void lost('Не удалось загрузить твои желания и предложения.');
    host.innerHTML = '<div class="loader">Загружаем твои дела…</div>';
    setTimeout(() => serial === activitySequenceV34 && !refreshV164.own() && host.querySelector(':scope > .loader') && noNet(), left);
    return;
  }
  activityWaitV164 = 0;
  if (activityMode === 'requests') {
    const actor = user.id;
    void window.gimmiV156?.loadFlags().then(flags => {
      if (flags?.has('purchase_plan') && user?.id === actor && serial === activitySequenceV34)
        activityPlanV164(true);
    });
    const rows = requests.filter(r => r.buyer_id === user.id && archiveWishV34(r) === activityArchiveV34).sort((a, b) => window.gimmiWishAsks(b) - window.gimmiWishAsks(a)); // те, что ждут ответа, — первыми
    /* Аудит 116, п. 689: строками, как «Предложения». */
    const head = activityArchiveV34 ? '<p class="small muted">Закрытые, скрытые и потерявшие актуальность желания. Сделки доступны в разделе «Сделки».</p>' : '',
      tail = ownPage153?.buyer === user.id && ownPage153.more ? '<button class="btn ghost block" data-on-click="olderRequests153(this)">Загрузить более ранние желания</button>' : '';
    activityRowsV164(host, serial, m => m.wishes(host, rows, activityArchiveV34, head, tail), () => (host.innerHTML = head + rows.map(requestCard).join('') + tail));
  } else if (activityMode === 'offers') {
    const own = offers.filter(o => o.seller_id === user.id),
      rows = own.filter(o => archiveOfferV34(o) === activityArchiveV34);
    /* Новый аудит, п. 502: строками, полная карточка — под строкой. Файл не загрузился — прежние карточки. */
    activityRowsV164(host, serial, m => m.paint(host, rows, activityArchiveV34, own.length - rows.length), () => {
      tools.innerHTML = states;
      host.innerHTML = rows.map(offerCard).join('') || '<div class="empty">Нет предложений</div>';
    });
  } else {
    loadAllFavoritesV45(host, serial);
    return;
  }
  queueRequestPhotos();
  scheduleWishActivityV32();
}
(() => {
  /* 164.3.16 (аудит, п. 079): на «Моих делах» не показываем переключатели заведомо пустых разделов.
   Скрываем только то, что известно без запроса: своих желаний, предложений и сделок нет. Открытая вкладка не прячется. */
  const trim = () => {
    if (!user) return;
    const id = user.id,
      R = requests.some(r => r.buyer_id === id),
      O = offers.some(o => o.seller_id === id),
      D = deals.some(d => d.buyer_id === id || d.seller_id === id),
      shop = typeof profile !== 'undefined' && profile?.seller_type === 'business';
    const G = groups.uid === id ? groups.has : true;
    const show = { Offers: O || shop, Deals: D || R || O, Crowd: G };
    for (const k in show) {
      const tab = $('tab' + k);
      if (tab) tab.hidden = !show[k] && activityMode !== k.toLowerCase();
    }
    const auctions = $('activityAuctionsV45');
    if (auctions) auctions.hidden = !(R || O);
    const mine = document.querySelector('#activity [data-action="open-demand-v158"]');
    if (mine) mine.hidden = !R;
    const state = document.querySelector('#activityToolsV34 .activity-filter-v34[aria-label="Состояние записей"]');
    if (state && activityMode === 'requests' && !R) state.hidden = true;
  };
  /* Группы известны только серверу: при каждом входе в «Мои дела» — одна проверка (действующие и архив). До ответа вкладка видна. */
  let groups = { uid: null, has: true };
  const checkGroups = async () => {
    if (!user || typeof crowdRpcV43 !== 'function') return;
    const id = user.id;
    try {
      const [a, b] = await Promise.all([
        crowdRpcV43('my', { archive: false, offset: 0 }),
        crowdRpcV43('my', { archive: true, offset: 0 })
      ]);
      if (user?.id !== id) return;
      groups = { uid: id, has: !!(a?.items?.length || b?.items?.length) };
      if (mode === 'activity') trim();
    } catch (e) {
      gimmiCore.report('activity-groups', 'navigation-v34', e);
    }
  };
  gimmiCore.hooks.on(
    'navigate:after',
    ({ page }) => {
      if (page === 'activity') void checkGroups();
    },
    { order: 160, module: 'navigation-v34' }
  );
  window.activityTrimV164 = trim;
})();
async function loadActivityDealsV34(host, serial) {
  const stamp = accountStampV29(),
    role = activityRoleV34,
    status = activityArchiveV34 ? 'archive' : 'selected',
    offset = activityPageV34;
  if (!host.querySelector('[data-action="my-deal"]')) host.innerHTML = '<p class="loader" role="status">Загружаем сделки…</p>';
  try {
    /* Аудит 119, п. 834: сначала сделки, где шаг за тобой; «Показать ещё» добавляет следующие 30 — показанное остаётся. */
    const pages = Array.from({ length: offset / 30 + 1 }, (_, i) => growthRpc('archive', { role, status, sort: 'turn', offset: i * 30, search: '' }));
    const [rows, s, ...more] = await Promise.all([gimmiCore.lazy('offer-rows-v164.js', () => window.gimmiOfferRows), ...pages]);
    if (!accountCurrentV29(stamp) || serial !== activitySequenceV34 || !host.isConnected || activityMode !== 'deals')
      return;
    const items = new Map([s, ...more].flatMap(x => x.items).map(d => [d.id, d]));
    rows.deals(host, { ...s, items: [...items.values()], next: offset + 30 < s.total ? s.total - offset - 30 : 0 }, role, activityArchiveV34);
  } catch (e) {
    if (accountCurrentV29(stamp) && serial === activitySequenceV34 && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" data-on-click="renderActivity()">Повторить загрузку</button>`;
  }
}
gimmiCore.actions.on('deals-more', button => {
  if (button.ariaBusy) return;
  button.ariaBusy = 'true';
  activityPageV34 += 30;
  renderActivity();
});
function openPromotionV34() {
  return growthView(
    'Рекламные кампании магазинов',
    () => socialRpc('business_shops'),
    shops =>
      `<p class="small muted">Выбери магазин для просмотра кампаний. Архив кампаний сохраняется.</p>${
        shops
          .filter(s => Number(s.role) === 3)
          .map(
            s =>
              `<article class="card"><b>${esc(s.name)}</b><button class="btn block" data-on-click="openCampaigns('${s.id}')">Кампании магазина</button></article>`
          )
          .join('') || '<p class="empty">Нет магазинов с правом управления кампаниями.</p>'
      }<button class="btn ghost block" data-on-click="openBusinessHub()">Магазины, команда и приглашения</button>`
  );
}
// Close secondary menus with Escape or when clicking outside; native details retains keyboard support.
document.addEventListener('click', event => {
  document.querySelectorAll('.card-menu-v34[open]').forEach(menu => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape')
    document.querySelectorAll('.card-menu-v34[open]').forEach(menu => {
      menu.open = false;
      menu.querySelector('summary').focus();
    });
});

function openFullArchiveV34() {
  growthArchive = { role: activityRoleV34, status: activityArchiveV34 ? 'archive' : 'selected', search: '', offset: 0 };
  return openDealArchive(activityRoleV34, 0);
}

function captureCardsV34(host) {
  return [...host.querySelectorAll('[data-offer-id]')].map(card => ({
    id: card.dataset.offerId,
    open: [...card.querySelectorAll('details')].map((d, i) => (d.open ? i : -1)).filter(i => i >= 0)
  }));
}
function restoreCardsV34(host, state) {
  for (const row of state) {
    const card = [...host.querySelectorAll('[data-offer-id]')].find(c => c.dataset.offerId === row.id);
    if (card) {
      const details = card.querySelectorAll('details');
      for (const i of row.open) if (details[i]) details[i].open = true;
    }
  }
}
// Новый аудит, п. 588: пришли статусы паузы — «Мои дела» → «Предложения» раскладываются заново
// (предложение на желание, автор которого пока не может отвечать, остаётся «в работе», а не уходит в архив).
document.addEventListener('gimmi:states', () => {
  if (mode === 'activity' && activityMode === 'offers' && user) renderActivity();
});
