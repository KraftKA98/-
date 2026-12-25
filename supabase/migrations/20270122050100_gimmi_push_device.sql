-- Новый аудит, п. 522: уведомления на устройство отвязываются при выходе, а следующий человек на этом же устройстве
-- включает их без отказа «Подписка принадлежит другому аккаунту».
--
-- 1. public.gimi_push_v67, действие subscribe: если адрес устройства числится за другим аккаунтом, а ключи подписки
--    (p256dh и auth) совпали с записанными, — это тот же браузер, просто вошёл другой человек: запись переходит к нему.
--    Ключи знает только сам браузер, поэтому по одному адресу чужую подписку по-прежнему не перехватить (AUDIT-116):
--    при несовпадении ключей — прежний отказ с прежним текстом.
-- 2. public.gimmi_push_device(адрес, ключ auth, новая подписка) — для страницы после выхода и для служебного сценария
--    сайта, у которых нет входа. Доказательство — ключ auth этой подписки. Без новой подписки — запись удаляется
--    (выход из аккаунта, в том числе когда сессию отозвали), с новой — адрес меняется (браузер сменил адрес, п. 530).
--    Функция доступна гостю: строка в docs/guest-functions.md и в anon_rights_v164_test.sql. Ничего не возвращает,
--    кроме «да/нет», отказов не бросает.
-- Уже выложенный сайт: вызывает только gimi_push_v67 с прежними параметрами; его опрос раз в 5 секунд после входа
-- второго человека теперь не отклоняется, а перепривязывает устройство с первого раза.
-- Откат: supabase/rollback/20270122050100_gimmi_push_device_rollback.sql

create or replace function public.gimi_push_v67(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := p_data->>'endpoint';
  v_last timestamptz;
begin
  if v_uid is null then raise exception 'Login required' using errcode = '42501'; end if;
  if p_action = 'subscribe' then
    if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
       or coalesce(p_data->>'p256dh', '') = '' or coalesce(p_data->>'auth', '') = '' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    -- ГИММИ 158 (AUDIT-116): только адреса push-сервисов браузеров; чужую подписку перехватить нельзя.
    if substring(v_endpoint from '^https://([^/:?#]+)') !~ '^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|android\.googleapis\.com)$' then
      raise exception 'Invalid subscription' using errcode = '22023';
    end if;
    -- Новый аудит, п. 522: те же ключи — тот же браузер, вошёл другой человек: запись переходит к нему (ниже, в upsert).
    if exists (select 1 from gimi_private.push_subscriptions_v67 s where s.endpoint = v_endpoint and s.user_id <> v_uid
               and (s.p256dh is distinct from p_data->>'p256dh' or s.auth is distinct from p_data->>'auth')) then
      raise exception 'Подписка этого устройства принадлежит другому аккаунту. Выйди из него на этом устройстве и включи уведомления снова' using errcode = '42501';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set
      created_at = case when gimi_private.push_subscriptions_v67.user_id = excluded.user_id then gimi_private.push_subscriptions_v67.created_at else now() end,
      last_test_at = case when gimi_private.push_subscriptions_v67.user_id = excluded.user_id then gimi_private.push_subscriptions_v67.last_test_at end,
      user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
    return jsonb_build_object('subscribed', true);
  elsif p_action = 'unsubscribe' then
    delete from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint;
    return jsonb_build_object('subscribed', false);
  elsif p_action = 'status' then
    return jsonb_build_object(
      'devices', (select count(*) from gimi_private.push_subscriptions_v67 where user_id = v_uid),
      'this_device', exists(select 1 from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint = v_endpoint));
  elsif p_action = 'test' then
    select max(last_test_at) into v_last from gimi_private.push_subscriptions_v67 where user_id = v_uid;
    if v_last is not null and v_last > now() - interval '20 seconds' then
      raise exception 'Too many test notifications' using errcode = '54000';
    end if;
    update gimi_private.push_subscriptions_v67 set last_test_at = now() where user_id = v_uid;
    if not found then raise exception 'No devices' using errcode = 'P0002'; end if;
    perform gimi_private.push_dispatch_v67(v_uid, 'ГИММИ', 'Уведомления работают. Так придёт новое предложение продавца.', 'test');
    return jsonb_build_object('sent', true);
  end if;
  raise exception 'Unknown action' using errcode = '22023';
end $function$;
revoke all on function public.gimi_push_v67(text, jsonb) from public, anon;
grant execute on function public.gimi_push_v67(text, jsonb) to authenticated;

create function public.gimmi_push_device(p_endpoint text, p_proof text, p_new jsonb default null)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare
  v_endpoint text := p_new->>'endpoint';
begin
  if p_endpoint is null or p_proof is null or char_length(p_endpoint) > 2000 or char_length(p_proof) > 100 then return false; end if;
  if p_new is null then
    delete from gimi_private.push_subscriptions_v67 where endpoint = p_endpoint and auth = p_proof;
    return found;
  end if;
  -- Новый адрес — по тем же правилам, что и при включении уведомлений.
  if v_endpoint is null or char_length(v_endpoint) not between 20 and 2000 or v_endpoint !~ '^https://\S+$'
     or char_length(coalesce(p_new->>'p256dh', '')) not between 20 and 300 or char_length(coalesce(p_new->>'auth', '')) not between 8 and 100
     or substring(v_endpoint from '^https://([^/:?#]+)') !~ '^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|android\.googleapis\.com)$' then
    return false;
  end if;
  if exists (select 1 from gimi_private.push_subscriptions_v67 where endpoint = v_endpoint) then
    -- Новый адрес уже записан (страница успела раньше): прежняя запись больше не нужна.
    delete from gimi_private.push_subscriptions_v67 where endpoint = p_endpoint and auth = p_proof and endpoint <> v_endpoint;
    return found;
  end if;
  update gimi_private.push_subscriptions_v67 set endpoint = v_endpoint, p256dh = p_new->>'p256dh', auth = p_new->>'auth'
   where endpoint = p_endpoint and auth = p_proof;
  return found;
end $function$;
revoke all on function public.gimmi_push_device(text, text, jsonb) from public;
grant execute on function public.gimmi_push_device(text, text, jsonb) to anon, authenticated;
comment on function public.gimmi_push_device(text, text, jsonb) is
  'Уведомления на устройство без входа: по адресу и ключу auth подписки удалить запись (выход) или сменить адрес (браузер обновил подписку)';
