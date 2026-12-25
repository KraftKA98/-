// ГИММИ 144: способ оплаты в запросе к ЮKassa (СБП / карта). Сеть и база не нужны: node supabase/tests/payments_v144_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paymentBody, paymentMode, shopMethods, checkoutUrl, verifiedPayment, minor, sameSecret, webhookAllowed } from '../functions/hochu-payments-v35/payment-core.mjs';
import { paymentHandler } from '../functions/hochu-payments-v35/payment-handler.mjs';
let passed = 0; const ok = (name, cond, detail) => { assert(cond, name + (detail === undefined ? '' : ': ' + JSON.stringify(detail).slice(0, 600))); passed++; console.log('ok ' + name); };
const order = { id: '11111111-1111-4111-a111-111111111111', amount_minor: 29900, snapshot: { lines: [{ title: 'Отчёты', qty: 1, unit_minor: 19900 }, { title: 'Заявка', qty: 2, unit_minor: 5000 }] } };
const args = [order, 'buyer@example.com', 'https://example.com/?payment_order=' + order.id, 1, null];
const sbp = paymentBody(...args, 'sbp'), card = paymentBody(...args, 'bank_card'), legacy = paymentBody(...args);
ok('СБП: способ и подтверждение переходом', sbp.payment_method_data.type === 'sbp' && sbp.confirmation.type === 'redirect' && sbp.confirmation.return_url === args[2]);
ok('карта: способ bank_card', card.payment_method_data.type === 'bank_card' && card.confirmation.type === 'redirect');
ok('без способа запрос прежний: выбор на странице ЮKassa', !('payment_method_data' in legacy));
for (const b of [sbp, card, legacy]) ok('чек и email сохраняются', b.receipt.customer.email === 'buyer@example.com' && b.receipt.items.length === 2 && b.amount.value === '299.00' && b.capture === true);
assert.throws(() => paymentBody(...args, 'qiwi'), /Unknown payment method/); ok('неизвестный способ отклоняется', true);
ok('СБП показывается, только если включена в магазине', shopMethods({ payment_methods: ['bank_card', 'sbp', 'yoo_money'] }).join() === 'sbp,bank_card' && shopMethods({ payment_methods: ['bank_card'] }).join() === 'bank_card' && shopMethods(null).join() === 'bank_card');
ok('адрес оплаты СБП на yoomoney.ru принимается', checkoutUrl('https://yoomoney.ru/checkout/payments/v2/contract/sbp?orderId=2f6d') .startsWith('https://yoomoney.ru/'));
assert.throws(() => checkoutUrl('https://yoomoney.ru.evil.example/pay')); assert.throws(() => checkoutUrl('http://yoomoney.ru/pay')); ok('посторонние адреса оплаты отклоняются', true);
const p = verifiedPayment({ id: '22222222-2222-4222-a222-222222222222', status: 'pending', paid: false, test: true, amount: { value: '299.00', currency: 'RUB' }, metadata: { hochu_order_id: order.id }, payment_method: { type: 'sbp' }, confirmation: { type: 'redirect', confirmation_url: 'https://yoomoney.ru/checkout/payments/v2/contract/sbp?orderId=1' } }, order.id, 'test');
ok('ответ ЮKassa по СБП проходит проверку', p.status === 'pending' && p.amount_minor === 29900 && p.confirmation_url.includes('/sbp'));
// 164.3.86 (аудит, п. 220): признак способа расчёта и обязательные налоговые коды.
ok('подписка включается сразу — «полный расчёт»', paymentMode([{ code: 'buyer_month' }]) === 'full_payment');
ok('PRO продавца включается сразу — «полный расчёт» (п. 241)', paymentMode([{ code: 'seller_pro' }]) === 'full_payment');
ok('инструменты подключает владелец — «предоплата 100 %»', paymentMode([{ code: 'store' }, { code: 'buyer_month' }]) === 'full_prepayment' && paymentMode([]) === 'full_prepayment' && sbp.receipt.items.every(i => i.payment_mode === 'full_prepayment'));
{ const month = paymentBody({ id: order.id, amount_minor: 19900, snapshot: { lines: [{ code: 'buyer_month', title: 'Подписка', qty: 1, unit_minor: 19900 }] } }, 'buyer@example.com', args[2], 1, 2, 'sbp').receipt;
  ok('чек подписки: полный расчёт, без НДС, УСН «доходы»', month.items[0].payment_mode === 'full_payment' && month.items[0].vat_code === 1 && month.items[0].payment_subject === 'service' && month.tax_system_code === 2); }
