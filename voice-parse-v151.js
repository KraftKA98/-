// ГИММИ 151 (CL-042): разбор фразы «Хочу купить чёрный iPhone 15 Pro на 256 гигабайт до 70 тысяч рублей в Екатеринбурге»
// в поля желания. Работает локально в браузере, без внешних сервисов. Чистая функция parseWishSpeechV151(text) →
// { title, category, specs[], budget, budgetMin, city, condition, deadlineDays, quantity, missing[], confidence }.
// Используется голосовым мастером (wish-voice-v151.js) и автотестами (supabase/tests/voice_parse_v151_test.mjs).
(function (root) {
  'use strict';
  const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"“”„]/g, ' ').replace(/\s+/g, ' ').trim();

  // ---- числа словами (распознавание речи иногда отдаёт «семьдесят тысяч») ----
  const UNITS = { ноль: 0, один: 1, одна: 1, одну: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900, полтора: 1.5, полторы: 1.5 };
  const MULT = { тысяча: 1e3, тысячи: 1e3, тысяч: 1e3, тыс: 1e3, тысячу: 1e3, к: 1e3, миллион: 1e6, миллиона: 1e6, миллионов: 1e6, млн: 1e6, лям: 1e6, ляма: 1e6 };
  function wordsToDigits(t) {
    return t.replace(/(?:\b(?:ноль|одна|одну|один|две|два|три|четыре|пять|шесть|семь|восемь|девять|десять|одиннадцать|двенадцать|тринадцать|четырнадцать|пятнадцать|шестнадцать|семнадцать|восемнадцать|девятнадцать|двадцать|тридцать|сорок|пятьдесят|шестьдесят|семьдесят|восемьдесят|девяносто|сто|двести|триста|четыреста|пятьсот|шестьсот|семьсот|восемьсот|девятьсот|полтора|полторы)\b\s*)+/g, m => {
      const sum = m.trim().split(/\s+/).reduce((a, w) => a + (UNITS[w] || 0), 0);
      return sum + ' ';
    });
  }
  const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));

  // ---- бюджет ----
  const MONEY = '(\\d[\\d\\s]*(?:[.,]\\d+)?)\\s*(тысяч[аиу]?|тыс\\.?|т\\.р\\.?|к|миллион(?:а|ов)?|млн|лям[а]?)?\\s*(?:руб(?:лей|ля|ль)?\\.?|р\\.|₽)?';
  function money(n, mult) { let v = num(n); const m = mult ? (MULT[mult.replace(/\.$/, '').replace(/^т\.р$/, 'тыс')] || (/^тыс/.test(mult) ? 1e3 : /^т\.р/.test(mult) ? 1e3 : 1)) : 1; v *= m; return Math.round(v); }
  function findBudget(t) {
    let r = new RegExp('(?:от|с)\\s+' + MONEY + '\\s*(?:до|по)\\s+' + MONEY).exec(t);
    if (r) { const hiMult = r[4] || r[2]; const hi = money(r[3], hiMult); const lo = money(r[1], r[2] || hiMult); if (hi >= 100) return { budget: hi, budgetMin: Math.min(lo, hi), span: r[0] }; }
    r = new RegExp('(?:до|не дороже|не больше|максимум|макс\\.?|в пределах|бюджет(?:ом)?|за|около|примерно|где-?то|в районе|на сумму)\\s+' + MONEY).exec(t);
    if (r) { const v = money(r[1], r[2]); if (v >= 100 && (r[2] || /руб|₽|р\./.test(r[0]) || v >= 1000)) return { budget: v, budgetMin: null, span: r[0] }; }
    r = new RegExp('(\\d[\\d\\s]*(?:[.,]\\d+)?)\\s*(тысяч[аиу]?|тыс\\.?|миллион(?:а|ов)?|млн)\\s*(?:руб(?:лей|ля|ль)?|₽)?').exec(t);
    if (r) { const v = money(r[1], r[2]); if (v >= 100) return { budget: v, budgetMin: null, span: r[0] }; }
    r = /(\d[\d\s]{2,})\s*(?:руб(?:лей|ля|ль)?|₽|р\.)/.exec(t);
    if (r) return { budget: Math.round(num(r[1])), budgetMin: null, span: r[0] };
    return null;
  }

  // ---- город ----
  const CITY_ALIASES = { питер: 'Санкт-Петербург', питере: 'Санкт-Петербург', спб: 'Санкт-Петербург', петербург: 'Санкт-Петербург', петербурге: 'Санкт-Петербург', 'санкт-петербурге': 'Санкт-Петербург', мск: 'Москва', москве: 'Москва', екб: 'Екатеринбург', екате: 'Екатеринбург', нск: 'Новосибирск', новосибе: 'Новосибирск', 'нижнем новгороде': 'Нижний Новгород', 'нижний новгород': 'Нижний Новгород', 'ростове-на-дону': 'Ростов-на-Дону', ростове: 'Ростов-на-Дону', 'набережных челнах': 'Набережные Челны', 'великом новгороде': 'Великий Новгород', 'нижнем тагиле': 'Нижний Тагил', 'старом осколе': 'Старый Оскол' };
  const BIG = ['Москва', 'Санкт-Петербург', 'Новосибирск', 'Екатеринбург', 'Казань', 'Нижний Новгород', 'Красноярск', 'Челябинск', 'Самара', 'Уфа', 'Ростов-на-Дону', 'Краснодар', 'Омск', 'Воронеж', 'Пермь', 'Волгоград', 'Саратов', 'Тюмень', 'Тольятти', 'Барнаул', 'Ижевск', 'Махачкала', 'Хабаровск', 'Ульяновск', 'Иркутск', 'Владивосток', 'Ярославль', 'Севастополь', 'Томск', 'Оренбург', 'Кемерово', 'Новокузнецк', 'Рязань', 'Набережные Челны', 'Астрахань', 'Пенза', 'Киров', 'Липецк', 'Чебоксары', 'Калининград', 'Тула', 'Сочи', 'Курск', 'Ставрополь', 'Улан-Удэ', 'Тверь', 'Магнитогорск', 'Брянск', 'Иваново', 'Белгород', 'Сургут', 'Владимир', 'Архангельск', 'Чита', 'Калуга', 'Смоленск', 'Волжский', 'Курган', 'Орёл', 'Череповец', 'Вологда', 'Якутск', 'Мурманск', 'Тамбов', 'Стерлитамак', 'Грозный', 'Кострома', 'Петрозаводск', 'Нижневартовск', 'Новороссийск', 'Йошкар-Ола', 'Сыктывкар', 'Нальчик', 'Таганрог', 'Псков', 'Великий Новгород', 'Абакан', 'Петропавловск-Камчатский', 'Южно-Сахалинск', 'Благовещенск', 'Норильск', 'Пятигорск', 'Анапа', 'Геленджик'];
  // Формы предложного падежа: Москва → москве, Пермь → перми, Омск → омске, Чебоксары → чебоксарах, Сочи → сочи
  function cityForms(name) {
    const n = norm(name); const f = new Set([n]);
    if (/а$/.test(n)) f.add(n.slice(0, -1) + 'е');
    else if (/я$/.test(n)) f.add(n.slice(0, -1) + 'е'), f.add(n.slice(0, -1) + 'и');
    else if (/ь$/.test(n)) f.add(n.slice(0, -1) + 'и');
    else if (/ы$/.test(n)) f.add(n.slice(0, -1) + 'ах');
    else if (/[йо]$/.test(n)) f.add(n);
    else if (/[бвгджзклмнпрстфхцчшщ]$/.test(n)) f.add(n + 'е');
    return [...f];
  }
  let cityIndex = null;
  function buildCityIndex() {
    const list = (root.russianCities || []).map(c => c[0]);
    const names = [...new Set([...BIG, ...list])];
    const idx = new Map();
    for (const name of names) for (const form of cityForms(name)) if (form.length >= 3 && !idx.has(form)) idx.set(form, name);
    for (const [k, v] of Object.entries(CITY_ALIASES)) idx.set(k, v);
    return idx;
  }
  function findCity(t) {
    cityIndex = cityIndex || buildCityIndex();
    const tokens = t.split(' ');
    let best = null;
    for (let i = 0; i < tokens.length; i++) {
      const prep = /^(в|во|по|из|город|г\.?|городе)$/.test(tokens[i - 1] || '');
      for (let len = 3; len >= 1; len--) {
        const phrase = tokens.slice(i, i + len).join(' ').replace(/[.,!?;:]+$/, '');
        const city = cityIndex.get(phrase);
        if (!city) continue;
        // Без предлога «в/по/город» принимаем только известные крупные города и псевдонимы, чтобы «Пушкин» в названии книги не стал городом.
        if (!prep && !BIG.includes(city) && !CITY_ALIASES[phrase]) continue;
        const score = (prep ? 2 : 0) + (BIG.includes(city) ? 1 : 0) + len * 0.1;
        if (!best || score > best.score) best = { city, span: (prep ? tokens[i - 1] + ' ' : '') + phrase, score };
        break;
      }
    }
    return best;
  }

  // ---- состояние ----
  function findCondition(t) {
    if (/\b(можно|согласен на|подойдет|подойдёт|рассмотрю)\s+(б\/?у|бу|подержанн\w*|с пробегом)\b/.test(t) || /\bили\s+б\/?у\b/.test(t)) return { condition: 'можно б/у', span: RegExp.lastMatch };
    if (/\b(б\/у|бу|б у|подержанн\w*|не нов\w*|с пробегом|ношенн\w*|в хорошем состоянии)\b/.test(t)) return { condition: 'б/у', span: RegExp.lastMatch };
    if (/\b(восстановленн\w*|refurbished|рефаб\w*)\b/.test(t)) return { condition: 'восстановленный', span: RegExp.lastMatch };
    if (/\b(нов(ый|ая|ое|ые|ую|ого)|в упаковке|запечатанн\w*|с гарантией)\b/.test(t)) return { condition: 'новый', span: RegExp.lastMatch };
    return null;
  }

  // ---- срок ----
  const WEEKDAYS = { понедельника: 1, понедельник: 1, вторника: 2, вторник: 2, среды: 3, среду: 3, четверга: 4, четверг: 4, пятницы: 5, пятницу: 5, субботы: 6, субботу: 6, воскресенья: 0, воскресенье: 0 };
  function findDeadline(t, now) {
    now = now || new Date();
    let m;
    if ((m = /\b(срочно|сегодня|как можно скорее|побыстрее|asap)\b/.exec(t))) return { days: 1, span: m[0], urgent: true };
    if ((m = /\b(завтра|послезавтра)\b/.exec(t))) return { days: m[1] === 'завтра' ? 1 : 2, span: m[0] };
    if ((m = /\b(?:в течение|за|через|в пределах)\s+(\d+)\s*(дн(?:ей|я|ь)|недел[иьюя]|месяц(?:а|ев)?)\b/.exec(t))) { const n = +m[1]; return { days: /нед/.test(m[2]) ? n * 7 : /мес/.test(m[2]) ? n * 30 : n, span: m[0] }; }
    if ((m = /\b(?:в течение|за|через)\s+(недел[июь]|месяц|пару дней|пару недель)\b/.exec(t))) return { days: { неделю: 7, недели: 7, неделя: 7, месяц: 30, 'пару дней': 2, 'пару недель': 14 }[m[1]] || 7, span: m[0] };
    if ((m = /\b(на этой неделе|до конца недели)\b/.exec(t))) { const d = 7 - ((now.getDay() + 6) % 7) - 1; return { days: Math.max(1, d), span: m[0] }; }
    if ((m = /\b(до конца месяца|в этом месяце)\b/.exec(t))) { const end = new Date(now.getFullYear(), now.getMonth() + 1, 0); return { days: Math.max(1, Math.ceil((end - now) / 864e5)), span: m[0] }; }
    if ((m = /\b(?:к|до)\s+(понедельника|понедельнику|вторника|вторнику|среды|среде|четверга|четвергу|пятницы|пятнице|субботы|субботе|воскресенья|воскресенью)\b/.exec(t))) { const w = WEEKDAYS[m[1]] ?? WEEKDAYS[m[1].replace(/у$|е$|ю$/, 'а')] ?? 5; let d = (w - now.getDay() + 7) % 7; if (!d) d = 7; return { days: d, span: m[0] }; }
    if ((m = /\b(?:к|до)\s+нового года\b/.exec(t))) { const end = new Date(now.getFullYear(), 11, 31); return { days: Math.max(1, Math.ceil((end - now) / 864e5)), span: m[0] }; }
    return null;
  }

  // ---- количество ----
  function findQuantity(t) {
    const m = /\b(\d{1,4})\s*(штук[аи]?|шт\.?|комплект(?:а|ов)?|пар[ыа]?)\b/.exec(t);
    return m && +m[1] > 0 ? { quantity: +m[1], span: m[0] } : null;
  }

  // ---- характеристики ----
  const COLORS = ['черн', 'бел', 'сер', 'серебрист', 'золот', 'син', 'голуб', 'красн', 'зелен', 'розов', 'фиолетов', 'бежев', 'коричнев', 'графитов', 'желт', 'оранжев', 'бордов', 'титанов'];
  function findSpecs(t) {
    const specs = []; const spans = [];
    let m;
    const memRe = /\b(?:на\s+)?(\d{2,4}|1|2)\s*(гигабайт(?:а|ов)?|гб|gb|г|терабайт(?:а|ов)?|тб|tb)\b(\s+оперативн\w*|\s+памяти)?/g;
    while ((m = memRe.exec(t))) { const tb = /^т|^t/.test(m[2]); const v = m[1] + (tb ? ' ТБ' : ' ГБ'); specs.push(m[3] && /оператив/.test(m[3]) ? 'ОЗУ ' + v : v); spans.push(m[0]); }
    const colorRe = new RegExp('\\b((?:' + COLORS.join('|') + ')(?:ый|ий|ой|ая|ое|ые|ого|ую|ого|ым|ом)?)\\b(?:\\s+цвета)?', 'g');
    while ((m = colorRe.exec(t))) { specs.push('цвет: ' + m[1]); spans.push(m[0]); }
    if ((m = /\b(\d{2}(?:[.,]\d)?)\s*(?:дюйм(?:а|ов)?|")/.exec(t))) { specs.push(m[1].replace('.', ',') + '″'); spans.push(m[0]); }
    if ((m = /\bразмер(?:а)?\s+([\w-]{1,6})\b/.exec(t))) { specs.push('размер ' + m[1].toUpperCase()); spans.push(m[0]); }
    if ((m = /\b(19[89]\d|20[0-3]\d)\s*(?:года|г\.?)\b/.exec(t))) { specs.push(m[1] + ' год'); spans.push(m[0]); }
    if ((m = /\bпробег(?:ом)?\s+до\s+(\d[\d\s]*)\s*(тысяч|тыс\.?|км)?/.exec(t))) { specs.push('пробег до ' + money(m[1], m[2] && /тыс/.test(m[2]) ? 'тыс' : '') .toLocaleString('ru-RU') + ' км'); spans.push(m[0]); }
    return { specs, spans };
  }

  // ---- бренды и написание ----
  const BRAND = [[/\bайфон(а|ы|ов)?\b/g, 'iPhone'], [/\biphone\b/g, 'iPhone'], [/\bайпад\w*\b/g, 'iPad'], [/\bipad\b/g, 'iPad'], [/\bмакбук\w*\b/g, 'MacBook'], [/\bmacbook\b/g, 'MacBook'], [/\bэйрподс\w*|airpods\b/g, 'AirPods'], [/\bсамсунг\w*|\bsamsung\b/g, 'Samsung'], [/\bгэлакси|\bгалакси|\bgalaxy\b/g, 'Galaxy'], [/\bсяоми|\bксиоми|\bxiaomi\b/g, 'Xiaomi'], [/\bредми|\bredmi\b/g, 'Redmi'], [/\bхуавей|\bhuawei\b/g, 'Huawei'], [/\bхонор|\bhonor\b/g, 'Honor'], [/\bпиксель|\bpixel\b/g, 'Pixel'], [/\bплейстейшн\s*(\d)?|\bps\s?(\d)\b|\bпс\s?(\d)\b/g, (a, b, c, d) => 'PlayStation ' + (b || c || d || '5')], [/\bиксбокс|\bxbox\b/g, 'Xbox'], [/\bнинтендо свитч|\bnintendo switch\b/g, 'Nintendo Switch'], [/\bдайсон\w*|\bdyson\b/g, 'Dyson'], [/\bлего|\blego\b/g, 'LEGO'], [/\bтойота|\btoyota\b/g, 'Toyota'], [/\bкиа\b|\bkia\b/g, 'Kia'], [/\bхендай|\bхундай|\bhyundai\b/g, 'Hyundai'], [/\bлада\b|\blada\b/g, 'Lada'], [/\bбмв|\bbmw\b/g, 'BMW'], [/\bмерседес\w*|\bmercedes\b/g, 'Mercedes-Benz'], [/\bфольксваген\w*|\bvolkswagen\b/g, 'Volkswagen'], [/\bшкод[аау]\b|\bskoda\b/g, 'Skoda'], [/\bпро\b/g, 'Pro'], [/\bмакс\b/g, 'Max'], [/\bплюс\b/g, 'Plus'], [/\bмини\b/g, 'mini'], [/\bультра\b/g, 'Ultra'], [/\bэйр\b/g, 'Air']];

  // ---- категория ----
  const CATS = [
    [/iphone|smartphone|смартфон|телефон|galaxy\s*[asz]?\d|redmi|pixel|honor|huawei|xiaomi\s*\d|чехол|зарядк|наушник|airpods/, 'Телефоны и аксессуары', ['airpods', 'наушник', 'колонк'].length && null],
    [/ipad|планшет|электронн\w* книг|kindle/, 'Планшеты и электронные книги'],
    [/macbook|ноутбук|ультрабук|laptop/, 'Ноутбуки'],
    [/монитор/, 'Мониторы'], [/видеокарт|процессор|материнск|оперативн\w* памят|ssd|жестк\w* диск/, 'Комплектующие'], [/системн\w* блок|компьютер|пк\b/, 'Настольные компьютеры'], [/принтер|мфу|картридж/, 'Оргтехника и расходные материалы'], [/клавиатур|мышк|мышь|веб-?камер/, 'Периферия'],
    [/наушник|колонк|телевизор|саундбар|проектор|airpods/, 'Аудио и видео'], [/фотоаппарат|объектив|камер[аую]\b|gopro/, 'Фотоаппараты и объективы'], [/playstation|xbox|nintendo|приставк|джойстик|геймпад/, 'Игры и приставки'],
    [/холодильник|морозилк/, 'Холодильники'], [/стиральн|сушильн/, 'Стиральные машины'], [/пылесос|dyson|мойщик/, 'Пылесосы и уборочная техника'], [/кофемашин|микроволнов|мультиварк|чайник|блендер|духов|плит[аыу]\b|посудомо/, 'Техника для кухни'], [/кондиционер|обогреватель|увлажнител|вентилятор/, 'Климатическая техника'],
    [/диван|кресл/, 'Диваны и кресла'], [/кроват|матрас/, 'Кровати и матрасы'], [/шкаф|комод/, 'Шкафы и комоды'], [/стол\b|стул|столы/, 'Столы и стулья'], [/кухонн\w* гарнитур/, 'Кухонные гарнитуры'],
    [/коляск|автокресл/, 'Коляски и автокресла'], [/игрушк|lego|конструктор/, 'Игрушки'], [/детск\w* (одежд|обув)|комбинезон для/, 'Детская одежда и обувь'],
    [/велосипед|самокат/, 'Велосипеды'], [/тренажер|гантел|беговая дорожк/, 'Тренажёры и фитнес'], [/лыж|сноуборд|коньки/, 'Зимний спорт'], [/палатк|спальник|рюкзак туристич/, 'Туризм и походы'],
    [/шин[ыау]?\b|резин[ау]\b|диски\b/, 'Шины и диски'], [/запчаст|фар[аыу]\b|бампер|аккумулятор для авто|колодк/, 'Автозапчасти'], [/toyota|kia|hyundai|lada|bmw|mercedes|volkswagen|skoda|машин[ау]\b|автомобил|авто\b/, 'Легковые автомобили'], [/мотоцикл|скутер|квадроцикл/, 'Мотоциклы и мототехника'],
    [/квартир/, 'Квартиры'], [/комнат[ау]\b/, 'Комнаты'], [/дом\b|дач[ау]\b/, 'Дома и дачи'], [/гараж|машиномест/, 'Гаражи и машиноместа'],
    [/ремонт (телефона|ноутбука|компьютера|техники|экрана|стиральн|холодильник)|замен[аиу] экрана|замена (дисплея|аккумулятора)/, 'Ремонт техники'], [/ремонт квартир|отделк|плитк|штукатур/, 'Ремонт и отделка'], [/уборк|клининг/, 'Уборка'], [/переезд|грузоперевоз|грузчик/, 'Грузоперевозки и переезды'], [/репетитор|урок|курс[ыа]? (английск|математ)/, 'Обучение и репетиторы'], [/автосервис|шиномонтаж|техобслуж/, 'Автосервис'],
    [/кроссовк|ботинк|туфл|сапог|обув/, 'Обувь'], [/куртк|пальто|плать|джинс|рубашк|костюм/, 'Мужская одежда'], [/сумк|рюкзак|кошел/, 'Сумки и аксессуары'], [/часы|кольц|серьг|браслет|apple watch/, 'Часы и украшения'],
    [/дрель|перфоратор|шуруповерт|болгарк|пил[аыу]\b|лобзик/, 'Электроинструменты'], [/гитар|синтезатор|пианино|скрипк/, 'Музыкальные инструменты'], [/книг[аиу]?\b/, 'Книги и журналы'], [/корм|лоток|когтеточк/, 'Корма и товары для животных'],
    [/духи|парфюм|туалетн\w* вод/, 'Парфюмерия'], [/крем|помад|тушь|косметик/, 'Косметика'], [/фен\b|стайлер|эпилятор|бритв/, 'Приборы для ухода'],
    [/газонокосилк|триммер|культиватор/, 'Садовая техника'], [/семена|рассад|саженц/, 'Растения и семена'], [/теплиц|парник/, 'Теплицы и парники']
  ];
  function findCategory(t) {
    for (const row of CATS) if (row[0].test(t)) return row[1];
    return '';
  }

  const INTENT = /^(?:(?:я\s+)?(?:очень\s+)?(?:хочу|хотел[аи]?(?:\s+бы)?|мне\s+нужн[аоы]?|нужн[аоы]?|нужен|ищу|куплю|купить|подскажите|найдите|помогите найти|где купить)\s+)+(?:купить\s+|приобрести\s+|найти\s+|заказать\s+)?/;
  function cleanTitle(t, spans) {
    let s = ' ' + t + ' ';
    for (const sp of spans.filter(Boolean).sort((a, b) => b.length - a.length)) s = s.replace(sp, ' ');
    s = s.replace(INTENT, '').replace(/^\s*(?:купить|приобрести)\s+/, '');
    s = s.replace(/\b(рублей|руб|₽|пожалуйста|срочно|можно|желательно|примерно|около|в|во|на|до|за|с|и|или|по|город[е]?)\s*$/g, '').replace(/\s+[,.;!?]+/g, ' ');
    s = s.replace(/\s{2,}/g, ' ').trim().replace(/^[,.;:!?-]+|[,.;:!?-]+$/g, '').trim();
    s = s.replace(/^(?:в|на|за|до|с)\s+/, '').replace(/\s+(?:в|на|за|до|с|и)$/, '');
    for (const [re, rep] of BRAND) s = s.replace(re, rep);
    s = s.replace(/^\s*(Pro|Max|Plus)\b/, m => m.toLowerCase());
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function parseWishSpeechV151(text, opts) {
    const now = (opts && opts.now) || new Date();
    const original = String(text || '').trim();
    let t = norm(original).replace(/[!?]+/g, ' ').replace(/(\d)\s+(\d{3})\b/g, '$1$2');
    t = wordsToDigits(t).replace(/\s+/g, ' ').trim();
    t = t.replace(/(\d+)\s*к\b/g, '$1 тысяч');
    const budget = findBudget(t);
    const tNoMoney = budget ? t.replace(budget.span, ' ') : t;
    const city = findCity(tNoMoney);
    const cond = findCondition(tNoMoney);
    const dl = findDeadline(tNoMoney, now);
    const qty = findQuantity(tNoMoney);
    const sp = findSpecs(tNoMoney);
    const branded = (() => { let s = tNoMoney; for (const [re, rep] of BRAND) s = s.replace(re, typeof rep === 'string' ? rep.toLowerCase() : (...a) => rep(...a).toLowerCase()); return s; })();
    const category = findCategory(branded) || findCategory(tNoMoney);
    // Цвет и память остаются в названии («iPhone 15 Pro 256 ГБ, чёрный»), остальное убираем.
    const spans = [budget && budget.span, city && city.span, cond && cond.span, dl && dl.span, qty && qty.span, ...sp.spans];
    let title = cleanTitle(t, spans);
    const colorSpec = sp.specs.find(s => s.startsWith('цвет: '));
    const memSpecs = sp.specs.filter(s => / [ГТ]Б$/.test(s) && !s.startsWith('ОЗУ'));
    if (memSpecs.length) title += ' ' + memSpecs.join(' / ');
    if (colorSpec) title += ', ' + colorSpec.slice(6).replace(/(ый|ий|ой|ая|ое|ые|ого|ую|ым|ом)$/, 'ый').replace(/^черн/, 'чёрн').replace(/^зелен/, 'зелён').replace(/^желт/, 'жёлт');
    title = title.replace(/\s{2,}/g, ' ').trim().slice(0, 120);
    const missing = [];
    if (!title || title.length < 3) missing.push('title');
    if (!budget) missing.push('budget');
    if (!city) missing.push('city');
    if (!category) missing.push('category');
    const filled = 4 - missing.length + (cond ? 0.5 : 0) + (dl ? 0.5 : 0);
    return {
      text: original, title, category,
      specs: sp.specs, budget: budget ? budget.budget : null, budgetMin: budget ? budget.budgetMin : null,
      city: city ? city.city : '', condition: cond ? cond.condition : '', deadlineDays: dl ? dl.days : null, urgent: !!(dl && dl.urgent),
      quantity: qty ? qty.quantity : 1, missing, confidence: Math.max(0, Math.min(1, filled / 5))
    };
  }
  root.parseWishSpeechV151 = parseWishSpeechV151;
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseWishSpeechV151 };
})(typeof window !== 'undefined' ? window : globalThis);
