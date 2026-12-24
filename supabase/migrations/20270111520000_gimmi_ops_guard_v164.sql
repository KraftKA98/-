-- ГИММИ 164.3.10 (аудит, п. 115): диспетчер не запускает задачу, у которой нет работы.
-- У задачи появляется «проверка работы» — короткое условие SQL. Если оно ложно, запуск пропускается,
-- срок следующего запуска сдвигается как обычно, поведение сроков (раз в минуту) не меняется.
-- Условия задаются только миграциями; ошибка в условии не пропускает задачу — она запускается как раньше.
alter table gimmi_ops_v151.tasks add column if not exists guard text;
alter table gimmi_ops_v151.tasks add column if not exists skips bigint not null default 0;
comment on column gimmi_ops_v151.tasks.guard is 'Условие SQL «есть работа»: при false запуск пропускается (п. 115)';
comment on column gimmi_ops_v151.tasks.skips is 'Сколько запусков пропущено, потому что работы не было';

create or replace function gimmi_ops_v151.claim_task(p_now timestamptz)
returns text language plpgsql set search_path = '' as $$
declare t record; v_work boolean;
begin
  loop
    select x.name, x.guard, x.anchor_at, x.every into t from gimmi_ops_v151.tasks x
     where x.enabled and x.next_run_at <= p_now and x.last_status is distinct from 'running'
     order by x.priority, x.next_run_at, x.name limit 1 for update skip locked;
    if not found then return null; end if;
    v_work := true;
    if t.guard is not null then
      begin
        execute 'select (' || t.guard || ')' into v_work;
      exception when others then
        v_work := true;  -- неверное условие не должно останавливать задачу
      end;
    end if;
    if coalesce(v_work, true) then
      update gimmi_ops_v151.tasks set last_status = 'running', last_started_at = clock_timestamp() where name = t.name;
      return t.name;
    end if;
    update gimmi_ops_v151.tasks set skips = skips + 1, next_run_at = gimmi_ops_v151.next_slot(t.anchor_at, t.every, p_now)
     where name = t.name;
  end loop;
end $$;
revoke all on function gimmi_ops_v151.claim_task(timestamptz) from public, anon, authenticated;

do $$
declare g record; v boolean;
begin
  for g in select * from (values
    ('hochu-crowd-expire-v215', $q$exists (select 1 from public.hochu_crowd_deals_v210 where status = 'confirming' and confirmation_deadline <= now())$q$),
    ('hochu-request-expiry-v248', $q$exists (select 1 from public.requests where status = 'open' and expires_at <= now())$q$),
    ('hochu-auction-notifications-v246', $q$exists (select 1 from hochu_auction_private.notice_jobs where phase <> 'done' and next_due_at <= now())$q$),
    ('saved-search-notify-v158', $q$exists (select 1 from hochu_search_private.pending_v158)$q$),
    ('gimmi-watch-v149', $q$exists (select 1 from gimmi_market.later where due <= now()) or exists (select 1 from gimmi_market.watches)$q$),
    ('hochu-account-deletion-v31', $q$exists (select 1 from hochu_deletion_private.jobs where stage <> 'done')$q$),
    ('hochu-deal-schedule-v32', $q$exists (select 1 from hochu_guidance_private.schedule where agreed_at <= now() + interval '24 hours')$q$),
    ('hochu-social-business-v27', $q$exists (select 1 from hochu_social_private.recurring where enabled and next_at <= clock_timestamp()) or exists (select 1 from hochu_social_private.rules where (monitor or auto_drafts) and next_run <= clock_timestamp())$q$),
    ('hochu-calls-clean-v38', $q$exists (select 1 from hochu_calls_private.calls)$q$),
    ('push_flush_v164', $q$exists (select 1 from gimmi_push.held)$q$)
  ) as v(name, guard) loop
    if not exists (select 1 from gimmi_ops_v151.tasks where name = g.name) then continue; end if;
    execute 'select (' || g.guard || ')' into v;  -- условие должно выполняться; иначе миграция не применится
    update gimmi_ops_v151.tasks set guard = g.guard where name = g.name;
  end loop;
end $$;
