// ГИММИ, новый аудит, п. 513: страница «Проверить сообщение» (guide/check/) в браузере — база не нужна.
//  · обманное сообщение — «Похоже на обман» с признаком, фрагментом и советом; обычное — «Явных признаков обмана нет»;
//  · при проверке страница не делает ни одного запроса (текст остаётся на устройстве);
//  · телефон 390 и компьютер 1280, светлая и тёмная тема: ничего не вылезает за экран, кнопки не меньше 44 px.
// Запуск: PORT=<порт> node supabase/tests/check_message_v164_browser.cjs   (SHOTS=<папка> — снимки экрана)
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8751), URL = `http://localhost:${PORT}/guide/check/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 600))); };
const SCAM = 'Оформил доставку СДЭК, оплатите по ссылке https://cdek-oplata.site/pay/8841 и назовите код из смс', FINE = 'Здравствуйте, стол ещё продаётся? Могу забрать завтра после шести';

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    for (const [width, height, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [1280, 800, 'light'], [1280, 800, 'dark']]) {
      const tag = `${width}, ${scheme === 'dark' ? 'тёмная' : 'светлая'}`;
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme }), page = await ctx.newPage();
      const errors = [], asked = [];
      page.on('pageerror', e => errors.push(String(e)));
      await page.goto(URL, { waitUntil: 'networkidle' });
      page.on('request', r => asked.push(r.url()));
      check(`${tag}: поле, кнопка и обещание «текст никуда не отправляется»`, await page.evaluate(() => !!document.querySelector('#checkText') && document.querySelector('#checkForm .btn[type=submit]').innerText.trim() === 'Проверить' && /никуда не отправляется/.test(document.querySelector('#checkForm .hint').innerText) && document.querySelector('#checkResult').hidden));
      await page.fill('#checkText', SCAM);
      await page.click('#checkForm .btn[type=submit]');
      const bad = await page.evaluate(() => { const r = document.querySelector('#checkResult'); return { hidden: r.hidden, cls: r.className, title: r.querySelector('h2')?.innerText, items: [...r.querySelectorAll('li b')].map(b => b.innerText), mark: r.querySelector('mark')?.innerText || '', text: r.innerText }; });
      check(`${tag}: обманное сообщение — «Похоже на обман», признаки названы, подозрительное место выделено`, !bad.hidden && bad.title === 'Похоже на обман' && /check-bad/.test(bad.cls) && bad.items.includes('Просьба сообщить код из SMS') && bad.items.some(t => /доставк|Ссылка/.test(t)) && bad.mark.length > 3 && /Не|Никому/.test(bad.text), bad);
      const fit = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth <= innerWidth, low: [...document.querySelectorAll('#checkForm .btn')].every(b => b.getBoundingClientRect().height >= 44), box: (() => { const r = document.querySelector('#checkResult').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })() }));
      check(`${tag}: ничего не вылезает за экран, кнопки не меньше 44 px`, fit.wide && fit.low && fit.box, fit);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/check-${width}-${scheme}.png`, fullPage: true });
      await page.fill('#checkText', FINE);
      await page.click('#checkForm .btn[type=submit]');
      const calm = await page.evaluate(() => { const r = document.querySelector('#checkResult'); return { title: r.querySelector('h2')?.innerText, text: r.innerText, cls: r.className }; });
      check(`${tag}: обычное сообщение — «Явных признаков обмана нет», но «не плати заранее»`, calm.title === 'Явных признаков обмана нет' && /Это не гарантия/.test(calm.text) && /Не плати заранее/.test(calm.text) && /check-calm/.test(calm.cls), calm);
      await page.click('#checkClear');
      check(`${tag}: «Очистить» убирает текст и ответ`, await page.evaluate(() => document.querySelector('#checkText').value === '' && document.querySelector('#checkResult').hidden));
      check(`${tag}: за две проверки страница не сделала ни одного запроса, ошибок нет`, asked.length === 0 && errors.length === 0, { asked, errors });
      await ctx.close();
    }
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
