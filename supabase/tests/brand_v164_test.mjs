// ГИММИ 164.3.72 (аудит, п. 017): правила фирменного стиля brand.html не расходятся с сайтом —
// коды цветов и контраст те же, что в tokens-v156.css, файлы для скачивания на месте, обложки нужного размера.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url), text = f => readFileSync(new URL(f, root), 'utf8');
const page = text('brand.html'), tokens = text('tokens-v156.css');

const links = html => [...html.matchAll(/<link rel="stylesheet"[^>]*href="\.\/(bundle-[^"]+)"/g)].map(m => m[1]);
assert.deepEqual(links(page), links(text('index.html')), 'brand.html и сайт подключают одни и те же стили');
assert.match(page, /<meta name="robots" content="noindex,nofollow">/, 'страница закрыта от поиска');

const light = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return ((x + 0.05) / (y + 0.05)).toFixed(1).replace('.', ','); };
const BACK = { '--g-danger': '#fdecea' }; // остальные цвета стоят на фоне страницы
const swatches = [...page.matchAll(/class="swatch" style="background:(#[0-9a-f]{6})"><\/div><figcaption><span class="name">([^<]+)<\/span><code>(#[0-9a-f]{6}) · (--g-[\w-]+)(?: · ([\d,]+))?<\/code>/g)];
assert.equal(swatches.length, 10, 'образцов цвета десять');
for (const [, shown, name, code, token, ratio] of swatches) {
  assert.equal(shown, code, name + ': образец и код совпадают');
  assert.ok(new RegExp(token + ':' + code + ';').test(tokens), name + ': код ' + code + ' не равен ' + token);
  if (ratio) assert.equal(contrast(code, BACK[token] || '#f4f1e8'), ratio, name + ': контраст');
}
assert.ok(page.includes('там контраст 5,6') && contrast('#c9a25a', '#1f3327') === '5,6', 'контраст золота на лесном');

for (const [, file] of page.matchAll(/(?:src|href)="\.\/([\w./-]+)"/g)) assert.ok(existsSync(new URL(file, root)), 'нет файла ' + file);
for (const [, file, w, h] of page.matchAll(/src="\.\/(icon\/[\w-]+\.png)" width="(\d+)" height="(\d+)"/g)) {
  const png = readFileSync(new URL(file, root));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(w), Number(h)], file + ': размер');
}
assert.ok(!/(?<![а-яё])(вы|вам|вас|ваш[а-яё]*)(?![а-яё])/i.test(page.replace('там «вы»', '')), 'правила сами обращаются на «ты»');
console.log('ok: правила фирменного стиля совпадают с сайтом');
