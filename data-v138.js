// Short-lived state is scoped to one account. Only simultaneous profile reads are shared.
let requestsReadyV138=false, attentionCacheV138=null;
const profileLoadsV138=new Map();
function resetDataV138() {
  requestsReadyV138=false;ownPage153=null;
  profileLoadsV138.clear();
  attentionCacheV138=null;
  crowdStateV164='open';crowdListAtV164=0;crowdListErrorV164='';
  resetPagesV138();offlineFeedV156(false);
  catalogWindowsV62.clear();
  if(typeof priorities149!=='undefined'){priorities149.clear();queue149=null;window149=null;activityReadsV149.clear()}
  noticeStampV138=null;resetAlertsV138();
  window.resetSmartV138?.();
}
function profileReadV138(key,load) {
  if (profileLoadsV138.has(key)) return profileLoadsV138.get(key);
  const work=load().finally(()=>{ if (profileLoadsV138.get(key)===work) profileLoadsV138.delete(key); });
  profileLoadsV138.set(key,work);
  return work;
}
function attentionReadV138(load) {
  const stamp=accountStampV29(), old=attentionCacheV138;
  if (old?.stamp===stamp && old.until>Date.now()) return old.work;
  const entry={stamp,until:Date.now()+12000,work:load()};
  attentionCacheV138=entry;
  entry.work.then(results=>{if(results.some(x=>x.status==='rejected'))entry.until=0});
  return entry.work;
}
function resetCatalogExtrasV138(){
  window.resetSmartV138?.();
  auctionFeedFilters.catalog.only=auctionFeedFilters.catalog.soon=false;
  catalogWindowsV62.clear();
  if(typeof priorities149!=='undefined'){priorities149.clear();queue149=null;window149=null;activityReadsV149.clear()}
}
// Pwned Passwords range protocol. Only the five-character prefix leaves the browser.
// Never apply this to login, OTP, reauthentication or account deletion.
async function passwordWarningV138(password) {
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),9000);
  try{
    const digest=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(password));
    const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
    const response=await fetch(cfg.supabaseUrl+'/functions/v1/gimi-password-range-v138',{
      method:'POST',headers:{apikey:cfg.supabaseKey,'Content-Type':'text/plain'},
      cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',
      signal:controller.signal,body:hash.slice(0,5)
    });
    if(!response.ok)throw Error();
    const rows=(await response.text()).trim().split(/\r?\n/);
    if(!rows.length || rows.some(line=>!/^[0-9A-F]{35}:\d+$/i.test(line)))throw Error();
    const leaked=rows.some(line=>line.slice(0,35).toUpperCase()===hash.slice(5) && Number(line.slice(36))>0);
    return leaked?'Этот пароль встречался в утечках. Придумай другой, уникальный пароль.':'';
  // ГИММИ 158 (AUDIT-028): сбой проверки не мешает регистрации — блокирует только подтверждённая утечка.
  }catch(e){gimmiCore.report('password_check_unavailable','data-v138',e);return ''}
  finally{clearTimeout(timer)}
}

/* п. 475: вид события, номер объекта и название вещи — те же поля, что отдаёт снимок аккаунта */
const noticeFieldsV138='id,title,body,offer_id,request_id,read_at,created_at,auction_event,request_event,question_id,qa_event,subject,kind,ref';
const uuidV138=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let noticeCursorV138=null,unreadExtraV138=0,noticeMoreV138=false,noticeLoadV138=null,noticeSeqV138=0,noticeStampV138=null,noticeFaultV138='';
function resetAlertsV138(){
  noticeSeqV138++;
  noticeCursorV138=null; unreadExtraV138=0; noticeMoreV138=false; noticeLoadV138=null; noticeFaultV138='';
}
async function loadAlertsV138(older=false,snap=null) {
  if(!user){notifications=[];resetAlertsV138();updateBadge();return}
  if(noticeLoadV138) {
    /* Новый аудит, п. 527: уведомление пришло во время чтения — один повтор после него, общий для всех, кто просил. */
    if(!older){const run=()=>loadAlertsV138(),now=noticeLoadV138;return now.next||(now.next=now.promise.then(run,run))}
    if(noticeLoadV138.older)return noticeLoadV138.promise;
    const oldStamp=accountStampV29();
    await noticeLoadV138.promise;
    if(!accountCurrentV29(oldStamp)||!noticeMoreV138)return;
    return loadAlertsV138(true);
  }
  const stamp=accountStampV29(), actor=user.id, seq=++noticeSeqV138;
  const entry={older};
  const load=async()=>{
    let q=snap?{data:snap.notices}:db.from('notifications').select(noticeFieldsV138).eq('recipient_id',actor)
      .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(51);
    if(older && noticeCursorV138)q=q.or(cursorBeforeV29(noticeCursorV138));
    const settled=x=>Promise.resolve(x).catch(error=>({error}));
    const countResult=settled(snap?{count:snap.unread}:
      db.from('notifications').select('id',{count:'exact',head:true}).eq('recipient_id',actor).is('read_at',null));
    const valid=()=>accountCurrentV29(stamp)&&seq===noticeSeqV138;
    const rows=await settled(q);
    if(!valid())return;
    const problem=rows.error;
    if(problem){
      gimmiCore.report('notices','data-v138',problem);
      if(!older&&noticeStampV138===stamp&&gData.classify(problem,rows.status).retry){
        noticeFaultV138='Показаны сохранённые события.';
        return;
      }
      throw problem;
    }
    const page=rows.data||[];
    noticeMoreV138=page.length>50;
    const rowsToShow=page.slice(0,50);
    noticeCursorV138=rowsToShow.at(-1)||null;
    const byId=new Map((older?notifications:[]).map(n=>[n.id,n]));
    for(const n of rowsToShow)byId.set(n.id,n);
    notifications=[...byId.values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id.localeCompare(a.id));
    noticeStampV138=stamp;
    // Список не ждёт HEAD: если окно открывается, показываем полученные события сразу.
    unreadExtraV138=0;noticeFaultV138='Счётчик недоступен.';
    if($('noticePanelV36')?.querySelector('.loader'))renderNotificationsV36();
    updateBadge();
    const unread=await countResult;
    if(!valid())return;
    if(unread.error)gimmiCore.report('notices','data-v138',unread.error);
    const count=notifications.filter(n=>!n.read_at).length, total=unread.count;
    if(total!=null){noticeFaultV138='';unreadExtraV138=Math.max(0,total-count)}
    updateBadge();
    gimmiCore.hooks.run('notices:loaded',{});
  };
  noticeLoadV138=entry;
  entry.promise=load().finally(()=>{if(noticeLoadV138===entry)noticeLoadV138=null});
  return entry.promise;
}
async function olderAlertsV138(button) {
  const stamp=accountStampV29(),top=$('modal').scrollTop;
  button.disabled=true;
  try{
    await loadAlertsV138(true);
    if(!accountCurrentV29(stamp)||!button.isConnected)return;
    renderNotificationsV36();$('modal').scrollTop=top;
  }catch{if(button.isConnected)toast('Не удалось загрузить события. Повтори попытку.')}
  finally{button.disabled=false}
}
async function readAllAlertsV138(){
  if(!user)return;
  if(['revoked','resuming'].includes(window.gimmiConsentStateV157?.()))return toast('События на паузе, пока не обновятся данные аккаунта.');
  if(!startAction('alerts:all'))return;
  const stamp=accountStampV29(),panel=$('noticePanelV36');
  try{
    const at=new Date().toISOString(),{error}=await db.from('notifications').update({read_at:at})
      .eq('recipient_id',user.id).is('read_at',null);
    if(error)throw error;
    if(!accountCurrentV29(stamp))return;
    /* Запись успешна: сохраняем ту же копию уже прочитанной, если следующее чтение не ответит. */
    for(const n of notifications)n.read_at ||= at;
    resetAlertsV138();attentionCacheV138=null;updateBadge();
    await loadNotifications();
    if(accountCurrentV29(stamp)&&panel?.isConnected){
      renderNotificationsV36();
      if(mode==='activity')renderActivity();
    }
  }catch{if(accountCurrentV29(stamp))toast('Не удалось отметить уведомления. Обнови список.')}
  finally{endAction('alerts:all')}
}

