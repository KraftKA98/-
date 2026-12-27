/* Opt-in, capped aggregates. No URLs, identifiers or content in measurements. */
(()=>{
 let owner=null;
 const sent=new Set();
 async function rpc(p_action,p_data={}){
  const {error,data}=await loadDeadlineV601(db.rpc('gimmi_pure_v153',{p_action,p_data}),10000);
  if(error)throw error;
  return data;
 }
 /* ГИММИ 164 (аудит, п. 145): у гостей — каждое седьмое открытие, только четыре показателя скорости, без адреса и идентификаторов. */
 const guestSample=Math.random()<0.15;
 const send=(metric,value)=>{
  if(window.gimmiCookies?.analytics()!==true)return;
  if(guestSample&&typeof user!=='undefined'&&!user&&!sent.has(metric)&&Number.isFinite(value)&&['LCP','INP','CLS','Load'].includes(metric)){
   sent.add(metric);
   db.rpc('gimmi_vitals',{p_metric:metric,p_value:Math.max(0,Math.min(60000,Math.round(value))),p_device:matchMedia('(pointer:coarse)').matches?'mobile':'desktop'}).then(r=>{if(r.error)gimmiCore.report('vitals','metrics-v153',r.error)},e=>gimmiCore.report('vitals','metrics-v153',e));
   return;
  }
  if(!owner||owner!==user?.id||sent.has(metric)||!Number.isFinite(value))return;
  sent.add(metric);
  rpc('sample',{metric,value:Math.max(0,Math.min(60000,Math.round(value))),device:matchMedia('(pointer:coarse)').matches?'mobile':'desktop'}).catch(()=>{});
 };
 window.measure153=send;
 window.showConsent153=async host=>{
  const actor=user?.id;
  if(!actor)return;
  host.textContent='Загрузка…';
  try{
   const s=await rpc('status');
   if(!host.isConnected||user?.id!==actor)return;
   owner=s.enabled?actor:null;
   host.innerHTML=`<p>Разрешить сбор показателей скорости и ошибок без адресов страниц, текста и контактов. Согласие добровольное. Для отправки показателей также нужна разрешённая аналитика в настройках cookie. Версия ${esc(s.version)}${s.at?' · '+esc(new Date(s.at).toLocaleString('ru-RU')):''}.</p><button class="btn ghost block">${s.enabled?'Отозвать согласие':'Разрешить диагностику'}</button>`;
   const button=host.querySelector('button');
   button.onclick=async()=>{
    if(actor!==user?.id)return;
    button.disabled=true;owner=null;
    try{
     await rpc('consent',{enabled:!s.enabled});
     if(actor===user?.id)await showConsent153(host);
    }catch{toast('Не удалось сохранить выбор. Повтори позже.');button.disabled=false}
   };
  }catch{host.innerHTML='<button class="btn ghost" data-on-click="showConsent153(this.parentElement)">Не удалось загрузить. Повторить</button>'}
 };
 window.metricAccount153=actor=>{
  owner=null;sent.clear();
  if(actor)setTimeout(async()=>{
    if(actor!==user?.id)return;
    try{const s=await rpc('status');if(actor===user?.id&&s.enabled)owner=actor}catch(e){reportError('caught_error','metrics-v153','status',e)}
  },500);
 };
 let lcp=0,cls=0,win=0,first=0,prev=0;
 const durations=new Map();
 function observe(type,visit){
  try{new PerformanceObserver(l=>l.getEntries().forEach(visit)).observe({type,buffered:true,durationThreshold:40})}catch { /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */ }
 }
 observe('largest-contentful-paint',e=>lcp=e.startTime);
 observe('layout-shift',e=>{
  if(e.hadRecentInput)return;
  if(e.startTime-prev>1000||e.startTime-first>5000){first=e.startTime;win=0}
  prev=e.startTime;win+=e.value;cls=Math.max(cls,win);
 });
 observe('event',e=>{if(durations.size>=4000)return;if(e.interactionId)durations.set(e.interactionId,Math.max(durations.get(e.interactionId)||0,e.duration))});
 observe('resource',e=>{if(e.name.includes('/rest/v1/')&&!e.name.includes('gimmi_pure_v153'))send('API',e.duration)});
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  if(lcp)send('LCP',lcp);
  if(window.PerformanceObserver?.supportedEntryTypes?.includes('layout-shift'))send('CLS',1000*cls);
  if(durations.size)send('INP',[...durations.values()].sort((a,b)=>b-a)[Math.floor(durations.size/50)]);
  send('Load',performance.getEntriesByType('navigation')[0]?.loadEventEnd);
 });
 addEventListener('error',e=>{
  if(e.target instanceof HTMLImageElement)send('ImageError',1);
  else if(e instanceof ErrorEvent)send('JSError',1);
 },true);
 addEventListener('offline',()=>send('Offline',1));
})();
