// ГИММИ (новый аудит): правила сделки в её окне — что делать, когда обычный шаг недоступен.
//  · п. 450 — сделка сорвалась: «Есть ещё N предложений» и «Выбрать другого продавца»;
//  · п. 451 — «Получилось?» у сделки без движения и возврат в течение часа;
//  · п. 452 — «Спор открыт» вместо обычной карточки;
//  · п. 457 — претензия после отмены: до какого дня и почему уже нельзя;
//  · п. 477 — вторая сторона закрыла общение: причина, отмена и помощь; тому, кто блокирует, — вопрос о сделке;
//  · п. 458 — незаконченные сделки и споры в окне «Удаление аккаунта»;
//  · п. 456 — «Согласовано 45 000 ₽, было 52 990 ₽»; модератору — сделки, где цена не равна цене чека.
// Подгружается при открытии сделки (gimmiCore.lazy в deal-flow.js), в стартовый объём не входит.
// Данные — поля ответа deal_get; next(s, main) возвращает замену главного действия карточки «сейчас» (deal-screen-v164.js)
// или '' (оставить обычное).
(() => {
  const H = gimmiCore.html, money = gimmiCore.money;
  const dayOf = at => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }).replace(' ', '\u00a0'); // «29 декабря» не рвётся по строкам
  const ghost = main => String(main).replace('class="btn block"', 'class="btn ghost block"');

  const MAIN = H.raw('data-main-action-v51'); // тёмная кнопка — одна на состояние (аудит 116, п. 647)
  const button = (s, action, label, kind, main = '') =>
    H`<button type="button" class="btn ${kind}" ${main} data-action="${action}" data-deal="${s.deal_id}" data-rev="${s.revision}">${label}</button>`;

  /* п. 477: общение закрыто — что случилось и что можно сделать. Слова мягкие: «закрыл общение», а не «заблокировал». */
  const shut = s => (['completed', 'cancelled'].includes(s.stage) ? '' : s.contact || '');
  const closedText = s =>
    s.contact === 'me'
      ? 'Общение закрыто тобой. Написать и согласовать дату нельзя, пока блокировка не снята.'
      : (s.contact === 'gone' ? 'Вторая сторона удаляет аккаунт.' : s.is_buyer ? 'Продавец закрыл общение.' : 'Покупатель закрыл общение.') + ' Написать и согласовать дату уже нельзя.';
  const work = main => (/<button/.test(main) && !/openChat\(/.test(main) ? H.raw(ghost(main)) : '');
  const closed = (s, main) =>
    H`<p class="small">${closedText(s)}</p>${s.stage === 'received' ? '' : button(s, 'deal-no', 'Отменить сделку', 'block')}${work(main)}
      <div class="row">${button(s, 'deal-help', 'Нужна помощь', 'ghost')}${s.contact === 'me' ? button(s, 'deal-unblock', 'Снять блокировку', 'ghost') : ''}</div>`;

  /* п. 452: открытый спор вместо обычной карточки. Срока ответа у спора нет — пишем, когда он открыт. */
  function dispute(s, main) {
    const c = s.case,
      who = c.mine ? 'Спор открыт тобой' : c.opened_role === 'buyer' ? 'Спор открыл покупатель' : 'Спор открыл продавец',
      wait = c.answer === 'both' ? 'Нужен ответ обеих сторон.' : c.answer === (s.is_buyer ? 'buyer' : 'seller') ? 'Нужен твой ответ.' : 'Ждём ответ второй стороны.';
    return H`<p class="qa-text" data-deal-case>«${c.reason}»</p>${shut(s) ? H`<p class="small">${closedText(s)}</p>` : ''}
      <p class="small muted">${who} ${new Date(c.opened_at).toLocaleDateString('ru-RU')}. ${wait}${['completed', 'cancelled'].includes(s.stage) ? '' : ' Пока спор открыт, отменить сделку нельзя.'}</p>
      <button type="button" class="btn block" ${MAIN} data-action="deal-case" data-deal="${s.deal_id}">Ответить в споре</button>${work(main)}`;
  }

  /* п. 451: сделка стоит на месте — спрашиваем покупателя. */
  const ask = s => H`<p class="small">Сделка не двигалась несколько дней. Скажи, чем закончилось.</p>${button(s, 'deal-yes', s.service ? 'Да, работа принята' : 'Да, получил', 'block', MAIN)}
      <div class="row">${button(s, 'deal-wait', 'Ещё жду', 'ghost')}${button(s, 'deal-no', 'Не состоялось', 'ghost')}</div>`;
  const back = s =>
    H`${button(s, 'deal-back', 'Нажато по ошибке? Вернуть в работу', 'ghost block')}<p class="small muted">Вернуть можно до ${new Date(s.back_until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}, пока нет отзыва.</p>`;

  /* п. 457: сделку отменила вторая сторона — претензию можно открыть ещё 14 дней; поздно — почему и с какого дня. */
  function claim(s) {
    const c = s.claim;
    if (!c?.cancelled_by || c.used || (c.cancelled_by === 'buyer') === s.is_buyer) return '';
    if (c.why) return H`<p class="small muted">${c.why}.</p>`;
    /* День — по Москве, как в уведомлении (gimmi_market.day_text): иначе после полуночи в Екатеринбурге они расходятся на сутки. */
    const day = dayOf(c.until);
    return H`<p class="small">${s.is_buyer ? 'Сделку отменил продавец. Если ты уже заплатил' : 'Сделку отменил покупатель. Если товар уже отдан'} — открой претензию до ${day}.</p>
      <button type="button" class="btn ghost block" data-action="deal-case" data-deal="${s.deal_id}">Открыть претензию</button>`;
  }

  function next(s, main) {
    if (s.case) return dispute(s, main);
    if (shut(s)) return closed(s, main);
    if (s.ask) return ask(s);
    if (s.back_until) return main + back(s);
    if (s.is_buyer && (s.stage === 'agreed' || s.stage === 'started') && /data-step="received"/.test(main))
      return H`<p class="small muted g-deal-note">Продавец ещё не отметил ${s.service ? 'выполнение' : 'передачу'}. Если всё уже у тебя, ждать отметку не нужно.</p>` + main;
    if (s.stage === 'cancelled') {
      const more = /data-action="review-failed"/.test(main) ? ghost(main) : '';
      return s.is_buyer && s.again ? window.gimmiAgain.markup({ ...s.again, request_id: s.request_id }) + claim(s) + more : main + claim(s);
    }
    return '';
  }

  /* Блокировка при живой сделке: сделка сама не закроется — спрашиваем, отменить ли её. Спор или получение отмену закрывают. */
  async function blocked(id) {
    for (const d of deals.filter(x => x.status === 'selected' && [x.buyer_id, x.seller_id].includes(id))) {
      const s = await workspaceRpc('deal_get', { deal_id: d.id }),
        price = d.offer_price ?? offers.find(o => o.id === d.offer_id)?.price;
      if (s.case || s.stage === 'received') continue;
      const yes = await gimmiCore.ask({
        title: `У тебя с этим человеком сделка${price ? ' на ' + money(price) : ''}. Отменить её?`,
        text: `«${s.title}». Переписка закрыта, но сделка идёт. Завершить или отменить её можно и позже — в «Моих делах».`,
        input: false,
        ok: 'Отменить сделку',
        cancel: 'Оставить'
      });
      if (yes) return cancel(d.id, Number(s.revision));
    }
  }

  /* п. 458: перед удалением аккаунта — что не закончено. Удалить можно и так: форма ниже остаётся. */
  async function leaving() {
    const before = document.querySelector('#modal .notice');
    const x = before && (await gimmiCore.rpc('gimmi_leaving', {}, { module: 'deal-rules' }));
    if (!x?.items.length || !before.isConnected || document.querySelector('#modal [data-leaving]')) return;
    const n = [
      x.deals ? gimmiCore.plural(x.deals, 'незаконченная сделка', 'незаконченные сделки', 'незаконченных сделок') : '',
      x.claims ? gimmiCore.plural(x.claims, 'открытый спор', 'открытых спора', 'открытых споров') : ''
    ];
    const act = (d, name, label) => H`<button type="button" class="btn ghost" data-action="${name}" data-deal="${d.id}" data-rev="${d.revision}">${label}</button>`;
    before.insertAdjacentHTML(
      'beforebegin',
      String(H`<section class="card" data-leaving><b>У тебя ${n.filter(Boolean).join(' и ')}</b>
        <p class="small">Лучше сначала закончить. Можно удалить аккаунт и сейчас: вторая сторона узнает, что сделка закрыта${x.claims ? ', а спор перейдёт в поддержку' : ''}.</p>
        ${x.items.map(
          d => H`<p class="small"><b>${d.title}</b>${d.price == null ? '' : ' · ' + money(d.price)}</p><div class="row">${
            d.claim ? act(d, 'deal-case', 'Открыть спор') : [act(d, 'deal-open', 'Завершить'), act(d, 'deal-no', 'Отменить')]
          }</div>`
        )}</section>`)
    );
  }

  /* После вывода: заголовок карточки «сейчас» по делу. Спор, закрытое общение и вопрос «Получилось?» карточка описывает
     сама (flowOwn) — обычное состояние сделки над ними не показывается (clarity-v121.js). */
  function place(s, host) {
    const box = host.querySelector('.deal-next-v36'), own = !!box && !!(s.case || shut(s) || s.ask);
    host.dataset.flowCase = s.case ? '1' : '';
    host.dataset.flowClosed = shut(s);
    host.dataset.flowOwn = own ? '1' : '';
    if (!own) return false;
    box.querySelector('b').textContent = s.case ? 'Спор открыт' : shut(s) ? 'Общение закрыто' : 'Получилось?';
    return true;
  }
  /* п. 482: окно отмены — в файле экрана сделки; блокировка и удаление аккаунта открывают его без самой сделки. */
  const cancel = (id, revision) =>
    gimmiCore.lazy('deal-screen-v164.js', () => window.gimmiDealScreen).then(m => m.cancel(id, revision), e => gimmiCore.report('deal_cancel', 'deal-rules', e));
  const act = (el, step) => updateDealFlow(el.dataset.deal, step, Number(el.dataset.rev), el);
  gimmiCore.actions.on('deal-case', el => openDealProtection(el.dataset.deal));
  gimmiCore.actions.on('deal-wish', el => showRequest(el.dataset.request));
  gimmiCore.actions.on('deal-yes', el => act(el, 'received'));
  gimmiCore.actions.on('deal-wait', el => act(el, 'wait'));
  gimmiCore.actions.on('deal-back', el => act(el, 'return'));
  gimmiCore.actions.on('deal-open', el => openDealFlow(el.dataset.deal));
  gimmiCore.actions.on('deal-help', el => window.gimiDealHelpV123?.open(el.dataset.deal));
  gimmiCore.actions.on('deal-unblock', async el => {
    const d = deals.find(x => x.id === el.dataset.deal);
    if (!d) return;
    await toggleContactBlock(d.buyer_id === user.id ? d.seller_id : d.buyer_id, el);
    openDealFlow(d.id);
  });
  gimmiCore.actions.on('deal-no', el => cancel(el.dataset.deal, Number(el.dataset.rev)));

  /* Согласованная скидка или вариант автоторга: новая цена и прежняя рядом. Нет прежней — '' (обычная цена). */
  const agreed = (price, was) =>
    Number(was) > Number(price) ? String(H`Согласовано ${money(price)}, <small class="muted">было <s>${money(was)}</s></small>`) : '';

  /* Аудит 119, п. 820: чем закончился спор — одной строкой: в сделке, её истории и в окне спора. День — по Москве, как в уведомлениях. */
  const VERDICT = { buyer: 'Спор решён в пользу покупателя', seller: 'Спор решён в пользу продавца', agreement: 'Вы договорились: спор закрыт', no_agreement: 'Спор рассмотрен: соглашения нет', withdrawn: 'Спор отозван' };
  const verdict = v => `${VERDICT[v.decision] || 'Спор закрыт'}, ${dayOf(v.at)}`;

  function gaps(v) {
    if (!v.host.isConnected) return;
    const rows = v.data.price_gaps.map(
      g => H`<li><button type="button" class="mini-link" data-action="gap-open" data-deal="${g.deal_id}">${g.title}</button> <span class="small muted">в сделке ${money(g.deal_price)}, в чеке ${money(g.receipt_price)} · ${new Date(g.selected_at).toLocaleDateString('ru-RU')}</span></li>`
    );
    v.host.insertAdjacentHTML(
      'beforeend',
      String(H`<details class="card" data-price-gaps><summary>Цена сделки не равна цене чека: ${rows.length}</summary><p class="small muted">Стороны согласовали скидку, а в условиях осталась прежняя цена. Сайт сам сумму не меняет.</p><ul>${rows}</ul></details>`)
    );
  }
  gimmiCore.actions.on('gap-open', el => openDealProtection(el.dataset.deal));

  window.gimmiDealRules = { next, place, agreed, gaps, blocked, leaving, verdict };
})();
