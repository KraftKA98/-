-- Аудит 164.3.118, п. 856: файлы «Заказа для компании» стираются вместе с желанием.
-- Закрытое хранилище gimi-corp-files-v145 (ТЗ и логотип покупателя, коммерческое предложение продавца) не было названо ни в удалении
-- желания, ни в очистке по сроку, ни в уборке: строки исчезали, а файлы оставались навсегда, и видеть их было уже некому.
--   1. gimmi_wish_delete и retention_purge('requests_closed') ставят их в ту же очередь на стирание, что и фото.
--   2. Снятый или заменённый файл — в очередь при сохранении заказа и предложения.
--   3. Уборка: файл старше суток, на который не ссылается ни заказ, ни предложение. Правило corp_files в «Сроках хранения»
--      создаётся ВЫКЛЮЧЕННЫМ: каждый день считаются число и объём, стирание включает владелец.
--   4. photo_bound знает это хранилище: очередь перед стиранием ещё раз проверяет, что файл никому не нужен.
-- Откат: supabase/rollback/20270130130300_gimmi_corp_files_gone_rollback.sql
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

alter table gimmi_ops_v151.retention_rules add column if not exists bytes bigint;
-- Срок не короче 30 дней — для данных людей; здесь ничьи файлы, для них запас — сутки, как у брошенных фото.
alter table gimmi_ops_v151.retention_rules drop constraint if exists retention_rules_keep_check;
alter table gimmi_ops_v151.retention_rules add constraint retention_rules_keep_check
  check (keep >= interval '30 days' or (key = 'corp_files' and keep >= interval '1 day'));
insert into gimmi_ops_v151.retention_rules (key, label, keep, enabled, deletes)
values ('corp_files', 'Файлы заказов для компаний, на которые никто не ссылается', interval '1 day', false, true)
on conflict (key) do nothing;

/* Файлы заказов: приложения покупателя и коммерческие предложения всех продавцов. */
create function gimmi_ops_v151.corp_files(p_requests uuid[])
returns table (bucket text, path text)
language sql stable security definer set search_path = '' as $$
  select 'gimi-corp-files-v145', x.f ->> 'path'
    from gimi_v145_private.corp_requests c cross join lateral jsonb_array_elements(c.files) x(f)
   where c.request_id = any (p_requests) and x.f ->> 'path' is not null
  union
  select 'gimi-corp-files-v145', c.file ->> 'path'
    from gimi_v145_private.corp_offers c join public.offers o on o.id = c.offer_id
   where o.request_id = any (p_requests) and c.file ->> 'path' is not null;
$$;
revoke all on function gimmi_ops_v151.corp_files(uuid[]) from public, anon, authenticated;

select pg_temp.patch('gimmi_ops_v151.photo_bound(text,text)',
  $q$           when 'hochu-avatars' then exists (select 1 from public.profiles p where p.avatar_path = p_name)
$q$,
  $q$           when 'hochu-avatars' then exists (select 1 from public.profiles p where p.avatar_path = p_name)
           -- Путь файла заказа: человек/желание/номер. По желанию и ищем: его заказ или предложение к нему (п. 856).
           when 'gimi-corp-files-v145' then p_name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' and (
             exists (select 1 from gimi_v145_private.corp_requests c where c.request_id::text = split_part(p_name, '/', 2)
                        and c.files @> jsonb_build_array(jsonb_build_object('path', p_name)))
             or exists (select 1 from gimi_v145_private.corp_offers c where c.file ->> 'path' = p_name))
$q$);
select pg_temp.patch('gimmi_ops_v151.photo_orphans(text,integer)',
  $q$           when 'avatars' then o.bucket_id = 'hochu-avatars'
$q$,
  $q$           when 'avatars' then o.bucket_id = 'hochu-avatars'
           when 'corp' then o.bucket_id = 'gimi-corp-files-v145'
$q$);
select pg_temp.patch('public.gimmi_wish_delete(uuid,boolean)',
  $q$v.kind = 'offer' and v.context_id = any (v_offers)
    on conflict do nothing;
$q$,
  $q$v.kind = 'offer' and v.context_id = any (v_offers)
    union select f.bucket, f.path from gimmi_ops_v151.corp_files(array[r.id]) f
    on conflict do nothing;
$q$);
select pg_temp.patch('gimmi_ops_v151.retention_purge(text,integer)',
  $q$v.kind = 'offer' and v.context_id = any (v_offers)
      on conflict do nothing;
$q$,
  $q$v.kind = 'offer' and v.context_id = any (v_offers)
      union select f.bucket, f.path from gimmi_ops_v151.corp_files(v_ids) f
      on conflict do nothing;
$q$);
select pg_temp.patch('public.gimi_corp_save_v145(uuid,jsonb)',
  $q$  insert into gimi_v145_private.corp_requests as c ($q$,
  $q$  insert into gimmi_ops_v151.file_trash (bucket, path)   -- п. 856: снятый или заменённый файл
    select 'gimi-corp-files-v145', x.f ->> 'path' from gimi_v145_private.corp_requests q cross join lateral jsonb_array_elements(q.files) x(f)
     where q.request_id = p_request and x.f ->> 'path' is not null and not v_clean @> jsonb_build_array(jsonb_build_object('path', x.f ->> 'path'))
    on conflict do nothing;
  insert into gimi_v145_private.corp_requests as c ($q$);
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)',
  $q$  insert into gimi_v145_private.corp_offers as c ($q$,
  $q$  insert into gimmi_ops_v151.file_trash (bucket, path)   -- п. 856: прежнее коммерческое предложение; без нового файла остаётся старый
    select 'gimi-corp-files-v145', q.file ->> 'path' from gimi_v145_private.corp_offers q
     where q.offer_id = p_offer and v_file is not null and q.file ->> 'path' <> v_file ->> 'path'
    on conflict do nothing;
  insert into gimi_v145_private.corp_offers as c ($q$);
select pg_temp.patch('gimmi_ops_v151.task_gimmi_retention_v157()',
  $q$v_part bigint; v_warned integer;$q$,
  $q$v_part bigint; v_bytes bigint; v_warned integer;$q$);
select pg_temp.patch('gimmi_ops_v151.task_gimmi_retention_v157()',
  $q$v_del := 0; v_warned := 0; v_n := null;$q$,
  $q$v_del := 0; v_warned := 0; v_n := null; v_bytes := null;$q$);
select pg_temp.patch('gimmi_ops_v151.task_gimmi_retention_v157()',
  $q$        select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
      end if;
    end if;
$q$,
  $q$        select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
      end if;
    elsif r.key = 'corp_files' then   -- п. 856: сначала только число и объём; стирает, когда владелец включит правило
      if r.active then v_del := gimmi_ops_v151.photo_sweep('corp', 1000); end if;
      select count(*), coalesce(sum(x.bytes), 0) into v_n, v_bytes from gimmi_ops_v151.photo_orphans('corp', 5000) x;
    end if;
$q$);
select pg_temp.patch('gimmi_ops_v151.task_gimmi_retention_v157()',
  $q$set candidates = v_n, counted_at$q$,
  $q$set candidates = v_n, bytes = v_bytes, counted_at$q$);
select pg_temp.patch('gimmi_core.gimmi_ops_rules(text,jsonb)',
  $q$'candidates', r.candidates, 'counted_at'$q$,
  $q$'candidates', r.candidates, 'bytes', r.bytes, 'counted_at'$q$);
