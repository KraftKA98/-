// Новый аудит, п. 712: уязвимости библиотек, которых нет в package.json и которых поэтому не видят Dependabot и npm audit:
// готовые файлы на сайте (vendor/, stt/) и библиотеки серверных функций (npm:… в supabase/functions). Раз в неделю —
// .github/workflows/vendor-audit-v164.yml.
//   node scripts/ci/vendor-audit-v164.mjs [--report <файл>]
// Коды: 0 — чисто; 1 — есть «high» / «critical» или файл не совпал с пакетом npm; 2 — проверить не удалось (это не «чисто»).
// Наружу (registry.npmjs.org) уходят только имена и версии открытых пакетов: проверка идёт в пустой временной папке, без
// названия проекта, его файлов и ключей. Неприменимые случаи — vendor-audit-v164.json, с причиной и сроком.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOME = new URL('../../', import.meta.url).pathname;
/* Что проверять: { file, name, version, same: [[файл сайта, файл в пакете]] }. pinned: false — версия в коде не закреплена. */
export function collect(root = HOME) {
  const out = [], read = f => readFileSync(join(root, f), 'utf8');
  for (const f of readdirSync(join(root, 'vendor'))) {
    const m = f.match(/^supabase-js-(\d+\.\d+\.\d+)\.js$/);
    if (m) out.push({ file: 'vendor/' + f, name: '@supabase/supabase-js', version: m[1], pinned: true, same: [['vendor/' + f, 'dist/umd/supabase.js']] });
    else if (f.endsWith('.js')) throw Error(`vendor/${f}: не знаю, какой это пакет npm, — впиши его в scripts/ci/vendor-audit-v164.mjs`);
  }
  const stt = JSON.parse(read('stt/DEPENDENCIES.json')), min = `stt/transformers-${stt.transformers.version}.min.js`, ort = Object.keys(stt.files).filter(f => f.startsWith('ort-'));
  out.push({ file: min, name: '@huggingface/transformers', version: stt.transformers.version, pinned: true, same: [[min, 'dist/transformers.min.js'], ...ort.map(f => ['stt/' + f, 'dist/' + f])] });
  out.push({ file: 'stt/' + ort[0], name: 'onnxruntime-web', version: stt['onnxruntime-web'].version, pinned: true, same: [] });
  const dir = join(root, 'supabase/functions'), seen = new Map();
  for (const f of readdirSync(dir, { recursive: true }).map(String).filter(f => /\.(ts|js|mjs|json)$/.test(f) && !f.includes('node_modules')).sort())
    for (const m of read('supabase/functions/' + f).matchAll(/npm:(@[\w.-]+\/[\w.-]+|[\w.-]+)(?:@([^/'"`\s]+))?/g)) {
      const version = m[2] || 'latest', key = m[1] + '@' + version;
      if (!seen.has(key)) seen.set(key, { files: [], name: m[1], version, pinned: /^\d+\.\d+\.\d+/.test(version), same: [] });
      const x = seen.get(key); if (!x.files.includes(f)) x.files.push(f);
    }
  for (const { files, ...x } of seen.values()) out.push({ file: files.map(f => 'supabase/functions/' + f).join(', '), ...x });
  return out;
}
/* Ответ npm audit → предупреждения «high» и «critical» с адресом описания (без производных строк). */
export const serious = report => Object.entries(report.vulnerabilities || {}).flatMap(([part, v]) => (v.via || []).filter(a => a.url && /^(high|critical)$/.test(a.severity)).map(a => ({ part, severity: a.severity, title: a.title, url: a.url })));
export function sort(lib, found, exceptions, today) {
  const why = a => exceptions.find(e => e.file === lib.file && e.package === a.part), alarm = [], known = [];
  for (const a of found) (why(a) && why(a).reason && why(a).until >= today ? known : alarm).push(a);
  return { alarm, known };
}
/* jsDelivr дописывает к файлу пакета своё примечание, а git убирает пробелы в концах строк — сравниваем без них. */
const plain = (file, body) => /\.wasm$/.test(file) ? body : Buffer.from(body.toString('utf8').replace(/^\/\*\*\n \* Skipped minification[\s\S]*?\*\/\n/, '').replace(/[ \t]+$/gm, '').trim());
export const print = (file, body) => createHash('sha256').update(plain(file, body)).digest('hex');

/* Чужие настройки npm (ключи, свой сервер пакетов) сюда не попадают: пустой .npmrc и только нужные переменные. */
const env = home => ({ PATH: process.env.PATH, HOME: home, npm_config_userconfig: join(home, '.npmrc'), npm_config_update_notifier: 'false', npm_config_registry: 'https://registry.npmjs.org/', ...Object.fromEntries(['HTTPS_PROXY', 'https_proxy', 'NODE_EXTRA_CA_CERTS', 'NO_PROXY'].filter(k => process.env[k]).map(k => [k, process.env[k]])) });
function audit(lib) {
  const box = mkdtempSync(join(tmpdir(), 'lib-'));
  const npm = (...args) => { const r = spawnSync('npm', args, { cwd: box, env: env(box), encoding: 'utf8', maxBuffer: 64e6, timeout: 180000 }); return { code: r.status, out: r.stdout || '', err: r.stderr || '' }; };
  try {
    writeFileSync(join(box, 'package.json'), JSON.stringify({ private: true, dependencies: { [lib.name]: lib.version } }));
    const lock = npm('install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund');
    if (lock.code !== 0) throw Error('npm install: ' + lock.err.slice(0, 300));
    const real = JSON.parse(readFileSync(join(box, 'package-lock.json'), 'utf8')).packages['node_modules/' + lib.name].version;
    let report; try { report = JSON.parse(npm('audit', '--json', '--omit=dev').out); } catch { report = {}; }
    if (!report.auditReportVersion || !report.metadata) throw Error('база уязвимостей не ответила: ' + JSON.stringify(report).slice(0, 200));
    const differ = [];
    if (lib.same.length) {
      const pack = npm('pack', `${lib.name}@${lib.version}`, '--ignore-scripts', '--silent');
      if (pack.code !== 0) throw Error('npm pack: ' + pack.err.slice(0, 300));
      execFileSync('tar', ['-xzf', pack.out.trim().split('\n').pop()], { cwd: box });
      for (const [ours, theirs] of lib.same) {
        const at = join(box, 'package', theirs);
        if (!existsSync(at) || print(ours, readFileSync(at)) !== print(ours, readFileSync(join(HOME, ours)))) differ.push(ours);
      }
    }
    return { real, found: serious(report), differ };
  } finally { rmSync(box, { recursive: true, force: true }); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const today = new Date().toISOString().slice(0, 10), { exceptions } = JSON.parse(readFileSync(new URL('./vendor-audit-v164.json', import.meta.url), 'utf8'));
  const good = [], bad = [], broken = [];
  for (const lib of collect()) {
    const label = `${lib.name}@${lib.version}`;
    try {
      const { real, found, differ } = audit(lib), { alarm, known } = sort(lib, found, exceptions, today);
      for (const a of alarm) bad.push(`- **${a.severity}** · ${label}${a.part === lib.name ? '' : `, внутри ${a.part}`} — ${a.title} (${a.url}). Файл: ${lib.file}`);
      for (const f of differ) bad.push(`- **файл не совпал с пакетом npm** · ${label}. Файл: ${f}`);
      good.push(`- ${label}${lib.pinned ? '' : ` (версия в коде не закреплена, сейчас это ${real})`}: ${alarm.length || differ.length ? 'есть замечания' : 'чисто'}${known.length ? `, неприменимых предупреждений ${known.length}` : ''}`);
    } catch (error) { broken.push(`- ${label}: ${error.message}`); }
  }
  const text = [bad.length ? '### Нужно обновить\n' + bad.join('\n') : '', broken.length ? '### Проверить не удалось\n' + broken.join('\n') : '', '### Проверено\n' + good.join('\n')].filter(Boolean).join('\n\n');
  console.log(text);
  const at = process.argv.indexOf('--report'); if (at > 0) writeFileSync(process.argv[at + 1], text + '\n');
  process.exit(bad.length ? 1 : broken.length ? 2 : 0);
}
