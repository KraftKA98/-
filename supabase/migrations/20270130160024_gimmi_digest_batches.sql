-- Аудит 66, п. 986: очередь лёгких кандидатов; пересечение желаний и подписок только для следующих 200.
set local lock_timeout = '2s';
alter table gimmi_digest.queue alter column wishes drop not null,alter column unanswered drop not null;
create function gimmi_digest.candidates() returns table(seller_id uuid,last_sent timestamptz,visit timestamptz)
language sql stable security definer set search_path='' set jit='off' as $$
 with keys as materialized (
   select distinct unnest(public.gimmi_category_keys_v158(r.category)) as key
   from public.requests r where r.status='open' and not r.is_hidden and r.created_at>now()-interval '7 days'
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
revoke all on function gimmi_digest.candidates() from public,anon,authenticated;
create function gimmi_digest.plan_slice(p_ids uuid[])
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' set jit='off' as $function$
  with cand as materialized (
    select c.seller_id, c.visit
      from (select ss.seller_id, gimmi_digest.last_visit(ss.seller_id) as visit
              from (select distinct s0.seller_id from public.seller_subscriptions s0 where s0.enabled and s0.seller_id=any(p_ids)) ss) c
     where c.visit < now() - interval '7 days'
       and not exists (select 1 from gimmi_push.prefs p where p.user_id = c.seller_id and not p.weekly)
       and not exists (select 1 from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > now() - interval '7 days' + interval '1 hour')
       and (select count(*) from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > c.visit) < 3
       and not exists (select 1 from public.hochu_suspensions x where x.user_id = c.seller_id)
       and not exists (select 1 from hochu_deletion_private.jobs j where j.user_id = c.seller_id and j.stage <> 'done')
  ), wk as materialized (
    -- Желания недели; разделы-синонимы и «есть ли предложения» — один раз на желание.
    select r.id, r.buyer_id, r.city, r.budget, public.gimmi_category_keys_v158(r.category) as keys,
           not exists (select 1 from public.offers o where o.request_id = r.id) as unanswered
      from public.requests r
     where r.status = 'open' and not r.is_hidden and r.created_at > now() - interval '7 days'
  ), wkk as (
    -- По строке на раздел-синоним: тогда подписки присоединяются по равенству раздела, а не перебором «каждый с каждым».
    select w.id, w.buyer_id, w.city, w.budget, w.unanswered, k.key
      from wk w cross join lateral unnest(w.keys) as k(key)
  ), pairs as (
    select distinct s.seller_id, w.id, w.unanswered
      from wkk w
      join public.seller_subscriptions s
        on s.enabled and s.category = w.key
       and (s.city = '' or lower(btrim(s.city)) = lower(btrim(w.city)))
       and (s.min_budget is null or w.budget >= s.min_budget) and (s.max_budget is null or w.budget <= s.max_budget)
      join cand c on c.seller_id = s.seller_id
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
revoke all on function gimmi_digest.plan_slice(uuid[]) from public,anon,authenticated;
create or replace function gimmi_digest.portion(p jsonb default '{}'::jsonb)
returns integer language plpgsql security definer set search_path = '' as $function$
declare q gimmi_digest.queue; n integer := 0; v_notice uuid; v_left integer; ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_digest.queue', 0));
  select coalesce(array_agg(x.user_id order by x.ord,x.user_id),'{}'::uuid[]) into ids
  from (select user_id,ord from gimmi_digest.queue order by ord,user_id limit 200) x;
  if cardinality(ids)=0 then return 0;end if;
  -- Считаем только эту порцию. Нулевые/неактуальные кандидаты удаляются и не заслоняют остальных.
  update gimmi_digest.queue set wishes=null,unanswered=null where user_id=any(ids);
  update gimmi_digest.queue t set wishes=p.wishes,unanswered=p.unanswered from gimmi_digest.plan_slice(ids) p where t.user_id=p.seller_id;
  delete from gimmi_digest.queue where user_id=any(ids) and wishes is null;
  for q in select * from gimmi_digest.queue where user_id=any(ids) order by ord, user_id loop
    delete from gimmi_digest.queue where user_id = q.user_id;
    -- Между планом и отправкой человек мог зайти, отключить сводку, попасть под ограничение или получить сводку
    -- другим проходом (повтор задания) — тогда не пишем.
    continue when exists (select 1 from gimmi_digest.sent d where d.user_id = q.user_id and d.sent_at > now() - interval '7 days' + interval '1 hour')
               or exists (select 1 from gimmi_push.prefs f where f.user_id = q.user_id and not f.weekly)
               or exists (select 1 from public.hochu_suspensions x where x.user_id = q.user_id)
               or gimmi_digest.last_visit(q.user_id) >= now() - interval '7 days';
    -- В колокольчике — только последняя сводка: прошлая, если её не открыли, считается прочитанной.
    update public.notifications t set read_at = now() where t.recipient_id = q.user_id and t.read_at is null
       and t.id in (select d.notice_id from gimmi_digest.sent d where d.user_id = q.user_id);
    insert into public.notifications (recipient_id, title, body)
    values (q.user_id, 'Неделя в твоих разделах',
      q.wishes || case when q.wishes % 10 = 1 and q.wishes % 100 <> 11 then ' новое желание' when q.wishes % 10 between 2 and 4 and q.wishes % 100 not between 12 and 14 then ' новых желания' else ' новых желаний' end
      || ' за неделю' || case when q.unanswered = 0 then '' else ', без предложений — ' || q.unanswered end || '. Открой подборку и ответь первым.')
    returning id into v_notice;
    insert into gimmi_digest.sent (user_id, wishes, unanswered, notice_id) values (q.user_id, q.wishes, q.unanswered, v_notice);
    n := n + 1;
  end loop;
  select count(*) into v_left from gimmi_digest.queue;
  if v_left > 0 then
    perform gimmi_ops_v151.enqueue('digest', jsonb_build_object('left', v_left), now(),
                                   'digest:' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || ':' || v_left);
  end if;
  return n;
end $function$;
create or replace function gimmi_digest.run()
returns integer language plpgsql security definer set search_path = '' as $function$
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
