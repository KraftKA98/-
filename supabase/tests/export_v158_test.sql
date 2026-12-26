-- ГИММИ 158 (AUDIT-113): выгрузка «Скачать мои данные» содержит разделы, которых раньше не было,
-- а карточка продавца — реквизиты проверенной компании (у ИП — только вид).
-- Запуск: psql -X -v ON_ERROR_STOP=1 -d gimi_ci -f supabase/tests/export_v158_test.sql
\set QUIET on
begin;
do $$
declare u uuid; c uuid; ip uuid; q uuid; e jsonb; r jsonb;
begin
  insert into auth.users (email) values ('u-e158@test.local') returning id into u;
  insert into auth.users (email) values ('c-e158@test.local') returning id into c;
  insert into auth.users (email) values ('i-e158@test.local') returning id into ip;
  insert into gimmi_v156_private.nps (user_id, role, score) values (u, 'buyer', 9);
  insert into gimmi_v156_private.user_sources (user_id, source) values (u, 'yandex') on conflict (user_id) do update set source = 'yandex';
  insert into gimi_v147_private.prints (bucket, path, owner_id, hash, bands, sig, source) values ('hochu-request-images', u::text || '/e158-photo.jpg', u, '0123456789abcdef', '{1,2}', repeat('a', 256), 'client');
  insert into gimmi_v156_private.card_views (admin_id, target_id) values (c, u);
  insert into public.hochu_ai_calls_v171 (user_id) values (u);

  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  e := public.gimi_data_export_v144();
  if e->'Оценка сервиса'->0->>'оценка' <> '9' then raise exception 'FAIL нет оценки сервиса: %', e->'Оценка сервиса'; end if;
  if e->'Источник перехода'->>'источник' <> 'yandex' then raise exception 'FAIL нет источника перехода'; end if;
  if e->'Отпечатки моих фото'->0->>'файл' <> u::text || '/e158-photo.jpg' then raise exception 'FAIL нет отпечатков фото'; end if;
  if jsonb_array_length(e->'Просмотры моей карточки модераторами') <> 1 or e::text like '%' || c::text || '%' then
    raise exception 'FAIL просмотры модераторов: только даты, без id модератора';
  end if;
  if jsonb_array_length(e->'Обращения к помощнику ИИ') <> 1 then raise exception 'FAIL нет обращений к ИИ'; end if;
  if exists (select 1 from jsonb_object_keys(e->'Прочие записи') k where k like 'nps%' or k like 'user_sources%') then
    raise exception 'FAIL оценка сервиса продублирована в «Прочих записях»';
  end if;
  raise notice 'ok  выгрузка: оценка сервиса, источник, отпечатки фото, просмотры модераторов, ИИ';

  perform set_config('request.jwt.claims', '', true);
  set local session_replication_role = replica;  -- подготовка без антиспама и уведомлений
  insert into public.profiles (id, display_name, city, seller_type) values (u, 'Покупатель', 'Москва', 'individual'),
    (c, 'Компания', 'Москва', 'business'), (ip, 'Мастер', 'Москва', 'business')
    on conflict (id) do update set seller_type = excluded.seller_type;
  insert into public.requests (buyer_id, title, description, category, city, budget)
    values (u, 'Стол для кухни', 'Деревянный, 120 см', 'Мебель', 'Москва', 10000) returning id into q;
  insert into public.offers (request_id, seller_id, price, description) values (q, c, 9000, 'Есть'), (q, ip, 9500, 'Есть');
  insert into public.hochu_business_verifications_v181 (seller_id, kind, legal_name, inn, ogrn, status)
    values (c, 'company', 'ООО «Тест»', '7701234567', '1027700000000', 'verified'),
           (ip, 'ip', 'ИП Иванов Иван Иванович', '770123456789', '304770000000000', 'verified');
  r := public.hochu_seller_reputation_v18(c);
  if r->'business'->>'legal_name' <> 'ООО «Тест»' or r->'business'->>'ogrn' <> '1027700000000' then raise exception 'FAIL нет реквизитов компании: %', r->'business'; end if;
  r := public.hochu_seller_reputation_v18(ip);
  if r->'business' is not null and r->'business' <> 'null'::jsonb then raise exception 'FAIL реквизиты ИП раскрыты: %', r->'business'; end if;
  if (r->>'business_verified')::boolean is not true then raise exception 'FAIL ИП не отмечен проверенным'; end if;
  raise notice 'ok  карточка продавца: реквизиты компании видны, данные ИП — нет';
