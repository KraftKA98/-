// П. 932. Кнопки кабинета продавца и выбора предложения на изолированном стенде.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const S=require('./stand.cjs'),{q}=S;
const port=Number(process.env.STAND_PORT||9234),origin='http://localhost:'+port+'/';
(async()=>{
 const server=await S.serve(port), browser=await chromium.launch();
 try {
  const n=Date.now()%1000000,b=S.addUser('ab_b'+n),s=S.addUser('ab_s'+n);
  const w=S.runAs(b,`insert into public.requests (buyer_id,title,description,category,city,budget) values(${q(b.id)},'Монитор для офиса','Нужен новый, с гарантией и чеком','Электроника','Екатеринбург',70000) returning id`);
  const terms='Условия предложения:\nСостояние: Новое\nПолучение товара: Самовывоз\nСрок передачи: 2\nГарантия: 12 месяцев\n\nНовый, гарантия год';
  const o=S.runAs(s,`insert into public.offers(request_id,seller_id,price,description) values(${q(w)},${q(s.id)},39990,${q(terms)}) returning id`);
  const seller=await S.openBrowser(browser,{origin,startAs:s}), page=await seller.open();
  await page.waitForFunction(()=>!!user);
  await page.evaluate(()=>openSellerCabinetV36());
  await page.locator('[data-action="seller-absence-open"]').click();
  const panel=page.locator('[data-absence-panel]'), input=panel.locator('[name=return_on]');
  await input.fill(await input.getAttribute('max')); await panel.locator('[name=note]').fill('Буду в поездке');
  await panel.locator('button[type=submit]').click();
  await panel.locator('text=Ответит').waitFor();
  assert.equal(S.rpc(s,'gimmi_seller_absence',{p_action:'get',p_data:{}}).active.note,'Буду в поездке');
  console.log('ok  932: продавец задал отсутствие в кабинете');
  const buyer=await S.openBrowser(browser,{origin,startAs:b}), p=await buyer.open();
  await p.waitForFunction(()=>!!user&&offers.length>0);
  await p.evaluate(id=>showRequest(id),w);
  await p.locator('[data-action="room-open"] [data-seller-absence-mark]').filter({hasText:'Буду в поездке'}).first().waitFor();
  await p.locator(`[data-action="room-open"][data-offer="${o}"]`).click();
  await p.locator(`[data-action="room-select"][data-offer="${o}"]`).click();
  await p.locator('[data-absence-wait]').waitFor();
  await p.locator('[data-select-confirm-v122]').click();
  assert.match(await p.locator('[data-summary-error-v122]').innerText(),/готов подождать/);
  assert.equal(S.admin(`select count(*) from public.deals where request_id=${q(w)}`),'0');
  // Сервер также не выбирает без подтверждения, даже если этот запрос минует интерфейс.
  const actual=S.rpc(b,'gimi_selection_v122',{p_action:'terms',p_data:{offer_id:o}});
  const denied=S.rpc(b,'gimi_selection_v122',{p_action:'select',p_data:{offer_id:o,expected:actual.version}});
  assert.equal(denied.ok,false);assert.equal(S.admin(`select count(*) from public.deals where request_id=${q(w)}`),'0');
  console.log('ok  932: подпись покупателю и явное подтверждение ожидания, обход UI невозможен');
  await buyer.ctx.close();
  await panel.locator('[data-action="seller-absence-end"]').click();
  await panel.getByText('Меня не будет до этой даты').waitFor();
  assert.equal(S.rpc(s,'gimmi_seller_absence',{p_action:'get',p_data:{}}).active,null);
  assert.equal(S.admin(`select count(*) from public.notifications where recipient_id=${q(s.id)} and title='Пока тебя не было'`),'0');
  console.log('ok  932: возврат без пустой сводки');
  assert.deepEqual(seller.pageErrors,[]);
  await seller.ctx.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
