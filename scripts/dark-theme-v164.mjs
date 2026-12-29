// 164.3.57 (аудит, п. 002, вариант Б): настоящая тёмная тема без фильтра-негатива.
// Раньше тёмный экран получался фильтром invert на всю страницу: искажал фирменные цвета (фон буро-чёрный, золото
// коричневое) и замедлял прокрутку на слабых телефонах. Теперь сборка сама пишет тёмные значения цветов.
//
// Как это работает. Берётся готовый CSS страницы (уже сжатый и разложенный по слоям). Для каждого правила копируются
// все объявления «цветовых» свойств (color, background*, border*, outline*, тени, fill, stroke, filter, цветовые
// переменные). У копии селектор получает приставку [data-theme-v78="dark"] — ровно +1 атрибут у каждого правила,
// поэтому между копиями порядок каскада тот же, что у исходных правил, а каждая копия сильнее своего оригинала.
// Копия кладётся в тот же слой (@layer) и ту же обёртку (@media, @supports), что и оригинал; !important сохраняется.
// Цвет в копии заменяется тёмным: фирменные цвета — по таблице DARK (палитра тёмных поисковых страниц и документов),
// остальные — по формуле в OKLCH: светлота обращается, оттенок сохраняется, тёплые серые поверхности становятся
// зелёно-чёрными, как фон #0f1512. Тени становятся чёрными, обводки фокуса (тень без размытия) — светлыми.

/* Фирменные цвета: светлое значение → тёмное. Тёмные значения — из docs.css / seo.css (тёмная палитра ГИММИ). */
export const DARK = {
  '#f4f1e8': '#0f1512', '#f6f7fa': '#0f1512', '#fbf9f3': '#131a16', '#fffdf8': '#161e19', '#ffffff': '#161e19',
  '#1b221d': '#e6ebe3', '#18251f': '#e6ebe3', '#171923': '#e6ebe3', '#000000': '#e6ebe3',
  '#5f6b60': '#9aa79c', '#596d60': '#9cab9f', '#858898': '#9aa79c',
  '#2f4a3a': '#a9d1b4', '#2f5a3d': '#b3dcbd', '#1f3327': '#93bfa0', '#23483a': '#9fcbb0',
  '#86a58c': '#86a58c', '#bccab0': '#3e4f40',
  '#e3ead7': '#1f2a23', '#edf3ea': '#1a241e', '#eef1e6': '#19211c',
  '#dce4da': '#2b362e', '#e0dfd2': '#2e352f',
  '#dfe7d0': '#26342b', // наведение на обычную кнопку
  '#c9a25a': '#c9a25a',
  '#f8f1dc': '#2a2413', '#ead9a9': '#4a3f1f', '#6a5526': '#e2cf98',
  '#b3261e': '#f2b8b5', '#fdecea': '#3a1d1b'
};

/* Аудит 118, п. 849: цвета, которые формула переворачивать не должна, — тёмные в обеих темах. Шторка под окном и фон просмотра
   фото: формула делала из них серый туман, и окно выходило темнее страницы под ним. */
export const DARK_TOKENS = { '--g-shade': 'rgba(4,7,5,.62)', '--g-shade-page': '#080c0a', '--g-photo': '#0a0f0cf5', '--g-photo-ink': '#fff' };

const NAMED = { white: '#ffffff', black: '#000000' };
// Сокращённые свойства (background, border, outline, text-decoration) сбрасывают свои составные части, поэтому
// копируются и все составные: иначе копия «background:…» отменила бы, например, background-clip:text у градиентного слова.
const COLOR_PROP = /^(color|(-webkit-)?background(-[a-z-]+)?|border(-[a-z-]+)?|outline(-[a-z-]+)?|box-shadow|text-shadow|fill|stroke|caret-color|accent-color|column-rule(-[a-z-]+)?|text-decoration(-[a-z-]+)?|text-emphasis-color|-webkit-text-fill-color|-webkit-text-stroke(-color)?|scrollbar-color|stop-color|flood-color|lighting-color|filter|-webkit-tap-highlight-color)$/;
const SHADOW_PROP = /^(box-shadow|text-shadow)$/;
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)|\b(?:white|black)\b/g;

/* ── Цвет: разбор, OKLCH и обратно ── */
function parse(text) {
  text = NAMED[text.toLowerCase()] || text;
  if (text[0] === '#') {
    let h = text.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = i => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const m = text.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
  if (!m) return null;
  const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a };
}
const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gam = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklch({ r, g, b }) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, Bb), H: (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360 };
}
function fromOklch({ L, C, H }) {
  const A = C * Math.cos(H * Math.PI / 180), Bb = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * Bb) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * Bb) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * Bb) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.map(gam);
}
const hex = rgb => '#' + rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
function inGamut(lch) { return fromOklch(lch).every(v => v >= -0.5 && v <= 255.5); }

