-- Аудит 164.3.136. LAW-006: при удалении аккаунта любой из сторон жалоба живёт до решения и год после него — без имени, номера и фото
-- ушедшего. LAW-007: закрытые обращения в поддержку старше трёх лет. Оба срока с автоматическим действием выключены
-- и ждут редакции Политики (needs_edition): до неё база только считает строки.
set local lock_timeout = '2s';

alter table public.hochu_reports alter column reporter_id drop not null;
alter table public.hochu_reports drop constraint hochu_reports_reporter_id_fkey,
  add constraint hochu_reports_reporter_id_fkey foreign key (reporter_id) references auth.users(id) on delete set null not valid;
alter table public.hochu_reports validate constraint hochu_reports_reporter_id_fkey;
alter table gimmi_moderation.report_material drop constraint report_material_author_id_fkey,
  add constraint report_material_author_id_fkey foreign key (author_id) references auth.users(id) on delete set null not valid;
alter table gimmi_moderation.report_material validate constraint report_material_author_id_fkey;

-- Участник жалобы уходит: остаются слова жалобы, копии сообщений и текст материала; связь с человеком, имя в снимке профиля
-- и фото (в пути к файлу стоит номер владельца, сами файлы стираются с аккаунтом) — нет.
create or replace function gimmi_moderation.report_leave(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update gimmi_moderation.report_material m set author_id = null,
         material = m.material || jsonb_build_object('photos', '[]'::jsonb)
           || case when exists (select 1 from public.hochu_reports h where h.id = m.report_id and h.target_type = 'seller')
                   then jsonb_build_object('title', 'Профиль удалённого аккаунта') else '{}'::jsonb end
   where m.author_id = p_user;
  update public.hochu_reports h set reported_user_id = nullif(h.reported_user_id, p_user), reporter_id = nullif(h.reporter_id, p_user),
         target_id = case when h.target_id = p_user then h.id else h.target_id end
   where p_user in (h.reported_user_id, h.reporter_id, h.target_id);
end $$;
revoke all on function gimmi_moderation.report_leave(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION hochu_deletion_private.purge(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; v_attr record;
begin
  perform gimmi_market.leave(p_user);
  perform gimmi_moderation.report_leave(p_user);  -- LAW-006: до сбора строк, иначе жалоба уйдёт вместе с человеком
  perform hochu_deletion_private.graph(p_user);
  -- Keep other users' entitlements and moderation records; remove the departing person's attribution.
  for v_attr in select c.oid as rel,a.attname,a.attnotnull from pg_class c join pg_attribute a on a.attrelid=c.oid where hochu_deletion_private.app_table(c.oid) and a.attnum>0 and not a.attisdropped and a.atttypid='uuid'::regtype and a.attname in ('granted_by','reviewed_by','reviewer_id','assignee_id','hidden_by','answered_by') loop
    execute format('update %s set %I=null where %I=$1',v_attr.rel::regclass,v_attr.attname,v_attr.attname) using p_user;
  end loop;
  -- Normal writes remain immediately checked. Only this service transaction defers internal NO ACTION keys.
  insert into hochu_deletion_private.context values(pg_backend_pid(),txid_current());
  set constraints all deferred;
  for t in select distinct rel from pg_temp.delete_rows_v31 loop
    execute format('delete from %s r using pg_temp.delete_rows_v31 d cross join lateral jsonb_populate_record(null::%s,d.k) x where d.rel=%s and %s',
      t.rel::regclass, t.rel::regclass, t.rel, hochu_deletion_private.gimmi_same_key(t.rel, 'r', 'x'));
  end loop;
  set constraints all immediate;
  delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
  perform gimmi_market.leave_done();
end $function$;

CREATE OR REPLACE FUNCTION gimmi_ops_v151.gimmi_retention_batch(p_key text, p_keep interval, p_limit integer DEFAULT 5000)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_n bigint := 0;
begin
  if p_key = 'notifications_read' then
    with d as (select n.id from public.notifications n where n.read_at < now() - p_keep limit p_limit)
    delete from public.notifications n using d where n.id = d.id;
  elsif p_key = 'notifications_unread' then
    delete from public.notifications n using gimmi_ops_v151.gimmi_notices_stale(p_keep, p_limit) d where n.id = d and n.read_at is null;
  elsif p_key = 'wish_views' then
    with d as (select w.request_id, w.viewer from gimi_v143_private.wish_views w where w.seen_at < now() - p_keep limit p_limit)
    delete from gimi_v143_private.wish_views w using d where w.request_id = d.request_id and w.viewer = d.viewer;
  elsif p_key = 'send_limits' then
    with d as (select e.id from public.hochu_rate_events_v15 e where e.created_at < now() - p_keep limit p_limit)
    delete from public.hochu_rate_events_v15 e using d where e.id = d.id;
  elsif p_key = 'guest_views' then
    -- Отпечатки берутся с замком и без ожидания: счётчик, который меняется прямо сейчас, останется.
    with d as (select g.k from gimmi_v157_private.guest_view_rate g where g.window_start < now() - p_keep limit p_limit for update skip locked)
    delete from gimmi_v157_private.guest_view_rate g using d where g.k = d.k;
  elsif p_key = 'search_told' then
    with d as (select t.user_id, t.request_id from hochu_search_private.notified_requests t join public.requests r on r.id = t.request_id
                where r.status <> 'open' and greatest(r.created_at, r.expired_at, r.last_confirmed_at) < now() - p_keep
                  and not exists (select 1 from gimi_v117_private.closures c where c.request_id = r.id and c.closed_at >= now() - p_keep) limit p_limit)
    delete from hochu_search_private.notified_requests t using d where t.user_id = d.user_id and t.request_id = d.request_id;
  elsif p_key = 'support_closed' then   -- LAW-007: ответы, журнал и связь со сделкой уходят вместе с обращением
    with d as (select t.id from hochu_service_private.tickets t where t.status in ('resolved', 'closed') and t.updated_at < now() - p_keep order by t.updated_at limit p_limit for update skip locked)
    delete from hochu_service_private.tickets t using d where t.id = d.id;
  elsif p_key = 'reports_open' then     -- LAW-006: жалоба без решения закрывается; копии живут ещё год, как у любой закрытой
    with d as (select h.id from public.hochu_reports h where h.status = 'new' and h.created_at < now() - p_keep order by h.created_at limit p_limit for update skip locked),
    c as (update public.hochu_reports h set status = 'dismissed', reviewed_at = now() from d where h.id = d.id returning h.id, h.reporter_id, h.created_at),
    told as (select gimmi_outbox.tell(c.reporter_id, 'reported', c.id, 'Жалоба закрыта по сроку', 'По жалобе от ' || gimmi_market.day_text(c.created_at)
               || ' за 12 месяцев не принято решение, поэтому она закрыта. Если вопрос остался, пожалуйся ещё раз или напиши в поддержку.') from c)
    select count(*) into v_n from told;
    return v_n;
  else
    raise exception 'Неизвестное правило уборки: %', p_key using errcode = '22023';
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;

CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_gimmi_retention_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_n bigint; v_del bigint; v_part bigint; v_bytes bigint; v_warned integer; v_out jsonb := '{}'::jsonb;
  v_until constant timestamptz := clock_timestamp() + interval '20 seconds';  -- у прохода диспетчера 50 секунд на все задачи
begin
  for r in select q.* from (
    select x.key, x.keep, x.enabled and x.deletes as active, x.needs_edition from gimmi_ops_v151.retention_rules x
    union all select j.key, j.keep, true, false from (values ('send_limits', interval '2 days'), ('guest_views', interval '2 days'), ('search_told', interval '30 days')) j(key, keep)) q
    order by q.key = 'guest_views', q.key  -- счётчики гостей — последними: их строки не должны ждать конца всей уборки
  loop
    v_del := 0; v_warned := 0; v_n := null; v_bytes := null;
    if r.key in ('requests_closed', 'deal_messages', 'direct_messages') then
      if r.active and not r.needs_edition then
        v_del := gimmi_ops_v151.retention_purge(r.key);
        v_warned := gimmi_ops_v151.retention_warn(r.key);
      end if;
      select count(*) into v_n from gimmi_ops_v151.retention_due(r.key);
    elsif r.key in ('notifications_read', 'notifications_unread', 'wish_views', 'send_limits', 'guest_views', 'search_told', 'support_closed', 'reports_open') then
      -- Хотя бы одна порция — каждому, даже когда время вышло: иначе последние по списку не дождались бы очереди.
      while r.active and not r.needs_edition loop
        v_part := gimmi_ops_v151.gimmi_retention_batch(r.key, r.keep);
        v_del := v_del + v_part;
        exit when v_part < 5000 or clock_timestamp() > v_until;
      end loop;
      if r.key = 'notifications_read' then
        select count(*) into v_n from public.notifications n where n.read_at < now() - r.keep;
      elsif r.key = 'notifications_unread' then
        select count(*) into v_n from gimmi_ops_v151.gimmi_notices_stale(r.keep);
      elsif r.key = 'wish_views' then
        select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
      elsif r.key = 'support_closed' then
        select count(*) into v_n from hochu_service_private.tickets t where t.status in ('resolved', 'closed') and t.updated_at < now() - r.keep;
      elsif r.key = 'reports_open' then
        select count(*) into v_n from public.hochu_reports h where h.status = 'new' and h.created_at < now() - r.keep;
      end if;
    elsif r.key = 'corp_files' then   -- п. 856: сначала только число и объём; стирает, когда владелец включит правило
      if r.active then v_del := gimmi_ops_v151.photo_sweep('corp', 1000); end if;
      select count(*), coalesce(sum(x.bytes), 0) into v_n, v_bytes from gimmi_ops_v151.photo_orphans('corp', 5000) x;
    end if;
    update gimmi_ops_v151.retention_rules set candidates = v_n, bytes = v_bytes, counted_at = now(), deleted_total = deleted_total + v_del where key = r.key;
    v_out := v_out || jsonb_build_object(r.key, jsonb_build_object('candidates', v_n, 'deleted', v_del, 'warned', v_warned));
  end loop;
  return v_out;
end $function$;

insert into gimmi_ops_v151.retention_rules (key, label, keep, enabled, deletes, needs_edition) values
  ('support_closed', 'Закрытые обращения в поддержку', interval '1095 days', false, true, true),
  ('reports_open', 'Жалобы без решения: закрываются, копии хранятся ещё год', interval '365 days', false, true, true)
on conflict (key) do nothing;
