-- ГИММИ 156: разделы CONTROL для администраторов. Требует 20270110110000 и 20270110111000.
--   AUD-076 воронка ликвидности, AUD-078 здоровье системы, AUD-063/064/080 результаты (оценка ГИММИ, совпадения фото, источники)
--     — public.gimmi_control_v156(action, data): только агрегаты, без личных данных; администратор или владелец;
--   AUD-077 серверный поиск пользователей и карточка — public.gimmi_admin_users_v156(action, data):
--     поиск по имени, телефону, почте или id с лимитом и страницами; каждый просмотр карточки пишется в журнал (кто, кого, когда).

do $$ begin
  if to_regclass('gimmi_v156_private.nps') is null then raise exception 'Сначала примените 20270110111000_gimmi_market_v156.sql'; end if;
end $$;

create table if not exists gimmi_v156_private.card_views (
  id bigint generated always as identity primary key,
  admin_id uuid not null,            -- кто смотрел (без внешнего ключа: журнал сохраняется и после удаления аккаунта)
  target_id uuid not null,           -- чью карточку
  at timestamptz not null default now()
);
create index if not exists card_views_target_v156 on gimmi_v156_private.card_views (target_id, at desc);
create index if not exists card_views_at_v156 on gimmi_v156_private.card_views (at desc);
alter table gimmi_v156_private.card_views enable row level security;
revoke all on gimmi_v156_private.card_views from public, anon, authenticated;

