// Pure regression: each ordinary deal-state label remains full, while its capsule label is concise.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { dealState } = createRequire(import.meta.url)('../../clarity-v121.js');
const examples = [
  ['selected', {}, {}, 'Подтверди условия'],
  ['selected', {}, { deliveryUnknown: true }, 'Согласуй доставку'],
  ['selected', { date_proposed: true }, {}, 'Подтверди дату'],
  ['selected', { way: 'delivery' }, {}, 'Согласуй передачу'],
  ['selected', { buyer_agreed: true }, {}, 'Ждём продавца'],
  ['selected', { seller_agreed: true, role: 'seller' }, {}, 'Ждём покупателя'],
  ['agreed', { availability: 'expected', overdue: true }, {}, 'Уточни срок'],
  ['agreed', { availability: 'expected' }, {}, 'Ждём поступления'],
  ['agreed', {}, {}, 'Продавец готовит'],
  ['agreed', { role: 'seller' }, {}, 'Подготовь заказ'],
  ['agreed', { role: 'seller' }, { service: true }, 'Начни работу'],
  ['ready', {}, {}, 'Заказ готов'],
  ['shipped', {}, {}, 'Заказ отправлен'],
  ['ready', { role: 'seller' }, {}, 'Ждём получения'],
  ['started', {}, { service: true }, 'Идёт работа'],
  ['started', { role: 'seller' }, { service: true }, 'Отметь готовность'],
  ['work_done', {}, { service: true }, 'Проверь результат'],
  ['received', { role: 'seller' }, {}, 'Ждём завершения']
];
for (const [stage, row, ctx, expected] of examples) {
  const state = dealState({ role: 'buyer', stage, ...row }, ctx);
  assert.equal(state.capsuleLabel, expected, state.label);
  assert.ok(state.capsuleLabel.length <= 20);
  assert.ok(state.label.length > 0);
}
assert.equal(dealState({role:'buyer',stage:'selected'}, {}).label, 'Требуется подтверждение условий');
console.log('18 short deal labels: OK');
