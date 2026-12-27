// ГИММИ 164.3.87 (аудит, п. 041): карточку желания рисует и меняет один модуль — wish-card-v164.js.
// Остальные модули отдают данные через gimmiCard.from(…). Здесь — проверка кода: где есть разметка карточки
// и какие модули вообще обращаются к карточкам на странице (список с причиной; новый модуль сюда просто так не попадёт).
import { readFileSync, readdirSync } from 'node:fs';
const files = readdirSync('.').filter(f => /\.js$/.test(f) && !/^bundle-|^vendor/.test(f));
const text = Object.fromEntries(files.map(f => [f, readFileSync(f, 'utf8')]));
let failed = 0;
const check = (name, bad) => { console.log((bad.length ? 'FAIL ' : 'ok  ') + name + (bad.length ? ': ' + bad.join('; ') : '')); if (bad.length) failed++; };

const TEMPLATE = { 'wish-card-v164.js': 'плитка, полная и ранняя карточка', 'catalog-feed-v152.js': 'вид «строка каталога»' };
check('разметка карточки — только в модуле карточки и в виде каталога', files.filter(f => /<article class="card wish-card/.test(text[f]) && !TEMPLATE[f]));

const READS = {
  'auction-discovery.js': 'какие карточки на экране', 'catalog-feed-v152.js': 'нажатие на строку', 'sheet-v164.js': 'место карточки, в которую садится закрытое окно', 'catalog-v149.js': 'длинный список: сколько рядов держать',
  'catalog-v76.js': 'плавная перестановка при сортировке', 'clarity-v36.js': 'возврат к месту в ленте', 'corp-v145.js': 'есть ли карточки, ради которых читать данные',
  'feed-early-v157.js': 'готов ли настоящий каталог, чтобы снять временный экран',
  'insight-v151.js': 'учёт показов', 'premium-v64.js': 'наклон под курсором и строка подсказок', 'stars-v151.js': 'для каких желаний спросить группу',
  'updated-v124.js': 'видны ли «Мои дела»', 'ux-v138.js': 'возврат фокуса после окна', 'view-v69.js': 'нажатие на плитку', 'core-v72.js': 'какие тексты не трогать', 'ui-icons.js': 'какие тексты не трогать',
  'wish-guidance-v32.js': 'строка о предложениях в окне желания, а не на карточке'
};
const touch = /(?:querySelector(?:All)?|closest|matches)\?*\.?\(\s*[^)]*(?:\.wish-card|\.wcard-v152|\[data-wish-id)/;
check('к карточкам на странице обращаются только модули из списка', files.filter(f => f !== 'wish-card-v164.js' && touch.test(text[f]) && !READS[f]));
check('в списке нет лишних модулей', Object.keys(READS).filter(f => !text[f] || !/wish-card|wcard-v152|data-wish-id/.test(text[f])));

/* Части карточки ставит только её модуль: другой модуль не создаёт их узлы сам. */
const PART = { 'wmark-v164': 'число предложений словами и «Будь первым»', 'data-corp-card-v145': 'корпоративный заказ', 'data-upd-wish-v124': '«Было → Стало»', 'data-unit-near-v122="wish"': 'за что бюджет', 'data-cover-v77': 'рисунок без фото' };
for (const [mark, what] of Object.entries(PART))
  check('часть карточки «' + what + '» ставит модуль карточки', files.filter(f => f !== 'wish-card-v164.js' && text[f].includes(mark) && !/gimmiCard\.(from|emptyCover)/.test(text[f])));

const SOURCES = ['status', 'art', 'unit', 'offers', 'activity', 'updates', 'hold', 'corp', 'group', 'standing'];
const given = [...files.filter(f => f !== 'wish-card-v164.js').map(f => text[f]).join('\n').matchAll(/gimmiCard\.from\('(\w+)'/g)].map(m => m[1]);
check('у каждого источника ровно один поставщик', SOURCES.filter(s => given.filter(g => g === s).length !== 1).concat(given.filter(g => !SOURCES.includes(g))));
if (failed) { console.log(`card_module_v164: не пройдено ${failed}`); process.exit(1); }
console.log('card_module_v164: все проверки пройдены');
