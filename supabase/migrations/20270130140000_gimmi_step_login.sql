-- Аудит 164.3.119, п. 862: в счётчике шагов — вход и регистрация между формой желания и публикацией.
--   login  — показано окно входа;
--   signup — создан новый аккаунт (повторная регистрация на занятую почту не считается).
-- Как и остальные шаги, это только суммы «день, шаг, устройство, источник — сколько раз» и только у тех, кто разрешил аналитику.
-- Новых отказов нет: незнакомый шаг функция молча пропускает, поэтому уже выложенная страница работает как раньше,
-- а новая страница до этой миграции просто не увидит двух новых строк.
set local lock_timeout = '2s';

alter table gimmi_growth.steps drop constraint steps_step_check;
alter table gimmi_growth.steps add constraint steps_step_check
  check (step in ('open', 'look', 'form', 'ask', 'asked', 'login', 'signup', 'publish', 'chat', 'offer', 'choose', 'share', 'shared'));

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimmi_step(text[], text, text, text, text, text)',
  $a$'asked', 'publish', 'chat'$a$, $b$'asked', 'login', 'signup', 'publish', 'chat'$b$);
