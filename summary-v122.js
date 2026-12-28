/* Гимми 122 — краткая сводка перед подтверждением.
   1. Выбор продавца — единственный путь (164.3.75, аудит, п. 047): window.openSelectionV58(id, изПереписки).
      Всё уточнено — подтверждение в одну строку; есть неизвестное, изменения или препятствия — полная сводка: товар и
      продавец, количество и единица цены, стоимость, доставка и услуги отдельно, итог или прямо названные неуточнённые
      расходы, срок и получение. Другие модули дополняют окно в точке selection:summary.
      Открытие сводки ничего не подтверждает. Сервер (gimi_selection_v122) сверяет версию условий целиком:
      если что-то изменилось, пока сводка была открыта, показывается «было → стало» и нужно подтвердить заново.
      Повтор после потерянного ответа второй сделки не создаёт.
   2. Сделка: блок «Условия сделки» (цена и её единица), предложение продавца изменить условия и экран покупателя
      «Проверь новые условия» с кнопкой «Принять новые условия» (gimi_deal_terms_v122).
      Шаг «Подтвердить согласованные условия»: условия не менялись после выбора — сразу, менялись — через полную сводку
      (164.3.75, п. 048). Версия условий сверяется всегда.
   Нет серверной функции (сайт обновлён раньше базы) — выбор недоступен и сказано почему: прямого вызова старых функций нет. */
