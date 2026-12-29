-- Откат п. 819: состояние аккаунта — без отметки об удалении. Сайт на потерянный ответ скажет проверить связь и открыть его позже.
set local lock_timeout = '2s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) = 0 then return; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.back('public.gimmi_account_state()', E' ||\n    case when hochu_deletion_private.allowed() then \'{}\'::jsonb else jsonb_build_object(\'deleting\', true) end\n  end', E'\n  end');
