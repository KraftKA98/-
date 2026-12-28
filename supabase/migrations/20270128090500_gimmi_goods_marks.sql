-- ГИММИ: аудит 116, п. 707 — запрещённые товары в вопросах, ответах, записях сообщества и на витрине.
-- Было: вопросы, ответы и комментарии проверялись только на мошенничество, записи сообщества и описание витрины — ни на что.
-- Стало (Соглашение, п. 8.9 и 9.3 — тексты документов не меняются):
--  1) вопрос, ответ и комментарий публикуются, как раньше, но совпадение с правилами о запрещённых товарах видит модератор
--     («Безопасность» → «Чаты»); явное — высокий риск, спорное — средний;
--  2) запись сообщества и описание витрины с явно запрещённым отклоняются с причиной, как профиль и желание (23514);
--     нетронутый старый текст не мешает менять остальное;
--  3) один раз: отметки на уже опубликованное. Ничего не удаляется и не скрывается, людям ничего не приходит.

-- Совпадения с правилами о товарах для отметки модератору. Контакты и «без пользы» — не про запрещённое, их здесь нет.
set local lock_timeout = '2s';
create or replace function gimmi_v151_safety.goods(p_text text)
returns table(code text, severity text, fragment text) language sql stable set search_path = '' as $function$
  select s.code, case when s.severity = 'block' then 'high' else 'medium' end, s.fragment
    from gimmi_v151_safety.scan(p_text, 'listing') s where s.code not in ('listing_contact', 'review_no_value')
$function$;
revoke all on function gimmi_v151_safety.goods(text) from public, anon, authenticated;

alter table gimmi_v151_safety.chat_events drop constraint if exists chat_events_source_check;
alter table gimmi_v151_safety.chat_events add constraint chat_events_source_check
  check (source in ('offer', 'direct', 'question', 'answer', 'comment', 'post', 'storefront'));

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
      from (
        select c.code, c.severity, c.fragment from gimmi_v151_safety.scan(v_body, 'chat') c
        union all
        -- Аудит 116, п. 707: открытые вопросы, ответы и комментарии — ещё и по правилам о запрещённых товарах.
        -- Текст публикуется (Соглашение, п. 8.9), модератор видит отметку.
        select g.code, g.severity, g.fragment from gimmi_v151_safety.goods(v_body) g where v_source in ('question', 'answer', 'comment')
      ) h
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

-- Витрину кабинет сохраняет целиком (insert … on conflict): сверяем с записанным текстом, иначе старое описание
-- не дало бы даже выключить витрину.
create or replace function gimmi_v151_safety.storefront_guard()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare h record;
begin
  if exists (select 1 from hochu_social_private.storefronts s where s.shop_id = new.shop_id and s.about = new.about) then return new; end if;
  select s.code, s.message, s.section into h from gimmi_v151_safety.scan(new.about, 'listing') s where s.severity = 'block' limit 1;
  if found then
    raise exception using errcode = '23514', message = gimmi_v151_safety.reject_text(h.message, h.section), hint = 'safety_v151:' || h.code;
  end if;
  return new;
end $function$;
revoke all on function gimmi_v151_safety.storefront_guard() from public, anon, authenticated;

drop trigger if exists a0_gimmi_text on hochu_social_private.posts;
create trigger a0_gimmi_text before insert or update of body on hochu_social_private.posts
  for each row execute function gimmi_v151_safety.text_guard('body');
drop trigger if exists a0_gimmi_text on hochu_social_private.storefronts;
create trigger a0_gimmi_text before insert or update of about on hochu_social_private.storefronts
  for each row execute function gimmi_v151_safety.storefront_guard();

-- Уже опубликованное: только отметки. Одна ошибка не останавливает выпуск.
do $do$
begin
  insert into gimmi_v151_safety.chat_events (source, message_id, thread_id, sender_id, recipient_id, rule_code, level, fragment)
  select t.source, t.id, t.thread, t.sender, nullif(t.recipient, t.sender), g.code, g.severity, g.fragment
    from (
      select 'question' as source, q.id, q.request_id as thread, q.author_id as sender, r.buyer_id as recipient, q.body
        from hochu_questions_private.questions q join public.requests r on r.id = q.request_id where not q.is_hidden
      union all
      select 'answer', q.id, q.request_id, q.answered_by, q.author_id, q.answer
        from hochu_questions_private.questions q where not q.is_hidden and q.answer is not null and q.answered_by is not null
      union all
      select 'comment', c.id, c.target_id, c.author_id, null, c.body from hochu_social_private.comments c where not c.hidden
      union all
      select 'post', p.id, p.id, p.author_id, null, p.body from hochu_social_private.posts p where not p.hidden
      union all
      select 'storefront', s.shop_id, s.shop_id, h.owner_id, null, s.about
        from hochu_social_private.storefronts s join hochu_growth_private.shops h on h.id = s.shop_id
    ) t cross join lateral gimmi_v151_safety.goods(t.body) g
  on conflict (source, message_id, rule_code) do nothing;
exception when others then
  raise warning 'gimmi goods marks: %', sqlerrm;
end $do$;
