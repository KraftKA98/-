// ГИММИ 164 · Документы и персональные данные: профиль → «Документы и правила», строка о Политике обработки
// персональных данных в формах (152-ФЗ, ст. 18.1), документы открываются без входа, уведомление о рекомендательных
// технологиях — в документах (приказ Роскомнадзора № 149). Только закрытый стенд (stand.cjs).
// Запуск: STAND_DB=gimi_ci node supabase/tests/docs_v164_browser.cjs
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8764), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1280, height: 860 } };
const DOCS = ['terms.html', 'rules.html', 'posting-rules.html', 'prohibited.html', 'rules.html#moderation', 'privacy.html', 'privacy.html#s9', 'consent.html', 'publicity.html', 'recommendations.html', 'recommendations.html#contacts', 'licenses.html', 'docs.html'];

async function open(browser, who, ctx, dark = false) {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: ctx });
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  const page = await st.ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof db !== 'undefined' && !!db, null, { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => typeof navigate === 'function' && !!document.querySelector('#home .foot-v64 a[href="./docs.html"]'), null, { timeout: 20000 }).catch(() => {});
  return { st, page, errors };
}

(async () => {
  const server = await S.serve(PORT);
  const browser = await chromium.launch();
  const user = S.addUser('docs164');
  try {
    /* 1. Гость: документы и уведомление доступны без входа */
    {
      const { st, page, errors } = await open(browser, null, PHONE);
      const notice = 'На информационном ресурсе применяются рекомендательные технологии';
      const link = page.locator('#home .foot-v64 a[href="./docs.html"]');
      check('гость: на главной есть ссылка на документы без повторного уведомления', await link.isVisible() && !(await page.locator('#home').innerText()).includes(notice));
      const hub = await st.ctx.newPage();
      await hub.goto(new URL(await link.getAttribute('href'), page.url()).href);
      const card = hub.locator('header .hub-card');
      check('гость: в документах видны уведомление и ссылка на правила', await card.isVisible() && (await card.innerText()).includes(notice) && await card.locator('a[href="./recommendations.html"]').isVisible());
      await hub.close();
      const codes = await page.evaluate(async list => Promise.all(list.map(async h => (await fetch('./' + h.split('#')[0], { cache: 'no-store' })).status)), DOCS);
      check('гость: все страницы документов открываются без входа', codes.every(c => c === 200), codes);
      const rec = await page.evaluate(async () => (await (await fetch('./recommendations.html')).text()).includes('осуществляется сбор, систематизация и анализ сведений, относящихся к предпочтениям пользователей сети'));
      check('страница о рекомендательных технологиях содержит сведения из п. 2 требований приказа № 149', rec);
      check('гость: без ошибок на странице', errors.length === 0, errors);
      await st.ctx.close();
    }
    /* 2. Вошедший: профиль → «Документы и правила»; телефон, тёмная тема и компьютер */
    for (const [label, ctx, dark] of [['390', PHONE, false], ['390 тёмная', PHONE, true], ['1280', DESK, false]]) {
      const { st, page, errors } = await open(browser, user, ctx, dark);
      await page.evaluate(() => navigate('profile'));
      await page.waitForSelector('.pdocs-v164', { timeout: 15000 }).catch(() => {});
      const item = await page.evaluate(() => { const d = document.querySelector('.pdocs-v164'), s = d?.querySelector('summary'); return d && { title: s.textContent.trim(), icon: !!s.querySelector('.pdocs-ico-v164'), arrow: !!s.querySelector('.pdocs-go-v164'), h: Math.round(s.getBoundingClientRect().height), open: d.open }; });
      check(label + ': в профиле пункт «Документы и правила» с иконкой и стрелкой, закрыт', item && item.title === 'Документы и правила' && item.icon && item.arrow && !item.open, item);
      await page.locator('.pdocs-v164 > summary').click();
      // Профиль перерисовывается по приходу данных: и до загрузки списка, и после — панель остаётся раскрытой со списком
      await page.evaluate(() => renderProfile());
      await page.waitForSelector('.pdocs-v164[open] .pdocs-group-v164 a', { timeout: 10000 }).catch(() => {});
      await page.evaluate(() => renderProfile());
      const links = await page.$$eval('.pdocs-v164 a', a => a.map(x => ({ href: x.getAttribute('href'), blank: x.target === '_blank' && /noopener/.test(x.rel), h: Math.round(x.getBoundingClientRect().height), cut: x.scrollWidth > x.clientWidth + 1 })));
      check(label + ': раздел раскрылся и пережил перерисовку профиля — 13 ссылок на документы и разделы, каждый в новой вкладке, строки не ниже 44 px и без обрезки', links.length === DOCS.length && links.every((l, i) => l.href === './' + DOCS[i] && l.blank && l.h >= 44 && !l.cut), links);
      const groups = await page.$$eval('.pdocs-group-v164 h4', h => h.map(x => x.textContent));
      check(label + ': документы сгруппированы', groups.join('|') === 'Условия|Персональные данные|О площадке', groups);
      check(label + ': без горизонтальной прокрутки', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check(label + ': без ошибок на странице', errors.length === 0, errors);
      await st.ctx.close();
    }
    /* 3. Формы с персональными данными: строка о Политике перед кнопкой отправки, ссылка в новой вкладке */
    {
      const { st, page, errors } = await open(browser, user, PHONE);
      for (const [name, src] of [['профиль', 'openEditProfile()'], ['желание', 'openRequest()'], ['совместная покупка', 'newCrowdV200()'], ['обращение в поддержку', 'openSupportCreateV30()'], ['проверка компании', 'openBusinessVerification()'], ['жалоба', "openReport('request','00000000-0000-0000-0000-000000000000')"]]) {
        await page.evaluate(() => { try { closeModal(); } catch {} });
        /* Закрытое окно хранит прежнее содержимое: старую строку помечаем, иначе ожидание примет её за новую. */
        await page.evaluate(() => document.querySelectorAll('#modal .g-pd-note').forEach(n => { n.dataset.old = '1'; }));
        await page.evaluate(s => { (0, eval)(s); }, src);
        await page.waitForSelector('#modal .g-pd-note:not([data-old])', { state: 'attached', timeout: 10000 }).catch(() => {});
        const f = await page.evaluate(() => { const n = document.querySelector('#modal .g-pd-note'), a = n?.querySelector('a'), form = n?.closest('form'); const sub = form && [...form.querySelectorAll('button[type=submit],button:not([type])')].at(-1); return { n: document.querySelectorAll('#modal .g-pd-note').length, href: a?.getAttribute('href'), blank: a?.target === '_blank' && /noopener/.test(a?.rel || ''), beforeSubmit: !!(sub && (n.compareDocumentPosition(sub) & 4)), raw: document.getElementById('modal').innerText.includes('${') }; });
        check('форма «' + name + '»: ссылка на Политику обработки персональных данных перед отправкой', f.n === 1 && f.href === './privacy.html' && f.blank && f.beforeSubmit && !f.raw, f);
      }
      /* Ввод не теряется: ссылка открывает новую вкладку, поле сохраняет текст */
      await page.evaluate(() => { try { closeModal(); } catch {} });
      await page.evaluate(() => openSupportCreateV30());
      await page.waitForSelector('#modal [name=subject]');
      await page.fill('#modal [name=subject]', 'Проверка ввода');
      const [tab] = await Promise.all([st.ctx.waitForEvent('page', { timeout: 10000 }).catch(() => null), page.click('#modal .g-pd-note a')]);
      check('ссылка на Политику открыла новую вкладку, введённое в форме осталось', !!tab && await page.inputValue('#modal [name=subject]') === 'Проверка ввода', !!tab);
      await tab?.close();
      check('формы: без ошибок на странице', errors.length === 0, errors);
      await st.ctx.close();
    }
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
