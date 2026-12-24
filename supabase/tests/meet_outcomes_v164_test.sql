-- ГИММИ 164.3.81 (аудит, п. 286): вопрос после встречи, счётчик организатора, запрет после подтверждённой жалобы.
-- psql -X -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/meet_outcomes_v164_test.sql
begin;
do $$
declare
  org uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  u uuid; v_meet uuid; v_prop uuid; v_second uuid; d jsonb; n integer;
begin
  set local session_replication_role = replica;
  foreach u in array array[org, a, b, c, x] loop
    insert into auth.users (id, email) values (u, u || '@test.local');
    insert into public.profiles (id, display_name) values (u, 'Тест');
  end loop;
  set local session_replication_role = origin;

  -- встреча закончилась 7 часов назад: организатор и трое участников
  insert into gimi_meet_private.meets (author_id, title, format, city, needed, status, terms_version) values (org, 'Футбол во дворе', 'football', 'Пермь', 3, 'booked', 1) returning id into v_meet;
  insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, status)
  values (v_meet, org, now() - interval '7 hours', 'Поле у школы', 0, now() - interval '1 day', 'accepted') returning id into v_prop;
  update gimi_meet_private.meets set chosen_proposal_id = v_prop where id = v_meet;
  insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state)
  values (v_meet, org, 1, 'confirmed'), (v_meet, a, 1, 'confirmed'), (v_meet, b, 1, 'confirmed'), (v_meet, c, 1, 'confirmed'), (v_meet, x, 1, 'reserve');

  perform gimi_meet_private.close_due();
  assert (select status from gimi_meet_private.meets where id = v_meet) = 'done', 'встреча закрыта';
  assert (select count(*) from public.notifications where title = 'Как прошла встреча?' and recipient_id in (a, b, c)) = 3, 'вопрос каждому участнику';
  assert not exists (select 1 from public.notifications where title = 'Как прошла встреча?' and recipient_id in (org, x)), 'организатору и резерву вопроса нет';
  perform gimi_meet_private.close_due(); perform gimi_meet_private.ask_outcome(v_meet);
  assert (select count(*) from public.notifications where title = 'Как прошла встреча?' and recipient_id = a) = 1, 'вопрос один раз';

  -- из уведомления открывается эта встреча, чужое уведомление её не раскрывает
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select public.gimi_meet_next_v107('target', (select notice_id from gimi_meet_private.outcomes where meet_id = v_meet and user_id = a)) into d;
  assert d->>'meet_id' = v_meet::text, 'уведомление ведёт к встрече';
  select public.gimi_meet_next_v107('target', (select notice_id from gimi_meet_private.outcomes where meet_id = v_meet and user_id = b)) into d;
  assert d->>'meet_id' is null, 'чужое уведомление не раскрывает встречу';

  -- один ответ «не пришёл» ничего не меняет, два — меняют; уведомление прочитано; организатор узнаёт один раз
  d := public.gimmi_meet_outcome(v_meet, false);
  assert (d->>'missed')::boolean = false and d#>>'{outcome,answer}' = 'false' and d#>>'{terms,organizer,held}' = '1', 'один ответ: ' || d::text;
  assert (select n2.read_at is not null from public.notifications n2 join gimi_meet_private.outcomes o on o.notice_id = n2.id where o.user_id = a), 'вопрос прочитан';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  d := public.gimmi_meet_outcome(v_meet, false);
  assert (d->>'missed')::boolean and d#>>'{terms,organizer,held}' = '0' and d#>>'{terms,organizer,missed}' = '1', 'два ответа: ' || d::text;
  assert position(a::text in d::text) = 0, 'чужие ответы не названы';
  d := public.gimmi_meet_outcome(v_meet, false);
  assert (select count(*) from public.notifications where recipient_id = org and title like 'Участники отметили%') = 1, 'организатор узнал один раз';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.gimmi_meet_outcome(v_meet, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  d := public.gimmi_meet_outcome(v_meet, true);
  assert not (d->>'missed')::boolean, 'ответ можно изменить';

  -- отвечает только участник и только 14 дней
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_meet_outcome(v_meet, false); assert false, 'резерв ответил'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', org, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_meet_outcome(v_meet, true); assert false, 'организатор ответил'; exception when insufficient_privilege then null; end;
  update gimi_meet_private.outcomes set asked_at = now() - interval '15 days' where meet_id = v_meet and user_id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.gimmi_meet_outcome(v_meet, false); assert false, 'ответ после срока'; exception when object_not_in_prerequisite_state then null; end;

  -- гость видит счётчик организатора, но не ответы
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  d := public.gimi_meet_get_v101(v_meet);
  assert d#>>'{terms,organizer,held}' = '1' and d->'outcome' = 'null'::jsonb, 'гость: ' || coalesce(d->>'outcome', 'null');

  -- подтверждённая жалоба: полгода нельзя организовывать, участвовать можно
  set local session_replication_role = replica;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, status, reported_user_id) values (a, 'meet', v_meet, 'fraud', 'new', org);
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', json_build_object('sub', org, 'role', 'authenticated')::text, true);
  d := public.gimi_meet_v101('create', '{"title":"Новая встреча","city":"Пермь","needed":3}');
  assert d->>'id' is not null, 'новая жалоба ещё не запрещает';
  update public.hochu_reports set status = 'resolved', reviewed_at = now() where reporter_id = a and target_id = v_meet;
  begin perform public.gimi_meet_v101('create', '{"title":"Ещё встреча","city":"Пермь","needed":3}'); assert false, 'создал при подтверждённой жалобе';
  exception when insufficient_privilege then assert sqlerrm like 'Организовывать встречи можно будет после%', sqlerrm; end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  v_second := (public.gimi_meet_v101('create', '{"title":"Встреча другого","city":"Пермь","needed":3}'))->>'id';
  perform set_config('request.jwt.claims', json_build_object('sub', org, 'role', 'authenticated')::text, true);
  begin perform public.gimi_meet_v101('propose', jsonb_build_object('id', v_second, 'starts_at', now() + interval '3 days', 'confirm_deadline', now() + interval '2 days', 'address', 'Парк', 'price', 0)); assert false, 'предложил условия';
  exception when insufficient_privilege then null; end;
  perform public.gimi_meet_v101('interest', jsonb_build_object('id', v_second));
  update public.hochu_reports set reviewed_at = now() - interval '181 days' where reporter_id = a and target_id = v_meet;
  perform public.gimi_meet_v101('propose', jsonb_build_object('id', v_second, 'starts_at', now() + interval '3 days', 'confirm_deadline', now() + interval '2 days', 'address', 'Парк', 'price', 0));

  -- права
  assert not has_function_privilege('anon', 'public.gimmi_meet_outcome(uuid,boolean)', 'execute'), 'гость не отвечает';
  assert not has_table_privilege('authenticated', 'gimi_meet_private.outcomes', 'select'), 'ответы закрыты';
  assert (select count(*) from gimmi_core.deletion_gaps()) = 0, 'удаление аккаунта';
  raise notice 'meet_outcomes_v164: все проверки пройдены';
end $$;
rollback;
