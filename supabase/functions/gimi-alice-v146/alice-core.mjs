// ГИМИ v146: навык Алисы. Чистая логика без сети: разбор фраз и диалог. Используется вебхуком (index.ts) и тестами.
// Формат запросов и ответов — по документации Яндекс Диалогов (протокол 1.0).
import { CATEGORIES, CITIES } from './data.mjs';

const W = '(?![а-яa-z0-9])', B = '(?<![а-яa-z0-9])';
const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
export const clean = s => low(s).replace(/[«»"!?;:()]/g, ' ').replace(/,(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Категории: словарь «начало слова → раздел сайта». Знак ~ означает конец слова.
const CAT_RULES = [
  ['репетитор|урок[иа]~', 'Обучение и репетиторы'], ['уборк|клининг', 'Уборка'], ['грузчик|переезд|грузоперевоз', 'Грузоперевозки и переезды'],
  ['ремонт (квартир|ванн|кухн|комнат)|отделк[ау]', 'Ремонт и отделка'], ['ремонт (телефон|ноутбук|холодильник|стиральн|техник|компьютер|телевизор)', 'Ремонт техники'],
  ['шин[ыау]?~|резин[ауы]~|покрышк|литые диски|диски r|колес', 'Шины и диски'],
  ['умн\\S* час|смарт.?час|фитнес.?браслет|apple watch|эпл вотч', 'Умные часы и браслеты'],
  ['наушник|колонк|airpods|аирподс|эирподс', 'Наушники и колонки'],
  ['айфон|iphone|смартфон|телефон|самсунг галакси|samsung galaxy|xiaomi|сяоми|редми|хонор|honor', 'Телефоны и аксессуары'],
  ['планшет|айпад|ipad|электронн\\S* книг', 'Планшеты и электронные книги'],
  ['телевизор|проектор', 'Телевизоры и проекторы'],
  ['приставк|playstation|плейстейшн|плейстешн|xbox|иксбокс|nintendo|нинтендо', 'Игры и приставки'],
  ['фотоаппарат|объектив|зеркалк', 'Фотоаппараты и объективы'],
  ['квадрокоптер|дрон~|экшн.?камер|gopro', 'Квадрокоптеры и экшн-камеры'],
  ['видеорегистратор|навигатор', 'GPS-навигаторы и видеорегистраторы'],
  ['ноутбук|макбук|macbook', 'Ноутбуки'], ['монитор', 'Мониторы'],
  ['видеокарт|процессор|оперативн|материнск|ssd|жестк\\S* диск', 'Комплектующие'],
  ['принтер|мфу~|картридж', 'Оргтехника и расходные материалы'], ['роутер|маршрутизатор', 'Сетевое оборудование'],
  ['клавиатур|мышк|мышь|веб.?камер', 'Периферия'], ['компьютер|системн\\S* блок|системник', 'Настольные компьютеры'],
  ['холодильник|морозильн', 'Холодильники'], ['стиральн', 'Стиральные машины'], ['посудомо', 'Посудомоечные машины'],
  ['микроволнов|свч~', 'Микроволновые печи'], ['пылесос', 'Пылесосы и уборочная техника'],
  ['кондиционер|обогревател|вентилятор|увлажнител', 'Климатическая техника'], ['плит[ауы]~|варочн|духовк|духово', 'Плиты и духовые шкафы'],
  ['кофемашин|кофеварк', 'Кофемашины и кофеварки'], ['чайник|блендер|миксер|мультиварк|тостер|мясорубк|аэрогрил', 'Мелкая техника для кухни'],
  ['утюг|отпариват', 'Утюги и уход за одеждой'], ['водонагревател|бойлер', 'Водонагреватели'], ['швейн', 'Швейные машины'],
  ['коляск|автокресл', 'Коляски и автокресла'], ['детск\\S* (одежд|обув|куртк|комбинезон)', 'Детская одежда и обувь'],
  ['игрушк|лего~|lego|конструктор|кукл', 'Игрушки'], ['подгузник|памперс', 'Подгузники и гигиена'],
  ['кухонн\\S* гарнитур', 'Кухонные гарнитуры'], ['диван|кресл', 'Диваны и кресла'], ['кроват|матрас', 'Кровати и матрасы'], ['шкаф|комод', 'Шкафы и комоды'],
  ['стол|стул', 'Столы и стулья'], ['ковер|ковр', 'Ковры'], ['зеркал', 'Зеркала'],
  ['велосипед|велик', 'Велосипеды'], ['самокат|гироскутер', 'Самокаты и гироскутеры'], ['тренажер|гантел|штанг|бегов\\S* дорожк', 'Тренажёры и фитнес'],
  ['лыж|сноуборд|коньк', 'Зимний спорт'], ['палатк|спальник', 'Туризм и походы'],
  ['кроссовк|ботинк|сапог|туфл|кед[ыа]~|обув', 'Обувь'], ['куртк|пальто|пуховик|шуб', 'Верхняя одежда'], ['плать|юбк|блузк', 'Женская одежда'],
  ['сумк|рюкзак|кошелек', 'Сумки и аксессуары'], ['кольц|серьг|цепочк|браслет', 'Ювелирные изделия'], ['час[ыов]+~', 'Часы и украшения'],
  ['дух[иов]+~|парфюм|туалетн\\S* вод', 'Парфюмерия'], ['косметик|помад|тушь', 'Косметика'], ['фен~|плойк|эпилятор|электробритв', 'Приборы для ухода'],
  ['дрел|шуруповерт|перфоратор|болгарк|лобзик', 'Электроинструменты'], ['генератор', 'Генераторы и электростанции'], ['сварочн', 'Сварочное оборудование'],
  ['газонокосилк|триммер|бензопил|мотоблок|культиватор', 'Садовая техника'], ['теплиц|парник', 'Теплицы и парники'], ['мангал|грил', 'Мангалы и грили'],
  ['саженц|рассад|семен', 'Растения и семена'],
  ['ламинат|линолеум|паркет', 'Напольные покрытия'], ['обои~|обоев', 'Обои'], ['плитк|керамогранит', 'Плитка и керамогранит'],
  ['кирпич|бетон|газоблок|пеноблок', 'Кирпич, блоки и бетон'], ['доск[аиу]~|брус~|фанер|вагонк', 'Пиломатериалы'], ['окн[оа]~|двер', 'Окна и двери'],
  ['унитаз|смесител|раковин|ванн[ау]~', 'Сантехника'], ['краск|эмал[ьи]~|лак~', 'Лакокрасочные материалы'],
  ['аккумулятор|тормозн|запчаст|бампер|фар[ауы]~|двигател|глушител|стартер|амортизатор', 'Автозапчасти'],
  ['моторн\\S* масл|антифриз|автохими', 'Масла и автохимия'], ['магнитол|сигнализаци', 'Автоэлектроника'],
  ['мотоцикл|скутер|мопед', 'Мотоциклы и мототехника'], ['квадроцикл|снегоход', 'Квадроциклы и снегоходы'], ['лодк|катер~', 'Водный транспорт'],
  ['автомобил|машин[ау]~|лад[ау]~|тойот|киа~|хендай|bmw|бмв~|мерседес|фольксваген|иномарк', 'Легковые автомобили'],
  ['квартир', 'Квартиры'], ['комнат[ау]~', 'Комнаты'], ['дач[ау]~|дом~|коттедж', 'Дома и дачи'], ['участок~|участка~', 'Земельные участки'], ['гараж', 'Гаражи и машиноместа'],
  ['гитар|пианино|синтезатор|скрипк', 'Музыкальные инструменты'], ['книг', 'Книги и журналы'], ['настольн\\S* игр', 'Настольные игры'],
  ['удочк|спиннинг|рыбал', 'Рыболовные принадлежности'], ['билет', 'Билеты и мероприятия'],
  ['щен|собак', 'Собаки'], ['котен|кошк|кот[аи]?~', 'Кошки'], ['аквариум', 'Рыбы и аквариумы'], ['корм~|корма~', 'Корма и товары для животных'],
  ['букет|цвет[ыов]+~|роз[ыу]?~', 'Букеты и цветы'], ['подарок|подарк|сувенир', 'Подарки и сувениры'],
  ['торт|пирожн', 'Кондитерские изделия'], ['мед~|орех', 'Мёд и орехи'],
  ['посуд|кастрюл|сковород', 'Посуда и кухонные принадлежности'], ['люстр|светильник|ламп', 'Освещение'], ['штор|карниз', 'Шторы и карнизы'], ['постельн|подушк|одеял', 'Постельное бельё и подушки'],
].map(([src, cat]) => [new RegExp(B + '(?:' + src.replaceAll('~', W) + ')'), cat]);
export const CATEGORY_RULES = CAT_RULES;
export function guessCategory(title) {
  const t = low(title);
  for (const [re, cat] of CAT_RULES) if (re.test(t)) return cat;
  return 'Другое';
}

// ---------- Бюджет
const NUM = '(\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d+)?)', MULT = '(тысяч[а-я]*|тыс\\.?|к|т\\.? ?р\\.?|млн\\.?|миллион[а-я]*|лям[а-я]*)', CUR = '(рубл[а-я]*|руб\\.?|р\\.?|₽)';
const AMOUNT = NUM + '(?: ?' + MULT + ')?(?: ?' + CUR + ')?' + W;
const NOT_MONEY = '(?! ?(?:дюйм|лет~|года?~|кг|килограмм|литр|л~|см~|мм~|метр|м~|гб|гигабайт|тб|шт|штук|человек|мест|комнат|км|месяц|дн|час|ватт|вт~|квт|мач|ма\\.?ч|мп~|мегапикс|размер|раз~))'.replaceAll('~', W);
const PREFIX = '(?:до|за|не дороже|не больше|не более|максимум|бюджет(?: на| до| в)?|в пределах|около|примерно|от|на сумму|ценой(?: до)?|цена(?: до)?|стоимостью(?: до)?)';
const RE_RANGE = new RegExp(B + 'от ' + AMOUNT + ' (?:и )?до ' + AMOUNT + NOT_MONEY);
const RE_PREFIX = new RegExp(B + PREFIX + ' ' + AMOUNT + NOT_MONEY);
const RE_BARE = new RegExp(B + AMOUNT + NOT_MONEY, 'g');
function money(num, mult, cur, hint) {
  let v = Number(String(num).replace(/[ \u00a0]/g, '').replace(',', '.'));
  if (!Number.isFinite(v)) return null;
  if (mult) v *= /^(млн|миллион|лям)/.test(mult) ? 1e6 : 1e3;
  else if (!cur && (v < 100 || (v < 1000 && hint >= 1000))) v *= 1000; // «до 20», «измени бюджет на 25» — это тысячи
  v = Math.round(v);
  return v >= 1 && v <= 1e9 ? v : null;
}
export function extractBudget(text, { loose = false, hint = 0 } = {}) {
  let s = clean(text)
    .replace(/полтора миллиона/g, '1.5 миллиона').replace(/полторы тысячи/g, '1.5 тысячи').replace(/пол ?миллиона/g, '0.5 миллиона')
    .replace(new RegExp('(?<!\\d ?)(тысяч[уа]|миллион)' + W, 'g'), '1 $1');
  const cut = m => (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  let m = RE_RANGE.exec(s);
  if (m) { const v = money(m[4], m[5] || '', m[6] || '', hint); if (v) return { budget: v, rest: cut(m) }; }
  m = RE_PREFIX.exec(s);
  if (m) { const v = money(m[1], m[2] || '', m[3] || '', hint); if (v) return { budget: v, rest: cut(m) }; }
  for (const b of s.matchAll(RE_BARE)) {
    if (!b[2] && !b[3] && !loose) continue;
    const v = money(b[1], b[2] || '', b[3] || '', hint);
    if (v) return { budget: v, rest: cut(b) };
  }
  return { budget: null, rest: s };
}

// ---------- Город
const stem = w => { if (w.length > 4 && /(ий|ый|ой|ая|яя|ое|ее|ые|ие)$/.test(w)) return w.slice(0, -2); if (w.length > 3 && /[аяоеиыйь]$/.test(w)) return w.slice(0, -1); return w; };
const CITY_INDEX = new Map();
for (const name of CITIES) {
  const words = low(name).split(/[\s-]+/).filter(Boolean), key = words[0].slice(0, 3);
  if (!CITY_INDEX.has(key)) CITY_INDEX.set(key, []);
  CITY_INDEX.get(key).push({ name, words, stems: words.map(stem) });
}
for (const list of CITY_INDEX.values()) list.sort((a, b) => b.words.length - a.words.length || b.name.length - a.name.length);
const CITY_BY_LOW = new Map(CITIES.map(c => [low(c), c]));
const ALIASES = [[/^(питер[еау]?|спб|ленинград[еа]?)$/, 'Санкт-Петербург'], [/^мск$/, 'Москва'], [/^(екб|ебург[еа]?|екат[еа]?)$/, 'Екатеринбург'], [/^(нск|новосиб[еа]?)$/, 'Новосибирск'], [/^(нижн(ий|ем|его)|нн)$/, 'Нижний Новгород'], [/^ростов[еау]?$/, 'Ростов-на-Дону']];
const wordFits = (word, cw, st) => word === cw || (word.startsWith(st) && word.length - st.length <= 3 && word.length - cw.length <= 2 && (st.length >= 4 || word.length - st.length <= 1));
const PREP = new Set(['в', 'во', 'из', 'по', 'город', 'городе', 'города', 'городу', 'г', 'г.', 'для']);
export function canonicalCity(name) { return CITY_BY_LOW.get(low(name).trim()) || null; }
// Ищет город в тексте. loose=true — город может стоять без предлога (ответ на вопрос «В каком городе?»).
export function extractCity(text, { loose = false } = {}) {
  const tokens = clean(text).split(' ').filter(Boolean), parts = [];
  tokens.forEach((t, i) => t.split('-').filter(Boolean).forEach(w => parts.push({ w, i })));
  const done = (city, from, to) => {
    let start = parts[from].i; const end = parts[to].i;
    while (start > 0 && PREP.has(tokens[start - 1])) start--;
    return { city, rest: [...tokens.slice(0, start), ...tokens.slice(end + 1)].join(' ') };
  };
  for (let p = 0; p < parts.length; p++) {
    const prev = parts[p].i > 0 ? tokens[parts[p].i - 1] : '';
    if (!loose && !PREP.has(prev)) continue;
    if (p > 0 && parts[p - 1].i === parts[p].i) continue; // середина слова через дефис
    for (const c of CITY_INDEX.get(parts[p].w.slice(0, 3)) || []) {
      if (p + c.words.length > parts.length) continue;
      if (c.words.every((cw, k) => wordFits(parts[p + k].w, cw, c.stems[k]))) {
        if (c.words.length === 1 && low(c.name) === 'ростов' ) continue;
        return done(c.name, p, p + c.words.length - 1);
      }
    }
    for (const [re, name] of ALIASES) if (re.test(parts[p].w)) {
      let to = p; if (name === 'Нижний Новгород' && parts[p + 1] && /^новгород/.test(parts[p + 1].w)) to = p + 1;
      return done(name, p, to);
    }
  }
  return { city: null, rest: tokens.join(' ') };
}

// ---------- Состояние и название
const RE_USED = new RegExp(B + '(?:б\\/у|б у|бу|б\\.у\\.?|подержанн\\S*|с рук|с пробегом|не нов\\S*)' + W);
const RE_NEW = new RegExp('(?<!не )' + B + 'нов(?:ый|ая|ое|ые|ую|ого|ой|ых|енький|енькая|енькое)' + W + '(?! год)');
const LEAD = new RegExp('^(?:алиса|пожалуйста|помоги|мне|я|хочу|хотел бы|хотела бы|хочется|купить|куплю|приобрести|найти|найди|ищу|нужен|нужна|нужно|нужны|надо|требуется|заказать|закажи|подыщи|подобрать|опубликуй|опубликовать|добавь|создай|размести|запиши|(?:новое )?желание|попроси гим+и|спроси у гим+и|гим+и)' + W + ' ?');
const TAIL = / (?:в|во|до|за|и|с|на|по|от|для|примерно|около|или)$/;
export function tidyTitle(text) {
  let s = clean(text), prev;
  do { prev = s; s = s.replace(LEAD, '').replace(TAIL, '').replace(/^[\s.,-]+|[\s.,-]+$/g, ''); } while (s !== prev);
  s = s.replace(/(?<![а-яa-z0-9])r ?(\d{2})(?!\d)/g, 'R$1');
  return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 120);
}
export function parseWish(text, nlu = {}, { looseCity = false } = {}) {
  const b = extractBudget(text);
  let c = extractCity(b.rest, { loose: looseCity });
  if (!c.city) { // город, который узнала сама Алиса (сущность YANDEX.GEO)
    const geo = (nlu.entities || []).find(e => e && e.type === 'YANDEX.GEO' && e.value && e.value.city);
    const name = geo && (canonicalCity(geo.value.city) || null);
    if (name) {
      const said = (nlu.tokens || []).slice(geo.tokens?.start ?? 0, geo.tokens?.end ?? 0).join(' ');
      let rest = c.rest; const at = said ? rest.indexOf(low(said)) : -1;
      if (at >= 0) rest = (rest.slice(0, at).replace(/(?:^| )(?:в|во|из|по|город|городе|г\.?)\s*$/, ' ') + rest.slice(at + said.length)).replace(/\s+/g, ' ').trim();
      c = { city: name, rest };
    }
  }
  let rest = c.rest, condition = '';
  if (RE_USED.test(rest)) { condition = 'Б/у'; rest = rest.replace(RE_USED, ' '); }
  else if (RE_NEW.test(rest)) { condition = 'Новое'; rest = rest.replace(RE_NEW, ' '); }
  const title = tidyTitle(rest);
  return { title: title.length >= 4 ? title : '', category: guessCategory(title), budget: b.budget, city: c.city, condition };
}

// ---------- Тексты
export const rub = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽';
const rubTts = n => { const v = Math.round(n), m = v % 100, d = v % 10; return v + ' ' + (m >= 11 && m <= 14 ? 'рублей' : d === 1 ? 'рубль' : d >= 2 && d <= 4 ? 'рубля' : 'рублей'); };
const plural = (n, a, b, c) => { const m = n % 100, d = n % 10; return m >= 11 && m <= 14 ? c : d === 1 ? a : d >= 2 && d <= 4 ? b : c; };
const T = {
  greet: 'Привет! Что хочешь найти? Например: хочу купить зимние шины R16 до 20 тысяч.',
  help: 'Я помогаю найти нужную вещь или услугу на ГИММИ. Скажи, что хочешь купить, — например: «хочу купить велосипед до 15 тысяч в Казани». Я уточню детали и опубликую желание, а продавцы сами предложат цены. Ещё можно спросить: «есть ли отклики?» — и я расскажу про твои желания. Чтобы отвязать аккаунт, скажи: «отвяжи аккаунт». Чтобы закончить, скажи: «хватит».',
  can: 'Я умею публиковать твои желания на ГИММИ и рассказывать, ответили ли продавцы. Скажи, что хочешь найти, — например: «ищу диван до 30 тысяч». Или спроси: «есть ли отклики?»',
  bye: 'Хорошо, до встречи!',
  fail: 'Прости, сейчас не получилось. Попробуй ещё раз чуть позже.',
  busy: 'Слишком много запросов подряд. Давай продолжим через минуту.',
  askTitle: 'Что именно ты хочешь найти? Назови вещь или услугу.',
  askCity: 'В каком городе искать?',
  askBudget: 'Какой у тебя бюджет? Например: до 20 тысяч.',
  askBudgetAgain: 'Назови, пожалуйста, примерную сумму — например: 15 тысяч. Без неё желание не опубликовать.',
  askCityAgain: 'Не узнала город. Назови его ещё раз, например: Екатеринбург.',
  askEdit: 'Что изменить? Скажи, например: «измени бюджет на 25 тысяч» или «город Казань». Чтобы не публиковать, скажи «отмена».',
  cancelled: 'Хорошо, не публикую. Что хочешь найти?',
  done: 'Готово! Когда продавцы ответят, придёт уведомление.',
  unlinked: 'Аккаунт отвязан. Чтобы привязать снова, запусти навык ещё раз.',
  notLinkedUnlink: 'Аккаунт и не был привязан.',
  danger: 'Такое желание опубликовать не получится. Попробуй назвать что-нибудь другое.',
  thanks: 'Пожалуйста! Если нужно что-то ещё, скажи, что хочешь найти. Чтобы закончить, скажи «хватит».',
  removeOnSite: 'Закрыть или удалить желание можно на сайте, в разделе «Мои желания». Здесь я только публикую новые.',
  shortTitle: 'Название слишком короткое. Скажи чуть подробнее — например: «фен для волос».',
  tooFast: 'Слишком много желаний подряд. Я запомнила это желание: подожди минуту и скажи «да» ещё раз.',
  publishLater: 'Не получилось опубликовать желание. Я его запомнила: скажи «да» ещё раз чуть позже или «отмена».',
  hintTitle: 'Не разобрала. Назови одну вещь или услугу — например: «детский велосипед». Чтобы закончить, скажи «хватит».',
  hintCity: 'Назови только город — например: «Казань». Чтобы не публиковать, скажи «отмена».',
  hintBudget: 'Назови только сумму — например: «15 тысяч». Чтобы не публиковать, скажи «отмена».',
  hintConfirm: 'Скажи «да» — и я опубликую. Скажи «нет» — поправим. Скажи «отмена» — не буду публиковать.',
  linkedNow: 'Аккаунт привязан! Что хочешь найти? Например: хочу купить зимние шины R16 до 20 тысяч.',
  reasons: {
    limit_day: 'Сегодня уже опубликовано десять желаний — это максимум за сутки. Попробуй завтра.',
    quota: 'Бесплатные публикации на этот месяц закончились. Остаток и подписка покупателя — на сайте, на странице «Тарифы».',
    account: 'Сейчас публикация для твоего аккаунта недоступна. Подробности — в профиле на сайте.',
    not_linked: 'Аккаунт не привязан. Скажи «привязать аккаунт», и я назову код.',
    title: 'Название получилось слишком коротким или слишком длинным. Назови, пожалуйста, ещё раз, что ты ищешь.',
    city: 'Не получилось распознать город. Назови его ещё раз.',
    budget: 'Не получилось распознать бюджет. Назови сумму ещё раз.',
  },
};
export const TEXTS = T;

const RE = {
  // Новый аудит, п. 535: справка, привязка и выход — только точные команды целиком. «Помоги найти диван» — это желание,
  // «хочу кодовый замок» — тоже, «всё хорошо» и «пока не знаю» — ответы на вопрос, а не прощание.
  help: /^(помощь|помоги|помоги мне|справка|что ты можешь|что можно сказать|что можно сказать тебе|как пользоваться|как тобой пользоваться|что делать|что мне делать)$/,
  can: /^(а )?(что ты умеешь|что умеешь|что ты можешь|что можешь)$/,
  exit: /^(ну )?(хватит|стоп|выход|выйти|выйди|закончи|закончить|закрой|закрой навык|пока|пока пока|до свидания|завершить|заверши|останови|остановись|все|это все|все спасибо|спасибо все|на этом все|все пока|хватит спасибо|спасибо хватит)$/,
  thanks: /^(спасибо|спасибо большое|большое спасибо|благодарю|спасибо тебе|ок спасибо|хорошо спасибо|понятно спасибо|ясно спасибо|отлично спасибо)$/,
  remove: /^(удали|удалить|убери|убрать|сними|снять|закрой|закрыть)(?: \S+){0,3} желани/,
  unlink: /отвяж|отвязать|отключи аккаунт|удали привязку/,
  link: /^(привяжи|привязать|привязка|привяжи аккаунт|привязать аккаунт|привязка аккаунта|код|дай код|назови код|скажи код|новый код|какой код)$/,
  wishes: /отклик|что по моим желани|мои желани|мо(е|ё) желани|кто.{0,12}ответил|есть (ли )?ответ|что нового|предложени[яй] есть|есть (ли )?предложени/,
  yes: /^(?:ну |да )?(?:да|ага|угу|верно|правильно|точно|публикуй|опубликуй|подтверждаю|давай|конечно|ок|окей|хорошо|именно|годится|подходит|(?:все|вроде|вроде все) (?:верно|правильно|так|хорошо|ок|окей|нормально|отлично|супер|замечательно|в порядке|устраивает|подходит))(\s|$)/,
  no: /^(нет|не|неверно|не верно|неправильно|не правильно|не так|не то)(\s|$)/,
  cancel: /отмен|не надо|не нужно|не публикуй|передумал|забудь/,
  editBudget: /бюджет|цен[ауы]|сумм|дороже|дешевле|рубл|тысяч/,
  editCity: /город/,
  editTitle: /назван|товар|ищу|хочу/,
  skipBudget: /не знаю|не решил|любой|люб(ая|ую)|неважно|не важно|без разницы|все равно|договорн|как получится/,
};

const idsOf = body => ({ user: body?.session?.user?.user_id || '', app: body?.session?.application?.application_id || '' });
function reply(body, { text, tts, state = {}, end = false, buttons = [], card = null }) {
  const response = { text: String(text).slice(0, 1024), end_session: end };
  // На экране — ГИММИ, вслух — «Гимми»: слово из одних заглавных Алиса может прочитать по буквам.
  const voice = tts || (/ГИММИ/.test(response.text) ? response.text.replaceAll('ГИММИ', 'Гимми') : '');
  if (voice) response.tts = String(voice).slice(0, 1024);
  if (buttons.length) response.buttons = buttons;
  if (card) response.card = card;
  return { response, session_state: state, version: '1.0' };
}
const hint = title => ({ title, hide: true });
const HINTS = [hint('Есть ли отклики?'), hint('Помощь')];
const siteOf = env => String(env.ALICE_SITE_URL || 'https://xn--c1akap.xn--p1ai/').replace(/\/?$/, '/');
const siteButton = env => ({ title: 'Открыть гими.рф', url: siteOf(env) + '?alice=1', hide: false });

function confirmText(d) { return `Публикую: ${d.t.charAt(0).toLowerCase() + d.t.slice(1)}${d.n ? ', ' + d.n.toLowerCase() : ''}, до ${rub(d.b)}, ${d.c}. Верно?`; }
function confirmTts(d) { return `Публикую: ${d.t}${d.n ? ', ' + d.n.toLowerCase() : ''}, до ${rubTts(d.b)}, ${d.c}. Верно?`; }
// Номер черновика (п. 535): с ним повторное «да» после заминки базы возвращает уже созданное желание, а не копию.
// Меняется при каждой правке черновика: у исправленного желания номер другой.
const draftId = () => { const a = new Uint8Array(9); globalThis.crypto.getRandomValues(a); return [...a].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 16); };
function nextStep(body, d, state, lead = '') {
  d = { ...d }; delete d.i;
  const say = (step, text) => reply(body, { text: lead + text, state: { ...state, step, d }, buttons: step === 'confirm' ? [hint('Да'), hint('Нет')] : [] });
  if (!d.t) return say('title', T.askTitle);
  if (!d.c) return say('city', T.askCity);
  if (!d.b) return say('budget', T.askBudget);
  d.i = draftId();
  return reply(body, { text: lead + confirmText(d), tts: lead + confirmTts(d), state: { ...state, step: 'confirm', d }, buttons: [hint('Да'), hint('Нет')] });
}
// Непонятый ответ: первый раз — обычный вопрос, со второго — подсказка, что именно сказать (счётчик m в состоянии).
function missed(body, state, first, hintText, extra = {}) {
  const m = (Number(state.m) || 0) + 1;
  return reply(body, { ...extra, ...(m >= 2 ? { text: hintText, tts: undefined } : first), state: { ...state, m } });
}
function draftFrom(p, profileCity) { return { t: p.title, k: p.category, b: p.budget || 0, c: p.city || profileCity || '', n: p.condition || '' }; }

async function codeReply(body, db, env, ids, state, lead) {
  const now = Date.now();
  let code = state.code, exp = state.exp || 0;
  if (!code || exp - now < 60000) {
    const r = await db.rpc('gimi_alice_code_v146', { p_user_id: ids.user, p_app_id: ids.app });
    if (!r?.ok) return reply(body, { text: r?.reason === 'too_many' ? 'Слишком много запросов кода. Попробуй через час.' : T.fail, state: {}, end: false });
    code = r.code; exp = now + 10 * 60000;
  }
  const spaced = code.split('').join(' '), spoken = code.split('').join(' sil <[350]> ');
  const text = `${lead}Твой код: ${spaced}. Открой гими.рф, профиль, раздел «Алиса», и введи код. Код действует 10 минут.`;
  const tts = `${lead}Твой код: sil <[300]> ${spoken}. sil <[400]> Повторяю: ${spoken}. sil <[400]> Открой гими эр эф, профиль, раздел Алиса, и введи код. Код действует 10 минут. Когда введёшь, скажи: готово.`;
  return reply(body, { text, tts, state: { code, exp }, buttons: [siteButton(env), hint('Готово'), hint('Помощь')] });
}

async function wishesReply(body, db, env, ids, state) {
  const r = await db.rpc('gimi_alice_wishes_v146', { p_user_id: ids.user, p_app_id: ids.app });
  if (!r?.ok) return reply(body, { text: T.reasons.not_linked, state });
  const list = r.wishes || [];
  if (!list.length) return reply(body, { text: 'У тебя пока нет активных желаний. Скажи, что хочешь найти, — и я опубликую.', state, buttons: [hint('Помощь')] });
  const lines = list.map(w => {
    const n = Number(w.offers) || 0;
    return n ? `«${w.title}» — ${n} ${plural(n, 'отклик', 'отклика', 'откликов')}, цена от ${rub(w.min_price)}` : `«${w.title}» — откликов пока нет`;
  });
  const any = list.some(w => Number(w.offers) > 0);
  const text = (list.length === 1 ? 'Твоё желание: ' : 'Твои последние желания. ') + lines.join('. ') + '. ' + (any ? 'Подробности и переписка с продавцами — на сайте.' : 'Как только кто-то ответит, придёт уведомление.');
  const buttons = list.slice(0, 3).map(w => ({ title: ('Открыть: ' + w.title).slice(0, 64), url: siteOf(env) + '?wish=' + w.id, hide: false }));
  return reply(body, { text, state, buttons });
}

async function publish(body, db, env, ids, state) {
  const d = state.d, description = [d.n ? 'Состояние: ' + d.n : '', 'Желание записано голосом через Алису.'].filter(Boolean).join('\n\n');
  const args = { p_user_id: ids.user, p_app_id: ids.app, p_title: d.t, p_description: description, p_category: CATEGORIES.includes(d.k) ? d.k : 'Другое', p_city: d.c, p_budget: d.b };
  let r;
  try { r = await db.rpc('gimi_alice_publish_v146', d.i ? { ...args, p_draft: d.i } : args); }
  catch (error) {
    // База ещё без параметра p_draft (функция выложена раньше миграции): публикуем по-старому, без номера.
    if (!d.i || !/: (404|400)$/.test(String(error?.message || ''))) throw error;
    r = await db.rpc('gimi_alice_publish_v146', args);
  }
  if (!r?.ok) {
    const reason = r?.reason || 'other';
    // «Слишком часто» и неизвестный сбой: черновик остаётся, достаточно ещё раз сказать «да».
    if (reason === 'too_fast' || !T.reasons[reason]) return reply(body, { text: reason === 'too_fast' ? T.tooFast : T.publishLater, state, buttons: [hint('Да'), hint('Отмена')] });
    const keep = ['title', 'city', 'budget'].includes(reason);
    const next = keep ? { step: reason, d: { ...d, ...(reason === 'title' ? { t: '' } : reason === 'city' ? { c: '' } : { b: 0 }) } } : {};
    return reply(body, { text: T.reasons[reason], state: next, buttons: ['quota', 'account'].includes(reason) ? [siteButton(env)] : [] });
  }
  const url = siteOf(env) + '?wish=' + r.id, button = { title: 'Открыть желание', url, hide: false };
  const card = env.ALICE_IMAGE_ID ? { type: 'BigImage', image_id: env.ALICE_IMAGE_ID, title: d.t.slice(0, 128), description: `До ${rub(d.b)} · ${d.c}`, button: { text: 'Открыть желание', url } } : null;
  return reply(body, { text: T.done, state: {}, buttons: [button, ...HINTS], card });
}

function applyEdit(command, nlu, d) {
  const next = { ...d }; let changed = false;
  const b = extractBudget(command, { loose: RE.editBudget.test(command) || /^\D{0,12}\d[\d ]*\D{0,8}$/.test(command), hint: d.b });
  const bareOn = /(?:бюджет|цен[ауы]|сумм[ауы])\D{0,20}?на (\d[\d ]*(?:[.,]\d+)?)(?: ?(тысяч[а-я]*|тыс|к|миллион[а-я]*|млн))?/.exec(clean(command));
  if (bareOn) { const v = money(bareOn[1], bareOn[2] || '', '', d.b); if (v) { next.b = v; changed = true; } }
  else if (b.budget) { next.b = b.budget; changed = true; }
  const c = parseWish(command, nlu, { looseCity: RE.editCity.test(command) });
  if (c.city) { next.c = c.city; changed = true; }
  const m = /(?:назван\S*|товар\S*)(?: на| такое| будет)? (.+)$/.exec(clean(command));
  if (m) { const t = tidyTitle(m[1]); if (t.length >= 4) { next.t = t; next.k = guessCategory(t); changed = true; } }
  if (c.condition && c.condition !== d.n) { next.n = c.condition; changed = true; }
  return changed ? next : null;
}

// Главная функция. db.rpc(name, args) → данные или исключение. log(text) — предупреждения в журнал.
export async function handleAlice({ body, db, env = {}, log = () => {} }) {
  const req = body?.request || {}, session = body?.session || {};
  if (!body || typeof body !== 'object' || !session.session_id || body.version !== '1.0') return { status: 400, json: { error: 'bad request' } };
  // Проверка доступности от Яндекса: отвечаем сразу, без базы.
  if (req.original_utterance === 'ping') return { status: 200, json: reply(body, { text: 'ГИММИ на связи.', state: body.state?.session || {} }) };
  if (env.ALICE_SKILL_ID) { if (session.skill_id !== env.ALICE_SKILL_ID) return { status: 404, json: { error: 'not found' } }; }
  else log('gimi-alice-v146: секрет ALICE_SKILL_ID не задан — запросы принимаются без проверки навыка');
  const ids = idsOf(body);
  let state = body.state?.session && typeof body.state.session === 'object' ? body.state.session : {};
  const ok = json => ({ status: 200, json });
  try {
    if (!ids.user && !ids.app) return ok(reply(body, { text: T.fail, state }));
    const command = clean(req.command || (req.type === 'ButtonPressed' ? req.payload?.say : '') || req.original_utterance || '');
    const nlu = req.nlu || {};
    // Команды, которым не нужна база.
    if (RE.can.test(command)) return ok(reply(body, { text: T.can, state, buttons: HINTS }));
    if (RE.help.test(command)) return ok(reply(body, { text: T.help, state, buttons: HINTS }));
    // Сначала ответ на заданный вопрос, потом команда выхода (п. 535). Выход — только команда целиком, поэтому
    // с ответом на вопрос её не спутать; на подтверждении согласие проверяется раньше.
    const bye = () => ok(reply(body, { text: T.bye, state: {}, end: true }));
    const leaving = RE.exit.test(command);
    if (leaving && state.step !== 'confirm') return bye();

    const touchArgs = { p_user_id: ids.user, p_app_id: ids.app };
    const touch = await db.rpc('gimi_alice_touch_v146', touchArgs).catch(() => db.rpc('gimi_alice_touch_v146', touchArgs));
    if (touch?.limited) return ok(reply(body, { text: T.busy, state }));
    if (RE.unlink.test(command)) {
      if (!touch?.linked) return ok(reply(body, { text: T.notLinkedUnlink, state: {} }));
      await db.rpc('gimi_alice_unlink_voice_v146', { p_user_id: ids.user, p_app_id: ids.app });
      return ok(reply(body, { text: T.unlinked, state: {}, end: true }));
    }
    if (!touch?.linked) {
      const waiting = Boolean(state.code);
      const lead = waiting && command ? 'Пока не вижу привязки. ' : 'Чтобы публиковать желания, привяжи аккаунт. ';
      return ok(await codeReply(body, db, env, ids, state, lead));
    }
    if (state.code) { state = {}; if (!command || /готов|ввел|ввела|привязал|сделал/.test(command)) return ok(reply(body, { text: T.linkedNow, state, buttons: HINTS })); }
    if (!command) return ok(reply(body, { text: T.greet, state: session.new ? {} : state, buttons: HINTS }));
    if (RE.wishes.test(command) && state.step !== 'title') return ok(await wishesReply(body, db, env, ids, state));
    if (RE.link.test(command) && !state.step) return ok(reply(body, { text: 'Аккаунт уже привязан. Скажи, что хочешь найти.', state, buttons: HINTS }));
    if (!state.step && RE.thanks.test(command)) return ok(reply(body, { text: T.thanks, state, buttons: HINTS }));
    if (!state.step && RE.remove.test(command)) return ok(reply(body, { text: T.removeOnSite, state, buttons: [siteButton(env), ...HINTS] }));
    // «Да», «нет», «хорошо» без вопроса (например, после публикации) — не название желания.
    if (!state.step && command.split(' ').length <= 3 && (RE.yes.test(command) || RE.no.test(command))) return ok(reply(body, { text: T.askTitle, state, buttons: HINTS }));
    if (req.markup?.dangerous_context) return ok(reply(body, { text: T.danger, state: {} }));

    const d = state.d || null;
    if (state.step === 'confirm' && d) {
      if (RE.cancel.test(command)) return ok(reply(body, { text: T.cancelled, state: {} }));
      const edited = applyEdit(command, nlu, d);
      if (edited) return ok(nextStep(body, edited, {}, 'Поправила. '));
      if (RE.yes.test(command)) return ok(await publish(body, db, env, ids, state));
      if (RE.no.test(command)) return ok(reply(body, { text: T.askEdit, state }));
      if (leaving) return bye();
      return ok(missed(body, state, { text: 'Скажи «да», чтобы опубликовать, или назови, что изменить. ' + confirmText(d), tts: 'Скажи «да», чтобы опубликовать, или назови, что изменить. ' + confirmTts(d) }, T.hintConfirm, { buttons: [hint('Да'), hint('Нет')] }));
    }
    if (state.step && d && RE.cancel.test(command)) return ok(reply(body, { text: T.cancelled, state: {} }));
    if (state.step === 'title' && d) {
      const p = parseWish(command, nlu);
      if (!p.title) return ok(missed(body, state, { text: tidyTitle(command) ? T.shortTitle : T.askTitle }, T.hintTitle));
      return ok(nextStep(body, { ...d, t: p.title, k: p.category, b: d.b || p.budget || 0, c: d.c || p.city || '', n: d.n || p.condition }, {}));
    }
    if (state.step === 'city' && d) {
      const p = parseWish(command, nlu, { looseCity: true });
      if (!p.city) return ok(missed(body, state, { text: T.askCityAgain }, T.hintCity));
      return ok(nextStep(body, { ...d, c: p.city, b: d.b || p.budget || 0 }, {}));
    }
    if (state.step === 'budget' && d) {
      const b = extractBudget(command, { loose: true });
      if (!b.budget) return ok(missed(body, state, { text: T.askBudgetAgain }, T.hintBudget));
      return ok(nextStep(body, { ...d, b: b.budget }, {}));
    }
    const p = parseWish(command, nlu);
    // Название короче четырёх знаков («фен», «дом») сайт не примет: объясняем, а не повторяем тот же вопрос.
    if (!p.title && tidyTitle(command)) return ok(reply(body, { text: T.shortTitle, state: { step: 'title', d: draftFrom(p, canonicalCity(touch.city) || ''), m: 1 } }));
    return ok(nextStep(body, draftFrom(p, canonicalCity(touch.city) || (String(touch.city || '').trim().length >= 2 ? String(touch.city).trim().slice(0, 100) : '')), {}));
  } catch (error) {
    log('gimi-alice-v146: ' + (error?.message || error));
    return ok(reply(body, { text: T.fail, state }));
  }
}
