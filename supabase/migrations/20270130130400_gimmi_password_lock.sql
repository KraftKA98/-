-- Аудит 164.3.118, п. 857: пять неверных паролей за 15 минут — при любом способе отправки.
-- Было: попытки считались без замка, и 30 запросов в один миг все видели «попыток ещё мало» (33 проверки вместо 5).
-- Стало: перед подсчётом берётся замок на человека, как в поддержке и чёрном списке: попытки одного человека идут по одной.
-- Откат: supabase/rollback/20270130130400_gimmi_password_lock_rollback.sql
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_password_check(text)',
  $q$  perform gimi_v144_private.require_aal2();
$q$,
  $q$  perform gimi_v144_private.require_aal2();
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text || ':password', 0));   -- п. 857: попытки — по одной
$q$);
