// ГИММИ (новый аудит): экран сделки — одна раскладка для покупателя и продавца.
//  · п. 460 — сверху вещь (фото, название, цена, вторая сторона; нажатие открывает желание), под ней карточка «сейчас»
//    (чей шаг, одна фраза, полоска этапов, главная кнопка, «Чат» и «Дата»), остальное — строки, которые раскрываются:
//    «Условия», «Передача», «Чеки и гарантия», «История», «Что-то не так»;
//  · п. 468 — предложенная дата и «Подходит» прямо в карточке «сейчас»;
//  · п. 481 — «Проведи, чтобы завершить» вместо окна браузера; после завершения то же окно просит оценку;
//  · п. 436 — за два часа до встречи: «Мы на месте» и общий знак двух сторон (tag-v164.js);
//  · п. 482 — отмена: причина одним нажатием, кнопка отмены — красная, рядом «Не отменять».
//  · аудит 116, п. 645 — вторая сторона сделала шаг: экран сам перечитывает сделку и говорит, что изменилось.
// Подгружается при открытии сделки (deal-flow.js), в стартовый объём не входит. Блоки других модулей (условия — summary-v122,
// помощь — help-v123, сотрудник — team-v120, состояние — clarity-v121) встают на места, отмеченные здесь.
(() => {
  const H = gimmiCore.html, money = gimmiCore.money, OVER = ['completed', 'cancelled'];
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motionV64 === 'off';
  const seen = new Map(); // последние данные открытых сделок: окну отмены и окну завершения нужны вещь и роль
  let asking = null; // открыто «Проведи, чтобы завершить»: ему сообщаем, что вторая сторона сделала шаг
  const opened = new Map(); // строки, которые человек раскрыл в сделке: после шага и возврата «назад» остаются раскрытыми

  gimmiCore.style(
    'deal-screen-v164',
    '.g-deal-thing{display:flex;gap:12px;align-items:center;box-sizing:border-box;width:100%;min-width:0;margin:0;padding:10px 12px;border:1px solid var(--g-line);' +
      'border-radius:var(--g-radius-md,14px);background:var(--g-surface);color:inherit;font:inherit;text-align:start}' +
      'button.g-deal-thing{cursor:pointer}button.g-deal-thing::after{content:"›";flex:none;color:var(--g-muted);font-size:var(--fs-22)}' +
      'button.g-deal-thing:focus-visible,.g-deal-row>summary:focus-visible,.g-slide-knob:focus-visible{outline:3px solid var(--g-green);outline-offset:2px}.g-slide-knob:focus-visible{box-shadow:0 0 0 2px var(--g-surface)}' +
      '.g-deal-pic{position:relative;flex:none;display:grid;place-items:center;width:56px;height:56px;border-radius:var(--g-radius-sm,10px);overflow:hidden;background:var(--g-soft)}' +
      '.g-deal-pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.g-deal-pic svg{width:32px;height:32px}' +
      '.g-deal-what{display:grid;gap:2px;flex:1 1 0;min-width:0}' +
      '.g-deal-what>b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;line-height:1.25}' +
      '.g-deal-price{font-size:var(--fs-18);font-weight:750}.g-deal-price small{font-size:var(--fs-14);font-weight:400}' +
      '.g-deal-peer{color:var(--g-muted);font-size:var(--fs-14);overflow-wrap:anywhere}' +
      '#dealFlowPanel>.deal-next-v36{margin:12px 0}.g-deal-head:has(b:empty),.deal-next-v36:has(>.deal-state-v121) .g-deal-head{display:none}' +
      '.deal-next-v36>.deal-state-v121{margin:0;padding:0;background:none}' +
      '.g-deal-steps{display:flex;gap:4px;margin:12px 0 6px;padding:0;list-style:none}' +
      '.g-deal-steps li{flex:1 1 0;height:4px;border-radius:var(--g-radius-pill,999px);background:var(--g-line)}' +
      '.g-deal-steps li.done{background:var(--g-pine)}.g-deal-steps li[aria-current]{background:var(--c-sand-76)}' +
      '.g-deal-stage{margin:0;font-size:var(--fs-14)}.g-deal-stage span{color:var(--g-muted)}' +
      '.g-deal-verdict{margin:12px 0 0;padding:12px 14px;border:1px solid var(--g-line);border-left:4px solid var(--g-pine);border-radius:var(--g-radius-md,14px)}.g-deal-verdict p{margin:6px 0 0}' +
      '.g-deal-verdict .qa-text{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.g-deal-verdict .mini-link{min-height:44px;margin-right:16px}' +
      '.g-deal-date{margin-top:12px;padding-top:12px;border-top:1px solid var(--g-line)}.g-deal-date>b{display:block;font-size:var(--fs-18);overflow-wrap:anywhere}' +
      '.g-deal-place{display:block;font-size:var(--fs-14);overflow-wrap:anywhere}' +
      '.g-deal-date .row,.g-deal-quick{display:flex;gap:8px}.g-deal-date .btn,.g-deal-quick>.btn{flex:1 1 0;min-width:0;margin-top:8px}' +
      '.g-deal-sent{display:block;min-height:44px;margin:0 auto}' +
      '.g-deal-date .btn.ghost{flex:0 0 auto;white-space:nowrap}' +
      '.deal-way-v164>.btn,.deal-way-cost-v164>.btn{margin:0}.deal-next-v36:has(.g-deal-note,.deal-way-v164,>.notice) .state-hint-v121{display:none}' + // одна фраза: своё пояснение карточки важнее общего
      '.g-deal-row,.g-deal-row.deal-history-v36{margin:0;padding:0;border-top:1px solid var(--g-line)}.g-deal-row:last-of-type{border-bottom:1px solid var(--g-line)}' +
      '.g-deal-row>summary,.g-deal-row.deal-history-v36>summary{display:flex;align-items:center;gap:8px;min-height:48px;padding:0;font-weight:600;cursor:pointer;list-style:none}' +
      '.g-deal-row>summary::-webkit-details-marker{display:none}' +
      '.g-deal-row>summary::after{content:"›";flex:none;color:var(--g-muted);font-size:var(--fs-22);font-weight:400}.g-deal-row[open]>summary::after{transform:rotate(90deg)}' +
      '.g-deal-row>summary>small{flex:1 1 0;min-width:0;color:var(--g-muted);font-size:var(--fs-14);font-weight:400;text-align:end}' +
      '.g-deal-row>summary:has(>[data-long]){flex-wrap:wrap;gap:0 8px;padding:10px 24px 10px 0;position:relative}.g-deal-row>summary>[data-long]{order:3;flex-basis:100%;text-align:start}.g-deal-row>summary:has(>[data-long])::after{position:absolute;right:0;top:8px}' + // длинное пояснение — целиком, второй строкой
      '.g-deal-row>:last-child:not(summary){margin-bottom:14px}.g-deal-row .handover-v55,.g-deal-row .deal-terms-v122,.g-deal-row .deal-help-v123,.g-deal-row .dm-dealdocs-v151{margin:0 0 10px;border-top:0}' +
      '.g-deal-row .handover-v55>h3,.g-deal-row .deal-terms-v122>h3,.g-deal-row .dm-dealdocs-v151>h3{display:none}' +
      '.g-deal-reasons{display:grid;gap:6px;margin:0 0 12px;padding:0;border:0}' +
      '.g-deal-reasons label{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 12px;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);cursor:pointer}' +
      '.g-deal-reasons label:has(:checked){border-color:var(--g-pine);background:var(--g-soft)}.g-deal-reasons input{flex:none;margin:0}' +
      '.g-deal-ends{display:flex;flex-wrap:wrap;gap:8px}.g-deal-ends>.btn{flex:1 1 140px}' +
      '.g-deal-finish .g-deal-thing{margin-bottom:12px}.g-deal-finish .g-ask-actions{margin-top:12px}' +
      '.g-slide{position:relative;height:56px;margin:14px 0 6px;border-radius:var(--g-radius-pill,999px);overflow:hidden;background:var(--g-moss);touch-action:none;user-select:none;-webkit-user-select:none}' +
      '.g-slide-fill{position:absolute;inset:0 auto 0 0;width:56px;border-radius:inherit;background:var(--g-sage)}' +
      '[data-finish-note]{min-height:1.5em}' + // место под подсказку занято заранее: дорожка не уезжает из-под пальца
      '.g-slide-label{position:absolute;inset:0;display:grid;place-items:center;padding-left:56px;color:var(--g-green-2);font-size:var(--fs-14);font-weight:600;pointer-events:none}' +
      '.g-slide-knob{position:absolute;top:4px;left:4px;width:48px;height:48px;padding:0;border:0;border-radius:50%;background:var(--g-pine);color:var(--g-surface);font-size:var(--fs-22);line-height:1;cursor:grab;touch-action:none}' +
      '.g-slide.is-back .g-slide-knob{transition:transform .38s cubic-bezier(.2,1.4,.4,1)}.g-slide.is-back .g-slide-fill{transition:width .38s cubic-bezier(.2,1.4,.4,1)}' +
      '@keyframes g-slide-nudge{35%{transform:translateX(22px)}70%{transform:translateX(0)}}.g-slide.is-nudge .g-slide-knob{animation:g-slide-nudge .5s}' +
      '#dealFlowPanel>[data-deal-news]{margin:12px 0 0}#dealFlowPanel>[data-deal-new]{position:sticky;top:0;z-index:3;margin:0 0 12px}' +
      '.g-slide.is-busy{opacity:.6}.g-deal-tags{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}' +
      'html[data-motion-v64=off] .g-slide *{transition:none;animation:none}@media(prefers-reduced-motion:reduce){.g-slide *{transition:none;animation:none}}',
    'screens'
  );

  /* ---------- Что можно сделать на этом этапе (прежний dealActionsV36) ---------- */
  function steps(s) {
    const a = [];
    if (OVER.includes(s.stage)) return a;
    if (s.stage === 'selected' && !(s.is_buyer ? s.buyer_agreed : s.seller_agreed)) a.push(['agree', 'Подтвердить согласованные условия']);
    if (!s.is_buyer && s.stage === 'agreed')
      a.push(...(s.service ? [['started', 'Работа начата']] : [['ready', 'Готов к передаче'], ['shipped', 'Товар отправлен']]));
    if (!s.is_buyer && !s.service && s.stage === 'ready') a.push(['shipped', 'Товар отправлен']);
    if (!s.is_buyer && s.service && s.stage === 'started') a.push(['work_done', 'Работа выполнена']);
    /* пп. 451 и 452: отметку продавца ждать не нужно; свой открытый спор закрывается вместе со сделкой. */
    if (s.is_buyer && (s.service ? ['started', 'work_done', 'received'] : ['agreed', 'ready', 'shipped', 'received']).includes(s.stage))
      a.push(s.case?.mine ? ['settle', 'Вопрос решён, завершить'] : ['received', s.service ? 'Работа принята — завершить сделку' : 'Получил — завершить сделку']);
    return a;
  }
  /* Аудит 116, п. 647: следующий шаг — единственная тёмная кнопка экрана (.btn с MAIN и без ghost), остальные светлые. */
  const MAIN = 'data-main-action-v51';
  const stepButton = (s, [step, label], kind = '') =>
    H`<button type="button" class="${H.raw(kind ? 'btn ghost block' : 'btn block')}" ${H.raw(kind ? '' : MAIN)} data-action="deal-step" data-deal="${s.deal_id}" data-step="${step}" data-rev="${Number(s.revision)}">${label}</button>`;

  /* ---------- Вещь: фото или рисунок категории, название, цена, вторая сторона ---------- */
  const rate = s => window.gimiPriceUnitV122?.dealRate(deals.find(d => d.id === s.deal_id)) ?? null;
  const price = (s,c) => c.price == null ? '' : rate(s) != null ? window.gimiPriceUnitV122.rub(rate(s)) + ' за час'
    : H.raw(window.gimmiDealRules?.agreed(c.price, c.was) || gimmiCore.esc(money(c.price)));
  const pic = (s, c) =>
    H`<span class="g-deal-pic" aria-hidden="true">${H.raw(window.gimmiWishArtV159?.(c.category, s.title) || '')}${c.photo ? H`<img data-request-photo="${c.photo}" alt="" hidden>` : ''}</span>`;
  const what = (s, c, id) =>
    H`<span class="g-deal-what"><b${H.raw(id ? ' id="' + id + '"' : '')}>${s.title || 'Сделка'}</b><span class="g-deal-price">${price(s,c)}</span><span class="g-deal-peer">${s.is_buyer ? 'Продавец' : 'Покупатель'}: ${c.peer || '—'}</span></span>`;
  const thing = (s, c) =>
    H`<button type="button" class="g-deal-thing" data-action="deal-wish" data-request="${s.request_id}" aria-label="Открыть желание «${s.title || ''}»">${pic(s, c)}${what(s, c)}</button>`;

  /* Аудит 116, п. 657: отправлять нечего — самовывоз или назначена встреча. Способ получения приходит с сервера (card.delivery), а пока его нет в
     ответе — из согласованных условий сделки. Способ не указан и встречи нет — всё как при доставке. */
  const wayOf = s => s.card?.delivery ?? offerTerms({ description: deals.find(d => d.id === s.deal_id)?.offer_description }).delivery;
  /* п. 749: цену подтвердили, а как передать товар — ещё не решено: не называем это «условия согласованы». */
  const priceOnly = s => !s.service && s.stage === 'agreed' && !wayOf(s) && !(s.card?.date?.agreed_at && s.card.date.place);
  function meets(s) {
    const c = s.card || {}, way = wayOf(s);
    return !s.service && (way === 'Самовывоз' || !!(c.date?.agreed_at && (c.date.place || way !== 'Доставка')));
  }

  /* ---------- Аудит 119, п. 817: «Как передадите товар?» — один вопрос, ответ хранится в сделке (card.way), вторая сторона соглашается ----------
     Мой ответ — ждём; ответ второй стороны — «Согласен» или «Предложить другое». Пока ответы не совпали, сервер подготовку не начинает. */
  const wayName = w => (w.way === 'pickup' ? 'самовывоз' : (w.way === 'both' ? 'самовывоз или доставка' : 'доставка') + (w.cost == null ? '' : w.cost ? ' за ' + money(w.cost) : ' бесплатно'));
  const wayButton = (s, name, text, main) =>
    H`<button type="button" class="${main ? 'btn block' : 'btn ghost block'}" ${H.raw(main ? MAIN : '')} data-action="deal-way" data-way="${name}" data-deal="${s.deal_id}">${text}</button>`;
  function wayAsk(s, act) {
    const w = s.card?.way, peer = s.is_buyer ? 'Продавец' : 'Покупатель';
    if (s.stage !== 'selected' || !w) return act;
    if (w.own)
      return H`<div data-deal-ways="sent"><p class="small g-deal-note">Ты ответил, как передать товар: ${wayName(w)}. Ждём ответа ${s.is_buyer ? 'продавца' : 'покупателя'}, потом начнётся подготовка.</p>
        <button type="button" class="mini-link" data-action="deal-way" data-way="edit" data-deal="${s.deal_id}">Изменить ответ</button></div>`;
    const cost = !s.is_buyer && w.way === 'ship' && w.cost == null; // покупатель просит доставку — цену называет продавец
    const said = w.way === 'chat' ? `${peer} предлагает решить в чате, как передать товар` : w.way === 'pickup' ? (s.is_buyer ? 'Продавец предлагает самовывоз' : 'Покупатель хочет забрать сам')
      : cost ? 'Покупатель просит доставку' : `${peer} предлагает: ${wayName(w)}`;
    return H`<div class="deal-way-v164" data-deal-ways="ask"><b>${said}</b>${cost ? wayButton(s, 'cost', 'Указать цену доставки', 1) : wayButton(s, w.way === 'chat' ? 'chat' : 'accept', 'Согласен', 1)}${wayButton(s, 'edit', 'Предложить другое')}</div>`;
  }
  /* Сам вопрос — на месте кнопки. false: сделки на экране нет или прежний сервер ответа не хранит — условия подтверждаются без вопроса. */
  function askWay(id, cost) {
    const host = panel(id), s = seen.get(id), at = host?.querySelector('[data-deal-ways],[data-step="agree"]');
    if (!at || !s?.card?.rev) return false;
    at.outerHTML = String(H`<form class="deal-way-v164" data-action-submit="deal-way-cost" data-deal="${id}" novalidate><b tabindex="-1">Как передадите товар?</b>${wayButton(s, 'pickup', 'Самовывоз')}${wayButton(s, s.is_buyer ? 'ship' : 'cost', 'Доставка')}
      <div class="deal-way-cost-v164"${H.raw(cost ? '' : ' hidden')}><label class="fieldset"><span class="fieldlabel">Сколько стоит доставка, ₽</span><input class="field" name="cost" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="0 — бесплатно"></label>
      <button class="btn block">${s.card.way ? 'Отправить ответ' : 'Подтвердить условия'}</button></div>${wayButton(s, 'chat', 'Договоримся в чате')}</form>`);
    const form = host.querySelector('form.deal-way-v164');
    form.querySelector(cost ? 'input' : 'b').focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
    return true;
  }
  const sendWay = (el, id, way, cost) =>
    workspaceBusy(el, async actor => {
      const c = seen.get(id).card;
      el.dataset.key ||= crypto.randomUUID(); // повтор после обрыва не создаёт второй ответ
      try {
        await window.gimiSummaryV122.way({ deal_id: id, revision: c.rev, change_id: c.way?.id, way, cost, key: el.dataset.key });
      } catch (e) {
        throw await stale(e, id); // вторая сторона ответила раньше — показываем её ответ
      }
      if (user?.id !== actor) return;
      attentionCacheV138 = null;
      void window.gimmiTasks?.load();
      const s = await renew(id, true);
      toast(s.stage === 'selected' ? 'Ответ отправлен' : 'Условия согласованы');
    });
  gimmiCore.actions.on('deal-way', el => {
    const { deal, way } = el.dataset, box = el.closest('form')?.querySelector('.deal-way-cost-v164');
    if (way === 'edit') return void askWay(deal);
    if (way !== 'cost') return sendWay(el, deal, way);
    if (!box) return void askWay(deal, true);
    box.hidden = false;
    box.querySelector('input').focus();
  });
  gimmiCore.actions.on('deal-way-cost', (form, event) => {
    event.preventDefault();
    const field = form.elements.cost, text = field.value.replace(/\s/g, '');
    if (!/^\d{1,10}$/.test(text) || Number(text) > 1e9) return fieldErrorV54(field, 'Целое число рублей; бесплатно — 0');
    return sendWay(form.querySelector('.deal-way-cost-v164 .btn'), form.dataset.deal, 'ship', text);
  });

  /* ---------- Полоска этапов: подписаны только текущий и следующий ---------- */
  function progress(s) {
    const order = ['selected', 'agreed', ...(s.service ? ['started', 'work_done'] : ['ready', 'shipped']), 'received', 'completed'];
    const names = ['Выбор', 'Условия', s.service ? 'Работа' : 'Подготовка', s.service ? 'Результат' : s.stage !== 'shipped' && meets(s) ? 'Встреча' : 'Отправка', 'Получение', 'Итог'];
    const i = order.indexOf(s.stage);
    if (i < 0) return '';
    return H`<ol class="g-deal-steps" aria-hidden="true">${names.map((n, k) => H.raw(k < i ? '<li class="done"></li>' : k === i ? '<li aria-current="step"></li>' : '<li></li>'))}</ol>
      <p class="g-deal-stage"><span class="sr-only">Этап ${i + 1} из ${names.length}: </span><b>${priceOnly(s) ? 'Цена согласована, доставку решите в чате' : dealStageLabels[s.stage]}</b>${i < names.length - 1 ? H` <span>· дальше — ${names[i + 1].toLowerCase()}</span>` : ''}</p>`;
  }
  /* Чей шаг — пока состояние сделки (clarity-v121) не пришло или не показывается. */
  function turn(s) {
    if (OVER.includes(s.stage)) return '';
    const peer = s.is_buyer ? 'Шаг продавца' : 'Шаг покупателя';
    if (s.stage === 'selected') {
      const mine = s.is_buyer ? s.buyer_agreed : s.seller_agreed, theirs = s.is_buyer ? s.seller_agreed : s.buyer_agreed;
      return mine ? peer : theirs ? 'Твой шаг' : 'Шаг обеих сторон';
    }
    if (s.stage === 'ready') return 'Шаг обеих сторон';
    return ['work_done', 'shipped', 'received'].includes(s.stage) === s.is_buyer ? 'Твой шаг' : peer;
  }

  /* Новый аудит, п. 436: встреча близко — место для «Мы на месте» (tag-v164.js). */
  const near = at => Math.abs(Date.parse(at) + 36e5 - Date.now()) < 3 * 36e5;

  /* ---------- Дата передачи в карточке «сейчас» (п. 468) и место встречи (п. 519) ---------- */
  function date(s, c, live, only) {
    const d = c.date;
    if (!d || !live) return '';
    const place = p => (p ? H`<span class="g-deal-place">Место: ${p}</span>` : ''), peer = s.is_buyer ? 'Продавец' : 'Покупатель', open = d.proposal_at && (d.own || Date.parse(d.proposal_at) > Date.now());
    /* Аудит 119, п. 818: перенос — было, стало, причина; до ответа действует прежняя дата, календарь при ней остаётся. */
    if (open && d.agreed_at)
      return H`<div class="g-deal-date" data-deal-date="${d.own ? 'sent' : 'ask'}"><span class="small muted">${d.own ? 'Ты просишь перенести — ждём ответа' : peer + ' просит перенести'}</span>
        <span class="g-deal-place">Было: ${scheduleDateV32(d.agreed_at)}</span><b>Стало: ${scheduleDateV32(d.proposal_at)}</b>${place(d.proposal_place)}${d.reason ? H`<p class="small qa-text">Причина: ${d.reason}</p>` : ''}
        ${Date.parse(d.agreed_at) > Date.now() ? H`<p class="small">Пока нет ответа, договорённость на ${scheduleDateV32(d.agreed_at).replace(/^[СЗ]/, c => c.toLowerCase())} действует.</p>` : ''}
        ${d.own ? '' : H`<div class="row"><button type="button" class="btn" ${H.raw(only ? MAIN : '')} data-action="deal-date-ok" data-deal="${s.deal_id}" data-rev="${Number(d.revision)}">Перенести</button>
        <button type="button" class="btn ghost" data-action="deal-date-ok" data-do="decline" data-deal="${s.deal_id}" data-rev="${Number(d.revision)}">Оставить прежнюю</button></div>`}
        <button type="button" class="mini-link" data-action="deal-calendar" data-deal="${s.deal_id}">Прежнюю дату — в календарь</button></div>`;
    if (open && !d.own)
      return H`<div class="g-deal-date" data-deal-date="ask"><span class="small muted">${peer} предлагает дату</span><b>${scheduleDateV32(d.proposal_at)}</b>${place(d.proposal_place)}
        <div class="row"><button type="button" class="btn" ${H.raw(only ? MAIN : '')} data-action="deal-date-ok" data-deal="${s.deal_id}" data-rev="${Number(d.revision)}">Подходит</button>
        <button type="button" class="btn ghost" data-action="deal-date" data-deal="${s.deal_id}">Другая дата</button></div></div>`;
    if (open)
      return H`<div class="g-deal-date" data-deal-date="sent"><span class="small muted">Ты предложил дату — ждём ответа</span><b>${scheduleDateV32(d.proposal_at)}</b>${place(d.proposal_place)}</div>`;
    if (d.agreed_at)
      return H`<div class="g-deal-date" data-deal-date="set"><span class="small muted">${d.kept ? 'Остаётся прежняя дата' : s.service ? 'Договорились на' : 'Встреча'}</span><b>${scheduleDateV32(d.agreed_at)}</b>${place(d.place)}
        <button type="button" class="mini-link" data-action="deal-calendar" data-deal="${s.deal_id}">Добавить в календарь</button></div>${near(d.agreed_at) ? H`<div class="g-tag-ask" data-deal-tag="${s.deal_id}" data-buyer="${s.is_buyer ? 1 : 0}"></div>` : ''}`;
    return '';
  }

  /* ---------- Главное действие ---------- */
  function main(s, acts, review) {
    const sent = meets(s) && acts.find(a => a[0] === 'shipped'); // на случай, если передумали встречаться
    if (sent)
      return `${acts.length > 1 ? stepButton(s, acts[0]) : '<p class="small g-deal-note">Ждём, когда покупатель заберёт заказ.</p>'}<button type="button" class="mini-link g-deal-sent" data-action="deal-step" data-deal="${gimmiCore.esc(s.deal_id)}" data-step="shipped" data-rev="${Number(s.revision)}">Отправил доставкой</button>`;
    if (acts[0]) return String(stepButton(s, acts[0])) + acts.slice(1).map(a => stepButton(s, a, 'ghost')).join('');
    if (s.is_buyer && s.stage === 'completed' && !review)
      return `<button type="button" class="btn block" ${MAIN} data-action="deal-review" data-deal="${gimmiCore.esc(s.deal_id)}">${uiIcon('star')}Оставить отзыв продавцу</button>`;
    if (s.is_buyer && s.stage === 'cancelled' && s.can_review && !review)
      return `<p class="small muted">Сделка не состоялась. Расскажи, что произошло: отзыв с пометкой «Сделка не состоялась» увидят другие покупатели, а продавец сможет ответить.</p><button type="button" class="btn block" ${MAIN} data-action="review-failed" data-deal="${gimmiCore.esc(s.deal_id)}">${uiIcon('star')}Рассказать, что пошло не так</button>`;
    if (!OVER.includes(s.stage)) return ''; // п. 752: чей шаг и кого ждём, говорит строка состояния (clarity-v121)
    return '';
  }

  /* ---------- Аудит 119, п. 820: чем закончился спор ----------
     Плашка стоит, пока сделку не завершили и не отменили. Исполнение решения она не обещает: деньги ГИММИ не хранит. */
  const ruled = s => !!(s.verdict?.show && s.verdict.text && !OVER.includes(s.stage)); // решил модератор, сделка ещё идёт
  function verdict(s) {
    const v = s.verdict, live = !OVER.includes(s.stage);
    if (!v?.show) return '';
    return H`<section class="g-deal-verdict" data-deal-verdict><b>${window.gimmiDealRules.verdict(v)}</b>${v.text ? H`<p class="small qa-text">${v.text}</p>` : ''}
      <p class="small muted">${v.text ? 'Решение выполняют сами стороны: ГИММИ деньги не хранит и не возвращает.' : ''}${live ? (v.text ? ' Сделку можно завершить, когда решение выполнено, или отменить.' : 'Теперь сделку можно завершить или отменить как обычно.') : ''}</p>
      <div><button type="button" class="mini-link" data-action="deal-case" data-deal="${s.deal_id}">Подробнее</button>${
        live && s.stage !== 'received' ? H`<button type="button" class="mini-link" data-action="deal-no" data-deal="${s.deal_id}" data-rev="${Number(s.revision)}">Отменить сделку</button>` : ''}</div></section>`;
  }
  /* История: этапы и итог спора — по времени. */
  const story = s =>
    [...(s.events || []).map(e => ({ ...e, title: dealStageLabels[e.stage] || e.stage, who: e.actor === 'buyer' ? 'Покупатель' : 'Продавец' })),
      ...(s.verdict ? [{ title: window.gimmiDealRules.verdict(s.verdict), who: s.verdict.text ? 'Модератор' : 'Спор по сделке', created_at: s.verdict.at, note: s.verdict.text }] : [])]
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  const row = (s, name, title, note, body, cls = '') =>
    H`<details class="g-deal-row${H.raw(cls)}" data-deal-row="${name}" data-action-toggle="deal-row"${H.raw(opened.get(s.deal_id)?.has(name) ? ' open' : '')}><summary><span>${title}</span><small${H.raw(String(note).length > 24 ? ' data-long' : '')}>${note}</small></summary>${body}</details>`;

  function markup(s) {
    seen.set(s.deal_id, s);
    const c = s.card || {}, over = OVER.includes(s.stage), shut = !over && s.contact, live = !over && !shut && s.stage !== 'received';
    const review = reviews.find(r => r.deal_id === s.deal_id), acts = steps(s);
    let act = main(s, acts, review);
    if (s.is_buyer && s.stage === 'completed') // 164.3.79 (п. 256): «поделись, как купил»
      act += '<button type="button" class="btn ghost block" data-action="share-bought-v164">Рассказать, как получилось купить</button>';
    if (!s.is_buyer && s.stage === 'completed')
      act += buyerReviewV164(s.deal_id).replace('ghost block"', 'block" ' + MAIN);
    act = String(wayAsk(s, act));
    if (ruled(s) && /data-step="received"/.test(act)) act = '<p class="small g-deal-note">По спору есть решение. Завершай сделку, когда оно выполнено.</p>' + act;
    act = window.gimmiDealRules?.next(s, act) || act; // пп. 450–477: отмена, спор, закрытое общение
    const agreed = s.stage === 'selected' ? `Ты ${(s.is_buyer ? s.buyer_agreed : s.seller_agreed) ? 'согласен' : 'ещё не подтвердил условия'}, ${s.is_buyer ? 'продавец' : 'покупатель'} ${(s.is_buyer ? s.seller_agreed : s.buyer_agreed) ? 'согласен' : 'ещё не подтвердил'}` : '';
    const when = c.date?.agreed_at ? scheduleDateV32(c.date.agreed_at) : !live ? '' : c.date?.proposal_at ? 'дата предложена' : 'дата не назначена';
    const bar = s.case || shut ? '' : progress(s);
    const events = story(s);
    return String(H`${thing(s, c)}${verdict(s)}
      <section class="deal-next-v36"><div class="g-deal-head"><b>${turn(s) || (bar ? '' : dealStageLabels[s.stage] || s.stage)}</b></div>
        ${s.cancel_reason ? H`<p class="notice qa-text">Причина отмены: ${s.cancel_reason}</p>` : ''}
        ${bar}${review ? H`<p class="small">${s.is_buyer ? 'Твой отзыв' : 'Отзыв покупателя о тебе'}: ${'★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 1)))}</p>` : ''}
        ${date(s, c, live, !/data-main-action-v51/.test(act))}${rate(s) != null && s.stage === "selected" ? H`<p class="small g-deal-note">Сумма не определена: часы не согласованы</p>` : ''}${H.raw(act)}
        <div class="g-deal-quick"><button type="button" class="btn ghost" data-action="deal-chat" data-offer="${s.offer_id}">Чат</button>${
          live ? H`<button type="button" class="btn ghost" data-action="deal-date" data-deal="${s.deal_id}">${uiIconRaw('calendar')}Дата</button>` : ''}</div>
      </section><!--deal-team-->
      ${row(s, 'terms', 'Условия', agreed || (over ? '' : priceOnly(s) ? 'цена согласована' : 'согласованы'), H`<!--deal-terms--><p class="small muted">Оплата проводится напрямую между участниками: сайт деньги не принимает и не возвращает.</p>
        ${s.offer_id ? H`<button type="button" class="btn ghost block" data-action="deal-terms-history" data-offer="${s.offer_id}">История условий и цены</button>` : ''}`)}
      ${s.contact ? '' : row(s, 'handover', s.service ? 'Выполнение' : 'Передача', when, H.raw(handoverCardV55(s)))}
      ${row(s, 'docs', 'Чеки и гарантия', '', H`<section class="dm-dealdocs-v151" data-deal-docs-v151="${s.deal_id}"><p class="small muted">Загрузка…</p></section>`)}
      ${row(s, 'history', 'История', events.length ? gimmiCore.plural(events.length, 'событие', 'события', 'событий') : '', H`<ol class="deal-timeline">${
        events.length ? events.map(e => H`<li><b>${e.title}</b><p class="small muted">${e.who} · ${gimmiCore.when(e.created_at)}</p>${e.note ? H`<p class="qa-text">${e.note}</p>` : ''}</li>`)
          : H`<li>Сделка создана до включения истории этапов.</li>`}</ol>
        ${c.date ? H`<button type="button" class="btn ghost block" data-action="deal-date" data-deal="${s.deal_id}">История дат</button>` : ''}
        <button type="button" class="btn ghost block" data-action="deal-open" data-deal="${s.deal_id}">Обновить</button>`, ' deal-history-v36')}
      ${row(s, 'trouble', 'Что-то не так', s.case ? 'идёт спор' : s.verdict ? 'спор закрыт' : '', H`<button type="button" class="btn ghost block" data-action="deal-case" data-deal="${s.deal_id}">${s.case || s.verdict ? 'Открыть спор' : 'Спор по сделке: доказательства и претензия'}</button>
        <!--deal-help-->${!s.case && !['received', ...OVER].includes(s.stage) ? H`<button type="button" class="btn warn block" data-action="deal-no" data-deal="${s.deal_id}" data-rev="${Number(s.revision)}">Отменить сделку</button>` : ''}`)}`);
  }
  const uiIconRaw = name => H.raw(uiIcon(name));

  /* После вывода: метки для сверки состояния (clarity-v121), сводка передачи, фото вещи, место спора и закрытого общения. */
  function after(s, host) {
    host.dataset.deal = s.deal_id;
    host.dealShown = JSON.stringify(s); // что именно на экране: по нему reread решает, перерисовывать ли
    host.dataset.flowRevision = String(s.revision);
    host.dataset.flowStage = String(s.stage || ''); // ГИММИ 158 (AUDIT-031): этап на экране — для сверки со сводкой статусов
    host.dataset.flowAgreed = Boolean(s.buyer_agreed) + '|' + Boolean(s.seller_agreed);
    summary = state(s.deal_id);
    if (typeof loadHandoverV55 === 'function') void loadHandoverV55(s.deal_id, host);
    window.gimmiDealRules?.place(s, host);
    if (window.gimmiV156?.flags?.has('other_recipient'))
      gimmiCore.lazy('other-recipient-v164.js', () => window.gimmiRecipient)
        .then(m => m.deal(s, host), e => gimmiCore.report('recipient_load', 'deal-screen', e));
    if (s.card?.photo) queueRequestPhotos();
    docs(host.querySelector('[data-deal-row="docs"]'));
    const tag = host.querySelector('[data-deal-tag]');
    if (tag)
      gimmiCore.lazy('motion-v164.js', () => window.gimmiMotion).then(() => gimmiCore.lazy('tag-v164.js', () => window.gimmiTag))
        .then(m => m.mount(tag), e => gimmiCore.report('deal_tag', 'deal-screen', e));
  }
  /* «Чеки и гарантия» читаются, когда строку раскрыли. */
  function docs(el) {
    const box = el?.open && el.querySelector('[data-deal-docs-v151]:not([data-asked])');
    if (!box) return;
    box.dataset.asked = '1';
    window.demandV151.load().then(
      m => box.isConnected && m.dealDocs(box, box.dataset.dealDocsV151, seen.get(box.dataset.dealDocsV151)?.service),
      e => {
        gimmiCore.report('deal_docs', 'deal-screen', e);
        delete box.dataset.asked;
        if (box.isConnected) box.innerHTML = '<p class="small muted">Раздел не загрузился. Закрой строку и открой её снова.</p>';
      }
    );
  }

  /* ---------- Аудит 116, п. 645: вторая сторона сделала шаг, а сделка открыта (окно или панель рядом с перепиской) ----------
     Перечитываем по живому обновлению, при возврате на вкладку и после отказа «Этап изменился», перерисовываем, только если на сервере
     правда другое, и называем, что изменилось. Раскрытые строки, прокрутка и фокус — на месте. Пока человек заполняет поле в самой
     сделке, не перерисовываем под руками, а предлагаем «Показать новое». force — своё действие или «Обновить». */
  const DID = { agreement: 'подтвердил условия', agreed: 'подтвердил условия', ready: 'отметил: заказ готов', shipped: 'отметил: товар отправлен', started: 'отметил: работа начата',
    work_done: 'отметил: работа выполнена', received: 'подтвердил получение', completed: 'завершил сделку', returned: 'вернул сделку в работу', cancelled: 'отменил сделку' };
  const fresh = (was, now) => (now.events || []).slice((was.events || []).length).filter(e => (e.actor === 'buyer') !== now.is_buyer);
  function news(was, now) {
    const peer = now.is_buyer ? 'Продавец' : 'Покупатель', e = fresh(was, now).pop(), a = was.card || {}, b = now.card || {};
    if (e && DID[e.stage]) return `${peer}${Date.now() - Date.parse(e.created_at) < 6e5 ? ' только что' : ''} ${e.note?.startsWith('Как передать товар') ? 'ответил. ' + e.note : DID[e.stage]}.`;
    if (now.case && !was.case) return now.case.mine ? 'Спор открыт.' : `${peer} открыл спор.`;
    if (was.case && !now.case) return now.verdict ? window.gimmiDealRules.verdict(now.verdict) + '.' : 'Спор закрыт.';
    if (Number(a.price) !== Number(b.price)) return `Цена сделки теперь ${money(b.price)}.`;
    if (b.date?.proposal_at && !b.date.own && b.date.proposal_at !== a.date?.proposal_at) return `${peer} ${b.date.agreed_at ? 'просит перенести дату' : 'предлагает дату'}.`;
    if (b.date?.kept && !a.date?.kept) return 'Остаётся прежняя дата.';
    if (b.date?.agreed_at && b.date.agreed_at !== a.date?.agreed_at) return 'Дата согласована.';
    return now.revision === was.revision ? '' : 'Этап сделки изменился.';
  }
  const filling = host => !!host.querySelector('form.deal-way-v164') || [...host.querySelectorAll('input:not([type=hidden]),textarea')].some(f => f === document.activeElement || (/^(checkbox|radio)$/.test(f.type) ? f.checked !== f.defaultChecked : f.value !== f.defaultValue));
  function repaint(s, host) {
    const text = news(JSON.parse(host.dealShown), s), box = host.closest('#modal') || host.parentElement, top = box.scrollTop;
    const now = document.activeElement, mark = host.contains(now) && (now.closest('[data-deal-row]')?.dataset.dealRow || 'next');
    host.innerHTML = dealFlowMarkup(s); // с дополнениями кабинета: условия (summary-v122), помощь, магазин
    if (text) host.querySelector('.deal-next-v36').insertAdjacentHTML('beforebegin', String(H`<p class="notice small" role="status" data-deal-news>${text}</p>`));
    after(s, host);
    box.scrollTop = top;
    if (mark) (host.querySelector(`[data-deal-row="${mark}"]>summary`) || host.querySelector('.deal-next-v36 button'))?.focus({ preventScroll: true });
  }
  const panel = id => { const host = $('dealFlowPanel'); return host?.dealShown && (!id || host.dataset.deal === id) ? host : null; };
  /* Свежая сделка с сервера — на экран, если она на нём, и в окно завершения. */
  async function renew(id, force) {
    const actor = user?.id, s = await workspaceRpc('deal_get', { deal_id: id }), host = panel(id);
    if (user?.id !== actor) return s;
    if (host && JSON.stringify(s) !== host.dealShown && Number(s.revision) >= Number(host.dataset.flowRevision)) {
      if (force || !filling(host)) repaint(s, host);
      else if (!host.querySelector('[data-deal-new]')) host.insertAdjacentHTML('afterbegin', '<p class="notice" role="status" data-deal-new>Сделка изменилась. <button type="button" class="mini-link" data-action="deal-new">Показать новое</button></p>');
      asking?.(s, id);
    } else seen.set(id, s);
    return s;
  }
  let reading = false, more = '', timer = 0, summary = '';
  async function reread(force) {
    const host = $('dealFlowPanel'), id = host?.dataset.deal;
    if (reading) return void (more = more || (force ? 'force' : 'look'));
    if (!user || !panel()) return;
    reading = true;
    try {
      await renew(id, force);
    } catch (e) {
      gimmiCore.report('deal_reread', 'deal-screen', e); // нет связи: на экране прежний этап, следующее событие перечитает
    } finally {
      reading = false;
      if (more) { const next = more === 'force'; more = ''; void reread(next); }
    }
  }
  /* Отказ «Этап изменился»: показываем, что изменилось, вместо просьбы «Обнови сделку». */
  async function stale(e, id) {
    if (e?.code !== '40001') return e;
    const was = seen.get(id), s = await renew(id, true);
    return Error((was && news(was, s)) || 'Сделка изменилась.');
  }
  const watch = { module: 'deal-screen' }, state = id => id + JSON.stringify(window.gimiStatesV121?.row(id) || null);
  gimmiCore.hooks.on('states:loaded', () => { // без живого канала: сводка состояний изменилась — перечитать саму сделку
    const id = panel()?.dataset.deal;
    if (id && state(id) !== summary) { summary = state(id); void reread(); }
  }, watch);
  document.addEventListener('gimmi:live', ({ detail: { table, row } }) => {
    const s = seen.get(panel()?.dataset.deal);
    if (!s || !row || document.hidden || !['notifications', 'deals'].includes(table) || (row.id !== s.deal_id && row.offer_id !== s.offer_id && row.request_id !== s.request_id)) return;
    clearTimeout(timer);
    timer = setTimeout(reread, 250); // шаг даёт два события подряд: уведомление и строку сделки
  });
  document.addEventListener('visibilitychange', () => document.hidden || void reread());
  addEventListener('online', () => void reread());
  gimmiCore.actions.on('deal-new', () => reread(true));

  /* ---------- Действия экрана ---------- */
  gimmiCore.actions.on('deal-step', el => updateDealFlow(el.dataset.deal, el.dataset.step, Number(el.dataset.rev), el));
  gimmiCore.actions.on('deal-chat', el => openChat(el.dataset.offer));
  gimmiCore.actions.on('deal-date', el => openDealScheduleV32(el.dataset.deal));
  gimmiCore.actions.on('deal-review', el => openReview(el.dataset.deal));
  gimmiCore.actions.on('deal-review-buyer', el => openBuyerReview(el.dataset.deal));
  gimmiCore.actions.on('deal-terms-history', el => openOfferHistoryV54(el.dataset.offer));
  /* п. 468: согласие с датой — одно нажатие прямо в сделке. */
  gimmiCore.actions.on('deal-date-ok', el =>
    workspaceBusy(el, async actor => {
      try {
        await guidanceRpcV32(el.dataset.do || 'accept', { deal_id: el.dataset.deal, revision: Number(el.dataset.rev), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      } catch (e) {
        throw await stale(e, el.dataset.deal); // дату успели поменять — показываем новую
      }
      if (user?.id !== actor) return;
      toast(el.dataset.do ? 'Ответили: остаётся прежняя дата' : 'Дата согласована');
      attentionCacheV138 = null; // п. 650: дело о дате закрыто — число «Нужно сделать» меньше сразу
      void window.gimmiTasks?.load();
      if (el.isConnected) await openDealFlow(el.dataset.deal);
    })
  );
  gimmiCore.actions.on('deal-calendar', el =>
    gimmiCore.lazy('deal-date-v164.js', () => window.gimmiDealDate).then(m => m.calendar(seen.get(el.dataset.deal)), e => gimmiCore.report('deal_calendar', 'deal-screen', e))
  );
  gimmiCore.actions.on('deal-row', el => {
    const id = el.closest('#dealFlowPanel')?.dataset.deal, set = opened.get(id) || new Set();
    if (!id) return;
    opened.set(id, set);
    if (el.open) set.add(el.dataset.dealRow);
    else set.delete(el.dataset.dealRow);
    docs(el);
  });

  /* ---------- п. 482: отмена сделки ---------- */
  const WHY = {
    buyer: ['Продавец не отвечает', 'Не договорились о цене или дате', 'Нашёл в другом месте', 'Больше не нужно'],
    seller: s => [s?.service ? 'Не смогу выполнить работу' : 'Товар закончился', 'Покупатель не отвечает', 'Не договорились']
  };
  function cancel(id, revision) {
    const d = deals.find(x => x.id === id), s = seen.get(id), buyer = s ? s.is_buyer : d?.buyer_id === user?.id;
    const list = [...(buyer ? WHY.buyer : WHY.seller(s)), 'Другое'];
    modal({
      title: 'Отмена сделки',
      body: String(H`<form data-workspace-private id="dealCancelForm">
        <fieldset class="g-deal-reasons" data-choose="Выбери причину"><legend class="fieldlabel">Почему отменяешь? Причину увидит ${buyer ? 'продавец' : 'покупатель'}</legend>
          ${list.map(x => H`<label><input type="radio" name="why" value="${x}" required><span>${x}</span></label>`)}</fieldset>
        <label class="fieldlabel" for="dealCancelNote">Пара слов (по желанию)</label><textarea class="field" id="dealCancelNote" name="note" maxlength="400"></textarea>
        <p class="small muted">Отмена не возвращает деньги автоматически. После отмены продолжить сделку нельзя. Вторая сторона ещё 14 дней сможет открыть претензию, а если отменяет продавец — покупатель сможет оставить отзыв о несостоявшейся сделке.</p>
        <p role="alert" class="qa-error"></p>
        <div class="g-deal-ends"><button class="btn warn" type="submit">Отменить сделку</button><button class="btn ghost" type="button" data-action="deal-open" data-deal="${id}">Не отменять</button></div></form>`)
    });
    const form = $('dealCancelForm'), note = form.elements.note, label = form.querySelector('[for=dealCancelNote]');
    /* «Другое» без слов — не причина: поле становится обязательным. */
    form.addEventListener('change', () => {
      const other = new FormData(form).get('why') === 'Другое';
      note.required = other;
      note.minLength = other ? 5 : 0;
      label.textContent = other ? 'Напиши причину' : 'Пара слов (по желанию)';
      if (other) note.focus();
    });
    form.addEventListener('submit', event =>
      workspaceAction(event, async (actor, f) => {
        const data = new FormData(f), why = data.get('why'), text = String(data.get('note') || '').trim();
        const reason = why === 'Другое' ? text : text ? why + '. ' + text : why;
        let over = 'cancelled';
        try {
          await workspaceRpc('deal_step', gimmiCore.once(f, { deal_id: id, step: 'cancel', revision, reason })); // п. 525
        } catch (e) {
          if (e?.code !== '40001') throw e;
          const text = (await stale(e, id)).message, now = seen.get(id);
          if (![...OVER, 'received'].includes((over = now.stage))) {
            revision = Number(now.revision);
            throw Error(text + ' Если всё равно отменяешь — нажми ещё раз.');
          }
          toast(text); // отменять уже нечего: показываем сделку
        }
        if (user?.id === actor && f.isConnected) {
          if (d && over === 'cancelled') d.status = over;
          await openDealFlow(id);
        }
      })
    );
  }

  /* ---------- п. 481: «Проведи, чтобы завершить» ---------- */
  const SURE = {
    received: s => (s.service ? 'Работа принята?' : 'Товар у тебя?') + (ruled(s) ? ' По спору есть решение — завершай, когда оно выполнено.' : '') + ' Сделка завершится. Если нажал по ошибке, в течение часа её можно вернуть в работу.',
    settle: () => 'Вопрос решён? Твой спор закроется, сделка завершится.',
    complete: () => 'Сделка завершится, после этого можно оставить отзыв.'
  };
  const TAGS = ['Всё как в описании', 'Быстро', 'Вежливо', 'Честная цена'];
  /* run(шаг, номер этапа) делает сам шаг на сервере и возвращает новое состояние сделки; окно закрывается, только когда человек его закрыл. */
  async function finish(id, step, run) {
    /* Из «Моих дел» экран сделки ещё не открывали: берём её данные, чтобы человек видел, что именно завершает. */
    if (!panel(id)) await renew(id);
    let s = seen.get(id);
    const c = s.card || {};
    const d = document.createElement('dialog');
    d.className = 'g-ask g-deal-finish';
    d.setAttribute('aria-labelledby', 'dealFinishTitle');
    d.innerHTML = String(H`<div class="g-deal-thing">${pic(s, c)}${what(s, c, 'dealFinishTitle')}</div>
      <p class="small" data-finish-text>${SURE[step](s)}</p>
      <div class="g-slide"><span class="g-slide-fill"></span><span class="g-slide-label" aria-hidden="true">Проведи, чтобы завершить</span>
        <button type="button" class="g-slide-knob" aria-label="Завершить сделку: проведи вправо или нажми два раза">→</button></div>
      <p class="small muted" role="status" data-finish-note></p>
      <div class="g-ask-actions"><button type="button" class="btn ghost" data-finish="close">Не сейчас</button><button type="button" class="btn ghost" data-finish="case">Что-то не так</button></div>`);
    document.body.append(d);
    if (c.photo) queueRequestPhotos();
    const track = d.querySelector('.g-slide'), knob = d.querySelector('.g-slide-knob'), fill = d.querySelector('.g-slide-fill'), note = d.querySelector('[data-finish-note]');
    let drag = null, armed = 0, taps = 0, touched = 0, busy = false;
    const max = () => track.clientWidth - knob.offsetWidth - 8;
    const set = (x, back) => {
      track.classList.toggle('is-back', !!back && !still());
      knob.style.transform = `translateX(${x}px)`;
      fill.style.width = x + 56 + 'px';
    };
    async function commit() {
      if (busy || track.hidden) return; // сделку закрыли, пока круг вели
      busy = true;
      set(max(), true);
      track.classList.add('is-busy');
      knob.disabled = true;
      note.textContent = 'Завершаем…';
      try {
        let now;
        /* п. 645: пока окно открыто, вторая сторона сделала шаг. Её обычный шаг получению не мешает — повторяем один раз сами;
           спор, другая цена или отмена — показываем и ждём нового движения. */
        for (let again = false; !now; again = true)
          try {
            now = await run(step, Number(s.revision));
          } catch (e) {
            if (e?.code !== '40001') throw e;
            const was = s, next = await renew(id, true), text = moved(next);
            if (again || !easy(was, next)) throw Error(text + (track.hidden ? '' : ' Проверь и проведи ещё раз.'));
          }
        asking = null;
        if (!d.isConnected) return;
        if (now?.stage === 'completed' && now.is_buyer && step !== 'complete' && !reviews.some(r => r.deal_id === id)) rate();
        else d.close();
      } catch (e) {
        busy = false;
        track.classList.remove('is-busy');
        knob.disabled = false;
        set(0, true);
        note.textContent = workspaceError(e);
      }
    }
    /* Сделка изменилась под открытым окном: новые слова, цена и номер этапа; завершать больше нечего — остаётся «Закрыть». */
    const easy = (a, b) => {
      const did = (b.events || []).slice((a.events || []).length);
      return did.length > 0 && did.every(e => e.actor === 'seller' && ['ready', 'shipped', 'started', 'work_done'].includes(e.stage)) && !a.case === !b.case && (a.contact || '') === (b.contact || '') && a.card?.price === b.card?.price;
    };
    function moved(next) {
      const text = news(s, next), can = steps(next).map(a => a[0]).find(a => SURE[a]);
      s = next;
      d.querySelector('.g-deal-thing').innerHTML = String(H`${pic(s, s.card || {})}${what(s, s.card || {}, 'dealFinishTitle')}`);
      if (s.card?.photo) queueRequestPhotos();
      track.hidden = !can;
      d.querySelector('[data-finish="plain"]')?.remove();
      d.querySelector('[data-finish="close"]').textContent = can ? 'Не сейчас' : 'Закрыть';
      if (can) step = can;
      d.querySelector('[data-finish-text]').textContent = can ? SURE[step](s) : '';
      return text;
    }
    asking = (next, of) => { if (of === id && !busy) note.textContent = moved(next); };
    /* Нажатие без движения: круг качается и показывает, куда вести; после двух таких нажатий — обычная кнопка. */
    function nudge() {
      taps++;
      note.textContent = 'Потяни круг вправо до конца.';
      if (!still()) {
        track.classList.remove('is-nudge');
        void track.offsetWidth;
        track.classList.add('is-nudge');
      }
      if (taps === 2 && !d.querySelector('[data-finish="plain"]'))
        track.insertAdjacentHTML('afterend', '<button type="button" class="btn ghost block" data-finish="plain">Завершить без жеста</button>');
    }
    knob.addEventListener('pointerdown', e => {
      if (busy || !e.isPrimary) return;
      drag = { id: e.pointerId, x: e.clientX, moved: false };
      try {
        knob.setPointerCapture(e.pointerId);
      } catch {
        /* ignore: захват указателя недоступен — круг ведётся, пока палец над ним */
      }
      track.classList.remove('is-back', 'is-nudge');
    });
    knob.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const x = Math.max(0, Math.min(max(), e.clientX - drag.x));
      if (x > 4) drag.moved = true;
      drag.at = x;
      set(x, false);
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moved, at = 0 } = drag;
      drag = null;
      touched = Date.now();
      if (e.type === 'pointerup' && at >= max() * 0.92) return void commit();
      set(0, true); // отпустил раньше — круг пружинит назад, в базе ничего не меняется
      if (e.type === 'pointerup' && !moved) nudge();
    };
    /* Нажали мимо круга (он качается) — та же подсказка. */
    track.addEventListener('click', e => {
      if (e.target !== knob && !busy) nudge();
    });
    knob.addEventListener('pointerup', end);
    knob.addEventListener('pointercancel', end);
    /* Клавиатура и программы чтения с экрана: нажатие без касания. Первое — предупреждение, второе — завершение. */
    knob.addEventListener('click', e => {
      if (busy || (e.detail && Date.now() - touched < 700)) return; // нажатие сразу после касания — хвост жеста, а не клавиша
      if (armed && Date.now() - armed < 8000) return void commit();
      armed = Date.now();
      note.textContent = 'Нажми ещё раз — сделка завершится.';
    });
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-finish]');
      if (!b) return;
      if (b.dataset.finish === 'plain') {
        if (b.dataset.sure) return void commit();
        b.dataset.sure = '1';
        b.textContent = 'Точно завершить? Нажми ещё раз';
        return;
      }
      d.close();
      if (b.dataset.finish === 'case') openDealProtection(id);
    });
    /* Сделка завершена — то же окно просит оценку: звёзды, готовые метки, пара слов. «Позже» закрывает. */
    function rate() {
      d.innerHTML = String(H`<form data-review-v158><h3 id="dealFinishTitle">Сделка завершена. Как всё прошло?</h3>
        <fieldset class="fieldset review-stars-v158"><legend class="fieldlabel">Оценка продавцу — от 1 до 5 звёзд</legend><div class="stars-v158">${[1, 2, 3, 4, 5].map(
          n => H`<label><input type="radio" name="rating" value="${n}" required><span aria-hidden="true">★</span><span class="sr-only">${n} из 5</span></label>`)}</div></fieldset>
        <div class="g-deal-tags">${TAGS.map(t => H`<button type="button" class="chip" aria-pressed="false" data-finish-tag>${t}</button>`)}</div>
        <textarea class="field" name="comment" maxlength="900" aria-label="Комментарий" placeholder="Пара слов (по желанию)"></textarea>
        <p role="alert" class="qa-error"></p>
        <div class="g-ask-actions"><button class="btn" type="submit" disabled>Опубликовать отзыв</button><button type="button" class="btn ghost" data-finish="close">Позже</button></div></form>`);
      const form = d.querySelector('form');
      form.addEventListener('click', e => {
        const tag = e.target.closest('[data-finish-tag]');
        if (tag) tag.setAttribute('aria-pressed', String(tag.getAttribute('aria-pressed') !== 'true'));
      });
      form.addEventListener('submit', event =>
        workspaceAction(event, async actor => {
          const f = new FormData(form), tags = [...form.querySelectorAll('[data-finish-tag][aria-pressed=true]')].map(t => t.textContent);
          const comment = [...tags, String(f.get('comment') || '').trim()].filter(Boolean).join('. ');
          await gimmiCore.rpc('hochu_review_seller_v8', { p_deal_id: id, p_rating: Number(f.get('rating')), p_comment: comment }, { retry: 0, module: 'deal-screen' });
          if (user?.id !== actor) return;
          d.close();
          toast('Спасибо за отзыв!');
          await refreshAll();
          if (user?.id === actor && $('dealFlowPanel')?.dataset.deal === id) openDealFlow(id);
        })
      );
      d.querySelector('input[name=rating]')?.focus();
    }
    d.showModal();
    return new Promise(done => d.addEventListener('close', () => { d.remove(); done(); }, { once: true })).finally(() => (asking = null));
  }

  /* п. 492: кто и за какую вещь — тем же блоком, что в сделке. Нет данных сделки на экране — пусто. */
  const head = id => {
    const s = seen.get(id);
    return s ? String(H`<div class="g-deal-thing">${pic(s, s.card || {})}${what(s, s.card || {})}</div>`) : '';
  };

  function review(id){
   const d=deals.find(x=>x.id===id);if(!d||d.buyer_id!==user?.id||!['completed','cancelled'].includes(d.status))return;const off=d.status==='cancelled';/* 164.3.79 (п. 289): отзыв о сделке, которая не состоялась */
   modal({title:off?'Сделка не состоялась':'⭐ Отзыв о продавце',body:`<form data-on-submit="submitReview(event,'${id}')" data-review-v158 ${off?'data-review-impact-pending="1"':''} data-opened="${Date.now()}">${off?'<p class="small muted">Отзыв появится в профиле продавца с пометкой «Сделка не состоялась». Продавец сможет один раз ответить. <span data-review-impact>Уточняем, повлияет ли отзыв на среднюю оценку…</span></p>':''}<fieldset class="fieldset review-stars-v158"><legend class="fieldlabel">Оценка — выбери от 1 до 5 звёзд</legend><div class="stars-v158">${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" value="${n}" required><span aria-hidden="true">★</span><span class="sr-only">${n} из 5</span></label>`).join('')}</div></fieldset><div class="fieldset"><label class="fieldlabel" for="reviewComment">${off?'Что пошло не так':'Комментарий (необязательно)'}</label><textarea class="field" id="reviewComment" name="comment" ${off?'required minlength="10" ':''}maxlength="1000" placeholder="${off?'Например: продавец отказался, когда я уже выехал за товаром':'Как прошла сделка?'}"></textarea></div><button class="btn block" type="submit" disabled>Опубликовать отзыв</button></form>`});
   if(off){
    const node=$('modal').querySelector('[data-review-impact]'),stamp=accountStampV29();
    workspaceRpc('deal_get',{deal_id:id}).then(s=>{
     if(!node?.isConnected||!accountCurrentV29(stamp))return;
     node.textContent=s.late_cancel===true&&s.review_counts===true?'Продавец отменил сделку после отправки, поэтому оценка войдёт в среднюю.':s.late_cancel===false?'Среднюю оценку он не меняет.':s.late_cancel===true?'Продавец отменил сделку после отправки. Отзыв учитывается по правилам проверки оценок.':'Не удалось уточнить влияние отзыва на среднюю оценку. Открой форму ещё раз.';
     if(typeof s.late_cancel==='boolean'&&typeof s.review_counts==='boolean'){const form=node.closest('form');delete form.dataset.reviewImpactPending;form.querySelector('[type=submit]').disabled=!form.querySelector('[name=rating]:checked')}
    }).catch(e=>{gimmiCore.report('review-impact','review',e);if(node?.isConnected&&accountCurrentV29(stamp))node.textContent='Не удалось уточнить влияние отзыва на среднюю оценку. Открой форму ещё раз.'});
   }
  }

  window.gimmiDealScreen = { markup, after, cancel, finish, steps, head, reread, stale, askWay, review };
})();
