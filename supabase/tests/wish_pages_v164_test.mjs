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
import { JSDOM } from 'jsdom';
import { cover } from '../../scripts/preview.mjs';
import { brief, cityKey, cityNames, cityShown, cleanLine, cleanText, commonest, each, personal, personalWords, prepare, publicLines, slugCut, tooMany, CITY_MAX, SLUG_MAX } from '../../scripts/wish-pages-v164.mjs';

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
const wish = (title, city, more = {}) => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, title, description: 'Цвет: зелёный\nНужен в хорошем состоянии', category: 'Электроника', city, seo_city_ready: true, seo_author_test:'a'+n, budget: 15000 + n, created_at: '2026-12-01T10:00:00Z', image_paths: [], expires_at: null, quantity: 1, ...more });
const usual = [...['Ноутбук для учёбы', 'Монитор 27 дюймов', 'Наушники с шумоподавлением', 'Игровая мышь'].map(t => wish(t, 'Казань')), wish('Диван угловой', 'Тверь', { category: 'Мебель' })];
const moscow = [...['Телефон Samsung', 'Планшет для рисования', 'Умные часы'].map(t => wish(t, 'Москва')), ...['Фотоаппарат зеркальный', 'Колонка умная', 'Робот-пылесос'].map(t => wish(t, 'москва')),
  ...['Электросамокат', 'Клавиатура механическая', 'Роутер Wi-Fi 6'].map(t => wish(t, 'Москва ')), wish('Проектор для дома', 'г. Москва'), wish('Микрофон студийный', 'МОСКВА.')];
const rare = [wish('Чайник \uFFFE с редким знаком', 'Казань'), wish('Утюг\u0007 со звонком и \u202Eразворотом', 'Казань')];
const long = ['Кофемашина', 'Блендер', 'Тостер', 'Миксер', 'Печь'].map(t => wish(t, 'щ'.repeat(100), { category: 'Бытовая техника' }));
const twins = [...['Лыжи беговые', 'Санки детские', 'Коньки хоккейные', 'Сноуборд', 'Шлем'].map(t => wish(t, 'Орёл')), ...['Ласты', 'Маска для плавания', 'Трубка для плавания', 'Ласты детские', 'Очки для плавания'].map(t => wish(t, 'Orel'))]; // разные города, один адрес папки
const empty = [wish('\uFFFE\uFFFE\uFFFE\uFFFE', 'Казань'), wish('Пылесос', ' \u200B\u200B ')];
const hidden = [wish('Позвони 8 900 123-45-67', 'Казань')]; // личные данные: молча не публикуется, как и раньше

const dir = mkdtempSync(join(tmpdir(), 'gimmi-seo-'));
const build = (rows, ...args) => buildWithEnv(rows, {}, ...args);
const buildWithEnv = (rows, env, ...args) => {
  const out = join(dir, 'site-' + (++n)), list = join(dir, 'wishes-' + n + '.json'), outputs = join(dir, 'out-' + n + '.txt'), summary = join(dir, 'sum-' + n + '.md');
  if (rows !== null) writeFileSync(list, typeof rows === 'string' ? rows : JSON.stringify(rows));
  writeFileSync(outputs, ''); writeFileSync(summary, '');
  const r = spawnSync(process.execPath, ['build-seo.mjs', ...(rows === null ? [] : ['--wishes', list]), '--out', out, ...args], { encoding: 'utf8', env: { ...process.env, ...env, GITHUB_OUTPUT: outputs, GITHUB_STEP_SUMMARY: summary } });
  const walk = (d, base = '') => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name), base + e.name + '/') : [base + e.name])) : []);
  return { code: r.status, log: r.stdout + r.stderr, out, files: walk(out), outputs: Object.fromEntries(readFileSync(outputs, 'utf8').trim().split('\n').filter(Boolean).map(l => l.split('='))), summary: readFileSync(summary, 'utf8'), read: f => readFileSync(join(out, f), 'utf8') };
};

