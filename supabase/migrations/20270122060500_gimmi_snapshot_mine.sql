-- ГИММИ · новый аудит, п. 550: при входе читать из базы только свои предложения, а не все на сайте.
--
-- Сводка аккаунта (gimmi_account_snapshot) запрашивается при входе и после каждого действия. В ней не было сказано,
-- что нужны только свои предложения: база перебирала предложения всех людей, каждое проверяла правилами доступа
-- («не задержано ли модерацией», «моё ли желание») и лишь потом отбрасывала чужие. На 115 тыс. предложений — 2,4–3 с
-- на каждого вошедшего, даже с одним желанием.
--
-- Выбор владельца — «Точное условие в запросе»: предложения — «я продавец или желание моё», фото — только к ним,
-- сделки — «я покупатель или продавец». То же в статусах сделок (gimi_states_v121) и списке переписок
-- (gimmi_offer_threads_v158). Правила доступа (RLS) НЕ меняются и остаются второй проверкой; новых таблиц и
-- указателей нет. Состав и порядок ответа прежние — сверка в supabase/tests/snapshot_mine_test.sql.

-- 1. Сводка аккаунта. Права вызвавшего, как и было: правила доступа продолжают действовать.
CREATE OR REPLACE FUNCTION public.gimmi_account_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c_limit constant integer := 1000;
  v_uid uuid := (select auth.uid());
  v_offers jsonb; v_images jsonb; v_deals jsonb; v_matching jsonb; v_linked jsonb; v_states jsonb; v_own jsonb;
  v_mine uuid[]; v_ids uuid[];
begin
  if v_uid is null then return null; end if;

  -- Новый аудит, п. 550: прямо говорим базе, что нужно, — предложения «я продавец или желание моё», фото только
  -- к ним, сделки «я покупатель или продавец». Раньше условия не было: база перебирала предложения всех людей и
  -- каждое проверяла правилами доступа. Правила доступа не тронуты и остаются второй проверкой (функция
  -- выполняется с правами вызвавшего), поэтому состав ответа тот же.
  select coalesce(array_agg(r.id), '{}'::uuid[]) into v_mine from public.requests r where r.buyer_id = v_uid;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]'::jsonb), coalesce(array_agg(x.id), '{}'::uuid[])
    into v_offers, v_ids
  from (select o.id, o.request_id, o.seller_id, o.price, o.description, o.created_at, o.valid_until
        from public.offers o
        where o.seller_id = v_uid or o.request_id = any (v_mine)
        order by o.created_at desc, o.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at, x.id), '[]'::jsonb) into v_images
  from (select i.id, i.offer_id, i.path, i.created_at
        from public.offer_images i
        where i.offer_id = any (v_ids)
        order by i.created_at, i.id limit c_limit) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.selected_at desc, x.id), '[]'::jsonb) into v_deals
  from (select d.id, d.request_id, d.offer_id, d.buyer_id, d.seller_id, d.status, d.selected_at, d.completed_at, d.quantity, d.offer_price, d.offer_description
        from public.deals d
        where d.buyer_id = v_uid or d.seller_id = v_uid
        order by d.selected_at desc, d.id limit c_limit) x;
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
    v_states := public.gimi_states_v121();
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

-- 2. Статусы сделок и предложений.
CREATE OR REPLACE FUNCTION public.gimi_states_v121()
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
      where (d.buyer_id = a or d.seller_id = a)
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
      from (
        -- Новый аудит, п. 550: сначала свои предложения — по указателям («я продавец» и «желание моё»),
        -- а не соединение всех предложений со всеми желаниями.
        select o1.id, o1.request_id, o1.seller_id, o1.created_at from public.offers o1 where o1.seller_id = a
        union all
        select o2.id, o2.request_id, o2.seller_id, o2.created_at
          from public.requests q2 join public.offers o2 on o2.request_id = q2.id
         where q2.buyer_id = a and o2.seller_id is distinct from a
      ) o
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

-- 3. Список переписок.
CREATE OR REPLACE FUNCTION public.gimmi_offer_threads_v158()
 RETURNS TABLE(offer_id uuid, other_id uuid, other_name text, my_role text, last_body text, last_at timestamp with time zone, last_mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with me as (select auth.uid() as id),
  -- Новый аудит, п. 550: свои переписки — по указателям («я продавец» и «желание моё»), без перебора всех предложений.
  mine as (
    select o.id as offer_id, r.buyer_id as other_id, 'seller'::text as my_role
    from public.offers o
    join public.requests r on r.id = o.request_id
    where o.seller_id = (select me.id from me)
    union all
    select o.id, o.seller_id, 'buyer'::text
    from public.requests r
    join public.offers o on o.request_id = r.id
    where r.buyer_id = (select me.id from me) and o.seller_id is distinct from (select me.id from me)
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
