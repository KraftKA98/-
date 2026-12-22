// ГИММИ 164.3.18 (аудит, п. 020): золото #c9a25a — только точка логотипа и знак «твой шаг».
// Ищем яркое золото в исходных стилях (без собранных bundle-*) и сверяем с разрешённым списком мест.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
const allowed = {
  'tokens-v156.css': 'определение токенов --g-amber и --g-turn',
  'frame-v160.css': 'точка «твой шаг» у текущего шага пути',
  'premium-v64.css': 'старая переменная --amber (только определение)',
  'wishframe-v157.css': 'точка логотипа в анимации «Рамка желания»',
};
const bad = [];
for (const f of readdirSync(root).filter(f => f.endsWith('.css') && !f.startsWith('bundle-') && !f.startsWith('type-'))) {
  const text = readFileSync(new URL(f, root), 'utf8');
  const hits = (text.match(/#c9a25a|var\(--g-amber\)|var\(--amber[,)]/gi) || []).length;
  if (hits && !allowed[f]) bad.push(`${f}: ${hits}`);
}
assert.deepEqual(bad, [], 'золото встречается вне логотипа и «твоего шага»: ' + bad.join('; '));
const wf = readFileSync(new URL('wishframe-v157.css', root), 'utf8');
assert.equal((wf.match(/#c9a25a|var\(--g-amber[,)]/gi) || []).length, 1, 'в «Рамке желания» золото — только точка');
console.log('ok: золото только в логотипе и знаке «твой шаг»');
