// Аудит 164.3.118, п. 858: у человека включён код из приложения, а вошли только с паролем (уровень aal1) — серверные функции
// со служебным ключом отвечают «Нужен код» и ничего не делают: ни действия в базе, ни файла, ни запроса наружу.
// Четыре функции запускаются в Deno целиком (как export_edge_v164_test.mjs); вместо Supabase и любых внешних адресов отвечает
// сервер в этом файле: функции разрешена сеть только к нему, всё остальное Deno не выпустит и запишет в журнал.
//   node supabase/tests/second_step_edge_test.mjs   (нужна сеть для первой загрузки Deno)
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { secondStep } from '../functions/_shared/second-step.mjs';
import { createService } from '../functions/gimmi-integrations-v151/integrations-core.mjs';

const MOCK = Number(process.env.PORT || 9380), path = rel => fileURLToPath(new URL(rel, import.meta.url));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const ME = '00000000-0000-4000-8000-000000000001', FILE = `${ME}/00000000-0000-4000-8000-000000000009.jpg`;
let step = 'need'; const log = [];
const body = req => new Promise(resolve => { const parts = []; req.on('data', c => parts.push(c)); req.on('end', () => resolve(Buffer.concat(parts).toString())); });
const mock = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), auth = req.headers.authorization || '', raw = await body(req);
  const json = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (p === '/auth/v1/user') return auth === 'Bearer token-me' ? json(200, { id: ME, aud: 'authenticated', role: 'authenticated', email: 'me@example.test' }) : json(401, { message: 'bad token' });
  log.push({ p, auth, raw });
  if (p === '/rest/v1/rpc/gimi_mfa_status_v144') {
    if (step === 'down') return json(503, { message: 'нет связи' });
    if (step === 'gate') return json(403, { code: '42501', hint: 'mfa_required', message: 'Подтверди вход кодом из приложения' });
    return json(200, { enabled: step !== 'off', aal: step === 'ok' ? 'aal2' : 'aal1', ok: step !== 'need' });
  }
  json(404, { message: 'mock: ' + p });
});
await new Promise(resolve => mock.listen(MOCK, '127.0.0.1', resolve));

