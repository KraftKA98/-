-- Откат 20270126060100_gimmi_offer_edit: прежние проверки предложения, функция правки и журнал правок убираются.
-- Уже изменённые цены и тексты предложений остаются как есть (история — hochu_comfort_private.offer_history).
CREATE OR REPLACE FUNCTION hochu_auction_private.guard_offer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.requests%rowtype; a hochu_auction_private.auctions%rowtype; best numeric; again boolean := false;
begin
 if tg_op='UPDATE' and coalesce(pg_catalog.current_setting('gimmi.auction_undo', true), '')='on' then return new; end if;
 if auth.uid() is null or new.seller_id is distinct from auth.uid() or not public.hochu_account_active_v10() then
  raise exception 'Требуется активный аккаунт продавца' using errcode='42501';
 end if;
 -- Request row is the common lock for start, insert, lower, close and select.
 select * into r from public.requests where id=new.request_id for update;
 if not found or r.status<>'open' or r.is_hidden or r.buyer_id=auth.uid()
  or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then
  raise exception 'Желание недоступно для предложений' using errcode='42501';
 end if;
 select * into a from hochu_auction_private.auctions where request_id=r.id;
 if tg_op='UPDATE' then
  if a.request_id is null then raise exception 'Изменение цены доступно только в торгах';end if;
  if row(new.id,new.request_id,new.seller_id,new.description,new.created_at) is distinct from row(old.id,old.request_id,old.seller_id,old.description,old.created_at) then
   raise exception 'В торгах можно менять только цену' using errcode='42501';
  end if;
  again:=exists(select 1 from hochu_auction_private.withdrawn w where w.offer_id=old.id);
  if new.price>=old.price and not again then raise exception 'Новая цена должна быть ниже твоей предыдущей';end if;
 end if;
 if a.request_id is null then return new;end if;
 if clock_timestamp()>=a.ends_at then raise exception 'Торги завершены. Новые ставки не принимаются';end if;
 if new.price is null or not(new.price between 1 and 1000000000) or new.price<>trunc(new.price,2) then
  raise exception 'Цена — от 1 до 1 000 000 000 ₽, не более двух знаков после запятой';
 end if;
 select min(o.price) into best from public.offers o where o.request_id=r.id
  and hochu_auction_private.counts(o.id,o.seller_id,r.buyer_id);
 if (best is null and new.price>r.budget) or (best is not null and new.price>best-a.min_step) then
  raise exception 'Цена должна быть не выше % ₽',coalesce(best-a.min_step,r.budget) using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':auction',0));
 if (select count(*) from hochu_auction_private.bid_events where seller_id=auth.uid() and created_at>clock_timestamp()-interval '1 hour')>=30 then
  raise exception 'Не более 30 ставок в час. Попробуй позже';
 end if;
 return new;
end;$function$;

CREATE OR REPLACE FUNCTION hochu_trade_private.offer_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare ends timestamptz;begin
 if tg_op='UPDATE' and new.valid_until is distinct from old.valid_until then raise exception 'Срок предложения фиксируется при отправке';end if;
 if tg_op='INSERT' and new.valid_until is not null then
  if new.valid_until<=clock_timestamp() or new.valid_until>clock_timestamp()+interval '90 days' then raise exception 'Срок предложения должен быть в будущем, не дальше 90 дней';end if;
  select ends_at into ends from hochu_auction_private.auctions where request_id=new.request_id;
  if ends is not null and new.valid_until<ends then raise exception 'Цена должна действовать как минимум до окончания торгов';end if;
 end if;return new;
end$function$;

