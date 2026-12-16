-- ГИММИ 156: функции маркетплейса для пользователей. Требует 20270110110000_gimmi_flags_v156.sql.
--   AUD-056 время ответа продавца        — public.gimmi_response_time_v156(uuid[])
--   AUD-060 нет предложений за 24 часа   — gimmi_v156_private.no_offer_tick() (для диспетчера) + public.gimmi_no_offer_v156
--   AUD-063 оценка ГИММИ после сделки    — public.gimmi_nps_v156
--   AUD-064 проверка фото на заимствование — public.gimmi_photo_hash_v156 (dHash считает браузер)
--   AUD-066 причина выбора предложения   — public.gimmi_choice_reason_v156
--   AUD-067 положительные признаки покупателя — public.gimmi_buyer_badges_v156
--   AUD-080 источники трафика            — public.gimmi_visit_v156 (обезличенный счётчик первых визитов) + public.gimmi_utm_attach_v156
-- Все данные — в gimmi_v156_private (закрыта от клиентов). Наружу — только агрегаты и собственные данные пользователя.

do $$ begin
  if to_regnamespace('gimmi_v156_private') is null then raise exception 'Сначала примените 20270110110000_gimmi_flags_v156.sql'; end if;
end $$;

/* ======================= AUD-056: время ответа продавца ======================= */
create table if not exists gimmi_v156_private.response_cache (
  seller_id uuid primary key references auth.users (id) on delete cascade,
  answers int not null,
  median_minutes int,
  computed_at timestamptz not null default now()
);

-- Ответы продавца за 30 дней:
--   * переписка: от сообщения покупателя (начала его «хода» в чате по предложению) до следующего сообщения продавца;
--     ход без ответа старше 48 часов учитывается в медиане как очень долгий, но не считается ответом;
--   * первое предложение продавца на желание после уведомления о подходящем желании (подписка на категорию/город).
create or replace function gimmi_v156_private.response_compute(p_seller uuid, out answers int, out median_minutes int)
language sql stable security definer set search_path = '' as $$
  with t as (
    select m.offer_id, m.sender_id, m.created_at, r.buyer_id,
           lag(m.sender_id) over (partition by m.offer_id order by m.created_at, m.id) prev
    from public.offers o
    join public.requests r on r.id = o.request_id
    join public.messages m on m.offer_id = o.id
    where o.seller_id = p_seller and r.buyer_id <> p_seller and m.created_at > now() - interval '30 days'
  ), chat as (
    select t.created_at asked,
           extract(epoch from (select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at) - t.created_at) secs
    from t where t.sender_id = t.buyer_id and t.prev is distinct from t.buyer_id
  ), firsts as (
    select distinct on (o.request_id) o.request_id, o.created_at
    from public.offers o where o.seller_id = p_seller and o.created_at > now() - interval '30 days'
    order by o.request_id, o.created_at
  ), notified as (
    select extract(epoch from f.created_at - n.at) secs
    from firsts f
    cross join lateral (select min(n.created_at) at from public.notifications n
                        where n.recipient_id = p_seller and n.request_id = f.request_id and n.offer_id is null
                          and n.created_at <= f.created_at) n
    where n.at is not null
  ), s as (
    select c.secs, true answered from chat c where c.secs is not null
    union all select 1e9, false from chat c where c.secs is null and c.asked < now() - interval '48 hours'
    union all select x.secs, true from notified x
  )
  select (count(*) filter (where s.answered))::int,
         case when count(*) > 0 then (percentile_disc(0.5) within group (order by s.secs) / 60)::bigint end::int
  from s
$$;

