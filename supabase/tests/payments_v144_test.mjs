// ГИММИ 144: способ оплаты в запросе к ЮKassa (СБП / карта). Сеть и база не нужны: node supabase/tests/payments_v144_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paymentBody, paymentMode, shopMethods, checkoutUrl, verifiedPayment } from '../functions/hochu-payments-v35/payment-core.mjs';
let passed = 0; const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok ' + name); };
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
const source = readFileSync(new URL('../functions/hochu-payments-v35/index.ts', import.meta.url), 'utf8');
ok('без явной системы налогообложения оплата не включается', /tax!==null&&Number\.isInteger\(tax\)/.test(source) && !/!taxString\|\|/.test(source));
console.log(`\nВсе проверки пройдены: ${passed}`);
