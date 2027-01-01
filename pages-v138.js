// The initial 40 rows are shared by the home feed and catalog. Extra account
// rows and direct links remain accessible without leaking into either page.
const requestFieldsV138='id,buyer_id,title,description,category,city,budget,status,created_at,is_hidden,image_paths,revision,valid_for_days,expires_at,last_confirmed_at,expired_at,quantity,attributes';
/* Аудит, п. 137: гостю столбец buyer_id не выдаётся. Гостевые строки получают buyer_id: '' (как и из каталога
   и главной): сравнения «r.buyer_id === user?.id» и «=== me()» у гостя дают undefined/null — пустая строка
   не совпадает ни с тем, ни с другим, и чужое желание не становится «моим». */
const requestSelectV164=()=>user?requestFieldsV138:requestFieldsV138.replace('buyer_id,','');
const guestRowsV164=rows=>(rows||[]).map(r=>r&&r.buyer_id==null?{...r,buyer_id:''}:r);
let initialV138=null;
const pagesV138=new Map();
/* Новый аудит, п. 523: обновление у того же человека (keep) ленту не сбрасывает. Отфильтрованная страница остаётся на экране и
   перечитывается на месте, сведения о торгах держатся до новых. Полный сброс — при смене аккаунта и при чтении из сохранённой копии. */
function resetPagesV138(keep){
  for(const [source,page] of pagesV138)if(!keep||page.base){cancelPageV138(page);pagesV138.delete(source)}
  for(const preview of previewsV138.values())cancelPageV138(preview);
  previewsV138.clear();
  initialV138=null;
  auctionFeedSequence++;
  auctionFeedLoading=false;
  auctionFeedError='';
  if(keep){for(const id of auctionFeedSeen.keys())auctionFeedSeen.set(id,0);return} // ответ о торгах помним, но перечитаем: карточки не гаснут и не рисуются заново
  auctionFeedSeen.clear();
  auctionFeedUnsure.clear();
  auctionFeedSummaries.clear();
  auctionFeedLatest.clear();
  feedV164.set([]);
}
/* п. 523: новые чужие желания не вставляются под палец. Пока человек листает ленту, они ждут за кнопкой «+3 новых» над лентой;
   нажатие поднимает к началу ленты и показывает их. */
