(()=>{
 let viewer, previous;
 const levels=[
  ['wish',1,'Первое желание'],['reply',1,'Первый отклик'],['review',1,'Первый отзыв'],['group',1,'Вместе дешевле'],
  ['buy',1,'Первая покупка'],['buy',5,'Пять покупок'],['buy',10,'Десять покупок'],
  ['offer',1,'Первое предложение'],['sell',1,'Первая продажа'],['sell',5,'Пять продаж'],['sell',10,'Десять продаж'],['corp',1,'Первая корпоративная поставка']
 ];
 async function call(action,data={}){
  const result=await loadDeadlineV601(db.rpc('gimmi_pure_v153',{p_action:action,p_data:data}),12000);
  if(result.error)throw result.error;
  return result.data;
 }
 window.gimmiAwards153=async(host,actor)=>{
  const stats=await call('awards');
  if(!host.isConnected||actor!==user?.id)return;
  const won = new Set();
  const cards=levels.map(([id,n,title])=>{
   const count=Number(stats[id]?.count||0),date=stats[id]?.dates?.[n];
   const key=id+n;
   if(count>=n)won.add(key);
   const fresh=viewer===actor && previous && !previous.has(key) && won.has(key);
   return `<div class="achievement153 ${count>=n?'won':''} ${fresh?'pulse153':''}"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M4 26V4H19 M26 4V26H11" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="15" cy="15" r="4"/></svg><div><b>${title}</b><br><small>${date?esc(new Date(date).toLocaleDateString('ru-RU')):Math.min(count,n)+' / '+n}</small></div></div>`;
  });
  viewer=actor;previous=won;
  host.innerHTML='<p class="small muted">Видно только тебе. Учитываются события, сохранённые в ГИММИ.</p><h4>Покупки</h4>'+cards.slice(0,7).join('')+'<h4>Продажи</h4>'+cards.slice(7).join('');
 };
 window.report153=async host=>{
  const metrics=await call('report');
  if(!host.isConnected)return;
  host.innerHTML='<p>Последние 7 дней · миллисекунды, CLS в тысячных</p>'+ (metrics.map(m=>`<p>${esc(m.device)} · ${esc(m.metric)} · n=${Number(m.total)}${/Error|Offline/.test(m.metric)?'':` · p75 ${Number(m.p75)} · p95 ${Number(m.p95)}`}</p>`).join('')||'Нет измерений');
 };
})();