create or replace function public.gimmi_response_time_v156(p_sellers uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_id uuid; v_n int := 0; v_at timestamptz; r record;
begin
  if auth.uid() is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('seller_response_time') then return '[]'::jsonb; end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_sellers, '{}'::uuid[])) x where x is not null;
  if cardinality(v_ids) > 50 then raise exception 'Не больше 50 продавцов за запрос' using errcode = '22023'; end if;
  foreach v_id in array v_ids loop
    select c.computed_at into v_at from gimmi_v156_private.response_cache c where c.seller_id = v_id;
    -- Пересчёт не чаще раза в 6 часов и не больше 20 продавцов за вызов: остальные получат ответ при следующем открытии.
    if (v_at is null or v_at < now() - interval '6 hours') and v_n < 20 and exists (select 1 from auth.users u where u.id = v_id) then
      v_n := v_n + 1;
      select * into r from gimmi_v156_private.response_compute(v_id);
      insert into gimmi_v156_private.response_cache as c (seller_id, answers, median_minutes, computed_at)
      values (v_id, coalesce(r.answers, 0), r.median_minutes, now())
      on conflict (seller_id) do update set answers = excluded.answers, median_minutes = excluded.median_minutes, computed_at = excluded.computed_at;
    end if;
  end loop;
  -- Показываем только при 5 и более ответах и медиане не дольше недели.
  return coalesce((select jsonb_agg(jsonb_build_object('seller_id', c.seller_id, 'answers', c.answers, 'median_minutes', c.median_minutes))
    from gimmi_v156_private.response_cache c
    where c.seller_id = any (v_ids) and c.answers >= 5 and c.median_minutes is not null and c.median_minutes <= 10080), '[]'::jsonb);
end $$;

/* ======================= AUD-060: нет предложений за 24 часа ======================= */
create table if not exists gimmi_v156_private.nudges (
  request_id uuid primary key references public.requests (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  nudged_at timestamptz,                -- когда отправлено уведомление автору (один раз на желание)
  called_at timestamptz,                -- когда автор нажал «Позвать продавцов» (один раз на желание)
  called_count int not null default 0
);
create index if not exists nudges_buyer_v156 on gimmi_v156_private.nudges (buyer_id);

create or replace function gimmi_v156_private.nudge_title() returns text language sql immutable set search_path = '' as $$ select 'Пока нет предложений'::text $$;

-- Периодическая часть (вызывает диспетчер gimmi_ops_v151, см. регистрацию задачи ниже). Возвращает краткий итог.
-- Берёт открытые видимые желания возрастом от 24 до 72 часов без единого предложения, которым напоминание ещё не отправлялось.
-- Окно 72 часа: после включения не придут напоминания по давним желаниям.
create or replace function gimmi_v156_private.no_offer_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare v_n int := 0;
begin
  if not gimmi_v156_private.flag('no_offer_nudge') then return 'выключено'; end if;
  with due as (
    select r.id, r.buyer_id, r.title
    from public.requests r
    where r.status = 'open' and not r.is_hidden
      and r.created_at <= now() - interval '24 hours' and r.created_at > now() - interval '72 hours'
      and (r.expires_at is null or r.expires_at > now())
      and not exists (select 1 from public.offers o where o.request_id = r.id)
      and not exists (select 1 from gimmi_v156_private.nudges g where g.request_id = r.id and g.nudged_at is not null)
      and not exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id)
    order by r.created_at
    limit 200
    for update of r skip locked
  ), marked as (
    insert into gimmi_v156_private.nudges as g (request_id, buyer_id, nudged_at)
    select d.id, d.buyer_id, now() from due d
    on conflict (request_id) do update set nudged_at = excluded.nudged_at where g.nudged_at is null
    returning g.request_id
  ), sent as (
    insert into public.notifications (recipient_id, request_id, title, body)
    select d.buyer_id, d.id, gimmi_v156_private.nudge_title(),
           'По желанию «' || left(d.title, 80) || '» за сутки не пришло предложений. Можно поднять бюджет, расширить город или доставку, или позвать продавцов.'
    from due d join marked m on m.request_id = d.id
    returning 1
  )
  select count(*) into v_n from sent;
  return 'напоминаний: ' || v_n;
end $$;