const feedV164={
  held:[],show:false,
  host:()=>$(mode==='catalog'?'catalogRequests':'homeRequests'),
  set(rows){
    this.held=rows;
    let b=$('feedNewV164');
    if(!rows.length)return void b?.remove();
    if(!b){b=document.createElement('button');b.id='feedNewV164';b.type='button';b.className='g-btn g-btn--primary feed-new-v164';b.dataset.action='feed-new'}
    this.host().before(b);
    b.textContent='+'+countWordV37(rows.length,'новое','новых','новых');
    b.setAttribute('aria-label','Показать новые желания: '+rows.length);
  }
};
gimmiCore.actions.on('feed-new',()=>{feedV164.show=true;feedV164.set([]);feedV164.host().scrollIntoView();void refreshAll()});
function cancelPageV138(page){
  clearTimeout(page.timer);
  page.controller?.abort();
}
async function pageQueryV138(q,controller=new AbortController()){
  if(typeof q.abortSignal==='function')q=q.abortSignal(controller.signal);
  const res=await loadDeadlineV601(q,loadTimingV601.page,()=>controller.abort());
  if(res.error)throw res.error;
  return res;
}
async function firstRequestsV138(valid){
  if(!valid())return null;
  // ГИММИ 156: первая страница из стартового запроса главной (один раз за загрузку страницы, тот же аккаунт).
  if(navigator.onLine===false){homeBootV156.skip();homeBootV156.forget()}
  const boot=navigator.onLine===false?null:await homeBootV156.feed(user?.id||null);
  if(boot){
    if(!valid())return null;
    resetPagesV138();
    initialV138={ids:boot.rows.map(r=>r.id),total:boot.total};
    offlineFeedV156(false);
    homeBootV156.keep?.(user?.id||null,boot.rows,boot.total);
    return boot.rows;
  }
  if(!valid())return null;
  // ГИММИ 156 (AUD-015): без сети — последняя сохранённая лента этого же аккаунта с пометкой «нет сети».
  // CL2-PERF-08: сохранённая копия показывается и при плохой связи — ошибка сети или нет ответа за 5 с, а не только без сети.
  const offlineCopy=force=>(force||navigator.onLine===false)&&typeof homeBootV156!=='undefined'?homeBootV156.offline?.(user?.id||null):null;
  /* Новый аудит, п. 523: тот же человек обновляет ленту — читаем столько карточек, сколько у него было загружено (не больше 120),
     а если он листает общую ленту, ещё 20 про запас: новые желания подождут за кнопкой и не сдвинут то, что на экране. */
  const keep=refreshV164.own()&&!!initialV138,feed=mode==='home'||mode==='catalog'?pagesV138.get(mode):null;
  const under=keep&&!feedV164.show&&(mode==='home'||mode==='catalog')&&(!feed||feed.base)&&feedV164.host().getBoundingClientRect().top<0;
  feedV164.show=false;
  const loaded=keep?Math.min(120,Math.max(40,initialV138.ids.length,...[...pagesV138.values()].filter(p=>p.base).map(p=>p.ids.length))):40;
  let data,count,saved=offlineCopy(false),slow=false;
  if(navigator.onLine===false&&!saved)throw Error('Нет сохранённых желаний');
  if(!saved)try{
    const query=pageQueryV138(db.from('requests').select(requestSelectV164(),{count:'estimated'})
      .eq('status','open').eq('is_hidden',false).is('expired_at',null).or('expires_at.is.null,expires_at.gt.now')
      .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(loaded+(under?20:0)));
    const copy=offlineCopy(true);
    const result=copy?await Promise.race([query,new Promise(done=>setTimeout(()=>done(null),5000))]):await query;
    if(result){({data,count}=result);data=guestRowsV164(data)}
    else{saved=copy;slow=true;query.then(()=>{if(document.getElementById('offlineFeedV156'))void retryFeedV157(true)},()=>{})}
  }catch(error){
    saved=error?.code?null:offlineCopy(true);
    if(!saved)throw error;
    slow=navigator.onLine!==false;
  }
  if(saved){
    if(!valid())return null;
    resetPagesV138();
    initialV138={ids:saved.rows.map(r=>r.id),total:saved.rows.length};
    offlineFeedV156(saved.at,slow);
    if(slow)void retryFeedV157(false);
    return saved.rows;
  }
  retryFeedV157.step=0;
  if(!valid())return null;
  let rows=data||[],extra=[],total=count??rows.length;
  if(keep){
    /* новые сверху: строки до первой знакомой, кроме своих (своё новое желание человек должен увидеть сразу) */
    const known=new Set(requests.map(r=>r.id)),first=rows.findIndex(r=>known.has(r.id));
    const fresh=under&&first>0?rows.slice(0,first).filter(r=>r.buyer_id!==user?.id):[];
    feedV164.set(fresh);total-=fresh.length;
    rows=rows.filter(r=>!fresh.includes(r)).slice(0,loaded);
    /* желания отфильтрованной страницы остаются известными, пока она перечитывается */
    const need=new Set([...pagesV138.values()].filter(p=>!p.base).flatMap(p=>p.ids)),have=new Set(rows.map(r=>r.id));
    extra=requests.filter(r=>need.has(r.id)&&!have.has(r.id));
  }
  resetPagesV138(keep);
  initialV138={ids:rows.map(r=>r.id),total};
  offlineFeedV156(false);
  if(typeof homeBootV156!=='undefined')homeBootV156.keep?.(user?.id||null,rows.slice(0,40),initialV138.total);
  /* оставшиеся страницы перечитываются с начала и до прежней длины — после того как лента заменит список желаний */
  const rest=[...pagesV138.values()];
  if(keep)setTimeout(()=>{for(const page of rest)if(pagesV138.get(page.source)===page&&!page.fetching&&page.ids.length){page.want=Math.min(120,page.ids.length);void fetchNextV138(page,true)}},0);
  return [...rows,...extra];
}
/* Пометка над лентой, когда она показана из сохранённой копии; при появлении сети лента обновляется сама. */
/* CL2-PERF-08: при плохой связи — повторы с растущей паузой 2, 4, 8, 16, 30, 60 с; пока вкладка скрыта, не повторяем. */
async function retryFeedV157(now){
  if(retryFeedV157.timer)clearTimeout(retryFeedV157.timer);
  if(now){retryFeedV157.step=0;if(typeof refreshAll==='function')return refreshAll();return}
  const waits=[2,4,8,16,30,60],step=Math.min(retryFeedV157.step||0,waits.length-1);
  retryFeedV157.step=step+1;
  retryFeedV157.timer=setTimeout(function again(){
    if(!document.getElementById('offlineFeedV156'))return;
    if(document.hidden){addEventListener('visibilitychange',()=>{if(!document.hidden&&document.getElementById('offlineFeedV156')&&typeof refreshAll==='function')void refreshAll()},{once:true});return}
    if(typeof refreshAll==='function')void refreshAll();
  },waits[step]*1000);
}
function offlineFeedV156(at,slow){
  let note=document.getElementById('offlineFeedV156');
  if(!at){note?.remove();clearTimeout(retryFeedV157.timer);return}
  const host=document.getElementById(mode==='catalog'?'catalogRequests':'homeRequests');
  if(!host)return;
  if(!note){
    note=document.createElement('p');note.id='offlineFeedV156';note.className='notice small';note.setAttribute('role','status');
  }
  note.hidden=mode==='catalog'&&catalogKindV60!=='wishes';
  note.textContent=(slow?'Связь плохая. ':'Нет сети. ')+'Показаны сохранённые желания от '+new Date(at).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+'. Список и условия могут быть неактуальны. Откликнуться и написать можно будет, когда связь вернётся.';
  if(host.previousElementSibling!==note)host.before(note);
}
// Одна пометка следует за лентой; в других разделах каталога данные этой копии не выдаём за данные групп.
{
const placeOfflineFeedV156=()=>{
  const note=$('offlineFeedV156');
  if(!note)return;
  const host=$(mode==='catalog'?'catalogRequests':'homeRequests');
  if(host&&host.previousElementSibling!==note)host.before(note);
  note.hidden=mode==='catalog'&&catalogKindV60!=='wishes';
}
gimmiCore.hooks.on('navigate:after',placeOfflineFeedV156,{module:'pages-v138'});
gimmiCore.hooks.on('catalog:after',placeOfflineFeedV156,{module:'pages-v138'});
}
addEventListener('offline',()=>{
  const saved=homeBootV156.offline(user?.id||null);
  if(requestsReadyV138&&saved)offlineFeedV156(saved.at,false);
});
function remoteV138(){return initialV138 && initialV138.total>initialV138.ids.length}
function totalWishesV138(){
  if(!remoteV138())return publicRequests().length;
  const unfiltered=pagesV138.get('home');
  if(unfiltered?.total!=null && !unfiltered.product && !unfiltered.filter.terms.length && !unfiltered.filter.categories.length && !unfiltered.filter.min && !unfiltered.filter.max && !unfiltered.filter.city && !unfiltered.filter.auction)
    return unfiltered.total;
  const knownHidden=requests.filter(r=>r.status==='open'&&!r.is_hidden&&requestIsCurrent(r)&&!workspaceRequestVisible(r)).length;
  return Math.max(0,initialV138.total-knownHidden);
}
function mergeRowsV138(rows){
  rows=guestRowsV164(rows);
  const known=new Map(requests.map((r,i)=>[r.id,i]));
  for(const r of rows){
    const i=known.get(r.id);
    if(i==null){known.set(r.id,requests.length);requests.push(r)}
    else if((r.revision||0)>=(requests[i].revision||0))requests[i]=r;
  }
}
async function includeRequestsV138(ids,valid){
  const known=new Set(requests.map(r=>r.id));
  const pending=[...new Set(ids)].filter(id=>uuidV138.test(id)&&!known.has(id));
  for(let i=0;i<pending.length && valid();i+=80){
    const {data}=await pageQueryV138(db.from('requests').select(requestSelectV164()).in('id',pending.slice(i,i+80)));
    if(valid())mergeRowsV138(data||[]);
  }
}
let ownPage153=null;
async function accountRequestsV138(valid,append=false,snap=null){
 if(!user)return;
 const buyer=user.id, older=append?ownPage153:null;
 const q=snap?null:db.from('requests').select(requestFieldsV138,{count:'exact'}).eq('buyer_id',buyer)
   .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(40);
 if(older?.cursor)q.or(cursorBeforeV29(older.cursor));
 const {data,count}=snap?{data:snap.own,count:snap.ownTotal}:await pageQueryV138(q);
 if(!valid()||user?.id!==buyer||append&&older!==ownPage153)return;
 const batch=data||[];
 mergeRowsV138(batch);
 ownPage153={buyer,cursor:batch.at(-1),total:older?.total??count??batch.length,
  more:batch.length===40&&(count==null||count>40)};
}
async function olderRequests153(button){
 const page=ownPage153,stamp=accountStampV29();
 if(!page?.more||page.buyer!==user?.id||button.disabled)return;
 button.disabled=true;
 try{
  await accountRequestsV138(()=>accountCurrentV29(stamp),true);
  if(accountCurrentV29(stamp)&&button.isConnected)renderActivityV34();
 }catch{button.disabled=false;button.textContent='Повторить загрузку'}
}
async function openMissingWishV138(id){
  if(!uuidV138.test(id))return;
  const stamp=accountStampV29(),view=viewCurrentV50;
  const valid=()=>accountCurrentV29(stamp)&&viewCurrentV50===view;
  try{
    await includeRequestsV138([id],valid);
    if(!valid())return;
    if(requests.some(r=>r.id===id))return showRequest(id);
    await showGoneWish(id,valid);
  }catch{if(valid())toast('Не удалось загрузить желание. Попробуй ещё раз.')}
}
/* 164.3.75 (аудит, п. 040): старая ссылка ведёт к живым желаниям той же категории. Сервер сообщает только состояние и id;
   сами желания загружаются обычным запросом. */
