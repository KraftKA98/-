// Серверная проверка фото (gimi-image-check-v116) в настоящей среде функций локального Supabase.
// Только безвредные тестовые файлы (картинки из Pillow и текст). Запуск:
//   LOCAL_SUPABASE_DIR=… FIXTURES=папка_с_файлами node supabase/tests/image_function_local_v116_test.mjs
import { execSync, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
const DIR = process.env.LOCAL_SUPABASE_DIR || '/var/tmp/gimi-supa', FIX = process.env.FIXTURES;
const env = Object.fromEntries(execSync('npx --yes supabase@3.5.0 status -o env', { cwd: DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').map(l => l.match(/^([A-Z_]+)="(.*)"$/)).filter(Boolean).map(m => [m[1], m[2]]));
const API = env.API_URL, ANON = env.ANON_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API)) throw new Error('тест работает только с локальным Supabase');
const sql = q => execFileSync('psql', ['-X', '-At', '-q', 'postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres', '-c', q], { encoding: 'utf8' }).trim();
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 500))); };
const login = async email => (await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Local-stand-pass-1' }) })).json());
// Хранилище принимает фото только в папку существующего желания его автора: берём последнее желание вымышленного покупателя.
const row = sql(`select u.email || '|' || r.id from public.requests r join auth.users u on u.id = r.buyer_id where u.email like '%@stand.test' order by r.created_at desc limit 1`);
const other = sql(`select email from auth.users where email like 'prodavec%@stand.test' and email_confirmed_at is not null order by created_at desc limit 1`);
if (sql(`select count(*) from gimi_private.image_check_config_v116`) !== '1') throw new Error('в локальной базе нет строки настроек проверки фото (её создаёт миграция 20261212120000)');
if (!row || !other) throw new Error('сначала запусти local_supabase_v116_e2e.cjs — он создаёт вымышленных покупателя и продавца');
const [mailA, WISH] = row.split('|');
const A = await login(mailA), B = await login(other);
const H = t => ({ apikey: ANON, Authorization: 'Bearer ' + t });
const put = (t, bucket, name, bytes, type) => fetch(`${API}/storage/v1/object/${bucket}/${name}`, { method: 'POST', headers: { ...H(t), 'Content-Type': type, 'x-upsert': 'false' }, body: bytes });
const call = (t, body) => fetch(`${API}/functions/v1/gimi-image-check-v116`, { method: 'POST', headers: { ...(t ? H(t) : { apikey: ANON }), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, body: await r.json().catch(() => ({})), nosniff: r.headers.get('x-content-type-options') }));
const get = (bucket, name) => fetch(`${API}/storage/v1/object/public/${bucket}/${name}`).then(async r => ({ status: r.status, type: r.headers.get('content-type'), bytes: new Uint8Array(await r.arrayBuffer()) }));
const has = (bytes, text) => Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));
const bucket = 'hochu-request-images', name = ext => `${A.user.id}/${WISH}/${randomUUID()}.${ext}`;
const type = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

