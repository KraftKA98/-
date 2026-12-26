-- Откат 20270125050300_gimmi_report_review.sql (новый аудит, п. 419): жалоба снова подаётся без снимка материала,
-- экран «Разбор жалоб» остаётся без своей функции (общий список жалоб работает как раньше).
-- Снимки материалов — служебные копии того, что и так лежит в желаниях и предложениях: удаляются вместе с таблицей.
drop function public.gimmi_report_review(uuid, uuid[]);

CREATE OR REPLACE FUNCTION public.hochu_validate_report_v10()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  owner_id uuid;
  v_a uuid; v_b uuid;           -- участники переписки
  v_chat uuid;                  -- предложение или личный чат
  v_text text;
begin
  new.created_at := now();
  new.reported_user_id := null;
  new.evidence := null;
  if (select count(*) from public.hochu_reports
      where reporter_id = new.reporter_id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Лимит жалоб: не более 10 за сутки';
  end if;

  if new.target_type = 'request' then
    select buyer_id into owner_id from public.requests where id = new.target_id;
  elsif new.target_type = 'seller' then
    select id into owner_id from public.profiles where id = new.target_id;
  elsif new.target_type in ('offer', 'message') then
    if new.target_type = 'message' then
      select m.offer_id, m.sender_id, pg_catalog.left(m.body, 2000) into v_chat, owner_id, v_text
        from public.messages m where m.id = new.target_id;
      if v_chat is null then raise exception 'Объект жалобы не найден'; end if;
    else
      v_chat := new.target_id;
    end if;
    select o.seller_id, r.buyer_id into v_a, v_b
      from public.offers o join public.requests r on r.id = o.request_id where o.id = v_chat;
    if v_a is null then raise exception 'Объект жалобы не найден'; end if;
    if new.reporter_id is distinct from v_a and new.reporter_id is distinct from v_b then
      raise exception 'Пожаловаться можно только на свою переписку' using errcode = '42501';
    end if;
    if new.target_type = 'offer' then
      owner_id := case when new.reporter_id = v_a then v_b else v_a end;
      select pg_catalog.left(pg_catalog.string_agg(x.body, E'\n— ' order by x.created_at), 2000) into v_text
        from (select m.body, m.created_at from public.messages m
              where m.offer_id = v_chat and m.sender_id = owner_id
              order by m.created_at desc limit 5) x;
    end if;
  elsif new.target_type in ('direct', 'direct_message') then
    if new.target_type = 'direct_message' then
      select m.chat_id, m.sender_id, pg_catalog.left(m.body, 2000) into v_chat, owner_id, v_text
        from public.hochu_direct_messages_v237 m where m.id = new.target_id;
      if v_chat is null then raise exception 'Объект жалобы не найден'; end if;
    else
      v_chat := new.target_id;
    end if;
    select c.user_low, c.user_high into v_a, v_b from public.hochu_direct_chats_v237 c where c.id = v_chat;
    if v_a is null then raise exception 'Объект жалобы не найден'; end if;
    if new.reporter_id is distinct from v_a and new.reporter_id is distinct from v_b then
      raise exception 'Пожаловаться можно только на свою переписку' using errcode = '42501';
    end if;
    if new.target_type = 'direct' then
      owner_id := case when new.reporter_id = v_a then v_b else v_a end;
      select pg_catalog.left(pg_catalog.string_agg(x.body, E'\n— ' order by x.created_at), 2000) into v_text
        from (select m.body, m.created_at from public.hochu_direct_messages_v237 m
              where m.chat_id = v_chat and m.sender_id = owner_id
              order by m.created_at desc limit 5) x;
    end if;
  end if;

  -- v164:begin (жалобы на встречу, совместную покупку, отзыв)
  if new.target_type = 'meet' then
    select m.author_id, pg_catalog.left(m.title || E'\n' || m.description, 2000) into owner_id, v_text
      from gimi_meet_private.meets m where m.id = new.target_id;
  elsif new.target_type = 'crowd' then
    select c.creator_id, pg_catalog.left(c.title || E'\n' || c.description, 2000) into owner_id, v_text
      from public.hochu_crowd_campaigns_v200 c where c.id = new.target_id;
  elsif new.target_type = 'review' then
    select s.buyer_id, pg_catalog.left(s.comment, 2000) into owner_id, v_text
      from public.seller_reviews s where s.id = new.target_id;
  end if;
  -- v164:end
  if owner_id is null then raise exception 'Объект жалобы не найден'; end if;
  if owner_id = new.reporter_id then raise exception 'Нельзя жаловаться на себя'; end if;
  new.reported_user_id := owner_id;
  new.evidence := v_text;
  return new;
end $function$

;
revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated;

drop table gimmi_moderation.report_material;
