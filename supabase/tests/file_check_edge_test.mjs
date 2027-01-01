// ГИММИ (новый аудит, пп. 561, 562): серверная функция gimi-image-check-v116 целиком — с файлами спора, документов
// сделки, компании и ленты. Функция запускается в Deno (npx deno@2.9.6, как в deno-check-v164.mjs), а вместо Supabase
// ей отвечает маленький сервер в этом же файле: вход, вопрос базе «чей файл», хранилище. Данных пользователей нет.
// Запуск: node supabase/tests/file_check_edge_test.mjs   (нужна сеть для первой загрузки Deno и supabase-js)
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MOCK = Number(process.env.PORT || 9280), FN = MOCK + 1;
const path = rel => fileURLToPath(new URL(rel, import.meta.url));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)))); };

/* Образцы: картинки из самопроверки функции; к JPEG дописан блок EXIF с меткой, которую легко найти. */
const samples = Object.fromEntries([...readFileSync(path('../functions/gimi-image-check-v116/selftest.mjs'), 'utf8').matchAll(/^\s+(png|jpeg|webp): "([^"]+)"/gm)].map(m => [m[1], Buffer.from(m[2], 'base64')]));
const MARK = 'GIMMIPHONE-X1 N56.50.20 E60.36.20';
const exif = Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0', 'latin1'), Buffer.from(MARK, 'latin1'), Buffer.alloc(8)]);
const PHOTO = Buffer.concat([samples.jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif, samples.jpeg.subarray(2)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1024, 32), Buffer.from('%%EOF\n')]);
const U = n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const ME = U(1), OTHER = U(2), DEAL = U(10), REQ = U(11);

/* ---------- Supabase «понарошку» ---------- */
const store = new Map(), owners = new Map(), log = [];
let noMark = false, ownedBroken = false, storeDown = '', storeHang = ''; /* п. 538: хранилище отвечает ошибкой или молчит на чтении (get) или записи (put) */
const put = (bucket, name, bytes, owner = ME) => { store.set(bucket + '/' + name, { bytes: Buffer.from(bytes), type: 'application/octet-stream' }); owners.set(bucket + '/' + name, owner); };
const body = req => new Promise(resolve => { const parts = []; req.on('data', c => parts.push(c)); req.on('end', () => resolve(Buffer.concat(parts))); });
const mock = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname), raw = await body(req);
  const json = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  const service = /^Bearer service-key$/.test(req.headers.authorization || '') || req.headers.apikey === 'service-key';
  if (p === '/auth/v1/user') { const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); return t === 'token-me' ? json(200, { id: ME, aud: 'authenticated', role: 'authenticated', email: 'me@test.local' }) : json(401, { message: 'invalid JWT' }); }
  if (!service && p !== '/rest/v1/rpc/gimi_mfa_status_v144') return json(401, { message: 'нужен служебный ключ' });
  const rpc = p.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (rpc) {
    const args = JSON.parse(raw.toString() || '{}'); log.push({ rpc: rpc[1], args });
    if (rpc[1] === 'gimmi_file_owned') return ownedBroken ? json(404, { code: 'PGRST202', message: 'Could not find the function' }) : json(200, owners.get(args.p_bucket + '/' + args.p_name) === args.p_user);
    if (rpc[1] === 'gimi_mfa_status_v144') { log.pop(); return json(200, { ok: true }); } /* п. 858: второй шаг не включён */
    if (rpc[1] === 'gimmi_file_checked') return noMark ? json(404, { code: 'PGRST202', message: 'Could not find the function' }) : json(200, true);
    if (rpc[1] === 'gimi_image_lock_v133') return json(200, true);
    if (rpc[1] === 'gimi_image_mark_v133') return json(200, null);
    return json(404, { message: 'нет такой функции' });
  }
  const obj = p.match(/^\/storage\/v1\/object\/([^/]+)(?:\/(.+))?$/);
  if (obj && storeDown === req.method) { log.push({ down: req.method }); return json(503, { message: 'Service Unavailable' }); }
  if (obj && storeHang === req.method) { log.push({ hang: req.method }); return; /* ответа нет: соединение закроется вместе с тестом */ }
  if (obj && req.method === 'GET') { const f = store.get(obj[1] + '/' + obj[2]); log.push({ get: obj[1] + '/' + obj[2] }); if (!f) return json(404, { message: 'not found' }); res.writeHead(200, { 'content-type': f.type }); return res.end(f.bytes); }
  if (obj && req.method === 'POST') {
    /* supabase-js шлёт двоичные данные как есть; форма — только для Blob и File */
    log.push({ put: obj[1] + '/' + obj[2], upsert: req.headers['x-upsert'], type: req.headers['content-type'], cache: req.headers['cache-control'] });
    if (req.headers['x-upsert'] !== 'true' && store.has(obj[1] + '/' + obj[2])) return json(409, { message: 'exists' });
    store.set(obj[1] + '/' + obj[2], { bytes: raw, type: req.headers['content-type'] });
    return json(200, { Key: obj[1] + '/' + obj[2], Id: 'x' });
  }
  if (obj && req.method === 'DELETE') { const { prefixes = [] } = JSON.parse(raw.toString() || '{}'); for (const name of prefixes) { store.delete(obj[1] + '/' + name); log.push({ del: obj[1] + '/' + name }); } return json(200, prefixes.map(name => ({ name }))); }
  json(404, { message: 'mock: ' + req.method + ' ' + p });
});
await new Promise(resolve => mock.listen(MOCK, '127.0.0.1', resolve));

