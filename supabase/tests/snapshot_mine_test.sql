-- ГИММИ, новый аудит, п. 550: сводка аккаунта, статусы сделок и список переписок читают только своё.
-- Сверка: у 22 разных людей (покупатели, продавцы, модератор, владелец, заблокированный, удаляющийся, без дел)
-- ответ прежних и новых функций одинаков; состав предложений совпадает с правилами доступа, посчитанными отдельно;
-- полного перебора предложений и фото больше нет. Всё в транзакции, откатывается.
-- Запуск: psql -X -q -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/snapshot_mine_test.sql
\set QUIET on
begin;

-- Прежние тела трёх функций (до правки) — эталон для сверки. Права те же: сводка — с правами вызвавшего.
create schema t550;
grant usage on schema t550 to authenticated, anon;
create function t550.snapshot_old()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c_limit constant integer := 1000;
  v_uid uuid := (select auth.uid());
  v_offers jsonb; v_images jsonb; v_deals jsonb; v_matching jsonb; v_linked jsonb; v_states jsonb; v_own jsonb;
begin
  if v_uid is null then return null; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]'::jsonb) into v_offers
  from (select o.id, o.request_id, o.seller_id, o.price, o.description, o.created_at, o.valid_until
        from public.offers o order by o.created_at desc, o.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into v_images
  from (select i.id, i.offer_id, i.path, i.created_at
        from public.offer_images i order by i.created_at, i.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.selected_at desc, x.id), '[]'::jsonb) into v_deals
  from (select d.id, d.request_id, d.offer_id, d.buyer_id, d.seller_id, d.status, d.selected_at, d.completed_at, d.quantity, d.offer_price, d.offer_description
        from public.deals d order by d.selected_at desc, d.id limit c_limit) x;
  if greatest(jsonb_array_length(v_offers), jsonb_array_length(v_images), jsonb_array_length(v_deals)) >= c_limit then
    return jsonb_build_object('v', 1, 'uid', v_uid, 'big', true);
  end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb) into v_matching
  from public.hochu_matching_requests_v9() m;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into v_own
  from (select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
               r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
        from public.requests r where r.buyer_id = v_uid
        order by r.created_at desc, r.id desc limit 40) x;

  -- Желания, на которые ссылаются предложения, сделки и подборка: своих нет в первой странице ленты. Не больше 400 строк —
  -- недостающие сайт дочитает прежним запросом.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_linked
  from (
    select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
           r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity, r.attributes
    from public.requests r
    where r.id in (
      select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_offers) e
      union select (e.value ->> 'request_id')::uuid from jsonb_array_elements(v_deals) e
      union select (e.value ->> 'id')::uuid from jsonb_array_elements(v_matching) e
      except select (e.value ->> 'id')::uuid from jsonb_array_elements(v_own) e)
    order by r.created_at desc, r.id desc limit 400
  ) x;

  -- Статусы сделок — отдельная часть экрана: их сбой не должен мешать остальному (клиент запросит их прежним вызовом).
  begin
    v_states := t550.states_old();
  exception when others then v_states := null;
  end;

  return jsonb_build_object(
    'v', 1,
    'uid', v_uid,
    'now', clock_timestamp(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'admin', public.hochu_is_admin(),
    'owner', public.hochu_is_owner_v11(),
    'offers', v_offers,
    'images', v_images,
    'deals', v_deals,
    'reviews', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
                from (select s.id, s.deal_id, s.buyer_id, s.seller_id, s.rating, s.comment, s.created_at
                      from public.seller_reviews s where s.hidden_at is null or s.buyer_id = v_uid order by s.created_at desc limit 500) x),
    'notices', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb)
                from (select n.id, n.title, n.body, n.offer_id, n.request_id, n.read_at, n.created_at, n.auction_event, n.request_event, n.question_id, n.qa_event
                      from public.notifications n where n.recipient_id = v_uid
                      order by n.created_at desc, n.id desc limit 51) x),
    'unread', (select count(*) from public.notifications n where n.recipient_id = v_uid and n.read_at is null),
    'own', v_own,
    'ownTotal', (select count(*) from public.requests r where r.buyer_id = v_uid),
    'subs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
             from (select s.id, s.seller_id, s.category, s.city, s.min_budget, s.max_budget, s.enabled, s.created_at
                   from public.seller_subscriptions s) x),
    'matching', v_matching,
    'linked', v_linked,
    'states', v_states);
