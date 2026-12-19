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
rollback;
