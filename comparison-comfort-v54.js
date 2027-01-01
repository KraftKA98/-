let comparisonStampV54 = null;
const comparisonSettingsV54 = new Map();
function comparisonSettingsForV54(id) {
  const stamp = accountStampV29();
  if (stamp !== comparisonStampV54) {
    comparisonSettingsV54.clear();
    comparisonStampV54 = stamp;
  }
  if (!comparisonSettingsV54.has(id))
    comparisonSettingsV54.set(id, { differences: true, preferred: null, loaded: false, pending: false, error: false });
  return comparisonSettingsV54.get(id);
}
function comparisonRowsV54(r, selected) {
  const definitions = [
    ['Цена предложения', gimiPriceUnitV122.offerBaseText, true],
    ['Полная стоимость', o => offerTotalText(o, r.category)],
    ...(offerGoodsCategory(r.category)
      ? [
          ['Получение и доставка', offerDeliveryText],
          ['Состояние', o => offerTerms(o).condition || 'Нужно уточнить']
        ]
      : []),
    ['Срок', offerDaysTextV33],
    ...(offerWarrantyCategory(r.category) ? [['Гарантия', offerWarrantyText]] : []),
    ['Рейтинг', offerRatingText],
    ['Доступность', o => offerUnavailableV55(o) || 'Можно рассмотреть'],
    ['Отличия', o => o.alternative_diff || 'Не указаны'],
    ['Действует до', o => (o.valid_until ? gimmiCore.until(o.valid_until) : 'Без указанного срока')]
  ];
  return definitions.map(([label, render, primary]) => ({
    label,
    primary,
    values: selected.map(o => render(o) || 'Нужно уточнить')
  }));
}
function differingComparisonRowsV54(rows) {
  return rows.filter(
    row => new Set(row.values.map(v => String(v).replace(/\s+/g, ' ').trim().toLocaleLowerCase('ru'))).size > 1
  );
}
/* п. 779: чего не указал ни один продавец — для «Спросить всех» в полосе своего желания */
window.gimmiCompareUnknown = (r, all) =>
  comparisonRowsV54(r, all).filter(row => row.values.every(unknownValueV157)).map(row => row.label.toLocaleLowerCase('ru')).join(', ');
