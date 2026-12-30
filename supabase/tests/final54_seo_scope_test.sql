begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); city text := 'Тестоград54';
  d date; h text;
begin
  select revision, sha256 into d,h from gimmi_v157_private.doc_revisions where doc='publicity';
  insert into auth.users(id,email) values (a,'a54-'||a||'@example.test'),(b,'b54-'||b||'@example.test'),(c,'c54-'||c||'@example.test');
  insert into gimmi_v157_private.publicity(user_id,seo) values (a,true),(b,true),(c,true) on conflict(user_id) do update set seo=true;
  insert into gimmi_v157_private.consents(user_id,doc,revision,sha256,source,details) values
    (a,'publicity',d,h,'profile','{"seo_opt_in":"true"}'),(b,'publicity',d,h,'profile','{"seo_opt_in":"true"}');
  set local session_replication_role=replica;
  insert into public.requests(buyer_id,title,description,category,city,budget,status,is_hidden,expires_at) values
    (a,'Желание один','Описание','Электроника',city,1000,'open',false,now()+interval '1 day'),
    (a,'Желание два','Описание','Мебель',city,1000,'open',false,now()+interval '1 day'),
    (a,'Желание три','Описание','Мебель',city,1000,'open',false,now()+interval '1 day'),
    (b,'Желание четыре','Описание','Мебель','г. Тестоград54.',1000,'open',false,now()+interval '1 day'),
    (c,'Желание пять','Описание','Электроника',city,1000,'open',false,now()+interval '1 day');
  set local session_replication_role=origin;
  execute 'set local role service_role';
  if public.gimmi_seo_city_ready(city) is distinct from false then raise exception 'FAIL не учитывается согласие'; end if;
  reset role;
  insert into gimmi_v157_private.consents(user_id,doc,revision,sha256,source,details) values
    (c,'publicity',d,h,'profile','{"seo_opt_in":"true"}');
  execute 'set local role service_role';
  if public.gimmi_seo_city_ready(city) is distinct from true then raise exception 'FAIL три автора'; end if;
  if public.gimmi_seo_city_ready('чужой город') is distinct from false then raise exception 'FAIL чужой город'; end if;
  reset role;
  if has_function_privilege('anon','public.gimmi_seo_city_ready(text)','execute') then raise exception 'FAIL старый произвольный подсчёт доступен гостям'; end if;
  if has_function_privilege('anon','gimmi_pure.city_key(text)','execute') then raise exception 'FAIL служебная функция'; end if;
  update public.requests set is_hidden=true where buyer_id=c;
  execute 'set local role service_role';
  if public.gimmi_seo_city_ready(city) is distinct from false then raise exception 'FAIL скрытое желание'; end if;
  reset role;
  raise notice 'ok SEO: три автора с согласиями, учтены разные написания, скрытые записи исключены';
end $$;
rollback;
