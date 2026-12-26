-- ГИММИ · новый аудит, п. 553: CONTROL → «Удержание» — один проход вместо трёх вложенных поисков, итог хранится.
--
-- Было: для каждого нового человека за 10 недель три раза (неделя 1, 2, 4) просматривалось объединение ВСЕХ желаний,
-- предложений и сообщений площадки — без указателя, потому что объединение собиралось во временную выборку.
-- На базе в 30 тыс. человек, 60 тыс. желаний, 115 тыс. предложений и 300 тыс. сообщений раздел не отвечал за 10 минут.
--
-- Стало (выбор владельца — «Один проход и запись ночью»):
--   1) действия за 10 недель читаются один раз и соединяются с новыми людьми по номеру человека;
--   2) итог раз в сутки ночью считает задача диспетчера и сохраняет в маленькую таблицу; экран читает её
--      (подпись «Посчитано сегодня ночью»);
--   3) остальные разделы CONTROL на той же базе отвечают быстрее 8 секунд (замеры — в отчёте к пункту), их не меняем.
-- Числа те же: правило «вернулся и что-то сделал через 1, 2 и 4 недели» не менялось.

-- 1. Готовые итоги разделов CONTROL. Только суммы, без людей.
create table gimmi_core.control_cache (
  key text primary key,
  data jsonb not null,
  computed_at timestamptz not null default now(),
  duration_ms integer
);
comment on table gimmi_core.control_cache is
  'Итоги тяжёлых разделов CONTROL, посчитанные ночной задачей (только суммы). key = раздел, computed_at — когда посчитано';
alter table gimmi_core.control_cache enable row level security;
revoke all on gimmi_core.control_cache from public, anon, authenticated;

-- 2. Удержание по неделе регистрации — одним проходом. Действие засчитывается не раньше чем через 7 дней после
-- регистрации, а регистрации берутся за 10 недель — значит, действия старше 10 недель читать незачем.
create function gimmi_core.gimmi_control_retention()
returns jsonb language sql stable security definer set search_path = '' as $function$
  with u as (
    select x.id, date_trunc('week', x.created_at at time zone 'Asia/Yekaterinburg')::date as wk, x.created_at
      from auth.users x where x.created_at > now() - interval '10 weeks'
  ), act as (
    select r.buyer_id as uid, r.created_at as at_ from public.requests r where r.created_at > now() - interval '10 weeks'
    union all select o.seller_id, o.created_at from public.offers o where o.created_at > now() - interval '10 weeks'
    union all select m.sender_id, m.created_at from public.messages m where m.created_at > now() - interval '10 weeks'
  ), c as (
    select u.wk, u.id,
           coalesce(bool_or(a.at_ >= u.created_at + interval '7 days' and a.at_ < u.created_at + interval '14 days'), false) as w1,
           coalesce(bool_or(a.at_ >= u.created_at + interval '14 days' and a.at_ < u.created_at + interval '21 days'), false) as w2,
           coalesce(bool_or(a.at_ >= u.created_at + interval '28 days' and a.at_ < u.created_at + interval '35 days'), false) as w4,
           exists (select 1 from public.offers o where o.seller_id = u.id) as seller
      from u left join act a on a.uid = u.id
     group by u.wk, u.id, u.created_at
  )
  select jsonb_build_object('cohorts',
    coalesce(jsonb_agg(jsonb_build_object('week', wk, 'users', n, 'sellers', s, 'w1', w1, 'w2', w2, 'w4', w4, 's_w1', s_w1, 's_w4', s_w4) order by wk desc), '[]'::jsonb))
    from (
      select wk, count(*) n, count(*) filter (where seller) s,
             round(100.0 * count(*) filter (where w1) / count(*)) w1, round(100.0 * count(*) filter (where w2) / count(*)) w2,
             round(100.0 * count(*) filter (where w4) / count(*)) w4,
             round(100.0 * count(*) filter (where seller and w1) / nullif(count(*) filter (where seller), 0)) s_w1,
             round(100.0 * count(*) filter (where seller and w4) / nullif(count(*) filter (where seller), 0)) s_w4
        from c group by wk) g
$function$;
revoke all on function gimmi_core.gimmi_control_retention() from public, anon, authenticated;

-- 3. Ночная задача: посчитать и сохранить.
create function gimmi_core.gimmi_control_nightly()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_t0 timestamptz := clock_timestamp(); v jsonb; v_ms integer;
begin
  v := gimmi_core.gimmi_control_retention();
  v_ms := (extract(epoch from clock_timestamp() - v_t0) * 1000)::integer;
  insert into gimmi_core.control_cache (key, data, computed_at, duration_ms) values ('retention', v, now(), v_ms)
  on conflict (key) do update set data = excluded.data, computed_at = excluded.computed_at, duration_ms = excluded.duration_ms;
  return jsonb_build_object('retention_ms', v_ms, 'cohorts', jsonb_array_length(v -> 'cohorts'));
end $function$;
revoke all on function gimmi_core.gimmi_control_nightly() from public, anon, authenticated;

-- 03:20 по Екатеринбургу (22:20 UTC), раз в сутки.
insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, description)
values ('gimmi-control-nightly', 'gimmi_core.gimmi_control_nightly()', interval '1 day', 85, true, '2026-01-01 22:20:00+00',
        'п. 553: ночной расчёт тяжёлых разделов CONTROL («Удержание») в gimmi_core.control_cache')
on conflict (name) do nothing;

-- 4. Раздел «Удержание» читает готовый итог. Остальные действия функции — без изменений.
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
      'queues', jsonb_build_object(
        'reports', (select count(*) from public.hochu_reports h where h.status = 'new'),
        'support', (select count(*) from hochu_service_private.tickets t where t.status in ('new', 'in_progress')),
        'social', (select count(*) from hochu_social_private.reports x where x.status = 'new'),
        'ads', (select count(*) from hochu_social_private.campaigns c where c.status = 'pending'),
        'cases', (select count(*) from hochu_growth_private.cases c where c.status = 'open'),
        'questions', (select count(*) from hochu_questions_private.reports q where q.status = 'new')));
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
end $function$;

revoke all on function gimmi_core.gimmi_control_today(text, jsonb) from public, anon, authenticated;
