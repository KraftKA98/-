// Новый аудит, п. 536: фоновая досчитка отпечатков фото — нечитаемые снимки не останавливают проверку новых.
// Досчитка — настоящая (runSweep и checkFull из photo-core.mjs), база — стенд, хранилище — подставное (путь → байты).
// Сценарий из аудита: восемь старых нечитаемых фото и два одинаковых снимка у разных продавцов.
//   STAND_DB=<стенд> node supabase/tests/photo_sweep_v164_test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { checkFull, runSweep } from '../functions/gimi-photo-auth-v147/photo-core.mjs';
const require = createRequire(import.meta.url), jpeg = require('jpeg-js'), { decode: decodePng, encode: encodePng } = require('fast-png');
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const decode = (bytes, format) => { if (format === 'jpeg') return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true }); const p = decodePng(bytes); return { data: p.data, width: p.width, height: p.height }; };
const fixture = name => new Uint8Array(readFileSync(new URL('./fixtures/photo-v147/' + name + '.jpg', import.meta.url)));
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3]);
const FLAT = encodePng({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 4).fill(255), channels: 4 });
const SERVICE = `select set_config('request.jwt.claims', '{"role":"service_role"}', false);`;
const sqlOf = (name, a) => `select public.${name}(${Object.entries(a).map(([k, v]) => `${k} => ${v === null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? v : typeof v === 'object' ? q(JSON.stringify(v)) + '::jsonb' : q(v)}`).join(', ')})`;
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const TOKEN = admin('select sweep_token from gimi_v147_private.settings');
// Хранилище: путь → байты; down — «хранилище не отвечает».
const store = new Map(), loads = []; let down = false, noJournal = false;
const db = { async rpc(name, a) { if (noJournal && name === 'gimmi_photo_miss') throw new Error('gimmi_photo_miss: 404'); return JSON.parse(admin(SERVICE + ' ' + sqlOf(name, a)).split('\n').pop()); } };
const download = async (bucket, path) => { loads.push(path); if (down) return { reason: 'storage' }; const bytes = store.get(path); return bytes ? { bytes } : { reason: 'download' }; };
const sweep = async () => { loads.length = 0; return await runSweep({ token: TOKEN, db, download, limit: 8, check: (bucket, path, bytes, print, silent) => checkFull({ bucket, path, bytes, clientPrint: print, db, decode, silent, fetcher: async () => { throw new Error('сети нет'); } }) }); };
const put = (bucket, path, bytes, age = '0') => { store.set(path, bytes); force(`insert into storage.objects (bucket_id, name, created_at, updated_at) values (${q(bucket)}, ${q(path)}, now() - interval ${q(age)}, now() - interval ${q(age)})`); };
const miss = path => admin(`select coalesce((select tries || ':' || reason from gimi_v147_private.misses where path = ${q(path)}), '')`);

admin('delete from gimi_v147_private.misses; delete from gimi_v147_private.prints; delete from gimi_v147_private.marks');
force('delete from public.offer_images; update public.requests set image_paths = \'{}\'');
const buyer = mkUser('buyer'), s1 = mkUser('seller1'), s2 = mkUser('seller2');
// Восемь желаний недельной давности с фото, которое сервер прочитать не может.
const old = [];
for (let i = 0; i < 8; i++) {
  const path = `${buyer}/old-${i}.webp`; old.push(path); put('hochu-request-images', path, WEBP, '7 days');
  force(`insert into public.requests (buyer_id, title, description, category, city, budget, image_paths, created_at) values (${q(buyer)}, ${q('Старое желание ' + i)}, '', 'Мебель', 'Казань', 5000, array[${q(path)}], now() - interval '7 days' + interval '${i} minutes')`);
}
const wish = force(`insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer)}, 'Ищу диван', '', 'Мебель', 'Казань', 30000) returning id`).split('\n')[0];
const offer = (seller, price) => force(`insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller)}, ${price}, 'Есть в наличии') returning id`).split('\n')[0];
const o1 = offer(s1, 20000), o2 = offer(s2, 21000);
const photo = (seller, off, name, bytes, age = '0') => { const path = `${seller}/${off}/${name}`; put('hochu-offer-images', path, bytes, age); force(`insert into public.offer_images (offer_id, path, created_at) values (${q(off)}, ${q(path)}, now() - interval ${q(age)})`); return path; };
const p1 = photo(s1, o1, 'a.jpg', fixture('scene1-same'), '2 minutes'), p2 = photo(s2, o2, 'b.jpg', fixture('scene1-small'), '1 minute');

