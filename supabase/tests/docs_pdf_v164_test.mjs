// Аудит 164.3.117, п. 798: PDF документов собран из того же текста, что и страница. Разный текст останавливает выпуск,
// разное оформление — только предупреждение. Проверяется сам репозиторий и копия, где меняют слово и цвет.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
let failed = 0;
const check = (name, ok, seen = '') => { if (!ok) failed++; console.log(`${ok ? 'ok' : 'FAIL'} ${name}${ok ? '' : ' — ' + seen}`); };
const run = dir => { const r = spawnSync(process.execPath, ['build-docs.mjs', '--check'], { cwd: dir, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };

const now = run(ROOT);
check('PDF и страницы документов собраны из одного текста', now.code === 0, now.text);

const dir = mkdtempSync(join(tmpdir(), 'gimmi-docs-'));
try {
  for (const name of ['build-docs.mjs', 'index.src.html', 'icon', 'fonts', 'brand-v164.css', 'docs.js', 'site.config.json', 'docs.css', 'docs-src', 'pdf', 'scripts', 'config.js', 'package.json', 'supabase/functions', 'supabase/migrations']) cpSync(join(ROOT, name), join(dir, name), { recursive: true });
  const cfg = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8'));
  for (const file of [...cfg.docs.map(d => d.slug + '.html'), cfg.hub.file]) cpSync(join(ROOT, file), join(dir, file));
  const css = join(dir, 'docs.css'), text = join(dir, 'docs-src', cfg.docs[0].slug + '.html');
  check('копия без правок проходит', run(dir).code === 0, run(dir).text);
  writeFileSync(css, readFileSync(css, 'utf8') + '\n:root{--ink:#123456}\n');
  const color = run(dir);
  check('другой цвет: проходит с предупреждением', color.code === 0 && /прежнее оформление/.test(color.text), color.text);
  writeFileSync(text, readFileSync(text, 'utf8').replace('ГИММИ', 'ГИММИ сервис'));
  spawnSync(process.execPath, ['build-docs.mjs'], { cwd: dir }); // страница пересобрана, PDF забыт
  const word = run(dir);
  check('другое слово без нового PDF: выпуск останавливается', word.code === 1 && word.text.includes(`${cfg.docs[0].slug}: PDF собран из другого текста`) && !word.text.includes(`${cfg.docs[1].slug}: PDF`), word.text);
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
