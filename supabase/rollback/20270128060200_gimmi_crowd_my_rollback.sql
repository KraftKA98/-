-- Откат 20270128060200_gimmi_crowd_my: в «Моих группах» снова только созданные человеком.

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.row_json(c hochu_crowd_campaigns_v200, details boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with m as (select count(*) n from public.hochu_crowd_members_v200 where campaign_id = c.id),
 live as materialized (select b.*, gimmi_crowd.bid_state(b, c) state from public.hochu_crowd_bids_v200 b where b.campaign_id = c.id),
 best as (select min(b.unit_price) price from live b, m where b.state = 'ok' and b.min_buyers <= m.n)
 select jsonb_build_object('id',c.id,'title',c.title,'category',c.category,'city',c.city,'description',c.description,'target_size',c.target_size,'ends_at',c.ends_at,'status',c.status,'created_at',c.created_at,'wanted_price',c.wanted_price,'image_paths',c.image_paths,
 'creator',coalesce(c.creator_id=auth.uid(),false),'joined',exists(select 1 from public.hochu_crowd_members_v200 x where x.campaign_id=c.id and x.buyer_id=auth.uid()),'members',(select n from m),
 'best_price',(select price from best),
 'next_discount',(select jsonb_build_object('unit_price',b.unit_price,'min_buyers',b.min_buyers,'missing',b.min_buyers-m.n,'saving',case when best.price is not null then best.price-b.unit_price else null end) from live b cross join m cross join best where b.state='ok' and b.min_buyers>m.n and (best.price is null or b.unit_price<best.price) order by b.min_buyers,b.unit_price,b.id limit 1),
 'bids',case when details then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'seller_id',b.seller_id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'details',b.details,'created_at',b.created_at,'auto_open_enabled',b.auto_open_enabled,'low',b.state='low','seller_name',(select coalesce(nullif(btrim(p.display_name),''),'Продавец') from public.profiles p where p.id=b.seller_id)) order by b.unit_price,b.min_buyers) from live b where b.state in('ok','low')),'[]'::jsonb) else '[]'::jsonb end,
 'done',exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=c.id and d.status='completed'),
 'closed_bids',case when details and auth.uid() is not null then coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'min_buyers',b.min_buyers,'unit_price',b.unit_price,'reason',b.closed_reason,'closed_at',b.closed_at,'mine',b.seller_id=auth.uid()) order by b.closed_at desc) from live b where b.state='closed' and auth.uid() in(c.creator_id,b.seller_id)),'[]'::jsonb) else '[]'::jsonb end)
$function$;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();v_token uuid:=(p_data->>'token')::uuid;cid uuid;v_campaign public.hochu_crowd_campaigns_v200;old hochu_crowd_media_private.creations;paths text[];path text;price numeric;raw text;result jsonb;off integer:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));arch boolean:=coalesce((p_data->>'archive')::boolean,false);lim integer;
begin
 if a is not null and (not public.hochu_account_active_v10() or not hochu_deletion_private.allowed()) then raise exception 'Аккаунт недоступен' using errcode='42501';end if;
 if p_action='create' then
  if a is null or v_token is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
  perform pg_advisory_xact_lock(hashtextextended(a::text,200));
  select * into old from hochu_crowd_media_private.creations where owner_id=a and creations.token=v_token;
  if old.campaign_id is not null then return jsonb_build_object('id',old.campaign_id,'already_created',true,'submitted_data_changed',old.payload is distinct from p_data);end if;
  raw:=nullif(btrim(p_data->>'wanted_price'),'');
  if raw is not null and (raw!~'^[0-9]+(\.[0-9]{1,2})?$' or length(raw)>14) then raise exception 'Цена — рубли и не более двух знаков копеек';end if;
  price:=raw::numeric;if price is not null and (price<=0 or price>1000000000) then raise exception 'Цена должна быть больше нуля и не выше 1 000 000 000 ₽';end if;
  paths:=array(select value from jsonb_array_elements_text(coalesce(p_data->'image_paths','[]'::jsonb)));
  if cardinality(paths)>5 or cardinality(paths)<>(select count(distinct x) from unnest(paths)x) then raise exception 'Добавь не более пяти разных фотографий';end if;
  foreach path in array paths loop
   if split_part(path,'/',2)<>v_token::text or not hochu_crowd_media_private.can_write(path,false) or not exists(select 1 from storage.objects o where o.bucket_id='hochu-crowd-images-v43' and o.name=path and o.metadata->>'mimetype' in('image/jpeg','image/png','image/webp') and (o.metadata->>'size')~'^[0-9]+$' and (o.metadata->>'size')::bigint between 1 and 5242880) then raise exception 'Фото не загружено или недоступно' using errcode='42501';end if;
  end loop;
  cid:=public.hochu_crowd_create_v200(p_data->>'title',p_data->>'category',p_data->>'city',p_data->>'description',(p_data->>'target')::integer,(p_data->>'days')::integer);
  update public.hochu_crowd_campaigns_v200 set wanted_price=price,image_paths=paths where id=cid and creator_id=a;
  insert into hochu_crowd_media_private.creations values(a,v_token,cid,p_data);
  return jsonb_build_object('id',cid,'already_created',false);
 elsif p_action='detail' then
  select * into v_campaign from public.hochu_crowd_campaigns_v200 where id=(p_data->>'id')::uuid;
  if not hochu_crowd_media_private.visible(v_campaign) then raise exception 'Группа недоступна' using errcode='42501';end if;
  return hochu_crowd_media_private.row_json(v_campaign,true);
 elsif p_action='list' then
  return coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,true) order by c.created_at desc,c.id desc) from(select * from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) order by created_at desc,id desc limit 50)c),'[]'::jsonb);
 elsif p_action in('feed','my') then
  if p_action='my' and a is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
  lim:=case when p_action='feed' then 100 else 30 end;
  with found as(select x.* from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) and case when p_action='feed' then x.status='open' and x.ends_at>clock_timestamp() and not exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=x.id and d.status='completed') else x.creator_id=a and ((x.status='open' and x.ends_at>clock_timestamp())<>arch) end order by created_at desc,id desc offset off limit lim+1)
  select jsonb_build_object('items',coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,p_action='my') order by c.created_at desc,c.id desc) from(select * from found order by created_at desc,id desc limit lim)c),'[]'::jsonb),'more',(select count(*)>lim from found)) into result;return result;
 end if;raise exception 'Неизвестное действие';
end$function$;

drop function if exists gimmi_crowd.my(uuid, boolean, integer);
drop function if exists gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200);
drop function if exists gimmi_crowd.needs_reply(uuid, uuid);