console.log('1. Восемь старых нечитаемых фото и два одинаковых снимка у разных продавцов');
const queue = db.rpc('gimi_photo_pending_v147', { p_token: TOKEN, p_limit: 8 });
const items = (await queue).items;
check('в очереди первыми — фото предложений за последние двое суток', items.length === 8 && items[0].path === p1 && items[1].path === p2 && items[0].silent === false && items.slice(2).every(x => x.bucket === 'hochu-request-images' && x.silent === true), items.map(x => x.path));
let r = await sweep();
check('первый проход: обработано 2, пропущено 6 с причиной', r.ok && r.done === 2 && r.skipped.format === 6 && Object.keys(r.skipped).length === 1 && r.left === 6, r);
check('пометка «такое фото уже есть у другого продавца» появилась после первого прохода',
  admin(`select level || ':' || (match_path = ${q(p1)}) || ':' || silent from gimi_v147_private.marks where path = ${q(p2)}`) === 'dup:true:false' && admin('select count(*) from gimi_v147_private.prints') === '2');
check('неудача записана: причина и число попыток', miss(old[0]) === '1:format' && admin(`select count(*) from gimi_v147_private.misses where tries = 1 and reason = 'format'`) === '6');
const total = new Map(); const count = () => loads.forEach(p => total.set(p, (total.get(p) || 0) + 1)); count();
const passes = [];
for (let i = 0; i < 5; i++) { r = await sweep(); count(); passes.push(loads.length + '/' + r.done); }
check('следующие проходы: каждое нечитаемое фото скачано не больше трёх раз, дальше — ничего', passes.join(' ') === '8/0 8/0 2/0 0/0 0/0' && old.every(p => total.get(p) === 3) && total.get(p1) === 1 && total.get(p2) === 1, [passes, [...total.values()]]);
check('после трёх попыток фото уходит из очереди', (await db.rpc('gimi_photo_pending_v147', { p_token: TOKEN, p_limit: 8 })).items.length === 0 && admin(`select count(*) from gimi_v147_private.misses where tries = 3`) === '8');

console.log('2. Новое фото проверяется сразу, старые не мешают');
const o3 = offer(mkUser('seller3'), 22000), s3 = admin(`select seller_id from public.offers where id = ${q(o3)}`);
const p3 = photo(s3, o3, 'c.jpg', fixture('scene1-bright'));
r = await sweep();
check('новое фото третьего продавца: один файл скачан, обработано 1, пометка есть', loads.length === 1 && loads[0] === p3 && r.done === 1 && r.left === 0 && admin(`select level from gimi_v147_private.marks where path = ${q(p3)}`) === 'dup', [loads, r]);

console.log('3. Задача диспетчера не зовёт функцию впустую');
admin(`create table if not exists public.t_net_sweep (id bigint generated always as identity, url text);
  create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into public.t_net_sweep (url) values ($1) returning id $$`);
const calls = () => Number(admin('select count(*) from public.t_net_sweep'));
admin('select gimi_v147_private.sweep()');
check('проверять нечего — вызова нет', calls() === 0);
const p4 = photo(s1, o1, 'flat.png', FLAT);
admin('select gimi_v147_private.sweep()');
check('свежее фото без отпечатка — вызов есть', calls() === 1);
r = await sweep(); const first = { ...r.skipped }; await sweep(); r = await sweep();
admin('select gimi_v147_private.sweep()');
check('однотонное фото: три попытки с причиной flat, после этого задача функцию не зовёт', first.flat === 1 && miss(p4) === '3:flat' && calls() === 1 && r.done === 0, [first, miss(p4), calls()]);

