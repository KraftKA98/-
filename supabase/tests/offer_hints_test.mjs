// Новый аудит, п. 467: подсказки выбора не отговаривают от подходящего предложения.
// 1) «С желанием»: марка желания — список («Stels, Forward или Merida»), подходит любая из него; другая марка — «отличается».
// 2) Срок словами считается от дня отправки: «завтра» двухмесячной давности — не завтра; известный срок показан датой.
// 3) «Быстрее всех» и сортировка по сроку берут и сроки словами; прошедший срок не побеждает.
// Без сети и базы: настоящие файлы сайта в отдельном контексте.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const NOW = new Date(2026, 11, 25, 12, 0, 0);
class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [NOW.getTime()])); } static now() { return NOW.getTime(); } }
const node = () => ({ addEventListener() {}, append() {}, setAttribute() {}, dataset: {}, style: {}, classList: { add() {}, remove() {} }, querySelector: () => null, querySelectorAll: () => [] });
const ctx = { console, setTimeout: () => 0, clearTimeout, Date: FakeDate, navigator: {}, requests: [], offers: [], deals: [], user: null, db: null,
  document: { ...node(), readyState: 'complete', head: node(), body: node(), createElement: node, getElementById: () => null }, addEventListener() {} };
ctx.window = ctx; ctx.globalThis = ctx; ctx.$ = () => null;
vm.createContext(ctx);
for (const f of ['core-helpers-v156.js', 'categories.js', 'brands-data.js', 'product-catalog.js', 'car-brands.js', 'car-brand-ui.js', 'product-brands.js', 'product-brand-ui.js', 'model-keys-v138.js', 'model-picker.js', 'search-directory.js', 'offer-details.js', 'outcomes-v33.js'])
  vm.runInContext(read(f), ctx, { filename: f });
vm.runInContext('esc = window.esc || gimmiCore.esc; money = window.money || gimmiCore.money', ctx);
const run = code => vm.runInContext(code, ctx);

let n = 0;
const ok = (value, wanted, what) => { assert.equal(value, wanted, what); n++; };

// 1. Двадцать пар «желание — предложение»: марка и модель.
const wish = (brand, model = '') => ({ category: 'Велосипеды', budget: 45000, description: '', attributes: { brand, model } });
const offer = (brand, model = '') => ({ price: 30000, description: [model && 'Модель: ' + model, brand && 'Бренд / марка: ' + brand, 'Рама 19'].filter(Boolean).join('\n') });
const state = (w, o, label) => { ctx.w = w; ctx.o = o; return run('offerFit(w, o)').checks.find(c => c.label === label)?.state || 'нет проверки'; };
for (const [brand, got, wanted] of [
  ['Stels', 'Stels', 'match'], ['Stels', 'stels', 'match'], ['Stels', 'Trek', 'mismatch'], ['Stels', '', 'unknown'], ['', 'Trek', 'нет проверки'],
  ['Stels, Forward или Merida', 'Stels', 'match'], ['Stels, Forward или Merida', 'Forward', 'match'], ['Stels, Forward или Merida', 'Merida', 'match'],
  ['Stels, Forward или Merida', 'Trek', 'mismatch'], ['Stels/Forward', 'Forward', 'match'], ['Stels; Forward', 'Trek', 'mismatch'],
  ['Самсунг или Apple', 'Samsung', 'match'], ['Marks & Spencer', 'Marks & Spencer', 'match'], ['Рога и копыта', 'Рога', 'mismatch'],
  ['Stels или любая другая', 'Trek', 'нет проверки'], ['Не важно', 'Trek', 'нет проверки']
]) ok(state(wish(brand), offer(got), 'Бренд'), wanted, `марка «${brand}» — «${got}»`);
for (const [brand, model, b, m, wanted] of [
  ['Stels, Merida', 'Crossway 20', 'Merida', 'Crossway 20', 'match'], ['Stels, Merida', 'Crossway 20', 'Merida', 'Merida Crossway 20', 'match'],
  ['Merida', 'Crossway 20 или Crossway 40', 'Merida', 'Crossway 40', 'match'], ['Merida', 'Crossway 20', 'Merida', 'Big Nine', 'mismatch']
]) ok(state(wish(brand, model), offer(b, m), 'Модель'), wanted, `модель «${model}» — «${m}»`);

