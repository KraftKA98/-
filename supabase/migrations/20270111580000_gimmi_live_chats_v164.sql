-- ГИММИ 164.3.39 (аудит, п. 148): подписки Realtime только по своим данным.
-- Сайт больше не подписывается на все новые сообщения и предложения: фильтры по своим предложениям, желаниям и чатам.
-- Чтобы узнать о новом личном чате (его id ещё нет в фильтре), сайт слушает появление строки в hochu_direct_chats_v237
-- с фильтром user_low = я / user_high = я. Realtime доставляет строку только тем, кому её разрешает SELECT-политика
-- hochu_dc_v237_select (только участники чата) — права не расширяются. Данных не меняет.
-- Идемпотентна; на стенде без публикации ничего не делает.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
     or exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and puballtables) then
    raise notice 'ГИММИ 164.3.39: публикации supabase_realtime нет или она публикует все таблицы — пропускаем';
    return;
  end if;
  if pg_catalog.to_regclass('public.hochu_direct_chats_v237') is not null
     and not exists (select 1 from pg_catalog.pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = 'hochu_direct_chats_v237') then
    alter publication supabase_realtime add table public.hochu_direct_chats_v237;
  end if;
end $$;
