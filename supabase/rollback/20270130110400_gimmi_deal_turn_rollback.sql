-- Откат 20270130110400_gimmi_deal_turn.sql: сделки в работе снова по дате выбора, поля turns и turn не отдаются.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;

select pg_temp.back('hochu_growth_private.deal_api(text, jsonb)',
  'select jsonb_build_object(''total'',(select count(*) from rows),''turns'',(select count(*) from rows where rows.turn),''items'',coalesce((select jsonb_agg(to_jsonb(page)) from page),''[]''::jsonb),''departed''',
  'select jsonb_build_object(''total'',(select count(*) from rows),''items'',coalesce((select jsonb_agg(to_jsonb(page)) from page),''[]''::jsonb),''departed''');

select pg_temp.back('hochu_growth_private.deal_api(text, jsonb)',
  'page as(select * from rows order by coalesce(rows.turn,false) desc,case when rows.turn is not null then rows.selected_at end,coalesce(rows.closed_at,rows.selected_at) desc,rows.id limit 30 offset off)',
  'page as(select * from rows order by coalesce(rows.closed_at,rows.selected_at) desc,rows.id limit 30 offset off)');

select pg_temp.back('hochu_growth_private.deal_api(text, jsonb)',
  'where _sql_rq.id=_sql_d.request_id) as photo,
     case when p->>''sort''=''turn'' and filter=''selected'' then gimmi_market.deal_turn(_sql_d.id,actor) end as turn -- аудит 119, п. 834
',
  'where _sql_rq.id=_sql_d.request_id) as photo
');

drop function if exists gimmi_market.deal_turn(uuid, uuid);
