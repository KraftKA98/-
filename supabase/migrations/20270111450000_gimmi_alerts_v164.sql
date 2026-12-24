-- Аудит, п. 134: владелец получает уведомление о событиях безопасности, а не ищет их в журналах.
-- Пороги и перечень событий описаны в docs/security-alerts-v164.md.

create schema if not exists gimmi_alerts;
revoke all on schema gimmi_alerts from public, anon, authenticated;
insert into gimmi_core.modules (schema_name, domain, deletion, title)
values ('gimmi_alerts', 'ops', 'none', 'Оповещения владельца о событиях безопасности')
on conflict (schema_name) do nothing;

-- Служебные отметки: до какого момента журналы просмотрены, когда был последний сигнал каждого вида.
create table if not exists gimmi_alerts.state (
  key text primary key,
  at timestamptz not null default now(),
  mark text
);
alter table gimmi_alerts.state enable row level security;
revoke all on gimmi_alerts.state from public, anon, authenticated;

create or replace function gimmi_alerts.tell(p_title text, p_body text, p_skip uuid default null)
returns void language sql security definer set search_path = '' as $fn$
  insert into public.notifications (recipient_id, title, body)
  select o.user_id, left(p_title, 120), left(p_body, 500) from public.hochu_owners o where o.user_id is distinct from p_skip;
$fn$;

create or replace function gimmi_alerts.scan()
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  v_now constant timestamptz := clock_timestamp();
  since timestamptz; told integer := 0; r record; c integer; c2 integer; c3 integer; c4 integer;
  roles text; roles_was text; last_at timestamptz;
begin
  select md5(coalesce(string_agg(x, ',' order by x), '')) || '|' ||
         (select count(*) from public.hochu_admins) || '|' || (select count(*) from public.hochu_owners)
    into roles
    from (select 'a' || user_id as x from public.hochu_admins union all select 'o' || user_id from public.hochu_owners) s;

  select at into since from gimmi_alerts.state where key = 'cursor';
  if not found then
    -- первый запуск: запоминаем текущее состояние, о прошлом не сообщаем
    insert into gimmi_alerts.state (key, at, mark) values ('cursor', v_now, null), ('roles', v_now, roles), ('weekly', v_now, null)
    on conflict (key) do nothing;
    return 0;
  end if;

  -- 1. Состав администраторов и владельцев
  select mark into roles_was from gimmi_alerts.state where key = 'roles';
  if roles_was is distinct from roles then
    perform gimmi_alerts.tell('Изменился состав администраторов',
      'Администраторов: ' || coalesce(split_part(roles_was, '|', 2), '?') || ' → ' || split_part(roles, '|', 2)
      || ', владельцев: ' || coalesce(split_part(roles_was, '|', 3), '?') || ' → ' || split_part(roles, '|', 3)
      || '. Если это не ты — проверь «Панель владельца» и смени пароль.');
    insert into gimmi_alerts.state (key, at, mark) values ('roles', v_now, roles)
    on conflict (key) do update set at = excluded.at, mark = excluded.mark;
    told := told + 1;
  end if;

  -- 2. Переключатели функций (тому, кто переключил сам, не пишем)
  for r in select f.key, f.enabled, f.actor from gimmi_v156_private.flag_log f where f.at > since and f.at <= v_now order by f.id limit 20 loop
    perform gimmi_alerts.tell('Изменён переключатель',
      '«' || r.key || '» теперь ' || case when r.enabled then 'включён' else 'выключен' end || '. Журнал — в «Панели владельца».', r.actor);
    told := told + 1;
  end loop;

  -- 3. Блокировки пользователей
  select count(*) into c from public.hochu_suspensions s where s.created_at > since and s.created_at <= v_now;
  if c > 0 then
    perform gimmi_alerts.tell('Заблокирован пользователь', 'Новых блокировок: ' || c || '. Причины — в «Модерации».');
    told := told + 1;
  end if;

  -- 4. Всплеск регистраций: 20 и больше за час, не чаще сигнала в 6 часов
  select count(*) into c from auth.users u where u.created_at > v_now - interval '1 hour';
  select at into last_at from gimmi_alerts.state where key = 'signups';
  if c >= 20 and (last_at is null or last_at < v_now - interval '6 hours') then
    perform gimmi_alerts.tell('Всплеск регистраций', 'Новых аккаунтов за час: ' || c || '. Проверь, нет ли накрутки.');
    insert into gimmi_alerts.state (key, at) values ('signups', v_now) on conflict (key) do update set at = excluded.at;
    told := told + 1;
  end if;

  -- 5. Всплеск жалоб: 10 и больше за час, не чаще сигнала в 6 часов
  select count(*) into c from public.hochu_reports h where h.created_at > v_now - interval '1 hour';
  select at into last_at from gimmi_alerts.state where key = 'reports';
  if c >= 10 and (last_at is null or last_at < v_now - interval '6 hours') then
    perform gimmi_alerts.tell('Всплеск жалоб', 'Жалоб за час: ' || c || '. Открой «Модерацию».');
    insert into gimmi_alerts.state (key, at) values ('reports', v_now) on conflict (key) do update set at = excluded.at;
    told := told + 1;
  end if;

  -- 6. Сводка раз в неделю
  select at into last_at from gimmi_alerts.state where key = 'weekly';
  if last_at is null or last_at < v_now - interval '7 days' then
    select count(*) into c from public.hochu_reports h where h.created_at > v_now - interval '7 days';
    select count(*) into c2 from public.hochu_suspensions s where s.created_at > v_now - interval '7 days';
    select count(*) into c3 from gimmi_v156_private.flag_log f where f.at > v_now - interval '7 days';
    select count(*) into c4 from public.hochu_admin_audit_v16 a where a.created_at > v_now - interval '7 days';
    perform gimmi_alerts.tell('Сводка безопасности за неделю',
      'Жалоб: ' || c || ', блокировок: ' || c2 || ', изменений переключателей: ' || c3 || ', действий администраторов: ' || c4 || '.');
    insert into gimmi_alerts.state (key, at) values ('weekly', v_now) on conflict (key) do update set at = excluded.at;
    told := told + 1;
  end if;

  update gimmi_alerts.state set at = v_now where key = 'cursor';
  return told;
end $fn$;

revoke all on function gimmi_alerts.tell(text, text, uuid), gimmi_alerts.scan() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, description)
values ('security_alerts_v164', 'gimmi_alerts.scan()', interval '10 minutes', 70, 'Оповещения владельца: состав администраторов, переключатели, блокировки, всплески регистраций и жалоб, недельная сводка')
on conflict (name) do nothing;
