-- ГИММИ 156 (AUD-033): синтетические данные для нагрузочной проверки. ТОЛЬКО для локального стенда, никогда для рабочей базы.
-- 2 000 пользователей, 10 000 открытых желаний, 20 000 предложений.
do $$ begin
  if current_database() !~ '^(load|gimi_|stand)' then raise exception 'seed-v156: только для стенда (база %)', current_database(); end if;
end $$;
set session_replication_role = replica; -- без триггеров уведомлений и подбора: нужны только строки
insert into auth.users (id, email)
select ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'load' || g || '@test.local' from generate_series(1, 2000) g
on conflict do nothing;
insert into public.profiles (id, display_name, city)
select ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'Нагрузка ' || g,
       (array['Москва','Санкт-Петербург','Екатеринбург','Казань','Новосибирск'])[1 + g % 5]
from generate_series(1, 2000) g on conflict do nothing;
insert into public.requests (buyer_id, title, description, category, city, budget, status, created_at, expires_at)
select ('00000000-0000-4000-8000-' || lpad((1 + g % 1000)::text, 12, '0'))::uuid,
       'Желание для проверки ' || g, 'Описание желания ' || g,
       (array['Телефоны и аксессуары','Легковые автомобили','Мебель','Одежда','Услуги'])[1 + g % 5],
       (array['Москва','Санкт-Петербург','Екатеринбург','Казань','Новосибирск'])[1 + g % 5],
       1000 + (g % 200) * 500, 'open', now() - (g % 2000) * interval '10 minutes', now() + interval '20 days'
from generate_series(1, 10000) g;
insert into public.offers (request_id, seller_id, price, description, created_at)
select r.id, ('00000000-0000-4000-8000-' || lpad((1001 + (r.n * 7 + k) % 1000)::text, 12, '0'))::uuid,
       r.budget * (0.8 + k * 0.05), 'Предложение', r.created_at + interval '5 minutes'
from (select id, budget, created_at, row_number() over () n from public.requests where title like 'Желание для проверки %') r, generate_series(1, 2) k;
set session_replication_role = origin;
analyze;