console.log('1. Настоящие картинки: проверяются, пересобираются, отмечаются в базе');
for (const [file, marker] of [['ok_exif_gps.jpg', 'Exif'], ['ok_text.png', 'tEXt'], ['ok_tail.png', null], ['ok_exif.webp', 'EXIF'], ['ok_apng_becomes_static.png', 'acTL']]) {
  const src = readFileSync(path.join(FIX, file)), ext = file.split('.').pop(), n = name(ext);
  const up = await put(A.access_token, bucket, n, src, type[ext]);
  const res = await call(A.access_token, { bucket, path: n }), after = await get(bucket, n);
  check(`${file}: загрузка ${up.status}, проверка 200, размеры определены`, up.ok && res.status === 200 && res.body.ok && res.body.width > 0 && res.nosniff === 'nosniff', { up: up.status, res });
  check(`${file}: в хранилище лежит пересобранный файл${marker ? ' без «' + marker + '»' : ' без хвоста'} с типом от сервера`, after.status === 200 && after.type === type[ext] && after.bytes.length <= src.length && (marker ? has(src, marker) && !has(after.bytes, marker) : after.bytes.length < src.length), { type: after.type, before: src.length, after: after.bytes.length });
  check(`${file}: отметка о проверке записана`, sql(`select count(*) from gimi_private.image_checks_v116 where bucket='${bucket}' and name='${n}'`) === '1');
}
console.log('2. Не картинка под видом картинки: отклоняется и удаляется');
for (const file of ['bad_text.jpg', 'bad_html.jpg', 'bad_svg.png', 'bad_gif.png', 'bad_truncated.png', 'bad_crc.png', 'bad_animated.webp', 'bad_huge_dims.png', 'bad_mismatch.png']) {
  const src = readFileSync(path.join(FIX, file)), ext = file.split('.').pop(), n = name(ext);
  const up = await put(A.access_token, bucket, n, src, type[ext]);
  const res = await call(A.access_token, { bucket, path: n }), after = await get(bucket, n);
  check(`${file}: хранилище приняло по заявленному типу (${up.status}), проверка отклонила (422), файл удалён`, up.ok && res.status === 422 && res.body.ok === false && !!res.body.message && after.status >= 400 && sql(`select count(*) from storage.objects where bucket_id='${bucket}' and name='${n}'`) === '0', { up: up.status, res, after: after.status });
}
console.log('3. Доступ к функции');
const src = readFileSync(path.join(FIX, 'ok_rgb.png')), mine = name('png');
await put(A.access_token, bucket, mine, src, 'image/png');
check('без входа — 401', (await call('', { bucket, path: mine })).status === 401);
check('чужой файл — 403, файл не тронут', (await call(B.access_token, { bucket, path: mine })).status === 403 && (await get(bucket, mine)).status === 200);
check('чужое хранилище (вложения чата) — 400', (await call(A.access_token, { bucket: 'hochu-chat-files', path: mine })).status === 400);
check('путь с выходом из папки — 400', (await call(A.access_token, { bucket, path: `${A.user.id}/../x.png` })).status === 400);
check('несуществующий файл — 404', (await call(A.access_token, { bucket, path: name('png') })).status === 404);
check('отметку о проверке нельзя поставить самому (функция базы закрыта для пользователя)', await fetch(`${API}/rest/v1/rpc/gimi_image_checked_v116`, { method: 'POST', headers: { ...H(A.access_token), 'Content-Type': 'application/json' }, body: JSON.stringify({ p_bucket: bucket, p_name: mine, p_width: 1, p_height: 1, p_bytes: 1 }) }).then(r => r.status >= 400));
console.log('4. Включённая проверка в базе: непроверенное фото к желанию не привязать');
sql(`update gimi_private.image_check_config_v116 set required = true`);
try {
  const attach = paths => fetch(`${API}/rest/v1/requests?id=eq.${WISH}`, { method: 'PATCH', headers: { ...H(A.access_token), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ image_paths: paths }) }).then(async r => ({ status: r.status, body: await r.text() }));
  const before = sql(`select array_to_json(image_paths) from public.requests where id='${WISH}'`);
  const raw = name('png'); await put(A.access_token, bucket, raw, src, 'image/png');
  const no = await attach([raw]);
  check('непроверенное фото отклонено базой', no.status >= 400 && sql(`select array_to_json(image_paths) from public.requests where id='${WISH}'`) === before, { status: no.status, body: no.body.slice(0, 300) });
  await call(A.access_token, { bucket, path: raw });
  const yes = await attach([raw]);
  check('после проверки то же фото принимается', yes.status === 200 && yes.body.includes(raw), { status: yes.status, body: yes.body.slice(0, 300) });
} finally { sql(`update gimi_private.image_check_config_v116 set required = false`); }
check('флаг обязательной проверки возвращён в «выключено»', sql(`select required from gimi_private.image_check_config_v116`) === 'f');
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
