-- Откат 20270128110100_gimmi_delete_by_key.sql: прежние функции удаления и без своего предела времени.
set lock_timeout = '5s';
CREATE OR REPLACE FUNCTION hochu_deletion_private.graph(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record;f record;v_key text;v_col text;v_n integer;v_added integer;begin
 create temporary table if not exists delete_rows_v31(rel oid,k jsonb,primary key(rel,k)) on commit drop;truncate pg_temp.delete_rows_v31;
 for t in select c.oid from pg_class c where hochu_deletion_private.app_table(c.oid) loop
  v_key:=hochu_deletion_private.pk(t.oid,'r');if v_key is null then raise exception 'Таблица без ключа: %',t.oid::regclass;end if;
  for v_col in select a.attname from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped and a.atttypid='uuid'::regtype and a.attname in ('user_id','owner_id','buyer_id','seller_id','sender_id','author_id','actor_id','admin_id','creator_id','recipient_id','referrer_id','payer_id','opened_by','user_low','user_high','reporter_id','other_id','target_id') loop
   execute format('insert into pg_temp.delete_rows_v31 select %s,%s from %s r where r.%I=$1 on conflict do nothing',t.oid,v_key,t.oid::regclass,v_col) using p_user;
  end loop;
  if t.oid='public.profiles'::regclass then execute format('insert into pg_temp.delete_rows_v31 select %s,%s from public.profiles r where r.id=$1 on conflict do nothing',t.oid,v_key) using p_user;end if;
 end loop;
 loop
  v_added:=0;
  for f in select * from pg_constraint where contype='f' and confdeltype not in ('n','d') and hochu_deletion_private.app_table(conrelid) and hochu_deletion_private.app_table(confrelid) loop
   execute format('insert into pg_temp.delete_rows_v31 select %s,%s from %s ch join %s pa on %s join pg_temp.delete_rows_v31 d on d.rel=%s and d.k=%s on conflict do nothing',f.conrelid,hochu_deletion_private.pk(f.conrelid,'ch'),f.conrelid::regclass,f.confrelid::regclass,hochu_deletion_private.edge(f.oid,'ch','pa'),f.confrelid,hochu_deletion_private.pk(f.confrelid,'pa'));
   get diagnostics v_n=row_count;v_added:=v_added+v_n;
  end loop;exit when v_added=0;
 end loop;
end$function$
;
CREATE OR REPLACE FUNCTION hochu_deletion_private.collect_files(p_job uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare t record;v_col text;v_own text;begin
 perform hochu_deletion_private.graph(p_user);
 insert into hochu_deletion_private.files select p_job,o.bucket_id,o.name from storage.objects o where split_part(o.name,'/',1)=p_user::text or to_jsonb(o)->>'owner_id'=p_user::text or to_jsonb(o)->>'owner'=p_user::text on conflict do nothing;
 for t in select distinct rel from pg_temp.delete_rows_v31 loop
  for v_col in select attname from pg_attribute where attrelid=t.rel and attnum>0 and not attisdropped and attname in ('path','media_path','avatar_path','image_paths','file_path') loop
   -- п. 576: адрес фото в профиле мог быть подставлен — чужой файл по нему не собираем
   v_own:=case when t.rel='public.profiles'::regclass and v_col='avatar_path' then ' where o.bucket_id=''hochu-avatars'' and split_part(o.name,''/'',1)=to_jsonb(r)->>''id''' else '' end;
   execute format('insert into hochu_deletion_private.files select $1,o.bucket_id,o.name from %s r join pg_temp.delete_rows_v31 d on d.rel=%s and d.k=%s join storage.objects o on to_jsonb(r)->%L=to_jsonb(o.name) or (jsonb_typeof(to_jsonb(r)->%L)=''array'' and (to_jsonb(r)->%L)?o.name)%s on conflict do nothing',t.rel::regclass,t.rel,hochu_deletion_private.pk(t.rel,'r'),v_col,v_col,v_col,v_own) using p_job;
  end loop;
 end loop;
end$function$
;
CREATE OR REPLACE FUNCTION hochu_deletion_private.purge(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare t record;f record;v_attr record;v_sets text;v_guard text;v_n integer;v_progress integer;begin
 perform gimmi_market.leave(p_user);
 perform hochu_deletion_private.graph(p_user);
 -- Keep other users' entitlements and moderation records; remove the departing person's attribution.
 for v_attr in select c.oid as rel,a.attname,a.attnotnull from pg_class c join pg_attribute a on a.attrelid=c.oid where hochu_deletion_private.app_table(c.oid) and a.attnum>0 and not a.attisdropped and a.atttypid='uuid'::regtype and a.attname in ('granted_by','reviewed_by','reviewer_id','assignee_id','hidden_by','answered_by') loop
  execute format('update %s set %I=null where %I=$1',v_attr.rel::regclass,v_attr.attname,v_attr.attname) using p_user;
 end loop;
 -- Normal writes remain immediately checked. Only this service transaction defers internal NO ACTION keys.
 insert into hochu_deletion_private.context values(pg_backend_pid(),txid_current());
 set constraints all deferred;
 for t in select distinct rel from pg_temp.delete_rows_v31 loop
  execute format('delete from %s r where exists(select 1 from pg_temp.delete_rows_v31 d where d.rel=%s and d.k=%s)',t.rel::regclass,t.rel,hochu_deletion_private.pk(t.rel,'r'));
 end loop;
 set constraints all immediate;
 delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
 perform gimmi_market.leave_done();

end$function$
;
alter function public.hochu_delete_worker_v31(text, jsonb) reset statement_timeout;
drop function if exists hochu_deletion_private.gimmi_same_key(oid, text, text);