comparisonOverviewV53 = function (r, selected) {
  const state = comparisonSettingsForV54(r.id),
    known = comparisonRowsV54(r, selected),
    unknown = known.filter(row => row.values.every(unknownValueV157)),
    all = known.filter(row => !unknownValueV157Row(row)),
    rows = state.differences && selected.length > 1 ? differingComparisonRowsV54(all) : all;
  return `<section class="comparison-overview-v53" aria-label="Краткое сравнение">${comparisonVerdictV157(r, selected)}${unknown.length ? `<p class="comparison-unknown-v157">Не указано у всех: ${esc(unknown.map(row => row.label.toLocaleLowerCase('ru')).join(', '))}${selected.length > 1 ? ` <button type="button" class="btn ghost" data-action="cmp-ask-all" data-request="${esc(r.id)}" data-ask="${esc(unknown.map(row => row.label.toLocaleLowerCase('ru')).join(', '))}">Спросить всех</button>` : ' — спроси продавца кнопкой «Уточнить».'}</p>` : ''}<div class="comparison-toolbar-v54"><label><input type="checkbox" ${state.differences && selected.length > 1 ? 'checked' : ''} ${selected.length < 2 ? 'disabled' : ''} data-on-change="toggleComparisonDifferencesV54('${r.id}',this.checked)"> Только различия</label><p class="small muted">${selected.length < 2 ? 'Остался один вариант. Добавь другие из списка предложений.' : 'Предпочтительный вариант — личная отметка. Окончательный выбор продавца подтверждается отдельно.'}</p></div><table style="--comparison-count-v53:${selected.length}"><caption>Условия рядом · ${selected.length}</caption><thead><tr><th scope="col">Условия</th>${selected.map((o, i) => `<th scope="col"><button type="button" class="mini-link" data-on-click="showSeller('${o.seller_id}')">${esc(offerReputation(o)?.name || 'Продавец ' + (i + 1))}</button><button type="button" class="comparison-preferred-v54 ${state.preferred === o.id ? 'active' : ''}" aria-pressed="${state.preferred === o.id}" aria-label="${state.preferred === o.id ? 'Снять отметку предпочтительного варианта' : 'Отметить как предпочтительный вариант'}" ${!state.loaded ? 'disabled' : ''} data-on-click="setPreferredOfferV54('${r.id}','${o.id}',this)">${state.preferred === o.id ? '★ Отмечено' : '☆ Отметить'}</button><button type="button" class="mini-link" data-on-click="removeComparisonOfferV54('${o.id}')" ${selected.length < 2 ? 'disabled title="Оставь хотя бы один вариант"' : ''}>Убрать</button></th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr class="${row.primary ? 'comparison-price-v53' : ''}"><th scope="row">${esc(row.label)}</th>${row.values.map(value => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}<tr><th scope="row">Действия</th>${selected.map(o => `<td><button type="button" class="btn ghost" data-on-click="clarifyOffer('${o.id}')">Уточнить</button>${r.buyer_id === user?.id && r.status === 'open' && !r.is_hidden && !gimmiCore.dealOf(r.id, o.id) ? `<button type="button" class="btn" data-auction-select="${r.id}" aria-label="Выбрать продавца" data-on-click="selectOffer('${o.id}')">Выбрать</button>` : ''}</td>`).join('')}</tr></tbody></table>${state.differences ? '<p class="small muted">Одинаковые строки скрыты. Полные сведения доступны ниже.</p>' : ''}${state.error ? `<p class="small" role="alert">Не удалось загрузить личную отметку. <button type="button" class="mini-link" data-on-click="loadComparisonPreferredV54('${r.id}')">Повторить</button></p>` : !state.loaded ? '<p class="small muted">Загружаем личную отметку…</p>' : ''}<p class="small muted">Неуказанные условия нужно уточнить. Итог включает доставку только при известной стоимости.</p></section>`;
};
function refreshComparisonOverviewV54() {
  const host = $('offerComparisonDetails'),
    r = requests.find(x => x.id === comparisonRequestId);
  if (!host || !r) return;
  const selected = offers
      .filter(o => o.request_id === r.id && comparisonOfferIds.has(o.id))
      .sort((a, b) => Number(!!offerUnavailableV55(a)) - Number(!!offerUnavailableV55(b))),
    box = host.querySelector('.comparison-overview-v53');
  if (box) box.outerHTML = comparisonOverviewV53(r, selected);
  updateAuctionControls(r.id);
}
function toggleComparisonDifferencesV54(id, value) {
  comparisonSettingsForV54(id).differences = !!value;
  refreshComparisonOverviewV54();
}
function removeComparisonOfferV54(id) {
  if (comparisonOfferIds.size < 2) return;
  comparisonOfferIds.delete(id);
  return openDetailedOfferComparison(true);
}
async function loadComparisonPreferredV54(id) {
  const state = comparisonSettingsForV54(id),
    stamp = accountStampV29();
  if (state.pending || state.loaded) return;
  state.pending = true;
  try {
    const data = await comfortRpcV54('preferred_get', { request_id: id });
    if (!accountCurrentV29(stamp)) return;
    state.preferred = data.offer_id;
    state.loaded = true;
    state.error = false;
  } catch {
    if (accountCurrentV29(stamp)) state.error = true;
  } finally {
    state.pending = false;
    if (accountCurrentV29(stamp)) {
      paintPreferredBadgesV54(id);
      if (comparisonRequestId === id) refreshComparisonOverviewV54();
    }
  }
}
async function setPreferredOfferV54(requestId, id, button) {
  const state = comparisonSettingsForV54(requestId);
  if (!state.loaded || button.disabled) return;
  const stamp = accountStampV29();
  button.disabled = true;
  button.textContent = 'Сохраняем…';
  try {
    const data = await comfortRpcV54('preferred_set', {
      request_id: requestId,
      offer_id: state.preferred === id ? null : id
    });
    if (!accountCurrentV29(stamp)) return;
    state.preferred = data.offer_id;
    paintPreferredBadgesV54(requestId);
    if (comparisonRequestId === requestId) refreshComparisonOverviewV54();
  } catch (e) {
    if (accountCurrentV29(stamp)) {
      toast(e.message || 'Не удалось сохранить отметку');
      refreshComparisonOverviewV54();
    }
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}
async function openOfferHistoryV54(id, offset = 0) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('offer-history:' + id, () => openOfferHistoryV54(id, offset));
  modal({
    title: 'История условий',
    body: '<section id="offerHistoryV54" data-workspace-private><p class="loader">Загружаем изменения…</p></section>'
  });
  const host = $('offerHistoryV54');
  try {
    const data = await comfortRpcV54('history', { offer_id: id, offset });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<p class="small muted">Здесь записаны изменения цены и описания. Более ранние версии предложения не сохранились. История не подтверждает оплату или передачу.</p>${data.rows.map(x => `<article class="card"><span class="small muted">${gimmiCore.when(x.created_at)}</span>${Number(x.old_price) !== Number(x.new_price) ? `<p><b>Цена: ${money(x.old_price)} → ${money(x.new_price)}</b></p>` : ''}${x.old_description !== x.new_description ? `<details><summary>Изменились описание или условия</summary><b>Было</b><p class="qa-text">${esc(x.old_description || 'Не указано')}</p><b>Стало</b><p class="qa-text">${esc(x.new_description || 'Не указано')}</p></details>` : ''}</article>`).join('') || '<p class="small muted">Записанных изменений цены и описания на этой странице нет.</p>'}<div class="row">${offset ? `<button class="btn ghost" data-on-click="openOfferHistoryV54('${id}',${Math.max(0, offset - 20)})">Назад</button>` : ''}${data.more ? `<button class="btn ghost" data-on-click="openOfferHistoryV54('${id}',${offset + 20})">Далее</button>` : ''}</div>${data.deal_id ? '<section id="conditionDatesV54">Загружаем согласование условий и дат…</section>' : ''}`;
    if (data.deal_id) void loadConditionDatesV54(data.deal_id, host, stamp);
  } catch (e) {
    if (host.isConnected && accountCurrentV29(stamp))
      host.innerHTML = `<p role="alert">${esc(gimmiCore.humanError(e.message || 'Не удалось загрузить историю'))}</p><button class="btn ghost" data-on-click="openOfferHistoryV54('${id}',${offset})">Повторить</button>`;
  }
}
async function loadConditionDatesV54(dealId, host, stamp) {
  const target = host.querySelector('#conditionDatesV54');
  const results = await Promise.allSettled([
    guidanceRpcV32('get', { deal_id: dealId }),
    workspaceRpc('deal_get', { deal_id: dealId })
  ]);
  if (!accountCurrentV29(stamp) || !target?.isConnected) return;
  const dates = results[0].status === 'fulfilled' ? results[0].value.events || [] : [],
    flow = results[1].status === 'fulfilled' ? results[1].value.events || [] : [];
  target.innerHTML =
    '<h3>Согласование и даты сделки</h3>' +
    [
      ...dates.map(x => ({
        date: x.created_at,
        label:
          {
            propose: 'Предложена дата',
            accept: 'Дата согласована',
            decline: 'Дата отклонена',
            delay: 'Сообщение о задержке'
          }[x.kind] || 'Изменение срока',
        text: x.at ? gimmiCore.until(x.at) : x.note || ''
      })),
      ...flow
        .filter(x => ['agreement', 'agreed'].includes(x.stage))
        .map(x => ({
          date: x.created_at,
          label: 'Подтверждены условия',
          text: x.actor === 'buyer' ? 'Покупатель' : 'Продавец'
        }))
    ]
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
      .map(
        x =>
          `<p><b>${esc(x.label)}</b> · ${esc(x.text)}<br><span class="small muted">${gimmiCore.when(x.date)}</span></p>`
      )
      .join('') +
    (results.some(x => x.status === 'rejected')
      ? '<p class="small" role="alert">Часть истории недоступна. Открой этапы сделки или обнови экран.</p>'
      : '');
}