-- Продавцы, подписанные на категорию и город желания (тот же отбор, что и при публикации: hochu_notify_matching_sellers_v9),
-- без уже ответивших, заблокированных и приостановленных.
create or replace function gimmi_v156_private.matching_sellers(p_request uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct s.seller_id
  from public.requests r
  join public.seller_subscriptions s on s.enabled and s.category = r.category and s.seller_id <> r.buyer_id
   and (s.city = '' or lower(btrim(s.city)) = lower(btrim(r.city)))
   and (s.min_budget is null or r.budget >= s.min_budget) and (s.max_budget is null or r.budget <= s.max_budget)
  where r.id = p_request
    and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = s.seller_id)
    and not exists (select 1 from public.hochu_suspensions x where x.user_id = s.seller_id)
    and not hochu_workspace_private.blocked(r.buyer_id, s.seller_id)
  order by s.seller_id
  limit 250
$$;

create or replace function public.gimmi_no_offer_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_id uuid; r public.requests; g gimmi_v156_private.nudges; v_n int; v_ok boolean;
begin
  if v_me is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  begin v_id := (p_data ->> 'request_id')::uuid; exception when others then v_id := null; end;
  select * into r from public.requests where id = v_id;
  if not found or r.buyer_id <> v_me then raise exception 'Желание не найдено' using errcode = 'P0002'; end if;
  select * into g from gimmi_v156_private.nudges where request_id = r.id;
  if p_action = 'state' then
    return jsonb_build_object('request_id', r.id, 'enabled', gimmi_v156_private.flag('no_offer_nudge'),
      'nudged', g.nudged_at is not null, 'called', g.called_at is not null,
      'offers', (select count(*) from public.offers o where o.request_id = r.id),
      'can_call', g.called_at is null and r.status = 'open' and not r.is_hidden and r.created_at <= now() - interval '24 hours');
  end if;
  if p_action <> 'call' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not gimmi_v156_private.flag('no_offer_nudge') then raise exception 'Функция временно выключена' using errcode = '55000'; end if;
  if r.status <> 'open' or r.is_hidden or (r.expires_at is not null and r.expires_at <= now()) then
    raise exception 'Желание закрыто или ждёт проверки' using errcode = '55000';
  end if;
  if r.created_at > now() - interval '24 hours' then raise exception 'Позвать продавцов можно через сутки после публикации' using errcode = '55000'; end if;
  insert into gimmi_v156_private.nudges as x (request_id, buyer_id, called_at, called_count) values (r.id, r.buyer_id, now(), 0)
  on conflict (request_id) do update set called_at = excluded.called_at where x.called_at is null
  returning true into v_ok;
  if v_ok is null then raise exception 'Продавцов по этому желанию уже звали' using errcode = '55000'; end if;
  insert into public.notifications (recipient_id, request_id, title, body)
  select s, r.id, 'Покупатель ждёт предложений', 'Желание «' || left(r.title, 80) || '», ' || left(r.city, 70) || '. Пока нет ни одного предложения.'
  from gimmi_v156_private.matching_sellers(r.id) s;
  get diagnostics v_n = row_count;
  update gimmi_v156_private.nudges set called_count = v_n where request_id = r.id;
  return jsonb_build_object('ok', true, 'sent', v_n);
end $$;

