/* ГИММИ 164 (новый аудит, п. 502): «Мои дела → Предложения» строками — значок, название желания, что сейчас происходит, цена.
   Группы: «Твой шаг», «Ждём покупателя» и внизу «Отклонены» (п. 653). Нажатие раскрывает под строкой прежнюю полную карточку со всеми её кнопками
   (наличие, условия, история, заметка, чат): её по-прежнему дополняют другие модули. «Архив» — последней строкой.
   Состояние — та же таблица, что в карточке и сделке (gimiStatesV121). Файл — по требованию (navigation-v34.js). */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html;
  let opened = '', view = null;
  C.style('offer-rows-v164', `
#activity:has(#tabOffers.active) #attentionV53{display:none}
#activityDeskV164{min-height:44px;padding:var(--g-space-2) var(--g-space-4);font-size:var(--fs-14)}
.offer-rows-v164>h3{margin:var(--g-space-4) 0 var(--g-space-1);font-size:var(--fs-14);font-weight:600;color:var(--g-muted)}
.offer-rows-v164>h3:first-child{margin-top:var(--g-space-2)}
.offer-row-v164,.offer-rest-v164{display:flex;align-items:center;gap:var(--g-space-3);width:100%;min-height:60px;padding:var(--g-space-2) 0;border:0;border-top:1px solid var(--g-line);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.offer-row-v164>svg,.offer-row-v164>.g-art{flex:none;width:40px;height:40px;color:var(--g-green)}
.offer-row-v164>span{flex:1 1 0;min-width:0;display:grid;gap:2px}
.offer-row-v164 strong{font-size:var(--fs-16);font-weight:600;line-height:1.3;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.offer-row-v164 small{font-size:var(--fs-14);line-height:1.3;color:var(--g-muted)}
.offer-row-v164.is-you small{color:var(--g-green);font-weight:600}
.offer-row-v164>b{flex:none;max-width:40%;font-size:var(--fs-16);font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.offer-rest-v164{justify-content:space-between;min-height:52px;font-weight:600}
.offer-rows-v164>.detailed-offer{margin-top:0}`, 'screens');

  /* Что сейчас происходит и чей шаг. Сначала то, что ждёт ответа от продавца прямо сейчас. */
  function stateOf(o) {
    const m = tradeOfferMetaV55.get(o.id), s = window.gimiStatesV121.offer(o), h = m?.hold;
    if (s?.who === 'you' && s.key !== 'offer_expired' && s.key !== 'offer_arrival') return [s.label, true];
    if (!C.dealOf(o.request_id) && !view.archive) {
      if (h && h.answer === null && Date.parse(h.until) > Date.now()) return ['Просит придержать · ответь', true];
      if (m?.again && m.again.answer === null) return ['Спрашивает, в силе ли цена', true];
      if (s?.key === 'offer_declined') return ['Покупатель отклонил' + (/^(other|unspecified)$/.test(m.feedback.reason) ? '' : ': ' + (feedbackLabelsV55[m.feedback.reason] || 'причина не указана').toLowerCase()), false, true];
      if (h?.answer && Date.parse(h.until) > Date.now()) return ['Держишь ' + (window.gimmiPact?.till(h.until) || 'предложение'), false];
    }
    if (!s || s.key === 'offer_wait_buyer' || s.key === 'offer_unclear') return ['Отправлено ' + C.ago(o.created_at), false];
    return [s.label, s.who === 'you' || s.who === 'both'];
  }
  function row([o, [text, you]]) {
    const r = requests.find(x => x.id === o.request_id), open = opened === o.id;
    return H`<button type="button" class="offer-row-v164${you ? ' is-you' : ''}" data-action="offer-row" data-offer="${o.id}" aria-expanded="${open}">${H.raw(gimmiWishArtV159(r?.category || '', r?.title || ''))}<span><strong>${r?.title || 'Желание'}</strong><small>${text}</small></span><b>${C.money(o.price)}</b></button>${open ? H.raw(offerCard(o)) : ''}`;
  }
  /* fresh — данные пришли заново: карточка рисуется новой. Иначе раскрытая карточка переносится как есть, вместе с набранным. */
  function draw(fresh) {
    const { host, rows, archive, rest } = view, all = rows.map(o => [o, stateOf(o)]);
    const part = (name, list) => (list.length ? H`<h3>${name} · ${list.length}</h3>${list.map(row)}` : '');
    if (!rows.some(o => o.id === opened)) opened = '';
    const kept = !fresh && opened && host.querySelector(`.offer-rows-v164>.detailed-offer[data-offer-id="${opened}"]`);
    host.innerHTML = String(H`<div class="offer-rows-v164">${archive ? H`<button type="button" class="offer-rest-v164" data-action="offer-archive">← Предложения в работе</button>${rows.length ? all.map(row) : H`<div class="empty">В архиве пока нет предложений</div>`}`
      : H`${part('Твой шаг', all.filter(x => x[1][1]))}${part('Ждём покупателя', all.filter(x => !x[1][1] && !x[1][2]))}${part('Отклонены', all.filter(x => x[1][2]))}${rows.length ? '' : H`<div class="empty">Нет предложений в работе</div>`}${rest ? H`<button type="button" class="offer-rest-v164" data-action="offer-archive"><span>Архив</span><span class="muted">${rest} →</span></button>` : ''}`}</div>`);
    if (kept) host.querySelector('.offer-rows-v164>.detailed-offer').replaceWith(kept);
    else if (opened) { loadOfferGallery(opened); void hydrateTradeOffersV55(rows.filter(o => o.id === opened)); }
  }
  const same = v => view === v && v.host.isConnected && activityMode === 'offers' && !!v.host.querySelector('.offer-rows-v164');
  function paint(host, rows, archive, rest) {
    const v = (view = { host, rows, archive, rest });
    draw(true);
    /* Срок, просьбы и состояния приходят отдельно: перерисовываем, если что-то изменилось, и не трогаем раскрытую карточку. */
    const was = () => rows.map(o => stateOf(o).join()).join('|'), old = was();
    if (rows.length) Promise.all([hydrateTradeOffersV55(rows), window.gimmiOffers?.pact(), window.gimiStatesV121.loaded() || window.gimiStatesV121.refresh()])
      .then(() => same(v) && was() !== old && draw())
      .catch(e => C.report('offer-rows', 'offer-rows-v164', e));
  }
  C.actions.on('offer-row', el => {
    const id = el.dataset.offer;
    opened = opened === id ? '' : id;
    draw();
    const button = view.host.querySelector(`[data-action="offer-row"][data-offer="${CSS.escape(id)}"]`);
    button?.focus({ preventScroll: true });
    if (opened) button?.scrollIntoView({ block: 'nearest' });
  });
  C.actions.on('offer-archive', () => setArchiveV34(!view.archive));
  window.gimmiOfferRows = { paint };
})();
