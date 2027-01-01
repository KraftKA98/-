-- Откат 20270201100300_gimmi_files. Маленькие копии, уже лежащие в хранилище, отправляются в корзину файлов: их уберёт обычная очистка.
set local lock_timeout = '2s';
drop trigger if exists zz_small_gone on storage.objects;
drop trigger if exists gimmi_need_check on hochu_service_private.chat_files;
drop trigger if exists gimmi_need_check on hochu_trade_private.voices;
insert into gimmi_ops_v151.file_trash (bucket, path) select o.bucket_id, o.name from storage.objects o
 where o.bucket_id = 'hochu-request-images' and o.name ~ '-s\.[a-z]+$' on conflict do nothing;
delete from gimmi_v156_private.flags where key in ('chat_file_check', 'photo_small');
CREATE OR REPLACE FUNCTION public.gimmi_file_owned(p_bucket text, p_name text, p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p_user is not null
     and p_bucket in ('hochu-deal-evidence-v26', 'gimmi-docs-v151', 'gimi-corp-files-v145', 'hochu-social-v27')
     and exists (select 1 from storage.objects o
                  where o.bucket_id = p_bucket and o.name = p_name
                    and (o.owner = p_user or o.owner_id = p_user::text)
                    and coalesce(o.created_at, now()) > now() - interval '1 hour');
$function$;
CREATE OR REPLACE FUNCTION public.gimmi_photo_slot(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(p_name ~ case
           when p_bucket = 'hochu-avatars' then
             '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
           when p_bucket in ('hochu-request-images', 'hochu-offer-images') then
             '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
         end, false)
     and (select count(*) from storage.objects o
           where o.bucket_id = p_bucket and o.name like regexp_replace(p_name, '[^/]+$', '') || '%' and o.name <> p_name
             and (coalesce(o.created_at, now()) > now() - interval '24 hours' or gimmi_ops_v151.photo_bound(o.bucket_id, o.name))) < 20;
$function$;
CREATE OR REPLACE FUNCTION gimi_private.protect_bound_image_v133()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_bucket text; v_name text; v_bound boolean := false;
begin
  if coalesce(auth.jwt()->>'role', '') not in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'UPDATE' and new.bucket_id is not distinct from old.bucket_id and new.name is not distinct from old.name
     and new.version is not distinct from old.version and new.metadata is not distinct from old.metadata then return new; end if;
  if tg_op = 'INSERT' then v_bucket := new.bucket_id; v_name := new.name;
  else v_bucket := old.bucket_id; v_name := old.name; end if;
  -- Serialize client writes with the final mark, including the lease-expiry boundary.
  perform 1 from gimi_private.image_locks_v133 where bucket=v_bucket and name=v_name for update;
  if exists(select 1 from gimi_private.image_locks_v133 where bucket=v_bucket and name=v_name and expires_at>clock_timestamp()) then
    raise exception 'Фотография проверяется. Повтори действие позже.' using errcode = '42501';
  end if;
  case v_bucket
    when 'hochu-request-images' then select exists(select 1 from public.requests where v_name = any(image_paths)) into v_bound;
    when 'hochu-offer-images' then select exists(select 1 from public.offer_images where path = v_name) into v_bound;
    when 'hochu-crowd-images-v43' then select exists(select 1 from public.hochu_crowd_campaigns_v200 where v_name = any(image_paths)) into v_bound;
    when 'hochu-avatars' then select exists(select 1 from public.profiles where avatar_path = v_name) into v_bound;
    else null;
  end case;
  if v_bound then raise exception 'Сначала удали фотографию из карточки или загрузи новую под другим именем' using errcode = '42501'; end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $function$;
CREATE OR REPLACE FUNCTION gimmi_ops_v151.photo_bound(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case p_bucket
           when 'hochu-request-images' then exists (select 1 from public.requests r where p_name = any (r.image_paths))
           when 'hochu-offer-images' then exists (select 1 from public.offer_images i where i.path = p_name)
           when 'hochu-crowd-images-v43' then exists (select 1 from public.hochu_crowd_campaigns_v200 c where p_name = any (c.image_paths))
           when 'hochu-avatars' then exists (select 1 from public.profiles p where p.avatar_path = p_name)
           -- Путь файла заказа: человек/желание/номер. По желанию и ищем: его заказ или предложение к нему (п. 856).
           when 'gimi-corp-files-v145' then p_name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' and (
             exists (select 1 from gimi_v145_private.corp_requests c where c.request_id::text = split_part(p_name, '/', 2)
                        and c.files @> jsonb_build_array(jsonb_build_object('path', p_name)))
             or exists (select 1 from gimi_v145_private.corp_offers c where c.file ->> 'path' = p_name))
           else false end
      or exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = p_bucket and h.path = p_name);
$function$;
CREATE OR REPLACE FUNCTION gimmi_ops_v151.photo_orphans(p_kind text DEFAULT 'unchecked'::text, p_limit integer DEFAULT 500)
 RETURNS TABLE(bucket text, path text, created_at timestamp with time zone, bytes bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select o.bucket_id, o.name, o.created_at, (o.metadata ->> 'size')::bigint
    from storage.objects o
   where o.created_at < now() - interval '24 hours'
     and case p_kind
           when 'unchecked' then o.bucket_id in ('hochu-request-images', 'hochu-offer-images', 'hochu-avatars')
                                 and not gimi_private.image_is_checked_v116(o.bucket_id, o.name)
           when 'avatars' then o.bucket_id = 'hochu-avatars'
           when 'corp' then o.bucket_id = 'gimi-corp-files-v145'
           else false end
     and not gimmi_ops_v151.photo_bound(o.bucket_id, o.name)
     and not exists (select 1 from gimi_private.image_locks_v133 l where l.bucket = o.bucket_id and l.name = o.name and l.expires_at > clock_timestamp())
     and not exists (select 1 from gimmi_ops_v151.file_trash t where t.bucket = o.bucket_id and t.path = o.name)
   order by o.created_at
   limit greatest(0, least(coalesce(p_limit, 500), 5000));
$function$;
drop function if exists public.gimmi_file_checked(text, text, uuid);
drop schema if exists gimmi_files cascade;
delete from gimmi_core.modules where schema_name = 'gimmi_files';
