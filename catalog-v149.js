// Calendar days for the marketplace, independent of the device timezone.
function dayV149(ms=requestLifetimeNow()){
  return new Date(ms+18000000).toISOString().slice(0,10);
}
function purchaseEndV149(r){
  const {timing,timing_date:day}=gimmiCore.wishAttrs(r);
  if(!day||timing==='Не спешу')return '';
  const d=new Date(day+'T00:00:00Z');
  if(!Number.isFinite(+d)||dayV149(+d)!==day)return '';
  if(timing!=='Сегодня')d.setUTCDate(d.getUTCDate()+(7-d.getUTCDay())%7);
  return dayV149(+d);
}
function urgentV149(row){
  const end=purchaseEndV149(row);
  return !!end && end>=dayV149();
}
function remainingV149(end){
  const ms=Date.parse(end)-requestLifetimeNow();
  return ms>0?Math.ceil(ms/86400000):0;
}
// Keep model numbers exact. Allow one mistake only in long words.
/* Аудит 119, п. 826: названия по-русски и латиницей. Тот же словарь — в базе (миграция 20270130140200): дополняешь здесь — новая миграция
   с этой же строкой; равенство держит search_words_v164_test.mjs. Меняем только целое слово, с обычным окончанием или без. */
const NAMES_V164='ipad|айпад|айпед;macbook|макбук;airpods|аирподс|эйрподс|эирподс|аирпод|эйрпод;imac|аймак;playstation|плейстейшен|плейстейшн|плейстешен|плейстешн|плэйстейшен|плэйстейшн;xbox|иксбокс|эксбокс;nintendo|нинтендо;roborock|роборок;'
  +'xiaomi|ксиаоми|ксиоми|шаоми;redmi|редми;galaxy|галакси;huawei|хуавей|хуавэй;honor|хонор;lenovo|леново;asus|асус;acer|эйсер|асер;'
  +'sony|сони;dyson|дайсон;bosch|бош;philips|филипс;karcher|керхер|кархер|kärcher;makita|макит;gopro|гопро;ikea|икеа|икея|икеи|икею;'
  +'lego|лего;nike|найк;adidas|адидас;canon|кэнон;nikon|никон;toyota|тойот;hyundai|хендай|хендэ|хундай';
const nameWordsV164=new Map(NAMES_V164.split(';').flatMap(row=>row.split('|').slice(1).map(x=>[x,row.split('|',1)[0]])));
/* names = false — слова как набраны: запрос по словарю приводит сервер. */
function searchWordsV149(t,names=true){
  return directoryNormalize(t).replace(/айфон(?:ы|а|ов)?/g,'iphone').replace(/самсун[гк]/g,'samsung')
    .replace(/к?сяоми/g,'xiaomi').replace(/эпп?л/g,'apple')
    .replace(/([а-яa-z])(\d)/g,'$1 $2').replace(/(\d)([а-яa-z])/g,'$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').map(x=>({__proto__:null,про:'pro',макс:'max',мини:'mini',ультра:'ultra',плюс:'plus',промакс:'pro max',promax:'pro max'})[x]||names&&(nameWordsV164.get(x)||nameWordsV164.get(x.replace(/(?:а|у|е|ы|и|ом|ой|ов|ами|ах)$/,'')))||x).join(' ');
}
function matchesV149(r,q){
  if(searchBaseV58(r,q))return true;
  const query=searchWordsV149(q);
  if(!query)return false;
  const txt=searchWordsV149([r.title,r.description,r.category,r.city].join(' '));
  const words=txt.split(' ');
  return txt.replaceAll(' ','').includes(query.replaceAll(' ','')) || query.split(' ').every(t=>
    txt.includes(t)||(/^[a-zа-я]{5,40}$/.test(t)&&words.some(w=>/^[a-zа-я]{4,41}$/.test(w)&&oneTypoV58(t,w))));
}
// Share concurrent reads between the home example, the feed and seller tools.
const activityReadsV149=new Map();
function sharedActivityV149(data){
  const key=accountStampV29()+':'+[...data.ids].sort().join(',');
  let entry=activityReadsV149.get(key);
  if(entry&&entry.expires>Date.now())return entry.task;
  entry={expires:Infinity};
  entry.task=guidanceReadV32('activity',data).then(rows=>{
    entry.expires=Date.now()+2500;
    setTimeout(()=>{if(activityReadsV149.get(key)===entry)activityReadsV149.delete(key)},2600);
    return rows;
  },error=>{activityReadsV149.delete(key);throw error});
  activityReadsV149.set(key,entry);
  return entry.task;
}
function groupEmptyV149(f){
  const active=f.query||f.category||f.city||f.min||f.max||f.brand||f.model||Object.values(f.details||{}).some(Boolean);
  return `<div class="empty" data-guided-v57="true"><p><b>${active?'Подходящих групп пока нет':'Пока нет открытых наборов'}</b></p>
  <p>${active?'Попробуй другие условия поиска или создай свою группу.':'Создай группу покупателей: продавцы смогут предложить цену с учётом количества участников.'}</p>
  ${active?'<button class="btn ghost" type="button" data-action="crowd-search-clear">Сбросить поиск</button>':'<p class="small muted">Например: несколько покупателей хотят одну модель техники. Это пример, а не открытый набор.</p>'}
  <button type="button" class="btn block" data-action="catalog-create">Создать группу</button>
  <button type="button" class="btn ghost block" data-action="crowd-watch">Сообщить о новом наборе</button></div>`;
}
function advancedFilterV149(){
  const el=$('detailFiltersV25');
  if(el)$('advancedV149').prepend(el);
  $('categoryV149').querySelector('input').value='';
  $('categoryLabelV149').textContent=catalogDraftV2321?.category||'Все категории';
}
function searchCategoryV149(q){
  const el=$('catalogCategoryChipsV2321').querySelector('select');
  if(!el)return;
  for(const option of el.options){
    const group=categoryGroup(option.value);
    option.hidden=!!option.value&&!directoryNormalize([option.text,...(group?.[2]||[])].join(' ')).includes(directoryNormalize(q));
  }
}

