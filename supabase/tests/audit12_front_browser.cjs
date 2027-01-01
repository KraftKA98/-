// Новый аудит 164.3.131, N02/N08/N09 и идея компактной плашки cookie.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),S=require('./stand.cjs');
const port=Number(process.env.STAND_PORT||19382),origin='http://localhost:'+port+'/';
const addNotice=(who,title,body='Событие')=>S.admin(`insert into public.notifications(recipient_id,title,body) values(${S.q(who.id)},${S.q(title)},${S.q(body)})`);
const opt=(width=390)=>({viewport:{width,height:844},reducedMotion:'reduce'});
const retry='[data-on-click="openNotifications()"]',restore='[data-action="sec-open"][data-name="restore"]';
(async()=>{
  const a=S.addUser('audit12_notice_a'),b=S.addUser('audit12_notice_b');
  S.admin(`select gimmi_v157_private.record_consents(${S.q(b.id)},array(select doc from gimmi_v157_private.doc_revisions where required),'email',null)`);
  addNotice(a,'Безопасность: пароль изменён','Пароль изменён. Это не ты? Вернуть доступ');
  addNotice(b,'Событие второго аккаунта');
  const group=S.rpc(b,'hochu_crowd_v43',{p_action:'create',p_data:{token:crypto.randomUUID(),title:'Проверочная группа',category:'Электроника',city:'Екатеринбург',description:'Новые телефоны',target:6,days:14,image_paths:[]}}).id;
  S.runAs(b,`insert into public.requests (buyer_id,title,description,category,city,budget) values(${S.q(b.id)},'Проверочное желание','Для теста заголовков','Электроника','Екатеринбург',5000)`);
  const server=await S.serve(port);let browser;
  try {
    browser=await chromium.launch();
    const st=await S.openBrowser(browser,{origin,startAs:a,context:opt()}),p=await st.open();
    await p.waitForFunction(()=>!!user&&profile?.id===user.id&&noticeStampV138===accountStampV29()&&!noticeLoadV138);
    let failHead=false,failList=false,failSnapshot=false,blockedHead=0,blockedList=0,holdHead;
    const failure=(r,status=503)=>r.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'content-range'},body:JSON.stringify({message:'Temporary failure'})});
    await st.ctx.route('**/rest/v1/notifications?*',r=>{
      if(failHead&&r.request().method()==='HEAD'){blockedHead++;return holdHead?holdHead.then(()=>failure(r)):failure(r);}
      if(failList&&r.request().method()==='GET'){blockedList++;return failure(r);}
      return r.fallback();
    });
    await st.ctx.route('**/rest/v1/rpc/gimmi_account_snapshot*',r=>failSnapshot?failure(r):r.fallback());

    // Список действительно обновляется, даже когда отдельный счётчик HEAD недоступен.
    failHead=true;addNotice(a,'Свежее уведомление первого аккаунта');
    let releaseHead;holdHead=new Promise(r=>{releaseHead=r;});
    await p.evaluate(()=>{void openNotificationsV36();});
    const panel=p.locator('#noticePanelV36');
    try {
      await panel.locator(restore).waitFor();
      await panel.getByText('Свежее уведомление первого аккаунта',{exact:true}).waitFor();
      assert.match(await panel.innerText(),/Свежее уведомление первого аккаунта/);
      assert.match(await panel.innerText(),/Счётчик недоступен/);
      assert.ok(blockedHead>0);
      assert.equal(await panel.locator('[role=alert]').count(),0);
    } finally {releaseHead();holdHead=null;}
    await p.waitForFunction(()=>!noticeLoadV138);
    assert.match(await panel.innerText(),/Свежее уведомление первого аккаунта/);
    assert.match(await panel.innerText(),/Счётчик недоступен/);
    failHead=false;await panel.locator(retry).click();
    await panel.locator(restore).waitFor();
    await panel.locator(retry).waitFor({state:'hidden'});
    assert.ok(!(await p.locator('#modal').textContent()).includes('13 декабря обновили'));
    console.log('ok N02: HEAD 503, свежий список GET 200, восстановление доступно, повтор убирает предупреждение; N09: устаревшая плашка отсутствует');

    // При сбое GET — только последняя проверенная копия того же аккаунта.
    failList=true;addNotice(a,'После сбоя');
    await p.evaluate(()=>openNotificationsV36());
    await panel.locator(restore).waitFor();
    assert.match(await panel.innerText(),/Показаны сохранённые события/);
    assert.ok(!(await panel.innerText()).includes('После сбоя'));
    assert.ok(blockedList>0);
    failList=false;await panel.locator(retry).click();
    await panel.getByText('После сбоя',{exact:true}).waitFor();
    await panel.locator(retry).waitFor({state:'hidden'});

    // Выход стирает открытый список и локальную копию. При сетевом сбое у нового аккаунта старые записи не появляются.
    await p.evaluate(()=>signOut('local'));
    await p.waitForFunction(()=>!user&&!notifications.length&&!noticeStampV138);
    assert.equal(await panel.count(),0);
    failList=true;failSnapshot=true;
    await p.evaluate(async email=>{const r=await db.auth.signInWithPassword({email,password:'stand'});if(r.error)throw r.error;},b.email);
    await p.waitForFunction(id=>user?.id===id,b.id);
    await p.evaluate(()=>openNotificationsV36());
    assert.ok(!(await panel.textContent()).includes('первого аккаунта'));
    assert.equal(await panel.locator(restore).count(),0);
    assert.equal(await p.evaluate(()=>notifications.some(n=>n.title==='После сбоя')),false);
    failList=false;failSnapshot=false;
    await p.evaluate(()=>openNotificationsV36());
    await panel.getByText('Событие второго аккаунта',{exact:true}).waitFor();
    assert.ok(!(await panel.textContent()).includes('первого аккаунта'));
    assert.equal(await panel.locator(restore).count(),0);
    console.log('ok N02: GET 503 сохраняет тот же список; повтор обновляет; выход и смена аккаунта не раскрывают сохранённые события');

    // Заголовки основных экранов и именованная область фильтров без вложенного aside.
    await p.evaluate(()=>closeModal());
    // Первый уровень — h1 или раздел с aria-level=1 (getByRole смотрит только на имя тега, браузер и программа чтения — на уровень).
    const ones=p=>p.locator('h1:not([aria-level]):visible,[aria-level="1"]:visible').count();
    for(const theme of ['light','dark'])for(const width of [320,390,1280,1920]){
      await p.setViewportSize({width,height:844});
      await p.evaluate(t=>{if((document.documentElement.dataset.themeV78==='dark')!==(t==='dark'))document.getElementById('themeToggleV78').click();},theme);
      await p.waitForFunction(t=>(document.documentElement.dataset.themeV78==='dark')===(t==='dark'),theme);
      await p.evaluate(()=>navigate('catalog'));
      await p.locator('#catalog.active .page-title').waitFor();
      assert.equal(await ones(p),1,`catalog ${width} ${theme}`);
      assert.match(await p.locator('#catalog.active .page-title').textContent(),/Каталог|Совместные/);
      await p.locator('#catalogFeedHeadV152 h2').waitFor();
      if(width>=1024){
        const region=p.getByRole('region',{name:'Фильтры желаний'});
        await region.waitFor();
        assert.equal(await p.locator('main aside#catalogSideV159').count(),0);
      }else{
        await p.locator('#catalogFiltersToggle').click();
        await p.getByRole('dialog',{name:'Фильтры желаний'}).waitFor();
        await p.getByRole('button',{name:'Закрыть фильтры'}).click();
      }
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`catalog overflow ${width} ${theme}`);
      if(width===320&&theme==='light'){
        await p.locator('#catalogKindsV60 [data-section="joint"]').click();
        await p.locator(`#catalogRequests [data-crowd-card-v43="${group}"]`).waitFor();
        assert.equal(await p.getByRole('heading',{level:2,name:'Группы покупателей'}).count(),1);
        await p.locator('#catalogKindsV60 [data-section="wishes"]').click();
      }
      await p.evaluate(()=>navigate('activity'));
      await p.locator('#activity.active .page-title').waitFor();
      assert.equal(await ones(p),1,`activity ${width} ${theme}`);
      assert.equal(await p.getByRole('heading',{level:2,name:'Список записей'}).count(),1);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`activity overflow ${width} ${theme}`);
    }
    S.admin(`insert into public.hochu_owners(user_id) values(${S.q(b.id)}) on conflict do nothing`);
    await p.evaluate(()=>refreshAll());
    await p.waitForFunction(()=>isOwner);
    await p.evaluate(()=>openProfileSettingsV36());
    await p.locator('[data-action="set-go"][data-go="status"]').click();
    await p.locator('#launchStatusV62').getByText(/Обезличенные технические события/).waitFor();
    assert.deepEqual(st.pageErrors,[]);
    await st.ctx.close();
    console.log('ok N08: H1, видимость, мобильный диалог и именованная область фильтров, 320/390/1280/1920 и две темы; ленивое окно диагностики доступно владельцу');

    // Два равноправных выбора, ссылка, отказ по умолчанию и компактная плашка на узких экранах.
    const guest=await S.openBrowser(browser,{origin,cookieChoice:null,context:opt(320)}),v=await guest.open(),cookie=v.locator('#gimmiCookieChoice');
    for(const width of [320,390]){
      await v.setViewportSize({width,height:844});
      await cookie.waitFor();
      const geometry=await cookie.evaluate(e=>{
        const boxes=[...e.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height};});
        return {height:e.getBoundingClientRect().height,boxes,wide:document.documentElement.scrollWidth>innerWidth+1};
      });
      assert.ok(geometry.height<=186,`cookie banner height ${width}: ${JSON.stringify(geometry)}`);
      assert.ok(!geometry.wide&&geometry.boxes.length===2&&geometry.boxes.every(b=>b.h>=44)&&Math.abs(geometry.boxes[0].w-geometry.boxes[1].w)<=1);
      assert.equal(await cookie.locator('a[href="./privacy.html#s9"]').count(),1);
      assert.equal(await v.evaluate(()=>gimmiCookies.analytics()),false);
    }
    await cookie.locator('[data-cookie-necessary]').click();
    await cookie.waitFor({state:'hidden'});
    assert.equal(await v.evaluate(()=>gimmiCookies.analytics()),false);
    await v.evaluate(()=>gimmiCookies.open());
    await v.locator('dialog[open] [data-cookie-accept]').click();
    assert.equal(await v.evaluate(()=>gimmiCookies.analytics()),true);
    assert.deepEqual(guest.pageErrors,[]);
    await guest.ctx.close();
    console.log('ok 12: 320/390, высота плашки и кнопки 44px, ссылка и равный выбор, отказ и повторное согласие');
  } finally { if(browser)await browser.close();server.close(); }
})().catch(e=>{console.error(e);process.exit(1);});
