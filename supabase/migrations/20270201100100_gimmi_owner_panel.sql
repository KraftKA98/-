-- Аудит 164.3.136: сводки владельца. FIX-002 — сутки по Екатеринбургу в прежней аналитике; ADM-003 — одно правило, что считать желанием;
-- PERF-008 — воронка и «Рынок» одним проходом; ADM-001, ADM-002 — сделки без движения, копии, задачи и доставка в «Сегодня»;
-- ADM-005 — журнал прав и настроек; ADM-007 — «не введено» и оборот по цене сделки; BIZ-001 — письма в очереди и связь с авторами.
set local lock_timeout = '2s';

-- ---------- Одно правило для всех сводок (ADM-003) ----------
-- Не считаются желания, скрытые модератором, и желания владельца, модераторов и ограниченных аккаунтов.
create or replace view gimmi_core.counted_requests as
  select r.id, r.buyer_id, r.title, r.category, r.city, r.budget, r.status, r.created_at, r.expires_at, r.expired_at
    from public.requests r
   where not r.is_hidden
     and r.buyer_id not in (select o.user_id from public.hochu_owners o)
     and r.buyer_id not in (select a.user_id from public.hochu_admins a)
     and r.buyer_id not in (select s.user_id from public.hochu_suspensions s);
revoke all on gimmi_core.counted_requests from public, anon, authenticated;
insert into gimmi_core.control_cache (key, data) values ('counted_method', '{"note": "ADM-003: с этой даты в сводках не считаются скрытые желания и желания команды и ограниченных аккаунтов"}')
  on conflict (key) do nothing;

-- Желания с первым чужим предложением, сделкой и отзывом — по неделям и за весь срок (week = null), одним проходом.
create or replace function gimmi_core.wish_weeks(p_weeks integer) returns table (week timestamptz, facts jsonb, first_offer jsonb)
language sql stable security definer set search_path = '' set jit = off as $$
  with b as (select gimmi_core.weeks_from(p_weeks) as since),
  k as (select g as at, g at time zone 'Asia/Yekaterinburg' as wk from b, generate_series(b.since at time zone 'Asia/Yekaterinburg', now() at time zone 'Asia/Yekaterinburg', interval '1 week') g),
  req as materialized (select r.id, r.buyer_id, r.created_at, r.status, date_trunc('week', r.created_at at time zone 'Asia/Yekaterinburg') as at
                         from gimmi_core.counted_requests r, b where r.created_at >= b.since),
  f as (select o.request_id, min(o.created_at) as first_at, count(*) as n from req join public.offers o on o.request_id = req.id where o.seller_id <> req.buyer_id group by o.request_id),
  d as (select x.request_id, bool_or(x.status = 'completed') as done, bool_or(x.status = 'completed' and s.deal_id is not null) as reviewed
          from req join public.deals x on x.request_id = req.id left join public.seller_reviews s on s.deal_id = x.id group by x.request_id),
  p as (select r.buyer_id, min(r.created_at) as born from public.requests r where r.buyer_id in (select req.buyer_id from req) group by r.buyer_id),
  q as (select k.at, k.wk, req.id, req.buyer_id, req.created_at, req.status, f.first_at, f.first_at - req.created_at as took, coalesce(f.n, 0) as n, d.request_id is not null as chosen, d.done, d.reviewed,
               p.born < req.created_at as again, p.born < k.wk as returning
          from k left join req on req.at = k.at left join f on f.request_id = req.id left join d on d.request_id = req.id left join p on p.buyer_id = req.buyer_id)
  select case when grouping(q.wk) = 0 then q.wk end,
    jsonb_build_object('wishes', count(q.id),
      'mature24', count(q.id) filter (where q.created_at <= now() - interval '24 hours'), 'mature48', count(q.id) filter (where q.created_at <= now() - interval '48 hours'),
      'offer24', count(*) filter (where q.took <= interval '24 hours'), 'offer48', count(*) filter (where q.took <= interval '48 hours'), 'with_offer', count(q.first_at),
      'chosen', count(q.id) filter (where q.chosen), 'completed', count(*) filter (where q.done), 'reviewed', count(*) filter (where q.reviewed),
      'buyers', count(distinct q.buyer_id), 'repeat_buyers', count(distinct q.buyer_id) filter (where q.again),
      'offers_per_wish', round(avg(q.n) filter (where q.id is not null), 1), 'returning_buyers', count(distinct q.buyer_id) filter (where q.returning)),
    -- Те же поля и правила, что у gimmi_core.first_offer (сверка — owner_panel_test.sql).
    jsonb_build_object('from', coalesce(case when grouping(q.wk) = 0 then q.wk end, min(q.wk)), 'to', case when grouping(q.wk) = 0 then q.wk + interval '7 days' end,
      'wishes', count(q.id), 'answered', count(q.first_at), 'waiting', count(q.id) filter (where q.first_at is null and q.status = 'open'), 'closed', count(q.id) filter (where q.first_at is null and q.status <> 'open'),
      'median_minutes', round((percentile_disc(0.5) within group (order by extract(epoch from q.took) / 60) filter (where q.first_at is not null))::numeric),
      'answered_2h', count(*) filter (where q.took <= interval '2 hours'), 'mature_2h', count(q.id) filter (where q.created_at <= now() - interval '2 hours'),
      'answered_24h', count(*) filter (where q.took <= interval '24 hours'), 'mature_24h', count(q.id) filter (where q.created_at <= now() - interval '24 hours'))
    from q group by grouping sets ((q.wk), ())
