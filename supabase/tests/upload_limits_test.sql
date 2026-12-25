-- ГИММИ (новый аудит, пп. 583, 584, 582, 566): пределы загрузки файлов.
-- Загрузка здесь идёт так же, как в настоящем хранилище: сначала проба от имени человека, которая ОТМЕНЯЕТСЯ,
-- затем запись служебной ролью. Поэтому счёт «по уже сохранённым файлам» проверяется честно.
-- 583 — 30 файлов в минуту и 200 в час по всем корзинам; 584 — 100 голосовых и 50 файлов чата в сутки и причина отказа;
-- 582 — свой запас у каждой стороны спора и сделки; 566 — имена фото, 20 файлов на запись, уборка.
-- Всё в транзакции, откатывается.
\set QUIET on
begin;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000583' || lpad(n::text, 2, '0'))::uuid $$;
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
create temp table ids (k text primary key, id uuid not null);
grant select on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where k = p $$;
create function pg_temp.fresh() returns text language sql volatile as $$ select gen_random_uuid()::text $$;
-- Запись служебной ролью: так файл попадает в таблицу после удачной пробы и так тест готовит «уже загруженное».
create function pg_temp.put(p_user int, p_bucket text, p_name text, p_at timestamptz default null) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner, owner_id, created_at, metadata)
  values (p_bucket, p_name, pg_temp.u(p_user), pg_temp.u(p_user)::text, coalesce(p_at, now()), '{"size": 1000, "mimetype": "image/jpeg"}'::jsonb) $$;
