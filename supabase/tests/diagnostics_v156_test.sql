-- ГИММИ 156 (AUD-022): приём диагностики по модулям. Синтетические данные, только локальный стенд.
begin;
create function pg_temp.as_anon() returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true); end $$;
create function pg_temp.rejected(d jsonb) returns boolean language plpgsql as $$ begin
  perform public.gimi_launch_v62('record', d); return false;
exception when others then return sqlstate = '22023'; end $$;

select pg_temp.as_anon();
do $$ declare r jsonb; begin
  r := public.gimi_launch_v62('capabilities', '{}');
  assert r->>'version' = '62.0.0' and (r->>'modules')::boolean and (r->>'any_version')::boolean, 'capabilities ' || r::text;
  -- Гость сообщает категорию, модуль и функцию; версия выпуска любая вида N.N.N
  assert (public.gimi_launch_v62('record', '{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"trust-v142","fn":"load"}')->>'accepted')::boolean;
  assert (public.gimi_launch_v62('record', '{"code":"js_error","phase":"catalog","agent":"safari","version":"154.3.0"}')->>'accepted')::boolean, 'без модуля';
  -- Ничего лишнего: текст, стек, адрес, id — отклоняются целиком
  assert pg_temp.rejected('{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"x","fn":"y","message":"secret"}'), 'лишнее поле';
  assert pg_temp.rejected('{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"https://evil.example/x","fn":"y"}'), 'адрес в модуле';
  assert pg_temp.rejected('{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"trust-v142","fn":"a b"}'), 'пробел в функции';
  assert pg_temp.rejected(('{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"' || repeat('a', 41) || '","fn":"y"}')::jsonb), 'длинный модуль';
  assert pg_temp.rejected(('{"code":"caught_error","phase":"home","agent":"other","version":"156.0.0","module":"m","fn":"' || repeat('f', 61) || '"}')::jsonb), 'длинная функция';
  assert pg_temp.rejected('{"code":"caught_error","phase":"home","agent":"other","version":"latest","module":"m","fn":"f"}'), 'версия';
  assert pg_temp.rejected('{"code":"anything","phase":"home","agent":"other","version":"156.0.0"}'), 'категория';
  -- Сводка только администрации
  begin perform public.gimi_launch_v62('summary', '{}'); raise exception 'summary доступна гостю'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select hits from gimi_launch_private.diagnostics where module = 'trust-v142' and fn = 'load' and code = 'caught_error') = 1, 'строка с модулем';
  assert exists (select 1 from gimi_launch_private.diagnostics where module = '' and fn = '' and code = 'js_error'), 'строка без модуля';
  -- Прямая запись с недопустимым именем отклоняется ограничением таблицы
  begin insert into gimi_launch_private.diagnostics (minute_at, code, phase, agent, version, module, fn) values (now(), 'js_error', 'home', 'other', '156.0.0', 'Bad Name', 'f'); raise exception 'ограничение module не сработало';
  exception when check_violation then null; end;
  -- Хранение 7 дней — как обещает Политика, разделы 2 и 6 (аудит 116, п. 730)
  insert into gimi_launch_private.diagnostics (minute_at, code, phase, agent, version, module, fn) values
    (date_trunc('minute', now() - interval '6 days'), 'js_error', 'home', 'other', '156.0.0', 'old-ok', 'f'),
    (date_trunc('minute', now() - interval '8 days'), 'js_error', 'home', 'other', '156.0.0', 'old-gone', 'f');
  insert into gimmi_pure.metrics (day, device, metric, value) values (current_date, 'mobile', 'LCP', 7300), (current_date - 6, 'mobile', 'LCP', 7300), (current_date - 7, 'mobile', 'LCP', 7300), (current_date - 8, 'mobile', 'LCP', 7300);
  perform gimi_launch_private.clean();
  assert exists (select 1 from gimi_launch_private.diagnostics where module = 'old-ok'), 'удалена запись моложе 7 дней';
  assert not exists (select 1 from gimi_launch_private.diagnostics where module = 'old-gone'), 'не удалена запись старше 7 дней';
  assert (select array_agg(day order by day) from gimmi_pure.metrics where value = 7300) = array[current_date - 6, current_date], 'замеры скорости: должны остаться последние семь дней';
end $$;
-- Сводка администратора открывается и называет тот же срок
do $$ declare a uuid := gen_random_uuid(); r jsonb; begin
  set local session_replication_role = replica;
  insert into auth.users (id, email) values (a, 'diag-' || a || '@example.test');
  insert into public.profiles (id, display_name, city) values (a, 'Проверка сводки', 'Пермь');
  insert into public.hochu_admins (user_id) values (a);
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := gimi_launch_private.api('summary', '{}');
  assert r ->> 'retention_days' = '7' and jsonb_typeof(r -> 'errors') = 'array', 'сводка ' || r::text;
  perform set_config('request.jwt.claims', '', true);
end $$;
\echo 'diagnostics_v156: все проверки пройдены'
rollback;
