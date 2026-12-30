-- Аудит 986: кэш ключей только по категории и пакетная запись порции.
set local lock_timeout = '2s';
create or replace function gimmi_digest.candidates() returns table(seller_id uuid,last_sent timestamptz,visit timestamptz)
language sql stable security definer set search_path='' set jit='off' as $$
 with categories as materialized (
   select distinct r.category from public.requests r where r.status='open' and not r.is_hidden and r.created_at>now()-interval '7 days'
 ), keys as materialized (
   select distinct unnest(public.gimmi_category_keys_v158(c.category)) as key from categories c
 ), sub as materialized (
   select distinct s.seller_id from public.seller_subscriptions s join keys k on k.key=s.category where s.enabled
 ), visits as materialized (
   select u.id as seller_id,greatest(u.created_at,u.last_sign_in_at,max(greatest(s.created_at,s.refreshed_at at time zone 'UTC'))) as visit
     from sub join auth.users u on u.id=sub.seller_id left join auth.sessions s on s.user_id=u.id
   group by u.id,u.created_at,u.last_sign_in_at
 ), history as (
   select v.seller_id,v.visit,max(d.sent_at) last_sent,count(*) filter(where d.sent_at>v.visit) since_visit
     from visits v left join gimmi_digest.sent d on d.user_id=v.seller_id
   where v.visit<now()-interval '7 days'
   group by v.seller_id,v.visit
 )
 select h.seller_id,h.last_sent,h.visit from history h
 where (h.last_sent is null or h.last_sent<=now()-interval '7 days'+interval '1 hour') and h.since_visit<3
   and not exists(select 1 from gimmi_push.prefs p where p.user_id=h.seller_id and not p.weekly)
   and not exists(select 1 from public.hochu_suspensions s where s.user_id=h.seller_id)
   and not exists(select 1 from hochu_deletion_private.jobs j where j.user_id=h.seller_id and j.stage<>'done')
$$;
create or replace function gimmi_digest.plan_slice(p_ids uuid[])
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' set jit='off' as $function$
  with visits as materialized (
    select u.id seller_id,greatest(u.created_at,u.last_sign_in_at,max(greatest(s.created_at,s.refreshed_at at time zone 'UTC'))) as visit
     from auth.users u left join auth.sessions s on s.user_id=u.id where u.id=any(p_ids[1:200])
     group by u.id,u.created_at,u.last_sign_in_at
  ), cand as materialized (
    select v.seller_id,v.visit from visits v
     where v.visit<now()-interval '7 days'
       and not exists(select 1 from gimmi_push.prefs p where p.user_id=v.seller_id and not p.weekly)
       and not exists(select 1 from gimmi_digest.sent d where d.user_id=v.seller_id and d.sent_at>now()-interval '7 days'+interval '1 hour')
       and (select count(*) from gimmi_digest.sent d where d.user_id=v.seller_id and d.sent_at>v.visit)<3
       and not exists(select 1 from public.hochu_suspensions x where x.user_id=v.seller_id)
       and not exists(select 1 from hochu_deletion_private.jobs j where j.user_id=v.seller_id and j.stage<>'done')
  ), subs as materialized (
    select s.seller_id,s.category,lower(btrim(s.city)) city,s.min_budget,s.max_budget
    from public.seller_subscriptions s join cand c on c.seller_id=s.seller_id where s.enabled
  ), wk0 as materialized (
    select r.id,r.buyer_id,lower(btrim(r.city)) city,r.budget,r.category
    from public.requests r where r.status='open' and not r.is_hidden and r.created_at>now()-interval '7 days'
  ), categories as materialized (
    select d.category,public.gimmi_category_keys_v158(d.category) as keys from (select distinct category from wk0) d
  ), wk as materialized (
    select w.id,w.buyer_id,w.city,w.budget,c.keys,not exists(select 1 from public.offers o where o.request_id=w.id) as unanswered
    from wk0 w join categories c on c.category=w.category
  ), wkk as (
    select w.id,w.buyer_id,w.city,w.budget,w.unanswered,k.key
    from wk w cross join lateral unnest(w.keys) k(key)
  ), pairs as (
    select distinct s.seller_id, w.id, w.unanswered
      from wkk w
      join subs s
        on s.category=w.key
       and (s.city='' or s.city=w.city)
       and (s.min_budget is null or w.budget >= s.min_budget) and (s.max_budget is null or w.budget <= s.max_budget)
     where s.seller_id <> w.buyer_id
       and not exists (select 1 from public.offers o where o.request_id = w.id and o.seller_id = s.seller_id)
       -- то же, что hochu_workspace_private.blocked(автор, продавец): блокировка в любую сторону или удаляемый аккаунт
       and not exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = w.buyer_id and b.other_id = s.seller_id)
       and not exists (select 1 from hochu_workspace_private.blocks b where b.owner_id = s.seller_id and b.other_id = w.buyer_id)
       and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = w.buyer_id)
       and not exists (select 1 from hochu_deletion_private.markers k where k.user_id = s.seller_id)
  )
  select p.seller_id, count(*)::integer, (count(*) filter (where p.unanswered))::integer,
         (select max(d.sent_at) from gimmi_digest.sent d where d.user_id = p.seller_id), c.visit
    from pairs p join cand c on c.seller_id = p.seller_id
   group by p.seller_id, c.visit
