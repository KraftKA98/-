// All personal data stays in memory and is invalidated on every account epoch.
const priorOffersV33 = new Map();
let priorPendingV33 = new Set();
let priorTimerV33 = null,
  priorStampV33 = null;
async function outcomesRpcV33(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_outcomes_v33', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function resetOutcomesV33() {
  priorOffersV33.clear();
  priorPendingV33 = new Set();
  clearTimeout(priorTimerV33);
  priorStampV33 = null;
  document.querySelectorAll('[data-prior-v33]').forEach(n => n.remove());
}
/* Новый аудит, п. 467: срок словами («завтра», «3–5 дней», «неделя») — это дата, считая от дня отправки предложения.
   Число дней продавца (handover_days) и «3 дня после оплаты» — длительность: она отсчитывается от сделки и не стареет. */
function offerTermV33(o) {
  const t = offerTerms(o),
    words = String(t.handover || '').trim(),
    days = t.handover_days == null ? null : Number(t.handover_days);
  const near = words.match(
      /^(?:сегодня|завтра|послезавтра)(?:\s*(?:[-–—/,]|или)\s*(завтра|послезавтра))?(?!\p{L})/iu
    ),
    span = words.match(
      /^(?:(?:в течени[еи]|через|за|до)\s+)?(?:(\d+)\s*(?:[-–—]\s*(\d+)\s*)?)?(рабочи\p{L}+\s+)?(дн\p{L}+|день|недел\p{L}+)(?!\p{L})/iu
    ),
    week = /^недел/iu.test(span?.[4] || '');
  const found = near || (span && (span[1] || week) ? span : null),
    rest = found ? words.slice(found[0].length).replace(/^[\s,.;·—–-]+/u, '') : words;
  let n = null;
  if (near) n = { сегодня: 0, завтра: 1, послезавтра: 2 }[(near[1] || near[0]).toLowerCase()];
  else if (found) n = Number(span[2] || span[1] || 1) * (week ? 7 : 1);
  if (n != null && !near && span[3]) n += 2 * Math.ceil(n / 5); // рабочие дни: с выходными
  if (days > 0) return { left: days, lead: `В течение ${days} дн.`, rest: found ? '' : words };
  if (days == null && n == null) return { left: null, lead: '', rest: words };
  if (days == null && !near && /^(?:после|со?|от|как)\s(?!\d)/iu.test(rest)) return { left: n, lead: '', rest: words };
  /* Продавец переписал условия — слова отсчитываем от дня правки, а не первой отправки. */
  const edit = window.gimiOfferUpdatesV124?.state(o.id),
    now = new Date(),
    end = new Date((edit && edit.was?.description !== edit.now?.description && edit.changed_at) || o.created_at || NaN);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + (days ?? n));
  const left = Math.round((end - now.setHours(0, 0, 0, 0)) / 864e5);
  if (!(left >= 0)) return { left: null, stale: true, lead: '', rest: '' };
  if ((days ?? n) === 0) return { left, lead: rest ? 'Сегодня' : 'Сегодня, по словам продавца', rest };
  return { left, lead: 'До ' + end.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }), rest };
}
const offerDaysV33 = o => offerTermV33(o).left; // дней до получения или null: срок неизвестен либо прошёл
const offerDaysTextV33 = o => {
  const { lead, rest } = offerTermV33(o);
  return [lead, rest].filter(Boolean).join(' · ') || 'Уточнить у продавца';
};
function offerTotalV33(o) {
  const r = requests.find(r => r.id === o.request_id);
  if (!r) return null;
  const shipping = offerGoodsCategory(r.category) ? offerShippingCost(o) : 0;
  return shipping == null ? null : Number(o.price) + shipping;
}
function offerSortValueV33(o, sort) {
  return (sort === 'days' ? offerDaysV33(o) : offerTotalV33(o)) ?? Infinity;
}
/* Чем сравниваем цену в этом наборе: все за час — ставкой, иначе — известным итогом. */
const offerCostV164 = list => (gimiPriceUnitV122.byRate(list) ? gimiPriceUnitV122.rateOf : offerTotalV33);
/* «Дешевле всех» и «Быстрее всех»: победитель один, сравнить есть с чем; срок — только если он известен у большинства. */
function offerMarksV33(all) {
  const one = (value, least) => {
    const known = all.map(o => [o.id, value(o)]).filter(([, v]) => v != null && Number.isFinite(v)),
      min = Math.min(...known.map(([, v]) => v)),
      top = known.filter(([, v]) => v === min);
    return known.length >= least && top.length === 1 ? top[0][0] : null;
  };
  return {
    cheap: one(offerCostV164(all), Math.max(2, all.length)),
    fast: one(offerDaysV33, Math.max(2, Math.floor(all.length / 2) + 1))
  };
}
function offerBadgesV33(o) {
  const rows = offers.filter(x => x.request_id === o.request_id),
    t = offerTerms(o),
    cost = offerCostV164(rows),
    known = cost(o),
    days = offerDaysV33(o),
    badges = [];
  const method = x => (offerTerms(x).delivery === 'Самовывоз' ? 'pickup' : 'delivery');
  if (
    rows.length > 1 &&
    known != null &&
    rows.every(x => cost(x) != null && method(x) === method(o)) &&
    known === Math.min(...rows.map(cost))
  )
    badges.push('<span class="chip green">' + uiIcon('money') + (cost === offerTotalV33 ? 'Минимальная итоговая сумма' : 'Самая низкая ставка') + ' в подборке</span>');
  if (
    rows.length > 1 &&
    days != null &&
    rows.every(x => offerDaysV33(x) != null) &&
    days === Math.min(...rows.map(offerDaysV33))
  )
    badges.push('<span class="chip">' + uiIcon('clock') + 'Самый короткий указанный срок в подборке</span>');
  badges.push(
    `<span data-prior-v33="${esc(o.id)}" ${priorOffersV33.get(o.id) === true ? '' : 'hidden'} class="chip">${uiIcon('handshake')}Покупка уже была</span>`
  );
  return '<div class="offer-badges-v33">' + badges.join('') + '</div>';
}
function schedulePriorV33() {
  clearTimeout(priorTimerV33);
  priorTimerV33 = setTimeout(loadPriorV33, 80);
}
async function loadPriorV33() {
  if (!user || !db) return;
  const stamp = accountStampV29();
  if (priorStampV33 !== stamp) {
    priorOffersV33.clear();
    priorPendingV33 = new Set();
    priorStampV33 = stamp;
  }
  const ids = [...new Set([...document.querySelectorAll('[data-prior-v33]')].map(n => n.dataset.priorV33))].filter(
    id => !priorOffersV33.has(id) && !priorPendingV33.has(id)
  );
  // A redraw can arrive while a history read is still pending, even after the RPC cache is invalidated.
  const pending = priorPendingV33;
  ids.forEach(id => pending.add(id));
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100),
        yes = new Set(await outcomesRpcV33('prior', { ids: batch }));
      if (!accountCurrentV29(stamp)) return;
      batch.forEach(id => priorOffersV33.set(id, yes.has(id)));
    }
    if (accountCurrentV29(stamp))
      document
        .querySelectorAll('[data-prior-v33]')
        .forEach(n => (n.hidden = priorOffersV33.get(n.dataset.priorV33) !== true));
  } catch (e) {
    /* Optional badge remains absent when history is unavailable. */
  } finally {
    ids.forEach(id => pending.delete(id));
  }
}
function comparisonMobileV33(request, selected) {
  schedulePriorV33();
  return `<section class="comparison-mobile-v33" aria-label="Сравнение на телефоне">${selected.map(o => `<article class="card"><h3>${esc(offerReputation(o)?.name || 'Продавец')}</h3>${presenceMarkupV41(o.seller_id)}<button class="mini-link" data-on-click="showSeller('${o.seller_id}')">Профиль и отзывы →</button>${offerBadgesV33(o)}<dl class="offer-term-list"><dt>Цена предложения</dt><dd>${gimiPriceUnitV122.hourly(o) ? gimiPriceUnitV122.rateText(o) : money(o.price)}</dd><dt class="comparison-total-v41">Полная стоимость</dt><dd class="comparison-total-v41">${esc(offerTotalText(o, request.category))}</dd>${offerGoodsCategory(request.category) ? `<dt>Наличие</dt><dd>${esc(offerTerms(o).availability || 'Нужно уточнить')}</dd><dt>Состояние</dt><dd>${esc(offerTerms(o).condition || 'Нужно уточнить')}</dd><dt>Доставка</dt><dd>${esc(offerDeliveryText(o))}</dd>` : ''}<dt>Срок</dt><dd>${esc(offerDaysTextV33(o))}</dd>${offerWarrantyCategory(request.category) ? `<dt>Гарантия</dt><dd>${esc(offerWarrantyText(o))}</dd>` : ''}<dt>Репутация</dt><dd>${esc(offerRatingText(o))}</dd></dl>${offerFitMarkup(request, o)}<details><summary>Описание продавца</summary><p class="qa-text">${esc(o.description)}</p></details>${offerImages.some(i => i.offer_id === o.id) ? `<div class="photo-grid" id="galleryMobile-${o.id}">Загрузка фото…</div>` : ''}<button class="btn ghost block" data-on-click="clarifyOffer('${o.id}')">Уточнить условия</button>${!gimmiCore.dealOf(request.id, o.id) && request.status === 'open' && !request.is_hidden ? `<button class="btn block" data-auction-select="${request.id}" data-on-click="selectOffer('${o.id}')">Выбрать продавца</button>` : ''}<button class="btn ghost block" data-on-click="showRequest('${request.id}')">Все предложения</button></article>`).join('')}</section><p class="small muted">Отметки сравнивают доступные предложения. Итоги сравниваются при известной стоимости и одинаковом способе получения. Сроки указаны продавцами, без гарантии доставки; при неполных данных отметка не ставится. Равные варианты получают одинаковую отметку.</p>`;
}
async function recordSellerViewV33(r) {
  if (!user || r.buyer_id === user.id || !db) return;
  /* CL2-FIX-09: просмотр закрытого, скрытого или истёкшего желания сервер не принимает — не вызываем. */ if (
    r.status !== 'open' ||
    r.is_hidden ||
    (typeof requestLifetimeExpired === 'function' && requestLifetimeExpired(r))
  )
    return;
  try {
    await outcomesRpcV33('seen', { id: r.id });
  } catch (e) {
    /* No view is assumed if the server rejects it. */
  }
}
function wishToolsMarkupV33(r) {
  // Новый аудит, п. 673: у скрытого желания нет просмотров — ни счётчика, ни «Повторить загрузку», ни «Активности».
  return `${r.is_hidden ? '' : `<section class="wish-tools-v33" id="wishToolsV33" data-request-id="${r.id}" data-workspace-private><p class="small">Загружаем просмотры и настройки…</p></section>`}${typeof requestTradeToolsV55 === 'function' ? requestTradeToolsV55(r) : ''}`;
}
async function loadWishToolsV33(id) {
  const host = $('wishToolsV33');
  if (!host || host.dataset.requestId !== id || !user) return;
  const stamp = accountStampV29();
  try {
    const s = await outcomesRpcV33('watch_get', { id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<span class="small" data-viewers-v49="${Number(s.viewers) || 0}" aria-label="Просмотрели продавцы: ${Number(s.viewers) || 0}">👀 <b>${Number(s.viewers) || 0}</b></span>`;
    /* Колокольчик — в строке бюджета, рядом с «Поделиться», а не отдельной строкой. Пояснение — внизу «Активности желания» (insight-v151.js). */
    const share = document.querySelector('#modal .request-price-v49 [data-on-click^="shareWish("]'),
      old = document.querySelector('#modal [data-wish-bell]'),
      name = `${s.enabled ? 'Выключить' : 'Включить'} уведомления о новых предложениях`,
      focused = !!old && old === document.activeElement;
    old?.remove();
    (share || host.lastElementChild).insertAdjacentHTML(
      share ? 'beforebegin' : 'afterend',
      `<button type="button" class="card-icon-v45" data-wish-bell title="${name}" aria-label="${name}" aria-pressed="${!!s.enabled}" data-on-click="toggleWishWatchV33('${id}',${!s.enabled},this)">${uiIcon(s.enabled ? 'bell' : 'bellOff', 'only')}</button>`
    );
    if (focused) document.querySelector('#modal [data-wish-bell]')?.focus({ preventScroll: true });
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost" data-on-click="loadWishToolsV33('${id}')">Повторить загрузку</button>`;
  }
}
function toggleWishWatchV33(id, enabled, button) {
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    await outcomesRpcV33('watch_set', { id, enabled });
    if (!accountCurrentV29(stamp)) return;
    toast(enabled ? 'Сообщим о новых предложениях' : 'О новых предложениях по этому желанию не сообщаем');
    await loadWishToolsV33(id);
  });
}
