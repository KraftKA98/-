-- Новый аудит, п. 566: в папки с фото нельзя положить программу или архив, непроверенный файл не живёт дольше суток.
-- Было: в открытую корзину фото желаний (и в корзины фото предложений и профиля) принимался файл с любым именем и в любом
-- числе; файл, не прошедший проверку фото, оставался доступен по ссылке навсегда.
-- Стало: (1) принимаются только имена, которые сайт создаёт сам: <папка>/<случайный код>.jpg|png|webp, без вложенных папок;
--        (2) до 20 файлов на запись (желание, предложение, профиль): считаются прикреплённые и загруженные за последние сутки;
--        (3) задача gimmi-photo-sweep раз в час ставит в очередь удаления фото старше суток, которые не прошли проверку
--            и ни к чему не прикреплены. Задача создаётся ВЫКЛЮЧЕННОЙ: уборка удаляет файлы — включает владелец (CONTROL → задачи).
-- Уже загруженные файлы и ссылки на них не меняются: правила действуют только на новую загрузку.
-- Откат: supabase/rollback/20270122020600_gimmi_photo_names_rollback.sql

-- Имя файла и свободное место в папке записи. Вызывается из правил вставки storage.objects.
create function public.gimmi_photo_slot(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $function$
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
revoke all on function public.gimmi_photo_slot(text, text) from public, anon;
grant execute on function public.gimmi_photo_slot(text, text) to authenticated, service_role;

-- К прежним условиям вставки добавляется проверка имени и места. Прежний текст правила берётся из базы как есть.
do $$
declare p record; v_n integer := 0;
begin
  for p in select policyname, with_check from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and cmd = 'INSERT'
              and policyname in ('hochu_request_files_insert_v240', 'hochu_offer_files_insert', 'hochu_avatars_insert') loop
    v_n := v_n + 1;
    if p.with_check !~ 'gimmi_photo_slot' then
      execute format('alter policy %I on storage.objects with check ((%s) and public.gimmi_photo_slot(bucket_id, name))', p.policyname, p.with_check);
    end if;
  end loop;
  if v_n <> 3 then raise exception 'п. 566: ожидалось три правила вставки фото, найдено %', v_n; end if;
end $$;

-- Что можно убрать. unchecked — фото старше суток, не прошедшие проверку и ни к чему не прикреплённые (задача раз в час);
-- avatars — прежние фото профиля, на которые никто не ссылается (п. 585, разовая уборка по решению владельца).
-- Сначала список (эта функция), потом постановка в очередь (photo_sweep).
create function gimmi_ops_v151.photo_orphans(p_kind text default 'unchecked', p_limit integer default 500)
returns table (bucket text, path text, created_at timestamptz, bytes bigint)
language sql stable security definer set search_path = '' as $function$
  select o.bucket_id, o.name, o.created_at, (o.metadata ->> 'size')::bigint
    from storage.objects o
   where o.created_at < now() - interval '24 hours'
     and case p_kind
           when 'unchecked' then o.bucket_id in ('hochu-request-images', 'hochu-offer-images', 'hochu-avatars')
                                 and not gimi_private.image_is_checked_v116(o.bucket_id, o.name)
           when 'avatars' then o.bucket_id = 'hochu-avatars'
           else false end
     and not gimmi_ops_v151.photo_bound(o.bucket_id, o.name)
     and not exists (select 1 from gimi_private.image_locks_v133 l where l.bucket = o.bucket_id and l.name = o.name and l.expires_at > clock_timestamp())
     and not exists (select 1 from gimmi_ops_v151.file_trash t where t.bucket = o.bucket_id and t.path = o.name)
   order by o.created_at
   limit greatest(0, least(coalesce(p_limit, 500), 5000));
$function$;
revoke all on function gimmi_ops_v151.photo_orphans(text, integer) from public, anon, authenticated;

create function gimmi_ops_v151.photo_sweep(p_kind text default 'unchecked', p_limit integer default 200)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_n integer;
begin
  insert into gimmi_ops_v151.file_trash (bucket, path)
  select x.bucket, x.path from gimmi_ops_v151.photo_orphans(p_kind, p_limit) x
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;
revoke all on function gimmi_ops_v151.photo_sweep(text, integer) from public, anon, authenticated;

create function gimmi_ops_v151.task_photo_sweep()
returns integer language sql security definer set search_path = '' as $function$
  select gimmi_ops_v151.photo_sweep('unchecked', 200);
$function$;
revoke all on function gimmi_ops_v151.task_photo_sweep() from public, anon, authenticated;

-- Задача создаётся выключенной. Включить: CONTROL → «Задачи» → gimmi-photo-sweep, после согласия владельца.
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-photo-sweep', 'gimmi_ops_v151.task_photo_sweep()', interval '1 hour', 80, false, '2026-01-01 00:23:00+00',
        'новый аудит, п. 566: фото старше суток, которые не прошли проверку и ни к чему не прикреплены, — в очередь удаления. Удаляет файлы: включать после согласия владельца')
on conflict (name) do nothing;
