// Новый аудит, п. 419: жалобы разбирают по одной. На экране одна жалоба: причина и сколько ждёт, слова жалобщика, сам
// материал, автор и его прошлые меры; внизу «Нарушения нет» и мера. После решения — сразу следующая жалоба и «Отменить»
// на пять секунд: до конца этого срока на сервер ничего не уходит, автор уведомления не получает.
// Проверка владельца: девять жалоб подряд — у каждой название и автор, кодов нет; «Отменить» возвращает жалобу и желание.
// Только локальный стенд. SHOT=<папка> — снимки 390 и 1280, светлая и тёмная тема.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 12510), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, author = S.addUser('rra' + n), seller = S.addUser('rrs' + n), who = S.addUser('rrc' + n), mod = S.addUser('rrm' + n, { moderator: true });
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  const id = () => require('crypto').randomUUID(), calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const wishes = Array.from({ length: 6 }, (_, i) => ({ id: id(), title: `Желание ${i + 1} разбор ${n}` }));
  const closed = id(), oid = id(), oid2 = id(), did = id(), rev = id();
  S.admin(`set session_replication_role=replica;
    insert into public.requests (id,buyer_id,title,description,category,city,budget,expires_at,status) values
      ${wishes.map(w => `(${q(w.id)},${q(author.id)},${q(w.title)},'Текст желания: ${w.title}','Спорт','Екатеринбург',20000,now()+interval '30 days','open')`).join(',')},
      (${q(closed)},${q(author.id)},'Самокат разбор ${n}','Городской','Спорт','Екатеринбург',20000,now()+interval '30 days','closed');
    insert into public.offers (id,request_id,seller_id,price,description) values (${q(oid)},${q(wishes[5].id)},${q(seller.id)},18000,'Предложение разбор ${n}'),(${q(oid2)},${q(closed)},${q(seller.id)},9000,'Отдам');
    insert into public.deals (id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at) values (${q(did)},${q(closed)},${q(oid2)},${q(author.id)},${q(seller.id)},'completed',now()-interval '3 days',now()-interval '1 day');
    insert into public.seller_reviews (id,deal_id,buyer_id,seller_id,rating,comment) values (${q(rev)},${q(did)},${q(author.id)},${q(seller.id)},1,'Грубый отзыв разбор ${n}');
    set session_replication_role=origin`);
  // Девять жалоб: шесть на желания, одна на профиль продавца, одна на предложение из переписки, одна на отзыв.
  const reasonsOf = ['prohibited', 'spam', 'fraud', 'other', 'abuse', 'spam'];
  const made = [];
  const report = (from, type, target, reason, details) => {
    calm();
    const out = S.runAs(from, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details) values (${q(from.id)},${q(type)},${q(target)},${q(reason)},${q(details)}) returning id`);
    const rid = out.trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
    made.push(rid);
    S.admin(`set session_replication_role=replica; update public.hochu_reports set created_at = now() - interval '${50 - made.length} hours' where id = ${q(rid)}; set session_replication_role=origin`);
    return rid;
  };
  wishes.forEach((w, i) => report(who, 'request', w.id, reasonsOf[i], 'Слова жалобщика ' + (i + 1)));
  report(who, 'seller', seller.id, 'fraud', 'Продавец просит перевод на карту');
  report(author, 'offer', oid, 'prepay', 'Требует предоплату');
  report(seller, 'review', rev, 'abuse', 'Оскорбительный отзыв');
  // Аудит 116, п. 706: прежняя, уже отклонённая жалоба того же человека на то же желание.
  S.admin(`set session_replication_role=replica; insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details,status,created_at,reviewed_at) values (${q(who.id)},'request',${q(wishes[0].id)},'spam','Прошлый раз: реклама','dismissed',now()-interval '20 days',now()-interval '19 days'); set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${name}.png` }); };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const CODE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
  const state = w => one(`select (select status from public.hochu_reports where id=${q(w.report)})||' '||(select is_hidden from public.requests where id=${q(w.id)})||' '||(select count(*) from public.notifications where recipient_id=${q(author.id)} and request_id=${q(w.id)})`);
  try {
    const st = await S.openBrowser(browser, { origin, startAs: mod, context: phone });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin, null, { timeout: 10000 });
    await p.evaluate(() => navigate('admin'));
    await p.waitForSelector('#adminReportsSection [data-action="report-review"]', { timeout: 20000 });
    const list = await p.innerText('#adminReportsSection');
    check('общий список: кнопка «Разобрать по одной · 9», у жалобы на желание — название', /Разобрать по одной · 9/.test(list) && list.includes(`«${wishes[0].title}»`), list.slice(0, 300));
    await shot(p, 'review-390-list');
    await p.click('#adminReportsSection .row.between ~ [data-action="report-review"], #adminReportsSection [data-action="report-review"]:not([data-id])');
    const cur = () => p.evaluate(() => {
      const m = document.getElementById('modal'), box = m.querySelector('[data-rr]');
      const vis = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom <= innerHeight + 1 && r.top >= 0; };
      return box && {
        id: box.dataset.rr, head: m.querySelector('.modalhead h2').textContent, text: m.innerText, why: m.querySelector('[data-rr-why]')?.innerText || '', said: m.querySelector('[data-rr-said]')?.innerText || '',
        title: m.querySelector('[data-rr-material] h3')?.innerText || '', material: m.querySelector('[data-rr-material]')?.innerText || '', author: m.querySelector('[data-rr-author] b')?.innerText || '',
        buttons: [...m.querySelectorAll('.rr-actions-v164 .btn')].map(b => b.innerText.trim()), seen: [...m.querySelectorAll('.rr-actions-v164 .btn')].every(vis), undo: m.querySelector('[data-rr-undo]')?.innerText || '',
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    const waitFor = rid => p.waitForFunction(x => document.querySelector('#modal [data-rr]')?.dataset.rr === x, rid, { timeout: 15000 }).then(() => true).catch(() => false);
    const w1 = { ...wishes[0], report: made[0] };
    check('открылась самая старая жалоба', await waitFor(made[0]));
    let c = await cur();
    check('жалоба 1 из 9: причина и срок ожидания, слова жалобщика', c.head === 'Жалоба 1 из 9' && /Запрещённый|запрещ/i.test(c.why) && /ждёт \d/.test(c.why) && c.said === 'Слова жалобщика 1', [c.head, c.why, c.said]);
    check('сам материал: название и текст желания; автор по имени', c.title === w1.title && c.material.includes('Текст желания: ' + w1.title) && c.author === 'Тест rra' + n, [c.title, c.author]);
    check('внизу два решения — «Нарушения нет» и «Скрыть желание» — видны без прокрутки', JSON.stringify(c.buttons) === JSON.stringify(['Нарушения нет', 'Скрыть желание']) && c.seen, c.buttons);
    const prev = p.locator('#modal [data-rr-prev]'); const folded = await prev.innerText(); await prev.locator('summary').click(); const opened = await prev.innerText(); await shot(p, 'review-390-prev'); await prev.locator('summary').click();
    check('706: рядом с новой — прежняя жалоба этого человека и решение по ней', /Жаловался на это раньше · 1/.test(folded) && /Спам\. Отклонена/.test(opened) && /Прошлый раз: реклама/.test(opened), opened);
    check('кодов на экране нет, прошлых мер у автора нет', !CODE.test(c.text) && /Мер к автору раньше не было/.test(c.text) && c.wide <= 1, c.text.slice(0, 200));
    await shot(p, 'review-390-first');

    // «Нарушения нет» → следующая жалоба и «Отменить».
    await p.click('[data-action="rr-clean"]');
    check('после решения сразу открыта следующая жалоба', await waitFor(made[1]));
    c = await cur();
    check('строка «Нарушения нет — … [Отменить]» над следующей жалобой; счёт «2 из 9»', /Нарушения нет/.test(c.undo) && /Отменить/.test(c.undo) && c.head === 'Жалоба 2 из 9', [c.undo, c.head]);
    check('пока идёт отмена, в базе ничего не изменилось', state(w1) === 'new false 0', state(w1));
    await shot(p, 'review-390-undo');
    await p.click('[data-action="rr-undo"]');
    check('«Отменить» возвращает жалобу на экран', await waitFor(made[0]) && !(await cur()).undo);

    // Мера: пункт правил и пояснение — только здесь.
    await p.click('[data-action="rr-measure"]');
    await p.waitForSelector('[data-moderate-v164="request"]', { timeout: 10000 });
    check('форма меры: пункт правил подставлен по причине жалобы, действие названо', await p.inputValue('[data-moderate-v164] [name=rule]') === 'forbidden' && (await p.innerText('[data-moderate-v164] [type=submit]')).trim() === 'Скрыть желание');
    await shot(p, 'review-390-measure');
    await p.fill('[data-moderate-v164] [name=reason]', 'Запрещённый товар: продавать такое нельзя');
    await p.click('[data-moderate-v164] [type=submit]');
    check('мера принята — открыта следующая жалоба', await waitFor(made[1]));
    c = await cur();
    check('строка «Желание скрыто — … [Отменить]»', /Желание скрыто/.test(c.undo) && /Отменить/.test(c.undo), c.undo);
    check('до конца отмены желание на месте и автору ничего не ушло', state(w1) === 'new false 0', state(w1));
    await p.click('[data-action="rr-undo"]');
    await waitFor(made[0]);
    await S.settle(p, 6000, 6000); // шесть секунд тишины: за срок отмены на сервер ничего не ушло
    check('«Отменить» вернуло жалобу и желание: через 6 секунд жалоба открыта, желание видно, уведомление автору не ушло', state(w1) === 'new false 0' && (await cur()).id === made[0], state(w1));

    // Та же мера без отмены: через пять секунд записана.
    await p.click('[data-action="rr-measure"]');
    await p.waitForSelector('[data-moderate-v164="request"]', { timeout: 10000 });
    await p.fill('[data-moderate-v164] [name=reason]', 'Запрещённый товар: продавать такое нельзя');
    await p.click('[data-moderate-v164] [type=submit]');
    await waitFor(made[1]);
    await p.waitForFunction(() => !document.querySelector('[data-rr-undo]'), null, { timeout: 9000 }).catch(() => null);
    await S.settle(p, 600);
    check('без отмены через 5 секунд: желание скрыто, жалоба принята, автор получил одно уведомление', state(w1) === 'resolved true 1', state(w1));

    // Остальные восемь подряд.
    const seen = [];
    for (let i = 1; i < 9; i++) {
      await waitFor(made[i]);
      c = await cur();
      seen.push({ i: i + 1, head: c.head, title: c.title || c.material.split('\n').find(x => x.trim() && !/^(Желание|Профиль|Предложение|Отзыв|Переписка)/.test(x)) || '', author: c.author, codes: CODE.test(c.text), buttons: c.buttons, why: c.why });
      if (i === 6) await shot(p, 'review-390-seller');
      if (i === 7) await shot(p, 'review-390-offer');
      if (i === 3) { await p.click('[data-action="rr-later"]'); continue; }
      await p.click('[data-action="rr-clean"]');
    }
    check('девять жалоб подряд: у каждой название и автор', seen.length === 8 && seen.every(x => x.title && x.author), seen);
    check('кодов нет ни в одной', seen.every(x => !x.codes), seen.filter(x => x.codes));
    check('счёт идёт по порядку', seen.map(x => x.head).join('|') === [2, 3, 4, 4, 5, 6, 7, 8].map(k => `Жалоба ${k} из 9`).join('|'), seen.map(x => x.head));
    check('жалоба на продавца: вторая кнопка — «Ограничить аккаунт»; на предложение из переписки и на отзыв — «Ограничить автора»',
      seen[5].buttons[1] === 'Ограничить аккаунт' && seen[6].buttons[1] === 'Ограничить автора' && seen[7].buttons[1] === 'Ограничить автора', seen.slice(5).map(x => x.buttons));
    check('автор жалобы на предложение — продавец, на отзыв — покупатель', seen[6].author === 'Тест rrs' + n && seen[7].author === 'Тест rra' + n, seen.slice(6).map(x => x.author));
    await p.waitForFunction(() => /Жалобы разобраны/.test(document.querySelector('#modal .modalhead h2')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
    check('жалобы кончились: «Отложено: 1» и кнопка «Показать отложенные»', /Отложено: 1/.test(await p.innerText('#modal')) && await p.locator('#modal [data-action="rr-again"]').count() === 1, await p.innerText('#modal'));
    await p.click('#modal [data-action="rr-again"]');
    check('отложенная жалоба открылась снова', await waitFor(made[3]));
    await p.click('[data-action="rr-clean"]');
    await p.waitForFunction(() => /Открытых жалоб больше нет/.test(document.getElementById('modal').innerText), null, { timeout: 15000 }).catch(() => null);
    await shot(p, 'review-390-done');
    // Окно закрыли, не дожидаясь пяти секунд: решение записывается сразу.
    await p.click('#modal [data-action="rr-close"]');
    await p.waitForFunction(() => /Разобрать по одной\s*$/.test(document.querySelector('#adminReportsSection [data-action="report-review"]:not([data-id])')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    check('все девять жалоб решены: одна принята, восемь отклонены', one(`select count(*) filter (where status='resolved')||'/'||count(*) filter (where status='dismissed')||'/'||count(*) filter (where status='new') from public.hochu_reports where id in (${made.map(q).join(',')})`) === '1/8/0');
    check('список за окном обновился: открытых жалоб нет, кнопка разбора выключена', await p.locator('#adminReportsSection [data-action="report-review"]:not([data-id])').isDisabled());
    check('автор получил ровно одно уведомление — о скрытом желании', one(`select count(*)||' '||max(title) from public.notifications where recipient_id=${q(author.id)} and title ~ 'модератор'`) === '1 Желание скрыто модератором');
    check('мера записана в журнал с пунктом правил', one(`select count(*) from public.hochu_admin_audit_v16 where action='hide_request' and target_id=${q(w1.id)} and admin_id=${q(mod.id)}`) === '1');

    // Новая жалоба на того же автора: видны прошлые меры; общий список называет действие в подтверждении.
    const more = report(seller, 'request', wishes[1].id, 'spam', 'Опять реклама');
    await p.evaluate(() => loadAdminPanel());
    await p.waitForSelector(`#adminReportsSection [data-action="report-review"][data-id="${more}"]`, { timeout: 15000 });
    await p.click(`#adminReportsSection [data-action="report-review"][data-id="${more}"]`);
    await waitFor(more);
    c = await cur();
    check('у автора видны прошлые меры и подтверждённые жалобы', /Прошлые меры · 1/.test(c.text) && /подтверждённых жалоб: 1/.test(c.text) && c.head === 'Жалоба 1 из 1', c.text.slice(0, 400));
    await p.click('#modal [data-rr-author] summary');
    check('в прошлой мере — пункт правил и пояснение, без кодов', /скрыто желание/.test(await p.innerText('#modal [data-rr-author]')) && /Запрещённый товар: продавать такое нельзя/.test(await p.innerText('#modal [data-rr-author]')) && !CODE.test(await p.innerText('#modal')));
    await shot(p, 'review-390-history');
    await p.click('[data-action="rr-more"]');
    await p.waitForSelector('#modal [data-action="moderate-step"]', { timeout: 10000 });
    check('третья строка «Другие меры и история» открывает окно «Материал и меры» с возвратом к жалобе', await p.locator('#modal [data-action="moderate-back"]', { hasText: 'Вернуться к жалобе' }).count() === 1);
    await p.click('#modal [data-action="moderate-back"]');
    check('«Вернуться к жалобе» возвращает ту же жалобу', await waitFor(more));
    await p.evaluate(() => closeModal());
    await p.click(`#adminReportsSection [data-on-click="adminAction('dismiss_report','${more}')"]`);
    await p.waitForSelector('dialog.g-ask', { timeout: 10000 });
    const ask = await p.innerText('dialog.g-ask');
    check('подтверждение в общем списке называет действие', /Закрыть жалобу: нарушения нет\?/.test(ask) && /Публикация останется на сайте/.test(ask) && /Нарушения нет/.test(await p.innerText('dialog.g-ask button[value="ok"]')), ask);
    await p.click('dialog.g-ask button[value="ok"]');
    await p.waitForFunction(() => !document.querySelector('dialog.g-ask[open]'), null, { timeout: 10000 }).catch(() => null);
    await S.settle(p, 800);
    check('жалоба отклонена из общего списка', one(`select status from public.hochu_reports where id=${q(more)}`) === 'dismissed');
    // Аудит 118, п. 804: автор уже ограничен по другой жалобе — эта закрывается как верная, заявитель узнаёт итог.
    S.admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(seller.id)}, 'Проверка: уже ограничен')`);
    const limited = report(who, 'seller', seller.id, 'fraud', 'И меня обманул');
    await p.evaluate(() => loadAdminPanel());
    await p.waitForSelector(`#adminReportsSection [data-action="report-review"][data-id="${limited}"]`, { timeout: 15000 });
    await p.click(`#adminReportsSection [data-action="report-review"][data-id="${limited}"]`);
    await waitFor(limited);
    c = await cur();
    const close = p.locator('#modal [data-action="rr-measure"]');
    check('804: автор уже ограничен — вместо серой кнопки рабочая «Закрыть: автор уже ограничен»', c.buttons[1] === 'Закрыть: автор уже ограничен' && await close.isEnabled() && c.seen && c.wide <= 1, [c.buttons, c.seen, c.wide]);
    await shot(p, 'review-390-limited');
    await close.click();
    await p.waitForFunction(() => /Жалобы разобраны/.test(document.querySelector('#modal .modalhead h2')?.textContent || ''), null, { timeout: 15000 }).catch(() => null);
    await p.click('#modal [data-action="rr-close"]');
    await p.waitForFunction(() => /Разобрать по одной\s*$/.test(document.querySelector('#adminReportsSection [data-action="report-review"]:not([data-id])')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    const told = one(`select gimmi_outbox.drain(); select count(*)||' '||max(body) from public.notifications where recipient_id=${q(who.id)} and ref=${q(limited)}`);
    check('804: жалоба закрыта как верная, у заявителя одно сообщение «приняты меры»', one(`select status from public.hochu_reports where id=${q(limited)}`) === 'resolved' && /^1 Жалоба на продавца .*приняты меры/.test(told), told);
    check('нет ошибок страницы', !st.errors?.length, st.errors);
    await st.ctx.close();

    // Снимки: компьютер и тёмная тема (проверок нет — экран тот же).
    if (process.env.SHOT) {
      const again = report(seller, 'request', wishes[2].id, 'fraud', 'Просит перевод до встречи');
      for (const [name, context] of [['1280-light', { viewport: { width: 1280, height: 900 }, colorScheme: 'light' }], ['1280-dark', { viewport: { width: 1280, height: 900 }, colorScheme: 'dark' }], ['390-dark', { ...phone, colorScheme: 'dark' }]]) {
        const s2 = await S.openBrowser(browser, { origin, startAs: mod, context }), p2 = await s2.open();
        await p2.waitForFunction(() => !!user); await p2.evaluate(() => refreshAll());
        await p2.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin, null, { timeout: 10000 });
        await p2.evaluate(() => navigate('admin'));
        await p2.waitForSelector(`#adminReportsSection [data-action="report-review"][data-id="${again}"]`, { timeout: 20000 });
        await p2.screenshot({ path: `${process.env.SHOT}/review-${name}-list.png` });
        await p2.click('#adminReportsSection [data-action="report-review"]:not([data-id])');
        await p2.waitForSelector('#modal [data-rr]', { timeout: 15000 });
        await p2.screenshot({ path: `${process.env.SHOT}/review-${name}.png` });
        await s2.ctx.close();
      }
    }
  } catch (e) { console.error(e); failed++; }
  finally { await browser.close(); server.close(); }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