function preferredOfferBadgeV54(o) {
  const r = requests.find(r => r.id === o.request_id);
  if (!user || r?.buyer_id !== user.id) return '';
  const state = comparisonSettingsForV54(r.id);
  return `<span class="chip preferred-badge-v54" data-preferred-badge-v54="${esc(o.id)}" ${state.loaded && state.preferred === o.id ? '' : 'hidden'}>★ Предпочтительный</span>`;
}
function paintPreferredBadgesV54(id) {
  const state = comparisonSettingsForV54(id);
  for (const node of document.querySelectorAll('[data-preferred-badge-v54]')) {
    const o = offers.find(o => o.id === node.dataset.preferredBadgeV54);
    if (o?.request_id === id) node.hidden = !state.loaded || state.preferred !== o.id;
  }
}

/* CL2-DES-06: сравнение начинается с вывода — кто дешевле и кто ответил первым; условия, которые не указал никто,
   собраны в одну строку вместо нескольких строк «Нужно уточнить». */
function unknownValueV157(v) {
  return /^(Нужно уточнить|Не указаны?|Не указано)$/i.test(String(v).trim());
}
function unknownValueV157Row(row) {
  return row.values.every(unknownValueV157);
}
/* 157.11 · CL2-DES-06: чипы приоритета «Цена · Скорость · Надёжность · Гарантия» — вывод сверху называет лучший вариант
   по выбранному; выбор запоминается на устройстве. */
