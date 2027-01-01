// MIG-012: собрать две страницы переезда с настоящими адресами. Сами по себе они никуда не публикуются (deploy/ на сайт не идёт).
//   node scripts/move-pages-v164.mjs <папка> <старый адрес> <новый адрес>
// Получится <папка>/old — для прежнего адреса, <папка>/new — положить в корень нового сайта. Порядок — docs/move.md.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [out, was, now] = process.argv.slice(2), here = fileURLToPath(new URL('../deploy/move/', import.meta.url));
const address = text => { const u = new URL(text); if (!(u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname)) || u.search || u.hash || !u.pathname.endsWith('/')) throw Error('Нужен адрес https://…/ с косой чертой в конце: ' + text); return u.href; };
if (!out || !was || !now) { console.error('Нужны: папка, старый адрес, новый адрес'); process.exit(2); }
const OLD = address(was), NEW = address(now);
if (new URL(OLD).origin === new URL(NEW).origin) throw Error('Старый и новый адрес — один и тот же сайт: браузер и так видит черновики');
if (existsSync(out)) throw Error('Папка уже есть: ' + out);
cpSync(here, out, { recursive: true, filter: file => !file.endsWith('README.md') });
for (const [dir, name] of [['old', 'index.html'], ['new/zabrat', 'index.html']]) {
  const file = join(out, dir, name);
  writeFileSync(file, readFileSync(file, 'utf8').replaceAll('%NEWTEXT%', decodeURI(NEW).replace(/^https?:\/\/|\/$/g, '')).replaceAll('%NEW%', NEW).replaceAll('%OLD%', OLD));
  cpSync(join(out, 'move.css'), join(out, dir, 'move.css'));
}
console.log(`Готово: ${out}/old — для ${OLD}, ${out}/new — в корень ${NEW}`);
