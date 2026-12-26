// ГИММИ 164.3.89 (аудит, п. 275) на закрытом стенде, Chromium: ссылка из «Поделиться».
//  · у желания со своей страницей — wish/<id>/, у остальных — open/?wish=<id> с нейтральным превью без названия и цены;
//  · страница open/ сразу открывает само желание; список страниц недоступен — ссылка всё равно рабочая.
// Запуск: STAND_DB=gimi_ci node supabase/tests/share_link_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8763), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('sl' + n);
    const add = title => { S.admin('delete from gimi_launch_private.rate_windows'); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, '', 'Мебель', 'Екатеринбург', 70000) returning id`).trim(); };
    const shown = add('Кресло с показом ' + n), closed = add('Кресло без показа ' + n);
    let mode = 'list';
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
    await st.ctx.addInitScript(() => { window.shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async x => { window.shared.push(x); } }); });
    await st.ctx.route('**/wish/pages.json', r => mode === 'list' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([shown]) }) : r.fulfill({ status: 503, body: '' }));
    const page = await st.open('');
    page.setDefaultTimeout(10000);
    await page.waitForFunction(ids => !!user && ids.every(id => requests.some(r => r.id === id)), [shown, closed]);
    /* Новый аудит, п. 509: «Поделиться» открывает окно «Отправить желание»; системному окну уходит текст со ссылкой в конце,
       в адресе — метка share=1 (посчитать, сколько людей пришло по ссылкам). */
    const share = async id => {
      await page.evaluate(i => { window.shared.length = 0; return shareWish(i); }, id);
      await page.click('dialog.wsend-v164 [data-share-go="send"]');
      await page.waitForFunction(() => window.shared.length === 1 && !document.querySelector('dialog.wsend-v164'));
      const sent = await page.evaluate(() => window.shared[0]);
      return { ...sent, url: (String(sent.text || '').match(/https?:\/\/\S+$/) || [''])[0] };
    };
    check('желание со своей страницей: wish/<id>/', (await share(shown))?.url === `${ORIGIN}wish/${shown}/?share=1`, await share(shown));
    const link = (await share(closed))?.url;
    check('желание без страницы: open/?wish=<id>', link === `${ORIGIN}open/?wish=${closed}&share=1`, link);
    check('в адресе ссылки нет названия и цены', !/Кресло|70|%D0/.test(link.replace(closed, '').replace(ORIGIN, '')), link);
    mode = 'off';
    await page.reload();
    await page.waitForFunction(i => !!user && requests.some(r => r.id === i), shown);
    check('список страниц недоступен: нейтральная ссылка, «Поделиться» работает', (await share(shown))?.url === `${ORIGIN}open/?wish=${shown}&share=1`);

    /* Что видит мессенджер: разметка страницы без выполнения скриптов. */
    const html = await (await st.ctx.request.get(link)).text(), og = k => (html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1];
    check('превью: «Желание на ГИММИ», своя картинка, без данных желания', og('title') === 'Желание на ГИММИ' && /\/icon\/og-wish\.png$/.test(og('image')) && !/Кресло|₽|Екатеринбург/.test(html), [og('title'), og('image')]);
    const pic = await st.ctx.request.get(ORIGIN + 'icon/og-wish.png');
    check('картинка превью на месте', pic.status() === 200 && (await pic.body()).length > 5000);
    const opened = await st.open(link.slice(ORIGIN.length));
    check('ссылка открывает само желание', await opened.waitForFunction(t => (document.querySelector('.overlay.show #modal')?.innerText || '').includes(t), 'Кресло без показа ' + n, { timeout: 15000 }).then(() => true, () => false), opened.url());
    await opened.goto(ORIGIN + 'open/?wish=%22%3E%3Cscript%3E');
    check('чужое значение в ссылке: остаётся страница с кнопкой на главную', await opened.evaluate(() => document.getElementById('openWish')?.getAttribute('href') === '../' && /\/open\//.test(location.pathname)));
    check('ошибок на странице нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`share_link_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
