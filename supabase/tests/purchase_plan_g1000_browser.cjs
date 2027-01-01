// П. 1000: реальные нажатия в «Моих делах», личный план, обычная форма желания. Только локальный стенд.
const S = require('./stand.cjs'), { chromium } = require('playwright');
const { admin, q } = S, assert = require('node:assert/strict');
const port = Number(process.env.PORT || 8794), origin = 'http://localhost:' + port + '/';
const shot = process.argv[2] || '';
const root = '#overlay.show [data-purchase-plan]';
const open = async page => {
  await page.evaluate(() => { navigate('activity'); setActivityV34('requests'); });
  await page.waitForSelector('[data-action="purchase-plan-open"]', { state: 'attached' });
  if (!(await page.locator('#activityPlanV164').isVisible())) await page.click('#activityMoreV164 > summary'); // UX-009: на телефоне — в меню «⋯»
  await page.click('#activity [data-action="purchase-plan-open"]');
  await page.waitForSelector(root + ' [data-action="purchase-plan-new"]');
};
const details = async page => {
  await open(page);
  await page.click(root + ' [data-action="purchase-plan-detail"]');
  await page.waitForSelector(root + ' [data-action="purchase-plan-add-new"]');
};
(async () => {
  const b = S.addUser('planbuyer'), seller = S.addUser('planseller');
  admin(`update gimmi_v156_private.flags set enabled=true where key='purchase_plan'; set session_replication_role=replica;
    insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at)
    values(${q(b.id)},'Стол','Стол','Казань','Мебель',50000,'open',now()+interval '10 days'),
      (${q(b.id)},'Стул','Стул','Казань','Мебель',40000,'open',now()+interval '10 days'),
      (${q(seller.id)},'Чужая вещь','Тест','Казань','Мебель',1000,'open',now()+interval '10 days');
    insert into public.offers(request_id,seller_id,price,description,valid_until)
      select id,${q(seller.id)},32000,E'Условия предложения:\\nЕдиница цены: за штуку\\nЦена за единицу, ₽: 32000\\nКоличество единиц: 1',now()+interval '1 day'
      from public.requests where buyer_id=${q(b.id)} and title='Стул';
    insert into public.deals(request_id,offer_id,buyer_id,seller_id,status,offer_price)
      select request_id,id,${q(b.id)},seller_id,'selected',48000 from public.offers where seller_id=${q(seller.id)};
    set session_replication_role=origin;`);
  const server = await S.serve(port), browser = await chromium.launch();
  try {
    let st = await S.openBrowser(browser,{origin,startAs:b,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}});
    let page = await st.open();
    await page.waitForFunction(()=>user && refreshV164.own());
    assert.equal(await page.evaluate(()=>!!window.gimmiPurchasePlan), false, 'не загружается до открытия');
    await open(page);
    await page.click(root+' [data-action="purchase-plan-new"]');
    await page.waitForSelector(root+' [name=wish]');
    assert.equal(await page.locator(root+' [name=wish]').count(),2);
    assert(!((await page.locator(root).innerText()).includes('Чужая вещь')));
    await page.fill(root+' [name=title]','Кабинет <личный>');
    await page.fill(root+' [name=budget]','120000');
    for (const wish of await page.locator(root+' [name=wish]').all()) await wish.check();
    await page.click(root+' [type=submit]');
    await page.waitForSelector(root+' [data-action="purchase-plan-add-new"]');
    assert.match(await page.locator(root).innerText(),/Выбрано на 48\s000 ₽ из 120\s000 ₽/);
    assert.match(await page.locator(root).innerText(),/Кабинет <личный>/);
    assert.equal(await page.locator(root+' [data-action="purchase-plan-wish"]').count(),2);
    assert(await page.evaluate(sel=>{const e=document.querySelector(sel); return e.scrollWidth<=e.clientWidth+1;},root));
    if(shot) await page.screenshot({path:shot+'/plan-390.png',fullPage:true});
    await page.click(root+' [data-action="purchase-plan-list"]');
    await page.waitForSelector(root+' [data-action="purchase-plan-detail"]');
    await page.click(root+' [data-action="purchase-plan-detail"]');
    await page.waitForSelector(root+' [data-action="purchase-plan-add-new"]');
    console.log('ok  создание, приватный список, возврат к планам и точная сумма на телефоне 390');
    // Редактирование плана: предзаполненные поля, отмена не пишет, сохранение не меняет сделки.
    await page.click(root+' [data-action="purchase-plan-edit"]');
    await page.waitForSelector(root+' [data-action-submit="purchase-plan-update"]');
    assert.equal(await page.locator(root+' [name=title]').inputValue(),'Кабинет <личный>');
    assert.equal(Number(await page.locator(root+' [name=budget]').inputValue()),120000);
    await page.fill(root+' [name=title]','Не сохранять');
    await page.click(root+' [data-action="purchase-plan-cancel-edit"]');
    await page.waitForSelector(root+' [data-action="purchase-plan-edit"]');
    assert.match(await page.locator(root).innerText(),/Кабинет <личный>/);
    await page.click(root+' [data-action="purchase-plan-edit"]');
    await page.fill(root+' [name=title]','Кабинет <новый>');
    await page.fill(root+' [name=budget]','130000');
    await page.click(root+' [type=submit]');
    await page.waitForSelector(root+' [data-action="purchase-plan-add-new"]');
    assert.match(await page.locator(root).innerText(),/Кабинет <новый>/);
    assert.match(await page.locator(root).innerText(),/Выбрано на 48\s000 ₽ из 130\s000 ₽/);
    assert.equal(await page.locator(root+' [data-action="purchase-plan-wish"]').count(),2);
    console.log('ok N11: редактирование и отмена на мобильном, сохранение состава и суммы сделок');

    // Обычная форма, префилл города, нет plan_id поля. Закрытие формы ничего не меняет.
    const pid=admin(`select id from gimmi_purchaseplans.plans where owner_id=${q(b.id)}`);
    await page.click(root+' [data-action="purchase-plan-add-new"]');
    await page.waitForSelector('#modal form [name=city]',{state:'attached'});
    assert.equal(await page.locator('#modal form [name=city]').inputValue(),'Казань');
    assert.equal(await page.locator('#modal form [name=plan_id]').count(),0);
    await page.evaluate(()=>closeModal());
    assert.equal(admin(`select count(*) from gimmi_purchaseplans.items where plan_id=${q(pid)}`),'2');
    await details(page);
    await page.click(root+' [data-action="purchase-plan-add-new"]');
    await page.waitForSelector('#modal form [name=city]',{state:'attached'});
    // Заполняем настоящую форму (обычная публикация, не прямой INSERT в браузере).
    const linked=page.waitForResponse(r=>r.url().includes('/rpc/gimmi_purchase_plan') && r.request().postDataJSON().p_action==='add',{timeout:15000});
    await page.evaluate(()=>{
      const f=document.querySelector('#modal form');
      f.elements.title.value='Новая лампа для кабинета';
      const cat=categoryTree.find(x=>x[1]==='Мебель');
      const parent=f.elements.categoryParent;
      parent.value=cat[1]; parent.dispatchEvent(new Event('change',{bubbles:true}));
      if(f.elements.category) f.elements.category.value=cat[2][0]||cat[1];
      refreshRequestBudget(f);
      f.elements.budget.value='15000'; f.elements.city.value='Казань';
      if(f.elements.description) f.elements.description.value='Лампа обычная';
      void submitRequestEditor({preventDefault(){},target:f});
    });
    await page.waitForSelector('#wishPublishConfirmV42');
    await page.click('#wishPublishConfirmV42');
    await page.waitForFunction(()=>document.querySelector('#modal')?.textContent.includes('Новая лампа для кабинета') && !document.querySelector('#modal form [name=title]'));
    // RPC привязки выполняется после подтверждённой сервером публикации.
    const linkedResponse=await linked;
    assert(linkedResponse.ok(),'сервер подтвердил привязку');
    assert.equal(admin(`select count(*) from gimmi_purchaseplans.items where plan_id=${q(pid)}`),'3');
    assert.equal(admin(`select count(*) from public.requests where title='Новая лампа для кабинета' and buyer_id=${q(b.id)}`),'1');
    console.log('ok  префилл города, отмена не меняет план, опубликованное желание привязано');
    await page.evaluate(()=>closeModal());
    await st.ctx.close();

    // На всех размерах план открывается без горизонтальной прокрутки; серверное состояние после повторного входа.
    for(const width of [320,430,768,1024,1280,1440,1920]){
      st=await S.openBrowser(browser,{origin,startAs:b,context:{viewport:{width,height:844},isMobile:width<600,hasTouch:width<600}});
      page=await st.open();
      await page.waitForFunction(()=>user && refreshV164.own());
      await details(page);
      assert.equal(await page.locator(root+' [data-action="purchase-plan-wish"]').count(),3);
      assert(await page.evaluate(sel=>{const e=document.querySelector(sel);return e.scrollWidth<=e.clientWidth+1;},root),String(width));
      if(shot && width===320) await page.screenshot({path:shot+'/plan-320.png',fullPage:true});
      if(shot && width===1280) await page.screenshot({path:shot+'/plan-1280.png',fullPage:true});
      assert.deepEqual(st.pageErrors,[]);
      if(width!==1920) await st.ctx.close();
    }
    await page.click(root+' [data-action="purchase-plan-delete"]');
    await page.waitForSelector('dialog.g-ask[open]');
    await page.click('dialog.g-ask[open] [value=ok]');
    await page.waitForSelector(root+' [data-action="purchase-plan-new"]');
    assert.equal(admin(`select count(*) from gimmi_purchaseplans.plans where id=${q(pid)}`),'0');
    assert.equal(admin(`select count(*) from public.requests where buyer_id=${q(b.id)}`),'3');
    await st.ctx.close();
    console.log('ok  320–1920, не удалены желания при удалении плана');

    // N03: между запросами страниц другое окно забирает показанное желание,
    // но отмеченные поля в первом окне остаются, а последнее свободное желание не пропадает.
    const pager = S.addUser('plan-pager'), otherPlan = admin('select gen_random_uuid()');
    admin(`set session_replication_role=replica;
      insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at,created_at)
      select ${q(pager.id)},'Выбор '||g,'Тест','Казань','Мебель',1000,'open',now()+interval '10 days',now()
      from generate_series(1,61) g;
      set session_replication_role=origin;`);
    const lastId=admin(`select id from public.requests where buyer_id=${q(pager.id)} order by created_at asc,id desc limit 1`);
    st=await S.openBrowser(browser,{origin,startAs:pager,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}});
    page=await st.open();
    await page.waitForFunction(()=>user && refreshV164.own());
    await open(page);
    await page.click(root+' [data-action="purchase-plan-new"]');
    await page.waitForSelector(root+' [name=wish]');
    assert.equal(await page.locator(root+' [name=wish]').count(),60);
    const firstId=await page.locator(root+' [name=wish]').first().inputValue();
    const checkedId=await page.locator(root+' [name=wish]').nth(1).inputValue();
    await page.locator(root+' [name=wish]').nth(1).check();
    S.runAs(pager,`select public.gimmi_purchase_plan('create',jsonb_build_object('plan_id',${q(otherPlan)},'title','Другой план','budget','1000','items',jsonb_build_array(${q(firstId)})))`,{path:'/rpc/gimmi_purchase_plan',method:'POST'});
    await page.click(root+' [data-action="purchase-plan-more"]');
    await page.waitForSelector(root+' [name=wish][value="'+lastId+'"]');
    assert.equal(await page.locator(root+' [name=wish]').count(),61);
    assert(await page.locator(root+' [name=wish][value="'+checkedId+'"]').isChecked());
    assert(!(await page.locator(root+' [data-action="purchase-plan-more"]').isVisible()));
    await page.locator(root+' [name=wish][value="'+lastId+'"]').check();
    await page.fill(root+' [name=title]','План после перехода');
    await page.fill(root+' [name=budget]','2000');
    await page.click(root+' [type=submit]');
    await page.waitForSelector(root+' [data-action="purchase-plan-add-new"]');
    assert.equal(await page.locator(root+' [data-action="purchase-plan-wish"]').count(),2);
    assert.deepEqual(st.pageErrors,[]);
    await st.ctx.close();
    console.log('ok N03: отметки сохранены при подгрузке, конкурентное изменение не скрывает последнее желание, сохранение работает');

    // Гость и выключенный флаг: входа в планы нет.
    admin("update gimmi_v156_private.flags set enabled=false where key='purchase_plan'");
    for(const actor of [undefined,seller]){
      st=await S.openBrowser(browser,{origin,startAs:actor});
      page=await st.open();
      if(actor) await page.waitForFunction(()=>user && refreshV164.own());
      await page.evaluate(()=>{navigate('activity');setActivityV34('requests');});
      await S.settle(page,200);
      assert.equal(await page.locator('#activity [data-action="purchase-plan-open"]').count(),0);
      assert.equal(await page.evaluate(()=>!!window.gimmiPurchasePlan),false);
      await st.ctx.close();
    }
    console.log('ok  гость и выключенная функция не загружают планы');
  } finally { await browser.close(); server.close(); }
})().catch(e=>{console.error(e);process.exit(1);});
