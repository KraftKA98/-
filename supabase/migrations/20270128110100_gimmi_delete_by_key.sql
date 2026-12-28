-- Аудит 116, п. 723. Удаление аккаунта: записи человека ищутся по ключам и индексам.
-- Раньше на каждую связь таблиц и при самом удалении база собирала ключ (jsonb) из КАЖДОЙ строки таблицы:
-- на 30 тыс. желаний шаг удаления занимал 8–10 с и обрывался пределом сервера API (8 с).
-- Набор найденных и удаляемых записей прежний — сверено со старой функцией на всех людях стенда.

-- Условие «строка p_alias — та, чей ключ лежит в p_from» для таблицы с любым первичным ключом: r.id=x.id and ….
set local lock_timeout = '2s';
create or replace function hochu_deletion_private.gimmi_same_key(p_rel oid, p_alias text, p_from text)
returns text language sql stable set search_path = '' as $$
  select string_agg(format('%I.%I=%I.%I', p_alias, a.attname, p_from, a.attname), ' and ' order by k.n)
    from pg_index i cross join lateral unnest(i.indkey) with ordinality k(attnum, n)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
   where i.indrelid = p_rel and i.indisprimary
$$;
comment on function hochu_deletion_private.gimmi_same_key(oid, text, text) is 'Аудит 116, п. 723: сравнение строк по первичному ключу для удаления аккаунта.';
revoke all on function hochu_deletion_private.gimmi_same_key(oid, text, text) from public, anon, authenticated;

create or replace function hochu_deletion_private.graph(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare t record; f record; v_key text; v_col text; v_n integer; v_added integer; v_step integer := 0;
begin
  create temporary table if not exists delete_rows_v31(rel oid, k jsonb, step integer not null default 0, primary key(rel, k)) on commit drop;
  truncate pg_temp.delete_rows_v31;
  for t in select c.oid from pg_class c where hochu_deletion_private.app_table(c.oid) loop
    v_key := hochu_deletion_private.pk(t.oid, 'r');
    if v_key is null then raise exception 'Таблица без ключа: %', t.oid::regclass; end if;
    for v_col in select a.attname from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::regtype
      and a.attname in ('user_id','owner_id','buyer_id','seller_id','sender_id','author_id','actor_id','admin_id','creator_id','recipient_id','referrer_id','payer_id','opened_by','user_low','user_high','reporter_id','other_id','target_id') loop
      execute format('insert into pg_temp.delete_rows_v31 select %s,%s from %s r where r.%I=$1 on conflict do nothing', t.oid, v_key, t.oid::regclass, v_col) using p_user;
    end loop;
    if t.oid = 'public.profiles'::regclass then
      execute format('insert into pg_temp.delete_rows_v31 select %s,%s from public.profiles r where r.id=$1 on conflict do nothing', t.oid, v_key) using p_user;
    end if;
  end loop;
  -- Дальше — от найденного к зависимому: на каждом круге берём только строки прошлого круга, их ключ снова становится
  -- строкой таблицы (x), по нему находится сама запись (pa), а по внешнему ключу — зависимые от неё (ch).
  loop
    v_added := 0;
    -- Без свежих счётчиков план снова может выбрать полный просмотр большой таблицы.
    analyze pg_temp.delete_rows_v31;
    for f in
      select c.* from pg_constraint c
       where c.contype = 'f' and c.confdeltype not in ('n', 'd') and hochu_deletion_private.app_table(c.conrelid) and hochu_deletion_private.app_table(c.confrelid)
         and c.confrelid in (select d.rel from pg_temp.delete_rows_v31 d where d.step = v_step)
    loop
      execute format('insert into pg_temp.delete_rows_v31 select %s,%s,%s from pg_temp.delete_rows_v31 d cross join lateral jsonb_populate_record(null::%s,d.k) x join %s pa on %s join %s ch on %s where d.rel=%s and d.step=%s on conflict do nothing',
        f.conrelid, hochu_deletion_private.pk(f.conrelid, 'ch'), v_step + 1, f.confrelid::regclass, f.confrelid::regclass,
        hochu_deletion_private.gimmi_same_key(f.confrelid, 'pa', 'x'), f.conrelid::regclass, hochu_deletion_private.edge(f.oid, 'ch', 'pa'), f.confrelid, v_step);
      get diagnostics v_n = row_count;
      v_added := v_added + v_n;
    end loop;
    exit when v_added = 0;
    v_step := v_step + 1;
  end loop;
end $function$;

create or replace function hochu_deletion_private.collect_files(p_job uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare t record; v_col text; v_own text;
begin
  perform hochu_deletion_private.graph(p_user);
  insert into hochu_deletion_private.files select p_job,o.bucket_id,o.name from storage.objects o where split_part(o.name,'/',1)=p_user::text or to_jsonb(o)->>'owner_id'=p_user::text or to_jsonb(o)->>'owner'=p_user::text on conflict do nothing;
  for t in select distinct rel from pg_temp.delete_rows_v31 loop
    for v_col in select attname from pg_attribute where attrelid=t.rel and attnum>0 and not attisdropped and attname in ('path','media_path','avatar_path','image_paths','file_path') loop
      -- п. 576: адрес фото в профиле мог быть подставлен — чужой файл по нему не собираем
      v_own := case when t.rel='public.profiles'::regclass and v_col='avatar_path' then ' where o.bucket_id=''hochu-avatars'' and split_part(o.name,''/'',1)=n.id' else '' end;
      -- Сначала имена файлов из найденных строк, потом сами файлы: иначе каждая строка сверялась с каждым файлом сайта.
      execute format('with n as materialized (select distinct v.name, to_jsonb(r)->>''id'' as id from pg_temp.delete_rows_v31 d cross join lateral jsonb_populate_record(null::%s,d.k) x join %s r on %s
          cross join lateral (select to_jsonb(r)->%L as j) c
          cross join lateral jsonb_array_elements(case jsonb_typeof(c.j) when ''array'' then c.j when ''string'' then jsonb_build_array(c.j) else ''[]''::jsonb end) e(j)
          cross join lateral (select e.j#>>''{}'' as name where jsonb_typeof(e.j)=''string'') v where d.rel=%s)
        insert into hochu_deletion_private.files select $1,o.bucket_id,o.name from n join storage.objects o on o.name=n.name%s on conflict do nothing',
        t.rel::regclass, t.rel::regclass, hochu_deletion_private.gimmi_same_key(t.rel, 'r', 'x'), v_col, t.rel, v_own) using p_job;
    end loop;
  end loop;
end $function$;

create or replace function hochu_deletion_private.purge(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare t record; v_attr record;
begin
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
    execute format('delete from %s r using pg_temp.delete_rows_v31 d cross join lateral jsonb_populate_record(null::%s,d.k) x where d.rel=%s and %s',
      t.rel::regclass, t.rel::regclass, t.rel, hochu_deletion_private.gimmi_same_key(t.rel, 'r', 'x'));
  end loop;
  set constraints all immediate;
  delete from hochu_deletion_private.context where backend=pg_backend_pid() and transaction_id=txid_current();
  perform gimmi_market.leave_done();
end $function$;

revoke all on function hochu_deletion_private.graph(uuid), hochu_deletion_private.collect_files(uuid, uuid), hochu_deletion_private.purge(uuid) from public, anon, authenticated;

-- Страховка: сервер API берёт предел времени из настройки самой вызываемой функции (внутри неё менять поздно — отсчёт уже идёт).
-- Серверная функция ждёт ответа 40 с, поэтому 35.
alter function public.hochu_delete_worker_v31(text, jsonb) set statement_timeout = '35s';
