// Новый аудит, п. 565: одно необычное желание не останавливает сборку страниц и публикацию сайта.
// Сборка страниц (build-seo.mjs) запускается на проверочных желаниях из файла, страницы пишутся во временную папку:
// редкий знак в названии, город из ста букв, «Москва»/«москва»/«Москва », название из одних недопустимых знаков.
// Отдельно — что настоящая ошибка сборки по-прежнему даёт код 1, а о большом числе пропусков узнаёт владелец.
//   node supabase/tests/wish_pages_v164_test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { cover } from '../../scripts/preview.mjs';
import { brief, cityKey, cityNames, cityShown, cleanLine, cleanText, commonest, each, prepare, slugCut, tooMany, CITY_MAX, SLUG_MAX } from '../../scripts/wish-pages-v164.mjs';

let passed = 0;
const ok = (name, cond, detail = '') => { assert.ok(cond, name + (detail === '' ? '' : ': ' + JSON.stringify(detail).slice(0, 700))); passed++; console.log('ok   ' + name); };

// 1. Чистка текста и города
ok('недопустимые знаки убираются, пробелы схлопываются, буквы и эмодзи остаются', cleanLine('  Чайник \uFFFE с\u0007 редким\u200B \u202Eзнаком\uFDD0 😀\t ёЁ \uD83D') === 'Чайник с редким знаком 😀 ёЁ');
ok('в описании переводы строк остаются', cleanText('Цвет: зелёный\r\n\r\n\r\n\r\nРазмер:\u00A0\u00A0L\uFFFE \n') === 'Цвет: зелёный\n\nРазмер: L');
ok('«Москва», «москва», «Москва », «г. Москва», «МОСКВА.» — один город', new Set(['Москва', 'москва', 'Москва ', ' г. Москва', 'город  Москва', 'МОСКВА.', 'Мо\u200Bсква'].map(cityKey)).size === 1);
ok('«ё» и «е», дефис и тире, пробелы у дефиса — один город', new Set(['Орёл', 'орел', 'ОРЁЛ '].map(cityKey)).size === 1 && new Set(['Ростов-на-Дону', 'ростов - на - дону', 'Ростов–на–Дону'].map(cityKey)).size === 1);
ok('разные города не склеиваются', new Set(['Москва', 'Московский', 'Казань', 'Ростов', 'Ростов-на-Дону'].map(cityKey)).size === 5);
const box = {}; vm.runInNewContext(readFileSync(new URL('../../cities-data.js', import.meta.url), 'utf8') + '\n;globalThis.__c = russianCities;', box);
const KNOWN = cityNames(box.__c), all = box.__c.map(c => c[0]);
ok(`справочник городов (${all.length}): чистка не меняет ни одного названия, все короче предела`, all.length > 1000 && all.every(n => cleanLine(n) === n && cityShown(n, KNOWN) === n && n.length <= CITY_MAX));
ok('известный город показывается так, как он пишется', ['москва ', 'МОСКВА', 'г. москва'].every(c => cityShown(c, KNOWN) === 'Москва') && cityShown('ростов - на - дону', KNOWN) === 'Ростов-на-Дону' && cityShown('орел', KNOWN) === 'Орёл');
ok('неизвестный город остаётся как написан, но не длиннее предела', cityShown(' деревня  Гадюкино ', KNOWN) === 'деревня Гадюкино' && cityShown('щ'.repeat(100), KNOWN).length === CITY_MAX);
ok('имя папки города не длиннее предела и без дефиса на конце', slugCut('sch'.repeat(100)).length === SLUG_MAX && slugCut('a'.repeat(59) + '-b') === 'a'.repeat(59) && slugCut('kazan') === 'kazan');
ok('самое частое написание города', commonest(['казань', 'Казань', 'Казань']) === 'Казань' && commonest(['б', 'А']) === 'А' && commonest([]) === '');
ok('желание готовится к странице: текст вычищен', (w => w.title === 'Чайник' && w.city === 'Москва' && w.category === 'Другое' && w.description === 'а\nб' && w.budget === 5)(prepare({ title: ' Чайник\uFFFE ', city: 'москва ', category: '\u200B', description: 'а\r\nб', budget: 5 }, KNOWN)));
ok('после чистки нет названия или города — желание не готовится', [{ title: '\uFFFE\uFFFE\uFFFE\uFFFE', city: 'Казань' }, { title: 'Чайник', city: ' \u200B ' }, null, 'строка'].every(w => { try { prepare(w, KNOWN); return false; } catch (e) { return /не осталось букв|не похожа на желание/.test(e.message); } }));

