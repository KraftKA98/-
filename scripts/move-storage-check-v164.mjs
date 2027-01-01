// MIG-018: четыре действия с файлами на новой площадке — открыть, открыть закрытое по временной ссылке, загрузить, удалить.
// Запускать только на пробной копии и с пробным человеком: скрипт создаёт две маленькие картинки и сам их удаляет.
//   TARGET=https://новый-сервер KEY=<публичный ключ> TOKEN=<ключ входа пробного человека> WISH=<номер его открытого желания> \
//     node scripts/move-storage-check-v164.mjs
// Действующий сервер (адрес из config.js) скрипт отклоняет. Ключи и адреса файлов не печатаются.
import { readFileSync } from 'node:fs';
const { TARGET = '', KEY = '', TOKEN = '', WISH = '' } = process.env, stop = text => { console.error(text); process.exit(2); };
if (!TARGET || !KEY || !TOKEN || !/^[0-9a-f-]{36}$/i.test(WISH)) stop('Нужны переменные TARGET, KEY, TOKEN и WISH — описание в начале файла.');
const base = new URL(TARGET).origin, live = readFileSync(new URL('../config.js', import.meta.url), 'utf8').match(/supabaseUrl:\s*'(https:\/\/[^'/]+)/)[1];
if (base === live) stop('Это действующий сервер сайта — проверка на нём запрещена.');
let who = '';
try { who = JSON.parse(Buffer.from(TOKEN.split('.')[1], 'base64url')).sub; } catch { /* ignore: об этом скажем строкой ниже */ }
if (!/^[0-9a-f-]{36}$/i.test(who || '')) stop('TOKEN не похож на ключ входа человека.');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), id = () => crypto.randomUUID();
const mine = { apikey: KEY, Authorization: 'Bearer ' + TOKEN };
const http = async (path, init = {}) => { const r = await fetch(base + '/storage/v1/' + path, { ...init, signal: AbortSignal.timeout(20000), cache: 'no-store' }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };
let bad = 0;
const check = (name, ok, r) => { if (!ok) bad++; console.log((ok ? 'ok    ' : 'ОТКАЗ ') + name + (ok ? '' : ' — ответ ' + r.status)); };
const same = r => r.status === 200 && r.body.equals(PNG), denied = r => [400, 401, 403, 404].includes(r.status);
const open = { bucket: 'hochu-request-images', path: `${who}/${WISH}/${id()}.png` }, closed = { bucket: 'gimi-corp-files-v145', path: `${who}/${id()}/${id()}.png` };
let link = '';
for (const f of [open, closed]) {
  const r = await http(`object/${f.bucket}/${f.path}`, { method: 'POST', headers: { ...mine, 'Content-Type': 'image/png' }, body: PNG });
  f.up = r.status === 200; check('загрузка: ' + (f === open ? 'фото желания' : 'закрытый файл'), f.up, r);
}
let r = await http(`object/public/${open.bucket}/${open.path}?t=${id()}`); check('открытое фото видно гостю', same(r), r);
r = await http(`object/public/${closed.bucket}/${closed.path}`); check('закрытый файл гостю не отдаётся', denied(r), r);
r = await http(`object/sign/${closed.bucket}/${closed.path}`, { method: 'POST', headers: { ...mine, 'Content-Type': 'application/json' }, body: '{"expiresIn":60}' });
try { link = JSON.parse(r.body).signedURL || ''; } catch { /* ignore: ссылки нет — следующая проверка это покажет */ }
if (link) r = await http(link.replace(/^\/?(storage\/v1\/)?/, ''));
check('закрытый файл открывается по временной ссылке', !!link && same(r), r);
for (const f of [open, closed]) if (f.up) { r = await http(`object/${f.bucket}`, { method: 'DELETE', headers: { ...mine, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [f.path] }) }); check('удаление: ' + (f === open ? 'фото желания' : 'закрытый файл'), r.status === 200, r); }
r = await http(`object/public/${open.bucket}/${open.path}?t=${id()}`); check('удалённое фото больше не открывается', denied(r), r);
if (link) { r = await http(link.replace(/^\/?(storage\/v1\/)?/, '')); check('временная ссылка на удалённый файл не работает', denied(r), r); }
console.log(bad ? `Не прошло: ${bad}. Переключать сайт нельзя.` : 'Файлы на новой площадке работают.');
process.exit(bad ? 1 : 0);
