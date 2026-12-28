-- ГИММИ: аудит 116, п. 668 — «Мои дела → Группы» показывает все группы человека.
-- Было: hochu_crowd_v43('my') отдавала только созданные человеком; группа, куда он вступил, была видна лишь в каталоге «Мои».
-- Стало: созданные, те, куда вступил, и те, где предложил цену; первыми — где ждут его ответа (поле needs_reply). Имён участников в ответе нет, как и раньше.
-- Совместимость: набор прежних полей и страницы по 30 не изменились; выложенный сайт просто покажет больше своих групп.

-- Человек ещё не ответил на идущее подтверждение: срок не вышел, он в составе покупки, решения нет.
set local lock_timeout = '2s';
create or replace function gimmi_crowd.needs_reply(p_campaign uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (select 1 from public.hochu_crowd_deals_v210 d
                   join public.hochu_crowd_deal_buyers_v214 b on b.deal_id = d.id and b.buyer_id = p_user
                  where d.campaign_id = p_campaign and d.status = 'confirming' and d.confirmation_deadline > now()
                    and not exists (select 1 from public.hochu_crowd_confirmations_v210 k where k.deal_id = d.id and k.buyer_id = p_user))
$function$;

-- Что в группе относится к самому зрителю: добавляется к карточке группы.
create or replace function gimmi_crowd.viewer(c public.hochu_crowd_campaigns_v200)
returns jsonb language sql stable security definer set search_path = '' as $function$
  select case when auth.uid() is null then '{}'::jsonb
    else jsonb_build_object('needs_reply', gimmi_crowd.needs_reply(c.id, auth.uid()),
      'confirming', exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = c.id and d.status = 'confirming')) end
$function$;

-- Все группы человека: созданные, те, куда вступил, и те, где он продавец с ценой (их и раньше показывало «Мои» в каталоге).
-- Сначала — где ждут его ответа, потом свои, потом где участвует, потом где предложил цену.
-- В архиве — где набор закончился или покупка состоялась и подтверждение не идёт.
create or replace function gimmi_crowd.my(p_user uuid, p_archive boolean, p_offset integer)
returns jsonb language sql stable security definer set search_path = '' as $function$
  with mine as (
    select x as c, gimmi_crowd.needs_reply(x.id, p_user) as wait, x.created_at, x.id,
           case when x.creator_id = p_user then 0 when m.buyer_id is not null then 1 else 2 end as part
      from public.hochu_crowd_campaigns_v200 x
      left join public.hochu_crowd_members_v200 m on m.campaign_id = x.id and m.buyer_id = p_user
     where (x.creator_id = p_user or m.buyer_id is not null
         or exists (select 1 from public.hochu_crowd_bids_v200 b where b.campaign_id = x.id and b.seller_id = p_user and b.closed_at is null))
       and hochu_crowd_media_private.visible(x) and not gimmi_v151_stars.is_star(x.id)
       and (exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = x.id and d.status = 'confirming')
         or (x.status = 'open' and x.ends_at > clock_timestamp()
             and not exists (select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id = x.id and d.status = 'completed'))) <> p_archive),
  found as (select mine.*, row_number() over (order by wait desc, part, created_at desc, id desc) as n
              from mine order by n offset p_offset limit 31)
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(f.c, true) order by f.n) from (select * from found order by n limit 30) f), '[]'::jsonb),
    'more', (select count(*) > 30 from found))
$function$;
revoke all on function gimmi_crowd.needs_reply(uuid, uuid), gimmi_crowd.viewer(public.hochu_crowd_campaigns_v200), gimmi_crowd.my(uuid, boolean, integer) from public, anon, authenticated;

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
 || gimmi_crowd.viewer(c)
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
 elsif p_action='my' then
  if a is null then raise exception 'Войди в аккаунт' using errcode='42501';end if;
  return gimmi_crowd.my(a,arch,off);
 elsif p_action='feed' then
  lim:=100;
  with found as(select x.* from public.hochu_crowd_campaigns_v200 x where hochu_crowd_media_private.visible(x) and x.status='open' and x.ends_at>clock_timestamp() and not exists(select 1 from public.hochu_crowd_deals_v210 d where d.campaign_id=x.id and d.status='completed') order by created_at desc,id desc offset off limit lim+1)
  select jsonb_build_object('items',coalesce((select jsonb_agg(hochu_crowd_media_private.row_json(c,false) order by c.created_at desc,c.id desc) from(select * from found order by created_at desc,id desc limit lim)c),'[]'::jsonb),'more',(select count(*)>lim from found)) into result;return result;
 end if;raise exception 'Неизвестное действие';
end$function$;
