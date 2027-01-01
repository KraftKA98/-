// Аудит 164.3.136, FIX-004: цену предложения сравниваем с бюджетом только в одной единице, почасовые варианты между собой — по ставке.
// Без сети и базы: настоящие файлы сайта.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

globalThis.window ??= globalThis;
globalThis.document = { addEventListener() {} }; // ядро подписывается на события страницы; модулю цены она не нужна
const url = f => new URL('../../' + f, import.meta.url), read = f => readFileSync(url(f), 'utf8');
vm.runInThisContext(read('core-helpers-v156.js'));
delete globalThis.document;
const U = createRequire(import.meta.url)(url('price-unit-v122.js').pathname);
const plain = s => String(s).replace(/[\u00a0\u202f]/g, ' ');
const terms = (...lines) => 'Условия предложения:\n' + lines.join('\n') + '\n\nОписание';
const hour = (rate, hours) => ({ price: rate * (hours || 1), description: terms('Единица цены: за час', `Цена за единицу, ₽: ${rate}`, ...(hours ? [`Согласовано часов: ${hours}`] : [])) });
const job = price => ({ price, description: terms('Единица цены: за всю работу', `Цена за единицу, ₽: ${price}`) });
const piece = (price, n = 1) => ({ price: price * n, description: terms('Единица цены: за штуку', `Цена за единицу, ₽: ${price}`, `Количество единиц: ${n}`) });
const gap = (o, wish, budget) => U.budgetGap(U.parse(o.price, o.description), U.wishUnit(wish), budget * 100);

// час — час: ставка против ставки, сколько бы часов ни было
assert.equal(gap(hour(1200, 8), 'Бюджет указан за час', 1500), 30000, '1 200 при 1 500 за час — в бюджете');
assert.equal(gap(hour(1200), 'Бюджет указан за час', 1500), 30000, 'часы не согласованы — ставку сравнить всё равно можно');
assert.equal(gap(hour(2000, 2), 'Бюджет указан за час', 1500), -50000, '2 000 — на 500 выше');
// час — вся работа
assert.equal(gap(hour(1200, 8), 'Бюджет указан за всю работу', 10000), 40000, 'сумма за часы против бюджета за всё');
assert.equal(gap(hour(1200), 'Бюджет указан за всю работу', 10000), null, 'часы неизвестны — сравнивать не с чем');
assert.equal(gap(job(9000), 'Бюджет указан за час', 1500), null, 'вся работа против бюджета за час — не сравниваем');
// штука — комплект
assert.equal(gap(piece(900, 2), 'Бюджет указан за комплект', 2000), 20000, 'обе суммы — за всё');
assert.equal(gap(piece(900), 'Бюджет указан за комплект', 0), null, 'бюджета нет');

// между собой: все за час — по ставке, вперемешку — по сумме
assert.equal(U.byRate([hour(1200, 8), hour(2000, 2)]), true);
assert.equal(U.byRate([hour(1200, 8), job(9000)]), false);
assert.equal(U.byRate([hour(1200, 8)]), false, 'один вариант сравнивать не с чем');
assert.equal(U.rateOf(hour(1200, 8)), 1200);
assert.equal(plain(U.rateText(hour(1200, 8))), '1 200 ₽ за час');
assert.equal(plain(U.hoursSum(hour(1200, 8))), '≈ 9 600 ₽ за 8 ч');
assert.equal(U.hoursSum(hour(1200)), '', 'часов нет — суммы нет');

// «Дешевле всех» в настоящем модуле сравнения
const node = () => ({ addEventListener() {}, append() {}, dataset: {}, style: {}, querySelector: () => null, querySelectorAll: () => [] });
const ctx = { console, setTimeout: () => 0, clearTimeout, navigator: {}, requests: [], offers: [], deals: [], user: null, db: null, addEventListener() {},
  document: { ...node(), readyState: 'complete', head: node(), body: node(), createElement: node, getElementById: () => null } };
ctx.window = ctx.globalThis = ctx;
ctx.$ = () => null;
vm.createContext(ctx);
for (const f of ['core-helpers-v156.js', 'categories.js', 'brands-v164.js', 'brands-data.js', 'product-catalog.js', 'car-brands.js', 'car-brand-ui.js', 'product-brands.js', 'product-brand-ui.js', 'model-keys-v138.js', 'model-picker.js', 'offer-details.js', 'outcomes-v33.js'])
  vm.runInContext(read(f), ctx, { filename: f });
ctx.gimiPriceUnitV122 = U;
ctx.requests = [{ id: 'r', category: 'Обучение и репетиторы' }];
const cheap = rows => { ctx.rows = rows.map((o, i) => ({ ...o, id: String(i), request_id: 'r' })); return vm.runInContext('offerMarksV33(rows).cheap', ctx); };
assert.equal(cheap([hour(1200, 8), hour(2000, 2)]), '0', 'меньше ставка, хотя сумма больше');
assert.equal(cheap([hour(1200, 8), job(9000)]), '1', 'единицы разные — по сумме');
console.log('deal_money_v164: все проверки пройдены');
