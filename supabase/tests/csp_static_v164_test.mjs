// ГИММИ 164.3.56 (аудит, п. 135): у статических страниц (документы, поисковые страницы, «Продавцам», «Бизнесу»)
// есть своя политика безопасности содержимого без 'unsafe-inline' для скриптов; встроенных исполняемых скриптов
// и обработчиков on…= на них нет. Заодно: значки разделов страницы «Бизнесу» на месте (генератор читает ui-icons.js).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const ROOT = new URL('../../', import.meta.url).pathname;
const docs = JSON.parse(readFileSync(join(ROOT, 'docs-src/docs.json'), 'utf8')).docs.map(d => d.slug + '.html').concat('docs.html');
const walk = dir => existsSync(join(ROOT, dir)) ? readdirSync(join(ROOT, dir)).flatMap(f => statSync(join(ROOT, dir, f)).isDirectory() ? walk(dir + '/' + f) : f.endsWith('.html') ? [dir + '/' + f] : []) : [];
const pages = [...docs.filter(f => existsSync(join(ROOT, f))), ...['category', 'guide', 'prodavcam', 'biznesu', 'wish'].flatMap(walk)];
assert.ok(pages.length >= 40, 'страниц меньше ожидаемого: ' + pages.length);

const bad = [];
for (const f of pages) {
  const html = readFileSync(join(ROOT, f), 'utf8');
  const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) || [])[1];
  if (!csp) { bad.push(f + ': нет политики'); continue; }
  const script = (csp.match(/script-src([^;]*)/) || [])[1] || '';
  if (/unsafe-inline|unsafe-eval/.test(script)) bad.push(f + ': script-src разрешает встроенный код');
  if (!/object-src 'none'/.test(csp) || !/base-uri 'self'/.test(csp)) bad.push(f + ': нет object-src/base-uri');
  if (html.indexOf('Content-Security-Policy') > html.indexOf('<script')) bad.push(f + ': политика стоит после первого скрипта');
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)) if (!/type="application\/ld\+json"/.test(m[1])) bad.push(f + ': встроенный исполняемый скрипт');
  if (/<[a-z][^>]*\son[a-z]+=/i.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) bad.push(f + ': обработчик on…= в разметке');
}
assert.deepEqual(bad, [], bad.slice(0, 10).join('\n'));

const biz = readFileSync(join(ROOT, 'biznesu/index.html'), 'utf8');
const items = [...biz.matchAll(/<li><span aria-hidden="true">(.*?)<\/span>/g)];
assert.ok(items.length >= 4 && items.every(m => m[1].startsWith('<svg')), 'на странице «Бизнесу» пропали значки разделов');
console.log(`ok: ${pages.length} статических страниц со строгой политикой; значки «Бизнесу» на месте`);

// 164.3.58 (аудит, п. 010): обложка «Продавцам» — фирменная (тот же шаблон, что «Бизнесу»), 1200×630.
const cover = readFileSync(join(ROOT, 'prodavcam/cover.png'));
assert.ok(cover.equals(readFileSync(join(ROOT, 'icon/og-prodavcam.png'))), 'prodavcam/cover.png не совпадает с icon/og-prodavcam.png');
assert.deepEqual([cover.readUInt32BE(16), cover.readUInt32BE(20)], [1200, 630], 'размер обложки «Продавцам» не 1200×630');
