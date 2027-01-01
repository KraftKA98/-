// ГИММИ 164 (новый аудит, группа «Форма и страница желания») · конец жизни желания на закрытом стенде (Chromium, телефон):
//  п. 514 · после «Нашёл вне ГИММИ» — два вопроса по одному нажатию, оба можно пропустить; вопрос окна на «ты»;
//  п. 474 · продавцу приходит «Желание закрыто» с кнопкой «Похожие желания»; в «Ещё действия» своего желания —
//           «Удалить желание» с честным перечнем; у желания со сделкой пункта нет; где нельзя — объяснение и «Закрыть»;
//  п. 464 · истёкшее желание: «Срок желания вышел. Всё ещё ищешь?» и две кнопки, а не красное «Закрыто»;
//           три разных верхних блока у истёкшего, закрытого автором и снятого модератором.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/wish_close_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8766), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const M = '#overlay.show #modal';
const calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => S.admin(`set session_replication_role = replica; ${sql}`);
const drain = () => S.admin('select gimmi_outbox.drain()');
const one = sql => S.admin(sql);

(async () => {
  const server = await S.serve(PORT);
  const browser = await pw.chromium.launch();
  try {
    const A = S.addUser('g14buyer'), B = S.addUser('g14seller'), S2 = S.addUser('g14seller2'), O = S.addUser('g14owner');
    S.admin(`insert into public.hochu_owners (user_id) values (${S.q(O.id)}) on conflict do nothing`);
    const wish = (who, title) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${S.q(who.id)},${S.q(title)},'Доставка до двери','Диваны и кресла','Екатеринбург',60000) returning id`); };
    const offer = (who, rid, price) => { calm(); return S.runAs(who, `insert into public.offers (request_id,seller_id,price,description) values (${S.q(rid)},${S.q(who.id)},${price},'Есть в наличии, привезу') returning id`); };
    const closures = rid => JSON.parse(one(`select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'reason', reason, 'where', found_where, 'why', found_why) order by closed_at), '[]') from gimi_v117_private.closures where request_id = ${S.q(rid)}`));
    const row = rid => one(`select coalesce((select status || ':' || (expired_at is null) from public.requests where id = ${S.q(rid)}), 'нет')`);

    const W1 = wish(A, 'Ищу угловой диван серый'), W2 = wish(A, 'Ищу кресло для чтения'), W3 = wish(A, 'Ищу торшер напольный'), WD = wish(A, 'Ищу шкаф-купе'), WA = wish(A, 'Ищу холодильник'),
      WE = wish(A, 'Ищу санки-коляску'), WE2 = wish(A, 'Ищу коньки хоккейные'), WH = wish(A, 'Ищу беговел');
    const o1 = offer(B, W1, 55000); offer(S2, W1, 54000); offer(B, W2, 20000); offer(B, WE, 4200); offer(B, WE2, 3000);
    const oD = offer(B, WD, 30000);
    calm(); S.runAs(A, `insert into public.messages (offer_id, sender_id, body) values (${S.q(o1)}, ${S.q(A.id)}, 'Здравствуйте, диван ещё есть?') returning id`);
    calm(); S.runAs(A, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${S.q(oD)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${S.q(oD)}))->'version'))`);
    calm(); S.runAs(A, `select public.hochu_auction_start_v244(${S.q(WA)}::uuid, 24, 500)`);
    for (const id of [WE, WE2]) { force(`update public.requests set expires_at = now() - interval '1 minute' where id = ${S.q(id)}`); S.admin(`select hochu_lifetime_private.expire_due(array[${S.q(id)}::uuid], clock_timestamp(), 10)`); }
    force(`update public.requests set is_hidden = true where id = ${S.q(WH)}`);
    drain();
    check('(посев) желания, предложения, сделка, торги, два истёкших и одно скрытое', one(`select count(*) from public.deals where request_id = ${S.q(WD)}`) === '1' && row(WE) === 'closed:false' && one(`select count(*) from hochu_auction_private.auctions where request_id = ${S.q(WA)}`) === '1', [row(WE), row(WD)]);

    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: A });
    const page = await st.open('');
    const open = async id => { await page.evaluate(id => showRequest(id), id); await page.waitForSelector(M + ' aside.next-step-v58 .state-chip-v121'); await S.settle(page, 2000); };
    const more = () => page.evaluate(() => { const m = document.querySelector('#modal .more-v72'); if (m) m.open = true; return [...document.querySelectorAll('#modal .more-v72 button, #modal .request-actions-v49 button')].map(b => b.textContent.trim()); });
    const top = () => page.evaluate(() => { const b = document.querySelector('#overlay.show #modal aside.next-step-v58'), chip = b?.querySelector('.state-chip-v121'); return b ? { state: b.dataset.stateV121, chip: chip?.textContent, tone: chip?.dataset.tone, hint: b.querySelector('.state-hint-v121')?.textContent || '', buttons: [...b.querySelectorAll('button')].filter(x => x.getClientRects().length).map(x => x.textContent.trim()), bottom: Math.round(b.getBoundingClientRect().bottom), vh: innerHeight } : null; });
    const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent || '');
    const ask = () => page.evaluate(() => { const d = document.querySelector('dialog.g-ask'); return d ? { title: d.querySelector('h3').textContent, text: d.querySelector('p')?.textContent || '', ok: d.querySelector('button[value=ok]')?.textContent, cancel: d.querySelector('button[value=cancel]')?.textContent || null } : null; });
    const closed = () => page.waitForSelector('#overlay.show', { state: 'detached', timeout: 15000 }).catch(() => {});

    console.log('п. 514. «Где нашёл?» и «Что решило?»');
    {
      await open(W1);
      await page.evaluate(id => toggleStatus(id, 'closed'), W1);
      await page.waitForSelector(M + ' [data-close-form-v117]');
      const d0 = await page.evaluate(() => { const f = document.querySelector('#modal [data-close-form-v117]'); return { legend: f.querySelector('legend').textContent, found: f.querySelector('[data-close-found-v117]').hidden, note: f.textContent }; });
      check('вопрос окна на «ты»: «Почему закрываешь?»', /^Почему закрываешь\?/.test(d0.legend) && !/закрываете/.test(d0.note), d0.legend);
      check('пока причина не выбрана, двух вопросов нет', d0.found === true);
      check('окно честно говорит, что ответившие продавцы узнают о закрытии — причину из списка, без комментария', /Продавцам, которые ответили, придёт уведомление.*без комментария/.test(d0.note), d0.note.slice(-260));
      await page.check(M + ' input[name=reason][value=changed_mind]');
      check('у другой причины двух вопросов нет', await page.evaluate(() => document.querySelector('#modal [data-close-found-v117]').hidden) === true);
      await page.check(M + ' input[name=reason][value=found_elsewhere]');
      const d1 = await page.evaluate(() => { const b = document.querySelector('#modal [data-close-found-v117]'), prev = b.previousElementSibling; return { shown: !b.hidden && b.getClientRects().length > 0, under: prev.querySelector('input')?.value, groups: [...b.querySelectorAll('[role=group]')].map(g => g.getAttribute('aria-label') + ': ' + [...g.children].map(c => c.textContent).join(' / ')), skip: /можно пропустить/.test(b.textContent),
        wide: document.documentElement.scrollWidth > innerWidth || [...b.querySelectorAll('*')].some(e => e.getBoundingClientRect().right > innerWidth + 1), tall: [...b.querySelectorAll('button')].every(x => x.getBoundingClientRect().height >= 44) }; });
      check('после «Нашёл вне ГИММИ» — два вопроса прямо под этой причиной', d1.shown && d1.under === 'found_elsewhere', d1);
      check('варианты: где нашёл — четыре, что решило — четыре', d1.groups.join(' | ') === 'Где нашёл?: На маркетплейсе / В магазине рядом / В объявлениях / У знакомых | Что решило?: Цена / Можно посмотреть / Быстрее / Здесь никто не ответил', d1.groups);
      check('сказано, что оба вопроса можно пропустить; кнопки под палец и не выходят за экран', d1.skip && d1.tall && !d1.wide, d1);
      await page.click(M + ' [data-close-pick-v117="where"][value="marketplace"]');
      await page.click(M + ' [data-close-pick-v117="where"][value="shop"]');
      await page.click(M + ' [data-close-pick-v117="why"][value="price"]');
      await page.click(M + ' [data-close-pick-v117="why"][value="price"]');
      await page.click(M + ' [data-close-pick-v117="why"][value="see"]');
      const picked = await page.evaluate(() => [...document.querySelectorAll('#modal [data-close-pick-v117][aria-pressed=true]')].map(b => b.value));
      check('в строке один ответ, повторное нажатие снимает выбор', picked.join() === 'shop,see', picked);
      await page.click(M + ' [data-close-send-v117]');
      await closed(); await S.settle(page, 1500);
      const c1 = closures(W1);
      check('оба ответа сохранены вместе с причиной', row(W1) === 'closed:true' && c1.length === 1 && c1[0].kind === 'self' && c1[0].reason === 'found_elsewhere' && c1[0].where === 'shop' && c1[0].why === 'see', c1);
      await open(W1);
      await page.waitForSelector(M + ' [data-close-view-v117]');
      const view = await page.evaluate(() => document.querySelector('#modal [data-close-view-v117]').innerText);
      check('в итоге желания: «нашёл вне ГИММИ — в магазине рядом, можно посмотреть» (название не уменьшено)', /Причина: нашёл вне ГИММИ — в магазине рядом, можно посмотреть\./.test(view), view);
      await page.click(M + ' [data-close-edit-v117]');
      await page.waitForSelector(M + ' [data-close-form-v117]');
      const again = await page.evaluate(() => ({ reason: document.querySelector('#modal [data-close-form-v117]').elements.reason.value, picked: [...document.querySelectorAll('#modal [data-close-pick-v117][aria-pressed=true]')].map(b => b.value), shown: !document.querySelector('#modal [data-close-found-v117]').hidden }));
      check('«Изменить причину» показывает прежние ответы', again.reason === 'found_elsewhere' && again.shown && again.picked.join() === 'shop,see', again);
      await page.evaluate(() => closeModal());

      // Пропуск обоих вопросов.
      await open(W2);
      await page.evaluate(id => toggleStatus(id, 'closed'), W2);
      await page.waitForSelector(M + ' [data-close-form-v117]');
      await page.check(M + ' input[name=reason][value=found_elsewhere]');
      await page.click(M + ' [data-close-send-v117]');
      await closed(); await S.settle(page, 1500);
      const c2 = closures(W2);
      check('пропуск работает: причина сохранена, ответов нет', c2.length === 1 && c2[0].reason === 'found_elsewhere' && c2[0].where === null && c2[0].why === null, c2);
      // Прежняя причина — как раньше.
      await open(W3);
      await page.evaluate(id => toggleStatus(id, 'closed'), W3);
      await page.waitForSelector(M + ' [data-close-form-v117]');
      await page.check(M + ' input[name=reason][value=other]');
      await page.fill(M + ' textarea[name=comment]', 'Подарили родственники');
      await page.click(M + ' [data-close-send-v117]');
      await closed(); await S.settle(page, 1500);
      const c3 = closures(W3);
      check('прежние причины не изменились: «Другое» с комментарием', c3.length === 1 && c3[0].reason === 'other' && c3[0].where === null && one(`select comment from gimi_v117_private.closures where request_id = ${S.q(W3)}`) === 'Подарили родственники', c3);
    }

    console.log('п. 474. Продавцам — уведомление, автору — «Удалить желание»');
    {
      drain();
      const notes = who => JSON.parse(one(`select coalesce(jsonb_agg(jsonb_build_object('title', title, 'body', body, 'request', request_id) order by created_at), '[]') from public.notifications where recipient_id = ${S.q(who.id)} and title like 'Желание %'`));
      const nB = notes(B), nS = notes(S2);
      check('закрыл желание с двумя предложениями — обоим продавцам по уведомлению', nB.filter(n => n.request === W1).length === 1 && nS.filter(n => n.request === W1).length === 1 && nB.find(n => n.request === W1).title === 'Желание закрыто: покупатель нашёл в другом месте', [nB, nS]);
      check('в уведомлении нет ни ответов на два вопроса, ни комментария покупателя', nB.every(n => !/магазин|посмотреть|родственник/i.test(n.title + n.body)), nB);

      // Продавец: кнопка «Похожие желания».
      const sb = await S.openBrowser(browser, { origin: ORIGIN, startAs: B });
      const p2 = await sb.open('');
      await p2.evaluate(() => openNotifications());
      await p2.waitForSelector('#notificationsList [data-action="notice-similar"]', { state: 'attached', timeout: 15000 }).catch(() => {});
      const notice = await p2.evaluate(id => { const b = document.querySelector(`#notificationsList [data-action="notice-similar"][data-id="${id}"]`), card = b?.closest('.notif'); return b ? { label: b.textContent, text: card?.querySelector('.notice-row-v164')?.textContent || '', chat: !!card?.querySelector('[data-on-click^="goFromNotification"]') } : null; }, W1);
      check('продавец видит «Желание закрыто: покупатель нашёл в другом месте» с кнопкой «Похожие желания»', !!notice && notice.label === 'Похожие желания' && /Желание закрыто: покупатель нашёл в другом месте/.test(notice.text) && !notice.chat, notice);
      await p2.evaluate(id => { const b = document.querySelector(`#notificationsList [data-action="notice-similar"][data-id="${id}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); }, W1);
      await p2.waitForSelector('#discoveryV25', { timeout: 15000 }).catch(() => {});
      check('кнопка открывает «Похожие желания»', await p2.evaluate(() => !!document.querySelector('#overlay.show #discoveryV25') && /Похожие желания/.test(document.querySelector('#modal').innerText)), await p2.evaluate(() => document.querySelector('#modal')?.innerText.slice(0, 200)));
      check('ошибок страницы нет (продавец)', !sb.pageErrors.length, sb.pageErrors);
      await sb.ctx.close();

      // Автор: пункт «Удалить желание».
      await open(WD);
      const withDeal = await more();
      check('у желания со сделкой пункта «Удалить желание» нет', withDeal.length > 0 && !withDeal.includes('Удалить желание'), withDeal);
      await open(W1);
      const menu = await more();
      check('у своего желания без сделки «Удалить желание» — в «Ещё действия»', menu.includes('Удалить желание') && await page.evaluate(() => !!document.querySelector('#modal .more-v72 [data-action="wish-delete"]')), menu);
      await page.click(M + ' .more-v72 [data-action="wish-delete"]');
      await page.waitForSelector('dialog.g-ask');
      const q1 = await ask();
      check('перед удалением — общий вопрос: что сотрётся и что вернуть нельзя', q1.title === 'Удалить желание?' && /«Ищу угловой диван серый» исчезнет вместе с предложениями и перепиской, вернуть нельзя/.test(q1.text) && /Сотрётся: текст и фото желания; 2 предложения продавцов и переписка по ним; вопросы и ответы под желанием\./.test(q1.text) && /Продавцам, которые ответили, придёт уведомление/.test(q1.text) && q1.ok === 'Удалить навсегда' && q1.cancel === 'Не удалять', q1);
      check('пока человек не подтвердил, ничего не стёрто', row(W1) === 'closed:true' && one(`select count(*) from public.offers where request_id = ${S.q(W1)}`) === '2');
      await page.click('dialog.g-ask button[value="cancel"]');
      await page.waitForSelector('dialog.g-ask', { state: 'detached' });
      check('«Не удалять» оставляет желание на месте', row(W1) === 'closed:true' && await page.evaluate(() => document.getElementById('overlay').classList.contains('show')));
      await page.click(M + ' .more-v72 [data-action="wish-delete"]');
      await page.waitForSelector('dialog.g-ask');
      await page.click('dialog.g-ask button[value="ok"]');
      await closed(); await S.settle(page, 2000);
      check('«Удалить навсегда»: желание, предложения и переписка стёрты, окно закрыто', row(W1) === 'нет' && one(`select count(*) from public.offers where request_id = ${S.q(W1)}`) === '0' && /Желание удалено/.test(await toastText()) && await page.evaluate(id => !requests.some(r => r.id === id), W1), [row(W1), await toastText()]);
      const gone = notes(B).filter(n => n.title === 'Желание удалено');
      check('продавцам пришло «Желание удалено»', gone.length === 1 && /«Ищу угловой диван серый»/.test(gone[0].body) && notes(S2).some(n => n.title === 'Желание удалено'), notes(B));

      // Идут торги: сервер не разрешает — объяснение и «Закрыть желание».
      await open(WA);
      await more();
      await page.click(M + ' [data-action="wish-delete"]');
      await page.waitForSelector('dialog.g-ask');
      const q2 = await ask();
      check('где удалить нельзя — объяснение и «Закрыть желание» вместо удаления', q2.title === 'Удалить нельзя' && q2.text === 'Пока идут торги, желание удалить нельзя — его можно закрыть' && q2.ok === 'Закрыть желание' && row(WA) === 'open:true', q2);
      await page.click('dialog.g-ask button[value="ok"]');
      await page.waitForSelector(M + ' [data-close-form-v117]', { timeout: 15000 }).catch(() => {});
      check('«Закрыть желание» ведёт в окно закрытия', await page.evaluate(() => !!document.querySelector('#overlay.show #modal [data-close-form-v117]')) && row(WA) === 'open:true');
      await page.evaluate(() => closeModal());
    }

    console.log('п. 464. Срок желания вышел: «Всё ещё ищешь?»');
    {
      await open(WE);
      const e = await top();
      check('истёкшее: «Срок желания вышел» и вопрос «Всё ещё ищешь?», а не «Желание закрыто»', e.state === 'wish_expired' && e.chip === 'Срок желания вышел' && /Всё ещё ищешь\?/.test(e.hint) && !/закрыто/i.test(e.chip + e.hint), e);
      check('две кнопки на первом экране: «Да, ищу» и «Уже купил»', e.buttons.join() === 'Да, ищу,Уже купил' && e.bottom < e.vh, e);
      check('метка не красная', e.tone !== 'stop', e.tone);
      await open(W2);
      const c = await top();
      check('закрытое автором: «Желание закрыто», серая метка, без этих кнопок', c.state === 'wish_closed' && c.chip === 'Желание закрыто' && c.tone === 'done' && !c.buttons.length, c);
      await open(WH);
      const h = await top();
      check('снятое модератором: «Скрыто модератором», красная метка — только здесь', h.state === 'wish_hidden' && h.chip === 'Скрыто модератором' && h.tone === 'stop' && !h.buttons.length, h);

      await open(WE);
      await page.click(M + ' [data-state-action-v121^="renew:"]');
      await page.waitForFunction(() => document.querySelector('#overlay.show #modal aside.next-step-v58')?.dataset.stateV121 !== 'wish_expired', null, { timeout: 15000 }).catch(() => {});
      await S.settle(page, 1500);
      const r = await top();
      check('«Да, ищу» — одно нажатие: желание снова открыто и в каталоге', row(WE) === 'open:true' && one(`select (expires_at > now() + interval '29 days')::text from public.requests where id = ${S.q(WE)}`) === 'true' && /Желание снова в каталоге — до \d+ [а-я]+$/.test(await toastText()), [row(WE), await toastText()]);
      check('страница сразу показывает обычное состояние с предложением продавца', r.state === 'wish_choose' && r.chip === 'Выбери предложение' && await page.evaluate(() => /^Предложения · \d+$/.test(document.querySelector('.overlay.show .g-room-bar h2')?.textContent.trim())), r); // UX-006: список сразу под рамкой, кнопки к нему нет;
      check('в каталоге гостя желание снова есть', one(`set role anon; select count(*) from public.requests where id = ${S.q(WE)}`).split('\n').pop() === '1');

      await open(WE2);
      await page.click(M + ' [data-state-action-v121^="bought:"]');
      await page.waitForSelector(M + ' [data-close-form-v117]', { timeout: 15000 }).catch(() => {});
      check('«Уже купил» открывает окно закрытия с причинами', await page.evaluate(() => !!document.querySelector('#overlay.show #modal [data-close-form-v117] input[name=reason]')));
      await page.check(M + ' input[name=reason][value=found_elsewhere]');
      await page.click(M + ' [data-close-pick-v117="where"][value="friends"]');
      await page.click(M + ' [data-close-send-v117]');
      await closed(); await S.settle(page, 1500);
      const c2 = closures(WE2);
      check('желание закрыто автором: итог «закрыто тобой», причина и ответ сохранены', row(WE2) === 'closed:true' && c2.length === 1 && c2[0].kind === 'self' && c2[0].reason === 'found_elsewhere' && c2[0].where === 'friends', [row(WE2), c2]);
      await open(WE2);
      const after = await top();
      check('после ответа страница показывает «Желание закрыто», вопроса больше нет', after.state === 'wish_closed' && !after.buttons.length, after);
      drain();
      check('ответившему продавцу пришло уведомление о закрытии', one(`select count(*) from public.notifications where recipient_id = ${S.q(B.id)} and request_id = ${S.q(WE2)} and title like 'Желание закрыто%'`) === '1');
      check('ошибок страницы нет (автор)', !st.pageErrors.length, st.pageErrors);
    }
    await st.ctx.close();

    console.log('п. 514. Сводка владельцу');
    {
      const so = await S.openBrowser(browser, { origin: ORIGIN, startAs: O });
      const o = await so.open('');
      await o.evaluate(() => { const host = document.createElement('div'); host.id = 'ownerAnalytics'; document.querySelector('main, body').append(host); return window.gimiCloseV117.addStats(); });
      await o.waitForSelector('[data-close-stats-v117] [data-close-found-stats-v164]', { state: 'attached', timeout: 20000 }).catch(() => {});
      const stats = await o.evaluate(() => { const b = document.querySelector('[data-close-stats-v117]'); const cell = l => [...b.querySelectorAll('tr')].find(r => r.querySelector('th')?.textContent.trim() === l)?.querySelector('td')?.textContent.trim() || ''; return b ? { line: b.querySelector('[data-close-found-stats-v164]')?.textContent || '', friends: cell('У знакомых'), see: cell('Можно посмотреть'), found: cell('Нашёл вне ГИММИ'), captions: [...b.querySelectorAll('caption')].map(c => c.textContent) } : null; });
      check('рядом с причинами закрытия — где нашли и что решило, и доля ответивших', !!stats && /«Нашёл вне ГИММИ»: \d+, из них ответили хотя бы на один вопрос — \d+ \(\d+%\)/.test(stats.line) && stats.captions.includes('Где нашли') && stats.captions.includes('Что решило') && stats.friends === '1', stats);
      check('при малом числе ответов сводка просит не спешить с выводами', /Ответов пока мало/.test(stats?.line || ''), stats?.line);
      check('ошибок страницы нет (владелец)', !so.pageErrors.length, so.pageErrors);
      await so.ctx.close();
    }
  } catch (error) {
    failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\nконец жизни желания: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
