// No target user ID is accepted from the caller. Password or an intent-bound NEW Auth session is required.
import {verifiedSessionId,statusToken} from './reauth-core.mjs';
import {runDeletion,failCode} from './delete-core.mjs';
// 164.3.81 (аудит, п. 095): заголовки CORS ставит обёртка — отвечаем только адресам сайта, «*» убран.
import {serveWithCors} from '../_shared/cors.ts';
const json=(data,status=200)=>Response.json(data,{status});
serveWithCors(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204});if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY');if(!base||!service||!anon)return json({error:'Сервис временно недоступен'},503);
 const adminHeaders={apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'};
 // Новый аудит, п. 537: сбой шага — короткий код причины (шаг и код ответа), без имён файлов и почты.
 const rpc=async(action,data={})=>{let r;try{r=await fetch(base+'/rest/v1/rpc/hochu_delete_worker_v31',{method:'POST',headers:adminHeaders,body:JSON.stringify({p_action:action,p_data:data}),signal:AbortSignal.timeout(40000)})}catch(e){throw Error(failCode('db_'+action,e))}if(!r.ok){await r.body?.cancel();throw Error(failCode('db_'+action,r))}return r.json()};
 const removeFiles=async(bucket,paths)=>{let r;try{r=await fetch(base+'/storage/v1/object/'+encodeURIComponent(String(bucket)),{method:'DELETE',headers:adminHeaders,body:JSON.stringify({prefixes:paths}),signal:AbortSignal.timeout(30000)})}catch(e){throw Error(failCode('storage',e))}await r.body?.cancel();if(!r.ok)throw Error(failCode('storage',r))};
 const removeUser=async id=>{let r;try{r=await fetch(base+'/auth/v1/admin/users/'+id,{method:'DELETE',headers:adminHeaders,body:JSON.stringify({should_soft_delete:false}),signal:AbortSignal.timeout(20000)})}catch(e){throw Error(failCode('auth',e))}await r.body?.cancel();return {ok:r.ok,status:r.status}};
 // Один проход очереди — delete-core.mjs. Причина сбоя пишется в базу (release) и в журнал функции.
 const run=()=>runDeletion({rpc,removeFiles,removeUser,log:t=>console.error('hochu-delete-account-v31:',t)});
 // 164.3.88 (аудит, п. 192): файлы желаний и переписки, удалённых по сроку хранения. Очередь наполняет база, путь из запроса не принимается.
 const sweep=async()=>{const files=await rpc('trash');for(const bucket of [...new Set(files.map(x=>x.bucket))]){const paths=files.filter(x=>x.bucket===bucket).map(x=>x.path);await removeFiles(bucket,paths);await rpc('trash_ack',{files:paths.map(path=>({bucket,path}))})}};
 try{const body=await req.json();
  // The public tick cannot create jobs or select a victim. It only advances an already consented queue, rate-limited by SQL.
  if(body.op==='tick'){await run();await sweep();return json({accepted:true})}
  if(body.op==='status'){
   if(!/^[a-f\d-]{36}$/i.test(body.id||'')||!/^[a-f\d]{64}$/.test(body.token||''))return json({error:'Состояние недоступно'},404);
   const r=await fetch(base+'/rest/v1/rpc/hochu_delete_status_v31',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({p_id:body.id,p_token:body.token}),signal:AbortSignal.timeout(10000)});const state=r.ok?await r.json():null;return state?json(state):json({error:'Состояние недоступно'},404);
  }
  if(!['challenge','check_reauth','begin_reauthenticated','begin'].includes(body.op))return json({error:'Неизвестное действие'},400);
  const authorization=req.headers.get('authorization')||'';if(!authorization.startsWith('Bearer '))return json({error:'Войди заново'},401);
  const userResult=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,authorization},signal:AbortSignal.timeout(10000)});if(!userResult.ok)return json({error:'Сессия истекла. Войди заново.'},401);const current=await userResult.json();if(!current.id)return json({error:'Войди заново'},401);
  // v144: при включённой двухфакторной защите удаление начинается и подтверждается только после входа с кодом.
  if(body.op!=='check_reauth'){
   const mfa=await fetch(base+'/rest/v1/rpc/gimi_mfa_status_v144',{method:'POST',headers:{apikey:anon,authorization,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)});
   const level=mfa.ok?await mfa.json():null;if(level?.ok!==true)return json({error:'Для удаления аккаунта нужен код двухфакторной защиты. Войди заново и введи код из приложения.',mfa_required:true},403);
  }
  if(body.op!=='begin'){
   const sessionId=verifiedSessionId(authorization.slice(7));if(!sessionId)return json({error:'Войди заново, чтобы подтвердить удаление'},403);
   const token=body.op==='challenge'?Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join(''):body.token;
   if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||(body.op!=='challenge'&&!/^[a-f0-9-]{36}$/i.test(body.id||'')))return json({error:'Начни подтверждение заново'},400);
   if(body.op==='begin_reauthenticated'&&body.confirmation!=='УДАЛИТЬ')return json({error:'Подтверди удаление'},400);
   const action=body.op==='challenge'?'create':body.op==='check_reauth'?'check':'begin';
   const proof=await fetch(base+'/rest/v1/rpc/gimi_delete_reauth_v133',{method:'POST',headers:adminHeaders,body:JSON.stringify({p_action:action,p_data:{user_id:current.id,session_id:sessionId,id:body.id,token}}),signal:AbortSignal.timeout(15000)});
   if(!proof.ok){const detail=await proof.json().catch(()=>({}));return json({error:detail.code==='P0001'?'Слишком много попыток. Повтори позже.':'Подтверди новый вход в тот же аккаунт. Если подтверждение устарело — начни заново.'},detail.code==='P0001'?429:403)}
   const result=await proof.json();
   if(body.op==='challenge')return json({...result,token});
   if(body.op==='check_reauth')return json(result);
   if(typeof EdgeRuntime!=='undefined')EdgeRuntime.waitUntil(run());else await run();
   return json({accepted:true,id:result.id,token:await statusToken(token)});
  }
  if(body.confirmation!=='УДАЛИТЬ'||typeof body.password!=='string'||body.password.length<1||body.password.length>256)return json({error:'Подтверди удаление и введи текущий пароль'},400);
  if(!current.email)return json({error:'Используй подтверждение нового входа вместо пароля'},400);
  const passwordCheck=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({email:current.email,password:body.password}),signal:AbortSignal.timeout(15000)});
  const checked=passwordCheck.ok?await passwordCheck.json():null;if(!checked||checked.user?.id!==current.id)return json({error:'Не удалось подтвердить пароль. Проверь пароль или восстанови доступ.'},401);
  if(checked.access_token)await fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:anon,authorization:'Bearer '+checked.access_token},signal:AbortSignal.timeout(10000)}).catch(()=>{});
  const bytes=crypto.getRandomValues(new Uint8Array(32)),token=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');const job=await rpc('begin',{user_id:current.id,token});
  if(typeof EdgeRuntime!=='undefined')EdgeRuntime.waitUntil(run());else await run();
  return json({accepted:true,id:job.id,token});
 }catch(e){console.error('hochu-delete-account-v31: запрос не выполнен:',/^[a-z0-9_]{1,40}$/.test(String(e?.message||''))?e.message:'processing_step_failed');return json({error:'Не удалось выполнить запрос. Попробуй позже.'},400)}
},{'Cache-Control':'no-store'});
