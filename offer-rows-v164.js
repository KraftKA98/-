/* ГИММИ 164: строки «Моих дел» — одного вида на трёх вкладках: фото вещи, название, что сейчас происходит, справа цена.
   • «Желания» и «Сделки» (аудит 116, п. 689): нажатие открывает желание или сделку. Сердце, «Поделиться» и «Было → Стало» —
     внутри желания; строка называет словами всё, что было метками на карточке (проверка модератором, торги, изменения).
   • «Предложения» (новый аудит, п. 502).
   Группы: «Твой шаг», «Ждём покупателя» и внизу «Отклонены» (п. 653). Нажатие раскрывает под строкой прежнюю полную карточку со всеми её кнопками
   (наличие, условия, история, заметка, чат): её по-прежнему дополняют другие модули. «Архив» — последней строкой.
   Раскрытая карточка — словами продавца, с «Добавить» у пропущенного (own, аудит 116, п. 666); тот же вид — в окне желания.
   Состояние — та же таблица, что в карточке и сделке (gimiStatesV121). Файл — по требованию (navigation-v34.js). */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html;
  const S = window.gimiStatesV121;
  let opened = '', view = null, own = null, dealing = null;
  C.style('offer-rows-v164', `
#activityDeskV164{min-height:44px;padding:var(--g-space-2) var(--g-space-4);font-size:var(--fs-14)}
.offer-rows-v164>h3{margin:var(--g-space-4) 0 var(--g-space-1);font-size:var(--fs-14);font-weight:600;color:var(--g-muted)}
.offer-rows-v164>h3:first-child{margin-top:var(--g-space-2)}
/* «Показать: в работе» — на одной строке с первой группой желаний: выше первая строка */
#activity:has(#tabRequests.active):has(.offer-rows-v164>h3:first-child) #activityShowV164:not([aria-expanded=true]){float:right;margin:0}
#activity:has(#tabRequests.active):has(#activityShowV164:not([aria-expanded=true],[hidden])) .offer-rows-v164>h3:first-child{min-height:44px;margin:0;line-height:44px}
.offer-row-v164,.offer-rest-v164{display:flex;align-items:center;gap:var(--g-space-3);width:100%;min-height:60px;padding:var(--g-space-2) 0;border:0;border-top:1px solid var(--g-line);background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.offer-pic-v164{position:relative;flex:none;width:48px;height:48px;display:grid;place-items:center;border-radius:var(--g-radius-sm);background:var(--g-soft);color:var(--g-green);overflow:hidden}
.offer-pic-v164>:is(svg,.g-art){width:28px;height:28px}
.offer-pic-v164>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.offer-text-v164{flex:1 1 0;min-width:0;display:grid;gap:2px}
.offer-sum-v164{flex:none;max-width:40%;display:grid;gap:2px;justify-items:end;text-align:right}
.offer-row-v164 strong{font-size:var(--fs-16);font-weight:600;line-height:1.3;overflow-wrap:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.offer-row-v164 small{font-size:var(--fs-14);line-height:1.3;color:var(--g-muted)}
.offer-row-v164.is-you .offer-text-v164>small:first-of-type{color:var(--g-green);font-weight:600}
.offer-sum-v164>b{font-size:var(--fs-16);font-weight:600;font-variant-numeric:tabular-nums}
@media(max-width:359px){.offer-row-v164[data-action=wish-row]{display:grid;grid-template-columns:48px minmax(0,1fr);gap:4px 12px}.offer-row-v164[data-action=wish-row]>.offer-pic-v164{grid-row:span 2}.offer-row-v164[data-action=wish-row]>.offer-sum-v164{grid-column:2;display:flex;align-items:baseline;gap:6px;max-width:none;flex-wrap:wrap;text-align:left}}
.offer-rest-v164{justify-content:space-between;min-height:52px;font-weight:600}
.offer-rows-v164>.detailed-offer{margin-top:0}
.offer-gaps-v164{margin:0;padding:0;list-style:none}
.offer-gaps-v164>li{display:flex;align-items:center;justify-content:space-between;gap:var(--g-space-3);min-height:44px;border-top:1px solid var(--g-line);font-size:var(--fs-14)}
.offer-seen-v164>:not(summary){margin:var(--g-space-2) 0}`, 'screens');

  const pic = (r, title) => { const photo = requestPhotoPaths(r)[0]; return H`<span class="offer-pic-v164" aria-hidden="true">${H.raw(gimmiWishArtV159(r?.category || '', title || r?.title || ''))}${photo ? H`<img data-request-photo="${photo}" alt="" loading="lazy" hidden>` : ''}</span>`; };
  const part = (name, list, draw) => (list.length ? H`<h3>${name} · ${list.length}</h3>${some(name, list, draw)}` : '');
  /* Аудит 164.3.117, п. 764: сначала 40 строк раздела, остальные — по кнопке. Раскрытая карточка не прячется никогда. */
  const PAGE = 40, more = new Map();
  const some = (part, list, draw) => {
    const name = activityMode + ':' + part, at = opened ? list.findIndex(x => (x[0]?.id || x.id) === opened) : -1, limit = Math.max(more.get(name) || PAGE, at + 1), left = list.length - limit;
    return H`${list.slice(0, limit).map(draw)}${left > 0 ? H`<button type="button" class="offer-rest-v164" data-action="offer-more" data-part="${name}"><span>Показать ещё</span><span class="muted">${left}</span></button>` : ''}`;
  };

  const short = at => C.until(at).replace(/ · .*/, ''); // «завтра, 02:40» без «ещё 24 ч»
  /* Аудит 119, п. 832: скрытое модератором желание продавцу не отдаётся — название и раздел приходят с состояниями. */
  const wishOf = o => requests.find(x => x.id === o.request_id) || S.hidden(o.request_id);
  /* Что сейчас происходит и чей шаг. Сначала то, что ждёт ответа от продавца прямо сейчас. */
  function stateOf(o) {
    const m = tradeOfferMetaV55.get(o.id), s = S.offer(o), h = m?.hold;
    if (s?.who === 'you' && s.key !== 'offer_expired' && s.key !== 'offer_arrival') return [s.label, true];
    if (!C.dealOf(o.request_id) && !view.archive) {
      if (h && h.answer === null && Date.parse(h.until) > Date.now()) return ['Просит придержать · ответь', true];
      if (m?.again && m.again.answer === null) return ['Спрашивает, в силе ли цена', true];
      if (s?.key === 'offer_declined') return ['Покупатель отклонил' + (/^(other|unspecified)$/.test(m.feedback.reason) ? '' : ': ' + (feedbackLabelsV55[m.feedback.reason] || 'причина не указана').toLowerCase()), false, true];
      if (h?.answer && Date.parse(h.until) > Date.now()) return ['Держишь ' + (window.gimmiPact?.till(h.until) || 'предложение'), false];
    }
    /* Аудит 119, п. 828: торги — теми же словами, что на странице желания и в «Моих торгах». */
    const r = requests.find(x => x.id === o.request_id), t = s && r && !view.archive ? S.trade(r, s) : s;
    if (t?.trade && t.key !== s.key) {
      const a = cachedAuction(r.id), till = short(a.ends_at);
      return t.key === 'offer_trade_low' ? [`${t.label}: ${C.money(a.best_price)} · до ${till}`, true] : [`${t.label} · торги до ${till}`, false];
    }
    if (s?.key === 'offer_wait_buyer' && !view.archive && auctionOverV164(r)?.best_price != null) return ['Торги завершены · покупатель выбирает', false];
    if (!s || s.key === 'offer_wait_buyer' || s.key === 'offer_unclear') return ['Отправлено ' + C.ago(o.created_at), false];
    return [s.label, s.who === 'you' || s.who === 'both'];
  }
  function row([o, [text, you]]) {
    const r = wishOf(o), open = opened === o.id;
    return H`<button type="button" class="offer-row-v164${you ? ' is-you' : ''}" data-action="offer-row" data-offer="${o.id}" aria-expanded="${open}">${pic(r)}<span class="offer-text-v164"><strong>${r?.title || 'Желание'}</strong><small>${text}</small></span><span class="offer-sum-v164"><b>${C.money(o.price)}</b></span></button>${H.raw(window.gimmiOfferEdit?.reuseButton(o.id,true) || '')}${open ? H.raw(offerCard(o)) : ''}`;
  }
  /* fresh — данные пришли заново: карточка рисуется новой. Иначе раскрытая карточка переносится как есть, вместе с набранным. */
  function draw(fresh) {
    const { host, rows, archive, rest } = view, all = rows.map(o => [o, stateOf(o)]);
    if (!rows.some(o => o.id === opened)) opened = '';
    const held = host.contains(document.activeElement) && document.activeElement.dataset.offer;
    view.sig = sig();
    const kept = !fresh && opened && host.querySelector(`.offer-rows-v164>.detailed-offer[data-offer-id="${opened}"]`);
    host.rowsV164 = '';
    host.innerHTML = String(H`<div class="offer-rows-v164">${archive ? H`<button type="button" class="offer-rest-v164" data-action="offer-archive">← Предложения в работе</button>${rows.length ? some('Архив', all, row) : H`<div class="empty">В архиве пока нет предложений</div>`}`
      : H`${part('Твой шаг', all.filter(x => x[1][1]), row)}${part('Ждём покупателя', all.filter(x => !x[1][1] && !x[1][2]), row)}${part('Отклонены', all.filter(x => x[1][2]), row)}${rows.length ? '' : H`<div class="empty">Нет предложений в работе</div>`}${rest ? H`<button type="button" class="offer-rest-v164" data-action="offer-archive"><span>Архив</span><span class="muted">${rest} →</span></button>` : ''}`}</div>`);
    queueRequestPhotos();
    if (kept) host.querySelector('.offer-rows-v164>.detailed-offer').replaceWith(kept);
    else if (opened) { loadOfferGallery(opened); void hydrateTradeOffersV55(rows.filter(o => o.id === opened)); }
    if (held && !host.contains(document.activeElement)) host.querySelector(`.offer-row-v164[data-offer="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
  }
  const sig = () => view.rows.map(o => o.price + stateOf(o).join()).join('|');
  const same = v => view === v && v.host.isConnected && activityMode === 'offers' && !!v.host.querySelector('.offer-rows-v164');
  function paint(host, rows, archive, rest) {
    const v = (view = { host, rows, archive, rest });
    draw(true);
    const candidates=rows;
    if(candidates.length)void C.lazy('offer-edit-v164.js',()=>window.gimmiOfferEdit).then(m=>m.reuseRefresh(candidates.map(o=>o.id))).then(found=>found&&same(v)&&draw()).catch(e=>C.report('offer-reuse','offer-rows-v164',e));
    /* Срок, просьбы и состояния приходят отдельно: перерисовываем, если что-то изменилось, и не трогаем раскрытую карточку. */
    if (rows.length) Promise.all([hydrateTradeOffersV55(rows), window.gimmiOffers?.pact(), S.loaded() || S.refresh(), archive || myTrades()])
      .then(() => same(v) && sig() !== v.sig && draw())
      .catch(e => C.report('offer-rows', 'offer-rows-v164', e));
  }
  /* п. 828: своя цена и лидер есть только в «Моих торгах» — оттуда же берём их и сюда, не чаще раза в 15 секунд. Идущие торги — первыми. */
  let tradesAt = 0, tradesOf = '';
  async function myTrades() {
    const owner = user.id;
    if (tradesOf === owner && Date.now() - tradesAt < 14500) return;
    tradesOf = owner;
    tradesAt = Date.now();
    try {
      for (let from = 0; from < 200; from += 50) {
        const { data, error } = await db.rpc('hochu_my_auctions_v245', { p_filter: 'all', p_limit: 50, p_offset: from });
        if (error) throw error;
        if (user?.id !== owner) return;
        for (const x of data.items) {
          auctionStore(x.state, owner);
          const o = offers.find(o => o.id === x.own_offer.id);
          if (o) o.price = x.own_offer.price;
        }
        if (!data.has_more) break;
      }
    } catch (e) {
      tradesAt = 0;
      C.report('my-trades', 'offer-rows-v164', e); // строки остаются с прежними словами
    }
  }
  /* Раз в 15 секунд зовёт auction-discovery.js: перечитываем, только пока на экране есть идущие торги. */
  function trades() {
    if (activityMode === 'requests') return void loadAuctionFeed(true, true);
    if (activityMode === 'offers' && view && !view.archive && same(view) && view.rows.some(o => { const a = cachedAuction(o.request_id); return a?.status === 'active' && a.own_price != null; }))
      void myTrades().then(again);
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

  /* ---------- Своё предложение (п. 666) ---------- */
  const WORDS = { 'Предложение продавца': 'Твоё предложение', 'Цена продавца': 'Твоя цена', 'Когда можно получить': 'Когда передашь', 'Уточнить у продавца': 'Не указано', 'Профиль продавца': 'Твоя страница', 'Стоимость доставки уточняется': 'Стоимость доставки не указана', 'Доставка: цену нужно уточнить': 'Стоимость доставки не указана' };
  function words(card) {
    const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const word = WORDS[walk.currentNode.data.trim()]; if (word) walk.currentNode.data = word; else if (/Цена продавца|^Продавца · /.test(walk.currentNode.data)) walk.currentNode.data = walk.currentNode.data.replace('Цена продавца', 'цена').replace(/^Продавца/, 'Твоя'); }
  }
  function ownCard(card, o) {
    const brief = card.querySelector(':scope > .offer-brief-v59'), banned = !C.dealOf(o.request_id, o.id) && S.hidden(o.request_id);
    if (banned && !card.dataset.own) {
      /* п. 832: желания в данных нет — название берём из состояний; отвечать не нужно, поэтому и кнопок связи нет. */
      card.dataset.own = '1';
      const name = card.querySelector(':scope > .small.muted');
      name.textContent = banned.title;
      name.insertAdjacentHTML('afterend', H`<p>${S.offer(o).hint}</p>` + '');
      card.querySelector(':scope > .row.between')?.remove();
      if (!banned.check) card.querySelector(':scope > .card-primary-v34')?.remove();
      return words(card);
    }
    if (!brief) return;
    const can = /offer-edit/.test(window.gimmiOffers?.tools(o) || '');
    const changed=S.row(o.id)?.wish_changed, note=card.querySelector('[data-wish-changed]');
    if (!can || !Array.isArray(changed) || !changed.length) note?.remove();
    else if (note?.dataset.wishChanged !== changed.join(', ')) {
      note?.remove();
      brief.insertAdjacentHTML('beforebegin', H`<p class="notice small" data-wish-changed="${changed.join(', ')}">После твоего предложения изменилось: ${changed.join(', ')}. <button type="button" class="mini-link" data-action="offer-edit" data-offer="${o.id}">Изменить предложение</button></p>`);
    }
    if (card.dataset.own) return;
    card.dataset.own = '1';
    const r = requests.find(x => x.id === o.request_id), t = offerTerms(o), goods = offerGoodsCategory(r?.category || '');
    const unit = brief.querySelector('small.unit-v122[data-unit-v122="unknown"]'), delivery = [...brief.querySelectorAll('small')].find(x => x.textContent === 'Доставка: цену нужно уточнить');
    const gaps = [
      !t.handover && t.handover_days == null && ['Срок не указан', 'offer_handover'],
      goods && !t.delivery && ['Доставка не указана', 'offer_delivery', delivery],
      goods && t.delivery && offerShippingCost(o) === null && ['Стоимость доставки не указана', 'offer_shipping', delivery],
      unit && ['Не указано, за что цена', 'edit_unit', unit]
    ].filter(Boolean);
    if (can && gaps.length) {
      for (const [, , small] of gaps) small?.remove();
      if (gaps[0][1] === 'offer_handover') brief.children[2]?.remove(); // «Когда передашь: не указано» — той же строкой с «Добавить»
      brief.insertAdjacentHTML('afterend', H`<ul class="offer-gaps-v164">${gaps.map(([text, field]) => H`<li><span>${text}</span><button type="button" class="mini-link" data-action="offer-edit" data-offer="${o.id}" data-field="${field}">Добавить</button></li>`)}</ul>`);
    }
    /* Страница, оценка, доверие и скорость ответа — то, что видит покупатель: одной строкой, раскрывается. */
    const rating = card.querySelector(':scope > [data-offer-rating]'), head = card.querySelector(':scope > .row.between');
    if (rating) {
      const seen = document.createElement('details');
      seen.className = 'offer-seen-v164';
      seen.innerHTML = '<summary>Так тебя видит покупатель</summary>';
      const link = head?.querySelector('[data-on-click^="showSeller("]');
      if (link) { link.textContent = 'Твоя страница →'; seen.append(link); }
      while (rating.nextElementSibling?.matches('.trust-chip-v151,[data-rt156],.repute-v164')) seen.append(rating.nextElementSibling);
      seen.querySelector('summary').nextElementSibling ? seen.querySelector('summary').nextElementSibling.after(rating) : seen.append(rating);
      card.querySelector(':scope > .card-primary-v34')?.before(seen);
      head?.querySelector('.presence-v41')?.remove();
      head?.querySelector('[data-on-click^="clarifyOffer("]')?.remove(); // спрашивать себя не о чем
      const menu = head?.querySelector('details');
      if (menu && !menu.querySelector('button')) menu.remove();
      if (head && !head.childElementCount) head.remove();
    }
    words(card);
  }
  function ownHtml(html, o) {
    const t = document.createElement('template');
    t.innerHTML = html;
    ownCard(t.content.firstElementChild, o);
    return t.innerHTML;
  }
  /* Окно желания нарисовано раньше, чем пришёл этот файл. */
  const ownAll = () => { for (const card of document.querySelectorAll('#modal .detailed-offer[data-offer-id]')) { const o = offers.find(x => x.id === card.dataset.offerId); if (o?.seller_id === user?.id) ownCard(card, o); } };

  /* ---------- «Желания» и «Сделки» (п. 689) ---------- */
  const TURN = { Requests: 'Ждём продавцов', buyer: 'Ждём продавца', seller: 'Ждём покупателя' };
  const line = (action, id, you, face, title, notes, price, side) => H`<button type="button" class="offer-row-v164${you ? ' is-you' : ''}" data-action="${action}" data-id="${id}"${action === 'wish-row' ? H` data-wish-id="${id}"` : ''}>${face}<span class="offer-text-v164"><strong>${title}</strong>${notes.filter(Boolean).map(x => H`<small>${x}</small>`)}</span><span class="offer-sum-v164"><b>${price}</b>${side ? H`<small>${side}</small>` : ''}</span></button>`;
  const yours = s => !!s && (['you', 'both'].includes(s.who) || s.tone === 'act');
  /* Вставляем только изменившееся: прокрутка, фокус и уже показанные фото остаются на месте. */
  function put(host, html) {
    if (host.rowsV164 === html && host.querySelector('.offer-rows-v164')) return;
    const held = host.contains(document.activeElement) && document.activeElement.dataset.id;
    host.innerHTML = host.rowsV164 = html;
    if (held) host.querySelector(`.offer-row-v164[data-id="${CSS.escape(held)}"]`)?.focus({ preventScroll: true });
    queueRequestPhotos();
  }
  function wishRow([r, s]) {
    const deal = C.dealOf(r.id), many = quantityForV55(r), ask = gimmiCard.ask, sum = auctionFeedSummaries.get(r.id), trade = auctionFeedPhase(sum) === 'active';
    const live = offers.filter(o => o.request_id === r.id && !tradeOfferMetaV55.get(o.id)?.feedback && !tradeOfferMetaV55.removed(o.id)).length, left = !deal && r.status === 'open' && r.expires_at ? Date.parse(r.expires_at) - Date.now() : 0;
    const group = ask('group', r), what = group && Object.assign(document.createElement('template'), { innerHTML: group }).content.querySelector('.sv151-plaque-text')?.textContent, unit = ask('unit', r)?.label;
    const held = ask('hold', r.id)?.label, more = [held !== s?.label && held, trade && (s?.trade ? (sum.best_price == null ? 'ставок пока нет' : 'лучшая цена ' + C.money(sum.best_price)) + ' · до ' + short(sum.ends_at) : 'идут торги'),
      ask('updates', r.id) && 'продавец изменил условия', unit && unit !== 'за штуку' ? unit : many > 1 && many + ' шт.', left > 0 && left < 3 * 864e5 && 'до ' + C.day(r.expires_at),
      ask('corp', r) && 'корпоративный заказ', what].filter(Boolean).join(' · ');
    const side = deal ? '' : live ? C.plural(live, 'предложение', 'предложения', 'предложений') : r.status === 'open' ? 'нет ответов' : '';
    return line('wish-row', r.id, yours(s), pic(r), r.title, [(s?.label || gimmiCard.baseStatus(r) || 'Ищет предложения') + (s?.action?.kind === 'again' ? ' · создать такое же' : ''), more], deal?.offer_price ? gimiPriceUnitV122.dealPriceText(deal) : r.budget ? 'до ' + C.money(r.budget) : 'цена обсуждается', side);
  }
  /* head и tail — пояснение архива и кнопка «Загрузить более ранние желания»: их передаёт navigation-v34.js. */
  function wishes(host, rows, archive, head, tail) {
    const v = (own = { host, rows, archive, head, tail }), feed = loadAuctionFeed();
    if (archive || host.querySelector('[data-action="wish-row"]') || !rows.some(r => r.status === 'open' && !auctionFeedSeen.has(r.id))) return drawWishes();
    /* Аудит 119, п. 810: о торгах ещё не спрашивали — сначала ответ (не дольше 1,5 с), чтобы строка не переезжала из части в часть. */
    host.innerHTML = '<div class="loader">Загружаем твои дела…</div>';
    void Promise.race([feed, new Promise(done => setTimeout(done, 1500))]).then(() => own === v && host.isConnected && activityMode === 'requests' && !gimmiDrafts.view.open && drawWishes());
  }
  /* Аудит 119, п. 815: скрытое модератором желание, пока его можно исправить, — «Твой шаг»; на проверке — «Ждём модератора». */
  function wishTurn(r) {
    const wait = !own.archive && r.is_hidden && window.gimmiSafetyV151.waits(r.id);
    if (wait) return { label: wait === 'fix' ? 'Нужно исправить' : gimmiCard.ask('hold', r.id).label, who: wait === 'fix' ? 'you' : 'moderator' };
    const s = S.wish(r); // состояние сделки ещё не пришло — пусто
    return s && S.trade(r, s);
  }
  function drawWishes() {
    const { host, rows, archive, head, tail } = own, all = rows.map(r => [r, wishTurn(r)]), check = x => x[1]?.who === 'moderator';
    put(host, head + H`<div class="offer-rows-v164">${archive ? all.map(wishRow) : H`${part('Твой шаг', all.filter(x => yours(x[1])), wishRow)}${part('Ждём модератора', all.filter(check), wishRow)}${
      part(TURN.Requests, all.filter(x => !yours(x[1]) && !check(x)), wishRow)}`}</div>${rows.length ? '' : H`<div class="empty">${archive ? 'В архиве пока нет желаний' : 'Нет желаний в работе'}</div>`}` + tail);
  }
  function dealRow([d, s]) {
    const at = d.status === 'selected' && S.row(d.id)?.agreed_at, r = { category: d.category, title: d.title, image_paths: d.photo ? [d.photo] : [] };
    const state = s?.label || { completed: 'Сделка завершена', cancelled: 'Сделка отменена' }[d.status] || 'В работе';
    return line('my-deal', d.id, yours(s), pic(r), d.title, [state, [d.peer || (dealing.role === 'buyer' ? 'Продавец' : 'Покупатель'), at && 'встреча ' + short(at)].filter(Boolean).join(' · ')], gimiPriceUnitV122.dealPriceText(deals.find(x=>x.id===d.id) || d), d.status === 'selected' ? '' : C.day(d.closed_at || d.completed_at || d.selected_at, true));
  }
  function activityDeals(host, page, role, archive) {
    const at = document.activeElement?.dataset.action === 'deals-more' && host.querySelectorAll('.offer-row-v164').length;
    dealing = { host, page, role, archive };
    drawDeals();
    if (at) host.querySelectorAll('.offer-row-v164')[at]?.focus({ preventScroll: true });
  }
  /* Аудит 119, п. 834: числа — по всем страницам. Сервер считает «твой шаг» сам; если в показанных строках шаг уже сменился, поправляем. */
  function drawDeals() {
    const { host, page, role, archive } = dealing, all = page.items.map(d => [d, S.ofDeal(d.id)]), my = x => (x[1] ? yours(x[1]) : !!x[0].turn), mine = all.filter(my), rest = all.filter(x => !my(x));
    const turns = page.turns == null || archive ? mine.length : page.turns - page.items.filter(d => d.turn).length + mine.length, group = (name, n, list) => (list.length ? H`<h3>${name} · ${n}</h3>${list.map(dealRow)}` : '');
    const next = page.next ? H`<button type="button" class="offer-rest-v164" data-action="deals-more"><span>Показать ещё</span><span class="muted">${page.next}</span></button>` : '';
    const body = archive ? all.map(dealRow) : [group('Твой шаг', turns, mine), group(TURN[role], page.turns == null ? rest.length : page.total - turns, rest)];
    put(host, H`<div class="offer-rows-v164">${body}${next}</div>${all.length ? '' : H`<p class="empty">Сделок в этом разделе пока нет</p>`}` + '');
  }
  /* Пришли состояния, отметки или итоги торгов — строки меняются на месте: зовёт модуль карточки, вместе с карточками. */
  const again = () => {
    if (mode !== 'activity') return;
    if (activityMode === 'requests' && own?.host.querySelector('.offer-rows-v164') && !gimmiDrafts.view.open) drawWishes();
    if (activityMode === 'offers' && view && !gimmiDrafts.view.open && same(view) && sig() !== view.sig) draw();
    if (activityMode === 'deals' && dealing?.host.querySelector('.offer-rows-v164') && !gimmiDrafts.view.open) drawDeals();
  };
  C.hooks.on('states:loaded', again, { module: 'offer-rows-v164' });
  document.addEventListener('gimmi:states',()=>{again();ownAll();});
  document.addEventListener('gimmi:auctions', again);
  C.actions.on('offer-more', el => {
    const { part: name } = el.dataset, box = el.closest('.offer-rows-v164').parentElement, at = [...box.querySelectorAll('.offer-row-v164')].indexOf(el.previousElementSibling);
    more.set(name, (more.get(name) || PAGE) + PAGE);
    if (activityMode === 'offers') draw(); else again();
    box.querySelectorAll('.offer-row-v164')[at + 1]?.focus({ preventScroll: true });
  });
  C.actions.on('wish-row', el => {
    const id = el.dataset.id, changed = !!gimmiCard.ask('updates', id);
    showRequest(id);
    // Из строки «Продавец изменил условия» ведём к ленте, а не к длинному статусу над ней.
    if (changed) scrollToOffersV51();
  });
  C.actions.on('my-deal', el => void openArchivedDeal(el.dataset.id));
  window.gimmiOfferRows = { paint, wishes, deals: activityDeals, again, trades, own: ownHtml, ownAll };
})();