end $$;

-- ГИММИ (новый аудит, п. 559): в выгрузке нет номеров и слов посторонних людей — автора жалобы, модератора,
-- владельца похожего фото. О жалобах на человека — только число и итог; свои жалобы остаются.
do $$
declare a uuid; rep uuid; rep2 uuid; modr uuid; ph uuid; other uuid; e jsonb; t text; r record; v_bad text := '';
  -- Второй человек в записи — собеседник, сторона сделки или тот, кого человек выбрал сам: его номер в файле остаётся.
  v_known text[] := array[
    'gimi_v117_private.invites.inviter_id', 'gimi_v117_private.invites.invitee_id',            -- приглашение в совместную покупку
    'gimi_v122_private.term_changes.decided_by', 'hochu_guidance_private.schedule.delayed_by', -- вторая сторона сделки
    'hochu_calls_private.calls.caller_id', 'hochu_calls_private.calls.callee_id',              -- собеседник по звонку
    'gimmi_v151_safety.chat_events.recipient_id',                                              -- кому человек писал сам
    'hochu_growth_private.recommendations.seller_id', 'hochu_growth_private.recommendations.referrer_id',
    'hochu_growth_private.rewards.payer_id', 'hochu_growth_private.rewards.recipient_id',      -- стороны рекомендации
    'hochu_kindness_private.wishes.author_id', 'hochu_kindness_private.wishes.helper_id',      -- автор просьбы и помощник
    'hochu_questions_private.questions.answered_by',                                           -- автор желания, ответивший на вопрос
    'hochu_social_private.follows.target_id', 'hochu_trade_private.notes.seller_id',           -- на кого подписан, о ком своя заметка
    'hochu_workspace_private.blocks.other_id',                                                 -- кого заблокировал сам
    'hochu_calls_private.gimmi_no_calls.peer_id',                                              -- кому сам запретил звонить (п. 571)
    'public.hochu_reports.reported_user_id'];                                                  -- на кого пожаловался сам
