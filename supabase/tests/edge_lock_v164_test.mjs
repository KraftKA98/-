// ГИММИ 164.3.29 (аудит, п. 117): каждая серверная функция из supabase/functions либо записана в deployed.lock.json
// с отпечатком развёртывания, либо явно отмечена как неразвёрнутая с причиной. Сверку с рабочим проектом делает
// scripts/supabase-drift-v151.mjs (нужен секрет SUPABASE_ACCESS_TOKEN); этот тест работает без сети.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const dir = new URL('../functions/', import.meta.url);
const lock = JSON.parse(readFileSync(new URL('deployed.lock.json', dir), 'utf8'));
const repo = readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => e.name);
const deployed = Object.keys(lock.functions || {}), skipped = Object.keys(lock.not_deployed || {});
const unknown = repo.filter(n => !deployed.includes(n) && !skipped.includes(n));
assert.deepEqual(unknown, [], 'функции без записи в lock: ' + unknown.join(', '));
const missing = [...deployed, ...skipped].filter(n => !repo.includes(n));
assert.deepEqual(missing, [], 'в lock есть функции без кода в репозитории: ' + missing.join(', '));
assert.deepEqual(deployed.filter(n => skipped.includes(n)), [], 'функция одновременно развёрнута и не развёрнута');
for (const n of deployed) assert.match(lock.functions[n].ezbr_sha256 || '', /^[0-9a-f]{64}$/, 'нет отпечатка у ' + n);
for (const n of skipped) assert.ok(String(lock.not_deployed[n]).length > 10, 'нет причины у ' + n);
console.log(`ok: ${deployed.length} развёрнутых и ${skipped.length} неразвёрнутых функций записаны в lock`);