const rows = [...usual, ...moscow, ...rare, ...long, ...twins, ...empty, ...hidden];
const small = build([wish('A','Казань'),wish('B','Казань'),wish('C','Казань')]);
ok('910: три желания не создают страницу города', !small.files.some(f=>f.startsWith('category/city/')&&f.endsWith('index.html')));
const oneAuthor = build(['A','B','C','D','E'].map(t=>wish(t,'Казань',{seo_city_ready:false})));
ok('910: отсутствие положительного ответа по авторам запрещает городские страницы', !oneAuthor.files.some(f=>f.startsWith('category/city/')&&f.endsWith('index.html')));
const b = build(rows);
ok('сборка с необычными желаниями доходит до конца (код 0)', b.code === 0 && /Желаний: 33, без страницы: 2,/.test(b.log), b.log.slice(-600));
const pages = JSON.parse(b.read('wish/pages.json'));
ok('страницу получили все желания, кроме двух пустых после чистки и одного с личными данными', pages.length === 33 && [...usual, ...moscow, ...rare, ...long, ...twins].every(w => pages.includes(w.id) && b.files.includes(`wish/${w.id}/index.html`) && b.files.includes(`wish/${w.id}/cover.png`)) && [...empty, ...hidden].every(w => !pages.includes(w.id) && !b.files.includes(`wish/${w.id}/index.html`)));
ok('пропущенные желания названы в предупреждениях с причиной, желание с личными данными — нет', empty.every(w => b.log.includes(`::warning::Желание ${w.id} осталось без страницы для поиска: в `)) && /в названии не осталось букв/.test(b.log) && /в городе не осталось букв/.test(b.log) && !b.log.includes(hidden[0].id));
ok('шаг сообщает число пропусков: skipped=2, total=37, many=false; предупреждения — в сводке запуска', b.outputs.skipped === '2' && b.outputs.total === String(rows.length) && b.outputs.many === 'false' && !/::error::/.test(b.log) && b.summary.includes('предупреждения (3)') && b.summary.includes(empty[0].id));
const cities = readdirSync(join(b.out, 'category/city')).sort();
ok('«Москва», «москва», «Москва », «г. Москва», «МОСКВА.» — одна папка и одна страница со всеми одиннадцатью желаниями', cities.filter(c => c.startsWith('mosk')).join() === 'moskva' && (b.read('category/city/moskva/index.html').match(/<li><a href="[^"]*wish\//g) || []).length === 11 && b.read('category/city/moskva/index.html').includes('<h1>Что хотят купить · Москва</h1>'), cities);
ok('на странице желания город записан как в справочнике', b.read(`wish/${moscow[4].id}/index.html`).includes('<li>Москва</li>') && b.read(`wish/${moscow[10].id}/index.html`).includes('<li>Москва</li>'));
ok('редкий знак в название страницы не попадает', b.read(`wish/${rare[0].id}/index.html`).includes('<h1>Чайник с редким знаком</h1>') && !/[\uFFFE\u0007\u202E]/.test(b.read(`wish/${rare[0].id}/index.html`) + b.read(`wish/${rare[1].id}/index.html`)));
ok(`город из ста букв: папка не длиннее ${SLUG_MAX} знаков, название на странице — не длиннее ${CITY_MAX}`, cities.every(c => c.length <= SLUG_MAX) && cities.some(c => c.length === SLUG_MAX && /^(sch)+$/.test(c)) && b.files.every(f => f.split('/').every(part => part.length <= 80)) && b.read(`wish/${long[0].id}/index.html`).includes('<li>' + 'щ'.repeat(CITY_MAX - 1) + '…</li>'), cities);
ok('два разных города с одним адресом папки: страница одного собрана, про второй — предупреждение, сборка идёт', cities.includes('orel') && /::warning::Страница города не собрана: адрес category\/city\/orel\/ уже занят другим городом \(желаний: 5\)/.test(b.log) && twins.every(w => pages.includes(w.id)));
ok('карта сайта: страница города — один раз, пропущенных желаний в ней нет', (s => s.split('category/city/moskva/elektronika/</loc>').length === 2 && !s.includes('category/city/moskva/</loc>') && pages.every(id => s.includes(`wish/${id}/`)) && empty.every(w => !s.includes(w.id)))(b.read('sitemap.xml')));
ok('страницы категорий и справочника собраны как обычно', ['category/index.html', 'category/elektronika/index.html', 'guide/index.html', 'prodavcam/index.html', 'biznesu/index.html', 'open/index.html'].every(f => b.files.includes(f)) && b.read('category/elektronika/index.html').includes('Ноутбук для учёбы'));

// Пп. 957, 983: порог на точных карточках, предпочтение локальной странице, сохранение адреса.
{
  const local = ['Телефон','Планшет','Колонки','Монитор','Камера'].map(title=>wish(title,'Екатеринбург',{seo_author_test:'A'}));
  const others = [wish('Диван','Екатеринбург',{category:'Мебель',seo_author_test:'B'}),wish('Стол','Екатеринбург',{category:'Мебель',seo_author_test:'C'})];
  const exact=build([...local,...others]);
  ok('957: трое авторов города, но только один электроники — раздел города не создаётся',exact.code===0&&exact.files.includes('category/city/ekaterinburg/index.html')&&!exact.files.includes('category/city/ekaterinburg/elektronika/index.html'),exact.log);
  const contacts=build([...local,wish('Позвони мне','Екатеринбург',{category:'Мебель',seo_author_test:'B'}),wish('Напиши мне в WhatsApp','Екатеринбург',{category:'Мебель',seo_author_test:'C'})]);
  ok('957: исключённые заголовки не добавляют авторов на страницу города',contacts.code===0&&!contacts.files.includes('category/city/ekaterinburg/index.html'),contacts.log);
  const multi=local.map((w,i)=>({...w,seo_author_test:'a'+i%3})).concat(['Диван','Стол','Шкаф','Кресло','Кровать'].map((title,i)=>wish(title,'Екатеринбург',{category:'Мебель',seo_author_test:'a'+i%3})));
  const base=build(multi), e='category/city/ekaterinburg/elektronika/index.html', m='category/city/ekaterinburg/mebel/index.html';
  const map=base.read('sitemap.xml');
  ok('983: локальные разделы предпочтительны, общий раздел закрыт от индекса',base.code===0&&base.files.includes(e)&&base.files.includes(m)&&map.includes(e.replace('index.html','</loc>'))&&map.includes(m.replace('index.html','</loc>'))&&!map.includes('/category/elektronika/</loc>')&&base.read('category/elektronika/index.html').includes('noindex')&&base.read(e).includes('Электроника в Екатеринбурге: что хотят купить')&&base.read(e).includes('Написать, что хочу купить'));
  const runInto = (rows,out) => {
    const list=join(dir,'reuse-'+(++n)+'.json');writeFileSync(list,JSON.stringify(rows));
    return spawnSync(process.execPath,['build-seo.mjs','--wishes',list,'--out',out],{encoding:'utf8'});
  };
  const out=base.out, read=f=>readFileSync(join(out,f),'utf8');
  const extra=wish('Камера в другом городе','Москва');
  let r=runInto([...multi,extra],out);
  ok('983: второй город открывает общий раздел, локальный адрес остаётся',r.status===0&&read('sitemap.xml').includes('/category/elektronika/</loc>')&&existsSync(join(out,e)),r.stderr);
  r=runInto(multi,out);
  ok('983: при закрытии желания второго города локальный адрес остаётся',r.status===0&&!read('sitemap.xml').includes('/category/elektronika/</loc>')&&existsSync(join(out,e)));
  r=runInto(multi.slice(1),out);
  ok('983: меньше пяти — адрес сохранён без индекса и карточек, ссылка на каталог',r.status===0&&existsSync(join(out,e))&&read(e).includes('noindex')&&!read('sitemap.xml').includes(e.replace('index.html','</loc>'))&&read(e).includes('Смотреть желания в каталоге')&&!read(e).includes('wish/'));
  const history=JSON.parse(read('category/city/pages.json'));
  writeFileSync(join(out,'category/city/pages.json'),JSON.stringify(history.map(x=>x.path===e.replace('index.html','')?{...x,lastReady:'2000-01-01'}:x)));
  r=runInto(multi.slice(1),out);
  ok('983: после 30 дней неполная страница удаляется',r.status===0&&!existsSync(join(out,e)));
}

// Новый аудит, п. 737: раздел без разрешённых желаний не говорит «желаний нет», а ведёт в каталог с этим разделом
const tree = {}; vm.runInNewContext(readFileSync(new URL('../../categories.js', import.meta.url), 'utf8') + '\n;globalThis.__t = categoryTree;', tree);
const sections = b.files.filter(f => /^category\/[^/]+\/index\.html$/.test(f)).map(b.read), cats = [...tree.__t].map(c => c[1]);
const target = html => new URL(new JSDOM(html).window.document.querySelector('.actions a.btn:not(.ghost)').getAttribute('href'), 'https://s.test/-/category/x/');
ok('24 раздела: главная кнопка — каталог с этим разделом, рядом прежние две', sections.length === 24 && sections.map(h => target(h).searchParams.get('cat')).sort().join() === cats.sort().join() && sections.every(h => target(h).pathname === '/-/' && target(h).searchParams.get('go') === 'catalog' && (/<h1>(?:Услуги|Работа):/.test(h) ? /Написать, что мне нужно<\/a>.*Я продавец<\/a>/ : /Написать, что хочу купить<\/a>.*Я продавец<\/a>/).test(h)));
ok('фразы «пока нет открытых желаний» нет ни на одной странице; пустой раздел — честный текст и запрет показа в поиске', b.files.filter(f => f.endsWith('.html')).every(f => !/пока нет открытых желаний/i.test(b.read(f))) && /Желания этого раздела — в каталоге ГИММИ/.test(b.read('category/avto/index.html')) && /name="robots" content="noindex"/.test(b.read('category/avto/index.html')) && !/noindex/.test(b.read('category/elektronika/index.html')));
ok('общая страница разделов тоже ведёт в каталог', target(b.read('category/index.html')).search === '?go=catalog');

// Новый аудит, п. 740: у кнопок страницы желания разные адреса, в описании последнее поле не слипается с призывом, 404 работает без скриптов
{
  const html = b.read(`wish/${usual[0].id}/index.html`), doc = new JSDOM(html).window.document, links = [...doc.querySelectorAll('.wish .actions a')].map(x => x.getAttribute('href'));
  ok('«Предложить свой вариант» и «Хочу такое же» ведут на разные адреса', links.join() === `../../?wish=${usual[0].id},../../?wish=${usual[0].id}&same=1`, links);
  ok('описание для поиска: перед призывом точка, и только одна', /Цвет: зелёный\. Предложи свой вариант/.test(doc.querySelector('meta[name=description]').content) && b.files.filter(f => /^wish\/.*html$/.test(f)).every(f => !/[^.!?…] Предложи свой вариант|\.\. Предложи/.test(b.read(f).match(/name="description" content="([^"]*)"/)[1])));
  const lost = new JSDOM(readFileSync(new URL('../../404.html', import.meta.url), 'utf8')).window.document, base = new URL(JSON.parse(readFileSync(new URL('../../site.config.json', import.meta.url), 'utf8')).site).pathname;
  ok('404: ссылки в разметке — полный путь сайта из site.config.json', lost.querySelector('#home').getAttribute('href') === base && lost.querySelector('#cats').getAttribute('href') === base + 'category/' && base === '/-/');
}
// Новый аудит, п. 738: срок желания вышел раньше, чем обновился сайт, — страница сама прячет текст и просит её не показывать
{
  const old = wish('Самокат для сына', 'Казань', { expires_at: '2026-01-01T00:00:00Z' }), live = wish('Самокат для дочки', 'Казань', { expires_at: '2126-01-01T00:00:00Z' }), out = build([...usual, old, live]);
  const show = w => { const dom = new JSDOM(out.read(`wish/${w.id}/index.html`), { url: `https://s.test/-/wish/${w.id}/`, runScripts: 'outside-only' }); dom.window.eval(readFileSync(new URL('../../open-wish-v164.js', import.meta.url), 'utf8')); return dom.window.document; };
  const gone = show(old), here = show(live);
  ok('срок вышел: текста и бюджета нет, noindex стоит, кнопка ведёт к желанию в ГИММИ', !/Самокат|15 0/.test(gone.querySelector('main .card').textContent + gone.title) && gone.querySelector('meta[name=robots]')?.content === 'noindex' && gone.querySelector('.card a.btn').getAttribute('href') === '../../?wish=' + old.id);
  ok('срок не вышел: страница не меняется', /Самокат для дочки/.test(here.querySelector('.card h1').textContent) && !here.querySelector('meta[name=robots]') && here.querySelectorAll('.card .actions a').length === 2);
}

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
ok('публикация: шаг страниц отдаёт число пропусков и не глушит ошибку сборки', /id: seo\n/.test(seoStep) && /\n          node build-seo\.mjs --withhold-wishes(?: #[^\n]*)?\n/.test(seoStep) && !/\|\| true|continue-on-error/.test(seoStep) && /many: \$\{\{ steps\.seo\.outputs\.many \}\}/.test(flow));
ok('публикация: при many=true владельцу создаётся задача — отдельным заданием со своим правом, после выкладки', /needs: deploy\n    if: needs\.deploy\.outputs\.many == 'true'/.test(notice) && /permissions:\n      issues: write\n/.test(notice) && /gh issue create/.test(notice) && !/issues: write/.test(flow.slice(0, flow.indexOf('\n  skipped:'))) && !/\bwish\b|title/i.test(notice.match(/gh issue create[^\n]*/)[0].replace(/-t "\$T"/, '')));

// 6. Настоящая ошибка сборки по-прежнему останавливает публикацию
const broken = build('{"это": "не список"');
ok('нечитаемый список желаний — код 1, страницы не записаны', broken.code === 1 && broken.files.length === 0, broken.log.slice(-300));
const noOut = spawnSync(process.execPath, ['build-seo.mjs', '--wishes', join(dir, 'wishes-1.json')], { encoding: 'utf8' });
ok('проверочные желания без отдельной папки не принимаются: в папку сайта они попасть не могут', noOut.status === 1 && /--wishes работает только вместе с --out/.test(noOut.stderr));
const src = readFileSync(new URL('../../build-seo.mjs', import.meta.url), 'utf8');
ok('сбой чтения желаний из базы и ошибка в справочнике не перехватываются', /if \(!r\.ok\) throw Error\(`Не удалось получить желания/.test(src) && /throw Error\('Проверь статью '/.test(src) && !/Совпали адреса городов/.test(src));
ok('перед желаниями сборка проверяет себя на обычном желании: сломанный шаблон или обложка — ошибка, а не пропуск всех желаний', /await wishFiles\(prepare\(\{ id: '00000000-0000-4000-8000-000000000000'/.test(src) && src.indexOf('await wishFiles(prepare(') < src.indexOf('await each(loaded'));


// 7. Аудит 119, п. 855: адрес, имя и «звоните» не попадают ни в текст страницы, ни в описание для выдачи; обычные слова остаются
const WORDS = personalWords(readFileSync(new URL('../../same-v108.js', import.meta.url), 'utf8'));
const PRIVATE_LINES = [
  'Адрес: улица Ленина, 5, кв. 12', 'Меня зовут Анна, звоните после 18', 'Меня зовут Анна, дома после 18',
  'Ребёнка зовут Миша, живём у метро Кремлёвская', 'ул. Ленина 5', 'ул.Ленина, д.5', 'Доставка на улицу 8 Марта, 5, подъезд 2',
  'улица Ленина 5 - 3 этаж', 'улица Ленина 5, 45 м²', 'проспект Мира, дом 10', 'пр-т Ленина 24/8, кв 12', 'Сибирский переулок, 12',
  'Московское шоссе 12', 'наб. Макарова, 3', 'мкр. Солнечный 5, кв.12', 'Квартира: 12', 'квартира № 12, домофон 12', 'кв 5 этаж 2', '(кв. 12)',
  'дом 5, корпус 2', 'живу в доме № 5', '2-й подъезд, код 45', 'подъезд № 3', 'Домофон 45К', 'по адресу Гагарина 3', 'Звоните после 18',
  'Позвоните мне', 'Пишите в вотсап', 'напишите в WhatsApp', 'тел. 22-33-44', 'телефон 343-22-33', 'Спросить Анну', '+7 912 345-67-89', 'почта a@b.ru',
  't.me/ivanov', 'проспект Космонавтов 12 квартира 45, 3 этаж', 'бульвар Есенина 1905 года, 7', 'улица 50 лет Октября, 5',
  'Нужно привезти на ул. Малышева, 36, офис 5',
  'Мой ник в телеграме petr1990', 'Telegram ivanov_ivan', 'ivan собака mail точка ru', 'А123ВС777', 'XTA210990Y2766389',
  'ник max vik2026', 'вк: user_name', 'тг petr1990', 'пиши max ivanov', 'Telegram: user123'
];
const PLAIN_LINES = [
  'Ремонт квартиры 45 м²', 'Ремонт квартиры 45-50 м²', 'Квартира 2-комнатная, 3-й этаж', '3-й этаж, лифт есть', 'этаж 5 из 9', 'Дом 120 м²',
  'Дом 2 этажа', 'Площадь: 45 м²', 'Общая площадь 45,5 кв. м, 2 комнаты', 'Камера для улицы, 5 МП', 'Размер: 250 × 160 см',
  'Бюджет: 12 000 - 15 000 ₽', 'Дверь для подъезда', 'Домофон на 2 подъезда', 'Дверной звонок', 'Опиши состояние и комплект', 'Телефон 128 ГБ',
  'телефон 15 Pro', 'Телефон для бабушки', 'Цвет: зелёный', 'Нужен чек и гарантия.', 'Самовывоз, доставка до квартиры', 'Уличный светильник, 2 шт',
  'Пробег: до 100 000 км', 'Год: 2018–2020', 'Велосипед для шоссе 28 дюймов', 'Табличка с адресом', 'Кухня 9 м², дом панельный',
  'Город и доставка: самовывоз', 'Состояние: новое', 'Квартира в новостройке, 60 кв.м',
  'чехол для телефона Max', 'наклейка Telegram', 'iPhone 15 Pro Max 256', 'чехол Max Samsung', 'Артикул: ABC-12345', 'ВК 256', 'наклейка Telegram logo'
];
ok(`личные строки узнаются все (${PRIVATE_LINES.length})`, PRIVATE_LINES.every(l => personal(l, WORDS)), PRIVATE_LINES.filter(l => !personal(l, WORDS)));
ok(`обычные строки не трогаются (${PLAIN_LINES.length})`, PLAIN_LINES.every(l => !personal(l, WORDS)), PLAIN_LINES.filter(l => personal(l, WORDS)));
ok('подпись «Адрес:» без значения забирает и следующую строку', publicLines('Адрес:\nЛенина 5\nЦвет: белый', WORDS).join() === 'Цвет: белый');
ok('пропал список слов в same-v108.js — сборка останавливается, а не публикует без проверки', (() => { try { personalWords('const X = 1;'); return false; } catch (e) { return /не найден список PERSONAL/.test(e.message); } })());
{
  const home = wish('Ремонт кухни 9 м²', 'Екатеринбург', { category: 'Услуги', description: 'Адрес: улица Ленина, 5, кв. 12\nМеня зовут Анна\nРемонт квартиры 45 м²\nСрок: до марта' });
  const kid = wish('Няня для ребёнка 3 лет', 'Казань', { category: 'Услуги', description: 'Ребёнка зовут Миша, живём у метро Кремлёвская\nЗвоните после 18' });
  const street = wish('Уборка на улице Ленина, 5', 'Казань', { category: 'Услуги' }), place = wish('Диван угловой', 'Казань, ул. Мира 7', { category: 'Мебель' });
  const all = PRIVATE_LINES.map((l, i) => wish('Полка настенная ' + 'абвгдежзиклмнопрстуфхцчшэюя'[i % 27] + (i > 26 ? 'ы' : ''), 'Казань', { description: l + '\nЦвет: белый' }));
  const ordinary = PLAIN_LINES.slice(-7).map(title => wish(title, 'Казань', { description: 'Цвет: белый' }));
  const secretTitle = wish('Telegram ivanov_ivan', 'Казань');
  const p = build([home, kid, street, place, ...all, ...ordinary, secretTitle]), html = p.read(`wish/${home.id}/index.html`), meta = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1];
  ok('на странице и в описании для выдачи нет адреса и имени, а «Ремонт квартиры 45 м²» и срок остались', p.code === 0 && !/Ленина|кв\. 12|Анна|Адрес/.test(html) && /Ремонт квартиры 45 м²/.test(html) && /Срок: до марта/.test(meta), { meta, log: p.log.slice(-300) });
  ok('имя ребёнка, метро и «звоните» на страницу не попали', !/Миша|Кремлёвская|Звоните/.test(p.read(`wish/${kid.id}/index.html`)));
  const ids = JSON.parse(p.read('wish/pages.json'));
  ok('адрес в названии или городе — страницы нет совсем', !ids.includes(street.id) && !ids.includes(place.id) && ids.includes(home.id));
  ok('обычные названия Max/Telegram и артикул остаются на поисковой странице, личный ник в заголовке исключён', !ids.includes(secretTitle.id) && ordinary.every(w => ids.includes(w.id) && p.read(`wish/${w.id}/index.html`).includes(w.title)));
  const every = p.files.filter(f => /\.(html|xml|json)$/.test(f) && /^(wish|category|prodavcam|sitemap)/.test(f)).map(f => p.read(f)).join('\n');
  const found = PRIVATE_LINES.map(l => l.replace(/^[^:]{1,9}:\s*(?=.{5})/, '')).filter(l => every.includes(l));
  ok('ни одна личная строка из набора не нашлась ни на одной странице', found.length === 0, found);
}

// 8. Аудит 119, п. 867: «купить» — только у товаров; услуги, работа и аренда названы своими словами
{
  const T = [['Няня для ребёнка 3 лет', 'Няни и сиделки', 'ищу исполнителя', 'бюджет заказчика'], ['Ремонт кухни 9 м²', 'Услуги', 'ищу исполнителя', 'бюджет заказчика'], ['Продавец в пекарню', 'Ищу сотрудника', 'ищу сотрудника', 'оплата'],
    ['Курьер на выходные', 'Курьеры и водители', 'работа', 'оплата'], ['Квартира у парка', 'Аренда жилья на длительный срок', 'хочу снять', 'бюджет арендатора'], ['Комната для студента', 'Комнаты', 'хочу снять', 'бюджет арендатора'], ['Диван угловой', 'Мебель', 'хочу купить', 'бюджет покупателя'], ['Квартира в новостройке', 'Новостройки', 'хочу купить', 'бюджет покупателя']];
  const list = T.map(([title, category]) => wish(title, 'Казань', { category, description: category === 'Комнаты' ? 'Что нужно: Снять на длительный срок' : 'Состояние: любое' })), p = build(list);
  const head = f => { const h = p.read(f); return { title: h.match(/<title>([^<]*)/)[1], og: h.match(/og:title" content="([^"]*)/)[1], h1: h.match(/<h1>([^<]*)/)[1], html: h }; };
  const wrong = T.map(([title, , want, price], i) => ({ title, want, price, ...head(`wish/${list[i].id}/index.html`) })).filter(x => !x.title.startsWith(`${x.h1} — ${x.want}, Казань`) || x.og !== x.title || !x.html.includes(`<small>${x.price}`) || (x.want !== 'хочу купить' && /купить/.test(x.title + x.html.match(/name="description" content="([^"]*)/)[1])));
  ok('заголовок, превью и подпись цены — по разделу; «купить» осталось только у дивана и новостройки', p.code === 0 && !wrong.length, wrong.map(x => x.title));
  const sect = ['uslugi', 'rabota', 'nedvizhimost', 'mebel'].map(x => head(`category/${x}/index.html`)).map(x => x.h1);
  ok('страницы разделов: «что нужно сделать», «кого и что ищут», «купить и снять», «что хотят купить»', sect.join('|') === 'Услуги: что нужно сделать|Работа: кого и что ищут|Недвижимость: что хотят купить и снять|Мебель: что хотят купить', sect);
  ok('страница города с услугами и работой: «Что ищут · Казань»', head('category/city/kazan/index.html').h1 === 'Что ищут · Казань');
}

// 9. Аудит 119, п. 864: метка из рекламы доезжает до приложения со страниц «Продавцам», «Бизнесу», раздела и справочника
{
  const code = readFileSync(new URL('../../theme-static-v164.js', import.meta.url), 'utf8'), p = build([wish('Диван угловой', 'Казань', { category: 'Мебель' })]);
  const show = async (path, search) => {
    const dom = new JSDOM(p.read(path + 'index.html').replace(/<script src="[^"]*theme-static-v164\.js"><\/script>/, () => `<script>${code.replace('document.currentScript.src', "'https://s.test/-/theme-static-v164.js'")}</script>`), { url: 'https://s.test/-/' + path + search, runScripts: 'dangerously' });
    if (dom.window.document.readyState !== 'complete') await new Promise(done => dom.window.addEventListener('load', done));
    const wrote = dom.window.localStorage.length + dom.window.sessionStorage.length + dom.window.document.cookie.length;
    return { wrote, app: [...dom.window.document.querySelectorAll('a[href]')].map(a => new URL(a.href)).filter(u => u.pathname === '/-/'), docs: [...dom.window.document.querySelectorAll('a[href*="docs.html"]')].map(a => a.getAttribute('href')), all: [...dom.window.document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')) };
  };
  const AD = '?utm_source=vk&utm_medium=cpc&utm_campaign=zima&phone=79990000000&gclid=1';
  for (const path of ['prodavcam/', 'biznesu/', 'category/', 'category/mebel/', 'guide/', 'guide/seller/']) {
    const x = await show(path, AD);
    ok(`${path}: три метки — во всех ссылках приложения, остальное из адреса не взято, на устройство не записано`, x.app.length > 1 && x.app.every(u => u.searchParams.get('utm_source') === 'vk' && u.searchParams.get('utm_medium') === 'cpc' && u.searchParams.get('utm_campaign') === 'zima' && !/phone|gclid/.test(u.search)) && !x.wrote && x.docs.every(h => !/utm/.test(h)), x.app.map(String));
  }
  const go = (await show('prodavcam/', AD)).app.find(u => u.searchParams.has('joinSeller')), b = (await show('biznesu/', AD)).app.find(u => u.searchParams.has('business'));
  ok('своё в ссылке остаётся: joinSeller=1#prodavcam и business=1', go?.hash === '#prodavcam' && go.searchParams.get('joinSeller') === '1' && b?.searchParams.get('business') === '1');
  ok('без метки ссылки прежние', (await show('prodavcam/', '')).all.every(h => !/utm/.test(h)) && (await show('prodavcam/', '?x=1')).all.join() === [...p.read('prodavcam/index.html').matchAll(/<a[^>]* href="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&')).join());
}

// SEO-003, SEO-004, SEO-006
{
  const wish = (n, city) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, title: 'Стол ' + n, description: '', category: 'Столы и стулья', city, budget: 100, created_at: '2026-12-01T00:00:00Z', ...(n === 1 ? { updated_at: '2026-12-20T10:00:00Z' } : {}) });
  const empty = build([]), open = build([wish(1, 'Москва'), wish(2, 'Казань')]), robots = r => /noindex/.test(r.read('category/index.html').split('</head>')[0]);
  ok('SEO-003: все разделы закрыты — оглавления нет в карте сайта и в поиске', robots(empty) && !empty.read('sitemap.xml').includes('/category/'));
  ok('SEO-003: открылся раздел — оглавление вернулось само', open.code === 0 && !robots(open) && open.read('sitemap.xml').includes('/category/</loc>') && open.read('sitemap.xml').includes('/category/mebel/</loc>'), open.log);
  const map = open.read('sitemap.xml'), line = n => map.split('\n').find(l => l.includes(wish(n).id)) || '';
  ok('SEO-006: дата в карте — дата правки желания; нет её — даты нет, дата публикации за неё не выдаётся', line(1).includes('<lastmod>2026-12-20<') && line(2) && !line(2).includes('lastmod'), [line(1), line(2)]);
  const graph = JSON.parse(open.read(`wish/${wish(1).id}/index.html`).match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'], crumbs = graph.find(x => x['@type'] === 'BreadcrumbList').itemListElement, demand = graph.find(x => x['@type'] === 'Demand');
  ok('SEO-006: в крошках настоящий раздел, у желания нет чужого свойства category', crumbs[1].name === 'Мебель' && crumbs[1].item.endsWith('/category/mebel/') && demand && !('category' in demand), crumbs);
  const more = JSON.parse(readFileSync(new URL('../../docs-src/guide-more.json', import.meta.url), 'utf8'));
  ok('SEO-004: у четырёх статей заголовок — вопрос, дата правки и не меньше 300 слов', Object.keys(more).length === 4 && Object.entries(more).every(([id, m]) => { const d = new JSDOM(empty.read(`guide/${id}/index.html`)).window.document; return d.querySelector('h1').textContent === m.ask && d.title.startsWith(m.ask) && d.querySelector('article').textContent.split(/\s+/).length >= 300 && empty.read('sitemap.xml').includes(`/guide/${id}/</loc><lastmod>${m.updated}<`); }));
}

// Аудит .121, пп. 10–12: полезные редакционные материалы доступны людям без индексации демоверсии.
{
  const source = JSON.parse(readFileSync(new URL('../../guide-editorial.json', import.meta.url), 'utf8'));
  const ids = source.map(a => a.id);
  const paths = source.map(a => 'guide/' + a.id + '/index.html');
  const demo = buildWithEnv([], { SITE_URL: 'https://kraftka98.github.io/-/', GIMMI_EDITORIAL_INDEX: '1' });
  const disabled = buildWithEnv([], { SITE_URL: 'https://gimmi.example/', GIMMI_EDITORIAL_INDEX: '' });
  const allowed = buildWithEnv([], { SITE_URL: 'https://gimmi.example/', GIMMI_EDITORIAL_INDEX: '1' });
  const insecure = buildWithEnv([], { SITE_URL: 'http://gimmi.example/', GIMMI_EDITORIAL_INDEX: '1' });
  const parsed = (run, path) => new JSDOM(run.read(path)).window.document;
  const hidden = run => run.code === 0 && paths.every((path, i) => parsed(run, path).querySelector('meta[name=robots]')?.content === 'noindex' && !run.read('sitemap.xml').includes('guide/' + ids[i] + '/'));
  ok('редакционные страницы реально собраны: github.io не индексируется даже с флагом; другой домен без явного флага или HTTPS тоже закрыт', hidden(demo) && hidden(disabled) && hidden(insecure));
  ok('после согласования переноса: только HTTPS и явный флаг добавляют редакционные страницы в sitemap', allowed.code === 0 &&
    paths.every((path, i) => !parsed(allowed, path).querySelector('meta[name=robots]') && allowed.read('sitemap.xml').includes('https://gimmi.example/guide/' + ids[i] + '/')));
  const pages = paths.map(path => parsed(demo, path));
  ok('909: редакционные даты, справка Apple и точные инструкции', pages.every(p=>p.querySelector('time[datetime]')) && !JSON.stringify(source).includes('с пробегом') && pages.some(p=>p.querySelector('a[href^="https://support.apple.com/ru-ru/"]') && p.body.textContent.includes('Об этом устройстве')));
  const article = p => [...p.querySelectorAll('script[type="application/ld+json"]')].map(el => JSON.parse(el.textContent)).flatMap(x => x['@graph']);
  ok('все материалы — разные содержательные статьи с одним H1, уникальными title и description, корректным canonical и без разметки товара/отзыва/цены',
    pages.length >= 4 && new Set(pages.map(p => p.title)).size === pages.length &&
    new Set(pages.map(p => p.querySelector('meta[name=description]').content)).size === pages.length &&
    pages.every((p, i) => {
      const schema = article(p).map(x => x['@type']);
      const url = 'https://kraftka98.github.io/-/guide/' + ids[i] + '/';
      return p.querySelectorAll('h1').length === 1 && p.querySelector('main article').textContent.length > 1000 &&
        p.querySelectorAll('main h2').length >= 3 && p.querySelector('link[rel=canonical]').href === url &&
        p.querySelector('meta[property="og:url"]').content === url && schema.includes('Article') &&
        !schema.some(t => ['Product', 'Offer', 'Review', 'AggregateRating'].includes(t));
    }));
  ok('справочник и существующие статьи ссылаются на новые руководства, все ссылки на связанные материалы реально существуют; CTA ведёт в ГИММИ',
    ids.every(id => demo.read('guide/index.html').includes('href="./' + id + '/"')) &&
    source.every((a, i) => a.related.every(id => demo.files.includes('guide/' + id + '/index.html') &&
      pages[i].querySelector('a[href="../' + id + '/"]')) &&
      pages[i].querySelector('.actions a[href="../../"]') &&
      pages[i].querySelector('.actions a[href="../../?go=catalog"]')) &&
    demo.read('guide/wish/index.html').includes('href="../buy-iphone-ekaterinburg/"'));
  ok('категории доступны без JS: обычная ссылка в блоке категорий не ломает прежний путь в фильтры каталога',
    (home => home.querySelector('.home-categories-v32 a[href="./category/"]')?.textContent === 'Справочник категорий' &&
      home.querySelector('.home-categories-v32 button[data-on-click]')?.getAttribute('data-on-click').includes('openCatalogFiltersV2321()'))(
      new JSDOM(readFileSync(new URL('../../index.src.html', import.meta.url), 'utf8')).window.document));
}

rmSync(dir, { recursive: true, force: true });
console.log(`wish_pages_v164: пройдено ${passed}`);
