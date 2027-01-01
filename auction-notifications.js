const auctionNoticeEvents=new Set(['auction_ended_buyer','auction_ended_seller','auction_choice_reminder']);
/* DEV-003: точка ядра «кнопки уведомления» — notice:buttons {notice, html, base}. Подписчик ставит html (пустая строка — без кнопок);
   base() — кнопки ядра. Последний подключённый главнее, как раньше у обёрток. */
function notificationActionMarkup(notice){
 const ctx={notice,html:null,base};gimmiCore.hooks.run('notice:buttons',ctx);return ctx.html??base();
 function base(){
 /* Новый аудит, пп. 575, 593: уведомления о защите аккаунта — «Вернуть доступ» или «Отменить» (окна в security-v164.js). */
 if(/^Безопасность: /.test(notice.title||'')){const reset=/попросили снять/.test(notice.title);return `<button class="btn ghost" data-action="sec-open" data-name="${reset?'resetCancel':'restore'}">${reset?'Отменить':'Вернуть доступ'}</button>`}
 /* Новый аудит, п. 471: уведомления совместной покупки ведут в свою группу (crowd-deal-v164.js). */
 if(/овместн\S+ покупк|ТОЛПОЙ · Нов|закрыл твоё пред/.test(notice.title||''))return `<button class="btn ghost" data-action="crowd-notice" data-id="${notice.id}">Открыть группу</button>`;
 /* п. 264: недельная сводка продавцу — открыть подборку или отказаться от сводок одной кнопкой. */
 if(notice.title==='Неделя в твоих разделах')return `<button class="btn ghost" data-action="weekly-open" data-id="${notice.id}">Открыть подборку</button> <button class="mini-link" data-action="weekly-off">Не присылать сводку</button>`;
 /* п. 450: «Цена ещё в силе?» — ответ продавца (chosen-v157.js). */
 if(notice.title==='Покупатель снова выбирает'&&notice.offer_id&&!notice.read_at&&window.gimmiAgain)return gimmiAgain.notice(notice);
 if(gimmiCallsEntry.isNotice(notice))return `<button class="btn ghost" data-action="call-notice" data-id="${notice.id}">${notice.title==='Входящий звонок'?'Ответить':'Открыть переписку'}</button>`;
 if(['question_asked','question_answered'].includes(notice.qa_event))return `<button class="btn ghost" data-on-click="openQuestionNotification('${notice.id}')">Открыть вопросы</button>`;
 if(notice.request_event==='request_expiring')return `<button class="btn" data-on-click="renewFromNoticeV143('${notice.id}',this)">Продлить желание</button>${notice.request_id?`<button class="btn ghost" data-on-click="goToMatchedRequest('${notice.request_id}','${notice.id}')">Открыть</button>`:''}`;
 /* п. 474: продавцу о закрытом желании — сразу к похожим открытым (обработчик — close-v117.js, код кабинета). */
 if(notice.request_id&&/^Желание закрыто/.test(notice.title))return `<button class="btn ghost" data-action="notice-similar" data-id="${notice.request_id}">Похожие желания</button>`;
 if(notice.request_event==='request_expired')return `<button class="btn ghost" data-on-click="openExpiredRequestNotification('${notice.id}')">Проверить актуальность</button>`;
 if(auctionNoticeEvents.has(notice.auction_event))return `<button class="btn ghost" data-on-click="openAuctionNotification('${notice.id}')">${notice.auction_event==='auction_ended_seller'?'Открыть моё предложение':'Открыть предложения'}</button>`;
 /* Новый аудит, п. 475: запись помнит вид и номер объекта — кнопку и экран даёт таблица видов (notice-go-v164.js). */
 if(notice.kind)return window.gimmiNoticeGo?.markup(notice)||(gimmiCore.lazy('notice-go-v164.js').catch(e=>gimmiCore.report('notice-go','notices',e)),`<span data-notice-go="${notice.id}"></span>`);
 /* п. 494: новое предложение — к самому предложению, а не в пустую переписку (так же, как нажатие на уведомление телефона). */
 const freshOffer=notice.offer_id&&/^Новое предложение/.test(notice.title||'')&&offers.find(o=>o.id===notice.offer_id);
 if(freshOffer)return `<button class="btn ghost" data-on-click="gimiAvailOpenV119('${freshOffer.request_id}','${freshOffer.id}','${notice.id}')">Открыть предложение</button>`;
 /* №074: событие сделки ведёт в «Этапы сделки»; в переписку — только сообщения. */
 const noticeDeal=notice.offer_id&&!/сообщени/i.test(notice.title||'')&&deals.find(d=>d.offer_id===notice.offer_id);
 if(noticeDeal)return `<button class="btn ghost" data-action="notice-deal" data-deal="${noticeDeal.id}" data-notice="${notice.id}">Открыть ${/спор|ретензи/i.test(notice.title)?'спор':'сделку'}</button>`; // аудит 119, п. 809
 return notice.offer_id?`<button class="btn ghost" data-on-click="goFromNotification('${notice.offer_id}','${notice.id}')">Открыть переписку</button>`:notice.request_id?`<button class="btn ghost" data-on-click="goToMatchedRequest('${notice.request_id}','${notice.id}')">Открыть желание</button>`:/^(Новое (сообщ|предл)|Срок сделки|Покупатель снова)/.test(notice.title)?'<span class="small muted">Уже неактуально</span>':'';/* аудит 119, п. 814: предмета уже нет */
 }
}
function upsertAuctionNoticeRequest(request){const item=requests.find(r=>r.id===request.id);if(item)Object.assign(item,request);else requests.push(request)}
function upsertAuctionNoticeOffer(offer){const item=offers.find(o=>o.id===offer.id);if(item)Object.assign(item,offer);else offers.push(offer)}
async function markAuctionNoticeRead(id,owner){
 if(user?.id!==owner||['revoked','resuming'].includes(window.gimmiConsentStateV157?.()))return false;
 const {error}=await db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',owner);if(error)throw error;
 if(user?.id!==owner)return false;await loadNotifications();return user?.id===owner;
}
async function openAuctionNotification(id){
 if(!requireAuth()||!startAction('auction-notice:'+id))return;const owner=user.id;
 try{
  const {data:notice,error}=await db.from('notifications').select('id,recipient_id,offer_id,request_id,auction_event').eq('id',id).maybeSingle();if(error)throw error;
  if(user?.id!==owner)return;
  if(!notice||notice.recipient_id!==owner||!auctionNoticeEvents.has(notice.auction_event))throw Error('Уведомление недоступно');
  if(!notice.request_id||(notice.auction_event==='auction_ended_seller'&&!notice.offer_id)){await markAuctionNoticeRead(id,owner);return toast('Итоги этих торгов уже недоступны')}
  if(notice.auction_event==='auction_ended_seller'){
   const {data:offer,error:offerError}=await db.from('offers').select('id,request_id,seller_id,price,description,created_at').eq('id',notice.offer_id).maybeSingle();if(offerError)throw offerError;
   if(user?.id!==owner)return;
   if(!offer||offer.seller_id!==owner||offer.request_id!==notice.request_id){await markAuctionNoticeRead(id,owner);return toast('Твоё предложение уже недоступно')}
   const [requestResult,dealResult,photoResult]=await Promise.all([
    db.from('requests').select(requestFieldsV138).eq('id',offer.request_id).maybeSingle(),
    db.from('deals').select('id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at').eq('request_id',offer.request_id),
    db.from('offer_images').select('id,offer_id,path,created_at').eq('offer_id',offer.id)
   ]);
   for(const result of [requestResult,dealResult,photoResult])if(result.error)throw result.error;
   if(user?.id!==owner)return;
   if(requestResult.data&&!requestResult.data.is_hidden)upsertAuctionNoticeRequest(requestResult.data);else requests=requests.filter(r=>r.id!==offer.request_id);
   upsertAuctionNoticeOffer(offer);deals=[...deals.filter(d=>d.request_id!==offer.request_id),...(dealResult.data||[])];offerImages=[...offerImages.filter(p=>p.offer_id!==offer.id),...(photoResult.data||[])];
   if(!await markAuctionNoticeRead(id,owner))return;closeModal();await openChat(offer.id);return;
  }
  const {data:request,error:requestError}=await db.from('requests').select(requestFieldsV138).eq('id',notice.request_id).maybeSingle();if(requestError)throw requestError;
  if(user?.id!==owner)return;
  if(!request||request.buyer_id!==owner){await markAuctionNoticeRead(id,owner);return toast('Это желание уже недоступно')}
  const [offerResult,dealResult]=await Promise.all([
   db.from('offers').select('id,request_id,seller_id,price,description,created_at').eq('request_id',request.id).order('created_at',{ascending:false}),
   db.from('deals').select('id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at').eq('request_id',request.id)
  ]);
  if(offerResult.error)throw offerResult.error;if(dealResult.error)throw dealResult.error;
  if(user?.id!==owner)return;const rows=offerResult.data||[],ids=rows.map(o=>o.id),oldIds=offers.filter(o=>o.request_id===request.id).map(o=>o.id);
  let photos=[];
  if(ids.length){const result=await db.from('offer_images').select('id,offer_id,path,created_at').in('offer_id',ids);if(result.error)throw result.error;photos=result.data||[]}
  if(user?.id!==owner)return;
  upsertAuctionNoticeRequest(request);offers=offers.filter(o=>o.request_id!==request.id);for(const offer of rows)upsertAuctionNoticeOffer(offer);
  deals=[...deals.filter(d=>d.request_id!==request.id),...(dealResult.data||[])];offerImages=[...offerImages.filter(p=>!ids.includes(p.offer_id)&&!oldIds.includes(p.offer_id)),...photos];
  if(!await markAuctionNoticeRead(id,owner))return;closeModal();showRequest(request.id);
  const target=$('requestOffers');if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true});target.scrollIntoView({block:'start'})}
 }catch(error){if(user?.id===owner)toast('Не удалось открыть итоги торгов: '+error.message)}
 finally{endAction('auction-notice:'+id)}
}

gimmiCore.actions.on('weekly-open',el=>{
 closeModal();void openSellerMatches();
 db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',el.dataset.id).eq('recipient_id',user.id).then(()=>loadNotifications(),e=>gimmiCore.report('weekly-open','auction-notifications',e));
});
gimmiCore.actions.on('weekly-off',async el=>{
 el.disabled=true;
 try{const {error}=await db.rpc('gimmi_push_prefs',{p_weekly:false});if(error)throw error;
  document.querySelectorAll('[data-push-weekly-v164]').forEach(b=>{b.checked=false});
  el.replaceWith(Object.assign(document.createElement('span'),{className:'small muted',textContent:'Сводка отключена. Включить снова можно ниже, в «Настройках уведомлений».'}))}
 catch(e){el.disabled=false;toast(gimmiCore.humanError(e))}
});
gimmiCore.actions.on('notice-deal',el=>{
 const {deal,notice}=el.dataset;
 closeModal();(/спор/.test(el.textContent)?openDealProtection:openDealFlow)(deal);
 db.from('notifications').update({read_at:new Date().toISOString()}).eq('id',notice).eq('recipient_id',user.id).then(()=>loadNotifications(),e=>gimmiCore.report('notice-deal','auction-notifications',e));
});
