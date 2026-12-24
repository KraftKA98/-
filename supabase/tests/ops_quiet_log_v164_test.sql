-- ГИММИ 164.3.8 (аудит, п. 121): холостой запуск задачи не пишется в журнал, полезный и ошибочный — пишутся.
create or replace function gimmi_ops_v151.t164_idle() returns integer language sql as $$ select 0 $$;
create or replace function gimmi_ops_v151.t164_work() returns integer language sql as $$ select 3 $$;
create or replace function gimmi_ops_v151.t164_fail() returns integer language plpgsql as $$ begin raise exception 'проверка'; end $$;
do $$
declare n integer; r bigint;
begin
  insert into gimmi_ops_v151.tasks (name, fn, every, enabled) values
    ('t164-idle', 'gimmi_ops_v151.t164_idle()', interval '1 day', false),
    ('t164-work', 'gimmi_ops_v151.t164_work()', interval '1 day', false),
    ('t164-fail', 'gimmi_ops_v151.t164_fail()', interval '1 day', false);
  perform gimmi_ops_v151.run_task('t164-idle', now());
  perform gimmi_ops_v151.run_task('t164-work', now());
  perform gimmi_ops_v151.run_task('t164-fail', now());
  select count(*) into n from gimmi_ops_v151.log where name = 't164-idle';
  select runs into r from gimmi_ops_v151.tasks where name = 't164-idle';
  if n <> 0 or r <> 1 then raise exception 'FAIL холостой запуск: строк %, счётчик %', n, r; end if;
  select count(*) into n from gimmi_ops_v151.log where name = 't164-work' and status = 'ok' and result = '3';
  if n <> 1 then raise exception 'FAIL полезный запуск не записан'; end if;
  select count(*) into n from gimmi_ops_v151.log where name = 't164-fail' and status = 'error';
  if n <> 1 then raise exception 'FAIL ошибка не записана'; end if;
  delete from gimmi_ops_v151.log where name like 't164-%';
  delete from gimmi_ops_v151.alerts where key like 'task:t164-%';
  delete from gimmi_ops_v151.tasks where name like 't164-%';
  raise notice 'ok ops_quiet_log_v164';
end $$;
drop function gimmi_ops_v151.t164_idle(); drop function gimmi_ops_v151.t164_work(); drop function gimmi_ops_v151.t164_fail();
