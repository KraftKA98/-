-- Пп. 951, 957, 982, 992. Только синтетическая база; транзакция откатывается.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); x uuid:=gen_random_uuid(); d date; h text;
  ids uuid[]; group_ids uuid[]; no_perm uuid; deleted uuid; ordinary uuid[]; t timestamptz; ms numeric; total int; city text:='Тестоград SEO66';
begin
  select revision,sha256 into d,h from gimmi_v157_private.doc_revisions where doc='publicity';
  insert into auth.users(id,email) select z,z||'@seo.test' from unnest(array[a,b,c,x]) z;
  insert into public.profiles(id,display_name,city) select z,'Тест SEO',city from unnest(array[a,b,c,x]) z on conflict(id) do nothing;
  insert into gimmi_v157_private.publicity(user_id,seo) select z,true from unnest(array[a,b,c]) z on conflict(user_id) do update set seo=true;
  insert into gimmi_v157_private.consents(user_id,doc,revision,sha256,source,details)
  select z,'publicity',d,h,'profile','{"seo_opt_in":"true"}'::jsonb from unnest(array[a,b,c]) z;
  set local session_replication_role=replica;
  insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
  select a,'Электроника '||n,'Тест','Электроника',city,1000,'open',false,now()+interval '1 day' from generate_series(1,5)n;
  insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
  values(b,'Диван','Тест','Мебель',city,1000,'open',false,now()+interval '1 day'),
        (c,'Стол','Тест','Мебель',city,1000,'open',false,now()+interval '1 day');
  insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
  values(x,'Без разрешения 1','Тест','Электроника',city,1000,'open',false,now()+interval '1 day') returning id into no_perm;
  insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
  values(x,'Без разрешения 2','Тест','Электроника',city,1000,'open',false,now()+interval '1 day') returning id into deleted;
  set local session_replication_role=origin;
  select array_agg(id) into ids from public.requests where buyer_id in (a,b,c);
  select array_agg(id) into group_ids from public.requests where buyer_id=a;
  if has_function_privilege('anon','public.gimmi_seo_page_ready(uuid[])','execute')
     or has_function_privilege('authenticated','public.gimmi_seo_page_ready(uuid[])','execute')
     or has_function_privilege('anon','public.gimmi_seo_city_ready(text)','execute') then raise exception 'FAIL подсчёт авторов доступен обычной роли'; end if;
  if not has_function_privilege('service_role','public.gimmi_seo_page_ready(uuid[])','execute') then raise exception 'FAIL нет права у задачи'; end if;
  set local role service_role;
  if not public.gimmi_seo_page_ready(ids) or public.gimmi_seo_page_ready(group_ids) or public.gimmi_seo_page_ready(ids[1:2])
    then raise exception 'FAIL порог города/одного автора/двух id'; end if;
  reset role;
  set local session_replication_role=replica;
  update public.requests set status='closed' where id=no_perm;
  delete from public.requests where id=deleted;
  set local session_replication_role=origin;
  set local role anon;
  ordinary:=public.gimmi_seo_allowed(ids||array[no_perm,deleted,gen_random_uuid()]);
  if cardinality(ordinary)<>7 or no_perm=any(ordinary) or deleted=any(ordinary) then raise exception 'FAIL разрешение после закрытия/удаления'; end if;
  reset role;
  select array_agg(id) into ordinary from public.requests where buyer_id in (a,b);
  if public.gimmi_seo_page_ready(ordinary) then raise exception 'FAIL невидимые карточки третьего автора учитываются'; end if;
  update gimmi_v157_private.publicity set seo=false where user_id=c;
  if public.gimmi_seo_page_ready(ids) then raise exception 'FAIL отзыв разрешения не учтён'; end if;
  update gimmi_v157_private.publicity set seo=true where user_id=c;
  raise notice 'ok 951/957/982: точные id, отдельные пороги, отказ/закрытие/удаление, отзыв, права';
  -- 20 тыс. и 70 тыс. открытых синтетических желаний, точная выборка до 5000 id.
  for total in select unnest(array[20000,70000]) loop
    set local session_replication_role=replica;
    insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at)
    select (array[a,b,c])[1+(n%3)],'Товар '||n,'Тест','Электроника','Синтетический город '||(n%100),1000,'open',false,now()+interval '1 day'
    from generate_series(1,case when total=20000 then 20000 else 50000 end)n;
    set local session_replication_role=origin;
    analyze public.requests;
    select array_agg(id) into ordinary from (select id from public.requests where buyer_id in(a,b,c) order by id limit 5000) p;
    perform set_config('statement_timeout','3s',true);
    t:=clock_timestamp(); if not public.gimmi_seo_page_ready(ordinary) then raise exception 'FAIL порог 5000'; end if;
    ms:=extract(epoch from clock_timestamp()-t)*1000;
    raise notice 'SEO % открытых строк: проверка % точных id = % ms', total,cardinality(ordinary),round(ms,2);
    t:=clock_timestamp(); if not public.gimmi_seo_city_ready('Синтетический город 1') then raise exception 'FAIL город'; end if;
    ms:=extract(epoch from clock_timestamp()-t)*1000;
    raise notice 'SEO % открытых строк: старый служебный подсчёт города = % ms',total,round(ms,2);
  end loop;
end $$;
rollback;

begin;
-- Реальные INSERT от разных покупателей + проверка видимости и очереди модератора.
do $$
declare f record; u uuid; r uuid; hit boolean;
begin
 for f in select * from (values
 ('Приемник зарубежных спутниковых каналов',false),
 ('Приёмник зарубежных спутниковых ТВ каналов',false),
 ('Книга про Starlink',false),('Наклейка Starlink',false),('Игрушка Starlink',false),
 ('Терминал Starlink',true),('Терминал OneWeb',true),('Комплект Starlink с чехлом',true),
 ('Антенна Starlink с наклейкой',true),('Передатчик иностранной спутниковой связи',true),('Приемник зарубежных спутниковых данных, ТВ не нужен',true)
 ) v(title,flag) loop
   select exists(select 1 from gimmi_v151_safety.scan(f.title,'listing') where code='review_foreign_satellite' and severity='review') into hit;
   if hit is distinct from f.flag then raise exception 'FAIL правило % → %',f.title,hit; end if;
   if exists(select 1 from gimmi_v151_safety.scan(f.title,'listing') where severity='block') then raise exception 'FAIL запрет вместо проверки %',f.title; end if;
   u:=gen_random_uuid();r:=gen_random_uuid();
   insert into auth.users(id,email) values(u,u||'@satellite.test');
   insert into public.profiles(id,display_name,city) values(u,'Тест спутник','Москва') on conflict(id) do nothing;
   perform set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
   set local role authenticated;
   insert into public.requests(id,buyer_id,title,description,category,city,budget) values(r,u,f.title,'Описание','Электроника','Москва',5000);
   reset role;
   if (select is_hidden from public.requests where id=r) is distinct from f.flag then raise exception 'FAIL видимость %',f.title; end if;
   if exists(select 1 from gimmi_v151_safety.queue where request_id=r and status='pending') is distinct from f.flag then raise exception 'FAIL очередь %',f.title; end if;
   raise notice 'ok 992: % → проверка %',f.title,f.flag;
 end loop;
end $$;
rollback;