/* ======================= AUD-063: оценка ГИММИ после сделки ======================= */
create table if not exists gimmi_v156_private.nps (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete set null,
  role text not null check (role in ('buyer', 'seller')),
  score smallint check (score between 0 and 10),           -- null — вопрос показан и закрыт без ответа
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists nps_user_v156 on gimmi_v156_private.nps (user_id, created_at desc);
create index if not exists nps_created_v156 on gimmi_v156_private.nps (created_at desc);

-- Сделка, после которой можно спросить: завершена за последние 14 дней, пользователь — её покупатель или продавец.
create or replace function gimmi_v156_private.nps_deal(p_user uuid)
returns table (deal_id uuid, role text) language sql stable security definer set search_path = '' as $$
  select d.id, case when d.buyer_id = p_user then 'buyer' else 'seller' end
  from public.deals d
  where (d.buyer_id = p_user or d.seller_id = p_user) and d.status = 'completed' and d.completed_at > now() - interval '14 days'
  order by d.completed_at desc limit 1
$$;

create or replace function public.gimmi_nps_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_deal uuid; v_role text; v_score int; v_comment text; v_last gimmi_v156_private.nps;
begin
  if v_me is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  -- Не чаще раза в 30 дней: любой показ (ответ или «Не сейчас») закрывает вопрос на 30 дней.
  select * into v_last from gimmi_v156_private.nps where user_id = v_me and created_at > now() - interval '30 days' order by created_at desc limit 1;
  if p_action = 'state' then
    if not gimmi_v156_private.flag('nps_after_deal') or v_last.id is not null then return jsonb_build_object('ask', false); end if;
    select x.deal_id, x.role into v_deal, v_role from gimmi_v156_private.nps_deal(v_me) x;
    return jsonb_build_object('ask', v_deal is not null, 'deal_id', v_deal, 'role', v_role);
  end if;
  if p_action not in ('answer', 'dismiss') then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  begin v_deal := (p_data ->> 'deal_id')::uuid; exception when others then v_deal := null; end;
  select case when d.buyer_id = v_me then 'buyer' else 'seller' end into v_role
  from public.deals d where d.id = v_deal and (d.buyer_id = v_me or d.seller_id = v_me) and d.status = 'completed';
  if v_role is null then raise exception 'Сделка не найдена или не завершена' using errcode = 'P0002'; end if;
  if p_action = 'dismiss' then
    if v_last.id is null then insert into gimmi_v156_private.nps (user_id, deal_id, role) values (v_me, v_deal, v_role); end if;
    return jsonb_build_object('ok', true);
  end if;
  begin v_score := (p_data ->> 'score')::int; exception when others then v_score := null; end;
  if v_score is null or v_score not between 0 and 10 then raise exception 'Оценка — число от 0 до 10' using errcode = '22023'; end if;
  v_comment := nullif(left(btrim(coalesce(p_data ->> 'comment', '')), 1000), '');
  if v_last.id is not null then raise exception 'Спасибо, вы уже ответили недавно' using errcode = '55000'; end if;
  insert into gimmi_v156_private.nps (user_id, deal_id, role, score, comment, answered_at) values (v_me, v_deal, v_role, v_score, v_comment, now());
  return jsonb_build_object('ok', true);
end $$;

/* ======================= AUD-064: фото предложений — перцептивный хэш ======================= */
create table if not exists gimmi_v156_private.photo_hashes (
  bucket text not null,
  path text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  hash bigint not null,                 -- dHash 64 бита (разности яркости соседних точек 9×8)
  created_at timestamptz not null default now(),
  primary key (bucket, path)
);
create index if not exists photo_hashes_owner_v156 on gimmi_v156_private.photo_hashes (owner_id);

create table if not exists gimmi_v156_private.photo_flags (
  id bigint generated always as identity primary key,
  bucket text not null,
  path text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  match_path text not null,
  match_owner uuid not null references auth.users (id) on delete cascade,
  distance int not null check (distance between 0 and 64),
  status text not null default 'new' check (status in ('new', 'ok', 'confirmed')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  unique (bucket, path, match_path)
);
create index if not exists photo_flags_status_v156 on gimmi_v156_private.photo_flags (status, created_at desc);

-- Расстояние Хэмминга двух 64-битных хэшей.
create or replace function gimmi_v156_private.hamming(a bigint, b bigint)
returns int language sql immutable set search_path = '' as $$ select pg_catalog.bit_count(pg_catalog.int8send(a # b))::int $$;

create or replace function public.gimmi_photo_hash_v156(p_path text, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_hash bigint; v_bits int; v_n int := 0;
  c_bucket constant text := 'hochu-offer-images';
begin
  if v_me is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('photo_dhash') then return jsonb_build_object('ok', true, 'skipped', true); end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{16}$' then raise exception 'Неверный отпечаток фото' using errcode = '22023'; end if;
  -- Только своё фото своего предложения: путь «продавец/предложение/файл», файл уже загружен.
  if split_part(coalesce(p_path, ''), '/', 1) <> v_me::text
     or not exists (select 1 from public.offers o where o.id::text = split_part(p_path, '/', 2) and o.seller_id = v_me)
     or not exists (select 1 from storage.objects s where s.bucket_id = c_bucket and s.name = p_path) then
    raise exception 'Фото не найдено' using errcode = 'P0002';
  end if;
  v_hash := ('x' || p_hash)::bit(64)::bigint;
  insert into gimmi_v156_private.photo_hashes as h (bucket, path, owner_id, hash) values (c_bucket, p_path, v_me, v_hash)
  on conflict (bucket, path) do update set hash = excluded.hash, created_at = now();
  -- Почти однотонные картинки (почти все биты одинаковы) совпадают со всем подряд — их не сравниваем.
  v_bits := pg_catalog.bit_count(pg_catalog.int8send(v_hash));
  if v_bits between 4 and 60 then
    insert into gimmi_v156_private.photo_flags (bucket, path, owner_id, match_path, match_owner, distance)
    select c_bucket, p_path, v_me, h.path, h.owner_id, gimmi_v156_private.hamming(h.hash, v_hash)
    from gimmi_v156_private.photo_hashes h
    where h.bucket = c_bucket and h.owner_id <> v_me and gimmi_v156_private.hamming(h.hash, v_hash) <= 6
    order by gimmi_v156_private.hamming(h.hash, v_hash), h.created_at
    limit 5
    on conflict (bucket, path, match_path) do nothing;
    get diagnostics v_n = row_count;
  end if;
  -- Продавцу результат сравнения не сообщается: это пометка для модерации, а не блокировка.
  return jsonb_build_object('ok', true);
end $$;

-- Администратор видит оба фото пометки (как для пометок v147).
create or replace function public.gimmi_photo_flagged_v156(p_bucket text, p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and public.hochu_is_admin() and exists (
    select 1 from gimmi_v156_private.photo_flags f where f.bucket = p_bucket and (f.path = p_path or f.match_path = p_path))
$$;
drop policy if exists gimmi_photo_flag_read_v156 on storage.objects;
create policy gimmi_photo_flag_read_v156 on storage.objects as permissive for select to authenticated
  using (bucket_id = 'hochu-offer-images' and (select public.hochu_is_admin()) and public.gimmi_photo_flagged_v156(bucket_id, name));

/* ======================= AUD-066: причина выбора предложения ======================= */
create table if not exists gimmi_v156_private.choice_reasons (
  request_id uuid primary key references public.requests (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('cheaper', 'faster', 'closer', 'terms', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.gimmi_choice_reason_v156(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); v_id uuid; v_reason text; d public.deals; v_ids uuid[]; v_others int;
begin
  if v_me is null or not public.hochu_account_active_v10() then raise exception 'Войдите в доступный аккаунт' using errcode = '42501'; end if;
  if p_action = 'seller' then
    -- Невыбранный продавец: только сам факт выбора другого предложения и обезличенная причина. Ничего о конкуренте.
    begin
      select coalesce(array_agg(distinct x::uuid), '{}') into v_ids from jsonb_array_elements_text(coalesce(p_data -> 'request_ids', '[]'::jsonb)) x;
    exception when others then raise exception 'Неверный список желаний' using errcode = '22023'; end;
    if cardinality(v_ids) > 100 then raise exception 'Не больше 100 желаний за запрос' using errcode = '22023'; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('request_id', q.request_id,
        'reason', case when gimmi_v156_private.flag('choice_reason') then c.reason end))
      from (select distinct dl.request_id from public.deals dl
            where dl.request_id = any (v_ids) and dl.seller_id <> v_me
              and exists (select 1 from public.offers o where o.request_id = dl.request_id and o.seller_id = v_me)
              and not exists (select 1 from public.deals d2 where d2.request_id = dl.request_id and d2.seller_id = v_me)) q
      left join gimmi_v156_private.choice_reasons c on c.request_id = q.request_id), '[]'::jsonb);
  end if;
  begin v_id := (p_data ->> 'request_id')::uuid; exception when others then v_id := null; end;
  select * into d from public.deals where request_id = v_id and buyer_id = v_me order by selected_at desc limit 1;
  if d.id is null then raise exception 'Сделка по желанию не найдена' using errcode = 'P0002'; end if;
  select count(*) into v_others from public.offers o where o.request_id = v_id and o.id <> d.offer_id and o.seller_id <> d.seller_id;
  if p_action = 'get' then
    return jsonb_build_object('request_id', v_id, 'others', v_others,
      'reason', (select c.reason from gimmi_v156_private.choice_reasons c where c.request_id = v_id),
      'can_set', gimmi_v156_private.flag('choice_reason') and v_others > 0 and d.selected_at > now() - interval '30 days');
  end if;
  if p_action <> 'set' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if not gimmi_v156_private.flag('choice_reason') then raise exception 'Функция временно выключена' using errcode = '55000'; end if;
  v_reason := p_data ->> 'reason';
  if v_reason is null or v_reason not in ('cheaper', 'faster', 'closer', 'terms', 'other') then raise exception 'Выберите причину из списка' using errcode = '22023'; end if;
  if v_others = 0 then raise exception 'Других предложений не было' using errcode = '55000'; end if;
  if d.selected_at <= now() - interval '30 days' then raise exception 'Причину можно указать в течение 30 дней после выбора' using errcode = '55000'; end if;
  insert into gimmi_v156_private.choice_reasons as c (request_id, buyer_id, reason) values (v_id, v_me, v_reason)
  on conflict (request_id) do update set reason = excluded.reason, updated_at = now();
  return jsonb_build_object('ok', true, 'reason', v_reason);
end $$;

/* ======================= AUD-067: положительные признаки покупателя ======================= */
create or replace function public.gimmi_buyer_badges_v156(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); r public.requests; v_badges jsonb := '[]'::jsonb; v_deals int; v_threads int; v_replied int;
begin
  if v_me is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  select * into r from public.requests where id = p_request;
  -- Тем же, кому видно желание: опубликованное, своё, с моим предложением или администратору.
  if not found or (r.is_hidden and r.buyer_id <> v_me and not public.hochu_is_admin()
                   and not exists (select 1 from public.offers o where o.request_id = r.id and o.seller_id = v_me)) then
    raise exception 'Желание не найдено' using errcode = 'P0002';
  end if;
  if not gimmi_v156_private.flag('buyer_badges') or exists (select 1 from public.hochu_suspensions s where s.user_id = r.buyer_id) then
    return jsonb_build_object('request_id', r.id, 'badges', v_badges);
  end if;
  -- Только положительные признаки. Отсутствие признака ничего не сообщает о покупателе.
  if exists (select 1 from auth.users u where u.id = r.buyer_id and u.phone_confirmed_at is not null and coalesce(u.phone, '') <> '') then
    v_badges := v_badges || jsonb_build_object('key', 'phone');
  end if;
  select count(*) into v_deals from public.deals d where d.buyer_id = r.buyer_id and d.status = 'completed';
  if v_deals > 0 then v_badges := v_badges || jsonb_build_object('key', 'deals', 'n', v_deals); end if;
  -- «Отвечает на сообщения»: за 180 дней не меньше 3 переписок, где писал продавец, и в 60 % из них покупатель ответил.
  with th as (
    select o.id, min(m.created_at) filter (where m.sender_id = o.seller_id) seller_first,
           max(m.created_at) filter (where m.sender_id = r.buyer_id) buyer_last
    from public.offers o join public.requests q on q.id = o.request_id join public.messages m on m.offer_id = o.id
    where q.buyer_id = r.buyer_id and o.seller_id <> r.buyer_id and m.created_at > now() - interval '180 days'
    group by o.id
  )
  select count(*) filter (where seller_first is not null), count(*) filter (where seller_first is not null and buyer_last > seller_first)
    into v_threads, v_replied from th;
  if v_threads >= 3 and v_replied * 10 >= v_threads * 6 then v_badges := v_badges || jsonb_build_object('key', 'responsive'); end if;
  return jsonb_build_object('request_id', r.id, 'badges', v_badges);
end $$;

/* ======================= AUD-080: источники трафика ======================= */
-- Обезличенный счётчик первых визитов (браузер вызывает один раз): день, источник, канал, кампания — без адресов и идентификаторов.
create table if not exists gimmi_v156_private.visits (
  day date not null,
  source text not null,
  medium text not null default '',
  campaign text not null default '',
  n int not null default 0,
  primary key (day, source, medium, campaign)
);
-- Источник пользователя (первое касание до регистрации). Удаляется вместе с аккаунтом.
create table if not exists gimmi_v156_private.user_sources (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text not null,
  medium text not null default '',
  campaign text not null default '',
  ref_domain text,
  first_visit_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_sources_source_v156 on gimmi_v156_private.user_sources (source);

-- Метка: строчные буквы, цифры и . _ + - ; остальное → «_»; до 60 символов.
create or replace function gimmi_v156_private.tag(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(left(pg_catalog.btrim(pg_catalog.regexp_replace(lower(pg_catalog.btrim(coalesce(p, ''))), '[^a-z0-9а-яёА-ЯЁ.+_-]+', '_', 'g'), '_'), 60), '')
$$;
-- Домен сайта-источника: только имя узла (без пути и параметров), без «www.».
create or replace function gimmi_v156_private.domain(p text)
returns text language sql immutable set search_path = '' as $$
  select case when d ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and char_length(d) <= 120 then d end
  from (select pg_catalog.regexp_replace(lower(pg_catalog.btrim(coalesce(p, ''))), '^www\.', '') d) x
$$;
-- (источник, канал, кампания) по меткам и сайту-источнику.
create or replace function gimmi_v156_private.source_of(p_source text, p_medium text, p_campaign text, p_ref text,
  out source text, out medium text, out campaign text, out ref_domain text)
language sql immutable set search_path = '' as $$
  select coalesce(gimmi_v156_private.tag(p_source), gimmi_v156_private.domain(p_ref), 'direct'),
         coalesce(gimmi_v156_private.tag(p_medium), case when gimmi_v156_private.tag(p_source) is null and gimmi_v156_private.domain(p_ref) is not null then 'referral' else '' end),
         coalesce(gimmi_v156_private.tag(p_campaign), ''),
         gimmi_v156_private.domain(p_ref)
$$;

create or replace function public.gimmi_visit_v156(p_source text default null, p_medium text default null, p_campaign text default null, p_ref text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s record; v_day date := (now() at time zone 'Asia/Yekaterinburg')::date;
begin
  if not gimmi_v156_private.flag('utm_sources') then return; end if;
  select * into s from gimmi_v156_private.source_of(p_source, p_medium, p_campaign, p_ref);
  -- Защита от засорения: не больше 500 разных строк в день, остальное — в «other».
  if not exists (select 1 from gimmi_v156_private.visits v where v.day = v_day and v.source = s.source and v.medium = s.medium and v.campaign = s.campaign)
     and (select count(*) from gimmi_v156_private.visits v where v.day = v_day) >= 500 then
    s.source := 'other'; s.medium := ''; s.campaign := '';
  end if;
  insert into gimmi_v156_private.visits as v (day, source, medium, campaign, n) values (v_day, s.source, s.medium, s.campaign, 1)
  on conflict (day, source, medium, campaign) do update set n = v.n + 1 where v.n < 2000000000;
end $$;

create or replace function public.gimmi_utm_attach_v156(p_source text default null, p_medium text default null, p_campaign text default null,
  p_ref text default null, p_first_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid(); s record; v_created timestamptz; v_first timestamptz;
begin
  if v_me is null then raise exception 'Войдите в аккаунт' using errcode = '42501'; end if;
  if not gimmi_v156_private.flag('utm_sources') then return jsonb_build_object('saved', false); end if;
  select u.created_at into v_created from auth.users u where u.id = v_me;
  v_first := least(coalesce(p_first_at, now()), now());
  -- Источник относится к пользователю, только если первый визит был до регистрации (с запасом в сутки на часы устройства).
  -- Давний пользователь, впервые зашедший с нового устройства по метке, к источнику не относится.
  if v_created is null or v_created < v_first - interval '1 day' then return jsonb_build_object('saved', false); end if;
  select * into s from gimmi_v156_private.source_of(p_source, p_medium, p_campaign, p_ref);
  insert into gimmi_v156_private.user_sources (user_id, source, medium, campaign, ref_domain, first_visit_at)
  values (v_me, s.source, s.medium, s.campaign, s.ref_domain, v_first)
  on conflict (user_id) do nothing;
  return jsonb_build_object('saved', found);
end $$;

/* ---------- Таблицы закрыты от клиентов ---------- */
alter table gimmi_v156_private.response_cache enable row level security;
alter table gimmi_v156_private.nudges enable row level security;
alter table gimmi_v156_private.nps enable row level security;
alter table gimmi_v156_private.photo_hashes enable row level security;
alter table gimmi_v156_private.photo_flags enable row level security;
alter table gimmi_v156_private.choice_reasons enable row level security;
alter table gimmi_v156_private.visits enable row level security;
alter table gimmi_v156_private.user_sources enable row level security;
revoke all on all tables in schema gimmi_v156_private from public, anon, authenticated;
revoke all on all sequences in schema gimmi_v156_private from public, anon, authenticated;

/* ---------- Права на функции ---------- */
revoke all on all functions in schema gimmi_v156_private from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['public.gimmi_response_time_v156(uuid[])', 'public.gimmi_no_offer_v156(text, jsonb)', 'public.gimmi_nps_v156(text, jsonb)',
    'public.gimmi_photo_hash_v156(text, text)', 'public.gimmi_choice_reason_v156(text, jsonb)', 'public.gimmi_buyer_badges_v156(uuid)',
    'public.gimmi_utm_attach_v156(text, text, text, text, timestamptz)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- Проверка доступа к фото вызывается политикой хранилища от имени вошедшего пользователя.
revoke all on function public.gimmi_photo_flagged_v156(text, text) from public, anon;
grant execute on function public.gimmi_photo_flagged_v156(text, text) to authenticated;
-- Счётчик первых визитов — и для гостей: визит обычно до регистрации.
revoke all on function public.gimmi_visit_v156(text, text, text, text) from public;
grant execute on function public.gimmi_visit_v156(text, text, text, text) to anon, authenticated;

/* ---------- AUD-060: задача диспетчера (ВЫКЛЮЧЕНА; включает владелец в «Фоновых задачах» или SQL) ---------- */
-- Новая задача pg_cron не создаётся: напоминания запускает существующий диспетчер gimmi_ops_v151 (раз в 15 минут).
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then
    insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, anchor_at, next_run_at, description)
    values ('gimmi-no-offer-nudge-v156', 'gimmi_v156_private.no_offer_tick()', interval '15 minutes', 60, false,
            '2026-01-01 00:07:00+00', gimmi_ops_v151.next_slot('2026-01-01 00:07:00+00', interval '15 minutes', now()),
            'Напоминание автору: за сутки нет предложений (AUD-060)')
    on conflict (name) do update set fn = excluded.fn, every = excluded.every, description = excluded.description, updated_at = now();
  end if;
end $$;
