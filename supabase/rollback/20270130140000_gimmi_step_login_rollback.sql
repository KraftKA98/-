-- Откат п. 862. Строки двух новых шагов прежняя проверка таблицы не пропустит, поэтому их суммы удаляются (людей в них нет).
set local lock_timeout = '2s';
create or replace function pg_temp.back(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', '');
begin
  if position(p_from in v_def) = 0 then return; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.back('public.gimmi_step(text[], text, text, text, text, text)',
  $b$'asked', 'login', 'signup', 'publish', 'chat'$b$, $a$'asked', 'publish', 'chat'$a$);
delete from gimmi_growth.steps where step in ('login', 'signup');
alter table gimmi_growth.steps drop constraint steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check
  check (step in ('open', 'look', 'form', 'ask', 'asked', 'publish', 'chat', 'offer', 'choose', 'share', 'shared'));
