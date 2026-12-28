// Новый аудит, п. 722: к какой версии откатывать сайт. Точка отсчёта — версия, которую сейчас видят люди (version.json на сайте),
// а не последняя правка в main: метка release/<версия> ставится только после зелёной проверки, и «предыдущей от вершины» могла
// оказаться сама плохая версия. previous — ближайшая метка ниже версии сайта; повторный откат идёт ещё на версию ниже.
//   node scripts/ci/rollback-target-v164.mjs <previous | ветка, метка или коммит>   → печатает, что взять
//   LIVE=<версия> — вместо запроса к сайту (тест); LIVE='' — сайт не ответил.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const stop = text => { console.error('::error::' + text); process.exit(1); };
const parts = v => v.split('.').map(Number);
export const below = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
const OK = /^\d+(\.\d+)+$/;

async function live() {
  if (process.env.LIVE !== undefined) return process.env.LIVE;
  const { site } = JSON.parse(readFileSync('site.config.json', 'utf8'));
  /* Метка времени в адресе — мимо кэша GitHub Pages: он отдаёт прежний ответ до десяти минут. */
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(new URL('version.json?t=' + Date.now(), site), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (res.ok) return String((await res.json()).version || '');
    } catch { /* ignore: сайт не ответил — ещё попытка */ }
    await new Promise(done => setTimeout(done, 3000));
  }
  return '';
}

const wanted = process.argv[2] || 'previous', now = await live(), known = OK.test(now);
let target = wanted;
if (wanted === 'previous') {
  if (!known) stop('Не удалось узнать версию на сайте (version.json). Укажи target вручную, например release/164.3.114.');
  const tags = git('tag', '-l', 'release/*').split('\n').map(t => t.slice('release/'.length)).filter(v => OK.test(v) && below(v, now)).sort((a, b) => (below(a, b) ? 1 : -1));
  if (!tags.length) stop(`Нет метки release/* ниже версии сайта ${now}. Укажи target вручную.`);
  target = 'release/' + tags[0];
}
let version = '';
for (const ref of ['origin/' + target, target]) try { version = JSON.parse(git('show', ref + ':release.json')).version; break; } catch { /* ignore: такой ссылки нет — пробуем следующую */ }
if (known && version === now) stop(`Выбрана версия ${version} — она и так на сайте, откат ничего не изменит. Укажи версию старше.`);
console.error(known ? `На сайте ${now}, выбрано ${target}${version ? ' (' + version + ')' : ''}` : `::warning::Версию на сайте узнать не удалось, беру указанное: ${target}`);
console.log(target);
