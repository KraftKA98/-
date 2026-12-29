// Новый аудит, п. 537: окно «Удаление аккаунта» говорит о задержке, когда заявка ждёт больше часа.
// В памяти (JSDOM), без сети: ответ функции hochu-delete-account-v31 на «status» подставляется.
//   node supabase/tests/deletion_delay_v164_test.cjs
const { JSDOM } = require('jsdom');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail))); };
async function open(state) {
  const dom = new JSDOM('<div id="modal"></div>', { url: 'https://gimi.invalid/', runScripts: 'outside-only' }), w = dom.window;
  w.$ = id => w.document.getElementById(id); w.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  w.modal = ({ body }) => { w.$('modal').innerHTML = body; };
  w.db = { functions: { invoke: async (name, { body }) => ({ data: name === 'hochu-delete-account-v31' && body.op === 'status' ? state : null, error: null }) } };
  w.localStorage.setItem('hochu_deletion_receipt_v31', JSON.stringify({ id: '00000000-0000-4000-a000-000000000001', token: 'a'.repeat(64) }));
  w.eval(fs.readFileSync(path.join(root, 'core-helpers-v156.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(root, 'account-deletion-v31.js'), 'utf8') + ';window.deletionLandingV31 = deletionLandingV31; window.stopPoll = () => clearTimeout(deletionPollV31);');
  w.deletionLandingV31();
  await new Promise(r => setTimeout(r, 30));
  const host = w.$('deletionProgressV31'), out = { text: host.textContent, link: host.querySelector('a')?.getAttribute('href') || '' };
  w.stopPoll(); w.close();
  return out;
}
(async () => {
  let r = await open({ stage: 'files', finished: false, delayed: true });
  check('заявка ждёт больше часа: «Удаление задерживается, мы уже разбираемся» и адрес поддержки', /Удаление задерживается, мы уже разбираемся\./.test(r.text) && /Поддержка: гими@гими\.рф/.test(r.text) && r.link === 'mailto:гими@гими.рф' && !/Удаляем файлы/.test(r.text), r);
  r = await open({ stage: 'files', finished: false, delayed: false });
  check('обычное ожидание: название шага, без слов о задержке', /Удаляем файлы/.test(r.text) && !/задерживается/.test(r.text) && r.link === '', r);
  r = await open({ stage: 'files', finished: false });
  check('ответ прежней базы без признака задержки показывается как раньше', /Удаляем файлы/.test(r.text) && !/задерживается/.test(r.text), r);
  r = await open({ stage: 'done', finished: true, delayed: false });
  check('удаление завершено: итоговый текст', /Аккаунт и связанные данные удалены/.test(r.text), r);
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
