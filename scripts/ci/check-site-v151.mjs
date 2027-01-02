// ГИММИ 151 (CL-056): проверки сборки для CI.
// 1) Сайт собирается, повторная сборка даёт те же файлы, собранных файлов нет в репозитории (164.3.92, п. 092).
// 2) Все локальные скрипты/стили/страницы, на которые ссылается index.html, существуют; JS-файлы синтаксически корректны.
// 3) Бюджет стартовой загрузки (gzip): JS/CSS/HTML не больше порогов из scripts/ci/budget-v151.json.
// Запуск: node scripts/ci/check-site-v151.mjs [--no-rebuild]
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { builtFiles, isBuilt } from './built-files-v164.mjs';

const problems = [];
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

if (!process.argv.includes('--no-rebuild')) {
  const status = () => run('git', ['status', '--porcelain']);
  const snapshot = () => builtFiles().map(f => f + ' ' + createHash('sha256').update(readFileSync(f)).digest('hex')).join('\n');
  const before = status();
  run('node', ['build.mjs']);
  const first = snapshot();
  run('node', ['build.mjs']);
  if (snapshot() !== first) problems.push('Повторная сборка даёт другие файлы: на сайт попадёт не то, что проверено.');
  if (status() !== before) problems.push('Сборка изменила файлы репозитория — закоммитьте их вместе с исходниками:\n  ' + status().trim());
  const tracked = run('git', ['ls-files']).split('\n').filter(isBuilt);
  if (tracked.length) problems.push('Собранные файлы попали в репозиторий, их создаёт CI: ' + tracked.join(', '));
  const open = builtFiles().filter(f => { try { run('git', ['check-ignore', '-q', f]); return false; } catch { return true; } });
  if (open.length) problems.push('Собранных файлов нет в .gitignore: ' + open.join(', '));
}
execFileSync(process.execPath, ['scripts/ci/seo-audit.mjs'], { stdio: 'inherit' });

const html = readFileSync('index.html', 'utf8');
/* ГИММИ 156 (AUD-034): номер версии не показывается в шапке. Версия интерфейса — в <meta name="gimmi-version">
   (из неё её берут настройки «О приложении»); она должна совпадать с release.json. В шапке номера версии быть не должно. */
{
  const release = JSON.parse(readFileSync('release.json', 'utf8')).version;
  const meta = (html.match(/<meta name="gimmi-version" content="v?([^"]+)">/) || [])[1];
  if (meta !== release) problems.push(`Версия интерфейса (meta gimmi-version: ${meta || 'нет'}) не совпадает с release.json (${release}).`);
  const header = (html.match(/<header>[\s\S]*?<\/header>/) || [''])[0];
  if (/v?\d+\.\d+\.\d+/.test(header.replace(/<svg[\s\S]*?<\/svg>/g, ''))) problems.push('В шапке сайта показан номер версии — он должен быть только в настройках («О приложении») и в CONTROL.');
}
const refs = [...new Set([...html.matchAll(/(?:src|href)="\.\/([^"?#]+)/g)].map(m => decodeURIComponent(m[1])))].filter(f => !/^(?:wish|category)\//.test(f) || existsSync(f));
for (const f of refs) if (!existsSync(f.replace(/\/$/, '/index.html'))) problems.push('index.html ссылается на отсутствующий файл: ' + f);

for (const f of readdirSync('.').filter(x => x.endsWith('.js'))) {
  try { run('node', ['--check', f]); } catch (e) { problems.push(`Синтаксическая ошибка в ${f}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}
for (const dir of ['scripts', 'scripts/ci', 'supabase/tests']) if (existsSync(dir)) for (const f of readdirSync(dir).filter(x => /\.(mjs|cjs)$/.test(x))) {
  try { run('node', ['--check', `${dir}/${f}`]); } catch (e) { problems.push(`Синтаксическая ошибка в ${dir}/${f}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}

const budget = JSON.parse(readFileSync('scripts/ci/budget-v151.json', 'utf8'));
const start = [...new Set([...html.matchAll(/(?:<script src|<link rel="stylesheet" href)="\.\/([\w.-]+\.(?:js|css))/g)].map(m => m[1]))];
let js = 0, css = 0;
for (const f of start) { const g = gzipSync(readFileSync(f)).length; if (f.endsWith('.js')) js += g; else css += g; }
// Отложенные стили (media="print", см. build.mjs) не задерживают первую отрисовку; у них свой бюджет.
let lateCss = 0;
for (const m of html.matchAll(/<link rel="stylesheet" media="print" data-late-v151 href="\.\/([\w.-]+\.css)"/g)) lateCss += gzipSync(readFileSync(m[1])).length;
const htmlGz = gzipSync(html).length;
const kb = n => (n / 1024).toFixed(1) + ' КБ';
console.log(`Стартовая загрузка (gzip): JS ${kb(js)} (бюджет ${kb(budget.jsGz)}), CSS ${kb(css)} (бюджет ${kb(budget.cssGz)}), HTML ${kb(htmlGz)} (бюджет ${kb(budget.htmlGz)})`);
/* ГИММИ 164.2 (аудит, п. 105): у публикуемой версии есть описание — проверяется до выкладки, а не браузерным тестом после неё. */
{ const v = JSON.parse(readFileSync('version.json', 'utf8')), top = (v.releases || [])[0];
  if (!top || top.version !== v.version || !top.changes.length) problems.push('У версии ' + v.version + ' нет описания в RELEASE_V*.md (заголовок с номером версии и строки «- …»)'); }
const sizes=JSON.parse(readFileSync('performance.json','utf8'));
if(sizes.js > budget.allScriptsGz || sizes.css > budget.allStylesGz || sizes.build!==JSON.parse(readFileSync('version.json','utf8')).build)
  problems.push('Превышен общий бюджет JS/CSS или отчёт не соответствует сборке');
if (!(sizes.darkCss > 0) || sizes.darkCss > budget.darkCssGz) problems.push(`Тёмная тема ${kb(sizes.darkCss || 0)} больше бюджета ${kb(budget.darkCssGz)} или не собрана.`);
if (!(sizes.accountJs > 0) || sizes.accountJs > budget.accountJsGz) problems.push(`Код кабинета ${kb(sizes.accountJs || 0)} больше бюджета ${kb(budget.accountJsGz)} или не собран.`); // 164.3.78 (п. 088)
if (!(sizes.windowsJs > 0) || sizes.windowsJs > budget.windowsJsGz) problems.push(`Код окон ${kb(sizes.windowsJs || 0)} больше бюджета ${kb(budget.windowsJsGz)} (список windows в build.mjs).`);
if (js > budget.jsGz) problems.push(`JS стартовой загрузки ${kb(js)} больше бюджета ${kb(budget.jsGz)} — вынесите редкие экраны в ленивую загрузку (lazyScriptV138).`);
if (css > budget.cssGz) problems.push(`CSS стартовой загрузки ${kb(css)} больше бюджета ${kb(budget.cssGz)}.`);
console.log(`Отложенные стили (gzip): ${kb(lateCss)} (бюджет ${kb(budget.lateCssGz)})`);
if (lateCss > budget.lateCssGz) problems.push(`Отложенные стили ${kb(lateCss)} больше бюджета ${kb(budget.lateCssGz)}.`);
if (htmlGz > budget.htmlGz) problems.push(`index.html ${kb(htmlGz)} больше бюджета ${kb(budget.htmlGz)}.`);

if (problems.length) { console.error('Проверка сайта не пройдена:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`ok: ${refs.length} ссылок index.html на месте, синтаксис JS корректен, бюджет соблюдён`);
