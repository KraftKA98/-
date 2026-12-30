// ГИММИ (новый аудит, п. 529): серверная функция gimi-data-export-v144 целиком. Функция запускается в Deno
// (npx deno@2.9.6, как в deno-check-v164.mjs), вместо Supabase ей отвечает маленький сервер в этом же файле:
// вход, функция базы, подпись ссылок хранилища, возврат попытки. Данных пользователей нет.
// Запуск: node supabase/tests/export_edge_v164_test.mjs   (нужна сеть для первой загрузки Deno)
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MOCK = Number(process.env.PORT || 9290), FN = MOCK + 1;
const path = rel => fileURLToPath(new URL(rel, import.meta.url));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700))); };
const ME = '00000000-0000-4000-8000-000000000001', DEAL = '00000000-0000-4000-8000-000000000010';
const FILES = [{ bucket: 'gimmi-docs-v151', path: `${DEAL}/chek.pdf`, created_at: '2027-01-20T10:00:00Z', size: 2048 }, { bucket: 'hochu-deal-evidence-v26', path: `${DEAL}/${ME}/spor.jpg`, created_at: '2027-01-21T10:00:00Z', size: 4096 },
  { bucket: 'hochu-chat-files-v30', path: `${ME}/chat/foto.jpg`, created_at: '2027-01-22T10:00:00Z', size: 1024 }];
