set local lock_timeout = '2s';
-- Очередь — промежуточный план, следующая задача построит заново по прежнему правилу.
delete from gimmi_digest.queue;
alter table gimmi_digest.queue alter column wishes set not null,alter column unanswered set not null;
create or replace function gimmi_digest.portion(p jsonb default '{}'::jsonb)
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
drop function gimmi_digest.plan_slice(uuid[]);
drop function gimmi_digest.candidates();
