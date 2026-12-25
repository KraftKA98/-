-- ГИММИ (новый аудит, пп. 576, 585, 561): фото профиля только из своей папки, прежнее фото стирается при замене,
-- имя файла в чате и в заявке компании получает расширение по настоящему типу и теряет невидимые знаки.
-- Всё в транзакции, откатывается.
\set QUIET on
begin;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000576' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.need(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FAIL %', p_what; end if; end $$;
create temp table f (k text primary key, path text not null);
grant select on f to authenticated;
create function pg_temp.p(p text) returns text language sql stable as $$ select path from f where k = p $$;
-- Смена фото от имени человека. Ответ: 'ok' или текст отказа.
create function pg_temp.avatar(p_user int, p_path text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  perform pg_temp.as_user(p_user);
  begin update public.profiles set avatar_path = p_path where id = pg_temp.u(p_user);
  exception when others then v := sqlerrm; end;
  perform pg_temp.as_service();
  return v;
end $$;
create function pg_temp.trashed(p_path text) returns boolean language sql stable as $$
  select exists (select 1 from gimmi_ops_v151.file_trash t where t.bucket = 'hochu-avatars' and t.path = p_path) $$;

-- 1 и 2 — люди с фото, 3 — модератор.
set session_replication_role = replica;
insert into auth.users (id, email, email_confirmed_at, created_at) select pg_temp.u(n), 'p576-' || n || '@test.local', now(), now() - interval '90 days' from generate_series(1, 3) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Екатеринбург' from generate_series(1, 3) n on conflict (id) do nothing;
insert into f values ('a1', pg_temp.u(1) || '/' || gen_random_uuid() || '.jpg'), ('a2', pg_temp.u(1) || '/' || gen_random_uuid() || '.jpg'),
  ('a3', pg_temp.u(1) || '/' || gen_random_uuid() || '.png'), ('old', pg_temp.u(1) || '/' || gen_random_uuid() || '.jpg'), ('b1', pg_temp.u(2) || '/' || gen_random_uuid() || '.jpg');
insert into storage.objects (bucket_id, name, owner, owner_id, created_at, updated_at, metadata)
  select 'hochu-avatars', path, split_part(path, '/', 1)::uuid, split_part(path, '/', 1), now() - case when k = 'old' then interval '3 days' else interval '2 hours' end, now() - interval '2 hours', '{"size": 2000, "mimetype": "image/jpeg"}'::jsonb from f;
insert into gimi_private.image_checks_v116 (bucket, name, object_id, object_version, width, height, bytes)
  select o.bucket_id, o.name, o.id, coalesce(o.version, o.updated_at::text, ''), 100, 100, 2000 from storage.objects o join f on f.path = o.name;
update public.profiles set avatar_path = pg_temp.p('b1') where id = pg_temp.u(2);
set session_replication_role = origin;

-- ── 576. В профиль принимается только файл из своей папки ──
do $$ declare v text; begin
  v := pg_temp.avatar(1, pg_temp.p('b1'));
  perform pg_temp.need(v = 'Фото профиля можно поставить только из своих файлов. Загрузи снимок заново', '576: чужое фото принято в профиль: ' || v);
  v := pg_temp.avatar(1, pg_temp.u(1) || '/вложенная/' || gen_random_uuid() || '.jpg');
  perform pg_temp.need(v like 'Фото профиля можно поставить только из своих файлов%', '576: принят адрес с вложенной папкой: ' || v);
  v := pg_temp.avatar(1, '../' || pg_temp.p('b1'));
  perform pg_temp.need(v <> 'ok', '576: принят адрес с выходом из папки');
  perform pg_temp.need((select avatar_path from public.profiles where id = pg_temp.u(1)) is null, '576: после отказов адрес фото в профиле изменился');
  perform pg_temp.need(pg_temp.avatar(1, pg_temp.p('a1')) = 'ok', '576: своё фото не принято');
  perform pg_temp.need((select avatar_path from public.profiles where id = pg_temp.u(1)) = pg_temp.p('a1'), '576: своё фото не сохранилось');
end $$;

-- ── 576. Удаление аккаунта: чужой портрет в список на стирание не попадает ──
do $$ declare j uuid := gen_random_uuid(); v text; begin
  -- старая запись с подставленным чужим адресом (как могло остаться от прежних версий)
  set local session_replication_role = replica;
  update public.profiles set avatar_path = pg_temp.p('b1') where id = pg_temp.u(1);
  perform hochu_deletion_private.collect_files(j, pg_temp.u(1));
  set local session_replication_role = origin;
  select string_agg(k, ',' order by k) into v from hochu_deletion_private.files x join f on f.path = x.path where x.job_id = j;
  perform pg_temp.need(v = 'a1,a2,a3,old', '576: при удалении аккаунта собраны файлы: ' || coalesce(v, '—') || ' (ожидались только свои: a1,a2,a3,old)');
  -- свой портрет второго человека при удалении его аккаунта собирается как раньше
  j := gen_random_uuid();
  set local session_replication_role = replica;
  perform hochu_deletion_private.collect_files(j, pg_temp.u(2));
  delete from hochu_deletion_private.files where job_id <> j;
  set local session_replication_role = origin;
  select string_agg(k, ',' order by k) into v from hochu_deletion_private.files x join f on f.path = x.path where x.job_id = j;
  perform pg_temp.need(v = 'b1', '576: свой портрет не собран при удалении аккаунта: ' || coalesce(v, '—'));
  set local session_replication_role = replica;
  delete from hochu_deletion_private.files where job_id = j;
  set local session_replication_role = origin;
end $$;

-- ── 585. Замена и «Убрать фото»: прежний файл уходит в очередь удаления ──
do $$ declare v text; j jsonb; begin
  -- у первого сейчас подставленный чужой адрес: при замене чужой файл в очередь не попадает
  perform pg_temp.need(pg_temp.avatar(1, pg_temp.p('a1')) = 'ok', '585: замена подставленного адреса не прошла');
  perform pg_temp.need(not pg_temp.trashed(pg_temp.p('b1')), '585: чужой файл поставлен в очередь удаления');
  perform pg_temp.need((select count(*) from gimmi_ops_v151.file_trash) = 0, '585: очередь не пуста после первой установки');
  -- замена: прежнее фото — в очередь, новое — нет
  perform pg_temp.need(pg_temp.avatar(1, pg_temp.p('a2')) = 'ok', '585: замена фото не прошла');
  perform pg_temp.need(pg_temp.trashed(pg_temp.p('a1')) and not pg_temp.trashed(pg_temp.p('a2')), '585: прежнее фото не поставлено в очередь при замене');
  -- «Убрать фото»: адрес пуст, файл — в очередь
  perform pg_temp.need(pg_temp.avatar(1, null) = 'ok', '585: убрать фото не получилось');
  perform pg_temp.need((select avatar_path from public.profiles where id = pg_temp.u(1)) is null and pg_temp.trashed(pg_temp.p('a2')), '585: убранное фото не поставлено в очередь');
  -- то же фото поставили снова раньше, чем очередь дошла до него: из очереди оно убирается
  perform pg_temp.need(pg_temp.avatar(1, pg_temp.p('a1')) = 'ok', '585: вернуть прежнее фото не получилось');
  perform pg_temp.need(not pg_temp.trashed(pg_temp.p('a1')) and pg_temp.trashed(pg_temp.p('a2')), '585: возвращённое фото осталось в очереди удаления');
  -- вторая линия: привязанный файл функции удаления не выдаётся, даже если попал в очередь
  insert into gimmi_ops_v151.file_trash (bucket, path) values ('hochu-avatars', pg_temp.p('a1')), ('hochu-avatars', pg_temp.p('b1'));
  j := hochu_deletion_private.worker('trash', '{}'::jsonb);
  perform pg_temp.need(j @> jsonb_build_array(jsonb_build_object('bucket', 'hochu-avatars', 'path', pg_temp.p('a2'))), '585: убранное фото не выдано на удаление');
  perform pg_temp.need(not j @> jsonb_build_array(jsonb_build_object('path', pg_temp.p('a1'))) and not j @> jsonb_build_array(jsonb_build_object('path', pg_temp.p('b1'))),
    '585: на удаление выдано фото, которое стоит в профиле: ' || j::text);
  perform pg_temp.need(not pg_temp.trashed(pg_temp.p('a1')) and not pg_temp.trashed(pg_temp.p('b1')), '585: привязанное фото осталось в очереди');
  -- модератор скрыл фото: файл остаётся (нужен для возврата и разбора)
  perform set_config('gimmi.moderation', 'on', true);
  update public.profiles set avatar_path = null where id = pg_temp.u(1);
  perform set_config('gimmi.moderation', '', true);
  perform pg_temp.need(not pg_temp.trashed(pg_temp.p('a1')), '585: фото, скрытое модератором, поставлено в очередь удаления');
  insert into gimmi_moderation.hidden_photos (bucket, path, author_id, target_id) values ('hochu-avatars', pg_temp.p('a1'), pg_temp.u(1), pg_temp.u(1));
  perform pg_temp.need(pg_temp.avatar(1, pg_temp.p('a3')) = 'ok', '585: новое фото после скрытия не принято');
  perform pg_temp.need(pg_temp.avatar(1, null) = 'ok', '585: убрать фото после скрытого не получилось');
  perform pg_temp.need(pg_temp.trashed(pg_temp.p('a3')) and not pg_temp.trashed(pg_temp.p('a1')), '585: очередь после скрытого фото неверна');
  -- разовая уборка старых портретов: только список, и только то, на что никто не ссылается
  select string_agg(k, ',' order by k) into v from gimmi_ops_v151.photo_orphans('avatars') x join f on f.path = x.path;
  perform pg_temp.need(v = 'old', '585: список старых портретов без ссылок: ' || coalesce(v, '—') || ' (ожидался old)');
  perform pg_temp.need((select count(*) from storage.objects o join f on f.path = o.name) = 5, '585: файлы удалены не очередью');
end $$;

-- ── 561. Имя файла: расширение по типу, без невидимых знаков ──
do $$ declare n text; begin
  select string_agg(gimmi_core.file_name(x.name, x.path), '|' order by x.i) into n from (values
    (1, 'Счёт на оплату.exe', 'a/b/c.pdf'), (2, 'Договор № 5.pdf', 'a/b/c.pdf'), (3, 'Счёт.pdf.exe', 'a/b/c.pdf'),
    (4, E'invoice\u202Efdp.exe', 'a/b/c.pdf'), (5, 'Отчёт за 2024.12', 'a/b/c.pdf'), (6, 'IMG_1.JPEG', 'a/b/c.jpg'),
    (7, 'Scan.PDF', 'a/b/c.pdf'), (8, E'\u200B\u200D', 'a/b/c.pdf'), (9, null, 'a/b/c.png'), (10, E'Смета\u00A0 итог .xlsx', 'a/b/c.xlsx'),
    (11, 'photo.png', 'a/b/c.jpg'), (12, E'до\tговор\n.docx', 'a/b/c.docx')) x(i, name, path);
  perform pg_temp.need(n = 'Счёт на оплату.pdf|Договор № 5.pdf|Счёт.pdf|invoicefdp.pdf|Отчёт за 2024.12.pdf|IMG_1.JPEG|Scan.PDF|файл.pdf|файл.png|Смета итог.xlsx|photo.jpg|договор.docx',
    '561: имена: ' || n);
  perform pg_temp.need(char_length(gimmi_core.file_name(repeat('я', 300) || '.exe', 'a/b/c.docx')) = 120 and gimmi_core.file_name(repeat('я', 300) || '.exe', 'a/b/c.docx') like '%.docx', '561: длинное имя');
  perform pg_temp.need(not has_function_privilege('authenticated', 'gimmi_core.file_name(text,text)', 'execute') and not has_function_privilege('anon', 'gimmi_core.file_name(text,text)', 'execute'), '561: служебная функция имени открыта клиенту');
end $$;

do $$ declare c uuid := gen_random_uuid(); p text; p2 text; m uuid; m2 uuid; j jsonb; w uuid; o uuid; begin
  set local session_replication_role = replica;
  insert into public.hochu_direct_chats_v237 (id, user_low, user_high) values (c, least(pg_temp.u(1), pg_temp.u(2)), greatest(pg_temp.u(1), pg_temp.u(2)));
  p := pg_temp.u(1) || '/' || c || '/' || gen_random_uuid() || '.pdf';
  p2 := pg_temp.u(1) || '/' || c || '/' || gen_random_uuid() || '.pdf';
  insert into storage.objects (bucket_id, name, owner, owner_id, created_at, metadata) values
    ('hochu-chat-files-v30', p, pg_temp.u(1), pg_temp.u(1)::text, now() - interval '5 minutes', '{"size": 5000, "mimetype": "application/pdf"}'::jsonb),
    ('hochu-chat-files-v30', p2, pg_temp.u(1), pg_temp.u(1)::text, now() - interval '5 minutes', '{"size": 5000, "mimetype": "application/pdf"}'::jsonb);
  set local session_replication_role = origin;
  -- новый файл: «Счёт на оплату.exe» с содержимым PDF сохраняется как «Счёт на оплату.pdf»
  perform pg_temp.as_user(1);
  m := (public.hochu_service_v30('file_send', jsonb_build_object('chat_id', c, 'path', p, 'name', E'Счёт на оплату\u202E.exe')) #>> '{}')::uuid;
  perform pg_temp.as_service();
  perform pg_temp.need((select name from hochu_service_private.chat_files where path = p) = 'Счёт на оплату.pdf', '561: имя файла чата сохранено как прислано: ' || (select name from hochu_service_private.chat_files where path = p));
  perform pg_temp.need((select body from public.hochu_direct_messages_v237 where id = m) like '%Счёт на оплату.pdf', '561: в сообщении прежнее имя файла');
  -- уже отправленный файл со старым именем отдаётся с честным
  perform pg_temp.as_user(1);
  m2 := public.hochu_direct_send_v237(c, 'Вот ещё один счёт');
  perform pg_temp.as_service();
  set local session_replication_role = replica;
  insert into hochu_service_private.chat_files (chat_id, message_id, owner_id, path, name, mime, size) values (c, m2, pg_temp.u(1), p2, E'invoice\u202Efdp.exe', 'application/pdf', 5000);
  set local session_replication_role = origin;
  perform pg_temp.as_user(2);
  j := public.hochu_service_v30('chat_files', jsonb_build_object('chat_id', c, 'message_ids', jsonb_build_array(m, m2)));
  perform pg_temp.as_service();
  perform pg_temp.need(j @> jsonb_build_array(jsonb_build_object('path', p2, 'name', 'invoicefdp.pdf')) and j @> jsonb_build_array(jsonb_build_object('path', p, 'name', 'Счёт на оплату.pdf')),
    '561: список файлов чата отдал прежние имена: ' || j::text);

  -- файлы компании: заявка и коммерческое предложение
  set local session_replication_role = replica;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, status)
    values (pg_temp.u(1), 'Подарки сотрудникам', 'Электроника', 'Екатеринбург', 100000, now() + interval '20 days', 'open') returning id into w;
  insert into public.offers (request_id, seller_id, price, description) values (w, pg_temp.u(2), 90000, 'Поставим в срок') returning id into o;
  set local session_replication_role = origin;
  p := pg_temp.u(1) || '/' || w || '/' || gen_random_uuid() || '.pdf';
  p2 := pg_temp.u(1) || '/' || w || '/' || gen_random_uuid() || '.png';
  perform pg_temp.as_user(1);
  perform public.gimi_corp_save_v145(w, jsonb_build_object('quantity', 50, 'need_by', (current_date + 30)::text, 'company_name', 'ООО Ромашка', 'inn', '7707083893', 'contact_name', 'Иван Петров',
    'files', jsonb_build_array(jsonb_build_object('path', p, 'name', E'Техзадание\u202Efdp.exe'), jsonb_build_object('path', p2, 'name', 'Логотип.svg'), jsonb_build_object('path', p2))));
  perform pg_temp.as_service();
  select c2.files into j from gimi_v145_private.corp_requests c2 where c2.request_id = w;
  perform pg_temp.need(j -> 0 ->> 'name' = 'Техзаданиеfdp.pdf' and j -> 1 ->> 'name' = 'Логотип.png' and j -> 2 ->> 'name' = 'файл.png', '561: имена файлов заявки компании: ' || j::text);
  update gimi_v145_private.corp_requests set files = jsonb_build_array(jsonb_build_object('path', p, 'name', E'План\u200F.exe')) where request_id = w; -- сохранено до исправления
  perform pg_temp.as_user(1);
  j := public.gimi_corp_list_v145(array[w]);
  perform pg_temp.as_service();
  perform pg_temp.need(j -> 0 -> 'files' = jsonb_build_array(jsonb_build_object('path', p, 'name', 'План.pdf')), '561: старое имя файла заявки отдано как есть: ' || (j -> 0 -> 'files')::text);
  p := pg_temp.u(2) || '/' || w || '/' || gen_random_uuid() || '.pdf';
  perform pg_temp.as_user(2);
  perform public.gimi_corp_offer_save_v145(o, jsonb_build_object('vat', 'with', 'make_days', 5, 'delivery_days', 3, 'file', jsonb_build_object('path', p, 'name', 'КП для Ромашки.docx')));
  perform pg_temp.as_service();
  perform pg_temp.need((select x.file ->> 'name' from gimi_v145_private.corp_offers x where x.offer_id = o) = 'КП для Ромашки.pdf', '561: имя коммерческого предложения: ' || (select x.file ->> 'name' from gimi_v145_private.corp_offers x where x.offer_id = o));
  update gimi_v145_private.corp_offers set file = jsonb_build_object('path', p, 'name', E'КП\u202Efdp.exe') where offer_id = o;
  perform pg_temp.as_user(1);
  j := public.gimi_corp_offers_v145(w);
  perform pg_temp.as_service();
  perform pg_temp.need(j -> 0 -> 'file' ->> 'name' = 'КПfdp.pdf', '561: старое имя коммерческого предложения отдано как есть: ' || j::text);
  raise notice 'ok file_names_avatar (пп. 576, 585, 561)';
end $$;

-- ===== 561, 562: вторая линия — серверная проверка трогает только свежий файл самого человека =====
do $$
declare d uuid := gen_random_uuid(); mine text; old text; v text;
begin
  mine := d || '/' || pg_temp.u(1) || '/' || gen_random_uuid() || '.jpg';
  old := d || '/' || gen_random_uuid() || '.pdf';
  insert into storage.objects (id, bucket_id, name, owner, created_at) values
    (gen_random_uuid(), 'hochu-deal-evidence-v26', mine, pg_temp.u(1), now() - interval '5 minutes'),
    (gen_random_uuid(), 'gimmi-docs-v151', old, pg_temp.u(1), now() - interval '2 hours'),
    (gen_random_uuid(), 'hochu-chat-files-v30', mine, pg_temp.u(1), now());
  perform pg_temp.need(public.gimmi_file_owned('hochu-deal-evidence-v26', mine, pg_temp.u(1)), '562: свой свежий файл спора не признан своим');
  perform pg_temp.need(not public.gimmi_file_owned('hochu-deal-evidence-v26', mine, pg_temp.u(2)), '562: чужой файл спора признан своим');
  perform pg_temp.need(not public.gimmi_file_owned('gimmi-docs-v151', old, pg_temp.u(1)), '562: документ старше часа отдан на проверку');
  perform pg_temp.need(not public.gimmi_file_owned('hochu-chat-files-v30', mine, pg_temp.u(1)), '562: корзина не из списка принята');
  perform pg_temp.need(not public.gimmi_file_owned('hochu-deal-evidence-v26', mine, null), '562: без человека ответ «свой»');
  perform pg_temp.need(not public.gimmi_file_owned('hochu-deal-evidence-v26', mine || 'x', pg_temp.u(1)), '562: несуществующий файл признан своим');
  -- человеку функция недоступна: её вызывает только серверная проверка
  perform pg_temp.as_user(1);
  begin perform public.gimmi_file_owned('hochu-deal-evidence-v26', mine, pg_temp.u(1)); v := 'ok';
  exception when insufficient_privilege then v := 'нет права'; end;
  perform pg_temp.as_service();
  perform pg_temp.need(v = 'нет права', '562: gimmi_file_owned доступна вошедшему человеку');
  perform pg_temp.need(has_function_privilege('service_role', 'public.gimmi_file_owned(text, text, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.gimmi_file_owned(text, text, uuid)', 'execute'), '562: права на gimmi_file_owned не те');
  raise notice 'ok file_owned (пп. 561, 562)';
end $$;
rollback;
