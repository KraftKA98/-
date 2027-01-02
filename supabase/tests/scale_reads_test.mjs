// Аудит 164.3.136, PERF-002, 003, 004: быстрые чтения каталога, главной и подбора отвечают ровно то же, что прежние.
// Прежние тела функций берутся из файла отката и ставятся рядом под другими именами; всё — в одной отменяемой транзакции.
//   STAND_DB=<стенд> node supabase/tests/scale_reads_test.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const old = (read('rollback/20270201100000_gimmi_scale_reads_rollback.sql').match(/CREATE OR REPLACE FUNCTION public\.[\s\S]*?\$function\$;/g) || [])
  .map(s => s.replace(/public\.(gimi_catalog_v138|gimmi_offer_counts_v158|hochu_matching_requests_v9|gimi_trust_stats_v142|gimmi_home_bootstrap_v156)\b/g, 'public.old_$1')).sort((a, b) => a.includes('FUNCTION public.old_gimmi_offer') ? -1 : 1);
const names = ['gimi_catalog_v138', 'gimmi_offer_counts_v158', 'hochu_matching_requests_v9', 'gimi_trust_stats_v142', 'gimmi_home_bootstrap_v156'];
if (old.length !== names.length) { console.error('FAIL в откате не нашлись прежние функции: ' + old.length); process.exit(1); }

