/* Гимми 122 — одна кнопка «Связаться».
   Действия связи с конкретным пользователем (карточки пользователей, желания, предложения, сделки, шапка чата)
   собраны в одну кнопку с компактным меню: написать сообщение, позвонить через сайт, позвонить по телефону.
   Что доступно и почему нет — решает сервер (public.gimi_contact_v122, только чтение, без номера телефона).
   Сами действия выполняют прежние функции: openChat, hochu_direct_chat_open_v237, gimmiCallsEntry.start, hochu_phone_v39.
   Номер телефона запрашивается только после явного выбора «Позвонить по телефону», живёт только в открытом меню
   и удаляется из страницы при закрытии меню, выходе и смене аккаунта. В хранилища устройства он не пишется. */
(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RETURN_KEY = 'gimi_contact_return_v122',
    RETURN_TTL = 2 * 3600 * 1000;
  const safe = gimmiCore.esc;
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const stampNow = () => (typeof accountStampV29 === 'function' ? accountStampV29() : signedIn() ? user.id : 'guest');
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const offline = error =>
    !error?.code &&
    /Failed to fetch|NetworkError|Load failed|network|fetch/i.test(String(error?.message || error || ''));
  const missing = error =>
    ['PGRST202', '42883'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const russian = text => /[а-яё]/i.test(String(text || ''));
  const when = iso => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString()
      ? time
      : date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + ', ' + time;
  };

  /* ---------- Какие существующие кнопки становятся кнопкой «Связаться» ---------- */
  /* Прежний обработчик кнопки остаётся на месте: он выполняет «Написать сообщение», если сервер ещё не обновлён. */
  const CALLS = [
    [/^\s*(?:return\s+)?openChat\('([0-9a-f-]{36})'\)\s*;?\s*$/i, 'offer'],
    [/^\s*(?:return\s+)?(?:startDirectSellerV237|contactSellerV236)\('([0-9a-f-]{36})'\)\s*;?\s*$/i, 'user'],
    [/^\s*(?:return\s+)?openBuyerChatV50\('([0-9a-f-]{36})'\)\s*;?\s*$/i, 'request']
  ];
  const LABELS = {
    переписка: ['Связаться', ''],
    'открыть чат': ['Связаться', ''],
    написать: ['Связаться', ''],
    'чат с покупателем': ['Связаться', 'Связаться с покупателем'],
    'написать пользователю': ['Связаться', 'Связаться с пользователем'],
    'написать автору': ['Связаться с автором', ''],
    'написать помощнику': ['Связаться с помощником', ''],
    'обсудить в чате': ['Связаться', 'Связаться с помощником'],
    'написать участнику сделки': ['Связаться', 'Связаться с участником сделки'],
    'переписка по сделке': ['Связаться', 'Связаться с участником сделки'],
    'переписка по опубликованному предложению': ['Связаться', 'Связаться с покупателем'],
    'переписка с покупателем': ['Связаться с покупателем', '']
  };
  const seen = new WeakSet();
  const plainText = button => {
    const text = [...button.childNodes]
      .filter(n => !(n.nodeType === 1 && n.classList.contains('action-icon')))
      .map(n => n.textContent)
      .join('');
    return (text.trim() ? text : button.getAttribute('aria-label') || '')
      .replace(/^[^A-Za-zА-Яа-яЁё]+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };
  function convert(button, kind, id) {
    const label = LABELS[plainText(button)];
    if (!label || !UUID.test(id)) return;
    button.dataset.contactV122 = kind + ':' + id;
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.classList.add('contact-btn-v122');
    if (button.classList.contains('card-icon-v45')) {
      button.classList.remove('card-icon-v45');
      button.classList.add('btn', 'ghost');
    }
    for (const node of [...button.childNodes])
      if (!(node.nodeType === 1 && node.classList.contains('action-icon'))) node.remove();
    button.append(label[0]);
    if (label[1]) button.setAttribute('aria-label', label[1]);
    else button.removeAttribute('aria-label');
    button.title = 'Выбрать способ связи';
  }
  function scan(list = document.querySelectorAll('button')) {
    for (const button of list) {
      if (seen.has(button)) continue;
      const code = button.getAttribute('data-on-click'), chat = button.dataset.meetChatV101,
        team = button.matches('[data-team-deal-v120] [data-team-chat]');
      if (code === null && chat === undefined && !team) continue;
      seen.add(button);
      const found = code && CALLS.map(([pattern, kind]) => [code.match(pattern), kind]).find(([m]) => m);
      if (found) convert(button, found[1], found[0][1]);
      else if (chat !== undefined) convert(button, 'user', chat);
      else if (team) {
        const key = typeof viewCurrentV50 !== 'undefined' && viewCurrentV50 ? String(viewCurrentV50.key || '') : '';
        if (key.startsWith('team-deal:')) convert(button, 'deal', key.slice(10));
      }
    }
    /* Открытое меню переезжает на перерисованную кнопку той же карточки или закрывается вместе с ней. */
    if (menu && !menu.trigger.isConnected) {
      const again = [...document.querySelectorAll('[data-contact-v122]')].find(
        b => b.dataset.contactV122 === menu.key && b.offsetParent !== null
      );
      if (again) {
        menu.trigger = again;
        again.setAttribute('aria-expanded', 'true');
        again.setAttribute('aria-controls', 'contactMenuV122');
        place();
      } else close(false);
    }
  }
  let queued = false;
  let fresh = []; // добавленные кнопки; null — вся страница
  const schedule = (list = null) => {
    fresh = list && fresh ? fresh.concat(list) : null;
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const list = fresh || undefined;
      fresh = [];
      try {
        scan(list);
      } catch {
        /* разметка соседнего модуля изменилась — кнопка остаётся прежней */
      }
    });
  };

  /* Шапка открытой переписки: вместо значка звонка и отдельной панели — та же кнопка «Связаться». */
  window.callButtonV38 = (kind, id) =>
    `<button type="button" class="contact-btn-v122 contact-chat-btn-v122" data-contact-v122="${kind === 'direct' ? 'chat' : 'offer'}:${safe(id)}" data-contact-place-v122="chat" aria-haspopup="menu" aria-expanded="false" title="Выбрать способ связи">Связаться</button>`;

  /* ---------- Меню ---------- */
  let menu = null,
    bypass = null,
    token = 0;
  const TEXT = {
    message: {
      blocked: 'Написать нельзя: один из вас ограничил общение с другим.',
      peer_restricted: 'Аккаунт пользователя ограничен — написать ему сейчас нельзя.',
      dialog_limit: 'Лимит новых диалогов — 10 за 24 часа.',
      staff_no_chat: 'Переписка не входит в твои задачи по этой сделке. Её ведёт владелец магазина.'
    },
    call: {
      need_dialog: 'Доступно участникам переписки. Сначала напиши сообщение.',
      blocked: 'Недоступно: один из вас ограничил общение с другим.',
      peer_restricted: 'Недоступно: аккаунт пользователя ограничен.',
      incoming_off: 'Пользователь отключил входящие звонки. Напиши ему сообщение.',
      busy: 'Ты или собеседник уже в звонке. Повтори позже.',
      call_limit: 'Слишком много звонков подряд.',
      staff_only_chat: 'Звонить покупателю может только владелец магазина.',
      browser: 'Для звонка нужен современный браузер и защищённое соединение.'
    },
    phone: {
      need_dialog: 'Номер виден только участникам переписки. Сначала напиши сообщение.',
      blocked: 'Недоступно: один из вас ограничил общение с другим.',
      peer_restricted: 'Недоступно: аккаунт пользователя ограничен.',
      need_reply: 'Номер откроется, когда собеседник ответит тебе в этом чате.',
      phone_hidden: 'Пользователь скрыл номер телефона.',
      phone_missing: 'Пользователь не указал номер телефона.',
      staff_only_chat: 'Номер покупателя доступен только владельцу магазина.'
    }
  };
  const NAMES = { message: 'Написать сообщение', call: 'Позвонить через сайт', phone: 'Позвонить по телефону' };
  const GLYPH = { message: '💬', call: '🎧', phone: '📞' };
  const callReady = () =>
    !!(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection);

  function item(way, state) {
    if (state?.available)
      return `<button type="button" role="menuitem" tabindex="-1" class="contact-item-v122" data-contact-act-v122="${way}"><span class="contact-glyph-v122" aria-hidden="true">${GLYPH[way]}</span><span class="contact-text-v122"><b>${NAMES[way]}</b>${state.hint ? `<small>${safe(state.hint)}</small>` : ''}</span></button>`;
    let why = TEXT[way][state?.reason] || state?.text || 'Сейчас недоступно.'; // п. 571: причину звонка называет сервер
    if (state?.retry_at && when(state.retry_at)) why += ' Повторить можно после ' + when(state.retry_at) + '.';
    return `<div role="menuitem" aria-disabled="true" tabindex="-1" class="contact-item-v122 contact-off-v122" data-contact-off-v122="${way}"><span class="contact-glyph-v122" aria-hidden="true">${GLYPH[way]}</span><span class="contact-text-v122"><b>${NAMES[way]}</b><small>${safe(why)}</small></span></div>`;
  }
  const step = (name, label) =>
    `<button type="button" role="menuitem" tabindex="-1" class="contact-step-v122" data-contact-step-v122="${name}">${safe(label)}</button>`;
  const items = () => (menu ? [...menu.list.querySelectorAll('[role=menuitem]')] : []);
  const status = text => {
    if (menu) {
      menu.status.textContent = text || '';
      menu.status.hidden = !text;
    }
  };

  function place() {
    if (!menu) return;
    const { wrap, pop, trigger } = menu,
      sheet = window.matchMedia('(max-width: 560px)').matches;
    wrap.classList.toggle('contact-sheet-v122', sheet);
    const vv = window.visualViewport;
    /* Экранная клавиатура: лист поднимается над ней и не выше видимой части экрана. */
    wrap.style.setProperty(
      '--contact-kb-v122',
      (vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0) + 'px'
    );
    wrap.style.setProperty('--contact-vh-v122', (vv ? vv.height : window.innerHeight) + 'px');
    if (sheet) {
      pop.style.left = pop.style.top = '';
      return;
    }
    const box = trigger.getBoundingClientRect(),
      width = pop.offsetWidth,
      height = pop.offsetHeight;
    let left = Math.min(Math.max(8, box.left), window.innerWidth - width - 8),
      top = box.bottom + 6;
    if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 6);
    pop.style.left = Math.max(8, left) + 'px';
    pop.style.top = top + 'px';
  }

  function close(returnFocus = true) {
    if (!menu) return;
    const { wrap, trigger } = menu;
    menu = null;
    token += 1;
    wrap.remove(); /* вместе с меню из страницы уходит показанный номер телефона */
    if (trigger.isConnected) {
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-controls');
      if (returnFocus)
        try {
          trigger.focus({ preventScroll: true });
        } catch {
          /* кнопка скрыта */
        }
    }
  }

  function open(trigger, options = {}) {
    close(false);
    const [kind, id] = String(trigger.dataset.contactV122 || '').split(':');
    if (!UUID.test(id || '')) return;
    const wrap = document.createElement('div');
    wrap.className = 'contact-wrap-v122';
    wrap.dataset.contactMenuV122 = '';
    wrap.dataset.workspacePrivate = '';
    wrap.innerHTML = `<div class="contact-backdrop-v122" data-contact-close-v122></div><section class="contact-pop-v122"><p class="contact-head-v122" id="contactHeadV122">Связаться</p><p class="contact-note-v122" hidden></p><div class="contact-list-v122" role="menu" id="contactMenuV122" aria-labelledby="contactHeadV122" tabindex="-1"></div><p class="contact-status-v122" role="status" aria-live="polite" hidden></p><button type="button" class="btn ghost block contact-close-v122" data-contact-close-v122>Закрыть</button></section>`;
    document.body.append(wrap);
    menu = {
      wrap,
      pop: wrap.querySelector('.contact-pop-v122'),
      head: wrap.querySelector('.contact-head-v122'),
      note: wrap.querySelector('.contact-note-v122'),
      list: wrap.querySelector('[role=menu]'),
      status: wrap.querySelector('[role=status]'),
      trigger,
      key: trigger.dataset.contactV122,
      kind,
      id,
      place: trigger.dataset.contactPlaceV122 || '',
      stamp: stampNow(),
      token: ++token,
      data: null,
      fallback: false,
      busy: false,
      openedAt: Date.now(),
      after: options.after || ''
    };
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-controls', 'contactMenuV122');
    wrap.addEventListener('click', onMenuClick);
    wrap.addEventListener('keydown', onMenuKey);
    place();
    try {
      menu.list.focus({ preventScroll: true });
    } catch {
      /* фокус недоступен */
    }
    if (!signedIn()) return drawGuest();
    load();
  }

  const alive = mine => !!menu && menu.token === mine && menu.stamp === stampNow();
  function focusFirst(preferred) {
    const list = items(),
      target =
        (preferred &&
          menu.list.querySelector(`[data-contact-act-v122="${preferred}"], [data-contact-off-v122="${preferred}"]`)) ||
        list.find(el => el.tagName !== 'DIV') ||
        list[0] ||
        menu.list;
    try {
      target.focus({ preventScroll: true });
    } catch {
      /* фокус недоступен */
    }
  }

  function drawGuest() {
    menu.note.textContent = 'Войди, чтобы написать или позвонить. После входа вернём тебя к этой карточке.';
    menu.note.hidden = false;
    menu.list.innerHTML = `<button type="button" role="menuitem" tabindex="-1" class="contact-item-v122" data-contact-guest-v122="message"><span class="contact-glyph-v122" aria-hidden="true">${GLYPH.message}</span><span class="contact-text-v122"><b>${NAMES.message}</b><small>Нужен вход</small></span></button><button type="button" role="menuitem" tabindex="-1" class="contact-item-v122" data-contact-guest-v122="call"><span class="contact-glyph-v122" aria-hidden="true">${GLYPH.call}</span><span class="contact-text-v122"><b>${NAMES.call}</b><small>Нужен вход</small></span></button>`;
    place();
    focusFirst();
  }

  async function load(preferred) {
    const mine = menu.token;
    menu.data = null;
    menu.fallback = false;
    menu.list.setAttribute('aria-busy', 'true');
    menu.list.innerHTML = '';
    menu.note.hidden = true;
    status('Проверяем доступные способы связи…');
    place();
    let data = null,
      error = null;
    try {
      ({ data, error } = await db.rpc('gimi_contact_v122', { p_kind: menu.kind, p_id: menu.id }));
    } catch (problem) {
      error = problem;
    }
    if (!alive(mine)) return;
    menu.list.removeAttribute('aria-busy');
    status('');
    if (error && missing(error)) return drawFallback();
    if (error) return drawProblem(error);
    draw(data, preferred);
  }

  function draw(data, preferred) {
    menu.data = data;
    if (!data?.ok) {
      const why =
        {
          self: 'Это твоя карточка — связываться здесь не с кем.',
          user_unavailable: 'Пользователь недоступен: профиль удалён или скрыт.',
          wish_unavailable: 'Желание скрыто или недоступно — связаться по нему нельзя.'
        }[data?.reason] || 'Связь по этой карточке сейчас недоступна.';
      menu.list.innerHTML = `<div role="menuitem" aria-disabled="true" tabindex="-1" class="contact-item-v122 contact-off-v122"><span class="contact-text-v122"><small>${safe(why)}</small></span></div>${data?.reason === 'wish_unavailable' ? step('catalog', 'Смотреть другие желания') : ''}`;
      place();
      return focusFirst();
    }
    menu.head.textContent = 'Связаться: ' + (data.peer_name || 'пользователь');
    const note =
      data.role === 'staff'
        ? 'Ты пишешь от имени магазина. Контакты покупателя сотруднику не показываются.'
        : data.note === 'wish_closed'
          ? 'Желание уже закрыто. Сообщение уйдёт покупателю в личный чат.'
          : '';
    menu.note.textContent = note;
    menu.note.hidden = !note;
    const message = { ...data.message },
      call = { ...data.call },
      phone = { ...data.phone };
    if (menu.place === 'chat' && message.available) message.hint = 'Поле сообщения — внизу переписки';
    else if (message.available && message.new_dialog) message.hint = 'Откроется новый личный диалог';
    if (call.available && !callReady()) {
      call.available = false;
      call.reason = 'browser';
    }
    let html = item('message', message);
    if (!message.available && message.can_read) html += step('read', 'Открыть переписку для чтения');
    if (!message.available && message.reason === 'dialog_limit') html += step('inbox', 'Открыть мои чаты');
    html += item('call', call);
    if (!call.available && call.reason === 'busy' && window.gimmiCalls?.active)
      html += step('panel', 'Показать текущий звонок');
    if (!call.available && ['busy', 'call_limit'].includes(call.reason)) html += step('refresh', 'Проверить ещё раз');
    html += item('phone', phone);
    if (data.role !== 'staff' && typeof openCommunicationV40 === 'function')
      html += step('settings', 'Мои настройки связи и приватности');
    menu.list.innerHTML = html;
    place();
    focusFirst(preferred || menu.after);
    if (menu.after) {
      const chosen = menu.after;
      menu.after = '';
      if (chosen === 'message' && message.available) return void actMessage();
      status(
        chosen === 'call' && call.available
          ? 'Вход выполнен. Чтобы начать звонок, нажми «Позвонить через сайт».'
          : 'Вход выполнен. Выбери доступный способ связи.'
      );
      place();
    }
  }

  /* Сервер ещё не обновлён: остаются прежние действия, решение по каждому принимают прежние серверные функции. */
  function drawFallback() {
    menu.fallback = true;
    const thread =
      menu.kind === 'offer'
        ? { kind: 'offer', id: menu.id }
        : menu.kind === 'chat'
          ? { kind: 'direct', id: menu.id }
          : null;
    menu.data = {
      ok: true,
      thread,
      message: { available: true },
      call: { available: !!thread },
      phone: { available: !!thread }
    };
    let html = item('message', { available: true });
    if (thread)
      html +=
        item('call', callReady() ? { available: true } : { available: false, reason: 'browser' }) +
        item('phone', { available: true });
    menu.list.innerHTML = html;
    place();
    focusFirst();
  }

  function drawProblem(error, retry = 'refresh') {
    const net = offline(error);
    const text = net
      ? 'Нет связи с сервером. Проверь интернет и повтори.'
      : russian(error?.message)
        ? error.message
        : 'Не удалось проверить способы связи. Повтори попытку.';
    const denied = error?.code === '42501';
    menu.list.innerHTML = `<div role="menuitem" aria-disabled="true" tabindex="-1" class="contact-item-v122 contact-off-v122" data-contact-problem-v122><span class="contact-text-v122"><small>${safe(text)}</small></span></div>${denied ? (/ограничен/.test(text) && typeof openSupportV30 === 'function' ? step('support', 'Написать в поддержку') : '') : step(retry, 'Повторить')}`;
    place();
    focusFirst();
    const again = menu.list.querySelector('[data-contact-step-v122]');
    if (again)
      try {
        again.focus({ preventScroll: true });
      } catch {
        /* фокус недоступен */
      }
  }

  /* Прежнее действие кнопки (то, что она делала до объединения). */
  function original(button) {
    bypass = button;
    try {
      button.click();
    } finally {
      bypass = null;
    }
  }

  async function actMessage() {
    if (!menu || menu.busy) return;
    const { data, trigger, place: where } = menu,
      thread = data?.thread;
    if (where === 'chat') {
      close(false);
      const field = document.querySelector('.overlay.show .chat-composer textarea');
      if (field)
        try {
          field.focus();
        } catch {
          /* поле скрыто */
        }
      return;
    }
    if (menu.fallback || !thread || thread.kind === 'team') {
      close(false);
      return original(trigger);
    }
    if (thread.kind === 'offer') {
      close(false);
      return typeof openChat === 'function' ? openChat(thread.id) : original(trigger);
    }
    if (thread.id) {
      close(false);
      return typeof openDirectChatV237 === 'function' ? openDirectChatV237(thread.id) : original(trigger);
    }
    /* Нового диалога ещё нет. Повтор после обрыва связи безопасен: сервер вернёт уже созданный диалог пары. */
    const mine = menu.token;
    menu.busy = true;
    status('Открываем диалог…');
    let chat = null,
      error = null;
    try {
      ({ data: chat, error } = await db.rpc('hochu_direct_chat_open_v237', { p_other: data.peer_id }));
    } catch (problem) {
      error = problem;
    }
    if (!alive(mine)) return;
    menu.busy = false;
    status('');
    if (error) {
      if (offline(error)) return drawProblem(error, 'message');
      /* Отказ сервера (лимит, блокировка): показываем его причину и обновляем доступные способы. */
      await load('message');
      if (alive(mine) && russian(error.message)) {
        status(error.message);
        place();
      }
      return;
    }
    close(false);
    if (typeof openDirectChatV237 === 'function') openDirectChatV237(chat);
  }

  function actCall() {
    if (!menu || menu.busy) return;
    const thread = menu.data?.thread;
    if (!thread?.id || !['offer', 'direct'].includes(thread.kind)) return;
    close(false);
    void gimmiCallsEntry.start(thread.kind, thread.id); /* панель звонка и управление им — прежние */
  }

  async function actPhone() {
    if (!menu || menu.busy) return;
    const thread = menu.data?.thread;
    if (!thread?.id || !['offer', 'direct'].includes(thread.kind)) return;
    const mine = menu.token;
    menu.busy = true;
    status('Запрашиваем номер…');
    let data = null,
      error = null;
    try {
      ({ data, error } = await db.rpc('hochu_phone_v39', {
        p_action: 'contact',
        p_data: { kind: thread.kind, context_id: thread.id }
      }));
    } catch (problem) {
      error = problem;
    }
    if (!alive(mine)) return;
    menu.busy = false;
    status('');
    const slot = menu.list.querySelector('[data-contact-act-v122="phone"]');
    if (error) {
      if (offline(error)) {
        status('Нет связи с сервером. Номер не получен — нажми «Позвонить по телефону» ещё раз.');
        place();
        return;
      }
      return load('phone');
    }
    if (data?.status === 'available' && /^\+[1-9]\d{7,14}$/.test(data.phone || '')) {
      /* Номер существует только в этом узле открытого меню. */
      const link = document.createElement('a');
      link.className = 'contact-item-v122 contact-tel-v122';
      link.setAttribute('role', 'menuitem');
      link.tabIndex = -1;
      link.href = 'tel:' + data.phone;
      link.dataset.contactNumberV122 = '';
      link.innerHTML = `<span class="contact-glyph-v122" aria-hidden="true">${GLYPH.phone}</span><span class="contact-text-v122"><b>Позвонить ${safe(data.phone)}</b><small>Обычный звонок через оператора. Номер исчезнет после закрытия меню.</small></span>`;
      if (slot) slot.replaceWith(link);
      else menu.list.append(link);
      place();
      try {
        link.focus({ preventScroll: true });
      } catch {
        /* фокус недоступен */
      }
      return;
    }
    if (menu.data)
      menu.data.phone = {
        available: false,
        reason:
          data?.status === 'hidden' ? 'phone_hidden' : data?.status === 'need_reply' ? 'need_reply' : 'phone_missing'
      };
    if (slot) {
      slot.insertAdjacentHTML('afterend', item('phone', menu.data.phone));
      slot.remove();
    }
    place();
    focusFirst('phone');
  }

  function actStep(name) {
    if (!menu || menu.busy) return;
    const thread = menu.data?.thread;
    if (name === 'refresh') return void load('call');
    if (name === 'message') return void actMessage();
    close(false);
    if (name === 'read' && thread?.kind === 'offer' && typeof openChat === 'function') return openChat(thread.id);
    if (name === 'inbox' && typeof navigate === 'function') return navigate('inbox');
    if (name === 'catalog' && typeof navigate === 'function') {
      if (overlayOpen() && typeof closeModal === 'function') closeModal();
      return navigate('catalog');
    }
    if (name === 'settings' && typeof openCommunicationV40 === 'function') return openCommunicationV40();
    if (name === 'support' && typeof openSupportV30 === 'function') return openSupportV30();
    if (name === 'panel') document.getElementById('callPanelV38')?.scrollIntoView({ block: 'nearest' });
  }

  function onMenuClick(event) {
    if (!menu) return;
    const shut = event.target.closest('[data-contact-close-v122]');
    if (shut) {
      if (shut.classList.contains('contact-backdrop-v122') && Date.now() - menu.openedAt < 400) return;
      /* второе касание двойного нажатия попадает в подложку */ return close(true);
    }
    const el = event.target.closest('[data-contact-act-v122], [data-contact-step-v122], [data-contact-guest-v122]');
    if (!el || !menu.wrap.contains(el)) return;
    if (el.dataset.contactGuestV122) return guestChoice(el.dataset.contactGuestV122);
    if (el.dataset.contactStepV122) return actStep(el.dataset.contactStepV122);
    const way = el.dataset.contactActV122;
    if (way === 'message') return void actMessage();
    if (way === 'call') return actCall();
    if (way === 'phone') return void actPhone();
  }
  function onMenuKey(event) {
    if (!menu) return;
    const list = items(),
      at = list.indexOf(document.activeElement);
    const go = index => {
      event.preventDefault();
      const el = list[(index + list.length) % list.length];
      if (el) el.focus({ preventScroll: true });
    };
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return close(true);
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      return close(true);
    }
    if (!list.length) return;
    if (event.key === 'ArrowDown') return go(at + 1);
    if (event.key === 'ArrowUp') return go(at < 0 ? list.length - 1 : at - 1);
    if (event.key === 'Home') return go(0);
    if (event.key === 'End') return go(list.length - 1);
    if (
      (event.key === 'Enter' || event.key === ' ') &&
      document.activeElement?.getAttribute('aria-disabled') === 'true'
    )
      event.preventDefault();
  }

  /* Нажатие на кнопку «Связаться»: перехватываем раньше прежнего обработчика. */
  document.addEventListener(
    'click',
    event => {
      const button = event.target.closest?.('[data-contact-v122]');
      if (!button || button === bypass) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (menu && menu.trigger === button) {
        if (Date.now() - menu.openedAt > 350) close(true);
        return;
      } /* двойное нажатие не закрывает только что открытое меню */
      open(button);
    },
    true
  );
  document.addEventListener(
    'keydown',
    event => {
      if (event.key === 'ArrowDown' && !menu && event.target?.matches?.('[data-contact-v122]')) {
        event.preventDefault();
        open(event.target);
      } else if (event.key === 'Escape' && menu) {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    },
    true
  );
  /* Нажатие вне меню на компьютере закрывает его (на телефоне нажатие принимает затемнённая подложка). */
  document.addEventListener(
    'pointerdown',
    event => {
      if (!menu || menu.wrap.contains(event.target) || event.target.closest?.('[data-contact-v122]') === menu.trigger)
        return;
      close(false);
    },
    true
  );
  window.addEventListener('resize', place);
  window.addEventListener(
    'scroll',
    () => {
      if (menu && !menu.wrap.classList.contains('contact-sheet-v122')) place();
    },
    true
  );
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  /* Системный «назад» при открытом меню закрывает только меню: сообщаем адресам экранов (route-v164.js), что шаг уже потрачен. */
  window.addEventListener('popstate', () => { if (menu) gimmiCore.hooks.run('back:taken', {}); close(false); });
  window.addEventListener('pagehide', () => close(false));

  /* Кнопка «назад» (стрелка в окне и системная) сначала закрывает меню. */
  if (typeof arrowBackV50 === 'function') {
    const backBase = arrowBackV50;
    arrowBackV50 = function () {
      if (menu) {
        close(true);
        return;
      }
      return backBase.apply(this, arguments);
    };
  }
  /* Выход и смена аккаунта: меню и показанный номер убираются сразу, ответы прежнего аккаунта не применяются. */
  if (typeof setAccountV29 === 'function') {
    const accountBase = setAccountV29;
    setAccountV29 = function (next) {
      if ((next?.id || null) !== (signedIn() ? user.id : null)) close(false);
      return accountBase.apply(this, arguments);
    };
  }

  /* ---------- Гость: вход с возвращением к выбранному действию ---------- */
  /* Запоминаются только вид карточки, её идентификатор и выбранное действие — на этом устройстве, на два часа. */
  function readReturn() {
    try {
      const saved = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null');
      if (!saved) return null;
      const age = Date.now() - Number(saved.at);
      if (
        !UUID.test(String(saved.id)) ||
        !['user', 'request'].includes(saved.kind) ||
        !['message', 'call'].includes(saved.act) ||
        !(age >= -60000 && age < RETURN_TTL)
      ) {
        localStorage.removeItem(RETURN_KEY);
        return null;
      }
      return saved;
    } catch {
      return null;
    }
  }
  const dropReturn = () => {
    try {
      localStorage.removeItem(RETURN_KEY);
    } catch {
      /* хранилище недоступно */
    }
  };
  function guestChoice(act) {
    const { kind, id } = menu,
      view = typeof viewCurrentV50 !== 'undefined' && viewCurrentV50 ? String(viewCurrentV50.key || '') : '';
    close(false);
    if (['user', 'request'].includes(kind)) {
      try {
        localStorage.setItem(RETURN_KEY, JSON.stringify({ kind, id, act, view: view.split(':')[0], at: Date.now() }));
        localStorage.removeItem('gimi_offer_return_v115'); /* возвращаемся к последнему выбранному действию */
      } catch {
        /* хранилище недоступно: вход без возвращения */
      }
    }
    if (typeof openAuth !== 'function') return;
    openAuth();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (lead) {
      lead.textContent =
        act === 'call' ? 'Войди, чтобы позвонить пользователю через сайт' : 'Войди, чтобы написать пользователю';
      let note = lead.parentNode.querySelector('.auth-draft-v113');
      if (!note) {
        note = document.createElement('p');
        note.className = 'auth-draft-v113';
        lead.after(note);
      }
      note.dataset.contactReturnV122 = '';
      note.textContent =
        'После входа вернём тебя к этой карточке и выбранному способу связи. При регистрации с подтверждением почты открой ссылку из письма в этом же браузере.';
    }
  }
  let restoreTimer = 0;
  function restore(expected, tries = 0) {
    clearTimeout(restoreTimer);
    if (!signedIn() || user.id !== expected) return;
    const saved = readReturn();
    if (!saved) return;
    const again = () => {
      if (tries < 80) restoreTimer = setTimeout(() => restore(expected, tries + 1), 500);
      else dropReturn();
    };
    const ready =
      typeof profile !== 'undefined' && profile && profile.id === expected && typeof requests !== 'undefined';
    if (document.visibilityState === 'hidden' || overlayOpen() || (!ready && tries < 24)) return again();
    dropReturn();
    if (saved.kind === 'request') {
      const wish = requests.find(r => r.id === saved.id);
      if (!wish || wish.is_hidden) {
        if (typeof window.gimiWishGoneV115 === 'function') window.gimiWishGoneV115();
        else say('Желание скрыто или недоступно');
        return;
      }
      if (wish.buyer_id === user.id) {
        if (typeof showRequest === 'function') showRequest(saved.id);
        return;
      }
      if (typeof showRequest === 'function') showRequest(saved.id);
    } else if (saved.id === user.id) return;
    else if (saved.view === 'user' && typeof openUserPage === 'function') openUserPage(saved.id);
    else if (typeof showSeller === 'function') showSeller(saved.id);
    /* Карточка дорисовывается после ответа сервера: ждём её кнопку «Связаться» и открываем то же меню. */
    const key = saved.kind + ':' + saved.id;
    let waits = 0;
    const find = () => {
      if (!signedIn() || user.id !== expected) return;
      const button = [...document.querySelectorAll('.overlay.show [data-contact-v122]')].find(
        b => b.dataset.contactV122 === key && b.offsetParent !== null
      );
      if (button) {
        button.scrollIntoView({ block: 'nearest' });
        return open(button, { after: saved.act });
      }
      if (++waits < 40) restoreTimer = setTimeout(find, 300);
    };
    restoreTimer = setTimeout(find, 300);
  }

  let lastStamp = stampNow(),
    lastUser = signedIn() ? user.id : null;
  /* ГИММИ 157.5 (CL2-PERF-05): смена аккаунта — по событию gimmi:account, редкий опрос остаётся страховкой. */
  const tickV157 = () => {
    const now = stampNow(),
      id = signedIn() ? user.id : null;
    if (now !== lastStamp) {
      lastStamp = now;
      if (menu && menu.stamp !== now) close(false);
    }
    if (id !== lastUser) {
      lastUser = id;
      clearTimeout(restoreTimer);
      if (id) restore(id);
    }
  };
  document.addEventListener('gimmi:account', () => setTimeout(tickV157, 0));
  setInterval(tickV157, 10000); /* ГИММИ 158 (AUDIT-027): смена аккаунта — по событию, опрос только страховка */
  if (lastUser) restore(lastUser);

  // аудит, п. 090: общая шина вместо своего наблюдателя; PERF-001: разбираем только добавленные кнопки
  const BUTTONS = 'button[data-on-click],button[data-meet-chat-v101],[data-team-deal-v120] button[data-team-chat]';
  gimmiCore.dom.on((records, seek) => schedule(records.length ? seek(BUTTONS) : null), { match: BUTTONS });
  gimmiCore.dom.on(() => { if (menu && !menu.trigger.isConnected) schedule([]); });
  schedule();
  window.gimiContactV122 = { open: button => open(button), close: () => close(false), scan, isOpen: () => !!menu };
})();
