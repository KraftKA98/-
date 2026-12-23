// ГИММИ 164.3.19 (аудит, п. 067): одна заглушка загрузки — анимация g-skel из ui-kit-v159.css.
// В исходных стилях (без собранных bundle-*) не должно остаться других мерцаний загрузки.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
const frames = [], shim = [], all = [];
for (const f of readdirSync(root).filter(f => f.endsWith('.css') && !f.startsWith('bundle-'))) {
  const text = readFileSync(new URL(f, root), 'utf8');
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)/g)) {
    all.push(m[1]);
    if (/skel|shim/i.test(m[1])) frames.push(`${f}:${m[1]}`);
  }
  if (f !== 'ui-kit-v159.css' && /animation:\s*[\w-]*(skel|shim)/i.test(text)) shim.push(f);
}
assert.deepEqual(frames, ['ui-kit-v159.css:g-skel'], 'заглушек загрузки больше одной: ' + frames.join(', '));
assert.deepEqual(shim, [], 'мерцание загрузки задано вне библиотеки: ' + shim.join(', '));
// 164.3.77 (аудит, п. 068): анимации общие, из ui-kit-v159.css; больше 15 не заводим.
assert.ok(all.length <= 15, `анимаций ${all.length}, а должно быть не больше 15: ` + all.join(', '));
console.log(`ok: одна заглушка загрузки g-skel, анимаций ${all.length}`);
