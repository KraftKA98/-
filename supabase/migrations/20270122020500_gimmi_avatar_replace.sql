-- Новый аудит, п. 585: прежнее фото профиля стирается при замене и по кнопке «Убрать фото».
-- Было: каждая замена оставляла старый файл в хранилище до удаления аккаунта; убрать фото совсем было нельзя.
-- Стало: сменил или убрал фото — прежний файл уходит в готовую очередь gimmi_ops_v151.file_trash, её разбирает функция
-- hochu-delete-account-v31 (служебным ключом, раз в 5 минут, если очередь не пуста).
-- В очередь попадает только файл из папки этого же человека: подставленный чужой адрес туда не попадёт (п. 576).
-- Фото, которое скрыл модератор, не стирается: оно нужно для возврата и для разбора жалобы.
-- Откат: supabase/rollback/20270122020500_gimmi_avatar_replace_rollback.sql

-- Привязан ли файл фото к записи: желание, предложение, «Вместе дешевле», профиль или скрыт модератором.
-- Общий ответ для очереди удаления и для уборки непривязанных фото (п. 566).
create function gimmi_ops_v151.photo_bound(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select case p_bucket
           when 'hochu-request-images' then exists (select 1 from public.requests r where p_name = any (r.image_paths))
           when 'hochu-offer-images' then exists (select 1 from public.offer_images i where i.path = p_name)
           when 'hochu-crowd-images-v43' then exists (select 1 from public.hochu_crowd_campaigns_v200 c where p_name = any (c.image_paths))
           when 'hochu-avatars' then exists (select 1 from public.profiles p where p.avatar_path = p_name)
           else false end
      or exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = p_bucket and h.path = p_name);
$function$;
revoke all on function gimmi_ops_v151.photo_bound(text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimi_private.require_profile_image_v133()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_new boolean := new.avatar_path is not null and (tg_op = 'INSERT' or new.avatar_path is distinct from old.avatar_path);
begin
  -- п. 576: только своя папка; проверяем и при действиях модератора (он возвращает на место прежний адрес человека)
  if v_new and (new.avatar_path !~ '^[^/]+/[^/]+$' or split_part(new.avatar_path, '/', 1) <> new.id::text) then
    raise exception 'Фото профиля можно поставить только из своих файлов. Загрузи снимок заново' using errcode = '22023';
  end if;
  if coalesce(current_setting('gimmi.moderation', true), '') = 'on' then return new; end if;
  if new.avatar_path is not null and exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = 'hochu-avatars' and h.path = new.avatar_path) then
    raise exception 'Это фото скрыл модератор. Добавь другое' using errcode = '22023';
  end if;
  if coalesce((select required from gimi_private.image_check_config_v116), false) and v_new
     and not gimi_private.image_is_checked_v116('hochu-avatars', new.avatar_path) then
    raise exception 'Фотография не прошла проверку. Загрузи её ещё раз' using errcode = '22023';
  end if;
  -- п. 585: фото снова в профиле — из очереди удаления его убираем; прежнее фото из своей папки — в очередь
  if v_new then delete from gimmi_ops_v151.file_trash f where f.bucket = 'hochu-avatars' and f.path = new.avatar_path; end if;
  if tg_op = 'UPDATE' and old.avatar_path is not null and old.avatar_path is distinct from new.avatar_path
     and old.avatar_path ~ '^[^/]+/[^/]+$' and split_part(old.avatar_path, '/', 1) = old.id::text
     and not exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = 'hochu-avatars' and h.path = old.avatar_path) then
    insert into gimmi_ops_v151.file_trash (bucket, path) values ('hochu-avatars', old.avatar_path) on conflict do nothing;
  end if;
  return new;
end $function$;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

-- Вторая линия: перед выдачей очереди функции удаления из неё убирается всё, что сейчас привязано к записи.
-- Файл, который снова поставили в профиль или прикрепили к желанию, стёрт не будет.
select pg_temp.patch('hochu_deletion_private.worker(text,jsonb)',
  $$ if p_action='trash' then return coalesce($$,
  $$ if p_action='trash' then delete from gimmi_ops_v151.file_trash f where gimmi_ops_v151.photo_bound(f.bucket,f.path);return coalesce($$);
