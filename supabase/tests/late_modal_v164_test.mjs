// Новый аудит, п. 533: сторож «опоздавшего окна».
// Окно, которое показывается после ответа сервера (modal() после await в той же функции), обязано перед показом проверить,
// что человек всё ещё там же: иначе ответ, пришедший через пару секунд, закрывал форму, которую человек уже открыл и заполнял.
// Проверка одна на весь сайт — gimmiCore.same() (core-helpers-v156.js). Сторож разбирает исходники и требует её между
// последним await и вызовом modal(); в ветке catch — внутри самой ветки. Старые места со своей проверкой (их список закрыт)
// считаются, и их число может только уменьшаться.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(ROOT + '/');
const acorn = require('acorn');
/* Свои проверки в старых местах: сколько их осталось. Новое окно — только через gimmiCore.same(). */
const OWN_MAX = 12;
const SKIP = /^(bundle-|account-v164|supabase-js|qrcode-generator|model-keys-v138|sw\.js$|sw\.src\.js$|config\.js$)/;
const sources = readdirSync(ROOT).filter(f => f.endsWith('.js') && !SKIP.test(f)).sort().map(f => [f, readFileSync(path.join(ROOT, f), 'utf8'), 0]);
const index = readFileSync(path.join(ROOT, 'index.src.html'), 'utf8');
for (const m of index.matchAll(/<script>([\s\S]*?)<\/script>/g)) sources.push(['index.src.html', m[1], index.slice(0, m.index).split('\n').length - 1]);

const found = [];
for (const [file, text, lineBase] of sources) {
  let ast;
  try { ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }); }
  catch (error) { console.log('FAIL разбор ' + file + ': ' + error.message); process.exit(1); }
  const walkFn = (fn, name) => {
    /* События тела функции в порядке текста (вложенные функции разбираются отдельно): await, начало ветки catch, вызов modal(). */
    const events = [];
    const visit = (node, top) => {
      if (!node || typeof node.type !== 'string') return;
      if (!top && /Function/.test(node.type)) { walkFn(node, node.id?.name || name + ' → функция'); return; }
      if (node.type === 'AwaitExpression') { visit(node.argument); events.push({ t: 'await', pos: node.end }); return; }
      if (node.type === 'ForOfStatement' && node.await) events.push({ t: 'await', pos: node.start });
      if (node.type === 'CatchClause') events.push({ t: 'catch', pos: node.body.start });
      if (node.type === 'CallExpression') {
        const c = node.callee;
        if ((c.type === 'Identifier' && c.name === 'modal') || (c.type === 'MemberExpression' && !c.computed && c.property.name === 'modal' && c.object.type === 'Identifier' && /^(W|window|root|G)$/.test(c.object.name)))
          events.push({ t: 'modal', pos: node.start, line: node.loc.start.line });
      }
      for (const key of Object.keys(node)) {
        if (key === 'loc' || key === 'start' || key === 'end') continue;
        const value = node[key];
        if (Array.isArray(value)) value.forEach(x => visit(x)); else if (value && typeof value.type === 'string') visit(value);
      }
    };
    visit(fn.body ?? fn, true);
    events.sort((a, b) => a.pos - b.pos);
    let waited = false, from = 0;
    for (const e of events) {
      if (e.t === 'await') { waited = true; from = e.pos; }
      else if (e.t === 'catch') { if (waited) from = e.pos; }
      else if (waited) found.push({ file, line: e.line + lineBase, fn: name, between: text.slice(from, e.pos), whole: text.slice(fn.start, e.pos) });
    }
  };
  const named = (node, name) => {
    if (!node || typeof node.type !== 'string') return;
    if (/Function/.test(node.type)) { walkFn(node, node.id?.name || name || '(без имени)'); return; }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue;
      const value = node[key];
      const next = node.type === 'VariableDeclarator' && key === 'init' ? node.id.name : node.type === 'Property' && key === 'value' ? (node.key.name || node.key.value)
        : node.type === 'AssignmentExpression' && key === 'right' ? text.slice(node.left.start, node.left.end) : node.type === 'MethodDefinition' && key === 'value' ? node.key.name : name;
      if (Array.isArray(value)) value.forEach(x => named(x, next)); else if (value && typeof value.type === 'string') named(value, next);
    }
  };
  named(ast, '');
}

