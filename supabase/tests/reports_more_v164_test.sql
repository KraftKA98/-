-- ГИММИ 164.3.2 (аудит, п. 158, 284, 286, 287): жалобы на встречу, совместную покупку и отзыв; уведомление модератору.
-- Всё в транзакции, откатывается.
\set QUIET on
begin;
do $$
declare a uuid; b uuid; adm uuid; mt uuid; cr uuid; rv uuid; rep uuid; v record; n integer;
begin
  insert into auth.users (email) values ('a-r164@test.local') returning id into a;
  insert into auth.users (email) values ('b-r164@test.local') returning id into b;
  insert into auth.users (email) values ('m-r164@test.local') returning id into adm;
  insert into public.profiles (id, display_name, city) values (a, 'Автор', 'Москва'), (b, 'Заявитель', 'Москва'), (adm, 'Модератор', 'Москва')
    on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) values (adm);
  set local session_replication_role = replica;  -- подготовка объектов без проверок публикации
  insert into gimi_meet_private.meets (author_id, title, format, city, needed, description)
    values (a, 'Идём в кино', 'cinema', 'Москва', 3, 'Сбор у входа, взнос переводом мне') returning id into mt;
  insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at)
    values (a, 'Берём кофе оптом', 'Продукты', 'Москва', 'Деньги собираю я на карту', 5, now() + interval '5 days') returning id into cr;
  insert into public.seller_reviews (deal_id, buyer_id, seller_id, rating, comment)
    values (gen_random_uuid(), a, adm, 1, 'Оскорбительный отзыв') returning id into rv;
  set local session_replication_role = origin;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'meet', mt, 'prepay') returning id into rep;
  select reported_user_id, evidence into v from public.hochu_reports where id = rep;
  if v.reported_user_id <> a or v.evidence not like 'Идём в кино%взнос%' then raise exception 'FAIL жалоба на встречу: %', row_to_json(v); end if;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'crowd', cr, 'prepay') returning id into rep;
  select reported_user_id, evidence into v from public.hochu_reports where id = rep;
  if v.reported_user_id <> a or v.evidence not like '%Деньги собираю%' then raise exception 'FAIL жалоба на совместную покупку: %', row_to_json(v); end if;
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'review', rv, 'abuse') returning id into rep;
  select reported_user_id, evidence into v from public.hochu_reports where id = rep;
  if v.reported_user_id <> a or v.evidence <> 'Оскорбительный отзыв' then raise exception 'FAIL жалоба на отзыв: %', row_to_json(v); end if;
  raise notice 'ok  три новых вида жалоб: автор и текст снимает сервер';

  begin insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'meet', gen_random_uuid(), 'spam');
    raise exception 'FAIL принята жалоба на несуществующую встречу';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (a, 'crowd', cr, 'spam');
    raise exception 'FAIL принята жалоба на свою совместную покупку';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'ok  несуществующий объект и жалоба на себя отклоняются';

  reset role;
  if (select count(*) from public.notifications where recipient_id = adm and title like '%жалоба%') <> 0 then raise exception 'FAIL уведомление ушло до обработки очереди'; end if;
  perform gimmi_outbox.drain();
  select count(*) into n from public.notifications where recipient_id = adm and title = 'Срочная жалоба: возможное мошенничество';
  if n <> 2 then raise exception 'FAIL срочных уведомлений модератору: %', n; end if;
  select count(*) into n from public.notifications where recipient_id = adm and title = 'Новая жалоба';
  if n <> 1 then raise exception 'FAIL обычных уведомлений модератору: %', n; end if;
  if exists (select 1 from public.notifications where recipient_id = b and title like '%жалоба%') then raise exception 'FAIL уведомление получил посторонний'; end if;
  raise notice 'ok  модератор получает уведомление о каждой новой жалобе через очередь';
end $$;
rollback;
