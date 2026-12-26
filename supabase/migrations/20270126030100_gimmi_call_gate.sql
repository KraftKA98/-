-- ГИММИ, новый аудит, п. 571: звонить незнакомому — только после его ответа и с паузой после отказа.
-- 1) В личном чате звонок доступен, если собеседник ответил, есть сделка или предложение.
-- 2) После «Отклонить» — пауза для пары: 10 минут, после второго отказа за сутки — сутки.
-- 3) Настройка «только от тех, кому я отвечал» (known_only): у новых людей включена, у прежних — как было.
--    Продавец с действующим предложением дозванивается и при ней: общее дело уже есть. Не нужен — «Больше не звонить».
-- 4) «Больше не звонить» на входящем от незнакомого: hochu_calls_private.gimmi_no_calls.
-- Прежняя страница: настройку шлёт одним полем incoming (работает), отказ видит текстом сервера.

alter table hochu_calls_private.preferences add column if not exists known_only boolean not null default true;
comment on column hochu_calls_private.preferences.known_only is 'Принимать звонки только от тех, кому человек отвечал (п. 571)';
-- Прежние люди звонки от всех не теряют: правило «по умолчанию» — только для новых.
update hochu_calls_private.preferences set known_only=false;
insert into hochu_calls_private.preferences(user_id,known_only) select id,false from auth.users on conflict(user_id) do nothing;

create table if not exists hochu_calls_private.gimmi_no_calls(
 user_id uuid not null references auth.users(id) on delete cascade,
 peer_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 primary key(user_id,peer_id),
 check(user_id<>peer_id));
comment on table hochu_calls_private.gimmi_no_calls is 'Кому человек запретил звонить себе через сайт (п. 571). Удаляется вместе с любым из двух аккаунтов';
create index if not exists gimmi_no_calls_peer on hochu_calls_private.gimmi_no_calls(peer_id);
alter table hochu_calls_private.gimmi_no_calls enable row level security;
drop policy if exists deny_clients on hochu_calls_private.gimmi_no_calls;
create policy deny_clients on hochu_calls_private.gimmi_no_calls to anon,authenticated using(false) with check(false);
revoke all on hochu_calls_private.gimmi_no_calls from public,anon,authenticated;

-- Отвечал ли p_me человеку p_other: писал ему, ответил на его желание, есть сделка, сам звонил или принял его звонок.
create or replace function hochu_calls_private.gimmi_known(p_me uuid,p_other uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.hochu_direct_chats_v237 c join public.hochu_direct_messages_v237 m on m.chat_id=c.id
   where c.user_low=least(p_me,p_other) and c.user_high=greatest(p_me,p_other) and m.sender_id=p_me)
  or exists(select 1 from public.offers o join public.requests r on r.id=o.request_id where o.seller_id=p_me and r.buyer_id=p_other)
  or exists(select 1 from public.offers o join public.requests r on r.id=o.request_id join public.messages m on m.offer_id=o.id
   where o.seller_id=p_other and r.buyer_id=p_me and m.sender_id=p_me)
  or exists(select 1 from public.deals d where d.buyer_id=p_me and d.seller_id=p_other or d.buyer_id=p_other and d.seller_id=p_me)
  or exists(select 1 from hochu_calls_private.calls c where c.caller_id=p_me and c.callee_id=p_other
   or c.caller_id=p_other and c.callee_id=p_me and c.accepted_at is not null)
$fn$;
revoke all on function hochu_calls_private.gimmi_known(uuid,uuid) from public,anon,authenticated;

