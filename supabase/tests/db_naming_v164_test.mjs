// Новый аудит, п. 540: проверка имён базы (scripts/ci/db-naming-v159.mjs) правильно узнаёт уже существующие функции.
// Раньше заголовок «/* ---- раздел ---- */» прятал от неё функции до следующего «*/», и их правка считалась
// «новой функцией с номером версии». Заодно закреплено главное: настоящая новая функция с номером по-прежнему отклоняется.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(ROOT, 'scripts/ci/db-naming-v159.mjs');
let passed = 0, failed = 0;
const ok = (name, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  ok  ' : 'FAIL  ') + name + (cond ? '' : ' — ' + String(detail).slice(0, 500))); };

// Маленький «репозиторий»: снимок и миграции; метка 2027010… — до заморозки имён, 2027012… — после.
function check(migrations, baseline = 'create function public.old_v1() returns int language sql as $$ select 1 $$;') {
  const dir = mkdtempSync(path.join(tmpdir(), 'g-naming-'));
  mkdirSync(path.join(dir, 'supabase/migrations'), { recursive: true });
  mkdirSync(path.join(dir, 'supabase/schema'), { recursive: true });
  writeFileSync(path.join(dir, 'supabase/schema/baseline-v150.1.sql'), baseline);
  for (const [name, sql] of Object.entries(migrations)) writeFileSync(path.join(dir, 'supabase/migrations', name), sql);
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  return { code: r.status, text: r.stdout + r.stderr };
}
const fn = (name, replace = true) => `create ${replace ? 'or replace ' : ''}function ${name}() returns int language sql as $$ select 1 $$;\n`;
const OLD = '20270107128000_old.sql', NEW = '20270121040300_new.sql';

// 1. Настоящий репозиторий проходит проверку.
const real = spawnSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: 'utf8' });
ok('миграции репозитория проходят проверку имён', real.status === 0, real.stdout + real.stderr);

// 2. Функция между заголовками «/* ---- … ---- */» известна: её правка — не «новая функция».
// Как в 20270107128000_gimmi_biz_v151.sql: заголовки с дефисами, а ниже — обычное пояснение на несколько строк.
const headers = `/* ---- Раздел 1 ---- */\n${fn('public.first_v151')}/* ---- Раздел 2 ---- */\n${fn('public.second_v151')}/*\n   Пояснение на две строки.\n   Конец. */\nselect 1;\n`;
let r = check({ [OLD]: headers, [NEW]: fn('public.first_v151') + fn('public.second_v151') });
ok('правка функции, объявленной между заголовками-комментариями, не считается новой', r.code === 0, r.text);
r = check({ [OLD]: `/* ==== Раздел ==== */ -- пояснение\n${fn('public.third_v151')}-- ещё /* не блок\n${fn('public.fourth_v151')}/* конец */\n`, [NEW]: fn('public.third_v151') + fn('public.fourth_v151') });
ok('строчный комментарий с «/*» внутри не прячет функции ниже', r.code === 0, r.text);
r = check({ [NEW]: fn('public.old_v1') });
ok('правка функции из снимка базы разрешена', r.code === 0, r.text);

// 3. Настоящая новая функция с номером версии отклоняется, и сообщение называет её и файл.
r = check({ [OLD]: headers, [NEW]: fn('public.brand_new_v7') });
ok('новая функция с номером версии — отказ с именем функции и файла', r.code === 1 && r.text.includes('public.brand_new_v7') && r.text.includes(NEW), r.text);
r = check({ [NEW]: headers });
ok('новые функции с номером между заголовками-комментариями тоже замечены', r.code === 1 && r.text.includes('public.first_v151') && r.text.includes('public.second_v151'), r.text);
r = check({ [NEW]: `select '--';${fn('public.after_string_v9', false)}select '/* не комментарий';\n${fn('public.after_block_v9', false)}select 'конец */';\n` });
ok('«--» и «/*» внутри строки в кавычках не прячут новую функцию', r.code === 1 && r.text.includes('public.after_string_v9') && r.text.includes('public.after_block_v9'), r.text);
r = check({ [NEW]: `select 'it''s -- не комментарий';${fn('public.after_quote_v9', false)}` });
ok('удвоенная кавычка внутри строки разобрана верно', r.code === 1 && r.text.includes('public.after_quote_v9'), r.text);

// 4. Имя из комментария не делает функцию «известной».
r = check({ [OLD]: `-- create or replace function public.ghost_v3() …\n/* create function public.ghost2_v3() … */\nselect 1;\n`, [NEW]: fn('public.ghost_v3') + fn('public.ghost2_v3') });
ok('функция, упомянутая только в комментарии, остаётся новой', r.code === 1 && r.text.includes('public.ghost_v3') && r.text.includes('public.ghost2_v3'), r.text);
r = check({ [NEW]: `/* ${fn('public.only_comment_v5')} */\n-- ${fn('public.only_line_v5')}` });
ok('объявление внутри комментария проверкой не считается', r.code === 0, r.text);

// 5. Остальные правила на месте: имя без номера и предметная схема — можно, схема с номером — нельзя.
r = check({ [NEW]: 'create schema gimmi_queue;\n' + fn('gimmi_queue.take') });
ok('новая функция без номера в схеме gimmi_<слово> — можно', r.code === 0, r.text);
r = check({ [NEW]: 'create schema gimmi_v200_queue;\n' });
ok('новая схема с номером версии — отказ', r.code === 1 && r.text.includes('gimmi_v200_queue'), r.text);
r = check({ [OLD]: fn('public.before_freeze_v2') });
ok('миграции до заморозки имён не проверяются', r.code === 0, r.text);

console.log(`db_naming_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
