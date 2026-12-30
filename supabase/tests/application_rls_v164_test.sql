-- Аудит 960: проверка всех таблиц прикладных схем; реальные действия повторного предложения.
begin;
do $$
declare
  missing text;
  buyer uuid := gen_random_uuid(); seller uuid := gen_random_uuid();
  winner uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  source_wish uuid := gen_random_uuid(); target_wish uuid := gen_random_uuid();
  source_offer uuid := gen_random_uuid(); winning_offer uuid := gen_random_uuid();
  result jsonb; role_name text; actor uuid; denied boolean;
begin
  if to_regprocedure('public.stand_select_offer(uuid,numeric,text)') is null then raise exception 'Только синтетическая база'; end if;
  select string_agg(n.nspname||'.'||c.relname,', ' order by n.nspname,c.relname) into missing
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p') and not c.relrowsecurity
    and (n.nspname='public' or n.nspname ~ '^(gimmi|gimi|hochu)_' or exists(select from gimmi_core.modules m where m.schema_name=n.nspname));
  if missing is not null then raise exception 'Таблицы приложения без RLS: %',missing; end if;
  insert into auth.users(id,email) values
    (buyer,'rls-buyer-'||buyer||'@test.local'),(seller,'rls-seller-'||seller||'@test.local'),
    (winner,'rls-winner-'||winner||'@test.local'),(stranger,'rls-mod-'||stranger||'@test.local');
  insert into public.profiles(id,display_name,city) values (buyer,'B','Екатеринбург'),(seller,'S','Екатеринбург'),(winner,'W','Екатеринбург'),(stranger,'M','Екатеринбург') on conflict (id) do nothing;
  insert into public.hochu_admins(user_id) values(stranger) on conflict do nothing;
  set local session_replication_role=replica;
  insert into public.requests(id,buyer_id,title,description,category,city,budget,status,expires_at) values
    (source_wish,buyer,'Чайник тест RLS','Чайник для дома','Электроника','Екатеринбург',1500,'open',now()+interval '20 days'),
    (target_wish,stranger,'Чайник тест RLS','Чайник для дома','Электроника','Екатеринбург',1500,'open',now()+interval '20 days');
  insert into public.offers(id,request_id,seller_id,price,description) values
    (source_offer,source_wish,seller,900,'Чайник'),(winning_offer,source_wish,winner,1200,'Чайник');
  insert into public.deals(request_id,offer_id,buyer_id,seller_id,status) values (source_wish,winning_offer,buyer,winner,'selected');
  set local session_replication_role=origin;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  set local role authenticated;
  result:=public.gimmi_reoffer('watch',source_offer);
  if result->>'state'<>'watch' then raise exception 'FAIL функция владельца не может записать watch: %',result; end if;
  result:=public.gimmi_reoffer('state',source_offer);
  if result->>'state'<>'watch' then raise exception 'FAIL функция владельца не может прочитать watch'; end if;
  result:=public.gimmi_reoffer('find',source_offer);
  if not exists(select from jsonb_array_elements(result->'items') x where x->>'id'=target_wish::text) then raise exception 'FAIL нет подходящего желания: %',result; end if;
  result:=public.gimmi_reoffer('draft',source_offer,target_wish);
  if (result->>'price')::numeric<>900 then raise exception 'FAIL цена черновика'; end if;
  reset role;
  -- При ошибочной выдаче прав на таблицы ни один клиент не получает ни строки.
  grant usage on schema gimmi_reoffer to anon,authenticated;
  grant select,insert,update,delete on gimmi_reoffer.stock,gimmi_reoffer.seen,gimmi_reoffer.sent to anon,authenticated;
  foreach actor in array array[null::uuid,seller,buyer,stranger] loop
    role_name:=case when actor is null then 'anon' else 'authenticated' end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role',role_name)::text,true);
    execute format('set local role %I',role_name);
    if exists(select from gimmi_reoffer.stock) or exists(select from gimmi_reoffer.seen) or exists(select from gimmi_reoffer.sent) then
      raise exception 'FAIL RLS раскрыла запись роли %',role_name;
    end if;
    denied:=false;
    begin insert into gimmi_reoffer.stock(source,state) values(winning_offer,'sold');
    exception when insufficient_privilege then denied:=sqlerrm like 'new row violates row-level security policy%'; end;
    if not denied then raise exception 'FAIL RLS не запретила запись роли %',role_name; end if;
    reset role;
  end loop;
  if exists(select from gimmi_reoffer.stock where source=winning_offer) then raise exception 'FAIL запрещённая запись появилась'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',buyer,'role','authenticated')::text,true);
  set local role authenticated;
  denied:=false;
  begin perform public.gimmi_reoffer('sold',source_offer); exception when insufficient_privilege then denied:=sqlerrm='Предложение недоступно для повторной отправки'; end;
  if not denied then raise exception 'FAIL чужое повторное предложение'; end if;
  reset role;
  if (select state from gimmi_reoffer.stock where source=source_offer)<>'watch' then raise exception 'FAIL чужая операция изменила состояние'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  set local role authenticated;
  result:=public.gimmi_reoffer('sold',source_offer);
  if result->>'state'<>'sold' then raise exception 'FAIL продавец законно не смог изменить состояние'; end if;
  reset role;
  raise notice 'ok: все прикладные таблицы с RLS; гость/продавец/покупатель/модератор закрыты даже при выданных ACL; RPC владельца watch/state/find/draft/sold работает';
end $$;
rollback;