const scriptsV138=new Map();
function modelsReadyV138(kind){
  return kind==='phone'?typeof phoneModelDirectory!=='undefined':typeof carModelDirectory!=='undefined';
}
function lazyScriptV138(file){
  if(!['share-in-v164.js','corp-screens-v164.js','team-screens-v164.js','ideas-v126.js','meet-v101.js','seller-screens-v153.js',
    'lots-v153.js','account-v153.js','multireply-v125.js','qrcode-generator-1.4.4.js','admin-tools-v138.js','phone-model-data.js','car-model-data.js','cities-data.js',
    'seller-tools.js','market-v156.js','control-v156.js','reports-v158.js','seller-start-v158.js'].includes(file))
    return Promise.reject(new Error('Неизвестный раздел'));
  // ГИММИ 156: загрузка — общий gimmiCore.lazy (один запрос на файл, адрес с номером сборки, повтор после ошибки).
  if(!scriptsV138.has(file)){
    const work=gimmiCore.lazy(file);
    work.catch(()=>scriptsV138.delete(file));
    scriptsV138.set(file,work);
  }
  // Leave a slow script in flight, so retry cannot declare a global constant twice.
  return loadDeadlineV601(scriptsV138.get(file),12000);
}
async function panelV138(section){
  const host=$(section+'Content'), stamp=accountStampV29();
  if(!host || !user || !(section==='owner'?isOwner:isAdmin))return;
  host.innerHTML='<div class="loader">Загрузка раздела…</div>';
  try{
    await lazyScriptV138('admin-tools-v138.js');
    if(accountCurrentV29(stamp)&&host.isConnected&&mode===section)
      return section==='owner'?startOwnerPanelV138():startAdminPanelV138();
  }catch{
    if(accountCurrentV29(stamp)&&host.isConnected)host.innerHTML='<div class="empty">Раздел не загрузился. <button class="btn ghost" data-on-click="'+(section==='owner'?'loadOwnerPanel':'loadAdminPanel')+'()">Повторить</button></div>';
  }
}

function templateButtonMarkup(kind,id){return `<button class="btn ghost" type="button" data-on-click="openReplyTemplates({kind:'${kind}',id:'${id}'})">Шаблоны ответа</button>`}
async function sellerToolV138(action,...args){
  if(!requireAuth())return;
  const stamp=accountStampV29(),view=viewCurrentV50,head=$('modal').firstElementChild;
  try{await lazyScriptV138('seller-tools.js')}
  catch{if(accountCurrentV29(stamp))toast('Не удалось загрузить раздел. Нажми ещё раз.');return}
  if(!accountCurrentV29(stamp)||view!==viewCurrentV50||head!==$('modal').firstElementChild)return;
  return {stats:openSellerStatisticsV138,templates:openReplyTemplatesV138,floor:openPrivateFloorV138}[action](...args);
}
function openSellerStatistics(){return sellerToolV138('stats')}
function openReplyTemplates(target){return sellerToolV138('templates',target)}
function openPrivateFloor(id){return sellerToolV138('floor',id)}
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