// 2. Сбой на одном не мешает остальным
const res = await each([1, 2, 3, 4].map(n => ({ id: 'id-' + n, n })), async w => { if (w.n === 2) throw Error('сломалось\nна втором\u0007'); if (w.n === 3) throw 'строка вместо ошибки'; return w.n * 10; });
ok('сбой на одной записи: остальные готовы, пропущенные названы с причиной в одну строку', res.done.join() === '10,40' && res.skipped.map(s => s.id + ':' + s.why).join('|') === 'id-2:сломалось на втором|id-3:строка вместо ошибки', res);
ok('причина сбоя — короткая', brief(Error('x'.repeat(900))).length === 200 && brief(null) === 'неизвестная ошибка');
ok('«много» пропущенных: больше трёх и больше 5 %', [[0, 10], [3, 10], [3, 4], [4, 200], [10, 200]].every(([s, t]) => !tooMany(s, t)) && [[4, 10], [4, 4], [11, 200], [60, 1000]].every(([s, t]) => tooMany(s, t)));

// 3. Обложка рисуется при любых знаках в названии
const png = body => body.length > 1000 && body.subarray(0, 4).toString('hex') === '89504e47';
for (const [name, title] of [['U+FFFE', 'Чайник \uFFFE с редким знаком'], ['U+FFFF и звонок', 'Утюг\uFFFF\u0007'], ['половинка эмодзи на границе строки', 'Очень длинное назв😀😀😀😀 и ещё слова'], ['угловые скобки и амперсанд', '<svg onload=x> & "кавычки"'], ['разворот письма', 'Кофе\u202Eмашина']])
  ok('обложка рисуется: ' + name, png(await cover({ title, subtitle: 'Казань · Электроника \uFFFE', price: 'до 1 000 ₽', kind: 'ЖЕЛАНИЕ ПОКУПАТЕЛЯ', url: null })));

// 4. Сборка страниц целиком — на проверочных желаниях
let n = 0;
const wish = (title, city, more = {}) => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, title, description: 'Цвет: зелёный\nНужен в хорошем состоянии', category: 'Электроника', city, budget: 15000 + n, created_at: '2026-12-01T10:00:00Z', image_paths: [], expires_at: null, quantity: 1, ...more });
const usual = [...['Ноутбук для учёбы', 'Монитор 27 дюймов', 'Наушники с шумоподавлением', 'Игровая мышь'].map(t => wish(t, 'Казань')), wish('Диван угловой', 'Тверь', { category: 'Мебель' })];
const moscow = [...['Телефон Samsung', 'Планшет для рисования', 'Умные часы'].map(t => wish(t, 'Москва')), ...['Фотоаппарат зеркальный', 'Колонка умная', 'Робот-пылесос'].map(t => wish(t, 'москва')),
  ...['Электросамокат', 'Клавиатура механическая', 'Роутер Wi-Fi 6'].map(t => wish(t, 'Москва ')), wish('Проектор для дома', 'г. Москва'), wish('Микрофон студийный', 'МОСКВА.')];
const rare = [wish('Чайник \uFFFE с редким знаком', 'Казань'), wish('Утюг\u0007 со звонком и \u202Eразворотом', 'Казань')];
const long = ['Кофемашина', 'Блендер', 'Тостер'].map(t => wish(t, 'щ'.repeat(100), { category: 'Бытовая техника' }));
const twins = [...['Лыжи беговые', 'Санки детские', 'Коньки хоккейные'].map(t => wish(t, 'Орёл')), ...['Ласты', 'Маска для плавания', 'Трубка для плавания'].map(t => wish(t, 'Orel'))]; // разные города, один адрес папки
const empty = [wish('\uFFFE\uFFFE\uFFFE\uFFFE', 'Казань'), wish('Пылесос', ' \u200B\u200B ')];
const hidden = [wish('Позвони 8 900 123-45-67', 'Казань')]; // личные данные: молча не публикуется, как и раньше

