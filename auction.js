// State contains only aggregate competition data and the signed-in seller's own bid.
const auctionStates = new Map(),
  auctionReads = new Map();
function auctionKey(id) {
  return (user?.id || 'guest') + ':' + id;
}
function cachedAuction(id) {
  return auctionStates.get(auctionKey(id));
}
function auctionRemaining(state, now = Date.now()) {
  return Math.max(0, Date.parse(state.ends_at) - (now + (state.clockOffset || 0)));
}
function auctionTimeText(ms) {
  const sec = Math.ceil(ms / 1000),
    h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60);
  return h + ' ч ' + m + ' мин ' + (sec % 60) + ' с';
}
function auctionSelectionAllowed(id) {
  const request = typeof requests === 'undefined' ? null : requests.find(r => r.id === id);
  if (request && typeof requestIsCurrent === 'function' && !requestIsCurrent(request)) return false;
  const state = cachedAuction(id);
  return (
    !state || ['none', 'ended'].includes(state.status) || (state.status === 'active' && auctionRemaining(state) === 0)
  );
}
function auctionStore(state, owner = user?.id) {
  if (!state || !['none', 'active', 'ended', 'closed', 'selected'].includes(state.status) || !state.request_id)
    throw Error('Не удалось проверить состояние торгов');
  const key = owner + ':' + state.request_id,
    previous = auctionStates.get(key);
  if (previous && Date.parse(previous.server_now) > Date.parse(state.server_now)) return previous;
  const value = { ...state, clockOffset: Date.parse(state.server_now) - Date.now() };
  auctionStates.set(key, value);
  if (typeof auctionFeedSeen !== 'undefined') {
    auctionFeedSeen.set(state.request_id, Date.now());
    auctionFeedUnsure.delete(state.request_id);
  }
  if (typeof rememberAuctionSummary === 'function') rememberAuctionSummary(value);
  return value;
}
async function auctionRead(id) {
  /* Гостю — та же открытая сводка, что и на карточке в ленте: без неё страница желания о торгах молчала (аудит 164.3.109, п. 1). */
  if (!user) {
    const { data, error } = await db.rpc('hochu_auction_feed_v245', { p_request_ids: [id] });
    if (error) throw error;
    return auctionStore(data?.[0] || { request_id: id, status: 'none', server_now: new Date().toISOString() }, 'guest');
  }
  const owner = user.id,
    key = auctionKey(id);
  if (auctionReads.has(key)) return auctionReads.get(key);
  const promise = (async () => {
    try {
      const { data, error } = await db.rpc('hochu_auction_state_v244', { p_request_id: id });
      if (error) throw error;
      return auctionStore(data, owner);
    } finally {
      auctionReads.delete(key);
    }
  })();
  auctionReads.set(key, promise);
  return promise;
}
function auctionError(error) {
  return ['PGRST202', '42883'].includes(error.code)
    ? 'Обнови страницу: сервер торгов пока недоступен.'
    : gimmiCore.humanError(error.message || 'Не удалось загрузить торги');
}
/* Кнопка предложения ждёт достоверную сводку; завершённые торги известны и из каталога. */
window.gimmiAuctionOfferAllowedV164 = request => {
  if (!request || request.status !== 'open' || request.is_hidden || !requestIsCurrent(request)) return false;
  const state = cachedAuction(request.id);
  if (state && ['closed', 'selected', 'ended'].includes(state.status)) return false;
  const phase = gimmiTradePhase(request);
  return phase === 'none' || phase === 'active';
};
function auctionPanelMarkup(request) {
  return request
    ? `<section class="auction-panel" data-auction-panel data-request-id="${esc(request.id)}"><p class="small muted">Проверяем торги…</p></section>`
    : '';
}
function auctionPanelContent(request, state) {
  if (typeof requestIsCurrent === 'function' && !requestIsCurrent(request))
    return state.status === 'none'
      ? ''
      : '<p class="small muted">Срок желания истёк. Новые ставки не принимаются; продление желания не перезапускает торги.</p>';
  const mine = request.buyer_id === user?.id;
  if (state.status === 'none')
    return mine &&
      request.status === 'open' &&
      !request.is_hidden &&
      !offers.some(o => o.request_id === request.id) &&
      !gimmiCore.dealOf(request.id)
      ? `<h3>Торги между продавцами</h3><p class="small muted">Продавцы смогут снижать цену. Выбор продавца — за тобой после окончания торгов.</p><button class="btn ghost block" data-on-click="openAuctionSetup('${request.id}')">Включить торги</button>`
      : '';
  const active = state.status === 'active' && auctionRemaining(state) > 0;
  const titles = {
    active: 'Идут торги',
    ended: 'Торги завершены — выбор за покупателем',
    closed: 'Приём ставок остановлен',
    selected: 'Продавец выбран'
  };
  const title = state.status === 'active' && !active ? 'Время торгов истекло' : titles[state.status];
  if (!active) {
    const ended = state.ends_at ? new Date(state.ends_at) : null,
      date =
        ended && Number.isFinite(ended.getTime())
          ? ended.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
          : '';
    /* «Торги завершены» уже написано в рамке состояния — здесь подробности (аудит 117, п. 7); у продавца со ставкой
       и у автора со ставками рамка говорит о другом, поэтому им — прежний заголовок. */
    const told = state.own_price == null && !(mine && state.best_price != null),
      label = state.status !== 'ended' ? title : told ? 'Итоги торгов' : 'Торги завершены';
    return `<details class="auction-summary-v132"><summary><span>${label}</span>${state.best_price == null ? '' : `<strong>${money(state.best_price)}</strong>`}</summary>` +
      `<p class="small muted">${state.best_price == null ? 'Ставок не было.' : 'Лучшая ставка без учёта доставки.'}${date ? ` · Срок торгов: до ${esc(date)}` : ''}</p>` +
      `${!mine && state.own_price != null ? `<p>Твоя ставка: ${money(state.own_price)}</p>` : ''}` +
      `${mine && state.status !== 'selected' && state.best_price != null ? '<p class="small">Продавца выбираешь ты. Лучшая ставка не назначает победителя автоматически.</p>' : ''}` +
      `<button class="btn ghost block" type="button" data-on-click="loadAuctionPanel('${request.id}')">Обновить статус торгов</button></details>`;
  }
  /* п. 762: срок один раз (рамка состояния его уже назвала — здесь прячем), секунды — в последний час; первая ставка — кнопкой рамки */
  const left = auctionRemaining(state);
  return `<h3>${uiIcon('hourglass')}${title}<button type="button" class="card-icon-v45 auction-again-v164" aria-label="Обновить торги" title="Обновить торги" data-on-click="loadAuctionPanel('${request.id}')">${uiIcon('refresh')}</button></h3>` +
    `<p><b>${state.best_price == null ? 'Ставок пока нет' : 'Лучшая цена: ' + money(state.best_price)}</b></p>` +
    `<p class="small muted">Шаг — ${money(state.min_step)}${Number(state.offer_count) ? ` · предложений: ${Number(state.offer_count)}` : ''}</p>` +
    `${left > 36e5 ? `<p class="small muted auction-till-v164">До ${gimmiCore.when(state.ends_at, 1)}</p>` : `<p class="auction-clock" data-auction-clock="${request.id}">${auctionTimeText(left)}</p>`}` +
    `${!mine && state.own_price != null ? `<p>Твоя цена: ${money(state.own_price)} · ${state.own_state === 'offer_removed' ? 'Предложение снято' : state.is_leader ? 'Сейчас лучшая' : 'Есть цена ниже'}</p>` : ''}` +
    `${state.can_bid ? `<p class="small">Следующая цена — не выше ${money(state.max_next_price)}. Сравнивается цена предложения; доставка учитывается отдельно.</p>${state.own_offer_id ? `<button class="btn block" data-auction-bid="${request.id}" data-on-click="openAuctionBid('${state.own_offer_id}')">Снизить свою цену</button>` : ''}` : ''}` +
    `${!mine && Number(state.max_next_price) < 1 ? '<p class="small muted">Достигнут минимальный уровень цены. Новую ставку сделать нельзя.</p>' : ''}` +
    `${mine ? '<p class="small muted">Выбор продавца откроется после окончания торгов. Условия желания и шаг зафиксированы; торги можно завершить досрочно.</p>' : ''}`;
}
function updateAuctionControls(id) {
  const state = cachedAuction(id);
  for (const button of document.querySelectorAll('[data-auction-bid]'))
    if (button.dataset.auctionBid === id)
      button.disabled = !state || state.status !== 'active' || auctionRemaining(state) === 0;
  for (const button of document.querySelectorAll('[data-auction-select]'))
    if (button.dataset.auctionSelect === id) {
      button.disabled = !auctionSelectionAllowed(id);
      const request = requests.find(r => r.id === id); // п. 744: причина — по состоянию, а не всегда «торги»
      button.title = !button.disabled ? '' : request && (request.expired_at || !requestIsCurrent(request)) ? 'Срок желания вышел' : 'Выбор после окончания торгов';
    }
  for (const button of document.querySelectorAll('[data-auction-edit]'))
    if (button.dataset.auctionEdit === id) {
      button.disabled = !!state && state.status !== 'none';
      button.title = button.disabled ? 'Условия желания зафиксированы торгами' : '';
    }
  /* торги кончились — вести в форму, которую сервер не примет, незачем */
  const allow = window.gimmiAuctionOfferAllowedV164(typeof requests === 'undefined' ? null : requests.find(r => r.id === id));
  for (const button of document.querySelectorAll(`#modal button[data-on-click="openOffer('${id}')"]:not([data-auction-bid]),#modal button[data-state-action-v121="offer:${id}"]`)) {
    if (button.hidden === allow) button.hidden = !allow;
  }
  if (typeof balanceRequestPrimaryV51 === 'function') balanceRequestPrimaryV51(id);
  if (typeof guardOfferButtonsV55 === 'function') guardOfferButtonsV55(id);
}
async function reloadAuctionOffers(id, owner) {
  const { data, error } = await db
    .from('offers')
    .select('id,request_id,seller_id,price,description,created_at,valid_until')
    .eq('request_id', id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (user?.id !== owner) return;
  const previous = offers.filter(o => o.request_id === id),
    changed =
      previous.length !== (data || []).length ||
      (data || []).some(row => previous.find(o => o.id === row.id)?.price !== row.price);
  const fresh = (data || []).map(row => {
    const item = previous.find(o => o.id === row.id);
    return item ? Object.assign(item, row) : row;
  });
  offers = [...offers.filter(o => o.request_id !== id), ...fresh];
  for (const node of document.querySelectorAll('[data-auction-offer-price]')) {
    const item = offers.find(o => o.id === node.dataset.auctionOfferPrice);
    if (item) node.textContent = money(item.price);
  }
  const comparison = $('offerComparisonDetails');
  if (changed && comparison?.isConnected && comparisonRequestId === id) {
    const request = requests.find(r => r.id === id),
      selected = offers.filter(o => o.request_id === id && comparisonOfferIds.has(o.id));
    if (request && selected.length >= 2) {
      const expanded = typeof captureComparisonV53 === 'function' ? captureComparisonV53(comparison) : [],
        horizontal = comparison.querySelector('.offer-comparison-scroll')?.scrollLeft || 0,
        vertical = $('modal').scrollTop;
      comparison.innerHTML = detailedOfferComparisonMarkup(request, selected);
      const panel = comparison.querySelector('[data-auction-panel]');
      if (panel) panel.innerHTML = auctionPanelContent(request, cachedAuction(id));
      comparison.querySelector('.offer-comparison-scroll').scrollLeft = horizontal;
      if (typeof restoreComparisonV53 === 'function') restoreComparisonV53(comparison, expanded);
      $('modal').scrollTop = vertical;
      for (const o of selected) loadOfferGallery(o.id);
    }
  }
  updateAuctionControls(id);
  const ids = (data || []).map(o => o.id);
  if (ids.length) {
    const photos = await db.from('offer_images').select('id,offer_id,path,created_at').in('offer_id', ids);
    if (!photos.error && user?.id === owner)
      offerImages = [...offerImages.filter(i => !ids.includes(i.offer_id)), ...(photos.data || [])];
  }
  const host = $('requestOffers');
  if (host?.dataset.requestId === id) await loadDetailedRequestOffers(id);
}
async function loadAuctionPanel(id) {
  const owner = user?.id,
    before = auctionFeedPhase(auctionFeedSummaries.get(id)),
    panels = [...document.querySelectorAll('[data-auction-panel]')].filter(p => p.dataset.requestId === id);
  try {
    const state = await auctionRead(id);
    if (user?.id !== owner) return;
    const request = requests.find(r => r.id === id);
    if (!request) return;
    for (const panel of panels)
      if (panel.isConnected) {
        panel.innerHTML = auctionPanelContent(request, state);
        panel.hidden = state.status === 'none' && !panel.innerHTML;
      }
    updateAuctionControls(id);
    if (before !== auctionFeedPhase(auctionFeedSummaries.get(id))) redrawAuctionFeeds(); // карточка в ленте под окном говорит то же
    gimmiCore.hooks.run('auction:shown', { panels, request, state }); // обновляется также у гостя
    if (!user) return;
    if (state.status !== 'none' && panels.some(p => p.isConnected)) await reloadAuctionOffers(id, owner);
  } catch (error) {
    if (user?.id === owner) {
      if (!auctionFeedSeen.has(id)) auctionFeedUnsure.add(id);
      auctionFeedSeen.set(id, Date.now());
      for (const panel of panels)
        if (panel.isConnected && !owner && !auctionFeedUnsure.has(id)) panel.hidden = true;
        else if (panel.isConnected)
          panel.innerHTML = `<p class="small muted">${esc(auctionError(error))}</p><button class="btn ghost" data-on-click="loadAuctionPanel('${id}')">Повторить</button>`;
      updateAuctionControls(id);
    }
  }
}
/* Форма «Включить торги» — файл по требованию: её открывают один раз на желание. */
function openAuctionSetup(id) {
  if (requireAuth()) gimmiCore.lazy('auction-setup-v164.js', () => window.gimmiAuctionSetup).then(open => open(id), error => toast(error.message));
}
async function openAuctionBidOrChat(offer) {
  try {
    const state = await auctionRead(offer.request_id);
    if (state.status === 'active' && state.can_bid && auctionRemaining(state) > 0)
      return openAuctionBid(offer.id, state);
  } catch (error) {
    reportError('caught_error', 'auction', 'auctionRead', error);
  }
  return openChat(offer.id);
}
async function openAuctionBid(id, provided) {
  if (!requireAuth()) return;
  const owner = user.id,
    offer = offers.find(o => o.id === id && o.seller_id === owner);
  if (!offer) return toast('Твоё предложение недоступно');
  const same = gimmiCore.same('Снизить свою цену'); // новый аудит, п. 533
  try {
    if (typeof ensureCurrentRequestLifetime === 'function') await ensureCurrentRequestLifetime(offer.request_id);
    const state = provided || (await auctionRead(offer.request_id));
    if (!same()) return;
    if (state.status !== 'active' || !state.can_bid || auctionRemaining(state) === 0 || state.own_offer_id !== id)
      throw Error('Снижение цены сейчас недоступно. Обнови торги');
    modal({
      title: 'Снизить свою цену',
      body: `<p>Твоя цена: ${money(state.own_price)}<br>Лучшая цена: <span data-bid-best>${money(state.best_price)}</span><br>Шаг: ${money(state.min_step)}</p><button class="btn ghost block" data-on-click="openPrivateFloor('${id}')">Мой личный предел цены</button><form id="auctionBidForm"><label class="fieldset"><span class="fieldlabel">Новая цена, ₽</span><input class="field" name="price" type="number" required min="1" max="${esc(state.max_next_price)}" step="0.01" value="${esc(state.max_next_price)}"></label><p class="small muted">Доставку, гарантию, фотографии и описание эта ставка не меняет. Вернуть прежнюю цену нельзя. До ${gimmiCore.when(state.ends_at, 1)}.</p><p class="small" role="alert"></p><button type="submit" class="btn block">Подтвердить снижение</button><button type="button" class="btn ghost block" style="margin-top:8px" data-on-click="openAuctionBid('${id}')">Обновить лучшую цену</button></form>`
    });
    $('auctionBidForm')?.addEventListener('submit', event => submitAuctionBid(event, offer, state));
    gimmiCore.hooks.run('auction:form', { form: $('auctionBidForm'), state });
  } catch (error) {
    same(1);
    toast(auctionError(error));
  }
}
async function submitAuctionBid(event, offer, state) {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy || !requireAuth()) return;
  const owner = user.id,
    button = form.querySelector('[type=submit]'),
    alert = form.querySelector('[role=alert]');
  form.dataset.busy = 'true';
  button.disabled = true;
  alert.textContent = '';
  try {
    const price = Number(new FormData(form).get('price'));
    if (!Number.isFinite(price) || price < 1 || price > 1e9) throw Error('Проверь новую цену');
    const { data, error } = await db.rpc('hochu_auction_lower_v244', {
      p_offer_id: offer.id,
      p_price: price,
      p_expected_price: state.own_price
    });
    if (error) throw error;
    if (user?.id !== owner) return;
    auctionStore(data, owner);
    const item = offers.find(o => o.id === offer.id);
    if (item) item.price = data.own_price;
    if (form.isConnected) {
      closeModal();
      showRequest(offer.request_id);
    }
    loadNotifications().catch(() => {});
    toast('Новая цена принята');
  } catch (error) {
    /* Аудит 116, п. 660: пока человек думал, кто-то снизил цену — сразу показываем новую лучшую и подставляем допустимую. */
    const now = await auctionRead(offer.request_id).catch(() => null); /* ignore: останется текст отказа */
    if (!form.isConnected || user?.id !== owner) return;
    const moved = now?.can_bid && Number(now.max_next_price) < Number(state.max_next_price);
    if (moved) {
      Object.assign(state, now);
      $('modal').querySelector('[data-bid-best]').textContent = money(now.best_price);
      form.elements.price.max = form.elements.price.value = now.max_next_price;
    }
    alert.textContent = moved ? `Лучшая цена уже ${money(now.best_price)}. Подставили ${money(now.max_next_price)} — проверь и подтверди.` : auctionError(error);
  } finally {
    delete form.dataset.busy;
    if (form.isConnected) button.disabled = false;
  }
}
async function loadAuctionOfferForm(id, form, refused) {
  const host = form?.querySelector('[data-auction-form]');
  if (!host) return;
  const owner = user?.id;
  try {
    const state = await auctionRead(id);
    if (!form.isConnected || user?.id !== owner) return;
    if (state.status === 'none') return;
    host.hidden = false;
    const active = state.status === 'active' && state.can_bid && auctionRemaining(state) > 0;
    host.innerHTML = active
      ? `<b>Торги идут</b><p class="small">${state.best_price == null ? 'Первая ставка — не выше бюджета' : 'Лучшая цена: ' + money(state.best_price)}. Твоя цена — не выше ${money(state.max_next_price)}. Шаг ${money(state.min_step)}.</p>`
      : `<b>${state.status === 'selected' ? 'Продавец уже выбран' : state.status === 'closed' ? 'Желание закрыто' : state.status === 'active' && auctionRemaining(state) > 0 ? 'Снизить цену уже нельзя' : 'Торги завершены'}</b><p class="small">Новые предложения к этому желанию не принимаются.</p><button type="button" class="btn ghost block" data-on-click="openBuyerChatV50('${id}')">Написать покупателю</button>`;
    form.querySelector('[type=submit]').disabled = !active;
    if (active) {
      form.elements.price.max = state.max_next_price;
      form.elements.price.step = '0.01';
      gimmiCore.hooks.run('auction:form', { form, state, refused }); // п. 753: опоздавшую цену подставляет и объясняет price-unit-v122.js
    }
  } catch (error) {
    host.hidden = false;
    if (host.isConnected)
      host.textContent = 'Не удалось проверить торги. При отправке сервер проверит допустимую цену.';
  }
}
setInterval(() => {
  if (typeof user === 'undefined' || document.visibilityState !== 'visible') return;
  for (const el of document.querySelectorAll('[data-auction-clock]')) {
    const state = cachedAuction(el.dataset.auctionClock);
    if (state) {
      el.textContent = auctionTimeText(auctionRemaining(state));
      updateAuctionControls(state.request_id);
    }
  }
}, 1000);
setInterval(() => {
  if (!user || !db || document.visibilityState !== 'visible') return;
  const ids = new Set([...document.querySelectorAll('[data-auction-panel]')].map(p => p.dataset.requestId));
  for (const id of ids) {
    // Торги по своему желанию включает только его автор: пока их нет, перечитывать нечего (164.3.82, п. 114).
    if (cachedAuction(id)?.status === 'none' && requests.find(r => r.id === id)?.buyer_id === user.id) continue;
    loadAuctionPanel(id);
  }
}, 15000);
