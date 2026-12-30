-- Аудит 66, пп. 958, 961: возвращение сразу, отдельная фоновая сводка; уведомление покупателю.
set local lock_timeout = '2s';
alter table gimmi_absence.warned add column returned_at timestamptz;
create index absence_open_created on public.requests(created_at) where status='open' and not is_hidden;
create function gimmi_absence.count_wishes(p_seller uuid,p_start timestamptz,p_end timestamptz) returns integer
language sql stable security definer set search_path='' as $$
 select count(*)::integer from public.requests r
  where r.created_at>=p_start and r.created_at<p_end and r.status='open' and not r.is_hidden
    and (r.expires_at is null or r.expires_at>now()) and r.buyer_id<>p_seller
    and not exists(select 1 from public.hochu_suspensions h where h.user_id=r.buyer_id)
    and not exists(select 1 from hochu_workspace_private.blocks b
      where (b.owner_id=r.buyer_id and b.other_id=p_seller) or (b.owner_id=p_seller and b.other_id=r.buyer_id))
    and not exists(select 1 from hochu_deletion_private.markers k where k.user_id in(p_seller,r.buyer_id))
    and exists(select 1 from public.seller_subscriptions s where s.seller_id=p_seller and s.enabled
        and s.category=any(public.gimmi_category_keys_v158(r.category))
        and (s.city='' or lower(btrim(s.city))=lower(btrim(r.city)))
        and (s.min_budget is null or r.budget>=s.min_budget)
        and (s.max_budget is null or r.budget<=s.max_budget))
