// ГИММИ 157.6 (CL2-DEV-08): у каждой новой миграции есть откат — файл supabase/rollback/<имя>_rollback.sql —
// или строка «-- irreversible: причина» в самой миграции. Правило действует для миграций с меткой не раньше FROM:
// у более старых откатов часть есть, часть нет — их не переписываем задним числом.
// Метки не раньше последней существующей проверяет migrations-order-v156.mjs.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const FROM = '20270110100000';
const dir = ROOT + 'supabase/migrations/';
const bad = [];
let checked = 0;
for (const f of readdirSync(dir).filter(f => /^\d{14}_.+\.sql$/.test(f)).sort()) {
  if (f.slice(0, 14) < FROM) continue;
  checked++;
  const rb = ROOT + 'supabase/rollback/' + f.replace(/\.sql$/, '_rollback.sql');
  if (existsSync(rb)) continue;
  if (/^--\s*irreversible:\s*\S+/m.test(readFileSync(dir + f, 'utf8'))) continue;
  bad.push(f);
}
if (bad.length) {
  console.error('Нет отката: ' + bad.join(', ') + '\nДобавьте supabase/rollback/<имя>_rollback.sql или строку «-- irreversible: причина» в миграцию.');
  process.exit(1);
}
console.log(`Откаты миграций на месте: ${checked} миграций с ${FROM}.`);
