// Isolated synthetic users: seller withdrawal, buyer status/selection, seller restoration by UI.
const S=require('./stand.cjs'), pw=require('playwright'), assert=require('node:assert/strict');
(async()=>{
 const port=Number(process.env.STAND_PORT||18791), origin='http://localhost:'+port+'/', server=await S.serve(port);
 const buyer=S.addUser('w54buyer'),seller=S.addUser('w54seller');
 const q=S.q, calm=()=>S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
 calm();const w=S.runAs(buyer,`insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Холодильник 54','Новый','Электроника','Екатеринбург',10000) returning id`);
 calm();const o=S.runAs(seller,`insert into public.offers (request_id,seller_id,price,description) values (${q(w)},${q(seller.id)},9500,'Новый') returning id`);
 const browser=await pw.chromium.launch(), viewport={width:390,height:844};
 const start=async who=>{const st=await S.openBrowser(browser,{origin,startAs:who,context:{viewport}});const page=await st.open('');return{st,page};};
 const state=async p=>{await p.evaluate(w=>showRequest(w),w);await p.waitForSelector('#modal aside.next-step-v58');await S.settle(p,3000);return p.locator('#modal aside.next-step-v58').innerText();};
 try {
  const b=await start(buyer);assert.match(await state(b.page),/Выбери предложение/);
  calm();S.runAs(seller,`select public.gimmi_offer_withdraw(${q(o)},'sold')`);
  await b.st.ctx.close();
  const after=await start(buyer);assert.match(await state(after.page),/Ждём новых предложений/);
  assert.match(await after.page.locator('#modal aside.next-step-v58').innerText(),/Продавец снял/);
  assert.equal(await after.page.locator('#modal aside.next-step-v58 [data-state-action-v121^="call-sellers:"]').count(),1);
  assert.equal(await after.page.locator('#modal .wown-v164').count(),0);
  await after.page.locator('#modal aside.next-step-v58 [data-state-action-v121^="call-sellers:"]').click();
  await S.settle(after.page,2000);
  assert.equal(S.admin(`select called_at is not null from gimmi_v156_private.nudges where request_id=${q(w)}`),'t');
  await after.page.evaluate(o=>openChat(o),o);await after.page.waitForSelector('#modal .chat-deal-actions');
  await S.settle(after.page,2000);
  assert.match(await after.page.locator('#modal .chat-deal-actions').innerText(),/Предложение снято/);
  assert.equal(await after.page.locator('#modal .chat-deal-actions [data-on-click^="selectOfferFromChat("]').count(),0);
  await after.st.ctx.close();
  const s=await start(seller);assert.match(await state(s.page),/Ты снял предложение/);
  const restore=s.page.getByRole('button',{name:'Вернуть предложение',exact:true}).and(s.page.locator(':visible')).first();
  await restore.click();await s.page.waitForFunction(()=>!document.querySelector('#overlay.show #modal aside.next-step-v58')?.innerText.includes('Ты снял предложение'));
  assert.equal(S.admin(`select answer from gimmi_market.price_asks where offer_id=${q(o)}`),'t');
  await s.st.ctx.close();
  console.log('withdraw Final54 browser: OK');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(err=>{console.error(err);process.exitCode=1});
