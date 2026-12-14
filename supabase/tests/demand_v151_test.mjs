// ГИММИ 151 (CL-042): unit-тесты разбора голосовой фразы в поля желания (voice-parse-v151.js).
// Запуск: node supabase/tests/demand_v151_test.mjs   — без сети и без базы.
// Справочники городов и категорий берутся из рабочих файлов сайта (cities-data.js, categories.js), как в браузере.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
vm.runInThisContext(readFileSync(path.join(ROOT, 'cities-data.js'), 'utf8') + ';globalThis.russianCities = russianCities;');
vm.runInThisContext(readFileSync(path.join(ROOT, 'categories.js'), 'utf8') + ';globalThis.isKnownCategory = isKnownCategory;');
const require = createRequire(import.meta.url);
const { parseWishSpeechV151: parse, parseBudgetV151, parseCityV151 } = require(path.join(ROOT, 'voice-parse-v151.js'));

const NOW = new Date(2026, 11, 14, 10, 0, 0); // понедельник, 14 декабря 2026
let passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) passed++; else { failed++; console.log('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); } }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// [фраза, ожидаемые поля]. Поле title проверяется точно, если задано строкой, или регулярным выражением.
const CASES = [
  ['Хочу купить чёрный iPhone 15 Pro на 256 гигабайт до 70 тысяч рублей в Екатеринбурге', { title: 'iPhone 15 Pro 256 ГБ, чёрный', model: 'iPhone 15 Pro', category: 'Телефоны и аксессуары', budget: 70000, city: 'Екатеринбург', storage: '256 ГБ', color: 'чёрный', missing: [] }],
  ['хочу купить айфон пятнадцать про макс на двести пятьдесят шесть гигабайт до семидесяти тысяч в екатеринбурге', { title: 'iPhone 15 Pro Max 256 ГБ', budget: 70000, city: 'Екатеринбург', category: 'Телефоны и аксессуары' }],
  ['ищу диван от 30 до 40 тысяч в Перми', { title: 'Диван', category: 'Диваны и кресла', budget: 40000, budgetMin: 30000, city: 'Пермь' }],
  ['нужен шкаф от 15 тысяч до 25 тысяч рублей в Кирове', { budget: 25000, budgetMin: 15000, city: 'Киров', category: 'Шкафы и комоды' }],
  ['хочу машину за полтора миллиона в Нижнем Новгороде', { title: 'Машина', budget: 1500000, city: 'Нижний Новгород', category: 'Легковые автомобили' }],
  ['хочу тойоту камри 2018 года с пробегом до 100 тысяч км за 2 миллиона 300 тысяч в Новосибирске', { title: 'Toyota Камри', budget: 2300000, city: 'Новосибирск', year: '2018', mileage: '100000', condition: 'Б/у', category: 'Легковые автомобили' }],
  ['нужны зимние шины r16 до 20к в питере срочно', { title: 'Зимние шины R16', category: 'Шины и диски', budget: 20000, city: 'Санкт-Петербург', urgent: true, deadlineDays: 1 }],
  ['ищу самсунг галакси с24 ультра 8 на 256 в белом цвете не дороже 90 тысяч', { title: 'Samsung Galaxy S24 Ultra 256 ГБ, белый', budget: 90000, city: '', ram: '8 ГБ', storage: '256 ГБ', color: 'белый', missing: ['city'] }],
  ['хочу стиральную машину бош до сорока тысяч в Казани можно бу', { title: 'Стиральная машина Bosch', category: 'Стиральные машины', budget: 40000, city: 'Казань', condition: 'Не имеет значения' }],
  ['нужен телевизор 55 дюймов 4к до семидесяти пяти тысяч в Самаре к новому году', { title: 'Телевизор 4K', category: 'Телевизоры и проекторы', budget: 75000, city: 'Самара', diagonal: '55″', deadlineDays: 17 }],
  ['ищу кроссовки найк 43 размера новые в упаковке до 12000', { title: 'Кроссовки Nike', category: 'Обувь', budget: 12000, size: '43', condition: 'Новое', missing: ['city'] }],
  ['куплю пару кроссовок до 5 тысяч в Орле', { title: 'Пара кроссовок', budget: 5000, city: 'Орёл', quantity: 1, category: 'Обувь' }],
  ['нужно 10 мешков цемента до 20 декабря в Твери бюджет 6000', { title: '10 мешков цемента', quantity: 10, budget: 6000, city: 'Тверь', deadlineDays: 6, deadlineDate: '2026-12-20' }],
  ['хочу 2 штуки наушников airpods pro б/у', { title: 'Наушники AirPods Pro', quantity: 2, condition: 'Б/у', category: 'Наушники и колонки', missing: ['budget', 'city'] }],
  ['хочу велосипед в хорошем состоянии в Перми за десять тысяч', { title: 'Велосипед', city: 'Пермь', budget: 10000, condition: 'Б/у', category: 'Велосипеды' }],
  ['PlayStation 5 в Москве до 50 тысяч на этой неделе', { title: 'PlayStation 5', city: 'Москва', budget: 50000, deadlineDays: 5, category: 'Игры и приставки' }],
  ['хочу приставку пс5 за 45к в екб', { title: 'Приставка PlayStation 5', budget: 45000, city: 'Екатеринбург' }],
  ['нужен ноутбук для учёбы до пятницы', { title: 'Ноутбук для учёбы', category: 'Ноутбуки', deadlineDays: 4, deadlineDate: '2026-12-18', missing: ['budget', 'city'] }],
  ['нужна кроватка детская в Ростове-на-Дону за 5000 рублей', { title: 'Кроватка детская', budget: 5000, city: 'Ростов-на-Дону' }],
  ['репетитор по английскому для ребёнка в Уфе до 1500 рублей', { title: 'Репетитор по английскому для ребёнка', category: 'Обучение и репетиторы', budget: 1500, city: 'Уфа' }],
  ['ищу квартиру в Москве', { title: 'Квартира', category: 'Квартиры', city: 'Москва', missing: ['budget'] }],
  ['хочу макбук эйр м2 до ста тысяч в Санкт-Петербурге', { title: /^MacBook Air M2/, category: 'Ноутбуки', budget: 100000, city: 'Санкт-Петербург' }],
  ['нужен холодильник за 70к в Челябинске за неделю', { title: 'Холодильник', budget: 70000, city: 'Челябинск', deadlineDays: 7, category: 'Холодильники' }],
  ['ищу детскую коляску в Воронеже примерно 20 тысяч', { title: 'Детская коляска', budget: 20000, city: 'Воронеж', category: 'Коляски и автокресла' }],
  ['хочу кофемашину делонги до 35000 ₽ в Краснодаре', { title: "Кофемашина De'Longhi", budget: 35000, city: 'Краснодар', category: 'Кофемашины и кофеварки' }],
  ['куплю пылесос дайсон в Тюмени бюджет 40 тысяч новый', { title: 'Пылесос Dyson', budget: 40000, city: 'Тюмень', condition: 'Новое', category: 'Пылесосы и уборочная техника' }],
  ['хочу гитару в Ярославле до 15 тысяч', { title: 'Гитара', city: 'Ярославль', budget: 15000, category: 'Музыкальные инструменты' }],
  ['нужен перфоратор макита в Набережных Челнах до 12 тысяч', { title: 'Перфоратор Makita', city: 'Набережные Челны', budget: 12000, category: 'Электроинструменты' }],
  ['нужны 4 шины р17 летние в Ижевске до 30 тысяч', { city: 'Ижевск', budget: 30000, category: 'Шины и диски' }],
  ['ищу айпад для рисования до 60 тысяч в Сочи', { title: 'iPad для рисования', city: 'Сочи', budget: 60000, category: 'Планшеты и электронные книги' }],
  ['хочу купить смартфон за 1,5 млн', { budget: 1500000, category: 'Телефоны и аксессуары', missing: ['city'] }],
  ['ищу велосипед до 30 тысяч в Нижнем', { city: 'Нижний Новгород', budget: 30000 }],
  ['хочу lego technic до 20 000 рублей в Омске', { title: 'LEGO technic', budget: 20000, city: 'Омск', category: 'Игрушки' }],
  ['куплю подержанный холодильник в Чебоксарах', { title: 'Холодильник', city: 'Чебоксары', condition: 'Б/у', missing: ['budget'] }],
  ['хочу наушники в течение 3 дней в Иркутске до 10 тысяч', { title: 'Наушники', deadlineDays: 3, city: 'Иркутск', budget: 10000 }],
  ['нужен матрас 160 на 200 в Туле до 25 тысяч до конца месяца', { city: 'Тула', budget: 25000, deadlineDays: 17, category: 'Кровати и матрасы' }],
  ['хочу электросамокат до 40 тысяч к субботе', { budget: 40000, deadlineDays: 5, category: 'Самокаты и гироскутеры', missing: ['city'] }],
  ['мне нужна зимняя куртка 50 размера до 8 тысяч в Хабаровске', { title: 'Зимняя куртка', size: '50', budget: 8000, city: 'Хабаровск', category: 'Верхняя одежда' }],
  ['ищу 3 комплекта постельного белья в Калуге до 9000 рублей', { quantity: 3, city: 'Калуга', budget: 9000 }],
  ['нужен iPhone 13 восстановленный до 35 тысяч в Брянске', { title: 'iPhone 13, восстановленный', condition: 'Б/у', budget: 35000, city: 'Брянск' }],
  ['хочу ноутбук 16 гигабайт оперативки 512 гб до 80 тысяч в Казани', { ram: '16 ГБ', storage: '512 ГБ', budget: 80000, city: 'Казань', category: 'Ноутбуки' }],
  // ложные города
  ['куплю книгу Пушкин стихи', { city: '', category: 'Книги и журналы', missing: ['budget', 'city'] }],
  ['хочу диван в белом цвете до 30 тысяч', { city: '', color: 'белый', budget: 30000 }],
  ['ищу телефон в хорошем состоянии до 10 тысяч', { city: '', condition: 'Б/у', budget: 10000 }],
  ['нужен стол в наличии до 5000 рублей', { city: '', budget: 5000 }],
  ['хочу подарок маме на новый год до 3000', { city: '', budget: 3000 }],
  ['куплю шины в идеальном состоянии', { city: '', missing: ['budget', 'city'] }],
  ['ищу платье в красном цвете', { city: '', color: 'красный' }],
  // ложные бюджеты
  ['нужен телефон на 128 гигабайт', { budget: null, storage: '128 ГБ' }],
  ['хочу машину 2015 года', { budget: null, year: '2015' }],
  ['хочу телевизор 65 дюймов', { budget: null, diagonal: '65″' }],
  ['найти диван за 2 недели в Москве', { budget: null, deadlineDays: 14, city: 'Москва' }],
  ['нужна квартира 2к в Екатеринбурге до 5 миллионов', { budget: 5000000, city: 'Екатеринбург' }],
];

for (const [phrase, want] of CASES) {
  const got = parse(phrase, { now: NOW });
  for (const [key, value] of Object.entries(want)) {
    const actual = got[key];
    const ok = value instanceof RegExp ? value.test(actual) : eq(actual, value);
    check(`«${phrase}» → ${key}`, ok, { want: String(value), got: actual });
  }
  // Все распознанные категории должны существовать на сайте.
  if (got.category) check(`«${phrase}» → категория есть в справочнике`, isKnownCategory(got.category), got.category);
}
check('фраз в наборе ≥ 40', CASES.length >= 40, CASES.length);

// Ответы на уточняющие вопросы
const B = [['70 тысяч', 70000], ['до 70', 70000], ['семьдесят', 70000], ['5000', 5000], ['пять тысяч рублей', 5000], ['полтора миллиона', 1500000], ['от 30 до 40 тысяч', 40000], ['70к', 70000], ['не знаю', null]];
for (const [text, want] of B) check(`бюджет «${text}»`, (parseBudgetV151(text)?.budget ?? null) === want, parseBudgetV151(text));
const C = [['Екатеринбург', 'Екатеринбург'], ['в Перми', 'Пермь'], ['Питер', 'Санкт-Петербург'], ['нижний новгород', 'Нижний Новгород'], ['город Сочи', 'Сочи'], ['не знаю', ''], ['в белом', '']];
for (const [text, want] of C) check(`город «${text}»`, parseCityV151(text) === want, parseCityV151(text));

// Пустой и мусорный ввод не ломают разбор
check('пустая строка', eq(parse('').missing, ['title', 'budget', 'city', 'category']), parse(''));
check('мусор', parse('ээ ну это самое').title === '' || parse('ээ ну это самое').missing.includes('category'));
check('длинная фраза — название не длиннее 120', parse('хочу ' + 'очень хороший большой красивый '.repeat(20) + 'диван').title.length <= 120);

console.log(`\nразбор голосовой фразы: ${passed} пройдено, ${failed} не пройдено (${CASES.length} фраз)`);
process.exit(failed ? 1 : 0);
