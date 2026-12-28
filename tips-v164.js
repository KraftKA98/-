/* ГИММИ 164 (новый аудит, п. 510): «Знаю, где купить» — подсказать по чужому желанию может любой вошедший, не только продавец.
   Файл загружается по требованию, когда открыта страница желания (подписчик request:shown — в fixes-v158.js).
   • Чужое открытое желание: кнопка «Знаю, где купить» над «Предложениями продавцов». Окно: что и где, по желанию цена.
     Одна подсказка от человека на желание, без ссылок, телефонов и почты (проверяет сервер и отвечает словами).
   • Своё желание: блок «Люди подсказали» с ответами «Помогло, спасибо», «Не то» и «Пожаловаться на подсказку»
     (просто «Пожаловаться» экран желания уносит под «Ещё действия» — core-v72.js).
   • Подсказку видят автор желания и тот, кто её написал; гостю — только кнопка, которая ведёт ко входу.
   Сервер — public.gimmi_tips (list, add, mark, report, remove). */
(() => {
  'use strict';
  if (window.gimmiTips) return;
  const core = window.gimmiCore, H = core.html;
  core.style(
    'tips-v164',
    '.g-tips{margin:var(--g-space-5,20px) 0}.g-tips h2{margin:0 0 var(--g-space-2,8px)}.g-tips>.small{margin:var(--g-space-2,8px) 0 0}' +
      '.g-tip{margin:0 0 var(--g-space-3,12px);padding:var(--g-space-3,12px) var(--g-space-4,16px);border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}' +
      '.g-tip p{margin:0 0 var(--g-space-1,4px);overflow-wrap:anywhere}.g-tip-text{font-size:var(--fs-16)}' +
      '.g-tip-acts{display:flex;flex-wrap:wrap;align-items:center;gap:var(--g-space-2,8px);margin-top:var(--g-space-2,8px)}' +
      '.g-tip-form label{display:block;margin:0 0 var(--g-space-3,12px);font-weight:600}.g-tip-form .field{margin:var(--g-space-1,4px) 0 0}.g-tip-form textarea{min-height:96px;resize:vertical}' +
      '.g-tip-form [role=alert]{margin:0 0 var(--g-space-3,12px);color:var(--g-danger)}',
    'screens'
  );
  async function rpc(action, data) {
    const { data: out, error } = await db.rpc('gimmi_tips', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  const VERDICT = { helped: 'помогло', wrong: 'не то' };
  let shown = ''; // желание, для которого блок нарисован последним: ответ сервера для другого желания не рисуем

  function card(tip, mine) {
    const price = tip.price ? H`<p class="small">Примерная цена: ${core.rub(tip.price, { space: true })}</p>` : '';
    if (!mine)
      return H`<article class="g-tip" data-tip="${tip.id}"><p class="small muted">Твоя подсказка · ${core.ago(tip.created_at)}</p><p class="g-tip-text">${tip.body}</p>${price}
        <p class="small muted">${tip.verdict === 'helped' ? 'Автор желания ответил: помогло, спасибо.' : tip.verdict === 'wrong' ? 'Автор желания ответил: не то.' : 'Автор желания получил уведомление. Ответит — увидишь здесь.'}</p>
        <div class="g-tip-acts"><button type="button" class="mini-link" data-action="tip-remove" data-id="${tip.id}">Удалить подсказку</button></div></article>`;
    return H`<article class="g-tip" data-tip="${tip.id}"><p class="small muted">${tip.name} · ${core.ago(tip.created_at)}</p><p class="g-tip-text">${tip.body}</p>${price}
      ${tip.verdict ? H`<p class="small muted">Ты ответил: ${VERDICT[tip.verdict]}.</p>` : ''}
      <div class="g-tip-acts">${tip.verdict === 'helped' ? '' : H`<button type="button" class="btn ghost" data-action="tip-mark" data-id="${tip.id}" data-verdict="helped">Помогло, спасибо</button>`}${tip.verdict
        ? '' : H`<button type="button" class="btn ghost" data-action="tip-mark" data-id="${tip.id}" data-verdict="wrong">Не то</button>`}<button type="button" class="mini-link" data-action="tip-report" data-id="${tip.id}">Пожаловаться на подсказку</button></div></article>`;
  }
  const ASK = id => H`<button type="button" class="btn ghost block" data-action="tip-open" data-id="${id}">Знаю, где купить</button>
    <p class="small muted">Не продаёшь сам, но знаешь магазин или мастера? Подскажи автору желания.</p>`;

  function place(id, inner) {
    const box = document.getElementById('modal'), before = box?.querySelector('.wish-offers-v132');
    box?.querySelector('[data-tips]')?.remove();
    if (!before || !inner) return;
    const section = document.createElement('section');
    section.className = 'g-tips';
    section.dataset.tips = id;
    section.innerHTML = String(inner);
    before.before(section);
  }
  async function show({ id, request } = {}) {
    const wish = request || (typeof requests !== 'undefined' && requests.find(r => r.id === id));
    shown = id || '';
    if (!wish || !id) return place('', '');
    const mine = !!user && wish.buyer_id === user.id,
      open = wish.status === 'open' && !wish.is_hidden && requestIsCurrent(wish);
    if (!user) return place(id, open ? ASK(id) : ''); // гость: кнопка ведёт ко входу
    const actor = user.id;
    let data;
    try {
      data = await rpc('list', { request_id: id });
    } catch (error) {
      core.report('tips-list', 'tips-v164', error);
      return;
    }
    if (shown !== id || user?.id !== actor) return;
    const items = data?.items || [];
    if (mine) return place(id, items.length ? H`<h2>Люди подсказали</h2>${items.map(t => card(t, true))}<p class="small muted">Подсказки видишь только ты. Это не предложения продавцов: человек просто знает, где такое есть.</p>` : '');
    place(id, items.length ? H`<h2>Знаю, где купить</h2>${items.map(t => card(t, false))}` : data?.can_add ? ASK(id) : '');
  }
  const again = () => shown && show({ id: shown });

  /* Окно «Знаю, где купить»: поверх страницы желания, она остаётся на месте. */
  function form(id) {
    const d = document.createElement('dialog');
    d.className = 'g-ask g-tip-form';
    d.setAttribute('aria-labelledby', 'tipTitleV164');
    d.innerHTML = String(H`<form method="dialog"><h3 id="tipTitleV164">Знаю, где купить</h3>
      <label>Что и где продаётся<textarea class="field" name="body" rows="3" maxlength="300" placeholder="Например: мастерская на Малышева, 51, чинят молнии при тебе"></textarea></label>
      <label>Примерная цена, ₽ (если знаешь)<input class="field" name="price" inputmode="numeric" maxlength="10"></label>
      <p class="small muted">Без ссылок, телефонов и почты — только название места и улица. Подсказку увидит автор желания.</p>
      <p class="small" role="alert" hidden></p>
      <div class="g-ask-actions"><button type="button" class="btn g-btn--primary" data-tip-send>Отправить подсказку</button><button class="btn ghost" value="cancel" formnovalidate>Отмена</button></div></form>`);
    const note = d.querySelector('[role=alert]'), send = d.querySelector('[data-tip-send]'), fields = d.querySelector('form').elements;
    const say = text => { note.textContent = text; note.hidden = !text; };
    send.addEventListener('click', async () => {
      const body = fields.body.value.trim(), price = fields.price.value.replace(/[\s₽]/g, '').replace(',', '.');
      if (body.length < 10) { say('Напиши чуть подробнее: что и где продаётся.'); return fields.body.focus(); }
      if (price && !(Number(price) > 0)) { say('Цена — число больше нуля. Или оставь поле пустым.'); return fields.price.focus(); }
      send.disabled = true;
      send.setAttribute('aria-busy', 'true'); // пока подсказка уходит, «Назад» окно не закрывает
      say('');
      try {
        await rpc('add', { request_id: id, body, price: price || null });
        d.close();
        toast('Спасибо! Автор желания получил подсказку');
        void again();
      } catch (error) {
        core.report('tips-add', 'tips-v164', error);
        say(core.humanError(error));
        send.disabled = false;
        send.removeAttribute('aria-busy');
      }
    });
    d.addEventListener('close', () => d.remove(), { once: true });
    document.body.append(d);
    d.showModal();
    fields.body.focus();
  }
  core.actions.on('tip-open', button => { if (requireAuth()) form(button.dataset.id); });
  async function act(button, action, data, done) {
    button.disabled = true;
    try {
      const res = await rpc(action, data);
      /* п. 706: дневной предел жалоб исчерпан — подсказка всё равно скрыта, но жалоба не ушла: говорим честно. */
      if (done) toast(res?.sent === false ? 'Подсказка скрыта. Жалоба не ушла: на сегодня жалоб достаточно' : done);
      await again();
    } catch (error) {
      core.report('tips-' + action, 'tips-v164', error);
      toast(core.humanError(error));
      button.disabled = false;
    }
  }
  core.actions.on('tip-mark', button =>
    void act(button, 'mark', { id: button.dataset.id, verdict: button.dataset.verdict }, button.dataset.verdict === 'helped' ? 'Передали спасибо тому, кто подсказал' : ''));
  core.actions.on('tip-report', async button => {
    if (await core.ask({ title: 'Пожаловаться на подсказку?', text: 'Подсказка исчезнет, а модератор проверит её автора.', ok: 'Пожаловаться', input: false, danger: true }))
      void act(button, 'report', { id: button.dataset.id }, 'Жалоба отправлена модератору');
  });
  core.actions.on('tip-remove', async button => {
    if (await core.ask({ title: 'Удалить подсказку?', text: 'Автор желания больше её не увидит.', ok: 'Удалить', input: false, danger: true }))
      void act(button, 'remove', { id: button.dataset.id }, 'Подсказка удалена');
  });
  window.gimmiTips = { show };
})();
