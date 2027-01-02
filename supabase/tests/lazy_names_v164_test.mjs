// ГИММИ 164.3.35 (аудит, п. 104): разделы «по требованию» с отпечатком в имени.
// 1) Каждое имя из <meta name="gimmi-lazy"> собранной страницы есть в папке lazy и соответствует своему разделу.
// 2) Журнал lazy/manifest.json хранит прежние версии 14 дней после замены (FIX-012), текущая — первая; все их файлы на месте (вкладка,
//    открытая до выпуска, получает свои файлы), лишних файлов в папке нет.
// 4) Код общей загрузки не дополняет при запуске функции из кода кабинета: их там ещё нет, и дополнение молча не
//    сработало бы (так в 164.3.78 чуть не пропали предупреждения о мошенничестве в переписке).
// 5) То же для остальных файлов по требованию: их функции не дополняют заранее.
// 6) Имя нажатия (gimmiCore.actions.on) занимает один модуль и один раз: второй обработчик молча заменил бы первый
//    (аудит 164.3.119, п. 802: строка «Моих дел» и строки внутри сделки звались одинаково — сделка открывалась один раз).
// 3) Ядро загружает раздел по имени из списка, а без списка — прежним адресом с номером сборки.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { KEEP_DAYS, VERSIONS_MAX } from '../../scripts/ci/lazy-history-v164.mjs';

