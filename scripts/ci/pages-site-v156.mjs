// ГИММИ 156 (AUD-007): содержимое сайта для GitHub Pages собирается по списку разрешённых файлов, а не из всего репозитория.
// Служебные папки (supabase/, scripts/, audit/, deploy/, docs-src/, ops/), отчёты *.md, исходник index.src.html,
// скриншоты и файлы сборки на сайт не попадают.
// Защита от поломки: если опубликованный файл упоминает файл репозитория, который не попал в сборку, скрипт падает.
// Запуск: node scripts/ci/pages-site-v156.mjs <папка> (например ../site)
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';

const out = process.argv[2];
if (!out) { console.error('Укажите папку: node scripts/ci/pages-site-v156.mjs ../site'); process.exit(2); }

// Папки сайта целиком.
const DIRS = ['icon', 'fonts', 'vendor', 'stt', 'prodavcam', 'продавцам', 'biznesu', 'category', 'wish', 'guide', 'pdf'];
// Файлы в корне: страницы, модули и стили сайта, данные, которые сайт загружает, лицензии.
const ROOT_EXT = new Set(['.html', '.js', '.css', '.ico', '.webmanifest']);
const ROOT_FILES = new Set(['robots.txt', 'sitemap.xml', 'CNAME', 'LICENSE', 'version.json', 'release.json',
  'car-logos.json', 'product-logos.json', 'guide-source.json']);
const ROOT_DENY = new Set(['index.src.html']);

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  .concat(['index.html', 'version.json', 'CNAME', 'robots.txt', 'sitemap.xml'].filter(f => existsSync(f)));
const files = [...new Set(tracked)].filter(f => existsSync(f));
const allowed = f => {
  if (f.includes('/')) return DIRS.includes(f.split('/')[0]) && !f.endsWith('.md');
  if (ROOT_DENY.has(f)) return false;
  // Лицензии и описания источников данных публикуются: на них ссылаются опубликованные файлы (атрибуция CC BY-SA и др.).
  return ROOT_FILES.has(f) || ROOT_EXT.has(extname(f)) || /LICENSE.*\.txt$/.test(f) || /(LICENSE|SOURCES|DISCLAIMER)\.md$/.test(f);
};
const publish = files.filter(allowed), skipped = files.filter(f => !allowed(f));

rmSync(out, { recursive: true, force: true });
for (const f of publish) { mkdirSync(join(out, dirname(f)), { recursive: true }); copyFileSync(f, join(out, f)); }
writeFileSync(join(out, '.nojekyll'), '');

// Проверка: опубликованный текст не должен ссылаться на неопубликованный файл сайта.
const text = publish.filter(f => /\.(html|js|css|webmanifest|json|xml)$/.test(f) && !f.startsWith('stt/transformers'))
  .map(f => readFileSync(f, 'utf8')).join('\n');
const SERVICE = /^(supabase|scripts|audit|deploy|docs-src|ops|\.github)\/|^[A-Z_\d]+\.md$|^(package(-lock)?\.json|build[\w-]*\.mjs|index\.src\.html|\.gitignore|seo-report\.json|performance\.json)$/;
const missing = skipped.filter(f => !SERVICE.test(f)).filter(f => {
  const name = basename(f);
  return name.length > 4 && (text.includes('./' + f) || text.includes('"' + f + '"') || text.includes("'" + f + "'") || text.includes('/' + name + '"') || text.includes("/" + name + "'"));
});
if (!existsSync(join(out, 'index.html'))) missing.push('index.html (сначала node build.mjs)');
console.log(`На сайт: ${publish.length} файлов; не публикуются: ${skipped.length} (служебные папки, отчёты, исходники, скриншоты).`);
if (missing.length) { console.error('Сайт ссылается на файлы, которых нет в списке публикации:\n  ' + missing.join('\n  ')); process.exit(1); }
