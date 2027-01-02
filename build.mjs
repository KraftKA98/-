// Сборка Гимми: склеивает подключённые подряд локальные скрипты и стили в общие файлы.
// Источник правок — index.src.html и отдельные файлы *.js / *.css. После любой правки: node build.mjs
// Собранных файлов в репозитории нет (164.3.92, п. 092; список — scripts/ci/built-files-v164.mjs): сайт собирает «Deploy Pages v151».
// Порядок файлов сохраняется. Гимми 142: каждый файл сжимается (esbuild): убираются пробелы и комментарии, укорачиваются
// только внутренние имена функций. Имена верхнего уровня (общие функции и переменные, которые зовут другие файлы и
// обработчики onclick) не меняются, поэтому поведение остаётся прежним. Нужен один раз: npm install.
//   node build.mjs --no-minify   — собрать без сжатия (для отладки: в браузере будет исходный текст)
import { keepVersions } from './scripts/ci/lazy-history-v164.mjs';
import { noticeChanges } from './scripts/consent-revisions-v157.mjs';
import { sitePolicy, backendOrigin } from './scripts/csp-v164.mjs';
import { collect, problems, stamp } from './scripts/handler-calls-v164.mjs';
import { readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
const MINIFY = !process.argv.includes('--no-minify');
let esbuild = null;
if (MINIFY) {
  try { esbuild = await import('esbuild'); }
  catch { console.error('Не найден esbuild. Выполните один раз: npm install  (или соберите без сжатия: node build.mjs --no-minify)'); process.exit(1); }
}
/* ГИММИ 158 (AUDIT-134): поддерживаемые браузеры (docs/browsers.md). Более новый синтаксис esbuild понижает до них. */
const TARGET = ['chrome105', 'edge105', 'safari15.4', 'firefox121', 'ios15.4'];
/* UX-014: размер шрифта в исходниках пишем в точках шкалы, посетителю он уходит в rem — страница слушается размера текста,
   который человек выбрал в браузере. Меняем только font-size и font (в файлах стилей и в стилях из скриптов).
   В тесном месте (меню внизу, вкладки) рост ограничен: min(var(--fs-13),max(13px,3.6vw)) — точки внутри max( остаются точками. */
const rem = text => text.replace(/\bfont(?:-size)?:[^;{}"'`]*/g, rule => rule.replace(/(?<![\w.-]|max\()(\d+(?:\.\d+)?)px/g, (all, n) => (+n < 2 ? all : +n / 16 + 'rem')));
/* Сжатие одного файла. Формат не задаётся: файл остаётся обычным скриптом, имена верхнего уровня сохраняются. */
function shrink(kind, text, file) {
  text = rem(text);
  if (!esbuild) return text;
  try { return esbuild.transformSync(text, { loader: kind, minify: true, charset: 'utf8', legalComments: 'none', sourcefile: file, target: TARGET }).code.trimEnd(); }
  catch (error) { console.error(`Не удалось сжать ${file}: ${error.message}`); process.exit(1); }
}

// Адрес сайта. При переезде на свой домен измените только эту строку и запустите сборку заново:
// адрес попадёт в теги превью, а для своего домена сборка создаст файл CNAME, который нужен GitHub Pages.
const SITE = (process.env.SITE_URL || JSON.parse(readFileSync(new URL('./site.config.json', import.meta.url), 'utf8')).site).replace(/\/?$/, '/'); // 164.3.28 (п. 110): адрес — из site.config.json
// Brand selectors need only the names. Load the model lists on first use.
writeFileSync('model-keys-v138.js', ['car','phone'].map(kind => {
  const src = readFileSync(kind + '-model-data.js', 'utf8');
  const data = JSON.parse(src.slice(src.indexOf(' = ') + 3).trim().replace(/;$/, ''));
  return 'const ' + kind + 'MakesV138=' + JSON.stringify(Object.keys(data)) + ';\n';
}).join(''));
// ГИММИ 158 (AUDIT-135): клиент Supabase — единственный файл vendor/supabase-js-<версия>.js. Адрес и хеш SRI
// сборка подставляет сама (%SUPABASE_JS%, %SUPABASE_SRI%): чтобы сменить версию, достаточно заменить файл.
const vendorJs = readdirSync('vendor').filter(f => /^supabase-js-\d+\.\d+\.\d+\.js$/.test(f));
if (vendorJs.length !== 1) { console.error('В vendor/ должен быть ровно один файл supabase-js-<версия>.js, найдено: ' + vendorJs.length); process.exit(1); }
const SUPABASE_JS = 'vendor/' + vendorJs[0];
const SUPABASE_SRI = 'sha384-' + createHash('sha384').update(readFileSync(SUPABASE_JS)).digest('base64');
const origin = backendOrigin(readFileSync('config.js', 'utf8'));
/* SEO-001: подтверждение сайта в кабинетах поиска — две необязательные метки на главной. */
const VERIFY = JSON.parse(readFileSync('site.config.json', 'utf8')).verification || {};
const verifyTags = [['yandex', 'yandex-verification'], ['google', 'google-site-verification']].map(([key, name]) => {
  const code = String(VERIFY[key] || '').trim();
  if (code && !/^[A-Za-z0-9_=-]{8,100}$/.test(code)) throw Error(`site.config.json, verification.${key}: нужен только код из content="…", без тега`);
  return code ? `<meta name="${name}" content="${code}">` : '';
}).join('');
let source = readFileSync('index.src.html', 'utf8').replace('<link id="canonV164"', verifyTags + '$&').replaceAll('%SITE%', SITE).replace('%BACKEND_PRECONNECT%', origin ? '<link rel="preconnect" href="' + origin + '" crossorigin>' : '').replaceAll('%SUPABASE_JS%', SUPABASE_JS).replaceAll('%SUPABASE_SRI%', SUPABASE_SRI);
const host = new URL(SITE).hostname; // для кириллического домена здесь уже punycode
if (!host.endsWith('.github.io')) writeFileSync('CNAME', host + '\n');
for (const file of readdirSync('.')) if (/^bundle-\d+-[0-9a-f]{10}\.(js|css)$/.test(file)) unlinkSync(file);
let count = 0, accountJs = '', windowsJs = '';
const stats = [];
/* Аудит 164.3.136 (DEV-005, PERF-005): «код окон» — модули, которые нужны только в открытом окне. Тег модуля остаётся в
   index.src.html (он задаёт порядок), но сборка вынимает его из стартовых файлов и кладёт в lazy/windows-v164-<хэш>.js;
   загрузкой и заглушками занимается late-v164.js. Модуль сюда можно, если до открытия окна он ничего не рисует и не ждёт
   событий запуска. Первыми — справочник марок (brands-v164.js): он нужен формам и поиску. Функции, которые зовёт остальной сайт, сборка находит сама: async и open… — вызов с загрузкой. */
const windows = ['brands-data.js', 'product-catalog.js', 'car-brands.js', 'product-brands.js', 'model-keys-v138.js', 'brand-book-v164.js', 'saved-searches.js', 'offer-details.js', 'auction-notifications.js', 'request-questions.js', 'deal-flow.js', 'trust-tools.js', 'growth-core.js',
  'archives-protection.js', 'negotiation-referrals.js', 'merchant-network.js', 'demand-map.js', 'catalog-import.js', 'user-page.js', 'profile-support-v30.js',
  'chat-files-v30.js', 'deal-schedule-v32.js', 'outcomes-v33.js', 'chat-catalog-v37.js', 'decision-v53.js', 'form-photos-v164.js', 'comparison-comfort-v54.js',
  'chat-comfort-v54.js', 'voice-v55.js', 'delivery-v117.js', 'shops-v148.js', 'tradein-v157.js'];
/* До загрузки кода окон этим функциям делать нечего: убирать, сбрасывать и подгонять ещё нечего, меню кабинета перерисует вход. */
const lateQuiet = ['syncQuestionIdentity', 'resetOutcomesV33', 'discardChatDraftV30', 'cleanupChatV37', 'cleanupVoiceV55', 'cleanupOfferMediaV54',
  'viewportComfortV54', 'prepareVoiceButtonV55', 'growChatTextV54', 'fullProfileMenuV36'];
const late = (() => {
  const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '');
  const roots = readdirSync('.').filter(f => f.endsWith('.js') && !/^(?:bundle-|sw|handlers-v164)/.test(f) && !windows.includes(f));
  const rest = new Set((roots.map(f => code(readFileSync(f, 'utf8'))).join('\n') + source).match(/[\w$]+/g));
  const names = { open: [], text: [], quiet: [] }, kinds = new Map();
  for (const file of windows) for (const [, wait, name] of readFileSync(file, 'utf8').matchAll(/^(async )?function ([\w$]+)/gm)) {
    if (!rest.has(name)) continue;
    const kind = lateQuiet.includes(name) ? 'quiet' : wait || /^open[A-Z]/.test(name) ? 'open' : 'text';
    if (kinds.has(name)) throw Error('Код окон: ' + name + ' объявлена дважды');
    kinds.set(name, kind); names[kind].push(name);
  }
  const lost = lateQuiet.filter(name => !kinds.has(name));
  if (lost.length) throw Error('Код окон: нет функций ' + lost.join(', ') + ' — поправь список lateQuiet');
  /* Наружная функция получает имя имя$L: в window остаётся заглушка, которую уже могли дополнить другие модули. */
  const body = file => runtimeText(file).replace(/^(async )?function ([\w$]+)/gm, (all, wait = '', name) => (kinds.has(name) ? `${wait}function ${name}$L` : all));
  /* Раздел по требованию, который зовёт эти функции, показываем только вместе с кодом окон: иначе в разметке будут пустые места. */
  const used = new RegExp('(?<![\\w$.])(?:' + names.text.join('|').replaceAll('$', '\\$') + ')\\(');
  names.need = roots.filter(f => !source.includes(`src="./${f}`) && used.test(code(readFileSync(f, 'utf8'))));
  return { names, body, head: `gimmiLate.take({${[...kinds.keys()].map(name => `${name}:${name}$L`).join(',')}});\n` };
})();
const cut = source;
source = source.replace(/<script src="\.\/([\w.-]+\.js)(?:\?[^"]*)?"><\/script>/g, (all, file) => (windows.includes(file) ? '' : all));
const windowsOrder = [...cut.matchAll(/<script src="\.\/([\w.-]+\.js)/g)].map(m => m[1]).filter(file => windows.includes(file));
if (windowsOrder.length !== windows.length) throw Error('Код окон: нет тега в index.src.html — ' + windows.filter(file => !windowsOrder.includes(file)).join(', '));
/* ГИММИ 159.3 (AUDIT-039): слои каскада. Порядок задан первым правилом страницы (index.src.html, frameGuardV133):
   @layer reset, tokens, legacy, components, screens. Все прежние стили (файлы и встроенный <style>) сборка кладёт
   в слой legacy — порядок внутри слоя тот же, поэтому прежние правила действуют как раньше. Новые компоненты
   (ui-kit-v159.css) объявляют свой слой сами и побеждают legacy без !important и без гонки специфичности. */
const ownLayer = text => /^\s*(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*@layer\s/.test(text);
const legacy = css => `@layer legacy{${css}}`;
/* Аудит 164.3.136 (DEV-005): стили редкого раздела остаются в своём файле стилей между пометками «по требованию: раздел.js» и
   «конец: по требованию», но едут вместе с файлом раздела — со своей тёмной парой, в том же слое legacy. Помечать можно только
   правила, чьих классов нет в разметке остального сайта (проверка — lazy_names_v164_test.mjs). */
const lateCss = new Map();
const takeLate = text => text.replace(/\/\* по требованию: ([\w.-]+\.js) \*\/([\s\S]*?)\/\* конец: по требованию \*\//g, (all, file, css) => { lateCss.set(file, (lateCss.get(file) || '') + css); return ''; });
function cssBody(files) {
  const parts = []; let run = [];
  const flush = () => { if (run.length) parts.push(legacy(run.join('\n'))); run = []; };
  for (const file of files) {
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const piece = `/* ${file} */\n` + shrink('css', takeLate(text), file);
    if (ownLayer(text)) { flush(); parts.push(piece); } else run.push(piece);
  }
  flush();
  return parts.join('\n');
}
// Keep full provenance/license records in the source files and documentation. The browser only consumes
// the name, logo key and category, so avoid sending unused source URLs and license objects in startup bundles.
const brandFields = { 'car-brands.js': ['carBrandDirectory', ['name','slug']], 'product-brands.js': ['productBrandDirectory', ['name','id','groups']] };
function runtimeText(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (file === 'docs-v164.js') return text.replace('/* DOC_NOTICE_CHANGES */ {}', JSON.stringify(noticeChanges()));
  if (file === 'late-v164.js') return text.replace("{ open: '', text: '', quiet: '', need: '' }", JSON.stringify(Object.fromEntries(Object.entries(late.names).map(([kind, list]) => [kind, list.join(' ')]))));
  const spec = MINIFY && brandFields[file];
  if (!spec) return text;
  const [name, keys] = spec, rows = runInNewContext(text + '\n' + name, Object.create(null), { timeout: 1000 });
  if (!Array.isArray(rows) || rows.some(row => keys.some(key => !Object.hasOwn(row, key)))) throw Error('Invalid brand directory: ' + file);
  // Одинаковые поля у каждой записи: передаём компактные строки таблицы и восстанавливаем обычные объекты.
  return 'const ' + name + '=' + JSON.stringify(rows.map(row => keys.map(key => row[key]))) + '.map((['+keys.join(',')+'])=>({'+keys.join(',')+'}));';
}
function bundle(kind, files) {
  const body = kind === 'css' ? cssBody(files) : files.map(file => `/* ${file} */\n` + shrink(kind, runtimeText(file), file)).join('\n;\n');
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 10);
  const name = `bundle-${++count}-${hash}.${kind}`;
  writeFileSync(name, body + '\n');
  stats.push(`${name}: ${files.length} файлов, ${Math.round(body.length / 1024)} КБ`);
  return name;
}
/* Скрипты. Склеиваются только подряд идущие локальные файлы; порядок и момент выполнения не меняются.
   Откладывать их (defer) или объединять со встроенным скриптом нельзя: часть файлов рассчитывает выполниться
   строго до встроенного скрипта, а его объявления let/const недоступны коду, стоящему выше в том же файле. */
const scriptRun = /(?:<script src="\.\/[\w.-]+\.js(?:\?[^"]*)?"><\/script>\s*){2,}/g;
let html = source.replace(scriptRun, block => `<script src="./${bundle('js', [...block.matchAll(/src="\.\/([\w.-]+\.js)/g)].map(match => match[1]))}"></script>`);
const styleRun = /(?:<link rel="stylesheet" href="\.\/[\w.-]+\.css(?:\?[^"]*)?">\s*){2,}/g;
html = html.replace(styleRun, block => `<link rel="stylesheet" href="./${bundle('css', [...block.matchAll(/href="\.\/([\w.-]+\.css)/g)].map(match => match[1]))}">`);
// Сохраняем порядок каскада. Основной блокирующий CSS запрашиваем до шрифтов.
const mainStyle = [...html.matchAll(/<link rel="stylesheet" href="(\.\/bundle-\d+-[0-9a-f]{10}\.css)">/g)].at(-1)?.[1];
if (mainStyle) html = html.replace('<link rel="preload" href="./fonts/', '<link rel="preload" href="'+mainStyle+'" as="style" fetchpriority="high"><link rel="preload" href="./fonts/');
/* ГИММИ 151: стили новых разделов (доверие, аналитика желания, созвездия, «Мой спрос», голос, интеграции) не нужны
   для первой отрисовки. Они собираются в отдельный файл, который грузится параллельно и не задерживает показ страницы:
   media="print" → после загрузки media="all" (handlers-v164.js). Стоят после всех блокирующих стилей, поэтому порядок каскада тот же. */
const lateRun = /(?:<link rel="stylesheet" media="print" data-late-v151 href="\.\/[\w.-]+\.css(?:\?[^"]*)?">\s*)+/g;
html = html.replace(lateRun, block => `<link rel="stylesheet" media="print" data-late-v151 href="./${bundle('css', [...block.matchAll(/href="\.\/([\w.-]+\.css)/g)].map(match => match[1]))}">`);
/* Скрипты стоят в конце страницы. Подсказка preload позволяет браузеру начать их загрузку сразу, вместе со стилями;
   порядок и момент выполнения не меняются. */
// Guard must run synchronously before any application code, even without a network.
const guard = readFileSync('frame-guard-v133.js','utf8')+'\n'+readFileSync('startup.js','utf8');
if (/<\/script/i.test(guard)) throw Error('Unsafe inline guard');
html = html.replace('<script src="./frame-guard-v133.js"></script>', () => '<script>'+guard+'</script>');
/* ГИММИ 156 (AUD-005): политика безопасности содержимого. Единственный источник — deploy/regru/csp.txt (на своём домене она уходит заголовком).
   GitHub Pages заголовков не задаёт, поэтому политика ставится тегом meta первым элементом head. frame-ancestors в meta не действует:
   от встраивания в чужие страницы защищает frame-guard. upgrade-insecure-requests не нужен: Pages отдаёт только HTTPS (HSTS),
   а на локальном стенде (http://localhost) он ломал бы загрузку файлов. */
const csp = sitePolicy(readFileSync('deploy/regru/csp.txt', 'utf8'), readFileSync('config.js', 'utf8'));
if (!/object-src 'none'/.test(csp) || !/connect-src /.test(csp) || /["<>]/.test(csp)) throw Error('Unexpected CSP in deploy/regru/csp.txt');
if (!html.includes('<meta charset="utf-8">')) throw Error('CSP: no <meta charset> in index.src.html');
html = html.replace('<meta charset="utf-8">', () => '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + csp + '">');
/* Аудит 164.3.136 (PERF-010): большой встроенный скрипт страницы — отдельный файл с отпечатком, на том же месте и в том же порядке.
   Страница втрое легче (45 → 15 КБ gzip): стили и шрифты первого экрана на медленной сети приходят раньше, а сам код берётся из кэша. */
html = html.replace(/<script>([\s\S]*?)<\/script>/g, (all, code) => {
  if (code.length < 20000) return all;
  const body = shrink('js', code, 'index.src.html <script>') + '\n', name = `bundle-${++count}-${createHash('sha256').update(body).digest('hex').slice(0, 10)}.js`;
  writeFileSync(name, body);
  stats.push(`${name}: встроенный скрипт страницы, ${Math.round(body.length / 1024)} КБ`);
  return `<script src="./${name}"></script>`;
});
// Последний пакет обнаружит сам парсер. Не отнимаем полосу у стилей и шрифтов первого экрана.
const preloads = [...html.slice(html.indexOf('<body')).matchAll(/<script src="(\.\/bundle-\d+-[0-9a-f]{10}\.js)"><\/script>/g)].slice(0,-1).map(match => `<link rel="preload" as="script" fetchpriority="low" href="${match[1]}">`).join('');
html = html.replace('</head>', preloads + '</head>');
/* Встроенные скрипты и стили страницы сжимаются так же (кроме данных application/ld+json). */
if (esbuild) {
  html = html.replace(/<script>([\s\S]*?)<\/script>/g, (all, code) => code.trim() ? `<script>${shrink('js', code, 'index.src.html <script>')}</script>` : all);
  html = html.replace(/<style>([\s\S]*?)<\/style>/g, (all, code) => code.trim() ? `<style>${shrink('css', code, 'index.src.html <style>')}</style>` : all);
}
/* Встроенный <style> страницы (сейчас остался только порядок слоёв) — тоже прежние стили: в слой legacy (после сжатия, чтобы esbuild не переставлял правила). */
html = html.replace(/<style>([\s\S]*?)<\/style>/g, (all, code) => code.trim() && !ownLayer(code) ? `<style>${legacy(code)}</style>` : all);
/* 164.3.57 (аудит, п. 002): тёмная тема — отдельный файл, который сборка пишет из всех стилей страницы
   (scripts/dark-theme-v164.mjs). Грузится всегда, но блокирует показ только у тех, у кого система в тёмном режиме;
   правила действуют лишь при html[data-theme-v78="dark"]. Ранний скрипт в head ставит признак до первой отрисовки. */
{
  const { buildDarkCss } = await import('./scripts/dark-theme-v164.mjs');
  const sheets = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>|<link rel="stylesheet"[^>]*href="\.\/(bundle-\d+-[0-9a-f]{10}\.css)"/g)]
    .map(m => m[1] ?? readFileSync(m[2], 'utf8'));
  const body = buildDarkCss(sheets);
  for (const [file, css] of lateCss) {
    const light = shrink('css', css, file), both = buildDarkCss([...sheets, light]);
    if (!both.startsWith(body + '\n')) throw Error('Тёмная пара стилей по требованию: ' + file);
    lateCss.set(file, light + both.slice(body.length + 1));
  }
  const name = `bundle-${++count}-${createHash('sha256').update(body).digest('hex').slice(0, 10)}.css`;
  writeFileSync(name, body + '\n');
  stats.push(`${name}: тёмная тема, ${Math.round(body.length / 1024)} КБ`);
  const early = readFileSync('theme-early-v164.js', 'utf8');
  if (/<\/script/i.test(early)) throw Error('Unsafe inline theme script');
  // Ссылка и ранний скрипт стоят ДО основных стилей: встроенный скрипт после стилей ждал бы их загрузки и задерживал
  // разбор страницы (на Slow 4G лента появлялась на 3–4 с позже). Тёмный файл без совпадения media скрипт не задерживает.
  const firstSheet = html.indexOf('<link rel="stylesheet"');
  if (firstSheet < 0 || firstSheet > html.indexOf('</head>')) throw Error('Нет стилей в head для тёмной темы');
  html = html.slice(0, firstSheet) + `<link rel="stylesheet" media="(prefers-color-scheme:dark)" data-dark-v164 href="./${name}"><script>${shrink('js', early, 'theme-early-v164.js')}</script>` + html.slice(firstSheet);
}
/* 164.3.68 (аудит, п. 022 и 017): каталог компонентов design.html и правила фирменного стиля brand.html подключают
   те же собранные файлы стилей, что и сайт. Исходники — design.src.html и brand.src.html. */
for (const file of ['design.html', 'brand.html']) {
  const styles = [...html.matchAll(/<link rel="stylesheet"([^>]*)href="\.\/(bundle-\d+-[0-9a-f]{10}\.css)">/g)]
    .map(m => `<link rel="stylesheet"${/data-dark/.test(m[1]) ? ' data-dark-v164' : ''} href="./${m[2]}">`).join('');
  const page = readFileSync(file.replace('.html', '.src.html'), 'utf8');
  const next = page.replace(/(<!-- сборка: стили сайта -->)[\s\S]*?(<!-- \/сборка -->)/, (all, from, to) => from + styles + to);
  if (!styles || !next.includes(styles)) throw Error(file + ': некуда подставить стили сайта');
  writeFileSync(file, next);
}
/* Новый аудит, п. 740: на странице «не найдено» ссылки работают и без скриптов — путь сайта берётся из SITE. */
const lost = readFileSync('404.html', 'utf8'), found = lost.replace(/(id="(home|cats)" href=")[^"]*/g, (_, head, id) => head + new URL(id === 'cats' ? 'category/' : '', SITE).pathname);
if (found !== lost) writeFileSync('404.html', found);
/* Файлы для поисковых систем: адрес берётся из SITE. */
writeFileSync('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
/* Гимми 140: полную карту сайта (со страницами желаний и категорий) пишет build-seo.mjs; здесь — только запасная, если файла нет. */
if (!existsSync('sitemap.xml')) writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', 'prodavcam/', 'biznesu/', 'docs.html', 'terms.html', 'posting-rules.html', 'prohibited.html', 'rules.html', 'privacy.html', 'consent.html'].map(page => `  <url><loc>${SITE}${page}</loc></url>`).join('\n')}\n</urlset>\n`);
/* ГИММИ 164.3.35 (аудит, п. 104): разделы «по требованию» получают имена с отпечатком содержимого — lazy/<имя>-<хэш>.js,
   как bundle-*. Список имён вшивается в страницу (<meta name="gimmi-lazy">), gimmiCore.lazy берёт адрес из него.
   Вкладка, открытая до выпуска, продолжает получать свои файлы: прежние файлы остаются в папке lazy 14 дней
   после выхода новой версии (журнал — lazy/manifest.json). Раздел — корневой *.js, не подключённый в index.src.html
   напрямую и упомянутый строкой 'имя.js' в другом скрипте. */
{
  const direct = new Set([...source.matchAll(/<script src="\.\/([\w.-]+\.js)"/g)].map(m => m[1]));
  const roots = readdirSync('.').filter(f => f.endsWith('.js') && !f.startsWith('bundle-') && f !== 'sw.js' && f !== 'sw.src.js').sort();
  const texts = roots.map(f => readFileSync(f, 'utf8')).join('\n') + source;
  const lazyFiles = roots.filter(f => !direct.has(f) && new RegExp(`['"]${f.replace(/\./g, '\\.')}['"]`).test(texts));
  mkdirSync('lazy', { recursive: true });
  const map = lazyFiles.map(file => {
    const css = lateCss.get(file);
    lateCss.delete(file);
    const code = (css ? `gimmiCore.style('css-${file}', ${JSON.stringify(css)});\n` : '') + shrink('js', runtimeText(file), file) + '\n';
    const name = `lazy/${file.replace(/\.js$/, '')}-${createHash('sha256').update(code).digest('hex').slice(0, 10)}.js`;
    if (!existsSync(name) || readFileSync(name, 'utf8') !== code) writeFileSync(name, code);
    return [file, name];
  });
  if (lateCss.size) throw Error('Стили по требованию: нет такого раздела — ' + [...lateCss.keys()].join(', '));
  /* 164.3.78 (аудит, п. 088): код кабинета — сделки, переписка, помощь, команда — нужен только вошедшему. Модули собираются
     в один файл account-v164.js: гость его не скачивает, а у вошедшего он загружается вместе с остальными
     (boot-v156.js — заранее, stability-v29.js — выполняет до первой отрисовки данных аккаунта). Порядок списка — порядок выполнения.
     Сюда нельзя класть модуль, имена или кнопки которого нужны гостю, и модуль, чью обёртку ждёт код общей загрузки. */
  const account = ['close-v117.js', 'team-v120.js', 'summary-v122.js', 'help-v123.js', 'voice-v124.js',
    'updated-v124.js', 'upload-v127.js', 'chat-v137.js',
    'photo-auth-v147.js', 'safety-v151.js', 'insight-v151.js', 'live-v151.js', 'ops-v151.js', 'seller-offer-v164.js', 'chosen-v157.js',
    'tasks-v164.js', 'notices-v157.js', 'seller-home-v157.js', 'chat-head-v157.js', 'badge-v157.js', 'seller-status-v164.js', 'room-entry-v164.js', 'name-ask-v164.js', 'assist-entry-v164.js', 'paused-v164.js', 'fair-entry-v164.js', 'standing-entry-v164.js', 'repute-entry-v164.js', 'wish-match-entry-v164.js', 'wish-own-v164.js'];
  const group = (title, files, text = file => readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), head = '') => {
    const code = head + files.map(file => `/* ${file} */\n` + shrink('js', text(file), file)).join('\n;\n') + '\n';
    const name = `lazy/${title}-${createHash('sha256').update(code).digest('hex').slice(0, 10)}.js`;
    if (!existsSync(name) || readFileSync(name, 'utf8') !== code) writeFileSync(name, code);
    map.push([title + '.js', name]);
    stats.push(`${name}: ${files.length} файлов, ${Math.round(code.length / 1024)} КБ`);
    return name;
  };
  accountJs = group('account-v164', account);
  windowsJs = group('windows-v164', windowsOrder, late.body, late.head);
  const version = JSON.parse(readFileSync('release.json', 'utf8')).version;
  let log = { versions: [] };
  try { log = JSON.parse(readFileSync('lazy/manifest.json', 'utf8')); } catch { /* первая сборка: журнала ещё нет */ }
  const versions = keepVersions({ version, files: map.map(([, name]) => name) }, log.versions || []);
  const keep = new Set(versions.flatMap(v => v.files));
  for (const f of readdirSync('lazy')) if (f.endsWith('.js') && !keep.has('lazy/' + f)) unlinkSync('lazy/' + f);
  writeFileSync('lazy/manifest.json', JSON.stringify({ comment: 'Создаётся build.mjs: файлы разделов текущей версии и прежних — 14 дней после их замены (lazy-history-v164.mjs).', versions }, null, 1) + '\n');
  // В странице — только отпечаток: «имя.js=хэш» → lazy/имя-хэш.js (бюджет размера index.html).
  // Стоит до первого скрипта: boot-v156.js берёт отсюда адрес кода кабинета.
  const firstScript = html.indexOf('<script src="./bundle-');
  if (firstScript < 0 || firstScript > html.indexOf('</head>')) throw Error('Нет собранного скрипта в head для списка разделов');
  const calls = collect('.'), wrong = problems('.', calls); // п. 713: функции, которые можно звать из разметки
  if (wrong.length) throw Error('Список функций для разметки неполон:\n' + wrong.join('\n'));
  html = html.slice(0, firstScript) + `<meta name="gimmi-lazy" content="${map.map(([f, n]) => f + '=' + n.slice(-13, -3)).join(' ')}"><meta name="gimmi-calls" content="${calls.names.map(stamp).join('')}">` + html.slice(firstScript);
}
// Content changes in separately loaded scripts must also change the update prompt and lazy URLs.
const digest = createHash('sha256').update(html);
// Служебный сценарий входит в отпечаток исходником sw.src.js: строку VERSION в sw.js сборка пишет сама (ГИММИ 156, AUD-027).
const swVersion = /const VERSION = '[^']*';/;
for(const name of readdirSync('.').filter(f=>f.endsWith('.js') && f!=='sw.js' && !f.startsWith('bundle-')).sort())
  digest.update(name).update(readFileSync(name));
const build = digest.digest('hex').slice(0,16);
{
  const sw = readFileSync('sw.src.js', 'utf8');
  if (!swVersion.test(sw)) throw Error('sw.src.js: нет строки const VERSION');
  writeFileSync('sw.js', sw.replace(swVersion, `const VERSION = 'gimi-pwa-${build}';`));
}
html = html.replace('</head>', '<meta name="gimmi-build" content="'+build+'"></head>');
// ГИММИ 156: номер выпуска для журнала ошибок (diagnostics-v62.js) — из release.json, без ручной правки скриптов.
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="gimmi-version" content="'+JSON.parse(readFileSync('release.json','utf8')).version+'">');
// Редакции показанных при регистрации информационных документов; берём из тех же источников, что у страниц документов.
const signupNotices = Object.fromEntries(JSON.parse(readFileSync('docs-src/docs.json','utf8')).docs
  .filter(d => ['posting-rules','prohibited','recommendations'].includes(d.slug))
  .map(d => [d.slug, d.revision]));
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="gimmi-signup-notices" content="' + encodeURIComponent(JSON.stringify(signupNotices)) + '">');
// 164.3.84 (п. 135): отпечатки встроенных скриптов страницы — вместо 'unsafe-inline'. Считаются последними: дальше html не меняется.
{
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/application\/ld\+json/.test(m[1]));
  if (html.split('%INLINE%').length !== 2 || !inline.length) throw Error('CSP: нет места для отпечатков встроенных скриптов');
  html = html.replace('%INLINE%', () => inline.map(m => "'sha256-" + createHash('sha256').update(m[2]).digest('base64') + "'").join(' '));
}
writeFileSync('index.html', html.replace('<!doctype html>', '<!doctype html><!-- Собрано build.mjs из index.src.html. Не править вручную. -->'));
console.log(stats.join('\n'));
console.log(`index.html: локальных скриптов ${(html.match(/<script src="\.\//g) || []).length}, стилей ${(html.match(/<link rel="stylesheet" href="\.\//g) || []).length} (было ${(source.match(/<script src="\.\//g) || []).length} и ${(source.match(/<link rel="stylesheet" href="\.\//g) || []).length})`);

