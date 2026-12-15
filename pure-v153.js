/* Shared presentation for server-confirmed events. */
function steps153(labels,current){
 return '<ol class="steps153">'+labels.map((l,i)=>`<li ${i<current?'class="done"':i===current?'aria-current="step"':''}>${esc(l)}</li>`).join('')+'</ol>';
}
function published153(row){
 const root=$('modal'), heading=root.querySelector('.modalhead');
 if(!heading||!row||row.buyer_id!==user?.id)return;
 const current=row.status==='open'&&!row.is_hidden&&requestIsCurrent(row);
 const hasReply=offers.some(o=>o.request_id===row.id);
 heading.insertAdjacentHTML('afterend',`<section class="panel153" role="status"><b>${current?'Желание в каталоге':'Желание сохранено'}</b>
 ${current?steps153(['Публикация','Отклики','Выбор','Сделка'],hasReply?2:1):''}
 <p class="small">${current?(hasReply?'Уже есть ответы. Сравни условия ниже.':'Ждём продавцов. О новых предложениях сообщим в уведомлениях.'):'Проверь статус и срок актуальности перед показом в каталоге.'}</p>
 <button class="mini-link" type="button" onclick="openRequestEditor('${row.id}')">Уточнить желание</button></section>`);
}
function dealProgress153(s){
 const order=['selected','agreed',...(s.service?['started','work_done']:['ready','shipped']),'received','completed'];
 const stage=s.stage==='agreement'?'selected':s.stage;
 if(!order.includes(stage))return '';
 const actor=stage==='selected'?(!s.buyer_agreed&&!s.seller_agreed?'Обе стороны':s.buyer_agreed?'Продавец':'Покупатель'):
 stage==='completed'?'':(['work_done','shipped','received'].includes(stage)?'Покупатель':stage==='ready'?'Участники сделки':'Продавец');
 return `<div class="panel153"><b>${esc(dealStageLabels[s.stage])}</b>${steps153(['Выбор','Условия',s.service?'Работа':'Подготовка',s.service?'Результат':'Отправка','Получение','Итог'],order.indexOf(stage))}
 ${actor?'<p class="small">Следующий шаг · '+actor+'</p>':''}
 <div class="actions153">${s.request_id?`<button class="btn ghost" onclick="showRequest('${esc(s.request_id)}')">Желание</button>`:''}
 ${s.offer_id?`<button class="btn ghost" onclick="openChat('${esc(s.offer_id)}')">Чат и файлы</button>`:''}</div></div>`;
}
function roles153(id,seller){
 if(!/^[a-f0-9-]{36}$/i.test(id))return '';
 return `<div class="actions153"><button class="btn ${seller?'ghost':''}" aria-pressed="${!seller}" onclick="openBuyerReputation('${id}')">Покупатель</button><button class="btn ${seller?'':'ghost'}" aria-pressed="${seller}" onclick="showSeller('${id}')">Продавец</button></div>`;
}
function account153(){
 if(!user)return '';
 return `<div class="actions153">${[['requests','Желания'],['offers','Предложения'],['deals','Сделки'],['favorites','Избранное'],['crowd','Вместе']].map(([id,title])=>`<button class="btn ghost" onclick="navigate('activity');setActivityV34('${id}')">${title}</button>`).join('')}</div>
 <details class="panel153" data-section153="awards" ontoggle="if(this.open)progress153(this.lastElementChild)"><summary>Мои достижения</summary><div></div></details><details class="panel153" data-section153="consent" ontoggle="if(this.open)showConsent153(this.lastElementChild)"><summary>Диагностика и согласие</summary><div></div></details>`;
}
(()=>{
 const vp=window.visualViewport;
 function resize(){
  document.documentElement.style.setProperty('--chat-height',Math.max(170,(vp?.height||innerHeight)-10)+'px');
 }
 resize();(vp||window).addEventListener('resize',resize,{passive:true});
 const panel=$('profileContent');
 if(panel)new MutationObserver(()=>{
  const population=panel.querySelector(':scope > .population-v57');
  if(population && population!==panel.lastElementChild)panel.append(population);
 }).observe(panel,{childList:true});
})();
async function progress153(host){
 const actor=user?.id;
 if(!actor||!host?.isConnected)return;
 host.textContent='Проверяем события…';
 try{
  await lazyScriptV138('account-v153.js');
  if(host.isConnected&&actor===user?.id)await window.gimmiAwards153(host,actor);
 }catch{
  if(host.isConnected&&actor===user?.id)host.innerHTML='<p>Не удалось получить данные.</p><button class="btn ghost" onclick="progress153(this.parentElement)">Повторить</button>';
 }
}
// One listener until a chat is opened, then the multi-reply module owns its lifecycle.
(()=>{
 const box=$('modal');
 const observer=new MutationObserver(()=>{
  if(!box.classList.contains('chat-modal'))return;
  observer.disconnect();
  lazyScriptV138('multireply-v125.js').catch(()=>observer.observe(box,{attributeFilter:['class']}));
 });
 observer.observe(box,{attributeFilter:['class']});
})();
function sellerScreen153(name,args){
 const key=name+'Impl153';
 if(typeof window[key]==='function')return window[key](...args);
 const actor=user?.id;
 return lazyScriptV138('seller-screens-v153.js').then(()=>{
  if(actor===user?.id)return window[key](...args);
 },()=>toast('Проверь соединение и открой раздел ещё раз.'));
}
