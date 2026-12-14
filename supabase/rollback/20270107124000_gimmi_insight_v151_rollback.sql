-- Откат ГИММИ 151 (CL-024, аналитика желания и причины отказа). Удаляются события и причины этой версии;
-- прежние счётчики (seller_views, wish_views v143, избранное, вопросы) не затрагиваются.
drop function if exists public.gimmi_wish_track_v151(uuid, text);
drop function if exists public.gimmi_wish_track_many_v151(uuid[], text);
drop function if exists public.gimmi_wish_decline_v151(uuid, text);
drop function if exists public.gimmi_wish_insight_v151(uuid);
-- Данные не удаляются: схема gimmi_v151_insight переименовывается в архивную (gimmi_v151_insight_archive_<дата>), доступ клиентов к ней закрыт.
-- Повторное применение миграции создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_v151_insight_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_v151_insight') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_v151_insight', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;
