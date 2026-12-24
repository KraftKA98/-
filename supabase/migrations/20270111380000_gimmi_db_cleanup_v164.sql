-- ГИММИ 164.2.2 — служебная чистка базы по аудиту (пункты 116, 118, 120, 138). Данные пользователей не затрагиваются.

-- п. 118: точный дубль индекса и индекс к внешнему ключу.
drop index if exists gimmi_pure.bids_seller_idx_v156;
create index if not exists marks_owner_idx on gimi_v147_private.marks (owner_id);

-- п. 120: RLS на таблицах закрытых схем. Политик нет: доступ остаётся только у функций security definer.
alter table gimmi_ctl157_private.concierge_log enable row level security;
alter table gimmi_mail157_private.outbox enable row level security;
alter table gimmi_mailpref157_private.prefs enable row level security;
alter table gimmi_own157_private.settings enable row level security;
alter table gimmi_trade157_private.estimates enable row level security;
alter table gimmi_trade157_private.wishes enable row level security;
alter table gimmi_v157_private.guest_view_rate enable row level security;

-- п. 116: выключенные задания pg_cron, перенесённые в диспетчер gimmi_ops_v151, снимаются с расписания.
do $$
declare j record;
begin
  if to_regclass('cron.job') is null then return; end if;
  for j in select jobid, jobname from cron.job c where not c.active
             and exists (select 1 from gimmi_ops_v151.tasks t where t.source_cron = c.jobname)
  loop perform cron.unschedule(j.jobid); end loop;
end $$;

-- п. 138: проверочная схема hochu_test (пустые таблицы, на сайте не используется) удаляется.
do $$
declare n bigint := 0; t record; k bigint;
begin
  if to_regnamespace('hochu_test') is null then return; end if;
  for t in select c.oid::regclass as rel from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'hochu_test' and c.relkind = 'r'
  loop execute 'select count(*) from ' || t.rel into k; n := n + k; end loop;
  if n > 0 then raise exception 'hochu_test не пуста (% строк): удаление отменено', n; end if;
  drop schema hochu_test cascade;
end $$;
delete from gimmi_core.personal_exceptions where table_name like 'hochu\_test.%';
delete from gimmi_core.modules where schema_name = 'hochu_test';
