/* ГИММИ 161 (AUDIT-156, DES-30): «Комната сделки» — своё желание с предложениями как рабочее место.
   Предложения — строками: фото, вещь и условия, продавец, цена с доставкой (новый аудит, п. 453); реплика продавца —
   пока не прочитана. Порядок — один выбор вместо двух. Строка открывает продавца: на телефоне —
   нижним листом, на компьютере — в правой панели вместо карточки желания. В листе — полное предложение
   (та же карточка со всеми кнопками), последние сообщения и поле ответа; там же — «Выбрать продавца».
   «Сравнить» превращает строки в таблицу на месте. На компьютере слева — список своих желаний (три панели).
   Карточки предложений рисует прежний код (drawDetailedRequestOffers); здесь они только прячутся в списке
   и переносятся в лист при открытии. Ничего из прежних действий не убрано.
   Файл по требованию: загружает room-entry-v164.js, когда у вошедшего есть желание с предложениями. Стили — внизу файла. */
(() => {
  const box = document.getElementById('modal');
  if (!box || !window.gimmiCore) return;
  const C = gimmiCore,
    h = C.html;
  const VIEW_KEY = 'gimmi-room-view';
  let room = null;

  const list = () => (room?.list?.isConnected ? room.list : null);
  const reqOf = id => (typeof requests !== 'undefined' ? requests : []).find(r => r.id === id);
  const dealOf = id => C.dealOf(id);
  /* Выбор «Порядок»: сортировка (offerSortByRequest) или «сначала лучшие» — прежнее «Что для тебя важнее?» (priorities149). */
  const prioKey = r => accountStampV29() + r.id;
  const prioOf = r => priorities149.get(prioKey(r)) || '';
  const offersOf = r => {
    const all = offers.filter(o => o.request_id === r.id),
      prio = prioOf(r),
      rows = sortedRequestOffers(all, { sum: 'total', time: 'days' }[prio] || offerSortByRequest.get(r.id) || 'new');
    if (!prio) return rows;
    const { winners } = priorityV149(r, rows);
    return [...rows.filter(o => winners.has(o.id)), ...rows.filter(o => !winners.has(o.id))];
  };
  const repOf = o => (typeof offerReputation === 'function' ? offerReputation(o) : null);
  const nameOf = (o, i) => {
    const rep = repOf(o);
    return rep && !rep.error && rep.name ? rep.name : 'Продавец ' + (i + 1);
  };
  const stars = rep => '★ ' + rep.average.toFixed(1).replace('.', ',');
  const trustOf = o => {
    const rep = repOf(o);
    if (!rep) return 'Загружаем рейтинг…';
    if (rep.error) return 'Рейтинг недоступен';
    return rep.count ? stars(rep) + ' · ' + C.plural(rep.count, 'оценка', 'оценки', 'оценок') : 'Пока без оценок';
  };
  /* Уровень доверия — из значка, который trust-v151.js рисует в карточке предложения («Высокое доверие 81», «Новый продавец»). */
  const trustChip = o => {
    const c = box.querySelector(`:is(#requestOffers, .g-room-card) [data-offer-id="${CSS.escape(o.id)}"] [data-trust-chip-v151]`);
    return [c?.querySelector(':scope > span')?.textContent, c?.querySelector(':scope > b')?.textContent].filter(Boolean).join(' ').trim();
  };
  /* 164.3.89 (аудит, п. 159): кто продаёт — компания, ИП или частное лицо — видно уже в списке, до открытия карточки. */
  const statusOf = o => (typeof sellerStatus164 === 'object' ? sellerStatus164.text(o.seller_id) : '');
  const trustLine = o => [trustOf(o), statusOf(o), trustChip(o)].filter(Boolean).join(' · ');
  /* Новый аудит, п. 518: проверенные отзывы с другой площадки — своей строкой: в строке доверия её обрезало бы многоточием. */
  const reputeLine = (o, note = '') => { const x = window.gimmiRepute?.line(o.seller_id); return x ? h`<span class="g-room-repute">${x + note}</span>` : ''; };
  const initial = s =>
    (
      String(s)
        .replace(/^[«"\s]+/, '')
        .charAt(0) || '·'
    ).toUpperCase();
  const daysOf = o => {
    try {
      return typeof offerDaysV33 === 'function' ? offerDaysV33(o) : null;
    } catch (e) {
      C.report('room-days', 'room-v161', e);
      return null;
    }
  };
  const totalOf = o => {
    try {
      return typeof offerTotalV33 === 'function' ? offerTotalV33(o) : Number(o.price);
    } catch (e) {
      C.report('room-total', 'room-v161', e);
      return null;
    }
  };
  const hourInfo = o => window.gimiPriceUnitV122?.parse(o.price, o.description);
  const durationText = o => { const i = hourInfo(o); return !i?.error && i?.duration != null ? 'оценка мастера: ' + gimiPriceUnitV122.hoursText(i.duration) : ''; };
  const openHours = o => { const i = hourInfo(o); return i?.declared && !i.error && i.open; };
  /* Все предложения за час: дешевле — у кого ниже ставка (часы у каждого свои). Иначе сравниваем суммы. */
  const byRate = all => gimiPriceUnitV122.byRate(all.filter(o => !unavailable(o)));
  const rate = o => gimiPriceUnitV122.hourly(o)?.rateKop / 100; // NaN — не за час
  const wishUnit = r => gimiPriceUnitV122.wishUnit(r.description, quantityForV55(r));
  const rowPrice = o => (rate(o) ? gimiPriceUnitV122.rateText(o) : gimiPriceUnitV122.offerBaseText(o));
  const displayPrice = o => openHours(o) ? gimiPriceUnitV122.offerBaseText(o) : C.money(costOf(o));
  const sellerOff = o => !!window.gimiStatesV121?.row(o.id)?.seller_off;
  const unavailable = o => (typeof offerUnavailableV55 === 'function' ? offerUnavailableV55(o) : '');
  const declined = o => !!tradeOfferMetaV55.get(o.id)?.feedback; // новый аудит, п. 653: отклонил сам — это не «Недоступно» и не «новое»
  const clock = iso => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);

  /* Вещь: модель из полей предложения, а без неё — первые слова продавца (не строка условий). */
  const named = new Map();
  function itemOf(o, r) {
    if (!named.has(o.description)) {
      const field = label => [label, offerField(o.description, label)],
        text = document.createElement('template');
      text.innerHTML = offerDescriptionMarkupV51(o, r.category);
      const prose = text.content.querySelector('.request-prose-v51')?.textContent.trim() || '',
        words = prose.replace(/\s+/g, ' ');
      const model = productIdentityV5102([field('Бренд / марка'), field('Модель')].filter(([, v]) => v));
      named.set(o.description, { model, prose, title: model || words.slice(0, 120) || 'Продавец не описал вещь' });
    }
    return named.get(o.description);
  }
  const goodsOf = r => offerGoodsCategory(r.category);
  /* Срок коротко: «за 9 дн.», «до 26 декабря», «срок уточни» — если названный продавцом день уже прошёл. */
  const termOf = o => {
    const t = offerTermV33(o);
    if (t.stale) return 'срок уточни';
    const text = [t.lead.replace(/^В течение/, 'за').replace(/, по словам продавца$/, ''), t.rest].filter(Boolean).join(' · ');
    return text.charAt(0).toLowerCase() + text.slice(1);
  };
  /* Аудит 119, п. 808: наличие коротко — первым в строке условий, рядом с ценой. Дата — срок поступления к продавцу. */
  function stockOf(o, r) {
    if (!goodsOf(r)) return '';
    const avail = window.gimiAvailabilityV119, item = avail?.state(o.id);
    if (item?.status !== 'expected') return { in_stock: 'в наличии', to_order: 'под заказ' }[item?.status] || { 'В наличии': 'в наличии', 'Под заказ': 'под заказ', 'Ожидается поставка': 'ожидается, дата не названа' }[offerTerms(o).availability] || '';
    if (item.overdue) return 'ожидается, дату уточни';
    const from = item.expected_from, to = item.expected_to;
    return 'ожидается ' + (!to || to === from ? 'с ' : '') + (Date.parse(to || from) - Date.now() < 300 * 864e5 ? avail.period(from, to).replace(/\u00A0\d{4}/g, '') : avail.period(from, to)); // год — только у далёкой даты
  }
  /* п. 811: продавец сам отметил, что предлагает другое, — это важнее сверки полей. */
  const otherOf = o => window.gimiAltV117?.altOf(o) || (o.is_alternative ? { diff: o.alternative_diff || '' } : null);
  const termsLine = (o, r) =>
    [stockOf(o, r), goodsOf(r) && offerTerms(o).condition, termOf(o)].filter(Boolean).join(' · ') || 'Условия не указаны';
  function shipOf(o, r) {
    if (!goodsOf(r)) return gimiPriceUnitV122.hoursSum(o); // ставка — крупно, сумма за часы — рядом
    const t = offerTerms(o),
      cost = offerShippingCost(o);
    if (t.delivery === 'Самовывоз') return 'самовывоз';
    return cost == null ? '+ доставка?' : cost ? '+ ' + C.money(cost).replace(' ₽', '') + ' доставка' : 'доставка 0 ₽';
  }
  const verified = o => /^Проверенн/.test(statusOf(o));
  const CHECK = h.raw('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.4l3 3 6.6-7"/></svg>');
  const sellerLine = (o, i) => {
    const rep = repOf(o),
      status = statusOf(o);
    const rest = [rep?.count ? stars(rep) : '', status && !verified(o) ? status.toLowerCase() : ''].filter(Boolean);
    return h`${verified(o) ? CHECK : ''}${[nameOf(o, i), ...rest].join(' · ')}${verified(o) ? h`<span class="sr-only"> · ${status}</span>` : ''}`;
  };

  /* Непрочитанное: о сообщении есть уведомление без отметки, и последнее слово — за продавцом. */
  const unreadOf = id => notifications.filter(n => n.offer_id === id && !n.read_at && n.title === 'Новое сообщение');
  function lastLine(id) {
    const m = room.msgs.get(id)?.at(-1);
    return m && m.sender_id !== me() && unreadOf(id).length ? m.body || 'Вложение' : '';
  }

  /* Сообщение показано в листе — его уведомление прочитано: реплика уходит из строки, счётчик колокольчика уменьшается. */
  async function markRead(id) {
    const rows = unreadOf(id),
      at = new Date().toISOString();
    if (!rows.length || document.visibilityState !== 'visible') return;
    for (const n of rows) n.read_at = at;
    updateBadge();
    later();
    const { error } = await db.from('notifications').update({ read_at: at }).in('id', rows.map(n => n.id)).eq('recipient_id', me());
    if (!error) return;
    for (const n of rows) n.read_at = null;
    C.report('room-read', 'room-v161', error);
  }

  /* Первое фото каждого предложения: ссылки — одним запросом на весь список (gimmiCore.photoLinks), сами фото — по мере прокрутки. */
  const photosOf = o => offerImages.filter(x => x.offer_id === o.id).slice(0, 5).map(x => x.path);
  function wantPhotos(paths) {
    const { photos } = room,
      ask = paths.filter(p => !photos.has(p));
    if (!ask.length) return;
    for (const p of ask) photos.set(p, null);
    C.photoLinks('hochu-offer-images', ask).then(urls => {
      ask.forEach((p, i) => (urls[i] ? photos.set(p, urls[i]) : photos.delete(p)));
      if (room?.photos === photos && urls.some(Boolean)) later();
    });
  }
  const artOf = r => h.raw(window.gimmiWishArtV159?.(r.category, r.title) || '');

  const BACK = o => h`<button type="button" class="g-btn g-btn--ghost g-room-back" data-action="room-back" data-offer="${o.id}" aria-label="Вернуть предложение на рассмотрение">Вернуть</button>`;
  const TAGS = { sum: 'Лучший итог', time: 'Раньше всех', exact: 'Точное совпадение' };
  const CHANGES_KEY = 'gimmi-room-changes';
  function snapshot(r, value) {
    const store = seenStore(undefined, CHANGES_KEY), k = me() + ':' + r.id;
    if (!value) return store[k];
    delete store[k]; store[k] = value;
    for (const id of Object.keys(store).slice(0, -100)) delete store[id];
    seenStore(store, CHANGES_KEY);
  }
  function updateSnapshot(r, all, best) {
    const prev = room.baseline, before = prev?.offers || {};
    const now = Object.fromEntries(all.map(o => {
      const i = hourInfo(o), terms = offerTerms(o);
      const last = room.msgsReady ? room.msgs.get(o.id)?.filter(m => m.sender_id !== me()).at(-1)?.id : before[o.id]?.[3];
      const base = Number(o.price);
      // Первые четыре поля сохраняют формат прежнего снимка; пятого поля раньше не было.
      return [o.id, [totalOf(o), [i?.unit, i?.hours, i?.count, i?.kit, terms.delivery, offerShippingCost(o)].join('|'), !!unavailable(o), last || null,
        Number.isFinite(base) && o.price != null ? base : null,
        JSON.stringify([terms, i?.duration, i?.extras, i?.extrasKop]), openHours(o) ? 'hour' : goodsOf(r) ? 'delivery' : 'unknown']];
    }));
    snapshot(r, { at: Date.now(), offers: now, best });
    const changes = room.changes = new Map();
    if (!prev) return '';
    let added=0, lowered=0, reduction=0, raised=0, increase=0, answers=0, removed=0, changed=0;
    const rawChanges=[];
    for (const [id,[price,basis,off,last,base,termsNow,kind]] of Object.entries(now)) {
      const was = before[id], [old,oldBasis,oldOff,oldLast,oldBase,oldTerms,oldKind] = was || [], labels=[];
      if (off && was && !oldOff) { removed++; labels.push('Недоступно'); }
      else if (!off) {
        if (!was || oldOff) { added++; labels.push('новое'); }
        else {
          const sameTerms = oldBasis === basis && (oldTerms === undefined || oldTerms === termsNow);
          const baseChanged = oldBase != null && base != null && oldBase !== base;
          if (!sameTerms && baseChanged) { changed++; labels.push('Условия и цена изменились'); }
          else if (sameTerms && old != null && price != null && old !== price) {
            if (price < old) { lowered++; reduction += old-price; }
            else { raised++; increase += price-old; }
            labels.push('было '+C.money(old)+', стало '+C.money(price));
          } else if (sameTerms && old == null && price == null && baseChanged && oldKind === kind) {
            const down = base < oldBase, verb = down ? 'снизилась' : 'выросла', amount = C.money(Math.abs(base-oldBase));
            const note = kind === 'hour' ? 'ставка '+verb+' на '+amount+' за час' : 'цена '+verb+' на '+amount+(kind === 'delivery' ? ', доставка не указана' : ', итог не определён');
            rawChanges.push(note); labels.push(note);
          }
        }
      }
      if (!off && last && oldLast!==last && room.msgsReady) { answers++; labels.push('Новый ответ'); }
      if (labels.length) changes.set(id,labels);
    }
    removed += Object.keys(before).filter(id=>!now[id]&&!before[id][2]).length;
    const winner = best && prev.best && prev.best !== best;
    if (winner) changes.set(best,[...(changes.get(best)||[]),'Теперь дешевле всех']);
    const details=[added&&C.plural(added,'новое предложение','новых предложения','новых предложений'),
      lowered&&(C.plural(lowered,'подешевело','подешевели','подешевели')+(lowered===1?' на '+C.money(reduction):'')),
      raised&&(C.plural(raised,'подорожало','подорожали','подорожали')+(raised===1?' на '+C.money(increase):'')),
      changed&&(C.plural(changed,'предложение: условия и цена изменились','предложения: условия и цена изменились','предложений: условия и цена изменились')),
      ...rawChanges,
      answers&&C.plural(answers,'новый ответ','новых ответа','новых ответов'),
      removed&&C.plural(removed,'предложение недоступно','предложения недоступны','предложений недоступны'),
      winner&&'Теперь дешевле всех — '+(byRate(all) ? gimiPriceUnitV122.rateText(all.find(o => o.id === best)) : C.money(now[best][0]))].filter(Boolean);
    const first = changes.keys().next().value, summary='С прошлого просмотра: '+details.join(' · ');
    return details.length ? (first ? h`<button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="room-open" data-offer="${first}">${summary}</button>` : h`<p class="g-room-note">${summary}</p>`).toString() : '';
  }
  const blockedBy = o => workspaceBlocks.has(o.seller_id); // мой чёрный список: выбрать такого сервер не даст
  function tagsOf(o, mk, prio, winners, all) {
    if (blockedBy(o)) return ['Ты заблокировал этого продавца'];
    if (unavailable(o)) return [...(room.changes?.get(o.id)||[]), declined(o) ? 'Ты отклонил' : tradeOfferMetaV55.get(o.id)?.again?.reason ? 'Снято продавцом' : 'Недоступно'];
    return [
      ...(room.changes?.get(o.id)||[]),
      window.gimiOfferUpdatesV124?.mark(o.id) && 'Обновлено',
      room.kept === o.id && 'Запомнено',
      winners?.has(o.id) && (prio === 'sum' && byRate(all) ? 'Ниже ставка' : TAGS[prio]),
      mk.cheap === o.id && 'Дешевле всех',
      mk.fast === o.id && 'Быстрее всех'
    ].filter(Boolean);
  }

  function rowsMarkup(r, all, mk) {
    const prio = prioOf(r),
      winners = prio ? priorityV149(r, all).winners : null;
    wantPhotos(all.flatMap(o => photosOf(o).slice(0, 1)));
    return all.map((o, i) => {
      const tags = tagsOf(o, mk, prio, winners, all),
        last = lastLine(o.id),
        photo = room.photos.get(photosOf(o)[0]);
      const pic = photo ? h`<img src="${photo}" alt="" loading="lazy" decoding="async">` : artOf(r);
      return [
        o.id,
        h`<button type="button" class="g-room-row${unavailable(o) ? ' is-off' : ''}" data-action="room-open" data-offer="${o.id}" aria-controls="gRoomSheet">
          <span class="g-room-pic" aria-hidden="true">${pic}</span>
          <b class="g-room-item">${itemOf(o, r).title}</b>
          <span class="g-room-price"><b>${goodsOf(r) ? gimiPriceUnitV122.offerBaseText(o) : rowPrice(o)}</b><span class="g-room-ship">${shipOf(o, r)}</span></span>
          <span class="g-room-who"><span class="g-room-terms">${termsLine(o, r)}</span><span class="g-room-seller">${sellerLine(o, i)}</span>${reputeLine(o)}
          ${last ? h`<span class="g-room-last">${last}</span>` : ''}${tags.length ? h`<span class="g-room-tags">${tags.map(t => h`<span class="g-room-tag">${t}</span>`)}</span>` : ''}</span></button>${declined(o) ? BACK(o) : ''}`.toString()
      ];
    });
  }
  /* Строки живут по номеру предложения: меняется только та, у которой изменились данные, — выделение и фото на месте. */
  function putRows(host, rows) {
    let ul = host.firstElementChild;
    if (!ul) {
      ul = document.createElement('ul');
      ul.className = 'g-room-rows';
      ul.setAttribute('aria-label', 'Предложения продавцов');
      host.append(ul);
    }
    const old = new Map([...ul.children].map(li => [li.dataset.key, li]));
    rows.forEach(([key, markup], i) => {
      const li = old.get(key) || document.createElement('li');
      old.delete(key);
      li.dataset.key = key;
      if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
      const held = li.contains(document.activeElement);
      put(li, markup);
      const row = li.firstElementChild;
      row.setAttribute('aria-expanded', String(room.open === key));
      if (held && document.activeElement !== row) row.focus({ preventScroll: true });
    });
    for (const li of old.values()) li.remove();
  }

  function orderMarkup(r, all) {
    const hint = h`<p class="g-room-hint">${barCount(all)}</p>`;
    if (all.length < 2) return hint.toString();
    const prio = prioOf(r),
      sort = offerSortByRequest.get(r.id) || 'new';
    // Варианты — из прежних двух списков: они остаются в #requestOffers и скрыты.
    const options = (kind, now) => [...(list()?.querySelectorAll(`:scope > label select${kind}`)[0]?.options || [])]
      .filter(x => x.value)
      .map(x => h`<option value="${x.value}" ${x.value === now ? h.raw('selected') : ''}>${x.textContent}</option>`);
    return h`<label class="g-room-order"><span>Порядок</span><select class="field" data-action-change="room-order"><optgroup label="Сортировка">${options('[aria-label]', prio ? '' : sort)}</optgroup><optgroup label="Сначала лучшие">${options('[data-key]', prio)}</optgroup></select></label>${hint}`.toString();
  }

  /* п. 653: считаем то, из чего можно выбрать; отклонённые — отдельным числом. */
  function barCount(all) {
    const off = all.filter(declined).length;
    if (off === all.length) return 'Ты отклонил все предложения';
    return off ? 'отклонено ' + off : '';
  }
  function barMarkup(r, all) {
    const seg = (v, label, dis) =>
      h`<button type="button" class="g-room-seg-b" data-action="room-view" data-view="${v}" aria-pressed="${room.view === v}" ${dis ? h.raw('disabled') : ''}>${label}</button>`;
    return h`<div class="g-room-seg" role="group" aria-label="Вид предложений">${seg('feed', 'Лента')}${seg('cmp', 'Сравнить', all.length < 2)}</div>`.toString();
  }

  function cmpMarkup(r, all, cheapId) {
    const best = (vals, dir = 1) => {
      const ok = vals.filter(v => v != null && Number.isFinite(v));
      if (ok.length < 2) return null;
      const b = dir > 0 ? Math.min(...ok) : Math.max(...ok);
      return ok.filter(v => v === b).length === ok.length ? null : b;
    };
    const goods = typeof offerGoodsCategory === 'function' && offerGoodsCategory(r.category);
    const warranty = typeof offerWarrantyCategory === 'function' && offerWarrantyCategory(r.category);
    const terms = o => (typeof offerTerms === 'function' ? offerTerms(o) : {});
    const rows = [
      ...(!goods && all.some(openHours) ? [['Прикидка', o=>openHours(o)?estimateText(o):totalOf(o)==null?'Не определён':C.money(totalOf(o)), null, 0]] : []),
      ['Цена', o => (goods ? gimiPriceUnitV122.offerBaseText(o) : rowPrice(o)), rate, 1],
      ...(!goods && all.some(durationText) ? [['Длительность (оценка мастера)', o=>durationText(o) || 'Не указана', null, 0]] : []),
      [
        'Итого',
        o => (typeof offerTotalText === 'function' ? offerTotalText(o, r.category) : C.money(o.price)),
        o => totalOf(o),
        1
      ],
      [
        'Срок',
        o => (typeof offerDaysTextV33 === 'function' ? offerDaysTextV33(o) : terms(o).handover || 'Уточнить'),
        o => daysOf(o),
        1
      ],
      ...(goods
        ? [
            ['Состояние', o => terms(o).condition || 'Уточнить', null, 0],
            ['Наличие', o => { const x = stockOf(o, r); return x ? x[0].toUpperCase() + x.slice(1) : 'Уточнить'; }, null, 0],
            ['Получение', o => (typeof offerDeliveryText === 'function' ? offerDeliveryText(o) : 'Уточнить'), null, 0]
          ]
        : []),
      ...(warranty
        ? [
            [
              'Гарантия',
              o => (typeof offerWarrantyText === 'function' ? offerWarrantyText(o) : 'Уточнить'),
              o => {
                const m = Number(terms(o).warranty_months);
                return Number.isFinite(m) && m > 0 ? m : null;
              },
              -1
            ]
          ]
        : []),
      ['Кто продаёт', o => statusOf(o) || 'Не указано', null, 0],
      [
        'Доверие',
        o => trustOf(o),
        o => {
          const rep = repOf(o);
          return rep && !rep.error && rep.count ? rep.average : null;
        },
        -1
      ],
      [
        'С желанием',
        o => {
          const other = otherOf(o), f = offerFit(r, o);
          if (other) return h`Другой вариант${other.diff ? h`<br><small>${other.diff}</small>` : ''}`;
          return f.mismatch ? 'Есть отличия' : f.unknown ? 'Нужно уточнить' : f.price ? 'В бюджете' : 'Совпадает';
        },
        null,
        0
      ]
    ];
    const body = rows.map(([label, text, num, dir]) => {
      const available = all.filter(o => !unavailable(o));
      const main = label === 'Итого' || label === 'Цена', cheap = main && byRate(all) === (label === 'Цена') && available.find(o=>o.id===cheapId);
      const b = main ? (cheap ? num(cheap) : null) : num ? best(available.map(num), dir) : null;
      return h`<tr><th scope="row">${label}</th>${all.map(o => {
        const win = b != null && !unavailable(o) && num(o) === b;
        return h`<td class="${win ? 'is-best' : ''}">${text(o)}</td>`;
      })}</tr>`;
    });
    return h`<div class="g-room-scroll" role="region" tabindex="0" aria-label="Сравнение предложений"><table class="g-room-table"><thead><tr><th scope="col"><span class="sr-only">Условие</span></th>${all.map((o, i) => h`<th scope="col"><button type="button" class="g-room-colb" data-action="room-open" data-offer="${o.id}">${nameOf(o, i)}</button></th>`)}</tr></thead><tbody>${body}</tbody></table></div><p class="g-room-note">Выделено лучшее значение в строке. Нажми на продавца, чтобы открыть его предложение и переписку.</p><button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="room-detail-cmp">Подробное сравнение с фото и описаниями</button>`.toString();
  }

  /* ---- «Сравнить» на телефоне: список с полосами (новый аудит, п. 470). Все предложения сразу; условие выбирают сверху,
     строки переезжают на новые места, лучшая выделена. Полоса — подсказка, число всегда рядом.
     Таблица остаётся на широком экране и в подробном сравнении отмеченных. */
  const narrow = matchMedia('(max-width: 900px)');
  const monthsOf = o => Number(offerTerms(o).warranty_months) || null;
  const rateOf = o => (repOf(o)?.count ? Number(repOf(o).average) || null : null);
  const refused = o => offerTerms(o).warranty === 'Без гарантии';
  const BY = {
    sum: { label: 'Итого', of: totalOf, dir: 1, ask: 'стоимость доставки', about: 'доставке' },
    time: { label: 'Срок', of: daysOf, dir: 1, text: d => (d ? d + ' дн.' : 'сегодня'), none: () => 'не указан', first: 'Сначала самые быстрые', ask: 'когда передашь вещь', about: 'сроке' },
    warranty: { label: 'Гарантия', of: monthsOf, dir: -1, text: m => m + ' мес.', none: o => (refused(o) ? 'без гарантии' : 'не указана'),
      first: 'Сначала самая долгая гарантия', ask: 'есть ли гарантия и на какой срок', about: 'гарантии' },
    rate: { label: 'Оценка', of: rateOf, dir: -1, text: v => '★ ' + v.toFixed(1).replace('.', ','), none: () => 'пока нет', first: 'Сначала самая высокая оценка' }
  };
  const byNow = r => (BY[room.by] && (room.by !== 'warranty' || offerWarrantyCategory(r.category)) ? room.by : 'sum');
  const HOURS = { ...BY.sum, ask: 'сколько часов займёт работа', about: 'длительности работы' };
  const activeBy = (r, all) => byNow(r) === 'sum' && all.some(openHours) ? HOURS : BY[byNow(r)];
  const questionOf = by => 'Подскажи, пожалуйста: ' + by.ask + '?';
  /* Кого спросить: условие не названо, и этот вопрос ему ещё не задавали. */
  const toAsk = (all, by) =>
    by.ask && room.msgsReady
      ? all.filter(o => !unavailable(o) && by.of(o) == null && (by !== HOURS || openHours(o) && masterHours(o) == null) && !(by === BY.warranty && refused(o)) && !room.msgs.get(o.id)?.some(m => m.sender_id === me() && m.body === questionOf(by)))
      : [];
  function answeredHours(o) {
    const msgs = room.msgs.get(o.id) || [];
    const ask = msgs.findLastIndex(m=>m.sender_id === me() && m.body === questionOf(HOURS));
    const reply = ask < 0 ? null : msgs.slice(ask+1).find(m=>m.sender_id!==me());
    const hours = Number(reply?.body?.trim().match(/^(\d{1,3})\s*(?:час(?:а|ов)?|ч\.?)$/i)?.[1]);
    return hours >= 1 && hours <= 168 ? hours : null;
  }
  const masterHours = o => { const i = hourInfo(o); return !i?.error && i?.duration != null ? i.duration : answeredHours(o); };
  const hoursFor = o => !room.estimateTouched && masterHours(o) != null ? masterHours(o) : room.estimateHours;
  function estimateOf(o) {
    const i = hourInfo(o);
    return openHours(o) ? (i.extras != null && i.extrasKop == null ? null : (i.rateKop * hoursFor(o) + (i.extrasKop || 0)) / 100) : totalOf(o);
  }
  /* UX-019: один диапазон у ползунка, кнопок и подсказки — 1–168 ч. До суток шаг полчаса, дальше час: деление — номер в списке,
     поэтому бегунок и подпись всегда об одном. */
  const SCALE = [...Array.from({ length: 47 }, (_, i) => 1 + i / 2), ...Array.from({ length: 144 }, (_, i) => 25 + i)];
  const inScale = hours => Math.max(1, Math.min(168, hours));
  function estimateControls(r, all) {
    const active = all.filter(o => !unavailable(o)), hourly = active.filter(openHours);
    const show = room.view === 'cmp' && !goodsOf(r) && hourly.length > 0;
    room.estimate.hidden = !show;
    if (!show) return;
    if (!room.estimate.querySelector('input')) room.estimate.innerHTML = h`<p class="g-room-note"><b>Сколько часов займёт работа?</b> Это твоя прикидка, не условия сделки.</p><div class="g-room-estimate-presets" role="group" aria-label="Быстрая прикидка"><button type="button" class="chip" data-action="room-estimate" data-hours="2">2 ч</button><button type="button" class="chip" data-action="room-estimate" data-hours="4">4 ч</button><button type="button" class="chip" data-action="room-estimate" data-hours="8">8 ч</button><button type="button" class="chip" data-action="room-estimate" data-hours="48">2 дня</button></div><div class="row g-room-estimate-controls"><button type="button" class="g-btn g-btn--ghost" data-action="room-estimate" data-step="-1" aria-label="На час меньше">−</button><output for="gRoomHours"></output><button type="button" class="g-btn g-btn--ghost" data-action="room-estimate" data-step="1" aria-label="На час больше">+</button><input id="gRoomHours" aria-label="Сколько часов займёт работа" type="range" min="0" max="190" step="1"></div><p class="g-room-note" data-estimate-boundary></p><div data-estimate-ask></div>`.toString();
    const estimates = new Set(hourly.map(masterHours));
    if (!room.estimateTouched) room.estimateHours = estimates.size === 1 && !estimates.has(null) ? [...estimates][0] : 4;
    const hours = room.estimateHours;
    const slider = room.estimate.querySelector('input');
    slider.value = SCALE.findIndex(x => x >= inScale(hours));
    slider.setAttribute('aria-valuetext', gimiPriceUnitV122.hoursText(hours));
    slider.hidden = hours !== inScale(hours); // оценка мастера больше недели: показать её на ползунке нечем
    const different = !room.estimateTouched && estimates.size > 1 && [...estimates].some(v=>v!=null);
    room.estimate.querySelector('output').value = different ? 'По оценкам мастеров' : gimiPriceUnitV122.hoursText(hours);
    for (const b of room.estimate.querySelectorAll('[data-hours]')) b.setAttribute('aria-pressed',String(!different && Number(b.dataset.hours) === hours));
    const fixed = active.filter(o => !openHours(o) && hourInfo(o)?.unit !== 'hour' && totalOf(o) != null);
    const i = hourly.length === 1 && hourInfo(hourly[0]);
    room.estimate.querySelector('[data-estimate-boundary]').textContent = i && fixed.length === 1 && estimateOf(hourly[0]) != null ? gimiPriceUnitV122.hourlyBoundary(totalOf(fixed[0])*100, i.rateKop, i.extrasKop || 0) : '';
    put(room.estimate.querySelector('[data-estimate-ask]'), toAsk(all,HOURS).length ? h`<button type="button" class="g-btn g-btn--secondary g-btn--block" data-action="room-ask-hours">Спросить мастера, сколько часов</button>`.toString() : '');
  }
  const estimateText = o => openHours(o) && estimateOf(o) != null ? '≈ ' + C.money(estimateOf(o)) + ' за ' + gimiPriceUnitV122.hoursText(hoursFor(o)) + (!room.estimateTouched && masterHours(o) != null ? ', по оценке мастера' : '') : displayPrice(o);
  function putBars(r, all, cheapId) {
    const key = byNow(r),
      by = activeBy(r, all),
      sum = key === 'sum',
      rated = sum && byRate(all),
      guess = sum && !rated && by === HOURS,
      value = o => (guess ? estimateOf(o) : rated ? rate(o) || null : by.of(o)),
      unit = wishUnit(r),
      perHour = unit.code === 'hour',
      budget = perHour === rated ? Number(r.budget) || 0 : 0, // полоса — доля бюджета, только когда единица у них одна
      known = all.filter(o => !unavailable(o) && value(o) != null).map(value),
      best = sum ? (guess || !cheapId ? null : Math.min(...known)) : known.length > 1 && new Set(known).size > 1 ? Math[by.dir > 0 ? 'min' : 'max'](...known) : null,
      top = sum ? budget || Math.max(1, ...known) : Math.max(1, ...known);
    const rank = o => (unavailable(o) ? 2 : value(o) == null ? 1 : 0);
    const rows = [...all]
      .sort((a, b) => rank(a) - rank(b) || (rank(a) ? 0 : by.dir * (value(a) - value(b))) || costOf(a) - costOf(b) || String(a.id).localeCompare(String(b.id)))
      .map(o => {
        const v = value(o),
          win = v != null && v === best && !unavailable(o),
          price = rated ? rowPrice(o) : openHours(o) ? (guess ? estimateText(o) : displayPrice(o)) : (totalOf(o) == null ? 'от ' : '') + C.money(costOf(o)),
          size = v || 0,
          gap = gimiPriceUnitV122.budgetGap(hourInfo(o), unit, Number(r.budget) * 100),
          over = sum && (perHour || rated ? gap != null && gap < 0 : budget && size > budget),
          photo = room.photos.get(photosOf(o)[0]);
        const about = unavailable(o)
          ? ['уже недоступно']
          : [stockOf(o, r), goodsOf(r) && offerTerms(o).condition, sum ? (rated && openHours(o) ? estimateText(o) : !goodsOf(r) && !rated && !openHours(o) && rate(o) ? rowPrice(o) : shipOf(o, r).replace(/^\+ (?=доставка\?)/, '').replace(/^\+ .*/, 'с доставкой')) : price, !goodsOf(r) && durationText(o), over && 'выше бюджета'].filter(Boolean);
        return [
          o.id,
          h`<button type="button" class="g-room-line${win ? ' is-best' : ''}${rank(o) ? ' is-dim' : ''}${over ? ' is-over' : ''}" data-action="room-open" data-offer="${o.id}" aria-controls="gRoomSheet">
            <span class="g-room-pic" aria-hidden="true">${photo ? h`<img src="${photo}" alt="" loading="lazy" decoding="async">` : artOf(r)}</span>
            <b>${nameOf(o, all.indexOf(o))}${verified(o) ? h`${CHECK}<span class="sr-only">, ${statusOf(o)}</span>` : ''}</b><span class="g-room-val">${win ? h`<span class="sr-only">Лучше всех: </span>` : ''}${sum ? price : v == null ? by.none(o) : by.text(v)}</span>
            <small>${about.join(' · ')}</small><i class="g-room-fill" aria-hidden="true" style="--part:${Math.min(1, size / top).toFixed(3)}"></i></button>`.toString()
        ];
      });
    const { cmp } = room;
    if (!cmp.querySelector('.g-room-lines')) {
      cmp.innerHTML = '<div class="g-room-seg" role="group" aria-label="Сравнить по"></div><p class="g-room-note" role="status"></p><div class="g-room-lines"></div><div class="g-room-asks"></div>';
      delete cmp.dataset.sig;
    }
    const [seg, note, lines, asks] = cmp.children,
      ask = toAsk(all, by);
    put(seg, h`${Object.entries(BY).filter(([k]) => k !== 'warranty' || offerWarrantyCategory(r.category)).map(([k, x]) => h`<button type="button" class="g-room-seg-b" data-action="room-by" data-by="${k}" aria-pressed="${k === key}">${x.label}</button>`)}`.toString());
    put(note, guess ? 'Прикидка: полосы сравнивают расчётные и названные суммы.' : sum ? (rated ? 'Ставка за час' : 'Итого с доставкой, если она названа') + (budget ? `. Полоса — часть твоего бюджета ${C.money(budget)}` : ' · чем длиннее полоса, тем дороже') : by.first);
    // Условие сменили — строки едут со старых мест на новые; при «меньше движения» просто встают.
    const from = lines.dataset.by && lines.dataset.by !== key && !still() ? new Map([...lines.querySelectorAll('li')].map(li => [li, li.getBoundingClientRect().top])) : null;
    lines.dataset.by = key;
    putRows(lines, rows);
    if (from)
      for (const [li, y] of from) {
        const dy = y - li.getBoundingClientRect().top;
        if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    put(asks, h`${ask.length && by !== HOURS ? h`<button type="button" class="g-btn g-btn--secondary g-btn--block" data-action="room-ask-all">${by === HOURS ? 'Спросить, сколько часов' : 'Спросить о ' + by.about} · ${ask.length}</button>` : ''}<button type="button" class="g-btn g-btn--ghost g-btn--block" data-action="room-detail-cmp">Подробное сравнение с фото и описаниями</button>`.toString());
  }
  /* Один вопрос каждому, кто не назвал условие: текст виден до отправки, уходит в переписку. */
  async function askAll(el, override) {
    const { rid } = room,
      r = reqOf(rid),
      by = override || activeBy(r, offersOf(r)),
      body = questionOf(by),
      ids = toAsk(offersOf(r), by).map(o => o.id);
    if (!ids.length || !approveMessageText(body)) return;
    const who = C.plural(ids.length, 'продавцу', 'продавцам', 'продавцам');
    if (!(await C.ask({ title: `Спросить о ${by.about}?`, text: `«${body}» — уйдёт ${who} в переписку.`, input: false, ok: 'Отправить' }))) return;
    el.disabled = true;
    let sent = 0;
    for (const id of ids)
      try {
        const mark = gimmiChat.mark('offer', id, body);
        await comfortRpcV54('send', { kind: 'offer', context_id: id, body, reply_id: null, token: mark.token });
        mark.done();
        sent++;
      } catch (e) {
        C.report('room-ask-all', 'room-v161', e);
      }
    el.disabled = false;
    toast(sent === ids.length ? 'Вопрос отправлен — ответы придут в переписку' : `Отправлено ${sent} из ${ids.length}. Остальным напиши из карточки продавца.`);
    if (sent && room?.rid === rid) await loadMsgs(ids);
  }

  function navMarkup(r) {
    const mine = (typeof requests !== 'undefined' ? requests : []).filter(
      x => x.buyer_id === me() && x.status === 'open' && !x.is_hidden
    );
    if (!mine.some(x => x.id === r.id)) mine.unshift(r);
    const all = typeof offers !== 'undefined' ? offers : [];
    return h`<h3 class="g-room-navh">Мои желания</h3><ul>${mine.slice(0, 30).map(x => {
      const n = all.filter(o => o.request_id === x.id).length;
      return h`<li><button type="button" class="g-room-wish" data-action="room-wish" data-id="${x.id}" ${x.id === r.id ? h.raw('aria-current="page"') : ''}><span class="g-room-wt">${x.title}</span><span class="g-room-wn">${n ? C.plural(n, 'предложение', 'предложения', 'предложений') : 'Пока без предложений'}</span></button></li>`;
    })}</ul>`.toString();
  }

  /* Выбранный вид («Лента» или «Сравнить») помнится до конца сеанса; если хранилище закрыто — только до перезагрузки. */
  function remember(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(VIEW_KEY);
      sessionStorage.setItem(VIEW_KEY, value);
    } catch (e) {
      C.report('room-view', 'room-v161', e);
    }
    return null;
  }
  /* 164.3.61 (аудит, п. 071): «Ответ пришёл». Какие предложения человек уже видел в своём желании, помним на этом
     устройстве (только номера предложений, по желаниям). Новое со времени прошлого просмотра выезжает с золотой
     подсветкой, рядом со счётчиком — «+N новых», на телефоне — короткая вибрация, если браузер её разрешает.
     При выключенных анимациях — только подсветка без движения (screens-v159.css). */
  const SEEN_KEY = 'gimmi-room-seen-v164';
  const FRESH_MS = 3 * 864e5; // первый просмотр желания: новыми считаем предложения за последние трое суток
  function seenStore(value, key = SEEN_KEY) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(key) || '{}') || {};
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      C.report('room-seen', 'room-v161', e);
    }
    return {};
  }
  function arrivals(r, all) {
    const store = seenStore(), key = me() + ':' + r.id, known = store[key];
    const ids = all.map(o => o.id);
    const fresh = all.filter(o =>
      known ? !known.includes(o.id) : Date.now() - new Date(o.created_at).getTime() < FRESH_MS
    ).map(o => o.id);
    if (!known || fresh.length) {
      store[key] = ids.slice(-200);
      const keys = Object.keys(store);
      for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete store[k]; // не копим старые желания
      seenStore(store);
    }
    return fresh;
  }
  const still = () =>
    document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function celebrate(r, all) {
    // Новые считаем один раз на открытие желания; строки потом перерисовываются (догрузились сообщения) —
    // подсветку возвращаем, а анимацию продолжаем с того же места (отрицательная задержка), а не запускаем заново.
    if (room.freshFor !== r.id) {
      Object.assign(room, { freshFor: r.id, fresh: arrivals(r, all), freshAt: performance.now(), freshPlayed: false });
    }
    const fresh = room.fresh.filter(id => !tradeOfferMetaV55.get(id)?.feedback);
    if (!fresh.length || !room.rows) return;
    const spent = performance.now() - room.freshAt;
    for (const id of fresh.slice(0, 3)) {
      const row = room.rows.querySelector('[data-offer="' + CSS.escape(id) + '"]');
      if (!row || row.classList.contains('is-new')) continue;
      row.classList.add('is-new');
      if (spent < 520) row.style.animationDelay = -Math.max(1, Math.round(spent)) + 'ms';
      else row.classList.add('is-seen');
    }
    const hint = room.order?.querySelector('.g-room-hint');
    if (hint && !hint.querySelector('.g-room-new')) {
      const badge = document.createElement('span');
      badge.className = 'g-room-new' + (room.freshPlayed ? ' is-seen' : '');
      badge.textContent = '+' + fresh.length + ' ' + C.pluralWord(fresh.length, 'новое', 'новых', 'новых');
      hint.append(' ', badge);
    }
    if (room.freshPlayed) return;
    room.freshPlayed = true;
    if (!still() && document.visibilityState === 'visible' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(30); } catch { return; } // без разрешения браузер просто молчит
    }
  }

  const put = (el, markup) => {
    if (el && el.dataset.sig !== markup) {
      el.dataset.sig = markup;
      el.innerHTML = markup;
    }
  };

  function sync() {
    room && (room.raf = 0);
    const host = list();
    if (!host) return;
    const r = reqOf(room.rid);
    if (!r) return;
    const all = offersOf(r);
    // Во время обновления (refreshAll) список предложений на миг пуст — «комнату» не разбираем, ждём новых данных.
    if (!all.length) return;
    // Продавец выбран — дальше прежний вид «Ты выбрал продавца» (chosen-v157.js).
    if (dealOf(r.id)) {
      teardown();
      return;
    }
    if (room.open) {
      if (!all.some(o => o.id === room.open)) close(false);
      else {
        // Прежний код перерисовал список — свежую карточку открытого предложения переносим в лист.
        tape(all);
        if (at(room.now) < 0) room.now = room.open;
        face(all);
        if (room.now === room.open) settle(all);
        guard();
      }
    }
    if (room.view === 'cmp' && all.length < 2) room.view = 'feed';
    room.wrap.dataset.view = room.view;
    const left = all.filter(o => !declined(o)).length,
      title = 'Предложения' + (left ? ' · ' + left : '');
    if (room.head && room.head.textContent !== title) room.head.textContent = title;
    put(room.seg, barMarkup(r, all));
    put(room.order, orderMarkup(r, all));
    const marks = offerMarksV33(all.filter(o=>!unavailable(o)));
    put(room.seen, updateSnapshot(r, all, marks.cheap));
    putRows(room.rows, rowsMarkup(r, all, marks));
    celebrate(r, all);
    estimateControls(r, all);
    if (room.view === 'cmp') narrow.matches ? putBars(r, all, marks.cheap) : put(room.cmp, cmpMarkup(r, all, marks.cheap));
    if (room.nav) put(room.nav, navMarkup(r));
    if (user) void sellerAbsenceV164('mark',room.wrap);
  }
  const later = () => {
    if (room && !room.raf) room.raf = requestAnimationFrame(sync);
  };

  async function loadMsgs(ids) {
    if (!ids.length || typeof db === 'undefined' || !db) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null,
      rid = room.rid;
    const { data, error } = await db
      .from('messages')
      .select('id,offer_id,sender_id,body,created_at')
      .in('offer_id', ids)
      .order('created_at', { ascending: false })
      .limit(200);
    if (!room || room.rid !== rid || (stamp && typeof accountCurrentV29 === 'function' && !accountCurrentV29(stamp)))
      return;
    if (error) throw error;
    const by = new Map(ids.map(id => [id, []]));
    for (const m of data || []) {
      const a = by.get(m.offer_id);
      if (a && a.length < 20) a.push(m);
    }
    for (const [id, a] of by) room.msgs.set(id, a.reverse());
    room.msgsReady = true;
    later();
    paintChat();
  }

  /* Последнее слово продавца и ответы на него; вся переписка — в чате. */
  function paintChat() {
    const host = room?.pane?.querySelector('.g-room-msgs');
    if (!host || !room.open) return;
    const all = room.msgs.get(room.open) || [],
      rows = all.slice(Math.max(0, all.map(m => m.sender_id !== me()).lastIndexOf(true), all.length - 6));
    /* Прежние строки остаются на месте: диктор читает только новую. */
    const old = new Map([...host.children].map(el => [el.dataset.sig, el])),
      name = offerReputation(offers.find(o => o.id === room.open))?.name || 'Продавец';
    const next = rows.map(m => {
      const mine = m.sender_id === me(), sig = m.id + (m.body || '');
      const el = old.get(sig) || document.createElement('p');
      if (!el.firstChild) {
        el.className = 'g-room-msg' + (mine ? ' is-me' : '');
        el.dataset.sig = sig;
        el.innerHTML = h`<span class="sr-only">${mine ? 'Ты' : name}: </span><span>${m.body || 'Вложение'}</span><time datetime="${m.created_at}">${clock(m.created_at)}</time>`;
      }
      return el;
    });
    if (next.length) {
      for (const el of [...host.children]) if (!next.includes(el)) el.remove();
      next.forEach((el, i) => host.children[i] !== el && host.insertBefore(el, host.children[i] || null));
    } else host.innerHTML = `<p class="g-room-empty">${room.msgsReady ? 'Переписки пока нет. Задай вопрос продавцу — ответ придёт сюда и в уведомления.' : 'Загружаем переписку…'}</p>`;
    if (rows.length) markRead(room.open).catch(e => C.report('room-read', 'room-v161', e));
  }

  /* ---- Лист предложения (новый аудит, п. 462): фото → вещь, цена, срок → три факта → продавец → описание → переписка.
     Прежняя карточка целиком — в «Условия, сверка с желанием, заметка»: все её кнопки и дорисовки других модулей на месте. */
  const day = iso => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  /* Цена, которую видно крупно и на кнопке: с доставкой, если она известна. */
  const costOf = o => totalOf(o) ?? Number(o.price);
  function costNote(o, r) {
    const cost = offerShippingCost(o),
      total = offerTotalText(o, r.category),
      count = quantityForV55(r),
      until = o.valid_until || tradeOfferMetaV55.get(o.id)?.valid_until;
    const ship = !goodsOf(r)
      ? ''
      : offerTerms(o).delivery === 'Самовывоз'
        ? 'самовывоз'
        : cost == null
          ? 'доставку уточни'
          : cost
            ? `${C.money(o.price)} + доставка ${C.money(cost)}`
            : 'доставка бесплатно';
    return [
      !goodsOf(r) && !openHours(o) && rate(o) && `${rowPrice(o)} × ${gimiPriceUnitV122.hoursText(hourInfo(o).hours)}`,
      total.startsWith('Ставка ') && 'оплата по часам: ' + total.charAt(0).toLowerCase() + total.slice(1),
      ship,
      count > 1 && `за всё количество: ${count} шт.`,
      until && Date.parse(until) > Date.now() && 'цена до ' + day(until)
    ].filter(Boolean);
  }
  /* «Запомнить» закрепляет одно предложение: у остальных — чем они отличаются от него (новый аудит, п. 429). */
  function diffMarkup(o, r) {
    const k = room.kept && room.kept !== o.id && offers.find(x => x.id === room.kept);
    if (room.kept === o.id) return h`<p class="g-room-diff">Запомнено, сравниваем с ним</p>`;
    if (!k) return '';
    const hourly = byRate([o, k]),
      known = hourly || (totalOf(o) != null && totalOf(k) != null),
      money = hourly ? rate(o) - rate(k) : known ? costOf(o) - costOf(k) : 0,
      days = daysOf(o) != null && daysOf(k) != null ? daysOf(o) - daysOf(k) : 0,
      months = Number(offerTerms(o).warranty_months || 0) - Number(offerTerms(k).warranty_months || 0);
    const out = [
      money && ['на ' + C.money(Math.abs(money)) + (hourly ? ' за час' : '') + (money > 0 ? ' дороже' : ' дешевле') + (known || !goodsOf(r) ? '' : ' без доставки'), money < 0],
      days && ['на ' + C.plural(Math.abs(days), 'день', 'дня', 'дней') + (days > 0 ? ' позже' : ' раньше'), days < 0],
      months && ['гарантия на ' + Math.abs(months) + ' мес. ' + (months > 0 ? 'дольше' : 'короче'), months > 0]
    ].filter(Boolean);
    return h`<ul class="g-room-diff" aria-label="Чем отличается от запомненного">${out.length ? out.map(([t, good]) => h`<li class="${good ? 'is-good' : ''}">${t}</li>`) : h`<li>${known ? "Цена и срок как у запомненного" : "Итоги для сравнения нужно уточнить"}</li>`}</ul>`;
  }
  function factsMarkup(o, r) {
    const t = offerTerms(o),
      term = termOf(o),
      none = 'Не указано',
      facts = goodsOf(r)
        ? [[t.condition || none, 'состояние'], [t.availability || none, term || 'наличие']]
        : [[term ? term.charAt(0).toUpperCase() + term.slice(1) : 'Не указан', 'срок']];
    if (offerWarrantyCategory(r.category))
      facts.push([
        t.warranty === 'Без гарантии' ? 'Нет' : t.warranty_months ? C.plural(t.warranty_months, 'месяц', 'месяца', 'месяцев') : t.warranty || none,
        'гарантия' + (t.warranty_months ? ' ' + t.warranty.toLowerCase().replace('произво', 'произво\u00ad') : '')
      ]);
    if (!term && !t.condition && !t.availability && !t.warranty)
      return h`<p class="g-room-ask">Условия и срок продавец не указал. <button type="button" class="mini-link" data-action="room-ask" data-offer="${o.id}">Спросить</button></p>`;
    return h`<dl class="g-room-facts">${facts.map(([v, k]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
  }
  function mediaMarkup(o, r) {
    const paths = photosOf(o),
      ready = paths.map(p => room.photos.get(p)).filter(Boolean);
    wantPhotos(paths);
    if (!ready.length) return h`<div class="g-room-media is-art">${paths.length ? '' : artOf(r)}<span>${paths.length ? 'Загружаем фото…' : 'Без фото'}</span></div>`;
    return h`<div class="g-room-media" role="group" aria-label="Фото продавца, ${ready.length}">${ready.map((url, i) => h`<a href="${url}" target="_blank" rel="noopener" aria-label="Открыть фото ${i + 1} из ${ready.length}"><img src="${url}" alt="Фото товара" decoding="async"></a>`)}</div>`;
  }
  function faceMarkup(r, all, o) {
    const i = all.indexOf(o),
      item = itemOf(o, r),
      off = unavailable(o),
      long = item.prose.length > 150 || item.prose.split('\n').length > 3;
    return h`${mediaMarkup(o, r)}<div class="g-room-in">${h.raw(window.gimiOfferUpdatesV124?.host(o.id) || '')}
      <div class="g-room-lead"><h3 class="g-room-name">${item.title}</h3><p class="g-room-cost">${displayPrice(o)}</p><p class="g-room-note">${costNote(o, r).join(' · ')}</p>${diffMarkup(o, r)}</div>
      <div class="offer-status-v55">${h.raw(window.gimmiOffers?.changed(o, true) || '')}</div>${off ? h`<div class="g-room-off">${declined(o) ? h`Ты отклонил это предложение.${BACK(o)}` : off}</div>` : ''}${factsMarkup(o, r)}
      <button type="button" class="g-room-by" data-action="room-seller" data-seller="${o.seller_id}" aria-label="${nameOf(o, i)}: профиль и отзывы"><span class="g-room-ava" aria-hidden="true">${initial(nameOf(o, i))}</span><span class="g-room-pt"><b>${nameOf(o, i)}${verified(o) ? CHECK : ''}</b><span>${trustLine(o)}</span></span>${h.raw(uiIcon('right'))}</button>${reputeLine(o, '. В рейтинг ГИММИ не входит.')}
      ${item.prose && item.prose !== item.title ? h`<p class="g-room-prose${long && !room.whole.has(o.id) ? ' is-short' : ''}">${item.prose}</p>${long && !room.whole.has(o.id) ? h`<button type="button" class="mini-link g-room-whole" data-action="room-whole" data-offer="${o.id}">Показать целиком</button>` : ''}` : ''}${h.raw(window.gimmiOffers?.hold(o) || '')}</div>`.toString();
  }
  /* Тяжёлая часть — одна на лист: переписка с полем ответа и прежняя карточка. */
  function heavyNode() {
    const node = document.createElement('div');
    node.className = 'g-room-heavy';
    node.innerHTML = `<section class="g-room-chat" aria-label="Переписка с продавцом"><div class="g-room-msgs" role="log" aria-live="polite" aria-relevant="additions" aria-label="Сообщения"></div>
      <form class="g-room-send"><label class="sr-only" for="gRoomText">Сообщение продавцу</label><textarea id="gRoomText" name="body" rows="2" maxlength="2000" placeholder="Сообщение продавцу"></textarea><button type="submit" class="g-btn g-btn--secondary">Отправить</button></form>
      <button type="button" class="mini-link g-room-all" data-action="room-chat">Вся переписка, файлы и звонок →</button></section>
      <details class="g-room-more"><summary>Условия, сверка с желанием, заметка</summary><div class="g-room-card"></div></details>`;
    return node;
  }

  function footMarkup(r, o) {
    const off = sellerOff(o),
      removed = tradeOfferMetaV55.removed(o.id),
      late = !!r.expired_at || (r.status === 'open' && !requestIsCurrent(r)), // п. 744: срок вышел — сначала «Да, ищу», потом выбор
      shut = blockedBy(o),
      pick = !shut && r.status === 'open' && !r.is_hidden && !off && !declined(o) && !late && !removed; // пп. 588, 653: продавец недоступен или сам отклонил — «Выбрать» не показываем
    return h`<button type="button" class="card-icon-v45" data-saved-seller="${o.seller_id}" data-saved-seller-icon></button>
      <button type="button" class="card-icon-v45" data-action="room-write" aria-label="Написать продавцу" title="Написать продавцу">${h.raw(uiIcon('chat'))}</button>
      ${pick ? h`<button type="button" class="g-btn g-btn--primary g-btn--l g-room-pick" data-action="room-select" data-offer="${o.id}" data-auction-select="${r.id}">Выбрать${openHours(o) ? ': ' : ' за '}${displayPrice(o).replace(/\s/g, '\u00a0')}</button>` : ''}${shut ? h`<p class="g-room-note is-shut">Ты заблокировал этого продавца.</p><button type="button" class="g-btn g-btn--ghost" data-on-click="toggleContactBlock('${o.seller_id}',this)">Разблокировать</button>` : ''}${removed ? h`<p class="g-room-note">Предложение снято.</p>` : ''}${late && !off && !declined(o) && !removed ? h`<p class="g-room-note">Срок желания вышел.</p><button type="button" class="g-btn g-btn--primary g-btn--l g-room-pick" data-state-action-v121="renew:${r.id}">Да, ищу</button>` : ''}${off ? h`<p class="g-room-note">Продавец сейчас недоступен — выбрать его пока нельзя.</p>` : ''}`.toString();
  }

  /* ---- Лента предложений (новый аудит, п. 429). На телефоне слайды стоят в ряд, сдвиг вбок — родная прокрутка браузера
     с остановкой на каждом: скорость пальца она подхватывает сама. На компьютере виден один слайд, листают стрелки.
     Порядок — по цене, как на шкале. Лицо рисуем у соседей заранее, тяжёлая часть (heavyNode) — у того, на ком остановились. */
  const cover = matchMedia('(max-width: 1179.98px)'); // лист поверх окна; шире — рядом со списком
  const at = id => room.tape.indexOf(id);
  const $in = sel => room.pane.querySelector(sel);
  const slideOf = id => $in(`[data-slide="${CSS.escape(id)}"]`);
  const scaleOf = all => (byRate(all) ? o => rate(o) || costOf(o) : costOf); // шкала и порядок ленты
  function tape(all) {
    const cost = scaleOf(all);
    const ids = all
      .filter(o => !unavailable(o) || o.id === room.open)
      .sort((a, b) => cost(a) - cost(b) || String(a.id).localeCompare(String(b.id)))
      .map(o => o.id);
    if (ids.join() === room.tape?.join()) return;
    room.tape = ids;
    const strip = $in('.g-room-strip'),
      old = new Map([...strip.children].map(el => [el.dataset.slide, el]));
    ids.forEach((id, i) => {
      let el = old.get(id);
      old.delete(id);
      if (!el) {
        el = document.createElement('article');
        el.className = 'g-room-slide';
        el.dataset.slide = id;
        el.innerHTML = '<i class="g-room-edge" aria-hidden="true"></i><div class="g-room-face"></div>';
      }
      if (strip.children[i] !== el) strip.insertBefore(el, strip.children[i] || null);
    });
    for (const el of old.values()) el.remove();
    $in('.g-room-sheet').classList.toggle('is-tape', ids.length > 1);
    place();
  }
  /* Точки шкалы: доля цены, но не ближе друг к другу, чем можно различить пальцем. */
  function dots(all) {
    const of = scaleOf(all), cost = room.tape.map(id => of(all.find(o => o.id === id))),
      n = cost.length,
      min = cost[0],
      span = cost[n - 1] - min || 1,
      gap = Math.min(0.06, 1 / Math.max(1, n - 1));
    const x = cost.map(v => (v - min) / span);
    for (let i = 1; i < n; i++) x[i] = Math.max(x[i], x[i - 1] + gap);
    x[n - 1] = Math.min(1, x[n - 1]);
    for (let i = n - 2; i >= 0; i--) x[i] = Math.min(x[i], x[i + 1] - gap);
    return x;
  }
  /* Капля: место между точками — туда, где сейчас лента (pos — дробный номер слайда). */
  function drop(pos) {
    const scale = $in('.g-room-scale'),
      x = room.dots;
    if (!scale || !x?.length) return;
    const i = Math.min(x.length - 1, Math.max(0, Math.floor(pos))),
      next = x[Math.min(x.length - 1, i + 1)];
    scale.style.setProperty('--at', String(x[i] + (next - x[i]) * Math.min(1, Math.max(0, pos - i))));
  }
  const place = () => {
    const strip = $in('.g-room-strip');
    room.step = strip.clientWidth;
    if (cover.matches) strip.scrollTo({ left: at(room.now) * room.step, behavior: 'instant' });
    drop(at(room.now));
  };

  /* Рамка листа для видимого предложения: имя, номер, цена на кнопке, шкала. Вызывается прямо во время сдвига. */
  function face(all) {
    const r = reqOf(room.rid),
      i = at(room.now),
      o = all.find(x => x.id === room.now),
      name = nameOf(o, all.indexOf(o)),
      many = room.tape.length > 1,
      { pane } = room;
    for (const el of pane.querySelectorAll('.g-room-slide')) {
      const id = el.dataset.slide,
        near = Math.abs(at(id) - i) <= 1;
      el.classList.toggle('is-now', id === room.now);
      if (near || el.firstElementChild.nextElementSibling.dataset.sig) put(el.querySelector('.g-room-face'), faceMarkup(r, all, all.find(x => x.id === id)));
    }
    put($in('#gRoomSheetTitle'), h`${many ? h`<span class="sr-only">${name}, </span>${i + 1} из ${room.tape.length}` : name}`.toString());
    $in('[data-step="-1"]').disabled = i < 1;
    $in('[data-step="1"]').disabled = i >= room.tape.length - 1;
    const kept = room.kept === o.id,
      keep = $in('.g-room-keep');
    keep.setAttribute('aria-pressed', String(kept));
    keep.lastElementChild.textContent = kept ? 'Запомнено' : 'Запомнить';
    if (many) {
      const scale = $in('.g-room-scale');
      room.dots = dots(all);
      put(scale.firstElementChild, h`${room.dots.map((x, n) => h`<i class="${room.tape[n] === room.kept ? 'is-kept' : ''}" style="--x:${x.toFixed(4)}"></i>`)}`.toString());
      scale.querySelector('b').textContent = displayPrice(o);
      const attrs = { valuemax: room.tape.length, valuenow: i + 1, valuetext: `${displayPrice(o)}, ${name}, ${i + 1} из ${room.tape.length}` };
      for (const [k, v] of Object.entries(attrs)) scale.setAttribute('aria-' + k, v);
    }
    const foot = $in('.g-room-foot'),
      markup = footMarkup(r, o);
    if (foot.dataset.sig !== markup) {
      put(foot, markup);
      updateSavedSellerButtons();
      scheduleSavedSellerIds();
      updateAuctionControls(r.id);
    }
    if (foot.dataset.absenceOffer !== o.id) {
      foot.dataset.absenceOffer = o.id;
      foot.querySelector('[data-seller-absence-mark]')?.remove();
    }
    if (user) {
      void sellerAbsenceV164('face', foot, o.id);
      const lead=slideOf(o.id)?.querySelector('.g-room-lead');
      if (lead) {
        lead.dataset.absenceOffer=o.id;
        void sellerAbsenceV164('face', lead, o.id, false);
      }
    }
  }
  /* Остановились: переписка и прежняя карточка переезжают сюда. */
  function settle(all) {
    const id = room.now,
      o = all.find(x => x.id === id),
      { heavy } = room;
    room.open = id;
    room.goal = null;
    const slide = slideOf(id);
    for (const el of slide.parentNode.children) el.inert = el !== slide;
    if (heavy.parentNode !== slide) {
      const held = heavy.querySelector('.g-room-card > [data-offer-id]'),
        lost = heavy.contains(document.activeElement);
      if (held) list().append(held);
      slide.append(heavy);
      heavy.querySelector('form').dataset.offer = heavy.querySelector('.g-room-all').dataset.offer = id;
      heavy.querySelector('details').open = !!unavailable(o);
      const text = heavy.querySelector('textarea'), was = room;
      text.value = room.drafts.get(id) || '';
      if (!room.drafts.has(id)) // п. 776: недописанное сообщение переживает закрытие листа и окна
        gimmiDrafts.note.read('chat-offer-' + id).then(saved => {
          if (!saved || room !== was || room.open !== id || room.drafts.has(id)) return;
          room.drafts.set(id, saved);
          text.value = saved;
        });
      if (lost) $in('#gRoomSheetTitle').focus({ preventScroll: true });
      if (!room.msgs.has(id)) loadMsgs([id]).catch(e => C.report('room-msgs', 'room-v161', e));
      paintChat();
    }
    const card = list().querySelector(':scope > [data-offer-id="' + CSS.escape(id) + '"]');
    if (card) heavy.querySelector('.g-room-card').replaceChildren(card);
  }
  const allNow = () => offersOf(reqOf(room.rid));
  function look(i) {
    const id = room.tape[i];
    if (!id || id === room.now) return;
    room.now = id;
    face(allNow());
  }
  function go(i) {
    i = Math.max(0, Math.min(room.tape.length - 1, i));
    if (cover.matches) {
      room.goal = i;
      $in('.g-room-strip').scrollTo({ left: i * room.step, behavior: still() ? 'instant' : 'smooth' });
    } else {
      look(i);
      drop(i);
      settle(allNow());
      sync();
      room.pane.parentElement.scrollTop = 0; // новое предложение — с фото и шкалой, а не с середины
    }
  }
  const step = way => go((room.goal ?? at(room.now)) + way); // нажали несколько раз подряд — шаги складываются
  function onScroll() {
    const strip = $in('.g-room-strip');
    if (!room.open || !cover.matches || !strip) return;
    if (strip.clientWidth !== room.step) return void place(); // повернули экран — остаёмся на том же предложении
    const pos = strip.scrollLeft / room.step;
    drop(pos);
    look(Math.round(pos));
    clearTimeout(room.rest);
    room.rest = setTimeout(() => {
      if (!room?.open || room.drag || !box.contains(room.pane)) return; // окно могли сменить: нажали «Выбрать» сразу после сдвига
      room.goal = null;
      if (room.open !== room.now) {
        settle(allNow());
        sync();
      }
    }, 140);
  }
  /* По шкале можно вести пальцем: лента идёт следом. */
  function onScale(e) {
    const scale = e.target.closest?.('.g-room-scale');
    if (!scale) return;
    if (e.type === 'pointerdown') {
      room.drag = true;
      scale.setPointerCapture(e.pointerId);
    }
    if (!room.drag) return;
    const box = scale.getBoundingClientRect(),
      f = (e.clientX - box.left - 12) / (box.width - 24),
      x = room.dots;
    let i = x.findIndex(v => v >= f);
    if (i < 0) i = x.length - 1;
    const pos = i && f < x[i] ? i - 1 + (f - x[i - 1]) / (x[i] - x[i - 1]) : i,
      strip = $in('.g-room-strip');
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      room.drag = false;
      strip.style.scrollSnapType = '';
      go(Math.round(pos));
      onScroll(); // лента могла уже стоять на месте — события прокрутки тогда не будет
    } else if (cover.matches) {
      strip.style.scrollSnapType = 'none';
      strip.scrollLeft = pos * room.step;
    } else {
      look(Math.round(pos));
      drop(pos);
    }
  }
  /* Смахнуть вниз: за верх листа — всегда, за карточку — когда она прокручена к началу. */
  function onPull(e) {
    const sheet = $in('.g-room-sheet');
    if (!sheet || !cover.matches) return;
    const t = e.touches[0] || e.changedTouches[0];
    if (e.type === 'touchstart') {
      e.stopPropagation(); // смахивание всего окна (premium-v64) листа не касается
      const slide = e.target.closest('.g-room-slide');
      room.pull = e.touches.length > 1 || e.target.closest('.g-room-scale, textarea, .g-room-foot') || slide?.scrollTop > 0 ? null : { x: t.clientX, y: t.clientY, at: e.timeStamp, dy: 0 };
      return;
    }
    const pull = room.pull;
    if (!pull) return;
    const dy = t.clientY - pull.y,
      dx = Math.abs(t.clientX - pull.x);
    if (e.type === 'touchmove') {
      if (!pull.on) {
        if (Math.abs(dy) < 6 && dx < 6) return;
        if (dy <= 0 || dx > dy * 0.8 || !e.cancelable) return void (room.pull = null);
        pull.on = true;
      }
      e.preventDefault();
      pull.speed = (dy - pull.dy) / Math.max(1, e.timeStamp - pull.at);
      Object.assign(pull, { dy, at: e.timeStamp });
      sheet.style.transition = 'none';
      sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
      return;
    }
    room.pull = null;
    if (!pull.on) return;
    sheet.style.transition = '';
    if (e.type === 'touchend' && gimmiCore.flung(pull.dy, pull.speed, sheet.clientHeight)) {
      if (still()) return void close();
      sheet.style.transform = 'translateY(100%)';
      setTimeout(() => room?.open && close(), 180);
    } else sheet.style.transform = '';
  }

  function open(id, from) {
    const host = list();
    if (!host) return;
    const r = reqOf(room.rid),
      all = r ? offersOf(r) : [],
      o = all.find(x => x.id === id);
    if (!o) return;
    if (room.open && room.open !== id) close(false);
    room.open = room.now = id;
    room.from = from || null;
    room.tape = null;
    room.pane.innerHTML = h`<div class="g-room-veil" data-action="room-close" aria-hidden="true"></div><section class="g-room-sheet" id="gRoomSheet" role="region" aria-labelledby="gRoomSheetTitle">
      <header class="g-room-ph"><button type="button" class="g-room-step" data-action="room-step" data-step="-1" aria-label="Предыдущее предложение">${h.raw(uiIcon('left'))}</button><b id="gRoomSheetTitle" tabindex="-1"></b><button type="button" class="g-room-step" data-action="room-step" data-step="1" aria-label="Следующее предложение">${h.raw(uiIcon('right'))}</button>
      <button type="button" class="g-room-keep" data-action="room-keep" aria-pressed="false">${h.raw(uiIcon('bookmark'))}<span></span></button><button type="button" class="g-room-x" data-action="room-close" aria-label="Закрыть предложение">×</button></header>
      <div class="g-room-scale" role="slider" tabindex="0" aria-label="Предложения по цене" aria-valuemin="1"><span class="g-room-dots"></span><b aria-hidden="true"></b></div>
      <div class="g-room-strip"></div><footer class="g-room-foot"></footer></section>`.toString();
    room.heavy = heavyNode();
    box.classList.add('g-room-open');
    tape(all);
    face(all);
    settle(all);
    place();
    $in('.g-room-strip').addEventListener('scroll', onScroll, { passive: true });
    sync();
    // Фокус — на заголовок листа: фокус на всём листе заставлял окно прокручиваться (viewportComfortV54).
    $in('#gRoomSheetTitle').focus({ preventScroll: true });
  }

  /* На телефоне лист лежит поверх желания: пока он открыт, всё под ним выключено, а сам он — окно (новый аудит, п. 444).
     Рядом со списком (от 1180 px) ничего не выключаем. Зовём при открытии, закрытии, перерисовке и смене ширины. */
  const under = new Set();
  function guard() {
    const on = !!room?.open && cover.matches,
      below = new Set();
    for (let el = on && room.pane; el && el !== box; el = el.parentElement)
      for (const other of el.parentElement?.children || []) if (other !== el) below.add(other);
    for (const el of under) if (!below.has(el) && under.delete(el)) el.inert = false;
    for (const el of below)
      if (!el.inert) {
        el.inert = true;
        under.add(el);
      }
    const sheet = room?.open && $in('.g-room-sheet');
    if (!sheet) return;
    sheet.setAttribute('role', on ? 'dialog' : 'region');
    sheet.toggleAttribute('aria-modal', on);
    if (on) sheet.setAttribute('aria-modal', 'true');
  }

  function close(focusBack = true) {
    if (!room || !room.open) return;
    const id = room.now || room.open,
      host = list(),
      card = room.pane.querySelector('.g-room-card > [data-offer-id]');
    if (card && host) host.append(card);
    clearTimeout(room.rest);
    room.open = room.now = room.drag = room.pull = null;
    room.pane.replaceChildren();
    box.classList.remove('g-room-open');
    guard();
    sync();
    if (focusBack && room)
      (room[room.view === 'cmp' ? 'cmp' : 'rows'].querySelector('[data-offer="' + CSS.escape(id) + '"]') || room.from)?.focus?.({ preventScroll: true });
  }

  /* Заголовок возвращается на своё место перед списком, пока окно ещё то же. */
  const unhead = () => room.head && room.bar.contains(room.head) && room.list.isConnected && room.list.before(room.head);
  function teardown() {
    if (!room) return;
    unhead();
    room.observer?.disconnect();
    if (room.raf) cancelAnimationFrame(room.raf);
    if (room.open) close(false);
    if (!room) return; // закрытие листа само разобрало комнату
    room.wrap?.remove();
    room.nav?.remove();
    room.pane?.remove();
    box.classList.remove('g-room', 'g-room-open');
    room = null;
  }

  function setup(request) {
    const host = box.querySelector('#requestOffers'),
      side = box.querySelector('.wish-side-v157'),
      main = box.querySelector('.wish-main-v157');
    if (!host || !side || !main) {
      teardown();
      return;
    }
    const same = room && room.rid === request.id && room.account === me();
    const keep = same
      ? {
          baseline: room.baseline,
          estimateHours: room.estimateHours,
          estimateTouched: room.estimateTouched,
          msgs: room.msgs,
          msgsReady: room.msgsReady,
          photos: room.photos,
          drafts: room.drafts,
          whole: room.whole,
          kept: room.kept,
          by: room.by,
          view: room.view,
          open: room.open,
          at: room.at
        }
      : null;
    if (room) {
      room.observer?.disconnect();
      unhead();
      room.wrap?.remove();
      room.nav?.remove();
      room.pane?.remove();
      room.open = null;
      guard();
    }
    const view = remember() === 'cmp' ? 'cmp' : 'feed';
    room = {
      rid: request.id,
      account: me(),
      list: host,
      open: null,
      raf: 0,
      view: keep?.view || view,
      baseline: keep ? keep.baseline : snapshot(request),
      estimateHours: keep?.estimateHours || 4,
      estimateTouched: !!keep?.estimateTouched,
      msgs: keep?.msgs || new Map(),
      msgsReady: !!keep?.msgsReady,
      photos: keep?.photos || new Map(),
      drafts: keep?.drafts || new Map(),
      whole: keep?.whole || new Set(),
      kept: keep?.kept || null,
      by: keep?.by || 'sum',
      at: keep?.at || 0
    };
    room.wrap = document.createElement('div');
    room.wrap.className = 'g-room-wrap';
    room.bar = document.createElement('div');
    room.bar.className = 'g-room-bar';
    /* UX-006: заголовок списка и выбор вида — одна строка; сам заголовок прежний, на него ставит фокус clarity-v121. */
    room.head = host.parentElement.querySelector(':scope > h2');
    room.seg = document.createElement('div');
    room.bar.append(...[room.head, room.seg].filter(Boolean));
    room.order = document.createElement('div');
    room.order.className = 'g-room-sub';
    room.seen = document.createElement('div');
    room.seen.setAttribute('role','status');
    room.rows = document.createElement('div');
    room.rows.className = 'g-room-list';
    room.cmp = document.createElement('div');
    room.cmp.className = 'g-room-cmp';
    room.estimate = document.createElement('div');

    room.wrap.append(room.bar, room.order, room.seen, room.rows, room.estimate, room.cmp);
    room.estimate.addEventListener('input', e => { if (e.target.matches('input[type=range]')) { room.estimateTouched = true; room.estimateHours = SCALE[Number(e.target.value)]; sync(); } });
    host.after(room.wrap);
    room.pane = document.createElement('div');
    room.pane.className = 'g-room-pane';
    side.append(room.pane);
    room.pane.addEventListener('submit', send);
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) room.pane.addEventListener(type, onScale);
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) room.pane.addEventListener(type, onPull, { passive: type !== 'touchmove' });
    room.pane.addEventListener('input', e => {
      if (e.target.id !== 'gRoomText') return;
      room.drafts.set(room.open, e.target.value);
      gimmiDrafts.note.write('chat-offer-' + room.open, e.target.value);
    });
    room.nav = document.createElement('nav');
    room.nav.className = 'g-room-nav';
    room.nav.setAttribute('aria-label', 'Мои желания');
    main.prepend(room.nav);
    box.classList.add('g-room');
    // Прежний код перерисовывает список предложений (сортировка, рейтинги, обновление) и дорисовывает значки доверия —
    // следим только за этим узлом.
    room.observer = new MutationObserver(later);
    room.observer.observe(host, { childList: true, subtree: true });
    sync();
    // Окно перерисовали (обновление данных) — открытый продавец и недописанное сообщение остаются.
    if (keep?.open && offersOf(request).some(o => o.id === keep.open)) open(keep.open);
    fresh();
  }
  /* Последние сообщения — одним запросом на все предложения желания, не чаще раза в 15 секунд. */
  function fresh(force) {
    if (!room || (!force && Date.now() - room.at < 15000)) return;
    room.at = Date.now();
    const r = reqOf(room.rid);
    loadMsgs(r ? offersOf(r).map(o => o.id) : []).catch(e => C.report('room-msgs', 'room-v161', e));
  }

  async function send(e) {
    const form = e.target.closest?.('.g-room-send');
    if (!form) return;
    e.preventDefault();
    const input = form.elements.body,
      body = input.value.trim(),
      id = form.dataset.offer,
      btn = form.querySelector('[type=submit]');
    if (!body) {
      input.focus();
      return;
    }
    if (typeof approveMessageText === 'function' && !approveMessageText(body)) return;
    if (typeof comfortRpcV54 !== 'function') {
      if (typeof openChat === 'function') openChat(id);
      return;
    }
    btn.disabled = true;
    const mark = gimmiChat.mark('offer', id, body),
      before = new Set(room.msgs.get(id)?.map(m => m.id));
    const sent = () => {
      mark.done();
      gimmiDrafts.note.write('chat-offer-' + id, '');
      if (!room) return;
      room.drafts.delete(id);
      if (room.open === id) input.value = '';
    };
    const reread = () => room && loadMsgs([id]).catch(e => C.report('room-msgs', 'room-v161', e)); // переписка не перечиталась — сообщение всё равно ушло
    try {
      await comfortRpcV54('send', { kind: 'offer', context_id: id, body, reply_id: null, token: mark.token });
      sent();
      await reread();
    } catch (err) {
      C.report('room-send', 'room-v161', err);
      /* Ответ мог потеряться по дороге, а сообщение — дойти: смотрим в переписку, прежде чем говорить «не отправлено». */
      if (!err.code) await reread();
      if (!err.code && room?.msgs.get(id)?.some(m => m.sender_id === me() && m.body === body && !before.has(m.id))) return sent();
      toast(err.code ? 'Сообщение не отправлено: ' + C.humanError(err) : 'Сервер не ответил. Нажми «Отправить» ещё раз — дважды сообщение не уйдёт.');
    } finally {
      btn.disabled = false;
    }
  }

  C.actions.on('room-open', el => {
    if (room) {
      if (room.open === el.dataset.offer && el.classList.contains('g-room-row')) close();
      else open(el.dataset.offer, el);
    }
  });
  C.actions.on('room-close', () => close());
  C.actions.on('room-view', el => {
    if (!room || el.disabled) return;
    room.view = el.dataset.view === 'cmp' ? 'cmp' : 'feed';
    remember(room.view);
    sync();
  });
  C.actions.on('room-order', el => {
    const r = room && reqOf(room.rid);
    if (!r) return;
    const best = el.value in TAGS;
    priorities149.set(prioKey(r), best ? el.value : '');
    if (best) drawDetailedRequestOffers(r.id, list());
    else sortDetailedRequestOffers(r.id, el.value);
    sync();
  });
  C.actions.on('room-detail-cmp', () => {
    if (!room || typeof comparisonOfferIds === 'undefined' || typeof openOfferComparison !== 'function') return;
    const r = reqOf(room.rid),
      all = r ? offersOf(r) : [];
    const picked = [...comparisonOfferIds].filter(id => all.some(o => o.id === id));
    if (picked.length < 2) {
      comparisonOfferIds.clear();
      all.slice(0, 3).forEach(o => comparisonOfferIds.add(o.id));
    }
    openOfferComparison();
  });
  C.actions.on('room-by', el => {
    if (!room) return;
    room.by = el.dataset.by;
    sync();
    room.cmp.querySelector('[data-by="' + room.by + '"]')?.focus({ preventScroll: true });
  });
  C.actions.on('room-ask-all', el => room && askAll(el));
  C.actions.on('room-ask-hours', el => room && askAll(el,HOURS));
  C.actions.on('room-estimate', el => { if (room) { room.estimateTouched = true; room.estimateHours = SCALE.find(x => x >= inScale(el.dataset.hours ? Number(el.dataset.hours) : room.estimateHours+Number(el.dataset.step))); sync(); } });
  C.actions.on('room-select', el => {
    if (typeof selectOffer === 'function') selectOffer(el.dataset.offer);
  });
  C.actions.on('room-chat', el => {
    if (typeof openChat !== 'function') return;
    const id = el.dataset.offer, text = room?.drafts.get(id) || '';
    void Promise.resolve(openChat(id)).then(() => { // п. 776: текст из листа — в поле переписки
      const field = text && document.querySelector(`.overlay.show form[data-recover="chat-offer-${CSS.escape(id)}"]`)?.elements.body;
      if (!field || field.value) return;
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      growChatTextV54(field);
    });
  });
  /* п. 776: системный «назад» закрывает только лист, желание под ним остаётся (route-v164.js узнаёт, что шаг потрачен). */
  C.hooks.on('back:layer', ctx => {
    if (ctx.taken || !room?.open || !cover.matches || !room.pane.isConnected || !box.closest('.overlay.show')) return;
    ctx.taken = true;
    close();
  }, { module: 'room-v161' });
  C.actions.on('room-step', el => room?.open && step(Number(el.dataset.step)));
  C.actions.on('room-keep', () => {
    if (!room?.open) return;
    room.kept = room.kept === room.now ? null : room.now;
    sync();
  });
  C.actions.on('room-seller', el => showSeller(el.dataset.seller));
  C.actions.on('room-back', el => restoreOfferV55(el.dataset.offer, el));
  C.actions.on('room-ask', el => clarifyOffer(el.dataset.offer));
  C.actions.on('room-write', () => {
    const text = room?.pane.querySelector('textarea');
    text?.scrollIntoView({ block: 'center' });
    text?.focus({ preventScroll: true });
  });
  C.actions.on('room-whole', el => {
    room?.whole.add(el.dataset.offer);
    sync();
  });
  C.actions.on('room-wish', el => {
    if (room && el.dataset.id !== room.rid && typeof showRequest === 'function') showRequest(el.dataset.id);
  });

  cover.addEventListener('change', () => {
    if (!room?.open) return;
    room.now = room.open;
    face(allNow());
    place();
    guard();
  });
  narrow.addEventListener('change', () => {
    if (!room) return;
    room.cmp.replaceChildren(); // таблица и список с полосами меняются местами
    delete room.cmp.dataset.sig;
    later();
  });
  // Стрелки влево и вправо листают предложения (не в поле ответа); Escape закрывает сначала лист, потом — окно.
  document.addEventListener(
    'keydown',
    e => {
      if (!room?.open || !box.contains(room.pane)) return;
      const way = { ArrowLeft: -1, ArrowRight: 1, ...(e.target.closest?.('.g-room-scale') && { ArrowDown: -1, ArrowUp: 1, Home: -999, End: 999 }) }[e.key];
      if (way && room.pane.contains(e.target) && !e.altKey && !e.ctrlKey && !e.metaKey && !e.target.closest('input, textarea, select')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        step(way);
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    },
    true
  );

  /* Своё желание без предложений в момент показа (например, окно перерисовали посреди обновления, когда список
     предложений ещё пуст) — запоминаем его и собираем «комнату», когда после обновления предложения появятся. */
  let waiting = null;
  const shown = ({ request } = {}) => {
    try {
      const mine = !!request && !!me() && request.buyer_id === me();
      waiting = mine ? request.id : null;
      if (mine && offersOf(request).length && !dealOf(request.id)) setup(request);
      else teardown();
    } catch (e) {
      C.report('room-setup', 'room-v161', e);
    }
  };
  C.hooks.on('request:shown', shown);
  C.hooks.on('refresh:done', () => {
    try {
      if (room && list()) {
        later();
        fresh();
        return;
      }
      const r = waiting && reqOf(waiting);
      if (r && box.querySelector('#requestOffers')?.dataset.requestId === r.id && offersOf(r).length && !dealOf(r.id))
        setup(r);
    } catch (e) {
      C.report('room-refresh', 'room-v161', e);
    }
  });
  // Новый аудит, п. 588: продавец стал недоступен или вернулся — список и лист продавца перерисовываются.
  document.addEventListener('gimmi:states', later);
  C.hooks.on('availability:loaded', later);
  C.hooks.on('modal:closed', () => {
    waiting = null;
    teardown();
  });
  C.hooks.on('navigate:before', () => {
    waiting = null;
    teardown();
  });

  C.style(
    'room-v161',
    `
  /* Прежние большие карточки в списке спрятаны: открытая карточка переезжает в лист продавца. */
  .g-room #requestOffers > .detailed-offer,
  .g-room #requestOffers > .choice149,
  .g-room #requestOffers > label.fieldlabel,
  .g-room #requestOffers > #compareOffersButton,
  .g-room #requestOffers > #compareOffersButton + .disabled-note-v54,
  .g-room #requestOffers > p.small.muted:has(+ #compareOffersButton) { display: none; }

  .g-room-nav, .g-room-pane { display: none; }

  /* Закреплённая полоса: «Лента · Сравнить» и выбранный продавец. */
  .g-room-bar { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; padding: 4px 0; background: var(--g-milk); }
  .g-room-bar > h2 { margin: 0; font-size: var(--fs-18); scroll-margin-top: 24px; }
  .g-room-sub { display: flex; align-items: center; justify-content: space-between; gap: 0 12px; }
  .g-room-sub:has(> .g-room-hint:only-child:empty) { display: none; }
  .g-room-seg { display: inline-flex; gap: 4px; padding: 4px; border-radius: var(--g-radius-pill,999px); background: var(--g-mist); }
  .g-room-seg-b { min-height: 44px; padding: 0 16px; border: 0; border-radius: var(--g-radius-pill,999px); background: transparent; color: var(--g-muted); font: inherit; font-size: var(--fs-14); font-weight: 600; cursor: pointer; }
  .g-room-seg-b[aria-pressed="true"] { background: var(--g-tab-on, var(--g-paper)); color: var(--g-tab-on-ink, var(--g-ink)); box-shadow: var(--g-shadow-1); }
  .g-room-seg-b:disabled { cursor: default; opacity: .5; }
  /* Один выбор «Порядок» вместо двух: сортировка и «сначала лучшие» (новый аудит, п. 453). */
  .g-room-order { display: flex; align-items: center; gap: 4px; margin: 0; font-size: var(--fs-14); color: var(--g-muted); min-width: 0; }
  .g-room-order .field { width: auto; max-width: 100%; min-width: 0; min-height: 44px; margin: 0; padding-block: 0; padding-left: 4px; border-color: transparent; background-color: transparent; font-size: var(--fs-14); font-weight: 600; text-overflow: ellipsis; field-sizing: content; }
  .g-room-hint { flex: none; margin: 0; font-size: var(--fs-13, 13px); color: var(--g-muted); }

  /* Строки предложений: фото, вещь и условия, продавец; справа — цена и доставка. */
  .g-room-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .g-room-row { width: 100%; display: grid; grid-template: auto 1fr / 72px minmax(0, 1fr) auto; gap: 2px 12px; align-items: start;
    min-height: 96px; padding: 12px; border: 1px solid var(--g-line); border-radius: var(--g-radius-md,14px); background: var(--g-paper); color: var(--g-ink); font: inherit; text-align: left; cursor: pointer; transition: border-color var(--motion-base) ease, background-color var(--motion-base) ease; }
  @media(hover:hover){.g-room-row:hover{ border-color: var(--g-sage); }}
  .g-room-row[aria-expanded="true"] { border-color: var(--g-green); background: var(--g-soft); }
  .g-room-row.is-off > * { opacity: .6; }
  .g-room-rows > li { position: relative; }
  .g-room-back { min-height: 44px; }
  .g-room-row + .g-room-back { position: absolute; right: 8px; bottom: 6px; }
  .g-room-row:has(+ .g-room-back) .g-room-tags { min-height: 32px; align-items: center; }
  .g-room-pic { width: 72px; height: 72px; grid-row: 1 / span 2; display: grid; place-items: center; overflow: hidden; border-radius: var(--g-radius-sm,10px); background: var(--g-moss); color: var(--g-sage); }
  .g-room-pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .g-room-pic svg { width: 32px; height: 32px; }
  .g-room-ava { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; background: var(--g-moss); color: var(--g-green-deep); font-size: var(--fs-16); font-weight: 750; }
  .g-room-who { grid-column: 2 / -1; display: grid; gap: 2px; min-width: 0; }
  .g-room-item { font-size: var(--fs-16); font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .g-room-terms, .g-room-seller, .g-room-last { font-size: var(--fs-14); color: var(--g-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .g-room-seller svg, .g-room-line > b > svg { width: 14px; height: 14px; margin-right: 4px; vertical-align: -2px; color: var(--g-green); fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .g-room-last { color: var(--g-ink); font-weight: 600; }
  .g-room-last::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 50%; background: var(--g-turn); }
  .g-room-price { display: grid; justify-items: end; gap: 2px; text-align: right; }
  .g-room-price b { font-size: var(--fs-16); font-weight: 750; line-height: 1.3; white-space: nowrap; }
  .g-room-ship { white-space: nowrap; font-size: var(--fs-13, 13px); color: var(--g-muted); }
  .g-room-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
  .g-room-tag { padding: 2px 8px; border-radius: var(--g-radius-pill,999px); background: var(--g-moss); color: var(--g-green-deep); font-size: var(--fs-13, 13px); font-weight: 600; white-space: normal; }
  @media (max-width: 359.98px) {
    .g-room-pick { font-size: var(--fs-14); }
    .g-room-keep > span:last-child { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .g-room-row { grid-template: auto auto 1fr / 56px minmax(0, 1fr); }
    .g-room-pic { width: 56px; height: 56px; grid-row: 1 / span 3; }
    .g-room-price { grid-column: 2; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; text-align: left; }
  }

  /* Сравнение на месте. */
  .g-room-estimate-presets { display: flex; flex-wrap: wrap; gap: var(--g-space-2); margin: var(--g-space-2) 0; }
  .g-room-estimate-controls { flex-wrap: wrap; }
  .g-room-estimate-controls input { flex: 1 1 100%; width: 100%; min-width: 0; min-height: 44px; accent-color: var(--g-green); }
  [data-estimate-ask]:not(:empty) { margin-top: var(--g-space-3); }
  .g-room-cmp { display: none; }
  .g-room-wrap[data-view="cmp"] .g-room-list { display: none; }
  .g-room-wrap[data-view="cmp"] .g-room-cmp { display: grid; gap: 12px; }
  .g-room-scroll { overflow-x: auto; border: 1px solid var(--g-line); border-radius: var(--g-radius-md,14px); background: var(--g-paper); }
  .g-room-table { width: 100%; border-collapse: collapse; font-size: var(--fs-14); }
  .g-room-table th, .g-room-table td { padding: 8px 12px; border-bottom: 1px solid var(--g-line); text-align: left; vertical-align: top; min-width: 120px; }
  .g-room-table tbody tr:last-child > * { border-bottom: 0; }
  .g-room-table tbody th { position: sticky; left: 0; min-width: 96px; background: var(--g-paper); color: var(--g-muted); font-weight: 600; }
  .g-room-table td.is-best { background: var(--g-soft); color: var(--g-green-deep); font-weight: 750; }
  .g-room-colb { padding: 0; border: 0; background: none; color: var(--g-green); font: inherit; font-weight: 750; text-align: left; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .g-room-note { margin: 0; font-size: var(--fs-13, 13px); color: var(--g-muted); }
  .g-room-cmp > .g-room-seg { display: flex; }
  .g-room-cmp > .g-room-seg > * { flex: 1 1 auto; padding-inline: 8px; }
  .g-room-line { position: relative; display: grid; grid-template: auto auto 6px / 40px minmax(0, 1fr) auto; gap: 2px 12px; align-items: baseline; width: 100%; min-height: 64px; padding: 8px 0; border: 0; border-bottom: 1px solid var(--g-line);
    background: none; color: var(--g-ink); font: inherit; text-align: left; cursor: pointer; }
  .g-room-line > .g-room-pic { grid-row: 1 / span 3; align-self: center; width: 40px; height: 40px; }
  .g-room-line > b { font-size: var(--fs-14); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .g-room-line > small { grid-column: 2 / 4; grid-row: 2; min-width: 0; overflow-wrap: anywhere; white-space: normal; font-size: var(--fs-13, 13px); color: var(--g-muted); }
  .g-room-val { font-size: var(--fs-16); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .g-room-fill { grid-column: 2 / 4; align-self: center; height: 6px; border-radius: var(--g-radius-pill,999px); overflow: hidden; background: var(--g-mist); }
  .g-room-fill::before { content: ""; display: block; width: max(4%, calc(100% * var(--part))); height: 100%; border-radius: var(--g-radius-pill,999px); background: var(--g-sage); }
  .g-room-fill[style$=":0.000"]::before { width: 0; }
  .g-room-line.is-over > .g-room-fill::before { background: var(--g-turn); }
  .g-room-line.is-best > .g-room-fill::before { background: var(--g-green); }
  .g-room-line.is-best > .g-room-val { font-weight: 750; color: var(--g-green); }
  .g-room-line.is-dim > .g-room-val { font-size: var(--fs-14); font-weight: 400; color: var(--g-muted); }
  .g-room-asks { display: grid; gap: 8px; }
  @media (max-width: 900px) { .g-room-wrap[data-view="cmp"] .g-room-order { display: none; } }

  /* Лист продавца. */
  .g-room-sheet { display: flex; flex-direction: column; background: var(--g-milk); outline: none; }
  .g-room-ph { display: flex; align-items: center; gap: 8px; min-height: 56px; padding: 4px 8px 4px 16px; border: 0; background: var(--g-milk); }
  #gRoomSheetTitle { flex: 1 1 auto; min-width: 0; font-size: var(--fs-16); font-weight: 750; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .g-room-sheet:not(.is-tape) :is(.g-room-step, .g-room-keep, .g-room-scale) { display: none; }
  .is-tape #gRoomSheetTitle { flex: 0 0 auto; min-width: 56px; text-align: center; font-variant-numeric: tabular-nums; }
  .g-room-step { width: 44px; height: 44px; flex: none; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--g-ink); cursor: pointer; }
  .g-room-step:disabled { opacity: .3; cursor: default; }
  .is-tape .g-room-ph { gap: 0; padding-left: 4px; }
  .g-room-keep { min-height: 44px; margin: 0 8px 0 auto; display: flex; align-items: center; gap: 4px; padding: 0 12px; border: 0; border-radius: var(--g-radius-pill,999px); background: var(--g-mist); color: var(--g-ink); font: inherit; font-size: var(--fs-14); font-weight: 600; cursor: pointer; }
  .g-room-keep[aria-pressed="true"] { background: color-mix(in srgb, var(--g-turn) 18%, var(--g-surface)); }
  .g-room-keep[aria-pressed="true"] svg { fill: currentColor; }
  /* Шкала цен: точка — предложение, капля с ценой едет вслед за лентой. */
  .g-room-scale { position: relative; flex: none; height: 52px; margin: 0 16px; touch-action: none; cursor: pointer; user-select: none; }
  .g-room-scale::before { content: ""; position: absolute; left: 12px; right: 12px; bottom: 15px; height: 2px; background: var(--g-line-strong, var(--g-sage)); }
  .g-room-dots i, .g-room-scale::after { position: absolute; bottom: 10px; left: calc(12px + (100% - 24px) * var(--x)); width: 12px; height: 12px; margin-left: -6px; border: 2px solid var(--g-sage); border-radius: 50%; background: var(--g-milk); }
  .g-room-dots i.is-kept { border-color: var(--g-turn); background: var(--g-turn); }
  .g-room-scale::after { content: ""; --x: var(--at, 0); box-sizing: border-box; bottom: 5px; width: 22px; height: 22px; margin-left: -11px; border: 3px solid var(--g-milk); background: var(--g-green); box-shadow: 0 0 0 2px var(--g-green); }
  .g-room-scale > b { position: absolute; top: 0; left: calc((100% - 88px) * var(--at, 0)); width: 88px;
    padding: 2px 0; border-radius: var(--g-radius-pill,999px); background: var(--g-green); color: var(--g-paper); font-size: var(--fs-13, 13px); font-weight: 750; text-align: center; white-space: nowrap; }
  .g-room-diff { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 0; padding: 0; list-style: none; font-size: var(--fs-14); color: var(--g-ink); }
  .g-room-diff > li, p.g-room-diff { padding: 2px 8px; border-radius: var(--g-radius-pill,999px); background: color-mix(in srgb, var(--g-turn) 14%, transparent); }
  p.g-room-diff { justify-self: start; }
  .g-room-diff > .is-good { background: var(--g-moss); color: var(--g-green-deep); }
  .g-room-pt { display: grid; min-width: 0; }
  .g-room-pt b { font-size: var(--fs-16); font-weight: 750; overflow-wrap: anywhere; }
  .g-room-pt span { font-size: var(--fs-14); color: var(--g-muted); }
  .g-room-by svg { flex: none; width: 16px; height: 16px; margin-left: 4px; vertical-align: -2px; color: var(--g-green); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .g-room-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: var(--g-mist); color: var(--g-ink); font-size: var(--fs-22); line-height: 1; cursor: pointer; }
  /* Предложение: фото во всю ширину, под ним — вещь, цена и условия. */
  .g-room-media { display: flex; gap: 2px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; background: var(--g-moss); }
  .g-room-media::-webkit-scrollbar { display: none; }
  .g-room-media a { flex: 0 0 100%; scroll-snap-align: start; display: block; }
  .g-room-media a:not(:only-child) { flex-basis: 90%; }
  .g-room-media img { display: block; width: 100%; height: clamp(180px, 30vh, 300px); object-fit: cover; }
  .g-room-media.is-art { justify-content: center; align-items: center; gap: 8px; min-height: 72px; color: var(--g-muted); font-size: var(--fs-14); }
  .g-room-media.is-art svg { width: 32px; height: 32px; color: var(--g-sage); }
  .g-room-in, .g-room-heavy { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px; }
  .g-room-heavy { padding-top: 0; }
  .g-room-lead { display: grid; gap: 4px; }
  .g-room-name { margin: 0; font-size: var(--fs-18); font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .g-room-cost { margin: 0; font-size: var(--fs-28); font-weight: 750; line-height: 1.2; white-space: nowrap; }
  .g-room-note { margin: 0; font-size: var(--fs-14); color: var(--g-muted); }
  .g-room-note:empty { display: none; }
  .g-room-off { margin: 0; padding: 12px; border-radius: var(--g-radius-md,14px); background: var(--g-warn-bg); color: var(--g-ink); font-size: var(--fs-14); }
  .g-room-ask { margin: 0; font-size: var(--fs-14); color: var(--g-muted); }
  .g-room-facts { display: flex; margin: 0; padding: 12px 0; border-block: 1px solid var(--g-line); }
  .g-room-facts > div { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column-reverse; justify-content: flex-end; padding: 0 8px; border-left: 1px solid var(--g-line); }
  .g-room-facts > div:first-child { padding-left: 0; border-left: 0; }
  .g-room-facts dt { font-size: var(--fs-13, 13px); color: var(--g-muted); overflow-wrap: anywhere; }
  .g-room-facts dd { margin: 0; font-size: var(--fs-14); font-weight: 600; overflow-wrap: anywhere; }
  .g-room-by { width: 100%; display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 0; border: 0; background: none; color: var(--g-ink); font: inherit; text-align: left; cursor: pointer; }
  .g-room-prose { margin: 0; font-size: var(--fs-16); line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
  .g-room-prose.is-short { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .g-room-whole { justify-self: start; margin-top: -8px; }
  .g-room-more { border-top: 1px solid var(--g-line); }
  .g-room-more > summary { min-height: 48px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: var(--fs-16); font-weight: 600; cursor: pointer; list-style: none; }
  .g-room-more > summary::-webkit-details-marker { display: none; }
  .g-room-more > summary::after { content: ""; flex: none; width: 8px; height: 8px; margin-right: 8px; border: solid var(--g-muted); border-width: 0 2px 2px 0; transform: rotate(45deg); }
  .g-room-more[open] > summary::after { transform: rotate(-135deg); }
  .g-room-card > .detailed-offer { margin: 0; }
  /* То, что лист уже показал выше, в прежней карточке не повторяем; «Выбрать» и «Написать» — внизу листа. */
  .g-room-card .card-primary-v34, .g-room-card [data-upd-v124], .g-room-card .photo-grid, .g-room-card .offer-quick-v51 [data-saved-seller] { display: none; }
  .g-room-card .offer-brief-v59 { grid-template-columns: minmax(0, 1fr); }
  #gRoomSheetTitle:focus { outline: none; }
  #gRoomSheetTitle:focus-visible { outline: 2px solid var(--g-green); outline-offset: 2px; }
  .g-room-chat { display: grid; gap: 8px; }
  .g-room-msgs { display: grid; gap: 8px; }
  .g-room-msg { justify-self: start; max-width: 85%; margin: 0; padding: 8px 12px; border-radius: var(--g-radius-md,14px) var(--g-radius-md,14px) var(--g-radius-md,14px) 4px; background: var(--g-mist); color: var(--g-ink); font-size: var(--fs-14); overflow-wrap: anywhere; white-space: pre-wrap; }
  .g-room-msg.is-me { justify-self: end; border-radius: var(--g-radius-md,14px) var(--g-radius-md,14px) 4px var(--g-radius-md,14px); background: var(--g-green); color: var(--g-paper); }
  .g-room-msg time { display: block; margin-top: 2px; font-size: var(--fs-13, 13px); opacity: .75; }
  .g-room-empty { margin: 0; font-size: var(--fs-14); color: var(--g-muted); }
  .g-room-send { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: end; }
  .g-room-send textarea { min-height: var(--g-h-m); max-height: 160px; padding: 10px 12px; border: 1px solid var(--g-line-warm); border-radius: var(--g-radius-md,14px); background: var(--g-paper); color: var(--g-ink); font: inherit; font-size: var(--fs-16); resize: vertical; }
  .g-room-all { justify-self: start; }
  .g-room-foot { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--g-line); background: var(--g-milk); }
  .g-room-foot:has(>[data-seller-absence-mark],>.is-shut) { flex-wrap: wrap; }
  .g-room-foot > :is([data-seller-absence-mark],.is-shut) { flex: 1 0 100%; margin: 0; }
  .g-room-foot > .is-shut { order: -1; }
  .g-room-foot > .is-shut + .g-btn { flex: 1; }
  .g-room-foot > .card-icon-v45 { flex: none; width: 48px; height: 48px; }
  .g-room-pick { flex: 1 1 auto; min-width: 0; padding-inline: 8px; }

  /* Телефон и планшет: лист снизу поверх окна. */
  @media (max-width: 1179.98px) {
    .modal.wish-2col-v157.g-room-open { overflow: hidden; }
    .modal.wish-2col-v157.g-room-open .g-room-pane { display: block; position: fixed; inset: 0; z-index: 40; }
    .g-room-veil { position: absolute; inset: 0; background: rgba(27, 34, 29, .42); }
    .g-room-sheet { position: absolute; left: 0; right: 0; bottom: 0; max-height: 88%; margin: 0 auto; max-width: 640px; border-radius: var(--g-radius-lg,20px) var(--g-radius-lg,20px) 0 0; box-shadow: var(--g-shadow-3); --rise:40%;--rise-from:1;animation: g-rise .28s cubic-bezier(.2, .8, .2, 1); transition: transform .18s ease-out; }
    .g-room-sheet.is-tape { height: 88%; }
    .g-room-ph::before { content: ""; position: absolute; top: 6px; left: 50%; width: 40px; height: 4px; margin-left: -20px; border-radius: 4px; background: var(--g-sage-soft); }
    .g-room-ph { padding-top: 12px; }
    .g-room-strip { flex: 1 1 auto; min-height: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
    .g-room-strip::-webkit-scrollbar { display: none; }
    .g-room-slide { flex: 0 0 100%; min-width: 0; overflow-y: auto; overscroll-behavior-y: contain; scroll-snap-align: start; scroll-snap-stop: always; }
    /* Первые 24 px слева — для жеста «назад» телефона: ленту отсюда не сдвинуть, прокрутка вниз работает. */
    .g-room-edge { position: sticky; top: 0; z-index: 1; float: left; width: 24px; height: 100%; margin-right: -24px; touch-action: pan-y; }
    .g-room-foot { padding-bottom: max(12px, env(safe-area-inset-bottom)); }
    .modal.wish-owner-v158 .wish-main-v157 > .g-room-nav { display: none; }
  }

  /* Компьютер: три панели — мои желания · предложения · продавец и переписка. */
  @media (min-width: 1180px) {
    .modal.wish-2col-v157.g-room { width: min(1440px, 96vw); }
    .modal.wish-2col-v157.g-room > .wish-main-v157 { display: grid; grid-template-columns: 200px minmax(0, 1fr); column-gap: 24px; align-items: start; }
    .modal.wish-2col-v157.g-room > .wish-main-v157 > * { grid-column: 2; }
    .modal.wish-2col-v157.g-room > .wish-main-v157 > .g-room-nav { display: block; grid-column: 1; grid-row: 1 / span 8; position: sticky; top: 0; max-height: calc(100vh - 140px); overflow-y: auto; padding-right: 8px; border-right: 1px solid var(--g-line); }
    .modal.wish-2col-v157.g-room-open > .wish-side-v157 > :not(.g-room-pane) { display: none; }
    .modal.wish-2col-v157.g-room-open .g-room-pane { display: block; }
    /* Низ листа («Выбрать») виден и тогда, когда окно не прокручено: над колонкой — шапка окна. */
    .modal.wish-2col-v157.g-room-open > .wish-side-v157 { max-height: calc(100vh - 220px); padding: 0; }
    .g-room-veil, .g-room-edge, .g-room-slide:not(.is-now) { display: none; }
    .g-room-sheet { border: 1px solid var(--g-line); border-radius: var(--g-radius-lg,20px); overflow: clip; }
    .g-room-ph { position: sticky; top: 0; z-index: 2; }
    .g-room-foot { position: sticky; bottom: 0; z-index: 2; }
  }
  .g-room-navh { margin: 4px 0 8px; font-size: var(--fs-14); font-weight: 750; color: var(--g-muted); }
  .g-room-nav ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .g-room-wish { width: 100%; display: grid; gap: 2px; padding: 8px 12px; border: 0; border-radius: var(--g-radius-sm,10px); background: transparent; color: var(--g-ink); font: inherit; text-align: left; cursor: pointer; }
  @media(hover:hover){.g-room-wish:hover{ background: var(--g-mist); }}
  .g-room-wish[aria-current="page"] { background: var(--g-soft); box-shadow: inset 3px 0 0 var(--g-green); }
  .g-room-wt { font-size: var(--fs-14); font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .g-room-wn { font-size: var(--fs-13, 13px); color: var(--g-muted); }

  @media (prefers-reduced-motion: reduce) { .g-room-sheet { animation: none; transition: none; } .g-room-row { transition: none; } }
  html[data-motion-v64="off"] .g-room-sheet { animation: none; transition: none; }
  html[data-motion-v64="off"] .g-room-row { transition: none; }

  /* 164.3.61 (аудит, п. 071): «Ответ пришёл» — новое предложение ждёт ответа покупателя, это «твой ход» (--g-turn, п. 020);
     выезжает из-под шапки желания с подсветкой
     (≈0,5 с), счётчик «+N новых» перелистывается. При выключенных анимациях остаётся только подсветка. */
  .g-room-row.is-new { box-shadow: inset 3px 0 0 var(--g-turn); background: color-mix(in srgb, var(--g-turn) 9%, var(--g-surface)); }
  .g-room-new { display: inline-block; margin-left: 4px; padding: 0 8px; border-radius: 999px; background: color-mix(in srgb, var(--g-turn) 18%, transparent); color: var(--g-ink); font-weight: 600; }
  @media (prefers-reduced-motion: no-preference) {
    html:not([data-motion-v64="off"]) .g-room-row.is-new:not(.is-seen) { animation: g-room-arrive 520ms var(--ease-spring) both; transform-origin: 24px 0; }
    html:not([data-motion-v64="off"]) .g-room-new:not(.is-seen) { animation: g-room-flip 360ms var(--ease-out) both; }
  }
  @keyframes g-room-arrive {
    from { opacity: 0; transform: translateY(-14px) scale(.94); box-shadow: inset 3px 0 0 var(--g-turn), 0 0 0 0 color-mix(in srgb, var(--g-turn) 50%, transparent); }
    60% { opacity: 1; box-shadow: inset 3px 0 0 var(--g-turn), 0 0 0 6px color-mix(in srgb, var(--g-turn) 18%, transparent); }
    to { transform: none; box-shadow: inset 3px 0 0 var(--g-turn), 0 0 0 0 transparent; }
  }
  @keyframes g-room-flip { from { opacity: 0; transform: perspective(200px) rotateX(-90deg); } to { opacity: 1; transform: none; } }
`,
    'screens'
  );
  // Файл загрузился, когда желание уже открыто.
  const now = box.closest('.show') && reqOf(box.querySelector('#requestOffers')?.dataset.requestId);
  if (now) shown({ request: now });
})();
