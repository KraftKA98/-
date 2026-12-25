// Новый аудит, п. 594: партнёрская сеть — если для сети программы задан секрет подписи, сообщение о покупке без подписи
// не принимается; сеть берётся из программы в базе, а не из запроса. Партнёрские программы выключены; тест сторожит
// правку до включения. Настоящий обработчик функции gimmi-partners-v151 с поддельной базой, без сети:
//   node supabase/tests/partner_postback_v164_test.mjs
// Ответ базы на вопрос о сети (probe) проверяет postback_network_v164_test.sql на стенде.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createPostbackHandler, verifyHmac } from '../functions/gimmi-partners-v151/partners-core.mjs';

let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); } };
const SIGNED = 'aaaaaaaa-0000-4000-8000-000000000001', PLAIN = 'aaaaaaaa-0000-4000-8000-000000000002', ADMITAD = 'aaaaaaaa-0000-4000-8000-000000000003';
const KEY = 'k'.repeat(48), SECRET = 'cityads-hmac-secret';
// Поддельная база: три программы; ключ программы сверяется, как в gimmi_partners_postback_v151.
function world({ probe = true, secrets = { cityads: SECRET }, fail = false } = {}) {
  const w = { programs: { [SIGNED]: 'cityads', [PLAIN]: 'advcake', [ADMITAD]: 'admitad' }, recorded: [], probes: 0 };
  const svc = async (program, key, data) => {
    if (fail) throw new Error('postback: 500');
    if (!w.programs[program] || key !== KEY) return { ok: false, code: 'forbidden' };
    if (data.probe) { w.probes++; return probe ? { ok: true, network: w.programs[program] } : { ok: false, code: 'bad_request' }; } // probe: false — база без миграции
    w.recorded.push({ program, ...data }); return { ok: true };
  };
  w.handle = createPostbackHandler({ svc, hmacSecrets: secrets, isAdmin: async token => token === 'admin-jwt', origins: ['https://site.test', 'https://www.site.test'] });
  w.get = async query => { const r = await w.handle(new Request('https://fn.test/functions/v1/gimmi-partners-v151?' + new URLSearchParams(query))); return { status: r.status, text: await r.text() }; };
  return w;
}
const sign = (params, secret = SECRET) => createHmac('sha256', secret).update(Object.keys(params).filter(k => k !== 'sign' && k !== 'key').sort().map(k => `${k}=${params[k]}`).join('&')).digest('hex');
const buy = (program, more = {}) => ({ program, key: KEY, action_id: 'A-100', status: 'approved', order_sum: '5000', commission: '150', currency: 'RUB', ...more });

