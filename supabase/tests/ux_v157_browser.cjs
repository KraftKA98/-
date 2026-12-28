// ГИММИ 157.7 (CL2-UX-03, UX-10, UX-13): итог после отправки предложения, «Чаты», ссылка к содержимому, склонение.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8958), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const u = S.addUser('ux157'), b = S.addUser('uxb157');
  const rid = S.admin(`set session_replication_role=replica;insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ('${b.id}','Кофемашина для дома','Нужна рожковая','Бытовая техника','Екатеринбург',30000,now()+interval '30 days','open') returning id;set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  // UX-11: своё желание с двумя предложениями, продавец выбран.
  const s1 = S.addUser('uxs1157'), s2 = S.addUser('uxs2157');
  const ids = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ('${u.id}','Велосипед для города','Взрослый','Спорт и отдых','Екатеринбург',40000,now()+interval '30 days','open') returning id),
    o1 as (insert into public.offers (request_id,seller_id,price,description) select id,'${s1.id}',38000,'Городской, новый' from r returning id, request_id),
    o2 as (insert into public.offers (request_id,seller_id,price,description) select id,'${s2.id}',36000,'Складной' from r returning id),
    d as (insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,'${u.id}','${s1.id}','selected',now() from o1 returning id)
    select (select id from r)||' '||(select id from o1)||' '||(select id from o2);set session_replication_role=origin`).trim().split('\n').find(x => / /.test(x) && /^[0-9a-f-]{36} /.test(x)).split(' ');
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: u, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    // UX-10: первая клавиша Tab — ссылка «Перейти к содержимому», видимая при фокусе; ведёт в <main>.
    await p.keyboard.press('Tab');
    await p.waitForFunction(() => document.activeElement?.className === 'skip-v157' && document.activeElement.getBoundingClientRect().top >= 0, null, { timeout: 3000 }).catch(() => null);
    const skip = await p.evaluate(() => { const a = document.activeElement; return { cls: a?.className, top: a?.getBoundingClientRect().top, main: !!document.querySelector('main#main .page') }; });
    check('Tab: ссылка «Перейти к содержимому» видна', skip.cls === 'skip-v157' && skip.top >= 0, skip);
    check('разделы внутри <main id="main">', skip.main, skip);
    // UX-13: склонение счётчиков.
    check('склонение: 1 событие, 3 события, 11 событий, 21 событие', await p.evaluate(() => [1, 3, 11, 21].map(n => gimmiCore.plural(n, 'событие', 'события', 'событий')).join('|') === '1 событие|3 события|11 событий|21 событие'));
    // UX-03: раздел называется «Чаты», после отправки предложения — карточка-итог.
    await p.evaluate(() => navigate('inbox'));
    check('заголовок раздела — «Чаты»', (await p.textContent('#inbox h2')).trim() === 'Чаты');
    await p.evaluate(id => gimmiCore.hooks.run('offer:sent', { requestId: id, offerId: '00000000-0000-4000-8000-000000000001', price: 28500 }), rid);
    await p.waitForSelector('#inbox .offer-sent-v157', { timeout: 8000 }).catch(() => null); // п. 501: карточка — файлом по требованию
    const card = await p.evaluate(() => { const c = document.querySelector('#inbox .offer-sent-v157'); return c && { text: c.innerText, role: c.getAttribute('role'), btns: [...c.querySelectorAll('[data-action]')].map(x => x.dataset.action) }; });
    check('итог: «Предложение отправлено покупателю» и срок ответа', !!card && /Предложение отправлено покупателю/.test(card.text) && /в течение дня/.test(card.text), card);
    check('итог: мини-карточка с названием и ценой', !!card && /Кофемашина для дома/.test(card.text) && /28\s?500/.test(card.text), card);
    check('итог: «Открыть переписку» и «Найти ещё покупателей»', !!card && card.btns.includes('offer-sent-chat') && card.btns.includes('offer-sent-more') && card.role === 'status', card);
    await p.click('#inbox .offer-sent-v157 [data-action="offer-sent-more"]');
    await p.waitForFunction(() => mode === 'catalog', null, { timeout: 5000 }).catch(() => null);
    check('«Найти ещё покупателей» ведёт в каталог той же категории', await p.evaluate(() => mode === 'catalog' && catalogFilterV2321.category === 'Бытовая техника'));
    await p.evaluate(() => navigate('inbox'));
    check('после перехода карточка-итог не висит', !(await p.$('#inbox .offer-sent-v157')));
    check('п. 754: личных чатов нет — раздел открыт на «По предложениям»', await p.waitForFunction(() => document.getElementById('offerTabV237').classList.contains('active') && document.querySelectorAll('#chatList .inbox-list-v158 > *').length === 2, null, { timeout: 8000 }).then(() => true, () => false), await p.evaluate(() => document.getElementById('inbox').innerText.slice(0, 300)));
    await p.click('#dmTabV237');
    check('п. 754: в пустой вкладке — кнопка к перепискам по предложениям', await p.waitForFunction(() => /Личных переписок пока нет/.test(document.getElementById('inbox').innerText) && /Открыть переписки по предложениям: 2/.test(document.querySelector('#inbox [data-action="inbox-mode"]')?.innerText || ''), null, { timeout: 8000 }).then(() => true, () => false));
    // UX-12: кнопки повтора на странице сделки обрабатываются даже до открытия «Моих покупок».
    check('действия повтора зарегистрированы заранее', await p.evaluate(() => !window.demandPageV151 && typeof gimmiCore.actions === 'object'));
    await p.evaluate(id => { deals.push({ id: '00000000-0000-4000-8000-0000000000d1', request_id: id, status: 'completed' }); const b = document.createElement('button'); b.dataset.action = 'deal-repeat-v157'; b.dataset.deal = '00000000-0000-4000-8000-0000000000d1'; b.id = 'dealRepeatProbeV157'; document.body.append(b); }, rid);
    await p.click('#dealRepeatProbeV157');
    const filled = await p.waitForFunction(() => document.querySelector('#modal form[data-on-submit*="createRequest"]')?.elements.title?.value === 'Кофемашина для дома', null, { timeout: 8000 }).then(() => true, () => false);
    check('«Повторить желание» со страницы сделки открывает заполненную форму', filled, st.errors.slice(-3));
    await p.evaluate(() => { closeModal(); return refreshAll(); });
    await p.evaluate(id => showRequest(id), ids[0]);
    const chosen = await p.waitForFunction(() => document.querySelector('#requestOffers .chosen-top-v157'), null, { timeout: 8000 }).then(() => true, () => false);
    const view = await p.evaluate(([o1, o2]) => { const vis = el => !!el && el.getClientRects().length > 0; const top = document.querySelector('#requestOffers .chosen-top-v157');
      return { top: top?.innerText, chosen: vis(document.querySelector(`#requestOffers .detailed-offer[data-offer-id="${o1}"]`)), other: vis(document.querySelector(`#requestOffers .detailed-offer[data-offer-id="${o2}"]`)) }; }, [ids[1], ids[2]]);
    check('после выбора: сверху «Открыть сделку» и «Написать»', chosen && /Открыть сделку/.test(view.top) && /Написать/.test(view.top) && /38\s?000/.test(view.top), view);
    check('после выбора: выбранное видно, другое свёрнуто в «Другие предложения (1)»', view.chosen && !view.other && /Другие предложения \(1\)/.test(view.top), view);
    await p.click('#requestOffers [data-action="chosen-more"]');
    check('«Другие предложения» раскрывает остальные', await p.evaluate(o2 => document.querySelector(`#requestOffers .detailed-offer[data-offer-id="${o2}"]`)?.getClientRects().length > 0, ids[2]));
    // UX-06: уведомления — список сверху, служебное внизу одной строкой, относительное время, склонение.
    S.admin(`insert into public.notifications (recipient_id,title,body,created_at) values ('${u.id}','Новое сообщение','Тебе написал продавец',now()-interval '5 minutes'),('${u.id}','Новое предложение по вашему желанию','Сравните цену',now()-interval '1 day')`);
    await p.evaluate(() => { closeModal(); openNotificationsV36(); });
    await p.waitForFunction(() => document.querySelector('#noticePanelV36 > .notice-service-v157, #modal .notice-settings-v158 .notice-extra-v164'), null, { timeout: 8000 }).catch(() => null);
    const nt = await p.evaluate(() => { const panel = document.getElementById('noticePanelV36'), kids = [...panel.children]; const list = panel.querySelector('#notificationsList');
      const last = document.querySelector('#modal .notice-settings-v158, .notice-service-v157'); return { order: kids.map(k => k.id || k.className.split(' ')[0]), below: !!last && !!(list.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING) && !last.open && /Отметить всё прочитанным/.test(last.textContent), dots: list?.querySelectorAll('.notif:not(.read)').length, turn: list?.querySelectorAll('.notif.is-turn').length, text: list?.innerText || '' }; });
    check('уведомления: список выше служебного блока', nt.order.indexOf('notificationsList') > -1 && nt.order.indexOf('notificationsList') <= 1 && nt.below, nt);
    check('уведомления: время «N мин назад» и «вчера, ЧЧ:ММ», без секунд', /\d+ мин назад/.test(nt.text) && /вчера, \d{2}:\d{2}/.test(nt.text) && !/\d{2}:\d{2}:\d{2}/.test(nt.text), nt.text.slice(0, 300));
    check('уведомления: новое отмечено точкой, ждёт ответа — янтарной; тексты на «ты»', nt.dots >= 2 && nt.turn >= 1 && /по твоему желанию/.test(nt.text) && !/вашему/.test(nt.text), nt.text.slice(0, 300));
    check('без ошибок на странице', st.pageErrors.length === 0, st.pageErrors.slice(-3));
  } finally { await browser.close(); server.close(); }
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
