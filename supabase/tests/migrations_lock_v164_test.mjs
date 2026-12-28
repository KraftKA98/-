// Новый аудит, п. 724: миграция без предела ожидания не проходит CI. Проверяем и разбор, и сам запуск на пробной папке.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check } from '../../scripts/ci/migrations-lock-v164.mjs';
const ROOT = new URL('../../', import.meta.url).pathname, SCRIPT = ROOT + 'scripts/ci/migrations-lock-v164.mjs', LIMIT = "set local lock_timeout = '2s';\n";

for (const sql of [
  'alter table public.deals add column x int;', 'ALTER TABLE IF EXISTS ONLY "public"."deals" ADD x int;',
  'create index if not exists a_idx on public.notifications (user_id);', 'create unique index on public.deals (id);',
  'drop table if exists public.old;', 'drop index public.a_idx;', 'drop policy if exists p on public.deals;', 'create policy p on public.deals for select using (true);',
  'create trigger t after insert on public.deals for each row execute function f();', 'truncate public.deals;',
  "do $$ begin alter table public.deals add x int; end $$;", "do $$ begin execute 'alter table public.deals add x int'; end $$;",
]) {
  assert.match(check(sql), /без предела ожидания/, 'пропущено: ' + sql);
  assert.equal(check(LIMIT + sql), '', 'не принято с пределом: ' + sql);
  assert.match(check(sql + '\n' + LIMIT), /без предела/, 'предел после команды не защищает: ' + sql);
}
const alter = 'alter table public.deals add x int;';
for (const no of ["set local lock_timeout = '0';", "set local lock_timeout = '60s';", "-- set local lock_timeout = '2s';", "set local statement_timeout = '2s';"]) assert.match(check(no + '\n' + alter), /без предела/, no);
for (const yes of ['set local lock_timeout to 2000;', "SET LOCAL lock_timeout='1500ms';", "begin;\nset local lock_timeout = '2s';"]) assert.equal(check(yes + '\n' + alter), '', yes);
/* Не мешаем тому, что никого не ждёт: функции, свои новые таблицы, комментарии. */
for (const sql of [
  "create or replace function public.f() returns void language plpgsql as $$ begin alter table public.deals add x int; end $$;",
  'create table public.fresh (id int);\nalter table public.fresh enable row level security;\ncreate index on fresh (id);\ncreate policy p on public.fresh for select using (true);',
  'create schema gimmi_x;\nalter table gimmi_x.a add b int;', '-- alter table public.deals\n/* drop table x; */ select 1;', "insert into public.t values ('на столе');",
]) assert.equal(check(sql), '', 'лишняя тревога: ' + sql);
assert.match(check(LIMIT + 'create index concurrently a on public.deals (id);'), /отдельная ручная операция/);

/* Сама задача CI: старые миграции не трогаем, новая без предела — красная, с пределом — зелёная. */
const box = mkdtempSync(join(tmpdir(), 'gimmi-lock-')), run = (...a) => spawnSync('node', [SCRIPT, ...a], { encoding: 'utf8' });
try {
  writeFileSync(join(box, '20270127010100_old.sql'), alter); assert.equal(run(box).status, 0);
  writeFileSync(join(box, '20270128010100_new.sql'), alter); { const r = run(box); assert.ok(r.status === 1 && /20270128010100_new\.sql/.test(r.stderr) && /2s/.test(r.stderr)); }
  writeFileSync(join(box, '20270128010100_new.sql'), LIMIT + alter); assert.equal(run(box).status, 0);
} finally { rmSync(box, { recursive: true, force: true }); }
{ const r = run(); assert.equal(r.status, 0, r.stderr); }
assert.ok(readFileSync(ROOT + '.github/workflows/ci-v151.yml', 'utf8').includes('run: node scripts/ci/migrations-lock-v164.mjs'), 'проверка подключена к CI');
assert.ok(readFileSync(ROOT + 'AGENTS.md', 'utf8').includes("set local lock_timeout = '2s'"), 'правило записано');
console.log('migrations_lock_v164: все проверки пройдены');