-- Загрузка как в хранилище: проба от имени человека отменяется, затем запись. Ответ: 'ok' или текст отказа.
create function pg_temp.upload(p_user int, p_bucket text, p_name text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  perform pg_temp.as_user(p_user);
  begin
    insert into storage.objects (bucket_id, name, owner, owner_id) values (p_bucket, p_name, pg_temp.u(p_user), pg_temp.u(p_user)::text);
    raise exception 'ПРОБА ОТМЕНЕНА';
  exception when others then
    if sqlerrm <> 'ПРОБА ОТМЕНЕНА' then v := sqlerrm; end if;
  end;
  perform pg_temp.as_service();
  if v = 'ok' then perform pg_temp.put(p_user, p_bucket, p_name); end if;
  return v;
end $$;
create function pg_temp.why(p_user int, p_bucket text, p_name text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user(p_user);
  v := public.gimmi_upload_why(p_bucket, p_name);
  perform pg_temp.as_service();
  return coalesce(v, '');
end $$;
create function pg_temp.need(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FAIL %', p_what; end if; end $$;
-- Адреса файлов по корзинам.
create function pg_temp.chat(p_user int) returns text language sql volatile as $$ select pg_temp.u(p_user) || '/' || pg_temp.id('chat') || '/' || pg_temp.fresh() || '.pdf' $$;
create function pg_temp.voice(p_user int) returns text language sql volatile as $$ select pg_temp.u(p_user) || '/direct/' || pg_temp.id('chat') || '/' || pg_temp.fresh() || '.webm' $$;
create function pg_temp.proof(p_user int) returns text language sql volatile as $$ select pg_temp.id('deal') || '/' || pg_temp.u(p_user) || '/' || pg_temp.fresh() || '.jpg' $$;
create function pg_temp.doc() returns text language sql volatile as $$ select pg_temp.id('deal') || '/' || pg_temp.fresh() || '.pdf' $$;
create function pg_temp.corp(p_user int) returns text language sql volatile as $$ select pg_temp.u(p_user) || '/' || pg_temp.id('wish') || '/' || pg_temp.fresh() || '.pdf' $$;
create function pg_temp.wish(p_user int) returns text language sql volatile as $$ select pg_temp.u(p_user) || '/' || pg_temp.id('wish') || '/' || pg_temp.fresh() || '.jpg' $$;

-- 1 — продавец, 2 — покупатель, 3 — посторонний, 4 — ограниченный аккаунт.
set session_replication_role = replica;
insert into auth.users (id, email, email_confirmed_at, created_at) select pg_temp.u(n), 'p583-' || n || '@test.local', now(), now() - interval '90 days' from generate_series(1, 4) n;
insert into public.profiles (id, display_name, city) select pg_temp.u(n), 'Тест ' || n, 'Екатеринбург' from generate_series(1, 4) n on conflict (id) do nothing;
insert into public.hochu_suspensions (user_id, reason) values (pg_temp.u(4), 'проверка отказа');
do $$ declare r uuid; o uuid; v uuid; w uuid; c uuid := gen_random_uuid(); begin
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, status)
    values (pg_temp.u(2), 'Желание для сделки', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', 'closed') returning id into r;
  insert into public.offers (request_id, seller_id, price, description) values (r, pg_temp.u(1), 900, 'Хорошее состояние') returning id into o;
  insert into public.deals (request_id, offer_id, buyer_id, seller_id, status, selected_at) values (r, o, pg_temp.u(2), pg_temp.u(1), 'selected', now() - interval '5 days') returning id into v;
  insert into public.requests (buyer_id, title, category, city, budget, expires_at, status)
    values (pg_temp.u(2), 'Открытое желание', 'Электроника', 'Екатеринбург', 1000, now() + interval '20 days', 'open') returning id into w;
  insert into public.hochu_direct_chats_v237 (id, user_low, user_high) values (c, least(pg_temp.u(1), pg_temp.u(2)), greatest(pg_temp.u(1), pg_temp.u(2)));
  insert into ids values ('deal', v), ('offer', o), ('wish', w), ('chat', c);
end $$;
set session_replication_role = origin;

-- ── 583. Частота: считаются уже сохранённые файлы, проба с отменой счёт не сбивает ──
do $$ declare i int; v text; begin
  perform pg_temp.need(not exists (select 1 from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'gimmi_storage_quota_v157' and tgenabled = 'D'), '583: сторож квоты выключен');
  -- 30 загрузок подряд по разным корзинам: чат, документы сделки, файлы компании
  for i in 1..20 loop v := pg_temp.upload(1, 'hochu-chat-files-v30', pg_temp.chat(1)); perform pg_temp.need(v = 'ok', '583: файл чата ' || i || ' не принят: ' || v); end loop;
  for i in 1..5 loop v := pg_temp.upload(1, 'gimmi-docs-v151', pg_temp.doc()); perform pg_temp.need(v = 'ok', '583: документ сделки ' || i || ' не принят: ' || v); end loop;
  for i in 1..5 loop v := pg_temp.upload(1, 'gimi-corp-files-v145', pg_temp.corp(1)); perform pg_temp.need(v = 'ok', '583: файл компании ' || i || ' не принят: ' || v); end loop;
  -- 31-я — отказ, в любой корзине
  v := pg_temp.upload(1, 'hochu-chat-files-v30', pg_temp.chat(1));
  perform pg_temp.need(v = 'Слишком много файлов подряд. Подожди минуту и повтори попытку.', '583: 31-я загрузка за минуту принята: ' || v);
  v := pg_temp.upload(1, 'gimi-corp-files-v145', pg_temp.corp(1));
  perform pg_temp.need(v like 'Слишком много файлов подряд%', '583: файл компании не считается в частоте: ' || v);
  v := pg_temp.upload(1, 'gimmi-docs-v151', pg_temp.doc());
  perform pg_temp.need(v like 'Слишком много файлов подряд%', '583: документ сделки не считается в частоте: ' || v);
  perform pg_temp.need((select count(*) from storage.objects where owner = pg_temp.u(1)) = 30, '583: после отказов число сохранённых файлов изменилось');
  -- у другого человека свой счёт
  v := pg_temp.upload(2, 'hochu-chat-files-v30', pg_temp.chat(2));
  perform pg_temp.need(v = 'ok', '583: чужие файлы попали в счёт: ' || v);
  -- прошла минута — снова принимается
  update storage.objects set created_at = now() - interval '2 minutes' where owner = pg_temp.u(1);
  v := pg_temp.upload(1, 'hochu-chat-files-v30', pg_temp.chat(1));
  perform pg_temp.need(v = 'ok', '583: через минуту загрузка не принята: ' || v);
  -- час: 200 сохранённых файлов за последний час — отказ; старше часа — снова можно
  perform pg_temp.put(1, 'gimi-corp-files-v145', pg_temp.corp(1), now() - interval '30 minutes') from generate_series(1, 169);
  perform pg_temp.need((select count(*) from storage.objects where owner = pg_temp.u(1)) = 200, '583: подготовка часа');
  v := pg_temp.upload(1, 'gimmi-docs-v151', pg_temp.doc());
  perform pg_temp.need(v = 'За час загружено 200 файлов — это предел. Попробуй через час.', '583: 201-й файл за час принят: ' || v);
  perform pg_temp.need((select count(*) from storage.objects where owner = pg_temp.u(1)) = 200, '583: после отказа по часу число файлов изменилось');
  update storage.objects set created_at = now() - interval '61 minutes' where owner = pg_temp.u(1) and bucket_id = 'gimi-corp-files-v145';
  v := pg_temp.upload(1, 'gimmi-docs-v151', pg_temp.doc());
  perform pg_temp.need(v = 'ok', '583: через час загрузка не принята: ' || v);
  -- прежний счётчик по отменяемой пробе для хранилища больше не ведётся
  perform pg_temp.need(not exists (select 1 from gimi_launch_private.rate_windows where kind = 'upload'), '583: прежний счётчик загрузок всё ещё пишется');
  delete from storage.objects where owner in (pg_temp.u(1), pg_temp.u(2));
end $$;

-- ── 584. Сутки: 100 голосовых, 50 файлов чата; причина отказа названа ──
do $$ declare v text; p text; begin
  -- 250 давних голосовых (прежний предел «200 за всё время») больше не мешают
  perform pg_temp.put(1, 'hochu-voice-v55', pg_temp.voice(1), now() - interval '3 days') from generate_series(1, 250);
  v := pg_temp.upload(1, 'hochu-voice-v55', pg_temp.voice(1));
  perform pg_temp.need(v = 'ok', '584: давние голосовые закрыли запись навсегда: ' || v);
  perform pg_temp.put(1, 'hochu-voice-v55', pg_temp.voice(1), now() - interval '2 hours') from generate_series(1, 99);
  p := pg_temp.voice(1);
  v := pg_temp.upload(1, 'hochu-voice-v55', p);
  perform pg_temp.need(v like '%row-level security%', '584: 101-е голосовое за сутки принято: ' || v);
  perform pg_temp.need(pg_temp.why(1, 'hochu-voice-v55', p) = 'Сегодня отправлено 100 голосовых — завтра можно снова', '584: причина для голосовых: ' || pg_temp.why(1, 'hochu-voice-v55', p));
  update storage.objects set created_at = now() - interval '25 hours' where name = (select name from storage.objects where bucket_id = 'hochu-voice-v55' and created_at > now() - interval '24 hours' limit 1);
  v := pg_temp.upload(1, 'hochu-voice-v55', p);
  perform pg_temp.need(v = 'ok', '584: на следующий день голосовое не принято: ' || v);
  -- файлы чата
  perform pg_temp.put(1, 'hochu-chat-files-v30', pg_temp.chat(1), now() - interval '4 days') from generate_series(1, 250);
  perform pg_temp.put(1, 'hochu-chat-files-v30', pg_temp.chat(1), now() - interval '3 hours') from generate_series(1, 49);
  v := pg_temp.upload(1, 'hochu-chat-files-v30', pg_temp.chat(1));
  perform pg_temp.need(v = 'ok', '584: 50-й файл чата за сутки не принят: ' || v);
  p := pg_temp.chat(1);
  v := pg_temp.upload(1, 'hochu-chat-files-v30', p);
  perform pg_temp.need(v like '%row-level security%', '584: 51-й файл чата за сутки принят: ' || v);
  perform pg_temp.need(pg_temp.why(1, 'hochu-chat-files-v30', p) = 'Сегодня отправлено 50 файлов — завтра можно снова', '584: причина для файлов чата: ' || pg_temp.why(1, 'hochu-chat-files-v30', p));
  -- посторонний в чужой переписке и ограниченный аккаунт — свои причины
  p := pg_temp.chat(3);
  perform pg_temp.need(pg_temp.upload(3, 'hochu-chat-files-v30', p) like '%row-level security%', '584: посторонний загрузил файл в чужой чат');
  perform pg_temp.need(pg_temp.why(3, 'hochu-chat-files-v30', p) = 'Переписка закрыта', '584: причина для постороннего: ' || pg_temp.why(3, 'hochu-chat-files-v30', p));
  perform pg_temp.need(pg_temp.why(3, 'hochu-voice-v55', pg_temp.voice(3)) = 'Переписка закрыта', '584: причина для голосового постороннего');
  perform pg_temp.need(pg_temp.why(4, 'hochu-chat-files-v30', pg_temp.chat(4)) = 'Аккаунт ограничен', '584: причина для ограниченного аккаунта');
  -- про чужую папку функция не отвечает; гостю не выдаётся
  perform pg_temp.need(pg_temp.why(2, 'hochu-chat-files-v30', p) = '', '584: причина выдана по чужой папке');
  perform pg_temp.need(not has_function_privilege('anon', 'public.gimmi_upload_why(text,text)', 'execute'), '584: причина отказа доступна гостю');
  delete from storage.objects where owner = pg_temp.u(1);
end $$;

-- ── 582. Спор: у каждой стороны свой запас — 20 файлов и 20 записей; документы — по 10 ──
do $$ declare v text; p text; i int; begin
  -- продавец занял свои 20 мест (файлы с записями) и бросил ещё 20 файлов без описания три часа назад
  for i in 1..20 loop
    p := pg_temp.proof(1);
    perform pg_temp.put(1, 'hochu-deal-evidence-v26', p, now() - interval '2 hours');
    insert into hochu_growth_private.evidence (deal_id, author_id, note, object_path) values (pg_temp.id('deal'), pg_temp.u(1), 'Фото упаковки, снимок ' || i, p);
  end loop;
  perform pg_temp.put(1, 'hochu-deal-evidence-v26', pg_temp.proof(1), now() - interval '3 hours') from generate_series(1, 20);
  p := pg_temp.proof(1);
  v := pg_temp.upload(1, 'hochu-deal-evidence-v26', p);
  perform pg_temp.need(v like '%row-level security%', '582: продавец загрузил 21-й файл: ' || v);
  perform pg_temp.need(pg_temp.why(1, 'hochu-deal-evidence-v26', p) = 'Ты приложил 20 материалов — это предел. Допиши важное в споре', '582: причина отказа продавцу: ' || pg_temp.why(1, 'hochu-deal-evidence-v26', p));
  perform pg_temp.as_user(1);
  begin perform public.hochu_growth_v26('evidence_add', jsonb_build_object('deal_id', pg_temp.id('deal'), 'note', 'Двадцать первая запись продавца')); v := 'ok';
  exception when others then v := sqlerrm; end;
  perform pg_temp.as_service();
  perform pg_temp.need(v = 'Ты приложил 20 материалов — это предел. Допиши важное в споре', '582: 21-я запись продавца: ' || v);
  perform pg_temp.need((select count(*) from hochu_growth_private.evidence where deal_id = pg_temp.id('deal') and author_id = pg_temp.u(1)) = 20, '582: после отказа записей продавца не 20');
  -- у покупателя места свободны: 40 чужих файлов в сделке ему не мешают
  for i in 1..20 loop
    p := pg_temp.proof(2);
    v := pg_temp.upload(2, 'hochu-deal-evidence-v26', p);
    perform pg_temp.need(v = 'ok', '582: покупатель не смог приложить файл ' || i || ': ' || v);
    update storage.objects set created_at = now() - interval '5 minutes' where name = p; -- не упираться в частоту
    perform pg_temp.as_user(2);
    begin perform public.hochu_growth_v26('evidence_add', jsonb_build_object('deal_id', pg_temp.id('deal'), 'note', 'Снимок покупателя номер ' || i, 'path', p)); v := 'ok';
    exception when others then v := sqlerrm; end;
    perform pg_temp.as_service();
    perform pg_temp.need(v = 'ok', '582: запись покупателя ' || i || ' не сохранена: ' || v);
  end loop;
  perform pg_temp.need(pg_temp.upload(2, 'hochu-deal-evidence-v26', pg_temp.proof(2)) like '%row-level security%', '582: покупатель загрузил 21-й файл');
  perform pg_temp.need((select count(*) from hochu_growth_private.evidence where deal_id = pg_temp.id('deal')) = 40, '582: записей в споре не 40');
  -- файл без описания: свежий занимает место, через час — уже нет
  delete from hochu_growth_private.evidence where author_id = pg_temp.u(2) and object_path = p;
  delete from storage.objects where name = p;
  p := pg_temp.proof(2);
  perform pg_temp.put(2, 'hochu-deal-evidence-v26', p, now() - interval '10 minutes');
  perform pg_temp.need(pg_temp.upload(2, 'hochu-deal-evidence-v26', pg_temp.proof(2)) like '%row-level security%', '582: свежий файл без описания не занял место');
  update storage.objects set created_at = now() - interval '61 minutes' where name = p;
  perform pg_temp.need(pg_temp.upload(2, 'hochu-deal-evidence-v26', pg_temp.proof(2)) = 'ok', '582: файл без описания через час всё ещё занимает место');
  -- посторонний и чужая папка — отказ как раньше
  perform pg_temp.need(pg_temp.upload(3, 'hochu-deal-evidence-v26', pg_temp.proof(3)) like '%row-level security%', '582: посторонний приложил файл к чужой сделке');
  perform pg_temp.need(pg_temp.upload(2, 'hochu-deal-evidence-v26', pg_temp.proof(1)) like '%row-level security%', '582: файл принят в чужую папку сделки');
  delete from storage.objects where owner in (pg_temp.u(1), pg_temp.u(2));
end $$;

do $$ declare v text; p text; i int; begin
  -- документы сделки: продавец приложил 10 — ему отказ, покупателю можно
  for i in 1..10 loop
    p := pg_temp.doc();
    perform pg_temp.put(1, 'gimmi-docs-v151', p, now() - interval '2 hours');
    perform pg_temp.as_user(1);
    perform public.gimmi_demand_doc_add_v151(pg_temp.id('deal'), p, 'receipt', 'Чек ' || i);
    perform pg_temp.as_service();
  end loop;
  p := pg_temp.doc();
  v := pg_temp.upload(1, 'gimmi-docs-v151', p);
  perform pg_temp.need(v like '%row-level security%', '582: продавец загрузил 11-й документ: ' || v);
  perform pg_temp.need(pg_temp.why(1, 'gimmi-docs-v151', p) like 'Ты приложил 10 документов%', '582: причина отказа по документам: ' || pg_temp.why(1, 'gimmi-docs-v151', p));
  perform pg_temp.put(1, 'gimmi-docs-v151', p, now() - interval '2 hours');
  perform pg_temp.as_user(1);
  begin perform public.gimmi_demand_doc_add_v151(pg_temp.id('deal'), p, 'receipt', 'Одиннадцатый'); v := 'ok';
  exception when others then v := sqlerrm; end;
  perform pg_temp.as_service();
  perform pg_temp.need(v = 'Ты приложил 10 документов к этой сделке — это предел. Удали лишний, чтобы добавить новый', '582: 11-й документ продавца записан: ' || v);
  perform pg_temp.need((select count(*) from gimmi_v151_demand.documents where deal_id = pg_temp.id('deal') and uploader_id = pg_temp.u(1)) = 10, '582: после отказа документов продавца не 10');
  -- удалил лишний — место освободилось, тот же файл записывается
  delete from gimmi_v151_demand.documents where id = (select id from gimmi_v151_demand.documents where deal_id = pg_temp.id('deal') and uploader_id = pg_temp.u(1) limit 1);
  perform pg_temp.as_user(1);
  begin perform public.gimmi_demand_doc_add_v151(pg_temp.id('deal'), p, 'receipt', 'Вместо удалённого'); v := 'ok';
  exception when others then v := sqlerrm; end;
  perform pg_temp.as_service();
  perform pg_temp.need(v = 'ok', '582: после удаления лишнего документ не записан: ' || v);
  for i in 1..10 loop
    p := pg_temp.doc();
    v := pg_temp.upload(2, 'gimmi-docs-v151', p);
    perform pg_temp.need(v = 'ok', '582: покупатель не смог загрузить документ ' || i || ': ' || v);
    update storage.objects set created_at = now() - interval '5 minutes' where name = p;
    perform pg_temp.as_user(2);
    begin perform public.gimmi_demand_doc_add_v151(pg_temp.id('deal'), p, 'warranty', 'Гарантия ' || i); v := 'ok';
    exception when others then v := sqlerrm; end;
    perform pg_temp.as_service();
    perform pg_temp.need(v = 'ok', '582: документ покупателя ' || i || ' не записан: ' || v);
  end loop;
  perform pg_temp.need(pg_temp.upload(2, 'gimmi-docs-v151', pg_temp.doc()) like '%row-level security%', '582: покупатель загрузил 11-й документ');
  perform pg_temp.need(pg_temp.upload(3, 'gimmi-docs-v151', pg_temp.doc()) like '%row-level security%', '582: посторонний загрузил документ в чужую сделку');
  delete from storage.objects where owner in (pg_temp.u(1), pg_temp.u(2));
end $$;

-- ── 566. Фото: только имена сайта, до 20 файлов на запись, уборка непроверенных ──
do $$ declare v text; p text; i int; w text := pg_temp.u(2) || '/' || pg_temp.id('wish') || '/'; n int; begin
  perform pg_temp.need(pg_temp.upload(2, 'hochu-request-images', pg_temp.wish(2)) = 'ok', '566: обычное фото желания не принято');
  -- программа, архив, вложенная папка, лишняя точка — отказ
  foreach p in array array[w || 'setup.exe', w || pg_temp.fresh() || '.zip', w || pg_temp.fresh() || '.html', w || 'sub/' || pg_temp.fresh() || '.jpg',
                           w || pg_temp.fresh() || '.jpg.exe', w || pg_temp.fresh() || '.JPG', w || pg_temp.fresh() || '.svg', w || 'photo.jpg'] loop
    v := pg_temp.upload(2, 'hochu-request-images', p);
    perform pg_temp.need(v like '%row-level security%', '566: в папку желания принят файл ' || p || ': ' || v);
  end loop;
  perform pg_temp.need(pg_temp.upload(1, 'hochu-offer-images', pg_temp.u(1) || '/' || pg_temp.id('offer') || '/' || pg_temp.fresh() || '.webp') = 'ok', '566: фото предложения не принято');
  perform pg_temp.need(pg_temp.upload(1, 'hochu-offer-images', pg_temp.u(1) || '/' || pg_temp.id('offer') || '/virus.exe') like '%row-level security%', '566: программа принята в фото предложения');
  perform pg_temp.need(pg_temp.upload(1, 'hochu-avatars', pg_temp.u(1) || '/' || pg_temp.fresh() || '.png') = 'ok', '566: фото профиля не принято');
  perform pg_temp.need(pg_temp.upload(1, 'hochu-avatars', pg_temp.u(1) || '/a/' || pg_temp.fresh() || '.png') like '%row-level security%', '566: фото профиля принято во вложенную папку');
  perform pg_temp.need(pg_temp.upload(1, 'hochu-avatars', pg_temp.u(1) || '/page.html') like '%row-level security%', '566: страница принята в фото профиля');
  -- до 20 файлов на запись: считаются загруженные за сутки и прикреплённые; давний мусор новой загрузке не мешает
  update storage.objects set created_at = now() - interval '5 minutes' where owner in (pg_temp.u(1), pg_temp.u(2));
  perform pg_temp.put(2, 'hochu-request-images', pg_temp.wish(2), now() - interval '3 hours') from generate_series(1, 19);
  p := pg_temp.wish(2);
  v := pg_temp.upload(2, 'hochu-request-images', p);
  perform pg_temp.need(v like '%row-level security%', '566: 21-й файл в папке желания принят: ' || v);
  perform pg_temp.need(pg_temp.why(2, 'hochu-request-images', p) like 'Сегодня сюда загружено 20 фото%', '566: причина отказа: ' || pg_temp.why(2, 'hochu-request-images', p));
  update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'hochu-request-images' and owner = pg_temp.u(2);
  perform pg_temp.need(pg_temp.upload(2, 'hochu-request-images', p) = 'ok', '566: давние файлы закрыли папку желания навсегда');
  -- уборка: задача есть и выключена; в список попадает только старое, непроверенное и непривязанное
  perform pg_temp.need(exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-photo-sweep' and not enabled and fn = 'gimmi_ops_v151.task_photo_sweep()'), '566: задача уборки должна быть создана выключенной');
  perform pg_temp.need(not has_function_privilege('authenticated', 'gimmi_ops_v151.photo_sweep(text,integer)', 'execute')
    and not has_function_privilege('authenticated', 'gimmi_ops_v151.photo_orphans(text,integer)', 'execute'), '566: уборка доступна клиенту');
  select name into p from storage.objects where bucket_id = 'hochu-request-images' and owner = pg_temp.u(2) and created_at < now() - interval '1 day' order by name limit 1;
  set local session_replication_role = replica;
  update public.requests set image_paths = array[p] where id = pg_temp.id('wish');            -- одно старое фото прикреплено к желанию
  set local session_replication_role = origin;
  select name into v from storage.objects where bucket_id = 'hochu-request-images' and owner = pg_temp.u(2) and created_at < now() - interval '1 day' and name <> p order by name limit 1;
  insert into gimi_private.image_checks_v116 (bucket, name, object_id, object_version, width, height, bytes)
    select o.bucket_id, o.name, o.id, coalesce(o.version, o.updated_at::text, ''), 10, 10, 1000 from storage.objects o where o.name = v;  -- другое прошло проверку
  select count(*) into n from gimmi_ops_v151.photo_orphans('unchecked');
  perform pg_temp.need(n = 18, '566: в списке на уборку ' || n || ' файлов, ожидалось 18 (20 старых без прикреплённого и проверенного)');
  perform pg_temp.need(not exists (select 1 from gimmi_ops_v151.photo_orphans('unchecked') x where x.path in (p, v)), '566: в уборку попало прикреплённое или проверенное фото');
  perform pg_temp.need(not exists (select 1 from gimmi_ops_v151.photo_orphans('unchecked') x where x.created_at > now() - interval '1 day'), '566: в уборку попало фото моложе суток');
  perform pg_temp.need(gimmi_ops_v151.task_photo_sweep() = 18, '566: уборка поставила в очередь не 18 файлов');
  perform pg_temp.need((select count(*) from gimmi_ops_v151.file_trash where bucket = 'hochu-request-images') = 18, '566: в очереди удаления не 18 файлов');
  perform pg_temp.need(gimmi_ops_v151.task_photo_sweep() = 0, '566: повторная уборка поставила файлы второй раз');
  perform pg_temp.need((select count(*) from storage.objects where bucket_id = 'hochu-request-images' and owner = pg_temp.u(2)) = 21, '566: уборка сама удалила строки файлов');
  raise notice 'ok upload_limits (пп. 583, 584, 582, 566)';
end $$;
rollback;
