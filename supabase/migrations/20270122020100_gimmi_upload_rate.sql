-- Новый аудит, п. 583: предел частоты загрузок, который действительно срабатывает.
-- Хранилище сначала делает пробную запись от имени человека и отменяет её, затем пишет строку служебной ролью.
-- Прежний счётчик (триггер launch_upload_v62 → gimi_launch_private.consume) ставил отметку во время пробы, и она
-- пропадала вместе с пробой: предел «12 в минуту» не срабатывал ни разу. Теперь считаем уже сохранённые файлы
-- человека за последнюю минуту и час — так же, как суточный объём (п. CL2-SEC-06), в том же запросе.
-- Пределы: 30 файлов в минуту, 200 в час. Считаются все корзины, в том числе документы сделки и файлы компаний.
-- Откат: supabase/rollback/20270122020100_gimmi_upload_rate_rollback.sql
create or replace function gimmi_v157_private.storage_quota()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare v_uid uuid := auth.uid(); v_day bigint; v_all bigint; v_minute integer; v_hour integer;
begin
  if v_uid is null then return new; end if;
  select coalesce(sum(x.size) filter (where x.at > now() - interval '24 hours'), 0), coalesce(sum(x.size), 0),
         count(*) filter (where x.at > now() - interval '1 minute'), count(*) filter (where x.at > now() - interval '1 hour')
    into v_day, v_all, v_minute, v_hour
  from (select (o.metadata ->> 'size')::bigint as size, coalesce(o.created_at, o.updated_at, now()) as at
          from storage.objects o where o.owner = v_uid or o.owner_id = v_uid::text) x;
  if v_minute >= 30 then
    raise exception 'Слишком много файлов подряд. Подожди минуту и повтори попытку.' using errcode = '54000';
  end if;
  if v_hour >= 200 then
    raise exception 'За час загружено 200 файлов — это предел. Попробуй через час.' using errcode = '54000';
  end if;
  if v_day >= 200 * 1024 * 1024 then
    raise exception 'За сутки загружено слишком много файлов (200 МБ). Попробуй завтра или удали ненужные файлы.' using errcode = '54000';
  end if;
  if v_all >= 1024 * 1024 * 1024 then
    raise exception 'Место для файлов закончилось (1 ГБ на аккаунт). Удали ненужные файлы.' using errcode = '54000';
  end if;
  return new;
end $function$;
revoke all on function gimmi_v157_private.storage_quota() from public, anon, authenticated;

-- Прежний счётчик для хранилища отключён: он не работал и только мешал бы новому пределу там, где пробы нет.
-- Сам триггер launch_upload_v62 остаётся на месте (таблица хранилища принадлежит Supabase), для хранилища он ничего не делает.
-- Остальные таблицы (звонки и т. п.) считаются как раньше.
create or replace function gimi_launch_private.guard_insert()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare a uuid:=auth.uid();k text:=tg_argv[0];m integer:=tg_argv[1]::integer;h integer:=tg_argv[2]::integer;
begin
 if a is null then return new;end if;
 if tg_table_schema='storage' then return new;end if; -- п. 583: предел загрузок считает gimmi_v157_private.storage_quota
 perform gimi_launch_private.consume(a,k,60,m);perform gimi_launch_private.consume(a,k,3600,h);return new;
end$function$;
revoke all on function gimi_launch_private.guard_insert() from public, anon, authenticated;
