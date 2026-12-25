-- Новый аудит, п. 576: чужое фото профиля нельзя ни поставить себе, ни стереть удалением своего аккаунта.
-- Было: в profiles.avatar_path принимался любой проверенный адрес, в том числе файл другого человека; при удалении
-- аккаунта сервер собирал «его» файлы по этому адресу и стирал чужой портрет.
-- Стало: (1) в профиль принимается только файл из собственной папки человека (<id>/<файл>);
--        (2) при удалении аккаунта фото профиля берётся в список только из папки самого удаляемого профиля.
-- Уже сохранённые адреса не меняются: проверка действует при записи нового адреса. Чужой адрес и раньше не показывался
-- (gimmi_avatar_readable сверяет папку с владельцем профиля), поэтому ни у кого фото не пропадёт.
-- Откат: supabase/rollback/20270122020400_gimmi_avatar_own_folder_rollback.sql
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
end $function$;

-- Список файлов удаляемого аккаунта. Первая часть (своя папка и свои загрузки) — как раньше. Во второй части (файлы,
-- на которые ссылаются удаляемые строки) фото профиля берётся только из корзины фото профиля и из папки этого же профиля.
CREATE OR REPLACE FUNCTION hochu_deletion_private.collect_files(p_job uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare t record;v_col text;v_own text;begin
 perform hochu_deletion_private.graph(p_user);
 insert into hochu_deletion_private.files select p_job,o.bucket_id,o.name from storage.objects o where split_part(o.name,'/',1)=p_user::text or to_jsonb(o)->>'owner_id'=p_user::text or to_jsonb(o)->>'owner'=p_user::text on conflict do nothing;
 for t in select distinct rel from pg_temp.delete_rows_v31 loop
  for v_col in select attname from pg_attribute where attrelid=t.rel and attnum>0 and not attisdropped and attname in ('path','media_path','avatar_path','image_paths','file_path') loop
   -- п. 576: адрес фото в профиле мог быть подставлен — чужой файл по нему не собираем
   v_own:=case when t.rel='public.profiles'::regclass and v_col='avatar_path' then ' where o.bucket_id=''hochu-avatars'' and split_part(o.name,''/'',1)=to_jsonb(r)->>''id''' else '' end;
   execute format('insert into hochu_deletion_private.files select $1,o.bucket_id,o.name from %s r join pg_temp.delete_rows_v31 d on d.rel=%s and d.k=%s join storage.objects o on to_jsonb(r)->%L=to_jsonb(o.name) or (jsonb_typeof(to_jsonb(r)->%L)=''array'' and (to_jsonb(r)->%L)?o.name)%s on conflict do nothing',t.rel::regclass,t.rel,hochu_deletion_private.pk(t.rel,'r'),v_col,v_col,v_col,v_own) using p_job;
  end loop;
 end loop;
end$function$;

-- Разовая сверка перед включением: у кого адрес фото лежит не в своей папке. Ничего не меняет, только сообщает модераторам.
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.profiles p
   where p.avatar_path is not null and (p.avatar_path !~ '^[^/]+/[^/]+$' or split_part(p.avatar_path, '/', 1) <> p.id::text);
  if v_n > 0 then
    perform gimmi_ops_v151.alert('avatar-foreign-path', 'Фото профиля не из своей папки: ' || v_n,
      'У ' || v_n || ' профилей адрес фото указывает не на свою папку. Такое фото никому не показывается и при удалении аккаунта не стирается. Попроси человека загрузить фото заново.');
  end if;
  raise notice 'п. 576: профилей с адресом фото не из своей папки — %', v_n;
end $$;
