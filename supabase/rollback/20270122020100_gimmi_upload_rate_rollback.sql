-- Откат 20270122020100_gimmi_upload_rate.sql (новый аудит, п. 583): возвращает прежний суточный предел объёма без счёта
-- файлов в минуту и в час и прежний счётчик на пробной записи (он не срабатывал на настоящем хранилище).
create or replace function gimmi_v157_private.storage_quota()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_day bigint; v_all bigint;
begin
  if v_uid is null then return new; end if;
  select coalesce(sum((o.metadata ->> 'size')::bigint) filter (where coalesce(o.created_at, o.updated_at, now()) > now() - interval '24 hours'), 0),
         coalesce(sum((o.metadata ->> 'size')::bigint), 0)
    into v_day, v_all
  from storage.objects o where o.owner = v_uid;
  if v_day >= 200 * 1024 * 1024 then
    raise exception 'За сутки загружено слишком много файлов (200 МБ). Попробуй завтра или удали ненужные файлы.' using errcode = '54000';
  end if;
  if v_all >= 1024 * 1024 * 1024 then
    raise exception 'Место для файлов закончилось (1 ГБ на аккаунт). Удали ненужные файлы.' using errcode = '54000';
  end if;
  return new;
end $function$;

create or replace function gimi_launch_private.guard_insert()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare a uuid:=auth.uid();k text:=tg_argv[0];m integer:=tg_argv[1]::integer;h integer:=tg_argv[2]::integer;
begin
 if a is null then return new;end if;
 if tg_table_schema='storage' then if new.bucket_id not in('hochu-avatars','hochu-request-images','hochu-offer-images','hochu-chat-files-v30','hochu-crowd-images-v43','hochu-social-v27','hochu-deal-evidence-v26','hochu-voice-v55') then return new;end if;end if;
 perform gimi_launch_private.consume(a,k,60,m);perform gimi_launch_private.consume(a,k,3600,h);return new;
end$function$;
