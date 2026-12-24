-- Откат 20270111830000_gimmi_retention_v164.sql (ГИММИ 164.3.88): прежний подсчёт без удаления желаний и переписки.
-- Удалённое по сроку не восстанавливается. Файлы из очереди file_trash останутся в хранилище: перед откатом дождись, пока она опустеет.
CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_gimmi_retention_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION gimmi_core.gimmi_ops_rules(p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
CREATE OR REPLACE FUNCTION hochu_deletion_private.worker(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare j hochu_deletion_private.jobs%rowtype;v_user uuid;v_token text;begin
 if p_action='begin' then
  v_user:=(p_data->>'user_id')::uuid;v_token:=p_data->>'token';if v_token!~'^[0-9a-f]{64}$' or v_token is null or not exists(select 1 from auth.users where id=v_user) then raise exception 'Invalid request';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text,31));select * into j from hochu_deletion_private.jobs where user_id=v_user;
  if j.id is null then insert into hochu_deletion_private.jobs(user_id,token_hash) values(v_user,encode(sha256(convert_to(v_token,'UTF8')),'hex')) returning * into j;else update hochu_deletion_private.jobs set token_hash=encode(sha256(convert_to(v_token,'UTF8')),'hex') where id=j.id;end if;
  insert into hochu_deletion_private.markers(user_id) values(v_user) on conflict do nothing;return jsonb_build_object('id',j.id);
 elsif p_action='claim' then
  update hochu_deletion_private.tick set last_at=clock_timestamp() where id and last_at<clock_timestamp()-interval '10 seconds';if not found then return null;end if;
  select * into j from hochu_deletion_private.jobs where stage<>'done' and lease_until<clock_timestamp() order by created_at for update skip locked limit 1;
  if j.id is null then return null;end if;update hochu_deletion_private.jobs set lease_until=clock_timestamp()+interval '180 seconds',attempts=attempts+1 where id=j.id;return jsonb_build_object('id',j.id,'user_id',j.user_id,'stage',j.stage);
 end if;
 select * into j from hochu_deletion_private.jobs where id=(p_data->>'id')::uuid for update;if j.id is null then raise exception 'Job not found';end if;
 if p_action='prepare' and j.stage='prepare' then perform hochu_deletion_private.collect_files(j.id,j.user_id);update hochu_deletion_private.jobs set stage='files' where id=j.id;
 elsif p_action='files' then return coalesce((select jsonb_agg(x) from(select bucket,path from hochu_deletion_private.files where job_id=j.id order by bucket,path limit 100)x),'[]'::jsonb);
 elsif p_action='ack' then delete from hochu_deletion_private.files f using jsonb_to_recordset(p_data->'files') x(bucket text,path text) where f.job_id=j.id and f.bucket=x.bucket and f.path=x.path;
 elsif p_action='purge' and j.stage='files' then if exists(select 1 from hochu_deletion_private.files where job_id=j.id) then raise exception 'Files remain';end if;perform hochu_deletion_private.purge(j.user_id);update hochu_deletion_private.jobs set stage='auth' where id=j.id;
 elsif p_action='finish' and j.stage='auth' then if exists(select 1 from auth.users where id=j.user_id) then raise exception 'Auth account still exists';end if;delete from hochu_deletion_private.markers where user_id=j.user_id;update hochu_deletion_private.jobs set stage='done',user_id=null,finished_at=clock_timestamp(),lease_until='-infinity',last_error=null where id=j.id;
 elsif p_action='refresh_files' then perform hochu_deletion_private.collect_files(j.id,j.user_id);update hochu_deletion_private.jobs set stage='files' where id=j.id;
 elsif p_action='release' then update hochu_deletion_private.jobs set lease_until=case when coalesce(p_data->>'error','')='' then '-infinity'::timestamptz else clock_timestamp()+least(300,attempts*30)*interval '1 second' end,last_error=left(coalesce(p_data->>'error',''),120) where id=j.id;
 else raise exception 'Invalid stage';end if;return '{}'::jsonb;
end$function$;
CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_hochu_account_deletion_v31()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions'
AS $function$
  select net.http_post(url:='https://vpgzqrwjttyasympoxjm.supabase.co/functions/v1/hochu-delete-account-v31',
                       headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"tick"}'::jsonb)
   where exists (select 1 from hochu_deletion_private.jobs where stage <> 'done');
$function$;
update gimmi_ops_v151.tasks set guard = 'exists (select 1 from hochu_deletion_private.jobs where stage <> ''done'')' where name = 'hochu-account-deletion-v31';
drop function if exists gimmi_ops_v151.retention_purge(text, integer);
drop function if exists gimmi_ops_v151.retention_warn(text, integer);
drop function if exists gimmi_ops_v151.retention_due(text, interval);
drop table if exists gimmi_ops_v151.retention_warnings;
drop table if exists gimmi_ops_v151.file_trash;
delete from gimmi_ops_v151.retention_rules where key = 'deal_messages';
update gimmi_ops_v151.retention_rules set enabled = false, deletes = false where key in ('requests_closed', 'direct_messages');
alter table gimmi_ops_v151.retention_rules drop column if exists warn;
alter table gimmi_ops_v151.retention_rules drop column if exists needs_edition;
