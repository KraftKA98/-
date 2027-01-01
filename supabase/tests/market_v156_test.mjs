// ГИММИ 156: unit-тесты клиентской логики без браузера, сети и базы.
// Запуск: node supabase/tests/market_v156_test.mjs
// AUD-064 — dHash фото (market-v156.js, код между маркерами dhash-start/dhash-end);
// AUD-080 — разбор меток первого визита (gimmi-v156.js, маркеры source-start/source-end);
// AUD-056 — текст «обычно отвечает за ~N ч» (market-v156.js, replyText).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const market = readFileSync(path.join(ROOT, 'market-v156.js'), 'utf8');
const start = readFileSync(path.join(ROOT, 'gimmi-v156.js'), 'utf8');
const cut = (text, a, b) => { const i = text.indexOf(a), j = text.indexOf(b); if (i < 0 || j < i) throw Error('нет маркеров ' + a); return text.slice(i, j); };
const pluralLine = market.split('\n').find(l => l.includes('const plural ='));
const reply = market.slice(market.indexOf('function replyText'), market.indexOf('function replyChip'));
const ctx = { URLSearchParams, URL, document: { querySelector: () => null, addEventListener() {} } };
ctx.window = ctx;
vm.createContext(ctx);
// Аудит, п. 099: склонение — из ядра (gimmiCore.pluralWord), как на странице.
vm.runInContext(readFileSync(path.join(ROOT, 'core-helpers-v156.js'), 'utf8'), ctx);
vm.runInContext(cut(market, '/* dhash-start */', '/* dhash-end */') + cut(start, '/* source-start */', '/* source-end */') + pluralLine + '\n' + reply +
  ';this.api={dhashOfGray,grayGrid9x8,hamming,firstVisit,replyText};', ctx);
const { dhashOfGray, grayGrid9x8, hamming, firstVisit, replyText } = ctx.api;

let passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) passed++; else { failed++; console.log('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); } }

// Синтетическая «фотография» w×h RGBA: функция f(x,y) → яркость 0..255.
function image(w, h, f, alpha = 255) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.max(0, Math.min(255, f(x, y))), i = (y * w + x) * 4; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = alpha; }
  return a;
}
const hashOf = (w, h, f, alpha) => dhashOfGray(grayGrid9x8(image(w, h, f, alpha), w, h));
const scene = (x, y) => 128 + 90 * Math.sin(x / 7) * Math.cos(y / 11) + (x * y) % 37;
const other = (x, y) => 128 + 100 * Math.cos(x / 3 + y / 5) - ((x * 3 + y * 7) % 41);

// --- AUD-064: dHash ---
const h1 = hashOf(180, 160, scene);
check('хэш — 16 шестнадцатеричных знаков', /^[0-9a-f]{16}$/.test(h1), h1);
check('один и тот же снимок → расстояние 0', hamming(h1, hashOf(180, 160, scene)) === 0);
check('ярче на 25 → расстояние ≤ 6', hamming(h1, hashOf(180, 160, (x, y) => scene(x, y) + 25)) <= 6, hamming(h1, hashOf(180, 160, (x, y) => scene(x, y) + 25)));
const scaled = hashOf(360, 320, (x, y) => scene(x / 2, y / 2));
check('уменьшенная/увеличенная копия → расстояние ≤ 6', hamming(h1, scaled) <= 6, hamming(h1, scaled));
const diff = hamming(h1, hashOf(180, 160, other));
check('другое изображение → расстояние > 6', diff > 6, diff);
check('зеркальная копия даёт другой хэш (проверка не ложная)', hamming(h1, hashOf(180, 160, (x, y) => scene(179 - x, y))) > 0);
check('короткий массив яркости → null', dhashOfGray(new Float64Array(10)) === null);
const flat = hashOf(50, 40, () => 200);
check('однотонный снимок → нулевой хэш (сервер такие пропускает)', flat === '0000000000000000', flat);
check('прозрачная картинка считается белой', hashOf(40, 40, () => 0, 0) === '0000000000000000');
check('hamming: f и 8 → 3 бита', hamming('000000000000000f', '0000000000000008') === 3);
check('hamming: противоположные → 64', hamming('0000000000000000', 'ffffffffffffffff') === 64);
// Ручная проверка порядка битов: убывающая яркость в первой строке → первые 8 бит единицы.
const g = new Float64Array(72).fill(100); for (let x = 0; x < 9; x++) g[x] = 200 - x * 10;
check('биты идут построчно слева направо', dhashOfGray(g) === 'ff00000000000000', dhashOfGray(g));

// --- AUD-080: метки первого визита ---
const v1 = firstVisit('?utm_source=telegram&utm_medium=post&utm_campaign=zima_2027&x=1', 'https://t.me/s/channel/123?phone=79990001122', 'gimmi.ru');
check('метки UTM считываются', v1.s === 'telegram' && v1.m === 'post' && v1.c === 'zima_2027', v1);
check('от реферера остаётся только домен', v1.r === 't.me', v1);
check('в источнике нет пути и параметров реферера', !JSON.stringify(v1).includes('79990001122') && !JSON.stringify(v1).includes('/s/'));
const v2 = firstVisit('', 'https://gimmi.ru/wish/abc', 'gimmi.ru');
check('свой сайт не считается источником', v2.r === null && v2.s === null, v2);
const v3 = firstVisit('?utm_source=' + 'a'.repeat(300), 'not a url', 'gimmi.ru');
check('метка обрезается до 100 знаков', v3.s.length === 100, v3.s.length);
check('неверный реферер не ломает разбор', v3.r === null);
const v4 = firstVisit('?utm_source=%20&utm_medium=', '', 'gimmi.ru');
check('пустые метки → null', v4.s === null && v4.m === null && v4.c === null && v4.r === null, v4);
check('регистр домена не важен', firstVisit('', 'https://Yandex.RU/search', 'gimmi.ru').r === 'yandex.ru');

// --- AUD-056: текст времени ответа ---
check('меньше часа', replyText(25) === 'Обычно отвечает в течение часа', replyText(25));
check('несколько часов', replyText(185) === 'Обычно отвечает за ~3 ч', replyText(185));
check('1 час', replyText(60) === 'Обычно отвечает за ~1 ч', replyText(60));
check('двое суток → дни', replyText(60 * 50) === 'Обычно отвечает за ~2 дня', replyText(60 * 50));
check('5 дней', replyText(60 * 24 * 5) === 'Обычно отвечает за ~5 дней', replyText(60 * 24 * 5));
check('нет данных → пусто', replyText(null) === '' && replyText(-1) === '' && replyText('x') === '');

console.log(`market_v156_test: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
