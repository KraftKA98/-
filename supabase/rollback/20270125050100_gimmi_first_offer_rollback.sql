-- Откат 20270125050100_gimmi_first_offer.sql (новый аудит, п. 412): «Воронка», «Рынок» и «Продавцы» снова считают
-- скорость ответа каждый по-своему, как до выпуска. Данные не теряются: общая функция только считала.

CREATE OR REPLACE FUNCTION gimmi_v156_private.funnel(p_weeks integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tz constant text := 'Asia/Yekaterinburg'; v_from timestamptz; v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26); v jsonb;
begin
  v_from := (date_trunc('week', now() at time zone v_tz) - (v_weeks - 1) * interval '1 week') at time zone v_tz;
  with req as (
    select r.id, r.buyer_id, r.created_at, date_trunc('week', r.created_at at time zone v_tz)::date wk,
           (select min(o.created_at) from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id) first_offer
    from public.requests r where r.created_at >= v_from
  ), rq as (
    select q.*, extract(epoch from q.first_offer - q.created_at) / 60 mins,
           exists (select 1 from public.deals d where d.request_id = q.id) chosen,
           exists (select 1 from public.deals d where d.request_id = q.id and d.status = 'completed') done,
           exists (select 1 from public.deals d join public.seller_reviews sr on sr.deal_id = d.id where d.request_id = q.id and d.status = 'completed') reviewed,
           exists (select 1 from public.requests p where p.buyer_id = q.buyer_id and p.created_at < q.created_at) repeat
    from req q
  ), weeks as (
    select g::date wk from generate_series(date_trunc('week', v_from at time zone v_tz), date_trunc('week', now() at time zone v_tz), interval '1 week') g
  ), w as (
    select k.wk,
      (select coalesce(sum(v.n), 0) from gimmi_v156_private.visits v where v.day >= k.wk and v.day < k.wk + 7) visits,
      (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date >= k.wk and (u.created_at at time zone v_tz)::date < k.wk + 7) signups,
      count(rq.id) wishes,
      count(rq.id) filter (where rq.created_at <= now() - interval '24 hours') mature24,
      count(rq.id) filter (where rq.created_at <= now() - interval '48 hours') mature48,
      count(rq.id) filter (where rq.mins <= 1440) offer24,
      count(rq.id) filter (where rq.mins <= 2880) offer48,
      count(rq.id) filter (where rq.first_offer is not null) with_offer,
      percentile_disc(0.5) within group (order by rq.mins) filter (where rq.mins is not null) median_mins,
      count(rq.id) filter (where rq.chosen) chosen,
      count(rq.id) filter (where rq.done) completed,
      count(rq.id) filter (where rq.reviewed) reviewed,
      count(distinct rq.buyer_id) buyers,
      count(distinct rq.buyer_id) filter (where rq.repeat) repeat_buyers
    from weeks k left join rq on rq.wk = k.wk
    group by k.wk
  )
  select jsonb_build_object(
    'from', v_from, 'weeks', v_weeks, 'tz', v_tz,
    'visits_since', (select min(day) from gimmi_v156_private.visits),
    'sessions', (select jsonb_build_object('fresh', coalesce(sum(x.fresh), 0), 'back', coalesce(sum(x.back), 0), 'since', (select min(day) from gimmi_v156_private.sessions))
                 from gimmi_v156_private.sessions x where x.day >= (v_from at time zone v_tz)::date),
    'cohorts', coalesce((select jsonb_agg(jsonb_build_object('week', w.wk, 'visits', w.visits, 'signups', w.signups, 'wishes', w.wishes,
        'mature24', w.mature24, 'mature48', w.mature48, 'offer24', w.offer24, 'offer48', w.offer48, 'with_offer', w.with_offer,
        'median_mins', round(w.median_mins), 'chosen', w.chosen, 'completed', w.completed, 'reviewed', w.reviewed,
        'buyers', w.buyers, 'repeat_buyers', w.repeat_buyers) order by w.wk desc) from w), '[]'::jsonb),
    'total', (select jsonb_build_object(
        'visits', (select coalesce(sum(v.n), 0) from gimmi_v156_private.visits v where v.day >= (v_from at time zone v_tz)::date),
        'signups', (select count(*) from auth.users u where u.created_at >= v_from),
        'wishes', count(*),
        'mature24', count(*) filter (where created_at <= now() - interval '24 hours'),
        'mature48', count(*) filter (where created_at <= now() - interval '48 hours'),
        'offer24', count(*) filter (where mins <= 1440), 'offer48', count(*) filter (where mins <= 2880),
        'with_offer', count(*) filter (where first_offer is not null),
        'median_mins', round(percentile_disc(0.5) within group (order by mins) filter (where mins is not null)),
        'chosen', count(*) filter (where chosen), 'completed', count(*) filter (where done), 'reviewed', count(*) filter (where reviewed),
        'buyers', count(distinct buyer_id), 'repeat_buyers', count(distinct buyer_id) filter (where repeat)) from rq))
  into v;
  return v;
end $function$

;