begin
  if has_function_privilege('authenticated', 'gimi_v144_private.other_columns()', 'execute') or has_function_privilege('anon', 'gimi_v144_private.other_columns()', 'execute') then
    raise exception 'FAIL список столбцов выгрузки доступен клиенту'; end if;
  -- 1. Каждый второй «человеческий» столбец в таблицах «Прочих записей» либо убирается, либо разобран в списке выше.
  for r in
    select c.s || '.' || c.t || '.' || a.attname as full_name, c.col, a.attname, c.strip
      from gimi_v144_private.other_columns() c
      join pg_constraint k on k.conrelid = format('%I.%I', c.s, c.t)::regclass and k.contype = 'f' and array_length(k.conkey, 1) = 1
           and k.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] and a.attname <> c.col
  loop
    if not (r.attname = any (r.strip) or gimi_v144_private.clean(jsonb_build_object(r.attname, 1)) = '{}'::jsonb or r.full_name = any (v_known)) then
      v_bad := v_bad || ' ' || r.full_name || ' (строки по ' || r.col || ')';
    end if;
  end loop;
  if v_bad <> '' then raise exception 'FAIL в выгрузку попадает номер другого человека, столбец не разобран:%', v_bad; end if;

  -- 2. Живой пример: на человека пожаловались двое, модератор вынес решения, его фото совпало с чужим.
  insert into auth.users (email) values ('a-559@test.local') returning id into a;
  insert into auth.users (email) values ('rep-559@test.local') returning id into rep;
  insert into auth.users (email) values ('rep2-559@test.local') returning id into rep2;
  insert into auth.users (email) values ('mod-559@test.local') returning id into modr;
  insert into auth.users (email) values ('ph-559@test.local') returning id into ph;
  insert into auth.users (email) values ('other-559@test.local') returning id into other;
  set local session_replication_role = replica;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason, details, evidence, status, reported_user_id) values
    (rep, 'seller', a, 'fraud', 'ЖАЛОБА-ДОСЛОВНО взял предоплату и пропал', 'ПРИЛОЖЕНИЕ-К-ЖАЛОБЕ', 'dismissed', a),
    (rep2, 'seller', a, 'abuse', 'ЖАЛОБА-ДОСЛОВНО грубит', null, 'new', a),
    (a, 'seller', other, 'spam', 'МОЯ-ЖАЛОБА рассылает рекламу', null, 'new', other);
  insert into gimmi_v151_safety.queue (kind, user_id, status, reason, decided_by, decided_at) values ('sender', a, 'rejected', 'Просьба о предоплате', modr, now());
  insert into gimmi_v151_safety.chat_events (source, message_id, sender_id, recipient_id, rule_code, level, fragment, dispute_text, decided_by) values
    ('direct', gen_random_uuid(), rep, a, 'prepay', 'high', 'переведи на карту', 'ОБЪЯСНЕНИЕ-ЧУЖОЕ модератору', modr),
    ('direct', gen_random_uuid(), a, other, 'prepay', 'medium', 'мой текст', 'МОЁ-ОБЪЯСНЕНИЕ', modr);
  insert into gimmi_v156_private.photo_flags (bucket, path, owner_id, match_path, match_owner, distance) values
    ('hochu-request-images', a || '/мой.jpg', a, ph || '/чужой.jpg', ph, 3),
    ('hochu-request-images', ph || '/его.jpg', ph, a || '/мой.jpg', a, 3);
  insert into gimi_v147_private.marks (bucket, path, owner_id, level, match_bucket, match_path, match_owner) values
    ('hochu-offer-images', a || '/товар.jpg', a, 'dup', 'hochu-offer-images', ph || '/товар.jpg', ph);
  insert into public.hochu_pro_audit_v19 (seller_id, actor_id, action, days, valid_until) values (a, modr, 'grant', 30, now() + interval '30 days');
  insert into gimmi_v151_safety.decisions (actor, action, target_kind, target_id) values (modr, 'reject', 'user', a);
  -- п. 593: просьбу снять вход с кодом записал и отменил сотрудник — его номер в файл человека не попадает,
  -- а в файл сотрудника не попадает человек (проверки «номер модератора» и «файл модератора» ниже).
  insert into gimmi_access.mfa_resets (user_id, asked_by, note, due_at, cancelled_at, cancelled_by) values (a, modr, 'ПРОСЬБА-СНЯТЬ-КОД', now() + interval '72 hours', now(), modr);
  set local session_replication_role = origin;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  e := public.gimi_data_export_v144();
  t := e::text;
  if t like '%' || rep || '%' or t like '%' || rep2 || '%' or t like '%ЖАЛОБА-ДОСЛОВНО%' or t like '%ПРИЛОЖЕНИЕ-К-ЖАЛОБЕ%' then
    raise exception 'FAIL в выгрузке автор или текст жалобы на человека'; end if;
  if e->'Жалобы на меня' is distinct from '{"всего": 2, "на рассмотрении": 1, "нарушение подтверждено": 0, "нарушение не подтверждено": 1}'::jsonb then
    raise exception 'FAIL итог жалоб на человека: %', e->'Жалобы на меня'; end if;
  if t like '%' || modr || '%' then raise exception 'FAIL в выгрузке номер модератора или сотрудника'; end if;
  if t like '%' || ph || '%' then raise exception 'FAIL в выгрузке номер владельца похожего фото'; end if;
  if t like '%ОБЪЯСНЕНИЕ-ЧУЖОЕ%' then raise exception 'FAIL в выгрузке чужое объяснение модератору'; end if;
  -- своё остаётся: собственная жалоба, решение по своему тексту, пометка своего фото, своё объяснение
  if t not like '%МОЯ-ЖАЛОБА%' or t not like '%Просьба о предоплате%' or t not like '%МОЁ-ОБЪЯСНЕНИЕ%'
     or e->'Прочие записи'->'photo_flags · owner_id'->0->>'path' <> a || '/мой.jpg' or e->'Прочие записи'->'marks · owner_id' is null
     or e->'Прочие записи'->'hochu_pro_audit_v19 · seller_id'->0->>'action' <> 'grant'
     or e->'Прочие записи'->'mfa_resets · user_id'->0->>'note' is distinct from 'ПРОСЬБА-СНЯТЬ-КОД' then
    raise exception 'FAIL из выгрузки пропали собственные записи человека'; end if;
  -- автор жалобы свою жалобу видит, модератор чужие дела в своём файле не получает
  perform set_config('request.jwt.claims', json_build_object('sub', rep, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.gimi_data_export_v144()::text not like '%ЖАЛОБА-ДОСЛОВНО взял предоплату%' then raise exception 'FAIL автор жалобы не видит свою жалобу'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', modr, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if public.gimi_data_export_v144()::text like '%' || a || '%' then raise exception 'FAIL в файле модератора — человек, чьё дело он разбирал'; end if;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'ok  выгрузка: жалобы на человека — только число и итог, чужих номеров нет';
end $$;
rollback;
