// ГИММИ 164.3.35 (аудит, п. 104): разделы «по требованию» с отпечатком в имени.
// 1) Каждое имя из <meta name="gimmi-lazy"> собранной страницы есть в папке lazy и соответствует своему разделу.
// 2) Журнал lazy/manifest.json хранит не больше трёх версий, текущая — первая; все их файлы на месте (вкладка,
//    открытая до выпуска, получает свои файлы), лишних файлов в папке нет.
// 3) Ядро загружает раздел по имени из списка, а без списка — прежним адресом с номером сборки.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const html = read('index.html');
const meta = (html.match(/<meta name="gimmi-lazy" content="([^"]*)">/) || [])[1];
assert(meta, 'в index.html нет списка разделов');
const pairs = meta.split(' ').map(p => p.split('=')).map(([f, h]) => [f, 'lazy/' + f.replace(/\.js$/, '') + '-' + h + '.js']);
assert(pairs.length >= 20, 'разделов в списке: ' + pairs.length);
for (const [file, name] of pairs) {
  assert.match(name, new RegExp('^lazy/' + file.replace(/\.js$/, '').replace(/\./g, '\\.') + '-[0-9a-f]{10}\\.js$'), file);
  assert(existsSync(new URL(name, root)), 'нет файла ' + name);
  // account-v164.js собирается из списка модулей в build.mjs (164.3.78), отдельного исходника у него нет.
  assert(file === 'account-v164.js' || existsSync(new URL(file, root)), 'нет исходника ' + file);
}
for (const must of ['account-v164.js', 'market-v156.js', 'alice-v146.js', 'meet-v101.js', 'qrcode-generator-1.4.4.js', 'cities-data.js'])
  assert(pairs.some(([f]) => f === must), 'нет раздела ' + must);
assert(!pairs.some(([f]) => /^(sw|core-helpers-v156)\.js$/.test(f)), 'в список попал файл оболочки');

const log = JSON.parse(read('lazy/manifest.json'));
const version = JSON.parse(read('release.json')).version;
assert(log.versions.length >= 1 && log.versions.length <= 3, 'версий в журнале: ' + log.versions.length);
assert.equal(log.versions[0].version, version);
assert.deepEqual([...log.versions[0].files].sort(), pairs.map(([, n]) => n).sort());
const keep = new Set(log.versions.flatMap(v => v.files));
for (const f of keep) assert(existsSync(new URL(f, root)), 'нет файла прежней версии ' + f);
for (const f of readdirSync(new URL('lazy/', root))) if (f !== 'manifest.json') assert(keep.has('lazy/' + f), 'лишний файл lazy/' + f);

const core = read('core-helpers-v156.js');
assert(core.includes("meta[name=gimmi-lazy]") && core.includes("'?v=' + build()"), 'ядро: адрес из списка и прежний адрес без списка');
assert(/<meta name="gimmi-lazy" content="([\w.-]+\.js=[0-9a-f]{10} ?)+">/.test(html), 'список в странице: «имя.js=хэш»');
const sw = read('sw.js');
assert(/IMMUTABLE = .*lazy\\\//.test(sw), 'служебный сценарий: файлы lazy — неизменяемые');
console.log('lazy_names_v164: все проверки пройдены (' + pairs.length + ' разделов, версий в журнале ' + log.versions.length + ')');
