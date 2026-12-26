import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { verifiedSessionId, statusToken } from '../functions/hochu-delete-account-v31/reauth-core.mjs';
import { runDeletion, failCode } from '../functions/hochu-delete-account-v31/delete-core.mjs';
const A='00000000-0000-4000-a000-000000000001', B='00000000-0000-4000-a000-000000000002', SID='00000000-0000-4000-a000-000000000012';
const J='00000000-0000-4000-a000-000000000099', INT='00000000-0000-4000-a000-000000000088';
const jwt = claims => 'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';
let handler, calls=[], current={id:A,phone:'+79990000000'}, verified=true, authOk=true, mfaOk=true, count=0, trash=[], storageOk=true; // trash — очередь файлов по сроку хранения (164.3.88)
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const logged=[]; // журнал функции (новый аудит, п. 537)
const context={Request,Response,URL,JSON,crypto,atob,TextEncoder,AbortSignal,verifiedSessionId,statusToken,runDeletion,failCode,console:{error:(...a)=>logged.push(a.join(' '))},
 Deno:{env:{get:k=>({SUPABASE_URL:'https://db.invalid',SUPABASE_ANON_KEY:'anon-test',SUPABASE_SERVICE_ROLE_KEY:'service-test'}[k])},serve:h=>handler=h},
 EdgeRuntime:{waitUntil:()=>{}},
 fetch:async(url,options={})=>{
  const body=options.body?JSON.parse(options.body):{};calls.push({url,body});
  if(url.endsWith('/auth/v1/user'))return response(authOk?current:{error:'unauthorized'},authOk?200:401);
  // v144: статус двухфакторной защиты перед удалением.
  if(url.endsWith('/rpc/gimi_mfa_status_v144'))return response({ok:mfaOk});
  if(url.includes('/auth/v1/token?'))return response({user:current,access_token:'temporary-test'});
  if(url.endsWith('/auth/v1/logout?scope=local'))return response({});
  if(url.endsWith('/rpc/gimi_delete_reauth_v133')){
   if(!verified)return response({code:'42501'},403);
   if(body.p_action==='create')return response({id:INT,expires_at:new Date(Date.now()+600000).toISOString()});
   if(body.p_action==='check')return response({verified:true});
   return response({id:J});
  }
  if(url.endsWith('/rpc/hochu_delete_worker_v31'))return response(body.p_action==='claim'?null:body.p_action==='trash'?trash:{id:J});
  if(url.includes('/storage/v1/object/')){assert.equal(options.method,'DELETE');return response([],storageOk?200:500);}
  throw Error('Unexpected URL');
 }};
const code=fs.readFileSync(new URL('../functions/hochu-delete-account-v31/index.ts',import.meta.url),'utf8').replace(/^import .*?;\s*$/gm,'');
context.serveWithCors=fn=>context.Deno.serve(fn); // обёртка CORS проверяется отдельно (edge_v157_test)
vm.runInNewContext(code,context);
async function call(body,token=jwt({session_id:SID})) {
 calls=[];return handler(new Request('https://edge.invalid/',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:JSON.stringify(body)}));
}
function check(name,condition){assert(condition,name);console.log('ok '+name);count++;}
check('session id decoder fails closed',verifiedSessionId('bad')===null);
check('status token deterministic and intent-bound',(await statusToken('a'.repeat(64)))===(await statusToken('a'.repeat(64)))&&(await statusToken('a'.repeat(64)))!==(await statusToken('b'.repeat(64))));
let r=await call({op:'challenge'},null);check('challenge requires authorization',r.status===401);
authOk=false;r=await call({op:'challenge'});check('Auth rejection precedes decoding and RPC',r.status===401&&!calls.some(c=>c.url.includes('/rpc/')));authOk=true;
r=await call({op:'challenge'},jwt({iat:Date.now()}));check('JWT without live session id rejected',r.status===403);
mfaOk=false;r=await call({op:'challenge'});check('v144: without second factor deletion is refused before any proof',r.status===403&&(await r.json()).mfa_required===true&&!calls.some(c=>c.url.includes('gimi_delete_reauth')));mfaOk=true;
r=await call({op:'challenge',user_id:B});let d=await r.json();check('phone-only user can create intent',r.status===200&&/^[a-f0-9]{64}$/.test(d.token));
check('caller cannot choose deletion victim',calls.find(c=>c.url.includes('gimi_delete_reauth')).body.p_data.user_id===A);
check('challenge does not enqueue deletion',!calls.some(c=>c.body.p_action==='begin'));
r=await call({op:'begin_reauthenticated',id:INT,token:d.token});check('explicit final confirmation required',r.status===400&&!calls.some(c=>c.body.p_action==='begin'));
r=await call({op:'check_reauth',id:INT,token:'wrong'});check('malformed intent rejected',r.status===400);
verified=false;r=await call({op:'begin_reauthenticated',id:INT,token:d.token,confirmation:'УДАЛИТЬ'});check('database proof failure cannot queue deletion',r.status===403&&!calls.some(c=>c.url.includes('hochu_delete_worker')));verified=true;
r=await call({op:'check_reauth',id:INT,token:d.token});check('proof check is non-destructive',r.status===200&&(await r.json()).verified===true&&!calls.some(c=>c.body.p_action==='begin'));
r=await call({op:'begin_reauthenticated',id:INT,token:d.token,confirmation:'УДАЛИТЬ'});let receipt=await r.json();check('fresh phone login receives deletion receipt',r.status===200&&receipt.accepted===true&&receipt.id===J&&receipt.token===await statusToken(d.token));
r=await call({op:'begin',password:'test-password',confirmation:'УДАЛИТЬ'});check('phone-only account offered passwordless path',r.status===400);
current={id:A,email:'fixture@example.invalid'};
r=await call({op:'begin',password:'test-password',confirmation:'УДАЛИТЬ'});check('existing password reauthentication still supported',r.status===200&&(await r.json()).accepted===true&&calls.some(c=>c.url.includes('/auth/v1/token?')));
r=await call({op:'tick',files:[{bucket:'x',path:'y'}]},null);check('tick without queued files touches no storage',r.status===200&&!calls.some(c=>c.url.includes('/storage/')));
trash=[{bucket:'hochu-voice-v55',path:'a/1.webm'},{bucket:'hochu-offer-images',path:'b/2.jpg'},{bucket:'hochu-voice-v55',path:'a/3.webm'}];r=await call({op:'tick',files:[{bucket:'x',path:'y'}]},null);
const removed=calls.filter(c=>c.url.includes('/storage/')),acks=calls.filter(c=>c.body.p_action==='trash_ack');
check('expired files are removed by bucket and acknowledged; request paths ignored',r.status===200&&removed.length===2&&JSON.stringify(removed[0].body.prefixes)===JSON.stringify(['a/1.webm','a/3.webm'])&&acks.length===2&&acks[0].body.p_data.files.length===2&&!JSON.stringify(calls).includes('"y"'));
storageOk=false;r=await call({op:'tick'},null);check('storage failure keeps files in the queue',r.status===400&&!calls.some(c=>c.body.p_action==='trash_ack'));
check('storage failure is logged with a short reason code only',logged.some(t=>/запрос не выполнен: storage_500$/.test(t))&&!logged.some(t=>/webm|jpg|@/.test(t)));
console.log(`Passed ${count} Edge checks; no real network or accounts used`);
