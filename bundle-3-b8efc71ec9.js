/* gimi-v57.js */
// Gimi usability: keep state per account and never queue payments/messages offline.
let populationChannelV57=null,populationStampV57=null,populationDataV57=null,populationBusyV57=false,populationLiveV57=false,undoV57=null;
function populationMarkupV57(){return '<section class="population-v57" aria-label="Сообщество Гими"><h3>Сообщество Гими</h3><div><p><strong data-population-users-v57>—</strong><span>Пользователей</span></p><p><strong data-population-sellers-v57>—</strong><span>Продавцов</span></p></div><p class="small muted" data-population-status-v57 role="status">Получаем данные…</p><details><summary>Как считаем</summary><p>Пользователи — зарегистрированные аккаунты без блокировки и запроса удаления. Продавцы — пользователи с предложением или активным магазином. Это общее число, не число людей онлайн.</p></details><button class="mini-link" type="button" onclick="loadPopulationV57()">Обновить счётчики</button></section>'}
function paintPopulationV57(){const host=document.querySelector('.population-v57');if(!host)return;for(const[key,value]of [['users',populationDataV57?.users_count],['sellers',populationDataV57?.sellers_count]])host.querySelector('[data-population-'+key+'-v57]').textContent=Number.isSafeInteger(Number(value))&&value!=null?Number(value).toLocaleString('ru-RU'):'—';host.querySelector('[data-population-status-v57]').textContent=navigator.onLine===false?'Нет сети · значения могут быть неактуальны':populationDataV57?(populationLiveV57?'Обновляются при изменении данных':'Последние полученные данные · обновляем каждые 30 секунд'):populationBusyV57?'Получаем данные…':'Не удалось получить значения. Попробуй обновить.'}
async function loadPopulationV57(){if(!user||!db||populationBusyV57||navigator.onLine===false)return;const stamp=accountStampV29();populationBusyV57=stamp;try{const{data,error}=await db.from('gimi_population_v57').select('users_count,sellers_count,updated_at').eq('id',true).single();if(error)throw error;if(!accountCurrentV29(stamp))return;if(data&&Number.isSafeInteger(Number(data.users_count))&&Number.isSafeInteger(Number(data.sellers_count))){if(!populationDataV57||Date.parse(data.updated_at)>=Date.parse(populationDataV57.updated_at))populationDataV57=data}}catch{if(accountCurrentV29(stamp))populationLiveV57=false}finally{if(populationBusyV57===stamp)populationBusyV57=false;if(accountCurrentV29(stamp))paintPopulationV57()}}
function stopPopulationV57(){const channel=populationChannelV57;populationChannelV57=null;populationStampV57=null;populationDataV57=null;populationBusyV57=false;populationLiveV57=false;if(channel&&db?.removeChannel)void Promise.resolve(db.removeChannel(channel)).catch(()=>{})}
function startPopulationV57(){if(!user||!db)return;const stamp=accountStampV29();if(populationStampV57===stamp){paintPopulationV57();if(!populationDataV57)void loadPopulationV57();return}stopPopulationV57();populationStampV57=stamp;try{populationChannelV57=db.channel('gimi-population-v57-'+user.id).on('postgres_changes',{event:'UPDATE',schema:'public',table:'gimi_population_v57',filter:'id=eq.true'},()=>{if(accountCurrentV29(stamp))void loadPopulationV57()}).subscribe(status=>{if(!accountCurrentV29(stamp))return;populationLiveV57=status==='SUBSCRIBED';paintPopulationV57();if(populationLiveV57)void loadPopulationV57()})}catch{populationLiveV57=false}void loadPopulationV57()}
const profileBaseV57=renderProfile;renderProfile=function(){const result=profileBaseV57();if(user&&configured&&$('profileContent')&&!$('profileContent').querySelector('.population-v57')){$('profileContent').insertAdjacentHTML('beforeend',populationMarkupV57());startPopulationV57();paintPopulationV57()}return result};
function contextKeyV57(){return 'gimi_context_v57_'+(user?.id||'guest')}
function saveContextV57(){if(typeof mode==='undefined')return;try{const positions={};for(const page of ['home','catalog','activity','crowd']){const state=pageMemoryV36.get(accountStampV29()+':'+page);if(state)positions[page]=state}sessionStorage.setItem(contextKeyV57(),JSON.stringify({at:Date.now(),home:filterStateV54('home'),catalog:filterStateV54('catalog'),positions,limit:homeFeedLimitV29,auction:auctionFeedFilters,activity:{tab:activityMode,archive:activityArchiveV34,role:activityRoleV34,offset:activityPageV34}}))}catch{/* Browsing still works without session storage. */}}
function readContextV57(){try{const s=JSON.parse(sessionStorage.getItem(contextKeyV57())||'null');return s&&Date.now()-s.at<24*3600000?s:null}catch{return null}}
function restoreContextV57(){const s=readContextV57();if(!s)return;const h=s.home||{},c=s.catalog||{};if(['requests','offers','deals','favorites','crowd'].includes(s.activity?.tab))activityMode=s.activity.tab;if(typeof s.activity?.archive==='boolean')activityArchiveV34=s.activity.archive;if(['buyer','seller'].includes(s.activity?.role))activityRoleV34=s.activity.role;if(Number.isInteger(s.activity?.offset)&&s.activity.offset>=0&&s.activity.offset<10000)activityPageV34=s.activity.offset;for(const[id,key]of [['homeFeedSearch','query'],['homeCityV231','city'],['homeMinV231','min'],['homeMaxV231','max']])if($(id)&&typeof h[key]==='string')$(id).value=h[key].slice(0,200);homeCategorySelectedV232=typeof h.category==='string'?h.category:'';homeBrandFilter=typeof h.brand==='string'?h.brand:'';homeModelFilter=typeof h.model==='string'?h.model:'';homeSortSelectedV232=['new','cheap','expensive'].includes(h.sort)?h.sort:'new';for(const key of ['category','city','brand','model','min','max','sort'])if(typeof c[key]==='string')catalogFilterV2321[key]=c[key].slice(0,200);if(c.details&&typeof c.details==='object')catalogFilterV2321.details=c.details;if($('search')&&typeof c.query==='string')$('search').value=c.query.slice(0,200);if(Number.isInteger(s.limit)&&s.limit>=20&&s.limit<=1000)homeFeedLimitV29=s.limit;for(const page of ['home','catalog','activity','crowd'])if(s.positions?.[page]&&Number.isFinite(s.positions[page].y))pageMemoryV36.set(accountStampV29()+':'+page,s.positions[page]);for(const source of ['home','catalog'])for(const key of ['only','soon'])if(typeof s.auction?.[source]?.[key]==='boolean')auctionFeedFilters[source][key]=s.auction[source][key]}
const rememberBaseV57=rememberPageV36;rememberPageV36=function(page){rememberBaseV57(page);saveContextV57()};
const accountBaseV57=setAccountV29;setAccountV29=function(next){const changed=(next?.id||null)!==(user?.id||null);if(changed){rememberPageV36(mode);stopPopulationV57();clearUndoV57()}const result=accountBaseV57(next);if(changed){clearContextFieldsV57();restoreContextV57()}return result};
function offerUndoV57(message,work){clearUndoV57();const host=document.createElement('aside');host.className='undo-v57';host.setAttribute('role','status');const label=document.createElement('span');label.textContent=message;const button=document.createElement('button');button.type='button';button.className='btn ghost';button.textContent='Отменить';host.append(label,button);document.body.append(host);const item=undoV57={host,stamp:accountStampV29(),timer:setTimeout(()=>{if(undoV57===item)clearUndoV57()},10000)};button.onclick=async()=>{if(button.disabled||!accountCurrentV29(item.stamp))return;button.disabled=true;try{await work();if(accountCurrentV29(item.stamp)&&undoV57===item){clearUndoV57();toast('Действие отменено')}}catch(e){if(accountCurrentV29(item.stamp)){button.disabled=false;label.textContent=e.message||'Не удалось отменить. Попробуй ещё раз.'}}}}
function clearUndoV57(){if(!undoV57)return;clearTimeout(undoV57.timer);undoV57.host.remove();undoV57=null}
const favoriteBaseV57=socialToggleFavorite;socialToggleFavorite=async function(id,open=true){const stamp=accountStampV29(),saved=favorites.has(id);await favoriteBaseV57(id,open);if(saved&&accountCurrentV29(stamp)&&!favorites.has(id))offerUndoV57('Удалено из избранного',async()=>{if(favorites.has(id))return;if(user)await socialRpc('favorite_set',{id,saved:true});if(!accountCurrentV29(stamp))return;favorites.add(id);localStorage.setItem('hochu_favorites_'+(user?.id||'guest'),JSON.stringify([...favorites]));renderHomeFeed();renderCatalog();if(mode==='activity')renderActivity()})};
const crowdFavoriteBaseV57=toggleCrowdFavoriteV45;toggleCrowdFavoriteV45=async function(id){const stamp=accountStampV29(),saved=crowdSavedV45.has(id);await crowdFavoriteBaseV57(id);if(saved&&accountCurrentV29(stamp)&&!crowdSavedV45.has(id))offerUndoV57('Группа удалена из избранного',async()=>{if(crowdSavedV45.has(id))return;if(user)await crowdFavoritesRpcV45('set',{id,saved:true});if(!accountCurrentV29(stamp))return;crowdSavedV45.add(id);if(!user)localStorage.setItem('hochu_crowd_favorites_guest_v45',JSON.stringify([...crowdSavedV45]));paintCrowdFavoritesV45();if(mode==='activity')renderActivity()})};
const hideBaseV57=hideDiscoveryRequest;hideDiscoveryRequest=async function(id,button){const stamp=accountStampV29(),hidden=workspaceHidden.has(id);await hideBaseV57(id,button);if(!hidden&&accountCurrentV29(stamp)&&workspaceHidden.has(id))offerUndoV57('Желание скрыто',async()=>{await workspaceRpc('hide_set',{request_id:id,hidden:false});if(!accountCurrentV29(stamp))return;workspaceHidden.delete(id);renderHomeFeed();renderCatalog();renderMatches()})};
function retryConnectionV57(){if(navigator.onLine===false)return toast('Подключись к интернету и повтори');return refreshAll()}
function updateConnectionV57(){let host=$('connectionV57');if(!host){host=document.createElement('aside');host.id='connectionV57';host.className='connection-v57';host.setAttribute('role','status');document.querySelector('header').after(host)}host.hidden=navigator.onLine!==false;if(!host.hidden)host.innerHTML='<span>Нет интернета. Показаны ранее загруженные данные.</span><button type="button" class="mini-link" onclick="retryConnectionV57()">Повторить</button>';paintPopulationV57()}
function enhanceEmptyV57(){for(const empty of document.querySelectorAll('#homeRequests>.empty,#catalogRequests>.empty,#activityContent>.empty,#crowdList>.empty')){if(empty.dataset.guidedV57)continue;empty.dataset.guidedV57='true';if(empty.querySelector('button,a'))continue;const where=empty.closest('.page')?.id;const hint=document.createElement('p');hint.className='small muted';hint.textContent=where==='home'||where==='catalog'?'Попробуй изменить условия поиска или опубликовать своё желание.':'Здесь появятся твои объявления и сохранённые варианты.';const button=document.createElement('button');button.type='button';button.className='btn ghost';if(where==='home'||where==='catalog'){button.textContent='Сбросить поиск';button.onclick=()=>where==='home'?resetHomeFiltersV231():clearCatalogSearchV57()}else{button.textContent=where==='crowd'?'Создать группу':'Открыть каталог';button.onclick=()=>where==='crowd'?newCrowdV200():navigate('catalog')}empty.append(hint,button)}}
window.addEventListener('offline',updateConnectionV57);window.addEventListener('online',()=>{updateConnectionV57();void loadPopulationV57();toast('Соединение восстановлено. Можно обновить данные.')});window.addEventListener('pagehide',()=>{rememberPageV36(mode);saveContextV57()});
setInterval(()=>{if(user&&mode==='profile'&&document.visibilityState==='visible')void loadPopulationV57()},30000);
let emptyQueuedV57=false;new MutationObserver(records=>{if(records.every(r=>r.target.closest?.('.population-v57,.undo-v57,#connectionV57')))return;if(emptyQueuedV57)return;emptyQueuedV57=true;queueMicrotask(()=>{emptyQueuedV57=false;enhanceEmptyV57()})}).observe(document.body,{subtree:true,childList:true});
function startGimiV57(){restoreContextV57();updateConnectionV57();enhanceEmptyV57();if(user&&configured&&!document.querySelector('.population-v57'))renderProfile()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startGimiV57,{once:true});else startGimiV57();

let feedFailedV57=false;const connectionBaseV57=updateConnectionV57;updateConnectionV57=function(){connectionBaseV57();if(feedFailedV57&&navigator.onLine!==false){const host=$('connectionV57');host.hidden=false;host.innerHTML='<span>Не удалось обновить. Показаны последние загруженные данные.</span><button class="mini-link" type="button" onclick="retryConnectionV57()">Повторить</button>'}};function feedFailureV57(){feedFailedV57=true;updateConnectionV57()}function feedHealthyV57(){feedFailedV57=false;updateConnectionV57()}

function clearCatalogSearchV57(){Object.assign(catalogFilterV2321,{category:'',city:'',brand:'',model:'',min:'',max:'',sort:'new',details:{}});if($('search'))$('search').value='';auctionFeedFilters.catalog.only=false;auctionFeedFilters.catalog.soon=false;renderCatalog()}

const specsBaseV57=compactSpecsV5101;compactSpecsV5101=function(rows){const seen=new Set();return specsBaseV57(rows.filter(([label,value])=>{const key=String(label).trim().toLocaleLowerCase('ru')+'\u0000'+String(value).trim().toLocaleLowerCase('ru');if(seen.has(key))return false;seen.add(key);return true}))};

function clearContextFieldsV57(){for(const id of ['homeFeedSearch','homeCityV231','homeMinV231','homeMaxV231','search'])if($(id))$(id).value='';homeCategorySelectedV232='';homeBrandFilter='';homeModelFilter='';homeSortSelectedV232='new';homeFeedLimitV29=20;catalogDraftV2321=null;Object.assign(catalogFilterV2321,{category:'',city:'',brand:'',model:'',min:'',max:'',sort:'new',details:{}});for(const source of ['home','catalog']){auctionFeedFilters[source].only=false;auctionFeedFilters[source].soon=false}}

;
/* decision-v58.js */
// Search and decision helpers use the same listings, selection RPC and permission checks.
function queryCanonicalV58(value){return String(value||'').replace(/айфон(?:ы|а|ов)?/gi,'iPhone ').replace(/самсун[гк]/gi,'Samsung').replace(/сяоми|ксяоми/gi,'Xiaomi').replace(/эпп?л/gi,'Apple').replace(/\s+/g,' ').trim()}
const searchBaseV58=requestSearchMatches;requestSearchMatches=function(r,q){const canonical=queryCanonicalV58(q);if(searchBaseV58(r,canonical))return true;const tokens=directoryNormalize(canonical).split(' ').filter(Boolean),text=directoryNormalize([r.title,r.description,r.category,r.city].join(' '));return tokens.length>1&&tokens.every(t=>text.includes(t))};
function oneTypoV58(a,b){if(Math.abs(a.length-b.length)>1)return false;let i=0,j=0,errors=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue}if(++errors>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++}return errors+(i<a.length||j<b.length?1:0)<=1}
function suggestionsV58(query){const key=directoryNormalize(query);if(!key)return[];const values=[],seen=new Set(),add=(value,kind)=>{const id=kind+':'+directoryNormalize(value);if(!seen.has(id)){seen.add(id);values.push({value,kind})}};const canonical=queryCanonicalV58(query);if(directoryNormalize(canonical)!==key)add(canonical,'query');for(const [,parent,children]of categoryTree)for(const value of[parent,...children])if(directoryNormalize(value).includes(key))add(value,'category');for(const brand of searchBrands(query,'',4))add(brand,'brand');const models=[...new Set(requests.map(r=>offerField(r.description,'Модель')).filter(Boolean))];for(const model of models)if(directoryNormalize(model).includes(directoryNormalize(canonical)))add(model,'model');if(!values.length&&key.length>=4)for(const term of ['iPhone','Samsung','Xiaomi','Canon','ноутбук','телефон',...models])if(oneTypoV58(key,directoryNormalize(term)))add(term,'query');return values.slice(0,6)}
function bindSearchV58(input,source){if(!input||input.dataset.smartV58)return;input.dataset.smartV58='true';const wrapper=document.createElement('div');wrapper.className='smart-search-v58';input.before(wrapper);wrapper.append(input);const list=document.createElement('div');list.className='search-suggestions-v58';list.id=input.id+'SuggestionsV58';list.setAttribute('role','listbox');list.hidden=true;wrapper.append(list);input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',list.id);input.setAttribute('aria-expanded','false');input.autocomplete='off';let rows=[],selected=-1;
 const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');selected=-1};const apply=row=>{if(row.kind==='category'){if(source==='home')homeCategorySelectedV232=row.value;else catalogFilterV2321.category=row.value;input.value=''}else input.value=row.value;close();source==='home'?renderHomeFeed():renderCatalog();input.focus();close()};const draw=()=>{rows=suggestionsV58(input.value);selected=-1;list.replaceChildren();for(const[rowIndex,row]of rows.entries()){const button=document.createElement('button');button.type='button';button.id=list.id+'-'+rowIndex;button.setAttribute('role','option');button.setAttribute('aria-selected','false');const strong=document.createElement('span');strong.textContent=row.value;const small=document.createElement('small');small.textContent={category:'Категория',brand:'Бренд',model:'Модель',query:'Вариант поиска'}[row.kind];button.append(strong,small);button.onmousedown=e=>e.preventDefault();button.onclick=()=>apply(row);list.append(button)}list.hidden=!rows.length;input.setAttribute('aria-expanded',String(!!rows.length))};input.addEventListener('input',draw);input.addEventListener('focus',draw);input.addEventListener('blur',close);input.addEventListener('keydown',e=>{if(e.key==='Escape')return close();if(list.hidden)return;if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();selected=selected<0?(e.key==='ArrowDown'?0:rows.length-1):(selected+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;for(const[b,index]of [...list.children].map((b,index)=>[b,index]))b.setAttribute('aria-selected',String(index===selected));input.setAttribute('aria-activedescendant',list.children[selected].id)}else if(e.key==='Enter'&&selected>=0){e.preventDefault();apply(rows[selected])}})}
function nextWishV58(r){const d=deals.find(d=>d.request_id===r.id);if(d)return d.status==='completed'?'Сделка завершена. Можно оставить отзыв.':d.status==='cancelled'?'Сделка отменена. Подробности сохранены.':'Продавец выбран. Согласуй дату и условия в этапах сделки.';if(r.status!=='open')return 'Желание закрыто. Его история сохранена.';if(requestLifetimeExpired(r))return 'Срок актуальности истёк. Подтверди желание, если покупка ещё нужна.';const list=offers.filter(o=>o.request_id===r.id);return r.buyer_id===user?.id?list.length?'Сравни предложения и уточни доставку перед выбором продавца.':'Ждём предложений продавцов. Новые отклики появятся в уведомлениях.':myOfferForRequest(r.id)?'Предложение отправлено. Уточнения покупателя появятся в переписке.':'Проверь характеристики и предложи свой вариант.'}
function nextMarkupV58(r){return `<aside class="next-step-v58"><b>Следующий шаг</b><p>${esc(nextWishV58(r))}</p></aside>`}
function comparisonPickV58(o){const r=requests.find(r=>r.id===o.request_id);if(!r||r.buyer_id!==user?.id||offers.filter(x=>x.request_id===r.id).length<2)return '';return `<label class="comparison-choice-v58"><input type="checkbox" value="${esc(o.id)}" ${comparisonOfferIds.has(o.id)?'checked':''} onchange="toggleComparisonForV58(this,'${r.id}')"> В сравнение</label>`}
function comparisonPriceV58(o){const r=requests.find(r=>r.id===o.request_id);if(!r||r.buyer_id!==user?.id||offers.filter(x=>x.request_id===r.id).length<2)return '';return `<button class="mini-link" type="button" data-compare-count-v58 data-compare-request-v58="${r.id}" onclick="comparisonRequestId='${r.id}';openOfferComparison()" ${comparisonRequestId!==r.id||comparisonOfferIds.size<2?'disabled':''}>Сравнить (${comparisonRequestId===r.id?comparisonOfferIds.size:0}/3)</button>`}
const compactOfferBaseV58=compactOfferCardV34;compactOfferCardV34=function(o,r,d,mine){let html=compactOfferBaseV58(o,r,d,mine);return html.replace('<div class="offer-summary-total-v50">','<div class="offer-summary-total-v50">'+comparisonPickV58(o)).replace('<dl>',comparisonPriceV58(o)+'<dl>')};
const toggleComparisonBaseV58=toggleOfferComparison;toggleOfferComparison=function(input){toggleComparisonBaseV58(input);for(const b of document.querySelectorAll('[data-compare-count-v58]')){const count=b.dataset.compareRequestV58===comparisonRequestId?comparisonOfferIds.size:0;b.textContent='Сравнить ('+count+'/3)';b.disabled=count<2}for(const box of document.querySelectorAll('.comparison-choice-v58 input'))box.checked=comparisonOfferIds.has(box.value)};
function selectionSummaryV58(o,r){const goods=offerGoodsCategory(r.category),cost=goods?offerShippingCost(o):0,n=quantityForV55(r);return `<section class="selection-summary-v58"><h3>${esc(r.title)}</h3><dl><div><dt>Количество</dt><dd>${n} ${goods?'шт.':'заказ'}</dd></div><div><dt>Цена продавца</dt><dd>${money(o.price)}</dd></div>${goods?`<div><dt>Доставка</dt><dd>${cost===null?'Нужно согласовать':money(cost)}</dd></div>`:''}<div><dt>Итого</dt><dd><b>${cost===null?'Пока неизвестно':money(Number(o.price)+cost)}</b></dd></div></dl>${cost===null?'<p class="notice small">Доставка не указана. Итоговая сумма может быть выше цены товара — уточни её в чате.</p>':''}${offerStatusMarkupV55(o)}<p class="small muted">Выбор закрывает желание для новых предложений. Оплата и получение не подтверждаются автоматически.</p></section>`}
let selectionSnapshotV58=null;function selectionExpectedV58(id){if(selectionSnapshotV58?.id!==id||!accountCurrentV29(selectionSnapshotV58.stamp))throw Error('Открой сводку стоимости заново');return selectionSnapshotV58}
const selectBaseV58=selectOffer,selectChatBaseV58=selectOfferFromChat;
function openSelectionV58(id,chat=false){if(!requireAuth())return;const o=offers.find(o=>o.id===id),r=requests.find(r=>r.id===o?.request_id);if(!o||r?.buyer_id!==user.id)return toast('Выбор доступен покупателю');if(deals.some(d=>d.request_id===r.id))return toast('Продавец уже выбран');const reason=offerUnavailableV55(o);if(reason)return toast(reason);selectionSnapshotV58={id,price:o.price,description:o.description||'',stamp:accountStampV29()};enterViewV50('selection:'+id,()=>openSelectionV58(id,chat));modal({title:'Проверь общую стоимость',body:selectionSummaryV58(o,r)+`<button class="btn block" type="button" data-main-action-v51 onclick="confirmSelectionV58('${id}',${chat},this)">Выбрать этого продавца</button><button class="btn ghost block" type="button" onclick="openChat('${id}')">Уточнить в чате</button>`})}
selectOffer=function(id){return openSelectionV58(id,false)};selectOfferFromChat=function(id){return openSelectionV58(id,true)};
async function confirmSelectionV58(id,chat,button){if(button.disabled)return;button.disabled=true;try{return await(chat?selectChatBaseV58:selectBaseV58)(id)}finally{if(button.isConnected)button.disabled=false}}
const matchBaseV58=matchCard;matchCard=function(item){const html=matchBaseV58(item);return html.replace(/<span class="match-score">[\s\S]*?<\/span>/,'<span class="chip">По твоим условиям</span>').replace('<span class="chip">Рейтинг правил</span>','<span class="small muted">Бюджет покупателя</span>').replace('<div class="match-tags">','<p class="small muted">Почему в подборке:</p><div class="match-tags">')};
// Small cover images; original signed links are preserved for full-screen viewing.
const thumbnailCacheV58=new Map();let thumbnailStampV58=null;
async function coverUrlV58(bucket,path){const stamp=accountStampV29();if(thumbnailStampV58!==stamp){thumbnailCacheV58.clear();thumbnailStampV58=stamp}const key=bucket+':'+path,prior=thumbnailCacheV58.get(key);if(prior&&prior.at>Date.now()-180000)return prior.failed?null:prior.promise;const promise=db.storage.from(bucket).createSignedUrl(path,300,{transform:{width:640,height:400,resize:'cover',quality:65}}).then(r=>r.error?null:r.data?.signedUrl).catch(()=>null);thumbnailCacheV58.set(key,{at:Date.now(),promise});return promise}
function setRequestPhotoSourceV58(image,record){image.dataset.originalSrcV58=record.url;const cover=image.closest('.request-cover');if(!cover){image.src=record.url;return}const stamp=accountStampV29();const load=async()=>{const thumbnail=await coverUrlV58('hochu-request-images',image.dataset.requestPhoto);if(!image.isConnected||!accountCurrentV29(stamp))return;const originalError=image.onerror;image.onerror=()=>{const cached=thumbnailCacheV58.get('hochu-request-images:'+image.dataset.requestPhoto);if(cached)cached.failed=true;image.onerror=originalError;image.src=record.url};image.src=thumbnail||record.url;image.hidden=false};if(typeof IntersectionObserver==='undefined')return void load();if(image.dataset.coverObservedV58===record.url)return;image.dataset.coverObservedV58=record.url;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();void load()}},{rootMargin:'250px'});observer.observe(cover)}
function startDecisionV58(){bindSearchV58($('homeFeedSearch'),'home');bindSearchV58($('search'),'catalog')}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startDecisionV58,{once:true});else startDecisionV58();

const drawOffersBaseV58=drawDetailedRequestOffers;drawDetailedRequestOffers=function(id,host){const result=drawOffersBaseV58(id,host),r=requests.find(r=>r.id===id),note=$('modal')?.querySelector('.next-step-v58 p');if(r&&note)note.textContent=nextWishV58(r);return result};
async function setCrowdCoverV58(image,path,original){image.dataset.originalSrcV58=original;if(!image.closest('.crowd-cover-v44')){image.src=original;return}const stamp=accountStampV29(),thumbnail=await coverUrlV58(crowdBucketV43,path);if(!image.isConnected||!accountCurrentV29(stamp))return;image.onerror=()=>{const cached=thumbnailCacheV58.get(crowdBucketV43+':'+path);if(cached)cached.failed=true;image.onerror=null;image.src=original};image.src=thumbnail||original}

function toggleComparisonForV58(input,id){if(comparisonRequestId!==id){comparisonOfferIds.clear();comparisonRequestId=id}toggleOfferComparison(input)}

function fallbackPreviewV58(image){const cached=thumbnailCacheV58.get('hochu-offer-images:'+image.dataset.previewPathV58);if(cached)cached.failed=true;image.onerror=null;if(image.dataset.originalSrcV58)image.src=image.dataset.originalSrcV58}

;
/* buyer-v58.js */
async function buyerRpcV58(action='quota'){const{data,error}=await db.rpc('gimi_buyer_v58',{p_action:action});if(error)throw error;return data}
function quotaMarkupV58(s){return `<strong>${Number(s.remaining)} из ${Number(s.limit)} публикаций осталось</strong><p>${s.plan==='paid'?'Подписка · 25 публикаций на 30 дней':'Бесплатно · '+Number(s.limit)+' публикаций в календарный месяц'}</p><p>Покупки, «Вместе» и бесплатная помощь считаются вместе. Закрытие и удаление не возвращают лимит; редактирование не расходует его.</p><p>Период до ${esc(new Date(s.period_end).toLocaleString('ru-RU',{timeZone:'Asia/Yekaterinburg',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))} · Екатеринбург</p>`}
async function loadQuotaIntoV58(host){if(!host||!user)return;const stamp=accountStampV29();host.textContent='Проверяем доступные публикации…';try{const s=await buyerRpcV58();if(!accountCurrentV29(stamp)||!host.isConnected)return;if(!s||!Number.isFinite(Number(s.remaining)))throw Error('Данные недоступны');host.innerHTML=quotaMarkupV58(s)+`<button type="button" class="btn ghost" onclick="openBuyerSubscriptionV58()">${s.plan==='paid'?'Моя подписка':'Подписка покупателя · 199 ₽'}</button>`}catch{if(accountCurrentV29(stamp)&&host.isConnected)host.innerHTML='<p>Не удалось получить лимит. При публикации сервер проверит доступные места.</p><button type="button" class="mini-link" onclick="loadQuotaIntoV58(this.parentElement)">Повторить</button>'}}
function attachQuotaV58(){if(!user)return;const form=$('modal')?.querySelector('form');if(!form||!form.elements.title||!form.elements.city||form.querySelector('.buyer-quota-v58'))return;const box=document.createElement('aside');box.className='buyer-quota-v58';form.prepend(box);void loadQuotaIntoV58(box)}
for(const name of ['openRequestEditor','newCrowdV200','openKindnessCreate']){const original=window[name];window[name]=function(...args){const result=original(...args);if(name!=='openRequestEditor'||!args[0])attachQuotaV58();return result}}
const profileBaseV58=renderProfile;renderProfile=function(){const result=profileBaseV58();if(user&&configured&&$('profileContent')){const box=document.createElement('section');box.className='buyer-quota-v58';box.setAttribute('aria-label','Мой лимит публикаций');$('profileContent').append(box);void loadQuotaIntoV58(box)}return result};
async function openBuyerSubscriptionV58(){if(!requireAuth())return;const stamp=accountStampV29();enterViewV50('buyer-subscription',()=>openBuyerSubscriptionV58());modal({title:'Подписка покупателя',body:'<section id="buyerSubscriptionV58" data-workspace-private>Загрузка…</section>'});const host=$('buyerSubscriptionV58');try{const[s,billing]=await Promise.all([buyerRpcV58(),paymentCallV35('status').catch(()=>({enabled:false}))]);if(!accountCurrentV29(stamp)||!host.isConnected)return;host.innerHTML=`<div class="buyer-quota-v58">${quotaMarkupV58(s)}</div><h3>199 ₽ · 25 новых публикаций на 30 дней</h3><p>Без автопродления и автоматических списаний. Все три типа объявлений используют общий лимит.</p><p class="small muted">Подключение выполняется после проверки реальной оплаты владельцем площадки.</p><p class="small muted">25 публикаций считаются с момента подключения оплаченной подписки. Во время подписки бесплатный лимит не используется. После окончания снова действует бесплатный календарный месяц. Неиспользованные платные публикации не переносятся.</p>${billing.enabled?'<p class="small muted">Заказ и условия подключения будут показаны до оплаты.</p>':'<p class="notice">Приём оплаты пока не подключён. Можно оставить заявку; деньги сейчас не списываются.</p>'}<button type="button" class="btn block" data-main-action-v51 onclick="createBuyerOrderV58(this)" ${!s.plan_enabled||s.plan==='paid'&&s.remaining>0?'disabled':''}>${s.plan==='paid'&&s.remaining>0?'Подписка уже активна':billing.enabled?'Оформить подписку за 199 ₽':'Оставить заявку на подписку'}</button><button type="button" class="btn ghost block" onclick="openBuyerOrdersV58()">Мои заказы и оплаты</button>`}catch(e){if(accountCurrentV29(stamp)&&host.isConnected)host.textContent=e.message||'Не удалось получить подписку'}}
async function createBuyerOrderV58(button){return workspaceBusy(button,async actor=>{const data=await buyerRpcV58('order');if(user?.id===actor)await openTariffOrderV35(data.id)})}
async function openBuyerOrdersV58(){if(!requireAuth())return;const stamp=accountStampV29();enterViewV50('buyer-orders',()=>openBuyerOrdersV58());modal({title:'Заказы подписки',body:'<section id="buyerOrdersV58">Загрузка…</section>'});const host=$('buyerOrdersV58');try{const s=await tariffRpcV35('load');if(!accountCurrentV29(stamp)||!host.isConnected)return;const orders=s.orders.filter(o=>o.snapshot?.lines?.some(l=>l.code==='buyer_month'));host.innerHTML=orders.map(o=>`<article class="card"><b>${esc(tariffStatusesV35[o.status]||o.status)}</b><p>199 ₽ · 25 публикаций на 30 дней</p><button type="button" class="btn ghost" onclick="openTariffOrderV35('${o.id}')">Открыть заказ</button></article>`).join('')||'<p class="empty">Заказов подписки пока нет.</p>'}catch(e){if(accountCurrentV29(stamp)&&host.isConnected)host.textContent=e.message}}
// Keep the buyer product out of the seller's custom tariff selector; orders remain visible.
const tariffBaseV58=tariffRpcV35;tariffRpcV35=async function(action,data={}){const result=await tariffBaseV58(action,data);if(action==='load'&&Array.isArray(result?.catalog))return {...result,catalog:result.catalog.filter(c=>c.code!=='buyer_month')};return result};

;
/* journey-v59.js */
async function journeyRpcV59(action,data={}){const r=await db.rpc('gimi_journey_v59',{p_action:action,p_data:data});if(r.error)throw r.error;return r.data}
const buyerBaseV59=buyerRpcV58;buyerRpcV58=function(action='quota'){return action==='quota'?journeyRpcV59('quota'):buyerBaseV59(action)};
quotaMarkupV58=function(s){const b=s.by_kind,valid=b&&['wish','crowd','kindness'].every(k=>Number.isSafeInteger(Number(b[k]))&&Number(b[k])>=0)&&Number(b.wish)+Number(b.crowd)+Number(b.kindness)===Number(s.used),date=new Date(s.period_end).toLocaleString('ru-RU',{timeZone:'Asia/Yekaterinburg',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});return `<strong>Использовано ${Number(s.used)} из ${Number(s.limit)}</strong><p>Осталось ${Number(s.remaining)} публикаций · ${s.plan==='paid'?'подписка':'бесплатно'}</p>${valid?`<dl class="quota-breakdown-v59"><div><dt>Покупки</dt><dd>${Number(b.wish)}</dd></div><div><dt>Совместные покупки</dt><dd>${Number(b.crowd)}</dd></div><div><dt>Помощь</dt><dd>${Number(b.kindness)}</dd></div></dl>`:'<p class="small muted">Подробная разбивка пока недоступна.</p>'}<p>${s.plan==='paid'?'Пакет действует до':'Бесплатный лимит обновится'} ${esc(date)} · Екатеринбург</p>${s.remaining>0&&s.remaining<=2?`<p class="quota-warning-v59" role="status">Осталось ${Number(s.remaining)} ${Number(s.remaining)===1?'место':'места'}. Можно сохранить черновик и опубликовать позже.</p>`:s.remaining===0?'<p class="quota-warning-v59">Свободных мест нет. Черновики и работа с уже опубликованными записями доступны.</p>':''}<p class="small muted">Покупки, «Совместные покупки» и бесплатная помощь используют общий лимит. Закрытие и удаление не возвращают место, редактирование его не расходует.</p>`};
async function loadReminderPreferencesV59(host){const stamp=accountStampV29();try{const s=await journeyRpcV59('preferences');if(typeof s?.enabled!=='boolean')throw Error('Настройка недоступна');if(!accountCurrentV29(stamp)||!host.isConnected)return;host.innerHTML=`<label><input type="checkbox" ${s.enabled?'checked':''}> Напоминать о незавершённой сделке</label><p class="small muted">В колокольчике сайта — одно уведомление на сделку после трёх суток без смены этапа. Напоминания о согласованной дате остаются отдельными.</p><p role="status"></p>`;const input=host.querySelector('input');input.onchange=async()=>{input.disabled=true;try{await journeyRpcV59('preferences_set',{enabled:input.checked});if(accountCurrentV29(stamp)&&host.isConnected)host.querySelector('[role=status]').textContent='Настройка сохранена'}catch(e){if(accountCurrentV29(stamp)&&host.isConnected){input.checked=!input.checked;host.querySelector('[role=status]').textContent=e.message||'Не удалось сохранить'}}finally{if(input.isConnected)input.disabled=false}}}catch{if(accountCurrentV29(stamp)&&host.isConnected){host.textContent='Не удалось получить настройку напоминаний. ';const b=document.createElement('button');b.type='button';b.className='mini-link';b.textContent='Повторить';b.onclick=()=>loadReminderPreferencesV59(host);host.append(b)}}}
const profileBaseV59=renderProfile;renderProfile=function(){const result=profileBaseV59();if(user&&configured){const host=document.createElement('section');host.className='reminder-preferences-v59';host.setAttribute('aria-label','Напоминания о сделках');host.textContent='Получаем настройку напоминаний…';$('profileContent').append(host);void loadReminderPreferencesV59(host)}return result};
const needsReplyBaseV59=noticeNeedsReplyV36;noticeNeedsReplyV36=n=>!n.read_at&&n.title==='Сделка ждёт следующего шага'||needsReplyBaseV59(n);
let draftViewV59=false,draftSequenceV59=0;const accountDraftsV59=new Map();
function helpKeyV59(){return 'gimi_help_draft_v59_'+user.id}
function readHelpDraftV59(){if(!user)return null;try{const s=JSON.parse(localStorage.getItem(helpKeyV59())||'null');return s?.actor===user.id&&s.fields&&typeof s.fields==='object'?s:null}catch{return null}}
function localDraftsV59(){if(!user)return[];return ['wish','crowd'].map(kind=>{const d=readLocalDraftV52(kind,user.id);return d?{...d,kind}:null}).concat(readHelpDraftV59()?[{...readHelpDraftV59(),kind:'kindness'}]:[]).filter(Boolean)}
function bindHelpDraftV59(form){if(!form||!user||form.dataset.helpDraftV59)return;form.dataset.helpDraftV59='true';const stamp=accountStampV29(),actor=user.id,status=document.createElement('p');status.className='small muted';status.setAttribute('role','status');status.textContent='Черновик сохраняется на этом устройстве. Публикация — только после подтверждения.';form.prepend(status);const save=()=>{if(!accountCurrentV29(stamp)||!form.isConnected)return;const fields={};for(const name of ['title','body','city','category'])fields[name]=String(form.elements[name]?.value||'');if(!fields.title.trim()&&!fields.body.trim())return;try{localStorage.setItem('gimi_help_draft_v59_'+actor,JSON.stringify({actor,kind:'kindness',fields,updated:Date.now()}));status.textContent='Черновик сохранён на этом устройстве.'}catch{status.textContent='Не удалось сохранить черновик. Не закрывай форму до публикации.'}};form.addEventListener('input',save);form.addEventListener('change',save)}
const kindnessBaseV59=kindnessRpc;kindnessRpc=async function(action,data={}){const stamp=accountStampV29(),actor=user?.id,result=await kindnessBaseV59(action,data);if(action==='create'&&accountCurrentV29(stamp))try{localStorage.removeItem('gimi_help_draft_v59_'+actor)}catch{}return result};
function draftCardV59(d,remote=false){const title=remote?d.data?.title:d.fields?.title,label=remote?'Покупка · в аккаунте':{wish:'Покупка',crowd:'Совместная покупка',kindness:'Помощь'}[d.kind];return `<article class="card draft-card-v59"><span class="chip">Черновик · ${esc(label)}</span><h3>${esc(title||'Без названия')}</h3><p class="small muted">${esc(new Date(remote?d.updated_at:d.updated).toLocaleString('ru-RU'))}</p><div class="row"><button type="button" class="btn" data-main-action-v51 onclick="${remote?`continueAccountDraftV59('${d.id}',this)`:`continueLocalDraftV59('${d.kind}',this)`}">Продолжить</button><button type="button" class="btn ghost" onclick="${remote?`deleteAccountDraftV59('${d.id}',this)`:`deleteDeviceDraftV59('${d.kind}')`}">${remote?'Удалить из аккаунта':'Удалить с устройства'}</button></div></article>`}
async function loadAccountDraftsV59(host,seq,localId){const stamp=accountStampV29();try{const rows=await socialRpc('drafts');if(!accountCurrentV29(stamp)||seq!==draftSequenceV59||!host.isConnected||!draftViewV59)return;if(!Array.isArray(rows))throw Error('Некорректный ответ');const localIds=new Set(localDraftsV59().filter(local=>local.kind==='wish').map(local=>local.id));const filtered=rows.filter(d=>!localIds.has(d.id)&&!requests.some(r=>r.id===d.id));for(const d of filtered)accountDraftsV59.set(d.id,d);host.innerHTML=filtered.length?'<h3>В аккаунте</h3><p class="small muted">Фото восстанавливаются на устройстве, где они были добавлены.</p>'+filtered.map(d=>draftCardV59(d,true)).join(''):'<p class="small muted">Других черновиков в аккаунте нет.</p>'}catch{if(accountCurrentV29(stamp)&&seq===draftSequenceV59&&host.isConnected){host.innerHTML='<p class="small muted">Не удалось загрузить черновики аккаунта.</p><button class="mini-link" type="button" onclick="renderActivity()">Повторить</button>'}}}
function renderDraftsV59(){const seq=++draftSequenceV59,rows=localDraftsV59(),host=$('activityContent');host.innerHTML='<h3>На этом устройстве</h3><p class="small muted">Черновики не расходуют лимит и не публикуются автоматически.</p>'+(rows.length?rows.map(d=>draftCardV59(d)).join(''):'<div class="empty">На устройстве пока нет черновиков.<p class="small muted">Начни новое желание — незавершённую запись можно будет продолжить здесь.</p><button class="btn ghost" type="button" onclick="openRequest()">Создать желание</button></div>')+'<section id="accountDraftListV59">Загружаем черновики аккаунта…</section>';void loadAccountDraftsV59($('accountDraftListV59'),seq,rows.find(d=>d.kind==='wish')?.id)}
function draftToggleV59(){let bar=$('draftViewToggleV59');if(!bar){bar=document.createElement('div');bar.id='draftViewToggleV59';bar.className='activity-view-v59';bar.setAttribute('role','group');bar.setAttribute('aria-label','Опубликованное и черновики');bar.innerHTML='<button type="button" onclick="setDraftViewV59(false)">Мои записи</button><button type="button" onclick="setDraftViewV59(true)">Черновики</button>';$('activity').querySelector('.activity-tabs-v34').before(bar)}bar.hidden=!user;bar.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(draftViewV59===!!i)))}
const activityBaseV59=renderActivityV34;renderActivityV34=function(){if(!user)draftViewV59=false;if(draftViewV59){activitySequenceV34++;$('activityToolsV34').replaceChildren();renderDraftsV59()}else{draftSequenceV59++;activityBaseV59()}$('activity').querySelector('.activity-tabs-v34').hidden=draftViewV59;draftToggleV59()};
function setDraftViewV59(value){draftViewV59=!!value;renderActivity()}
const setActivityBaseV59=setActivityV34;setActivityV34=function(value){draftViewV59=false;return setActivityBaseV59(value)};
const pageBaseV59=pageViewV50;pageViewV50=function(page){const v=pageBaseV59(page),drafts=draftViewV59;if(page==='activity'){const open=v.open;v.open=()=>{draftViewV59=drafts;return open()}}return v};
const accountBaseV59=setAccountV29;setAccountV29=function(next){if((next?.id||null)!==(user?.id||null)){draftViewV59=false;draftSequenceV59++;accountDraftsV59.clear()}return accountBaseV59(next)};
async function continueLocalDraftV59(kind,button){if(!user||button?.disabled)return;const stamp=accountStampV29();if(button)button.disabled=true;try{if(kind==='kindness'){const d=readHelpDraftV59();if(!d)return toast('Черновик уже удалён');openKindnessCreate();const form=$('modal').querySelector('form');for(const name of ['title','body','city','category'])if(form.elements[name])form.elements[name].value=String(d.fields[name]||'');if(form.elements.consent)form.elements.consent.checked=false;showWizardStepV59(form,1);return}const saved=readLocalDraftV52(kind,user.id);if(!saved)return toast('Черновик уже удалён');kind==='wish'?openRequest():newCrowdV200();const binding=localDraftBindingsV52.get(kind);if(!binding)return;const restored=await restoreLocalDraftV52(binding,kind,saved);if(!accountCurrentV29(stamp)||!binding.form.isConnected||restored===false)return;binding.form.querySelector('.draft-actions-v52')?.remove();showWizardStepV59(binding.form,1)}finally{if(button?.isConnected)button.disabled=false}}
function deleteDeviceDraftV59(kind){if(!user)return;if(kind==='kindness'){try{localStorage.removeItem(helpKeyV59())}catch{return toast('Не удалось удалить черновик')}}else deleteLocalDraftV52(kind,user.id);renderActivity()}
async function continueAccountDraftV59(id,button){return workspaceBusy(button,async()=>{const stamp=accountStampV29(),d=accountDraftsV59.get(id);if(!d)return;const result=await db.from('requests').select('id').eq('id',id).maybeSingle();if(result.error)throw result.error;if(!accountCurrentV29(stamp))return;if(result.data){toast('Желание уже опубликовано');return growthOpenRequest(id)}const details={};for(const[key,value]of Object.entries(d.data||{}))if(key.startsWith('detail_'))details[key.slice(7)]=value;openRequest({title:d.data.title,category:d.data.category,city:d.data.city,budget:d.data.budget,description:d.data.description,details});requestEditorState.id=id;const form=$('modal').querySelector('form');socialBindDraft(form);for(const[name,value]of Object.entries(d.data||{})){const field=form.elements.namedItem(name);if(!field||field.type==='file'||['categoryParent','categoryChild'].includes(name))continue;if(field.type==='checkbox')field.checked=value===true||value==='on'||value==='true';else if(typeof value==='string'||typeof value==='number')field.value=String(value)}refreshRequestBudget(form);form.dispatchEvent(new Event('input',{bubbles:true}));showWizardStepV59(form,1)})}
async function deleteAccountDraftV59(id,button){return workspaceBusy(button,async()=>{const stamp=accountStampV29();await socialRpc('draft_delete',{id});if(accountCurrentV29(stamp)){accountDraftsV59.delete(id);renderActivity()}})}

function archiveKeyV59(kind,id,actor=user?.id){if(!['wish','crowd'].includes(kind)||!/^[a-f0-9-]{36}$/i.test(String(id)))throw Error('Некорректный черновик');return 'gimi_draft_archive_v59_'+actor+'_'+kind+'_'+id}
const localDraftBaseV59=localDraftsV59;localDraftsV59=function(){const rows=localDraftBaseV59();if(!user)return rows;const prefix='gimi_draft_archive_v59_'+user.id+'_';try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key.startsWith(prefix))continue;const d=JSON.parse(localStorage.getItem(key));if(d?.actor===user.id&&['wish','crowd'].includes(d.kind)&&/^[a-f0-9-]{36}$/i.test(String(d.id))&&d.fields&&!rows.some(x=>x.kind===d.kind&&x.id===d.id))rows.push({...d,archived:true})}}catch{}return rows.sort((a,b)=>(Number(b.updated)||0)-(Number(a.updated)||0))};
async function archiveCurrentDraftV59(kind,nextId){if(!user)return;const stamp=accountStampV29(),actor=user.id,saved=readLocalDraftV52(kind,actor);if(!saved||saved.id===nextId)return;const key=draftKeyV52(kind,actor),archiveKey=archiveKeyV59(kind,saved.id,actor);await(draftMediaQueuesV54.get(key)||Promise.resolve());let record,readFailed=false;try{record=await draftMediaTransactionV54('readonly',store=>store.get(key))}catch{readFailed=true}if(!accountCurrentV29(stamp))throw Error('Аккаунт изменился');if(readFailed&&globalThis.indexedDB&&!localDraftPhotosV52.has(key))throw Error('Не удалось проверить сохранённые фото. Повтори попытку перед переключением черновика.');const files=record?.id===saved.id&&Array.isArray(record.files)?record.files:localDraftPhotosV52.get(key)||[];if(files.length){await draftMediaTransactionV54('readwrite',store=>store.put({key:archiveKey,id:saved.id,files,updated:Date.now()}));localDraftPhotosV52.set(archiveKey,files)}if(!accountCurrentV29(stamp))throw Error('Аккаунт изменился');localStorage.setItem(archiveKey,JSON.stringify({...saved,actor,kind,archived:true,photo_count:files.length}))}
const continueLocalBaseV59=continueLocalDraftV59;continueLocalDraftV59=async function(kind,button,id=null){if(kind==='kindness')return continueLocalBaseV59(kind,button);if(!user||button?.disabled)return;const stamp=accountStampV29(),actor=user.id;if(button)button.disabled=true;try{id ||=button?.closest('.draft-card-v59')?.dataset.deviceIdV59;const saved=localDraftsV59().find(d=>d.kind===kind&&(!id||d.id===id));if(!saved)return toast('Черновик уже удалён');await archiveCurrentDraftV59(kind,saved.id);let files;if(saved.archived){const key=archiveKeyV59(kind,saved.id,actor);let record;try{record=await draftMediaTransactionV54('readonly',store=>store.get(key))}catch{}files=record?.id===saved.id?record.files:localDraftPhotosV52.get(key);if(saved.photo_count>0&&!files?.length)throw Error('Фото черновика пока не удалось восстановить. Повтори попытку.')}if(!accountCurrentV29(stamp))return;kind==='wish'?openRequest():newCrowdV200();const binding=localDraftBindingsV52.get(kind);if(!binding)return;if(Array.isArray(files))localDraftPhotosV52.set(draftKeyV52(kind,actor),files);const restored=await restoreLocalDraftV52(binding,kind,saved);if(!accountCurrentV29(stamp)||!binding.form.isConnected||restored===false)return;binding.form.querySelector('.draft-actions-v52')?.remove();binding.status.textContent='Черновик восстановлен. Фотографий: '+(kind==='wish'?requestEditorState.files.length:crowdDraftV43.photos.length)+'. Проверь его перед публикацией.';showWizardStepV59(binding.form,1)}catch(e){if(accountCurrentV29(stamp))toast(e.message||'Не удалось восстановить черновик')}finally{if(button?.isConnected)button.disabled=false}};
function removeArchiveV59(kind,id,actor){const key=archiveKeyV59(kind,id,actor);localStorage.removeItem(key);localDraftPhotosV52.delete(key);void queueDraftMediaV54(key,()=>draftMediaTransactionV54('readwrite',store=>store.delete(key))).catch(()=>{})}
const deleteLocalBaseV59=deleteLocalDraftV52;deleteLocalDraftV52=function(kind,actor){const saved=readLocalDraftV52(kind,actor),binding=localDraftBindingsV52.get(kind),id=binding?.form.isConnected?(binding.state.id||binding.state.token):saved?.id;deleteLocalBaseV59(kind,actor);if(id)try{removeArchiveV59(kind,id,actor)}catch{}};
const deleteDeviceBaseV59=deleteDeviceDraftV59;deleteDeviceDraftV59=function(kind,id=null){if(!user)return;if(id&&typeof id==='object')id=id.closest('.draft-card-v59')?.dataset.deviceIdV59;const current=kind==='kindness'?null:readLocalDraftV52(kind,user.id);if(kind!=='kindness'&&id&&id!==current?.id){try{removeArchiveV59(kind,id,user.id);renderActivity()}catch{toast('Не удалось удалить черновик')}return}return deleteDeviceBaseV59(kind)};


const draftCardBaseV59=draftCardV59;draftCardV59=function(d,remote=false){return draftCardBaseV59(d,remote).replace('class="card draft-card-v59"','class="card draft-card-v59" data-device-id-v59="'+esc(d.id||'')+'"').replace("deleteDeviceDraftV59('"+d.kind+"')","deleteDeviceDraftV59('"+d.kind+"',this)")};
const accountContinueBaseV59=continueAccountDraftV59;continueAccountDraftV59=async function(id,button){if(button.disabled||button.dataset.archiveOpeningV59)return;const stamp=accountStampV29();button.dataset.archiveOpeningV59='true';button.disabled=true;try{await archiveCurrentDraftV59('wish',id);if(!accountCurrentV29(stamp))return;button.disabled=false;return await accountContinueBaseV59(id,button)}catch(e){if(accountCurrentV29(stamp))toast(e.message||'Не удалось сохранить текущий черновик')}finally{delete button.dataset.archiveOpeningV59;if(button.isConnected)button.disabled=false}};

;
/* publication-v59.js */
// Move existing nodes: inputs, photo controls, consent fields and submit handlers stay intact.
function setupWizardV59(form,kind){if(!form||form.wizardV59)return;if(kind==='wish'&&requestEditorState?.editing)return;const submit=form.querySelector('button[type=submit],button:not([type])');if(!submit)return;submit.type='submit';const advanced=form.querySelector('#wishAdvancedV36');if(advanced)advanced.replaceWith(...[...advanced.children].filter(n=>n.tagName!=='SUMMARY'));for(const error of form.querySelectorAll('[role=alert]'))form.prepend(error);
 const persistent=n=>n.matches('.buyer-quota-v58,.draft-recovery-v52,#socialDraftStatus,[role=status],[role=alert]');const nodes=[...form.children].filter(n=>n!==submit&&!persistent(n));const progress=document.createElement('nav');progress.className='wizard-progress-v59';progress.setAttribute('aria-label','Шаги публикации');progress.innerHTML='<ol><li>Что нужно</li><li>Условия</li><li>Проверка</li></ol><p role="status"></p>';form.prepend(progress);const sections=[1,2,3].map(step=>{const section=document.createElement('section');section.className='publication-step-v59';section.dataset.wizardStepV59=step;form.append(section);return section});
 for(const node of nodes){const first=node.matches('#crowdPhotoDraftV43')?true:node.matches('[data-generic-brand]')?false:!!node.querySelector('[name=title],[name=categoryParent],[name=category],[name=description],[name=body],[data-request-photos],#crowdPhotoDraftV43,[name=photos]')&&!node.matches('.sharing-options-v49');if(!first&&node.matches('[data-request-details],[data-generic-brand]')){const optional=document.createElement('details');optional.className='wizard-optional-v59';const label=document.createElement('summary');label.textContent=node.matches('[data-generic-brand]')?'Марка и модель':'Марка, модель и характеристики';optional.append(label,node);sections[1].append(optional)}else sections[first?0:1].append(node)}
 const button=(text,fn)=>{const b=document.createElement('button');b.type='button';b.className=/^(Далее|Проверить)/.test(text)?'btn':'btn ghost';if(/^(Далее|Проверить)/.test(text))b.dataset.mainActionV51='';b.textContent=text;b.onclick=fn;return b};const actions1=document.createElement('div');actions1.className='wizard-actions-v59';actions1.append(button('Далее: условия',()=>{if(validateWizardStepV59(form,1))showWizardStepV59(form,2,true)}));sections[0].append(actions1);const actions2=document.createElement('div');actions2.className='wizard-actions-v59';actions2.append(button('Назад',()=>showWizardStepV59(form,1,true)));sections[1].append(actions2);
 if(kind==='wish'){submit.textContent='Проверить желание';actions2.append(submit)}else{actions2.append(button('Проверить публикацию',()=>{if(validateWizardStepV59(form,2)){buildWizardReviewV59(form);showWizardStepV59(form,3,true)}}));const actions3=document.createElement('div');actions3.className='wizard-actions-v59';actions3.append(button('Изменить условия',()=>showWizardStepV59(form,2,true)));submit.textContent='Подтвердить и опубликовать';actions3.append(submit);sections[2].append(actions3)}
 form.wizardV59={kind,step:1,sections,progress,signature:null};let invalidStep=null;form.addEventListener('invalid',e=>{const step=e.target.closest('[data-wizard-step-v59]')?.dataset.wizardStepV59;if(step&&!invalidStep){invalidStep=Number(step);showWizardStepV59(form,invalidStep);queueMicrotask(()=>{invalidStep=null})}},true);
 form.addEventListener('keydown',e=>{if(e.key==='Enter'&&form.wizardV59.step===1&&e.target.tagName==='INPUT'&&!['file','checkbox','radio'].includes(e.target.type)){e.preventDefault();if(validateWizardStepV59(form,1))showWizardStepV59(form,2,true)}});
 form.addEventListener('submit',e=>{const w=form.wizardV59;if(w.step===1){e.preventDefault();e.stopImmediatePropagation();if(validateWizardStepV59(form,1))showWizardStepV59(form,2,true)}else if(w.kind!=='wish'&&w.step===2){e.preventDefault();e.stopImmediatePropagation();if(validateWizardStepV59(form,2)){buildWizardReviewV59(form);showWizardStepV59(form,3,true)}}else if(w.kind!=='wish'&&w.step===3&&w.signature!==wizardFingerprintV59(form)){e.preventDefault();e.stopImmediatePropagation();showWizardStepV59(form,2,true);toast('Данные изменились. Проверь публикацию ещё раз.')}},true);showWizardStepV59(form,1)}
function showWizardStepV59(form,step,focus=false){const w=form?.wizardV59;if(!w)return;w.step=step;for(const[at,section]of w.sections.entries())section.hidden=at+1!==step;w.progress.querySelectorAll('li').forEach((li,i)=>{if(i+1===step)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')});w.progress.querySelector('[role=status]').textContent='Шаг '+step+' из 3';if(focus){w.progress.tabIndex=-1;w.progress.focus();w.progress.scrollIntoView({block:'start'})}}
function validateWizardStepV59(form,step){const w=form.wizardV59;if(!w)return true;if(step===1&&form.querySelector('.category-picker')&&!isKnownCategory(form.elements.category?.value)){toast('Выбери категорию');const field=form.querySelector('[name=categoryParent]');field?.focus();return false}for(const field of w.sections[step-1].querySelectorAll('input,select,textarea'))if(field.willValidate&&!field.checkValidity()){field.reportValidity();return false}if(step===2&&w.kind==='crowd')try{descriptionWithBrand(new FormData(form),form.elements.category.value,1000)}catch(e){toast(e.message);return false}return true}
function wizardFingerprintV59(form){const w=form.wizardV59;return JSON.stringify({fields:draftFieldsV52(form),photos:w.kind==='crowd'?(crowdDraftV43?.photos||[]).map(p=>[p.file.name,p.file.size,p.file.lastModified]):[]})}
function buildWizardReviewV59(form){const w=form.wizardV59,host=w.sections[2];host.querySelector('.wizard-review-v59')?.remove();const review=document.createElement('article');review.className='card wizard-review-v59';const title=document.createElement('h3');title.textContent=form.elements.title.value;review.append(title);const labels={category:'Категория',city:'Город',target:'Участников',days:'Дней на сбор',wanted_price:'Желаемая цена за единицу',body:'Описание',description:'Описание'};for(const[name,label]of Object.entries(labels)){const value=form.elements[name]?.value;if(!value)continue;const p=document.createElement('p');p.className='qa-text';p.textContent=label+': '+value+(name==='wanted_price'?' ₽/шт.':'');review.append(p)}for(const field of form.elements){if(!field.name?.startsWith('detail_')||!field.value||field.type==='hidden')continue;const p=document.createElement('p');p.className='qa-text';const label=field.closest('label')?.querySelector('.fieldlabel')?.textContent||({detail_brand:'Бренд / марка',detail_model:'Модель',detail_generation:'Поколение',detail_storage:'Память'}[field.name])||'Характеристика';p.textContent=label+': '+field.value;review.append(p)}if(w.kind==='crowd'){const photos=crowdDraftV43?.photos||[];const p=document.createElement('p');p.textContent='Фотографий: '+photos.length;review.append(p);const grid=document.createElement('div');grid.className='wizard-photos-v59';for(const photo of photos)if(photo.url){const image=document.createElement('img');image.src=photo.url;image.alt='Фото перед публикацией';grid.append(image)}review.append(grid)}const note=document.createElement('p');note.className='small muted';note.textContent='Это проверка. Публикация появится только после нажатия «Подтвердить и опубликовать».';review.append(note);host.prepend(review);w.signature=wizardFingerprintV59(form)}
for(const[name,kind]of [['openRequestEditor','wish'],['newCrowdV200','crowd'],['openKindnessCreate','kindness']]){const base=window[name];window[name]=function(...args){const result=base(...args),form=$('modal')?.querySelector('form');if(!form?.elements.title||!form.elements.city)return result;if(kind==='kindness')bindHelpDraftV59(form);setupWizardV59(form,kind);return result}}
const submitBaseV59=submitRequestEditor;submitRequestEditor=async function(e){const result=await submitBaseV59(e);if(wishPreviewV42?.form===e.target){const box=wishPreviewV42.box;if(!box.querySelector('.wizard-preview-step-v59')){const p=document.createElement('p');p.className='wizard-preview-step-v59';p.setAttribute('role','status');p.textContent='Шаг 3 из 3 · Проверка';box.prepend(p)}}return result};
const backPreviewBaseV59=backWishPreviewV42;backWishPreviewV42=function(){const form=wishPreviewV42?.form;const result=backPreviewBaseV59();if(form?.isConnected)showWizardStepV59(form,2);return result};
const focusWishBaseV59=focusWishFieldV53;focusWishFieldV53=function(form,name){const field=name==='photo'?form?.querySelector('[data-request-photos]'):form?.elements[name],step=field?.closest('[data-wizard-step-v59]')?.dataset.wizardStepV59;if(step)showWizardStepV59(form,Number(step));return focusWishBaseV59(form,name)};
function offerBriefV59(o,r){const excerptTemplate=document.createElement('template');excerptTemplate.innerHTML=offerDescriptionMarkupV51(o,r?.category||'');const excerpt=excerptTemplate.content.querySelector('.request-prose-v51')?.textContent?.trim()||'';const itemText=excerpt.length>120?excerpt.slice(0,120)+'…':excerpt;const quantity=quantityForV55(r),terms=offerTerms(o),model=productIdentityV5102([['Бренд / марка',offerField(o.description,'Бренд / марка')||''],['Модель',offerField(o.description,'Модель')||'']].filter(([,v])=>v)),goods=offerGoodsCategory(r?.category||''),cost=goods?offerShippingCost(o):0;return `<section class="offer-brief-v59" aria-label="Кратко о предложении"><div><span>Что предлагается</span><strong>${esc(model||itemText||'Модель или состав не указаны')}</strong>${terms.condition?`<small>${esc(terms.condition)}</small>`:''}</div><div><span>Итоговая стоимость</span><strong>${esc(offerTotalText(o,r?.category||''))}</strong>${quantity>1?`<small>За всё количество: ${quantity} шт.</small>`:''}${cost===null?`<small>Цена продавца ${money(o.price)} · доставку нужно уточнить</small>`:''}</div><div><span>Срок</span><strong>${esc(offerDaysTextV33(o))}</strong></div></section>`}
const compactBaseV59=compactOfferCardV34;compactOfferCardV34=function(o,r,d,mine){const html=compactBaseV59(o,r,d,mine);if(!r)return html;const template=document.createElement('template');template.innerHTML=html;const card=template.content.firstElementChild,briefTemplate=document.createElement('template');briefTemplate.innerHTML=offerBriefV59(o,r);const brief=briefTemplate.content.firstElementChild,price=brief.children[1],full=card.querySelector('.offer-summary-v50'),context=card.querySelector(':scope > .small.muted'),status=card.querySelector(':scope > [data-trade-status-v55]'),quantity=card.querySelector(':scope > .quantity-v55');if(context&&directoryNormalize(context.textContent)===directoryNormalize(brief.querySelector('strong').textContent))context.remove();if(status)price.append(status);if(full){if(quantity)full.prepend(quantity);for(const node of full.querySelectorAll('.comparison-choice-v58,[data-compare-count-v58],.offer-quick-v51'))price.append(node);const details=document.createElement('details');details.className='offer-financial-v59';const summary=document.createElement('summary');summary.textContent='Цена, доставка и другие условия';details.append(summary);full.before(details);details.append(full)}card.prepend(brief);return card.outerHTML};

;
/* catalog-v60.js */
// Two catalog feeds share search and product filters. Auctions remain wish-only.
let catalogKindV60='wishes',catalogGroupsV60=[],catalogGroupAtV60=0,catalogGroupAttemptV60=0,catalogGroupBusyV60=false,catalogGroupErrorV60='',catalogGroupSequenceV60=0;
function catalogKindKeyV60(){return 'gimi_catalog_kind_v60_'+(user?.id||'guest')}
function setCatalogKindV60(kind){if(!['wishes','crowd'].includes(kind))return;rememberPageV36('catalog');catalogKindV60=kind;try{sessionStorage.setItem(catalogKindKeyV60(),kind)}catch{}renderCatalog()}
function prepareCatalogKindsV60(){let bar=$('catalogKindsV60');if(!bar){bar=document.createElement('div');bar.id='catalogKindsV60';bar.className='catalog-kinds-v60';bar.setAttribute('role','group');bar.setAttribute('aria-label','Тип объявлений каталога');bar.innerHTML='<button type="button" onclick="setCatalogKindV60(\'wishes\')">Желания</button><button type="button" onclick="setCatalogKindV60(\'crowd\')">Вместе</button>';$('catalog').querySelector('.catalog-tools-v37').before(bar)}bar.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(catalogKindV60===(i?'crowd':'wishes'))));$('catalogAuctionTools').hidden=catalogKindV60==='crowd';let create=$('catalogCreateV60');if(!create){create=$('catalog').querySelector(':scope > .row button[onclick="openRequest()"]');if(create)create.id='catalogCreateV60'}if(create&&create.dataset.kindV60!==catalogKindV60){create.dataset.kindV60=catalogKindV60;create.textContent=catalogKindV60==='crowd'?'Создать группу':'Создать желание';create.setAttribute('onclick',catalogKindV60==='crowd'?'newCrowdV200()':'openRequest()')}for(const b of $('catalog').querySelectorAll('.catalog-menu-v37 button'))if(/openSaveSearch|openSavedSearches/.test(b.getAttribute('onclick')||'')){b.dataset.wishOnlyV60='true';b.hidden=catalogKindV60==='crowd';}for(const [id,bound]of [['catalogMinV2321','от'],['catalogMaxV2321','до']]){const label=$(id)?.parentElement,text=label?.firstChild,wanted=(catalogKindV60==='crowd'?'Желаемая цена за единицу ':'Бюджет ')+bound+', ₽';if(text?.nodeType===3&&text.textContent!==wanted)text.textContent=wanted}const status=$('catalogFilterOverlayV2321')?.querySelector('[data-detail-filter="requestStatus"]');const title=$('catalogFilterTitleV2321'),titleText=catalogKindV60==='crowd'?'Фильтры групп':'Фильтры желаний';if(title&&title.textContent!==titleText)title.textContent=titleText;const search=$('search');search.placeholder=catalogKindV60==='crowd'?'Поиск групп и городов':'Поиск по названию и городу';search.setAttribute('aria-label',catalogKindV60==='crowd'?'Поиск групповых покупок':'Поиск желаний');if(status){status.closest('label').dataset.wishOnlyV60='true';status.disabled=catalogKindV60==='crowd';status.closest('label').hidden=catalogKindV60==='crowd'}}
function filteredGroupsV60(f){const details={...(f.details||{})};delete details.requestStatus;return catalogGroupsV60.filter(c=>c.status==='open'&&Date.parse(c.ends_at)>Date.now()&&categoryMatches(c.category,f.category)&&brandMatchesRequest(c,f.brand)&&modelMatchesRequest(c,f.model,f.brand)&&requestSearchMatches(c,f.query||'')&&cityMatchesRequest(c.city,f.city)&&matchesDetailFilter(c,details)&&(f.min===''||c.wanted_price!=null&&Number(c.wanted_price)>=Number(f.min))&&(f.max===''||c.wanted_price!=null&&Number(c.wanted_price)<=Number(f.max)))}
function paintCatalogGroupsV60(){const host=$('catalogRequests');if(!host||catalogKindV60!=='crowd')return;const f=filterStateV54('catalog'),rows=filteredGroupsV60(f),knownFirst=(a,b)=>a.wanted_price==null?b.wanted_price==null?0:1:b.wanted_price==null?-1:0;rows.sort(f.sort==='ending'?(a,b)=>Date.parse(a.ends_at)-Date.parse(b.ends_at):f.sort==='collected'?(a,b)=>Math.min(1,(Number(b.members)||0)/Math.max(1,Number(b.target_size)||1))-Math.min(1,(Number(a.members)||0)/Math.max(1,Number(a.target_size)||1))||Date.parse(a.ends_at)-Date.parse(b.ends_at):f.sort==='cheap'?(a,b)=>knownFirst(a,b)||(Number(a.wanted_price)-Number(b.wanted_price)):f.sort==='expensive'?(a,b)=>knownFirst(a,b)||(Number(b.wanted_price)-Number(a.wanted_price)):(a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));host.innerHTML=(catalogGroupErrorV60?'<p class="notice" role="status">Не удалось обновить группы. Ранее загруженные записи сохранены.</p><button type="button" class="mini-link" onclick="loadCatalogGroupsV60(true)">Повторить загрузку</button>':'')+(rows.length?catalogMarkupV62(rows,'crowd',crowdCardV43):catalogGroupBusyV60?'<p class="loader" role="status">Загружаем группы…</p>':catalogGroupErrorV60?'<p class="small muted">Список пока недоступен. Повтори загрузку.</p>':'<div class="empty">Групп с открытым набором по этим условиям нет.<p class="small muted">Попробуй изменить поиск или создать свою группу.</p><button class="btn ghost" type="button" onclick="clearCatalogSearchV57()">Сбросить поиск</button><button class="btn ghost" type="button" onclick="newCrowdV200()">Создать группу</button></div>');$('catalogFilterSummary').textContent=catalogGroupErrorV60&&!catalogGroupAtV60?'Вместе · список пока недоступен':'Вместе · открытый набор · '+countWordV37(rows.length,'группа','группы','групп')+' · цена за единицу';renderFilterChipsV54('catalog');void queueCrowdPhotosV43(host)}
async function loadCatalogGroupsV60(force=false){if(!db||!configured||catalogGroupBusyV60||!force&&catalogGroupAttemptV60&&Date.now()-catalogGroupAttemptV60<60000)return;const stamp=accountStampV29(),seq=++catalogGroupSequenceV60;catalogGroupBusyV60=true;catalogGroupAttemptV60=Date.now();catalogGroupErrorV60='';paintCatalogGroupsV60();try{let rows=[],offset=0;for(;;){const s=await loadDeadlineV601(crowdRpcV43('feed',{offset}),loadTimingV601.page);if(!accountCurrentV29(stamp)||seq!==catalogGroupSequenceV60)return;if(!Array.isArray(s?.items))throw Error('Некорректный ответ');rows.push(...s.items);if(!s.more)break;if(!s.items.length)throw Error('Не удалось продолжить список');offset+=s.items.length}catalogGroupsV60=[...new Map(rows.map(c=>[c.id,c])).values()];catalogGroupAtV60=Date.now()}catch(e){if(accountCurrentV29(stamp)&&seq===catalogGroupSequenceV60)catalogGroupErrorV60=e.message||'Ошибка загрузки'}finally{if(seq===catalogGroupSequenceV60){catalogGroupBusyV60=false;if(accountCurrentV29(stamp)){paintCatalogGroupsV60();if(!$('catalogFilterOverlayV2321').hidden)updateFilterPreviewV54('catalog')}}}}
const catalogBaseV60=renderCatalog;renderCatalog=function(){prepareCatalogKindsV60();if(catalogKindV60==='wishes')return catalogBaseV60();paintCatalogGroupsV60();if(mode==='catalog')void loadCatalogGroupsV60()};
const filterCountBaseV60=countFilterResultsV54;countFilterResultsV54=function(source,f){if(source==='catalog'&&catalogKindV60==='crowd')return filterRangeValidV54(f)&&catalogGroupAtV60?filteredGroupsV60(f).length:null;return filterCountBaseV60(source,f)};
const chipsBaseV60=filterChipsV54;filterChipsV54=function(source){const rows=chipsBaseV60(source);return source==='catalog'&&catalogKindV60==='crowd'?rows.filter(r=>!r.key.startsWith('auction:')&&r.key!=='detail:requestStatus'):rows};
const filterPreviewBaseV60=updateFilterPreviewV54;updateFilterPreviewV54=function(source){const result=filterPreviewBaseV60(source);if(source==='catalog'&&catalogKindV60==='crowd'){prepareCatalogKindsV60();const f=filterStateV54(source,true),count=countFilterResultsV54(source,f),button=$('catalogFilterOverlayV2321').querySelector('.mobile-filter-footer .btn:last-child');if(button&&filterRangeValidV54(f)&&[...$('catalogFilterOverlayV2321').querySelectorAll('input[type=number]')].every(field=>field.validity.valid)){button.disabled=false;button.title='';button.textContent=count===null?'Применить фильтры':'Показать '+countWordV37(count,'группу','группы','групп')}}return result};
const accountBaseV60=setAccountV29;setAccountV29=function(next){const changed=(next?.id||null)!==(user?.id||null);const result=accountBaseV60(next);if(changed){catalogGroupSequenceV60++;catalogGroupsV60=[];catalogGroupBusyV60=false;catalogGroupAtV60=0;catalogGroupAttemptV60=0;catalogGroupErrorV60='';try{catalogKindV60=sessionStorage.getItem(catalogKindKeyV60())==='crowd'?'crowd':'wishes'}catch{catalogKindV60='wishes'}}return result};
const pageBaseV60=pageViewV50;pageViewV50=function(page){const v=pageBaseV60(page),kind=catalogKindV60;if(page==='catalog'){const open=v.open;v.open=()=>{catalogKindV60=kind;return open()}}return v};
function startCatalogV60(){try{catalogKindV60=sessionStorage.getItem(catalogKindKeyV60())==='crowd'?'crowd':'wishes'}catch{}prepareCatalogKindsV60();if(mode==='catalog')renderCatalog()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startCatalogV60,{once:true});else startCatalogV60();
const refreshBaseV60=refreshAll;refreshAll=async function(){const stamp=accountStampV29(),result=await refreshBaseV60();if(result!==false&&accountCurrentV29(stamp)&&mode==='catalog'&&catalogKindV60==='crowd')void loadCatalogGroupsV60(true);return result};
const crowdApiBaseV60=crowdRpcV43;crowdRpcV43=async function(action,data={}){const stamp=accountStampV29(),result=await crowdApiBaseV60(action,data);if(accountCurrentV29(stamp)&&!['feed','detail','my','list'].includes(action)){catalogGroupAtV60=0;catalogGroupAttemptV60=0}return result};

for(const name of ['renderCatalog','renderHomeFeed']){const base=window[name];window[name]=function(...args){const result=base(...args);if(feedLoadErrorV601)showLoadFailureV601(feedLoadErrorV601.message,feedLoadErrorV601.bootstrap);return result}}

;
/* community-v61.js */
// Presentation uses the existing group, support and population APIs.
const catalogChoicesBaseV61=drawCatalogFilterChoicesV2321;
drawCatalogFilterChoicesV2321=function(){catalogChoicesBaseV61();if(catalogKindV60!=='crowd'||!catalogDraftV2321)return;const host=$('catalogSortChoicesV2321');for(const [value,label]of [['ending','Скоро завершатся'],['collected','Почти собраны']]){const b=document.createElement('button');b.type='button';b.dataset.sort=value;b.textContent=label;b.classList.toggle('selected',catalogDraftV2321.sort===value);b.setAttribute('aria-pressed',String(catalogDraftV2321.sort===value));b.onclick=()=>chooseCatalogSortV2321(value);host.append(b)}};
const catalogKindsBaseV61=prepareCatalogKindsV60;
prepareCatalogKindsV60=function(){catalogKindsBaseV61();const b=$('catalogKindsV60')?.querySelectorAll('button')[1];if(b){b.textContent='Совместные покупки';b.setAttribute('aria-label','Совместные покупки — совместные покупки')}if(catalogKindV60==='wishes'&&['ending','collected'].includes(catalogFilterV2321.sort))catalogFilterV2321.sort='new'};
function supportContextV61(kind,id){if(!requireAuth())return;openSupportCreateV30();const form=$('modal').querySelector('form');if(!form)return;const names={request:'Желание',crowd:'Совместная покупка',deal:'Сделка'};form.elements.namedItem('subject').value='Проблема: '+(names[kind]||'Объявление');form.elements.namedItem('body').value=(names[kind]||'Объявление')+': '+String(id)+'\nВерсия сайта: 62.0.0\n\nЧто произошло: ';form.elements.namedItem('body').focus()}
function supportButtonV61(kind,id,host){if(!host||host.querySelector('[data-support-v61]'))return;const b=document.createElement('button');b.type='button';b.className='mini-link support-context-v61';b.dataset.supportV61='true';b.textContent='Сообщить о проблеме';b.onclick=()=>supportContextV61(kind,id);host.append(b)}
const requestBaseV61=showRequest;showRequest=function(id){const result=requestBaseV61.apply(this,arguments);supportButtonV61('request',id,$('modal'));return result};
const crowdBaseV61=showCrowdV200;showCrowdV200=function(id){const result=crowdBaseV61.apply(this,arguments);const host=$('modal').querySelector('.crowd-detail-v52'),c=crowdV200.find(x=>x.id===id);if(host&&c){const status=document.createElement('p');status.className='participation-v61';status.textContent=c.creator?'Ты организатор':c.joined?'Ты участвуешь':'Вместе — совместные покупки';host.prepend(status);supportButtonV61('crowd',id,host)}return result};
const dealBaseV61=openDealFlow;openDealFlow=async function(id){const actor=user?.id,promise=dealBaseV61.apply(this,arguments),host=$('dealFlowPanel');await promise;if(user?.id===actor&&host?.isConnected)supportButtonV61('deal',id,host)};
const crowdDealBaseV61=crowdLoadDealV213;crowdLoadDealV213=async function(id){await crowdDealBaseV61.apply(this,arguments);if(crowdOpenDialogId!==id)return;const host=$('crowdDealPanelV213'),status=$('modal').querySelector('.participation-v61');if(status&&host?.querySelector('[data-crowd-respond]')){status.replaceChildren();const b=document.createElement('button');b.className='btn ghost';b.type='button';b.textContent='Нужно подтвердить условия';b.onclick=()=>{host.closest('details').open=true;host.scrollIntoView({block:'start',behavior:'smooth'});host.querySelector('[data-crowd-respond]')?.focus()};status.append(b)}};
const profileBaseV61=renderProfile;renderProfile=function(){const result=profileBaseV61.apply(this,arguments),host=$('profileContent'),count=host?.querySelector('.population-v57');if(count)host.append(count);return result};

;
/* launch-v62.js */
async function launchRpcV62(action,data={}){if(action==='notification_target'&&!await launchServerAvailableV62())return notificationTargetFallbackV62(data.id);if(action==='summary'&&!await launchServerAvailableV62())throw Error('Серверная диагностика ещё не подключена');const r=await loadDeadlineV601(db.rpc('gimi_launch_v62',{p_action:action,p_data:data}),12000);if(r.error)throw r.error;return r.data}
async function openConnectionCheckV62(){const stamp=accountStampV29();enterViewV50('connection-check-v62',()=>openConnectionCheckV62());modal({title:'Проверка подключения',body:'<section id="connectionCheckV62" role="status">Проверяем доступ к желаниям…</section>'});const host=$('connectionCheckV62'),started=performance.now();try{let q=db.from('requests').select('id').limit(1);const controller=typeof AbortController==='undefined'?null:new AbortController();if(controller&&q.abortSignal)q=q.abortSignal(controller.signal);const r=await loadDeadlineV601(q,12000,()=>controller?.abort());if(!accountCurrentV29(stamp)||!host.isConnected)return;if(r.error)throw r.error;host.textContent='Сервер ответил за '+Math.round(performance.now()-started)+' мс. Версия сайта: 62.0.0. '+(user?'Вход в аккаунт выполнен.':'Гостевой режим.')}catch{if(!accountCurrentV29(stamp)||!host.isConnected)return;host.textContent='Сервер не ответил вовремя. Проверь интернет и повтори попытку. ';const retry=document.createElement('button');retry.type='button';retry.className='btn ghost';retry.textContent='Повторить';retry.onclick=openConnectionCheckV62;host.append(retry)}if(!host.isConnected)return;const report=document.createElement('button');report.type='button';report.className='btn ghost block';report.textContent='Скачать технический отчёт';report.onclick=downloadDiagnosticV62;host.append(report);if(user){const help=document.createElement('button');help.type='button';help.className='mini-link';help.textContent='Написать в поддержку';help.onclick=()=>{openSupportCreateV30();const form=$('modal').querySelector('form');if(form){form.elements.subject.value='Проблема с подключением';form.elements.body.value='Версия: 62.0.0\nРежим: '+(user?'вход выполнен':'гость')+'\nКоды ошибок: '+(diagnosticLocalV62.map(x=>x.code).join(', ')||'не зарегистрированы')+'\n\nЧто произошло: '}};host.append(help)}}
function downloadDiagnosticV62(){const report={version:'62.0.0',online:navigator.onLine!==false,events:diagnosticLocalV62};const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='gimi-diagnostics-62.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function openLaunchStatusV62(){if(!requireAuth())return;const stamp=accountStampV29();enterViewV50('launch-status-v62',()=>openLaunchStatusV62());modal({title:'Состояние сайта',body:'<section id="launchStatusV62">Получаем технические события…</section>'});const host=$('launchStatusV62');try{const s=await launchRpcV62('summary');if(!accountCurrentV29(stamp)||!host.isConnected)return;host.innerHTML='<p class="small muted">Обезличенные технические события за 24 часа. Сбор выборочный: до 5 событий на открытие сайта, до 30 в минуту и 1000 в сутки на сервере. Отсутствие событий не означает отсутствие ошибок.</p>'+((s.errors||[]).map(x=>`<article class="card"><b>${esc(x.code)} · ${Number(x.hits)} событий</b><p class="small muted">${esc(x.phase)} · ${esc(x.agent)} · ${esc(x.version)}</p></article>`).join('')||'<p>За последние сутки событий не зарегистрировано.</p>')}catch{if(host.isConnected&&accountCurrentV29(stamp)){host.textContent=launchServerReadyV62===false?'Серверная диагностика ещё не подключена. Локальный технический отчёт доступен в проверке подключения. ':'Не удалось получить диагностику. ';const b=document.createElement('button');b.className='btn ghost';b.textContent='Повторить';b.onclick=async()=>{await launchServerAvailableV62(true);openLaunchStatusV62()};host.append(b)}}}
const settingsBaseV62=openProfileSettingsV36;openProfileSettingsV36=function(){const r=settingsBaseV62();if(!user)return r;const host=$('modal'),b=document.createElement('button');b.type='button';b.className='btn ghost block';b.textContent='Проверка подключения';b.onclick=openConnectionCheckV62;host.append(b);if(isAdmin||isOwner){const status=b.cloneNode(true);status.textContent='Состояние сайта';status.onclick=openLaunchStatusV62;host.append(status)}return r};
// Notice repetition is folded, never discarded or marked read automatically.
function noticeClustersV62(rows){const groups=new Map();for(const n of rows){const key=JSON.stringify([n.title,n.offer_id||'',n.request_id||'',n.question_id||'',n.qa_event||'',n.auction_event||'',n.request_event||'']);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(n)}return [...groups.values()].map(items=>items.sort((a,b)=>Number(!b.read_at)-Number(!a.read_at)||Date.parse(b.created_at)-Date.parse(a.created_at)))}
function noticeEntryV62(n){return `<article class="card notif ${n.read_at?'read':''}"><b>${esc(n.title)}</b><p class="small muted">${esc(n.body)} · ${esc(new Date(n.created_at).toLocaleString('ru-RU'))}</p>${notificationActionMarkup(n)}</article>`}
renderNotificationsV36=function(){const host=$('noticePanelV36');if(!host)return;const groups=noticeGroupsV36(notifications).sort((a,b)=>Number(b.needs)-Number(a.needs)||Date.parse(b.rows[0].created_at)-Date.parse(a.rows[0].created_at)),reply=groups.filter(g=>g.needs),other=groups.filter(g=>!g.needs),shown=noticeTabV36==='reply'?reply:other;host.innerHTML=`<div class="notice-tabs-v36" role="group" aria-label="Тип уведомлений"><button class="btn ${noticeTabV36==='reply'?'':'ghost'}" onclick="setNoticeTabV36('reply')" aria-pressed="${noticeTabV36==='reply'}">Нужен ответ (${reply.length})</button><button class="btn ${noticeTabV36==='other'?'':'ghost'}" onclick="setNoticeTabV36('other')" aria-pressed="${noticeTabV36==='other'}">Остальные (${other.length})</button></div><p class="small muted">Показаны последние 50 событий.</p><button class="btn ghost block" onclick="markAllRead()">Отметить всё прочитанным</button><div id="notificationsList">${shown.map(g=>`<details class="notice-group-v36" ${g.needs||g.rows.length===1?'open':''}><summary>${esc(requests.find(r=>r.id===g.rid)?.title||g.rows[0].title)} <span class="chip">${g.rows.filter(n=>!n.read_at).length} новых · ${g.rows.length} событий</span></summary>${noticeClustersV62(g.rows).map(items=>noticeEntryV62(items[0])+(items.length>1?`<details class="notice-repeats-v62"><summary>Ещё ${items.length-1} событий</summary>${items.slice(1).map(noticeEntryV62).join('')}</details>`:'')).join('')}</details>`).join('')||'<p class="empty">В этом разделе событий нет.</p>'}</div><button class="btn ghost block" onclick="openSavedSearches()">Сохранённые поиски</button>`};
const noticeActionBaseV62=notificationActionMarkup;notificationActionMarkup=function(n){if(/^Поддержка.*№/.test(n.title||'')||n.offer_id&&(['Сделка ждёт следующего шага','Наступил согласованный срок сделки','Напоминание о сроке сделки'].includes(n.title)||(n.title||'').startsWith('Срок сделки')))return `<button class="btn ghost" onclick="openNoticeTargetV62('${n.id}')">${(n.title||'').startsWith('Поддержка')?'Открыть обращение':'Открыть этапы сделки'}</button>`;return noticeActionBaseV62(n)};
async function openNoticeTargetV62(id){if(!requireAuth()||!startAction('notice62:'+id))return;const stamp=accountStampV29(),actor=user.id;try{const t=await launchRpcV62('notification_target',{id});if(!accountCurrentV29(stamp))return;if(t.kind==='support')await openSupportTicketV30(t.id);else if(t.kind==='support_list')return openSupportV30();else if(t.kind==='deal')await openDealFlow(t.id);else return toast('Это событие уже недоступно');if(!accountCurrentV29(stamp))return;const r=await loadDeadlineV601(db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',actor),12000);if(r.error)throw r.error;if(accountCurrentV29(stamp)){const n=notifications.find(n=>n.id===id);if(n)n.read_at=new Date().toISOString();updateBadge()}}catch{if(accountCurrentV29(stamp))toast('Не удалось открыть событие. Повтори попытку.')}finally{endAction('notice62:'+id)}}

async function notificationTargetFallbackV62(id){const stamp=accountStampV29(),notice=notifications.find(n=>n.id===id);if(!notice||!user)throw Error('Недоступно');if((notice.title||'').startsWith('Поддержка')){const number=Number((notice.title||'').match(/№([0-9]+)/)?.[1]);if(!number)return{kind:'unavailable'};for(let offset=0;offset<300;offset+=30){const s=await loadDeadlineV601(serviceRpcV30('tickets',{offset}),12000);if(!accountCurrentV29(stamp))return{kind:'unavailable'};const t=s.items?.find(t=>Number(t.number)===number);if(t)return{kind:'support',id:t.id};if((s.items||[]).length<30)break}return{kind:'support_list'}}if(notice.offer_id){const r=await loadDeadlineV601(db.from('deals').select('id').eq('offer_id',notice.offer_id).order('selected_at',{ascending:false}).limit(1),12000);if(r.error)throw r.error;if(!accountCurrentV29(stamp))return{kind:'unavailable'};return r.data?.[0]?{kind:'deal',id:r.data[0].id}:{kind:'unavailable'}}return{kind:'unavailable'}}
const needsReplyBaseV62=noticeNeedsReplyV36;noticeNeedsReplyV36=n=>!n.read_at&&/^Поддержка · ответ/.test(n.title||'')||needsReplyBaseV62(n);
const supportBaseV62=openSupportV30;openSupportV30=async function(...args){const result=await supportBaseV62(...args);if(result?.host?.isConnected&&user?.id===result.actor){const b=document.createElement('button');b.type='button';b.className='mini-link';b.textContent='Проверка подключения и технический отчёт';b.onclick=openConnectionCheckV62;result.host.prepend(b)}return result};

;
/* history-v63.js */
/* Гими 63.0 — системная кнопка «Назад» (браузер, жест Android, PWA) возвращает на предыдущий экран приложения. */
(() => {
  if (!window.history?.pushState) return;
  const KEY = 'gimiBackV63';
  let hasEntry = !!history.state?.[KEY];
  let pendingRemoval = false;
  let handling = false;
  let timer = 0;

  const overlayOpen = () => !!$('overlay')?.classList.contains('show');
  const catalogFiltersOpen = () => { const node = $('catalogFilterOverlayV2321'); return !!node && !node.hidden; };
  const homeFiltersOpen = () => { const node = $('homeFiltersV231'); return !!node && !node.hidden; };
  const photoOpen = () => !!$('photoViewerV56');
  const canGoBack = () => photoOpen() || catalogFiltersOpen() || homeFiltersOpen() || overlayOpen() || viewFramesV50.length > 0 || mode !== 'home';

  async function goBack() {
    if (photoOpen()) return closePhotoViewerV56();
    if (catalogFiltersOpen()) return closeCatalogFiltersV2321();
    if (homeFiltersOpen()) return closeHomeFiltersV232();
    if (overlayOpen() || viewFramesV50.length) return arrowBackV50();
    if (mode !== 'home') return navigate('home');
  }

  /* Держим ровно одну служебную запись истории, пока в приложении есть куда возвращаться. */
  function sync() {
    if (handling || pendingRemoval) return;
    const can = canGoBack();
    if (can && !hasEntry) {
      history.pushState({ ...(history.state || {}), [KEY]: 1 }, '');
      hasEntry = true;
    } else if (!can && hasEntry) {
      hasEntry = false;
      pendingRemoval = true;
      history.back();
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(sync, 80);
  }

  addEventListener('popstate', async event => {
    if (pendingRemoval) {
      pendingRemoval = false;
      hasEntry = !!event.state?.[KEY];
      schedule();
      return;
    }
    if (event.state?.[KEY]) {
      /* Кнопка «Вперёд»: запись снова активна, экран не меняем. */
      hasEntry = true;
      schedule();
      return;
    }
    hasEntry = false;
    if (handling) return;
    handling = true;
    try {
      await goBack();
    } catch (error) {
      console.warn('Гими: не удалось вернуться назад', error);
    } finally {
      handling = false;
      schedule();
    }
  });

  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  schedule();
})();

;
/* premium-v64.js */
/* Гими 64 — интерактив премиального интерфейса. Данные, права и обработчики остаются в прежних файлах. */
(() => {
  const root = document.documentElement;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* хранилище недоступно */ } }
  };

  /* ---------- Режим движения: системная настройка, слабое устройство или выбор человека ---------- */
  const weakDevice = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) || navigator.connection?.saveData;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  function motionOn() {
    const saved = store.get('gimi-motion-v64');
    if (saved === 'on' || saved === 'off') return saved === 'on';
    return !reducedQuery.matches && !weakDevice;
  }
  function applyMotion() {
    const on = motionOn();
    root.dataset.motionV64 = on ? 'on' : 'off';
    const button = document.getElementById('motionToggleV64');
    if (button) {
      button.textContent = on ? 'Отключить анимации' : 'Включить анимации';
      button.setAttribute('aria-pressed', String(!on));
    }
    const story = document.getElementById('storyV64');
    if (story && !on) { story.dataset.step = '4'; story.style.setProperty('--p', '1'); }
    if (on) updateStory();
  }
  window.toggleMotionV64 = () => { store.set('gimi-motion-v64', motionOn() ? 'off' : 'on'); applyMotion(); };
  reducedQuery.addEventListener?.('change', applyMotion);

  /* ---------- Строка желания ---------- */
  let pendingWish = '';
  let pendingTimer = 0;
  function openWish(title) {
    const prefill = title ? { title } : {};
    if (typeof user !== 'undefined' && !user && title) {
      /* После входа откроем форму с уже введённым текстом. */
      pendingWish = title;
      clearInterval(pendingTimer);
      let ticks = 0;
      pendingTimer = setInterval(() => {
        ticks += 1;
        if (typeof user !== 'undefined' && user && pendingWish) {
          const text = pendingWish;
          pendingWish = '';
          clearInterval(pendingTimer);
          setTimeout(() => { if (!document.getElementById('overlay').classList.contains('show')) openRequest({ title: text }); }, 600);
        } else if (ticks > 600) { pendingWish = ''; clearInterval(pendingTimer); }
      }, 1000);
    }
    openRequest(prefill);
  }
  window.submitWishBarV64 = event => {
    event.preventDefault();
    const input = document.getElementById('wishInputV64');
    const text = input.value.trim().slice(0, 120);
    if (text && text.length < 4) {
      const bar = document.getElementById('wishBarV64');
      bar.classList.remove('shake-v64');
      void bar.offsetWidth;
      bar.classList.add('shake-v64');
      toast('Опиши желание чуть подробнее — от 4 символов');
      input.focus();
      return false;
    }
    openWish(text);
    return false;
  };
  window.wishHintV64 = button => {
    const input = document.getElementById('wishInputV64');
    input.value = button.textContent.trim();
    input.focus();
  };
  window.wantV64 = () => {
    if (typeof mode !== 'undefined' && mode === 'home') {
      const input = document.getElementById('wishInputV64');
      const text = input?.value.trim() || '';
      if (!text && input && input.getBoundingClientRect().bottom < 0) {
        input.scrollIntoView({ behavior: motionOn() ? 'smooth' : 'auto', block: 'center' });
        setTimeout(() => input.focus({ preventScroll: true }), motionOn() ? 500 : 0);
        return;
      }
    }
    openWish('');
  };

  /* Печатающаяся подсказка в пустой строке желания. */
  function typePlaceholder() {
    const input = document.getElementById('wishInputV64');
    if (!input) return;
    const samples = ['ноутбук для учёбы до 60 000 ₽', 'диван в гостиную, серый', 'велосипед для города', 'кофемашину для дома', 'ремонт ванной под ключ'];
    let sample = 0, length = 0, direction = 1, pause = 0;
    setInterval(() => {
      if (!motionOn() || document.hidden || document.activeElement === input || input.value) return;
      if (pause > 0) { pause -= 1; return; }
      length += direction;
      const text = samples[sample];
      input.placeholder = 'Хочу ' + text.slice(0, length) + (length < text.length ? '▍' : '');
      if (length >= text.length) { direction = -1; pause = 22; }
      else if (length <= 0) { direction = 1; sample = (sample + 1) % samples.length; pause = 4; }
    }, 70);
  }

  /* ---------- 3D-сцена первого экрана ---------- */
  function initStage() {
    const hero = document.getElementById('heroV64');
    const inner = hero?.querySelector('.stage-inner-v64');
    if (!hero || !inner) return;
    if (finePointer) {
      hero.addEventListener('pointermove', event => {
        if (!motionOn()) return;
        const rect = hero.getBoundingClientRect();
        inner.style.setProperty('--rx', (((event.clientX - rect.left) / rect.width - .5) * 14).toFixed(2));
        inner.style.setProperty('--ry', (((event.clientY - rect.top) / rect.height - .5) * -10).toFixed(2));
      });
      hero.addEventListener('pointerleave', () => { inner.style.setProperty('--rx', 0); inner.style.setProperty('--ry', 0); });
    }
  }

  /* ---------- История при прокрутке ---------- */
  let storyFrame = 0;
  function updateStory() {
    storyFrame = 0;
    const story = document.getElementById('storyV64');
    if (!story || !motionOn() || !story.offsetParent) return;
    const rect = story.getBoundingClientRect();
    const travel = rect.height - innerHeight;
    const progress = travel > 0 ? clamp((74 - rect.top) / travel, 0, 1) : 0;
    story.style.setProperty('--p', progress.toFixed(3));
    const step = String(Math.min(4, Math.floor(progress * 4.2) + 1));
    if (story.dataset.step !== step) story.dataset.step = step;
    const inner = document.querySelector('.stage-inner-v64');
    if (inner && scrollY < innerHeight) inner.style.setProperty('--sy', (scrollY * .12).toFixed(1));
  }
  addEventListener('scroll', () => { if (!storyFrame) storyFrame = requestAnimationFrame(updateStory); }, { passive: true });
  addEventListener('resize', () => { if (!storyFrame) storyFrame = requestAnimationFrame(updateStory); placeIndicator(); });

  /* ---------- Появление карточек при прокрутке ---------- */
  const revealSelector = '.social-feed>.card,#catalogRequests>.card,#crowdList>.card,.home-path-v32,.cat,.cta-v64,.seller-entry-v35,#activityContent>.card,#directChatListV237>.card,#chatList>.card';
  let firstPaint = true;
  setTimeout(() => { firstPaint = false; }, 2500);
  const revealObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in-v64');
      revealObserver.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -6% 0px' }) : null;
  function prepareReveal(scope) {
    if (!revealObserver || !motionOn()) return;
    let order = 0;
    for (const node of scope.querySelectorAll(revealSelector)) {
      if (node.dataset.revealV64) continue;
      node.dataset.revealV64 = '1';
      const rect = node.getBoundingClientRect();
      const visible = rect.top < innerHeight && rect.bottom > 0;
      /* Уже видимые блоки не прячем при обновлении списка, чтобы лента не мигала. */
      if (visible && !firstPaint) continue;
      node.classList.add('reveal-v64');
      node.style.setProperty('--d', (visible ? Math.min(order++, 8) * 55 : 0) + 'ms');
      revealObserver.observe(node);
    }
  }

  /* ---------- Наклон и подсветка интерактивных плиток ---------- */
  function initTilt() {
    if (!finePointer) return;
    const selector = '.wish-card,.crowd-card-v44,.home-path-v32,.cat';
    let current = null;
    const reset = node => { node.style.removeProperty('--tx'); node.style.removeProperty('--ty'); };
    document.addEventListener('pointermove', event => {
      if (!motionOn()) return;
      const node = event.target.closest?.(selector);
      if (current && current !== node) { reset(current); current = null; }
      if (!node) return;
      current = node;
      const rect = node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
      const power = node.matches('.wish-card,.crowd-card-v44') ? 3 : 8;
      node.style.setProperty('--tx', ((x - .5) * power).toFixed(2));
      node.style.setProperty('--ty', ((.5 - y) * power).toFixed(2));
      node.style.setProperty('--gx', (x * 100).toFixed(0) + '%');
      node.style.setProperty('--gy', (y * 100).toFixed(0) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (current) reset(current); current = null; });
  }

  /* ---------- Магнитные кнопки (только мышь) ---------- */
  function initMagnet() {
    if (!finePointer) return;
    document.addEventListener('pointermove', event => {
      if (!motionOn()) return;
      for (const button of document.querySelectorAll('.want-v64,.header-want-v64')) {
        const rect = button.getBoundingClientRect();
        if (!rect.width) continue;
        const dx = event.clientX - (rect.left + rect.width / 2), dy = event.clientY - (rect.top + rect.height / 2);
        const near = Math.abs(dx) < rect.width / 2 + 46 && Math.abs(dy) < rect.height / 2 + 46;
        button.style.translate = near ? `${(dx * .22).toFixed(1)}px ${(dy * .28).toFixed(1)}px` : '';
        button.style.setProperty('--mx', near ? (dx * .08).toFixed(1) + 'px' : '0px');
        button.style.setProperty('--my', near ? (dy * .1).toFixed(1) + 'px' : '0px');
      }
    }, { passive: true });
  }

  /* ---------- Нижний док: скользящий индикатор ---------- */
  function placeIndicator() {
    const dock = document.querySelector('.bottom');
    if (!dock) return;
    const active = dock.querySelector('.nav.active');
    if (!active) { dock.style.setProperty('--io', 0); return; }
    dock.style.setProperty('--io', 1);
    dock.style.setProperty('--ix', active.offsetLeft + 'px');
    dock.style.setProperty('--iw', active.offsetWidth + 'px');
  }

  /* Повторное нажатие на активный раздел возвращает к началу страницы. */
  function initDockTop() {
    const dock = document.querySelector('.bottom');
    if (!dock) return;
    dock.addEventListener('click', event => {
      const tab = event.target.closest('.nav');
      if (!tab || !tab.classList.contains('active')) return;
      setTimeout(() => {
        if (!tab.classList.contains('active')) return;
        scrollTo({ top: 0, behavior: motionOn() ? 'smooth' : 'auto' });
      }, 40);
    }, true);
  }

  /* Логотип: на главную и к началу страницы. */
  window.goHomeV68 = () => {
    const smooth = motionOn() ? 'smooth' : 'auto';
    if (typeof mode !== 'undefined' && mode !== 'home') { try { navigate('home'); } catch (error) { console.warn('Гими: переход на главную', error); } }
    setTimeout(() => scrollTo({ top: 0, behavior: smooth }), 60);
  };

  /* ---------- Шапка: знак бренда и кнопка «Хочу» ---------- */
  function initHeader() {
    const row = document.querySelector('header>.row');
    if (row && !document.getElementById('headerWantV64')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'headerWantV64';
      button.className = 'header-want-v64';
      button.textContent = 'Хочу';
      button.setAttribute('aria-label', 'Создать желание');
      button.onclick = () => window.wantV64();
      row.prepend(button);
    }
    syncHeaderWant();
  }
  function syncHeaderWant() {
    const button = document.getElementById('headerWantV64');
    const bar = document.getElementById('wishBarV64');
    if (!button || !bar) return;
    const home = document.getElementById('home').classList.contains('active');
    button.hidden = home && bar.getBoundingClientRect().bottom > 70;
  }
  addEventListener('scroll', syncHeaderWant, { passive: true });

  /* ---------- Бегущая строка: только настоящие открытые желания из ленты ---------- */
  function updateTicker() {
    const ticker = document.getElementById('tickerV64');
    if (!ticker) return;
    const titles = [...new Set([...document.querySelectorAll('#homeRequests .wish-card h3')].map(node => node.textContent.trim()).filter(Boolean))].slice(0, 14);
    const key = titles.join('|');
    if (ticker.dataset.key === key) return;
    ticker.dataset.key = key;
    if (titles.length < 3) { ticker.hidden = true; return; }
    const track = ticker.querySelector('.ticker-track-v64');
    track.textContent = '';
    for (const pass of [0, 1]) for (const title of titles) {
      const item = document.createElement('span');
      item.textContent = title;
      if (pass) item.setAttribute('aria-hidden', 'true');
      track.append(item);
    }
    track.style.setProperty('--dur', Math.max(24, titles.length * 6) + 's');
    ticker.hidden = false;
  }

  /* ---------- Жест: смахнуть окно вниз, чтобы закрыть ---------- */
  function initSwipe() {
    const sheet = document.getElementById('modal');
    if (!sheet) return;
    let startY = 0, deltaY = 0, active = false;
    sheet.addEventListener('touchstart', event => {
      active = sheet.scrollTop <= 0 && !sheet.classList.contains('chat-modal') && event.touches.length === 1 && event.touches[0].clientY - sheet.getBoundingClientRect().top < 72 && !event.target.closest('input,textarea,select');
      startY = event.touches[0].clientY; deltaY = 0;
    }, { passive: true });
    sheet.addEventListener('touchmove', event => {
      if (!active) return;
      deltaY = Math.max(0, event.touches[0].clientY - startY);
      sheet.style.transition = 'none';
      sheet.style.transform = `translateY(${deltaY}px)`;
    }, { passive: true });
    const finish = () => {
      if (!active) return;
      active = false;
      sheet.style.transition = 'transform .3s cubic-bezier(.22,.8,.24,1)';
      sheet.style.transform = '';
      setTimeout(() => { sheet.style.transition = ''; }, 320);
      if (deltaY > 110) closeModal();
    };
    sheet.addEventListener('touchend', finish);
    sheet.addEventListener('touchcancel', finish);
  }

  /* ---------- Запуск ---------- */
  let syncTimer = 0;
  function syncUi() {
    syncTimer = 0;
    placeIndicator();
    syncHeaderWant();
    prepareReveal(document);
    updateTicker();
  }
  function init() {
    applyMotion();
    initHeader();
    initStage();
    initTilt();
    initMagnet();
    initSwipe();
    initDockTop();
    typePlaceholder();
    syncUi();
    new MutationObserver(() => { if (!syncTimer) syncTimer = setTimeout(syncUi, 120); }).observe(document.querySelector('.app'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    document.fonts?.ready.then(placeIndicator);
    updateStory();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

;
/* launch-v65.js */
/* Гими 65 — вход и согласие, прямые ссылки на желания, лента для гостей. Права и данные проверяет сервер, как и раньше. */
(() => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /* ---------- Вход и регистрация ---------- */
  openAuth = function () {
    modal({
      title: 'Вход в Гими',
      body: `<p class="auth-lead-v65">Войди, чтобы публиковать желания, получать предложения продавцов и переписываться.</p>
<form onsubmit="authSubmit(event)" class="auth-form-v65">
<div class="fieldset"><label class="fieldlabel" for="authEmailV65">Электронная почта</label><input class="field" id="authEmailV65" name="email" type="email" required autocomplete="email" inputmode="email" placeholder="name@example.ru"></div>
<div class="fieldset"><label class="fieldlabel" for="authPasswordV65">Пароль</label><input class="field" id="authPasswordV65" name="password" type="password" minlength="6" required autocomplete="current-password" placeholder="Не короче 6 символов"></div>
<button class="btn block" type="submit" name="action" value="login" data-main-action-v51>Войти</button>
<div class="auth-new-v65"><p><strong>Впервые в Гими?</strong> Введи почту и придумай пароль выше — мы пришлём письмо для подтверждения.</p>
<label class="auth-consent-v65"><input type="checkbox" name="consent_terms"><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>
<label class="auth-consent-v65"><input type="checkbox" name="consent"><span>Даю <a href="./consent.html" target="_blank" rel="noopener">согласие на обработку персональных данных</a> и ознакомлен с <a href="./privacy.html" target="_blank" rel="noopener">политикой их обработки</a></span></label>
<button class="btn ghost block" type="submit" name="action" value="signup">Создать аккаунт</button></div>
</form>
<button class="mini-link auth-forgot-v65" type="button" onclick="openPasswordRecoveryV29()">Забыли пароль?</button>`
    });
  };
  const authSubmitBase = authSubmit;
  authSubmit = function (event) {
    if (event.submitter?.value === 'signup') {
      const fields = event.target.elements;
      const missing = !fields.consent_terms?.checked ? fields.consent_terms : !fields.consent?.checked ? fields.consent : null;
      if (missing) {
        event.preventDefault();
        toast(missing.name === 'consent' ? 'Отметь согласие на обработку персональных данных' : 'Прими соглашение и правила площадки');
        missing.focus();
        return;
      }
    }
    return authSubmitBase.apply(this, arguments);
  };

  /* ---------- Ссылка на желание ведёт прямо в приложение ---------- */
  function wishLink(id) {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('wish', id);
    return url.href;
  }
  shareWish = async function (id) {
    const wish = requests.find(item => item.id === id);
    const link = wishLink(id);
    const title = wish?.title ? 'Желание в Гими: ' + wish.title : 'Желание в Гими';
    try {
      if (navigator.share) await navigator.share({ title, url: link });
      else if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(link); toast('Ссылка скопирована'); }
      else prompt('Ссылка на желание', link);
    } catch (error) {
      if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой');
    }
  };
  async function openLinkedWish() {
    const id = new URLSearchParams(location.search).get('wish');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href);
    clean.searchParams.delete('wish');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    /* Ждём первую загрузку ленты, затем при необходимости дозагружаем само желание. */
    for (let tries = 0; tries < 40 && !(db && requests.length); tries += 1) await new Promise(resolve => setTimeout(resolve, 250));
    if (!db) return;
    if (!requests.some(item => item.id === id)) {
      try {
        const { data } = await db.from('requests').select('*').eq('id', id).maybeSingle();
        if (data && !data.is_hidden) requests.push(data);
      } catch { /* покажем понятное сообщение ниже */ }
    }
    if (requests.some(item => item.id === id)) { navigate('catalog'); showRequest(id); }
    else modal({
      title: 'Желание недоступно',
      body: `<p>Это желание закрыто, скрыто или удалено — открыть его по ссылке больше нельзя.</p>
<button class="btn block" type="button" data-main-action-v51 onclick="closeModal();navigate('catalog')">Смотреть другие желания</button>`
    });
  }

  /* ---------- Лента для гостей: объясняем раздел вместо окна входа ---------- */
  const loadSocialBase = loadSocialFeed;
  loadSocialFeed = function () {
    if (user) return loadSocialBase.apply(this, arguments);
    const host = $('socialContent');
    if (!host) return;
    host.innerHTML = `<section class="guest-v65"><h3>Лента сообщества</h3><p>Здесь покупатели и продавцы делятся находками, отзывами и историями сделок. Читать и публиковать могут участники Гими.</p><ul><li>Публикации и Stories по твоим интересам</li><li>Сообщества по категориям</li><li>Реакции и обсуждения желаний</li></ul><button class="btn block" type="button" data-main-action-v51 onclick="openAuth()">Войти или создать аккаунт</button><button class="btn ghost block" type="button" onclick="navigate('catalog')">Смотреть желания без входа</button></section>`;
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinkedWish); else openLinkedWish();
})();

;
/* focus-v66.js */
/* Гими 66 — режим фокуса: на виду остаётся ядро (желания, предложения, чат, сделки).
   Соцлента, звонки и тарифы не удалены: код и данные на месте, скрыты только входы в них.
   Чтобы вернуть раздел, поставь false у нужного ключа. */
(() => {
  const HIDE = { social: true, calls: true, tariffs: true };
  const root = document.documentElement;
  for (const [key, on] of Object.entries(HIDE)) if (on) root.setAttribute('data-hide-' + key + '-v66', '');

  if (HIDE.social) {
    /* Старые ссылки и уведомления, ведущие в ленту, открывают каталог. */
    const navigateBase = navigate;
    navigate = function (page) { return navigateBase.call(this, page === 'social' ? 'catalog' : page); };
  }

  /* Текст желания, введённый до входа, переживает регистрацию и подтверждение почты. */
  const KEY = 'gimi-pending-wish-v66';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const clear = () => { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } };
  const openRequestBase = openRequest;
  openRequest = function (prefill = {}) {
    const title = String(prefill?.title || '').trim();
    if (!user && title) { try { localStorage.setItem(KEY, JSON.stringify({ title: title.slice(0, 120), at: Date.now() })); } catch { /* хранилище недоступно */ } }
    if (user) clear();
    return openRequestBase.apply(this, arguments);
  };
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const pending = read();
    if (!pending || tries > 1800) { if (!pending || tries > 1800) clearInterval(timer); return; }
    if (Date.now() - pending.at > 3 * 24 * 3600 * 1000) { clear(); clearInterval(timer); return; }
    if (typeof user === 'undefined' || !user) return;
    if (document.getElementById('overlay').classList.contains('show')) return;
    clearInterval(timer);
    clear();
    toast('Продолжим с твоим желанием');
    openRequestBase({ title: pending.title });
  }, 1000);
})();

;
/* push-v67.js */
/* Гими 67 — уведомления на устройство. Подписка хранится на сервере и привязана к аккаунту. */
(() => {
  const VAPID_PUBLIC = 'BFiF8Krb3vtmPlPanpvZRKiMfxV4LklDEI_34SohbNyPR2hiZy-CegNY8ZxJJuzwh_qopVCbEm6wpQmAS9lW44o';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const keyBytes = () => { const pad = '='.repeat((4 - VAPID_PUBLIC.length % 4) % 4), raw = atob((VAPID_PUBLIC + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, ch => ch.charCodeAt(0)); };
  const call = async (action, data = {}) => { const { data: result, error } = await db.rpc('gimi_push_v67', { p_action: action, p_data: data }); if (error) throw error; return result; };
  const payload = sub => { const json = sub.toJSON(); return { endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, user_agent: navigator.userAgent.slice(0, 300) }; };
  const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(() => reject(new Error('Служебный скрипт сайта ещё не готов. Обнови страницу.')), 4000))]);
  async function current() { const reg = await ready(); return reg.pushManager.getSubscription(); }

  async function state() {
    if (!supported) return ios && !standalone ? 'ios-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    const sub = await current().catch(() => null);
    if (!sub) return 'off';
    try { const status = await call('status', { endpoint: sub.endpoint }); return status.this_device ? 'on' : 'stale'; } catch { return 'on'; }
  }
  async function enable() {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error(permission === 'denied' ? 'Уведомления запрещены в настройках устройства' : 'Разрешение не выдано');
    const reg = await ready();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes() });
    await call('subscribe', payload(sub));
  }
  async function disable() {
    const sub = await current();
    if (!sub) return;
    await call('unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }

  const TEXT = {
    'ios-install': ['Уведомления на iPhone', 'Сначала добавь Гими на экран «Домой»: в Safari нажми «Поделиться», затем «На экран „Домой“». Открой Гими с иконки и вернись сюда.'],
    unsupported: ['Уведомления на устройство', 'Этот браузер не поддерживает уведомления сайта. Новые события видны в колокольчике.'],
    denied: ['Уведомления запрещены', 'Разреши уведомления для Гими в настройках устройства, затем открой это окно снова.'],
    off: ['Уведомления на этом устройстве', 'Сообщим о новом предложении продавца и о сообщении, даже когда Гими закрыт.'],
    stale: ['Уведомления на этом устройстве', 'Устройство привязано к другому аккаунту. Включи уведомления заново.'],
    on: ['Уведомления включены', 'Это устройство получает уведомления Гими.']
  };
  async function renderRow() {
    const row = document.getElementById('pushRowV67');
    if (!row || !user) return;
    const kind = await state();
    if (!row.isConnected) return;
    const [title, text] = TEXT[kind];
    const buttons = kind === 'off' || kind === 'stale' ? '<button type="button" class="btn" data-main-action-v51 data-push-v67="enable">Включить уведомления</button>'
      : kind === 'on' ? '<button type="button" class="btn ghost" data-push-v67="test">Проверить</button><button type="button" class="mini-link" data-push-v67="disable">Отключить</button>' : '';
    row.innerHTML = `<strong>${title}</strong><p class="small muted">${text}</p>${buttons ? `<div class="push-actions-v67">${buttons}</div>` : ''}`;
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-push-v67]');
    if (!button) return;
    const action = button.dataset.pushV67;
    button.disabled = true;
    try {
      if (action === 'enable') { await enable(); toast('Уведомления включены'); }
      if (action === 'disable') { await disable(); toast('Уведомления отключены'); }
      if (action === 'test') { await call('test'); toast('Отправили проверочное уведомление'); }
    } catch (error) {
      const message = String(error?.message || error);
      toast(/Too many/.test(message) ? 'Подожди 20 секунд и повтори' : /No devices/.test(message) ? 'Сначала включи уведомления' : 'Не получилось: ' + message);
    } finally {
      button.disabled = false;
      renderRow();
    }
  });

  /* После публикации желания один раз предлагаем включить уведомления: в этот момент понятно, зачем они. */
  const ASK_KEY = 'gimi-push-asked-v72';
  window.gimiPushOfferV67 = async () => {
    if (typeof user === 'undefined' || !user || document.getElementById('pushOfferV72')) return;
    try { if (Date.now() - Number(localStorage.getItem(ASK_KEY) || 0) < 14 * 86400000) return; } catch { /* хранилище недоступно */ }
    const kind = await state().catch(() => 'unsupported');
    if (kind !== 'off' && kind !== 'ios-install') return;
    const bar = document.createElement('aside');
    bar.id = 'pushOfferV72';
    bar.className = 'push-offer-v72';
    bar.setAttribute('role', 'status');
    bar.innerHTML = kind === 'off'
      ? '<div><strong>Сообщить о первом предложении?</strong><span>Пришлём уведомление, когда продавец ответит.</span></div><button type="button" class="btn" data-push-offer-v72="yes">Включить</button><button type="button" class="push-offer-close-v72" data-push-offer-v72="no" aria-label="Не сейчас">×</button>'
      : '<div><strong>Не пропусти предложения</strong><span>Добавь Гими на экран «Домой» — тогда сможем присылать уведомления.</span></div><button type="button" class="push-offer-close-v72" data-push-offer-v72="no" aria-label="Понятно">×</button>';
    document.body.append(bar);
    setTimeout(() => bar.remove(), 20000);
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-push-offer-v72]');
    if (!button) return;
    try { localStorage.setItem(ASK_KEY, String(Date.now())); } catch { /* хранилище недоступно */ }
    const bar = document.getElementById('pushOfferV72');
    if (button.dataset.pushOfferV72 === 'yes') {
      button.disabled = true;
      try { await enable(); toast('Уведомления включены'); } catch (error) { toast('Не получилось: ' + String(error?.message || error)); }
    }
    bar?.remove();
  });

  /* Строка управления появляется вверху окна «Уведомления». */
  const modalBase = modal;
  modal = function (html) {
    const result = modalBase.apply(this, arguments);
    if (user && /Уведомления/.test(String(html?.title || ''))) {
      const head = document.querySelector('#modal .modalhead');
      if (head && !document.getElementById('pushRowV67')) {
        head.insertAdjacentHTML('afterend', '<section id="pushRowV67" class="push-row-v67" aria-live="polite"><p class="small muted">Проверяем уведомления на устройстве…</p></section>');
        renderRow();
      }
    }
    return result;
  };

  /* Если разрешение уже есть, тихо обновляем привязку устройства после входа. */
  let synced = false;
  setInterval(async () => {
    if (synced || typeof user === 'undefined' || !user || !supported || Notification.permission !== 'granted') return;
    synced = true;
    try { const sub = await current(); if (sub) await call('subscribe', payload(sub)); } catch { synced = false; }
  }, 5000);
})();

;
/* view-v69.js */
/* Гими 69 — вид ленты: плитка по две карточки (по умолчанию) или список. Выбор общий для главной и каталога и запоминается на устройстве. */
(() => {
  const KEY = 'gimi-catalog-view-v69';
  const read = () => { try { return localStorage.getItem(KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; } };
  const icons = {
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>'
  };
  const feeds = [];
  /* label — подпись со счётчиком, рядом с которой встаёт переключатель. */
  for (const [listId, labelId, name] of [['catalogRequests', 'catalogFilterSummary', 'Вид каталога'], ['homeRequests', 'homeFeedCountV231', 'Вид ленты']]) {
    const list = document.getElementById(listId), label = document.getElementById(labelId);
    if (!list || !label) continue;
    const row = document.createElement('div');
    row.className = 'view-row-v69';
    label.before(row);
    row.append(label);
    row.insertAdjacentHTML('beforeend', `<div class="view-toggle-v69" role="group" aria-label="${name}"><button type="button" data-view-v69="grid" aria-label="Плиткой" title="Плиткой">${icons.grid}</button><button type="button" data-view-v69="list" aria-label="Списком" title="Списком">${icons.list}</button></div>`);
    feeds.push({ list, row });
    new MutationObserver(() => { for (const card of list.querySelectorAll('.wish-card:not([tabindex])')) card.tabIndex = 0; }).observe(list, { childList: true });
    list.addEventListener('keydown', event => {
      if (list.dataset.viewV69 !== 'grid' || event.key !== 'Enter') return;
      const card = event.target.closest('.wish-card');
      if (card?.dataset.wishId && event.target === card) showRequest(card.dataset.wishId);
    });
  }
  if (!feeds.length) return;
  function apply(view) {
    for (const { list, row } of feeds) {
      list.dataset.viewV69 = view;
      for (const button of row.querySelectorAll('button[data-view-v69]')) button.setAttribute('aria-pressed', String(button.dataset.viewV69 === view));
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('.view-toggle-v69 button[data-view-v69]');
    if (!button) return;
    try { localStorage.setItem(KEY, button.dataset.viewV69); } catch { /* хранилище недоступно */ }
    apply(button.dataset.viewV69);
  });
  /* В плитке кнопки «Подробнее» нет: карточка открывается нажатием в любом месте. */
  window.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const card = event.target.closest?.('[data-view-v69="grid"] > .wish-card');
    if (!card || event.target.closest('button:not(.photo-retry-v51),a,input,select,details')) return;
    const id = card.dataset.wishId;
    if (!id || typeof showRequest !== 'function') return;
    event.preventDefault();
    event.stopPropagation();
    showRequest(id);
  }, true);
  apply(read());
})();

;
/* photos-v70.js */
/* Гими 70 — быстрые фото в ленте.
   1) Обложка берёт уже подписанную ссылку сразу, без второго запроса за «уменьшенной копией».
   2) Подписанные ссылки запоминаются на устройстве до истечения срока: при повторном открытии фото
      показываются без запроса ссылок, а браузер может взять сам файл из своего кэша. */
(() => {
  const KEY = 'gimi-photo-links-v70', MAX = 300;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
  let saveTimer = 0;
  const stored = load();
  function restore() {
    const now = Date.now() + 60000;
    for (const [path, record] of Object.entries(stored)) {
      if (!record || record.expires < now) { delete stored[path]; continue; }
      if (!requestPhotoCache.has(path)) Map.prototype.set.call(requestPhotoCache, path, { url: record.url, expires: record.expires });
    }
  }
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const entries = Object.entries(stored).sort((a, b) => b[1].expires - a[1].expires).slice(0, MAX);
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries))); } catch { /* хранилище недоступно или переполнено */ }
    }, 400);
  }
  /* ---------- Сжатие фото перед отправкой: длинная сторона до 1600 px ---------- */
  const SHRINK_BUCKETS = new Set(['hochu-request-images', 'hochu-offer-images', 'hochu-crowd-images-v43']);
  async function shrinkImage(file, max = 1600, quality = 0.82) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      if (scale === 1 && file.size <= 400 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, file.type, quality));
      if (!blob || blob.type !== file.type || blob.size >= file.size) return file;
      return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
    } catch {
      return file; /* не получилось сжать — отправляем оригинал, как раньше */
    } finally {
      bitmap?.close?.();
    }
  }
  window.gimiShrinkImageV70 = shrinkImage;
  /* Гими 115: в хранилище фото уходит только то, что браузер смог открыть как картинку, и только пересохранённым
     через canvas (JPEG/PNG/WebP). Повреждённый файл или текст с расширением .jpg не загружается. */
  const NOT_PHOTO = 'Файл не открывается как фото. Выбери снимок в формате JPEG, PNG или WebP.';
  async function safeImage(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error(NOT_PHOTO);
    if (typeof createImageBitmap !== 'function') return file; /* очень старый браузер: остаётся проверка типа и размера */
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw Error(NOT_PHOTO); }
    try {
      if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 60e6) throw Error(NOT_PHOTO);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, file.type, 0.82));
      /* Браузер открыл файл как картинку, но не умеет сохранять в этом формате (например, WebP в Safari):
         отправляем исходный файл — это настоящее изображение, а метаданные уберёт серверная проверка. */
      if (!blob || blob.type !== file.type) return file;
      return new File([blob], file.name, { type: file.type, lastModified: file.lastModified });
    } finally { bitmap.close?.(); }
  }
  window.gimiSafeImageV115 = safeImage;
  if (typeof uploadFileV54 === 'function') {
    const uploadBase = uploadFileV54;
    uploadFileV54 = async function (bucket, path, file, ...rest) {
      if (!SHRINK_BUCKETS.has(bucket)) return uploadBase.call(this, bucket, path, file, ...rest);
      let prepared;
      try { prepared = await safeImage(file); } catch (error) { return { data: null, error }; }
      const uploaded = await uploadBase.call(this, bucket, path, prepared, ...rest);
      /* Гими 116: серверная проверка содержимого. Включается флагом imageCheck в config.js после выкладки функции. */
      if (uploaded?.error || !window.HOCHU_CONFIG?.imageCheck || typeof db === 'undefined' || !db?.functions) return uploaded;
      /* Отказ — только когда сервер сам отклонил файл (422) или сказал, что файл чужой либо пропал (403, 404).
         Если проверка недоступна (нет связи, сбой или обновление функции), фото остаётся загруженным, как до её появления:
         обязательной её делает отдельный серверный флаг, и тогда непроверенное фото не даст привязать сама база. */
      try {
        const { data, error } = await db.functions.invoke('gimi-image-check-v116', { body: { bucket, path } });
        if (!error) return data?.ok === false && data?.code ? { data: null, error: Error(data.message || 'Фото не прошло проверку. Попробуй другой файл') } : uploaded;
        const response = error.context, status = Number(response?.status) || 0;
        if (![403, 404, 422].includes(status)) return uploaded;
        let info = null;
        try { info = await response.clone().json(); } catch { /* ответ без тела */ }
        /* 403 и 404 считаем отказом только с ответом самой функции: если функции нет на сервере, шлюз тоже отвечает 404. */
        if (status !== 422 && !(info?.ok === false && ['forbidden', 'not_found'].includes(info.code))) return uploaded;
        return { data: null, error: Error(info?.message || 'Фото не прошло проверку. Попробуй другой файл') };
      } catch { return uploaded; }
    };
  }
  /* Проверка сразу при выборе фото в желании: неподходящий файл убираем и объясняем почему. */
  if (typeof addRequestPhotos === 'function') {
    const addBase = addRequestPhotos;
    addRequestPhotos = function (input) {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null, before = new Set(state?.files || []);
      const result = addBase.apply(this, arguments);
      if (state && typeof createImageBitmap === 'function') for (const item of state.files.filter(entry => !before.has(entry))) {
        createImageBitmap(item.file).then(bitmap => bitmap.close?.(), () => {
          if (requestEditorState !== state) return;
          const index = state.files.indexOf(item);
          if (index < 0) return;
          state.files.splice(index, 1);
          try { URL.revokeObjectURL(item.url); } catch { /* уже освобождён */ }
          if (typeof renderRequestPhotoDraft === 'function') renderRequestPhotoDraft();
          toast('«' + String(item.file.name).slice(0, 40) + '»: ' + NOT_PHOTO);
        });
      }
      return result;
    };
  }

  if (typeof requestPhotoCache === 'undefined') return;
  /* Хранилище фото желаний открытое: у каждого фото постоянный адрес, запрашивать ссылку не нужно. */
  const PUBLIC_BASE = window.HOCHU_CONFIG?.supabaseUrl ? window.HOCHU_CONFIG.supabaseUrl.replace(/\/$/, '') + '/storage/v1/object/public/hochu-request-images/' : '';
  if (PUBLIC_BASE) {
    const publicUrl = path => PUBLIC_BASE + String(path).split('/').map(encodeURIComponent).join('/');
    requestPhotoCache.get = function (path) { return { url: publicUrl(path), expires: Date.now() + 86400000 }; };
    requestPhotoCache.has = function () { return true; };
  }
  /* Новые ссылки попадают в постоянное хранилище; очистка при смене аккаунта не теряет действующие ссылки. */
  requestPhotoCache.set = function (path, record) {
    if (record?.url && record.expires) { stored[path] = { url: record.url, expires: record.expires }; persist(); }
    return Map.prototype.set.call(this, path, record);
  };
  requestPhotoCache.clear = function () { Map.prototype.clear.call(this); restore(); };
  restore();

  if (typeof setRequestPhotoSourceV58 === 'function') {
    setRequestPhotoSourceV58 = function (image, record) {
      image.dataset.originalSrcV58 = record.url;
      const cover = image.closest('.request-cover');
      if (!cover) { image.src = record.url; return; }
      if (image.dataset.coverObservedV58 === record.url) return;
      image.dataset.coverObservedV58 = record.url;
      const show = () => { if (!image.isConnected) return; image.decoding = 'async'; image.src = record.url; image.hidden = false; };
      if (typeof IntersectionObserver === 'undefined') return void show();
      const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); show(); } }, { rootMargin: '600px' });
      observer.observe(cover);
    };
  }
  /* Запомненная ссылка перестала работать — забываем её и один раз запрашиваем новую. */
  const retried = new Set();
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.requestPhoto) return;
    const path = image.dataset.requestPhoto;
    if (retried.has(path)) return;
    retried.add(path);
    delete stored[path];
    Map.prototype.delete.call(requestPhotoCache, path);
    delete image.dataset.coverObservedV58;
    persist();
    if (typeof queueRequestPhotos === 'function') queueRequestPhotos();
  }, true);

  /* Подпись «Загружаем фото…» не должна висеть бесконечно: если за 20 секунд в галерее не появилось ни одного фото,
     показываем заглушку с кнопкой повтора (её рисует markRequestPhotoV51). */
  if (typeof queueRequestPhotos === 'function' && typeof markRequestPhotoV51 === 'function') {
    const baseQueue = queueRequestPhotos;
    let sweep = 0;
    queueRequestPhotos = function () {
      const result = baseQueue.apply(this, arguments);
      clearTimeout(sweep);
      sweep = setTimeout(() => {
        for (const gallery of document.querySelectorAll('.request-photo-gallery')) {
          if ([...gallery.querySelectorAll('a[data-request-photo-link]')].some(link => !link.hidden)) continue;
          for (const image of gallery.querySelectorAll('img[data-request-photo]')) if (image.dataset.photoStateV51 !== 'unavailable') markRequestPhotoV51(image, false);
        }
      }, 20000);
      return result;
    };
  }

  /* Если ссылки уже известны, показываем фото, не дожидаясь первой загрузки ленты. */
  if (typeof queueRequestPhotos === 'function') setTimeout(() => queueRequestPhotos(), 0);
})();

;
/* core-v72.js */
/* Гими 72 — умный разбор желания, порядок на экране желания, «Хочу то же», экономия, страница для продавцов, значки без эмодзи. */
(() => {
  const esc72 = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const money72 = value => new Intl.NumberFormat('ru-RU').format(Math.round(value)) + ' ₽';

  /* ---------- 1. Разбор желания из одной фразы: бюджет, город, категория ---------- */
  const CATEGORY_WORDS = [
    [/айфон|iphone|смартфон|телефон|ноутбук|планшет|наушник|телевизор|приставк|playstation|фотоаппарат/i, 'Электроника'],
    [/диван|шкаф|кроват|кресл|комод|стол(?!ов)|стул|матрас/i, 'Мебель'],
    [/холодильник|стиральн|пылесос|чайник|микроволнов|кофемашин|посудомо/i, 'Бытовая техника'],
    [/велосипед|самокат|лыж|сноуборд|гантел|тренаж[её]р|палатк/i, 'Спорт'],
    [/ремонт|мастер|уборк|репетитор|переезд|грузчик|няня|сантехник|электрик/i, 'Услуги'],
    [/автомобил|машин[ауы]\b|\bавто\b|toyota|kia|hyundai|lada|bmw/i, 'Авто'],
    [/шин[ыа]?\b|диск[иа]?\b|запчаст|аккумулятор|бампер/i, 'Запчасти и аксессуары'],
    [/коляск|детск|игрушк|автокресл|подгузник/i, 'Детские товары'],
    [/куртк|пальто|кроссовк|плать|джинс|обув|сумк/i, 'Одежда'],
    [/квартир|комнат[ау]|дом в|участок|аренд/i, 'Недвижимость'],
    [/дрел|перфоратор|шуруповерт|шуруповёрт|болгарк|инструмент/i, 'Инструменты'],
    [/корм|аквариум|щен|кот[её]н|переноск/i, 'Животные']
  ];
  let cityIndex = null;
  function findCity(candidate) {
    if (typeof russianCities === 'undefined') return '';
    if (!cityIndex) cityIndex = russianCities.map(row => [String(row[0]).toLowerCase().replace(/ё/g, 'е'), row[0]]);
    const words = candidate.toLowerCase().replace(/ё/g, 'е').trim();
    if (words.length < 3) return '';
    const exact = cityIndex.find(([low]) => low === words);
    if (exact) return exact[1];
    /* Падежи: «в Казани», «из Самары», «в Екатеринбурге» — сравниваем по основе без окончания. */
    const stem = text => text.replace(/(ом|ем|ой|ей|ою|ах|ях|а|я|е|и|ы|у|ю|ь|й)$/, '');
    const target = stem(words);
    if (target.length < 3) return '';
    const hit = cityIndex.find(([low]) => stem(low) === target && Math.abs(low.length - words.length) <= 2);
    return hit ? hit[1] : '';
  }
  function parseWish(text) {
    const source = String(text || ''), out = { title: source.trim() };
    const money = source.match(/(?:\b(?:до|за|бюджет|не дороже)\s*)?(\d[\d\s.,]*)\s*(млн|тыс\.?|т\.?\s?р\.?|к(?![а-яё])|₽|руб(?:лей|\.)?|р\.?(?![а-яё]))/i) || source.match(/\b(?:до|бюджет|не дороже)\s*(\d[\d\s]{2,})()/i);
    if (money) {
      let amount = parseFloat(money[1].replace(/\s/g, '').replace(',', '.'));
      const unit = (money[2] || '').toLowerCase();
      if (/^(тыс|т\.?\s?р|к)/.test(unit)) amount *= 1000;
      if (/^млн/.test(unit)) amount *= 1000000;
      if (amount >= 100 && amount <= 1000000000) { out.budget = Math.round(amount); out.title = out.title.replace(money[0], ' '); }
    }
    const place = source.match(/(?:^|\s)(?:в|во|из|г\.|город[еау]?)\s+([А-ЯЁ][а-яё]+(?:[-\s][А-ЯЁа-яё][а-яё]+){0,2})/);
    if (place) {
      const parts = place[1].split(/\s+/);
      for (let count = parts.length; count > 0 && !out.city; count -= 1) {
        const city = findCity(parts.slice(0, count).join(' '));
        if (city) { out.city = city; out.title = out.title.replace(new RegExp('\\s*(?:в|во|из|г\\.|город[еау]?)\\s+' + parts.slice(0, count).join('\\s+')), ' '); }
      }
    }
    const category = CATEGORY_WORDS.find(([pattern]) => pattern.test(source));
    if (category && typeof isKnownCategory === 'function' && isKnownCategory(category[1])) out.category = category[1];
    out.title = out.title.replace(/\s+(?:до|за|бюджет|не дороже)\s*$/i, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.;—-]+|[\s,;—-]+$/g, '');
    if (out.title.length < 4) out.title = source.trim();
    return out;
  }
  window.parseWishV72 = parseWish;

  /* Любое открытие формы только с названием дополняем распознанными полями. */
  const openRequestBase = openRequest;
  openRequest = function (prefill = {}) {
    if (prefill && prefill.title && !prefill.budget && !prefill.city && !prefill.category && !prefill.id) {
      const parsed = parseWish(prefill.title);
      prefill = { ...prefill, ...parsed };
    }
    return openRequestBase.call(this, prefill);
  };

  /* Подсказка под строкой желания: что распознали. */
  function bindHero() {
    const input = document.getElementById('wishInputV64'), bar = document.getElementById('wishBarV64');
    if (!input || !bar || document.getElementById('wishParsedV72')) return;
    const host = document.createElement('div');
    host.id = 'wishParsedV72';
    host.className = 'wish-parsed-v72';
    host.setAttribute('aria-live', 'polite');
    bar.after(host);
    let last = '';
    const show = () => {
      const parsed = parseWish(input.value), chips = [];
      if (parsed.category) chips.push(parsed.category);
      if (parsed.budget) chips.push('до ' + money72(parsed.budget));
      if (parsed.city) chips.push(parsed.city);
      const key = chips.join('|');
      if (key === last) return;
      last = key;
      host.innerHTML = chips.length ? '<span class="small muted">Распознали:</span>' + chips.map(chip => `<span class="chip green">${esc72(chip)}</span>`).join('') : '';
    };
    input.addEventListener('input', show);
    show();
  }

  /* ---------- 2. Сообщения: понятный текст при исчерпании лимита; повод включить уведомления ---------- */
  const toastBase = toast;
  toast = function (message) {
    let text = String(message ?? '');
    if (/Лимит публикаций исчерпан/.test(text)) text = 'Лимит публикаций на этот месяц исчерпан. Новые публикации станут доступны с первого числа.';
    const result = toastBase.call(this, text);
    if (/^Желание опубликовано/.test(text) && typeof window.gimiPushOfferV67 === 'function') setTimeout(() => window.gimiPushOfferV67(), 1800);
    return result;
  };

  /* ---------- 3. Экран желания: главное действие сверху, редкие — под «Ещё действия» ---------- */
  const SECONDARY = /^(?:[^A-Za-zА-Яа-яЁё]*)(Похожие желания|Скрыть: неинтересно|Пожаловаться|Сообщить о проблеме|Уведомить о цене|Статистика желания|Закрыть желание|Обновить)\s*$/;
  const PRIMARY = /Предложить вариант|Смотреть предложения продавцов/;
  let tidyTimer = 0;
  function currentWishId() { const key = typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key; return key && key.startsWith('request:') ? key.slice(8) : ''; }
  function tidyWish() {
    const id = currentWishId(), host = document.getElementById('modal');
    if (!id || !host || !document.getElementById('overlay').classList.contains('show')) return;
    const wish = requests.find(item => item.id === id);
    const buttons = [...host.querySelectorAll('button')].filter(button => !button.closest('.detailed-offer,form,.more-v72,.modalhead,details:not(.more-v72),.wish-tools-row-v49') && button.checkVisibility?.() !== false);
    const secondary = buttons.filter(button => SECONDARY.test(button.textContent.trim()));
    for (const button of buttons) if (PRIMARY.test(button.textContent)) button.classList.add('primary-v56', 'block');
    let more = host.querySelector('.more-v72');
    if (secondary.length) {
      if (!more) {
        more = document.createElement('details');
        more.className = 'more-v72';
        more.innerHTML = '<summary>Ещё действия</summary><div class="more-body-v72"></div>';
        (secondary[0].parentElement.closest('#modal > *') || secondary[0]).after(more);
      }
      const body = more.querySelector('.more-body-v72');
      for (const button of secondary) { button.classList.add('btn', 'ghost', 'block'); button.classList.remove('mini-link'); body.append(button); }
    }
    /* Кнопку «Хочу то же» заменила «Хочу такое же» (same-v108.js): без копирования чужого названия дословно и чужого бюджета. */
  }
  function scheduleTidy() { clearTimeout(tidyTimer); tidyTimer = setTimeout(tidyWish, 160); }
  /* ---------- 4. Заголовки и кнопки без эмодзи ---------- */
  const EMOJI = /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]|[◎▦♥♡☰↻＋])+\s*/u;
  const KEEP = /^[←→×⋯✓›‹➤]/;
  function cleanLabels(root) {
    for (const node of root.querySelectorAll('.page > .row > h2, .page > h2, .modalhead h2, .tab, .btn, .mini-link, .extra-sections-v40 button, #modal summary, .home-path-v32, .chip:not(.card h3 .chip)')) {
      if (node.closest('.bubble,.chat,.wish-card h3,[data-user-text],.notif,.view-toggle-v69,.request-cover')) continue;
      const first = [...node.childNodes].find(child => child.nodeType === 3 && child.textContent.trim());
      if (!first) continue;
      const text = first.textContent, lead = text.match(/^\s*/)[0], body = text.slice(lead.length);
      if (KEEP.test(body) || !EMOJI.test(body)) continue;
      const cleaned = body.replace(EMOJI, '');
      if (!cleaned.trim() && node.children.length === 0) continue; /* кнопка из одного значка остаётся как есть */
      first.textContent = lead + cleaned;
    }
  }

  /* ---------- 5. Экономия покупателя в профиле ---------- */
  function renderSavings() {
    const host = document.getElementById('profileContent');
    if (!host || !user || typeof deals === 'undefined') return;
    let saved = 0, count = 0;
    for (const deal of deals) {
      if (deal.buyer_id !== user.id || deal.status === 'cancelled') continue;
      const wish = requests.find(item => item.id === deal.request_id), offer = offers.find(item => item.id === deal.offer_id);
      const budget = Number(wish?.budget), price = Number(offer?.price ?? deal.offer_price);
      if (!budget || !price) continue;
      count += 1;
      if (budget > price) saved += budget - price;
    }
    const prior = document.getElementById('savingsV72');
    if (!count) { prior?.remove(); return; }
    const html = `<strong>${saved > 0 ? 'Сэкономлено ' + money72(saved) : 'Сделки в пределах бюджета'}</strong><span class="small muted">${saved > 0 ? 'Разница между твоим бюджетом и ценой выбранных предложений' : 'Выбранные предложения не дешевле бюджета'} · сделок: ${count}</span>`;
    if (prior) { if (prior.dataset.key !== html) { prior.innerHTML = html; prior.dataset.key = html; } return; }
    const card = document.createElement('section');
    card.id = 'savingsV72';
    card.className = 'savings-v72';
    card.dataset.key = html;
    card.innerHTML = html;
    host.prepend(card);
  }

  /* ---------- 6. Страница для продавцов ---------- */
  function openSellerIntro() {
    const open = requests.filter(item => item.status === 'open' && !item.is_hidden);
    const cities = new Set(open.map(item => item.city).filter(Boolean)).size;
    const total = open.reduce((sum, item) => sum + (Number(item.budget) || 0), 0);
    modal({
      title: 'Продавцам',
      body: `<section class="seller-intro-v72"><p class="lead-v72">Покупатель уже назвал товар, бюджет и город. Тебе остаётся предложить цену.</p>
<div class="seller-stats-v72"><div><strong>${open.length}</strong><span>открытых желаний</span></div><div><strong>${cities}</strong><span>${cities === 1 ? 'город' : 'городов'}</span></div><div><strong>${money72(total)}</strong><span>общий бюджет</span></div></div>
<ol class="seller-steps-v72"><li><b>Выбери желание.</b> В ленте видно, что ищут и сколько готовы заплатить.</li><li><b>Предложи свой вариант.</b> Цена, срок и условия — в одной форме.</li><li><b>Договорись в чате.</b> Покупатель сравнивает предложения и выбирает.</li></ol>
<p class="small muted">Размещение и ответы сейчас бесплатны. Комиссии с продажи нет: оплату ты получаешь напрямую от покупателя.</p>
<button type="button" class="btn block" data-main-action-v51 data-seller-go-v72="matches">Смотреть желания для меня</button><button type="button" class="btn ghost block" data-seller-go-v72="catalog">Вся лента желаний</button></section>`
    });
  }
  window.openSellerIntroV72 = openSellerIntro;
  document.addEventListener('click', event => {
    const go = event.target.closest?.('[data-seller-go-v72]');
    if (go) { closeModal(); if (go.dataset.sellerGoV72 === 'matches') sellerBase(); else navigate('catalog'); return; }
  });
  const sellerBase = openSellerMatches;
  const entry = document.querySelector('#home .seller-entry-v35 .action-seller');
  if (entry) entry.setAttribute('onclick', 'openSellerIntroV72()');

  /* ---------- Запуск ---------- */
  let syncTimer = 0, syncScope = null;
  function sync() {
    const root = syncScope || document;
    syncTimer = 0; syncScope = null;
    bindHero();
    cleanLabels(root);
    if (document.getElementById('profile')?.classList.contains('active')) renderSavings();
    scheduleTidy();
  }
  function init() {
    sync();
    /* Гими 94: изменение внутри открытого окна проверяется только в нём. */
    new MutationObserver(records => {
      syncScope = typeof mutationScopeV94 === 'function' ? mutationScopeV94(records, syncScope) : document;
      if (syncScope && !syncTimer) syncTimer = setTimeout(sync, 140);
    }).observe(document.body, { subtree: true, childList: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

;
/* social-v73.js */
/* Гими 73 — вход через Telegram и VK ID. Вход работает, когда в config.js заполнены telegramBotId и/или vkAppId,
   а на сервере заданы ключи провайдеров.
   Гими 102: кнопки видны в окне входа всегда, на обеих вкладках. Пока способ не подключён, на кнопке стоит «скоро»
   и нажатие честно об этом говорит. Значки — нейтральные метки в цветах сайта, не логотипы сервисов. */
(() => {
  const cfg = () => window.HOCHU_CONFIG || {};
  const telegramId = () => String(cfg().telegramBotId || '').trim();
  const vkId = () => String(cfg().vkAppId || '').trim();
  const endpoint = () => String(cfg().supabaseUrl || '').replace(/\/$/, '') + '/functions/v1/gimi-social-login-v73';
  const MESSAGES = { not_configured: 'Этот способ входа ещё не подключён', bad_signature: 'Не удалось подтвердить вход. Попробуй ещё раз', expired: 'Вход устарел. Попробуй ещё раз', vk_exchange_failed: 'VK не подтвердил вход. Попробуй ещё раз' };
  const VK_KEY = 'gimi-vk-login-v73', CONSENT_KEY = 'gimi-consent-v73';
  const random = length => { const bytes = crypto.getRandomValues(new Uint8Array(length)); return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, length); };

  async function finish(provider, data) {
    const response = await fetch(endpoint(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, data }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.token_hash) throw new Error(MESSAGES[result.error] || 'Не удалось войти. Попробуй позже');
    const { error } = await db.auth.verifyOtp({ token_hash: result.token_hash, type: 'magiclink' });
    if (error) throw new Error('Не удалось открыть сессию. Попробуй ещё раз');
    try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* хранилище недоступно */ }
    if (document.getElementById('overlay').classList.contains('show')) closeModal();
    toast(result.is_new ? 'Аккаунт создан. Добро пожаловать в Гими' : 'Вход в Гими выполнен');
    await refreshAll();
  }

  /* ---------- Telegram ---------- */
  let telegramReady = null;
  function loadTelegram() {
    if (window.Telegram?.Login) return Promise.resolve();
    telegramReady ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { telegramReady = null; reject(new Error('Не удалось связаться с Telegram')); };
      document.head.append(script);
    });
    return telegramReady;
  }
  function loginTelegram() {
    /* Окно Telegram открывается только из обработчика нажатия, поэтому скрипт загружается заранее. */
    if (!window.Telegram?.Login) { loadTelegram().catch(() => {}); throw new Error('Telegram ещё загружается. Нажми ещё раз'); }
    return new Promise((resolve, reject) => {
      window.Telegram.Login.auth({ bot_id: telegramId(), request_access: true }, user => {
        if (!user) return reject(new Error('Вход через Telegram отменён'));
        finish('telegram', Object.fromEntries(Object.entries(user).map(([key, value]) => [key, String(value)]))).then(resolve, reject);
      });
    });
  }

  /* ---------- VK ID: OAuth 2.1 с PKCE ---------- */
  const redirectUri = () => location.origin + location.pathname;
  async function loginVk() {
    const verifier = random(64), state = random(32);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sessionStorage.setItem(VK_KEY, JSON.stringify({ verifier, state, at: Date.now() }));
    const url = new URL('https://id.vk.com/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: vkId(), redirect_uri: redirectUri(), state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    location.assign(url.href);
  }
  async function resumeVk() {
    const params = new URLSearchParams(location.search), code = params.get('code'), state = params.get('state'), device = params.get('device_id');
    if (!code || !state || !device) return;
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(VK_KEY) || 'null'); sessionStorage.removeItem(VK_KEY); } catch { /* хранилище недоступно */ }
    history.replaceState(history.state, '', redirectUri());
    if (!saved || saved.state !== state || Date.now() - saved.at > 600000) return toast('Вход через VK не завершён. Попробуй ещё раз');
    for (let tries = 0; tries < 40 && !(typeof db !== 'undefined' && db); tries += 1) await new Promise(resolve => setTimeout(resolve, 150));
    try { await finish('vk', { code, state, device_id: device, code_verifier: saved.verifier, redirect_uri: redirectUri() }); }
    catch (error) { toast(String(error.message || error)); }
  }

  /* ---------- Кнопки в окне входа ---------- */
  const openAuthBase = openAuth;
  openAuth = function () {
    const result = openAuthBase.apply(this, arguments);
    const box = document.querySelector('#modal .auth-new-v65');
    const form = box?.closest('form');
    if (!box || !form || form.querySelector('.social-auth-v73')) return result;
    let agreed = false;
    try { agreed = localStorage.getItem(CONSENT_KEY) === '1'; } catch { /* хранилище недоступно */ }
    if (agreed) for (const field of box.querySelectorAll('input[type=checkbox]')) field.checked = true;
    const row = document.createElement('div');
    row.className = 'social-auth-v73';
    const button = (provider, mark, label, ready) => `<button type="button" class="social-btn-v102" data-social-v73="${provider}"${ready ? '' : ' data-soon-v102'}><i class="social-mark-v102" aria-hidden="true">${mark}</i><span>${label}</span>${ready ? '' : '<em>скоро</em>'}</button>`;
    /* Гими 113: пока ни один способ не подключён, заглушки «скоро» не показываем. */
    if (!telegramId() && !vkId()) return result;
    row.innerHTML = '<span>Или без пароля — через</span>' + button('telegram', 'Tg', 'Telegram', !!telegramId()) + button('vk', 'VK', 'VK ID', !!vkId());
    form.append(row);
    if (telegramId()) loadTelegram().catch(() => {});
    return result;
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-social-v73]');
    if (!button) return;
    if (button.hasAttribute('data-soon-v102')) return toast('Вход через ' + (button.dataset.socialV73 === 'telegram' ? 'Telegram' : 'VK ID') + ' скоро заработает. Пока войди по почте.');
    const form = button.closest('form');
    const missing = form && [form.elements.consent_terms, form.elements.consent].find(field => field && !field.checked);
    if (missing) {
      /* Согласия лежат на вкладке регистрации: если она скрыта, сначала показываем её. */
      if (form.dataset.authV77 === 'login') form.querySelector('[data-auth-tab-v77="signup"]')?.click();
      toast(missing.name === 'consent' ? 'Отметь согласие на обработку персональных данных' : 'Прими соглашение и правила площадки');
      return missing.focus();
    }
    button.disabled = true;
    try { await (button.dataset.socialV73 === 'telegram' ? loginTelegram() : loginVk()); }
    catch (error) { toast(String(error.message || error)); }
    finally { button.disabled = false; }
  });

  resumeVk();
})();

;
/* catalog-v76.js */
/* Гими 76 — интерактивный каталог: быстрые подборки, карта спроса, кольцо откликов и плавная перестройка карточек.
   Слой поверх прежних файлов: данные, права, фильтры и обработчики остаются прежними. Число предложений берётся
   тем же запросом, что и подпись «N предложений» на карточке (hochu_guidance_v32 → activity). */
(() => {
  const page = document.getElementById('catalog'), list = document.getElementById('catalogRequests');
  if (!page || !list || typeof renderCatalog !== 'function' || typeof visibleCatalogRequests !== 'function' || typeof catalogMarkupV62 !== 'function' || typeof wishActivityV32 === 'undefined') return;

  const state = { smart: new Set(), band: null, comp: null, map: false, rows: [], loading: false, failedAt: 0 };
  const BANDS = [[0, 10000, 'до 10 тыс.'], [10000, 30000, '10–30 тыс.'], [30000, 70000, '30–70 тыс.'], [70000, 150000, '70–150 тыс.'], [150000, Infinity, 'от 150 тыс.']];
  const COMPS = [['Без предложений', n => n === 0], ['1–4 предложения', n => n > 0 && n < 5], ['5 и больше', n => n >= 5]];
  const offerCount = row => { const s = wishActivityV32.get(row.id); return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null; };
  const bandOf = row => { const b = Number(row.budget) || 0; return BANDS.findIndex(([from, to]) => b >= from && b < to); };
  const SMART = {
    zero: ['Без конкуренции', row => offerCount(row) === 0],
    urgent: ['Срочные', row => /^Срок покупки: (Сегодня|На этой неделе)/.test(String(row.description || ''))],
    day: ['За сутки', row => Date.now() - Date.parse(row.created_at) < 864e5],
    big: ['От 100 000 ₽', row => Number(row.budget) >= 100000]
  };
  const wishesKind = () => typeof catalogKindV60 === 'undefined' || catalogKindV60 === 'wishes';
  const needCounts = () => state.map || state.smart.has('zero') || state.comp != null;
  const motionOn = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const words = (n, one, few, many) => typeof countWordV37 === 'function' ? countWordV37(n, one, few, many) : n + ' ' + many;

  function pass(row) {
    for (const key of state.smart) if (!SMART[key][1](row)) return false;
    if (state.map) return true; /* карта показывает все группы, выбранная ячейка действует только в ленте */
    if (state.band != null && bandOf(row) !== state.band) return false;
    if (state.comp != null) { const n = offerCount(row); if (n == null || !COMPS[state.comp][1](n)) return false; }
    return true;
  }

  /* ---------- Дополнительные условия подмешиваются только на время отрисовки каталога ---------- */
  let inCatalog = false;
  const baseVisible = visibleCatalogRequests;
  visibleCatalogRequests = function () { const rows = baseVisible.apply(this, arguments); return inCatalog ? rows.filter(pass) : rows; };
  const baseMarkup = catalogMarkupV62;
  catalogMarkupV62 = function (rows, kind, card) { if (kind === 'wishes') state.rows = rows; return baseMarkup.apply(this, arguments); };

  /* ---------- Разметка: заголовок, подборки, кнопка и панель карты ---------- */
  const title = page.querySelector(':scope > .row h2');
  if (title) { title.classList.add('title-v76'); title.innerHTML = 'Каталог <em>желаний</em>'; }
  const anchor = page.querySelector('.view-row-v69') || document.getElementById('catalogFilterSummary') || list;
  const tools = document.createElement('div');
  tools.id = 'catalogSmartV76'; tools.className = 'smart-v76'; tools.setAttribute('role', 'group'); tools.setAttribute('aria-label', 'Быстрые подборки');
  anchor.before(tools);
  const status = document.createElement('p');
  status.id = 'catalogStatusV76'; status.className = 'small muted'; status.setAttribute('role', 'status'); status.hidden = true;
  const panel = document.createElement('div');
  panel.id = 'catalogMapV76'; panel.className = 'map-v76 card'; panel.hidden = true;
  list.before(status, panel);
  const toggle = page.querySelector('.view-toggle-v69');
  if (toggle) toggle.insertAdjacentHTML('beforeend', '<button type="button" data-map-v76 aria-pressed="false" aria-label="Карта спроса" title="Карта спроса"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><circle cx="16.5" cy="8" r="3"/><circle cx="18" cy="17.5" r="1.6"/></svg></button>');

  function paintTools() {
    const on = wishesKind();
    tools.hidden = !on;
    const mapButton = page.querySelector('[data-map-v76]');
    if (mapButton) { mapButton.hidden = !on; mapButton.setAttribute('aria-pressed', String(on && state.map)); }
    if (on && state.map) page.dataset.mapV76 = '1'; else delete page.dataset.mapV76;
    if (!on) { status.hidden = true; panel.hidden = true; list.hidden = false; return; }
    tools.innerHTML = Object.keys(SMART).map(key => `<button type="button" class="chip-v76" data-smart-v76="${key}" aria-pressed="${state.smart.has(key)}">${SMART[key][0]}</button>`).join('')
      + (state.band != null ? `<button type="button" class="pill-v76" data-clear-v76="band" aria-label="Убрать условие: бюджет ${BANDS[state.band][2]}">Бюджет ${BANDS[state.band][2]} <span aria-hidden="true">✕</span></button>` : '')
      + (state.comp != null ? `<button type="button" class="pill-v76" data-clear-v76="comp" aria-label="Убрать условие: ${COMPS[state.comp][0]}">${COMPS[state.comp][0]} <span aria-hidden="true">✕</span></button>` : '');
    const waiting = needCounts() && (state.loading || pending().length > 0);
    status.hidden = !(needCounts() && (waiting || state.failedAt));
    status.textContent = state.failedAt && !state.loading ? 'Сведения о предложениях сейчас недоступны. Подборка может быть неполной.' : 'Считаем предложения по желаниям…';
    panel.hidden = !state.map;
    list.hidden = state.map;
  }

  function paintMap() {
    if (!state.map || !wishesKind()) return;
    const cells = COMPS.map(() => BANDS.map(() => 0));
    let unknown = 0;
    for (const row of state.rows) { const n = offerCount(row); if (n == null) { unknown++; continue; } cells[COMPS.findIndex(c => c[1](n))][bandOf(row)]++; }
    const top = Math.max(1, ...cells.flat());
    panel.innerHTML = `<p class="small muted">Каждый круг — группа желаний под текущие фильтры: чем он больше, тем больше желаний. Янтарный ряд — желания, на которые ещё никто не ответил. Нажмите на круг, чтобы открыть группу.${unknown ? ' Ещё считаем: ' + unknown + '.' : ''}</p><div class="map-grid-v76">`
      + COMPS.map((comp, ci) => `<span class="map-axis-v76 map-axis-y-v76">${comp[0]}</span>` + BANDS.map((band, bi) => { const n = cells[ci][bi], size = n ? 30 + Math.sqrt(n / top) * 62 : 0; return `<button type="button" class="map-cell-v76${ci === 0 ? ' zero' : ''}" data-cell-v76="${bi},${ci}" ${n ? '' : 'disabled'} aria-label="${comp[0]}, бюджет ${band[2]}: ${words(n, 'желание', 'желания', 'желаний')}"><i style="width:${size}%;height:${size}%">${n || ''}</i></button>`; }).join('')).join('')
      + '<span></span>' + BANDS.map(band => `<span class="map-axis-v76">${band[2]}</span>`).join('') + '</div>';
  }

  /* ---------- Число предложений для всех желаний под фильтрами (а не только видимых на экране) ---------- */
  function pending() { return baseVisible().filter(row => { const s = wishActivityV32.get(row.id); return !s || Date.now() - s.fetched > 300000; }).map(row => row.id).slice(0, 600); }
  async function ensureCounts() {
    if (!needCounts() || state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function') return;
    if (state.failedAt && Date.now() - state.failedAt < 60000) return;
    const ids = pending();
    if (!ids.length) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    const current = () => stamp == null || typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp);
    state.loading = true;
    let loaded = false;
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const batch = ids.slice(i, i + 100), rows = await guidanceRpcV32('activity', { ids: batch });
        if (!current()) return;
        const found = new Map((rows || []).map(row => [row.request_id, row]));
        for (const id of batch) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
        loaded = true;
      }
      state.failedAt = 0;
    } catch { state.failedAt = Date.now(); }
    finally { state.loading = false; }
    if (current() && (loaded || state.failedAt)) renderCatalog();
  }

  /* ---------- Плавная перестройка: карточки переезжают на новые места ---------- */
  const cardSelector = ':is(#catalogRequests,#homeRequests) > .wish-card[data-wish-id]';
  function snapshot() {
    if (!motionOn()) return null;
    const rects = new Map();
    for (const card of document.querySelectorAll('.page.active ' + cardSelector)) { const rect = card.getBoundingClientRect(); if (rect.bottom > -200 && rect.top < innerHeight + 200) rects.set(card.dataset.wishId, rect); }
    return rects.size ? rects : null;
  }
  function play(before) {
    if (!before || typeof Element.prototype.animate !== 'function') return;
    let shown = 0;
    for (const card of document.querySelectorAll('.page.active ' + cardSelector)) {
      const rect = card.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > innerHeight || card.classList.contains('reveal-v64') && !card.classList.contains('in-v64')) continue;
      const old = before.get(card.dataset.wishId);
      if (old) { const dx = old.left - rect.left, dy = old.top - rect.top; if (Math.abs(dx) > 2 || Math.abs(dy) > 2) card.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 460, easing: 'cubic-bezier(.22,.8,.24,1)' }); }
      else if (shown < 12) card.animate([{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], { duration: 360, delay: shown++ * 24, easing: 'ease-out', fill: 'backwards' });
    }
  }

  /* ---------- Каталог: прежняя отрисовка + новые части ---------- */
  const baseRender = renderCatalog;
  renderCatalog = function () {
    const on = wishesKind(), before = on && !list.hidden ? snapshot() : null;
    state.rows = []; inCatalog = on;
    let out;
    try { out = baseRender.apply(this, arguments); } finally { inCatalog = false; }
    paintTools();
    if (on) { paintMap(); paintRings(); if (!state.map) play(before); void ensureCounts(); }
    return out;
  };

  /* ---------- Кольцо откликов на карточке ---------- */
  const LENGTH = 2 * Math.PI * 17;
  function paintRings() {
    for (const card of document.querySelectorAll(cardSelector)) {
      const n = offerCount({ id: card.dataset.wishId });
      let ring = card.querySelector(':scope > .ring-v76');
      if (n == null) { ring?.remove(); continue; }
      if (!ring) { ring = document.createElement('span'); ring.className = 'ring-v76'; ring.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle class="fill" cx="20" cy="20" r="17" stroke-dasharray="0 ' + LENGTH.toFixed(1) + '"/></svg><b></b>'; card.append(ring); }
      if (ring.dataset.count === String(n)) continue;
      ring.dataset.count = n;
      ring.classList.toggle('zero', n === 0);
      ring.setAttribute('role', 'img');
      ring.setAttribute('aria-label', n ? words(n, 'предложение', 'предложения', 'предложений') : 'Пока нет предложений');
      ring.querySelector('b').textContent = n > 99 ? '99+' : n;
      const fill = ring.querySelector('.fill'), dash = (Math.min(n, 10) / 10 * LENGTH).toFixed(1) + ' ' + LENGTH.toFixed(1);
      requestAnimationFrame(() => fill.setAttribute('stroke-dasharray', dash));
    }
  }
  if (typeof renderWishActivityV32 === 'function') {
    const baseActivity = renderWishActivityV32;
    renderWishActivityV32 = function () { const out = baseActivity.apply(this, arguments); try { paintRings(); } catch { /* кольцо — украшение, лента важнее */ } return out; };
  }

  /* ---------- Действия ---------- */
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-smart-v76],[data-clear-v76],[data-map-v76],[data-cell-v76],.view-toggle-v69 button[data-view-v69]');
    if (!target) return;
    if (target.matches('[data-view-v69]')) {
      /* Переключение «плитка / список» выполняет прежний слой; здесь — выход из карты и плавный переезд карточек. */
      const before = snapshot(), wasMap = state.map && page.contains(target);
      if (wasMap) state.map = false;
      requestAnimationFrame(() => { if (wasMap) renderCatalog(); else play(before); });
      return;
    }
    if (!page.contains(target) || target.disabled) return;
    if (target.dataset.smartV76) { const key = target.dataset.smartV76; if (state.smart.has(key)) state.smart.delete(key); else state.smart.add(key); }
    else if (target.dataset.clearV76) state[target.dataset.clearV76] = null;
    else if (target.matches('[data-map-v76]')) state.map = !state.map;
    else if (target.dataset.cellV76) { const [band, comp] = target.dataset.cellV76.split(',').map(Number); state.band = band; state.comp = comp; state.map = false; }
    renderCatalog();
  }, true);

  paintTools();
})();

;
/* polish-v77.js */
/* Гими 77 — шлифовка интерфейса: карточки без фото, понятная карточка желания, вкладки входа,
   линейные значки категорий, инициалы вместо значка профиля, метка «Будь первым», автообновление.
   Слой только дорабатывает уже отрисованную разметку: данные, права и обработчики остаются прежними. */
(() => {
  if (typeof categoryTree === 'undefined' || !document.body) return;

  /* ---------- Линейные значки категорий в стиле остальных значков сайта ---------- */
  const ICONS = {
    'Электроника': '<path d="M8 3h8v18H8zM11 18h2"/>',
    'Авто': '<path d="M3 13l2-6h14l2 6v5H3zM3 13h18M7 18v2M17 18v2"/>',
    'Запчасти и аксессуары': '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
    'Недвижимость': '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
    'Работа': '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>',
    'Услуги': '<path d="M15 4a5 5 0 0 0-4.600 7L4 17.400V20h2.600l6.400-6.400A5 5 0 0 0 20 9l-3 3-3-1-1-3z"/>',
    'Одежда': '<path d="M8 4l4 3 4-3 5 4-3 3v9H6v-9L3 8z"/>',
    'Детские товары': '<path d="M4 13h7v7H4zM13 13h7v7h-7zM8.500 4h7v7h-7z"/>',
    'Красота': '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800zM18 16v4M16 18h4"/>',
    'Мебель': '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>',
    'Бытовая техника': '<path d="M5 3h14v18H5zM8 6h.01M11 6h.01"/><circle cx="12" cy="13" r="4"/>',
    'Для дома и дачи': '<path d="M8 3h8l3 8H5zM12 11v9M8 20h8"/>',
    'Стройматериалы': '<path d="M3 5h18v14H3zM3 12h18M9 5v7M15 12v7"/>',
    'Инструменты': '<path d="M6 4h9l3 3h-3v3H6zM10 10v10h3V10"/>',
    'Сад': '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l8-8"/>',
    'Компьютеры': '<path d="M5 5h14v11H5zM2 19h20"/>',
    'Спорт': '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.600 5.600c3 3 3 9.800 0 12.800M18.400 5.600c-3 3-3 9.800 0 12.800"/>',
    'Хобби и отдых': '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    'Животные': '<path d="M12 13c-3 0-5 2.500-5 4.500S9 20 12 20s5-.500 5-2.500S15 13 12 13z"/><ellipse cx="7" cy="10" rx="1.500" ry="2"/><ellipse cx="17" cy="10" rx="1.500" ry="2"/><ellipse cx="10" cy="6" rx="1.500" ry="2"/><ellipse cx="14" cy="6" rx="1.500" ry="2"/>',
    'Бизнес и оборудование': '<path d="M3 20V10l6 4v-4l6 4V5h6v15zM7 20v-3M12 20v-3M17 20v-3"/>',
    'Путешествия': '<path d="M5 8h14v12H5zM9 8V4h6v4M9 12v4M15 12v4"/>',
    'Продукты питания': '<path d="M4 10h16l-2 10H6zM8 10l4-6 4 6"/>',
    'Цветы и подарки': '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1.500-3.500-5-3.500-5-1.500S9.500 7 12 7zM12 7c1.500-3.500 5-3.500 5-1.500S14.500 7 12 7z"/>',
    'Другое': '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>'
  };
  const groupOf = value => { try { return categoryGroup(String(value || '').trim()); } catch { return null; } };
  const svg = name => `<svg class="cat-icon-v77" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ICONS['Другое']}</svg>`;
  const tint = name => Math.max(0, categoryTree.findIndex(group => group[1] === name)) % 6;
  const emojiToName = new Map(categoryTree.map(([icon, name]) => [icon, name]));
  const optionPrefix = categoryTree.map(([icon, name]) => [icon + ' ' + name, name]);

  function paintIcons(root) {
    for (const node of root.querySelectorAll('.wish-avatar:not([data-icon-v77]),.cat>span[aria-hidden]:not([data-icon-v77])')) {
      const name = emojiToName.get(node.textContent.trim());
      if (!name) continue;
      node.dataset.iconV77 = '1';
      node.innerHTML = svg(name);
    }
    for (const option of root.querySelectorAll('option:not([data-icon-v77])')) {
      option.dataset.iconV77 = '1';
      const hit = optionPrefix.find(([text]) => option.textContent === text);
      if (hit) option.textContent = hit[1];
    }
  }

  /* ---------- Карточка без фото: картинка по смыслу желания ----------
     Сначала ищем знакомое слово в названии, затем берём рисунок категории. Оттенок фона зависит
     от самого желания, чтобы соседние карточки одной категории не сливались. */
  const ART = {
    phone: '<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M10.500 5h3"/><circle cx="12" cy="18" r=".6"/>',
    laptop: '<rect x="4.500" y="5" width="15" height="10" rx="1.500"/><path d="M2 18.500h20l-1.500-3.500h-17z"/>',
    tablet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.500"/><rect x="17" y="14" width="4" height="6" rx="1.500"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="1.500"/><path d="M8 20h8M12 17v3"/>',
    camera: '<path d="M3 8h4l1.500-2.500h7L17 8h4v11H3z"/><circle cx="12" cy="13.500" r="3.500"/>',
    console: '<path d="M7 8h10a4.500 4.500 0 0 1 4.400 5.400l-.800 3.800a2 2 0 0 1-3.500.900L15 16H9l-2.100 2.100a2 2 0 0 1-3.500-.900l-.800-3.800A4.500 4.500 0 0 1 7 8z"/><path d="M7.500 11v3M6 12.500h3"/><circle cx="16.500" cy="12.500" r=".7"/>',
    watch: '<rect x="7" y="7" width="10" height="10" rx="3"/><path d="M9 7l.800-4h4.400l.800 4M9 17l.800 4h4.400l.800-4M12 10v2.500l1.500 1"/>',
    car: '<path d="M3 16v-3.500l2-5h14l2 5V16zM3 12.500h18"/><circle cx="7" cy="16.500" r="1.800"/><circle cx="17" cy="16.500" r="1.800"/>',
    tire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
    bike: '<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="M6 16l4-8h5l3 8M10 8l4 8M9 6h3M15 8l-1-3h2.500"/>',
    table: '<path d="M3 8h18M5 8v11M19 8v11M5 12h14"/>',
    bed: '<path d="M3 18v-8M3 13h18v5M21 18v-5a3 3 0 0 0-3-3h-7v3"/><circle cx="7" cy="10.500" r="1.500"/>',
    wardrobe: '<rect x="5" y="3" width="14" height="16" rx="1"/><path d="M12 3v16M10 11v1.500M14 11v1.500M7 19v2M17 19v2"/>',
    fridge: '<rect x="6" y="2.500" width="12" height="19" rx="1.500"/><path d="M6 10h12M9 5.500v2M9 12.500v3"/>',
    vacuum: '<circle cx="12" cy="14" r="7"/><circle cx="12" cy="14" r="2.500"/><path d="M9 5h6"/>',
    coffee: '<path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a2 2 0 0 1 0 4h-2M8 3v2M12 3v2"/>',
    shoes: '<path d="M3 17v-6l4 1 2-4 3 5 6 1.500a3 3 0 0 1 3 2.500zM3 19h18"/>',
    bag: '<path d="M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2"/>',
    stroller: '<path d="M4 5h2l2 9h9a5 5 0 0 0-5-9v9"/><circle cx="9" cy="18.500" r="1.500"/><circle cx="16" cy="18.500" r="1.500"/>',
    book: '<path d="M12 6c-2-1.500-5-2-8-1.500v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500v-13c-3-.500-6 0-8 1.500zM12 6v13"/>',
    drill: '<path d="M4 9h9v4H4zM13 10h5l2 1.500-2 1.500h-5M7 13v6h3v-6"/>',
    cake: '<path d="M4 14h16v5H4zM6 14v-4h12v4M12 10V6"/><circle cx="12" cy="4.500" r="1"/>'
  };
  const WORDS = [
    [/айфон|iphone|смартфон|телефон|samsung|galaxy|xiaomi|redmi|pixel|honor|huawei|realme/, 'phone'],
    [/ноутбук|macbook|макбук|laptop/, 'laptop'],
    [/планшет|ipad|айпад|электронн\S* книг/, 'tablet'],
    [/наушник|airpods|гарнитура/, 'headphones'],
    [/телевизор|монитор|проектор/, 'tv'],
    [/фотоаппарат|фотокамер|видеокамер|объектив|canon|nikon|fujifilm|gopro/, 'camera'],
    [/приставк|playstation|ps ?[45]|xbox|nintendo|геймпад/, 'console'],
    [/часы|часов|watch/, 'watch'],
    [/шин[аыу]|резин[аыу]|диск[иа]|колес|колёс/, 'tire'],
    [/велосипед|самокат/, 'bike'],
    [/автомобил|машин[аую]|кроссовер|седан|toyota|bmw|kia|hyundai|lada|лада|минивэн/, 'car'],
    [/диван|кресл/, 'Мебель'],
    [/кроват|матрас/, 'bed'],
    [/шкаф|комод|гарнитур|стеллаж/, 'wardrobe'],
    [/стол|стул/, 'table'],
    [/холодильник|морозильн/, 'fridge'],
    [/пылесос/, 'vacuum'],
    [/стиральн|посудомо|сушильн/, 'Бытовая техника'],
    [/кофемашин|кофеварк|чайник/, 'coffee'],
    [/кроссовк|ботинк|обув|туфл|сапог|кеды/, 'shoes'],
    [/сумк|рюкзак|чемодан/, 'bag'],
    [/пальто|куртк|пуховик|костюм|плать|джинс/, 'Одежда'],
    [/коляск|автокресл/, 'stroller'],
    [/игрушк|lego|лего|конструктор/, 'Детские товары'],
    [/гитар|пианино|синтезатор|барабан/, 'Хобби и отдых'],
    [/книг|учебник/, 'book'],
    [/дрель|шуруповерт|шуруповёрт|перфоратор|болгарк/, 'drill'],
    [/торт|выпечк|пирог/, 'cake'],
    [/квартир|комнат|дом[аеу]?(?![а-яё])|дач[аиу]|гараж/, 'Недвижимость'],
    [/собак|кошк|котён|котен|щен|корм для/, 'Животные'],
    [/тур(?![а-яё])|путёвк|путевк|отель|экскурси/, 'Путешествия'],
    [/букет|цвет[ыо]|роз[ыау](?![а-яё])|подар|сувенир/, 'Цветы и подарки'],
    [/ремонт|уборк|переезд|перетяжк|установк/, 'Услуги']
  ];
  const artFor = (title, category) => {
    const text = String(title || '').toLowerCase();
    for (const [pattern, key] of WORDS) if (pattern.test(text)) return ART[key] || ICONS[key];
    const group = groupOf(category);
    return ICONS[group ? group[1] : 'Другое'] || ICONS['Другое'];
  };
  const shade = id => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 6; };
  function paintCovers(root) {
    /* Желания и группы «Вместе» оформляются одинаково. */
    for (const cover of root.querySelectorAll(':is(.wish-card,.crowd-card-v44) .empty-cover-v56:not([data-cover-v77])')) {
      const card = cover.closest('.wish-card,.crowd-card-v44'), title = card.querySelector('h3')?.textContent;
      let category = card.querySelector('.wish-meta span:last-child')?.textContent;
      if (!category) for (const node of card.querySelectorAll('span,small,p')) { if (!node.children.length && groupOf(node.textContent)) { category = node.textContent; break; } }
      cover.dataset.coverV77 = String(shade(card.dataset.wishId || title));
      cover.innerHTML = `<svg class="cat-icon-v77 art-v81" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${artFor(title, category)}</svg>`;
    }
  }

  /* ---------- Метка «Будь первым» на чужих желаниях без предложений ---------- */
  function paintFirst(root) {
    for (const card of root.querySelectorAll(':is(#catalogRequests,#homeRequests) > .wish-card')) {
      const zero = !!card.querySelector(':scope > .ring-v76.zero'), mine = /^Мо[ёе]/.test(card.querySelector('.wish-author')?.textContent || '');
      const open = !!card.querySelector('.wish-top .chip.green');
      let badge = card.querySelector(':scope > .first-v77');
      if (zero && !mine && open) { if (!badge) { badge = document.createElement('span'); badge.className = 'first-v77'; badge.textContent = 'Будь первым'; card.append(badge); } }
      else badge?.remove();
    }
  }

  /* ---------- Инициалы вместо значка 👤 ---------- */
  const initial = text => (String(text || '').trim().match(/[A-Za-zА-Яа-яЁё0-9]/) || ['•'])[0].toUpperCase();
  function paintAvatars(root) {
    for (const avatar of root.querySelectorAll('.buyer-avatar-v50')) {
      if (avatar.querySelector('img')) { avatar.classList.remove('ava-v77'); continue; } /* фото покупателя важнее буквы */
      const letter = initial(avatar.parentElement?.querySelector('.buyer-identity-text-v50 strong')?.textContent);
      if (avatar.textContent !== letter) { avatar.textContent = letter; avatar.classList.add('ava-v77'); }
    }
    for (const holder of root.querySelectorAll('.user-avatar-v48')) {
      const mark = holder.querySelector(':scope > span[aria-hidden]');
      if (!mark || holder.querySelector('img')) continue;
      const letter = initial(holder.parentElement?.querySelector('.user-name-v48 h3')?.textContent);
      if (mark.textContent !== letter) { mark.textContent = letter; mark.classList.add('ava-v77'); }
    }
    for (const node of root.querySelectorAll('#inbox b,#modal .dm-profile-link')) {
      const first = node.firstChild;
      if (!first || first.nodeType !== 3 || !first.nodeValue.startsWith('👤 ')) continue;
      const name = first.nodeValue.slice(3), avatar = document.createElement('span');
      avatar.className = 'ava-v77 ava-inline-v77'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = initial(name);
      first.nodeValue = name; node.prepend(avatar);
    }
  }

  /* ---------- Свой профиль: буква или фото в кнопке шапки и в личном кабинете ---------- */
  const meButton = document.getElementById('headerProfileV43'), meIcon = meButton ? meButton.innerHTML : '';
  /* Гими 103: слова после чисел на главной согласуются с числом — «1 активное желание», «24 категории». */
  function paintCounts() {
    const form = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
    const set = (id, key, one, few, many) => {
      const n = Number(document.getElementById(id)?.textContent), word = document.querySelector('[data-count-word-v103="' + key + '"]');
      if (!word || !Number.isFinite(n)) return;
      const text = form(n, one, few, many);
      if (word.textContent !== text) word.textContent = text;
    };
    set('countRequests', 'wishes', 'активное желание', 'активных желания', 'активных желаний');
    set('categoryCount', 'categories', 'категория', 'категории', 'категорий');
  }

  function paintMe() {
    const signed = typeof user !== 'undefined' && user ? user : null, mine = typeof profile !== 'undefined' && profile ? profile : null;
    const name = signed ? (mine?.display_name || mine?.name || signed.email || '') : '';
    for (const mark of document.querySelectorAll('#profileContent div.avatar')) {
      if (mark.textContent.trim() === '👤') { mark.textContent = initial(name); mark.classList.add('ava-v77'); }
    }
    if (!meButton) return;
    const path = signed && mine?.avatar_path && typeof avatarURL === 'function' ? mine.avatar_path : '';
    const key = signed ? (path ? 'photo:' + path : 'letter:' + initial(name)) : 'guest';
    if (meButton.dataset.meV77 === key) return;
    meButton.dataset.meV77 = key;
    if (!signed) { meButton.innerHTML = meIcon; meButton.setAttribute('aria-label', 'Профиль'); return; }
    meButton.setAttribute('aria-label', 'Мой профиль');
    const mark = document.createElement('span');
    mark.className = 'ava-v77 me-v77'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = initial(name);
    meButton.replaceChildren(mark);
    if (path) {
      const img = document.createElement('img');
      img.alt = ''; img.className = 'me-photo-v77';
      img.onload = () => { if (meButton.dataset.meV77 === key) mark.replaceChildren(img); };
      img.src = avatarURL(path);
    }
  }

  /* ---------- Карточка желания: срок словами, без технических строк ---------- */
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const plural = (n, one, few, many) => { const t = Math.abs(n) % 100, u = t % 10; return n + ' ' + (t >= 11 && t <= 14 ? many : u === 1 ? one : u >= 2 && u <= 4 ? few : many); };
  function paintDetails(root) {
    const modalNode = document.getElementById('modal');
    if (!modalNode || !modalNode.querySelector('.request-price-v49')) return;
    const line = modalNode.querySelector('.request-lifetime-panel > b:not([data-life-v77])');
    if (line) {
      line.dataset.lifeV77 = '1';
      const m = line.textContent.match(/^Актуально до (\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2})(?::\d{2})?$/);
      if (m) {
        const until = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]), left = until - Date.now(), day = +m[1] + ' ' + MONTHS[+m[2] - 1];
        if (Number.isFinite(left) && left > 0) {
          const days = Math.floor(left / 864e5);
          line.title = line.textContent;
          line.textContent = days >= 1 ? `Актуально ещё ${plural(days, 'день', 'дня', 'дней')} — до ${day}` : `Актуально до конца дня, ${day}`;
        }
      }
    }
    for (const row of modalNode.querySelectorAll('.spec-list-v51 > div')) {
      if (row.querySelector('dt')?.textContent.trim() !== 'Дата выбора срока') continue;
      const list = row.parentElement, box = list.closest('.extra-specs-v5101');
      row.remove();
      if (box && !list.children.length) box.remove();
    }
    for (const caption of modalNode.querySelectorAll('.extra-specs-title-v5101')) if (caption.textContent === 'Другие характеристики') caption.textContent = 'Детали';
  }

  /* ---------- Вход и регистрация — две вкладки вместо одной длинной формы ---------- */
  function paintAuth() {
    const form = document.querySelector('#modal form.auth-form-v65:not([data-auth-v77])');
    if (!form) return;
    const login = form.querySelector('button[type=submit][value=login]'), signup = form.querySelector('button[type=submit][value=signup]');
    const block = form.querySelector('.auth-new-v65'), password = form.querySelector('input[name=password]');
    if (!login || !signup || !block) return;
    const tabs = document.createElement('div');
    tabs.className = 'auth-tabs-v77'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Вход или регистрация');
    tabs.innerHTML = '<button type="button" role="tab" data-auth-tab-v77="login">Вход</button><button type="button" role="tab" data-auth-tab-v77="signup">Регистрация</button>';
    form.prepend(tabs);
    const hint = block.querySelector(':scope > p');
    if (hint) hint.textContent = 'Придумай пароль — мы пришлём письмо для подтверждения почты.';
    const marker = document.createComment('auth-v77');
    block.after(marker);
    const set = kind => {
      form.dataset.authV77 = kind;
      for (const tab of tabs.children) tab.setAttribute('aria-selected', String(tab.dataset.authTabV77 === kind));
      /* Enter отправляет первую кнопку формы, поэтому на вкладке регистрации блок с согласиями встаёт перед кнопкой входа. */
      if (kind === 'signup') login.before(block); else marker.before(block);
      signup.classList.toggle('primary-v56', kind === 'signup'); signup.classList.toggle('ghost', kind !== 'signup');
      if (password) password.autocomplete = kind === 'signup' ? 'new-password' : 'current-password';
      const heading = document.querySelector('#modal .modalhead h2');
      if (heading && /Гими$/.test(heading.textContent)) heading.textContent = kind === 'signup' ? 'Регистрация в Гими' : 'Вход в Гими';
    };
    tabs.addEventListener('click', event => { const tab = event.target.closest('[data-auth-tab-v77]'); if (tab) set(tab.dataset.authTabV77); });
    set('login');
  }

  /* ---------- Один проход по изменившейся разметке ---------- */
  let queued = false, scope = null;
  function run() {
    const root = scope || document;
    queued = false; scope = null;
    try { paintCovers(root); paintIcons(root); paintFirst(root); paintAvatars(root); paintMe(); paintCounts(); paintDetails(root); paintAuth(); } catch (error) { console.warn('polish-v77', error); }
  }
  const schedule = records => {
    /* Гими 94: изменение внутри открытого окна проверяется только в нём; без записей — вся страница. */
    scope = records && typeof mutationScopeV94 === 'function' ? mutationScopeV94(records, scope) : document;
    if (scope && !queued) { queued = true; requestAnimationFrame(run); }
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();

  /* ---------- Кнопка «Обновить» больше не нужна: данные обновляются при возвращении на сайт ---------- */
  let refreshedAt = Date.now();
  const quiet = () => !document.querySelector('.overlay.show') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  function autoRefresh() {
    if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - refreshedAt < 90000 || !quiet() || typeof refreshAll !== 'function') return;
    refreshedAt = Date.now();
    try { Promise.resolve(refreshAll()).catch(() => {}); } catch { /* повтор — при следующем возвращении */ }
  }
  document.addEventListener('visibilitychange', autoRefresh);
  addEventListener('online', autoRefresh);

  /* ---------- Каталог на телефоне: строка поиска остаётся под рукой при прокрутке ---------- */
  const tools = document.querySelector('#catalog .catalog-tools-v37'), header = document.querySelector('.app > header');
  if (tools && header && 'IntersectionObserver' in window) {
    const sentinel = document.createElement('div');
    sentinel.className = 'stick-sentinel-v77'; tools.before(sentinel);
    const place = () => document.documentElement.style.setProperty('--header-h-v77', header.offsetHeight + 'px');
    place(); addEventListener('resize', place);
    new IntersectionObserver(([entry]) => tools.classList.toggle('stuck-v77', !entry.isIntersecting && entry.boundingClientRect.top < header.offsetHeight + 4), { rootMargin: '-64px 0px 0px 0px' }).observe(sentinel);
  }
})();

;
/* theme-v78.js */
/* Гими 78 — кнопка «Тёмный экран» в шапке. Выбор хранится на устройстве; если хранилище недоступно, действует до перезагрузки. */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement, host = document.querySelector('.app > header > .row');
  if (!host) return;
  const read = () => { try { return localStorage.getItem(KEY) === 'dark'; } catch { return false; } };
  const meta = document.querySelector('meta[name="theme-color"]'), light = meta?.content || '#f4f1e8';
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'themeToggleV78'; button.className = 'btn ghost'; button.style.padding = '8px 10px';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400l1.400-1.400M17 7l1.400-1.400"/></svg>';
  function apply(dark) {
    if (dark) root.dataset.themeV78 = 'dark'; else delete root.dataset.themeV78;
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = dark ? SUN : MOON;
    if (meta) meta.content = dark ? '#0f1512' : light;
  }
  button.addEventListener('click', () => { const dark = root.dataset.themeV78 !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } });
  const profile = document.getElementById('headerProfileV43');
  if (profile && profile.parentElement === host) profile.before(button); else host.append(button);
  apply(read());
})();

;
/* ux-v87.js */
/* Гими 87 — удобство форм и понятные тексты. Слой дорабатывает уже отрисованную разметку:
   данные, права и обработчики остаются прежними. */
(() => {
  if (!document.body) return;
  const modalNode = () => document.getElementById('modal');
  const starts = (node, text) => !!node && node.textContent.trim().startsWith(text);

  /* ---------- Форма желания: сначала поле, служебные заметки — в конце ---------- */
  function wishForm() {
    const form = modalNode()?.querySelector('form:not([data-order-v87])');
    if (!form || !form.querySelector('.wizard-progress-v59')) return;
    form.dataset.orderV87 = '1';
    const notes = [form.querySelector(':scope > .buyer-quota-v58'), form.querySelector(':scope > .draft-recovery-v52'), form.querySelector(':scope > #socialDraftStatus')].filter(Boolean);
    const box = document.createElement('div');
    box.className = 'form-notes-v87';
    form.append(box);
    for (const note of notes) box.append(note);
    /* Две заметки о черновике говорят об одном: оставляем одну. */
    const device = box.querySelector('.draft-recovery-v52 > p[role="status"]');
    if (device && box.querySelector('#socialDraftStatus') && starts(device, 'Текст и фото черновика сохраняются')) device.hidden = true;
  }

  /* ---------- Предложение продавца: цена сразу, условия — по желанию ---------- */
  function offerForm() {
    const terms = modalNode()?.querySelector('form .offer-terms-form:not([data-fold-v87])');
    if (!terms || terms.closest('details')) return;
    terms.dataset.foldV87 = '1';
    const fold = document.createElement('details');
    fold.className = 'terms-fold-v87';
    fold.innerHTML = '<summary>Добавить условия: наличие, доставка, гарантия</summary>';
    terms.before(fold);
    fold.append(terms);
    /* Если условия уже заполнены (правка предложения), блок сразу открыт. */
    fold.open = [...terms.querySelectorAll('select')].some(field => field.selectedIndex > 0) || [...terms.querySelectorAll('input')].some(field => field.value);
    const heading = terms.querySelector(':scope > h3');
    if (heading) heading.hidden = true;
  }

  /* ---------- Фильтры каталога: город и бюджет — сразу после категории, быстрый выбор даты ---------- */
  function filters() {
    const details = document.getElementById('detailFiltersV25');
    if (!details || details.dataset.orderV87) return;
    const city = document.getElementById('catalogCityV2321'), budget = document.getElementById('catalogMinV2321')?.closest('.home-filter-grid');
    if (!city || !budget || details.parentElement !== budget.parentElement) return;
    details.dataset.orderV87 = '1';
    const label = details.parentElement.querySelector('label[for="catalogCityV2321"]'), picker = city.closest('.directory-picker');
    for (const node of [label, picker, budget]) if (node) details.before(node);
    const heading = details.querySelector(':scope > h3'), note = details.querySelector(':scope > p');
    if (heading) heading.textContent = 'Дополнительно';
    if (note) note.textContent = 'Желания, где эти данные не указаны, в результат не попадут.';
    const date = details.querySelector('input[type="date"][data-detail-filter="createdSince"]');
    if (date) {
      const chips = document.createElement('div');
      chips.className = 'date-chips-v87'; chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Быстрый выбор даты');
      chips.innerHTML = [['0', 'Сегодня'], ['7', 'За неделю'], ['30', 'За месяц'], ['', 'Любая дата']].map(([days, text]) => `<button type="button" data-days-v87="${days}">${text}</button>`).join('');
      date.closest('label').after(chips);
      chips.addEventListener('click', event => {
        const button = event.target.closest('[data-days-v87]');
        if (!button) return;
        let value = '';
        if (button.dataset.daysV87 !== '') { const d = new Date(); d.setDate(d.getDate() - Number(button.dataset.daysV87)); value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
        date.value = value;
        date.dispatchEvent(new Event('input', { bubbles: true }));
        date.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  /* ---------- Тексты: служебные формулировки — человеческим языком ---------- */
  function texts() {
    const coverage = document.querySelector('.filter-coverage-v54');
    if (starts(coverage, 'По текущему загруженному списку')) coverage.textContent = 'Считаем по уже загруженным желаниям.';
    const info = document.getElementById('matchingInfo');
    if (starts(info, 'Активных подписок:')) {
      const numbers = info.textContent.match(/Активных подписок: (\d+)\.\s*Подходящих \S+: (\d+)/);
      if (numbers && Number(numbers[1]) === 0) info.innerHTML = '<b>Выбери, что ты продаёшь</b><p class="small" style="margin:4px 0 10px">Отметь категории и города — покажем желания покупателей, которые тебе подходят.</p><button type="button" class="btn primary-v56" onclick="openSubscriptionEditor()">Настроить подписку</button>';
      else if (numbers) info.textContent = `Подписок: ${numbers[1]}. Подходящих желаний: ${numbers[2]}. Сверху — самые близкие по категории, городу и бюджету.`;
    }
  }

  let queued = false;
  function run() { queued = false; try { wishForm(); offerForm(); filters(); texts(); } catch (error) { console.warn('ux-v87', error); } }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();

/* Гими 89 — клавиатура на телефоне.
   1. Пока открыто окно формы, страница под ним закреплена: iPhone не может прокрутить её при появлении
      клавиатуры и утащить окно вверх вместе с ней.
   2. После нажатия на поле размер окна пересчитывается ещё несколько раз (iPhone сообщает о клавиатуре
      с задержкой), а поле браузер сам прокручивает в видимую часть.
   3. Адрес с ?kb=1 включает строку с размерами для диагностики на реальном телефоне. */
(() => {
  const overlay = document.getElementById('overlay');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (overlay && touch) {
    let lockedAt = null, lockedPage = '';
    const page = () => document.querySelector('.page.active')?.id || '';
    const sync = () => {
      const open = overlay.classList.contains('show'), body = document.body.style;
      if (open && lockedAt === null) {
        lockedAt = window.scrollY; lockedPage = page();
        body.position = 'fixed'; body.top = -lockedAt + 'px'; body.left = '0'; body.right = '0'; body.width = '100%';
      } else if (!open && lockedAt !== null) {
        const y = page() === lockedPage ? lockedAt : 0;
        lockedAt = null;
        body.position = ''; body.top = ''; body.left = ''; body.right = ''; body.width = '';
        window.scrollTo({ top: y, behavior: 'instant' });
        /* Пока окно было открыто, страница считалась прокрученной к началу, и прежний код может
           вернуть её туда. Удерживаем место, пока человек сам не начал прокручивать. */
        const from = lockedPage;
        let touched = false;
        const stop = () => { touched = true; };
        for (const type of ['touchstart', 'wheel', 'keydown']) addEventListener(type, stop, { once: true, passive: true });
        for (const delay of [180, 360, 620, 950, 1300]) setTimeout(() => {
          if (!touched && lockedAt === null && page() === from && Math.abs(window.scrollY - y) > 4) window.scrollTo({ top: y, behavior: 'instant' });
        }, delay);
      }
    };
    new MutationObserver(sync).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    sync();
  }
  /* Клавиатура открыта только тогда, когда курсор стоит в текстовом поле. В остальное время размер окна
     берётся от полного экрана: после закрытия клавиатуры iPhone может ещё долго сообщать прежний,
     уменьшенный размер видимой области, и окно оставалось бы маленьким. */
  const typing = () => { const el = document.activeElement; return !!el && (el.matches?.('textarea,[contenteditable="true"]') || (el.matches?.('input') && !/^(checkbox|radio|file|range|button|submit|reset|color|image)$/.test(el.type || ''))); };
  const release = () => { if (typing()) return; const root = document.documentElement.style; root.removeProperty('--viewport-height-v54'); root.removeProperty('--viewport-top-v54'); };
  const measure = () => { try { if (typeof viewportComfortV54 === 'function') viewportComfortV54(); } catch { /* пересчёт повторится при следующем событии */ } release(); };
  /* Прежний код обновляет размер по этим же событиям; наш обработчик подключён позже и идёт следом. */
  window.visualViewport?.addEventListener('resize', release);
  window.visualViewport?.addEventListener('scroll', release);
  window.addEventListener('resize', release);
  document.addEventListener('focusin', () => setTimeout(release, 0));
  const timers = [];
  document.addEventListener('focusin', event => {
    const field = event.target;
    if (!field?.matches?.('input,textarea,select') || !field.closest('#modal,.mobile-filter-sheet')) return;
    while (timers.length) clearTimeout(timers.pop());
    for (const delay of [60, 220, 450, 750, 1100]) timers.push(setTimeout(() => {
      measure();
      if (touch && (delay === 450 || delay === 1100) && field.isConnected && document.activeElement === field && !/^(checkbox|radio|file|range)$/.test(field.type || '')) {
        try { field.scrollIntoView({ block: 'center', behavior: 'instant' }); } catch { field.scrollIntoView(); }
      }
    }, delay));
  });
  /* Клавиатура убирается с анимацией, и iPhone сообщает новый размер не сразу: проверяем несколько раз,
     пока окно не вернётся к полной высоте. */
  const after = [];
  document.addEventListener('focusout', () => {
    while (after.length) clearTimeout(after.pop());
    for (const delay of [80, 250, 450, 700, 1000, 1500, 2200]) after.push(setTimeout(measure, delay));
  });

  if (new URLSearchParams(location.search).has('kb')) {
    const line = document.createElement('div');
    line.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:9999;padding:4px 8px;background:#000c;color:#fff;font:11px/1.3 monospace;pointer-events:none;white-space:pre-wrap';
    document.body.append(line);
    const show = () => {
      const v = window.visualViewport, m = document.getElementById('modal')?.getBoundingClientRect(), f = document.activeElement?.getBoundingClientRect?.(), o = document.getElementById('overlay')?.getBoundingClientRect();
      const n = x => Math.round(x);
      line.style.top = (v ? v.offsetTop : 0) + 'px';
      line.textContent = `vv h=${v ? n(v.height) : '-'} top=${v ? n(v.offsetTop) : '-'} pageTop=${v ? n(v.pageTop) : '-'} | inner=${innerHeight} scrollY=${n(scrollY)}\noverlay ${o ? n(o.top) + '..' + n(o.bottom) : '-'} | modal ${m ? n(m.top) + '..' + n(m.bottom) : '-'} st=${n(document.getElementById('modal')?.scrollTop || 0)} | field ${f ? n(f.top) + '..' + n(f.bottom) : '-'} | body ${document.body.style.position || 'static'}`;
    };
    setInterval(show, 300);
  }
})();

;
/* flow-v91.js */
/* Гими 91 — два главных пути: покупатель публикует желание, продавец отвечает.
   Слой переставляет и дополняет уже отрисованные формы; данные и обработчики остаются прежними. */
(() => {
  if (!document.body) return;
  const modalNode = () => document.getElementById('modal');
  const money = n => Number(n).toLocaleString('ru-RU').replace(/ |,/g, ' ') + ' ₽';
  const setValue = (field, value) => { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true })); };
  const chipRow = (label, items) => { const row = document.createElement('div'); row.className = 'quick-v91'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', label); row.innerHTML = items.map(([value, text]) => `<button type="button" data-quick-v91="${value}">${text}</button>`).join(''); return row; };

  /* ---------- Покупатель: бюджет в одно касание, без служебных пояснений ---------- */
  function wishForm() {
    const form = modalNode()?.querySelector('form:not([data-flow-v91])');
    if (!form || !form.querySelector('.wizard-progress-v59')) return;
    form.dataset.flowV91 = '1';
    const budget = form.querySelector('input[name="budget"]');
    if (budget) {
      const row = chipRow('Быстрый выбор бюджета', [[5000, 'до 5 000'], [15000, 'до 15 000'], [30000, 'до 30 000'], [50000, 'до 50 000'], [100000, 'до 100 000']]);
      budget.closest('label')?.after(row);
      row.addEventListener('click', event => { const b = event.target.closest('[data-quick-v91]'); if (b) setValue(budget, b.dataset.quickV91); });
    }
    for (const note of form.querySelectorAll('[data-wizard-step-v59="2"] > p.small.muted')) {
      const text = note.textContent.trim();
      if (text.startsWith('Категория обязательна перед публикацией') || text.startsWith('Характеристики войдут в описание')) note.hidden = true;
    }
  }

  /* ---------- Продавец: цена и описание сверху, подсказка от бюджета покупателя ---------- */
  function offerForm() {
    const form = modalNode()?.querySelector('form[onsubmit^="sendOffer"]:not([data-flow-v91])');
    if (!form) return;
    form.dataset.flowV91 = '1';
    const price = form.querySelector('input[name="price"]'), priceBox = price?.closest('.fieldset');
    const text = form.querySelector('textarea[name="description"]')?.closest('.fieldset'), photos = form.querySelector('input[name="photos"]')?.closest('.fieldset');
    const until = form.querySelector('input[name="valid_until"]')?.closest('label'), fold = form.querySelector('.terms-fold-v87');
    if (!price || !priceBox) return;
    /* Обязательное — сразу: цена, что предлагаешь, фото. Остальное ниже. */
    let anchor = priceBox;
    for (const node of [text, photos]) if (node) { anchor.after(node); anchor = node; }
    if (until && fold) fold.append(until);
    const id = (form.getAttribute('onsubmit') || '').match(/'([0-9a-f-]{36})'/)?.[1];
    const wish = id && typeof requests !== 'undefined' ? requests.find(r => r.id === id) : null, limit = Number(wish?.budget) || 0;
    if (limit > 0 && !form.querySelector('[data-auction-form] input')) {
      const round = n => n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n);
      const row = chipRow('Быстрый выбор цены', [[limit, 'В бюджет — ' + money(limit)], [round(limit * .95), 'На 5% ниже'], [round(limit * .9), 'На 10% ниже']]);
      priceBox.after(row);
      row.addEventListener('click', event => { const b = event.target.closest('[data-quick-v91]'); if (b) setValue(price, b.dataset.quickV91); });
      const hint = document.createElement('p');
      hint.className = 'small muted budget-hint-v91'; hint.textContent = 'Бюджет покупателя — до ' + money(limit) + '.';
      priceBox.before(hint);
    }
  }

  let queued = false;
  function run() { queued = false; try { wishForm(); offerForm(); } catch (error) { console.warn('flow-v91', error); } }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();

;
/* stage-v95.js */
/* Гими 95 — на главной вместо выдуманного примера показываются настоящие желания.
   Покупателю и гостю — свежие желания, на которые уже отвечают продавцы; продавцу — те, у которых истекает срок.
   Карточка меняется раз в минуту, по нажатию открывается само желание. Чужие цены не показываются: их видит только автор.
   Хватает одного желания, свои тоже считаются; прежняя демонстрация остаётся, только когда открытых желаний нет совсем.
   Данные только читаются. */
(() => {
  const stage = document.querySelector('#heroV64 .stage-v64'), inner = stage?.querySelector('.stage-inner-v64');
  const tag = stage?.querySelector('.demo-tag-v64');
  const cards = inner && {
    wish: inner.querySelector('.fc-wish-v64'), o1: inner.querySelector('.fc-o1-v64'),
    o2: inner.querySelector('.fc-o2-v64'), o3: inner.querySelector('.fc-o3-v64')
  };
  if (!stage || !tag || !cards || Object.values(cards).some(card => !card)) return;

  const MINUTE = 60000, NEED = 1, KEEP = 5;
  const demo = { tag: tag.textContent, html: Object.fromEntries(Object.entries(cards).map(([key, card]) => [key, card.innerHTML])) };
  const state = { list: [], index: 0, id: null, loading: false, asked: new Set() };

  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  const now = () => typeof requestLifetimeNow === 'function' ? requestLifetimeNow() : Date.now();
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const rows = () => typeof requests !== 'undefined' && Array.isArray(requests) ? requests : [];
  const isSeller = () => {
    const id = me(); if (!id) return false;
    if (typeof profile !== 'undefined' && profile?.seller_type === 'business') return true;
    return typeof offers !== 'undefined' && Array.isArray(offers) && offers.some(offer => offer.seller_id === id);
  };
  const count = row => {
    if (typeof wishActivityV32 === 'undefined') return null;
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  const open = () => {
    const t = now();
    return rows().filter(row => row && row.status === 'open' && !row.is_hidden && !row.expired_at && String(row.title || '').trim()
      && (!row.expires_at || Date.parse(row.expires_at) > t));
  };

  /* Продавцу — те, у кого срок ближе всего к концу; остальным — сначала с откликами, потом самые свежие. */
  function pick() {
    const list = open();
    const end = row => row.expires_at ? Date.parse(row.expires_at) : Infinity;
    if (isSeller()) return list.sort((a, b) => end(a) - end(b) || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, KEEP);
    return list.sort((a, b) => (count(b) || 0) - (count(a) || 0) || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, KEEP);
  }

  /* Число предложений — тем же запросом, что и в каталоге; один раз на желание. */
  async function loadCounts() {
    if (state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function' || typeof wishActivityV32 === 'undefined') return;
    const ids = open().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 40).map(row => row.id)
      .filter(id => !wishActivityV32.has(id) && !state.asked.has(id));
    if (!ids.length) return;
    state.loading = true; ids.forEach(id => state.asked.add(id));
    try {
      const found = new Map((await guidanceRpcV32('activity', { ids }) || []).map(row => [row.request_id, row]));
      for (const id of ids) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
    } catch { /* без числа предложений сцена показывает дату публикации */ }
    state.loading = false;
    refresh();
  }

  const el = (name, text, className) => { const node = document.createElement(name); if (className) node.className = className; node.textContent = text; return node; };
  const fill = (card, ...nodes) => card.replaceChildren(...nodes.filter(Boolean));
  function ago(row) {
    const days = Math.floor((now() - Date.parse(row.created_at)) / 86400000);
    return days <= 0 ? 'Сегодня' : days === 1 ? 'Вчера' : days + ' ' + plural(days, 'день', 'дня', 'дней') + ' назад';
  }
  function left(row) {
    const ms = Date.parse(row.expires_at) - now();
    if (ms < 86400000) return 'Меньше суток';
    const days = Math.ceil(ms / 86400000); return days + ' ' + plural(days, 'день', 'дня', 'дней');
  }

  function showDemo() {
    if (!stage.dataset.liveV95) return;
    for (const [key, card] of Object.entries(cards)) card.innerHTML = demo.html[key];
    tag.textContent = demo.tag; delete stage.dataset.liveV95; state.id = null;
    stage.setAttribute('aria-hidden', 'true');
    for (const name of ['role', 'tabindex', 'aria-label']) inner.removeAttribute(name);
  }

  function show(row) {
    const own = !!me() && row.buyer_id === me(), seller = isSeller() && !own, n = count(row), title = String(row.title).trim(), city = String(row.city || '').trim();
    const who = el('div', '', 'who-v64'); who.append(el('i', title.charAt(0).toUpperCase()), el('small', own ? 'Твоё желание' : city ? 'Покупатель · ' + city : 'Покупатель'));
    const budget = Number(row.budget) > 0 ? 'Бюджет до ' + Number(row.budget).toLocaleString('ru-RU') + ' ₽' : 'Бюджет обсуждается';
    fill(cards.wish, who, el('small', 'Желание'), el('b', title), el('span', budget, 'tag-v64'), el('span', 'Открыть желание', 'open-v95'));

    if (n > 0) fill(cards.o1, el('small', 'Продавцы уже ответили'), el('b', n + ' ' + plural(n, 'предложение', 'предложения', 'предложений')), el('span', own ? 'Открой и сравни условия' : 'Автор сравнивает условия'));
    else if (n === 0 && own) fill(cards.o1, el('small', 'Предложений пока нет'), el('b', 'Ждём продавцов'), el('span', 'Оно уже в каталоге'));
    else if (n === 0) fill(cards.o1, el('small', 'Предложений пока нет'), el('b', 'Будь первым'), el('span', 'Автор сразу увидит ответ'));
    else fill(cards.o1, el('small', 'Опубликовано'), el('b', ago(row)), el('span', 'Продавцы предлагают цену'));

    const badge = el('em', seller ? 'Успей предложить' : 'Открыто для предложений');
    if (row.expires_at) fill(cards.o2, badge, el('small', seller ? 'До конца срока' : 'Актуально ещё'), el('b', left(row)),
      el('span', 'до ' + new Date(row.expires_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })));
    else fill(cards.o2, badge, el('small', 'Срок'), el('b', 'Без ограничения'), el('span', 'Пока автор не выберет'));

    fill(cards.o3, el('small', 'Где нужно'), el('b', city || 'Любой город'), el('span', String(row.category || 'Категория не указана')));

    tag.textContent = seller && row.expires_at ? 'Срок истекает' : 'Сейчас на Гими';
    stage.dataset.liveV95 = '1'; state.id = row.id;
    stage.removeAttribute('aria-hidden');
    inner.setAttribute('role', 'link'); inner.tabIndex = 0; inner.setAttribute('aria-label', 'Открыть желание: ' + title);
  }

  /* Список обновляется вместе с данными; показанное желание не скачет, пока оно остаётся в списке. */
  function refresh() {
    state.list = pick();
    if (state.list.length < NEED) return showDemo();
    const at = state.list.findIndex(row => row.id === state.id);
    state.index = at >= 0 ? at : 0;
    show(state.list[state.index]);
  }
  function next() {
    if (document.hidden) return;
    state.list = pick();
    if (state.list.length < NEED) return showDemo();
    const at = state.list.findIndex(row => row.id === state.id);
    state.index = (at + 1) % state.list.length;
    const row = state.list[state.index];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(row);
    stage.classList.add('swap-v95');
    setTimeout(() => { show(row); stage.classList.remove('swap-v95'); }, 320);
  }

  const openCurrent = () => { if (state.id && typeof showRequest === 'function') showRequest(state.id); };
  inner.addEventListener('click', openCurrent);
  inner.addEventListener('keydown', event => { if (state.id && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openCurrent(); } });

  let queued = 0;
  const schedule = () => { if (!queued) queued = setTimeout(() => { queued = 0; refresh(); void loadCounts(); }, 400); };
  const feed = document.getElementById('homeRequests');
  if (feed) new MutationObserver(schedule).observe(feed, { childList: true });
  schedule();
  setInterval(next, MINUTE);
})();

;
/* sellers-v100.js */
/* Гими 100 — отдельный вход для продавцов.
   Страница внутри сайта (адрес …/#prodavcam и …/prodavcam/), которая говорит с продавцом: настоящие желания
   по категориям, три шага, условия и одна кнопка — выбрать категории и получать желания.
   Аккаунт общий, данные только читаются; подписки создаются прежним окном сайта. */
(() => {
  const home = document.getElementById('home');
  if (!home) return;

  const HASH = '#prodavcam', INTENT = 'gimi-seller-intent-v100', DAY = 86400000, SHOW = 6, STATS_FROM = 20;
  const state = { open: false, category: '', asked: new Set(), loading: false };

  const page = document.createElement('section');
  /* Обычная страница сайта: её открывает тот же navigate(), поэтому «Назад» и нижнее меню работают как везде. */
  page.id = 'sellers'; page.className = 'page sellers-v100';
  page.setAttribute('aria-labelledby', 'sellersTitleV100');
  page.innerHTML = `
<div class="s-hero-v100">
  <h1 id="sellersTitleV100">Покупатели уже написали, что хотят купить. <em>Предложи</em> свою цену.</h1>
  <p class="s-lead-v100">Здесь не нужно выкладывать товары и ждать. Покупатель сам называет товар, бюджет и город — ты отвечаешь только на то, что можешь продать.</p>
  <div class="s-cta-v100">
    <button type="button" class="want-v64" data-s-start-v100><span>Выбрать категории и получать желания</span></button>
    <button type="button" class="s-ghost-v100" data-s-catalog-v100>Смотреть все желания</button>
  </div>
  <p class="s-stats-v100" data-s-stats-v100 hidden></p>
</div>
<section class="s-live-v100" aria-labelledby="sellersLiveV100">
  <h2 id="sellersLiveV100">Что ищут прямо сейчас</h2>
  <div class="s-chips-v100" data-s-chips-v100 role="group" aria-label="Категории"></div>
  <div class="s-list-v100" data-s-list-v100 aria-live="polite"></div>
  <button type="button" class="s-more-v100" data-s-catalog-v100 data-s-more-v100 hidden></button>
</section>
<section class="s-how-v100" aria-labelledby="sellersHowV100">
  <h2 id="sellersHowV100">Как это работает</h2>
  <ol class="s-steps-v100">
    <li><b>Выбери, что продаёшь</b><span>Отметь категории и города. Подходящие желания соберутся в одном месте.</span></li>
    <li><b>Получай новые желания</b><span>Как только покупатель напишет, что ищет, ты увидишь это в своём списке и в уведомлениях.</span></li>
    <li><b>Ответь ценой</b><span>Цена, срок и условия — в одной форме. Покупатель сравнивает предложения и выбирает, дальше вы договариваетесь в чате.</span></li>
  </ol>
</section>
<section class="s-terms-v100" aria-labelledby="sellersTermsV100">
  <h2 id="sellersTermsV100">Условия</h2>
  <ul>
    <li><b>Отвечать на желания бесплатно.</b> Регистрация и предложения сейчас ничего не стоят.</li>
    <li><b>Комиссии с продажи нет.</b> Оплату ты получаешь напрямую от покупателя.</li>
    <li><b>До 10 подписок</b> на категории и города на один аккаунт.</li>
    <li><b>Платные возможности</b>, если появятся, будут показаны заранее — с ценой и сроком.</li>
  </ul>
  <p class="s-note-v100">Подробно — в <a href="./terms.html">соглашении</a> и <a href="./rules.html">правилах площадки</a>.</p>
</section>
<div class="s-final-v100">
  <h2>Покупатель уже <em>ждёт</em> твою цену</h2>
  <button type="button" class="want-v64" data-s-start-v100><span>Выбрать категории и получать желания</span></button>
</div>`;
  home.before(page);

  const $q = selector => page.querySelector(selector);
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  const now = () => typeof requestLifetimeNow === 'function' ? requestLifetimeNow() : Date.now();
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const parent = row => { try { return (typeof categoryGroup === 'function' && categoryGroup(row.category)?.[1]) || String(row.category || '').trim(); } catch { return String(row.category || '').trim(); } };
  const count = row => {
    if (typeof wishActivityV32 === 'undefined') return null;
    const s = wishActivityV32.get(row.id);
    return s && !s.unavailable ? Math.max(0, Number(s.offer_count) || 0) : null;
  };
  function open() {
    const t = now(), id = me();
    return (typeof requests !== 'undefined' && Array.isArray(requests) ? requests : []).filter(row => row && row.status === 'open' && !row.is_hidden && !row.expired_at
      && String(row.title || '').trim() && (!row.expires_at || Date.parse(row.expires_at) > t) && row.buyer_id !== id);
  }

  const el = (name, text, className) => { const node = document.createElement(name); if (className) node.className = className; if (text != null) node.textContent = text; return node; };

  function render() {
    if (!isOpen()) return;
    const list = open().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    /* Сводка показывается, только когда желаний достаточно, чтобы цифры убеждали, а не отпугивали. */
    const stats = $q('[data-s-stats-v100]');
    if (list.length >= STATS_FROM) {
      const cities = new Set(list.map(row => String(row.city || '').trim()).filter(Boolean)).size;
      const total = list.reduce((sum, row) => sum + (Number(row.budget) || 0), 0);
      stats.textContent = list.length + ' ' + plural(list.length, 'открытое желание', 'открытых желания', 'открытых желаний')
        + (cities > 1 ? ' · ' + cities + ' ' + plural(cities, 'город', 'города', 'городов') : '')
        + (total > 0 ? ' · общий бюджет ' + total.toLocaleString('ru-RU') + ' ₽' : '');
      stats.hidden = false;
    } else stats.hidden = true;

    /* Категории — только те, где есть желания, по убыванию числа. */
    const groups = new Map();
    for (const row of list) { const key = parent(row) || 'Другое'; groups.set(key, (groups.get(key) || 0) + 1); }
    if (state.category && !groups.has(state.category)) state.category = '';
    const chips = $q('[data-s-chips-v100]');
    const chip = (key, label, n) => { const b = el('button', null, 's-chip-v100'); b.type = 'button'; b.dataset.sCatV100 = key; b.setAttribute('aria-pressed', String(state.category === key)); b.append(el('span', label), el('i', String(n))); return b; };
    chips.replaceChildren(...(groups.size > 1 ? [chip('', 'Все', list.length), ...[...groups].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([key, n]) => chip(key, key, n))] : []));
    chips.hidden = groups.size <= 1;

    const shown = (state.category ? list.filter(row => (parent(row) || 'Другое') === state.category) : list);
    const host = $q('[data-s-list-v100]');
    if (!shown.length) {
      const empty = el('div', null, 's-empty-v100');
      empty.append(el('b', 'Открытых желаний пока нет'), el('span', 'Выбери категории — мы покажем желание, как только покупатель его опубликует.'));
      host.replaceChildren(empty);
    } else host.replaceChildren(...shown.slice(0, SHOW).map(card));

    const more = $q('[data-s-more-v100]');
    more.hidden = shown.length <= SHOW;
    more.textContent = 'Все ' + shown.length + ' ' + plural(shown.length, 'желание', 'желания', 'желаний') + ' в каталоге';
    void loadCounts(shown.slice(0, SHOW));
  }

  function card(row) {
    const node = el('button', null, 's-card-v100'); node.type = 'button'; node.dataset.sWishV100 = row.id;
    const budget = Number(row.budget) > 0 ? 'до ' + Number(row.budget).toLocaleString('ru-RU') + ' ₽' : 'Бюджет обсуждается';
    const meta = [String(row.city || '').trim() || 'Любой город', parent(row)].filter(Boolean).join(' · ');
    const n = count(row);
    const left = row.expires_at ? Date.parse(row.expires_at) - now() : null;
    const term = left == null ? '' : left < DAY ? 'Меньше суток' : 'Ещё ' + Math.ceil(left / DAY) + ' ' + plural(Math.ceil(left / DAY), 'день', 'дня', 'дней');
    const head = el('span', null, 's-card-head-v100'); head.append(el('b', String(row.title).trim()), el('strong', budget));
    const foot = el('span', null, 's-card-foot-v100');
    foot.append(el('span', meta));
    if (n != null) foot.append(el('span', n > 0 ? n + ' ' + plural(n, 'предложение', 'предложения', 'предложений') : 'Будь первым', n > 0 ? '' : 's-first-v100'));
    if (term) foot.append(el('span', term));
    node.append(head, foot);
    return node;
  }

  /* Число предложений — тем же запросом, что и в каталоге; один раз на желание. */
  async function loadCounts(rows) {
    if (state.loading || typeof db === 'undefined' || !db || typeof guidanceRpcV32 !== 'function' || typeof wishActivityV32 === 'undefined') return;
    const ids = rows.map(row => row.id).filter(id => !wishActivityV32.has(id) && !state.asked.has(id));
    if (!ids.length) return;
    state.loading = true; ids.forEach(id => state.asked.add(id));
    try {
      const found = new Map((await guidanceRpcV32('activity', { ids }) || []).map(row => [row.request_id, row]));
      for (const id of ids) wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
    } catch { /* без числа предложений карточка показывает остальное */ }
    state.loading = false;
    render();
  }

  /* ---------- Открытие и закрытие страницы ---------- */
  const isOpen = () => typeof mode !== 'undefined' && mode === 'sellers';
  function sync() {
    if (isOpen()) {
      if (location.hash !== HASH) history.replaceState(history.state, '', location.pathname + location.search + HASH);
      if (!state.open) { state.open = true; window.scrollTo(0, 0); }
      render();
    } else {
      state.open = false;
      if (location.hash === HASH) history.replaceState(history.state, '', location.pathname + location.search);
    }
  }
  if (typeof navigate === 'function') {
    const base = navigate;
    navigate = function () { const result = base.apply(this, arguments); sync(); return result; };
  }
  window.openSellersV100 = () => { if (!isOpen()) navigate('sellers'); };
  window.addEventListener('hashchange', () => {
    if (location.hash === HASH && !isOpen()) navigate('sellers');
    else if (location.hash !== HASH && isOpen()) navigate('home');
  });

  /* ---------- Регистрация продавца (Гими 101) ----------
     Аккаунт тот же, что у покупателя; отличается разговор: окно открывается сразу на регистрации и говорит с продавцом,
     а после первого входа продавец называет себя, город и тип — и только потом выбирает категории. */
  const clearIntent = () => { try { localStorage.removeItem(INTENT); } catch { /* хранилище недоступно */ } };
  const hasIntent = () => {
    try {
      const stamp = Number(localStorage.getItem(INTENT)) || 0;
      if (stamp && Date.now() - stamp > DAY) { localStorage.removeItem(INTENT); return false; }
      return !!stamp;
    } catch { return false; }
  };

  function openSellerAuth() {
    if (typeof openAuth !== 'function') return;
    openAuth();
    /* Вкладки «Вход / Регистрация» дорисовываются чуть позже окна — дожидаемся их и переключаем на регистрацию. */
    let tries = 0;
    const dress = () => {
      const form = document.querySelector('#modal form.auth-form-v65');
      if (!form) return;
      const tab = form.querySelector('[data-auth-tab-v77="signup"]');
      if (!tab) { if (++tries < 40) requestAnimationFrame(dress); return; }
      if (form.dataset.sellerV101) return;
      form.dataset.sellerV101 = '1';
      tab.click();
      const heading = document.querySelector('#modal .modalhead h2');
      const title = () => { if (heading) heading.textContent = form.dataset.authV77 === 'signup' ? 'Регистрация продавца' : 'Вход для продавца'; };
      form.querySelector('.auth-tabs-v77')?.addEventListener('click', () => setTimeout(title, 0));
      title();
      const lead = document.querySelector('#modal .auth-lead-v65');
      if (lead) lead.textContent = 'Создай аккаунт — и получай желания покупателей в своих категориях. Отвечать на них бесплатно, комиссии с продажи нет.';
      const signup = form.querySelector('button[type=submit][value=signup]');
      if (signup) signup.textContent = 'Создать аккаунт продавца';
      const hint = form.querySelector('.auth-new-v65 > p');
      if (hint) hint.textContent = 'Придумай пароль — мы пришлём письмо для подтверждения почты. После входа выберешь, что продаёшь.';
    };
    requestAnimationFrame(dress);
  }
  window.openSellerAuthV101 = () => { try { localStorage.setItem(INTENT, String(Date.now())); } catch { /* */ } openSellerAuth(); };

  /* Профиль ещё «по умолчанию», если имя — это начало почты или не указан город. */
  const profileIsBlank = () => {
    if (typeof profile === 'undefined' || !profile || typeof user === 'undefined' || !user) return false;
    const name = String(profile.display_name || '').trim();
    return !name || name === String(user.email || '').split('@')[0] || !String(profile.city || '').trim();
  };

  function openSellerProfile() {
    const esc101 = value => String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const guess = String(profile?.display_name || '').trim() === String(user?.email || '').split('@')[0] ? '' : String(profile?.display_name || '').trim();
    const business = profile?.seller_type === 'business';
    modal({
      title: 'Аккаунт продавца',
      body: `<form class="seller-form-v101" novalidate>
<p class="auth-lead-v65">Так тебя увидят покупатели в предложениях и чате. Всё это можно изменить в профиле.</p>
<div class="fieldset" role="radiogroup" aria-label="Кто продаёт"><span class="fieldlabel">Кто продаёт</span><div class="seller-type-v101">
<label><input type="radio" name="seller_type" value="individual" ${business ? '' : 'checked'}><span><b>Частное лицо</b><small>Продаю сам или под заказ</small></span></label>
<label><input type="radio" name="seller_type" value="business" ${business ? 'checked' : ''}><span><b>Магазин или компания</b><small>Продаю от имени бизнеса</small></span></label>
</div></div>
<div class="fieldset"><label class="fieldlabel" for="sellerNameV101">Имя или название</label><input class="field" id="sellerNameV101" name="name" maxlength="60" required autocomplete="organization" placeholder="Например, Мебель на заказ" value="${esc101(guess)}"></div>
<div class="fieldset"><label class="fieldlabel" for="sellerCityV101">Город</label><input class="field" id="sellerCityV101" name="city" maxlength="100" autocomplete="address-level2" placeholder="Например, Екатеринбург" value="${esc101(profile?.city)}"><p class="small muted">Можно оставить пустым, если работаешь по всей России.</p></div>
<p class="small seller-error-v101" role="alert" hidden></p>
<button class="btn block" type="submit" data-main-action-v51>Сохранить и выбрать категории</button>
<button class="btn ghost block" type="button" data-seller-skip-v101>Пропустить</button>
</form>`
    });
  }

  async function saveSellerProfile(form) {
    const button = form.querySelector('button[type=submit]'), alert = form.querySelector('.seller-error-v101');
    const data = new FormData(form), name = String(data.get('name') || '').trim(), city = String(data.get('city') || '').trim();
    const fail = text => { alert.textContent = text; alert.hidden = false; };
    alert.hidden = true;
    if (name.length < 2) { fail('Укажи имя или название — не короче двух символов.'); form.elements.name.focus(); return; }
    if (typeof db === 'undefined' || !db || !me()) return fail('Не удалось сохранить: войди в аккаунт и попробуй ещё раз.');
    const stamp = me();
    button.disabled = true;
    try {
      /* То же обновление своей строки профиля, что делает окно «Настройки профиля». */
      const { error } = await db.from('profiles').update({ display_name: name, city, seller_type: data.get('seller_type') === 'business' ? 'business' : 'individual' }).eq('id', stamp);
      if (error) throw error;
      if (me() !== stamp) return;
      if (typeof refreshAll === 'function') await refreshAll();
      await continueSeller();
    } catch (error) {
      if (form.isConnected) fail('Не удалось сохранить: ' + (error?.message || 'ошибка связи') + '. Попробуй ещё раз.');
    } finally { button.disabled = false; }
  }
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('form.seller-form-v101');
    if (form) { event.preventDefault(); void saveSellerProfile(form); }
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-seller-skip-v101]')) void continueSeller();
  });

  /* Подходящие желания и, если подписок ещё нет, сразу окно выбора категории. */
  async function continueSeller() {
    if (typeof openSellerMatches !== 'function') return;
    await openSellerMatches();
    if (typeof subscriptions !== 'undefined' && Array.isArray(subscriptions) && !subscriptions.length && typeof openSubscriptionEditor === 'function') openSubscriptionEditor();
  }
  async function startSeller(fresh) {
    clearIntent();
    if (fresh && profileIsBlank()) return openSellerProfile();
    return continueSeller();
  }
  function start() {
    if (me()) return void startSeller(false);
    window.openSellerAuthV101();
  }
  /* Гость нажал кнопку, зарегистрировался (возможно, вернулся из письма в новой вкладке) — продолжаем с того же места. */
  function resume() {
    if (!hasIntent() || !me()) return;
    if (typeof profile === 'undefined' || !profile || profile.id !== me()) return;            /* профиль ещё загружается */
    if (document.getElementById('overlay')?.classList.contains('show') && document.querySelector('#modal form[onsubmit*="authSubmit"]')) return;
    void startSeller(true);
  }
  setInterval(resume, 700);

  page.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-s-start-v100]')) return start();
    if (target.matches('[data-s-catalog-v100]')) return typeof navigate === 'function' && navigate('catalog');
    if (target.dataset.sCatV100 != null) { state.category = target.dataset.sCatV100; return render(); }
    if (target.dataset.sWishV100 && typeof showRequest === 'function') return showRequest(target.dataset.sWishV100);
  });

  /* ---------- Входы: кнопка «Я продавец» на главной и ссылка внизу ---------- */
  const entry = document.querySelector('#home .seller-entry-v35 .action-seller');
  if (entry) entry.setAttribute('onclick', 'openSellersV100()');
  const links = document.querySelector('.foot-links-v75');
  if (links && !links.querySelector('[data-s-link-v100]')) {
    const link = el('a', 'Продавцам'); link.href = HASH; link.dataset.sLinkV100 = '';
    link.addEventListener('click', event => { event.preventDefault(); window.openSellersV100(); });
    links.prepend(link);
  }

  /* Данные обновились — обновляем и страницу. */
  let queued = 0;
  const feed = document.getElementById('homeRequests');
  if (feed) new MutationObserver(() => { if (isOpen() && !queued) queued = setTimeout(() => { queued = 0; render(); }, 400); }).observe(feed, { childList: true });

  if (location.hash === HASH || new URLSearchParams(location.search).has('prodavcam')) navigate('sellers');
})();

;
/* meet-v101.js */
/* Гими 101–102 — раздел «Идём вместе»: люди сами собирают компанию на занятие.
   «Мне интересно» — бесплатная отметка. Место занимает только аванс, который подтвердил провайдер оплаты.
   Суммы, места, резерв, удержания, возвраты, права и сроки считает сервер; здесь только показ. */
(() => {
  const home = document.getElementById('home');
  if (!home || typeof navigate !== 'function') return;

  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ICON = {
    football: '<circle cx="12" cy="12" r="9"/><path d="m12 7.5 4 2.9-1.5 4.7h-5L8 10.4z"/><path d="M12 3v4.5M3.6 9.5 8 10.4M5.8 18.5l3.7-3.4M18.2 18.5l-3.7-3.4M20.4 9.5 16 10.4"/>',
    sport: '<path d="M4 9v6M7 6.5v11M17 6.5v11M20 9v6M7 12h10"/>',
    karting: '<circle cx="6.5" cy="16.5" r="2.5"/><circle cx="17.5" cy="16.5" r="2.5"/><path d="M9 16.5h6M4 14l2-5h5l3 5M14 14h6l-1-4h-3"/>',
    cinema: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21"/>',
    boardgames: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.6" cy="8.6" r=".9"/><circle cx="15.4" cy="8.6" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="8.6" cy="15.4" r=".9"/><circle cx="15.4" cy="15.4" r=".9"/>',
    hike: '<path d="m3 19 6-11 4 6 2.5-3.5L21 19z"/><circle cx="17" cy="6" r="1.6"/>',
    book: '<path d="M12 6.5C10 5 7.5 4.5 4 4.8v13.4c3.5-.3 6 .2 8 1.7 2-1.5 4.5-2 8-1.7V4.8c-3.5-.3-6 .2-8 1.7zM12 6.5v13.4"/>',
    other: '<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="10" r="2.4"/><path d="M2.8 19c.6-3 2.6-4.6 5.2-4.6s4.6 1.6 5.2 4.6M14.6 14.6c2.8-.5 5.4.9 6.4 4.4"/>'
  };
  const FORMATS = [
    ['football', 'Футбол', 'Футбол в субботу вечером'],
    ['sport', 'Спорт', 'Волейбол в зале в среду'],
    ['book', 'Книжный клуб', 'Обсуждаем книгу месяца в четверг'],
    ['cinema', 'Кино', 'Закрытый показ в пятницу'],
    ['boardgames', 'Настолки', 'Вечер настольных игр'],
    ['hike', 'Поход', 'Прогулка на гору в выходные'],
    ['other', 'Другое', 'Мастер-класс по керамике']
  ];
  const STATUS = {
    gathering: 'Собираем группу', terms_set: 'Собираем группу', group_ready: 'Группа собрана, ждём бронь',
    booked: 'Площадка подтверждена', done: 'Встреча состоялась', cancelled: 'Отменено', expired: 'Срок истёк'
  };
  const CLOSED = ['done', 'cancelled', 'expired'];
  /* Форматы, которые больше не предлагаются: старые встречи с ними открываются и подписываются как раньше. */
  const LEGACY = { karting: ['karting', 'Картинг', ''] };
  const format = key => FORMATS.find(item => item[0] === key) || LEGACY[key] || FORMATS[FORMATS.length - 1];
  const icon = key => `<svg class="meet-icon-v101" viewBox="0 0 24 24" aria-hidden="true">${ICON[key] || ICON.other}</svg>`;
  const rub = value => Number(value) === 0 ? 'бесплатно' : Number(value).toLocaleString('ru-RU') + ' ₽';
  const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  const people = n => n + ' ' + plural(n, 'человек', 'человека', 'человек');
  const localInput = date => { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

  const state = { rows: [], cities: [], city: '', format: '', scope: 'active', loading: false, error: '', loaded: false, seq: 0, detail: null, busy: false, timer: 0 };

  /* ---------- Страница: обычный раздел сайта, его открывает тот же navigate() ---------- */
  const page = document.createElement('section');
  page.id = 'meet'; page.className = 'page meet-v101';
  page.setAttribute('aria-labelledby', 'meetTitleV101');
  page.innerHTML = `
<div class="meet-head-v101">
  <div><h2 id="meetTitleV101">Идём вместе</h2>
  <p class="meet-lead-v101">Позови людей на футбол, в книжный клуб или в кино. Сначала собираем группу, потом организатор подтверждает площадку.</p></div>
  <button type="button" class="btn" data-main-action-v51 data-meet-new-v101>Позвать людей</button>
</div>
<div class="meet-filters-v101">
  <div class="tabs meet-scope-v101" role="group" aria-label="Какие желания показывать">
    <button type="button" class="tab" data-meet-scope-v101="active" aria-pressed="true">Актуальные</button>
    <button type="button" class="tab" data-meet-scope-v101="mine" aria-pressed="false">Мои</button>
    <button type="button" class="tab" data-meet-scope-v101="history" aria-pressed="false">История</button>
  </div>
  <label class="meet-city-v101"><span class="sr-only">Город</span><select class="field" id="meetCityV101" aria-label="Город"><option value="">Все города</option></select></label>
</div>
<div class="meet-formats-v101" id="meetFormatsV101" role="group" aria-label="Формат встречи"></div>
<div id="meetListV101" class="meet-list-v101" aria-live="polite"></div>
<p class="meet-foot-v101">«Мне интересно» — бесплатная отметка, не бронь. Место занимает аванс 30% от цены — когда известны место, дата, время и цена. Остаток оплачивается на месте. Участвовать могут только пользователи 18+. <a href="./rules.html#meet">Правила раздела</a></p>`;
  home.after(page);
  const list = page.querySelector('#meetListV101'), citySelect = page.querySelector('#meetCityV101'), formatBar = page.querySelector('#meetFormatsV101');

  function client() { return typeof db !== 'undefined' && db ? db : null; }
  async function rpc(name, args) {
    const api = client();
    if (!api) throw Error('Нет соединения с сервером');
    const { data, error } = await api.rpc(name, args);
    if (error) throw Error(/[а-яё]/i.test(error.message || '') ? error.message : 'Не удалось выполнить действие. Попробуй ещё раз');
    return data;
  }
  const isOpen = () => typeof mode !== 'undefined' && mode === 'meet';
  const signedIn = () => typeof user !== 'undefined' && !!user;

  /* ---------- Лента ---------- */
  function paintFilters() {
    formatBar.innerHTML = `<button type="button" class="chip" data-meet-format-v101="" aria-pressed="${state.format === ''}">Все</button>` +
      FORMATS.map(([key, label]) => `<button type="button" class="chip" data-meet-format-v101="${key}" aria-pressed="${state.format === key}">${icon(key)}${label}</button>`).join('');
    const cities = [...new Set([...state.cities, state.city].filter(Boolean))];
    citySelect.innerHTML = '<option value="">Все города</option>' + cities.map(city => `<option value="${esc(city)}">${esc(city)}</option>`).join('');
    citySelect.value = state.city;
    for (const tab of page.querySelectorAll('[data-meet-scope-v101]')) {
      const on = tab.dataset.meetScopeV101 === state.scope;
      tab.setAttribute('aria-pressed', on); tab.classList.toggle('active', on);
    }
  }
  function counter(row) {
    if (row.status === 'cancelled' || row.status === 'expired') return `<div class="meet-count-v101 is-closed"><small>${row.status === 'cancelled' ? 'Встреча отменена' : 'Встреча не состоялась'}${row.closed_reason ? ': ' + esc(row.closed_reason).toLowerCase() : ''}. Мест и брони нет.</small></div>`;
    if (row.status === 'done') return `<div class="meet-count-v101 is-closed"><small>Встреча состоялась · участвовали: ${people(row.confirmed)}</small></div>`;
    const hasTerms = !!row.terms;
    const main = hasTerms ? row.confirmed : row.interested;
    const share = Math.max(0, Math.min(100, Math.round(main / row.needed * 100)));
    return `<div class="meet-count-v101"><div class="meet-count-line-v101"><strong>${main} из ${row.needed}</strong><span>${hasTerms ? 'заняли место' : 'интересуются'}</span></div>
<div class="meet-bar-v101" role="img" aria-label="${main} из ${row.needed}"><i style="width:${share}%"></i></div>
${hasTerms ? `<small>Интересуются: ${people(row.interested)}${row.holding ? ' · оплачивают: ' + row.holding : ''}${row.reserve ? ' · в резерве: ' + row.reserve : ''}</small>` : ''}</div>`;
  }
  /* Дата в ленте и карточке: после выбора условий — только из условий; до этого — пожелание автора с пометкой. */
  const mainTime = row => row.terms ? when(row.terms.starts_at) : row.time_hint ? 'предварительно: ' + row.time_hint : 'дата обсуждается';
  const DAYS = [['воскресень', 'воскресенье'], ['понедельник', 'понедельник'], ['вторник', 'вторник'], ['сред', 'среда'], ['четверг', 'четверг'], ['пятниц', 'пятница'], ['суббот', 'суббота']];
  /* В названии назван другой день недели, чем в выбранных условиях? Название сервер сам не меняет. */
  function titleDayClash(d) {
    if (!d.terms || CLOSED.includes(d.status)) return null;
    const start = new Date(d.terms.starts_at); if (isNaN(start)) return null;
    const title = String(d.title || '').toLowerCase(), named = DAYS.map(([stem], index) => new RegExp('(^|[^а-яё])' + stem).test(title) ? index : -1).filter(index => index >= 0);
    if (!named.length || named.includes(start.getDay())) return null;
    return { said: DAYS[named[0]][1], real: start.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }) };
  }
  function myBadge(row) {
    const me = row.me;
    if (row.is_author) return '<span class="meet-me-v101">Ваше желание</span>';
    if (!me) return '';
    const pay = me.payment;
    if (me.state === 'confirmed') return `<span class="meet-me-v101">${pay && pay.status === 'paid' ? 'Место оплачено' : 'Вы участвуете'}</span>`;
    if (me.state === 'paying') return '<span class="meet-me-v101 is-alert">Завершите оплату аванса</span>';
    if (me.state === 'stale_paid') return '<span class="meet-me-v101 is-alert">Условия изменились — нужно ваше решение</span>';
    if (me.state === 'reserve') return `<span class="meet-me-v101">${me.spot_open ? 'Место освободилось — займите его' : 'Вы в резерве'}</span>`;
    if (me.state === 'stale') return '<span class="meet-me-v101 is-alert">Условия изменились — подтвердите заново</span>';
    if (pay && pay.status === 'refund_pending') return '<span class="meet-me-v101 is-alert">Возврат аванса оформляется</span>';
    if (pay && pay.status === 'refunded') return '<span class="meet-me-v101">Аванс возвращён</span>';
    if (me.interested) return '<span class="meet-me-v101">Вам интересно</span>';
    return '';
  }
  function card(row) {
    const f = format(row.format), closed = CLOSED.includes(row.status);
    const price = row.terms ? rub(row.terms.price) + ' с человека' : row.budget != null ? 'до ' + rub(row.budget).replace('бесплатно', '0 ₽') + ' с человека' : 'бюджет обсуждается';
    const time = mainTime(row);
    return `<article class="card meet-card-v101${closed ? ' is-closed' : ''}" data-meet-card-v101="${row.id}" tabindex="0" role="button" aria-label="${esc(row.title)}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(row.format)}${f[1]}</span><span class="meet-status-v101" data-status="${row.status}">${STATUS[row.status] || ''}</span></div>
<h3>${esc(row.title)}</h3>
<ul class="meet-meta-v101"><li>${esc(row.city)}</li><li>${esc(time)}</li><li>${esc(price)}</li></ul>
${counter(row)}${myBadge(row)}</article>`;
  }
  function paintList() {
    if (state.loading && !state.loaded) { list.innerHTML = '<p class="loader">Загружаем желания…</p>'; return; }
    if (state.error) { list.innerHTML = `<div class="empty"><p>${esc(state.error)}</p><button type="button" class="btn ghost" data-meet-reload-v101>Повторить</button></div>`; return; }
    if (!state.rows.length) {
      const filtered = state.city || state.format;
      list.innerHTML = state.scope === 'history'
        ? '<div class="empty"><h3>В истории пока пусто</h3><p>Здесь остаются состоявшиеся, отменённые и не собравшиеся встречи.</p></div>'
        : state.scope === 'mine'
        ? '<div class="empty"><h3>Здесь появятся ваши встречи</h3><p>Желания, которые вы создали или где отметили интерес.</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>'
        : `<div class="empty"><h3>${filtered ? 'По этому фильтру пока пусто' : 'Пока никто никого не позвал'}</h3><p>${filtered ? 'Попробуй другой город или формат — или позови людей сам.' : 'Стань первым: опиши, чем хочется заняться, и сколько людей нужно.'}</p><button type="button" class="btn" data-meet-new-v101>Позвать людей</button></div>`;
      return;
    }
    list.innerHTML = state.rows.map(card).join('');
  }
  async function load(quiet = false) {
    const seq = ++state.seq;
    if (state.scope === 'mine' && !signedIn()) state.scope = 'active';
    if (!quiet) { state.loading = true; state.error = ''; paintFilters(); paintList(); }
    try {
      const [rows, cities] = await Promise.all([
        rpc('gimi_meet_feed_v101', { p_city: state.city || null, p_format: state.format || null, p_scope: state.scope, p_limit: 60 }),
        rpc('gimi_meet_cities_v101', {})
      ]);
      if (seq !== state.seq) return;
      state.rows = Array.isArray(rows) ? rows : []; state.cities = Array.isArray(cities) ? cities : []; state.error = ''; state.loaded = true;
    } catch (error) {
      if (seq !== state.seq) return;
      if (quiet && state.loaded) return;
      state.error = error.message || 'Не удалось загрузить раздел';
    }
    state.loading = false;
    paintFilters(); paintList();
  }

  /* ---------- Карточка желания ---------- */
  /* Дата встречи при создании: выбирается в календаре, в карточке показывается словами. */
  const today = (plus = 0) => { const d = new Date(Date.now() + plus * 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const dateText = iso => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
  const cash = value => Number(value).toLocaleString('ru-RU') + ' ₽';
  const clock = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  const split = t => Number(t.deposit) > 0 ? `${cash(t.deposit)} сейчас, ${cash(t.rest)} на месте` : '';
  function termsRows(t) {
    return `<dl><div><dt>Когда</dt><dd>${esc(when(t.starts_at))}</dd></div><div><dt>Где</dt><dd>${esc(t.address)}</dd></div><div><dt>Цена</dt><dd>${esc(rub(t.price))}${Number(t.price) ? ' с человека' : ''}</dd></div>${Number(t.deposit) > 0 ? `<div><dt>Аванс 30%</dt><dd>${split(t)}</dd></div>` : ''}<div><dt>Сбор до</dt><dd>${t.deadline_invalid ? 'нужно исправить' : esc(when(t.confirm_deadline))}</dd></div></dl>
${t.note ? `<p class="meet-note-v101">${esc(t.note)}</p>` : ''}
<p class="small muted">Организует: ${esc(t.by_author ? 'автор желания' : t.organizer_name)}</p>`;
  }
  function termsBlock(d) {
    return d.terms ? `<section class="meet-terms-v101" aria-label="Условия встречи"><h3>Условия встречи</h3>${termsRows(d.terms)}</section>` : '';
  }
  function numbers(d) {
    if (d.status === 'cancelled' || d.status === 'expired') return `<div class="meet-numbers-v101"><div><strong>${d.interested}</strong><span>интересовались</span></div><div><strong>${d.needed}</strong><span>было нужно</span></div></div>`;
    return `<div class="meet-numbers-v101"><div><strong>${d.interested}</strong><span>интересуются</span></div>
<div><strong>${d.terms ? d.confirmed : '—'}</strong><span>${d.terms ? 'заняли место' : 'заняли место — после выбора условий'}</span></div>
<div><strong>${d.needed}</strong><span>нужно</span></div>${d.holding ? `<div><strong>${d.holding}</strong><span>оплачивают сейчас</span></div>` : ''}${d.reserve ? `<div><strong>${d.reserve}</strong><span>в резерве</span></div>` : ''}</div>`;
  }
  /* Сбор группы и подтверждение площадки — два разных этапа, показываем их отдельно. */
  function stages(d) {
    if (CLOSED.includes(d.status)) return '';
    const group = ['group_ready', 'booked'].includes(d.status), venue = d.status === 'booked';
    return `<ol class="meet-stages-v101" aria-label="Этапы встречи"><li data-state="${group ? 'done' : 'now'}"><span>1. Группа</span><strong>${group ? 'собрана' : d.terms ? `${d.confirmed} из ${d.needed}` : 'собираем'}</strong></li><li data-state="${venue ? 'done' : group ? 'now' : 'wait'}"><span>2. Площадка</span><strong>${venue ? 'подтверждена' : group ? 'ждём бронь' : 'после сбора группы'}</strong></li></ol>`;
  }
  function statusNote(d) {
    const t = d.terms;
    if (d.status === 'cancelled') return `<p class="notice meet-alert-v101">Встреча отменена. ${esc(d.closed_reason)}. Мест и брони нет; внесённые авансы возвращаются полностью.</p>`;
    if (d.status === 'expired') return `<p class="notice meet-alert-v101">${esc(d.closed_reason || 'Срок истёк')}. Встреча не состоялась; внесённые авансы возвращаются полностью.</p>`;
    if (d.status === 'done') return '<p class="notice">Встреча состоялась.</p>';
    if (d.status === 'booked') return '<p class="notice meet-ok-v101">Площадка подтверждена организатором. Что дальше: приходите к назначенному времени, остаток оплачивается на месте.</p>';
    if (d.status === 'group_ready') return '<p class="notice meet-ok-v101">Группа собрана, ждём бронь. Что дальше: организатор подтверждает площадку и отмечает это отдельно. Если площадка откажет, авансы вернутся полностью.</p>';
    if (d.status === 'terms_set') return t.deadline_invalid
      ? '<p class="notice meet-alert-v101">Срок сбора совпадает с началом встречи — так собрать группу заранее нельзя. Организатор должен исправить условия; до этого занять место нельзя.</p>'
      : `<p class="notice">Собираем группу: нужно ${people(d.needed)} с занятым местом, сейчас ${d.confirmed}. Что дальше: займите место до ${esc(when(t.confirm_deadline))}. Не наберётся группа к сроку — авансы вернутся полностью.</p>`;
    return '<p class="notice">Собираем группу. Что дальше: организатор предлагает место, дату, время и цену, автор выбирает вариант. «Мне интересно» ни к чему не обязывает.</p>';
  }
  function dayNote(d) {
    const clash = titleDayClash(d);
    if (!clash) return '';
    return `<div class="meet-dayclash-v101"><p>В названии — ${esc(clash.said)}, а встреча назначена на <strong>${esc(clash.real)}</strong>. Ориентируйтесь на условия ниже.</p>${d.is_author ? `<button type="button" class="btn ghost" data-meet-form-v101="rename" data-id="${d.id}">Обновить название</button>` : ''}</div>`;
  }
  function paymentNote(pay) {
    if (!pay) return '';
    if (pay.status === 'refund_pending') return `<div class="meet-refund-v101"><p><strong>Возврат ${cash(pay.amount)} оформляется.</strong> ${esc(pay.reason)} Статус «Возвращено» появится, когда платёжная система подтвердит возврат.</p>${pay.test ? `<button type="button" class="btn ghost meet-testbtn-v101" data-meet-test-v101="refund_done" data-payment="${pay.id}">Тест: платёжная система подтвердила возврат</button>` : ''}</div>`;
    if (pay.status === 'refunded') return `<p class="meet-mine-v101">Возвращено ${cash(pay.amount)}. ${esc(pay.reason)}</p>`;
    if (pay.status === 'failed') return '<p class="meet-mine-v101 is-alert">Оплата не прошла — место освобождено. Можно попробовать ещё раз.</p>';
    if (pay.status === 'expired') return '<p class="meet-mine-v101 is-alert">Время на оплату истекло — место освобождено. Можно попробовать ещё раз.</p>';
    return '';
  }
  /* Два разных действия: «Участвую» — основное, занимает место авансом; «Мне интересно» — бесплатная отметка. */
  /* «Позовите на следующую»: разовое бесплатное уведомление о новом сборе того же формата в том же городе.
     Место не бронирует, интерес не отмечает, с оплатой не связано. */
  const NEXT_WHAT = { football: 'на футбол', sport: 'на спорт', karting: 'на картинг', book: 'в книжный клуб', cinema: 'в кино', boardgames: 'на настолки', hike: 'в поход' };
  function cityWhere(city) {
    const name = String(city || '').trim();
    if (/^[А-ЯЁ][а-яё]+(-[А-ЯЁ][а-яё]+)*$/.test(name)) {
      if (/[бвгджзклмнпрстфхцчшщ]$/.test(name)) return 'в ' + name + 'е';
      if (/[^аеёиоуыэюяй]а$/.test(name)) return 'в ' + name.slice(0, -1) + 'е';
    }
    return 'в городе ' + name;
  }
  const nextText = d => `новый сбор ${NEXT_WHAT[d.format] || 'на такую встречу'} ${cityWhere(d.city)}`;
  function nextBlock(d) {
    const on = !!d.me?.next;
    return `<div class="meet-next-v101" data-meet-next-box-v101>${on
      ? `<p class="meet-mine-v101" role="status">Сообщим, когда появится ${esc(nextText(d))}.</p><button type="button" class="btn ghost block" data-meet-next-v101="off" data-id="${d.id}">Отменить уведомление</button>`
      : `<button type="button" class="btn ghost block" data-meet-next-v101="on" data-id="${d.id}">Позовите на следующую</button><p class="small muted meet-hint-v101">Не подходит дата, нет мест или встречу отменили? Один раз бесплатно сообщим про ${esc(nextText(d))}. Место не бронируется.</p>`}</div>`;
  }
  async function nextAct(action, id, button) {
    if (!UUID.test(String(id)) || !['on', 'off'].includes(action)) return;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth() || state.busy) return;
    state.busy = true; if (button) button.disabled = true;
    try {
      const d = await rpc('gimi_meet_next_v107', { p_action: action, p_id: id });
      state.busy = false;
      toast(action === 'on' ? 'Сообщим, когда появится ' + nextText(d) : 'Уведомление отменено');
      if (detailShown(id)) showDetail(d);
    } catch (error) {
      state.busy = false; if (button) button.disabled = false;
      toast(error.message || 'Не удалось выполнить действие');
    }
  }
  /* Уведомление о новом сборе: кнопка ведёт прямо в карточку новой встречи. */
  async function openNotice(noticeId) {
    if (!UUID.test(String(noticeId)) || !requireAuth()) return;
    try {
      const target = await rpc('gimi_meet_next_v107', { p_action: 'target', p_id: noticeId });
      if (!target?.meet_id) return toast('Эта встреча уже недоступна');
      const api = client();
      api?.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', noticeId).then(() => { const n = typeof notifications !== 'undefined' && notifications.find(x => x.id === noticeId); if (n && !n.read_at) { n.read_at = new Date().toISOString(); if (typeof updateBadge === 'function') updateBadge(); } }, () => {});
      closeModal(); navigate('meet'); open(target.meet_id);
    } catch (error) { toast(error.message || 'Не удалось открыть встречу'); }
  }
  if (typeof notificationActionMarkup === 'function') {
    const noticeBase = notificationActionMarkup;
    notificationActionMarkup = function (n) {
      if ((n?.title || '') === 'Идём вместе: новый сбор' && UUID.test(String(n.id))) return `<button class="btn ghost" data-meet-notice-v101="${n.id}">Открыть встречу</button>`;
      return noticeBase(n);
    };
  }

  function myActions(d) {
    const id = d.id, me = d.me || {}, t = d.terms, pay = me.payment, out = [];
    if (CLOSED.includes(d.status)) return paymentNote(pay) + '<button type="button" class="btn ghost block" data-meet-active-v101>Смотреть актуальные встречи</button>';
    const open = t && !t.deadline_invalid && ['terms_set', 'group_ready', 'booked'].includes(d.status) && new Date(t.confirm_deadline) > new Date();
    const paid = pay && pay.status === 'paid', dep = t ? Number(t.deposit) : 0;
    const joinLabel = dep > 0 ? `Участвую · аванс 30% · ${cash(dep)}` : 'Участвую · бесплатно';
    /* Рядом с основной кнопкой — на что именно соглашается участник. */
    const brief = t ? `<dl class="meet-brief-v101"><div><dt>Где</dt><dd>${esc(t.address)}</dd></div><div><dt>Когда</dt><dd>${esc(when(t.starts_at))}</dd></div><div><dt>Сбор до</dt><dd>${esc(when(t.confirm_deadline))}</dd></div>${dep > 0 ? `<div><dt>Сейчас</dt><dd>${cash(dep)} — аванс 30%</dd></div><div><dt>На месте</dt><dd>${cash(t.rest)}</dd></div>` : ''}</dl>` : '';
    const testNote = d.pay_mode === 'test' && dep > 0 ? '<p class="meet-test-v101 is-small"><strong>Тестовый режим.</strong> Деньги не списываются, оплата — имитация.</p>' : '';
    const joinButton = dep > 0
      ? (d.pay_mode === 'off'
        ? '<button type="button" class="btn block" data-main-action-v51 disabled>' + joinLabel + '</button><p class="small muted meet-hint-v101">Оплата аванса пока не подключена.</p>'
        : `${brief}${testNote}<button type="button" class="btn block" data-main-action-v51 data-meet-form-v101="pay" data-id="${id}">${joinLabel}</button><p class="small muted meet-hint-v101">Место ваше только после подтверждения оплаты аванса.</p>`)
      : `${brief}<button type="button" class="btn block" data-main-action-v51 data-meet-form-v101="join" data-id="${id}">${joinLabel}</button>`;
    const join = [];
    if (me.minor && !me.state) {
      join.push('<p class="meet-mine-v101 is-alert">Участие во встречах доступно только с 18 лет. Смотреть встречи и отмечать интерес можно.</p>');
    } else if (!t) {
      join.push('<button type="button" class="btn block" data-main-action-v51 disabled>Участвую · аванс 30%</button><p class="small muted meet-hint-v101">Занять место пока нельзя: ещё не выбраны место, дата, время и цена. Как только автор выберет условия, здесь появится сумма аванса.</p>');
    } else if (t.deadline_invalid && ['terms_set', 'group_ready', 'booked'].includes(d.status) && !me.state) {
      join.push(`<button type="button" class="btn block" data-main-action-v51 disabled>${joinLabel}</button><p class="small muted meet-hint-v101">Занять место пока нельзя: организатор должен исправить срок сбора.</p>`);
    } else if (me.state === 'confirmed') {
      join.push(`<p class="meet-mine-v101">${paid ? `Место за вами. Аванс ${cash(pay.amount)} внесён, на месте — ${cash(pay.rest)}.` : 'Вы участвуете.'}</p>`);
      if (open) join.push(`<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}" data-ask="Отказаться от участия?${paid ? ' Аванс ' + cash(pay.amount) + ' вернётся полностью.' : ''} Место освободится для других.">Отказаться от участия</button>`);
      else if (paid) join.push('<p class="small muted meet-hint-v101">Срок сбора прошёл: отказ с возвратом аванса уже недоступен.</p>');
    } else if (me.state === 'paying') {
      join.push(`<p class="meet-mine-v101 is-alert">Место держим за вами до ${clock(pay.hold_until)}. Завершите оплату аванса ${cash(pay.amount)}.</p>`,
        `<button type="button" class="btn block" data-main-action-v51 data-meet-provider-v101="${id}">Продолжить оплату</button>`,
        `<button type="button" class="btn ghost block" data-meet-act-v101="pay_cancel" data-id="${id}">Отменить оплату и освободить место</button>`);
    } else if (me.state === 'stale_paid') {
      join.push('<p class="meet-mine-v101 is-alert">Условия изменились после вашей оплаты. Новые условия — выше. Место пока держим за вами, но участие не переносится автоматически.</p>',
        `<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="reconfirm" data-id="${id}">Согласен с новыми условиями</button>`,
        `<p class="small muted meet-hint-v101">Аванс ${cash(pay.amount)} засчитается, на месте — ${cash(Math.max(Number(t.price) - Number(pay.amount), 0))}.</p>`,
        `<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}" data-ask="Отказаться от участия? Аванс ${cash(pay.amount)} вернётся полностью.">Отказаться и вернуть ${cash(pay.amount)}</button>`);
    } else if (me.state === 'reserve') {
      if (me.spot_open && open) join.push('<p class="meet-mine-v101 is-alert">Место освободилось — вы первый в резерве.</p>', joinButton);
      else join.push(`<p class="meet-mine-v101">Вы в резерве, ваша очередь — ${me.reserve_rank}. Платить не нужно: если место освободится, мы пришлём уведомление.</p>`);
      join.push(`<button type="button" class="btn ghost block" data-meet-act-v101="decline" data-id="${id}">Выйти из резерва</button>`);
    } else if (open) {
      join.push(paymentNote(pay));
      if (me.state === 'stale') join.push('<p class="meet-mine-v101 is-alert">Время, адрес или цена изменились. Прежнее подтверждение не действует.</p>');
      if (d.free - d.reserve > 0) join.push(joinButton);
      else join.push('<p class="meet-mine-v101">Все места заняты. Можно встать в резерв без оплаты: если кто-то откажется, первый из резерва сможет занять место.</p>', `<button type="button" class="btn block" data-main-action-v51 data-meet-form-v101="reserve" data-id="${id}">Встать в резерв — без оплаты</button>`);
    } else {
      join.push(paymentNote(pay), '<p class="small muted meet-hint-v101">Срок сбора прошёл — занять место уже нельзя.</p>');
    }
    out.push(`<div class="meet-join-v101">${join.join('')}</div>`);
    if (!d.is_author && !me.state && !(pay && pay.status === 'paid') && ['gathering', 'terms_set', 'group_ready'].includes(d.status)) {
      out.push(`<div class="meet-interest-v101"><button type="button" class="btn ghost block" aria-pressed="${!!me.interested}" data-meet-act-v101="${me.interested ? 'uninterest' : 'interest'}" data-id="${id}">${me.interested ? 'Вам интересно · снять отметку' : 'Мне интересно'}</button><p class="small muted meet-hint-v101">Бесплатно и без брони — только отметка в счётчике интереса.</p></div>`);
    }
    return out.join('');
  }
  function proposalsBlock(d) {
    if (CLOSED.includes(d.status) || d.status === 'booked') return '';
    /* После выбора условий остальные варианты нужны только автору и тем, кто их предложил. */
    const rows = (d.proposals || []).filter(item => item.status === 'offered' && (!d.terms || d.is_author || item.is_mine));
    const mine = (d.proposals || []).find(item => item.is_mine);
    const out = [];
    if (rows.length) {
      out.push(`<section class="meet-offers-v101"><h3>${d.terms ? 'Другие предложения' : 'Предложения условий'}</h3>${rows.map(item => `<article class="meet-offer-v101">
<p><strong>${esc(when(item.starts_at))}</strong> · ${esc(rub(item.price))}${Number(item.price) ? ' с человека' : ''}</p><p>${esc(item.address)}</p>${item.note ? `<p class="small muted">${esc(item.note)}</p>` : ''}
<p class="small muted">Предлагает: ${esc(item.by_author ? 'автор' : item.by_name)} · сбор до ${esc(when(item.confirm_deadline))}</p>
<div class="meet-offer-actions-v101">${d.is_author ? `<button type="button" class="btn" data-meet-act-v101="accept" data-id="${d.id}" data-proposal="${item.id}"${d.terms ? ' data-ask="Выбрать другие условия? Оплатившим придётся принять их заново или вернуть аванс."' : ''}>Выбрать эти условия</button>` : ''}${item.chat_user ? `<button type="button" class="btn ghost" data-meet-chat-v101="${item.chat_user}">Написать</button>` : ''}${item.is_mine ? `<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${d.id}" data-proposal="${item.id}" data-ask="Отозвать предложение?">Отозвать</button>` : ''}</div></article>`).join('')}</section>`);
    }
    if (!mine && ['gathering', 'terms_set'].includes(d.status) && !(d.is_author && d.terms)) {
      out.push(d.is_author
        ? `<button type="button" class="btn ${rows.length ? 'ghost' : ''} block" data-meet-form-v101="propose" data-id="${d.id}">Организую сам — назначить время и место</button>`
        : `<div class="meet-venue-v101"><p class="small muted">Есть площадка или готовы организовать? Предложите точное время, адрес и цену — автор выберет вариант.</p><button type="button" class="btn ghost block" data-meet-form-v101="propose" data-id="${d.id}">Предложить условия</button></div>`);
    }
    return out.join('');
  }
  function manageBlock(d) {
    const id = d.id, out = [], t = d.terms, started = t && new Date(t.starts_at) <= new Date();
    if (d.is_organizer && ['terms_set', 'group_ready', 'booked'].includes(d.status)) out.push(`<button type="button" class="btn ${t.deadline_invalid ? '' : 'ghost'}" data-meet-form-v101="change" data-id="${id}">${t.deadline_invalid ? 'Исправить срок сбора' : 'Изменить условия'}</button>`);
    if (d.is_author && !CLOSED.includes(d.status)) out.push(`<button type="button" class="btn ghost" data-meet-form-v101="rename" data-id="${id}">Изменить название</button>`);
    if ((d.is_author || d.is_organizer) && d.status === 'group_ready') out.push(`<button type="button" class="btn" data-meet-act-v101="mark_booked" data-id="${id}" data-ask="Отметить, что площадка действительно забронирована? Участники увидят статус «Площадка подтверждена».">Отметить: площадка подтверждена</button>`);
    if (d.is_organizer && !d.is_author && t && !CLOSED.includes(d.status)) out.push(`<button type="button" class="btn ghost" data-meet-act-v101="withdraw" data-id="${id}" data-proposal="${t.proposal_id}" data-ask="Отозвать условия? Все внесённые авансы вернутся участникам полностью.">Отозвать условия</button>`);
    if ((d.is_author || d.is_organizer) && ['terms_set', 'group_ready'].includes(d.status)) out.push(`<button type="button" class="btn ghost meet-danger-v101" data-meet-act-v101="no_booking" data-id="${id}" data-ask="Площадка не подтвердила бронь? Встреча закроется, все авансы вернутся участникам полностью.">Площадка не подтвердила бронь</button>`);
    if (d.author_chat_user) out.push(`<button type="button" class="btn ghost" data-meet-chat-v101="${d.author_chat_user}">Написать автору</button>`);
    if (d.is_author && ['group_ready', 'booked'].includes(d.status) && started) out.push(`<button type="button" class="btn" data-meet-act-v101="mark_done" data-id="${id}">Встреча состоялась</button>`);
    if (d.is_author && d.status === 'done') out.push(`<button type="button" class="btn" data-main-action-v51 data-meet-act-v101="repeat" data-id="${id}">Собраться снова</button>`);
    if (d.is_author && !CLOSED.includes(d.status)) out.push(`<button type="button" class="btn ghost meet-danger-v101" data-meet-form-v101="cancel" data-id="${id}">Отменить встречу</button>`);
    const peopleList = Array.isArray(d.people) && d.people.length
      ? `<details class="meet-people-v101"><summary>Кто занял место (${d.people.filter(p => p.state === 'confirmed').length})${d.reserve ? ' и резерв (' + d.reserve + ')' : ''}</summary><ol>${d.people.map(p => `<li>${esc(p.name)}${p.state === 'reserve' ? ' — резерв' : ''}</li>`).join('')}</ol></details>` : '';
    if (!out.length && !peopleList) return '';
    return `<section class="meet-manage-v101"><h3>${d.is_author ? 'Управление' : 'Вы организатор'}</h3>${peopleList}<div class="meet-manage-actions-v101">${out.join('')}</div></section>`;
  }
  function detailBody(d) {
    const f = format(d.format);
    const price = d.budget != null ? 'до ' + rub(d.budget).replace('бесплатно', '0 ₽') + ' с человека' : 'бюджет обсуждается';
    return `<div class="meet-detail-v101" data-meet-detail-v101="${d.id}">
<div class="meet-card-top-v101"><span class="meet-format-v101">${icon(d.format)}${f[1]}</span><span class="meet-status-v101" data-status="${d.status}">${STATUS[d.status] || ''}</span></div>
<ul class="meet-meta-v101"><li>${esc(d.city)}</li><li>${esc(mainTime(d))}</li><li>${esc(price)}</li></ul>
${d.description ? `<p class="meet-desc-v101">${esc(d.description)}</p>` : ''}
<p class="small muted">Зовёт: ${esc(d.author_name)}${d.is_author ? ' (это вы)' : ''}</p>
${stages(d)}${numbers(d)}${statusNote(d)}${dayNote(d)}${termsBlock(d)}
<div class="meet-actions-v101">${myActions(d)}</div>
${nextBlock(d)}
${proposalsBlock(d)}${manageBlock(d)}
<button type="button" class="mini-link meet-share-v101" data-meet-share-v101="${d.id}">Поделиться ссылкой</button></div>`;
  }
  const detailKey = id => 'meet:' + id;
  const detailShown = id => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === detailKey(id) && $('overlay')?.classList.contains('show') && !!$('modal')?.querySelector(`[data-meet-detail-v101="${id}"]`);
  function showDetail(d) {
    state.detail = d;
    modal({ title: esc(d.title), body: detailBody(d) });
  }
  function patchRow(d) {
    const index = state.rows.findIndex(row => row.id === d.id);
    if (index >= 0) { state.rows[index] = { ...state.rows[index], ...d }; if (isOpen()) paintList(); }
  }
  async function open(id) {
    if (!UUID.test(String(id))) return;
    enterViewV50(detailKey(id), () => open(id));
    const known = state.detail?.id === id ? state.detail : null;
    if (!known) { modal({ title: 'Идём вместе', body: '<p class="loader">Загружаем…</p>' }); }
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (viewCurrentV50?.key !== detailKey(id)) return;
      showDetail(d); patchRow(d);
    } catch (error) {
      if (viewCurrentV50?.key !== detailKey(id)) return;
      modal({ title: 'Идём вместе', body: `<div class="empty"><p>${esc(error.message || 'Не удалось открыть желание')}</p><button type="button" class="btn ghost" onclick="closeModal()">Закрыть</button></div>` });
    }
  }
  async function refreshDetail() {
    const id = state.detail?.id;
    if (!id || !detailShown(id) || state.busy || document.hidden) return;
    try {
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      if (!detailShown(id) || state.busy || JSON.stringify(d) === JSON.stringify(state.detail)) return;
      const box = $('modal'), top = box.scrollTop;
      state.detail = d;
      box.querySelector('[data-meet-detail-v101]').outerHTML = detailBody(d);
      box.scrollTop = top; patchRow(d);
    } catch { /* тихое обновление: следующая попытка через несколько секунд */ }
  }

  /* ---------- Действия ---------- */
  const DONE = {
    interest: 'Отметка «Мне интересно» поставлена', uninterest: 'Отметка снята', accept: 'Условия выбраны — участники получат уведомление', withdraw: 'Предложение отозвано',
    mark_booked: 'Отмечено: площадка подтверждена', rename: 'Название обновлено', mark_done: 'Отмечено: встреча состоялась', cancel: 'Встреча отменена — авансы возвращаются', no_booking: 'Встреча закрыта — авансы возвращаются',
    pay_cancel: 'Оплата отменена, место освобождено', reconfirm: 'Новые условия приняты — место за вами'
  };
  async function act(action, id, extra = {}, button = null) {
    if (!UUID.test(String(id))) return null;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth() || state.busy) return null;
    state.busy = true;
    if (button) button.disabled = true;
    try {
      const real = action === 'uninterest' ? 'interest' : action;
      const payload = { id, ...extra, ...(action === 'uninterest' ? { on: false } : {}) };
      const before = state.detail?.id === id ? state.detail : null;
      const d = await rpc('gimi_meet_v101', { p_action: real, p_data: payload });
      state.busy = false;
      if (action === 'repeat') {
        toast('Создано новое желание — места и авансы не переносятся');
        state.detail = null; closeModal(); await load(true); open(d.id);
        return d;
      }
      patchRow(d);
      if (action === 'pay_start' && d.result === 'hold') { state.detail = d; openProvider(d); return d; }
      if (action === 'pay_start' || action === 'reserve') toast(d.result === 'confirmed' ? (d.status === 'group_ready' ? 'Группа собрана!' : 'Вы участвуете') : d.result === 'reserve' ? 'Вы в резерве — платить не нужно' : 'Последнее место только что заняли. Можно встать в резерв без оплаты');
      else if (action === 'decline') toast(before?.me?.payment?.status === 'paid' ? 'Место освобождено — возврат аванса оформляется' : 'Место освобождено');
      else if (DONE[action]) toast(DONE[action]);
      if (action === 'accept' && d.is_author && titleDayClash(d)) toast('Встреча назначена на другой день, чем в названии — обновите название');
      if (viewCurrentV50?.key === detailKey(id) || viewCurrentV50?.key?.startsWith('meet-form:')) showDetailFromForm(d);
      return d;
    } catch (error) {
      state.busy = false;
      toast(error.message || 'Не удалось выполнить действие');
      if (button) button.disabled = false;
      if (/обновились/.test(error.message || '')) open(id); /* новая редакция правил: карточка перечитывается, галочки снова пустые */
      return null;
    }
  }

  /* ---------- Аванс: условия перед оплатой и страница оплаты ---------- */
  const rulesDate = version => { const d = new Date(version + 'T12:00:00'); return isNaN(d) ? version : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, ''); };
  /* Перед записью, резервом или оплатой: условия и два отдельных подтверждения. Галочки всегда пустые — их ставит сам человек. */
  function openPay(d, kind = 'pay') {
    const t = d.terms, id = d.id, paid = kind === 'pay', reserve = kind === 'reserve';
    enterViewV50('meet-form:' + kind + ':' + id, () => open(id));
    modal({
      title: paid ? 'Участие и аванс' : reserve ? 'Резерв без оплаты' : 'Участие во встрече',
      body: `<div class="meet-pay-v101" data-meet-pay-v101="${id}">
<p class="meet-pay-title-v101">${esc(d.title)}</p>
<section class="meet-terms-v101" aria-label="Условия встречи"><h3>На что вы соглашаетесь</h3>${termsRows(t)}</section>
${paid ? `<div class="meet-sum-v101"><div><span>Сейчас — аванс 30%</span><strong>${cash(t.deposit)}</strong></div><div><span>На месте — остаток</span><strong>${cash(t.rest)}</strong></div><div class="is-total"><span>Всего с человека</span><strong>${cash(t.price)}</strong></div></div>
<section class="meet-rules-v101"><h3>Когда аванс вернётся полностью</h3><ul><li>группа не набралась к сроку сбора;</li><li>площадка не подтвердила бронь;</li><li>автор отменил встречу или организатор отозвал условия;</li><li>изменились время, адрес или цена, а вы не согласились;</li><li>вы сами отказались до срока сбора — ${esc(when(t.confirm_deadline))}.</li></ul>
<p>После срока сбора при вашем отказе аванс не возвращается: место уже учтено в брони. Место держим за вами 10 минут, пока идёт оплата. Статус «Площадка подтверждена» появится только после отметки организатора.</p></section>` : reserve ? '<p class="notice small">Резерв бесплатный и место не занимает. Если место освободится, первый в очереди получит уведомление и сможет занять его авансом.</p>' : '<p class="notice small">Встреча бесплатная: аванс не нужен, место займётся сразу. Если планы изменятся, откажитесь заранее.</p>'}
<fieldset class="meet-consent-v101"><legend>Подтвердите перед ${reserve ? 'вступлением в резерв' : 'записью'}</legend>
<label><input type="checkbox" name="adult"><span>Подтверждаю, что мне исполнилось 18 лет</span></label>
<label><input type="checkbox" name="rules"><span>Я прочитал(а) и принимаю правила участия</span></label>
<p class="small"><a href="./rules.html#meet" target="_blank" rel="noopener">Правила участия</a> — редакция от ${esc(rulesDate(d.rules_version || ''))}.</p><p class="small">Отметка о возрасте — ваше заявление: Гими не проверяет документы.</p></fieldset>
${paid && d.pay_mode === 'test' ? '<p class="meet-test-v101"><strong>Тестовый режим.</strong> Настоящая оплата не подключена: на следующем шаге откроется имитация платёжной страницы, деньги не списываются.</p>' : ''}
<button type="button" class="btn block" data-main-action-v51 data-meet-act-v101="${reserve ? 'reserve' : 'pay_start'}" data-id="${id}">${paid ? `Перейти к оплате · ${cash(t.deposit)}` : reserve ? 'Встать в резерв' : 'Участвую · бесплатно'}</button>
<button type="button" class="btn ghost block" data-meet-back-v101="${id}">Вернуться</button></div>`
    });
  }
  /* Имитация страницы провайдера. Данные карты не запрашиваются; место станет оплаченным только после ответа «провайдера». */
  function openProvider(d) {
    const pay = d.me?.payment, id = d.id;
    if (!pay || d.me.state !== 'paying') return showDetailFromForm(d);
    enterViewV50('meet-form:provider:' + id, () => open(id));
    modal({
      title: 'Оплата аванса',
      body: `<div class="meet-provider-v101" data-meet-provider-box-v101="${id}" data-until="${esc(pay.hold_until)}">
<p class="meet-test-v101"><strong>Тестовая оплата — деньги не списываются.</strong> Это имитация страницы платёжной системы. Данные карты не нужны и не запрашиваются.</p>
<p class="meet-pay-title-v101">${esc(d.title)}</p>
<div class="meet-sum-v101"><div class="is-total"><span>К оплате сейчас</span><strong>${cash(pay.amount)}</strong></div><div><span>Останется на месте</span><strong>${cash(pay.rest)}</strong></div></div>
<p class="meet-timer-v101">Место держим за вами ещё <strong data-meet-left-v101>…</strong></p>
<button type="button" class="btn block" data-main-action-v51 data-meet-test-v101="succeed" data-payment="${pay.id}">Оплатить ${cash(pay.amount)} (тест)</button>
<button type="button" class="btn ghost block" data-meet-test-v101="fail" data-payment="${pay.id}">Оплата не прошла (тест)</button>
<button type="button" class="btn ghost block" data-meet-act-v101="pay_cancel" data-id="${id}">Отменить и освободить место</button>
<p class="small muted meet-hint-v101">Место считается оплаченным только после подтверждения платёжной системы, а не после возврата на сайт.</p></div>`
    });
    tick();
  }
  function tick() {
    const box = $('modal')?.querySelector('[data-meet-provider-box-v101]');
    if (!box || !$('overlay')?.classList.contains('show')) return;
    const left = Math.max(0, Math.round((new Date(box.dataset.until) - Date.now()) / 1000));
    box.querySelector('[data-meet-left-v101]').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    if (left <= 0) { toast('Время на оплату истекло — место освобождено'); return open(box.dataset.meetProviderBoxV101); }
    setTimeout(tick, 1000);
  }
  const TESTED = { paid: 'Оплата подтверждена — место за вами', failed: 'Оплата не прошла — место освобождено', refund_started: 'Место уже занято — аванс вернётся полностью', refunded: 'Возврат подтверждён' };
  async function testProvider(kind, payment, button) {
    const id = state.detail?.id;
    if (!id || !UUID.test(String(payment)) || state.busy || !requireAuth()) return;
    state.busy = true; button.disabled = true;
    try {
      const result = await rpc('gimi_meet_test_pay_v102', { p_action: kind, p_payment: payment });
      const d = await rpc('gimi_meet_get_v101', { p_id: id });
      state.busy = false;
      toast(TESTED[result] || 'Ответ платёжной системы получен');
      patchRow(d); showDetailFromForm(d);
    } catch (error) { state.busy = false; button.disabled = false; toast(error.message || 'Не удалось выполнить действие'); }
  }
  function showDetailFromForm(d) {
    /* После формы возвращаемся в карточку желания: текущим видом снова становится она. */
    if (viewCurrentV50?.key !== detailKey(d.id)) enterViewV50(detailKey(d.id), () => open(d.id));
    showDetail(d);
  }

  /* ---------- Формы ---------- */
  function openCreate() {
    if (!requireAuth()) return;
    enterViewV50('meet-form:new', openCreate);
    const city = (typeof profile !== 'undefined' && profile?.city) || state.city || '';
    modal({
      title: 'Позвать людей',
      body: `<form class="meet-form-v101" data-meet-submit-v101="create" novalidate>
<p class="notice small">Опиши, чем хочется заняться и сколько людей нужно. Точные время и место появятся позже — когда наберутся желающие.</p>
<div class="fieldset"><span class="fieldlabel" id="meetFormatLabelV101">Формат</span><div class="meet-formats-v101 in-form" role="radiogroup" aria-labelledby="meetFormatLabelV101">${FORMATS.map(([key, label], index) => `<label class="chip meet-radio-v101"><input type="radio" name="format" value="${key}"${index === 0 ? ' checked' : ''}>${icon(key)}${label}</label>`).join('')}</div></div>
<div class="fieldset"><label class="fieldlabel" for="meetTitleInV101">Что делаем</label><input class="field" id="meetTitleInV101" name="title" required minlength="4" maxlength="120" placeholder="${FORMATS[0][2]}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetCityInV101">Город</label><input class="field" id="meetCityInV101" name="city" required minlength="2" maxlength="100" value="${esc(city)}" placeholder="Екатеринбург" autocomplete="address-level2"></div>
<div class="fieldset"><label class="fieldlabel" for="meetTimeInV101">Дата встречи</label><input class="field" id="meetTimeInV101" name="date" type="date" required min="${today()}" max="${today(365)}"></div>
<div class="meet-pair-v101"><div class="fieldset"><label class="fieldlabel" for="meetNeedInV101">Сколько людей нужно</label><input class="field" id="meetNeedInV101" name="needed" type="number" inputmode="numeric" min="2" max="200" required placeholder="20"></div>
<div class="fieldset"><label class="fieldlabel" for="meetBudgetInV101">Бюджет с человека, ₽</label><input class="field" id="meetBudgetInV101" name="budget" type="number" inputmode="numeric" min="0" max="1000000" placeholder="600"></div></div>
<div class="fieldset"><label class="fieldlabel" for="meetDescInV101">Подробности <span class="muted">(необязательно)</span></label><textarea class="field" id="meetDescInV101" name="description" rows="3" maxlength="1500" placeholder="Уровень, что взять с собой, пожелания к площадке"></textarea></div>
<button class="btn block" type="submit" data-main-action-v51>Опубликовать</button>
<p class="small muted meet-hint-v101">Желание увидят все. Контакты участников в карточке не показываются. Участвовать могут только пользователи 18+.</p></form>`
    });
  }
  function termsForm(kind, d) {
    const t = kind === 'change' ? d.terms : null, now = new Date();
    const start = t ? new Date(t.starts_at) : new Date(now.getTime() + 3 * 86400000), dead = t ? new Date(t.confirm_deadline) : new Date(now.getTime() + 2 * 86400000), badDead = !!t?.deadline_invalid;
    if (!t) { start.setMinutes(0, 0, 0); dead.setMinutes(0, 0, 0); }
    return `<form class="meet-form-v101" data-meet-submit-v101="${kind}" data-id="${d.id}" novalidate>
<p class="notice small">${kind === 'change' ? 'Если изменить время, адрес или цену, занятые места не перенесутся автоматически: каждый оплативший сам примет новые условия или вернёт аванс полностью.' : d.is_author ? 'Вы назначаете условия сами — они сразу станут условиями встречи, и участники смогут занять место авансом 30% от цены.' : 'Автор увидит ваше предложение и сможет его выбрать. Контакты в карточке не показываются — связь через чат Гими.'}</p>
<div class="fieldset"><label class="fieldlabel" for="meetStartInV101">Дата и время встречи</label><input class="field" id="meetStartInV101" name="starts_at" type="datetime-local" required value="${localInput(start)}" min="${localInput(now)}"></div>
<div class="fieldset"><label class="fieldlabel" for="meetAddrInV101">Адрес</label><input class="field" id="meetAddrInV101" name="address" required minlength="4" maxlength="300" value="${esc(t?.address || '')}" placeholder="Улица, дом, название площадки"></div>
<div class="fieldset"><label class="fieldlabel" for="meetPriceInV101">Цена с человека, ₽</label><input class="field" id="meetPriceInV101" name="price" type="number" inputmode="numeric" min="0" max="1000000" required value="${t ? Number(t.price) : d.budget != null ? Number(d.budget) : ''}" placeholder="600"></div>
<div class="fieldset"><label class="fieldlabel" for="meetDeadInV101">Срок сбора группы</label><input class="field" id="meetDeadInV101" name="confirm_deadline" type="datetime-local" required value="${badDead ? '' : localInput(dead)}" min="${localInput(now)}"><p class="small muted">Раньше начала встречи: к этому времени группа должна внести авансы, чтобы успеть подтвердить площадку.${badDead ? ' Сейчас срок совпадает с началом — выберите время сами.' : ''}</p></div>
<div class="fieldset"><label class="fieldlabel" for="meetNoteInV101">Примечание <span class="muted">(необязательно)</span></label><textarea class="field" id="meetNoteInV101" name="note" rows="2" maxlength="500" placeholder="Что входит в цену, как пройти">${esc(t?.note || '')}</textarea></div>
<button class="btn block" type="submit" data-main-action-v51>${kind === 'change' ? 'Сохранить условия' : d.is_author ? 'Назначить условия' : 'Отправить предложение'}</button></form>`;
  }
  function openForm(kind, id) {
    const d = state.detail;
    if (!d || d.id !== id) return;
    if (!signedIn()) rememberReturn(id);
    if (!requireAuth()) return;
    if (['pay', 'join', 'reserve'].includes(kind)) return d.terms ? openPay(d, kind) : null;
    enterViewV50('meet-form:' + kind + ':' + id, () => open(id));
    if (kind === 'cancel') {
      modal({ title: 'Отменить встречу', body: `<form class="meet-form-v101" data-meet-submit-v101="cancel" data-id="${id}" novalidate><p class="notice small">Все, кто отметил интерес или занял место, получат уведомление об отмене. Внесённые авансы вернутся участникам полностью. Вернуть желание будет нельзя.</p><div class="fieldset"><label class="fieldlabel" for="meetReasonInV101">Причина <span class="muted">(необязательно)</span></label><textarea class="field" id="meetReasonInV101" name="reason" rows="2" maxlength="300" placeholder="Например: поле закрыто на ремонт"></textarea></div><button class="btn block meet-danger-v101" type="submit">Отменить встречу</button><button class="btn ghost block" type="button" data-meet-back-v101="${id}">Не отменять</button></form>` });
      return;
    }
    if (kind === 'rename') {
      const clash = titleDayClash(d);
      modal({ title: 'Название встречи', body: `<form class="meet-form-v101" data-meet-submit-v101="rename" data-id="${id}" novalidate>${clash ? `<p class="notice small">Встреча назначена на ${esc(clash.real)}, а в названии — другой день. Поправьте название, чтобы участники не путались.</p>` : ''}<div class="fieldset"><label class="fieldlabel" for="meetRenameInV101">Название</label><input class="field" id="meetRenameInV101" name="title" required minlength="4" maxlength="120" value="${esc(d.title)}"></div><button class="btn block" type="submit" data-main-action-v51>Сохранить название</button></form>` });
      return;
    }
    modal({ title: kind === 'change' ? 'Изменить условия' : d.is_author ? 'Организую сам' : 'Предложить условия', body: termsForm(kind, d) });
  }
  async function submit(form) {
    const kind = form.dataset.meetSubmitV101, id = form.dataset.id, f = new FormData(form), button = form.querySelector('[type=submit]');
    const value = name => String(f.get(name) || '').trim();
    const fail = (name, text) => { toast(text); form.elements[name]?.focus(); };
    if (kind === 'create') {
      const needed = Number(value('needed'));
      if (value('title').length < 4) return fail('title', 'Напиши, что делаем — хотя бы 4 символа');
      if (value('city').length < 2) return fail('city', 'Укажи город');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value('date')) || value('date') < today() || value('date') > today(365)) return fail('date', 'Выбери дату встречи — не раньше сегодняшнего дня');
      if (!Number.isInteger(needed) || needed < 2 || needed > 200) return fail('needed', 'Сколько людей нужно: от 2 до 200');
      if (value('budget') && !(Number(value('budget')) >= 0)) return fail('budget', 'Проверь бюджет');
      if (state.busy || !requireAuth()) return;
      state.busy = true; button.disabled = true;
      try {
        const d = await rpc('gimi_meet_v101', { p_action: 'create', p_data: { title: value('title'), format: value('format'), city: value('city'), time_hint: dateText(value('date')), needed, budget: value('budget'), description: value('description') } });
        state.busy = false;
        toast('Желание опубликовано');
        if (!isOpen()) navigate('meet');
        state.scope = 'active'; state.format = ''; state.city = '';
        showDetailFromForm(d); load(true);
      } catch (error) { state.busy = false; button.disabled = false; toast(error.message); }
      return;
    }
    if (kind === 'cancel') { await act('cancel', id, { reason: value('reason') }, button); return; }
    if (kind === 'rename') {
      if (value('title').length < 4) return fail('title', 'Название — хотя бы 4 символа');
      await act('rename', id, { title: value('title') }, button); return;
    }
    const starts = new Date(value('starts_at')), dead = new Date(value('confirm_deadline'));
    if (isNaN(starts) || starts <= new Date()) return fail('starts_at', 'Дата и время встречи должны быть в будущем');
    if (value('address').length < 4) return fail('address', 'Укажи адрес');
    if (value('price') === '' || !(Number(value('price')) >= 0)) return fail('price', 'Укажи цену с человека (0 — бесплатно)');
    if (isNaN(dead) || dead <= new Date()) return fail('confirm_deadline', 'Укажи срок сбора группы — в будущем');
    if (dead >= starts) return fail('confirm_deadline', 'Срок сбора должен быть раньше начала встречи');
    const before = state.detail;
    const d = await act(kind === 'change' ? 'change_terms' : 'propose', id, { starts_at: starts.toISOString(), confirm_deadline: dead.toISOString(), address: value('address'), price: Number(value('price')), note: value('note') }, button);
    if (!d) return;
    if (kind === 'change') toast(before?.terms && d.terms.version !== before.terms.version ? 'Условия изменены — оплатившие решат, остаться или вернуть аванс' : 'Условия сохранены');
    else toast(d.is_author ? 'Условия назначены — участники получат уведомление' : 'Предложение отправлено автору');
    if (d.is_author && titleDayClash(d)) toast('Встреча назначена на другой день, чем в названии — обновите название');
  }

  /* ---------- Ссылка на желание ---------- */
  function link(id) { const url = new URL(location.href); url.search = ''; url.hash = ''; url.searchParams.set('meet', id); return url.href; }
  async function share(id) {
    const url = link(id), title = 'Идём вместе — Гими: ' + (state.detail?.title || '');
    try {
      if (navigator.share) await navigator.share({ title, url });
      else if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); toast('Ссылка скопирована'); }
      else prompt('Ссылка на желание', url);
    } catch (error) { if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой'); }
  }
  /* После входа или регистрации возвращаем человека в ту же карточку. Только открываем её: ни отметок, ни записи, ни оплаты. */
  const RETURN_KEY = 'gimi_meet_return_v106';
  function rememberReturn(id) { try { localStorage.setItem(RETURN_KEY, JSON.stringify({ id, at: Date.now() })); } catch {} }
  function takeReturn() {
    try {
      const saved = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null');
      localStorage.removeItem(RETURN_KEY);
      return saved && UUID.test(String(saved.id)) && Date.now() - Number(saved.at) < 30 * 60000 ? saved.id : null;
    } catch { return null; }
  }
  let wasSignedIn = signedIn();
  setInterval(() => {
    const now = signedIn();
    if (now && !wasSignedIn) { const id = takeReturn(); if (id) setTimeout(() => { if (signedIn() && client()) { navigate('meet'); open(id); } }, 700); }
    wasSignedIn = now;
  }, 600);
  async function openLinked() {
    const id = new URLSearchParams(location.search).get('meet');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href); clean.searchParams.delete('meet');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    for (let tries = 0; tries < 40 && !client(); tries += 1) await new Promise(resolve => setTimeout(resolve, 250));
    if (!client()) return;
    navigate('meet'); open(id);
  }

  /* ---------- События ---------- */
  page.addEventListener('click', event => {
    const target = event.target.closest('[data-meet-new-v101],[data-meet-scope-v101],[data-meet-format-v101],[data-meet-reload-v101],[data-meet-card-v101]');
    if (!target) return;
    if (target.matches('[data-meet-new-v101]')) return openCreate();
    if (target.matches('[data-meet-reload-v101]')) return load();
    if (target.matches('[data-meet-scope-v101]')) {
      const scope = target.dataset.meetScopeV101;
      if (scope === 'mine' && !requireAuth()) return;
      state.scope = scope; return load();
    }
    if (target.matches('[data-meet-format-v101]')) { state.format = target.dataset.meetFormatV101; return load(); }
    open(target.dataset.meetCardV101);
  });
  page.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-meet-card-v101]')) { event.preventDefault(); open(event.target.dataset.meetCardV101); }
  });
  citySelect.addEventListener('change', () => { state.city = citySelect.value; load(); });
  const box = document.getElementById('modal');
  box?.addEventListener('click', event => {
    const nextButton = event.target.closest('[data-meet-next-v101],[data-meet-notice-v101]');
    if (nextButton && !nextButton.disabled) return nextButton.dataset.meetNoticeV101 ? openNotice(nextButton.dataset.meetNoticeV101) : nextAct(nextButton.dataset.meetNextV101, nextButton.dataset.id, nextButton);
    const target = event.target.closest('[data-meet-active-v101],[data-meet-act-v101],[data-meet-form-v101],[data-meet-chat-v101],[data-meet-share-v101],[data-meet-back-v101],[data-meet-test-v101],[data-meet-provider-v101]');
    if (!target || target.disabled) return;
    if (target.matches('[data-meet-active-v101]')) { closeModal(); state.scope = 'active'; state.format = ''; state.city = ''; navigate('meet'); return load(); }
    if (target.dataset.meetTestV101) return testProvider(target.dataset.meetTestV101, target.dataset.payment, target);
    if (target.dataset.meetProviderV101) return state.detail?.id === target.dataset.meetProviderV101 ? openProvider(state.detail) : null;
    if (target.dataset.meetBackV101) return open(target.dataset.meetBackV101);
    if (target.dataset.meetShareV101) return share(target.dataset.meetShareV101);
    if (target.dataset.meetChatV101) { if (typeof startDirectSellerV237 === 'function') startDirectSellerV237(target.dataset.meetChatV101); return; }
    if (target.dataset.meetFormV101) return openForm(target.dataset.meetFormV101, target.dataset.id);
    if (target.dataset.ask && !confirm(target.dataset.ask)) return;
    const sheet = target.closest('[data-meet-pay-v101]'), extra = target.dataset.proposal ? { proposal_id: target.dataset.proposal } : {};
    if (sheet && ['pay_start', 'reserve'].includes(target.dataset.meetActV101)) {
      /* Оба подтверждения обязательны; сервер проверяет их ещё раз и сохраняет версию правил и время. */
      if (!sheet.querySelector('input[name=adult]')?.checked) return toast('Отметьте, что вам исполнилось 18 лет');
      if (!sheet.querySelector('input[name=rules]')?.checked) return toast('Отметьте, что принимаете правила участия');
      Object.assign(extra, { adult: true, rules: true, rules_version: state.detail?.rules_version || '' });
    }
    act(target.dataset.meetActV101, target.dataset.id, extra, target);
  });
  box?.addEventListener('submit', event => {
    const form = event.target.closest('[data-meet-submit-v101]');
    if (!form) return;
    event.preventDefault(); submit(form);
  });
  box?.addEventListener('change', event => {
    if (!event.target.matches('.meet-form-v101 input[name=format]')) return;
    const title = event.target.form.elements.title;
    if (title) title.placeholder = format(event.target.value)[2];
  });

  /* ---------- Открытие раздела, обновление счётчиков ---------- */
  function sync() { if (isOpen()) { paintFilters(); load(state.loaded); } }
  const navigateBase = navigate;
  navigate = function () { const was = isOpen(); const result = navigateBase.apply(this, arguments); if (isOpen() && !was) { window.scrollTo(0, 0); sync(); } return result; };
  if (typeof refreshAll === 'function') {
    const refreshBase = refreshAll;
    refreshAll = async function () { const result = await refreshBase.apply(this, arguments); if (isOpen()) load(true); return result; };
  }
  state.timer = setInterval(() => {
    if (document.hidden || state.busy) return;
    if (state.detail && detailShown(state.detail.id)) refreshDetail();
    else if (isOpen() && !$('overlay')?.classList.contains('show')) load(true);
  }, 20000);

  /* ---------- Входы в раздел: плитка на главной, «Все разделы», переключатель каталога ---------- */
  const paths = document.querySelector('.home-paths-v32');
  if (paths && !paths.querySelector('[data-meet-entry-v101]')) {
    const tile = document.createElement('button');
    tile.type = 'button'; tile.className = 'home-path-v32 meet-entry-v101'; tile.dataset.meetEntryV101 = ''; tile.dataset.lineV56 = 'meet';
    tile.innerHTML = `<span class="home-line-v56 line-icon-v56">${icon('other')}</span><strong>Идём вместе</strong><small>Футбол, книжный клуб, кино</small>`;
    tile.onclick = () => navigate('meet');
    paths.append(tile);
  }
  if (typeof sectionsV40 !== 'undefined' && Array.isArray(sectionsV40) && !sectionsV40.some(item => item[0] === 'meet')) {
    const at = sectionsV40.findIndex(item => item[0] === 'crowd');
    sectionsV40.splice(at < 0 ? sectionsV40.length : at + 1, 0, ['meet', '', 'Идём вместе']);
  }
  for (const bar of document.querySelectorAll('.extra-sections-v40')) {
    if (bar.querySelector('[data-meet-entry-v101]')) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'btn ghost'; button.dataset.meetEntryV101 = ''; button.textContent = 'Идём вместе';
    button.onclick = () => navigate('meet');
    (bar.querySelector('.mini-link') || bar.lastChild).before(button);
  }

  /* Каталог: рядом с «Желания» и «Вместе» — третья кнопка, ведёт в раздел «Идём вместе». */
  if (typeof prepareCatalogKindsV60 === 'function') {
    const baseKinds = prepareCatalogKindsV60;
    prepareCatalogKindsV60 = function () {
      const result = baseKinds.apply(this, arguments), bar = $('catalogKindsV60');
      if (bar) {
        let button = bar.querySelector('[data-meet-kind-v101]');
        if (!button) {
          button = document.createElement('button');
          button.type = 'button'; button.dataset.meetKindV101 = ''; button.textContent = 'Идём вместе';
          button.setAttribute('aria-label', 'Идём вместе — собрать компанию на встречу');
          button.addEventListener('click', () => navigate('meet'));
          bar.append(button);
        }
        button.setAttribute('aria-pressed', 'false');
      }
      return result;
    };
  }
  window.gimiMeetV101 = { open, openCreate, reload: () => load() };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinked); else openLinked();
})();

;
/* same-v108.js */
/* Гими 108 — «Хочу такое же» для обычных желаний покупателей.
   Кнопка открывает обычную форму нового желания с категорией и нейтральным названием.
   Описание, фото, контакты, адрес, город, бюджет и данные автора не копируются. Публикует человек сам. */
(() => {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const KEY = 'gimi_same_return_v108';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const safe = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  function cityWhere(city) {
    const name = String(city || '').trim();
    if (/^[А-ЯЁ][а-яё]+(-[А-ЯЁ][а-яё]+)*$/.test(name)) {
      if (/[бвгджзклмнпрстфхцчшщ]$/.test(name)) return 'в ' + name + 'е';
      if (/[^аеёиоуыэюяй]а$/.test(name)) return 'в ' + name.slice(0, -1) + 'е';
    }
    return name ? 'в городе ' + name : '';
  }

  /* Нейтральное название: без «ищу/куплю», города, бюджета и хвостов. Если есть намёк на личные данные — пусто. */
  const PERSONAL = /@|https?:|www\.|t\.me|\d[\d\s()+-]{8,}\d|(^|\s)(ул\.|улиц|просп|пр-т|переул|пер\.|шоссе|дом\s*\d|д\.\s*\d|кв\.|квартир|подъезд|этаж|телеграм|telegram|whatsapp|ватсап|вайбер|viber|звонит|пишите|напишите|тел\.|телефон\s*\d|меня зовут|зовут\s)/i;
  const LEAD = /^(срочно[\s!,.:—-]*|очень\s+|ищу|ищем|куплю|купим|хочу\s+купить|хочу\s+заказать|хочу\s+найти|хочу|хотим|нужен|нужна|нужно|нужны|требуется|требуются|возьму|приму\s+в\s+дар|приму|закажу|подыскиваю|подбираю|интересует|необходим[аоы]?|найду|найти|купить|заказать)\s+/i;
  function neutralTitle(row) {
    let t = String(row?.title || '').replace(/\s+/g, ' ').trim();
    if (!t || PERSONAL.test(t)) return '';
    for (let i = 0; i < 3; i += 1) t = t.replace(LEAD, '');
    const city = String(row?.city || '').trim().split(/[\s-]/)[0] || '';
    const stem = city.length > 3 ? city.slice(0, Math.min(5, city.length - 1)).replace(/[.*+?^${}()|[\]\\]/g, '') : '';
    const tails = [
      /\s+(до|за|от|около|примерно|не\s+дороже|в\s+пределах|бюджет)\s+\d.*$/i,
      /\s+\d[\d\s.,]*\s*(₽|руб|р\.|р$|тыс|т\.\s*р|к$).*$/i,
      /\s+(в|во)\s+(г\.|городе)(\s.*)?$/i,
      /\s*[,(;:—–|].*$/,
      /\s+(срочно|недорого|дёшево|дешево|б\/у|бу|с\s+доставкой|доставка|самовывоз|сегодня|завтра|на\s+завтра|к\s+\d.*|для\s+(себя|меня|нас|мамы|папы|жены|мужа|сына|дочки|дочери|реб[её]нка|друга|подруги|бабушки|дедушки))(\s.*)?$/i
    ];
    if (stem) tails.unshift(new RegExp('\\s+(в|во|из|по|для)\\s+' + stem + '[а-яё-]*(\\s.*)?$', 'i'), new RegExp('\\s+' + stem + '[а-яё-]*$', 'i'));
    for (let i = 0; i < 3; i += 1) for (const tail of tails) t = t.replace(tail, '');
    t = t.replace(/[.!?…\s]+$/, '').trim();
    if (t.length < 4 || t.length > 60 || t.split(' ').length > 6 || /\d{4,}/.test(t) || PERSONAL.test(t)) return '';
    return /^[а-яё]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;
  }

  const isOther = row => row && row.buyer_id !== (signedIn() ? user.id : null) && row.status === 'open' && !row.is_hidden && !row.expired_at
    && (typeof requestIsCurrent !== 'function' || requestIsCurrent(row));
  function remember(ctx) { try { localStorage.setItem(KEY, JSON.stringify({ ...ctx, at: Date.now() })); } catch {} }
  function take() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); localStorage.removeItem(KEY);
      return saved && UUID.test(String(saved.source)) && Date.now() - Number(saved.at) < 30 * 60000 ? saved : null;
    } catch { return null; }
  }

  /* Открыть обычную форму нового желания. Ничего не публикуется, пока человек сам не нажмёт «Опубликовать». */
  function openDraft(ctx) {
    if (!signedIn() || typeof openRequestEditor !== 'function') return;
    if (typeof requestEditorState !== 'undefined' && requestEditorState?.busy) return toast('Дождись сохранения');
    const title = String(ctx.title || '').slice(0, 60);
    openRequestEditor(null, { title, category: ctx.category || '' });
    const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null, form = document.getElementById('modal')?.querySelector('form');
    if (!state || !form) return;
    state.sameSourceV108 = ctx.source;
    const note = document.createElement('p');
    note.className = 'notice small same-note-v108'; note.dataset.sameNoteV108 = '';
    note.textContent = 'Это ваш отдельный запрос: свои предложения и свой чат. Из чужой карточки взяты только категория' + (title ? ' и название' : '') + ' — описание, фото и контакты не копируются. Город и бюджет укажите сами.';
    form.prepend(note);
    const field = form.elements.title;
    if (field && !title) {
      field.value = '';
      const hint = document.createElement('span');
      hint.className = 'small muted same-hint-v108'; hint.dataset.sameHintV108 = '';
      hint.textContent = 'Название не подставили, чтобы не перенести чужие личные данные. Напишите своими словами, что вы ищете.';
      field.insertAdjacentElement('afterend', hint);
      setTimeout(() => field.focus(), 60);
    }
  }
  function start(id) {
    const row = (typeof requests !== 'undefined' && Array.isArray(requests) ? requests : []).find(item => item.id === id);
    if (!isOther(row)) return toast('Это желание уже недоступно');
    const ctx = { source: id, title: neutralTitle(row), category: row.category || '' };
    if (!signedIn()) { remember(ctx); if (typeof requireAuth === 'function') requireAuth(); return; }
    openDraft(ctx);
  }

  /* Кнопка в карточке чужого открытого желания. */
  function addButton(id) {
    const box = document.getElementById('modal'), row = (typeof requests !== 'undefined' ? requests : []).find(item => item.id === id);
    if (!box || !isOther(row) || box.querySelector('[data-same-box-v108]')) return;
    const wrap = document.createElement('div');
    wrap.className = 'same-box-v108'; wrap.dataset.sameBoxV108 = id;
    wrap.innerHTML = `<button type="button" class="btn ghost block" data-same-v108="${safe(id)}">Хочу такое же</button><p class="small muted">Создадим ваш отдельный запрос: откроется форма, вы сами укажете город и бюджет и опубликуете.</p><p class="small same-count-v108" data-same-count-v108 hidden></p>`;
    const anchor = box.querySelector('.request-price-v49');
    const body = anchor?.parentElement || box.querySelector('.modal-body') || box;
    const last = [...body.children].reverse().find(node => !node.matches('.support-v61, [data-support-v61]'));
    (last || body.lastElementChild)?.insertAdjacentElement('afterend', wrap);
    if (!wrap.isConnected) body.append(wrap);
    void fillCounts();
  }
  if (typeof showRequest === 'function') {
    const base = showRequest;
    showRequest = function (id) {
      const result = base.apply(this, arguments);
      try { addButton(id); } catch {}
      /* Экран желания перестраивается чуть позже: ставим кнопку перед «Ещё действия», где раньше была «Хочу то же». */
      for (const delay of [260, 700]) setTimeout(() => { try { addButton(id); const box = document.querySelector('#modal [data-same-box-v108]'), more = document.querySelector('#modal .more-v72'); if (box && more && box.nextElementSibling !== more) more.before(box); } catch {} }, delay);
      return result;
    };
  }

  /* После публикации — связать новое желание с исходной карточкой. Сама публикация идёт прежним путём. */
  function linkAfter(base) {
    return async function () {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
      const source = state?.sameSourceV108, wasNew = !!state && !state.editing;
      const result = await base.apply(this, arguments);
      if (source && wasNew && state.editing && !state.sameLinkedV108 && typeof db !== 'undefined' && db) {
        state.sameLinkedV108 = true;
        try { await db.rpc('gimi_same_link_v108', { p_request: state.id, p_source: source }); } catch {}
        cache.clear(); void fillCounts();
      }
      return result;
    };
  }
  /* Публикация идёт через предпросмотр («Подтвердить и опубликовать») либо напрямую из формы. */
  if (typeof confirmWishV42 === 'function') confirmWishV42 = linkAfter(confirmWishV42);
  if (typeof createRequest === 'function') createRequest = linkAfter(createRequest);

  /* Если человек восстановил свой старый черновик поверх подставленного — это уже не «такое же», связь не ставим. */
  if (typeof restoreLocalDraftV52 === 'function') {
    const baseRestore = restoreLocalDraftV52;
    restoreLocalDraftV52 = function (binding, kind) {
      if (kind === 'wish' && binding?.state?.sameSourceV108) { delete binding.state.sameSourceV108; binding.form?.querySelectorAll('[data-same-note-v108],[data-same-hint-v108]').forEach(node => node.remove()); }
      return baseRestore.apply(this, arguments);
    };
  }

  /* Пометка для продавцов: «3 покупателя ищут похожее в Екатеринбурге». */
  const cache = new Map();
  let timer = 0, loading = false;
  const label = (n, city) => `${n} ${plural(n, 'покупатель ищет', 'покупателя ищут', 'покупателей ищут')} похожее ${cityWhere(city)}`.trim();
  const shows = info => info && (info.derived ? info.n >= 2 : info.n >= 1);
  async function fillCounts() {
    if (loading || typeof db === 'undefined' || !db) return;
    const cards = [...document.querySelectorAll('[data-s-wish-v100]')], box = document.querySelector('#modal [data-same-box-v108]');
    const ids = [...new Set([...cards.map(node => node.dataset.sWishV100), box?.dataset.sameBoxV108].filter(id => UUID.test(String(id))))];
    const need = ids.filter(id => !cache.has(id)).slice(0, 60);
    if (need.length) {
      loading = true;
      try {
        const { data, error } = await db.rpc('gimi_same_counts_v108', { p_ids: need });
        if (!error) { const stamp = Date.now(); for (const id of need) cache.set(id, { info: data?.[id] || null, at: stamp }); }
      } catch {} finally { loading = false; }
    }
    const all = typeof requests !== 'undefined' && Array.isArray(requests) ? requests : [];
    for (const node of document.querySelectorAll('[data-s-wish-v100]')) {
      const id = node.dataset.sWishV100, info = cache.get(id)?.info, row = all.find(item => item.id === id), old = node.querySelector('[data-same-badge-v108]');
      if (!shows(info) || !row) { old?.remove(); continue; }
      const text = label(info.n, row.city);
      if (old) { if (old.textContent !== text) old.textContent = text; continue; }
      const badge = document.createElement('span');
      badge.className = 'same-badge-v108'; badge.dataset.sameBadgeV108 = ''; badge.textContent = text;
      badge.title = 'Отдельные активные запросы, созданные кнопкой «Хочу такое же» с одной карточки. Это не оценка спроса по всему городу.';
      (node.querySelector('.s-card-foot-v100') || node).append(badge);
    }
    const line = document.querySelector('#modal [data-same-count-v108]');
    if (line) {
      const id = line.closest('[data-same-box-v108]').dataset.sameBoxV108, info = cache.get(id)?.info, row = all.find(item => item.id === id);
      line.hidden = !(shows(info) && row);
      if (!line.hidden) line.textContent = label(info.n, row.city) + ' — считаем только отдельные запросы, созданные этой кнопкой с одной карточки.';
    }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { for (const [id, item] of cache) if (Date.now() - item.at > 60000) cache.delete(id); void fillCounts(); }, 250); };
  const sellersPage = document.querySelector('[data-s-list-v100]');
  if (sellersPage) new MutationObserver(records => { if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && n.matches?.('[data-s-wish-v100]')))) schedule(); }).observe(sellersPage, { childList: true });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-same-v108]');
    if (button && !button.disabled) start(button.dataset.sameV108);
  });

  /* Гость вошёл или зарегистрировался: возвращаем в его черновик. Ничего не публикуем. */
  let was = signedIn();
  setInterval(() => {
    const now = signedIn();
    if (now && !was) { const ctx = take(); if (ctx) setTimeout(() => { if (signedIn()) openDraft(ctx); }, 400); }
    was = now;
  }, 600);

  window.gimiSameV108 = { neutralTitle, refresh: () => { cache.clear(); return fillCounts(); } };
})();

;
/* first-wish-v113.js */
/* Гими 113 — первое желание гостя переживает вход и регистрацию.
   Текст и выбранные поля лежат только в этом браузере (localStorage): не в адресе, не в журналах, не на сервере.
   После входа открывается обычная форма нового желания; публикует человек сам. */
(() => {
  'use strict';
  const KEY = 'gimi_first_wish_v113', TTL = 24 * 3600 * 1000, SAME_KEY = 'gimi_same_return_v108';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const heroInput = () => document.getElementById('wishInputV64');

  function read() {
    try {
      const draft = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!draft) return null;
      const age = Date.now() - Number(draft.at);
      if (typeof draft.title !== 'string' || !(age >= -60000 && age < TTL)) { localStorage.removeItem(KEY); return null; }
      return draft;
    } catch { return null; }
  }
  function write(draft) { try { localStorage.setItem(KEY, JSON.stringify(draft)); return true; } catch { return false; } }
  function drop() { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } }
  function fromPrefill(prefill) {
    const budget = Number(prefill?.budget);
    const draft = {
      title: clean(prefill?.title, 120),
      category: typeof isKnownCategory === 'function' && isKnownCategory(prefill?.category) ? String(prefill.category) : '',
      city: clean(prefill?.city, 80),
      budget: Number.isFinite(budget) && budget > 0 && budget <= 1e9 ? Math.round(budget) : 0
    };
    return draft.title || draft.category || draft.city || draft.budget ? draft : null;
  }
  const preview = title => { const text = clean(title, 120); return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text; };
  async function emailMark(email) {
    try {
      const bytes = new TextEncoder().encode('gimi113:' + String(email || '').trim().toLowerCase());
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { return ''; }
  }

  /* ---------- Экран входа объясняет, зачем он открылся ---------- */
  function paintLead() {
    const draft = signedIn() ? null : read();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (!draft || !lead || lead.dataset.firstWishV113) return;
    lead.dataset.firstWishV113 = '1';
    lead.textContent = draft.title ? 'Войди, чтобы опубликовать желание “' + preview(draft.title) + '”' : 'Войди, чтобы опубликовать желание';
    const note = document.createElement('p');
    note.className = 'auth-draft-v113';
    note.textContent = 'Черновик сохранён в этом браузере. После входа откроем его — публикуешь ты сам.';
    lead.after(note);
  }
  const openAuthBase = openAuth;
  openAuth = function () { const result = openAuthBase.apply(this, arguments); paintLead(); return result; };

  /* Гость открывает форму желания: запоминаем введённое и показываем вход. */
  const openEditorBase = openRequestEditor;
  let restoring = false, blocked = '';
  openRequestEditor = function (id = null, prefill = {}) {
    if (!signedIn() && !id) {
      const draft = fromPrefill(prefill);
      if (draft) write({ ...draft, at: Date.now(), wait: '' });
    } else if (signedIn() && !id && !restoring) {
      /* Прежний механизм главной открывает форму только с текстом и раньше, чем загрузится профиль.
         Пока черновик ждёт восстановления, форму с этим же текстом открывает только restore(). */
      const draft = read();
      if (draft && draft.title && clean(prefill?.title, 120) === draft.title) { restore(user.id); return; }
      /* Текст, который ждал другой аккаунт, этому пользователю не подставляем. */
      if (blocked && clean(prefill?.title, 120) === blocked) { blocked = ''; return; }
    }
    return openEditorBase.apply(this, arguments);
  };

  /* Строка желания на главной: правка обновляет черновик, очистка удаляет его; после обновления страницы текст на месте. */
  function bindHero() {
    const input = heroInput();
    if (!input || input.dataset.firstWishV113) return;
    input.dataset.firstWishV113 = '1';
    input.addEventListener('input', () => {
      if (signedIn()) return;
      const draft = read();
      if (!draft) return;
      const text = clean(input.value, 120);
      if (!text && !draft.category && !draft.city && !draft.budget) drop();
      else write({ ...draft, title: text, at: Date.now() });
    });
    const draft = read();
    if (draft?.title && !input.value) input.value = draft.title;
  }

  /* ---------- Регистрация с подтверждением почты ---------- */
  const authSubmitBase = authSubmit;
  authSubmit = async function (event) {
    const signup = event?.submitter?.value === 'signup';
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    const result = await authSubmitBase.apply(this, arguments);
    if (signedIn()) actedHere = true; /* вход выполнен в этой вкладке */
    const draft = read();
    /* Окно закрылось, но входа нет: Supabase ждёт подтверждения почты. */
    if (signup && draft && !signedIn() && !overlayOpen()) {
      write({ ...draft, wait: await emailMark(email), at: Date.now() });
      const safe = typeof esc === 'function' ? esc : (s => String(s).replace(/[&<>"']/g, ''));
      modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Черновик желания${draft.title ? ' “' + safe(preview(draft.title)) + '”' : ''} сохранён в этом браузере. Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — черновик откроется сам, а публиковать его будешь ты.</p>
<p class="small muted">На другом устройстве или в другом браузере черновика не будет: там желание нужно ввести заново.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  /* ---------- После входа возвращаем человека в черновик ---------- */
  /* v116: после подтверждения почты вход «видят» все открытые вкладки сайта. Черновик открывает та, где человек вошёл
     (вкладка из письма или вкладка с формой входа); остальные ждут несколько секунд и не перехватывают его. */
  let actedHere = /[#&]access_token=/.test(location.hash);
  let lastUser = null, timer = 0;
  async function restore(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const draft = read();
    if (!draft) return;
    if ((!actedHere && tries < 8) || document.visibilityState === 'hidden') { timer = setTimeout(() => restore(expected, tries + 1), 500); return; }
    if (draft.wait && draft.wait !== await emailMark(user.email)) { blocked = draft.title; drop(); return; } /* черновик ждал другой аккаунт */
    if (!signedIn() || user.id !== expected) return;
    let sameWaiting = false;
    try { sameWaiting = !!localStorage.getItem(SAME_KEY); } catch { /* хранилище недоступно */ }
    /* Ждём профиль (из него форма берёт город), но не дольше нескольких секунд. */
    const profileReady = typeof profile !== 'undefined' && profile && profile.id === expected;
    if (overlayOpen() || sameWaiting || (!profileReady && tries < 12) || typeof requestEditorState !== 'undefined' && requestEditorState?.busy) {
      if (tries < 1200) timer = setTimeout(() => restore(expected, tries + 1), 500);
      return;
    }
    const prefill = { title: draft.title };
    if (draft.category) prefill.category = draft.category;
    if (draft.city) prefill.city = draft.city;
    if (draft.budget) prefill.budget = draft.budget;
    restoring = true;
    try { openRequestEditor(null, prefill); } finally { restoring = false; }
    const field = document.querySelector('#modal form input[name=title]');
    if (!field) { if (tries < 1200) timer = setTimeout(() => restore(expected, tries + 1), 500); return; }
    drop(); /* дальше черновик живёт в форме этого аккаунта */
    const input = heroInput();
    if (input && clean(input.value, 120) === draft.title) input.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof toast === 'function') toast('Черновик восстановлен. Проверь его и опубликуй, когда будешь готов');
  }
  setInterval(() => {
    bindHero();
    const id = signedIn() ? user.id : null;
    if (id === lastUser) return;
    lastUser = id;
    clearTimeout(timer);
    if (id) restore(id);
    else { const input = heroInput(), draft = read(); if (input && draft?.title && !input.value) input.value = draft.title; }
  }, 300);
  bindHero();
})();

;
/* phone-auth-v114.js */
/* Гими 114 — вход и регистрация по номеру телефона с одноразовым SMS-кодом.
   Код создаёт, проверяет и гасит Supabase Auth (signInWithOtp / verifyOtp); браузер кода не знает.
   Пока в config.js нет phoneAuth: true, кнопка «Получить код» неактивна и запросов на сервер нет.
   Номер и код не пишутся в адрес, журнал и аналитику. */
(() => {
  'use strict';
  const config = () => window.HOCHU_CONFIG || {};
  const enabled = () => config().phoneAuth === true;
  const seconds = (key, fallback) => { const n = Number(config()[key]); return Number.isFinite(n) && n >= 1 && n <= 3600 ? Math.round(n) : fallback; };
  const CONSENT_KEY = 'gimi-consent-v73';
  const state = { step: 'phone', phone: '', sentAt: 0, busy: false, tick: 0 };

  /* +7 и десять цифр мобильного номера. Сервер проверяет формат ещё раз. */
  function digits(value) {
    const text = String(value || '').trim();
    let d = text.replace(/\D/g, '');
    if (text.startsWith('+') && d[0] === '7') d = d.slice(1);
    /* Мобильный номер начинается с 9: лишняя 8 или 7 в начале — это привычный код страны. */
    if (d[0] === '8' || d[0] === '7') d = d.slice(1);
    return d.slice(0, 10);
  }
  function pretty(d) {
    let out = '+7';
    if (d.length) out += ' ' + d.slice(0, 3);
    if (d.length > 3) out += ' ' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 8);
    if (d.length > 8) out += '-' + d.slice(8, 10);
    return d.length ? out : '+7 ';
  }
  const valid = d => /^9\d{9}$/.test(d);
  const masked = phone => '+7 ••• •••-' + phone.slice(-4, -2) + '-' + phone.slice(-2);
  const clock = left => Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');

  function message(error, stage) {
    const code = String(error?.code || error?.error_code || ''), status = Number(error?.status) || 0, text = String(error?.message || '');
    if (code === 'phone_provider_disabled' || /phone.*(disabled|not enabled)|unsupported phone provider/i.test(text)) return 'Вход по телефону пока не подключён. Войди по почте.';
    if (status === 429 || /rate_limit/.test(code) || /rate limit|too many|security purposes/i.test(text)) return stage === 'verify' ? 'Слишком много попыток. Подожди минуту и запроси новый код.' : 'Слишком часто. Подожди минуту и попробуй снова.';
    if (stage === 'verify') {
      if (code === 'otp_expired' || status === 401 || status === 403 || /expired|invalid/i.test(text)) {
        return Date.now() - state.sentAt > seconds('phoneOtpSeconds', 300) * 1000 ? 'Код устарел. Запроси новый.' : 'Неверный код. Проверь SMS и попробуй ещё раз. Если код не подходит — запроси новый.';
      }
      return 'Не удалось проверить код. Попробуй ещё раз.';
    }
    if (code === 'validation_failed' || /invalid phone|phone number/i.test(text)) return 'Проверь номер: нужен мобильный номер России, 10 цифр после +7.';
    if (code === 'signup_disabled') return 'Регистрация временно закрыта. Попробуй позже.';
    return 'Не удалось отправить SMS. Попробуй позже или войди по почте.';
  }

  const pane = () => document.querySelector('#modal [data-phone-pane-v114]');
  const part = name => pane()?.querySelector(`[data-phone-${name}-v114]`);
  function fail(text) {
    for (const box of pane()?.querySelectorAll('.phone-error-v114') || []) { box.textContent = text || ''; box.hidden = !text; }
  }
  function busy(on, button, label) {
    state.busy = on;
    if (!button) return;
    if (on) { button.dataset.labelV114 = button.textContent; button.textContent = label; button.disabled = true; }
    else { button.textContent = button.dataset.labelV114 || button.textContent; button.disabled = button.hasAttribute('data-phone-send-v114') && !enabled(); }
  }
  function show(step) {
    state.step = step;
    const root = pane();
    if (!root) return;
    for (const box of root.querySelectorAll('[data-phone-step-v114]')) box.hidden = box.dataset.phoneStepV114 !== step;
    fail('');
    if (step === 'code') {
      part('shown').textContent = masked(state.phone);
      const input = root.querySelector('#authCodeV114');
      input.value = '';
      setTimeout(() => input.focus(), 60);
      countdown();
    } else clearInterval(state.tick);
  }
  function countdown() {
    clearInterval(state.tick);
    const paint = () => {
      const button = part('resend');
      if (!button) return clearInterval(state.tick);
      const left = Math.ceil(seconds('phoneResendSeconds', 60) - (Date.now() - state.sentAt) / 1000);
      button.disabled = left > 0 || state.busy;
      button.textContent = left > 0 ? 'Отправить код ещё раз через ' + clock(left) : 'Отправить код ещё раз';
      if (left <= 0) clearInterval(state.tick);
    };
    paint();
    state.tick = setInterval(paint, 500);
  }

  async function send(button) {
    if (!enabled() || state.busy || typeof db === 'undefined' || !db) return;
    const root = pane(), input = root.querySelector('#authPhoneV114'), d = digits(input.value);
    if (state.step === 'phone') {
      if (!valid(d)) { fail('Проверь номер: нужен мобильный номер России, 10 цифр после +7.'); input.focus(); return; }
      const missing = [root.querySelector('[name=phone_consent_terms]'), root.querySelector('[name=phone_consent]')].find(field => field && !field.checked);
      if (missing) { fail(missing.name === 'phone_consent' ? 'Отметь согласие на обработку персональных данных.' : 'Прими соглашение и правила площадки.'); missing.focus(); return; }
      state.phone = '+7' + d;
    }
    fail('');
    busy(true, button, 'Отправляем…');
    try {
      const { error } = await db.auth.signInWithOtp({ phone: state.phone, options: { channel: 'sms', shouldCreateUser: true } });
      if (error) throw error;
      try { localStorage.setItem(CONSENT_KEY, '1'); } catch { /* хранилище недоступно */ }
      state.sentAt = Date.now();
      busy(false, button);
      show('code');
    } catch (error) {
      busy(false, button);
      if (state.step === 'code') countdown();
      fail(message(error, 'send'));
    }
  }
  async function verify(button) {
    if (!enabled() || state.busy || typeof db === 'undefined' || !db) return;
    const input = pane().querySelector('#authCodeV114'), token = input.value.replace(/\D/g, '');
    if (token.length < 4) { fail('Введи код из SMS.'); input.focus(); return; }
    fail('');
    busy(true, button, 'Проверяем…');
    try {
      const { data, error } = await db.auth.verifyOtp({ phone: state.phone, token, type: 'sms' });
      if (error) throw error;
      if (!data?.session) throw Object.assign(Error('no session'), { status: 401 });
      busy(false, button);
      clearInterval(state.tick);
      state.step = 'phone'; state.phone = ''; state.sentAt = 0;
      closeModal();
      toast('Вход в Гими выполнен');
      await refreshAll();
    } catch (error) {
      busy(false, button);
      countdown();
      fail(message(error, 'verify'));
      input.select();
    }
  }

  /* ---------- Вкладка в существующем окне входа ---------- */
  function mount(attempt = 0) {
    const form = document.querySelector('#modal form.auth-form-v65');
    if (!form) return;
    const tabs = form.querySelector('.auth-tabs-v77');
    if (!tabs) { if (attempt < 40) requestAnimationFrame(() => mount(attempt + 1)); return; }
    if (tabs.querySelector('[data-auth-tab-v114]')) return;
    const tab = document.createElement('button');
    tab.type = 'button'; tab.setAttribute('role', 'tab'); tab.dataset.authTabV114 = 'phone'; tab.setAttribute('aria-selected', 'false'); tab.textContent = 'По телефону';
    tabs.append(tab);
    tabs.classList.add('auth-tabs-v114');
    let agreed = false;
    try { agreed = localStorage.getItem(CONSENT_KEY) === '1'; } catch { /* хранилище недоступно */ }
    const on = enabled(), checked = agreed ? ' checked' : '';
    const box = document.createElement('div');
    box.className = 'phone-pane-v114'; box.dataset.phonePaneV114 = ''; box.hidden = true;
    box.innerHTML = `<div data-phone-step-v114="phone">
<div class="fieldset"><label class="fieldlabel" for="authPhoneV114">Номер телефона</label><input class="field" id="authPhoneV114" type="tel" inputmode="tel" autocomplete="tel" maxlength="18" value="+7 " placeholder="+7 999 123-45-67"></div>
<label class="auth-consent-v65"><input type="checkbox" name="phone_consent_terms"${checked}><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>
<label class="auth-consent-v65"><input type="checkbox" name="phone_consent"${checked}><span>Даю <a href="./consent.html" target="_blank" rel="noopener">согласие на обработку персональных данных</a> и ознакомлен с <a href="./privacy.html" target="_blank" rel="noopener">политикой их обработки</a></span></label>
<p class="phone-error-v114" role="alert" hidden></p>
<button class="btn block primary-v56" type="button" data-phone-send-v114${on ? '' : ' disabled aria-describedby="phoneOffV114"'}>Получить код</button>
${on ? '<p class="phone-hint-v114">Пришлём SMS с кодом. Номер виден только тебе — в профиле его нет.</p>' : '<p class="phone-off-v114" id="phoneOffV114">Отправка SMS пока не подключена</p><p class="phone-hint-v114">Пока войди по почте — вкладки «Вход» и «Регистрация».</p>'}
</div>
<div data-phone-step-v114="code" hidden>
<p class="phone-sent-v114">Код отправлен на <strong data-phone-shown-v114></strong></p>
<div class="fieldset"><label class="fieldlabel" for="authCodeV114">Код из SMS</label><input class="field phone-code-v114" id="authCodeV114" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="••••••"></div>
<p class="phone-error-v114" role="alert" hidden></p>
<button class="btn block primary-v56" type="button" data-phone-verify-v114>Войти</button>
<div class="phone-more-v114"><button class="mini-link" type="button" data-phone-resend-v114 disabled>Отправить код ещё раз</button><button class="mini-link" type="button" data-phone-change-v114>Изменить номер</button></div>
</div>`;
    tabs.after(box);
    const forgot = document.querySelector('#modal .auth-forgot-v65');
    const select = active => {
      form.dataset.phoneV114 = active ? 'on' : 'off';
      box.hidden = !active;
      tab.setAttribute('aria-selected', String(active));
      if (forgot) forgot.style.display = active ? 'none' : '';
      if (!active) return;
      for (const other of tabs.querySelectorAll('[data-auth-tab-v77]')) other.setAttribute('aria-selected', 'false');
      const heading = document.querySelector('#modal .modalhead h2');
      if (heading && /Гими$/.test(heading.textContent)) heading.textContent = 'Вход в Гими';
      /* Код уже отправлен и ещё действует — возвращаем на ввод кода. */
      const alive = state.phone && state.sentAt && Date.now() - state.sentAt < seconds('phoneOtpSeconds', 300) * 1000;
      show(alive && enabled() ? 'code' : 'phone');
      if (!alive) setTimeout(() => { const input = box.querySelector('#authPhoneV114'); input.focus(); input.setSelectionRange(input.value.length, input.value.length); }, 60);
    };
    tabs.addEventListener('click', event => {
      if (event.target.closest('[data-auth-tab-v114]')) select(true);
      else if (event.target.closest('[data-auth-tab-v77]')) select(false);
    });
    const phone = box.querySelector('#authPhoneV114');
    phone.addEventListener('input', () => { phone.value = pretty(digits(phone.value)); fail(''); });
    box.querySelector('#authCodeV114').addEventListener('input', event => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 8); fail(''); });
    box.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.target.tagName !== 'INPUT' || event.target.type === 'checkbox') return;
      event.preventDefault(); /* иначе Enter отправит форму входа по почте */
      if (state.step === 'code') verify(part('verify')); else send(part('send'));
    });
    box.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.hasAttribute('data-phone-send-v114')) send(target);
      else if (target.hasAttribute('data-phone-verify-v114')) verify(target);
      else if (target.hasAttribute('data-phone-resend-v114')) send(target);
      else if (target.hasAttribute('data-phone-change-v114')) { state.sentAt = 0; show('phone'); phone.focus(); }
    });
  }
  const openAuthBase = openAuth;
  openAuth = function () { const result = openAuthBase.apply(this, arguments); mount(); return result; };
})();

;
/* offer-return-v115.js */
/* Гими 115 — продавец, пришедший по ссылке на желание, после входа возвращается в ту же карточку.
   Запоминается только идентификатор желания (в этом браузере, не в адресе). Предложение отправляет человек сам. */
(() => {
  'use strict';
  const KEY = 'gimi_offer_return_v115', TTL = 2 * 3600 * 1000, WAIT_TTL = 24 * 3600 * 1000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const safe = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const preview = title => { const text = String(title || '').replace(/\s+/g, ' ').trim(); return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text; };
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!saved) return null;
      const age = Date.now() - Number(saved.at);
      if (!UUID.test(String(saved.id)) || !(age >= -60000 && age < (saved.wait ? WAIT_TTL : TTL))) { localStorage.removeItem(KEY); return null; }
      return saved;
    } catch { return null; }
  }
  function write(saved) { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* хранилище недоступно */ } }
  function drop() { try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } }
  async function emailMark(email) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gimi115:' + String(email || '').trim().toLowerCase()));
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { return ''; }
  }
  const waiting = key => { try { return !!localStorage.getItem(key); } catch { return false; } };

  /* Гость нажал «Предложить вариант»: запоминаем желание и объясняем, зачем вход. */
  const openOfferBase = openOffer;
  openOffer = function (id) {
    if (signedIn() || !UUID.test(String(id))) return openOfferBase.apply(this, arguments);
    const wish = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    write({ id, at: Date.now(), wait: '' });
    const result = openOfferBase.apply(this, arguments);
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (lead) {
      lead.dataset.offerReturnV115 = '1';
      lead.textContent = wish?.title ? 'Войди, чтобы предложить вариант по желанию “' + preview(wish.title) + '”' : 'Войди, чтобы предложить вариант';
      let note = lead.parentNode.querySelector('.auth-draft-v113');
      if (!note) { note = document.createElement('p'); note.className = 'auth-draft-v113'; lead.after(note); }
      note.textContent = 'После входа вернём тебя в эту карточку. Предложение отправляешь ты сам.';
    }
    return result;
  };

  /* Регистрация с подтверждением почты: объясняем, как вернуться. */
  let actedHere = /[#&]access_token=/.test(location.hash);
  const authSubmitBase = authSubmit;
  authSubmit = async function (event) {
    const signup = event?.submitter?.value === 'signup';
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    if (!signup) actedHere = true;
    const result = await authSubmitBase.apply(this, arguments);
    if (signup && signedIn()) actedHere = true;
    const saved = read();
    if (signup && saved && !signedIn()) {
      write({ ...saved, wait: await emailMark(email), at: Date.now() });
      if (!overlayOpen()) modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — вернём тебя в карточку желания, чтобы ты мог предложить свой вариант.</p>
<p class="small muted">На другом устройстве карточку нужно будет открыть заново по той же ссылке.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  function gone() {
    modal({
      title: 'Желание недоступно',
      body: `<p>Это желание закрыто, скрыто или удалено — предложить вариант по нему уже нельзя.</p>
<button class="btn block" type="button" data-main-action-v51 onclick="closeModal();navigate('catalog')">Смотреть другие желания</button>`
    });
  }
  window.gimiWishGoneV115 = gone;

  let lastUser = null, timer = 0;
  async function restore(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const saved = read();
    if (!saved) return;
    if (saved.wait && saved.wait !== await emailMark(user.email)) { drop(); return; } /* карточку ждал другой аккаунт */
    if (!signedIn() || user.id !== expected) return;
    const again = () => { if (tries < 600) timer = setTimeout(() => restore(expected, tries + 1), 500); };
    const ready = typeof profile !== 'undefined' && profile && profile.id === expected && typeof requests !== 'undefined';
    /* Черновик своего желания и «Хочу такое же» открываются первыми; карточка — после них. */
    /* Если открыто несколько вкладок, карточку возвращает та, где человек вошёл (форма входа или ссылка из письма); остальные ждут пару секунд. */
    if ((!actedHere && tries < 6) || document.visibilityState === 'hidden') return again();
    if (overlayOpen() || waiting('gimi_first_wish_v113') || waiting('gimi_same_return_v108') || (!ready && tries < 16)) return again();
    let wish = requests.find(item => item.id === saved.id);
    if (!wish && typeof db !== 'undefined' && db) {
      try { const { data } = await db.from('requests').select('*').eq('id', saved.id).maybeSingle(); if (data && !data.is_hidden) { requests.push(data); wish = data; } } catch { /* сообщение ниже */ }
      if (!signedIn() || user.id !== expected) return;
      if (overlayOpen()) return again();
    }
    drop();
    if (!wish || wish.is_hidden) return gone();
    navigate('catalog');
    showRequest(saved.id);
    const own = wish.buyer_id === user.id;
    const accepts = wish.status === 'open' && (typeof requestIsCurrent !== 'function' || requestIsCurrent(wish));
    if (own || !accepts) {
      const body = document.querySelector('#modal .modalbody') || document.querySelector('#modal');
      const note = document.createElement('div');
      note.className = 'notice'; note.dataset.offerNoteV115 = '';
      note.textContent = own ? 'Это твоё желание: предложения по нему присылают продавцы.' : 'Это желание уже закрыто — новые предложения по нему не принимаются.';
      const head = document.querySelector('#modal .modalhead');
      if (head) head.after(note); else body?.prepend(note);
      return;
    }
    /* Открываем форму ответа. Ничего не отправляется, пока человек сам не нажмёт кнопку. */
    setTimeout(() => { if (signedIn() && user.id === expected) openOffer(saved.id); }, 400);
  }
  setInterval(() => {
    const id = signedIn() ? user.id : null;
    if (id === lastUser) return;
    lastUser = id;
    clearTimeout(timer);
    if (id) restore(id);
  }, 300);
})();

;
/* launch-v116.js */
/* Гими 116 — честные пустые состояния ленты: пока желания не загрузились, не предлагаем «Создать такое желание»,
   а показываем загрузку; если база не ответила — сообщение об ошибке с повтором. */
(() => {
  'use strict';
  if (typeof emptyWishMarkup !== 'function' || typeof loadReadableRequestsV29 !== 'function') return;
  let loaded = false;
  const loadBase = loadReadableRequestsV29;
  loadReadableRequestsV29 = async function () {
    const rows = await loadBase.apply(this, arguments);
    if (rows) loaded = true;
    return rows;
  };
  const failed = () => { try { return typeof feedLoadErrorV601 !== 'undefined' && !!feedLoadErrorV601; } catch { return false; } };
  const emptyBase = emptyWishMarkup;
  emptyWishMarkup = function () {
    if (loaded && !failed()) return emptyBase.apply(this, arguments);
    if (failed()) return '<div class="empty" data-feed-state-v116="error" role="status"><h3>Не удалось загрузить желания</h3><p>Проверь соединение и повтори попытку — созданные желания никуда не делись.</p><div class="row" style="justify-content:center"><button class="btn" type="button" onclick="refreshAll()">Повторить</button></div></div>';
    return '<div class="empty" data-feed-state-v116="loading" role="status"><h3>Загружаем желания…</h3><p>Обычно это занимает пару секунд.</p></div>';
  };
})();

;
/* alt-v117.js */
/* Гими v117 — «Готов рассмотреть альтернативу».
   Покупатель по желанию отмечает, какие отличия готов рассмотреть; продавец может честно пометить
   предложение как альтернативу и описать отличия. Выбор хранится на сервере (requests.alt_options/alt_note,
   offers.is_alternative/alternative_diff). Разрешение рассмотреть альтернативу — не согласие на другие условия:
   покупатель видит отличия в списке, в сравнении и перед выбором продавца и решает сам.
   Старые желания и предложения без этих полей работают как раньше. */
(() => {
  'use strict';
  const OPTIONS = [['color', 'Другой цвет'], ['model', 'Другая модель'], ['brand', 'Другой бренд'], ['used', 'Б/у вместо нового'], ['custom', 'Свой вариант']];
  const LABEL = Object.fromEntries(OPTIONS);
  const ORDER = OPTIONS.map(([key]) => key);
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const wishAlt = new Map();      // id желания → { options, note, at }
  const wishKnown = new Map();    // id желания → то, что точно сохранено на сервере (строкой)
  const offerAlt = new Map();     // id предложения → { alt, diff }
  const offerLoaded = new Map();  // id желания → когда читали отметки предложений
  const keyOf = value => JSON.stringify([value.options, value.note]);
  const normal = (options, note) => {
    const picked = ORDER.filter(key => (options || []).includes(key));
    return { options: picked, note: picked.includes('custom') ? String(note || '').trim().replace(/\s+/g, ' ') : '' };
  };
  const listText = value => value.options.map(key => key === 'custom' ? (value.note ? '«' + value.note + '»' : LABEL.custom) : LABEL[key].toLowerCase()).join(', ');

  /* ---------- Желание: блок в форме ---------- */
  function formValue(form) {
    const options = [...form.querySelectorAll('input[name="alt_v117"]:checked')].map(input => input.value);
    return normal(options, form.elements.alt_note_v117?.value);
  }
  function syncNote(form) {
    const custom = form.querySelector('input[name="alt_v117"][value="custom"]')?.checked, wrap = form.querySelector('[data-alt-note-v117]'), field = form.elements.alt_note_v117;
    if (!wrap || !field) return;
    wrap.hidden = !custom; field.required = !!custom; field.disabled = !custom;
    if (custom) field.minLength = 3;
  }
  function fillForm(form, value) {
    for (const input of form.querySelectorAll('input[name="alt_v117"]')) input.checked = value.options.includes(input.value);
    if (form.elements.alt_note_v117) form.elements.alt_note_v117.value = value.note || '';
    syncNote(form);
  }
  function addWishFields(form) {
    if (!form || form.querySelector('[data-alt-v117]')) return;
    const box = document.createElement('fieldset');
    box.className = 'alt-v117'; box.dataset.altV117 = '';
    box.innerHTML = `<legend>Готов рассмотреть альтернативу <span class="small muted">— необязательно</span></legend>
      <div class="alt-chips-v117">${OPTIONS.map(([key, label]) => `<label class="alt-chip-v117"><input type="checkbox" name="alt_v117" value="${key}"><span>${label}</span></label>`).join('')}</div>
      <label class="alt-note-v117" data-alt-note-v117 hidden><span class="fieldlabel">Свой вариант</span><input class="field" name="alt_note_v117" maxlength="200" disabled placeholder="Например, подойдёт модель прошлого года"></label>
      <p class="small muted">Продавцы смогут предложить такой вариант и опишут отличия. Это не согласие на другие условия — по каждому предложению решаете вы.</p>`;
    box.addEventListener('change', () => syncNote(form));
    const step = form.querySelector('[data-wizard-step-v59="2"]');
    if (step) (step.querySelector('.wizard-actions-v59') || step.lastElementChild)?.before(box);
    else {
      /* Форма редактирования: блок должен быть виден сразу, а не внутри свёрнутого раздела. */
      let anchor = form.querySelector('.sharing-options-v49') || form.querySelector('button[type=submit]') || form.lastElementChild;
      while (anchor?.parentElement && anchor.parentElement !== form) anchor = anchor.parentElement;
      anchor?.before(box);
    }
    if (!box.isConnected) form.append(box);
  }
  const wishPending = new Map();
  function loadWish(id, fresh = false) {
    const cached = wishAlt.get(id);
    if (cached && !fresh && Date.now() - cached.at < 60000) return Promise.resolve(cached);
    if (wishPending.has(id)) return wishPending.get(id);
    const task = (async () => {
      const { data, error } = await db.from('requests').select('id,alt_options,alt_note').eq('id', id).maybeSingle();
      if (error) throw error;
      const value = { ...normal(data?.alt_options, data?.alt_note), at: Date.now() };
      wishAlt.set(id, value);
      return value;
    })().finally(() => wishPending.delete(id));
    wishPending.set(id, task);
    return task;
  }
  if (typeof openRequestEditor === 'function') {
    const base = openRequestEditor;
    openRequestEditor = function (id) {
      const result = base.apply(this, arguments);
      try {
        const form = document.querySelector('#modal form'), state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
        if (form?.elements.title && form.elements.budget && state) {
          addWishFields(form);
          if (state.editing && state.id) {
            const editing = state.id, actor = user?.id;
            loadWish(editing, true).then(value => {
              if (requestEditorState !== state || user?.id !== actor || !form.isConnected) return;
              wishKnown.set(editing, keyOf(value)); fillForm(form, value);
            }).catch(() => { wishKnown.delete(editing); });
          }
        }
      } catch (error) { console.warn('alt-v117: форма', error); }
      return result;
    };
  }
  /* Новое желание: поля уходят в ту же вставку, что и остальные. Если ничего не выбрано — запрос прежний. */
  window.wishAltInsertV117 = function (form) {
    try {
      const state = typeof requestEditorState !== 'undefined' ? requestEditorState : null;
      if (!form?.querySelector('[data-alt-v117]') || !state) return {};
      const value = formValue(form);
      if (value.options.includes('custom') && value.note.length < 3) throw Error('Опишите свой вариант альтернативы: от 3 до 200 символов');
      wishKnown.set(state.id, keyOf(value));
      return value.options.length ? { alt_options: value.options, alt_note: value.note } : {};
    } catch (error) { if (/Опишите свой вариант/.test(error.message)) throw error; return {}; }
  };
  /* Редактирование: после основного сохранения отдельным серверным вызовом, только если выбор изменился. */
  if (typeof saveCreationSharingV49 === 'function') {
    const base = saveCreationSharingV49;
    saveCreationSharingV49 = async function (id, values, actor) {
      const warning = await base.apply(this, arguments);
      try {
        if (user?.id !== actor || !document.querySelector('#modal form [data-alt-v117]')) return warning;
        const value = normal(values.getAll('alt_v117'), values.get('alt_note_v117'));
        if (wishKnown.get(id) === keyOf(value)) return warning;
        const { data, error } = await db.rpc('gimi_request_alternatives_v117', { p_request_id: id, p_options: value.options, p_note: value.note });
        if (error) throw error;
        const stored = normal(data?.alt_options, data?.alt_note);
        wishKnown.set(id, keyOf(stored)); wishAlt.set(id, { ...stored, at: Date.now() });
        return warning;
      } catch (error) {
        const text = 'Желание сохранено, но выбор альтернатив не записан: ' + (error?.message || 'нет связи') + '. Откройте редактирование и сохраните ещё раз.';
        return warning ? warning + ' ' + text : text;
      }
    };
  }
  /* Предпросмотр перед публикацией: показать выбранное. */
  if (typeof submitRequestEditor === 'function') {
    const base = submitRequestEditor;
    submitRequestEditor = async function (event) {
      const result = await base.apply(this, arguments);
      try {
        const preview = typeof wishPreviewV42 !== 'undefined' ? wishPreviewV42 : null, form = event?.target;
        if (preview?.form === form && preview.box && !preview.box.querySelector('[data-alt-preview-v117]')) {
          const value = formValue(form);
          if (value.options.length) {
            const line = document.createElement('p');
            line.className = 'small'; line.dataset.altPreviewV117 = '';
            line.textContent = 'Готов рассмотреть альтернативу: ' + listText(value) + '. Это не согласие на другие условия.';
            (preview.box.querySelector('article.card') || preview.box).append(line);
          }
        }
      } catch {}
      return result;
    };
  }

  /* ---------- Желание: блок в подробной карточке ---------- */
  function wishBlock(id, value) {
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null, mine = !!user && request?.buyer_id === user.id;
    const box = document.createElement('section');
    box.className = 'alt-view-v117'; box.dataset.altViewV117 = id;
    box.innerHTML = `<b>Готов рассмотреть альтернативу</b><div class="alt-chips-v117">${value.options.filter(key => key !== 'custom').map(key => `<span class="chip">${LABEL[key]}</span>`).join('')}${value.options.includes('custom') ? '<span class="chip">Свой вариант</span>' : ''}</div>${value.note ? `<p class="small alt-note-text-v117">Свой вариант: ${safe(value.note)}</p>` : ''}<p class="small muted">${mine ? 'Продавцы могут предложить такой вариант и обязаны описать отличия. Это не согласие на другие условия — вы решаете по каждому предложению.' : 'Покупатель готов посмотреть такой вариант. Это не согласие на другие условия: опишите отличия, решение останется за покупателем.'}</p>`;
    return box;
  }
  async function decorateWish(id) {
    const host = document.getElementById('modal');
    if (!host || !id || typeof viewCurrentV50 === 'undefined' || viewCurrentV50?.key !== 'request:' + id) return;
    let value;
    try { value = await loadWish(id); } catch { return; }
    if (typeof viewCurrentV50 === 'undefined' || viewCurrentV50?.key !== 'request:' + id) return;
    const old = host.querySelector('[data-alt-view-v117]');
    if (!value.options.length) { old?.remove(); return; }
    if (old && old.dataset.altState === keyOf(value)) return;
    const box = wishBlock(id, value); box.dataset.altState = keyOf(value);
    if (old) { old.replaceWith(box); return; }
    const anchor = host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box); else host.append(box);
  }

  /* ---------- Предложение продавца: отметка альтернативы ---------- */
  function syncOffer(form) {
    const on = !!form.elements.alt_offer_v117?.checked, wrap = form.querySelector('[data-alt-diff-v117]'), field = form.elements.alt_diff_v117;
    if (!wrap || !field) return;
    wrap.hidden = !on; field.required = on; field.disabled = !on;
  }
  function addOfferFields(id) {
    const form = document.querySelector('#modal form');
    if (!form?.elements.price || !form.elements.description || form.querySelector('[data-alt-offer-v117]')) return;
    if (!/sendOffer/.test(form.getAttribute('onsubmit') || '')) return;
    const box = document.createElement('fieldset');
    box.className = 'alt-v117 alt-offer-v117'; box.dataset.altOfferV117 = id;
    box.innerHTML = `<label class="growth-check alt-offer-check-v117"><input type="checkbox" name="alt_offer_v117"> Это альтернатива — предложение отличается от желания</label>
      <p class="small muted" data-alt-hint-v117>Отметьте, если предлагаете другой цвет, модель, бренд, состояние или иной вариант. Покупатель увидит отличия и решит сам.</p>
      <label class="alt-diff-v117" data-alt-diff-v117 hidden><span class="fieldlabel">Чем отличается от желания</span><textarea class="field" name="alt_diff_v117" minlength="5" maxlength="500" disabled placeholder="Например: модель 2023 года вместо 2024, цвет чёрный вместо белого"></textarea><span class="small muted">Конкретно и по пунктам: что именно не так, как просил покупатель.</span></label>`;
    box.addEventListener('change', () => syncOffer(form));
    const anchor = form.elements.description.closest('.fieldset') || form.elements.description;
    anchor.after(box);
    loadWish(id).then(value => {
      const hint = box.querySelector('[data-alt-hint-v117]');
      if (!hint || !box.isConnected) return;
      hint.textContent = value.options.length
        ? 'Покупатель готов рассмотреть: ' + listText(value) + '. Это не согласие заранее: опишите отличия, решение останется за покупателем.'
        : 'Покупатель не отмечал готовность к альтернативам. Если ваш вариант отличается — отметьте это и опишите отличия: покупатель решит сам.';
    }).catch(() => {});
  }
  if (typeof openOffer === 'function') {
    const base = openOffer;
    openOffer = function (id) {
      const result = base.apply(this, arguments);
      try { addOfferFields(id); } catch {}
      setTimeout(() => { try { addOfferFields(id); } catch {} }, 300);
      return result;
    };
  }
  /* Поля уходят в ту же вставку, что и остальное предложение. Без отметки запрос прежний. */
  window.offerAltInsertV117 = function (form) {
    if (!form?.elements?.alt_offer_v117?.checked) return {};
    const diff = String(form.elements.alt_diff_v117?.value || '').trim().replace(/[ \t]+/g, ' ');
    if (diff.length < 5 || diff.length > 500) throw Error('Опишите, чем предложение отличается от желания: от 5 до 500 символов');
    return { is_alternative: true, alternative_diff: diff };
  };

  /* ---------- Покупатель: отличия в списке, сравнении и перед выбором ---------- */
  async function loadOffers(requestId, fresh = false) {
    if (!user || !requestId) return false;
    if (!fresh && Date.now() - (offerLoaded.get(requestId) || 0) < 30000) return false;
    offerLoaded.set(requestId, Date.now());
    const { data, error } = await db.from('offers').select('id,is_alternative,alternative_diff').eq('request_id', requestId);
    if (error) { offerLoaded.delete(requestId); return false; }
    let changed = false;
    for (const row of data || []) {
      const next = { alt: !!row.is_alternative, diff: row.alternative_diff || '' }, prev = offerAlt.get(row.id);
      if (!prev || prev.alt !== next.alt || prev.diff !== next.diff) { changed = changed || next.alt || !!prev?.alt; offerAlt.set(row.id, next); }
    }
    return changed;
  }
  const altOf = offer => { const item = offer && offerAlt.get(offer.id); return item?.alt ? item : null; };
  const flag = item => `<div class="alt-offer-flag-v117" data-alt-flag-v117><span class="chip">Альтернатива</span><p><b>Отличия от желания:</b> ${safe(item.diff)}</p></div>`;
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer) {
      const html = base.apply(this, arguments), item = altOf(offer);
      if (!item || typeof html !== 'string') return html;
      try {
        const template = document.createElement('template'); template.innerHTML = html;
        const card = template.content.firstElementChild; if (!card) return html;
        const mark = document.createElement('template'); mark.innerHTML = flag(item);
        const brief = card.querySelector('.offer-brief-v59');
        if (brief) brief.after(mark.content.firstElementChild); else card.prepend(mark.content.firstElementChild);
        return card.outerHTML;
      } catch { return html; }
    };
  }
  if (typeof drawDetailedRequestOffers === 'function') {
    const base = drawDetailedRequestOffers;
    drawDetailedRequestOffers = function (id, target) {
      const result = base.apply(this, arguments);
      loadOffers(id).then(changed => {
        const host = target || document.getElementById('requestOffers');
        if (changed && host?.isConnected && host.dataset.requestId === id) base.call(this, id, host);
      }).catch(() => {});
      return result;
    };
  }
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      let html = base.apply(this, arguments);
      try {
        if (!Array.isArray(selected) || !selected.some(altOf) || typeof html !== 'string') return html;
        const name = (offer, index) => (typeof offerReputation === 'function' && offerReputation(offer)?.name) || 'Продавец ' + (index + 1);
        const summary = `<section class="alt-compare-v117" data-alt-compare-v117><b>Отличия от желания</b><ul>${selected.map((offer, index) => { const item = altOf(offer); return `<li><span>${safe(name(offer, index))}</span> — ${item ? '<span class="chip">Альтернатива</span> ' + safe(item.diff) : 'продавец не отмечал отличий'}</li>`; }).join('')}</ul><p class="small muted">Готовность рассмотреть альтернативу не означает согласия на неё: сравните отличия и решите сами.</p></section>`;
        const row = `<tr class="alt-compare-row-v117"><th scope="row">Отличия от желания</th>${selected.map(offer => { const item = altOf(offer); return `<td>${item ? '<span class="chip">Альтернатива</span><br>' + safe(item.diff) : 'Не отмечены'}</td>`; }).join('')}</tr>`;
        html = html.includes('<details class="comparison-expanded-v53">') ? html.replace('<details class="comparison-expanded-v53">', summary + '<details class="comparison-expanded-v53">') : summary + html;
        return html.replace('<tbody>', '<tbody>' + row);
      } catch { return html; }
    };
  }
  if (typeof openDetailedOfferComparison === 'function') {
    const base = openDetailedOfferComparison;
    openDetailedOfferComparison = async function () {
      try { if (typeof comparisonRequestId !== 'undefined' && comparisonRequestId) await loadOffers(comparisonRequestId); } catch {}
      return base.apply(this, arguments);
    };
  }
  /* Перед выбором продавца: отличия показаны явно, выбор — осознанное согласие именно на этот вариант. */
  if (typeof selectionSummaryV58 === 'function') {
    const base = selectionSummaryV58;
    selectionSummaryV58 = function (offer, request) {
      const html = base.apply(this, arguments), item = altOf(offer);
      if (item) return html + `<p class="notice small alt-select-v117" data-alt-select-v117><b>Это альтернатива.</b> Отличия от вашего желания: ${safe(item.diff)}<br>Выбирая этого продавца, вы соглашаетесь именно на такой вариант. Если он не подходит — уточните в чате или выберите другое предложение.</p>`;
      if (offer?.id && request?.id && !offerAlt.has(offer.id)) {
        loadOffers(request.id, true).then(() => {
          const found = altOf(offer), host = document.querySelector('#modal .selection-summary-v58');
          if (found && host && !document.querySelector('#modal [data-alt-select-v117]') && viewCurrentV50?.key === 'selection:' + offer.id) host.insertAdjacentHTML('afterend', `<p class="notice small alt-select-v117" data-alt-select-v117><b>Это альтернатива.</b> Отличия от вашего желания: ${safe(found.diff)}<br>Выбирая этого продавца, вы соглашаетесь именно на такой вариант. Если он не подходит — уточните в чате или выберите другое предложение.</p>`);
        }).catch(() => {});
      }
      return html;
    };
  }

  if (typeof showRequest === 'function') {
    const base = showRequest;
    showRequest = function (id) {
      const result = base.apply(this, arguments);
      for (const delay of [0, 320, 900]) setTimeout(() => { decorateWish(id).catch(() => {}); }, delay);
      return result;
    };
  }
  /* Смена аккаунта: чужие отметки предложений не должны остаться в памяти. */
  let lastUser = null;
  setInterval(() => { const now = typeof user !== 'undefined' && user ? user.id : null; if (now !== lastUser) { lastUser = now; offerAlt.clear(); offerLoaded.clear(); wishKnown.clear(); } }, 1500);
  window.gimiAltV117 = { loadWish, loadOffers, altOf };
})();

;
/* close-v117.js */
/* Гими v117 — итоги закрытого желания.
   При самостоятельном закрытии автор может (не обязан) назвать причину. Причина хранится на сервере отдельно
   от статуса и ничего не делает со сделкой, отзывами и рейтингом. Истечение срока, выбор продавца и удаление
   учитываются сервером отдельно — причину автора им не приписываем. История закрытий сохраняется при повторном
   открытии. Владельцу площадки — компактная сводка причин за период. */
(() => {
  'use strict';
  const REASONS = [['bought_here', 'Купил здесь'], ['found_elsewhere', 'Нашёл вне Гими'], ['changed_mind', 'Передумал'], ['offers_unfit', 'Не подошли предложения'], ['other', 'Другое']];
  const LABEL = Object.fromEntries(REASONS);
  const KIND = { self: 'закрыто вами', expired: 'закрыто по истечении срока', deal: 'закрыто выбором продавца', deleted: 'удалено', system: 'закрыто площадкой' };
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const day = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '') : ''; };
  const missing = error => error?.code === 'PGRST202' || /Could not find the function|function .* does not exist/i.test(error?.message || '');
  const outcomes = new Map(); // id желания → { items, deal_id, at }
  let baseToggle = null;

  const pending = new Map();
  /* mark — состояние желания на момент чтения (статус и наличие сделки): изменилось — читаем заново. */
  function loadOutcomes(id, fresh = false, mark = '') {
    const cached = outcomes.get(id);
    if (cached && !fresh && cached.mark === mark && Date.now() - cached.at < 20000) return Promise.resolve(cached);
    if (pending.has(id)) return pending.get(id);
    const task = (async () => {
      const { data, error } = await db.rpc('gimi_request_outcomes_v117', { p_request_id: id });
      if (error) throw error;
      const value = { items: Array.isArray(data?.items) ? data.items : [], deal_id: data?.deal_id || null, at: Date.now(), mark };
      outcomes.set(id, value);
      return value;
    })().finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }

  /* ---------- Диалог причины ---------- */
  function openDialog(id, onlyReason = false, current = null) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!request || request.buyer_id !== user?.id) return say('Закрыть можно только своё желание');
    const deal = typeof deals !== 'undefined' ? deals.find(item => item.request_id === id) : null;
    const offerCount = typeof offers !== 'undefined' ? offers.filter(item => item.request_id === id).length : 0;
    if (typeof enterViewV50 === 'function') enterViewV50('close-reason:' + id, () => openDialog(id, onlyReason, current));
    modal({
      title: onlyReason ? 'Причина закрытия' : 'Закрыть желание',
      body: `<section class="close-v117" data-close-v117="${safe(id)}"><p class="muted">${safe(request.title)}</p>
        <form data-close-form-v117 novalidate>
          <fieldset class="close-reasons-v117"><legend>${onlyReason ? 'Почему желание закрыто?' : 'Почему закрываете?'} <span class="small muted">— можно не отвечать</span></legend>
            ${REASONS.map(([key, label]) => `<label class="close-reason-v117"><input type="radio" name="reason" value="${key}"${current?.reason === key ? ' checked' : ''}><span>${label}</span></label>`).join('')}
          </fieldset>
          <label class="close-comment-v117" data-close-comment-v117 hidden><span class="fieldlabel">Комментарий — необязательно</span><textarea class="field" name="comment" maxlength="300" placeholder="Что произошло? Комментарий увидите вы и администрация Гими.">${safe(current?.comment || '')}</textarea></label>
          <div class="close-hint-v117" data-close-hint-v117 hidden></div>
          <p class="small muted">Ответ помогает улучшать Гими. Он не меняет сделки, отзывы и рейтинг. Желание можно открыть снова — история закрытий сохранится.</p>
          <p class="notice" role="alert" data-close-error-v117 hidden></p>
          <button class="btn block" type="submit" data-main-action-v51 data-close-send-v117 disabled>${onlyReason ? 'Сохранить причину' : 'Закрыть с этой причиной'}</button>
          ${onlyReason ? '' : '<button class="btn ghost block" type="button" data-close-skip-v117>Закрыть без ответа</button>'}
          <button class="btn ghost block" type="button" data-close-cancel-v117>${onlyReason ? 'Назад' : 'Не закрывать'}</button>
        </form></section>`
    });
    const form = document.querySelector('#modal [data-close-form-v117]');
    if (!form) return;
    const send = form.querySelector('[data-close-send-v117]'), hint = form.querySelector('[data-close-hint-v117]'), comment = form.querySelector('[data-close-comment-v117]');
    const sync = () => {
      const reason = form.elements.reason.value;
      send.disabled = !reason; comment.hidden = reason !== 'other';
      if (reason === 'bought_here') {
        hint.hidden = false;
        hint.innerHTML = deal
          ? `<p class="notice small">У этого желания уже есть сделка. Ответ её не завершает — этапы сделки проходят в её карточке.</p><button class="btn ghost block" type="button" data-close-deal-v117>Перейти к сделке</button>`
          : offerCount
            ? `<p class="notice small">Ответ «Купил здесь» — только для статистики: он не оформляет и не завершает сделку и не создаёт отзыв. Чтобы покупка прошла через Гими, выберите предложение продавца — желание закроется само, а этапы сделки появятся в карточке.</p><button class="btn ghost block" type="button" data-close-offers-v117>К предложениям продавцов (${offerCount})</button>`
            : '<p class="notice small">Ответ «Купил здесь» — только для статистики: сделку он не оформляет и не завершает, отзыв не создаёт.</p>';
      } else { hint.hidden = true; hint.innerHTML = ''; }
    };
    form.addEventListener('change', sync); sync();
    form.addEventListener('click', event => {
      const target = event.target.closest('button'); if (!target) return;
      if (target.matches('[data-close-cancel-v117]')) { if (typeof arrowBackV50 === 'function') arrowBackV50(); else closeModal(); }
      else if (target.matches('[data-close-skip-v117]')) void submit(id, form, null, onlyReason);
      else if (target.matches('[data-close-deal-v117]') && deal && typeof showDeal === 'function') showDeal(deal.id);
      else if (target.matches('[data-close-offers-v117]') && typeof showRequest === 'function') { showRequest(id); setTimeout(() => { try { if (typeof scrollToOffersV51 === 'function') scrollToOffersV51(); } catch {} }, 400); }
    });
    form.addEventListener('submit', event => { event.preventDefault(); const reason = form.elements.reason.value; if (reason) void submit(id, form, reason, onlyReason); });
  }

  let busy = false;
  async function submit(id, form, reason, onlyReason) {
    if (busy) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null, alive = () => typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp);
    const errorBox = form.querySelector('[data-close-error-v117]'), buttons = [...form.querySelectorAll('button')], states = buttons.map(button => button.disabled);
    const comment = reason === 'other' ? String(form.elements.comment.value || '').trim() : '';
    busy = true; errorBox.hidden = true; buttons.forEach(button => { button.disabled = true; });
    try {
      const { data, error } = await db.rpc('gimi_request_close_v117', { p_request_id: id, p_reason: reason, p_comment: comment || null });
      if (error) {
        /* Сервер без новой функции (откат): закрываем прежним способом, без причины. */
        if (missing(error) && !onlyReason && baseToggle) { busy = false; return baseToggle(id, 'closed'); }
        throw error;
      }
      if (!alive()) return;
      outcomes.delete(id);
      closeModal();
      if (typeof refreshAll === 'function') await refreshAll();
      if (!alive()) return;
      if (onlyReason) { say(data?.reason_saved ? 'Причина сохранена' : 'Причина не сохранена: желание закрыто не вами'); if (typeof showRequest === 'function') showRequest(id); return; }
      say(reason && data?.reason_saved === false ? 'Желание закрыто' : reason ? 'Желание закрыто, причина сохранена' : 'Желание закрыто');
      if (data?.deal_id && typeof showDeal === 'function') showDeal(data.deal_id);
    } catch (error) {
      if (!alive() || !form.isConnected) return;
      errorBox.hidden = false;
      errorBox.textContent = 'Не удалось сохранить: ' + (error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'нет связи с сервером') + '. Повторите — второго закрытия не будет.';
      buttons.forEach((button, index) => { button.disabled = states[index]; });
    } finally { busy = false; }
  }

  if (typeof toggleStatus === 'function') {
    baseToggle = toggleStatus;
    toggleStatus = function (id, status) {
      if (status !== 'closed') return baseToggle.apply(this, arguments);
      return openDialog(id, false);
    };
  }

  /* ---------- Карточка желания: итог и история (только автору) ---------- */
  function line(item) {
    const parts = [day(item.closed_at) + ' — ' + (KIND[item.kind] || 'закрыто')];
    if (item.kind === 'self') parts.push(item.reason ? 'причина: ' + LABEL[item.reason].toLowerCase() + (item.comment ? ' («' + item.comment + '»)' : '') : 'без ответа о причине');
    if (item.reopened_at) parts.push('открыто снова ' + day(item.reopened_at));
    return parts.join(' · ');
  }
  async function decorateWish(id) {
    const host = document.getElementById('modal');
    const current = () => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === 'request:' + id;
    const request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!host || !request || !user || request.buyer_id !== user.id || !current()) return;
    let value;
    const hasDeal = typeof deals !== 'undefined' && deals.some(item => item.request_id === id);
    try { value = await loadOutcomes(id, false, request.status + (hasDeal ? ':deal' : '')); } catch { return; }
    if (!current()) return;
    const old = host.querySelector('[data-close-view-v117]');
    if (!value.items.length) { old?.remove(); return; }
    const state = JSON.stringify([value.items, request.status]);
    if (old?.dataset.closeState === state) return;
    const last = value.items[0], open = request.status === 'open', active = !open && !last.reopened_at ? last : null;
    const deal = typeof deals !== 'undefined' ? deals.find(item => item.request_id === id) : null;
    const box = document.createElement('section');
    box.className = 'close-view-v117'; box.dataset.closeViewV117 = id; box.dataset.closeState = state;
    let html = '';
    if (active) {
      html += `<b>Итог желания</b><p class="small">${safe(active.kind === 'self' ? 'Вы закрыли желание ' + day(active.closed_at) + '. ' + (active.reason ? 'Причина: ' + LABEL[active.reason].toLowerCase() + (active.comment ? ' — «' + active.comment + '»' : '') + '.' : 'Причина не указана.') : active.kind === 'expired' ? 'Желание закрылось по истечении срока ' + day(active.closed_at) + '.' : active.kind === 'deal' ? 'Желание закрыто выбором продавца ' + day(active.closed_at) + '.' : 'Желание закрыто ' + day(active.closed_at) + '.')}</p>`;
      if (active.kind === 'self') html += `<button class="btn ghost" type="button" data-close-edit-v117>${active.reason ? 'Изменить причину' : 'Указать причину'}</button>`;
      if (active.kind === 'deal' && deal) html += '<button class="btn ghost" type="button" data-close-deal-v117>Перейти к сделке</button>';
    }
    const past = active ? value.items.slice(1) : value.items;
    if (past.length) html += `<details class="close-history-v117"><summary>История закрытий · ${past.length}</summary><ul>${past.map(item => `<li>${safe(line(item))}</li>`).join('')}</ul></details>`;
    if (!html) { old?.remove(); return; }
    box.innerHTML = html;
    box.addEventListener('click', event => {
      const target = event.target.closest('button'); if (!target) return;
      if (target.matches('[data-close-edit-v117]')) openDialog(id, true, active);
      else if (target.matches('[data-close-deal-v117]') && deal && typeof showDeal === 'function') showDeal(deal.id);
    });
    if (old) { old.replaceWith(box); return; }
    const anchor = host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box); else host.append(box);
  }
  if (typeof showRequest === 'function') {
    const base = showRequest;
    showRequest = function (id) {
      const result = base.apply(this, arguments);
      for (const delay of [0, 360, 950]) setTimeout(() => { decorateWish(id).catch(() => {}); }, delay);
      return result;
    };
  }

  /* ---------- Владелец площадки: сводка причин за период ---------- */
  const iso = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  function statsMarkup(data, comments) {
    const number = value => Number(value || 0).toLocaleString('ru-RU'), self = Number(data.self_total || 0);
    const share = value => self ? ' · ' + Math.round(Number(value || 0) * 100 / self) + '%' : '';
    const rows = [...REASONS.map(([key, label]) => [label, data.reasons?.[key]]), ['Без ответа', data.reasons?.none]];
    return `<p class="small muted">Период: ${safe(day(data.from))} — ${safe(day(data.to))}. Всего закрытий: ${number(data.total)}.</p>
      <table class="close-table-v117"><caption>Автор закрыл сам · ${number(self)}</caption><tbody>${rows.map(([label, value]) => `<tr><th scope="row">${label}</th><td>${number(value)}${share(value)}</td></tr>`).join('')}</tbody></table>
      <table class="close-table-v117"><caption>Другие закрытия — причина автора к ним не относится</caption><tbody>
        <tr><th scope="row">Истёк срок</th><td>${number(data.kinds?.expired)}</td></tr>
        <tr><th scope="row">Выбран продавец</th><td>${number(data.kinds?.deal)}</td></tr>
        <tr><th scope="row">Удалено открытым</th><td>${number(data.kinds?.deleted)}</td></tr>
        <tr><th scope="row">Закрыто площадкой</th><td>${number(data.kinds?.system)}</td></tr>
        <tr><th scope="row">Открыто снова</th><td>${number(data.reopened)}</td></tr></tbody></table>
      ${Array.isArray(comments) && comments.length ? `<details class="close-comments-v117"><summary>Комментарии к «Другое» · ${comments.length}</summary><ul>${comments.map(item => `<li><span class="small muted">${safe(day(item.closed_at))}</span> ${safe(item.comment)}</li>`).join('')}</ul></details>` : ''}
      <p class="small muted">Сводка без имён и ссылок на желания. Даты — по времени Екатеринбурга.</p>`;
  }
  async function loadStats(box) {
    const body = box.querySelector('[data-close-stats-body-v117]'), from = box.querySelector('[name=close_from_v117]').value, to = box.querySelector('[name=close_to_v117]').value;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    body.innerHTML = '<div class="loader">Загружаем сводку…</div>';
    try {
      const [stats, comments] = await Promise.all([
        db.rpc('gimi_owner_close_stats_v117', { p_from: from || null, p_to: to || null }),
        db.rpc('gimi_close_comments_v117', { p_from: from || null, p_to: to || null })
      ]);
      if ((typeof accountCurrentV29 === 'function' && !accountCurrentV29(stamp)) || !body.isConnected) return;
      if (stats.error) throw stats.error;
      body.innerHTML = statsMarkup(stats.data || {}, comments.error ? [] : comments.data);
    } catch (error) {
      if (!body.isConnected) return;
      if (missing(error)) { box.remove(); return; } /* сервер без функции сводки (откат): блок не показываем */
      body.innerHTML = `<p class="notice small" role="alert">Сводка не загрузилась: ${safe(error?.message || 'нет связи')}</p><button class="btn ghost" type="button" data-close-stats-retry-v117>Повторить</button>`;
    }
  }
  function addStats() {
    const host = document.getElementById('ownerAnalytics');
    if (!host || host.querySelector('[data-close-stats-v117]') || (typeof isOwner !== 'undefined' && !isOwner)) return;
    const today = new Date(), start = new Date(today.getTime() - 29 * 86400000);
    const box = document.createElement('section');
    box.className = 'card close-stats-v117'; box.dataset.closeStatsV117 = '';
    box.innerHTML = `<h3>Причины закрытия желаний</h3>
      <form class="close-period-v117" data-close-period-v117><label>С<input class="field" type="date" name="close_from_v117" value="${iso(start)}" max="${iso(today)}"></label><label>По<input class="field" type="date" name="close_to_v117" value="${iso(today)}" max="${iso(today)}"></label><button class="btn ghost" type="submit">Показать</button></form>
      <div class="close-presets-v117" role="group" aria-label="Быстрый выбор периода"><button class="mini-link" type="button" data-close-days-v117="7">7 дней</button><button class="mini-link" type="button" data-close-days-v117="30">30 дней</button><button class="mini-link" type="button" data-close-days-v117="90">90 дней</button></div>
      <div data-close-stats-body-v117></div>`;
    box.addEventListener('submit', event => { event.preventDefault(); void loadStats(box); });
    box.addEventListener('click', event => {
      const preset = event.target.closest('[data-close-days-v117]');
      if (preset) { const now = new Date(); box.querySelector('[name=close_to_v117]').value = iso(now); box.querySelector('[name=close_from_v117]').value = iso(new Date(now.getTime() - (Number(preset.dataset.closeDaysV117) - 1) * 86400000)); void loadStats(box); }
      else if (event.target.closest('[data-close-stats-retry-v117]')) void loadStats(box);
    });
    host.append(box);
    void loadStats(box);
  }
  if (typeof loadOwnerAnalytics === 'function') {
    const base = loadOwnerAnalytics;
    loadOwnerAnalytics = async function () {
      const result = await base.apply(this, arguments);
      try { addStats(); } catch (error) { console.warn('close-v117: сводка', error); }
      return result;
    };
  }
  window.gimiCloseV117 = { openDialog, loadOutcomes };
})();

;
/* delivery-v117.js */
/* Гими v117 — получение и доставка в совместных покупках.
   Участник сам выбирает: индивидуальная доставка, общая точка или «пока не определился». Организатор может
   предложить общую точку; открыто показывается только район или ориентир, точное место — тем, кому оно нужно
   (решает сервер). Продавец отдельно указывает стоимость индивидуальной доставки, общую стоимость доставки
   в точку, правило её деления и условия получения. Неизвестная стоимость показывается как «не указана».
   Изменение цены, места или числа получателей снимает подтверждение затронутых участников.
   Всё это — договорённость о доставке: заказ и оплата так не оформляются. */
(() => {
  'use strict';
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const rub = value => typeof money === 'function' ? money(value) : Number(value).toLocaleString('ru-RU') + ' ₽';
  const cost = value => value === null || value === undefined ? null : Number(value) === 0 ? 'бесплатно' : rub(value);
  const people = n => { const a = n % 10, b = n % 100; return n + ' ' + (a === 1 && b !== 11 ? 'получатель' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'получателя' : 'получателей'); };
  const peopleAt = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'получателе' : 'получателях'); /* «при 3 получателях» */
  const METHODS = [['individual', 'Индивидуальная доставка', 'Товар привезут лично вам. Стоимость — за каждого участника отдельно.'], ['pickup', 'Получение в общей точке', 'Заберёте в месте, которое предложил организатор. Стоимость доставки в точку делится между получателями.'], ['undecided', 'Пока не определился', 'Можно выбрать позже — пока вы не учитываетесь ни в одном расчёте.']];
  const view = new Map(); // id группы → последнее состояние с сервера
  let open = { id: null, form: null };

  async function call(action, data) {
    const { data: result, error } = await db.rpc('gimi_crowd_delivery_v117', { p_action: action, p_data: data });
    if (error) throw error;
    return result;
  }
  const host = id => document.querySelector(`#modal [data-delivery-v117="${id}"]`);
  /* «из 1 участника», «от 21 участника», но «из 2 участников», «от 11 участников». */
  const membersOf = n => { const v = Math.abs(Number(n) || 0); return `${v} ${v % 10 === 1 && v % 100 !== 11 ? 'участника' : 'участников'}`; };
  const campaign = id => typeof crowdV200 !== 'undefined' ? crowdV200.find(item => item.id === id) : null;
  function unitPrices(id, sellerId) {
    const bids = (campaign(id)?.bids || []).filter(bid => bid.seller_id === sellerId).sort((a, b) => Number(a.min_buyers) - Number(b.min_buyers));
    return bids.map(bid => `${rub(bid.unit_price)} за штуку от ${membersOf(bid.min_buyers)}`);
  }

  /* ---------- Отрисовка ---------- */
  function pointMarkup(s) {
    const p = s.point, creator = s.is_creator, form = open.form === 'point';
    let html = '<div class="delivery-block-v117"><h4>Общая точка получения</h4>';
    if (p) {
      html += `<p><b>${safe(p.area)}</b></p>`;
      html += p.place_visible
        ? `<p class="delivery-place-v117"><span class="small muted">Точное место — видно только вам${creator ? ', участникам, выбравшим точку, и продавцу после открытия сделки' : ' и тем, кому оно нужно'}:</span><br>${safe(p.place)}</p>`
        : `<p class="small muted">Точное место увидят участники, выбравшие эту точку, и продавец после открытия сделки группы.</p>`;
    } else html += `<p class="small muted">${creator ? 'Вы можете предложить место, где участники заберут товар вместе. Выбирать его или нет — каждый решает сам.' : 'Организатор пока не предложил общую точку.'}</p>`;
    if (creator && s.editable) {
      if (form) html += `<form class="delivery-form-v117" data-delivery-point-form-v117>
          <label><span class="fieldlabel">Район или ориентир — увидят все</span><input class="field" name="area" required minlength="3" maxlength="120" value="${safe(p?.area || '')}" placeholder="Например: ТЦ «Гринвич», центр"></label>
          <label><span class="fieldlabel">Точное место — увидят только выбравшие точку и продавец</span><textarea class="field" name="place" required minlength="3" maxlength="300" placeholder="Например: вход №3, у стойки информации">${safe(p?.place || '')}</textarea></label>
          <p class="small muted">Выбирайте общественное место: пункт выдачи, торговый центр, станцию метро. Домашние адреса и телефоны не указывайте.${p ? ' Если изменить место, участникам придётся подтвердить выбор заново, а продавцам — заново указать стоимость.' : ''}</p>
          <p class="notice small" role="alert" data-delivery-error-v117 hidden></p>
          <div class="delivery-actions-v117"><button class="btn" type="submit">${p ? 'Сохранить место' : 'Предложить точку'}</button><button class="btn ghost" type="button" data-delivery-cancel-v117>Отмена</button></div></form>`;
      else html += `<div class="delivery-actions-v117"><button class="btn ghost" type="button" data-delivery-open-v117="point">${p ? 'Изменить место' : 'Предложить общую точку'}</button>${p ? '<button class="btn ghost" type="button" data-delivery-clear-v117>Убрать точку</button>' : ''}</div>`;
    }
    return html + '</div>';
  }
  function choiceMarkup(s) {
    const c = s.counts || {}, total = Number(s.members) || 0;
    let html = '<div class="delivery-block-v117"><h4>Способ получения</h4>';
    if (s.is_member && s.my) {
      if (s.my.point_stale) html += `<div class="notice small"><b>Место получения изменилось.</b> Проверьте новое место выше и подтвердите выбор точки заново — или выберите другой способ.${s.editable && s.point ? '<br><button class="btn" type="button" data-delivery-choose-v117="pickup">Подтвердить новую точку</button>' : ''}</div>`;
      html += `<div class="delivery-methods-v117" role="radiogroup" aria-label="Мой способ получения">${METHODS.map(([key, label, note]) => {
        const off = !s.editable || (key === 'pickup' && !s.point), on = s.my.method === key && !(key === 'pickup' && s.my.point_stale);
        return `<button type="button" class="delivery-method-v117${on ? ' is-on' : ''}" role="radio" aria-checked="${on}" data-delivery-choose-v117="${key}"${off ? ' disabled' : ''}><b>${label}</b><span class="small">${key === 'pickup' && !s.point ? 'Станет доступно, когда организатор предложит точку.' : note}</span></button>`;
      }).join('')}</div>`;
    } else if (s.role === 'guest') html += '<p class="small muted">Способ получения выбирают участники группы после входа и вступления.</p>';
    else if (s.is_seller) html += '<p class="small muted">Способ получения выбирают участники. Вам как продавцу видно, сколько человек выбрали каждый вариант.</p>';
    else html += '<p class="small muted">Способ получения выбирают участники группы. Вступление в группу само ничего не выбирает.</p>';
    html += `<p class="small delivery-counts-v117">Сейчас из ${membersOf(total)}: в общей точке — ${Number(c.pickup) || 0}, индивидуально — ${Number(c.individual) || 0}, не определились — ${Number(c.undecided) || 0}.</p>`;
    return html + '</div>';
  }
  function stateMarkup(s, t) {
    const st = t.my_state; if (!s.is_member || !st) return '';
    const mine = st.method === 'individual' ? 'индивидуальная доставка' : st.method === 'pickup' ? 'общая точка' : '';
    const was = st.confirmed_method ? (st.confirmed_amount === null || st.confirmed_amount === undefined ? 'условия продавца' : rub(st.confirmed_amount)) + (st.confirmed_method === 'pickup' && st.confirmed_recipients ? ' при ' + peopleAt(Number(st.confirmed_recipients)) : '') : '';
    if (st.confirmed) return `<div class="delivery-state-v117 is-ok"><b>Вы подтвердили условия:</b> ${safe(mine)}${st.amount !== null && st.amount !== undefined ? ' — ' + (Number(st.amount) === 0 ? 'бесплатно' : rub(st.amount) + ' с вас') : ' — сумма по условиям продавца'}.${s.editable ? ` <button class="mini-link" type="button" data-delivery-unconfirm-v117="${safe(t.seller_id)}">Отменить подтверждение</button>` : ''}</div>`;
    let html = '';
    if (st.stale) html += `<div class="notice small"><b>Условия изменились после вашего подтверждения</b>${was ? ' (подтверждали: ' + safe(was) + ')' : ''}. Прежнее подтверждение не действует — проверьте условия и подтвердите заново.</div>`;
    if (st.method === 'undecided') return html + '<p class="small muted">Чтобы подтвердить условия этого продавца, сначала выберите способ получения.</p>';
    if (st.point_stale) return html + '<p class="small muted">Сначала подтвердите выбор новой точки получения.</p>';
    if (!st.fingerprint) return html + `<p class="small muted">Подтвердить пока нельзя: продавец не указал стоимость для вашего способа (${safe(mine)}).</p>`;
    if (!s.editable) return html;
    const sum = st.amount === null || st.amount === undefined ? 'сумма по условиям продавца' : Number(st.amount) === 0 ? 'бесплатно' : rub(st.amount) + ' с вас';
    return html + `<div class="delivery-state-v117"><p class="small">Ваш способ: ${safe(mine)} — <b>${safe(sum)}</b>${st.method === 'pickup' && st.recipients ? ' при ' + peopleAt(Number(st.recipients)) : ''}.</p><button class="btn" type="button" data-delivery-confirm-v117="${safe(t.seller_id)}" data-fingerprint="${safe(st.fingerprint)}">${st.stale ? 'Подтвердить условия заново' : 'Подтвердить условия доставки'}</button><p class="small muted">Подтверждение — согласие с условиями доставки, а не заказ и не оплата.</p></div>`;
  }
  function termMarkup(s, t, index) {
    const prices = unitPrices(s.campaign_id, t.seller_id), n = Number(t.recipients) || 0;
    const ind = cost(t.individual_cost), grp = cost(t.group_cost);
    let group;
    if (grp === null) group = '<span class="delivery-unknown-v117">не указана</span>';
    else if (t.group_quote_stale) group = `<span class="delivery-unknown-v117">${safe(grp)} — указана для прежней точки, продавец должен назвать стоимость заново</span>`;
    else group = `<b>${safe(grp)}</b>${Number(t.group_cost) > 0 ? ' за всю группу' : ''}`;
    let split = '';
    if (grp !== null && !t.group_quote_stale && Number(t.group_cost) > 0) {
      if (t.split_rule === 'custom') split = `<dt>Как делится</dt><dd>${safe(t.split_note)}<br><span class="small muted">Сумму на участника рассчитывает продавец по этому правилу.</span></dd>`;
      else split = `<dt>Как делится</dt><dd>Поровну между получателями в общей точке.<br>${t.per_recipient !== null && t.per_recipient !== undefined ? `Сейчас ${people(n)} → <b>${rub(t.per_recipient)} с участника</b>. Сумма изменится, если изменится число получателей.` : '<span class="small muted">Сумма на участника появится, когда участники выберут общую точку.</span>'}</dd>`;
    }
    return `<article class="card delivery-term-v117" data-delivery-term-v117="${safe(t.seller_id)}">
      <b>${t.mine ? 'Ваши условия доставки' : 'Условия продавца ' + (index + 1)}</b>
      <dl class="delivery-dl-v117">
        <dt>Цена товара</dt><dd>${prices.length ? prices.map(safe).join('<br>') : '<span class="small muted">см. предложения продавцов ниже</span>'}<br><span class="small muted">Доставка в цену товара не входит.</span></dd>
        <dt>Индивидуальная доставка</dt><dd>${ind === null ? '<span class="delivery-unknown-v117">не указана</span>' : `<b>${safe(ind)}</b>${Number(t.individual_cost) > 0 ? ' за каждого участника' : ''}`}</dd>
        <dt>Доставка в общую точку</dt><dd>${group}</dd>
        ${split}
        <dt>Срок и условия получения</dt><dd>${t.receive_terms ? safe(t.receive_terms).replace(/\n/g, '<br>') : '<span class="delivery-unknown-v117">не указаны</span>'}</dd>
      </dl>
      ${t.confirmed_count !== null && t.confirmed_count !== undefined ? `<p class="small muted">Действующих подтверждений участников: ${Number(t.confirmed_count)}.</p>` : ''}
      ${stateMarkup(s, t)}
    </article>`;
  }
  function sellerFormMarkup(s) {
    const t = (s.terms || []).find(item => item.mine) || {}, hasPoint = !!s.point;
    const value = x => x === null || x === undefined ? '' : String(x);
    return `<form class="delivery-form-v117" data-delivery-terms-form-v117>
      <label><span class="fieldlabel">Индивидуальная доставка, ₽ за участника</span><input class="field" name="individual_cost" inputmode="decimal" maxlength="10" value="${safe(value(t.individual_cost))}" placeholder="Пусто — не указана, 0 — бесплатно"></label>
      <label><span class="fieldlabel">Доставка в общую точку, ₽ за всю группу</span><input class="field" name="group_cost" inputmode="decimal" maxlength="11" value="${hasPoint && !t.group_quote_stale ? safe(value(t.group_cost)) : ''}" ${hasPoint ? '' : 'disabled'} placeholder="${hasPoint ? 'Пусто — не указана, 0 — бесплатно' : 'Организатор ещё не предложил точку'}"></label>
      <fieldset class="delivery-split-v117"><legend class="fieldlabel">Как делится общая стоимость</legend>
        <label class="growth-check"><input type="radio" name="split_rule" value="equal"${t.split_rule === 'custom' ? '' : ' checked'}> Поровну между получателями в точке</label>
        <label class="growth-check"><input type="radio" name="split_rule" value="custom"${t.split_rule === 'custom' ? ' checked' : ''}> Иначе — опишу правило</label>
        <input class="field" name="split_note" maxlength="300" value="${safe(t.split_note || '')}" placeholder="Например: организатор платит половину, остальное поровну"${t.split_rule === 'custom' ? '' : ' hidden'}>
      </fieldset>
      <label><span class="fieldlabel">Срок и условия получения</span><textarea class="field" name="receive_terms" maxlength="500" placeholder="Когда отправите, сколько товар ждёт в точке, что нужно при получении">${safe(t.receive_terms || '')}</textarea></label>
      <p class="small muted">Пустая стоимость показывается участникам как «не указана», а не как ноль. Изменение стоимости или условий снимает подтверждения участников, которых оно касается. Телефоны и ссылки не указывайте.</p>
      <p class="notice small" role="alert" data-delivery-error-v117 hidden></p>
      <div class="delivery-actions-v117"><button class="btn" type="submit">Сохранить условия</button><button class="btn ghost" type="button" data-delivery-cancel-v117>Отмена</button></div></form>`;
  }
  function render(id) {
    const box = host(id), s = view.get(id); if (!box || !s) return;
    const terms = s.terms || [], mineTerms = terms.find(t => t.mine);
    let html = `<h3>Получение и доставка</h3><p class="notice small">${safe(s.notice || 'Договорённость о доставке не оформляет заказ и оплату.')}</p>`;
    html += pointMarkup(s) + choiceMarkup(s);
    html += '<div class="delivery-block-v117"><h4>Стоимость и условия доставки</h4><p class="small muted">Три разные суммы: цена товара за штуку, доставка за одного участника и доставка за всю группу.</p>';
    html += terms.length ? terms.map((t, index) => termMarkup(s, t, index)).join('') : '<p class="small muted">Продавцы ещё не указали условия доставки. Пока стоимость неизвестна — она не равна нулю.</p>';
    if (s.is_seller && s.editable) html += open.form === 'terms' ? sellerFormMarkup(s) : `<div class="delivery-actions-v117"><button class="btn ghost" type="button" data-delivery-open-v117="terms">${mineTerms ? 'Изменить мои условия доставки' : 'Указать условия доставки'}</button></div>`;
    html += '</div>';
    if (!s.editable) html += '<p class="small muted">Сбор завершён — условия получения больше не меняются.</p>';
    html += '<button class="mini-link" type="button" data-delivery-refresh-v117>Обновить условия получения</button>';
    box.innerHTML = html; box.dataset.loaded = '1';
  }
  function fail(box, error, retry = true) {
    const text = error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'нет связи с сервером';
    box.innerHTML = `<h3>Получение и доставка</h3><p class="notice small" role="alert">Не удалось загрузить условия получения: ${safe(text)}</p>${retry ? '<button class="btn ghost" type="button" data-delivery-refresh-v117>Повторить</button>' : ''}`;
  }
  async function load(id) {
    const box = host(id); if (!box) return;
    try {
      const s = await call('get', { campaign_id: id });
      /* Пустой ответ вместо условий: раздел не показываем, остальная карточка работает как раньше. */
      if (!s) { host(id)?.remove(); return; }
      view.set(id, s); if (host(id)) render(id);
    }
    catch (error) {
      const now = host(id); if (!now) return;
      /* Сервер без функции доставки (откат серверной части): раздел просто не показываем. */
      if (error?.code === 'PGRST202' || /Could not find the function|function .* does not exist/i.test(error?.message || '')) { now.remove(); return; }
      fail(now, error);
    }
  }
  let busy = false;
  async function act(id, action, data, done, form = null) {
    if (busy) return;
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const box = host(id), buttons = box ? [...box.querySelectorAll('button')] : [], states = buttons.map(button => button.disabled);
    const errorBox = form?.querySelector('[data-delivery-error-v117]');
    busy = true; buttons.forEach(button => { button.disabled = true; }); if (errorBox) errorBox.hidden = true;
    try {
      const s = await call(action, { campaign_id: id, ...data });
      if (!s) throw new Error('Сервер вернул пустой ответ. Повторите попытку.');
      view.set(id, s); if (form) open = { id, form: null };
      if (host(id)) render(id);
      if (done) say(typeof done === 'function' ? done(s) : done);
    } catch (error) {
      const text = error?.message && !/fetch|network|load failed/i.test(error.message) ? error.message : 'Нет связи с сервером. Повторите — действие не задвоится.';
      if (errorBox && errorBox.isConnected) { errorBox.hidden = false; errorBox.textContent = text; }
      say(text);
      buttons.forEach((button, index) => { if (button.isConnected) button.disabled = states[index]; });
      /* Условия могли измениться, пока человек смотрел на экран: показываем актуальные. */
      if (error?.code === '40001' || /изменились|изменилось/i.test(error?.message || '')) { busy = false; await load(id); }
    } finally { busy = false; }
  }

  /* ---------- События ---------- */
  document.addEventListener('click', event => {
    const box = event.target.closest?.('[data-delivery-v117]'); if (!box) return;
    const id = box.dataset.deliveryV117, target = event.target.closest('button'); if (!target) return;
    if (target.matches('[data-delivery-refresh-v117]')) { box.innerHTML = '<h3>Получение и доставка</h3><div class="loader">Загружаем условия получения…</div>'; void load(id); }
    else if (target.matches('[data-delivery-open-v117]')) { open = { id, form: target.dataset.deliveryOpenV117 }; render(id); box.querySelector('form input, form textarea')?.focus(); }
    else if (target.matches('[data-delivery-cancel-v117]')) { open = { id, form: null }; render(id); }
    else if (target.matches('[data-delivery-choose-v117]')) {
      const method = target.dataset.deliveryChooseV117;
      void act(id, 'choose', { method }, method === 'pickup' ? 'Вы выбрали общую точку. Это не заказ и не оплата.' : method === 'individual' ? 'Вы выбрали индивидуальную доставку. Это не заказ и не оплата.' : 'Способ получения пока не выбран');
    }
    else if (target.matches('[data-delivery-clear-v117]')) { if (confirm('Убрать общую точку? Участники, выбравшие её, вернутся к «пока не определился».')) void act(id, 'point_clear', {}, 'Общая точка убрана'); }
    else if (target.matches('[data-delivery-confirm-v117]')) void act(id, 'confirm', { seller_id: target.dataset.deliveryConfirmV117, fingerprint: target.dataset.fingerprint }, 'Условия доставки подтверждены. Это не заказ и не оплата.');
    else if (target.matches('[data-delivery-unconfirm-v117]')) void act(id, 'unconfirm', { seller_id: target.dataset.deliveryUnconfirmV117 }, 'Подтверждение отменено');
  });
  document.addEventListener('change', event => {
    const form = event.target.closest?.('[data-delivery-terms-form-v117]'); if (!form || event.target.name !== 'split_rule') return;
    form.elements.split_note.hidden = form.elements.split_rule.value !== 'custom';
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('[data-delivery-point-form-v117], [data-delivery-terms-form-v117]'); if (!form) return;
    event.preventDefault();
    const box = form.closest('[data-delivery-v117]'), id = box?.dataset.deliveryV117; if (!id) return;
    const f = new FormData(form), text = name => String(f.get(name) || '').trim();
    if (form.matches('[data-delivery-point-form-v117]')) {
      if (!form.reportValidity()) return;
      void act(id, 'point_set', { area: text('area'), place: text('place') }, s => s.changed ? 'Общая точка сохранена' : 'Точка уже сохранена — изменений нет', form);
    } else {
      const number = name => text(name).replace(/\s+/g, '').replace(',', '.');
      const rule = f.get('split_rule') === 'custom' ? 'custom' : 'equal';
      void act(id, 'terms_set', { individual_cost: number('individual_cost'), group_cost: form.elements.group_cost.disabled ? '' : number('group_cost'), split_rule: rule, split_note: rule === 'custom' ? text('split_note') : '', receive_terms: text('receive_terms') }, s => s.changed ? 'Условия доставки сохранены' : 'Условия уже сохранены — изменений нет', form);
    }
  });

  if (typeof showCrowdV200 === 'function') {
    const base = showCrowdV200;
    showCrowdV200 = function (id) {
      const result = base.apply(this, arguments);
      try {
        const detail = document.querySelector('#modal .crowd-detail-v52');
        if (detail && campaign(id) && !host(id)) {
          const box = document.createElement('section');
          box.className = 'crowd-delivery-v117'; box.dataset.deliveryV117 = id;
          box.innerHTML = '<h3>Получение и доставка</h3><div class="loader">Загружаем условия получения…</div>';
          const anchor = detail.querySelector('.crowd-terms-v52');
          if (anchor) anchor.before(box); else detail.append(box);
          if (open.id !== id) open = { id, form: null };
          void load(id);
        }
      } catch (error) { console.warn('delivery-v117', error); }
      return result;
    };
  }
  window.gimiDeliveryV117 = { load, view };
})();

;
/* match-v117.js */
/* Гими v117 — объединение похожих желаний.
   После заполнения желания (в проверке перед публикацией) и в карточке своего желания показываются подходящие
   открытые совместные покупки и похожие желания — с объяснением простыми словами. Подбор делает сервер
   по категории, бренду, модели, характеристикам, городу или доставке и разрешённым альтернативам, без внешних
   сервисов. Никто не объединяется автоматически: вступить, создать группу или остаться с отдельным желанием
   человек решает сам; приглашённый автор принимает приглашение только своим ответом. Группа создаётся прежней
   формой и прежней серверной функцией: та же квота, а ключ создания закреплён за желанием на сервере, поэтому
   повтор запроса не создаёт вторую группу. */
(() => {
  'use strict';
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const rub = value => typeof money === 'function' ? money(value) : Number(value).toLocaleString('ru-RU') + ' ₽';
  const day = value => { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : ''; };
  const DISMISS = 'gimi-match-separate-v117';
  const ERRORS = [[/Group full/i, 'Группа уже набрана'], [/Group closed|Group not open/i, 'Набор в группу завершён'], [/Seller who bid/i, 'Вы участвуете в этой группе как продавец'], [/Account suspended/i, 'Аккаунт ограничен'], [/Login required/i, 'Войдите в аккаунт'], [/Daily group limit/i, 'За сутки можно создать не больше трёх групп']];
  const message = error => { const text = error?.message || ''; if (!text || /fetch|network|load failed/i.test(text)) return 'Нет связи с сервером. Повторите — действие не задвоится.'; return ERRORS.find(([pattern]) => pattern.test(text))?.[1] || text; };
  const cache = new Map(); // id желания → { data, at }
  const current = id => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === 'request:' + id;

  async function rpc(action, data) {
    const { data: result, error } = await db.rpc('gimi_wish_match_v117', { p_action: action, p_data: data });
    if (error) throw error;
    /* Пустой ответ — не данные: вызывающий код обрабатывает это как обычную ошибку запроса. */
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повторите попытку.');
    return result;
  }
  const dismissed = () => { try { return JSON.parse(localStorage.getItem(DISMISS) || '{}') || {}; } catch { return {}; } };
  const setDismissed = (id, on) => { try { const map = dismissed(); if (on) map[id] = Date.now(); else delete map[id]; const keys = Object.keys(map).sort((a, b) => map[b] - map[a]).slice(0, 100); localStorage.setItem(DISMISS, JSON.stringify(Object.fromEntries(keys.map(key => [key, map[key]])))); } catch {} };
  const crowdLink = id => { const url = new URL(location.href.split('#')[0]); url.search = '?crowd=' + id; return url.toString(); };

  /* ---------- Общая разметка ---------- */
  const reasons = list => Array.isArray(list) && list.length ? `<p class="small match-why-v117"><span class="muted">Почему подходит:</span> ${list.map(safe).join('; ')}.</p>` : '';
  const groupMeta = g => [g.city, `${Number(g.members) || 0} из ${Number(g.target_size) || 0} участников`, g.ends_at ? 'сбор до ' + day(g.ends_at) : '', g.wanted_price ? 'желаемая цена ' + rub(g.wanted_price) + ' за штуку' : ''].filter(Boolean).map(safe).join(' · ');
  function groupCard(g, draft) {
    const view = draft ? `<a class="btn ghost" href="${safe(crowdLink(g.id))}" target="_blank" rel="noopener">Посмотреть группу</a>` : `<button class="btn ghost" type="button" data-match-view-group-v117="${safe(g.id)}">Посмотреть группу</button>`;
    const join = g.creator ? '<span class="chip">Вы организатор</span>' : g.joined ? '<span class="chip green">Вы уже участвуете</span>' : `<button class="btn" type="button" data-match-join-v117="${safe(g.id)}" data-title="${safe(g.title)}">Присоединиться</button>`;
    return `<article class="card match-card-v117"><span class="chip">Совместная покупка</span><b>${safe(g.title)}</b><p class="small muted">${groupMeta(g)}</p>${reasons(g.reasons)}<div class="match-actions-v117">${view}${join}</div></article>`;
  }
  function wishCard(w, draft, myGroup) {
    let action = '';
    if (!draft) {
      action = `<button class="btn ghost" type="button" data-match-view-wish-v117="${safe(w.id)}">Посмотреть желание</button>`;
      if (myGroup?.open) action += w.invited ? '<span class="chip">Приглашение отправлено</span>' : `<button class="btn ghost" type="button" data-match-invite-v117="${safe(w.id)}">Пригласить в мою группу</button>`;
    }
    return `<article class="card match-card-v117"><span class="chip">Похожее желание</span><b>${safe(w.title)}</b><p class="small muted">${safe(w.city)}${w.budget ? ' · бюджет до ' + safe(rub(w.budget)) : ''}</p>${reasons(w.reasons)}${action ? `<div class="match-actions-v117">${action}</div>` : ''}</article>`;
  }

  /* ---------- Карточка своего желания ---------- */
  function wishMarkup(id, data) {
    const groups = data.groups || [], wishes = data.wishes || [], invites = data.invites || [], mine = data.my_group, hidden = !!dismissed()[id];
    let html = '<h3>Купить вместе</h3>';
    for (const invite of invites) html += `<article class="card match-card-v117 match-invite-v117"><span class="chip green">Приглашение</span><b>Вас приглашают в совместную покупку «${safe(invite.group.title)}»</b><p class="small muted">${groupMeta(invite.group)}</p><p class="small">Решение за вами. Желание останется вашим и не изменится, даже если вы вступите в группу.</p><div class="match-actions-v117"><button class="btn ghost" type="button" data-match-view-group-v117="${safe(invite.group.id)}">Посмотреть группу</button><button class="btn" type="button" data-match-accept-v117="${safe(invite.id)}">Принять приглашение</button><button class="btn ghost" type="button" data-match-decline-v117="${safe(invite.id)}">Отклонить</button></div></article>`;
    if (mine) html += `<article class="card match-card-v117"><span class="chip">Ваша группа</span><b>${safe(mine.title)}</b><p class="small muted">Создана на основе этого желания · ${Number(mine.members) || 0} из ${Number(mine.target_size) || 0} участников · ${mine.open ? 'набор открыт' : 'набор завершён'}</p><div class="match-actions-v117"><button class="btn ghost" type="button" data-match-view-group-v117="${safe(mine.id)}">Открыть мою группу</button></div></article>`;
    if (!data.active) return html + (invites.length || mine ? '' : '<p class="small muted">Подбор доступен для открытого желания без выбранного продавца.</p>');
    if (hidden) return html + `<p class="small muted">Вы решили продолжить с отдельным желанием — варианты объединения скрыты.</p><button class="mini-link" type="button" data-match-show-v117>Показать варианты объединения</button>`;
    if (groups.length) html += `<p class="small muted">Подходящие открытые совместные покупки:</p>${groups.map(g => groupCard(g, false)).join('')}`;
    if (wishes.length) html += `<p class="small muted">Похожие желания других покупателей${mine?.open ? ' — их авторов можно пригласить в вашу группу' : ''}:</p>${wishes.map(w => wishCard(w, false, mine)).join('')}`;
    if (!groups.length && !wishes.length) html += '<p class="small muted">Похожих совместных покупок и желаний пока нет. Можно собрать группу самому — вместе продавцы дают цену ниже.</p>';
    html += '<div class="match-actions-v117 match-main-actions-v117">';
    if (!mine?.open) html += '<button class="btn ghost" type="button" data-match-create-v117>Создать совместную покупку на основе желания</button>';
    html += '<button class="btn ghost" type="button" data-match-separate-v117>Продолжить с отдельным желанием</button></div>';
    html += '<p class="small muted">Никто не объединяется автоматически. Это желание остаётся вашим и открытым, пока вы сами не решите иначе. Подбор не расходует публикации.</p>';
    return html;
  }
  const pending = new Map();
  /* mark — состояние желания на момент чтения (статус и наличие сделки): изменилось — читаем заново. */
  function loadWish(id, fresh = false, mark = '') {
    const cached = cache.get(id);
    if (cached && !fresh && cached.mark === mark && Date.now() - cached.at < 20000) return Promise.resolve(cached.data);
    if (pending.has(id)) return pending.get(id);
    const task = (async () => {
      const data = await rpc('suggest', { request_id: id });
      cache.set(id, { data, at: Date.now(), mark });
      return data;
    })().finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }
  async function decorateWish(id, fresh = false) {
    const host = document.getElementById('modal'), request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!host || !request || !user || request.buyer_id !== user.id || !current(id)) return;
    let data;
    const hasDeal = typeof deals !== 'undefined' && deals.some(item => item.request_id === id);
    try { data = await loadWish(id, fresh, request.status + (hasDeal ? ':deal' : '')); } catch { return; }
    if (!current(id)) return;
    const old = host.querySelector('[data-match-v117]');
    const worth = data.active || (data.invites || []).length || data.my_group;
    if (!worth) { old?.remove(); return; }
    const state = JSON.stringify([data, !!dismissed()[id]]);
    if (old?.dataset.matchState === state) return;
    const box = document.createElement('section');
    box.className = 'match-v117'; box.dataset.matchV117 = id; box.dataset.matchState = state;
    box.innerHTML = wishMarkup(id, data);
    if (old) { old.replaceWith(box); return; }
    const anchor = host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box); else host.append(box);
  }
  async function openWish(id) {
    try {
      if (typeof requests !== 'undefined' && !requests.some(item => item.id === id)) {
        const { data, error } = await db.from('requests').select('id,buyer_id,title,description,category,city,budget,status,created_at,is_hidden,image_paths,revision,valid_for_days,expires_at,last_confirmed_at,expired_at,quantity').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data || data.is_hidden) return say('Это желание уже недоступно');
        requests.push(data);
      }
      showRequest(id);
    } catch (error) { say(message(error)); }
  }

  /* ---------- Действия ---------- */
  let busy = false;
  async function guarded(button, work) {
    if (busy) return;
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    busy = true; if (button) button.disabled = true;
    try { await work(() => typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp)); }
    catch (error) { say(message(error)); }
    finally { busy = false; if (button?.isConnected) button.disabled = false; }
  }
  function joinGroup(button, groupId, wishId) {
    const title = button.dataset.title || 'группе';
    if (!confirm(`Присоединиться к совместной покупке «${title}»?\n\nЭто сбор интереса, а не заказ и не оплата. Ваше желание останется открытым и вашим.`)) return;
    return guarded(button, async alive => {
      const { error } = await db.rpc('hochu_crowd_membership_v200', { p_campaign_id: groupId, p_join: true });
      if (error) throw error;
      if (!alive()) return;
      try { if (typeof crowdHomeTimeV43 !== 'undefined') crowdHomeTimeV43 = 0; } catch {}
      say('Вы присоединились к группе. Желание осталось открытым — решать, что с ним делать, вам.');
      if (wishId) { cache.delete(wishId); await decorateWish(wishId, true); }
      else { const card = button.closest('.match-card-v117'); if (card) button.outerHTML = '<span class="chip green">Вы уже участвуете</span>'; }
    });
  }
  function fillCrowdForm(prefill, token, note) {
    if (typeof newCrowdV200 !== 'function') return;
    newCrowdV200();
    const form = document.getElementById('crowdFormV43');
    if (!form) return;
    try { if (token && typeof crowdDraftV43 !== 'undefined' && crowdDraftV43) crowdDraftV43.token = token; } catch {}
    const set = (field, value) => { if (field && value !== undefined && value !== null) { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); } };
    set(form.elements.title, String(prefill.title || '').slice(0, 120));
    try {
      const group = typeof categoryGroup === 'function' ? categoryGroup(prefill.category) : null, parent = form.elements.categoryParent, child = form.elements.categoryChild;
      if (group && parent) { parent.value = group[1]; changeCategoryPicker(parent, true); if (group[1] !== prefill.category && child) { child.value = prefill.category; changeCategoryPicker(child, false); } }
    } catch {}
    set(form.elements.city, String(prefill.city || '').slice(0, 100));
    /* Личные условия покупателя (способ получения, сроки) в описание группы не переносим. */
    let brand = '';
    const lines = String(prefill.description || '').split(/\r?\n/).filter(line => { if (/^(Получение|Желаемый срок|Срок покупки|Дата выбора срока):/.test(line)) return false; const match = line.match(/^Бренд \/ марка:\s*(.+)$/); if (match && form.elements.detail_brand) { brand = match[1].trim(); return false; } return true; });
    if (brand) set(form.elements.detail_brand, brand);
    set(form.elements.description, lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 900));
    form.dispatchEvent(new Event('change', { bubbles: true }));
    const banner = document.createElement('p');
    banner.className = 'notice small'; banner.dataset.matchBannerV117 = '';
    banner.textContent = note;
    form.prepend(banner);
  }
  function createFromWish(button, id) {
    return guarded(button, async alive => {
      const result = await rpc('group_token', { request_id: id });
      if (!alive()) return;
      if (result.existing) { say('По этому желанию уже есть ваша группа — открываем её'); if (typeof openCrowdV43 === 'function') await openCrowdV43(result.campaign_id); return; }
      cache.delete(id);
      fillCrowdForm(result.prefill || {}, result.token, 'Группа создаётся на основе вашего желания. Проверьте данные перед публикацией. Желание останется открытым и вашим; группа учитывается в месячном лимите как обычная публикация — один раз.');
    });
  }
  function invite(button, wishId, targetId) {
    const mine = cache.get(wishId)?.data?.my_group;
    if (!mine?.open) return say('Сначала создайте совместную покупку на основе желания');
    if (!confirm('Отправить автору этого желания приглашение в вашу группу?\n\nОн получит уведомление и сам решит, вступать или нет.')) return;
    return guarded(button, async alive => {
      const result = await rpc('invite', { campaign_id: mine.id, request_id: targetId });
      if (!alive()) return;
      say(result.status === 'member' ? 'Этот человек уже участвует в вашей группе' : result.status === 'declined' ? 'Автор уже отклонил приглашение в эту группу' : result.already ? 'Приглашение уже отправлено' : 'Приглашение отправлено. Автор решит сам.');
      cache.delete(wishId); await decorateWish(wishId, true);
    });
  }
  function respond(button, wishId, inviteId, accept) {
    if (accept && !confirm('Принять приглашение и вступить в группу?\n\nЭто сбор интереса, а не заказ и не оплата. Ваше желание останется открытым и вашим.')) return;
    return guarded(button, async alive => {
      const result = await rpc('respond', { invite_id: inviteId, accept });
      if (!alive()) return;
      try { if (typeof crowdHomeTimeV43 !== 'undefined') crowdHomeTimeV43 = 0; } catch {}
      say(result.status === 'accepted' ? 'Вы вступили в группу. Желание осталось открытым.' : 'Приглашение отклонено');
      cache.delete(wishId); await decorateWish(wishId, true);
    });
  }
  document.addEventListener('click', event => {
    const target = event.target.closest?.('button'); if (!target) return;
    const box = target.closest('[data-match-v117]'), draft = target.closest('[data-match-draft-v117]');
    if (!box && !draft) return;
    const wishId = box?.dataset.matchV117 || null;
    if (target.dataset.matchViewGroupV117) { if (typeof openCrowdV43 === 'function') void openCrowdV43(target.dataset.matchViewGroupV117); }
    else if (target.dataset.matchViewWishV117) void openWish(target.dataset.matchViewWishV117);
    else if (target.dataset.matchJoinV117) void joinGroup(target, target.dataset.matchJoinV117, wishId);
    else if (target.dataset.matchInviteV117 && wishId) void invite(target, wishId, target.dataset.matchInviteV117);
    else if (target.dataset.matchAcceptV117 && wishId) void respond(target, wishId, target.dataset.matchAcceptV117, true);
    else if (target.dataset.matchDeclineV117 && wishId) void respond(target, wishId, target.dataset.matchDeclineV117, false);
    else if (target.matches('[data-match-create-v117]') && wishId) void createFromWish(target, wishId);
    else if (target.matches('[data-match-separate-v117]')) {
      if (wishId) { setDismissed(wishId, true); void decorateWish(wishId); say('Хорошо, желание остаётся отдельным'); }
      else if (draft) { draft.remove(); document.getElementById('wishPublishConfirmV42')?.focus(); }
    }
    else if (target.matches('[data-match-show-v117]') && wishId) { setDismissed(wishId, false); void decorateWish(wishId); }
    else if (target.matches('[data-match-crowd-draft-v117]') && draft) {
      const prefill = draft.matchDraftV117;
      if (!prefill || !confirm('Открыть форму совместной покупки с этими данными?\n\nЧерновик желания сохранится на этом устройстве. Ничего не опубликуется, пока вы не подтвердите.')) return;
      fillCrowdForm(prefill, null, 'Данные перенесены из черновика желания. Проверьте их перед публикацией группы. Само желание не опубликовано — черновик сохранён на этом устройстве.');
    }
  });

  /* ---------- Проверка перед публикацией: подбор по черновику ---------- */
  async function suggestDraft(form, preview) {
    const f = new FormData(form), category = String(f.get('category') || '');
    let description = '';
    try { description = typeof requestDescription === 'function' ? requestDescription(f, category) : String(f.get('description') || ''); } catch { return; }
    const draft = { title: String(f.get('title') || '').trim(), category, city: String(f.get('city') || '').trim(), description, alt_options: f.getAll('alt_v117') };
    if (draft.title.length < 4 || !draft.category || !draft.city) return;
    let data;
    try { data = await rpc('suggest', draft); } catch { return; }
    const box = preview.box;
    if (typeof wishPreviewV42 === 'undefined' || wishPreviewV42 !== preview || !box?.isConnected || box.querySelector('[data-match-draft-v117]')) return;
    const groups = data.groups || [], wishes = data.wishes || [];
    if (!groups.length && !wishes.length) return;
    const section = document.createElement('section');
    section.className = 'match-v117 match-draft-v117'; section.dataset.matchDraftV117 = '';
    section.matchDraftV117 = draft;
    section.innerHTML = `<h3>Похожее уже ищут</h3><p class="small muted">Подсказка перед публикацией. Она ничего не публикует и не расходует лимит.</p>${groups.map(g => groupCard(g, true)).join('')}${wishes.length ? `<p class="small muted">Похожие желания других покупателей:</p>${wishes.map(w => wishCard(w, true)).join('')}` : ''}<div class="match-actions-v117 match-main-actions-v117"><button class="btn ghost" type="button" data-match-crowd-draft-v117>Создать совместную покупку вместо желания</button><button class="btn ghost" type="button" data-match-separate-v117>Продолжить с отдельным желанием</button></div><p class="small muted">Никто не объединяется автоматически. После публикации желания можно создать группу на его основе и пригласить авторов похожих желаний — каждый решает сам.</p>`;
    (box.querySelector('.preview-actions-v42') || box.lastElementChild).before(section);
  }
  if (typeof submitRequestEditor === 'function') {
    const base = submitRequestEditor;
    submitRequestEditor = async function (event) {
      const result = await base.apply(this, arguments);
      try {
        const preview = typeof wishPreviewV42 !== 'undefined' ? wishPreviewV42 : null;
        if (user && preview?.form === event?.target && preview.box && !preview.box.querySelector('[data-match-draft-v117]')) void suggestDraft(event.target, preview);
      } catch {}
      return result;
    };
  }
  if (typeof showRequest === 'function') {
    const base = showRequest;
    showRequest = function (id) {
      const result = base.apply(this, arguments);
      for (const delay of [0, 340, 920]) setTimeout(() => { decorateWish(id).catch(() => {}); }, delay);
      return result;
    };
  }
  let lastUser = null;
  setInterval(() => { const now = typeof user !== 'undefined' && user ? user.id : null; if (now !== lastUser) { lastUser = now; cache.clear(); } }, 1500);
  window.gimiMatchV117 = { loadWish, decorateWish };
})();

;
/* availability-v119.js */
/* Гими v119 — наличие в предложении: «В наличии», «Под заказ», «Сейчас нет, ожидается».
   Продавец указывает предполагаемую дату или период поступления товара к себе и комментарий, может обновить срок
   или отметить поступление. Покупатель отвечает «Готов ждать» или «Нужен раньше» — это не выбор продавца.
   Данные и проверки на сервере (gimi_offer_availability_v119); здесь только показ и отправка.
   Старые предложения без данных показываются нейтрально: «Наличие уточняется». */
(() => {
  'use strict';
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const LABEL = { in_stock: 'В наличии', to_order: 'Под заказ', expected: 'Сейчас нет, ожидается' };
  const FROM_FORM = { 'В наличии': 'in_stock', 'Под заказ': 'to_order', 'Ожидается поставка': 'expected' };
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const TITLES = new Set(['Продавец изменил срок поступления', 'Товар поступил к продавцу', 'Продавец обновил наличие', 'Продавец указал наличие', 'Покупатель готов ждать', 'Покупателю нужно раньше']);
  const cache = new Map();   // id предложения → состояние с сервера
  const asked = new Map();   // id предложения → когда запрашивали
  let queue = new Set(), timer = null, unavailable = false, serverToday = '', lastUser = null;
  /* Смена аккаунта: чужие данные о наличии не остаются в памяти и не попадают в карточки. Проверяется при каждом показе. */
  const fresh = () => { const now = me(); if (now !== lastUser) { lastUser = now; cache.clear(); asked.clear(); queue.clear(); } };

  /* Даты приходят как ГГГГ-ММ-ДД и показываются как календарные: без пересчёта часовых поясов. */
  const parts = text => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '')); return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null; };
  function period(from, to) {
    const a = parts(from), b = parts(to);
    if (!a) return '';
    /* Внутри одной даты пробелы неразрывные: длинный период переносится только на тире. */
    const N = '\u00A0';
    if (!b || to === from) return `${a.d}${N}${MONTHS[a.m - 1]}${N}${a.y}`;
    if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
    if (a.y === b.y) return `${a.d}${N}${MONTHS[a.m - 1]} — ${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
    return `${a.d}${N}${MONTHS[a.m - 1]}${N}${a.y} — ${b.d}${N}${MONTHS[b.m - 1]}${N}${b.y}`;
  }
  const brief = item => item?.status === 'expected' ? `${LABEL.expected}: ${period(item.expected_from, item.expected_to)}` : LABEL[item?.status] || 'Наличие уточняется';
  const moment = iso => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const textTerm = offer => { try { return (typeof offerTerms === 'function' && offerTerms(offer).availability) || ''; } catch { return ''; } };
  const isGoods = offer => { try { const request = typeof requests !== 'undefined' ? requests.find(r => r.id === offer?.request_id) : null; return !request || typeof offerGoodsCategory !== 'function' || offerGoodsCategory(request.category); } catch { return true; } };
  const offerById = id => typeof offers !== 'undefined' ? offers.find(o => o.id === id) : null;
  const missing = error => ['PGRST202', '42883'].includes(error?.code) || /Could not find the function|does not exist/i.test(error?.message || '');
  const reason = error => {
    const text = String(error?.message || '');
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(text)) return 'Нет связи с сервером. Проверьте интернет и повторите — повтор безопасен.';
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повторите попытку.';
  };

  async function rpc(action, data) {
    const { data: result, error } = await db.rpc('gimi_offer_availability_v119', { p_action: action, p_data: data });
    if (error) throw error;
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повторите попытку.');
    return result;
  }
  function keep(item) { if (item?.offer_id) cache.set(item.offer_id, item); return item; }
  function want(id, force = false) {
    fresh();
    if (!me() || unavailable || !id) return;
    if (!force && Date.now() - (asked.get(id) || 0) < 30000) return;
    asked.set(id, Date.now()); queue.add(id);
    clearTimeout(timer); timer = setTimeout(flush, 40);
  }
  async function flush() {
    const ids = [...queue].slice(0, 60); queue = new Set([...queue].slice(60));
    if (!ids.length) return;
    const who = me();
    try {
      const result = await rpc('get', { offer_ids: ids });
      if (me() !== who) return;
      serverToday = result.today || serverToday;
      const got = new Set();
      for (const item of result.items || []) { keep(item); got.add(item.offer_id); }
      for (const id of ids) if (!got.has(id)) cache.set(id, { offer_id: id, status: null, role: null, active: false, history: [] });
      paint(ids);
    } catch (error) {
      if (missing(error)) { unavailable = true; for (const host of document.querySelectorAll('[data-avail-v119]')) host.hidden = true; }
      for (const id of ids) asked.delete(id);
    }
    if (queue.size) timer = setTimeout(flush, 40);
  }
  async function loadRequest(requestId) {
    fresh();
    if (!me() || unavailable || !requestId) return;
    const who = me();
    try {
      const result = await rpc('get', { request_id: requestId });
      if (me() !== who) return;
      serverToday = result.today || serverToday;
      for (const item of result.items || []) { keep(item); asked.set(item.offer_id, Date.now()); }
    } catch (error) { if (missing(error)) unavailable = true; }
  }

  /* ---------- Блок в карточке предложения ---------- */
  function answerArea(item) {
    if (item.status !== 'expected') return '';
    const now = period(item.expected_from, item.expected_to), answer = item.answer;
    const was = answer?.previous ? (answer.previous.status === 'expected' ? period(answer.previous.expected_from, answer.previous.expected_to) : (LABEL[answer.previous.status] || '').toLowerCase()) : '';
    if (item.role === 'seller') {
      if (!answer) return `<p class="avail-answer-v119 small">Покупатель ещё не ответил, готов ли ждать.</p>`;
      if (answer.stale) return `<p class="avail-answer-v119 small"><b>Ждём подтверждения покупателя.</b> На прежний срок${was ? ' (' + safe(was) + ')' : ''} он ответил: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}. После изменения срока ответ нужно подтвердить заново.</p>`;
      return `<p class="avail-answer-v119 small"><b>${answer.answer === 'wait' ? 'Покупатель готов ждать' : 'Покупателю нужно раньше'}</b> · ответ от ${safe(moment(answer.answered_at))}. Это не выбор продавца.</p>`;
    }
    if (item.role !== 'buyer') return '';
    const buttons = (first = 'Готов ждать') => `<div class="avail-actions-v119"><button type="button" class="btn small" data-avail-act="wait">${first}</button><button type="button" class="btn ghost small" data-avail-act="sooner">Нужен раньше</button></div>`;
    const hint = '<p class="small muted">Ответ увидит продавец. Это не выбор продавца и не покупка.</p>';
    if (!item.active) return answer && !answer.stale ? `<p class="avail-answer-v119 small">Ваш ответ: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}.</p>` : '';
    if (item.overdue) return `<p class="avail-answer-v119 small">Ответить можно будет, когда продавец уточнит дату.</p><div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="chat">Спросить продавца в чате</button></div>`;
    if (answer?.stale) return `<div class="notice small avail-changed-v119" role="status"><b>Продавец изменил срок.</b> Было: ${safe(was || 'не указано')} → стало: ${safe(now)}.<br>${answer.answer === 'wait' ? 'Вы отвечали «Готов ждать» на прежний срок. Подтвердите, что ждать по-прежнему удобно.' : 'Вы отвечали «Нужен раньше» на прежний срок. Подходит ли новый?'}</div>${buttons(answer.answer === 'wait' ? 'Подтверждаю: готов ждать' : 'Готов ждать')}${hint}`;
    if (answer) return `<p class="avail-answer-v119 small"><b>Ваш ответ: ${answer.answer === 'wait' ? 'готов ждать' : 'нужен раньше'}.</b> Продавец его видит.</p><div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="${answer.answer === 'wait' ? 'sooner' : 'wait'}">${answer.answer === 'wait' ? 'Изменить: нужен раньше' : 'Изменить: готов ждать'}</button></div>${hint}`;
    return `<p class="avail-answer-v119 small"><b>Подходит ли вам срок?</b></p>${buttons()}${hint}`;
  }
  function manageArea(item, offer) {
    if (item.role !== 'seller' || !item.active) return '';
    const overdue = item.overdue ? '<p class="small avail-answer-v119">Обновите дату или отметьте, что товар поступил — покупатель видит, что срок требует уточнения.</p>' : '';
    return `${overdue}<div class="avail-actions-v119"><button type="button" class="btn ghost small" data-avail-act="edit">${item.status ? (item.status === 'expected' ? 'Изменить срок' : 'Изменить наличие') : 'Указать наличие'}</button>${item.status === 'expected' ? '<button type="button" class="btn small" data-avail-act="arrived">Товар поступил</button>' : ''}</div>`;
  }
  function inner(offer) {
    const item = cache.get(offer.id), fallback = textTerm(offer);
    if (!item) return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><span>Наличие: ${safe(fallback || 'уточняется')}</span></div>`;
    if (!item.status) {
      return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><span>${fallback ? 'Наличие: ' + safe(fallback === 'Ожидается поставка' ? 'ожидается, срок уточняется' : fallback.toLowerCase()) : 'Наличие уточняется'}</span></div>${item.role === 'buyer' && item.active && !fallback ? '<p class="small muted">Продавец не указал, есть ли товар. Спросите в чате.</p>' : ''}${manageArea(item, offer)}`;
    }
    const expected = item.status === 'expected';
    const agreed = item.agreed && (item.agreed.status !== item.status || item.agreed.expected_from !== item.expected_from || item.agreed.expected_to !== item.expected_to)
      ? `<p class="small muted">При выборе продавца было: ${safe(brief(item.agreed).toLowerCase())}.</p>` : '';
    return `<div class="avail-head-v119"><span class="avail-dot-v119" aria-hidden="true"></span><b>${LABEL[item.status]}</b>${item.status === 'in_stock' && item.arrived_at ? `<span class="small muted"> · поступил ${safe(moment(item.arrived_at))}</span>` : ''}</div>
      ${expected ? `<p class="avail-term-v119">Предполагаемая дата поступления к продавцу: <b>${safe(period(item.expected_from, item.expected_to))}</b></p>` : ''}
      ${expected && item.overdue ? '<p class="notice small avail-overdue-v119" role="status"><b>Срок поступления требует уточнения.</b> Указанная дата прошла, продавец её ещё не обновил.</p>' : ''}
      ${expected ? '<p class="small muted">Дата предполагаемая и может измениться. Это срок поступления товара к продавцу, а не доставки вам — получение и доставка указаны в условиях предложения.</p>' : ''}
      ${item.note ? `<p class="avail-note-v119 small"><span class="muted">Комментарий продавца:</span> ${safe(item.note)}</p>` : ''}
      ${agreed}${answerArea(item)}${manageArea(item, offer)}
      ${item.history?.length > 1 ? '<button type="button" class="mini-link" data-avail-act="history">История наличия</button>' : ''}`;
  }
  const stateName = id => { const item = cache.get(id); return !item?.status ? 'unknown' : item.status === 'expected' && item.overdue ? 'overdue' : item.status; };
  function hostMarkup(offer) {
    return `<section class="avail-v119" data-avail-v119="${safe(offer.id)}" data-state="${stateName(offer.id)}" aria-label="Наличие товара">${inner(offer)}</section>`;
  }
  function paint(ids) {
    for (const id of ids) {
      const offer = offerById(id) || { id };
      for (const host of document.querySelectorAll(`[data-avail-v119="${CSS.escape(id)}"]`)) {
        const item = cache.get(id);
        if (!item?.status && !textTerm(offer) && !isGoods(offer)) { host.hidden = true; continue; }
        host.hidden = false; host.dataset.state = stateName(id); host.innerHTML = inner(offer);
        /* Точные данные показаны блоком: строку «Наличие» из текста описания в этой карточке не дублируем. */
        if (item?.status) for (const row of host.closest('[data-offer-id]')?.querySelectorAll('.spec-list-v51 > div') || []) if (row.querySelector('dt')?.textContent.trim() === 'Наличие') row.remove();
      }
      for (const cell of document.querySelectorAll(`[data-avail-cell-v119="${CSS.escape(id)}"]`)) cell.innerHTML = cellMarkup(offer);
      for (const line of document.querySelectorAll(`[data-avail-select-v119="${CSS.escape(id)}"]`)) line.outerHTML = selectMarkup(offer);
    }
  }
  if (typeof compactOfferCardV34 === 'function') {
    const base = compactOfferCardV34;
    compactOfferCardV34 = function (offer) {
      const html = base.apply(this, arguments);
      fresh();
      if (!offer?.id || typeof html !== 'string' || unavailable || !me()) return html;
      try {
        want(offer.id);
        if (!cache.get(offer.id)?.status && !textTerm(offer) && !isGoods(offer)) return html;
        const template = document.createElement('template'); template.innerHTML = html;
        const card = template.content.firstElementChild; if (!card) return html;
        const block = document.createElement('template'); block.innerHTML = hostMarkup(offer);
        const anchor = card.querySelector('[data-alt-flag-v117]') || card.querySelector('.offer-brief-v59');
        if (anchor) anchor.after(block.content.firstElementChild); else card.prepend(block.content.firstElementChild);
        /* Точные данные о наличии уже показаны блоком выше: строку из текста описания не дублируем. */
        if (cache.get(offer.id)?.status) for (const row of card.querySelectorAll('.spec-list-v51 > div')) if (row.querySelector('dt')?.textContent.trim() === 'Наличие') row.remove();
        return card.outerHTML;
      } catch { return html; }
    };
  }

  /* ---------- Действия в блоке ---------- */
  const armed = new WeakMap();
  async function act(button) {
    const host = button.closest('[data-avail-v119]'), id = host?.dataset.availV119, action = button.dataset.availAct;
    if (!id || !action) return;
    if (action === 'chat') { if (typeof openChat === 'function') openChat(id); return; }
    if (action === 'history') return openHistory(id);
    if (action === 'edit') return openEditor(id);
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const item = cache.get(id); if (!item) return;
    if (action === 'arrived' && armed.get(button) !== true) {
      /* Подтверждение вторым нажатием: отметка сразу уйдёт покупателю уведомлением. */
      armed.set(button, true); button.textContent = 'Подтвердить: товар поступил'; button.setAttribute('aria-live', 'polite');
      setTimeout(() => { if (button.isConnected && armed.get(button)) { armed.delete(button); button.textContent = 'Товар поступил'; } }, 7000);
      return;
    }
    const buttons = [...host.querySelectorAll('button')]; buttons.forEach(b => { b.disabled = true; });
    host.setAttribute('aria-busy', 'true');
    const who = me();
    try {
      const result = action === 'arrived'
        ? await rpc('arrived', { offer_id: id })
        : await rpc('answer', { offer_id: id, answer: action, term_revision: item.term_revision });
      if (me() !== who) return;
      keep(result); paint([id]);
      say(action === 'arrived' ? (result.changed ? 'Отмечено: товар поступил. Покупатель получит уведомление' : 'Поступление уже отмечено')
        : result.changed ? 'Ответ отправлен продавцу' : 'Ответ уже сохранён');
    } catch (error) {
      if (me() !== who) return;
      if (error?.code === '40001') { say(reason(error)); asked.delete(id); want(id, true); }
      else { say(reason(error)); if (host.isConnected) { host.removeAttribute('aria-busy'); buttons.forEach(b => { b.disabled = false; }); } }
      return;
    }
    host.removeAttribute('aria-busy');
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-avail-act]');
    if (button && !button.disabled) { event.preventDefault(); act(button); }
  });

  /* ---------- Продавец: правка наличия ---------- */
  function fieldsMarkup(item, prefix = 'avail') {
    const status = item?.status || '';
    return `<label class="fieldset" style="display:block"><span class="fieldlabel">Наличие</span><select class="field" name="${prefix}_status" required>
        <option value=""${status ? '' : ' selected'} disabled>Выберите</option>${Object.entries(LABEL).map(([key, label]) => `<option value="${key}"${status === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      ${datesMarkup(item, prefix)}`;
  }
  function datesMarkup(item, prefix = 'avail') {
    const min = serverToday && serverToday < localToday() ? serverToday : localToday();
    return `<div class="avail-dates-v119" data-avail-dates-v119 hidden>
        <div class="avail-dates-row-v119">
          <label class="fieldset"><span class="fieldlabel">Ожидается с</span><input class="field" type="date" name="${prefix}_from" min="${min}" value="${safe(item?.expected_from || '')}" disabled></label>
          <label class="fieldset"><span class="fieldlabel">по — необязательно</span><input class="field" type="date" name="${prefix}_to" min="${min}" value="${safe(item?.expected_to || '')}" disabled></label>
        </div>
        <p class="small muted">Укажите предполагаемую дату или период, когда товар поступит к вам. Покупатель увидит, что дата предполагаемая. Срок доставки покупателю указывается отдельно — в условиях получения.</p>
      </div>
      <label class="fieldset avail-note-field-v119" data-avail-note-v119 hidden><span class="fieldlabel">Комментарий о наличии — необязательно</span><input class="field" name="${prefix}_note" maxlength="300" value="${safe(item?.note || '')}" placeholder="Например: едет со склада поставщика" disabled></label>`;
  }
  function syncDates(scope, status) {
    const box = scope.querySelector('[data-avail-dates-v119]'), note = scope.querySelector('[data-avail-note-v119]');
    if (!box) return;
    const expected = status === 'expected';
    box.hidden = !expected;
    for (const input of box.querySelectorAll('input')) { input.disabled = !expected; if (input.name.endsWith('_from')) input.required = expected; }
    if (note) { note.hidden = !status; note.querySelector('input').disabled = !status; }
  }
  function readDates(scope, prefix, status) {
    const value = name => String(scope.querySelector(`[name="${prefix}_${name}"]`)?.value || '').trim();
    const out = { status, note: value('note').replace(/\s+/g, ' ') || null };
    if (status !== 'expected') return out;
    const from = value('from'), to = value('to');
    if (!parts(from)) throw Error('Укажите предполагаемую дату поступления');
    if (to && !parts(to)) throw Error('Проверьте дату окончания периода');
    if (to && to < from) throw Error('Конец периода не может быть раньше начала');
    return { ...out, expected_from: from, expected_to: to && to !== from ? to : null };
  }
  function openEditor(id) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const item = cache.get(id), offer = offerById(id);
    if (!item || item.role !== 'seller') return say('Изменить наличие может только продавец этого предложения');
    const request = typeof requests !== 'undefined' ? requests.find(r => r.id === (offer?.request_id || item.request_id)) : null;
    if (typeof enterViewV50 === 'function') enterViewV50('availability:' + id, () => openEditor(id));
    modal({
      title: 'Наличие товара',
      body: `<section class="avail-editor-v119" data-avail-editor-v119="${safe(id)}">${request ? `<p class="muted">${safe(request.title)}</p>` : ''}
        <form data-avail-form-v119 novalidate>${fieldsMarkup(item)}
          <p class="small muted">Покупатель увидит изменение в предложении и получит уведомление на сайте. Если он уже ответил «Готов ждать», после изменения срока его попросят подтвердить ответ.</p>
          <p class="notice" role="alert" data-avail-error-v119 hidden></p>
          <button class="btn block" type="submit" data-main-action-v51>Сохранить</button>
          <button class="btn ghost block" type="button" data-avail-cancel-v119>Назад</button>
        </form></section>`
    });
    const form = document.querySelector('#modal [data-avail-form-v119]'); if (!form) return;
    const select = form.elements.avail_status, error = form.querySelector('[data-avail-error-v119]');
    const sync = () => syncDates(form, select.value);
    select.addEventListener('change', sync); sync();
    form.querySelector('[data-avail-cancel-v119]').addEventListener('click', () => { if (typeof arrowBackV50 === 'function') arrowBackV50(); else closeModal(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      error.hidden = true;
      let payload;
      try { if (!LABEL[select.value]) throw Error('Выберите наличие'); payload = readDates(form, 'avail', select.value); }
      catch (problem) { error.textContent = problem.message; error.hidden = false; return; }
      const submit = form.querySelector('[type=submit]'), who = me(), current = cache.get(id);
      form.dataset.busy = '1'; submit.disabled = true; submit.textContent = 'Сохраняем…';
      try {
        const result = await rpc('set', { offer_id: id, ...payload, revision: current?.revision || 0 });
        if (me() !== who) return;
        keep(result);
        say(result.changed ? 'Наличие сохранено' : 'Изменений нет');
        if (typeof arrowBackV50 === 'function') await arrowBackV50(); else closeModal();
        paint([id]);
      } catch (problem) {
        if (me() !== who || !form.isConnected) return;
        if (problem?.code === '40001') { asked.delete(id); want(id, true); }
        error.textContent = reason(problem); error.hidden = false;
        delete form.dataset.busy; submit.disabled = false; submit.textContent = 'Сохранить';
      }
    });
  }
  function openHistory(id) {
    const item = cache.get(id); if (!item) return;
    const KIND = { created: 'Указано наличие', term: 'Изменён срок или наличие', arrived: 'Товар поступил', note: 'Изменён комментарий' };
    if (typeof enterViewV50 === 'function') enterViewV50('availability-history:' + id, () => openHistory(id));
    modal({
      title: 'История наличия',
      body: `<section class="avail-history-v119"><p class="small muted">Время показано по часовому поясу вашего устройства. Даты поступления — календарные, как их указал продавец.</p><ol>${(item.history || []).map(row => `<li><b>${safe(KIND[row.kind] || 'Изменение')}</b> · <span class="muted">${safe(moment(row.at))}</span><br>${safe(brief(row))}${row.note ? '<br><span class="small muted">Комментарий: ' + safe(row.note) + '</span>' : ''}</li>`).join('')}</ol>
        <button class="btn ghost block" type="button" onclick="typeof arrowBackV50==='function'?arrowBackV50():closeModal()">Назад</button></section>`
    });
  }

  /* ---------- Форма предложения ---------- */
  function addOfferFields(id) {
    const form = document.querySelector(`#modal form[onsubmit*="sendOffer"]`) || document.querySelector('#modal form .offer-terms-form')?.closest('form');
    const select = form?.elements?.offer_availability;
    if (!form || !select || form.querySelector('[data-avail-form-block-v119]') || unavailable) return;
    for (const option of select.options) if (option.value === 'Ожидается поставка') option.textContent = LABEL.expected;
    const block = document.createElement('div');
    block.dataset.availFormBlockV119 = id || '';
    block.innerHTML = datesMarkup(null, 'avail_v119');
    (select.closest('.fieldset') || select).after(block);
    const sync = () => syncDates(block, FROM_FORM[select.value] || '');
    /* Условия свёрнуты в раскрывающийся блок: если дата не заполнена, раскрываем его, иначе подсказку браузера не видно. */
    block.addEventListener('invalid', event => { const fold = block.closest('details'); if (fold && !fold.open) { fold.open = true; setTimeout(() => { try { event.target.focus(); event.target.reportValidity(); } catch {} }, 60); } }, true);
    select.addEventListener('change', sync);
    form.addEventListener('input', event => { if (event.target === select) sync(); });
    sync();
    /* Черновик формы может восстановить значение позже — синхронизируем ещё раз. */
    for (const delay of [200, 700, 1500]) setTimeout(() => { if (block.isConnected) sync(); }, delay);
  }
  if (typeof openOffer === 'function') {
    const base = openOffer;
    openOffer = function (id) {
      const result = base.apply(this, arguments);
      try { addOfferFields(id); } catch {}
      setTimeout(() => { try { addOfferFields(id); } catch {} }, 320);
      return result;
    };
  }
  /* Данные о наличии уходят той же операцией, что и предложение. Без выбора наличия запрос прежний. */
  window.offerAvailabilityInsertV119 = function (form) {
    if (unavailable) return null;
    const select = form?.elements?.offer_availability, block = form?.querySelector('[data-avail-form-block-v119]');
    const status = FROM_FORM[select?.value || ''];
    if (!select || !block || !status) return null;
    return readDates(block, 'avail_v119', status);
  };
  window.offerSendMissingV119 = error => { if (missing(error)) { unavailable = true; return true; } return false; };

  /* ---------- Сравнение и сводка перед выбором ---------- */
  function cellMarkup(offer) {
    const item = cache.get(offer.id), fallback = textTerm(offer);
    if (!item?.status) return safe(fallback || 'Уточняется');
    if (item.status !== 'expected') return LABEL[item.status];
    return `${LABEL.expected}<br><span class="small">предполагаемо ${safe(period(item.expected_from, item.expected_to))} — поступление к продавцу</span>${item.overdue ? '<br><span class="small avail-overdue-text-v119">Срок требует уточнения</span>' : ''}`;
  }
  if (typeof detailedOfferComparisonMarkup === 'function') {
    const base = detailedOfferComparisonMarkup;
    detailedOfferComparisonMarkup = function (request, selected) {
      let html = base.apply(this, arguments);
      try {
        fresh();
        if (!Array.isArray(selected) || typeof html !== 'string' || unavailable || !me()) return html;
        selected.forEach(offer => want(offer.id));
        if (!selected.some(offer => cache.get(offer.id)?.status || textTerm(offer))) return html;
        const row = `<tr class="avail-compare-row-v119"><th scope="row">Наличие и срок</th>${selected.map(offer => `<td data-avail-cell-v119="${safe(offer.id)}">${cellMarkup(offer)}</td>`).join('')}</tr>`;
        const name = (offer, index) => (typeof offerReputation === 'function' && offerReputation(offer)?.name) || 'Продавец ' + (index + 1);
        const summary = selected.some(offer => cache.get(offer.id)?.status === 'expected')
          ? `<section class="avail-compare-v119"><b>Наличие</b><ul>${selected.map((offer, index) => `<li><span>${safe(name(offer, index))}</span> — <span data-avail-cell-v119="${safe(offer.id)}">${cellMarkup(offer)}</span></li>`).join('')}</ul><p class="small muted">Дата поступления предполагаемая: это срок, когда товар появится у продавца, а не срок доставки вам.</p></section>` : '';
        html = summary && html.includes('<details class="comparison-expanded-v53">') ? html.replace('<details class="comparison-expanded-v53">', summary + '<details class="comparison-expanded-v53">') : summary + html;
        /* Строка «Наличие» из текста описания заменяется точными данными. */
        const marker = '<tbody>';
        return html.includes(marker) ? html.replace(marker, marker + row) : html;
      } catch { return html; }
    };
  }
  if (typeof openDetailedOfferComparison === 'function') {
    const base = openDetailedOfferComparison;
    openDetailedOfferComparison = async function () {
      try { if (typeof comparisonRequestId !== 'undefined' && comparisonRequestId) await loadRequest(comparisonRequestId); } catch {}
      return base.apply(this, arguments);
    };
  }
  function selectMarkup(offer) {
    const item = cache.get(offer.id);
    if (!item?.status) return `<p class="small muted avail-select-v119" data-avail-select-v119="${safe(offer.id)}">Наличие: ${safe((textTerm(offer) || 'уточняется').toLowerCase())}.</p>`;
    if (item.status !== 'expected') return `<p class="small avail-select-v119" data-avail-select-v119="${safe(offer.id)}">Наличие: <b>${LABEL[item.status].toLowerCase()}</b>.</p>`;
    return `<p class="notice small avail-select-v119" data-avail-select-v119="${safe(offer.id)}"><b>Товара сейчас нет.</b> Предполагаемая дата поступления к продавцу: ${safe(period(item.expected_from, item.expected_to))}.${item.overdue ? ' <b>Срок требует уточнения</b> — дата уже прошла.' : ''}<br>Дата может измениться; срок доставки вам считается отдельно. Выбирая продавца, вы соглашаетесь ждать поступления.</p>`;
  }
  if (typeof selectionSummaryV58 === 'function') {
    const base = selectionSummaryV58;
    selectionSummaryV58 = function (offer) {
      const html = base.apply(this, arguments);
      fresh();
      if (!offer?.id || unavailable || typeof html !== 'string' || !me()) return html;
      try { want(offer.id, true); if (!cache.get(offer.id)?.status && !textTerm(offer) && !isGoods(offer)) return html; return html + selectMarkup(offer); } catch { return html; }
    };
  }

  /* ---------- Список предложений по желанию: один запрос на все ---------- */
  if (typeof drawDetailedRequestOffers === 'function') {
    const base = drawDetailedRequestOffers;
    drawDetailedRequestOffers = function (id) {
      const result = base.apply(this, arguments);
      if (me() && !unavailable && id) {
        const list = (typeof offers !== 'undefined' ? offers : []).filter(o => o.request_id === id);
        if (list.some(o => !cache.has(o.id))) loadRequest(id).then(() => paint(list.map(o => o.id))).catch(() => {});
      }
      return result;
    };
  }

  /* ---------- Уведомление ведёт к предложению ---------- */
  window.gimiAvailOpenV119 = async function (requestId, offerId, noticeId) {
    try {
      if (noticeId && typeof db !== 'undefined') await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', noticeId).is('read_at', null);
      if (typeof notifications !== 'undefined') { const row = notifications.find(n => n.id === noticeId); if (row && !row.read_at) row.read_at = new Date().toISOString(); }
      if (typeof updateBadge === 'function') updateBadge();
    } catch {}
    fresh(); asked.delete(offerId); cache.delete(offerId);
    const known = typeof requests !== 'undefined' && requests.some(r => r.id === requestId);
    if (!known && typeof goToMatchedRequest === 'function') return goToMatchedRequest(requestId, noticeId);
    if (typeof showRequest === 'function') showRequest(requestId);
    for (const delay of [500, 1200, 2400]) setTimeout(() => {
      const card = document.querySelector(`#modal [data-offer-id="${CSS.escape(offerId)}"]`);
      if (card && !card.dataset.availSeenV119) { card.dataset.availSeenV119 = '1'; card.classList.add('avail-focus-v119'); card.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }, delay);
  };
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (notice) {
      if (notice && TITLES.has(notice.title) && notice.offer_id && notice.request_id) {
        return `<button class="btn small" onclick="gimiAvailOpenV119('${safe(notice.request_id)}','${safe(notice.offer_id)}','${safe(notice.id)}')">Открыть предложение</button>`;
      }
      return base.apply(this, arguments);
    };
  }

  /* Смена аккаунта: чужие данные о наличии не остаются в памяти. */
  setInterval(fresh, 1500);
  window.gimiAvailabilityV119 = { want, loadRequest, period, state: id => { fresh(); return cache.get(id) || null; }, get unavailable() { return unavailable; } };
})();

;
/* team-v120.js */
/* Гими v120 — ответственный сотрудник магазина по сделке.
   Владелец магазина (или менеджер с правом назначать) закрепляет за сделкой менеджера команды и его задачи:
   переписка, подготовка, выдача заказа. Покупатель видит «Ваш заказ ведёт …». Сотрудник видит свои задачи,
   пишет в диалоге сделки от имени магазина и отмечает подготовку и выдачу — только то, что ему назначено.
   Все права проверяет сервер (gimi_deal_team_v120); здесь только показ и отправка.
   Продавец без команды ничего нового не видит. */
(() => {
  'use strict';
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const say = text => { if (typeof toast === 'function') toast(text); };
  const me = () => typeof user !== 'undefined' && user ? user.id : null;
  const TASKS = [['chat', 'Переписка', 'читает и пишет в диалоге этой сделки от имени магазина'], ['prepare', 'Подготовка', 'отмечает, что заказ готов к передаче или работа начата'], ['handout', 'Выдача заказа', 'отмечает, что заказ передан или работа выполнена']];
  const TASK = { chat: 'переписка', prepare: 'подготовка', handout: 'выдача заказа' };
  const STEP = { ready: 'Отметить: готов к передаче', shipped: 'Отметить: передан или отправлен', started: 'Отметить: работа начата', work_done: 'Отметить: работа выполнена' };
  const NOTICE_TASK = new Set(['Вам назначена сделка', 'Назначение по сделке изменено', 'Новое сообщение по сделке']);
  const NOTICE_OWNER = new Set(['Назначен ответственный по сделке', 'Ответственный по сделке снят', 'Сделка вернулась к вам', 'Сотрудник обновил этап сделки']);
  const states = new Map();   // id сделки → состояние назначения
  const authors = new Map();  // id предложения → Map(id автора → имя)
  let unavailable = false, lastUser = null, chatTimer = null;
  const fresh = () => { const now = me(); if (now !== lastUser) { lastUser = now; states.clear(); authors.clear(); clearInterval(chatTimer); } };
  const missing = error => ['PGRST202', '42883'].includes(error?.code) || /Could not find the function|does not exist/i.test(error?.message || '');
  const reason = error => {
    const text = String(error?.message || '');
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(text)) return 'Нет связи с сервером. Проверьте интернет и повторите — повтор безопасен.';
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повторите попытку.';
  };
  const tasksText = list => (list || []).map(key => TASK[key]).filter(Boolean).join(', ') || 'без отдельных задач';
  const moment = iso => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const stageName = stage => (typeof dealStageLabels !== 'undefined' && dealStageLabels[stage]) || stage || 'Этап уточняется';
  const back = () => typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal();
  const view = (key, reopen) => { if (typeof enterViewV50 === 'function') enterViewV50(key, reopen); };

  async function rpc(action, data = {}) {
    const { data: result, error } = await db.rpc('gimi_deal_team_v120', { p_action: action, p_data: data });
    if (error) { if (missing(error)) unavailable = true; throw error; }
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повторите попытку.');
    return result;
  }

  /* ---------- Блок в сделке: покупатель и владелец ---------- */
  function blockInner(state) {
    const a = state.assignment;
    if (state.role === 'buyer') {
      if (!a) return '';
      return `<b>Ваш заказ ведёт ${safe(a.name)}</b><p class="small muted">${safe(a.role_title)}${a.shop_name ? ' «' + safe(a.shop_name) + '»' : ''} · ${safe(tasksText(a.tasks))}</p>`;
    }
    if (!state.team_available) return '';
    const head = a
      ? `<b>Сделку ведёт ${safe(a.name)}</b><p class="small muted">${safe(tasksText(a.tasks))} · назначен ${safe(moment(a.assigned_at))}</p>${a.active ? '' : '<p class="notice small" role="status">Доступ сотрудника сейчас не действует: он вышел из команды, ограничен или сделка завершена. Сделку ведёте вы.</p>'}`
      : '<b>Ответственный сотрудник</b><p class="small muted">Сделку ведёте вы. Можно закрепить её за менеджером команды.</p>';
    const actions = state.can_manage
      ? `<div class="team-actions-v120"><button type="button" class="btn ghost small" data-team-act="assign">${a ? 'Заменить или изменить задачи' : 'Назначить сотрудника'}</button>${a ? '<button type="button" class="btn ghost small" data-team-act="unassign">Снять ответственного</button>' : ''}</div>` : '';
    return head + actions;
  }
  function historyMarkup(state) {
    const rows = state.history || [];
    if (!rows.length) return '';
    const who = row => row.actor_role === 'owner' ? 'Владелец магазина' : row.actor_role === 'manager' ? 'Менеджер магазина' + (row.actor_name ? ' ' + row.actor_name : '') : row.actor_role === 'employee' ? 'Сотрудник магазина' : 'Автоматически';
    const what = row => {
      const tasks = ` (${tasksText(row.tasks)})`;
      if (row.kind === 'assigned') return `Назначен ответственный: ${row.name}${tasks}`;
      if (row.kind === 'replaced') return `Ответственный заменён: ${row.previous_name || 'прежний сотрудник'} → ${row.name}${tasks}`;
      if (row.kind === 'tasks') return `Изменены задачи: ${row.name}${tasks}`;
      if (row.kind === 'removed') return `Ответственный снят: ${row.name}. Сделку ведёт владелец магазина`;
      if (row.kind === 'returned') return `${row.name} больше не в команде. Сделка вернулась владельцу магазина`;
      if (row.kind === 'prepared') return `${row.name}: подготовка отмечена`;
      if (row.kind === 'handed') return `${row.name}: выдача отмечена`;
      return 'Изменение назначения';
    };
    return `<div data-team-history-v120><b class="team-history-title-v120">Ответственный сотрудник</b><ol class="deal-timeline team-timeline-v120">${rows.map(row => `<li><b>${safe(what(row))}</b><p class="small muted">${safe(who(row))} · ${safe(moment(row.at))}</p></li>`).join('')}</ol></div>`;
  }
  function paintDeal(id) {
    const state = states.get(id);
    for (const host of document.querySelectorAll(`[data-team-v120="${CSS.escape(id)}"]`)) {
      const html = state ? blockInner(state) : '';
      host.hidden = !html; host.innerHTML = html; host.dataset.role = state?.role || '';
      const panel = host.closest('#dealFlowPanel') || host.parentElement, history = panel?.querySelector('.deal-history-v36');
      if (history) { history.querySelector('[data-team-history-v120]')?.remove(); if (state) history.insertAdjacentHTML('beforeend', historyMarkup(state)); }
    }
  }
  async function loadDeal(id) {
    fresh();
    if (unavailable || !me() || !id) return null;
    const who = me();
    try {
      const state = await rpc('get', { deal_id: id });
      if (me() !== who) return null;
      states.set(id, state); paintDeal(id);
      return state;
    } catch { return null; }
  }
  if (typeof dealFlowMarkup === 'function') {
    const base = dealFlowMarkup;
    dealFlowMarkup = function (s) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!s?.deal_id || unavailable || typeof html !== 'string') return html;
        const slot = `<section class="team-v120" data-team-v120="${safe(s.deal_id)}" aria-label="Кто ведёт сделку" hidden></section>`, marker = '<section class="deal-next-v36">';
        setTimeout(() => { loadDeal(s.deal_id); }, 0);
        return html.includes(marker) ? html.replace(marker, slot + marker) : slot + html;
      } catch { return html; }
    };
  }
  const armed = new WeakMap();
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-team-act]');
    if (!button || button.disabled) return;
    const id = button.closest('[data-team-v120]')?.dataset.teamV120 || button.dataset.teamDeal, action = button.dataset.teamAct;
    if (!id) return;
    event.preventDefault();
    if (action === 'assign') return openAssign(id);
    if (action !== 'unassign') return;
    if (armed.get(button) !== true) {
      armed.set(button, true); button.textContent = 'Подтвердить: снять';
      setTimeout(() => { if (button.isConnected && armed.get(button)) { armed.delete(button); button.textContent = 'Снять ответственного'; } }, 7000);
      return;
    }
    const who = me(), current = states.get(id);
    button.disabled = true;
    try {
      const state = await rpc('unassign', { deal_id: id, expected: current?.assignment?.id || 0 });
      if (me() !== who) return;
      states.set(id, state); paintDeal(id);
      say(state.changed ? 'Ответственный снят. Сделку ведёте вы' : 'Ответственного уже нет');
      if (button.dataset.teamBoard) openBoard(button.dataset.teamBoard);
    } catch (error) {
      if (me() !== who) return;
      say(reason(error)); if (button.isConnected) button.disabled = false;
      if (error?.code === '40001') loadDeal(id);
    }
  });

  /* ---------- Назначение ---------- */
  async function openAssign(id, boardShop = null) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    /* Открыто из окна сделки: запоминаем его, чтобы «Назад» вернул к сделке, а не на страницу под ней. */
    try {
      if (boardShop === null && typeof enterViewV50 === 'function' && !viewRestoringV50 && viewCurrentV50?.key !== 'deal-flow:' + id
          && document.querySelector(`#dealFlowPanel [data-team-v120="${CSS.escape(id)}"]`) && typeof openDealFlow === 'function') enterViewV50('deal-flow:' + id, () => openDealFlow(id));
    } catch {}
    view('team-assign:' + id, () => openAssign(id, boardShop));
    modal({ title: 'Ответственный сотрудник', body: '<section class="team-assign-v120" data-team-assign-v120><p class="loader">Загрузка…</p></section>' });
    const host = document.querySelector('#modal [data-team-assign-v120]'), who = me();
    let state;
    try { state = await rpc('get', { deal_id: id }); } catch (error) { if (me() === who && host?.isConnected) host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`; bindBack(host); return; }
    if (me() !== who || !host?.isConnected) return;
    states.set(id, state);
    const a = state.assignment, list = state.candidates || [];
    if (!state.can_manage) { host.innerHTML = '<p class="notice" role="alert">Назначать ответственного может владелец магазина с командой или менеджер с этим правом. Сделка должна быть активной.</p><button class="btn ghost block" type="button" data-team-back>Назад</button>'; bindBack(host); return; }
    if (!list.length) {
      host.innerHTML = `<p>В команде пока нет менеджеров, которые приняли приглашение.</p><p class="small muted">Пригласите сотрудника в разделе «Команда и показатели»: назначить можно только того, кто сам принял приглашение.</p>${typeof openBusinessHub === 'function' ? '<button class="btn block" type="button" onclick="openBusinessHub()">Открыть бизнес-инструменты</button>' : ''}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host); return;
    }
    const shops = new Set(list.map(c => c.shop_id));
    host.innerHTML = `<form data-team-form-v120 novalidate>
        <label class="fieldset" style="display:block"><span class="fieldlabel">Сотрудник</span><select class="field" name="employee" required>
          <option value="" ${a ? '' : 'selected'} disabled>Выберите менеджера</option>${list.map(c => `<option value="${safe(c.user_id)}|${safe(c.shop_id)}" ${a && a.employee_id === c.user_id && a.shop_id === c.shop_id ? 'selected' : ''}>${safe(c.name)}${shops.size > 1 ? ' · ' + safe(c.shop_name) : ''}</option>`).join('')}</select></label>
        <fieldset class="team-tasks-v120"><legend class="fieldlabel">Задачи — необязательно</legend>${TASKS.map(([key, title, hint]) => `<label class="team-task-v120"><input type="checkbox" name="task" value="${key}" ${a?.tasks?.includes(key) ? 'checked' : ''}><span><b>${title}</b><br><span class="small muted">${hint}</span></span></label>`).join('')}</fieldset>
        <p class="small muted">Покупатель увидит, кто ведёт его заказ. Сотрудник получит уведомление и доступ только к этой сделке и только к отмеченным задачам. Согласование условий, цена, отмена, возвраты и управление командой остаются у вас; подтверждение получения и отзыв — у покупателя.</p>
        <p class="notice" role="alert" data-team-error-v120 hidden></p>
        <button class="btn block" type="submit" data-main-action-v51>${a ? 'Сохранить' : 'Назначить'}</button>
        <button class="btn ghost block" type="button" data-team-back>Назад</button></form>`;
    bindBack(host);
    const form = host.querySelector('form'), error = form.querySelector('[data-team-error-v120]');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      error.hidden = true;
      const [employee, shop] = String(form.elements.employee.value || '').split('|');
      if (!employee) { error.textContent = 'Выберите сотрудника'; error.hidden = false; return; }
      const tasks = [...form.querySelectorAll('[name=task]:checked')].map(box => box.value);
      const submit = form.querySelector('[type=submit]'), label = submit.textContent;
      form.dataset.busy = '1'; submit.disabled = true; submit.textContent = 'Сохраняем…';
      try {
        const next = await rpc('assign', { deal_id: id, employee_id: employee, shop_id: shop, tasks, expected: states.get(id)?.assignment?.id || 0 });
        if (me() !== who) return;
        states.set(id, next);
        say(next.changed ? 'Ответственный назначен. Сотрудник получит уведомление' : 'Изменений нет');
        await back();
        if (boardShop !== null && !document.querySelector('#modal [data-team-board-v120]')) openBoard(boardShop); else paintDeal(id);
      } catch (problem) {
        if (me() !== who || !form.isConnected) return;
        if (problem?.code === '40001') { try { states.set(id, await rpc('get', { deal_id: id })); } catch {} }
        error.textContent = reason(problem); error.hidden = false;
        delete form.dataset.busy; submit.disabled = false; submit.textContent = label;
      }
    });
  }
  function bindBack(host) { host?.querySelectorAll('[data-team-back]').forEach(button => button.addEventListener('click', () => back())); }

  /* ---------- Кабинет команды: сделки и ответственные ---------- */
  async function openBoard(shop) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    view('team-board:' + shop, () => openBoard(shop));
    modal({ title: 'Сделки и ответственные', body: '<section class="team-board-v120" data-team-board-v120><p class="loader">Загрузка…</p></section>' });
    const host = document.querySelector('#modal [data-team-board-v120]'), who = me();
    let data;
    try { data = await rpc('board', shop ? { shop_id: shop } : {}); } catch (error) { if (me() === who && host?.isConnected) { host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`; bindBack(host); } return; }
    if (me() !== who || !host?.isConnected) return;
    const owner = (data.shops || []).some(s => s.owner), roleName = t => t.role === 'manager' ? 'менеджер' : 'наблюдатель', statusName = t => ({ pending: 'приглашение не принято', active: 'в команде', declined: 'отклонил приглашение', removed: 'удалён' }[t.status] || t.status);
    host.innerHTML = `<p class="small muted">Назначить на сделку можно менеджера, который сам принял приглашение в команду. Покупатель видит имя ответственного; сотрудник — только свою сделку и свои задачи.</p>
      <h3>Активные сделки</h3>${(data.deals || []).map(d => `<article class="card team-deal-v120" data-team-v120-row="${safe(d.deal_id)}"><b>${safe(d.title)}</b><p class="small muted">${safe(stageName(d.stage))} · выбран ${safe(moment(d.selected_at))}</p>
          <p>${d.assignment ? `Ведёт <b>${safe(d.assignment.name)}</b> · ${safe(tasksText(d.assignment.tasks))}${d.assignment.active ? '' : ' · <span class="team-off-v120">доступ не действует</span>'}` : 'Ведёт владелец магазина'}</p>
          <div class="team-actions-v120"><button type="button" class="btn ghost small" data-team-board-assign="${safe(d.deal_id)}">${d.assignment ? 'Заменить или изменить задачи' : 'Назначить сотрудника'}</button>${d.assignment ? `<button type="button" class="btn ghost small" data-team-act="unassign" data-team-deal="${safe(d.deal_id)}" data-team-board="${safe(shop || '')}">Снять ответственного</button>` : ''}</div></article>`).join('') || '<p class="empty">Активных сделок нет.</p>'}
      <h3>Команда</h3>${(data.team || []).map(t => `<article class="card team-member-v120"><b>${safe(t.name)}</b><p class="small muted">${safe(roleName(t))} · ${safe(statusName(t))}${t.work_name && t.profile_name !== t.name ? ' · в профиле: ' + safe(t.profile_name) : ''}</p>
          ${owner && ['pending', 'active'].includes(t.status) ? `<form data-team-member-v120="${safe(t.user_id)}" data-shop="${safe(t.shop_id)}"><label class="fieldset" style="display:block"><span class="fieldlabel">Рабочее имя для покупателей — необязательно</span><input class="field" name="work_name" maxlength="40" value="${safe(t.work_name || '')}" placeholder="${safe(t.profile_name)}"></label>
            ${t.role === 'manager' ? `<label class="growth-check team-right-v120"><input type="checkbox" name="can_assign" ${t.can_assign ? 'checked' : ''}><span>Может назначать ответственных по сделкам магазина</span></label>` : ''}
            <p class="small" role="alert" data-team-error-v120 hidden></p><button class="btn ghost small" type="submit">Сохранить</button></form>` : (t.can_assign ? '<p class="small">Может назначать ответственных.</p>' : '')}</article>`).join('') || '<p class="empty">В команде пока никого нет.</p>'}
      <button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host.querySelectorAll('[data-team-board-assign]').forEach(button => button.addEventListener('click', () => openAssign(button.dataset.teamBoardAssign, shop || '')));
    host.querySelectorAll('form[data-team-member-v120]').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      const error = form.querySelector('[data-team-error-v120]'), submit = form.querySelector('[type=submit]'), box = form.elements.can_assign;
      error.hidden = true; form.dataset.busy = '1'; submit.disabled = true;
      try {
        const payload = { shop_id: form.dataset.shop, user_id: form.dataset.teamMemberV120, work_name: form.elements.work_name.value };
        if (box) payload.can_assign = box.checked;
        const saved = await rpc('member', payload);
        if (me() !== who || !form.isConnected) return;
        form.elements.work_name.value = saved.work_name || ''; say('Сохранено');
        const title = form.closest('article')?.querySelector('b'); if (title) title.textContent = saved.name;
      } catch (problem) { if (me() === who && form.isConnected) { error.textContent = reason(problem); error.hidden = false; } }
      finally { delete form.dataset.busy; if (submit.isConnected) submit.disabled = false; }
    }));
  }

  /* ---------- Сотрудник: мои задачи ---------- */
  async function openTasks() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    view('team-tasks', () => openTasks());
    modal({ title: 'Мои задачи по сделкам', body: '<section class="team-tasks-list-v120" data-team-tasks-v120><p class="loader">Загрузка…</p></section>' });
    const host = document.querySelector('#modal [data-team-tasks-v120]'), who = me();
    let data;
    try { data = await rpc('my'); } catch (error) { if (me() === who && host?.isConnected) { host.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p><button class="btn ghost block" type="button" data-team-back>Назад</button>`; bindBack(host); } return; }
    if (me() !== who || !host?.isConnected) return;
    host.innerHTML = `<p class="small muted">Здесь сделки магазина, которые закрепил за вами владелец или менеджер. Вам доступны только отмеченные задачи; остальное остаётся у владельца магазина и покупателя.</p>${(data.items || []).map(item => `<article class="card team-deal-v120"><b>${safe(item.title)}</b><p class="small muted">${safe(item.shop_name || 'Магазин')} · ${safe(stageName(item.stage))}</p><p>Задачи: ${safe(tasksText(item.tasks))}</p><button type="button" class="btn block" data-team-open="${safe(item.deal_id)}">Открыть</button></article>`).join('') || '<p class="empty">Сейчас за вами нет сделок.</p>'}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host.querySelectorAll('[data-team-open]').forEach(button => button.addEventListener('click', () => openDeal(button.dataset.teamOpen)));
  }
  function gone(host, error) {
    const lost = error?.code === '42501';
    host.innerHTML = `<p class="notice" role="alert">${safe(lost ? 'Назначение снято или сделка завершена. Доступ к ней закрыт.' : reason(error))}</p>${lost ? '<button class="btn block" type="button" data-team-list>К моим задачам</button>' : '<button class="btn block" type="button" data-team-retry>Повторить</button>'}<button class="btn ghost block" type="button" data-team-back>Назад</button>`;
    bindBack(host);
    host.querySelector('[data-team-list]')?.addEventListener('click', () => openTasks());
  }
  async function openDeal(id) {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    clearInterval(chatTimer);
    view('team-deal:' + id, () => openDeal(id));
    modal({ title: 'Сделка магазина', body: '<section class="team-deal-view-v120" data-team-deal-v120><p class="loader">Загрузка…</p></section>' });
    const host = document.querySelector('#modal [data-team-deal-v120]'), who = me();
    const draw = data => {
      const price = data.price != null && typeof money === 'function' ? money(data.price) : '', avail = data.availability;
      host.innerHTML = `<h3>${safe(data.title)}</h3><span class="chip green">${safe(stageName(data.stage))}</span>
        <dl class="team-facts-v120"><div><dt>Магазин</dt><dd>${safe(data.shop_name || '')}</dd></div><div><dt>Покупатель</dt><dd>${safe(data.buyer_name)}</dd></div><div><dt>Количество</dt><dd>${Number(data.quantity) || 1}</dd></div>${price ? `<div><dt>Согласованная цена</dt><dd>${price}</dd></div>` : ''}<div><dt>Ваши задачи</dt><dd>${safe(tasksText(data.tasks))}</dd></div></dl>
        ${avail?.status === 'expected' && window.gimiAvailabilityV119 ? `<p class="notice small">При выборе продавца товара не было: ожидалось поступление ${safe(window.gimiAvailabilityV119.period(avail.expected_from, avail.expected_to))}.</p>` : ''}
        ${data.terms ? `<details class="team-terms-v120"><summary>Условия, принятые покупателем</summary><p class="qa-text">${safe(data.terms)}</p></details>` : ''}
        <div class="team-actions-v120 team-main-v120">${data.tasks.includes('chat') ? '<button type="button" class="btn block" data-team-chat>Переписка с покупателем</button>' : ''}${(data.steps || []).map(step => `<button type="button" class="btn block" data-team-step="${step}">${STEP[step] || step}</button>`).join('')}</div>
        ${data.tasks.some(t => t !== 'chat') && !(data.steps || []).length ? `<p class="small muted">${['selected'].includes(data.stage) ? 'Отметки появятся, когда покупатель и владелец магазина согласуют условия.' : 'На этом этапе отметок для ваших задач нет.'}</p>` : ''}
        <p class="small muted">Согласование условий, цена, отмена и возвраты — у владельца магазина. Подтверждение получения и отзыв — у покупателя. Контакты покупателя здесь не показываются.</p>
        <p class="notice" role="alert" data-team-error-v120 hidden></p>
        <button class="btn ghost block" type="button" data-team-back>Назад</button>`;
      bindBack(host);
      host.querySelector('[data-team-chat]')?.addEventListener('click', () => openChatFor(id, data));
      host.querySelectorAll('[data-team-step]').forEach(button => button.addEventListener('click', async () => {
        const step = button.dataset.teamStep, error = host.querySelector('[data-team-error-v120]');
        if (armed.get(button) !== true) { armed.set(button, true); button.textContent = 'Подтвердить: ' + (STEP[step] || step).replace(/^Отметить: /, ''); setTimeout(() => { if (button.isConnected && armed.get(button)) { armed.delete(button); button.textContent = STEP[step] || step; } }, 7000); return; }
        if (button.disabled) return;
        host.querySelectorAll('button').forEach(b => { b.disabled = true; }); error.hidden = true;
        try {
          const next = await rpc('step', { deal_id: id, step, revision: data.revision });
          if (me() !== who || !host.isConnected) return;
          say('Этап сохранён. Покупатель и владелец магазина получат уведомление'); draw(next);
        } catch (problem) {
          if (me() !== who || !host.isConnected) return;
          if (problem?.code === '42501' && /снято|недоступна/.test(problem.message || '')) return gone(host, problem);
          if (problem?.code === '40001') { try { const again = await rpc('view', { deal_id: id }); if (host.isConnected) { draw(again); say(reason(problem)); } } catch (e) { gone(host, e); } return; }
          host.querySelectorAll('button').forEach(b => { b.disabled = false; }); error.textContent = reason(problem); error.hidden = false;
        }
      }));
    };
    try { const data = await rpc('view', { deal_id: id }); if (me() !== who || !host?.isConnected) return; draw(data); }
    catch (error) { if (me() === who && host?.isConnected) { gone(host, error); host.querySelector('[data-team-retry]')?.addEventListener('click', () => openDeal(id)); } }
  }

  /* ---------- Сотрудник: диалог сделки ---------- */
  function openChatFor(id, deal) {
    clearInterval(chatTimer);
    view('team-chat:' + id, () => openChatFor(id, deal));
    modal({ title: 'Переписка по сделке', body: `<section class="team-chat-v120" data-team-chat-v120="${safe(id)}"><p class="small muted">${safe(deal?.title || '')}. Вы пишете от имени магазина${deal?.shop_name ? ' «' + safe(deal.shop_name) + '»' : ''}: покупатель видит сообщение магазина, владелец видит, что писали вы.</p>
        <div class="chat team-chat-list-v120" data-team-chat-list aria-live="polite">Загрузка сообщений…</div>
        <form class="chat-composer team-composer-v120" data-team-chat-form><textarea rows="2" class="field" name="body" placeholder="Написать покупателю…" maxlength="2000" required aria-label="Сообщение покупателю"></textarea><button class="btn" type="submit" aria-label="Отправить сообщение">➤</button></form>
        <p class="notice small" role="alert" data-team-error-v120 hidden></p>
        <button class="btn ghost block" type="button" data-team-back>Назад к сделке</button></section>` });
    const host = document.querySelector('#modal [data-team-chat-v120]'), list = host.querySelector('[data-team-chat-list]'), form = host.querySelector('form'), error = host.querySelector('[data-team-error-v120]'), who = me();
    bindBack(host);
    let shown = '', pending = null;
    const stop = problem => { clearInterval(chatTimer); form.hidden = true; list.innerHTML = ''; error.textContent = problem?.code === '42501' ? (/[а-яё]/i.test(problem.message || '') ? problem.message : 'Назначение снято или сделка завершена. Доступ к переписке закрыт.') : reason(problem); error.hidden = false; };
    const load = async quiet => {
      if (!host.isConnected || me() !== who) { clearInterval(chatTimer); return; }
      try {
        const data = await rpc('chat_list', { deal_id: id });
        if (!host.isConnected || me() !== who) return;
        const key = JSON.stringify(data.messages.map(m => m.id));
        if (key === shown) return;
        const stick = !shown || list.scrollHeight - list.scrollTop - list.clientHeight < 80; shown = key;
        list.innerHTML = data.messages.map(m => `<div class="bubble ${m.side === 'store' ? '' : 'other'}" data-team-message="${safe(m.id)}">${m.side === 'store' ? `<div class="team-author-v120">${m.mine ? 'Вы' : safe(m.author || 'Магазин')}</div>` : '<div class="team-author-v120">Покупатель</div>'}${m.voice ? '<span class="small muted">🎤 Голосовое сообщение — прослушать может владелец магазина</span>' : safe(m.body)}<div class="small muted team-time-v120">${safe(moment(m.at))}</div></div>`).join('') || '<p class="small muted">Сообщений пока нет.</p>';
        if (stick) list.scrollTop = list.scrollHeight;
      } catch (problem) { if (!host.isConnected || me() !== who) return; if (problem?.code === '42501') stop(problem); else if (!quiet) { error.textContent = reason(problem); error.hidden = false; } }
    };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      const field = form.elements.body, body = field.value.trim();
      if (!body) return;
      /* Повтор после сбоя связи уходит с той же меткой: второе сообщение не появится. */
      if (!pending || pending.body !== body) pending = { body, client_id: crypto.randomUUID() };
      const submit = form.querySelector('[type=submit]');
      form.dataset.busy = '1'; submit.disabled = true; error.hidden = true;
      try {
        await rpc('chat_send', { deal_id: id, body, client_id: pending.client_id });
        if (!host.isConnected || me() !== who) return;
        pending = null; field.value = ''; await load(true);
      } catch (problem) {
        if (!host.isConnected || me() !== who) return;
        if (problem?.code === '42501' && /снято|недоступна|не назначена/.test(problem.message || '')) stop(problem);
        else { error.textContent = reason(problem) + ' Текст сохранён в поле.'; error.hidden = false; }
      } finally { delete form.dataset.busy; if (submit.isConnected) submit.disabled = false; }
    });
    load(false);
    chatTimer = setInterval(() => load(true), 10000);
  }

  /* ---------- Обычный диалог: подпись сообщений сотрудников ---------- */
  function parties(offerId) {
    const offer = typeof offers !== 'undefined' ? offers.find(o => o.id === offerId) : null;
    const request = offer && typeof requests !== 'undefined' ? requests.find(r => r.id === offer.request_id) : null;
    return offer && request ? { seller: offer.seller_id, buyer: request.buyer_id } : null;
  }
  async function loadAuthors(offerId) {
    if (unavailable || authors.get(offerId)?.loading) return;
    const who = me(), entry = authors.get(offerId) || new Map(); entry.loading = true; authors.set(offerId, entry);
    try {
      const data = await rpc('authors', { offer_id: offerId });
      if (me() !== who) return;
      for (const row of data.authors || []) entry.set(row.user_id, row.name);
      entry.loaded = true;
      for (const label of document.querySelectorAll(`[data-team-author="${CSS.escape(offerId)}"]`)) { const name = entry.get(label.dataset.sender); if (name) label.textContent = 'Сотрудник магазина: ' + name; }
    } catch { /* подпись останется общей */ } finally { entry.loading = false; }
  }
  if (typeof chatRowsMarkupV37 === 'function') {
    const base = chatRowsMarkupV37;
    chatRowsMarkupV37 = function (s) {
      const html = base.apply(this, arguments);
      try {
        fresh();
        if (!s || s.kind !== 'offer' || typeof html !== 'string' || !me()) return html;
        const who = parties(s.id); if (!who) return html;
        const staff = (s.rows || []).filter(m => m.sender_id && m.sender_id !== who.seller && m.sender_id !== who.buyer && !m.call_v41);
        if (!staff.length) return html;
        const known = authors.get(s.id), template = document.createElement('template'); template.innerHTML = html;
        for (const m of staff) {
          const bubble = template.content.querySelector(`[data-chat-message-v37="${CSS.escape(String(m.id))}"]`); if (!bubble) continue;
          /* Владелец магазина видит сообщение сотрудника на своей стороне диалога. */
          if (me() === who.seller) bubble.classList.remove('other');
          const label = document.createElement('div'); label.className = 'team-author-v120'; label.dataset.teamAuthor = s.id; label.dataset.sender = m.sender_id;
          label.textContent = 'Сотрудник магазина' + (known?.get(m.sender_id) ? ': ' + known.get(m.sender_id) : '');
          bubble.prepend(label);
        }
        if (!known?.loaded || staff.some(m => !known.get(m.sender_id))) setTimeout(() => loadAuthors(s.id), 0);
        return template.innerHTML;
      } catch { return html; }
    };
  }

  /* ---------- Уведомления ---------- */
  async function markRead(noticeId) {
    try {
      if (noticeId && typeof db !== 'undefined') await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', noticeId).is('read_at', null);
      if (typeof notifications !== 'undefined') { const row = notifications.find(n => n.id === noticeId); if (row && !row.read_at) row.read_at = new Date().toISOString(); }
      if (typeof updateBadge === 'function') updateBadge();
    } catch {}
  }
  window.gimiTeamNoticeV120 = async function (offerId, noticeId, chat) {
    const who = me();
    try {
      const data = await rpc('my');
      if (me() !== who) return;
      const item = (data.items || []).find(x => x.offer_id === offerId);
      await markRead(noticeId);
      if (!item) return say('Назначение снято или сделка завершена');
      if (chat && item.tasks.includes('chat')) { await openDeal(item.deal_id); return openChatFor(item.deal_id, item); }
      return openDeal(item.deal_id);
    } catch (error) { if (me() === who) say(reason(error)); }
  };
  window.gimiTeamOwnerNoticeV120 = async function (offerId, noticeId) {
    await markRead(noticeId);
    const deal = typeof deals !== 'undefined' ? deals.find(d => d.offer_id === offerId) : null;
    if (deal && typeof openDealFlow === 'function') return openDealFlow(deal.id);
    say('Сделка уже недоступна');
  };
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (notice) {
      if (notice?.offer_id && NOTICE_TASK.has(notice.title)) return `<button class="btn small" onclick="gimiTeamNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}',${notice.title === 'Новое сообщение по сделке'})">${notice.title === 'Новое сообщение по сделке' ? 'Открыть переписку' : 'Открыть задачу'}</button>`;
      if (notice?.title === 'Назначение по сделке снято') return '';
      if (notice?.offer_id && NOTICE_OWNER.has(notice.title)) return `<button class="btn small" onclick="gimiTeamOwnerNoticeV120('${safe(notice.offer_id)}','${safe(notice.id)}')">Открыть сделку</button>`;
      return base.apply(this, arguments);
    };
  }

  /* ---------- Вход из бизнес-инструментов ---------- */
  if (typeof openBusinessHub === 'function') {
    const base = openBusinessHub;
    openBusinessHub = async function () {
      const result = await base.apply(this, arguments);
      try {
        fresh();
        const host = result?.host; if (!host?.isConnected || unavailable || !me()) return result;
        const who = me(), data = await rpc('my');
        if (me() !== who || !host.isConnected || host.querySelector('[data-team-hub-v120]')) return result;
        const count = (data.items || []).length;
        if (!count && !data.can_board) return result;
        const card = document.createElement('article'); card.className = 'card team-hub-v120'; card.dataset.teamHubV120 = '';
        card.innerHTML = `<b>Сделки команды</b><p class="small muted">Ответственные по сделкам магазина: переписка, подготовка и выдача заказа.</p><div class="workspace-actions">${count ? `<button class="btn" type="button" data-team-hub="tasks">Мои задачи по сделкам · ${count}</button>` : ''}${data.can_board ? '<button class="btn ghost" type="button" data-team-hub="board">Сделки и ответственные</button>' : ''}</div>`;
        host.prepend(card);
        card.querySelector('[data-team-hub=tasks]')?.addEventListener('click', () => openTasks());
        card.querySelector('[data-team-hub=board]')?.addEventListener('click', () => openBoard(''));
      } catch {}
      return result;
    };
  }

  setInterval(fresh, 1500);
  window.gimiTeamV120 = { openTasks, openDeal, openBoard, openAssign, state: id => { fresh(); return states.get(id) || null; }, get unavailable() { return unavailable; } };
})();

;
/* money-v121.js */
/* Гими v121 — единый разбор денежных сумм.
   Поля цены и бюджета принимают привычную запись: 40000, 40 000 (в том числе с неразрывным и узким пробелом),
   40000 ₽, 40 000 руб., а там, где допустимы копейки, — 40000,50 и 40000.50.
   Отрицательные, неоднозначные и нераспознаваемые значения отклоняются с объяснением — сумма молча не меняется.
   Диапазон и точность каждого поля берутся из его прежних атрибутов (min, max, step). Сервер проверяет значение независимо.
   Под полем показывается однозначная итоговая сумма. Расчёты — в целых копейках, без дробной арифметики. */
(() => {
  'use strict';
  const GROUP = '[\\u0020\\u00A0\\u202F\\u2009\\u2007]';          // пробел, неразрывный, узкий неразрывный, тонкий, цифровой
  const CURRENCY = new RegExp('(?:' + GROUP + ')*(?:₽|руб(?:лей|ля|ль)?\\.?|р\\.?|rub\\.?)$', 'i');
  const SPACE = new RegExp(GROUP, 'g'), SPLIT = new RegExp(GROUP + '+');
  const NBSP = ' ';
  const bad = error => ({ ok: false, empty: false, error });

  /* Текст атрибута (min/max) → копейки. Атрибуты пишет код сайта, поэтому допускается обычная запись числа. */
  function attrMinor(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number * 100) : null;
  }
  /* Копейки → «40 000 ₽» или «40 000,50 ₽». */
  function format(minor) {
    if (minor === null || minor === undefined || !Number.isFinite(Number(minor))) return '';
    const value = Math.round(Number(minor)), rub = Math.trunc(value / 100), kop = Math.abs(value % 100);
    return String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) + (kop ? ',' + String(kop).padStart(2, '0') : '') + NBSP + '₽';
  }
  /* Разбор суммы. decimals: 0 — только рубли, 2 — допустимы копейки. min/max — в копейках или null. */
  function parse(raw, { decimals = 0, min = null, max = null, required = false } = {}) {
    let text = String(raw ?? '').replace(/[−‒–—]/g, '-').replace(/^[\s    ]+|[\s    ]+$/g, '');
    if (!text) return required ? { ok: false, empty: true, error: 'Укажите сумму' } : { ok: true, empty: true, value: '', minor: null, text: '' };
    text = text.replace(CURRENCY, '').replace(/^₽/, '').replace(/^[\s    ]+|[\s    ]+$/g, '');
    if (!text) return bad('Укажите сумму цифрами, например 40 000');
    if (text.startsWith('-')) return bad('Сумма не может быть отрицательной');
    if (text.startsWith('+')) return bad('Уберите знак «+» перед суммой');
    if (!new RegExp('^(?:[0-9.,]|' + GROUP + ')+$').test(text)) return bad('Сумму нужно указать цифрами, например 40 000. Слова и сокращения вроде «тыс.» не распознаются');
    const marks = text.match(/[.,]/g) || [];
    if (marks.length > 1) return bad('Лишний разделитель: оставьте одну запятую перед копейками, а тысячи отделяйте пробелом');
    let whole = text, cents = '';
    if (marks.length === 1) {
      [whole, cents] = text.split(/[.,]/);
      whole = whole.replace(/[\s    ]+$/, '');
      if (!whole) return bad('Перед запятой нужна сумма в рублях');
      if (!/^\d+$/.test(cents)) return bad('После запятой укажите копейки — одну или две цифры');
      if (cents.length === 3 && /^\d{1,3}$/.test(whole)) return bad(`Непонятно: это ${format(Number(whole + cents) * 100)} или ${whole},${cents}? Напишите тысячи без точки и запятой: ${whole}${NBSP}${cents}`);
      if (cents.length > 2) return bad('Копейки — не больше двух цифр после запятой');
    }
    let digits = whole;
    if (SPACE.test(whole)) {
      SPACE.lastIndex = 0;
      const groups = whole.split(SPLIT);
      if (!/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some(part => !/^\d{3}$/.test(part))) return bad('Проверьте пробелы: тысячи отделяются по три цифры, например 40 000');
      digits = groups.join('');
    }
    SPACE.lastIndex = 0;
    if (!/^\d+$/.test(digits)) return bad('Сумму нужно указать цифрами, например 40 000');
    digits = digits.replace(/^0+(?=\d)/, '');
    if (digits.length > 12) return bad('Слишком большая сумма');
    const kop = Number((cents + '00').slice(0, 2)), minor = Number(digits) * 100 + kop;
    const value = kop ? `${digits}.${String(kop).padStart(2, '0')}` : digits;
    const out = error => ({ ok: false, empty: false, error, value, minor });   // запись понятна, но сумма не подходит полю
    if (!decimals && kop) return out('В этом поле сумма указывается без копеек — целыми рублями');
    if (min !== null && minor < min) return out(minor === 0 ? 'Сумма должна быть больше нуля' : `Сумма — не меньше ${format(min)}`);
    if (max !== null && minor > max) return out(`Сумма — не больше ${format(max)}`);
    return { ok: true, empty: false, value, minor, text: format(minor) };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { parse, format, attrMinor };
  if (typeof document === 'undefined') return;

  /* ---------- Какие поля считаются денежными ---------- */
  const NAMES = new Set(['budget', 'price', 'wanted_price', 'offer_shipping_cost', 'amount', 'threshold', 'min_budget', 'max_budget']);
  const TEXT_FIELDS = { individual_cost: { min: 0, max: 100000000, decimals: 2 }, group_cost: { min: 0, max: 1000000000, decimals: 2 } };   // доставка совместной покупки: уже текстовые поля
  const PASTE_ONLY = new Set(['homeMinV231', 'homeMaxV231', 'catalogMinV2321', 'catalogMaxV2321']);                                        // фильтры цены: остаются числовыми, понимают вставку
  const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const typed = input => native.get.call(input);                                                                                           // то, что человек видит в поле
  function moneyField(input) {
    if (!(input instanceof HTMLInputElement)) return false;
    if (input.dataset.moneyV121) return true;
    const name = input.name || '';
    if (TEXT_FIELDS[name] && input.type === 'text' && input.getAttribute('inputmode') === 'decimal') return true;
    if (input.type !== 'number' || PASTE_ONLY.has(input.id)) return false;
    if (NAMES.has(name) || name.startsWith('price_')) return true;
    if (name === 'step' && input.getAttribute('step') === '0.01' && input.getAttribute('min') === '0.01') return true;                    // минимальный шаг торгов
    if ((name === 'min' || name === 'max') && input.getAttribute('inputmode') === 'decimal') return true;                                  // диапазон бюджета в подписке продавца
    return false;
  }
  function options(input) {
    const fixed = TEXT_FIELDS[input.name] && !input.hasAttribute('min') ? TEXT_FIELDS[input.name] : null;
    if (fixed) return { decimals: fixed.decimals, min: fixed.min, max: fixed.max, required: input.required };
    return { decimals: /\./.test(input.getAttribute('step') || '') ? 2 : 0, min: attrMinor(input.getAttribute('min')), max: attrMinor(input.getAttribute('max')), required: input.required };
  }
  let serial = 0;
  function hintOf(input) {
    let hint = input.dataset.moneyHintV121 ? document.getElementById(input.dataset.moneyHintV121) : null;
    if (hint?.isConnected && hint.parentElement === input.parentElement) return hint;
    hint?.remove();
    hint = document.createElement('span');
    hint.className = 'money-hint-v121'; hint.id = 'moneyHintV121-' + (++serial); hint.setAttribute('role', 'status');
    input.dataset.moneyHintV121 = hint.id;
    const described = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && !id.startsWith('moneyHintV121-'));
    input.setAttribute('aria-describedby', [...described, hint.id].join(' '));
    input.insertAdjacentElement('afterend', hint);
    return hint;
  }
  /* Поле становится текстовым: в нём можно набрать и вставить «40 000 ₽». Набранное не переписывается.
     Остальной код сайта читает из поля уже распознанное число («40000» или «40000.50»), а при непонятной записи — пусто,
     как это было у числового поля. Так сумма не может молча превратиться в другую. */
  function upgrade(input) {
    if (input.dataset.moneyV121) return;
    input.dataset.moneyV121 = '1';
    if (input.type === 'number') {
      const value = typed(input);
      input.type = 'text';
      if (value && typed(input) !== value) native.set.call(input, value);
    }
    input.setAttribute('inputmode', options(input).decimals ? 'decimal' : 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('maxlength', '24');
    Object.defineProperty(input, 'value', {
      configurable: true, enumerable: true,
      get() { const result = parse(typed(this), { decimals: 2 }); return result.value ?? ''; },
      set(next) { native.set.call(this, next === null || next === undefined ? '' : String(next)); check(this); }
    });
    check(input);
  }
  /* Проверка поля: подсказка с итоговой суммой или причина отказа. Набранный текст не меняется. */
  function check(input) {
    const result = parse(typed(input), options(input)), hint = hintOf(input);
    if (input.disabled) { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); hint.textContent = ''; hint.classList.remove('bad'); return result; }
    const wrong = !result.ok && !result.empty;
    input.setCustomValidity(wrong ? result.error : '');
    if (wrong) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    /* Если под полем уже есть общая строка ошибки формы, причина показывается в ней — без повтора. */
    const shared = input.dataset.errorV54 ? document.getElementById(input.dataset.errorV54) : null;
    if (shared && !result.empty) { const note = wrong ? result.error : ''; if (shared.textContent !== note) shared.textContent = note; }
    hint.classList.toggle('bad', wrong && !shared);
    const text = wrong ? (shared ? '' : result.error) : result.empty ? '' : 'Сумма: ' + result.text;
    if (hint.textContent !== text) hint.textContent = text;
    return result;
  }
  const fields = (root = document) => [...root.querySelectorAll('input[data-money-v121]')];
  const wrongField = root => fields(root).find(input => { if (input.disabled) return false; const result = check(input); return !result.ok && !result.empty; }) || null;
  function report(form, input) {
    try {
      if (typeof focusWishFieldV53 === 'function' && form?.elements?.title && form.elements.city && input.name) focusWishFieldV53(form, input.name);
      for (let fold = input.closest('details'); fold; fold = fold.parentElement?.closest('details')) fold.open = true;
      input.focus(); input.scrollIntoView({ block: 'center' });
      if (typeof toast === 'function') toast(input.validationMessage || 'Проверьте сумму');
    } catch {}
  }
  function scan(root = document) {
    for (const input of root.querySelectorAll?.('input') || []) if (!input.dataset.moneyV121 && moneyField(input)) upgrade(input);
  }

  document.addEventListener('input', event => { if (event.target?.dataset?.moneyV121) check(event.target); }, true);
  document.addEventListener('change', event => { if (event.target?.dataset?.moneyV121) check(event.target); }, true);
  /* Данные формы: в них попадает распознанное число, а не набранный текст. */
  const formDataEvents = typeof FormDataEvent === 'function';
  document.addEventListener('formdata', event => {
    const form = event.target; if (!(form instanceof HTMLFormElement)) return;
    for (const input of fields(form)) if (input.name && !input.disabled && event.formData.has(input.name)) event.formData.set(input.name, input.value);
  }, true);
  /* Старые браузеры без события formdata: распознанная сумма записывается в поле перед нажатием кнопки. */
  const settle = root => { for (const input of fields(root)) { const value = input.value; if (value && typed(input) !== value) native.set.call(input, value); } };
  /* Нераспознанная сумма не отправляется: главная кнопка формы объясняет, что исправить. */
  document.addEventListener('click', event => {
    const button = event.target?.closest?.('button, input[type=button], input[type=submit]');
    if (!button || button.disabled) return;
    const form = button.form || button.closest('form'); if (!form) return;
    if (button.type !== 'submit') {
      const main = button.matches('[data-main-action-v51], .btn:not(.ghost):not(.warn):not(.tab):not(.chip)') && !/^\s*(назад|отмена|отменить|закрыть|вернуться)/i.test(button.textContent || '');
      if (main) {
        const input = wrongField(form);
        if (input) { event.preventDefault(); event.stopImmediatePropagation(); report(form, input); return; }
      }
    }
    if (!formDataEvents) settle(form);
  }, true);
  document.addEventListener('submit', event => {
    const form = event.target; if (!(form instanceof HTMLFormElement)) return;
    const input = wrongField(form);
    if (input) { event.preventDefault(); event.stopImmediatePropagation(); report(form, input); return; }
    if (!formDataEvents) settle(form);
  }, true);
  /* Фильтры цены остаются числовыми полями; вставка «40 000 ₽» в них распознаётся тем же разбором. */
  document.addEventListener('paste', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !PASTE_ONLY.has(input.id)) return;
    const result = parse(event.clipboardData?.getData('text') ?? '', { decimals: 0, min: 0, max: null });
    if (!result.ok || result.empty) return;
    event.preventDefault();
    input.value = result.value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);

  let queued = false;
  const queue = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; scan(); }); };
  /* Новые формы подхватываются сразу; изменение ограничений поля (шаг и максимум во время торгов) сразу отражается в подсказке. */
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') { if (record.addedNodes.length) queue(); continue; }
      const input = record.target;
      if (input?.dataset?.moneyV121) check(input); else if (record.attributeName === 'type') queue();
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['type', 'step', 'min', 'max', 'disabled', 'required', 'data-error-v54'] });   // data-error-v54: под полем появилась общая строка ошибки формы — причина остаётся только в ней
  scan();
  window.gimiMoneyV121 = { parse, format, check, scan, typed };
})();

;
/* draft-v121.js */
/* Гими 121 — желание можно начать до входа.
   Гость заполняет обычную форму желания: поля и выбранные фото сохраняются только на этом устройстве.
   Перед публикацией предлагаем войти или зарегистрироваться; после входа открывается та же заполненная форма —
   её проверяет и публикует сам человек отдельным нажатием, лимит публикаций проверяет сервер.
   Черновик, начатый до входа, не подменяет молча черновик аккаунта и не показывается другому аккаунту,
   если ждёт подтверждения почты. Хранится 3 дня; удаляется после перехода в аккаунт или по кнопке. */
(() => {
  'use strict';
  if (typeof openRequestEditor !== 'function' || typeof openAuth !== 'function') return;
  const KEY = 'gimi_guest_wish_v121', FIRST_KEY = 'gimi_first_wish_v113', NOTE_KEY = 'gimi_wish_draft_note_v121_', TTL = 72 * 3600 * 1000, META = 'wish_draft_v121';
  const signedIn = () => typeof user !== 'undefined' && !!user;
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = title => { const text = String(title || '').replace(/\s+/g, ' ').trim(); return text.length > 60 ? text.slice(0, 57).trimEnd() + '…' : text; };
  const named = draft => short(draft?.fields?.title) ? '«' + short(draft.fields.title) + '»' : 'без названия';
  const when = stamp => { try { return new Date(stamp).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const say = text => { if (typeof toast === 'function') toast(text); };
  async function emailMark(email) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gimi121:' + String(email || '').trim().toLowerCase()));
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch { return ''; }
  }

  /* ---------- Хранение на устройстве; при недоступном хранилище черновик живёт в памяти вкладки ---------- */
  let memory = null, memoryFiles = [], storageFailed = false, photosFailed = false;
  const valid = draft => !!draft && draft.v === 1 && typeof draft.id === 'string' && /^[0-9a-f-]{36}$/i.test(draft.id) && draft.fields && typeof draft.fields === 'object'
    && Date.now() - Number(draft.updated) < TTL && Date.now() - Number(draft.updated) > -60000;
  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const draft = JSON.parse(raw); if (valid(draft)) return draft; localStorage.removeItem(KEY); forgetPhotos(); }
    } catch { /* хранилище недоступно */ }
    return valid(memory) ? memory : null;
  }
  function write(draft) {
    memory = draft;
    try { localStorage.setItem(KEY, JSON.stringify(draft)); storageFailed = false; return true; } catch { storageFailed = true; return false; }
  }
  function forgetPhotos() {
    memoryFiles = [];
    try { if (typeof queueDraftMediaV54 === 'function') void queueDraftMediaV54(KEY, () => draftMediaTransactionV54('readwrite', store => store.delete(KEY))).catch(() => {}); } catch { /* нет хранилища фото */ }
  }
  function drop() { memory = null; live = ''; try { localStorage.removeItem(KEY); } catch { /* хранилище недоступно */ } forgetPhotos(); }
  let photoSignature = '';
  function savePhotos(id, files) {
    memoryFiles = files.slice();
    const signature = JSON.stringify([id, files.map(f => [f.name, f.size, f.lastModified])]);
    if (signature === photoSignature) return Promise.resolve(!photosFailed);
    photoSignature = signature;
    if (typeof queueDraftMediaV54 !== 'function') { photosFailed = files.length > 0; return Promise.resolve(!photosFailed); }
    return queueDraftMediaV54(KEY, () => draftMediaTransactionV54('readwrite', store => files.length ? store.put({ key: KEY, id, files, updated: Date.now() }) : store.delete(KEY)))
      .then(() => { photosFailed = false; return true; }, () => { photosFailed = files.length > 0; if (photoSignature === signature) photoSignature = ''; return false; });
  }
  async function loadPhotos(id) {
    try {
      await (typeof draftMediaQueuesV54 !== 'undefined' && draftMediaQueuesV54.get(KEY) || Promise.resolve());
      const record = await draftMediaTransactionV54('readonly', store => store.get(KEY));
      if (record?.id === id && Array.isArray(record.files)) return record.files.filter(f => f instanceof Blob && f.size > 0);
    } catch { /* фото остались только в памяти вкладки */ }
    return memory?.id === id ? memoryFiles.slice() : [];
  }

  /* ---------- Форма гостя ---------- */
  let live = '';      // черновик, который заполняется в этой вкладке прямо сейчас: его возвращаем в форму без вопросов
  let bound = null;   // { form, state, status, paused, timer, initial }
  const currentForm = () => document.querySelector('#modal form');
  const stateFiles = state => { try { return (typeof orderedRequestItemsV54 === 'function' ? orderedRequestItemsV54(state).filter(x => x.kind === 'new').map(x => x.item.file) : (state.files || []).map(x => x.file)).filter(Boolean); } catch { return []; } };
  function statusText(binding, text) { if (binding?.status?.isConnected && binding.status.textContent !== text) binding.status.textContent = text; }
  function savedNote(binding, okPhotos = true) {
    const photos = stateFiles(binding.state).length;
    if (storageFailed) return 'Сохранить черновик на устройстве не получилось (так бывает в приватном режиме). Не закрывай и не обновляй эту вкладку: войди в ней — форма останется заполненной.';
    if (photos && !okPhotos) return 'Текст черновика сохранён на этом устройстве, а фото сохранить не удалось: после обновления страницы их нужно будет выбрать заново.';
    return (photos ? 'Черновик и фото сохранены' : 'Черновик сохранён') + ' на этом устройстве. Войти или зарегистрироваться понадобится только перед публикацией.';
  }
  function save(binding) {
    if (!binding || binding !== bound || binding.paused || signedIn() || !binding.form.isConnected || requestEditorState !== binding.state) return;
    const fields = draftFieldsV52(binding.form), files = stateFiles(binding.state);
    if (!live && JSON.stringify(fields) === binding.initial && !files.length) return;   // в форме ещё ничего не меняли
    live = binding.state.id;
    const previous = read();
    write({ v: 1, id: binding.state.id, fields, updated: Date.now(), wait: previous?.id === binding.state.id ? previous.wait || '' : '', photos: files.length });
    statusText(binding, savedNote(binding));
    void savePhotos(binding.state.id, files).then(ok => { if (binding === bound) statusText(binding, savedNote(binding, ok)); });
  }
  async function fill(binding, draft) {
    const { form, state } = binding;
    const files = await loadPhotos(draft.id);
    if (binding !== bound || !form.isConnected || requestEditorState !== state) return false;
    const fields = draft.fields, picker = form.querySelector('.category-picker');
    if (picker && typeof isKnownCategory === 'function' && isKnownCategory(fields.category)) {
      picker.outerHTML = categoryPicker(fields.category);
      const current = form.querySelector('.category-picker');
      if (typeof refreshRequestFields === 'function') refreshRequestFields(current);
      if (typeof refreshGenericBrandFields === 'function') refreshGenericBrandFields(current);
    }
    for (const [name, value] of Object.entries(fields)) {
      const el = form.elements.namedItem(name);
      if (!el || ['category', 'categoryParent', 'categoryChild'].includes(name) || el.type === 'file' || el instanceof RadioNodeList) continue;
      if (el.type === 'checkbox') el.checked = value === true; else el.value = String(value ?? '');
    }
    state.id = draft.id;
    for (const item of state.files) URL.revokeObjectURL(item.url);
    state.files = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    if (typeof renderRequestPhotoDraft === 'function') renderRequestPhotoDraft();
    if (typeof refreshRequestBudget === 'function') refreshRequestBudget(form);
    memoryFiles = files.slice(); photoSignature = JSON.stringify([draft.id, files.map(f => [f.name, f.size, f.lastModified])]);
    live = draft.id; binding.paused = false;
    form.dispatchEvent(new Event('input', { bubbles: true }));
    return { photos: files.length, lost: Math.max(0, Number(draft.photos || 0) - files.length) };
  }
  /* Служебная заметка о сохранении: вместе с остальными заметками формы (их место выбирает оформление формы). */
  function statusBox(form) {
    const box = document.createElement('section');
    box.className = 'draft-recovery-v52 guest-draft-v121'; box.setAttribute('aria-label', 'Черновик');
    const status = document.createElement('p'); status.className = 'small muted'; status.setAttribute('role', 'status');
    box.append(status);
    const notes = form.querySelector('.form-notes-v87');
    if (notes) notes.append(box); else form.prepend(box);
    return status;
  }
  /* Вопрос о найденном черновике: всегда наверху формы, на любом шаге. */
  function askBox(form, text, onResume, onDiscard) {
    const box = document.createElement('section');
    box.className = 'guest-ask-v121'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Найден черновик желания');
    const note = document.createElement('p'); note.textContent = text;
    const actions = document.createElement('div'); actions.className = 'draft-actions-v52';
    const resume = document.createElement('button'); resume.type = 'button'; resume.className = 'btn ghost'; resume.textContent = 'Продолжить черновик'; resume.dataset.guestResumeV121 = '';
    const discard = document.createElement('button'); discard.type = 'button'; discard.className = 'mini-link'; discard.textContent = 'Удалить черновик'; discard.dataset.guestDiscardV121 = '';
    resume.onclick = async () => { resume.disabled = true; try { await onResume(box); } finally { resume.disabled = false; } };
    discard.onclick = () => onDiscard(box);
    actions.append(resume, discard); box.append(note, actions);
    const anchor = form.querySelector(':scope > .wizard-progress-v59');
    if (anchor) anchor.after(box); else form.prepend(box);
    return box;
  }
  function bindGuest(prefill) {
    const form = currentForm(), state = requestEditorState;
    if (!form || !state || state.editing || !form.elements.title || form.querySelector('.guest-draft-v121')) return;
    try { localStorage.removeItem(FIRST_KEY); localStorage.removeItem('gimi-pending-wish-v66'); } catch { /* хранилище недоступно */ }   // прежние короткие заметки о тексте заменены полным черновиком
    const status = statusBox(form);
    const binding = bound = { form, state, status, paused: false, initial: '' };
    const stored = read(), hasPrefill = Object.values(prefill || {}).some(Boolean);
    const pristine = JSON.stringify(draftFieldsV52(form));
    binding.initial = hasPrefill ? '' : pristine;
    status.textContent = 'Желание можно заполнить без входа. Войти или зарегистрироваться понадобится только перед публикацией — форма сохранится на этом устройстве.';
    if (stored && stored.id === live) {
      /* Возврат в форму в этой же вкладке (например, с экрана входа): продолжаем без вопросов. */
      void fill(binding, stored).then(result => { if (result) statusText(binding, savedNote(binding)); });
    } else if (stored) {
      /* На устройстве уже есть черновик: молча не заменяем. Пока человек не выбрал, новый текст не сохраняется. */
      binding.paused = true;
      const different = hasPrefill && String(prefill.title || '').trim() !== String(stored.fields.title || '').trim();
      askBox(form, `На этом устройстве есть черновик желания ${named(stored)} от ${when(stored.updated)}` + (stored.photos ? ', с фото' : '') + '. '
        + (different ? 'Новый текст пока не сохраняется, чтобы не стереть прежний: выбери, что сделать с черновиком.' : 'Продолжить его или начать заново?'), async box => {
        const result = await fill(binding, stored);
        if (!result) return;
        box.remove();
        const text = 'Черновик восстановлен' + (result.photos ? ' вместе с фото' : '') + (result.lost ? '. Фото восстановить не удалось — выбери их заново' : '') + '. Проверь поля перед публикацией.';
        statusText(binding, text); say(text);
      }, box => {
        drop(); box.remove(); binding.paused = false;
        statusText(binding, 'Черновик удалён. Можно заполнить желание заново.'); say('Черновик удалён');
        if (hasPrefill) save(binding);
      });
    } else if (hasPrefill) save(binding);
    const queue = () => { clearTimeout(binding.timer); binding.timer = setTimeout(() => save(binding), 300); };
    form.addEventListener('input', queue); form.addEventListener('change', queue);
    /* Фото обрабатываются не мгновенно: сверяем состав раз в секунду, пока форма открыта. */
    binding.poll = setInterval(() => { if (binding !== bound || !form.isConnected) { clearInterval(binding.poll); return; } if (!binding.paused && live === state.id && stateFiles(state).length !== memoryFiles.length) save(binding); }, 1000);
  }
  /* Вошедший пользователь открыл форму, а на устройстве остался черновик, начатый до входа. */
  function offerDeviceDraft() {
    const form = currentForm(), state = requestEditorState, stored = read();
    if (!form || !state || state.editing || !stored || !form.elements.title || form.querySelector('.guest-ask-v121') || stored.wait && stored.wait !== userMark) return;
    const own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', user.id) : null, actor = user.id;
    askBox(form, `На этом устройстве есть черновик желания ${named(stored)}, начатый до входа (${when(stored.updated)}).` + (own && own.id !== stored.id ? ' Если продолжить его, он заменит сохранённый черновик этого аккаунта.' : ''), async box => {
      if (user?.id !== actor || !form.isConnected) return;
      if (own && own.id !== stored.id && typeof socialRpc === 'function') socialRpc('draft_delete', { id: own.id }).catch(() => {});
      if (await adopt(stored, actor, form)) box.remove();
    }, box => { drop(); box.remove(); say('Черновик удалён'); });
  }
  /* Строка желания на главной по-старому сама открывает форму с введённым текстом сразу после входа.
     Теперь этот текст уже лежит в полном черновике: повторное открытие формы только с названием не нужно
     (а если черновик ждёт другой аккаунт — и недопустимо). */
  let heroTitle = '', skipHero = null;
  const openEditorBase = openRequestEditor;
  openRequestEditor = function (id = null, prefill = {}) {
    const asked = String(prefill?.title || '').trim();
    if (!id && signedIn() && skipHero && asked && asked === skipHero.title && Date.now() < skipHero.until && !adopting) { skipHero = null; return; }
    if (!id && !signedIn() && asked) heroTitle = asked;
    const result = openEditorBase.apply(this, arguments);
    try { if (!id && !signedIn()) bindGuest(prefill); else if (!id && signedIn() && !adopting) offerDeviceDraft(); } catch (error) { console.warn('Черновик до входа недоступен'); }
    return result;
  };

  /* ---------- Публикация гостем: сначала вход ---------- */
  document.addEventListener('submit', event => {
    const binding = bound;
    if (!binding || event.target !== binding.form || signedIn()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const form = binding.form;
    if (binding.paused) { form.querySelector('.guest-ask-v121')?.scrollIntoView({ block: 'center' }); form.querySelector('[data-guest-resume-v121]')?.focus(); return say('Сначала выбери: продолжить прежний черновик или удалить его'); }
    const invalid = [...form.elements].find(el => el.willValidate && !el.checkValidity());
    if (invalid) { try { if (typeof focusWishFieldV53 === 'function' && invalid.name) focusWishFieldV53(form, invalid.name); } catch { /* поле найдёт сам браузер */ } invalid.reportValidity(); return; }
    clearTimeout(binding.timer); live = binding.state.id; save(binding);
    /* Экран входа — отдельный шаг: «Назад» возвращает в заполненную форму. */
    try { if (typeof enterViewV50 === 'function') enterViewV50('auth:wish', () => openAuth()); } catch { /* без истории переходов */ }
    openAuth();
  }, true);
  window.addEventListener('pagehide', () => { if (bound && !signedIn()) { clearTimeout(bound.timer); save(bound); } });

  /* Экран входа объясняет, зачем он открылся и что будет с формой. */
  function paintLead() {
    const draft = signedIn() ? null : read();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (!draft || !lead || lead.dataset.guestWishV121) return;
    lead.dataset.guestWishV121 = '1';
    lead.textContent = short(draft.fields.title) ? 'Войди или зарегистрируйся, чтобы опубликовать желание ' + named(draft) : 'Войди или зарегистрируйся, чтобы опубликовать желание';
    document.querySelector('#modal .auth-draft-v113')?.remove();
    const note = document.createElement('p'); note.className = 'auth-draft-v113 auth-draft-v121';
    note.textContent = storageFailed
      ? 'Сохранить черновик на устройстве не получилось. Войди в этой же вкладке и не обновляй страницу — форма останется заполненной. При регистрации с подтверждением почты желание придётся ввести заново.'
      : (draft.photos ? 'Заполненная форма и фото сохранены' : 'Заполненная форма сохранена') + ' на этом устройстве. После входа откроем её — проверишь и опубликуешь сам.' + (photosFailed ? ' Фото сохранить не удалось: после обновления страницы их нужно выбрать заново.' : '');
    lead.after(note);
  }
  const openAuthBase = openAuth;
  openAuth = function () { const result = openAuthBase.apply(this, arguments); try { paintLead(); } catch { /* экран входа без пояснения */ } return result; };

  /* Регистрация: отмечаем в аккаунте, что на устройстве остался черновик (только дата, без текста),
     а если нужна почта — привязываем черновик к этому адресу, чтобы он не открылся другому аккаунту. */
  const authSubmitBase = authSubmit;
  /* Вход «видят» все открытые вкладки сайта. Черновик сам открывает только та, где человек вошёл:
     вкладка из письма (в адресе был ключ входа) или вкладка, где только что был открыт экран входа. */
  let hashLogin = /[#&]access_token=/.test(location.hash), authSeenAt = 0, actedHere = false;
  authSubmit = async function (event) {
    authSeenAt = Date.now();
    const signup = event?.submitter?.value === 'signup', draft = signup ? read() : null;
    const email = signup ? String(new FormData(event.target).get('email') || '') : '';
    let unpatch = null;
    if (draft && typeof db !== 'undefined' && db?.auth?.signUp) {
      const auth = db.auth, base = auth.signUp, own = Object.prototype.hasOwnProperty.call(auth, 'signUp');
      auth.signUp = function (credentials) { return base.call(this, { ...credentials, options: { ...(credentials?.options || {}), data: { ...(credentials?.options?.data || {}), [META]: new Date().toISOString() } } }); };
      unpatch = () => { if (own) auth.signUp = base; else delete auth.signUp; };
    }
    let result;
    try { result = await authSubmitBase.apply(this, arguments); } finally { unpatch?.(); }
    authSeenAt = Date.now();
    const waiting = read();
    if (signup && waiting && !signedIn() && !overlayOpen()) {
      write({ ...waiting, wait: await emailMark(email), updated: Date.now() });
      modal({
        title: 'Подтверди почту',
        body: `<p>Мы отправили письмо со ссылкой для подтверждения.</p>
<p>Черновик желания ${safe(named(waiting))}${storageFailed ? ' сохранить на устройстве не получилось: после подтверждения почты желание нужно будет ввести заново.' : (waiting.photos && !photosFailed ? ' и фото сохранены' : ' сохранён') + ' на этом устройстве. Открой ссылку из письма <strong>на этом же устройстве и в этом же браузере</strong> — форма откроется заполненной, а публиковать её будешь ты.'}</p>
<p class="small muted">Если открыть письмо на другом устройстве или в другом браузере, черновика там не будет: он останется здесь и будет ждать 3 дня. Войди здесь — и он откроется.</p>
<button class="btn block" type="button" onclick="closeModal()">Понятно</button>`
      });
    }
    return result;
  };

  /* ---------- После входа ---------- */
  let adopting = false, userMark = '', lastUser = null, timer = 0;
  /* Черновик переходит в аккаунт: дальше работает обычный черновик аккаунта на этом устройстве. */
  async function adopt(draft, actor, openForm = null) {
    if (adopting || !signedIn() || user.id !== actor) return false;
    adopting = true;
    try {
      const files = await loadPhotos(draft.id);
      if (!signedIn() || user.id !== actor) return false;
      const key = draftKeyV52('wish', actor), saved = { kind: 'wish', actor, id: draft.id, fields: draft.fields, updated: draft.updated };
      try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* останется в памяти вкладки */ }
      localDraftPhotosV52.set(key, files);
      try { if (typeof queueDraftMediaV54 === 'function') await queueDraftMediaV54(key, () => draftMediaTransactionV54('readwrite', store => files.length ? store.put({ key, id: draft.id, files, updated: Date.now() }) : store.delete(key))); } catch { /* фото остались в памяти вкладки */ }
      if (!signedIn() || user.id !== actor) return false;
      let form = openForm;
      if (!form?.isConnected) { openRequestEditor(null, {}); form = currentForm(); }
      const binding = localDraftBindingsV52.get('wish');
      if (!form?.elements?.title || !binding || binding.form !== form) return false;
      const restored = await restoreLocalDraftV52(binding, 'wish', saved);
      if (restored === false) return false;
      for (const node of form.querySelectorAll('.draft-actions-v52, .guest-draft-v121, .guest-ask-v121')) node.remove();
      drop();
      const lost = Math.max(0, Number(draft.photos || 0) - files.length);
      binding.status.textContent = 'Черновик, начатый до входа, восстановлен' + (files.length ? ' вместе с фото' : '') + (lost ? '. Фото восстановить не удалось — выбери их заново' : '') + '. Проверь его и опубликуй, когда будешь готов.';
      say('Черновик восстановлен. Проверь его и опубликуй, когда будешь готов');
      return true;
    } finally { adopting = false; }
  }
  function conflict(draft, own, actor) {
    modal({
      title: 'Два черновика желания',
      body: `<div class="draft-conflict-v121"><p>В этом аккаунте на устройстве уже сохранён черновик ${safe(named(own))} (${safe(when(own.updated))}).</p>
<p>До входа здесь начато новое желание ${safe(named(draft))} (${safe(when(draft.updated))}).</p>
<p class="small muted">На устройстве хранится один черновик желания для аккаунта. Ничего не заменено — выбери, какой оставить.</p>
<button class="btn block" type="button" data-conflict-v121="new">Продолжить новое — прежний черновик удалить</button>
<button class="btn ghost block" type="button" data-conflict-v121="old">Оставить прежний — новое удалить</button>
<button class="btn ghost block" type="button" data-conflict-v121="later">Решить позже</button></div>`
    });
    const host = document.querySelector('#modal .draft-conflict-v121');
    host?.addEventListener('click', async event => {
      const choice = event.target.closest('[data-conflict-v121]')?.dataset.conflictV121;
      if (!choice || !signedIn() || user.id !== actor) return;
      for (const button of host.querySelectorAll('button')) button.disabled = true;
      if (choice === 'new') {
        if (typeof socialRpc === 'function' && own.id !== draft.id) socialRpc('draft_delete', { id: own.id }).catch(() => {});
        closeModal(); await adopt(draft, actor);
      } else if (choice === 'old') { drop(); closeModal(); openRequestEditor(null, {}); say('Оставлен прежний черновик. Нажми «Продолжить черновик», чтобы открыть его'); }
      else { closeModal(); say('Оба черновика на месте. Новый предложим, когда откроешь форму желания'); }
    });
  }
  function seenHere(actor) { try { const stamp = user.user_metadata?.[META]; if (stamp) localStorage.setItem(NOTE_KEY + actor, stamp); } catch { /* хранилище недоступно */ } }
  /* Письмо открыли на другом устройстве: объясняем, где остался черновик. */
  function explainOtherDevice(actor) {
    try {
      const stamp = user.user_metadata?.[META], age = Date.now() - Date.parse(stamp);
      if (!stamp || !(age >= 0 && age < TTL) || localStorage.getItem(NOTE_KEY + actor) === stamp) return;
      if (typeof requests !== 'undefined' && requests.some(r => r.buyer_id === actor)) return;          // желание уже опубликовано
      if (typeof readLocalDraftV52 === 'function' && readLocalDraftV52('wish', actor)) return;           // черновик уже в этом аккаунте на этом устройстве
      localStorage.setItem(NOTE_KEY + actor, stamp);
      modal({
        title: 'Черновик остался на другом устройстве',
        body: `<p>Перед регистрацией ты начал заполнять желание. Его черновик сохранён только на том устройстве и в том браузере, где ты его заполнял, — сюда он не передаётся.</p>
<p>Открой сайт там и войди в этот аккаунт: форма откроется заполненной. Черновик ждёт 3 дня.</p>
<p class="small muted">Здесь желание можно создать заново.</p>
<button class="btn block" type="button" onclick="closeModal();openRequest()">Создать желание здесь</button>
<button class="btn ghost block" type="button" onclick="closeModal()">Понятно</button>`
      });
    } catch { /* без пояснения */ }
  }
  async function afterLogin(expected, tries = 0) {
    clearTimeout(timer);
    if (!signedIn() || user.id !== expected) return;
    const again = () => { if (tries < 1200) timer = setTimeout(() => afterLogin(expected, tries + 1), 500); };
    userMark = userMark || await emailMark(user.email);
    if (!signedIn() || user.id !== expected) return;
    const draft = read();
    const profileReady = typeof profile !== 'undefined' && profile && profile.id === expected;
    if (!draft || draft.wait && draft.wait !== userMark) {
      /* Своего черновика на этом устройстве нет (или он ждёт другой аккаунт и этому не показывается). */
      if (!draft && user.user_metadata?.[META]) { if (overlayOpen() || !profileReady || document.visibilityState === 'hidden') return again(); explainOtherDevice(expected); }
      return;
    }
    seenHere(expected);                                                                       // черновик на этом устройстве: пояснение про другое устройство здесь не нужно
    if (!actedHere) return;                                                                   // вошли не в этой вкладке или черновик давний: предложим кнопкой, сами не открываем
    if (document.visibilityState === 'hidden') return again();                                // вкладка в фоне подождёт: черновик откроет та, на которую смотрит человек
    if (overlayOpen() || (!profileReady && tries < 12) || typeof requestEditorState !== 'undefined' && requestEditorState?.busy) return again();
    const own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', expected) : null;
    if (own && own.id !== draft.id) return conflict(draft, own, expected);
    if (!await adopt(draft, expected) && signedIn() && user.id === expected && read()) again();
  }
  /* ---------- Главная: напоминание о черновике с действиями «Продолжить» и «Удалить черновик» ---------- */
  let barSignature = '';
  function paintBar() {
    const anchor = document.getElementById('wishBarV64');
    if (!anchor) return;
    const draft = read(), mine = draft && (!signedIn() ? true : !draft.wait || draft.wait === userMark);
    const editing = !!(bound && bound.form.isConnected && overlayOpen()) || adopting;
    const signature = mine && !editing ? [signedIn() ? user.id : 'guest', draft.id, draft.updated].join('|') : '';
    let bar = document.getElementById('guestDraftBarV121');
    if (signature === barSignature && (!!bar === !!signature)) return;
    barSignature = signature;
    if (!signature) { bar?.remove(); return; }
    if (!bar) {
      bar = document.createElement('section'); bar.id = 'guestDraftBarV121'; bar.className = 'guest-bar-v121'; bar.setAttribute('aria-label', 'Черновик желания');
      bar.innerHTML = '<p></p><div><button type="button" class="btn ghost" data-guest-bar-v121="resume">Продолжить</button><button type="button" class="mini-link" data-guest-bar-v121="discard">Удалить черновик</button></div>';
      bar.addEventListener('click', event => {
        const action = event.target.closest('[data-guest-bar-v121]')?.dataset.guestBarV121, stored = read();
        if (!action || !stored) return;
        if (action === 'discard') { drop(); say('Черновик удалён'); return paintBar(); }
        if (!signedIn()) { live = stored.id; openRequestEditor(null, {}); return; }
        const actor = user.id, own = typeof readLocalDraftV52 === 'function' ? readLocalDraftV52('wish', actor) : null;
        if (own && own.id !== stored.id) conflict(stored, own, actor); else void adopt(stored, actor);
      });
      anchor.after(bar);   // сразу под строкой желания — на первом экране
    }
    bar.querySelector('p').textContent = `Черновик желания ${named(draft)}${draft.photos ? ' с фото' : ''} сохранён на этом устройстве` + (signedIn() ? ' — он начат до входа.' : '.');
  }
  setInterval(() => {
    const id = signedIn() ? user.id : null;
    if (!id && overlayOpen() && document.querySelector('#modal .auth-lead-v65, #modal .auth-form-v65')) authSeenAt = Date.now();
    if (id !== lastUser) {
      lastUser = id; userMark = ''; clearTimeout(timer);
      actedHere = !!id && (hashLogin || Date.now() - authSeenAt < 8000); if (id) hashLogin = false;
      skipHero = id && heroTitle ? { title: heroTitle, until: Date.now() + 20000 } : null; heroTitle = '';
      if (id) { bound = null; void afterLogin(id); }
    }
    try { paintBar(); } catch { /* главная без напоминания */ }
  }, 300);

  window.gimiGuestWishV121 = { read, drop };
})();

;
/* clarity-v121.js */
/* Гими v121 — понятные статусы ожидания, первый экран карточки и причины недоступных действий.

   1. Статусы. Одна таблица соответствия «состояние на сервере → подпись и чей следующий шаг» для желания,
      предложения, сделки и совместной покупки. Этап сделки, подтверждения сторон, наличие и то, кто написал
      последним, приходят одним чтением public.gimi_states_v121() (только свои записи). Одна и та же подпись
      показывается в карточке, в «Моих делах», в сделке и в уведомлениях. Если данных недостаточно —
      нейтральное «Условия требуют уточнения»; пока данные не получены, остаётся прежняя общая подпись.
   2. Первый экран. Вверху карточки — статус и главное действие; второстепенное (сверка с желанием, заметки,
      история, срок актуальности) убрано в раскрывающиеся блоки. Ничего не удаляется: существующие кнопки и
      блоки переносятся целиком, вместе со своими обработчиками.
   3. Причины. Рядом с недоступным действием — краткая причина и следующий шаг (текстом, не подсказкой при
      наведении). Причина берётся из тех же данных, по которым действие недоступно. Серверные проверки
      остаются прежними: модуль только объясняет. */
(function (root) {
  'use strict';

  const WHO = { you: 'Ваш шаг', seller: 'Шаг продавца', buyer: 'Шаг покупателя', sellers: 'Шаг продавцов', both: 'Нужны обе стороны', members: 'Шаг участников', none: '' };
  const make = (key, label, who, hint, action, tone) => ({ key, label, who, whoText: WHO[who] || '', hint: hint || '', action: action || null, tone: tone || (who === 'you' ? 'act' : who === 'none' ? 'done' : 'wait') });

  /* ---------- Сделка: чистая функция (её же проверяет supabase/tests/states_v121_unit.mjs) ---------- */
  /* d — строка gimi_states_v121().deals; ctx: { deliveryUnknown, service, period } — то, что известно из снимка условий. */
  function dealState(d, ctx) {
    ctx = ctx || {};
    const buyer = d.role === 'buyer', other = buyer ? 'seller' : 'buyer';
    const open = { kind: 'deal', id: d.deal_id, label: 'Открыть сделку' }, chat = { kind: 'chat', id: d.offer_id, label: 'Открыть переписку' };
    const stage = d.status === 'cancelled' ? 'cancelled' : d.status === 'completed' ? 'completed' : d.stage;
    switch (stage) {
      case 'cancelled': return make('deal_cancelled', 'Сделка отменена', 'none', 'Причина и подробности сохранены в истории сделки.', open, 'stop');
      case 'completed': return make('deal_completed', 'Сделка завершена', 'none', buyer ? 'Можно оставить отзыв продавцу.' : 'История сделки сохранена.', open, 'done');
      case 'selected': {
        const mine = buyer ? d.buyer_agreed : d.seller_agreed, theirs = buyer ? d.seller_agreed : d.buyer_agreed;
        if (d.date_proposed) return make('deal_date', 'Нужно подтвердить дату', 'you', 'Вторая сторона предложила дату передачи. Подтвердите её или предложите другую.', open);
        if (!mine && ctx.deliveryUnknown) return make('deal_delivery', 'Нужно согласовать доставку', 'both', 'Способ и стоимость получения не указаны. Договоритесь в переписке, затем подтвердите условия в сделке.', chat, 'act');
        if (!mine) return make('deal_confirm', 'Требуется подтверждение условий', 'you', 'Проверьте цену, получение и срок, затем подтвердите условия в сделке.', open);
        if (!theirs) return make('deal_wait_confirm', buyer ? 'Продавец подтверждает условия' : 'Покупатель подтверждает условия', other, 'Вы подтвердили условия. Осталось подтверждение второй стороны.', chat);
        return make('deal_unclear', 'Условия требуют уточнения', 'none', 'Откройте сделку, чтобы увидеть текущий этап.', open, 'unclear');
      }
      case 'agreed':
        if (d.availability === 'expected' && d.overdue) return make('deal_arrival_overdue', 'Срок поступления требует уточнения', buyer ? 'seller' : 'you', buyer ? 'Ожидаемая дата поступления прошла. Спросите продавца о новом сроке.' : 'Ожидаемая дата поступления прошла. Сообщите покупателю новый срок.', chat);
        if (d.availability === 'expected') return make('deal_arrival', 'Ожидаем поступление товара', buyer ? 'seller' : 'you', (ctx.period ? 'Продавец ожидает поступление: ' + ctx.period + '. ' : '') + (buyer ? 'Продавец сообщит, когда заказ будет готов.' : 'Отметьте в сделке, когда заказ будет готов.'), buyer ? chat : open);
        if (ctx.service) return buyer ? make('deal_work_wait', 'Ждём начала работы', 'seller', 'Условия согласованы. Продавец отметит начало работы.', chat) : make('deal_work_start', 'Отметьте начало работы', 'you', 'Условия согласованы. Отметьте в сделке, когда начнёте работу.', open);
        return buyer ? make('deal_prepare', 'Продавец готовит заказ', 'seller', 'Условия согласованы. Продавец сообщит, когда заказ будет готов к передаче или отправлен.', chat) : make('deal_prepare_you', 'Подготовьте заказ к передаче', 'you', 'Условия согласованы. Отметьте в сделке, когда заказ готов или отправлен.', open);
      case 'ready': return buyer ? make('deal_receive', 'Заказ готов к передаче', 'you', 'Получите заказ, проверьте его и подтвердите получение в сделке.', open) : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Вы отметили, что заказ готов. Покупатель подтвердит получение.', chat);
      case 'shipped': return buyer ? make('deal_receive', 'Заказ отправлен', 'you', 'После получения проверьте заказ и подтвердите получение в сделке.', open) : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Вы отметили отправку. Покупатель подтвердит получение.', chat);
      case 'started': return buyer ? make('deal_work', 'Продавец выполняет работу', 'seller', 'Продавец отметит, когда работа будет выполнена.', chat) : make('deal_work_you', 'Отметьте выполнение работы', 'you', 'Когда работа будет готова, отметьте это в сделке.', open);
      case 'work_done': return buyer ? make('deal_check', 'Проверьте результат работы', 'you', 'Продавец отметил выполнение. Проверьте результат и подтвердите его в сделке.', open) : make('deal_wait_receive', 'Ждём подтверждения получения', 'buyer', 'Вы отметили выполнение работы. Покупатель проверит результат.', chat);
      case 'received': return buyer ? make('deal_finish', 'Завершите сделку', 'you', 'Получение подтверждено. Завершите сделку — после этого можно оставить отзыв.', open) : make('deal_wait_finish', 'Покупатель завершает сделку', 'buyer', 'Получение подтверждено. Осталось завершение сделки покупателем.', chat);
      default: return make('deal_unclear', 'Условия требуют уточнения', 'none', 'Не удалось определить этап сделки. Откройте её, чтобы увидеть подробности.', open, 'unclear');
    }
  }

  /* Какое своё действие у участника следующее, но пока недоступно, и почему (для блока причин в сделке). */
  function dealBlocked(d, ctx) {
    ctx = ctx || {};
    const buyer = d.role === 'buyer';
    if (d.status === 'cancelled' || d.status === 'completed') return null;
    if (d.stage === 'selected') {
      const mine = buyer ? d.buyer_agreed : d.seller_agreed, theirs = buyer ? d.seller_agreed : d.buyer_agreed;
      if (!mine || theirs) return null;
      return { label: buyer ? (ctx.service ? 'Подтвердить выполнение работы' : 'Подтвердить получение товара') : (ctx.service ? 'Работа начата' : 'Готов к передаче'), reason: 'Требуется подтверждение условий ' + (buyer ? 'продавцом' : 'покупателем'), next: { kind: 'terms', id: d.deal_id, label: 'Открыть условия' } };
    }
    if (!buyer) return null;
    if (d.stage === 'agreed') return { label: ctx.service ? 'Подтвердить выполнение работы' : 'Подтвердить получение товара', reason: d.availability === 'expected' ? (d.overdue ? 'Срок поступления требует уточнения' : 'Ожидаем поступление товара') : (ctx.service ? 'Продавец ещё не начал работу' : 'Продавец готовит заказ'), next: { kind: 'chat', id: d.offer_id, label: 'Открыть переписку' } };
    if (d.stage === 'started') return { label: 'Подтвердить выполнение работы', reason: 'Продавец выполняет работу', next: { kind: 'chat', id: d.offer_id, label: 'Открыть переписку' } };
    return null;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { dealState, dealBlocked, WHO };
  if (typeof document === 'undefined') return;

  /* ---------- Состояния с сервера ---------- */
  const TTL = 25000;
  const st = { actor: null, at: 0, ok: false, deals: new Map(), offers: new Map(), loading: null, serial: 0 };
  const safe = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
  const me = () => safe(() => (user ? user.id : null), null);
  const list = name => safe(() => (name === 'requests' ? requests : name === 'offers' ? offers : name === 'deals' ? deals : name === 'crowd' ? crowdV200 : notifications) || [], []);
  const html = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function reset(actor) { st.actor = actor; st.at = 0; st.ok = false; st.deals = new Map(); st.offers = new Map(); st.serial++; st.loading = null; }
  function load(force) {
    const actor = me();
    if (st.actor !== actor) reset(actor);
    if (!actor || safe(() => !db, true)) return null;
    if (!force && st.at && Date.now() - st.at < TTL) return null;
    if (st.loading) return st.loading;
    const serial = st.serial;
    st.loading = (async () => {
      let fine = false;
      try {
        const { data, error } = await db.rpc('gimi_states_v121');
        if (me() !== actor || serial !== st.serial) return;
        if (error) throw error;
        const dealsMap = new Map(), offersMap = new Map();
        for (const d of (data && data.deals) || []) dealsMap.set(d.deal_id, d);
        for (const o of (data && data.offers) || []) offersMap.set(o.offer_id, o);
        st.deals = dealsMap; st.offers = offersMap; st.ok = true; fine = true;
      } catch { /* Статусы остаются в прежнем общем виде; следующая попытка — чуть позже. */ }
      finally {
        if (me() === actor && serial === st.serial) { st.at = fine ? Date.now() : Date.now() - TTL + 9000; st.loading = null; schedule(); }
      }
    })();
    return st.loading;
  }
  const stale = (delay = 0) => { st.at = Math.min(st.at, Date.now() - TTL + delay); };

  /* ---------- Желание, предложение, совместная покупка ---------- */
  const requestOf = id => list('requests').find(r => r.id === id) || null;
  const localDeal = requestId => list('deals').find(d => d.request_id === requestId) || null;
  const expired = r => safe(() => requestLifetimeExpired(r), false);
  const period = (from, to) => (from ? safe(() => window.gimiAvailabilityV119.period(from, to || from), '') : '');
  function dealContext(local, request) {
    const goods = request ? safe(() => offerGoodsCategory(request.category), null) : null;
    const unknown = !!local && local.offer_description != null && goods === true && safe(() => offerShippingCost({ description: local.offer_description, price: local.offer_price }) === null, false);
    return { deliveryUnknown: unknown, service: goods === false };
  }
  function dealStateFor(local, request) {
    const uid = me(), participant = !!uid && (local.buyer_id === uid || local.seller_id === uid), row = st.deals.get(local.id);
    const open = participant ? { kind: 'deal', id: local.id, label: 'Открыть сделку' } : null;
    if (participant && row) { const ctx = dealContext(local, request); ctx.period = period(row.expected_from, row.expected_to); return dealState(row, ctx); }
    if (local.status === 'completed') return make('deal_completed', 'Сделка завершена', 'none', '', open, 'done');
    if (local.status === 'cancelled') return make('deal_cancelled', 'Сделка отменена', 'none', '', open, 'stop');
    if (!participant) return make('wish_chosen', 'Продавец выбран', 'none', '', null, 'done');
    return st.ok ? make('deal_unclear', 'Условия требуют уточнения', 'none', 'Откройте сделку, чтобы увидеть текущий этап.', open, 'unclear') : null;
  }
  function offerState(o, request) {
    const uid = me(); request = request || requestOf(o.request_id);
    const seller = !!uid && o.seller_id === uid, buyer = !!uid && !!request && request.buyer_id === uid;
    if (!seller && !buyer) return null;
    const local = localDeal(o.request_id);
    if (local) return local.offer_id === o.id ? dealStateFor(local, request) : make('offer_other', 'Выбрано другое предложение', 'none', seller ? 'Покупатель выбрал другого продавца.' : '', null, 'stop');
    if (request && (request.status !== 'open' || request.is_hidden)) return make('wish_closed', 'Желание закрыто', 'none', '', null, 'stop');
    const chat = { kind: 'chat', id: o.id, label: 'Открыть переписку' }, card = { kind: 'wish', id: o.request_id, label: 'Открыть предложение' };
    if (o.valid_until && Date.parse(o.valid_until) <= Date.now()) return seller ? make('offer_expired', 'Срок предложения истёк', 'you', 'Обновите условия, если предложение ещё в силе.', card) : make('offer_expired', 'Срок предложения истёк', 'seller', 'Уточните у продавца, в силе ли условия.', chat);
    const row = st.offers.get(o.id);
    if (!row) return st.ok ? make('offer_unclear', 'Условия требуют уточнения', 'none', 'Откройте переписку, чтобы уточнить условия.', chat, 'unclear') : null;
    const when = period(row.expected_from, row.expected_to), expected = row.availability === 'expected';
    if (seller) {
      if (row.last_from === 'buyer') return make('offer_answer', 'Покупатель ждёт ответа', 'you', 'Покупатель написал вам. Ответьте в переписке.', chat);
      if (expected && row.overdue) return make('offer_arrival_overdue', 'Срок поступления требует уточнения', 'you', 'Ожидаемая дата поступления прошла. Укажите новый срок или наличие.', card);
      if (expected) return make('offer_arrival', 'Ожидаем поступление товара', 'you', (when ? 'Ожидается: ' + when + '. ' : '') + (row.wait_answer === 'wait' ? 'Покупатель готов подождать.' : row.wait_answer === 'sooner' ? 'Покупателю нужно раньше.' : 'Отметьте поступление, когда товар придёт.'), card, 'wait');
      return make('offer_wait_buyer', 'Покупатель выбирает', 'buyer', 'Предложение отправлено. Вопросы покупателя появятся в переписке.', chat);
    }
    if (row.last_from === 'buyer') return make('offer_wait_seller', 'Продавец готовит ответ', 'seller', 'Вы написали продавцу. Ответ появится в переписке и уведомлениях.', chat);
    if (expected && row.overdue) return make('offer_arrival_overdue', 'Срок поступления требует уточнения', 'seller', 'Ожидаемая дата поступления прошла. Спросите продавца о новом сроке.', chat);
    if (expected) return make('offer_arrival', 'Ожидаем поступление товара', 'seller', when ? 'Продавец ожидает поступление: ' + when + '.' : 'Продавец сообщит, когда товар поступит.', chat);
    return make('offer_decide', 'Ждёт вашего решения', 'you', 'Сравните условия и выберите продавца или задайте вопрос.', null);
  }
  function wishState(r) {
    const uid = me(), mine = !!uid && r.buyer_id === uid;
    if (r.is_hidden) return make('wish_hidden', 'Скрыто модератором', 'none', '', null, 'stop');
    const local = localDeal(r.id);
    if (local) return dealStateFor(local, r);
    if (r.status !== 'open') return make('wish_closed', 'Желание закрыто', 'none', mine ? 'История желания сохранена.' : '', null, 'stop');
    if (expired(r)) return mine ? make('wish_expired', 'Срок актуальности истёк', 'you', 'Подтвердите желание, если покупка ещё нужна.', { kind: 'lifetime', id: r.id, label: 'Подтвердить или продлить' }) : make('wish_expired', 'Срок актуальности истёк', 'buyer', '', null, 'stop');
    const own = list('offers').filter(o => o.request_id === r.id);
    if (mine) {
      if (!own.length) return make('wish_wait_offers', 'Ждём предложений', 'sellers', 'Продавцы видят желание в каталоге. Новые предложения появятся в уведомлениях.', { kind: 'share', id: r.id, label: 'Поделиться желанием' });
      const asked = own.filter(o => (st.offers.get(o.id) || {}).last_from === 'buyer').length;
      return make('wish_choose', 'Выберите предложение', 'you', 'Сравните условия и уточните доставку перед выбором продавца.' + (asked ? ' По ' + asked + ' из ' + own.length + ' продавец готовит ответ на ваш вопрос.' : ''), { kind: 'offers', id: r.id, label: 'Смотреть предложения · ' + own.length });
    }
    const my = uid ? own.find(o => o.seller_id === uid) : null;
    if (my) return offerState(my, r);
    return make('wish_open', 'Ищет предложения', 'sellers', uid ? 'Проверьте характеристики и предложите свой вариант.' : 'Войдите, чтобы предложить свой вариант.', { kind: 'offer', id: r.id, label: 'Предложить вариант' }, 'open');
  }
  function crowdState(c) {
    const active = c.status === 'open' && new Date(c.ends_at) > new Date(), member = !!(c.joined || c.creator);
    const members = Math.max(0, Number(c.members) || 0), target = Math.max(1, Number(c.target_size) || 1);
    if (!active) return make('crowd_closed', 'Группа закрыта для новых участников', 'none', member ? 'Набор завершён. Условия и предложения продавцов сохранены ниже.' : 'Набор в эту группу завершён.', member ? null : { kind: 'crowds', id: c.id, label: 'Смотреть другие группы' }, 'stop');
    const pricing = safe(() => crowdPricingV201(c), null), bids = pricing ? pricing.bids || [] : [], next = pricing ? pricing.next : null;
    const join = member ? { kind: 'invite', id: c.id, label: 'Пригласить участников' } : null;
    if (!bids.length) return make('crowd_wait_bids', 'Ждём предложений продавцов', 'sellers', 'Участников: ' + members + ' из ' + target + '. Продавцы предложат цену за штуку при нужном числе покупателей.', join);
    if (pricing && pricing.best != null) return make('crowd_price', 'Порог цены достигнут', 'sellers', 'Набралось участников для цены продавца. Присоединение не оформляет покупку — подтверждение идёт отдельно.', join, 'wait');
    return make('crowd_gather', 'Группа набирается', 'members', 'Участников: ' + members + ' из ' + target + '.' + (next && Number(next.missing) > 0 ? ' До цены продавца не хватает: ' + Number(next.missing) + '.' : ''), join);
  }

  /* ---------- Действия рядом со статусом и «следующий шаг» у причины ---------- */
  /* Окно сделки не числится в истории переходов: перед уходом из него в переписку запоминаем его,
     чтобы «Назад» вернул в сделку, а не на страницу под ней. Ключ общий с другими модулями сделки. */
  function reopenDeal(id) { safe(() => enterViewV50('deal-flow:' + id, () => reopenDeal(id)), null); return safe(() => openDealFlow(id), null); }
  function rememberDeal(source) {
    safe(() => {
      const panel = source && source.closest && source.closest('#dealFlowPanel'); if (!panel || typeof enterViewV50 !== 'function' || viewRestoringV50) return;
      const probe = panel.querySelector('[onclick^="openDealScheduleV32("]'), id = probe && (probe.getAttribute('onclick').match(UUID) || [])[0]; if (!id) return;
      if (viewCurrentV50 && viewCurrentV50.key === 'deal-flow:' + id) return;
      enterViewV50('deal-flow:' + id, () => reopenDeal(id));
      if (typeof viewModalOpenedV50 === 'function') viewModalOpenedV50();
    }, null);
  }
  /* Кнопка перехода к предложениям стоит вверху карточки. Прежний механизм удобства держит на экране элемент с фокусом,
     поэтому фокус переносится на сам раздел предложений — иначе прокрутка возвращается к кнопке. */
  function toOffers() {
    const node = document.getElementById('requestOffers'); if (!node) return false;
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    safe(() => node.focus({ preventScroll: true }), null);
    return safe(() => { scrollToOffersV51(); return true; }, false);
  }
  function run(kind, id, source) {
    const call = (name, ...args) => safe(() => { const fn = window[name]; if (typeof fn === 'function') return fn(...args), true; return false; }, false);
    if (kind === 'deal') return call('showDeal', id);
    if (kind === 'chat') { rememberDeal(source); return call('openChat', id); }
    if (kind === 'wish') return call('showRequest', id);
    if (kind === 'offer') return call('openOffer', id);
    if (kind === 'share') return call('shareWish', id);
    if (kind === 'lifetime') return call('openRequestLifetime', id);
    if (kind === 'invite') return call('inviteCrowdV44', id);
    if (kind === 'support') return call('openSupportV30');
    if (kind === 'mywishes') return safe(() => { activityMode = 'requests'; renderActivity(); return true; }, false);
    if (kind === 'crowds') return safe(() => { if (document.querySelector('.overlay.show')) closeModal(); navigate('crowd'); return true; }, false);
    if (kind === 'offers') {
      if (document.getElementById('requestOffers') && safe(() => viewCurrentV50.key === 'request:' + id, false)) return toOffers();
      call('showRequest', id); setTimeout(toOffers, 900); return true;
    }
    if (kind === 'terms') {
      const panel = document.getElementById('dealFlowPanel'), fold = panel && panel.querySelector('.handover-v55 details');
      if (fold) { fold.open = true; fold.scrollIntoView({ block: 'center' }); const s = fold.querySelector('summary'); if (s) s.focus({ preventScroll: true }); return true; }
      return call('showDeal', id);
    }
    if (kind === 'quota') {
      const box = source && source.closest('form') && source.closest('form').querySelector('.buyer-quota-v58');
      if (box) { box.scrollIntoView({ block: 'center' }); box.setAttribute('tabindex', '-1'); box.focus({ preventScroll: true }); return true; }
      return call('openBuyerSubscriptionV58');
    }
    if (kind === 'quota-retry') { const box = source && source.closest('form') && source.closest('form').querySelector('.buyer-quota-v58'); if (box) call('loadQuotaIntoV58', box); return true; }
    return false;
  }
  document.addEventListener('click', event => {
    const button = event.target.closest ? event.target.closest('[data-state-action-v121]') : null;
    if (button) { event.preventDefault(); const [kind, id] = button.dataset.stateActionV121.split(':'); run(kind, id, button); return; }
    if (event.target.closest && event.target.closest('.state-action-v121 > button.wish-next-v51')) setTimeout(toOffers, 0); /* после собственного обработчика кнопки */
    if (event.target.closest && event.target.closest('button, .btn')) stale(1500); /* после действия пользователя состояния перечитываются */
  }, true);

  /* ---------- Отрисовка статуса ---------- */
  const chipLabel = s => 'Статус: ' + s.label + (s.whoText ? '. ' + s.whoText : '');
  function setChip(chip, s) {
    if (chip.dataset.stateV121 === s.key && chip.textContent === s.label && chip.dataset.tone === s.tone) return;
    chip.textContent = s.label; chip.dataset.stateV121 = s.key; chip.dataset.tone = s.tone; chip.classList.add('state-chip-v121'); chip.setAttribute('aria-label', chipLabel(s));
  }
  const chipHtml = s => `<span class="chip state-chip-v121" data-state-v121="${html(s.key)}" data-tone="${html(s.tone)}" aria-label="${html(chipLabel(s))}">${html(s.label)}</span>`;
  const whoHtml = s => (s.whoText ? `<span class="state-who-v121" data-who-v121="${html(s.who)}">${html(s.whoText)}</span>` : '');
  const actionHtml = (a, ghost) => (a ? `<button type="button" class="btn ${ghost ? 'ghost ' : ''}block" data-state-action-v121="${html(a.kind)}:${html(a.id)}">${html(a.label)}</button>` : '');
  const whyHtml = (reason, next, id) => `<p class="why-v121" role="note"${id ? ` id="${html(id)}"` : ''}><span class="why-text-v121">${html(reason)}</span>${next ? ` <button type="button" class="mini-link why-next-v121" data-state-action-v121="${html(next.kind)}:${html(next.id || '')}">${html(next.label)}</button>` : ''}</p>`;
  /* Блок статуса: подпись, чей шаг, пояснение, место для главного действия. Перерисовывается только при изменении. */
  function fillBlock(block, s, extra) {
    const sign = [s.key, s.label, s.who, s.hint, s.action ? s.action.kind + s.action.label : '', extra || ''].join('|');
    if (block.dataset.signV121 === sign) {
      /* Прежний код дописывает свой текст в первый абзац блока после загрузки предложений — возвращаем пояснение статуса. */
      const hint = block.querySelector(':scope > .state-hint-v121'); if (hint && hint.textContent !== s.hint) hint.textContent = s.hint;
      return false;
    }
    for (const node of block.querySelectorAll('[data-adopted-v121]')) block.after(node);
    block.dataset.signV121 = sign; block.dataset.stateV121 = s.key; block.classList.add('state-block-v121');
    block.innerHTML = `<div class="state-row-v121">${chipHtml(s)}${whoHtml(s)}</div>${s.hint ? `<p class="state-hint-v121">${html(s.hint)}</p>` : ''}<div class="state-action-v121"></div>${extra || ''}`;
    return true;
  }
  const adopt = (block, node) => { const slot = block.querySelector('.state-action-v121'); if (slot && node && node.parentElement !== slot) { node.dataset.adoptedV121 = '1'; slot.append(node); } };
  const overlay = () => document.querySelector('.overlay.show .modal') || null;
  const viewKey = () => safe(() => String(viewCurrentV50.key || ''), '');

  /* ---------- 1. Карточки желаний в лентах и «Моих делах» ---------- */
  function paintWishCards() {
    for (const card of document.querySelectorAll('article.wish-card[data-wish-id]')) {
      const r = requestOf(card.dataset.wishId); if (!r) continue;
      const s = wishState(r), chip = card.querySelector('.wish-top .chip'); if (!s || !chip) continue;
      setChip(chip, s);
      const button = card.querySelector('.wish-footer > button.btn.block');
      if (button && s.key === 'wish_choose' && button.textContent !== s.action.label) button.textContent = s.action.label;
    }
  }

  /* ---------- 2. Карточка желания: статус и главное действие вверху ---------- */
  function paintWishDetail() {
    const modalNode = overlay(), key = viewKey(); if (!modalNode || !key.startsWith('request:')) return;
    const block = modalNode.querySelector('aside.next-step-v58'); if (!block) return;
    const r = requestOf(key.slice(8)); if (!r) return;
    const s = wishState(r); if (!s) return;
    const mine = r.buyer_id === me(), a = s.action;
    fillBlock(block, s);
    const slot = block.querySelector('.state-action-v121');
    /* Главное действие — существующая кнопка карточки, перенесённая наверх; новой кнопки нет, если есть прежняя. */
    let existing = null;
    if (a && a.kind === 'offers') { existing = modalNode.querySelector('button.wish-next-v51'); if (existing && existing.textContent !== a.label) existing.textContent = a.label; }
    else if (a && a.kind === 'offer') existing = modalNode.querySelector('button[onclick^="openOffer("]');
    else if (a && a.kind === 'deal') existing = modalNode.querySelector('button[onclick^="showDeal("]');
    if (existing) adopt(block, existing);
    const own = slot.querySelector('[data-state-action-v121]');
    if (a && !existing && !own) slot.insertAdjacentHTML('beforeend', actionHtml(a, a.kind === 'share'));
    if (existing && own) own.remove();
    /* Пока предложений нет, кнопка «Смотреть предложения» не нужна: она остаётся в карточке, но не занимает первый экран. */
    const nextButton = modalNode.querySelector('button.wish-next-v51');
    if (nextButton && mine) { const hide = s.key === 'wish_wait_offers'; if (nextButton.hidden !== hide) nextButton.hidden = hide; }
    foldLifetime(modalNode, r, s, mine);
    /* В строке «категория · город» оставалось прежнее общее слово о состоянии («Активна», «Продавец выбран») — статус теперь один, выше. */
    const meta = block.nextElementSibling, tail = meta && meta.matches('p.muted.small') ? meta.lastChild : null;
    if (tail && tail.nodeType === 3) { const cut = tail.textContent.replace(/\s*·\s*(Активна|Закрыта|Продавец выбран|Сделка завершена|Сделка отменена|Срок актуальности истёк)\s*$/, ''); if (cut !== tail.textContent) tail.textContent = cut; }
  }
  /* Срок актуальности — настройка: сворачивается, пока до конца срока больше трёх дней. */
  function foldLifetime(modalNode, r, s, mine) {
    const panel = modalNode.querySelector('section.request-lifetime-panel'); if (!panel || !mine) return;
    const left = r.expires_at ? (Date.parse(r.expires_at) - Date.now()) / 86400000 : null, calm = s.key !== 'wish_expired' && left != null && left > 3;
    const fold = panel.parentElement && panel.parentElement.matches('details.fold-v121') ? panel.parentElement : null;
    if (!calm) { if (fold) { fold.before(panel); fold.remove(); } return; }
    if (fold) return;
    const title = (panel.querySelector('b') || {}).textContent || 'Срок актуальности';
    const wrap = document.createElement('details'); wrap.className = 'fold-v121'; wrap.dataset.foldV121 = 'lifetime';
    wrap.innerHTML = `<summary><span>Срок актуальности</span><small>${html(title)}</small></summary>`;
    panel.before(wrap); wrap.append(panel);
  }

  /* ---------- 3. Карточка предложения: статус, главное действие выше, второстепенное — в блоке ---------- */
  const SECONDARY = node => node.matches('.fit-reason-v54, .fit-summary-v41, details.offer-fit, button.mini-link[onclick^="openOfferHistoryV54("]') || (node.tagName === 'DIV' && !!node.querySelector(':scope > .trade-offer-tools-v55'));
  function paintOfferCards() {
    for (const card of document.querySelectorAll('article.detailed-offer[data-offer-id]')) {
      const o = list('offers').find(x => x.id === card.dataset.offerId); if (!o) continue;
      const s = offerState(o);
      let line = card.querySelector(':scope > .offer-state-v121');
      if (s) {
        const sign = s.key + '|' + s.label + '|' + s.who;
        if (!line) { line = document.createElement('p'); line.className = 'offer-state-v121'; const rank = card.querySelector(':scope > .offer-rank-v41'); if (rank) rank.after(line); else card.prepend(line); }
        if (line.dataset.signV121 !== sign) { line.dataset.signV121 = sign; line.innerHTML = chipHtml(s) + whoHtml(s); line.title = s.hint; }
      } else if (line) line.remove();
      const anchor = card.querySelector(':scope > details.offer-financial-v59'), primary = card.querySelector(':scope > .card-primary-v34');
      if (anchor && primary && primary.children.length && primary.nextElementSibling !== anchor) anchor.before(primary);
      const extra = [...card.children].filter(SECONDARY);
      if (extra.length) {
        let fold = card.querySelector(':scope > details.offer-more-v121');
        if (!fold) { fold = document.createElement('details'); fold.className = 'fold-v121 offer-more-v121'; fold.innerHTML = '<summary><span>Сверка с желанием, заметка и история</span></summary>'; card.append(fold); }
        for (const node of extra) fold.append(node);
      }
    }
  }

  /* ---------- 4. «Мои дела» → сделки ---------- */
  function paintDealsList() {
    const host = document.getElementById('activityContent'); if (!host || safe(() => activityMode !== 'deals', true)) return;
    for (const button of host.querySelectorAll('article.card > button[onclick^="openArchivedDeal("]')) {
      const id = (button.getAttribute('onclick').match(UUID) || [])[0], card = button.parentElement, chip = card.querySelector(':scope > .chip'); if (!id || !chip) continue;
      const row = st.deals.get(id), local = list('deals').find(d => d.id === id);
      let s = null;
      if (row) { const request = requestOf(row.request_id), ctx = dealContext(local, request); ctx.period = period(row.expected_from, row.expected_to); s = dealState(row, ctx); }
      else if (st.ok && chip.textContent.trim() === 'В работе') s = make('deal_unclear', 'Условия требуют уточнения', 'none', '', null, 'unclear');
      if (!s) continue;
      setChip(chip, s);
      let who = card.querySelector(':scope > .state-who-v121');
      if (s.whoText) { if (!who) { who = document.createElement('span'); who.className = 'state-who-v121'; chip.after(who); } if (who.textContent !== s.whoText) { who.textContent = s.whoText; who.dataset.whoV121 = s.who; } }
      else if (who) who.remove();
    }
    /* Раздел пуст, потому что продавец ещё не выбран: причина и следующий шаг. */
    const empty = host.querySelector(':scope > p.empty');
    if (empty && !host.querySelector('.why-v121') && safe(() => !activityArchiveV34 && activityRoleV34 === 'buyer', false)) {
      const uid = me(), mine = list('requests').filter(r => r.buyer_id === uid && r.status === 'open' && !r.is_hidden && !localDeal(r.id) && !expired(r));
      const withOffers = mine.find(r => list('offers').some(o => o.request_id === r.id));
      if (withOffers) empty.insertAdjacentHTML('afterend', whyHtml('Сначала выберите предложение — после выбора продавца здесь появится сделка.', { kind: 'offers', id: withOffers.id, label: 'Открыть предложения' }));
      else if (mine.length) empty.insertAdjacentHTML('afterend', whyHtml('Сделка появится после выбора продавца. Пока ждём предложений по вашим желаниям.', { kind: 'mywishes', id: '', label: 'Мои желания' }));
    }
  }

  /* ---------- 5. Сделка: статус и следующий шаг вверху, причина недоступного действия ---------- */
  function paintDealDialog() {
    const panel = document.getElementById('dealFlowPanel'); if (!panel || panel.classList.contains('loader')) return;
    const next = panel.querySelector('section.deal-next-v36'), probe = panel.querySelector('[onclick^="openDealScheduleV32("]'); if (!next || !probe) return;
    const id = (probe.getAttribute('onclick').match(UUID) || [])[0], row = id && st.deals.get(id);
    let block = panel.querySelector(':scope > section.deal-state-v121');
    if (!row) { if (block && !st.loading) block.remove(); return; }
    const local = list('deals').find(d => d.id === id), request = requestOf(row.request_id), ctx = dealContext(local, request); ctx.period = period(row.expected_from, row.expected_to);
    /* Этап на экране мог обновиться раньше, чем перечитаны состояния: тогда ждём свежих данных. */
    const shown = (panel.dataset.flowRevision || '') + '|' + next.textContent.length;
    if (panel.dataset.seenV121 && panel.dataset.seenV121 !== shown) stale();
    panel.dataset.seenV121 = shown;
    const s = dealState(row, ctx), blocked = dealBlocked(row, ctx);
    if (!block) { block = document.createElement('section'); block.className = 'deal-state-v121'; panel.prepend(block); }
    const why = blocked ? `<div class="blocked-v121"><button type="button" class="btn block" disabled aria-describedby="dealWhyV121">${html(blocked.label)}</button>${whyHtml('Пока недоступно: ' + blocked.reason.charAt(0).toLowerCase() + blocked.reason.slice(1) + '.', blocked.next, 'dealWhyV121')}</div>` : '';
    fillBlock(block, { ...s, action: null }, why);
    if (block.nextElementSibling !== next) block.after(next);
    const stageChip = panel.querySelector(':scope > span.chip:not(.state-chip-v121)');
    if (stageChip && !stageChip.dataset.stageV121) { stageChip.dataset.stageV121 = '1'; stageChip.textContent = 'Этап: ' + stageChip.textContent; }
  }

  /* ---------- 6. Уведомления: статус желания в заголовке группы ---------- */
  function paintNotifications() {
    const host = document.getElementById('noticePanelV36'); if (!host) return;
    const nodes = host.querySelectorAll('#notificationsList > details.notice-group-v36'); if (!nodes.length) return;
    const groups = safe(() => noticeGroupsV36(notifications).sort((a, b) => Number(b.needs) - Number(a.needs) || Date.parse(b.rows[0].created_at) - Date.parse(a.rows[0].created_at)), []);
    const tab = safe(() => noticeTabV36, 'reply'), shown = groups.filter(g => (tab === 'reply' ? g.needs : !g.needs));
    if (shown.length !== nodes.length) return;
    shown.forEach((group, index) => {
      const summary = nodes[index].querySelector(':scope > summary'), r = group.rid ? requestOf(group.rid) : null; if (!summary) return;
      const uid = me(), involved = r && uid && (r.buyer_id === uid || !!localDeal(r.id) || list('offers').some(o => o.request_id === r.id && o.seller_id === uid));
      const s = involved ? wishState(r) : null; let chip = summary.querySelector('.state-chip-v121');
      if (!s) { if (chip) chip.remove(); return; }
      if (!chip) { chip = document.createElement('span'); chip.className = 'chip state-chip-v121'; summary.append(' ', chip); }
      setChip(chip, s);
    });
  }

  /* ---------- 7. Совместные покупки ---------- */
  function paintCrowd() {
    for (const card of document.querySelectorAll('article.crowd-card-v44[data-crowd-card-v43]')) {
      const c = list('crowd').find(x => x.id === card.dataset.crowdCardV43), title = card.querySelector(':scope > h3'); if (!c || !title) continue;
      const s = crowdState(c); let line = card.querySelector(':scope > .crowd-state-v121');
      if (!line) { line = document.createElement('p'); line.className = 'crowd-state-v121'; title.after(line); }
      if (line.dataset.signV121 !== s.key + s.label) { line.dataset.signV121 = s.key + s.label; line.innerHTML = chipHtml(s); }
    }
    const modalNode = overlay(), key = viewKey(); if (!modalNode || !key.startsWith('crowd:')) return;
    const detail = modalNode.querySelector('section.crowd-detail-v52'), c = list('crowd').find(x => x.id === key.slice(6)); if (!detail || !c) return;
    const s = crowdState(c), member = !!(c.joined || c.creator);
    let block = detail.querySelector(':scope > .crowd-block-v121');
    if (!block) { block = document.createElement('div'); block.className = 'crowd-block-v121'; detail.prepend(block); }
    const closed = s.key === 'crowd_closed' && !member;
    const why = closed ? `<div class="blocked-v121"><button type="button" class="btn block" disabled aria-describedby="crowdWhyV121">Присоединиться</button>${whyHtml('Группа закрыта для новых участников.', s.action, 'crowdWhyV121')}</div>` : '';
    fillBlock(block, { ...s, action: null }, why);
    /* Главное действие — сразу после цены и набора; характеристики — ниже него. */
    const join = detail.querySelector(':scope > button[onclick^="changeCrowdV200("]'), progress = detail.querySelector(':scope > section.crowd-progress-v52'), specs = detail.querySelector(':scope > section.request-details-v51');
    const pivot = join || progress;
    if (specs && pivot && (pivot.compareDocumentPosition(specs) & Node.DOCUMENT_POSITION_PRECEDING)) pivot.after(specs);
  }

  /* ---------- 8. Причины недоступных действий ---------- */
  /* Лимит публикаций: данные — из блока лимита в форме (их вернул сервер); окончательно проверяет сервер при публикации. */
  /* Остаток публикаций берётся из ответа сервера, которым заполнен блок лимита (метка добавляется при отрисовке блока);
     если метки нет — из его текста: «Использовано N из M … Осталось K» либо прежнее «K из M публикаций осталось». */
  safe(() => {
    const base = quotaMarkupV58; if (typeof base !== 'function' || base.v121) return;
    const wrapped = function (data) { const out = base.apply(this, arguments), left = Number(data && data.remaining), limit = Number(data && data.limit); return Number.isFinite(left) && Number.isFinite(limit) ? out + `<span hidden data-quota-left-v121="${left}" data-quota-limit-v121="${limit}"></span>` : out; };
    wrapped.v121 = true; quotaMarkupV58 = wrapped;
  }, null);
  function quotaState(form) {
    const box = form.querySelector('.buyer-quota-v58'); if (!box) return null;
    const mark = box.querySelector('[data-quota-left-v121]');
    if (mark) return { left: Number(mark.dataset.quotaLeftV121), limit: Number(mark.dataset.quotaLimitV121) };
    const strong = box.querySelector('strong'), text = strong ? strong.textContent || '' : '';
    let match = /^\s*Использовано\s+(\d+)\s+из\s+(\d+)/.exec(text);
    if (match) { const rest = /Осталось\s+(\d+)/.exec(box.textContent || ''); return { left: rest ? Number(rest[1]) : Math.max(0, Number(match[2]) - Number(match[1])), limit: Number(match[2]) }; }
    match = /^\s*(\d+)\s+из\s+(\d+)\s+публикаци/.exec(text);
    return match ? { left: Number(match[1]), limit: Number(match[2]) } : null;
  }
  function paintQuota() {
    const modalNode = overlay(), form = modalNode && modalNode.querySelector('form'), box = form && form.querySelector('.buyer-quota-v58');
    if (!form || !box) return;
    const quota = quotaState(form), out = !!quota && quota.left <= 0;
    let note = form.querySelector('.quota-why-v121');
    if (out && !note) {
      box.insertAdjacentHTML('afterend', `<div class="quota-why-v121">${whyHtml('Лимит публикаций исчерпан. Опубликовать не получится, пока не начнётся новый период или не подключена подписка.', { kind: 'quota', id: '', label: 'Сведения о лимите' }, 'quotaWhyV121')}<button type="button" class="mini-link" data-state-action-v121="quota-retry:">Проверить снова</button></div>`);
    } else if (!out && note) note.remove();
    for (const button of form.querySelectorAll('button[type=submit], .wizard-actions-v59 button[data-main-action-v51]')) {
      if (out) { if (button.getAttribute('aria-describedby') !== 'quotaWhyV121') button.setAttribute('aria-describedby', 'quotaWhyV121'); if (button.type === 'submit' && button.getAttribute('aria-disabled') !== 'true') button.setAttribute('aria-disabled', 'true'); }
      else if (button.getAttribute('aria-describedby') === 'quotaWhyV121') { button.removeAttribute('aria-describedby'); button.removeAttribute('aria-disabled'); }
    }
  }
  document.addEventListener('submit', event => {
    const form = event.target; if (!form || !form.querySelector || !form.querySelector('.quota-why-v121')) return;
    const quota = quotaState(form); if (!quota || quota.left > 0) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const note = form.querySelector('.quota-why-v121'); note.scrollIntoView({ block: 'center' });
    safe(() => toast('Лимит публикаций исчерпан. Подробности — в сведениях о лимите.'), null);
  }, true);

  /* Причины для существующих недоступных кнопок без пояснения; текст показывает общий механизм (.disabled-note-v54). */
  const REASONS = [
    { test: b => /^createBuyerOrderV58\(/.test(b.getAttribute('onclick') || ''), reason: b => (/уже активна/i.test(b.textContent) ? 'Подписка уже действует: новая понадобится, когда закончатся публикации или срок.' : 'Оформление подписки сейчас недоступно.'), next: b => (/уже активна/i.test(b.textContent) ? null : { kind: 'support', id: '', label: 'Написать в поддержку' }) },
    { test: b => !!b.dataset.compareCountV58, label: () => 'Сравнить: отметьте минимум два предложения' },
    { test: b => /^socialDo\(this,'react'/.test(b.getAttribute('onclick') || ''), label: b => b.textContent.trim() + ': свою запись оценить нельзя' },
    { test: b => /Page|page|offset/.test(b.getAttribute('onclick') || '') && /←|Назад/.test(b.textContent), label: () => 'Назад: это первая страница' },
    { test: b => /Page|page|offset/.test(b.getAttribute('onclick') || '') && /→|Дальше/.test(b.textContent), label: () => 'Дальше: это последняя страница' },
  ];
  function paintDisabled() {
    for (const button of document.querySelectorAll('button:disabled')) {
      if (button.dataset.whyV121 || button.closest('.blocked-v121')) continue;
      const rule = REASONS.find(r => safe(() => r.test(button), false)); if (!rule) continue;
      button.dataset.whyV121 = '1';
      if (rule.label) { button.setAttribute('aria-label', rule.label(button)); continue; }
      button.dataset.disabledReasonV54 = rule.reason(button);
      const next = rule.next ? rule.next(button) : null; if (next) button.dataset.disabledNextV121 = next.kind + ':' + (next.id || '') + '|' + next.label;
      /* Общий механизм пояснений следит только за появлением кнопок и атрибутом disabled — показываем причину сразу. */
      safe(() => enhanceDisabledV54(button.parentElement || document), null);
    }
    for (const button of document.querySelectorAll('button[data-why-v121]:not(:disabled)')) { delete button.dataset.whyV121; if (button.dataset.disabledNextV121 !== undefined) delete button.dataset.disabledNextV121; }
    /* «Следующий шаг» рядом с общей причиной: отдельная кнопка после пояснения. */
    for (const link of document.querySelectorAll('.why-step-v121')) { const note = link.previousElementSibling, button = note && note.previousElementSibling; if (!note || !note.classList.contains('disabled-note-v54') || !button || !button.disabled || !button.dataset.disabledNextV121) link.remove(); }
    for (const button of document.querySelectorAll('button:disabled[data-disabled-next-v121]')) {
      const note = button.nextElementSibling; if (!note || !note.classList.contains('disabled-note-v54')) continue;
      if (note.nextElementSibling && note.nextElementSibling.classList.contains('why-step-v121')) continue;
      const [action, label] = button.dataset.disabledNextV121.split('|');
      note.insertAdjacentHTML('afterend', `<button type="button" class="mini-link why-step-v121" data-state-action-v121="${html(action)}">${html(label)}</button>`);
    }
  }

  /* ---------- Запуск ---------- */
  let queued = false;
  function paint() {
    queued = false;
    if (st.actor !== me()) reset(me()); /* выход или смена аккаунта: состояния прежнего пользователя не используются */
    if (me()) load(false);
    for (const step of [paintWishCards, paintWishDetail, paintOfferCards, paintDealsList, paintDealDialog, paintNotifications, paintCrowd, paintQuota, paintDisabled]) safe(step, null);
  }
  function schedule() { if (queued) return; queued = true; requestAnimationFrame(paint); }
  function start() {
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class'] });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { stale(); schedule(); } });
    setInterval(() => { if (document.visibilityState === 'visible' && me()) { if (st.actor !== me()) reset(me()); schedule(); } }, 15000);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else setTimeout(start, 0);

  root.gimiStatesV121 = { wish: wishState, offer: offerState, deal: dealState, crowd: crowdState, blocked: dealBlocked, refresh: () => { stale(); return load(true); }, loaded: () => st.actor === me() && st.ok, row: id => (st.actor === me() ? st.deals.get(id) || st.offers.get(id) || null : null) };
})(typeof window !== 'undefined' ? window : globalThis);

