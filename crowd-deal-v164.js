// ГИММИ (новый аудит, пп. 459, 471, 472, 590): совместная покупка — панель подтверждения и то, что вокруг неё.
//  · 459 — счёт по порогу: «Подтвердили 3, нужно не меньше 2, не ответил 1»; итог «Состоялась: 5 покупателей» или
//    «Не хватило 1 человека»;
//  · 472 — после итога: продавец (имя, оценка, проверка), способ получения, «Написать продавцу»; продавцу — имена
//    подтвердивших и «Написать всем»; набор закрыт — «Покупка состоялась» и «Собрать ещё одну»; часов после итога нет;
//  · 590 — организатору «Закрыть это предложение» с причиной и «Открыть подтверждение» по слишком низкой цене;
//    вопрос «Точно 1 ₽ за штуку?» перед ценой ниже трети желаемой;
//  · 422 — пока идёт подтверждение: карточка шага («Твой шаг», «Ждём остальных», «Ждём троих»), ответ закреплён внизу,
//    остальное — тремя строками;
//  · 471 — кнопка «Открыть группу» у уведомлений совместной покупки;
//  · аудит 116: 674 — «Открыть подтверждение» главной кнопкой у продавца, форма цены с вопросом об автозапуске;
//    675 — итог словами, «Продлить на неделю», «Собрать заново», «Предложить цену на 7»;
//  · аудит 119: 830 — продавцу своей состоявшейся покупки сверху итог, «Написать всем» и имена, остальное свёрнуто;
//    838 — «Организатор недоступен», группа скрыта модератором; 839 — «Отказаться от неё и выйти?»; 841 — «без тебя»;
//    842 — «было → стало» у цены продавца.
// Загружается по требованию (fair-entry-v164.js) в точке ядра crowd:deal и из формы цены (newCrowdBidV200); в стартовый объём не входит.
(() => {
  'use strict';
  const H = gimmiCore.html, raw = H.raw, plural = gimmiCore.plural;
  const buyersWord = n => plural(n, 'покупатель', 'покупателя', 'покупателей');
  const peopleLeft = n => n + (n % 10 === 1 && n % 100 !== 11 ? ' человека' : ' человек');
  const until = at => new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const group = id => crowdV200.find(c => c.id === id);
  const rpc = (name, args) => gimmiCore.rpc(name, args, { retry: 0, module: 'crowd-deal' });
  /* Дела («Подтверди», «Открой подтверждение») и уведомления меняются вместе с покупкой — перечитываем сразу. */
  const tasks = () => { attentionCacheV138 = null; void gimmiTasks.load(true); };
  /* После действия группу читаем заново по номеру: в общей ленте её может уже не быть. */
  const reload = id => { tasks(); if (crowdOpenDialogId !== id) return null; closeModal(); return openCrowdV43(id); };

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

  /* Аудит 119, п. 838: организатора нет — покупка остаётся у сторон. */
  const lost = (c, d) => (c.organizer_out && d ? H`<p class="small" data-crowd-out><b>Организатор недоступен.</b> ${d.status === 'confirming' ? 'Подтверждение продолжается, условия прежние.'
    : d.status === 'completed' ? 'Покупка остаётся в силе — договаривайся с ' + (d.is_seller ? 'покупателями.' : 'продавцом.') : ''}</p>` : '');
  /* Группу скрыл модератор: видит её только автор — с причиной и возражением — и сам модератор. */
  const APPEAL = 'gimmi_crowd_appeal_';
  function hiddenNote(c) {
    if (!c.hidden) return '';
    const h = c.hold, sent = h && gimmiCore.drafts.read(APPEAL + user.id + c.id);
    return H`<section class="notice" data-crowd-hidden><p>Модератор скрыл группу: её не видят ни участники, ни продавцы. Их предупредили.</p>${h ? H`${h.rule ? H`<p>Нарушен пункт: ${h.rule}.</p>` : ''}${h.reason ? H`<p><b>Причина:</b> ${h.reason}</p>` : ''}
      ${sent?.at === h.at ? H`<p>Возражение отправлено — ответ придёт в «Поддержку».</p>` : H`<button type="button" class="btn ghost" data-action="crowd-appeal" data-id="${c.id}">Не согласен с решением</button>`}` : ''}</section>`;
  }
  gimmiCore.actions.on('crowd-appeal', async el => {
    const c = group(el.dataset.id);
    if (!c?.hold) return;
    const sent = await gimmiCore.ask({
      title: 'Не согласен с решением', text: 'Объясни, почему группу стоит вернуть. Ответ придёт в «Поддержку».', multiline: true, min: 10, ok: 'Отправить',
      send: text => rpc('hochu_service_v30', { p_action: 'ticket_create', p_data: {
        id: crypto.randomUUID(), subject: 'Возражение: модератор скрыл группу', category: 'other', body: `Группа «${c.title}», ${crowdInviteUrlV201(c.id)}\n\n${text}` } })
    });
    if (!sent) return;
    gimmiCore.drafts.write(APPEAL + user.id + c.id, { at: c.hold.at });
    toast('Возражение отправлено');
    if (crowdOpenDialogId === c.id) showCrowdV200(c.id);
  });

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
      <p class="small" data-crowd-count><b>${yes === 1 ? 'Согласен' : 'Согласны'} ${yes} из ${min} нужных</b>${silent > 0 ? ' · ещё ' + silent + (silent === 1 ? ' думает' : ' думают') : ''}${no ? ' · ' + (no === 1 ? 'отказался' : 'отказались') + ' ' + no : ''}</p>
      ${buyer && !can ? H`<p class="small" data-crowd-mine>Твой ответ: <b>${crowdDecisionV213(mine)}</b></p>` : ''}${lost(c, d)}`;
    const foot = can ? H`<p class="small">Это не оплата. Не переводи деньги заранее — платишь продавцу при получении или по договору.</p>
      <div><button type="button" class="btn ghost" data-crowd-respond data-on-click="crowdRespondV213('${d.deal_id}','declined','${c.id}')">Не участвую</button><button type="button" class="btn" data-crowd-respond data-main-action-v51 data-on-click="crowdRespondV213('${d.deal_id}','confirmed','${c.id}')">Беру за ${money(d.locked_price)}</button></div>` : '';
    return { card, foot };
  }
  /* Аудит 119, п. 830: продавцу состоявшейся покупки — что продано, кому и «Написать всем». Чужому продавцу сервер сделку не отдаёт. */
  function soldCard(c, d) {
    const { yes } = tally(d), names = Array.isArray(d.buyers) ? d.buyers : [], open = names.filter(b => b.id).length;
    return H`<h3 data-crowd-sold>Состоялась · ${buyersWord(yes)}</h3><p class="cs-price"><b>${money(d.locked_price)}</b> за штуку · всего ${money(Number(d.locked_price) * yes)}</p>${lost(c, d)}
      ${open ? H`<button type="button" class="btn block" data-main-action-v51 data-action="crowd-tell-all" data-id="${c.id}" data-count="${open}">Написать всем</button>` : ''}
      <ul class="crowd-people-v164" data-crowd-buyers>${names.map(b => H`<li><span>${b.name}</span>${b.id ? H`<button type="button" class="mini-link" data-action="crowd-write" data-id="${b.id}">Написать</button>` : ''}</li>`)}</ul>
      ${open ? H`<p class="small muted">Сообщение придёт каждому в личный чат. Телефоны и почту покупателей ГИММИ не показывает.</p>` : ''}`;
  }
  const folded = d => (d?.status === 'confirming' ? 'step' : d?.status === 'completed' && d.is_seller ? 'sold' : '');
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
      const sold = folded(d) === 'sold', group = line('group', sold ? 'Участники и «Поделиться»' : 'Участники, «Поделиться», выход', [...rest.filter(x => !about.includes(x)), share]);
      const leave = group.querySelector(':scope > [data-on-click^="changeCrowdV200("]');
      if (leave) { delete leave.dataset.onClick; leave.dataset.action = 'crowd-exit'; leave.dataset.id = c.id; } // п. 839: выход — с вопросом
      // П. 878: набор уже закрыт, но подтверждение ещё открыто. Выход не зависит от срока набора.
      if (!leave && d.status === 'confirming' && d.is_member && !c.creator && !tally(d).overdue) {
        const exit = document.createElement('button');
        exit.type = 'button'; exit.className = 'btn gray block'; exit.textContent = 'Выйти из группы';
        exit.dataset.action = 'crowd-exit'; exit.dataset.id = c.id;
        group.append(exit);
      }
      group.querySelector('summary').after(...group.querySelectorAll(':scope > .crowd-progress-v52'), share);
      terms.classList.add('crowd-line-v164');
      top = document.createElement('section');
      top.className = 'crowd-step-v164';
      const foot = document.createElement('div');
      foot.className = 'crowd-foot-v164';
      box.classList.add('is-step-v164');
      box.dataset.folded = folded(d);
      const get = box.querySelector(':scope > .crowd-delivery-v117');
      if (sold && get) { const get2 = line('get', 'Получение и доставка', []); get.before(get2); get2.append(get); }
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
    const { card, foot } = folded(d) === 'sold' ? { card: soldCard(c, d), foot: '' } : stepCard(c, d), bar = box.querySelector(':scope > .crowd-foot-v164');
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
.crowd-step-v164 .btn{margin:0}
.crowd-line-v164>.crowd-delivery-v117{margin-top:0}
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
      return H`${head('Состоялась', 'ok')}
        <p data-crowd-count><b>Состоялась: ${buyersWord(yes)}</b></p>
        ${buyer && d.my_decision === 'confirmed' ? receive(d) : ''}
        ${buyer && d.my_decision !== 'confirmed' ? H`<p class="notice small">Ты участие не подтверждал — для тебя покупка не оформлена.</p>` : ''}
        ${refresh}`;
    }
    const lack = Math.max(1, min - yes);
    return H`${head('Не состоялась', 'alert')}
      <p data-crowd-count><b>${d.bid_closed ? 'Организатор закрыл предложение продавца — подтверждение отменено' : 'Не хватило ' + peopleLeft(lack)}</b>${d.bid_closed ? '' : ': подтвердили ' + yes + ' из ' + min + ' нужных'}</p>
      ${active(group(id) || {}) ? H`<p class="small muted">Группа набирает дальше: можно позвать ещё участников или дождаться другой цены.</p>` : ''}
      ${seller ? H`<p class="notice small">${Number(d.failed_count) >= 2 ? 'Два подтверждения по твоим ценам в этой группе не состоялись — открыть третье нельзя.' : 'Можно исправить цену или запустить подтверждение ещё раз — кнопка сверху и у твоего предложения.'}</p>` : ''}
      ${refresh}`;
  }

  /* Аудит 119, п. 842: «было → стало» с датой — у предложения и рядом с главной ценой. */
  const moved = (c, b) => {
    const m = c.price_moves?.find(x => x.bid === b?.id);
    return m ? H`<p class="small" data-crowd-move>${Number(m.price) < Number(m.was) ? 'Цена снизилась' : 'Цена выросла'}: было ${money(m.was)} → стало <b>${money(m.price)}</b>, ${gimmiCore.when(m.at)}</p>` : '';
  };
  /* Предложения продавцов: имя продавца, пометка слишком низкой цены, кнопки организатора, закрытые предложения. */
  function decorate(c, d) {
    const box = $('modal'), terms = box.querySelector('.crowd-terms-v52');
    if (!terms) return;
    box.querySelectorAll('[data-crowd-extra]').forEach(x => x.remove());
    const cards = [...terms.querySelectorAll(':scope > .card:not(#crowdDealPanelV213)')], bids = crowdPricingV201(c).bids;
    const busy = ['confirming', 'completed'].includes(d?.status) || c.done, members = Number(c.members) || 0, live = active(c);
    cards.forEach((card, i) => {
      const b = bids[i];
      if (!b) return;
      const own = b.seller_id === user?.id, enough = members >= Number(b.min_buyers);
      const extra = H`${b.seller_name ? H`<p class="small">Продавец: <b>${b.seller_name}</b></p>` : ''}
        ${moved(c, b)}${b.low ? H`<p class="notice small" data-crowd-low>Цена намного ниже желаемой. Лучшей она не считается, подтверждение по ней открывает только организатор группы.</p>` : ''}
        ${b.low && c.creator && enough && !busy ? H`<button type="button" class="btn ghost block" data-action="crowd-open-low" data-id="${b.id}" data-campaign="${c.id}" data-price="${b.unit_price}">Открыть подтверждение по этой цене</button>` : ''}
        ${own ? H`<div class="crowd-own-v164"><p class="small muted">${b.auto_open_enabled ? 'Автозапуск включён: подтверждение откроется само, когда наберётся людей.' : 'Автозапуск выключен: подтверждение открываешь ты.'}</p>
          ${enough && live && !busy && !b.low && !(Number(d?.failed_count) >= 2) ? H`<button type="button" class="btn ghost block" data-action="crowd-start" data-id="${b.id}" data-campaign="${c.id}" data-price="${b.unit_price}">Открыть подтверждение</button>` : ''}
          ${c.done ? '' : H`<button type="button" class="btn ghost block" data-action="crowd-auto" data-id="${b.id}" data-campaign="${c.id}" data-on="${b.auto_open_enabled ? '' : 1}">${b.auto_open_enabled ? 'Отключить автозапуск' : 'Включить автозапуск'}</button>`}
          ${busy ? '' : H`<p class="small muted">Ошибся в цене? Отправь предложение ещё раз для того же числа покупателей — цена заменится.</p>`}</div>` : ''}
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
    const best = c.best_price ?? crowdPricingV201(c).best, change = c.done ? '' : moved(c, bids.find(b => !b.low && Number(b.unit_price) === Number(best) && Number(b.min_buyers) <= members));
    if (String(change)) {
      const node = document.createElement('div');
      node.dataset.crowdExtra = 'move';
      node.innerHTML = String(change);
      box.querySelector('.cv-frame, .crowd-prices-v44')?.append(node);
    }
    const top = turn(c, d, bids, busy);
    if (String(top).trim()) {
      const node = document.createElement('div');
      node.className = 'crowd-turn-v164';
      node.dataset.crowdExtra = c.done ? 'done' : 'turn';
      node.innerHTML = String(top);
      (box.querySelector('.crowd-block-v121,.participation-v61,.cv-top') || terms).after(node);
    }
  }
  const active = c => c.status === 'open' && new Date(c.ends_at) > new Date() && !c.done;
  /* Аудит 116, пп. 674, 675: что человеку сделать сейчас — сразу под состоянием группы. */
  function turn(c, d, bids, busy) {
    /* Набор закрыт: метку «Покупка состоялась» ставит блок состояния (clarity-v121.js), рядом — «Собрать ещё одну». */
    if (c.hidden) return hiddenNote(c);
    /* UX-010: состоялась — сначала кому писать и о чём, «Собрать ещё одну» ниже. */
    const mine = c.done && d?.status === 'completed' && !d.is_seller && d.my_decision === 'confirmed' && d.seller;
    if (c.done) return d?.is_seller ? '' : H`${mine ? H`<p data-crowd-next><b>Покупка состоялась. Продавец — ${d.seller.name || 'в карточке ниже'}.</b> Напиши ему и договорись об оплате и получении.</p><button type="button" class="btn block" data-action="crowd-write" data-id="${d.seller.id}">Написать продавцу</button>` : ''}${c.aside && c.joined ? H`<p class="notice small" data-crowd-aside>Покупка прошла без тебя: её подтвердили те, кто был в группе раньше.</p>` : ''}${lost(c, d)}<button type="button" class="btn ghost block" data-action="crowd-again">Собрать ещё одну</button>`;
    if (busy || c.status !== 'open') return '';
    const live = active(c), members = Number(c.members) || 0, own = bids.filter(b => b.seller_id === user?.id && !b.low), part = c.creator || c.joined || own.length;
    const yes = Number(d?.confirmed_count) || 0, failed = d && part && !d.bid_closed;
    const result = failed ? H`<p class="notice" data-crowd-result><b>Не состоялась: ${yes ? (yes % 10 === 1 && yes % 100 !== 11 ? 'согласился ' : 'согласились ') + yes + ' из ' + d.min_buyers : 'никто не согласился'}</b><br>${
      !live ? 'Никто никому не должен. Срок сбора вышел.' : own.length ? 'Исправь цену или открой подтверждение ещё раз.' : 'Никто никому не должен. Группа набирает дальше: позови ещё людей или дождись другой цены.'}</p>` : '';
    const ready = own.filter(b => Number(b.min_buyers) <= members).sort((a, b) => a.unit_price - b.unit_price)[0], first = own.sort((a, b) => a.min_buyers - b.min_buyers)[0];
    let next = '';
    if (!live)
      next = c.creator ? H`${c.can_extend ? H`<button type="button" class="btn block" data-action="crowd-extend" data-id="${c.id}">Продлить на неделю</button>` : ''}<button type="button" class="btn ghost block" data-action="crowd-again" data-id="${c.id}">Собрать заново</button>`
        : c.can_offer ? H`<button type="button" class="btn block" data-action="crowd-offer" data-id="${c.id}">Предложить цену на ${members}</button><p class="small muted">Организатор увидит её и решит, продлить ли сбор.</p>` : '';
    else if (ready && !(Number(d?.failed_count) >= 2))
      next = H`<button type="button" class="btn block" data-main-action-v51 data-action="crowd-start" data-id="${ready.id}" data-campaign="${c.id}" data-price="${ready.unit_price}">Открыть подтверждение</button><p class="small muted">${money(ready.unit_price)} за штуку. У каждого будет 48 часов, чтобы ответить, берёт ли товар.</p>`;
    else if (first && !ready)
      next = H`<p class="notice small">До твоей цены ${money(first.unit_price)} не хватает: ${peopleLeft(first.min_buyers - members)}. Наберётся — пришлём уведомление.</p>`;
    return H`${result}${next}`;
  }

  function deal({ id, host, deal: d }) {
    const c = group(id);
    if (!c || crowdOpenDialogId !== id || !host.isConnected) return;
    /* подтверждение закончилось, пока окно открыто: рисуем окно с итогом */
    const box = host.closest('.is-step-v164');
    if (box && box.dataset.folded !== folded(d)) return showCrowdV200(id);
    decorate(c, d);
    if (!d) return;
    host.innerHTML = String(panel(id, d));
    if (folded(d)) step(c, d, host);
    crowdUpdateClockV216();
  }

  /* Форма цены продавца. Срок сбора вышел — цену предлагают на тех, кто уже собрался (п. 675). */
  function bid(id) {
    const c = group(id);
    if (!c) return;
    const late = !active(c), max = Number(late ? c.members : c.target_size);
    modal({
      title: '💼 Предложить групповую цену',
      body: String(H`<div class="notice">Укажи цену за одну единицу и число покупателей, при котором готов её предоставить. Ошибся в цене — отправь её ещё раз для того же числа покупателей: цена заменится, пока её не подтверждают.</div>
        <form data-recover="crowd-${id}" data-action-submit="crowd-bid" data-id="${id}"><div class="fieldset"><label class="fieldlabel">Порог покупателей (от 2 до ${max})<input name="min" type="number" class="field" required min="2" max="${max}" value="${late ? max : 2}"></label></div>
        <div class="fieldset"><label class="fieldlabel">Цена за штуку, ₽<input name="price" type="number" class="field" required min="1" max="1000000000" step="0.01"></label></div>
        <div class="fieldset"><label class="fieldlabel">Условия поставки<textarea name="details" class="field" maxlength="500" placeholder="Комплектация, сроки, самовывоз или доставка"></textarea></label></div>
        <label class="growth-check"><input type="checkbox" name="auto" checked aria-describedby="crowdAutoV164"> Открыть подтверждение автоматически, когда наберётся?</label>
        <p class="small muted" id="crowdAutoV164">Участники сразу получат 48 часов на ответ. Подтверждение может открыться раньше, чем наберётся людей на следующую скидку. Без отметки пришлём уведомление, и откроешь его ты.</p>
        <button class="btn block">Разместить предложение</button></form>`)
    });
    /* Цена для этого порога уже есть — отметка показывает её настройку, а не новую. */
    const f = $('modal').querySelector('form'), auto = f.elements.auto, same = () => { const b = mine(c, f.elements.min.value); auto.checked = b ? b.auto_open_enabled === true : true; };
    f.elements.min.addEventListener('input', same);
    same();
    gimmiCore.hooks.run('crowd:form', { id });
  }
  const mine = (c, min) => (c.bids || []).find(b => b.seller_id === user?.id && Number(b.min_buyers) === Number(min));
  gimmiCore.actions.on('crowd-bid', async (f, event) => {
    event.preventDefault();
    const id = f.dataset.id, c = group(id), price = Number(f.elements.price.value), min = Number(f.elements.min.value), auto = f.elements.auto.checked, wanted = Number(c?.wanted_price);
    if (!requireAuth() || !c) return;
    /* п. 590: цена ниже трети желаемой — вопрос перед отправкой */
    if (wanted > 0 && price < wanted / 3 && !await gimmiCore.ask({
      input: false,
      title: `Точно ${money(price)} за штуку?`,
      text: `Покупатели ждут цену около ${money(wanted)}. Цена намного ниже лучшей не считается, и подтверждение по ней откроет только организатор группы.`,
      ok: 'Да, цена верная',
      cancel: 'Исправить цену'
    })) return void (f.isConnected && f.elements.price.focus());
    if (!startAction('crowd:bid')) return;
    const feedback = beginSubmitV52(f, 'Отправляем…');
    let sent = false;
    try {
      const was = mine(c, min)?.auto_open_enabled === true;
      const made = await rpc('hochu_crowd_bid_v200', { p_campaign_id: id, p_min_buyers: min, p_unit_price: price, p_details: f.elements.details.value });
      sent = true;
      window.gimmiDrafts?.clear(f);
      let note = 'Предложение добавлено';
      if (auto !== was) await rpc('hochu_crowd_set_auto_open_v212', { p_bid_id: made, p_enabled: auto }).catch(e => { note += '. Автозапуск не изменился: ' + gimmiCore.humanError(e); });
      closeModal();
      tasks();
      await openCrowdV43(id);
      toast(note);
    } catch (error) {
      failSubmitV52(f, error.message || error);
    } finally { endSubmitV52(feedback, !sent); endAction('crowd:bid'); }
  });

  /* Простое действие по группе: запрос, сообщение, группа заново. */
  async function act(campaign, name, args, done) {
    if (!requireAuth() || !startAction('crowd:' + name)) return;
    try {
      await rpc(name, args);
      toast(done);
      await reload(campaign);
    } catch (error) { toast(gimmiCore.humanError(error)); } finally { endAction('crowd:' + name); }
  }
  async function start({ id, campaign, price }) {
    if (await gimmiCore.ask({ input: false, title: 'Открыть подтверждение?', text: `Цена ${money(price)} за штуку. Участники получат 48 часов на ответ: беру или отказываюсь.`, ok: 'Открыть подтверждение' }))
      await act(campaign, 'hochu_crowd_open_deal_v211', { p_bid_id: id }, 'Подтверждение открыто');
  }
  gimmiCore.actions.on('crowd-start', el => start(el.dataset));
  gimmiCore.actions.on('crowd-auto', async el => {
    const on = !!el.dataset.on;
    if (on && !await gimmiCore.ask({ input: false, title: 'Открывать подтверждение автоматически?', text: 'Оно откроется, как только наберётся людей для твоей цены. Уже набралось — откроется сразу.', ok: 'Включить' })) return;
    await act(el.dataset.campaign, 'hochu_crowd_set_auto_open_v212', { p_bid_id: el.dataset.id, p_enabled: on }, on ? 'Автозапуск включён' : 'Автозапуск выключен');
  });
  gimmiCore.actions.on('crowd-extend', el => act(el.dataset.id, 'gimmi_crowd_extend', { p_campaign_id: el.dataset.id }, 'Сбор продлён на неделю'));
  gimmiCore.actions.on('crowd-offer', el => bid(el.dataset.id));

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
    if (await gimmiCore.ask({ input: false, title: `Открыть подтверждение по ${money(el.dataset.price)} за штуку?`, text: 'Участники получат 48 часов на ответ. Цена намного ниже желаемой — убедись, что продавец настоящий.', ok: 'Открыть подтверждение' }))
      await act(el.dataset.campaign, 'hochu_crowd_open_deal_v211', { p_bid_id: el.dataset.id }, 'Подтверждение открыто');
  });

  /* Аудит 119, п. 839: вышел во время подтверждения — отказался. База без этого правила (до обновления) выход с отказом не связывает — вопроса нет. */
  gimmiCore.actions.on('crowd-exit', async el => {
    const id = el.dataset.id, c = group(id), d = crowdDealsV213.get(id), t = d && tally(d);
    if (c && 'aside' in c && d?.status === 'confirming' && d.is_member && d.my_decision !== 'declined' && !await gimmiCore.ask({
      input: false, danger: true, ok: 'Отказаться и выйти', cancel: 'Остаться',
      title: d.my_decision === 'confirmed' ? 'Ты уже подтвердил покупку. Отказаться от неё и выйти?' : 'Отказаться от покупки и выйти?',
      text: (t.total - t.no - 1 < t.min ? 'Без тебя людей не хватит — покупка не состоится.' : 'Покупка продолжится без тебя.') + ' Вернуть ответ будет нельзя.'
    })) return;
    await changeCrowdV200(id, false);
    tasks();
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

  /* «Собрать заново» — та же покупка в новой форме (фото добавляют заново); «Собрать ещё одну» — пустая форма. */
  gimmiCore.actions.on('crowd-again', el => {
    const c = group(el.dataset.id);
    closeModal();
    if (!c) return newCrowdV200();
    gimiMatchV117.fillCrowdForm(c, null, 'Заполнили по прошлой группе. Фото добавь заново.');
    const f = $('crowdFormV43');
    if (!f) return;
    f.elements.target.value = c.target_size;
    if (c.wanted_price != null) f.elements.wanted_price.value = c.wanted_price;
  });

  /* п. 416: «Как это работает» — из «⋯» вкладки каталога */
  function how(el) {
    el.closest('details').open = false;
    modal({
      title: 'Как это работает',
      body: '<p>Объединяйся вокруг одного товара: чем больше покупателей, тем ниже цена за штуку. Продавцы предлагают цену при минимальном числе покупателей.</p><p>Участие бесплатное и не обязывает покупать. Когда людей хватит, каждый подтвердит, что берёт товар, или откажется.</p><p>Платежи и доставка через ГИММИ не проводятся: об оплате и получении договариваешься с продавцом.</p><button type="button" class="btn block" data-on-click="closeModal();newCrowdV200()">Создать группу</button>'
    });
  }

  window.gimmiCrowdDeal = { deal, bid, start, notice, how };
})();