const CMP_PRIO_V157 = [
  ['price', 'Цена'],
  ['speed', 'Скорость'],
  ['trust', 'Надёжность'],
  ['warranty', 'Гарантия']
];
function cmpPrioV157() {
  try {
    const v = localStorage.getItem('gimmi-cmp-prio-v157');
    return CMP_PRIO_V157.some(([k]) => k === v) ? v : 'price';
  } catch {
    return 'price';
  }
}
function cmpBestV157(key, selected, name) {
  const H = gimmiCore.html;
  if (key === 'speed') {
    const known = selected.filter(o => offerDaysV33(o) != null).sort((a, b) => offerDaysV33(a) - offerDaysV33(b)),
      fast = known.length > selected.length / 2 && known[0];
    return fast
      ? H`<p><span>Быстрее всего получить</span><b>${name(fast)}</b><small>${offerDaysTextV33(fast)}</small></p>`
      : H`<p><span>Скорость</span><b>${known.length ? 'Срок известен не у всех' : 'Срок не указал никто'}</b><small>Спроси продавцов</small></p>`;
  }
  if (key === 'trust') {
    const top = selected
      .map(o => [o, offerReputation(o)])
      .filter(([, x]) => x && Number(x.count) > 0)
      .sort(
        (a, b) => (Number(b[1].average) || 0) - (Number(a[1].average) || 0) || Number(b[1].count) - Number(a[1].count)
      )[0];
    return top
      ? H`<p><span>Надёжнее по отзывам</span><b>${name(top[0])}</b><small>${Number(top[1].average).toFixed(1)} ★ · ${gimmiCore.plural(Number(top[1].count), 'отзыв', 'отзыва', 'отзывов')}</small></p>`
      : H`<p><span>Надёжность</span><b>Отзывов пока нет ни у кого</b><small>Смотри строку доверия у продавца</small></p>`;
  }
  if (key === 'warranty') {
    const top = selected
      .map(o => [o, Number(offerTerms(o).warranty_months) || 0])
      .filter(([, m]) => m > 0)
      .sort((a, b) => b[1] - a[1])[0];
    return top
      ? H`<p><span>Дольше гарантия</span><b>${name(top[0])}</b><small>${gimmiCore.plural(top[1], 'месяц', 'месяца', 'месяцев')}</small></p>`
      : H`<p><span>Гарантия</span><b>Срок гарантии не указал никто</b><small>Спроси продавцов</small></p>`;
  }
  return '';
}
function comparisonVerdictV157(r, selected) {
  if (selected.length < 2) return '';
  const available = selected.filter(o => typeof offerUnavailableV55 !== 'function' || !offerUnavailableV55(o));
  const name = o => offerReputation(o)?.name || 'Продавец ' + (selected.indexOf(o) + 1);
  const prio = cmpPrioV157(),
    chips = gimmiCore.html`<div class="cmp-prio-v157" role="group" aria-label="Что важнее">${CMP_PRIO_V157.map(([k, t]) => gimmiCore.html`<button type="button" class="chip" data-action="cmp-prio" data-key="${k}" aria-pressed="${k === prio ? 'true' : 'false'}">${t}</button>`)}</div>`;
  const cheap = available.find(o => o.id === offerMarksV33(available).cheap);
  const budget = Number(r.budget),
    U = gimiPriceUnitV122,
    rate = U.byRate(available),
    byHour = U.wishUnit(r.description).code === 'hour'; // бюджет за час — только для ставки
  const cost = cheap && (rate ? U.rateOf(cheap) : offerTotalV33(cheap));
  const delta = cheap && budget > 0 && rate === byHour ? Math.round((1 - cost / budget) * 100) : null;
  const first = selected
    .filter(o => o.created_at)
    .reduce((a, b) => (!a || Date.parse(b.created_at) < Date.parse(a.created_at) ? b : a), null);
  return gimmiCore.html`<div class="comparison-verdict-v157" role="status">${chips}${gimmiCore.html.raw(String(cmpBestV157(prio, selected, name)))}${cheap ? gimmiCore.html`<p><span>Дешевле всего</span><b>${name(cheap)}, ${rate ? U.rateText(cheap) : money(cost)}</b>${delta > 0 ? gimmiCore.html`<small>на ${delta}% ниже бюджета</small>` : ''}</p>` : ''}${first && first !== cheap ? gimmiCore.html`<p><span>Первым ответил</span><b>${name(first)}</b></p>` : ''}</div>`.toString();
}

