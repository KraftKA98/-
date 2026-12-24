-- ГИММИ 164.3.10 (аудит, п. 115): задача без работы пропускается, с работой и с неверным условием — запускается.
do $$
declare v text; s bigint; nx timestamptz; n integer;
begin
  update gimmi_ops_v151.tasks set enabled = false where name not like 't164g-%';
  insert into gimmi_ops_v151.tasks (name, fn, every, priority, next_run_at, guard) values
    ('t164g-idle', 'gimmi_ops_v151.cleanup()', interval '1 minute', 1, now() - interval '1 minute', 'false'),
    ('t164g-work', 'gimmi_ops_v151.cleanup()', interval '1 minute', 2, now() - interval '1 minute', 'exists (select 1)'),
    ('t164g-bad',  'gimmi_ops_v151.cleanup()', interval '1 minute', 3, now() - interval '1 minute', 'no_such_function_v164()');
  v := gimmi_ops_v151.claim_task(now());
  if v is distinct from 't164g-work' then raise exception 'FAIL первой должна быть взята задача с работой, взята %', v; end if;
  select skips, next_run_at into s, nx from gimmi_ops_v151.tasks where name = 't164g-idle';
  if s <> 1 or nx <= now() then raise exception 'FAIL пропуск не учтён: % %', s, nx; end if;
  if (select last_status from gimmi_ops_v151.tasks where name = 't164g-idle') = 'running' then raise exception 'FAIL пропущенная задача помечена запущенной'; end if;
  v := gimmi_ops_v151.claim_task(now());
  if v is distinct from 't164g-bad' then raise exception 'FAIL задача с неверным условием должна запускаться, взята %', v; end if;
  v := gimmi_ops_v151.claim_task(now());
  if v is not null then raise exception 'FAIL лишняя задача %', v; end if;
  select count(*) into n from gimmi_ops_v151.tasks where guard is not null and name not like 't164g-%';
  if n < 8 then raise exception 'FAIL условия заданы только у % задач', n; end if;
  raise exception using errcode = 'GM164', message = 'ok';
exception when sqlstate 'GM164' then
  raise notice 'ok ops_guard_v164';  -- всё сделанное в блоке откатано: рабочие задачи стенда не тронуты
end $$;
