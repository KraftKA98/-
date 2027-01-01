// MIG-004, MIG-005, MIG-010, MIG-011, MIG-003: сверка при открытом входе, довоз учётных записей, две части сверки, запасной
// способ снять режим работ, очистка подписок на уведомления. Две локальные базы, только синтетика.
//   STAND_DB=<стенд> node supabase/tests/move_split_v164_dbtest.mjs
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkUser, q, run as as } from './roles_v116_lib.mjs';

process.chdir(new URL('../../', import.meta.url).pathname);
const DB = process.env.STAND_DB || 'gimi_ci', GOAL = DB + '_goal';
if (!/^[a-z][a-z0-9_]*$/.test(DB) || !['127.0.0.1', 'localhost', '::1'].includes(process.env.PGHOST || '127.0.0.1')) throw Error('Только локальный стенд');
const env = { PGPORT: '54329', PGUSER: 'postgres', ...process.env, PGHOST: '127.0.0.1' };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + String(detail).slice(-1200)); } };
const sh = (file, args, extra = {}) => { const r = spawnSync(file, args, { env: { ...env, ...extra }, encoding: 'utf8', maxBuffer: 1 << 27 }); return { code: r.status, out: r.stdout + r.stderr }; };
const sql = (db, text) => { const r = spawnSync('psql', ['-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', db], { env, input: text, encoding: 'utf8' }); if (r.status) throw Error(r.stderr); return r.stdout.trim(); };
if (sql(DB, "select to_regprocedure('public.stand_select_offer(uuid,numeric,text)') is not null") !== 't') throw Error('Требуется синтетический стенд');

