-- Аудит 956/965/985/986: совместимость старых отметок лидера, отсутствие без подсказок, ограничение уборки и порции.
set local lock_timeout = '2s';
-- Старый выпуск не записывал возврат победителя, поэтому отметка прошлого лидера может быть устаревшей.
update hochu_auction_private.successor_notices s set is_leader=coalesce(s.offer_id=(
  select x.id from public.offers x where x.request_id=o.request_id and hochu_auction_private.counts(x.id,x.seller_id,r.buyer_id)
  order by x.price,x.created_at,x.id limit 1),false)
 from public.offers o join public.requests r on r.id=o.request_id
 where o.id=s.offer_id and exists(select from hochu_auction_private.auctions a where a.request_id=r.id and a.ends_at<=clock_timestamp());
create or replace function gimmi_reoffer.finish_stock() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 with due as materialized (
   select s.source from gimmi_reoffer.stock s join public.offers o on o.id=s.source
   where s.state='watch' and gimmi_absence.active(o.seller_id) is null and gimmi_reoffer.completed_since(s.source,s.changed_at)
   order by s.source limit 250 for update of s skip locked
 ), stopped as (
   update gimmi_reoffer.stock s set state='available',watch_until=null,changed_at=clock_timestamp() from due d where s.source=d.source returning s.source
 ), sent as (
   insert into public.notifications(recipient_id,request_id,offer_id,title,body)
   select o.seller_id,o.request_id,o.id,'Есть ещё такая вещь?','Предыдущая вещь продана. Если есть ещё одна, снова включи подбор.'
     from stopped d join public.offers o on o.id=d.source returning id
 ) select count(*) into n from sent;
 -- Метки показанного старше срока подписки и обычного срока желания не держим бесконечно.
 with old as (select source,request_id from gimmi_reoffer.seen where seen_at<now()-interval '90 days' order by seen_at limit 5000 for update skip locked)
 delete from gimmi_reoffer.seen s using old x where s.source=x.source and s.request_id=x.request_id;
 return n;
end $$;
create or replace function gimmi_digest.plan_slice(p_ids uuid[])
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' set jit='off' as $function$
  with cand as materialized (
    select c.seller_id, c.visit
      from (select ss.seller_id, gimmi_digest.last_visit(ss.seller_id) as visit
              from (select distinct s0.seller_id from public.seller_subscriptions s0 where s0.enabled and s0.seller_id=any(p_ids[1:200])) ss) c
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
