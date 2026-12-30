-- 963: NULL в ответе «Договоримся в чате» не означает согласие с невиденным ответом.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimi_v122_private.deal_way(uuid,uuid,jsonb)',
 $$v_final := v_answer = 'accept' or v_new = c.new_description or (not v_buyer and v_ask ->> 'way' = 'ship' and v_ask ->> 'cost' is null and v_cost = 0);$$,
 $$v_final := coalesce(v_answer = 'accept' or v_new = c.new_description or (not v_buyer and v_ask ->> 'way' = 'ship' and v_ask ->> 'cost' is null and v_cost = 0),false);$$);
