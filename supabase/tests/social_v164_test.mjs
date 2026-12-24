// ГИММИ 164.3.88 (аудит, пп. 251 и 095): вход через VK ID и Яндекс ID — обмен кода, профиль, ключ аккаунта.
// Только заглушки: настоящие сервисы, база и учётные записи не вызываются. Оба способа на сайте выключены.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
const root = new URL('../../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');

let handler, env = {}, sent = [], users = {}, yandex = {}, tokenOk = true;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const admin = {
  rpc: async () => ({ data: {} }),
  auth: { admin: {
    createUser: async a => { if (users[a.email]) return { error: { message: 'already registered' } }; users[a.email] = { id: 'u' + Object.keys(users).length, app_metadata: a.app_metadata, name: a.user_metadata.name }; return { error: null }; },
    generateLink: async a => ({ data: { properties: { hashed_token: 'one-time' }, user: users[a.email] } })
  } },
  from: () => ({ upsert: async () => ({ error: null }) })
};
const code = stripTypeScriptTypes(read('supabase/functions/gimi-social-login-v73/index.ts')).replace(/^import .*$/gm, '');
vm.runInNewContext(code, {
  URLSearchParams, Response, Request, AbortSignal, crypto: webcrypto, console: { error() {} }, createClient: () => admin, serveWithCors: h => { handler = h; },
  Deno: { env: { get: k => ({ SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'k', ...env })[k] } },
  fetch: async (url, o = {}) => {
    sent.push({ url, body: String(o.body || ''), auth: o.headers?.Authorization });
    if (url === 'https://oauth.yandex.ru/token') return tokenOk ? reply({ token_type: 'bearer', access_token: 'ya-token' }) : reply({ error: 'invalid_grant' }, 400);
    if (url.startsWith('https://login.yandex.ru/info')) return reply(yandex);
    if (url === 'https://id.vk.com/oauth2/auth') return reply({ access_token: 'vk-token', user_id: 42 });
    if (url === 'https://id.vk.com/oauth2/user_info') return reply({ user: { first_name: 'Имя' } });
    throw Error('лишний адрес ' + url);
  }
});
const call = async body => { sent = []; const r = await handler(new Request('https://edge.invalid/', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
const data = { code: 'c', code_verifier: 'v', device_id: 'd', redirect_uri: 'https://site.example/' };

let r = await call({ provider: 'yandex', data });
check('без ключей Яндекс ID отвечает «не подключён» и наружу ничего не уходит', r.status === 503 && r.body.error === 'not_configured' && !sent.length, r);
r = await call({ provider: 'vk', data });
check('без ключей VK ID отвечает «не подключён»', r.status === 503 && !sent.length, r);
r = await call({ provider: 'telegram', data });
check('неизвестный способ входа отклонён', r.status === 400 && r.body.error === 'provider', r);

env = { GIMI_YA_CLIENT_ID: 'app', GIMI_YA_CLIENT_SECRET: 'secret', GIMI_VK_CLIENT_ID: 'vkapp' };
yandex = { id: '1000034426', client_id: 'app', first_name: 'Имя', last_name: 'Фамилия', default_email: 'x@example.test', emails: ['x@example.test'] };
r = await call({ provider: 'yandex', data });
check('Яндекс ID: новый аккаунт и одноразовый вход', r.status === 200 && r.body.token_hash === 'one-time' && r.body.is_new === true && r.body.provider === 'yandex', r);
check('обмен кода — с PKCE, токен — в заголовке, а не в адресе', sent[0].body.includes('code_verifier=v') && sent[1].auth === 'OAuth ya-token' && !sent[1].url.includes('token='), sent);
const mine = users['ya1000034426@login.xn--c1akap.xn--p1ai'];
check('почта из Яндекса не сохраняется, ключ аккаунта — номер', mine?.app_metadata.social_key === 'ya1000034426' && mine.name === 'Имя Фамилия' && !JSON.stringify(users).includes('example.test'), users);
r = await call({ provider: 'yandex', data });
check('второй вход — тот же аккаунт', r.status === 200 && r.body.is_new === false && Object.keys(users).length === 1, r);
mine.app_metadata = { social_key: 'чужой' };
r = await call({ provider: 'yandex', data });
check('адрес занят другим аккаунтом — вход отклонён', r.status === 409 && r.body.error === 'account_conflict', r);
yandex = { ...yandex, id: '2', client_id: 'other-app' };
r = await call({ provider: 'yandex', data });
check('ответ для другого приложения отклонён', r.status === 401 && Object.keys(users).length === 1, r);
tokenOk = false;
r = await call({ provider: 'yandex', data });
check('Яндекс не подтвердил код — аккаунт не создаётся', r.status === 401 && r.body.error === 'ya_exchange_failed' && sent.length === 1, r);
r = await call({ provider: 'yandex', data: { code: 'c' } });
check('без проверочной строки запрос не уходит', r.status === 401 && !sent.length, r);
r = await call({ provider: 'vk', data });
check('VK ID работает как раньше', r.status === 200 && r.body.provider === 'vk' && !!users['vk42@login.xn--c1akap.xn--p1ai'], r);

const config = {}; vm.runInNewContext(read('config.js'), { window: config });
check('на сайте оба способа выключены', config.HOCHU_CONFIG.vkAppId === '' && config.HOCHU_CONFIG.yandexAppId === '', config.HOCHU_CONFIG);
console.log(failed ? `social_v164: не пройдено ${failed}` : 'social_v164: все проверки пройдены');
process.exitCode = failed ? 1 : 0;
