/* ГИММИ 164 (новый аудит, п. 520): желание «Беру постоянно» — после выбора продавца такое же желание публикуется снова.
   Файл по требованию: автору его загружает standing-entry-v164.js (код кабинета), остальным — подписчик в fixes-v158.js,
   и только для желания с меткой. Правила сделки прежние: одно желание — одна сделка; повтор — новое желание с теми же
   названием, описанием, категорией, городом, бюджетом и количеством (как готовое «Повторить желание»).
   • Форма нового желания: галочка «Беру постоянно» на шаге «Условия».
   • Страница своего желания: включить или выключить, раз в 30 дней — «Ещё беру».
   • Чужое желание с меткой: строка «Берёт постоянно» и число покупок.
   Сервер — public.gimmi_standing (state, set, confirm, renew); метки карточек — public.gimmi_standing_marks. */
(() => {
  'use strict';
  if (window.gimmiStanding) return;
  const core = window.gimmiCore, H = core.html;
  core.style(
    'standing-v164',
    '.g-standing{margin:var(--g-space-3,12px) 0;padding:var(--g-space-3,12px) var(--g-space-4,16px);border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}' +
      '.g-standing p{margin:0 0 var(--g-space-2,8px)}.g-standing>:last-child{margin-bottom:0}.g-standing-acts{display:flex;flex-wrap:wrap;align-items:center;gap:var(--g-space-2,8px) var(--g-space-4,16px)}' +
      '.g-standing-check{display:flex;gap:var(--g-space-2,8px);align-items:flex-start;margin:var(--g-space-3,12px) 0;min-height:44px}.g-standing-check input{flex:none;width:22px;height:22px;margin:2px 0 0}',
    'screens'
  );
  async function rpc(action, data = {}) {
    const { data: out, error } = await db.rpc('gimmi_standing', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  const times = n => core.plural(n, 'покупка', 'покупки', 'покупок');
  let shown = '';

  function place(id, inner) {
    const box = document.getElementById('modal'), near = box?.querySelector('.request-price-v49');
    box?.querySelector('[data-standing-box]')?.remove();
    if (!near || !inner) return;
    const section = document.createElement('section');
    section.className = 'g-standing';
    section.dataset.standingBox = id;
    section.innerHTML = String(inner);
    near.after(section);
  }
  const say = (error, where) => { core.report('standing-' + where, 'standing-v164', error); toast(core.humanError(error)); };

  /* n — число покупок из меток карточек (для чужого желания); своё желание спрашивает состояние у сервера. */
  async function show({ id, request } = {}, n) {
    shown = id || '';
    if (!id || !request) return;
    if (!user || request.buyer_id !== user.id)
      return place(id, n == null ? '' : H`<p><span class="chip">Берёт постоянно</span></p><p class="small muted">${n ? 'Уже ' + times(n) + '. ' : ''}Покупатель берёт такое не один раз: после покупки желание появится в каталоге снова.</p>`);
    const actor = user.id;
    let s;
    try {
      s = await rpc('state', { request_id: id });
    } catch (error) {
      return core.report('standing-state', 'standing-v164', error);
    }
    if (shown !== id || user?.id !== actor || s.off) return;
    if (!s.open) {
      if (!s.on) return place(id, '');
      if (!s.next) return void renew(); // продавец выбран, а повтор не сделан (страница была закрыта) — делаем сейчас
      return place(id, H`<p class="small">Ты берёшь постоянно: такое же желание уже снова в каталоге.</p><button type="button" class="btn ghost" data-action="standing-open" data-id="${s.next}">Открыть новое желание</button>`);
    }
    if (!s.on)
      return place(id, H`<p class="small muted">Покупаешь такое всегда? После покупки сайт сам опубликует такое же желание снова.</p>
        <button type="button" class="btn ghost" data-action="standing-set" data-id="${id}" data-on="1">Беру постоянно</button>`);
    place(id, H`<p><span class="chip">Беру постоянно</span></p>
      <p class="small">${s.bought ? 'Уже ' + times(s.bought) + '. ' : ''}После выбора продавца такое же желание появится в каталоге снова.</p>
      ${s.stale ? H`<p class="small">Прошло больше 30 дней. Подтверди, что ещё берёшь: без этого метки на карточке нет и желание не повторится.</p>` : ''}
      <div class="g-standing-acts">${s.stale ? H`<button type="button" class="btn" data-action="standing-confirm" data-id="${id}">Ещё беру</button>` : ''}<button type="button" class="mini-link" data-action="standing-set" data-id="${id}" data-on="">Выключить «Беру постоянно»</button></div>`);
  }
  const again = () => { core.hooks.run('standing:changed'); const r = shown && requests.find(x => x.id === shown); if (r) void show({ id: shown, request: r }); };

  /* После выбора продавца: такое же желание — снова в каталоге. */
  async function renew() {
    try {
      const out = await rpc('renew');
      if (out.made?.length) {
        toast('Ты берёшь постоянно: такое же желание снова в каталоге');
        core.hooks.run('standing:changed');
        await refreshAll();
        again();
      } else if (out.skipped?.length) toast('Желание не повторено: ' + out.skipped[0].why);
    } catch (error) { say(error, 'renew'); }
  }

  /* Форма нового желания: галочка перед согласием и кнопкой «Опубликовать желание»; мастер публикации (publication-v59.js)
     относит её к шагу «Условия» — рядом с бюджетом и городом. */
  let want = false;
  function form({ host, state } = {}) {
    const f = host?.closest('form'), submit = f?.querySelector('button[type=submit]');
    if (!f || !submit || state?.editing || f.querySelector('[data-standing-check]')) return;
    want = false;
    const label = document.createElement('label');
    label.className = 'g-standing-check';
    label.dataset.standingCheck = '';
    label.innerHTML = '<input type="checkbox"><span><b>Беру постоянно</b><br><span class="small muted">После покупки сайт сам опубликует такое же желание снова. Для проверенных магазинов и людей с подтверждённым телефоном, не больше трёх желаний.</span></span>';
    label.firstChild.addEventListener('change', event => { want = event.target.checked; });
    (submit.previousElementSibling || submit).before(label);
  }
  async function published({ id } = {}) {
    if (!want || !id) return;
    want = false;
    try {
      await rpc('set', { request_id: id, on: true });
      toast('«Беру постоянно» включено');
      again();
    } catch (error) { say(error, 'set'); }
  }

  core.actions.on('standing-open', button => showRequest(button.dataset.id));
  core.actions.on('standing-set', async button => {
    button.disabled = true;
    try {
      await rpc('set', { request_id: button.dataset.id, on: !!button.dataset.on });
      toast(button.dataset.on ? '«Беру постоянно» включено' : '«Беру постоянно» выключено');
      again();
    } catch (error) { say(error, 'set'); button.disabled = false; }
  });
  core.actions.on('standing-confirm', async button => {
    button.disabled = true;
    try {
      await rpc('confirm', { request_id: button.dataset.id });
      toast('Спасибо! Желание остаётся в каталоге с меткой «Берёт постоянно»');
      again();
    } catch (error) { say(error, 'confirm'); button.disabled = false; }
  });
  window.gimmiStanding = { show, renew, form, published };
})();
