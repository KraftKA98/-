-- ГИММИ 158 (AUDIT-035, AUDIT-086): жалоба из переписки — на предложение, сообщение и личный чат.
-- Модератор видит, на кого жалоба (reported_user_id), и текст сообщения (evidence): его снимает сервер
-- в момент жалобы, только из переписки, участником которой является автор жалобы. Клиентские значения этих полей
-- не принимаются. Новые причины: «Просит предоплату» (prepay) и «Уводит с площадки» (offsite).

alter table public.hochu_reports add column if not exists reported_user_id uuid references auth.users(id) on delete set null;
alter table public.hochu_reports add column if not exists evidence text;
alter table public.hochu_reports drop constraint if exists hochu_reports_evidence_check;
alter table public.hochu_reports add constraint hochu_reports_evidence_check check (evidence is null or char_length(evidence) <= 2000);

alter table public.hochu_reports drop constraint if exists hochu_reports_target_type_check;
alter table public.hochu_reports add constraint hochu_reports_target_type_check
  check (target_type = any (array['request','seller','offer','message','direct','direct_message']));
alter table public.hochu_reports drop constraint if exists hochu_reports_reason_check;
alter table public.hochu_reports add constraint hochu_reports_reason_check
  check (reason = any (array['spam','fraud','prohibited','abuse','other','prepay','offsite']));

-- Очередь модератора: открытые жалобы по времени и жалобы на одного человека.
create index if not exists hochu_reports_open_v158 on public.hochu_reports (created_at desc) where status = 'new';
create index if not exists hochu_reports_reported_v158 on public.hochu_reports (reported_user_id) where reported_user_id is not null;

create or replace function public.hochu_validate_report_v10()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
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

  if owner_id is null then raise exception 'Объект жалобы не найден'; end if;
  if owner_id = new.reporter_id then raise exception 'Нельзя жаловаться на себя'; end if;
  new.reported_user_id := owner_id;
  new.evidence := v_text;
  return new;
end $function$;

revoke all on function public.hochu_validate_report_v10() from public, anon, authenticated;  -- только триггер

-- Заполнить «на кого жалоба» у прежних жалоб: на желание — автор, на продавца — сам продавец.
update public.hochu_reports h set reported_user_id = r.buyer_id
  from public.requests r where h.target_type = 'request' and r.id = h.target_id and h.reported_user_id is null;
update public.hochu_reports h set reported_user_id = h.target_id
  where h.target_type = 'seller' and h.reported_user_id is null and exists (select 1 from auth.users u where u.id = h.target_id);

-- AUDIT-086: «Скрыть и закрыть жалобу» одним действием модератора.
create or replace function public.gimmi_report_hide_close_v158(p_report uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_target uuid; v_type text; v_status text;
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  select target_id, target_type, status into v_target, v_type, v_status from public.hochu_reports where id = p_report;
  if v_target is null then raise exception 'Жалоба не найдена'; end if;
  if v_type <> 'request' then raise exception 'Скрыть можно только желание'; end if;
  -- Если желание уже скрыто, жалоба просто закрывается.
  if exists (select 1 from public.requests where id = v_target and is_hidden is distinct from true) then
    perform public.hochu_admin_action_v10('hide_request', v_target, p_reason);
  end if;
  if v_status = 'new' then
    perform public.hochu_admin_action_v10('resolve_report', p_report, '');
  end if;
  -- Другие открытые жалобы на то же желание решены тем же действием.
  update public.hochu_reports set status = 'resolved', reviewed_at = now()
   where target_type = 'request' and target_id = v_target and status = 'new';
end $function$;

revoke all on function public.gimmi_report_hide_close_v158(uuid, text) from public, anon;
grant execute on function public.gimmi_report_hide_close_v158(uuid, text) to authenticated;

-- AUDIT-086: «Входящие модерации» — сколько открыто в каждой очереди и сколько ждёт самое старое обращение.
create or replace function public.gimmi_moderation_inbox_v158()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not coalesce(public.hochu_is_admin(), false) then
    raise exception 'Доступ запрещён' using errcode = '42501';
  end if;
  return (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('queue', q.queue, 'open', q.n, 'oldest', q.oldest) order by q.ord)
    from (
      select 1 ord, 'reports' queue, count(*) n, min(created_at) oldest from public.hochu_reports where status = 'new'
      union all select 2, 'safety', count(*), min(created_at) from gimmi_v151_safety.queue where status in ('pending', 'appealed')
      union all select 3, 'chat_safety', count(*), min(created_at) from gimmi_v151_safety.chat_events where status in ('new', 'review')
      union all select 4, 'support', count(*), min(created_at) from hochu_service_private.tickets where status in ('new', 'in_progress')
      union all select 5, 'cases', count(*), min(created_at) from hochu_growth_private.cases where status = 'open'
      union all select 6, 'social', count(*), min(created_at) from hochu_social_private.reports where status = 'new'
      union all select 7, 'questions', count(*), min(created_at) from hochu_questions_private.reports where status = 'new'
      union all select 8, 'ads', count(*), min(created_at) from hochu_social_private.campaigns where status = 'pending'
    ) q);
end $function$;

revoke all on function public.gimmi_moderation_inbox_v158() from public, anon;
grant execute on function public.gimmi_moderation_inbox_v158() to authenticated;