const source = readFileSync(new URL('../functions/hochu-payments-v35/payment-handler.mjs', import.meta.url), 'utf8');
ok('без явной системы налогообложения оплата не включается', /tax!==null&&Number\.isInteger\(tax\)/.test(source) && !/!taxString\|\|/.test(source));

// ── Новый аудит, п. 532: отказы. До включения оплаты каждая сверка платежа закреплена проверкой: уберёшь сверку — проверка упадёт.
// 1. Ответ ЮKassa о платеже (verifiedPayment): в базу уходит только платёж этого заказа, в рублях, настоящий и оплаченный.
const PAY = '22222222-2222-4222-a222-222222222222', OTHER = '33333333-3333-4333-a333-333333333333';
const yk = (over = {}) => ({ id: PAY, status: 'succeeded', paid: true, test: false, amount: { value: '1199.00', currency: 'RUB' }, metadata: { hochu_order_id: order.id }, ...over });
const refusal = (payment, mode = 'live', id = order.id) => { try { verifiedPayment(payment, id, mode); return 'принято'; } catch (e) { return e.message; } };
ok('верный платёж проходит: сумма в копейках, признаки без изменений', (v => v.order_id === order.id && v.payment_id === PAY && v.amount_minor === 119900 && v.currency === 'RUB' && v.status === 'succeeded' && v.paid === true && v.test === false && v.refunded_minor === 0)(verifiedPayment(yk(), order.id, 'live')));
ok('платёж 1 ₽ уходит в базу как 1 ₽, а не как сумма заказа: сверяет база', verifiedPayment(yk({ amount: { value: '1.00', currency: 'RUB' } }), order.id, 'live').amount_minor === 100);
for (const [name, payment, reason, mode] of [
  ['платёж чужого заказа', yk({ metadata: { hochu_order_id: OTHER } }), 'Invalid authoritative payment'],
  ['платёж без номера заказа', yk({ metadata: {} }), 'Invalid authoritative payment'],
  ['платёж без сведений о заказе', yk({ metadata: undefined }), 'Invalid authoritative payment'],
  ['другая валюта', yk({ amount: { value: '1199.00', currency: 'USD' } }), 'Invalid authoritative payment'],
  ['суммы нет', yk({ amount: undefined }), 'Invalid authoritative payment'],
  ['возврат в другой валюте', yk({ refunded_amount: { value: '10.00', currency: 'USD' } }), 'Invalid authoritative payment'],
  ['пробный платёж в боевом режиме', yk({ test: true }), 'Invalid authoritative payment'],
  ['настоящий платёж в пробном режиме', yk(), 'Invalid authoritative payment', 'test'],
  ['вид платежа не указан', yk({ test: undefined }), 'Invalid authoritative payment'],
  ['номер платежа не похож на номер ЮKassa', yk({ id: '../payments/1' }), 'Invalid authoritative payment'],
  ['неизвестное состояние', yk({ status: 'authorized' }), 'Invalid authoritative payment'],
  ['«успешно» без признака «оплачено»', yk({ paid: false }), 'Payment not paid'],
  ['«успешно», признак «оплачено» строкой', yk({ paid: 'true' }), 'Payment not paid'],
  ['сумма числом, а не строкой с копейками', yk({ amount: { value: 1199, currency: 'RUB' } }), 'Invalid provider amount'],
  ['сумма без копеек', yk({ amount: { value: '1199', currency: 'RUB' } }), 'Invalid provider amount'],
  ['отрицательная сумма', yk({ amount: { value: '-1.00', currency: 'RUB' } }), 'Invalid provider amount'],
  ['возврат с неверной суммой', yk({ refunded_amount: { value: '1e3', currency: 'RUB' } }), 'Invalid provider amount'],
  ['адрес оплаты не ЮKassa', yk({ status: 'pending', paid: false, confirmation: { confirmation_url: 'https://yoomoney.ru.evil.example/pay' } }), 'Invalid checkout URL'],
  ['ответа нет', null, 'Invalid authoritative payment'],
]) ok('отказ: ' + name, refusal(payment, mode) === reason);
ok('сумма: рубли и копейки без округлений', minor('1199.00') === 119900 && minor('0.01') === 1 && minor('9999999999.99') === 999999999999);
ok('возврат уходит в базу как есть: сверяет база', verifiedPayment(yk({ refunded_amount: { value: '1199.01', currency: 'RUB' } }), order.id, 'live').refunded_minor === 119901);

