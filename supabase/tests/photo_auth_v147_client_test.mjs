// ГИММИ v147: клиентская часть проверки фото (photo-auth-v147.js). Запуск: node supabase/tests/photo_auth_v147_client_test.mjs
// Проверяет: браузерный расчёт отпечатка совпадает с серверным; тексты пометок; ссылки покупателю не попадают; разбор списков доменов.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { phash, signature } from '../functions/gimi-photo-auth-v147/photo-core.mjs';
const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const jpeg = require('jpeg-js');
const src = readFileSync(join(here, '../../photo-auth-v147.js'), 'utf8');
const mod = { exports: {} }; new Function('module', src)(mod); const core = mod.exports;
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('НЕ ПРОЙДЕНО: ' + name + (extra ? ' — ' + extra : '')); } };

const dir = join(here, 'fixtures/photo-v147');
for (const file of readdirSync(dir).filter(f => f.endsWith('.jpg'))) {
  const img = jpeg.decode(readFileSync(join(dir, file)), { useTArray: true, formatAsRGBA: true });
  const p = core.printOfPixels(img.data, img.width, img.height);
  ok('отпечаток в браузере = на сервере: ' + file, p && p.hash === phash(img.data, img.width, img.height) && p.sig === signature(img.data, img.width, img.height));
}
ok('слишком маленькая картинка — без отпечатка', core.printOfPixels(new Uint8Array(16), 2, 2) === null);

const buyer = l => core.view({ level: l, kind: l === 'web' ? 'shop' : l === 'ads' ? 'ad' : '' }, false), seller = l => core.view({ level: l, kind: '' }, true);
ok('зелёная: «Своё фото», без кнопок', buyer('own').title === 'Своё фото' && !buyer('own').ask && !buyer('own').report);
ok('жёлтая: заголовок и текст из задания', buyer('web').title === 'Фото есть в интернете' && buyer('web').text.startsWith('Возможно, это фото производителя или с другого сайта. Попроси продавца сфотографировать товар сейчас'));
ok('жёлтая: показан только тип источника', /магазин или производитель/.test(buyer('web').text) && !/https?:|\.ru/.test(buyer('web').text));
ok('оранжевая: заголовок', buyer('ads').title === 'Фото найдено в чужом объявлении' && buyer('ads').ask && !buyer('ads').report);
ok('красная: заголовок, «Попросить фото» и «Пожаловаться»', buyer('dup').title === 'Это фото уже использовал другой продавец на ГИММИ' && buyer('dup').ask && buyer('dup').report);
ok('в пояснениях сказано, что это не обязательно обман', ['web', 'ads', 'dup'].every(l => /не обязательно|не значит/i.test(buyer(l).why)));
ok('продавцу: подсказка и «Заменить фото», без «Попросить фото»', seller('web').replace && !seller('web').ask && seller('web').text === 'Это фото найдено в интернете. Покупатели больше доверяют оригинальным снимкам. Добавь своё фото товара.');
ok('продавцу при повторе — свой текст', seller('dup').text.startsWith('Это фото уже использовал другой продавец на ГИММИ.') && seller('dup').replace && !seller('dup').report);
ok('продавцу зелёная — без замены', !seller('own').replace);
ok('неизвестный уровень — без пометки', core.view({ level: 'x' }, false) === null && core.view(null, false) === null);
ok('из нескольких фото берётся самая серьёзная пометка', core.worst([null, { level: 'web' }, { level: 'dup' }, { level: 'own' }]).level === 'dup' && core.worst([null, undefined]) === null);
ok('текст просьбы — как в задании', core.ASK === 'Сфотографируйте, пожалуйста, товар рядом с листком, где написано „ГИММИ“ и сегодняшняя дата');
ok('списки доменов: чистка и отсев мусора', JSON.stringify(core.domains('https://www.Avito.ru/moskva\nyoula.ru, мусор; drom.ru avito.ru <script>')) === JSON.stringify(['avito.ru', 'youla.ru', 'drom.ru']));
ok('в файле нет адресов Яндекса и ключей: поиск идёт только с сервера', !/searchapi|Api-Key|service_role/i.test(src));
console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
