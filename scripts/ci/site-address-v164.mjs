// MIG-014: адрес сайта и адрес сервера записаны только в перечисленных местах; новое место — ошибка проверки.
//   node scripts/ci/site-address-v164.mjs                        — исходники репозитория
//   node scripts/ci/site-address-v164.mjs --built <папка> <имя узла>  — готовый сайт не содержит прежнего узла (пробная сборка)
// Список ниже — он же «что поменять при смене адреса» внутри репозитория; настройки вне его — docs/move.md.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PAGES = 'kraftka98.github.io', SERVER = 'vpgzqrwjttyasympoxjm', DOMAIN = /https?:\/\/(?:www\.)?(?:xn--c1akap\.xn--p1ai|гими\.рф)/i;
export const ALLOWED = {
  // Поменять при переезде
  'site.config.json': 'адрес сайта — главное место',
  'config.js': 'адрес сервера — главное место; сюда же moved: true',
  'supabase/functions/_shared/cors.ts': 'запасные значения: важнее секреты функций HOCHU_SITE_URL и SITE_ORIGINS',
  'supabase/functions/gimi-go-v148/index.ts': 'запасное значение: важнее секрет HOCHU_SITE_URL',
  'supabase/functions/gimi-alice-v146/alice-core.mjs': 'запасное значение: важнее ALICE_SITE_URL или HOCHU_SITE_URL',
  'supabase/functions/gimmi-integrations-v151/adapters.mjs': 'запасное значение: важнее redirect_uri в настройке интеграции amoCRM; адрес меняется и в кабинете amoCRM',
  '.github/workflows/backup-weekly-v156.yml': 'откуда скачиваются файлы для копии',
  'control-v156.js': 'ссылка в кабинет Supabase из панели владельца',
  'scripts/supabase-drift-v151.mjs': 'запасное значение: важнее SUPABASE_PROJECT_REF',
  'ops/enable-leaked-password-protection.mjs': 'запасное значение: важнее GIMI_PROJECT_REF',
  // Менять не нужно: подставляется при сборке или это запись о прошлом
  'docs-src/docs.json': 'адрес, под который написаны тексты документов: build-docs.mjs меняет его на адрес сборки',
  'docs-src/publicity.html': 'build-docs.mjs подставляет адрес сборки; смена адреса — новая редакция документа',
  'scripts/csp-v164.mjs': 'образец: заменяется адресом из config.js',
  'deploy/regru/.htaccess': 'образец политики: scripts/csp-v164.mjs подставляет адрес из config.js',
  'deploy/regru/csp.txt': 'образец политики: scripts/csp-v164.mjs подставляет адрес из config.js',
  'supabase/functions/deployed.lock.json': 'отпечатки функций действующего проекта',
  'scripts/ci/site-address-v164.mjs': 'эта проверка'
};
// Не код: история, тесты, описания; страницы ниже собираются заново при каждой публикации.
const SKIP = /^(supabase\/(tests|migrations|rollback|schema)\/|docs\/|archive\/|audit\/|pdf\/|category\/|open\/|guide\/|prodavcam\/|biznesu\/|wish\/)|\.md$|^(robots\.txt|sitemap\.xml)$/;
const built = name => { try { return JSON.parse(readFileSync('docs-src/docs.json', 'utf8')).docs.some(d => d.slug + '.html' === name) || name === 'docs.html'; } catch { return false; } };

export function strangers(files, read) {
  const found = [], used = new Set();
  for (const name of files) {
    if (SKIP.test(name) || built(name)) continue;
    const text = read(name);
    if (!text.includes(PAGES) && !text.includes(SERVER) && !DOMAIN.test(text)) continue;
    if (ALLOWED[name]) used.add(name); else found.push(name);
  }
  return { found, stale: Object.keys(ALLOWED).filter(name => !used.has(name)) };
}

if (process.argv[1]?.endsWith('site-address-v164.mjs')) {
  const [mode, dir, host] = process.argv.slice(2), TEXT = /\.(html|js|mjs|cjs|ts|css|json|txt|xml|yml|py|sh|webmanifest)$|(^|\/)(\.htaccess|LICENSE|CNAME)$/;
  let bad = [];
  if (mode === '--built') {
    if (!dir || !host) { console.error('Нужны папка и имя прежнего узла'); process.exit(2); }
    bad = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name))
      .filter(f => TEXT.test(f) && readFileSync(f, 'utf8').includes(host)).map(f => 'в готовом сайте остался прежний адрес: ' + f);
  } else {
    const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { encoding: 'utf8' }).split('\0').filter(f => f && TEXT.test(f));
    const r = strangers(files, f => { try { return readFileSync(f, 'utf8'); } catch { return ''; } });
    bad = [...r.found.map(f => `адрес вписан в новом месте: ${f} — возьми его из site.config.json, config.js или секрета функции`), ...r.stale.map(f => `в списке лишнее место: ${f} — адреса там уже нет`)];
  }
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log('Адреса: посторонних мест нет.');
}