console.log('4. Файл заменили, сбой хранилища, старая база');
store.set(p4, fixture('scene2-same'));
force(`update storage.objects set updated_at = now() + interval '1 second' where name = ${q(p4)}`);
check('файл заменили — фото снова в очереди', (await db.rpc('gimi_photo_pending_v147', { p_token: TOKEN, p_limit: 8 })).items.map(x => x.path).join() === p4);
r = await sweep();
admin('select gimi_v147_private.sweep()');
check('заменённый файл прочитан: отпечаток есть, запись о неудаче убрана', r.done === 1 && miss(p4) === '' && admin(`select count(*) from gimi_v147_private.prints where path = ${q(p4)}`) === '1', [r, miss(p4)]);
const p5 = photo(s2, o2, 'd.jpg', fixture('iphoneA-same'));
down = true; await sweep(); await sweep(); r = await sweep(); down = false;
check('хранилище не ответило трижды: причина storage, фото ждёт', r.skipped.storage === 1 && miss(p5) === '3:storage' && (await sweep()).done === 0 && loads.length === 0, [r, miss(p5)]);
admin(`update gimi_v147_private.misses set last_at = now() - interval '25 hours' where path = ${q(p5)}`);
r = await sweep();
check('через сутки фото после сбоя хранилища проверяется снова', r.done === 1 && loads.join() === p5, [r, loads]);
const p6 = photo(s2, o2, 'e.webp', WEBP);
noJournal = true; r = await sweep(); noJournal = false;
check('база без журнала неудач (функция выложена раньше миграции): проход не падает', r.ok && r.done === 0 && r.skipped.format === 1 && miss(p6) === '', r);

console.log('5. Запись неудачи — только сервер с токеном досчитки');
const before = admin(`select md5(string_agg(m::text, ';' order by path)) from gimi_v147_private.misses m`);
const call = sqlOf('gimmi_photo_miss', { p_token: TOKEN, p_bucket: 'hochu-offer-images', p_path: p6, p_reason: 'format' });
const asUser = run(s2, call), asGuest = run(null, call);
check('продавцу и гостю функция закрыта', !asUser.ok && asUser.err === 'permission denied for function gimmi_photo_miss' && !asGuest.ok && asGuest.err === 'permission denied for function gimmi_photo_miss', [asUser, asGuest]);
const wrong = await db.rpc('gimmi_photo_miss', { p_token: 'не-тот-токен', p_bucket: 'hochu-offer-images', p_path: p6, p_reason: 'format' });
const alien = await db.rpc('gimmi_photo_miss', { p_token: TOKEN, p_bucket: 'avatars', p_path: p6, p_reason: 'format' });
const ghost = await db.rpc('gimmi_photo_miss', { p_token: TOKEN, p_bucket: 'hochu-offer-images', p_path: s2 + '/нет-такого.jpg', p_reason: 'format' });
check('неверный токен, чужая папка и несуществующий файл: отказ, в базе ничего не изменилось',
  wrong.ok === false && alien.reason === 'bad_input' && ghost.reason === 'not_found' && admin(`select md5(string_agg(m::text, ';' order by path)) from gimi_v147_private.misses m`) === before, [wrong, alien, ghost]);
const good = await db.rpc('gimmi_photo_miss', { p_token: TOKEN, p_bucket: 'hochu-offer-images', p_path: p6, p_reason: 'DROP TABLE; длинная причина с именем файла' });
check('то же действие с верным токеном записывает попытку; посторонний текст причины не сохраняется', good.ok && good.tries === 1 && good.gave_up === false && miss(p6) === '1:error', [good, miss(p6)]);

console.log('6. Модератор видит, сколько фото не читается и почему');
admin(`insert into public.hochu_admins (user_id) values (${q(s1)}) on conflict do nothing`);
const info = JSON.parse(run(s1, `select public.gimi_photo_admin_v147('settings')`).out);
check('в настройках: число нечитаемых фото и причины', info.unreadable === 8 && info.misses.format === 8 && Number(info.prints) === 5, info);
force(`delete from storage.objects where name = ${q(old[0])}`);
admin('select gimi_v147_private.sweep()');
check('файл удалён — запись о неудаче уходит вместе с ним; правило удаления данных цело', miss(old[0]) === '' && admin('select count(*) from gimmi_core.deletion_gaps()') === '0'
  && admin(`select has_table_privilege('authenticated', 'gimi_v147_private.misses', 'select')::text || has_table_privilege('anon', 'gimi_v147_private.misses', 'select')`) === 'falsefalse');
admin('drop table if exists public.t_net_sweep');
console.log(`\nДосчитка отпечатков фото: пройдено ${passed}, не пройдено ${failed}${failed ? ' — ' + fails.join(' | ') : ''}`);
process.exit(failed ? 1 : 0);
