// Run the worker with a mock browser. No subscriptions are created or messages sent.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const events={}, calls=[];
let tabs=[], notice;
const scope='https://example.org/-/';
const self={
  registration:{scope,showNotification:async(title,n)=>{notice=n}},
  clients:{matchAll:async()=>tabs,openWindow:async url=>calls.push(url)},
  addEventListener:(kind,fn)=>events[kind]=fn
};
/* Новый аудит, п. 530: кэш устройства и сеть для события «браузер сменил адрес уведомлений». */
const stores=new Map(), posts=[];
const caches={
  open:async name=>{ if(!stores.has(name))stores.set(name,new Map()); const m=stores.get(name); return {match:async k=>m.has(String(k))?new Response(m.get(String(k))):undefined,put:async(k,r)=>{m.set(String(k),await r.text())},delete:async k=>m.delete(String(k)),keys:async()=>[]}; },
  keys:async()=>[...stores.keys()],delete:async name=>stores.delete(name)
};
let netOk=true;
const fetch=async(url,o={})=>{ posts.push({url:String(url),headers:o.headers||{},body:o.body?JSON.parse(o.body):null}); return {ok:netOk,json:async()=>true}; };
vm.runInNewContext(readFileSync(new URL('../../sw.js',import.meta.url),'utf8'),{self,URL,caches,fetch,Response,atob,Uint8Array});
const uuid='10000000-0000-4000-8000-000000000001';
function trigger(kind,event){
  let task;
  events[kind]({...event,waitUntil:fn=>{task=fn}});
  return task;
}
await trigger('push',{data:{json:()=>({title:'Ответ',tag:uuid})}});
assert.equal(notice.data.notice,uuid);
await trigger('notificationclick',{notification:{...notice,close(){}}});
assert.deepEqual(calls,[scope+'?notice='+uuid]);
tabs=[{url:scope+'privacy.html',focus(){throw Error()}},
      {url:scope+'?theme=light',postMessage:m=>calls.push(m.id),focus:()=>calls.push('focus')}];
await trigger('notificationclick',{notification:{...notice,close(){}}});
assert.equal(calls.at(-2),uuid);
assert.equal(calls.at(-1),'focus');
tabs=[];
await trigger('notificationclick',{notification:{close(){},data:{notice:'https://untrusted.invalid/'}}});
assert.equal(calls.at(-1),scope);
console.log('PASS push UUID, new tab, existing app tab, invalid target');

/* ── Новый аудит, п. 530: браузер сменил адрес — служебный сценарий сообщает серверу новый, не дожидаясь захода на сайт ── */
{
  const stateKey=scope+'push-state', fresh=endpoint=>({toJSON:()=>({endpoint,keys:{p256dh:'P-new',auth:'A-new'}})});
  const state={api:'https://db.invalid',key:'publishable',endpoint:'https://fcm.googleapis.com/fcm/send/old',auth:'A-old',vapid:'BFiF8Krb3vtmPlPanpvZRKiMfxV4LklDEI_34SohbNyPR2hiZy-CegNY8ZxJJuzwh_qopVCbEm6wpQmAS9lW44o'};
  assert.equal(typeof events.pushsubscriptionchange,'function','в sw.js нет обработчика pushsubscriptionchange');
  // подписки на этом устройстве не было — в сеть ничего не уходит
  await trigger('pushsubscriptionchange',{newSubscription:fresh('https://fcm.googleapis.com/fcm/send/new')});
  assert.equal(posts.length,0);
  // обычный случай: браузер дал новую подписку
  await (await caches.open('gimmi-push')).put(stateKey,new Response(JSON.stringify(state)));
  await trigger('pushsubscriptionchange',{newSubscription:fresh('https://fcm.googleapis.com/fcm/send/new')});
  assert.equal(posts.length,1);
  assert.equal(posts[0].url,'https://db.invalid/rest/v1/rpc/gimmi_push_device');
  assert.equal(posts[0].headers.apikey,'publishable');
  assert.deepEqual(posts[0].body,{p_endpoint:state.endpoint,p_proof:'A-old',p_new:{endpoint:'https://fcm.googleapis.com/fcm/send/new',p256dh:'P-new',auth:'A-new'}});
  let saved=JSON.parse(stores.get('gimmi-push').get(stateKey));
  assert.equal(saved.endpoint,'https://fcm.googleapis.com/fcm/send/new');
  assert.equal(saved.auth,'A-new');
  // событие без новой подписки (так делает Chrome): подписываемся сами тем же ключом сайта
  let asked=null;
  self.registration.pushManager={getSubscription:async()=>null,subscribe:async o=>{asked=o;return fresh('https://fcm.googleapis.com/fcm/send/third')}};
  await trigger('pushsubscriptionchange',{});
  assert.equal(asked.userVisibleOnly,true);
  assert.equal(asked.applicationServerKey.length,65,'ключ сайта — 65 байт');
  assert.equal(posts.at(-1).body.p_endpoint,'https://fcm.googleapis.com/fcm/send/new');
  assert.equal(posts.at(-1).body.p_new.endpoint,'https://fcm.googleapis.com/fcm/send/third');
  // сервер не ответил: прежний адрес в кэше остаётся — страница сверит подписку при входе; ошибки наружу нет
  netOk=false;
  await trigger('pushsubscriptionchange',{newSubscription:fresh('https://fcm.googleapis.com/fcm/send/fourth')});
  saved=JSON.parse(stores.get('gimmi-push').get(stateKey));
  assert.equal(saved.endpoint,'https://fcm.googleapis.com/fcm/send/third');
  // адрес не изменился — запроса нет
  const before=posts.length;
  await trigger('pushsubscriptionchange',{newSubscription:fresh('https://fcm.googleapis.com/fcm/send/third')});
  assert.equal(posts.length,before);
  console.log('PASS смена адреса браузером: новый адрес уходит на сервер по прежнему адресу и ключу подписки');
}