$function$;
create or replace function gimmi_digest.portion(p jsonb default '{}'::jsonb)
returns integer language plpgsql security definer set search_path = '' set jit='off' as $function$
declare n integer := 0; v_left integer; ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_digest.queue', 0));
  select coalesce(array_agg(x.user_id order by x.ord,x.user_id),'{}'::uuid[]) into ids
  from (select user_id,ord from gimmi_digest.queue order by ord,user_id limit 200) x;
  if cardinality(ids)=0 then return 0;end if;
  -- Считаем только эту порцию. Нулевые/неактуальные кандидаты удаляются и не заслоняют остальных.
  update gimmi_digest.queue set wishes=null,unanswered=null where user_id=any(ids);
  update gimmi_digest.queue t set wishes=p.wishes,unanswered=p.unanswered from gimmi_digest.plan_slice(ids) p where t.user_id=p.seller_id;
  delete from gimmi_digest.queue where user_id=any(ids) and wishes is null;
  -- Все записи этой порции одним запросом, но порядок и повторная проверка условий прежние.
  with ready as materialized (
    select q.* from gimmi_digest.queue q where q.user_id=any(ids)
      and not exists(select 1 from gimmi_digest.sent d where d.user_id=q.user_id and d.sent_at>now()-interval '7 days'+interval '1 hour')
      and not exists(select 1 from gimmi_push.prefs f where f.user_id=q.user_id and not f.weekly)
      and not exists(select 1 from public.hochu_suspensions x where x.user_id=q.user_id)
      and gimmi_digest.last_visit(q.user_id)<now()-interval '7 days'
      and (select count(*) from gimmi_digest.sent d where d.user_id=q.user_id and d.sent_at>gimmi_digest.last_visit(q.user_id))<3
      and not exists(select 1 from hochu_deletion_private.jobs j where j.user_id=q.user_id and j.stage<>'done')
    order by q.ord,q.user_id
  ), previous as (
    update public.notifications t set read_at=now() from gimmi_digest.sent d join ready r on r.user_id=d.user_id
    where t.id=d.notice_id and t.recipient_id=r.user_id and t.read_at is null
  ), notices as (
    insert into public.notifications(recipient_id,title,body)
    select r.user_id,'Неделя в твоих разделах',
      r.wishes||case when r.wishes%10=1 and r.wishes%100<>11 then ' новое желание' when r.wishes%10 between 2 and 4 and r.wishes%100 not between 12 and 14 then ' новых желания' else ' новых желаний' end
      ||' за неделю'||case when r.unanswered=0 then '' else ', без предложений — '||r.unanswered end||'. Открой подборку и ответь первым.'
      from ready r order by r.ord,r.user_id returning recipient_id,id
  ), written as (
    insert into gimmi_digest.sent(user_id,wishes,unanswered,notice_id)
    select r.user_id,r.wishes,r.unanswered,t.id from ready r join notices t on t.recipient_id=r.user_id
    order by r.ord,r.user_id returning user_id
  ) select count(*) into n from written;
  delete from gimmi_digest.queue where user_id=any(ids);
  select count(*) into v_left from gimmi_digest.queue;
  if v_left > 0 then
    perform gimmi_ops_v151.enqueue('digest', jsonb_build_object('left', v_left), now(),
                                   'digest:' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || ':' || v_left);
  end if;
  return n;
end $function$;
create or replace function gimmi_digest.run()
returns integer language plpgsql security definer set search_path = '' set jit='off' as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_digest.queue', 0));
  -- Кто вернулся за 48 часов после сводки. Задача идёт раз в сутки, поэтому захода между проверками она не пропустит.
  update gimmi_digest.sent d set returned_at = v.at
    from (select x.user_id,x.sent_at,greatest(u.created_at,u.last_sign_in_at,
            max(greatest(s.created_at,s.refreshed_at at time zone 'UTC'))) as at
          from gimmi_digest.sent x join auth.users u on u.id=x.user_id left join auth.sessions s on s.user_id=x.user_id
         where x.returned_at is null and x.sent_at > now()-interval '3 days'
         group by x.user_id,x.sent_at,u.created_at,u.last_sign_in_at) v
   where d.user_id = v.user_id and d.sent_at = v.sent_at and v.at > d.sent_at and v.at <= d.sent_at + interval '48 hours';
  delete from gimmi_digest.sent where sent_at < now() - interval '1 year';

  -- План заново каждый день: вчерашний остаток (если порции не успели) пересчитывается со свежими числами.
  delete from gimmi_digest.queue;
  insert into gimmi_digest.queue (user_id, wishes, unanswered, ord)
  select p.seller_id,null,null,
         row_number() over (order by p.last_sent nulls first, p.visit desc, p.seller_id)
    from gimmi_digest.candidates() p;
  return gimmi_digest.portion('{}'::jsonb);
end $function$;