const dir = mkdtempSync(join(tmpdir(), 'gimmi-seo-'));
const build = (rows, ...args) => {
  const out = join(dir, 'site-' + (++n)), list = join(dir, 'wishes-' + n + '.json'), outputs = join(dir, 'out-' + n + '.txt'), summary = join(dir, 'sum-' + n + '.md');
  if (rows !== null) writeFileSync(list, typeof rows === 'string' ? rows : JSON.stringify(rows));
  writeFileSync(outputs, ''); writeFileSync(summary, '');
  const r = spawnSync(process.execPath, ['build-seo.mjs', ...(rows === null ? [] : ['--wishes', list]), '--out', out, ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: outputs, GITHUB_STEP_SUMMARY: summary } });
  const walk = (d, base = '') => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name), base + e.name + '/') : [base + e.name])) : []);
  return { code: r.status, log: r.stdout + r.stderr, out, files: walk(out), outputs: Object.fromEntries(readFileSync(outputs, 'utf8').trim().split('\n').filter(Boolean).map(l => l.split('='))), summary: readFileSync(summary, 'utf8'), read: f => readFileSync(join(out, f), 'utf8') };
};

const rows = [...usual, ...moscow, ...rare, ...long, ...twins, ...empty, ...hidden];
const b = build(rows);
ok('сборка с необычными желаниями доходит до конца (код 0)', b.code === 0 && /Желаний: 27, без страницы: 2,/.test(b.log), b.log.slice(-600));
const pages = JSON.parse(b.read('wish/pages.json'));
ok('страницу получили все желания, кроме двух пустых после чистки и одного с личными данными', pages.length === 27 && [...usual, ...moscow, ...rare, ...long, ...twins].every(w => pages.includes(w.id) && b.files.includes(`wish/${w.id}/index.html`) && b.files.includes(`wish/${w.id}/cover.png`)) && [...empty, ...hidden].every(w => !pages.includes(w.id) && !b.files.includes(`wish/${w.id}/index.html`)));
ok('пропущенные желания названы в предупреждениях с причиной, желание с личными данными — нет', empty.every(w => b.log.includes(`::warning::Желание ${w.id} осталось без страницы для поиска: в `)) && /в названии не осталось букв/.test(b.log) && /в городе не осталось букв/.test(b.log) && !b.log.includes(hidden[0].id));
ok('шаг сообщает число пропусков: skipped=2, total=31, many=false; предупреждения — в сводке запуска', b.outputs.skipped === '2' && b.outputs.total === String(rows.length) && b.outputs.many === 'false' && !/::error::/.test(b.log) && b.summary.includes('предупреждения (3)') && b.summary.includes(empty[0].id));
const cities = readdirSync(join(b.out, 'category/city')).sort();
ok('«Москва», «москва», «Москва », «г. Москва», «МОСКВА.» — одна папка и одна страница со всеми одиннадцатью желаниями', cities.filter(c => c.startsWith('mosk')).join() === 'moskva' && (b.read('category/city/moskva/index.html').match(/<li><a href="[^"]*wish\//g) || []).length === 11 && b.read('category/city/moskva/index.html').includes('<h1>Что хотят купить · Москва</h1>'), cities);
ok('на странице желания город записан как в справочнике', b.read(`wish/${moscow[4].id}/index.html`).includes('<li>Москва</li>') && b.read(`wish/${moscow[10].id}/index.html`).includes('<li>Москва</li>'));
ok('редкий знак в название страницы не попадает', b.read(`wish/${rare[0].id}/index.html`).includes('<h1>Чайник с редким знаком</h1>') && !/[\uFFFE\u0007\u202E]/.test(b.read(`wish/${rare[0].id}/index.html`) + b.read(`wish/${rare[1].id}/index.html`)));
ok(`город из ста букв: папка не длиннее ${SLUG_MAX} знаков, название на странице — не длиннее ${CITY_MAX}`, cities.every(c => c.length <= SLUG_MAX) && cities.some(c => c.length === SLUG_MAX && /^(sch)+$/.test(c)) && b.files.every(f => f.split('/').every(part => part.length <= 80)) && b.read(`wish/${long[0].id}/index.html`).includes('<li>' + 'щ'.repeat(CITY_MAX - 1) + '…</li>'), cities);
ok('два разных города с одним адресом папки: страница одного собрана, про второй — предупреждение, сборка идёт', cities.includes('orel') && /::warning::Страница города не собрана: адрес category\/city\/orel\/ уже занят другим городом \(желаний: 3\)/.test(b.log) && twins.every(w => pages.includes(w.id)));
ok('карта сайта: страница города — один раз, пропущенных желаний в ней нет', (s => s.split('category/city/moskva/</loc>').length === 2 && pages.every(id => s.includes(`wish/${id}/`)) && empty.every(w => !s.includes(w.id)))(b.read('sitemap.xml')));
ok('страницы категорий и справочника собраны как обычно', ['category/index.html', 'category/elektronika/index.html', 'guide/index.html', 'prodavcam/index.html', 'biznesu/index.html', 'open/index.html'].every(f => b.files.includes(f)) && b.read('category/elektronika/index.html').includes('Ноутбук для учёбы'));

// Обычные желания — без предупреждений; повторная сборка ничего не меняет.
const calm = build(usual);
ok('обычные желания: предупреждений нет, skipped=0', calm.code === 0 && !/::(warning|error)::/.test(calm.log) && calm.outputs.skipped === '0' && calm.outputs.many === 'false' && calm.summary === '');

// 5. Много пропусков — сообщение владельцу, сборка при этом успешна
const bad = Array.from({ length: 4 }, () => wish('\uFFFE\uFFFE\uFFFE\uFFFE', 'Казань'));
const manyRun = build([...usual, ...bad]);
ok('пропущено 4 из 9: сборка успешна, остальные страницы на месте, many=true и ошибка-уведомление в журнале', manyRun.code === 0 && manyRun.outputs.many === 'true' && manyRun.outputs.skipped === '4' && /::error::Без страницы для поиска осталось 4 из 9 желаний/.test(manyRun.log) && usual.every(w => manyRun.files.includes(`wish/${w.id}/index.html`)), manyRun.log.slice(-500));
const flow = readFileSync(new URL('../../.github/workflows/deploy-pages-v151.yml', import.meta.url), 'utf8').replace(/^\s*#.*\n/gm, ''); // без комментариев
const seoStep = flow.slice(flow.indexOf('- name: Страницы желаний и категорий'), flow.indexOf('- name: Содержимое сайта по списку'));
const notice = flow.slice(flow.indexOf('\n  skipped:'));
ok('публикация: шаг страниц отдаёт число пропусков и не глушит ошибку сборки', /id: seo\n/.test(seoStep) && /\n          node build-seo\.mjs\n/.test(seoStep) && !/\|\| true|continue-on-error/.test(seoStep) && /many: \$\{\{ steps\.seo\.outputs\.many \}\}/.test(flow));
ok('публикация: при many=true владельцу создаётся задача — отдельным заданием со своим правом, после выкладки', /needs: deploy\n    if: needs\.deploy\.outputs\.many == 'true'/.test(notice) && /permissions:\n      issues: write\n/.test(notice) && /gh issue create/.test(notice) && !/issues: write/.test(flow.slice(0, flow.indexOf('\n  skipped:'))) && !/\bwish\b|title/i.test(notice.match(/gh issue create[^\n]*/)[0].replace(/-t "\$T"/, '')));

// 6. Настоящая ошибка сборки по-прежнему останавливает публикацию
const broken = build('{"это": "не список"');
ok('нечитаемый список желаний — код 1, страницы не записаны', broken.code === 1 && broken.files.length === 0, broken.log.slice(-300));
const noOut = spawnSync(process.execPath, ['build-seo.mjs', '--wishes', join(dir, 'wishes-1.json')], { encoding: 'utf8' });
ok('проверочные желания без отдельной папки не принимаются: в папку сайта они попасть не могут', noOut.status === 1 && /--wishes работает только вместе с --out/.test(noOut.stderr));
const src = readFileSync(new URL('../../build-seo.mjs', import.meta.url), 'utf8');
ok('сбой чтения желаний из базы и ошибка в справочнике не перехватываются', /if \(!r\.ok\) throw Error\(`Не удалось получить желания/.test(src) && /throw Error\('Проверь статью '/.test(src) && !/Совпали адреса городов/.test(src));
ok('перед желаниями сборка проверяет себя на обычном желании: сломанный шаблон или обложка — ошибка, а не пропуск всех желаний', /await wishFiles\(prepare\(\{ id: '00000000-0000-4000-8000-000000000000'/.test(src) && src.indexOf('await wishFiles(prepare(') < src.indexOf('await each(loaded'));

rmSync(dir, { recursive: true, force: true });
console.log(`wish_pages_v164: пройдено ${passed}`);
