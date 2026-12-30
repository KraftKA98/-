set local lock_timeout = '2s';
delete from gimmi_ops_v151.tasks where name='absence-summary';
delete from gimmi_ops_v151.jobs where kind='absence:finish';
delete from gimmi_ops_v151.handlers where kind='absence:finish';
drop function gimmi_absence.finish_tick();
drop function gimmi_absence.finish_job(jsonb);
do $$ declare v text:=pg_get_functiondef('gimmi_ops_v151.cleanup()'::regprocedure);begin
 if position('perform gimmi_absence.finish_due();' in v)=0 then execute replace(v,'return jsonb_build_object(''log''','perform gimmi_absence.finish_due(); return jsonb_build_object(''log'''); end if;
end $$;
create or replace function gimmi_absence.finish_due(p_seller uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare p gimmi_absence.periods%rowtype; q int; w int; n int:=0;
begin
 for p in select * from gimmi_absence.periods where summary_at is null and ended_at<=now() and (p_seller is null or seller_id=p_seller) order by ended_at limit 200 for update skip locked loop
   select count(*) into q from public.messages m join public.offers o on o.id=m.offer_id
     where o.seller_id=p.seller_id and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   select q+count(*) into q from public.hochu_direct_messages_v237 m join public.hochu_direct_chats_v237 c on c.id=m.chat_id
     where p.seller_id in(c.user_low,c.user_high) and m.sender_id<>p.seller_id and m.created_at>=p.started_at and m.created_at<p.ended_at;
   select count(*) into w from public.requests r where r.created_at>=p.started_at and r.created_at<p.ended_at
     and exists(select 1 from gimmi_absence.matches(r,p.seller_id) x where x.seller_id=p.seller_id);
   insert into public.notifications(recipient_id,kind,title,body) values(p.seller_id,'absence','Пока тебя не было',
      'Сообщений: '||q||'. Новых открытых желаний по твоей теме: '||w||'.');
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
 perform gimmi_absence.finish_due(a);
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
   perform gimmi_absence.finish_due(a);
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
drop function gimmi_absence.notify_return(uuid,uuid);
drop function gimmi_absence.count_wishes(uuid,timestamptz,timestamptz);
drop index public.absence_open_created;
alter table gimmi_absence.warned drop column returned_at;
