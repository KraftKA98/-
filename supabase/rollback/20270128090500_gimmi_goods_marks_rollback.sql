-- Откат 20270128090500_gimmi_goods_marks. Отметки модератору сохраняются, поэтому перечень мест (source) остаётся широким.

drop trigger if exists a0_gimmi_text on hochu_social_private.posts;
drop trigger if exists a0_gimmi_text on hochu_social_private.storefronts;

CREATE OR REPLACE FUNCTION gimmi_v151_safety.on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source text; v_body text; v_thread uuid; v_sender uuid; v_recipient uuid; v_a uuid; v_b uuid;
  v_high int; v_rules text[];
begin
  begin
    if tg_table_name = 'messages' then
      v_source := 'offer'; v_body := new.body; v_thread := new.offer_id; v_sender := new.sender_id;
      select o.seller_id, r.buyer_id into v_a, v_b from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      v_recipient := case when v_sender = v_a then v_b else v_a end;
    elsif tg_table_name = 'hochu_direct_messages_v237' then
      v_source := 'direct'; v_body := new.body; v_thread := new.chat_id; v_sender := new.sender_id;
      select c.user_low, c.user_high into v_a, v_b from public.hochu_direct_chats_v237 c where c.id = new.chat_id;
      v_recipient := case when v_sender = v_a then v_b else v_a end;
    elsif tg_table_name = 'questions' then
      if tg_op = 'INSERT' then
        v_source := 'question'; v_body := new.body; v_sender := new.author_id;
        select r.buyer_id into v_recipient from public.requests r where r.id = new.request_id;
      else
        if new.answer is null or new.answer is not distinct from old.answer or new.answered_by is null then return null; end if;
        v_source := 'answer'; v_body := new.answer; v_sender := new.answered_by; v_recipient := new.author_id;
      end if;
      v_thread := new.request_id;
    elsif tg_table_name = 'comments' then
      v_source := 'comment'; v_body := new.body; v_thread := new.target_id; v_sender := new.author_id;
    else
      return null;
    end if;
    if v_sender is null or coalesce(v_body, '') = '' then return null; end if;

    insert into gimmi_v151_safety.chat_events(source, message_id, thread_id, sender_id, recipient_id, rule_code, level, fragment)
    select v_source, new.id, v_thread, v_sender, nullif(v_recipient, v_sender), h.code, h.severity, h.fragment
      from gimmi_v151_safety.scan(v_body, 'chat') h
    on conflict (source, message_id, rule_code) do nothing;

    -- Повторяющиеся высокорисковые сообщения одного отправителя → «требует проверки» (решает человек).
    if found then
      select count(distinct e.message_id), array_agg(distinct e.rule_code) into v_high, v_rules
        from gimmi_v151_safety.chat_events e
       where e.sender_id = v_sender and e.level = 'high' and e.created_at > now() - interval '7 days'
         and e.status <> 'false_positive' and not e.recipient_ok;
      if v_high >= 3 then
        insert into gimmi_v151_safety.queue(kind, user_id, rules, hits)
        values ('sender', v_sender, v_rules, jsonb_build_object('messages', v_high, 'days', 7))
        on conflict (user_id) where kind = 'sender' and status in ('pending', 'appealed')
        do update set rules = excluded.rules, hits = excluded.hits, updated_at = now();
      end if;
    end if;
  exception when others then
    -- Проверка безопасности не должна мешать переписке.
    raise warning 'gimmi safety v151: %', sqlerrm;
  end;
  return null;
end $function$;

drop function if exists gimmi_v151_safety.goods(text);
drop function if exists gimmi_v151_safety.storefront_guard();
