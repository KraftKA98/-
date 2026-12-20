-- ГИММИ 157.3.0 (CL2-LAW-02, CL2-LAW-10): журнал согласий и запреты на распространение.
-- Всё в транзакции, откатывается. Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/consents_v157_test.sql
\set QUIET on
begin;
do $$ declare a uuid; b uuid; c uuid; r uuid; n int; j jsonb; ok boolean; begin
  -- Регистрация по почте: отметки из формы попадают в журнал (4 документа), без отметок — ничего.
  insert into auth.users (email, raw_user_meta_data) values ('a-c157@test.local',
    '{"gimmi_consent":{"docs":["terms","rules","consent","privacy"],"source":"email"}}') returning id into a;
  insert into auth.users (email, raw_user_meta_data) values ('b-c157@test.local', '{"gimmi_consent":{"docs":["terms"],"source":"email"}}') returning id into b;
  insert into auth.users (email) values ('c-c157@test.local') returning id into c;
  select count(*) into n from gimmi_v157_private.consents where user_id = a and source = 'email';
  if n <> 4 then raise exception 'FAIL регистрация с отметками: % записей, ожидалось 4', n; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id in (b, c)) then raise exception 'FAIL записи без обеих отметок'; end if;
  if exists (select 1 from gimmi_v157_private.consents c join gimmi_v157_private.doc_revisions r using (doc)
             where c.user_id = a and (c.revision <> r.revision or c.sha256 <> r.sha256)) then raise exception 'FAIL редакция или хеш не совпали'; end if;
  raise notice 'ok  регистрация: отметки, редакция и хеш в журнале; без отметок — нет записи';

  -- Статус: у нового — ничего не ждёт, у старого аккаунта — 4 документа.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.gimmi_consent_status_v157() -> 'pending') <> 0 then raise exception 'FAIL у нового аккаунта есть непринятые документы'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if jsonb_array_length(public.gimmi_consent_status_v157() -> 'pending') <> 4 then raise exception 'FAIL старый аккаунт: ожидалось 4 непринятых'; end if;
  begin perform public.gimmi_consent_accept_v157(array['terms'], 'prompt'); ok := false;
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'FAIL принятие без согласия на обработку прошло'; end if;
  j := public.gimmi_consent_accept_v157(array['terms', 'consent', 'publicity'], 'prompt');
  if jsonb_array_length(j -> 'pending') <> 0 then raise exception 'FAIL после принятия остались документы: %', j -> 'pending'; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id = c and doc = 'publicity') then raise exception 'FAIL распространение принято без переключателей'; end if;
  perform public.gimmi_consent_accept_v157(array['terms', 'consent'], 'prompt');
  select count(*) into n from gimmi_v157_private.consents where user_id = c;
  if n <> 4 then raise exception 'FAIL повторное принятие продублировало записи: %', n; end if;
  raise notice 'ok  окно «Мы обновили документы»: статус, проверка отметок, без дублей';

  -- Новая редакция — снова в списке.
  update gimmi_v157_private.doc_revisions set revision = revision + 1 where doc = 'terms';
  if (public.gimmi_consent_status_v157() -> 'pending' -> 0 ->> 'doc') <> 'terms' then raise exception 'FAIL новая редакция не запрошена'; end if;
  update gimmi_v157_private.doc_revisions set revision = revision - 1 where doc = 'terms';
  raise notice 'ok  новая редакция запрашивается повторно';

  -- Гость и посторонний не читают журнал напрямую.
  set local role authenticated;
  begin perform 1 from gimmi_v157_private.consents limit 1; ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  if not ok then raise exception 'FAIL журнал читается напрямую'; end if;
  set local role anon;
  begin perform public.gimmi_consent_accept_v157(array['terms','consent'], 'prompt'); ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  if not ok then raise exception 'FAIL гость вызывает принятие'; end if;
  raise notice 'ok  журнал закрыт: только свои записи через функции';

  -- LAW-10: фото гостям — по умолчанию скрыто, после разрешения — видно; запрет поисковикам.
  perform set_config('session_replication_role', 'replica', true); -- без проверки файла фото: здесь важен только путь
  insert into public.profiles (id, display_name, avatar_path) values (a, 'A', a::text || '/a.webp')
    on conflict (id) do update set avatar_path = excluded.avatar_path;
  perform set_config('session_replication_role', 'origin', true);
  insert into public.profiles (id, display_name) values (b, 'B') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.requests (buyer_id, title, description, category, city, budget) values (b, 'Проверка c157', 'Описание желания для проверки', 'Электроника', 'Екатеринбург', 1000) returning id into r;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.offers (request_id, seller_id, price, description) values (r, a, 900, 'Предложение A');
  if public.hochu_seller_reputation_v18(a) ->> 'avatar_path' is null then raise exception 'FAIL вошедший не видит фото'; end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if public.hochu_seller_reputation_v18(a) ->> 'avatar_path' is not null then raise exception 'FAIL гость видит фото по умолчанию'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if not r = any(public.gimmi_seo_hidden_v157()) then raise exception 'FAIL без разрешения'; end if;
  if has_function_privilege('anon','public.gimmi_publicity_save(boolean,boolean,date)','execute') then raise exception 'FAIL anon'; end if;
  begin
    perform public.gimmi_publicity_save(true,true,'2026-12-17');
    raise exception 'FAIL устаревшая редакция';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.gimmi_publicity_set_v157(false,true);
    raise exception 'FAIL старая форма';
  exception when invalid_parameter_value then null; end;
  j := public.gimmi_publicity_save(true, false,'2026-12-20');
  if not (j ->> 'photo_guests')::boolean then raise exception 'FAIL разрешение не сохранено'; end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if public.hochu_seller_reputation_v18(a) ->> 'avatar_path' is null then raise exception 'FAIL гость не видит разрешённое фото'; end if;
  if not r = any(public.gimmi_seo_hidden_v157()) then raise exception 'FAIL разрешение другого пользователя'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if (public.gimmi_publicity_v157()->>'seo')::boolean then raise exception 'FAIL по умолчанию'; end if;
  j := public.gimmi_publicity_save(false,true,'2026-12-20');
  if (j->>'photo_guests')::boolean or not (j->>'seo')::boolean then raise exception 'FAIL независимые разрешения'; end if;
  if r = any (public.gimmi_seo_hidden_v157()) then raise exception 'FAIL желание скрыто без запрета'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.gimmi_publicity_set_v157(false, false);
  if not r = any (public.gimmi_seo_hidden_v157()) then raise exception 'FAIL запрет поисковикам не учтён'; end if;
  select count(*) into n from gimmi_v157_private.consents where user_id = b and doc = 'publicity' and details is not null;
  if exists (select 1 from gimmi_v157_private.consents where user_id=b and doc='publicity' and revoked_at is null) then raise exception 'FAIL отзыв'; end if;
  if n <> 2 then raise exception 'FAIL изменение переключателей не в журнале'; end if;
  raise notice 'ok  распространение: фото гостям по разрешению, запрет поисковикам, запись в журнал';

  -- Выгрузка «Скачать мои данные» содержит журнал.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.gimi_data_export_v144();
  if jsonb_array_length(j -> 'Согласия' -> 'журнал документов') <> 5 then raise exception 'FAIL в выгрузке журнал: %', j -> 'Согласия' -> 'журнал документов'; end if;
  if (j -> 'Согласия' -> 'распространение' ->> 'фото профиля гостям')::boolean is not true then raise exception 'FAIL в выгрузке нет настроек распространения'; end if;
  if j -> 'Прочие записи' ? 'consents · user_id' then raise exception 'FAIL журнал задвоен в «Прочих записях»'; end if;
  raise notice 'ok  выгрузка: журнал документов и настройки распространения';
end $$;
rollback;
