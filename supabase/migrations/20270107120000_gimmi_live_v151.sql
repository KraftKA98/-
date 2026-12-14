-- ГИММИ 151 (CL-008): обновления в реальном времени.
-- Добавляет в публикацию supabase_realtime таблицы, изменения которых сайт получает через Supabase Realtime
-- (postgres_changes): сообщения по предложениям, предложения, уведомления, сделки, желания, личные сообщения.
-- Realtime доставляет строку только тем подписчикам, кому её разрешает SELECT-политика RLS этой таблицы
-- (messages_participants_read, offers_participants_read, notifications_read_self, deals_participants_read_v8,
--  requests_read / hochu_requests_visibility_v10, hochu_dm_v237_select) — права не расширяются.
-- Идемпотентна: таблица добавляется, только если публикация существует, публикует не «все таблицы» и таблицы в ней ещё нет.
-- На стенде без публикации ничего не делает и не падает. Данных и прав не меняет.
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    raise notice 'ГИММИ 151: публикации supabase_realtime нет — пропускаем';
    return;
  end if;
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and puballtables) then
    raise notice 'ГИММИ 151: supabase_realtime публикует все таблицы — добавлять нечего';
    return;
  end if;
  foreach t in array array['messages', 'offers', 'notifications', 'deals', 'requests', 'hochu_direct_messages_v237'] loop
    if pg_catalog.to_regclass('public.' || t) is not null
       and not exists (select 1 from pg_catalog.pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = t) then
      execute pg_catalog.format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
