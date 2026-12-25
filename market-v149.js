// One server call per user action. Never insert an offer outside its normal form.
async function marketV149(action,data={}){
  const stamp=accountStampV29();
  const result=await loadDeadlineV601(db.rpc('gimi_account_v149',{p_action:action,p_data:data}),15000);
  if(!accountCurrentV29(stamp))throw Error('Аккаунт изменился');
  if(result.error)throw result.error;
  return result.data;
}
function reviveV149(r){
  if(!editableWish(r))return '';
  const end=purchaseEndV149(r);
  const stale=end && end<dayV149() && (!r.last_confirmed_at||dayV149(Date.parse(r.last_confirmed_at))<=end);
  const quiet=requestLifetimeNow()-Date.parse(r.created_at)>=86400000&&!offers.some(o=>o.request_id===r.id);
  if(!stale&&!quiet)return '';
  const tips=[];
  if(!gimmiCore.wishAttrs(r).model&&offerGoodsCategory(r.category))tips.push('Уточни модель или важные характеристики');
  if(offerGoodsCategory(r.category)&&!String(r.description).includes('Получение: Доставка'))tips.push('Разреши доставку из других городов');
  if(!r.alt_options?.length)tips.push('Укажи, какие альтернативы рассмотришь');
  if(!r.image_paths?.length)tips.push('Добавь фото для примера');
  const id=r.id;
  return `<section class="hint149">${stale?`<b>Срок покупки прошёл. Ещё актуально?</b>
   <div class="actions149"><button class="btn" data-on-click="renewV149('${id}',this)">Ещё ищу</button>
   <button class="btn ghost" data-on-click="deadlineV149('${id}')">Изменить срок</button>
   <button class="mini-link" data-on-click="toggleStatus('${id}','closed')">Уже купил</button></div>`:''}
   ${quiet?`<details class="fold149"><summary>Больше суток без откликов</summary>
   <ul>${[...tips,'Проверь бюджет и условия получения'].slice(0,3).map(t=>' <li>'+t+'</li>').join('')}</ul>
   <button class="btn ghost" data-on-click="openRequestEditor('${id}')">Уточнить желание</button></details>`:''}</section>`;
}
async function renewV149(id,b){
 const r=requests.find(r=>r.id===id);
 if(!editableWish(r)||b.disabled)return;
 b.disabled=true;
 const stamp=accountStampV29();
 try{
  const {data,error}=await db.rpc('hochu_request_renew_v248',{p_request_id:id,p_days:r.valid_for_days||30,p_expected_revision:r.revision});
  if(!accountCurrentV29(stamp))return;
  if(error||data?.id!==id)throw error||Error();
  Object.assign(r,data);
  if(b.isConnected){showRequest(id);toast('Желание продлено')}
 }catch(e){if(b.isConnected)toast(e?.message||'Не удалось продлить желание')}
 finally{b.disabled=false}
}
function deadlineV149(id){
 openRequestEditor(id);
 const input=$('modal').querySelector('[name="purchase_timing"]');
 if(!input||requestEditorState?.id!==id)return;
 for(let el=input;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;
 input.value='';input.focus();input.scrollIntoView({block:'center'});
}
function sellerButtonsV149(r){
 if(!user||r.buyer_id===user.id||r.status!=='open'||r.is_hidden||!requestIsCurrent(r)||myOfferForRequest(r.id))return '';
 /* Новый аудит, п. 413: готовые кнопки сайта — второстепенная «Предложить» и квадратная 44×44 «Напомнить позже»
    (раньше у обеих не было оформления, а значок часов сжимался в ноль). Раскладка пары — .respond149 в late-v164.css. */
 return `<div class="respond149"><button type="button" class="g-btn g-btn--secondary" data-on-click="quickV149('${r.id}')">Предложить</button>
 <button type="button" class="g-icon-btn" aria-label="Напомнить позже" title="Напомнить позже" data-on-click="laterV149('${r.id}')"><svg viewBox="0 0 24 24" width="22" height="22" stroke-width="1.8" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg></button></div>`;
}
function quickV149(id){
 openOffer(id);
 const form=$('modal').querySelector('form[data-on-submit*="sendOffer"]');
 if(!form||form.dataset.unitRequestV122!==id)return;
 const fold=form.querySelector('.terms-fold-v87');if(fold)fold.open=true;
 // Only change visibility. Keep unit pricing, auction limits, delivery rules and the original submit handler.
 const terms=form.querySelector('.offer-terms-form');
 const fields=[form.querySelector('[data-avail-form-block-v119]'),form.elements.price,form.elements.offer_unit,form.elements.offer_handover_days,form.elements.offer_availability];
 const top=Array.from(form.children).filter(el=>el!==fold&&!fields.some(i=>i&&el.contains(i))&&!el.matches('[data-unit-form-v122],[data-auction-form],.offer-terms-form'));
 const other=terms?Array.from(terms.children).filter(el=>!fields.some(i=>i&&el.contains(i))):[];
 const detail=[...top,...other];
 detail.forEach(el=>el.classList.add('extra149'));
 const next=document.createElement('button');
 next.type='button';next.className='btn block';next.textContent='Проверить условия и продолжить →';
 form.append(next);form.classList.add('quick149');
 function expand(){
   form.classList.remove('quick149');next.remove();
   detail.forEach(el=>el.classList.remove('extra149'));
   form.removeEventListener('submit',guard,true);
   form.removeEventListener('invalid',expand,true);
 }
 function guard(e){e.preventDefault();e.stopImmediatePropagation();expand()}
 form.addEventListener('submit',guard,true);
 form.addEventListener('invalid',expand,true);
 next.onclick=expand;
}
async function watchV149(action='list',data={}){
 if(!requireAuth())return;
 const f=filterStateV54('catalog');
 const host=$('modal');
 modal({title:'Новые совместные покупки',body:'<section id="watch149" role="status">Загружаем…</section>'});
 const panel=host.querySelector('#watch149');
 try{
  const res=await marketV149(action,data);if(!panel.isConnected)return;
  panel.innerHTML=`<p>Сообщим в колокольчике о первом подходящем наборе за ближайшие 90 дней.</p>
   <form class="form149" data-action-submit="price-watch">
   <label>Что ищешь?<input name="term" class="field" value="${esc(action==='list'?f.query||f.model||'':'')}" placeholder="Например, iPhone 18" required minlength="2" maxlength="80"></label>
   <label>Город<input name="city" class="field" value="${esc(f.city||'')}" placeholder="Любой город" maxlength="90"></label>
   <button class="btn">Сообщить о наборе</button></form>${res.watches.map(w=>`<div class="row between hint149"><b>${esc(w.term)} · ${esc(w.city||'Любой город')}</b>
   <button class="mini-link" data-on-click="watchV149('unwatch',{id:'${w.id}'})">Отменить</button></div>`).join('')}`;
 }catch(e){panel.textContent=e.message||'Не удалось сохранить подписку'}
}
function laterV149(id){
 if(!requireAuth())return;
 const r=requests.find(r=>r.id===id)||matchingRequests.find(r=>r.id===id);
 if(!r)return;
 const evening=new Date();evening.setHours(19,0,0,0);
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(10,0,0,0);
 const local=d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 modal({title:'Напомнить об отклике',body:`<b>${esc(r.title)}</b><p>По времени на этом устройстве. Напомним в колокольчике, если желание ещё открыто и ты не ответил.</p>
 <form class="form149" data-on-submit="event.preventDefault();saveLaterV149('${id}',this)">
 <div class="actions149">${[evening,tomorrow].map((d,i)=>d>Date.now()?`<button type="button" class="btn ghost" data-action="later-time" data-at="${local(d)}">${i?'Завтра, 10:00':'Сегодня, 19:00'}</button>`:'').join('')}</div>
 <label>Дата и время<input class="field" type="datetime-local" name="at" required min="${local(new Date())}" value="${local(evening>Date.now()?evening:tomorrow)}"></label>
 <button class="btn" type="submit">Сохранить напоминание</button><div role="alert"></div></form>`});
}
async function saveLaterV149(id,form){
 const b=form.querySelector('[type=submit]');if(b.disabled)return;b.disabled=true;
 try{const saved=await marketV149('later',{id,at:new Date(form.elements.at.value).toISOString()});
  if(form.isConnected){if(queue149?.current===id){queue149.later=saved.later;queue149.list.splice(queue149.index,1);nextV149(0)}else closeModal();toast('Напоминание сохранено')}
 }catch(e){form.querySelector('[role=alert]').textContent=e.message||'Не удалось сохранить напоминание'}
 finally{b.disabled=false}
}
let queue149;
async function queueV149(cancel){
 if(!requireAuth())return;
 const stamp=accountStampV29();
 modal({title:'Желания для тебя',body:'<div id="queue149">Загружаем…</div>'});
 const host=$('queue149');
 try{
  const res=await marketV149(cancel?'cancel':'list',{id:cancel});if(!host.isConnected)return;
  const later=new Set(res.later.map(x=>x.id));
  const list=matchingRequests.filter(r=>r.status==='open'&&!r.is_hidden&&requestIsCurrent(r)&&workspaceRequestVisible(r)&&r.buyer_id!==user.id&&!myOfferForRequest(r.id)&&!later.has(r.id)).map(rankedMatch).sort((a,b)=>b.score-a.score).map(x=>x.r);
  queue149={stamp,list,index:0,later:res.later};
  nextV149(0);
 }catch(e){host.textContent=e.message||'Не удалось загрузить желания'}
}
function nextV149(move=1){
 const q=queue149;if(!q||!accountCurrentV29(q.stamp))return;
 q.index=Math.max(0,Math.min(q.list.length,q.index+move));
 const r=q.list[q.index];q.current=r?.id;
 if(r)mergeRowsV138([r]);
 modal({title:'Желания для тебя',body:`${r?`<p class="small muted">${q.index+1} из ${q.list.length} · ${esc(r.city)}</p>
 <h3>${esc(r.title)}</h3><b>Бюджет до ${money(r.budget)}</b><p class="small">${esc(String(r.description||'').slice(0,210))}</p>
 <button class="mini-link" data-on-click="showRequest('${r.id}')">Открыть желание</button>
 <div class="actions149"><button class="btn" data-on-click="quickV149('${r.id}')">Предложить</button><button class="btn ghost" data-on-click="laterV149('${r.id}')">Позже</button><button class="mini-link" data-on-click="nextV149()">Пропустить</button></div>`:'<p>Все совпадения по подпискам просмотрены.</p>'}
 ${q.index?'<button class="mini-link" data-on-click="nextV149(-1)">← Предыдущее</button>':''}
 ${q.later.length?'<h3>Отложенные</h3>':''}${q.later.map(item=>`<div class="hint149"><button class="mini-link" data-on-click="showRequest('${item.id}')">${esc(item.title)}</button><p>${new Date(item.at).toLocaleString('ru-RU')}</p><button class="mini-link" data-on-click="queueV149('${item.id}')">Убрать напоминание</button></div>`).join('')}`});
}
const noticeMarketBase=notificationActionMarkup;
notificationActionMarkup=function(n){
 if(['Открыт набор в группу','Напоминание об отклике','Состояние ГИММИ','Состояние Гимми'].includes(n.title)&&uuidV138.test(n.id))
  return `<button class="btn ghost" data-on-click="marketNoticeV149('${n.id}')">Открыть</button>`;
 return noticeMarketBase.apply(this,arguments);
};
async function marketNoticeV149(id){
 const n=notifications.find(n=>n.id===id);if(!n||!user)return;
 const stamp=accountStampV29();
 try{
  const group=n.title==='Открыт набор в группу'?await marketV149('target',{id}):null;
  const res=await db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',user.id);
  if(!accountCurrentV29(stamp))return;
  if(!res.error){n.read_at=new Date().toISOString();void loadNotifications()}
  if(group?.id)return openCrowdV43(group.id);
  if(n.request_id)return showRequest(n.request_id);
  if(/^Состояние (ГИММИ|Гимми)$/.test(n.title))return healthV149(); /* ГИММИ 156: прежние уведомления — с прежним написанием */
  toast('Объявление недоступно');
 }catch{toast('Не удалось открыть уведомление')}
}
const priorities149=new Map();
function priorityV149(r,a){
 const key=accountStampV29()+r.id, choice=priorities149.get(key)||'';
 const u=window.gimiPriceUnitV122;
 const scores=a.map(o=>{
   const info=u.parse(o.price,o.description),t=offerTerms(o),fit=offerFit(r,o);
   const total=u.totals(info,u.shipping(o.description),{goods:offerGoodsCategory(r.category)});
   const value=choice==='sum'?(info.error||!info.declared?null:total.totalKop):choice==='time'?(t.handover_days==null||t.handover_days===''?null:Number(t.handover_days)):
    choice==='exact'&&fit.checks.length>1&&!fit.unknown&&!fit.mismatch&&!o.is_alternative?0:null;
   return {id:o.id,value:offerUnavailableV55(o)||o.valid_until&&Date.parse(o.valid_until)<=Date.now()?null:value};
 });
 const best=Math.min(...scores.map(s=>s.value).filter(Number.isFinite));
 const winners=new Set(scores.filter(s=>s.value===best).map(s=>s.id));
 return {winners,html:`<label class="fieldlabel">Что для тебя важнее?<select class="field" data-key="${esc(key)}" data-action-change="offer-priority" data-request="${r.id}">
 ${[['','Без приоритета'],['sum','Ниже итог с доставкой'],['time','Быстрее передача'],['exact','Точное совпадение']].map(([k,v])=>`<option value="${k}" ${k===choice?'selected':''}>${v}</option>`).join('')}</select></label>
 ${choice?`<p class="small muted">${winners.size?'Выделены лучшие варианты среди полных данных.':'Для выбора пока не хватает подтверждённых условий.'} Сверь детали перед выбором.</p>`:''}`};
}
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('price-watch', (el, event) => { event.preventDefault(); watchV149('watch', Object.fromEntries(new FormData(el))); });
gimmiCore.actions.on('later-time', el => { el.form.elements.at.value = el.dataset.at; });
gimmiCore.actions.on('offer-priority', el => { priorities149.set(el.dataset.key, el.value); drawDetailedRequestOffers(el.dataset.request, $('requestOffers')); });
