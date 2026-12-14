-- ГИММИ 151 (CL-008), откат: убрать из публикации supabase_realtime таблицы, добавленные миграцией
-- 20270107120000_gimmi_live_v151.sql. До неё (проверено в рабочем проекте 14.12.2026) в публикации были только
-- gimi_population_v57, hochu_crowd_bids_v200, hochu_crowd_members_v200 — их откат не трогает.
-- После отката сайт продолжает работать на прежних опросах (live-v151 остаётся в состоянии «connecting/offline»).
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    return;
  end if;
  foreach t in array array['messages', 'offers', 'notifications', 'deals', 'requests', 'hochu_direct_messages_v237'] loop
    if exists (select 1 from pg_catalog.pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = t) then
      execute pg_catalog.format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
