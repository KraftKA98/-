// П. 997: реальные клики покупателя и продавца через локальный стенд (никаких запросов к рабочей базе).
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const { q }=S, PORT=Number(process.env.PORT||8827), ORIGIN=`http://localhost:${PORT}/`;
const B='#overlay.show #modal [data-decision-day]';
const calm=()=>S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const flag=on=>S.admin(`update gimmi_v156_private.flags set enabled=${on} where key='decision_day'`);
async function open(page,id) {
  await page.waitForFunction(x=>typeof requests!=='undefined'&&requests.some(r=>r.id===x),id);
  await page.evaluate(x=>showRequest(x),id);
  await page.waitForSelector('#overlay.show #modal #requestOffers',{state:'attached'});
}
(async()=>{
 const server=await S.serve(PORT),browser=await chromium.launch();
 try {
   const n=Date.now().toString().slice(-6), buyer=S.addUser('decisionbuyer'+n),seller=S.addUser('decisionseller'+n), fresh=S.addUser('decisionfresh'+n);
   calm();const w=S.runAs(buyer,`insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Куплю объектив для съёмки ${n}','Нужно скоро','Фотоаппараты и объективы','Екатеринбург',10000) returning id`).trim();
   // Сначала выключаем функцию на стенде. Никакого блока и загрузки JS.
   flag(false);
   const a=await S.openBrowser(browser,{origin:ORIGIN,startAs:buyer,context:{viewport:{width:390,height:844},timezoneId:'Asia/Yekaterinburg'}}),p=await a.open('');
   await p.waitForFunction(()=>!!user);await open(p,w);await S.settle(p,1200);
   assert.equal(await p.locator(B).count(),0);assert.equal(await p.evaluate(()=>!!window.gimmiDecisionDay),false);await a.ctx.close();
   console.log('ok  выключено: нет блока и файла');
   flag(true);
   // Первый ответ приходит после открытия желания. Настоящее обновление аккаунта, затем настоящий клик.
   const c=await S.openBrowser(browser,{origin:ORIGIN,startAs:buyer,context:{viewport:{width:390,height:844},timezoneId:'Asia/Yekaterinburg'}}),b=await c.open('');
   b.setDefaultTimeout(20000);await b.waitForFunction(()=>!!user);await open(b,w);
   await b.waitForFunction(()=>!!window.gimmiDecisionDay);await S.settle(b,1000);assert.equal(await b.locator(B).count(),0);
   calm();S.runAs(seller,`insert into public.offers (request_id,seller_id,price,description) values (${q(w)},${q(seller.id)},5000,'Есть в наличии') returning id`);
   await b.evaluate(()=>refreshAll());await b.waitForSelector(`${B} button[data-choice="tomorrow"]`);
   assert.match(await b.locator(B).innerText(),/Когда выберешь/);
   await b.waitForSelector('.g-room-row');
   assert.ok(await b.locator(B).evaluate(e=>{const row=document.querySelector('.g-room-row');return row&&row.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING&&row.getBoundingClientRect().top<e.getBoundingClientRect().top;}),'Предложения и фокус перед необязательным днём решения');
   await b.locator(`${B} button[data-choice="tomorrow"]`).click();await b.waitForSelector(`${B} button[data-op="move"]`);
   assert.match(await b.locator(B).innerText(),/Плановый день решения/);
   assert.match(await b.locator(B).innerText(),/19:00/);assert.match(await b.locator(B).innerText(),/Переносов осталось: 2/);
   assert.ok(await b.locator(B).evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1));
   if(process.env.SHOTS)await b.screenshot({path:`${process.env.SHOTS}/decision-owner390.png`});
   await b.setViewportSize({width:320,height:740});await S.settle(b,800);
   assert.ok(await b.locator(B).evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1));
   if(process.env.SHOTS)await b.screenshot({path:`${process.env.SHOTS}/decision-owner320.png`});
   console.log('ok  первый ответ — приглашение; назначение, часовой пояс, узкий экран');
   // Независимая сессия продавца, тот же срок и только информационная строка.
   const d=await S.openBrowser(browser,{origin:ORIGIN,startAs:seller,desktop:true}),s=await d.open('');
   await s.waitForFunction(()=>!!user);await open(s,w);await s.waitForSelector(B);
   assert.match(await s.locator(B).innerText(),/Покупатель планирует выбрать до.*19:00/s);assert.equal(await s.locator(`${B} button`).count(),0);
   if(process.env.SHOTS)await s.screenshot({path:`${process.env.SHOTS}/decision-seller1440.png`});
   const newcomer=await S.openBrowser(browser,{origin:ORIGIN,startAs:fresh,desktop:true}), f=await newcomer.open('');
   await f.waitForFunction(()=>!!user);await open(f,w);await f.locator(B).waitFor({state:'visible'});
   assert.match(await f.locator(B).innerText(),/Покупатель планирует выбрать до/);assert.equal(await f.locator(`${B} button`).count(),0);
   await newcomer.ctx.close();
   // Переносы только два. Обычный refresh не создаёт лишний перенос и не убирает блок.
   await b.locator(`${B} button[data-op="move"]`).click();await b.waitForFunction(sel=>document.querySelector(sel)?.innerText.includes('Переносов осталось: 1'),B);
   await b.locator(`${B} button[data-op="move"]`).click();await b.waitForFunction(sel=>document.querySelector(sel)?.innerText.includes('Переносов осталось: 0'),B);
   assert.equal(await b.locator(`${B} button[data-op="move"]`).count(),0);
   await b.locator(`${B} button[data-op="undecided"]`).click();await b.waitForFunction(sel=>document.querySelector(sel)?.innerText.includes('Пока не решил'),B);
   await s.evaluate(()=>refreshAll());await s.locator(B).waitFor({state:'detached'});
   assert.equal(S.admin(`select active||':'||moves||':'||revision from gimmi_decision.appointments where request_id=${q(w)}`),'false:2:4');
   assert.equal(S.admin(`select count(*) from public.deals where request_id=${q(w)}`),'0');
   assert.deepEqual(c.pageErrors,[]);assert.deepEqual(d.pageErrors,[]);
   await c.ctx.close();await d.ctx.close();
   console.log('ok  продавец видит срок; два переноса; отказ, без сделки и ошибок');
 } finally {await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