-- Маски: телефон «+7 ••• •••-12-34», почта «a•••@mail.ru». Полные значения наружу не выходят.
create or replace function gimmi_v156_private.mask_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case when d = '' then null when char_length(d) <= 4 then '••' || right(d, 2)
    else '+' || left(d, 1) || ' ••• •••-' || substr(right(d, 4), 1, 2) || '-' || right(d, 2) end
  from (select pg_catalog.regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x
$$;
create or replace function gimmi_v156_private.mask_email(p text)
returns text language sql immutable set search_path = '' as $$
  select case when coalesce(p, '') !~ '@' then null else left(p, 1) || '•••@' || split_part(p, '@', 2) end
$$;

/* ======================= AUD-077: поиск и карточка ======================= */
create or replace function public.gimmi_admin_users_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_level text := gimmi_v156_private.admin_level(); v_me uuid := auth.uid();
  v_q text := left(btrim(coalesce(p_data ->> 'q', '')), 120); v_digits text; v_like text; v_uuid uuid;
  v_limit int := least(greatest(coalesce((p_data ->> 'limit')::int, 20), 1), 50);
  v_offset int := least(greatest(coalesce((p_data ->> 'offset')::int, 0), 0), 10000);
  v_rows jsonb; v_id uuid; u record;
begin
  if p_action = 'search' then
    begin v_uuid := v_q::uuid; exception when others then v_uuid := null; end;
    v_digits := pg_catalog.regexp_replace(v_q, '\D', '', 'g');
    v_like := '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(lower(v_q), '\', '\\'), '%', '\%'), '_', '\_') || '%';
    if v_uuid is null and char_length(v_q) between 1 and 1 then raise exception 'Введите хотя бы 2 символа' using errcode = '22023'; end if;
    select coalesce(jsonb_agg(x.j order by x.created_at desc, x.id), '[]'::jsonb) into v_rows from (
      select au.id, au.created_at, jsonb_build_object(
        'id', au.id, 'display_name', coalesce(p.display_name, 'Без имени'), 'city', p.city, 'created_at', au.created_at,
        'phone', gimmi_v156_private.mask_phone(au.phone), 'phone_confirmed', au.phone_confirmed_at is not null and coalesce(au.phone, '') <> '',
        'email', gimmi_v156_private.mask_email(au.email),
        'is_owner', exists (select 1 from public.hochu_owners o where o.user_id = au.id),
        'is_admin', exists (select 1 from public.hochu_admins a where a.user_id = au.id),
        'is_suspended', exists (select 1 from public.hochu_suspensions s where s.user_id = au.id),
        'requests_count', (select count(*) from public.requests r where r.buyer_id = au.id),
        'offers_count', (select count(*) from public.offers f where f.seller_id = au.id),
        'deals_count', (select count(*) from public.deals d where d.buyer_id = au.id or d.seller_id = au.id)) j
      from auth.users au left join public.profiles p on p.id = au.id
      where v_q = ''
         or au.id = v_uuid
         or (v_uuid is null and (lower(coalesce(p.display_name, '')) like v_like escape '\'
             or (v_q ~ '@' and lower(coalesce(au.email, '')) like v_like escape '\')
             or (char_length(v_digits) >= 4 and v_digits = pg_catalog.regexp_replace(v_q, '[\s()+-]', '', 'g')
                 and pg_catalog.regexp_replace(coalesce(au.phone, ''), '\D', '', 'g') like '%' || v_digits || '%')))
      order by au.created_at desc, au.id
      limit v_limit + 1 offset v_offset) x;
    return jsonb_build_object('items', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(v_rows) with ordinality t(e, i) where i <= v_limit) z),
      'has_more', jsonb_array_length(v_rows) > v_limit, 'offset', v_offset, 'limit', v_limit, 'can_manage', v_level = 'owner');
  end if;

  if p_action = 'card' then
    begin v_id := (p_data ->> 'id')::uuid; exception when others then v_id := null; end;
    select au.id, au.created_at, au.last_sign_in_at, au.phone, au.phone_confirmed_at, au.email, p.display_name, p.city, p.seller_type
      into u from auth.users au left join public.profiles p on p.id = au.id where au.id = v_id;
    if u.id is null then raise exception 'Пользователь не найден' using errcode = 'P0002'; end if;
    insert into gimmi_v156_private.card_views (admin_id, target_id) values (v_me, v_id);
    return jsonb_build_object(
      'user', jsonb_build_object('id', u.id, 'display_name', coalesce(u.display_name, 'Без имени'), 'city', u.city, 'seller_type', u.seller_type,
        'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
        'phone', gimmi_v156_private.mask_phone(u.phone), 'phone_confirmed', u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '',
        'email', gimmi_v156_private.mask_email(u.email),
        'is_owner', exists (select 1 from public.hochu_owners o where o.user_id = u.id),
        'is_admin', exists (select 1 from public.hochu_admins a where a.user_id = u.id)),
      'counts', jsonb_build_object(
        'requests', (select count(*) from public.requests r where r.buyer_id = u.id),
        'offers', (select count(*) from public.offers f where f.seller_id = u.id),
        'deals', (select count(*) from public.deals d where d.buyer_id = u.id or d.seller_id = u.id),
        'deals_completed', (select count(*) from public.deals d where (d.buyer_id = u.id or d.seller_id = u.id) and d.status = 'completed'),
        'reports_against', (select count(*) from public.hochu_reports h where h.target_id = u.id
                              or (h.target_type = 'request' and h.target_id in (select r.id from public.requests r where r.buyer_id = u.id))),
        'reports_by', (select count(*) from public.hochu_reports h where h.reporter_id = u.id)),
      'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'status', r.status, 'is_hidden', r.is_hidden,
          'category', r.category, 'city', r.city, 'budget', r.budget, 'created_at', r.created_at) order by r.created_at desc)
        from (select * from public.requests where buyer_id = u.id order by created_at desc limit 20) r), '[]'::jsonb),
      'offers', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'request_id', f.request_id, 'request_title', q.title, 'price', f.price,
          'created_at', f.created_at) order by f.created_at desc)
        from (select * from public.offers where seller_id = u.id order by created_at desc limit 20) f left join public.requests q on q.id = f.request_id), '[]'::jsonb),
      'deals', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'request_id', d.request_id, 'request_title', q.title,
          'role', case when d.buyer_id = u.id then 'buyer' else 'seller' end, 'status', d.status, 'price', d.offer_price,
          'selected_at', d.selected_at, 'completed_at', d.completed_at) order by d.selected_at desc)
        from (select * from public.deals where buyer_id = u.id or seller_id = u.id order by selected_at desc limit 20) d
        left join public.requests q on q.id = d.request_id), '[]'::jsonb),
      'reports', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'direction', case when h.reporter_id = u.id then 'by' else 'against' end,
          'target_type', h.target_type, 'reason', h.reason, 'status', h.status, 'created_at', h.created_at) order by h.created_at desc)
        from (select * from public.hochu_reports h0 where h0.reporter_id = u.id or h0.target_id = u.id
                or (h0.target_type = 'request' and h0.target_id in (select r.id from public.requests r where r.buyer_id = u.id))
              order by h0.created_at desc limit 20) h), '[]'::jsonb),
      'suspension', (select jsonb_build_object('reason', s.reason, 'created_at', s.created_at) from public.hochu_suspensions s where s.user_id = u.id),
      'suspension_history', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'created_at', a.created_at,
          'reason', a.details ->> 'reason', 'admin_name', ap.display_name) order by a.created_at desc)
        from (select * from public.hochu_admin_audit_v16 a0 where a0.target_id = u.id and a0.action ~ 'suspend' order by a0.created_at desc limit 20) a
        left join public.profiles ap on ap.id = a.admin_id), '[]'::jsonb),
      'views', coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'admin_id', c.admin_id, 'admin_name', ap.display_name) order by c.at desc)
        from (select * from gimmi_v156_private.card_views c0 where c0.target_id = u.id order by c0.at desc limit 10) c
        left join public.profiles ap on ap.id = c.admin_id), '[]'::jsonb),
      'can_manage', v_level = 'owner');
  end if;

  if p_action = 'views' then
    return coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'admin_id', c.admin_id, 'admin_name', ap.display_name,
        'target_id', c.target_id, 'target_name', tp.display_name) order by c.at desc)
      from (select * from gimmi_v156_private.card_views order by at desc limit 100) c
      left join public.profiles ap on ap.id = c.admin_id left join public.profiles tp on tp.id = c.target_id), '[]'::jsonb);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;

