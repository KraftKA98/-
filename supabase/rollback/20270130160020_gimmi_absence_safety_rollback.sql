set local lock_timeout = '2s';
create or replace function gimmi_absence.active(p_seller uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('return_on',p.return_on,'note',p.note,'wait_token',p.id::text||':'||p.return_on::text)
 from gimmi_absence.periods p where p.seller_id=p_seller and p.ended_at>now() and p.started_at<=now() order by p.started_at desc limit 1
$$;
create or replace function public.gimmi_seller_absence(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); d date; today date:=(now() at time zone 'Europe/Moscow')::date;
  p gimmi_absence.periods%rowtype; v_note text; result jsonb; deals jsonb;
begin
 if a is null or not public.hochu_account_active_v10() then raise exception 'Войди в доступный аккаунт' using errcode='42501'; end if;
 if p_action='offers' then
   if jsonb_typeof(p_data->'ids') is distinct from 'array' or jsonb_array_length(p_data->'ids')>100 then return '{}'::jsonb; end if;
   select coalesce(jsonb_object_agg(o.id,gimmi_absence.active(o.seller_id)) filter(where gimmi_absence.active(o.seller_id) is not null),'{}') into result
     from public.offers o join public.requests r on r.id=o.request_id
     where o.id in(select gimi_v122_private.as_uuid(x) from jsonb_array_elements_text(p_data->'ids') x)
       and (o.seller_id=a or (r.buyer_id=a and gimmi_market.offer_open(o.id)));
   return result;
 end if;
 if p_action='direct' then
   select gimmi_absence.active(case when c.user_low=a then c.user_high else c.user_low end) into result
     from public.hochu_direct_chats_v237 c
     where c.id=gimi_v122_private.as_uuid(p_data->>'id') and a in(c.user_low,c.user_high);
   return coalesce(result,'null'::jsonb);
 end if;
 if p_action not in('get','set','end','warn') or p_action is null then raise exception 'Неизвестное действие отсутствия' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('gimmi-absence:'||a::text,0));
 perform gimmi_absence.finish_due(a);
 select * into p from gimmi_absence.periods where seller_id=a and ended_at>now() order by started_at desc limit 1 for update;
 if p_action='set' then
   begin d:=(p_data->>'return_on')::date; exception when others then d:=null; end;
   if d is null or d<=today or d>today+30 then raise exception 'Дата возвращения должна быть в ближайшие 30 дней' using errcode='22023'; end if;
   v_note:=btrim(coalesce(p_data->>'note',''));
   if char_length(v_note)>160 then raise exception 'Сообщение покупателю — до 160 символов' using errcode='22023'; end if;
   if p.id is null then
     insert into gimmi_absence.periods(seller_id,ended_at,return_on,note) values(a,d::timestamp at time zone 'Europe/Moscow',d,v_note) returning * into p;
   else
     if p.return_on<>d or p.note<>v_note then delete from gimmi_absence.warned where period_id=p.id; end if;
     update gimmi_absence.periods set ended_at=d::timestamp at time zone 'Europe/Moscow',return_on=d,note=v_note where id=p.id returning * into p;
   end if;
   delete from gimmi_mail157_private.outbox where recipient=a and kind='wishes' and sent_at is null;
   update gimmi_v151_trust.cache set dirty=true where seller_id=a;
   delete from gimmi_v156_private.response_cache where seller_id=a;
 elsif p_action='end' and p.id is not null then
   update gimmi_absence.periods set ended_at=now() where id=p.id;
   perform gimmi_absence.finish_due(a);
 elsif p_action='warn' and p.id is not null then
   with sent as (
     insert into gimmi_absence.warned(period_id,deal_id)
       select p.id, d0.id from public.deals d0 where d0.seller_id=a and d0.status='selected' on conflict do nothing returning deal_id
   )
   insert into public.notifications(recipient_id,request_id,offer_id,title,body)
     select d0.buyer_id,d0.request_id,d0.offer_id,'Продавец временно отсутствует',
       'Ответит '||to_char(p.return_on,'DD.MM.YYYY')||'. Сделка остаётся в работе.'||
       case when p.note<>'' then ' '||p.note else '' end
     from sent s join public.deals d0 on d0.id=s.deal_id;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d0.id,'title',r.title,'warned',exists(select 1 from gimmi_absence.warned x where x.period_id=p.id and x.deal_id=d0.id)) order by d0.selected_at),'[]') into deals
   from public.deals d0 join public.requests r on r.id=d0.request_id where d0.seller_id=a and d0.status='selected';
 return jsonb_build_object('active',gimmi_absence.active(a),'today',today,'max_date',today+30,'deals',deals);
end $$;
drop index gimmi_absence.absence_warned_notice;
drop index gimmi_absence.absence_warned_deal;
alter table gimmi_absence.warned drop column notification_id,drop column warned_at,drop column return_on;
alter table gimmi_absence.periods drop column note_checked;
drop function gimmi_absence.safe_note(text);
