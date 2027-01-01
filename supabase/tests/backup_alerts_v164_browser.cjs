// Проверяет путь владельца: колокольчик и действующая карточка CONTROL → Здоровье.
const S=require('./stand.cjs'),pw=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const n=Date.now()%1e8,owner=S.addUser('backup-owner'+n,{moderator:true}),q=S.q;
 S.admin(`insert into public.hochu_owners(user_id) values(${q(owner.id)}) on conflict do nothing;
 delete from gimmi_ops_v151.backups;
 delete from gimmi_alerts.state where key='backup';
 insert into gimmi_ops_v151.backups(kind,made_at,ok,bytes) values ('db',now()-interval '49 hours',true,1024),('storage',now(),true,1024),('restore_check',now(),false,null);
 select gimmi_alerts.backup_scan()`);
 const port=Number(process.env.STAND_PORT||12542), origin='http://localhost:'+port+'/',server=await S.serve(port);
 const browser=await pw.chromium.launch(process.env.PW_EXECUTABLE?{executablePath:process.env.PW_EXECUTABLE,args:['--no-sandbox']}:{});
 try{
  const st=await S.openBrowser(browser,{origin,startAs:owner,context:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}});
  const p=await st.open();
  await p.waitForFunction(()=>!!user);await p.evaluate(()=>refreshAll());
  await p.waitForFunction(()=>typeof isAdmin!=='undefined'&&isAdmin&&isOwner,null,{timeout:15000});
  await p.evaluate(()=>openNotificationsV36());
  const note=p.locator('#noticePanelV36').getByText('Проверь резервные копии',{exact:true});await note.waitFor({state:'visible',timeout:20000});
  await p.evaluate(()=>{closeModal();navigate('admin');});
  await p.waitForFunction(()=>typeof showControlV156==='function');
  await p.evaluate(()=>showControlV156('health'));
  const box=p.locator('[data-c157-ops]');await box.waitFor({state:'visible',timeout:20000});
  // ADM-006: просрочена копия базы (49 часов) и не прошла проверка восстановления — обе строки выделены.
  assert.equal(await box.getByRole('alert').count(),2);
  assert.match(await box.getByRole('alert').first().innerText(),/копия старше 36 часов/);
  assert.match(await box.locator('[data-restore-check]').innerText(),/НЕ совпало.*назад/);
  const card=await box.innerText();assert.match(card,/Копирование — каждый день/);assert.match(card,/Файлы:/);assert.match(card,/НЕ совпало/);
  assert(!card.includes('воскресенье'));
  console.log('ok: уведомление в колокольчике владельца и карточка Здоровье: база и проверка восстановления выделены, файлы свежие, ежедневный график');
  await st.ctx.close();
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