/* Тёмная пара для непрозрачного цвета. */
export function darkHex(c) {
  const key = hex([c.r, c.g, c.b]);
  if (DARK[key]) return DARK[key];
  const o = toOklch(c);
  // Светлота: молочный фон (≈0,96) → 0,185, белый → 0,21 (карточка светлее фона), графит (≈0,25) → 0,93.
  let L = o.L > 0.96 ? 0.21 : 0.185 + 0.745 * Math.min(1.05, ((0.96 - o.L) / 0.715)) ** 0.75;
  let C = o.C, H = o.H;
  if (L < 0.42) { C = Math.min(C, 0.04); if (o.C < 0.045 && H > 50 && H < 120) { H = 155; C = Math.min(C, 0.014); } }
  if (L > 0.8) C = Math.min(C, 0.09);
  const lch = { L: Math.min(L, 0.96), C, H };
  while (!inGamut(lch) && lch.C > 0.002) lch.C *= 0.92;
  return hex(fromOklch(lch));
}
function format(rgbHex, a) {
  if (a >= 0.999) return rgbHex;
  const n = i => parseInt(rgbHex.slice(i, i + 2), 16);
  return `rgba(${n(1)},${n(3)},${n(5)},${+a.toFixed(3)})`;
}
export function darkColor(text, shadow = false) {
  const c = parse(text);
  if (!c) return text;
  if (shadow) return `rgba(0,0,0,${+Math.min(0.6, c.a * 1.6 + 0.04).toFixed(3)})`;
  return format(darkHex(c), c.a);
}

/* Значение объявления: цвета вне url(...) заменяются; у теней с размытием цвет становится чёрным. */
function splitTop(text, sep) {
  const out = []; let depth = 0, quote = '', cur = '';
  for (const ch of text) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
function mapLiterals(text, shadow) {
  // url(...) и строки не трогаем: внутри могут быть «#» и слова white/black.
  return text.split(/(url\([^)]*\)|var\(--g-(?:shade|photo)[^)]*\)|"[^"]*"|'[^']*')/).map((part, i) => i % 2 ? part : part.replace(LITERAL, m => darkColor(m, shadow))).join('');
}
function isRing(shadow) {
  // Тень без смещения и размытия (0 0 0 3px …) или внутренняя — это обводка, а не тень: цвет обычный.
  const nums = shadow.replace(LITERAL, '').replace(/var\([^)]*\)/g, '').trim().split(/\s+/).filter(x => /^-?[\d.]/.test(x));
  return /\binset\b/.test(shadow) || (nums.length >= 3 && nums.slice(0, 3).every(x => parseFloat(x) === 0));
}
export function darkValue(prop, value) {
  if (SHADOW_PROP.test(prop)) return splitTop(value, ',').map(s => mapLiterals(s, !isRing(s))).join(',');
  if (prop === 'filter') return value.replace(/drop-shadow\(([^()]*(?:\([^)]*\)[^()]*)*)\)/g, (m, inner) => 'drop-shadow(' + mapLiterals(inner, true) + ')');
  return mapLiterals(value, false);
}

/* ── Разбор CSS (сжатого esbuild) ── */
function stripComments(css) {
  let out = '', i = 0, quote = '';
  while (i < css.length) {
    const ch = css[i];
    if (quote) { out += ch; if (ch === '\\') { out += css[i + 1] || ''; i += 2; continue; } if (ch === quote) quote = ''; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; i++; continue; }
    if (ch === '/' && css[i + 1] === '*') { const end = css.indexOf('*/', i + 2); i = end < 0 ? css.length : end + 2; continue; }
    out += ch; i++;
  }
  return out;
}
/* Узлы: { prelude, body } — body либо строка объявлений, либо массив узлов (для @media, @layer и т. п.). */
function parseBlock(css) {
  const nodes = []; let i = 0;
  while (i < css.length) {
    let j = i, depth = 0, quote = '';
    // Прелюдия до «{» или «;» (оператор вида @layer a,b; @import …;)
    while (j < css.length) {
      const ch = css[j];
      if (quote) { if (ch === '\\') j++; else if (ch === quote) quote = ''; j++; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '(') depth++; else if (ch === ')') depth--;
      else if (depth === 0 && (ch === '{' || ch === ';' || ch === '}')) break;
      j++;
    }
    const prelude = css.slice(i, j).trim();
    if (j >= css.length) break;
    if (css[j] !== '{') { i = j + 1; continue; }
    // Тело до парной «}»
    let k = j + 1; depth = 1; quote = '';
    while (k < css.length && depth) {
      const ch = css[k];
      if (quote) { if (ch === '\\') k++; else if (ch === quote) quote = ''; k++; continue; }
      if (ch === '"' || ch === "'") quote = ch; else if (ch === '{') depth++; else if (ch === '}') depth--;
      k++;
    }
    const inner = css.slice(j + 1, k - 1);
    const nested = /^@(media|supports|layer|container|document|scope)\b/i.test(prelude);
    nodes.push({ prelude, body: nested ? parseBlock(inner) : inner });
    i = k;
  }
  return nodes;
}

