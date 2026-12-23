// ГИММИ 145: корпоративные желания — проверки без сети: ИНН, бюджет, баннер, сравнение, CSV, безопасность SVG.
//   node supabase/tests/corp_v145_test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = { ...createRequire(import.meta.url)('../../corp-v145.js'), ...createRequire(import.meta.url)('../../corp-screens-v164.js') }; // сравнение и CSV — в файле по требованию
let passed = 0; const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok ' + name); };

// ИНН: контрольные цифры для 10 и 12 знаков
ok('ИНН организации (10 цифр) с верной контрольной цифрой', C.innValid('7707083893') && C.innValid('7736207543'));
ok('ИНН ИП (12 цифр) с верными контрольными цифрами', C.innValid('500100732259'));
ok('ИНН с ошибкой в цифре не проходит', !C.innValid('7707083894') && !C.innValid('500100732250') && !C.innValid('500100732269'));
ok('ИНН не той длины, с буквами и пустой не проходит', !C.innValid('770708389') && !C.innValid('77070838931') && !C.innValid('77070A3893') && !C.innValid('') && !C.innValid(null));
ok('пробелы по краям не мешают', C.innValid(' 7707083893 '));

// Бюджет: за штуку ↔ на весь заказ
assert.deepEqual(C.budget(1500, 50, 'unit'), { total: 75000, unit: 1500 }); ok('бюджет за штуку: итог считается сам', true);
assert.deepEqual(C.budget(75000, 50, 'total'), { total: 75000, unit: 1500 }); ok('бюджет на весь заказ: цена за штуку считается сама', true);
assert.deepEqual(C.budget(1000, 3, 'total'), { total: 1000, unit: 333.33 }); ok('дробная цена за штуку округляется до копеек', true);
ok('количество меньше 2, дробное или без суммы — не корпоративный заказ', C.budget(100, 1, 'unit') === null && C.budget(100, 2.5, 'unit') === null && C.budget(0, 5, 'unit') === null && C.budget('', 5, 'total') === null);

// Баннер: по дату включительно, время Екатеринбурга (UTC+5)
ok('баннер виден 31 декабря в 23:59 по Екатеринбургу', C.bannerActive('2026-12-31', Date.parse('2026-12-31T18:59:00Z')));
ok('баннер не виден после даты окончания (1 января 00:00 по Екатеринбургу)', !C.bannerActive('2026-12-31', Date.parse('2026-12-31T19:00:00Z')));
ok('баннер виден задолго до даты', C.bannerActive('2026-12-31', Date.parse('2026-12-13T08:00:00Z')));
ok('без даты или с мусором баннер не показывается', !C.bannerActive('') && !C.bannerActive(null) && !C.bannerActive('31.12.2026'));
ok('«завтра» считается по Екатеринбургу', C.tomorrow(Date.parse('2026-12-24T20:00:00Z')) === '2026-12-26' && C.tomorrow(Date.parse('2026-12-24T10:00:00Z')) === '2026-12-25');

// Сравнение для компании
const list = [
  { id: 'a', seller: 'Альфа', price: 80000, vat: 'with', make_days: 5, delivery_days: 2, logo: true, logo_price: 3000, pack: true, sample: true, rating: '⭐ 4.9', verified: true, comment: 'Оплата по счёту' },
  { id: 'b', seller: 'Бета', price: 70000, vat: 'without', make_days: 10, delivery_days: 4, logo: false, pack: true, sample: false, rating: '', verified: false },
  { id: 'c', seller: '=Гамма', price: 75000 },
];
const byTotal = C.compareRows(list, 50, 'total'), byDays = C.compareRows(list, 50, 'days');
ok('сортировка по итогу: сначала дешевле', byTotal.map(x => x.id).join('') === 'bca');
ok('сортировка по сроку: быстрее выше, без срока — в конце', byDays.map(x => x.id).join('') === 'abc');
ok('цена за штуку = итог / количество', byTotal[0].unit === 1400 && byTotal[2].unit === 1600 && byTotal[0].total === 70000);
ok('срок = изготовление + доставка', byDays[0].days === 7 && byDays[1].days === 14 && byDays[2].days === null);
const csv = C.csv('Подарочные наборы; "новогодние"', 50, byTotal);
ok('CSV начинается с BOM и делится точкой с запятой', csv.startsWith('﻿') && csv.includes('"Продавец";"Цена за шт., ₽";"Итог, ₽";"НДС"'));
ok('CSV: строки продавцов с ценами, НДС и сроком', csv.includes('"Бета";"1400";"70000";"без НДС";"14"') && csv.includes('"Альфа";"1600";"80000";"с НДС";"7";"5";"2";"да";"3000";"да";"да";"⭐ 4.9";"да";"Оплата по счёту"'));
ok('CSV: кавычки удваиваются, формулы обезвреживаются', csv.includes('"Сравнение предложений: Подарочные наборы; ""новогодние"""') && csv.includes('"\'=Гамма"'));
ok('CSV: продавец без условий — «не указано» и пустые клетки', csv.includes('"\'=Гамма";"1500";"75000";"не указано";"";"";"";"";"";"";"";"";"нет";""'));

// SVG: показывать (скачивать) можно только простые картинки
ok('простой SVG-логотип проходит', C.svgSafe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"/></defs><path fill="url(#g)" d="M0 0h10v10z"/></svg>'));
for (const [name, bad] of [['скрипт', '<svg><script>alert(1)</script></svg>'], ['обработчик события', '<svg onload="alert(1)"></svg>'], ['javascript-ссылка', '<svg><a xlink:href="javascript:alert(1)"/></svg>'], ['foreignObject', '<svg><foreignObject><body/></foreignObject></svg>'], ['внешняя картинка', '<svg><image href="https://example.com/x.png"/></svg>'], ['внешний стиль', '<svg><style>@import "https://example.com/a.css";</style></svg>'], ['внешний url()', '<svg><rect fill="url(https://example.com/a)"/></svg>'], ['не SVG', '<html></html>']])
  ok('SVG отклоняется: ' + name, !C.svgSafe(bad));
ok('тип файла определяется по содержимому заголовка и расширению', C.fileKind({ type: 'application/pdf', name: 'ТЗ.PDF' }) === 'pdf' && C.fileKind({ type: 'image/svg+xml', name: 'logo.svg' }) === 'svg' && C.fileKind({ type: 'image/png', name: 'a.png' }) === 'png' && C.fileKind({ type: 'image/jpeg', name: 'a.jpeg' }) === 'jpg');
ok('посторонние типы файлов отклоняются', C.fileKind({ type: 'text/html', name: 'a.html' }) === null && C.fileKind({ type: 'application/pdf', name: 'a.exe' }) === null && C.fileKind({ type: 'image/svg+xml', name: 'a.html' }) === null);
console.log(`\nпройдено: ${passed}`);
