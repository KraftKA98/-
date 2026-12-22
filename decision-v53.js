// Presentation uses existing permission-checked actions; it never confirms a deal itself.
let attentionSequenceV53 = 0;
function comparisonOverviewV53(request, selected) {
  const row = (label, render, primary = false) =>
    `<tr class="${primary ? 'comparison-price-v53' : ''}"><th scope="row">${esc(label)}</th>${selected.map(o => `<td>${esc(render(o) || 'Нужно уточнить')}</td>`).join('')}</tr>`;
  return `<section class="comparison-overview-v53" aria-label="Краткое сравнение"><table style="--comparison-count-v53:${selected.length}"><caption>Условия рядом · ${selected.length} предложения</caption><thead><tr><th scope="col">Условия</th>${selected.map((o, i) => `<th scope="col"><button type="button" class="mini-link" onclick="showSeller('${o.seller_id}')">${esc(offerReputation(o)?.name || 'Продавец ' + (i + 1))}</button></th>`).join('')}</tr></thead><tbody>${row('Полная стоимость', o => offerTotalText(o, request.category), true)}${row('Цена предложения', o => money(o.price))}${offerGoodsCategory(request.category) ? row('Получение и доставка', offerDeliveryText) + row('Состояние', o => offerTerms(o).condition) : ''}${row('Срок', offerDaysTextV33)}${offerWarrantyCategory(request.category) ? row('Гарантия', offerWarrantyText) : ''}${row('Рейтинг', offerRatingText)}<tr><th scope="row">Обсудить</th>${selected.map(o => `<td><button type="button" class="btn ghost" onclick="clarifyOffer('${o.id}')">Уточнить</button>${request.buyer_id === user?.id && request.status === 'open' && !request.is_hidden && !deals.some(d => d.request_id === request.id) ? `<button type="button" class="btn" data-auction-select="${request.id}" aria-label="Выбрать продавца" onclick="selectOffer('${o.id}')">Выбрать</button>` : ''}</td>`).join('')}</tr></tbody></table><p class="small muted">Неуказанные условия нужно уточнить у продавца. Итог включает доставку только при известной стоимости. Рейтинг относится к завершённым сделкам.</p></section>`;
}
function publicationTipsV53(values) {
  const definitions = requestFieldDefinitions(values.category || ''),
    has = key => definitions.some(([k]) => k === key),
    tips = [];
  if (has('model') && !String(values.model || '').trim())
    tips.push({ field: 'detail_model', text: 'Укажи модель, если ищешь конкретную. Можно оставить свободный выбор.' });
  if (has('condition') && !values.condition)
    tips.push({ field: 'detail_condition', text: 'Уточни состояние: новое, б/у или любой вариант.' });
  if (has('delivery') && !values.delivery)
    tips.push({ field: 'detail_delivery', text: 'Выбери способ получения, если это важно.' });
  if (!String(values.description || '').trim())
    tips.push({ field: 'description', text: 'Добавь важные пожелания к товару или результату работы.' });
  if (!values.photos)
    tips.push({ field: 'photo', text: 'Можно добавить фото-пример, чтобы продавец лучше понял запрос.' });
  return tips;
}
function publicationChecklistV53(form, state) {
  const f = new FormData(form),
    tips = publicationTipsV53({
      category: f.get('category'),
      model: f.get('detail_model'),
      condition: f.get('detail_condition'),
      delivery: f.get('detail_delivery'),
      description: f.get('description'),
      photos: state.files.length + state.keep.length
    });
  return `<aside class="publication-check-v53" aria-label="Проверка перед публикацией"><b>${tips.length ? 'Можно сделать запрос точнее' : 'Основные подробности заполнены'}</b><p class="small muted">Эти уточнения необязательны. Можно опубликовать желание сейчас.</p>${tips.length ? `<ul>${tips.map(t => `<li><button type="button" class="mini-link" onclick="fixPreviewFieldV53('${t.field}')">${esc(t.text)}</button></li>`).join('')}</ul>` : ''}</aside>`;
}
function focusWishFieldV53(form, name) {
  if (!form) return;
  const field = name === 'photo' ? form.querySelector('[data-request-photos]') : form.elements[name];
  if (!field) return;
  for (let node = field.parentElement; node && node !== form; node = node.parentElement)
    if (node.tagName === 'DETAILS') node.open = true;
  field.focus();
  if (name === 'photo') field.click();
}
/* 164.3.3 (аудит, п. 075): «Новое предложение» по желанию, где продавец уже выбран или желание закрыто, — не задача.
   Такие уведомления не показываются в «Нужно действие» и помечаются прочитанными. */
