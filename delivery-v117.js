/* Гимми v117 — получение и доставка в совместных покупках.
   Участник сам выбирает: индивидуальная доставка, общая точка или «пока не определился». Организатор может
   предложить общую точку; открыто показывается только район или ориентир, точное место — тем, кому оно нужно
   (решает сервер). Продавец отдельно указывает стоимость индивидуальной доставки, общую стоимость доставки
   в точку, правило её деления и условия получения. Неизвестная стоимость показывается как «не указана».
   Изменение цены, места или числа получателей снимает подтверждение затронутых участников.
   Всё это — договорённость о доставке: заказ и оплата так не оформляются. */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const rub = gimmiCore.money;
  const cost = value => (value === null || value === undefined ? null : Number(value) === 0 ? 'бесплатно' : rub(value));
  const people = n => {
    const a = n % 10,
      b = n % 100;
    return (
      n +
      ' ' +
      (a === 1 && b !== 11 ? 'получатель' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'получателя' : 'получателей')
    );
  };
  const peopleAt = n =>
    n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'получателе' : 'получателях'); /* «при 3 получателях» */
  const METHODS = [
    ['individual', 'Индивидуальная доставка', 'Товар привезут лично тебе. Стоимость — за каждого участника отдельно.'],
    [
      'pickup',
      'Получение в общей точке',
      'Заберёте в месте, которое предложил организатор. Стоимость доставки в точку делится между получателями.'
    ],
    ['undecided', 'Пока не определился', 'Можно выбрать позже — пока ты не учитываешься ни в одном расчёте.']
  ];
  const view = new Map(); // id группы → последнее состояние с сервера
  let open = { id: null, form: null };

  async function call(action, data) {
    const { data: result, error } = await db.rpc('gimi_crowd_delivery_v117', { p_action: action, p_data: data });
    if (error) throw error;
    return result;
  }
  const host = id => document.querySelector(`#modal [data-delivery-v117="${id}"]`);
  /* «из 1 участника», «от 21 участника», но «из 2 участников», «от 11 участников». */
  const membersOf = n => {
    const v = Math.abs(Number(n) || 0);
    return `${v} ${v % 10 === 1 && v % 100 !== 11 ? 'участника' : 'участников'}`;
  };
  const campaign = id => (typeof crowdV200 !== 'undefined' ? crowdV200.find(item => item.id === id) : null);
  function unitPrices(id, sellerId) {
    const bids = (campaign(id)?.bids || [])
      .filter(bid => bid.seller_id === sellerId)
      .sort((a, b) => Number(a.min_buyers) - Number(b.min_buyers));
    return bids.map(bid => `${rub(bid.unit_price)} за штуку от ${membersOf(bid.min_buyers)}`);
  }

  /* ---------- Отрисовка ---------- */
  function pointMarkup(s) {
    const p = s.point,
      creator = s.is_creator,
      form = open.form === 'point';
    let html = '<div class="delivery-block-v117"><h4>Общая точка получения</h4>';
    if (p) {
      html += `<p><b>${safe(p.area)}</b></p>`;
      html += p.place_visible
        ? `<p class="delivery-place-v117"><span class="small muted">Точное место — видно только тебе${creator ? ', участникам, выбравшим точку, и продавцу после открытия сделки' : ' и тем, кому оно нужно'}:</span><br>${safe(p.place)}</p>`
        : `<p class="small muted">Точное место увидят участники, выбравшие эту точку, и продавец после открытия сделки группы.</p>`;
    } else
      html += `<p class="small muted">${creator ? 'Ты можешь предложить место, где участники заберут товар вместе. Выбирать его или нет — каждый решает сам.' : 'Организатор пока не предложил общую точку.'}</p>`;
    if (creator && s.editable) {
      if (form)
        html += `<form class="delivery-form-v117" data-delivery-point-form-v117>
          <label><span class="fieldlabel">Район или ориентир — увидят все</span><input class="field" name="area" required minlength="3" maxlength="120" value="${safe(p?.area || '')}" placeholder="Например: ТЦ «Гринвич», центр"></label>
          <label><span class="fieldlabel">Точное место — увидят только выбравшие точку и продавец</span><textarea class="field" name="place" required minlength="3" maxlength="300" placeholder="Например: вход №3, у стойки информации">${safe(p?.place || '')}</textarea></label>
          <p class="small muted">Выбирай общественное место: пункт выдачи, торговый центр, станцию метро. Домашние адреса и телефоны не указывай.${p ? ' Если изменить место, участникам придётся подтвердить выбор заново, а продавцам — заново указать стоимость.' : ''}</p>
          <p class="notice small" role="alert" data-delivery-error-v117 hidden></p>
          <div class="delivery-actions-v117"><button class="btn" type="submit">${p ? 'Сохранить место' : 'Предложить точку'}</button><button class="btn ghost" type="button" data-delivery-cancel-v117>Отмена</button></div></form>`;
      else
        html += `<div class="delivery-actions-v117"><button class="btn ghost" type="button" data-delivery-open-v117="point">${p ? 'Изменить место' : 'Предложить общую точку'}</button>${p ? '<button class="btn ghost" type="button" data-delivery-clear-v117>Убрать точку</button>' : ''}</div>`;
    }
    return html + '</div>';
  }
  function choiceMarkup(s) {
    const c = s.counts || {},
      total = Number(s.members) || 0;
    let html = '<div class="delivery-block-v117"><h4>Способ получения</h4>';
    if (s.is_member && s.my) {
      if (s.my.point_stale)
        html += `<div class="notice small"><b>Место получения изменилось.</b> Проверь новое место выше и подтверди выбор точки заново — или выбери другой способ.${s.editable && s.point ? '<br><button class="btn" type="button" data-delivery-choose-v117="pickup">Подтвердить новую точку</button>' : ''}</div>`;
      html += `<div class="delivery-methods-v117" role="radiogroup" aria-label="Мой способ получения">${METHODS.map(
        ([key, label, note]) => {
          const off = !s.editable || (key === 'pickup' && !s.point),
            on = s.my.method === key && !(key === 'pickup' && s.my.point_stale);
          return `<button type="button" class="delivery-method-v117${on ? ' is-on' : ''}" role="radio" aria-checked="${on}" data-delivery-choose-v117="${key}"${off ? ' disabled' : ''}><b>${label}</b><span class="small">${key === 'pickup' && !s.point ? 'Станет доступно, когда организатор предложит точку.' : note}</span></button>`;
        }
      ).join('')}</div>`;
    } else if (s.role === 'guest')
      html += '<p class="small muted">Способ получения выбирают участники группы после входа и вступления.</p>';
    else if (s.is_seller)
      html +=
        '<p class="small muted">Способ получения выбирают участники. Тебе как продавцу видно, сколько человек выбрали каждый вариант.</p>';
    else
      html +=
        '<p class="small muted">Способ получения выбирают участники группы. Вступление в группу само ничего не выбирает.</p>';
    html += `<p class="small delivery-counts-v117">Сейчас из ${membersOf(total)}: в общей точке — ${Number(c.pickup) || 0}, индивидуально — ${Number(c.individual) || 0}, не определились — ${Number(c.undecided) || 0}.</p>`;
    return html + '</div>';
  }
  function stateMarkup(s, t) {
    const st = t.my_state;
    if (!s.is_member || !st) return '';
    const mine = st.method === 'individual' ? 'индивидуальная доставка' : st.method === 'pickup' ? 'общая точка' : '';
    const was = st.confirmed_method
      ? (st.confirmed_amount === null || st.confirmed_amount === undefined
          ? 'условия продавца'
          : rub(st.confirmed_amount)) +
        (st.confirmed_method === 'pickup' && st.confirmed_recipients
          ? ' при ' + peopleAt(Number(st.confirmed_recipients))
          : '')
      : '';
    if (st.confirmed)
      return `<div class="delivery-state-v117 is-ok"><b>Условия подтверждены:</b> ${safe(mine)}${st.amount !== null && st.amount !== undefined ? ' — ' + (Number(st.amount) === 0 ? 'бесплатно' : rub(st.amount) + ' с тебя') : ' — сумма по условиям продавца'}.${s.editable ? ` <button class="mini-link" type="button" data-delivery-unconfirm-v117="${safe(t.seller_id)}">Отменить подтверждение</button>` : ''}</div>`;
    let html = '';
    if (st.stale)
      html += `<div class="notice small"><b>Условия изменились после твоего подтверждения</b>${was ? ' (подтверждали: ' + safe(was) + ')' : ''}. Прежнее подтверждение не действует — проверь условия и подтверди заново.</div>`;
    if (st.method === 'undecided')
      return (
        html + '<p class="small muted">Чтобы подтвердить условия этого продавца, сначала выбери способ получения.</p>'
      );
    if (st.point_stale) return html + '<p class="small muted">Сначала подтверди выбор новой точки получения.</p>';
    if (!st.fingerprint)
      return (
        html +
        `<p class="small muted">Подтвердить пока нельзя: продавец не указал стоимость для твоего способа (${safe(mine)}).</p>`
      );
    if (!s.editable) return html;
    const sum =
      st.amount === null || st.amount === undefined
        ? 'сумма по условиям продавца'
        : Number(st.amount) === 0
          ? 'бесплатно'
          : rub(st.amount) + ' с тебя';
    return (
      html +
      `<div class="delivery-state-v117"><p class="small">Твой способ: ${safe(mine)} — <b>${safe(sum)}</b>${st.method === 'pickup' && st.recipients ? ' при ' + peopleAt(Number(st.recipients)) : ''}.</p><button class="btn" type="button" data-delivery-confirm-v117="${safe(t.seller_id)}" data-fingerprint="${safe(st.fingerprint)}">${st.stale ? 'Подтвердить условия заново' : 'Подтвердить условия доставки'}</button><p class="small muted">Подтверждение — согласие с условиями доставки, а не заказ и не оплата.</p></div>`
    );
  }
  function termMarkup(s, t, index) {
    const prices = unitPrices(s.campaign_id, t.seller_id),
      n = Number(t.recipients) || 0;
    const ind = cost(t.individual_cost),
      grp = cost(t.group_cost);
    let group;
    if (grp === null) group = '<span class="delivery-unknown-v117">не указана</span>';
    else if (t.group_quote_stale)
      group = `<span class="delivery-unknown-v117">${safe(grp)} — указана для прежней точки, продавец должен назвать стоимость заново</span>`;
    else group = `<b>${safe(grp)}</b>${Number(t.group_cost) > 0 ? ' за всю группу' : ''}`;
    let split = '';
    if (grp !== null && !t.group_quote_stale && Number(t.group_cost) > 0) {
      if (t.split_rule === 'custom')
        split = `<dt>Как делится</dt><dd>${safe(t.split_note)}<br><span class="small muted">Сумму на участника рассчитывает продавец по этому правилу.</span></dd>`;
      else
        split = `<dt>Как делится</dt><dd>Поровну между получателями в общей точке.<br>${t.per_recipient !== null && t.per_recipient !== undefined ? `Сейчас ${people(n)} → <b>${rub(t.per_recipient)} с участника</b>. Сумма изменится, если изменится число получателей.` : '<span class="small muted">Сумма на участника появится, когда участники выберут общую точку.</span>'}</dd>`;
    }
    return `<article class="card delivery-term-v117" data-delivery-term-v117="${safe(t.seller_id)}">
      <b>${t.mine ? 'Твои условия доставки' : 'Условия продавца ' + (index + 1)}</b>
      <dl class="delivery-dl-v117">
        <dt>Цена товара</dt><dd>${prices.length ? prices.map(safe).join('<br>') : '<span class="small muted">см. предложения продавцов ниже</span>'}<br><span class="small muted">Доставка в цену товара не входит.</span></dd>
        <dt>Индивидуальная доставка</dt><dd>${ind === null ? '<span class="delivery-unknown-v117">не указана</span>' : `<b>${safe(ind)}</b>${Number(t.individual_cost) > 0 ? ' за каждого участника' : ''}`}</dd>
        <dt>Доставка в общую точку</dt><dd>${group}</dd>
        ${split}
        <dt>Срок и условия получения</dt><dd>${t.receive_terms ? safe(t.receive_terms).replace(/\n/g, '<br>') : '<span class="delivery-unknown-v117">не указаны</span>'}</dd>
      </dl>
      ${t.confirmed_count !== null && t.confirmed_count !== undefined ? `<p class="small muted">Действующих подтверждений участников: ${Number(t.confirmed_count)}.</p>` : ''}
      ${stateMarkup(s, t)}
    </article>`;
  }
  function sellerFormMarkup(s) {
    const t = (s.terms || []).find(item => item.mine) || {},
      hasPoint = !!s.point;
    const value = x => (x === null || x === undefined ? '' : String(x));
    return `<form class="delivery-form-v117" data-delivery-terms-form-v117>
      <label><span class="fieldlabel">Индивидуальная доставка, ₽ за участника</span><input class="field" name="individual_cost" inputmode="decimal" maxlength="10" value="${safe(value(t.individual_cost))}" placeholder="Пусто — не указана, 0 — бесплатно"></label>
      <label><span class="fieldlabel">Доставка в общую точку, ₽ за всю группу</span><input class="field" name="group_cost" inputmode="decimal" maxlength="11" value="${hasPoint && !t.group_quote_stale ? safe(value(t.group_cost)) : ''}" ${hasPoint ? '' : 'disabled'} placeholder="${hasPoint ? 'Пусто — не указана, 0 — бесплатно' : 'Организатор ещё не предложил точку'}"></label>
      <fieldset class="delivery-split-v117"><legend class="fieldlabel">Как делится общая стоимость</legend>
        <label class="growth-check"><input type="radio" name="split_rule" value="equal"${t.split_rule === 'custom' ? '' : ' checked'}> Поровну между получателями в точке</label>
        <label class="growth-check"><input type="radio" name="split_rule" value="custom"${t.split_rule === 'custom' ? ' checked' : ''}> Иначе — опишу правило</label>
        <input class="field" name="split_note" maxlength="300" value="${safe(t.split_note || '')}" placeholder="Например: организатор платит половину, остальное поровну"${t.split_rule === 'custom' ? '' : ' hidden'}>
      </fieldset>
      <label><span class="fieldlabel">Срок и условия получения</span><textarea class="field" name="receive_terms" maxlength="500" placeholder="Когда отправишь, сколько товар ждёт в точке, что нужно при получении">${safe(t.receive_terms || '')}</textarea></label>
      <p class="small muted">Пустая стоимость показывается участникам как «не указана», а не как ноль. Изменение стоимости или условий снимает подтверждения участников, которых оно касается. Телефоны и ссылки не указывай.</p>
      <p class="notice small" role="alert" data-delivery-error-v117 hidden></p>
      <div class="delivery-actions-v117"><button class="btn" type="submit">Сохранить условия</button><button class="btn ghost" type="button" data-delivery-cancel-v117>Отмена</button></div></form>`;
  }
  function render(id) {
    const box = host(id),
      s = view.get(id);
    if (!box || !s) return;
    const terms = s.terms || [],
      mineTerms = terms.find(t => t.mine);
    let html = `<h3>Получение и доставка</h3><p class="notice small">${safe(s.notice || 'Договорённость о доставке не оформляет заказ и оплату.')}</p>`;
    html += pointMarkup(s) + choiceMarkup(s);
    html +=
      '<div class="delivery-block-v117"><h4>Стоимость и условия доставки</h4><details><summary class="small">Как считается доставка</summary><p class="small muted">Три разные суммы: цена товара за штуку, доставка за одного участника и доставка за всю группу.</p></details>';
    html += terms.length
      ? terms.map((t, index) => termMarkup(s, t, index)).join('')
      : '<p class="small muted">Доставка пока не названа — это не «бесплатно».</p>';
    if (s.is_seller && s.editable)
      html +=
        open.form === 'terms'
          ? sellerFormMarkup(s)
          : `<div class="delivery-actions-v117"><button class="btn ghost" type="button" data-delivery-open-v117="terms">${mineTerms ? 'Изменить мои условия доставки' : 'Указать условия доставки'}</button></div>`;
    html += '</div>';
    if (!s.editable) html += '<p class="small muted">Сбор завершён — условия получения больше не меняются.</p>';
    html += '<button class="mini-link" type="button" data-delivery-refresh-v117>Обновить условия получения</button>';
    box.innerHTML = html;
    box.dataset.loaded = '1';
  }
  function fail(box, error, retry = true) {
    const text =
      error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'нет связи с сервером';
    box.innerHTML = `<h3>Получение и доставка</h3><p class="notice small" role="alert">Не удалось загрузить условия получения: ${safe(text)}</p>${retry ? '<button class="btn ghost" type="button" data-delivery-refresh-v117>Повторить</button>' : ''}`;
  }
  async function load(id) {
    const box = host(id);
    if (!box) return;
    try {
      const s = await call('get', { campaign_id: id });
      /* Пустой ответ вместо условий: раздел не показываем, остальная карточка работает как раньше. */
      if (!s) {
        host(id)?.remove();
        return;
      }
      view.set(id, s);
      if (host(id)) render(id);
    } catch (error) {
      const now = host(id);
      if (!now) return;
      /* Сервер без функции доставки (откат серверной части): раздел просто не показываем. */
      if (
        error?.code === 'PGRST202' ||
        /Could not find the function|function .* does not exist/i.test(error?.message || '')
      ) {
        now.remove();
        return;
      }
      fail(now, error);
    }
  }
  let busy = false;
  async function act(id, action, data, done, form = null) {
    if (busy) return;
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const box = host(id),
      buttons = box ? [...box.querySelectorAll('button')] : [],
      states = buttons.map(button => button.disabled);
    const errorBox = form?.querySelector('[data-delivery-error-v117]');
    busy = true;
    buttons.forEach(button => {
      button.disabled = true;
    });
    if (errorBox) errorBox.hidden = true;
    try {
      const s = await call(action, { campaign_id: id, ...data });
      if (!s) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
      view.set(id, s);
      if (form) open = { id, form: null };
      if (host(id)) render(id);
      if (done) say(typeof done === 'function' ? done(s) : done);
    } catch (error) {
      const text =
        error?.message && !/fetch|network|load failed/i.test(error.message)
          ? error.message
          : 'Нет связи с сервером. Повтори — действие не задвоится.';
      if (errorBox && errorBox.isConnected) {
        errorBox.hidden = false;
        errorBox.textContent = text;
      }
      say(text);
      buttons.forEach((button, index) => {
        if (button.isConnected) button.disabled = states[index];
      });
      /* Условия могли измениться, пока человек смотрел на экран: показываем актуальные. */
      if (error?.code === '40001' || /изменились|изменилось/i.test(error?.message || '')) {
        busy = false;
        await load(id);
      }
    } finally {
      busy = false;
    }
  }

  /* ---------- События ---------- */
  document.addEventListener('click', event => {
    const box = event.target.closest?.('[data-delivery-v117]');
    if (!box) return;
    const id = box.dataset.deliveryV117,
      target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-delivery-refresh-v117]')) {
      box.innerHTML = '<h3>Получение и доставка</h3><div class="loader">Загружаем условия получения…</div>';
      void load(id);
    } else if (target.matches('[data-delivery-open-v117]')) {
      open = { id, form: target.dataset.deliveryOpenV117 };
      render(id);
      box.querySelector('form input, form textarea')?.focus();
    } else if (target.matches('[data-delivery-cancel-v117]')) {
      open = { id, form: null };
      render(id);
    } else if (target.matches('[data-delivery-choose-v117]')) {
      const method = target.dataset.deliveryChooseV117;
      void act(
        id,
        'choose',
        { method },
        method === 'pickup'
          ? 'Твой выбор — общую точку. Это не заказ и не оплата.'
          : method === 'individual'
            ? 'Твой выбор — индивидуальную доставку. Это не заказ и не оплата.'
            : 'Способ получения пока не выбран'
      );
    } else if (target.matches('[data-delivery-clear-v117]')) {
      if (confirm('Убрать общую точку? Участники, выбравшие её, вернутся к «пока не определился».'))
        void act(id, 'point_clear', {}, 'Общая точка убрана');
    } else if (target.matches('[data-delivery-confirm-v117]'))
      void act(
        id,
        'confirm',
        { seller_id: target.dataset.deliveryConfirmV117, fingerprint: target.dataset.fingerprint },
        'Условия доставки подтверждены. Это не заказ и не оплата.'
      );
    else if (target.matches('[data-delivery-unconfirm-v117]'))
      void act(id, 'unconfirm', { seller_id: target.dataset.deliveryUnconfirmV117 }, 'Подтверждение отменено');
  });
  document.addEventListener('change', event => {
    const form = event.target.closest?.('[data-delivery-terms-form-v117]');
    if (!form || event.target.name !== 'split_rule') return;
    form.elements.split_note.hidden = form.elements.split_rule.value !== 'custom';
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('[data-delivery-point-form-v117], [data-delivery-terms-form-v117]');
    if (!form) return;
    event.preventDefault();
    const box = form.closest('[data-delivery-v117]'),
      id = box?.dataset.deliveryV117;
    if (!id) return;
    const f = new FormData(form),
      text = name => String(f.get(name) || '').trim();
    if (form.matches('[data-delivery-point-form-v117]')) {
      if (!form.reportValidity()) return;
      void act(
        id,
        'point_set',
        { area: text('area'), place: text('place') },
        s => (s.changed ? 'Общая точка сохранена' : 'Точка уже сохранена — изменений нет'),
        form
      );
    } else {
      const number = name => text(name).replace(/\s+/g, '').replace(',', '.');
      const rule = f.get('split_rule') === 'custom' ? 'custom' : 'equal';
      void act(
        id,
        'terms_set',
        {
          individual_cost: number('individual_cost'),
          group_cost: form.elements.group_cost.disabled ? '' : number('group_cost'),
          split_rule: rule,
          split_note: rule === 'custom' ? text('split_note') : '',
          receive_terms: text('receive_terms')
        },
        s => (s.changed ? 'Условия доставки сохранены' : 'Условия уже сохранены — изменений нет'),
        form
      );
    }
  });

  if (typeof showCrowdV200 === 'function') {
    const base = showCrowdV200;
    showCrowdV200 = function (id) {
      const result = base.apply(this, arguments);
      try {
        const detail = document.querySelector('#modal .crowd-detail-v52');
        if (detail && campaign(id) && !host(id)) {
          const box = document.createElement('section');
          box.className = 'crowd-delivery-v117';
          box.dataset.deliveryV117 = id;
          box.innerHTML = '<h3>Получение и доставка</h3><div class="loader">Загружаем условия получения…</div>';
          const anchor = detail.querySelector('.crowd-terms-v52'), get = detail.querySelector('.cv-get');
          if (get) get.append(box); /* аудит 116, п. 676: у того, кто ещё не вступил, — строкой */
          else if (anchor) anchor.before(box);
          else detail.append(box);
          if (open.id !== id) open = { id, form: null };
          void load(id);
        }
      } catch (error) {
        console.warn('delivery-v117', error);
      }
      return result;
    };
  }
  window.gimiDeliveryV117 = { load, view };
})();
