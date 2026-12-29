// ГИММИ 157.8 (CL2-UX-05, UX-07, UX-08, DES-02, DES-06, DES-07, DES-09, DES-10, DES-11): один ряд вкладок каталога,
// кабинет продавца, «Мои дела» и профиль, поле желания, вывод сравнения, шапка переписки, две колонки на десктопе.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8959), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, u = S.addUser('ux2b' + n), s1 = S.addUser('ux2s1' + n), s2 = S.addUser('ux2s2' + n);
  S.admin(`update public.profiles set display_name='Вело Мастер' where id='${s1.id}'`);
  const ids = S.admin(`set session_replication_role=replica;
    with r as (insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values ('${u.id}','Велосипед для города','Взрослый','Спорт и отдых','Екатеринбург',40000,now()+interval '30 days','open') returning id),
    o1 as (insert into public.offers (request_id,seller_id,price,description,created_at) select id,'${s1.id}',38000,'Городской, новый',now()-interval '2 hours' from r returning id),
    o2 as (insert into public.offers (request_id,seller_id,price,description,created_at) select id,'${s2.id}',36000,'Складной',now()-interval '1 hour' from r returning id)
    select (select id from r)||' '||(select id from o1)||' '||(select id from o2);set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36} /.test(x)).split(' ');
  const [rid, o1, o2] = ids;
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: u, context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());

    // DES-02: поле во всю ширину, микрофон внутри поля, «Хочу» отдельной строкой ниже, примеры не меньше 44 px.
    await p.waitForSelector('#wishBarV64 [data-wv-bar]', { timeout: 10000 }).catch(() => null);
    const bar = await p.evaluate(() => {
      const i = document.getElementById('wishInputV64').getBoundingClientRect(), f = document.getElementById('wishBarV64').getBoundingClientRect();
      const m = document.querySelector('#wishBarV64 [data-wv-bar]')?.getBoundingClientRect(), b = document.querySelector('#wishBarV64 .want-v64').getBoundingClientRect();
      const hints = [...document.querySelectorAll('.wish-hints-v64 button')].map(x => x.getBoundingClientRect().height);
      return { iw: i.width, fw: f.width, ih: i.height, inside: !!m && m.left >= i.left && m.right <= i.right + 1 && m.top >= i.top && m.bottom <= i.bottom + 1, below: b.top >= i.bottom, bh: b.height, hints, ph: document.getElementById('wishInputV64').placeholder };
    });
    check('поле желания во всю ширину и 56–58 px', bar.iw >= bar.fw - 1 && bar.ih >= 56 && bar.ih <= 58, bar);
    check('микрофон внутри поля, «Хочу» строкой ниже (54 px)', bar.inside && bar.below && Math.round(bar.bh) === 54, bar);
    /* 164.3.18: примеры под полем убраны по просьбе владельца */
    check('подсказка «Например, кофемашина», примеров под полем нет', bar.ph === 'Например, кофемашина' && bar.hints.length === 0, bar);

    // 163 (было UX-05): каталог — одна панель «Желания · Совместная покупка · Идём вместе», без стрелки «назад»; кнопка создания — у заголовка.
    await p.click('.bottom [data-page="catalog"]');
    await p.waitForSelector('#catalogKindsV60 [data-section]', { timeout: 15000 });
    const cat = await p.evaluate(() => {
      const bs = [...document.querySelectorAll('#catalogKindsV60 button')].filter(b => b.offsetParent), r = bs.map(b => b.getBoundingClientRect().top);
      const title = document.querySelector('#catalog > .row').getBoundingClientRect(), bar = document.getElementById('catalogKindsV60').getBoundingClientRect(), tools = document.querySelector('#catalog .catalog-tools-v37').getBoundingClientRect();
      return { names: bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()), row: r.every(t => Math.abs(t - r[0]) < 2), back: !document.getElementById('pageBackV50').hidden, create: !!document.getElementById('catalogCreateV60')?.offsetParent, rows: document.querySelectorAll('#catalog .catalog-kinds-v60').length, order: title.bottom <= bar.top + 1 && bar.bottom <= tools.top + 1 };
    });
    check('каталог: одна панель — Желания, Совместная покупка, Идём вместе', cat.names.join('|') === 'Желания|Совместная покупка|Идём вместе' && cat.row && cat.rows === 1, cat);
    check('каталог: нет стрелки «назад», второй кнопки «Желание» нет, панель — между заголовком и поиском', !cat.back && !cat.create && cat.order, cat);
    const tabTop = () => p.evaluate(() => { const b = document.getElementById('catalogCreateV60'); return { top: Math.round(document.getElementById('catalogKindsV60').getBoundingClientRect().top - document.querySelector('#catalog > .row').getBoundingClientRect().top), /* от заголовка: страница может ещё выезжать */ create: b.offsetParent ? b.innerText.trim() : '' }; });
    const wishesTop = await tabTop(); await p.evaluate(() => setCatalogKindV60('crowd')); await p.waitForFunction(() => document.getElementById('catalogCreateV60').offsetParent, null, { timeout: 5000 }).catch(() => null); const groupTop = await tabTop(); await p.evaluate(() => setCatalogKindV60('wishes'));
    check('совместные покупки: кнопка «Группа» на месте, вкладки не прыгают', /рупп/.test(groupTop.create) && Math.abs(groupTop.top - wishesTop.top) <= 1 && !(await tabTop()).create, { wishesTop, groupTop });
    await p.click('#catalogKindsV60 [data-section="meet"]').catch(() => null);
    await p.waitForFunction(() => mode === 'meet', null, { timeout: 5000 }).catch(() => null);
    check('«Идём вместе» из панели открывает свой раздел', await p.evaluate(() => mode === 'meet'));

    // UX-08: «Мои дела» — вкладки одной строкой с короткими названиями.
    await p.click('.bottom [data-page="activity"]');
    await p.waitForSelector('#draftViewToggleV59', { state: 'attached', timeout: 10000 }).catch(() => null);
    const act = await p.evaluate(() => { const tabs = document.querySelector('#activity .activity-tabs-v34'), bar = document.getElementById('draftViewToggleV59'); return { names: [...tabs.querySelectorAll('.tab')].map(b => b.firstChild.textContent.trim()), below: bar?.previousElementSibling?.id === 'activityShowV164' && bar.previousElementSibling.previousElementSibling === tabs, folded: !bar?.offsetParent, show: document.getElementById('activityShowV164')?.innerText.trim(), shown: !!bar && !bar.hidden, bar: [...(bar?.children || [])].map(b => b.textContent).join(' ') }; });
    check('«Мои дела»: один уровень вкладок Желания · Предложения · Сделки · Избранное · Группы', act.names.join('|') === 'Желания|Предложения|Сделки|Избранное|Группы', act);
    check('«Опубликованные / Черновики» — фильтр под вкладками на «Желаниях»', act.below && act.shown && /Опубликованные Черновики/.test(act.bar || ''), act);
    /* 164.3.16 (п. 079): у покупателя без предложений вкладка «Предложения» скрыта — переключаемся кодом */
    await p.evaluate(() => setActivityV34('offers'));
    check('на «Предложениях» фильтра черновиков нет', await p.evaluate(() => document.getElementById('draftViewToggleV59').hidden));
    await p.click('#tabRequests');
    /* п. 629: переключатели свёрнуты в одну кнопку «Показать: …» */
    check('под вкладками одна кнопка «Показать: в работе»', act.folded && act.show === 'Показать: в работе', act);
    await p.click('#activityShowV164');
    await p.click('#draftViewToggleV59 button:nth-child(2)');
    check('выбрали черновики — кнопка называет их и ряды закрыты', await p.evaluate(() => document.getElementById('activityShowV164').innerText.trim() === 'Показать: черновики' && !document.getElementById('draftViewToggleV59').offsetParent));
    check('в черновиках вкладки остаются на месте', await p.evaluate(() => !document.querySelector('#activity .activity-tabs-v34').hidden && gimmiDrafts.view.open === true));
    await p.click('#activityShowV164');
    await p.click('#draftViewToggleV59 button:nth-child(1)');

    // UX-08: профиль — заголовки «Обо мне», «Настройки», «Помощь и сообщество»; «Удалить аккаунт» отдельно и красным.
    await p.evaluate(() => navigate('profile'));
    await p.waitForFunction(() => document.querySelectorAll('#profileContent > .pgroup-title-v157').length === 3, null, { timeout: 15000 }).catch(() => null);
    check('профиль: три заголовка блоков', (await p.$$eval('#profileContent > .pgroup-title-v157', h => h.map(x => x.textContent).join('|'))) === 'Обо мне|Настройки|Помощь и сообщество');
    await p.evaluate(() => openProfileSettingsV36());
    await p.waitForSelector('#modal button[data-on-click="openAccountDeletionV31()"]', { state: 'attached', timeout: 10000 }).catch(() => null);
    // Новый аудит, п. 421: настройки — один список из пяти групп; «Удалить аккаунт» — последней строкой группы «Данные», красным.
    const del = await p.evaluate(() => { const b = document.querySelector('#modal button[data-on-click="openAccountDeletionV31()"]'), name = b?.querySelector('.g-set-name');
      return b && { color: getComputedStyle(name).color, group: b.closest('.g-set-group')?.querySelector('h3')?.textContent, text: name.textContent.trim(), last: !b.nextElementSibling }; });
    check('«Удалить аккаунт» — последней строкой раздела «Данные», цвет #b3261e', !!del && del.color === 'rgb(179, 38, 30)' && del.group === 'Данные' && del.text === 'Удалить аккаунт' && del.last, del);
    // Новый аудит, п. 414: последняя кнопка окна удаления — мягкая красная, а не зелёная «Сохранить»; «Отмена» — через 8 px.
    await p.evaluate(() => openAccountDeletionV31()); await p.waitForSelector("#modal form .btn.warn[type=submit]", { timeout: 10000 }).catch(() => null); // аудит 119, п. 819: окно — файл по требованию
    const last = await p.evaluate(() => { const b = document.querySelector('#modal form .btn.warn[type=submit]'), c = b && getComputedStyle(b), next = b?.closest('form').nextElementSibling;
      const rgb = c && c.backgroundColor.match(/\d+/g).map(Number);
      return b && { text: b.textContent.trim(), image: c.backgroundImage, red: rgb[0] > rgb[1] + 15 && rgb[0] > rgb[2] + 15, next: next?.textContent.trim(), gap: Math.round(next.getBoundingClientRect().top - b.getBoundingClientRect().bottom) }; });
    check('«Удалить аккаунт навсегда» — красная, без зелёной заливки; «Отмена» отдельно', !!last && last.text === 'Удалить аккаунт навсегда' && last.image === 'none' && last.red && last.next === 'Отмена' && last.gap === 8, last);
    await p.evaluate(() => closeModal());

    // UX-07: кабинет продавца — три вкладки на странице спроса и в окне инструментов.
    await p.evaluate(() => openSellerMatches());
    await p.waitForFunction(() => mode === 'matches', null, { timeout: 5000 }).catch(() => null);
    const tabs = await p.$$eval('#matches .seller-tabs-v157 button', b => b.map(x => x.textContent + (x.getAttribute('aria-current') ? '*' : '')));
    /* 159.4 · AUDIT-094: короткие подписи, чтобы вкладки помещались на 320 px; полные названия — для экранного диктора */
    const names = await p.$$eval('#matches .seller-tabs-v157 button', b => b.map(x => x.getAttribute('aria-label') || x.textContent).join('|'));
    check('«Кабинет продавца»: Спрос* · Предложения · Настройки (полные имена: Спрос для меня, Мои предложения)', tabs.join('|') === 'Спрос*|Предложения|Настройки' && names === 'Спрос для меня|Мои предложения|Настройки' && (await p.textContent('#matches h2')).trim() === 'Кабинет продавца', tabs);
    await p.click('#matches .seller-tabs-v157 [data-tab="settings"]');
    await p.waitForSelector('.overlay.show .seller-tabs-v157 [data-tab="settings"][aria-current="page"]', { timeout: 8000 }).catch(() => null);
    check('вкладка «Настройки» открывает окно кабинета с теми же вкладками', await p.locator('.overlay.show .seller-tabs-v157 [data-tab="settings"][aria-current="page"]').count() === 1);
    await p.click('.overlay.show .seller-tabs-v157 [data-tab="offers"]');
    await p.waitForFunction(() => mode === 'activity' && activityMode === 'offers', null, { timeout: 5000 }).catch(() => null);
    check('вкладка «Мои предложения» ведёт в «Мои дела → Предложения»', await p.evaluate(() => mode === 'activity' && activityMode === 'offers'));
    await p.evaluate(() => navigate('home'));
    check('плитка на главной называется «Заказ для компании»', /Заказ для компании/.test(await p.textContent('[data-line-v56="business"]')));

    // DES-07: шапка переписки — имя собеседника; отправка в одной строке с полем ввода.
    await p.evaluate(id => openChat(id), o1);
    await p.waitForSelector('.overlay.show .chat-head-v157', { timeout: 10000 }).catch(() => null);
    const chat = await p.evaluate(() => {
      const h = document.querySelector('.chat-head-v157'), send = document.querySelector('.chat-composer > .btn.primary-v56')?.getBoundingClientRect(), field = document.querySelector('.chat-composer textarea')?.getBoundingClientRect();
      return { head: h?.innerText.replace(/\s+/g, ' '), same: !!send && !!field && Math.abs(send.bottom - field.bottom) < 6 && send.left >= field.right, size: send && [Math.round(send.width), Math.round(send.height)] };
    });
    check('шапка переписки: «Вело Мастер», продавец', /Вело Мастер/.test(chat.head || '') && /продавец/.test(chat.head || ''), chat);
    check('кнопка отправки 44 px справа от поля, в той же строке', chat.same && chat.size?.join('x') === '44x44', chat);
    // Новый аудит, п. 438: клавиатура открыта (экран стал ниже, как на Android) — над перепиской остаются имя и товар
    // с ценой, последнее сообщение видно целиком; клавиатура закрылась — «Связаться» и совет снова на месте.
    // Это Chromium с касаниями: высота клавиатуры примерная, на настоящем телефоне не проверялось.
    S.admin(`set session_replication_role=replica; insert into public.messages (offer_id,sender_id,body) select '${o1}', case when g % 2 = 0 then '${s1.id}' else '${u.id}' end::uuid, 'Реплика '||g||': рама M, гарантия год, могу привезти завтра' from generate_series(1,12) g; set session_replication_role=origin`);
    await p.evaluate(id => loadMessages(id), o1);
    await p.waitForFunction(() => document.querySelectorAll('#chatMessages [data-chat-message-v37]').length >= 12 && !!document.querySelector('#modal .safe-v143'), null, { timeout: 10000 }).catch(() => null);
    const rows = () => p.evaluate(() => {
      const m = document.getElementById('modal'), seen = q => { const e = m.querySelector(q); return !!e && e.getClientRects().length > 0; }, sc = m.querySelector('.chat-scroll').getBoundingClientRect(), last = [...m.querySelectorAll('#chatMessages [data-chat-message-v37]')].at(-1)?.getBoundingClientRect();
      return { typing: m.classList.contains('is-typing'), buttons: seen('.chat-thread-heading-v36'), call: seen('.chat-thread-heading-v36 button'), safe: seen('.safe-v143'), name: seen('.chat-head-v157'), pin: seen('.chat-pin-v157'), scroll: Math.round(sc.height), vh: innerHeight, last: !!last && last.top >= sc.top - 1 && last.bottom <= sc.bottom + 1 };
    });
    const calm = await rows();
    await p.locator('#modal .chat-composer textarea[name=body]').tap();
    await p.setViewportSize({ width: 390, height: 450 });
    await p.waitForFunction(() => document.getElementById('modal').classList.contains('is-typing'), null, { timeout: 4000 }).catch(() => null);
    await p.waitForFunction(() => { const sc = document.querySelector('#modal .chat-scroll'); return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 2; }, null, { timeout: 4000 }).catch(() => null);
    const kb = await rows();
    check('клавиатура открыта: над перепиской только имя и товар с ценой', !calm.typing && calm.buttons && calm.safe && kb.typing && !kb.buttons && !kb.safe && kb.name && kb.pin, { calm, kb });
    check('клавиатура открыта: переписке — не меньше половины экрана, последнее сообщение видно целиком', kb.scroll >= kb.vh / 2 && kb.last, kb);
    // «Отправить» под пальцем: курсор ушёл из поля, а клавиатура ещё открыта — шапка не возвращается рывком.
    await p.evaluate(() => document.querySelector('#modal .chat-composer > .btn.primary-v56').focus());
    check('пока клавиатура открыта, шапка не дёргается от нажатия на кнопку', (await rows()).typing);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForFunction(() => !document.getElementById('modal').classList.contains('is-typing'), null, { timeout: 4000 }).catch(() => null);
    const back = await rows();
    check('клавиатура закрылась: «Связаться», «Обновить» и совет о мошенниках снова на месте', !back.typing && back.buttons && back.call && back.safe && back.pin, back);
    await p.evaluate(() => closeModal());

    // DES-06: сравнение начинается с вывода, цена — первой строкой.
    await p.evaluate(([r, a, b]) => { comparisonRequestId = r; comparisonOfferIds = new Set([a, b]); return openDetailedOfferComparison(); }, [rid, o1, o2]);
    await p.waitForSelector('.overlay.show .comparison-verdict-v157', { timeout: 10000 }).catch(() => null);
    const cmp = await p.evaluate(() => ({ verdict: document.querySelector('.comparison-verdict-v157')?.innerText.replace(/\s+/g, ' '), first: [...document.querySelectorAll('.comparison-overview-v53 tbody tr')].find(r => !r.hidden)?.querySelector('th')?.textContent }));
    check('вывод: «Дешевле всего» — 36 000 ₽, на 10% ниже бюджета; первым ответил Вело Мастер', /Дешевле всего/.test(cmp.verdict || '') && /36\s?000/.test(cmp.verdict || '') && /10%/.test(cmp.verdict || '') && /Первым ответил Вело Мастер/.test(cmp.verdict || ''), cmp);
    check('таблица сравнения начинается с цены', cmp.first === 'Цена предложения', cmp);
    await p.evaluate(() => closeModal());

    // DES-10: страница человека — заголовок окна с именем и строка доверия.
    await p.evaluate(id => openUserPage(id), s1.id);
    await p.waitForSelector('.overlay.show .trust-line-v157', { timeout: 10000 }).catch(() => null);
    const page = await p.evaluate(() => ({ title: document.getElementById('dialogTitleV138')?.textContent.trim(), trust: document.querySelector('.trust-line-v157')?.textContent }));
    check('страница продавца: заголовок — имя, строка доверия «Частное лицо · … · пока без сделок»', page.title === 'Вело Мастер' && /Частное лицо/.test(page.trust || '') && /сдел/.test(page.trust || ''), page);
    await p.evaluate(() => closeModal());
    await st.close?.();

    // DES-09: на широком экране страница желания в две колонки.
    const sd = await S.openBrowser(browser, { origin, startAs: u, desktop: true });
    const d = await sd.open();
    await d.waitForFunction(() => !!user); await d.evaluate(() => refreshAll());
    await d.evaluate(id => showRequest(id), rid);
    await d.waitForSelector('.overlay.show .wish-main-v157 .wish-offers-v132', { timeout: 10000 }).catch(() => null);
    const two = await d.evaluate(() => { const m = document.querySelector('.wish-main-v157').getBoundingClientRect(), s = document.querySelector('.wish-side-v157').getBoundingClientRect(); return { mw: Math.round(m.width), sw: Math.round(s.width), side: s.left > m.right, top: Math.abs(m.top - s.top) < 4 }; });
    check('десктоп: предложения слева, карточка желания справа', two.side && two.top && two.sw === 380 && two.mw > 600, two);
    // п. 438: на компьютере окно могли просто уменьшить — шапка переписки остаётся целой.
    await d.evaluate(id => openChat(id), o1);
    await d.waitForSelector('.overlay.show .chat-head-v157', { timeout: 10000 }).catch(() => null);
    await d.locator('#modal .chat-composer textarea[name=body]').focus();
    const wide = d.viewportSize();
    await d.setViewportSize({ width: wide.width, height: 480 });
    await d.waitForFunction(() => innerHeight === 480);
    const desk = await d.evaluate(() => ({ typing: document.getElementById('modal').classList.contains('is-typing'), buttons: document.querySelector('#modal .chat-thread-heading-v36').getClientRects().length > 0 }));
    check('компьютер: окно стало ниже — шапка переписки не сворачивается', !desk.typing && desk.buttons, desk);
    await d.setViewportSize(wide);
  } catch (e) { check('исключение: ' + (e.message || e).split('\n')[0], false); }
  await browser.close(); server.close();
  console.log(failed ? `\nНе пройдено: ${failed}` : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
