import {makeIceConfig} from './ice-core.mjs';
// 164.3.36 (аудит, п. 095): адрес сайта в CORS — из общего списка ../_shared/cors.ts (секрет SITE_ORIGINS), не «*».
import { serveWithCors } from '../_shared/cors.ts';
const cors={};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
serveWithCors(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const authorization=req.headers.get('Authorization');if(!authorization?.startsWith('Bearer '))return reply({error:'Authentication required'},401);
 try{
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_ANON_KEY')!;
  const headers={Authorization:authorization,apikey:key,'Content-Type':'application/json'};
  const auth=await fetch(url+'/auth/v1/user',{headers,signal:AbortSignal.timeout(8000)});if(!auth.ok)return reply({error:'Authentication required'},401);
  const user=await auth.json();if(typeof user.id!=='string')return reply({error:'Authentication required'},401);
  const raw=await req.text();if(raw.length>1000)return reply({error:'Request too large'},413);
  const data=JSON.parse(raw);if(!['direct','offer'].includes(data.kind)||!/^[a-f\d-]{36}$/i.test(data.context_id||''))return reply({error:'Invalid chat'},400);
  const access=await fetch(url+'/rest/v1/rpc/hochu_calls_v38',{method:'POST',headers,body:JSON.stringify({p_action:'ice',p_data:{kind:data.kind,context_id:data.context_id}}),signal:AbortSignal.timeout(8000)});
  if(!access.ok)return reply({error:'Call unavailable'},403);
  const granted=await access.json();if(granted?.allowed!==true)return reply({error:'Call unavailable'},403);
  return reply(await makeIceConfig(user.id,Deno.env.get('TURN_URLS'),Deno.env.get('TURN_SHARED_SECRET')));
 }catch{return reply({error:'Call service unavailable'},503)}
});