end
$function$;
create function t550.states_old()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := (select auth.uid());
  v_today date := gimi_v119_private.today();
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Нужен вход в аккаунт' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', v_today,
    'deals', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select d.id as deal_id, d.request_id, d.offer_id,
             case when d.buyer_id = a then 'buyer' else 'seller' end as role,
             d.status,
             coalesce(f.stage, case when d.status in ('completed', 'cancelled') then d.status else 'selected' end) as stage,
             coalesce(f.buyer_agreed, false) as buyer_agreed,
             coalesce(f.seller_agreed, false) as seller_agreed,
             t.status as availability, t.expected_from, t.expected_to,
             coalesce(t.status = 'expected' and coalesce(t.expected_to, t.expected_from) < v_today, false) as overdue,
             s.agreed_at,
             coalesce(s.proposal_at > now() and s.proposed_by <> a, false) as date_proposed
      from public.deals d
      join public.requests q on q.id = d.request_id
      left join hochu_workspace_private.flow f on f.deal_id = d.id
      left join gimi_v119_private.deal_terms t on t.deal_id = d.id
      left join hochu_guidance_private.schedule s on s.deal_id = d.id
      where a in (d.buyer_id, d.seller_id)
        and not q.is_hidden
        and not hochu_workspace_private.blocked(d.buyer_id, d.seller_id)
      order by d.selected_at desc, d.id
      limit 300) x), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(to_jsonb(y)) from (
      select o.id as offer_id, o.request_id,
             case when q.buyer_id = a then 'buyer' else 'seller' end as role,
             case when m.sender_id is null then null when m.sender_id = q.buyer_id then 'buyer' else 'seller' end as last_from,
             m.created_at as last_at,
             v.status as availability, v.expected_from, v.expected_to,
             coalesce(v.status = 'expected' and coalesce(v.expected_to, v.expected_from) < v_today, false) as overdue,
             case when v.status = 'expected' then (select w.answer from gimi_v119_private.wait_answers w where w.offer_id = o.id and w.buyer_id = q.buyer_id and w.term_revision = v.term_revision) end as wait_answer
      from public.offers o
      join public.requests q on q.id = o.request_id
      left join lateral (select m.sender_id, m.created_at from public.messages m where m.offer_id = o.id order by m.created_at desc, m.id desc limit 1) m on true
      left join gimi_v119_private.availability v on v.offer_id = o.id
      where a in (o.seller_id, q.buyer_id)
        and q.status = 'open' and not q.is_hidden
        and not exists (select 1 from public.deals d where d.request_id = q.id)
        and not hochu_workspace_private.blocked(o.seller_id, q.buyer_id)
      order by o.created_at desc, o.id
      limit 500) y), '[]'::jsonb));
