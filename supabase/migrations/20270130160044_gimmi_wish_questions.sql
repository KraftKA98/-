-- 978: принять новые варианты альтернатив; прежние ключи не переписываем.
set local lock_timeout = '2s';
alter table public.requests drop constraint requests_alt_options_v117;
alter table public.requests add constraint requests_alt_options_v117 check (
 alt_options <@ array['color','model','brand','used','time','provider','custom']::text[]
 and cardinality(alt_options)<=7 and array_position(alt_options,null) is null);
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimi_v117_private.request_alt_guard()',
 $$array['color','model','brand','used','custom']$$,
 $$array['color','model','brand','used','time','provider','custom']$$);
select pg_temp.patch('public.gimi_request_alternatives_v117(uuid,text[],text)',
 $$array['color','model','brand','used','custom']$$,
 $$array['color','model','brand','used','time','provider','custom']$$);
