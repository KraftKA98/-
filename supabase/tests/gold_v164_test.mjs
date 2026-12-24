// ГИММИ 164.3.18 (аудит, п. 020): золото #c9a25a — только точка логотипа и знак «твой шаг».
// Ищем яркое золото в исходных стилях (без собранных bundle-*) и сверяем с разрешённым списком мест.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
// 164.3.67 (п. 027): стили собраны в тематические файлы; место определяем по разделу «===== имя =====» внутри файла.
const allowed = {
  'tokens-v156.css': 'определение токенов --g-amber и --g-turn',
  'frame-v160': 'точка «твой шаг» у текущего шага пути',
  'premium-v64': 'старая переменная --amber (только определение)',
  'wishframe-v157': 'точка логотипа в анимации «Рамка желания»',
};
const GOLD = /#c9a25a|var\(--g-amber[,)]|var\(--amber[,)]/gi;
const bad = []; let frame = null;
for (const f of readdirSync(root).filter(f => f.endsWith('.css') && !f.startsWith('bundle-'))) {
  const parts = readFileSync(new URL(f, root), 'utf8').split(/\/\* ===== (.+?) ===== \*\//);
  for (let i = 0; i < parts.length; i += 2) {
    const place = i ? parts[i - 1] : f, hits = (parts[i].match(GOLD) || []).length;
    if (place === 'wishframe-v157') frame = hits;
    if (hits && !allowed[place]) bad.push(`${f} → ${place}: ${hits}`);
  }
}
assert.deepEqual(bad, [], 'золото встречается вне логотипа и «твоего шага»: ' + bad.join('; '));
assert.equal(frame, 1, 'в «Рамке желания» золото — только точка');
console.log('ok: золото только в логотипе и знаке «твой шаг»');