const staleOfferNoticeV164 = n => {
  if (!n.request_id || !/^Новое предложение/.test(n.title || '')) return false;
  const r = requests.find(x => x.id === n.request_id);
  return deals.some(d => d.request_id === n.request_id) || (!!r && r.status !== 'open');
};
function attentionRowsV53(actions, notices, calls = []) {
  const rows = [],
    seen = new Set(),
    stale = [];
  for (const x of actions) {
    if (!x?.id || !actionLabelsV33[x.kind]) continue;
    const key = x.kind + ':' + x.id;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ source: 'action', kind: x.kind, id: x.id, title: x.title, label: actionLabelsV33[x.kind] });
  }
  for (const c of calls) {
    if (!c?.id || !['direct', 'offer'].includes(c.kind)) continue;
    rows.push({ source: 'call', call: c, title: c.peer_name || 'Пользователь', label: 'Пропущенный звонок' });
  }
  for (const n of notices) {
    if (!noticeNeedsReplyV36(n)) continue;
    if (staleOfferNoticeV164(n)) {
      stale.push(n.id);
      continue;
    }
    const key =
      'notice:' +
      (n.qa_event || n.auction_event || n.request_event || n.title) +
      ':' +
      (n.offer_id || n.request_id || n.id);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ source: 'notice', notice: n, title: n.body || n.title, label: n.title });
  }
  if (stale.length && user)
    db.from('notifications')
      .update({ read_at: new Date().toISOString() })
      .in('id', stale)
      .eq('recipient_id', user.id)
      .then(({ error }) => {
        if (error) gimmiCore.report('stale-notice', 'decision-v53', error);
        else for (const n of notices) if (stale.includes(n.id)) n.read_at = n.read_at || new Date().toISOString();
      });
  return rows;
}
async function renderAttentionV53(tools) {
  let host = $('attentionV53');
  if (!host) {
    host = document.createElement('section');
    host.id = 'attentionV53';
    host.className = 'attention-v53';
    host.setAttribute('data-workspace-private', '');
    /* CL2-UX-08: один блок «Нужно действие» сверху, над вкладками «Моих дел». */ (
      document.querySelector('#activity .activity-tabs-v34') || tools
    ).before(host);
  }
  const sequence = ++attentionSequenceV53,
    stamp = accountStampV29();
  host.hidden = !user;
  if (!user) {
    host.replaceChildren();
    return;
  }
  if (mode !== 'activity') return;
  // Гимми 97: блок виден, только когда есть на что ответить; пока идёт проверка, прежнее содержимое остаётся на месте.
  if (!host.dataset.readyV97) host.hidden = true;
  const results = await attentionReadV138(() =>
    Promise.allSettled([
      outcomesRpcV33('actions', { offset: 0 }),
      loadNotifications(),
      attentionCallsRpcV53('list', { offset: 0 })
    ])
  );
  if (sequence !== attentionSequenceV53 || !accountCurrentV29(stamp) || !host.isConnected || mode !== 'activity')
    return;
  const actions = results[0].status === 'fulfilled' && Array.isArray(results[0].value?.rows) ? results[0].value : null,
    noticeOK = results[1].status === 'fulfilled',
    calls = results[2].status === 'fulfilled' && Array.isArray(results[2].value?.rows) ? results[2].value : null,
    rows = attentionRowsV53(actions?.rows || [], noticeOK ? notifications : [], calls?.rows || []),
    partial = !actions || !noticeOK || !calls;
  host.dataset.readyV97 = '1';
  if (!rows.length && !partial) {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  host.hidden = false;
  const extra = rows.length - 5,
    missed = (calls?.rows || []).length;
  host.innerHTML = `<div class="row between"><b>${rows.length ? 'Нужно действие <span class="attention-count-v97">' + rows.length + '</span>' : 'Не всё загрузилось'}</b>${partial ? `<button type="button" class="mini-link" onclick="attentionCacheV138=null;renderAttentionV53($('activityToolsV34'))">Повторить</button>` : ''}</div>${partial ? '<p class="small" role="alert">Часть событий не загрузилась. Нажми «Повторить».</p>' : ''}${rows
    .slice(0, 5)
    .map(
      (x, i) =>
        `<article><strong>${uiIconLabel(esc(x.label))}</strong><span class="small muted">${esc(x.title || '')}</span>${x.source === 'call' ? attentionCallButtonsV53(x.call) : x.source === 'notice' ? notificationActionMarkup(x.notice) : `<button type="button" class="mini-link" data-attention-action-v53="${i}">Открыть</button>`}</article>`
    )
    .join(
      ''
    )}${extra > 0 || missed ? `<div class="attention-links-v53">${extra > 0 ? `<button type="button" class="mini-link" onclick="openMyActionsV33()">Ещё ${extra} — все действия</button>` : ''}${missed ? '<button type="button" class="mini-link" onclick="openAttentionCallsV53()">Пропущенные звонки</button>' : ''}</div>` : ''}`;
  for (const button of host.querySelectorAll('[data-attention-action-v53]'))
    button.onclick = () => {
      if (!accountCurrentV29(stamp)) return;
      const x = rows[Number(button.dataset.attentionActionV53)];
      if (x.kind === 'chat') return openDirectChatV237(x.id);
      if (['date', 'due'].includes(x.kind)) return openDealScheduleV32(x.id);
      return openDealFlow(x.id);
    };
}
function captureComparisonV53(host) {
  return [...host.querySelectorAll('details')].map(d => d.open);
}
function restoreComparisonV53(host, state) {
  [...host.querySelectorAll('details')].forEach((d, i) => {
    if (i < state.length) d.open = state[i];
  });
}

async function attentionCallsRpcV53(action, data = {}) {
  if (action !== 'list') attentionCacheV138 = null;
  const r = await db.rpc('hochu_attention_calls_v53', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
function attentionCallButtonsV53(c, offset = null) {
  return `<div class="attention-call-actions-v53"><button type="button" class="mini-link" onclick="openAttentionCallV53('${c.kind}','${c.context_id}')">В чат</button><button type="button" class="mini-link" aria-label="Отметить вызов просмотренным" onclick="markAttentionCallV53('${c.id}',this,${offset})">✓ Просмотрено</button></div>`;
}
function openAttentionCallV53(kind, id) {
  if (!requireAuth()) return;
  if (kind === 'direct') return openDirectChatV237(id);
  if (kind === 'offer') return openChat(id);
}
async function markAttentionCallV53(id, button, offset = null) {
  if (!requireAuth() || button.disabled) return;
  const stamp = accountStampV29();
  button.disabled = true;
  try {
    await attentionCallsRpcV53('seen', { id });
    if (!accountCurrentV29(stamp) || !button.isConnected) return;
    if (offset !== null) return openAttentionCallsV53(offset);
    return renderAttentionV53($('activityToolsV34'));
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(e.message || 'Не удалось отметить вызов');
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
async function openAttentionCallsV53(offset = 0) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('attention-calls:' + offset, () => openAttentionCallsV53(offset));
  modal({
    title: 'Пропущенные звонки',
    body: '<section id="attentionCallsV53" data-workspace-private role="status">Загружаем вызовы…</section>'
  });
  const host = $('attentionCallsV53');
  try {
    const data = await attentionCallsRpcV53('list', { offset });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (!Array.isArray(data?.rows)) throw Error('Список вызовов недоступен');
    host.innerHTML = `<p class="small muted">Непросмотренные входящие вызовы за последние 30 дней. Отметка просмотра не удаляет историю переписки.</p>${data.rows.map(c => `<article class="card"><strong>${esc(c.peer_name)}</strong><p class="small muted">${esc(new Date(c.created_at).toLocaleString('ru-RU'))}</p>${attentionCallButtonsV53(c, offset)}</article>`).join('') || '<p class="empty">Непросмотренных вызовов на этой странице нет.</p>'}<div class="attention-links-v53">${offset ? `<button type="button" class="btn ghost" onclick="openAttentionCallsV53(${Math.max(0, offset - 20)})">Назад</button>` : ''}${data.more ? `<button type="button" class="btn ghost" onclick="openAttentionCallsV53(${offset + 20})">Далее</button>` : ''}</div>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(e.message || 'Не удалось загрузить вызовы')}</p><button class="btn ghost" onclick="openAttentionCallsV53(${offset})">Повторить</button>`;
  }
}
