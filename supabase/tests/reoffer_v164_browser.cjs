// 933: реальный путь от уведомления продавцу до обычной формы и независимых копий фотографий.
const S=require('./stand.cjs'),pw=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const n=Date.now()%1e8,owner=S.addUser('rf_owner'+n),seller=S.addUser('rf_seller'+n),winner=S.addUser('rf_winner'+n),buyer=S.addUser('rf_buyer'+n),q=S.q;
 const port=Number(process.env.PORT||8985),origin='http://localhost:'+port+'/',server=await S.serve(port);
 const addWish=who=>S.admin("set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,status,expires_at) values ("+q(who.id)+",'Чайник тест 933','Нужен чайник','Электроника','Екатеринбург',1500,'open',now()+interval '20 days') returning id").trim();
 const originWish=addWish(owner),target=addWish(buyer);
 const description='Условия предложения:\nСостояние товара: Б/у\nПолучение товара: Самовывоз\nЕдиница цены: за штуку\nЦена за единицу, ₽: 900\nКоличество единиц: 1\n\nЧайник в хорошем состоянии';
 const insertOffer=(who,text,price)=>S.admin("set session_replication_role=replica; insert into public.offers(request_id,seller_id,price,description) values ("+q(originWish)+","+q(who.id)+","+price+","+q(text)+") returning id").trim();
 const source=insertOffer(seller,description,900),chosen=insertOffer(winner,'Новый чайник',1200);
 const oldPaths=['one.png','two.png'].map(f=>seller.id+'/'+source+'/'+f);
 S.admin("set session_replication_role=replica; insert into public.deals(request_id,offer_id,buyer_id,seller_id,status) values ("+q(originWish)+","+q(chosen)+","+q(owner.id)+","+q(winner.id)+",'selected'); insert into public.notifications(recipient_id,request_id,offer_id,title,body) values ("+q(seller.id)+","+q(originWish)+","+q(source)+",'Покупатель выбрал другое предложение','Вещь ещё есть?'); insert into public.offer_images(offer_id,path) values "+oldPaths.map(p=>'('+q(source)+','+q(p)+')').join(',')+"; insert into storage.objects(bucket_id,name,owner) values "+oldPaths.map(p=>"('hochu-offer-images',"+q(p)+','+q(seller.id)+')').join(','));
 const browser=await pw.chromium.launch();
 try {
  const st=await S.openBrowser(browser,{origin,startAs:seller,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}),page=await st.open();
  await page.waitForFunction(()=>typeof user!=='undefined'&&!!user&&typeof window.gimmiOffers==='object'&&requests.length>0);
  await page.evaluate(()=>openNotificationsV36());
  await page.locator('#noticePanelV36 [data-action="offer-reuse"][data-offer="'+source+'"]').click({timeout:20000});
  await page.locator('[data-action="offer-reuse-sold"]').click();
  await page.locator('.undo-v57 button', {hasText:'Вернуть'}).click();
  await page.waitForFunction(()=>!document.querySelector('.undo-v57'));
  assert.equal(S.admin("select state from gimmi_reoffer.stock where source="+q(source)),'available');
  await page.evaluate(()=>openNotificationsV36());
  await page.locator('#noticePanelV36 [data-action="offer-reuse"][data-offer="'+source+'"]').click({timeout:20000});
  console.log('965: Уже продал → Вернуть, исходная вещь снова доступна — PASS');
  await page.locator('[data-action="offer-reuse-find"]').click();
  await page.locator('[data-action="offer-reuse-draft"][data-target="'+target+'"]').click();
  const form=page.locator('#modal form[data-recover="offer-'+target+'"]');
  await form.waitFor();
  await page.waitForFunction(id=>document.querySelector('#modal form')?.dataset.reofferSource===id,source);
  const fields=await form.evaluate(f=>({price:f.elements.price.value,body:f.elements.description.value,condition:f.elements.offer_condition.value,delivery:f.elements.offer_delivery.value,photos:f.offerMediaV54?.files.length||0}));
  assert.deepEqual(fields,{price:'900',body:'Чайник в хорошем состоянии',condition:'Б/у',delivery:'Самовывоз',photos:2});
  assert.equal(S.admin("select count(*) from public.offers where request_id="+q(target)+" and seller_id="+q(seller.id)), '0','форма не отправляет сама');
  await form.locator('[type=submit]').last().click();
  await page.waitForFunction(()=>mode==='inbox'&&!document.querySelector('.overlay.show'),null,{timeout:30000});
  const newId=S.admin("select id from public.offers where request_id="+q(target)+" and seller_id="+q(seller.id));
  const deadline=Date.now()+20000;let paths=[];
  do {paths=S.admin("select path from public.offer_images where offer_id="+q(newId)+" order by path").split('\n').filter(Boolean);if(paths.length===2)break;await new Promise(r=>setTimeout(r,200));}while(Date.now()<deadline);
  assert.equal(paths.length,2);
  assert.ok(paths.every(p=>p.startsWith(seller.id+'/'+newId+'/')&&!oldPaths.includes(p)));
  assert.equal(S.admin("select count(*) from public.offer_images where offer_id="+q(source)),'2');
  assert.equal(st.pageErrors.length,0,String(st.pageErrors));
  console.log('933: обычная форма, цена и условия, две независимые копии фото, без автоматической отправки — PASS');
  await st.ctx.close();
  // 881: форма получает признак с сервера до отзыва, а не угадывает по статусу.
  const dv=[];
  for(const late of [false,true]){
   const wish=addWish(owner);
   const oo=S.admin("set session_replication_role=replica; insert into public.offers(request_id,seller_id,price,description) values ("+q(wish)+","+q(seller.id)+",850,'Чайник') returning id").trim();
   const deal=S.admin("set session_replication_role=replica; update auth.users set created_at=now()-interval '90 days' where id="+q(owner.id)+"; insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,selected_at) values ("+q(wish)+","+q(oo)+","+q(owner.id)+","+q(seller.id)+",'cancelled',now()-interval '5 days') returning id").trim();
   S.admin("set session_replication_role=replica; insert into hochu_workspace_private.flow(deal_id,stage) values ("+q(deal)+",'cancelled') on conflict do nothing; "+(late?"insert into hochu_workspace_private.events(deal_id,actor_id,stage,created_at) values ("+q(deal)+","+q(seller.id)+",'shipped',now()-interval '2 days'); ":"")+"insert into hochu_workspace_private.events(deal_id,actor_id,stage,created_at) values ("+q(deal)+","+q(seller.id)+",'cancelled',now()-interval '1 day')");
   dv.push(deal);
  }
  const customer=await S.openBrowser(browser,{origin,startAs:owner,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}),page2=await customer.open();
  await page2.waitForFunction(ids=>typeof deals!=='undefined'&&ids.every(id=>deals.some(d=>d.id===id)),dv);
  for(const [index,deal] of dv.entries()){
   await page2.evaluate(deal=>{closeModal();openReview(deal)},deal);
   const word=index?'войдёт в среднюю':'не меняет';
   await page2.waitForFunction(word=>document.querySelector('[data-review-impact]')?.textContent.includes(word),word,{timeout:15000});
  }
  assert.equal(customer.pageErrors.length,0,String(customer.pageErrors));await customer.ctx.close();
  console.log('881: ранняя и поздняя отмена — разные верные подписи PASS');

 }finally{await browser.close();server.close?.()}
})().catch(e=>{console.error(e);process.exit(1)});
