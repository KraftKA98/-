// ГИММИ 164.3.68 (аудит, пп. 139 и 084): пропуск GitHub (OIDC) вместо служебного ключа базы. Без сети и без базы.
// Подпись настоящая: ключ создаётся здесь же. Проверяем, что чужой, просроченный или подделанный токен не проходит,
// каждой задаче доступны только её функции, а в задачах GitHub больше нет служебного ключа.
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ALLOW, AUDIENCE, Denied, ISSUER, MAX_BODY, REPOSITORY_ID, request, verify } from '../functions/gimmi-jobs/jobs-core.mjs';
import { jobsAvailable, jobsRpc } from '../../scripts/ci/jobs-client-v164.mjs';
import { missingMigrations } from '../../scripts/ci/migrations-applied-v164.mjs';
import { green } from '../../scripts/ci/ci-green-v164.mjs';

let passed = 0;
const ok = (name, value, detail) => { assert.ok(value, name + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); passed++; console.log('ok   ' + name); };
const b64 = data => Buffer.from(data).toString('base64url');
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const pair = await crypto.subtle.generateKey(RSA, true, ['sign', 'verify']), other = await crypto.subtle.generateKey(RSA, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey), NOW = 1_800_000_000;
let asked = 0;
const keyById = async kid => { asked++; return kid === 'k1' ? jwk : null; };
const claims = { iss: ISSUER, aud: AUDIENCE, exp: NOW + 300, nbf: NOW - 10, iat: NOW - 10, repository: 'KraftKA98/-', repository_id: REPOSITORY_ID, ref: 'refs/heads/main', event_name: 'schedule',
  workflow_ref: 'KraftKA98/-/.github/workflows/gimmi-shops-import-v148.yml@refs/heads/main' };
const sign = async (over = {}, head = {}, key = pair.privateKey) => {
  const text = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'k1', ...head })) + '.' + b64(JSON.stringify({ ...claims, ...over }));
  return text + '.' + b64(new Uint8Array(await crypto.subtle.sign(RSA.name, key, new TextEncoder().encode(text))));
};
const denied = async (name, token, reason) => {
  let error = null; try { await verify(await token, keyById, NOW); } catch (e) { error = e; }
  ok(name, error instanceof Denied && reason.test(error.message), error?.message);
};

ok('настоящий пропуск задачи импорта принят', await verify(await sign(), keyById, NOW) === 'gimmi-shops-import-v148.yml');
ok('пропуск задачи CI принят', await verify(await sign({ event_name: 'push', workflow_ref: 'KraftKA98/-/.github/workflows/ci-v151.yml@refs/heads/main' }), keyById, NOW) === 'ci-v151.yml');
asked = 0;
await denied('пустой токен', '', /нет токена/);
await denied('чужой издатель', sign({ iss: 'https://example.com' }), /не для этой/);
await denied('другой получатель', sign({ aud: 'sts.amazonaws.com' }), /не для этой/);
await denied('просроченный', sign({ exp: NOW - 120 }), /просрочен/);
await denied('без срока', sign({ exp: undefined }), /просрочен/);
await denied('выданный «в будущем»', sign({ nbf: NOW + 600 }), /просрочен/);
await denied('другой репозиторий с тем же именем', sign({ repository_id: '1' }), /репозиторий/);
await denied('другая ветка', sign({ ref: 'refs/heads/test' }), /main/);
await denied('запрос на слияние (может выполнять чужой код)', sign({ event_name: 'pull_request_target' }), /main/);
await denied('другая задача', sign({ workflow_ref: 'KraftKA98/-/.github/workflows/rollback-v151.yml@refs/heads/main' }), /не выдан/);
await denied('задача из другой ветки', sign({ workflow_ref: 'KraftKA98/-/.github/workflows/ci-v151.yml@refs/heads/x' }), /не выдан/);
await denied('подмена имени задачи', sign({ workflow_ref: 'a/b/.github/workflows/constructor@refs/heads/main' }), /не выдан/);
await denied('подпись «none»', sign({}, { alg: 'none' }), /другого вида/);
await denied('подпись HS256', sign({}, { alg: 'HS256' }), /другого вида/);
ok('за ключом для чужих токенов не обращались', asked === 0, asked);
await denied('неизвестный ключ', sign({}, { kid: 'k2' }), /неизвестный ключ/);
await denied('подпись чужим ключом', sign({}, {}, other.privateKey), /не сходится/);
const good = await sign(), parts = good.split('.');
await denied('изменённое содержимое', parts[0] + '.' + b64(JSON.stringify({ ...claims, event_name: 'push' })) + '.' + parts[2], /не сходится/);