/* ======================= AUD-076: воронка ликвидности ======================= */
create or replace function gimmi_v156_private.funnel(p_weeks int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
           exists (select 1 from public.deals d join public.seller_reviews sr on sr.deal_id = d.id where d.request_id = q.id) reviewed,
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
end $$;

/* ======================= AUD-080: источники → пользователи → желания → сделки ======================= */
create or replace function gimmi_v156_private.sources(p_days int)
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (select least(greatest(coalesce(p_days, 90), 1), 730) d),
  u as (
    select au.id, coalesce(s.source, 'не определён') source, coalesce(s.medium, '') medium
    from auth.users au left join gimmi_v156_private.user_sources s on s.user_id = au.id, p
    where au.created_at > now() - p.d * interval '1 day'
  ), agg as (
    select u.source, u.medium, count(*) users,
      (select count(*) from public.requests r where r.buyer_id in (select id from u u2 where u2.source = u.source and u2.medium = u.medium)) wishes,
      (select count(*) from public.deals d where d.status = 'completed' and d.buyer_id in (select id from u u2 where u2.source = u.source and u2.medium = u.medium)) deals
    from u group by u.source, u.medium
  ), vis as (
    select v.source, v.medium, sum(v.n) visits from gimmi_v156_private.visits v, p
    where v.day > (now() - p.d * interval '1 day')::date group by v.source, v.medium
  )
  select jsonb_build_object('days', (select d from p),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('source', coalesce(a.source, vis.source), 'medium', coalesce(a.medium, vis.medium),
        'visits', coalesce(vis.visits, 0), 'users', coalesce(a.users, 0), 'wishes', coalesce(a.wishes, 0), 'deals', coalesce(a.deals, 0))
        order by coalesce(a.users, 0) desc, coalesce(vis.visits, 0) desc, coalesce(a.source, vis.source))
      from agg a full join vis on vis.source = a.source and vis.medium = a.medium), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object('source', c.source, 'campaign', c.campaign, 'users', c.n) order by c.n desc)
      from (select s.source, s.campaign, count(*) n from gimmi_v156_private.user_sources s join auth.users au on au.id = s.user_id, p
            where s.campaign <> '' and au.created_at > now() - p.d * interval '1 day' group by s.source, s.campaign order by n desc limit 30) c), '[]'::jsonb))