gimmiCore.actions.on('cmp-prio', el => {
  try {
    localStorage.setItem('gimmi-cmp-prio-v157', el.dataset.key);
  } catch (e) {
    gimmiCore.report('cmp-prio', 'comparison-comfort-v54', e);
  }
  refreshComparisonOverviewV54();
});
/* «Спросить всех»: один и тот же вопрос уходит в переписку с каждым продавцом из сравнения — после подтверждения. */
gimmiCore.actions.on('cmp-ask-all', async el => {
  const r = requests.find(x => x.id === el.dataset.request);
  if (!r || !user) return;
  const list = offers.filter(o => o.request_id === r.id && ('all' in el.dataset ? !window.gimmiDeclined?.(o) : comparisonOfferIds.has(o.id)));
  const body = 'Подскажи, пожалуйста: ' + el.dataset.ask + '?';
  if (!list.length || !confirm(`Отправить вопрос «${body}» продавцам: ${list.length}?`) || !approveMessageText(body))
    return;
  el.disabled = true;
  let failed = 0;
  for (const o of list) {
    try {
      const { error } = await db.from('messages').insert({ offer_id: o.id, sender_id: user.id, body });
      if (error) throw error;
    } catch (e) {
      failed++;
      gimmiCore.report('cmp-ask-all', 'comparison-comfort-v54', e);
    }
  }
  el.disabled = false;
  toast(
    failed
      ? `Отправлено ${list.length - failed} из ${list.length}. Остальным напиши через «Уточнить».`
      : 'Вопрос отправлен всем продавцам — ответы придут в переписку'
  );
});