const dir = mkdtempSync(join(tmpdir(), 'gimmi-split-')), A = mkUser('first'), B = mkUser('second');
try {
  const wish = title => as(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(A)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',45000) returning id`);
  wish('Ищу угловой диван');
  sql(DB, `update auth.users set encrypted_password = 'hash-before' where id in (${q(A)},${q(B)});
    insert into auth.identities (id,user_id,provider,provider_id,identity_data) values (gen_random_uuid(),${q(A)},'email',${q(A)},'{"email":"a"}'),(gen_random_uuid(),${q(B)},'email',${q(B)},'{"email":"b"}');
    insert into gimi_private.push_subscriptions_v67 (user_id,endpoint,p256dh,auth) values (${q(A)},'https://push.example.test/old',repeat('p',87),repeat('a',22));
    insert into auth.sessions (id,user_id,created_at) values (gen_random_uuid(),${q(A)},now()),(gen_random_uuid(),${q(B)},now());
    update gimmi_maintenance.state set enabled = true, until_at = now() + interval '1 hour';`);
  // Цель: точная копия базы вместе с настройками ролей.
  sql('postgres', `drop database if exists ${GOAL}; create database ${GOAL} template ${DB}`);
  sql(GOAL, sh('scripts/role-settings-v164.sh', ['sql', DB]).out);
  const src = join(dir, 'src'), dst = join(dir, 'dst'); mkdirSync(src); mkdirSync(dst); writeFileSync(join(src, 'f'), 'x'); copyFileSync(join(src, 'f'), join(dst, 'f'));
  const compare = extra => sh('scripts/move-compare-v164.sh', [DB, GOAL, src, dst], extra), accounts = mode => sh('scripts/move-accounts-v164.sh', mode === 'sum' ? [mode, DB] : [mode, DB, GOAL]);

  // MIG-011: люди продолжают входить, сеансы обновляются — строгая сверка это не считает расхождением.
  sql(DB, `insert into auth.sessions (id,user_id,created_at) values (gen_random_uuid(),${q(B)},now()); update auth.sessions set refreshed_at = now();
    update auth.users set last_sign_in_at = now(), updated_at = now(), recovery_token = 'x' where id = ${q(B)};
    insert into auth.mfa_factors (id,user_id,factor_type,status,secret) values (gen_random_uuid(),${q(A)},'totp','unverified','draft');`);
  let r = compare();
  check('двое вошедших и новый вход во время работ — сверка проходит', r.code === 0 && /Часть 1 .*отличий 0/.test(r.out) && /Сверка пройдена/.test(r.out), r.out);
  const before = accounts('sum').out;
  check('контрольная сумма учётных записей та же', /учётных записей \d+, контрольная сумма [0-9a-f]{64}/.test(before) && accounts('diff').code === 0, before);

  // MIG-004: пароль и вход с кодом изменены уже после снимка.
  sql(DB, `update auth.users set encrypted_password = 'hash-after' where id = ${q(A)};
    update auth.mfa_factors set status = 'verified', secret = 'real' where user_id = ${q(A)};`);
  check('сумма заметила новый пароль', accounts('sum').out !== before);
  r = compare(); check('строгая сверка — отказ, названа таблица входа', r.code === 1 && /rows\|auth\.users/.test(r.out) && !/hash-after/.test(r.out), r.out);
  r = accounts('diff'); check('найдена одна разошедшаяся запись, пароля в выводе нет', r.code === 1 && /записи: 1 — /.test(r.out) && r.out.includes(A) && !/hash/.test(r.out), r.out);
  r = accounts('carry'); check('запись довезена, режим работ этому не мешает', r.code === 0 && /довезены/.test(r.out) && !/hash/.test(r.out), r.out);
  check('на цели новый пароль и устройство с кодом, второй человек не тронут', sql(GOAL, `select string_agg(encrypted_password || ':' || (select count(*) from auth.mfa_factors f where f.user_id = u.id and status = 'verified'), ',' order by id = ${q(A)} desc) from auth.users u where id in (${q(A)},${q(B)})`) === 'hash-after:1,hash-before:0');
  r = compare(); check('после довоза сверка снова проходит', r.code === 0, r.out);
  sql(DB, `delete from auth.mfa_factors where user_id = ${q(A)}`);
  check('снятая защита тоже довозится', accounts('carry').code === 0 && sql(GOAL, `select count(*) from auth.mfa_factors where user_id = ${q(A)} and status = 'verified'`) === '0');
  sql(DB, `set session_replication_role = replica; insert into auth.users (id,email) values ('00000000-0000-4000-8000-0000000000aa','late@example.test')`);
  r = accounts('carry'); check('новый человек в окне — остановка, а не тихий перенос', r.code === 3 && /только в одной из баз/.test(r.out) && sql(GOAL, "select count(*) from auth.users where email = 'late@example.test'") === '0', r.out);
  sql(DB, `set session_replication_role = replica; delete from auth.users where email = 'late@example.test'`);

  // MIG-005: служебное окружение — по подписанному списку, своё — без отличий.
  sql(GOAL, `create table auth.platform_extra(id int); create function auth.platform_touch() returns trigger language plpgsql as 'begin return new; end'; create trigger platform_touch before update on auth.users for each row execute function auth.platform_touch();`);
  const draft = join(dir, 'expected.txt');
  r = compare({ MOVE_EXPECTED_DRAFT: draft });
  check('чужая таблица площадки — часть 2, без списка отказ', r.code === 1 && /Часть 1 .*отличий 0/.test(r.out) && /auth\.platform_extra/.test(r.out) && existsSync(draft), r.out);
  r = compare({ MOVE_EXPECTED: draft }); check('неподписанный список не принимается', r.code === 2 && /не подписан/.test(r.out), r.out);
  writeFileSync(draft, readFileSync(draft, 'utf8').replace('# Подписал: ', '# Подписал: Проверяющий Стенда, 2027-01-02'));
  r = compare({ MOVE_EXPECTED: draft }); check('с подписанным списком сверка проходит', r.code === 0 && /вне списка 0/.test(r.out), r.out);
  sql(GOAL, 'alter table auth.platform_extra add column surprise text');
  r = compare({ MOVE_EXPECTED: draft }); check('новое отличие площадки — снова отказ', r.code === 1 && /platform_extra/.test(r.out), r.out);
  sql(GOAL, 'alter table auth.platform_extra drop column surprise');
  const policy = sql(GOAL, "select policyname from pg_policies where schemaname = 'public' and tablename = 'messages' limit 1");
  sql(GOAL, `alter policy "${policy}" on public.messages rename to gimmi_move_renamed`);
  const hidden = join(dir, 'hidden.txt'); compare({ MOVE_EXPECTED_DRAFT: hidden });
  r = compare({ MOVE_EXPECTED: draft });
  check('отличие в правах ГИММИ списком не закрыть', r.code === 1 && /policy\|public\.messages\.gimmi_move_renamed/.test(r.out) && !/gimmi_move_renamed/.test(readFileSync(hidden, 'utf8')), r.out);
  sql(GOAL, `alter policy gimmi_move_renamed on public.messages rename to "${policy}"`);

  // MIG-003: подписки старого адреса — только на новой базе.
  const push = (db, extra) => sh('scripts/move-push-reset-v164.sh', [DB, db], extra), subs = db => sql(db, 'select count(*) from gimi_private.push_subscriptions_v67');
  r = push(GOAL); check('адрес сайта на цели ещё старый — подписки не трогаем', r.code === 2 && /адрес сайта/.test(r.out) && subs(GOAL) === '1', r.out);
  sql(GOAL, "update gimmi_runtime.addresses set site_url = 'https://example.invalid/'");
  r = push(DB); check('на источнике — отказ', r.code === 2 && /одна и та же/.test(r.out) && subs(DB) === '1', r.out);
  r = push(GOAL); check('на цели подписок нет, на источнике они целы', r.code === 0 && subs(GOAL) === '0' && subs(DB) === '1', r.out);

  // MIG-010: снять режим работ без сайта — двумя подписями.
  const open = sql(DB, 'select enabled from gimmi_maintenance.state');
  const unlock = (...args) => sh('scripts/move-unlock-v164.sh', [GOAL, ...args]);
  const on = () => sql(GOAL, 'select enabled from gimmi_maintenance.state');
  r = unlock('Иван Петров', 'иван  петров'); check('две одинаковые подписи — отказ', r.code === 2 && on() === 't', r.out);
  r = unlock('Иван Петров', 'Анна Сидорова'); check('без владельца в базе — отказ', r.code === 2 && /нет владельца/.test(r.out) && on() === 't', r.out);
  sql(GOAL, `set session_replication_role = replica; insert into public.hochu_owners (user_id) values (${q(A)})`);
  r = unlock('Иван Петров', 'Анна Сидорова');
  check('две разные подписи — запись открыта, строка для журнала есть', r.code === 0 && on() === 'f' && /подписи: Иван Петров, Анна Сидорова/.test(r.out), r.out);
  check('на источнике режим не менялся', open === 't' && sql(DB, 'select enabled from gimmi_maintenance.state') === 't');
} finally {
  rmSync(dir, { recursive: true, force: true });
  sh('psql', ['-Xq', '-d', 'postgres', '-c', `drop database if exists ${GOAL}`]);
}
console.log(`\nmove_split_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exitCode = 1;
