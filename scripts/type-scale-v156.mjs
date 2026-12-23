// ГИММИ 156 (AUD-036) · Минимальный размер текста: проверка. 164.3.67 (аудит, п. 027): раньше скрипт порождал
// type-v156.css и type-late-v156.css — поправки поверх мелких размеров. Размеры исправлены в самих стилях, поправок
// не осталось (0 правил), поэтому файлов больше нет, а скрипт следит, чтобы мелкий текст не вернулся.
//   node scripts/type-scale-v156.mjs --check   — код 1, если где-то размер меньше 13 px (у основного текста — меньше 14 px)
// Псевдоэлементы (::before/::after) и размеры меньше 2 px (приём «спрятать текст») не проверяются.
import { readFileSync } from 'node:fs';

const html = readFileSync('index.src.html', 'utf8');
const inline = [...html.slice(0, html.indexOf('</head>')).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const files = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\.\/([\w.-]+\.css)(?:\?[^"]*)?">/g)].map(m => m[1]);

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
      /* «font: 700 14px/1.15 inherit» — недопустимое объявление (ключевое слово вместо семейства), браузер его отбрасывает */
      if (/\s(inherit|initial|unset|revert)\s*$/i.test(value)) continue;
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

let checked = 0; const small = [];
for (const [name, text] of [['index.src.html <style>', inline], ...files.map(f => [f, readFileSync(f, 'utf8')])]) for (const r of parse(text, name)) {
  if (pseudoElement(r.selector)) continue;
  const f = fontSize(r.body); if (!f || !f.value) continue;
  checked++;
  const value = f.value, size = px(value), min = bodyLike(r.selector) ? 14 : 13;
  const first = /^(clamp|min|calc)\(/i.test(value) ? value.match(/([\d.]+)px/) : null;
  if (size !== null ? size >= 2 && size < min : relativeSmall(value) || first && +first[1] < min) small.push(`${name}: ${[...r.wrap, r.selector].join(' ')} — ${value}, нужно не меньше ${min} px`);
}
small.forEach(x => console.log(x));
console.log(`размер текста: файлов ${files.length}, правил с размером ${checked}, мельче шкалы ${small.length}`);
if (small.length || !checked) process.exit(1);
