// ГИММИ 156 (AUD-036) · Минимальный размер текста. Генератор type-v156.css и type-late-v156.css.
//   node scripts/type-scale-v156.mjs           — пересобрать оба файла
//   node scripts/type-scale-v156.mjs --check   — ничего не писать; код 1, если файлы устарели (стили сайта менялись)
//
// Как это работает. Стили сайта — десятки файлов, которые переопределяют друг друга. Чтобы не править каждый,
// генератор проходит все правила в том же порядке, в каком их применяет браузер (встроенный <style> из index.src.html,
// затем блокирующие файлы, затем поздние data-late-v151), и для каждого правила, где размер шрифта меньше 13 px
// (у основного текста — меньше 14 px), пишет правило с тем же селектором и тем же @media, но с размером из шкалы токенов
// (--fs-13 для мелких подписей: время, счётчики, чипы, метки, нижнее меню; --fs-14 для основного текста: абзацы, списки,
// поля, описания). Специфичность та же, файл подключён последним, поэтому побеждает именно это правило.
// Чтобы не нарушить порядок каскада, вслед за уменьшенными правилами повторяются и более поздние правила с большим
// размером для тех же элементов (тот же класс, id или тег в последней части селектора) — их значения не меняются.
// Псевдоэлементы (::before/::after) и размеры меньше 2 px (приём «спрятать текст») не трогаем. Остальные свойства
// (цвета, отступы, высота строки) остаются прежними — меняется только размер шрифта.
//   type-v156.css      — правила из встроенного <style> и блокирующих файлов; стоит последним среди блокирующих.
//   type-late-v156.css — правила из поздних файлов; стоит последним среди поздних.
import { readFileSync, writeFileSync } from 'node:fs';

