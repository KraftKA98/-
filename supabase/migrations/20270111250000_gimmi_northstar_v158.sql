-- ГИММИ 158 (AUDIT-3, партия 8): North Star и ликвидность рынка в CONTROL (AUDIT-110).
--   Главная метрика — желания, получившие хотя бы одно предложение другого человека за 24 часа, по неделям.
--   Рядом: медиана до первого предложения, предложений на желание, доля выбора продавца, активные продавцы,
--   покупатели, вернувшиеся с новым желанием. Только чтение, только администраторы и владелец.
-- Откат: supabase/rollback/20270111250000_gimmi_northstar_v158_rollback.sql.
create or replace function public.gimmi_northstar_v158(p_weeks int default 8)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26);
  v_start timestamptz := (date_trunc('week', now() at time zone v_tz) at time zone v_tz) - make_interval(weeks => v_weeks - 1);
begin
  return jsonb_build_object('level', v_level, 'weeks', coalesce((
    select jsonb_agg(w order by w.week) from (
      select wk.week,
        count(r.id) as wishes,
        count(r.id) filter (where r.first_offer <= r.created_at + interval '24 hours') as answered_24h,
        round(100.0 * count(r.id) filter (where r.first_offer <= r.created_at + interval '24 hours') / nullif(count(r.id), 0)) as answered_pct,
        round((percentile_cont(0.5) within group (order by extract(epoch from r.first_offer - r.created_at) / 60)
               filter (where r.first_offer is not null))::numeric) as median_first_min,
        round(avg(r.offers)::numeric, 1) as offers_per_wish,
        round(100.0 * count(r.id) filter (where r.chosen) / nullif(count(r.id), 0)) as chosen_pct,
        (select count(distinct o.seller_id) from public.offers o
          where o.created_at >= wk.week and o.created_at < wk.week + interval '7 days') as active_sellers,
        count(distinct r.buyer_id) filter (where r.returning) as returning_buyers,
        count(distinct r.buyer_id) as buyers
      from (select (v_start + make_interval(weeks => g)) as week from generate_series(0, v_weeks - 1) g) wk
      left join lateral (
        select q.id, q.buyer_id, q.created_at,
          (select min(o.created_at) from public.offers o where o.request_id = q.id and o.seller_id <> q.buyer_id) as first_offer,
          (select count(*) from public.offers o where o.request_id = q.id and o.seller_id <> q.buyer_id) as offers,
          exists (select 1 from public.deals d where d.request_id = q.id) as chosen,
          exists (select 1 from public.requests p where p.buyer_id = q.buyer_id and p.created_at < wk.week) as returning
        from public.requests q
        where q.created_at >= wk.week and q.created_at < wk.week + interval '7 days' and not q.is_hidden
      ) r on true
      group by wk.week
    ) w), '[]'::jsonb));
end $$;
revoke all on function public.gimmi_northstar_v158(int) from public, anon;
grant execute on function public.gimmi_northstar_v158(int) to authenticated;
