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