-- Можно ли p_from позвонить p_to: null — можно, иначе причина, срок паузы, text — строка меню «Связаться», refusal — текст отказа.
create or replace function hochu_calls_private.gimmi_call_gate(p_from uuid,p_to uuid,p_kind text) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare n integer;last timestamptz;since timestamptz;
begin
 if exists(select 1 from hochu_calls_private.gimmi_no_calls where user_id=p_to and peer_id=p_from) then
  return jsonb_build_object('reason','no_calls','text','Собеседник попросил больше ему не звонить. Напиши сообщение.','refusal','Собеседник попросил больше ему не звонить. Напиши сообщение');
 end if;
 if not hochu_calls_private.gimmi_known(p_to,p_from) then
  if p_kind='direct' and not exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
    where o.seller_id=p_from and r.buyer_id=p_to or o.seller_id=p_to and r.buyer_id=p_from) then
   return jsonb_build_object('reason','need_reply','text','Позвонить можно, когда собеседник ответит.','refusal','Позвонить можно, когда собеседник ответит');
  end if;
  -- Действующее предложение (желание открыто, срок предложения не вышел, проверку прошло) — общее дело: звонок проходит.
  if coalesce((select known_only from hochu_calls_private.preferences where user_id=p_to),true)
    and not exists(select 1 from public.offers o join public.requests r on r.id=o.request_id
     where o.seller_id=p_from and r.buyer_id=p_to and r.status='open' and not r.is_hidden and (r.expires_at is null or r.expires_at>clock_timestamp())
      and (o.valid_until is null or o.valid_until>clock_timestamp()) and public.gimmi_offer_visible_v151(o.id)) then
   return jsonb_build_object('reason','known_only','text','Собеседник принимает звонки только от тех, кому отвечал. Напиши ему сообщение.','refusal','Собеседник принимает звонки только от тех, кому отвечал. Напиши ему сообщение');
  end if;
 end if;
 -- Отказы считаются после последнего знака согласия: собеседник сам звонил или принял вызов.
 select max(created_at) into since from hochu_calls_private.calls
  where caller_id=p_to and callee_id=p_from or caller_id=p_from and callee_id=p_to and accepted_at is not null;
 select count(*),max(ended_at) into n,last from hochu_calls_private.calls
  where caller_id=p_from and callee_id=p_to and state='declined' and ended_at>clock_timestamp()-interval '24 hours' and (since is null or created_at>since);
 if n>=2 then
  return jsonb_build_object('reason','declined','retry_at',last+interval '24 hours','text','Собеседник дважды отклонил звонок.','refusal','Собеседник дважды отклонил звонок. Повторить можно через сутки после отказа');
 elsif n=1 and last>clock_timestamp()-interval '10 minutes' then
  return jsonb_build_object('reason','declined','retry_at',last+interval '10 minutes','text','Собеседник отклонил звонок.','refusal','Собеседник отклонил звонок. Повторить можно через 10 минут после отказа');
 end if;
 return null;
