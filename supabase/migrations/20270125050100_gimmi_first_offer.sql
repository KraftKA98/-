-- ГИММИ · новый аудит, п. 412: скорость ответа продавцов считается одинаково во всех разделах CONTROL.
--
-- Было: «Воронка» брала первое предложение на желание (26 ч за 8 недель), «Рынок» — то же, но только за одну неделю
-- и другой медианой (18,9 ч), а «Продавцы» называли «медианой первого ответа» время ВСЕХ предложений, включая третье
-- и пятое (39 ч). Одна база — три разных числа.
--
-- Стало (выбор владельца): одна функция gimmi_core.first_offer(с, по) — «время до первого предложения». Её берут
-- «Воронка», «Продавцы» и «Рынок»; за один и тот же срок число в трёх разделах одно. Правило:
--   • считаются желания, опубликованные за срок и не скрытые модератором;
--   • берётся ПЕРВОЕ предложение другого человека (ответ самому себе не считается);
--   • медиана — нижняя (настоящее время одного из желаний), в минутах;
--   • желания без предложений не теряются: waiting — ещё открыты и ждут, closed — закрыты без ответа.
-- Экран подписывает срок под каждым числом («за 8 недель», «за эту неделю»).
-- Совместимость: прежние поля ответов остаются (median_mins, median_minutes, answered_2h, median_first_min) — выложенный
-- сайт читает их как раньше; в «Продавцах» прежние два поля теперь тоже считаются по первому предложению, за 30 дней.

create function gimmi_core.first_offer(p_from timestamptz, p_to timestamptz default null)
returns jsonb language sql stable security definer set search_path = '' as $function$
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
comment on function gimmi_core.first_offer(timestamptz, timestamptz) is
  'п. 412: время до первого предложения по желаниям, опубликованным за срок (не скрытые; ответ себе не считается). Единственный расчёт для всех разделов CONTROL';
revoke all on function gimmi_core.first_offer(timestamptz, timestamptz) from public, anon, authenticated;

-- Начало срока «N недель» — понедельник по Екатеринбургу, как в «Воронке» и «Рынке».
create function gimmi_core.weeks_from(p_weeks integer)
returns timestamptz language sql stable set search_path = '' as $function$
  select (date_trunc('week', now() at time zone 'Asia/Yekaterinburg')
          - (least(greatest(coalesce(p_weeks, 8), 1), 26) - 1) * interval '1 week') at time zone 'Asia/Yekaterinburg'
$function$;
revoke all on function gimmi_core.weeks_from(integer) from public, anon, authenticated;

-- Когда расчёт сменился: экран «Продавцы» пишет дату рядом с числом, чтобы скачок не приняли за перемену на рынке.
insert into gimmi_core.control_cache (key, data, computed_at)
values ('first_offer_method', jsonb_build_object('note', 'п. 412: с этой даты скорость ответа — по первому предложению на желание'), now())
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- «Воронка»: медиана — из общей функции; рядом first_offer (за срок и по неделям) с долей ждущих.
create or replace function gimmi_v156_private.funnel(p_weeks integer)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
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
revoke all on function gimmi_v156_private.funnel(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- «Рынок»: скорость ответа недели и доля за сутки — общей функцией; first_offer — за все недели таблицы.
create or replace function public.gimmi_northstar_v158(p_weeks integer default 8)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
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
revoke all on function public.gimmi_northstar_v158(integer) from public, anon;
grant execute on function public.gimmi_northstar_v158(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- «Продавцы»: скорость ответа — общей функцией (раньше считались все предложения подряд).
create or replace function gimmi_core.gimmi_control_today(p_action text, p_data jsonb default '{}'::jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_level text := gimmi_v156_private.admin_level();
  v_tz constant text := 'Asia/Yekaterinburg';
  v_req uuid; v_kind text; v jsonb;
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
revoke all on function gimmi_core.gimmi_control_today(text, jsonb) from public, anon, authenticated;
