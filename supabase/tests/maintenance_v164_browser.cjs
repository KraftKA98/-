const assert=require('node:assert/strict');
const S=require('./stand.cjs'), pw=require('playwright');
(async()=>{
 const port=Number(process.env.STAND_PORT||12531), origin='http://localhost:'+port+'/', server=await S.serve(port);
 const owner=S.addUser('maintenance'+(Date.now()%100000),{moderator:true});
 S.admin('insert into public.hochu_owners (user_id) values ('+S.q(owner.id)+') on conflict do nothing');
 // Проверяем те же RPC под ролью authenticated, которой адаптер обслужит браузер.
 // Не подменяем флаги/роли клиента и не расширяем права postgres в официальном образе.
 assert.equal(S.rpc(owner,'hochu_is_admin',{}),true,'Локальный RPC не подтвердил модератора');
 assert.equal(S.rpc(owner,'hochu_is_owner_v11',{}),true,'Локальный RPC не подтвердил владельца');
 const browser=await pw.chromium.launch(process.env.PW_EXECUTABLE?{executablePath:process.env.PW_EXECUTABLE,args:['--no-sandbox']}:{});
 const isOn=()=>S.admin('select (public.gimmi_maintenance_status()->>\'enabled\')::boolean').trim().split('\n').filter(Boolean).pop()==='t';
 let st,p;
 try {
  st=await S.openBrowser(browser,{origin,startAs:owner,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}});
  p=await st.open();
  // Это не offline-тест: API обслуживается локальным адаптером. Не меняем navigator.onLine.
  assert.equal(await p.evaluate(()=>navigator.onLine),true,'Браузер считает изолированный стенд офлайн; холодная лента не загрузится');
  await p.waitForFunction(()=>!!user); await p.evaluate(()=>refreshAll());
  await p.waitForFunction(()=>typeof isAdmin!=='undefined'&&isAdmin&&isOwner,null,{timeout:15000});
  await p.evaluate(()=>navigate('admin'));
  await p.waitForFunction(()=>typeof showControlV156==='function');
  await p.evaluate(()=>showControlV156('flags'));
  const btn=p.locator('[data-c156-act="maintenance"]');
  await btn.waitFor({state:'visible'});assert.equal(isOn(),false);
  await btn.click();
  const dialog=p.locator('dialog.g-ask[open]');
  await dialog.waitFor();assert.match(await dialog.innerText(),/Плановый срок:/);assert.equal(isOn(),false);
  await dialog.getByRole('button',{name:'Отмена',exact:true}).click();
  await dialog.waitFor({state:'detached'});assert.equal(isOn(),false);
  await btn.click();await dialog.waitFor();await dialog.getByRole('button',{name:'Остановить',exact:true}).click();
  await p.waitForSelector('[data-c156-act="maintenance"][data-on="1"]');assert.equal(isOn(),true);
  const warning=p.locator('[data-maintenance-control]');await warning.waitFor({state:'visible'});
  await p.selectOption('#adminControlV156 [data-c156-pick]','funnel');await warning.waitFor({state:'visible'});
  await p.selectOption('#adminControlV156 [data-c156-pick]','flags');
  await p.locator('[data-c156-act="maintenance"][data-on="1"]').click();
  await p.waitForSelector('[data-c156-act="maintenance"][data-on="0"]');assert.equal(isOn(),false);assert.equal(await dialog.count(),0);
  console.log('ok: CONTROL — отказ до подтверждения, отмена сохраняет режим, подтверждение включает, предупреждение на другой вкладке, завершение без вопроса');
  await st.ctx.close();
 }catch(error){
  if(p&&!p.isClosed()){
   const state=await p.evaluate(()=>({online:navigator.onLine,userPresent:!!user,admin:isAdmin,owner:isOwner,mode,
     requestsReady:typeof requestsReadyV138!=='undefined'&&requestsReadyV138})).catch(()=>null);
   // Только синтетическая диагностика состояния, без токенов, параметров запросов и данных.
   console.error('CONTROL fixture:',JSON.stringify({state,calls:st.log.slice(-20),
     errors:st.errors.slice(-12).map(e=>e.split(' → ')[0].split('?')[0]+' → '+(e.match(/ → ([A-Z0-9]+)/)||[])[1]),
     pageErrors:st.pageErrors.length,unhandled:st.unhandled.length}));
  }
  throw error;
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exit(1);});
