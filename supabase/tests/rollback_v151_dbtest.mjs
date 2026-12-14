// ГИММИ 151: полный цикл «миграции → откат всех миграций 151 в обратном порядке → повторное применение».
// Проверяет, что откат проходит без ошибок, удаляет объекты 151 из общих схем, НЕ удаляет данные пользователей
// (желания, предложения и данные разделов 151 остаются — последние в архивных схемах), и что миграции применяются снова.
// Запуск: STAND_DB=gimi_rb node supabase/tests/rollback_v151_dbtest.mjs   (стенд строит make-stand.sh)
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DB = process.env.STAND_DB || 'gimi_rb';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres' };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' — ' + String(detail).slice(0, 600))); };
const sql = q => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', q], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const file = f => { try { execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-f', f], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return ''; } catch (e) { return String(e.stderr || e).split('\n').filter(l => /ERROR/.test(l)).join(' ') || String(e); } };

execFileSync(join(root, 'supabase/tests/ci/make-stand.sh'), [DB], { env, cwd: root, stdio: 'ignore' });

const migrations = readdirSync(join(root, 'supabase/migrations')).filter(f => /^202701071\d{5}_.*_v151\.sql$/.test(f)).sort();
const rollbacks = migrations.map(f => f.replace(/\.sql$/, '_rollback.sql')).reverse();
check('найдено 10 миграций 151 и откат к каждой', migrations.length === 10 && rollbacks.every(f => readdirSync(join(root, 'supabase/rollback')).includes(f)), migrations.join(', '));

// Данные пользователя: желание, предложение и запись раздела 151 (воронка желания).
const buyer = sql(`insert into auth.users (email) values ('rb-buyer@stand.local') returning id`);
const seller = sql(`insert into auth.users (email) values ('rb-seller@stand.local') returning id`);
const req = sql(`set session_replication_role = replica; insert into public.requests (buyer_id, title, category, city, budget) values ('${buyer}', 'Ищу велосипед', 'Спорт и отдых', 'Екатеринбург', 15000) returning id`).split('\n').pop();
sql(`set session_replication_role = replica; insert into public.offers (request_id, seller_id, price, description) values ('${req}', '${seller}', 14000, 'Новый')`);
sql(`insert into gimmi_v151_insight.events (request_id, user_id, kind) values ('${req}', '${seller}', 'open')`);
const before = sql(`select (select count(*) from public.requests) || '/' || (select count(*) from public.offers)`);

// Откат в обратном порядке.
const errors = rollbacks.map(f => [f, file(join(root, 'supabase/rollback', f))]).filter(([, e]) => e);
check('все откаты 151 выполнены без ошибок (обратный порядок)', errors.length === 0, JSON.stringify(errors));
check('желания и предложения не удалены', sql(`select (select count(*) from public.requests) || '/' || (select count(*) from public.offers)`) === before);
const leftFns = sql(`select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'gimmi\\_%v151'`);
check('функции gimmi_*_v151 в public удалены', leftFns === '', leftFns);
const leftTriggers = sql(`select string_agg(tgname || ' on ' || tgrelid::regclass, ', ') from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not tgisinternal and n.nspname not like 'gimmi%' and tgname ~ 'v151'`);
check('триггеры 151 на общих таблицах удалены', leftTriggers === '', leftTriggers);
const leftPolicies = sql(`select string_agg(policyname || ' on ' || schemaname || '.' || tablename, ', ') from pg_policies where schemaname not like 'gimmi%' and policyname ~ 'v151'`);
check('политики 151 на общих таблицах удалены', leftPolicies === '', leftPolicies);
const live = sql(`select string_agg(nspname, ', ') from pg_namespace where nspname ~ '^(gimmi_v151_[a-z]+|gimmi_ops_v151)$'`);
check('рабочих схем 151 не осталось', live === '', live);
const archive = sql(`select nspname from pg_namespace where nspname like 'gimmi_v151_insight_archive_%' limit 1`);
check('данные раздела сохранены в архивной схеме', !!archive && sql(`select count(*) from ${archive}.events where request_id = '${req}'`) === '1', archive);
check('архивная схема закрыта для клиентов', sql(`select has_schema_privilege('authenticated', '${archive}', 'usage')::text || has_schema_privilege('anon', '${archive}', 'usage')::text`) === 'falsefalse');

// Повторное применение.
const again = migrations.map(f => [f, file(join(root, 'supabase/migrations', f))]).filter(([, e]) => e);
check('миграции 151 применяются снова после отката', again.length === 0, JSON.stringify(again));
check('после повторного применения разделы работают (новая пустая схема)', sql(`select count(*) from gimmi_v151_insight.events`) === '0' && sql(`select count(*) from pg_proc where proname = 'gimmi_wish_insight_v151'`) === '1');

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
