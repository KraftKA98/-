// ГИММИ 156 (AUD-021): общие помощники ядра. Без сети и базы.
// 1) gimmiCore.esc и gimmiCore.money дают ровно тот же вывод, что прежние esc/money главной и заменённые копии в модулях.
// 2) Деньги и «сколько времени назад» — только из ядра, копий в модулях нет.
// 3) gimmiCore.rpc: таймаут, один повтор при сетевой ошибке, без повтора при ошибке сервера, reportError без текста.
// 4) gimmiCore.lazy: один запрос на файл, номер сборки в адресе, повтор после ошибки.
// 5) gimmiCore.photoLink (новый аудит, п. 602): просьбы одного мига — один запрос, повтор — из памяти, другой аккаунт — заново.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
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
  document: { addEventListener() {}, querySelector: s => (s.includes('gimmi-build') ? { content: 'abc123' } : s.includes('gimmi-lazy') ? { content: 'ops-admin-v151.js=0123456789 demand-page-v151.js=../evil.js' } : null), createElement: () => ({ remove() { this.removed = true; } }), head },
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

// 2. 164.3.82 (п. 099): своих форматтеров денег и времени в модулях больше нет — всё из ядра.
const visible = t => t.replace(/[\u00a0\u202f]/g, ' ');
assert.equal(visible(core.money(1234.5)), '1 234,5 ₽', 'дробная сумма — с запятой');
assert.equal(visible(core.rub(1234.5)), '1 235 ₽', 'сводные суммы — целые рубли');
for (const p of [0, 999, 12000, 1500000]) assert.equal(visible(core.rub(p)), visible(core.money(p)), 'целые суммы выглядят одинаково');
const copies = readdirSync(root).filter(f => f.endsWith('.js') && !/^(bundle-|account-v164|core-helpers-v156)/.test(f))
  .filter(f => /(?:\bfunction\s+|\b(?:const|let|var)\s+)(?:rub|plural|money|ago|esc|uuid)\s*(?:\(|=\s*(?:async\s*)?(?:\(|[A-Za-z_$][\w$]*\s*=>|function\b))/.test(read(f)));
assert.deepEqual(copies, [], 'своя копия помощника: ' + copies.join(', '));
const now = new Date(2026, 11, 23, 14, 30), back = min => new Date(now - min * 60000);
for (const [min, plain, clock] of [
  [0, 'только что', 'только что'], [5, '5 мин назад', '5 мин назад'], [90, '1 ч назад', '1 ч назад'], [7 * 60, '7 ч назад', 'сегодня, 07:30'],
  [23 * 60 + 50, '23 ч назад', 'вчера, 14:40'], [24 * 60, '1 день назад', 'вчера, 14:30'], [5 * 1440, '5 дней назад', '18 декабря, 14:30']
]) {
  assert.equal(core.ago(back(min).toISOString(), { now }), plain, 'время карточки: ' + min + ' мин');
  assert.equal(core.ago(back(min), { now, clock: true }), clock, 'время уведомления: ' + min + ' мин');
}
assert.equal(core.ago(back(40 * 1440), { now }), '13.11.2026');
assert.equal(core.ago(new Date(2025, 10, 2, 9, 5), { now, clock: true }).replace(' г.', ''), '2 ноября 2025, 09:05');
assert.equal(core.ago('не дата', { now }), '');

// Новый аудит, п. 721: обрыв связи и тайм-аут в разных браузерах — по-русски и без имени ошибки, в том числе внутри фразы.
for (const text of ['TypeError: Failed to fetch', 'TypeError: Failed to fetch (x.supabase.co)', 'TypeError: NetworkError when attempting to fetch resource.', 'TypeError: Load failed', 'AuthRetryableFetchError: Failed to fetch', 'FetchError: Network request failed'])
  assert.equal(core.humanText(text), 'Нет связи с сервером — проверь интернет', text);
assert.equal(core.humanText('TimeoutError: Сервер не ответил'), 'Сервер не ответил');
assert.equal(core.humanText('Не удалось скрыть: TypeError: Failed to fetch'), 'Не удалось скрыть: Нет связи с сервером — проверь интернет');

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

// 5. Ссылки на закрытые фото: пять фото, четыре перерисовки — один запрос за ссылками, адреса не меняются.
{
  const asked = [];
  let turn = 0;
  ctx.user = { id: 'buyer' };
  ctx.db = { storage: { from: bucket => ({ createSignedUrls: async (paths, seconds) => {
    asked.push([bucket, paths.length, seconds, ctx.user.id]);
    turn += 1; // настоящий сервер каждый раз даёт новый адрес
    return { error: null, data: paths.map(path => (path === 'нет.jpg' ? { path, signedUrl: null, error: 'not found' } : { path, signedUrl: `https://x/${path}?t=${turn}`, error: null })) };
  } }) } };
  const files = ['a', 'b', 'c', 'd', 'e'], draw = () => Promise.all(files.map(f => core.photoLink('offers', f)));
  const first = await draw();
  for (let i = 0; i < 3; i++) assert.deepEqual([...await draw()], [...first], 'перерисовка получает те же адреса');
  assert.deepEqual(asked, [['offers', 5, 3600, 'buyer']], 'один запрос вместо двадцати');
  await Promise.all([core.photoLink('offers', 'f'), core.photoLink('avatars', 'a')]);
  assert.deepEqual(asked.slice(1).map(x => x.slice(0, 2)), [['offers', 1], ['avatars', 1]], 'разные хранилища — разными запросами, известные ссылки не запрашиваются');
  await assert.rejects(core.photoLink('offers', 'нет.jpg'), /недоступно/, 'нет доступа — честный отказ');
  await assert.rejects(core.photoLink('offers', 'нет.jpg'));
  assert.equal(asked.length, 5, 'неудача не запоминается: следующий показ спрашивает снова');
  ctx.user = { id: 'other' };
  const mine = await core.photoLink('offers', 'a');
  assert.notEqual(mine, first[0], 'другой аккаунт не получает чужую ссылку');
  assert.equal(asked.at(-1)[3], 'other');
}
// 6. Старый ответ не может открыть окно после ухода и возвращения в то же место.
{
  let open = false, title = '', account = 'buyer', notices = [];
  ctx.mode = 'home'; ctx.viewCurrentV50 = { key: 'page:home' };
  const oldQuery = ctx.document.querySelector;
  ctx.document.querySelector = selector => selector === '#modal .modalhead h2' ? { textContent: title } : oldQuery(selector);
  ctx.document.getElementById = id => id === 'overlay' ? { classList: { contains: () => open } } : null;
  ctx.accountStampV29 = () => account; ctx.accountCurrentV29 = stamp => stamp === account;
  ctx.toast = text => notices.push(text);
  ctx.modal = html => { title = html.title; open = true; core.hooks.run('modal:opened', {}); };
  ctx.closeModal = () => { open = false; core.hooks.run('modal:closed', {}); };
  const go = key => { ctx.mode = key; ctx.viewCurrentV50 = { key: 'page:' + key }; core.hooks.run('view:entered', { key: ctx.viewCurrentV50.key }); core.hooks.run('navigate:after', {}); };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (const ms of [0, 300, 1000, 3000]) {
    const pending = core.same(), waits = pause(ms).then(() => pending());
    go('catalog'); assert.equal(pending(), false, 'между переходами: ' + ms);
    go('home'); assert.equal(await waits, false, 'после возврата: ' + ms);
    assert.equal(core.same()(), true, 'новый запрос в том же месте: ' + ms);
  }
  const redraw = core.same(); go('home'); assert(redraw(), 'перерисовка текущего экрана не мешает');
  const placeholder = core.same('Статус'); assert(open);
  ctx.modal({ title: 'Статус' }); assert(placeholder(), 'перерисовка того же окна не мешает');
  ctx.closeModal(); ctx.modal({ title: 'Статус' });
  assert.equal(placeholder(1), false, 'старый отказ не закрывает вновь открытое окно'); assert(open);
  const late = core.same('Статус'); ctx.closeModal(); ctx.modal({ title: 'Статус' });
  await pause(750); assert.deepEqual(notices, [], 'старая подсказка о загрузке не всплывает'); assert(!late());
  const oldAccount = core.same(); account = 'seller'; assert(!oldAccount(), 'смена аккаунта');
  ctx.closeModal();
  const owned = core.same('Статус'); assert(owned(1)); assert(!open, 'собственная заготовка закрывается');
}
console.log('core_helpers_v156: все проверки пройдены');