$$;

/* ======================= AUD-063: оценка ГИММИ ======================= */
create or replace function gimmi_v156_private.nps_report(p_days int)
returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (select least(greatest(coalesce(p_days, 90), 7), 730) d),
  a as (select n.* from gimmi_v156_private.nps n, p where n.created_at > now() - p.d * interval '1 day'),
  s as (select count(*) filter (where score is not null) total,
               count(*) filter (where score >= 9) promoters, count(*) filter (where score between 7 and 8) passives,
               count(*) filter (where score <= 6) detractors, count(*) filter (where score is null) dismissed from a)
  select jsonb_build_object('days', (select d from p),
    'total', s.total, 'promoters', s.promoters, 'passives', s.passives, 'detractors', s.detractors, 'dismissed', s.dismissed,
    'nps', case when s.total > 0 then round(100.0 * (s.promoters - s.detractors) / s.total) end,
    'by_role', (select coalesce(jsonb_object_agg(x.role, jsonb_build_object('total', x.t,
        'nps', case when x.t > 0 then round(100.0 * (x.pr - x.de) / x.t) end)), '{}'::jsonb)
      from (select role, count(*) filter (where score is not null) t, count(*) filter (where score >= 9) pr, count(*) filter (where score <= 6) de
            from a group by role) x),
    'scores', (select jsonb_agg(coalesce((select count(*) from a where a.score = g), 0) order by g) from generate_series(0, 10) g),
    -- Тексты без авторов: оценка, роль и дата.
    'comments', coalesce((select jsonb_agg(jsonb_build_object('score', c.score, 'role', c.role, 'comment', c.comment, 'day', (c.created_at at time zone 'Asia/Yekaterinburg')::date) order by c.created_at desc)
      from (select * from a where comment is not null order by created_at desc limit 50) c), '[]'::jsonb))
  from s
$$;

/* ======================= AUD-064: совпадения фото ======================= */
create or replace function gimmi_v156_private.photo_list(p_status text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'counts', (select jsonb_build_object('new', count(*) filter (where status = 'new'), 'ok', count(*) filter (where status = 'ok'),
                 'confirmed', count(*) filter (where status = 'confirmed')) from gimmi_v156_private.photo_flags),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'bucket', f.bucket, 'path', f.path, 'match_path', f.match_path,
        'distance', f.distance, 'status', f.status, 'created_at', f.created_at, 'reviewed_at', f.reviewed_at,
        'owner_id', f.owner_id, 'owner_name', po.display_name, 'match_owner', f.match_owner, 'match_owner_name', pm.display_name,
        'offer_id', o.id, 'request_id', o.request_id, 'match_offer_id', om.id, 'match_request_id', om.request_id,
        'match_older', coalesce(hm.created_at < h.created_at, true)) order by f.created_at desc)
      from (select * from gimmi_v156_private.photo_flags x where x.status = coalesce(nullif(p_status, ''), 'new') order by x.created_at desc limit 60) f
      left join public.profiles po on po.id = f.owner_id left join public.profiles pm on pm.id = f.match_owner
      left join public.offers o on o.id::text = split_part(f.path, '/', 2)
      left join public.offers om on om.id::text = split_part(f.match_path, '/', 2)
      left join gimmi_v156_private.photo_hashes h on h.bucket = f.bucket and h.path = f.path
      left join gimmi_v156_private.photo_hashes hm on hm.bucket = f.bucket and hm.path = f.match_path), '[]'::jsonb))
$$;