const refuse = (flow, body) => { try { request(flow, body); return false; } catch (e) { return e instanceof Denied; } };
const shop = 'gimmi-shops-import-v148.yml';
ok('разрешённая функция', request(shop, '{"fn":"gimi_shops_begin_v148","args":{"p_feed":"x"}}').args.p_feed === 'x');
ok('чужие функции закрыты', refuse(shop, '{"fn":"gimmi_applied_migrations"}') && refuse(shop, '{"fn":"hochu_pro_alert_batch_v192"}') && refuse('ci-v151.yml', '{"fn":"gimi_shops_finish_v148"}') && refuse(shop, '{"fn":"../../auth/v1/admin/users"}'));
ok('не JSON, список вместо параметров и слишком большой запрос не проходят', refuse(shop, '{') && refuse(shop, '{"fn":"gimi_shops_begin_v148","args":[1]}') && refuse(shop, ' '.repeat(MAX_BODY + 1)));
ok('разрешено ровно шесть функций', Object.values(ALLOW).flat().length === 6);

// Клиент задачи: пропуск берётся один раз и обновляется за минуту до конца срока; повтор — только при ошибке сервера.
const env = { ACTIONS_ID_TOKEN_REQUEST_URL: 'https://gh.test/token?v=2', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 't' };
ok('без id-token: write пропуска нет', !jobsAvailable({}) && jobsAvailable(env));
let tokens = 0, calls = [], life = 300, answers = [];
const fetchFn = async (url, init) => {
  if (url.startsWith('https://gh.test')) { tokens++; assert.match(url, /&audience=gimmi-jobs$/); return Response.json({ value: 'h.' + b64(JSON.stringify({ exp: Date.now() / 1000 + life })) + '.s' }); }
  calls.push(JSON.parse(init.body)); return answers.shift() || Response.json({ n: calls.length });
};
let rpc = jobsRpc({ env, fetchFn, wait: async () => {} });
await rpc('a'); await rpc('b', { x: 1 });
ok('два вызова — один пропуск, параметры переданы', tokens === 1 && calls[1].fn === 'b' && calls[1].args.x === 1);
answers = [new Response('', { status: 503 })];
ok('ошибка сервера — повтор', (await rpc('c')).n === 4);
answers = [new Response('нельзя', { status: 403 })]; const before = calls.length;
await assert.rejects(rpc('d'), /HTTP 403 нельзя/); ok('отказ — без повтора', calls.length === before + 1);
life = 30; tokens = 0; rpc = jobsRpc({ env, fetchFn, wait: async () => {} }); await rpc('a'); await rpc('a');
ok('пропуск на исходе — берётся новый', tokens === 2);

// Сверка миграций
const rows = [{ version: '1', name: 'one' }, { version: '9', name: 'two_schema' }, { version: '3', name: null }];
ok('сверка: по имени, по частям и по метке; пропавшая названа', missingMigrations(rows, ['20_one.sql', '21_two.sql', '3_three.sql', '22_four.sql']).join() === 'миграция 22_four.sql не применена в рабочей базе');

// Служебного ключа в задачах GitHub нет, пропуск просят только две задачи
const dir = new URL('../../.github/workflows/', import.meta.url), flows = Object.fromEntries(readdirSync(dir).map(f => [f, readFileSync(new URL(f, dir), 'utf8')]));
ok('служебного ключа в задачах GitHub нет', !Object.values(flows).some(t => /SERVICE_ROLE|SERVICE_KEY/.test(t)));
ok('id-token: write — у импорта, сверки и публикации страниц', Object.keys(flows).filter(f => /id-token: write/.test(flows[f])).sort().join() === 'ci-v151.yml,deploy-pages-v151.yml,gimmi-shops-import-v148.yml', Object.keys(flows).filter(f => /id-token: write/.test(flows[f])));

// 24.12.2026 (п. 081): публикация по расписанию не обгоняет проверки, откат публикуется и при источнике «GitHub Actions»
const run = (over = {}) => JSON.stringify({ workflow_runs: [{ head_sha: 'abc', head_branch: 'main', status: 'completed', conclusion: 'success', ...over }] });
ok('зелёный CI этого коммита — публикуем', green(run(), 'abc'));
ok('проверки идут, упали, отменены, чужой коммит или ветка — не публикуем', [run({ status: 'in_progress', conclusion: null }), run({ conclusion: 'failure' }), run({ conclusion: 'cancelled' }), run({ head_sha: 'def' }), run({ head_branch: 'claude/x' }), '{"workflow_runs":[]}', '{}', '', '<html>'].every(body => !green(body, 'abc')));
ok('без номера коммита — не публикуем', !green(run(), '') && !green(run({ head_sha: undefined }), undefined));
ok('публикация по расписанию спрашивает итог CI', /ci-green-v164\.mjs/.test(flows['deploy-pages-v151.yml']) && /actions: read/.test(flows['deploy-pages-v151.yml']));
ok('откат сам запускает публикацию', /deploy-pages-v151\.yml\/dispatches/.test(flows['rollback-v151.yml']) && /actions: write/.test(flows['rollback-v151.yml']) && /inputs\[rollback\]=true/.test(flows['rollback-v151.yml']));
console.log(`jobs_v164: пройдено ${passed}`);