async function showGoneWish(id,valid){
  let gone={state:'gone',ids:[]};
  try{
    const {data,error}=await db.rpc('gimmi_similar_wishes',{p_request:id});
    if(error)throw error;
    gone=data;
    await includeRequestsV138(gone.ids,valid);
  }catch(error){gimmiCore.report('similar_wishes','pages-v138',error)}
  if(!valid())return;
  const text={
    closed:['Желание закрыто','Покупатель уже нашёл, что искал, или передумал.'],
    expired:['Срок желания истёк','Покупатель пока не подтвердил, что покупка ещё нужна.'],
    gone:['Желание недоступно','По этой ссылке его больше нет: желание скрыли или удалили.'],
  }[gone.state];
  const similar=gone.ids.map(x=>requests.find(r=>r.id===x)).filter(Boolean);
  const {html}=gimmiCore, all=similar.length?'btn ghost block':'btn block';
  const row=r=>html`<button type="button" class="similar-wish-v164" data-action="similar-wish" data-id="${r.id}">
<span class="similar-art-v164" aria-hidden="true">${html.raw(gimmiWishArtV159(r.category,r.title))}</span>
<span><b>${r.title}</b><small>${r.city||'Город не указан'} · до ${money(r.budget)}</small></span></button>`;
  const list=similar.length?html`<h3>Похожие желания</h3><div class="similar-v164">${similar.map(row)}</div>`:'';
  modal({title:text[0],body:html`<p>${text[1]}</p>${list}
<button class="${all}" type="button" data-main-action-v51 data-action="missing-catalog-v164">Смотреть все желания</button>
<button class="btn ghost block" type="button" data-action="missing-want-v164">Создать своё желание</button>`.toString()});
}
function filterPayloadV138(source,f){
  const group=categoryGroup(f.category);
  const categories=f.category?[f.category,...(f.category===group?.[1]?group[2]:[])]:[];
  const smartState=source==='catalog'?window.smartV138?.():null;
  const {smart=[],band=null,comp=null,map=false}=smartState||{};
  if((f.query||f.brand)&&!brandsReadyV164())loadBrandsV164().catch(e=>gimmiCore.report('brands','pages-v138',e));
  const query=directoryNormalize(f.query), canonical=searchWordsV149(query,false),brand=canonicalBrand(query);
  const named=query && directoryNormalize(brand)!==query?[brand,...(brandAliases[brand]||[])].map(directoryNormalize).filter(Boolean):[];
  // Новый аудит, п. 417: запрос из одних знаков («%», «_») слов не даёт — сервер ищет его буквально, как и список на экране.
  const aliases=named.length||canonical||!query?named:[query];
  return {terms:canonical.split(' ').filter(Boolean),aliases,categories,city:directoryNormalize(f.city),
    min:f.min||'',max:f.max||'',sort:source==='catalog'&&f.sort==='chance'?'priority':f.sort,smart,band:map?null:band,comp:map?null:comp,map,
    buyer_kind:source==='catalog'?window.corpFilterV145?.()||'':'',counts:map||comp!=null||smart.includes('zero'),auction:!!auctionFeedFilters[source]?.only,
    soon:!!auctionFeedFilters[source]?.soon,hidden:[...workspaceHidden],blocked:[...workspaceBlocks]};
}
async function addProductFilterV138(filter,f){
  if(!f.brand&&!f.model&&!Object.values(f.details||{}).some(Boolean))return;
  const kind=modelCategoryKind(f.category);
  if(f.model && kind)await lazyScriptV138(kind+'-model-data.js').catch(()=>{});
  const exact=!!(f.model&&modelRecord(f.category,f.brand,f.model));
  const brand=canonicalBrand(f.brand);
  const brands=brand?[brand,...(brandAliases[brand]||[])].map(directoryNormalize).sort((a,b)=>b.length-a.length):[];
  const details=Object.fromEntries(Object.entries(f.details||{}).filter(([,v])=>v).map(([k,v])=>[k,directoryNormalize(v)]));
  if(details.createdSince)filter.since=details.createdSince+'T00:00:00Z';
  filter.product={brands,details,model:directoryNormalize(f.model),exact,
    modelKey:exact?modelKeyForBrand(f.model,f.brand):modelSearchKey(f.model)};
}
function remoteResultsV138(source){
  if(!requestsReadyV138||!initialV138)return null;
  if(!remoteV138()&&!auctionFeedFilters[source].only&&!(source==='catalog'&&window.corpFilterV145?.())){
    const previous=pagesV138.get(source);
    if(previous){cancelPageV138(previous);pagesV138.delete(source)}
    return null;
  }
  const f=filterStateV54(source),filter=filterPayloadV138(source,f);
  const key=JSON.stringify([filter,f.brand,f.model,f.details]);
  let page=pagesV138.get(source);
  if(page?.key===key)return page;
  if(mode!==source)return null;
  if(page)cancelPageV138(page);
  const product=!!(f.brand||f.model||Object.values(f.details||{}).some(Boolean));
  const base=!product && !filter.terms.length&&!filter.aliases.length&&!filter.categories.length&&!filter.city&&!filter.min&&!filter.max
    &&(!filter.sort||filter.sort==='new')&&!filter.smart.length&&filter.band==null&&!filter.counts
    &&!filter.auction&&!filter.buyer_kind&&!filter.hidden.length&&!filter.blocked.length;
  page={source,key,filter,f,product,base,ids:base?[...initialV138.ids]:[],total:base?initialV138.total:null,
    offset:base?initialV138.ids.length:0,stamp:accountStampV29(),busy:!base,failed:false,controller:new AbortController()};
  if(base){
    const last=requests.find(r=>r.id===page.ids.at(-1));
    if(last)page.cursor={id:last.id,budget:last.budget,created_at:last.created_at};
  }
  pagesV138.set(source,page);
  if(!base)page.timer=setTimeout(()=>fetchNextV138(page),filter.terms.length?260:0);
  return page;
}
function pageRowsV138(page,rows){
  if(!page)return rows;
  const pool=new Map(rows.map(r=>[r.id,r]));
  return page.ids.map(id=>pool.get(id)).filter(Boolean);
}
function pageRepaintV138(source){
  if(source==='home'){
    renderHomeFeed();
    {const c=$('countRequests');if(c)c.textContent=totalWishesV138()+crowdHomeV43.length;}
  }
  else renderCatalog();
}
async function fetchNextV138(page,reload=false){
  const {source,stamp,filter,f,product}=page;
  const current=()=>pagesV138.get(source)===page&&accountCurrentV29(stamp);
  if(!current()||page.fetching)return;
  page.busy=page.fetching=true;
  page.failed=false;
  if(page.controller.signal.aborted)page.controller=new AbortController();
  try{
    if(product)await addProductFilterV138(filter,f);
    if(!current())return;
    const offset=reload?0:page.offset;
    const last=offset?page.cursor:null;
    const query=last?{...filter,after:last}:filter;
    const {data}=await pageQueryV138(db.rpc('gimi_catalog_v138',{p_filter:query,p_offset:offset}),page.controller);
    if(!current())return;
    if(!Array.isArray(data?.items)||!Number.isInteger(data.total)||(!last&&!data.items.length&&offset<data.total))throw Error();
    for(const a of data.activity||[])wishActivityV32.set(a.request_id,{...a,fetched:Date.now()});
    /* п. 523: желания, которые ждут за кнопкой «+N новых», следующая страница в ленту не приносит */
    const items=data.items.filter(r=>!feedV164.held.some(h=>h.id===r.id));
    mergeRowsV138(items);
    for(const s of data.auctions||[]){
      rememberAuctionSummary(s);
      auctionFeedSeen.set(s.request_id,Date.now());
    }
    const ids=[...new Set([...(reload?[]:page.next||page.ids),...items.map(r=>r.id)])];
    page.offset=offset+data.items.length;
    const tail=data.items.at(-1);
    if(tail)page.cursor={priority:tail.priority,id:tail.id,budget:tail.budget,created_at:tail.created_at};
    page.total=data.remaining==null?data.total:ids.length+data.remaining;
    page.cells=data.cells;
    /* п. 523: страница перечитывается на месте (want) — на экране прежний список, пока новый не дочитан до прежней длины */
    if(page.want>ids.length&&page.offset<page.total)page.next=ids;else{page.ids=ids;page.next=null}
  }catch{if(current()){page.failed=true;page.retryReload=reload}}
  finally{
    page.fetching=page.busy=false;
    if(current()&&!page.failed&&page.next)void fetchNextV138(page);
    else{page.want=0;if(current())pageRepaintV138(source)}
  }
}
function loadingPageV138(page){
  if(!page)return '';
  if(page.failed)return '<div class="empty page-more-v138">Не удалось загрузить желания. <button class="btn ghost" data-on-click="retryPageV138(\''+page.source+'\')">Повторить</button></div>';
  return page.busy?'<div role="status" class="loader page-more-v138">Загружаем желания…</div>':'';
}
function retryPageV138(source){
  const page=pagesV138.get(source);
  if(page && !page.busy){void fetchNextV138(page,!!page.retryReload);pageRepaintV138(source)}
}
function morePageV138(source,limit){
  const page=pagesV138.get(source);
  if(!page||page.busy||page.failed||page.offset>=page.total||page.ids.length>=limit)return;
  void fetchNextV138(page);
}
const moreObserverV138=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries)if(isIntersecting && target.isConnected && target.closest('.page.active') &&
    !target.disabled && !$('overlay').classList.contains('show')){
    moreObserverV138.unobserve(target);
    target.click();
  }
},{rootMargin:'0px 0px 220px'}):null;
const moreButtonsV138=new Map();
function observeMoreV138(host){
  if(!moreObserverV138)return;
  const old=moreButtonsV138.get(host);
  if(old)moreObserverV138.unobserve(old);
  const button=host.querySelector('[data-page-more-v138]');
  if(button){moreButtonsV138.set(host,button);moreObserverV138.observe(button)}
  else moreButtonsV138.delete(host);
}

