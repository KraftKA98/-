/* diagnostics-v62.js */
// Only categorical technical data; never forward messages, stacks, URLs or user IDs.
const diagnosticCodesV62=new Set(['js_error','promise_error','api_error','network_error','slow_api','feed_failure','feed_timeout','resource_error']);
let diagnosticSentV62=0,diagnosticTimerV62=null,diagnosticBusyV62=false;
const diagnosticQueueV62=[],diagnosticSeenV62=new Set(),diagnosticLocalV62=[];
function diagnosticPhaseV62(){try{return {home:'home',catalog:'catalog',activity:'activity',inbox:'chats',chats:'chats',profile:'profile'}[mode]||'other'}catch{return 'other'}}
function recordDiagnosticV62(code){if(!diagnosticCodesV62.has(code)||diagnosticLocalV62.length>=5)return;const phase=diagnosticPhaseV62(),key=code+':'+phase;if(diagnosticSeenV62.has(key))return;diagnosticSeenV62.add(key);const item={code,phase,agent:/Safari/.test(navigator.userAgent)&&!/Chrome|CriOS|Android|Edg/.test(navigator.userAgent)?'safari':'other',version:'138.0.0'};diagnosticQueueV62.push(item);diagnosticLocalV62.push({...item,at:new Date().toISOString()});clearTimeout(diagnosticTimerV62);diagnosticTimerV62=setTimeout(flushDiagnosticsV62,2500)}
async function flushDiagnosticsV62(){diagnosticTimerV62=null;if(diagnosticBusyV62||!diagnosticQueueV62.length||navigator.onLine===false)return;try{if(!db||!configured)return}catch{return}diagnosticBusyV62=true;try{if(!await launchServerAvailableV62()){diagnosticQueueV62.length=0;return}while(diagnosticQueueV62.length&&diagnosticSentV62<5){const item=diagnosticQueueV62.shift();diagnosticSentV62++;try{await loadDeadlineV601(db.rpc('gimi_launch_v62',{p_action:'record',p_data:item}),5000)}catch{/* Observability must never block or recursively report its own failure. */}}}finally{diagnosticBusyV62=false}}
async function fetchDiagnosticsV62(input,init){const start=performance.now();let telemetry=false;try{const url=new URL(typeof input==='string'?input:input.url,location.href);telemetry=url.pathname.endsWith('/rpc/gimi_launch_v62')}catch{}try{const response=await fetch(input,init);if(!telemetry){if(response.status>=400)recordDiagnosticV62('api_error');else if(performance.now()-start>10000)recordDiagnosticV62('slow_api')}return response}catch(error){if(!telemetry&&error?.name!=='AbortError')recordDiagnosticV62('network_error');throw error}}
window.addEventListener('error',event=>{const target=event.target;if(target&&target!==window&&target.tagName){if(['SCRIPT','LINK'].includes(target.tagName))recordDiagnosticV62('resource_error');return}recordDiagnosticV62('js_error')},true);
window.addEventListener('unhandledrejection',()=>recordDiagnosticV62('promise_error'));
window.addEventListener('online',()=>{if(diagnosticQueueV62.length)void flushDiagnosticsV62()});

let launchServerReadyV62=null,launchServerCheckV62=null;
async function launchServerAvailableV62(force=false){if(launchServerCheckV62)return launchServerCheckV62;if(!force&&launchServerReadyV62!==null)return launchServerReadyV62;launchServerCheckV62=(async()=>{try{const r=await loadDeadlineV601(db.rpc('gimi_launch_v62',{p_action:'capabilities',p_data:{}}),5000);return launchServerReadyV62=!r.error&&r.data?.version==='62.0.0'&&r.data?.diagnostics===true}catch{return launchServerReadyV62=false}finally{launchServerCheckV62=null}})();return launchServerCheckV62}

;
/* performance-v62.js */
// Keep the group's existing local pagination and use the server total for wishes.
const catalogWindowsV62=new Map();
function catalogMarkupV62(rows,kind,card){
  const page=kind==='wishes'?pagesV138.get('catalog'):null;
  const signature=JSON.stringify([accountStampV29(),kind,filterStateV54('catalog'),page?.key,window.smartV138?.(),auctionFeedFilters.catalog]);
  let state=catalogWindowsV62.get(kind);
  if(!state||state.signature!==signature){
    state={signature,limit:40};
    catalogWindowsV62.set(kind,state);
  }
  const total=page?.total??rows.length;
  const more=loadingPageV138(page)||(total>state.limit?
    `<div class="empty page-more-v138"><p>Показано ${Math.min(state.limit,rows.length)} из ${total}</p><button class="btn ghost" type="button" ${kind==='wishes'?'data-page-more-v138':''} onclick="moreCatalogV62('${kind}')">Показать ещё</button></div>`:'');
  return rows.slice(0,state.limit).map(card).join('')+more;
}
function moreCatalogV62(kind){
  if(kind!==catalogKindV60)return;
  const state=catalogWindowsV62.get(kind);
  if(state){
    state.limit+=40;
    if(kind==='wishes')morePageV138('catalog',state.limit);
  }
  renderCatalog();
}

;
/* config.js */
// ХОЧУ. 6.0 — публичные параметры Supabase.
// Скопируй Project URL и publishable key (или legacy anon key) из Supabase.
// Ключ service_role / secret key сюда НИКОГДА не вставляй!
window.HOCHU_CONFIG = {
  supabaseUrl: 'https://vpgzqrwjttyasympoxjm.supabase.co',
  supabaseKey: 'sb_publishable_sav9wAW0hWMZbCJ8KCdUPA_pp7OkbpV',
  // Вход через VK ID. Пока поле пустое, кнопка не показывается.
  // vkAppId — идентификатор приложения VK ID.
  vkAppId: '',
  // Вход по SMS-коду. Включать (true) только после подключения SMS-агрегатора в Supabase Auth —
  // см. supabase/functions/gimi-sms-hook-v114/README.md. Пока false, кнопка «Получить код» неактивна.
  phoneAuth: false,
  // Серверная проверка фото (функция gimi-image-check-v116): после загрузки файл проверяется и очищается на сервере.
  // Если функция недоступна, загрузка проходит как раньше. Выключить: false. Порядок включения и отката —
  // supabase/functions/gimi-image-check-v116/README.md.
  imageCheck: true
};

