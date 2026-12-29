-- Откат 20270130120500_gimmi_crowd_price_moves.sql. История правок цены удаляется: до этой миграции её не было, людей в ней нет.
set lock_timeout = '5s';
delete from gimmi_ops_v151.jobs j where j.kind = 'outbox:crowd' and j.payload ->> 'event' = 'price' and j.status in ('pending', 'failed');
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) > 0 then execute replace(v_def, p_from, p_to); end if;
end $function$;
select pg_temp.back('hochu_crowd_media_private.row_json(public.hochu_crowd_campaigns_v200,boolean)', E' ''price_moves'',case when details then coalesce((select jsonb_agg(jsonb_build_object(''bid'',x.bid_id,''was'',x.was,''price'',x.price,''at'',x.at) order by x.id desc) from (select distinct on(m.bid_id) m.* from gimmi_crowd.price_moves m join live b on b.id=m.bid_id and b.state in(''ok'',''low'') where m.campaign_id=c.id order by m.bid_id,m.id desc) x),''[]''::jsonb) else ''[]''::jsonb end,\n ''done'',exists(',
  E' ''done'',exists(');
select pg_temp.back('gimmi_crowd.notify_group(jsonb)', E'  elsif p->>''event'' = ''price'' then\n    return gimmi_crowd.price_tell(c.id);  -- п. 842\n  elsif p->>''event'' = ''late'' then\n',
  E'  elsif p->>''event'' = ''late'' then\n');
select pg_temp.back('public.hochu_crowd_price_change_v203(uuid,numeric)', E'  UPDATE gimmi_crowd.price_news n SET known = v_bid.unit_price WHERE n.campaign_id = p_campaign_id;  -- п. 842: об этой цене говорим здесь\n  WITH sent AS (\n',
  E'  WITH sent AS (\n');
select pg_temp.back('public.hochu_crowd_bid_v200(uuid,integer,numeric,text)', E'    perform gimmi_crowd.price_moved(v_campaign, v_old.id, v_old.unit_price);  -- п. 842\n    perform gimmi_crowd.late(v_campaign, v_old.id);\n    return v_old.id;',
  E'    perform gimmi_crowd.late(v_campaign, v_old.id);\n    return v_old.id;');
drop function gimmi_crowd.price_tell(uuid);
drop function gimmi_crowd.price_moved(public.hochu_crowd_campaigns_v200, uuid, numeric);
drop function gimmi_crowd.best_price(public.hochu_crowd_campaigns_v200, uuid, numeric);
drop table gimmi_crowd.price_news;
drop table gimmi_crowd.price_moves;