const ATTR = '[data-theme-v78="dark"]';
function darkSelector(sel) {
  sel = sel.trim();
  if (/data-theme-v78/.test(sel)) return null; // правило уже написано для тёмного экрана
  if (/^:root\b/.test(sel)) return ':root' + ATTR + sel.slice(5);
  if (/^html(?![\w-])/.test(sel)) return 'html' + ATTR + sel.slice(4);
  return ATTR + ' ' + sel;
}

/* Сторож сборки: шторка во весь экран в тёмной теме не светлее страницы. Новую шторку числом сборка не примет. */
const PAGE = toOklch(parse('#0f1512')).L + 0.005;
function checkShade(prop, light, dark, body) {
  const token = prop === '--g-shade' || prop === '--g-photo';
  if (!token && !(/^background(-color)?$/.test(prop) && /(^|;)\s*position:\s*(fixed|absolute)/.test(body) && /(^|;)\s*inset:\s*0(px)?\s*(;|$)/.test(body))) return;
  const was = parse(light), now = parse(dark);
  if (!was || !now || was.a < 0.3 || was.a === 1 || toOklch(was).L > 0.5) return; // не шторка: светлая, сплошная или едва видная
  if (toOklch(now).L > PAGE) throw Error(`Тёмная тема: шторка ${prop}:${light} выходит светлее страницы (${dark}). Возьми var(--g-shade) или var(--g-photo)`);
}

export const stats = { rules: 0, decls: 0, keyframes: 0, skippedUrlColors: 0 };
function darkDecls(body, customColorNames) {
  const out = [];
  for (const raw of splitTop(body, ';')) {
    const colon = raw.indexOf(':');
    if (colon < 0) continue;
    const prop = raw.slice(0, colon).trim().toLowerCase();
    const value = raw.slice(colon + 1).trim();
    const custom = prop.startsWith('--');
    if (custom ? !customColorNames.has(prop) : !COLOR_PROP.test(prop)) continue;
    if (/url\(/.test(value) && /url\([^)]*(#|%23)[0-9a-f]{3}/i.test(value)) stats.skippedUrlColors++;
    const flipped = DARK_TOKENS[prop] || darkValue(prop, value);
    checkShade(prop, value, flipped, body);
    out.push(prop + ':' + flipped);
  }
  return out;
}
function walk(nodes, customColorNames) {
  let css = '';
  for (const { prelude, body } of nodes) {
    if (Array.isArray(body)) {
      const inner = walk(body, customColorNames);
      if (inner) css += prelude + '{' + inner + '}';
      continue;
    }
    if (prelude[0] === '@') { if (/^@(-webkit-)?keyframes/i.test(prelude) && LITERAL.test(body)) stats.keyframes++; LITERAL.lastIndex = 0; continue; }
    const selectors = splitTop(prelude, ',').map(darkSelector).filter(Boolean);
    if (!selectors.length) continue;
    const decls = darkDecls(body, customColorNames);
    if (!decls.length) continue;
    stats.rules++; stats.decls += decls.length;
    css += selectors.join(',') + '{' + decls.join(';') + '}';
  }
  return css;
}

/* Переменные, которым хоть где-то задан цвет: их объявления копируются все (и те, где значение — другая переменная). */
function collectCustomColorNames(nodes, names = new Set()) {
  for (const { body } of nodes) {
    if (Array.isArray(body)) { collectCustomColorNames(body, names); continue; }
    for (const raw of splitTop(body, ';')) {
      const m = raw.match(/^\s*(--[\w-]+)\s*:(.*)$/s);
      if (m && (new RegExp(LITERAL.source).test(m[2]) || /gradient\(/.test(m[2]))) names.add(m[1]);
    }
  }
  return names;
}

/* Весь CSS страницы по порядку → CSS тёмной темы. */
export function buildDarkCss(sheets) {
  const trees = sheets.map(css => parseBlock(stripComments(css)));
  const names = new Set();
  trees.forEach(t => collectCustomColorNames(t, names));
  return trees.map(t => walk(t, names)).join('\n');
}
