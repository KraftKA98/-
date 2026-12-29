-- Аудит 119, п. 819: ответ на удаление аккаунта может потеряться вместе со связью. Сайт спрашивает, что с аккаунтом на самом деле,
-- и не говорит «не удалось» про уже начатое удаление. gimmi_account_state() — по-прежнему только про себя — теперь добавляет
-- deleting: true, когда заявка на удаление принята. В остальных случаях ответ прежний; старый сайт новое поле не читает.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

select pg_temp.patch('public.gimmi_account_state()', E'jsonb_build_object(\'restricted\', false))\n  end',
  E'jsonb_build_object(\'restricted\', false)) ||\n    case when hochu_deletion_private.allowed() then \'{}\'::jsonb else jsonb_build_object(\'deleting\', true) end\n  end');
