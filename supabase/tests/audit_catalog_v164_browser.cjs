// Audit 973/979 · isolated stand only, actual guest and import controls.
const S = require('./stand.cjs'), pw = require('playwright'), assert = require('node:assert/strict');
const crypto = require('node:crypto');
const cp1251 = s => Buffer.from([...s].map(c => {
  const x = c.codePointAt(0);
  return x < 128 ? x : x === 0x401 ? 0xa8 : x === 0x451 ? 0xb8 : x >= 0x410 && x <= 0x44f ? x - 0x410 + 0xc0 : (() => {throw Error(c)})();
}));
(async () => {
  const port = Number(process.env.STAND_PORT || 8998), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  let browser;
  try {
  const part = process.env.CATALOG_AUDIT_PART || 'all';
  browser = await pw.chromium.launch();
  const owner = S.addUser('catalog_owner'), old = S.addUser('catalog_old'), q = S.q;
  const wish = title => S.runAs(owner,`insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner.id)},${q(title)},'Нужен новый','Электроника','Екатеринбург',1000) returning id`);
  const a = wish('Телефон первый'), b = wish('Телефон второй'), c = wish('Телефон третий');
  const g = S.rpc(S.addUser('catalog_group_owner'), 'hochu_crowd_v43', { p_action:'create', p_data:{token:crypto.randomUUID(),title:'Телефоны всем',category:'Электроника',city:'Екатеринбург',description:'Новые телефоны',target:6,days:14,image_paths:[]}}).id;
  S.admin(`select gimmi_v157_private.record_consents(${q(old.id)}, array(select doc from gimmi_v157_private.doc_revisions where required), 'email', null)`);
  S.rpc(old,'hochu_social_v27',{p_action:'favorite_set',p_data:{id:c,saved:true}});
  const saved = who => S.rpc(who,'hochu_social_v27',{p_action:'favorites',p_data:{}});
  const groups = who => S.rpc(who,'hochu_crowd_favorites_v45',{p_action:'ids',p_data:{}});
  const csv = 'артикул;название;категория;бренд;цена;остаток;ссылка\nA1;Телефон;Электроника;;1500;5;https://example.invalid/a';
  const xml = '<?xml version="1.0" encoding="windows-1251"?><yml_catalog><shop><offers><offer id="A1"><name>Телефон</name><category>Электроника</category><price>1500</price><quantity>5</quantity><url>https://example.invalid/a</url></offer></offers></shop></yml_catalog>';
    if(part!=='register'){
    const st = await S.openBrowser(browser,{origin,...(part==='import'?{startAs:old}:{})}), p = await st.open();
    if(part!=='import'){
    await p.waitForFunction(()=>typeof db !== 'undefined' && !!db);
    // same handler as visible favorites; actual group and wishes from the fixture.
    await p.evaluate(async ({a,b,g})=>{await socialToggleFavorite(a,false);await socialToggleFavorite(b,false);await toggleCrowdFavoriteV45(g);},{a,b,g});
    assert.equal(await p.evaluate(()=>favorites.size),2);
    await p.evaluate(()=>openAuth());
    await p.fill('#modal [name=email]',old.email);await p.fill('#modal [name=password]','secret-password');await p.click('#modal button[value=login]');
    await p.waitForFunction(({a,b,c,g})=>favorites.has(a)&&favorites.has(b)&&favorites.has(c)&&crowdSavedV45.has(g)&&document.querySelector('.undo-v57 button')?.textContent==='Отменить',{a,b,c,g});
    assert.deepEqual(new Set(saved(old)),new Set([a,b,c])); assert.deepEqual(groups(old),[g]);
    console.log('973 old account: two guest wishes and group persisted, existing wish retained: OK');
    await p.locator('.undo-v57 button').click();
    await p.waitForFunction(({a,b,g})=>!favorites.has(a)&&!favorites.has(b)&&!crowdSavedV45.has(g),{a,b,g});
    assert.deepEqual(saved(old),[c]);assert.deepEqual(groups(old),[]);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hochu_favorites_guest')).length),2);
    console.log('973 old account + real server + undo preserved old favorite: OK');
    }
    if(part!=='favorites'&&part!=='login'){
    const shop = S.rpc(old,'hochu_growth_v26',{p_action:'shop_save',p_data:{name:'Магазин тест',url:'https://example.invalid/',city:'Екатеринбург',active:true,network_enabled:false}});
    assert.ok(shop);

    const widths = (process.env.CATALOG_AUDIT_WIDTHS||'390,1280').split(',').map(Number);
    for(const [index,width] of widths.entries()){
      await p.setViewportSize({width,height:844});
      await p.evaluate(id=>{closeModal();return openShopCatalog(id)},shop);
      const emptyImport=p.getByRole('button',{name:'Загрузить товары файлом',exact:true});
      if(index===0){
        await emptyImport.click().catch(async e=>{throw Error('Не открылась карточка пустого каталога: '+await p.locator('#modal').textContent()+'; '+e.message)});
      }else{
        // После первого успешного импорта каталог уже заполнен: кнопка пустого
        // состояния исчезла по дизайну. Повторный импорт — из «Мой магазин».
        await p.locator('#growthPanel.growth-panel').waitFor();
        assert.match(await p.locator('#growthPanel').textContent(),/Телефон/);
        assert.equal(await emptyImport.count(),0);
        await p.getByRole('button',{name:'Мои магазины',exact:true}).click();
        await p.locator(`.desk-store-v164 [data-fn="openCatalogImport"][data-id="${shop}"]`).click();
      }
      const file=p.locator('#catalogImportFile'); await file.waitFor();
      const upload=async(name,buffer)=>{await file.setInputFiles({name,mimeType:'application/octet-stream',buffer});await p.waitForFunction(()=>document.querySelector('#catalogImportStatus')?.textContent!=='Читаем файл…'&&document.querySelector('#catalogImportPreview')?.textContent);return p.evaluate(()=>window.businessImportPreview?.items);};
      const one=await upload('utf8.csv',Buffer.from(csv));
      assert.equal(one[0].title,'Телефон'); assert.deepEqual(await upload('excel.csv',cp1251(csv)),one);
      assert.deepEqual(await upload('excel.yml',cp1251(xml)),one);
      assert.deepEqual(await upload('utf8.yml',Buffer.from(xml.replace('windows-1251','utf-8'))),one);
      await upload('empty.csv',Buffer.alloc(0));assert.match(await p.locator('#catalogImportPreview').textContent(),/Товаров в файле нет/);
      await upload('bad.csv',Buffer.from('abc,def\n1,2'));assert.match(await p.locator('#catalogImportPreview').textContent(),/Товаров в файле нет/);
      await upload('wrong.csv',Buffer.from(csv.replace('1500','zero')));assert.match(await p.locator('#catalogImportPreview').textContent(),/Цена:/);
      assert.equal(await p.locator('#catalogImportSave').isDisabled(),true);
      assert.equal(await p.locator('[data-action=catalog-example-v164]').isVisible(),true);
      const download = p.waitForEvent('download');
      await p.locator('[data-action=catalog-example-v164]').click();
      assert.equal((await download).suggestedFilename(),'gimmi-catalog-example.csv');
      await upload(width===390?'excel.csv':'import.csv',width===390?cp1251(csv):Buffer.from(csv));
      await p.locator('#catalogImportSave').click();
      await p.waitForFunction(()=>document.querySelector('#catalogImportStatus')?.textContent==='Загружено 1 из 1'&&window.businessImportPreview===null);
      const persisted=S.rpc(old,'hochu_growth_v26',{p_action:'shop_catalog',p_data:{id:shop,offset:0}}).items;
      assert.deepEqual(persisted.map(({sku,title,price,stock})=>({sku,title,price:Number(price),stock:Number(stock)})),[{sku:'A1',title:'Телефон',price:1500,stock:5}]);

      console.log('979 CSV/YML UTF-8/1251, empty/foreign/wrong field '+width+': OK');
    }
    }
    await st.ctx.close();
    }
    if(part==='import'||part==='login') return;
    const st2 = await S.openBrowser(browser,{origin}), p2 = await st2.open();
    await p2.waitForFunction(()=>typeof db!=='undefined'&&!!db);
    await p2.evaluate(async ({a,b,g})=>{await socialToggleFavorite(a,false);await socialToggleFavorite(b,false);await toggleCrowdFavoriteV45(g);},{a,b,g});
    // Deliberately break writes for one wish. Other saved items still transfer on registration.
    await p2.route('**/rest/v1/rpc/hochu_social_v27', route => {
      const body=route.request().postDataJSON(); return body?.p_action==='favorite_set'&&body?.p_data?.id===b ? route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{"message":"fixture network failure"}'}) : route.fallback();
    });
    const newEmail='auditguest'+Date.now()+'@test.local';
    await p2.evaluate(()=>openAuth());await p2.click('#modal [data-auth-tab-v77=signup]');
    await p2.fill('#modal [name=email]',newEmail);await p2.fill('#modal [name=password]','secret-password');
    for (const n of ['consent_terms','consent']) await p2.check('#modal [name='+n+']');
    await p2.click('#modal button[value=signup]');
    await p2.waitForFunction(({a,b,g,email})=>user?.email===email&&favorites.has(a)&&crowdSavedV45.has(g)&&
      !JSON.parse(localStorage.getItem('hochu_favorites_guest')||'[]').includes(a)&&
      JSON.parse(localStorage.getItem('hochu_favorites_guest')||'[]').includes(b)&&
      !JSON.parse(localStorage.getItem('hochu_crowd_favorites_guest_v45')||'[]').includes(g)&&
      document.querySelector('.undo-v57 button')?.textContent==='Отменить',{a,b,g,email:newEmail},{timeout:60000});
    assert.ok(await p2.evaluate(id=>JSON.parse(localStorage.getItem('hochu_favorites_guest')).includes(id),b));
    assert.deepEqual(saved(st2.who),[a]); assert.deepEqual(groups(st2.who),[g]);
    console.log('973 registration with one failed write leaves guest item intact: OK');
    await st2.ctx.close();
  } finally {await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
