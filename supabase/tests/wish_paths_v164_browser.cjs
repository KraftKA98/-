// Аудит 119: путь покупателя от формы желания до выбора и аккаунта. Только локальный стенд.
// 805: отказ публикации и обрыв связи — причина целиком на экране у кнопки и через 5 секунд, одна, по-русски; «Повторить отправку»
//      отправляет сразу; правка формы убирает причину; вопрос к желанию и профиль — тоже без английских слов, пустое имя — «Укажи имя».
// 808: наличие видно в списке предложений и в «Сравнить» на телефоне и компьютере. 811: «С желанием» — «Другой вариант», «В бюджете», «Совпадает».
// 821: продавца зовём, только пока ответ примут. 823: после публикации под пустым полем нет «Распознали».
// 812: желание ждёт проверки — автор уже может исправить текст, правка остаётся скрытой и в очереди.
// 819: ответ на удаление аккаунта потерян — сайт проверяет, началось ли удаление, и не говорит «не удалось» про начатое.
// Запуск: STAND_DB=<база> STAND_PORT=9330 node supabase/tests/wish_paths_v164_browser.cjs   (ONLY=805 — одна часть, SHOTS=<папка> — снимки)
const S = require('./stand.cjs'), pw = require('playwright'), q = S.q;
(async () => {
  const port = Number(process.env.STAND_PORT || 9330), origin = 'http://localhost:' + port + '/', server = await S.serve(port), browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const n = Date.now() % 100000, buyer = S.addUser('wp1b' + n), seller = S.addUser('wp1s' + n), other = S.addUser('wp1o' + n);
  const calm = () => S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const raw = sql => S.admin('set session_replication_role=replica; ' + sql);
  const until = (p, fn, arg, ms = 9000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' }); };
  const open = async (who, width = 390, path = '', more = {}) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, desktop: width > 700, cookieChoice: 'necessary', ...more, context: { viewport: { width, height: width > 700 ? 768 : 844 }, ...(width > 700 ? {} : { isMobile: true, hasTouch: true }), ...(more.context || {}) } });
    const p = await st.open(path); p.st = st; p.setDefaultTimeout(9000);
    await until(p, x => typeof requests !== 'undefined' && requestsReadyV138 && (!x || (user && profile?.id === user.id)), !!who, 30000);
    return p;
  };
  const wish = (title, o = {}) => { calm(); return S.runAs(o.by || buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q((o.by || buyer).id)},${q(title)},${q(o.text || '')},${q(o.category || 'Электроника')},'Екатеринбург',${o.budget || 60000}) returning id`); };
  const offer = (who, request, price, text = 'Новый, гарантия год') => { calm(); return S.runAs(who, `insert into public.offers (request_id,seller_id,price,description) values (${q(request)},${q(who.id)},${price},${q(text)}) returning id`); };
  const M = '.overlay.show .modal', btn = (p, text) => p.locator(M + ' button:visible', { hasText: text }).last();
  const part = async (name, fn) => {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
    /* Предел новых желаний в сутки — на человека: желания прошлых частей уходят в прошлое, иначе полный прогон упирается в него. */
    calm(); raw(`update public.requests set status = 'closed', created_at = created_at - interval '3 days' where buyer_id in (${[buyer, seller, other].map(x => q(x.id)).join(',')})`);
    try { await fn(); } catch (e) { check(name + ' · сценарий дошёл до конца', false, String(e.stack).slice(0, 700)); }
    for (const c of browser.contexts()) await c.close();
  };
  /* Связь рвётся для запросов к базе и функциям: страница остаётся. */
  const cut = p => p.route(/\/(rest|functions)\/v1\//, r => r.abort('internetdisconnected')), mend = p => p.unroute(/\/(rest|functions)\/v1\//);
  const ENGLISH = /[A-Za-z]{4,}/;

  for (const width of [390, 1366]) await part('805', async () => {
    const p = await open(buyer, width);
    const form = async title => {
      await p.evaluate(() => openRequest()); await p.waitForSelector(M + ' form [name=title]');
      await p.fill(M + ' [name=title]', title); await p.selectOption(M + ' [name=categoryParent]', 'Другое'); await p.locator(M + ' [name=title]').blur();
      await btn(p, 'Далее: условия').click(); await p.fill(M + ' [name=budget]', '9000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
      await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm(); await p.click('#wishPublishConfirmV42');
    };
    /* причина: видна целиком, одна, рядом с кнопкой */
    const reason = () => p.evaluate(m => { const el = document.querySelector(m + ' [data-submit-feedback-v52]'); if (!el) return null; const r = el.getBoundingClientRect(), box = document.querySelector(m).getBoundingClientRect(), b = document.querySelector(m + ' form [type=submit]').getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.bottom - 6);
      return { text: el.textContent, seen: r.top >= Math.max(0, box.top) - 1 && r.bottom <= Math.min(innerHeight, box.bottom) + 1 && el.contains(top), gap: Math.round(b.top - r.bottom), button: document.querySelector(m + ' form [type=submit]').textContent,
        alerts: [...document.querySelectorAll(m + ' [role=alert]')].filter(x => x.checkVisibility() && x.textContent.trim()).length, toast: document.querySelector('#toast.show')?.textContent || '' }; }, M);
    const lasting = async () => { await p.waitForSelector(M + ' [data-submit-feedback-v52]:not([data-submit-feedback-v52=""])', { timeout: 25000 }); await p.evaluate(() => new Promise(done => setTimeout(done, 5000))); return reason(); };
    await form('Травматический пистолет без лицензии');
    let r = await lasting();
    check(`805 · ${width}: запрещённый товар — причина через 5 секунд целиком на экране, у кнопки, одна`, !!r && r.seen && /Публикацию нельзя разместить/.test(r.text) && r.gap >= 0 && r.gap < 420 && r.alerts === 1 && !r.toast, r);
    await shot(p, '805-reject-' + width);
    await p.fill(M + ' [name=budget]', '9100');
    check(`805 · ${width}: начал исправлять — причина ушла, кнопка снова «Проверить желание»`, await p.evaluate(m => !document.querySelector(m + ' [data-submit-feedback-v52]') && document.querySelector(m + ' form [type=submit]').textContent === 'Проверить желание', M), await reason());
    await p.evaluate(() => { closeModal(); }); await p.waitForSelector(M, { state: 'detached', timeout: 3000 }).catch(() => {});
    const title = 'Самокат ' + width + ' ' + n;
    await p.evaluate(() => { document.querySelector('#modal').replaceChildren(); });
    await p.reload(); await until(p, () => typeof requests !== 'undefined' && requestsReadyV138 && user && profile?.id === user.id, null, 30000);
    await p.evaluate(() => gimmiDrafts.remove('wish', user.id));
    await p.evaluate(() => openRequest()); await p.waitForSelector(M + ' form [name=title]');
    await p.fill(M + ' [name=title]', title); await p.selectOption(M + ' [name=categoryParent]', 'Другое'); await p.locator(M + ' [name=title]').blur();
    await btn(p, 'Далее: условия').click(); await p.fill(M + ' [name=budget]', '9000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
    await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm();
    await cut(p); await p.click('#wishPublishConfirmV42');
    r = await lasting();
    check(`805 · ${width}: нет связи — причина целиком на экране, без английских слов`, !!r && r.seen && r.gap >= 0 && /Нет связи/.test(r.text) && !ENGLISH.test(r.text) && r.alerts === 1 && r.button === 'Повторить отправку', r);
    await shot(p, '805-offline-' + width);
    await mend(p); await btn(p, 'Повторить отправку').click();
    check(`805 · ${width}: «Повторить отправку» отправляет сразу — желание одно, предпросмотра нет`, await until(p, t => document.querySelector('.overlay.show .modal h2')?.textContent.includes(t) && !document.querySelector('#wishPreviewV42'), title, 15000) && S.admin(`select count(*) from public.requests where title = ${q(title)}`) === '1', await reason());
    if (width === 390) {
      const w = wish('Вопросы ' + n, { by: other });
      await p.goto(origin + '?wish=' + w); await p.waitForSelector('[data-on-submit^="submitRequestQuestion"] textarea', { timeout: 20000 });
      await p.fill('[data-on-submit^="submitRequestQuestion"] textarea', 'Какой цвет подойдёт?'); await cut(p); await p.click('[data-on-submit^="submitRequestQuestion"] [type=submit]');
      const asked = await until(p, () => !!document.querySelector('[data-on-submit^="submitRequestQuestion"] [role=alert]').textContent, null, 20000), text = await p.textContent('[data-on-submit^="submitRequestQuestion"] [role=alert]');
      check('805 · вопрос к желанию без связи — по-русски', asked && /Нет связи/.test(text) && !ENGLISH.test(text), text);
      await mend(p); await p.evaluate(() => { closeModal(); });
      await p.evaluate(() => openEditProfile()); await p.waitForSelector(M + ' [name=name]'); await p.fill(M + ' [name=name]', '   '); await btn(p, 'Сохранить').click();
      check('805 · профиль с пустым именем — «Укажи имя» под полем, имя в базе прежнее', await until(p, () => document.querySelector('.overlay.show .modal .field-error-v54')?.textContent === 'Укажи имя', null, 4000) && S.admin(`select display_name from public.profiles where id = ${q(buyer.id)}`).trim().length > 1, await p.evaluate(m => document.querySelector(m).innerText, M));
      check('805 · сообщение базы про таблицу целиком переводится', await p.evaluate(() => gimmiCore.humanError('new row for relation "profiles" violates check constraint "profiles_display_name_check"')) === 'Проверь заполненные поля');
    }
    check(`805 · ${width}: ошибок страницы нет`, !p.st.pageErrors.length && !p.st.unhandled.length, p.st.pageErrors.concat(p.st.unhandled));
  });

  for (const width of [320, 390, 1366]) await part('808', async () => {
    const w = wish('Стиральная машина ' + width + ' ' + n, { category: 'Бытовая техника', budget: 30000 }), third = S.addUser('wp1t' + width + n), plain = S.addUser('wp1p' + width + n);
    // 897: при известных полных итогах метка должна остаться у ожидаемого товара; самовывоз не задаёт наличие, состояние или срок.
    const pickup = text => 'Условия предложения:\nПолучение товара: Самовывоз\n\n' + text;
    const later = offer(seller, w, 21000, pickup('Узкая, новая, с документами')), here = offer(other, w, 24000, pickup('Такая же, забрать можно сегодня')), order = offer(third, w, 25000, pickup('Привезу под заказ со склада')), none = offer(plain, w, 26000, pickup('Хорошая машина, пишите'));
    // DEV-001: дата поступления — через 20 дней от сегодня в базе. «20 января следующего года» с 1 по 19 января дальше года, и сервер её не принимает.
    const due = S.admin('select current_date + 20'), dueText = new Date(due + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const set = (who, id, data) => S.rpc(who, 'gimi_offer_availability_v119', { p_action: 'set', p_data: { offer_id: id, revision: 0, ...data } });
    set(seller, later, { status: 'expected', expected_from: due, expected_to: due }); set(other, here, { status: 'in_stock' }); set(third, order, { status: 'to_order' });
    const p = await open(buyer, width, '?wish=' + w);
    const row = id => p.evaluate(x => { const el = document.querySelector(`.g-room-list [data-offer="${x}"], .g-room-rows [data-offer="${x}"]`), t = el?.querySelector('.g-room-terms'); if (!t) return null; const range = document.createRange(), node = t.firstChild, text = t.textContent, end = text.indexOf(' · ') < 0 ? text.length : text.indexOf(' · '); range.setStart(node, 0); range.setEnd(node, end); const r = range.getBoundingClientRect(), b = t.getBoundingClientRect(); return { text: text.replace(/\u00A0/g, ' '), whole: r.right <= b.right + 1 && b.right <= innerWidth }; }, id);
    await until(p, x => /ожидается/.test(document.querySelector(`.g-room-rows [data-offer="${x}"] .g-room-terms`)?.textContent || ''), later, 15000);
    const rows = [await row(later), await row(here), await row(order), await row(none)];
    check(`808 · ${width}: в списке — «ожидается с ${dueText}», «в наличии», «под заказ», целиком; «Условия не указаны» только без наличия, состояния и срока`, !!rows[0] && new RegExp('^ожидается с ' + dueText + '( \\d{4})?$').test(rows[0].text) && rows[1]?.text === 'в наличии' && rows[2]?.text === 'под заказ' && rows[3]?.text === 'Условия не указаны' && rows.every(x => x.whole), rows);
    check(`808, 897 · ${width}: при всех известных итогах метка «Дешевле всех» только у ожидаемого`, await p.evaluate(x => { const winners = [...document.querySelectorAll('.g-room-row')].filter(el => /Дешевле всех/.test(el.textContent)); return winners.length === 1 && winners[0].dataset.offer === x; }, later));
    await p.evaluate(() => document.querySelector('.g-room-list')?.scrollIntoView()); await shot(p, '808-list-' + width);
    await p.locator('[data-action="room-view"][data-view="cmp"]').click();
    const cmp = await p.waitForSelector('.g-room-cmp :is(table, .g-room-lines li)').then(() => p.evaluate(() => { const row = [...document.querySelectorAll('.g-room-table tr')].find(x => x.querySelector('th')?.textContent === 'Наличие'); return row ? [...row.querySelectorAll('td')].map(x => x.textContent.replace(/\u00A0/g, ' ')) : [...document.querySelectorAll('.g-room-line small')].map(x => x.textContent.replace(/\u00A0/g, ' ')); }));
    check(`808 · ${width}: в «Сравнить» наличие есть у всех, кто его указал`, cmp.some(x => x.toLowerCase().startsWith('ожидается с ' + dueText)) && cmp.some(x => /^в наличии/i.test(x)) && cmp.some(x => /^под заказ/i.test(x)) && (width < 901 || cmp.includes('Уточнить')), cmp);
    check(`808 · ${width}: страница не шире экрана`, await p.evaluate(() => document.querySelector('.overlay.show .modal').scrollWidth <= innerWidth + 1));
    await shot(p, '808-compare-' + width);
    if (width === 1366) {
      /* продавец сменил наличие — открытая страница после обновления показывает новое */
      const now = S.rpc(seller, 'gimi_offer_availability_v119', { p_action: 'get', p_data: { offer_ids: [later] } }).items[0];
      set(seller, later, { status: 'in_stock', revision: now.revision });
      await p.reload(); await until(p, x => /в наличии/.test(document.querySelector(`.g-room-rows [data-offer="${x}"] .g-room-terms`)?.textContent || ''), later, 15000);
      check('808 · товар поступил — в списке «в наличии»', (await row(later))?.text === 'в наличии', await row(later));
    }
    check(`808 · ${width}: ошибок страницы нет`, !p.st.pageErrors.length && !p.st.unhandled.length, p.st.pageErrors.concat(p.st.unhandled));
  });

  await part('811', async () => {
    const third = S.addUser('wp1u' + n), cells = async (id, w) => { const p = await open(buyer, 1366, '?wish=' + w); await p.locator('[data-action="room-view"][data-view="cmp"]').click(); await p.waitForSelector('.g-room-table'); await until(p, () => [...document.querySelectorAll('.g-room-table tr')].find(x => x.querySelector('th')?.textContent === 'С желанием')?.querySelectorAll('td').length > 1);
      const got = await p.evaluate(() => { const t = document.querySelector('.g-room-table'), row = [...t.querySelectorAll('tr')].find(x => x.querySelector('th')?.textContent === 'С желанием').querySelectorAll('td'); return Object.fromEntries([...t.querySelectorAll('thead [data-offer]')].map((x, i) => [x.dataset.offer, row[i].innerText])); }); await shot(p, '811-' + id); return got; };
    const w = wish('Узкая стиральная машина Bosch ' + n, { category: 'Бытовая техника', budget: 30000 }), alt = offer(seller, w, 21000, 'Candy, 60 см, б/у'), near = offer(other, w, 27000, 'Bosch узкая, новая, в упаковке'), dear = offer(third, w, 40000, 'Bosch новая, дороже');
    raw(`update public.offers set is_alternative = true, alternative_diff = 'Другой бренд, ширина 60 см, б/у' where id = ${q(alt)}`);
    const a = await cells('plain', w);
    check('811 · отмечено «другой вариант» — так и написано, с пояснением продавца', a[alt] === 'Другой вариант\nДругой бренд, ширина 60 см, б/у', a);
    check('811 · сверили только цену — «В бюджете»; дороже бюджета — «Есть отличия»', a[near] === 'В бюджете' && a[dear] === 'Есть отличия', a);
    const w2 = wish('Стиральная машина ' + n, { category: 'Бытовая техника', budget: 30000, text: 'Состояние: Новое\n\nНужна к выходным' }), same = offer(seller, w2, 25000, 'Условия предложения:\nСостояние товара: Новое\n\nМашина в упаковке'), vague = offer(other, w2, 26000, 'Есть машина, пишите');
    const b = await cells('fields', w2);
    check('811 · сошлось состояние — «Совпадает»; продавец его не назвал — «Нужно уточнить»', b[same] === 'Совпадает' && b[vague] === 'Нужно уточнить', b);
  });

  for (const width of [390, 1366]) await part('821', async () => {
    const CALL = 'Знаешь, кто может это продать?', live = wish('Обычное желание ' + width + n), late = wish('Срок вышел ' + width + n), trade = wish('Торги прошли ' + width + n);
    S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: trade, p_hours: 24, p_min_step: 500 });
    raw(`update hochu_auction_private.auctions set starts_at = now() - interval '2 days', ends_at = now() - interval '1 hour' where request_id = ${q(trade)}; update public.requests set created_at = now() - interval '40 days', expires_at = now() - interval '1 hour' where id = ${q(late)}`);
    const p = await open(buyer, width), see = async id => { await p.evaluate(x => showRequest(x), id); await until(p, x => document.querySelector(`.overlay.show [data-views-v143="${x}"]`), id, 12000); return p.evaluate(m => document.querySelector(m).innerText, M); };
    check(`821 · ${width}: обычное открытое желание — продавца зовём`, (await see(live)).includes(CALL));
    const ended = await see(trade); check(`821 · ${width}: торги завершены — не зовём`, !ended.includes(CALL) && /Торги завершены|не принимаются/.test(ended), ended.slice(0, 500));
    await shot(p, '821-ended-' + width);
    const gone = await see(late); check(`821 · ${width}: срок вышел — не зовём, предлагаем «Да, ищу»`, !gone.includes(CALL) && gone.includes('Да, ищу'), gone.slice(0, 500));
    calm(); await btn(p, 'Да, ищу').click();
    check(`821 · ${width}: продлил — строка вернулась`, await until(p, x => document.querySelector('.overlay.show .modal')?.innerText.includes(x), CALL, 15000), (await p.evaluate(m => document.querySelector(m)?.innerText, M) || '').slice(0, 500));
  });

  await part('823', async () => {
    const p = await open(buyer, 390); await p.evaluate(() => gimmiDrafts.remove('wish', user.id));
    await p.fill('#wishInputV64', 'Кофемашину до 40 тысяч');
    check('823 · при вводе под полем — «Распознали»', await until(p, () => /Распознали/.test(document.getElementById('wishParsedV72')?.textContent || '')));
    await p.press('#wishInputV64', 'Enter'); await p.waitForSelector(M + ' form [name=title]');
    await btn(p, 'Далее: условия').click(); if (!(await p.inputValue(M + ' [name=budget]'))) await p.fill(M + ' [name=budget]', '40000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
    await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm(); await p.click('#wishPublishConfirmV42');
    await until(p, () => !!document.querySelector('[data-published-v158]'), null, 20000); await p.evaluate(() => closeModal());
    check('823 · после публикации поле пустое и подсказки нет', await p.evaluate(() => document.getElementById('wishInputV64').value === '' && document.getElementById('wishParsedV72').textContent === ''), await p.textContent('#wishParsedV72'));
    await p.fill('#wishInputV64', 'Кофемашину до 40 тысяч');
    check('823 · новый такой же запрос снова распознаётся', await until(p, () => /40\s?000/.test(document.getElementById('wishParsedV72').textContent)));
    await shot(p, '823-home');
  });

  for (const width of [390, 1366]) await part('812', async () => {
    const p = await open(buyer, width), title = 'Шкаф угловой ' + width + ' ' + n, text = 'Белый, звони на 8 912 345-67-89';
    await p.evaluate(() => gimmiDrafts.remove('wish', user.id)); await p.evaluate(() => openRequest()); await p.waitForSelector(M + ' form [name=title]');
    await p.fill(M + ' [name=title]', title); await p.selectOption(M + ' [name=categoryParent]', 'Другое'); await p.locator(M + ' [name=title]').blur();
    await btn(p, 'Далее: условия').click(); await p.fill(M + ' [name=budget]', '15000'); await p.fill(M + ' [name=city]', 'Екатеринбург');
    await p.evaluate(([m, t]) => { const f = document.querySelector(m + ' form [name=description]'); f.value = t; f.dispatchEvent(new Event('input', { bubbles: true })); }, [M, text]);
    await btn(p, 'Проверить желание').click(); await p.waitForSelector('#wishPublishConfirmV42'); calm(); await p.click('#wishPublishConfirmV42');
    const state = () => S.admin(`select r.id || '|' || r.is_hidden || '|' || q.status || '|' || r.description from requests r join gimmi_v151_safety.queue q on q.request_id = r.id where r.title = ${q(title)}`).trim();
    await until(p, () => /Исправить|Уточнить желание/.test(document.querySelector('.overlay.show .modal')?.innerText || ''), null, 20000);
    const id = state().split('|')[0];
    check(`812 · ${width}: желание с телефоном ждёт проверки и скрыто`, state().includes('|true|pending|') && state().includes('345-67-89'), state());
    await shot(p, '812-sent-' + width);
    await p.evaluate(() => closeModal()); await p.evaluate(x => showRequest(x), id);
    const fix = p.locator('#modal .safety-hold-v151 [data-action="wish-fix"]'); await fix.waitFor();
    check(`812 · ${width}: у ждущего — кнопка «Исправить» до решения модератора`, (await fix.innerText()).trim() === 'Исправить' && /На проверке/.test(await p.innerText('#modal .safety-hold-v151')), await p.innerText('#modal .safety-hold-v151'));
    await shot(p, '812-pending-' + width); await fix.click(); await p.waitForSelector('#modal form [name=title]');
    check(`812 · ${width}: правка открылась с прежним текстом`, await p.evaluate(([t, d]) => { const f = document.querySelector('#modal form').elements; return f.title.value === t && f.description.value.includes(d); }, [title, '345-67-89']));
    await p.evaluate(() => { const f = document.querySelector('#modal form'); f.elements.description.value = 'Белый, с зеркалом'; f.requestSubmit(); });
    check(`812 · ${width}: исправленное осталось скрытым и в очереди, новый текст записан`, await (async () => { for (let i = 0; i < 60; i++) { const x = state(); if (/зеркал/.test(x)) return /\|true\|pending\|/.test(x) && !/345/.test(x); await p.evaluate(() => new Promise(r => setTimeout(r, 200))); } return false; })(), state());
    check(`812 · ${width}: продавец его пока не видит`, S.runAs(seller, `select count(*) from requests where id = ${q(id)}`).trim() === '0');
  });

  /* Серверная функция удаления — её настоящий ход (delete-core.mjs) на базе стенда. */
  const crypto = require('node:crypto'), { runDeletion } = await import('../functions/hochu-delete-account-v31/delete-core.mjs');
  const worker = (a, d = {}) => { const r = S.admin(`set role service_role; select public.hochu_delete_worker_v31(${q(a)},${q(JSON.stringify(d))}::jsonb)`); return r ? JSON.parse(r) : null; };
  const finish = () => runDeletion({ rpc: async (a, d) => worker(a, d), removeFiles: async (b, names) => { S.admin(`set session_replication_role=replica; delete from storage.objects where bucket_id=${q(b)} and name in (${names.map(q).join(',')})`); }, removeUser: async id => { S.admin(`delete from auth.users where id=${q(id)}`); return { ok: true }; }, log: () => {} });
  const jobs = who => Number(S.admin(`select count(*) from hochu_deletion_private.jobs where user_id = ${q(who.id)}`));
  /* mode: never — запрос не дошёл; lost — дошёл, ответ потерян один раз; mute — ответа нет ни разу */
  const deletion = async (p, who, mode) => {
    const seenOps = []; let first = true;
    await p.route(/\/functions\/v1\/hochu-delete-account-v31/, async r => {
      const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
      const b = r.request().postDataJSON(), j = (status, x) => r.fulfill({ status, headers: h, contentType: 'application/json', body: JSON.stringify(x) }); seenOps.push(b.op);
      if (b.op === 'status') return j(200, JSON.parse(S.admin(`set role anon; select public.hochu_delete_status_v31(${q(b.id)},${q(b.token)})`) || 'null'));
      if (mode === 'never') return r.abort('internetdisconnected');
      if (b.password !== 'correct') return j(403, { error: 'Не удалось подтвердить пароль. Проверь пароль или подтверди вход другим способом.' });
      const token = crypto.randomBytes(32).toString('hex'), job = worker('begin', { user_id: who.id, token });
      if (mode === 'mute' || first) { first = false; return r.abort('connectionreset'); }
      return j(200, { accepted: true, id: job.id, token });
    });
    return seenOps;
  };
  const ask = async (p, password = 'correct') => {
    await p.evaluate(() => { closeModal(); openAccountDeletionV31(); }); await p.waitForSelector('[data-account-delete-form-v31], #modal form [name=confirmation]');
    await p.fill('#modal form [name=password]', password); await p.fill('#modal form [name=confirmation]', 'УДАЛИТЬ'); await p.check('#modal form [name=understood]'); await p.click('#modal form [type=submit]');
  };
  const modal = p => p.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\s+/g, ' ') || '');
  const says = (p, re, ms = 15000) => until(p, x => new RegExp(x).test(document.querySelector('.overlay.show .modal')?.innerText || ''), re.source, ms);
  for (const width of [390, 1366]) await part('819', async () => {
    S.admin('delete from hochu_deletion_private.jobs'); // заявки прошлой части не занимают очередь
    const who = S.addUser('wp1del' + width + n), p = await open(who, width);
    const ownWish = wish('Удаление и история ' + width + n, { by: who });
    offer(seller, ownWish, 32000);
    await p.evaluate(async id => { await refreshAll(); showRequest(id); }, ownWish);
    await p.waitForFunction(id => Object.keys(JSON.parse(localStorage.getItem('gimmi-room-changes') || '{}')).some(k => k === user.id + ':' + id), ownWish);
    const unrelated = other.id + ':example';
    const before = await p.evaluate(key => {
      for (const [k,v] of [['gimmi-room-changes',{offers:{}}],['gimmi-room-seen-v164',[]]]) {
        const data = JSON.parse(localStorage.getItem(k) || '{}'); data[key] = v; localStorage.setItem(k, JSON.stringify(data));
      }
      localStorage.setItem('gimmi_hidden_v164', JSON.stringify({u:user.id,h:[],b:[],c:[]}));
      localStorage.setItem('hochu_favorites_' + user.id, '[]');
      sessionStorage.setItem('gimi_context_v57_' + user.id, '{}');
      return localStorage.getItem('gimmi_cookie_choice');
    }, unrelated);
    let ops = await deletion(p, who, 'never'); await ask(p);
    check(`819 · ${width}: обрыв — «Удаление могло уже начаться. Проверяем…», а не «не удалось»`, await says(p, /Связь оборвалась\. Удаление могло уже начаться\. Проверяем…/), await modal(p));
    await shot(p, '819-check-' + width);
    check(`819 · ${width}: запрос не дошёл — «Удаление не началось», заявки нет, человек в аккаунте`, await says(p, /Удаление не началось/, 25000) && jobs(who) === 0 && await p.evaluate(() => !!user && !document.querySelector('#modal form [type=submit]').disabled), await modal(p));
    check(`977 · ${width}: при неподтверждённом удалении история ещё доступна`, await p.evaluate(id => ['gimmi-room-changes','gimmi-room-seen-v164'].every(k => localStorage.getItem(k)?.includes(id)), who.id));
    await p.unroute(/\/functions\/v1\/hochu-delete-account-v31/); ops = await deletion(p, who, 'lost'); await ask(p, 'wrong');
    check(`819 · ${width}: неверный пароль — прежний понятный отказ, без проверки`, await says(p, /Не удалось подтвердить пароль/) && jobs(who) === 0, await modal(p));
    await ask(p);
    check(`819 · ${width}: заявка принята, ответ потерян — показан ход удаления, заявка одна`, await says(p, /Фоновая обработка продолжится/, 25000) && jobs(who) === 1 && await p.evaluate(() => !user && !!localStorage.getItem('hochu_deletion_receipt_v31')), [await modal(p), jobs(who), ops]);
    check(`819 · ${width}: слов «Не удалось» нет`, !/Не удалось/.test(await modal(p)), await modal(p));
    await shot(p, '819-progress-' + width);
    for (let i = 0; i < 6 && S.admin(`select count(*) from auth.users where id = ${q(who.id)}`).trim() !== '0'; i++) await finish(); await p.reload();
    check(`819 · ${width}: сервер закончил — сайт говорит, что аккаунт удалён`, await says(p, /Аккаунт и связанные данные удалены/, 25000) && S.admin(`select count(*) from auth.users where id = ${q(who.id)}`).trim() === '0', await modal(p));
    const history = await p.evaluate(({id,unrelated}) => ({
      deleted: ['gimmi-room-changes','gimmi-room-seen-v164','gimmi_hidden_v164'].some(k => localStorage.getItem(k)?.includes(id)) || localStorage.getItem('hochu_favorites_' + id) !== null || sessionStorage.getItem('gimi_context_v57_' + id) !== null,
      other: ['gimmi-room-changes','gimmi-room-seen-v164'].every(k => unrelated in JSON.parse(localStorage.getItem(k) || '{}')),
      cookie: localStorage.getItem('gimmi_cookie_choice')
    }), {id:who.id, unrelated});
    check(`977 · ${width}: после удаления и перезагрузки история удалённого исчезла, чужая история и выбор cookie сохранены`, !history.deleted && history.other && history.cookie === before, history);
    /* заявку оставили на другом устройстве: здесь сайт открыт заново */
    const two = S.addUser('wp1det' + width + n), other2 = await open(two, width); await deletion(other2, two, 'mute');
    worker('begin', { user_id: two.id, token: crypto.randomBytes(32).toString('hex') }); await other2.reload();
    check(`819 · ${width}: открыл сайт, а аккаунт удаляется, — об этом и сказано, без общих ошибок`, await says(other2, /Удаление аккаунта уже идёт/, 25000) && await until(other2, () => !user && !document.querySelector('#toast.show') && !/Не удалось|не загруз/i.test(document.body.innerText)), [await modal(other2), await other2.evaluate(() => [!!user, document.querySelector('#toast.show')?.textContent, document.body.innerText.match(/.{0,60}(Не удалось|не загруз).{0,80}/gi)])]);
    await shot(other2, '819-elsewhere-' + width);
    /* ограниченный модератором аккаунт — не удаляемый */
    const three = S.addUser('wp1sus' + width + n); S.admin(`insert into hochu_suspensions(user_id, reason) values (${q(three.id)}, 'Нарушение правил')`);
    const third = await open(three, width); await S.settle(third, 4000, 500);
    check(`819 · ${width}: ограниченному аккаунту не говорим, что он удаляется`, !/удаля/.test(await modal(third)) && await third.evaluate(() => !!user), await modal(third));
  });

  await browser.close(); server.close();
  console.log('wish_paths_v164: ' + (failed ? 'не пройдено ' + failed : 'всё пройдено'));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
