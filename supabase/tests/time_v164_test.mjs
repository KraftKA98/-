// ГИММИ 164 (новый аудит, п. 611): время на экранах — словами и одной функцией ядра. Без сети и базы.
// 1) gimmiCore.ago / until / when: «вчера, 11:28», «14 января, 16:01», в последние сутки — сколько осталось, точное время — в подсказке.
// 2) Запись «ДД.ММ.ГГГГ, ЧЧ:ММ:СС» (new Date(…).toLocaleString('ru-RU')) осталась только в панели управления.
// 3) Своих форматов даты в модулях — не больше записанного числа: оно может только уменьшаться.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const ctx = { console, setTimeout, clearTimeout, Promise, Error, TypeError, navigator: { onLine: true }, document: { querySelector: () => null, createElement: () => ({}), head: { append() {} }, addEventListener() {} }, reportError() {} };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read('core-helpers-v156.js'), ctx);
const core = ctx.gimmiCore;
let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); passed++; };
const same = (a, b, name) => { assert.equal(a, b, name); passed++; };

// 1. Слова
const now = new Date(2027, 0, 13, 11, 0), at = (d, h, m, mon = 0, y = 2027) => new Date(y, mon, d, h, m);
same(core.ago(at(12, 11, 28), { now, clock: true }), 'вчера, 11:28', 'вчера');
same(core.ago(at(13, 2, 5), { now, clock: true }), 'сегодня, 02:05', 'сегодня, больше шести часов назад');
same(core.ago(at(13, 10, 20), { now, clock: true }), '40 мин назад', 'недавнее — сколько прошло');
same(core.ago(at(31, 23, 59, 11, 2026), { now, clock: true }).replace(' г.', ''), '31 декабря 2026, 23:59', 'прошлый год — с годом');
same(core.ago(at(14, 0, 1), { now, clock: true }), 'завтра, 00:01', 'будущее время не превращается в «только что»');
same(core.until(at(16, 16, 1), now), '16 января, 16:01', 'срок дальше суток — день и время');
same(core.until(at(14, 16, 1), now), 'завтра, 16:01', 'завтра, но дальше суток — без остатка');
same(core.until(at(13, 16, 1), now), 'сегодня, 16:01 · ещё 5 ч', 'последние сутки — сколько осталось');
same(core.until(at(14, 9, 0), now), 'завтра, 09:00 · ещё 22 ч', 'завтра, но меньше суток');
same(core.until(at(13, 11, 45), now), 'сегодня, 11:45 · ещё 45 мин', 'меньше полутора часов — минуты');
same(core.until(at(12, 9, 0), now), 'вчера, 09:00', 'прошедший срок — без «ещё»');
same(core.until(at(13, 0, 0), now), 'сегодня, 00:00', 'полночь — уже сегодня');
same(core.until(at(12, 23, 59), now), 'вчера, 23:59', 'минута до полуночи — ещё вчера');
same(core.until('не дата', now), '', 'не дата — пусто');
const stamp = at(12, 11, 28), mark = String(core.when(stamp));
ok(mark.startsWith(`<time datetime="${stamp.toISOString()}" title="${stamp.toLocaleString('ru-RU')}">`) && mark.endsWith('</time>'), 'разметка: точное время в подсказке');
ok(!/\d{2}:\d{2}:\d{2}/.test(mark.replace(/<time[^>]*>/, '')), 'в видимом тексте секунд нет');
same(String(core.when('не дата')), '', 'не дата — без разметки');
ok(/завтра|января|сегодня/.test(String(core.when(new Date(Date.now() + 3 * 3600000), 1))) && /ещё 3 ч/.test(String(core.when(new Date(Date.now() + 3 * 3600000), 1))), 'срок разметкой — с остатком');
same(String(core.html`${core.when(stamp)}`), mark, 'в шаблоне с экранированием разметка времени не портится');

// 2 и 3. Сторож по исходникам
const PANEL = ['admin-tools-v138.js', 'control-v156.js', 'metrics-v153.js', 'moderation-v164.js', 'verify-admin-v164.js'];
const files = [...readdirSync(root).filter(f => f.endsWith('.js') && !/^(bundle-|account-v164|core-helpers-v156|sw\.js|docs\.js)/.test(f)), 'index.src.html'];
const bare = /new Date\([^;\n]*?\)\.toLocaleString\(\s*(?:'ru-RU'\s*)?\)/g, any = /new Date\([^;\n]*?\)\.toLocale(?:Date|Time)?String\(/g;
const exact = [];
let own = 0;
for (const f of files) {
  const text = read(f);
  own += (text.match(any) || []).length;
  if (PANEL.includes(f)) continue;
  // На главной точное время оставлено в двух местах панели владельца: срез показателей и журнал выдач PRO.
  const n = (text.match(bare) || []).length - (f === 'index.src.html' ? 3 : 0);
  if (n > 0) exact.push(f + ': ' + n);
}
same(exact.join(', '), '', 'время с секундами вне панели управления');
const OWN = Number(process.env.TIME_OWN || 0) || 81; // 76 после п. 611 + 5 мест из соседних групп нового аудита (архив, торги, команда, разбор жалоб) — их перевод впереди
ok(own <= OWN, `своих форматов даты ${own}, записано ${OWN}: число может только уменьшаться — новое время пиши через gimmiCore.ago / when / until`);
if (own < OWN) console.log(`time_v164: своих форматов стало меньше (${own} < ${OWN}) — уменьши число OWN в тесте`);
console.log(`time_v164: ${passed} проверок пройдено`);