/* ---------- Функция в Deno ---------- */
const deno = spawn('npx', ['-y', 'deno@2.9.6', 'run', '--quiet', '--allow-net=127.0.0.1', '--allow-env', '--config', path('../../scripts/ci/deno-check-v164.config.json'), path('../functions/gimi-image-check-v116/index.ts')],
  { env: { ...process.env, NO_COLOR: '1', SUPABASE_URL: `http://127.0.0.1:${MOCK}`, SUPABASE_SERVICE_ROLE_KEY: 'service-key', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${FN}` }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let denoOut = ''; deno.stdout.on('data', c => { denoOut += c; }); deno.stderr.on('data', c => { denoOut += c; });
/* npx запускает Deno дочерним процессом: останавливаем всю группу, иначе Deno остаётся работать после теста */
const stop = code => { try { process.kill(-deno.pid, 'SIGTERM'); } catch { deno.kill('SIGTERM'); } mock.close(); process.exit(code); };
const call = async (bucket, name, token = 'token-me') => {
  const r = await fetch(`http://127.0.0.1:${FN}/`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ bucket, path: name }) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
let up = false;
for (let i = 0; i < 600 && !up && deno.exitCode === null; i++) { try { up = (await fetch(`http://127.0.0.1:${FN}/`, { method: 'OPTIONS' })).status < 500; } catch { await new Promise(r => setTimeout(r, 200)); } }
if (!up) { console.error('Функция не запустилась в Deno:\n' + denoOut.slice(-2000)); stop(2); }

try {
  console.log('— самопроверка и вход');
  const self = await (await fetch(`http://127.0.0.1:${FN}/`)).json();
  check('самопроверка функции проходит и в этой среде', self.ok === true, self);
  put('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(20)}.jpg`, PHOTO);
  let r = await call('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(20)}.jpg`, '');
  check('без входа — отказ 401, файл не тронут', r.status === 401 && store.get(`hochu-deal-evidence-v26/${DEAL}/${ME}/${U(20)}.jpg`).bytes.equals(PHOTO), r);

  console.log('— снимок с местом съёмки в споре');
  log.length = 0; r = await call('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(20)}.jpg`);
  const saved = store.get(`hochu-deal-evidence-v26/${DEAL}/${ME}/${U(20)}.jpg`), write = log.find(x => x.put);
  check('снимок принят: ответ ok, вид — картинка JPEG', r.status === 200 && r.body?.ok === true && r.body.kind === 'image' && r.body.type === 'image/jpeg', r);
  check('базу спросили, чей файл, до скачивания', log[0]?.rpc === 'gimmi_file_owned' && log[0].args.p_user === ME && log[0].args.p_bucket === 'hochu-deal-evidence-v26' && !!log[1]?.get, log);
  check('файл перезаписан на месте: тип ставит сервер', write?.upsert === 'true' && write.type === 'image/jpeg' && /3600/.test(write.cache || ''), write);
  check('в сохранённом файле нет EXIF и метки с местом съёмки, это по-прежнему JPEG', !!saved && !saved.bytes.includes(Buffer.from('Exif')) && !saved.bytes.includes(Buffer.from(MARK, 'latin1')) && saved.bytes[0] === 0xff && saved.bytes[1] === 0xd8 && PHOTO.includes(Buffer.from(MARK, 'latin1')), saved?.bytes.length);
  check('отметок для фото желаний в этой ветке нет', !log.some(x => x.rpc === 'gimi_image_lock_v133' || x.rpc === 'gimi_image_mark_v133'), log.map(x => x.rpc).filter(Boolean));

  console.log('— документы и файлы компании');
  put('gimmi-docs-v151', `${DEAL}/${U(21)}.pdf`, samples.png);
  log.length = 0; r = await call('gimmi-docs-v151', `${DEAL}/${U(21)}.pdf`);
  check('«PDF» с содержимым картинки: отказ 422 с причиной', r.status === 422 && r.body?.ok === false && r.body.code === 'not_pdf' && r.body.message === 'Это не документ PDF: содержимое файла не совпадает с расширением. Проверь файл и выбери его снова.', r);
  check('такой файл удалён из хранилища', !store.has(`gimmi-docs-v151/${DEAL}/${U(21)}.pdf`) && log.some(x => x.del === `gimmi-docs-v151/${DEAL}/${U(21)}.pdf`), log);
  put('gimi-corp-files-v145', `${ME}/${REQ}/${U(22)}.pdf`, PDF);
  log.length = 0; r = await call('gimi-corp-files-v145', `${ME}/${REQ}/${U(22)}.pdf`);
  check('настоящий PDF принят и не переписывается', r.status === 200 && r.body?.ok === true && r.body.kind === 'pdf' && !log.some(x => x.put || x.del) && store.get(`gimi-corp-files-v145/${ME}/${REQ}/${U(22)}.pdf`).bytes.equals(PDF), [r, log]);
  put('gimmi-docs-v151', `${DEAL}/${U(23)}.png`, samples.png);
  log.length = 0; r = await call('gimmi-docs-v151', `${DEAL}/${U(23)}.png`);
  check('PNG чека принят, срок кэша — как при загрузке документа (0)', r.status === 200 && r.body?.type === 'image/png' && log.find(x => x.put)?.cache?.includes('max-age=0'), [r, log.find(x => x.put)]);
  put('hochu-social-v27', `${ME}/${U(24)}.jpg`, Buffer.concat([Buffer.from('MZ\x90\0', 'latin1'), Buffer.alloc(256, 3)]));
  r = await call('hochu-social-v27', `${ME}/${U(24)}.jpg`);
  check('лента: программа с расширением .jpg — отказ и удаление', r.status === 422 && r.body?.code === 'not_an_image' && !store.has(`hochu-social-v27/${ME}/${U(24)}.jpg`), r);

  console.log('— SEC-003: вложения чатов и голосовые');
  const CHAT = `${ME}/${U(12)}/${U(50)}`, VOICE = `${ME}/direct/${U(12)}/${U(51)}`, marks = () => log.filter(x => x.rpc === 'gimmi_file_checked').length;
  put('hochu-chat-files-v30', CHAT + '.jpg', PHOTO); log.length = 0; r = await call('hochu-chat-files-v30', CHAT + '.jpg');
  check('снимок в чате пересобран без места съёмки и отмечен в базе', r.status === 200 && !store.get('hochu-chat-files-v30/' + CHAT + '.jpg').bytes.includes(Buffer.from(MARK, 'latin1')) && marks() === 1, [r, log]);
  put('hochu-chat-files-v30', CHAT + '.docx', Buffer.concat([Buffer.from('MZ\x90\0', 'latin1'), Buffer.alloc(256, 3)])); log.length = 0; r = await call('hochu-chat-files-v30', CHAT + '.docx');
  check('программа под видом документа: 422, файл удалён, отметки нет', r.status === 422 && r.body?.code === 'not_office' && !store.has('hochu-chat-files-v30/' + CHAT + '.docx') && marks() === 0, [r, log]);
  put('hochu-voice-v55', VOICE + '.ogg', Buffer.concat([Buffer.from('OggS'), Buffer.alloc(64)])); log.length = 0; r = await call('hochu-voice-v55', VOICE + '.ogg');
  check('голосовое принято и отмечено, файл не переписан', r.status === 200 && r.body?.kind === 'sound' && marks() === 1 && !log.some(x => x.put), [r, log]);
  noMark = true; r = await call('hochu-voice-v55', VOICE + '.ogg'); noMark = false;
  check('базы с отметками ещё нет — проверка всё равно проходит', r.status === 200 && r.body?.ok === true, r);

  console.log('— чужое и неподходящее');
  put('hochu-deal-evidence-v26', `${DEAL}/${OTHER}/${U(25)}.jpg`, PHOTO, OTHER);
  log.length = 0; r = await call('hochu-deal-evidence-v26', `${DEAL}/${OTHER}/${U(25)}.jpg`);
  check('чужой файл: отказ 403, файл не скачан, не изменён и не удалён', r.status === 403 && r.body?.code === 'forbidden' && !log.some(x => x.get || x.put || x.del) && store.get(`hochu-deal-evidence-v26/${DEAL}/${OTHER}/${U(25)}.jpg`).bytes.equals(PHOTO), [r, log]);
  log.length = 0; r = await call('gimmi-docs-v151', `${DEAL}/../${U(23)}.png`);
  const r2 = await call('hochu-chat-files-v30', `${ME}/${U(12)}/${U(26)}.zip`), r3 = await call('gimi-corp-files-v145', `${ME}/${REQ}/${U(22)}.docx`);
  check('адрес не того вида и корзина не из списка — 400, к базе и хранилищу не обращались', r.status === 400 && r2.status === 400 && r3.status === 400 && log.length === 0, [r, r2, r3, log]);
  ownedBroken = true;
  put('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(27)}.jpg`, PHOTO);
  r = await call('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(27)}.jpg`);
  check('миграция ещё не применена (нет gimmi_file_owned): ответ 503, файл не тронут', r.status === 503 && r.body?.code === 'store' && store.get(`hochu-deal-evidence-v26/${DEAL}/${ME}/${U(27)}.jpg`).bytes.equals(PHOTO), r);
  ownedBroken = false;

  console.log('— фото желаний: прежний путь');
  put('hochu-request-images', `${ME}/${U(30)}.jpg`, PHOTO);
  log.length = 0; r = await call('hochu-request-images', `${ME}/${U(30)}.jpg`);
  const mark = log.find(x => x.rpc === 'gimi_image_mark_v133');
  check('фото желания проверяется как раньше: замок, перезапись, отметка 8×8', r.status === 200 && r.body?.ok === true && r.body.width === 8 && r.body.height === 8 && log[0]?.rpc === 'gimi_image_lock_v133' && mark?.args.p_width === 8 && !log.some(x => x.rpc === 'gimmi_file_owned')
    && !store.get(`hochu-request-images/${ME}/${U(30)}.jpg`).bytes.includes(Buffer.from(MARK, 'latin1')), [r, log]);
  r = await call('hochu-request-images', `${OTHER}/${U(31)}.jpg`);
  check('фото желания из чужой папки — отказ 403, как раньше', r.status === 403 && r.body?.code === 'forbidden', r);

  console.log('— новый аудит, п. 538: хранилище отказало или молчит');
  const LATE = `${ME}/${U(40)}.jpg`, BUSY = 'Хранилище не ответило. Повтори попытку — файл передавать заново не нужно.';
  put('hochu-request-images', LATE, PHOTO);
  storeDown = 'GET'; log.length = 0; r = await call('hochu-request-images', LATE);
  check('хранилище ответило 503 на чтение: не «Файл не найден», а 503 с просьбой повторить', r.status === 503 && r.body?.ok === false && r.body.code === 'store_busy' && r.body.message === BUSY, r);
  check('файл при этом не удалён и не переписан, отметки в базе нет, замок снят', store.get('hochu-request-images/' + LATE).bytes.equals(PHOTO) && !log.some(x => x.del || x.put || x.rpc === 'gimi_image_mark_v133') && log.at(-1)?.rpc === 'gimi_image_lock_v133' && log.at(-1).args.p_release === true, log);
  storeDown = ''; storeHang = 'GET'; let t0 = Date.now(); r = await call('hochu-request-images', LATE);
  check('хранилище молчит на чтении: ответ 503 через 10 секунд, а не вечное ожидание', r.status === 503 && r.body?.code === 'store_busy' && Date.now() - t0 >= 9500 && Date.now() - t0 < 16000, [r, Date.now() - t0]);
  storeHang = 'POST'; t0 = Date.now(); log.length = 0; r = await call('hochu-request-images', LATE);
  check('хранилище молчит на записи: ответ 503 с просьбой повторить, отметки «проверено» нет', r.status === 503 && r.body?.code === 'store_busy' && r.body.message === BUSY && Date.now() - t0 >= 9500 && Date.now() - t0 < 16000 && !log.some(x => x.rpc === 'gimi_image_mark_v133'), [r, log]);
  storeHang = ''; log.length = 0; r = await call('hochu-request-images', LATE);
  check('хранилище снова отвечает: тот же файл проверен без новой загрузки', r.status === 200 && r.body?.ok === true && !!log.find(x => x.rpc === 'gimi_image_mark_v133') && !store.get('hochu-request-images/' + LATE).bytes.includes(Buffer.from(MARK, 'latin1')), [r, log]);
  r = await call('hochu-request-images', `${ME}/${U(41)}.jpg`);
  check('файла действительно нет: по-прежнему 404 «Файл не найден»', r.status === 404 && r.body?.code === 'not_found' && r.body.message === 'Файл не найден', r);
  put('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(42)}.jpg`, PHOTO);
  storeDown = 'GET'; r = await call('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(42)}.jpg`);
  storeDown = ''; storeHang = 'POST'; const w = await call('hochu-deal-evidence-v26', `${DEAL}/${ME}/${U(42)}.jpg`); storeHang = '';
  check('файл спора: сбой чтения и молчание записи — тоже 503 «повтори», файл на месте', r.status === 503 && r.body?.code === 'store_busy' && w.status === 503 && w.body?.code === 'store_busy' && store.get(`hochu-deal-evidence-v26/${DEAL}/${ME}/${U(42)}.jpg`).bytes.equals(PHOTO), [r, w]);
} catch (e) { check('сценарий прерван', false, String(e?.stack || e) + '\n' + denoOut.slice(-1500)); }

console.log(`\nfile_check_edge: пройдено ${passed}, не пройдено ${failed}`);
stop(failed ? 1 : 0);
