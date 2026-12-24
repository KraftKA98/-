-- ГИММИ 164.3.74 (аудит, п. 089, вариант В): входящий звонок приходит событием, без опроса сервера.
-- Вызов создаёт у собеседника уведомление «Входящий звонок» с тем же id, что у звонка. Уведомления сайт уже получает через Realtime
-- (RLS: только получатель) и через push — поэтому отдельного канала, таблицы и расписания нет.
--   принят или отклонён — уведомление убирается; не отвечен или отменён — становится «Пропущенный звонок».
-- Данных не меняет; права прежние: таблицы и функции звонков закрыты, вход один — public.hochu_calls_v38.
-- Откат: supabase/rollback/20270111650000_gimmi_calls_v164_rollback.sql
create or replace function hochu_calls_private.gimmi_call_notice(c hochu_calls_private.calls)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare who text;
begin
  if c.state = 'declined' or c.accepted_at is not null then
    delete from public.notifications where id = c.id and recipient_id = c.callee_id;
    return;
  end if;
  who := coalesce((select p.display_name from public.profiles p where p.id = c.caller_id), 'Пользователь');
  if c.state = 'ringing' then
    insert into public.notifications (id, recipient_id, title, body, offer_id)
    values (c.id, c.callee_id, 'Входящий звонок', who || ' звонит тебе. Открой ГИММИ, чтобы ответить.', case when c.kind = 'offer' then c.context_id end)
    on conflict (id) do nothing;
  else
    update public.notifications
    set title = 'Пропущенный звонок', body = 'Тебе звонил пользователь ' || who || '. Перезвони из переписки или напиши сообщение.', read_at = null
    where id = c.id and recipient_id = c.callee_id and title = 'Входящий звонок';
  end if;