/* ── Новый аудит, п. 530: функция gimi-push-v67 — ядро и обработчик в песочнице. Настоящей службы доставки нет. ── */
{
  const core=await import('../functions/gimi-push-v67/push-core.mjs');
  const { stripTypeScriptTypes }=await import('node:module');
  const fail=(statusCode,headers={})=>Object.assign(new Error('push service'),{statusCode,headers});
  // что значит ответ службы доставки
  assert.equal(core.verdict(fail(410)).kind,'gone');
  assert.equal(core.verdict(fail(404)).kind,'gone');
  assert.deepEqual(core.verdict(fail(429,{'retry-after':'120'})),{kind:'retry',after:120,why:'429'});
  assert.equal(core.verdict(fail(429,{'retry-after':'99999'})).after,600,'пауза не дольше 10 минут');
  assert.equal(core.verdict(fail(503)).kind,'retry');
  assert.equal(core.verdict(new Error('socket hang up')).kind,'retry');
  assert.equal(core.verdict({timeout:true}).kind,'retry');
  assert.equal(core.verdict(fail(403)).kind,'fail','403 — возможно, наши ключи: подписку не удаляем и не повторяем');
  assert.equal(core.verdict(fail(400)).kind,'fail');
  assert.equal(core.retryAfter({'retry-after':new Date(Date.parse('2027-01-01T00:00:00Z')+90000).toUTCString()},Date.parse('2027-01-01T00:00:00Z')),90);

  // зависшая служба не задерживает остальных: ждём её не дольше отведённого, устаревший адрес убираем сразу
  const order=[], t0=Date.now();
  const subs=[{id:'ok',endpoint:'e-ok'},{id:'gone',endpoint:'e-gone'},{id:'slow',endpoint:'e-slow'},{id:'busy',endpoint:'e-busy'},{id:'forbidden',endpoint:'e-403'}];
  const out=await core.deliver({subs,waitMs:120,
    send:s=>s.id==='ok'?Promise.resolve():s.id==='gone'?Promise.reject(fail(410)):s.id==='slow'?new Promise(()=>{}):s.id==='busy'?Promise.reject(fail(429,{'retry-after':'30'})):Promise.reject(fail(403)),
    gone:async s=>{order.push('gone:'+s.endpoint+':'+(Date.now()-t0<100?'сразу':'поздно'))}});
  const took=Date.now()-t0;
  assert.ok(took>=100&&took<1500,'ждали зависшую службу '+took+' мс');
  assert.deepEqual(order,['gone:e-gone:сразу']);
  assert.deepEqual([out.sent,out.gone,out.errors],[1,1,3]);
  assert.deepEqual(out.ok,['ok']);
  assert.deepEqual(out.dead,['gone']);
  assert.deepEqual([...out.retry].sort(),['busy','slow'],'повторить — только временные отказы; 403 не повторяем');
  assert.equal(out.after,30);
  assert.deepEqual(core.report('k-1',2,out),{key:'k-1',try:2,ok:['ok'],gone:['gone'],retry:out.retry,after:30,why:core.report('k-1',2,out).why});

  // обработчик: с ключом доставки — отчёт базе и в ответе; без ключа (прежняя база) — как раньше
  const start=(sendImpl,hookOk=true)=>{
    let handler; const net=[];
    const code=stripTypeScriptTypes(readFileSync(new URL('../functions/gimi-push-v67/index.ts',import.meta.url),'utf8')).replace(/^import .*$/gm,'');
    vm.runInNewContext(code,{Response,Request,AbortSignal,JSON,String,Array,console:{error(){}},SITE_URL:'https://site.example/',...core,
      webpush:{setVapidDetails(){},sendNotification:(sub,payload,options)=>sendImpl(sub,JSON.parse(payload),options)},
      fetch:async(url,o)=>{const body=JSON.parse(o.body);net.push({url:String(url),body});return {ok:true,json:async()=>hookOk&&body.p_secret==='s'.repeat(24)}},
      Deno:{serve:h=>{handler=h},env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'service'})[k]}}});
    return {net,call:async body=>{const r=await handler(new Request('https://edge.invalid/',{method:'POST',body:JSON.stringify(body)}));return {status:r.status,body:await r.json()}}};
  };
  const base={secret:'s'.repeat(24),vapid:{public:'pub',private:'priv'},title:'Новое предложение',body:'Диван',tag:'t-1',
    subs:[{id:'a',endpoint:'https://fcm.googleapis.com/a',p256dh:'p',auth:'x'},{id:'b',endpoint:'https://fcm.googleapis.com/b',p256dh:'p',auth:'y'},{id:'c',endpoint:'https://fcm.googleapis.com/c',p256dh:'p',auth:'z'}]};
  const seen=[];
  const impl=(sub,payload,options)=>{seen.push({endpoint:sub.endpoint,payload,options});return sub.endpoint.endsWith('/a')?Promise.resolve():sub.endpoint.endsWith('/b')?Promise.reject(fail(429,{'retry-after':'45'})):Promise.reject(fail(410))};
  let fn=start(impl);
  let res=await fn.call({...base,key:'11111111-1111-4111-8111-111111111111',try:2});
  assert.equal(res.status,200);
  assert.deepEqual([res.body.sent,res.body.gone,res.body.errors],[1,1,1]);
  assert.deepEqual(res.body.report,{key:'11111111-1111-4111-8111-111111111111',try:2,ok:['a'],gone:['c'],retry:['b'],after:45,why:'429'});
  assert.equal(seen[0].payload.tag,'t-1');
  assert.equal(seen[0].options.timeout,core.WAIT_MS,'ожидание службы ограничено и в самой библиотеке');
  const hooks=fn.net.map(x=>x.body);
  assert.deepEqual(hooks[0],{p_secret:base.secret,p_gone:[]},'сначала проверка секрета');
  assert.ok(hooks.some(h=>h.p_gone.length===1&&h.p_gone[0]==='https://fcm.googleapis.com/c'&&!('p_report' in h)),'устаревший адрес убран отдельным вызовом');
  assert.deepEqual(hooks.at(-1),{p_secret:base.secret,p_gone:[],p_report:res.body.report},'отчёт уходит последним вызовом');
  // прежняя база ключа не присылает: отчёта нет, вызовы — с двумя параметрами, ответ прежний
  fn=start(impl);
  res=await fn.call(base);
  assert.deepEqual(res.body,{sent:1,gone:1,errors:1});
  assert.ok(fn.net.every(x=>!('p_report' in x.body)),'прежней базе третий параметр не передаём');
  // чужой секрет — отказ, ничего не отправлено
  let sentAny=false;
  fn=start(()=>{sentAny=true;return Promise.resolve()},false);
  res=await fn.call({...base,key:'k'});
  assert.equal(res.status,403);
  assert.equal(sentAny,false);
  console.log('PASS функция отправки: предел ожидания, отчёт по устройствам, устаревший адрес, прежняя база');
}

