// ГИММИ 156: цикл «миграции 156 → откат в обратном порядке → повторное применение».
// Функция главной gimmi_home_bootstrap_v156 — из другой миграции 156 (AUD-013, своя проверка отката), здесь не считается.
// Проверяет: откаты проходят без ошибок, функции gimmi_*_v156 и политика хранилища удалены, задача диспетчера снята,
// данные пользователей не удалены (желания остаются, данные 156 — в архивной схеме), миграции применяются снова.
// Запуск: STAND_DB=gimi_rb156 node supabase/tests/rollback_v156_dbtest.mjs   (стенд строит make-stand.sh)
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DB = process.env.STAND_DB || 'gimi_rb156';
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres' };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' — ' + String(detail).slice(0, 600))); };
const sql = q => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', q], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const file = f => { try { execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-f', f], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return ''; } catch (e) { return String(e.stderr || e).split('\n').filter(l => /ERROR/.test(l)).join(' ') || String(e); } };

execFileSync(join(root, 'supabase/tests/ci/make-stand.sh'), [DB], { env, cwd: root, stdio: 'ignore' });

const migrations = readdirSync(join(root, 'supabase/migrations')).filter(f => /^2027011011\d{4}_.*_v156\.sql$/.test(f)).sort();
const rollbacks = migrations.map(f => f.replace(/\.sql$/, '_rollback.sql')).reverse();
check('найдены 3 миграции 156 и откат к каждой', migrations.length === 3 && rollbacks.every(f => readdirSync(join(root, 'supabase/rollback')).includes(f)), migrations.join(', '));

const buyer = sql(`insert into auth.users (email) values ('rb156@stand.local') returning id`);
const req = sql(`set session_replication_role = replica; insert into public.requests (buyer_id, title, category, city, budget) values ('${buyer}', 'Ищу самокат', 'Спорт и отдых', 'Екатеринбург', 9000) returning id`).split('\n').pop();
sql(`insert into gimmi_v156_private.nudges (request_id, buyer_id, nudged_at) values ('${req}', '${buyer}', now())`);
sql(`insert into gimmi_v156_private.user_sources (user_id, source) values ('${buyer}', 'yandex')`);
const before = sql(`select count(*) from public.requests`);

const errors = rollbacks.map(f => [f, file(join(root, 'supabase/rollback', f))]).filter(([, e]) => e);
check('все откаты 156 выполнены без ошибок (обратный порядок)', errors.length === 0, JSON.stringify(errors));
check('желания не удалены', sql(`select count(*) from public.requests`) === before);
const leftFns = sql(`select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'gimmi\\_%v156' and p.proname <> 'gimmi_home_bootstrap_v156'`);
check('функции gimmi_*_v156 в public удалены', leftFns === '', leftFns);
check('политика хранилища 156 удалена', sql(`select count(*) from pg_policies where policyname ~ 'v156'`) === '0');
check('задача диспетчера 156 снята', sql(`select count(*) from gimmi_ops_v151.tasks where name ~ 'v156'`) === '0');
check('схема gimmi_v156_private ушла в архив', sql(`select count(*) from pg_namespace where nspname = 'gimmi_v156_private'`) === '0');
const archive = sql(`select nspname from pg_namespace where nspname like 'gimmi_v156_private_archive_%' order by nspname desc limit 1`);
check('данные 156 сохранены в архивной схеме', !!archive && sql(`select count(*) from "${archive}".nudges`) === '1' && sql(`select count(*) from "${archive}".user_sources`) === '1', archive);
check('архив закрыт от клиентов', sql(`select has_schema_privilege('authenticated', '${archive}', 'usage')::text || has_schema_privilege('anon', '${archive}', 'usage')::text`) === 'falsefalse');

const again = migrations.map(f => [f, file(join(root, 'supabase/migrations', f))]).filter(([, e]) => e);
check('миграции 156 применяются повторно', again.length === 0, JSON.stringify(again));
check('после повторного применения функции на месте', sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'gimmi\\_%v156' and p.proname <> 'gimmi_home_bootstrap_v156'`) === '13');
check('переключатели снова заведены', sql(`select count(*) from gimmi_v156_private.flags`) === '7');
// Повторное применение без отката — без ошибок (идемпотентность).
const twice = migrations.map(f => [f, file(join(root, 'supabase/migrations', f))]).filter(([, e]) => e);
check('повторное применение поверх применённых — без ошибок', twice.length === 0, JSON.stringify(twice));

console.log(`\nИтого: ${passed} ok, ${failed} ошибок`);
process.exitCode = failed ? 1 : 0;
