// Проверка серверного ядра обработки фотографий на безвредных файлах. Запуск: node supabase/tests/image_core_v116_test.mjs <папка с образцами> <папка для результатов>
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { sanitizeImage, messageFor } from '../functions/gimi-image-check-v116/image-core.mjs';
const [dir, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
let passed = 0, failed = 0; const report = {};
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + detail)); };
for (const file of readdirSync(dir).sort()) {
  const bytes = new Uint8Array(readFileSync(dir + '/' + file)), ext = file.split('.').pop(), expectOk = file.startsWith('ok_');
  let result = null, error = null;
  try { result = await sanitizeImage(bytes, ext); } catch (e) { error = e; }
  if (expectOk) {
    check(`${file}: принят (${result?.width}×${result?.height}, убрано: ${result?.removed.join(', ') || 'ничего'})`, !!result, error?.code || '');
    if (result) { writeFileSync(out + '/' + file, result.bytes); report[file] = { removed: result.removed, before: bytes.length, after: result.bytes.length };
      const again = await sanitizeImage(result.bytes, ext); check(`${file}: повторная очистка ничего не меняет`, again.bytes.length === result.bytes.length && again.removed.length === 0, again.removed.join()); }
  } else check(`${file}: отклонён (${error?.code}: «${messageFor(error?.code)}»)`, !!error && !!error.code, 'принят');
}
writeFileSync(out + '/report.json', JSON.stringify(report));
/* Самопроверка, которую функция отдаёт на сервере по запросу GET: отпечаток поведения на стенде — эталон для сверки после выкладки. */
const { selfTest } = await import('../functions/gimi-image-check-v116/selftest.mjs');
const self = await selfTest();
check('самопроверка функции: три встроенные картинки приняты, текст отклонён', self.ok === true, self);
check('самопроверка функции: отпечаток поведения совпадает с эталоном', JSON.stringify(self.fingerprint) === JSON.stringify({ png: 'b8044e2b6253f2b1', jpeg: '55e542a5c98440eb', webp: '6e1115ea75573e48' }), self.fingerprint);
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
