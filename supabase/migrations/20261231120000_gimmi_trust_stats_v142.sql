-- Гимми 142 — цифры на главной: сколько желаний исполнено и сколько продавцов отвечает на желания.
-- Только два счётчика, без имён и идентификаторов. «Исполнено» — завершённые сделки (deals.status = 'completed');
-- «продавцов» — те, кто отправил хотя бы одно предложение. Число открытых желаний сайт считает сам, как и раньше.
-- Откат: supabase/rollback/20261231120000_gimmi_trust_stats_v142_rollback.sql
create or replace function public.gimi_trust_stats_v142()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'done', (select count(*) from public.deals d where d.status = 'completed'),
    'sellers', (select count(distinct o.seller_id) from public.offers o)
  )
$$;
revoke all on function public.gimi_trust_stats_v142() from public;
grant execute on function public.gimi_trust_stats_v142() to anon, authenticated;