end;
$function$;
create function t550.threads_old()
 RETURNS TABLE(offer_id uuid, other_id uuid, other_name text, my_role text, last_body text, last_at timestamp with time zone, last_mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (select auth.uid() as id),
  mine as (
    select o.id as offer_id,
           case when o.seller_id = me.id then r.buyer_id else o.seller_id end as other_id,
           case when o.seller_id = me.id then 'seller' else 'buyer' end as my_role
    from public.offers o
    join public.requests r on r.id = o.request_id
    cross join me
    where me.id is not null and (o.seller_id = me.id or r.buyer_id = me.id)
  )
  select m.offer_id, m.other_id, nullif(pg_catalog.btrim(p.display_name), ''), m.my_role,
         pg_catalog.left(l.body, 140), l.created_at, l.sender_id = (select id from me)
  from mine m
  left join public.profiles p on p.id = m.other_id
  left join lateral (
    select x.body, x.created_at, x.sender_id from public.messages x
    where x.offer_id = m.offer_id order by x.created_at desc, x.id desc limit 1
  ) l on true
  order by l.created_at desc nulls last, m.offer_id
$function$;
revoke all on all functions in schema t550 from public;
grant execute on all functions in schema t550 to authenticated;

-- Поля, добавленные в статусы позже (п. 588: paused, other_off, seller_off; аудит 119, п. 832: hidden, п. 817: way; п. 971: wish_changed), в прежнем теле нет — при сверке их убираем.
-- wish_changed отдельно проверяем в необработанном ответе: текущая фикстура не изменяла желания.
create function t550.plain(s jsonb) returns jsonb language sql immutable as $$
  select case when s is null or jsonb_typeof(s) <> 'object' then s else
    (s - 'paused' - 'asked' - 'hidden') || jsonb_build_object(
      'deals', coalesce((select jsonb_agg(e - 'other_off' - 'dispute' - 'way' order by o) from jsonb_array_elements(s->'deals') with ordinality x(e, o)), '[]'::jsonb),
      'offers', coalesce((select jsonb_agg(e - 'seller_off' - 'wish_changed' order by o) from jsonb_array_elements(s->'offers') with ordinality x(e, o)), '[]'::jsonb)) end $$;
grant execute on function t550.plain(jsonb) to authenticated;
create function t550.wish_changed_empty(s jsonb) returns boolean language sql immutable as $$
  select case when s is null or s = 'null'::jsonb then true
    when jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(s->'offers') is distinct from 'array' then false
    else not exists(select from jsonb_array_elements(s->'offers') x(e) where e->'wish_changed' is distinct from 'null'::jsonb) end $$;
grant execute on function t550.wish_changed_empty(jsonb) to authenticated;


create table t550.people (name text primary key, id uuid not null unique);
create table t550.report (name text, part text, same boolean, note text);
grant select on t550.people to authenticated;
grant all on t550.report to authenticated;

/* 1. Данные: 8 покупателей, 8 продавцов и шесть особых людей; задержанные предложения, скрытые желания,
      сделки (идёт / завершена / отменена), фото, сообщения, чёрные списки, предложение на своё же желание. */
do $$
declare p record; k integer := 0; v_req uuid; st text;
begin
  set local session_replication_role = replica;
  insert into t550.people
  select n, md5('t550-' || n)::uuid from unnest(array['b1','b2','b3','b4','b5','b6','b7','b8','s1','s2','s3','s4','s5','s6','s7','s8',
                                                       'adm','own','lone','gone','ban','mix']) n;
  insert into auth.users (id, email, created_at) select id, 't550-' || name || '@example.test', now() - interval '90 days' from t550.people;
  insert into public.profiles (id, display_name) select id, 'Человек ' || name from t550.people on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) select id from t550.people where name = 'adm';
  insert into public.hochu_owners (user_id) select id from t550.people where name = 'own' on conflict do nothing;
  insert into hochu_deletion_private.markers (user_id) select id from t550.people where name = 'gone';
  insert into public.hochu_suspensions (user_id, reason, rule) select id, 'Проверка 550', 'test' from t550.people where name = 'ban';

  -- Желания: у каждого автора открытое, закрытое (со сделкой) и скрытое.
  for p in select * from t550.people where name ~ '^b' or name in ('adm', 'mix', 'gone') order by name loop
    foreach st in array array['open', 'closed', 'hidden'] loop
      k := k + 1;
      v_req := md5('t550-r-' || p.name || st)::uuid;
      insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden, created_at, expires_at)
      values (v_req, p.id, 'Желание ' || p.name || ' ' || st, 'Проверка 550', 'Проверка 550', 'Екатеринбург', 1000 + k,
              case st when 'closed' then 'closed' else 'open' end, st = 'hidden', now() - make_interval(days => 60, mins => k), now() + interval '30 days');
    end loop;
  end loop;
end $$;

-- Предложения: на каждое желание — примерно треть из 12 продавцов (выбор по md5, всегда один и тот же), не самому себе.
set session_replication_role = replica;
insert into public.offers (id, request_id, seller_id, price, description, created_at)
select md5('t550-o-' || r.id || s.name)::uuid, r.id, s.id, 900 + row_number() over (order by r.id, s.name), 'Предложение ' || s.name,
       r.created_at + make_interval(hours => 1, mins => (row_number() over (order by r.id, s.name))::integer)
  from (select q.*, row_number() over (order by q.created_at, q.id) as k from public.requests q where q.category = 'Проверка 550') r
  join t550.people s on s.name in ('s1','s2','s3','s4','s5','s6','s7','s8','adm','mix','gone','ban')
 where s.id <> r.buyer_id
   and (('x' || substr(md5(r.id::text || s.name), 1, 4))::bit(16)::int % 12) < 4;
