// ГИММИ 164.3.92 (аудит, п. 092): собранных файлов в репозитории нет, сайт собирает «Deploy Pages v151». Без сети.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtFiles, isBuilt } from '../../scripts/ci/built-files-v164.mjs';
import { fetcher, history, intact, KEEP_DAYS, keepVersions, NET_LOST_MAX, VERSIONS_MAX } from '../../scripts/ci/lazy-history-v164.mjs';

process.chdir(new URL('../../', import.meta.url).pathname);
let passed = 0;
const ok = (name, value, detail) => { assert.ok(value, name + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); passed++; console.log('ok   ' + name); };
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

// Production bundle must preserve all runtime keys exactly, while source provenance remains intact.
for (const [file, name, keys] of [['car-brands.js','carBrandDirectory',['name','slug']],['product-brands.js','productBrandDirectory',['name','id','groups']]]) {
  const source = readFileSync(file, 'utf8'), full = runInNewContext(source + '\n' + name, Object.create(null));
  // Справочник марок — в коде окон (PERF-005); где бы он ни лежал, собранные данные те же.
  const bundle = [...readdirSync('.').filter(f => /^bundle-.*\.js$/.test(f)), ...JSON.parse(readFileSync('lazy/manifest.json', 'utf8')).versions[0].files].map(f => readFileSync(f,'utf8')).find(s => s.includes('/* '+file+' */'));
  assert.ok(bundle, file);
  const section = bundle.split('/* '+file+' */')[1].split(/\/\* [\w.-]+\.js \*\//)[0];
  const actual = runInNewContext(section + '\n' + name, Object.create(null));
  ok('каталог брендов: все нужные поля и порядок совпадают ('+file+')', JSON.stringify(actual) === JSON.stringify(full.map(r => Object.fromEntries(keys.map(k => [k,r[k]])))));
  ok('исходные сведения о происхождении сохранены ('+file+')', full.every(r => Object.hasOwn(r, 'source')));
}
ok('собранных файлов нет в git', !git('ls-files').split('\n').some(isBuilt));
ok('исходники не считаются собранными', !['index.src.html', 'design.src.html', 'brand.src.html', 'sw.src.js', 'release.json', 'config.js', 'core-helpers-v156.js', '404.html', 'offline.html'].some(isBuilt));
ok('сборка создала страницу, служебный сценарий, стили, скрипты и разделы', ['index.html', 'design.html', 'brand.html', 'sw.js', 'version.json', 'performance.json', 'lazy/manifest.json'].every(f => builtFiles().includes(f)) && builtFiles().filter(f => /^bundle-/.test(f)).length >= 6);
const version = JSON.parse(readFileSync('version.json', 'utf8')), release = JSON.parse(readFileSync('release.json', 'utf8'));
ok('version.json называет коммит, из которого собран сайт', version.commit === git('rev-parse', 'HEAD').trim() && !('commit' in release), version.commit);
ok('sw.js собран из sw.src.js с номером сборки', readFileSync('sw.js', 'utf8') === readFileSync('sw.src.js', 'utf8').replace("'gimi-pwa-dev'", `'gimi-pwa-${version.build}'`));

// Файлы прежних версий для вкладок, открытых до выпуска
const file = (name, text) => { const body = Buffer.from(text); return [`lazy/${name}-${createHash('sha256').update(body).digest('hex').slice(0, 10)}.js`, body]; };
const a = file('meet-v101', 'a'), b = file('market-v156', 'b'), c = file('meet-v101', 'c'), all = new Map([a, b, c]);
const site = (versions, files = all) => async path => (path === 'lazy/manifest.json' ? versions && Buffer.from(JSON.stringify({ versions })) : files.get(path) || null);
const names = (...x) => x.map(([n]) => n);
let got = await history(site([{ version: '164.3.91', files: names(a, b) }, { version: '164.3.90', files: names(c, b) }]));
ok('берёт обе прежние версии, общий файл — один раз', got.versions.length === 2 && got.files.size === 3 && !got.lost.length);
got = await history(site([{ version: '164.3.91', files: names(a) }, { version: '164.3.90', files: names(c, b) }], new Map([a, b, [c[0], Buffer.from('подмена')]])));
ok('файл с чужим содержимым не берёт, остальные файлы его версии остаются', got.versions.map(v => v.version + ':' + v.files.join()).join(' ') === `164.3.91:${a[0]} 164.3.90:${b[0]}` && got.lost.join() === c[0] && !got.files.has(c[0]) && /отпечатк/.test(got.why.get(c[0])) && got.stop === null, got);
got = await history(site([{ version: '164.3.91', files: ['lazy/../../x-0123456789.js'] }, { version: 'x', files: [] }, { version: '164.3.90', files: 'нет' }]));
ok('чужие пути и повреждённый журнал не принимает', !got.versions.length && !got.files.size && got.stop === null);
got = await history(site(null));
ok('журнала на сайте нет (404) — собираем без прежних версий, публикацию не останавливаем', !got.versions.length && !got.lost.length && got.stop === null);
// Новый аудит, п. 544: «файла нет» и «сеть подвела» — разные случаи.
const d = file('chat-v137', 'd'), e = file('calls-v164', 'e'), five = new Map([a, b, c, d, e]);
const log = [{ version: '164.3.92', files: names(a, b, d) }, { version: '164.3.91', files: names(c, b, e) }];
const flaky = (down, gone = []) => async path => { if (down.includes(path)) throw Error('ответ 503 (попыток: 3)'); if (gone.includes(path)) return null; return site(log, five)(path); };
got = await history(flaky([d[0]]));
ok('сеть не отдала один файл — из журнала убран только он, обе версии и остальные разделы на месте', got.stop === null && got.versions.length === 2 && got.versions[0].files.join() === names(a, b).join() && got.versions[1].files.join() === names(c, b, e).join() && got.lost.join() === d[0] && /^сеть: ответ 503/.test(got.why.get(d[0])) && got.files.size === 4, got);
got = await history(flaky([], [b[0]]));
ok('общего файла на сайте нет (404) — убран только он, из обеих версий; сбоем сети это не считается', got.stop === null && got.versions.map(v => v.files.length).join() === '2,2' && got.lost.join() === b[0] && /такого файла нет/.test(got.why.get(b[0])), got);
got = await history(flaky([d[0], e[0]]));
ok(`сеть не отдала больше ${NET_LOST_MAX} файла — публикация останавливается`, /сеть не отдала 2 файлов/.test(got.stop) && got.lost.length === 2, got.stop);
got = await history(flaky(['lazy/manifest.json']));
ok('сеть не отдала журнал — публикация останавливается, а не идёт без прежних версий', /журнал прежних версий .* не получен: ответ 503/.test(got.stop) && !got.versions.length && !got.files.size, got.stop);
let tries = 0;
got = await history(async path => (path === d[0] && !tries++ ? Buffer.from('обрыв') : site(log, five)(path)));
ok('обрезанный по дороге файл запрашивается ещё раз', got.stop === null && !got.lost.length && got.files.size === 5 && tries === 2, got.lost);

// FIX-012 (аудит 164.3.136): прежние файлы хранятся по времени, а не тремя последними версиями.
{
  const day = 86400000, now = 1e12, v = (n, ago, files) => ({ version: '164.3.' + n, at: now - ago * day, files });
  const busy = keepVersions({ version: '164.3.9', files: ['x9', 'common'] }, [v(8, .2, ['x8', 'common']), v(7, .4, ['x7', 'common']), v(6, .6, ['x6', 'common']), v(5, 5, ['x5', 'common'])], now);
  ok('шесть выпусков в день: файлы всех версий за 14 дней на месте, общий файл записан один раз', busy.map(x => x.files.join()).join(' ') === 'x9,common x8 x7 x6 x5' && busy[0].at === now, busy);
  const old = keepVersions({ version: '164.3.9', files: ['x9'] }, [v(8, 1, ['x8']), v(7, KEEP_DAYS + 1, ['x7']), v(6, 30, ['x6'])], now);
  ok('файл версии, которую сменили больше 14 дней назад, убран; сменённой вчера — хранится', old.map(x => x.files.join()).join() === 'x9,x8,x7', old);
  ok('повторная сборка той же версии не сдвигает её дату, записи без даты считаются свежими', keepVersions({ version: '164.3.9', files: ['x9'] }, [v(9, 3, ['x9']), { version: '164.3.8', files: ['x8'] }], now).map(x => (now - x.at) / day + x.files.join()).join() === '3x9,3x8');
  ok('предохранитель размера сайта', keepVersions({ version: '165.0.0', files: ['x'] }, Array.from({ length: 300 }, (_, i) => v(i, 0, ['f' + i])), now).length === VERSIONS_MAX);
}

// То же по настоящему HTTP: местный сайт с тремя прежними версиями и заказанными сбоями.
const plan = new Map(); let hits = new Map();
const server = createServer((req, res) => {
  const path = req.url.split('?')[0].slice(1), n = (hits.get(path) || 0) + 1, fault = plan.get(path); hits.set(path, n);
  const body = path === 'lazy/manifest.json' ? Buffer.from(JSON.stringify({ versions: log })) : five.get(path);
  if (fault === 'hang') return; // ответа нет вовсе
  if (fault && (fault.times === undefined || n <= fault.times)) { res.writeHead(fault.status); return res.end('сбой'); }
  if (!body) { res.writeHead(404); return res.end('нет'); }
  res.writeHead(200); res.end(body);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/`, quick = { pause: 5, timeout: 400 };
const outcome = async path => { try { return await fetcher(base, quick)(path); } catch (e) { return 'сбой: ' + e.message; } };
ok('чтение с сайта: есть файл — содержимое, нет файла (404) — null без повторов', (await outcome(a[0])).equals(a[1]) && (await outcome('lazy/none-0123456789.js')) === null && hits.get('lazy/none-0123456789.js') === 1);
plan.set(b[0], { status: 503, times: 2 }); hits = new Map();
ok('чтение с сайта: два ответа 503, третий удачный — файл получен', (await outcome(b[0])).equals(b[1]) && hits.get(b[0]) === 3);
plan.set(b[0], { status: 503 }); hits = new Map();
ok('чтение с сайта: три ответа 503 — это сбой сети, а не «файла нет»', (await outcome(b[0])) === 'сбой: ответ 503 (попыток: 3)' && hits.get(b[0]) === 3);
plan.set(b[0], 'hang');
ok('чтение с сайта: нет ответа — сбой сети', /^сбой: нет ответа за 0\.4 с \(попыток: 3\)$/.test(await outcome(b[0])), await outcome(b[0]));
ok('чтение с сайта: сервер недоступен — сбой сети', /^сбой: .*\(попыток: 3\)$/.test(await fetcher('http://127.0.0.1:1/', quick)(a[0]).catch(e => 'сбой: ' + e.message)));

// Сам скрипт публикации: код возврата и то, что он оставил в папке lazy.
const cli = (faults, env = {}) => new Promise(done => {
  plan.clear(); for (const [path, fault] of faults) plan.set(path, fault);
  const dir = mkdtempSync(join(tmpdir(), 'gimmi-lazy-')), child = spawn(process.execPath, [join(process.cwd(), 'scripts/ci/lazy-history-v164.mjs'), base], { cwd: dir, env: { ...process.env, LAZY_HISTORY_PAUSE: '5', LAZY_HISTORY: '', ...env } });
  let out = ''; child.stdout.on('data', x => { out += x; }); child.stderr.on('data', x => { out += x; });
  child.on('close', code => {
    const saved = existsSync(join(dir, 'lazy')) ? readdirSync(join(dir, 'lazy')).sort() : [], kept = saved.includes('manifest.json') ? JSON.parse(readFileSync(join(dir, 'lazy/manifest.json'), 'utf8')).versions : null;
    rmSync(dir, { recursive: true, force: true }); done({ code, out, saved, kept });
  });
});
let run = await cli([]);
ok('скрипт: всё скачалось — обе версии, пять файлов, код 0', run.code === 0 && run.saved.length === 6 && run.kept.map(v => v.files.length).join() === '3,3' && !/::(warning|error)::/.test(run.out), run);
run = await cli([[d[0], { status: 503 }]]);
ok('скрипт: один файл отвечает 503 — код 0, убран только он, остальные файлы обеих версий записаны', run.code === 0 && run.kept.map(v => v.version + ':' + v.files.length).join() === '164.3.92:2,164.3.91:3' && run.saved.length === 5 && !run.saved.includes(d[0].slice(5)) && run.out.includes('::warning::Из журнала прежних версий убраны только эти файлы') && run.out.includes(d[0] + ' — сеть: ответ 503'), run);
run = await cli([['lazy/manifest.json', { status: 500 }]]);
ok('скрипт: журнал отвечает 500 — публикация остановлена (код 1), в папку ничего не записано', run.code === 1 && run.saved.length === 0 && /::error::Публикация остановлена: журнал прежних версий/.test(run.out), run);
run = await cli([[d[0], { status: 502 }], [e[0], { status: 502 }]]);
ok('скрипт: сеть не отдала два файла — публикация остановлена (код 1)', run.code === 1 && run.saved.length === 0 && /::error::Публикация остановлена: сеть не отдала 2 файлов/.test(run.out), run);
run = await cli([['lazy/manifest.json', { status: 500 }]], { LAZY_HISTORY: 'optional' });
ok('скрипт: при срочном откате (LAZY_HISTORY=optional) тот же сбой публикацию не останавливает', run.code === 0 && run.kept?.length === 0 && /::warning::журнал прежних версий/.test(run.out), run);
run = await cli([['lazy/manifest.json', { status: 404 }]]);
ok('скрипт: журнала на сайте нет (404) — код 0, прежних версий нет', run.code === 0 && run.kept?.length === 0 && /Прежних версий разделов нет/.test(run.out), run);
await new Promise(done => server.close(done));
ok('отпечаток сверяется с содержимым', intact(...a) && !intact(a[0], b[1]) && !intact('sw.js', a[1]));

// FIX-008: сайт после выкладки — каждый файл новой версии открывается и совпадает с выложенным.
{
  const dir = mkdtempSync(join(tmpdir(), 'gimmi-live-')), live = new Map();
  const put = (name, text) => { mkdirSync(join(dir, name, '..'), { recursive: true }); writeFileSync(join(dir, name), text); live.set(name, Buffer.from(text)); };
  for (const name of ['index.html', 'sw.js', 'offline.html', 'bundle-1-0123456789.js', 'lazy/x-0123456789.js']) put(name, 'файл ' + name);
  put('version.json', JSON.stringify({ assets: ['bundle-1-0123456789.js'] })); put('lazy/manifest.json', JSON.stringify({ versions: [{ version: '164.3.1', files: ['lazy/x-0123456789.js'] }, { version: '164.3.0', files: ['lazy/old-0123456789.js'] }] }));
  let asked = 0;
  const srv = createServer((req, res) => { const body = live.get(req.url.split('?')[0].slice(1)); asked++; if (!body) { res.writeHead(404); return res.end(); } res.writeHead(200); res.end(body); });
  await new Promise(done => srv.listen(0, '127.0.0.1', done));
  const look = () => new Promise(done => { const child = spawn(process.execPath, ['scripts/ci/site-live-v164.mjs', dir, `http://127.0.0.1:${srv.address().port}/`], { env: { ...process.env, SITE_LIVE_WAIT: '0.3', SITE_LIVE_PAUSE: '50' } }); let out = ''; child.stdout.on('data', x => { out += x; }); child.stderr.on('data', x => { out += x; }); child.on('close', code => done({ code, out })); });
  let seen = await look();
  ok('сайт после выкладки: все файлы на месте — код 0', seen.code === 0 && asked === 6 && /проверено файлов — 6/.test(seen.out), seen);
  live.delete('bundle-1-0123456789.js'); seen = await look();
  ok('сайт после выкладки: одного файла нет — код 1, файл назван', seen.code === 1 && /::error::.*1 из 6.*bundle-1-0123456789\.js — нет на сайте/.test(seen.out), seen);
  live.set('bundle-1-0123456789.js', Buffer.from('чужое')); seen = await look();
  ok('сайт после выкладки: на месте файла другое содержимое — код 1', seen.code === 1 && /содержимое отличается/.test(seen.out), seen);
  await new Promise(done => srv.close(done)); rmSync(dir, { recursive: true, force: true });
}

// Порядок в задачах GitHub
const flow = name => readFileSync('.github/workflows/' + name, 'utf8'), deploy = flow('deploy-pages-v151.yml');
const order = ['lazy-history-v164.mjs; fi', 'node build.mjs\n', 'node build-seo.mjs', 'pages-site-v156.mjs ../site', 'uses: actions/deploy-pages@'].map(x => deploy.indexOf(x));
ok('публикация: прежние версии → сборка → страницы желаний → список файлов → сайт', order.every((x, i) => x > 0 && (!i || x > order[i - 1])), order);
const buildStep = deploy.slice(deploy.indexOf('- name: Сборка сайта'), deploy.indexOf('- name: Страницы желаний и категорий'));
ok('публикация: сбой скачивания журнала не глушится, а при ручном откате не останавливает', !/\|\| true|continue-on-error/.test(buildStep) && buildStep.includes("LAZY_HISTORY: ${{ inputs.rollback && 'optional' || 'required' }}"), buildStep);
ok('дымовой тест собирает сайт сам', /node build\.mjs[\s\S]*smoke-live-db-v164\.cjs/.test(flow('ci-v151.yml')));
console.log(`build_v164: пройдено ${passed}`);
