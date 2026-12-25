-- Откат 20270122020500_gimmi_avatar_replace.sql (новый аудит, п. 585): прежнее фото профиля снова остаётся в хранилище
-- при замене. Очередь file_trash не чистится: то, что уже поставлено на удаление, будет удалено.
-- Проверка «только своя папка» (п. 576) остаётся — её откатывает 20270122020400_gimmi_avatar_own_folder_rollback.sql.
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text, p_times integer default 1)
returns void language plpgsql as $function$
declare v_def text := pg_get_functiondef(p_fn); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> p_times then raise exception '%: ожидалось совпадений %, найдено %', p_fn, p_times, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_deletion_private.worker(text,jsonb)',
  $$ if p_action='trash' then delete from gimmi_ops_v151.file_trash f where gimmi_ops_v151.photo_bound(f.bucket,f.path);return coalesce($$,
  $$ if p_action='trash' then return coalesce($$);

CREATE OR REPLACE FUNCTION gimi_private.require_profile_image_v133()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- п. 576: только своя папка; проверяем и при действиях модератора (он возвращает на место прежний адрес человека)
  if new.avatar_path is not null and (tg_op = 'INSERT' or new.avatar_path is distinct from old.avatar_path)
     and (new.avatar_path !~ '^[^/]+/[^/]+$' or split_part(new.avatar_path, '/', 1) <> new.id::text) then
    raise exception 'Фото профиля можно поставить только из своих файлов. Загрузи снимок заново' using errcode = '22023';
  end if;
  if coalesce(current_setting('gimmi.moderation', true), '') = 'on' then return new; end if;
  if new.avatar_path is not null and exists (select 1 from gimmi_moderation.hidden_photos h where h.bucket = 'hochu-avatars' and h.path = new.avatar_path) then
    raise exception 'Это фото скрыл модератор. Добавь другое' using errcode = '22023';
  end if;
  if not coalesce((select required from gimi_private.image_check_config_v116), false) then return new; end if;
  if new.avatar_path is not null and (tg_op = 'INSERT' or new.avatar_path is distinct from old.avatar_path)
     and not gimi_private.image_is_checked_v116('hochu-avatars', new.avatar_path) then
    raise exception 'Фотография не прошла проверку. Загрузи её ещё раз' using errcode = '22023';
  end if;
  return new;
end $function$
;

drop function if exists gimmi_ops_v151.photo_bound(text, text);
