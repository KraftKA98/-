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
  const env = { ...process.env, SITE_URL: 'https://example.invalid/' }, opts = { cwd: site, env };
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
} finally { rmSync(dir, { recursive: true, force: true }); }
