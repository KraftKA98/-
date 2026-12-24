-- ГИММИ 164.3.30 (аудит, п. 133): сроки хранения уведомлений (90 дней) и просмотров (180 дней) включены и удаляют только старые записи.
do $$
declare u uuid := gen_random_uuid(); q uuid := gen_random_uuid(); n integer;
begin
  select count(*) into n from gimmi_ops_v151.retention_rules where key in ('notifications_read', 'wish_views') and enabled and deletes;
  if n <> 2 then raise exception 'FAIL правила хранения не включены: %', n; end if;
  select count(*) into n from gimmi_ops_v151.retention_rules where key in ('direct_messages', 'requests_closed') and enabled;
  if n <> 0 then raise exception 'FAIL включено правило без реализованного удаления'; end if;
  set local session_replication_role = replica;  -- без триггеров: проверяется только удаление по сроку
  insert into auth.users (id, email, created_at) values (u, 'rt-' || u || '@example.test', now());
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden)
  values (q, u, 'Проверка срока', 'Проверка срока хранения', 'Электроника', 'Москва', 1000, 'open', false);
  insert into public.notifications (recipient_id, title, body, read_at, created_at) values
    (u, 'rt-old', 'старое', now() - interval '91 days', now() - interval '100 days'),
    (u, 'rt-new', 'свежее', now() - interval '89 days', now() - interval '100 days'),
    (u, 'rt-unread', 'непрочитанное', null, now() - interval '400 days');
  insert into gimi_v143_private.wish_views (request_id, viewer, seen_at) values
    (q, 'rt-old', now() - interval '181 days'), (q, 'rt-new', now() - interval '179 days');
  set local session_replication_role = origin;
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  set local session_replication_role = replica;
  select count(*) into n from public.notifications where recipient_id = u;
  if n <> 2 or exists (select 1 from public.notifications where recipient_id = u and title = 'rt-old') then
    raise exception 'FAIL уведомления: осталось %', n; end if;
  select count(*) into n from gimi_v143_private.wish_views where request_id = q;
  if n <> 1 or not exists (select 1 from gimi_v143_private.wish_views where request_id = q and viewer = 'rt-new') then
    raise exception 'FAIL просмотры: осталось %', n; end if;
  delete from public.notifications where recipient_id = u;
  delete from public.requests where id = q;
  delete from auth.users where id = u;
  raise notice 'ok retention_v164';
end $$;

-- ГИММИ 164.3.88 (аудит, п. 192): закрытые желания без сделки, переписка по сделкам и личные чаты — предупреждение за 30 дней,
-- затем удаление. Свежее, со сделкой и с открытой жалобой не трогается. Всё в транзакции, откатывается.
begin;
do $$
declare b uuid := gen_random_uuid(); s uuid := gen_random_uuid(); q uuid[]; o uuid[]; c uuid[]; d uuid := gen_random_uuid(); m uuid := gen_random_uuid(); n integer; v text; i integer;
  k text; old_ timestamptz := now() - interval '3 years 10 days'; year_ timestamptz := now() - interval '1 year 10 days';
