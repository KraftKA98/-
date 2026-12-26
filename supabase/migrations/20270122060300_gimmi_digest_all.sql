-- ГИММИ · новый аудит, п. 554: недельная сводка доходит до всех, кому есть что написать.
--
-- Было: gimmi_digest.run() брал первых 500 продавцов (кто заходил позже всех), для каждого отдельным запросом считал
-- новые желания и молча пропускал тех, у кого их нет. Пропущенные никуда не записывались — назавтра выбирались те же
-- 500, и продавцы за их пределами сводку не получали никогда.
--
-- Стало:
--   1) новые желания считаются одним запросом сразу для всех (gimmi_digest.plan), в план попадают только те,
--      кому есть что написать;
--   2) порядок — кто дольше всех не получал сводку (не получавшие ни разу — первыми);
--   3) отправка порциями по 200: первая — сразу, остальные — заданиями диспетчера низкой важности (вид digest);
--      порция начинает с того места, где остановилась предыдущая;
--   4) правила согласия, «стоп после трёх» и отключение не меняются; текст сводки прежний.

-- 1. План на сегодня: кому и с какими числами. Строка удаляется при отправке и вместе с аккаунтом.
create table gimmi_digest.queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  wishes integer not null check (wishes > 0),
  unanswered integer not null check (unanswered >= 0),
  ord integer not null,
  planned_at timestamptz not null default now()
);
comment on table gimmi_digest.queue is
  'Недельная сводка: кому осталось отправить сегодня (числа посчитаны одним запросом, ord — очередь: кто дольше не получал сводку)';
create index queue_ord on gimmi_digest.queue (ord);
alter table gimmi_digest.queue enable row level security;
revoke all on gimmi_digest.queue from public, anon, authenticated;

-- 2. Кому сегодня положена сводка и сколько в ней желаний — одним запросом для всех.
-- Условия те же, что были в run() (кто не заходил 7 дней, не отключил сводку, не получал её на этой неделе,
-- получил меньше трёх подряд, не ограничен и не удаляется) и в week() (какие желания считаются новыми для продавца).
create function gimmi_digest.plan()
returns table (seller_id uuid, wishes integer, unanswered integer, last_sent timestamptz, visit timestamptz)
language sql stable security definer set search_path = '' as $function$
  with cand as materialized (
    select c.seller_id, c.visit
      from (select ss.seller_id, gimmi_digest.last_visit(ss.seller_id) as visit
              from (select distinct s0.seller_id from public.seller_subscriptions s0 where s0.enabled) ss) c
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
revoke all on function gimmi_digest.plan() from public, anon, authenticated;

-- 3. Одна порция: до 200 человек из плана по очереди. Осталось — ставит следующее задание.
create function gimmi_digest.portion(p jsonb default '{}'::jsonb)
returns integer language plpgsql security definer set search_path = '' as $function$
declare q gimmi_digest.queue; n integer := 0; v_notice uuid; v_left integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_digest.queue', 0));
  for q in select * from gimmi_digest.queue order by ord, user_id limit 200 loop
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
revoke all on function gimmi_digest.portion(jsonb) from public, anon, authenticated;

insert into gimmi_ops_v151.handlers (kind, fn, timeout, priority, max_attempts)
values ('digest', 'gimmi_digest.portion(jsonb)', interval '55 seconds', 90, 3)
on conflict (kind) do update set fn = excluded.fn, timeout = excluded.timeout, priority = excluded.priority, max_attempts = excluded.max_attempts;

-- 4. Ежедневная задача: отметки о возвращении — как раньше; затем план на всех и первая порция.
create or replace function gimmi_digest.run()
returns integer language plpgsql security definer set search_path = '' as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('gimmi_digest.queue', 0));
  -- Кто вернулся за 48 часов после сводки. Задача идёт раз в сутки, поэтому захода между проверками она не пропустит.
  update gimmi_digest.sent d set returned_at = v.at
    from (select x.user_id, x.sent_at, gimmi_digest.last_visit(x.user_id) as at from gimmi_digest.sent x
           where x.returned_at is null and x.sent_at > now() - interval '3 days') v
   where d.user_id = v.user_id and d.sent_at = v.sent_at and v.at > d.sent_at and v.at <= d.sent_at + interval '48 hours';
  delete from gimmi_digest.sent where sent_at < now() - interval '1 year';

  -- План заново каждый день: вчерашний остаток (если порции не успели) пересчитывается со свежими числами.
  delete from gimmi_digest.queue;
  insert into gimmi_digest.queue (user_id, wishes, unanswered, ord)
  select p.seller_id, p.wishes, p.unanswered,
         row_number() over (order by p.last_sent nulls first, p.visit desc, p.seller_id)
    from gimmi_digest.plan() p;
  return gimmi_digest.portion('{}'::jsonb);
end $function$;
revoke all on function gimmi_digest.run() from public, anon, authenticated;