end
$function$;
comment on function hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls) is 'ГИММИ 164.3.74: уведомление о звонке — событие для сайта и push (п. 089)';
revoke all on function hochu_calls_private.gimmi_call_notice(hochu_calls_private.calls) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION hochu_calls_private.api(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid:=(p_data->>'id')::uuid;token uuid:=(p_data->>'token')::uuid;k text:=p_data->>'kind';ctx uuid:=(p_data->>'context_id')::uuid;lo uuid;hi uuid;peer uuid;c hochu_calls_private.calls;result jsonb;sdp text:=p_data->>'sdp';
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 perform hochu_calls_private.clean();
 if p_action='preferences' then
  if p_data ? 'incoming' then insert into hochu_calls_private.preferences(user_id,incoming) values(a,(p_data->>'incoming')::boolean) on conflict(user_id) do update set incoming=excluded.incoming;end if;
  return jsonb_build_object('incoming',coalesce((select incoming from hochu_calls_private.preferences where user_id=a),true));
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
  if exists(select 1 from hochu_calls_private.slots where user_id in(a,peer)) then raise exception 'Ты или собеседник уже в звонке';end if;
  if (select count(*) from hochu_calls_private.calls where caller_id=a and created_at>clock_timestamp()-interval '10 minutes')>=5 then raise exception 'Слишком много звонков. Попробуй позже';end if;
  if sdp is null or octet_length(sdp)>65536 or position('m=audio' in sdp)=0 or position('m=video' in sdp)>0 or position('m=application' in sdp)>0 then raise exception 'Нужен аудиовызов';end if;
  insert into hochu_calls_private.calls(id,caller_id,callee_id,kind,context_id,state,caller_token,offer_sdp) values(cid,a,peer,k,ctx,'ringing',token,sdp) returning * into c;
  insert into hochu_calls_private.slots values(a,cid),(peer,cid);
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

CREATE OR REPLACE FUNCTION hochu_calls_private.clean()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare gone record;
begin
 for gone in update hochu_calls_private.calls x set state=case when state='ringing' then 'missed' else 'ended' end,ended_at=clock_timestamp(),offer_sdp=null,answer_sdp=null
 where state in('ringing','accepted') and (created_at<clock_timestamp()-interval '2 hours' or state='ringing' and created_at<clock_timestamp()-interval '45 seconds' or state='accepted' and (caller_seen<clock_timestamp()-interval '60 seconds' or callee_seen<clock_timestamp()-interval '60 seconds') or not hochu_calls_private.allowed_pair(caller_id,callee_id))
 returning x as call loop perform hochu_calls_private.gimmi_call_notice(gone.call);end loop;
 delete from hochu_calls_private.slots s where not exists(select 1 from hochu_calls_private.calls c where c.id=s.call_id and c.state in('ringing','accepted'));
 delete from hochu_calls_private.calls where created_at<clock_timestamp()-interval '30 days';
end$function$;

CREATE OR REPLACE FUNCTION hochu_calls_private.attention_v53(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid();cid uuid;off integer:=greatest(0,least(100000,coalesce((p_data->>'offset')::integer,0)));result jsonb;
begin
 if a is null or not public.hochu_account_active_v10() or not hochu_deletion_private.allowed() then raise exception 'Войди в доступный аккаунт' using errcode='42501';end if;
 if p_action='seen' then
  cid:=(p_data->>'id')::uuid;
  if not exists(select 1 from hochu_calls_private.calls c where c.id=cid and c.callee_id=a and c.accepted_at is null and c.state in('missed','ended','failed') and hochu_calls_private.allowed_pair(c.caller_id,c.callee_id)) then raise exception 'Вызов недоступен' using errcode='42501';end if;
  insert into hochu_calls_private.attention_reads_v53(user_id,call_id) values(a,cid) on conflict(user_id,call_id) do nothing;
  update public.notifications set read_at=clock_timestamp() where id=cid and recipient_id=a and read_at is null;
  return '{}'::jsonb;
 elsif p_action='list' then
  with available as(select c.id,c.kind,c.context_id,c.created_at,coalesce(p.display_name,'Пользователь') as peer_name
   from hochu_calls_private.calls c left join public.profiles p on p.id=c.caller_id
   where c.callee_id=a and c.accepted_at is null and c.state in('missed','ended','failed') and c.created_at>=clock_timestamp()-interval '30 days'
   and hochu_calls_private.allowed_pair(c.caller_id,c.callee_id)
   and not exists(select 1 from hochu_calls_private.attention_reads_v53 r where r.user_id=a and r.call_id=c.id)),paged as(select * from available order by created_at desc,id offset off limit 21)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(x) from(select * from paged order by created_at desc,id limit 20)x),'[]'::jsonb),'more',(select count(*)>20 from paged)) into result;
  return result;
 end if;
 raise exception 'Неизвестное действие';
end$function$;

CREATE OR REPLACE FUNCTION gimi_private.push_on_notification_v67()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text := new.title;
  v_body text := new.body;
  v_price numeric; v_budget numeric; v_wish text;
begin
  begin
    -- 164.3.74: вызов нужен сразу или не нужен вовсе — в тихие часы он не ждёт утра (в колокольчике останется «Пропущенный звонок»).
    if new.title = 'Входящий звонок' and gimmi_push.quiet_now(new.recipient_id) then return new; end if;
    if new.offer_id is not null and new.title = 'Новое предложение по твоему желанию' then
      select o.price, r.budget, r.title into v_price, v_budget, v_wish
      from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      if v_price is not null and v_price > 0 then
        v_title := 'Новое предложение: ' || replace(to_char(round(v_price), 'FM999,999,999,990'), ',', ' ') || ' ₽';
        v_body := left(coalesce(v_wish, ''), 80) || case
          when v_budget is null or v_budget <= 0 then ''
          when v_price < v_budget then ' — на ' || greatest(1, round((1 - v_price / v_budget) * 100))::text || '% ниже бюджета'
          when v_price > v_budget then ' — выше бюджета'
          else ' — в пределах бюджета' end;
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$;
