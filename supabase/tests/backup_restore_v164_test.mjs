// Новый аудит, п. 524: пробное восстановление копии должно замечать копию без записей, без правил доступа,
// с ошибкой восстановления и оборванную. Настоящий скрипт scripts/backup-restore-check-v157.sh на стенде:
// «рабочая база» — стенд с несколькими записями, копия снимается теми же ключами pg_dump, что и в backup-weekly-v156.yml.
//   STAND_DB=<стенд> node supabase/tests/backup_restore_v164_test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { admin, mkUser, q, run } from './roles_v116_lib.mjs';

process.chdir(new URL('../../', import.meta.url).pathname);
const DB = process.env.STAND_DB || 'gimi_full';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', SRC_DB: `dbname=${DB}`, RESTORE_DB: DB + '_restore' };
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + String(detail).slice(-900)); } };

// Записи «рабочей базы»: трое людей, два желания, предложение, два сообщения.
const A = mkUser('buyer'), B = mkUser('seller'); mkUser('outsider');
const wish = title => run(A, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(A)},${q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',45000) returning id`).out.split('\n')[0];
const rid = wish('Ищу угловой диван серый'); wish('Ищу кресло для чтения');
const oid = run(B, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(B)},40000,'Есть в наличии, привезу') returning id`).out.split('\n')[0];
for (const [who, text] of [[B, 'Здравствуйте, диван есть'], [A, 'Добрый день, беру']]) run(who, `insert into public.messages (offer_id,sender_id,body) values (${q(oid)},${q(who)},${q(text)}) returning id`);
check('в «рабочей базе» есть записи', admin(`select (select count(*) from auth.users) || ' ' || (select count(*) from public.requests) || ' ' || (select count(*) from public.messages)`) === '3 2 2');

const dir = mkdtempSync(join(tmpdir(), 'gimmi-backup-'));
const flow = readFileSync('.github/workflows/backup-weekly-v156.yml', 'utf8');
// Ключи pg_dump — из самой задачи копирования, чтобы тест не разошёлся с ней.
const flags = flow.match(/pg_dump "\$DB" ([\s\S]*?) > "\$RUNNER_TEMP\/db\.sql"/)[1].replace(/\\\n/g, ' ').match(/--[\w-]+(?:='[^']*'|=\S+)?/g).map(f => f.replace(/'/g, ''));
const dump = execFileSync('pg_dump', ['-d', DB, ...flags], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
check('копия снята ключами из backup-weekly-v156.yml', flags.includes('--no-owner') && !flags.includes('--no-privileges') && dump.includes('COPY "public"."messages"'), flags.join(' '));

// fresh = 0: записи теста созданы только что, сверяем их все (в задаче копирования — 60 минут допуска на новые записи).
const settings = execFileSync('scripts/role-settings-v164.sh',['sql', DB],{ env, encoding:'utf8' });
const verify = (name, text, fresh = '0', roleSettings = settings, extra = {}) => {
  const file = join(dir, name + '.sql'), note = join(dir, name + '.env');
  const settingsFile=join(dir, name + '-settings.sql');
  writeFileSync(file, text); writeFileSync(note, ''); writeFileSync(settingsFile, roleSettings);
  const r = spawnSync('scripts/backup-restore-check-v157.sh', [file, settingsFile], { env: { ...env, RESTORE_FRESH_MINUTES: fresh, GITHUB_ENV: note, ...extra }, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { code: r.status, out: r.stdout + r.stderr, note: readFileSync(note, 'utf8') };
};
const noRows = table => { // убрать из копии строки одной таблицы
  const from = dump.indexOf(`COPY ${table} (`), data = dump.indexOf('\n', from) + 1, end = dump.indexOf('\\.\n', data);
  if (from < 0 || end < 0) throw Error('в копии нет данных ' + table);
  return dump.slice(0, data) + dump.slice(end);
};

let r = verify('whole', dump);
check('целая копия проходит', r.code === 0 && /копия совпадает с рабочей базой/.test(r.out), r.out);
check('в итог записано, сколько восстановлено правил и записей', /^RESTORE_NOTE=таблиц \d+ .*правил доступа \d+, триггеров \d+.*люди 3, .*желания 2, .*сообщения 2/m.test(r.note), r.note);
check('ожидаемые «уже существует» на заглушках Supabase провалом не считаются', /«уже существует» \(заглушки\): [1-9]\d*, в служебных схемах Supabase: \d+, в разделах сайта: 0/.test(r.out), r.out);

if (settings.includes('pgrst.db_pre_request')) {
  r = verify('missing-role-setting', dump, '0', '');
  check('копия без pre_request — провал', r.code === 1 && /настройки ролей/.test(r.out), r.out + r.note);
}

r = verify('no-messages', noRows('"public"."messages"'));
check('копия без сообщений — провал, названа таблица', r.code === 1 && /не хватает записей — сообщения: в базе 2, в копии 0/.test(r.out), r.out);
check('причина провала попадает в журнал копий', /^RESTORE_NOTE=НЕ совпало: .*сообщения/m.test(r.note), r.note);
r = verify('no-people', noRows('"auth"."users"'));
check('копия без людей — провал', r.code === 1 && /не хватает записей — люди: в базе 3, в копии 0/.test(r.out), r.out);

r = verify('no-policies', dump.replace(/^CREATE POLICY [\s\S]*?;\n/gm, ''));
check('копия без правил доступа — провал, названо расхождение', r.code === 1 && /правил доступа к строкам: в базе [1-9]\d*, в копии 0/.test(r.out), r.out);
check('при расхождении печатается, в каких разделах', /расхождения по разделам:[\s\S]*\n  public: в базе — .*правил [1-9]\d*, .*; в копии — .*правил 0, /.test(r.out), r.out);
r = verify('no-rls', dump.replace(/^ALTER TABLE "public"\."messages" ENABLE ROW LEVEL SECURITY;\n/m, ''));
check('копия, где у таблицы снята защита строк, — провал', r.code === 1 && /таблиц с защитой строк: в базе (\d+), в копии \d+/.test(r.out), r.out);
r = verify('no-triggers', dump.replace(/^CREATE TRIGGER [^\n]* ON "public"\."requests" [^\n]*;\n/gm, ''));
check('копия без автоматических действий — провал', r.code === 1 && /автоматических действий: в базе \d+, в копии \d+/.test(r.out), r.out);
r = verify('no-grants', dump.replace(/^GRANT [^\n]* ON FUNCTION "public"\.[^\n]* TO "authenticated";\n/gm, ''));
check('копия без прав на функции — провал', r.code === 1 && /из них доступно вошедшему: в базе \d+, в копии \d+/.test(r.out), r.out);

// OPS-008. Настройка уровня базы, построчная сверка, список файлов и «источник = цель».
if (settings.includes("ALTER DATABASE")) {
  r = verify('no-base-setting', dump, '0', settings.split('\n').filter(l => !l.includes('ALTER DATABASE')).join('\n'));
  check('пропавшая настройка базы — провал, настройка названа', r.code === 1 && /настройки ролей PostgREST или базы не совпадают: \* search_path/.test(r.out), r.out);
} else check('у стенда есть настройка уровня базы', false, settings);
const rowsFile = join(dir, 'rows.txt');
writeFileSync(rowsFile, execFileSync('scripts/backup-rows-v164.sh', [`dbname=${DB}`], { env, encoding: 'utf8' }));
r = verify('rows-same', dump, '0', settings, { ROWS_FILE: rowsFile });
check('построчная сверка целой копии проходит', r.code === 0 && /построчно сверено таблиц: [1-9]\d\d/.test(r.note), r.out);
r = verify('rows-changed', dump.replace('Добрый день, беру', 'Добрый день, бери'), '0', settings, { ROWS_FILE: rowsFile });
check('изменён текст одной строки — провал, названа таблица', r.code === 1 && /содержимое строк не совпало: public\.messages(\s|$)/m.test(r.out) && !/бери/.test(r.out), r.out);
r = verify('rows-changed-daily', dump.replace('Добрый день, беру', 'Добрый день, бери'));
check('без построчной сверки подмена не видна (поэтому она и нужна раз в неделю)', r.code === 0, r.out);
r = verify('same-db', dump, '0', settings, { RESTORE_DB: DB });
check('источник и проверочная база — одна: отказ, база цела', r.code === 2 && /одна и та же база/.test(r.out) && admin('select count(*) from public.messages') === '2', r.out);
const same = spawnSync('scripts/move-compare-v164.sh', [DB, `host=127.0.0.1 dbname=${DB}`, mkdtempSync(join(dir, 'a-')), mkdtempSync(join(dir, 'b-'))], { env, encoding: 'utf8' });
check('сверка переезда: одна база под двумя строками подключения — отказ', same.status === 2 && /одна и та же база/.test(same.stderr), same.stderr + same.stdout);
// DEV-007: строка итогов считается в любом awk (в Ubuntu — mawk) и не бывает пустой.
const other = spawnSync('scripts/move-compare-v164.sh', [DB, 'postgres', mkdtempSync(join(dir, 'a-')), mkdtempSync(join(dir, 'b-'))], { env, encoding: 'utf8' });
check('сверка переезда: в итогах есть числа, отличие — отказ', other.status === 1 && /^Сверено \(источник\): .*function=\d{3,}, .*table=\d{3,}/m.test(other.stdout) && /^Сверено \(цель\): .*=\d/m.test(other.stdout), other.stderr + other.stdout);

{ // файлы: записи в базе и каталог, как его кладёт задача копирования
  const tree = join(dir, 'storage'), put = (path, body) => { mkdirSync(join(tree, path, '..'), { recursive: true }); writeFileSync(join(tree, path), body); };
  const row = (path, size, at = "now() - interval '1 day'") => admin(`insert into storage.objects (bucket_id,name,created_at,updated_at,metadata) values ('photos',${q(path)},${at},${at},'{"size":${size}}')`);
  row('a/фото 1.jpg', 3); row('a/2.jpg', 2); row('.emptyFolderPlaceholder', 0); row('a/gone.jpg', 1);
  put('photos/a/фото 1.jpg', 'abc'); put('photos/a/2.jpg', 'ab');
  const started = String(Date.now() / 1000), copy = execFileSync('pg_dump', ['-d', DB, ...flags], { env, encoding: 'utf8', maxBuffer: 1 << 28 }), file = join(dir, 'files.sql');
  writeFileSync(file, copy);
  admin(`delete from storage.objects where name = 'a/gone.jpg'`); // удалён между копией базы и копией файлов
  const files = () => { const x = spawnSync('node', ['scripts/backup-files-check-v164.mjs', file, tree], { env: { ...env, DUMP_STARTED: started }, encoding: 'utf8' }); return { code: x.status, out: x.stdout + x.stderr }; };
  r = files(); check('файлы совпали с записями копии; удалённый позже не мешает', r.code === 0 && /файлов в архиве 2, записей в копии базы 3/.test(r.out), r.out);
  put('photos/a/lost.jpg', 'x'); r = files(); check('лишний файл — провал, имя не печатается', r.code === 1 && /лишних 1; разделы: photos/.test(r.out) && !/lost/.test(r.out), r.out);
  row('a/lost.jpg', 1, 'now()'); r = files(); check('файл, загруженный после начала копии, — не провал', r.code === 0, r.out);
  rmSync(join(tree, 'photos/a/2.jpg')); r = files(); check('недостающий файл — провал', r.code === 1 && /недостающих 1/.test(r.out), r.out);
  put('photos/a/2.jpg', 'a'); r = files(); check('обрезанный файл — провал', r.code === 1 && /другого размера 1/.test(r.out), r.out);
}

const broken = dump.replace('\nCREATE TABLE "public"."messages" (', '\nALTER TABLE "public"."gimmi_no_such_table" ADD COLUMN "x" integer;\n\nCREATE TABLE "public"."messages" (');
r = verify('error', broken);
check('ошибка восстановления в разделе сайта — провал, хотя числа совпали', r.code === 1 && /ошибок восстановления в разделах сайта: 1/.test(r.out) && /gimmi_no_such_table/.test(r.out) && !/устройство базы не совпало/.test(r.out), r.out);
r = verify('cut', dump.slice(0, dump.indexOf('COPY "public"."requests" (')) + 'COPY "public"."requests" ("id") FROM stdin;\n');
check('оборванная копия — провал', r.code === 1, r.out);

// Новые записи, появившиеся после копии, провалом не считаются: это и есть допуск.
wish('Желание, созданное уже после копии');
r = verify('late', dump, '60');
check('запись, созданная после копии, сверке не мешает', r.code === 0 && /желания \(public\.requests\): в рабочей базе 3, из них до копирования 0; в копии 2/.test(r.out), r.out);
r = verify('late-strict', dump);
check('без допуска та же запись — расхождение (допуск действительно работает)', r.code === 1 && /желания: в базе 3, в копии 2/.test(r.out), r.out);

check('задача копирования не глушит провал проверки', /run: scripts\/backup-restore-check-v157\.sh "\$RUNNER_TEMP\/db\.sql"/.test(flow) && /RESTORE_OK: \$\{\{ steps\.restore\.outcome == 'success' \}\}/.test(flow) && !/backup-restore-check-v157\.sh[^\n]*\|\| true/.test(flow));
check('в скрипте проверки нет «|| true» на восстановлении', !/-f "\$DUMP"[^\n]*\|\| true/.test(readFileSync('scripts/backup-restore-check-v157.sh', 'utf8')));
rmSync(dir, { recursive: true, force: true });
console.log(`\nbackup_restore_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exitCode = 1;
