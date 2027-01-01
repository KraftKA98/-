-- Откат 20270201100100_gimmi_owner_panel: прежние тела сводок и журнала. Записи журнала, сделанные за это время, остаются.
set local lock_timeout = '2s';
CREATE OR REPLACE FUNCTION gimmi_core.gimmi_control_today(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_kind text; v jsonb; v_reqs uuid[]; v_city text; v_cat text; v_n integer;
  v_weeks int := least(greatest(coalesce((p_data ->> 'weeks')::int, 8), 1), 26);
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
    -- Новый аудит, п. 408: отбор по городу и категории (одного продавца зовут сразу на несколько желаний), списки для
    -- отбора со счётом, и called — скольких подходящих продавцов сайт уже позвал сам (журнал волн gimmi_outbox.wish_calls).
    v_city := nullif(p_data ->> 'city', ''); v_cat := nullif(p_data ->> 'category', '');
    with base as materialized (
      select r.id, r.title, r.category, r.city, r.budget, r.created_at
        from public.requests r
       where r.status = 'open' and not r.is_hidden
         and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id)
    ), pick as (
      select b.* from base b where (v_city is null or b.city = v_city) and (v_cat is null or b.category = v_cat)
    )
    select jsonb_build_object(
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

CREATE OR REPLACE FUNCTION gimmi_core.first_offer(p_from timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with w as (
    select r.created_at, r.status,
           (select min(o.created_at) from public.offers o where o.request_id = r.id and o.seller_id <> r.buyer_id) as first_at
      from public.requests r
     where r.created_at >= p_from and (p_to is null or r.created_at < p_to) and not r.is_hidden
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

CREATE OR REPLACE FUNCTION gimmi_v156_private.funnel(p_weeks integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tz constant text := 'Asia/Yekaterinburg'; v_from timestamptz; v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26); v jsonb; v_first jsonb;
begin
  v_from := gimmi_core.weeks_from(v_weeks);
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
      count(rq.id) filter (where rq.chosen) chosen,
      count(rq.id) filter (where rq.done) completed,
      count(rq.id) filter (where rq.reviewed) reviewed,
      count(distinct rq.buyer_id) buyers,
      count(distinct rq.buyer_id) filter (where rq.repeat) repeat_buyers,
      -- п. 412: скорость ответа недели — общей функцией (неделя — с понедельника по Екатеринбургу)
      gimmi_core.first_offer(k.wk::timestamp at time zone v_tz, (k.wk + 7)::timestamp at time zone v_tz) first_offer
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
        'median_mins', w.first_offer -> 'median_minutes', 'first_offer', w.first_offer,
        'chosen', w.chosen, 'completed', w.completed, 'reviewed', w.reviewed,
        'buyers', w.buyers, 'repeat_buyers', w.repeat_buyers) order by w.wk desc) from w), '[]'::jsonb),
    'total', (select jsonb_build_object(
        'visits', (select coalesce(sum(v.n), 0) from gimmi_v156_private.visits v where v.day >= (v_from at time zone v_tz)::date),
        'signups', (select count(*) from auth.users u where u.created_at >= v_from),
        'wishes', count(*),
        'mature24', count(*) filter (where created_at <= now() - interval '24 hours'),
        'mature48', count(*) filter (where created_at <= now() - interval '48 hours'),
        'offer24', count(*) filter (where mins <= 1440), 'offer48', count(*) filter (where mins <= 2880),
        'with_offer', count(*) filter (where first_offer is not null),
        'chosen', count(*) filter (where chosen), 'completed', count(*) filter (where done), 'reviewed', count(*) filter (where reviewed),
        'buyers', count(distinct buyer_id), 'repeat_buyers', count(distinct buyer_id) filter (where repeat)) from rq))
  into v;
  -- п. 412: скорость ответа за весь срок — общей функцией; median_mins остаётся для выложенного сайта.
  v_first := gimmi_core.first_offer(v_from) || jsonb_build_object('weeks', v_weeks);
  return jsonb_set(jsonb_set(v, '{total,first_offer}', v_first), '{total,median_mins}', v_first -> 'median_minutes');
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
  return gimmi_core.gimmi_control_market(p_action, p_data);
end $function$;

