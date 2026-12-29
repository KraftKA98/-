// Run against an isolated build with config supabaseUrl=https://api.example.invalid. All external traffic blocked.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { readFileSync,existsSync } = require('node:fs');
const { extname,join } = require('node:path');
(async()=>{
const server=createServer((req,res)=>{const p=join(process.cwd(),new URL(req.url,'http://localhost').pathname.replace(/^\//,'')||'index.html');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'}[extname(p)]||'application/octet-stream';if(!existsSync(p)){res.writeHead(404);res.end();return;}try{res.setHeader('content-type',mime);res.end(readFileSync(p));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try {
const context=await browser.newContext({serviceWorkers:'block'});const page=await context.newPage();const calls=[];
await context.route('**/*',async r=>{const u=new URL(r.request().url());if (u.hostname==='api.example.invalid'){calls.push(u.pathname);await r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'[]'});}else if(u.hostname==='127.0.0.1')await r.continue();else await r.abort();});
await page.goto('http://127.0.0.1:'+server.address().port+'/?wish=12345678-1234-1234-1234-123456789abc',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3000);
assert.equal(await page.evaluate(()=>window.gimmiBackendOrigin()),'https://api.example.invalid');
assert.equal(await page.evaluate(()=>window.gimmiBackendStorageKey()),'sb-api-auth-token');
assert.equal(await page.locator('link[rel=preconnect][href="https://api.example.invalid"]').count(),1);
assert((await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).includes('wss://api.example.invalid'));
assert(calls.some(p=>p.includes('gimmi_home_bootstrap_v156')),JSON.stringify(calls));
assert(calls.some(p=>p.includes('requests')),JSON.stringify(calls));
console.log('Alternate backend browser, no external traffic:',calls);
}finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exit(1)});
