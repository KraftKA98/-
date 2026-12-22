// All personal data stays in memory and is invalidated on every account epoch.
const priorOffersV33 = new Map();
let priorTimerV33 = null,
  priorStampV33 = null;
async function outcomesRpcV33(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_outcomes_v33', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function resetOutcomesV33() {
  priorOffersV33.clear();
  clearTimeout(priorTimerV33);
  priorStampV33 = null;
  document.querySelectorAll('[data-prior-v33]').forEach(n => n.remove());
}
function offerDaysV33(o) {
  const v = offerTerms(o).handover_days;
  return v == null ? null : Number(v);
}
function offerDaysTextV33(o) {
  const t = offerTerms(o),
    days = offerDaysV33(o),
    handover = String(t.handover || '').trim();
  const today = days === 0 || /^сегодня$/iu.test(handover);
  const sent = new Date(o.updated_at || o.created_at || NaN),
    now = new Date();
  if (today && (!Number.isFinite(sent.getTime()) || sent.toDateString() !== now.toDateString()))
    return 'Уточнить у продавца';
  if (today) return /^сегодня$/iu.test(handover) || !handover ? 'Сегодня, по словам продавца' : 'Сегодня · ' + handover;
  const lead = days == null ? '' : 'В течение ' + days + ' дн.';
  return [...new Set([lead, handover].filter(Boolean))].join(' · ') || 'Уточнить у продавца';
}
function offerTotalV33(o) {
  const r = requests.find(r => r.id === o.request_id);
  if (!r) return null;
  const shipping = offerGoodsCategory(r.category) ? offerShippingCost(o) : 0;
  return shipping == null ? null : Number(o.price) + shipping;
}
function offerSortValueV33(o, sort) {
  return (sort === 'days' ? offerDaysV33(o) : offerTotalV33(o)) ?? Infinity;
}
function offerBadgesV33(o) {
  const rows = offers.filter(x => x.request_id === o.request_id),
    t = offerTerms(o),
    known = offerTotalV33(o),
    days = offerDaysV33(o),
    badges = [];
  const method = x => (offerTerms(x).delivery === 'Самовывоз' ? 'pickup' : 'delivery');
  if (
    rows.length > 1 &&
    known != null &&
    rows.every(x => offerTotalV33(x) != null && method(x) === method(o)) &&
    known === Math.min(...rows.map(offerTotalV33))
  )
    badges.push('<span class="chip green">' + uiIcon('money') + 'Минимальная итоговая сумма в подборке</span>');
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
    priorStampV33 = stamp;
  }
  const ids = [...new Set([...document.querySelectorAll('[data-prior-v33]')].map(n => n.dataset.priorV33))].filter(
    id => !priorOffersV33.has(id)
  );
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
  }
}
function comparisonMobileV33(request, selected) {
  schedulePriorV33();
  return `<section class="comparison-mobile-v33" aria-label="Сравнение на телефоне">${selected.map(o => `<article class="card"><h3>${esc(offerReputation(o)?.name || 'Продавец')}</h3>${presenceMarkupV41(o.seller_id)}<button class="mini-link" onclick="showSeller('${o.seller_id}')">Профиль и отзывы →</button>${offerBadgesV33(o)}<dl class="offer-term-list"><dt>Цена предложения</dt><dd>${money(o.price)}</dd><dt class="comparison-total-v41">Полная стоимость</dt><dd class="comparison-total-v41">${esc(offerTotalText(o, request.category))}</dd>${offerGoodsCategory(request.category) ? `<dt>Наличие</dt><dd>${esc(offerTerms(o).availability || 'Нужно уточнить')}</dd><dt>Состояние</dt><dd>${esc(offerTerms(o).condition || 'Нужно уточнить')}</dd><dt>Доставка</dt><dd>${esc(offerDeliveryText(o))}</dd>` : ''}<dt>Срок</dt><dd>${esc(offerDaysTextV33(o))}</dd>${offerWarrantyCategory(request.category) ? `<dt>Гарантия</dt><dd>${esc(offerWarrantyText(o))}</dd>` : ''}<dt>Репутация</dt><dd>${esc(offerRatingText(o))}</dd></dl>${offerFitMarkup(request, o)}<details><summary>Описание продавца</summary><p class="qa-text">${esc(o.description)}</p></details>${offerImages.some(i => i.offer_id === o.id) ? `<div class="photo-grid" id="galleryMobile-${o.id}">Загрузка фото…</div>` : ''}<button class="btn ghost block" onclick="clarifyOffer('${o.id}')">Уточнить условия</button>${!deals.some(d => d.request_id === request.id) && request.status === 'open' && !request.is_hidden ? `<button class="btn block" data-auction-select="${request.id}" onclick="selectOffer('${o.id}')">Выбрать продавца</button>` : ''}<button class="btn ghost block" onclick="showRequest('${request.id}')">Все предложения</button></article>`).join('')}</section><p class="small muted">Отметки сравнивают доступные предложения. Итоги сравниваются при известной стоимости и одинаковом способе получения. Сроки указаны продавцами, без гарантии доставки; при неполных данных отметка не ставится. Равные варианты получают одинаковую отметку.</p>`;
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
  return `<section class="wish-tools-v33" id="wishToolsV33" data-request-id="${r.id}" data-workspace-private><p class="small">Загружаем просмотры и настройки…</p></section>${typeof requestTradeToolsV55 === 'function' ? requestTradeToolsV55(r) : ''}`;
}
async function loadWishToolsV33(id) {
  const host = $('wishToolsV33');
  if (!host || host.dataset.requestId !== id || !user) return;
  const stamp = accountStampV29();
  try {
    const s = await outcomesRpcV33('watch_get', { id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<div class="wish-tools-row-v49"><span class="small" data-viewers-v49="${Number(s.viewers) || 0}" aria-label="Просмотрели продавцы: ${Number(s.viewers) || 0}">👀 <b>${Number(s.viewers) || 0}</b></span><button class="card-icon-v45" title="${s.enabled ? 'Выключить' : 'Включить'} уведомления о новых предложениях" aria-label="${s.enabled ? 'Выключить' : 'Включить'} уведомления о новых предложениях" aria-pressed="${!!s.enabled}" onclick="toggleWishWatchV33('${id}',${!s.enabled},this)">${uiIcon(s.enabled ? 'bell' : 'bellOff', 'only')}</button><details><summary aria-label="О счётчике просмотров и уведомлениях" title="О просмотрах и уведомлениях">ⓘ</summary><p class="small muted">Уникальные продавцы, открывшие желание. Повторные просмотры не увеличивают число. Уведомления — в колокольчике на сайте, без SMS и push.</p></details></div>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost" onclick="loadWishToolsV33('${id}')">Повторить загрузку</button>`;
  }
}
function toggleWishWatchV33(id, enabled, button) {
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    await outcomesRpcV33('watch_set', { id, enabled });
    if (accountCurrentV29(stamp)) await loadWishToolsV33(id);
  });
}
const actionLabelsV33 = {
  chat: '💬 Прочитать сообщение и ответить',
  date: '📅 Ответить на предложение даты',
  agree: '🤝 Подтвердить условия',
  handover: '📦 Указать передачу товара или начало работы',
  work_done: '🛠 Указать выполнение работы',
  receive: '✅ Проверить получение товара или результат работы',
  complete: '🏁 Завершить сделку',
  due: '⏰ Проверить сделку: согласованный срок наступил'
};
async function openMyActionsV33(offset = 0) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: '✅ Мои действия',
    body: '<section id="myActionsV33" data-workspace-private aria-busy="true">Загружаем актуальные действия…</section>'
  });
  const host = $('myActionsV33');
  try {
    const s = await outcomesRpcV33('actions', { offset });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.setAttribute('aria-busy', 'false');
    host.innerHTML = `<p class="small muted">Действия по твоим сделкам и непрочитанные личные чаты. Открой нужный пункт и проверь условия перед подтверждением. Наступление срока не подтверждает получение автоматически.</p><button class="btn ghost block" onclick="openMyActionsV33(${offset})">↻ Обновить</button>${s.rows.map(x => `<article class="card"><b>${esc(actionLabelsV33[x.kind] || 'Проверить сделку')}</b><p>${esc(x.title)}</p><button class="btn block" onclick="${x.kind === 'chat' ? 'openDirectChatV237' : x.kind === 'date' || x.kind === 'due' ? 'openDealScheduleV32' : 'openDealFlow'}('${x.id}')">Открыть</button></article>`).join('') || '<p class="empty">Нет непрочитанных личных чатов и действий по сделкам, требующих твоего подтверждения.</p>'}<div class="workspace-actions">${offset ? `<button class="btn ghost" onclick="openMyActionsV33(${Math.max(0, offset - 30)})">Назад</button>` : ''}${s.more ? `<button class="btn ghost" onclick="openMyActionsV33(${offset + 30})">Дальше</button>` : ''}</div><button class="btn ghost block" onclick="navigate('inbox');closeModal()">${uiIcon('chat')}Перейти в чаты и ответить</button><button class="btn ghost block" onclick="activityMode='requests';navigate('activity');closeModal()">${uiIcon('spark')}Мои желания и отклики</button>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn block" onclick="openMyActionsV33(${offset})">Повторить</button>`;
    }
  }
}
function connectionStatusV33() {
  let banner = $('connectionV33');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'connectionV33';
    banner.setAttribute('role', 'status');
    document.body.prepend(banner);
  }
  banner.hidden = navigator.onLine;
  banner.textContent =
    'Нет подключения к интернету. Не закрывай форму: введённый текст останется на экране. После восстановления связи повтори действие.';
}
window.addEventListener('online', connectionStatusV33);
window.addEventListener('offline', connectionStatusV33);
document.addEventListener('DOMContentLoaded', connectionStatusV33);
