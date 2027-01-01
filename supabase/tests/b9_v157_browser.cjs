// ГИММИ 157.9 (CL2-ADM-01, ADM-02, ADM-05, ADM-08, ADM-09, BIZ-02, NEW-04): «Сегодня» в панели владельца,
// очередь «Без предложений» с журналом, продавцы и удержание, имя функции в ошибках, версия в проверке подключения,
// очередь писем о предложениях, «Сдам старый в зачёт». Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const port = Number(process.env.STAND_PORT || 8961), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('b9b' + n), seller = S.addUser('b9s' + n), owner = S.addUser('b9o' + n);
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  S.admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  // Два желания покупателя: на одно ответил продавец, второе — без предложений третьи сутки.
  const ids = S.admin(`set session_replication_role=replica;
    with r1 as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Смартфон на замену ${n}','Новый','Электроника','Екатеринбург',90000,now()+interval '30 days','open') returning id),
    r2 as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at) values (${q(buyer.id)},'Редкая книга б9-${n}','Издание 1960 года','Книги','Екатеринбург',3000,now()+interval '30 days','open',now()-interval '50 hours') returning id),
    o as (insert into public.offers (request_id,seller_id,price,description) select id,${q(seller.id)},85000,'Новый, с чеком' from r1 returning id)
    select (select id from r1)||' '||(select id from r2)||' '||(select id from o);set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36} /.test(x)).split(' ');
  const [rid, rid2, oid] = ids;
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  try {
    /* ---------- NEW-04: покупатель добавляет старую вещь ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: ctx });
    let p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(id => showRequest(id), rid);
    await p.waitForSelector('.more-v72 [data-action="trade-edit"]', { state: 'attached', timeout: 15000 }); // п. 750: пока не пользуются — в «Ещё действия»
    await p.click('.more-v72 > summary');
    await p.click('[data-action="trade-edit"]');
    await p.fill('[data-trade-form] [name=model]', 'iPhone 12');
    await p.fill('[data-trade-form] [name=memory]', '128 ГБ');
    await p.check('[data-trade-form] [name=condition][value=fair]');
    await p.click('[data-trade-form] [type=submit]');
    await p.waitForFunction(() => /iPhone 12/.test(document.querySelector('.tradein-v157')?.innerText || ''), null, { timeout: 10000 }).catch(() => null);
    const tb = await p.evaluate(() => document.querySelector('.tradein-v157')?.innerText || '');
    check('зачёт: покупатель описал старую вещь — блок «Сдаю в зачёт» с моделью и состоянием', /iPhone 12, 128 ГБ/.test(tb) && /есть следы износа/.test(tb), tb);
    check('зачёт: в базе одна запись', one(`select count(*) from gimmi_trade157_private.wishes where request_id=${q(rid)}`) === '1');
    await st.ctx.close();

    /* ---------- продавец оценивает старую вещь ---------- */
    st = await S.openBrowser(browser, { origin, startAs: seller, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(id => showRequest(id), rid);
    await p.waitForSelector('[data-trade-est] [name=value]', { timeout: 15000 }).catch(() => null);
    check('зачёт: продавец видит описание и поле оценки', await p.locator('[data-trade-est] [name=value]').count() === 1);
    await p.fill('[data-trade-est] [name=value]', '20 000');
    await p.click('[data-trade-est] [type=submit]');
    await p.waitForFunction(() => /Доплата покупателя/.test(document.querySelector('.tradein-v157')?.innerText || ''), null, { timeout: 10000 }).catch(() => null);
    check('зачёт: продавец видит доплату покупателя 65 000 ₽', /Доплата покупателя:\s*65\s000\s₽/.test(await p.evaluate(() => document.querySelector('.tradein-v157')?.innerText || '')));
    await st.ctx.close();

    /* ---------- покупатель видит доплату у предложения и сортировку ---------- */
    st = await S.openBrowser(browser, { origin, startAs: buyer, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(id => showRequest(id), rid);
    await p.waitForSelector('.tradein-pay-v157', { timeout: 15000 }).catch(() => null);
    check('зачёт: у предложения «доплата 65 000 ₽»', /доплата 65\s000\s₽/.test(await p.evaluate(() => document.querySelector('.tradein-pay-v157')?.innerText || '')));
    check('зачёт: доплата считается для сортировки', await p.evaluate(o => gimmiTradeV157.pay(offers.find(x => x.id === o)), oid) === 65000);
    // BIZ-02: предложение поставило письмо покупателю в очередь (адреса в очереди нет).
    S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid2)},${q(seller.id)},2900,'Есть экземпляр, хорошее состояние')`);
    S.admin(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): письмо ставится заданием диспетчера
    check('письма: новое предложение — письмо покупателю в очереди', one(`select count(*) from gimmi_mail157_private.outbox where recipient=${q(buyer.id)} and request_id=${q(rid2)} and kind='offers'`) === '1');
    check('письма: ссылка ведёт в желание с меткой utm_source=email', /\?wish=[0-9a-f-]{36}&utm_source=email/.test(one(`select link from gimmi_mail157_private.outbox where request_id=${q(rid2)}`)));
    S.admin(`delete from public.offers where request_id=${q(rid2)}`);
    // ADM-09: «Проверка подключения» берёт версию из сборки; ADM-08: имя функции и код ответа в ошибках.
    const ver = await p.evaluate(() => document.querySelector('meta[name="gimmi-version"]')?.content || '');
    const diag = await p.evaluate(() => [diagnosticTargetV157(new URL('https://x.supabase.co/rest/v1/rpc/gimmi_missing_fn')), diagnosticStatusV157(404), diagnosticTargetV157(new URL('https://x.supabase.co/rest/v1/requests?select=id')), diagnosticStatusV157(503)]);
    check('ошибки: имя функции и класс кода ответа', diag.join('|') === 'gimmi_missing_fn|http-404|requests|http-5xx', diag);
    const v = JSON.parse(fs.readFileSync(path.join(S.ROOT, 'version.json'), 'utf8'));
    check('version.json: последние выпуски с описанием', Array.isArray(v.releases) && v.releases.length >= 3 && v.releases[0].version === v.version && v.releases[0].changes.length > 0, v.releases?.[0]);
    check('версия сайта в разметке совпадает с version.json', ver === v.version, [ver, v.version]);
    await st.ctx.close();

    /* ---------- владелец: «Сегодня», без предложений, продавцы, удержание ---------- */
    st = await S.openBrowser(browser, { origin, startAs: owner, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isOwner !== 'undefined' && isOwner, null, { timeout: 10000 }).catch(() => null);
    await p.evaluate(() => navigate('owner'));
    await p.waitForSelector('#todayV157 .today-tile-v157', { timeout: 20000 }).catch(() => null);
    const today = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('#todayV157 .today-tile-v157')], top = document.getElementById('todayV157').getBoundingClientRect().top + scrollY;
      return { n: tiles.length, nums: tiles.map(t => t.querySelector('b').innerText), within: tiles.every(t => t.getBoundingClientRect().bottom + scrollY - top < 664), queues: document.querySelectorAll('#todayV157 .today-q-v157').length, closed: !document.querySelector('.owner-details-v157').open, noOffer: tiles[2]?.innerText || '' };
    });
    // Миграция 20270201100100 добавляет сделки без движения, копии и сбои: девять чисел вместо шести.
    check('«Сегодня»: 6 чисел на первом экране панели (с новой базой — 9)', [6, 9].includes(today.n) && today.within && today.nums.every(x => /\d|^нет$/.test(x)), today);
    check('«Сегодня»: желание без предложений дольше суток посчитано', /^[1-9]/.test(today.noOffer), today.noOffer);
    check('«Входящие модерации»: 10 очередей со счётчиками; подробная аналитика свёрнута', today.queues === 10 && today.closed, today);
    await p.click('#todayV157 :is([data-go="concierge"], [data-go="waiting"])');
    await p.waitForSelector('[data-c157-wish]', { timeout: 15000 }).catch(() => null);
    const wishBox = p.locator('[data-c157-wish]', { hasText: 'Редкая книга б9-' + n });
    check('«Без предложений»: желание в очереди с возрастом и бюджетом', await wishBox.count() === 1 && /ждёт 2 д/.test(await wishBox.innerText()) && /3\s000\s₽/.test(await wishBox.innerText()));
    check('«Без предложений»: желание с предложением в очередь не попало', await p.locator('[data-c157-wish]', { hasText: 'Смартфон на замену ' + n }).count() === 0);
    // Новый аудит, п. 408: способ связи и число продавцов — внутри строки, она раскрывается по названию.
    await wishBox.locator('[data-c156-act="wish-more"]').click();
    await wishBox.locator('[name=sellers]').fill('3');
    await wishBox.locator('[name=channel]').selectOption('phone');
    await wishBox.locator('[data-kind="invited"]').click();
    await p.waitForFunction(() => /позвали вручную: 3/.test([...document.querySelectorAll('[data-c157-wish]')].map(x => x.innerText).join(' ')), null, { timeout: 10000 }).catch(() => null);
    check('«Без предложений»: отметка «позвал 3 продавцов» записана в журнал', one(`select sellers||' '||channel from gimmi_ctl157_private.concierge_log where request_id=${q(rid2)}`) === '3 phone');
    check('журнал консьержа без контактов продавцов', one(`select count(*) from information_schema.columns where table_schema='gimmi_ctl157_private' and table_name='concierge_log' and column_name ~ '(phone|email|contact)'`) === '0');
    await p.selectOption('[data-c156-pick]', 'sellers');
    await p.waitForFunction(() => /Перестали отвечать/.test(document.querySelector('[data-c156="sellers"]')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    const sel = await p.evaluate(() => document.querySelector('[data-c156="sellers"]')?.innerText || '');
    // Новый аудит, п. 412: скорость ответа — время до первого предложения, под каждым числом срок.
    check('«Продавцы»: активные, время до первого предложения со сроком, доля выигрышей', /Отвечали\s+за 7 дней/i.test(sel) && /Первое предложение\s+за 8 недель/i.test(sel) && /Желаний ждут ответа/i.test(sel) && /Предложений выбрано/i.test(sel), sel.slice(0, 300));
    await p.selectOption('[data-c156-pick]', 'retention');
    await p.waitForFunction(() => /Удержание по неделе регистрации/.test(document.querySelector('[data-c156="retention"]')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    // Новый аудит, п. 418: на телефоне таблица идёт строками, название столбца — подпись у числа (data-th), поэтому к тексту добавляем подписи.
    const withHeads = k => p.evaluate(key => { const el = document.querySelector(`[data-c156="${key}"]`); return (el?.innerText || '') + '\n' + [...new Set([...(el?.querySelectorAll('td[data-th]') || [])].map(td => td.dataset.th))].join('\n'); }, k);
    const ret = await withHeads('retention');
    check('«Удержание»: таблица недель 1 / 2 / 4 и отдельно продавцы', /Неделя 1/.test(ret) && /Неделя 4/.test(ret) && /Продавцы: 1 \/ 4/.test(ret), ret.slice(0, 300));
    // Новый аудит, п. 553: итог посчитан заранее — экран говорит когда.
    check('«Удержание»: подпись «Посчитано …» и «раз в сутки, ночью»', /Посчитано (сегодня ночью|сегодня в \d{2}:\d{2}|\d)/.test(ret) && /Обновляется раз в сутки, ночью/.test(ret), ret.slice(0, 300));
    // ГИММИ 158 (AUDIT-110): вкладка «Рынок» — North Star по неделям.
    await p.selectOption('[data-c156-pick]', 'market');
    await p.waitForFunction(() => /Главный показатель/.test(document.querySelector('[data-c156="market"]')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    const mkt = await withHeads('market');
    const mktRows = await p.locator('[data-c156="market"] table tbody tr').count();
    check('«Рынок»: главный показатель и 8 недель с медианой и выбором продавца', /Главный показатель/.test(mkt) && /Первое предложение/i.test(mkt) && /Выбран продавец/i.test(mkt) && mktRows >= 8, mkt.slice(0, 400));
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('CONTROL без горизонтальной прокрутки страницы', scroll <= 1, scroll);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_owners where user_id=${q(owner.id)}`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