const CHECK = process.argv.includes('--check');
const OWN = new Set(['tokens-v156.css', 'ui-v156.css', 'type-v156.css', 'type-late-v156.css']);
const html = readFileSync('index.src.html', 'utf8');
const inline = [...html.slice(0, html.indexOf('</head>')).matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const blocking = [...html.matchAll(/<link rel="stylesheet" href="\.\/([\w.-]+\.css)(?:\?[^"]*)?">/g)].map(m => m[1]).filter(f => !OWN.has(f));
const late = [...html.matchAll(/<link rel="stylesheet" media="print" data-late-v151 href="\.\/([\w.-]+\.css)(?:\?[^"]*)?">/g)].map(m => m[1]).filter(f => !OWN.has(f));
/* Порядок каскада: два первых файла стоят в <head> до встроенного <style>, остальные — после. */
const inlineAt = html.indexOf('<style>\n') >= 0 ? html.indexOf('<style>\n') : html.indexOf('<style>');
const before = blocking.filter(f => html.indexOf(`href="./${f}`) < inlineAt), after = blocking.filter(f => html.indexOf(`href="./${f}`) > inlineAt);

/* ---------- Разбор CSS: правила с цепочкой @media/@supports ---------- */
function parse(text, source) {
  const rules = []; let i = 0; const n = text.length;
  text = text.replace(/\/\*[\s\S]*?\*\//g, m => ' '.repeat(m.length));
  function block(wrap) {
    while (i < n) {
      while (i < n && /[\s;]/.test(text[i])) i++;
      if (i >= n || text[i] === '}') { i++; return; }
      let j = i, depth = 0, q = null;
      while (j < n) { const c = text[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '(') depth++; else if (c === ')') depth--; else if (!depth && (c === '{' || c === ';')) break; j++; }
      const head = text.slice(i, j).trim();
      if (text[j] === ';') { i = j + 1; continue; } // @import, @charset
      i = j + 1;
      if (/^@(media|supports|container|layer)\b/i.test(head)) { block([...wrap, head]); continue; }
      if (head.startsWith('@')) { skip(); continue; } // @keyframes, @font-face, @page …
      let k = i, d = 0; q = null;
      while (k < n) { const c = text[k]; if (q) { if (c === '\\') k++; else if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}') { if (!d) break; d--; } k++; }
      rules.push({ wrap, selector: head.replace(/\s+/g, ' '), body: text.slice(i, k), source });
      i = k + 1;
    }
  }
  function skip() { let d = 0; while (i < n) { if (text[i] === '{') d++; else if (text[i] === '}') { if (!d) { i++; return; } d--; } i++; } }
  block([]);
  return rules;
}

/* Последнее объявление размера в правиле (font-size или font) */
function fontSize(body) {
  let found = null;
  for (const m of body.matchAll(/(?:^|;|\s)(font-size|font)\s*:\s*([^;]+?)\s*(!important)?\s*(?=;|$)/gi)) {
    const prop = m[1].toLowerCase(), value = m[2].trim();
    if (prop === 'font') {
      if (/^(inherit|initial|unset|revert|var\()/i.test(value)) { found = { value: value.startsWith('var(') ? null : value, important: !!m[3] }; continue; }
      const size = value.replace(/"[^"]*"|'[^']*'/g, '').match(/(?:^|\s)((?:clamp|min|max|calc)\([^)]*(?:\([^)]*\)[^)]*)*\)|[\d.]+(?:px|em|rem|%)|xx-small|x-small|small|smaller|medium|large|larger)(?:\s*\/\s*[^\s]+)?(?=\s)/i);
      if (size) found = { value: size[1], important: !!m[3] };
    } else found = { value, important: !!m[3] };
  }
  return found;
}
/* Сколько пикселей даёт значение (если известно без родителя) */
function px(value) {
  let m;
  if ((m = value.match(/^([\d.]+)px$/i))) return +m[1];
  if ((m = value.match(/^([\d.]+)rem$/i))) return +m[1] * 16;
  return ({ 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18 })[value.toLowerCase()] ?? null;
}
/* Значение «мельче родителя»: em/% меньше единицы, smaller, функции с такими частями */
const relativeSmall = value => { const m = value.match(/^([\d.]+)(em|%)$/i); if (m) return m[2] === '%' ? +m[1] < 100 : +m[1] < 1; return /^smaller$/i.test(value); };

/* Последняя часть селектора (субъект) и его «ключи» — класс, id, тег */
const subjects = selector => splitList(selector).map(s => s.trim().split(/\s*[>+~]\s*|\s+/).pop());
function splitList(selector) { const out = []; let d = 0, cur = ''; for (const c of selector) { if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.filter(Boolean); }
const keys = subject => { const base = subject.replace(/:(?:not|is|where|has)\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, ''); return [...base.matchAll(/([.#][\w-]+)|^([a-z][\w-]*)/gi)].map(m => (m[1] || m[2]).toLowerCase()); };
const pseudoElement = selector => splitList(selector).every(s => /::?(before|after|placeholder|marker|selection|first-letter|first-line|-webkit-[\w-]+)\b/i.test(s));
/* Основной текст: абзацы, списки, описания, поля ввода. Остальное (чипы, метки, время, счётчики, меню) — мелкие подписи. */
const BODY_TAG = /^(p|li|dd|td|th|label|blockquote|textarea|input|select|figcaption)$/i;
const BODY_CLASS = /(desc|descr|about|lead|intro|text|body|message|comment|note|hint|explain|answer|question|summary-text)/i;
const AUX = /(chip|tag|badge|pill|count|counter|time|date|ago|meta|kicker|label|lbl|nav|tab|step|unit|price|score|status|state|small|muted|tiny|caption|legend|eyebrow|mark|dot|num|code|kbd|foot|copy|sr-)/i;
function bodyLike(selector) {
  return subjects(selector).every(s => { const k = keys(s); if (k.some(x => AUX.test(x))) return false; return k.some(x => BODY_TAG.test(x)) || k.some(x => x.startsWith('.') && BODY_CLASS.test(x)); });
}

function generate(groups) {
  const out = []; let changed = 0, guards = 0;
  const watched = new Set(); // ключи элементов, для которых уже есть уменьшенное правило
  for (const { rules } of groups) for (const r of rules) {
    if (pseudoElement(r.selector)) continue;
    const f = fontSize(r.body); if (!f || !f.value) continue;
    const value = f.value, size = px(value), body = bodyLike(r.selector), min = body ? 14 : 13;
    const imp = f.important ? '!important' : '';
    const ruleKeys = subjects(r.selector).flatMap(keys);
    let next = null;
    if (size !== null) { if (size >= 2 && size < min) next = `var(--fs-${min})`; }
    else if (relativeSmall(value)) next = `max(var(--fs-${min}),${value})`;
    else if (/^(clamp|min|calc)\(/i.test(value)) { const first = value.match(/([\d.]+)px/); if (first && +first[1] < min) next = `max(var(--fs-${min}),${value})`; }
    if (next) { out.push({ wrap: r.wrap, text: `${r.selector}{font-size:${next}${imp}}` }); changed++; ruleKeys.forEach(k => watched.add(k)); continue; }
    if (ruleKeys.some(k => watched.has(k))) { out.push({ wrap: r.wrap, text: `${r.selector}{font-size:${value}${imp}}` }); guards++; }
  }
  /* Соседние правила с одинаковой обёрткой собираем в один блок @media */
  let css = '', open = null;
  for (const item of out) {
    const w = item.wrap.join('\u0000');
    if (w !== open) { if (open) css += '}'.repeat(open.split('\u0000').length) + '\n'; open = item.wrap.length ? w : null; if (open) css += item.wrap.map(x => x + '{').join(''); }
    css += item.text + '\n';
  }
  if (open) css += '}'.repeat(open.split('\u0000').length) + '\n';
  return { css, changed, guards };
}

const head = (what, list, stat) => `/* ГИММИ 156 (AUD-036) · Минимальный размер текста — ${what}. ФАЙЛ СОЗДАН АВТОМАТИЧЕСКИ: node scripts/type-scale-v156.mjs
   Источники (в порядке каскада): ${list.join(', ')}.
   Правил с увеличенным размером: ${stat.changed}; повторённых без изменения (чтобы сохранить порядок каскада): ${stat.guards}.
   Шкала: --fs-13 — мелкие подписи, --fs-14 — основной текст (tokens-v156.css). Править нужно генератор, а не этот файл. */\n`;
const groupsBlocking = [...before.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) })), { rules: parse(inline, 'index.src.html <style>') }, ...after.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) }))];
const a = generate(groupsBlocking);
const b = generate(late.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) })));
const files = {
  'type-v156.css': head('блокирующие стили', [...before, 'встроенный <style>', ...after.length > 6 ? [after[0], '…', after.at(-1)] : after], a) + a.css,
  'type-late-v156.css': head('поздние стили разделов', late, b) + b.css,
};
let stale = false;
for (const [name, text] of Object.entries(files)) {
  let old = ''; try { old = readFileSync(name, 'utf8'); } catch {}
  if (old === text) continue;
  stale = true; if (!CHECK) writeFileSync(name, text);
  console.log(`${CHECK ? 'устарел' : 'записан'} ${name}`);
}
console.log(`блокирующие: увеличено ${a.changed}, повторено ${a.guards}; поздние: увеличено ${b.changed}, повторено ${b.guards}`);
if (CHECK && stale) process.exit(1);