end$fn$;
revoke all on function hochu_calls_private.gimmi_call_gate(uuid,uuid,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION hochu_calls_private.view_call(c hochu_calls_private.calls, a uuid, token uuid, details boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',c.id,'kind',c.kind,'context_id',c.context_id,'state',c.state,'created_at',c.created_at,'accepted_at',c.accepted_at,'ended_at',c.ended_at,'incoming',a=c.callee_id,
 'stranger',c.state='ringing' and a=c.callee_id and not hochu_calls_private.gimmi_known(c.callee_id,c.caller_id),
 'peer_name',coalesce((select display_name from public.profiles where id=case when a=c.caller_id then c.callee_id else c.caller_id end),'Пользователь'),
 'owned',case when a=c.caller_id then token=c.caller_token else c.callee_token is null or token=c.callee_token end,
 'offer',case when details and a=c.callee_id and token=c.callee_token and c.state='accepted' then c.offer_sdp end,
 'answer',case when details and a=c.caller_id and token=c.caller_token and c.state='accepted' then c.answer_sdp end)
$function$;

CREATE OR REPLACE FUNCTION hochu_calls_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid:=(p_data->>'id')::uuid;token uuid:=(p_data->>'token')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;lo uuid;hi uuid;peer uuid;c hochu_calls_private.calls;result jsonb;sdp text:=p_data->>'sdp';gate jsonb;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 perform hochu_calls_private.clean();
 if p_action='preferences' then
  -- Новый аудит, п. 571: known — «только от тех, кому я отвечал»; прежняя страница присылает одно incoming, второе поле не трогаем.
  if p_data ? 'incoming' or p_data ? 'known' then
   insert into hochu_calls_private.preferences(user_id,incoming,known_only) values(a,coalesce((p_data->>'incoming')::boolean,true),coalesce((p_data->>'known')::boolean,true))
   on conflict(user_id) do update set incoming=case when p_data ? 'incoming' then excluded.incoming else hochu_calls_private.preferences.incoming end,
    known_only=case when p_data ? 'known' then excluded.known_only else hochu_calls_private.preferences.known_only end;
  end if;
  return jsonb_build_object('incoming',coalesce((select incoming from hochu_calls_private.preferences where user_id=a),true),'known',coalesce((select known_only from hochu_calls_private.preferences where user_id=a),true));
 end if;
 if p_action='inbox' then
  select x.* into c from hochu_calls_private.calls x where a in(x.caller_id,x.callee_id) and state in('ringing','accepted') and hochu_calls_private.allowed_pair(caller_id,callee_id) order by created_at desc limit 1;
  return jsonb_build_object('call',case when c.id is not null then hochu_calls_private.view_call(c,a,token,false) end);
 end if;
 if p_action='history' then
  return jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select hochu_calls_private.view_call(h,a,null,false) as call from hochu_calls_private.calls h where a in(caller_id,callee_id) and kind=k and context_id=ctx and hochu_calls_private.allowed_pair(caller_id,callee_id) order by created_at desc limit 20)x),'[]'::jsonb));
 end if;
 if p_action='ice' then
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Звонок недоступен' using errcode='42501';end if;
  -- Новый аудит, п. 571: отказ приходит до вопроса о микрофоне.
  gate:=hochu_calls_private.gimmi_call_gate(a,case when a=lo then hi else lo end,k);
  if gate is not null then raise exception '%',gate->>'refusal';end if;
  insert into hochu_calls_private.preferences(user_id,ice_at) values(a,clock_timestamp()) on conflict(user_id) do update set ice_at=excluded.ice_at where hochu_calls_private.preferences.ice_at<clock_timestamp()-interval '3 seconds';
  if not found then raise exception 'Подожди несколько секунд перед повторным звонком';end if;
  return jsonb_build_object('allowed',true);
 end if;
 if p_action='start' then
  if cid is null or token is null then raise exception 'Некорректный вызов';end if;
  if k='direct' then select user_low,user_high into lo,hi from public.hochu_direct_chats_v237 where id=ctx;
  elsif k='offer' then select r.buyer_id,o.seller_id into lo,hi from public.offers o join public.requests r on r.id=o.request_id where o.id=ctx;end if;
  if lo is null or hi is null or a not in(lo,hi) or not hochu_calls_private.allowed_pair(lo,hi) then raise exception 'Звонок недоступен' using errcode='42501';end if;
  peer:=case when a=lo then hi else lo end;
  perform pg_advisory_xact_lock(hashtextextended(least(a,peer)::text,38));perform pg_advisory_xact_lock(hashtextextended(greatest(a,peer)::text,38));
  select * into c from hochu_calls_private.calls where id=cid;
  if c.id is not null then
   if c.caller_id=a and c.caller_token=token and c.kind=k and c.context_id=ctx then return hochu_calls_private.view_call(c,a,token,false);end if;
   raise exception 'Некорректный вызов' using errcode='42501';
  end if;
  if not coalesce((select incoming from hochu_calls_private.preferences where user_id=peer),true) then raise exception 'Пользователь отключил входящие звонки';end if;
  gate:=hochu_calls_private.gimmi_call_gate(a,peer,k);
  if gate is not null then raise exception '%',gate->>'refusal';end if;
  if exists(select 1 from hochu_calls_private.slots where user_id in(a,peer)) then raise exception 'Ты или собеседник уже в звонке';end if;
  if (select count(*) from hochu_calls_private.calls where caller_id=a and created_at>clock_timestamp()-interval '10 minutes')>=5 then raise exception 'Слишком много звонков. Попробуй позже';end if;
  if sdp is null or octet_length(sdp)>65536 or position('m=audio' in sdp)=0 or position('m=video' in sdp)>0 or position('m=application' in sdp)>0 then raise exception 'Нужен аудиовызов';end if;
  insert into hochu_calls_private.calls(id,caller_id,callee_id,kind,context_id,state,caller_token,offer_sdp) values(cid,a,peer,k,ctx,'ringing',token,sdp) returning * into c;
  insert into hochu_calls_private.slots values(a,cid),(peer,cid);
  delete from hochu_calls_private.gimmi_no_calls where user_id=a and peer_id=peer; -- сам позвонил — свой запрет снял
  perform hochu_calls_private.gimmi_call_notice(c);
  return hochu_calls_private.view_call(c,a,token,false);
 end if;
 select * into c from hochu_calls_private.calls where id=cid for update;
 if c.id is null or a not in(c.caller_id,c.callee_id) or not hochu_calls_private.allowed_pair(c.caller_id,c.callee_id) then raise exception 'Звонок недоступен' using errcode='42501';end if;
 if p_action='accept' then
  if a<>c.callee_id or token is null then raise exception 'Принять может только собеседник' using errcode='42501';end if;
  if c.state='ringing' then update hochu_calls_private.calls set state='accepted',callee_token=token,accepted_at=clock_timestamp(),callee_seen=clock_timestamp(),caller_seen=clock_timestamp() where id=cid returning * into c;
   perform hochu_calls_private.gimmi_call_notice(c);
  elsif c.state<>'accepted' or token<>c.callee_token then raise exception 'Звонок уже принят или завершён';end if;
 elsif p_action='answer' then
  if a<>c.callee_id or token is distinct from c.callee_token or c.state<>'accepted' then raise exception 'Ответ недоступен' using errcode='42501';end if;
  if sdp is null or octet_length(sdp)>65536 or position('m=audio' in sdp)=0 or position('m=video' in sdp)>0 or position('m=application' in sdp)>0 then raise exception 'Нужен аудиоответ';end if;
  if c.answer_sdp is not null and c.answer_sdp<>sdp then raise exception 'Ответ уже сохранён';end if;
  update hochu_calls_private.calls set answer_sdp=sdp,callee_seen=clock_timestamp() where id=cid returning * into c;
 elsif p_action='sync' then
  if c.state='accepted' and (a=c.caller_id and token=c.caller_token or a=c.callee_id and token=c.callee_token) then
   update hochu_calls_private.calls set caller_seen=case when a=caller_id then clock_timestamp() else caller_seen end,callee_seen=case when a=callee_id then clock_timestamp() else callee_seen end where id=cid returning * into c;
  end if;
 elsif p_action='mute' then
  -- Новый аудит, п. 571: «Больше не звонить» — на входящем; вызов, который ещё звонит, заодно отклоняется.
  if a<>c.callee_id then raise exception 'Запретить звонки может только тот, кому звонили' using errcode='42501';end if;
  insert into hochu_calls_private.gimmi_no_calls(user_id,peer_id) values(a,c.caller_id) on conflict do nothing;
  if c.state='ringing' then
   update hochu_calls_private.calls set state='declined',ended_at=clock_timestamp(),offer_sdp=null,answer_sdp=null where id=cid returning * into c;
   delete from hochu_calls_private.slots where call_id=cid;
   perform hochu_calls_private.gimmi_call_notice(c);
  end if;
 elsif p_action in('end','decline','fail') then
  if p_action='decline' and (a<>c.callee_id or c.state<>'ringing') then raise exception 'Отклонить можно входящий вызов';end if;
  if c.state in('ringing','accepted') then
   update hochu_calls_private.calls set state=case when p_action='decline' then 'declined' when p_action='fail' then 'failed' else 'ended' end,ended_at=clock_timestamp(),offer_sdp=null,answer_sdp=null where id=cid returning * into c;
   delete from hochu_calls_private.slots where call_id=cid;
   perform hochu_calls_private.gimmi_call_notice(c);
  end if;
 else raise exception 'Неизвестное действие';end if;
 return hochu_calls_private.view_call(c,a,token,true);
