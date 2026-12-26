// Only the local Postgres stand, same signed CDN bytes via optional STAND_SUPABASE_JS.
const S=require('./stand.cjs'), pw=require('playwright'), assert=require('node:assert/strict');
(async()=>{
 const port=Number(process.env.STAND_PORT||8956), origin='http://localhost:'+port+'/', server=await S.serve(port);
 const u=S.addUser('u153'), b=S.addUser('buyer153');
 S.admin(`set session_replication_role=replica;insert into public.requests (buyer_id,title,description,category,city,budget,created_at,expires_at,status) values ('${b.id}','Самокат для города','Срок покупки: Сегодня\nДата выбора срока: 2000-01-01','Спорт и отдых','Екатеринбург',35000,now()-interval '2 days',now()+interval '30 days','open');set session_replication_role=origin`);
 let wished=false; // желание одно на все браузеры: пользователь у них общий
 try{for(const kind of (process.env.KINDS||'chromium,webkit,firefox').split(',')){
  const browser=await pw[kind].launch();
  try{
   const st=await S.openBrowser(browser,{origin,startAs:u,context:{permissions:[],isMobile:kind!=="firefox",hasTouch:kind!=="firefox",viewport:{width:390,height:844}}});
   const p=await st.open();
   await p.waitForFunction(()=>!!user);await p.evaluate(()=>refreshAll());
   /* 164.3.14 (п. 039): статус на карточке видит продавец — на стенде включаем вид магазина */
   await p.evaluate(()=>{profile.seller_type='business'});
   await p.evaluate(()=>navigate('catalog'));
   await p.waitForFunction(()=>document.querySelector('#catalogRequests .wchance-v152 summary b')?.textContent==='Уточнить срок');
   assert.match(await p.textContent('#catalogRequests .wchance-v152 summary b'),/Уточнить срок/);
   assert.ok(await p.evaluate(()=>suggestionsV58('самокат').every(v=>typeof v.value==='string' && !v.value.includes('[object'))));
   for (const width of [320,360,375,390,393,412,430,768,1024,1366,1440,1920]){
    await p.setViewportSize({width,height:width>760?960:844});
    await p.waitForTimeout(100);
    const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    console.log(kind,width,overflow);
    assert.ok(overflow<=1);
   }
   await p.setViewportSize({width:390,height:844});
   await p.evaluate(()=>openCatalogFiltersV2321());
   await p.keyboard.press('Shift+Tab');
   assert.ok(await p.evaluate(()=>$('catalogFilterOverlayV2321').contains(document.activeElement)));
   await p.keyboard.press('Escape');
   // 164.3.106: вид «плиткой по две» — на всех ширинах без горизонтальной прокрутки
   await p.click('#catalogViewV163 [data-look=grid]');
   await p.waitForFunction(()=>!document.querySelector('#catalogRequests>.wcard-v152')&&document.querySelector('#catalogRequests>.wish-card'));
   for (const width of [320,390,768,1440]){
    await p.setViewportSize({width,height:844});
    await p.waitForTimeout(100);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1,'плитка '+width);
   }
   await p.setViewportSize({width:390,height:844});
   await p.click('#catalogViewV163 [data-look=list]');
   // 164.3.77 (п. 007): достижения появляются после первого своего желания, предложения или сделки.
   if(!wished){
   assert.equal(await p.locator('summary').filter({hasText:'Мои достижения'}).count(),0);
   S.runAs(u,`insert into public.requests (buyer_id,title,description,category,city,budget) values ('${u.id}','Рюкзак для поездок','Нужен новый, с гарантией','Другое','Екатеринбург',7000)`);
   wished=true;}
   await p.evaluate(()=>refreshAll());
   await p.evaluate(()=>navigate('profile'));
   await p.locator('summary').filter({hasText:'Мои достижения'}).first().click();
   await p.waitForSelector('.achievement153');
   assert.equal(await p.locator('.achievement153').count(),12);
   await p.evaluate(()=>openRequestEditor(null,{corpV145:true}));
   await p.waitForFunction(()=>window.lots153&&document.querySelector('[name=corp_lines153]'));
   const result=await p.evaluate(()=>{
     const form=document.querySelector('[name=corp_lines153]').form,e=form.elements;
     e.corp_mode.value='unit';e.corp_vat.value='with';
     const f=gimmiDrafts.fields(form);
     e.corp_lines153.value='Блокнот;2;150;шт\nРучка;3;50;шт';lots153.sync(form);
     e.corp_freight153.value=50;e.corp_tax153.value=20;lots153.sync(form);
     const preview=form.querySelector('[data-preview153]').textContent;
     if(!preview.includes('НДС · 75 ₽')||!preview.includes('всего 500 ₽'))throw Error(preview);
     return [f.corp_mode,f.corp_vat,e.corp_qty.value,e.corp_amount.value];
   });
   assert.deepEqual(result,['unit','with','5','450']);
   assert.equal(await p.evaluate(async()=> (await parseCatalogCSV('название;цена\nРучка;150'))[0]?.title),'Ручка');
   const pdf='%PDF-1.4\nlocal fixture';
   await p.evaluate(()=>{
     const form=document.querySelector('[name=corp_on]').form,e=form.elements;
     e.title.value='Канцелярия';e.corp_on.checked=true;e.corp_invoice.checked=true;
     form.dispatchEvent(new Event('input',{bubbles:true}));
   });
   await p.locator('[data-corp-files-v145]').setInputFiles({name:'spec.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdf)});
   await p.waitForFunction(()=>document.querySelector('[name=corp_on]').form.corpFilesV145.add.length===1);
   await p.evaluate(()=>gimmiDrafts.settled());
   await S.reload(p,st);
   await p.waitForFunction(()=>!!user&&!!db);
   await p.evaluate(()=>openRequestEditor());
   await p.waitForFunction(()=>!!window.lots153&&!!document.querySelector('.draft-actions-v52 button'));
   await p.evaluate(()=>document.querySelector('.draft-actions-v52 button').click());
   await p.waitForFunction(()=>document.querySelector('[name=corp_on]').form.corpFilesV145.add.length===1);
   const restored=await p.evaluate(async()=>{
     const form=document.querySelector('[name=corp_on]').form,e=form.elements;
     return [e.corp_vat.value,e.corp_mode.value,e.corp_amount.value,e.corp_qty.value,e.corp_invoice.checked,
      e.corp_freight153.value,e.corp_tax153.value,await form.corpFilesV145.add[0].file.text()];
   });
   assert.deepEqual(restored,['with','total','450','5',true,'50','20',pdf]);
   assert.deepEqual(st.pageErrors,[]);
   console.log(kind,'OK');await st.ctx.close();
  }finally{await browser.close()}
 }}finally{server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