/* ── Новый аудит, п. 610: сайт не пишет, что уведомлений на телефон нет; рядом с новым текстом — кнопка «Включить» ── */
{
  const { readdirSync }=await import('node:fs');
  const root=new URL('../../',import.meta.url);
  const BUILT=/^(?:bundle-|sw\.js$|index\.html$|design\.html$|brand\.html$)/;
  const files=readdirSync(root).filter(f=>(/\.js$/.test(f)||/\.src\.html$/.test(f))&&!BUILT.test(f));
  const OLD=[/push не подключ[её]н/i,/без SMS и push/i,/для системных push/i,/понадобится отдельное подключение/i,/после настройки GitHub Actions/i,/Время запуска не гарантировано/i];
  const bad=[];
  for(const f of files){
    const text=readFileSync(new URL(f,root),'utf8');
    for(const re of OLD)if(re.test(text))bad.push(f+': '+re.source);
  }
  assert.deepEqual(bad,[],'старые слова об уведомлениях вернулись');
  const HINT='<gimmi-push-hint></gimmi-push-hint>';
  const PLACES=[['deal-schedule-v32.js','Напомним за сутки до срока и после него'],['seller-screens-v153.js','Сообщим в колокольчике и на телефоне'],
    ['outcomes-v33.js','сообщим в колокольчике и на телефоне'],['index.src.html','О новых желаниях сообщим в колокольчике и на телефоне'],['index.src.html','Новые желания проверяем каждые 15 минут']];
  for(const [f,phrase] of PLACES){
    const text=readFileSync(new URL(f,root),'utf8'), i=text.indexOf(phrase);
    assert.ok(i>=0,f+': нет текста «'+phrase+'»');
    const j=text.indexOf(HINT,i);
    assert.ok(j>i&&j-i<200,f+': рядом с «'+phrase+'» нет кнопки-подсказки');
  }
  assert.ok(/customElements\.define\(\s*'gimmi-push-hint'/.test(readFileSync(new URL('push-v67.js',root),'utf8')),'подсказку рисует push-v67.js');
  console.log('PASS тексты об уведомлениях: старых слов нет, у пяти мест есть кнопка-подсказка');
}

/* ── Новый аудит, п. 439: установка на iPhone — три шага со значками, один текст на все места ── */
{
  const { readdirSync }=await import('node:fs');
  const root=new URL('../../',import.meta.url);
  const BUILT=/^(?:bundle-|sw\.js$|index\.html$|design\.html$|brand\.html$)/;
  const files=readdirSync(root).filter(f=>(/\.js$/.test(f)||/\.src\.html$/.test(f))&&!BUILT.test(f));
  // прежняя строка «нажми „Поделиться“…» не осталась нигде, кроме общей подсказки
  const OLD=[/нажми «Поделиться», затем «На экран/i,/«Поделиться»\s*→\s*«На экран/i];
  const bad=[];
  for(const f of files){
    if(f==='ios-install-v164.js')continue;
    const text=readFileSync(new URL(f,root),'utf8');
    for(const re of OLD)if(re.test(text))bad.push(f+': '+re.source);
    if(/На экран [„«]?Домой/.test(text)&&!/ios-install-v164\.js/.test(text))bad.push(f+': свой текст про экран «Домой» вместо общей подсказки');
  }
  assert.deepEqual(bad,[],'в местах показа должен быть один общий текст');
  // три места зовут одну подсказку
  const pwa=readFileSync(new URL('pwa.js',root),'utf8'), ui=readFileSync(new URL('push-ui-v164.js',root),'utf8');
  assert.ok(/'ios-install-v164\.js'/.test(pwa)&&/hooks\.run\('ios:guide'/.test(pwa),'полоса установки зовёт общую подсказку');
  assert.ok(/'ios-install-v164\.js'/.test(ui)&&/kind === 'ios-install'\) guide\(/.test(ui),'настройки уведомлений показывают общую подсказку');
  assert.ok(/data-kind="guide"/.test(ui)&&/dataset\.kind === 'guide'/.test(ui),'просьба об уведомлениях раскрывает общую подсказку');
  // сама подсказка: выполняем файл с подставным ядром
  const src=readFileSync(new URL('ios-install-v164.js',root),'utf8');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src),'в подсказке нет своих цветов — только цвет места и токены');
  const RAW=Symbol('raw'), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const part=v=>v&&v[RAW]?v.value:Array.isArray(v)?v.map(part).join(''):esc(v);
  const html=(s,...v)=>{let out=s[0];for(let i=0;i<v.length;i++)out+=part(v[i])+s[i+1];return {[RAW]:true,value:out,toString(){return out}}};
  html.raw=value=>({[RAW]:true,value:String(value??''),toString(){return this.value}});
  const hooks={}, styles=[];
  const gimmiCore={html,style:(id,css,layer)=>styles.push({id,css,layer}),hooks:{on:(n,fn)=>{hooks[n]=fn}}};
  vm.runInNewContext(src,{gimmiCore,navigator:{userAgent:''}});
  const show=ua=>{const host={innerHTML:''};hooks['ios:guide']({host,ua});return host.innerHTML};
  const UA=v=>`Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${v} Mobile/15E148 Safari/604.1`;
  const steps=markup=>[...markup.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m=>m[1]);
  const text=markup=>markup.replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  const fresh=show(UA('Version/26.0')), old=show(UA('Version/17.4')), other=show(UA('CriOS/140.0.0.0'));
  for(const [name,markup] of [['Safari 26',fresh],['Safari 17',old],['другой браузер',other]]){
    const list=steps(markup);
    assert.equal(list.length,3,name+': ровно три шага');
    assert.ok(list.every(li=>/<svg[^>]*stroke="currentColor"/.test(li)),name+': у каждого шага значок цветом текста');
    assert.match(text(markup),/об ответе продавца узнаешь сразу/,name+': сказано, зачем это нужно');
    assert.match(text(markup),/На экран „Домой“/,name+': есть шаг «На экран „Домой“»');
    assert.match(text(markup),/открой ГИММИ с иконки на экране «Домой» и включи уведомления/,name+': сказано, что делать после установки');
  }
  assert.match(text(steps(fresh)[0]),/^Нажми «•••» рядом с адресом сайта\. Видишь «Поделиться» сразу — начни с него\.$/,'Safari 26: первый шаг — «•••» с подсказкой');
  assert.match(text(steps(fresh)[1]),/«Поделиться»/,'Safari 26: второй шаг — «Поделиться»');
  assert.match(text(steps(old)[0]),/^Нажми «Поделиться»/,'Safari 17: первый шаг — «Поделиться»');
  assert.ok(!/•••/.test(old)&&!/•••/.test(other),'в прежних Safari и других браузерах шага «•••» нет');
  assert.equal(other,old,'другой браузер — как прежний Safari');
  assert.ok(styles.length===1&&styles[0].layer==='components'&&!/!important/.test(styles[0].css),'стили — в своём слое, без !important');
  assert.ok([...styles[0].css.matchAll(/font-size:(\d+)px/g)].every(m=>['13','14','16','18'].includes(m[1])),'размеры шрифта — из шкалы');
  console.log('PASS установка на iPhone: три шага со значками, для Safari 26 — с «•••», один текст на три места');
}

/* ── Новый аудит, п. 522: выход не ждёт готовности служебного скрипта ──
   На первом визите navigator.serviceWorker.ready отвечает через секунды: выход висел до двух секунд, и быстрый вход
   другого человека пересекался с запоздавшим выходом (ловит multi_reply_v125_browser.cjs: «неожиданных отказов нет»). */
{
  const src=readFileSync(new URL('../../push-v67.js',import.meta.url),'utf8');
  const from=src.indexOf('async function release()'), to=src.indexOf("gimmiCore.hooks.on('auth:leave'");
  assert.ok(from>0&&to>from,'в push-v67.js есть release() и подписка на выход');
  const body=src.slice(from,to);
  assert.ok(/navigator\.serviceWorker\.getRegistration\(\)/.test(body),'при выходе берётся уже записанная регистрация');
  assert.ok(!/\bcurrent\(\)|\bready\(\)|serviceWorker\.ready/.test(body),'при выходе готовности служебного скрипта не ждём');
  assert.ok(/Promise\.race\(\[work, pause\(2000\)\]\)/.test(body),'отвязка при выходе ограничена двумя секундами');
  console.log('PASS выход: отвязка устройства не ждёт готовности служебного скрипта');
}
