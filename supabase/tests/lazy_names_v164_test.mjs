// ГИММИ 164.3.35 (аудит, п. 104): разделы «по требованию» с отпечатком в имени.
// 1) Каждое имя из <meta name="gimmi-lazy"> собранной страницы есть в папке lazy и соответствует своему разделу.
// 2) Журнал lazy/manifest.json хранит не больше трёх версий, текущая — первая; все их файлы на месте (вкладка,
//    открытая до выпуска, получает свои файлы), лишних файлов в папке нет.
// 4) Код общей загрузки не дополняет при запуске функции из кода кабинета: их там ещё нет, и дополнение молча не
//    сработало бы (так в 164.3.78 чуть не пропали предупреждения о мошенничестве в переписке).
// 5) То же для остальных файлов по требованию: их функции не дополняют заранее.
// 6) Имя нажатия (gimmiCore.actions.on) занимает один модуль и один раз: второй обработчик молча заменил бы первый
//    (аудит 164.3.119, п. 802: строка «Моих дел» и строки внутри сделки звались одинаково — сделка открывалась один раз).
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
const clean = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '');
const source = read('index.src.html');
const cabinet = [...read('build.mjs').match(/const account = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const common = [...source.matchAll(/<script src="\.\/([\w.-]+\.js)/g)].map(m => m[1]);
assert(cabinet.length > 10 && !cabinet.some(f => common.includes(f)), 'модуль кабинета подключён и в общей загрузке');
const code = new Map(common.map(f => [f, clean(read(f))]));
code.set('index.src.html', clean([...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n')));
const declared = (text, name) => new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\b').test(text);
for (const file of cabinet)
  for (const [, name] of clean(read(file)).matchAll(/^(?:async )?function ([A-Za-z]\w*)/gm)) {
    if ([...code.values()].some(text => declared(text, name))) continue;
    for (const [other, text] of code)
      assert(!new RegExp('typeof ' + name + " === 'function' && !" + name + '|(?:^|[^\\w.])' + name + ' = ').test(text), `${other} дополняет ${name} из ${file}: перенеси модуль в список account в build.mjs`);
  }
/* То же для остальных файлов по требованию: так с 13.12.2026 пропадала сводка «Причины закрытия желаний» у владельца.
   Разделы модерации дополняют панель, когда она уже открыта (installAdmin), — это работает. */
const LATE = new Set(['adminSectionTabs', 'adminSwitchSection', 'renderAdminPanel']);
for (const file of cabinet) code.set(file, clean(read(file)));
for (const [file] of pairs.filter(([f]) => f.endsWith('.js') && f !== 'account-v164.js'))
  for (const [, name] of clean(read(file)).matchAll(/^(?:async )?function ([A-Za-z]\w*)/gm)) {
    if (LATE.has(name) || [...code.values()].some(text => declared(text, name))) continue;
    for (const [other, text] of code)
      assert(!new RegExp('(?:^|[^\\w.$])' + name + ' = (?:async )?(?:function|\\()|= ' + name + ';').test(text), `${other} дополняет ${name}, но ${file} загружается по требованию: вызови модуль из самого файла`);
  }
/* п. 802: собираем все имена нажатий по исходникам. */
/* Имя собирается из частей или передаётся переменной — перечисли здесь, какие имена получаются. */
const COMPUTED = {
  'demand-v151.js: name': ['deal-repeat-v157', 'deal-rebuy-v157'],
  'fixes-v158.js: name': ['report-chat-v158', 'report-message-v158'],
  "seller-tools.js: 'stat-' + tab": ['stat-offers', 'stat-deals'],
  "verify-admin-v164.js: 'verify-' + decision": ['verify-approve', 'verify-reject', 'verify-revoke'],
  'tariffs-v164.js: name': [] // обёртка act('имя', …) — имена читаются ниже
};
const SHORT = { 'calls-v164.js': 'on', 'tariffs-v164.js': 'act' }; // короткое имя той же функции внутри модуля
function actionNames(files) {
  const owner = new Map(), twice = [], unknown = [];
  const take = (name, file) => { if (owner.has(name)) twice.push(`${name}: ${owner.get(name)} и ${file}`); else owner.set(name, file); };
  for (const [file, text] of files) {
    if (/\bactions\.on(?!\s*\()/.test(text) && !SHORT[file]) unknown.push(file + ': короткое имя для actions.on');
    const call = SHORT[file] ? `(?:\\bactions\\.on|(?<![\\w.$'-])${SHORT[file]})` : '\\bactions\\.on';
    for (const [, arg] of text.matchAll(new RegExp(call + '\\(\\s*([^,)]+),', 'g'))) {
      const plain = /^(['"`])([\w:.-]+)\1$/.exec(arg.trim());
      if (plain) take(plain[2], file);
      else if (COMPUTED[file + ': ' + arg.trim()]) COMPUTED[file + ': ' + arg.trim()].forEach(name => take(name, file));
      else if (!/^\(?name$/.test(arg.trim()) || !SHORT[file]) unknown.push(file + ': ' + arg.trim());
    }
  }
  return { owner, twice, unknown };
}
const all = readdirSync(root).filter(f => f.endsWith('.js') && !/^(bundle-|sw\.)/.test(f)).map(f => [f, clean(read(f))]);
const { owner, twice, unknown } = actionNames(all);
assert.deepEqual(unknown, [], 'имя нажатия не прочитать из исходника: впиши его в COMPUTED этого теста');
assert(owner.size > 350, 'прочитано имён нажатий: ' + owner.size);
for (const name of ['deal-row', 'my-deal', 'call-accept', 'tariffs-open', 'stat-deals']) assert(owner.has(name), 'сторож не видит имя ' + name);
assert.deepEqual(twice, [], 'одно имя нажатия у двух обработчиков: второй молча заменит первый — дай другое имя');
/* Сторож правда ловит: тот же код с прежним именем строки «Моих дел». */
assert.deepEqual(actionNames(all.map(([f, t]) => [f, f === 'offer-rows-v164.js' ? t.replace("on('my-deal'", "on('deal-row'") : t])).twice, ['deal-row: deal-screen-v164.js и offer-rows-v164.js']);
console.log('lazy_names_v164: все проверки пройдены (' + pairs.length + ' разделов, версий в журнале ' + log.versions.length + ', имён нажатий ' + owner.size + ')');
