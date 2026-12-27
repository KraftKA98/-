// ГИММИ (новый аудит, пп. 459, 471, 472, 590): совместная покупка — панель подтверждения и то, что вокруг неё.
//  · 459 — счёт по порогу: «Подтвердили 3, нужно не меньше 2, не ответил 1»; итог «Состоялась: 5 покупателей» или
//    «Не хватило 1 человека»;
//  · 472 — после итога: продавец (имя, оценка, проверка), способ получения, «Написать продавцу»; продавцу — имена
//    подтвердивших и «Написать всем»; набор закрыт — «Покупка состоялась» и «Собрать ещё одну»; часов после итога нет;
//  · 590 — организатору «Закрыть это предложение» с причиной и «Открыть подтверждение» по слишком низкой цене;
//    вопрос «Точно 1 ₽ за штуку?» перед ценой ниже трети желаемой;
//  · 422 — пока идёт подтверждение: карточка шага («Твой шаг», «Ждём остальных», «Ждём троих»), ответ закреплён внизу,
//    остальное — тремя строками;
//  · 471 — кнопка «Открыть группу» у уведомлений совместной покупки.
// Загружается по требованию (fair-entry-v164.js) в точках ядра crowd:deal и crowd:form; в стартовый объём не входит.
(() => {
  'use strict';
  const H = gimmiCore.html, raw = H.raw, plural = gimmiCore.plural;
  const buyersWord = n => plural(n, 'покупатель', 'покупателя', 'покупателей');
  const peopleLeft = n => n + (n % 10 === 1 && n % 100 !== 11 ? ' человека' : ' человек');
  const until = at => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const group = id => crowdV200.find(c => c.id === id);
  const rpc = (name, args) => gimmiCore.rpc(name, args, { retry: 0, module: 'crowd-deal' });
  /* После действия группу читаем заново по номеру: в общей ленте её может уже не быть. */
  const reload = id => { if (crowdOpenDialogId !== id) return null; closeModal(); return openCrowdV43(id); };

  function sellerLine(s) {
    if (!s) return '';
    const n = Number(s.reviews) || 0;
    return H`<p class="small" data-crowd-seller>Продавец: <b>${s.name}</b> · ${n ? 'оценка ' + String(s.rating).replace('.', ',') + ' (' + plural(n, 'отзыв', 'отзыва', 'отзывов') + ')' : 'оценок пока нет'}${s.verified ? ' · компания проверена' : ''}</p>`;
  }
  const receive = d => {
    const how = d.my_delivery === 'individual' ? 'индивидуальная доставка' : d.my_delivery === 'pickup' ? 'общая точка' : 'не выбран — выбери в блоке «Доставка» выше';
    return H`<p class="small" data-crowd-receive>Способ получения: <b>${how}</b>${d.receive_terms ? '. Условия продавца: ' + d.receive_terms : ''}</p>`;
  };

  function tally(d) {
    const yes = Math.max(0, Number(d.confirmed_count) || 0), no = Math.max(0, Number(d.declined_count) || 0), min = Math.max(1, Number(d.min_buyers) || 1);
    const total = Math.max(yes + no, Number(d.total_count) || 0), deadline = new Date(d.confirmation_deadline), going = d.status === 'confirming';
    return { yes, no, min, total, silent: total - yes - no, deadline, going, overdue: going && deadline.getTime() <= Date.now() };
  }

  /* п. 422: идёт подтверждение — сверху карточка шага, внизу всегда на виду ответ, остальное — тремя строками. */
  const GROUP = ['', '', 'двоих', 'троих', 'четверых', 'пятерых', 'шестерых', 'семерых'];
  const waitFor = n => (n < 1 ? 'Считаем итог' : n === 1 ? 'Ждём одного' : 'Ждём ' + (GROUP[n] || n + (n % 10 === 1 && n % 100 !== 11 ? ' участника' : ' участников')));
  function stepCard(c, d) {
    const { yes, no, min, total, silent, deadline, overdue } = tally(d), mine = d.my_decision;
    const buyer = d.is_member === true && d.is_seller !== true, can = buyer && !overdue && !['confirmed', 'declined'].includes(mine);
    const gain = Math.round(Number(c.wanted_price) - Number(d.locked_price));
    const title = overdue ? 'Срок вышел — считаем итог' : can ? 'Твой шаг' : buyer && silent > 0 ? 'Ждём остальных' : waitFor(silent);
    /* кружки: согласились, отказались, молчат; своё место — с обводкой */
    const seat = !buyer ? -1 : mine === 'confirmed' ? 0 : mine === 'declined' ? yes : yes + no;
    const dots = total > 0 && total <= 24 ? H`<div class="cs-dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => H`<i class="${(i < yes ? 'is-yes' : i < yes + no ? 'is-no' : '') + (i === seat ? ' is-me' : '')}"></i>`)}</div>` : '';
    const card = H`<div class="cs-head"><h3>${title}</h3>${overdue ? '' : H`<p><span class="crowd-clock" id="crowdDealClockV213" data-deadline="${deadline.toISOString()}">${crowdFormatRemainingV216(deadline)}</span><small>до ${until(deadline)}</small></p>`}</div>
      <p class="cs-price"><b>${money(d.locked_price)}</b> за штуку${gain > 0 ? H`<span>на ${money(gain)} ниже желаемой</span>` : ''}</p>
      ${dots}
      <p class="small" data-crowd-count><b>Подтвердили ${yes}, нужно не меньше ${min}</b>${silent > 0 ? ', ' + (silent === 1 ? 'не ответил' : 'не ответили') + ' ' + silent : ''}${no ? ', ' + (no === 1 ? 'отказался' : 'отказались') + ' ' + no : ''}</p>
      ${buyer && !can ? H`<p class="small" data-crowd-mine>Твой ответ: <b>${crowdDecisionV213(mine)}</b></p>` : ''}`;
    const foot = can ? H`<p class="small">Это не оплата. Не переводи деньги заранее — платишь продавцу при получении или по договору.</p><div><button type="button" class="btn ghost" data-crowd-respond data-on-click="crowdRespondV213('${d.deal_id}','declined','${c.id}')">Откажусь</button><button type="button" class="btn" data-crowd-respond data-main-action-v51 data-on-click="crowdRespondV213('${d.deal_id}','confirmed','${c.id}')">Подтверждаю</button></div>` : '';
    return { card, foot };
  }
  function step(c, d, host) {
    const box = $('modal').querySelector('.crowd-detail-v52'), terms = box?.querySelector('.crowd-terms-v52');
    if (!terms) return;
    let top = box.querySelector(':scope > .crowd-step-v164');
    if (!top) {
      gimmiCore.style('crowd-step-v164', STEP_CSS, 'screens');
      const line = (key, title, nodes) => {
        const el = document.createElement('details');
        el.className = 'crowd-line-v164';
        el.dataset.line = key;
        el.innerHTML = String(H`<summary>${title}</summary>`);
        el.append(...nodes);
        return el;
      };
      const rest = [...box.children].filter(x => x !== terms && !x.matches('.crowd-delivery-v117,.crowd-block-v121,.participation-v61') && !(x.matches('p.notice, p.muted') && /переводи/.test(x.textContent)));
      const about = rest.filter(x => x.matches('.crowd-photos-v43,.request-details-v51,.crowd-prices-v44') || (x.tagName === 'P' && x.querySelector('.ic-pin-v65')));
      const share = document.createElement('button');
      share.type = 'button';
      share.className = 'btn ghost block';
      share.textContent = 'Поделиться';
      share.onclick = () => inviteCrowdV44(c.id);
      const group = line('group', 'Участники, «Поделиться», выход', [...rest.filter(x => !about.includes(x)), share]);
      group.querySelector('summary').after(...group.querySelectorAll(':scope > .crowd-progress-v52'), share);
      terms.classList.add('crowd-line-v164');
      top = document.createElement('section');
      top.className = 'crowd-step-v164';
      const foot = document.createElement('div');
      foot.className = 'crowd-foot-v164';
      box.classList.add('is-step-v164');
      box.prepend(top);
      box.append(terms, line('about', 'Товар и описание', about), group, foot);
    }
    /* строка с предложением раскрывается сама при каждом новом состоянии сделки (ease-v52.js) — здесь ответ уже сверху */
    if (host.dataset.stepSeen !== host.dataset.dealSeenV52) {
      const answered = !!host.dataset.stepSeen;
      host.dataset.stepSeen = host.dataset.dealSeenV52;
      terms.open = false;
      /* ответил — новая карточка шага сразу на виду */
      if (answered) requestAnimationFrame(() => { $('modal').scrollTop = 0; });
    }
    const { card, foot } = stepCard(c, d), bar = box.querySelector(':scope > .crowd-foot-v164');
    if (top.innerHTML !== String(card)) top.innerHTML = String(card);
    bar.hidden = !String(foot);
    if (!bar.contains(document.activeElement)) bar.innerHTML = String(foot);
  }
  const STEP_CSS = `
.crowd-detail-v52.is-step-v164{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--g-space-3)}
.is-step-v164>*{margin-block:0}
.is-step-v164>:is(.crowd-block-v121,.participation-v61,.notice,p.muted){display:none}
.crowd-step-v164{display:grid;gap:var(--g-space-2);padding:var(--g-space-4);border:1px solid var(--g-line);border-radius:var(--g-radius-lg);background:var(--g-surface)}
.crowd-step-v164 :is(p,h3){margin:0}
.cs-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:var(--g-space-1) var(--g-space-3)}
.cs-head h3{font-size:var(--fs-22);line-height:1.25}
.cs-head small{display:block;font-size:var(--fs-13);color:var(--g-muted)}
.cs-price{font-size:var(--fs-16)}
.cs-price b{font-size:var(--fs-28);font-weight:750}
.cs-price span{display:block;color:var(--g-green);font-size:var(--fs-14)}
.cs-dots{display:flex;flex-wrap:wrap;gap:6px}
.cs-dots i{width:18px;height:18px;border:2px solid var(--g-sage);border-radius:50%}
.cs-dots .is-yes{background:var(--g-green);border-color:var(--g-green)}
.cs-dots .is-no{border-style:dashed;opacity:.6}
.cs-dots .is-me{outline:2px solid var(--g-green);outline-offset:2px}
.crowd-line-v164{border-top:1px solid var(--g-line)}
.crowd-detail-v52 .crowd-line-v164>summary{min-height:48px;padding:12px 0;font-weight:600;cursor:pointer}
.crowd-foot-v164{position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));z-index:3;margin-inline:-18px;padding:8px 18px calc(10px + env(safe-area-inset-bottom));background:var(--milk-2,var(--g-milk));border-top:1px solid var(--g-line)}
.crowd-foot-v164[hidden]{display:none}
.crowd-foot-v164 p{margin:0 0 6px;font-size:var(--fs-13);line-height:1.3}
.crowd-foot-v164 div{display:flex;gap:var(--g-space-2)}
.crowd-foot-v164 .btn{flex:1;min-width:0;margin:0;padding-inline:8px}
.modal:has(.crowd-foot-v164:not([hidden])){scroll-padding-bottom:calc(110px + env(safe-area-inset-bottom))}`;

  /* Панель подтверждения. */
  function panel(id, d) {
    const { yes, min, going, overdue } = tally(d);
    const buyer = d.is_member === true && d.is_seller !== true, seller = d.is_seller === true;
    const head = (label, tone) => H`<div class="row between crowd-head-v164"><b>${raw(uiIcon('handshake'))}Групповая сделка</b><span class="crowd-status ${tone}">${label}</span></div><div class="price">${money(d.locked_price)} / шт.</div>${sellerLine(d.seller)}`;
    const refresh = H`<button class="btn ghost block" data-on-click="crowdLoadDealV213('${id}')">↻ Обновить статус</button><p class="small muted">Подтверждение намерения, не оплата и не договор. Доставка и расчёты через ГИММИ не проводятся.</p>`;
    if (going)
      return H`${head(overdue ? 'Срок вышел · считаем итог' : 'Ждём ответов', overdue ? 'alert' : 'ok')}
        <p class="small muted">Покупка состоится, если к сроку согласятся не меньше ${min}. Отказ одного участника её не отменяет.</p>
        ${seller ? H`<p class="notice">${raw(uiIcon('bag'))}Ты продавец этой сделки. Имена подтвердивших появятся здесь, когда покупка состоится.</p>` : ''}
        <button class="btn ghost block" data-on-click="crowdLoadDealV213('${id}')">↻ Обновить статус</button>`;
    if (d.status === 'completed') {
      const names = Array.isArray(d.buyers) ? d.buyers : [];
      return H`${head('Состоялась', 'ok')}
        <p data-crowd-count><b>Состоялась: ${buyersWord(yes)}</b></p>
        ${seller ? H`<p class="small muted">Подтвердили участие:</p><ul class="crowd-people-v164" data-crowd-buyers>${names.map(b => H`<li><span>${b.name}</span><button type="button" class="mini-link" data-action="crowd-write" data-id="${b.id}">Написать</button></li>`)}</ul>
          ${names.length ? H`<button type="button" class="btn block" data-action="crowd-tell-all" data-id="${id}" data-count="${names.length}">Написать всем</button><p class="small muted">Сообщение придёт каждому в личный чат. Телефоны и почту покупателей ГИММИ не показывает.</p>` : ''}` : ''}
        ${buyer && d.my_decision === 'confirmed' ? H`<p>Что дальше: напиши продавцу и договорись об оплате и получении.</p>${receive(d)}${d.seller ? H`<button type="button" class="btn block" data-action="crowd-write" data-id="${d.seller.id}">Написать продавцу</button>` : ''}` : ''}
        ${buyer && d.my_decision !== 'confirmed' ? H`<p class="notice small">Ты участие не подтверждал — для тебя покупка не оформлена.</p>` : ''}
        ${refresh}`;
    }
    const lack = Math.max(1, min - yes);
    return H`${head('Не состоялась', 'alert')}
      <p data-crowd-count><b>${d.bid_closed ? 'Организатор закрыл предложение продавца — подтверждение отменено' : 'Не хватило ' + peopleLeft(lack)}</b>${d.bid_closed ? '' : ': подтвердили ' + yes + ' из ' + min + ' нужных'}</p>
      <p class="small muted">Группа набирает дальше: можно позвать ещё участников или дождаться другой цены.</p>
      ${seller ? H`<p class="notice small">${Number(d.failed_count) >= 2 ? 'Два подтверждения по твоим ценам в этой группе не состоялись — открыть третье нельзя.' : 'Можно исправить цену или запустить подтверждение ещё раз — кнопка у твоего предложения ниже.'}</p>` : ''}
      ${refresh}`;
  }

  /* Предложения продавцов: имя продавца, пометка слишком низкой цены, кнопки организатора, закрытые предложения. */
  function decorate(c, d) {
    const box = $('modal'), terms = box.querySelector('.crowd-terms-v52');
    if (!terms) return;
    box.querySelectorAll('[data-crowd-extra]').forEach(x => x.remove());
    const cards = [...terms.querySelectorAll(':scope > .card:not(#crowdDealPanelV213)')], bids = crowdPricingV201(c).bids;
    const busy = ['confirming', 'completed'].includes(d?.status) || c.done, members = Number(c.members) || 0;
    cards.forEach((card, i) => {
      const b = bids[i];
      if (!b) return;
      const own = b.seller_id === user?.id, enough = members >= Number(b.min_buyers);
      const extra = H`${b.seller_name ? H`<p class="small">Продавец: <b>${b.seller_name}</b></p>` : ''}
        ${b.low ? H`<p class="notice small" data-crowd-low>Цена намного ниже желаемой. Лучшей она не считается, подтверждение по ней открывает только организатор группы.</p>` : ''}
        ${b.low && c.creator && enough && !busy ? H`<button type="button" class="btn ghost block" data-action="crowd-open-low" data-id="${b.id}" data-campaign="${c.id}" data-price="${b.unit_price}">Открыть подтверждение по этой цене</button>` : ''}
        ${own && !busy ? H`<p class="small muted">Ошибся в цене? Отправь предложение ещё раз для того же числа покупателей — цена заменится.</p>` : ''}
        ${c.creator && !own && !c.done ? H`<button type="button" class="mini-link" data-action="crowd-close-bid" data-id="${b.id}" data-campaign="${c.id}" data-price="${b.unit_price}">Закрыть это предложение</button>` : ''}`;
      const node = document.createElement('div');
      node.dataset.crowdExtra = '';
      node.innerHTML = String(extra);
      if (node.textContent.trim()) card.append(node);
    });
    const closed = Array.isArray(c.closed_bids) ? c.closed_bids : [];
    if (closed.length) {
      const node = document.createElement('div');
      node.className = 'card';
      node.dataset.crowdExtra = 'closed';
      node.innerHTML = String(H`<b>Закрытые организатором предложения</b><ul class="small muted">${closed.map(x => H`<li>${money(x.unit_price)} за штуку от ${Number(x.min_buyers)} покупателей${x.mine ? ' (твоё)' : ''} — ${x.reason}</li>`)}</ul>`);
      terms.append(node);
    }
    /* Набор закрыт: метку «Покупка состоялась» ставит блок состояния (clarity-v121.js), рядом — «Собрать ещё одну». */
    if (c.done && !d?.is_seller) {
      const node = document.createElement('div');
      node.dataset.crowdExtra = 'done';
      node.innerHTML = String(H`<button type="button" class="btn ghost block" data-action="crowd-again">Собрать ещё одну</button>`);
      (box.querySelector('.crowd-block-v121') || terms).after(node);
    }
  }

  function deal({ id, host, deal: d }) {
    const c = group(id);
    if (!c || crowdOpenDialogId !== id || !host.isConnected) return;
    /* подтверждение закончилось, пока окно открыто: рисуем обычное окно с итогом */
    if (d?.status !== 'confirming' && host.closest('.is-step-v164')) return showCrowdV200(id);
    decorate(c, d);
    if (!d) return;
    host.innerHTML = String(panel(id, d));
    if (d.status === 'confirming') step(c, d, host);
    crowdUpdateClockV216();
  }

  /* Цена ниже трети желаемой: вопрос перед отправкой (слушатель на форме срабатывает раньше обычной отправки). */
  function form({ id }) {
    const c = group(id), f = $('modal').querySelector('form[data-on-submit^="sendCrowdBidV200"]'), wanted = Number(c?.wanted_price);
    if (!f || f.dataset.fairGuard) return;
    f.dataset.fairGuard = '1';
    f.addEventListener('submit', event => {
      const price = Number(f.elements.price.value);
      if (!(wanted > 0 && price > 0 && price < wanted / 3) || f.dataset.fairSure === String(price)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      gimmiCore.ask({
        input: false,
        title: `Точно ${money(price)} за штуку?`,
        text: `Покупатели ждут цену около ${money(wanted)}. Цена намного ниже лучшей не считается, и подтверждение по ней откроет только организатор группы.`,
        ok: 'Да, цена верная',
        cancel: 'Исправить цену'
      }).then(yes => {
        if (!f.isConnected) return;
        if (!yes) return f.elements.price.focus();
        f.dataset.fairSure = String(price);
        f.requestSubmit();
      });
    }, true);
  }

  /* «Открыть группу» у уведомления. */
  async function notice(el) {
    try {
      const id = await rpc('gimmi_crowd_notice_target', { p_notification_id: el.dataset.id });
      if (!id) return toast('Группа этого уведомления уже недоступна');
      await openCrowdV43(id);
    } catch (error) { toast(error.message || 'Не удалось открыть группу'); }
  }

  gimmiCore.actions.on('crowd-close-bid', async el => {
    const done = await gimmiCore.ask({
      title: `Закрыть предложение ${money(el.dataset.price)} за штуку?`,
      text: 'Предложение уйдёт из группы, идущее по нему подтверждение отменится. Напиши причину (от 5 знаков) — продавец её увидит.',
      ok: 'Закрыть предложение', danger: true, min: 5,
      send: reason => rpc('gimmi_crowd_close_bid', { p_bid_id: el.dataset.id, p_reason: reason })
    });
    if (!done) return;
    toast('Предложение закрыто');
    try { await reload(el.dataset.campaign); } catch (error) { toast(error.message || 'Не удалось обновить группу'); }
  });

  gimmiCore.actions.on('crowd-open-low', async el => {
    const yes = await gimmiCore.ask({ input: false, title: `Открыть подтверждение по ${money(el.dataset.price)} за штуку?`, text: 'Участники получат 48 часов на ответ. Цена намного ниже желаемой — убедись, что продавец настоящий.', ok: 'Открыть подтверждение' });
    if (!yes) return;
    try {
      await rpc('hochu_crowd_open_deal_v211', { p_bid_id: el.dataset.id });
      toast('Подтверждение открыто');
      await reload(el.dataset.campaign);
    } catch (error) { toast(error.message || 'Не удалось открыть подтверждение'); }
  });

  gimmiCore.actions.on('crowd-write', el => startDirectSellerV237(el.dataset.id));

  /* Новый аудит, п. 719: номер отправки живёт, пока текст не дошёл, — даже если окно закрыли и открыли снова: повтор после
     потерянного ответа не шлёт всем второе сообщение. База без этого параметра (до обновления) отвечает PGRST202 — тогда без номера. */
  const tells = {};
  async function tell(id, body) {
    const box = (tells[id] ||= {}), args = { p_campaign_id: id, p_body: body };
    let keyed = true;
    box.body = body;
    try {
      const r = await rpc('gimmi_crowd_tell_buyers', { ...args, p_client_key: gimmiCore.once(box, args).client_key }).catch(error => {
        if (error?.code !== 'PGRST202') throw error;
        keyed = false;
        return rpc('gimmi_crowd_tell_buyers', args);
      });
      delete tells[id];
      return r;
    } catch (error) { throw Error((keyed && gimmiCore.once.lost(error)) || gimmiCore.humanError(error)); }
  }
  gimmiCore.actions.on('crowd-tell-all', async el => {
    const r = await gimmiCore.ask({
      title: 'Написать всем покупателям', text: `Сообщение получат ${buyersWord(Number(el.dataset.count))} — каждый в личном чате с тобой.`,
      multiline: true, ok: 'Отправить всем', min: 1, short: 'Напиши сообщение', value: tells[el.dataset.id]?.body, send: body => tell(el.dataset.id, body)
    });
    if (r) toast('Отправлено: ' + buyersWord(Number(r.sent) || 0));
  });

  gimmiCore.actions.on('crowd-again', () => { closeModal(); newCrowdV200(); });

  /* п. 416: «Как это работает» — из «⋯» вкладки каталога */
  function how(el) {
    el.closest('details').open = false;
    modal({
      title: 'Как это работает',
      body: '<p>Объединяйся вокруг одного товара: чем больше покупателей, тем ниже цена за штуку. Продавцы предлагают цену при минимальном числе покупателей.</p><p>Участие бесплатное и не обязывает покупать. Когда людей хватит, каждый подтвердит, что берёт товар, или откажется.</p><p>Платежи и доставка через ГИММИ не проводятся: об оплате и получении договариваешься с продавцом.</p><button type="button" class="btn block" data-on-click="closeModal();newCrowdV200()">Создать группу</button>'
    });
  }

  window.gimmiCrowdDeal = { deal, form, notice, how };
})();
