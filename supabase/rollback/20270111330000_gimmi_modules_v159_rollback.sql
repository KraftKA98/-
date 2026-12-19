-- Откат 20270111330000_gimmi_modules_v159.sql: app_table() снова со списком схем в теле, реестр удаляется,
-- отпечатки фото снова без внешнего ключа на владельца (данные не трогаются).
create or replace function hochu_deletion_private.app_table(p_rel oid)
returns boolean
language sql
stable
set search_path = ''
as $$select exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.oid=p_rel and c.relkind='r' and (n.nspname in ('hochu_auction_private','hochu_growth_private','hochu_kindness_private','hochu_questions_private','hochu_search_private','hochu_service_private','hochu_social_private','hochu_workspace_private','hochu_guidance_private') or n.nspname='public' and (c.relname like 'hochu_%' or c.relname in ('profiles','requests','offers','messages','deals','notifications','seller_reviews','seller_subscriptions','saved_searches','saved_sellers'))))$$;

alter table gimi_v147_private.prints drop constraint if exists prints_owner_fk_v159;
alter table gimi_v147_private.marks drop constraint if exists marks_owner_fk_v159;

drop schema if exists gimmi_core cascade;
