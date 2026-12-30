/* ГИММИ, аудит 997 — добровольный день решения. Модуль по требованию, без выбора продавца и нового сбора статистики. */
(() => {
  'use strict';
  if (window.gimmiDecisionDay) return;
  const C = gimmiCore, H = C.html;
  const modal = document.getElementById('modal');
  const here = () => modal?.closest('.show') && modal.querySelector('#requestOffers');
  C.style('decision-day-v164', '.g-decision-day{padding:var(--g-space-3,12px);margin:var(--g-space-3,12px) 0;border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}.g-decision-day p{margin:0 0 var(--g-space-2,8px)}.g-decision-day p:last-child{margin:0}.g-decision-actions{display:flex;flex-wrap:wrap;gap:8px}.g-decision-actions .btn{min-height:44px;white-space:normal;max-width:100%}', 'screens');
  let stamp = 0, pending = null;
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  async function rpc(action, data) {
    const { data: answer, error } = await db.rpc('gimmi_decision', { p_action: action, p_data: data });
    if (error) throw error;
    return answer;
  }
  const date = (value, z) => new Intl.DateTimeFormat('ru-RU', { timeZone:z, weekday:'long', day:'numeric', month:'long', hour:'2-digit', minute:'2-digit', timeZoneName:'short' }).format(new Date(value));
  const labels = { today:'Сегодня вечером', tomorrow:'Завтра', weekend:'В выходные' };
  function action(act,id,rev,label,choice='') {
    return H`<button class="btn ghost" type="button" data-action="decision-day" data-op="${act}" data-id="${id}" data-revision="${rev}" data-choice="${choice}">${label}</button>`;
  }
  function render(host,id,s) {
    const current = modal.querySelector('[data-decision-day]');
    if (!s?.available || (s.mine && !s.revision && !s.choices?.length)) { current?.remove(); return; }
    let content;
    if (!s.mine) content = H`<p class="small"><b>Покупатель планирует выбрать до ${date(s.due_at,s.zone)}</b></p><p class="small muted">Это ориентир, не бронь продавца.</p>`;
    else if (!s.revision) content = H`<p><b>Когда выберешь?</b></p><p class="small muted">Необязательно. Выбирая дату, ты соглашаешься показать продавцам плановый срок и получить одно напоминание со сравнением предложений.</p><div class="g-decision-actions">${s.choices.map(x=>action('set',id,0,labels[x.choice],x.choice))}</div>`;
    else if (!s.active) content = H`<p class="small muted">Пока не решил. Выбери продавца, когда будешь готов.</p>`;
    else content = H`<p><b>${s.past ? 'День решения наступил' : 'Плановый день решения'}: ${date(s.due_at,s.zone)}</b></p><p class="small muted">Переносов осталось: ${2-s.moves}. Продавец автоматически не выбирается.</p><div class="g-decision-actions">${s.can_move ? action('move',id,s.revision,'Перенести на день') : ''}${action('undecided',id,s.revision,'Пока не решил')}</div>`;
    const section = document.createElement('section');
    section.className = 'g-decision-day'; section.dataset.decisionDay = id; section.setAttribute('aria-label','День решения');
    section.innerHTML = String(content);
    // При обычном обновлении той же даты не заменяем кнопки и не сбрасываем фокус.
    if (current?.dataset.decisionDay===id && current.innerHTML===section.innerHTML) return;
    const selected = current?.contains(document.activeElement) && document.activeElement?.dataset.op;
    if (current) current.replaceWith(section);
    else if (s.mine) (host.closest('.wish-offers-v132') || host.parentElement).append(section);
    else (host.closest('.wish-offers-v132') || host).before(section);
    if (selected) (section.querySelector(`[data-op="${selected}"]`) || section.querySelector('button'))?.focus();
  }
  async function show({ id } = {}) {
    const host = here(), actor = user?.id;
    if (!actor || !id || host?.dataset.requestId!==id || pending) return;
    const ticket = ++stamp;
    try {
      const s = await rpc('state', { request_id:id,zone:zone() });
      if (ticket===stamp && user?.id===actor && here()===host) render(host,id,s);
    } catch (error) {
      C.report('decision-state', 'decision-day-v164', error);
      if (ticket===stamp && here()===host) modal.querySelector('[data-decision-day]')?.remove();
    }
  }
  C.hooks.on('refresh:done', () => { const id=here()?.dataset.requestId; if(id) void show({id}); });
  for (const hook of ['modal:closed','navigate:before','auth:leave']) C.hooks.on(hook, () => { ++stamp; });
  C.actions.on('decision-day', async button => {
    if (pending) return;
    const host=here(), {id,op,choice,revision}=button.dataset, actor=user?.id;
    if (!actor || host?.dataset.requestId!==id) return;
    const section=button.closest('[data-decision-day]'), job={}; pending=job; ++stamp;
    section.querySelectorAll('button').forEach(b=>b.disabled=true);
    try {
      const s=await rpc(op,{request_id:id,revision:Number(revision),choice,zone:zone()});
      if (user?.id===actor && here()===host) { render(host,id,s); toast('День решения обновлён'); }
    } catch (error) {
      C.report('decision-write','decision-day-v164',error);
      if (user?.id===actor && here()===host) toast(C.humanError(error));
    } finally {
      if (pending===job) pending=null;
      if (section.isConnected) section.querySelectorAll('button').forEach(b=>b.disabled=false);
      const open=here()?.dataset.requestId;
      if (open && user?.id===actor) void show({id:open});
    }
  });
  window.gimmiDecisionDay={show};
})();