$$;
revoke all on function gimmi_core.wish_weeks(integer) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_core.first_offer(p_from timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with w as (
    select r.created_at, r.status,
           (select min(o.created_at) from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id) as first_at
      from gimmi_core.counted_requests r
     where r.created_at >= p_from and (p_to is null or r.created_at < p_to)
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'wishes', count(*),
    'answered', count(first_at),
    'waiting', count(*) filter (where first_at is null and status = 'open'),
    'closed', count(*) filter (where first_at is null and status <> 'open'),
    'median_minutes', round((percentile_disc(0.5) within group (order by extract(epoch from first_at - created_at) / 60)
                             filter (where first_at is not null))::numeric),
    'answered_2h', count(*) filter (where first_at <= created_at + interval '2 hours'),
    'mature_2h', count(*) filter (where created_at <= now() - interval '2 hours'),
    'answered_24h', count(*) filter (where first_at <= created_at + interval '24 hours'),
    'mature_24h', count(*) filter (where created_at <= now() - interval '24 hours'))
    from w
$function$;

create or replace function gimmi_v156_private.funnel(p_weeks integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_tz constant text := 'Asia/Yekaterinburg'; v_from timestamptz; v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26); v jsonb; v_total jsonb; v_first jsonb;
begin
  v_from := gimmi_core.weeks_from(v_weeks);
  with f as materialized (select * from gimmi_core.wish_weeks(v_weeks)),
  u as (select date_trunc('week', a.created_at at time zone v_tz) at time zone v_tz as week, count(*) as n from auth.users a where a.created_at >= v_from group by 1),
  s as (select date_trunc('week', x.day::timestamp) at time zone v_tz as week, sum(x.n) as n from gimmi_v156_private.visits x where x.day >= (v_from at time zone v_tz)::date group by 1)
  select coalesce(jsonb_agg(f.facts || jsonb_build_object('week', (f.week at time zone v_tz)::date, 'visits', coalesce(s.n, 0), 'signups', coalesce(u.n, 0),
           'median_mins', f.first_offer -> 'median_minutes', 'first_offer', f.first_offer) order by f.week desc) filter (where f.week is not null), '[]'::jsonb),
         (jsonb_agg(f.facts) filter (where f.week is null)) -> 0, (jsonb_agg(f.first_offer) filter (where f.week is null)) -> 0
    into v, v_total, v_first
    from f left join u on u.week = f.week left join s on s.week = f.week;
  -- п. 412: median_mins остаётся для выложенного сайта.
  return jsonb_build_object(
    'from', v_from, 'weeks', v_weeks, 'tz', v_tz, 'counted_since', (select c.computed_at from gimmi_core.control_cache c where c.key = 'counted_method'),
    'visits_since', (select min(day) from gimmi_v156_private.visits),
    'sessions', (select jsonb_build_object('fresh', coalesce(sum(x.fresh), 0), 'back', coalesce(sum(x.back), 0), 'since', (select min(day) from gimmi_v156_private.sessions))
                 from gimmi_v156_private.sessions x where x.day >= (v_from at time zone v_tz)::date),
    'cohorts', v,
    'total', v_total || jsonb_build_object(
        'visits', (select coalesce(sum(x.n), 0) from gimmi_v156_private.visits x where x.day >= (v_from at time zone v_tz)::date),
        'signups', (select count(*) from auth.users a where a.created_at >= v_from),
        'first_offer', v_first || jsonb_build_object('weeks', v_weeks), 'median_mins', v_first -> 'median_minutes'));
end $$;

create or replace function public.gimmi_northstar_v158(p_weeks integer default 8) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level(); v jsonb; v_first jsonb;
  v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26); v_from timestamptz := gimmi_core.weeks_from(v_weeks);
begin
  with f as materialized (select * from gimmi_core.wish_weeks(v_weeks)),
  s as (select date_trunc('week', o.created_at at time zone 'Asia/Yekaterinburg') at time zone 'Asia/Yekaterinburg' as week, count(distinct o.seller_id) as n
          from public.offers o where o.created_at >= v_from group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('week', f.week, 'wishes', f.facts -> 'wishes', 'answered_24h', f.first_offer -> 'answered_24h',
           'answered_pct', round(100.0 * (f.first_offer ->> 'answered_24h')::int / nullif((f.facts ->> 'wishes')::int, 0)),
           'median_first_min', f.first_offer -> 'median_minutes', 'answered', f.first_offer -> 'answered', 'waiting', f.first_offer -> 'waiting',
           'offers_per_wish', f.facts -> 'offers_per_wish', 'chosen_pct', round(100.0 * (f.facts ->> 'chosen')::int / nullif((f.facts ->> 'wishes')::int, 0)),
           'active_sellers', coalesce(s.n, 0), 'returning_buyers', f.facts -> 'returning_buyers', 'buyers', f.facts -> 'buyers') order by f.week) filter (where f.week is not null), '[]'::jsonb),
         (jsonb_agg(f.first_offer) filter (where f.week is null)) -> 0
    into v, v_first from f left join s on s.week = f.week;
  return jsonb_build_object('level', v_level, 'first_offer', v_first || jsonb_build_object('weeks', v_weeks), 'weeks', v);
end $$;

