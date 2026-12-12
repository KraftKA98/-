// Проверка серверной логики отправки SMS (без сети и без реального агрегатора). Запуск: node supabase/tests/sms_hook_v114_test.mjs
import { createHmac } from 'node:crypto';
import { handleHook, normalizePhone, maskPhone, smsText } from '../functions/gimi-sms-hook-v114/sms-core.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail))); };
const RAW = Buffer.from('test-hook-secret-0123456789abcdef').toString('base64'), SECRET = 'v1,whsec_' + RAW, NOW = 1800000000;
function signed(payload, { secret = RAW, stamp = NOW, id = 'msg_1' } = {}) {
  const body = JSON.stringify(payload), sig = createHmac('sha256', Buffer.from(secret, 'base64')).update(`${id}.${stamp}.${body}`).digest('base64');
  return { body, headers: new Headers({ 'webhook-id': id, 'webhook-timestamp': String(stamp), 'webhook-signature': 'v1,' + sig }) };
}
const calls = [];
const fetcher = reply => async (url, init) => { calls.push({ url: String(url), body: String(init.body) }); return { ok: true, status: 200, json: async () => reply(String(init.body)) }; };
const smsruOk = body => { const to = new URLSearchParams(body).get('to'); return { status: 'OK', sms: { [to]: { status: 'OK', status_code: 100 } } }; };
const env = { GIMI_SMS_HOOK_SECRET: SECRET, GIMI_SMS_PROVIDER: 'smsru', GIMI_SMSRU_API_ID: 'test-key' };
const good = { user: { id: 'u1', phone: '79991234567' }, sms: { otp: '482913' } };

check('номер: мобильный РФ принимается в разных записях', normalizePhone('+7 999 123-45-67') === '+79991234567' && normalizePhone('79991234567') === '+79991234567');
check('номер: городской, иностранный, короткий, пустой — отклоняются', [ '+74951234567', '+380501234567', '+7999123', '', null, '89991234567' ].every(p => normalizePhone(p) === null));
let r = await handleHook({ ...signed(good), env, fetcher: fetcher(smsruOk), now: NOW });
check('верная подпись и номер: SMS передана агрегатору один раз', r.status === 200 && calls.length === 1 && calls[0].url.startsWith('https://sms.ru/') && calls[0].body.includes('482913'), r);
check('в журнале нет полного номера и кода', !/9991234567|482913/.test(r.log) && /\+7•+67/.test(r.log), r.log);
calls.length = 0;
r = await handleHook({ ...signed(good, { secret: Buffer.from('other-secret-0123456789abcdef').toString('base64') }), env, fetcher: fetcher(smsruOk), now: NOW });
check('чужая подпись: отказ, SMS не отправляется', r.status === 401 && calls.length === 0, r);
r = await handleHook({ ...signed(good, { stamp: NOW - 900 }), env, fetcher: fetcher(smsruOk), now: NOW });
check('старый (повторённый) запрос: отказ', r.status === 401 && calls.length === 0, r);
r = await handleHook({ body: JSON.stringify(good), headers: new Headers(), env, fetcher: fetcher(smsruOk), now: NOW });
check('запрос без подписи: отказ', r.status === 401 && calls.length === 0);
for (const phone of ['74951234567', '380501234567', '7999', '']) { r = await handleHook({ ...signed({ ...good, user: { phone } }), env, fetcher: fetcher(smsruOk), now: NOW }); check(`сервер отклоняет номер «${phone || 'пусто'}» с понятной ошибкой`, r.status === 400 && /мобильный номер России/.test(r.body.error.message) && calls.length === 0, r); }
r = await handleHook({ ...signed(good), env: { GIMI_SMS_HOOK_SECRET: SECRET }, fetcher: fetcher(smsruOk), now: NOW });
check('агрегатор не подключён: «пока не подключена», никуда не ходим', r.status === 503 && /не подключена/.test(r.body.error.message) && calls.length === 0, r);
r = await handleHook({ ...signed(good), env, fetcher: fetcher(() => ({ status: 'OK', sms: { '79991234567': { status: 'ERROR', status_code: 207 } } })), now: NOW });
check('отказ агрегатора: ошибка без номера и кода в ответе и журнале', r.status === 502 && !/9991234567|482913/.test(JSON.stringify(r)), r);
calls.length = 0;
r = await handleHook({ ...signed(good), env, fetcher: async () => { throw new Error('network down'); }, now: NOW });
check('агрегатор недоступен: ошибка, без падения', r.status === 502 && !/network down/.test(JSON.stringify(r.body)), r);
calls.length = 0;
r = await handleHook({ ...signed(good), env: { GIMI_SMS_HOOK_SECRET: SECRET, GIMI_SMS_PROVIDER: 'smsc', GIMI_SMSC_LOGIN: 'l', GIMI_SMSC_PASSWORD: 'p' }, fetcher: fetcher(() => ({ id: 1, cnt: 1 })), now: NOW });
check('второй агрегатор (smsc): запрос уходит на его адрес', r.status === 200 && calls[0]?.url.startsWith('https://smsc.ru/'), r);
check('текст SMS и маска номера', smsText('123456') === 'Гимми: код входа 123456. Никому его не сообщайте.' && maskPhone('+79991234567') === '+7•••••••67');
console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`); process.exit(failed ? 1 : 0);