end$function$;

CREATE OR REPLACE FUNCTION public.gimi_contact_v122(p_kind text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  v_id uuid;
  v_peer uuid;
  v_role text;                 -- buyer | seller | staff | user
  v_thread_kind text;          -- offer | direct | team
  v_thread_id uuid;            -- предложение | личный чат | сделка (для сотрудника)
  v_offer uuid; v_buyer uuid; v_seller uuid; v_deal uuid; v_request uuid;
  v_hidden boolean := false;
  v_note text;
  v_tasks text[];
  v_blocked boolean; v_peer_restricted boolean; v_pair_ok boolean;
  v_message jsonb; v_call jsonb; v_phone jsonb;
  v_count integer; v_at timestamptz; v_now timestamptz := clock_timestamp();
  v_args text[]; v_cap integer; v_window timestamptz;
  v_contact record;
  v_gate jsonb;
begin
  if a is null or not public.hochu_account_active_v10() then
    raise exception 'Аккаунт недоступен или ограничен: связь с другими пользователями закрыта' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('user', 'chat', 'request', 'offer', 'deal')
     or p_id is null or p_id !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Некорректный запрос способа связи' using errcode = '22023';
  end if;
  v_id := p_id::uuid;

  -- ── С кем и в какой переписке: всё берётся из базы, клиент передаёт только идентификатор карточки ──
  if p_kind = 'user' then
    if v_id = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    if not exists (select 1 from public.profiles p where p.id = v_id) then
      return jsonb_build_object('ok', false, 'reason', 'user_unavailable');
    end if;
    v_peer := v_id; v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'chat' then
    -- Открытый личный чат: собеседник определяется по самому чату, чужой чат отвечает как несуществующий.
    select case when c.user_low = a then c.user_high else c.user_low end into v_peer
      from public.hochu_direct_chats_v237 c where c.id = v_id and a in (c.user_low, c.user_high);
    if v_peer is null then
      raise exception 'Переписка недоступна: ты не участвуешь в этом диалоге' using errcode = '42501';
    end if;
    v_role := 'user'; v_thread_kind := 'direct';

  elsif p_kind = 'request' then
    select r.id, r.buyer_id, r.is_hidden,
           case when r.status <> 'open' or (r.expires_at is not null and r.expires_at <= v_now) then 'wish_closed' end
      into v_request, v_buyer, v_hidden, v_note
      from public.requests r where r.id = v_id;
    if v_request is not null and v_buyer = a then return jsonb_build_object('ok', false, 'reason', 'self'); end if;
    select o.id into v_offer from public.offers o where o.request_id = v_id and o.seller_id = a;
    if v_offer is not null then
      -- У продавца уже есть предложение по этому желанию: продолжаем ту же переписку.
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer; v_note := null;
    else
      -- Скрытое, удалённое и несуществующее желание отвечают одинаково: покупателя по нему не узнать.
      if v_request is null or (v_hidden and not public.hochu_is_admin()) then
        return jsonb_build_object('ok', false, 'reason', 'wish_unavailable');
      end if;
      v_peer := v_buyer; v_role := 'user'; v_thread_kind := 'direct';
    end if;

  else
    if p_kind = 'offer' then
      select o.id, o.seller_id, r.buyer_id, r.is_hidden into v_offer, v_seller, v_buyer, v_hidden
        from public.offers o join public.requests r on r.id = o.request_id where o.id = v_id;
      select d.id into v_deal from public.deals d where d.offer_id = v_offer limit 1;
    else
      select d.id, d.offer_id, d.seller_id, d.buyer_id, coalesce(r.is_hidden, false) into v_deal, v_offer, v_seller, v_buyer, v_hidden
        from public.deals d left join public.requests r on r.id = d.request_id where d.id = v_id;
    end if;
    if v_offer is not null and a = v_buyer then
      v_peer := v_seller; v_role := 'buyer'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    elsif v_offer is not null and a = v_seller then
      v_peer := v_buyer; v_role := 'seller'; v_thread_kind := 'offer'; v_thread_id := v_offer;
    else
      -- Сотрудник магазина, назначенный на сделку (v120): действует только пока назначение действительно.
      if v_deal is not null then
        select t.tasks into v_tasks from gimi_v120_private.assigned(v_deal, a) t where t.id is not null;
      end if;
      if v_tasks is null then
        -- Чужая или несуществующая переписка: одинаковый отказ, без подробностей.
        raise exception 'Переписка недоступна: ты не участвуешь в этом диалоге' using errcode = '42501';
      end if;
      v_peer := v_buyer; v_role := 'staff'; v_thread_kind := 'team'; v_thread_id := v_deal;
    end if;
  end if;

  if v_thread_kind = 'direct' then
    select c.id into v_thread_id from public.hochu_direct_chats_v237 c
     where c.user_low = least(a, v_peer) and c.user_high = greatest(a, v_peer);
  end if;

  -- ── Общие ограничения пары: те же, что в hochu_calls_private.allowed_pair и guard_contact ──
  v_blocked := hochu_workspace_private.blocked(a, v_peer) or not exists (select 1 from auth.users u where u.id = v_peer);
  v_peer_restricted := exists (select 1 from public.hochu_suspensions s where s.user_id = v_peer);
  v_pair_ok := not v_blocked and not v_peer_restricted;

  -- ── Сотрудник магазина: только переписка сделки в пределах назначенных задач ──
  if v_role = 'staff' then
    v_message := case
      when not ('chat' = any(v_tasks)) then jsonb_build_object('available', false, 'reason', 'staff_no_chat')
      when v_hidden or not hochu_calls_private.allowed_pair(v_seller, v_buyer) or hochu_workspace_private.blocked(a, v_buyer)
        then jsonb_build_object('available', false, 'reason', 'blocked')
      else jsonb_build_object('available', true) end;
    return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
      'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Покупатель'),
      'thread', jsonb_build_object('kind', 'team', 'id', v_thread_id),
      'message', v_message,
      'call', jsonb_build_object('available', false, 'reason', 'staff_only_chat'),
      'phone', jsonb_build_object('available', false, 'reason', 'staff_only_chat'));
  end if;

  -- ── Написать сообщение ──
  if v_thread_kind = 'offer' then
    -- Читать переписку участник может всегда; отправку при блокировке отклоняет guard_contact.
    v_message := case when v_blocked then jsonb_build_object('available', false, 'reason', 'blocked', 'can_read', true)
                      else jsonb_build_object('available', true) end;
  elsif v_peer_restricted then
    v_message := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif v_blocked then
    v_message := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_thread_id is not null then
    v_message := jsonb_build_object('available', true);
  else
    -- Нового диалога ещё нет: действует лимит hochu_direct_chat_open_v237 — 10 новых диалогов за 24 часа.
    select count(*), min(c.created_at) into v_count, v_at from public.hochu_direct_chats_v237 c
     where c.created_at > now() - interval '24 hours' and (c.user_low = a or c.user_high = a);
    v_message := case when v_count >= 10
      then jsonb_build_object('available', false, 'reason', 'dialog_limit', 'retry_at', v_at + interval '24 hours')
      else jsonb_build_object('available', true, 'new_dialog', true) end;
  end if;

  -- ── Позвонить через сайт: порядок проверок как в hochu_calls_private.api('start') ──
  if v_thread_id is null then
    v_call := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_call := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_call := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif not coalesce((select f.incoming from hochu_calls_private.preferences f where f.user_id = v_peer), true) then
    v_call := jsonb_build_object('available', false, 'reason', 'incoming_off');
  elsif hochu_calls_private.gimmi_call_gate(a, v_peer, v_thread_kind) is not null then
    -- Новый аудит, п. 571: то же правило, что в hochu_calls_private.api('start'), — причина и срок паузы.
    v_call := jsonb_build_object('available', false) || (hochu_calls_private.gimmi_call_gate(a, v_peer, v_thread_kind) - 'refusal');
  elsif exists (
      -- Занятость считается только по действующим вызовам: устаревшие сервер снимает сам при следующем обращении.
      select 1 from hochu_calls_private.slots s join hochu_calls_private.calls c on c.id = s.call_id
       where s.user_id in (a, v_peer) and c.state in ('ringing', 'accepted')
         and c.created_at >= v_now - interval '2 hours'
         and not (c.state = 'ringing' and c.created_at < v_now - interval '45 seconds')
         and not (c.state = 'accepted' and (c.caller_seen < v_now - interval '60 seconds' or c.callee_seen < v_now - interval '60 seconds'))
         and hochu_calls_private.allowed_pair(c.caller_id, c.callee_id)) then
    v_call := jsonb_build_object('available', false, 'reason', 'busy');
  else
    -- Лимит вызовов: 5 за 10 минут (hochu_calls_private.api) …
    select count(*), min(x.created_at) into v_count, v_at from (
      select c.created_at from hochu_calls_private.calls c
       where c.caller_id = a and c.created_at > v_now - interval '10 minutes' order by c.created_at desc limit 5) x;
    if v_count >= 5 then
      v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_at + interval '10 minutes');
    else
      -- … и общий ограничитель частоты на таблице вызовов (триггер launch_call_v62: в минуту и в час).
      select string_to_array(encode(t.tgargs, 'escape'), '\000') into v_args from pg_catalog.pg_trigger t
       where t.tgrelid = 'hochu_calls_private.calls'::regclass and t.tgname = 'launch_call_v62' and not t.tgisinternal;
      if v_args is not null and v_args[1] is not null and v_args[2] ~ '^[0-9]+$' and v_args[3] ~ '^[0-9]+$' then
        v_cap := v_args[2]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 60) * 60);
        if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 60 and w.window_at = v_window and w.used >= v_cap) then
          v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '60 seconds');
        else
          v_cap := v_args[3]::integer; v_window := to_timestamp(floor(extract(epoch from v_now) / 3600) * 3600);
          if exists (select 1 from gimi_launch_private.rate_windows w where w.actor = a and w.kind = v_args[1] and w.seconds = 3600 and w.window_at = v_window and w.used >= v_cap) then
            v_call := jsonb_build_object('available', false, 'reason', 'call_limit', 'retry_at', v_window + interval '3600 seconds');
          end if;
        end if;
      end if;
      v_call := coalesce(v_call, jsonb_build_object('available', true));
    end if;
  end if;

  -- ── Позвонить по телефону: те же условия, что в hochu_calls_private.phone_api_v39('contact'); номер не читается ──
  if v_thread_id is null then
    v_phone := jsonb_build_object('available', false, 'reason', 'need_dialog');
  elsif v_blocked then
    v_phone := jsonb_build_object('available', false, 'reason', 'blocked');
  elsif v_peer_restricted then
    v_phone := jsonb_build_object('available', false, 'reason', 'peer_restricted');
  elsif v_thread_kind = 'direct' and not exists (
      select 1 from public.hochu_direct_messages_v237 m where m.chat_id = v_thread_id and m.sender_id = v_peer) then
    -- ГИММИ 158 (AUDIT-057): как в phone_api_v39 — номер после ответа собеседника.
    v_phone := jsonb_build_object('available', false, 'reason', 'need_reply');
  else
    select (f.phone <> '') as filled, f.hidden into v_contact from hochu_calls_private.phone_contacts f where f.user_id = v_peer;
    v_phone := case
      when not found or not v_contact.filled then jsonb_build_object('available', false, 'reason', 'phone_missing')
      when v_contact.hidden then jsonb_build_object('available', false, 'reason', 'phone_hidden')
      else jsonb_build_object('available', true) end;
  end if;

  return jsonb_build_object('ok', true, 'kind', p_kind, 'role', v_role,
    'peer_name', coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = v_peer), 'Пользователь'),
    'thread', jsonb_build_object('kind', v_thread_kind, 'id', v_thread_id),
    'message', v_message, 'call', v_call, 'phone', v_phone)
    -- Собеседник личного чата нужен клиенту, чтобы открыть диалог прежней функцией; он и так известен по карточке.
    || case when v_thread_kind = 'direct' then jsonb_build_object('peer_id', v_peer) else '{}'::jsonb end
    || case when v_note is not null then jsonb_build_object('note', v_note) else '{}'::jsonb end;
