// Гимми 144: «Скачать мои данные». Чужой идентификатор не принимается: данные собираются только для владельца токена.
// Сбор и ограничение частоты (раз в 10 минут) — в SQL-функции gimi_data_export_v144 под токеном самого пользователя.
// 164.3.36 (аудит, п. 095): адрес сайта в CORS — из общего списка ../_shared/cors.ts (секрет SITE_ORIGINS), не «*».
import { serveWithCors } from '../_shared/cors.ts';
const cors={'Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const LINK_SECONDS=86400;
serveWithCors(async req=>{
 if(req.method==='OPTIONS')return new Response('',{headers:cors});if(req.method!=='POST')return json({error:'POST required'},405);
 const base=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY');if(!base||!service||!anon)return json({error:'Сервис временно недоступен'},503);
 try{
  const authorization=req.headers.get('authorization')||'',token=authorization.replace(/^Bearer\s+/i,'');
  if(!authorization.startsWith('Bearer ')||!token||token===anon||token===service)return json({error:'Войдите в аккаунт'},401);
  const who=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,authorization},signal:AbortSignal.timeout(10000)});if(!who.ok)return json({error:'Сессия истекла. Войдите заново.'},401);
  const actor=await who.json();if(!actor?.id)return json({error:'Войдите заново'},401);
  const r=await fetch(base+'/rest/v1/rpc/gimi_data_export_v144',{method:'POST',headers:{apikey:anon,authorization,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(40000)});
  if(!r.ok){const d=await r.json().catch(()=>({}));
   if(d?.hint==='rate_limited')return json({error:'Выгрузку можно запрашивать не чаще одного раза в 10 минут. Попробуйте чуть позже.',rate_limited:true},429);
   if(d?.hint==='mfa_required')return json({error:'Для выгрузки данных нужен код двухфакторной защиты. Войдите заново и введите код из приложения.',mfa_required:true},403);
   console.error('gimi-data-export-v144','database',r.status,d?.code||'');return json({error:'Не удалось собрать данные. Попробуйте позже или напишите в поддержку.'},502)}
  const data=await r.json();
  // Ссылки на собственные файлы пользователя. Путь каждого файла обязан начинаться с его идентификатора.
  const files=(Array.isArray(data._files)?data._files:[]).filter((f:any)=>typeof f?.bucket==='string'&&typeof f?.path==='string'&&f.path.startsWith(actor.id+'/'));delete data._files;
  const admin={apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'},links:any[]=[];
  for(const bucket of [...new Set(files.map((f:any)=>f.bucket))]){
   const own=files.filter((f:any)=>f.bucket===bucket);let signed:any[]=[];
   try{const s=await fetch(base+'/storage/v1/object/sign/'+encodeURIComponent(bucket as string),{method:'POST',headers:admin,body:JSON.stringify({expiresIn:LINK_SECONDS,paths:own.map((f:any)=>f.path)}),signal:AbortSignal.timeout(20000)});if(s.ok)signed=await s.json()}catch{/* файл останется в списке без ссылки */}
   for(const f of own){const hit=Array.isArray(signed)?signed.find((x:any)=>x?.path===f.path&&!x.error):null,rel=hit?.signedURL||hit?.signedUrl;
    links.push({'хранилище':bucket,'файл':f.path.split('/').pop(),'загружен':f.created_at,'размер, байт':f.size??null,'ссылка':rel?base+'/storage/v1'+rel:null})}
  }
  const now=new Date();
  const out={
   'О файле':{'сервис':'ГИММИ','что это':'Копия ваших данных из сервиса ГИММИ: профиль, желания, предложения, сделки, сообщения в чатах с вашим участием, отзывы, избранное, сохранённые поиски и продавцы, заказы тарифов, согласия и ваши файлы.','дата выгрузки':now.toISOString(),
    'как читать':'Файл в формате JSON: его открывает любой текстовый редактор или браузер. Названия разделов — на русском. Раздел «Прочие записи» содержит дополнительные записи аккаунта под техническими названиями.',
    'чего здесь нет':'Телефонов и адресов почты других пользователей, служебных ключей и внутренних данных платёжной системы.',
    'ссылки на файлы':'Ссылки в разделе «Мои файлы» действуют 24 часа с момента выгрузки. Не передавайте их посторонним.',
    'вопросы':'гими@гими.рф или раздел «Поддержка» в профиле'},
   ...data,
   'Мои файлы':links};
  return json(out);
 }catch(e){console.error('gimi-data-export-v144',e instanceof Error?e.message:'error');return json({error:'Не удалось выполнить запрос. Попробуйте позже.'},500)}
});
