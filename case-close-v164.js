// ГИММИ (новый аудит, п. 578): стороны закрывают спор сами — «Отозвать спор», «Мы договорились», «Открыть спор снова».
// Подгружается только при открытии «Спор по сделке» (gimmiCore.lazy), в стартовый объём не входит.
(() => {
  const H = gimmiCore.html;
  gimmiCore.style(
    'case-close-v164',
    `.g-case-close{display:grid;gap:8px;margin:12px 0 0}
    .g-case-close p{margin:0}
    .g-case-close__row{display:flex;flex-wrap:wrap;gap:8px}`,
    'components'
  );
  const reopen = () => openDealProtection(state.deal);
  const state = { deal: '' };

  /* Аудит 116, п. 659: покупатель, открывший спор, может завершить сделку сразу — спор закроется вместе с ней. Говорим это только там, где
     сервер это разрешает (тот же список шагов, что на экране сделки); кнопка открывает прежнее окно «Проведи, чтобы завершить». */
  async function settle(card, note, id) {
    try {
      const [s, m] = await Promise.all([workspaceRpc('deal_get', { deal_id: id }), gimmiCore.lazy('deal-screen-v164.js', () => window.gimmiDealScreen)]);
      const step = m.steps(s).find(a => a[0] === 'settle');
      if (!step || !card.isConnected) return;
      if (note) note.textContent = 'Вопрос решён? Заверши сделку — спор закроется вместе с ней. Отменить сделку можно после закрытия спора.';
      card.querySelector('[data-case-close]').insertAdjacentHTML('beforebegin', String(H`<button type="button" class="btn block" data-action="case-settle" data-deal="${id}" data-rev="${s.revision}">${step[1]}</button>`));
    } catch (e) {
      gimmiCore.report('case-settle', 'case-close-v164', e); // без кнопки здесь: на экране сделки она есть
    }
  }
  gimmiCore.actions.on('case-settle', async el => {
    const id = el.dataset.deal;
    await updateDealFlow(id, 'settle', Number(el.dataset.rev), el);
    if (el.isConnected && deals.find(d => d.id === id)?.status === 'completed') openDealFlow(id);
  });

  // Рисует кнопки в открытом окне спора: v — то, что вернул growthView (host, data), id — номер сделки.
  window.gimmiCaseCloseV164 = function (v, id) {
    const c = v?.data?.case,
      host = v?.host;
    if (!c || !c.party || !host?.isConnected || host.querySelector('[data-case-close]')) return;
    state.deal = id;
    const card = host.querySelector('article.card');
    if (!card) return;
    const note = card.querySelector('[data-case-note]');
    if (c.status === 'open') {
      // Спор продавца не мешает покупателю завершить сделку и поставить оценку.
      const own = c.mine && c.opened_role === 'buyer' && v.data.deal_status === 'selected';
      if (note && v.data.deal_status === 'selected')
        note.textContent = own
          ? 'Отменить сделку можно после закрытия спора.'
          : c.opened_role === 'seller'
            ? c.mine
              ? 'Пока спор открыт, отменить сделку нельзя. Покупатель может завершить её и поставить оценку.'
              : 'Спор открыл продавец. Завершить сделку и поставить оценку ты можешь как обычно; отменить — после закрытия спора.'
            : 'Пока спор открыт, завершить или отменить сделку нельзя.';
      const hint = c.other_agreed
        ? 'Вторая сторона уже нажала «Мы договорились». Нажми и ты — спор закроется.'
        : c.i_agreed
          ? 'Ждём вторую сторону: спор закроется, когда она тоже нажмёт «Мы договорились».'
          : (own ? 'Сделка продолжается, а спорить больше не о чем?' : 'Вопрос решён?') + ' Спор закроется, когда «Мы договорились» нажмут обе стороны.';
      const agree = H`<button type="button" class="btn" data-action="case-agree" data-id="${c.id}" data-agree="${c.i_agreed ? '' : '1'}">${
        c.i_agreed ? 'Отменить «Мы договорились»' : 'Мы договорились'
      }</button>`;
      const withdraw = c.mine ? H`<button type="button" class="btn ghost" data-action="case-withdraw" data-id="${c.id}">Отозвать спор</button>` : '';
      card.insertAdjacentHTML(
        'beforeend',
        String(H`<div class="g-case-close" data-case-close><p class="small muted">${hint}</p><div class="g-case-close__row">${agree}${withdraw}</div></div>`)
      );
      if (own) void settle(card, note, id);
      return;
    }
    // Отозванный спор модератор не рассматривал — заголовок говорит об этом прямо.
    const head = card.querySelector('b');
    if (c.decision === 'withdrawn' && head) head.textContent = 'Спор отозван';
    if (c.can_reopen) {
      const how = c.decision === 'withdrawn' ? 'Спор отозван.' : 'Вы договорились, спор закрыт.';
      const again = H`<button type="button" class="btn ghost" data-action="case-reopen">Открыть спор снова</button>`;
      card.insertAdjacentHTML(
        'beforeend',
        String(H`<div class="g-case-close" data-case-close><p class="small muted">${how} Если договорённость не выполнена, его можно открыть снова.</p>${again}</div>`)
      );
    }
  };

  gimmiCore.actions.on('case-agree', el =>
    workspaceBusy(el, async actor => {
      await growthRpc('case_agree', { case_id: el.dataset.id, agree: !!el.dataset.agree });
      if (user?.id === actor) reopen();
    })
  );
  gimmiCore.actions.on('case-withdraw', async el => {
    const text = await gimmiCore.ask({
      title: 'Отозвать спор?',
      text: 'Спор закроется без решения модератора. Доказательства и переписка сохранятся. Можно коротко написать, почему.',
      multiline: true,
      ok: 'Отозвать спор',
      cancel: 'Не отзывать'
    });
    if (text === null) return;
    return workspaceBusy(el, async actor => {
      await growthRpc('case_withdraw', { case_id: el.dataset.id, body: text.trim() });
      if (user?.id === actor) {
        toast('Спор отозван');
        reopen();
      }
    });
  });
  gimmiCore.actions.on('case-reopen', async el => {
    const text = await gimmiCore.ask({
      title: 'Открыть спор снова',
      text: 'Напиши, что пошло не так после закрытия спора (от 10 знаков). Вторая сторона получит уведомление.',
      multiline: true,
      ok: 'Открыть спор',
      cancel: 'Отмена'
    });
    if (text === null) return;
    if (text.trim().length < 10) return toast('Опиши проблему — хотя бы 10 знаков');
    return workspaceBusy(el, async actor => {
      await growthRpc('case_open', { deal_id: state.deal, reason: text.trim() });
      if (user?.id === actor) reopen();
    });
  });
})();
