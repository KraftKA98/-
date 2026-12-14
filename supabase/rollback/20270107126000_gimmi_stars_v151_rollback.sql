-- ГИММИ 151 · откат CL-017 «Созвездия» + CL-022 групповые предложения (20270107126000_gimmi_stars_v151.sql).
-- Возвращает прежние функции «Толпой», снимает свои триггеры и удаляет свою схему gimmi_v151_stars.
-- Кампании-созвездия не удаляются (в них участие покупателей и ступени продавцов), открытые — закрываются;
-- история сделок «Толпой» сохраняется.

do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then delete from gimmi_ops_v151.tasks where name = 'stars_detect_v151'; end if;
end $$;

do $$ begin
  if to_regclass('gimmi_v151_stars.stars') is not null then
    update public.hochu_crowd_campaigns_v200 c set status = 'closed' from gimmi_v151_stars.stars s where s.campaign_id = c.id and c.status = 'open';
  end if;
end $$;

drop trigger if exists zzz_stars_wish_v151 on public.requests;
drop trigger if exists a_stars_guard_member_v151 on public.hochu_crowd_members_v200;
drop trigger if exists zz_stars_member_gone_v151 on public.hochu_crowd_members_v200;
drop trigger if exists a_stars_guard_bid_v151 on public.hochu_crowd_bids_v200;
drop trigger if exists a_stars_guard_deal_v151 on public.hochu_crowd_deals_v210;
drop trigger if exists zz_stars_deal_opened_v151 on public.hochu_crowd_deals_v210;

-- Прежние определения (из снимка baseline-v150.1).
CREATE OR REPLACE FUNCTION gimi_buyer_private.count_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare owner_id uuid;item uuid;kind_name text;state jsonb;begin
 if tg_table_schema='public' and tg_table_name='requests' then owner_id:=new.buyer_id;item:=new.id;kind_name:='wish';elsif tg_table_schema='public' then owner_id:=new.creator_id;item:=new.id;kind_name:='crowd';else owner_id:=new.author_id;item:=new.id;kind_name:='kindness';end if;
 if auth.uid() is not null and auth.uid()<>owner_id then raise exception 'Публикация доступна только автору' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text||':publication-v58',0));
 if exists(select 1 from gimi_buyer_private.publications p where p.kind=kind_name and p.item_id=item) then raise exception 'Идентификатор публикации уже использован';end if;
 state:=gimi_buyer_private.quota(owner_id);if (state->>'remaining')::bigint<=0 then raise exception 'Лимит публикаций исчерпан. Откройте «Подписка покупателя» в профиле. Покупки, Толпой и помощь считаются вместе.' using errcode='P0001';end if;
 insert into gimi_buyer_private.publications(user_id,kind,item_id,paid_order_id) values(owner_id,kind_name,item,(state->>'order_id')::uuid);return new;
end$function$;

CREATE OR REPLACE FUNCTION hochu_crowd_media_private.visible(c public.hochu_crowd_campaigns_v200)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select c.id is not null and exists(select 1 from auth.users where id=c.creator_id) and not exists(select 1 from public.hochu_suspensions where user_id=c.creator_id) and not exists(select 1 from hochu_deletion_private.markers where user_id=c.creator_id) and (auth.uid() is null or c.creator_id=auth.uid() or not hochu_workspace_private.blocked(auth.uid(),c.creator_id))$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_list_v200()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

SELECT COALESCE(
  jsonb_agg(
    jsonb_build_object(
      'id', c.id,
      'title', c.title,
      'category', c.category,
      'city', c.city,
      'description', c.description,
      'target_size', c.target_size,
      'ends_at', c.ends_at,
      'status', c.status,
      'created_at', c.created_at,

      'members', (
        SELECT count(*)
        FROM public.hochu_crowd_members_v200 m
        WHERE m.campaign_id = c.id
      ),

      'joined', COALESCE((
        SELECT EXISTS(
          SELECT 1
          FROM public.hochu_crowd_members_v200 m
          WHERE m.campaign_id = c.id
            AND m.buyer_id = auth.uid()
        )
      ), false),

      'creator',
        c.creator_id = auth.uid(),

      'bids', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', b.id,
            'seller_id', b.seller_id,
            'min_buyers', b.min_buyers,
            'unit_price', b.unit_price,
            'details', b.details,
            'created_at', b.created_at,
            'auto_open_enabled',
              b.auto_open_enabled
          )
          ORDER BY
            b.unit_price ASC,
            b.min_buyers ASC
        )
        FROM public.hochu_crowd_bids_v200 b
        WHERE b.campaign_id = c.id
          AND NOT EXISTS (
            SELECT 1
            FROM public.hochu_suspensions s
            WHERE s.user_id = b.seller_id
          )
      ), '[]'::jsonb)

    )
    ORDER BY c.created_at DESC
  ),
  '[]'::jsonb
)
FROM (
  SELECT *
  FROM public.hochu_crowd_campaigns_v200
  ORDER BY created_at DESC
  LIMIT 50
) c;

$function$;

CREATE OR REPLACE FUNCTION public.hochu_crowd_v43(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$select hochu_crowd_media_private.api(p_action,p_data)$function$;


drop function if exists public.gimmi_stars_v151(text, jsonb);
-- Данные не удаляются: схема gimmi_v151_stars переименовывается в архивную (gimmi_v151_stars_archive_<дата>), доступ клиентов к ней закрыт.
-- Повторное применение миграции создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_v151_stars_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_v151_stars') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_v151_stars', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;
