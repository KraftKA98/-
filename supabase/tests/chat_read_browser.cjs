// Новый аудит, пп. 454, 461, 483.
// 1) п. 454: прочитал переписку по предложению — уведомление «Новое сообщение» и дело «ответить» гаснут, число у «Чатов»
//    считает и переписки по предложениям, строка с непрочитанным выделена и с числом; собеседнику «прочитано» не видно.
// 2) п. 461: вопрос продавца без ответа — рамка желания «Твой шаг · Ответь на вопрос» с вопросом, полем и кнопкой;
//    несколько вопросов — по одному с «ещё 1»; после ответа рамка возвращается; на карточке — «Ответь на вопрос».
// 3) п. 483: архив сделок строками по месяцам, поиск при вводе по вещи и продавцу, фильтр кнопками;
//    пропущенные звонки — такими же строками: «Перезвонить» начинает звонок, «Отметить все», смахивание.
// Только локальный стенд. Снимки: node supabase/tests/chat_read_browser.cjs [папка]
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path');
const SHOTS = process.argv[2] || '';
(async () => {
  const port = Number(process.env.STAND_PORT || 12303), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, admin = S.admin;
  const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const buyer = S.addUser('cr1b' + n), seller = S.addUser('cr1s' + n), other = S.addUser('cr1o' + n);
  admin(`update public.profiles set display_name = 'Мебельная мастерская' where id = ${q(seller.id)}; update public.profiles set display_name = 'Спортмагазин' where id = ${q(other.id)}`);
  const TEXT = 'Новый, гарантия год, самовывоз';
  const wish = (who, title, category = 'Диваны и кресла') => { calm(); return S.runAs(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(who.id)},${q(title)},'Нужен новый, с гарантией',${q(category)},'Екатеринбург',70000) returning id`); };
  const offer = (who, rid, price = 38000) => { calm(); return S.runAs(who, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(who.id)},${price},${q(TEXT)}) returning id`); };
  const say = (who, o, body) => { calm(); return S.runAs(who, `insert into public.messages (offer_id,sender_id,body) values (${q(o)},${q(who.id)},${q(body)}) returning id`); };
  const done = (b, s, title, price, monthsAgo, status = 'completed') => {
    const w = wish(b, title), o = offer(s, w, price);
    calm(); S.runAs(b, `select public.stand_select_offer(${q(o)}::uuid, ${price}, ${q(TEXT)})`);
    const d = admin(`select id from public.deals where request_id = ${q(w)}`);
    // Три полностью исторических месяца по Екатеринбургу, включая время отмены из flow/events.
    const from = `(date_trunc('month', now() at time zone 'Asia/Yekaterinburg') - interval '${monthsAgo + 1} months' + interval '12 hours') at time zone 'Asia/Yekaterinburg'`;
    const closed = `(${from}) + interval '2 days'`;
    admin(`set session_replication_role=replica; update public.deals set status = ${q(status)}, selected_at = ${from}, completed_at = ${status === 'completed' ? closed : 'null'} where id = ${q(d)}; update hochu_workspace_private.flow set stage = ${q(status)}, updated_at = ${closed} where deal_id = ${q(d)}; update hochu_workspace_private.events set created_at = ${closed} where deal_id = ${q(d)} and stage = 'cancelled'; update public.requests set status = 'closed' where id = ${q(w)}`);
    return d;
  };

  /* ---------- посев ---------- */
  // п. 454: переписка с двумя новыми сообщениями продавца
  const W1 = wish(buyer, 'Диван угловой серый'), O1 = offer(seller, W1);
  say(seller, O1, 'Здравствуйте, диван есть в наличии'); say(seller, O1, 'Привезу завтра после шести');
  // п. 461: два вопроса к желанию без предложений, один — скрытый — к другому
  const W2 = wish(buyer, 'Холодильник двухкамерный', 'Техника для кухни'), W3 = wish(buyer, 'Плита газовая', 'Техника для кухни');
  calm(); const Q1 = S.rpc(seller, 'hochu_question_ask_v249', { p_request_id: W2, p_body: 'Какая высота ниши под холодильник?' });
  calm(); S.rpc(other, 'hochu_question_ask_v249', { p_request_id: W2, p_body: 'Нужна ли доставка на этаж?' });
  calm(); const Q3 = S.rpc(seller, 'hochu_question_ask_v249', { p_request_id: W3, p_body: 'Напишите мне в мессенджер, обсудим' });
  admin(`set session_replication_role=replica; update hochu_questions_private.questions set is_hidden = true where id = ${q(Q3)}`);
  // п. 483: шесть закрытых сделок в трёх месяцах
  const A1 = done(buyer, seller, 'Комод белый с четырьмя ящиками и очень длинным названием, которое не помещается в строку', 12500, 0);
  done(buyer, seller, 'Кресло для чтения', 20000, 0); const A3 = done(buyer, other, 'Гантели разборные', 4300, 1); const A4 = done(buyer, other, 'Коврик для йоги', 1500, 1, 'cancelled');
  done(buyer, seller, 'Стол письменный', 15000, 2); const A6 = done(buyer, other, 'Велотренажёр', 31000, 2);
  // пропущенные звонки: 22 (сервер отдаёт по 20)
  for (let i = 0; i < 22; i++) admin(`insert into hochu_calls_private.calls (id, caller_id, callee_id, kind, context_id, state, caller_token, created_at, ended_at) values (gen_random_uuid(), ${q(seller.id)}, ${q(buyer.id)}, 'offer', ${q(O1)}, 'missed', gen_random_uuid(), clock_timestamp() - interval '${i + 1} hours', clock_timestamp() - interval '${i + 1} hours')`);

  const browser = await pw.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 1200))); if (!ok) failed++; };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['microphone'] };
  const ready = p => p.waitForFunction(() => !!window.gimmiTasks && typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  const settle = p => S.settle(p, 12000, 900);
  const shut = p => p.evaluate(() => { if (document.getElementById('overlay').classList.contains('show')) closeModal(); });
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const badges = p => p.evaluate(() => ({ nav: (el => (el.hidden ? '' : el.textContent.trim()))(document.getElementById('dmNavUnreadV237')), tab: document.getElementById('offerUnreadV164')?.textContent.trim() || '', tasks: (el => (el.hidden ? '' : el.textContent.trim()))(document.getElementById('tasksNavV164')) }));
  const unreadNotes = () => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(buyer.id)} and offer_id = ${q(O1)} and read_at is null and title like 'Новое сообщение%'`));
  const marks = who => admin(`select count(*) from gimmi_market.chat_reads where offer_id = ${q(O1)} and user_id = ${q(who.id)}`);
  const missed = () => Number(admin(`select count(*) from hochu_calls_private.calls c where c.callee_id = ${q(buyer.id)} and not exists (select 1 from hochu_calls_private.attention_reads_v53 r where r.call_id = c.id and r.user_id = ${q(buyer.id)})`));
  try {
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }), p = await st.open(); await ready(p); await settle(p);

    /* ---------- п. 454 ---------- */
    let b = await badges(p);
    check('п. 454: число у «Чатов» считает непрочитанное по предложениям — 2', b.nav === '2' && unreadNotes() >= 1, { b, notes: unreadNotes() });
    await p.evaluate(() => { navigate('inbox'); switchInboxV237('offers'); }); await settle(p);
    await p.waitForSelector('#chatList .inbox-row-v158', { timeout: 15000 }).catch(() => null); await shot(p, '454-inbox');
    let row = await p.evaluate(id => { const r = document.querySelector(`#chatList .inbox-row-v158[data-id="${id}"]`); return r ? { unread: r.classList.contains('is-unread'), n: r.querySelector('.attention-count-v97')?.textContent.trim() || '', inside: r.getBoundingClientRect().right <= innerWidth } : null; }, O1);
    b = await badges(p);
    check('то же число на вкладке «По предложениям»; строка переписки выделена и с числом', b.tab === '(2)' && row && row.unread && row.n === '2' && row.inside, { b, row });
    await p.evaluate(() => navigate('activity')); await settle(p);
    const task = () => p.evaluate(id => gimmiTasks.rows().filter(x => (x.source === 'msg' && x.id === id) || (x.notice?.offer_id === id && /^Новое сообщение/.test(x.notice.title))).length, O1);
    check('в «Моих делах» — одно дело «Новое сообщение» по этой переписке', await task() === 1, await p.evaluate(() => gimmiTasks.rows().map(x => x.source + ':' + (x.kind || x.label || ''))));
    const tasksBefore = Number((await badges(p)).tasks);
    /* уведомление прочитано в колокольчике, а переписка не открыта — дело остаётся: сервер помнит, что сообщения не дочитаны */
    await p.evaluate(async id => { await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('offer_id', id).eq('recipient_id', user.id); await loadNotifications(); await gimmiTasks.load(); }, O1); await settle(p);
    b = await badges(p);
    check('уведомление прочитано, переписка не открыта — дело и число остаются', await task() === 1 && b.nav === '2' && Number(b.tasks) === tasksBefore, b);
    /* открыл переписку и увидел последнее сообщение */
    await p.evaluate(id => openChat(id), O1);
    await p.waitForFunction(() => /Привезу завтра/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    for (let i = 0; i < 40 && marks(buyer) !== '1'; i++) await pause(250);
    await settle(p); await shot(p, '454-chat');
    b = await badges(p);
    check('открыл переписку и увидел последнее сообщение — сервер запомнил отметку, уведомления погашены', marks(buyer) === '1' && unreadNotes() === 0, { marks: marks(buyer), notes: unreadNotes() });
    check('число у «Чатов» погасло, дел стало на одно меньше', b.nav === '' && Number(b.tasks || 0) === tasksBefore - 1, b);
    // Audit: the compact send icon must survive a lost response and a rejected message.
    const composer = '#modal form.chat-composer', sendButton = composer + ' button[aria-label="Отправить сообщение"]';
    for (const width of [390, 1280]) {
      await p.setViewportSize({ width, height: 844 });
      for (const failure of ['network', 'reject']) {
        await p.route('**/rest/v1/rpc/hochu_comfort_v54', async route => {
          if (route.request().postDataJSON().p_action !== 'send') return route.fallback();
          if (failure === 'network') return route.abort('failed');
          return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ message: 'Сообщение отклонено' }) });
        });
        await p.fill(composer + ' [name=body]', 'Проверка отправки ' + width + failure);
        await p.locator(sendButton).click();
        await p.waitForSelector(composer + (failure === 'network' ? ' [data-chat-retry-v137]' : ' [data-submit-feedback-v52]'), { timeout: 15000 });
        const icon = () => p.locator(sendButton).evaluate(b => (!!b.querySelector('svg') && !b.innerText.trim()) || /^[➤→]$/.test(b.innerText.trim()));
        check(width + ': стрелка после ' + failure, await icon());
        await p.unroute('**/rest/v1/rpc/hochu_comfort_v54');
        if (failure === 'network') {
          await p.locator(sendButton).click();
          await p.waitForFunction(sel => !document.querySelector(sel + ' [name=body]')?.value && !document.querySelector(sel)?.hasAttribute('aria-busy'), composer, { timeout: 15000 });
          check(width + ': стрелка после успешного повтора', await icon());
        }
      }
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await shut(p); await p.evaluate(() => navigate('activity')); await settle(p);
    check('дело «ответить» исчезло', await task() === 0);
    await p.evaluate(() => { navigate('inbox'); switchInboxV237('offers'); }); await settle(p);
    row = await p.evaluate(id => { const r = document.querySelector(`#chatList .inbox-row-v158[data-id="${id}"]`); return r ? { unread: r.classList.contains('is-unread'), n: !!r.querySelector('.attention-count-v97') } : null; }, O1);
    check('строка переписки больше не выделена; на вкладке числа нет', row && !row.unread && !row.n && (await badges(p)).tab === '', row);
    /* новое сообщение при открытой переписке гаснет сразу, при закрытой — снова дело */
    say(seller, O1, 'Этаж какой?');
    await p.evaluate(async () => { attentionCacheV138 = null; await gimmiTasks.load(true); }); await settle(p);
    b = await badges(p);
    check('новое сообщение при закрытой переписке — снова число у «Чатов» и дело', b.nav === '1' && await p.evaluate(() => gimmiTasks.rows().some(x => x.source === 'msg' || /^Новое сообщение/.test(x.label || ''))), b);
    check('страница без ошибок', !st.pageErrors.length, st.pageErrors);

    /* собеседнику «прочитано» не показывается */
    const ss = await S.openBrowser(browser, { origin, startAs: seller, context: phone }), sp = await ss.open(); await ready(sp); await settle(sp);
    await sp.evaluate(id => openChat(id), O1);
    await sp.waitForFunction(() => /Привезу завтра/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => null); await settle(sp);
    const sellerChat = await sp.evaluate(() => document.getElementById('modal').innerText);
    check('продавец в переписке не видит «Прочитано»', /Привезу завтра/.test(sellerChat) && !/Прочитано|Просмотрено/i.test(sellerChat), sellerChat.slice(0, 400));
    await ss.ctx.close();

    /* ---------- п. 461 ---------- */
    await p.evaluate(() => { navigate('activity'); setActivityV34('requests'); }); await settle(p); await shot(p, '461-cards');
    const chip = id => p.evaluate(id => document.querySelector(`#activityContent [data-action="wish-row"][data-id="${id}"] small`)?.textContent.trim() || '', id);
    check('п. 461: в строке «Моих дел» — «Ответь на вопрос» вместо «Ждём предложений»', await chip(W2) === 'Ответь на вопрос', await chip(W2));
    check('желание со скрытым вопросом — «Ждём предложений»', await chip(W3) === 'Ждём предложений', await chip(W3));
    await p.evaluate(id => showRequest(id), W2); await p.waitForSelector('#overlay.show aside.next-step-v58 form.state-ask-v164', { timeout: 15000 }).catch(() => null); await settle(p); await shot(p, '461-frame');
    const frame = () => p.evaluate(() => { const a = document.querySelector('#overlay.show aside.next-step-v58'); return a ? { chip: a.querySelector('.state-chip-v121')?.textContent.trim(), who: a.querySelector('.state-who-v121')?.textContent.trim() || '', q: a.querySelector('.state-ask-v164 > p')?.innerText.trim() || '', field: !!a.querySelector('.state-ask-v164 textarea'), button: a.querySelector('.state-ask-v164 button')?.textContent.trim() || '', top: Math.round(a.getBoundingClientRect().top), wide: a.scrollWidth <= a.clientWidth + 1 } : null; });
    let f = await frame();
    check('рамка желания: «Твой шаг · Ответь на вопрос», вопрос, поле и кнопка; «ещё 1»', f && f.chip === 'Ответь на вопрос' && f.who === 'Твой шаг' && /^Вопрос продавца · ещё 1: Какая высота ниши под холодильник\?$/.test(f.q) && f.field && f.button === 'Ответить' && f.wide, f);
    await p.locator('#overlay.show .state-ask-v164 textarea').fill('Высота ниши 190 см');
    await p.locator('#overlay.show .state-ask-v164 button[type=submit]').click();
    for (let i = 0; i < 40 && admin(`select coalesce(answer, '') from hochu_questions_private.questions where id = ${q(Q1)}`) === ''; i++) await pause(250);
    await p.waitForFunction(() => /Нужна ли доставка/.test(document.querySelector('#overlay.show .state-ask-v164 > p')?.innerText || ''), null, { timeout: 15000 }).catch(() => null); await settle(p);
    f = await frame();
    check('ответ сохранён; в рамке — следующий вопрос, уже без «ещё»', admin(`select answer from hochu_questions_private.questions where id = ${q(Q1)}`) === 'Высота ниши 190 см' && f && /^Вопрос продавца: Нужна ли доставка на этаж\?$/.test(f.q), f);
    check('ответ появился и в списке вопросов под желанием', await p.evaluate(() => /Высота ниши 190 см/.test(document.querySelector('#overlay.show [data-request-questions]')?.innerText || '')));
    await p.locator('#overlay.show .state-ask-v164 textarea').fill('Да, на третий этаж, лифт есть');
    await p.locator('#overlay.show .state-ask-v164 button[type=submit]').click();
    await p.waitForFunction(() => !document.querySelector('#overlay.show .state-ask-v164'), null, { timeout: 15000 }).catch(() => null); await settle(p); await shot(p, '461-after');
    f = await frame();
    check('после ответа на все вопросы рамка возвращается к «Ждём предложений»', f && f.chip === 'Ждём предложений' && !f.field, f);
    await shut(p); await p.evaluate(id => showRequest(id), W3); await settle(p);
    f = await frame();
    check('скрытый вопрос «твоим шагом» не становится', f && f.chip === 'Ждём предложений' && !f.field, f);
    await shut(p);

    /* ---------- п. 483: архив ---------- */
    for (const width of [390, 320]) {
      await p.setViewportSize({ width, height: width === 390 ? 844 : 640 });
      await p.evaluate(() => { navigate('activity'); return openDealArchive('buyer', 0); }); await p.waitForSelector('#overlay.show .deal-row-v164', { timeout: 15000 }).catch(() => null); await settle(p); await shot(p, '483-archive-' + width);
      const a = await p.evaluate(() => {
        const rows = [...document.querySelectorAll('#overlay.show #archiveListV164 .deal-row-v164')], box = document.getElementById('modal').getBoundingClientRect(), search = document.getElementById('archiveSearchV164').getBoundingClientRect();
        return { n: rows.length, seen: rows.filter(r => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }).length, months: [...document.querySelectorAll('#archiveListV164 .deal-month-v164')].map(h => h.textContent), first: rows.find(r => /^Комод/.test(r.innerText))?.innerText.replace(/\s*\n\s*/g, ' | '), heights: rows.map(r => Math.round(r.getBoundingClientRect().height)), search: Math.round(search.width), modal: Math.round(box.width), scroll: document.documentElement.scrollWidth <= innerWidth + 1 && document.getElementById('modal').scrollWidth <= document.getElementById('modal').clientWidth + 1, chips: [...document.querySelectorAll('.archive-filter-v164 .chip')].map(c => c.textContent + (c.getAttribute('aria-pressed') === 'true' ? '*' : '')) };
      });
      check(`п. 483 (${width} px): на экране не меньше четырёх сделок, строки по месяцам`, a.n === 6 && a.seen >= 4 && a.months.length === 3 && a.heights.every(h => h <= 84), a);
      check(`(${width} px) строка: название, «продавец, состояние», цена и дата; длинное название в одну строку`, /^Комод белый.* \| Мебельная мастерская, завершена \| 12\s500\s₽ \| \d+ \S+$/.test(a.first), a.first);
      check(`(${width} px) поиск во всю ширину, фильтр — ряд кнопок, без горизонтальной прокрутки`, a.search >= a.modal - 48 && a.chips.join() === 'Закрытые*,Завершённые,Отменённые,В работе,Все' && a.scroll, a);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    const list = () => p.evaluate(() => [...document.querySelectorAll('#overlay.show #archiveListV164 .deal-row-v164 .deal-text-v164 > b')].map(x => x.textContent));
    await p.locator('#archiveSearchV164').pressSequentially('спортмаг', { delay: 40 });
    await p.waitForFunction(() => document.querySelectorAll('#archiveListV164 .deal-row-v164').length === 3, null, { timeout: 10000 }).catch(() => null);
    check('поиск ищет при вводе по продавцу; поле не теряет курсор', (await list()).sort().join() === 'Велотренажёр,Гантели разборные,Коврик для йоги' && await p.evaluate(() => document.activeElement?.id === 'archiveSearchV164' && document.getElementById('archiveSearchV164').value === 'спортмаг'), await list());
    await p.locator('#archiveSearchV164').fill(''); await p.locator('#archiveSearchV164').pressSequentially('кресло', { delay: 40 });
    await p.waitForFunction(() => document.querySelectorAll('#archiveListV164 .deal-row-v164').length === 1, null, { timeout: 10000 }).catch(() => null);
    check('поиск по вещи', (await list()).join() === 'Кресло для чтения', await list());
    // The previous search also had one row. Wait for the new matching result, not its unchanged count.
    // First hold a genuine search response, then choose a new filter while that older lookup is still pending.
    await p.evaluate(() => {
      const base = growthRpc;
      window.__archiveRaceRestore = () => { growthRpc = base; };
      growthRpc = async (action, data) => {
        const result = await base(action, data);
        if (action === 'archive' && data.search === 'спортмаг') await new Promise(resolve => { window.__archiveRaceRelease = resolve; });
        return result;
      };
    });
    await p.locator('#archiveSearchV164').fill('спортмаг');
    await p.waitForFunction(() => typeof window.__archiveRaceRelease === 'function', null, { timeout: 15000 });
    await p.locator('#archiveSearchV164').fill(''); await p.locator('.archive-filter-v164 .chip', { hasText: 'Отменённые' }).click();
    await p.locator('#archiveListV164 .deal-row-v164', { hasText: 'Коврик для йоги' }).waitFor({ timeout: 15000 });
    check('фильтр «Отменённые» — одна сделка, кнопка отмечена', (await list()).join() === 'Коврик для йоги' && await p.evaluate(() => document.querySelector('.archive-filter-v164 [aria-pressed=true]').textContent === 'Отменённые' && /отменена/.test(document.querySelector('#archiveListV164 .deal-row-v164')?.innerText || '')), await p.evaluate(() => document.getElementById('archiveListV164').innerText + ' / ' + JSON.stringify(growthArchive)));
    // Release the older search after the current filter is visible, and wait for its price snapshot response.
    const oldSnapshot = p.waitForResponse(r => {
      const u = new URL(r.url());
      const ids = u.searchParams.get('id') || '';
      return u.pathname.endsWith('/rest/v1/deals') && [A3,A4,A6].every(id => ids.includes(id));
    }, { timeout: 15000 });
    await p.evaluate(() => { window.__archiveRaceRestore(); window.__archiveRaceRelease(); });
    await oldSnapshot; await settle(p);
    check('опоздавший поиск не затирает выбранный фильтр', (await list()).join() === 'Коврик для йоги' && await p.evaluate(() => document.querySelector('.archive-filter-v164 [aria-pressed=true]').textContent === 'Отменённые'), await list());
    await p.locator('.archive-filter-v164 .chip', { hasText: 'Закрытые' }).click();
    await p.waitForFunction(() => document.querySelectorAll('#archiveListV164 .deal-row-v164').length === 6, null, { timeout: 10000 }).catch(() => null);
    await p.locator(`#archiveListV164 .deal-row-v164[data-id="${A1}"]`).click();
    await p.waitForSelector('#overlay.show #dealFlowPanel', { timeout: 15000 }).catch(() => null); await settle(p);
    check('нажатие на строку открывает сделку', await p.evaluate(() => !!document.querySelector('#overlay.show #dealFlowPanel') && /Комод белый/.test(document.getElementById('modal').innerText)), await p.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
    await shut(p);

    /* ---------- п. 483: пропущенные звонки ---------- */
    await p.evaluate(() => openAttentionCallsV53()); await p.waitForSelector('#attentionCallsV53 .deal-row-v164', { timeout: 15000 }).catch(() => null); await settle(p); await shot(p, '483-calls');
    const c = await p.evaluate(() => { const rows = [...document.querySelectorAll('#attentionCallsV53 [data-call]')]; return { n: rows.length, first: rows[0]?.innerText.replace(/\s*\n\s*/g, ' | '), back: rows.every(r => r.querySelector('[data-action="call-back"]')?.textContent === 'Перезвонить'), h: rows.map(r => Math.round(r.getBoundingClientRect().height)), all: !!document.querySelector('#attentionCallsV53 [data-action="calls-seen-all"]'), scroll: document.getElementById('modal').scrollWidth <= document.getElementById('modal').clientWidth + 1 }; });
    check('пропущенные звонки — такими же строками с «Перезвонить» и «Отметить все»', c.n === 20 && /^Мебельная мастерская \| .+ \| Перезвонить$/.test(c.first) && c.back && c.all && c.h.every(h => h <= 72) && c.scroll, c);
    /* смахнуть строку — звонок просмотрен */
    const before = missed();
    const box = await p.locator('#attentionCallsV53 [data-call]').first().boundingBox();
    await p.evaluate(([x, y]) => { const row = document.querySelector('#attentionCallsV53 [data-call]'), ev = (type, dx) => row.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x + dx, clientY: y, pointerType: 'touch' })); ev('pointerdown', 0); ev('pointerup', -140); }, [box.x + box.width / 2, box.y + box.height / 2]);
    for (let i = 0; i < 40 && missed() === before; i++) await pause(250);
    await settle(p);
    check('смахнул строку — звонок отмечен просмотренным, строка ушла', missed() === before - 1 && await p.evaluate(() => document.querySelectorAll('#attentionCallsV53 [data-call]').length) === 19, { before, now: missed() });
    /* «Перезвонить» начинает звонок */
    const outgoing = () => admin(`select count(*) from hochu_calls_private.calls where caller_id = ${q(buyer.id)} and callee_id = ${q(seller.id)} and kind = 'offer' and context_id = ${q(O1)}`);
    calm(); await p.evaluate(() => localStorage.setItem('gimmi-call-note-v157', '1'));
    await p.locator('#attentionCallsV53 [data-action="call-back"]').first().click();
    for (let i = 0; i < 60 && outgoing() === '0'; i++) await pause(250);
    await settle(p); await shot(p, '483-call-back');
    /* на стенде нет сервера соединений: звонок считается начатым, если модуль звонков дошёл до подготовки соединения */
    check('«Перезвонить» начинает звонок по этой переписке', (outgoing() === '1' && await p.evaluate(() => !!document.querySelector('#callPanelV38'))) || await p.evaluate(() => /подготовить соединение/.test(document.getElementById('toast')?.innerText || '')), { outgoing: outgoing(), panel: await p.evaluate(() => (document.querySelector('#callPanelV38')?.innerText || '') + ' / ' + (document.getElementById('toast')?.innerText || '') + ' / ' + (document.querySelector('#overlay.show #modal')?.innerText || '').slice(0, 200)), errors: st.pageErrors });
    await p.evaluate(() => document.querySelector('#callPanelV38 [data-action="call-end"], #callPanelV38 [data-action="call-cancel"]')?.click()); await settle(p);
    if (!(await p.evaluate(() => !!document.querySelector('#overlay.show #attentionCallsV53 [data-call]')))) { await shut(p); await p.evaluate(() => openAttentionCallsV53()); await p.waitForSelector('#attentionCallsV53 .deal-row-v164', { timeout: 15000 }).catch(() => null); await settle(p); }
    await p.locator('#attentionCallsV53 [data-action="calls-seen-all"]').click();
    for (let i = 0; i < 120 && missed() > 0; i++) await pause(250);
    await p.waitForFunction(() => /Пропущенных звонков нет/.test(document.getElementById('attentionCallsV53')?.innerText || ''), null, { timeout: 15000 }).catch(() => null); await settle(p);
    check('«Отметить все» снимает все непросмотренные (и те, что не поместились на страницу)', missed() === 0 && await p.evaluate(() => /Пропущенных звонков нет/.test(document.getElementById('attentionCallsV53').innerText)), missed());
    await shut(p);
    /* п. 899: closed deal notifications remain in the history, but the old request and unread badge disappear. */
    const oldNotice = admin(`insert into public.notifications(recipient_id,offer_id,request_id,title,body) select ${q(buyer.id)},d.offer_id,d.request_id,'Заказ отправлен','Когда получишь заказ — подтверди получение в сделке.' from public.deals d where d.id=${q(A1)} returning id`);
    const finalNotice = admin(`insert into public.notifications(recipient_id,offer_id,request_id,title,body) select ${q(buyer.id)},d.offer_id,d.request_id,'Сделка завершена','Сделка закрыта.' from public.deals d where d.id=${q(A1)} returning id`);
    await p.evaluate(async () => { await refreshAll(); await openNotificationsV36(); });
    await p.waitForSelector(`#notificationsList .notice-row-v164[data-notice="${oldNotice}"]`, { state: 'attached', timeout: 15000 });
    for (let i = 0; i < 40 && admin(`select read_at is null from public.notifications where id=${q(oldNotice)}`) === 't'; i++) await pause(250);
    const oldRow = p.locator(`#notificationsList .notice-row-v164[data-notice="${oldNotice}"]`);
    check('закрытая сделка: старое действие прочитано и заменено состоянием, событие остаётся', await oldRow.locator('.notice-body-v164').textContent() === 'Сделка завершена'
      && await oldRow.locator('xpath=..').evaluate(e => e.classList.contains('read'))
      && admin(`select (read_at is not null)::text from public.notifications where id=${q(oldNotice)}`) === 'true'
      && admin(`select (read_at is null)::text from public.notifications where id=${q(finalNotice)}`) === 'true');
    await shut(p);
    check('страница без ошибок и горизонтальной прокрутки', !st.pageErrors.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), st.pageErrors);
    await st.ctx.close();

    /* снимки: компьютер и тёмная тема */
    if (SHOTS) for (const [name, context] of [['wide', { viewport: { width: 1280, height: 900 } }], ['dark', { ...phone, colorScheme: 'dark' }]]) {
      st = await S.openBrowser(browser, { origin, startAs: buyer, context }); p = await st.open(); await ready(p); await settle(p);
      await p.evaluate(() => { navigate('activity'); return openDealArchive('buyer', 0); }); await p.waitForSelector('#overlay.show .deal-row-v164', { timeout: 15000 }).catch(() => null); await settle(p);
      await p.screenshot({ path: path.join(SHOTS, '483-archive-' + name + '.png') });
      await st.ctx.close();
    }
  } catch (error) { console.log('FAIL сценарий прерван: ' + error.stack); failed++; }
  await browser.close(); server.close();
  console.log(failed ? 'chat_read_browser: не пройдено ' + failed : 'chat_read_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
