// ГИММИ v148: проверка базы «Похожее в магазинах» на ЛОКАЛЬНОМ чистом Postgres (на рабочей базе не запускать).
//   PGHOST=/var/tmp/pg148 PGPORT=5499 PGUSER=postgres node supabase/tests/shops_v148_db.mjs
// Создаёт базу gimi_shops_test, ставит заглушки (shops_v148_stubs.sql), миграцию v148, загружает тестовый фид через те же
// функции, что задача импорта, и проверяет подбор, маркировку, показ только автору, переход, «Не показывать», права, откат.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createParser } from '../../scripts/yml-v148.mjs';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..');
if (!process.env.PGHOST) { console.log('skip: задайте PGHOST/PGPORT/PGUSER локального Postgres'); process.exit(0); }
const psql = (db, sql) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', sql], { encoding: 'utf8' });
const file = (db, f) => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
psql('postgres', 'drop database if exists gimi_shops_test'); psql('postgres', 'create database gimi_shops_test');
const DB = 'gimi_shops_test';
file(DB, join(here, 'shops_v148_stubs.sql'));
file(DB, join(root, 'supabase/migrations/20270106120000_gimmi_shops_v148.sql'));
file(DB, join(root, 'supabase/migrations/20270106120500_gimmi_shops_cats_v148.sql'));
const cats = [], offers = []; const p = createParser({ onCategory: c => cats.push(c), onOffer: o => offers.push(o) });
p.push(readFileSync(join(here, 'fixtures/shops-v148/test-feed.xml'))); p.end();
const J = v => "'" + JSON.stringify(v).replace(/'/g, "''") + "'::jsonb";
const OWNER = '11111111-1111-4111-8111-111111111111', ADMIN = '22222222-2222-4222-8222-222222222222', BUYER = '33333333-3333-4333-8333-333333333333', OTHER = '44444444-4444-4444-8444-444444444444';
const as = (who, role = 'authenticated') => `select set_config('request.jwt.claims', '${JSON.stringify(who ? { sub: who, role } : { role })}', false);`;
const svc = as(null, 'service_role');
const q = sql => psql(DB, sql).trim();
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('НЕ ПРОЙДЕНО: ' + name + (extra ? ' — ' + extra : '')); } };
const denied = sql => { try { q(sql); return false; } catch (e) { return /Нет доступа|Недоступно|permission denied|владелец/i.test(String(e.stderr || e.message)); } };
q(`insert into public.owners values ('${OWNER}'); insert into public.admins values ('${ADMIN}');`);
const imp = list => q(`${svc} do $$ declare r bigint; begin r := (public.gimi_shops_begin_v148((select id from gimi_v148_private.feeds limit 1))->>'run')::bigint;
  perform public.gimi_shops_cats_v148((select id from gimi_v148_private.feeds limit 1), ${J(cats)});
  perform public.gimi_shops_upsert_v148((select id from gimi_v148_private.feeds limit 1), r, ${J(list)});
  perform public.gimi_shops_finish_v148((select id from gimi_v148_private.feeds limit 1), r, true, 'тест'); end $$;`);

