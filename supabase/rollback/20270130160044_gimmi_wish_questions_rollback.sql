-- Только в одной транзакции (psql -v ON_ERROR_STOP=1 -1): после записи новых вариантов откат запрещён.
-- Старому клиенту оставляем совместимую базу; исправление вперёд, без стирания пользовательских отметок.
set local lock_timeout = '2s';
lock table public.requests in share row exclusive mode;
do $guard$
begin
  if exists (select 1 from public.requests where alt_options && array['time','provider']::text[]) then
    raise exception 'Откат 978 остановлен: сохранены новые варианты альтернатив; требуется совместимое исправление вперёд без удаления данных' using errcode = '55000';
  end if;
end $guard$;
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=replace(pg_get_functiondef(p_fn),E'\r',''); v_n int;
begin v_n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
 if v_n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,v_n; end if;
 execute replace(v_def,p_from,p_to);
end $$;
alter table public.requests drop constraint requests_alt_options_v117;
alter table public.requests add constraint requests_alt_options_v117 check (
  alt_options <@ array['color','model','brand','used','custom']::text[] and cardinality(alt_options)<=5 and array_position(alt_options,null) is null);
select pg_temp.patch('gimi_v117_private.request_alt_guard()',
  $a$array['color','model','brand','used','time','provider','custom']$a$,$a$array['color','model','brand','used','custom']$a$);
select pg_temp.patch('public.gimi_request_alternatives_v117(uuid,text[],text)',
  $a$array['color','model','brand','used','time','provider','custom']$a$,$a$array['color','model','brand','used','custom']$a$);