begin
  select array_agg(gen_random_uuid()) into q from generate_series(1, 5);
  select array_agg(gen_random_uuid()) into o from generate_series(1, 5);
  select array_agg(gen_random_uuid()) into c from generate_series(1, 2);
  select string_agg(key, ',' order by key) into v from gimmi_ops_v151.retention_rules where needs_edition and deletes and not enabled and warn = interval '30 days';
  if v is distinct from 'deal_messages,direct_messages,requests_closed' then raise exception 'FAIL правила: %', v; end if;
  set local session_replication_role = replica;
  insert into auth.users (id, email, created_at) values (b, 'rp-b@example.test', old_), (s, 'rp-s@example.test', old_);
  -- 1 — старое без сделки; 2 — закрыто недавно; 3 — со сделкой; 4 — с открытой жалобой; 5 — открытое
  for i in 1..5 loop
    insert into public.requests (id, buyer_id, title, description, category, city, budget, status, is_hidden, created_at, expired_at, image_paths)
    values (q[i], b, 'Старое желание ' || i, 'Проверка', 'Электроника', 'Москва', 1000, case when i = 5 then 'open' else 'closed' end, false,
      case when i = 3 then old_ else year_ end, case when i = 2 then now() - interval '2 days' end, case when i = 1 then array[b || '/rp-' || i || '.jpg'] else '{}' end);
    insert into public.offers (id, request_id, seller_id, price, description, created_at) values (o[i], q[i], s, 900, 'Есть', case when i = 3 then old_ else year_ end);
  end loop;
  insert into public.offer_images (offer_id, path) values (o[1], s || '/' || o[1] || '/rp.jpg');
  insert into public.messages (offer_id, sender_id, body, created_at) values (o[1], s, 'старое', year_), (o[3], s, 'по сделке', old_);
  insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (d, q[3], o[3], b, s, 'completed', old_, old_);
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, status) values (s, 'request', q[4], 'spam', 'new');
  for i in 1..2 loop
    insert into public.hochu_direct_chats_v237 (id, user_low, user_high) values (c[i], least(b, s), greatest(b, s));
    exit;
  end loop;
  insert into public.hochu_direct_messages_v237 (id, chat_id, sender_id, body, created_at) values (m, c[1], b, 'личное', old_);
  insert into hochu_service_private.chat_files (id, chat_id, message_id, owner_id, path, name, mime, size) values (gen_random_uuid(), c[1], m, b, b || '/rp.pdf', 'rp.pdf', 'application/pdf', 10);
  insert into hochu_trade_private.voices (kind, context_id, message_id, owner_id, path, mime, size, duration_ms, fingerprint)
    select 'offer', x.offer_id, x.id, s, s || '/offer/' || x.offer_id || '/rp.webm', 'audio/webm', 10, 1000, 'rp' || x.offer_id from public.messages x where x.offer_id in (o[1], o[3]);
  set local session_replication_role = origin;

  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if (select count(*) from public.requests where id = any (q)) <> 5 or exists (select 1 from gimmi_ops_v151.retention_warnings) then raise exception 'FAIL выключенное правило что-то сделало'; end if;
  if not exists (select 1 from gimmi_ops_v151.retention_due('requests_closed') x where x.target = q[1])
     or exists (select 1 from gimmi_ops_v151.retention_due('requests_closed') x where x.target = any (q[2:5])) then raise exception 'FAIL отбор желаний'; end if;
  -- Включённое правило не удаляет, пока сроков нет в Политике.
  update gimmi_ops_v151.retention_rules set enabled = true where needs_edition;
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if exists (select 1 from gimmi_ops_v151.retention_warnings) then raise exception 'FAIL правило работает до новой редакции'; end if;

  update gimmi_ops_v151.retention_rules set needs_edition = false where needs_edition;
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if (select count(*) from public.requests where id = any (q)) <> 5 or (select count(*) from public.messages where offer_id = any (o)) <> 2 then raise exception 'FAIL удалено без предупреждения'; end if;
  select count(*) into n from gimmi_ops_v151.retention_warnings where target in (q[1], o[3], c[1]);
  if n <> 3 then raise exception 'FAIL предупреждений %', n; end if;
  select body into v from public.notifications where recipient_id = b and title = 'Скоро удалим старые желания';
  if v is null or v not like '%Старое желание 1%' or v not like '%Скачать мои данные%' then raise exception 'FAIL текст предупреждения: %', v; end if;
  if (select count(*) from public.notifications where recipient_id = s and title = 'Скоро удалим старую переписку') <> 2 or exists (select 1 from public.notifications where recipient_id = s and title = 'Скоро удалим старые желания') then raise exception 'FAIL кому отправлено'; end if;
  -- Повторный проход не предупреждает второй раз.
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if (select count(*) from public.notifications where recipient_id = s and title = 'Скоро удалим старую переписку') <> 2 then raise exception 'FAIL повторное предупреждение'; end if;

  update gimmi_ops_v151.retention_warnings set warned_at = now() - interval '31 days';
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  if (select array_agg(x order by x) from (select id x from public.requests where id = any (q)) t) is distinct from (select array_agg(x order by x) from unnest(q[2:5]) x) then raise exception 'FAIL остались не те желания'; end if;
  if exists (select 1 from public.offers where id = o[1]) or exists (select 1 from public.messages where offer_id in (o[1], o[3])) or exists (select 1 from public.hochu_direct_chats_v237 where id = c[1]) then raise exception 'FAIL переписка осталась'; end if;
  if not exists (select 1 from public.deals where id = d) or not exists (select 1 from public.offers where id = o[3]) then raise exception 'FAIL пропала сделка'; end if;
  select string_agg(bucket, ',' order by bucket, path) into v from gimmi_ops_v151.file_trash;
  if v is distinct from 'hochu-chat-files-v30,hochu-offer-images,hochu-request-images,hochu-voice-v55,hochu-voice-v55' then raise exception 'FAIL очередь файлов: %', v; end if;
  if exists (select 1 from gimmi_ops_v151.retention_warnings) then raise exception 'FAIL предупреждения не убраны'; end if;
  n := jsonb_array_length(hochu_deletion_private.worker('trash', '{}'::jsonb));
  perform hochu_deletion_private.worker('trash_ack', jsonb_build_object('files', hochu_deletion_private.worker('trash', '{}'::jsonb)));
  if n <> 5 or exists (select 1 from gimmi_ops_v151.file_trash) then raise exception 'FAIL очередь файлов не разобрана: %', n; end if;
  if jsonb_array_length(hochu_deletion_private.worker('trash', '{}'::jsonb)) <> 0 then raise exception 'FAIL пустая очередь'; end if;
  raise notice 'ok retention_v164: желания и переписка';
end $$;
rollback;
