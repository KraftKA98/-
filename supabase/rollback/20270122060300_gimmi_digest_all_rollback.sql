-- Откат 20270122060300_gimmi_digest_all.sql (новый аудит, п. 554): недельная сводка — прежним проходом по первым 500.
-- План и задания порций удаляются: это очередь на сегодня, отметки об отправленном (gimmi_digest.sent) остаются.
delete from gimmi_ops_v151.jobs where kind = 'digest' and status in ('pending', 'failed');
delete from gimmi_ops_v151.handlers where kind = 'digest';

CREATE OR REPLACE FUNCTION gimmi_digest.run()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s record; w record; n integer := 0; v_notice uuid;
begin
  -- Кто вернулся за 48 часов после сводки. Задача идёт раз в сутки, поэтому захода между проверками она не пропустит.
  update gimmi_digest.sent d set returned_at = v.at
    from (select x.user_id, x.sent_at, gimmi_digest.last_visit(x.user_id) as at from gimmi_digest.sent x
           where x.returned_at is null and x.sent_at > now() - interval '3 days') v
   where d.user_id = v.user_id and d.sent_at = v.sent_at and v.at > d.sent_at and v.at <= d.sent_at + interval '48 hours';
  delete from gimmi_digest.sent where sent_at < now() - interval '1 year';

  for s in
    select c.seller_id, c.visit from (
      select distinct ss.seller_id, gimmi_digest.last_visit(ss.seller_id) as visit from public.seller_subscriptions ss where ss.enabled) c
     where c.visit < now() - interval '7 days'
       and not exists (select 1 from gimmi_push.prefs p where p.user_id = c.seller_id and not p.weekly)
       and not exists (select 1 from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > now() - interval '7 days' + interval '1 hour')
       and (select count(*) from gimmi_digest.sent d where d.user_id = c.seller_id and d.sent_at > c.visit) < 3
       and not exists (select 1 from public.hochu_suspensions x where x.user_id = c.seller_id)
       and not exists (select 1 from hochu_deletion_private.jobs j where j.user_id = c.seller_id and j.stage <> 'done')
     order by c.visit desc limit 500
  loop
    select * into w from gimmi_digest.week(s.seller_id);
    if coalesce(w.wishes, 0) = 0 then continue; end if;
    -- В колокольчике — только последняя сводка: прошлая, если её не открыли, считается прочитанной.
    update public.notifications t set read_at = now() where t.recipient_id = s.seller_id and t.read_at is null
       and t.id in (select d.notice_id from gimmi_digest.sent d where d.user_id = s.seller_id);
    insert into public.notifications (recipient_id, title, body)
    values (s.seller_id, 'Неделя в твоих разделах',
      w.wishes || case when w.wishes % 10 = 1 and w.wishes % 100 <> 11 then ' новое желание' when w.wishes % 10 between 2 and 4 and w.wishes % 100 not between 12 and 14 then ' новых желания' else ' новых желаний' end
      || ' за неделю' || case when w.unanswered = 0 then '' else ', без предложений — ' || w.unanswered end || '. Открой подборку и ответь первым.')
    returning id into v_notice;
    insert into gimmi_digest.sent (user_id, wishes, unanswered, notice_id) values (s.seller_id, w.wishes, w.unanswered, v_notice);
    n := n + 1;
  end loop;
  return n;
end $function$
;

revoke all on function gimmi_digest.run() from public, anon, authenticated;

drop function if exists gimmi_digest.portion(jsonb);
drop function if exists gimmi_digest.plan();
drop table if exists gimmi_digest.queue;
