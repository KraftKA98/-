// Presentation uses existing permission-checked actions; it never confirms a deal itself.
function comparisonOverviewV53(request, selected) {
  const row = (label, render, primary = false) =>
    `<tr class="${primary ? 'comparison-price-v53' : ''}"><th scope="row">${esc(label)}</th>${selected.map(o => `<td>${esc(render(o) || 'Нужно уточнить')}</td>`).join('')}</tr>`;
  return `<section class="comparison-overview-v53" aria-label="Краткое сравнение"><table style="--comparison-count-v53:${selected.length}">` +
    `<caption>Условия рядом · ${selected.length} предложения</caption><thead><tr><th scope="col">Условия</th>${selected.map((o, i) => `<th scope="col"><button type="button" class="mini-link" data-on-click="showSeller('${o.seller_id}')">${esc(offerReputation(o)?.name || 'Продавец ' + (i + 1))}</button></th>`).join('')}</tr></thead>` +
    `<tbody>${row('Полная стоимость', o => offerTotalText(o, request.category), true)}` +
    `${row('Цена предложения', o => money(o.price))}${offerGoodsCategory(request.category) ? row('Получение и доставка', offerDeliveryText) + row('Состояние', o => offerTerms(o).condition) : ''}${row('Срок', offerDaysTextV33)}${offerWarrantyCategory(request.category) ? row('Гарантия', offerWarrantyText) : ''}${row('Рейтинг', offerRatingText)}` +
    `<tr><th scope="row">Обсудить</th>${selected.map(o =>
      `<td><button type="button" class="btn ghost" data-on-click="clarifyOffer('${o.id}')">Уточнить</button>${
        request.buyer_id === user?.id && request.status === 'open' && !request.is_hidden && !gimmiCore.dealOf(request.id, o.id) && !tradeOfferMetaV55.removed(o.id) ? `<button type="button" class="btn" data-auction-select="${request.id}" aria-label="Выбрать продавца" data-on-click="selectOffer('${o.id}')">Выбрать</button>` : ''}</td>`).join('')}</tr></tbody></table>` +
    `<p class="small muted">Неуказанные условия нужно уточнить у продавца. Итог включает доставку только при известной стоимости. Рейтинг относится к завершённым сделкам.</p></section>`;
}
/* 164.3.86 (аудит, п. 278): на проверке перед публикацией — до трёх вопросов с готовыми ответами, только о том, чего в желании
   ещё нет. Работают правила: текст желания никуда не передаётся. Вопросы не обязательны — опубликовать можно сразу. */
const wishAskV164 = (() => {
  const WHEN = [
    ['1–2 дня', 2],
    ['Неделя', 7],
    ['Месяц', 30],
    ['Не срочно', 0]
  ];
  function questions(form) {
    const category = form.elements.category?.value || '',
      open = ([key]) => form.elements['detail_' + key]?.value === '';
    if (form.askV164?.category !== category)
      form.askV164 = {
        category,
        list: requestFieldDefinitions(category)
          .filter(d => (d[2] === 'select' || d[0] === 'deadline') && open(d))
          .slice(0, 3)
      };
    return form.askV164.list.filter(open);
  }
  function markup(list) {
    return gimmiCore.html`${list.map(
      ([key, label, type, options]) =>
        gimmiCore.html`<div class="wish-ask-v164" role="group" aria-label="${label}"><p>${key === 'deadline' ? 'Когда нужно' : label}?</p>${(
          options || WHEN.map(w => w[0])
        ).map(
          value =>
            gimmiCore.html`<button type="button" class="g-chip" data-action="wish-answer-v164" data-key="${key}" data-value="${value}">${value}</button>`
        )}</div>`
    )}`;
  }
  gimmiCore.actions.on('wish-answer-v164', el => {
    const form = wishPreviewV42?.form,
      { key, value } = el.dataset,
      field = form?.elements['detail_' + key];
    if (!field) return;
    const days = WHEN.find(w => w[0] === value)?.[1];
    if (key !== 'deadline') field.value = value;
    else if (days) field.value = new Date(Date.now() + days * 864e5).toLocaleDateString('sv');
    form.askV164.list = form.askV164.list.filter(d => d[0] !== key);
    field.dispatchEvent(new Event('change', { bubbles: true })); // черновик сохраняет ответ
    void gimmiCore.hooks.run('wish:asked', { key });
    // Предпросмотр строится заново: с новым полем и без отвеченного вопроса.
    backWishPreviewV42();
    void submitRequestEditor({ preventDefault() {}, target: form });
    wishPreviewV42?.box.querySelector('[data-action="wish-answer-v164"]')?.focus({ preventScroll: true });
  });
  return { questions, markup };
})();
function publicationTipsV53(values) {
  const definitions = requestFieldDefinitions(values.category || ''),
    has = key => definitions.some(([k]) => k === key),
    tips = [];
  if (has('model') && !String(values.model || '').trim())
    tips.push({ field: 'detail_model', text: 'Укажи модель, если ищешь конкретную. Можно оставить свободный выбор.' });
  if (has('width') && !values.size)
    tips.push({ field: 'detail_width', text: 'Укажи ширину и высоту — продавец сразу проверит, войдёт ли вещь.' });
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
    questions = wishAskV164.questions(form),
    asked = questions.map(q => 'detail_' + q[0]),
    tips = publicationTipsV53({
      category: f.get('category'),
      model: f.get('detail_model'),
      condition: f.get('detail_condition'),
      size: f.get('detail_width') || f.get('detail_height'),
      delivery: f.get('detail_delivery'),
      description: f.get('description'),
      photos: state.files.length + state.keep.length
    }).filter(t => !asked.includes(t.field));
  if (questions.length) void gimmiCore.hooks.run('wish:ask', { count: questions.length });
  return `<aside class="publication-check-v53" aria-label="Проверка перед публикацией"><b>${tips.length || questions.length ? 'Можно сделать запрос точнее' : 'Основные подробности заполнены'}</b><p class="small muted">Эти уточнения необязательны. Можно опубликовать желание сейчас.</p>${wishAskV164.markup(questions)}${tips.length ? `<ul>${tips.map(t => `<li><button type="button" class="mini-link" data-on-click="fixPreviewFieldV53('${t.field}')">${esc(t.text)}</button></li>`).join('')}</ul>` : ''}</aside>`;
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
function openAttentionCallV53(kind, id) {
  if (!requireAuth()) return;
  if (kind === 'direct') return openDirectChatV237(id);
  if (kind === 'offer') return openChat(id);
}
/* Новый аудит, п. 483: окно пропущенных звонков (строки, «Перезвонить», «Отметить все») — archive-v164.js, по требованию. */
function openAttentionCallsV53(offset = 0) {
  if (!requireAuth()) return;
  return gimmiCore.lazy('archive-v164.js', () => window.gimmiArchive).then(
    a => a.calls(offset),
    e => { gimmiCore.report('calls-list', 'decision-v53', e); toast('Раздел не загрузился. Проверь интернет и нажми ещё раз.'); }
  );
}
