/* Гимми v120 — ответственный сотрудник магазина по сделке.
   Владелец магазина (или менеджер с правом назначать) закрепляет за сделкой менеджера команды и его задачи:
   переписка, подготовка, выдача заказа. Покупатель видит «Твой заказ ведёт …». Сотрудник видит свои задачи,
   пишет в диалоге сделки от имени магазина и отмечает подготовку и выдачу — только то, что ему назначено.
   Все права проверяет сервер (gimi_deal_team_v120); здесь только показ и отправка.
   Продавец без команды ничего нового не видит. */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const TASKS = [
    ['chat', 'Переписка', 'читает и пишет в диалоге этой сделки от имени магазина'],
    ['prepare', 'Подготовка', 'отмечает, что заказ готов к передаче или работа начата'],
    ['handout', 'Выдача заказа', 'отмечает, что заказ передан или работа выполнена']
  ];
  const TASK = { chat: 'переписка', prepare: 'подготовка', handout: 'выдача заказа' };
  const STEP = {
    ready: 'Отметить: готов к передаче',
    shipped: 'Отметить: передан или отправлен',
    started: 'Отметить: работа начата',
    work_done: 'Отметить: работа выполнена'
  };
  const NOTICE_TASK = new Set(['Тебе назначена сделка', 'Назначение по сделке изменено', 'Новое сообщение по сделке']);
  const NOTICE_OWNER = new Set([
    'Назначен ответственный по сделке',
    'Ответственный по сделке снят',
    'Сделка вернулась к тебе',
    'Сотрудник обновил этап сделки'
  ]);
  const states = new Map(); // id сделки → состояние назначения
  const authors = new Map(); // id предложения → Map(id автора → имя)
  let unavailable = false,
    lastUser = null;
  const fresh = () => {
    const now = me();
    if (now !== lastUser) {
      lastUser = now;
      states.clear();
      authors.clear();
    }
  };
  const missing = error =>
    ['PGRST202', '42883'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const reason = error => {
    const text = String(error?.message || '');
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(text))
      return 'Нет связи с сервером. Проверь интернет и повтори — повтор безопасен.';
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повтори попытку.';
  };
  const tasksText = list =>
    (list || [])
      .map(key => TASK[key])
      .filter(Boolean)
      .join(', ') || 'без отдельных задач';
  const moment = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  const stageName = stage =>
    (typeof dealStageLabels !== 'undefined' && dealStageLabels[stage]) || stage || 'Этап уточняется';
  const back = () => (typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal());
  const view = (key, reopen) => {
    if (typeof enterViewV50 === 'function') enterViewV50(key, reopen);
  };

  async function rpc(action, data = {}) {
    const { data: result, error } = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: data });
    if (error) {
      if (missing(error)) unavailable = true;
      throw error;
    }
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }

  /* ---------- Блок в сделке: покупатель и владелец ---------- */
  function blockInner(state) {
    const a = state.assignment;
    if (state.role === 'buyer') {
      if (!a) return '';
      return `<b>Твой заказ ведёт ${safe(a.name)}</b><p class="small muted">${safe(a.role_title)}${a.shop_name ? ' «' + safe(a.shop_name) + '»' : ''} · ${safe(tasksText(a.tasks))}</p>`;
    }
    if (!state.team_available) return '';
    const head = a
      ? `<b>Сделку ведёт ${safe(a.name)}</b><p class="small muted">${safe(tasksText(a.tasks))} · назначен ${safe(moment(a.assigned_at))}</p>${a.active ? '' : '<p class="notice small" role="status">Доступ сотрудника сейчас не действует: он вышел из команды, ограничен или сделка завершена. Сделку ведёшь ты.</p>'}`
      : '<b>Ответственный сотрудник</b><p class="small muted">Сделку ведёшь ты. Можно закрепить её за менеджером команды.</p>';
    const actions = state.can_manage
      ? `<div class="team-actions-v120"><button type="button" class="btn ghost small" data-team-act="assign">${a ? 'Заменить или изменить задачи' : 'Назначить сотрудника'}</button>${a ? '<button type="button" class="btn ghost small" data-team-act="unassign">Снять ответственного</button>' : ''}</div>`
      : '';
    return head + actions;
  }
  function historyMarkup(state) {
    const rows = state.history || [];
    if (!rows.length) return '';
    const who = row =>
      row.actor_role === 'owner'
        ? 'Владелец магазина'
        : row.actor_role === 'manager'
          ? 'Менеджер магазина' + (row.actor_name ? ' ' + row.actor_name : '')
          : row.actor_role === 'employee'
            ? 'Сотрудник магазина'
            : 'Автоматически';
    const what = row => {
      const tasks = ` (${tasksText(row.tasks)})`;
      if (row.kind === 'assigned') return `Назначен ответственный: ${row.name}${tasks}`;
      if (row.kind === 'replaced')
        return `Ответственный заменён: ${row.previous_name || 'прежний сотрудник'} → ${row.name}${tasks}`;
      if (row.kind === 'tasks') return `Изменены задачи: ${row.name}${tasks}`;
      if (row.kind === 'removed') return `Ответственный снят: ${row.name}. Сделку ведёт владелец магазина`;
      if (row.kind === 'returned') return `${row.name} больше не в команде. Сделка вернулась владельцу магазина`;
      if (row.kind === 'prepared') return `${row.name}: подготовка отмечена`;
      if (row.kind === 'handed') return `${row.name}: выдача отмечена`;
      return 'Изменение назначения';
    };
    return `<div data-team-history-v120><b class="team-history-title-v120">Ответственный сотрудник</b><ol class="deal-timeline team-timeline-v120">${rows.map(row => `<li><b>${safe(what(row))}</b><p class="small muted">${safe(who(row))} · ${safe(moment(row.at))}</p></li>`).join('')}</ol></div>`;
  }
  function paintDeal(id) {
    const state = states.get(id);
    for (const host of document.querySelectorAll(`[data-team-v120="${CSS.escape(id)}"]`)) {
      const html = state ? blockInner(state) : '';
      host.hidden = !html;
      host.innerHTML = html;
      host.dataset.role = state?.role || '';
      const panel = host.closest('#dealFlowPanel') || host.parentElement,
        history = panel?.querySelector('.deal-history-v36');
      if (history) {
        history.querySelector('[data-team-history-v120]')?.remove();
        if (state) history.insertAdjacentHTML('beforeend', historyMarkup(state));
      }
    }
  }
  async function loadDeal(id) {
    fresh();
    if (unavailable || !me() || !id) return null;
    const who = me();
    try {
      const state = await rpc('get', { deal_id: id });
      if (me() !== who) return null;
      states.set(id, state);
      paintDeal(id);
      return state;
    } catch {
      return null;
    }
  }
  if (typeof dealFlowMarkup === 'function') {
    const base = dealFlowMarkup;
    dealFlowMarkup = function (s) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!s?.deal_id || unavailable || typeof html !== 'string') return html;
        const slot = `<section class="team-v120" data-team-v120="${safe(s.deal_id)}" aria-label="Кто ведёт сделку" hidden></section>`,
          marker = '<section class="deal-next-v36">';
        setTimeout(() => {
          loadDeal(s.deal_id);
        }, 0);
        return html.includes(marker) ? html.replace(marker, slot + marker) : slot + html;
      } catch {
        return html;
      }
    };
  }
  const armed = new WeakMap();
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-team-act]');
    if (!button || button.disabled) return;
    const id = button.closest('[data-team-v120]')?.dataset.teamV120 || button.dataset.teamDeal,
      action = button.dataset.teamAct;
    if (!id) return;
    event.preventDefault();
    if (action === 'assign') return openAssign(id);
    if (action !== 'unassign') return;
    if (armed.get(button) !== true) {
      armed.set(button, true);
      button.textContent = 'Подтвердить: снять';
      setTimeout(() => {
        if (button.isConnected && armed.get(button)) {
          armed.delete(button);
          button.textContent = 'Снять ответственного';
        }
      }, 7000);
      return;
    }
    const who = me(),
      current = states.get(id);
    button.disabled = true;
    try {
      const state = await rpc('unassign', { deal_id: id, expected: current?.assignment?.id || 0 });
      if (me() !== who) return;
      states.set(id, state);
      paintDeal(id);
      say(state.changed ? 'Ответственный снят. Сделку ведёшь ты' : 'Ответственного уже нет');
      if (button.dataset.teamBoard) openBoard(button.dataset.teamBoard);
    } catch (error) {
      if (me() !== who) return;
      say(reason(error));
      if (button.isConnected) button.disabled = false;
      if (error?.code === '40001') loadDeal(id);
    }
  });

  /* ---------- Окна по требованию (164.3.78, аудит, п. 088): назначение, сделки команды, задачи сотрудника, диалог ---------- */
  window.teamShareV164 = { TASKS, STEP, states, rpc, me, safe, say, reason, tasksText, moment, stageName, back, view, paintDeal };
  async function openScreen(name, ...args) {
    if (!requireAuth()) return;
    const who = me();
    try {
      await lazyScriptV138('team-screens-v164.js');
    } catch (e) {
      gimmiCore.report('team_screens', 'team-v120', e);
      return say('Раздел не загрузился. Проверь интернет и нажми ещё раз.');
    }
    if (me() === who) return window.teamScreensV164[name](...args);
  }
  const openAssign = (id, shop = null) => openScreen('assign', id, shop),
    openBoard = shop => openScreen('board', shop),
    openTasks = () => openScreen('tasks'),
    openDeal = id => openScreen('deal', id);

  /* ---------- Обычный диалог: подпись сообщений сотрудников ---------- */
  function parties(offerId) {
    const offer = typeof offers !== 'undefined' ? offers.find(o => o.id === offerId) : null;
    const request = offer && typeof requests !== 'undefined' ? requests.find(r => r.id === offer.request_id) : null;
    return offer && request ? { seller: offer.seller_id, buyer: request.buyer_id } : null;
  }
  async function loadAuthors(offerId) {
    if (unavailable || authors.get(offerId)?.loading) return;
    const who = me(),
      entry = authors.get(offerId) || new Map();
    entry.loading = true;
    authors.set(offerId, entry);
    try {
      const data = await rpc('authors', { offer_id: offerId });
      if (me() !== who) return;
      for (const row of data.authors || []) entry.set(row.user_id, row.name);
      entry.loaded = true;
      for (const label of document.querySelectorAll(`[data-team-author="${CSS.escape(offerId)}"]`)) {
        const name = entry.get(label.dataset.sender);
        if (name) label.textContent = 'Сотрудник магазина: ' + name;
      }
    } catch {
      /* подпись останется общей */
    } finally {
      entry.loading = false;
    }
  }
  if (typeof chatRowsMarkupV37 === 'function') {
    const base = chatRowsMarkupV37;
    chatRowsMarkupV37 = function (s) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!s || s.kind !== 'offer' || typeof html !== 'string' || !me()) return html;
        const who = parties(s.id);
        if (!who) return html;
        const staff = (s.rows || []).filter(
          m => m.sender_id && m.sender_id !== who.seller && m.sender_id !== who.buyer && !m.call_v41
        );
        if (!staff.length) return html;
        const known = authors.get(s.id),
          template = document.createElement('template');
        template.innerHTML = html;
        for (const m of staff) {
          const bubble = template.content.querySelector(`[data-chat-message-v37="${CSS.escape(String(m.id))}"]`);
          if (!bubble) continue;
          /* Владелец магазина видит сообщение сотрудника на своей стороне диалога. */
          if (me() === who.seller) bubble.classList.remove('other');
          const label = document.createElement('div');
          label.className = 'team-author-v120';
          label.dataset.teamAuthor = s.id;
          label.dataset.sender = m.sender_id;
          label.textContent = 'Сотрудник магазина' + (known?.get(m.sender_id) ? ': ' + known.get(m.sender_id) : '');
          bubble.prepend(label);
        }
        if (!known?.loaded || staff.some(m => !known.get(m.sender_id))) setTimeout(() => loadAuthors(s.id), 0);
        return template.innerHTML;
      } catch {
        return html;
      }
    };
  }

  /* ---------- Уведомления ---------- */
  async function markRead(noticeId) {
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
      reportError('caught_error', 'team-v120', 'markNotice', e);
    }
  }
  window.gimiTeamNoticeV120 = async function (offerId, noticeId, chat) {
    const who = me();
    try {
      const data = await rpc('my');
      if (me() !== who) return;
      const item = (data.items || []).find(x => x.offer_id === offerId);
      await markRead(noticeId);
      if (!item) return say('Назначение снято или сделка завершена');
      if (chat && item.tasks.includes('chat')) {
        await openDeal(item.deal_id);
        return openScreen('chat', item.deal_id, item);
      }
      return openDeal(item.deal_id);
    } catch (error) {
      if (me() === who) say(reason(error));
    }
  };
  window.gimiTeamOwnerNoticeV120 = async function (offerId, noticeId) {
    await markRead(noticeId);
    const deal = typeof deals !== 'undefined' ? deals.find(d => d.offer_id === offerId) : null;
    if (deal && typeof openDealFlow === 'function') return openDealFlow(deal.id);
    say('Сделка уже недоступна');
  };
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (notice) {
      if (notice?.offer_id && NOTICE_TASK.has(notice.title))
        return `<button class="btn small" data-on-click="gimiTeamNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}',${notice.title === 'Новое сообщение по сделке'})">${notice.title === 'Новое сообщение по сделке' ? 'Открыть переписку' : 'Открыть задачу'}</button>`;
      if (notice?.title === 'Назначение по сделке снято') return '';
      if (notice?.offer_id && NOTICE_OWNER.has(notice.title))
        return `<button class="btn small" data-on-click="gimiTeamOwnerNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}')">Открыть сделку</button>`;
      return base.apply(this, arguments);
    };
  }

  /* ---------- Вход из бизнес-инструментов ---------- */
  if (typeof openBusinessHub === 'function') {
    const base = openBusinessHub;
    openBusinessHub = async function () {
      const result = await base.apply(this, arguments);
      try {
        fresh();
        const host = result?.host;
        if (!host?.isConnected || unavailable || !me()) return result;
        const who = me(),
          data = await rpc('my');
        if (me() !== who || !host.isConnected || host.querySelector('[data-team-hub-v120]')) return result;
        const count = (data.items || []).length;
        if (!count && !data.can_board) return result;
        const card = document.createElement('article');
        card.className = 'card team-hub-v120';
        card.dataset.teamHubV120 = '';
        card.innerHTML = `<b>Сделки команды</b><p class="small muted">Ответственные по сделкам магазина: переписка, подготовка и выдача заказа.</p><div class="workspace-actions">${count ? `<button class="btn" type="button" data-team-hub="tasks">Мои задачи по сделкам · ${count}</button>` : ''}${data.can_board ? '<button class="btn ghost" type="button" data-team-hub="board">Сделки и ответственные</button>' : ''}</div>`;
        host.prepend(card);
        card.querySelector('[data-team-hub=tasks]')?.addEventListener('click', () => openTasks());
        card.querySelector('[data-team-hub=board]')?.addEventListener('click', () => openBoard(''));
      } catch (e) {
        reportError('caught_error', 'team-v120', 'hubButtons', e);
      }
      return result;
    };
  }

  document.addEventListener('gimmi:account', () => setTimeout(fresh, 0));
  setInterval(fresh, 10000); /* ГИММИ 158 (AUDIT-027): смена аккаунта — по событию, опрос только страховка */
  window.gimiTeamV120 = {
    openTasks,
    openDeal,
    openBoard,
    openAssign,
    state: id => {
      fresh();
      return states.get(id) || null;
    },
    get unavailable() {
      return unavailable;
    }
  };
})();
