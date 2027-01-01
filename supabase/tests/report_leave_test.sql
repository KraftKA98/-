-- Аудит 164.3.136: LAW-006 — жалоба при удалении аккаунта любой стороны; LAW-007 — закрытые обращения старше трёх лет.
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/report_leave_test.sql
\set QUIET on
begin;
create function pg_temp.ok(name text, yes boolean, more text default '') returns void language plpgsql as $$ begin
  if yes is not true then raise exception 'FAIL %: %', name, more; end if; raise notice 'ok  %', name; end $$;
create function pg_temp.person(n text) returns uuid language plpgsql as $$ declare v uuid; begin
  insert into auth.users (email, created_at) values (n || gen_random_uuid() || '@test.local', now() - interval '60 days') returning id into v;
  insert into public.profiles (id, display_name, city, about) values (v, n, 'Пермь', 'О себе') on conflict (id) do update set display_name = n, about = 'О себе'; return v; end $$;
do $$ declare buyer uuid; seller uuid; third uuid; w uuid; o uuid; r_offer uuid; r_prof uuid; r_third uuid; m jsonb; h public.hochu_reports; old1 uuid; old2 uuid; young uuid; t1 uuid; t2 uuid; t3 uuid; n int; k text; begin
  buyer := pg_temp.person('Анна'); seller := pg_temp.person('Борис'); third := pg_temp.person('Вера');
  set local session_replication_role = replica;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at) values (buyer, 'Стол', 'Мебель', 'Пермь', 1000, now() + interval '9 days') returning id into w;
  insert into public.offers (request_id, seller_id, price, description) values (w, seller, 900, 'Дубовый, переведи задаток') returning id into o;
  insert into public.messages (offer_id, sender_id, body) values (o, seller, 'Скинь предоплату на карту');
  set local session_replication_role = origin;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details) values (buyer, 'offer', o, 'prepay', 'Просит деньги') returning id into r_offer;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (buyer, 'seller', seller, 'fraud') returning id into r_prof;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (third, 'request', w, 'spam') returning id into r_third;
  update gimmi_moderation.report_material set material = material || jsonb_build_object('photos', jsonb_build_array(seller || '/a/1.jpg')) where report_id in (r_offer, r_prof);
  perform pg_temp.ok('до удаления: копия слов и снимок есть', (select evidence like '%предоплату%' from public.hochu_reports where id = r_offer) and (select count(*) from gimmi_moderation.report_material where report_id in (r_offer, r_prof, r_third)) = 3);

  -- а) Уходит тот, на кого жаловались.
  perform hochu_deletion_private.purge(seller); delete from auth.users where id = seller;
  select * into h from public.hochu_reports where id = r_offer; select material into m from gimmi_moderation.report_material where report_id = r_offer;
  perform pg_temp.ok('ушёл обвиняемый: жалоба открыта, слова и снимок вместе', h.status = 'new' and h.evidence like '%предоплату%' and m ->> 'text' like '%задаток%', to_jsonb(h)::text);
  select * into h from public.hochu_reports where id = r_prof;
  perform pg_temp.ok('жалоба на профиль осталась без номера, имени и фото', h.id is not null and h.target_id = h.id and (select count(*) from public.hochu_reports x where to_jsonb(x)::text like '%' || seller || '%') = 0
    and not exists (select 1 from gimmi_moderation.report_material x where to_jsonb(x)::text ~ (seller::text || '|Борис')), to_jsonb(h)::text);

  -- б) Уходит автор жалобы.
  perform hochu_deletion_private.purge(buyer); delete from auth.users where id = buyer;
  select * into h from public.hochu_reports where id = r_offer;
  perform pg_temp.ok('ушёл автор: открытая жалоба и копии на месте, автора нет', h.status = 'new' and h.reporter_id is null and h.evidence is not null and exists (select 1 from gimmi_moderation.report_material where report_id = r_offer));
  perform pg_temp.ok('чужая жалоба на его желание тоже цела, его номера в ней нет', (select count(*) from public.hochu_reports x where x.id = r_third and x.reporter_id = third and x.reported_user_id is null) = 1 and not exists (select 1 from public.hochu_reports x where to_jsonb(x)::text like '%' || buyer || '%'));

  -- Модератор открывает и решает такую жалобу как обычно; через год копии стираются прежней очисткой.
  insert into public.hochu_admins (user_id) values (third); delete from public.hochu_reports where id = r_third; update gimmi_v156_private.flags set enabled = false where key = 'admin_mfa_required';
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', third)::text, true);
  m := public.gimmi_report_review(r_offer);
  perform pg_temp.ok('модератор видит слова и «как было», автора материала нет', m #>> '{report,evidence}' like '%предоплату%' and m #>> '{was,text}' like '%задаток%' and m -> 'author' = 'null', m::text);
  perform public.hochu_admin_action_v10('dismiss_report', r_offer, 'Автор удалил аккаунт');
  perform pg_temp.ok('решение записано', (select status from public.hochu_reports where id = r_offer) = 'dismissed');

  -- Сроки: выключены и не включаются до редакции.
  set local session_replication_role = replica;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, created_at, evidence) values (third, 'request', gen_random_uuid(), 'other', now() - interval '13 months', 'копия') returning id into old1;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, created_at) values (null, 'request', gen_random_uuid(), 'other', now() - interval '13 months') returning id into old2;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, created_at) values (third, 'request', gen_random_uuid(), 'other', now() - interval '11 months') returning id into young;
  insert into hochu_service_private.tickets (owner_id, subject, category, status, updated_at) values (third, 'Давно закрыто', 'other', 'closed', now() - interval '3 years 2 days') returning id into t1;
  insert into hochu_service_private.tickets (owner_id, subject, category, status, updated_at) values (third, 'Давно ждёт', 'other', 'waiting', now() - interval '4 years') returning id into t2;
  insert into hochu_service_private.tickets (owner_id, subject, category, status, updated_at) values (third, 'Закрыто недавно', 'other', 'resolved', now() - interval '2 years') returning id into t3;
  insert into hochu_service_private.replies (ticket_id, author_id, body) values (t1, third, 'Ответ'), (t3, third, 'Ответ');
  set local session_replication_role = origin;
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  perform pg_temp.ok('выключено: посчитано, но не тронуто', (select candidates from gimmi_ops_v151.retention_rules where key = 'support_closed') = 1 and (select candidates from gimmi_ops_v151.retention_rules where key = 'reports_open') = 2
    and exists (select 1 from hochu_service_private.tickets where id = t1) and (select count(*) from public.hochu_reports where id in (old1, old2) and status = 'new') = 2);
  insert into public.hochu_owners (user_id) values (third);
  foreach k in array array['support_closed', 'reports_open'] loop
    begin perform gimmi_core.gimmi_ops_rules('rule', jsonb_build_object('key', k, 'enabled', true)); raise exception 'FAIL включилось до редакции: %', k;
    exception when sqlstate '55000' then if sqlerrm <> 'Сначала новая редакция Политики: в ней должны быть названы эти сроки' then raise; end if; end;
  end loop;
  perform pg_temp.ok('до новой редакции правило не включить', (select count(*) from gimmi_ops_v151.retention_rules where key in ('support_closed', 'reports_open') and not enabled) = 2);
  -- Редакция вступила: включаются и работают.
  update gimmi_ops_v151.retention_rules set needs_edition = false where key in ('support_closed', 'reports_open');
  perform gimmi_core.gimmi_ops_rules('rule', '{"key":"support_closed","enabled":true}'); perform gimmi_core.gimmi_ops_rules('rule', '{"key":"reports_open","enabled":true}');
  perform gimmi_ops_v151.task_gimmi_retention_v157();
  perform pg_temp.ok('стёрто только закрытое старше трёх лет, вместе с ответами', not exists (select 1 from hochu_service_private.tickets where id = t1) and not exists (select 1 from hochu_service_private.replies where ticket_id = t1) and (select count(*) from hochu_service_private.tickets where id in (t2, t3)) = 2 and exists (select 1 from hochu_service_private.replies where ticket_id = t3));
  perform pg_temp.ok('закрыты жалобы старше 12 месяцев, копия цела ещё год', (select count(*) from public.hochu_reports where id in (old1, old2) and status = 'dismissed' and reviewed_at is not null) = 2 and (select evidence from public.hochu_reports where id = old1) = 'копия' and (select status from public.hochu_reports where id = young) = 'new');
  perform gimmi_outbox.drain();
  perform pg_temp.ok('автору сказали, что жалоба закрыта по сроку', (select count(*) from public.notifications where recipient_id = third and title = 'Жалоба закрыта по сроку') = 1);
  perform pg_temp.ok('служебное закрыто, пробелов удаления нет', not has_function_privilege('authenticated', 'gimmi_moderation.report_leave(uuid)', 'execute') and not exists (select 1 from gimmi_core.deletion_gaps()));
end $$;
rollback;
\echo report_leave: все проверки пройдены
