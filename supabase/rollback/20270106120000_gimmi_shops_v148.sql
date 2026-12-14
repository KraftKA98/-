-- Откат ГИМИ v148 («Похожее в магазинах»). Фиды, товары, подборки и статистика удаляются.
select cron.unschedule('gimi-shops-match-v148') where exists (select 1 from cron.job where jobname = 'gimi-shops-match-v148');
drop function if exists public.gimi_shops_feeds_v148();
drop function if exists public.gimi_shops_begin_v148(uuid);
drop function if exists public.gimi_shops_cats_v148(uuid, jsonb);
drop function if exists public.gimi_shops_upsert_v148(uuid, bigint, jsonb);
drop function if exists public.gimi_shops_finish_v148(uuid, bigint, boolean, text);
drop function if exists public.gimi_shops_for_v148(uuid, boolean);
drop function if exists public.gimi_shops_hide_v148(uuid);
drop function if exists public.gimi_shops_click_v148(bigint, uuid);
drop function if exists public.gimi_shops_admin_v148(text, jsonb);
drop schema if exists gimi_v148_private cascade;
