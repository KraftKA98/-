// ГИММИ 164.3.29 (аудит, п. 117): каждая серверная функция из supabase/functions либо записана в deployed.lock.json
// с отпечатком развёртывания, либо явно отмечена как неразвёрнутая с причиной. Сверку с рабочим проектом делает
// scripts/supabase-drift-v151.mjs --edge (нужен секрет SUPABASE_EDGE_READ_TOKEN); этот тест работает без сети.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { edgeProblems } from '../../scripts/ci/edge-drift-v164.mjs';
const dir = new URL('../functions/', import.meta.url);
const lock = JSON.parse(readFileSync(new URL('deployed.lock.json', dir), 'utf8'));
const repo = readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => e.name);
const deployed = Object.keys(lock.functions || {}), skipped = Object.keys(lock.not_deployed || {});
const unknown = repo.filter(n => !deployed.includes(n) && !skipped.includes(n));
assert.deepEqual(unknown, [], 'функции без записи в lock: ' + unknown.join(', '));
const missing = [...deployed, ...skipped].filter(n => !repo.includes(n));
assert.deepEqual(missing, [], 'в lock есть функции без кода в репозитории: ' + missing.join(', '));
assert.deepEqual(deployed.filter(n => skipped.includes(n)), [], 'функция одновременно развёрнута и не развёрнута');
for (const n of deployed) {
  assert.match(lock.functions[n].ezbr_sha256 || '', /^[0-9a-f]{64}$/, 'нет отпечатка у ' + n);
  assert.ok(Number.isInteger(lock.functions[n].version) && lock.functions[n].version > 0, 'нет версии у ' + n);
  assert.equal(typeof lock.functions[n].verify_jwt, 'boolean', 'нет флага verify_jwt у ' + n);
}
for (const n of skipped) assert.ok(String(lock.not_deployed[n]).length > 10, 'нет причины у ' + n);
console.log(`ok: ${deployed.length} развёрнутых и ${skipped.length} неразвёрнутых функций записаны в lock`);

// Независимая сверка должна отвергать отсутствующий/повреждённый ответ, каждое расхождение и неожиданные развёртывания.
const live = deployed.map(slug => ({ slug, ...lock.functions[slug] }));
const check = rows => edgeProblems(lock, rows, slug => repo.includes(slug));
const edit = patch => [{ ...live[0], ...patch }, ...live.slice(1)];
assert.deepEqual(check(live), []);
assert.ok(check(null).length);
assert.ok(check([]).some(p => p.includes('не развёрнута')));
assert.ok(check(edit({ ezbr_sha256: 'a'.repeat(64) })).some(p => p.includes('отпечаток')));
assert.ok(check(edit({ verify_jwt: !live[0].verify_jwt })).some(p => p.includes('verify_jwt')));
assert.ok(check(edit({ version: live[0].version + 1 })).some(p => p.includes('номер развёртывания')));
assert.ok(check([...live, live[0]]).some(p => p.includes('повторяется')));
assert.ok(check([...live, { ...live[0], slug: skipped[0] }]).some(p => p.includes('неразвёрнутая')));
assert.ok(check([...live, { ...live[0], slug: 'unknown-external' }]).some(p => p.includes('нет в репозитории')));
assert.ok(check([...live, { slug: '../unexpected' }]).some(p => p.includes('неверная запись')));
assert.ok(edgeProblems(lock, live, () => false).some(p => p.includes('нет в репозитории')));

// CLI никогда не завершает нужную сверку успехом без учётных данных.
const env = { ...process.env, SUPABASE_EDGE_READ_TOKEN: '', SUPABASE_ACCESS_TOKEN: '',
  ACTIONS_ID_TOKEN_REQUEST_URL: '', ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' };
const cli = fileURLToPath(new URL('../../scripts/supabase-drift-v151.mjs', import.meta.url));
for (const mode of ['--edge', '--migrations']) {
  const r = spawnSync(process.execPath, [cli, mode], { env, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /НЕ выполнена/);
}
const workflow = readFileSync(new URL('../../.github/workflows/ci-v151.yml', import.meta.url), 'utf8');
assert.match(workflow, /node scripts\/supabase-drift-v151\.mjs --migrations/);
assert.match(workflow, /edge-drift:[\s\S]*?needs: drift[\s\S]*?if: needs\.drift\.outputs\.edge_available == 'true' \|\| vars\.REQUIRE_DRIFT == '1'/);
assert.match(workflow, /node scripts\/supabase-drift-v151\.mjs --edge/);
assert.match(workflow, /needs\.edge-drift\.result == 'success' \|\| \(needs\.edge-drift\.result == 'skipped' && vars\.REQUIRE_DRIFT != '1'\)/);
console.log('ok: отрицательные проверки Edge drift; без секрета CLI не зелёный, пропуск в CI отдельный и типизированный'); 
