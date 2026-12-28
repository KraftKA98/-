-- Новый аудит, п. 719: «Написать всем покупателям» получает номер отправки. Сервер всё разослал, а ответ потерялся — человек
-- нажимал ещё раз, и каждый покупатель получал сообщение дважды, а две из трёх рассылок в сутки были истрачены.
-- Повтор с тем же номером возвращает прежний итог и никому не пишет (готовый механизм gimmi_once, п. 525).
-- Уже выложенный сайт номера не присылает: у параметра есть значение по умолчанию, всё работает по-прежнему.
set local lock_timeout = '2s';

drop function public.gimmi_crowd_tell_buyers(uuid, text);
CREATE OR REPLACE FUNCTION public.gimmi_crowd_tell_buyers(p_campaign_id uuid, p_body text, p_client_key uuid default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid(); v_body text := btrim(coalesce(p_body, ''));
  d public.hochu_crowd_deals_v210; b record; v_chat uuid; v_sent integer := 0; v jsonb;
begin
  if v_uid is null or not public.hochu_account_active_v10() then raise exception 'Требуется активный аккаунт' using errcode = '42501'; end if;
  -- повтор с тем же номером: сообщения уже ушли, отдаём прежний итог
  v := gimmi_once.find('crowd_tell:' || p_campaign_id, p_client_key);
  if v is not null then return v->'r'; end if;
  select * into d from public.hochu_crowd_deals_v210 where campaign_id = p_campaign_id and status = 'completed' order by created_at desc limit 1 for update;
  if not found or d.seller_id <> v_uid then
    raise exception 'Написать всем может продавец состоявшейся покупки' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'Длина сообщения: от 1 до 2000 символов' using errcode = '22023'; end if;
  if (select count(*) from gimmi_crowd.broadcasts x where x.deal_id = d.id and x.created_at > clock_timestamp() - interval '24 hours') >= 3 then
    raise exception 'Написать всем можно три раза в сутки. Дальше — каждому в его чате' using errcode = '55000';
  end if;
  for b in select k.buyer_id from public.hochu_crowd_confirmations_v210 k
            where k.deal_id = d.id and k.decision = 'confirmed' and not hochu_workspace_private.blocked(v_uid, k.buyer_id)
              and not exists (select 1 from public.hochu_suspensions s where s.user_id = k.buyer_id)
              and exists (select 1 from public.profiles p where p.id = k.buyer_id)
            order by k.responded_at limit 100 loop
    select ch.id into v_chat from public.hochu_direct_chats_v237 ch where ch.user_low = least(v_uid, b.buyer_id) and ch.user_high = greatest(v_uid, b.buyer_id);
    if v_chat is null then
      insert into public.hochu_direct_chats_v237 (user_low, user_high, opened_by) values (least(v_uid, b.buyer_id), greatest(v_uid, b.buyer_id), v_uid)
      on conflict (user_low, user_high) do update set user_low = excluded.user_low returning id into v_chat;
    end if;
    insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (v_chat, v_uid, v_body);
    update public.hochu_direct_chats_v237 set last_message_at = now() where id = v_chat;
    v_sent := v_sent + 1;
  end loop;
  insert into gimmi_crowd.broadcasts (deal_id, sent) values (d.id, v_sent);
  v := jsonb_build_object('sent', v_sent);
  perform gimmi_once.keep('crowd_tell:' || p_campaign_id, p_client_key, v);
  return v;
end $function$;

revoke all on function public.gimmi_crowd_tell_buyers(uuid, text, uuid) from public, anon;
grant execute on function public.gimmi_crowd_tell_buyers(uuid, text, uuid) to authenticated;
