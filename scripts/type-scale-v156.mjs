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
// Повтор пишется, только если увеличенное правило могло бы его перебить (не уступает по специфичности или !important).
// Псевдоэлементы (::before/::after) и размеры меньше 2 px (приём «спрятать текст») не трогаем. Остальные свойства
// (цвета, отступы, высота строки) остаются прежними — меняется только размер шрифта.
//   type-v156.css      — правила из встроенного <style> и блокирующих файлов; стоит последним среди блокирующих.
//   type-late-v156.css — правила из поздних файлов; стоит последним среди поздних.
import { readFileSync, writeFileSync } from 'node:fs';

const CHECK = process.argv.includes('--check');
const OWN = new Set(['tokens-v156.css', 'ui-v156.css', 'type-v156.css', 'type-late-v156.css', 'ui-kit-v159.css', 'screens-v159.css']);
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

/* Специфичность селектора [id, класс, тег]. mode 'max' — оценка сверху (для увеличенных правил),
   'min' — снизу (для правил, которые, возможно, нужно повторить): так ошибка оценки ведёт только к лишнему повтору. */
function specificity(selector, mode) {
  let a = 0, b = 0, c = 0, i = 0; const s = selector;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '#') { a++; i++; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
    if (ch === '.') { b++; i++; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
    if (ch === '[') { b++; while (i < s.length && s[i] !== ']') i++; i++; continue; }
    if (ch === ':') {
      if (s[i + 1] === ':') { c++; i += 2; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
      const m = s.slice(i).match(/^:([\w-]+)(\()?/); i += m[0].length;
      if (!m[2]) { b++; continue; }
      let d = 1, j = i; while (j < s.length && d) { if (s[j] === '(') d++; else if (s[j] === ')') d--; j++; }
      const inner = s.slice(i, j - 1); i = j;
      const name = m[1].toLowerCase();
      if (name === 'where') continue;
      if (['is', 'not', 'has', 'matches'].includes(name)) {
        if (mode === 'max') { const x = splitList(inner).map(t => specificity(t, 'max')).reduce((p, q) => cmpSpec(p, q) >= 0 ? p : q, [0, 0, 0]); a += x[0]; b += x[1]; c += x[2]; }
        continue;
      }
      b++; continue; // :nth-child(…) и т. п.
    }
    if (/[a-z]/i.test(ch) && (i === 0 || /[\s>+~(,]/.test(s[i - 1]))) { c++; while (i < s.length && /[\w-]/.test(s[i])) i++; continue; }
    i++;
  }
  return [a, b, c];
}
const cmpSpec = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
/* Увеличенное правило R, подключённое в конце, перебьёт более позднее правило G, если R важнее (!important) или не уступает по специфичности */
const beats = (r, g) => r.imp !== g.imp ? r.imp : cmpSpec(r.spec, g.spec) >= 0;
/* В один список можно собрать только селекторы, которые понимают все браузеры: иначе браузер отбросит весь список */
const risky = selector => /:has\(|-webkit-|-moz-|-ms-|:focus-visible|:user-|::/i.test(selector);

/* Экраны, которых нет при первой отрисовке главной: окна, чаты, профиль, мастер желания, вход, админка.
   Их правила уходят в поздний файл — стартовый CSS не растёт, а к открытию окна поздние стили уже загружены. */
const DEFER = /^(\[data-voice|#modal|\.modal|\.chat-modal|\.overlay|#owner|#admin|\.admin|\.owner|\.auth-|\.voice-|\.upd-|\.summary-|\.extra-specs|\.additional-copy|\.product-line|\.product-name|\.dm-|\.call-|\.photo-|\.meet-|\.corp-|\.deal-|\.trade-|\.request-trade|\.offer-|\.comparison-|\.crowd-detail|\.crowd-terms|\.crowd-progress|\.crowd-photos|\.wizard-|\.handover|\.purchase-|\.quick-questions|\.reply-draft|\.message-|\.chat-|#chat|\.team-|\.shops-|\.s-|\.growth-|\.map-|\.profile-|#profile|\.activity-|#activity|\.my-auction|\.auction-feed|\.reminder-|\.workspace-|\.plan-grid|\.upload-|\.unit-|\.contact-|\.spec-list|\.information-|\.description-block|\.budget-note|\.buyer-identity|\.buyer-quota|\.quota-|\.seller-stats|\.savings-|\.push-|\.phone-|\.presence-|\.gallery-tabs|\.fit-summary|\.next-step|\.offer|\.money-hint|\.ideas-|\.close-period|\.preset-card|\.reminder|\.draft-recovery|\.wish-preview|\.wish-guidance|\.wish-hints|\.stats-v55|\.quantity-v55|\.seller-type|\.social-mark|\.social-btn|\.social-auth|\.auth|\.attention-count|\.deal)/i;
const deferred = selector => splitList(selector).every(x => x.trim().split(/\s*[>+~]\s*|\s+/).some(part => DEFER.test(part.trim())));
const maxSpec = sel => splitList(sel).map(x => specificity(x, 'max')).reduce((p, q) => cmpSpec(p, q) >= 0 ? p : q);
const minSpec = sel => splitList(sel).map(x => specificity(x, 'min')).reduce((p, q) => cmpSpec(p, q) <= 0 ? p : q);

/* Проход по правилам в порядке каскада. У каждого выходного правила два места: now — в своём файле,
   later — в позднем файле после всех поздних стилей. Правило попадает в later, если оно для «отложенного» экрана
   или если его перебила бы уже отложенная копия. seed — увеличенные правила, чьи копии стоят раньше в том же файле. */
function collect(groups, { defer = false, seed = [] } = {}) {
  const items = []; let changed = 0, guards = 0;
  const watched = new Map(); // ключ элемента → увеличенные правила для него: [{spec, imp, now, later}]
  const watch = (k, e) => { if (!watched.has(k)) watched.set(k, []); watched.get(k).push(e); };
  for (const { keys: ks, entry } of seed) ks.forEach(k => watch(k, entry));
  const entries = [];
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
    const g = { spec: minSpec(r.selector), imp: !!imp };
    const rivals = ruleKeys.flatMap(k => watched.get(k) || []).filter(x => beats(x, g));
    if (next) {
      const later = defer && deferred(r.selector) || rivals.some(x => x.later);
      const item = { wrap: r.wrap, selector: r.selector, decl: `font-size:${next}${imp}`, now: !(defer && deferred(r.selector)), later };
      items.push(item); changed++;
      const e = { spec: maxSpec(r.selector), imp: !!imp, now: item.now, later: item.later };
      ruleKeys.forEach(k => watch(k, e)); entries.push({ keys: ruleKeys, entry: e });
      continue;
    }
    /* Повтор нужен, только если какое-то увеличенное правило для тех же элементов перебило бы это правило */
    /* Повтор для «отложенного» экрана достаточно поставить в поздний файл: до его загрузки таких элементов на странице нет */
    if (rivals.length) { const off = defer && deferred(r.selector); items.push({ wrap: r.wrap, selector: r.selector, decl: `font-size:${value}${imp}`, now: !off && rivals.some(x => x.now), later: off || rivals.some(x => x.later) }); guards++; }
  }
  return { items, changed, guards, entries };
}

function render(list) {
  /* Из одинаковых правил (обёртка, селектор, значение) действует последнее — более ранние копии не нужны */
  const id = x => x.wrap.join('\u0000') + '\u0001' + x.selector + '\u0001' + x.decl;
  const lastAt = new Map(); list.forEach((x, idx) => lastAt.set(id(x), idx));
  const kept = list.filter((x, idx) => lastAt.get(id(x)) === idx);
  /* Соседние правила с одинаковой обёрткой собираем в один блок @media, соседние с одинаковым значением — в один список селекторов */
  let css = '', open = null, sel = [], decl = null;
  const flush = () => { if (sel.length) css += sel.join(',') + '{' + decl + '}\n'; sel = []; decl = null; };
  for (const item of kept) {
    const w = item.wrap.join('\u0000');
    if (w !== open) { flush(); if (open) css += '}'.repeat(open.split('\u0000').length) + '\n'; open = item.wrap.length ? w : null; if (open) css += item.wrap.map(x => x + '{').join(''); }
    if (decl !== item.decl || risky(item.selector) || sel.some(risky)) flush();
    decl = item.decl; sel.push(item.selector);
  }
  flush();
  if (open) css += '}'.repeat(open.split('\u0000').length) + '\n';
  return css;
}

const head = (what, list, stat) => `/* ГИММИ 156 (AUD-036) · Минимальный размер текста — ${what}. ФАЙЛ СОЗДАН АВТОМАТИЧЕСКИ: node scripts/type-scale-v156.mjs
   Источники (в порядке каскада): ${list.join(', ')}.
   Правил с увеличенным размером: ${stat.changed}; повторённых без изменения (чтобы сохранить порядок каскада): ${stat.guards}.
   Шкала: --fs-13 — мелкие подписи, --fs-14 — основной текст (tokens-v156.css). Править нужно генератор, а не этот файл. */\n`;
const groupsBlocking = [...before.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) })), { rules: parse(inline, 'index.src.html <style>') }, ...after.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) }))];
const a = collect(groupsBlocking, { defer: true });
const moved = a.items.filter(x => x.later);
const b = collect(late.map(f => ({ rules: parse(readFileSync(f, 'utf8'), f) })), { seed: a.entries.filter(x => x.entry.later) });
const statA = { changed: a.changed, guards: a.guards }, statB = { changed: b.changed, guards: b.guards };
const files = {
  'type-v156.css': head('блокирующие стили', [...before, 'встроенный <style>', ...after.length > 6 ? [after[0], '…', after.at(-1)] : after], statA)
    + `/* Правила для окон и экранов, которых нет при первой отрисовке (${moved.length}), — в начале type-late-v156.css. */\n` + render(a.items.filter(x => x.now)),
  'type-late-v156.css': head('поздние стили разделов', late, statB)
    + `/* 1. Отложенные правила блокирующих стилей (окна, чаты, профиль, вход, админка): ${moved.length}. */\n` + render(moved)
    + `/* 2. Правила поздних файлов. */\n` + render(b.items),
};
let stale = false;
for (const [name, text] of Object.entries(files)) {
  let old = ''; try { old = readFileSync(name, 'utf8'); } catch {}
  if (old === text) continue;
  stale = true; if (!CHECK) writeFileSync(name, text);
  console.log(`${CHECK ? 'устарел' : 'записан'} ${name}`);
}
console.log(`блокирующие: увеличено ${a.changed}, повторено ${a.guards}, отложено в поздний файл ${moved.length}; поздние: увеличено ${b.changed}, повторено ${b.guards}`);
if (CHECK && stale) process.exit(1);