// 2. Секрет в адресе уведомления.
const TOKEN = 'k'.repeat(40);
ok('уведомление: верный секрет принимается', webhookAllowed('https://f.test/hochu-payments-v35?token=' + TOKEN, TOKEN) && sameSecret(TOKEN, TOKEN));
ok('уведомление: без секрета, с чужим, с частью секрета, с пустым — отказ', ['https://f.test/x', 'https://f.test/x?token=', 'https://f.test/x?token=' + 'z'.repeat(40), 'https://f.test/x?token=' + TOKEN.slice(1), 'https://f.test/x?token=' + TOKEN + 'k', 'не адрес'].every(u => !webhookAllowed(u, TOKEN)) && !webhookAllowed('https://f.test/x?token=', '') && !webhookAllowed('https://f.test/x', undefined) && !sameSecret(null, null));

// 3. Весь путь запроса — с подставной ЮKassa и базой (paymentHandler).
const ORDER = order.id, ME = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', STRANGER = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service-key', SUPABASE_ANON_KEY: 'anon-key', YOOKASSA_SHOP_ID: 'shop', YOOKASSA_SECRET_KEY: 'shop-secret', YOOKASSA_MODE: 'live',
  HOCHU_BILLING_ENABLED: 'true', HOCHU_APP_URL: 'https://site.test/app/', YOOKASSA_WEBHOOK_TOKEN: TOKEN, YOOKASSA_VAT_CODE: '1', YOOKASSA_TAX_SYSTEM_CODE: '2' };
