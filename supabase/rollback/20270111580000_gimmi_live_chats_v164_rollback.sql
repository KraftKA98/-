-- Откат 164.3.39: убрать таблицу чатов из публикации Realtime (сайт прежних версий её не слушает).
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = 'hochu_direct_chats_v237') then
    alter publication supabase_realtime drop table public.hochu_direct_chats_v237;
  end if;
end $$;
