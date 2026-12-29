-- Откат 20270130130400_gimmi_password_lock.sql: подсчёт попыток без замка.
set lock_timeout = '5s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
begin
  execute replace(replace(pg_get_functiondef(p_fn), E'\r', ''), p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_password_check(text)',
  $q$  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text || ':password', 0));   -- п. 857: попытки — по одной
$q$, '');
