// ГИММИ (новый аудит, пп. 460, 481, 482): общие шаги браузерных тестов на экране сделки.
//  · rows — раскрыть строки «Условия», «Передача», «Чеки и гарантия», «История», «Что-то не так»;
//  · slide — провести круг «Проведи, чтобы завершить» (доля пути: 1 — до конца, 0.5 — отпустить на середине);
//  · later — закрыть окно оценки («Позже») или окно завершения («Не сейчас»);
//  · cancel — отменить сделку: готовая причина или «Другое» со своими словами.
const FINISH = 'dialog.g-deal-finish[open]';
const rows = (page, name) => page.evaluate(n => { for (const d of document.querySelectorAll('.overlay.show #dealFlowPanel details.g-deal-row')) if (!n || d.dataset.dealRow === n) d.open = true; }, name || '');
async function slide(page, part = 1) {
  await page.waitForSelector(FINISH + ' .g-slide-knob', { timeout: 12000 });
  // круг после прошлой попытки пружинит назад: берём его, только когда он остановился, иначе указатель промахнётся
  await page.evaluate(sel => Promise.all(document.querySelector(sel + ' .g-slide').getAnimations({ subtree: true }).map(x => x.finished.catch(() => {}))), FINISH);
  const b = await page.evaluate(sel => { const k = document.querySelector(sel + ' .g-slide-knob').getBoundingClientRect(), t = document.querySelector(sel + ' .g-slide').getBoundingClientRect(); return { x: k.x + k.width / 2, y: k.y + k.height / 2, max: t.width - k.width - 8 }; }, FINISH);
  await page.mouse.move(b.x, b.y); await page.mouse.down();
  await page.mouse.move(b.x + b.max * part / 2, b.y, { steps: 3 }); await page.mouse.move(b.x + b.max * part + (part === 1 ? 6 : 0), b.y, { steps: 3 });
  await page.mouse.up();
}
const later = async page => { await page.click(FINISH + ' [data-finish="close"]'); await page.waitForFunction(() => !document.querySelector('dialog.g-deal-finish'), null, { timeout: 8000 }).catch(() => {}); };
async function cancel(page, why, words = '') {
  await page.waitForSelector('.overlay.show #dealCancelForm', { timeout: 12000 });
  await page.check(`.overlay.show #dealCancelForm input[name=why][value="${why}"]`);
  if (words) await page.fill('.overlay.show #dealCancelForm textarea[name=note]', words);
  await page.click('.overlay.show #dealCancelForm [type=submit]');
}
module.exports = { FINISH, rows, slide, later, cancel };
