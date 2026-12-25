-- Новый аудит, п. 417: поиск каталога прощает опечатки (подсказка похожего слова) и ищет знаки «%» и «_» буквально.
-- Двадцать запросов: верные дают тот же ответ, что и раньше; опечатки получают подсказку; модели и короткие слова не подменяются.
-- Запуск: psql -v ON_ERROR_STOP=1 -d <стенд> -f supabase/tests/search_fix_v164_test.sql (всё откатывается)
begin;
create function pg_temp.ok(p boolean, t text) returns void language plpgsql as $$ begin if p is not true then raise exception 'не пройдено: %', t; end if; raise notice ' ok  %', t; end $$;
create function pg_temp.total(terms text[], aliases text[] default '{}') returns int language sql as
  $$ select (public.gimi_catalog_v138(jsonb_build_object('terms', to_jsonb(terms), 'aliases', to_jsonb(aliases), 'categories', '[]'::jsonb), 0) ->> 'total')::int $$;
create function pg_temp.near(w text) returns text language sql as $$ select public.gimmi_search_fix(array[w]) #>> '{0,near}' $$;
create function pg_temp.known(w text) returns boolean language sql as $$ select (public.gimmi_search_fix(array[w]) #>> '{0,known}')::boolean $$;
create temp table u as select gen_random_uuid() as buyer;
insert into auth.users (id, email) select buyer, 'search-fix@example.test' from u;
delete from public.requests;
set local session_replication_role = replica;
insert into public.requests (buyer_id, title, description, category, city, budget, status, is_hidden, expires_at)
select u.buyer, x.t, x.d, x.c, 'Казань', x.b, x.s, x.h, now() + interval '9 days' from u,
  (values ('Велосипед горный', 'Колёса 29 дюймов', 'Велосипеды', 45000, 'open', false),
          ('Велосипед детский', 'Для ребёнка 6 лет', 'Велосипеды', 9000, 'open', false),
          ('Кофемашина рожковая', 'С капучинатором', 'Кофемашины и кофеварки', 40000, 'open', false),
          ('Букет пионов', 'К празднику', 'Букеты и цветы', 3800, 'open', false),
          ('Букет роз', 'Красные, 25 штук', 'Букеты и цветы', 5200, 'open', false),
          ('Пылесос робот', 'Скидка 10% приветствуется', 'Пылесосы и уборочная техника', 30000, 'open', false),
          ('iPhone 15 Pro 256 ГБ', 'Цвет натуральный титан', 'Телефоны и аксессуары', 98000, 'open', false),
          ('Настольная лампа', 'Файл макета logo_final.pdf приложу', 'Освещение', 3500, 'open', false),
          ('Ёлка искусственная', 'Высота два метра', 'Товары для праздника', 7000, 'open', false),
          ('Тренажёр эллиптический', 'Скрытое желание', 'Тренажёры и фитнес', 20000, 'open', true),
          ('Снегоход бурановский', 'Закрытое желание', 'Квадроциклы и снегоходы', 90000, 'closed', false)) x(t, d, c, b, s, h);
set local session_replication_role = origin;
set local role anon;

-- Верные запросы: ответ каталога прежний, подсказка им не нужна (слово известно).
select pg_temp.ok(pg_temp.total(array['велосипед']) = 2 and pg_temp.known('велосипед') and pg_temp.near('велосипед') is null, '1. «велосипед» — два желания, слово известно');
select pg_temp.ok(pg_temp.total(array['кофемашина']) = 1 and pg_temp.known('кофемашина'), '2. «кофемашина» — одно желание');
select pg_temp.ok(pg_temp.total(array['букет']) = 2 and pg_temp.known('букет'), '3. «букет» — два желания');
select pg_temp.ok(pg_temp.total(array['iphone', '15']) = 1 and pg_temp.known('iphone') and pg_temp.known('15'), '4. модель «iphone 15» — одно желание, оба слова известны');
select pg_temp.ok(pg_temp.total(array['елка']) = 1 and pg_temp.known('елка'), '5. «ёлка/елка» находится как раньше');
select pg_temp.ok(pg_temp.total(array['велосипет']) = 2, '6. одна неверная буква по-прежнему прощается самим поиском');
select pg_temp.ok(pg_temp.total('{}') = 9, '7. пустой запрос — все открытые видимые желания');
select pg_temp.ok(pg_temp.known('вело') and pg_temp.known('пион'), '8. часть слова считается известной: поиск ищет и по части');

-- Опечатки: точных совпадений ноль — подсказка даёт слово из названий и категорий.
select pg_temp.ok(pg_temp.total(array['велосипида']) = 0 and pg_temp.near('велосипида') = 'велосипед', '9. «велосипида» → «велосипед»');
select pg_temp.ok(pg_temp.total(array[pg_temp.near('велосипида')]) = 2, '10. по исправленному слову — те же два желания');
select pg_temp.ok(pg_temp.near('кофимашына') = 'кофемашина' and pg_temp.near('пылисоз') = 'пылесос' and pg_temp.near('веолсипед') = 'велосипед', '11. две правки в длинном слове: «кофимашына», «пылисоз», «веолсипед»');
select pg_temp.ok(pg_temp.near('асвищение') is null and pg_temp.near('освищение') = 'освещение', '12. слово категории («освещение») тоже в словаре; первая буква должна совпасть');
select pg_temp.ok(pg_temp.near('ВЕЛОСИПИДА') = 'велосипед' and pg_temp.near('Ёлочька') is null, '13. регистр не важен; далёкое слово не подменяется');
select pg_temp.ok(pg_temp.near('бокеп') is null and pg_temp.near('лампочка') is null and pg_temp.near('пионер') is null, '13а. короткое слово с двумя правками и просто другое слово не подменяются');

-- Чего подсказка не делает.
select pg_temp.ok(pg_temp.near('rjatvfibyf') is null and not pg_temp.known('rjatvfibyf'), '14. чужая раскладка — не дело базы: слово неизвестно, замены нет (раскладку переводит сайт)');
select pg_temp.ok(pg_temp.near('16') is null and pg_temp.near('s24') is null and pg_temp.near('розы') is null, '15. модели, числа и слова короче пяти букв не исправляются');
select pg_temp.ok(pg_temp.near('тренажор') is null and pg_temp.near('снегаход') is null, '16. слова из скрытых и закрытых желаний в подсказку не попадают');
select pg_temp.ok(public.gimmi_search_fix('{}') = '[]'::jsonb and public.gimmi_search_fix(null) = '[]'::jsonb
  and jsonb_array_length(public.gimmi_search_fix(array(select 'слово' || g from generate_series(1, 40) g))) = 12, '17. пустой запрос — пустой ответ; слов берётся не больше двенадцати');
select pg_temp.ok(public.gimmi_search_fix(array['a%b', 'x_y', repeat('я', 60), '']) = '[]'::jsonb, '18. знаки и слишком длинные слова пропускаются');

-- Знаки «%» и «_» — обычные: ищутся буквально, счёт совпадает со списком.
select pg_temp.ok(pg_temp.total('{}', array['%']) = 1 and pg_temp.total('{}', array['10%']) = 1, '19. «%» находит только желание, где этот знак есть');
select pg_temp.ok(pg_temp.total('{}', array['_']) = 1 and pg_temp.total('{}', array['__']) = 0, '20. «_» — только желание с подчёркиванием; «__» — ничего');
select pg_temp.ok(pg_temp.total(array['букет'], array['нет такого']) = 2 and pg_temp.total(array['нет', 'такого'], array['букет']) = 2, '21. слова и варианты названия марки работают как раньше');

-- Права: гость и вошедший вызывают, остальным закрыто; тело защищено.
reset role;
select pg_temp.ok(public.gimmi_edit_distance('велосипида', 'велосипед') = 2 and public.gimmi_edit_distance('кот', 'кит') = 1 and public.gimmi_edit_distance('стол', 'стол') = 0
  and public.gimmi_edit_distance('веолсипед', 'велосипед') = 2 and public.gimmi_edit_distance('дом', 'домовой', 2) = 3 and public.gimmi_edit_distance('', 'да') = 2, '24. число правок считается верно и не дальше предела');
select pg_temp.ok(not has_function_privilege('anon', 'public.gimmi_edit_distance(text,text,integer)', 'execute') and not has_function_privilege('authenticated', 'public.gimmi_edit_distance(text,text,integer)', 'execute'), '25. служебная функция расстояния закрыта от прямого вызова');
select pg_temp.ok(has_function_privilege('anon', 'public.gimmi_search_fix(text[])', 'execute') and has_function_privilege('authenticated', 'public.gimmi_search_fix(text[])', 'execute')
  and not has_function_privilege('public', 'public.gimmi_search_fix(text[])', 'execute'), '22. права: anon и authenticated, без public');
select pg_temp.ok((select prosecdef and 'search_path=""' = any (proconfig) from pg_proc where oid = 'public.gimmi_search_fix(text[])'::regprocedure), '23. security definer и пустой search_path');
rollback;
