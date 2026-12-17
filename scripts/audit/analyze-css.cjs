// CL2-DEV: статический анализ CSS ГИММИ (только чтение). node scripts/audit/analyze-css.cjs
const fs = require('fs'), path = require('path');
const postcss = require('postcss');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '../..');
const src = fs.readFileSync(path.join(ROOT, 'index.src.html'), 'utf8');
const linked = [...src.matchAll(/<link rel="stylesheet"( media="print" data-late-v151)? href="\.\/([\w.-]+\.css)/g)].map(m => ({ file: m[2], late: !!m[1] }));
const all = fs.readdirSync(ROOT).filter(f => f.endsWith('.css') && !/^bundle-/.test(f)).sort();
const linkedSet = new Set(linked.map(x => x.file));
const textAll = fs.readdirSync(ROOT).filter(f => /\.(js|html|mjs)$/.test(f) && !/^bundle-/.test(f)).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const notLinked = all.filter(f => !linkedSet.has(f)).map(f => ({ file: f, referenced: textAll.includes(f) }));
// inline <style> blocks in index.src.html
const inlineCss = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const sheets = linked.map(x => ({ ...x, css: fs.readFileSync(path.join(ROOT, x.file), 'utf8') }));
sheets.push({ file: 'index.src.html<style>', late: false, css: inlineCss });
for (const n of notLinked) sheets.push({ file: n.file, late: 'not-linked', css: fs.readFileSync(path.join(ROOT, n.file), 'utf8') });

const per = {}, selFiles = new Map(), radius = new Map(), colors = new Map(), fsz = new Map(), spacing = new Map(), zIdx = new Map(), fonts = new Map(), shadows = new Map();
let rules = 0, decls = 0, important = 0, varUse = 0, rawColor = 0, versionSel = 0, selTotal = 0, mediaQ = new Map(), keyframes = new Map();
const tokenDefs = new Map();
const bump = (m, k, f) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(f); };
const colorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g;
for (const s of sheets) {
  let root;
  try { root = postcss.parse(s.css, { from: s.file }); } catch (e) { per[s.file] = { error: e.message }; continue; }
  const p = per[s.file] = { late: s.late, bytes: Buffer.byteLength(s.css), rules: 0, important: 0, versionSel: 0, decls: 0 };
  root.walkAtRules(a => { if (a.name === 'media') bump(mediaQ, a.params.replace(/\s+/g, ' '), s.file); if (/keyframes$/.test(a.name)) bump(keyframes, a.params, s.file); });
  root.walkRules(r => {
    if (r.parent && r.parent.type === 'atrule' && /keyframes$/.test(r.parent.name)) return;
    rules++; p.rules++;
    for (const sel of r.selectors) {
      selTotal++;
      const norm = sel.replace(/\s+/g, ' ').trim();
      bump(selFiles, norm, s.file);
      if (/[-_]v\d{2,4}\b|V\d{2,4}\b/.test(norm)) { versionSel++; p.versionSel++; }
    }
  });
  root.walkDecls(d => {
    decls++; p.decls++;
    if (d.important) { important++; p.important++; }
    if (d.prop.startsWith('--')) { bump(tokenDefs, d.prop, s.file); }
    const v = d.value;
    if (/var\(--/.test(v)) varUse++;
    const cs = v.match(colorRe); if (cs && !d.prop.startsWith('--')) { rawColor += cs.length; cs.forEach(c => bump(colors, c.toLowerCase().replace(/\s+/g, ''), s.file)); }
    if (cs && d.prop.startsWith('--')) cs.forEach(c => bump(colors, c.toLowerCase().replace(/\s+/g, ''), s.file));
    if (/^border(-[a-z]+)*-radius$/.test(d.prop)) bump(radius, v.replace(/\s*!important/, '').trim(), s.file);
    if (d.prop === 'font-size') bump(fsz, v.replace(/\s*!important/, '').trim(), s.file);
    if (d.prop === 'z-index') bump(zIdx, v.replace(/\s*!important/, '').trim(), s.file);
    if (d.prop === 'box-shadow') bump(shadows, v.replace(/\s*!important/, '').trim(), s.file);
    if (d.prop === 'font-family') bump(fonts, v.trim(), s.file);
    if (/^(margin|padding|gap)(-[a-z]+)?$/.test(d.prop)) for (const t of v.split(/\s+/)) if (/^\d/.test(t)) bump(spacing, t, s.file);
  });
}
const top = (m, n = 25) => [...m.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, n).map(([k, v]) => `${k} — ${v.size} файл(ов)`);
const multi = [...selFiles.entries()].filter(([k, v]) => v.size >= 3).sort((a, b) => b[1].size - a[1].size);
const tokensFile = fs.readFileSync(path.join(ROOT, 'tokens-v156.css'), 'utf8');
const tokenNames = [...tokensFile.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]);
const tokenUse = {}; for (const t of tokenNames) { const re = new RegExp('var\\(' + t.replace(/[-]/g, '\\-') + '\\b', 'g'); tokenUse[t] = sheets.reduce((n, s) => n + (s.css.match(re) || []).length, 0) + (textAll.match(re) || []).length; }
const report = {
  files: { totalRootCss: all.length, linked: linked.length, blocking: linked.filter(x => !x.late).length, late: linked.filter(x => x.late).length, notLinked },
  totals: { rules, selectors: selTotal, decls, important, versionSelectors: versionSel, varUse, rawColorLiterals: rawColor, customPropsDefined: tokenDefs.size },
  unique: { colors: colors.size, borderRadius: radius.size, fontSize: fsz.size, spacing: spacing.size, zIndex: zIdx.size, boxShadow: shadows.size, fontFamily: fonts.size, media: mediaQ.size, keyframes: keyframes.size },
  topColors: top(colors, 30), topRadius: top(radius, 30), topFontSize: top(fsz, 40), topZ: top(zIdx, 30), fontFamilies: top(fonts, 20),
  selectorsIn3plusFiles: multi.length, selectorsIn5plusFiles: multi.filter(([k, v]) => v.size >= 5).length,
  topSharedSelectors: multi.slice(0, 40).map(([k, v]) => `${k} — ${v.size}: ${[...v].join(', ')}`),
  tokensV156: { defined: tokenNames.length, unused: Object.entries(tokenUse).filter(([k, v]) => v === 0).map(([k]) => k), used: tokenUse },
  customPropsDefinedIn: [...tokenDefs.entries()].filter(([k, v]) => v.size > 1).map(([k, v]) => `${k}: ${[...v].join(', ')}`).slice(0, 40),
  perFile: per,
  topImportantFiles: Object.entries(per).sort((a, b) => (b[1].important || 0) - (a[1].important || 0)).slice(0, 15).map(([f, p]) => `${f}: ${p.important}`),
};
fs.writeFileSync(path.join(__dirname, 'css-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ files: report.files, totals: report.totals, unique: report.unique, sel3: report.selectorsIn3plusFiles, sel5: report.selectorsIn5plusFiles, tokens: { defined: report.tokensV156.defined, unused: report.tokensV156.unused.length }, topImportant: report.topImportantFiles }, null, 1));
