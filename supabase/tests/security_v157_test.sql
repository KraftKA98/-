-- ГИММИ 157 (CL2-SEC-01, 03, 04, 06, 09): серверные проверки безопасности. Всё в транзакции, откатывается.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/security_v157_test.sql
\set QUIET on
begin;
-- SEC-03: дата создания желания задаёт сервер.
do $$ declare a uuid; r uuid; begin
  insert into auth.users (email) values ('s3a@test.local') returning id into a;
  insert into public.profiles (id, display_name) values (a, 'A') on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.requests (buyer_id, title, description, category, city, budget, created_at) values (a, 'Проверка SEC-03', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000, '2030-01-01') returning id into r;
  begin update public.requests set created_at = '2031-01-01' where id = r; exception when insufficient_privilege then null; end;
  reset role;
  if (select created_at from public.requests where id = r) > now() + interval '1 minute' then raise exception 'FAIL SEC-03: принята дата из будущего'; end if;
  raise notice 'ok  SEC-03: created_at из будущего не принимается ни при вставке, ни при изменении';
end $$;
-- SEC-04: быстрая сделка двумя новыми аккаунтами не попадает в рейтинг; настоящая — попадает.
do $$ declare a uuid; b uuid; r uuid; o uuid; d uuid; j jsonb; begin
  insert into auth.users (email) values ('s4a@test.local') returning id into a; insert into auth.users (email) values ('s4b@test.local') returning id into b;
  insert into public.profiles (id, display_name) values (a, 'A'), (b, 'B') on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (a, 'Проверка SEC-04', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, b, 900, 'Предложение') returning id into o;
  set local session_replication_role = replica;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (r, o, a, b, 'completed', now(), now()) returning id into d;
  insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment) values (d, a, b, 5, 'отлично');
  set local session_replication_role = origin;
  j := public.hochu_seller_reputation_v18(b);
  if (j->>'review_count')::int <> 0 or (j->>'unchecked_review_count')::int <> 1 then raise exception 'FAIL SEC-04: накрутка учтена %', j; end if;
  update auth.users set created_at = now() - interval '3 days' where id = a;
  update public.deals set selected_at = now() - interval '2 hours' where id = d;
  j := public.hochu_seller_reputation_v18(b);
  if (j->>'review_count')::int <> 1 or j->>'average_rating' <> '5.0' then raise exception 'FAIL SEC-04: настоящая сделка не учтена %', j; end if;
  raise notice 'ok  SEC-04: отзыв по сделке за секунды не влияет на рейтинг, по обычной — учитывается';
end $$;
-- SEC-09: входящие диалоги не съедают лимит; гостевые просмотры ограничены.
do $$ declare v uuid; x uuid; i int; r uuid; begin
  insert into auth.users (email) values ('s9v@test.local') returning id into v; insert into public.profiles (id, display_name) values (v, 'V') on conflict do nothing;
  for i in 1..11 loop
    insert into auth.users (email) values ('s9s' || i || '@test.local') returning id into x; insert into public.profiles (id, display_name) values (x, 'S' || i) on conflict do nothing;
    perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
    perform public.hochu_direct_chat_open_v237(v);
  end loop;
  insert into auth.users (email) values ('s9f@test.local') returning id into x; insert into public.profiles (id, display_name) values (x, 'F') on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  perform public.hochu_direct_chat_open_v237(x);
  for i in 1..9 loop insert into auth.users (email) values ('s9g' || i || '@test.local') returning id into x; insert into public.profiles (id, display_name) values (x, 'G' || i) on conflict do nothing; perform public.hochu_direct_chat_open_v237(x); end loop;
  insert into auth.users (email) values ('s9h@test.local') returning id into x; insert into public.profiles (id, display_name) values (x, 'H') on conflict do nothing;
  begin perform public.hochu_direct_chat_open_v237(x); raise exception 'FAIL SEC-09: лимит своих диалогов не сработал';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  insert into public.requests (buyer_id, title, description, category, city, budget) values (v, 'Проверка SEC-09', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  for i in 1..80 loop perform public.gimi_wish_view_v143(r, gen_random_uuid()::text); end loop;
  if (select count(*) from gimi_v143_private.wish_views where request_id = r) <> 50 then raise exception 'FAIL SEC-09: гостевых просмотров %', (select count(*) from gimi_v143_private.wish_views where request_id = r); end if;
  raise notice 'ok  SEC-09: 11 входящих диалогов не мешают открыть свой, лимит своих — 10; гостевых просмотров не больше 50 в час';
end $$;
-- SEC-01: требование второго фактора нельзя включить без него; при включённом aal1 в CONTROL не пускает.
do $$ declare o uuid; begin
  insert into auth.users (email) values ('s1o@test.local') returning id into o; insert into public.profiles (id, display_name) values (o, 'O') on conflict do nothing;
  insert into public.hochu_owners (user_id) values (o);
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  if (public.gimmi_flags_admin_v156('list', '{}') -> 'mfa' ->> 'staff') is null then raise exception 'FAIL SEC-01: нет сводки защиты'; end if;
  begin perform public.gimmi_flags_admin_v156('set', '{"key":"admin_mfa_required","enabled":true,"note":"Проверка второго фактора"}'); raise exception 'FAIL SEC-01: включилось без второго фактора';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.gimmi_flags_admin_v156('set', '{"key":"admin_mfa_required","enabled":true,"note":"Проверка второго фактора"}');
  if gimmi_v156_private.admin_level() <> 'owner' then raise exception 'FAIL SEC-01: владелец с aal2 не пущен'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin perform gimmi_v156_private.admin_level(); raise exception 'FAIL SEC-01: aal1 пускает';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'ok  SEC-01: второй фактор для CONTROL — включается только с ним, без него не пускает';
end $$;
-- SEC-06: квота объёма файлов и закрытый список аватаров.
do $$ declare u uuid; begin
  insert into auth.users (email) values ('s6u@test.local') returning id into u;
  insert into storage.objects (bucket_id, name, owner, metadata, created_at) values ('hochu-chat-files-v30', u || '/big.bin', u, jsonb_build_object('size', 210 * 1024 * 1024), now());
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  begin insert into storage.objects (bucket_id, name, owner) values ('hochu-chat-files-v30', u || '/next.bin', u); raise exception 'FAIL SEC-06: квота не сработала';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'hochu_avatars_read') then raise exception 'FAIL SEC-06: публичный список аватаров'; end if;
  raise notice 'ok  SEC-06: сверх 200 МБ за сутки загрузка отклоняется; список аватаров закрыт';
end $$;
rollback;
