const S=require('./stand.cjs'), pw=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
(async()=>{
 const port=Number(process.env.STAND_PORT||9074), origin='http://localhost:'+port+'/', server=await S.serve(port);
 const folder=process.argv[2], owner=S.addUser('owner154',{moderator:true}),buyer=S.addUser('buyer154');
 S.admin(`insert into public.hochu_owners(user_id) values ('${owner.id}') on conflict do nothing;
 set session_replication_role=replica;insert into public.requests (buyer_id,title,description,category,city,budget,created_at,expires_at,status)
 values ('${buyer.id}','Самокат для города','Для поездок на работу','Спорт и отдых','Екатеринбург',35000,now(),now()+interval '30 days','open');set session_replication_role=origin`);
 try{
 for(const platform of ['chromium','webkit','firefox']){
 const browser=await pw[platform].launch();
 try{
  const st=await S.openBrowser(browser,{origin,startAs:owner,desktop:true,context:{permissions:[],viewport:{width:1440,height:920}}});
  const p=await st.open();p.setDefaultTimeout(14000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  async function shot(name){if(!folder||platform!=='chromium')return;fs.mkdirSync(folder,{recursive:true});await p.screenshot({path:folder+'/'+name+'.png'})}
  await p.waitForFunction(()=>isOwner&&requests.length);
  await p.evaluate(()=>navigate('owner'));
  await p.waitForSelector('.control154');
  await p.waitForFunction(v=>document.querySelector('[data-release154]')?.textContent.includes(v),JSON.parse(fs.readFileSync(require('path').join(S.ROOT,'release.json'),'utf8')).version);
  for(const width of [1440,390,320]){
    await p.setViewportSize({width,height:860});await S.settle(p, 1500, 100);
    await shot('control-'+width);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'control '+width);
  }
  console.log(platform,'control');
  await p.click("[data-editor154]");await p.waitForSelector("#guideEditor154");assert.equal(await p.locator("#guideEditor154 option").count()>=11,true);await p.evaluate(()=>closeModal());
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>navigate('profile'));
  await p.click('#profile [data-work=seller]');
  await p.waitForSelector('#profile [data-work=stats]');
  await shot('seller-mode');
  await p.reload();await p.waitForFunction(()=>isOwner&&requests.length);
  await p.evaluate(()=>navigate('profile'));
  await p.waitForSelector('#profile [data-work=seller][aria-pressed=true]');
  await p.click('#profile [data-work=buyer]');
  await p.waitForSelector('#profile [data-work=requests]');
  console.log(platform,'modes');
  await p.evaluate(()=>showRequest(requests[0].id));
  await p.click('.passport154 summary');
  await p.click('.passport154 [data-work=qr]');
  await p.waitForSelector('.qr154 svg');
  await shot('passport');
  await p.click('.passport154 [data-work=watch]');
  await p.waitForSelector('.passport154 [data-work=stop]');
  await p.click('.passport154 [data-work=stop]');
  await p.waitForSelector('.passport154 [data-work=watch]');
  console.log(platform,'passport');
  await p.evaluate(()=>openOffer(requests[0].id));
  const price=p.locator('[data-recover] [name=price]').first();
  await price.fill('31500');
  await p.waitForFunction(()=>document.querySelector('.recovery154')?.textContent.includes('Сохранено'));
  await p.reload();await p.waitForFunction(()=>isOwner&&requests.length);
  await p.evaluate(()=>openOffer(requests[0].id));
  await p.click('[data-offer-draft] button');
  assert.equal(await price.inputValue(),'31500');
  assert.equal(await p.evaluate(()=>offers.length),0);
  console.log(platform,'recovery');
  await p.evaluate(()=>{closeModal();navigate('home')});
  await p.click('nav.bottom [data-page=catalog]');
  await p.waitForSelector('#catalog.active');
  assert.deepEqual(errors,[]);
  console.log(platform,'passed');
 }finally{await browser.close()}
 }
 }finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
