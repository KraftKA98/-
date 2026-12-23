// ГИММИ 164.3.86 (аудит, п. 026): цвета в стилях — через токены.
// 1) Прямых шестнадцатеричных кодов в файлах стилей меньше 50 (остались полупрозрачные и маски), исключение — tokens-v156.css.
// 2) Каждый токен цвета, который используют стили, объявлен; в палитре нет лишних ступеней.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const ROOT = new URL('../../', import.meta.url), read = f => readFileSync(new URL(f, ROOT), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = ['base-v164.css', 'sections-v164.css', 'look-v164.css', 'features-v164.css', 'ui-kit-v159.css', 'screens-v159.css', 'late-v164.css'];
const css = files.map(read), tokens = read('tokens-v156.css'), all = css.join('\n');
const values = [...all.matchAll(/:([^;{}]*)(?=[;}])/g)].flatMap(m => m[1].replace(/url\([^)]*\)/g, '').match(/#[0-9a-f]{3,8}\b/gi) || []);
assert.ok(values.length < 50, `прямых кодов цвета в стилях ${values.length}, а должно быть меньше 50: возьми токен из tokens-v156.css (${[...new Set(values)].slice(0, 12).join(' ')})`);
const names = text => new Set([...text.matchAll(/var\((--[gc]-[\w-]+)/g)].map(m => m[1])), defined = new Set([...tokens.matchAll(/(--[gc]-[\w-]+)\s*:/g)].map(m => m[1]));
const missing = [...names(all)].filter(n => !defined.has(n) && !new RegExp(`${n}\\s*:`).test(all));
assert.deepEqual(missing, [], 'токены не объявлены');
const used = names(all), extra = [...defined].filter(n => n.startsWith('--c-') && !used.has(n) && !tokens.includes(`var(${n})`));
assert.deepEqual(extra, [], 'в палитре есть ступени, которыми никто не пользуется');
console.log(`ok colors_v164: прямых кодов ${values.length}, токенов палитры ${[...defined].filter(n => n.startsWith('--c-')).length}`);
