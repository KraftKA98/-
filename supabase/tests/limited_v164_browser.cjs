// ГИММИ 164 (новый аудит, п. 420) на закрытом стенде, Chromium: ограниченный аккаунт узнаёт об этом сразу и может возразить.
//  · до ограничения полосы нет и модуль ограничения не загружается;
//  · модератор ограничил — на главной, в «Моих делах», чатах и профиле спокойная полоса «Публиковать и писать пока нельзя. Подробнее»;
//  · «Хочу», «Предложить» и отправка сообщения открывают окно с причиной, пунктом правил, датой и сроком пересмотра, а не форму;
//  · английских фраз и «Не всё загрузилось» на экранах нет; кто пожаловался и кто решил — не показано;
//  · «Возразить» создаёт обращение в поддержку (одно), окно показывает его номер и после обновления страницы;
//  · модератор снял ограничение — полоса исчезла, форма желания открывается.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/limited_v164_browser.cjs [папка для снимков]
const pw = require('playwright'), path = require('node:path');
const S = require('./stand.cjs');
const PORT = Number(process.env.STAND_PORT || process.env.PORT || 9903), ORIGIN = `http://localhost:${PORT}/`, { q } = S, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const PAGES = ['home', 'activity', 'inbox', 'profile'];

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('lb' + n), seller = S.addUser('ls' + n), mod = S.addUser('lm' + n, { moderator: true });
    S.admin(`set session_replication_role=replica;
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
        (${q(buyer.id)},'Комод в спальню ${n}','Белый, четыре ящика','Мебель','Казань',18000,now()+interval '20 days','open'),
        (${q(seller.id)},'Самокат детский ${n}','Трёхколёсный','Велосипеды','Казань',6000,now()+interval '9 days','open');
      insert into public.offers (request_id,seller_id,price,description) select id, ${q(seller.id)}, 17000, 'Привезу завтра' from public.requests where buyer_id=${q(buyer.id)};
      set session_replication_role=origin`);
    const one = sql => S.admin(sql).trim().split('\n').pop().trim();
    const foreign = one(`select id from public.requests where title = ${q('Самокат детский ' + n)}`), chat = one(`select id from public.offers where seller_id = ${q(seller.id)}`);
    const tickets = () => Number(one(`select count(*) from hochu_service_private.tickets where owner_id = ${q(buyer.id)}`));

    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
    const page = await st.open('');
    page.setDefaultTimeout(15000);
    const settled = () => page.waitForFunction(() => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !refreshFlightV601 && !!user).then(() => true, () => false);
    const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
    const bars = () => page.evaluate(async list => { const out = {}; for (const id of list) { navigate(id); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const bar = document.querySelector('#' + id + ' > .g-limited-bar'); out[id] = bar && bar.getClientRects().length ? bar.innerText.replace(/\s+/g, ' ').trim() : ''; } navigate('home'); return out; }, PAGES);
    const limitedOpen = () => page.waitForFunction(() => document.querySelector('.overlay.show #modal .g-limited') && /Аккаунт ограничен/.test(document.querySelector('#modal h2')?.textContent || '')).then(() => true, () => false);

    await settled();
    await S.settle(page, 3000);
    let b = await bars();
    check('обычный аккаунт: полосы нет, модуль ограничения не загружен', PAGES.every(id => b[id] === '') && await page.evaluate(() => !window.gimmiLimited), b);

    /* Модератор ограничивает аккаунт */
    S.runAs(mod, `select public.gimmi_moderate('user', ${q(buyer.id)}, true, 'talk', 'Оскорбления в переписке')`);
    await page.evaluate(() => refreshAll());
    check('после решения модератора модуль ограничения загружен', await page.waitForFunction(() => window.gimmiLimited?.on === true).then(() => true, () => false));
    b = await bars();
    check('полоса на главной, в «Моих делах», чатах и профиле', PAGES.every(id => b[id] === 'Публиковать и писать пока нельзя. Подробнее'), b);

    /* Английских фраз и «не загрузилось» нет */
    const texts = await page.evaluate(async list => { const out = {}; for (const id of list) { navigate(id); await new Promise(r => setTimeout(r, 0)); out[id] = document.getElementById(id).innerText; } return out; }, PAGES);
    const english = Object.entries(texts).filter(([, t]) => /\b(account|restricted|permission|denied|error|failed|forbidden)\b/i.test(t) || /Не всё загрузилось|не загрузил/i.test(t)).map(([id, t]) => id + ': ' + (t.match(/.{0,40}(account|restricted|permission|denied|error|failed|forbidden|загрузил).{0,40}/i) || [''])[0]);
    check('на четырёх экранах нет английских фраз и «не загрузилось»', english.length === 0, english);
    await page.evaluate(() => navigate('home')); await S.settle(page, 2000); await shot('bar-home');
    await page.evaluate(() => navigate('profile')); await S.settle(page, 2000); await shot('bar-profile');

    /* «Подробнее» → окно */
    await page.evaluate(() => navigate('activity'));
    await page.locator('#activity > .g-limited-bar [data-action="limited-open"]').click();
    check('«Подробнее» открывает окно «Аккаунт ограничен»', await limitedOpen());
    const body = await page.evaluate(() => document.getElementById('modal').innerText);
    check('в окне причина, пункт правил, дата и срок пересмотра', /Оскорбления в переписке/.test(body) && /Пункт правил/.test(body) && /Ограничен\s+\d{1,2} [а-я]+ \d{4}/.test(body) && /не позже \d{1,2} [а-я]+ \d{4}/.test(body), body.slice(0, 500));
    check('кто пожаловался и кто решил — не показано', !body.includes('Тест lm' + n) && !body.includes(mod.id) && !/пожаловал/i.test(body), body.slice(0, 300));
    check('в окне нет английских фраз', !/[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(body), (body.match(/.{0,30}[A-Za-z]{3,}\s+[A-Za-z]{2,}.{0,30}/) || [''])[0]);
    await shot('window');
    await page.evaluate(() => closeModal());

    /* «Хочу», «Предложить», «Написать» */
    await page.evaluate(() => openRequestEditor());
    check('«Хочу» открывает окно ограничения вместо формы', await limitedOpen() && await page.evaluate(() => !document.querySelector('#modal form[data-recover], #modal #requestForm, #modal [name=title]')), await page.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
    await page.evaluate(() => closeModal());
    await page.evaluate(id => { navigate('catalog'); openOffer(id); }, foreign);
    check('«Предложить» открывает окно ограничения вместо формы', await limitedOpen() && await page.evaluate(() => !document.querySelector('#modal [name=price]')), await page.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
    await page.evaluate(() => closeModal());
    const before = Number(one(`select count(*) from public.messages where sender_id = ${q(buyer.id)}`));
    await page.evaluate(id => openChat(id), chat);
    await page.waitForSelector('#modal form.chat-composer textarea, #modal form.chat-composer input[name=body]');
    await page.locator('#modal form.chat-composer textarea, #modal form.chat-composer input[name=body]').first().fill('Здравствуйте, когда привезёте?');
    await page.locator('#modal form.chat-composer [type=submit], #modal form.chat-composer button:not([type])').first().click();
    check('«Написать»: отправка сообщения открывает окно ограничения', await limitedOpen());
    check('сообщение не отправлено, ошибок сервера не было', Number(one(`select count(*) from public.messages where sender_id = ${q(buyer.id)}`)) === before);

    /* «Возразить» */
    const was = tickets();
    await page.locator('#modal .g-limited textarea[name=body]').fill('Прошу пересмотреть ограничение: в переписке я никого не оскорблял, приложу снимки экрана.');
    await page.locator('#modal .g-limited [type=submit]').click();
    check('«Возразить»: окно сообщает номер обращения', await page.waitForFunction(() => /Возражение отправлено .* обращение ГИММИ-\d{5}/.test(document.getElementById('modal').innerText)).then(() => true, () => false), await page.evaluate(() => document.getElementById('modal').innerText.slice(0, 300)));
    const row = one(`select subject || '|' || category || '|' || (select count(*) from hochu_service_private.tickets where owner_id = ${q(buyer.id)}) from hochu_service_private.tickets where owner_id = ${q(buyer.id)} order by created_at desc limit 1`);
    check('в поддержке создано одно обращение «Возражение на ограничение аккаунта»', row === `Возражение на ограничение аккаунта|account|${was + 1}`, row);
    await shot('appeal-sent');

    /* Обновил страницу: полоса и номер обращения на месте, второй раз возразить не предлагает */
    await S.reload(page, st);
    await settled();
    check('после обновления страницы ограничение показано снова', await page.waitForFunction(() => window.gimmiLimited?.on === true && document.querySelector('#home > .g-limited-bar')).then(() => true, () => false));
    await page.evaluate(() => gimmiLimited.open());
    await limitedOpen();
    check('после обновления: окно помнит отправленное возражение', await page.evaluate(() => /Возражение отправлено/.test(document.getElementById('modal').innerText) && !document.querySelector('#modal .g-limited form')));
    await page.evaluate(() => closeModal());

    /* Снимки в тёмной теме и на широком экране */
    if (SHOTS) {
      await page.emulateMedia({ colorScheme: 'dark' }); await page.evaluate(() => navigate('home')); await S.settle(page, 2000); await shot('bar-home-dark');
      await page.evaluate(() => gimmiLimited.open()); await limitedOpen(); await shot('window-dark'); await page.evaluate(() => closeModal());
      await page.setViewportSize({ width: 1280, height: 800 }); await S.settle(page, 2000); await shot('bar-home-1280-dark');
      await page.evaluate(() => gimmiLimited.open()); await limitedOpen(); await shot('window-1280-dark'); await page.evaluate(() => closeModal());
      await page.emulateMedia({ colorScheme: 'light' }); await S.settle(page, 2000); await shot('bar-home-1280');
      await page.evaluate(() => gimmiLimited.open()); await limitedOpen(); await shot('window-1280'); await page.evaluate(() => closeModal());
      await page.setViewportSize({ width: 390, height: 844 });
    }

    /* Модератор снимает ограничение */
    S.runAs(mod, `select public.gimmi_moderate('user', ${q(buyer.id)}, false, null, 'Снято после возражения')`);
    await page.evaluate(() => refreshAll());
    check('ограничение снято: модуль это узнал', await page.waitForFunction(() => window.gimmiLimited?.on === false).then(() => true, () => false));
    b = await bars();
    check('ограничение снято: полосы нет ни на одном экране', PAGES.every(id => b[id] === ''), b);
    await page.evaluate(() => openRequestEditor());
    check('ограничение снято: «Хочу» открывает форму желания', await page.waitForFunction(() => document.querySelector('.overlay.show') && viewCurrentV50?.key === 'editor:new' && !document.querySelector('#modal .g-limited') && document.querySelector('#modal form')).then(() => true, () => false));
    check('ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
  } catch (e) {
    check('сценарий дошёл до конца', false, String(e.stack || e).slice(0, 600));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`limited_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
