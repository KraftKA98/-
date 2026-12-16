-- Откат ГИММИ 156 (AUD-079: переключатели функций и схема gimmi_v156_private). Применять ПОСЛЕДНИМ из откатов 156
-- (после 20270110112000 и 20270110111000).
drop function if exists public.gimmi_flags_v156();
drop function if exists public.gimmi_flags_admin_v156(text, jsonb);
drop function if exists gimmi_v156_private.admin_level();
drop function if exists gimmi_v156_private.flag(text);
drop function if exists gimmi_v156_private.legacy_switches();
-- Данные не удаляются: схема переименовывается в архивную (gimmi_v156_private_archive_<дата>), доступ клиентов закрыт.
-- Повторное применение миграций создаст новую пустую схему; данные остаются в архиве до решения владельца.
do $$ declare a text := 'gimmi_v156_private_archive_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'); begin
  if exists (select 1 from pg_namespace where nspname = 'gimmi_v156_private') then
    execute pg_catalog.format('alter schema %I rename to %I', 'gimmi_v156_private', a);
    execute pg_catalog.format('revoke all on schema %I from public, anon, authenticated', a);
  end if;
end $$;
