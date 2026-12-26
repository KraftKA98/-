// ГИММИ 158 (AUDIT-035, AUDIT-086): жалоба из переписки (меню «⋯» и сообщение), предложение заблокировать,
// «Входящие модерации», текст из переписки у модератора и «Скрыть и закрыть жалобу». Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8971), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('rpb' + n), seller = S.addUser('rps' + n), other = S.addUser('rpx' + n), mod = S.addUser('rpm' + n, { moderator: true });
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  const ids = S.admin(`set session_replication_role=replica;
    with r1 as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},'Велосипед жалоба ${n}','Городской','Спорт','Екатеринбург',20000,now()+interval '30 days','open') returning id),
    r2 as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(other.id)},'Сомнительное желание ${n}','Проверка модерации','Другое','Екатеринбург',1000,now()+interval '30 days','open') returning id),
    o as (insert into public.offers (request_id,seller_id,price,description) select id,${q(seller.id)},18000,'Есть в наличии' from r1 returning id),
    m as (insert into public.messages (offer_id,sender_id,body) select id,${q(seller.id)},'Переведи предоплату на карту ${n}, иначе не отправлю' from o returning id)
    select (select id from r1)||' '||(select id from r2)||' '||(select id from o)||' '||(select id from m);set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36} /.test(x)).split(' ');
  const [rid, rid2, oid, mid] = ids;
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  try {
    /* ---------- покупатель: жалоба из меню «⋯» чата ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: ctx });
    let p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(id => openChat(id), oid);
    await p.waitForSelector('.chat-menu-v37 summary', { timeout: 15000 });
    await p.click('.chat-menu-v37 summary');
    check('в меню «⋯» чата есть «Пожаловаться»', await p.locator('.chat-menu-v37 [data-action="report-chat-v158"]').isVisible());
    await p.click('.chat-menu-v37 [data-action="report-chat-v158"]');
    await p.waitForSelector('[data-report-v158]', { timeout: 10000 });
    const form = await p.evaluate(() => ({ reasons: [...document.querySelectorAll('[data-report-v158] [name=reason]')].map(x => x.closest('label').innerText.trim()), chat: !!document.querySelector('#chatMessages') }));
    check('форма жалобы в чате: «Просит предоплату», «Уводит с площадки», переписка не закрыта', form.reasons[0] === 'Просит предоплату' && form.reasons.includes('Уводит с площадки') && form.chat, form);
    await p.click('[data-report-v158] [type=submit]');
    await p.waitForSelector('[data-action="report-block-v158"]', { timeout: 10000 }).catch(() => null);
    check('после жалобы — «Жалоба отправлена» и предложение заблокировать', /Жалоба отправлена модератору/.test(await p.evaluate(() => document.querySelector('[data-report-v158]')?.innerText || '')) && await p.locator('[data-action="report-block-v158"]').count() === 1, await p.evaluate(() => document.querySelector('[data-report-v158]')?.innerText || 'нет формы'));
    check('в базе жалоба на переписку: автор — продавец, текст его сообщения снят сервером',
      one(`select reason||'|'||(reported_user_id=${q(seller.id)})||'|'||(evidence like '%предоплату на карту ${n}%') from public.hochu_reports where reporter_id=${q(buyer.id)} and target_type='offer' and target_id=${q(oid)}`) === 'prepay|true|true');
    await p.click('[data-action="report-block-v158"]');
    await p.waitForFunction(() => !document.querySelector('[data-report-v158]'), null, { timeout: 10000 }).catch(() => null);
    check('«Заблокировать» после жалобы: продавец в чёрном списке', await p.evaluate(id => workspaceBlocks.has(id), seller.id) && one(`select count(*) from hochu_workspace_private.blocks where owner_id=${q(buyer.id)} and other_id=${q(seller.id)}`) === '1');

    /* ---------- жалоба на конкретное сообщение ---------- */
    const msgBtn = p.locator(`[data-chat-message-v37="${mid}"] [data-action="report-message-v158"]`);
    await msgBtn.waitFor({ timeout: 10000 }).catch(() => null);
    check('у сообщения собеседника — «Пожаловаться», у своих — нет', await msgBtn.count() === 1 && await p.locator('.bubble:not(.other) [data-action="report-message-v158"]').count() === 0);
    await p.locator(`[data-chat-message-v37="${mid}"] [data-action="msg-menu"]`).click(); // п. 490: действия — под «⋯»
    await msgBtn.click();
    await p.waitForSelector(`[data-chat-message-v37="${mid}"] + [data-report-v158]`, { timeout: 10000 }).catch(() => null);
    check('форма жалобы на сообщение открывается под ним', await p.locator(`[data-chat-message-v37="${mid}"] + [data-report-v158]`).count() === 1);
    // Выбор причины не должен сдвигать переписку под пальцем (164.3.65): иначе нажатие уходит мимо.
    const shift = await p.evaluate(() => {
      const chat = currentVisibleChatV54(), radio = document.querySelector('[data-report-v158] [name=reason][value=offsite]');
      chat.followBottom = true; chat.scroller.scrollTop = Math.max(0, chat.scroller.scrollHeight - chat.scroller.clientHeight - 80);
      const before = radio.getBoundingClientRect().top; radio.focus({ preventScroll: true });
      return { room: chat.scroller.scrollHeight - chat.scroller.clientHeight, moved: Math.round(Math.abs(radio.getBoundingClientRect().top - before)) };
    });
    check('фокус на причине жалобы не прокручивает переписку', shift.room > 40 && shift.moved <= 1, shift);
    await p.check('[data-report-v158] [name=reason][value=offsite]');
    await p.click('[data-report-v158] [type=submit]');
    await p.waitForFunction(() => /Жалоба отправлена/.test(document.querySelector('[data-report-v158]')?.innerText || ''), null, { timeout: 10000 }).catch(() => null);
    check('жалоба на сообщение записана с причиной «Уводит с площадки»', one(`select reason from public.hochu_reports where reporter_id=${q(buyer.id)} and target_type='message' and target_id=${q(mid)}`) === 'offsite');
    await st.ctx.close();

    // Третий пользователь жалуется на желание — для «Скрыть и закрыть».
    S.runAs(seller, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(seller.id)},'request',${q(rid2)},'prohibited')`);

    /* ---------- модератор: вход из профиля, входящие, текст переписки, «Скрыть и закрыть» ---------- */
    st = await S.openBrowser(browser, { origin, startAs: mod, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin, null, { timeout: 10000 }).catch(() => null);
    await p.evaluate(() => navigate('profile'));
    await p.waitForSelector('[data-action="go-admin-v158"]', { timeout: 10000 }).catch(() => null);
    check('у модератора «Модерация» — сразу под карточкой профиля', await p.evaluate(() => document.querySelector('.profile-hero')?.nextElementSibling?.matches('[data-action="go-admin-v158"]') === true));
    await p.click('[data-action="go-admin-v158"]');
    await p.waitForFunction(() => /ждёт/.test(document.querySelector('#adminInboxV158')?.innerText || ''), null, { timeout: 20000 }).catch(() => null);
    const inbox = await p.evaluate(() => ({ rows: document.querySelectorAll('#adminInboxV158 .admin-inbox-row-v158').length, text: document.querySelector('#adminInboxV158')?.innerText || '' }));
    check('«Входящие модерации»: 10 очередей (с заявками продавцов, п. 405), у жалоб — число и срок ожидания', inbox.rows === 10 && /Жалобы на желания, продавцов и переписку\s*\n?\s*\d+ · ждёт/.test(inbox.text), inbox);
    const card = await p.evaluate(() => [...document.querySelectorAll('#adminReportsSection .card')].map(c => c.innerText).find(t => /Переписка по предложению/.test(t)) || '');
    check('карточка жалобы из чата: тип, текст сообщения и «Ограничить автора»', /Просит предоплату/.test(card) && /предоплату на карту/.test(card) && /Ограничить автора/.test(card), card.slice(0, 300));
    // 164.3.88: пункт правил подставлен по причине жалобы, пояснение обязательно; автор получает уведомление.
    await p.click('[data-action="moderate"][data-step="request"]');
    await p.waitForSelector('[data-moderate-v164] [name=reason]', { timeout: 10000 });
    check('форма меры: пункт правил уже выбран по причине жалобы', await p.inputValue('[data-moderate-v164] [name=rule]') === 'forbidden');
    await p.fill('[data-moderate-v164] [name=reason]', 'Запрещённый товар по правилам');
    await p.click('[data-moderate-v164] [type=submit]');
    await p.waitForFunction(() => !document.querySelector('[data-moderate-v164]'), null, { timeout: 15000 }).catch(() => null);
    check('автор желания уведомлён: пункт правил и пояснение', /раздел 2 «Что запрещено.*Запрещённый товар по правилам/.test(one(`select body from public.notifications where request_id=${q(rid2)} and title='Желание скрыто модератором'`)));
    check('«Скрыть и закрыть жалобу»: желание скрыто, жалоба закрыта одним подтверждением',
      one(`select is_hidden from public.requests where id=${q(rid2)}`) === 't' && one(`select status from public.hochu_reports where target_id=${q(rid2)}`) === 'resolved');
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('панель модерации без горизонтальной прокрутки', scroll <= 1, scroll);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_admins where user_id=${q(mod.id)}`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
