// CL2-DEV: статический анализ JS-модулей ГИММИ (только чтение репозитория).
// Запуск: node scripts/audit/analyze-js.cjs  > js-report.json
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const walk = require('acorn-walk');

const ROOT = process.argv[2] || require('path').resolve(__dirname, '../..');
const OUT = __dirname;
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const src = rd('index.src.html');

// --- 1. Состав файлов
const all = fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && !/^bundle-/.test(f)).sort();
const startup = [...src.matchAll(/<script src="\.\/([\w.-]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]);
const inlinePos = src.indexOf('<script>\n');
const inlineStart = src.indexOf('\n', src.indexOf('<script>', src.indexOf('data-v151.js'))) + 1;
const inlineEnd = src.indexOf('</script><script src="./gimi-v57.js"');
const inlineCode = src.slice(inlineStart, inlineEnd);
const inlineLine0 = src.slice(0, inlineStart).split('\n').length; // line number in index.src.html of first inline line
// order: scripts before inline / after
const beforeInline = [...src.slice(0, inlineStart).matchAll(/<script src="\.\/([\w.-]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]);
const codeFiles = all.concat([]);
const textAll = all.map(f => rd(f)).join('\n') + src;
const lazy = all.filter(f => !startup.includes(f) && new RegExp(`['"\`]${f.replace(/[.-]/g, c => '\\' + c)}['"\`?]`).test(textAll));
const pages = ['docs.js'];
const buildOnly = all.filter(f => /^build/.test(f));
const service = ['sw.src.js', 'pwa.js'].filter(f => all.includes(f));
const startupSet = new Set(startup), lazySet = new Set(lazy);
const other = all.filter(f => !startupSet.has(f) && !lazySet.has(f) && !pages.includes(f) && !service.includes(f));
// orphan = нигде не упоминается по имени
const orphan = other.filter(f => {
  const base = f.replace(/\.js$/, '');
  const re = new RegExp(base.replace(/[.-]/g, c => '\\' + c) + '\\.js');
  const files = fs.readdirSync(ROOT).filter(x => /\.(js|mjs|html|json|yml)$/.test(x) && x !== f && !/^bundle-/.test(x));
  return !files.some(x => re.test(rd(x)));
});

// --- 2. Разбор
const units = []; // {name, code, kind:'startup'|'lazy'|'inline'|..., order}
let order = 0;
for (const f of startup) {
  if (f === 'frame-guard-v133.js') { units.push({ name: f, code: rd(f), kind: 'startup', order: order++ }); continue; }
  units.push({ name: f, code: rd(f), kind: 'startup', order: order++ });
  if (f === 'data-v151.js') units.push({ name: 'index.src.html<script>', code: inlineCode, kind: 'inline', order: order++, lineOffset: inlineLine0 - 1 });
}
for (const f of lazy) units.push({ name: f, code: rd(f), kind: 'lazy', order: 1000 + order++ });
for (const f of other) if (f !== 'sw.js' && f !== 'sw.src.js') units.push({ name: f, code: rd(f), kind: orphan.includes(f) ? 'orphan' : 'other', order: 2000 + order++ });
for (const f of service.concat(pages)) units.push({ name: f, code: rd(f), kind: 'service', order: 3000 + order++ });

const parseErrors = [];
const decls = {};       // name -> [{file, kind, line}]
const assigns = {};     // name -> [{file, line, wraps:bool, how}]
const metrics = {};
const rpcCalls = {};    // rpc name -> Set(files)
const dataLayer = { viaDb: 0, viaCore: 0, viaOther: 0 };
const helpers = {};     // helper-like names
const emptyCatch = { files: {}, total: 0, withComment: 0 };
const listeners = [];   // {file,line,target,event,inFunction}
const timers = [];
const observers = [];
const realtime = [];
const typeofFn = { total: 0 };
const bodyHashes = {};  // hash -> [{file,name,line}]
const idRefs = {};      // element id referenced via $('x')/getElementById -> [file:line]
const crypto = require('crypto');

function lineOf(code, pos, off = 0) { let n = 1; for (let i = 0; i < pos && i < code.length; i++) if (code.charCodeAt(i) === 10) n++; return n + off; }

for (const u of units) {
  let ast;
  const comments = [];
  try { ast = acorn.parse(u.code, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true, onComment: comments }); }
  catch (e) { parseErrors.push(u.name + ': ' + e.message); continue; }
  const off = u.lineOffset || 0;
  const L = node => node.loc.start.line + off;
  const m = metrics[u.name] = { kind: u.kind, lines: u.code.split('\n').length, bytes: Buffer.byteLength(u.code), topFn: 0, topVar: 0, topLet: 0, topConst: 0, topClass: 0, iife: 0, setInterval: 0, clearInterval: 0, setTimeout: 0, clearTimeout: 0, mo: 0, moDisconnect: 0, addEL: 0, removeEL: 0, winDocEL: 0, typeofFn: 0, emptyCatch: 0, emptyCatchNoComment: 0, rpc: 0, windowAssign: 0, globalReassign: 0, raf: 0, channel: 0, important: 0 };
  // top-level declarations
  for (const st of ast.body) {
    if (st.type === 'FunctionDeclaration') { m.topFn++; (decls[st.id.name] ||= []).push({ file: u.name, kind: 'function', line: L(st), order: u.order }); }
    else if (st.type === 'ClassDeclaration') { m.topClass++; (decls[st.id.name] ||= []).push({ file: u.name, kind: 'class', line: L(st), order: u.order }); }
    else if (st.type === 'VariableDeclaration') {
      for (const d of st.declarations) {
        const names = [];
        walk.simple({ type: 'Program', body: [{ type: 'ExpressionStatement', expression: d.id }] }, { Identifier(n) { names.push(n.name); } });
        if (d.id.type === 'Identifier') names.splice(0, names.length, d.id.name);
        for (const nm of names) { (decls[nm] ||= []).push({ file: u.name, kind: st.kind, line: L(st), order: u.order }); }
        if (st.kind === 'var') m.topVar += names.length; else if (st.kind === 'let') m.topLet += names.length; else m.topConst += names.length;
      }
    } else if (st.type === 'ExpressionStatement') {
      const e = st.expression;
      const callee = e.type === 'CallExpression' ? e.callee : (e.type === 'UnaryExpression' && e.argument.type === 'CallExpression' ? e.argument.callee : null);
      if (callee && (callee.type === 'FunctionExpression' || callee.type === 'ArrowFunctionExpression')) m.iife++;
    }
  }
  // collect local declarations in nested scopes is costly; approximate: names declared at top-level of this file or in any function scope within the file
  const localNames = new Set();
  walk.full(ast, n => {
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) localNames.add(n.id.name);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') localNames.add(n.id.name);
    if ((n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression' || n.type === 'FunctionDeclaration')) for (const p of n.params) if (p.type === 'Identifier') localNames.add(p.name);
  });
  const topNames = new Set(ast.body.flatMap(st => st.type === 'FunctionDeclaration' || st.type === 'ClassDeclaration' ? [st.id.name] : st.type === 'VariableDeclaration' ? st.declarations.filter(d => d.id.type === 'Identifier').map(d => d.id.name) : []));
  // walk with ancestors
  walk.ancestor(ast, {
    AssignmentExpression(n, anc) {
      if (n.operator !== '=') return;
      const t = n.left;
      let name = null, how = null;
      if (t.type === 'MemberExpression' && !t.computed && t.object.type === 'Identifier' && (t.object.name === 'window' || t.object.name === 'globalThis' || t.object.name === 'W' || t.object.name === 'self') && t.property.type === 'Identifier') { name = t.property.name; how = t.object.name + '.'; m.windowAssign++; }
      else if (t.type === 'Identifier' && !(localNames.has(t.name) && !topNames.has(t.name) ? true : false)) {
        // assignment to an identifier not declared in this file except at top level → global reassignment
        if (!localNames.has(t.name) || topNames.has(t.name)) { name = t.name; how = topNames.has(t.name) ? 'own-top' : 'global'; if (how === 'global') m.globalReassign++; }
      }
      if (!name) return;
      const rhs = n.right;
      const isFn = rhs.type === 'FunctionExpression' || rhs.type === 'ArrowFunctionExpression' || rhs.type === 'Identifier' || rhs.type === 'CallExpression';
      if (!isFn) return;
      if (rhs.type === 'CallExpression' && !(rhs.callee.type === 'FunctionExpression' || rhs.callee.type === 'ArrowFunctionExpression' || rhs.callee.type === 'Identifier')) return;
      // wrapper heuristic: function body references a captured "base"/"old"/"prev" or the same name
      const code = u.code.slice(rhs.start, rhs.end);
      const wraps = /\b(base|old|prev|orig|original|previous|navigateBase|inner|prior|was|before|_\w+|\w+Base\w*|\w+Old\w*|\w+Prev\w*|\w+Orig\w*)\b\s*(\.(apply|call)\s*\(|\()/.test(code) || /\.apply\(this,\s*arguments\)/.test(code);
      if (rhs.type === 'FunctionExpression' || rhs.type === 'ArrowFunctionExpression' || rhs.type === 'Identifier') (assigns[name] ||= []).push({ file: u.name, line: L(n), how, wraps, order: u.order });
    },
    CallExpression(n, anc) {
      const c = n.callee;
      const cname = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && !c.computed ? c.property.name : null);
      const obj = c.type === 'MemberExpression' ? (c.object.type === 'Identifier' ? c.object.name : c.object.type === 'MemberExpression' && !c.object.computed ? c.object.property.name : (c.object.type === 'ThisExpression' ? 'this' : '?')) : null;
      const inFn = anc.some(a => a !== n && /Function/.test(a.type));
      if (cname === 'setInterval' && (!obj || obj === 'window' || obj === 'W')) { m.setInterval++; const assigned = anc.some(a => a.type === 'VariableDeclarator' || a.type === 'AssignmentExpression' || (a.type === 'Property')); timers.push({ file: u.name, line: L(n), type: 'setInterval', assigned }); }
      if (cname === 'clearInterval') m.clearInterval++;
      if (cname === 'setTimeout' && (!obj || obj === 'window' || obj === 'W')) m.setTimeout++;
      if (cname === 'clearTimeout') m.clearTimeout++;
      if (cname === 'requestAnimationFrame') m.raf++;
      if (cname === 'disconnect') m.moDisconnect++;
      if (cname === 'addEventListener') {
        m.addEL++;
        const ev = n.arguments[0] && n.arguments[0].type === 'Literal' ? n.arguments[0].value : '?';
        const target = obj;
        const isWD = ['window', 'document', 'W', 'D', 'self', 'globalThis', 'body', 'documentElement'].includes(target);
        if (isWD) m.winDocEL++;
        const opts = n.arguments[2];
        const once = opts && u.code.slice(opts.start, opts.end).includes('once');
        listeners.push({ file: u.name, line: L(n), target, event: ev, inFunction: inFn, once: !!once });
      }
      if (cname === 'removeEventListener') m.removeEL++;
      if (cname === 'rpc' && n.arguments[0]) {
        m.rpc++;
        const a0 = n.arguments[0];
        let nm = a0.type === 'Literal' ? a0.value : (a0.type === 'TemplateLiteral' && a0.expressions.length === 0 ? a0.quasis[0].value.cooked : '(dynamic)');
        (rpcCalls[nm] ||= new Set()).add(u.name);
        if (obj === 'db' || obj === 'client' || obj === 'supabase' || obj === 'sb') dataLayer.viaDb++; else if (obj === 'gimmiCore' || obj === 'core') dataLayer.viaCore++; else dataLayer.viaOther++;
      }
      if (cname === 'channel') { m.channel++; realtime.push({ file: u.name, line: L(n), arg: n.arguments[0] ? u.code.slice(n.arguments[0].start, n.arguments[0].end).slice(0, 60) : '' }); }
      if ((cname === 'getElementById' || (cname === '$' && c.type === 'Identifier')) && n.arguments[0] && n.arguments[0].type === 'Literal' && typeof n.arguments[0].value === 'string') (idRefs[n.arguments[0].value] ||= []).push(u.name + ':' + L(n));
    },
    NewExpression(n) {
      if (n.callee.type === 'Identifier' && n.callee.name === 'MutationObserver') { m.mo++; observers.push({ file: u.name, line: L(n) }); }
    },
    UnaryExpression(n) {
      if (n.operator === 'typeof') m.typeofFn++;
    },
    CatchClause(n) {
      if (n.body.body.length === 0) {
        m.emptyCatch++;
        const inner = u.code.slice(n.body.start + 1, n.body.end - 1).trim();
        if (!inner) m.emptyCatchNoComment++;
      }
    },
    FunctionDeclaration(n) {
      const body = u.code.slice(n.body.start, n.body.end).replace(/\s+/g, '');
      if (body.length > 40) { const h = crypto.createHash('md5').update(body).digest('hex'); (bodyHashes[h] ||= []).push({ file: u.name, name: n.id.name, line: L(n), len: body.length }); }
    }
  });
  // helper-like function names (any scope)
  walk.full(ast, n => {
    let nm = null;
    if (n.type === 'FunctionDeclaration' && n.id) nm = n.id.name;
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && /Function/.test(n.init.type)) nm = n.id.name;
    if (!nm) return;
    const k = nm.replace(/V\d+\w*$/, '').replace(/_?v\d+$/i, '');
    if (/^(esc|escape|escapeHtml|escHtml|html|h|safe|attr|escAttr|money|fmt|fmtMoney|formatMoney|price|rub|rubles|formatPrice|debounce|throttle|\$|\$\$|qs|qsa|el|byId|toast|say|notify|rpc|call|lazy|load|loadScript|ago|timeAgo|plural|pl|fmtDate|date|day|when|uuid|uid|sleep|wait|clamp)$/.test(k))
      (helpers[k] ||= []).push(u.name + ':' + L(n));
  });
}

// --- 3. Сводки
const sum = k => Object.values(metrics).reduce((s, m) => s + (m[k] || 0), 0);
const sumKind = (k, kinds) => Object.values(metrics).filter(m => kinds.includes(m.kind)).reduce((s, m) => s + (m[k] || 0), 0);
const appKinds = ['startup', 'inline', 'lazy'];
const multiDecl = Object.entries(decls).filter(([n, a]) => new Set(a.map(x => x.file)).size > 1).map(([n, a]) => ({ name: n, files: a.map(x => `${x.file}:${x.line}(${x.kind})`) }));
// override chains: function name that is declared once and reassigned/wrapped in other files
const chains = Object.entries(assigns).map(([n, a]) => {
  const d = (decls[n] || []);
  const files = new Set(a.map(x => x.file));
  return { name: n, declaredIn: d.map(x => `${x.file}:${x.line}`), overrides: a.length, files: files.size, wraps: a.filter(x => x.wraps).length, list: a.sort((x, y) => x.order - y.order).map(x => `${x.file}:${x.line}${x.wraps ? '(wrap)' : ''}${x.how === 'global' ? '' : '[' + x.how + ']'}`) };
}).filter(c => c.files >= 2 || c.overrides >= 3).sort((a, b) => b.files - a.files);
const rpcMulti = Object.entries(rpcCalls).map(([n, s]) => ({ name: n, files: [...s] })).filter(x => x.files.length >= 2).sort((a, b) => b.files.length - a.files.length);
const dupBodies = Object.values(bodyHashes).filter(a => new Set(a.map(x => x.file)).size > 1).map(a => a.map(x => `${x.file}:${x.line} ${x.name}`));
const helperDup = Object.fromEntries(Object.entries(helpers).map(([k, v]) => [k, { count: v.length, files: new Set(v.map(x => x.split(':')[0])).size, sample: v.slice(0, 12) }]).sort((a, b) => b[1].count - a[1].count));

const intervalNoClear = Object.entries(metrics).filter(([f, m]) => appKinds.includes(m.kind) && m.setInterval > 0 && m.clearInterval === 0).map(([f, m]) => `${f}(${m.setInterval})`);
const moNoDisconnect = Object.entries(metrics).filter(([f, m]) => appKinds.includes(m.kind) && m.mo > 0 && m.moDisconnect === 0).map(([f, m]) => `${f}(${m.mo})`);
const wdInFn = listeners.filter(l => ['window', 'document', 'W', 'D'].includes(l.target) && l.inFunction && !l.once);

const report = {
  files: { totalRootJs: all.length, startup: startup.length, startupList: startup, lazy: lazy.length, lazyList: lazy, pages, service, buildOnly, other: other.length, otherList: other, orphan },
  inline: { bytes: Buffer.byteLength(inlineCode), lines: inlineCode.split('\n').length },
  parseErrors,
  totals: {
    app: Object.fromEntries(['lines', 'bytes', 'topFn', 'topVar', 'topLet', 'topConst', 'topClass', 'iife', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'mo', 'moDisconnect', 'addEL', 'removeEL', 'winDocEL', 'typeofFn', 'emptyCatch', 'emptyCatchNoComment', 'rpc', 'windowAssign', 'globalReassign', 'raf', 'channel'].map(k => [k, sumKind(k, appKinds)])),
    startupOnly: Object.fromEntries(['lines', 'bytes', 'topFn', 'topVar', 'topLet', 'topConst', 'setInterval', 'mo', 'addEL', 'winDocEL'].map(k => [k, sumKind(k, ['startup', 'inline'])])),
  },
  globalsDeclaredInMultipleFiles: multiDecl,
  overrideChains: chains,
  rpc: { distinct: Object.keys(rpcCalls).length, calledFrom2plus: rpcMulti.length, top: rpcMulti.slice(0, 40), dataLayer },
  dupFunctionBodies: dupBodies,
  helpers: helperDup,
  timers: { intervalNoClearFiles: intervalNoClear, intervals: timers },
  observers: { list: observers, filesWithoutDisconnect: moNoDisconnect },
  listenersWinDocInsideFunctionsNotOnce: wdInFn.length,
  listenersWinDocInFnSample: wdInFn.slice(0, 80).map(l => `${l.file}:${l.line} ${l.target}.${l.event}`),
  realtime,
  perFile: metrics,
  idRefs,
};
fs.writeFileSync(path.join(OUT, 'js-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ files: report.files.totalRootJs, startup: report.files.startup, lazy: report.files.lazy, other: report.files.other, orphan: report.files.orphan, parseErrors, totals: report.totals, chains: chains.length, multiDecl: multiDecl.length, rpc: report.rpc.distinct, rpcMulti: rpcMulti.length, dataLayer, dupBodies: dupBodies.length, intervalNoClear: intervalNoClear.length, moNoDisconnect: moNoDisconnect.length, wdInFn: wdInFn.length }, null, 1));
