// ГИММИ 164.3.57 (аудит, п. 002, вариант Б): настоящая тёмная тема вместо фильтра-негатива.
// Проверяет: на странице нет invert, тёмный файл стилей собран и подключён, фирменные пары цветов читаемы,
// генератор сохраняет каскад (сокращённые свойства, слои, обёртки @media, !important) и не трогает картинки в url().
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { buildDarkCss, darkColor, darkHex, DARK, DARK_TOKENS } from '../../scripts/dark-theme-v164.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = f => readFileSync(join(ROOT, f), 'utf8');

// 1. Фильтра-негатива на всю страницу больше нет; компенсирующих «двойных» invert — тоже.
for (const f of ['base-v164.css', 'sections-v164.css', 'look-v164.css', 'features-v164.css', 'screens-v159.css', 'late-v164.css'])
  assert.ok(!/data-theme-v78[^{]*\{[^}]*invert\(/.test(read(f)), f + ': остался invert для тёмного экрана');

// 2. Сборка подключает тёмный файл и ранний скрипт выбора темы.
const index = read('index.html');
const link = index.match(/<link rel="stylesheet" media="\(prefers-color-scheme:dark\)" data-dark-v164 href="\.\/(bundle-\d+-[0-9a-f]{10}\.css)">/);
assert.ok(link && existsSync(join(ROOT, link[1])), 'нет файла тёмной темы в index.html');
const dark = read(link[1]);
assert.ok(dark.length > 50000 && dark.includes('[data-theme-v78="dark"]'), 'тёмный файл пуст');
assert.ok(index.indexOf('data-dark-v164') < index.indexOf('</head>') && /dataset\.themeV78\s*=\s*"dark"/.test(index.slice(index.indexOf('data-dark-v164'), index.indexOf('</head>'))), 'ранний скрипт темы не в head');
assert.ok(JSON.parse(read('version.json')).assets.includes(link[1]), 'тёмный файл не в списке ресурсов выпуска (офлайн-кэш)');

// 3. Фирменная палитра: тёмные пары как на поисковых страницах и в документах; читаемость (WCAG).
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
assert.equal(darkColor('#f4f1e8'), '#0f1512', 'фон — зелёно-чёрный, не бурый');
assert.equal(darkColor('#c9a25a'), '#c9a25a', 'золото логотипа не темнеет');
assert.ok(contrast(DARK['#1b221d'], DARK['#f4f1e8']) >= 7, 'основной текст на фоне');
assert.ok(contrast(DARK['#5f6b60'], DARK['#f4f1e8']) >= 4.5, 'второстепенный текст на фоне');
assert.ok(contrast(DARK['#5f6b60'], DARK['#ffffff']) >= 4.5, 'второстепенный текст на карточке');
assert.ok(contrast(DARK['#ffffff'], DARK['#2f4a3a']) >= 4.5, 'текст основной кнопки на кнопке');
assert.ok(contrast(DARK['#2f4a3a'], DARK['#ffffff']) >= 4.5, 'зелёный текст на карточке');
// Формула для прочих цветов: светлое становится тёмным и наоборот, тёплые серые поверхности — зелёными.
const L = h => lum(h);
assert.ok(L(darkHex({ r: 240, g: 237, b: 228 })) < 0.03, 'светлая поверхность → тёмная');
assert.ok(L(darkHex({ r: 40, g: 40, b: 40 })) > 0.6, 'тёмный текст → светлый');
const warm = darkHex({ r: 240, g: 237, b: 228 }); assert.ok(parseInt(warm.slice(3, 5), 16) >= parseInt(warm.slice(1, 3), 16), 'тёплая поверхность ушла в зелёный, а не в бурый: ' + warm);
assert.match(darkColor('rgba(27,34,29,.14)'), /^rgba\(\d+,\d+,\d+,0\.14\)$/, 'прозрачность сохраняется');

// 4. Генератор сохраняет каскад.
const out = buildDarkCss([
  '@layer legacy{.a{color:#1b221d;padding:4px}.h{background:linear-gradient(#2f4a3a,#86a58c);-webkit-background-clip:text;background-clip:text;color:transparent}@media (min-width:900px){.b{border:1px solid #dce4da}}.c{color:#fff!important}.d{box-shadow:0 10px 30px rgba(0,0,0,.2),0 0 0 3px #2f4a3a}.e{background:url("data:image/svg+xml,%3Csvg fill=\'%23fff\'/%3E") no-repeat #fff}html[data-x] .f{color:#000}:root{--g-bg:#f4f1e8}html[data-theme-v78="dark"] .g{color:red}}',
  '@layer components{.k{background:var(--g-paper)}}'
]);
assert.ok(out.includes('@layer legacy{') && out.includes('@layer components{[data-theme-v78="dark"] .k{background:var(--g-paper)}'), 'копии остаются в своём слое');
assert.ok(out.includes('[data-theme-v78="dark"] .a{color:#e6ebe3}') && !/padding/.test(out), 'копируются только цветовые свойства');
assert.ok(/\.h\{background:linear-gradient\(#a9d1b4,#86a58c\);-webkit-background-clip:text;background-clip:text;color:transparent\}/.test(out), 'градиентный текст: background-clip копируется вместе с background');
assert.ok(out.includes('@media (min-width:900px){[data-theme-v78="dark"] .b{border:1px solid #2b362e}}'), 'обёртка @media сохраняется');
assert.ok(out.includes('.c{color:#161e19!important}'), '!important сохраняется');
assert.ok(/\.d\{box-shadow:0 10px 30px rgba\(0,0,0,[\d.]+\),0 0 0 3px #a9d1b4\}/.test(out), 'тень — чёрная, обводка фокуса — светлая');

// Аудит 118, п. 849: шторка и просмотр фото остаются тёмными, новую шторку числом сборка не принимает.
const shade = buildDarkCss([':root{--g-shade:rgba(20,30,24,.42);--g-photo:#17251af5;--g-photo-ink:#fff;--g-shade-page:#969891}.o{position:fixed;inset:0;background:var(--g-shade)}.a::backdrop{background:var(--g-shade,#0006)}']);
for (const [k, v] of Object.entries(DARK_TOKENS)) assert.ok(shade.includes(k + ':' + v), 'тёмное значение ' + k);
assert.ok(shade.includes('.a::backdrop{background:var(--g-shade,#0006)}'), 'запасной цвет шторки не переворачивается');
for (const bad of ['.o{position:fixed;inset:0;background:rgba(22,30,24,.42)}', '.o{inset:0;position:absolute;background:#0006}'])
  assert.throws(() => buildDarkCss([bad]), /шторка .* светлее страницы/, 'сборка пропустила светлую шторку: ' + bad);
assert.doesNotThrow(() => buildDarkCss(['.o{position:absolute;inset:0;background:rgba(255,253,248,.5)}.p{position:absolute;inset:0;background:#2f4a3a}']), 'светлая и сплошная подложки — не шторка');
// П. 852: цвет полосы прокрутки — страница и шторка, сложенные по их же токенам; поменяли шторку — поменяй и его.
const tokens = read('tokens-v156.css'), rgba = v => v[0] === '#' ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)) : v.match(/[\d.]+/g).map(Number);
for (const [page, shadeOf, mixed] of [[tokens.match(/--g-bg:(#\w+)/)[1], tokens.match(/--g-shade:(rgba\([^)]+\))/)[1], tokens.match(/--g-shade-page:(rgb\([^)]+\))/)[1]], [DARK['#f4f1e8'], DARK_TOKENS['--g-shade'], DARK_TOKENS['--g-shade-page']]]) {
  const [p, s, m] = [page, shadeOf, mixed].map(rgba);
  assert.ok(p.every((c, i) => Math.abs(c * (1 - s[3]) + s[i] * s[3] - m[i]) <= 1), `цвет полосы ${mixed} не равен странице ${page} под шторкой ${shadeOf}`);
}
assert.ok(dark.includes('--g-shade:' + DARK_TOKENS['--g-shade']), 'в собранной тёмной теме нет шторки');
assert.ok(out.includes("%23fff'/%3E\") no-repeat #161e19"), 'картинка в url() не меняется, цвет фона — меняется');
assert.ok(out.includes('html[data-theme-v78="dark"][data-x] .f{color:#e6ebe3}'), 'селектор с html получает признак у html');
assert.ok(out.includes(':root[data-theme-v78="dark"]{--g-bg:#0f1512}'), 'токены получают тёмные значения');
assert.ok(!out.includes('.g{'), 'правила, уже написанные для тёмного экрана, не копируются');

// 5. Один выбор для всех страниц: документы и поисковые страницы читают тот же ключ и без выбора следуют системе.
assert.match(read('docs.js'), /gimi-theme-v78[\s\S]*prefers-color-scheme: dark/, 'документы не следуют системе');
assert.match(read('theme-static-v164.js'), /gimi-theme-v78/);
assert.ok(read('category/avto/index.html').includes('theme-static-v164.js'), 'поисковые страницы не подключают общий выбор темы');
assert.match(read('seo.css'), /html\[data-theme=dark\]\{--bg:#0f1512/);
console.log('dark_v164: ok');
