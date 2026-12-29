/* Гимми v119 — наличие в предложении: «В наличии», «Под заказ», «Сейчас нет, ожидается».
   Продавец указывает предполагаемую дату или период поступления товара к себе и комментарий, может обновить срок
   или отметить поступление. Покупатель отвечает «Готов ждать» или «Нужен раньше» — это не выбор продавца.
   Данные и проверки на сервере (gimi_offer_availability_v119); здесь только показ и отправка.
   Старые предложения без данных показываются нейтрально: «Наличие уточняется». */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const LABEL = { in_stock: 'В наличии', to_order: 'Под заказ', expected: 'Сейчас нет, ожидается' };
  const FROM_FORM = { 'В наличии': 'in_stock', 'Под заказ': 'to_order', 'Ожидается поставка': 'expected' };
  const MONTHS = [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря'
  ];
  const TITLES = new Set([
    'Продавец изменил срок поступления',
    'Товар поступил к продавцу',
    'Продавец обновил наличие',
    'Продавец указал наличие',
    'Покупатель готов ждать',
    'Покупателю нужно раньше'
  ]);
  const cache = new Map(); // id предложения → состояние с сервера
  const asked = new Map(); // id предложения → когда запрашивали
  let queue = new Set(),
    timer = null,
    unavailable = false,
    serverToday = '',
    lastUser = null;
  /* Смена аккаунта: чужие данные о наличии не остаются в памяти и не попадают в карточки. Проверяется при каждом показе. */
  const fresh = () => {
    const now = me();
    if (now !== lastUser) {
      lastUser = now;
      cache.clear();
      asked.clear();
      queue.clear();
    }
  };

  /* Даты приходят как ГГГГ-ММ-ДД и показываются как календарные: без пересчёта часовых поясов. */
  const parts = text => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
    return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
  };
  function period(from, to) {
    const a = parts(from),
      b = parts(to);
    if (!a) return '';
    /* Внутри одной даты пробелы неразрывные: длинный период переносится только на тире. */
    const N = '\u00A0';
    if (!b || to === from) return `${a.d}${N}${MONTHS[a.m - 1]}${N}${a.y}`;
    if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
    if (a.y === b.y) return `${a.d}${N}${MONTHS[a.m - 1]} — ${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
    return `${a.d}${N}${MONTHS[a.m - 1]}${N}${a.y} — ${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
  }
  const brief = item =>
    item?.status === 'expected'
      ? `${LABEL.expected}: ${period(item.expected_from, item.expected_to)}`
      : LABEL[item?.status] || 'Наличие уточняется';
  const moment = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  const localToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const textTerm = offer => {
    try {
      return (typeof offerTerms === 'function' && offerTerms(offer).availability) || '';
    } catch {
      return '';
    }
  };
  const isGoods = offer => {
    try {
      const request = typeof requests !== 'undefined' ? requests.find(r => r.id === offer?.request_id) : null;
      return !request || typeof offerGoodsCategory !== 'function' || offerGoodsCategory(request.category);
    } catch {
      return true;
    }
  };
  const offerById = id => (typeof offers !== 'undefined' ? offers.find(o => o.id === id) : null);
  const missing = error =>
    ['PGRST202', '42883'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const reason = error => {
    const text = String(error?.message || '');
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(text))
      return 'Нет связи с сервером. Проверь интернет и повтори — повтор безопасен.';
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повтори попытку.';
  };

  async function rpc(action, data) {
    const { data: result, error } = await db.rpc('gimi_offer_availability_v119', { p_action: action, p_data: data });
    if (error) throw error;
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }
  function keep(item) {
    if (item?.offer_id) cache.set(item.offer_id, item);
    return item;
  }
  function want(id, force = false) {
    fresh();
    if (!me() || unavailable || !id) return;
    if (!force && Date.now() - (asked.get(id) || 0) < 30000) return;
    asked.set(id, Date.now());
    queue.add(id);
    clearTimeout(timer);
    timer = setTimeout(flush, 40);
  }
  async function flush() {
    const ids = [...queue].slice(0, 60);
    queue = new Set([...queue].slice(60));
    if (!ids.length) return;
    const who = me();
    try {
      const result = await rpc('get', { offer_ids: ids });
      if (me() !== who) return;
      serverToday = result.today || serverToday;
      const got = new Set();
      for (const item of result.items || []) {
        keep(item);
        got.add(item.offer_id);
      }
      for (const id of ids)
        if (!got.has(id)) cache.set(id, { offer_id: id, status: null, role: null, active: false, history: [] });
      paint(ids);
      gimmiCore.hooks.run('availability:loaded'); // п. 808: строки предложений и сравнение
    } catch (error) {
      if (missing(error)) {
        unavailable = true;
        for (const host of document.querySelectorAll('[data-avail-v119]')) host.hidden = true;
      }
      for (const id of ids) asked.delete(id);
    }
    if (queue.size) timer = setTimeout(flush, 40);
  }
  async function loadRequest(requestId) {
    fresh();
    if (!me() || unavailable || !requestId) return;
    const who = me();
    try {
      const result = await rpc('get', { request_id: requestId });
      if (me() !== who) return;
      serverToday = result.today || serverToday;
      for (const item of result.items || []) {
        keep(item);
        asked.set(item.offer_id, Date.now());
      }
    } catch (error) {
      if (missing(error)) unavailable = true;
    }
  }

  /* ---------- Блок в карточке предложения ---------- */
  function answerArea(item) {
    if (item.status !== 'expected') return '';
    const now = period(item.expected_from, item.expected_to),
      answer = item.answer;
    const was = answer?.previous
      ? answer.previous.status === 'expected'
        ? period(answer.previous.expected_from, answer.previous.expected_to)
        : (LABEL[answer.previous.status] || '').toLowerCase()
      : '';
    if (item.role === 'seller') {
      if (!answer) return `<p class="avail-answer-v119 small">Покупатель ещё не ответил, готов ли ждать.</p>`;
      if (answer.stale)
        return `<p class="avail-answer-v119 small"><b>Ждём подтверждения покупателя.</b> На прежний срок${was ? ' (' + safe(was) + ')' : ''} он ответил: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}. После изменения срока ответ нужно подтвердить заново.</p>`;
      return `<p class="avail-answer-v119 small"><b>${answer.answer === 'wait' ? 'Покупатель готов ждать' : 'Покупателю нужно раньше'}</b> · ответ от ${safe(moment(answer.answered_at))}. Это не выбор продавца.</p>`;
    }
    if (item.role !== 'buyer') return '';
    const buttons = (first = 'Готов ждать') =>
      `<div class="avail-actions-v119"><button type="button" class="btn small" data-avail-act="wait">${first}</button><button type="button" class="btn ghost small" data-avail-act="sooner">Нужен раньше</button></div>`;
    const hint = '<p class="small muted">Ответ увидит продавец. Это не выбор продавца и не покупка.</p>';
    if (!item.active)
      return answer && !answer.stale
        ? `<p class="avail-answer-v119 small">Твой ответ: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}.</p>`
        : '';
    if (item.overdue)
      return `<p class="avail-answer-v119 small">Ответить можно будет, когда продавец уточнит дату.</p><div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="chat">Спросить продавца в чате</button></div>`;
    if (answer?.stale)
      return `<div class="notice small avail-changed-v119" role="status"><b>Продавец изменил срок.</b> Было: ${safe(was || 'не указано')} → стало: ${safe(now)}.<br>${answer.answer === 'wait' ? 'Твой ответ «Готов ждать» на прежний срок. Подтверди, что ждать по-прежнему удобно.' : 'Твой ответ «Нужен раньше» на прежний срок. Подходит ли новый?'}</div>${buttons(answer.answer === 'wait' ? 'Подтверждаю: готов ждать' : 'Готов ждать')}${hint}`;
    if (answer)
      return `<p class="avail-answer-v119 small"><b>Твой ответ: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}.</b> Продавец его видит.</p><div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="${answer.answer === 'wait' ? 'sooner' : 'wait'}">${answer.answer === 'wait' ? 'Изменить: нужен раньше' : 'Изменить: готов ждать'}</button></div>${hint}`;
    return `<p class="avail-answer-v119 small"><b>Подходит ли тебе срок?</b></p>${buttons()}${hint}`;
  }
  function manageArea(item, offer) {
    if (item.role !== 'seller' || !item.active) return '';
    const overdue = item.overdue
      ? '<p class="small avail-answer-v119">Обнови дату или отметь, что товар поступил — покупатель видит, что срок требует уточнения.</p>'
      : '';
    return `${overdue}<div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="edit">${item.status ? (item.status === 'expected' ? 'Изменить срок' : 'Изменить наличие') : 'Указать наличие'}</button>${item.status === 'expected' ? '<button type="button" class="btn small" data-avail-act="arrived">Товар поступил</button>' : ''}</div>`;
  }
  function inner(offer) {
    const item = cache.get(offer.id),
      fallback = textTerm(offer);
    if (!item)
      return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><span>Наличие: ${safe(fallback || 'уточняется')}</span></div>`;
    if (!item.status) {
      return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><span>${fallback ? 'Наличие: ' + safe(fallback === 'Ожидается поставка' ? 'ожидается, срок уточняется' : fallback.toLowerCase()) : 'Наличие уточняется'}</span></div>${item.role === 'buyer' && item.active && !fallback ? '<p class="small muted">Продавец не указал, есть ли товар. Спроси в чате.</p>' : ''}${manageArea(item, offer)}`;
    }
    const expected = item.status === 'expected';
    const agreed =
      item.agreed &&
      (item.agreed.status !== item.status ||
        item.agreed.expected_from !== item.expected_from ||
        item.agreed.expected_to !== item.expected_to)
        ? `<p class="small muted">При выборе продавца было: ${safe(brief(item.agreed).toLowerCase())}.</p>`
        : '';
    return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><b>${LABEL[item.status]}</b>${item.status === 'in_stock' && item.arrived_at ? `<span class="small muted"> · поступил ${safe(moment(item.arrived_at))}</span>` : ''}</div>
      ${expected ? `<p class="avail-term-v119">Предполагаемая дата поступления к продавцу: <b>${safe(period(item.expected_from, item.expected_to))}</b></p>` : ''}
      ${expected && item.overdue ? '<p class="notice small avail-overdue-v119" role="status"><b>Срок поступления требует уточнения.</b> Указанная дата прошла, продавец её ещё не обновил.</p>' : ''}
      ${expected ? '<p class="small muted">Дата предполагаемая и может измениться. Это срок поступления товара к продавцу, а не доставки тебе — получение и доставка указаны в условиях предложения.</p>' : ''}
      ${item.note ? `<p class="avail-note-v119 small"><span class="muted">Комментарий продавца:</span> ${safe(item.note)}</p>` : ''}
      ${agreed}${answerArea(item)}${manageArea(item, offer)}
      ${item.history?.length > 1 ? '<button type="button" class="mini-link" data-avail-act="history">История наличия</button>' : ''}`;
  }
  const stateName = id => {
    const item = cache.get(id);
    return !item?.status ? 'unknown' : item.status === 'expected' && item.overdue ? 'overdue' : item.status;
  };
  function hostMarkup(offer) {
    return `<section class="avail-v119" data-avail-v119="${safe(offer.id)}" data-state="${stateName(offer.id)}" aria-label="Наличие товара">${inner(offer)}</section>`;
  }
  function paint(ids) {
    for (const id of ids) {
      const offer = offerById(id) || { id };
      for (const host of document.querySelectorAll(`[data-avail-v119="${CSS.escape(id)}"]`)) {
        const item = cache.get(id);
        if (!item?.status && !textTerm(offer) && !isGoods(offer)) {
          host.hidden = true;
          continue;
        }
        host.hidden = false;
        host.dataset.state = stateName(id);
        host.innerHTML = inner(offer);
        /* Точные данные показаны блоком: строку «Наличие» из текста описания в этой карточке не дублируем. */
        if (item?.status)
          for (const row of host.closest('[data-offer-id]')?.querySelectorAll('.spec-list-v51 > div') || [])
            if (row.querySelector('dt')?.textContent.trim() === 'Наличие') row.remove();
      }
      for (const cell of document.querySelectorAll(`[data-avail-cell-v119="${CSS.escape(id)}"]`))
        cell.innerHTML = cellMarkup(offer);
      for (const line of document.querySelectorAll(`[data-avail-select-v119="${CSS.escape(id)}"]`))
        line.outerHTML = selectMarkup(offer);
    }
  }
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer) {
      const html = base.apply(this, arguments);
      fresh();
      if (!offer?.id || typeof html !== 'string' || unavailable || !me()) return html;
      try {
        want(offer.id);
        if (!cache.get(offer.id)?.status && !textTerm(offer) && !isGoods(offer)) return html;
        const template = document.createElement('template');
        template.innerHTML = html;
        const card = template.content.firstElementChild;
        if (!card) return html;
        const block = document.createElement('template');
        block.innerHTML = hostMarkup(offer);
        const anchor = card.querySelector('[data-alt-flag-v117]') || card.querySelector('.offer-brief-v59');
        if (anchor) anchor.after(block.content.firstElementChild);
        else card.prepend(block.content.firstElementChild);
        /* Точные данные о наличии уже показаны блоком выше: строку из текста описания не дублируем. */
        if (cache.get(offer.id)?.status)
          for (const row of card.querySelectorAll('.spec-list-v51 > div'))
            if (row.querySelector('dt')?.textContent.trim() === 'Наличие') row.remove();
        return card.outerHTML;
      } catch {
        return html;
      }
    };
  }

  /* ---------- Действия в блоке ---------- */
  const armed = new WeakMap();
  async function act(button) {
    const host = button.closest('[data-avail-v119]'),
      id = host?.dataset.availV119,
      action = button.dataset.availAct;
    if (!id || !action) return;
    if (action === 'chat') {
      if (typeof openChat === 'function') openChat(id);
      return;
    }
    if (action === 'history') return openHistory(id);
    if (action === 'edit') return openEditor(id);
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const item = cache.get(id);
    if (!item) return;
    if (action === 'arrived' && armed.get(button) !== true) {
      /* Подтверждение вторым нажатием: отметка сразу уйдёт покупателю уведомлением. */
      armed.set(button, true);
      button.textContent = 'Подтвердить: товар поступил';
      button.setAttribute('aria-live', 'polite');
      setTimeout(() => {
        if (button.isConnected && armed.get(button)) {
          armed.delete(button);
          button.textContent = 'Товар поступил';
        }
      }, 7000);
      return;
    }
    const buttons = [...host.querySelectorAll('button')];
    buttons.forEach(b => {
      b.disabled = true;
    });
    host.setAttribute('aria-busy', 'true');
    const who = me();
    try {
      const result =
        action === 'arrived'
          ? await rpc('arrived', { offer_id: id })
          : await rpc('answer', { offer_id: id, answer: action, term_revision: item.term_revision });
      if (me() !== who) return;
      keep(result);
      paint([id]);
      say(
        action === 'arrived'
          ? result.changed
            ? 'Отмечено: товар поступил. Покупатель получит уведомление'
            : 'Поступление уже отмечено'
          : result.changed
            ? 'Ответ отправлен продавцу'
            : 'Ответ уже сохранён'
      );
    } catch (error) {
      if (me() !== who) return;
      if (error?.code === '40001') {
        say(reason(error));
        asked.delete(id);
        want(id, true);
      } else {
        say(reason(error));
        if (host.isConnected) {
          host.removeAttribute('aria-busy');
          buttons.forEach(b => {
            b.disabled = false;
          });
        }
      }
      return;
    }
    host.removeAttribute('aria-busy');
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-avail-act]');
    if (button && !button.disabled) {
      event.preventDefault();
      act(button);
    }
  });

  /* ---------- Продавец: правка наличия ---------- */
  function fieldsMarkup(item, prefix = 'avail') {
    const status = item?.status || '';
    return `<label class="fieldset is-block"><span class="fieldlabel">Наличие</span><select class="field" name="${prefix}_status" required>
        <option value=""${status ? '' : ' selected'} disabled>Выбери</option>${Object.entries(LABEL)
          .map(([key, label]) => `<option value="${key}"${status === key ? ' selected' : ''}>${label}</option>`)
          .join('')}</select></label>
      ${datesMarkup(item, prefix)}`;
  }
  function datesMarkup(item, prefix = 'avail') {
    const min = serverToday && serverToday < localToday() ? serverToday : localToday();
    return `<div class="avail-dates-v119" data-avail-dates-v119 hidden>
        <div class="avail-dates-row-v119">
          <label class="fieldset"><span class="fieldlabel">Ожидается с</span><input class="field" type="date" name="${prefix}_from" min="${min}" value="${safe(item?.expected_from || '')}" disabled></label>
          <label class="fieldset"><span class="fieldlabel">по — необязательно</span><input class="field" type="date" name="${prefix}_to" min="${min}" value="${safe(item?.expected_to || '')}" disabled></label>
        </div>
        <p class="small muted">Укажи предполагаемую дату или период, когда товар поступит к тебе. Покупатель увидит, что дата предполагаемая. Срок доставки покупателю указывается отдельно — в условиях получения.</p>
      </div>
      <label class="fieldset avail-note-field-v119" data-avail-note-v119 hidden><span class="fieldlabel">Комментарий о наличии — необязательно</span><input class="field" name="${prefix}_note" maxlength="300" value="${safe(item?.note || '')}" placeholder="Например: едет со склада поставщика" disabled></label>`;
  }
  function syncDates(scope, status) {
    const box = scope.querySelector('[data-avail-dates-v119]'),
      note = scope.querySelector('[data-avail-note-v119]');
    if (!box) return;
    const expected = status === 'expected';
    box.hidden = !expected;
    for (const input of box.querySelectorAll('input')) {
      input.disabled = !expected;
      if (input.name.endsWith('_from')) input.required = expected;
    }
    if (note) {
      note.hidden = !status;
      note.querySelector('input').disabled = !status;
    }
  }
  function readDates(scope, prefix, status) {
    const value = name => String(scope.querySelector(`[name="${prefix}_${name}"]`)?.value || '').trim();
    const out = { status, note: value('note').replace(/\s+/g, ' ') || null };
    if (status !== 'expected') return out;
    const from = value('from'),
      to = value('to');
    if (!parts(from)) throw Error('Укажи предполагаемую дату поступления');
    if (to && !parts(to)) throw Error('Проверь дату окончания периода');
    if (to && to < from) throw Error('Конец периода не может быть раньше начала');
    return { ...out, expected_from: from, expected_to: to && to !== from ? to : null };
  }
  function openEditor(id) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const item = cache.get(id),
      offer = offerById(id);
    if (!item || item.role !== 'seller') return say('Изменить наличие может только продавец этого предложения');
    const request =
      typeof requests !== 'undefined' ? requests.find(r => r.id === (offer?.request_id || item.request_id)) : null;
    if (typeof enterViewV50 === 'function') enterViewV50('availability:' + id, () => openEditor(id));
    modal({
      title: 'Наличие товара',
      body: `<section class="avail-editor-v119" data-avail-editor-v119="${safe(id)}">${request ? `<p class="muted">${safe(request.title)}</p>` : ''}
        <form data-avail-form-v119 novalidate>${fieldsMarkup(item)}
          <p class="small muted">Покупатель увидит изменение в предложении и получит уведомление на сайте. Если он уже ответил «Готов ждать», после изменения срока его попросят подтвердить ответ.</p>
          <p class="notice" role="alert" data-avail-error-v119 hidden></p>
          <button class="btn block" type="submit" data-main-action-v51>Сохранить</button>
          <button class="btn ghost block" type="button" data-avail-cancel-v119>Назад</button>
        </form></section>`
    });
    const form = document.querySelector('#modal [data-avail-form-v119]');
    if (!form) return;
    const select = form.elements.avail_status,
      error = form.querySelector('[data-avail-error-v119]');
    const sync = () => syncDates(form, select.value);
    select.addEventListener('change', sync);
    sync();
    form.querySelector('[data-avail-cancel-v119]').addEventListener('click', () => {
      if (typeof arrowBackV50 === 'function') arrowBackV50();
      else closeModal();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      error.hidden = true;
      let payload;
      try {
        if (!LABEL[select.value]) throw Error('Выбери наличие');
        payload = readDates(form, 'avail', select.value);
      } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
        return;
      }
      const submit = form.querySelector('[type=submit]'),
        who = me(),
        current = cache.get(id);
      form.dataset.busy = '1';
      submit.disabled = true;
      submit.textContent = 'Сохраняем…';
      try {
        const result = await rpc('set', { offer_id: id, ...payload, revision: current?.revision || 0 });
        if (me() !== who) return;
        keep(result);
        say(result.changed ? 'Наличие сохранено' : 'Изменений нет');
        if (typeof arrowBackV50 === 'function') await arrowBackV50();
        else closeModal();
        paint([id]);
      } catch (problem) {
        if (me() !== who || !form.isConnected) return;
        if (problem?.code === '40001') {
          asked.delete(id);
          want(id, true);
        }
        error.textContent = reason(problem);
        error.hidden = false;
        delete form.dataset.busy;
        submit.disabled = false;
        submit.textContent = 'Сохранить';
      }
    });
  }
  function openHistory(id) {
    const item = cache.get(id);
    if (!item) return;
    const KIND = {
      created: 'Указано наличие',
      term: 'Изменён срок или наличие',
      arrived: 'Товар поступил',
      note: 'Изменён комментарий'
    };
    if (typeof enterViewV50 === 'function') enterViewV50('availability-history:' + id, () => openHistory(id));
    modal({
      title: 'История наличия',
      body: `<section class="avail-history-v119"><p class="small muted">Время показано по часовому поясу твоего устройства. Даты поступления — календарные, как их указал продавец.</p><ol>${(item.history || []).map(row => `<li><b>${safe(KIND[row.kind] || 'Изменение')}</b> · <span class="muted">${safe(moment(row.at))}</span><br>${safe(brief(row))}${row.note ? '<br><span class="small muted">Комментарий: ' + safe(row.note) + '</span>' : ''}</li>`).join('')}</ol>
        <button class="btn ghost block" type="button" data-action="avail-back">Назад</button></section>`
    });
  }

  gimmiCore.actions.on('avail-back', () => (typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal()));

  /* ---------- Форма предложения ---------- */
  function addOfferFields(id) {
    const form =
      document.querySelector(`#modal form[data-on-submit*="sendOffer"]`) ||
      document.querySelector('#modal form .offer-terms-form')?.closest('form');
    const select = form?.elements?.offer_availability;
    if (!form || !select || form.querySelector('[data-avail-form-block-v119]') || unavailable) return;
    for (const option of select.options) if (option.value === 'Ожидается поставка') option.textContent = LABEL.expected;
    const block = document.createElement('div');
    block.dataset.availFormBlockV119 = id || '';
    block.innerHTML = datesMarkup(null, 'avail_v119');
    (select.closest('.fieldset') || select).after(block);
    const sync = () => syncDates(block, FROM_FORM[select.value] || '');
    /* Условия свёрнуты в раскрывающийся блок: если дата не заполнена, раскрываем его, иначе подсказку браузера не видно. */
    block.addEventListener(
      'invalid',
      event => {
        const fold = block.closest('details');
        if (fold && !fold.open) {
          fold.open = true;
          setTimeout(() => {
            try {
              event.target.focus();
              event.target.reportValidity();
            } catch {
              /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */
            }
          }, 60);
        }
      },
      true
    );
    select.addEventListener('change', sync);
    form.addEventListener('input', event => {
      if (event.target === select) sync();
    });
    sync();
    /* Черновик формы может восстановить значение позже — синхронизируем ещё раз. */
    for (const delay of [200, 700, 1500])
      setTimeout(() => {
        if (block.isConnected) sync();
      }, delay);
  }
  /* ГИММИ 159 (AUDIT-023): подписчик offer:opened вместо обёртки openOffer. */
  gimmiCore.hooks.on(
    'offer:opened',
    ({ id }) => {
      addOfferFields(id);
      setTimeout(() => {
        try {
          addOfferFields(id);
        } catch (e) {
          reportError('caught_error', 'availability-v119', 'addOfferFields', e);
        }
      }, 320);
    },
    { order: 130, module: 'availability-v119' }
  );
  /* Данные о наличии уходят той же операцией, что и предложение. Без выбора наличия запрос прежний. */
  window.offerAvailabilityInsertV119 = function (form) {
    if (unavailable) return null;
    const select = form?.elements?.offer_availability,
      block = form?.querySelector('[data-avail-form-block-v119]');
    const status = FROM_FORM[select?.value || ''];
    if (!select || !block || !status) return null;
    return readDates(block, 'avail_v119', status);
  };
  window.offerSendMissingV119 = error => {
    if (missing(error)) {
      unavailable = true;
      return true;
    }
    return false;
  };

  /* ---------- Сравнение и сводка перед выбором ---------- */
  function cellMarkup(offer) {
    const item = cache.get(offer.id),
      fallback = textTerm(offer);
    if (!item?.status) return safe(fallback || 'Уточняется');
    if (item.status !== 'expected') return LABEL[item.status];
    return `${LABEL.expected}<br><span class="small">предполагаемо ${safe(period(item.expected_from, item.expected_to))} — поступление к продавцу</span>${item.overdue ? '<br><span class="small avail-overdue-text-v119">Срок требует уточнения</span>' : ''}`;
  }
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      let html = base.apply(this, arguments);
      try {
        fresh();
        if (!Array.isArray(selected) || typeof html !== 'string' || unavailable || !me()) return html;
        selected.forEach(offer => want(offer.id));
        if (!selected.some(offer => cache.get(offer.id)?.status || textTerm(offer))) return html;
        const row = `<tr class="avail-compare-row-v119"><th scope="row">Наличие и срок</th>${selected.map(offer => `<td data-avail-cell-v119="${safe(offer.id)}">${cellMarkup(offer)}</td>`).join('')}</tr>`;
        const name = (offer, index) =>
          (typeof offerReputation === 'function' && offerReputation(offer)?.name) || 'Продавец ' + (index + 1);
        const summary = selected.some(offer => cache.get(offer.id)?.status === 'expected')
          ? `<section class="avail-compare-v119"><b>Наличие</b><ul>${selected.map((offer, index) => `<li><span>${safe(name(offer, index))}</span> — <span data-avail-cell-v119="${safe(offer.id)}">${cellMarkup(offer)}</span></li>`).join('')}</ul><p class="small muted">Дата поступления предполагаемая: это срок, когда товар появится у продавца, а не срок доставки тебе.</p></section>`
          : '';
        html =
          summary && html.includes('<details class="comparison-expanded-v53">')
            ? html.replace(
                '<details class="comparison-expanded-v53">',
                summary + '<details class="comparison-expanded-v53">'
              )
            : summary + html;
        /* Строка «Наличие» из текста описания заменяется точными данными. */
        const marker = '<tbody>';
        return html.includes(marker) ? html.replace(marker, marker + row) : html;
      } catch {
        return html;
      }
    };
  }
  if (typeof openDetailedOfferComparison === 'function') {
    const base = openDetailedOfferComparison;
    openDetailedOfferComparison = async function () {
      try {
        if (typeof comparisonRequestId !== 'undefined' && comparisonRequestId) await loadRequest(comparisonRequestId);
      } catch (e) {
        reportError('caught_error', 'availability-v119', 'openOfferComparison', e);
      }
      return base.apply(this, arguments);
    };
  }
  function selectMarkup(offer) {
    const item = cache.get(offer.id);
    if (!item?.status)
      return `<p class="small muted avail-select-v119" data-avail-select-v119="${safe(offer.id)}">Наличие: ${safe((textTerm(offer) || 'уточняется').toLowerCase())}.</p>`;
    if (item.status !== 'expected')
      return `<p class="small avail-select-v119" data-avail-select-v119="${safe(offer.id)}">Наличие: <b>${LABEL[item.status].toLowerCase()}</b>.</p>`;
    return `<p class="notice small avail-select-v119" data-avail-select-v119="${safe(offer.id)}"><b>Товара сейчас нет.</b> Предполагаемая дата поступления к продавцу: ${safe(period(item.expected_from, item.expected_to))}.${item.overdue ? ' <b>Срок требует уточнения</b> — дата уже прошла.' : ''}<br>Дата может измениться; срок доставки тебе считается отдельно. Выбирая продавца, ты соглашаешься ждать поступления.</p>`;
  }
  gimmiCore.hooks.on(
    'selection:summary',
    extra => {
      const { offer } = extra;
      fresh();
      if (unavailable || !me()) return;
      want(offer.id, true);
      if (!cache.get(offer.id)?.status && !textTerm(offer) && !isGoods(offer)) return;
      if (cache.get(offer.id)?.status === 'expected') extra.attention = true;
      extra.after.push(selectMarkup(offer));
    },
    { order: 20, module: 'availability-v119' }
  );

  /* ---------- Список предложений по желанию: один запрос на все ---------- */
  if (typeof drawDetailedRequestOffers === 'function') {
    const base = drawDetailedRequestOffers;
    drawDetailedRequestOffers = function (id) {
      const result = base.apply(this, arguments);
      if (me() && !unavailable && id) {
        const list = (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === id);
        if (list.some(o => !cache.has(o.id)))
          loadRequest(id)
            .then(() => paint(list.map(o => o.id)))
            .catch(() => {});
      }
      return result;
    };
  }

  /* ---------- Уведомление ведёт к предложению ---------- */
  window.gimiAvailOpenV119 = async function (requestId, offerId, noticeId) {
    try {
      if (noticeId && typeof db !== 'undefined')
        await db
          .from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', noticeId)
          .is('read_at', null);
      if (typeof notifications !== 'undefined') {
        const row = notifications.find(n => n.id === noticeId);
        if (row && !row.read_at) row.read_at = new Date().toISOString();
      }
      if (typeof updateBadge === 'function') updateBadge();
    } catch (e) {
      reportError('caught_error', 'availability-v119', 'markNotice', e);
    }
    fresh();
    asked.delete(offerId);
    cache.delete(offerId);
    const known = typeof requests !== 'undefined' && requests.some(r => r.id === requestId);
    if (!known && typeof goToMatchedRequest === 'function') return goToMatchedRequest(requestId, noticeId);
    if (typeof showRequest === 'function') showRequest(requestId);
    for (const delay of [500, 1200, 2400])
      setTimeout(() => {
        const card = document.querySelector(`#modal [data-offer-id="${CSS.escape(offerId)}"]`);
        if (card && !card.dataset.availSeenV119) {
          card.dataset.availSeenV119 = '1';
          card.classList.add('avail-focus-v119');
          card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }, delay);
  };
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (notice) {
      if (notice && TITLES.has(notice.title) && notice.offer_id && notice.request_id) {
        return `<button class="btn small" data-on-click="gimiAvailOpenV119('${safe(notice.request_id)}','${safe(notice.offer_id)}','${safe(notice.id)}')">Открыть предложение</button>`;
      }
      return base.apply(this, arguments);
    };
  }

  /* Смена аккаунта: чужие данные о наличии не остаются в памяти. */
  document.addEventListener('gimmi:account', () => setTimeout(fresh, 0));
  setInterval(fresh, 10000); /* ГИММИ 158 (AUDIT-027): смена аккаунта — по событию, опрос только страховка */
  window.gimiAvailabilityV119 = {
    want,
    loadRequest,
    period,
    state: id => {
      fresh();
      return cache.get(id) || null;
    },
    get unavailable() {
      return unavailable;
    }
  };
})();
