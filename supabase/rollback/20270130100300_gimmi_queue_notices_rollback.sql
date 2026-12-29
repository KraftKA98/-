-- Откат 20270130100300_gimmi_queue_notices.sql: новый спор и обжалование снова видны только в списках модератора. Уже пришедшие уведомления остаются.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_safety_v151(text,jsonb)', $a$    perform gimmi_v151_safety.log(v_q.id, null, 'appeal', null, v_q.rules, v_q.kind, v_id, v_text);
    perform gimmi_ops_v151.enqueue('outbox:queue', pg_catalog.jsonb_build_object('queue', 'appeals', 'id', v_q.id), now(), 'queue:appeals:' || v_q.id || ':' || (v_q.appeal_count + 1)); -- аудит 119, п. 846
$a$, $a$    perform gimmi_v151_safety.log(v_q.id, null, 'appeal', null, v_q.rules, v_q.kind, v_id, v_text);
$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$opened_by=actor,reason=body,reopened=reopened+1 where cases.id=c.id;
     perform gimmi_ops_v151.enqueue('outbox:queue',jsonb_build_object('queue','cases','id',c.id),now(),'queue:cases:'||c.id||':'||(c.reopened+1)); -- п. 846
$a$, $a$opened_by=actor,reason=body,reopened=reopened+1 where cases.id=c.id;
$a$);
select pg_temp.back('hochu_growth_private.deal_api(text,jsonb)', $a$   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then
    perform gimmi_ops_v151.enqueue('outbox:queue',jsonb_build_object('queue','cases','id',_sql_c.id),now(),'queue:cases:'||_sql_c.id||':0') from hochu_growth_private.cases _sql_c where _sql_c.deal_id=id; -- аудит 119, п. 846
    insert into$a$, $a$   insert into hochu_growth_private.cases(deal_id,opened_by,reason) values(id,actor,body) on conflict(deal_id) do nothing;
   if found then insert into$a$);
select pg_temp.back('gimmi_outbox.notice_kind(text)', $a$    when p_title ~ '^Споры (без движения|ждут разбора)' then 'cases'
    when p_title ~ '^Обжалования ждут разбора' then 'appeals'
$a$, $a$    when p_title ~ '^Споры без движения' then 'cases'
$a$);
delete from gimmi_ops_v151.jobs where kind = 'outbox:queue';
delete from gimmi_ops_v151.handlers where kind = 'outbox:queue';
drop function gimmi_moderation.queue_notify(jsonb);