// Retain existing nodes on append. Off-screen cards outside the working set
// are replaced by one measured grid spacer per side, in complete grid rows.
let window149=null;
function paintWindowV149(rows,state,card,more){
 const host=$('catalogRequests'),old=window149;
 /* PERF-001: первый приход в каталог нажатием на телефоне — сначала то, что на экране, остальное сразу после первой отрисовки. */
 if(innerWidth<1024&&rows.length>12&&navigator.userActivation?.isActive&&!host.querySelector('.wish-card')){
  window149=null;host.ariaBusy='true';gimmiCard.into(host,rows.slice(0,8).map(card));
  return void requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{host.ariaBusy=null;renderCatalog()})));
 }
 const same=old&&old.host===host&&old.state===state&&old.items.length<=rows.length&&
   old.items.every((r,i)=>rows[i].id===r.id)&&host.querySelector('.wish-card'); /* новый аудит, п. 523: после обновления строки — новые объекты, окно прежнее */
 const w=window149={items:rows,host,state,card,more,from:same?old.from:0,columns:same?old.columns:0,unit:same?old.unit:0,gap:same?old.gap:0};
 drawWindowV149(w);
}
function drawWindowV149(w){
 const {host,items,card,more}=w;
 const cols=w.columns||1;
 const limit=Math.ceil(100/cols)*cols;
 const to=Math.min(items.length,w.from+limit);
 const spacer=n=>n&&w.unit?`<div class="spacer149" aria-hidden="true" style="height:${Math.max(0,Math.ceil(n/cols)*w.unit-w.gap)}px"></div>`:'';
 const shown=items.slice(w.from,to);
 /* Новый аудит, п. 523: карточка с прежней разметкой остаётся тем же узлом — и при дозагрузке, и после обновления данных. */
 gimmiCard.into(host,shown.map(card),spacer(items.length-to)+more,spacer(w.from));
 if(items.length>96)requestAnimationFrame(()=>syncWindowV149(w));
}
function syncWindowV149(w){
 if(!w||window149!==w||mode!=='catalog'||catalogKindV60!=='wishes'||w.items.length<=96||!w.host.offsetWidth||
   $('overlay').classList.contains('show')||w.host.contains(document.activeElement)&&document.activeElement?.matches('.wish-card :focus-visible'))return;
 const h=w.host,grid=getComputedStyle(h);
 if(!['grid','block','flex'].includes(grid.display))return;
 const cols=grid.gridTemplateColumns.split(' ').length,gap=parseFloat(grid.rowGap)||0;
 const first=h.querySelector(':scope>.wish-card');if(!first)return;
 const next=h.querySelectorAll(':scope>.wish-card')[cols];
 const step=next&&next.offsetTop>first.offsetTop?next.offsetTop-first.offsetTop:first.offsetHeight+gap;
 if(!step)return;
 const capacity=Math.ceil(100/cols)*cols;
 const row=Math.floor(-h.getBoundingClientRect().top/step);
 const start=Math.max(0,Math.min(Math.ceil((w.items.length-capacity)/cols),row-Math.floor(38/cols)))*cols;
 if(w.columns===cols&&w.unit&&Math.abs(w.from-start)<20&&!(start===0&&w.from)&&
    !(start+capacity>=w.items.length&&w.from+capacity<w.items.length))return;
 w.columns=cols;w.from=start;w.unit=step;w.gap=gap;
 drawWindowV149(w);
 observeMoreV138(h);queueRequestPhotos();scheduleAuctionFeedLoad();scheduleWishActivityV32();renderWishActivityV32();
}
let scrollV149;
function windowTickV149(){
 if(scrollV149||!window149||window149.items.length<=96)return;
 scrollV149=requestAnimationFrame(()=>{scrollV149=0;syncWindowV149(window149)});
}
addEventListener('scroll',windowTickV149,{passive:true});
addEventListener('resize',windowTickV149);
