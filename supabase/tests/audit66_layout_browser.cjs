// Аудит 66: форма и сравнение, CONTROL, лента, узкие экраны и семантика документов.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const S=require('./stand.cjs'),{q}=S;
const port=Number(process.env.STAND_PORT||19366),origin='http://localhost:'+port+'/';
const shot=async(p,name)=>{if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/'+name+'.png'});};
const theme=async(p,t)=>{
 await p.evaluate(t=>{const dark=document.documentElement.dataset.themeV78==='dark';if(dark!==(t==='dark'))document.getElementById('themeToggleV78').click();},t);
 await p.waitForFunction(t=>{const dark=document.documentElement.dataset.themeV78==='dark',sheet=document.querySelector('link[data-dark-v164]');return dark===(t==='dark')&&(!dark||sheet?.media==='all'&&!!sheet.sheet);},t);
};
const widths=async(p,ws,fn)=>{
 for(const t of ['light','dark'])for(const width of ws){
  await p.setViewportSize({width,height:900});await theme(p,t);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await fn(width,t);
 }
};
const box=(p,s)=>p.locator(s).first().boundingBox();
const noOverlap=(a,b)=>a&&b&&(a.x+a.width<=b.x+1||b.x+b.width<=a.x+1||a.y+a.height<=b.y+1||b.y+b.height<=a.y+1);
(async()=>{
 const n=Date.now()%1000000,b=S.addUser('a66_b'+n),s=S.addUser('a66_s'+n),other=S.addUser('a66_o'+n,{moderator:true});
 S.admin(`insert into public.hochu_owners(user_id) values(${q(other.id)}) on conflict do nothing`);
 const w=S.runAs(b,`insert into public.requests (buyer_id,title,description,category,city,budget) values(${q(b.id)},'Монитор для офиса аудит ${n}','Нужен новый, с гарантией и чеком','Электроника','Екатеринбург',70000) returning id`);
 const catalogWish=S.runAs(b,`insert into public.requests (buyer_id,title,description,category,city,budget) values(${q(b.id)},'Длинное название оборудования для офиса аудит ${n}','Нужно оборудование для работы','Бизнес и оборудование','Екатеринбург',90000) returning id`);
 const terms='Условия предложения:\nСостояние: Новое\nПолучение товара: Самовывоз\nСрок передачи: 2\nГарантия: 12 месяцев\n\nНовый, гарантия год';
 const o=S.runAs(s,`insert into public.offers(request_id,seller_id,price,description) values(${q(w)},${q(s.id)},39990,${q(terms)}) returning id`);
 S.runAs(other,`insert into public.offers(request_id,seller_id,price,description) values(${q(w)},${q(other.id)},41000,${q(terms)}) returning id`);
 S.runAs(s,`insert into public.messages(offer_id,sender_id,body) values(${q(o)},${q(s.id)},'Ответ покупателю')`);
 const note='Длинная заметка покупателю о возвращении из командировки. '.repeat(2).trim();
 const server=await S.serve(port);let browser;
 try{
  browser=await chromium.launch();
  const seller=await S.openBrowser(browser,{origin,startAs:s,desktop:true}),p=await seller.open();
  await p.waitForFunction(()=>!!user);
  await p.evaluate(()=>openSellerCabinetV36());
  await p.locator('[data-action="seller-absence-open"]').click();
  const panel=p.locator('[data-absence-panel]'), input=panel.locator('[name=return_on]');
  await input.waitFor();
  await widths(p,[320,390,768,1280],async(width,t)=>{
   for(const [label,field] of [['#absenceReturnOn','date'],['#absenceNote','note']]){
    const a=await box(p,'label[for="'+label.slice(1)+'"]'),f=await box(p,label);
    assert.ok(a.y+a.height<=f.y+1,`936 ${field} labels overlap at ${width} ${t}`);
    const host=await panel.boundingBox(); assert.ok(f.width>=host.width-4&&f.width<=host.width+1,`936 ${field} width ${f.width}/${host.width}`);
   }
   await shot(p,'936-'+width+'-'+t);
  });
  await input.fill(await input.getAttribute('max'));await panel.locator('[name=note]').fill(note);
  await panel.locator('button[type=submit]').focus();await p.keyboard.press('Enter');
  await panel.getByText('Ответит',{exact:false}).first().waitFor();
  assert.ok(await panel.evaluate(el=>el.contains(document.activeElement)),'936: keyboard focus must stay in form after saving');
  assert.equal(S.rpc(s,'gimmi_seller_absence',{p_action:'get',p_data:{}}).active.note,note);
  console.log('ok 936: labels, width, themes, focus and persisted date');
  await seller.ctx.close();
  const buyer=await S.openBrowser(browser,{origin,startAs:b,desktop:true}),v=await buyer.open();
  await v.waitForFunction(()=>!!user&&offers.length>0);
  await v.evaluate(id=>showRequest(id),w);
  await v.locator('[data-action="room-open"] [data-seller-absence-mark]').filter({hasText:note}).first().waitFor();
  await v.locator('.g-room-seg-b[data-view="cmp"]').click();
  await widths(v,[320,390,1280],async(width,t)=>{
   const marks=v.locator('.g-room-cmp [data-seller-absence-mark]');
   await marks.first().waitFor();
   assert.ok((await marks.allTextContents()).some(s=>s.includes('Ответит')));
   assert.ok(await v.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth+1),`953 overflow ${width} ${t}`);
   if(width===1280){const dateMark=v.locator('.g-room-colb [data-seller-absence-mark]').first();if(await dateMark.count())assert.ok(!(await dateMark.innerText()).includes(note));}
   await shot(v,'953-'+width+'-'+t);
  });
  await v.locator(`[data-action="room-open"][data-offer="${o}"]:visible`).first().click();
  await v.locator('.g-room-foot [data-seller-absence-mark]').waitFor();
  assert.match(await v.locator('.g-room-foot [data-seller-absence-mark]').innerText(),/Ответит/);
  await v.locator('.g-room-slide.is-now .g-room-lead [data-seller-absence-mark]').filter({hasText:note}).waitFor();
  console.log('ok 953: date, long note and comparison geometry');
  await v.evaluate(()=>closeModal());await v.setViewportSize({width:320,height:844});
  await v.evaluate(()=>navigate('inbox'));await v.evaluate(()=>switchInboxV237('offers'));
  const chatRow=v.locator(`#chatList .inbox-row-v158[data-id="${o}"]`);
  await chatRow.waitFor();
  await widths(v,[320,344],async(width,t)=>{
   assert.equal(await chatRow.locator('.inbox-last-row-v164>time').count(),1);
   assert.equal(await chatRow.locator('.inbox-top-v158>time').count(),0);
   await shot(v,'968-inbox-'+width+'-'+t);
  });
  await v.evaluate(id=>openChat(id),o);
  await v.locator('#modal.chat-modal .safe-v143').waitFor();
  await widths(v,[320,344],async(width,t)=>{
   assert.match(await v.locator('#modal.chat-modal .safe-v143').innerText(),/Безопасность/);
   const safetyFits=await v.evaluate(()=>{const safety=document.querySelector('#modal.chat-modal .safe-v143'),link=safety.querySelector('button'),range=document.createRange();range.selectNodeContents(link);const r=range.getBoundingClientRect(),box=safety.getBoundingClientRect(),others=[...safety.parentElement.children].filter(e=>e!==safety&&e.getBoundingClientRect().width>0).map(e=>e.getBoundingClientRect());return r.right<=box.right+1&&others.every(o=>o.left>=r.right-1||o.right<=r.left+1||o.top>=r.bottom-1||o.bottom<=r.top+1);});
   assert.ok(safetyFits,`968 safety link does not overlap adjacent controls ${width} ${t}`);
   assert.ok(await v.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`968 chat wide ${width}`);
   await shot(v,'968-chat-'+width+'-'+t);
  });
  console.log('ok 968: chat safety link and inbox dates');
  await buyer.ctx.close();
  const owner=await S.openBrowser(browser,{origin,startAs:other,desktop:true}),a=await owner.open();
  await a.waitForFunction(()=>!!user);await a.evaluate(()=>refreshAll());await a.waitForFunction(()=>isAdmin&&isOwner);
  await a.evaluate(()=>navigate('admin'));await a.waitForFunction(()=>typeof showControlV156==='function');await a.evaluate(()=>showControlV156('funnel'));
  await a.locator('[data-c156-pick]').waitFor();
  await widths(a,[900,1024,1180,1280,1366,1440,1920],async(width,t)=>{
   const arrow=await box(a,'#pageBackV50'),select=await box(a,'[data-c156-pick]');
   assert.ok(noOverlap(arrow,select),`944 ${width} ${t} ${JSON.stringify({arrow,select})}`);
   await shot(a,'944-'+width+'-'+t);
  });
  console.log('ok 944: CONTROL back arrow and heading independent');
  await a.evaluate(()=>navigate('catalog'));
  await a.locator('#catalogRequests > .wcard-v152').first().waitFor();
  await widths(a,[1180,1280,1366,1440],async(width,t)=>{
   const card=a.locator(`#catalogRequests > .wcard-v152[data-wish-id="${catalogWish}"]`),title=card.locator('h3'),category=card.locator('.wtop-v152 .pill-v152');
   assert.ok((await title.boundingBox()).width>=209,`945 title width at ${width} ${t}: ${(await title.boundingBox()).width}`);
   assert.ok(await category.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`945 category ${width}`);
   await shot(a,'945-'+width+'-'+t);
  });
  console.log('ok 945: title width and category fit');
  await a.evaluate(()=>setCatalogKindV60('crowd'));
  await a.locator('.cstate-v164').waitFor();
  await widths(a,[320,344],async(width,t)=>{
   const [filters,bell]=await Promise.all([box(a,'.cstate-v164>div'),box(a,'.cstate-v164>button')]);
   assert.ok(noOverlap(filters,bell),`968 filters overlap ${width} ${t}`);await shot(a,'968-crowd-'+width+'-'+t);
  });
  await a.evaluate(()=>openNotificationsV36());await a.locator('#noticePanelV36').waitFor();
  await widths(a,[320,344],async(width,t)=>{
   const title=a.locator('#modal .modalhead h2');
   assert.ok(await title.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().height<=32),`968 title ${width} ${t}`);
   await shot(a,'968-notice-'+width+'-'+t);
  });
  console.log('ok 968: crowd filters and notification title');
  assert.deepEqual(owner.pageErrors,[]);
  await owner.ctx.close();
  const d=await browser.newPage({bypassCSP:true});
  const files=['docs','advertising','claims','consent','licenses','paid','partners','posting-rules','privacy','prohibited','publicity','recommendations','rules','terms'];
  for(const name of files){
   await d.goto(origin+name+'.html');assert.equal(await d.locator('main').count(),1,`970 ${name}`);
   assert.ok(await d.locator('main h1').count()===1,`970 ${name} heading`);
   if(process.env.AXE_CORE){await d.addScriptTag({path:process.env.AXE_CORE});const result=await d.evaluate(()=>axe.run({runOnly:{type:'rule',values:['landmark-one-main','region']}}));assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],name);}
  }
  console.log('ok 970: one main landmark on all 14 document pages'+(process.env.AXE_CORE?', axe rules checked':''));
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