end $function$;

CREATE OR REPLACE FUNCTION gimi_v144_private.other_columns()
 RETURNS TABLE(s name, t name, col name, strip text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with skip_tables (x) as (select unnest(array[
    -- Таблицы, которые собраны в именованные разделы выгрузки либо не содержат данных пользователя (служебные счётчики и отпечатки).
    'public.profiles','public.requests','public.offers','public.deals','public.messages','public.notifications',
    'public.seller_reviews','public.saved_searches','public.saved_sellers','public.seller_subscriptions',
    'public.hochu_direct_chats_v237','public.hochu_direct_messages_v237','public.hochu_business_verifications_v181',
    'public.hochu_rate_events_v15','hochu_guidance_private.tariff_orders','hochu_guidance_private.tariff_drafts',
    'hochu_calls_private.phone_contacts','hochu_social_private.favorites','hochu_crowd_media_private.favorites',
    'hochu_growth_private.buyer_reviews','gimi_meet_private.consents','gimi_launch_private.rate_windows',
    'hochu_deletion_private.reauth_v133','gimi_v144_private.export_log',
    'gimmi_v157_private.consents','gimmi_v157_private.publicity',
    -- ГИММИ 158 (AUDIT-113): разделы собраны с понятными названиями.
    'gimmi_v156_private.nps','gimmi_v156_private.user_sources','gimmi_v156_private.choice_reasons',
    -- Новый аудит, п. 525: номера отправки форм — служебные копии ответов сервера на двое суток; в ответе может стоять
    -- номер второго человека (сделка, встреча), поэтому в «Скачать мои данные» они не идут.
    'gimmi_once.sent'])),
  skip_cols (x) as (select unnest(array[
    -- Столбцы, где человек указан не как хозяин записи: чужие заметки, блокировки, подписки на него, решения модерации.
    'hochu_workspace_private.blocks.other_id','hochu_social_private.follows.target_id','hochu_trade_private.notes.seller_id',
    'public.hochu_pro_audit_v19.actor_id','hochu_questions_private.questions.answered_by','gimi_v126_private.ideas.replied_by',
    'gimi_v122_private.term_changes.decided_by','hochu_guidance_private.schedule.delayed_by',
    -- Новый аудит, п. 559: жалобы НА человека (автор и текст — чужие), чужое фото, похожее на его, пометки фильтра
    -- к сообщениям, которые писали ему, и решения, которые он принимал как модератор.
    'public.hochu_reports.reported_user_id','gimmi_v156_private.photo_flags.match_owner',
    'gimmi_v151_safety.chat_events.recipient_id','gimmi_v151_safety.chat_events.decided_by',
    'gimmi_v151_safety.queue.decided_by','gimmi_v151_safety.decisions.actor',
    -- Новый аудит, п. 593: просьба снять вход с кодом — сотрудник, который её записал или отменил, не хозяин записи.
    'gimmi_access.mfa_resets.asked_by','gimmi_access.mfa_resets.cancelled_by',
    -- Новый аудит, п. 571: «больше не звонить» — запись того, кто запретил; тот, кому запретили, её не получает.
    'hochu_calls_private.gimmi_no_calls.peer_id'])),
  strip_cols (x) as (select unnest(array[
    -- Новый аудит, п. 559: чужие номера внутри своих записей — модератор, сотрудник, хозяин похожего фото
    -- (путь к файлу начинается с номера его владельца).
    'gimmi_v151_safety.chat_events.decided_by','gimmi_v151_safety.queue.decided_by',
    'gimmi_v156_private.photo_flags.match_owner','gimmi_v156_private.photo_flags.match_path',
    'gimi_v147_private.marks.match_owner','gimi_v147_private.marks.match_path',
    'public.hochu_pro_audit_v19.actor_id','gimi_v126_private.ideas.replied_by',
    -- Новый аудит, п. 593: в своей записи о снятии защиты человек видит срок и заметку, но не номер сотрудника.
    'gimmi_access.mfa_resets.asked_by','gimmi_access.mfa_resets.cancelled_by']))
  select n.nspname, c.relname, a.attname,
         coalesce((select array_agg(pg_catalog.split_part(z.x, '.', 3)) from strip_cols z
                    where pg_catalog.starts_with(z.x, n.nspname || '.' || c.relname || '.')), '{}'::text[])
    from pg_catalog.pg_constraint k
    join pg_catalog.pg_class c on c.oid = k.conrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
   where k.contype = 'f' and pg_catalog.array_length(k.conkey, 1) = 1
     and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
     and n.nspname not in ('auth', 'storage')
     and not exists (select 1 from skip_tables z where z.x = n.nspname || '.' || c.relname)
     and not exists (select 1 from skip_cols z where z.x = n.nspname || '.' || c.relname || '.' || a.attname)
     and a.attname !~ '(reviewer_id|reviewed_by|granted_by|hidden_by)'
   order by 1, 2, 3
$function$;