CREATE OR REPLACE FUNCTION public.gimmi_growth(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_weeks int := least(greatest(coalesce((p_data ->> 'weeks')::int, 4), 1), 26);
  v_day date;
  v_from timestamptz;
begin
  if p_action <> 'get' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  v_day := (date_trunc('week', now() at time zone v_tz) - (v_weeks - 1) * interval '1 week')::date;
  v_from := v_day::timestamp at time zone v_tz;
  return jsonb_build_object(
    'weeks', v_weeks, 'from', v_day, 'can_manage', v_level = 'owner',
    'since', (select min(t.day) from gimmi_growth.steps t),
    'steps', (select coalesce(jsonb_object_agg(x.step, jsonb_build_object('n', x.n, 'phone', x.phone, 'desktop', x.desktop, 'app', x.app)), '{}'::jsonb) from (
        select t.step, sum(t.n) as n, coalesce(sum(t.n) filter (where t.device = 'phone'), 0) as phone,
               coalesce(sum(t.n) filter (where t.device = 'desktop'), 0) as desktop, coalesce(sum(t.n) filter (where t.device = 'app'), 0) as app
        from gimmi_growth.steps t where t.day >= v_day group by t.step) x),
    'by_week', (select coalesce(jsonb_agg(jsonb_build_object('week', x.wk, 'steps', x.s) order by x.wk desc), '[]'::jsonb) from (
        select y.wk, jsonb_object_agg(y.step, y.n) as s from (
          select date_trunc('week', t.day)::date as wk, t.step, sum(t.n) as n from gimmi_growth.steps t where t.day >= v_day group by 1, 2) y
        group by y.wk) x),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('source', x.source, 'steps', x.s) order by x.top desc, x.source), '[]'::jsonb) from (
        select y.source, jsonb_object_agg(y.step, y.n) as s, coalesce(max(y.n) filter (where y.step = 'open'), 0) as top from (
          select t.source, t.step, sum(t.n) as n from gimmi_growth.steps t where t.day >= v_day group by 1, 2) y
        group by y.source order by 3 desc, 1 limit 12) x),
    -- Продавцом считается тот, кто подписался на категорию, указал в профиле компанию или отправил предложение.
    'sellers', (select jsonb_build_object('registered', count(*), 'sellers', count(*) filter (where s.seller), 'offered', count(*) filter (where s.first_offer is not null),
          'chosen', count(*) filter (where s.chosen), 'completed', count(*) filter (where s.completed),
          'median_hours', round((percentile_cont(0.5) within group (order by extract(epoch from s.first_offer - s.created_at) / 3600) filter (where s.first_offer is not null))::numeric, 1))
        from (
          select u.created_at, f.first_offer,
            f.first_offer is not null or exists (select 1 from public.seller_subscriptions c where c.seller_id = u.id)
              or exists (select 1 from public.profiles p where p.id = u.id and p.seller_type = 'business') as seller,
            exists (select 1 from public.deals d where d.seller_id = u.id) as chosen,
            exists (select 1 from public.deals d where d.seller_id = u.id and d.status = 'completed') as completed
          from auth.users u
          cross join lateral (select min(o.created_at) as first_offer from public.offers o where o.seller_id = u.id) f
          where u.created_at >= v_from) s),
    'invites', (select jsonb_build_object('wishes', count(*), 'invited', count(*) filter (where i.sent > 0), 'sent', coalesce(sum(i.sent), 0),
          'opened', coalesce(sum(i.opened), 0), 'answered', coalesce(sum(i.answered), 0))
        from gimmi_core.counted_requests r cross join lateral (select count(*) as sent, count(l.opened_at) as opened, count(l.answered_at) as answered
          from gimmi_invites.links l where l.request_id = r.id) i where r.created_at >= v_from),
    'digest', (select jsonb_build_object('sent', count(*), 'sellers', count(distinct d.user_id), 'returned', count(d.returned_at))
        from gimmi_digest.sent d where d.sent_at >= v_from),
    'points', (select jsonb_build_object('signs', (select count(*) from gimmi_points.signs), 'active', count(distinct w.code), 'wishes', count(*),
          'offered', count(*) filter (where exists (select 1 from public.offers o where o.request_id = w.request_id)))
        from gimmi_points.wishes w where w.created_at >= v_from),
    -- Расходы видит только владелец, как и раздел «Доход и затраты».
    'channels', case when v_level = 'owner' then (
        with people as (
          select date_trunc('month', u.created_at at time zone v_tz)::date as month, us.source, us.campaign, us.user_id,
                 exists (select 1 from public.requests r where r.buyer_id = us.user_id) as wished
          from gimmi_v156_private.user_sources us join auth.users u on u.id = us.user_id
          where u.created_at >= (date_trunc('month', now() at time zone v_tz) - interval '5 months') at time zone v_tz
        ), keys as (
          select a.month, a.source, a.campaign from gimmi_growth.ad_costs a where a.month >= (date_trunc('month', now() at time zone v_tz) - interval '5 months')::date
          union select p.month, p.source, p.campaign from people p
        ), months as (
          -- П. 863: источник есть только у тех, кто разрешил аналитику; всех регистраций месяца база знает и без неё.
          select date_trunc('month', u.created_at at time zone v_tz)::date as month, count(*) as registered, count(us.user_id) as known
          from auth.users u left join gimmi_v156_private.user_sources us on us.user_id = u.id
          where u.created_at >= (date_trunc('month', now() at time zone v_tz) - interval '5 months') at time zone v_tz group by 1
        ), counted as (
          select k.month, k.source, k.campaign, a.rub, g.signups, g.wishers
          from keys k
          left join gimmi_growth.ad_costs a using (month, source, campaign)
          -- Расход без кампании — на весь источник: в знаменателе все регистрации источника за месяц.
          cross join lateral (select count(*) as signups, count(*) filter (where p.wished) as wishers from people p
            where p.month = k.month and p.source = k.source and (p.campaign = k.campaign or (k.campaign = '' and a.rub is not null))) g
        )
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(c.month, 'YYYY-MM'), 'source', c.source, 'campaign', c.campaign, 'rub', c.rub,
            'signups', c.signups, 'wishers', c.wishers, 'cac', case when c.rub is not null and c.signups > 0 then round(c.rub / c.signups, 2) end,
            'registered', coalesce(m.registered, 0), 'known', coalesce(m.known, 0))
          order by c.month desc, c.rub desc nulls last, c.signups desc, c.source, c.campaign), '[]'::jsonb)
        from (select * from counted order by month desc, rub desc nulls last, signups desc limit 60) c left join months m using (month)) end);
