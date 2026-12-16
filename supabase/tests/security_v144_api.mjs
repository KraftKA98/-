// ГИММИ 144: проверка на живом проекте Supabase — двухфакторная защита на сервере, выгрузка данных, статус оплаты.
// Нужен отдельный тестовый аккаунт без двухфакторной защиты:
//   GIMI_TEST_EMAIL=... GIMI_TEST_PASSWORD=... node supabase/tests/security_v144_api.mjs
// Тест сам включает и в конце отключает защиту. Реальные платежи не создаются.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
const cfg = readFileSync(new URL('../../config.js', import.meta.url), 'utf8');
const base = cfg.match(/supabaseUrl:\s*['"]([^'"]+)/)[1], key = cfg.match(/supabaseKey:\s*['"]([^'"]+)/)[1];
const email = process.env.GIMI_TEST_EMAIL, password = process.env.GIMI_TEST_PASSWORD;
if (!email || !password) { console.log('skip: задайте GIMI_TEST_EMAIL и GIMI_TEST_PASSWORD'); process.exit(0); }
let passed = 0; const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok ' + name); };
const call = async (path, token, body, method = 'POST') => { const r = await fetch(base + path, { method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); let data = null; try { data = await r.json(); } catch { /* пусто */ } return { status: r.status, data }; };
const login = async () => { const r = await call('/auth/v1/token?grant_type=password', null, { email, password }); assert.equal(r.status, 200, 'вход по паролю'); return r.data.access_token; };
const claims = t => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
function totp(secret, at = Date.now()) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret.replace(/=+$/, '')) bits += abc.indexOf(ch).toString(2).padStart(5, '0');
  const keyBytes = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', keyBytes).update(counter).digest(), o = h[19] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, '0');
}
const nextStep = () => new Promise(r => setTimeout(r, 30000 - Date.now() % 30000 + 1500));
const verify = async (token, factor, secret) => {
  const ch = await call(`/auth/v1/factors/${factor}/challenge`, token, {}); assert.equal(ch.status, 200, 'запрос проверки кода');
  const v = await call(`/auth/v1/factors/${factor}/verify`, token, { challenge_id: ch.data.id, code: totp(secret) });
  assert.equal(v.status, 200, 'код принят'); return v.data.access_token;
};

let token = await login();
ok('вход паролем даёт уровень aal1', claims(token).aal === 'aal1');
let s = await call('/rest/v1/rpc/gimi_mfa_status_v144', token, {});
ok('состояние защиты: выключена, действия разрешены', s.status === 200 && s.data.enabled === false && s.data.ok === true);
ok('без входа состояние защиты недоступно', (await call('/rest/v1/rpc/gimi_mfa_status_v144', null, {})).status >= 400);
ok('служебная функция способа оплаты закрыта от пользователя', (await call('/rest/v1/rpc/gimi_pay_method_v144', token, { p_order: '00000000-0000-4000-a000-000000000001', p_method: 'sbp' })).status >= 400);
ok('без защиты телефон сохраняется', (await call('/rest/v1/rpc/hochu_phone_v39', token, { p_action: 'save', p_data: { phone: '', hidden: true } })).status === 200);
ok('конструктор тарифов открывается', (await call('/rest/v1/rpc/hochu_tariff_v35', token, { p_action: 'load', p_data: {} })).status === 200);

const pay = await call('/functions/v1/hochu-payments-v35', null, { action: 'status' });
ok('статус оплаты отдаёт список способов', pay.status === 200 && Array.isArray(pay.data.methods) && typeof pay.data.sbp === 'boolean');
ok('СБП не показывается, пока её не подтвердила ЮKassa', pay.data.enabled || (pay.data.methods.length === 0 && pay.data.sbp === false));
ok('оплата без входа отклоняется', (await call('/functions/v1/hochu-payments-v35', null, { action: 'create', id: '00000000-0000-4000-a000-000000000001', accept_terms: true, method: 'sbp' })).status === 401);

ok('выгрузка без входа отклоняется', (await call('/functions/v1/gimi-data-export-v144', null, {})).status === 401);
const exp = await call('/functions/v1/gimi-data-export-v144', token, {});
if (exp.status === 429) console.log('note: выгрузка уже запрашивалась за последние 10 минут — проверяем только ограничение');
else {
  ok('выгрузка данных собрана', exp.status === 200 && exp.data['О файле']?.['дата выгрузки'] && exp.data['Профиль']?.['идентификатор'] === claims(token).sub);
  for (const part of ['Желания', 'Предложения', 'Сделки', 'Сообщения в чатах', 'Отзывы', 'Избранное', 'Сохранённые поиски', 'Сохранённые продавцы', 'Заказы тарифов', 'Согласия', 'Мои файлы']) ok('в выгрузке есть раздел «' + part + '»', part in exp.data);
  const flat = JSON.stringify(exp.data);
  ok('в выгрузке нет служебных полей', !/provider_id|token_hash|p256dh|confirmation_url|encrypted_password|"_files"/.test(flat));
  ok('в выгрузке только своя почта', (flat.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).every(m => m === email || m === 'гими@гими.рф' || !/@/.test(m) || m.endsWith('example.invalid')));
}
const again = await call('/functions/v1/gimi-data-export-v144', token, {});
ok('повторная выгрузка раньше 10 минут отклоняется', again.status === 429 && again.data.rate_limited === true);

// Включаем защиту
for (const f of (await call('/auth/v1/user', token, undefined, 'GET')).data.factors || []) await call('/auth/v1/factors/' + f.id, token, undefined, 'DELETE');
const en = await call('/auth/v1/factors', token, { factor_type: 'totp', friendly_name: 'test ' + Date.now() });
ok('подключение защиты: получен ключ и адрес для QR-кода', en.status === 200 && en.data.totp?.secret && en.data.totp?.uri?.startsWith('otpauth://totp/'));
const factor = en.data.id, secret = en.data.totp.secret;
s = await call('/rest/v1/rpc/gimi_mfa_status_v144', token, {});
ok('пока код не подтверждён, защита не считается включённой', s.data.enabled === false);
token = await verify(token, factor, secret);
ok('после первого кода уровень входа aal2', claims(token).aal === 'aal2');
s = await call('/rest/v1/rpc/gimi_mfa_status_v144', token, {});
ok('защита включена, действия разрешены', s.data.enabled === true && s.data.ok === true);

// Новый вход только по паролю: защищённые действия закрыты на сервере
const weak = await login();
ok('новый вход по паролю — снова aal1', claims(weak).aal === 'aal1');
s = await call('/rest/v1/rpc/gimi_mfa_status_v144', weak, {});
ok('сервер видит: нужен код', s.data.enabled === true && s.data.ok === false);
let r = await call('/rest/v1/rpc/hochu_phone_v39', weak, { p_action: 'save', p_data: { phone: '', hidden: true } });
ok('без кода телефон изменить нельзя', r.status >= 400 && r.data.hint === 'mfa_required');
ok('без кода настройки телефона читаются', (await call('/rest/v1/rpc/hochu_phone_v39', weak, { p_action: 'settings', p_data: {} })).status === 200);
r = await call('/rest/v1/rpc/hochu_tariff_v35', weak, { p_action: 'submit', p_data: { id: '00000000-0000-4000-a000-000000000002', items: {}, note: '' } });
ok('без кода заявку на тариф отправить нельзя', r.status >= 400 && r.data.hint === 'mfa_required');
r = await call('/rest/v1/rpc/hochu_tariff_v35', weak, { p_action: 'prepare', p_data: { id: '00000000-0000-4000-a000-000000000002' } });
ok('без кода оплату подготовить нельзя', r.status >= 400 && r.data.hint === 'mfa_required');
ok('без кода конструктор тарифов читается', (await call('/rest/v1/rpc/hochu_tariff_v35', weak, { p_action: 'load', p_data: {} })).status === 200);
r = await call('/functions/v1/gimi-data-export-v144', weak, {});
ok('без кода выгрузка данных закрыта', r.status === 403 && r.data.mfa_required === true);
r = await call('/functions/v1/hochu-delete-account-v31', weak, { op: 'challenge' });
ok('без кода удаление аккаунта не начинается', r.status === 403 && r.data.mfa_required === true);
r = await call('/functions/v1/hochu-delete-account-v31', weak, { op: 'begin', password, confirmation: 'УДАЛИТЬ' });
ok('без кода удаление по паролю отклоняется', r.status === 403 && r.data.mfa_required === true);
r = await call('/auth/v1/user', weak, { password: password + 'x' }, 'PUT');
ok('без кода пароль сменить нельзя', r.status >= 400);
r = await call('/auth/v1/factors/' + factor, weak, undefined, 'DELETE');
ok('без кода защиту отключить нельзя', r.status >= 400);

// Вход с кодом
await nextStep();
const strong = await verify(weak, factor, secret);
ok('после кода уровень входа aal2', claims(strong).aal === 'aal2');
ok('с кодом телефон сохраняется', (await call('/rest/v1/rpc/hochu_phone_v39', strong, { p_action: 'save', p_data: { phone: '', hidden: true } })).status === 200);
r = await call('/functions/v1/hochu-delete-account-v31', strong, { op: 'begin', password: 'неверный-пароль', confirmation: 'УДАЛИТЬ' });
ok('с кодом удаление доходит до проверки пароля (и отклоняет неверный)', r.status === 401);

// Отключаем защиту
r = await call('/auth/v1/factors/' + factor, strong, undefined, 'DELETE');
ok('с кодом защита отключается', r.status === 200);
const plain = await login();
s = await call('/rest/v1/rpc/gimi_mfa_status_v144', plain, {});
ok('после отключения хватает пароля', s.data.enabled === false && s.data.ok === true);
console.log(`\nВсе проверки пройдены: ${passed}`);
