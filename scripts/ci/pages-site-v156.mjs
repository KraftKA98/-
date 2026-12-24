// ГИММИ 156 (AUD-007): содержимое сайта для GitHub Pages собирается по списку разрешённых файлов, а не из всего репозитория.
// Служебные папки (supabase/, scripts/, audit/, deploy/, docs-src/, ops/), отчёты *.md, исходник index.src.html,
// скриншоты и файлы сборки на сайт не попадают.
// Защита от поломки: если опубликованный файл упоминает файл репозитория, который не попал в сборку, скрипт падает.
// Запуск: node scripts/ci/pages-site-v156.mjs <папка> (например ../site)
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';
import { builtFiles } from './built-files-v164.mjs';

const out = process.argv[2];
// ГИММИ 157 (CL2-FIX-01): «--jekyll» пишет _config.yml со списком исключений для старой публикации «из ветки»,
// чтобы и она не выкладывала служебные файлы, пока в настройках Pages не выбран источник «GitHub Actions».
const jekyll = out === '--jekyll';
if (!out) { console.error('Укажите папку: node scripts/ci/pages-site-v156.mjs ../site'); process.exit(2); }

// Папки сайта целиком.
const DIRS = ['icon', 'fonts', 'vendor', 'stt', 'prodavcam', 'продавцам', 'biznesu', 'category', 'wish', 'open', 'guide', 'pdf', 'lazy'];
// Файлы в корне: страницы, модули и стили сайта, данные, которые сайт загружает, лицензии.
const ROOT_EXT = new Set(['.html', '.js', '.css', '.ico', '.webmanifest']);
const ROOT_FILES = new Set(['robots.txt', 'sitemap.xml', 'CNAME', 'LICENSE', 'version.json', 'release.json',
  'car-logos.json', 'product-logos.json', 'guide-source.json']);
const ROOT_DENY = /\.src\.(?:html|js)$/; // исходники, из которых build.mjs делает index.html, design.html, brand.html и sw.js

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  .concat(jekyll ? [] : builtFiles(), ['CNAME', 'robots.txt', 'sitemap.xml'].filter(f => existsSync(f))); // 164.3.92 (п. 092): собранных файлов в git нет
const files = [...new Set(tracked)].filter(f => existsSync(f));
const allowed = f => {
  if (f.includes('/')) return DIRS.includes(f.split('/')[0]) && !f.endsWith('.md');
  if (ROOT_DENY.test(f)) return false;
  // Лицензии и описания источников данных публикуются: на них ссылаются опубликованные файлы (атрибуция CC BY-SA и др.).
  return ROOT_FILES.has(f) || ROOT_EXT.has(extname(f)) || /LICENSE.*\.txt$/.test(f) || /(LICENSE|SOURCES|DISCLAIMER)\.md$/.test(f);
};
const publish = files.filter(allowed), skipped = files.filter(f => !allowed(f));
// 164.3.89: новая папка со страницей не должна молча остаться без публикации (так было с open/ — ссылка «Поделиться» вела на 404).
const pages = skipped.filter(f => /^[^/]+\/(.*\/)?index\.html$/.test(f) && !/^(archive|audit|deploy|docs|docs-src|ops|scripts|supabase|\.github)\//.test(f));
if (pages.length) { console.error('Страницы есть в репозитории, но не попадут на сайт — добавь папку в DIRS: ' + pages.join(', ')); process.exit(1); }
if (jekyll) {
  // ГИММИ 158 (AUDIT-013): Jekyll исключает всё, что НАЧИНАЕТСЯ с записи списка: «docs» убирал и docs.html, «ops» — ops-admin-v151.js,
  // «archive» — archives-protection.js. Папки пишутся со слешем («docs/»), а проверка ниже ловит любое такое совпадение.
  const top = [...new Set(skipped.map(f => f.includes('/') && !DIRS.includes(f.split('/')[0]) ? f.split('/')[0] + '/' : f))].filter(f => f !== '_config.yml').sort();
  const clash = publish.filter(f => top.some(t => f.startsWith(t)));
  if (clash.length) { console.error('Исключение Jekyll задевает файлы сайта: ' + clash.join(', ')); process.exit(1); }
  const want = '# ГИММИ 157 (CL2-FIX-01): создано scripts/ci/pages-site-v156.mjs --jekyll, вручную не править.\n'
    + '# Публикация «из ветки» не выкладывает служебные файлы. Основной путь — Deploy Pages v151 (Source = GitHub Actions).\n'
    + 'exclude:\n' + top.map(f => '  - ' + JSON.stringify(f)).join('\n') + '\n';
  const have = existsSync('_config.yml') ? readFileSync('_config.yml', 'utf8') : '';
  if (process.argv[3] === '--check') {
    if (have !== want) { console.error('_config.yml устарел: node scripts/ci/pages-site-v156.mjs --jekyll'); process.exit(1); }
    console.log('_config.yml актуален: исключено ' + top.length); process.exit(0);
  }
  writeFileSync('_config.yml', want); console.log('_config.yml: исключено ' + top.length); process.exit(0);
}

rmSync(out, { recursive: true, force: true });
for (const f of publish) { mkdirSync(join(out, dirname(f)), { recursive: true }); copyFileSync(f, join(out, f)); }
writeFileSync(join(out, '.nojekyll'), '');

// Проверка: опубликованный текст не должен ссылаться на неопубликованный файл сайта.
const text = publish.filter(f => /\.(html|js|css|webmanifest|json|xml)$/.test(f) && !f.startsWith('stt/transformers'))
  .map(f => readFileSync(f, 'utf8')).join('\n');
const SERVICE = /^(supabase|scripts|audit|deploy|docs-src|ops|\.github)\/|^[A-Z_\d]+\.md$|^(package(-lock)?\.json|build[\w-]*\.mjs|[\w-]+\.src\.(html|js)|\.gitignore|seo-report\.json|performance\.json)$/;
const missing = skipped.filter(f => !SERVICE.test(f)).filter(f => {
  const name = basename(f);
  return name.length > 4 && (text.includes('./' + f) || text.includes('"' + f + '"') || text.includes("'" + f + "'") || text.includes('/' + name + '"') || text.includes("/" + name + "'"));
});
if (!existsSync(join(out, 'index.html'))) missing.push('index.html (сначала node build.mjs)');
else {
  // 164.3.92 (п. 092): сборка идёт прямо перед публикацией — убеждаемся, что все её файлы попали на сайт.
  const page = readFileSync(join(out, 'index.html'), 'utf8'), lazy = (page.match(/<meta name="gimmi-lazy" content="([^"]*)">/) || ['', ''])[1];
  const need = ['sw.js', 'version.json', 'design.html', 'brand.html', 'lazy/manifest.json', ...(page.match(/bundle-\d+-[0-9a-f]{10}\.(?:js|css)/g) || []),
    ...lazy.split(' ').filter(Boolean).map(x => 'lazy/' + x.replace(/\.js=/, '-') + '.js')];
  if (!lazy) missing.push('список разделов (meta gimmi-lazy)');
  for (const f of new Set(need)) if (!existsSync(join(out, f))) missing.push(f + ' (собранный файл)');
}
console.log(`На сайт: ${publish.length} файлов; не публикуются: ${skipped.length} (служебные папки, отчёты, исходники, скриншоты).`);
if (missing.length) { console.error('Сайт ссылается на файлы, которых нет в списке публикации:\n  ' + missing.join('\n  ')); process.exit(1); }
