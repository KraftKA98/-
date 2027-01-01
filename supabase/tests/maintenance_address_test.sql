-- Аудит 164.3.136, MIG-019: новый адрес в режиме работ. Каждый отказ — с точным текстом и сверкой, что ничего не изменилось.
\set QUIET on
begin;
create function pg_temp.ok(name text, yes boolean, more text default '') returns void language plpgsql as $$ begin
  if yes is not true then raise exception 'FAIL %: %', name, more; end if; raise notice 'ok  %', name; end $$;
create function pg_temp.says(u text) returns text language plpgsql as $$ begin perform public.gimmi_maintenance_address(u); return 'прошло'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
do $$ declare boss uuid := gen_random_uuid(); other uuid := gen_random_uuid(); m text; u text; begin
  insert into auth.users (id, email) values (boss, boss || '@test.local'), (other, other || '@test.local');
  insert into public.hochu_owners (user_id) values (boss);
  insert into public.hochu_admins (user_id) values (other) on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', boss, 'aal', 'aal2')::text, true);
  m := pg_temp.says('https://gimmi.ru');
  perform pg_temp.ok('без работ адрес не задать', m = '55000 Новый адрес задают, пока идут работы' and public.gimmi_maintenance_status() -> 'moved_to' = 'null', m);
  update gimmi_maintenance.state set enabled = true, until_at = now() + interval '1 hour' where singleton;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', other, 'aal', 'aal2')::text, true);
  m := pg_temp.says('https://gimmi.ru');
  perform pg_temp.ok('не владельцу — отказ', m = '42501 Только владелец может менять режим работ' and public.gimmi_maintenance_status() -> 'moved_to' = 'null', m);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', boss, 'aal', 'aal2')::text, true);
  foreach u in array array['http://gimmi.ru', 'javascript:alert(1)', 'https://gimmi.ru@evil.ru', 'https://gimmi.ru?x=1', 'https://gimmi.ru/#a', 'https://gimmi', 'https://gimmi.ru:8080', 'https://1.2.3.4', 'https://gim mi.ru', 'https://gimmi.ru/' || repeat('a', 200)] loop
    m := pg_temp.says(u);
    perform pg_temp.ok('не адрес: ' || left(u, 40), m like '22023 Нужен адрес вида https://gimmi.ru%' and public.gimmi_maintenance_status() -> 'moved_to' = 'null', m);
  end loop;
  foreach u in array array['https://gimmi.ru', 'https://xn--c1akap.xn--p1ai/', 'https://kraftka98.github.io/gimi/'] loop
    m := pg_temp.says(' ' || u || ' ');
    perform pg_temp.ok('принят: ' || u, m = 'прошло' and public.gimmi_maintenance_status() ->> 'moved_to' = u, m);
  end loop;
  perform pg_temp.ok('гость видит адрес, менять не может', has_function_privilege('anon', 'public.gimmi_maintenance_status()', 'execute') and not has_function_privilege('anon', 'public.gimmi_maintenance_address(text)', 'execute'));
  perform public.gimmi_maintenance_address('');
  perform pg_temp.ok('пустая строка убирает адрес', public.gimmi_maintenance_status() -> 'moved_to' = 'null');
  perform public.gimmi_maintenance_address('https://gimmi.ru');
  update gimmi_maintenance.state set enabled = false where singleton;
  perform pg_temp.ok('работы кончились — адрес стёрт и сам не вернётся', public.gimmi_maintenance_status() -> 'moved_to' = 'null');
  perform pg_temp.ok('пробелов удаления нет', not exists (select 1 from gimmi_core.deletion_gaps()));
end $$;
rollback;
\echo maintenance_address: все проверки пройдены
