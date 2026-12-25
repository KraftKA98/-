-- Откат 20270122050100_gimmi_push_device: убрать гостевую функцию и вернуть прежний отказ при чужом адресе подписки.
drop function if exists public.gimmi_push_device(text, text, jsonb);

CREATE OR REPLACE FUNCTION public.gimi_push_v67(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if exists (select 1 from gimi_private.push_subscriptions_v67 s where s.endpoint = v_endpoint and s.user_id <> v_uid) then
      raise exception 'Подписка этого устройства принадлежит другому аккаунту. Выйди из него на этом устройстве и включи уведомления снова' using errcode = '42501';
    end if;
    delete from gimi_private.push_subscriptions_v67 where id in (
      select id from gimi_private.push_subscriptions_v67 where user_id = v_uid and endpoint <> v_endpoint
      order by created_at desc offset 9);
    insert into gimi_private.push_subscriptions_v67 (user_id, endpoint, p256dh, auth, user_agent)
    values (v_uid, v_endpoint, p_data->>'p256dh', p_data->>'auth', left(coalesce(p_data->>'user_agent', ''), 300))
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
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
end $function$

;
revoke all on function public.gimi_push_v67(text, jsonb) from public, anon;
grant execute on function public.gimi_push_v67(text, jsonb) to authenticated;