$$;
revoke all on function gimmi_absence.count_wishes(uuid,timestamptz,timestamptz) from public,anon,authenticated;
create function gimmi_absence.notify_return(p_period uuid,p_seller uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 -- Продолжающаяся сделка, о которой продавец действительно предупредил; не чаще одного возврата за сутки.
 with eligible as materialized (
   select x.deal_id,x.notification_id,d.buyer_id,d.request_id,d.offer_id
     from gimmi_absence.warned x join gimmi_absence.periods p on p.id=x.period_id
     join public.deals d on d.id=x.deal_id
     where x.period_id=p_period and p.seller_id=p_seller and d.seller_id=p_seller and d.status='selected' and x.returned_at is null
       and not exists(select 1 from gimmi_absence.warned y where y.deal_id=x.deal_id and y.returned_at>clock_timestamp()-interval '24 hours')
 ), marked as (
   update gimmi_absence.warned x set returned_at=clock_timestamp() from eligible e
   where x.period_id=p_period and x.deal_id=e.deal_id returning e.*
 ), old as (
   update public.notifications t set read_at=clock_timestamp() from marked m
     where t.id=m.notification_id and t.recipient_id=m.buyer_id and t.title='Продавец временно отсутствует' and t.read_at is null
 ), sent as (
   insert into public.notifications(recipient_id,request_id,offer_id,title,body)
   select buyer_id,request_id,offer_id,'Продавец вернулся','Продавец вернулся раньше срока. Сделка остаётся в работе.' from marked
   returning id
 ) select count(*) into n from sent;
 return n;
end $$;
revoke all on function gimmi_absence.notify_return(uuid,uuid) from public,anon,authenticated;
create or replace function gimmi_absence.finish_due(p_seller uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare p gimmi_absence.periods%rowtype; q int; w int; n int:=0;
begin
 for p in select * from gimmi_absence.periods where summary_at is null and ended_at<=now() and (p_seller is null or seller_id=p_seller) order by ended_at limit 50 for update skip locked loop
   select count(*) into q from public.messages m join public.offers o on o.id=m.offer_id
     where o.seller_id=p.seller_id and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   select q+count(*) into q from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id=m.chat_id
     where p.seller_id in(c.user_low,c.user_high) and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   -- То же правило gimmi_absence.matches: один набор строк, не по одному RPC на желание.
   select gimmi_absence.count_wishes(p.seller_id,p.started_at,p.ended_at) into w;
   if q>0 or w>0 then
     insert into public.notifications(recipient_id,kind,title,body) values(p.seller_id,'absence','Пока тебя не было',
        'Сообщений: '||q||'. Новых открытых желаний по твоей теме: '||w||'.');
   end if;
   update gimmi_absence.periods set summary_at=now(),note='' where id=p.id;
   update gimmi_v151_trust.cache set dirty=true where seller_id=p.seller_id;
   delete from gimmi_v156_private.response_cache where seller_id=p.seller_id;
   n:=n+1;
 end loop;
 -- Окно оценки доверия — 180 дней. После него интервалы не нужны.
 delete from gimmi_absence.periods where summary_at is not null and ended_at<now()-interval '190 days';
 return n;
end $$;
create or replace function public.gimmi_seller_absence(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); d date; today date:=(now() at time zone 'Europe/Moscow')::date;
  p gimmi_absence.periods%rowtype; v_note text; result jsonb; deals jsonb; target record; previous gimmi_absence.warned%rowtype; notice uuid; sent timestamptz; v_body text;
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
 select * into p from gimmi_absence.periods where seller_id=a and ended_at>now() order by started_at desc limit 1 for update;
 if p_action='set' then
   begin d:=(p_data->>'return_on')::date; exception when others then d:=null; end;
   if d is null or d<=today or d>today+30 then raise exception 'Дата возвращения должна быть в ближайшие 30 дней' using errcode='22023'; end if;
   v_note:=btrim(coalesce(p_data->>'note',''));
   if char_length(v_note)>160 then raise exception 'Сообщение покупателю — до 160 символов' using errcode='22023'; end if;
   if not gimmi_absence.safe_note(v_note) then raise exception 'Убери ссылки и контакты: покупатель ответит тебе в чате' using errcode='22023'; end if;
   if p.id is null or p.return_on<>d or p.note<>v_note then
     perform gimi_v126_private.limit_rate(a,'seller_absence_set',3600,10,'Можно менять отсутствие не больше 10 раз в час.');
   end if;
   if p.id is null then
     insert into gimmi_absence.periods(seller_id,ended_at,return_on,note) values(a,d::timestamp at time zone 'Europe/Moscow',d,v_note) returning * into p;
   else
     update gimmi_absence.periods set ended_at=d::timestamp at time zone 'Europe/Moscow',return_on=d,note=v_note,note_checked=true where id=p.id returning * into p;
   end if;
   delete from gimmi_mail157_private.outbox where recipient=a and kind='wishes' and sent_at is null;
   update gimmi_v151_trust.cache set dirty=true where seller_id=a;
   delete from gimmi_v156_private.response_cache where seller_id=a;
 elsif p_action='end' and p.id is not null then
   update gimmi_absence.periods set ended_at=now() where id=p.id;
   -- Возвращение доступно сразу. Сводка и тяжёлый подсчёт не стоят на пути ответа.
   perform gimmi_absence.notify_return(p.id,a);
   perform gimmi_ops_v151.enqueue('absence:finish',jsonb_build_object('seller',a),now(),'absence:finish:'||p.id::text);
   update gimmi_v151_trust.cache set dirty=true where seller_id=a;
   delete from gimmi_v156_private.response_cache where seller_id=a;
 elsif p_action='warn' and p.id is not null then
   v_body := 'Ответит '||to_char(p.return_on,'DD.MM.YYYY')||'. Сделка остаётся в работе.'||
             case when p.note<>'' and p.note_checked then ' Продавец пишет: '||p.note else '' end;
   for target in select d0.id,d0.buyer_id,d0.request_id,d0.offer_id from public.deals d0
     where d0.seller_id=a and d0.status='selected' and not exists(
       select 1 from gimmi_absence.warned x where x.period_id=p.id and x.deal_id=d0.id and x.return_on=p.return_on)
   loop
     previous:=null; notice:=null; sent:=clock_timestamp();
     select * into previous from gimmi_absence.warned w where w.deal_id=target.id
       and w.warned_at>clock_timestamp()-interval '24 hours' order by w.warned_at desc limit 1;
     if previous.period_id is not null then
       sent:=previous.warned_at;
       if previous.return_on=p.return_on then
         notice:=previous.notification_id;
       else
         -- Новая дата в пределах суток меняет лишь непрочитанную строку, не отправляет второй push.
         update public.notifications n set body=v_body where n.id=previous.notification_id and n.recipient_id=target.buyer_id
           and n.read_at is null and n.title='Продавец временно отсутствует' returning n.id into notice;
         if notice is null then continue; end if;
       end if;
     else
       insert into public.notifications(recipient_id,request_id,offer_id,title,body)
       values(target.buyer_id,target.request_id,target.offer_id,'Продавец временно отсутствует',v_body) returning id into notice;
     end if;
     insert into gimmi_absence.warned(period_id,deal_id,return_on,warned_at,notification_id)
     values(p.id,target.id,p.return_on,sent,notice)
     on conflict(period_id,deal_id) do update set return_on=excluded.return_on,warned_at=excluded.warned_at,notification_id=excluded.notification_id;
   end loop;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',d0.id,'title',r.title,'warned',exists(select 1 from gimmi_absence.warned x where x.period_id=p.id and x.deal_id=d0.id and x.return_on=p.return_on)) order by d0.selected_at),'[]') into deals
   from public.deals d0 join public.requests r on r.id=d0.request_id where d0.seller_id=a and d0.status='selected';
 return jsonb_build_object('active',gimmi_absence.active(a),'today',today,'max_date',today+30,'deals',deals);
end $$;

-- Отдельная задача на случай автоматического окончания и повтора после сбоя.
create function gimmi_absence.finish_job(p jsonb) returns integer
language sql security definer set search_path='' as $$
 select gimmi_absence.finish_due((p->>'seller')::uuid)
$$;
revoke all on function gimmi_absence.finish_job(jsonb) from public,anon,authenticated;
insert into gimmi_ops_v151.handlers(kind,fn,timeout,priority,max_attempts)
values('absence:finish','gimmi_absence.finish_job(jsonb)',interval '30 seconds',40,5)
on conflict(kind) do update set fn=excluded.fn,timeout=excluded.timeout,priority=excluded.priority,max_attempts=excluded.max_attempts;
-- Диспетчер требует функцию без аргументов; nullable default у finish_due допускает такой вызов.
create function gimmi_absence.finish_tick() returns integer
language sql security definer set search_path='' as $$ select gimmi_absence.finish_due(null::uuid) $$;
revoke all on function gimmi_absence.finish_tick() from public,anon,authenticated;
insert into gimmi_ops_v151.tasks(name,fn,every,priority)
values('absence-summary','gimmi_absence.finish_tick()',interval '5 minutes',65)
on conflict(name) do update set fn=excluded.fn,every=excluded.every,enabled=true;
-- Сбой подсчёта больше никогда не отменяет общую уборку.
do $$ declare v text:=pg_get_functiondef('gimmi_ops_v151.cleanup()'::regprocedure);begin
 if position('perform gimmi_absence.finish_due();' in v)=0 then raise exception 'Не найден прежний вызов сводки в cleanup'; end if;
 execute replace(v,'perform gimmi_absence.finish_due(); ','');
end $$;