const ASK = '/rest/v1/rpc/gimi_mfa_status_v144', others = () => log.filter(x => x.p !== ASK).map(x => x.p);
const NEED = 'Нужен код двухфакторной защиты. Войди заново и введи код из приложения.';
const FUNCTIONS = [
  ['gimmi-integrations-v151', { action: 'save', provider: 'bitrix24', secret: { webhook: 'https://chuzhoy.bitrix24.ru/rest/1/abcdef0123456789/' }, config: {} }, d => d.error],
  ['gimi-voice-text-v123', { action: 'start', kind: 'offer', message_id: ME }, d => d.error],
  ['gimi-image-check-v116', { bucket: 'hochu-offer-images', path: FILE }, d => d.message],
  ['gimi-photo-auth-v147', { bucket: 'hochu-offer-images', path: FILE }, d => d.message]
];
const running = [];
const stop = code => { for (const d of running) try { process.kill(-d.pid, 'SIGTERM'); } catch { d.kill('SIGTERM'); } mock.close(); process.exit(code); };
try {
  for (const [i, [name, data, words]] of FUNCTIONS.entries()) {
    const port = MOCK + 1 + i; let out = '';
    const deno = spawn('npx', ['-y', 'deno@2.9.6', 'run', '--quiet', '--no-prompt', '--allow-net=127.0.0.1', '--allow-env', '--allow-read', '--config', path('../../scripts/ci/deno-check-v164.config.json'), path(`../functions/${name}/index.ts`)],
      { env: { ...process.env, NO_COLOR: '1', DENO_NO_UPDATE_CHECK: '1', SUPABASE_URL: `http://127.0.0.1:${MOCK}`, SUPABASE_SERVICE_ROLE_KEY: 'service-key', SUPABASE_ANON_KEY: 'anon-key', YANDEX_SEARCH_API_KEY: 'k', YANDEX_FOLDER_ID: 'f', GIMI_STT_PROVIDER: 'x', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}` }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    running.push(deno); deno.stdout.on('data', c => { out += c; }); deno.stderr.on('data', c => { out += c; });
    const url = `http://127.0.0.1:${port}/`; let up = false;
    for (let k = 0; k < 600 && !up && deno.exitCode === null; k++) { try { up = (await fetch(url, { method: 'OPTIONS' })).status < 500; } catch { await new Promise(r => setTimeout(r, 200)); } }
    if (!up) { console.error(name + ' не запустилась в Deno:\n' + out.slice(-2000)); stop(2); }
    const call = async (as, token = 'token-me') => { step = as; log.length = 0; const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json().catch(() => null) }; };

    let r = await call('need');
    check(`${name}: вход без кода — 403 «Нужен код…»`, r.status === 403 && words(r.body) === NEED && r.body.mfa_required === true, r);
    check(`${name}: кроме вопроса о втором шаге — ни одного запроса; вопрос задан ключом самого человека`, !others().length && log.length === 1 && log[0].auth === 'Bearer token-me', log);
    r = await call('gate');
    check(`${name}: база сама ответила «нужен код» — тоже 403`, r.status === 403 && words(r.body) === NEED && !others().length, r);
    r = await call('down');
    check(`${name}: база не ответила — 503, действие не выполнено`, r.status === 503 && !others().length, [r, others()]);
    r = await call('ok');
    // Распознавание не настроено (сервис не выбран): дальше второго шага функция честно отвечает «недоступно».
    const on = () => (name === 'gimi-voice-text-v123' ? r.body?.reason === 'not_configured' : others().length > 0) && !r.body?.mfa_required;
    check(`${name}: вход с кодом — функция работает дальше`, on(), [r, others()]);
    r = await call('off');
    check(`${name}: второй шаг не включён — работает как раньше`, on(), [r, others()]);
    r = await call('need', 'token-chuzhoy');
    check(`${name}: негодный вход — прежние 401`, r.status === 401 && !log.length, [r, log]);
  }

  // Обмен с CRM: то же настоящее ядро, но видно и внешние адреса.
  const outside = [], acts = [];
  const service = as => createService({ fetch: async url => { outside.push(new URL(url).hostname); return Response.json({ result: { ID: '1', NAME: 'x', ADMIN: true } }); }, svc: async action => { acts.push(action); return { ok: true, id: 1, provider: 'bitrix24', config: {}, secret: JSON.stringify(FUNCTIONS[0][1].secret) }; }, userFromToken: async () => ({ id: ME }), secondStep: async () => as, origins: ['https://site.test'], key: 'k'.repeat(40) });
  const save = as => service(as).handle(new Request('https://site.test/f', { method: 'POST', headers: { authorization: 'Bearer x', 'content-type': 'application/json' }, body: JSON.stringify(FUNCTIONS[0][1]) }));
  let r = await save('need');
  check('подключить чужую CRM без кода нельзя: 403, внешних запросов нет, в базу ничего не записано', r.status === 403 && !outside.length && !acts.length, [r.status, outside, acts]);
  r = await save('ok');
  check('с кодом та же CRM подключается: запрос ушёл к её адресу', outside.includes('chuzhoy.bitrix24.ru'), [r.status, outside, acts]);

  const ask = fetcher => secondStep({ base: 'http://x', apikey: 'a', token: 't', fetcher });
  check('непонятный ответ базы и обрыв связи — «повтори», а не пропуск', await ask(async () => Response.json({})) === 'busy' && await ask(async () => new Response('<html>')) === 'busy' && await ask(async () => { throw Error('net'); }) === 'busy');
} catch (e) { console.error(e); failed++; }
console.log(`\nвторой шаг в серверных функциях: ${passed} пройдено, ${failed} не пройдено`);
stop(failed ? 1 : 0);
