// ГИММИ 158 (AUDIT-133): окно gimmiCore.ask вместо системных prompt()/confirm() — ввод, отмена, подтверждение,
// окно «Скопируй ссылку» без отмены. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8974), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  try {
    const st = await S.openBrowser(browser, { origin, context: { viewport: { width: 390, height: 844 } } });
    const p = await st.open();
    let native = 0; p.on('dialog', d => { native++; d.dismiss(); });
    await p.waitForFunction(() => !!window.gimmiCore?.ask);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Причина', text: 'Минимум 4 символа', value: 'Нарушение' }); });
    await p.waitForSelector('dialog.ask-v158[open] input');
    const focused = await p.evaluate(() => document.activeElement?.matches('dialog.ask-v158 input'));
    await p.fill('dialog.ask-v158 input', 'Спам в переписке');
    await p.press('dialog.ask-v158 input', 'Enter');
    check('ввод: поле в фокусе, Enter возвращает текст, окно закрыто', focused && await p.evaluate(() => window.__ask) === 'Спам в переписке' && !(await p.$('dialog.ask-v158')), focused);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Причина' }); });
    await p.waitForSelector('dialog.ask-v158[open]');
    await p.keyboard.press('Escape');
    check('Escape — отмена (null)', await p.evaluate(() => window.__ask) === null);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: 'Удалить подписку?', input: false, ok: 'Удалить' }); });
    await p.waitForSelector('dialog.ask-v158[open]');
    const confirmView = await p.evaluate(() => ({ field: !!document.querySelector('dialog.ask-v158 input,dialog.ask-v158 textarea'), buttons: [...document.querySelectorAll('dialog.ask-v158 button')].map(b => b.textContent) }));
    await p.click('dialog.ask-v158 button[value=ok]');
    check('подтверждение: без поля, «Удалить»/«Отмена», ответ true', !confirmView.field && confirmView.buttons.join('|') === 'Удалить|Отмена' && await p.evaluate(() => window.__ask) === true, confirmView);
    await p.evaluate(() => { window.__ask = gimmiCore.ask({ title: '<b>Скопируй ссылку</b>', value: 'https://example.test/x', readonly: true, ok: 'Закрыть', cancel: null }); });
    await p.waitForSelector('dialog.ask-v158[open]');
    const copy = await p.evaluate(() => ({ html: document.querySelector('dialog.ask-v158 h3').innerHTML, ro: document.querySelector('dialog.ask-v158 input').readOnly, selected: document.querySelector('dialog.ask-v158 input').selectionEnd, buttons: document.querySelectorAll('dialog.ask-v158 button').length }));
    await p.click('dialog.ask-v158 button[value=ok]');
    check('«Скопируй ссылку»: текст выделен, только чтение, одна кнопка, заголовок экранирован', copy.ro && copy.selected === 22 && copy.buttons === 1 && copy.html.startsWith('&lt;b&gt;'), copy);
    check('системные окна не открывались', native === 0, native);
    await st.ctx.close();
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `ask_v158: не пройдено ${failed}` : 'ask_v158: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
