/* Гимми v123 — «Помощь по сделке».
   В карточке сделки (у покупателя, продавца и назначенного сотрудника магазина) появляется блок «Помощь по сделке».
   Обращение уходит в обычную очередь поддержки: тот же номер «ГИММИ-00000», те же статусы, ответы и уведомления.
   Номер сделки, название, этап и роль подставляет сервер (gimi_deal_help_v123) — клиент передаёт только
   идентификатор сделки, тему, текст и версию сайта. Открытие формы ничего не отправляет; отправка — отдельной кнопкой.
   Если по сделке у пользователя уже есть открытое обращение, показывается оно. Переписка, документы, телефон
   и платёжные сведения к обращению не прикладываются.
   Пока серверное обновление не установлено, блок не показывается и остаётся прежняя ссылка «Сообщить о проблеме». */
(() => {
  'use strict';
  if (typeof modal !== 'function' || typeof db === 'undefined') return;
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const stampNow = () => (typeof accountStampV29 === 'function' ? accountStampV29() : String(me()));
  const current = stamp =>
    typeof accountCurrentV29 === 'function' ? accountCurrentV29(stamp) : stamp === String(me());
  const STATUS =
    typeof supportStatusesV30 !== 'undefined'
      ? supportStatusesV30
      : { new: 'Новое', in_progress: 'В работе', waiting: 'Ждём ответа', resolved: 'Решено', closed: 'Закрыто' };
  const ROLE = { buyer: 'покупатель', seller: 'продавец', employee: 'сотрудник магазина' };
  const TOPICS = [
    ['terms', 'Проблема с условиями'],
    ['delivery', 'Доставка или получение'],
    ['mismatch', 'Товар или работа не соответствует договорённостям'],
    ['person', 'Проблема с участником'],
    ['technical', 'Техническая ошибка'],
    ['other', 'Другое']
  ];
  const DRAFT = 'gimi_deal_help_v123:',
    DRAFT_TTL = 7 * 24 * 3600 * 1000;
  const states = new Map(); // id сделки → { stamp, data } — что сервер сообщил о сделке и открытом обращении
  let unavailable = false,
    versionText = '';
  const missing = error =>
    ['PGRST202', '42883', '3F000'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const offline = error =>
    /Failed to fetch|NetworkError|Load failed|network|fetch/i.test(String(error?.message || '')) && !error?.code;
  const reason = error => {
    if (offline(error))
      return 'Нет связи с сервером. Проверь интернет и повтори — повтор безопасен, второе обращение не появится.';
    const text = String(error?.message || '');
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повтори попытку.';
  };
  const number = n =>
    typeof ticketNumberV30 === 'function' ? ticketNumberV30(n) : 'ГИММИ-' + String(n).padStart(5, '0');
  const stageName = stage =>
    (typeof dealStageLabels !== 'undefined' && dealStageLabels[stage]) || stage || 'этап уточняется';
  const roleText = deal =>
    (ROLE[deal?.role] || 'участник') + (deal?.role === 'employee' && deal.shop_name ? ' «' + deal.shop_name + '»' : '');
  const moment = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  const back = () => (typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal());
  const view = (key, reopen) => {
    if (typeof enterViewV50 === 'function') enterViewV50(key, reopen);
  };
  const newId = () => crypto.randomUUID();

  async function rpc(action, data = {}) {
    const { data: result, error } = await db.rpc('gimi_deal_help_v123', { p_action: action, p_data: data });
    if (error) {
      if (missing(error)) unavailable = true;
      throw error;
    }
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }

  /* ---------- Версия сайта и отпечаток сборки ---------- */
  async function siteVersion() {
    if (versionText) return versionText;
    const build =
      [...document.querySelectorAll('script[src]')]
        .map(node => (node.getAttribute('src').match(/bundle-\d+-([0-9a-f]{10})\.js/) || [])[1])
        .filter(Boolean)
        .pop() || '';
    versionText = [document.querySelector('meta[name="gimmi-version"]')?.content, build ? 'сборка ' + build : ''].filter(Boolean).join(' ') || 'не определена';
    return versionText;
  }

  /* ---------- Черновик формы: только на этом устройстве, отдельно для каждого аккаунта и сделки ---------- */
  const draftKey = (uid, deal) => DRAFT + uid + ':' + deal;
  const memory = new Map();
  function readDraft(uid, deal) {
    const key = draftKey(uid, deal);
    let draft = memory.get(key) || null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) draft = JSON.parse(raw);
    } catch {
      /* хранилище недоступно — черновик живёт в памяти вкладки */
    }
    if (
      !draft ||
      typeof draft !== 'object' ||
      !/^[0-9a-f-]{36}$/i.test(draft.id || '') ||
      Date.now() - Number(draft.at) > DRAFT_TTL
    )
      return null;
    return {
      id: draft.id,
      topic: String(draft.topic || ''),
      body: String(draft.body || '').slice(0, 4000),
      at: Number(draft.at)
    };
  }
  function writeDraft(uid, deal, draft) {
    const key = draftKey(uid, deal);
    memory.set(key, draft);
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      /* останется в памяти вкладки */
    }
  }
  function dropDraft(uid, deal) {
    const key = draftKey(uid, deal);
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* нечего удалять */
    }
  }

  /* ---------- Блок в карточке сделки ---------- */
  const slotMarkup = id =>
    `<section class="deal-help-v123" data-deal-help-v123="${safe(id)}" aria-label="Помощь по сделке">${slotInner(null)}</section>`;
  function slotInner(state) {
    const open = state?.open;
    if (open) {
      return `<b>Помощь по сделке</b><p class="small">Открыто обращение <b>${safe(number(open.number))}</b> <span class="chip">${safe(STATUS[open.status] || open.status)}</span></p><p class="small muted">Тема: ${safe(open.topic_title || '')}. Ответ поддержки придёт в уведомления.</p><button type="button" class="btn ghost block" data-help-act="ticket" data-help-ticket="${safe(open.id)}">Открыть обращение</button>`;
    }
    return '<b>Помощь по сделке</b><p class="small muted">Если что-то пошло не так, напиши в поддержку ГИММИ. Номер сделки, название и этап подставятся сами.</p><button type="button" class="btn ghost block" data-help-act="open">Помощь по сделке</button>';
  }
  function paint(id) {
    const entry = states.get(id),
      state = entry && current(entry.stamp) ? entry.data : null;
    for (const slot of document.querySelectorAll(`[data-deal-help-v123="${CSS.escape(id)}"]`)) {
      const focused = slot.contains(document.activeElement) ? document.activeElement.dataset.helpAct : '';
      slot.innerHTML = slotInner(state);
      slot.hidden = false;
      if (focused) slot.querySelector('[data-help-act]')?.focus({ preventScroll: true });
    }
  }
  /* Сервер ещё без обновления: убираем блок и возвращаем прежнюю ссылку «Сообщить о проблеме». */
  function fallBack() {
    for (const slot of document.querySelectorAll('[data-deal-help-v123]')) {
      const id = slot.dataset.dealHelpV123,
        panel = slot.closest('#dealFlowPanel');
      slot.remove();
      if (panel && legacyButton) {
        try {
          legacyButton('deal', id, panel);
        } catch {
          /* прежней ссылки нет */
        }
      }
    }
  }
  async function loadState(id) {
    if (unavailable || !me() || !id) return null;
    const stamp = stampNow();
    try {
      const data = await rpc('state', { deal_id: id });
      if (!current(stamp)) return null;
      states.set(id, { stamp, data });
      paint(id);
      return data;
    } catch (error) {
      if (!current(stamp)) return null;
      if (unavailable) fallBack();
      else if (error?.code === '42501')
        for (const slot of document.querySelectorAll(`[data-deal-help-v123="${CSS.escape(id)}"]`)) slot.hidden = true;
      return null;
    }
  }
  if (typeof dealFlowMarkup === 'function') {
    const base = dealFlowMarkup;
    dealFlowMarkup = function (s) {
      const html = base.apply(this, arguments);
      try {
        if (!s?.deal_id || unavailable || typeof html !== 'string' || !me()) return html;
        const id = s.deal_id;
        setTimeout(() => {
          if (states.has(id)) paint(id);
          loadState(id);
        }, 0);
        /* новый аудит, п. 460: блок помощи — в строке «Что-то не так» */
        return html.replace('<!--deal-help-->', slotMarkup(s.deal_id));
      } catch {
        return html;
      }
    };
  }
  /* Прежняя ссылка «Сообщить о проблеме» в сделке заменена блоком; в желаниях и совместных покупках она остаётся. */
  let legacyButton = null;
  if (typeof supportButtonV61 === 'function') {
    legacyButton = supportButtonV61;
    supportButtonV61 = function (kind, id, host) {
      if (kind === 'deal' && !unavailable && host?.querySelector?.('[data-deal-help-v123]')) return;
      return legacyButton.apply(this, arguments);
    };
  }
  /* Карточка сделки у назначенного сотрудника магазина (v120): тот же блок перед кнопкой «Назад». */
  function scanEmployeeView() {
    if (unavailable || !me()) return;
    const host = document.querySelector('#overlay.show #modal [data-team-deal-v120]');
    if (
      !host ||
      host.querySelector('[data-deal-help-v123]') ||
      host.querySelector('.loader') ||
      !host.querySelector('h3')
    )
      return;
    let key = '';
    try {
      key = viewCurrentV50?.key || '';
    } catch {
      return;
    }
    if (!key.startsWith('team-deal:')) return;
    const id = key.slice('team-deal:'.length),
      anchor = [...host.querySelectorAll('[data-team-back]')].pop();
    const holder = document.createElement('div');
    holder.innerHTML = slotMarkup(id);
    const slot = holder.firstElementChild;
    if (anchor) anchor.before(slot);
    else host.append(slot);
    if (states.has(id)) paint(id);
    loadState(id);
  }
  const modalHost = document.getElementById('modal');
  if (modalHost && typeof MutationObserver === 'function') {
    let queued = false;
    new MutationObserver(() => {
      if (queued) return;
      queued = true;
      setTimeout(() => {
        queued = false;
        try {
          scanEmployeeView();
        } catch {
          /* блок появится при следующем обновлении окна */
        }
      }, 0);
    }).observe(modalHost, { childList: true, subtree: true });
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-help-act]');
    if (!button || button.disabled) return;
    const id = button.closest('[data-deal-help-v123]')?.dataset.dealHelpV123;
    event.preventDefault();
    if (button.dataset.helpAct === 'ticket') return openTicket(button.dataset.helpTicket, id);
    if (id) openHelp(id);
  });

  /* «Назад» из формы и из обращения возвращает в карточку сделки, из которой их открыли. */
  function reopenDeal(id) {
    view('deal-flow:' + id, () => reopenDeal(id));
    return openDealFlow(id);
  }
  function rememberDeal(id) {
    try {
      if (typeof enterViewV50 !== 'function' || viewRestoringV50 || !id || typeof openDealFlow !== 'function') return;
      if (
        document.querySelector(`#overlay.show #modal #dealFlowPanel [data-deal-help-v123="${CSS.escape(id)}"]`) &&
        viewCurrentV50?.key !== 'deal-flow:' + id
      ) {
        enterViewV50('deal-flow:' + id, () => reopenDeal(id));
        if (typeof viewModalOpenedV50 === 'function') viewModalOpenedV50(); /* окно сделки уже открыто */
      }
    } catch {
      /* без истории переходов «Назад» просто закроет окно */
    }
  }
  /* После отправки форма больше не нужна в истории переходов: «Назад» из обращения ведёт сразу в сделку. */
  function forgetForm(id) {
    try {
      if (Array.isArray(viewFramesV50)) viewFramesV50 = viewFramesV50.filter(frame => frame.key !== 'deal-help:' + id);
    } catch {
      /* история переходов недоступна */
    }
  }
  function openTicket(ticketId, dealId) {
    if (!ticketId || typeof openSupportTicketV30 !== 'function') return;
    rememberDeal(dealId);
    return openSupportTicketV30(ticketId);
  }
  function bindBack(host) {
    host?.querySelectorAll('[data-help-back]').forEach(button => button.addEventListener('click', () => back()));
  }

  /* ---------- Форма ---------- */
  function drawExisting(host, id, ticket, found) {
    host.innerHTML = `<p class="notice" role="status">${found ? 'По этой сделке у тебя уже есть открытое обращение — новое не создано.' : 'По этой сделке у тебя уже открыто обращение.'} Продолжи в нём: так поддержка увидит всю историю.</p>
      <article class="card help-ticket-v123"><div class="row between"><b>${safe(number(ticket.number))}</b><span class="chip">${safe(STATUS[ticket.status] || ticket.status)}</span></div><p class="small muted">Тема: ${safe(ticket.topic_title || '')}${ticket.created_at ? ' · создано ' + safe(moment(ticket.created_at)) : ''}</p></article>
      <button class="btn block" type="button" data-help-go data-main-action-v51>Открыть обращение</button>
      <button class="btn ghost block" type="button" data-help-back>Назад</button>`;
    bindBack(host);
    host.querySelector('[data-help-go]').addEventListener('click', () => openTicket(ticket.id, id));
  }
  function drawForm(host, id, state, stamp, version) {
    const uid = me(),
      deal = state.deal,
      topics = Array.isArray(state.topics) && state.topics.length ? state.topics : TOPICS;
    const min = Number(state.body_min) || 10,
      max = Number(state.body_max) || 4000;
    let draft = readDraft(uid, id) || { id: newId(), topic: '', body: '', at: Date.now() };
    host.innerHTML = `<dl class="help-facts-v123" aria-label="Что будет приложено к обращению">
        <div><dt>Сделка</dt><dd>№ ${safe(deal.ref)}</dd></div>
        <div><dt>Название</dt><dd>${safe(deal.title)}</dd></div>
        <div><dt>Этап</dt><dd>${safe(stageName(deal.stage))}</dd></div>
        <div><dt>Твоя роль</dt><dd>${safe(roleText(deal))}</dd></div>
        <div><dt>Версия сайта</dt><dd>${safe(version)}</dd></div></dl>
      <p class="small muted">Эти сведения приложатся к обращению сами. Переписка, документы, телефон и платёжные сведения не прикладываются — если они важны, опиши нужное своими словами.</p>
      <form data-help-form novalidate>
        <label class="fieldset is-block"><span class="fieldlabel">Тема</span><select class="field" name="topic" required>
          <option value="" ${draft.topic ? '' : 'selected'} disabled>Выбери тему</option>${topics.map(([value, title]) => `<option value="${safe(value)}" ${draft.topic === value ? 'selected' : ''}>${safe(title)}</option>`).join('')}</select></label>
        <label class="fieldset is-block"><span class="fieldlabel">Что произошло и какой результат нужен</span><textarea class="field" name="body" rows="5" minlength="${min}" maxlength="${max}" required placeholder="Опиши ситуацию своими словами"></textarea></label>
        <p class="small muted">Не отправляй пароли, коды из SMS, данные карты и документы. Черновик хранится только на этом устройстве.</p>
        <p class="notice" role="alert" data-help-error hidden></p>
        <button class="btn block" type="submit" data-main-action-v51>Отправить обращение</button>
        <button class="btn ghost block" type="button" data-help-back>Назад</button></form>`;
    bindBack(host);
    const form = host.querySelector('form'),
      topic = form.elements.topic,
      body = form.elements.body,
      error = form.querySelector('[data-help-error]'),
      submit = form.querySelector('[type=submit]');
    body.value = draft.body;
    const remember = () => {
      if (!current(stamp)) return;
      draft = { ...draft, topic: topic.value, body: body.value, at: Date.now() };
      writeDraft(uid, id, draft);
    };
    const clearMark = field => {
      const note = document.getElementById(field.dataset.errorV54 || '');
      if (note) note.textContent = '';
      field.removeAttribute('aria-invalid');
    };
    topic.addEventListener('change', () => {
      clearMark(topic);
      remember();
    });
    body.addEventListener('input', () => {
      clearMark(body);
      remember();
    });
    const complain = (field, message) => {
      if (typeof fieldErrorV54 === 'function') fieldErrorV54(field, message);
      else {
        error.textContent = message;
        error.hidden = false;
      }
      field.focus();
    };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy || !current(stamp)) return;
      error.hidden = true;
      const text = body.value.trim();
      if (!topic.value) return complain(topic, 'Выбери тему обращения');
      if (text.length < min) return complain(body, `Опиши, что произошло: не меньше ${min} символов`);
      if (text.length > max) return complain(body, `Не больше ${max} символов`);
      remember();
      form.dataset.busy = '1';
      submit.disabled = true;
      submit.textContent = 'Отправляем…';
      let label = 'Отправить обращение';
      try {
        let result = null;
        /* Метка обращения одна на черновик: повтор после сбоя связи или двойное нажатие вернут то же обращение. */
        for (let attempt = 0; attempt < 2; attempt += 1) {
          result = await rpc('create', {
            deal_id: id,
            id: draft.id,
            topic: topic.value,
            body: text,
            site_version: version
          });
          /* Метка осталась от давнего обращения, которое уже решено: отправляем как новое. */
          if (result.repeat && ['resolved', 'closed'].includes(result.ticket?.status) && attempt === 0) {
            draft = { ...draft, id: newId() };
            writeDraft(uid, id, draft);
            continue;
          }
          break;
        }
        dropDraft(uid, id);
        if (!current(stamp)) return;
        states.delete(id);
        loadState(id);
        const ticket = result.ticket;
        if (!host.isConnected) {
          say(`Обращение ${number(ticket.number)} ${result.created ? 'создано' : 'уже открыто'}`);
          return;
        }
        if (result.existing) return drawExisting(host, id, ticket, true);
        say(
          result.created
            ? `Обращение ${number(ticket.number)} создано. Ответ придёт в уведомления`
            : `Обращение ${number(ticket.number)} уже создано`
        );
        const opening = openTicket(ticket.id, null);
        forgetForm(id);
        await opening;
      } catch (problem) {
        if (!current(stamp) || !form.isConnected) return;
        error.textContent = reason(problem) + (offline(problem) ? ' Текст сохранён.' : '');
        error.hidden = false;
        if (offline(problem)) label = 'Повторить отправку';
        if (problem?.code === '42501') {
          states.delete(id);
        }
      } finally {
        delete form.dataset.busy;
        if (submit.isConnected) {
          submit.disabled = false;
          submit.textContent = label;
        }
      }
    });
  }
  async function openHelp(id) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const stamp = stampNow();
    rememberDeal(id);
    view('deal-help:' + id, () => openHelp(id));
    modal({
      title: '🛟 Помощь по сделке',
      body: '<section class="help-form-v123" data-help-form-v123 data-workspace-private><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-help-form-v123]');
    let state, version;
    try {
      [state, version] = await Promise.all([rpc('state', { deal_id: id }), siteVersion()]);
    } catch (error) {
      if (!current(stamp) || !host?.isConnected) return;
      const gone = error?.code === '42501';
      host.innerHTML = `<p class="notice" role="alert">${safe(unavailable ? 'Сайт сейчас обновляется. Попробуй через несколько минут или напиши в поддержку из профиля.' : gone ? 'Сделка недоступна: помощь по ней могут запросить её участники и назначенный сотрудник магазина.' : reason(error))}</p>${gone || unavailable ? '' : '<button class="btn block" type="button" data-help-retry>Повторить</button>'}<button class="btn ghost block" type="button" data-help-back>Назад</button>`;
      bindBack(host);
      host.querySelector('[data-help-retry]')?.addEventListener('click', () => openHelp(id));
      if (unavailable) fallBack();
      return;
    }
    if (!current(stamp) || !host?.isConnected) return;
    states.set(id, { stamp, data: state });
    paint(id);
    if (state.open) return drawExisting(host, id, state.open, false);
    drawForm(host, id, state, stamp, version);
  }

  /* ---------- Очередь поддержки: сделка, тема и автор в обращении и в списке ---------- */
  function contextMarkup(deal) {
    const rows = [
      ['Сделка', '№ ' + deal.ref + (deal.removed ? ' · удалена' : '')],
      ['Название', deal.title],
      ['Тема', deal.topic_title]
    ];
    if (deal.staff) rows.push(['Автор', (deal.author_name || 'Пользователь') + ' · ' + roleText(deal)]);
    else rows.push(['Твоя роль', roleText(deal)]);
    rows.push(['Этап при обращении', stageName(deal.stage_then)]);
    if (deal.stage_now) rows.push(['Этап сейчас', stageName(deal.stage_now)]);
    if (deal.staff && deal.buyer_name)
      rows.push(['Участники', 'покупатель — ' + deal.buyer_name + '; продавец — ' + deal.seller_name]);
    if (deal.site_version) rows.push(['Версия сайта', deal.site_version]);
    if (deal.staff && deal.id) rows.push(['Идентификатор сделки', deal.id]);
    return `<b>Обращение по сделке</b><dl class="help-facts-v123">${rows.map(([name, value]) => `<div><dt>${safe(name)}</dt><dd>${safe(value)}</dd></div>`).join('')}</dl><p class="small muted">Переписка, документы, телефон и платёжные сведения к обращению не прикладываются.</p>${!deal.staff && deal.accessible && deal.id ? '<button type="button" class="btn ghost block" data-help-deal>Открыть сделку</button>' : ''}`;
  }
  async function decorateTicket(id, result) {
    const host = result?.host;
    if (unavailable || !host?.isConnected || !me() || host.querySelector('[data-help-context-v123]')) return;
    if (result.data?.ticket && result.data.ticket.category !== 'deal') return;
    const stamp = stampNow(),
      info = await rpc('ticket', { id });
    if (!current(stamp) || !host.isConnected || !info.deal || host.querySelector('[data-help-context-v123]')) return;
    const card = document.createElement('section');
    card.className = 'help-context-v123';
    card.dataset.helpContextV123 = '';
    card.setAttribute('aria-label', 'Сделка, к которой относится обращение');
    card.innerHTML = contextMarkup(info.deal);
    const thread = host.querySelector('.support-thread');
    if (thread) thread.before(card);
    else host.prepend(card);
    card.querySelector('[data-help-deal]')?.addEventListener('click', () => {
      if (info.deal.role === 'employee') return window.gimiTeamV120?.openDeal?.(info.deal.id);
      if (typeof openArchivedDeal === 'function') return openArchivedDeal(info.deal.id);
      if (typeof openDealFlow === 'function') return openDealFlow(info.deal.id);
    });
  }
  async function decorateList(result) {
    const host = result?.host,
      items = result?.data?.items;
    if (unavailable || !host?.isConnected || !me() || !Array.isArray(items)) return;
    const ids = items.filter(item => item.category === 'deal').map(item => item.id);
    if (!ids.length) return;
    const stamp = stampNow(),
      data = await rpc('labels', { ids });
    if (!current(stamp) || !host.isConnected) return;
    const cards = [...host.querySelectorAll('article.support-ticket')];
    if (cards.length !== items.length) return;
    for (const label of data.items || []) {
      const card = cards[items.findIndex(item => item.id === label.ticket_id)];
      if (!card || card.querySelector('[data-help-label-v123]')) continue;
      const line = document.createElement('p');
      line.className = 'small help-label-v123';
      line.dataset.helpLabelV123 = '';
      line.textContent =
        `Сделка № ${label.ref} · «${label.title}»` +
        (label.author_name ? ` · автор: ${label.author_name} (${roleText(label)})` : '');
      (card.querySelector('h3') || card.firstElementChild).after(line);
    }
  }
  if (typeof openSupportTicketV30 === 'function') {
    const base = openSupportTicketV30;
    openSupportTicketV30 = async function (id) {
      const result = await base.apply(this, arguments);
      try {
        await decorateTicket(id, result);
      } catch {
        /* обращение показано без сведений о сделке */
      }
      return result;
    };
  }
  if (typeof openSupportV30 === 'function') {
    const base = openSupportV30;
    openSupportV30 = async function () {
      const result = await base.apply(this, arguments);
      try {
        await decorateList(result);
      } catch {
        /* список показан без подписей */
      }
      return result;
    };
  }

  window.gimiDealHelpV123 = {
    open: openHelp,
    state: id => {
      const entry = states.get(id);
      return entry && current(entry.stamp) ? entry.data : null;
    },
    version: siteVersion,
    get unavailable() {
      return unavailable;
    }
  };
})();
