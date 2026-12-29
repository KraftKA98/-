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

  if (select string_agg(doc || ':' || kind, ',' order by doc) from gimmi_v157_private.consents where user_id = a)
     <> 'consent:accepted,privacy:notified,rules:accepted,terms:accepted' then raise exception 'FAIL вид записи при регистрации'; end if;
  -- Статус: у нового — ничего не ждёт, у старого аккаунта — 3 документа с отметкой и Политика в сообщении (п. 205).
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.gimmi_consent_status_v157();
  if jsonb_array_length(j -> 'pending') <> 0 or (select array_agg(x ->> 'doc' order by x ->> 'doc') from jsonb_array_elements(j -> 'notices') x) <> array['posting-rules','prohibited','recommendations'] then raise exception 'FAIL у нового аккаунта: только новые информационные документы %', j; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  j := public.gimmi_consent_status_v157();
  if jsonb_array_length(j -> 'pending') <> 3 or (select array_agg(x ->> 'doc' order by x ->> 'doc') from jsonb_array_elements(j -> 'notices') x) <> array['posting-rules','privacy','prohibited','recommendations'] then raise exception 'FAIL старый аккаунт: ожидалось 3 с отметкой и 4 информационных: %', j; end if;
  begin perform public.gimmi_consent_accept_v157(array['terms'], 'prompt'); ok := false;
  exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'FAIL принятие без согласия на обработку прошло'; end if;
  j := public.gimmi_consent_accept_v157(array['terms', 'consent', 'publicity'], 'prompt');
  if jsonb_array_length(j -> 'pending') <> 0 then raise exception 'FAIL после принятия остались документы: %', j -> 'pending'; end if;
  if exists (select 1 from gimmi_v157_private.consents where user_id = c and doc = 'publicity') then raise exception 'FAIL распространение принято без переключателей'; end if;
  perform public.gimmi_consent_accept_v157(array['terms', 'consent'], 'prompt');
  select count(*) into n from gimmi_v157_private.consents where user_id = c;
  if n <> 7 then raise exception 'FAIL повторное принятие продублировало записи: %', n; end if;
  raise notice 'ok  окно «Мы обновили документы»: статус, проверка отметок, без дублей';

  -- П. 918: новая редакция только Запрещённого контента не требует принятия; журнал не дублируется.
  update gimmi_v157_private.doc_revisions set revision = revision + 1 where doc = 'prohibited';
  j := public.gimmi_consent_status_v157();
  if jsonb_array_length(j -> 'pending') <> 0 or jsonb_array_length(j -> 'notices') <> 1 or j -> 'notices' -> 0 ->> 'doc' <> 'prohibited' then raise exception 'FAIL запрещённый контент: %', j; end if;
  perform public.gimmi_consent_seen(array['prohibited']); perform public.gimmi_consent_seen(array['prohibited']);
  if jsonb_array_length(public.gimmi_consent_status_v157() -> 'notices') <> 0 or
     (select count(*) from gimmi_v157_private.consents where user_id = c and kind = 'notified' and doc = 'prohibited' and revision = (select revision from gimmi_v157_private.doc_revisions where doc='prohibited')) <> 1
     or exists (select 1 from gimmi_v157_private.consents where user_id=c and doc='prohibited' and kind='accepted') then raise exception 'FAIL уведомление о запрещённом контенте'; end if;
  raise notice 'ok  п. 918: только уведомление, одна запись, без повторного показа';
  -- П. 205: изменилась только Политика — отметку не просим, сообщаем; «Понятно» пишет «уведомлён».
  update gimmi_v157_private.doc_revisions set revision = revision + 1 where doc in ('privacy', 'terms');
  j := public.gimmi_consent_status_v157();
  if jsonb_array_length(j -> 'pending') <> 0 or jsonb_array_length(j -> 'notices') <> 2 then raise exception 'FAIL мелкая правка просит отметку: %', j; end if;
  j := public.gimmi_consent_seen(array['privacy', 'publicity']);
  if jsonb_array_length(j -> 'notices') <> 1 or j -> 'notices' -> 0 ->> 'doc' <> 'terms' then raise exception 'FAIL уведомление не записано: %', j; end if;
  perform public.gimmi_consent_seen(array['privacy', 'terms']); perform public.gimmi_consent_seen(array['privacy', 'terms']);
  if (select count(*) from gimmi_v157_private.consents where user_id = c and kind = 'notified' and doc in ('privacy','terms') and revision = (select r.revision from gimmi_v157_private.doc_revisions r where r.doc = consents.doc)) <> 2
    then raise exception 'FAIL уведомления задвоены'; end if;
  -- Существенное изменение: владелец сдвинул дату — отметка нужна, хотя пользователь уже уведомлён.
  update gimmi_v157_private.doc_revisions set accept_from = revision where doc = 'terms';
  if (public.gimmi_consent_status_v157() -> 'pending' -> 0 ->> 'doc') <> 'terms' then raise exception 'FAIL существенная правка не запрошена'; end if;
  begin perform public.gimmi_consent_accept_v157(array['consent'], 'prompt'); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'FAIL соглашение обойдено чужой отметкой'; end if;
  if jsonb_array_length(public.gimmi_consent_accept_v157(array['terms'], 'prompt') -> 'pending') <> 0 then raise exception 'FAIL соглашение не принято'; end if;
  -- Изменилось Согласие — нужна только его отметка.
  update gimmi_v157_private.doc_revisions set revision = revision + 1, accept_from = revision + 1 where doc = 'consent';
  j := public.gimmi_consent_status_v157() -> 'pending';
  if jsonb_array_length(j) <> 1 or j -> 0 ->> 'doc' <> 'consent' then raise exception 'FAIL изменение Согласия: %', j; end if;
  if jsonb_array_length(public.gimmi_consent_accept_v157(array['consent'], 'prompt') -> 'pending') <> 0 then raise exception 'FAIL согласие не записано'; end if;
  raise notice 'ok  п. 205: Политика и мелкие правки — уведомление, существенные и Согласие — отметка';

  -- Гость и посторонний не читают журнал напрямую.
  set local role authenticated;
  begin perform 1 from gimmi_v157_private.consents limit 1; ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  if not ok then raise exception 'FAIL журнал читается напрямую'; end if;
  set local role anon;
  begin perform public.gimmi_consent_accept_v157(array['terms','consent'], 'prompt'); ok := false; exception when insufficient_privilege then ok := true; end;
  begin perform public.gimmi_consent_seen(array['privacy']); ok := false; exception when insufficient_privilege then null; end;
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
  if not exists (select 1 from jsonb_array_elements(j -> 'Согласия' -> 'журнал документов') x where x ->> 'вид' = 'уведомлён о редакции') then raise exception 'FAIL в выгрузке нет вида записи'; end if;
  if j -> 'Прочие записи' ? 'consents · user_id' then raise exception 'FAIL журнал задвоен в «Прочих записях»'; end if;
  raise notice 'ok  выгрузка: журнал документов и настройки распространения';
end $$;
rollback;