/* ======================= AUD-078: здоровье системы ======================= */
create or replace function gimmi_v156_private.health()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c_db_limit constant bigint := 500 * 1024 * 1024;      -- ориентир бесплатного тарифа: база 500 МБ
  c_storage_limit constant bigint := 1024 * 1024 * 1024; -- ориентир бесплатного тарифа: хранилище 1 ГБ
  v_db bigint := pg_catalog.pg_database_size(pg_catalog.current_database()); v_storage bigint := 0; v_buckets jsonb := '[]'::jsonb;
  v_cron jsonb; v_cron_state text := 'нет pg_cron'; v_errors jsonb; v_perf jsonb; v_checks jsonb; v_ops jsonb;
begin
  if to_regclass('storage.objects') is not null then
    select coalesce(sum(t.b), 0), coalesce(jsonb_agg(jsonb_build_object('bucket', t.bucket_id, 'bytes', t.b, 'files', t.n) order by t.b desc), '[]'::jsonb)
      into v_storage, v_buckets
    from (select o.bucket_id, sum(coalesce((o.metadata ->> 'size')::bigint, 0)) b, count(*) n from storage.objects o group by o.bucket_id) t;
  end if;
  -- Задания pg_cron: последний успех и последний сбой по каждому заданию (журнал cron.job_run_details, если он есть).
  if to_regclass('cron.job') is not null and to_regclass('cron.job_run_details') is not null then
    v_cron_state := 'ok';
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('jobid', j.jobid, 'name', coalesce(j.jobname, j.jobid::text), 'schedule', j.schedule, 'active', j.active,
          'last_run', lr.start_time, 'last_status', lr.status, 'last_ok', lo.end_time, 'last_fail', lf.start_time,
          'last_error', left(lf.return_message, 300), 'runs_24h', st.runs, 'fails_24h', st.fails) order by (lr.status = 'failed') desc nulls last, j.jobname), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.start_time, d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) lr on true
      left join lateral (select d.end_time from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded' order by d.start_time desc limit 1) lo on true
      left join lateral (select d.start_time, d.return_message from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' order by d.start_time desc limit 1) lf on true
      left join lateral (select count(*) runs, count(*) filter (where d.status = 'failed') fails from cron.job_run_details d
                         where d.jobid = j.jobid and d.start_time > now() - interval '24 hours') st on true
    $q$ into v_cron;
  elsif to_regclass('cron.job') is not null then
    v_cron_state := 'нет журнала запусков';
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('jobid', jobid, 'name', coalesce(jobname, jobid::text), 'schedule', schedule, 'active', active) order by jobname), '[]'::jsonb) from cron.job $q$ into v_cron;
  end if;
  if to_regclass('gimmi_ops_v151.state') is not null then
    execute $q$ select jsonb_build_object('last_tick_at', s.last_tick_at, 'last_tick_ms', s.last_tick_ms,
        'errors_24h', (select count(*) from gimmi_ops_v151.log l where l.error is not null and l.at > now() - interval '24 hours'))
      from gimmi_ops_v151.state s where s.id $q$ into v_ops;
  end if;
  -- Ошибки клиента (диагностика v62): только категории. Колонки module и fn добавляет отдельная миграция 156 —
  -- читаем их через to_jsonb, чтобы не зависеть от порядка применения миграций.
  if to_regclass('gimi_launch_private.diagnostics') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'phase', x.phase, 'version', x.version, 'module', x.module, 'fn', x.fn,
          'hits', x.hits, 'last_seen', x.last_seen) order by x.last_seen desc), '[]'::jsonb)
      from (select j ->> 'code' code, j ->> 'phase' phase, j ->> 'version' version, j ->> 'module' module, j ->> 'fn' fn,
                   sum((j ->> 'hits')::int) hits, max((j ->> 'last_seen')::timestamptz) last_seen
            from (select to_jsonb(d) j from gimi_launch_private.diagnostics d where d.minute_at > now() - interval '7 days') t
            group by 1, 2, 3, 4, 5 order by max((j ->> 'last_seen')::timestamptz) desc limit 40) x
    $q$ into v_errors;
  end if;
  -- Время ответа (выборочные замеры health-v149 → gimmi_market.samples) за 24 часа.
  if to_regclass('gimmi_market.samples') is not null then
    execute $q$
      select coalesce(jsonb_agg(z order by z.task, z.device), '[]'::jsonb) from (
        select task, device, sum(n) n, sum(failed) failed, round(sum(ms) / nullif(sum(n - failed), 0)) ms
        from gimmi_market.samples where hour_at > now() - interval '24 hours' group by task, device) z
    $q$ into v_perf;
  end if;
  if to_regclass('gimmi_market.health') is not null then
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('component', component, 'ok', ok, 'checked', checked, 'failures', failures) order by component), '[]'::jsonb)
      from gimmi_market.health $q$ into v_checks;
  end if;
  return jsonb_build_object(
    'now', now(),
    'db_bytes', v_db, 'db_limit', c_db_limit, 'db_percent', round(100.0 * v_db / c_db_limit, 1),
    'storage_bytes', v_storage, 'storage_limit', c_storage_limit, 'storage_percent', round(100.0 * v_storage / c_storage_limit, 1),
    'buckets', v_buckets,
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('name', t.nspname || '.' || t.relname, 'bytes', t.b, 'rows', t.rows) order by t.b desc), '[]'::jsonb)
      from (select n.nspname, c.relname, pg_catalog.pg_total_relation_size(c.oid) b, greatest(c.reltuples, 0)::bigint rows
            from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
            where c.relkind in ('r', 'm', 'p') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_toast'
            order by pg_catalog.pg_total_relation_size(c.oid) desc limit 10) t),
    'cron_state', v_cron_state, 'cron', coalesce(v_cron, '[]'::jsonb), 'dispatcher', v_ops,
    'client_errors', coalesce(v_errors, '[]'::jsonb), 'perf', coalesce(v_perf, '[]'::jsonb), 'checks', coalesce(v_checks, '[]'::jsonb));
