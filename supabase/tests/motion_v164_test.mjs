// ГИММИ 164.3.26 (аудит, п. 068): короткие переходы (до 0,45 с) задаются токенами движения из tokens-v156.css —
// --motion-fast / --motion-base / --motion-slow. Задержки и «почти нули» короче 0,1 с и долгие (от 0,5 с: полосы прогресса, плавные заливки) остаются числами.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('../../', import.meta.url);
const skip = new Set(['docs.css', 'seo.css', 'tokens-v156.css']); // отдельные страницы без токенов и сами токены
const bad = [];
for (const f of readdirSync(root).filter(f => f.endsWith('.css') && !f.startsWith('bundle-') && !f.startsWith('type-') && !skip.has(f))) {
  const text = readFileSync(new URL(f, root), 'utf8');
  for (const m of text.matchAll(/transition(?:-duration)?\s*:([^;}]*)/g))
    for (const d of m[1].matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)) {
      const sec = d[2] === 'ms' ? Number(d[1]) / 1000 : Number(d[1]);
      if (sec >= 0.1 && sec < 0.5) bad.push(`${f}: ${d[0]}`);
    }
}
assert.deepEqual(bad, [], 'короткие переходы без токенов движения: ' + bad.slice(0, 10).join('; '));
const tokens = readFileSync(new URL('tokens-v156.css', root), 'utf8');
for (const t of ['--motion-fast', '--motion-base', '--motion-slow', '--ease-out', '--ease-spring']) assert.ok(tokens.includes(t + ':'), 'нет токена ' + t);
console.log('ok: переходы — через токены движения');
