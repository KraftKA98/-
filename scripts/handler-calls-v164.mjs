// Новый аудит, п. 713: какие функции сайта разрешено вызывать из разметки (data-on-click="showRequest('…')" и подобное).
// Список собирает сборка (build.mjs) по исходникам и вшивает в страницу; handlers-v164.js остальное не выполняет. Так вставленная
// в страницу чужая разметка не дотянется до любой функции сайта (отправка запроса, управление аккаунтом), а только до кнопочных.
//   problems(ROOT) — что мешает собрать список целиком (сборка с такими местами останавливается);
//   collect(ROOT) → { names, auto, loose } — имена вызовов; готовые строки событий без нажатия; места, где вызов целиком в переменной.
// В страницу имена идут отпечатками (stamp): имён около 340, отпечатками — втрое меньше места.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const IN = '\u0001', OUT = '\u0002';
/* Значение каждого data-on-…: подстановки ${…} обрамлены метками. Понимает и setAttribute('data-on-click', …). */
export function* handlers(src) {
  for (const m of src.matchAll(/data-on-(click|submit|change|input|toggle|error)(?:=|', ?)(\\?["'`])/g)) {
    const end = m[2].slice(-1), escaped = m[2].length === 2;
    let code = '';
    for (let i = m.index + m[0].length; i < src.length; i++) {
      if (src.startsWith('${', i)) { let d = 1, j = i + 2; for (; d && j < src.length; j++) d += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0; code += IN + src.slice(i + 2, j - 1) + OUT; i = j - 1; continue; }
      if (src[i] === end || (escaped && src[i] === '\\' && src[i + 1] === end)) break;
      code += src[i];
    }
    yield { type: m[1], code, line: src.slice(0, m.index).split('\n').length };
  }
}
export const sources = root => Object.fromEntries([...readdirSync(root).filter(f => f.endsWith('.js') && !/^(bundle-|account-v164|handlers-v164|sw\.)/.test(f)), 'index.src.html'].map(f => [f, readFileSync(path.join(root, f), 'utf8')]));
const CALL = /(?<![.\w$])([A-Za-z_$][\w$]*)(\.[\w$]+)?\(/g, WORDS = new Set(['if', 'this', 'f', 'event', 'Number', 'Math', 'String', 'esc', 'safe']);
/* Места, где вызов целиком приходит переменной: их аргументы — строки с вызовом — собираются ниже. Новое такое место сборка не
   пропустит: сначала убедись, что все имена, которые туда приходят, попадают в список, потом впиши его сюда. */
const LOOSE = {
  'auction.js': 1, 'catalog-feed-v152.js': 2, 'compact-favorites-v45.js': 2, 'concise-cards-v49.js': 2, 'data-v138.js': 1, 'design-v56.js': 1,
  'growth-core.js': 2, 'seller-desk-v164.js': 1, 'trade-v55.js': 1, 'index.src.html': 1
};
/* Что не так со списком: пусто — можно собирать. */
export function problems(root, { auto, loose } = collect(root)) {
  const known = readFileSync(path.join(root, 'handlers-v164.js'), 'utf8').match(/const AUTO = \[(.*)\];/)[1], left = { ...LOOSE };
  return [
    ...auto.filter(code => !known.includes(`'${code}'`)).map(code => `событие без нажатия (error, toggle) вне списка AUTO в handlers-v164.js: ${code}`),
    ...loose.filter(x => !(left[x.file]-- > 0)).map(x => `${x.file}:${x.line} — имя функции в data-on-… подставляется переменной, список разрешённых её не увидит: ${x.code.slice(0, 80)}`)
  ];
}
export function collect(root) {
  const texts = sources(root), names = new Set(), auto = new Set(), loose = [];
  const add = text => { for (const m of text.matchAll(CALL)) if (!WORDS.has(m[1])) names.add(m[1] + (m[2] || '')); };
  const own = new Set();
  for (const text of Object.values(texts)) for (const m of text.matchAll(/(?:^|\n) ?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|(?:window|W|root)\.([A-Za-z_$][\w$]*)\s*=/g)) own.add(m[1] || m[2]);
  for (const [file, text] of Object.entries(texts)) {
    for (const h of handlers(text)) {
      if (h.type === 'toggle' || h.type === 'error') auto.add(h.code);
      add(h.code.replace(/\\'/g, "'"));
      /* Имя функции или весь вызов подставлены: берём все имена функций из строк этого выражения… */
      for (const m of h.code.matchAll(/'([A-Za-z_$][\w$]*)'/g)) if (own.has(m[1])) names.add(m[1]);
      const bare = h.code.replace(new RegExp(`${IN}[^${OUT}]*${OUT}`, 'g'), OUT);
      if (new RegExp(`(?:^|;)\\s*(?:${OUT}|'\\s*\\+)`).test(bare)) loose.push({ file, line: h.line, code: h.code.replaceAll(IN, '${').replaceAll(OUT, '}') });
    }
    /* …а сами вызовы приходят аргументом (iconActionV49(…, "shareWish('…')"), growthPager(…, 'openCaseQueue')): строки, которые
       начинаются с вызова функции сайта, и имена функций третьим аргументом постраничной кнопки. */
    for (const m of text.matchAll(/["'`]((?:if\([^"`]{1,60}\))?([A-Za-z_$][\w$]*)(?:\.[\w$]+)?\([^\n"`]*)/g)) if (own.has(m[2]) && m[2] !== 'gimmiCore') add(m[1].replace(/\\'/g, "'"));
    for (const m of text.matchAll(/growthPager\([^\n]*?,\s*'([A-Za-z_$][\w$]*)'\)/g)) names.add(m[1]);
  }
  for (const n of [...names]) if (!own.has(n.split('.')[0])) names.delete(n);
  return { names: [...names].sort(), auto: [...auto].sort(), loose, own };
}
/* Тот же отпечаток считает handlers-v164.js. */
export const stamp = name => { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36).slice(-4).padStart(4, '0'); };
