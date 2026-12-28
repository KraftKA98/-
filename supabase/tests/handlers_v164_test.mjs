// ГИММИ 164.3.84 (аудит, п. 135): обработчики в разметке — данные data-on-…, а не встроенный код.
// 1) Разбор: вызовы, аргументы, стрелки, условие; запрещённое (встроенные функции браузера, чужие свойства) не выполняется.
// 2) Каждый обработчик в исходниках разбирается, а функция, которую он называет, в сайте есть.
// 3) У главной страницы политика без 'unsafe-inline', отпечатки совпадают со встроенными скриптами.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { collect, problems, handlers, stamp } from '../../scripts/handler-calls-v164.mjs';

const ROOT = new URL('../../', import.meta.url).pathname, read = f => readFileSync(ROOT + f, 'utf8');
const heard = {}, TESTED = ['rec', 'box.open', 'later', 'keep', 'show'];
const w = { addEventListener: (type, fn) => { heard[type] = fn; }, document: { addEventListener() {}, querySelector: () => ({ content: TESTED.map(stamp).join('') }) }, calls: [] };
w.window = w;
w.show = (...a) => { w.calls.push(a); return a[0]; };
w.box = { open: x => { w.calls.push(['box', x]); } };
const ctx = vm.createContext(w);
vm.runInContext('function rec(...a){calls.push(a);return a[0]} window.rec=rec; class HTMLElement{}', ctx);
vm.runInContext(read('handlers-v164.js'), ctx);
const { compile } = w.gimmiHandlers, plain = x => JSON.parse(JSON.stringify(x));
const el = { dataset: { id: 'из данных' }, value: 'в', checked: true, form: { id: 'форма' }, ownerDocument: {}, innerHTML: '' };
const run = (code, event = { target: el }) => { w.calls.length = 0; const r = compile(code)({ el, event }); return { r, calls: plain(w.calls) }; };

assert.deepEqual(run("rec('а\\'б', -5, 1.5, true, null, {id:'x',n:2}, [1,'2'])").calls, [["а'б", -5, 1.5, true, null, { id: 'x', n: 2 }, [1, '2']]]);
assert.deepEqual(run("rec(this.dataset.id,this.value,this.checked,this.form.id);box.open('да')").calls, [['из данных', 'в', true, 'форма'], ['box', 'да']]);
assert.deepEqual(run("if(event.target===this)rec('сам')").calls, [['сам']]);
assert.deepEqual(run("if(event.target===this)rec('сам')", { target: {} }).calls, []);
assert.equal(run('return rec(false)').r, false);
{ // стрелка выполняется, только когда её вызовут
  w.keep = null; vm.runInContext('window.later=function later(f){keep=f}', ctx);
  assert.deepEqual(run("later(f=>({a:f.get('x'),on:f.get('y')==='on',n:Number(f.get('z'))}))").calls, []);
  assert.deepEqual(plain(w.keep({ get: k => ({ x: 'икс', y: 'on', z: '7' })[k] })), { a: 'икс', on: true, n: 7 });
  run("later(()=>{rec('раз');rec('два')})"); assert.equal(w.calls.length, 0); w.keep(); assert.deepEqual(plain(w.calls), [['раз'], ['два']]);
}
for (const bad of ["eval('1')", "Function('1')", "setTimeout('1')", "document.write('x')", "this.ownerDocument.defaultView", 'this.innerHTML', "rec.constructor('x')", "this.dataset.constructor.constructor('x')()", "нет('x')", "missing('x')"]) {
  w.calls.length = 0;
  assert.throws(() => compile(bad)({ el, event: {} }), undefined, 'выполнилось запрещённое: ' + bad);
}
for (const bad of ["a='1'", 'rec(1', "rec('x')rec('y') +", 'x=>', "rec(`x`)", "typeof a==='b'", 'new Date()', 'rec(1)//']) assert.throws(() => compile(bad), e => e.name === 'SyntaxError', 'разобрано лишнее: ' + bad);