/* Общая проверка: вызов same() или same(1) в этом промежутке, а сама same получена от gimmiCore.same( в этой же функции. */
const shared = o => /\bsame\((1)?\)/.test(o.between) && /=\s*gimmiCore\.same\(/.test(o.whole);
/* Своя проверка старых мест: экран, окно, узел на странице, счётчик запроса. */
const own = o => /viewCurrentV50|firstElementChild|\.isConnected|classList\.contains\('show'\)|overlayOpen\(\)|valid\(\)|current\(\)/.test(o.between);
/* Исключение (закрытый список): вход по ссылке из письма. Страница только что открыта этой ссылкой, вопрос «в какой аккаунт
   войти» задать нужно обязательно — «человек ушёл на другой экран» здесь означало бы молча потерянную ссылку. */
const MUST = o => o.file === 'security-v164.js' && o.fn === 'landing';
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 1500))); if (!ok) failed++; };
const place = o => `${o.file}:${o.line} ${o.fn}`;
const viaShared = found.filter(shared), viaOwn = found.filter(o => !shared(o) && own(o)), bare = found.filter(o => !shared(o) && !own(o) && !MUST(o));
check('разбор нашёл окна после ответа сервера', found.length >= 30, found.length);
check('окон после ответа сервера без проверки нет', bare.length === 0, bare.map(place).join('; '));
check('через общую проверку gimmiCore.same() идёт не меньше 19 мест', viaShared.length >= 19, viaShared.length);
check('исключение одно: окно входа по ссылке из письма', found.filter(o => !shared(o) && !own(o) && MUST(o)).length <= 1, null);
check(`своих проверок в старых местах не больше ${OWN_MAX}`, viaOwn.length <= OWN_MAX, viaOwn.map(place).join('; '));
/* Новый аудит, п. 715: то же правило для переходов. После «await refreshAll()» (от секунды до десяти) открывать карточку,
   сделку, чат или раздел можно только через same(): за это время человек мог начать другое дело. */
const jumps = sources.flatMap(([file, text]) => [...text.matchAll(/await (?:refreshAll\(\)|fresh);(.{0,700})/gs)].flatMap(m => {
  const next = m[1].split(/\n(?: ?\}|async function |function )/)[0], jump = next.search(/(?<![\w.'"])(?:showRequest|showDeal|openChat|openDealFlow|navigate|open)\(/);
  return jump >= 0 && !/\b(?:same|here)\(\)/.test(next.slice(0, jump)) && !/dataset\.deal === id|finally/.test(next.slice(0, jump)) ? [`${file}: ${next.slice(jump, jump + 40).split('\n')[0]}`] : [];
}));
check('после обновления данных переход только через same()', jumps.length === 0, jumps.join('; '));
check('публикация и отправка предложения обновления не ждут', sources.filter(([f]) => ['request-editor.js', 'form-photos-v164.js'].includes(f)).every(([, t]) => /void refreshAll\(\)/.test(t) && !/await refreshAll\(\)/.test(t)), null);
/* Новый аудит, п. 719: окно с полем ввода не закрывается раньше ответа сервера — send (отправляет само окно) или min (короткий текст
   не стирается, дальше ещё шаг). Исключение: «Как тебя называть?» (name-ask-v164.js) — там свой повтор с тем же текстом. */
const asks = sources.filter(([f]) => !['name-ask-v164.js', 'core-helpers-v156.js'].includes(f)).flatMap(([file, text]) => [...text.matchAll(/gimmiCore\.ask\(\{/g)].map(m => {
  let depth = 0, i = m.index + m[0].length - 1;
  const from = i; do { depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0; i++; } while (depth && i < text.length);
  return { file, line: text.slice(0, m.index).split('\n').length, body: text.slice(from, i) };
})).filter(x => !/input: ?false|readonly: ?true/.test(x.body));
check('окно с полем ввода ждёт ответа сервера', asks.length >= 6 && asks.every(x => /\bsend\b|\bmin:/.test(x.body)), asks.filter(x => !/\bsend\b|\bmin:/.test(x.body)).map(x => x.file + ':' + x.line).join('; ') || asks.length);
const core = readFileSync(path.join(ROOT, 'core-helpers-v156.js'), 'utf8');
check('общая проверка сверяет аккаунт, поколение экрана и открытое окно', /const same = title =>/.test(core) && /trackPlace\(\) === generation && accountCurrentV29\(stamp\)/.test(core) && /viewCurrentV50\?\.key/.test(core) && /\.modalhead h2/.test(core) && /lastPlace !== next/.test(core) && /'view:entered', 'modal:opened', 'modal:closed', 'navigate:after'/.test(core), null);
console.log(`  окон после ответа сервера: ${found.length}; через общую проверку: ${viaShared.length}; своя проверка: ${viaOwn.length}`);
console.log(failed ? `late_modal_v164_test: ошибок ${failed}` : 'late_modal_v164_test: все проверки пройдены');
process.exit(failed ? 1 : 0);
