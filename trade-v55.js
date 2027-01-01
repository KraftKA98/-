const feedbackLabelsV55 = {
  price: 'Не подошла цена',
  model: 'Не подошла модель или характеристики',
  delivery: 'Не подошли условия получения',
  mistake: 'Цена похожа на ошибку',
  other: 'Другая причина',
  unspecified: 'Причина не указана'
};
let tradeStampV55 = null,
  tradeMetaBusyV55 = false;
const tradeOfferMetaV55 = new Map();
// Один признак снятия для выбора, переписки и счётчиков.
tradeOfferMetaV55.removed = id => tradeOfferMetaV55.get(id)?.again?.answer === false;
async function tradeRpcV55(action, data = {}) {
  const r = await db.rpc('hochu_trade_v55', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
function quantityForV55(r) {
  const n = Number(r?.quantity ?? (r?.id ? requests.find(x => x.id === r.id)?.quantity : 1) ?? 1);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 1;
}
function quantityMarkupV55(r, price = null) {
  const n = quantityForV55(r);
  if (n === 1) return '';
  const total = Number(price ?? r.budget);
  return `<p class="quantity-v55"><b>${n} шт.</b>${Number.isFinite(total) ? ` · ${money(Math.round((total / n) * 100) / 100)} за штуку${price === null ? '' : ' без доставки'}` : ''}</p>`;
}
function quantityFormV55(p) {
  const n = quantityForV55(p);
  return `<label class="fieldset quantity-field-v55"><span class="fieldlabel">Количество товара, шт.</span><input class="field" name="quantity" type="number" min="1" max="10000" step="1" value="${n}" ${p.id ? 'readonly' : ''}><span class="small muted">${p.id ? 'Количество зафиксировано при публикации.' : 'Для одного товара оставь 1.'}</span></label>`;
}
function updateQuantityFormV55(form) {
  if (!form) return;
  const field = form.elements.quantity;
  if (!field) return;
  const category = form.elements.category?.value || '',
    goods = offerGoodsCategory(category);
  field.closest('label').hidden = !goods;
  field.disabled = !goods;
  if (!goods && !requestEditorState?.editing) field.value = '1';
}
function localDateTimeV55(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function offerExpiryFormV55() {
  return `<label class="fieldset"><span class="fieldlabel">Цена действует до — необязательно</span><input name="valid_until" class="field" type="datetime-local" min="${localDateTimeV55(new Date(Date.now() + 60000).toISOString())}"><span class="small muted">До 90 дней. В торгах — не раньше их окончания.</span></label>`;
}
function offerExpiryValueV55(form) {
  const raw = form.elements.valid_until?.value;
  if (!raw) return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime()) || date <= new Date() || date.getTime() > Date.now() + 90 * 86400000)
    throw Error('Укажи будущий срок цены, не дальше 90 дней');
  return date.toISOString();
}
function offerUnavailableV55(o) {
  if (!o) return 'Предложение недоступно';
  // Новый аудит, п. 588: продавец пока не может продолжить (аккаунт ограничен). Причину не называем.
  if (window.gimiStatesV121?.row(o.id)?.seller_off) return 'Продавец сейчас недоступен. Выбери другое предложение';
  const m = tradeOfferMetaV55.get(o.id),
    expires = o.valid_until || m?.valid_until;
  if (expires && Date.parse(expires) <= Date.now()) return 'Срок цены истёк. Уточни новое предложение в чате';
  if (m?.feedback) return 'Предложение отклонено. Сначала верни его на рассмотрение';
  if (m?.again?.answer === false) return m.again.reason ? 'Продавец снял предложение' : 'Продавец ответил, что предложение уже не в силе';
  return '';
}
function offerStatusMarkupV55(o) {
  const meta = tradeOfferMetaV55.get(o.id),
    until = o.valid_until || meta?.valid_until,
    expired = until && Date.parse(until) <= Date.now(),
    chosen = deals.some(d => d.offer_id === o.id);
  return `<section data-trade-status-v55="${esc(o.id)}" class="offer-status-v55">${until ? `<p class="${expired ? 'expired-v55' : 'small muted'}">${expired ? 'Срок цены истёк' : 'Цена действует до ' + gimmiCore.when(until, 1)}${expired && chosen ? ' · выбранная сделка сохраняется' : ''}</p>` : ''}${meta?.feedback ? `<p class="declined-v55">${o.seller_id === user?.id ? 'Покупатель отклонил' : 'Ты отклонил'}: ${esc(feedbackLabelsV55[meta.feedback.reason] || 'Причина не указана')}${meta.feedback.note ? `<br>${esc(meta.feedback.note)}` : ''}</p>` : ''}${window.gimmiOffers ? gimmiOffers.changed(o) + gimmiOffers.hold(o) : ''}${window.gimmiAgain?.offer(o, meta?.again) || ''}</section>`;
}
function tradeOfferToolsV55(o) {
  const r = requests.find(x => x.id === o.request_id);
  if (
    user &&
    o.seller_id === user.id &&
    r?.status === 'open' &&
    !gimmiCore.dealOf(r.id) &&
    offerUnavailableV55(o).startsWith('Срок')
  )
    return `<button type="button" class="mini-link" data-on-click="openRenewOfferV55('${o.id}')">Подтвердить прежнюю цену</button>${window.gimmiOffers?.tools(o) || ''}`;
  if (!user || r?.buyer_id !== user.id) return window.gimmiOffers?.tools(o) || ''; // продавцу — «Изменить предложение» (п. 455)
  const active = tradeOfferMetaV55.get(o.id)?.feedback;
  return `<div class="trade-offer-tools-v55"><button type="button" class="mini-link" data-on-click="openSellerNoteV55('${o.seller_id}')">Личная заметка</button>${!gimmiCore.dealOf(r.id) ? `<button type="button" class="mini-link" data-on-click="${active ? `restoreOfferV55('${o.id}',this)` : `openOfferFeedbackV55('${o.id}')`}">${active ? 'Вернуть на рассмотрение' : 'Отклонить с причиной'}</button>` : ''}</div>`;
}
async function hydrateTradeOffersV55(rows = offers) {
  if (!user || !db) return;
  const stamp = accountStampV29();
  if (stamp !== tradeStampV55) {
    tradeStampV55 = stamp;
    tradeOfferMetaV55.clear();
    tradeMetaBusyV55 = false;
  }
  const ids = [...new Set(rows.filter(Boolean).map(x => x.id))];
  if (!ids.length || tradeMetaBusyV55) return;
  tradeMetaBusyV55 = stamp;
  /* Аудит 164.3.117, п. 764: у продавца с тысячей предложений — указатели вместо перебора всех списков на каждой строке. */
  const byOffer = new Map(offers.map(o => [o.id, o])),
    byWish = new Map(requests.map(r => [r.id, r]));
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const data = await tradeRpcV55('meta', { ids: ids.slice(i, i + 200) });
      if (!accountCurrentV29(stamp)) return;
      for (const m of data) {
        tradeOfferMetaV55.set(m.id, m);
        const o = byOffer.get(m.id);
        if (o) o.valid_until = m.valid_until;
        const r = o && byWish.get(o.request_id);
        if (r) r.quantity = m.quantity;
      }
    }
    renderTradeOffersV55();
  } catch {
    /* Selection remains protected by the server. */
  } finally {
    if (tradeMetaBusyV55 === stamp) tradeMetaBusyV55 = false;
  }
}
function renderTradeOffersV55() {
  const chat = document.querySelector('#modal .chat-deal-actions'), id = $('chatMessages')?.dataset.offerId;
  if (chat?.querySelector('[data-removed-chat-v164],[data-on-click^="selectOfferFromChat("]')) {
    const o = offers.find(o => o.id === id);
    if (o && !!chat.querySelector('[data-removed-chat-v164]') !== tradeOfferMetaV55.removed(o.id)) chat.outerHTML = chatDealActions(o, requests.find(r => r.id === o.request_id));
  }
  for (const host of document.querySelectorAll('[data-trade-status-v55]')) {
    const o = offers.find(o => o.id === host.dataset.tradeStatusV55);
    if (o) host.outerHTML = offerStatusMarkupV55(o);
  }
  for (const host of document.querySelectorAll('[data-trade-offer-tools-v55]')) {
    const o = offers.find(o => o.id === host.dataset.tradeOfferToolsV55);
    if (o) host.innerHTML = tradeOfferToolsV55(o);
  }
  guardOfferButtonsV55();
}
function guardOfferButtonsV55(id = null) {
  for (const button of document.querySelectorAll('button[data-on-click*="selectOffer("]')) {
    const oid = button.getAttribute('data-on-click')?.match(/selectOffer\('([^']+)'/)?.[1],
      o = offers.find(o => o.id === oid);
    if (!o || (id && o.request_id !== id)) continue;
    const reason = offerUnavailableV55(o);
    // п. 588: у недоступного продавца кнопки «Выбрать» нет вовсе (после обновления списка она вернётся сама).
    if (window.gimiStatesV121?.row(o.id)?.seller_off) {
      button.remove();
      continue;
    }
    if (reason) {
      button.disabled = true;
      button.title = reason;
      button.dataset.tradeDisabledV55 = 'true';
    } else if (button.dataset.tradeDisabledV55) {
      delete button.dataset.tradeDisabledV55;
      button.disabled = false;
      button.title = '';
      const r = requests.find(r => r.id === o.request_id);
      if (r && typeof cachedAuction === 'function') {
        const state = cachedAuction(r.id);
        if (
          r.buyer_id !== user?.id ||
          r.status !== 'open' ||
          gimmiCore.dealOf(r.id) ||
          !state ||
          ['selected', 'closed'].includes(state.status) ||
          (state.status === 'active' && auctionRemaining(state) > 0)
        )
          button.disabled = true;
      }
    }
  }
}
async function openOfferFeedbackV55(id) {
  if (!requireAuth()) return;
  const o = offers.find(o => o.id === id);
  if (!o) return;
  enterViewV50('feedback:' + id, () => openOfferFeedbackV55(id));
  modal({
    title: 'Причина отказа',
    body: `<p class="small muted">Выбранную причину и комментарий увидит продавец. Желание останется открытым для других предложений.</p><form data-on-submit="sendFeedbackV55(event,'${id}')"><label class="fieldlabel">Причина<select class="field" name="reason">${Object.entries(
      feedbackLabelsV55
    )
      .map(([value, label]) => `<option value="${value}">${label}</option>`)
      .join(
        ''
      )}</select></label><label class="fieldlabel">Комментарий — необязательно<textarea name="note" class="field" maxlength="300"></textarea></label><p role="alert"></p><button class="btn block" type="submit">Отклонить и передать причину</button></form>`
  });
}
async function sendFeedbackV55(e, id) {
  e.preventDefault();
  const form = e.target,
    stamp = accountStampV29(),
    feedback = beginSubmitV52(form, 'Сохраняем…'),
    f = new FormData(form);
  try {
    await tradeRpcV55('feedback', { offer_id: id, active: true, reason: f.get('reason'), note: f.get('note') });
    if (!accountCurrentV29(stamp) || !form.isConnected) return;
    tradeOfferMetaV55.delete(id);
    await hydrateTradeOffersV55([offers.find(o => o.id === id)]);
    showRequest(offers.find(o => o.id === id).request_id);
  } catch (error) {
    if (accountCurrentV29(stamp)) failSubmitV52(form, error.message);
  } finally {
    endSubmitV52(feedback, true);
  }
}
async function restoreOfferV55(id, button) {
  if (button.disabled) return;
  const stamp = accountStampV29();
  button.disabled = true;
  try {
    await tradeRpcV55('feedback', { offer_id: id, active: false });
    if (accountCurrentV29(stamp)) await hydrateTradeOffersV55([offers.find(o => o.id === id)]);
    document.dispatchEvent(new Event('gimmi:states')); // п. 653: статус желания и число на кнопке — сразу
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(e.message);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
async function openSellerNoteV55(id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('seller-note:' + id, () => openSellerNoteV55(id));
  modal({
    title: 'Личная заметка о продавце',
    body: '<section id="sellerNoteV55" data-workspace-private>Загружаем заметку…</section>'
  });
  const host = $('sellerNoteV55');
  try {
    const data = await tradeRpcV55('note_get', { seller_id: id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<p class="small muted">Видно только тебе.</p><form data-on-submit="saveSellerNoteV55(event,'${id}')"><textarea name="note" class="field" maxlength="1000" aria-label="Личная заметка">${esc(data.note)}</textarea><p class="small muted">Пустая заметка удалит сохранённый текст.</p><button class="btn" type="submit">Сохранить</button><p role="status"></p></form>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = gimmiCore.humanError(e.message);
  }
}
async function saveSellerNoteV55(e, id) {
  e.preventDefault();
  const form = e.target,
    stamp = accountStampV29(),
    f = beginSubmitV52(form, 'Сохраняем…');
  try {
    await tradeRpcV55('note_set', { seller_id: id, note: form.elements.note.value });
    if (accountCurrentV29(stamp) && form.isConnected)
      form.querySelector('[role=status]').textContent = 'Заметка сохранена';
  } catch (error) {
    if (accountCurrentV29(stamp)) failSubmitV52(form, error.message);
  } finally {
    endSubmitV52(f, true);
  }
}
function requestTradeToolsV55(r) {
  return user && r.buyer_id === user.id
    ? `<div class="request-trade-tools-v55"><button class="mini-link" type="button" data-on-click="openPriceWatchV55('${r.id}')">Уведомить о цене</button><button class="mini-link" type="button" data-on-click="openWishStatsV55('${r.id}')">Статистика желания</button></div>`
    : '';
}
async function openPriceWatchV55(id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('price-watch:' + id, () => openPriceWatchV55(id));
  modal({
    title: 'Уведомление о нужной цене',
    body: '<section id="priceWatchV55" data-workspace-private>Загружаем настройку…</section>'
  });
  const host = $('priceWatchV55');
  try {
    const d = await tradeRpcV55('watch_get', { request_id: id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<p class="small muted">Порог — общая цена предложения за всё количество, без доставки. Уведомление появится в колокольчике сайта; покупка не оформляется автоматически.</p><form data-on-submit="savePriceWatchV55(event,'${id}')"><label class="fieldlabel">Сумма, ₽<input class="field" type="number" name="threshold" min="0.01" max="1000000000" step="0.01" required value="${esc(d.threshold || requests.find(r => r.id === id)?.budget || '')}"></label><label><input type="checkbox" name="enabled" ${d.enabled ? 'checked' : ''}> Уведомлять при достижении порога</label><button class="btn block" type="submit">Сохранить порог</button><p role="status"></p></form>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = gimmiCore.humanError(e.message);
  }
}
async function savePriceWatchV55(e, id) {
  e.preventDefault();
  const form = e.target,
    stamp = accountStampV29(),
    f = beginSubmitV52(form, 'Сохраняем…');
  try {
    await tradeRpcV55('watch_set', {
      request_id: id,
      threshold: Number(form.elements.threshold.value),
      enabled: form.elements.enabled.checked
    });
    if (accountCurrentV29(stamp) && form.isConnected)
      form.querySelector('[role=status]').textContent = 'Настройка сохранена';
    void loadNotifications();
  } catch (error) {
    if (accountCurrentV29(stamp)) failSubmitV52(form, error.message);
  } finally {
    endSubmitV52(f, true);
  }
}
async function openWishStatsV55(id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('wish-stats:' + id, () => openWishStatsV55(id));
  modal({
    title: 'Статистика желания',
    body: '<section id="wishStatsV55" data-workspace-private>Загружаем показатели…</section>'
  });
  const host = $('wishStatsV55');
  try {
    const d = await tradeRpcV55('stats', { request_id: id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const ratio = (n, total) => (total ? Math.round((n / total) * 1000) / 10 + '%' : 'Нет данных');
    host.innerHTML = `<div class="stats-v55">${[
      ['Учтённых просмотров продавцов', d.views],
      ['Откликнулись после просмотра', d.offered_after_view],
      ['Всего предложений', d.offers],
      ['Выбрано предложений', d.selected],
      ['Завершено сделок', d.completed],
      ['Просмотр → отклик', ratio(d.offered_after_view, d.views)],
      ['Предложение → выбор', ratio(d.selected, d.offers)]
    ]
      .map(([label, value]) => `<div><b>${esc(value)}</b><span>${esc(label)}</span></div>`)
      .join(
        ''
      )}</div><p class="small muted">Учтены зарегистрированные продавцы и записи сайта. Анонимные просмотры не считаются. Это последовательность действий, а не доказательство причин покупки. Завершение сделки подтверждается отдельно.</p>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected) host.textContent = gimmiCore.humanError(e.message);
  }
}
function handoverCardV55(s) {
  return `<section class="handover-v55" data-handover-v55="${s.deal_id}"><b>Согласованные условия</b><p class="small muted">Загружаем выбранное предложение и дату…</p></section>`;
}
/* CL2-FIX-12: у завершённой или отменённой сделки — итог сделки, а не подсказка «Нужно уточнить доставку». */
function dealOutcomeTextV157(id, d, offer) {
  const status =
    (typeof deals !== 'undefined' && Array.isArray(deals) ? deals.find(x => x.id === id)?.status : null) ||
    d.status ||
    '';
  const total = offerTotalText(offer, d.category);
  if (status === 'cancelled') return 'сделка отменена';
  if (status === 'completed')
    return 'сделка завершена · ' + (/уточнить/i.test(total) ? money(d.price) + (offerGoodsCategory(d.category) ? ' без доставки' : '') : total);
  return total;
}
async function loadHandoverV55(id, host) {
  const target = host.querySelector('[data-handover-v55]'),
    stamp = accountStampV29();
  if (!target) return;
  try {
    const d = await tradeRpcV55('handover', { deal_id: id });
    if (!accountCurrentV29(stamp) || !target.isConnected) return;
    const goods = offerGoodsCategory(d.category),
      offer = { price: d.price, description: d.description },
      schedule = d.schedule;
    target.innerHTML = `<h3>${goods ? 'Передача товара' : 'Выполнение работы'}</h3><p><small>Цена продавца${goods ? ' без доставки' : ''}</small><br><b>${window.gimmiDealRules?.agreed(d.price, d.was) || money(d.price)}</b>${d.quantity > 1 ? ' за ' + d.quantity + ' шт.' : ''}</p><p><b>Итог: ${esc(dealOutcomeTextV157(id, d, offer))}</b></p>${d.quantity > 1 ? quantityMarkupV55({ quantity: d.quantity, budget: d.price }) : ''}<dl><div><dt>Способ получения</dt><dd>${esc(goods ? offerDeliveryText(offer) : 'Выполнение работы по согласованным условиям')}</dd></div><div><dt>Согласованная дата</dt><dd>${esc(scheduleDateV32(schedule.agreed_at))}</dd></div><div><dt>Город</dt><dd>${esc(d.city)}</dd></div></dl>${schedule.proposal_at ? `<p class="small">Предложенная дата ещё ожидает подтверждения: ${esc(scheduleDateV32(schedule.proposal_at))}</p>` : ''}<details><summary>Условия выбранного предложения</summary><p class="qa-text">${esc(d.description || 'Подробности уточняются в переписке')}</p></details>`;
  } catch {
    if (target.isConnected && accountCurrentV29(stamp))
      target.innerHTML = '<p class="small">Не удалось загрузить согласованные условия. Этапы сделки остаются доступны.</p>';
  }
}
document.addEventListener('input', e => {
  if (e.target.closest?.('form') && ['quantity', 'budget'].includes(e.target.name))
    updateQuantityFormV55(e.target.form);
});
const detailsBaseV55 = requestDetailsMarkupV51;
requestDetailsMarkupV51 = r => quantityMarkupV55(r) + detailsBaseV55(r);
const summaryBaseV55 = offerSummaryV50;
offerSummaryV50 = function (o, category, actions = false) {
  const r = requests.find(r => r.id === o.request_id);
  return offerStatusMarkupV55(o) + (r ? quantityMarkupV55(r, o.price) : '') + summaryBaseV55(o, category, actions);
};
const noticeNeedsBaseV55 = noticeNeedsReplyV36;
noticeNeedsReplyV36 = n => (!n.read_at && n.title === 'Цена достигла твоего порога') || noticeNeedsBaseV55(n);
setInterval(() => {
  if (document.visibilityState === 'visible') renderTradeOffersV55();
}, 15000);

async function openRenewOfferV55(id) {
  if (!requireAuth()) return;
  enterViewV50('renew-offer:' + id, () => openRenewOfferV55(id));
  modal({
    title: 'Подтвердить прежнюю цену',
    body: `<p class="small muted">Сумма и условия предложения сохраняются. Новый срок относится только к ещё не выбранному предложению.</p><form data-on-submit="renewOfferV55(event,'${id}')"><label class="fieldlabel">Новый срок цены<input name="valid_until" type="datetime-local" class="field" required value="${localDateTimeV55(new Date(Date.now() + 7 * 86400000).toISOString())}"></label><label class="growth-check"><input type="checkbox" required> Подтверждаю прежнюю цену и условия</label><button type="submit" class="btn block">Подтвердить цену</button><p role="alert"></p></form>`
  });
}
async function renewOfferV55(e, id) {
  e.preventDefault();
  const form = e.target,
    stamp = accountStampV29(),
    f = beginSubmitV52(form, 'Подтверждаем…');
  try {
    await tradeRpcV55('renew', { offer_id: id, valid_until: offerExpiryValueV55(form) });
    if (!accountCurrentV29(stamp) || !form.isConnected) return;
    await hydrateTradeOffersV55([offers.find(o => o.id === id)]);
    showRequest(offers.find(o => o.id === id).request_id);
  } catch (error) {
    if (accountCurrentV29(stamp)) failSubmitV52(form, error.message);
  } finally {
    endSubmitV52(f, true);
  }
}
const comparisonRowsBaseV55 = comparisonRowsV54;
comparisonRowsV54 = function (r, selected) {
  const rows = comparisonRowsBaseV55(r, selected),
    n = quantityForV55(r);
  if (n > 1)
    rows.splice(
      2,
      0,
      { label: 'Количество', values: selected.map(() => n + ' шт.') },
      {
        label: 'Товар за единицу без доставки',
        values: selected.map(o => money(Math.round((Number(o.price) / n) * 100) / 100))
      }
    );
  return rows;
};
// Новый аудит, п. 588: статусы обновились (продавец стал недоступен или вернулся) — пересматриваем кнопки «Выбрать».
document.addEventListener('gimmi:states', () => guardOfferButtonsV55());
