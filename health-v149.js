// Coarse, capped timings only. Never send request paths, search terms or chat content.
const sampleTotals149=new Map();
function sampleV149(task,ms,error=false){
 try{
  if(!db||!configured||!navigator.onLine||!Number.isFinite(ms))return;
  // Новый аудит, п. 741: время — только с разрешения на аналитику, как в metrics-v153.js. Сбой считаем и без него, но без времени.
  const allowed=()=>window.gimmiCookies?.analytics()===true;
  if(!error&&!allowed())return;
  // ГИММИ 156 (AUD-013): одна выборка на вид задачи за загрузку страницы (было до трёх на вид и исход): на главной —
  // один вызов gimi_account_v149 вместо двух-трёх. Сводка по часам на сервере считает так же.
  const key=task,n=sampleTotals149.get(key)||0;
  if(n>=1)return;
  sampleTotals149.set(key,n+1);
  const device=/Android/.test(navigator.userAgent)?'android':/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'ios':matchMedia('(pointer:fine)').matches?'desktop':'other';
  // ГИММИ 158 (AUDIT-120): у гостя замер уходит не на первом экране, а через 12 с в простое — меньше запросов при старте.
  const wait=typeof user!=='undefined'&&user?1500:12000;
  setTimeout(()=>{const go=()=>{const timed=allowed();if(timed||error)void marketV149('sample',{task,device,ms:timed?Math.max(0,Math.round(ms/10)*10):0,error}).catch(()=>{})};typeof requestIdleCallback==='function'?requestIdleCallback(go,{timeout:5000}):go()},wait);
 }catch { /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */ }
}
function timeMessagesV149(base,action){
 return async function(...args){
  if(args[0]!==action)return base.apply(this,args);
  const start=performance.now();
  try{const value=await base.apply(this,args);sampleV149('message',performance.now()-start);return value}
  catch(error){sampleV149('message',performance.now()-start,true);throw error}
 };
}
comfortRpcV54=timeMessagesV149(comfortRpcV54,'send');
tradeRpcV55=timeMessagesV149(tradeRpcV55,'voice_send');
if(typeof PerformanceObserver!=='undefined')try{
 new PerformanceObserver(list=>{
  for(const e of list.getEntries())if(e.initiatorType==='img'&&e.name.includes('/storage/v1/')&&e.duration>0)sampleV149('photo',e.duration);
 }).observe({type:'resource',buffered:true});
}catch { /* ignore: возможность браузера недоступна или уже освобождена — интерфейс работает без неё */ }
document.addEventListener('error',e=>{if(e.target?.matches?.('img[data-request-photo],img[data-offer-photo]'))sampleV149('photo',0,true)},true);
addEventListener('error',e=>{if(e.message)sampleV149('app',0,true)});
addEventListener('unhandledrejection',()=>sampleV149('app',0,true));
let catalogStart149=null;
/* ГИММИ 159 (AUDIT-023): подписчик navigate:before вместо обёртки navigate. */
gimmiCore.hooks.on('navigate:before',({page})=>{
 const at153=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>window.measure153?.('View',performance.now()-at153)));
 if(page==='catalog')catalogStart149=performance.now();
},{order:100,module:'health-v149'});
function catalogDone149(){
 if(catalogStart149===null||mode!=='catalog'||!requestsReadyV138||pagesV138.get('catalog')?.busy||catalogGroupBusyV60)return;
 const start=catalogStart149;
 catalogStart149=null;
 requestAnimationFrame(()=>sampleV149('catalog',performance.now()-start,!!(pagesV138.get('catalog')?.failed||catalogKindV60==='crowd'&&catalogGroupErrorV60)));
}
new MutationObserver(catalogDone149).observe($('catalogRequests'),{childList:true});
async function healthV149(){
 if(!requireAuth())return;
 modal({title:'Статистика и состояние сайта',body:'<div id="health149" role="status">Считаем показатели…</div>'});
 const panel=$('health149');
 const labels={ios:'iPhone и iPad',android:'Android',desktop:'Компьютеры',other:'Другие устройства',catalog:'Открытие каталога',photo:'Загрузка фото',message:'Сохранение сообщения',app:'Ошибки приложения'};
 try{
  const d=await marketV149('dashboard');if(!panel.isConnected)return;
  const metrics=[
   ['Всего желаний',d.total],['Ответ за сутки',d.mature?d.fast+' из '+d.mature:'—'],['Среднее до ответа',d.mean==null?'—':d.mean+' мин'],['Медиана до ответа',d.median==null?'—':d.median+' мин'],['Без предложений',d.zero],['Купили здесь',d.completed]];
  panel.innerHTML=`<h3>Желания за 30 дней</h3><div class="stats149">${metrics.map(([label,n])=>`<div class="hint149"><strong>${esc(String(n))}</strong>${label}</div>`).join('')}</div>
  <p class="small muted">Ответ за сутки считаем по желаниям старше 24 часов. Время — до первого сохранившегося предложения. Покупки — завершённые сделки или отметки «Купил здесь».</p>
  <h4>Ждут продавца больше суток</h4>${(d.gaps||[]).map(g=>`<p>${esc(g.category)} · ${Number(g.n)}</p>`).join('')||'Нет открытых желаний без ответа'}
  <h3>Проверки каждые 5 минут</h3>${d.health.map(x=>`<p>${esc(x.component)} · ${!x.checked?'Проверяем':Date.now()-Date.parse(x.checked)>12*60000?'Данные устарели':x.ok?'Работает':'Сбой'} <small>${x.checked?new Date(x.checked).toLocaleTimeString('ru-RU'):''}</small></p>`).join('')}
  <p class="small muted">После двух сбоев подряд оповестим администратора в ГИММИ.</p>
  <h3>Скорость за 24 часа</h3><p class="small muted">Выборочные замеры. Среднее время успешных операций и количество ошибок.</p>
  ${['ios','android','desktop','other'].map(k=>{const rows=(d.perf||[]).filter(x=>x.device===k);return rows.length?`<div class="hint149"><b>${labels[k]}</b>${rows.map(x=>`<p>${labels[x.task]} · ${x.task==='app'?x.failed:(x.ms==null?'—':x.ms+' мс')+' · ошибок '+x.failed+' из '+x.n}</p>`).join('')}</div>`:''}).join('')||'Пока нет замеров'}
  <details class="panel153" data-action-toggle="speed-report"><summary>Скорость · p75 и p95</summary><div>Загрузка…</div></details>
  <button class="btn ghost block" data-on-click="healthV149()">Обновить</button>`;
 }catch(e){panel.textContent='Статистика недоступна. Проверь права и подключение.'}
}
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('speed-report', el => {
  if (!el.open) return;
  const box = el.lastElementChild;
  lazyScriptV138('account-v153.js').then(() => report153(box)).catch(e => { box.textContent = 'Данные недоступны'; gimmiCore.report('speed-report', 'health-v149', e); });
});
