// Новый аудит, п. 722: откат «на предыдущую» отсчитывается от версии на сайте. Временный репозиторий, без сети.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname, SCRIPT = ROOT + 'scripts/ci/rollback-target-v164.mjs', box = mkdtempSync(join(tmpdir(), 'gimmi-rollback-'));
const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: box, stdio: ['ignore', 'pipe', 'ignore'] });
const commit = (version, tag) => { writeFileSync(join(box, 'release.json'), JSON.stringify({ version })); git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', version); if (tag) git('tag', 'release/' + version); };
const pick = (live, target = 'previous') => { const r = spawnSync('node', [SCRIPT, target], { cwd: box, encoding: 'utf8', env: { ...process.env, LIVE: live } }); return { code: r.status, out: r.stdout.trim(), err: r.stderr }; };
try {
  git('init', '-q', '-b', 'main');
  for (const v of ['164.3.9', '164.3.99', '164.3.113', '164.3.114', '164.3.115']) commit(v, true);
  assert.equal(pick('164.3.115').out, 'release/164.3.114', 'обычный случай: вершина с меткой, она же на сайте');
  commit('164.3.116', false);
  assert.equal(pick('164.3.115').out, 'release/164.3.114', 'поверх плохой версии — правка без метки: плохую версию не предлагаем');
  assert.equal(pick('164.3.116').out, 'release/164.3.115', 'на сайте версия без метки: ближайшая метка ниже неё');
  commit('164.3.114', false); // так выглядит main после отката
  assert.equal(pick('164.3.114').out, 'release/164.3.113', 'второе нажатие после отката ведёт ещё на версию ниже');
  assert.equal(pick('164.3.99').out, 'release/164.3.9', 'версии сравниваются числами, а не буквами');
  for (const live of ['', 'не версия']) { const r = pick(live); assert.ok(r.code === 1 && !r.out && /Укажи target вручную/.test(r.err), 'сайт не ответил: остановка, а не догадка'); }
  { const r = pick('164.3.9'); assert.ok(r.code === 1 && /Нет метки/.test(r.err)); }
  { const r = pick('164.3.115', 'release/164.3.115'); assert.ok(r.code === 1 && !r.out && /и так на сайте/.test(r.err), 'выбрана версия с сайта — ошибка'); }
  assert.equal(pick('164.3.115', 'release/164.3.99').out, 'release/164.3.99', 'ручной выбор остаётся');
  assert.equal(pick('', 'release/164.3.99').out, 'release/164.3.99', 'ручной выбор работает и без ответа сайта');
  const flow = readFileSync(ROOT + '.github/workflows/rollback-v151.yml', 'utf8');
  assert.ok(/TARGET=\$\(node scripts\/ci\/rollback-target-v164\.mjs "\$TARGET"\)/.test(flow) && !/HEADTAGS/.test(flow), 'задача отката выбирает версию этим сценарием');
  /* Аудит 119, п. 861: после отката — полная проверка кода и отметка «это откат» в version.json. Шаги берём из самой задачи. */
  const check = flow.slice(flow.indexOf('- name: Запустить полную проверку кода'));
  assert.ok(flow.indexOf('- name: Запустить полную проверку кода') > flow.indexOf('- name: Опубликовать откат') && /if: \$\{\{ !inputs\.dry_run \}\}/.test(check) && /ci-v151\.yml\/dispatches" -f ref=main/.test(check), 'откат сам запускает «CI v151»; учебный — нет');
  assert.ok(/\n  workflow_dispatch:/.test(readFileSync(ROOT + '.github/workflows/ci-v151.yml', 'utf8')), '«CI v151» можно запустить вручную');
  const deploy = readFileSync(ROOT + '.github/workflows/deploy-pages-v151.yml', 'utf8'), lines = deploy.split('\n').map(x => x.trim());
  const from = lines.findIndex(x => x.startsWith('KEPT=$(curl')), step = lines.slice(from, lines.findIndex((x, i) => i > from && x.startsWith('echo "mark=')) + 1).join('\n');
  const mark = (rollback, next, live) => {
    const out = join(box, 'out.txt'); writeFileSync(out, '');
    const r = spawnSync('bash', ['-e', '-c', 'curl() { [ -n "$ANSWER" ] || return 22; printf %s "$ANSWER"; }\n' + step], { env: { ...process.env, ROLLBACK: rollback, NEW: next, SITE: 'x', ANSWER: live ? JSON.stringify(live) : '', GITHUB_OUTPUT: out }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return readFileSync(out, 'utf8').trim();
  };
  assert.equal(mark('true', '164.3.118', { version: '164.3.119' }), 'mark=true', 'ручной откат ставит отметку');
  assert.equal(mark('', '164.3.118', { version: '164.3.118', rollback: true }), 'mark=true', 'публикация по расписанию той же версии отметку сохраняет');
  assert.equal(mark('', '164.3.120', { version: '164.3.118', rollback: true }), 'mark=false', 'следующий выпуск выходит без отметки');
  assert.equal(mark('false', '164.3.118', { version: '164.3.118' }), 'mark=false', 'обычная публикация — без отметки');
  assert.equal(mark('', '164.3.118', null), 'mark=false', 'сайт не ответил — отметку не выдумываем');
  const write = lines.find(x => x.startsWith('if [ "$MARK" = "true" ]')).replaceAll('../site/version.json', join(box, 'version.json')), file = { version: '164.3.118', build: '0123456789abcdef', assets: ['bundle-1-0123456789.js'] };
  for (const [value, want] of [['true', { ...file, rollback: true }], ['false', file]]) {
    writeFileSync(join(box, 'version.json'), JSON.stringify(file) + '\n');
    const r = spawnSync('bash', ['-e', '-c', write], { env: { ...process.env, MARK: value }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(readFileSync(join(box, 'version.json'), 'utf8')), want, 'отметка дописана в готовый файл: ' + value);
  }
  console.log('rollback_target_v164: все проверки пройдены');
} finally { rmSync(box, { recursive: true, force: true }); }
