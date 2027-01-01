// ГИММИ 157.11 (CL2-UX-05, UX-07, DES-06, DES-07, DES-10, DES-11, DES-14): «Желания · Группы · Карта» в каталоге,
// кабинет продавца в «Моих делах», чипы приоритета и «Спросить всех» в сравнении, «Что будет дальше» при выборе,
// мини-карточка и быстрые фразы в переписке, страница человека, таблица пользователей, счётчик на значке вкладки.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8963), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, u = S.addUser('b11b' + n), s1 = S.addUser('b11s' + n), s2 = S.addUser('b11t' + n), owner = S.addUser('b11o' + n);
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  S.admin(`update public.profiles set display_name='Техно Лавка ${n}' where id=${q(s1.id)}`);
  S.admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  // Желание покупателя с двумя предложениями и ещё три желания, на которые продавец 1 ответил через 30 минут.
  const ids = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(u.id)},'Наушники б11-${n}','Беспроводные','Электроника','Екатеринбург',10000,now()+interval '30 days','open') returning id),
    o1 as (insert into public.offers (request_id,seller_id,price,description,created_at) select id,${q(s1.id)},9000,E'Условия предложения:\nПолучение товара: Самовывоз\n\nНовые, с чеком',now()-interval '2 hours' from r returning id),
    o2 as (insert into public.offers (request_id,seller_id,price,description,created_at) select id,${q(s2.id)},8500,E'Условия предложения:\nПолучение товара: Самовывоз\n\nНовые',now()-interval '1 hour' from r returning id)
    select (select id from r)||' '||(select id from o1)||' '||(select id from o2);
    with w as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
      select ${q(s2.id)},'Товар б11 '||g,'Описание','Электроника','Екатеринбург',5000,now()+interval '30 days','open',now()-interval '3 days' from generate_series(1,3) g returning id, created_at)
    insert into public.offers (request_id,seller_id,price,description,created_at) select id,${q(s1.id)},4500,'Есть в наличии',created_at+interval '30 minutes' from w;
    set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36} /.test(x)).split(' ');
  const [rid, o1, o2] = ids;
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  try {
    let st = await S.openBrowser(browser, { origin, startAs: u, context: ctx });
    let p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());

    /* ---------- 163 (было UX-05): одна панель «Желания · Совместная покупка · Идём вместе», вид ленты — кнопками ---------- */
    await p.click('.bottom [data-page="catalog"]');
    await p.waitForSelector('#catalogKindsV60 [data-section="joint"]', { timeout: 15000 });
    await p.waitForSelector('#catalogViewV163 [data-look="list"]', { timeout: 15000 });
    await p.click('#catalogViewV163 [data-look="list"]');
    const cat = await p.evaluate(() => {
      const bs = [...document.querySelectorAll('#catalogKindsV60 button')].filter(b => b.offsetParent);
      const card = [...document.querySelectorAll('#catalog .wcard-v152, #catalog .request-card, #catalog article')].find(x => x.offsetParent);
      return { names: bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()), bars: document.querySelectorAll('#catalog [role="group"].catalog-kinds-v60').length, old: ['catalogTabsV152', 'catalogRowV157', 'catalogGroupsV157'].filter(id => document.getElementById(id)), joint: document.getElementById('catalogJointV163').hidden, card: card ? Math.round(card.getBoundingClientRect().top) : null };
    });
    check('каталог: одна панель «Желания · Совместная покупка · Идём вместе», прежних рядов нет', cat.names.join('|') === 'Желания|Совместная покупка|Идём вместе' && cat.bars === 1 && !cat.old.length && cat.joint, cat);
    console.log('     первая карточка ленты: ' + cat.card + ' px от верха');
    await p.click('#catalogKindsV60 [data-section="joint"]');
    await p.waitForFunction(() => catalogKindV60 === 'crowd' && !document.getElementById('catalogJointV163').hidden, null, { timeout: 5000 }).catch(() => null);
    const grp = await p.evaluate(() => ({ names: [...document.querySelectorAll('#catalogJointV163 button')].filter(b => b.offsetParent).map(b => b.innerText.trim()), pressed: document.querySelector('#catalogKindsV60 [data-section="joint"]').getAttribute('aria-pressed'), buy: document.querySelector('#catalogJointV163 [data-state="open"]').getAttribute('aria-pressed') }));
    check('«Совместная покупка»: одна строка «Набирают · Завершённые · Мои · Вместе дешевле», открыты те, что набирают', grp.names.filter(Boolean).join('|').startsWith('Набирают|Завершённые|') && grp.names.filter(Boolean).at(-1) === 'Вместе дешевле' && grp.pressed === 'true' && grp.buy === 'true', grp);
    await p.click('#catalogKindsV60 [data-section="wishes"]');
    await p.waitForFunction(() => catalogKindV60 === 'wishes' && document.getElementById('catalogJointV163').hidden, null, { timeout: 5000 }).catch(() => null);
    check('из совместной покупки «Желания» возвращают ленту желаний', await p.evaluate(() => catalogKindV60 === 'wishes' && document.getElementById('catalogJointV163').hidden && document.querySelector('#catalogKindsV60 [data-section="wishes"]').getAttribute('aria-pressed') === 'true' && document.querySelector('#catalogViewV163 [data-look="list"]').getAttribute('aria-pressed') === 'true'), await p.evaluate(() => ({ kind: catalogKindV60, hidden: document.getElementById('catalogJointV163').hidden })));
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('каталог без горизонтальной прокрутки', scroll <= 1, scroll);

    /* ---------- DES-06: чипы приоритета, «Спросить всех», «Что будет дальше» ---------- */
    await p.evaluate(([r, a, b]) => { comparisonRequestId = r; comparisonOfferIds = new Set([a, b]); return openDetailedOfferComparison(); }, [rid, o1, o2]);
    await p.waitForSelector('.overlay.show .cmp-prio-v157', { timeout: 10000 }).catch(() => null);
    check('сравнение: чипы «Цена · Скорость · Надёжность · Гарантия», выбрана цена', await p.evaluate(() => [...document.querySelectorAll('.cmp-prio-v157 .chip')].map(b => b.innerText + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|')) === 'Цена*|Скорость|Надёжность|Гарантия');
    await p.click('.cmp-prio-v157 [data-key="warranty"]');
    await p.waitForFunction(() => document.querySelector('.cmp-prio-v157 [data-key="warranty"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(() => null);
    const v = await p.evaluate(() => document.querySelector('.comparison-verdict-v157')?.innerText.replace(/\s+/g, ' ') || '');
    check('приоритет «Гарантия»: вывод про гарантию, «Дешевле всего» остаётся при известных итогах', /Срок гарантии не указал никто/.test(v) && /Дешевле всего.*8\s500/.test(v), v);
    // #897: известная минимальная цена не объявляется победителем при неизвестном итоге конкурента.
    const unknownVerdict = await p.evaluate(([r, a, b]) => {
      const selected = offers.filter(o => [a,b].includes(o.id)).map(o => o.id === a ? {...o, description: 'Новые, с чеком'} : o);
      const host = document.createElement('div');
      host.innerHTML = comparisonVerdictV157(requests.find(x => x.id === r), selected);
      return {text: host.textContent.replace(/\s+/g,' '), totals: selected.map(o => offerTotalV33(o)), prio: host.querySelector('[data-key="warranty"]')?.getAttribute('aria-pressed')};
    }, [rid, o1, o2]);
    check('приоритет «Гарантия» сохранён, но «Дешевле всего» скрыто при неизвестном итоге', unknownVerdict.prio === 'true' && /Срок гарантии не указал никто/.test(unknownVerdict.text) && unknownVerdict.totals.includes(null) && unknownVerdict.totals.includes(8500) && !/Дешевле всего/.test(unknownVerdict.text), unknownVerdict);
    const ask = p.locator('.comparison-unknown-v157 [data-action="cmp-ask-all"]');
    check('не указанное у всех — одна строка с кнопкой «Спросить всех»', await ask.count() === 1, await p.evaluate(() => document.querySelector('.comparison-unknown-v157')?.innerText));
    if (await ask.count()) {
      await ask.click();
      let sent = '0';
      for (let i = 0; i < 20 && sent !== '2'; i += 1) { sent = one(`select count(*) from public.messages where offer_id in (${q(o1)},${q(o2)}) and sender_id=${q(u.id)} and body like 'Подскажи, пожалуйста:%'`); if (sent !== '2') await new Promise(r => setTimeout(r, 300)); }
      check('«Спросить всех»: вопрос ушёл обоим продавцам', sent === '2', sent);
    }
    await p.evaluate(() => closeModal());
    await p.evaluate(id => openSelectionV58(id), o1);
    await p.waitForSelector('.overlay.show [data-summary-next-v122]', { timeout: 10000 }).catch(() => null);
    check('окно выбора продавца: один блок «Что будет дальше»', await p.evaluate(() => [...document.querySelectorAll('.overlay.show #modal b, .overlay.show #modal summary')].filter(x => x.textContent.trim() === 'Что будет дальше').length === 1), await p.evaluate(() => (document.querySelector('.overlay.show')?.innerText || 'нет окна').slice(0, 300)));
    await p.evaluate(() => closeModal());

    /* ---------- DES-07: переписка ---------- */
    await p.evaluate(id => openChat(id), o1);
    await p.waitForSelector('.overlay.show .chat-chips-v157 .chip', { timeout: 15000 }).catch(() => null);
    const chat = await p.evaluate(() => ({ pin: document.querySelector('.chat-pin-v157')?.innerText.replace(/\s+/g, ' '), chips: document.querySelectorAll('.chat-chips-v157 .chip').length, chipsAbove: document.querySelector('.chat-chips-v157')?.nextElementSibling?.matches('form.chat-composer') }));
    check('переписка: закреплена мини-карточка «желание · цена»', /Наушники б11/.test(chat.pin || '') && /9\s000/.test(chat.pin || ''), chat);
    check('переписка: 4 быстрые фразы прямо над полем ввода', chat.chips === 4 && chat.chipsAbove, chat);
    await p.click('.chat-chips-v157 [data-text="Есть гарантия?"]');
    check('быстрая фраза подставляется в поле, а не отправляется', await p.evaluate(() => document.querySelector('form.chat-composer textarea[name=body]').value) === 'Есть гарантия?');
    await p.waitForFunction(() => /отвечает/.test(document.querySelector('.chat-head-v157 small')?.textContent || ''), null, { timeout: 10000 }).catch(() => null);
    check('шапка переписки: «продавец · отвечает в течение часа»', /продавец · отвечает в течение часа/.test(await p.evaluate(() => document.querySelector('.chat-head-v157 small')?.textContent || '')));
    await p.evaluate(() => closeModal());

    /* ---------- DES-10: страница человека ---------- */
    await p.evaluate(id => openUserPage(id), s1.id);
    await p.waitForSelector('.overlay.show .person-blocks-v157 h4', { timeout: 15000 }).catch(() => null);
    await p.waitForFunction(() => /отвечает/.test(document.querySelector('.trust-line-v157')?.textContent || ''), null, { timeout: 10000 }).catch(() => null);
    const person = await p.evaluate(() => ({ trust: document.querySelector('.trust-line-v157')?.textContent, blocks: document.querySelector('.person-blocks-v157')?.innerText.replace(/\s+/g, ' '), avatar: Math.round(document.querySelector('.overlay.show .user-avatar-v48')?.getBoundingClientRect().width || 0), history: document.querySelector('.overlay.show .person-links-v157 > button')?.innerText, main: document.querySelectorAll('.overlay.show .person-actions-v157 > .btn, .overlay.show .person-actions-v157 > [data-contact-v122]').length }));
    check('строка доверия: «на ГИММИ с …» и «отвечает в течение часа»', /на ГИММИ с/.test(person.trust || '') && /отвечает в течение часа/.test(person.trust || ''), person);
    check('блоки: категории, «Сейчас: N активных предложений», отзывы', /Категории/.test(person.blocks) && /Электроника/.test(person.blocks) && /4 активных предложения/.test(person.blocks) && /Отзывы/.test(person.blocks), person.blocks);
    check('аватар 64 px, одна главная кнопка и видимая история покупателя', person.avatar === 64 && /История покупателя/.test(person.history) && person.main === 1, person);
    await p.evaluate(() => closeModal());

    /* ---------- DES-14: счётчик на значке вкладки ---------- */
    S.admin(`insert into public.notifications (recipient_id, title, body) values (${q(u.id)}, 'Проверка значка', 'Новое предложение')`);
    await p.evaluate(() => refreshAll());
    // значок рисуется после загрузки картинки, позже числа в заголовке: ждём оба
    await p.waitForFunction(() => /^\(\d+\)/.test(document.title) && document.querySelector('link[rel="icon"]').href.startsWith('data:image/png'), null, { timeout: 15000 }).catch(() => null);
    const badge = await p.evaluate(() => ({ title: document.title, icon: document.querySelector('link[rel="icon"]').href.slice(0, 22) }));
    check('непрочитанное: число в заголовке вкладки и значок с меткой', /^\(\d+\) /.test(badge.title) && badge.icon === 'data:image/png;base64,', badge);
    await st.ctx.close();

    /* ---------- UX-07: кабинет продавца в «Моих делах» ---------- */
    st = await S.openBrowser(browser, { origin, startAs: s1, context: ctx });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.click('.bottom [data-page="activity"]');
    await p.evaluate(() => setActivityV34('offers'));
    /* Новый аудит, п. 502: вместо второго ряда вкладок — кнопка «Кабинет» в заголовке */
    const desk = () => p.evaluate(() => !!document.getElementById('activityDeskV164')?.checkVisibility());
    check('«Мои дела → Предложения»: «Кабинет» — кнопкой в заголовке, второго ряда вкладок нет', await desk() && await p.evaluate(() => !document.querySelector('#activity .seller-tabs-v157')));
    await p.click('#activityDeskV164');
    check('«Кабинет» открывает кабинет продавца, оттуда — спрос и предложения', await p.waitForSelector('.overlay.show .seller-tabs-v157 [data-tab="demand"]', { timeout: 8000 }).then(() => true, () => false));
    await p.evaluate(() => { closeModal(); setActivityV34('requests'); });
    check('на вкладке «Желания» кнопки «Кабинет» нет', await p.waitForFunction(() => !document.getElementById('activityDeskV164')?.checkVisibility(), null, { timeout: 5000 }).then(() => true, () => false));
    await st.ctx.close();

    /* ---------- DES-11: таблица пользователей на компьютере ---------- */
    st = await S.openBrowser(browser, { origin, startAs: owner, desktop: true });
    p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.evaluate(() => navigate('owner'));
    await p.waitForFunction(() => typeof showControlV156 === 'function', null, { timeout: 20000 }).catch(() => null);
    await p.evaluate(() => showControlV156('users'));
    await p.waitForSelector('[data-c156-form="search"] [name=q]', { timeout: 15000 }).catch(() => null);
    await p.locator('.overlay.show [data-c156-form="search"] [name=q]').fill('Техно Лавка ' + n);
    await p.locator('.overlay.show [data-c156-form="search"] [type=submit]').click();
    await p.waitForSelector('.overlay.show .c157-urow', { timeout: 15000 }).catch(() => null);
    const tbl = await p.evaluate(() => { const h = document.querySelector('.overlay.show .c157-uhead'), r = document.querySelector('.overlay.show .c157-urow'); const cells = [...r.children].filter(c => c.matches('.c157-cell')).map(c => { const b = c.getBoundingClientRect(); return Math.round(b.top + b.height / 2); }); return { head: h && getComputedStyle(h).display, headText: h?.innerText.replace(/\s+/g, ' '), cells, oneLine: cells.length >= 5 && cells.every(t => Math.abs(t - cells[0]) < 30) }; });
    check('пользователи на компьютере — таблица «Имя · Роль · Дата · Активность» с меню в строке', tbl.head === 'grid' && /Имя Роль Дата Активность/.test(tbl.headText) && tbl.oneLine, tbl);
    await st.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_owners where user_id=${q(owner.id)}`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
