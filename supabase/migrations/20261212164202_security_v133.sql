-- Gimi security v133. Existing photographs are grandfathered; new bindings require the server's mark.
-- Hold the object stable between download, sanitization, rewrite and recording its exact version.
create table gimi_private.image_locks_v133 (
  bucket text not null, name text not null, token uuid not null, expires_at timestamptz not null,
  primary key(bucket, name)
);
alter table gimi_private.image_locks_v133 enable row level security;
revoke all on gimi_private.image_locks_v133 from public, anon, authenticated;
create or replace function public.gimi_image_lock_v133(p_bucket text, p_name text, p_token uuid, p_release boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or p_bucket not in ('hochu-request-images','hochu-offer-images','hochu-crowd-images-v43','hochu-avatars') then return false; end if;
  if p_release then
    delete from gimi_private.image_locks_v133 where bucket=p_bucket and name=p_name and token=p_token;
    return found;
  end if;
  delete from gimi_private.image_locks_v133 where expires_at < clock_timestamp() - interval '1 day';
  insert into gimi_private.image_locks_v133(bucket,name,token,expires_at)
    values(p_bucket,p_name,p_token,clock_timestamp()+interval '2 minutes')
    on conflict(bucket,name) do update set token=excluded.token,expires_at=excluded.expires_at
      where gimi_private.image_locks_v133.expires_at < clock_timestamp();
  return found;
end $$;
revoke all on function public.gimi_image_lock_v133(text,text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.gimi_image_lock_v133(text,text,uuid,boolean) to service_role;

create or replace function public.gimi_image_mark_v133(p_bucket text,p_name text,p_token uuid,p_width integer,p_height integer,p_bytes integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from gimi_private.image_locks_v133 where bucket=p_bucket and name=p_name and token=p_token
    and expires_at>clock_timestamp() for update;
  if not found then raise exception 'Проверка фотографии устарела. Повторите попытку.' using errcode='42501'; end if;
  perform public.gimi_image_checked_v116(p_bucket,p_name,p_width,p_height,p_bytes);
end $$;
revoke all on function public.gimi_image_mark_v133(text,text,uuid,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.gimi_image_mark_v133(text,text,uuid,integer,integer,integer) to service_role;

create or replace function gimi_private.require_profile_image_v133()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if new.avatar_path is not null and (tg_op = 'INSERT' or new.avatar_path is distinct from old.avatar_path)
     and not gimi_private.image_is_checked_v116('hochu-avatars', new.avatar_path) then
    raise exception 'Фотография не прошла проверку. Загрузите её ещё раз' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function gimi_private.require_profile_image_v133() from public, anon, authenticated;
create trigger zz_image_check_v133 before insert or update of avatar_path on public.profiles
for each row execute function gimi_private.require_profile_image_v133();

create or replace function gimi_private.require_crowd_images_v133()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  foreach v_path in array coalesce(new.image_paths, '{}'::text[]) loop
    if (tg_op = 'INSERT' or not (v_path = any(coalesce(old.image_paths, '{}'::text[]))))
       and not gimi_private.image_is_checked_v116('hochu-crowd-images-v43', v_path) then
      raise exception 'Фотография не прошла проверку. Загрузите её ещё раз' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
revoke all on function gimi_private.require_crowd_images_v133() from public, anon, authenticated;
create trigger zz_image_check_v133 before insert or update of image_paths on public.hochu_crowd_campaigns_v200
for each row execute function gimi_private.require_crowd_images_v133();

-- A checked photograph must not be replaced through Storage after its card has been published.
-- The server sanitizer and the existing account-deletion worker use service_role, not a client JWT.
create or replace function gimi_private.protect_bound_image_v133()
returns trigger language plpgsql security definer set search_path = '' as $$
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
    raise exception 'Фотография проверяется. Повторите действие позже.' using errcode = '42501';
  end if;
  case v_bucket
    when 'hochu-request-images' then select exists(select 1 from public.requests where v_name = any(image_paths)) into v_bound;
    when 'hochu-offer-images' then select exists(select 1 from public.offer_images where path = v_name) into v_bound;
    when 'hochu-crowd-images-v43' then select exists(select 1 from public.hochu_crowd_campaigns_v200 where v_name = any(image_paths)) into v_bound;
    when 'hochu-avatars' then select exists(select 1 from public.profiles where avatar_path = v_name) into v_bound;
    else null;
  end case;
  if v_bound then raise exception 'Сначала удалите фотографию из карточки или загрузите новую под другим именем' using errcode = '42501'; end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
revoke all on function gimi_private.protect_bound_image_v133() from public, anon, authenticated;
create trigger zz_bound_image_v133 before insert or update or delete on storage.objects
for each row execute function gimi_private.protect_bound_image_v133();

-- One-use deletion intent. A refreshed access token does NOT count as a new login.
create table hochu_deletion_private.reauth_v133 (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  token_hash text not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp() + interval '10 minutes',
  used_at timestamptz,
  job_id uuid
);
create index reauth_v133_user_created on hochu_deletion_private.reauth_v133(user_id, created_at);
alter table hochu_deletion_private.reauth_v133 enable row level security;
revoke all on hochu_deletion_private.reauth_v133 from public, anon, authenticated;

create or replace function hochu_deletion_private.reauth_api_v133(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (p_data->>'user_id')::uuid;
  v_session uuid := (p_data->>'session_id')::uuid;
  v_token text := p_data->>'token';
  v_created timestamptz;
  v_row hochu_deletion_private.reauth_v133;
  v_job jsonb;
begin
  if v_user is null or v_session is null then raise exception 'Войдите заново' using errcode = '42501'; end if;
  select created_at into v_created from auth.sessions
    where id = v_session and user_id = v_user and (not_after is null or not_after > clock_timestamp());
  if not found then raise exception 'Сессия истекла. Войдите заново.' using errcode = '42501'; end if;
  if p_action = 'create' then
    if v_token is null or v_token !~ '^[0-9a-f]{64}$' then raise exception 'Некорректное подтверждение' using errcode = '22023'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_user::text, 133));
    delete from hochu_deletion_private.reauth_v133 where expires_at < clock_timestamp() - interval '1 day';
    if (select count(*) from hochu_deletion_private.reauth_v133 where user_id = v_user and created_at > clock_timestamp() - interval '1 hour') >= 5 then
      raise exception 'Слишком много попыток. Повторите позже.' using errcode = 'P0001';
    end if;
    insert into hochu_deletion_private.reauth_v133(user_id, session_id, token_hash)
      values(v_user, v_session, encode(sha256(convert_to(v_token, 'UTF8')), 'hex')) returning * into v_row;
    return jsonb_build_object('id', v_row.id, 'expires_at', v_row.expires_at);
  end if;
  if p_action not in ('check', 'begin') or p_action is null then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  select * into v_row from hochu_deletion_private.reauth_v133 where id = (p_data->>'id')::uuid for update;
  if not found or v_token is null or v_row.user_id <> v_user
     or v_row.token_hash <> encode(sha256(convert_to(v_token, 'UTF8')), 'hex')
     or v_row.expires_at <= clock_timestamp() then
    raise exception 'Подтверждение устарело. Начните заново.' using errcode = '42501';
  end if;
  if v_session = v_row.session_id or v_created < v_row.created_at then
    raise exception 'Подтвердите новый вход в тот же аккаунт' using errcode = '42501';
  end if;
  if v_row.used_at is not null then
    if p_action = 'begin' then return jsonb_build_object('id', v_row.job_id); end if;
    raise exception 'Подтверждение уже использовано' using errcode = '42501';
  end if;
  if p_action = 'check' then return jsonb_build_object('verified', true); end if;
  -- The status token is derived from the random intent token, so retries never rotate another receipt.
  v_job := hochu_deletion_private.worker('begin', jsonb_build_object('user_id', v_user,
    'token', encode(sha256(convert_to('gimi-delete-status-v133:' || v_token, 'UTF8')), 'hex')));
  update hochu_deletion_private.reauth_v133 set used_at = clock_timestamp(), job_id = (v_job->>'id')::uuid where id = v_row.id;
  return v_job;
end $$;
revoke all on function hochu_deletion_private.reauth_api_v133(text, jsonb) from public, anon, authenticated;

create or replace function public.gimi_delete_reauth_v133(p_action text, p_data jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select hochu_deletion_private.reauth_api_v133(p_action, p_data);
$$;
revoke all on function public.gimi_delete_reauth_v133(text, jsonb) from public, anon, authenticated;
grant usage on schema hochu_deletion_private to service_role;
grant execute on function hochu_deletion_private.reauth_api_v133(text, jsonb) to service_role;
grant execute on function public.gimi_delete_reauth_v133(text, jsonb) to service_role;

-- Activation is a separate deployment step after the client and Edge Function are verified.
