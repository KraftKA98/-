// Новый аудит, п. 712: сверка готовых библиотек с базой уязвимостей. Без сети: что проверяем, какие предупреждения поднимают
// тревогу, как действуют исключения и отпечаток файла. Настоящий запрос к npm делает только еженедельная задача.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, print, serious, sort } from '../../scripts/ci/vendor-audit-v164.mjs';
const ROOT = new URL('../../', import.meta.url).pathname, read = f => readFileSync(ROOT + f, 'utf8');

/* 1. Список собран из самих файлов: библиотека входа, распознавание речи, серверные функции. */
const libs = collect(ROOT), has = (name, file) => libs.some(l => l.name === name && l.file.includes(file));
for (const [name, file] of [['@supabase/supabase-js', 'vendor/supabase-js-'], ['@huggingface/transformers', 'stt/transformers-'], ['onnxruntime-web', 'stt/ort-'], ['@supabase/supabase-js', 'supabase/functions/'], ['web-push', 'supabase/functions/'], ['jpeg-js', 'supabase/functions/'], ['fast-png', 'supabase/functions/']])
  assert.ok(has(name, file), `не проверяется ${name} (${file})`);
assert.deepEqual(libs.filter(l => !l.pinned).map(l => l.name), ['@supabase/server'], 'версия не закреплена у новой библиотеки');

/* 2. Пробная копия со старой версией: библиотека найдена и файл назван; незнакомый файл в vendor/ — ошибка, а не молчание. */
const box = mkdtempSync(join(tmpdir(), 'gimmi-vendor-'));
try {
  for (const d of ['vendor', 'stt', 'supabase/functions/old']) mkdirSync(join(box, d), { recursive: true });
  writeFileSync(join(box, 'vendor/supabase-js-2.0.0.js'), ''); writeFileSync(join(box, 'stt/DEPENDENCIES.json'), read('stt/DEPENDENCIES.json'));
  writeFileSync(join(box, 'supabase/functions/old/index.ts'), "import jpeg from 'npm:jpeg-js@0.4.3';\nimport x from 'npm:@scope/pkg@1.2.3/sub';");
  const old = collect(box);
  assert.deepEqual(old.filter(l => /functions/.test(l.file)).map(l => [l.name, l.version, l.file]), [['jpeg-js', '0.4.3', 'supabase/functions/old/index.ts'], ['@scope/pkg', '1.2.3', 'supabase/functions/old/index.ts']]);
  assert.equal(old[0].version, '2.0.0');
  writeFileSync(join(box, 'vendor/other.js'), ''); assert.throws(() => collect(box), /не знаю, какой это пакет/);
} finally { rmSync(box, { recursive: true, force: true }); }

/* 3. Тревога — только «high» и «critical», у самой уязвимой части; производные строки не считаются. */
const url = 'https://github.com/advisories/GHSA-x';
const found = serious({ vulnerabilities: { lib: { via: ['part'] }, part: { via: [{ title: 'дыра', url, severity: 'high' }, { title: 'мелочь', url, severity: 'moderate' }] }, own: { via: [{ title: 'своя', url, severity: 'critical' }] } } });
assert.deepEqual(found.map(a => a.part + ' ' + a.severity), ['part high', 'own critical']);
const lib = { file: 'stt/x.js' }, rule = { file: 'stt/x.js', package: 'part', reason: 'нет на сайте', until: '2027-01-31' };
const names = (rules, day) => { const r = sort(lib, found, rules, day); return [r.alarm.map(a => a.part), r.known.map(a => a.part)]; };
assert.deepEqual(names([rule], '2027-01-31'), [['own'], ['part']]);
assert.deepEqual(names([rule], '2027-02-01'), [['part', 'own'], []], 'срок исключения вышел — снова тревога');
assert.deepEqual(names([{ ...rule, reason: '' }], '2027-01-01'), [['part', 'own'], []], 'исключение без причины не действует');
assert.deepEqual(names([{ ...rule, file: 'vendor/y.js' }], '2027-01-01'), [['part', 'own'], []], 'исключение — только для своего файла');
for (const e of JSON.parse(read('scripts/ci/vendor-audit-v164.json')).exceptions) assert.ok(libs.some(l => l.file === e.file) && e.reason.length > 20 && /^\d{4}-\d\d-\d\d$/.test(e.until), 'исключение без причины, срока или файла: ' + JSON.stringify(e));

/* 4. Отпечаток: примечание jsDelivr и пробелы в концах строк не мешают, любая другая правка видна. */
const body = 'var a=1;\nvar b=2;\n', cdn = '/**\n * Skipped minification because…\n */\nvar a=1; \nvar b=2;';
assert.equal(print('a.js', Buffer.from(body)), print('a.js', Buffer.from(cdn)));
assert.notEqual(print('a.js', Buffer.from(body)), print('a.js', Buffer.from(cdn.replace('b=2', 'b=3'))));

/* 5. Задача: раз в неделю, без секретов, права минимальные. */
const flow = read('.github/workflows/vendor-audit-v164.yml');
assert.ok(/cron: '\d+ \d+ \* \* \d'/.test(flow) && !/secrets\./.test(flow));
assert.deepEqual(flow.match(/^permissions:\n((?: {2}.+\n)+)/m)[1].trim().split(/\n\s*/), ['contents: read', 'issues: write']);
console.log(`vendor_audit_v164: все проверки пройдены, библиотек ${libs.length}`);
