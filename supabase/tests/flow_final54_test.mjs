import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const source = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const { window: w } = new JSDOM('<form><input required name="price"><textarea required></textarea><button type="submit" aria-label="Отправить сообщение"><svg></svg></button></form>', { runScripts: 'outside-only' });
w.eval('function friendlyFieldErrorV54(){return "Заполни это поле"}');
w.eval(source('forms-comfort-v54.js').split('function showUploadProgressV54')[0]);
const form = w.document.querySelector('form'), price = form.elements.price, button = form.querySelector('button');
const event = new w.Event('invalid', { cancelable: true });
price.dispatchEvent(event);
form.querySelector('textarea').dispatchEvent(new w.Event('invalid', { cancelable: true }));
await new Promise(resolve => w.setTimeout(resolve, 0));
assert.equal(event.defaultPrevented, true);
assert.equal(w.document.activeElement, price);
assert.equal(price.getAttribute('aria-invalid'), 'true');
assert.equal(w.document.querySelectorAll('.field-error-v54').length, 2);
w.eval(source('ease-v52.js'));
for (const failure of ['lost', 'fix', null]) {
  const state = w.beginSubmitV52(form, 'Отправляем…');
  if (failure) { const e = w.document.createElement('p'); e.dataset.submitFeedbackV52 = failure; form.append(e); }
  w.endSubmitV52(state, !!failure);
  assert(button.querySelector('svg'), 'arrow after ' + failure);
  assert.equal(button.textContent, '');
}
console.log('flow_final54: field errors + icon');
w.close();
const code = source('navigation-profile-v50.js');
const enter = code.slice(code.indexOf('function enterViewV50('), code.indexOf('function enterPageV50('));
const frames = new Function(`
let requestEditorState, crowdDraftV43, viewRestoreCleanupV50, mode = 'activity', viewRestoringV50,
    viewCurrentV50, viewLooseV50, viewFramesV50 = [], viewTapV50, viewOpeningV50;
const accountStampV29 = () => 'user', pageViewV50 = () => ({key:'page:activity', modal:false, page:mode, stamp:'user'}),
    captureViewV50 = x => x, updateViewBackV50 = () => {}, gimmiCore = {hooks:{run(){}}};
${enter}
for (const key of ['deal-flow:1','growth:Дата передачи','deal-flow:1','growth:Дата передачи','deal-flow:1']) enterViewV50(key, () => {});
return viewFramesV50.map(x => x.key);
`)();
assert.deepEqual(frames, ['page:activity']);
const notice = source('launch-v62.js');
const accountNotice = source('notices-v157.js');
const past = new Function('window', 'requests', 'deals', 'offers', `
${notice.slice(notice.indexOf('const noticeWishV164'), notice.indexOf('function noticePicV164'))}
${accountNotice.slice(accountNotice.indexOf('window.gimmiNoticePast ='), accountNotice.indexOf("gimmiCore.hooks.on('notices:loaded', window.gimmiNoticePast.read"))}
return window.gimmiNoticePast.state;
`)({}, [{ id:'r', status:'closed' }], [{offer_id:'o',request_id:'r',status:'completed'}], [{id:'o',request_id:'r'}]);
assert.equal(past({title:'Заказ отправлен',offer_id:'o'}), 'Сделка завершена');
assert.equal(past({title:'Новое предложение',request_id:'r'}), 'Сделка завершена');
assert.equal(past({title:'Сделка завершена',offer_id:'o'}), '');
assert.equal(past({title:'Новое сообщение',offer_id:'o'}), '');
console.log('flow_final54: window history + closed notices');