/* Фид без маркировки, импорт */
ok('админ (не владелец) не может добавить фид', denied(`${as(ADMIN)} select public.gimi_shops_admin_v148('feed_save', '{"url":"https://shop.example.com/feed.xml","shop":"Тест"}')`));
const feed = JSON.parse(q(`${as(OWNER)} select public.gimi_shops_admin_v148('feed_save', '{"url":"https://shop.example.com/feed.xml","shop":"Тестовый магазин"}')`).split('\n').pop()).id;
ok('владелец добавил фид', /^[0-9a-f-]{36}$/.test(feed));
ok('пользователь не может вызвать импорт', denied(`${as(BUYER)} select public.gimi_shops_begin_v148('${feed}')`));
imp(offers);
ok('категории с тем же названием сопоставились сами', q(`select string_agg(cat_id || '=' || coalesce(gimi_category, '-'), ',' order by cat_id) from gimi_v148_private.feed_cats`) === '1=Электроника,10=-,11=Телефоны и аксессуары,20=-,30=-', q(`select string_agg(cat_id || '=' || coalesce(gimi_category, '-'), ',' order by cat_id) from gimi_v148_private.feed_cats`));
ok('подкатегория «Смартфоны» унаследовала «Электронику»; из несопоставленных («Алкогольные напитки», «Мебель для кафе») товары не сохраняются', q(`select string_agg(offer_key, ',' order by offer_key) from gimi_v148_private.items`) === 'p1,p12,p2,p3,p4,p5', q(`select string_agg(offer_key, ',' order by offer_key) from gimi_v148_private.items`));
q(`${as(OWNER)} select public.gimi_shops_admin_v148('map', '{"feed":"${feed}","cat":"20","gimi":"Электроника"}');`);
ok('нельзя сопоставить с несуществующей категорией сайта', denied(`${as(OWNER)} select public.gimi_shops_admin_v148('map', '{"feed":"${feed}","cat":"30","gimi":"Нет такой"}')`) || /Нет такой/.test((() => { try { q(`${as(OWNER)} select public.gimi_shops_admin_v148('map', '{"feed":"${feed}","cat":"30","gimi":"Нет такой"}')`); return ''; } catch (e) { return String(e.stderr); } })()));
imp(offers);
ok('после сопоставления в админке товары категории появились со следующим импортом', q(`select string_agg(offer_key, ',' order by offer_key) from gimi_v148_private.items`) === 'p1,p12,p2,p3,p4,p5,p9');

/* Желания: старше суток без откликов; моложе суток; с откликом */
q(`insert into public.requests(id, buyer_id, title, category, budget, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '${BUYER}', 'Куплю iPhone 13', 'Телефоны и аксессуары', 30000, now() - interval '25 hours'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '${BUYER}', 'Куплю iPhone 13', 'Телефоны и аксессуары', 30000, now() - interval '2 hours'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '${BUYER}', 'Нужен iPhone 13', 'Телефоны и аксессуары', 30000, now() - interval '30 hours');
  insert into public.offers(request_id, seller_id, price) values ('aaaaaaaa-0000-4000-8000-000000000003', '${OTHER}', 29000);`);
const W1 = 'aaaaaaaa-0000-4000-8000-000000000001';
ok('выключатель по умолчанию выключен: подбор не идёт', q(`select gimi_v148_private.match(300); select count(*) from gimi_v148_private.picks`).split('\n').pop() === '0');
q(`${as(OWNER)} select public.gimi_shops_admin_v148('save', '{"enabled":true}')`);
q(`select gimi_v148_private.match(300)`);
ok('фид без рекламодателя и erid не участвует в подборе', q(`select count(*) from gimi_v148_private.picks`) === '0');
ok('в админке фид отмечен «Нужна маркировка»', JSON.parse(q(`${as(ADMIN)} select public.gimi_shops_admin_v148('settings', '{}')`).split('\n').pop()).feeds[0].needs_marking === true);
q(`${as(OWNER)} select public.gimi_shops_admin_v148('feed_save', '{"id":"${feed}","url":"https://shop.example.com/feed.xml","shop":"Тестовый магазин","advertiser":"ООО «Тест», ИНН 7700000000","erid":"2VtzqvTEST","subid_param":"subid"}')`);
q(`delete from gimi_v148_private.state; select gimi_v148_private.match(300)`);
const picks = q(`select string_agg(i.offer_key, ',' order by p.rank) from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id where p.request_id = '${W1}'`);
ok('подбор для желания старше суток: iPhone 13 первыми, затем iPhone 12', /^(p1|p2|p4|p5)(,(p1|p2|p4|p5)){3},p3$/.test(picks), picks);
ok('дороже бюджета +15% (iPhone 15 Pro за 89 990) — не подобран', !picks.includes('p12'));
ok('запрещённое (водка) не подобрано, хотя категория совпала', !picks.includes('p9'));
ok('желание моложе суток и желание с откликом — без подбора', q(`select count(*) from gimi_v148_private.picks where request_id <> '${W1}'`) === '0');

