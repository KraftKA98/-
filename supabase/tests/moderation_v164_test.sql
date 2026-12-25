-- ГИММИ 164.3.88 (аудит, пп. 170 и 179): модератор скрывает желание, предложение, отзыв и фото, ограничивает аккаунт;
-- автор получает уведомление с пунктом правил. Всё в транзакции, откатывается.
\set QUIET on
begin;
create function pg_temp.act(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true) $$;
create function pg_temp.fails(p_sql text, p_like text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then if sqlerrm like p_like then return true; end if; raise exception 'FAIL другая ошибка на «%»: %', p_sql, sqlerrm; end $$;
-- Все записи одной транзакции имеют одно время, поэтому уведомление ищем по заголовку и сразу убираем.
create function pg_temp.told(p_uid uuid, p_title text) returns text language plpgsql as $$
declare v text;
begin
  delete from public.notifications where recipient_id = p_uid and title = p_title returning coalesce(body, '') into v;
  if v is null then raise exception 'FAIL нет уведомления «%»: %', p_title, (select string_agg(title, ' | ') from public.notifications where recipient_id = p_uid); end if;
  return v;
end $$;
do $$
declare
  t text; b uuid; s uuid; x uuid; adm uuid; r uuid; r2 uuid; o uuid; o2 uuid; d uuid; rv uuid; rep uuid; v jsonb;
  p1 text; p2 text; p3 text; po text; po2 text; pa text; q bigint;
begin
  insert into auth.users (email, created_at) values ('b-m164@test.local', now() - interval '90 days') returning id into b;
  insert into auth.users (email) values ('s-m164@test.local') returning id into s;
  insert into auth.users (email) values ('x-m164@test.local') returning id into x;
  insert into auth.users (email) values ('a-m164@test.local') returning id into adm;
  insert into public.profiles (id, display_name, city) values (b, 'Покупатель', 'Москва'), (s, 'Продавец', 'Москва'), (x, 'Чужой', 'Москва'), (adm, 'Модератор', 'Москва')
    on conflict (id) do nothing;
  insert into public.hochu_admins (user_id) values (adm);
  r := gen_random_uuid(); r2 := gen_random_uuid(); o := gen_random_uuid(); o2 := gen_random_uuid(); d := gen_random_uuid(); rv := gen_random_uuid();
  p1 := b || '/' || r || '/' || gen_random_uuid() || '.jpg'; p2 := b || '/' || r || '/' || gen_random_uuid() || '.jpg'; p3 := b || '/' || r || '/' || gen_random_uuid() || '.jpg';
  po := s || '/' || o || '/' || gen_random_uuid() || '.jpg'; po2 := s || '/' || o2 || '/' || gen_random_uuid() || '.jpg'; pa := s || '/' || gen_random_uuid() || '.jpg';
  set local session_replication_role = replica;
  insert into storage.objects (bucket_id, name) select 'hochu-request-images', unnest(array[p1, p2, p3]) union all select 'hochu-offer-images', unnest(array[po, po2]) union all select 'hochu-avatars', pa;
  insert into public.requests (id, buyer_id, title, description, category, city, budget, status, image_paths) values
    (r, b, 'Куплю велосипед', 'Нужен городской велосипед', 'Спорт', 'Москва', 5000, 'open', array[p1, p2, p3]),
    (r2, b, 'Куплю самокат', 'Нужен самокат', 'Спорт', 'Москва', 5000, 'closed', '{}');
  insert into public.offers (id, request_id, seller_id, price, description) values (o, r, s, 4500, 'Есть синий'), (o2, r2, s, 4000, 'Отдам самокат');
  insert into public.offer_images (offer_id, path) values (o, po);
  update public.profiles set avatar_path = pa where id = s;
  insert into public.deals (id, request_id, offer_id, buyer_id, seller_id, status, selected_at, completed_at) values (d, r2, o2, b, s, 'completed', now() - interval '3 days', now() - interval '1 day');
  insert into public.seller_reviews (id, deal_id, buyer_id, seller_id, rating, comment) values (rv, d, b, s, 1, 'Оскорбительный отзыв');
  set local session_replication_role = origin;

  -- Доступ и обязательные поля.
  perform pg_temp.act(x);
  if not pg_temp.fails(format('select public.gimmi_moderate(''request'', %L, true, ''forbidden'', ''Просто так захотел'')', r), '%Доступ запрещён%') then raise exception 'FAIL посторонний скрыл желание'; end if;
  if not pg_temp.fails(format('select public.gimmi_moderation_card(''request'', %L)', r), '%Доступ запрещён%') then raise exception 'FAIL посторонний читает карточку модератора'; end if;
  if not pg_temp.fails('select public.gimmi_suspensions()', '%Доступ запрещён%') then raise exception 'FAIL посторонний читает ограничения'; end if;
  if has_function_privilege('anon', 'public.gimmi_moderate(text,uuid,boolean,text,text,text,uuid)', 'execute') then raise exception 'FAIL гость может вызывать меры'; end if;
  perform pg_temp.act(adm);
  if not pg_temp.fails(format('select public.gimmi_moderate(''request'', %L, true, null, ''Запрещённый товар'')', r), '%пункт правил%') then raise exception 'FAIL мера без пункта правил'; end if;
  if not pg_temp.fails(format('select public.gimmi_moderate(''request'', %L, true, ''forbidden'', ''мало'')', r), '%Поясни%') then raise exception 'FAIL мера без пояснения'; end if;
  raise notice 'ok  меры: только модератор, пункт правил и пояснение обязательны';

  -- Желание: скрыто, автор знает почему и может обжаловать; жалобы закрыты.
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (x, 'request', r, 'prohibited') returning id into rep;
  v := public.gimmi_moderate('request', r, true, 'forbidden', 'Похоже на краденое', null, rep);
  if not (select is_hidden from public.requests where id = r) or (v ->> 'closed')::int <> 1 or (select status from public.hochu_reports where id = rep) <> 'resolved' then raise exception 'FAIL желание не скрыто или жалоба открыта: %', v; end if;
  if not exists (select 1 from public.notifications where recipient_id = b and request_id = r and title = 'Желание скрыто модератором') then raise exception 'FAIL уведомление не ведёт к желанию'; end if;
  t := pg_temp.told(b, 'Желание скрыто модератором');
  if t not like '%раздел 2 «Что запрещено%' or t not like '%Похоже на краденое%' then raise exception 'FAIL уведомление о желании: %', t; end if;
  perform pg_temp.act(b);
  if (public.gimmi_safety_v151('mine') -> 0 ->> 'can_appeal')::boolean is not true then raise exception 'FAIL желание нельзя обжаловать: %', public.gimmi_safety_v151('mine'); end if;
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('request', r, false);
  if (select is_hidden from public.requests where id = r) then raise exception 'FAIL желание не вернулось'; end if;
  raise notice 'ok  желание: уведомление с пунктом правил, обжалование, возврат';

  -- До новой редакции документов отдельные материалы не скрываются.
  if not pg_temp.fails(format('select public.gimmi_moderate(''offer'', %L, true, ''forbidden'', ''Запрещённый товар'')', o), '%новой редакции%') then raise exception 'FAIL предложение скрыто при выключенном переключателе'; end if;
  if (public.gimmi_moderation_card('offer', o) ->> 'items_on')::boolean then raise exception 'FAIL карточка: переключатель показан включённым'; end if;
  update gimmi_v156_private.flags set enabled = true where key = 'moderate_items';

  -- Предложение: покупатель не видит, продавец видит и может обжаловать.
  perform public.gimmi_moderate('offer', o, true, 'forbidden', 'Запрещённый товар в предложении');
  perform pg_temp.act(b); set local role authenticated;
  if exists (select 1 from public.offers where id = o) then raise exception 'FAIL покупатель видит скрытое предложение'; end if;
  perform pg_temp.act(s);
  if not exists (select 1 from public.offers where id = o) then raise exception 'FAIL продавец не видит своё предложение'; end if;
  reset role;
  if public.gimmi_safety_v151('mine') -> 0 ->> 'status' <> 'rejected' then raise exception 'FAIL решение не видно продавцу'; end if;
  perform pg_temp.told(s, 'Предложение скрыто модератором');
  perform pg_temp.act(adm);
  -- Новый аудит, п. 564: предложение со сделкой скрыть можно — сделка остаётся, покупатель предупреждён и по-прежнему его видит.
  perform public.gimmi_moderate('offer', o2, true, 'forbidden', 'Запрещённый товар');
  if public.gimmi_offer_visible_v151(o2) or (select status from public.deals where id = d) <> 'completed' then raise exception 'FAIL предложение со сделкой не скрыто или сделка изменилась'; end if;
  if pg_temp.told(b, 'Модератор скрыл предложение по твоей сделке') not like '%Сделка не отменена%' then raise exception 'FAIL покупатель сделки не предупреждён'; end if;
  perform pg_temp.told(s, 'Предложение скрыто модератором');
  perform pg_temp.act(b); set local role authenticated;
  if not exists (select 1 from public.offers where id = o2) then raise exception 'FAIL покупатель потерял предложение своей сделки'; end if;
  reset role; perform pg_temp.act(adm);
  perform public.gimmi_moderate('offer', o2, false);
  perform pg_temp.told(b, 'Предложение по твоей сделке снова видно'); perform pg_temp.told(s, 'Предложение снова видно');
  perform public.gimmi_moderate('offer', o, false);
  perform pg_temp.act(b); set local role authenticated;
  if not exists (select 1 from public.offers where id = o) then raise exception 'FAIL предложение не вернулось'; end if;
  reset role;
  raise notice 'ok  предложение: скрыто от покупателя, при сделке — с предупреждением обеим сторонам, возврат';

  -- Отзыв: пропадает у всех, кроме автора; оценка продавца пересчитана.
  perform pg_temp.act(adm);
  if (public.hochu_seller_reputation_v18(s) ->> 'review_count')::int <> 1 then raise exception 'FAIL отзыв не учтён до меры'; end if;
  perform public.gimmi_moderate('review', rv, true, 'reviews', 'Оскорбления в адрес продавца');
  v := public.hochu_seller_reputation_v18(s);
  if (v ->> 'review_count')::int <> 0 or jsonb_array_length(v -> 'recent_reviews') <> 0 or v ->> 'average_rating' is not null then raise exception 'FAIL скрытый отзыв в репутации: %', v; end if;
  perform pg_temp.act(x); set local role authenticated;
  if exists (select 1 from public.seller_reviews where id = rv) then raise exception 'FAIL скрытый отзыв виден всем'; end if;
  perform pg_temp.act(b);
  if not exists (select 1 from public.seller_reviews where id = rv) then raise exception 'FAIL автор не видит свой отзыв'; end if;
  reset role;
  perform pg_temp.told(b, 'Отзыв скрыт модератором');
  perform pg_temp.act(adm);
  perform public.gimmi_moderate('review', rv, false);
  if (public.hochu_seller_reputation_v18(s) ->> 'review_count')::int <> 1 then raise exception 'FAIL отзыв не вернулся'; end if;
  raise notice 'ok  отзыв: скрыт, не влияет на оценку, возврат';

  -- Фото желания, предложения и профиля.
  perform public.gimmi_moderate('photo', r, true, 'rights', 'Заявление правообладателя', p2);
  if (select image_paths from public.requests where id = r) <> array[p1, p3] then raise exception 'FAIL фото желания осталось'; end if;
  perform pg_temp.act(x); set local role authenticated;
  if exists (select 1 from storage.objects where name = p2) or not exists (select 1 from storage.objects where name = p1) then raise exception 'FAIL доступ к файлам желания'; end if;
  reset role; perform pg_temp.act(b);
  if not pg_temp.fails(format('update public.requests set image_paths = %L::text[] where id = %L', array[p1, p2, p3], r), '%скрыл модератор%') then raise exception 'FAIL автор вернул скрытое фото сам'; end if;
  perform pg_temp.act(adm);
  v := public.gimmi_moderation_card('request', r);
  if jsonb_array_length(v -> 'photos') <> 3 or (v -> 'photos' -> 2 ->> 'hidden')::boolean is not true or jsonb_array_length(v -> 'rules') <> 10 or v -> 'history' -> 1 ->> 'action' <> 'show_request' then
    raise exception 'FAIL карточка модератора: %', v; end if;
  perform public.gimmi_moderate('photo', r, false, null, '', p2);
  if (select image_paths from public.requests where id = r) <> array[p1, p2, p3] then raise exception 'FAIL фото вернулось не на место: %', (select image_paths from public.requests where id = r); end if;
  perform public.gimmi_moderate('photo', o, true, 'personal', 'На фото чужой паспорт', po);
  if exists (select 1 from public.offer_images where path = po) then raise exception 'FAIL фото предложения осталось'; end if;
  perform pg_temp.act(b); set local role authenticated;
  if exists (select 1 from storage.objects where name = po) then raise exception 'FAIL покупатель открывает скрытое фото по адресу'; end if;
  perform pg_temp.act(adm);
  if not exists (select 1 from storage.objects where name = po) then raise exception 'FAIL модератор не видит скрытое фото'; end if;
  if exists (select 1 from storage.objects where name = po2) then raise exception 'FAIL модератор видит фото предложения без жалобы'; end if;
  reset role; perform pg_temp.act(b);
  insert into public.hochu_reports (reporter_id, target_type, target_id, reason) values (b, 'offer', o2, 'fraud');
  perform pg_temp.act(adm); set local role authenticated;
  if not exists (select 1 from storage.objects where name = po2) then raise exception 'FAIL после жалобы модератор не видит фото предложения'; end if;
  reset role;
  perform public.gimmi_moderate('photo', o, false, null, '', po);
  if not exists (select 1 from public.offer_images where path = po and offer_id = o) then raise exception 'FAIL фото предложения не вернулось'; end if;
  perform public.gimmi_moderate('photo', s, true, 'rights', 'Чужая фотография в профиле', pa);
  if (select avatar_path from public.profiles where id = s) is not null then raise exception 'FAIL фото профиля осталось'; end if;
  if not pg_temp.fails(format('update public.profiles set avatar_path = %L where id = %L', pa, s), '%скрыл модератор%') then raise exception 'FAIL скрытое фото профиля вернули'; end if;
  perform public.gimmi_moderate('photo', s, false, null, '', pa);
  if (select avatar_path from public.profiles where id = s) is distinct from pa then raise exception 'FAIL фото профиля не вернулось'; end if;
  raise notice 'ok  фото: желание, предложение, профиль — скрыто, закрыто по адресу, возвращается на место';

  -- Аккаунт: уведомление с пунктом правил читается и при ограничении; пересмотр через 90 дней.
  perform public.gimmi_moderate('user', s, true, 'talk', 'Угрозы в переписке');
  perform pg_temp.act(s); set local role authenticated;
  if public.hochu_account_active_v10() then raise exception 'FAIL аккаунт не ограничен'; end if;
  if not exists (select 1 from public.notifications where recipient_id = s and title = 'Аккаунт ограничен') then raise exception 'FAIL ограниченный пользователь не видит уведомление'; end if;
  reset role; perform pg_temp.act(adm);
  t := pg_temp.told(s, 'Аккаунт ограничен');
  if t not like '%раздел 3 «Общение»%' or t not like '%Угрозы в переписке%' or t not like '%«Поддержка»%' then raise exception 'FAIL уведомление об ограничении: %', t; end if;
  q := (select (e ->> 'open')::bigint from jsonb_array_elements(public.gimmi_moderation_inbox_v158()) e where e ->> 'queue' = 'suspensions');
  if q <> 0 then raise exception 'FAIL свежее ограничение уже просит пересмотра'; end if;
  update public.hochu_suspensions set created_at = now() - interval '91 days' where user_id = s;
  q := (select (e ->> 'open')::bigint from jsonb_array_elements(public.gimmi_moderation_inbox_v158()) e where e ->> 'queue' = 'suspensions');
  if q <> 1 or not (public.gimmi_suspensions() -> 0 ->> 'due')::boolean then raise exception 'FAIL через 90 дней нет напоминания'; end if;
  perform public.gimmi_moderate('user', s, true, 'talk', 'Угрозы повторились');
  if (public.gimmi_suspensions() -> 0 ->> 'due')::boolean then raise exception 'FAIL пересмотр не записан'; end if;
  perform pg_temp.told(s, 'Ограничение аккаунта оставлено');
  perform public.gimmi_moderate('user', s, false);
  if exists (select 1 from public.hochu_suspensions where user_id = s) then raise exception 'FAIL ограничение не снято'; end if;
  perform pg_temp.told(s, 'Ограничение аккаунта снято');
  if not pg_temp.fails(format('select public.gimmi_moderate(''user'', %L, true, ''talk'', ''Проверка на себе'')', adm), '%себя%') then raise exception 'FAIL модератор ограничил себя'; end if;
  raise notice 'ok  аккаунт: причина в уведомлении, пересмотр через 90 дней, снятие';

  -- Прежние функции (их могут вызвать старые открытые вкладки) тоже уведомляют.
  perform public.hochu_admin_action_v10('suspend_user', x, 'Спам в вопросах');
  t := pg_temp.told(x, 'Аккаунт ограничен');
  if t not like 'Пояснение модератора: Спам в вопросах.%' then raise exception 'FAIL прежний вход: %', t; end if;
  perform public.hochu_admin_action_v10('unsuspend_user', x);
  if (select count(*) from public.hochu_admin_audit_v16 where target_id in (r, o, rv, s, x)) <> 17 then raise exception 'FAIL журнал: %', (select count(*) from public.hochu_admin_audit_v16 where target_id in (r, o, rv, s, x)); end if;
  if exists (select 1 from gimmi_core.deletion_gaps()) then raise exception 'FAIL пробелы удаления'; end if;
  perform pg_temp.act(null);
  raise notice 'ok  прежние входы уведомляют, все меры в журнале';
end $$;
rollback;
