// Гимми v121 — проверка единого разбора денежных сумм (без браузера и без базы).
import { createRequire } from 'node:module';
const { parse, format, attrMinor } = createRequire(import.meta.url)('../../money-v121.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + (extra ? ' | ' + extra : '')); } };
const RUB = { decimals: 0, min: 100, max: 100000000000 };        // целые рубли, от 1 ₽ до 1 000 000 000 ₽
const KOP = { decimals: 2, min: 1, max: 100000000000 };          // с копейками, от 0,01 ₽
const good = (text, opts, value, shown) => { const r = parse(text, opts); ok(`«${text}» → ${value}`, r.ok && !r.empty && r.value === value && (!shown || r.text === shown), JSON.stringify(r)); };
const wrong = (text, opts, part) => { const r = parse(text, opts); ok(`«${text}» отклоняется: ${part}`, !r.ok && !r.empty && r.error.includes(part), JSON.stringify(r)); };

console.log('1. Допустимая запись');
good('40000', RUB, '40000', '40 000 ₽');
good('40 000', RUB, '40000');
good('40 000', RUB, '40000');
good('40 000', RUB, '40000');
good('40 000', RUB, '40000');
good('40000 ₽', RUB, '40000');
good('40000₽', RUB, '40000');
good('40 000 руб.', RUB, '40000');
good('40 000 руб', RUB, '40000');
good('40 000 рублей', RUB, '40000');
good('40000р.', RUB, '40000');
good('  40 000  ', RUB, '40000');
good('1 000 000', RUB, '1000000', '1 000 000 ₽');
good('40000,50', KOP, '40000.50', '40 000,50 ₽');
good('40000.50', KOP, '40000.50');
good('40 000,5 ₽', KOP, '40000.50');
good('0,01', KOP, '0.01', '0,01 ₽');
good('40000,00', RUB, '40000');
good('40000.0', RUB, '40000');
good('007', RUB, '7');
good('1000000000', RUB, '1000000000');

console.log('2. Недопустимая запись');
wrong('-40000', RUB, 'отрицательной');
wrong('−40000', RUB, 'отрицательной');
wrong('+40000', RUB, '«+»');
wrong('40.000', RUB, 'Непонятно');
wrong('40,000', KOP, 'Непонятно');
wrong('1.000.000', RUB, 'Лишний разделитель');
wrong('1,000,000', KOP, 'Лишний разделитель');
wrong('40000,50,1', KOP, 'Лишний разделитель');
wrong('40000,505', KOP, 'не больше двух цифр');
wrong('40000,', KOP, 'копейки');
wrong(',50', KOP, 'Перед запятой');
wrong('40 тыс', RUB, 'цифрами');
wrong('сорок тысяч', RUB, 'цифрами');
wrong('40k', RUB, 'цифрами');
wrong('1e5', RUB, 'цифрами');
wrong('40000$', RUB, 'цифрами');
wrong('4 0000', RUB, 'пробелы');
wrong('40 00', RUB, 'пробелы');
wrong('4000 000', RUB, 'пробелы');
wrong('₽', RUB, 'цифрами');
wrong('40000,50', RUB, 'без копеек');
wrong('0', RUB, 'больше нуля');
wrong('0,00', KOP, 'больше нуля');
wrong('1000000001', RUB, 'не больше');
wrong('99999999999999', RUB, 'Слишком большая');
wrong('0,5', { decimals: 2, min: 100, max: null }, 'не меньше');

console.log('3. Пустое значение и ноль по назначению поля');
{ const r = parse('', RUB); ok('пусто в необязательном поле — допустимо и остаётся пустым', r.ok && r.empty && r.value === ''); }
{ const r = parse('   ', { ...RUB, required: true }); ok('пусто в обязательном поле — «Укажите сумму»', !r.ok && r.empty && r.error === 'Укажите сумму'); }
{ const r = parse('0', { decimals: 0, min: 0, max: 100000000 }); ok('ноль допустим там, где поле это разрешает', r.ok && r.value === '0' && r.text === '0 ₽'); }
{ const r = parse('0', RUB); ok('ноль там, где сумма должна быть больше нуля, — отказ, а не пустое значение', !r.ok && !r.empty); }

console.log('4. Сумма не подменяется');
for (const text of ['40.000', '40,000', '1.000.000', '4 0000', '40 тыс', '-1', '1e5']) { const r = parse(text, KOP); ok(`«${text}»: числовое значение не выдаётся`, !r.ok && r.value === undefined, JSON.stringify(r)); }
{ const r = parse('40000,50', RUB); ok('копейки в поле без копеек: отказ, значение не округляется', !r.ok && r.value === '40000.50'); }
{ const r = parse('1000000001', RUB); ok('сумма выше предела: отказ, значение не обрезается', !r.ok && r.value === '1000000001'); }

console.log('5. Без ошибок округления');
{ let bad = 0; for (let rub = 0; rub < 3000; rub += 7) for (let kop = 0; kop < 100; kop++) { const text = `${rub},${String(kop).padStart(2, '0')}`, r = parse(text, { decimals: 2, min: 0, max: null }); if (!r.ok || r.minor !== rub * 100 + kop) bad++; } ok('43 000 сумм с копейками разобраны точно', bad === 0, String(bad)); }
good('0,29', KOP, '0.29'); good('1,15', KOP, '1.15'); good('8,7', KOP, '8.70'); good('999999999,99', KOP, '999999999.99', '999 999 999,99 ₽');
ok('0,1 + 0,2 в копейках = 30', parse('0,1', KOP).minor + parse('0,2', KOP).minor === 30);
ok('format: 123456789 коп. → 1 234 567,89 ₽', format(123456789) === '1 234 567,89 ₽');
ok('format: 4000000 коп. → 40 000 ₽', format(4000000) === '40 000 ₽');
ok('attrMinor: «0.01» → 1, «1000000000» → 100000000000, пусто → null', attrMinor('0.01') === 1 && attrMinor('1000000000') === 100000000000 && attrMinor('') === null && attrMinor(null) === null);

console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
