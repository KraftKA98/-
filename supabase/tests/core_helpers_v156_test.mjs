// ГИММИ 156 (AUD-021): общие помощники ядра. Без сети и базы.
// 1) gimmiCore.esc и gimmiCore.money дают ровно тот же вывод, что прежние esc/money главной и заменённые копии в модулях.
// 2) Сравнение остальных форматтеров цены с форматом главной: где вывод отличается, копия оставлена (список ниже).
// 3) gimmiCore.rpc: таймаут, один повтор при сетевой ошибке, без повтора при ошибке сервера, reportError без текста.
// 4) gimmiCore.lazy: один запрос на файл, номер сборки в адресе, повтор после ошибки.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const scripts = [];
const reports = [];
const head = { append(el) { scripts.push(el); } };
const ctx = {
  console, setTimeout, clearTimeout, Promise, Error, TypeError,
  navigator: { onLine: true },
  // 164.3.35 (п. 104): адреса разделов с отпечатком — из <meta name="gimmi-lazy">; чужой путь в списке не принимается.
  document: { querySelector: s => (s.includes('gimmi-build') ? { content: 'abc123' } : s.includes('gimmi-lazy') ? { content: 'ops-admin-v151.js=lazy/ops-admin-v151-0123456789.js demand-page-v151.js=../evil.js' } : null), createElement: () => ({ remove() { this.removed = true; } }), head },
  reportError: (...a) => reports.push(a)
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('core-helpers-v156.js'), ctx);
const core = ctx.gimmiCore;

// 1. esc/money: прежние реализации главной
const oldEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oldMoney = n => Number(n).toLocaleString('ru-RU') + ' ₽';
const texts = [null, undefined, '', 0, 'Тест <b>"x"</b> & \'y\'', 12.5, '<script>alert(1)</script>'];
for (const t of texts) assert.equal(core.esc(t), oldEsc(t), 'esc ' + t);
const prices = [0, 1, 999, 1000, 12000, 1234.5, 1234.567, 1500000, -300, '45000', '12 000', null, NaN];
for (const p of prices) assert.equal(core.money(p), oldMoney(p), 'money ' + p);
// Заменённые копии в модулях: прежний вывод совпадает (corp-v145, delivery-v117, match-v117, updated-v124)
const corpRub = n => oldMoney(Number(n));
for (const p of prices) assert.equal(core.money(p), corpRub(p));
const main = read('index.src.html');
assert(main.includes('const esc=gimmiCore.esc;const money=gimmiCore.money;'), 'главная использует общие esc/money');
// ГИММИ 158 (AUDIT-135): путь к supabase-js подставляет build.mjs (%SUPABASE_JS%).
const sdkAt = Math.max(main.indexOf('<script src="./vendor/'), main.indexOf('<script src="./%SUPABASE_JS%"'));
assert(sdkAt > 0 && main.indexOf('core-helpers-v156.js') < sdkAt, 'ядро подключено раньше модулей');

// 2. Остальные форматтеры: сравнение с форматом главной на целых и дробных суммах
const others = {
  'catalog-feed-v152 rub': n => Math.round(Number(n) || 0).toLocaleString('ru-RU').split(String.fromCharCode(160)).join(' ') + ' ₽',
  'flow-v91 money': n => Number(n).toLocaleString('ru-RU').replace(/ |,/g, ' ') + ' ₽',
  'core-v72 money72': v => new Intl.NumberFormat('ru-RU').format(Math.round(v)) + ' ₽',
  'stars-v151 rub': n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 0 }) + ' ₽',
  'biz-v151 rub': v => (Number(v) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/ | /g, ' ') + ' ₽'
};
const differ = [];
const visible = s => s.replace(/[  ]/g, ' ');
for (const [name, f] of Object.entries(others)) {
  for (const p of [0, 999, 12000, 1500000]) assert.equal(visible(f(p)), visible(core.money(p)), name + ': целые суммы выглядят так же');
  if (visible(f(1234.5)) !== visible(core.money(1234.5))) differ.push(name);
}
// Дробные суммы эти копии округляют иначе: оставлены, чтобы не менять вид своих экранов.
assert(differ.length >= 3, 'ожидались отличия на дробных суммах: ' + differ.join(', '));

// 3. rpc
const calls = [];
let plan = [];
ctx.db = { rpc: (name, args) => { calls.push(name); const step = plan.shift(); return typeof step === 'function' ? step() : Promise.resolve(step); } };
vm.runInContext('var db = window.db', ctx);
plan = [{ data: 7, error: null }];
assert.equal(await core.rpc('x_read', {}), 7);
calls.length = 0; plan = [() => Promise.reject(new TypeError('Failed to fetch')), { data: 8, error: null }];
assert.equal(await core.rpc('x_read', {}), 8, 'повтор после сетевой ошибки');
assert.equal(calls.length, 2);
calls.length = 0; reports.length = 0; plan = [{ data: null, error: { code: '42501', message: 'нет доступа' } }];
await assert.rejects(core.rpc('x_read', {}, { module: 'm', fn: 'f' }));
assert.equal(calls.length, 1, 'ошибка сервера не повторяется');
assert.equal(reports.length, 0, 'ожидаемый отказ сервера не пишется в журнал');
calls.length = 0; reports.length = 0; plan = [() => Promise.reject(new TypeError('Failed to fetch')), () => Promise.reject(new TypeError('Failed to fetch'))];
await assert.rejects(core.rpc('x_read', {}, { module: 'm', fn: 'f' }));
assert.equal(calls.length, 2);
assert.deepEqual(reports.map(r => r.slice(0, 3)), [['network_error', 'm', 'f']]);
calls.length = 0; plan = [() => Promise.reject(new TypeError('Failed to fetch'))];
await assert.rejects(core.rpc('x_write', {}, { retry: 0 }));
assert.equal(calls.length, 1, 'retry: 0 — без повтора');
calls.length = 0; reports.length = 0; plan = [() => new Promise(() => {})];
await assert.rejects(core.rpc('x_slow', {}, { timeout: 30, module: 'm', fn: 'slow' }), e => e.name === 'TimeoutError');
assert.deepEqual(reports.map(r => r.slice(0, 3)), [['caught_error', 'm', 'slow']]);

// 4. lazy
const a = core.lazy('demand-page-v151.js'), b = core.lazy('demand-page-v151.js');
assert.equal(scripts.length, 1, 'один запрос на файл');
assert.equal(scripts[0].src, './demand-page-v151.js?v=abc123');
scripts[0].onload(); await a; await b;
const c = core.lazy('ops-admin-v151.js');
assert.equal(scripts[1].src, './lazy/ops-admin-v151-0123456789.js', 'адрес с отпечатком из списка сборки');
scripts[1].onerror();
await assert.rejects(c);
assert(scripts[1].removed);
core.lazy('ops-admin-v151.js');
assert.equal(scripts.length, 3, 'после ошибки загрузка повторяется');
assert.equal(scripts[2].src, './lazy/ops-admin-v151-0123456789.js');
await assert.rejects(core.lazy('../evil.js'));
await assert.rejects(core.lazy('demand-page-v151.js', () => null), /не загрузился/);
console.log('core_helpers_v156: все проверки пройдены (форматы с отличиями на дробных суммах: ' + differ.join(', ') + ')');
