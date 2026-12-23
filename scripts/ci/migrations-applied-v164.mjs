// ГИММИ 164.3.68 (аудит, п. 084): каких миграций репозитория нет в журнале рабочей базы.
// Чистая функция: общая для scripts/supabase-drift-v151.mjs и теста supabase/tests/jobs_v164_test.mjs.
import { readdirSync } from 'node:fs';

/** rows — строки журнала [{ version, name }]; files — имена файлов миграций (по умолчанию из репозитория). */
export function missingMigrations(rows, files = readdirSync('supabase/migrations').filter(x => x.endsWith('.sql'))) {
  const names = rows.map(r => r.name || ''), applied = new Set(names), versions = new Set(rows.map(r => r.version));
  return files.filter(file => {
    const [version, ...rest] = file.replace(/\.sql$/, '').split('_'), name = rest.join('_');
    // миграция могла быть применена частями: gimi_meet_v101 → gimi_meet_v101_schema_and_read, …_actions
    return !applied.has(name) && !versions.has(version) && !names.some(n => n.startsWith(name + '_'));
  }).map(file => `миграция ${file} не применена в рабочей базе`);
}