CREATE OR REPLACE FUNCTION public.gimmi_northstar_v158(p_weeks integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$

;

CREATE OR REPLACE FUNCTION gimmi_core.gimmi_control_today(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_req uuid; v_kind text; v jsonb;
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'today' then
    return jsonb_build_object(
      'users_today', (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'users_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'wishes_today', (select count(*) from public.requests r where (r.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'wishes_7d', (select count(*) from public.requests r where r.created_at > now() - interval '7 days'),
      'no_offer_24h', (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.created_at < now() - interval '24 hours'
                         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)),
      'errors_24h', (select coalesce(sum(d.hits), 0) from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '24 hours'),
      'db_percent', round(pg_catalog.pg_database_size(pg_catalog.current_database()) / (500.0 * 1024 * 1024) * 100),
      -- Новый аудит, п. 405: те же очереди, что во «Входящих модерации», — числа в двух панелях не расходятся.
      'queues', (select jsonb_object_agg(q.queue, q.open) from gimmi_moderation.queues() q),
      'queues_oldest', (select jsonb_object_agg(q.queue, q.oldest) from gimmi_moderation.queues() q));
  end if;

  if p_action = 'concierge' then
    return jsonb_build_object('items', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at,
             (select count(*) from gimi_v143_private.wish_views w where w.request_id = r.id) views,
             (select count(*) from public.seller_subscriptions s where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))) subscribed,
             (select coalesce(sum(l.sellers), 0) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id and l.kind = 'invited') invited,
             (select max(l.at) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id) last_at
        from public.requests r
       where r.status = 'open' and not r.is_hidden
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
       order by r.created_at limit 50) x), '[]'::jsonb));
  end if;

  if p_action = 'concierge_log' then
    v_req := (p_data ->> 'request_id')::uuid; v_kind := p_data ->> 'kind';
    if v_kind not in ('invited', 'hinted') then raise exception 'Неверная отметка' using errcode = '22023'; end if;
    if not exists (select 1 from public.requests r where r.id = v_req) then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
    insert into gimmi_ctl157_private.concierge_log (request_id, actor, kind, sellers, channel)
    values (v_req, auth.uid(), v_kind, least(greatest(coalesce((p_data ->> 'sellers')::int, 0), 0), 100), coalesce(nullif(p_data ->> 'channel', ''), 'other'));
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'sellers' then
    with o30 as (
      select o.seller_id, o.created_at, r.created_at req_at, o.id, o.request_id
        from public.offers o join public.requests r on r.id = o.request_id
       where o.created_at > now() - interval '30 days' and o.seller_id <> r.buyer_id
    ), last_offer as (
      select o.seller_id, max(o.created_at) last_at from public.offers o group by o.seller_id
    )
    select jsonb_build_object(
      'active_7d', (select count(distinct seller_id) from o30 where created_at > now() - interval '7 days'),
      'active_30d', (select count(distinct seller_id) from o30),
      'subscribed', (select count(distinct s.seller_id) from public.seller_subscriptions s where s.enabled),
      'offers_7d', (select count(*) from o30 where created_at > now() - interval '7 days'),
      'median_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from created_at - req_at) / 60)::numeric) from o30),
      'answered_2h', (select round(100.0 * count(*) filter (where created_at - req_at <= interval '2 hours') / nullif(count(*), 0)) from o30),
      'win_share', (select round(100.0 * count(*) filter (where exists (select 1 from public.deals d where d.offer_id = o30.id)) / nullif(count(*), 0)) from o30),
      'silent', coalesce((select jsonb_agg(jsonb_build_object('id', l.seller_id, 'name', coalesce(p.display_name, 'Продавец'), 'last_at', l.last_at) order by l.last_at desc)
                  from (select * from last_offer where last_at < now() - interval '7 days' and last_at > now() - interval '60 days' order by last_at desc limit 20) l
                  left join public.profiles p on p.id = l.seller_id), '[]'::jsonb)
    ) into v;
    return v;
  end if;

  if p_action = 'retention' then
    -- Новый аудит, п. 553: итог раз в сутки считает ночная задача (gimmi-control-nightly) и кладёт в
    -- gimmi_core.control_cache; экран читает готовое. computed_at — когда посчитано.
    select c.data || jsonb_build_object('computed_at', c.computed_at) into v
      from gimmi_core.control_cache c where c.key = 'retention';
    if v is null then
      -- Первый заход до ночного расчёта (сразу после выкладки): считаем один раз и сохраняем.
      perform gimmi_core.gimmi_control_nightly();
      select c.data || jsonb_build_object('computed_at', c.computed_at) into v
        from gimmi_core.control_cache c where c.key = 'retention';
    end if;
    return v;
  end if;

  raise exception 'Неизвестное действие' using errcode = '22023';
end $function$

;

revoke all on function gimmi_v156_private.funnel(integer) from public, anon, authenticated;
revoke all on function public.gimmi_northstar_v158(integer) from public, anon;
grant execute on function public.gimmi_northstar_v158(integer) to authenticated;
revoke all on function gimmi_core.gimmi_control_today(text, jsonb) from public, anon, authenticated;

delete from gimmi_core.control_cache where key = 'first_offer_method';
drop function gimmi_core.first_offer(timestamptz, timestamptz);
drop function gimmi_core.weeks_from(integer);
