-- ГИММИ 164.3.66 (аудит, п. 114): «снимок аккаунта» — всё, что сайт перечитывает после каждого действия вошедшего, одним ответом.
-- Раньше общее обновление (refreshAll) шло пятью последовательными заходами: профиль → роли, предложения, фото, сделки,
-- отзывы → уведомления, счётчик, свои желания, подписки → подходящие желания → недостающие желания, и ещё статусы сделок
-- и время сервера: 14–16 запросов. Теперь — один вызов; лента желаний по-прежнему читается отдельно.
-- Права: SECURITY INVOKER — намеренно, а не SECURITY DEFINER. Все таблицы читаются от имени вызывающего, под теми же политиками
-- RLS и с теми же столбцами, что и прежние отдельные запросы; функция не даёт ничего, чего человек не получил бы сам.
-- Ограничения те же, что у клиента: отзывы — 500, уведомления — 51 (50 + признак «есть ещё»), свои желания — 40 и точное число,
-- подходящие — 100. Списки предложений, фото и сделок клиент читает частями по 1000: если в какой-то из них строк 1000 и больше,
-- возвращается {"big": true}, и сайт читает их прежним способом, частями.
-- Только чтение; данных не меняет. Откат: supabase/rollback/20270111600000_gimmi_account_snapshot_v164_rollback.sql
create or replace function public.gimmi_account_snapshot()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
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
               r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity
        from public.requests r where r.buyer_id = v_uid
        order by r.created_at desc, r.id desc limit 40) x;

  -- Желания, на которые ссылаются предложения, сделки и подборка: своих нет в первой странице ленты. Не больше 400 строк —
  -- недостающие сайт дочитает прежним запросом.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_linked
  from (
    select r.id, r.buyer_id, r.title, r.description, r.category, r.city, r.budget, r.status, r.created_at, r.is_hidden,
           r.image_paths, r.revision, r.valid_for_days, r.expires_at, r.last_confirmed_at, r.expired_at, r.quantity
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
                      from public.seller_reviews s order by s.created_at desc limit 500) x),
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

revoke all on function public.gimmi_account_snapshot() from public, anon;
grant execute on function public.gimmi_account_snapshot() to authenticated;
comment on function public.gimmi_account_snapshot() is
  'ГИММИ 164 (п. 114): данные вошедшего для общего обновления сайта одним ответом. SECURITY INVOKER: те же RLS и столбцы, что у отдельных запросов. Только чтение.';

-- Списки id для подписок «живых» обновлений (live-v151.js): свои желания, предложения (свои и на свои желания) и личные чаты —
-- до 500, новые сверху. Раньше — четыре отдельных запроса в два захода при каждом входе. Те же RLS: SECURITY INVOKER.
create or replace function public.gimmi_live_scope()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with own as (
    select r.id, r.created_at from public.requests r where r.buyer_id = (select auth.uid())
    order by r.created_at desc limit 500
  ), near as (
    select o.id, o.created_at from public.offers o
    where o.seller_id = (select auth.uid())
       or o.request_id in (select w.id from own w order by w.created_at desc limit 200)
    order by o.created_at desc limit 500
  ), chats as (
    select c.id, c.last_message_at from public.hochu_direct_chats_v237 c order by c.last_message_at desc nulls last limit 500
  )
  select case when (select auth.uid()) is null then null else jsonb_build_object(
    'req', (select coalesce(jsonb_agg(w.id order by w.created_at desc), '[]'::jsonb) from own w),
    'offer', (select coalesce(jsonb_agg(n.id order by n.created_at desc), '[]'::jsonb) from near n),
    'chat', (select coalesce(jsonb_agg(c.id order by c.last_message_at desc nulls last), '[]'::jsonb) from chats c)) end;
$function$;

revoke all on function public.gimmi_live_scope() from public, anon;
grant execute on function public.gimmi_live_scope() to authenticated;
comment on function public.gimmi_live_scope() is
  'ГИММИ 164 (п. 114): id своих желаний, предложений и личных чатов для подписок Realtime. SECURITY INVOKER, только чтение.';