/* 2. исходники */
const files = [...readdirSync(ROOT).filter(f => f.endsWith('.js') && !f.startsWith('bundle-')), 'index.src.html'];
const texts = Object.fromEntries(files.map(f => [f, read(f)])), all = Object.values(texts).join('\n');
const IN = '\u0001', OUT = '\u0002';
const bad = [], names = new Set(); let count = 0;
for (const f of files) for (const h of handlers(texts[f])) {
  if (f === 'handlers-v164.js') continue;
  count++;
  const whole = new RegExp(`^${IN}[^${OUT}]*${OUT}$`).test(h.code) || /^'\+/.test(h.code); // строка целиком из переменной
  const sample = h.code.replace(/\\'/g, "'").replace(/'\+[\w.]+\+'/g, 'x').replace(new RegExp(`'[^'${IN}]*(?:${IN}[^${OUT}]*${OUT}[^'${IN}]*)+'`, 'g'), "'x'").replace(new RegExp(`${IN}[^${OUT}]*${OUT}(?=\\()`, 'g'), 'show').replace(new RegExp(`${IN}[^${OUT}]*${OUT}`, 'g'), '1');
  if (whole) { // строка приходит из переменной: проверяются все константы выражения
    for (const m of h.code.matchAll(/(["'`])([A-Za-z_$][\w$.]*(?:\(|\+\+|=[^=]).*?)\1/g)) try { compile(m[2].replace(/'[^']*\$\{[^}]*\}'/g, "'x'")); } catch (e) { bad.push(`${f}:${h.line} ${e.message}`); }
    continue;
  }
  try { compile(sample); } catch (e) { bad.push(`${f}:${h.line} ${e.message}`); continue; }
  for (const m of sample.replace(/'[^']*'/g, "''").matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)(?:\.[\w$]+)?\(/g)) if (!['if', 'this', 'f', 'event', 'Number', 'show'].includes(m[1])) names.add(m[1]);
}
for (const n of names) { const r = n.replace(/\$/g, '\\$'); if (!new RegExp(`(?:^|\\n)\\s*(?:async\\s+)?function\\s+${r}\\s*\\(|(?:window|W|root)\\.${r}\\s*=|(?:^|\\n)\\s*const ${r}\\s*=\\s*id`).test(all)) bad.push('функции нет в сайте: ' + n); }
/* Новый аудит, п. 713: список разрешённых функций. Полный (каждое имя из разметки в нём), без лишнего; строки событий без нажатия известны. */
const list = collect(ROOT);
assert.deepEqual(problems(ROOT, list), []);
for (const n of names) assert.ok(n === 'rec' || list.names.some(x => x === n || x.startsWith(n + '.')), 'в списке для разметки нет ' + n);
assert.ok(list.names.length > 300 && list.names.length < 420, 'имён в списке: ' + list.names.length);
assert.ok(!list.names.some(n => /^gimmiCore|^db\b|Rpc/.test(n)), 'в списке — прямой вызов сервера');
assert.equal(read('index.html').match(/name="gimmi-calls" content="([^"]+)"/)[1], list.names.map(stamp).join(''), 'страница собрана со старым списком');
assert.throws(() => run("gimmiCore.rpc('x')"), e => e.name === 'ReferenceError');
w.other = vm.runInContext('(function other(){calls.push("чужое")})', ctx); w.calls.length = 0;
assert.throws(() => run('other()'), e => e.name === 'ReferenceError' && /нет в списке/.test(e.message)); assert.equal(w.calls.length, 0);
assert.ok(problems(ROOT, { auto: ["toast('x')"], loose: [{ file: 'новый.js', line: 1, code: '${x}' }] }).length === 2);
{ // событие без нажатия: своя строка выполняется, чужая — нет
  const img = code => { const x = vm.runInContext('new HTMLElement()', ctx), on = {}; Object.assign(x, { hasAttribute: () => true, getAttribute: () => code, addEventListener: (t, fn) => { on[t] = fn; }, remove() { w.calls.push('убрана'); } }); heard.error({ type: 'error', composedPath: () => [x] }); w.calls.length = 0; on.error({ type: 'error', currentTarget: x }); return plain(w.calls); };
  assert.deepEqual(img('this.remove()'), ['убрана']);
  assert.throws(() => img("rec('без нажатия')"), e => /без нажатия/.test(e.message)); assert.equal(w.calls.length, 0);
}
/* У каждой кнопки data-action есть обработчик: actions.on('имя', …), короткое имя on/act внутри модуля или список имён рядом с циклом. */
const taken = new Set();
for (const m of all.matchAll(/\b(?:actions\.on|on|act)\(\s*'([\w-]+)'/g)) taken.add(m[1]);
for (const m of all.matchAll(/for \(const [^)]*? of \[([^\n]*)\]\)[^\n]*\n\s*(?:gimmiCore\.)?actions\.on\((?:name|\w+),/g)) for (const q of m[1].matchAll(/'([\w-]+)'/g)) taken.add(q[1]);
const wanted = new Map();
for (const f of files) if (f !== 'core-helpers-v156.js') for (const m of texts[f].matchAll(/data-action(?:-change|-input|-submit|-toggle)?=\\?["']([\w-]+)\\?["']/g)) wanted.set(m[1], f);
for (const [name, f] of wanted) if (!taken.has(name)) bad.push(`${f}: у кнопки data-action="${name}" нет обработчика`);
assert.ok(wanted.size > 90, 'кнопок data-action найдено подозрительно мало: ' + wanted.size);
assert.deepEqual(bad, [], bad.join('\n'));
assert.ok(count > 550, 'обработчиков найдено подозрительно мало: ' + count);

/* 3. политика главной страницы */
const html = read('index.html'), policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1], script = policy.match(/script-src([^;]*)/)[1];
assert.ok(!/unsafe-inline|unsafe-eval(?!')|https?:|\*/.test(script.replace("'wasm-unsafe-eval'", '')), 'script-src слишком широкий:' + script);
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/ld\+json/.test(m[1])).map(m => "'sha256-" + createHash('sha256').update(m[2]).digest('base64') + "'");
assert.deepEqual([...script.matchAll(/'sha256-[^']+'/g)].map(m => m[0]).sort(), inline.sort(), 'отпечатки не совпадают со встроенными скриптами');
assert.ok(!/<[a-z][^>]*\son[a-z]+=/i.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'в разметке главной остался обработчик on…=');
console.log(`ok handlers_v164: обработчиков ${count}, функций ${names.size}, встроенных скриптов ${inline.length}`);