const root = new URL('../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const html = read('index.html');
const meta = (html.match(/<meta name="gimmi-lazy" content="([^"]*)">/) || [])[1];
assert(meta, 'в index.html нет списка разделов');
const pairs = meta.split(' ').map(p => p.split('=')).map(([f, h]) => [f, 'lazy/' + f.replace(/\.js$/, '') + '-' + h + '.js']);
assert(pairs.length >= 20, 'разделов в списке: ' + pairs.length);
const GROUPS = ['account-v164.js', 'windows-v164.js'];
for (const [file, name] of pairs) {
  assert.match(name, new RegExp('^lazy/' + file.replace(/\.js$/, '').replace(/\./g, '\\.') + '-[0-9a-f]{10}\\.js$'), file);
  assert(existsSync(new URL(name, root)), 'нет файла ' + name);
  // account-v164.js и windows-v164.js собираются из списков модулей в build.mjs (164.3.78 и DEV-005), отдельного исходника у них нет.
  assert(GROUPS.includes(file) || existsSync(new URL(file, root)), 'нет исходника ' + file);
}
for (const must of [...GROUPS, 'market-v156.js', 'alice-v146.js', 'meet-v101.js', 'qrcode-generator-1.4.4.js', 'cities-data.js'])
  assert(pairs.some(([f]) => f === must), 'нет раздела ' + must);
assert(!pairs.some(([f]) => /^(sw|core-helpers-v156)\.js$/.test(f)), 'в список попал файл оболочки');

const log = JSON.parse(read('lazy/manifest.json'));
const version = JSON.parse(read('release.json')).version;
assert(log.versions.length >= 1 && log.versions.length <= VERSIONS_MAX && log.versions.slice(1).every((v, i) => Date.now() - log.versions[i].at <= (KEEP_DAYS + 1) * 86400000), 'версий в журнале: ' + log.versions.length);
assert.equal(log.versions[0].version, version);
assert.deepEqual([...log.versions[0].files].sort(), pairs.map(([, n]) => n).sort());
const keep = new Set(log.versions.flatMap(v => v.files));
for (const f of keep) assert(existsSync(new URL(f, root)), 'нет файла прежней версии ' + f);
for (const f of readdirSync(new URL('lazy/', root))) if (f !== 'manifest.json') assert(keep.has('lazy/' + f), 'лишний файл lazy/' + f);

// Стили по требованию (DEV-005): едут с файлом раздела, в стартовых стилях их нет, а их классов нет в остальном сайте.
{
  const sheets = readdirSync(root).filter(f => /^(?!bundle-).*\.css$/.test(f)), marked = new Map();
  for (const f of sheets) for (const [, file, css] of read(f).matchAll(/\/\* по требованию: ([\w.-]+\.js) \*\/([\s\S]*?)\/\* конец: по требованию \*\//g)) marked.set(file, (marked.get(file) || '') + css.replace(/\/\*[\s\S]*?\*\//g, ''));
  assert(marked.size >= 2, 'стилей по требованию: ' + marked.size);
  const bundles = readdirSync(root).filter(f => /^bundle-.*\.css$/.test(f)).map(read).join('\n');
  const code = readdirSync(root).filter(f => /\.js$/.test(f) && !/^(?:bundle-|sw)/.test(f)).map(f => [f, new Set(read(f).match(/[\w-]+/g))]), page = new Set(read('index.src.html').match(/[\w-]+/g));
  // Стили раздела встают последними в слое: правило о том же классе ниже по файлу, но вне пометок (например, в @media), перестало бы действовать.
  for (const f of sheets) {
    const text = read(f).replace(/\/\*(?! (?:по требованию: |конец: по требованию))[\s\S]*?\*\//g, ''), at = text.indexOf('/* по требованию: ');
    if (at < 0) continue;
    const inside = new Set([...text.matchAll(/\/\* по требованию: [\s\S]*?\/\* конец: по требованию \*\//g)].flatMap(m => [...m[0].matchAll(/([^{}]+)\{/g)].flatMap(r => r[1].split(',').map(x => x.match(/\.(-?[a-zA-Z_][\w-]*)[^.]*$/)?.[1])).filter(Boolean)));
    const outside = text.slice(at).replace(/\/\* по требованию: [\s\S]*?\/\* конец: по требованию \*\//g, '');
    for (const c of inside) if (!page.has(c) && code.filter(([, words]) => words.has(c)).length < 2) assert(!new RegExp('\\.' + c + '(?![\\w-])').test(outside), f + ': правило о .' + c + ' осталось вне пометок «по требованию»');
  }
  for (const [file, css] of marked) {
    const built = read(pairs.find(([f]) => f === file)[1]);
    assert(built.startsWith("gimmiCore.style('css-" + file) && built.includes('[data-theme-v78=\\"dark\\"]'), 'нет стилей или тёмной пары в разделе ' + file);
    for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)/g)) {
      if (/^\s*@/.test(head)) continue;
      const own = part => [...part.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)].map(m => m[1]).filter(c => !page.has(c) && !code.some(([f, words]) => f !== file && words.has(c)));
      for (const part of head.split(',')) assert(own(part).length, 'правило нужно не только разделу ' + file + ': ' + part.trim());
      const small = (head.trim() + '{' + body.split(':')[0]).replace(/\s*([>,+~{])\s*/g, '$1') + ':' + body.split(':')[1]?.split(';')[0].trim();
      assert(!bundles.includes(small), 'стиль остался в стартовых: ' + small);
    }
  }
}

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
for (const [file] of pairs.filter(([f]) => f.endsWith('.js') && !GROUPS.includes(f)))
  for (const [, name] of clean(read(file)).matchAll(/^(?:async )?function ([A-Za-z]\w*)/gm)) {
    if (LATE.has(name) || [...code.values()].some(text => declared(text, name))) continue;
    for (const [other, text] of code)
      assert(!new RegExp('(?:^|[^\\w.$])' + name + ' = (?:async )?(?:function|\\()|= ' + name + ';').test(text), `${other} дополняет ${name}, но ${file} загружается по требованию: вызови модуль из самого файла`);
  }
/* Аудит 164.3.136, DEV-005 и PERF-005: код окон. Модули вынуты из стартовых файлов; каждая функция, которую зовёт остальной
   сайт, есть в списке заглушек и в самом файле под именем имя$L; до открытия окна модуль не ждёт событий запуска. */
{
  const list = [...read('build.mjs').match(/const windows = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const start = [...html.matchAll(/<script src="\.\/(bundle-[^"]+)"/g)].map(m => read(m[1])).join('\n'), body = read(pairs.find(([f]) => f === 'windows-v164.js')[1]);
  assert(list.length >= 20 && list.every(f => common.includes(f) && !cabinet.includes(f)), 'модуль кода окон: тег в index.src.html есть, в списке account его нет');
  for (const f of list) assert(body.includes('/* ' + f + ' */') && !start.includes('/* ' + f + ' */'), f + ' — только в коде окон');
  const [, ...lists] = start.match(/\{open:"([\w$ ]*)",text:"([\w$ ]*)",quiet:"([\w$ ]*)",need:"[\w. -]+"\}/);
  assert(/need:"[^"]*\bstore-v164\.js/.test(start), 'раздел, который зовёт код окон (витрина), ждёт его: список need');
  const stubs = Object.fromEntries(['open', 'text', 'quiet'].map((kind, i) => [kind, lists[i].split(' ').filter(Boolean)]));
  const names = Object.values(stubs).flat();
  assert(stubs.open.includes('openDealFlow') && stubs.text.includes('offerTerms') && stubs.quiet.includes('cleanupChatV37'), 'заглушки трёх видов');
  assert(names.length > 80 && new Set(names).size === names.length, 'имён заглушек: ' + names.length);
  for (const name of names) assert(body.includes('function ' + name + '$L(') && new RegExp('\\b' + name.replace('$', '\\$') + ':' + name.replace('$', '\\$') + '\\$L\\b').test(body), 'в коде окон нет ' + name);
  const outside = [...code].filter(([f]) => !list.includes(f)).map(([, text]) => text).join('\n');
  for (const f of list) {
    for (const [, name] of code.get(f).matchAll(/^(?:async )?function ([\w$]+)/gm))
      assert(names.includes(name) || !new RegExp('(?<![\\w$.])' + name + '\\(').test(outside), `${name} (${f}) зовёт остальной сайт, а заглушки нет`);
    assert(!/addEventListener\(\s*'(?:DOMContentLoaded|load|gimmi:account)'/.test(code.get(f)), f + ' ждёт события запуска: в код окон его нельзя');
  }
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
