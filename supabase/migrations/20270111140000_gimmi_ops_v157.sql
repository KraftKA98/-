-- ГИММИ 157.4.0 · CL2-DB-01, CL2-DB-02, CL2-DB-06
-- DB-01: журнал резервных копий (пишет еженедельная копия в GitHub Actions) и сводка в CONTROL.
-- DB-02: правила сроков хранения. Все ВЫКЛЮЧЕНЫ: включает владелец в CONTROL после согласования сроков с юристом.
--        Пока правило выключено, задача только считает, сколько записей попало бы под удаление.
-- DB-06: индексы на 7 внешних ключей gimmi_v156_private.
--        search_path у процедуры gimmi_ops_v151.dispatch НЕ задаётся: процедура с SET не может выполнять COMMIT,
--        а диспетчер фиксирует каждую задачу отдельно. Все имена внутри неё и так указаны со схемой.
-- Ничего не удаляет. Откат: supabase/rollback/20270111140000_gimmi_ops_v157_rollback.sql

-- ---------- DB-06 ----------
create index if not exists flags_updated_by_v157 on gimmi_v156_private.flags (updated_by);
create index if not exists flag_log_actor_v157 on gimmi_v156_private.flag_log (actor);
create index if not exists nps_deal_v157 on gimmi_v156_private.nps (deal_id);
create index if not exists photo_flags_owner_v157 on gimmi_v156_private.photo_flags (owner_id);
create index if not exists photo_flags_match_owner_v157 on gimmi_v156_private.photo_flags (match_owner);
create index if not exists photo_flags_reviewed_by_v157 on gimmi_v156_private.photo_flags (reviewed_by);
create index if not exists choice_reasons_buyer_v157 on gimmi_v156_private.choice_reasons (buyer_id);

-- ---------- DB-01 ----------
create table if not exists gimmi_ops_v151.backups (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('db', 'storage', 'restore_check')),
  made_at timestamptz not null default now(),
  bytes bigint check (bytes >= 0),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  run_id text check (char_length(run_id) <= 40),
  ok boolean not null default true,
  note text check (char_length(note) <= 500)
);
create index if not exists backups_kind_made_v157 on gimmi_ops_v151.backups (kind, made_at desc);
alter table gimmi_ops_v151.backups enable row level security;
revoke all on gimmi_ops_v151.backups from public, anon, authenticated;

