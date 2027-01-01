// ГИММИ 161 (AUDIT-156, DES-30, концепция «Комната сделки»): своё желание с предложениями — рабочее место.
// Проверяем: предложения — строками (имя, доверие, последняя реплика, цена, «Дешевле всех»), прежние большие карточки
// в списке спрятаны; строка открывает продавца нижним листом (телефон) или в правой панели (компьютер) — там та же
// карточка предложения, переписка и «Выбрать продавца»; сообщение из листа уходит продавцу; Escape закрывает лист,
// а не окно; «Сравнить» показывает таблицу на месте и ведёт к подробному сравнению; выбор продавца из листа создаёт
// сделку, после выбора — прежний вид «Ты выбрал продавца»; на компьютере слева — «Мои желания».
// У чужого желания и у желания без предложений «комнаты» нет. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8984), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('rm1b' + n), s1 = S.addUser('rm1s' + n), s2 = S.addUser('rm1t' + n), s3 = S.addUser('rm1u' + n), q = S.q;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(buyer.id)},'Коляска 3 в 1 ${n}','Люлька и прогулка','Коляски и автокресла','Екатеринбург',45000,now()+interval '20 days','open'),
      (${q(buyer.id)},'Велосипед городской ${n}','Семь скоростей','Велосипеды','Екатеринбург',30000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Сборка кухни ${n}','Собрать шкаф','Ремонт и отделка','Екатеринбург',20000,now()+interval '10 days','open'),
      (${q(buyer.id)},'Починить стиральную машину ${n}','Не сливает воду','Ремонт техники','Екатеринбург',5000,now()+interval '5 days','open');
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 27500, 'Условия предложения:\nПолучение товара: Самовывоз\n\nНовый, привезём завтра' from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s2.id)}, 24000, 'Условия предложения:\nПолучение товара: Самовывоз\n\nОдин сезон, самовывоз' from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s3.id)}, 29900, 'Условия предложения:\nПолучение товара: Самовывоз\n\nГарантия 2 года, магазин' from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 3800, 'Выезд сегодня' from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s1.id)}, 900, 'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 900\n\nСборка' from public.requests where buyer_id=${q(buyer.id)} and title like 'Сборка%';
    insert into public.offers (request_id,seller_id,price,description) select id, ${q(s2.id)}, 12000, 'Условия предложения:\nЕдиница цены: за всю работу\n\nСборка' from public.requests where buyer_id=${q(buyer.id)} and title like 'Сборка%';
    insert into public.messages (offer_id,sender_id,body) select o.id, o.seller_id, 'Крылья и багажник уже стоят ${n}' from public.offers o join public.requests r on r.id=o.request_id where r.buyer_id=${q(buyer.id)} and o.price=27500;
    insert into public.notifications (recipient_id,offer_id,title,body) select ${q(buyer.id)}, o.id, 'Новое сообщение', 'Продавец написал тебе' from public.offers o join public.requests r on r.id=o.request_id where r.buyer_id=${q(buyer.id)} and o.price=27500;
    insert into public.offer_images (offer_id,path) select o.id, o.seller_id || '/' || o.id || '/' || gen_random_uuid() || '.jpg' from public.offers o join public.requests r on r.id=o.request_id, generate_series(1,2) where r.buyer_id=${q(buyer.id)} and o.price in (27500, 24000);
    insert into storage.objects (bucket_id,name,owner) select 'hochu-offer-images', i.path, o.seller_id from public.offer_images i join public.offers o on o.id=i.offer_id join public.requests r on r.id=o.request_id where r.buyer_id=${q(buyer.id)};
    insert into public.deals (request_id,offer_id,buyer_id,seller_id,status,selected_at) select request_id,id,${q(buyer.id)},${q(s1.id)},'selected',now() from public.offers where request_id in (select id from public.requests where buyer_id=${q(buyer.id)} and title like 'Починить%');
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const wishes = p => p.evaluate(() => Object.fromEntries(requests.filter(r => r.buyer_id === user.id).map(r => [r.title.split(' ')[0], r.id])));
  const openWish = async (p, id, rows) => {
    await p.evaluate(i => showRequest(i), id);
    if (rows) await p.waitForFunction(k => document.querySelectorAll('.overlay.show .g-room-row').length === k, rows, { timeout: 15000 }).catch(() => {});
    else await p.waitForFunction(() => !!document.querySelector('.overlay.show .next-step-v58'), null, { timeout: 15000 }).catch(() => {});
  };
  const roomInfo = p => p.evaluate(() => {
    const m = document.getElementById('modal'), rows = [...m.querySelectorAll('.g-room-row')];
    const cards = [...m.querySelectorAll('#requestOffers > .detailed-offer')];
    return { room: m.classList.contains('g-room'), rows: rows.map(r => ({ text: r.innerText.replace(/\s+/g, ' '), h: Math.round(r.getBoundingClientRect().height), top: Math.round(r.getBoundingClientRect().top) })),
      hiddenCards: cards.length > 0 && cards.every(c => getComputedStyle(c).display === 'none'), cards: cards.length, overflow: document.documentElement.scrollWidth > innerWidth + 1 || m.scrollWidth > m.clientWidth + 1,
      seg: [...m.querySelectorAll('.g-room-seg-b')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')), chosen: m.querySelector('.g-room-chosen')?.innerText.replace(/\s+/g, ' ') || null,
      nav: [...m.querySelectorAll('.g-room-wish')].filter(b => b.offsetParent).map(b => b.querySelector('.g-room-wt').textContent.split(' ')[0] + (b.getAttribute('aria-current') ? '*' : '')) };
  });
  // лист выезжает снизу за 0,28 с — сначала ждём конца анимации
  const sheetInfo = async p => { await p.waitForFunction(() => { const s = document.querySelector('.g-room-sheet'); return !s || !s.getAnimations().some(a => a.playState === 'running'); }, null, { timeout: 5000 }).catch(() => {}); return sheetInfo0(p); };
  const sheetInfo0 = p => p.evaluate(() => {
    const m = document.getElementById('modal'), s = m.querySelector('.g-room-sheet'); if (!s) return null;
    const r = s.getBoundingClientRect(), pane = m.querySelector('.g-room-pane'), side = m.querySelector('.wish-side-v157');
    return { pos: getComputedStyle(pane).position, top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), card: s.querySelector('.g-room-card > .detailed-offer')?.dataset.offerId || null,
      title: s.querySelector('#gRoomSheetTitle')?.textContent, msgs: s.querySelector('.g-room-msgs')?.innerText.replace(/\s+/g, ' '), foot: s.querySelector('.g-room-foot')?.innerText.trim(),
      focusIn: s.contains(document.activeElement), scrollTop: m.scrollTop, statusHidden: side ? [...side.children].filter(c => !c.classList.contains('g-room-pane')).every(c => getComputedStyle(c).display === 'none') : null,
      innerChoose: [...s.querySelectorAll('.g-room-card button')].some(b => b.offsetParent && /Выбрать продавца/.test(b.textContent)) };
  });
  const offerId = (p, price) => p.evaluate(pr => offers.find(o => o.request_id && Number(o.price) === pr && requests.some(r => r.id === o.request_id && r.buyer_id === user.id))?.id, price);
  const clickRow = (p, id) => p.locator(`.g-room-row[data-offer="${id}"]`).click();
  try {
    /* 1. Телефон 390 */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      const p = await st.open(); p.on('dialog', d => d.accept());
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const w = await wishes(p), signs = [];
      p.on('request', r => { if (r.method() === 'POST' && /object\/sign\/hochu-offer-images/.test(r.url())) signs.push(r.url().split('/sign/')[1]); });
      await openWish(p, w['Велосипед'], 3);
      await p.waitForFunction(() => [...document.querySelectorAll('.g-room-row')].some(r => /Крылья/.test(r.textContent)), null, { timeout: 10000 }).catch(() => {});
      const a = await roomInfo(p);
      check('своё желание с предложениями — «комната»: три строки, прежние карточки в списке спрятаны', a.room && a.rows.length === 3 && a.hiddenCards, a);
      check('строка компактная (≤ 150 px с фото и репликой вместо ~850 px карточки), первая — на первом экране', a.rows.every(r => r.h <= 150) && a.rows[0].top <= 700, a.rows);
      check('строка: цена, отметка «Дешевле всех» у 24 000 ₽, непрочитанная реплика продавца', a.rows.some(r => /24 000/.test(r.text) && /Дешевле всех/.test(r.text)) && a.rows.some(r => /27 500/.test(r.text) && /Крылья и багажник/.test(r.text)), a.rows);
      check('строка начинается с вещи, а не с продавца; «Переписки пока нет» в списке нет', a.rows.every(r => /^(Новый, привезём|Один сезон|Гарантия 2 года)/.test(r.text.trim())) && !a.rows.some(r => /Переписки пока нет/.test(r.text)), a.rows);
      await p.waitForFunction(() => document.querySelectorAll('.g-room-pic img').length === 2, null, { timeout: 10000 }).catch(() => {});
      const pics = await p.evaluate(() => ({ img: document.querySelectorAll('.g-room-pic img').length, art: document.querySelectorAll('.g-room-pic svg').length }));
      check('слева фото товара, у предложения без фото — рисунок раздела', pics.img === 2 && pics.art === 1, pics);
      const order = await p.evaluate(() => ({ shown: [...document.querySelectorAll('#modal .wish-offers-v132 select')].filter(x => x.offsetParent).length, values: [...document.querySelectorAll('.g-room-order option')].map(x => x.value).join() }));
      check('один выбор «Порядок», все прежние варианты внутри', order.shown === 1 && order.values === 'new,total,days,price_asc,price_desc,rating,sum,time,exact', order);
      const prices = () => p.evaluate(() => [...document.querySelectorAll('.g-room-price > b')].map(x => x.textContent.replace(/\D/g, '')).join());
      await p.selectOption('.g-room-order select', 'price_asc'); const up = await prices();
      await p.selectOption('.g-room-order select', 'time'); const best = await p.evaluate(() => document.querySelector('.g-room-order select').value);
      await p.selectOption('.g-room-order select', 'price_desc'); const down = await prices(), prio = await p.evaluate(() => document.querySelector('#requestOffers [data-key]')?.value);
      check('«Порядок» переставляет строки; «сначала лучшие» и сортировка не спорят', up === '24000,27500,29900' && best === 'time' && down === '29900,27500,24000' && prio === '', { up, best, down, prio });
      check('переключатель «Лента · Сравнить», лента выбрана', a.seg.join() === 'Лента:true,Сравнить:false', a.seg);
      check('без горизонтальной прокрутки', !a.overflow, a);
      const o275 = await offerId(p, 27500), o24 = await offerId(p, 24000);
      /* Аудит, п. 082: «комната» может перерисоваться после догрузки — прокручиваем к строке внутри страницы, а не через узел, который успел смениться. */
      await p.waitForFunction(id => { const row = document.querySelector(`.g-room-row[data-offer="${id}"]`); if (!row) return false; row.scrollIntoView({ block: 'nearest' }); return true; }, o275);
      const before = await p.evaluate(() => document.getElementById('modal').scrollTop);
      await clickRow(p, o275);
      await p.waitForFunction(() => /Крылья/.test(document.querySelector('.g-room-msgs')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      // лист выезжает снизу за 0,28 с — ждём конца анимации
      await p.waitForFunction(() => { const s = document.querySelector('.g-room-sheet'); return s && !s.getAnimations().some(a => a.playState === 'running'); }, null, { timeout: 5000 }).catch(() => {});
      const s = await sheetInfo(p); if (s) s.scrolled = s.scrollTop - before;
      check('строка открывает нижний лист продавца: прижат к низу экрана, полная карточка предложения внутри', s && s.pos === 'fixed' && s.bottom === 844 && s.top > 60 && s.card === o275, s);
      check('в листе — переписка и «Выбрать за 27 500 ₽»; кнопка выбора одна', s && /Крылья и багажник/.test(s.msgs) && s.foot.replace(/\s/g, ' ') === 'Выбрать за 27 500 ₽' && !s.innerChoose, s);
      // Новый аудит, п. 462: сначала вещь и цена, потом условия, продавец, слова продавца и переписка; остальное — под строкой «Условия…»
      const face = await p.evaluate(() => { const q = x => document.querySelector('.is-now ' + x), cost = q('.g-room-cost'), more = q('.g-room-more'), pick = document.querySelector('.g-room-pick').getBoundingClientRect();
        const chain = ['.g-room-media', '.g-room-name', '.g-room-cost', '.g-room-by', '.g-room-msgs', '.g-room-more'].map(x => q(x));
        const res = { order: chain.every(Boolean) && chain.every((e, i) => !i || !!(chain[i - 1].compareDocumentPosition(e) & 4)), photos: q('.g-room-media').querySelectorAll('img').length, cost: cost.textContent.replace(/\s/g, ' '), oneLine: cost.getBoundingClientRect().height < 40,
          closed: !more.open, pick: pick.top > 0 && pick.bottom <= innerHeight, heart: !!document.querySelector('.g-room-foot [data-saved-seller]').getAttribute('aria-label') };
        more.open = true; res.inside = ['.offer-fit', '.offer-brief-v59', '[data-on-click*="toggleOfferComparison"],[data-on-change*="toggleOfferComparison"],.comparison-choice-v58'].map(x => !!q('.g-room-card ' + x)); more.open = false; return res; });
      check('лист: фото лентой, вещь, цена в одну строку, продавец, переписка; «Выбрать» на экране', face.order && face.photos === 2 && face.cost === '27 500 ₽' && face.oneLine && face.pick && face.heart, face);
      check('сверка, итог и сравнение — на месте, под свёрнутой строкой «Условия, сверка с желанием, заметка»', face.closed && face.inside.every(Boolean), face);
      check('фокус переходит в лист, окно под листом не прокручивается', s && s.focusIn && s.scrolled === 0, s);
      await p.fill('.g-room-send textarea', 'Можно посмотреть в субботу? ' + n);
      await p.click('.g-room-send [type=submit]');
      await p.waitForFunction(k => [...document.querySelectorAll('.g-room-msg.is-me')].some(m => m.textContent.includes(k)), String(n), { timeout: 10000 }).catch(() => {});
      const sent = Number(S.admin(`select count(*) from public.messages where offer_id=${q(o275)} and sender_id=${q(buyer.id)} and body like 'Можно посмотреть в субботу%'`).trim());
      const mine = await p.evaluate(k => [...document.querySelectorAll('.g-room-msg.is-me')].some(m => m.textContent.includes(k)), String(n));
      check('сообщение из листа уходит продавцу и появляется в переписке', sent === 1 && mine, { sent, mine });
      await p.keyboard.press('Escape');
      const esc = await p.evaluate(id => ({ overlay: document.getElementById('overlay').classList.contains('show'), sheet: !!document.querySelector('.g-room-sheet'), focus: document.activeElement?.dataset?.offer === id, back: !!document.querySelector('#requestOffers > [data-offer-id="' + id + '"]'), last: document.querySelector('.g-room-row[data-offer="' + id + '"] .g-room-last')?.textContent }), o275);
      check('Escape закрывает лист, а не окно; фокус — на строке; карточка вернулась в список', esc.overlay && !esc.sheet && esc.focus && esc.back, esc);
      await p.waitForFunction(() => db.from('notifications').select('id').is('read_at', null).eq('title', 'Новое сообщение').then(r => !(r.data || []).length), null, { timeout: 10000 }).catch(() => {});
      const unread = S.admin(`select count(*) from public.notifications where recipient_id=${q(buyer.id)} and title='Новое сообщение' and read_at is null`).trim();
      check('сообщение прочитано в листе: из строки ушло, уведомление отмечено', !esc.last && unread === '0', { esc, unread });
      check('ссылки на фото: одна просьба на желание и его предложения (было по просьбе на фото при каждой перерисовке)', signs.length === 1, signs);
      // Сравнение на месте
      await p.click('.g-room-seg-b[data-view="cmp"]');
      // Новый аудит, п. 470: на телефоне вместо таблицы — список с полосами (подробно — offer_tape_browser)
      const cmp = await p.evaluate(() => ({ table: !!document.querySelector('.g-room-table'), list: getComputedStyle(document.querySelector('.g-room-list')).display, rows: [...document.querySelectorAll('.g-room-line')].map(x => x.innerText.replace(/\s+/g, ' ')), best: document.querySelectorAll('.g-room-line.is-best').length }));
      check('«Сравнить» на телефоне — список на месте: три продавца с ценами, таблицы нет, строки ленты спрятаны', !cmp.table && cmp.rows.length === 3 && cmp.list === 'none' && /24 000 ₽/.test(cmp.rows[0]) && /27 500 ₽/.test(cmp.rows[1]), cmp);
      await p.click('[data-action="room-detail-cmp"]');
      await p.waitForFunction(() => /Сравнение предложений/.test(document.querySelector('#modal .modalhead')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      const det = await p.evaluate(() => ({ head: document.querySelector('#modal .modalhead')?.textContent.trim(), room: document.getElementById('modal').classList.contains('wish-2col-v157') && document.getElementById('modal').classList.contains('g-room-open') }));
      check('«Подробное сравнение» открывает прежнее сравнение с фото и описаниями', /Сравнение предложений/.test(det.head || '') && !det.room, det);
      await openWish(p, w['Велосипед'], 3);
      const view = await p.evaluate(() => document.querySelector('.g-room-wrap')?.dataset.view);
      check('вид «Сравнить» запоминается до конца сеанса', view === 'cmp', view);
      await p.click(`.g-room-line[data-offer="${o24}"]`);
      const fromCol = await sheetInfo(p);
      check('продавец открывается и из списка «Сравнить»', fromCol && fromCol.card === o24, fromCol);
      await p.click('.g-room-x');
      // Желание без предложений — без «комнаты»
      await openWish(p, w['Коляска']);
      check('желание без предложений — обычный вид', !(await roomInfo(p)).room);
      await openWish(p, w['Сборка'], 2);
      await p.click('.g-room-seg-b[data-view="feed"]');
      const rate = p.locator('.g-room-row').filter({hasText:'900 ₽ за час'});
      check('897: строка со ставкой за час без метки дешевого предложения', await rate.count() === 1 && !(await p.locator('.g-room-list').innerText()).includes('Дешевле всех'));
      await rate.click();
      check('897: кнопка выбора уточняет единицу', /Выбрать: 900 ₽ за час/.test((await p.locator('.g-room-pick').innerText()).replace(/\s/g,' ')));
      await p.click('.g-room-x');
      await p.click('.g-room-seg-b[data-view="cmp"]');
      await p.locator('#gRoomHours').focus();
      for(let i=0;i<4;i++) await p.keyboard.press('ArrowRight');
      const estimate = { first:(await p.locator('.g-room-line').first().innerText()).replace(/\s/g,' '), boundary:await p.locator('[data-estimate-boundary]').innerText(), best:await p.locator('.g-room-line.is-best').count(), hours:await p.locator('#gRoomHours').getAttribute('aria-valuetext') };
      check('934: прикидка 6 часов, граница 13, без метки настоящей цены', estimate.first.includes('5 400') && estimate.boundary.includes('13') && !estimate.best && estimate.hours==='6\u00a0ч', estimate);
      await p.waitForFunction(rid => !!JSON.parse(localStorage.getItem('gimmi-room-changes')||'{}')[user.id+':'+rid], w['Сборка']);
      const service = w['Сборка'], freshSeller = S.addUser('rmnew'+n);
      S.admin("set session_replication_role=replica; update public.offers set price=11500 where request_id="+q(service)+" and price=12000; insert into public.offers (request_id,seller_id,price,description) values ("+q(service)+","+q(s3.id)+",13000,'Предложение A'),("+q(service)+","+q(freshSeller.id)+",14000,'Предложение B'); insert into public.messages (offer_id,sender_id,body) select id,seller_id,'Новый ответ' from public.offers where request_id="+q(service)+" and price=11500; set session_replication_role=origin");
      await p.evaluate(()=>closeModal());
      await p.evaluate(async () => { const result=await db.from('offers').select('*'); if(!result.error)offers=result.data; });
      await openWish(p, service, 4);
      await p.waitForFunction(()=>document.querySelector('.g-room-wrap [role=status]')?.textContent.includes('новый ответ'));
      const summary=await p.locator('.g-room-wrap [role=status]').first().innerText();
      check('930: новые предложения, снижение цены и ответ за время отсутствия', /2 новых предложения/.test(summary) && /500 ₽/.test(summary) && /новый ответ/.test(summary), summary);
      await p.evaluate(()=>closeModal());
      await openWish(p, service, 4);
      await p.waitForFunction(()=>document.querySelector('.g-room-wrap [role=status]')?.textContent==='');
      check('930: следующее открытие без изменений — без строки', !(await p.locator('.g-room-wrap [role=status]').first().innerText()));
      await p.evaluate(()=>closeModal());
      S.admin("set session_replication_role=replica; delete from public.offers where request_id="+q(service)+" and seller_id="+q(freshSeller.id)+"; set session_replication_role=origin");
      await p.evaluate(async()=>{const result=await db.from('offers').select('*');if(!result.error)offers=result.data;});
      await openWish(p,service,3);
      await p.waitForFunction(()=>document.querySelector('.g-room-wrap [role=status]')?.textContent.includes('предложение недоступно'));
      check('930: снятое предложение больше не в списке, изменение видно', (await p.locator('.g-room-row').count())===3);

      // Точный дефект из повторного аудита на живом интерфейсе стенда: 500 ₽ за всё / 900 ₽ за час.
      await p.evaluate(()=>closeModal());
      S.admin("set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ("+q(buyer.id)+",'Оценка"+n+"','Настроить сеть','Услуги','Екатеринбург',5000,now()+interval '10 days','open'); insert into public.offers (request_id,seller_id,price,description) select id,"+q(s1.id)+",900,'Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: 900\nОценка мастера, часов: 2.5\n\nРабота' from public.requests where buyer_id="+q(buyer.id)+" and title='Оценка"+n+"'; insert into public.offers (request_id,seller_id,price,description) select id,"+q(s2.id)+",500,'Условия предложения:\nЕдиница цены: за всю работу\n\nРабота' from public.requests where buyer_id="+q(buyer.id)+" and title='Оценка"+n+"'; set session_replication_role=origin");
      const edgeWish = S.admin("select id from public.requests where buyer_id="+q(buyer.id)+" and title='Оценка"+n+"'");
      await p.evaluate(async()=>{for(const t of ['offers','requests']){const result=await db.from(t).select('*');if(!result.error){if(t==='offers')offers=result.data;else requests=result.data;}}});
      await openWish(p,edgeWish,2);
      check('934: при 500 за всё и 900 за час ни одного нулевого часа', (await p.locator('[data-estimate-boundary]').innerText()) === 'При 1 ч и больше дешевле цена за всю работу.');
      check('943: известная оценка мастера сразу в расчёте', (await p.locator('.g-room-line').allTextContents()).some(t=>t.replace(/\s/g,' ').includes('2 250 ₽ за 2,5 ч, по оценке мастера')) && (await p.locator('#gRoomHours').getAttribute('aria-valuetext')) === '2,5\u00a0ч' && await p.locator('[data-action=room-ask-hours]').count()===0);
      await p.locator('[data-hours="48"]').click();
      check('967: прикидка 48 часов, ползунок там же, где подпись (UX-019), область касания 44px', (await p.locator('#gRoomHours').getAttribute('aria-valuetext'))==='48\u00a0ч' && Math.abs(await p.locator('#gRoomHours').evaluate(x => x.value / x.max) - 70 / 190) < 0.01 && await p.locator('[data-hours="48"]').getAttribute('aria-pressed')==='true' && (await p.locator('#gRoomHours').boundingBox()).height>=44);
      await p.locator('[data-hours="8"]').click();
      check('943: прикидка покупателя заменяет оценки', (await p.locator('#gRoomHours').getAttribute('aria-valuetext'))==='8\u00a0ч' && !(await p.locator('.g-room-line').allTextContents()).some(t=>t.includes('по оценке мастера')));
      await p.evaluate(()=>closeModal());
      // 949: неизвестный итог не мешает показывать изменение самой ставки.
      const rateId=S.admin("select id from public.offers where request_id="+q(edgeWish)+" and price=900");
      await openWish(p,edgeWish,2);
      await p.waitForFunction(rid=>!!JSON.parse(localStorage.getItem('gimmi-room-changes')||'{}')[user.id+':'+rid],edgeWish);
      await p.evaluate(()=>closeModal());
      S.admin("set session_replication_role=replica; update public.offers set price=800,description=replace(description,'Цена за единицу, ₽: 900','Цена за единицу, ₽: 800') where id="+q(rateId)+"; set session_replication_role=origin");
      await p.evaluate(async()=>{const result=await db.from('offers').select('*');if(!result.error)offers=result.data;});
      await openWish(p,edgeWish,2);
      const rawChange=(await p.locator('.g-room-wrap [role=status]').first().innerText()).replace(/\s/g,' ');
      check('949: снижение ставки не объявляется снижением итога',rawChange.includes('ставка снизилась на 100 ₽ за час') && !rawChange.includes('Теперь дешевле всех'),rawChange);
      await p.evaluate(()=>closeModal());
      // Точные сценарии изменения сравнимой цены, прежний лидер остаётся/уступает.
      await p.evaluate(()=>{sessionStorage.removeItem('gimmi-room-view');localStorage.removeItem('gimmi-room-changes');});
      const rid=w['Велосипед'], other=o275;
      async function changeWish(sql) {
        await p.evaluate(()=>closeModal());
        S.admin("set session_replication_role=replica; "+sql+"; set session_replication_role=origin");
        await p.evaluate(async()=>{const result=await db.from('offers').select('*');if(!result.error)offers=result.data;});
        await openWish(p,rid,3);
        return (await p.locator('.g-room-wrap [role=status]').first().innerText()).replace(/\s/g,' ');
      }
      await openWish(p,rid,3);
      await p.click('.g-room-seg-b[data-view="feed"]');
      await p.waitForFunction(id=>!!JSON.parse(localStorage.getItem('gimmi-room-changes')||'{}')[user.id+':'+id],rid);
      const sameWinner=await changeWish("update public.offers set price=25500 where id="+q(o24));
      check('942: прежний лидер подорожал, но не стал новым победителем', sameWinner.includes('подорожало на 1 500 ₽')&&!sameWinner.includes('Теперь дешевле всех'),sameWinner);
      const tagText=(await p.locator('.g-room-row[data-offer="'+o24+'"]').innerText()).replace(/\s/g,' ');
      check('942: точные бывшая и новая цены',tagText.includes('было 24 000 ₽, стало 25 500 ₽'),tagText);
      const newWinner=await changeWish("update public.offers set price=29000 where id="+q(o24));
      check('942: прежний лидер подорожал и уступил',newWinner.includes('подорожало на 3 500 ₽')&&newWinner.includes('Теперь дешевле всех'),newWinner);
      const lower=await changeWish("update public.offers set price=23000 where id="+q(o24));
      check('942: снижение цены и возвращение лидера',lower.includes('подешевело на 6 000 ₽')&&lower.includes('Теперь дешевле всех'),lower);
      const both=await changeWish("update public.offers set price=price+100 where id in ("+q(o24)+","+q(other)+")");
      check('942: рост двух цен, лидер не поменялся',both.includes('2 подорожали')&&!both.includes('Теперь дешевле всех'),both);
      const terms=await changeWish("update public.offers set price=22000,description='Условия предложения:\nПолучение товара: Доставка\nОплата доставки: Фиксированная стоимость\nСтоимость доставки, ₽: 900' where id="+q(o24));
      check('942: изменились цена и условия, без ложной скидки',terms.includes('условия и цена изменились')&&!terms.includes('подешевело'),terms);
      const noDelivery="description='Условия предложения:\nПолучение товара: Доставка'";
      await changeWish("update public.offers set price=85000,"+noDelivery+" where id="+q(o24));
      const rawGoods=await changeWish("update public.offers set price=80000 where id="+q(o24));
      check('949: неизвестная доставка не скрывает снижение цены товара',rawGoods.includes('цена снизилась на 5 000 ₽, доставка не указана')&&!rawGoods.includes('Теперь дешевле всех'),rawGoods);
      const paid=await changeWish("update public.offers set description='Условия предложения:\nПолучение товара: Доставка\nОплата доставки: Фиксированная стоимость\nСтоимость доставки, ₽: 500' where id="+q(o24));
      check('949: добавленная плата за доставку не скидка',!paid.includes('снизилась')&&!paid.includes('подешевело'),paid);
      S.admin("set session_replication_role=replica; update public.offers set price=24000,description='Условия предложения:\nПолучение товара: Самовывоз\n\nОдин сезон, самовывоз' where id="+q(o24)+"; update public.offers set price=27500 where id="+q(other)+"; set session_replication_role=origin");
      await p.evaluate(()=>closeModal());
      check('нет ошибок страницы (телефон)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    /* 2. Телефон 320: строки и лист помещаются */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const w = await wishes(p);
      await p.evaluate(() => sessionStorage.removeItem('gimmi-room-view'));
      await openWish(p, w['Велосипед'], 3);
      const a = await roomInfo(p);
      const fit = await p.evaluate(() => [...document.querySelectorAll('.g-room-row')].every(r => r.scrollWidth <= r.clientWidth + 1));
      check('320 px: строки без обрезки и горизонтальной прокрутки', a.rows.length === 3 && fit && !a.overflow, { a, fit });
      await p.locator('.g-room-row').first().click();
      const s = await sheetInfo(p);
      check('320 px: лист во всю ширину, снизу', s && s.width === 320 && s.bottom === 640, s);
      check('нет ошибок страницы (320)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    /* 3. Компьютер 1440: три панели */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 1440, height: 900 } } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const w = await wishes(p);
      await p.evaluate(() => sessionStorage.removeItem('gimmi-room-view'));
      await openWish(p, w['Починить']);
      check('продавец уже выбран — прежний вид «Ты выбрал продавца», без «комнаты»', !(await roomInfo(p)).room);
      await openWish(p, w['Велосипед'], 3);
      const a = await roomInfo(p);
      check('слева «Мои желания», текущее отмечено', a.nav.length >= 3 && a.nav.includes('Велосипед*'), a.nav);
      const lay = await p.evaluate(() => { const m = document.getElementById('modal'), nav = m.querySelector('.g-room-nav').getBoundingClientRect(), list = m.querySelector('.g-room-list').getBoundingClientRect(), side = m.querySelector('.wish-side-v157').getBoundingClientRect(); return { order: nav.right <= list.left && list.right <= side.left, width: Math.round(m.getBoundingClientRect().width) }; });
      check('три колонки: желания · предложения · карточка желания', lay.order && lay.width > 1180, lay);
      // Новый аудит, п. 442: с клавиатуры. «Смотреть предложения» ставит выделение на заголовок списка; следующий Tab идёт
      // от заголовка дальше по окну (а не к стрелке «Назад» в самом верху), и выделенное всегда остаётся на экране.
      /* UX-006: кнопки в рамке больше нет, переход остался у «К предложениям». */
      await p.evaluate(() => { const b = document.createElement('button'); b.dataset.stateActionV121 = 'offers:' + viewCurrentV50.key.slice(8); document.querySelector('#modal .wish-side-v157').append(b); b.click(); b.remove(); });
      await p.waitForFunction(() => document.activeElement?.matches('#modal h2'), null, { timeout: 5000 }).catch(() => {});
      const spot = () => p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { row: e.matches('.g-room-row'), first: e.matches('.modalhead > button:first-child'), inside: document.getElementById('modal').contains(e), seen: r.height > 0 && r.top >= 0 && r.bottom <= innerHeight, what: e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + Math.round(r.top) }; });
      let steps = 0, lost = [], at = await spot();
      const head = at.what;
      while (!at.row && steps < 12) { await p.keyboard.press('Tab'); steps++; at = await spot(); if (!at.seen || !at.inside) lost.push(at.what); }
      check('после «Смотреть предложения» первый продавец не дальше шести нажатий Tab', /^H2/.test(head) && at.row && steps <= 6 && !lost.length, { head, steps, lost, at });
      let wrapped = 0;
      for (let i = 0; i < 80 && wrapped < 2; i++) { await p.keyboard.press('Tab'); at = await spot(); if (!at.seen || !at.inside) lost.push(at.what); if (at.first) wrapped++; }
      check('Tab по кругу: после последней кнопки окно прокручивается к первой, выделенное на экране', wrapped >= 1 && !lost.length, { wrapped, lost: lost.slice(0, 4) });
      await p.keyboard.press('Shift+Tab'); at = await spot();
      check('Shift+Tab с первой кнопки: окно прокручивается к последней', at.seen && at.inside && !at.first, at);
      await p.evaluate(() => { document.getElementById('modal').scrollTop = 0; });
      await p.locator('.g-room-row').first().click();
      const s = await sheetInfo(p);
      const low = await p.evaluate(() => { const b = document.querySelector('.g-room-pick').getBoundingClientRect(), m = document.getElementById('modal').getBoundingClientRect(); return { b: Math.round(b.bottom), m: Math.round(m.bottom) }; });
      check('на компьютере «Выбрать продавца» видна сразу, без прокрутки', low.b <= low.m, low);
      check('продавец открывается в правой панели вместо карточки желания (не поверх окна)', s && s.pos !== 'fixed' && s.statusHidden && /^Выбрать за[\d\s]+₽$/.test(s.foot), s);
      await p.click('.g-room-x');
      const back = await p.evaluate(() => getComputedStyle(document.querySelector('.wish-side-v157 > .next-step-v58')).display !== 'none');
      check('закрыл продавца — снова видна карточка желания со статусом', back);
      await p.click('.g-room-seg-b[data-view="cmp"]');
      const cmp = await p.evaluate(() => { const t = document.querySelector('.g-room-table'); return t && { cols: t.querySelectorAll('thead th').length - 1, list: getComputedStyle(document.querySelector('.g-room-list')).display, best: [...t.querySelectorAll('td.is-best')].map(td => td.textContent.replace(/\s+/g, ' ')), visible: !!t.offsetParent }; });
      check('«Сравнить» на компьютере — таблица на месте: три продавца, лучшая цена выделена, строки спрятаны', cmp && cmp.visible && cmp.cols === 3 && cmp.list === 'none' && cmp.best.some(x => /24 000/.test(x)), cmp);
      await p.click('.g-room-seg-b[data-view="feed"]');
      await p.click('.g-room-wish >> text=Коляска');
      await p.waitForFunction(() => /Коляска/.test(document.querySelector('#modal .modalhead')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
      const b = await p.evaluate(() => ({ head: document.querySelector('#modal .modalhead')?.textContent || '', room: document.getElementById('modal').classList.contains('g-room') }));
      check('переход к другому желанию из левой колонки (у коляски предложений нет — обычный вид)', /Коляска/.test(b.head) && !b.room, b);
      check('нет ошибок страницы (компьютер)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    /* 4. Продавец смотрит чужое желание — без «комнаты» */
    {
      const st = await S.openBrowser(browser, { origin, startAs: s3, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      const p = await st.open();
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length > 0 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const id = S.admin(`select id from public.requests where buyer_id=${q(buyer.id)} and title like 'Велосипед%'`).trim();
      await p.evaluate(i => showRequest(i), id);
      await p.waitForFunction(() => !!document.querySelector('.overlay.show .modalhead'), null, { timeout: 15000 }).catch(() => {});
      check('у продавца на чужом желании — обычный вид', !(await roomInfo(p)).room);
      await st.context?.close?.();
    }
    /* 5. Выбор продавца из листа (последним: созданная сделка меняет данные остальных сценариев) */
    {
      const st = await S.openBrowser(browser, { origin, startAs: buyer, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
      const p = await st.open(); p.on('dialog', d => d.accept());
      await p.waitForFunction(() => typeof requests !== 'undefined' && requests.length >= 3 && typeof user !== 'undefined' && !!user, null, { timeout: 20000 }).catch(() => {});
      const w = await wishes(p);
      await p.evaluate(() => sessionStorage.removeItem('gimmi-room-view'));
      await openWish(p, w['Велосипед'], 3);
      const o24 = await offerId(p, 24000);
      // Открываем самого дорогого и листаем до 24 000 ₽: выбор обязан уйти по видимой карточке (новый аудит, п. 429).
      await clickRow(p, await offerId(p, 29900));
      for (const step of [1, 2]) { await p.click('[data-action="room-step"][data-step="-1"]'); await p.waitForFunction(k => document.querySelector('#gRoomSheetTitle')?.textContent.endsWith(3 - k + ' из 3'), step, { timeout: 5000 }); }
      const shownPick = await p.evaluate(() => document.querySelector('.g-room-pick').textContent.replace(/\s/g, ' '));
      check('долистал до самого дешёвого — на кнопке его цена', shownPick === 'Выбрать за 24 000 ₽', shownPick);
      await p.click('.g-room-foot [data-action="room-select"]');
      // как и с кнопки в карточке — сначала окно «Проверь общую стоимость»
      await p.waitForFunction(() => /Провер/.test(document.querySelector('#modal .modalhead')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
      const confirmHead = await p.evaluate(() => ({ head: document.querySelector('#modal .modalhead')?.textContent.trim(), lock: document.getElementById('modal').classList.contains('wish-2col-v157') }));
      check('«Выбрать продавца» в листе ведёт к прежней проверке стоимости, лист не мешает окну', /Провер/.test(confirmHead.head || '') && !confirmHead.lock, confirmHead);
      await p.click('#modal [data-main-action-v51]');
      await p.waitForFunction(id => db.from('deals').select('id').eq('offer_id', id).then(r => (r.data || []).length === 1), o24, { timeout: 15000 }).catch(() => {});
      /* На стенде полное обновление (refreshAll) падает на правах схемы auth и возвращает прежний снимок данных — дожидаемся его конца
         и дочитываем сделки и предложения сами. */
      await p.evaluate(async rid => { try { await refreshAll(); } catch { /* стенд */ } const [d, o] = await Promise.all([db.from('deals').select('*'), db.from('offers').select('*')]); if (!d.error) deals = d.data; if (!o.error) offers = o.data; showRequest(rid); }, w['Велосипед']);
      await p.waitForFunction(() => !!document.querySelector('.overlay.show #requestOffers .chosen-top-v157'), null, { timeout: 15000 }).catch(() => {});
      const deal = S.admin(`select seller_id from public.deals where offer_id=${q(o24)}`).trim();
      const after = await p.evaluate(() => ({ room: document.getElementById('modal').classList.contains('g-room'), top: document.querySelector('#requestOffers .chosen-top-v157')?.innerText || '' }));
      check('выбор продавца из листа создаёт сделку; дальше — прежний вид «Ты выбрал продавца» с 24 000 ₽', deal === s2.id && !after.room && /24\s?000/.test(after.top), { deal, after });
      check('нет ошибок страницы (выбор продавца)', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
  } catch (e) { console.log('FAIL исключение ' + (e.stack || e)); failed++; }
  finally { await browser.close(); server.close?.(); }
  console.log(failed ? `room_v161: ${failed} FAIL` : 'room_v161: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
