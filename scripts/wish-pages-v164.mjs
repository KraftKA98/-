// ГИММИ, новый аудит, п. 565: текст желаний для страниц поиска.
// Одно необычное желание не должно останавливать публикацию сайта: недопустимые знаки убираются, «Москва», «москва» и «Москва »
// — один город под одним адресом, адрес страницы города ограничен, а сбой на одном желании оставляет без страницы только его.
// Та же чистка названия и города при сохранении — функция базы gimmi_pure.clean_line (миграция gimmi_wish_text_clean);
// списки знаков здесь и там должны совпадать (сверяет supabase/tests/wish_text_v164_test.sql).
// Чистый код без сети и файлов — проверяется supabase/tests/wish_pages_v164_test.mjs.

export const CITY_MAX = 60; // знаков в названии города (самое длинное в справочнике — 25, с областью — до 50)
export const SLUG_MAX = 60; // знаков в имени папки города: предел файловой системы — 255 байт

/* Убираются совсем: мягкий перенос, пробел нулевой ширины, знаки направления письма, метка порядка байтов,
   служебные знаки U+FFF9–U+FFFC, «не-знаки» (U+FFFE, U+FFFF, U+FDD0–U+FDEF и такие же в других плоскостях), половинки суррогатных пар. */
const DROP = /[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFF9-\uFFFC\p{Noncharacter_Code_Point}\p{Surrogate}]/gu;
/* Становятся одним пробелом: управляющие знаки (в том числе табуляция и перевод строки) и все виды пробелов. */
const SPACE = /[\p{Cc}\p{Zs}\p{Zl}\p{Zp}]+/gu;

/** Одна строка (название, город, категория): без недопустимых знаков, с одиночными пробелами. */
export const cleanLine = s => String(s ?? '').normalize('NFC').replace(DROP, '').replace(SPACE, ' ').trim();
/** Текст в несколько строк (описание): то же, но переводы строк остаются. */
export const cleanText = s => String(s ?? '').replace(/\r\n?/g, '\n').split('\n').map(cleanLine).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const shorten = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Ключ города: по нему «Москва», «москва», «Москва », «г. Москва» и «МОСКВА.» — один город. */
export const cityKey = s => cleanLine(s).toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[‐‑‒–—−]/g, '-').replace(/\s*-\s*/g, '-')
  .replace(/^(?:г\.\s*|г\s+|город\s+)/, '').replace(/[.,;:]+$/, '').trim();
/** Справочник городов сайта (cities-data.js): ключ → название так, как оно пишется. */
export const cityNames = list => new Map(list.map(([name]) => [cityKey(name), name]));
/** Название города для страницы: из справочника, если город известен; иначе как написано, но не длиннее CITY_MAX. */
export const cityShown = (s, known) => known?.get(cityKey(s)) || shorten(cleanLine(s), CITY_MAX);
/** Самое частое написание (при равенстве — первое по алфавиту с учётом регистра). */
export const commonest = names => [...names.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] || '';
/** Имя папки не длиннее SLUG_MAX и без дефиса на конце. */
export const slugCut = slug => String(slug).slice(0, SLUG_MAX).replace(/-+$/, '');

/** Желание для страницы: текст вычищен; если после чистки нет названия или города — исключение (желание останется без страницы). */
export function prepare(w, known) {
  if (!w || typeof w !== 'object') throw Error('запись не похожа на желание');
  const title = cleanLine(w.title), city = cityShown(w.city, known);
  if ([...title].length < 2) throw Error('в названии не осталось букв после чистки');
  if ([...city].length < 2) throw Error('в городе не осталось букв после чистки');
  return { ...w, title: shorten(title, 120), city, category: cleanLine(w.category) || 'Другое', description: cleanText(w.description) };
}

/* Аудит 119, п. 855: личное в тексте желания — адрес, имя, «звоните». Общий список слов — PERSONAL в same-v108.js («Хочу такое же»):
   там он нарочно строгий и отсекает любое «квартир…» и «этаж». На странице обычные слова нужны, поэтому сначала из строки
   убираются безобидные обороты («квартиры 45 м²», «3-й этаж», «для улицы»), а остаток сверяется с тем же списком.
   Полной гарантии проверка слов не даёт: «Ленина 5» без слова «улица» она не узнает. */
const PRICES = /\d{1,3}(?:\s\d{3})+\s*[-–—]\s*\d{1,3}(?:\s\d{3})+\s*(?:₽|руб|км)/gi; // «12 000 - 15 000 ₽» — не телефон
const CONTACT = /@|https?:|www\.|\d[\d\s()+-]{8,}\d|t\.me\//i;
/* Только при сборке поисковых страниц: псевдонимы, написанная словами почта,
   регистрационные знаки и VIN не должны выйти вместе с описанием. Max/ВК —
   также обычные названия, поэтому для них нужны явные признаки обращения или ника. */
