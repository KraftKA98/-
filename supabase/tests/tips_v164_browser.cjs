// ГИММИ 164 (новый аудит, п. 510) · «Знаю, где купить»: подсказка к чужому желанию и блок «Люди подсказали» у автора (Chromium).
//  · гость на чужом желании видит кнопку «Знаю, где купить» — она ведёт ко входу, запросов о подсказках нет;
//  · вошедший (не продавец) пишет подсказку в окне поверх страницы желания: что и где, по желанию цена;
//  · отказ сервера (ссылка, телефон) показан словами в окне, текст не теряется;
//  · автор желания получает уведомление без слова «продавец» и видит блок «Люди подсказали» над «Предложениями продавцов»;
//  · «Помогло, спасибо», «Не то», «Пожаловаться»; подсказавший видит ответ автора; посторонний чужих подсказок не видит.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/tips_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8772), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#overlay.show #modal', T = M + ' [data-tips]', D = 'dialog.g-tip-form';
const calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const tips = () => S.admin(`select coalesce(string_agg(body || '|' || coalesce(price::text, '') || '|' || coalesce(verdict, '') || '|' || (reported_at is not null), ' ; ' order by created_at), '') from gimmi_tips.tips`);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tips-${name}.png` }); };
const block = page => page.evaluate(sel => { const s = document.querySelector(sel); return s && { title: s.querySelector('h2')?.innerText || '', text: s.innerText.replace(/\s+/g, ' '), buttons: [...s.querySelectorAll('button')].map(b => b.innerText.trim()), above: !!(s.compareDocumentPosition(document.querySelector('#modal .wish-offers-v132')) & Node.DOCUMENT_POSITION_FOLLOWING), wide: s.getBoundingClientRect().right <= innerWidth && document.querySelector('#modal').scrollWidth <= document.querySelector('#modal').clientWidth + 1 }; }, T);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('tipbuyer' + n), friend = S.addUser('tipfriend' + n), other = S.addUser('tipother' + n);
    S.admin(`update public.profiles set display_name = 'Марина' where id = ${q(friend.id)}`);
    calm();
    const W = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q('Починить молнию на куртке ' + n)}, '', 'Одежда', 'Екатеринбург', 1500) returning id`).trim();
    const openWish = async (st, who) => {
      const page = await st.open('');
      page.setDefaultTimeout(20000);
      await page.waitForFunction(([id, signed]) => (!signed || !!user) && typeof requests !== 'undefined' && requests.some(r => r.id === id), [W, !!who]);
      await page.evaluate(id => showRequest(id), W);
      await page.waitForSelector(M + ' .wish-offers-v132', { state: 'attached' }); // на компьютере пустой раздел чужих предложений скрыт (аудит 116, п. 688)
      return page;
    };

    console.log('1. Гость');
    const G = await S.openBrowser(browser, { origin: ORIGIN }), g = await openWish(G, null);
    check('гость видит кнопку «Знаю, где купить» над «Предложениями продавцов»', await until(g, sel => document.querySelector(sel + ' [data-action="tip-open"]')?.innerText.trim() === 'Знаю, где купить', T) && (await block(g)).above, await block(g));
    await g.click(T + ' [data-action="tip-open"]');
    check('гостю кнопка открывает вход, окно подсказки не появляется', await until(g, () => /Вход|Войти|Регистрация/.test(document.querySelector('#overlay.show #modal, dialog[open]')?.innerText || '')) && !(await g.$(D)));
    check('гость о подсказках сервер не спрашивал', !G.log.includes('RPC gimmi_tips'), G.log.filter(x => /tips/.test(x)));
    await G.ctx.close();

    console.log('2. Знающий человек пишет подсказку');
    const F = await S.openBrowser(browser, { origin: ORIGIN, startAs: friend }), f = await openWish(F, friend);
    await f.waitForSelector(T + ' [data-action="tip-open"]');
    await shot(f, 'ask-390');
    await f.click(T + ' [data-action="tip-open"]');
    await f.waitForSelector(D + '[open]');
    const win = await f.evaluate(sel => { const d = document.querySelector(sel), r = d.getBoundingClientRect(); return { title: d.querySelector('h3').innerText, labels: [...d.querySelectorAll('label')].map(l => l.firstChild.textContent.trim()), fit: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1, low: [...d.querySelectorAll('.btn')].every(b => b.getBoundingClientRect().height >= 44), note: d.innerText }; }, D);
    check('окно «Знаю, где купить»: что и где, цена по желанию, без ссылок и телефонов', win.title === 'Знаю, где купить' && win.labels.join('|') === 'Что и где продаётся|Примерная цена, ₽ (если знаешь)' && /Без ссылок, телефонов и почты/.test(win.note), win);
    check('окно помещается на экран телефона, кнопки не меньше 44 px', win.fit && win.low, win);
    await shot(f, 'form-390');
    await f.fill(D + ' textarea', 'Мастерская на Малышева, звони +7 912 345-67-89');
    await f.click(D + ' [data-tip-send]');
    check('телефон в подсказке: отказ словами в окне, текст на месте, в базе пусто', await until(f, sel => /Без ссылок, телефонов и почты: напиши название места и улицу/.test(document.querySelector(sel + ' [role=alert]')?.innerText || ''), D) && (await f.inputValue(D + ' textarea')).includes('Малышева') && tips() === '', tips());
    await f.fill(D + ' textarea', 'Мастерская на Малышева, 51: чинят молнии при тебе');
    await f.fill(D + ' input[name=price]', '400');
    await f.click(D + ' [data-tip-send]');
    check('подсказка отправлена: окно закрыто, сказано спасибо', await until(f, sel => !document.querySelector(sel) && /Автор желания получил подсказку/.test(document.getElementById('toast')?.innerText || ''), D));
    check('в базе — текст и цена', tips() === 'Мастерская на Малышева, 51: чинят молнии при тебе|400||false', tips());
    check('вместо кнопки — «Твоя подсказка», вторую написать нельзя', await until(f, sel => /Твоя подсказка/.test(document.querySelector(sel)?.innerText || '') && !document.querySelector(sel + ' [data-action="tip-open"]'), T), await block(f));
    check('страница желания осталась открытой под окном', await f.evaluate(sel => !!document.querySelector(sel + ' .wish-offers-v132'), M));

    console.log('3. Автор желания');
    const note = S.admin(`select title || '|' || body from public.notifications where recipient_id = ${q(buyer.id)}`);
    check('автору — «Тебе подсказали, где купить», без слова «продавец»', /^Тебе подсказали, где купить\|По желанию «Починить молнию на куртке \d+»: Мастерская на Малышева/.test(note) && !/родав/.test(note), note);
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer }), b = await openWish(B, buyer);
    await b.waitForSelector(T + ' [data-tip]');
    let own = await block(b);
    check('у автора — блок «Люди подсказали» над «Предложениями продавцов»: кто, что, цена', own.title === 'Люди подсказали' && own.above && /Марина · /.test(own.text) && /Мастерская на Малышева, 51/.test(own.text) && /Примерная цена: 400 ₽/.test(own.text), own);
    check('ответы: «Помогло, спасибо», «Не то», «Пожаловаться на подсказку»; блок не шире экрана', own.buttons.join('|') === 'Помогло, спасибо|Не то|Пожаловаться на подсказку' && own.wide, own);
    await shot(b, 'owner-390');
    await b.click(T + ' [data-action="tip-mark"][data-verdict="helped"]');
    check('жалоба осталась у подсказки, под «Ещё действия» не уехала', await b.evaluate(sel => { const x = document.querySelector(sel + ' [data-action="tip-report"]'); return !!x && x.checkVisibility(); }, T));
    check('«Помогло, спасибо»: ответ сохранён и показан', await until(b, sel => /Ты ответил: помогло/.test(document.querySelector(sel)?.innerText || ''), T) && /\|helped\|false$/.test(tips()), tips());
    check('подсказавшему — «Твоя подсказка помогла»', S.admin(`select count(*) from public.notifications where recipient_id = ${q(friend.id)} and title = 'Твоя подсказка помогла'`) === '1');
    await f.evaluate(id => showRequest(id), W);
    check('подсказавший видит ответ автора', await until(f, sel => /Автор желания ответил: помогло, спасибо/.test(document.querySelector(sel)?.innerText || ''), T), await block(f));

    console.log('4. Жалоба и посторонний');
    calm();
    const X = await S.openBrowser(browser, { origin: ORIGIN, startAs: other, desktop: true }), x = await openWish(X, other);
    await x.waitForSelector(T + ' [data-action="tip-open"]');
    check('посторонний чужой подсказки не видит — только кнопку', !/Малышева/.test((await block(x)).text), await block(x));
    await x.click(T + ' [data-action="tip-open"]');
    await x.fill(D + ' textarea', 'Покупай только у меня, лучший магазин города');
    await x.click(D + ' [data-tip-send]');
    await until(x, sel => !document.querySelector(sel), D);
    await shot(x, 'own-1280');
    await b.evaluate(id => showRequest(id), W);
    await b.waitForFunction(sel => document.querySelectorAll(sel + ' [data-tip]').length === 2, T);
    await shot(b, 'owner-two-390');
    await b.locator(T + ' [data-tip]').nth(1).locator('[data-action="tip-report"]').click();
    await b.waitForSelector('dialog.g-ask[open]:not(.g-tip-form)');
    await b.click('dialog.g-ask[open] button[value="ok"]');
    check('«Пожаловаться»: подсказка исчезла, модератору ушла жалоба с её текстом', await until(b, sel => document.querySelectorAll(sel + ' [data-tip]').length === 1, T)
      && S.admin(`select reported_user_id || '|' || details from public.hochu_reports where reporter_id = ${q(buyer.id)}`) === `${other.id}|Подсказка «Знаю, где купить» к желанию «Починить молнию на куртке ${n}»: Покупай только у меня, лучший магазин города`, S.admin('select details from public.hochu_reports'));
    await f.locator(T + ' [data-action="tip-remove"]').click();
    await f.click('dialog.g-ask[open] button[value="ok"]');
    check('подсказавший удаляет свою подсказку: снова кнопка «Знаю, где купить»', await until(f, sel => !!document.querySelector(sel + ' [data-action="tip-open"]'), T) && !/Малышева/.test(tips()), tips());
    check('ошибок страницы нет', !F.pageErrors.length && !B.pageErrors.length && !X.pageErrors.length, [F.pageErrors, B.pageErrors, X.pageErrors]);
    await F.ctx.close(); await B.ctx.close(); await X.ctx.close();
  } catch (e) { check('сценарий без исключений', false, e.stack || e.message); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
