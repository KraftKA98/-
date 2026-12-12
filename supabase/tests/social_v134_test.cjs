// In-memory tests only: no real provider, login, account, email or database is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {webcrypto}=require('node:crypto');
const {JSDOM}=require('jsdom');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'../..');
let count=0;
const check=(name,ok)=>{assert(ok,name);count++;console.log('ok '+name)};
(async()=>{
 const dom=new JSDOM('<div id="overlay" class="show"><div id="modal"></div></div>',{url:'https://gimi.invalid/',runScripts:'outside-only'}),w=dom.window;
 const modal=w.document.getElementById('modal');let legacyCalls=0;
 w.HOCHU_CONFIG={supabaseUrl:'https://db.invalid',vkAppId:'',telegramBotId:'obsolete'};
 w.Telegram={Login:{auth:()=>legacyCalls++}};
 w.openAuth=()=>{modal.innerHTML='<form><div class="auth-new-v65"><input type="checkbox" name="consent_terms"><input type="checkbox" name="consent"></div></form>'};
 w.toast=()=>{};w.closeModal=()=>{};w.refreshAll=async()=>{};
 w.eval(fs.readFileSync(path.join(root,'social-v73.js'),'utf8'));
 w.openAuth();check('obsolete configuration cannot show removed login',!modal.querySelector('[data-social-v73]'));
 w.HOCHU_CONFIG.vkAppId='123';w.openAuth();
 const buttons=[...modal.querySelectorAll('[data-social-v73]')];
 check('only VK ID login remains when configured',buttons.length===1&&buttons[0].dataset.socialV73==='vk'&&buttons[0].textContent.includes('VK ID'));
 const forged=w.document.createElement('button');forged.type='button';forged.dataset.socialV73='telegram';modal.querySelector('form').append(forged);forged.click();
 check('legacy button cannot invoke removed provider',legacyCalls===0);
 check('no external widget script created',!w.document.querySelector('script[src]'));dom.window.close();
 let handler,clients=0,created=0,config={vk_client_id:'fixture'},envNames=[],providerCalls=0;
 const client={rpc:async()=>({data:config}),auth:{admin:{
  createUser:async args=>{created++;assert.equal(args.app_metadata.provider,'vk');assert.equal(args.email,'vk42@login.xn--c1akap.xn--p1ai');return{error:null}},
  generateLink:async()=>({data:{properties:{hashed_token:'fixture-one-time-hash'},user:{id:'fixture-id'}}})
 }},from:()=>({upsert:async()=>({error:null})})};
 const code=stripTypeScriptTypes(fs.readFileSync(path.join(root,'supabase/functions/gimi-social-login-v73/index.ts'),'utf8')).replace(/^import .*?;\s*$/m,'');
 vm.runInNewContext(code,{URLSearchParams,Response,Request,AbortSignal,TextEncoder,crypto:webcrypto,console,
  createClient:()=>{clients++;return client},
  Deno:{env:{get:n=>{envNames.push(n);return{SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-server-key'}[n]}},serve:h=>handler=h},
  fetch:async url=>{providerCalls++;return new Response(JSON.stringify(url.endsWith('/auth')?{access_token:'fixture',user_id:42}:{user:{first_name:'Fixture'}}),{headers:{'Content-Type':'application/json'}})}
 });
 const call=body=>handler(new Request('https://edge.invalid/',{method:'POST',body:JSON.stringify(body)}));
 for(const provider of ['telegram','Telegram','removed-provider','',null]){
  const r=await call({provider,data:{id:'123',hash:'fake'}});check('unsupported provider rejected: '+String(provider),r.status===400&&(await r.json()).error==='provider');
 }
 check('rejected requests never access Auth or configuration',clients===0&&created===0&&providerCalls===0&&envNames.length===0);
 let r=await call({provider:'vk',data:{}});check('VK malformed request rejected without account creation',r.status===401&&created===0);
 r=await call({provider:'vk',data:{code:'fixture-code',code_verifier:'fixture-verifier',device_id:'fixture-device',redirect_uri:'https://gimi.invalid/'}});
 const out=await r.json();check('VK exchange and normal session response preserved',r.status===200&&out.provider==='vk'&&out.token_hash==='fixture-one-time-hash'&&created===1);
 check('server reads no removed-provider secret',!envNames.some(n=>/TG_|TELEGRAM/i.test(n)));
 config={};r=await call({provider:'vk',data:{}});check('unconfigured VK still reports unavailable',r.status===503);
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema gimi_private;
 create table gimi_private.social_config_v73(key text primary key,value text);
 insert into gimi_private.social_config_v73 values('vk_client_id','fixture-id'),('vk_client_secret','fixture-secret'),('telegram_bot_token','obsolete-fixture'),('tg_bot_id','obsolete-fixture'),('unrelated-setting','fixture');`);
 const migration=fs.readdirSync(path.join(root,'supabase/migrations')).find(n=>n.endsWith('_remove_unused_social_provider_v134.sql'));
 await db.exec(fs.readFileSync(path.join(root,'supabase/migrations',migration),'utf8'));
 const keys=(await db.query('select key from gimi_private.social_config_v73 order by key')).rows.map(r=>r.key);
 check('obsolete provider settings removed, other settings preserved',keys.length===3&&keys.includes('vk_client_secret')&&keys.includes('unrelated-setting')&&!keys.some(k=>/telegram|^tg_/i.test(k)));
 const cfg=(await db.query('select public.gimi_social_config_v73() as cfg')).rows[0].cfg;
 check('server config returns VK settings only',Object.keys(cfg).sort().join(',')==='vk_client_id,vk_client_secret');
 const grants=(await db.query("select has_function_privilege('anon','public.gimi_social_config_v73()','execute') as guest,has_function_privilege('authenticated','public.gimi_social_config_v73()','execute') as member,has_function_privilege('service_role','public.gimi_social_config_v73()','execute') as server")).rows[0];
 check('configuration remains server-only',!grants.guest&&!grants.member&&grants.server);await db.close();
 const regex=fs.readFileSync(path.join(root,'same-v108.js'),'utf8').match(/const PERSONAL = (\/.*?\/i);/)[1];const contact=vm.runInNewContext(regex);
 check('general contact filter still rejects links and email',contact.test('t.me/fixture')&&contact.test('https://outside.example/news')&&contact.test('fixture@example.com'));
 check('normal product descriptions are still allowed',!contact.test('Canon GX7')&&!contact.test('iPhone 17 Pro Max')&&!contact.test('Кольцо Oura Ring 4')&&!contact.test('Книга Node.js'));
 console.log(`Passed ${count} social-login removal checks`);
})().catch(e=>{console.error(e);process.exitCode=1});