const sql = String.raw`
begin;
create temp table t_ids (k text primary key, id uuid); create temp table t_diff (who text, f text, what text); create temp table t_n (n int);
grant all on t_ids, t_diff, t_n to anon, authenticated;
do $$
declare b uuid; s uuid; x uuid; z uuid;
begin
  insert into auth.users (email) values ('sr-b@test.local') returning id into b; insert into auth.users (email) values ('sr-s@test.local') returning id into s;
  insert into auth.users (email) values ('sr-x@test.local') returning id into x; insert into auth.users (email) values ('sr-z@test.local') returning id into z;
  insert into public.profiles (id, display_name, city) select u, 'Тест', 'Москва' from unnest(array[b, s, x, z]) u on conflict (id) do nothing;
  insert into t_ids values ('buyer', b), ('seller', s), ('blocked', x), ('banned', z);
  set local session_replication_role = replica;  -- посев без антиспама и уведомлений
  insert into public.requests (id, buyer_id, title, description, category, city, budget, created_at, expires_at, status, is_hidden)
  select gen_random_uuid(), case when g % 97 = 0 then x when g % 50 = 0 then s else b end,
    (array['Диван угловой','Телефон Samsung Galaxy','Ноутбук для учёбы','Шины зимние R16','Ремонт кухни IKEA','Холодильник Bosch','Велосипед горный','Чистка 100% хлопок'])[1 + g % 8] || ' ' || g,
    (array['Срочно, до конца недели','Самовывоз','Нужна доставка_в_срок','Можно б/у'])[1 + g % 4], (array['Диваны и кресла','Телефоны','Ноутбуки','Шины и диски'])[1 + g % 4],
    (array['Москва','Екатеринбург','Пермь'])[1 + g % 3], 1000 + (g * 7919) % 200000, now() - (g / 3) * interval '1 minute', now() + interval '20 days',
    case when g % 41 = 0 then 'closed' else 'open' end, g % 43 = 0
  from generate_series(1, 2300) g;
  insert into public.offers (request_id, seller_id, price, description)
  select r.id, (array[s, x, z])[n], 900, 'Есть' from (select id, row_number() over (order by created_at, id) rn from public.requests where buyer_id in (b, x) and city in ('Москва','Екатеринбург','Пермь') order by created_at desc limit 900) r, generate_series(1, 3) n where (r.rn + n) % 4 < 2;
  insert into public.hochu_suspensions (user_id, reason) values (z, 'тест');
  insert into hochu_workspace_private.blocks (owner_id, other_id) values (s, x);
  insert into public.seller_subscriptions (seller_id, category, city, enabled) values (s, 'Телефоны', '', true), (x, 'Телефоны', '', false);
  set local session_replication_role = origin;
end $$;
analyze public.requests; analyze public.offers;
${old.join('\n')}
create or replace function public.t_same(who text, f jsonb, p int default 0) returns jsonb language plpgsql as $$
declare a jsonb; b jsonb; d text;
begin
  b := public.gimi_catalog_v138(f, p); a := public.old_gimi_catalog_v138(f, p);
  select string_agg(k, ',') into d from jsonb_object_keys(a || b) k
    where (case when k in ('activity', 'cells', 'auctions') then (select jsonb_agg(v order by v::text) from jsonb_array_elements(case jsonb_typeof(a -> k) when 'array' then a -> k else '[]' end) v) else a -> k end)
      is distinct from (case when k in ('activity', 'cells', 'auctions') then (select jsonb_agg(v order by v::text) from jsonb_array_elements(case jsonb_typeof(b -> k) when 'array' then b -> k else '[]' end) v) else b -> k end);
  insert into t_n values (1); if d is not null then insert into t_diff values (who, f::text, d); end if;
  return b;
end $$;
create or replace function public.t_all(who text) returns void language plpgsql as $$
declare f jsonb; b jsonb; l jsonb; h jsonb; x jsonb; seen text[]; p int; t int;
begin
  select jsonb_agg(id) into h from (select id from public.requests where status = 'open' order by created_at desc limit 3) q;
  x := jsonb_build_array((select id from t_ids where k = 'blocked'));
  foreach f in array array['{}','{"sort":"new"}','{"sort":"cheap"}','{"sort":"expensive"}','{"counts":true}','{"terms":["диван"]}','{"terms":["телифон"]}','{"terms":["диавн"]}','{"terms":["диваны"]}','{"terms":["samsung","телефон"]}','{"terms":["r16"]}','{"terms":["16"]}',
    '{"terms":["ноут","бук"]}','{"terms":["ремонт"],"sort":"priority"}','{"terms":["нетничего"]}','{"terms":[],"aliases":["%"]}','{"terms":[],"aliases":["_"]}','{"terms":["бош"],"aliases":["bosch","бош"]}','{"city":"москва","sort":"priority"}','{"categories":["Телефоны"],"sort":"priority"}',
    '{"min":"1000","max":"20000"}','{"smart":["day"]}','{"smart":["big"]}','{"smart":["zero"],"counts":true}','{"comp":1,"counts":true}','{"map":true,"counts":true}','{"band":2}','{"seller":true,"counts":true}','{"buyer_kind":"private"}','{"auction":true}','{"product":{"brands":[],"model":"","details":{}}}']::jsonb[]
    || jsonb_build_object('hidden', h) || jsonb_build_object('hidden', h, 'blocked', x) || jsonb_build_object('blocked', x, 'terms', '["диван"]'::jsonb) loop
    b := public.t_same(who, f); perform public.t_same(who, f, 40); l := b -> 'items' -> -1;
    if l is not null then b := public.t_same(who, f || jsonb_build_object('after', jsonb_build_object('priority', l -> 'priority', 'id', l -> 'id', 'budget', l -> 'budget', 'created_at', l -> 'created_at')), 40); end if;
  end loop;
  -- «По шансу» без условий: подходящих больше двух тысяч. Первые страницы прежние, общее число прежнее, при листании нет повторов.
  b := public.gimi_catalog_v138('{"sort":"priority"}'); f := public.old_gimi_catalog_v138('{"sort":"priority"}'); t := (f ->> 'total')::int;
  if t <= 2000 or b -> 'total' is distinct from f -> 'total' or b -> 'remaining' is distinct from f -> 'remaining' then insert into t_diff values (who, 'priority', 'total ' || t); end if;
  p := 0; seen := '{}';
  loop
    seen := seen || array(select v ->> 'id' from jsonb_array_elements(b -> 'items') v); l := b -> 'items' -> -1; p := p + 40;
    exit when (b ->> 'remaining')::int = 0 or p > 4000;
    b := public.gimi_catalog_v138(jsonb_build_object('sort', 'priority', 'after', jsonb_build_object('priority', l -> 'priority', 'id', l -> 'id', 'budget', l -> 'budget', 'created_at', l -> 'created_at')), p);
  end loop;
  if cardinality(seen) <> t or (select count(distinct v) from unnest(seen) v) <> t then insert into t_diff values (who, 'priority', 'листание ' || cardinality(seen) || ' из ' || t); end if;
  if (select jsonb_agg(c order by c.id) from public.gimmi_offer_counts_v158(array(select id from public.requests limit 3000)) c) is distinct from (select jsonb_agg(c order by c.id) from public.old_gimmi_offer_counts_v158(array(select id from public.requests limit 3000)) c)
    then insert into t_diff values (who, 'число предложений', ''); end if;
  if public.gimi_trust_stats_v142() is distinct from public.old_gimi_trust_stats_v142() then insert into t_diff values (who, 'числа доверия', ''); end if;
  b := public.gimmi_home_bootstrap_v156(); f := public.old_gimmi_home_bootstrap_v156();
  if (b - 'now') is distinct from (f - 'now') then insert into t_diff values (who, 'главная', (select string_agg(k, ',') from jsonb_object_keys(b) k where b -> k is distinct from f -> k)); end if;
end $$;
grant execute on all functions in schema public to anon, authenticated;
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true); select public.t_all('гость'); reset role;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', id)::text, true) from t_ids where k = 'seller';
set local role authenticated; select public.t_all('продавец');
insert into t_diff select 'продавец', 'подбор', '' where (select jsonb_agg(to_jsonb(r)) from public.hochu_matching_requests_v9() r) is distinct from (select jsonb_agg(to_jsonb(r)) from public.old_hochu_matching_requests_v9() r)
  or not exists (select 1 from public.hochu_matching_requests_v9());
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', id)::text, true) from t_ids where k = 'blocked';
set local role authenticated;
insert into t_diff select 'без подписок', 'подбор', '' where exists (select 1 from public.hochu_matching_requests_v9());
-- Предел условий поиска: точный отказ; на границе — ответ.
do $$ declare m text; begin
  begin perform public.gimmi_wish_search(array_fill('аб'::text, array[257]), null); exception when others then m := sqlstate || ' ' || sqlerrm; end;
  if m is distinct from '22023 Слишком много условий поиска' then insert into t_diff values ('предел', 'слова', coalesce(m, 'прошло')); end if; m := null;
  begin perform public.gimmi_wish_search(null, array_fill('аб'::text, array[101])); exception when others then m := sqlstate || ' ' || sqlerrm; end;
  if m is distinct from '22023 Слишком много условий поиска' then insert into t_diff values ('предел', 'марки', coalesce(m, 'прошло')); end if;
  perform public.gimmi_wish_search(array_fill('аб'::text, array[256]), array_fill('аб'::text, array[100]));
  if exists (select 1 from public.gimmi_wish_search('{диван}', null) s join public.requests r on r.id = s where r.is_hidden or r.status <> 'open') or not exists (select 1 from public.gimmi_wish_search('{диван}', null)) then insert into t_diff values ('поиск', 'скрытые', ''); end if;
end $$;
reset role;
-- Готовое число: берётся, пока свежее; устаревшее — считаем сами; на малом каталоге не используется вовсе.
select gimmi_core.home_numbers();
do $$ declare real bigint := (select count(*) from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > now())); begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if public.gimmi_wish_total() <> real then insert into t_diff values ('число', 'свежее', public.gimmi_wish_total()::text); end if;
  update gimmi_core.control_cache set data = data || '{"wishes": 9999}' where key = 'home_numbers';
  if public.gimmi_wish_total() <> 9999 then insert into t_diff values ('число', 'готовое не взято', public.gimmi_wish_total()::text); end if;
  update gimmi_core.control_cache set computed_at = now() - interval '11 minutes' where key = 'home_numbers';
  if public.gimmi_wish_total() <> real then insert into t_diff values ('число', 'взято старое', public.gimmi_wish_total()::text); end if;
  if not exists (select 1 from gimmi_ops_v151.tasks where name = 'gimmi-home-numbers' and enabled and fn = 'gimmi_core.home_numbers()') then insert into t_diff values ('число', 'нет задачи', ''); end if;
end $$;
-- Индекс поиска подходит под запрос (на такой малой базе планировщик взял бы другой — убираем его внутри отменяемой транзакции).
do $$ declare l text; p text := ''; begin
  drop index public.absence_open_created; drop index public.reoffer_wish_lookup; set local enable_seqscan = off;
  for l in explain select 1 from public.requests r where r.status = 'open' and not r.is_hidden and r.expired_at is null and (' ' || r.search_words || ' ') like '%холодильник%' loop p := p || l; end loop;
  if p not like '%requests_search_trgm%' then insert into t_diff values ('индекс', 'не используется', p); end if;
end $$;
\pset format unaligned
\t on
select 'DIFF ' || who || ' | ' || f || ' | ' || coalesce(what, '') from t_diff; select 'SAME ' || count(*) from t_n;
rollback;
`;
const out = execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, encoding: 'utf8', env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_full' }, maxBuffer: 1e8, stdio: ['pipe', 'pipe', 'inherit'] });
// Индекс поиска не мешает писать: человек создаёт и правит своё желание под своей ролью.
const who = execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { encoding: 'utf8', env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'pw_main' }, input: `begin;
create temp table me as select gen_random_uuid() as id; grant all on me to authenticated;
set local session_replication_role = replica; insert into auth.users (id, email, email_confirmed_at, created_at) select id, id || '@test.local', now(), now() - interval '9 days' from me; insert into public.profiles (id, display_name, city) select id, 'Тест', 'Пермь' from me on conflict do nothing; set local session_replication_role = origin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', id)::text, true) as x from me \\gset
set local role authenticated;
insert into public.requests (buyer_id, title, description, category, city, budget) select id, 'Ищу самовар', 'Угольный, на пять литров', 'Другое', 'Пермь', 5000 from me;
update public.requests set title = 'Ищу тульский самовар' where buyer_id = (select id from me);
select count(*) from public.requests where title = 'Ищу тульский самовар' and buyer_id = (select id from me); rollback;` }).trim();
if (who !== '1') { console.error('FAIL желание под своей ролью не записалось: ' + who); process.exit(1); }
console.log('ok   человек создаёт и правит желание при индексе поиска');
const diff = out.split('\n').filter(l => l.startsWith('DIFF')), same = Number(/^SAME (\d+)/m.exec(out)?.[1]);
diff.forEach(l => console.log('FAIL  ' + l));
if (diff.length || !(same > 180)) { console.log(`Итог: расхождений ${diff.length}, сравнений ${same}`); process.exit(1); }
console.log(`  ok  каталог, главная, числа и подбор: ${same} сравнений с прежними функциями, расхождений нет`);
console.log('ALL SCALE READS TESTS PASSED');
