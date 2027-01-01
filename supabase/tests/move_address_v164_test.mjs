// MIG-014, MIG-021: адрес сайта — в одном месте. Пробная сборка с вымышленным адресом проходит все проверки страниц,
// и прежнего адреса в готовом сайте нет. Сеть не нужна, рабочая папка не меняется.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ALLOWED, strangers } from '../../scripts/ci/site-address-v164.mjs';

const run = (args, options = {}) => { const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1e8, ...options }); return { code: r.status, log: (r.stdout + r.stderr).slice(-2000) }; };
let r = run(['scripts/ci/site-address-v164.mjs']);
assert.equal(r.code, 0, r.log);
console.log('ok: адрес сайта и сервера записан только в перечисленных местах (' + Object.keys(ALLOWED).length + ')');
for (const line of ["const S='https://kraftka98.github.io/-/'", 'https://гими.рф/x', 'https://vpgzqrwjttyasympoxjm.supabase.co'])
  assert.deepEqual(strangers(['new-module.js'], () => line).found, ['new-module.js'], line);
assert.deepEqual(strangers(['new-module.js'], () => 'почта гими@гими.рф').found, []);
console.log('ok: адрес в новом модуле — отказ, почта поддержки адресом сайта не считается');

const dir = mkdtempSync(join(tmpdir(), 'gimmi-address-')), site = join(dir, 'repo'), out = join(dir, 'site');
try {
  for (const f of execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\0')) {
    if (!f || /^(supabase\/(?!functions|migrations)|docs\/(?!data-registry)|audit\/)/.test(f)) continue;
    mkdirSync(dirname(join(site, f)), { recursive: true });
    try { cpSync(f, join(site, f)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const git = (...a) => execFileSync('git', a, { cwd: site, stdio: 'ignore' });
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t.invalid', 'commit', '-qm', 't');
  symlinkSync(dirname(dirname(createRequire(import.meta.url).resolve('esbuild/package.json'))), join(site, 'node_modules'));
  // Сервер тоже вымышленный: сборка не должна обращаться ни к прежнему сайту, ни к рабочей базе.
  writeFileSync(join(site, 'config.js'), readFileSync(join(site, 'config.js'), 'utf8').replace(/https:\/\/[a-z]+\.supabase\.co/, 'https://api.example.invalid'));
  // SEO-001: метки подтверждения берутся из site.config.json; чужой текст вместо кода сборка не принимает.
  const config = code => writeFileSync(join(site, 'site.config.json'), JSON.stringify({ ...JSON.parse(readFileSync('site.config.json', 'utf8')), verification: { yandex: code, google: 'Google_code-123=' } }));
  const env = { ...process.env, SITE_URL: 'https://example.invalid/' }, opts = { cwd: site, env };
  config('<meta name="yandex-verification" content="abc">');
  r = run(['build.mjs'], opts); assert.notEqual(r.code, 0); assert.match(r.log, /только код из content/);
  config('0123456789abcdef');
  for (const step of [['build-docs.mjs'], ['build.mjs'], ['build-seo.mjs', '--withhold-wishes'], ['scripts/ci/seo-audit.mjs'], ['scripts/ci/pages-site-v156.mjs', out]]) {
    r = run(step, opts);
    assert.equal(r.code, 0, step.join(' ') + '\n' + r.log);
  }
  console.log('ok: сборка документов, сайта и страниц для поиска и их проверка проходят с вымышленным адресом');
  for (const host of ['kraftka98.github.io', 'vpgzqrwjttyasympoxjm.supabase.co']) {
    r = run(['scripts/ci/site-address-v164.mjs', '--built', out, host]);
    assert.equal(r.code, 0, r.log);
  }
  assert.match(readFileSync(join(out, 'publicity.html'), 'utf8'), /https:\/\/example\.invalid\/wish\//);
  assert.equal(readFileSync(join(out, 'CNAME'), 'utf8').trim(), 'example.invalid');
  console.log('ok: прежних адресов сайта и сервера в готовом сайте нет, в согласии — новый адрес');
  const home = readFileSync(join(out, 'index.html'), 'utf8');
  assert(home.includes('<meta name="yandex-verification" content="0123456789abcdef"><meta name="google-site-verification" content="Google_code-123=">'));
  assert(!/yandex-verification|google-site-verification/.test(readFileSync('index.html', 'utf8')), 'без кода меток нет');
  console.log('ok: метки подтверждения для поиска — из настройки, по умолчанию их нет');
  // SEO-008: текст раздела показывается и открывается поиску только при двух условиях: флаг сборки и on: true.
  const texts = join(site, 'docs-src/category-texts.json'), plan = JSON.parse(readFileSync(texts, 'utf8')), page = () => readFileSync(join(site, 'category/uslugi/index.html'), 'utf8'), map = () => readFileSync(join(site, 'sitemap.xml'), 'utf8');
  const seo = flag => { r = run(['build-seo.mjs', '--withhold-wishes'], { ...opts, env: { ...env, GIMMI_EDITORIAL_INDEX: flag } }); assert.equal(r.code, 0, r.log); };
  const text = plan.sections['Услуги'].text[0].slice(0, 40);
  seo('1'); assert(!page().includes(text) && /noindex/.test(page()) && !map().includes('/category/'));
  plan.sections['Услуги'].on = true; writeFileSync(texts, JSON.stringify(plan));
  seo(''); assert(!page().includes(text) && !map().includes('/category/'));
  seo('1'); assert(page().includes(text) && !/noindex/.test(page()) && map().includes('/category/uslugi/<') && map().includes('/category/<') && !map().includes('/category/mebel/'));
  console.log('ok: тексты разделов выключены; включаются только флагом сборки на своём домене и отметкой у раздела');
} finally { rmSync(dir, { recursive: true, force: true }); }