// 2. Сроки: сколько дней осталось и что написано.
const day = (d, h = 10) => new Date(2026, 11, d, h).toISOString();
const term = (sent, words, days) => ({ request_id: 'r', price: 1, created_at: sent, description: 'Условия предложения:\n' + [words && 'Срок передачи: ' + words, days != null && 'Передача или выполнение в течение дней: ' + days].filter(Boolean).join('\n') + '\n\nТекст' });
const lead = o => { ctx.o = o; return run('offerDaysV33(o)'); }, text = o => { ctx.o = o; return run('offerDaysTextV33(o)'); };
for (const [sent, words, days, left, shown] of [
  [day(25), 'сегодня', null, 0, 'Сегодня, по словам продавца'],
  [day(24), 'сегодня', null, null, 'Уточнить у продавца'],
  [day(25), 'завтра', null, 1, 'До 26 декабря'],
  [day(24), 'завтра', null, 0, 'До 25 декабря'],
  [day(23), 'завтра', null, null, 'Уточнить у продавца'],
  ['2026-10-23T10:00:00Z', 'завтра', null, null, 'Уточнить у продавца'],
  [day(24), 'послезавтра', null, 1, 'До 26 декабря'],
  [day(24), '4 дня', null, 3, 'До 28 декабря'],
  [day(24), '3–5 дней', null, 4, 'До 29 декабря'],
  [day(24), 'в течение 3-5 дней', null, 4, 'До 29 декабря'],
  [day(24), 'неделя', null, 6, 'До 31 декабря'],
  [day(24), '1–2 недели', null, 13, 'До 7 января'],
  [day(24), 'завтра после 18:00', null, 0, 'До 25 декабря · после 18:00'],
  [day(25), 'сегодня к 18:30', null, 0, 'Сегодня · к 18:30'],
  [day(24), 'сегодня к 18:30', null, null, 'Уточнить у продавца'],
  [day(24), 'сегодня или завтра', null, 0, 'До 25 декабря'],
  [day(21), '3–5 рабочих дней', null, 3, 'До 28 декабря'],
  [day(1), '3 дня после оплаты', null, 3, '3 дня после оплаты'],
  [day(17), 'в любой вечер', null, null, 'в любой вечер'],
  [day(17), 'не раньше чем через 3 дня', null, null, 'не раньше чем через 3 дня'],
  [day(17), '', 4, 4, 'В течение 4 дн.'],
  [day(17), '', 0, null, 'Уточнить у продавца'],
  [day(25), '', 0, 0, 'Сегодня, по словам продавца'],
  [day(17), 'завтра', 4, 4, 'В течение 4 дн.'],
  [day(17), '', null, null, 'Уточнить у продавца']
]) {
  ok(lead(term(sent, words, days)), left, `осталось дней: «${words}» ${days ?? ''} от ${sent}`);
  ok(text(term(sent, words, days)), shown, `показано: «${words}» ${days ?? ''} от ${sent}`);
}

// Продавец изменил условия 24 декабря — «завтра» считается от правки; изменил только цену — от отправки.
ctx.gimiOfferUpdatesV124 = { state: id => ({ e: { was: { description: 'а' }, now: { description: 'б' }, changed_at: day(24) }, p: { was: { description: 'а' }, now: { description: 'а' }, changed_at: day(24) } })[id] || null };
ok(text({ ...term(day(10), 'завтра'), id: 'e' }), 'До 25 декабря', 'срок после правки условий');
ok(text({ ...term(day(10), 'завтра'), id: 'p' }), 'Уточнить у продавца', 'правка цены срок не продлевает');

// 3. Сортировка «По указанному сроку»: известный срок словами впереди, прошедший — в конце.
ctx.rows = [term(day(1), 'завтра'), term(day(24), '', 9), term(day(24), '3–5 дней')].map((o, i) => ({ ...o, id: String(i) }));
assert.deepEqual([...run('sortedRequestOffers(rows, "days")')].map(o => o.id), ['2', '1', '0']); n++;

// 4. Отметки «Дешевле всех» и «Быстрее всех»: срок должен быть известен у большинства.
const marksOf = rows => { ctx.rows = rows.map((o, i) => ({ ...o, id: String(i), description: o.description + '\n' })); ctx.requests = [{ id: 'r', category: 'Услуги' }]; return run('offerMarksV33(rows)'); };
ok(marksOf([term(day(25), 'завтра'), term(day(25), '', 4), term(day(25), '')]).fast, '0', 'срок известен у двух из трёх — победитель есть, и срок словами видит');
ok(marksOf([term(day(25), 'завтра'), term(day(25), '', 4), term(day(1), 'завтра'), term(day(25), '')]).fast, null, 'известен у половины — отметки нет');
ok(marksOf([term(day(25), '', 4), term(day(25), '', 4), term(day(25), '', 9)]).fast, null, 'двое наравне — отметки нет');
// 897: no winner when even one comparable total is unknown.
ctx.requests = [{ id: 'r', category: 'Электроника' }];
ctx.rows = [{id:'a',request_id:'r',price:30000,description:'Товар'}, {id:'b',request_id:'r',price:30500,description:'Условия предложения:\nПолучение товара: Самовывоз'}];
ok(run('offerTotalV33(rows[0])'), null, 'доставка неизвестна, итог не подтверждён');
ok(run('offerTotalV33(rows[1])'), 30500, 'самовывоз, итог известен');
ok(run('offerMarksV33(rows).cheap'), null, 'неизвестные итоги исключают метку');
ctx.rows[0].description = 'Условия предложения:\nПолучение товара: Самовывоз';
ok(run('offerMarksV33(rows).cheap'), 'a', 'все итоги известны, один победитель');
ctx.rows[0].price = 30500;
ok(run('offerMarksV33(rows).cheap'), null, 'два равных итога, единственного победителя нет');
ctx.requests = [{ id: 'r', category: 'Ремонт и отделка' }];
ctx.HTMLInputElement = class { get value() { return ''; } set value(v) {} };
ctx.requestAnimationFrame = () => 0; ctx.gimmiCard={ from() {} };
vm.runInContext(read('price-unit-v122.js'), ctx, { filename:'price-unit-v122.js' });
ctx.rows = [{id:'a',request_id:'r',price:900,description:'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 900\n\nРабота'}, {id:'b',request_id:'r',price:12000,description:'Условия предложения:\nЕдиница цены: за всю работу\n\nРабота'}];
ok(run('offerTotalV33(rows[0])'), null,'часовая ставка без часов не является итогом');
ok(run('offerMarksV33(rows).cheap'), null,'нет метки при неизвестном количестве часов');
ok(run('gimiPriceUnitV122.offerBaseText(rows[0])').replace(/\s/g,' '),'900 ₽ за час','ставка явно подписана в сравнении');
console.log(`offer_hints: проверок ${n}, все пройдены`);
