// 971, 976, 978: только синтетический локальный стенд, без входа на опубликованный сайт.
const {chromium}=require('playwright'), S=require('./stand.cjs'), {admin,q}=S;
const port=Number(process.env.PORT||8796), origin='http://localhost:'+port+'/';
(async()=>{
 const n=Date.now(), b=S.addUser('wish971b'+n), se=S.addUser('wish971s'+n), prefix='Контроль'+n;
 admin(`set session_replication_role=replica;
 insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at,created_at)
 values(${q(b.id)},${q(prefix+' компания')},'Кофемашина','Екатеринбург','Электроника',90000,'open',now()+interval '20 days',now()-interval '9 days');
 insert into public.offers(request_id,seller_id,price,description) select id,${q(se.id)},85000,'Предложение' from public.requests where buyer_id=${q(b.id)};
 insert into gimi_v145_private.corp_requests(request_id,buyer_id,quantity,budget_mode,need_by,company_name,hide_company,inn,contact_name)
 select id,${q(b.id)},2,'total',current_date+10,'Скрытое название',true,'1234567890','Ответственный' from public.requests where buyer_id=${q(b.id)};
 insert into public.requests(buyer_id,title,description,city,category,budget,status,expires_at)
 select ${q(b.id)},${q(prefix+' люди ')}||g,'Товар','Екатеринбург','Электроника',65000,'open',now()+interval '20 days' from generate_series(1,61) g;
 set session_replication_role=origin`);
 const rid=admin(`select id from public.requests where title=${q(prefix+' компания')}`);
 S.runAs(b,`select public.hochu_request_edit_v240(${q(rid)},(select revision from public.requests where id=${q(rid)}),${q(prefix+' компания')},'Кофемашина','Электроника','Екатеринбург',70000,'{}')`);
 admin(`select gimmi_outbox.run(${q(JSON.stringify({t:'requests',op:'CHANGED',id:rid}))}::jsonb)`);
 const server=await S.serve(port), browser=await chromium.launch();
 let failed=0;const check=(name,ok)=>{console.log((ok?'ok ':'FAIL ')+name);if(!ok)failed++;};
 try {
   // Реальный экран предложения продавца.
   const st=await S.openBrowser(browser,{origin,startAs:se}),p=await st.open();
   await p.waitForFunction(()=>typeof user!=='undefined'&&user&&window.gimiStatesV121?.loaded());
   await p.evaluate(id=>showRequest(id),rid);
   await p.waitForSelector('[data-wish-changed]');
   check('971: над предложением видна перемена бюджета и кнопка изменения',(await p.locator('[data-wish-changed]').innerText()).includes('бюджет')&&await p.locator('[data-wish-changed] [data-action=offer-edit]').count()===1);
   await st.ctx.close();
   for(const width of [390,1280]){
     const g=await S.openBrowser(browser,{origin,context:{viewport:{width,height:844},isMobile:width===390,hasTouch:width===390}}),page=await g.open();
     await page.evaluate(term=>{navigate('catalog');catalogFilterV2321.query=term;renderCatalog();},prefix);
     await page.waitForFunction(()=>remoteResultsV138('catalog')?.total===62);
     await page.evaluate(()=>openCatalogFiltersV2321());
     await page.locator('[data-corp-filter-v145=corp]:visible').click();
     await page.waitForFunction(()=>remoteResultsV138('catalog')?.total===1);
     check('976: старый заказ найден, '+width,await page.locator('#catalogRequests [data-wish-id="'+rid+'"]').count()===1);
     await page.locator('[data-corp-filter-v145=private]:visible').click();
     await page.waitForFunction(()=>remoteResultsV138('catalog')?.total===61);
     check('976: частные лица, '+width,await page.locator('#catalogRequests [data-wish-id="'+rid+'"]').count()===0);
     await g.ctx.close();
   }
   const form=await S.openBrowser(browser,{origin,startAs:b}),page=await form.open();
   await page.evaluate(()=>openRequestEditor(null,{title:'Нужен товар',category:'Телефоны и аксессуары',city:'Екатеринбург',budget:5000}));
   const checked=await page.evaluate(()=>{
     const f=document.querySelector('#modal form'), results=[];
     showWizardStepV59(f,2);
     const city=f.elements.city.value,budget=f.elements.budget.value;
     for(const [,group,children] of categoryTree){
       const category=children[0]||group;
       // Категория меняется в той же форме: вызываем общий обработчик полей, не переписываем значения.
       f.elements.category.value=category;refreshRequestBudget(f);
       const policy=window.gimmiWishQuestions(category);
       const keys=[...f.querySelectorAll('input[name=alt_v117]')].filter(e=>!e.closest('label').hidden).map(e=>e.value);
       const timing=f.elements.purchase_timing?.closest('label')?.querySelector('.fieldlabel')?.textContent;
       results.push(keys.every(k=>policy.keys.includes(k))&&keys.length===policy.keys.length&&timing===policy.timing&&f.querySelector('[data-trade-new]')?.hidden===!policy.trade);
     }
     return {results,keep:city===f.elements.city.value&&budget===f.elements.budget.value};
   });
   check('978: вопросы, сроки и зачёт соответствуют разделам; город и бюджет сохранены',checked.keep&&checked.results.length>=23&&checked.results.every(Boolean));
   await form.ctx.close();
 }catch(e){failed++;console.log('FAIL '+String(e.stack||e));}
 finally{await browser.close();server.close();}
 process.exit(failed?1:0);
})();
