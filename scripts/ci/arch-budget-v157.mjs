// ГИММИ 157.6 (CL2-DEV-10): архитектурный бюджет. Счётчики могут только уменьшаться.
//   node scripts/ci/arch-budget-v157.mjs          — проверка против scripts/ci/arch-budget-v157.json (ошибка, если что-то выросло)
//   node scripts/ci/arch-budget-v157.mjs --write  — записать текущие значения (после осознанного уменьшения)
// Считаются только исходные файлы в корне (собранные bundle-*.js и сторонние библиотеки не считаются).
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = f => readFileSync(ROOT + f, 'utf8');
const VENDOR = /^(bundle-|supabase-js|qrcode-generator|model-keys-v138|sw\.js$|sw\.src\.js$|config\.js$)/;
const js = readdirSync(ROOT).filter(f => f.endsWith('.js') && !VENDOR.test(f)).sort();
const css = readdirSync(ROOT).filter(f => f.endsWith('.css') && !f.startsWith('bundle-')).sort();
const index = read('index.src.html');
const inline = (index.match(/<script>([\s\S]*?)<\/script>/g) || []).join('\n');
const sources = [...js.map(f => [f, read(f)]), ['index.src.html#inline', inline]];
const strip = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');

// ГИММИ 158 (AUDIT-129): «глобальная функция» — только объявленная с начала строки (верхний уровень классического скрипта).
// Раньше считались и локальные rub/pick/load внутри замыканий — 484 «обёртки» вместо ≈266 настоящих.
const declared = new Set();
for (const [, text] of sources) for (const m of strip(text).matchAll(/(?:^|\n)(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) declared.add(m[1]);
let wrappers = 0; const perFn = new Map();
for (const [, text] of sources) for (const m of strip(text).matchAll(/(?:^|[\s;{}(,])([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g)) {
  if (!declared.has(m[1])) continue;
  wrappers++; perFn.set(m[1], (perFn.get(m[1]) || 0) + 1);
}
const count = (re, list = sources) => list.reduce((n, [, t]) => n + (strip(t).match(re) || []).length, 0);
const lazyList = (read('data-v138.js').match(/\[('[^\]]*\.js'[^\]]*)\]/) || ['', ''])[1];
const build = read('build.mjs') + (existsSync(ROOT + 'build-seo.mjs') ? read('build-seo.mjs') : '') + (existsSync(ROOT + 'build-docs.mjs') ? read('build-docs.mjs') : '');
const referenced = f => index.includes('./' + f) || build.includes("'" + f + "'") || lazyList.includes("'" + f + "'") || readdirSync(ROOT).some(h => h.endsWith('.html') && h !== 'index.html' && read(h).includes(f))
  || sources.some(([name, t]) => name !== f && t.includes("'" + f + "'"));
const orphans = js.filter(f => !referenced(f));
// ГИММИ 158 (AUDIT-129): стили, которые нигде не подключены (ни в index.src.html, ни в build.mjs, ни из скриптов и страниц).
const orphanCss = css.filter(f => !referenced(f) && !build.includes(f));

const now = {
  globalWrappers: wrappers,
  showRequestLayers: perFn.get('showRequest') || 0,
  // ГИММИ 159 (AUDIT-023): ключевые функции расширяются только через хуки (request:shown, refresh:done, offer:open/opened,
  // navigate:before/after, catalog:before/after; DEV-003: notice:buttons, offer:card, profile:drawn) — любое присваивание им (в том числе window.X = … и X = wrapped) считается.
  coreOverrides: count(/(?:^|[^.\w$])(?:window\.|root\.)?(?:showRequest|refreshAll|openOffer|navigate|renderCatalog|openAuth|authSubmit|notificationActionMarkup|compactOfferCardV34|renderProfile)\s*=(?!=)/g) - 2, // −2: сам модуль входа auth-v164.js
  observersOnDocument: count(/\.observe\(\s*document(?:\.documentElement|\.body)?\s*,\s*\{[^}]*subtree\s*:\s*true/g),
  setIntervals: count(/\bsetInterval\s*\(/g),
  emptyCatches: count(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g),
  // 164.3.84 (п. 135): встроенных обработчиков нет, политика содержимого их не выполнит. attrCalls — вызовы data-on-…="функция()"
  // (handlers-v164.js), перенесённые из onclick: новых не добавляем, новый код — data-action.
  inlineHandlers: (index.match(/\son[a-z]+="/g) || []).length + count(/[\s`'"]on(?:click|input|change|submit|toggle|error|load|focus|blur|keydown|keyup)=\\?["']/g),
  attrCalls: count(/data-on-(?:click|input|change|submit|toggle|error)=\\?["'`]/g) + (index.match(/data-on-[a-z]+="/g) || []).length,
  // ГИММИ 164.2 (аудит, п. 130): значение из данных не подставляется в строку кода обработчика — только через data-атрибут.
  escInHandlers: (index.match(/\sdata-on-[a-z]+="[^"]{0,200}'\$\{esc\(/g) || []).length + count(/\sdata-on-[a-z]+=\\?"[^"]{0,200}'\$\{esc\(/g),
  important: css.reduce((n, f) => n + (read(f).match(/!important/g) || []).length, 0),
  // 164.3.67 (аудит, п. 027): файлов стилей у страницы — не больше (было 103).
  cssFiles: (index.match(/<link rel="stylesheet"[^>]*href="\.\//g) || []).length,
  orphanModules: orphans.length,
  // ГИММИ 158 (AUDIT-129): новые счётчики — тоже только вниз.
  globalFunctions: declared.size,
  orphanCss: orphanCss.length,
  emptyPromiseCatch: count(/\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:\{\s*\}|null|undefined|0|void 0)\s*\)/g),
  consoleWarn: count(/\bconsole\.(?:warn|error)\s*\(/g),
  nativeDialogs: count(/(?:^|[^.\w])(?:window\.)?(?:confirm|prompt|alert)\s*\(/g),
  fastIntervals: sources.reduce((n, [, t]) => n + [...strip(t).matchAll(/\bsetInterval\s*\([\s\S]{0,400}?,\s*(\d+)\s*\)/g)].filter(m => +m[1] < 10000).length, 0),
  // CL2-DES-05: эмодзи в шаблонах интерфейса (кроме словаря значков ui-icons.js и данных категорий) — только уменьшаются.
  // ГИММИ 158 (AUDIT-128): свои копии помощников вместо gimmiCore.money/plural/ago/esc — только уменьшаются.
  helperCopies: sources.filter(([f]) => f !== 'core-helpers-v156.js').reduce((n, [, t]) => n + (strip(t).match(/(?:\bfunction\s+|\b(?:const|let|var)\s+)(?:rub|plural|money|ago|esc|uuid)\s*(?:\(|=\s*(?:async\s*)?(?:\(|[A-Za-z_$][\w$]*\s*=>|function\b))/g) || []).length, 0),
  // ГИММИ 159.3 (AUDIT-039, AUDIT-102): дизайн-система. Разные HEX-цвета, кегли вне шкалы и дробные, размеры шрифта в атрибутах style.
  distinctHex: new Set([...css.map(f => read(f)), index, ...js.map(f => read(f))].flatMap(t => (t.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || []).map(h => h.toLowerCase()))).size,
  fontSizeOffScale: [...css.map(f => read(f)), index, ...js.map(f => read(f))].reduce((n, t) => n + [...t.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter(m => +m[1] >= 13 && ![13, 14, 16, 18, 22, 28, 40, 56].includes(+m[1])).length, 0),
  fontSizeFractional: [...css.map(f => read(f)), index, ...js.map(f => read(f))].reduce((n, t) => n + (t.match(/font-size:\s*\d+\.\d+px/g) || []).length, 0),
  inlineFontSize: [index, ...js.map(f => read(f))].reduce((n, t) => n + (t.match(/style=\\?["'][^"']*font-size/g) || []).length, 0),
  // Аудит, п. 103: число разных функций базы с номером версии в имени, которые вызывает клиент, не растёт.
  versionedRpc: new Set([index, ...sources.map(([, t]) => t)].flatMap(t => [...t.matchAll(/\b[rR]pc\(\s*['"]([a-z0-9_]+_v\d+)['"]/g)].map(m => m[1]))).size,
  // 164.3.56 (аудит, п. 106): строки длиннее 400 знаков в исходниках (функции, записанные в одну строку). Только уменьшаются.
  longLines: sources.reduce((n, [, t]) => n + t.split('\n').filter(l => l.length > 400).length, 0),
  // 164.3.51 (аудит, п. 025): скругления — только ступени --g-radius-sm/md/lg, круг и «таблетка»; мелкие детали до 5 px допустимы.
  radiusOffScale: [...css.map(f => read(f)), index, ...js.map(f => read(f))].reduce((n, t) => n + [...t.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}!"'`]+)/g)].filter(m => (m[1].replace(/var\([^)]*\)/g, '').match(/(\d+(?:\.\d+)?)(?:px|pt)/g) || []).some(v => { const x = parseFloat(v); return x > 5 && x < 40; })).length, 0),
  // Новый аудит, п. 435: длительности движения, вписанные числом (в transition и animation стилей и в { duration: 240 } скриптов),
  // вместо токенов --motion-… . Правила движения — раздел «Движение» каталога design.html. Только уменьшаются.
  rawDurations: [...css.map(f => read(f)), index, ...js.map(f => read(f))].reduce((n, t) => n + [...t.matchAll(/(?:transition|animation)(?:-duration)?\s*:\s*([^;}"'`]+)/g)]
    .reduce((k, m) => k + (m[1].match(/(?<![\w.-])(?:\d*\.)?\d+m?s\b/g) || []).filter(x => parseFloat(x) > 0).length, 0) + (t.match(/\bduration:\s*\d{2,}/g) || []).length, 0),
  emojiInTemplates: sources.filter(([f]) => !/^(ui-icons|categories)\.js$/.test(f)).reduce((n, [, t]) => n + (strip(t).match(/\p{Extended_Pictographic}/gu) || []).length, 0)
};

const FILE = ROOT + 'scripts/ci/arch-budget-v157.json';
if (process.argv.includes('--write') || !existsSync(FILE)) {
  writeFileSync(FILE, JSON.stringify({ comment: 'Архитектурный бюджет (CL2-DEV-10): значения могут только уменьшаться. Обновлять: node scripts/ci/arch-budget-v157.mjs --write', ...now }, null, 2) + '\n');
  console.log('Записано:', JSON.stringify(now));
  process.exit(0);
}
const budget = JSON.parse(readFileSync(FILE, 'utf8'));
const problems = [], lower = [];
for (const [k, v] of Object.entries(now)) {
  if (!(k in budget)) continue;
  if (v > budget[k]) problems.push(`${k}: ${v} > ${budget[k]}`);
  else if (v < budget[k]) lower.push(`${k}: ${v} < ${budget[k]}`);
}
console.log('Архитектурный бюджет:', Object.entries(now).map(([k, v]) => `${k} ${v}/${budget[k]}`).join(', '));
if (orphans.length) console.log('Модули без подключения:', orphans.join(', '));
if (orphanCss.length) console.log('Стили без подключения:', orphanCss.join(', '));
if (lower.length) console.log('Стало лучше — уменьшите порог (--write):', lower.join('; '));
if (problems.length) {
  console.error('Бюджет превышен: ' + problems.join('; ') + '.\nНовые функции — через gimmiCore.hooks / gimmiCore.actions, ошибки — через gimmiCore.report, без новых обёрток, опросов и наблюдателей на весь документ.');
  process.exit(1);
}
