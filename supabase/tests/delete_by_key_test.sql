-- Аудит 116, п. 723: удаление аккаунта ищет записи по ключам. 30 тысяч чужих желаний не должны замедлять шаг:
-- в нём нет ни одного полного просмотра желаний и предложений (в прежней функции — по нескольку на каждую связь),
-- он укладывается в 8 секунд, удаляется ровно своё, чужое цело. Всё в транзакции, откатывается.
\set QUIET on
begin;
set local jit = off;
create temp table who (k text primary key, id uuid not null default gen_random_uuid()) on commit drop;
create temp table seen (stage text, rel text, n bigint) on commit drop;
do $$
declare b uuid; s uuid; x uuid;
begin
  insert into who (k) values ('buyer'), ('seller'), ('other');
  select id into b from who where k = 'buyer'; select id into s from who where k = 'seller'; select id into x from who where k = 'other';
  set local session_replication_role = replica;
  insert into auth.users (id, email) select id, 'dk-' || k || '-' || id || '@example.test' from who;
  insert into public.profiles (id, display_name, city) select id, 'Удаление ' || k, 'Пермь' from who;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, expires_at, image_paths)
  select md5('dk-r' || g)::uuid, case when g <= 5 then b else x end, 'Желание ' || g, 'Для проверки удаления', 'Электроника', 'Пермь', 1000, 'open', now() + interval '20 days',
         case when g = 1 then array[b || '/one.webp', x || '/чужое-имя.webp'] else '{}' end from generate_series(1, 30000) g;
  -- Свои желания с чужими ответами; чужие желания с ответами уходящего продавца
  insert into public.offers (id, request_id, seller_id, price, description)
  select md5('dk-o' || g)::uuid, md5('dk-r' || g)::uuid, case when g between 11 and 20 then s else x end, 900, 'Есть' from generate_series(1, 30000) g where g <= 5 or g > 10;
  insert into public.messages (offer_id, sender_id, body) select md5('dk-o' || g)::uuid, b, 'Вопрос ' || g from generate_series(1, 5) g;
  insert into public.messages (offer_id, sender_id, body) select md5('dk-o' || g)::uuid, x, 'Вопрос ' || g from generate_series(11, 25) g;
  insert into storage.objects (bucket_id, name) values ('hochu-request-images', b || '/one.webp'), ('hochu-request-images', x || '/чужое-имя.webp'), ('hochu-request-images', x || '/keep.webp');
  insert into hochu_deletion_private.jobs (user_id, token_hash, stage) values (b, md5('b'), 'prepare'), (s, md5('s'), 'prepare');
  set local session_replication_role = origin;
end $$;
analyze public.requests; analyze public.offers; analyze public.messages; analyze public.profiles;

create function pg_temp.scans(p_stage text) returns void language sql as $$
  insert into seen select p_stage, relname, seq_scan from pg_stat_xact_all_tables where schemaname = 'public' and relname in ('requests', 'offers')
$$;
do $$
declare j record; v_t timestamptz; v_ms numeric; v_files text; x uuid := (select id from who where k = 'other');
begin
  for j in select d.id, w.k, w.id as u from hochu_deletion_private.jobs d join who w on w.id = d.user_id order by w.k loop
    perform pg_temp.scans(j.k || ':0');
    v_t := clock_timestamp();
    set local role service_role;
    perform public.hochu_delete_worker_v31('prepare', jsonb_build_object('id', j.id));
    v_ms := extract(epoch from clock_timestamp() - v_t) * 1000;
    reset role;
    select string_agg(path, ',' order by path) into v_files from hochu_deletion_private.files where job_id = j.id;
    if j.k = 'buyer' and v_files is distinct from (select string_agg(p, ',' order by p) from unnest(array[j.u || '/one.webp', x || '/чужое-имя.webp']) p) then raise exception 'FAIL файлы: %', v_files; end if;
    delete from hochu_deletion_private.files where job_id = j.id;
    v_t := clock_timestamp();
    set local role service_role;
    perform public.hochu_delete_worker_v31('purge', jsonb_build_object('id', j.id));
    reset role;
    v_ms := greatest(v_ms, extract(epoch from clock_timestamp() - v_t) * 1000);
    if v_ms > 8000 then raise exception 'FAIL % — шаг % мс при 30 тыс. желаний', j.k, round(v_ms); end if;
    perform pg_temp.scans(j.k || ':1');
    raise notice 'ok  %: самый долгий шаг % мс', j.k, round(v_ms);
  end loop;
end $$;
do $$
declare v text; x uuid := (select id from who where k = 'other');
begin
  select string_agg(split_part(b.stage, ':', 1) || ' ' || b.rel || ' ' || (b.n - a.n), ', ') into v
    from seen a join seen b on b.rel = a.rel and b.stage = replace(a.stage, ':0', ':1') where a.stage like '%:0' and b.n > a.n;
  if v is not null then raise exception 'FAIL таблицы просмотрены целиком: %', v; end if;
  if exists (select 1 from public.requests where buyer_id in (select id from who where k <> 'other')) or exists (select 1 from public.offers where seller_id = (select id from who where k = 'seller'))
     or exists (select 1 from public.profiles where id in (select id from who where k <> 'other')) then raise exception 'FAIL своё осталось'; end if;
  -- 5 ответов на желания покупателя и 10 предложений продавца ушли вместе с перепиской; остальное на месте
  if (select count(*) from public.requests where buyer_id = x) <> 29995 or (select count(*) from public.offers o where o.seller_id = x) <> 29980
     or (select count(*) from public.messages where sender_id = x) <> 5 then raise exception 'FAIL чужое задето'; end if;
  if not exists (select 1 from pg_proc where oid = 'public.hochu_delete_worker_v31(text,jsonb)'::regprocedure and 'statement_timeout=35s' = any (proconfig)) then raise exception 'FAIL нет своего предела времени у вызываемой функции'; end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL deletion_gaps'; end if;
  raise notice 'ok  delete_by_key: без полных просмотров, удалено только своё';
end $$;
rollback;
