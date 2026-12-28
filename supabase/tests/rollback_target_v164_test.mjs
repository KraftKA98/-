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
  console.log('rollback_target_v164: все проверки пройдены');
} finally { rmSync(box, { recursive: true, force: true }); }