console.log('1. Сеть с секретом: подпись обязательна');
{
  const w = world(), p = buy(SIGNED);
  const none = await w.get(p);
  check('без подписи — отказ 403, покупка не записана', none.status === 403 && none.text === 'forbidden' && w.recorded.length === 0, none);
  const empty = await w.get({ ...p, sign: '' });
  check('с пустой подписью — отказ', empty.status === 403 && w.recorded.length === 0, empty);
  const wrong = await w.get({ ...p, sign: '0'.repeat(64) });
  check('с неверной подписью — отказ', wrong.status === 403 && w.recorded.length === 0, wrong);
  const other = await w.get({ ...p, sign: sign(p, 'другой секрет') });
  check('с подписью чужим секретом — отказ', other.status === 403 && w.recorded.length === 0, other);
  for (const name of ['admitad', 'advcake', 'direct', 'нет-такой', 'CITYADS2', '__proto__', 'constructor']) {
    const a = await w.get({ ...p, network: name }), b = await w.get({ ...p, network: name, sign: '0'.repeat(64) });
    check(`чужое название сети «${name}» в запросе: без подписи и с неверной подписью — отказ`, a.status === 403 && b.status === 403 && w.recorded.length === 0, [a, b]);
  }
  const tampered = await w.get({ ...p, commission: '99999', sign: sign(p) });
  check('подпись верная, но сумму подменили — отказ', tampered.status === 403 && w.recorded.length === 0, tampered);
  const good = await w.get({ ...p, sign: sign(p) });
  check('с верной подписью — принято и записано', good.status === 200 && good.text === 'ok' && w.recorded.length === 1 && w.recorded[0].external_id === 'A-100' && w.recorded[0].commission === '150' && w.recorded[0].status === 'approved', [good, w.recorded]);
  const named = { ...p, network: 'admitad', action_id: 'A-101' }, r = await w.get({ ...named, sign: sign(named) });
  check('верная подпись и чужое название сети: принято, разбор — по сети программы', r.status === 200 && w.recorded.length === 2 && w.recorded[1].external_id === 'A-101' && w.recorded[1].commission === '150', [r, w.recorded]);
  const badKey = await w.get({ ...p, key: 'x'.repeat(48), sign: sign(p) });
  check('верная подпись, но неверный ключ программы — отказ', badKey.status === 403 && w.recorded.length === 2, badKey);
  const post = await w.handle(new Request(`https://fn.test/f?program=${SIGNED}&key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action_id: 'A-102', status: 'pending' }) }));
  check('POST без подписи — тоже отказ', post.status === 403 && w.recorded.length === 2, post.status);
  const body = { program: SIGNED, action_id: 'A-102', status: 'pending' };
  const post2 = await w.handle(new Request(`https://fn.test/f?program=${SIGNED}&key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ action_id: 'A-102', status: 'pending', sign: sign(body) }) }));
  check('POST с верной подписью — принято', post2.status === 200 && w.recorded.length === 3 && w.recorded[2].status === 'pending', post2.status);
}

console.log('2. Сеть без секрета работает как раньше');
{
  const w = world();
  const a = await w.get(buy(PLAIN));
  check('секрет не задан: сообщение с верным ключом программы принимается без подписи', a.status === 200 && w.recorded.length === 1, a);
  const b = await w.get({ ...buy(PLAIN, { action_id: 'B-2' }), sign: 'что угодно' });
  check('лишняя подпись не мешает', b.status === 200 && w.recorded.length === 2, b);
  const c = await w.get(buy(PLAIN, { key: 'bad', action_id: 'B-3' }));
  check('неверный ключ программы — отказ', c.status === 403 && w.recorded.length === 2, c);
  // Название сети с секретом в запросе к программе без секрета подпись не «включает» и разбор не меняет.
  const d = await w.get({ program: ADMITAD, key: KEY, network: 'cityads', admitad_id: '777', payment_status: 'approved', payment_sum: '42', order_sum: '1000' });
  check('Admitad: формат сети — по программе (admitad_id, payment_sum), что бы ни стояло в network', d.status === 200 && w.recorded.at(-1).external_id === '777' && w.recorded.at(-1).commission === '42', [d, w.recorded.at(-1)]);
  const e = await w.get({ program: ADMITAD, key: KEY, admitad_id: '778', payment_status: 'approved' });
  check('Admitad без параметра network — принято (в адресе сообщения он больше не нужен)', e.status === 200 && w.recorded.at(-1).external_id === '778', e);
  const w2 = world({ secrets: {} });
  const f = await w2.get(buy(SIGNED));
  check('секретов нет вовсе: все сети принимают по ключу программы', f.status === 200 && w2.recorded.length === 1, f);
}

console.log('3. Порядок и отказы');
{
  const w = world({ probe: false });
  const a = await w.get({ ...buy(SIGNED), sign: sign(buy(SIGNED)) }), b = await w.get(buy(PLAIN));
  check('база не называет сеть программы (миграция не применена): «повторите позже», ничего не принято', a.status === 503 && b.status === 503 && w.recorded.length === 0, [a, b]);
  const w2 = world({ fail: true }), c = await w2.get(buy(PLAIN));
  check('база недоступна: «повторите позже»', c.status === 503 && c.text === 'retry later', c);
  const w3 = world();
  const d = await w3.get({ program: 'не-номер', key: KEY }), e = await w3.get({ ...buy(PLAIN), status: 'maybe' }), f = await w3.get({ program: 'bbbbbbbb-0000-4000-8000-000000000009', key: KEY, action_id: '1', status: 'approved' });
  check('мусор — 400, неизвестная программа — 403; в базу ничего не записано', d.status === 400 && e.status === 400 && f.status === 403 && w3.recorded.length === 0 && w3.probes === 1, [d, e, f, w3.probes]);
  const g = await w3.handle(new Request('https://fn.test/f', { method: 'DELETE' }));
  check('другие методы не принимаются', g.status === 405);
  check('verifyHmac: без подписи и с мусором вместо подписи — ложь', !(await verifyHmac(SECRET, { a: '1' }, undefined)) && !(await verifyHmac(SECRET, { a: '1' }, '')) && !(await verifyHmac(SECRET, { a: '1' }, 'zz')) && !(await verifyHmac('', { a: '1' }, sign({ a: '1' }, ''))) && (await verifyHmac(SECRET, { a: '1' }, sign({ a: '1' }).toUpperCase())));
}

console.log('4. Админка: у каких сетей включена подпись');
{
  const w = world({ secrets: { cityads: SECRET, advcake: '', ozon: 'ozon-secret' } });
  const ask = async (token, init = {}) => { const r = await w.handle(new Request('https://fn.test/functions/v1/gimmi-partners-v151', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://www.site.test', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ action: 'signed' }), ...init })); return { status: r.status, body: await r.json().catch(() => null), origin: r.headers.get('access-control-allow-origin'), cache: r.headers.get('cache-control') }; };
  const a = await ask('admin-jwt');
  check('админу: список сетей с секретом (пустой секрет не считается), самих секретов в ответе нет', a.status === 200 && JSON.stringify(a.body) === '{"signed":["cityads","ozon"]}' && a.cache === 'no-store', a);
  check('ответ — только сайту ГИММИ (CORS по списку адресов)', a.origin === 'https://www.site.test', a.origin);
  const b = await ask(null), c = await ask('user-jwt'), d = await ask('');
  check('без входа и не админу — отказ, список не раскрывается', [b, c, d].every(r => r.status === 403 && !JSON.stringify(r.body).includes('cityads')), [b, c, d]);
  const e = await w.handle(new Request('https://fn.test/f', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }));
  check('предварительный запрос браузера: 204, чужому сайту — не его адрес', e.status === 204 && e.headers.get('access-control-allow-origin') === 'https://site.test' && /authorization/.test(e.headers.get('access-control-allow-headers')));
  const f = await w.get({ action: 'signed' });
  check('тот же вопрос в адресе (не телом запроса) не обслуживается', f.status === 400, f);
  const w2 = world(); const g = await w2.get({ ...buy(PLAIN), action: 'signed' });
  check('параметр action в сообщении сети приёму не мешает', g.status === 200 && w2.recorded.length === 1, g);
  const boom = createPostbackHandler({ svc: async () => ({}), hmacSecrets: { cityads: SECRET }, isAdmin: async () => { throw new Error('auth down'); }, origins: ['https://site.test'] });
  const h = await boom(new Request('https://fn.test/f', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer admin-jwt' }, body: '{"action":"signed"}' }));
  check('проверка админа не удалась — 503, список не раскрывается', h.status === 503 && !(await h.text()).includes('cityads'));
}

console.log('5. Карточка программы в админке и подключение функции');
{
  const ui = readFileSync(new URL('../../biz-partners-v151.js', import.meta.url), 'utf8'), index = readFileSync(new URL('../functions/gimmi-partners-v151/index.ts', import.meta.url), 'utf8');
  check('в карточке программы: «Подпись включена» или «Только ключ в адресе»; если узнать не удалось — так и написано', /Подпись включена/.test(ui) && /Только ключ в адресе/.test(ui) && /подпись: не удалось узнать/.test(ui) && /functions\.invoke\('gimmi-partners-v151', \{ body: \{ action: 'signed' \} \}\)/.test(ui));
  check('в адресе сообщения название сети больше не подставляется', !/[?&]network=/.test(ui));
  check('функция: админа проверяет база от имени вошедшего; публичный и служебный ключ входом не считаются', /gimmi_partners_admin_v151/.test(index) && /token === anon \|\| token === KEY\) return false/.test(index) && /apikey: anon, Authorization: `Bearer \$\{token\}`/.test(index) && /origins: ALLOWED_ORIGINS/.test(index));
}

console.log(`\npartner_postback_v164: пройдено ${passed}, не пройдено ${failed}`);
if (failed) process.exit(1);
