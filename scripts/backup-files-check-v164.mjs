// OPS-008: список файлов в архиве против записей хранилища в самой копии базы.
//   SRC_DB=<рабочая база> DUMP_STARTED=<секунды> node scripts/backup-files-check-v164.mjs db.sql каталог-файлов
// Каталог — «бакет/путь». Лишний, недостающий и обрезанный файл — провал. Файлы копируются позже базы, поэтому расхождение
// прощается только тому, что действительно изменилось после начала выгрузки: это перепроверяется по рабочей базе.
// Имён файлов не печатаем: журнал задачи открыт всем.
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const [dump, root] = process.argv.slice(2), since = Number(process.env.DUMP_STARTED);
if (!dump || !root || !process.env.SRC_DB || !(since > 0)) { console.error('Нужны: файл копии, каталог файлов, SRC_DB и DUMP_STARTED'); process.exit(2); }
// Пустую папку Supabase помечает служебным файлом — это не файл человека.
const skip = path => path.endsWith('/.emptyFolderPlaceholder');
const text = value => value === '\\N' ? null : value.replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' })[c] ?? c);

const saved = new Map();
let cols = null, found = false;
for await (const line of createInterface({ input: createReadStream(dump), crlfDelay: Infinity })) {
  if (cols) {
    if (line === '\\.') { cols = null; continue; }
    const row = line.split('\t').map(text), at = name => row[cols.indexOf(name)], path = at('bucket_id') + '/' + at('name');
    if (!skip(path)) saved.set(path, JSON.parse(at('metadata') || '{}').size);
  } else {
    const head = line.match(/^COPY "?storage"?\."?objects"? \((.*)\) FROM stdin;$/);
    if (head) { cols = head[1].split(', ').map(c => c.replace(/"/g, '')); found = true; }
  }
}
if (!found) { console.error('::error::В копии базы нет списка файлов хранилища (storage.objects)'); process.exit(1); }

const files = new Map();
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const full = join(entry.parentPath, entry.name), path = full.slice(join(root, '/').length);
  if (!skip(path)) files.set(path, statSync(full).size);
}

const now = new Map(execFileSync('psql', [process.env.SRC_DB, '-XAt', '-v', 'ON_ERROR_STOP=1', '-c',
  "select jsonb_build_array(bucket_id || '/' || name, extract(epoch from greatest(created_at, updated_at))) from storage.objects"],
{ encoding: 'utf8', maxBuffer: 1 << 30 }).split('\n').filter(Boolean).map(line => JSON.parse(line)));
const fresh = path => now.get(path) >= since;
const bad = { лишних: 0, недостающих: 0, 'другого размера': 0 }, buckets = new Set();
const fail = (kind, path) => { bad[kind]++; buckets.add(path.split('/')[0]); };
let later = 0;
for (const [path, size] of files) {
  if (!saved.has(path)) { if (fresh(path)) later++; else fail('лишних', path); }
  else if (saved.get(path) != null && Number(saved.get(path)) !== size) { if (fresh(path)) later++; else fail('другого размера', path); }
}
for (const path of saved.keys()) if (!files.has(path)) { if (now.has(path) && !fresh(path)) fail('недостающих', path); else later++; }

console.log(`файлов в архиве ${files.size}, записей в копии базы ${saved.size}, изменились после начала копирования ${later}`);
if (buckets.size) {
  console.error(`::error::Файлы не совпали с копией базы: ${Object.entries(bad).filter(([, n]) => n).map(([kind, n]) => `${kind} ${n}`).join(', ')}; разделы: ${[...buckets].join(', ')}`);
  process.exit(1);
}
