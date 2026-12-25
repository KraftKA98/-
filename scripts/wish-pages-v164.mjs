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
