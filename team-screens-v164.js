/* ГИММИ 164.3.78 (аудит, п. 088): окна команды магазина — по требованию, из team-v120.js (openScreen).
   Назначение ответственного, «Сделки и ответственные», «Мои задачи по сделкам», сделка и переписка глазами сотрудника. */
(() => {
  'use strict';
  const { TASKS, STEP, states, rpc, me, safe, say, reason, tasksText, moment, stageName, back, view, paintDeal } =
    window.teamShareV164;
  const armed = new WeakMap(); // кнопки, ждущие второго нажатия
  let chatTimer = null;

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
        document.querySelector(`#modal #dealFlowPanel [data-team-v120="${CSS.escape(id)}"]`) &&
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
      host.innerHTML = `<p>В команде пока нет менеджеров, которые приняли приглашение.</p><p class="small muted">Пригласи сотрудника в разделе «Команда и показатели»: назначить можно только того, кто сам принял приглашение.</p>${typeof openBusinessHub === 'function' ? '<button class="btn block" type="button" data-on-click="openBusinessHub()">Открыть бизнес-инструменты</button>' : ''}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host);
      return;
    }
    const shops = new Set(list.map(c => c.shop_id));
    host.innerHTML = `<form data-team-form-v120 novalidate>
        <label class="fieldset is-block"><span class="fieldlabel">Сотрудник</span><select class="field" name="employee" required>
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
              ? `<form data-team-member-v120="${safe(t.user_id)}" data-shop="${safe(t.shop_id)}"><label class="fieldset is-block"><span class="fieldlabel">Рабочее имя для покупателей — необязательно</span><input class="field" name="work_name" maxlength="40" value="${safe(t.work_name || '')}" placeholder="${safe(t.profile_name)}"></label>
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
        <div class="team-actions-v120 team-main-v120">${data.tasks.includes('chat') ? `<button type="button" class="btn ${data.steps?.length ? 'ghost ' : ''}block" data-main-action-v51 data-team-chat>Переписка с покупателем</button>` : ''}${(data.steps || []).map((step, i) => `<button type="button" class="btn ${i ? 'ghost ' : ''}block" data-main-action-v51 data-team-step="${step}">${STEP[step] || step}</button>`).join('')}</div>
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
    /* 164.3.81 (п. 094): «Ответить на несколько» с 153 подгружалась только в обычной переписке, и сотрудник её не видел. */
    lazyScriptV138('multireply-v125.js').catch(e => gimmiCore.report('team-multi-reply', 'team-screens', e));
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

  window.teamScreensV164 = { assign: openAssign, board: openBoard, tasks: openTasks, deal: openDeal, chat: openChatFor };
})();
