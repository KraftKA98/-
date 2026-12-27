// Аудит 116, п. 691: личные списки — короткими строками.
// «Избранные продавцы»: четыре видны без прокрутки, строка открывает профиль, сердце убирает и «Вернуть» возвращает, есть «Связаться».
// «История просмотров»: фото, цена и время, строка открывает желание, закрытое — без названия и не нажимается.
// Там же п. 698: галочки 22 точки и отступ у соседних кнопок.
// «Регулярные покупки»: строка, действия по нажатию. Цели нажатия — не меньше 44×44. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright'), { randomUUID: uid } = require('crypto');
(async () => {
  const port = Number(process.env.STAND_PORT || 9412), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, one = sql => S.admin(sql).trim(), SHOTS = process.env.SHOTS;
  const who = S.addUser('prw' + n), sellers = [1, 2, 3, 4, 5].map(i => S.addUser('prs' + i + 'x' + n));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const seed = sql => S.admin('set session_replication_role=replica; ' + sql); // данные для списка: без ограничителя частоты, он ждёт вошедшего человека
  const wish = (title, status = 'open') => { const id = uid(); seed(`insert into public.requests (id,buyer_id,title,description,category,city,budget,status) values (${q(id)},${q(sellers[0].id)},${q(title)},'Описание желания для проверки списка','Электроника','Екатеринбург',3500,${q(status)})`); return id; };
  const till = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false);
  try {
    const own = wish('Лампа настольная ' + n);
    for (const s of sellers.slice(1)) seed(`insert into public.offers (id,request_id,seller_id,price,description) values (${q(uid())},${q(own)},${q(s.id)},3000,'Готов продать, есть в наличии')`);
    seed(`insert into public.saved_sellers (user_id,seller_id) select ${q(who.id)}, x from unnest(array[${sellers.map(s => q(s.id)).join(',')}]::uuid[]) x`);
    const seen = [wish('Чайник для похода ' + n), wish('Палатка на троих ' + n), wish('Уже куплено ' + n, 'closed')];
    seed(`insert into hochu_social_private.history (user_id,request_id) select ${q(who.id)}, x from unnest(array[${seen.map(q).join(',')}]::uuid[]) x`);
    const st = await S.openBrowser(browser, { origin, startAs: who, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } }), p = await st.open();
    await p.waitForFunction(() => !!user);
    const shot = async name => { if (SHOTS) { await S.settle(p, 3000, 250); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
    const small = root => p.evaluate(r => [...document.querySelectorAll(r + ' :is(button,summary)')].filter(b => b.getClientRects().length && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => [b.textContent.slice(0, 20), b.offsetWidth, b.offsetHeight]), root);

    /* ---------- Избранные продавцы ---------- */
    await p.evaluate(() => openSavedSellers());
    const L = '#savedSellerList ';
    check('пять продавцов — пятью строками', await till(p, () => document.querySelectorAll('#savedSellerList .g-line').length === 5));
    await S.settle(p, 3000, 300);
    const look = await p.evaluate(() => { const nav = [...document.querySelectorAll('nav')].map(x => x.getBoundingClientRect()).find(r => r.bottom >= innerHeight - 1 && r.height < 200), bar = document.getElementById('savedSellerList').getBoundingClientRect().top, rows = [...document.querySelectorAll('#savedSellerList .g-line')].map(e => e.getBoundingClientRect()), notice = document.getElementById('saved-sellers').getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom; return { bar, notice, floor: nav?.top, high: rows.map(r => Math.round(r.height)), fit: rows.filter(r => r.bottom - notice <= (nav?.top || innerHeight) + 2).length, wide: document.documentElement.scrollWidth - innerWidth }; });
    check('четыре продавца видны без прокрутки (без плашки о документах), строка — до 90 точек', look.fit >= 4 && look.high.every(h => h >= 60 && h <= 90) && look.wide <= 0, look);
    check('цели нажатия — не меньше 44×44', !(await small('#savedSellerList')).length, await small('#savedSellerList'));
    const row = `${L}[data-saved-seller-card="${sellers[2].id}"] `, text = await p.innerText(row);
    check('в строке — имя, оценка, город', new RegExp('prs3x' + n).test(text) && /Пока без оценок · Екатеринбург/.test(text), text);
    check('«Написать» — прежняя кнопка связи', await till(p, r => /^user:/.test(document.querySelector(r + '[data-contact-v122]')?.dataset.contactV122 || ''), row));
    const gone = `${L}[data-saved-seller-card="${sellers[0].id}"] `;
    check('закрытый профиль: сказано словами, открыть нельзя, убрать можно', /Продавец недоступен/.test(await p.innerText(gone)) && !(await p.$(gone + 'button.g-line-open')) && !!(await p.$(gone + '[data-action="line-unsave"]')), await p.innerText(gone));
    await shot('691-sellers-390');
    await p.click(row + '[data-action="line-unsave"]');
    check('сердце убирает продавца', await till(p, () => document.querySelectorAll('#savedSellerList .g-line').length === 4) && one(`select count(*) from public.saved_sellers where user_id=${q(who.id)}`) === '4');
    await p.locator('.undo-v57 button').click();
    check('«Вернуть» возвращает его', await till(p, r => !!document.querySelector(r), row) && one(`select count(*) from public.saved_sellers where user_id=${q(who.id)} and seller_id=${q(sellers[2].id)}`) === '1');
    await p.click(row + '.g-line-open');
    check('нажатие на строку открывает профиль', await till(p, name => document.getElementById('overlay').classList.contains('show') && document.getElementById('modal').innerText.includes(name), 'prs3x' + n));
    await p.evaluate(() => closeModal());

    /* ---------- История ---------- */
    await p.evaluate(() => openViewHistory());
    const H = '#modal [data-history] ';
    check('история — строками: три записи', await till(p, () => document.querySelectorAll('#modal [data-history] .g-line').length === 3));
    const hist = await p.evaluate(() => [...document.querySelectorAll('#modal [data-history] .g-line')].map(e => ({ text: e.innerText.replace(/\s+/g, ' '), art: !!e.querySelector('.g-line-pic svg'), open: !!e.querySelector('button.g-line-open'), high: Math.round(e.getBoundingClientRect().height), buttons: e.querySelectorAll('button').length })));
    const kettle = hist.find(x => /Чайник/.test(x.text)), closed = hist.find(x => /недоступно/.test(x.text));
    check('в строке — фото или рисунок, цена и время, отдельной кнопки нет', kettle?.open && kettle.art && kettle.buttons === 1 && kettle.high <= 90 && /3 500 ₽/.test(kettle.text) && /сегодня, \d\d:\d\d · Екатеринбург/.test(kettle.text), hist);
    check('закрытое желание: названия и цены нет, не нажимается', closed && !closed.open && !/куплено|₽/i.test(closed.text), closed);
    await shot('691-history-390');
    await p.locator(H + 'button.g-line-open', { hasText: 'Чайник' }).click();
    check('нажатие открывает желание', await till(p, () => /Чайник для похода/.test(document.querySelector('#modal h2, #modal h1')?.textContent || document.getElementById('modal').innerText)));
    await p.evaluate(() => { closeModal(); return openViewHistory(); });
    await p.locator('#modal button', { hasText: 'Очистить историю' }).click();
    const ask = p.locator('dialog.g-ask button[value="ok"]'); if (await ask.count()) await ask.click();
    check('история очищается', await till(p, () => /История пуста/.test(document.getElementById('modal').innerText)) && one(`select count(*) from hochu_social_private.history where user_id=${q(who.id)}`) === '0');

    /* ---------- Регулярные покупки ---------- */
    seed(`insert into hochu_social_private.recurring (buyer_id,title,category,city,budget,interval_days,next_at) values (${q(who.id)},'Корм для кота','Животные','Екатеринбург',1500,30,now()+interval '9 days')`);
    await p.evaluate(() => { closeModal(); return openRecurringPurchases(); });
    const G = '#modal .g-line-group ';
    check('регулярная покупка — строкой, действия спрятаны', await till(p, () => !!document.querySelector('#modal .g-line-group')) && /Корм для кота\s+каждые\s30\sдней\s·\s[^<>]+\s1\s500\s₽/.test(await p.innerText(G + 'summary')) && !(await p.isVisible('#modal [data-repeat-new]')), await p.innerText(G + 'summary').catch(() => ''));
    await p.click(G + 'summary');
    check('по нажатию — «Создать желание сейчас» и «Удалить график»', await p.isVisible('#modal [data-repeat-new]') && await p.isVisible(G + '.btn.gray') && !(await small('#modal .g-line-group')).length);
    await shot('691-recurring-390');
    await p.click('#modal [data-repeat-new]');
    check('«Создать желание сейчас» открывает форму с названием', await till(p, () => document.querySelector('#modal form [name=title]')?.value === 'Корм для кота'));
    /* ---------- Черновики: время словами, а не разметкой ---------- */
    seed(`insert into hochu_social_private.drafts (id,user_id,data) values (${q(uid())},${q(who.id)},'{"title":"Черновик лампы","category":"Электроника"}')`);
    await p.evaluate(() => { closeModal(); return openRequestDrafts(); });
    await till(p, () => !!document.querySelector('#modal [data-restore-draft]'));
    const note = await p.innerText('#modal .card .small').catch(() => '');
    check('черновик: категория и время словами', /^Электроника · [^<>]+$/.test(note), note);

    /* ---------- п. 698: галочки и соседние кнопки — общее правило, на телефоне и на компьютере ---------- */
    const mine = uid(); seed(`insert into public.requests (id,buyer_id,title,description,category,city,budget,status) values (${q(mine)},${q(who.id)},${q('Свой чайник ' + n)},'Описание желания для проверки окна','Электроника','Екатеринбург',3500,'open')`);
    await p.evaluate(() => { closeModal(); return refreshAll(); });
    for (const w of [390, 1280]) {
      await p.setViewportSize({ width: w, height: 844 });
      for (const [name, open] of [['настройка подборки', () => openDiscoveryPreferences()], ['уведомление о цене', id => openPriceWatchV55(id)]]) {
        await p.evaluate(() => closeModal()); await p.evaluate(open, mine); await p.waitForSelector('#modal input[type=checkbox]');
        const ticks = await p.evaluate(() => [...document.querySelectorAll('#modal input[type=checkbox]')].map(e => [e.offsetWidth, e.offsetHeight, e.closest('label').offsetHeight]));
        const near = await p.evaluate(() => { const b = [...document.querySelectorAll('#modal :is(.btn,.field,label)')].filter(e => e.getClientRects().length && !e.querySelector('.field')), out = []; for (let i = 1; i < b.length; i++) { const x = b[i - 1].getBoundingClientRect(), y = b[i].getBoundingClientRect(); if (b[i].matches('.btn') && !b[i - 1].contains(b[i]) && Math.min(x.right, y.right) - Math.max(x.left, y.left) > 30 && y.top - x.bottom < 5) out.push([b[i].innerText, Math.round(y.top - x.bottom)]); } return out; });
        check(`698, ${w}, ${name}: галочки от 20 точек, строка от 44, кнопка не прижата`, ticks.length && ticks.every(t => t[0] >= 20 && t[1] >= 20 && t[2] >= 44) && !near.length, { ticks: ticks.slice(0, 4), near });
      }
    }
    check('ошибок страницы нет', !st.pageErrors.length && !st.errors.length, [st.pageErrors, st.errors]);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `\nНе пройдено: ${failed}` : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