end $function$;

-- ---------- Сделки без движения (ADM-002) ----------
-- Этап не менялся дольше трёх суток. Без переписки, имён и цен: желание, этап, чей шаг, сколько стоит.
create or replace function gimmi_core.stalled_deals() returns table (deal_id uuid, request_id uuid, offer_id uuid, buyer_id uuid, seller_id uuid, title text, stage text, step text, idle_at timestamptz, reminded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, d.request_id, d.offer_id, d.buyer_id, d.seller_id, r.title, x.stage,
         case when x.stage = 'selected' then case when coalesce(f.buyer_agreed, false) = coalesce(f.seller_agreed, false) then 'both' when f.buyer_agreed then 'seller' else 'buyer' end
              when gimmi_market.receivable(x.stage, gimmi_market.deal_service(d.request_id)) then 'buyer' else 'seller' end,
         i.at, (select max(a.created_at) from public.hochu_admin_audit_v16 a where a.action = 'remind_deal' and a.target_id = d.id)
    from public.deals d
    join gimmi_core.counted_requests r on r.id = d.request_id
    left join hochu_workspace_private.flow f on f.deal_id = d.id
    cross join lateral (select coalesce(f.stage, 'selected') as stage) x
    cross join lateral (select gimmi_market.deal_idle(d.id) as at) i
   where d.status = 'selected' and x.stage not in ('completed', 'cancelled') and d.selected_at < now() - interval '3 days' and i.at < now() - interval '3 days'
$$;
revoke all on function gimmi_core.stalled_deals() from public, anon, authenticated;
create index if not exists admin_audit_remind_deal on public.hochu_admin_audit_v16 (target_id, created_at desc) where action = 'remind_deal';

create or replace function gimmi_core.gimmi_control_deals(p_action text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_level text := gimmi_v156_private.admin_level(); v_deal uuid; s record; v_n integer;
begin
  if p_action = 'stalled' then
    return (select jsonb_build_object('total', count(*), 'items', coalesce(jsonb_agg(jsonb_build_object('deal_id', x.deal_id, 'request_id', x.request_id, 'title', x.title,
        'stage', x.stage, 'step', x.step, 'idle_at', x.idle_at, 'reminded_at', x.reminded_at) order by x.idle_at) filter (where x.place <= 50), '[]'::jsonb))
      from (select d.*, row_number() over (order by d.idle_at) as place from gimmi_core.stalled_deals() d) x);
  end if;
  -- Напоминание сторонам — обычным уведомлением сайта, тем же текстом, что у задачи gimi-stalled-deals-v59.
  v_deal := (p_data ->> 'deal_id')::uuid;
  perform 1 from public.deals d where d.id = v_deal for update;
  select * into s from gimmi_core.stalled_deals() d where d.deal_id = v_deal;
  if s.deal_id is null then raise exception 'Эта сделка уже не стоит на месте — обнови список' using errcode = 'P0002'; end if;
  if s.reminded_at > now() - interval '3 days' then raise exception 'По этой сделке уже напоминали: следующий раз — через три дня после прошлого' using errcode = '55000'; end if;
  if hochu_workspace_private.blocked(s.buyer_id, s.seller_id) or exists (select 1 from hochu_growth_private.cases c where c.deal_id = v_deal and c.status = 'open') then
    raise exception 'По сделке открыта претензия или один из участников закрыл общение — напоминание не отправлено' using errcode = '55000';
  end if;
  with side as (
    select u.id from (values (s.buyer_id, 'buyer'), (s.seller_id, 'seller')) u(id, role)
     where (s.step = 'both' or s.step = u.role)
       and not exists (select 1 from gimi_journey_private.preferences p where p.user_id = u.id and not p.enabled)
       and not exists (select 1 from public.hochu_suspensions z where z.user_id = u.id)
  ), mark as (
    insert into gimi_journey_private.reminders as w (user_id, deal_id, sent, last_at) select side.id, v_deal, 1, clock_timestamp() from side
    on conflict (user_id, deal_id) do update set last_at = excluded.last_at
  )
  insert into public.notifications (recipient_id, title, body, request_id, offer_id)
  select side.id, 'Сделка ждёт следующего шага', 'Этап сделки не менялся несколько дней. Открой переписку, уточни условия или продолжи этапы сделки. Напоминания можно отключить в профиле.', s.request_id, s.offer_id from side;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Участник, чей сейчас шаг, отключил напоминания' using errcode = '55000'; end if;
  insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (auth.uid(), 'remind_deal', v_deal, jsonb_build_object('sent', v_n, 'stage', s.stage));
  return jsonb_build_object('ok', true, 'sent', v_n);
end $$;
revoke all on function gimmi_core.gimmi_control_deals(text, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION gimmi_core.gimmi_control_today(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_kind text; v jsonb; v_reqs uuid[]; v_older boolean := coalesce((p_data ->> 'older')::boolean, false); v_city text; v_cat text; v_n integer;
  v_weeks int := least(greatest(coalesce((p_data ->> 'weeks')::int, 8), 1), 26);
begin
  p_data := coalesce(p_data, '{}'::jsonb);

  if p_action = 'today' then
    return jsonb_build_object(
      'users_today', (select count(*) from auth.users u where (u.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'users_7d', (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'wishes_today', (select count(*) from gimmi_core.counted_requests r where (r.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date),
      'wishes_7d', (select count(*) from gimmi_core.counted_requests r where r.created_at > now() - interval '7 days'),
      'no_offer_24h', (select count(*) from gimmi_core.counted_requests r where r.status = 'open' and r.created_at < now() - interval '24 hours'
                         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)),
      'counted', true,
      -- ADM-001, ADM-002: сделки без движения, копии, фоновые задачи и доставка — теми же правилами, что в разделах.
      'stalled', (select jsonb_build_object('n', count(*), 'oldest', min(d.idle_at)) from gimmi_core.stalled_deals() d),
      'backup', (select jsonb_build_object('db', max(b.made_at) filter (where b.kind = 'db' and b.ok), 'files', max(b.made_at) filter (where b.kind = 'storage' and b.ok),
                   'check', max(b.made_at) filter (where b.kind = 'restore_check'),
                   'check_ok', (select l.ok from gimmi_ops_v151.backups l where l.kind = 'restore_check' order by l.made_at desc limit 1)) from gimmi_ops_v151.backups b),
      'delivery', jsonb_build_object('tick_at', (select max(t.last_finished_at) from gimmi_ops_v151.tasks t where t.enabled),
                   'task_errors', (select count(*) from gimmi_ops_v151.tasks t where t.enabled and t.last_status in ('error', 'timeout', 'failed')),
                   'push_lost', (select count(*) from gimmi_push.sends p where p.state = 'lost' and p.created_at > now() - interval '24 hours')),
      -- BIZ-001: письма в очереди и авторы открытых желаний, до которых сайт достучится, когда они его закрыли. Почта — канал,
      -- только если письма действительно уходят (за неделю отправлено хоть одно).
      'mail_queue', (select count(*) from gimmi_mail157_private.outbox m where m.sent_at is null),
      'reach', (select jsonb_build_object('authors', count(*), 'reached', count(*) filter (where
                     exists (select 1 from gimi_private.push_subscriptions_v67 p where p.user_id = a.id)
                     or gimmi_v156_private.flag('messenger_notify') and exists (select 1 from gimmi_messenger.links l where l.user_id = a.id)
                     or exists (select 1 from gimmi_mail157_private.outbox m where m.sent_at > now() - interval '7 days')
                        and not exists (select 1 from gimmi_mailpref157_private.prefs f where f.user_id = a.id and not f.offers)))
                   from (select distinct r.buyer_id as id from gimmi_core.counted_requests r where r.status = 'open' and r.expired_at is null and (r.expires_at is null or r.expires_at > now())) a),
      'errors_24h', (select coalesce(sum(d.hits), 0) from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '24 hours'),
      'db_percent', round(pg_catalog.pg_database_size(pg_catalog.current_database()) / (500.0 * 1024 * 1024) * 100),
      -- Новый аудит, п. 405: те же очереди, что во «Входящих модерации», — числа в двух панелях не расходятся.
      'queues', (select jsonb_object_agg(q.queue, q.open) from gimmi_moderation.queues() q),
      'queues_oldest', (select jsonb_object_agg(q.queue, q.oldest) from gimmi_moderation.queues() q));
  end if;

  if p_action = 'concierge' then
    -- Новый аудит, п. 408: отбор по городу и категории (одного продавца зовут сразу на несколько желаний), списки для
    -- отбора со счётом, и called — скольких подходящих продавцов сайт уже позвал сам (журнал волн gimmi_outbox.wish_calls).
    v_city := nullif(p_data ->> 'city', ''); v_cat := nullif(p_data ->> 'category', '');
    with base as materialized (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at
        from gimmi_core.counted_requests r
       where r.status = 'open' and (not v_older or r.created_at < now() - interval '24 hours')
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
    ), pick as (
      select b.* from base b where (v_city is null or b.city = v_city) and (v_cat is null or b.category = v_cat)
    )
    select jsonb_build_object(
      'counted', true, 'older', v_older,   -- эхо отбора: прежний сервер его не знает, и сайт не пишет «дольше суток»
      'items', coalesce((select jsonb_agg(x order by x.created_at) from (
        select r.id, r.title, r.category, r.city, r.budget, r.created_at,
               (select count(*) from gimi_v143_private.wish_views w where w.request_id = r.id) views,
               (select count(*) from public.seller_subscriptions s where s.enabled and s.category = any(public.gimmi_category_keys_v158(r.category))) subscribed,
               (select coalesce(sum(l.sellers), 0) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id and l.kind = 'invited') invited,
               (select count(*) from gimmi_outbox.wish_calls c where c.request_id = r.id) called,
               (select max(l.at) from gimmi_ctl157_private.concierge_log l where l.request_id = r.id) last_at
          from pick r order by r.created_at limit 50) x), '[]'::jsonb),
      'total', (select count(*) from pick),
      'cities', coalesce((select jsonb_agg(jsonb_build_object('name', c.city, 'n', c.n) order by c.n desc, c.city)
                  from (select b.city, count(*) n from base b where coalesce(b.city, '') <> '' group by b.city order by count(*) desc, b.city limit 40) c), '[]'::jsonb),
      'categories', coalesce((select jsonb_agg(jsonb_build_object('name', c.category, 'n', c.n) order by c.n desc, c.category)
                  from (select b.category, count(*) n from base b where coalesce(b.category, '') <> '' group by b.category order by count(*) desc, b.category limit 40) c), '[]'::jsonb))
      into v;
    return v;
  end if;

  if p_action = 'concierge_log' then
    -- п. 408: одно сообщение продавцу может звать сразу на несколько желаний — отметка ставится каждому (не больше 10).
    v_kind := p_data ->> 'kind';
    if v_kind not in ('invited', 'hinted') then raise exception 'Неверная отметка' using errcode = '22023'; end if;
    v_reqs := case when jsonb_typeof(p_data -> 'request_ids') = 'array'
                   then array(select t::uuid from jsonb_array_elements_text(p_data -> 'request_ids') t)
                   else array[(p_data ->> 'request_id')::uuid] end;
    if coalesce(cardinality(v_reqs), 0) = 0 or cardinality(v_reqs) > 10 then
      raise exception 'За один раз можно отметить от 1 до 10 желаний' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_reqs) x where x is null or not exists (select 1 from public.requests r where r.id = x)) then
      raise exception 'Желание не найдено' using errcode = 'P0002';
    end if;
    with ins as (
      insert into gimmi_ctl157_private.concierge_log (request_id, actor, kind, sellers, channel)
      select x, auth.uid(), v_kind, least(greatest(coalesce((p_data ->> 'sellers')::int, 0), 0), 100), coalesce(nullif(p_data ->> 'channel', ''), 'other')
        from (select distinct u from unnest(v_reqs) u) d(x)
      returning id)
    select jsonb_agg(id order by id) into v from ins;
    return jsonb_build_object('ok', true, 'ids', v);
  end if;

  if p_action = 'concierge_undo' then
    -- п. 408: телефон не сообщает, отправлено ли приглашение, — свою свежую отметку можно убрать. Экран даёт на это
    -- пять секунд, сервер — минуту (медленная связь). Чужие и старые отметки остаются в журнале.
    with gone as (
      delete from gimmi_ctl157_private.concierge_log l
       where l.id in (select t::bigint from jsonb_array_elements_text(coalesce(p_data -> 'ids', '[]'::jsonb)) t)
         and l.actor = auth.uid() and l.at > now() - interval '1 minute'
      returning 1)
    select count(*) into v_n from gone;
    if v_n = 0 then
      raise exception 'Отметку уже нельзя отменить: прошло больше минуты или её поставил другой человек' using errcode = '55000', hint = 'undo_late';
    end if;
    return jsonb_build_object('ok', true, 'removed', v_n);
  end if;

  if p_action = 'sellers' then
    with o30 as (
      select o.seller_id, o.created_at, r.created_at req_at, o.id, o.request_id
        from public.offers o join public.requests r on r.id = o.request_id
       where o.created_at > now() - interval '30 days' and o.seller_id <> r.buyer_id
    ), last_offer as (
      select o.seller_id, max(o.created_at) last_at from public.offers o group by o.seller_id
    ), f30 as (
      select gimmi_core.first_offer(now() - interval '30 days') d
    )
    select jsonb_build_object(
      'active_7d', (select count(distinct seller_id) from o30 where created_at > now() - interval '7 days'),
      'active_30d', (select count(distinct seller_id) from o30),
      'subscribed', (select count(distinct s.seller_id) from public.seller_subscriptions s where s.enabled),
      'offers_7d', (select count(*) from o30 where created_at > now() - interval '7 days'),
      -- п. 412: скорость ответа — общей функцией, по первому предложению на желание. Прежние два поля — за 30 дней
      -- (их читает выложенный сайт), first_offer — за те же недели, что «Воронка» и «Рынок».
      'median_minutes', (select f.d -> 'median_minutes' from f30 f),
      'answered_2h', (select round(100.0 * (f.d ->> 'answered_2h')::int / nullif((f.d ->> 'mature_2h')::int, 0)) from f30 f),
      'first_offer', gimmi_core.first_offer(gimmi_core.weeks_from(v_weeks)) || jsonb_build_object('weeks', v_weeks),
      'first_offer_since', (select c.computed_at from gimmi_core.control_cache c where c.key = 'first_offer_method'),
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
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_control(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_action in ('today', 'concierge', 'concierge_log', 'concierge_undo', 'sellers', 'retention') then
    return gimmi_core.gimmi_control_today(p_action, p_data);
  end if;
  if p_action in ('stalled', 'stalled_remind') then return gimmi_core.gimmi_control_deals(p_action, coalesce(p_data, '{}'::jsonb)); end if;
  return gimmi_core.gimmi_control_market(p_action, p_data);
end $function$;

-- ---------- Прежняя аналитика: сутки по Екатеринбургу (FIX-002) ----------
CREATE OR REPLACE FUNCTION public.hochu_owner_analytics_v13()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; v_tz constant text := 'Asia/Yekaterinburg'; v_today date := (now() at time zone v_tz)::date;
 v_since timestamptz := (v_today - 13)::timestamp at time zone v_tz;
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 with c as materialized (select r.id, r.category, r.created_at from gimmi_core.counted_requests r),
 s as (select t::date as day from generate_series(v_today-13,v_today,interval '1 day') t),
 -- По дням — одним проходом каждой таблицы.
 e as (select (x.at at time zone v_tz)::date as day, count(*) filter (where x.k=1) as u, count(*) filter (where x.k=2) as r, count(*) filter (where x.k=3) as o from (
   select created_at as at, 1 as k from auth.users where created_at >= v_since union all select created_at, 2 from c where created_at >= v_since
   union all select created_at, 3 from public.offers where created_at >= v_since) x group by 1),
 done as (select coalesce(d.offer_price,o.price) as price, c.id is not null as counted from public.deals d join public.offers o on o.id=d.offer_id left join c on c.id=d.request_id where d.status='completed')
 select jsonb_build_object(
  'tz',v_tz,'counted',true,
  'users_today',(select count(*) from auth.users where created_at >= v_today::timestamp at time zone v_tz),
  'users_7d',(select count(*) from auth.users where created_at >= now()-interval '7 days'),
  'users_30d',(select count(*) from auth.users where created_at >= now()-interval '30 days'),
  'requests_30d',(select count(*) from c where created_at >= now()-interval '30 days'),
  'offers_30d',(select count(*) from public.offers where created_at >= now()-interval '30 days'),
  'completed_deals',(select count(*) from done),
  -- ADM-007: цена, записанная в сделке. Она уже за всё количество (price-unit-v122.js), поэтому не умножается.
  'completed_value',(select coalesce(sum(price),0) from done),
  'conversion_percent',(select case when count(*)=0 then 0 else round(100.0*(select count(*) from done where counted)/count(*),1) end from c),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',to_char(s.day,'DD.MM'),'users',coalesce(e.u,0),'requests',coalesce(e.r,0),'offers',coalesce(e.o,0)) order by s.day),'[]'::jsonb) from s left join e on e.day=s.day),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object('category',t.category,'requests',t.n) order by t.n desc,t.category),'[]'::jsonb) from (select category,count(*) n from c group by category order by n desc,category limit 10) t)
 ) into result;
 return result;
end $function$;

-- ---------- Доход и затраты (ADM-007) ----------
CREATE OR REPLACE FUNCTION public.gimmi_money(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_month date; v_out jsonb;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_owner_v11(), false) then
    raise exception 'Раздел доступен только владельцу' using errcode = '42501';
  end if;
  if p_action = 'set' then
    begin
      v_month := to_date(p_data->>'month', 'YYYY-MM');
    exception when others then
      raise exception 'Месяц — в виде ГГГГ-ММ' using errcode = '22023';
    end;
    if v_month is null or v_month > date_trunc('month', now())::date or v_month < date '2026-01-01' then
      raise exception 'Месяц — не раньше января 2026 и не позже текущего' using errcode = '22023';
    end if;
    insert into gimmi_money.costs (month, infra_rub, ai_call_rub)
    values (v_month, greatest(0, coalesce((p_data->>'infra_rub')::numeric, 0)), greatest(0, coalesce((p_data->>'ai_call_rub')::numeric, 0)))
    on conflict (month) do update set infra_rub = excluded.infra_rub, ai_call_rub = excluded.ai_call_rub, updated_at = now();
  elsif p_action <> 'get' then
    raise exception 'Неизвестное действие' using errcode = '22023';
  end if;

  select jsonb_agg(row_to_json(x) order by x.month desc) into v_out from (
    select to_char(m.month, 'YYYY-MM') as month, a.active, o.paying, o.revenue_rub, ai.calls as ai_calls,
           -- ADM-007: затраты не введены — пусто, а не ноль.
           c.month is not null as entered, c.ai_call_rub, round(ai.calls * c.ai_call_rub, 2) as ai_rub, c.infra_rub, round(ai.calls * c.ai_call_rub + c.infra_rub, 2) as cost_rub,
           case when a.active > 0 then round(o.revenue_rub / a.active, 2) end as revenue_per_active,
           case when a.active > 0 then round((ai.calls * c.ai_call_rub + c.infra_rub) / a.active, 2) end as cost_per_active
    from (select (date_trunc('month', now()) - make_interval(months => g))::date as month from generate_series(0, 5) g) m
    left join gimmi_money.costs c on c.month = m.month
    cross join lateral (
      select count(*) as active from (
        select r.buyer_id as u from public.requests r where r.created_at >= m.month and r.created_at < m.month + interval '1 month'
        union select f.seller_id from public.offers f where f.created_at >= m.month and f.created_at < m.month + interval '1 month'
        union select s.sender_id from public.messages s where s.created_at >= m.month and s.created_at < m.month + interval '1 month') u) a
    cross join lateral (
      select count(distinct t.user_id) as paying, coalesce(sum(t.amount_minor - t.refunded_minor), 0) / 100.0 as revenue_rub
      from hochu_guidance_private.tariff_orders t
      where t.paid_at >= m.month and t.paid_at < m.month + interval '1 month' and not coalesce(t.provider_test, false)) o
    cross join lateral (
      select count(*) as calls from public.hochu_ai_calls_v171 k where k.created_at >= m.month and k.created_at < m.month + interval '1 month') ai
  ) x;
  return jsonb_build_object('months', coalesce(v_out, '[]'::jsonb));
end $function$;

-- ---------- Журнал прав и настроек (ADM-005) ----------
CREATE OR REPLACE FUNCTION public.hochu_owner_user_action_v12(p_action text, p_user_id uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_n integer;
begin
  if auth.uid() is null or not public.hochu_is_owner_v11() then raise exception 'Owner access required'; end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then raise exception 'User not found'; end if;
  if exists (select 1 from public.hochu_owners where user_id = p_user_id) then raise exception 'Cannot modify an owner'; end if;
  if p_action in ('add_admin', 'remove_admin') then
    if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Напиши причину — хотя бы пять знаков: она останется в «Истории»' using errcode = '22023'; end if;
    if p_action = 'add_admin' then insert into public.hochu_admins (user_id) values (p_user_id) on conflict (user_id) do nothing;
    else delete from public.hochu_admins where user_id = p_user_id; end if;
    get diagnostics v_n = row_count;
    -- ADM-005: назначение и снятие модератора — в журнал действий. Ничего не изменилось — записи нет.
    if v_n > 0 then insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details) values (auth.uid(), p_action, p_user_id, jsonb_build_object('reason', left(btrim(p_reason), 200))); end if;
    return;
  end if;
  case p_action
  when 'suspend' then
    if length(trim(coalesce(p_reason, ''))) < 4 then raise exception 'Reason is too short'; end if;
    perform gimmi_moderation.apply('user', p_user_id, true, null, trim(p_reason));
  when 'unsuspend' then
    if exists (select 1 from public.hochu_suspensions where user_id = p_user_id) then perform gimmi_moderation.apply('user', p_user_id, false, null, ''); end if;
  else raise exception 'Unsupported action';
  end case;
end $function$;

-- p_kind = 'settings' — назначение модераторов, переключатели функций и сроки хранения. Имена — в details (_who, _whom).
drop function if exists public.hochu_admin_audit_list_v161();
create or replace function public.hochu_admin_audit_list_v161(p_kind text default '') returns table (id bigint, admin_id uuid, action text, target_id uuid, details jsonb, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  return query
  select x.id, x.admin_id, x.action, x.target_id,
         x.details || jsonb_strip_nulls(jsonb_build_object('_who', w.display_name, '_whom', case when x.action in ('add_admin', 'remove_admin') then t.display_name end)), x.created_at
    from (select a.id, a.admin_id, a.action, a.target_id, a.details, a.created_at from public.hochu_admin_audit_v16 a
           where coalesce(p_kind, '') <> 'settings' or a.action in ('add_admin', 'remove_admin')
          union all
          select -l.id, l.actor, case when l.key like 'retention:%' then 'retention' else 'flag' end || case when l.enabled then '_on' else '_off' end, null::uuid,
                 jsonb_strip_nulls(jsonb_build_object('key', regexp_replace(l.key, '^retention:', ''), 'note', l.note,
                   'label', case when l.key like 'retention:%' then (select r.label from gimmi_ops_v151.retention_rules r where r.key = substr(l.key, 11)) end)), l.at
            from gimmi_v156_private.flag_log l where p_kind = 'settings'
          order by 6 desc, 1 desc limit 100) x
    left join public.profiles w on w.id = x.admin_id left join public.profiles t on t.id = x.target_id
   order by x.created_at desc, x.id desc;
end $$;
revoke all on function public.hochu_admin_audit_list_v161(text) from public, anon, authenticated;
grant execute on function public.hochu_admin_audit_list_v161(text) to authenticated, service_role;

-- ---------- Причина для защитных переключателей (ADM-004) ----------
CREATE OR REPLACE FUNCTION public.gimmi_flags_admin_v156(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level(); v_uid uuid := auth.uid();
  v_key text := p_data ->> 'key'; v_on boolean; v_note text; f gimmi_v156_private.flags;
begin
  if p_action = 'list' then
    return jsonb_build_object(
      'can_manage', v_level = 'owner',
      'flags', coalesce((select jsonb_agg(jsonb_build_object('key', x.key, 'enabled', x.enabled, 'needs_edition', x.needs_edition, 'description', x.description,
          'updated_at', x.updated_at, 'updated_by', x.updated_by, 'updated_by_name', p.display_name,
          -- CL2-FIX-13: связанные фоновые задачи (имя задачи содержит ключ флага через дефисы).
          'tasks', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'enabled', t.enabled, 'runs', t.runs,
              'last_status', t.last_status, 'last_finished_at', t.last_finished_at) order by t.name)
            from gimmi_ops_v151.tasks t where t.name like '%' || replace(x.key, '_', '-') || '%'), '[]'::jsonb)) order by x.key)
        from gimmi_v156_private.flags x left join public.profiles p on p.id = x.updated_by), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'enabled', l.enabled, 'at', l.at, 'note', l.note,
          'actor', l.actor, 'actor_name', p.display_name) order by l.at desc)
        from (select * from gimmi_v156_private.flag_log order by at desc limit 50) l left join public.profiles p on p.id = l.actor), '[]'::jsonb),
      'legacy', gimmi_v156_private.legacy_switches(),
      'mfa', gimmi_v157_private.mfa_summary());
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Менять переключатели может только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  v_note := nullif(left(btrim(coalesce(p_data ->> 'note', '')), 200), '');
  -- CL2-SEC-01: требование второго фактора включается только из сессии со вторым фактором.
  if v_key = 'admin_mfa_required' and v_on and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Сначала подключи двухфакторную защиту и войди с кодом — иначе потеряешь доступ к CONTROL' using errcode = '42501';
  end if;
  select * into f from gimmi_v156_private.flags where key = v_key for update;
  if not found then raise exception 'Переключатель не найден' using errcode = 'P0002'; end if;
  if f.enabled = v_on then return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', false); end if;
  -- ADM-004: защита входа не меняется молча.
  if v_key in ('admin_mfa_required', 'auth_gate') and length(coalesce(v_note, '')) < 5 then
    raise exception 'Напиши причину — хотя бы пять знаков: она останется в журнале' using errcode = '22023';
  end if;
  if v_on and f.needs_edition then
    raise exception 'Сначала новая редакция документов: в ней должно быть сказано об этой функции' using errcode = '55000';
  end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $function$;