function world(over = {}) {
  const w = { payments: { [PAY]: yk() }, refunds: {}, owner: ME, email: 'buyer@example.com', confirmed: true, order: { id: ORDER, status: 'payment_pending', provider_id: PAY, provider_test: false, amount_minor: 119900 }, dbStatus: 200, calls: [], logs: [], env: ENV, ...over };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const net = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null, auth = init.headers?.authorization || '';
    w.calls.push({ host: u.host, path: u.pathname, method: init.method || 'GET', body, auth, apikey: init.headers?.apikey });
    if (u.host === 'api.yookassa.ru') {
      if (auth !== 'Basic ' + btoa('shop:shop-secret')) return json({}, 401);
      const [, , kind, id] = u.pathname.split('/');
      if (kind === 'payments' && id) return w.payments[id] ? json(w.payments[id]) : json({}, 404);
      if (kind === 'refunds' && id) return w.refunds[id] ? json(w.refunds[id]) : json({}, 404);
      if (kind === 'me') return json({ payment_methods: ['bank_card', 'sbp'] });
      return json({}, 404);
    }
    if (u.pathname === '/auth/v1/user') return auth === 'Bearer user-token' ? json({ id: ME, email: w.email, email_confirmed_at: w.confirmed ? '2026-01-01' : null }) : json({}, 401);
    if (u.pathname === '/rest/v1/rpc/hochu_tariff_v35') return json({ order: { ...w.order, user_id: w.owner } });
    if (u.pathname === '/rest/v1/rpc/hochu_payment_sync_v35') return w.dbStatus === 200 ? json({ id: body.p_data.order_id, status: 'paid', test: body.p_data.test }) : json({ message: 'Payment identity or amount mismatch' }, w.dbStatus);
    return json({}, 404);
  };
  const handle = paymentHandler(name => w.env[name], net, (...a) => w.logs.push(a.join(' ')));
  w.post = async (body, { token = 'user-token', url = 'https://f.test/hochu-payments-v35' } = {}) => { const r = await handle(new Request(url, { method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };
  w.hook = (event = 'payment.succeeded', id = PAY, token = TOKEN) => w.post({ type: 'notification', event, object: { id } }, { token: null, url: 'https://f.test/hochu-payments-v35' + (token === null ? '' : '?token=' + token) });
  w.synced = () => w.calls.filter(c => c.path.endsWith('/hochu_payment_sync_v35')).map(c => c.body.p_data);
  w.asked = () => w.calls.filter(c => c.host === 'api.yookassa.ru').length;
  return w;
}
{ // Уведомление ЮKassa
  let w = world(), r = await w.hook();
  ok('уведомление с секретом: платёж переспрошен у ЮKassa и записан в базу служебным ключом', r.status === 200 && r.body.ok === true && w.asked() === 1 && w.synced().length === 1 && w.synced()[0].order_id === ORDER && w.synced()[0].payment_id === PAY && w.synced()[0].amount_minor === 119900 && w.calls.at(-1).auth === 'Bearer service-key');
  for (const [name, token] of [['без секрета', null], ['с чужим секретом', 'z'.repeat(40)], ['с частью секрета', TOKEN.slice(0, 39)]]) {
    w = world(); r = await w.hook('payment.succeeded', PAY, token);
    ok(`уведомление ${name}: отказ 403, ни ЮKassa, ни база не тронуты`, r.status === 403 && r.body.error === 'Webhook forbidden' && w.calls.length === 0);
  }
  w = world({ env: { ...ENV, YOOKASSA_WEBHOOK_TOKEN: '' } }); r = await w.hook('payment.succeeded', PAY, '');
  ok('секрет не задан: уведомления не принимаются', r.status === 403 && w.calls.length === 0);
  w = world(); r = await w.hook('payment.unknown');
  ok('незнакомое событие: база не тронута', r.status === 503 && w.calls.length === 0);
  w = world(); r = await w.hook('payment.succeeded', '../../me');
  ok('номер платежа в уведомлении не похож на номер: ЮKassa не спрашиваем', r.status === 400 && w.calls.length === 0);
  for (const [name, payment, status] of [
    ['платёж без номера нашего заказа', yk({ metadata: {} }), 400],
    ['пробный платёж вместо настоящего', yk({ test: true }), 502],
    ['«успешно» без признака «оплачено»', yk({ paid: false }), 502],
    ['другая валюта', yk({ amount: { value: '1199.00', currency: 'USD' } }), 502],
    ['в ответе ЮKassa другой номер платежа, не похожий на номер', yk({ id: 'x' }), 502],
  ]) { w = world({ payments: { [PAY]: payment } }); r = await w.hook(); ok(`уведомление, ${name}: отказ ${status}, в базу ничего не записано`, r.status === status && w.synced().length === 0 && w.asked() === 1, r); }
  w = world({ payments: { [PAY]: yk({ amount: { value: '1.00', currency: 'RUB' } }) }, dbStatus: 400 }); r = await w.hook();
  ok('платёж 1 ₽ за заказ на 1 199 ₽: в базу ушёл ровно 1 ₽, база отказала — ответ 502 и строка в журнале', r.status === 502 && w.synced().length === 1 && w.synced()[0].amount_minor === 100 && w.logs.length === 1 && /database_rejected/.test(w.logs[0]));
  const REFUND = '44444444-4444-4444-a444-444444444444';
  w = world({ payments: { [PAY]: yk({ refunded_amount: { value: '500.00', currency: 'RUB' } }) }, refunds: { [REFUND]: { id: REFUND, status: 'succeeded', payment_id: PAY } } }); r = await w.hook('refund.succeeded', REFUND);
  ok('возврат: сумма берётся из платежа, переспрошенного у ЮKassa', r.status === 200 && w.asked() === 2 && w.synced().length === 1 && w.synced()[0].refunded_minor === 50000 && w.synced()[0].amount_minor === 119900);
  w = world({ refunds: { [REFUND]: { id: REFUND, status: 'pending', payment_id: PAY } } }); r = await w.hook('refund.succeeded', REFUND);
  ok('возврат ещё не проведён: в базу ничего не записано', r.status === 200 && w.synced().length === 0);
}
{ // Проверка оплаты вошедшим человеком
  let w = world(), r = await w.post({ action: 'check', id: ORDER });
  ok('свой заказ: платёж переспрошен у ЮKassa и записан', r.status === 200 && r.body.status === 'paid' && w.asked() === 1 && w.synced().length === 1 && w.calls.find(c => c.path.endsWith('/hochu_tariff_v35')).auth === 'Bearer user-token' && w.calls.find(c => c.path.endsWith('/hochu_tariff_v35')).apikey === 'anon-key');
  w = world({ owner: STRANGER }); r = await w.post({ action: 'check', id: ORDER });
  ok('чужой заказ: отказ 403, ЮKassa не спрашиваем, в базу ничего не пишем', r.status === 403 && r.body.error === 'Заказ недоступен' && w.asked() === 0 && w.synced().length === 0, r);
  w = world({ payments: { [PAY]: yk({ metadata: { hochu_order_id: OTHER } }) } }); r = await w.post({ action: 'check', id: ORDER });
  ok('за заказом числится платёж чужого заказа: отказ, в базу ничего не записано', r.status === 502 && w.synced().length === 0 && w.asked() === 1, r);
  for (const [name, token] of [['без входа', null], ['с публичным ключом вместо входа', 'anon-key'], ['со служебным ключом', 'service-key']]) {
    w = world(); r = await w.post({ action: 'check', id: ORDER }, { token });
    ok(`проверка оплаты ${name}: отказ 401, запросов нет`, r.status === 401 && w.calls.length === 0, r);
  }
  w = world(); r = await w.post({ action: 'check', id: ORDER }, { token: 'stale-token' });
  ok('устаревший вход: отказ 401, заказ не читается', r.status === 401 && w.calls.length === 1 && w.calls[0].path === '/auth/v1/user');
  w = world({ confirmed: false }); r = await w.post({ action: 'check', id: ORDER });
  ok('почта не подтверждена: отказ 403', r.status === 403 && w.asked() === 0 && w.synced().length === 0);
  w = world({ env: { ...ENV, HOCHU_BILLING_ENABLED: 'false' } }); r = await w.post({ action: 'create', id: ORDER, accept_terms: true });
  ok('приём оплаты выключен: новый платёж не создаётся', r.status === 503 && r.body.error === 'Приём оплаты пока выключен' && w.asked() === 0 && !w.calls.some(c => c.method === 'POST' && c.host === 'api.yookassa.ru'));
  w = world({ env: { ...ENV, HOCHU_BILLING_ENABLED: 'false' } }); r = await w.post({ action: 'status' }, { token: null });
  ok('состояние оплаты при выключенном приёме: «не подключена», сети нет', r.status === 200 && r.body.enabled === false && w.calls.length === 0);
  w = world(); await w.post({ action: 'check', id: ORDER });
  ok('ключ магазина уходит только в ЮKassa, служебный ключ базы — только на запись платежа', w.calls.length === 4 && w.calls.every(c => (c.host === 'api.yookassa.ru') === c.auth.startsWith('Basic ') && (c.auth === 'Bearer service-key') === c.path.endsWith('/hochu_payment_sync_v35') && (c.apikey === 'service-key') === c.path.endsWith('/hochu_payment_sync_v35')), w.calls);
}
const flat = readFileSync(new URL('../functions/hochu-payments-v35/index.ts', import.meta.url), 'utf8');
ok('index.ts только подключает обработчик: своей логики и секретов в нём нет', /serveWithCors\(paymentHandler\(\(name:string\)=>Deno\.env\.get\(name\)\),\{'Cache-Control':'no-store'\}\);/.test(flat) && flat.split('\n').filter(l => l && !l.startsWith('//')).length === 3);
console.log(`\nВсе проверки пройдены: ${passed}`);