-- ---------- DB-02 ----------
create table if not exists gimmi_ops_v151.retention_rules (
  key text primary key,
  label text not null,
  keep interval not null check (keep >= interval '30 days'),
  enabled boolean not null default false,
  deletes boolean not null default true,        -- false: только подсчёт (удаление требует отдельной доработки)
  candidates bigint,
  deleted_total bigint not null default 0,
  counted_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists retention_rules_updated_by_v157 on gimmi_ops_v151.retention_rules (updated_by);
alter table gimmi_ops_v151.retention_rules enable row level security;
revoke all on gimmi_ops_v151.retention_rules from public, anon, authenticated;

insert into gimmi_ops_v151.retention_rules (key, label, keep, deletes) values
  ('notifications_read', 'Прочитанные уведомления', interval '90 days', true),
  ('wish_views', 'Отметки просмотров желаний', interval '180 days', true),
  ('requests_closed', 'Закрытые и истёкшие желания без сделки (вместе с предложениями и перепиской)', interval '1 year', false),
  ('direct_messages', 'Личные сообщения в чатах без новых сообщений', interval '3 years', false)
on conflict (key) do nothing;

-- Подсчёт кандидатов (и удаление порциями по 5 000 для включённых правил с deletes = true).
create or replace function gimmi_ops_v151.task_gimmi_retention_v157()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r gimmi_ops_v151.retention_rules; v_n bigint; v_del bigint; v_out jsonb := '{}'::jsonb;
begin
  for r in select * from gimmi_ops_v151.retention_rules order by key loop
    v_del := 0;
    if r.key = 'notifications_read' then
      if r.enabled and r.deletes then
        with d as (select n.id from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep limit 5000)
        delete from public.notifications n using d where n.id = d.id;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep;
    elsif r.key = 'wish_views' then
      if r.enabled and r.deletes then
        with d as (select w.request_id, w.viewer from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep limit 5000)
        delete from gimi_v143_private.wish_views w using d where w.request_id = d.request_id and w.viewer = d.viewer;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
    elsif r.key = 'requests_closed' then
      select count(*) into v_n from public.requests q
       where q.status <> 'open' and coalesce(q.expired_at, q.created_at) < now() - r.keep
         and not exists (select 1 from public.deals d where d.request_id = q.id);
    elsif r.key = 'direct_messages' then
      select coalesce(sum(c.n), 0) into v_n from (select count(*) n from public.hochu_direct_messages_v237 m
        group by m.chat_id having max(m.created_at) < now() - r.keep) c;
    else
      v_n := null;
    end if;
    update gimmi_ops_v151.retention_rules set candidates = v_n, counted_at = now(), deleted_total = deleted_total + v_del where key = r.key;
    v_out := v_out || jsonb_build_object(r.key, jsonb_build_object('candidates', v_n, 'deleted', v_del));
  end loop;
  return v_out;
end $$;
revoke all on function gimmi_ops_v151.task_gimmi_retention_v157() from public, anon, authenticated;

insert into gimmi_ops_v151.tasks (name, fn, every, priority, enabled, description)
values ('gimmi-retention-v157', 'gimmi_ops_v151.task_gimmi_retention_v157()', interval '1 day', 80, true,
        'Сроки хранения: подсчёт записей старше срока; удаляет только по правилам, включённым владельцем')
on conflict (name) do nothing;

-- ---------- CONTROL ----------
create or replace function public.gimmi_ops_admin_v157(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_level text := gimmi_v156_private.admin_level(); v_on boolean; v_key text := p_data ->> 'key';
begin
  if p_action = 'state' then
    return jsonb_build_object(
      'can_manage', v_level = 'owner',
      'last_db', (select to_jsonb(b) - 'id' from gimmi_ops_v151.backups b where b.kind = 'db' and b.ok order by b.made_at desc limit 1),
      'last_storage', (select to_jsonb(b) - 'id' from gimmi_ops_v151.backups b where b.kind = 'storage' and b.ok order by b.made_at desc limit 1),
      'last_restore_check', (select to_jsonb(b) - 'id' from gimmi_ops_v151.backups b where b.kind = 'restore_check' order by b.made_at desc limit 1),
      'backups', coalesce((select jsonb_agg(to_jsonb(b) - 'id' order by b.made_at desc)
        from (select * from gimmi_ops_v151.backups order by made_at desc limit 12) b), '[]'::jsonb),
      'rules', coalesce((select jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label, 'keep_days', extract(day from r.keep)::int,
          'enabled', r.enabled, 'deletes', r.deletes, 'candidates', r.candidates, 'counted_at', r.counted_at,
          'deleted_total', r.deleted_total, 'updated_at', r.updated_at) order by r.key)
        from gimmi_ops_v151.retention_rules r), '[]'::jsonb));
  end if;
  if p_action <> 'rule' then raise exception 'Неизвестное действие' using errcode = '22023'; end if;
  if v_level <> 'owner' then raise exception 'Сроки хранения меняет только владелец площадки' using errcode = '42501'; end if;
  v_on := (p_data ->> 'enabled')::boolean;
  if v_on is null then raise exception 'Не указано состояние' using errcode = '22023'; end if;
  if v_on and not coalesce((select r.deletes from gimmi_ops_v151.retention_rules r where r.key = v_key), false) then
    raise exception 'Для этого правила удаление ещё не реализовано — пока только подсчёт' using errcode = '22023';
  end if;
  update gimmi_ops_v151.retention_rules set enabled = v_on, updated_by = auth.uid(), updated_at = now() where key = v_key;
  if not found then raise exception 'Правило не найдено' using errcode = 'P0002'; end if;
  insert into gimmi_v156_private.flag_log (key, enabled, actor, note) values ('retention:' || v_key, v_on, auth.uid(), 'Срок хранения');
  return jsonb_build_object('ok', true, 'enabled', v_on);
end $$;
revoke all on function public.gimmi_ops_admin_v157(text, jsonb) from public, anon;
grant execute on function public.gimmi_ops_admin_v157(text, jsonb) to authenticated;