end $$;

/* ======================= Точка входа CONTROL ======================= */
create or replace function public.gimmi_control_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_level text := gimmi_v156_private.admin_level(); v_id bigint; v_status text; f gimmi_v156_private.photo_flags;
begin
  p_data := coalesce(p_data, '{}'::jsonb);
  if p_action = 'funnel' then return gimmi_v156_private.funnel((p_data ->> 'weeks')::int); end if;
  if p_action = 'sources' then return gimmi_v156_private.sources((p_data ->> 'days')::int); end if;
  if p_action = 'nps' then return gimmi_v156_private.nps_report((p_data ->> 'days')::int); end if;
  if p_action = 'health' then return gimmi_v156_private.health(); end if;
  if p_action = 'photos' then return gimmi_v156_private.photo_list(p_data ->> 'status'); end if;
  if p_action = 'photo_review' then
    -- Решение модератора: «не копия» (ok) или «копия подтверждена» (confirmed). Публично ничего не меняется.
    v_id := (p_data ->> 'id')::bigint; v_status := p_data ->> 'status';
    if v_status not in ('ok', 'confirmed', 'new') then raise exception 'Неверное решение' using errcode = '22023'; end if;
    update gimmi_v156_private.photo_flags set status = v_status, reviewed_by = auth.uid(), reviewed_at = now() where id = v_id returning * into f;
    if f.id is null then raise exception 'Пометка не найдена' using errcode = 'P0002'; end if;
    insert into public.hochu_admin_audit_v16 (admin_id, action, target_id, details)
    values (auth.uid(), 'photo_copy_review_v156', f.owner_id, jsonb_build_object('flag', f.id, 'status', v_status, 'distance', f.distance));
    return jsonb_build_object('ok', true, 'status', v_status);
  end if;
  raise exception 'Неизвестное действие' using errcode = '22023';
end $$;

revoke all on all functions in schema gimmi_v156_private from public, anon, authenticated;
revoke all on function public.gimmi_control_v156(text, jsonb) from public, anon;
grant execute on function public.gimmi_control_v156(text, jsonb) to authenticated;
revoke all on function public.gimmi_admin_users_v156(text, jsonb) from public, anon;
grant execute on function public.gimmi_admin_users_v156(text, jsonb) to authenticated;
