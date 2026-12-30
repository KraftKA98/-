/* П. 932. Пауза продавца: дата, состояние сделок и возврат. Окно загружается по требованию. */
(() => {
  const C = gimmiCore, safe = C.esc;
  C.style('seller-absence-badge-v164', `[data-seller-absence-mark].seller-absence-mark-v164{display:block;max-width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere;margin:4px 0;color:var(--g-ink)}
.g-room-colb>[data-seller-absence-mark]{font-weight:400;text-decoration:none}`, 'screens');
  const rpc = (action, data = {}) => C.rpc('gimmi_seller_absence', { p_action: action, p_data: data });
  const date = s => gimmiCore.day(s + 'T12:00:00');
  const phrase = a => a.manager_name ? 'Ответит менеджер: ' + a.manager_name : 'Ответит ' + date(a.return_on);
  const own = () => user?.id;
  const report = e => C.report('seller-absence', 'seller-absence-v164', e);
  const maxDate = s => new Date(Date.parse(s+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  let lastActor = null, prompted = '', lastPromptCheck = 0;
  function reset() {
    if (own() !== lastActor) { lastActor = own(); prompted = ''; lastPromptCheck = 0; }
  }
  const handoff = (action, data = {}) => C.rpc('gimmi_shop_handoff', { p_action: action, p_data: data });
  async function handoffFields(host) {
    if (!window.gimmiV156?.flags?.has('shop_handoff')) return;
    const actor = own(), form = host.querySelector('form'), submit = form?.querySelector('button[type=submit]');
    if (!submit) return;
    try {
      if (!(await handoff('status'))?.enabled || actor !== own() || !form.isConnected) return;
      const data = await handoff('get');
      if (actor !== own() || !form.isConnected || submit.disabled) return;
      const row = document.createElement('div'); row.className = 'fieldset'; row.dataset.handoffFields = '';
      if (!data.managers?.length) {
        row.innerHTML = '<p class="small muted">Если в магазине есть действующий менеджер, он сможет ответить за тебя во время отсутствия.</p>';
      } else {
        row.innerHTML = '<label class="fieldset is-block"><span class="fieldlabel">Кто ответит за тебя?</span><select class="field" data-handoff-choice><option value="">Без замены</option>' +
          data.managers.map((m,i) => '<option value="' + i + '">' + safe(m.shop_name + ' · ' + m.name) + '</option>').join('') +
          '</select></label><p class="small muted">Только заявки с разрешением покупателя и сделки этого магазина без ответственного. Цена, условия и оплата останутся у тебя.</p>';
        row.managers = data.managers;
        const i = data.managers.findIndex(m => m.shop_id === data.active?.shop_id && m.employee_id === data.active?.employee_id);
        row.querySelector('select').value = i < 0 ? '' : String(i);
      }
      submit.before(row);
    } catch(e) { report(e); }
  }
  function draw(host, data) {
    const a = data.active;
    host.innerHTML = `<p class="small muted">Новые приглашения приостановятся. Покупатели увидят дату возвращения. Текущие сделки остаются в работе.</p>
      ${a ? `<p class="notice" role="status">${safe(phrase(a))}</p>` : ''}
      <form data-absence-form>
        <div class="fieldset"><label class="fieldlabel" for="absenceReturnOn">Дата возвращения</label><input class="field" id="absenceReturnOn" type="date" name="return_on" min="${safe(maxDate(data.today))}" max="${safe(data.max_date)}" value="${safe(a?.return_on || '')}" required></div>
        <div class="fieldset"><label class="fieldlabel" for="absenceNote">Сообщение покупателям (необязательно)</label><textarea class="field" id="absenceNote" name="note" maxlength="160" placeholder="Например, в поездке">${safe(a?.note || '')}</textarea></div>
        <button type="submit" class="btn block">${a ? 'Обновить дату' : 'Меня не будет до этой даты'}</button>
      </form>
      ${a ? '<button type="button" class="btn ghost block" data-action="seller-absence-end">Я уже вернулся</button>' : ''}
      ${data.deals?.length ? `<section class="card"><h3>Действующие сделки</h3><ul>${data.deals.map(d => `<li>${safe(d.title)}${d.warned?' · предупреждён':''}</li>`).join('')}</ul>
        ${a && data.deals.some(d=>!d.warned) ? '<button type="button" class="btn ghost block" data-action="seller-absence-warn">Предупредить покупателей</button>' : '<p class="small muted">Не забудь согласовать сроки с покупателями.</p>'}</section>` : ''}
      <p class="small" role="alert" data-absence-error hidden></p>`;
    void handoffFields(host);
    host.querySelector('form').addEventListener('submit', e => {
      e.preventDefault(); const f = new FormData(e.target);
      void mutate(host, 'set', { return_on: f.get('return_on'), note: f.get('note') });
    });
  }
  async function mutate(host, action, data = {}) {
    const actor = own(), buttons = [...host.querySelectorAll('button')], error = host.querySelector('[data-absence-error]');
    const hadFocus = host.contains(document.activeElement);
    buttons.forEach(b => b.disabled = true);
    try {
      const row = host.querySelector('[data-handoff-fields]'), choice = row?.querySelector('[data-handoff-choice]');
      const updated = await rpc(action, data);
      if (actor !== own() || !host.isConnected) return;
      if (action === 'set' && choice) {
        const m = choice.value === '' ? null : row.managers[Number(choice.value)];
        try {
          await handoff(m ? 'set' : 'clear', m ? { shop_id:m.shop_id, employee_id:m.employee_id } : {});
        } catch(e) {
          report(e); draw(host, updated);
          const warn = host.querySelector('[data-absence-error]');
          warn.hidden=false; warn.textContent='Дату отсутствия сохранили, замену не сохранили: ' + (e.message || 'повтори попытку');
          return;
        }
      }
      if (actor !== own() || !host.isConnected) return;
      const keepFocus = hadFocus && (host.contains(document.activeElement) || document.activeElement === document.body);
      draw(host, updated);
      if (keepFocus) host.querySelector('button[type=submit]')?.focus({ preventScroll: true });
    } catch (e) {
      report(e);
      if (actor === own() && error?.isConnected) { error.hidden=false; error.textContent=e.message || 'Не удалось сохранить. Повтори попытку.'; }
    } finally { buttons.forEach(b => b.disabled=false); }
  }
  async function open() {
    if (!requireAuth()) return;
    reset(); const actor = own();
    enterViewV50('seller-absence', open);
    modal({ title:'Меня не будет до…', body:'<section data-workspace-private data-absence-panel><p role="status" class="loader">Загружаем настройки…</p></section>' });
    const host = document.querySelector('#modal [data-absence-panel]');
    try {
      const data = await rpc('get');
      if (actor !== own() || !host?.isConnected) return;
      draw(host,data);
    } catch(e) { report(e); if(host?.isConnected) host.innerHTML='<p role="alert">Настройки не загрузились. Открой раздел ещё раз.</p>'; }
  }
  function badge(el,a,short = false,prepend = false) {
    if (!el?.isConnected) return;
    const target=el.querySelector('.g-room-who')||el.querySelector('.g-room-line > small')||el;
    const previous=target.querySelector(':scope > [data-seller-absence-mark]');
    const text=a?phrase(a)+(!short&&a.note?' · '+a.note:''):'';
    if(previous?.textContent===text)return;
    previous?.remove();
    if (!a) return;
    const mark=document.createElement(el.matches('button')?'span':'p');
    mark.className='seller-absence-mark-v164 small'; mark.dataset.sellerAbsenceMark='';
    mark.textContent=text;
    if (prepend) target.prepend(mark); else target.append(mark);
  }
  /* Один запрос на видимый набор предложений; повторная раскладка комнаты не размножает запрос. */
  let fetched=new Map(), pending=new Map(), fetchedActor=null;
  async function status(ids){
    if(fetchedActor!==own()){fetchedActor=own();fetched.clear();pending.clear();}
    const actor=own(), missing=ids.filter(id=>!fetched.has(id)||Date.now()-fetched.get(id).at>15000);
    if(missing.length){
      const key=missing.sort().join(',');
      if(!pending.has(key))pending.set(key,rpc('offers',{ids:missing}).then(data=>{
        if(actor===own())for(const id of missing)fetched.set(id,{at:Date.now(),a:data[id]});
      }).finally(()=>pending.delete(key)));
      await pending.get(key);
    }
    return Object.fromEntries(ids.map(id=>[id,fetched.get(id)?.a]));
  }
  async function mark(host) {
    if (!own() || !host?.isConnected) return;
    const actor=own(), cards=[...host.querySelectorAll('.detailed-offer[data-offer-id],.offer-row-v164[data-offer],[data-action="room-open"][data-offer]')];
    const ids=[...new Set(cards.map(el=>el.dataset.offerId||el.dataset.offer))].slice(0,100);
    if(!ids.length)return;
    try {
      const data=await status(ids);
      if(actor!==own()||!host.isConnected)return;
      cards.forEach(el=>badge(el,data[el.dataset.offerId||el.dataset.offer],el.classList.contains('g-room-colb')));
    } catch(e){report(e);}
  }
  async function face(host,id,short=true){
    if(!own()||!host?.isConnected)return;
    const actor=own();
    try {const data=await status([id]); if(actor!==own()||!host.isConnected||host.dataset.absenceOffer!==id)return; badge(host,data[id],short,short);}catch(e){report(e);}
  }
  async function chat() {
    if(!own())return;
    const key=viewCurrentV50?.key||'', m=/^(offer|direct)-chat:([0-9a-f-]+)$/.exec(key);
    const host=document.querySelector('#modal .chat-thread-heading-v36,#modal .dm-chat-person');
    if(!m||!host)return;
    const actor=own();
    try {
      const result=m[1]==='offer'?(await rpc('offers',{ids:[m[2]]}))[m[2]]:await rpc('direct',{id:m[2]});
      if(actor!==own()||!host.isConnected||viewCurrentV50?.key!==key)return;
      const a=m[1]==='offer'&&offers.find(o=>o.id===m[2])?.seller_id===actor?null:result;
      host.parentElement.querySelector(':scope > [data-seller-absence-mark]')?.remove();
      if(a){const note=document.createElement('p');note.className='notice small';note.dataset.sellerAbsenceMark='';note.textContent=phrase(a)+(a.note?' · '+a.note:'');host.after(note);}
    }catch(e){report(e);}
  }
  async function maybeBack() {
    reset(); if(!own()||Date.now()-lastPromptCheck<30000)return;
    lastPromptCheck=Date.now(); const actor=own();
    try {
      const data=await rpc('get'); if(actor!==own()||!data.active||prompted===data.active.wait_token)return;
      prompted=data.active.wait_token;
      offerUndoV57('Ты вернулся?',async()=>{if(actor!==own())return;try{await rpc('end');toast('Пауза закончилась');}catch(e){report(e);toast('Не удалось закончить паузу. Открой настройки.');}},'Я вернулся');
    }catch(e){report(e);}
  }
  C.actions.on('seller-absence-end',el=>void mutate(el.closest('[data-absence-panel]'),'end'));
  C.actions.on('seller-absence-warn',el=>void mutate(el.closest('[data-absence-panel]'),'warn'));
  window.gimmiAbsence={open,mark,face,chat,maybeBack};
})();
