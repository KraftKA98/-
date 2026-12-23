// ГИММИ 164.3.84 (аудит, п. 135): обработчики в разметке — данные data-on-…, а не встроенный код.
// 1) Разбор: вызовы, аргументы, стрелки, условие; запрещённое (встроенные функции браузера, чужие свойства) не выполняется.
// 2) Каждый обработчик в исходниках разбирается, а функция, которую он называет, в сайте есть.
// 3) У главной страницы политика без 'unsafe-inline', отпечатки совпадают со встроенными скриптами.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = new URL('../../', import.meta.url).pathname, read = f => readFileSync(ROOT + f, 'utf8');
const w = { addEventListener() {}, document: { addEventListener() {} }, calls: [] };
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
function* handlers(src) {
  for (const m of src.matchAll(/data-on-(click|submit|change|input|toggle|error)=(\\?["'])/g)) {
    const end = m[2].slice(-1), escaped = m[2].length === 2; let code = '';
    for (let i = m.index + m[0].length; i < src.length; i++) {
      if (src.startsWith('${', i)) { let d = 1, j = i + 2; for (; d && j < src.length; j++) d += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0; code += IN + src.slice(i + 2, j - 1) + OUT; i = j - 1; continue; }
      if (src[i] === end || (escaped && src[i] === '\\' && src[i + 1] === end)) break;
      code += src[i];
    }
    yield { code, line: src.slice(0, m.index).split('\n').length };
  }
}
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
/* У каждой кнопки data-action есть обработчик: actions.on('имя', …), короткое имя on/act внутри модуля или список имён рядом с циклом. */
const taken = new Set();
for (const m of all.matchAll(/\b(?:actions\.on|on|act)\(\s*'([\w-]+)'/g)) taken.add(m[1]);
for (const m of all.matchAll(/for \(const [^)]*? of \[([^\n]*)\]\)[^\n]*\n\s*(?:gimmiCore\.)?actions\.on\((?:name|\w+),/g)) for (const q of m[1].matchAll(/'([\w-]+)'/g)) taken.add(q[1]);
const wanted = new Map();
for (const f of files) if (f !== 'core-helpers-v156.js') for (const m of texts[f].matchAll(/data-action(?:-change|-input|-submit|-toggle)?=\\?["']([\w-]+)\\?["']/g)) wanted.set(m[1], f);
for (const [name, f] of wanted) if (!taken.has(name)) bad.push(`${f}: у кнопки data-action="${name}" нет обработчика`);
assert.ok(wanted.size > 90, 'кнопок data-action найдено подозрительно мало: ' + wanted.size);
assert.deepEqual(bad, [], bad.join('\n'));
assert.ok(count > 600, 'обработчиков найдено подозрительно мало: ' + count);

/* 3. политика главной страницы */
const html = read('index.html'), policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1], script = policy.match(/script-src([^;]*)/)[1];
assert.ok(!/unsafe-inline|unsafe-eval(?!')|https?:|\*/.test(script.replace("'wasm-unsafe-eval'", '')), 'script-src слишком широкий:' + script);
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/ld\+json/.test(m[1])).map(m => "'sha256-" + createHash('sha256').update(m[2]).digest('base64') + "'");
assert.deepEqual([...script.matchAll(/'sha256-[^']+'/g)].map(m => m[0]).sort(), inline.sort(), 'отпечатки не совпадают со встроенными скриптами');
assert.ok(!/<[a-z][^>]*\son[a-z]+=/i.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'в разметке главной остался обработчик on…=');
console.log(`ok handlers_v164: обработчиков ${count}, функций ${names.size}, встроенных скриптов ${inline.length}`);
