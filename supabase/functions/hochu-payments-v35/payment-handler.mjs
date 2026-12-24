// ГИММИ: обработчик запросов функции hochu-payments-v35 (оплата через ЮKassa; приём оплаты выключен).
// Новый аудит, п. 532: обработчик вынесен из index.ts в чистый код без Deno — окружение и сеть передаются снаружи.
// Поэтому отказы проверяются целиком, с подставной ЮKassa и базой: supabase/tests/payments_v144_test.mjs
// (секрет в адресе уведомления, чужой заказ, чужой или пробный платёж, «успешно» без «оплачено», другая валюта).
// index.ts только подключает окружение Deno и CORS. Логика запросов не менялась.
import {providerUrl,verifiedPayment,paymentBody,shopMethods,payMethods,webhookAllowed} from './payment-core.mjs';
const reply=(data,status=200)=>Response.json(data,{status});
/** env(имя) — значение секрета функции; fetchFn — сетевой запрос; log — запись в журнал функции. */
export function paymentHandler(env,fetchFn=(...a)=>fetch(...a),log=(...a)=>console.error(...a)){
 // v144: список способов оплаты магазина запрашивается у ЮKassa (без списаний) и помнится 10 минут.
 let methodsCache={at:0,list:['bank_card'],known:false};
 return async req=>{
  if(req.method==='OPTIONS')return new Response('');if(req.method!=='POST')return reply({error:'POST required'},405);
  const base=env('SUPABASE_URL'),service=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY');
  const shop=env('YOOKASSA_SHOP_ID'),secret=env('YOOKASSA_SECRET_KEY'),mode=env('YOOKASSA_MODE'),enabled=env('HOCHU_BILLING_ENABLED')==='true',app=env('HOCHU_APP_URL'),webhookToken=env('YOOKASSA_WEBHOOK_TOKEN');
  const vat=Number(env('YOOKASSA_VAT_CODE')),taxString=env('YOOKASSA_TAX_SYSTEM_CODE'),tax=taxString?Number(taxString):null;
  let appUrl=null;try{appUrl=new URL(app||'');if(appUrl.protocol!=='https:'||appUrl.username||appUrl.password)appUrl=null}catch{/* ignore: адрес сайта не задан или неверен — оплата считается не настроенной */}
  // 164.3.86 (п. 220): коды НДС и системы налогообложения владелец задаёт явно — без них оплата не включается. На УСН «доходы» без НДС: YOOKASSA_TAX_SYSTEM_CODE=2, YOOKASSA_VAT_CODE=1.
  const configured=!!(base&&service&&anon&&shop&&secret&&['test','live'].includes(mode||'')&&appUrl&&webhookToken&&webhookToken.length>=32&&Number.isInteger(vat)&&vat>=1&&vat<=12&&tax!==null&&Number.isInteger(tax)&&tax>=1&&tax<=6);
  try{
   const raw=await req.text();if(raw.length>16000)return reply({error:'Request too large'},413);const b=JSON.parse(raw||'{}');
   const provider=async(path,method='GET',body,key)=>{const r=await fetchFn(providerUrl+path,{method,headers:{authorization:'Basic '+btoa(shop+':'+secret),'Content-Type':'application/json',...(key?{'Idempotence-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});if(!r.ok){const e=Error('provider_request_failed');e.providerStatus=r.status;throw e}return r.json()};
   const methods=async()=>{if(Date.now()-methodsCache.at<600000)return methodsCache;try{methodsCache={at:Date.now(),list:shopMethods(await provider('/me')),known:true}}catch{methodsCache={at:Date.now()-540000,list:['bank_card'],known:false}}return methodsCache};
   if(b.action==='status'){
    if(!(enabled&&configured))return reply({enabled:false,test:mode==='test',methods:[],sbp:false,message:'Оплата пока не подключена. Владелец настраивает ЮKassa и точные цены.'});
    const m=await methods();return reply({enabled:true,test:mode==='test',methods:m.list,sbp:m.list.includes('sbp'),methods_known:m.known,message:''});
   }
   if(!base||!service||!anon)return reply({error:'Сервис недоступен'},503);
   const rpc=async(name,args,token=service)=>{const r=await fetchFn(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:token===service?service:anon,authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('database_rejected');return r.json()};
   const sync=async(p,id)=>rpc('hochu_payment_sync_v35',{p_data:verifiedPayment(p,id,mode)});
   // A webhook is never trusted on its own. Fetch the authoritative payment from this shop.
   if(b.type==='notification'){
    if(!webhookAllowed(req.url,webhookToken))return reply({error:'Webhook forbidden'},403);
    if(!configured||!['payment.succeeded','payment.canceled','payment.waiting_for_capture','refund.succeeded'].includes(b.event))return reply({error:'Webhook unavailable'},503);
    let pid=b.object?.id;if(b.event==='refund.succeeded'){if(!/^[-a-f0-9]{36}$/.test(pid||''))return reply({error:'Invalid refund'},400);const refund=await provider('/refunds/'+pid);if(refund.status!=='succeeded')return reply({ok:true});pid=refund.payment_id}
    if(!/^[-a-f0-9]{36}$/.test(pid||''))return reply({error:'Invalid payment'},400);const payment=await provider('/payments/'+pid),id=payment.metadata?.hochu_order_id;if(!/^[-a-f0-9]{36}$/.test(id||''))return reply({error:'Unknown order'},400);await sync(payment,id);return reply({ok:true});
   }
   if(!['create','check'].includes(b.action)||!/^[-a-f0-9]{36}$/.test(b.id||''))return reply({error:'Unknown action'},400);
   const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token||token===anon||token===service)return reply({error:'Войдите в аккаунт'},401);
   const auth=await fetchFn(base+'/auth/v1/user',{headers:{apikey:anon,authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});if(!auth.ok)return reply({error:'Войдите заново'},401);const actor=await auth.json();if(!actor.id||!actor.email||!actor.email_confirmed_at)return reply({error:'Для оплаты подтвердите email аккаунта'},403);
   const context=await rpc('hochu_tariff_v35',{p_action:'get',p_data:{id:b.id}},token),order=context.order;if(order.user_id!==actor.id)return reply({error:'Заказ недоступен'},403);
   if(!configured)return reply({error:'ЮKassa пока не настроена'},503);
   if(b.action==='check'){if(!order.provider_id)return reply({status:order.status,test:order.provider_test});return reply(await sync(await provider('/payments/'+order.provider_id),order.id))}
   if(!enabled)return reply({error:'Приём оплаты пока выключен'},503);
   if(b.accept_terms!==true)return reply({error:'Подтвердите условия подключения и передачу email для чека'},400);
   // v144: если у аккаунта включена двухфакторная защита, платёж создаётся только после входа с кодом.
   const mfa=await rpc('gimi_mfa_status_v144',{},token);if(mfa?.ok!==true)return reply({error:'Для оплаты нужен код двухфакторной защиты. Выйдите и войдите заново, введя код из приложения.',mfa_required:true},403);
   // v144: способ оплаты. Старые версии сайта способ не передают — тогда он выбирается на странице ЮKassa, как раньше.
   let method=null;
   if(b.method!==undefined&&b.method!==null){
    if(!payMethods.includes(b.method))return reply({error:'Неизвестный способ оплаты'},400);
    if(b.method==='sbp'&&!(await methods()).list.includes('sbp'))return reply({error:'Оплата через СБП в магазине пока не подключена. Выберите оплату картой.',sbp_unavailable:true},400);
    method=await rpc('gimi_pay_method_v144',{p_order:order.id,p_method:b.method});
   }
   const prepared=await rpc('hochu_tariff_v35',{p_action:'prepare',p_data:{id:b.id}},token);
   method=prepared.pay_method_v144||null; // способ, закреплённый за заказом при первой попытке
   if(prepared.provider_id){const p=await provider('/payments/'+prepared.provider_id);return reply({...(await sync(p,prepared.id)),method:prepared.pay_method_v144||null})}
   const returnUrl=new URL(appUrl.href);returnUrl.searchParams.set('payment_order',prepared.id);returnUrl.hash='';
   let payment;
   try{payment=await provider('/payments','POST',paymentBody(prepared,actor.email,returnUrl.href,vat,tax,method),prepared.id)}
   catch(e){
    // ЮKassa однозначно отклонила запрос (платёж не создан): освобождаем попытку, чтобы можно было выбрать другой способ.
    if(method&&[400,403].includes(e?.providerStatus)){await rpc('gimi_pay_method_v144',{p_order:order.id,p_method:null}).catch(()=>{});if(method==='sbp'){methodsCache={at:0,list:['bank_card'],known:false};return reply({error:'ЮKassa не приняла оплату через СБП. Выберите оплату картой или попробуйте позже.',sbp_unavailable:true},400)}return reply({error:'ЮKassa не приняла платёж. Проверьте заказ и попробуйте ещё раз или обратитесь в поддержку.'},400)}
    throw e;
   }
   return reply({...(await sync(payment,prepared.id)),method});
  }catch(e){log('hochu-payments-v35',e instanceof Error?e.message:'error');return reply({error:'Не удалось подтвердить платёж. Не создавайте повторный заказ: обновите его статус или обратитесь в поддержку.'},502)}
 };
}