(() => {
  'use strict';
  if (typeof document === 'undefined') return;
  const U = window.gimiPriceUnitV122;
  if (!U) return;

  const NBSP = ' ';
  const safe = gimmiCore.esc;
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const list = name => {
    try {
      return name === 'offers' ? offers : name === 'requests' ? requests : deals;
    } catch {
      return [];
    }
  };
  const quantityOf = request => {
    try {
      return typeof quantityForV55 === 'function' ? quantityForV55(request) : Number(request?.quantity) || 1;
    } catch {
      return 1;
    }
  };
  const isGoods = category => {
    try {
      return !!offerGoodsCategory(category);
    } catch {
      return false;
    }
  };
  const when = iso => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t)
      ? new Date(t).toLocaleString('ru-RU', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })
      : '';
  };
  const day = text => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
  };
  const stamp = () => {
    try {
      return accountStampV29();
    } catch {
      return String(me());
    }
  };
  const current = value => {
    try {
      return accountCurrentV29(value);
    } catch {
      return value === String(me());
    }
  };
  const view = (key, open) => {
    try {
      if (typeof enterViewV50 === 'function') enterViewV50(key, open);
    } catch (e) {
      reportError('caught_error', 'summary-v122', 'view', e);
    }
  };
  const say = text => {
    try {
      toast(text);
    } catch (e) {
      gimmiCore.report('silent_1', 'summary-v122', e);
    }
  };
  const uuid = gimmiCore.uuid;

  /* ---------- Сервер ---------- */
  let unavailable = false; // серверная часть ещё не установлена — прежнее поведение
  const missing = error =>
    ['PGRST202', '42883', '3F000'].includes(String(error?.code || '')) ||
    Number(error?.status) === 404 ||
    /could not find the function/i.test(String(error?.message || ''));
  const offline = error => !error?.code && !error?.status;
  const stale = error => String(error?.code || '') === '40001';
  async function call(fn, action, data) {
    let answer;
    try {
      answer = await db.rpc(fn, { p_action: action, p_data: data });
    } catch (error) {
      throw { message: String(error?.message || error), code: '' };
    }
    if (answer.error) {
      if (answer.status && !answer.error.status) answer.error.status = answer.status;
      throw answer.error;
    }
    return answer.data;
  }
  const explain = (error, retrySafe) =>
    offline(error)
      ? 'Нет связи с сервером: запрос не отправлен или ответ не дошёл.' +
        (retrySafe ? ' Повтори — действие не выполнится дважды.' : ' Проверь интернет и повтори.')
      : missing(error)
        ? 'Сайт сейчас обновляется. Попробуй через несколько минут.'
        : String(error?.message || 'Не удалось выполнить действие');

  /* ---------- Общие строки сводки ---------- */
  const availabilityText = a =>
    !a || !a.status
      ? null
      : a.status === 'in_stock'
        ? 'в наличии'
        : a.status === 'to_order'
          ? 'под заказ'
          : a.status === 'expected'
            ? 'сейчас нет, ожидается ' +
              ([day(a.from), day(a.to)]
                .filter(Boolean)
                .filter((x, i, all) => all.indexOf(x) === i)
                .join(' — ') || 'дата уточняется')
            : 'наличие уточняется';
  function look(terms, category, quantity) {
    const info = U.parse(terms.price, terms.description);
    if (!info.declared) info.lot = quantity > 1 ? quantity : null;
    const goods = isGoods(category),
      ship = U.shipping(terms.description),
      total = U.totals(info, ship, { goods });
    const known = info.declared && !info.error;
    return { info, goods, ship, total, known, clear: known || !!info.lot }; // clear: понятно, за что названа сумма
  }
  const shipText = v =>
    v.ship.state === 'pickup'
      ? 'самовывоз · 0' + NBSP + '₽'
      : v.ship.state === 'free'
        ? 'бесплатно'
        : v.ship.state === 'fixed'
          ? U.rub(v.ship.kop)
          : 'не уточнена';
  /* calm (ГИММИ 158, AUDIT-145): в окне выбора неизвестное не повторяется в каждой строке — строка показывает «—»,
     а всё, что нужно уточнить, собрано в один список (ask) под сводкой. Итог — известная часть «+ что добавится». */
  const VAGUE = /^(Уточнить у продавца|Нужно уточнить)$/;
  function termRows(terms, category, quantity, calm = false) {
    const v = look(terms, category, quantity),
      i = v.info,
      offer = { price: terms.price, description: terms.description || '' };
    const term = fn => {
      try {
        return fn();
      } catch {
        return 'Нужно уточнить';
      }
    };
    const ask = [],
      dash = '<span class="sum-ask-v158" aria-label="уточни в чате">—</span>';
    const rows = [
      [
        'quantity',
        'Количество и единица цены',
        calm && !v.clear
          ? (ask.push('за что названа цена'), dash)
          : `${safe(U.countText(i, quantity))} · ${v.known ? 'цена ' + safe(i.label) : v.clear ? 'цена за всё количество' : safe(U.UNKNOWN.toLowerCase())}`
      ],
      [
        'base',
        i.open
          ? 'Цена — ставка'
          : i.estimated
            ? 'Цена — предполагаемая'
            : 'Цена',
        i.open
          ? `${safe(U.rub(i.rateKop))} за час<small>сумма не определена: часы не согласованы</small>`
          : `${safe(U.rub(i.baseKop))}${v.known && i.unit !== 'job' && !(i.count === 1) ? `<small>${safe(U.calcText(i))}</small>` : v.known ? `<small>${safe(i.label)}</small>` : ''}`
      ]
    ];
    if (v.known && i.kit) rows.push(['kit', 'Состав комплекта', safe(i.kit)]);
    if (v.goods)
      rows.push([
        'shipping',
        'Доставка',
        calm && shipText(v) === 'не уточнена' ? (ask.push('стоимость доставки'), dash) : safe(shipText(v))
      ]);
    if (i.extras !== null && i.extras !== undefined)
      rows.push([
        'extras',
        'Дополнительные услуги',
        `${safe(i.extras)}<small>${i.extrasKop === null || i.extrasKop === undefined ? 'стоимость не уточнена' : safe(U.rub(i.extrasKop))}</small>`
      ]);
    rows.push([
      'total',
      'Итого',
      v.total.totalKop !== null
        ? `<b>${safe(U.rub(v.total.totalKop))}</b>${i.estimated ? '<small>предполагаемая сумма: зависит от фактических часов</small>' : ''}`
        : calm && v.total.knownKop && !i.open
          ? `<b>${safe(U.rub(v.total.knownKop))} + ${safe(v.total.unknown.join(' и '))}</b><small>добавится после уточнения в чате</small>`
          : `<b>не определён</b><small>не уточнено: ${safe(v.total.unknown.join(', '))}${v.total.knownKop && !i.open ? ' · известная часть: ' + safe(U.rub(v.total.knownKop)) : ''}</small>`
    ]);
    const termText = term(() => offerDaysTextV33(offer)),
      handText = v.goods ? term(() => offerDeliveryText(offer)) : 'Выполнение работы по согласованным условиям';
    rows.push([
      'term',
      v.goods ? 'Срок передачи' : 'Срок выполнения',
      calm && VAGUE.test(termText) ? (ask.push(v.goods ? 'срок передачи' : 'срок выполнения'), dash) : safe(termText)
    ]);
    rows.push([
      'handover',
      'Получение',
      calm && VAGUE.test(handText) ? (ask.push('способ получения'), dash) : safe(handText)
    ]);
    if (terms.availability) rows.push(['availability', 'Наличие', safe(availabilityText(terms.availability))]);
    if (terms.valid_until) rows.push(['valid', 'Цена действует до', safe(when(terms.valid_until))]);
    return {
      view: v,
      ask,
      html: `<dl class="summary-list-v122">${rows.filter(row => row[2] !== dash).map(([key, label, value]) => `<div data-sum-row-v122="${key}"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
    };
  }
  /* У версии из памяти страницы (local) сведений о наличии нет — берём их из серверной версии, чтобы не показывать мнимое отличие. */
  const forDiff = (terms, server = null) => ({
    price: terms.price,
    description: terms.description || '',
    quantity: terms.quantity,
    validUntil: when(terms.valid_until) || '',
    availability: availabilityText((terms.local && server ? server : terms).availability) || 'не указано'
  });
  function diffMarkup(before, after, category, quantity, caption) {
    const rows = U.diff(before, after, { goods: isGoods(category), quantity });
    if (!rows.length) return '';
    return `<table class="summary-diff-v122" data-summary-diff-v122><caption>${safe(caption)}</caption><thead><tr><th scope="col">Условие</th><th scope="col">Было</th><th scope="col">Стало</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${safe(row.label)}</th><td><del>${safe(row.was)}</del></td><td><ins>${safe(row.now)}</ins></td></tr>`).join('')}</tbody></table>`;
  }
  const unknownNotes = (v, offerId, buyer) =>
    [
      !v.clear
        ? `<p class="notice small" data-summary-unit-unknown-v122><b>${safe(U.UNKNOWN)}.</b> Продавец не указал, за что названа сумма — за штуку, комплект, час или всю работу.${buyer && offerId ? ` <button type="button" class="mini-link" data-on-click="clarifyOffer('${safe(offerId)}')">Уточнить у продавца</button>` : ''}</p>`
        : '',
      v.info.open
        ? '<p class="notice small" data-summary-hours-v122><b>Итоговая сумма не определена.</b> Указана ставка за час, количество часов не согласовано — фиксированной стоимости пока нет.</p>'
        : '',
      v.total.unknown.filter(x => x !== 'количество часов').length
        ? `<p class="notice small" data-summary-unknown-v122><b>Не входит в итог:</b> ${safe(v.total.unknown.filter(x => x !== 'количество часов').join(', '))}. Эти расходы не уточнены и могут увеличить сумму.</p>`
        : ''
    ].join('');
  /* AUDIT-145: в окне выбора — один спокойный блок «Уточни в чате» вместо нескольких предупреждений. */
  const askNote = (built, offerId) => {
    const v = built.view,
      list = [...built.ask];
    if (v.info.open && !list.includes('количество часов')) list.push('количество часов');
    for (const x of v.total.unknown)
      if (x !== 'количество часов' && x !== 'стоимость доставки' && !list.includes(x)) list.push(x);
    if (!list.length) return '';
    const words = list.length > 1 ? list.slice(0, -1).join(', ') + ' и ' + list[list.length - 1] : list[0];
    return `<p class="notice small ask-note-v158" data-summary-ask-v158>Продавец не указал: ${safe(words)}. <button type="button" class="mini-link" data-action="offer-ask-v158" data-offer="${safe(offerId)}">Спросить</button></p>`;
  };
  const alertBox = (host, text, extra = '') => {
    if (!host) return;
    host.hidden = !text;
    host.innerHTML = text ? `<span>${safe(text)}</span>${extra}` : '';
    if (text) {
      host.tabIndex = -1;
      try {
        host.focus({ preventScroll: false });
      } catch {
        /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
      }
    }
  };

  /* ══════════════════ Выбор продавца ══════════════════ */
  let sel = null; // { id, chat, stamp, shown, state, was, renewed, loading, failed, busy }
  const localVersion = (o, r) => {
    let until = o.valid_until || null;
    try {
      until = until || tradeOfferMetaV55.get(o.id)?.valid_until || null;
    } catch (e) {
      gimmiCore.report('silent_2', 'summary-v122', e);
    }
    return {
      local: true,
      price: o.price,
      description: o.description || '',
      quantity: quantityOf(r),
      valid_until: until
    };
  };
  const sameVersion = (a, b, full) =>
    U.kop(Number(a.price).toFixed(2)) === U.kop(Number(b.price).toFixed(2)) &&
    (a.description || '') === (b.description || '') &&
    Number(a.quantity) === Number(b.quantity) &&
    Math.floor((Date.parse(a.valid_until || '') || 0) / 1000) ===
      Math.floor((Date.parse(b.valid_until || '') || 0) / 1000) &&
    (!full || JSON.stringify(a.availability || null) === JSON.stringify(b.availability || null));
  function localBlockers(o) {
    let reason = '';
    try {
      reason = offerUnavailableV55(o) || '';
    } catch (e) {
      gimmiCore.report('silent_3', 'summary-v122', e);
    }
    return reason ? [{ code: 'local', text: reason, next: /отклонен/i.test(reason) ? 'offer' : 'chat' }] : [];
  }
  const blockersOf = (ctx, o) => (ctx?.state ? ctx.state.blockers || [] : localBlockers(o));
  function blockerMarkup(b, o, r, ctx) {
    const next =
      b.next === 'chat'
        ? `<button type="button" class="mini-link" data-on-click="openChat('${safe(o.id)}')">Написать продавцу</button>`
        : b.next === 'deal' && ctx?.state?.deal_id
          ? `<button type="button" class="mini-link" data-on-click="openDealFlow('${safe(ctx.state.deal_id)}')">Открыть сделку</button>`
          : b.next === 'offer'
            ? '<button type="button" class="mini-link" data-on-click="arrowBackV50()">Вернуться к предложению</button>'
            : `<button type="button" class="mini-link" data-on-click="showRequest('${safe(r.id)}')">Открыть желание</button>`;
    return `<p class="summary-block-v122" role="alert" data-summary-blocker-v122="${safe(b.code)}"><b>Выбрать сейчас нельзя.</b> ${safe(b.text)} ${next}</p>`;
  }
  /* Что добавили другие модули (точка selection:summary): отличия альтернативы — перед условиями, наличие и отметка
     «предложение обновлено» — после. attention: это нужно увидеть до выбора, коротким окно не будет. */
  function selectionExtra(o, r) {
    const extra = { offer: o, request: r, before: [], after: [], attention: false };
    gimmiCore.hooks.run('selection:summary', extra);
    return extra;
  }
  function selectionInner(o, r, extra) {
    const ctx = sel && sel.id === o.id ? sel : null,
      n = quantityOf(r);
    const terms = ctx?.shown || localVersion(o, r),
      built = termRows(terms, r.category, n, true),
      v = built.view;
    const blockers = blockersOf(ctx, o);
    const changed = ctx?.was
      ? diffMarkup(forDiff(ctx.was, terms), forDiff(terms), r.category, n, 'Что изменилось')
      : '';
    let status = '';
    try {
      status = offerStatusMarkupV55({
        ...o,
        price: terms.price,
        description: terms.description,
        valid_until: terms.valid_until || o.valid_until
      });
    } catch (e) {
      reportError('caught_error', 'summary-v122', 'offerStatus', e);
    }
    const goods = v.goods,
      loose = !v.clear || v.total.totalKop === null,
      ask = askNote(built, o.id),
      plain =
        !ctx?.was &&
        !blockers.length &&
        !loose &&
        !ask &&
        !extra.attention &&
        terms.availability?.status !== 'expected';
    const seller = ctx?.state
        ? 'Продавец: ' + safe(ctx.state.seller_name)
        : ctx && !ctx.failed
          ? 'Продавец: имя загружается…'
          : '',
      head = `<h3 id="summaryTitleV122">${safe(r.title)}</h3>${seller ? `<p class="small muted" data-summary-seller-v122>${seller}</p>` : ''}`,
      next = `<div class="summary-next-v122" data-summary-next-v122><b>Что будет дальше</b><ol><li>${loose ? 'Уточни недостающее в чате: продавец оформит уточнение в сделке, а ты увидишь «было → стало» и примешь его или отклонишь.' : 'Откроется сделка и переписка с продавцом.'}</li><li>Обе стороны подтверждают согласованные условия.</li><li>${goods ? 'Продавец передаёт товар, ты подтверждаешь получение.' : 'Продавец выполняет работу, ты принимаешь результат.'}</li></ol></div>`,
      load = `<p class="small muted" role="status" data-summary-load-v122>${ctx && !ctx.state && !ctx.failed ? 'Сверяем условия с сервером…' : ''}</p>`;
    /* 164.3.75 (аудит, п. 047): всё уточнено — подтверждение в одну строку, подробности свёрнуты. */
    const html = plain
      ? `${head}
      <p class="summary-line-v164" data-summary-line-v164><b>${safe(U.rub(v.total.totalKop))}</b>${goods ? ' · ' + (v.ship.state === 'pickup' ? 'самовывоз' : v.ship.state === 'free' ? 'доставка бесплатно' : 'вместе с доставкой') : ''}</p>
      <p class="small muted" data-summary-now-v122>Желание закроется для новых предложений. Оплата и получение этим шагом не подтверждаются.</p>
      <details class="summary-all-v164"><summary>Все условия</summary>${built.html}${status}${next}</details>
      ${load}`
      : `${head}
      ${ctx?.was ? `<div class="summary-changed-v122" role="alert" data-summary-changed-v122><b>${ctx.renewed ? 'Условия изменились, пока сводка была открыта.' : 'Условия предложения изменились после того, как ты его открыл.'}</b> Ничего не подтверждено. Проверь, что стало, и подтверди заново.${changed || '<p class="small">Изменились срок действия цены или наличие — проверь строки ниже.</p>'}</div>` : ''}
      ${blockers.map(b => blockerMarkup(b, o, r, ctx)).join('')}
      ${built.html}
      ${ask}
      ${status}
      <p class="small muted" data-summary-now-v122>Желание закроется для новых предложений. Оплата и получение этим шагом не подтверждаются.</p>
      <details class="summary-all-v164"><summary>Что будет дальше</summary>${next.replace('<b>Что будет дальше</b>', '')}</details>
      ${load}`;
    return { html, plain, ask: !!ask };
  }
  const listRow = id => {
    const o = list('offers').find(x => x.id === id);
    return [o, list('requests').find(x => x.id === o?.request_id)];
  };
  const titleOf = plain => (plain ? 'Выбрать продавца?' : 'Проверь условия перед выбором');
  function redrawSelection(ctx) {
    if (sel !== ctx) return;
    const [o, r] = listRow(ctx.id);
    const section = document.querySelector(`.overlay.show #modal section[data-summary-v122="${CSS.escape(ctx.id)}"]`);
    if (!o || !r || !section) return;
    const unfolded = !!section.querySelector('.summary-all-v164[open]'),
      { html, plain, ask } = selectionInner(o, r, ctx.extra);
    section.innerHTML = html;
    if (unfolded && plain) section.querySelector('.summary-all-v164').open = true;
    const title = document.getElementById('dialogTitleV138');
    if (title) title.textContent = titleOf(plain);
    const chat = document.querySelector('.overlay.show #modal [data-summary-chat-v164]');
    if (chat) chat.hidden = ask;
    const button = document.querySelector('.overlay.show #modal [data-select-confirm-v122]'),
      blocked = blockersOf(ctx, o).length > 0;
    if (button) {
      button.textContent = ctx.failed
        ? 'Повторить сверку условий'
        : ctx.was
          ? 'Выбрать продавца на новых условиях'
          : 'Выбрать продавца';
      if (!ctx.busy) button.disabled = blocked;
      blocked
        ? button.setAttribute('aria-describedby', 'summaryTitleV122')
        : button.removeAttribute('aria-describedby');
    }
    alertBox(document.querySelector('.overlay.show #modal [data-summary-error-v122]'), ctx.failed || '');
    try {
      U.refresh();
    } catch (e) {
      reportError('caught_error', 'summary-v122', 'refresh', e);
    }
  }
  /* Принять ответ сервера: запомнить показанную версию; если она отличается от прежней — показать «было → стало». */
  function takeState(ctx, state, renewed) {
    const [o, r] = listRow(ctx.id);
    const before = ctx.shown || (o && r ? localVersion(o, r) : null),
      now = state.version;
    if (before && !sameVersion(before, now, !!ctx.shown)) {
      ctx.was = before;
      ctx.renewed = renewed;
    }
    ctx.state = state;
    ctx.shown = now;
    ctx.failed = '';
    if (o) {
      o.price = Number(now.price);
      o.description = now.description;
    } // остальные экраны покажут те же условия
  }
  function loadSelection(ctx) {
    ctx.failed = '';
    ctx.loading = call('gimi_selection_v122', 'terms', { offer_id: ctx.id })
      .then(state => {
        if (sel !== ctx || !current(ctx.stamp)) return;
        takeState(ctx, state, false);
      })
      .catch(error => {
        if (sel !== ctx) return;
        ctx.failed = 'Не удалось сверить условия с сервером. ' + explain(error, false);
      })
      .then(() => redrawSelection(ctx));
    return ctx.loading;
  }
  /* Единственный путь выбора: карточка, сравнение, комната желания — chat = false; переписка — chat = true. */
  function openSelection(id, chat = false) {
    if (!requireAuth()) return;
    const [o, r] = listRow(id);
    if (!o || r?.buyer_id !== me()) return say('Выбор доступен покупателю');
    if (gimmiCore.dealOf(r.id)) return say('Продавец уже выбран');
    const ctx = (sel = {
      id,
      chat: !!chat,
      stamp: stamp(),
      extra: selectionExtra(o, r),
      shown: null,
      state: null,
      was: null,
      renewed: false,
      failed: '',
      busy: false,
      loading: null
    });
    view('selection:' + id, () => openSelection(id, chat));
    const { html, plain, ask } = selectionInner(o, r, ctx.extra);
    modal({
      title: titleOf(plain),
      body: `${ctx.extra.before.join('')}<section class="selection-summary-v58 summary-v122" data-summary-v122="${safe(id)}" aria-labelledby="summaryTitleV122">${html}</section>${ctx.extra.after.join('')}<div class="summary-actions-v122" data-summary-actions-v122>
        <p class="qa-error summary-error-v122" role="alert" data-summary-error-v122 hidden></p>
        <button class="btn block" type="button" data-main-action-v51 data-select-confirm-v122 data-action="select-confirm"${localBlockers(o).length ? ' disabled' : ''}>Выбрать продавца</button>
        <button class="btn ghost block" type="button" data-summary-chat-v164 data-on-click="openChat('${safe(id)}')"${ask ? ' hidden' : ''}>Уточнить в чате</button></div>`
    }); // «Уточни в чате» уже есть в самой сводке; назад — стрелка в шапке окна
    loadSelection(ctx);
  }
  async function confirmSelection(button) {
    const ctx = sel;
    if (!ctx || ctx.busy || button.disabled) return;
    if (!current(ctx.stamp)) return say('Аккаунт изменился. Открой сводку заново.');
    const id = ctx.id,
      error = document.querySelector('.overlay.show #modal [data-summary-error-v122]');
    ctx.busy = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    alertBox(error, '');
    try {
      if (ctx.failed) return void (await loadSelection(ctx)); // сверка повторена: сначала показать условия
      const seen = ctx.was;
      await ctx.loading;
      if (sel !== ctx || !current(ctx.stamp)) return;
      if (!ctx.shown || ctx.failed || ctx.was !== seen) return; // условия оказались другими — сначала их нужно увидеть
      const [, r] = listRow(id);
      if (ctx.state.blockers?.length) return;
      const result = await call('gimi_selection_v122', 'select', { offer_id: id, expected: ctx.shown });
      if (sel !== ctx || !current(ctx.stamp)) return;
      if (result.ok) {
        sel = null;
        gimmiCore.hooks.run('seller:chosen', { offerId: id });
        /* п. 715: сообщение сразу; карточка со сделкой — после обновления и только если человек никуда не ушёл */
        if (!ctx.chat) closeModal();
        say('Продавец выбран!' + (ctx.chat ? '' : ' Договорись об условиях в чате.'));
        const same = gimmiCore.same(), show = () => (ctx.chat ? openChat(id) : r && showRequest(r.id));
        await refreshAll();
        if (same()) await show();
        else if (current(ctx.stamp)) offerUndoV57('Сделка ждёт тебя', show, 'Открыть');
        return;
      }
      takeState(ctx, result, true); // условия изменились: ничего не выбрано, нужна новая проверка
      redrawSelection(ctx);
      document
        .querySelector('.overlay.show #modal [data-summary-changed-v122]')
        ?.scrollIntoView({ block: 'nearest' });
    } catch (problem) {
      if (sel !== ctx) return;
      if (String(problem?.code) === '23505') {
        try {
          await refreshAll();
        } catch (e) {
          reportError('caught_error', 'summary-v122', 'refreshAll', e);
        }
        alertBox(
          error,
          'Продавец по этому желанию уже выбран.',
          ` <button type="button" class="mini-link" data-on-click="closeModal();showRequest('${safe(list('offers').find(x => x.id === id)?.request_id || '')}')">Открыть желание</button>`
        );
      } else
        alertBox(
          error,
          offline(problem)
            ? 'Нет связи с сервером: выбор не отправлен или ответ не дошёл. Нажми «Выбрать продавца» ещё раз — вторая сделка не появится.'
            : 'Не удалось выбрать продавца: ' + explain(problem, true)
        );
    } finally {
      ctx.busy = false;
      if (button.isConnected) {
        const [o] = listRow(id);
        button.removeAttribute('aria-busy');
        button.disabled = sel === ctx && !!o && blockersOf(ctx, o).length > 0;
      }
    }
  }
  window.openSelectionV58 = openSelection;
  gimmiCore.actions.on('select-confirm', button => void confirmSelection(button));

  /* ══════════════════ Условия сделки ══════════════════ */
  const dealStates = new Map(); // deal_id → состояние с сервера
  const M = '.overlay.show #modal';
  const dealOf = id => list('deals').find(d => d.id === id) || null;
  const dealTerms = s => ({ price: s.price, description: s.description || '', quantity: s.quantity });
  const pendingOld = s => ({
    price: s.pending.old_price,
    description: s.pending.old_description || '',
    quantity: s.quantity
  });
  const pendingNew = s => ({
    price: s.pending.new_price,
    description: s.pending.new_description || '',
    quantity: s.quantity
  });
  function keep(state) {
    if (!state?.deal_id) return state;
    dealStates.set(state.deal_id, state);
    const d = dealOf(state.deal_id);
    if (
      d &&
      (d.offer_price == null ||
        U.kop(Number(d.offer_price).toFixed(2)) !== U.kop(Number(state.price).toFixed(2)) ||
        (d.offer_description ?? '') !== (state.description ?? ''))
    ) {
      d.offer_price = Number(state.price);
      d.offer_description = state.description;
      try {
        U.refresh();
      } catch (e) {
        reportError('caught_error', 'summary-v122', 'refresh', e);
      }
    }
    return state;
  }
  async function dealGet(id) {
    return keep(await call('gimi_deal_terms_v122', 'get', { deal_id: id }));
  }
  /* Для подписи возле суммы в переписке: действуют условия сделки, а не исходное предложение. */
  function termsForOffer(offerId) {
    const d = list('deals').find(x => x.offer_id === offerId),
      o = list('offers').find(x => x.id === offerId);
    if (!d || d.offer_price == null) return null;
    const changed =
      !!o &&
      (U.kop(Number(d.offer_price).toFixed(2)) !== U.kop(Number(o.price).toFixed(2)) ||
        (d.offer_description ?? '') !== (o.description ?? ''));
    return { price: d.offer_price, description: d.offer_description || '', changed };
  }
  const historyLabel = {
    accepted: 'принято покупателем',
    declined: 'отклонено покупателем',
    withdrawn: 'отозвано продавцом'
  };
  function dealTermsMarkup(s) {
    const built = termRows(dealTerms(s), s.category, s.quantity),
      v = built.view,
      p = s.pending,
      id = safe(s.deal_id);
    let pending = '';
    if (p && s.role === 'buyer')
      pending = `<div class="notice deal-pending-v122" data-deal-pending-v122="buyer"><b>Продавец предлагает изменить условия.</b> Они начнут действовать только после твоего согласия.${p.comment ? `<p class="small">Комментарий продавца: ${safe(p.comment)}</p>` : ''}<button type="button" class="btn block" data-deal-review-v122 data-on-click="gimiSummaryV122.review('${id}')">Проверить изменения</button></div>`;
    else if (p)
      pending = `<div class="notice deal-pending-v122" data-deal-pending-v122="${safe(s.role)}"><b>${p.mine ? 'Предложение изменить условия отправлено.' : 'Продавец предложил изменить условия.'}</b> Ждём ответа покупателя — до его согласия действуют прежние условия.${diffMarkup(pendingOld(s), pendingNew(s), s.category, s.quantity, 'Предложенные изменения')}${s.role === 'seller' ? `<button type="button" class="btn ghost block" data-deal-withdraw-v122 data-on-click="gimiSummaryV122.withdraw('${id}',this)">Отозвать предложение</button>` : ''}</div>`;
    const history = (s.history || []).length
      ? `<details class="deal-terms-history-v122"><summary>История изменений условий</summary><ol>${s.history.map(h => `<li><b>${safe(when(h.created_at))}</b> — ${safe(historyLabel[h.status] || h.status)}${h.comment ? `<br><span class="small muted">Комментарий: ${safe(h.comment)}</span>` : ''}${diffMarkup({ price: h.old_price, description: h.old_description, quantity: s.quantity }, { price: h.new_price, description: h.new_description, quantity: s.quantity }, s.category, s.quantity, 'Было и стало')}</li>`).join('')}</ol></details>`
      : '';
    return `<h3>Условия сделки${s.revision > 1 ? ` <span class="chip">версия ${Number(s.revision)}</span>` : ''}</h3>
      ${s.was ? `<p>${window.gimmiDealRules?.agreed(s.price, s.was) || ''}</p>` : ''}${built.html}${unknownNotes(v, s.offer_id, false)}
      ${pending}${!p && /^снято/.test(s.history?.[0]?.status) ? `<p class="notice" data-terms-lapsed>Предложение ${safe(s.history[0].status)}.</p>` : '' /* новый аудит, п. 476 */}
      ${s.can_propose ? `<button type="button" class="btn ghost block" data-deal-propose-v122 data-on-click="gimiSummaryV122.propose('${id}')">${v.known ? 'Изменить условия сделки' : 'Уточнить единицу цены и условия'}</button><p class="small muted">Новые условия начнут действовать только после согласия покупателя.</p>` : ''}
      ${s.role === 'buyer' && !p && s.open && (!v.clear || v.total.totalKop === null) ? `<p class="small" data-deal-ask-v122>Чтобы зафиксировать недостающее, попроси продавца уточнить условия: ты увидишь «было → стало» и сможешь принять их или отклонить. <button type="button" class="mini-link" data-on-click="openChat('${safe(s.offer_id)}')">Написать продавцу</button></p>` : ''}
      ${s.role === 'staff' ? '<p class="small muted" data-deal-staff-v122>Условия согласуют покупатель и продавец. Тебе они доступны для просмотра.</p>' : ''}
      ${history}`;
  }
  async function loadDealTerms(host) {
    const id = host.dataset.dealTermsV122,
      actor = me();
    host.dataset.loadedV122 = '1';
    try {
      const state = await dealGet(id);
      if (me() !== actor || !host.isConnected) return;
      host.innerHTML = dealTermsMarkup(state);
      /* Новый аудит, п. 460: условия — в строке «Условия». Изменение условий ждёт ответа — строка раскрыта и подписана. */
      const row = state.pending && host.closest('details.g-deal-row');
      if (row) {
        row.open = true;
        row.querySelector('small').textContent = 'изменение ждёт ответа';
      }
    } catch (error) {
      if (me() !== actor || !host.isConnected) return;
      if (missing(error)) {
        unavailable = true;
        host.remove();
        return;
      }
      host.innerHTML = `<h3>Условия сделки</h3><p role="alert" class="qa-error">${safe(explain(error, false))}</p><button type="button" class="btn ghost" data-on-click="gimiSummaryV122.reload(this)">Повторить</button>`;
    }
  }
  const termsBlock = id =>
    `<section class="deal-terms-v122" data-deal-terms-v122="${safe(id)}" aria-label="Условия сделки"><h3>Условия сделки</h3><p class="small muted" role="status">Загружаем условия…</p></section>`;
  if (typeof dealFlowMarkup === 'function') {
    const base = dealFlowMarkup;
    dealFlowMarkup = function (s) {
      const html = base.apply(this, arguments);
      try {
        if (unavailable || !s?.deal_id) return html;
        return html.replace('<!--deal-terms-->', termsBlock(s.deal_id)); // новый аудит, п. 460: строка «Условия»
      } catch {
        return html;
      }
    };
  }
  let queued = false;
  gimmiCore.dom.on(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (unavailable || !me()) return;
      /* Назначенный сотрудник магазина (v120) смотрит сделку на своём экране: условия показываются и там — только для просмотра. */
      try {
        const team = document.querySelector('.overlay.show #modal [data-team-deal-v120]'),
          facts = team?.querySelector('.team-facts-v120'),
          key = typeof viewCurrentV50 !== 'undefined' ? String(viewCurrentV50?.key || '') : '';
        if (facts && key.startsWith('team-deal:') && !team.querySelector('[data-deal-terms-v122]'))
          facts.insertAdjacentHTML('afterend', termsBlock(key.slice(10)));
      } catch (e) {
        reportError('caught_error', 'summary-v122', 'termsBlock', e);
      }
      for (const host of document.querySelectorAll(
        '#dealFlowPanel [data-deal-terms-v122]:not([data-loaded-v122]), #modal [data-team-deal-v120] [data-deal-terms-v122]:not([data-loaded-v122])'
      ))
        void loadDealTerms(host);
    });
  });
  const reopenDeal = id => {
    try {
      return openDealFlow(id);
    } catch (e) {
      reportError('caught_error', 'summary-v122', 'reopenDeal', e);
    }
  };

  /* ---------- Продавец: предложить новые условия ---------- */
  const draft = { key: null, deal: null };
  function proposeMarkup(s) {
    const i = U.parse(s.price, s.description),
      known = i.declared && !i.error,
      goods = isGoods(s.category),
      ship = U.shipping(s.description),
      id = safe(s.deal_id);
    const rate = known && i.unit !== 'job' ? U.moneyText(i.rateKop) : known ? U.moneyText(i.priceKop) : '';
    const option = (value, label, chosen) => `<option value="${value}"${chosen ? ' selected' : ''}>${label}</option>`;
    return `<form class="terms-form-v122" data-terms-form-v122="${id}" novalidate>
      <p class="small muted">Сейчас действует: ${safe(known ? U.calcText(i) : U.rub(i.priceKop) + ' · ' + U.unitText(i))}. Покупатель увидит «было → стало» и решит, принять ли изменения.</p>
      <label class="fieldset"><span class="fieldlabel">Цена указана</span><select class="field" name="terms_unit" required>${known ? '' : '<option value="" selected disabled>Выбери единицу цены</option>'}${Object.entries(
        U.UNITS
      )
        .map(([code, label]) => option(code, label, known && i.unit === code))
        .join('')}</select></label>
      <label class="fieldset"><span class="fieldlabel" data-terms-price-label-v122>Цена, ₽</span><input class="field" name="price_unit" type="number" inputmode="decimal" min="0.01" max="1000000000" step="0.01" required value="${safe(rate)}"></label>
      <p class="small muted" data-terms-row-v122="piece" hidden>Количество по сделке: ${Number(s.quantity) || 1}${NBSP}шт. — сумма считается автоматически.</p>
      <label class="fieldset" data-terms-row-v122="count" hidden><span class="fieldlabel">Количество комплектов</span><input class="field" name="terms_count" type="number" inputmode="numeric" min="1" max="10000" step="1" value="${known && i.unit === 'kit' ? i.count : 1}"></label>
      <label class="fieldset" data-terms-row-v122="kit" hidden><span class="fieldlabel">Состав комплекта</span><input class="field" name="terms_kit" maxlength="300" value="${safe(known && i.kit ? i.kit : '')}"></label>
      <label class="fieldset" data-terms-row-v122="hours" hidden><span class="fieldlabel">Согласовано часов — пусто, если ещё не согласовано</span><input class="field" name="terms_hours" type="number" inputmode="decimal" min="0.5" max="10000" step="0.5" value="${known && i.hours !== null ? i.hours : ''}"></label>
      <label class="fieldset"><span class="fieldlabel">Дополнительные услуги — необязательно</span><input class="field" name="terms_extras" maxlength="200" value="${safe(i.extras ?? '')}"></label>
      <label class="fieldset"><span class="fieldlabel">Стоимость дополнительных услуг, ₽ — пусто, если не уточнена</span><input class="field" name="price_extras" type="number" inputmode="decimal" min="0" max="1000000000" step="0.01" value="${i.extrasKop === null || i.extrasKop === undefined ? '' : safe(U.moneyText(i.extrasKop))}"></label>
      ${
        goods
          ? `<label class="fieldset"><span class="fieldlabel">Получение товара</span><select class="field" name="terms_delivery">${ship.delivery && ['Самовывоз', 'Доставка', 'Самовывоз и доставка'].includes(ship.delivery) ? '' : option('', 'не менять', true)}${['Самовывоз', 'Доставка', 'Самовывоз и доставка'].map(x => option(x, x, ship.delivery === x)).join('')}</select></label>
      <label class="fieldset" data-terms-row-v122="shipping" hidden><span class="fieldlabel">Оплата доставки</span><select class="field" name="terms_shipping">${option('unknown', 'по договорённости — стоимость не уточнена', !['free', 'fixed'].includes(ship.state))}${option('free', 'бесплатно', ship.state === 'free')}${option('fixed', 'фиксированная стоимость', ship.state === 'fixed')}</select></label>
      <label class="fieldset" data-terms-row-v122="shipping_cost" hidden><span class="fieldlabel">Стоимость доставки, ₽</span><input class="field" name="price_shipping" type="number" inputmode="numeric" min="0" max="1000000000" step="1" value="${ship.state === 'fixed' ? ship.kop / 100 : ''}"></label>`
          : ''
      }
      <label class="fieldset"><span class="fieldlabel">Комментарий для покупателя — необязательно</span><input class="field" name="terms_comment" maxlength="300" placeholder="Например: уточнили количество часов"></label>
      <p class="unit-total-v122" role="status" aria-live="polite" data-terms-preview-v122></p>
      <p class="qa-error" role="alert" data-terms-error-v122 hidden></p>
      <button class="btn block" type="submit" data-main-action-v51 data-terms-send-v122>Отправить покупателю на согласование</button>
      <button class="btn ghost block" type="button" data-on-click="openDealFlow('${id}')">Вернуться к сделке</button></form>`;
  }
  function readTerms(form, s) {
    const el = form.elements,
      unit = el.terms_unit.value,
      goods = !!el.terms_delivery;
    const plan = U.compose({
      unit,
      unitPrice: el.price_unit.value,
      count: el.terms_count.value,
      hours: el.terms_hours.value,
      kit: el.terms_kit.value,
      quantity: Number(s.quantity) || 1,
      extras: el.terms_extras.value,
      extrasCost: el.price_extras.value
    });
    if (plan.error) return { plan };
    const terms = { unit, extras: String(el.terms_extras.value || '').trim() || null };
    if (unit === 'job') terms.total = U.moneyText(plan.priceKop);
    else terms.unit_price = U.moneyText(plan.rateKop);
    if (unit === 'kit') {
      terms.count = String(plan.count);
      terms.kit = String(el.terms_kit.value).trim();
    }
    if (unit === 'hour') terms.hours = plan.hours === null ? '' : String(plan.hours);
    if (terms.extras && plan.extrasKop !== null && plan.extrasKop !== undefined)
      terms.extras_cost = U.moneyText(plan.extrasKop);
    if (goods && el.terms_delivery.value) {
      terms.delivery = el.terms_delivery.value;
      if (terms.delivery !== 'Самовывоз') {
        terms.shipping = el.terms_shipping.value;
        if (terms.shipping === 'fixed') {
          const cost = String(el.price_shipping.value || '').trim();
          if (!/^\d{1,10}$/.test(cost) || Number(cost) > 1000000000)
            return {
              plan: { error: 'Стоимость доставки — целое число рублей от 0 до 1 000 000 000', field: 'shipping' }
            };
          terms.shipping_cost = cost;
        }
      }
    }
    return { plan, terms };
  }
  function syncTerms(form, s) {
    const el = form.elements,
      unit = el.terms_unit.value,
      delivery = el.terms_delivery?.value || '';
    const on = {
      piece: unit === 'piece',
      count: unit === 'kit',
      kit: unit === 'kit',
      hours: unit === 'hour',
      shipping: !!delivery && delivery !== 'Самовывоз',
      shipping_cost: !!delivery && delivery !== 'Самовывоз' && el.terms_shipping?.value === 'fixed'
    };
    for (const row of form.querySelectorAll('[data-terms-row-v122]')) {
      row.hidden = !on[row.dataset.termsRowV122];
      const input = row.querySelector('input,select');
      if (input) input.disabled = row.hidden;
    }
    form.querySelector('[data-terms-price-label-v122]').textContent =
      { piece: 'Цена за штуку, ₽', kit: 'Цена за комплект, ₽', hour: 'Ставка за час, ₽', job: 'Цена за всю работу, ₽' }[
        unit
      ] || 'Цена, ₽';
    const { plan } = readTerms(form, s),
      preview = form.querySelector('[data-terms-preview-v122]');
    const text = plan.error
      ? String(el.price_unit.value || '').trim() && unit && plan.field !== 'price'
        ? plan.error
        : ''
      : plan.open
        ? 'Итоговая сумма не определена: часы не согласованы. Покупатель увидит ставку за час.'
        : `Цена: ${U.rub(plan.priceKop)}${unit === 'hour' ? ' — предполагаемая сумма' : ''}. Доставка и дополнительные услуги показываются отдельно.`;
    if (preview.textContent !== text) preview.textContent = text;
    preview.classList.toggle('bad', !!plan.error && !!text);
  }
  async function propose(id) {
    if (!me()) return;
    view('deal-terms:' + id, () => propose(id));
    modal({
      title: 'Изменить условия сделки',
      body: `<section id="termsHostV122" class="loader" data-workspace-private>Загрузка…</section>`
    });
    const host = document.getElementById('termsHostV122'),
      actor = me();
    let s;
    try {
      s = await dealGet(id);
    } catch (error) {
      if (host.isConnected && me() === actor)
        host.innerHTML = `<p role="alert" class="qa-error">${safe(explain(error, false))}</p><button type="button" class="btn ghost" data-on-click="gimiSummaryV122.propose('${safe(id)}')">Повторить</button>`;
      return;
    }
    if (!host.isConnected || me() !== actor) return;
    host.className = '';
    if (!s.can_propose) {
      host.innerHTML = `<p class="notice">${s.pending ? 'Покупатель ещё не ответил на прежнее предложение. Отзови его, чтобы отправить новое.' : s.role !== 'seller' ? 'Изменить условия предлагает продавец.' : 'На этом этапе условия уже не меняются.'}</p><button type="button" class="btn ghost block" data-on-click="openDealFlow('${safe(id)}')">Вернуться к сделке</button>`;
      return;
    }
    if (draft.deal !== id || !draft.key) {
      draft.deal = id;
      draft.key = uuid();
    }
    host.innerHTML = proposeMarkup(s);
    const form = host.querySelector('form'),
      error = form.querySelector('[data-terms-error-v122]'),
      button = form.querySelector('[data-terms-send-v122]');
    const sync = () => {
      try {
        syncTerms(form, s);
      } catch (e) {
        reportError('caught_error', 'summary-v122', 'syncTerms', e);
      }
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    sync();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      const { plan, terms } = readTerms(form, s);
      if (plan.error) {
        alertBox(error, plan.error);
        const field =
          form.elements[
            {
              unit: 'terms_unit',
              price: 'price_unit',
              count: 'terms_count',
              kit: 'terms_kit',
              hours: 'terms_hours',
              extras: 'terms_extras',
              extrasCost: 'price_extras',
              shipping: 'price_shipping'
            }[plan.field] || 'price_unit'
          ];
        try {
          field.setAttribute('aria-invalid', 'true');
          field.focus();
        } catch {
          /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
        }
        return;
      }
      for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
      form.dataset.busy = '1';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      alertBox(error, '');
      try {
        keep(
          await call('gimi_deal_terms_v122', 'propose', {
            deal_id: id,
            revision: s.revision,
            key: draft.key,
            terms,
            comment: String(form.elements.terms_comment.value || '').trim()
          })
        );
        if (me() !== actor) return;
        draft.key = null;
        say('Отправлено покупателю. Условия изменятся только после его согласия.');
        reopenDeal(id);
      } catch (problem) {
        if (me() !== actor || !form.isConnected) return;
        alertBox(
          error,
          explain(problem, true),
          stale(problem)
            ? ` <button type="button" class="mini-link" data-on-click="gimiSummaryV122.propose('${safe(id)}')">Открыть условия заново</button>`
            : ''
        );
      } finally {
        delete form.dataset.busy;
        if (button.isConnected) {
          button.disabled = false;
          button.removeAttribute('aria-busy');
        }
      }
    });
  }
  async function withdraw(id, button) {
    const s = dealStates.get(id),
      actor = me();
    if (!s?.pending || button.disabled) return;
    button.disabled = true;
    try {
      keep(await call('gimi_deal_terms_v122', 'withdraw', { deal_id: id, change_id: s.pending.id }));
      if (me() === actor) {
        say('Предложение отозвано. Действуют прежние условия.');
        reopenDeal(id);
      }
    } catch (error) {
      if (me() === actor) {
        say(explain(error, true));
        if (stale(error)) reopenDeal(id);
      }
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }

  /* ---------- Покупатель: «Проверь новые условия» ---------- */
  let rev = null; // { id, stamp, state, renewed, busy }
  function reviewMarkup(s, renewed) {
    const id = safe(s.deal_id),
      p = s.pending;
    if (!p)
      return `<section class="selection-summary-v58 summary-v122" data-terms-review-v122="${id}"><h3>${safe(s.title)}</h3><p class="notice" role="alert" data-terms-gone-v122>${renewed ? 'Пока сводка была открыта, продавец отозвал предложение или условия уже обновились. ' : ''}Сейчас нет изменений, которые ждут твоего ответа.</p>${termRows(dealTerms(s), s.category, s.quantity).html}</section><button type="button" class="btn block" data-on-click="openDealFlow('${id}')">Вернуться к сделке</button>`;
    const built = termRows(pendingNew(s), s.category, s.quantity),
      v = built.view,
      goods = v.goods;
    const loose = !v.clear || v.total.totalKop === null;
    return `<section class="selection-summary-v58 summary-v122" data-terms-review-v122="${id}" aria-labelledby="summaryTitleV122">
      <h3 id="summaryTitleV122">${safe(s.title)}</h3>
      <p class="small muted" data-summary-seller-v122>Продавец: ${safe(s.seller_name)}</p>
      ${renewed ? '<div class="summary-changed-v122" role="alert" data-summary-changed-v122><b>Условия изменились, пока сводка была открыта.</b> Ничего не принято. Проверь их заново.</div>' : ''}
      ${p.comment ? `<p class="small" data-terms-comment-v122>Комментарий продавца: ${safe(p.comment)}</p>` : ''}
      ${diffMarkup(pendingOld(s), pendingNew(s), s.category, s.quantity, 'Что меняется: было → стало') || '<p class="small">Меняется описание условий — сверь строки ниже.</p>'}
      <h4>Условия после принятия</h4>
      ${built.html}${unknownNotes(v, s.offer_id, false)}
      <div class="summary-now-v122" data-summary-now-v122><b>Что подтверждается сейчас</b><p>Ты принимаешь новые условия сделки: они заменят прежние для обеих сторон.</p><p class="small muted">Этап сделки не меняется. Оплата и получение этим шагом не подтверждаются.</p></div>
      <div class="summary-next-v122" data-summary-next-v122><b>Что будет дальше</b><ol><li>Сделка продолжится на новых условиях, прежние сохранятся в истории изменений.</li><li>${loose ? 'Неуточнённые расходы остаются открытыми — их можно зафиксировать следующим изменением.' : s.buyer_agreed && s.seller_agreed ? (goods ? 'Продавец передаёт товар, ты подтверждаешь получение.' : 'Продавец выполняет работу, ты принимаешь результат.') : 'Обе стороны подтверждают согласованные условия.'}</li></ol></div>
    </section>
    <div class="summary-actions-v122"><p class="qa-error summary-error-v122" role="alert" data-summary-error-v122 hidden></p>
      <button class="btn block" type="button" data-main-action-v51 data-terms-accept-v122 data-on-click="gimiSummaryV122.decide('accept',this)"${s.can_decide ? '' : ' disabled'}>Принять новые условия</button>
      <button class="btn ghost block" type="button" data-terms-decline-v122 data-on-click="gimiSummaryV122.decide('decline',this)"${s.can_decide ? '' : ' disabled'}>Отклонить — оставить прежние</button>
      <button class="btn ghost block" type="button" data-on-click="openChat('${safe(s.offer_id)}')">Уточнить в чате</button>
      <button class="btn ghost block" type="button" data-on-click="openDealFlow('${id}')">Вернуться к сделке</button></div>`;
  }
  async function review(id) {
    if (!me()) return;
    const ctx = (rev = { id, stamp: stamp(), state: null, busy: false });
    view('deal-review:' + id, () => review(id));
    modal({
      title: 'Проверь новые условия',
      body: '<div id="reviewHostV122" class="loader" data-workspace-private>Загрузка…</div>'
    });
    const host = document.getElementById('reviewHostV122');
    try {
      ctx.state = await dealGet(id);
    } catch (error) {
      if (rev === ctx && host.isConnected) {
        host.className = '';
        host.innerHTML = `<p role="alert" class="qa-error">${safe(explain(error, false))}</p><button type="button" class="btn ghost" data-on-click="gimiSummaryV122.review('${safe(id)}')">Повторить</button>`;
      }
      return;
    }
    if (rev !== ctx || !host.isConnected || !current(ctx.stamp)) return;
    host.className = '';
    host.innerHTML = reviewMarkup(ctx.state, false);
  }
  async function decide(action, button) {
    const ctx = rev,
      host = document.getElementById('reviewHostV122');
    if (!ctx?.state?.pending || ctx.busy || button.disabled || !host) return;
    if (!current(ctx.stamp)) return say('Аккаунт изменился. Открой сделку заново.');
    const error = host.querySelector('[data-summary-error-v122]'),
      s = ctx.state,
      id = ctx.id;
    ctx.busy = true;
    for (const b of host.querySelectorAll('[data-terms-accept-v122],[data-terms-decline-v122]')) b.disabled = true;
    button.setAttribute('aria-busy', 'true');
    alertBox(error, '');
    try {
      keep(await call('gimi_deal_terms_v122', action, { deal_id: id, change_id: s.pending.id, revision: s.revision }));
      if (rev !== ctx || !current(ctx.stamp)) return;
      rev = null;
      say(action === 'accept' ? 'Новые условия приняты.' : 'Изменение отклонено. Действуют прежние условия.');
      reopenDeal(id);
    } catch (problem) {
      if (rev !== ctx || !host.isConnected) return;
      if (stale(problem)) {
        // условия или предложение изменились: показать заново, ничего не принято
        try {
          ctx.state = await dealGet(id);
          if (rev === ctx && host.isConnected) {
            const same =
              ctx.state.pending && ctx.state.pending.id === s.pending.id && ctx.state.revision === s.revision;
            host.innerHTML = reviewMarkup(ctx.state, !same);
            if (same) alertBox(host.querySelector('[data-summary-error-v122]'), explain(problem, true));
          }
        } catch (again) {
          alertBox(error, explain(again, true));
        }
      } else
        alertBox(
          error,
          offline(problem)
            ? `Нет связи с сервером: ответ не отправлен или не дошёл. Нажми кнопку ещё раз — дважды действие не выполнится.`
            : explain(problem, true)
        );
    } finally {
      ctx.busy = false;
      if (button.isConnected) button.removeAttribute('aria-busy');
      if (rev === ctx && host.isConnected)
        for (const b of host.querySelectorAll('[data-terms-accept-v122],[data-terms-decline-v122]'))
          b.disabled = !ctx.state?.can_decide;
    }
  }

  /* ---------- «Подтвердить согласованные условия»: сводка и сверка версии ---------- */
  let agr = null; // { id, stamp, state, busy }
  function agreeMarkup(s, renewed) {
    const id = safe(s.deal_id),
      built = termRows(dealTerms(s), s.category, s.quantity),
      v = built.view,
      mineAgreed = s.role === 'buyer' ? s.buyer_agreed : s.seller_agreed;
    const loose = !v.clear || v.total.totalKop === null,
      other = s.role === 'buyer' ? 'продавец' : 'покупатель',
      otherAgreed = s.role === 'buyer' ? s.seller_agreed : s.buyer_agreed;
    const block = s.pending
      ? `<p class="summary-block-v122" role="alert" data-summary-blocker-v122="pending"><b>Подтвердить сейчас нельзя.</b> ${s.role === 'buyer' ? 'Продавец предложил изменить условия — сначала ответь на это предложение.' : 'Покупатель ещё не ответил на предложенное изменение условий.'} ${s.role === 'buyer' ? `<button type="button" class="mini-link" data-on-click="gimiSummaryV122.review('${id}')">Проверить изменения</button>` : `<button type="button" class="mini-link" data-on-click="openDealFlow('${id}')">Вернуться к сделке</button>`}</p>`
      : !s.open || s.stage !== 'selected' || mineAgreed
        ? `<p class="summary-block-v122" role="status" data-summary-blocker-v122="done">${mineAgreed ? 'Ты уже подтверждаешь эти условия.' : 'На этом этапе подтверждение условий не требуется.'}</p>`
        : '';
    return `<section class="selection-summary-v58 summary-v122" data-terms-agree-v122="${id}" aria-labelledby="summaryTitleV122">
      <h3 id="summaryTitleV122">${safe(s.title)}</h3>
      <p class="small muted" data-summary-seller-v122>Продавец: ${safe(s.seller_name)}</p>
      ${renewed ? '<div class="summary-changed-v122" role="alert" data-summary-changed-v122><b>Условия сделки изменились, пока сводка была открыта.</b> Ничего не подтверждено. Проверь их заново.</div>' : ''}
      ${block}${built.html}${unknownNotes(v, s.offer_id, s.role === 'buyer')}
      <div class="summary-now-v122" data-summary-now-v122><b>Что подтверждается сейчас</b><p>Ты принимаешь условия сделки из этой сводки${s.revision > 1 ? ` (версия ${Number(s.revision)})` : ''}.</p><p class="small muted">Оплата и получение этим шагом не подтверждаются.${loose ? ' В условиях есть неуточнённое — лучше зафиксировать это до подтверждения.' : ''}</p></div>
      <div class="summary-next-v122" data-summary-next-v122><b>Что будет дальше</b><ol><li>${otherAgreed ? 'Условия будут согласованы обеими сторонами.' : `Свои условия должен подтвердить и ${other}.`}</li><li>${v.goods ? 'Затем продавец передаёт товар, покупатель подтверждает получение.' : 'Затем продавец выполняет работу, покупатель принимает результат.'}</li></ol></div>
    </section>
    <div class="summary-actions-v122"><p class="qa-error summary-error-v122" role="alert" data-summary-error-v122 hidden></p>
      <button class="btn block" type="button" data-main-action-v51 data-terms-agree-confirm-v122 data-on-click="gimiSummaryV122.agree(this)"${block ? ' disabled' : ''}>Подтвердить условия</button>
      <button class="btn ghost block" type="button" data-on-click="openChat('${safe(s.offer_id)}')">Уточнить в чате</button>
      <button class="btn ghost block" type="button" data-on-click="openDealFlow('${id}')">Вернуться к сделке</button></div>`;
  }
  function openAgree(state) {
    const id = state.deal_id,
      ctx = (agr = { id, stamp: stamp(), state, busy: false });
    view('deal-agree:' + id, async () => {
      try {
        openAgree(await dealGet(id));
      } catch {
        reopenDeal(id);
      }
    });
    modal({
      title: 'Проверь условия перед подтверждением',
      body: `<div id="agreeHostV122" data-workspace-private>${agreeMarkup(ctx.state, false)}</div>`
    });
  }
  /* 164.3.75 (аудит, п. 048): условия не менялись после выбора — они уже на экране сделки, отдельное окно не нужно.
     Изменились (версия больше первой), ждут ответа или этап уже другой — окно с полной сводкой. */
  const needsReview = s =>
    Number(s.revision) > 1 ||
    !!s.pending ||
    !s.open ||
    s.stage !== 'selected' ||
    !!(s.role === 'buyer' ? s.buyer_agreed : s.seller_agreed);
  /* 164.3.118 (п. 749): способ получения не назван — перед подтверждением один короткий вопрос прямо в карточке сделки.
     Ответ продавца становится предложением условий (покупатель его принимает), ответ покупателя — сообщением в переписке;
     «Договоримся в чате» — одно нажатие. Способ известен — вопроса нет. */
  const noWay = s => isGoods(s.category) && U.shipping(s.description).state === 'unset';
  let asked = null; // { state, button }
  function askWay(state, button) {
    asked = { state, button };
    const host = button.closest('.deal-next-v36') || button.parentElement,
      way = (name, text) =>
        `<button type="button" class="btn ghost block" data-action="deal-way" data-way="${name}">${text}</button>`;
    host.querySelector('.deal-way-v164')?.remove();
    button.insertAdjacentHTML(
      'afterend',
      `<form class="deal-way-v164" data-action-submit="deal-way-cost" novalidate><b tabindex="-1">Как передадите товар?</b>${way('pickup', 'Самовывоз')}${way('ship', 'Доставка')}
        <div class="deal-way-cost-v164" hidden><label class="field"><span>Сколько стоит доставка, ₽</span><input name="cost" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="0 — бесплатно"></label><button class="btn block">Подтвердить условия</button></div>${way('chat', 'Договоримся в чате')}</form>`
    );
    button.hidden = true;
    host.querySelector('.deal-way-v164 b').focus({ preventScroll: true });
    host.querySelector('.deal-way-v164').scrollIntoView({ block: 'nearest' });
  }
  gimmiCore.actions.on('deal-way', el => {
    if (!asked) return;
    if (el.dataset.way !== 'ship') return void agreeNow(asked.state, el, { way: el.dataset.way });
    const box = el.closest('form').querySelector('.deal-way-cost-v164');
    box.hidden = false;
    box.querySelector('input').focus();
  });
  gimmiCore.actions.on('deal-way-cost', (form, event) => {
    event.preventDefault();
    if (!asked) return;
    const field = form.elements.cost,
      text = field.value.replace(/\s/g, '');
    if (!/^\d{1,10}$/.test(text) || Number(text) > 1e9) return fieldErrorV54(field, 'Целое число рублей; бесплатно — 0');
    void agreeNow(asked.state, form.querySelector('.deal-way-cost-v164 .btn'), { way: 'ship', cost: Number(text) });
  });
  /* Условия уже подтверждены: передать второй стороне способ получения. Возвращает текст сообщения. */
  async function sendWay(state, { way, cost }) {
    if (way === 'chat') return 'Цена согласована, доставку решите в чате.';
    try {
      if (state.role === 'seller') {
        const terms =
          way === 'pickup'
            ? { delivery: 'Самовывоз' }
            : { delivery: 'Доставка', shipping: cost ? 'fixed' : 'free', ...(cost ? { shipping_cost: String(cost) } : {}) };
        const now = dealStates.get(state.deal_id) || state;
        keep(
          await call('gimi_deal_terms_v122', 'propose', {
            deal_id: state.deal_id,
            revision: now.revision,
            key: crypto.randomUUID(),
            terms,
            comment: ''
          })
        );
        return 'Условия подтверждены. Способ получения отправлен покупателю — он его примет или отклонит.';
      }
      const body =
        way === 'pickup' ? 'Получение: заберу самовывозом.' : 'Получение: доставка' + (cost ? ' за ' + U.rub(cost * 100) : ', бесплатно') + '.';
      const { error } = await db.from('messages').insert({ offer_id: state.offer_id, sender_id: me(), body });
      if (error) throw error;
      return 'Условия подтверждены. Продавцу написали: «' + body + '»';
    } catch (e) {
      gimmiCore.report('deal_way', 'summary-v122', e);
      return 'Условия подтверждены, но способ получения не отправился — напиши о нём в чате.';
    }
  }
  async function agreeNow(state, button, way) {
    const mark = stamp();
    if (button) button.disabled = true;
    try {
      keep(await call('gimi_deal_terms_v122', 'agree', { deal_id: state.deal_id, revision: state.revision, flow_revision: state.flow_revision }));
      if (!current(mark)) return;
      const text = way ? await sendWay(state, way) : 'Условия подтверждены.';
      asked = null;
      if (!current(mark)) return;
      say(text);
      return reopenDeal(state.deal_id);
    } catch (problem) {
      if (!current(mark)) return;
      if (offline(problem)) return say('Нет связи с сервером: нажми ещё раз — дважды подтверждение не сохранится.');
      try {
        openAgree(await dealGet(state.deal_id)); // за это время условия или этап изменились — показываем актуальное
      } catch (again) {
        say(explain(again, true));
      }
    } finally {
      if (button?.isConnected) button.disabled = false;
    }
  }
  async function agree(button) {
    const ctx = agr,
      host = document.getElementById('agreeHostV122');
    if (!ctx || ctx.busy || button.disabled || !host) return;
    if (!current(ctx.stamp)) return say('Аккаунт изменился. Открой сделку заново.');
    const error = host.querySelector('[data-summary-error-v122]'),
      s = ctx.state,
      id = ctx.id;
    ctx.busy = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    alertBox(error, '');
    try {
      keep(
        await call('gimi_deal_terms_v122', 'agree', {
          deal_id: id,
          revision: s.revision,
          flow_revision: s.flow_revision
        })
      );
      if (agr !== ctx || !current(ctx.stamp)) return;
      agr = null;
      say('Условия подтверждены.');
      reopenDeal(id);
    } catch (problem) {
      if (agr !== ctx || !host.isConnected) return;
      if (offline(problem)) {
        alertBox(
          error,
          'Нет связи с сервером: подтверждение не отправлено или ответ не дошёл. Нажми кнопку ещё раз — дважды оно не сохранится.'
        );
        return;
      }
      try {
        // этап или условия изменились: показать актуальное, ничего не подтверждено
        const fresh = await dealGet(id);
        if (agr !== ctx || !host.isConnected) return;
        const renewed =
          fresh.revision !== s.revision ||
          U.kop(Number(fresh.price).toFixed(2)) !== U.kop(Number(s.price).toFixed(2)) ||
          fresh.description !== s.description ||
          !!fresh.pending !== !!s.pending;
        ctx.state = fresh;
        host.innerHTML = agreeMarkup(fresh, renewed);
        if (!renewed) alertBox(host.querySelector('[data-summary-error-v122]'), explain(problem, true));
      } catch (again) {
        alertBox(error, explain(again, true));
      }
    } finally {
      ctx.busy = false;
      const now = host.isConnected ? host.querySelector('[data-terms-agree-confirm-v122]') : null;
      if (button.isConnected) {
        button.removeAttribute('aria-busy');
        button.disabled = false;
      }
      if (now && agr === ctx) now.disabled = !!host.querySelector('[data-summary-blocker-v122]');
    }
  }
  if (typeof updateDealFlow === 'function') {
    const base = updateDealFlow;
    updateDealFlow = function (id, step, revision, button) {
      if (step !== 'agree' || unavailable || !me()) return base.apply(this, arguments);
      if (button?.disabled) return;
      const self = this,
        args = arguments,
        actor = me();
      if (button) button.disabled = true;
      return dealGet(id).then(
        state => {
          if (button?.isConnected) button.disabled = false;
          if (me() !== actor) return;
          if (needsReview(state)) return openAgree(state);
          return button?.isConnected && noWay(state) ? askWay(state, button) : agreeNow(state, button);
        },
        error => {
          if (button?.isConnected) button.disabled = false;
          if (me() !== actor) return;
          if (missing(error)) {
            unavailable = true;
            return base.apply(self, args);
          }
          say(explain(error, false));
        }
      );
    };
  }
  /* Уведомление «Продавец предложил изменить условия сделки» требует ответа покупателя. */
  if (typeof noticeNeedsReplyV36 === 'function') {
    const base = noticeNeedsReplyV36;
    noticeNeedsReplyV36 = function (n) {
      return (
        base.apply(this, arguments) || (!!n && !n.read_at && n.title === 'Продавец предложил изменить условия сделки')
      );
    };
  }

  window.gimiSummaryV122 = {
    termsForOffer,
    propose,
    withdraw,
    review,
    decide,
    agree,
    reload(button) {
      const host = button?.closest('[data-deal-terms-v122]');
      if (host) {
        host.innerHTML = '<h3>Условия сделки</h3><p class="small muted" role="status">Загружаем условия…</p>';
        void loadDealTerms(host);
      }
    }
  };
})();
