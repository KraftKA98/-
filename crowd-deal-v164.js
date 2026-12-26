// ГИММИ (новый аудит, пп. 459, 471, 472, 590): совместная покупка — панель подтверждения и то, что вокруг неё.
//  · 459 — счёт по порогу: «Подтвердили 3, нужно не меньше 2, не ответил 1»; итог «Состоялась: 5 покупателей» или
//    «Не хватило 1 человека»;
//  · 472 — после итога: продавец (имя, оценка, проверка), способ получения, «Написать продавцу»; продавцу — имена
//    подтвердивших и «Написать всем»; набор закрыт — «Покупка состоялась» и «Собрать ещё одну»; часов после итога нет;
//  · 590 — организатору «Закрыть это предложение» с причиной и «Открыть подтверждение» по слишком низкой цене;
//    вопрос «Точно 1 ₽ за штуку?» перед ценой ниже трети желаемой;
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

  /* Панель подтверждения. */
  function panel(id, d) {
    const yes = Math.max(0, Number(d.confirmed_count) || 0), no = Math.max(0, Number(d.declined_count) || 0), min = Math.max(1, Number(d.min_buyers) || 1);
    const total = Math.max(yes + no, Number(d.total_count) || 0), silent = total - yes - no;
    const deadline = new Date(d.confirmation_deadline), going = d.status === 'confirming', overdue = going && deadline.getTime() <= Date.now();
    const buyer = d.is_member === true && d.is_seller !== true, seller = d.is_seller === true;
    const head = (label, tone) => H`<div class="row between crowd-head-v164"><b>${raw(uiIcon('handshake'))}Групповая сделка</b><span class="crowd-status ${tone}">${label}</span></div><div class="price">${money(d.locked_price)} / шт.</div>${sellerLine(d.seller)}`;
    const refresh = H`<button class="btn ghost block" data-on-click="crowdLoadDealV213('${id}')">↻ Обновить статус</button><p class="small muted">Подтверждение намерения, не оплата и не договор. Доставка и расчёты через ГИММИ не проводятся.</p>`;
    if (going) {
      const can = buyer && !overdue && !['confirmed', 'declined'].includes(d.my_decision);
      return H`${head(overdue ? 'Срок вышел · считаем итог' : 'Ждём ответов', overdue ? 'alert' : 'ok')}
        <p class="small muted">Ответить до: ${until(deadline)}</p>
        <p>${raw(uiIcon('clock'))}Осталось: <span class="crowd-clock" id="crowdDealClockV213" data-deadline="${deadline.toISOString()}">${crowdFormatRemainingV216(deadline)}</span></p>
        <p data-crowd-count><b>Подтвердили ${yes}, нужно не меньше ${min}</b>${silent > 0 ? ', ' + (silent === 1 ? 'не ответил' : 'не ответили') + ' ' + silent : ''}${no ? ', ' + (no === 1 ? 'отказался' : 'отказались') + ' ' + no : ''}</p>
        <div class="crowd-deal-bar" role="progressbar" aria-valuenow="${Math.min(yes, min)}" aria-valuemin="0" aria-valuemax="${min}"><div style="width:${Math.min(100, Math.round(yes / min * 100))}%"></div></div>
        <p class="small muted">Покупка состоится, если к сроку согласятся не меньше ${min}. Отказ одного участника её не отменяет.</p>
        ${buyer ? H`<p class="small">Твой ответ: <b>${crowdDecisionV213(d.my_decision)}</b></p>` : ''}
        ${seller ? H`<p class="notice">${raw(uiIcon('bag'))}Ты продавец этой сделки. Имена подтвердивших появятся здесь, когда покупка состоится.</p>` : ''}
        ${can ? H`<div class="crowd-answer-v164"><button class="btn block" data-crowd-respond data-on-click="crowdRespondV213('${d.deal_id}','confirmed','${id}')">${raw(uiIcon('check'))}Подтверждаю участие</button><button class="btn warn block" data-crowd-respond data-on-click="crowdRespondV213('${d.deal_id}','declined','${id}')">Отказываюсь</button></div>` : ''}
        ${refresh}`;
    }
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
    decorate(c, d);
    if (!d) return;
    host.innerHTML = String(panel(id, d));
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
    const reason = await gimmiCore.ask({
      title: `Закрыть предложение ${money(el.dataset.price)} за штуку?`,
      text: 'Предложение уйдёт из группы, идущее по нему подтверждение отменится. Напиши причину (от 5 знаков) — продавец её увидит.',
      ok: 'Закрыть предложение', danger: true
    });
    if (!reason) return;
    try {
      await rpc('gimmi_crowd_close_bid', { p_bid_id: el.dataset.id, p_reason: reason });
      toast('Предложение закрыто');
      await reload(el.dataset.campaign);
    } catch (error) { toast(error.message || 'Не удалось закрыть предложение'); }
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

  gimmiCore.actions.on('crowd-tell-all', async el => {
    const body = await gimmiCore.ask({
      title: 'Написать всем покупателям', text: `Сообщение получат ${buyersWord(Number(el.dataset.count))} — каждый в личном чате с тобой.`,
      multiline: true, ok: 'Отправить всем'
    });
    if (!body) return;
    try {
      const r = await rpc('gimmi_crowd_tell_buyers', { p_campaign_id: el.dataset.id, p_body: body });
      toast('Отправлено: ' + buyersWord(Number(r?.sent) || 0));
    } catch (error) { toast(error.message || 'Не удалось отправить'); }
  });

  gimmiCore.actions.on('crowd-again', () => { closeModal(); newCrowdV200(); });

  window.gimmiCrowdDeal = { deal, form, notice };
})();