const state = { files: FILES, storage: 'ok', again: 'ok', rate: false, maintenance: false }, log = [];
const body = req => new Promise(resolve => { const parts = []; req.on('data', c => parts.push(c)); req.on('end', () => resolve(Buffer.concat(parts).toString())); });
const mock = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), raw = await body(req), auth = req.headers.authorization || '';
  const json = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (p === '/auth/v1/user') return auth === 'Bearer token-me' ? json(200, { id: ME }) : json(401, { message: 'bad token' });
  if (p === '/rest/v1/rpc/gimi_data_export_v144') { log.push({ rpc: 'export', auth });
    return state.maintenance ? json(400,{code:'P0001',hint:'maintenance'}) : state.rate ? json(400, { code: 'P0001', hint: 'rate_limited', message: 'рано' }) : json(200, { 'Профиль': { 'идентификатор': ME }, 'Желания': [], _files: state.files }); }
  if (p === '/rest/v1/rpc/gimmi_export_again') { log.push({ rpc: 'again', auth, args: JSON.parse(raw || '{}') });
    return state.again === 'old' ? json(404, { code: 'PGRST202', message: 'Could not find the function' }) : json(200, true); }
  const sign = p.match(/^\/storage\/v1\/object\/sign\/([^/]+)$/);
  if (sign) { log.push({ sign: sign[1], auth });
    if (state.storage === 'down' || state.storage === sign[1]) return json(503, { message: 'Service Unavailable' });
    return json(200, JSON.parse(raw).paths.map(x => ({ path: x, signedURL: `/object/sign/${sign[1]}/${x}?token=t`, error: null }))); }
  json(404, { message: 'mock: ' + p });
});
await new Promise(resolve => mock.listen(MOCK, '127.0.0.1', resolve));
const deno = spawn('npx', ['-y', 'deno@2.9.6', 'run', '--quiet', '--allow-net=127.0.0.1', '--allow-env', '--config', path('../../scripts/ci/deno-check-v164.config.json'), path('../functions/gimi-data-export-v144/index.ts')],
  { env: { ...process.env, NO_COLOR: '1', SUPABASE_URL: `http://127.0.0.1:${MOCK}`, SUPABASE_SERVICE_ROLE_KEY: 'service-key', SUPABASE_ANON_KEY: 'anon-key', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${FN}` }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let denoOut = ''; deno.stdout.on('data', c => { denoOut += c; }); deno.stderr.on('data', c => { denoOut += c; });
const stop = code => { try { process.kill(-deno.pid, 'SIGTERM'); } catch { deno.kill('SIGTERM'); } mock.close(); process.exit(code); };
const call = async (token = 'token-me') => { const r = await fetch(`http://127.0.0.1:${FN}/`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: '{}' }); return { status: r.status, body: await r.json().catch(() => null) }; };
let up = false;
for (let i = 0; i < 600 && !up && deno.exitCode === null; i++) { try { up = (await fetch(`http://127.0.0.1:${FN}/`, { method: 'OPTIONS' })).status < 500; } catch { await new Promise(r => setTimeout(r, 200)); } }
if (!up) { console.error('Функция не запустилась в Deno:\n' + denoOut.slice(-2000)); stop(2); }

try {
  let r = await call('');
  check('без входа — 401 «Войди в аккаунт», к базе не обращались', r.status === 401 && r.body?.error === 'Войди в аккаунт' && !log.length, r);
  r = await call('token-chuzhoy');
  check('негодный ключ входа — 401 «Сессия истекла. Войди заново.»', r.status === 401 && r.body?.error === 'Сессия истекла. Войди заново.', r);
  log.length = 0; r = await call();
  const mine = r.body?.['Мои файлы'] || [];
  check('выгрузка собрана: чек, фото спора и фото из чата — три рабочие ссылки', r.status === 200 && mine.length === 3 && mine.every(f => /^http:\/\/127\.0\.0\.1:\d+\/storage\/v1\/object\/sign\/.+token=t$/.test(f['ссылка'])) && mine.map(f => f['файл']).join() === 'chek.pdf,spor.jpg,foto.jpg', r);
  check('базу спросили ключом самого человека, ссылки — служебным; служебного списка «_files» в ответе нет', log.find(x => x.rpc === 'export')?.auth === 'Bearer token-me' && log.filter(x => x.sign).every(x => x.auth === 'Bearer service-key') && !('_files' in r.body) && !JSON.stringify(r.body).includes('service-key'), log);
  check('раздел «О файле» на «ты», без приписки о 500 файлах', /Копия твоих данных/.test(r.body['О файле']?.['что это'] || '') && !/больше 500/.test(r.body['О файле']['чего здесь нет']) && !/[Вв]аш|йте\b/.test(JSON.stringify(r.body['О файле'])), r.body['О файле']);

  state.storage = 'gimmi-docs-v151'; log.length = 0; r = await call();
  const chek = (r.body?.['Мои файлы'] || []).find(f => f['файл'] === 'chek.pdf');
  check('одна корзина не ответила: выгрузка пришла, у чека причина вместо ссылки, попытку не возвращали', r.status === 200 && chek?.['ссылка'] === null && /Хранилище не ответило/.test(chek['почему нет ссылки']) && r.body['Мои файлы'].filter(f => f['ссылка']).length === 2 && !log.some(x => x.rpc === 'again') && log.filter(x => x.sign === 'gimmi-docs-v151').length === 2, [r.body?.['Мои файлы'], log]);
  check('сбой записан в журнал функции: корзина и код, без имён файлов', /gimi-data-export-v144 storage gimmi-docs-v151 1 storage_503/.test(denoOut) && !/chek\.pdf/.test(denoOut), denoOut.slice(-400));

  state.storage = 'down'; log.length = 0; r = await call();
  const again = log.find(x => x.rpc === 'again');
  check('хранилище не ответило совсем: 503 с понятной ошибкой и «ждать 10 минут не нужно»', r.status === 503 && r.body?.retry === true && r.body.storage_failed === true && r.body.error === 'Не удалось подготовить ссылки на твои файлы: хранилище не ответило. Попробуй ещё раз — ждать 10 минут не нужно.', r);
  check('попытка возвращена служебным ключом и только этому человеку', again?.auth === 'Bearer service-key' && again.args.p_user === ME && Object.keys(again.args).join() === 'p_user', again);
  state.again = 'old'; r = await call();
  check('база ещё прежняя (нет gimmi_export_again): та же ошибка, но честно «через 10 минут»', r.status === 503 && r.body?.retry === false && r.body.error === 'Не удалось подготовить ссылки на твои файлы: хранилище не ответило. Попробуй ещё раз через 10 минут.', r);
  state.storage = 'ok'; state.again = 'ok'; r = await call();
  check('хранилище снова отвечает: повтор сразу даёт выгрузку со ссылками', r.status === 200 && r.body['Мои файлы'].every(f => f['ссылка']), r);

  state.files = Array.from({ length: 501 }, (_, i) => ({ bucket: 'hochu-request-images', path: `${ME}/f${i}.jpg`, created_at: null, size: 1 })); r = await call();
  check('файлов больше 500: в выгрузке 500 и приписка в «чего здесь нет»', r.status === 200 && r.body['Мои файлы'].length === 500 && /У тебя больше 500 файлов/.test(r.body['О файле']['чего здесь нет']), [r.status, r.body?.['Мои файлы']?.length]);
  state.files = []; state.storage = 'down'; r = await call();
  check('файлов нет: сбой хранилища выгрузке не мешает', r.status === 200 && r.body['Мои файлы'].length === 0, r);
  state.maintenance = true; log.length = 0; r = await call();
  check('во время работ — понятная 503, без выдачи ссылок и сброса ограничения', r.status === 503 && r.body?.maintenance === true && /после завершения работ/.test(r.body.error) && !log.some(x => x.sign || x.rpc === 'again'), r);
  state.maintenance = false;
  state.rate = true; r = await call();
  check('раньше 10 минут — 429 с текстом на «ты»', r.status === 429 && r.body?.rate_limited === true && r.body.error === 'Выгрузку можно запрашивать не чаще одного раза в 10 минут. Попробуй чуть позже.', r);
} catch (e) { check('сценарий прерван', false, String(e?.stack || e) + '\n' + denoOut.slice(-1500)); }

console.log(`\nexport_edge: пройдено ${passed}, не пройдено ${failed}`);
stop(failed ? 1 : 0);