// 164.3.92 (п. 092): commit в version.json — коммит, из которого собран сайт. Собирает его CI, поэтому номер всегда настоящий.
const release = JSON.parse(readFileSync('release.json', 'utf8'));
if (!html.includes('<meta name="gimmi-version" content="' + release.version + '">')) throw Error('Версия интерфейса отличается от release.json');
const assets = [...html.matchAll(/bundle-\d+-[0-9a-f]{10}\.(?:js|css)/g)].map(m=>m[0]);
// CL2-ADM-09: пять последних выпусков с тремя строками «что изменилось» — из RELEASE_V*.md, для CONTROL.
const releases = (() => {
  const out = [], cmp = (a, b) => a.split('.').map(Number).reduce((r, x, i) => r || x - Number(b.split('.')[i] || 0), 0);
  for (const f of readdirSync('.').filter(n => /^RELEASE_V\d+.*\.md$/.test(n))) {
    let cur = null;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      const h = line.match(/^#{1,2}\s+(.*?(\d+\.\d+\.\d+).*)$/);
      if (h) { cur = { version: h[2], title: h[1].replace(/^ГИММИ\s+/, '').trim(), changes: [] }; out.push(cur); continue; }
      if (/^#{1,2}\s/.test(line)) { cur = null; continue; }
      const b = line.match(/^-\s+(.+)/);
      if (cur && b && cur.changes.length < 3) cur.changes.push(b[1].replace(/`/g, '').slice(0, 160));
    }
  }
  const seen = new Set();
  return out.filter(r => !seen.has(r.version) && seen.add(r.version)).sort((a, b) => cmp(b.version, a.version)).slice(0, 5);
})();
const commit = (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return process.env.GITHUB_SHA || ''; } // собрали из архива без истории git
})();
writeFileSync('version.json', JSON.stringify({...release,commit,build,assets:[...new Set(assets)],releases})+'\n');
// Size report uses actual bytes, including the locally pinned client, not repository totals.
const {gzipSync}=await import('node:zlib');
const size=files=>files.reduce((n,f)=>n+gzipSync(readFileSync(f)).length,0);
const scripts=[...html.matchAll(/<script src="\.\/([^"?]+\.js)/g)].map(m=>m[1]);
// 164.3.57: тёмная тема — отдельная строка отчёта (светлую страницу она не задерживает), бюджет darkCssGz.
const sheets=[...html.matchAll(/<link rel="stylesheet"(?![^>]*data-dark-v164)[^>]*href="\.\/([^"?]+\.css)/g)].map(m=>m[1]);
const darkSheets=[...html.matchAll(/<link rel="stylesheet"[^>]*data-dark-v164[^>]*href="\.\/([^"?]+\.css)/g)].map(m=>m[1]);
// 164.3.78: accountJs — код кабинета, только у вошедшего; к js (загрузка гостя) он прибавляется.
const metrics={build,html:size(['index.html']),js:size(scripts),accountJs:size([accountJs]),windowsJs:size([windowsJs]),css:size(sheets),darkCss:size(darkSheets)};
writeFileSync('performance.json',JSON.stringify(metrics)+'\n');
