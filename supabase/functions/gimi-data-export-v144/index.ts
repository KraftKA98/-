// Гимми 144: «Скачать мои данные». Чужой идентификатор не принимается: данные собираются только для владельца токена.
// Сбор и ограничение частоты (раз в 10 минут) — в SQL-функции gimi_data_export_v144 под токеном самого пользователя.
// 164.3.36 (аудит, п. 095): адрес сайта в CORS — из общего списка ../_shared/cors.ts (секрет SITE_ORIGINS), не «*».
// Новый аудит, п. 529: чей файл, решает база (чеки и фото спора лежат в папке сделки и теперь попадают в выгрузку);
// у файла без ссылки написана причина; хранилище не ответило ни разу — ошибка, а попытка возвращается
// (gimmi_export_again); сбой пишется в журнал функции; тексты на «ты». Сборка списка — export-core.mjs.
import { serveWithCors } from '../_shared/cors.ts';
import { about, linkFiles, ownFiles, T } from './export-core.mjs';
const cors={'Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const LINK_SECONDS=86400;
serveWithCors(async req=>{
 if(req.method==='OPTIONS')return new Response('',{headers:cors});if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY');if(!base||!service||!anon)return json({error:T.down},503);
 try{
  const authorization=req.headers.get('authorization')||'',token=authorization.replace(/^Bearer\s+/i,'');
  if(!authorization.startsWith('Bearer ')||!token||token===anon||token===service)return json({error:T.login},401);
  const who=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,authorization},signal:AbortSignal.timeout(10000)});if(!who.ok)return json({error:T.expired},401);
  const actor=await who.json();if(!actor?.id)return json({error:T.again},401);
  const r=await fetch(base+'/rest/v1/rpc/gimi_data_export_v144',{method:'POST',headers:{apikey:anon,authorization,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(40000)});
  if(!r.ok){const d=await r.json().catch(()=>({}));
   if(d?.hint==='maintenance')return json({error:'Идут работы. Выгрузка своих данных будет доступна после завершения работ.',maintenance:true},503);
   if(d?.hint==='rate_limited')return json({error:T.rate,rate_limited:true},429);
   if(d?.hint==='mfa_required')return json({error:T.mfa,mfa_required:true},403);
   console.error('gimi-data-export-v144','database',r.status,d?.code||'');return json({error:T.database},502)}
  const data=await r.json();
  // Файлы человека: список целиком от базы — она отдаёт только загруженное им самим.
  const {files,more}=ownFiles(data._files);delete data._files;
  const admin={apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'};
  const sign=async(bucket:string,paths:string[])=>{
   const s=await fetch(base+'/storage/v1/object/sign/'+encodeURIComponent(bucket),{method:'POST',headers:admin,body:JSON.stringify({expiresIn:LINK_SECONDS,paths}),signal:AbortSignal.timeout(15000)});
   if(!s.ok)throw new Error('storage_'+s.status);return await s.json()};
  // В журнал — только корзина, число файлов и код: без путей и имён файлов.
  const {links,made,down}=await linkFiles(files,sign,base,(bucket:string,count:number,why:string)=>console.error('gimi-data-export-v144','storage',bucket,count,why));
  if(files.length&&!made&&down){
   // Ни одной ссылки: возвращаем попытку, чтобы человек не ждал 10 минут из-за сбоя хранилища. Прежняя база функции не знает — тогда ждать придётся.
   let back=false;
   try{const u=await fetch(base+'/rest/v1/rpc/gimmi_export_again',{method:'POST',headers:admin,body:JSON.stringify({p_user:actor.id}),signal:AbortSignal.timeout(10000)});back=u.ok&&(await u.json())===true;
    if(!u.ok)console.error('gimi-data-export-v144','again',u.status)}catch(e){console.error('gimi-data-export-v144','again',e instanceof Error?e.name:'error')}
   return json({error:back?T.filesRetry:T.filesLater,storage_failed:true,retry:back},503)}
  return json({'О файле':about(new Date(),more),...data,'Мои файлы':links});
 }catch(e){console.error('gimi-data-export-v144',e instanceof Error?e.message:'error');return json({error:T.failed},500)}
});
