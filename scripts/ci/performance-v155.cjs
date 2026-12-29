// Isolated browser probe. No production reads, writes, user data or external test accounts.
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const gzip = new Map();
const server = http.createServer((req,res)=>{
  const url = new URL(req.url,'http://localhost');
  const file = path.resolve(root, '.' + (url.pathname==='/'?'/index.html':url.pathname));
  const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'}[path.extname(file)];
  if(!mime || !file.startsWith(root+path.sep) || !fs.existsSync(file))return res.writeHead(404).end();
  if(!gzip.has(file))gzip.set(file,gzipSync(fs.readFileSync(file)));
  res.writeHead(200,{'Content-Type':mime,'Content-Encoding':'gzip','Cache-Control':'max-age=600'}).end(gzip.get(file));
});
const baseline = require('./perf-budget.json');
// Shared with the authenticated, production-isolated browser stand. The guest probe does not fake an account.
function observeVitals(){
  window.vitals={lcp:0,cls:0};
  new PerformanceObserver(list=>{for(const e of list.getEntries())window.vitals.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});
  new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.vitals.cls+=e.value}).observe({type:'layout-shift',buffered:true});
}
module.exports={observeVitals,consentCLS:0.1};
async function run(browser,origin,mobile){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,serviceWorkers:'block'});
  try{
    const p=await ctx.newPage(), errors=[],files=[];
    p.on('pageerror',e=>errors.push(e.name));
    p.on('request',r=>files.push(new URL(r.url()).pathname));
    await ctx.routeWebSocket('**/*',()=>{});
    const cdp=await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs',{urls:['*supabase.co*','*jsdelivr.net*']});
    if(mobile){
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:400000,uploadThroughput:120000});
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:2});
    }
    await p.addInitScript(observeVitals);
    await p.goto(origin,{timeout:30000});
    await p.waitForSelector('#home.active',{timeout:5000});
    await p.waitForTimeout(900);
    // Отдельно фиксируем передачу на холодном первом экране (не весь вес файлов в репозитории).
    // Порог времени/CLS остаётся прежним, пороги gzip проверяет check-site-v151.mjs.
    const stats=await p.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0], resources=performance.getEntriesByType('resource');
      const local=resources.filter(r=>new URL(r.name).origin===location.origin);
      return {...window.vitals,load:nav.loadEventEnd,fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        requests:local.length+1,encodedBytes:nav.encodedBodySize+local.reduce((sum,r)=>sum+r.encodedBodySize,0)};
    });
    for(const k of ['fcp','lcp','load'])assert(stats[k]>0,'Missing metric '+k);
    assert(!files.some(f=>/\/(meet-v101|ideas-v126|catalog-feed-v152|admin-tools-v138|seller-tools|car-model-data|alice-v146)\.js$/.test(f)),'An optional screen entered startup');
    await p.evaluate(()=>navigate('catalog'));
    await p.waitForFunction(()=>!!window.catalogFeedV152,null,{timeout:10000});
    await p.evaluate(()=>{navigate('home');openRequestEditor()});
    await p.waitForSelector('#modal [name=title]',{timeout:5000});
    assert.deepEqual(errors,[]);
    return stats;
  } finally{await ctx.close()}
}
if(require.main===module)(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch();
  const report={version:require('../../version.json'),sizes:require('../../performance.json'),tests:{},errors:[]};
  try{
    for(const device of ['mobile','desktop']){
      const runs=[];
      for(let i=0;i<3;i++)runs.push(await run(browser,'http://127.0.0.1:'+server.address().port+'/',device==='mobile'));
      const comparison={};
      for(const [metric,limit] of Object.entries(baseline[device])){
        const median=runs.map(r=>r[metric]).sort((a,b)=>a-b)[1];
        comparison[metric]={median,limit};
        if(median>limit)report.errors.push(device+' '+metric+': '+median+' > '+limit);
      }
      const cold={};
      for(const metric of ['requests','encodedBytes'])cold[metric]=runs.map(r=>r[metric]).sort((a,b)=>a-b)[1];
      report.tests[device]={runs,comparison,cold};
      console.log(device,'cold first view',cold);
      console.log(device,comparison);
    }
    assert.deepEqual(report.errors,[]);
  }catch(e){report.errors.push(e.message);throw e}
  finally{
    fs.writeFileSync('perf-ci.json',JSON.stringify(report,null,2)+'\n');
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