-- Предложение на своё же желание (правила сайта этого не дают, но в данных такое могло остаться).
insert into public.offers (id, request_id, seller_id, price, description, created_at)
select md5('t550-self')::uuid, md5('t550-r-mixopen')::uuid, p.id, 777, 'Самому себе', now() - interval '50 days' from t550.people p where p.name = 'mix';
-- Задержаны модерацией: каждое третье, в разных состояниях (approved — уже отпущено).
insert into gimmi_v151_safety.queue (kind, offer_id, user_id, status, rules)
select 'offer', o.id, o.seller_id, (array['pending', 'rejected', 'appealed', 'approved'])[1 + (k % 4)::integer], '{test}'
  from (select o.*, row_number() over (order by o.id) as k from public.offers o join public.requests r on r.id = o.request_id where r.category = 'Проверка 550') o
 where o.k % 3 = 0;
-- Сделки по закрытым желаниям: идёт / завершена / отменена; среди выбранных есть задержанные предложения.
insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at, quantity, offer_price, offer_description)
select md5('t550-d-' || x.request_id)::uuid, x.request_id, x.id, x.buyer_id, x.seller_id,
       (array['selected', 'completed', 'cancelled'])[1 + (x.k % 3)::integer], x.created_at + interval '2 days',
       case when x.k % 3 = 1 then x.created_at + interval '5 days' end, 1, x.price, x.description
  from (select distinct on (o.request_id) o.*, r.buyer_id, dense_rank() over (order by o.request_id) as k
          from public.offers o join public.requests r on r.id = o.request_id
         where r.category = 'Проверка 550' and r.status = 'closed'
         order by o.request_id, (exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved')) desc, o.id) x;
-- Фото: по два к каждому второму предложению.
insert into public.offer_images (id, offer_id, path, created_at)
select md5('t550-i-' || o.id || n)::uuid, o.id, o.seller_id || '/' || o.id || '/' || n || '.jpg', o.created_at + make_interval(mins => n)
  from (select o.*, row_number() over (order by o.id) as k from public.offers o join public.requests r on r.id = o.request_id where r.category = 'Проверка 550') o
 cross join generate_series(1, 2) n where o.k % 2 = 0;
-- Сообщения: покупатель и продавец, у каждого второго предложения.
insert into public.messages (id, offer_id, sender_id, body, created_at)
select md5('t550-m-' || o.id || n)::uuid, o.id, case n when 1 then o.buyer_id else o.seller_id end, 'Сообщение ' || n, o.created_at + make_interval(hours => n, secs => o.k::integer)
  from (select o.*, r.buyer_id, row_number() over (order by o.id) as k from public.offers o join public.requests r on r.id = o.request_id where r.category = 'Проверка 550') o
 cross join generate_series(1, 2) n where o.k % 2 = 1;
-- Чёрные списки в обе стороны.
insert into hochu_workspace_private.blocks (owner_id, other_id)
select a.id, b.id from t550.people a join t550.people b on (a.name, b.name) in (('b1', 's1'), ('s2', 'b2'), ('b3', 'adm'));
set session_replication_role = origin;

/* 2. У каждого из 22 человек ответ прежних и новых функций одинаков — на правах вошедшего (authenticated). */
do $$
declare p record; a jsonb; b jsonb; ea text; eb text; ha text; hb text; v_bad text; n integer; wc_ok boolean;
begin
  for p in select * from t550.people order by name loop
    perform set_config('request.jwt.claims', json_build_object('sub', p.id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    -- сводка
    a := null; b := null; ea := null; eb := null; wc_ok := true;
    begin a := public.gimmi_account_snapshot() - 'now'; wc_ok := t550.wish_changed_empty(a->'states'); a := a || jsonb_build_object('states', t550.plain(a->'states')); exception when others then ea := sqlstate || ' ' || sqlerrm; end;
    begin b := t550.snapshot_old() - 'now'; exception when others then eb := sqlstate || ' ' || sqlerrm; end;
    insert into t550.report values (p.name, 'сводка', a is not distinct from b and ea is not distinct from eb and wc_ok,
      coalesce(ea, '') || ' / ' || coalesce(eb, '') || ' предложений ' || coalesce(jsonb_array_length(a->'offers'), -1) || ' / ' || coalesce(jsonb_array_length(b->'offers'), -1) || ' wish_changed=null: ' || wc_ok);
    -- статусы
    a := null; b := null; ea := null; eb := null; wc_ok := true;
    begin a := public.gimi_states_v121(); wc_ok := t550.wish_changed_empty(a); a := t550.plain(a); exception when others then ea := sqlstate || ' ' || sqlerrm; end;
    begin b := t550.states_old(); exception when others then eb := sqlstate || ' ' || sqlerrm; end;
    insert into t550.report values (p.name, 'статусы', a is not distinct from b and ea is not distinct from eb and wc_ok, coalesce(ea, '') || ' / ' || coalesce(eb, '') || ' wish_changed=null: ' || wc_ok);
    -- переписки (порядок строк тоже сверяется)
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into a from (select * from public.gimmi_offer_threads_v158()) x;
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into b from (select * from t550.threads_old()) x;
    insert into t550.report values (p.name, 'переписки', a is not distinct from b, jsonb_array_length(a) || ' / ' || jsonb_array_length(b));
    reset role;
  end loop;
  select string_agg(name || ': ' || part || ' (' || note || ')', '; ') into v_bad from t550.report where not same;
  if v_bad is not null then raise exception 'FAIL ответ новых функций отличается от прежних: %', v_bad; end if;
  select count(distinct name) into n from t550.report;
  if n < 20 then raise exception 'FAIL сверено людей: %', n; end if;
  raise notice 'ok  п. 550: у % разных людей сводка, статусы и переписки совпали с прежними (сверок: %)', n, (select count(*) from t550.report);
end $$;

/* 3. Состав ответа совпадает с правилами доступа, посчитанными отдельно (не «старое = новое», а «как должно быть»). */
do $$
declare p record; s jsonb; v_admin boolean; v_gone boolean; got uuid[]; want uuid[]; n_held integer := 0; n_total integer;
begin
  select count(*) into n_total from public.offers o join public.requests r on r.id = o.request_id where r.category = 'Проверка 550';
  for p in select * from t550.people order by name loop
    perform set_config('request.jwt.claims', json_build_object('sub', p.id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    s := public.gimmi_account_snapshot();
    v_admin := public.hochu_is_admin();
    reset role;
    v_gone := exists (select 1 from hochu_deletion_private.markers m where m.user_id = p.id);
    -- предложения: участник (продавец или автор желания) и не задержано — кроме своего, модератора и покупателя живой сделки
    select coalesce(array_agg(o.id order by o.id), '{}') into want
      from public.offers o join public.requests r on r.id = o.request_id
     where not v_gone and (o.seller_id = p.id or r.buyer_id = p.id)
       and (o.seller_id = p.id or v_admin
            or not exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved')
            or exists (select 1 from public.deals d where d.offer_id = o.id and d.buyer_id = p.id and d.status <> 'cancelled'));
    select coalesce(array_agg(x order by x), '{}') into got from (select (e->>'id')::uuid x from jsonb_array_elements(s->'offers') e) t;
    if got <> want then raise exception 'FAIL %: предложения в сводке % шт., по правилам доступа % шт.', p.name, cardinality(got), cardinality(want); end if;
    -- фото — только к этим предложениям; правило доступа к фото требует ещё, чтобы человек видел само желание
    -- (скрытое модератором желание видят автор и модератор) — так было и до правки
    select coalesce(array_agg(x order by x), '{}') into got from (select (e->>'id')::uuid x from jsonb_array_elements(s->'images') e) t;
    if got <> (select coalesce(array_agg(i.id order by i.id), '{}')
                 from public.offer_images i join public.offers o on o.id = i.offer_id join public.requests r on r.id = o.request_id
                where i.offer_id = any (want) and (not r.is_hidden or r.buyer_id = p.id or v_admin)) then
      raise exception 'FAIL %: фото в сводке не совпали с фото своих предложений', p.name; end if;
    -- сделки — я покупатель или продавец
    select coalesce(array_agg(x order by x), '{}') into got from (select (e->>'id')::uuid x from jsonb_array_elements(s->'deals') e) t;
    if got <> (select coalesce(array_agg(d.id order by d.id), '{}') from public.deals d where not v_gone and p.id in (d.buyer_id, d.seller_id)) then
      raise exception 'FAIL %: сделки в сводке не совпали со своими', p.name; end if;
    -- чужого в ответе нет ни у кого, даже у модератора и владельца
    if exists (select 1 from jsonb_array_elements(s->'offers') e join public.offers o on o.id = (e->>'id')::uuid join public.requests r on r.id = o.request_id
                where o.seller_id <> p.id and r.buyer_id <> p.id) then raise exception 'FAIL %: в сводке чужое предложение', p.name; end if;
    if p.name = 'adm' and (not v_admin or cardinality(want) >= n_total or cardinality(want) = 0) then raise exception 'FAIL модератор: % из %', cardinality(want), n_total; end if;
    if p.name in ('lone', 'gone') and jsonb_array_length(s->'offers') + jsonb_array_length(s->'images') + jsonb_array_length(s->'deals') <> 0 then
      raise exception 'FAIL %: в сводке что-то есть', p.name; end if;
  end loop;

  -- Случаи, ради которых правило доступа существует, в данных есть и срабатывают:
  -- покупатель не видит задержанное предложение к своему желанию; продавец своё видит;
  -- покупатель живой сделки задержанное видит, отменённой — нет; модератор видит задержанное к своему желанию.
  select count(*) into n_held from public.offers o join public.requests r on r.id = o.request_id join t550.people b on b.id = r.buyer_id
   where b.name ~ '^b' and exists (select 1 from gimmi_v151_safety.queue q where q.offer_id = o.id and q.status <> 'approved')
     and not exists (select 1 from public.deals d where d.offer_id = o.id and d.status <> 'cancelled');
  if n_held < 3
     or not exists (select 1 from public.deals d join gimmi_v151_safety.queue q on q.offer_id = d.offer_id and q.status <> 'approved' where d.status = 'cancelled')
     or not exists (select 1 from public.deals d join gimmi_v151_safety.queue q on q.offer_id = d.offer_id and q.status <> 'approved' where d.status <> 'cancelled')
     or not exists (select 1 from public.offers o join public.requests r on r.id = o.request_id join t550.people a on a.id = r.buyer_id and a.name = 'adm'
                     join gimmi_v151_safety.queue q on q.offer_id = o.id and q.status <> 'approved')
     or not exists (select 1 from public.offers o join public.requests r on r.id = o.request_id where o.seller_id = r.buyer_id) then
    raise exception 'FAIL в данных проверки нет нужных случаев (задержано у покупателей: %)', n_held; end if;
  raise notice 'ok  п. 550: состав сводки у каждого совпал с правилами доступа (всего предложений %, задержанных у покупателей %); чужого нет даже у модератора', n_total, n_held;
end $$;

/* 4. Гостю функции закрыты, как и были; вошедший без номера человека ничего не получает. */
do $$
declare ok integer := 0; s jsonb;
begin
  if has_function_privilege('anon', 'public.gimmi_account_snapshot()', 'execute') or has_function_privilege('anon', 'public.gimi_states_v121()', 'execute')
     or has_function_privilege('anon', 'public.gimmi_offer_threads_v158()', 'execute')
     or (select prosecdef from pg_proc where oid = 'public.gimmi_account_snapshot()'::regprocedure) then
    raise exception 'FAIL права функций изменились'; end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin perform public.gimmi_account_snapshot(); exception when insufficient_privilege then ok := ok + 1; end;
  begin perform public.gimi_states_v121(); exception when insufficient_privilege then ok := ok + 1; end;
  begin perform * from public.gimmi_offer_threads_v158(); exception when insufficient_privilege then ok := ok + 1; end;
  reset role;
  if ok <> 3 then raise exception 'FAIL гость смог вызвать функции: отказов % из 3', ok; end if;
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  set local role authenticated;
  s := public.gimmi_account_snapshot();
  if s is not null or (select count(*) from public.gimmi_offer_threads_v158()) <> 0 then raise exception 'FAIL без номера человека что-то вернулось'; end if;
  begin
    perform public.gimi_states_v121();
    raise exception 'FAIL статусы без входа';
  exception when insufficient_privilege then
    if sqlerrm <> 'Нужен вход в аккаунт' then raise exception 'FAIL текст отказа: %', sqlerrm; end if;
  end;
  reset role;
  raise notice 'ok  п. 550: гостю три функции закрыты; без входа — пусто или «Нужен вход в аккаунт»';
end $$;

/* 5. Полного перебора больше нет: на 20 тыс. чужих предложений (5 тыс. желаний, по 4 на каждое) база читает только свои — по указателям.
      Планировщику запрещён полный перебор там, где есть другой путь (enable_seqscan = off): у новых функций путь
      по указателю есть — счётчик проходов таблицы целиком (seq_scan) не растёт; у прежней сводки пути нет — растёт.
      (Без запрета выбор зависит от размера таблиц; замер на 115 тыс. предложений — в отчёте к пункту.) */
set session_replication_role = replica;
insert into auth.users (id, email, created_at) select md5('t550-f' || i)::uuid, 't550-f' || i || '@example.test', now() - interval '80 days' from generate_series(1, 300) i;
insert into public.requests (id, buyer_id, title, description, category, city, budget, status, created_at, expires_at)
select md5('t550-fr' || i)::uuid, md5('t550-f' || (1 + i % 100))::uuid, 'Чужое желание ' || i, 'Проверка 550', 'Проверка 550 фон', 'Екатеринбург', 2000, 'open', now() - make_interval(days => 20, mins => i), now() + interval '30 days'
  from generate_series(1, 5000) i;
insert into public.offers (request_id, seller_id, price, description, created_at)
select md5('t550-fr' || r)::uuid, md5('t550-f' || (101 + (r * 7 + s * 41) % 200))::uuid, 1500, 'Чужое предложение', now() - make_interval(days => 10, mins => r * 4 + s)
  from generate_series(1, 5000) r cross join generate_series(1, 4) s;
insert into public.offer_images (offer_id, path, created_at)
select o.id, o.seller_id || '/' || o.id || '/1.jpg', o.created_at from public.offers o where o.description = 'Чужое предложение' and md5(o.id::text) < '4';
set session_replication_role = origin;
analyze public.offers; analyze public.offer_images; analyze public.requests;

do $$
declare p record; o0 bigint; i0 bigint; o1 bigint; i1 bigint; o2 bigint; n integer;
begin
  select count(*) into n from public.offers;
  if n < 20000 then raise exception 'FAIL фон не создан: %', n; end if;
  set local enable_seqscan = off;
  for p in select * from t550.people where name in ('b4', 's5', 'adm', 'mix', 'own', 'lone') order by name loop
    perform set_config('request.jwt.claims', json_build_object('sub', p.id, 'role', 'authenticated')::text, true);
    set local role authenticated;
    o0 := pg_stat_get_xact_numscans('public.offers'::regclass); i0 := pg_stat_get_xact_numscans('public.offer_images'::regclass);
    perform public.gimmi_account_snapshot();
    perform public.gimi_states_v121();
    perform * from public.gimmi_offer_threads_v158();
    o1 := pg_stat_get_xact_numscans('public.offers'::regclass); i1 := pg_stat_get_xact_numscans('public.offer_images'::regclass);
    perform t550.snapshot_old();
    o2 := pg_stat_get_xact_numscans('public.offers'::regclass);
    reset role;
    if o1 <> o0 or i1 <> i0 then
      raise exception 'FAIL %: полный перебор — предложений % раз, фото % раз', p.name, o1 - o0, i1 - i0; end if;
    if o2 = o1 then raise exception 'FAIL мера не работает: прежняя сводка тоже без перебора'; end if;
  end loop;
  set local enable_seqscan = on;
  raise notice 'ok  п. 550: на % предложениях сводка, статусы и переписки не перебирают таблицы предложений и фото целиком', n;
end $$;

rollback;
