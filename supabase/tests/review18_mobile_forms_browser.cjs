// Проверка формы при уменьшении видимой области и увеличении текста на локальном стенде.
// Это браузерная имитация клавиатуры/увеличенного текста, не настоящий iPhone и не системная настройка iOS.
const pw = require('playwright');
const S = require('./stand.cjs');
const assert = require('node:assert/strict');
const port = Number(process.env.STAND_PORT || 8948), origin = 'http://localhost:' + port + '/';
const checks = [];
const test = (label, ok, detail) => { console.log(ok ? 'ok' : 'FAIL', label, JSON.stringify(detail)); checks.push({label,ok}); };
async function fieldInView(p, selector) {
  return p.locator(selector).evaluate(el => {
    const r=el.getBoundingClientRect(), v=window.visualViewport;
    const floor=(v?.offsetTop || 0)+(v?.height || innerHeight);
    const top=v?.offsetTop || 0;
    const x=r.left+r.width/2;
    const points=[r.top+5,r.top+r.height/2,r.bottom-5];
    const hits=points.map(y=>document.elementFromPoint(x,y));
    return {visible:r.top>=top-2 && r.bottom<=floor+2 && r.left>=-2 && r.right<=innerWidth+2 && hits.every(hit=>hit===el||el.contains(hit)), width:r.width, h:r.height, top:r.top, bottom:r.bottom, floor, focus:document.activeElement===el, focusVisible:el.matches(':focus-visible'), hits:hits.map(hit=>hit && [hit.tagName,hit.id,hit.className]), value:el.value};
  });
}
async function run(browser, kind) {
  const st=await S.openBrowser(browser,{origin,context:{viewport:{width:390,height:844},permissions:[],reducedMotion:'reduce'}});
  try {
    const p=await st.open();
    await p.waitForFunction(()=>typeof openAuth==='function' && typeof openRequestEditor==='function',null,{timeout:20000});
    const apply=async (label, selector, text) => {
      const field=p.locator(selector);
      await field.waitFor({state:'visible',timeout:10000});
      await field.focus(); await field.fill(text);
      // У Safari клавиатура может завершить изменение уже после таймеров фокуса.
      if (label==='форма желания') await p.waitForTimeout(1200);
      await p.setViewportSize({width:390,height:430});
      await p.waitForFunction(()=>window.visualViewport.height<=435,null,{timeout:5000});
      // Дождаться перемещения поля штатным обработчиком viewport без принудительного скролла.
      await p.waitForFunction(sel=>{
        const el=document.querySelector(sel),r=el?.getBoundingClientRect(),v=window.visualViewport;
        if(!r)return false;
        const hits=[r.top+5,r.top+r.height/2,r.bottom-5].map(y=>document.elementFromPoint(r.left+r.width/2,y));
        return r.top>=(v?.offsetTop||0)-2 && r.bottom<=(v?.offsetTop||0)+(v?.height||innerHeight)+2 && hits.every(hit=>hit===el||el.contains(hit));
      },selector,{timeout:4500}).catch(()=>{});
      const a=await fieldInView(p,selector);
      test(kind+' '+label+' при уменьшении viewport',a.visible&&a.focus&&a.value===text,a);
      // Имитируем увеличенный текст только у формы: увеличиваем вычисленный шрифт каждого
      // элемента один раз (не каскадным множителем) и проверяем фактические границы.
      const large=await p.evaluate(sel=>{
        const root=document.querySelector('#modal');const nodes=[...root.querySelectorAll('label,button,input,textarea,select,h2,h3,p,small,span')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
        const sizes=nodes.map(e=>({e,px:parseFloat(getComputedStyle(e).fontSize),old:e.style.fontSize}));
        sizes.forEach(({e,px})=>{e.style.fontSize=(px*1.25)+'px'});
        const f=document.querySelector(sel),r=f.getBoundingClientRect();const out={ratio:parseFloat(getComputedStyle(f).fontSize)/sizes.find(x=>x.e===f).px,fieldFits:r.left>=-2&&r.right<=innerWidth+2,modalFits:root.scrollWidth<=root.clientWidth+2,value:f.value};
        sizes.forEach(({e,old})=>{e.style.fontSize=old});
        return out;
      },selector);
      test(kind+' '+label+' текст +25%',large.ratio>=1.24&&large.fieldFits&&large.modalFits&&large.value===text,large);
      await field.evaluate(e=>e.blur());
      await p.setViewportSize({width:390,height:844});
      await p.waitForFunction(()=>window.visualViewport.height>=800 && !document.documentElement.style.getPropertyValue('--viewport-height-v54'),null,{timeout:5000});
      const b=await fieldInView(p,selector);
      test(kind+' '+label+' восстановление viewport, ввод сохранён',b.value===text,b);
    };
    await p.evaluate(()=>openAuth());
    await apply('форма входа','#modal input[name="email"]','test@example.invalid');
    await p.evaluate(()=>{closeModal();openRequestEditor()});
    await apply('форма желания','#modal input[name="title"]','Тестовое желание для проверки вёрстки');
    test(kind+' без ошибок приложения',st.pageErrors.length===0,st.pageErrors);
  } finally { await st.ctx.close(); }
}
(async()=>{
  const server=await S.serve(port);
  try{
    for(const [kind,engine] of [['chromium',pw.chromium],['webkit',pw.webkit]]){
      if(process.env.GIMMI18_ENGINE && process.env.GIMMI18_ENGINE!==kind)continue;
      let browser;
      try{browser=await engine.launch()}catch(e){if(process.env.REQUIRE_ALL_BROWSERS==='1'||kind==='chromium')throw e;console.log('skip',kind,e.message.split('\n')[0]);continue}
      try{await run(browser,kind)}finally{await browser.close()}
    }
  }finally{server.close()}
  assert(checks.length>0&&checks.every(x=>x.ok),JSON.stringify(checks.filter(x=>!x.ok)));
})().catch(e=>{console.error(e);process.exitCode=1});