/* Показ */
const view = JSON.parse(q(`${as(BUYER)} select public.gimi_shops_for_v148('${W1}', true)`).split('\n').pop());
ok('автор видит 5 карточек с рекламодателем и erid', view.show === true && view.items.length === 5 && view.items.every(i => i.erid === '2VtzqvTEST' && i.advertiser.startsWith('ООО')));
ok('в карточке нет ссылки на магазин (только номер товара)', view.items.every(i => !('url' in i)));
ok('другой пользователь не видит блок', JSON.parse(q(`${as(OTHER)} select public.gimi_shops_for_v148('${W1}', true)`).split('\n').pop()).show === false);
ok('гостю функция недоступна', denied(`set role anon; select public.gimi_shops_for_v148('${W1}', false)`));
ok('показ записан в статистику (по магазину и категории)', q(`select sum(n) from gimi_v148_private.views`) === '2');

/* Переход */
const p1 = q(`select id from gimi_v148_private.items where offer_key = 'p1'`), p12 = q(`select id from gimi_v148_private.items where offer_key = 'p12'`);
const click = JSON.parse(q(`${svc} select public.gimi_shops_click_v148(${p1}, '${W1}')`).split('\n').pop());
ok('переход: адрес товара из фида, параметр subid', click.ok && click.url === 'https://shop.example.com/p1?utm=feed' && click.param === 'subid');
ok('переход на товар, который не подбирали к этому желанию, — отказ', JSON.parse(q(`${svc} select public.gimi_shops_click_v148(${p12}, '${W1}')`).split('\n').pop()).ok === false);
ok('переход с чужим желанием — отказ', JSON.parse(q(`${svc} select public.gimi_shops_click_v148(${p1}, 'aaaaaaaa-0000-4000-8000-000000000002')`).split('\n').pop()).ok === false);
ok('переход записан без данных пользователя', q(`select count(*) || ':' || string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'gimi_v148_private' and table_name = 'clicks'`) === '6:id,created_at,item_id,request_id,feed_id,category' && q(`select count(*) from gimi_v148_private.clicks`) === '1');
ok('пользователь не может вызвать переход в обход функции', denied(`${as(BUYER)} select public.gimi_shops_click_v148(${p1}, '${W1}')`));
const stats = JSON.parse(q(`${as(ADMIN)} select public.gimi_shops_admin_v148('stats', '{"days":7}')`).split('\n').pop());
ok('статистика в админке: показы и переходы по магазину и категории', stats.shops[0].views === 2 && stats.shops[0].clicks === 1 && stats.categories.some(c => c.clicks === 1));

/* Снятие маркировки на лету, «Не показывать» */
q(`update gimi_v148_private.feeds set erid = ''`);
ok('erid удалили — блок сразу не показывается', JSON.parse(q(`${as(BUYER)} select public.gimi_shops_for_v148('${W1}', false)`).split('\n').pop()).show === false);
q(`update gimi_v148_private.feeds set erid = '2VtzqvTEST'`);
ok('чужой не может скрыть блок', JSON.parse(q(`${as(OTHER)} select public.gimi_shops_hide_v148('${W1}')`).split('\n').pop()).ok === false);
q(`${as(BUYER)} select public.gimi_shops_hide_v148('${W1}')`);
ok('«Не показывать» запоминается для желания', JSON.parse(q(`${as(BUYER)} select public.gimi_shops_for_v148('${W1}', false)`).split('\n').pop()).dismissed === true);
q(`update gimi_v148_private.state set matched_at = now() - interval '2 days'; select gimi_v148_private.match(300)`);
ok('после «Не показывать» повторный подбор не идёт', q(`select count(*) from gimi_v148_private.picks where request_id = '${W1}'`) === '0');

/* Свежий фид без части товаров: устаревшие удаляются */
imp(offers.filter(o => o.id === 'p1'));
ok('товары, которых нет в свежем фиде, удалены', q(`select string_agg(offer_key, ',') from gimi_v148_private.items`) === 'p1');

/* Права и откат */
ok('таблицы закрыты для пользователей', denied(`set role authenticated; select count(*) from gimi_v148_private.items`) && denied(`set role authenticated; select count(*) from gimi_v148_private.feeds`));
ok('обычный пользователь не открывает админку', denied(`${as(BUYER)} select public.gimi_shops_admin_v148('settings', '{}')`));
file(DB, join(root, 'supabase/rollback/20270106120000_gimmi_shops_v148.sql'));
ok('откат удаляет всё, включая задачу подбора', q(`select count(*) from pg_namespace where nspname = 'gimi_v148_private'`) === '0' && q(`select count(*) from cron.job`) === '0');
psql('postgres', 'drop database gimi_shops_test');
console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