CREATE OR REPLACE FUNCTION hochu_trade_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();rid uuid:=(p_data->>'request_id')::uuid;oid uuid:=(p_data->>'offer_id')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;sid uuid:=(p_data->>'seller_id')::uuid;r public.requests;o public.offers;d public.deals;f hochu_trade_private.feedback;w hochu_trade_private.watches;v hochu_trade_private.voices;reason text;pnote text;target numeric;flag boolean;result jsonb;p text;meta jsonb;mime text;bytes bigint;duration integer;mid uuid;finger text;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action='meta' then
  if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 предложений';end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'valid_until',x.valid_until,'quantity',x.quantity,'feedback',case when x.active then jsonb_build_object('reason',x.reason,'note',x.note) end,'again',(select jsonb_build_object('answer',pa.answer,'at',coalesce(pa.answered_at,pa.asked_at)) from gimmi_market.price_asks pa where pa.offer_id=x.id))) from(
   select ofr.id,coalesce(ren.valid_until,ofr.valid_until) as valid_until,req.quantity,fb.active,fb.reason,fb.note
   from public.offers ofr join public.requests req on req.id=ofr.request_id
   left join hochu_trade_private.feedback fb on fb.offer_id=ofr.id
   left join hochu_trade_private.renewals ren on ren.offer_id=ofr.id
   where ofr.id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))
   and a in(ofr.seller_id,req.buyer_id) and not req.is_hidden and hochu_calls_private.allowed_pair(ofr.seller_id,req.buyer_id)
  )x),'[]'::jsonb);
 elsif p_action='renew' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if o.seller_id is distinct from a or r.status<>'open' or r.is_hidden or not hochu_calls_private.allowed_pair(a,r.buyer_id) or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then raise exception 'Подтверждение цены недоступно' using errcode='42501';end if;
  if coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until) is null or coalesce((select valid_until from hochu_trade_private.renewals where offer_id=oid),o.valid_until)>clock_timestamp() then raise exception 'Срок текущей цены ещё не истёк';end if;
  if (p_data->>'valid_until')::timestamptz<=clock_timestamp() or (p_data->>'valid_until')::timestamptz>clock_timestamp()+interval '90 days' or p_data->>'valid_until' is null then raise exception 'Укажи будущую дату, не дальше 90 дней';end if;
  insert into hochu_trade_private.renewals values(oid,(p_data->>'valid_until')::timestamptz) on conflict(offer_id) do update set valid_until=excluded.valid_until;
  update gimmi_market.price_asks set answer=true,answered_at=now() where offer_id=oid and answer is distinct from true;
  perform hochu_trade_private.check_price(oid);return '{}'::jsonb;
 elsif p_action in('note_get','note_set') then
  if sid=a or not(exists(select 1 from public.offers ofr join public.requests req on req.id=ofr.request_id where ofr.seller_id=sid and req.buyer_id=a) or exists(select 1 from hochu_trade_private.notes where user_id=a and seller_id=sid)) then raise exception 'Продавец недоступен' using errcode='42501';end if;
  if p_action='note_set' then pnote:=btrim(coalesce(p_data->>'note',''));if char_length(pnote)>1000 then raise exception 'До 1000 символов';end if;if pnote='' then delete from hochu_trade_private.notes where user_id=a and seller_id=sid;else insert into hochu_trade_private.notes values(a,sid,pnote) on conflict(user_id,seller_id) do update set note=excluded.note;end if;end if;
  return jsonb_build_object('note',coalesce((select note from hochu_trade_private.notes where user_id=a and seller_id=sid),''));
 elsif p_action='feedback' then
  select * into o from public.offers where id=oid;select * into r from public.requests where id=o.request_id for update;
  if r.buyer_id is distinct from a or r.is_hidden or not hochu_calls_private.allowed_pair(a,o.seller_id) or exists(select 1 from public.deals where request_id=r.id and deals.status<>'cancelled') then raise exception 'Отказ сейчас недоступен' using errcode='42501';end if;
  flag:=coalesce((p_data->>'active')::boolean,true);reason:=coalesce(p_data->>'reason','unspecified');pnote:=btrim(coalesce(p_data->>'note',''));if reason not in('price','model','delivery','other','unspecified','mistake') or char_length(pnote)>300 then raise exception 'Проверь причину и комментарий';end if;
  select * into f from hochu_trade_private.feedback where offer_id=oid;
  insert into hochu_trade_private.feedback(offer_id,buyer_id,reason,note,active) values(oid,a,reason,pnote,flag) on conflict(offer_id) do update set reason=excluded.reason,note=excluded.note,active=excluded.active,updated_at=clock_timestamp();
  if exists(select 1 from hochu_auction_private.auctions where request_id=r.id) and flag is distinct from coalesce(f.active,false) then
   insert into hochu_auction_private.bid_marks(request_id,offer_id,kind,price,reason,note)
   values(r.id,o.id,case when flag then 'rejected' else 'restored' end,o.price,case when not flag then '' else case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end end,case when flag then pnote else '' end);
   update hochu_auction_private.auctions set revision=revision+1 where request_id=r.id;
  end if;
  if flag and (f.notified_at is null or f.notified_at<clock_timestamp()-interval '24 hours') then
   insert into public.notifications(recipient_id,request_id,offer_id,title,body) values(o.seller_id,r.id,o.id,'Покупатель отклонил предложение',case reason when 'price' then 'Не подошла цена' when 'model' then 'Не подошла модель или характеристики' when 'delivery' then 'Не подошли условия получения' when 'other' then 'Другая причина' when 'mistake' then 'Цена похожа на ошибку' else 'Причина не указана' end||case when pnote<>'' then ': '||pnote else '' end);
   update hochu_trade_private.feedback set notified_at=clock_timestamp() where offer_id=oid;
  end if;return '{}'::jsonb;
 elsif p_action in('watch_get','watch_set','stats') then
  select * into r from public.requests where id=rid;if r.buyer_id is distinct from a or r.is_hidden then raise exception 'Желание недоступно' using errcode='42501';end if;
  if p_action='stats' then
   return jsonb_build_object(
    'views',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id)),
    'offered_after_view',(select count(*) from hochu_guidance_private.seller_views sv where sv.request_id=rid and hochu_calls_private.allowed_pair(a,sv.viewer_id) and exists(select 1 from public.offers ofr where ofr.request_id=rid and ofr.seller_id=sv.viewer_id and ofr.created_at>=sv.seen_at)),
    'offers',(select count(*) from public.offers ofr where ofr.request_id=rid and hochu_calls_private.allowed_pair(a,ofr.seller_id)),
    'selected',(select count(*) from public.deals dl where dl.request_id=rid and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)),
    'completed',(select count(*) from public.deals dl where dl.request_id=rid and dl.status='completed' and hochu_calls_private.allowed_pair(dl.buyer_id,dl.seller_id)));
  end if;
  if p_action='watch_set' then
   target:=(p_data->>'threshold')::numeric;flag:=coalesce((p_data->>'enabled')::boolean,true);if target is null or target<=0 or target>1000000000 or target<>trunc(target,2) then raise exception 'Укажи сумму от 0,01 до 1 000 000 000 ₽';end if;
   insert into hochu_trade_private.watches values(rid,a,target,flag,1) on conflict(request_id) do update set threshold=excluded.threshold,enabled=excluded.enabled,generation=case when watches.threshold is distinct from excluded.threshold or not watches.enabled and excluded.enabled then watches.generation+1 else watches.generation end;
   for oid in select id from public.offers where request_id=rid order by price,id loop perform hochu_trade_private.check_price(oid);end loop;
  end if;
  select * into w from hochu_trade_private.watches where request_id=rid;return jsonb_build_object('threshold',w.threshold,'enabled',coalesce(w.enabled,false));
 elsif p_action='handover' then
  select * into d from public.deals where id=(p_data->>'deal_id')::uuid and a in(buyer_id,seller_id);if d.id is null or not hochu_comfort_private.access('offer',d.offer_id,a) then raise exception 'Сделка недоступна' using errcode='42501';end if;
  select * into r from public.requests where id=d.request_id;select * into o from public.offers where id=d.offer_id;
  return jsonb_build_object('quantity',d.quantity,'price',coalesce(d.offer_price,o.price),'was',gimmi_market.deal_was(d.id),'description',coalesce(d.offer_description,o.description),'city',r.city,'category',r.category,'offer_id',d.offer_id,'schedule',public.hochu_guidance_v32('get',jsonb_build_object('deal_id',d.id)));
 elsif p_action in('voice_send','voice_meta') then
  if not hochu_comfort_private.access(k,ctx,a) and not (p_action='voice_meta' and gimmi_market.own_chat(k,ctx,a)) then raise exception 'Переписка недоступна' using errcode='42501';end if;
  if p_action='voice_meta' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>200 then raise exception 'До 200 сообщений';end if;
   return coalesce((select jsonb_agg(jsonb_build_object('message_id',x.message_id,'path',x.path,'mime',x.mime,'duration_ms',x.duration_ms,'size',x.size)) from hochu_trade_private.voices x where x.kind=k and x.context_id=ctx and x.message_id in(select value::uuid from jsonb_array_elements_text(p_data->'ids'))),'[]'::jsonb);
  end if;
  p:=p_data->>'path';duration:=(p_data->>'duration_ms')::integer;finger:=md5(jsonb_build_array(coalesce(p_data->>'body',''),p_data->>'reply_id')::text);
  if split_part(p,'/',1)<>a::text or split_part(p,'/',2)<>k or split_part(p,'/',3)<>ctx::text then raise exception 'Неверное вложение' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended('voice:'||p,0));select * into v from hochu_trade_private.voices where path=p;
  if found then if v.owner_id<>a or v.fingerprint<>finger then raise exception 'Запись уже отправлена с другой подписью';end if;return jsonb_build_object('id',v.message_id);end if;
  if not hochu_trade_private.voice_access(p,'write') or duration is null or duration not between 1 and 180000 then raise exception 'Нужна запись до трёх минут';end if;
  select metadata into meta from storage.objects where bucket_id='hochu-voice-v55' and name=p;mime:=lower(meta->>'mimetype');bytes:=(meta->>'size')::bigint;
  if mime is null or mime not in('audio/webm','audio/ogg','audio/mp4') or bytes is null or bytes not between 1 and 10485760 or (split_part(p,'.',2)='m4a' and mime<>'audio/mp4') or (split_part(p,'.',2)='webm' and mime<>'audio/webm') or (split_part(p,'.',2)='ogg' and mime<>'audio/ogg') then raise exception 'Файл записи не найден или имеет неверный формат';end if;
  result:=public.hochu_comfort_v54('send',jsonb_build_object('kind',k,'context_id',ctx,'token',p_data->>'token','reply_id',p_data->>'reply_id','body',coalesce(nullif(btrim(p_data->>'body'),''),'🎤 Голосовое сообщение')));mid:=(result->>'id')::uuid;
  insert into hochu_trade_private.voices values(k,ctx,mid,a,p,mime,bytes,duration,finger);return jsonb_build_object('id',mid);
 end if;
 raise exception 'Неизвестное действие';
end$function$;

drop function if exists public.gimmi_offer_edit(uuid, jsonb);
drop function if exists gimmi_market.offer_edit_view(uuid);
drop table if exists gimmi_market.offer_edits;
