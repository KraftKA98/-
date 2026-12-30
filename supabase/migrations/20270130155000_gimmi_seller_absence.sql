-- П. 932. Пауза продавца: календарь по Москве, без остановки действующих сделок.
set local lock_timeout = '2s';
create schema gimmi_absence;
revoke all on schema gimmi_absence from public, anon, authenticated;
insert into gimmi_core.modules(schema_name,domain,deletion,title)
values('gimmi_absence','market','cascade','Отсутствие продавца и сводка возвращения');
create table gimmi_absence.periods (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz not null,
  return_on date not null,
  note text not null default '' check(char_length(note)<=160),
  summary_at timestamptz,
  check(ended_at>=started_at)
);
create index absence_seller on gimmi_absence.periods(seller_id,ended_at);
create index absence_due on gimmi_absence.periods(ended_at) where summary_at is null;
create table gimmi_absence.warned (
  period_id uuid not null references gimmi_absence.periods(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  primary key(period_id,deal_id)
);
alter table gimmi_absence.periods enable row level security;
alter table gimmi_absence.warned enable row level security;
revoke all on all tables in schema gimmi_absence from public, anon, authenticated;
create function gimmi_absence.active(p_seller uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('return_on',p.return_on,'note',p.note,'wait_token',p.id::text||':'||p.return_on::text)
 from gimmi_absence.periods p where p.seller_id=p_seller and p.ended_at>now() and p.started_at<=now() order by p.started_at desc limit 1
$$;
create function gimmi_absence.work_seconds(p_seller uuid,p_start timestamptz,p_end timestamptz) returns numeric
language sql stable security definer set search_path='' as $$
 select case when p_start is null or p_end is null then null
 else greatest(0,extract(epoch from p_end-p_start) -
 coalesce((select sum(extract(epoch from least(p_end,p.ended_at)-greatest(p_start,p.started_at))) from gimmi_absence.periods p
 where p.seller_id=p_seller and p.started_at<p_end and p.ended_at>p_start),0)) end
$$;
-- Одно правило соответствия подписке; публичный подбор исключает отсутствие.
create function gimmi_absence.matches(n public.requests,p_seller uuid default null)
returns table(seller_id uuid,score integer)
language sql stable security definer set search_path='' as $$
  select s.seller_id,
         least(100, max(70 + case when btrim(s.city) <> '' then 15 else 0 end
                           + case when s.min_budget is not null or s.max_budget is not null then 10 else 0 end))::integer
    from public.seller_subscriptions s
   where n.status = 'open' and not n.is_hidden and (n.expires_at is null or n.expires_at > now())
     and not exists (select 1 from public.hochu_suspensions h where h.user_id = n.buyer_id)
     and (p_seller is null or s.seller_id=p_seller) and s.enabled and s.category = any (public.gimmi_category_keys_v158(n.category))
     and s.seller_id <> n.buyer_id
     and (s.city = '' or lower(btrim(s.city)) = lower(btrim(n.city)))
     and (s.min_budget is null or n.budget >= s.min_budget)
     and (s.max_budget is null or n.budget <= s.max_budget)
     and not exists (select 1 from hochu_workspace_private.blocks b
                      where (b.owner_id = n.buyer_id and b.other_id = s.seller_id) or (b.owner_id = s.seller_id and b.other_id = n.buyer_id))
     and not exists (select 1 from hochu_deletion_private.markers k where k.user_id in (s.seller_id, n.buyer_id))
   group by s.seller_id
$$;
create or replace function gimmi_outbox.request_sellers(n public.requests)
returns table(seller_id uuid,score integer)
language sql stable security definer set search_path='' as $$
 select m.seller_id,m.score from gimmi_absence.matches(n) m where gimmi_absence.active(m.seller_id) is null
   and not exists(select 1 from gimmi_absence.periods p where p.seller_id=m.seller_id and n.created_at>=p.started_at and n.created_at<p.ended_at)
$$;
-- Сводка точно одна (захватываем ещё не обработанную запись, затем помечаем).
create function gimmi_absence.finish_due(p_seller uuid default null) returns integer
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
create function public.gimmi_seller_absence(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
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
revoke all on all functions in schema gimmi_absence from public,anon,authenticated;
revoke all on function public.gimmi_seller_absence(text,jsonb) from public,anon;
grant execute on function public.gimmi_seller_absence(text,jsonb) to authenticated;

-- Правим только названные места действующих функций, изменения предыдущих выпусков сохраняются.
create function pg_temp.absence_patch(p_fn regprocedure,p_from text,p_to text) returns void language plpgsql as $$
declare v text:=pg_get_functiondef(p_fn);
begin
 if (length(v)-length(replace(v,p_from,'')))/length(p_from)<>1 then raise exception 'Пауза: отрывок не найден точно один раз в %',p_fn; end if;
 execute replace(v,p_from,p_to);
end $$;
select pg_temp.absence_patch('gimmi_outbox.request_mail(public.requests)','where c.request_id = n.id and not c.mailed
       and',
 'where c.request_id = n.id and not c.mailed and gimmi_absence.active(c.seller_id) is null
       and');
select pg_temp.absence_patch('gimmi_ops_v151.cleanup()','return jsonb_build_object(''log''',
 'perform gimmi_absence.finish_due(); return jsonb_build_object(''log''');
select pg_temp.absence_patch('gimi_private.push_on_notification_v67()','if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;',
 'if gimmi_absence.active(new.recipient_id) is not null and (new.title in (''Подходящая заявка'',''⭐ PRO · Умное совпадение'') or (new.title = ''Новое сообщение'' and not exists(select 1 from public.deals d where d.offer_id=new.offer_id and d.status=''selected''))) then return new; end if;
  if gimmi_push.skip(new.recipient_id, new.title, new.offer_id) then return new; end if;');
select pg_temp.absence_patch('public.gimi_selection_v122(text,jsonb)','v_now := gimi_v122_private.offer_version(o.id);','if p_action=''select'' then perform pg_advisory_xact_lock(hashtextextended(''gimmi-absence:''||o.seller_id::text,0)); end if;
  v_now := gimi_v122_private.offer_version(o.id);');
select pg_temp.absence_patch('public.gimi_selection_v122(text,jsonb)','''deal_id'', d.id,','''deal_id'', d.id, ''absence'', gimmi_absence.active(o.seller_id),');
select pg_temp.absence_patch('public.gimi_selection_v122(text,jsonb)','if p_action = ''terms'' then return v_state; end if;',
 'if p_action = ''terms'' then return v_state; end if;
  if v_state->''absence'' <> ''null''::jsonb and (p_data->>''wait_token'') is distinct from (v_state->''absence''->>''wait_token'') then return v_state || jsonb_build_object(''ok'',false,''changed'',true); end if;');
-- Время ожидания не включает зарегистрированные интервалы отсутствия.
select pg_temp.absence_patch('gimmi_v156_private.response_compute(uuid)', $$extract(epoch from (select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
                                 and m2.created_at <= now()) - t.created_at) secs$$,
 $$gimmi_absence.work_seconds(p_seller,t.created_at,(select min(m2.created_at) from public.messages m2
                               where m2.offer_id = t.offer_id and m2.sender_id = p_seller and m2.created_at > t.created_at
                                 and m2.created_at <= now())) secs$$);
select pg_temp.absence_patch('gimmi_v156_private.response_compute(uuid)','extract(epoch from f.created_at - n.at) secs','gimmi_absence.work_seconds(p_seller,n.at,f.created_at) secs');
select pg_temp.absence_patch('gimmi_v156_private.response_compute(uuid)','c.asked < now() - interval ''48 hours''','gimmi_absence.work_seconds(p_seller,c.asked,now()) > 172800');
select pg_temp.absence_patch('gimmi_v151_trust.compute(uuid)','coalesce(extract(epoch from answered - asked), 1e9) secs','coalesce(gimmi_absence.work_seconds(p_seller,asked,answered), 1e9) secs');
select pg_temp.absence_patch('gimmi_v151_trust.compute(uuid)','asked < now() - interval ''48 hours''','gimmi_absence.work_seconds(p_seller,asked,now()) > 172800');
drop function pg_temp.absence_patch(regprocedure,text,text);
