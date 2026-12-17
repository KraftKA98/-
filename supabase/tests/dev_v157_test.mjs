// ГИММИ 157.6 (CL2-DEV-02/05/06): реестр хуков, делегирование data-action, шаблон html, report.
// Запуск: node supabase/tests/dev_v157_test.mjs
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok || !detail ? '' : ' — ' + JSON.stringify(detail))); };

const listeners = {}, reported = [];
const document = { addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }, querySelector: () => null };
const window = { document, reportError: (...a) => reported.push(a) };
window.window = window;
const ctx = vm.createContext({ window, document, console, setTimeout, clearTimeout, AbortSignal, URL });
vm.runInContext(readFileSync(path.join(ROOT, 'core-helpers-v156.js'), 'utf8'), ctx);
const g = window.gimmiCore;

// Хуки
const order = [];
g.hooks.on('request:shown', c => order.push('b' + c.id), { order: 5 });
const off = g.hooks.on('request:shown', c => order.push('a' + c.id), { order: 1 });
g.hooks.on('request:shown', () => { throw new Error('сбой'); }, { module: 'test-mod' });
g.hooks.run('request:shown', { id: 1 });
check('хуки: порядок по order, ошибка одного не мешает другим', order.join() === 'a1,b1', order);
check('хуки: ошибка подписчика уходит в журнал с модулем', reported.some(r => r[1] === 'test-mod' && r[2] === 'hook:request:shown'), reported);
off(); order.length = 0; g.hooks.run('request:shown', { id: 2 });
check('хуки: отписка', order.join() === 'b2' && g.hooks.count('request:shown') === 2, order);

// data-action
let got = null;
g.actions.on('open-offer', el => { got = el.getAttribute('data-id'); });
const el = { getAttribute: n => (n === 'data-action' ? 'open-offer' : n === 'data-id' ? 'x1' : null) };
for (const fn of listeners.click || []) fn({ target: { closest: s => (s === '[data-action]' ? el : null) } });
check('data-action: один слушатель вызывает действие', got === 'x1', got);
let none = true;
for (const fn of listeners.click || []) fn({ target: { closest: () => null } });
check('data-action: клик мимо — без ошибок', none && g.actions.has('open-offer') && !g.actions.has('nope'));

// html
const name = '<b>"Тест"</b>';
const out = String(g.html`<p title="${name}">${name} ${g.html.raw('<i>ok</i>')} ${['<a>', g.html`<u>${'&'}</u>`]}</p>`);
check('html: подстановки экранируются, raw и вложенные шаблоны — как есть',
  out === '<p title="&lt;b&gt;&quot;Тест&quot;&lt;/b&gt;">&lt;b&gt;&quot;Тест&quot;&lt;/b&gt; <i>ok</i> &lt;a&gt;<u>&amp;</u></p>', out);

// report
g.report('code1', 'mod1', new Error('x'));
check('report: пишет в reportError (caught_error, модуль, код)', reported.some(r => r[0] === 'caught_error' && r[1] === 'mod1' && r[2] === 'code1'));
check('gimmiCore заморожен, version 157', Object.isFrozen(g) && g.version === 157);

console.log(`dev_v157_test: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exitCode = 1;