const WORD_MAIL = /[a-z0-9._%+-]+\s+собака\s+[a-z0-9-]+(?:\s+точка\s+[a-z0-9-]+)+/i;
const CAR_NUMBER = /(?:^|[^\p{L}\p{N}])[АВЕКМНОРСТУХABEKMHOPCTYX]\s*\d{3}\s*[АВЕКМНОРСТУХABEKMHOPCTYX]{2}\s*\d{2,3}(?![\p{L}\p{N}])/iu;
const VIN = /(?:^|[^\p{L}\p{N}])(?=[A-HJ-NPR-Z0-9]{17}(?![\p{L}\p{N}]))(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])(?=[A-HJ-NPR-Z0-9]*\d)[A-HJ-NPR-Z0-9]{17}/iu;
const MESSENGER = /(?:^|[^\p{L}\p{N}])(?:телеграм[а-яё]*|telegram|тг|в[ао]тсап[а-яё]*|whatsapp|вайбер|viber)(?![\p{L}\p{N}])(?:\s*[:–—-]?\s*)([a-z][a-z0-9_]{2,}|ник(?![а-яё]))/giu;
const AMBIGUOUS = /(?:^|[^\p{L}\p{N}])(?:max|макс|вк|vk)(?![\p{L}\p{N}])\s*[:–—-]?\s*(?:ник\s*[:–—-]?\s*)?([a-z][a-z0-9_]{2,})(?![a-z0-9_])/giu;
const CONTACT_CONTEXT = /(?:^|[^а-яё])(?:ник|мой|пиши[а-яё]*|напиши[а-яё]*|аккаунт|профиль|связь)(?![а-яё])/i;
function hiddenContact(line) {
  if (WORD_MAIL.test(line) || CAR_NUMBER.test(line) || VIN.test(line)) return true;
  const merchandise = /(?:наклейк|стикер|значок|футболк|логотип|сувенир)/i.test(line);
  if ([...line.matchAll(MESSENGER)].some(m => !merchandise || /[_0-9]|ник/i.test(m[1]) || CONTACT_CONTEXT.test(line))) return true;
  return [...line.matchAll(AMBIGUOUS)].some(m => /[_0-9]/.test(m[1]) || CONTACT_CONTEXT.test(line));
}
const ENTRANCE = /\d\s*-?[а-яё]{0,2}\s*подъезде?(?![а-яё])|подъезд[а-яё]*[\s:№]*\d/i;
const STREET = '(?:ул(?=[.\\s])|улиц|просп|пр-т|переул|пер(?=\\.)|наб(?=\\.)|набережн|бульвар|б-р|мкр|шоссе)[а-яё]*';
const ORDINARY = [
  /\d{1,3}(?:\s\d{3})+(?=\s*(?:₽|руб|тыс|км))|\d+(?:[.,]\d+)?(?:(?:[–-]|\s*[xх×]\s*)\d+(?:[.,]\d+)?)*\s*(?:м²|м2|м³|кв\.?\s*м(?:етр[а-яё]*)?(?![а-яё])\.?|м(?![а-яё.])|метр[а-яё]*|сот[а-яё]*|(?:см|мм|км|шт|мп|вт|квт|гб|тб)(?![а-яё])|тыс[а-яё]*|₽|руб[а-яё]*|дюйм[а-яё]*|["”″])/gi,
  /этаж[а-яё]*(?:\s*:?\s*\d+(?:\s*(?:из|\/)\s*\d+)?)/gi, /\d+\s*-?\s*[а-яё]{0,2}\s*(?:комнат|этаж|спальн)[а-яё]*/gi, /этаж[а-яё]*/gi,
  /квартир[а-яё]*(?![а-яё]|[\s:№]*\d)/gi, /подъезд[а-яё]*/gi, /домофон[а-яё]*(?![а-яё]|[\s:№]*\d)/gi, /телефон\s*\d{1,3}(?![\d\s-]*\d)/gi,
  new RegExp(STREET + '(?![а-яё]|[\\s.,]*(?:[^\\s\\d]+[\\s,]+|\\d+\\s+[а-яё]+[\\s,]+){0,3}(?:д\\.?|дом)?[\\s№]*\\d)', 'gi')
];
/** Есть ли в строке личное: адрес, имя, контакт, просьба позвонить. words — PERSONAL из same-v108.js. */
export function personal(line, words) {
  line = line.replace(PRICES, ' ');
  if (CONTACT.test(line) || ENTRANCE.test(line) || hiddenContact(line)) return true;
  return words.test(ORDINARY.reduce((t, re) => t.replace(re, ' '), line));
}
/** Список PERSONAL из текста same-v108.js: один на приложение и на сборку страниц. */
export function personalWords(source) {
  const m = source.match(/const PERSONAL = \/(.+)\/i;/);
  if (!m) throw Error('В same-v108.js не найден список PERSONAL — страницы желаний без проверки на личные данные не собираем');
  return new RegExp(m[1], 'i');
}
/** Строки описания без личного. Подпись без значения («Адрес:») забирает с собой и следующую строку. */
export function publicLines(text, words) {
  let label = false;
  return String(text || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(line => {
    if (!line) return false;
    const drop = label || personal(line, words);
    label = drop && !label && /:$/.test(line);
    return !drop;
  });
}

/** Короткая причина сбоя для журнала: одна строка без служебных знаков. */
export const brief = e => cleanLine(e?.message || e).slice(0, 200) || 'неизвестная ошибка';

/** Обрабатывает записи по одной: сбой на одной не мешает остальным. Возвращает готовое и список пропущенных с причиной. */
export async function each(rows, make) {
  const done = [], skipped = [];
  for (const row of rows) {
    try { done.push(await make(row)); } catch (e) { skipped.push({ id: cleanLine(row?.id).slice(0, 36) || 'без номера', why: brief(e) }); }
  }
  return { done, skipped };
}

/** «Много» пропущенных — пора сообщить владельцу: больше трёх и больше 5 % всех желаний. */
export const tooMany = (skipped, total) => skipped > Math.max(3, total * 0.05);
