-- Откат п. 115: задачи снова запускаются по расписанию без проверки работы.
create or replace function gimmi_ops_v151.claim_task(p_now timestamptz)
returns text language sql set search_path = '' as $$
  update gimmi_ops_v151.tasks t set last_status = 'running', last_started_at = clock_timestamp()
  where t.name = (select x.name from gimmi_ops_v151.tasks x
                  where x.enabled and x.next_run_at <= p_now and x.last_status is distinct from 'running'
                  order by x.priority, x.next_run_at, x.name limit 1 for update skip locked)
  returning t.name
$$;
revoke all on function gimmi_ops_v151.claim_task(timestamptz) from public, anon, authenticated;
alter table gimmi_ops_v151.tasks drop column if exists guard;
alter table gimmi_ops_v151.tasks drop column if exists skips;
