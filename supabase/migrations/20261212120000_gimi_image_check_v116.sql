-- Гими 116: серверная проверка фотографий.
-- На рабочем сервере применена 08.12.2026 под именем gimi_image_check_v116, без изменений в тексте (эта строка добавлена после).
-- Функция gimi-image-check-v116 проверяет и очищает загруженный файл и отмечает его здесь.
-- Пока required = false (по умолчанию), поведение прежнее. После включения фото без отметки
-- нельзя привязать к желанию или предложению; отметка привязана к конкретной версии файла,
-- поэтому подмена файла после проверки отметку обнуляет.
create schema if not exists gimi_private;

create table if not exists gimi_private.image_checks_v116 (
  bucket text not null,
  name text not null,
  object_id uuid not null,
  object_version text not null,
  width integer not null check (width between 1 and 8000),
  height integer not null check (height between 1 and 8000),
  bytes integer not null check (bytes between 1 and 5242880),
  checked_at timestamptz not null default now(),
  primary key (bucket, name)
);
alter table gimi_private.image_checks_v116 enable row level security;
revoke all on gimi_private.image_checks_v116 from public, anon, authenticated;

create table if not exists gimi_private.image_check_config_v116 (
  id boolean primary key default true check (id),
  required boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table gimi_private.image_check_config_v116 enable row level security;
revoke all on gimi_private.image_check_config_v116 from public, anon, authenticated;
insert into gimi_private.image_check_config_v116 (id) values (true) on conflict do nothing;

-- Отметку ставит только серверная функция (service_role).
create or replace function public.gimi_image_checked_v116(p_bucket text, p_name text, p_width integer, p_height integer, p_bytes integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_version text;
begin
  select o.id, coalesce(o.version, o.updated_at::text, '') into v_id, v_version
    from storage.objects o where o.bucket_id = p_bucket and o.name = p_name;
  if v_id is null then raise exception 'Файл не найден' using errcode = 'P0002'; end if;
  insert into gimi_private.image_checks_v116 (bucket, name, object_id, object_version, width, height, bytes)
  values (p_bucket, p_name, v_id, v_version, p_width, p_height, p_bytes)
  on conflict (bucket, name) do update set object_id = excluded.object_id, object_version = excluded.object_version,
    width = excluded.width, height = excluded.height, bytes = excluded.bytes, checked_at = now();
end $$;
revoke all on function public.gimi_image_checked_v116(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.gimi_image_checked_v116(text, text, integer, integer, integer) to service_role;

create or replace function gimi_private.image_is_checked_v116(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from gimi_private.image_checks_v116 c
      join storage.objects o on o.bucket_id = c.bucket and o.name = c.name
     where c.bucket = p_bucket and c.name = p_name and o.id = c.object_id
       and coalesce(o.version, o.updated_at::text, '') = c.object_version);
$$;
revoke all on function gimi_private.image_is_checked_v116(text, text) from public, anon, authenticated;

create or replace function gimi_private.require_request_images_v116()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if new.image_paths is null then return new; end if;
  foreach v_path in array new.image_paths loop
    if (tg_op = 'INSERT' or not (v_path = any (coalesce(old.image_paths, '{}'::text[]))))
       and not gimi_private.image_is_checked_v116('hochu-request-images', v_path) then
      raise exception 'Фотография не прошла проверку. Загрузите её ещё раз' using errcode = '22023';
    end if;
  end loop;
  return new;
end $$;
revoke all on function gimi_private.require_request_images_v116() from public, anon, authenticated;
drop trigger if exists zz_image_check_v116 on public.requests;
create trigger zz_image_check_v116 before insert or update of image_paths on public.requests
  for each row execute function gimi_private.require_request_images_v116();

create or replace function gimi_private.require_offer_image_v116()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if not gimi_private.image_is_checked_v116('hochu-offer-images', new.path) then
    raise exception 'Фотография не прошла проверку. Загрузите её ещё раз' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function gimi_private.require_offer_image_v116() from public, anon, authenticated;
drop trigger if exists zz_image_check_v116 on public.offer_images;
create trigger zz_image_check_v116 before insert on public.offer_images
  for each row execute function gimi_private.require_offer_image_v116();
