-- Откат 20270126020400_gimmi_deletion_queue: прежние очередь, состояние и usage(); столбец числа неудач убирается.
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
 if p_action='trash' then delete from gimmi_ops_v151.file_trash f where gimmi_ops_v151.photo_bound(f.bucket,f.path);return coalesce((select jsonb_agg(x) from(select bucket,path from gimmi_ops_v151.file_trash order by queued_at limit 100)x),'[]'::jsonb);
 elsif p_action='trash_ack' then delete from gimmi_ops_v151.file_trash f using jsonb_to_recordset(p_data->'files') x(bucket text,path text) where f.bucket=x.bucket and f.path=x.path;return '{}'::jsonb;end if;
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

CREATE OR REPLACE FUNCTION hochu_deletion_private.status(p_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$select jsonb_build_object('stage',stage,'finished',stage='done') from hochu_deletion_private.jobs where id=p_id and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')$function$;

CREATE OR REPLACE FUNCTION gimmi_own157_private.usage()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_db bigint := pg_database_size(current_database()); v_st bigint := 0; v_http int; v_http_err int;
begin
  begin
    select coalesce(sum((o.metadata->>'size')::bigint), 0) into v_st from storage.objects o;
  exception when others then v_st := null;
  end;
  if to_regclass('net._http_response') is not null then
    execute 'select count(*)::int, count(*) filter (where status_code is null or status_code >= 400)::int from net._http_response'
      into v_http, v_http_err;
  end if;
  return jsonb_build_object(
    'db_bytes', v_db, 'db_limit', 500 * 1024 * 1024,
    'storage_bytes', v_st, 'storage_limit', 1024 * 1024 * 1024,
    'http_calls', v_http, 'http_errors', v_http_err,
    'functions', (select coalesce(jsonb_agg(jsonb_build_object('fn', x.fn, 'title', x.title, 'ok_at', x.last_ok_at, 'fail_at', x.last_fail_at,
        'code', x.last_code, 'why', x.last_why, 'fails', x.fails) order by x.sort, x.fn), '[]'::jsonb) from gimmi_ops_v151.call_health x),
    'task_errors_24h', (select count(*) from gimmi_ops_v151.log l where l.at > now() - interval '24 hours' and l.status = 'error'));
end $function$;

delete from gimmi_ops_v151.alerts where key = 'account-deletion';
alter table hochu_deletion_private.jobs drop column if exists fails;
