/* Гимми v124 — отметка «Предложение обновлено» и раскрываемое «Было → Стало».
   Покупатель видит, какие предложения продавцы изменили после того, как он открывал их в последний раз:
   в списке предложений желания, в «Моих делах» и в сравнении. Номер версии, снимки условий и отметку «просмотрено»
   ведёт сервер (gimi_offer_updates_v124); здесь только показ и подтверждение просмотра.
   • Получение отметок просмотром не считается. Просмотром считается карточка предложения (или сравнение),
     которая действительно была на экране с актуальными условиями: серверу передаётся номер именно той версии,
     которая показана. Более новая версия остаётся непросмотренной.
   • Отметка, с которой покупатель открыл желание, остаётся на экране до его закрытия — чтобы «Было → Стало»
     можно было прочитать; при следующем открытии её уже нет.
   • Если продавец изменил условия, пока покупатель смотрит, карточка обновляется и получает отметку;
     такое изменение подтверждается только действием покупателя (раскрыл «Было → Стало») или следующим открытием.
   • Условия уже выбранной сделки берутся из её собственного снимка и от правок предложения не зависят.

   ПЕРЕЧЕНЬ ЗНАЧИМЫХ УСЛОВИЙ на сайте — таблица FIELDS ниже (на сервере — gimi_v124_private.terms()).
   Новое условие = одна запись в FIELDS; условие без записи всё равно попадёт в «Было → Стало» под своим ключом. */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const FN = 'gimi_offer_updates_v124';
  const POLL_BASE = 20000; // пока открыто желание или сравнение — раз в 20 секунд проверяем, не изменились ли условия
  const MARKS_BASE = 30000; // отметки для «Моих дел» — не чаще раза в 30 секунд
  /* ГИММИ 151: пока Realtime на связи, изменения предложений приходят событием — резервная проверка реже. */
  const POLL = () => (window.pollIntervalV151 ? pollIntervalV151(POLL_BASE, 90000) : POLL_BASE),
    MARKS_EVERY = () => (window.pollIntervalV151 ? pollIntervalV151(MARKS_BASE, 120000) : MARKS_BASE);
  const TICK = 500,
    DWELL = 2; // карточка считается показанной, если была на экране две проверки подряд (около секунды)
  const missing = error =>
    ['PGRST202', '42883'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const blank = value => value == null || value === '';
  const eq = (a, b) => (blank(a) ? null : String(a)) === (blank(b) ? null : String(b));
  const norm = text =>
    String(text ?? '')
      .replace(/\r\n/g, '\n')
      .trim();
  const stamp = iso => (blank(iso) ? null : Date.parse(iso));
  const when = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? String(iso)
      : date.toLocaleString('ru-RU', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
  };
  const rub = gimmiCore.money;
  const offerById = id => (typeof offers !== 'undefined' ? offers.find(o => o.id === id) : null) || null;
  const mineWish = id => {
    const request = typeof requests !== 'undefined' ? requests.find(r => r.id === id) : null;
    return !!request && !!me() && request.buyer_id === me();
  };
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const tradeMeta = id => (typeof tradeOfferMetaV55 !== 'undefined' ? tradeOfferMetaV55.get(id) : null);
  const sellerName = offer =>
    (offer && typeof offerReputation === 'function' && offerReputation(offer)?.name) || 'Продавец';

  /* ═════════ ПЕРЕЧЕНЬ ЗНАЧИМЫХ УСЛОВИЙ (единственное место на сайте) ═════════
     keys   — ключи снимка условий, как их отдаёт сервер (gimi_v124_private.terms);
     label  — подпись строки в «Было → Стало»; text(снимок) — значение словами; none — что писать, если значения нет.
     Сверка «на экране показано то же, что в снимке» (без неё просмотр не подтверждается):
       row    — одноимённое свойство строки offers[] (для одного ключа); при расхождении строка перечитывается с сервера;
       shown(offer) → [значение для каждого ключа] из данных другого модуля, reload(requestId, ids) — как их перечитать;
       put(offer, снимок) — записать значение из снимка прямо в данные страницы;
       same(показано, в снимке) — своё сравнение (по умолчанию — как строки, пустые значения равны).
     Запись без row/shown не сверяется: условие видно только в «Было → Стало».
     Пример нового условия, если оно хранится столбцом public.offers.price_unit:
       { keys: ['price_unit'], label: 'Единица цены', none: 'не указана', text: t => t.price_unit || '', row: 'price_unit' }
     Строки вида «Метка: значение» внутри описания предложения разбираются сами — для них запись не нужна. */
  const AVAIL = { in_stock: 'В наличии', to_order: 'Под заказ', expected: 'Сейчас нет, ожидается' };
  const period = (from, to) => {
    const api = window.gimiAvailabilityV119;
    return api?.period ? api.period(from, to) : [from, to].filter(Boolean).join(' — ');
  };
  const availShown = offer => {
    const api = window.gimiAvailabilityV119;
    if (!api || api.unavailable) return undefined;
    return api.state(offer.id) || {};
  };
  const reloadAvailability = requestId => window.gimiAvailabilityV119.loadRequest(requestId);
  const reloadAlternative = requestId => window.gimiAltV117.loadOffers(requestId, true);
  async function reloadPhotos(requestId, ids) {
    const owner = me(),
      { data, error } = await db
        .from('offer_images')
        .select('id,offer_id,path,created_at')
        .in('offer_id', ids)
        .order('created_at');
    if (error) throw error;
    if (me() === owner && typeof offerImages !== 'undefined')
      offerImages = [...offerImages.filter(i => !ids.includes(i.offer_id)), ...(data || [])];
  }
  const FIELDS = [
    {
      keys: ['price'],
      label: 'Цена продавца',
      none: 'не указана',
      text: t => (blank(t.price) ? '' : rub(t.price)),
      row: 'price',
      same: (shown, snap) => Number(shown) === Number(snap)
    },
    {
      keys: ['valid_until'],
      label: 'Цена действует до',
      none: 'без срока',
      text: t => (blank(t.valid_until) ? '' : when(t.valid_until)),
      shown: offer => [offer.valid_until || tradeMeta(offer.id)?.valid_until],
      same: (shown, snap) => stamp(shown) === stamp(snap),
      put: (offer, t) => {
        offer.valid_until = t.valid_until ?? null;
        const meta = tradeMeta(offer.id);
        if (meta) meta.valid_until = t.valid_until ?? null;
      }
    },
    {
      keys: ['availability', 'expected_from', 'expected_to'],
      label: 'Наличие',
      none: 'не указано',
      text: t =>
        blank(t.availability)
          ? ''
          : t.availability === 'expected'
            ? `${AVAIL.expected}: ${period(t.expected_from, t.expected_to) || 'срок не указан'}`
            : AVAIL[t.availability] || String(t.availability),
      shown: offer => {
        const a = availShown(offer);
        return a && [a.status, a.expected_from, a.expected_to];
      },
      reload: reloadAvailability
    },
    {
      keys: ['availability_note'],
      label: 'Комментарий о наличии',
      none: 'нет',
      text: t => String(t.availability_note || ''),
      shown: offer => {
        const a = availShown(offer);
        return a && [a.note];
      },
      reload: reloadAvailability
    },
    {
      keys: ['alternative'],
      label: 'Отличия от желания',
      none: 'не отмечены',
      text: t =>
        blank(t.alternative) ? '' : t.alternative === 'да' ? 'Альтернатива, отличия не описаны' : String(t.alternative),
      shown: offer => {
        const api = window.gimiAltV117;
        if (!api) return undefined;
        const item = api.altOf(offer);
        return [item ? String(item.diff || '').trim() || 'да' : null];
      },
      same: (shown, snap) => eq(shown, blank(snap) ? null : String(snap).trim()),
      reload: reloadAlternative
    },
    {
      keys: ['photos'],
      label: 'Фото',
      none: 'нет',
      text: t => (Number(t.photos) > 0 ? String(Number(t.photos)) + ' шт.' : ''),
      shown: offer =>
        typeof offerImages === 'undefined'
          ? undefined
          : [offerImages.filter(i => i.offer_id === offer.id).length || null],
      reload: reloadPhotos
    },
    /* Описание: строки условий («Состояние товара: …», «Получение товара: …», «Гарантия: …») показываются по отдельности, текст продавца — отдельной строкой. */
    {
      keys: ['description'],
      label: 'Описание продавца',
      none: 'нет',
      split: true,
      row: 'description',
      same: (shown, snap) => norm(shown) === norm(snap)
    }
  ];
  /* ═════════ конец перечня ═════════ */

  /* ---------- «Было → Стало» по двум снимкам ---------- */
  function parseDescription(text) {
    const source = norm(text),
      terms = new Map();
    if (!source.startsWith('Условия предложения:\n')) return { terms, rest: source };
    const cut = source.indexOf('\n\n'),
      block = cut < 0 ? source : source.slice(0, cut);
    for (const line of block.split('\n').slice(1)) {
      const at = line.indexOf(': ');
      if (at > 0) terms.set(line.slice(0, at).trim(), line.slice(at + 2).trim());
      else if (line.trim()) terms.set(line.trim(), 'да');
    }
    return { terms, rest: cut < 0 ? '' : source.slice(cut + 2).trim() };
  }
  function descriptionRows(field, was, now) {
    const a = parseDescription(was.description),
      b = parseDescription(now.description),
      out = [];
    /* Точные данные о наличии показаны своей строкой: одноимённую строку из текста описания не повторяем. */
    const exact = !blank(was.availability) || !blank(now.availability);
    for (const label of new Set([...b.terms.keys(), ...a.terms.keys()])) {
      if (label === 'Наличие' && exact) continue;
      if (!eq(a.terms.get(label), b.terms.get(label)))
        out.push({ label, was: a.terms.get(label) || 'не указано', now: b.terms.get(label) || 'не указано' });
    }
    if (a.rest !== b.rest) out.push({ label: field.label, was: a.rest || field.none, now: b.rest || field.none });
    return out;
  }
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  function rows(was, now) {
    const a = was || {},
      b = now || {},
      out = [],
      used = new Set();
    for (const field of FIELDS) {
      field.keys.forEach(key => used.add(key));
      if (field.keys.every(key => same(a[key], b[key]))) continue;
      if (field.split) {
        out.push(...descriptionRows(field, a, b));
        continue;
      }
      const before = field.text(a) || field.none,
        after = field.text(b) || field.none;
      if (before !== after) out.push({ label: field.label, was: before, now: after });
    }
    /* Условие, которого ещё нет в перечне: показываем как есть, чтобы изменение не осталось незамеченным. */
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (used.has(key) || same(a[key], b[key])) continue;
      const show = value =>
        blank(value) ? 'не указано' : typeof value === 'object' ? JSON.stringify(value) : String(value);
      out.push({ label: key, was: show(a[key]), now: show(b[key]) });
    }
    return out;
  }
  function diffMarkup(was, now) {
    if (was == null)
      return '<p>Показать, что именно изменилось, не можем: прежние условия не сохранились. Актуальные условия — в самом предложении.</p>';
    const list = rows(was, now);
    if (!list.length) return '<p>Продавец обновил предложение. Актуальные условия — в самом предложении.</p>';
    // Preserve explicit before/after labels for screen readers and narrow viewports.
    return `<dl class="upd-list-v124">${list.map(row => `<div><dt>${safe(row.label)}</dt><dd><span class="upd-was-v124"><span class="upd-tag-v124">Было</span>${safe(row.was)}</span><span class="upd-now-v124"><span class="upd-tag-v124">Стало</span>${safe(row.now)}</span></dd></div>`).join('')}</dl>`;
  }

  /* ---------- Состояние ---------- */
  const srv = new Map(); // предложение → последняя запись сервера { revision, seen_revision, updated, changed_at, was, now, request_id }
  const sticky = new Map(); // предложение → { was }: отметка, показанная в текущем просмотре желания (держится до его закрытия)
  const live = new Set(); // предложения, изменённые, пока покупатель смотрел: подтверждаются только его действием
  const verified = new Map(); // предложение → версия, с которой сверены показанные данные
  const displayed = new Map(); // предложение → версия, которая точно была на экране в этом просмотре
  const dwell = new Map(); // предложение → { rev, n }: сколько проверок подряд карточка на экране
  const opened = new Set(); // раскрытые «Было → Стало»: id предложения или «wish:<id желания>»
  const wishMarks = new Map(); // желание → отметки для «Моих дел»
  const stateBusy = new Map(),
    seenQueue = new Map(),
    seenSent = new Map();
  let unavailable = false,
    lastUser = null,
    session = null,
    marksAt = 0,
    marksBusy = false,
    seenTimer = null,
    seenBusy = false,
    seenBlocked = false,
    seenRetryAt = 0,
    seenDelay = 5000;
  /* Смена аккаунта: чужие отметки, версии и очередь подтверждений не остаются в памяти и не попадают на экран. */
  function fresh() {
    const now = me();
    if (now === lastUser) return;
    lastUser = now;
    session = null;
    for (const store of [
      srv,
      sticky,
      live,
      verified,
      displayed,
      dwell,
      opened,
      wishMarks,
      stateBusy,
      seenQueue,
      seenSent
    ])
      store.clear();
    clearTimeout(seenTimer);
    marksAt = 0;
    seenBlocked = false;
    seenRetryAt = 0;
    seenDelay = 5000;
    for (const host of document.querySelectorAll(
      '[data-upd-v124],[data-upd-wish-v124],[data-upd-error-v124],[data-upd-select-v124]'
    ))
      host.remove();
    for (const node of document.querySelectorAll('[data-upd-compare-v124],.upd-compare-row-v124')) node.hidden = true;
  }
  async function rpc(action, data) {
    const { data: result, error } = await db.rpc(FN, { p_action: action, p_data: data || {} });
    if (error) throw error;
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }
  function switchOff() {
    unavailable = true;
    session = null;
    for (const host of document.querySelectorAll(
      '[data-upd-v124],[data-upd-wish-v124],[data-upd-error-v124],[data-upd-compare-v124],.upd-compare-row-v124'
    ))
      host.hidden = true;
  }

  /* ---------- Отметка на экране ---------- */
  function markOf(id) {
    const item = srv.get(id),
      kept = sticky.get(id);
    if (!item || !kept || !session || item.request_id !== session.request) return null;
    if (kept.was != null && !rows(kept.was, item.now).length) return null; // условия вернулись к тем, что покупатель уже видел
    return {
      offer_id: id,
      revision: item.revision,
      was: kept.was,
      now: item.now,
      changed_at: item.changed_at,
      live: live.has(id)
    };
  }
  function inner(id, mark, place) {
    const offer = offerById(id),
      open = opened.has(id),
      bodyId = `upd-${place}-${id}`;
    const chosen = typeof deals !== 'undefined' && deals.some(d => d.offer_id === id);
    return (
      `<p class="upd-head-v124">${place === 'compare' ? `<b class="upd-name-v124">${safe(sellerName(offer))}</b>` : ''}<span class="upd-chip-v124">Предложение обновлено</span>${Number.isInteger(mark.revision) ? `<span class="upd-when-v124">Версия ${mark.revision}</span>` : ''}${mark.changed_at ? `<span class="upd-when-v124">изменено ${safe(when(mark.changed_at))}</span>` : ''}</p>` +
      (mark.live
        ? '<p class="upd-live-v124">Продавец изменил условия, пока ты смотрел предложение. Открой «Было → Стало», чтобы сравнить.</p>'
        : '') +
      `<button type="button" class="upd-toggle-v124" data-upd-toggle-v124="${safe(id)}" aria-expanded="${open}" aria-controls="${bodyId}" aria-label="Что изменилось: было и стало">Было → Стало</button>` +
      `<div class="upd-body-v124" id="${bodyId}"${open ? '' : ' hidden'}>${diffMarkup(mark.was, mark.now)}${chosen ? '<p class="upd-note-v124">Сделка идёт на условиях, согласованных при выборе продавца: эта правка их не меняет.</p>' : ''}</div>`
    );
  }
  const sign = text => {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return String(hash);
  };
  function hostMarkup(id, place) {
    const mark = markOf(id),
      html = mark ? inner(id, mark, place) : '';
    return `<div class="upd-v124" data-upd-v124="${safe(id)}" data-upd-place="${place}" data-upd-rev="${verified.get(id) || ''}" data-upd-sig="${sign(html)}"${mark ? '' : ' hidden'}>${html}</div>`;
  }
  const cellMarkup = id => (markOf(id) ? '<span class="upd-chip-v124">Обновлено</span>' : 'Без изменений');
  function refill(host, html) {
    const signature = sign(html);
    if (host.dataset.updSig === signature) return;
    const focused = host.contains(document.activeElement) ? document.activeElement : null,
      focusKey = focused?.dataset?.updToggleV124 || '';
    host.dataset.updSig = signature;
    host.innerHTML = html;
    if (focusKey)
      host.querySelector(`[data-upd-toggle-v124="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }
  function paint() {
    for (const host of document.querySelectorAll('[data-upd-v124]')) {
      const id = host.dataset.updV124,
        mark = markOf(id);
      host.dataset.updRev = String(verified.get(id) || '');
      refill(host, mark ? inner(id, mark, host.dataset.updPlace || 'card') : '');
      host.hidden = !mark;
    }
    for (const cell of document.querySelectorAll('[data-upd-cell-v124]')) {
      const html = cellMarkup(cell.dataset.updCellV124);
      if (cell.innerHTML !== html) cell.innerHTML = html;
    }
    for (const section of document.querySelectorAll('[data-upd-compare-v124]')) {
      const any = [...section.querySelectorAll('[data-upd-v124]')].some(host => !host.hidden);
      section.hidden = !any;
      const row = section.parentElement?.querySelector('.upd-compare-row-v124');
      if (row) row.hidden = !any;
    }
  }

  /* ---------- Сверка: на экране то же, что в снимке сервера ---------- */
  function mismatches(offer, now) {
    const out = [];
    for (const field of FIELDS) {
      let shown;
      try {
        shown = field.row ? [offer[field.row]] : field.shown ? field.shown(offer) : undefined;
      } catch {
        shown = undefined;
      }
      if (!shown) continue; // сверить нечем: условие видно только в «Было → Стало»
      const equal = field.same || eq;
      if (!field.keys.every((key, index) => equal(shown[index], now[key]))) out.push(field);
    }
    return out;
  }
  async function refetchRows(ids, who) {
    const columns = [
      ...new Set([
        'id',
        'request_id',
        'seller_id',
        'price',
        'description',
        'created_at',
        'valid_until',
        ...FIELDS.map(field => field.row).filter(Boolean)
      ])
    ].join(',');
    const { data, error } = await db.from('offers').select(columns).in('id', ids);
    if (error || me() !== who) return false;
    let changed = false;
    for (const row of data || []) {
      const offer = offerById(row.id);
      if (offer) {
        Object.assign(offer, row);
        changed = true;
      }
    }
    return changed;
  }
  /* Данные страницы приводятся к снимку сервера; версия считается сверенной, только когда расхождений не осталось. */
  async function sync(requestId, items, who) {
    const pairs = () => items.map(item => [item, offerById(item.offer_id)]).filter(pair => pair[1]);
    const rowIds = new Set(),
      reloads = new Map();
    let changed = false,
      unsettled = false;
    for (const [item, offer] of pairs())
      for (const field of mismatches(offer, item.now || {})) {
        if (field.row) rowIds.add(offer.id);
        else if (field.reload) {
          if (!reloads.has(field.reload)) reloads.set(field.reload, new Set());
          reloads.get(field.reload).add(offer.id);
        }
      }
    if (rowIds.size) {
      try {
        changed = (await refetchRows([...rowIds], who)) || changed;
      } catch (e) {
        reportError('caught_error', 'updated-v124', 'refetchRows', e);
      }
      if (me() !== who) return null;
    }
    for (const [reload, ids] of reloads) {
      try {
        await reload(requestId, [...ids]);
        changed = true;
      } catch (e) {
        reportError('caught_error', 'updated-v124', 'reload', e);
      }
      if (me() !== who) return null;
    }
    for (const [item, offer] of pairs()) {
      const now = item.now || {};
      for (const field of mismatches(offer, now))
        if (field.put) {
          try {
            field.put(offer, now);
            changed = true;
          } catch (e) {
            reportError('caught_error', 'updated-v124', 'putField', e);
          }
        }
      if (srv.get(item.offer_id) !== item) continue; // пока сверяли, пришла более новая версия
      if (mismatches(offer, now).length) {
        if ((verified.get(item.offer_id) || 0) >= item.revision) verified.delete(item.offer_id);
        unsettled = true;
      } else verified.set(item.offer_id, item.revision);
    }
    return { changed, unsettled };
  }
  function redraw(requestId) {
    if (!overlayOpen()) return;
    const sheet = document.getElementById('modal'),
      list = document.getElementById('requestOffers');
    if (
      sheet &&
      list?.isConnected &&
      sheet.contains(list) &&
      list.dataset.requestId === requestId &&
      typeof drawDetailedRequestOffers === 'function'
    ) {
      const top = sheet.scrollTop,
        focusKey = list.contains(document.activeElement) ? document.activeElement.dataset?.updToggleV124 || '' : '';
      drawDetailedRequestOffers(requestId, list);
      sheet.scrollTop = top;
      if (focusKey)
        list.querySelector(`[data-upd-toggle-v124="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
    }
    const comparison = document.getElementById('offerComparisonDetails');
    if (
      sheet &&
      comparison?.isConnected &&
      sheet.contains(comparison) &&
      typeof comparisonRequestId !== 'undefined' &&
      comparisonRequestId === requestId &&
      typeof detailedOfferComparisonMarkup === 'function'
    ) {
      const request = requests.find(r => r.id === requestId),
        selected = offers.filter(o => o.request_id === requestId && comparisonOfferIds.has(o.id));
      if (request && selected.length) {
        const expanded = typeof captureComparisonV53 === 'function' ? captureComparisonV53(comparison) : [],
          horizontal = comparison.querySelector('.offer-comparison-scroll')?.scrollLeft || 0,
          vertical = sheet.scrollTop;
        comparison.innerHTML = detailedOfferComparisonMarkup(request, selected);
        const panel = comparison.querySelector('[data-auction-panel]');
        if (panel && typeof auctionPanelContent === 'function' && typeof cachedAuction === 'function')
          panel.innerHTML = auctionPanelContent(request, cachedAuction(requestId));
        const scroll = comparison.querySelector('.offer-comparison-scroll');
        if (scroll) scroll.scrollLeft = horizontal;
        if (typeof restoreComparisonV53 === 'function') restoreComparisonV53(comparison, expanded);
        sheet.scrollTop = vertical;
        if (typeof loadOfferGallery === 'function') for (const offer of selected) loadOfferGallery(offer.id);
        if (typeof updateAuctionControls === 'function') updateAuctionControls(requestId);
      }
    }
  }
  function errorNote(requestId, show) {
    const sheet = document.getElementById('modal'),
      list = document.getElementById('requestOffers'),
      existing = sheet?.querySelector('[data-upd-error-v124]');
    const here = !!sheet && !!list?.isConnected && sheet.contains(list) && list.dataset.requestId === requestId;
    if (!show) {
      if (existing && here) existing.remove();
      return;
    }
    if (
      !here ||
      existing ||
      !overlayOpen() ||
      !(typeof offers !== 'undefined' && offers.some(o => o.request_id === requestId))
    )
      return;
    list.insertAdjacentHTML(
      'beforebegin',
      '<p class="notice small upd-error-v124" data-upd-error-v124 role="alert"><span>Не удалось проверить, менялись ли предложения. Проверь соединение.</span><button type="button" class="mini-link" data-upd-retry-v124>Повторить</button></p>'
    );
  }

  /* ---------- Версии предложений одного желания ---------- */
  function loadState(requestId, options = {}) {
    fresh();
    if (!me() || unavailable || !requestId || typeof db === 'undefined' || !db) return Promise.resolve(false);
    if (stateBusy.has(requestId)) return stateBusy.get(requestId);
    const who = me();
    if (session?.request === requestId) session.stateAt = Date.now();
    const job = (async () => {
      try {
        const result = await rpc('state', { request_id: requestId });
        if (me() !== who) return false;
        const inSession = session?.request === requestId,
          taken = [];
        let arrived = false;
        for (const item of result.items || []) {
          if (!item?.offer_id || !(item.revision >= 1)) continue;
          const id = item.offer_id,
            prev = srv.get(id);
          if (prev && prev.revision > item.revision) continue; // ответ старее уже известного
          /* Подтверждение просмотра могло прийти позже, чем сервер собрал этот ответ: известное не понижаем. */
          if (prev && (prev.seen_revision || 0) > (item.seen_revision || 0)) {
            item.seen_revision = prev.seen_revision;
            if (item.seen_revision >= item.revision) item.updated = false;
          }
          item.request_id = item.request_id || requestId;
          srv.set(id, item);
          taken.push(item);
          if (!inSession) continue;
          const newer = !!prev && item.revision > prev.revision;
          if (newer && (displayed.get(id) || 0) >= 1) {
            /* Покупатель уже видел прежнюю версию в этом просмотре: изменение пришло у него на глазах. */
            if (!sticky.has(id)) sticky.set(id, { was: prev.now || null });
            live.add(id);
            opened.delete(id);
            arrived = true; // «Было → Стало» сворачивается: раскрыв его снова, покупатель подтверждает, что видел новое изменение
          } else if (item.updated && !sticky.has(id)) sticky.set(id, { was: item.was ?? null });
        }
        const outcome = await sync(requestId, taken, who);
        if (!outcome || me() !== who) return false;
        if (outcome.changed) redraw(requestId);
        paint();
        errorNote(requestId, false);
        if (arrived) say('Продавец изменил предложение. Условия на экране обновлены');
        /* Данные на экране новее снимка (продавец правит прямо сейчас): запросим версии ещё раз. */
        if (outcome.unsettled && session?.request === requestId && (session.resync = (session.resync || 0) + 1) <= 3)
          setTimeout(() => {
            if (session?.request === requestId) loadState(requestId);
          }, 1500);
        return true;
      } catch (error) {
        if (me() !== who) return false;
        if (missing(error)) {
          switchOff();
          return false;
        }
        if (options.user) errorNote(requestId, true);
        return false;
      } finally {
        if (stateBusy.get(requestId) === job) stateBusy.delete(requestId);
      }
    })();
    stateBusy.set(requestId, job);
    return job;
  }

  /* ---------- Подтверждение просмотра ---------- */
  function queueSeen(id, revision) {
    if (seenBlocked || unavailable || !revision || Date.now() < seenRetryAt) return;
    const item = srv.get(id);
    if (!item || (item.seen_revision || 0) >= revision || revision > item.revision) return;
    if ((seenQueue.get(id) || 0) >= revision || (seenSent.get(id) || 0) >= revision) return;
    seenQueue.set(id, revision);
    clearTimeout(seenTimer);
    seenTimer = setTimeout(flushSeen, 120);
  }
  async function flushSeen() {
    if (seenBusy || !seenQueue.size) return;
    const who = me();
    if (!who || typeof db === 'undefined' || !db) {
      seenQueue.clear();
      return;
    }
    const batch = [...seenQueue].slice(0, 50).map(([offer_id, revision]) => ({ offer_id, revision }));
    for (const row of batch) {
      seenQueue.delete(row.offer_id);
      seenSent.set(row.offer_id, row.revision);
    }
    seenBusy = true;
    let again = null;
    try {
      const result = await rpc('seen', { items: batch });
      if (me() !== who) return;
      seenDelay = 5000;
      for (const row of result.items || []) {
        const item = srv.get(row.offer_id);
        if (!item) continue;
        item.seen_revision = Math.max(item.seen_revision || 0, row.seen_revision || 0);
        if (item.seen_revision >= item.revision) item.updated = false;
        if (row.revision > item.revision) again = item.request_id; // пока подтверждали, продавец изменил условия ещё раз
        for (const [wish, list] of wishMarks) {
          const rest = list.filter(mark => mark.offer_id !== row.offer_id || mark.revision > item.seen_revision);
          if (rest.length !== list.length) {
            if (rest.length) wishMarks.set(wish, rest);
            else wishMarks.delete(wish);
          }
        }
      }
      paintActivity();
    } catch (error) {
      if (me() !== who) return;
      for (const row of batch) if (seenSent.get(row.offer_id) === row.revision) seenSent.delete(row.offer_id);
      if (missing(error)) {
        switchOff();
        return;
      }
      if (error?.code === '42501') {
        seenBlocked = true;
        return;
      } // аккаунту это действие недоступно: отметки остаются
      /* Нет связи или версия устарела: отметка остаётся, подтверждение повторится позже само. */
      seenRetryAt = Date.now() + seenDelay;
      seenDelay = Math.min(seenDelay * 2, 60000);
      if (['22023', 'P0002'].includes(error?.code)) again = session?.request || null;
    } finally {
      seenBusy = false;
      if (me() === who) {
        if (again && session?.request === again) loadState(again);
        if (seenQueue.size) {
          clearTimeout(seenTimer);
          seenTimer = setTimeout(flushSeen, 120);
        }
      }
    }
  }

  /* ---------- Просмотр желания: начало, конец, что сейчас на экране ---------- */
  function enter(requestId) {
    fresh();
    if (unavailable || !mineWish(requestId)) return false;
    if (session?.request !== requestId) {
      finish(false);
      session = { request: requestId, stateAt: 0, resync: 0 };
    }
    return true;
  }
  function finish(reload = true) {
    if (!session) return;
    session = null;
    sticky.clear();
    live.clear();
    dwell.clear();
    displayed.clear();
    for (const key of [...opened]) if (!key.startsWith('wish:')) opened.delete(key);
    paint();
    if (reload)
      Promise.resolve(flushSeen())
        .catch(() => {})
        .finally(() => {
          loadMarks(true);
        });
  }
  /* Содержимое свёрнутого блока <details> браузер не рисует, хотя размеры у него есть: такое на экране не считается. */
  const folded = node => {
    for (let fold = node.parentElement?.closest('details'); fold; fold = fold.parentElement?.closest('details'))
      if (!fold.open && !fold.querySelector(':scope > summary')?.contains(node)) return true;
    return false;
  };
  function onScreen(node) {
    if (!node?.isConnected || folded(node)) return false;
    const box = node.getBoundingClientRect(),
      sheet = document.getElementById('modal')?.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return false;
    const top = Math.max(0, sheet ? sheet.top : 0),
      bottom = Math.min(innerHeight, sheet ? sheet.bottom : innerHeight);
    return Math.min(box.bottom, bottom) - Math.max(box.top, top) >= Math.min(box.height * 0.6, 200);
  }
  /* Что в карточке показывает актуальные условия: краткий блок (цена, срок, получение), иначе — итог, иначе — сама карточка. */
  const cardFace = card =>
    card.querySelector(':scope > .offer-brief-v59') ||
    [...card.querySelectorAll('.offer-summary-v50')].find(node => !folded(node)) ||
    card;
  function watched(requestId) {
    const out = [],
      sheet = document.getElementById('modal');
    if (!sheet) return out;
    const list = document.getElementById('requestOffers');
    if (list?.isConnected && sheet.contains(list) && list.dataset.requestId === requestId) {
      /* Открытое предложение «Комната сделки» (161) держит в своём листе, а не в списке: его просмотр тоже считается. */
      /* Новый аудит, п. 462: в листе «Комнаты сделки» отметка стоит над ценой, актуальные условия — рядом с ней. */
      const slide = sheet.querySelector('.g-room-slide.is-now'),
        mark = slide?.querySelector('.g-room-face [data-upd-v124]');
      if (mark) {
        const body = mark.hidden ? null : mark.querySelector('.upd-body-v124:not([hidden])');
        const lead = slide.querySelector('.g-room-lead'),
          brief = slide.querySelector('.g-room-card .offer-brief-v59'); // читают прежнюю карточку ниже — тоже просмотр
        out.push([mark.dataset.updV124, mark, brief && !onScreen(lead) ? brief : lead, body]);
      }
      for (const host of sheet.querySelectorAll('#requestOffers [data-upd-v124],.g-room-card [data-upd-v124]')) {
        const card = host.closest('[data-offer-id]');
        if (card && card.dataset.offerId !== mark?.dataset.updV124)
          out.push([
            host.dataset.updV124,
            host,
            cardFace(card),
            host.hidden ? null : host.querySelector('.upd-body-v124:not([hidden])')
          ]);
      }
    }
    const comparison = document.getElementById('offerComparisonDetails');
    if (
      comparison?.isConnected &&
      sheet.contains(comparison) &&
      typeof comparisonRequestId !== 'undefined' &&
      comparisonRequestId === requestId
    ) {
      for (const host of comparison.querySelectorAll('[data-upd-v124]'))
        out.push([host.dataset.updV124, host, host.hidden ? comparison : host, null]);
    }
    return out;
  }
  setInterval(() => {
    try {
      fresh();
      if (!session) return;
      if (!overlayOpen()) {
        finish();
        return;
      }
      const current = session,
        visible = document.visibilityState === 'visible',
        items = visible ? watched(current.request) : [],
        here = new Set();
      for (const [id, host, face, diff] of items) {
        const revision = Number(host.dataset.updRev) || 0;
        /* Актуальные условия на экране: краткий блок карточки либо раскрытое «Было → Стало» (в нём есть «Стало»). */
        if (!revision || !(onScreen(face) || (diff && onScreen(diff)))) continue;
        here.add(id);
        const seen = dwell.get(id);
        if (!seen || seen.rev !== revision) {
          dwell.set(id, { rev: revision, n: 1 });
          continue;
        }
        if (++seen.n < DWELL) continue;
        if ((displayed.get(id) || 0) < revision) displayed.set(id, revision);
        if (!live.has(id)) queueSeen(id, revision);
      }
      for (const id of [...dwell.keys()]) if (!here.has(id)) dwell.delete(id);
      if (visible && items.length && Date.now() - current.stateAt >= POLL()) loadState(current.request);
    } catch {
      /* следующая проверка — через полсекунды */
    }
  }, TICK);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') {
      dwell.clear();
      return;
    }
    try {
      if (session && overlayOpen() && Date.now() - session.stateAt > 3000 && watched(session.request).length)
        loadState(session.request);
      else if (!overlayOpen()) loadMarksIfShown();
    } catch (e) {
      reportError('caught_error', 'updated-v124', 'onRefreshed', e);
    }
  });

  /* ---------- Карточка предложения ---------- */
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer, request, deal, mine) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!offer?.id || typeof html !== 'string' || unavailable || !me() || !mine || request?.buyer_id !== me())
          return html;
        const template = document.createElement('template');
        template.innerHTML = html;
        const card = template.content.firstElementChild;
        if (!card) return html;
        const block = document.createElement('template');
        block.innerHTML = hostMarkup(offer.id, 'card');
        /* Отметка — над кратким блоком карточки: она должна быть видна сразу, а не внутри свёрнутых подробностей. */
        const anchor =
          card.querySelector(':scope > .offer-brief-v59') || card.querySelector(':scope > .offer-summary-v50');
        if (anchor) anchor.before(block.content.firstElementChild);
        else card.prepend(block.content.firstElementChild);
        return card.outerHTML;
      } catch {
        return html;
      }
    };
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      if (enter(id)) loadState(id, { user: true });
    },
    { order: 150, module: 'updated-v124' }
  );
  if (typeof closeModal === 'function') {
    const base = closeModal;
    closeModal = function () {
      const result = base.apply(this, arguments);
      try {
        if (session && !overlayOpen()) finish();
      } catch (e) {
        reportError('caught_error', 'updated-v124', 'closeModal', e);
      }
      return result;
    };
  }

  /* ---------- Сравнение и сводка перед выбором ---------- */
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!Array.isArray(selected) || typeof html !== 'string' || unavailable || !me() || request?.buyer_id !== me())
          return html;
        const any = selected.some(offer => markOf(offer.id));
        const section = `<section class="upd-compare-v124" data-upd-compare-v124 aria-label="Обновлённые предложения"${any ? '' : ' hidden'}><b>Продавцы изменили условия</b>${selected.map(offer => hostMarkup(offer.id, 'compare')).join('')}</section>`;
        const row = `<tr class="upd-compare-row-v124"${any ? '' : ' hidden'}><th scope="row">Обновления</th>${selected.map(offer => `<td data-upd-cell-v124="${safe(offer.id)}">${cellMarkup(offer.id)}</td>`).join('')}</tr>`;
        const full = section + html;
        /* CL2-DES-06: цена — первой строкой сравнения, «Обновления» — сразу под ней. */
        return full.includes('<tbody>') ? full.replace(/(<tbody>[\s\S]*?<\/tr>)/, m => m + row) : full;
      } catch {
        return html;
      }
    };
  }
  if (typeof openDetailedOfferComparison === 'function') {
    const base = openDetailedOfferComparison;
    openDetailedOfferComparison = async function () {
      try {
        const id = typeof comparisonRequestId !== 'undefined' ? comparisonRequestId : null;
        /* Сравнение открывается с актуальными версиями; если сервер отвечает долго, не задерживаем — отметки дорисуются. */
        if (id && enter(id)) await Promise.race([loadState(id), new Promise(done => setTimeout(done, 1500))]);
      } catch (e) {
        reportError('caught_error', 'updated-v124', 'openOfferWait', e);
      }
      return base.apply(this, arguments);
    };
  }
  const brief = text => {
    const value = String(text);
    return value.length > 140 ? value.slice(0, 137).trimEnd() + '…' : value;
  };
  gimmiCore.hooks.on(
    'selection:summary',
    extra => {
      fresh();
      if (unavailable || !me()) return;
      const mark = markOf(extra.offer.id);
      if (!mark) return;
      const list = mark.was == null ? [] : rows(mark.was, mark.now);
      extra.attention = true;
      extra.after.push(
        `<div class="notice small upd-select-v124" data-upd-select-v124="${safe(extra.offer.id)}"><b>Продавец обновил это предложение.</b> ${list.length ? `Изменилось:<ul>${list.map(row => `<li>${safe(row.label)}: ${safe(brief(row.was))} → <b>${safe(brief(row.now))}</b></li>`).join('')}</ul>` : 'Проверь условия перед выбором.'}</div>`
      );
    },
    { order: 30, module: 'updated-v124' }
  );

  /* ---------- «Мои дела»: отметка на карточке своего желания ---------- */
  function activityMarkup(requestId, items) {
    const key = 'wish:' + requestId,
      open = opened.has(key),
      bodyId = 'upd-wish-' + requestId;
    return (
      `<p class="upd-head-v124"><span class="upd-chip-v124">${items.length === 1 ? 'Предложение обновлено' : 'Обновлено предложений: ' + items.length}</span></p>` +
      `<button type="button" class="upd-toggle-v124" data-upd-toggle-v124="${safe(key)}" aria-expanded="${open}" aria-controls="${bodyId}" aria-label="Что изменилось: было и стало">Было → Стало</button>` +
      `<div class="upd-body-v124" id="${bodyId}"${open ? '' : ' hidden'}>${items.map(item => `<section class="upd-offer-v124"><h4>${safe(sellerName(offerById(item.offer_id)))}${blank(item.now?.price) ? '' : ' · ' + safe(rub(item.now.price))}${item.changed_at ? ` · <span class="upd-when-v124">изменено ${safe(when(item.changed_at))}</span>` : ''}</h4>${diffMarkup(item.was, item.now)}</section>`).join('')}` +
      `<p class="upd-note-v124">Отметка снимется, когда ты откроешь предложения и увидишь актуальные условия.</p><button type="button" class="btn ghost block" data-upd-open-v124="${safe(requestId)}">Открыть предложения</button></div>`
    );
  }
  const paintActivity = () => gimmiCard.paint();
  gimmiCard.from('updates', id => {
    const items = unavailable || !mineWish(id) ? [] : wishMarks.get(id) || [];
    return items.length ? activityMarkup(id, items) : null;
  });
  const activityShown = () =>
    !!document.querySelector('#activity.page.active #activityContent :is(.wish-card,[data-action="wish-row"])');
  function loadMarksIfShown() {
    if (activityShown()) loadMarks(false);
  }
  async function loadMarks(force) {
    fresh();
    if (!me() || unavailable || typeof db === 'undefined' || !db) return;
    if (marksBusy || (!force && Date.now() - marksAt < MARKS_EVERY())) return;
    marksBusy = true;
    marksAt = Date.now();
    const who = me();
    try {
      const result = await rpc('marks');
      if (me() !== who) return;
      wishMarks.clear();
      for (const item of result.items || []) {
        if (!item?.offer_id || !item.request_id) continue;
        const known = srv.get(item.offer_id);
        if (known && (known.seen_revision || 0) >= item.revision) continue; // уже подтверждено в этом сеансе
        if (!wishMarks.has(item.request_id)) wishMarks.set(item.request_id, []);
        wishMarks.get(item.request_id).push(item);
      }
      paintActivity();
      /* Имена продавцов для заголовков подгружаются существующим механизмом. */
      const named = [...wishMarks.values()]
        .flat()
        .map(item => offerById(item.offer_id))
        .filter(offer => offer && !(typeof offerReputation === 'function' && offerReputation(offer)));
      if (named.length && typeof loadOfferReputations === 'function')
        loadOfferReputations(named)
          .then(() => {
            if (me() === who) paintActivity();
          })
          .catch(() => {});
    } catch (error) {
      if (me() !== who) return;
      if (missing(error)) switchOff();
      else marksAt = Date.now() - MARKS_EVERY() + 5000; // нет связи: повторим при следующем показе, не раньше чем через 5 секунд
    } finally {
      marksBusy = false;
    }
  }
  function watchActivity() {
    const host = document.getElementById('activityContent');
    if (!host || host.dataset.updWatchV124) return;
    host.dataset.updWatchV124 = '1';
    let timer = null;
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          fresh();
          paintActivity();
          loadMarksIfShown();
        } catch (e) {
          reportError('caught_error', 'updated-v124', 'paintActivity', e);
        }
      }, 30);
    }).observe(host, { childList: true });
    try {
      paintActivity();
      loadMarksIfShown();
    } catch (e) {
      reportError('caught_error', 'updated-v124', 'paintActivity', e);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchActivity);
  else watchActivity();
  setInterval(() => {
    try {
      fresh();
      if (document.visibilityState === 'visible' && !overlayOpen()) loadMarksIfShown();
    } catch (e) {
      reportError('caught_error', 'updated-v124', 'poll', e);
    }
  }, 5000);
  /* ГИММИ 151: предложение изменилось (Realtime) — сразу проверяем условия открытого желания и отметки «Моих дел». */
  document.addEventListener('gimmi:live', event => {
    try {
      const d = event.detail || {};
      if (d.table !== 'offers' || d.type !== 'UPDATE') return;
      fresh();
      if (session && overlayOpen() && session.request === d.row?.request_id) loadState(session.request);
      else if (!overlayOpen() && activityShown()) loadMarks(true);
    } catch (e) {
      reportError('caught_error', 'updated-v124', 'onDataChange', e);
    }
  });

  /* ---------- Нажатия ---------- */
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-upd-toggle-v124],[data-upd-open-v124],[data-upd-retry-v124]');
    if (!target) return;
    event.preventDefault();
    if (target.dataset.updRetryV124 !== undefined) {
      if (session) {
        target.disabled = true;
        loadState(session.request, { user: true }).finally(() => {
          if (target.isConnected) target.disabled = false;
        });
      }
      return;
    }
    if (target.dataset.updOpenV124) {
      const id = target.dataset.updOpenV124;
      if (typeof showRequest !== 'function') return;
      showRequest(id);
      /* Сразу к предложениям: сначала к списку, затем — к первой обновлённой карточке, когда она отрисуется. */
      setTimeout(() => {
        try {
          if (session?.request === id && typeof scrollToOffersV51 === 'function') scrollToOffersV51();
        } catch {
          /* ignore: необязательный модуль не загружен — шаг пропускаем */
        }
      }, 350);
      setTimeout(() => {
        try {
          const card =
            session?.request === id
              ? document
                  .querySelector('#modal #requestOffers [data-upd-v124]:not([hidden])')
                  ?.closest('[data-offer-id]')
              : null;
          /* В «Комнате сделки» карточка спрятана до открытия — показываем строку продавца с пометкой «Обновлено». */
          const row =
            card &&
            card.offsetParent === null &&
            document.querySelector(`#modal .g-room-row[data-offer="${CSS.escape(card.dataset.offerId)}"]`);
          if (row) row.scrollIntoView({ block: 'center' });
          else if (card) {
            card.classList.add('upd-focus-v124');
            card.scrollIntoView({ block: 'start' });
          }
        } catch {
          /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
        }
      }, 1300);
      return;
    }
    const key = target.dataset.updToggleV124,
      open = !opened.has(key);
    if (open) opened.add(key);
    else opened.delete(key);
    if (key.startsWith('wish:')) {
      paintActivity();
      return;
    }
    /* Покупатель сам раскрыл изменение, пришедшее у него на глазах: теперь показанную версию можно подтвердить. */
    if (open && live.delete(key)) queueSeen(key, displayed.get(key) || 0);
    paint();
  });

  window.gimiOfferUpdatesV124 = {
    fields: FIELDS,
    rows,
    loadMarks,
    loadState,
    host: id => {
      fresh();
      return hostMarkup(id, 'room'); // место для отметки «Предложение обновлено» в листе «Комнаты сделки»
    },
    mark: id => {
      fresh();
      return markOf(id);
    },
    state: id => {
      fresh();
      return srv.get(id) || null;
    },
    marks: () => {
      fresh();
      return [...wishMarks.values()].flat();
    },
    get unavailable() {
      return unavailable;
    }
  };
})();