// The filter sheet can preview a draft different from the applied filters.
const previewsV138=new Map();
function previewCountV138(source,f,button,note){
  const previous=previewsV138.get(source);
  if(previous)cancelPageV138(previous);
  if(!button.getClientRects().length){previewsV138.delete(source);return;}
  const stamp=accountStampV29(),entry={controller:new AbortController()};
  const current=()=>previewsV138.get(source)===entry && accountCurrentV29(stamp) &&
    button.isConnected && !button.disabled && !button.closest('[hidden]') && button.getClientRects().length > 0 &&
    (source==='home'||catalogKindV60==='wishes') && JSON.stringify(f)===JSON.stringify(filterStateV54(source,true));
  previewsV138.set(source,entry);
  button.textContent='Показать результаты';
  note.textContent='Ищем по всем открытым желаниям…';
  entry.timer=setTimeout(async()=>{
    if(!current())return;
    try{
      const filter=filterPayloadV138(source,f);
      await addProductFilterV138(filter,f);
      if(!current())return;
      const {data}=await pageQueryV138(db.rpc('gimi_catalog_v138',{p_filter:filter,p_offset:0}),entry.controller);
      if(!current())return;
      const groups=source==='home'&&!filter.auction?crowdShownV164().filter(c=>
        categoryMatches(c.category,f.category)&&cityMatchesRequest(c.city,f.city)&&
        requestSearchMatches(c,f.query)&&brandMatchesRequest(c,f.brand)&&modelMatchesRequest(c,f.model,f.brand)&&
        (!f.min||c.wanted_price!=null&&c.wanted_price>=Number(f.min))&&
        (!f.max||c.wanted_price!=null&&c.wanted_price<=Number(f.max))).length:0;
      button.textContent='Показать '+countWordV37(data.total+groups,'желание','желания','желаний');
      note.textContent='Количество обновляется при изменении фильтров.';
    }catch{if(current())note.textContent='Количество уточним при открытии списка.'}
  },300);
}

gimmiCore.actions.on('similar-wish',el=>showRequest(el.dataset.id));
gimmiCore.actions.on('missing-catalog-v164',()=>{closeModal();navigate('catalog')});
gimmiCore.actions.on('missing-want-v164',()=>{closeModal();wantV64()});
/* «3 желания»: слово нужно и ленте, и чатам (переехало из chat-catalog-v37.js — тот загружается вместе с окнами). */
function countWordV37(n, one, few, many) {
  const v = Math.abs(Number(n) || 0),
    t = v % 100;
  return n + ' ' + (t >= 11 && t <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many);
}
