// ГИММИ 164.3.68 (аудит, п. 022): одна кнопка, одно поле, одна метка. Вид классов .btn, .field, .chip и их вариантов
// описан только в ui-kit-v159.css; остальные файлы могут менять их лишь на своём месте (.экран .btn{…}).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
// «Чистый» селектор — только сам класс, его вариант, атрибут или состояние, без указания места.
const PURE = /^(?:textarea|select|input|button|a|span)?\.(btn|chip|field|mini-link|chip-v76|chip-v152|corp-filter-btn-v145)(?:\.(?:block|ghost|gray|warn|green|primary-v56)|\[[^\]]*\]|:{1,2}[\w-]+(?:\([^)]*\))?)*$/;
// Разрешённые мелочи: не вид, а особенность набора текста.
const ALLOWED = new Set(['features-v164.css input.field', 'features-v164.css select.field', 'features-v164.css textarea.field', 'screens-v159.css .chip']);
const pick = (name, css) => {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)) {
    if (m[1].trim()[0] === '@') continue;
    for (const sel of m[1].split(/,(?![^(]*\))/).map(x => x.trim())) if (PURE.test(sel) && !ALLOWED.has(name + ' ' + sel)) out.push(name + ' ' + sel);
  }
  return out;
};
// Файлы стилей сайта (документы и поисковые страницы — отдельный набор: docs.css, seo.css, brand-v164.css).
const files = [...readFileSync(new URL('index.src.html', root), 'utf8').matchAll(/<link rel="stylesheet"[^>]*href="\.\/([\w.-]+\.css)"/g)].map(m => m[1]);
assert.equal(files.length, 8, 'файлов стилей восемь');
const css = Object.fromEntries(files.map(f => [f, readFileSync(new URL(f, root), 'utf8')]));
const outside = files.filter(f => f !== 'ui-kit-v159.css').flatMap(f => pick(f, css[f]));
assert.deepEqual(outside, [], 'вид кнопки, поля или метки описан вне библиотеки: ' + outside.join('; '));
assert.ok(pick('ui-kit-v159.css', css['ui-kit-v159.css']).length >= 20, 'общее описание в ui-kit-v159.css на месте');
assert.deepEqual(pick('x.css', '.a .btn{color:red}@media (x){.btn:hover:not(:disabled){color:red}}'), ['x.css .btn:hover:not(:disabled)'], 'проверка видит нарушение');
// Каталог подключает те же файлы стилей, что и сайт.
const links = html => [...html.matchAll(/<link rel="stylesheet"[^>]*href="\.\/(bundle-[^"]+)"/g)].map(m => m[1]);
const page = readFileSync(new URL('design.html', root), 'utf8'), site = readFileSync(new URL('index.html', root), 'utf8');
assert.deepEqual(links(page), links(site), 'design.html и сайт подключают одни и те же стили');
assert.equal(links(page).length, 3);

// Новый аудит, п. 446: наведение (:hover) — только внутри @media(hover:hover). На телефоне «наведения» нет: правило
// вне этого условия срабатывает от касания и держится, пока не коснёшься другого места, — кнопка остаётся «нажатой».
const loose = (name, text) => {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, ''), out = [], open = [];
  let from = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' || ch === "'") { for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === '\\') i++; }
    else if (ch === '{') {
      const head = src.slice(from, i).trim();
      if (head[0] !== '@' && head.includes(':hover') && !open.some(x => /^@media[^{]*\(\s*hover\s*:\s*hover\s*\)/.test(x))) out.push(name + ' ' + head.slice(0, 80));
      open.push(head); from = i + 1;
    } else if (ch === '}') { open.pop(); from = i + 1; }
    else if (ch === ';') from = i + 1;
  }
  return out;
};
const stuck = files.flatMap(f => loose(f, css[f]));
assert.deepEqual(stuck, [], ':hover вне @media(hover:hover) — на телефоне останется после касания: ' + stuck.join('; '));
assert.ok(files.reduce((n, f) => n + (css[f].match(/:hover/g) || []).length, 0) >= 60, 'правила наведения на месте');
assert.deepEqual(loose('x.css', '@media(hover:hover){.a:hover{color:red}}@media(min-width:9px){.b:hover,.c{color:red}}'), ['x.css .b:hover,.c'], 'проверка видит наведение вне условия');
console.log('ok: кнопка, поле и метка описаны в одном месте');
