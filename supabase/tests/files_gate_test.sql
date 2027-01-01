-- Аудит 164.3.136: SEC-003 — вложение чата и голосовое без проверки сервером не отправить; PERF-009 — маленькая копия живёт и стирается с фото.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/files_gate_test.sql
\set QUIET on
begin;
create function pg_temp.ok(name text, yes boolean, more text default '') returns void language plpgsql as $$ begin
  if yes is not true then raise exception 'FAIL %: %', name, more; end if; raise notice 'ok  %', name; end $$;
create function pg_temp.says(q text) returns text language plpgsql as $$ begin execute q; return 'прошло'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.put(b text, n text, who uuid) returns uuid language sql as $$ insert into storage.objects (bucket_id, name, owner, owner_id, created_at, metadata) values (b, n, who, who::text, now(), '{"size":900,"mimetype":"application/pdf"}') returning id $$;
do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); chat uuid; msg uuid; msg2 uuid; p text; v text; q text; m text; w uuid; o text; small text; n int; begin
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (a, a || '@test.local', now() - interval '60 days'), (b, b || '@test.local', now() - interval '60 days');
  insert into public.profiles (id, display_name, city) values (a, 'А', 'Пермь'), (b, 'Б', 'Пермь') on conflict do nothing;
  insert into public.hochu_direct_chats_v237 (user_low, user_high) values (least(a, b), greatest(a, b)) returning id into chat;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (chat, a, 'Файл') returning id into msg;
  insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (chat, a, 'Голос') returning id into msg2;
  set local session_replication_role = origin;
  p := a || '/' || chat || '/' || gen_random_uuid() || '.pdf'; v := a || '/direct/' || chat || '/' || gen_random_uuid() || '.ogg';
  perform pg_temp.put('hochu-chat-files-v30', p, a); perform pg_temp.put('hochu-voice-v55', v, a);
  q := format('insert into hochu_service_private.chat_files (chat_id, message_id, owner_id, path, name, mime, size) values (%L, %L, %L, %L, ''a.pdf'', ''application/pdf'', 900)', chat, msg, a, p);
  perform pg_temp.ok('файл свой, чужому — нет', public.gimmi_file_owned('hochu-chat-files-v30', p, a) and public.gimmi_file_owned('hochu-voice-v55', v, a) and not public.gimmi_file_owned('hochu-chat-files-v30', p, b) and not public.gimmi_file_checked('hochu-chat-files-v30', p, b));
  begin execute q; raise exception 'откат' using errcode = 'ZZ001'; exception when sqlstate 'ZZ001' then null; end;
  perform pg_temp.ok('выключатель выключен — отправка прежняя', not (select enabled from gimmi_v156_private.flags where key = 'chat_file_check'));
  update gimmi_v156_private.flags set enabled = true where key in ('chat_file_check', 'photo_small');
  m := pg_temp.says(q);
  perform pg_temp.ok('непроверенный файл не отправить', m = '55000 Файл не прошёл проверку. Прикрепи его ещё раз' and not exists (select 1 from hochu_service_private.chat_files where path = p), m);
  perform public.gimmi_file_checked('hochu-chat-files-v30', p, a);
  delete from storage.objects where bucket_id = 'hochu-chat-files-v30' and name = p; perform pg_temp.put('hochu-chat-files-v30', p, a);
  m := pg_temp.says(q);
  perform pg_temp.ok('подменённый после проверки файл тоже не отправить', m = '55000 Файл не прошёл проверку. Прикрепи его ещё раз' and not exists (select 1 from hochu_service_private.chat_files where path = p), m);
  perform public.gimmi_file_checked('hochu-chat-files-v30', p, a); m := pg_temp.says(q);
  perform pg_temp.ok('проверенный файл отправлен', m = 'прошло' and exists (select 1 from hochu_service_private.chat_files where path = p), m);
  q := format('insert into hochu_trade_private.voices (kind, context_id, message_id, owner_id, path, mime, size, duration_ms, fingerprint) values (''direct'', %L, %L, %L, %L, ''audio/ogg'', 900, 1000, ''f'')', chat, msg2, a, v);
  m := pg_temp.says(q);
  perform pg_temp.ok('непроверенное голосовое не отправить', m = '55000 Запись не прошла проверку. Отправь её ещё раз' and not exists (select 1 from hochu_trade_private.voices where path = v), m);
  perform public.gimmi_file_checked('hochu-voice-v55', v, a); m := pg_temp.says(q);
  perform pg_temp.ok('проверенное голосовое отправлено', m = 'прошло', m);
  perform pg_temp.ok('отметку ставит только сервер', not has_function_privilege('authenticated', 'public.gimmi_file_checked(text, text, uuid)', 'execute') and not has_function_privilege('anon', 'public.gimmi_file_checked(text, text, uuid)', 'execute') and not has_schema_privilege('authenticated', 'gimmi_files', 'usage'));

  -- PERF-009
  w := gen_random_uuid(); o := a || '/' || w || '/' || gen_random_uuid() || '.jpg'; small := replace(o, '.jpg', '-s.jpg');
  perform pg_temp.ok('копия без своего фото не принимается', not public.gimmi_photo_slot('hochu-request-images', small) and public.gimmi_photo_slot('hochu-request-images', o));
  perform pg_temp.put('hochu-request-images', o, a);
  perform pg_temp.ok('рядом с фото — принимается, у предложений — нет', public.gimmi_photo_slot('hochu-request-images', small) and not public.gimmi_photo_slot('hochu-offer-images', small));
  update gimmi_v156_private.flags set enabled = false where key = 'photo_small';
  perform pg_temp.ok('выключатель выключен — копии не принимаются', not public.gimmi_photo_slot('hochu-request-images', small));
  set local session_replication_role = replica;
  insert into public.requests (id, buyer_id, title, category, city, budget, expires_at, image_paths) values (w, a, 'Стол', 'Мебель', 'Пермь', 1000, now() + interval '9 days', array[o]);
  set local session_replication_role = origin;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', a)::text, true);
  perform pg_temp.put('hochu-request-images', small, a);
  m := pg_temp.says(format('delete from storage.objects where name = %L', small));
  perform pg_temp.ok('копия досылается к прикреплённому фото, но стереть её отдельно нельзя', m = '42501 Сначала удали фотографию из карточки или загрузи новую под другим именем' and exists (select 1 from storage.objects where name = small), m);
  perform set_config('request.jwt.claims', '', true);
  update storage.objects set created_at = now() - interval '2 days' where name in (o, small);
  perform pg_temp.ok('пока фото в желании, копия не лишняя', not exists (select 1 from gimmi_ops_v151.photo_orphans('unchecked', 5000) where path = small));
  update public.requests set image_paths = '{}' where id = w;
  perform pg_temp.ok('фото убрали из желания — копию найдёт очистка', exists (select 1 from gimmi_ops_v151.photo_orphans('unchecked', 5000) where path = small));
  delete from storage.objects where name = o;
  perform pg_temp.ok('стёрли фото — копия сразу в очереди на удаление', exists (select 1 from gimmi_ops_v151.file_trash where bucket = 'hochu-request-images' and path = small));
  perform pg_temp.ok('пробелов удаления нет', not exists (select 1 from gimmi_core.deletion_gaps()));
end $$;
rollback;
\echo files_gate: все проверки пройдены