CREATE OR REPLACE FUNCTION public.gimmi_northstar_v158(p_weeks integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_weeks int := least(greatest(coalesce(p_weeks, 8), 1), 26);
  v_start timestamptz := gimmi_core.weeks_from(v_weeks);
begin
  return jsonb_build_object('level', v_level, 'first_offer', gimmi_core.first_offer(v_start) || jsonb_build_object('weeks', v_weeks), 'weeks', coalesce((
    select jsonb_agg(w order by w.week) from (
      select wk.week,
        (wk.f ->> 'wishes')::int as wishes,
        (wk.f ->> 'answered_24h')::int as answered_24h,
        round(100.0 * (wk.f ->> 'answered_24h')::int / nullif((wk.f ->> 'wishes')::int, 0)) as answered_pct,
        (wk.f ->> 'median_minutes')::numeric as median_first_min,
        (wk.f ->> 'answered')::int as answered,
        (wk.f ->> 'waiting')::int as waiting,
        round(avg(r.offers)::numeric, 1) as offers_per_wish,
        round(100.0 * count(r.id) filter (where r.chosen) / nullif(count(r.id), 0)) as chosen_pct,
        (select count(distinct o.seller_id) from public.offers o
          where o.created_at >= wk.week and o.created_at < wk.week + interval '7 days') as active_sellers,
        count(distinct r.buyer_id) filter (where r.returning) as returning_buyers,
        count(distinct r.buyer_id) as buyers
      from (select s.week, gimmi_core.first_offer(s.week, s.week + interval '7 days') as f
              from (select (v_start + make_interval(weeks => g)) as week from generate_series(0, v_weeks - 1) g) s) wk
      left join lateral (
        select q.id, q.buyer_id,
          (select count(*) from public.offers o where o.request_id = q.id and o.seller_id <> q.buyer_id) as offers,
          exists (select 1 from public.deals d where d.request_id = q.id) as chosen,
          exists (select 1 from public.requests p where p.buyer_id = q.buyer_id and p.created_at < wk.week) as returning
        from public.requests q
        where q.created_at >= wk.week and q.created_at < wk.week + interval '7 days' and not q.is_hidden
      ) r on true
      group by wk.week, wk.f
    ) w), '[]'::jsonb));
end $function$;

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
        from public.requests r cross join lateral (select count(*) as sent, count(l.opened_at) as opened, count(l.answered_at) as answered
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
           coalesce(c.ai_call_rub, 0) as ai_call_rub, round(ai.calls * coalesce(c.ai_call_rub, 0), 2) as ai_rub,
           coalesce(c.infra_rub, 0) as infra_rub,
           round(ai.calls * coalesce(c.ai_call_rub, 0) + coalesce(c.infra_rub, 0), 2) as cost_rub,
           case when a.active > 0 then round(o.revenue_rub / a.active, 2) end as revenue_per_active,
           case when a.active > 0 then round((ai.calls * coalesce(c.ai_call_rub, 0) + coalesce(c.infra_rub, 0)) / a.active, 2) end as cost_per_active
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

CREATE OR REPLACE FUNCTION public.hochu_owner_analytics_v13()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.hochu_is_owner_v11() then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 select jsonb_build_object(
  'users_today',(select count(*) from auth.users where created_at >= current_date),
  'users_7d',(select count(*) from auth.users where created_at >= now()-interval '7 days'),
  'users_30d',(select count(*) from auth.users where created_at >= now()-interval '30 days'),
  'requests_30d',(select count(*) from public.requests where created_at >= now()-interval '30 days'),
  'offers_30d',(select count(*) from public.offers where created_at >= now()-interval '30 days'),
  'completed_deals',(select count(*) from public.deals where status='completed'),
  'completed_value',(select coalesce(sum(o.price),0) from public.deals d join public.offers o on o.id=d.offer_id where d.status='completed'),
  'conversion_percent',(select case when count(*)=0 then 0 else round(100.0*(select count(*) from public.deals where status='completed')/count(*),1) end from public.requests),
  'daily',(select coalesce(jsonb_agg(jsonb_build_object('day',to_char(s.day,'DD.MM'),'users',(select count(*) from auth.users u where u.created_at>=s.day and u.created_at<s.day+interval '1 day'),'requests',(select count(*) from public.requests r where r.created_at>=s.day and r.created_at<s.day+interval '1 day'),'offers',(select count(*) from public.offers o where o.created_at>=s.day and o.created_at<s.day+interval '1 day')) order by s.day),'[]'::jsonb) from generate_series(current_date-13,current_date,interval '1 day') as s(day)),
  'categories',(select coalesce(jsonb_agg(jsonb_build_object('category',t.category,'requests',t.n) order by t.n desc,t.category),'[]'::jsonb) from (select category,count(*) n from public.requests group by category order by n desc,category limit 10) t)
 ) into result;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.hochu_owner_user_action_v12(p_action text, p_user_id uuid, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or not public.hochu_is_owner_v11() then raise exception 'Owner access required'; end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then raise exception 'User not found'; end if;
  if exists (select 1 from public.hochu_owners where user_id = p_user_id) then raise exception 'Cannot modify an owner'; end if;
  case p_action
  when 'add_admin' then insert into public.hochu_admins (user_id) values (p_user_id) on conflict (user_id) do nothing;
  when 'remove_admin' then delete from public.hochu_admins where user_id = p_user_id;
  when 'suspend' then
    if length(trim(coalesce(p_reason, ''))) < 4 then raise exception 'Reason is too short'; end if;
    perform gimmi_moderation.apply('user', p_user_id, true, null, trim(p_reason));
  when 'unsuspend' then
    if exists (select 1 from public.hochu_suspensions where user_id = p_user_id) then perform gimmi_moderation.apply('user', p_user_id, false, null, ''); end if;
  else raise exception 'Unsupported action';
  end case;
end $function$;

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
  if v_on and f.needs_edition then
    raise exception 'Сначала новая редакция документов: в ней должно быть сказано об этой функции' using errcode = '55000';
  end if;
  update gimmi_v156_private.flags set enabled = v_on, updated_by = v_uid, updated_at = now() where key = v_key;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values (v_key, v_on, v_uid, v_note);
  return jsonb_build_object('ok', true, 'enabled', v_on, 'changed', true);
end $function$;

drop function if exists public.hochu_admin_audit_list_v161(text);
CREATE OR REPLACE FUNCTION public.hochu_admin_audit_list_v161()
 RETURNS TABLE(id bigint, admin_id uuid, action text, target_id uuid, details jsonb, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.hochu_is_admin(), false) THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.admin_id, a.action, a.target_id, a.details, a.created_at
  FROM public.hochu_admin_audit_v16 AS a
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT 100;
END;
$function$;

revoke all on function public.hochu_admin_audit_list_v161() from public, anon;
grant execute on function public.hochu_admin_audit_list_v161() to authenticated, service_role;
drop function if exists gimmi_core.gimmi_control_deals(text, jsonb);
drop function if exists gimmi_core.stalled_deals();
drop function if exists gimmi_core.wish_weeks(integer);
drop index if exists public.admin_audit_remind_deal;
delete from gimmi_core.control_cache where key = 'counted_method';
drop view if exists gimmi_core.counted_requests;
