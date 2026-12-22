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
    lastUser = null,
    chatTimer = null;
  const fresh = () => {
    const now = me();
    if (now !== lastUser) {
      lastUser = now;
      states.clear();
      authors.clear();
      clearInterval(chatTimer);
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

  /* ---------- Назначение ---------- */
  async function openAssign(id, boardShop = null) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    /* Открыто из окна сделки: запоминаем его, чтобы «Назад» вернул к сделке, а не на страницу под ней. */
    try {
      if (
        boardShop === null &&
        typeof enterViewV50 === 'function' &&
        !viewRestoringV50 &&
        viewCurrentV50?.key !== 'deal-flow:' + id &&
        document.querySelector(`#dealFlowPanel [data-team-v120="${CSS.escape(id)}"]`) &&
        typeof openDealFlow === 'function'
      )
        enterViewV50('deal-flow:' + id, () => openDealFlow(id));
    } catch (e) {
      reportError('caught_error', 'team-v120', 'enterDeal', e);
    }
    view('team-assign:' + id, () => openAssign(id, boardShop));
    modal({
      title: 'Ответственный сотрудник',
      body: '<section class="team-assign-v120" data-team-assign-v120><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-team-assign-v120]'),
      who = me();
    let state;
    try {
      state = await rpc('get', { deal_id: id });
    } catch (error) {
      if (me() === who && host?.isConnected)
        host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host);
      return;
    }
    if (me() !== who || !host?.isConnected) return;
    states.set(id, state);
    const a = state.assignment,
      list = state.candidates || [];
    if (!state.can_manage) {
      host.innerHTML =
        '<p class="notice" role="alert">Назначать ответственного может владелец магазина с командой или менеджер с этим правом. Сделка должна быть активной.</p><button class="btn ghost block" type="button" data-team-back>Назад</button>';
      bindBack(host);
      return;
    }
    if (!list.length) {
      host.innerHTML = `<p>В команде пока нет менеджеров, которые приняли приглашение.</p><p class="small muted">Пригласи сотрудника в разделе «Команда и показатели»: назначить можно только того, кто сам принял приглашение.</p>${typeof openBusinessHub === 'function' ? '<button class="btn block" type="button" onclick="openBusinessHub()">Открыть бизнес-инструменты</button>' : ''}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host);
      return;
    }
    const shops = new Set(list.map(c => c.shop_id));
    host.innerHTML = `<form data-team-form-v120 novalidate>
        <label class="fieldset" style="display:block"><span class="fieldlabel">Сотрудник</span><select class="field" name="employee" required>
          <option value="" ${a ? '' : 'selected'} disabled>Выбери менеджера</option>${list.map(c => `<option value="${safe(c.user_id)}|${safe(c.shop_id)}" ${a && a.employee_id === c.user_id && a.shop_id === c.shop_id ? 'selected' : ''}>${safe(c.name)}${shops.size > 1 ? ' · ' + safe(c.shop_name) : ''}</option>`).join('')}</select></label>
        <fieldset class="team-tasks-v120"><legend class="fieldlabel">Задачи — необязательно</legend>${TASKS.map(([key, title, hint]) => `<label class="team-task-v120"><input type="checkbox" name="task" value="${key}" ${a?.tasks?.includes(key) ? 'checked' : ''}><span><b>${title}</b><br><span class="small muted">${hint}</span></span></label>`).join('')}</fieldset>
        <p class="small muted">Покупатель увидит, кто ведёт его заказ. Сотрудник получит уведомление и доступ только к этой сделке и только к отмеченным задачам. Согласование условий, цена, отмена, возвраты и управление командой остаются у тебя; подтверждение получения и отзыв — у покупателя.</p>
        <p class="notice" role="alert" data-team-error-v120 hidden></p>
        <button class="btn block" type="submit" data-main-action-v51>${a ? 'Сохранить' : 'Назначить'}</button>
        <button class="btn ghost block" type="button" data-team-back>Назад</button></form>`;
    bindBack(host);
    const form = host.querySelector('form'),
      error = form.querySelector('[data-team-error-v120]');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      error.hidden = true;
      const [employee, shop] = String(form.elements.employee.value || '').split('|');
      if (!employee) {
        error.textContent = 'Выбери сотрудника';
        error.hidden = false;
        return;
      }
      const tasks = [...form.querySelectorAll('[name=task]:checked')].map(box => box.value);
      const submit = form.querySelector('[type=submit]'),
        label = submit.textContent;
      form.dataset.busy = '1';
      submit.disabled = true;
      submit.textContent = 'Сохраняем…';
      try {
        const next = await rpc('assign', {
          deal_id: id,
          employee_id: employee,
          shop_id: shop,
          tasks,
          expected: states.get(id)?.assignment?.id || 0
        });
        if (me() !== who) return;
        states.set(id, next);
        say(next.changed ? 'Ответственный назначен. Сотрудник получит уведомление' : 'Изменений нет');
        await back();
        if (boardShop !== null && !document.querySelector('#modal [data-team-board-v120]')) openBoard(boardShop);
        else paintDeal(id);
      } catch (problem) {
        if (me() !== who || !form.isConnected) return;
        if (problem?.code === '40001') {
          try {
            states.set(id, await rpc('get', { deal_id: id }));
          } catch (e) {
            reportError('caught_error', 'team-v120', 'reloadState', e);
          }
        }
        error.textContent = reason(problem);
        error.hidden = false;
        delete form.dataset.busy;
        submit.disabled = false;
        submit.textContent = label;
      }
    });
  }
  function bindBack(host) {
    host?.querySelectorAll('[data-team-back]').forEach(button => button.addEventListener('click', () => back()));
  }

  /* ---------- Кабинет команды: сделки и ответственные ---------- */
  async function openBoard(shop) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    view('team-board:' + shop, () => openBoard(shop));
    modal({
      title: 'Сделки и ответственные',
      body: '<section class="team-board-v120" data-team-board-v120><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-team-board-v120]'),
      who = me();
    let data;
    try {
      data = await rpc('board', shop ? { shop_id: shop } : {});
    } catch (error) {
      if (me() === who && host?.isConnected) {
        host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`;
        bindBack(host);
      }
      return;
    }
    if (me() !== who || !host?.isConnected) return;
    const owner = (data.shops || []).some(s => s.owner),
      roleName = t => (t.role === 'manager' ? 'менеджер' : 'наблюдатель'),
      statusName = t =>
        ({
          pending: 'приглашение не принято',
          active: 'в команде',
          declined: 'отклонил приглашение',
          removed: 'удалён'
        })[t.status] || t.status;
    host.innerHTML = `<p class="small muted">Назначить на сделку можно менеджера, который сам принял приглашение в команду. Покупатель видит имя ответственного; сотрудник — только свою сделку и свои задачи.</p>
      <h3>Активные сделки</h3>${
        (data.deals || [])
          .map(
            d => `<article class="card team-deal-v120" data-team-v120-row="${safe(d.deal_id)}"><b>${safe(d.title)}</b><p class="small muted">${safe(stageName(d.stage))} · выбран ${safe(moment(d.selected_at))}</p>
          <p>${d.assignment ? `Ведёт <b>${safe(d.assignment.name)}</b> · ${safe(tasksText(d.assignment.tasks))}${d.assignment.active ? '' : ' · <span class="team-off-v120">доступ не действует</span>'}` : 'Ведёт владелец магазина'}</p>
          <div class="team-actions-v120"><button type="button" class="btn ghost small" data-team-board-assign="${safe(d.deal_id)}">${d.assignment ? 'Заменить или изменить задачи' : 'Назначить сотрудника'}</button>${d.assignment ? `<button type="button" class="btn ghost small" data-team-act="unassign" data-team-deal="${safe(d.deal_id)}" data-team-board="${safe(shop || '')}">Снять ответственного</button>` : ''}</div></article>`
          )
          .join('') || '<p class="empty">Активных сделок нет.</p>'
      }
      <h3>Команда</h3>${
        (data.team || [])
          .map(
            t => `<article class="card team-member-v120"><b>${safe(t.name)}</b><p class="small muted">${safe(roleName(t))} · ${safe(statusName(t))}${t.work_name && t.profile_name !== t.name ? ' · в профиле: ' + safe(t.profile_name) : ''}</p>
          ${
            owner && ['pending', 'active'].includes(t.status)
              ? `<form data-team-member-v120="${safe(t.user_id)}" data-shop="${safe(t.shop_id)}"><label class="fieldset" style="display:block"><span class="fieldlabel">Рабочее имя для покупателей — необязательно</span><input class="field" name="work_name" maxlength="40" value="${safe(t.work_name || '')}" placeholder="${safe(t.profile_name)}"></label>
            ${t.role === 'manager' ? `<label class="growth-check team-right-v120"><input type="checkbox" name="can_assign" ${t.can_assign ? 'checked' : ''}><span>Может назначать ответственных по сделкам магазина</span></label>` : ''}
            <p class="small" role="alert" data-team-error-v120 hidden></p><button class="btn ghost small" type="submit">Сохранить</button></form>`
              : t.can_assign
                ? '<p class="small">Может назначать ответственных.</p>'
                : ''
          }</article>`
          )
          .join('') || '<p class="empty">В команде пока никого нет.</p>'
      }
      <button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host
      .querySelectorAll('[data-team-board-assign]')
      .forEach(button =>
        button.addEventListener('click', () => openAssign(button.dataset.teamBoardAssign, shop || ''))
      );
    host.querySelectorAll('form[data-team-member-v120]').forEach(form =>
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (form.dataset.busy) return;
        const error = form.querySelector('[data-team-error-v120]'),
          submit = form.querySelector('[type=submit]'),
          box = form.elements.can_assign;
        error.hidden = true;
        form.dataset.busy = '1';
        submit.disabled = true;
        try {
          const payload = {
            shop_id: form.dataset.shop,
            user_id: form.dataset.teamMemberV120,
            work_name: form.elements.work_name.value
          };
          if (box) payload.can_assign = box.checked;
          const saved = await rpc('member', payload);
          if (me() !== who || !form.isConnected) return;
          form.elements.work_name.value = saved.work_name || '';
          say('Сохранено');
          const title = form.closest('article')?.querySelector('b');
          if (title) title.textContent = saved.name;
        } catch (problem) {
          if (me() === who && form.isConnected) {
            error.textContent = reason(problem);
            error.hidden = false;
          }
        } finally {
          delete form.dataset.busy;
          if (submit.isConnected) submit.disabled = false;
        }
      })
    );
  }

  /* ---------- Сотрудник: мои задачи ---------- */
  async function openTasks() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    view('team-tasks', () => openTasks());
    modal({
      title: 'Мои задачи по сделкам',
      body: '<section class="team-tasks-list-v120" data-team-tasks-v120><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-team-tasks-v120]'),
      who = me();
    let data;
    try {
      data = await rpc('my');
    } catch (error) {
      if (me() === who && host?.isConnected) {
        host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`;
        bindBack(host);
      }
      return;
    }
    if (me() !== who || !host?.isConnected) return;
    host.innerHTML = `<p class="small muted">Здесь сделки магазина, которые закрепил за тобой владелец или менеджер. Тебе доступны только отмеченные задачи; остальное остаётся у владельца магазина и покупателя.</p>${(data.items || []).map(item => `<article class="card team-deal-v120"><b>${safe(item.title)}</b><p class="small muted">${safe(item.shop_name || 'Магазин')} · ${safe(stageName(item.stage))}</p><p>Задачи: ${safe(tasksText(item.tasks))}</p><button type="button" class="btn block" data-team-open="${safe(item.deal_id)}">Открыть</button></article>`).join('') || '<p class="empty">Сейчас за тобой нет сделок.</p>'}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host
      .querySelectorAll('[data-team-open]')
      .forEach(button => button.addEventListener('click', () => openDeal(button.dataset.teamOpen)));
  }
  function gone(host, error) {
    const lost = error?.code === '42501';
    host.innerHTML = `<p class="notice" role="alert">${safe(lost ? 'Назначение снято или сделка завершена. Доступ к ней закрыт.' : reason(error))}</p>${lost ? '<button class="btn block" type="button" data-team-list>К моим задачам</button>' : '<button class="btn block" type="button" data-team-retry>Повторить</button>'}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host.querySelector('[data-team-list]')?.addEventListener('click', () => openTasks());
  }
  async function openDeal(id) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    clearInterval(chatTimer);
    view('team-deal:' + id, () => openDeal(id));
    modal({
      title: 'Сделка магазина',
      body: '<section class="team-deal-view-v120" data-team-deal-v120><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-team-deal-v120]'),
      who = me();
    const draw = data => {
      const price = data.price != null && typeof money === 'function' ? money(data.price) : '',
        avail = data.availability;
      host.innerHTML = `<h3>${safe(data.title)}</h3><span class="chip green">${safe(stageName(data.stage))}</span>
        <dl class="team-facts-v120"><div><dt>Магазин</dt><dd>${safe(data.shop_name || '')}</dd></div><div><dt>Покупатель</dt><dd>${safe(data.buyer_name)}</dd></div><div><dt>Количество</dt><dd>${Number(data.quantity) || 1}</dd></div>${price ? `<div><dt>Согласованная цена</dt><dd>${price}</dd></div>` : ''}<div><dt>Твои задачи</dt><dd>${safe(tasksText(data.tasks))}</dd></div></dl>
        ${avail?.status === 'expected' && window.gimiAvailabilityV119 ? `<p class="notice small">При выборе продавца товара не было: ожидалось поступление ${safe(window.gimiAvailabilityV119.period(avail.expected_from, avail.expected_to))}.</p>` : ''}
        ${data.terms ? `<details class="team-terms-v120"><summary>Условия, принятые покупателем</summary><p class="qa-text">${safe(data.terms)}</p></details>` : ''}
        <div class="team-actions-v120 team-main-v120">${data.tasks.includes('chat') ? '<button type="button" class="btn block" data-team-chat>Переписка с покупателем</button>' : ''}${(data.steps || []).map(step => `<button type="button" class="btn block" data-team-step="${step}">${STEP[step] || step}</button>`).join('')}</div>
        ${data.tasks.some(t => t !== 'chat') && !(data.steps || []).length ? `<p class="small muted">${['selected'].includes(data.stage) ? 'Отметки появятся, когда покупатель и владелец магазина согласуют условия.' : 'На этом этапе отметок для твоих задач нет.'}</p>` : ''}
        <p class="small muted">Согласование условий, цена, отмена и возвраты — у владельца магазина. Подтверждение получения и отзыв — у покупателя. Контакты покупателя здесь не показываются.</p>
        <p class="notice" role="alert" data-team-error-v120 hidden></p>
        <button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host);
      host.querySelector('[data-team-chat]')?.addEventListener('click', () => openChatFor(id, data));
      host.querySelectorAll('[data-team-step]').forEach(button =>
        button.addEventListener('click', async () => {
          const step = button.dataset.teamStep,
            error = host.querySelector('[data-team-error-v120]');
          if (armed.get(button) !== true) {
            armed.set(button, true);
            button.textContent = 'Подтвердить: ' + (STEP[step] || step).replace(/^Отметить: /, '');
            setTimeout(() => {
              if (button.isConnected && armed.get(button)) {
                armed.delete(button);
                button.textContent = STEP[step] || step;
              }
            }, 7000);
            return;
          }
          if (button.disabled) return;
          host.querySelectorAll('button').forEach(b => {
            b.disabled = true;
          });
          error.hidden = true;
          try {
            const next = await rpc('step', { deal_id: id, step, revision: data.revision });
            if (me() !== who || !host.isConnected) return;
            say('Этап сохранён. Покупатель и владелец магазина получат уведомление');
            draw(next);
          } catch (problem) {
            if (me() !== who || !host.isConnected) return;
            if (problem?.code === '42501' && /снято|недоступна/.test(problem.message || '')) return gone(host, problem);
            if (problem?.code === '40001') {
              try {
                const again = await rpc('view', { deal_id: id });
                if (host.isConnected) {
                  draw(again);
                  say(reason(problem));
                }
              } catch (e) {
                gone(host, e);
              }
              return;
            }
            host.querySelectorAll('button').forEach(b => {
              b.disabled = false;
            });
            error.textContent = reason(problem);
            error.hidden = false;
          }
        })
      );
    };
    try {
      const data = await rpc('view', { deal_id: id });
      if (me() !== who || !host?.isConnected) return;
      draw(data);
    } catch (error) {
      if (me() === who && host?.isConnected) {
        gone(host, error);
        host.querySelector('[data-team-retry]')?.addEventListener('click', () => openDeal(id));
      }
    }
  }

  /* ---------- Сотрудник: диалог сделки ---------- */
  function openChatFor(id, deal) {
    clearInterval(chatTimer);
    view('team-chat:' + id, () => openChatFor(id, deal));
    modal({
      title: 'Переписка по сделке',
      body: `<section class="team-chat-v120" data-team-chat-v120="${safe(id)}"><p class="small muted">${safe(deal?.title || '')}. Ты пишешь от имени магазина${deal?.shop_name ? ' «' + safe(deal.shop_name) + '»' : ''}: покупатель видит сообщение магазина, владелец видит, что пишешь ты.</p>
        <div class="chat team-chat-list-v120" data-team-chat-list aria-live="polite">Загрузка сообщений…</div>
        <form class="chat-composer team-composer-v120" data-team-chat-form><textarea rows="2" class="field" name="body" placeholder="Написать покупателю…" maxlength="2000" required aria-label="Сообщение покупателю"></textarea><button class="btn" type="submit" aria-label="Отправить сообщение">➤</button></form>
        <p class="notice small" role="alert" data-team-error-v120 hidden></p>
        <button class="btn ghost block" type="button" data-team-back>Назад к сделке</button></section>`
    });
    const host = document.querySelector('#modal [data-team-chat-v120]'),
      list = host.querySelector('[data-team-chat-list]'),
      form = host.querySelector('form'),
      error = host.querySelector('[data-team-error-v120]'),
      who = me();
    bindBack(host);
    let shown = '',
      pending = null;
    const stop = problem => {
      clearInterval(chatTimer);
      form.hidden = true;
      list.innerHTML = '';
      error.textContent =
        problem?.code === '42501'
          ? /[а-яё]/i.test(problem.message || '')
            ? problem.message
            : 'Назначение снято или сделка завершена. Доступ к переписке закрыт.'
          : reason(problem);
      error.hidden = false;
    };
    const load = async quiet => {
      if (!host.isConnected || me() !== who) {
        clearInterval(chatTimer);
        return;
      }
      try {
        const data = await rpc('chat_list', { deal_id: id });
        if (!host.isConnected || me() !== who) return;
        const key = JSON.stringify(data.messages.map(m => m.id));
        if (key === shown) return;
        const stick = !shown || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
        shown = key;
        list.innerHTML =
          data.messages
            .map(
              m =>
                `<div class="bubble ${m.side === 'store' ? '' : 'other'}" data-team-message="${safe(m.id)}">${m.side === 'store' ? `<div class="team-author-v120">${m.mine ? 'Ты' : safe(m.author || 'Магазин')}</div>` : '<div class="team-author-v120">Покупатель</div>'}${m.voice ? '<span class="small muted">' + uiIcon('mic') + 'Голосовое сообщение — прослушать может владелец магазина</span>' : safe(m.body)}<div class="small muted team-time-v120">${safe(moment(m.at))}</div></div>`
            )
            .join('') || '<p class="small muted">Сообщений пока нет.</p>';
        if (stick) list.scrollTop = list.scrollHeight;
      } catch (problem) {
        if (!host.isConnected || me() !== who) return;
        if (problem?.code === '42501') stop(problem);
        else if (!quiet) {
          error.textContent = reason(problem);
          error.hidden = false;
        }
      }
    };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      const field = form.elements.body,
        body = field.value.trim();
      if (!body) return;
      /* Повтор после сбоя связи уходит с той же меткой: второе сообщение не появится. */
      if (!pending || pending.body !== body) pending = { body, client_id: crypto.randomUUID() };
      const submit = form.querySelector('[type=submit]');
      form.dataset.busy = '1';
      submit.disabled = true;
      error.hidden = true;
      try {
        await rpc('chat_send', { deal_id: id, body, client_id: pending.client_id });
        if (!host.isConnected || me() !== who) return;
        pending = null;
        field.value = '';
        await load(true);
      } catch (problem) {
        if (!host.isConnected || me() !== who) return;
        if (problem?.code === '42501' && /снято|недоступна|не назначена/.test(problem.message || '')) stop(problem);
        else {
          error.textContent = reason(problem) + ' Текст сохранён в поле.';
          error.hidden = false;
        }
      } finally {
        delete form.dataset.busy;
        if (submit.isConnected) submit.disabled = false;
      }
    });
    load(false);
    chatTimer = setInterval(() => {
      if (!document.hidden) load(true);
    }, 10000); // ГИММИ 151: скрытая вкладка не опрашивает
  }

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
        return openChatFor(item.deal_id, item);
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
        return `<button class="btn small" onclick="gimiTeamNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}',${notice.title === 'Новое сообщение по сделке'})">${notice.title === 'Новое сообщение по сделке' ? 'Открыть переписку' : 'Открыть задачу'}</button>`;
      if (notice?.title === 'Назначение по сделке снято') return '';
      if (notice?.offer_id && NOTICE_OWNER.has(notice.title))
        return `<button class="btn small" onclick="gimiTeamOwnerNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}')">Открыть сделку</button>`;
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
