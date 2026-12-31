// ГИММИ 164 (новый аудит, пп. 475, 473, 609, 611): кнопка у каждого уведомления, уведомления о решениях, время словами.
// 1) Запись с видом и номером объекта получает кнопку из таблицы notice-go-v164.js: жалоба, приглашение, запрос контактов, встреча.
// 2) Объекта больше нет — «Уже неактуально», запись гасится. Прежняя запись без вида открывается как раньше.
// 3) Нажатие на уведомление в телефоне (адрес ?notice=…) открывает тот же экран, что кнопка в колокольчике.
// 4) Приглашение в команду и запрос контактов: ответ из уведомления записывается в базе, вторая сторона получает уведомление.
// 5) Время — «вчера, 11:28», точное — в подсказке; заголовок группы называет товар.
// Только локальный стенд. Снимки: node supabase/tests/notice_go_v164_browser.cjs [папка]
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path');
const SHOTS = process.argv[2] || process.env.SHOTS || '';
(async () => {
  const port = Number(process.env.STAND_PORT || 12410), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, buyer = S.addUser('ng1b' + n), owner = S.addUser('ng1o' + n), worker = S.addUser('ng1w' + n);
  const one = sql => S.admin(sql).trim().split('\n').pop();
  const wish = one(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
    values (${q(buyer.id)},'Городской велосипед','Описание','Спорт','Екатеринбург',55900,now()+interval '10 days','open') returning id`);
  const shop = one(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner.id)}, 'ВелоДом', ${q('https://example.test/ng' + n)}, 'Екатеринбург') returning id`);
  const offer = one(`set session_replication_role=replica; insert into public.offers (request_id,seller_id,price,description) values (${q(wish)},${q(owner.id)},54000,'Есть в наличии') returning id`);
  const report = one(`set session_replication_role=replica; insert into public.hochu_reports (reporter_id,target_type,target_id,reason,details,status,created_at) values (${q(buyer.id)},'offer',${q(offer)},'spam','',
    'new', now()-interval '1 day') returning id`);
  const note = (who, title, body, kind, ref, rid, at = '1 minute', subject) => one(`set session_replication_role=replica; insert into public.notifications (recipient_id,title,body,kind,ref,request_id,subject,created_at)
    values (${q(who.id)},${q(title)},${q(body)},${kind ? q(kind) : 'null'},${ref ? q(ref) : 'null'},${rid ? q(rid) : 'null'},${subject ? q(subject) : 'null'},now()-interval '${at}') returning id`);
  S.admin(`insert into hochu_social_private.lead_access (shop_id, request_id) values (${q(shop)}, ${q(wish)})`);
  const gone = one('select gen_random_uuid()'), hidden = one('select gen_random_uuid()');
  const nReport = note(buyer, 'Мы проверили твою жалобу', 'Жалоба рассмотрена.', 'reported', report, null, '2 minutes');
  const nSeat = note(buyer, 'Освободилось место', '«Настолки в субботу»: освободилось место.', 'seat', gone, null, '3 minutes');
  const nContact = note(buyer, 'Магазин просит твои контакты', '«ВелоДом» хочет связаться с тобой по этому желанию.', 'contact', shop, wish, '4 minutes');
  const nOld = note(buyer, 'Подходящая заявка', 'Старая запись без вида', null, null, wish, '24 hours');
  const nSubject = note(buyer, 'Заказ отправлен', 'Продавец передал заказ в доставку.', 'pro', null, hidden, '5 minutes', 'Палатка на троих');
  // Настоящее приглашение: владелец зовёт сотрудника — запись делает база.
  S.admin(`update auth.users set created_at = now() - interval '90 days' where id in (${q(owner.id)},${q(worker.id)},${q(buyer.id)})`);
  S.admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner.id)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде')`);
  S.runAs(owner, `select public.hochu_social_v27('team_invite', ${q(JSON.stringify({ shop_id: shop, user_id: worker.id, role: 'manager' }))}::jsonb)`);
  S.admin('select gimmi_outbox.drain()');
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const ready = p => p.waitForFunction(() => typeof user !== 'undefined' && !!user && typeof notifications !== 'undefined', null, { timeout: 20000 });
  const settle = p => S.settle(p, 12000, 900);
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  /* Группа с несколькими событиями свёрнута: раскрываем, чтобы видеть кнопки. */
  const open = p => p.evaluate(() => { for (const d of document.querySelectorAll('#notificationsList details')) d.open = true; });
  const bell = async p => { await p.evaluate(() => openNotificationsV36()); await p.waitForFunction(() => !document.querySelector('#notificationsList [data-notice-go]') && !!document.querySelector('#notificationsList article'), null, { timeout: 10000 }).catch(() => null); await settle(p); await open(p); };
  const card = (p, id) => p.evaluate(id => { const b = document.querySelector(`#notificationsList [data-id="${id}"]`), a = b?.closest('article'); return a ? { buttons: [...a.querySelectorAll('.notice-acts-v164 button')].map(x => x.textContent.trim()), text: a.innerText, read: a.classList.contains('read') } : null; }, id);
  const modalText = p => p.evaluate(() => (document.getElementById('overlay').classList.contains('show') ? document.getElementById('modal').innerText : ''));
  try {
    /* ---------- покупатель: колокольчик ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }), p = await st.open(); await ready(p); await settle(p);
    await bell(p); await shot(p, 'bell-phone');
    let c = await card(p, nReport);
    check('итог жалобы: кнопка «Посмотреть жалобу»', c?.buttons.join() === 'Посмотреть жалобу', c);
    c = await card(p, nContact);
    check('запрос контактов: «Показать» и «Не показывать»', c?.buttons.join() === 'Показать,Не показывать', c);
    c = await card(p, nSeat);
    check('освободилось место: «Занять место»', c?.buttons.join() === 'Занять место', c);
    const old = await p.evaluate(id => { const a = [...document.querySelectorAll('#notificationsList article')].find(x => /Старая запись без вида/.test(x.innerText)), t = a?.querySelector('time'); return a ? { buttons: [...a.querySelectorAll('.notice-acts-v164 button')].map(x => x.textContent.trim()), time: t?.innerText, title: t?.title, stamp: t?.dateTime } : null; }, nOld);
    check('прежняя запись без вида — кнопка как раньше', old?.buttons.join() === 'Открыть желание', old);
    check('время словами: «вчера, ЧЧ:ММ», без секунд', /^вчера, \d{2}:\d{2}$/.test(old?.time || ''), old);
    check('точное время — в подсказке', /^\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}:\d{2}$/.test(old?.title || '') && !Number.isNaN(Date.parse(old?.stamp)), old);
    const heads = await p.evaluate(() => [...document.querySelectorAll('#notificationsList .notice-title-v164')].map(x => x.innerText.trim()));
    check('заголовок группы называет товар: из желания и из записи', heads.includes('Городской велосипед') && heads.includes('Палатка на троих'), heads);
    check('старого вида даты «ДД.ММ.ГГГГ, ЧЧ:ММ:СС» в ленте нет', !/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/.test(await p.evaluate(() => document.getElementById('notificationsList').innerText)), '');
    /* удалённая встреча */
    await p.locator(`#notificationsList [data-notice="${nSeat}"]`).click(); // п. 494: открывает вся строка
    await p.waitForFunction(() => /Уже неактуально/.test(document.getElementById('notificationsList')?.innerText || ''), null, { timeout: 10000 }).catch(() => null); await settle(p); await open(p);
    const seat = await p.evaluate(() => { const a = [...document.querySelectorAll('#notificationsList article')].find(x => /Освободилось место/.test(x.innerText)); return a ? { text: a.innerText, buttons: a.querySelectorAll('.notice-acts-v164 button').length } : null; });
    check('встречи больше нет: «Уже неактуально» вместо кнопки', /Уже неактуально/.test(seat?.text || '') && seat.buttons === 0, seat);
    check('…и запись погашена в базе', one(`select (read_at is not null)::text from public.notifications where id=${q(nSeat)}`) === 'true', '');
    /* жалоба */
    await p.locator(`#notificationsList [data-notice="${nReport}"]`).click(); // п. 494: открывает вся строка
    await p.waitForFunction(() => /Жалоба отправлена/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 10000 }).catch(() => null); await settle(p); await shot(p, 'report-phone');
    let text = await modalText(p);
    check('«Посмотреть жалобу»: состояние и день отправки по-русски', /Жалоба отправлена вчера, \d{2}:\d{2} — ждёт проверки модератором/.test(text) && !/new|pending/.test(text), text.slice(0, 300));
    /* Аудит 116, п. 706: открытая жалоба уже есть — форма предлагает дополнить её, напечатанное не теряется */
    await p.evaluate(async id => {
      await gimmiCore.lazy('reports-v158.js', () => window.gimmiReportsV158);
      gimmiReportsV158.open('offer', id, null);
      document.querySelector('[data-report-v158] [name=details]').value = 'Сегодня просит предоплату';
    }, offer);
    const moreForm = p.locator('#modal [data-report-more]');
    await moreForm.waitFor({ timeout: 10000 }).catch(() => null); await shot(p, 'report-more-phone');
    const reportStamp = one(`select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from public.hochu_reports where id = ${q(report)}`);
    const reportDay = await p.evaluate(stamp => { const d = new Date(stamp); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); }, reportStamp);
    check('повторная жалоба: «Твоя жалоба от … ждёт проверки», текст на месте', (await moreForm.innerText().catch(() => '')).includes(`Твоя жалоба от ${reportDay} ждёт проверки`) && await moreForm.locator('[name=details]').inputValue() === 'Сегодня просит предоплату', await moreForm.innerText().catch(() => ''));
    await moreForm.locator('[name=reason]').selectOption('prepay');
    await moreForm.locator('[type=submit]').click();
    await p.waitForFunction(() => /Жалоба дополнена/.test(document.querySelector('[data-report-more]')?.innerText || ''), null, { timeout: 10000 }).catch(() => null);
    check('дополнение записано в ту же жалобу, второй нет', one(`select count(*)||'|'||bool_and(reason='prepay' and details like '%Дополнение%Сегодня просит предоплату') from public.hochu_reports where reporter_id=${q(buyer.id)} and target_id=${q(offer)}`) === '1|true', '');
    /* жалоба из карточки: прежняя рассмотрена — обычная форма, новая записывается; потом — снова «Дополнить» */
    S.admin(`set session_replication_role=replica; insert into public.hochu_reports(reporter_id,target_type,target_id,reason,details,status,reviewed_at,created_at) values (${q(buyer.id)},'seller',${q(owner.id)},'spam','Долго отвечают','dismissed',now()-interval '39 days',now()-interval '40 days'); set session_replication_role=origin`);
    const mine = () => p.waitForFunction(() => document.querySelector('#modal [data-report-more]'), null, { timeout: 4000 }).then(() => true, () => false);
    await p.evaluate(id => openReport('seller', id), owner.id);
    check('прежняя жалоба рассмотрена: открывается обычная форма', !(await mine()) && await p.locator('#modal form select[name=reason] option[value=underage]').count() === 1, '');
    await p.fill('#modal form [name=details]', 'Просит предоплату на карту'); await p.locator('#modal form .btn.warn').click();
    await p.waitForFunction(() => !document.querySelector('#modal form [name=details]'), null, { timeout: 10000 }).catch(() => null);
    check('новая жалоба на того же продавца записана рядом с прежней', one(`select string_agg(status,',' order by created_at) from public.hochu_reports where reporter_id=${q(buyer.id)} and target_id=${q(owner.id)}`) === 'dismissed,new', '');
    await p.evaluate(id => openReport('seller', id), owner.id);
    check('…а повторное нажатие предлагает дополнить', await mine(), ''); await shot(p, 'report-more-card');
    /* запрос контактов: ответ из уведомления */
    await p.evaluate(() => closeModal()); await bell(p);
    await p.locator(`#notificationsList [data-action="notice-answer"][data-id="${nContact}"]`).nth(1).click();
    await p.waitForFunction(id => !!notifications.find(x => x.id === id)?.read_at, nContact, { timeout: 10000 }).catch(() => null); await settle(p);
    c = await p.evaluate(id => notifications.find(x => x.id === id), nContact);
    check('«Не показывать»: ответ записан в базе, запись погашена', !!c.read_at && one(`select contact_status from hochu_social_private.lead_access where shop_id=${q(shop)} and request_id=${q(wish)}`) === 'declined', c);
    await open(p); c = await card(p, nContact);
    check('после ответа — одна кнопка «Открыть запросы магазинов»', c?.buttons.join() === 'Открыть запросы магазинов', c);
    S.admin('select gimmi_outbox.drain()');
    check('магазин получил ответ: «Покупатель не стал показывать контакты»', one(`select count(*) from public.notifications where recipient_id=${q(owner.id)} and title='Покупатель не стал показывать контакты' and kind='lead'`) === '1', '');
    check('ошибок страницы у покупателя нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- нажали раньше, чем догрузилась таблица видов ---------- */
    S.admin(`update public.notifications set read_at = null where id = ${q(nReport)}`);
    const isRead = () => one(`select (read_at is not null)::text from public.notifications where id=${q(nReport)}`);
    st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }); let mode = 'fail', asked = 0;
    await st.ctx.route(/notice-go-v164/, async route => { asked++; if (mode === 'fail') return route.abort(); await new Promise(r => setTimeout(r, 1500)); return route.fallback(); });
    p = await st.open(); await ready(p); await settle(p);
    const rowOf = `#notificationsList [data-notice="${nReport}"]`, list = async () => { await p.evaluate(() => openNotificationsV36()); await p.waitForSelector(rowOf, { state: 'attached' }); await open(p); };
    await list(); await p.locator(rowOf).click();
    await p.waitForFunction(() => /Не получилось открыть/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => null);
    check('файл не загрузился: сказали об этом, запись осталась непрочитанной', await p.evaluate(() => /Не получилось открыть/.test(document.body.innerText)) && isRead() === 'false', isRead());
    mode = 'slow'; await p.evaluate(() => closeModal()); await settle(p); await list();
    check('таблица видов ещё не загружена', await p.evaluate(() => !window.gimmiNoticeGo), asked);
    await p.locator(rowOf).click(); await p.locator(rowOf).click().catch(() => null);
    await p.waitForFunction(() => /Жалоба отправлена/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 10000 }).catch(() => null);
    check('нажали раньше загрузки: экран всё равно открылся', /Жалоба отправлена/.test(await modalText(p)), (await modalText(p)).slice(0, 200));
    await p.waitForFunction(id => !!notifications.find(x => x.id === id)?.read_at, nReport, { timeout: 10000 }).catch(() => null);
    check('…и запись прочитана', isRead() === 'true', isRead());
    /* Ушли, не дождавшись: окно поверх нового экрана не выскакивает, запись не гаснет */
    S.admin(`update public.notifications set read_at = null where id = ${q(nReport)}`);
    const p2 = await st.open(); await ready(p2); await settle(p2);
    await p2.evaluate(() => openNotificationsV36()); await p2.waitForSelector(rowOf, { state: 'attached' }); await open(p2);
    await p2.locator(rowOf).click(); await p2.evaluate(() => { closeModal(); navigate('catalog'); });
    await p2.waitForFunction(() => !!window.gimmiNoticeGo, null, { timeout: 10000 }); await settle(p2);
    check('ушли раньше ответа: окно не выскочило, запись не погашена', await p2.evaluate(() => !document.getElementById('overlay').classList.contains('show')) && isRead() === 'false', isRead());
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- нажатие на уведомление в телефоне ---------- */
    st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }); p = await st.open('?notice=' + nReport); await ready(p);
    await p.waitForFunction(() => /Жалоба отправлена/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    text = await modalText(p);
    check('телефон: запись с видом открывает тот же экран, что кнопка', /Твоя жалоба/.test(text) && /ждёт проверки модератором/.test(text), text.slice(0, 200));
    await st.ctx.close();
    st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }); p = await st.open('?notice=' + nOld); await ready(p);
    await p.waitForFunction(() => /Городской велосипед/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    text = await modalText(p);
    check('телефон: прежняя запись открывает желание (кнопка нажимается в документе)', /Городской велосипед/.test(text), text.slice(0, 200));
    check('временной кнопки в документе не осталось', await p.evaluate(() => !document.querySelector('body > div[hidden] > button')), '');
    await st.ctx.close();

    /* ---------- сотрудник: приглашение в команду ---------- */
    st = await S.openBrowser(browser, { origin, startAs: worker, desktop: true }); p = await st.open(); await ready(p); await settle(p);
    await bell(p); await shot(p, 'invite-desktop');
    const inv = await p.evaluate(() => { const x = notifications.find(v => v.kind === 'invite'), a = document.querySelector(`#notificationsList [data-id="${x?.id}"]`)?.closest('article'); return x ? { id: x.id, title: x.title, body: x.body, buttons: [...(a?.querySelectorAll('.notice-acts-v164 button') || [])].map(b => b.innerText.trim()) } : null; });
    check('приглашение пришло уведомлением: магазин назван, кнопки «Принять» и «Отказаться»', inv?.title === 'Приглашение в команду' && /ВелоДом/.test(inv.body) && inv.buttons.join() === 'Принять,Отказаться', inv);
    check('приглашение ждёт ответа: колокольчик не пишет «ничего не ждёт»', /Нужно сделать: 1/.test(await p.evaluate(() => document.getElementById('noticeTasksV164')?.innerText || '')), await p.evaluate(() => document.getElementById('noticeTasksV164')?.innerText));
    await p.locator(`#notificationsList [data-action="notice-answer"][data-id="${inv?.id}"]`).first().click();
    await p.waitForFunction(id => !!notifications.find(x => x.id === id)?.read_at, inv?.id, { timeout: 10000 }).catch(() => null); await settle(p);
    check('«Принять»: в базе сотрудник в команде', one(`select status from hochu_social_private.team where shop_id=${q(shop)} and user_id=${q(worker.id)}`) === 'active', '');
    c = await card(p, inv?.id);
    check('ответ дан — в колокольчике «ничего не ждёт»', /ничего не ждёт/.test(await p.evaluate(() => document.getElementById('noticeTasksV164')?.innerText || '')), await p.evaluate(() => document.getElementById('noticeTasksV164')?.innerText));
    check('после ответа — одна кнопка «Открыть приглашения», запись прочитана', c?.buttons.join() === 'Открыть приглашения' && c.read, c);
    S.admin('select gimmi_outbox.drain()');
    check('владелец магазина получил «Приглашение в команду принято»', one(`select count(*) from public.notifications where recipient_id=${q(owner.id)} and title='Приглашение в команду принято' and kind='team' and ref=${q(shop)}`) === '1', '');
    check('ошибок страницы у сотрудника нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- владелец: открыть команду из уведомления ---------- */
    st = await S.openBrowser(browser, { origin, startAs: owner, desktop: true }); p = await st.open(); await ready(p); await settle(p);
    await bell(p);
    await p.locator('#notificationsList article.notif', { has: p.locator('[data-action="notice-go"]', { hasText: 'Открыть команду' }) }).first().locator('.notice-row-v164').click(); // п. 494: открывает вся строка
    await p.waitForFunction(() => /Магазин «ВелоДом»/.test(document.getElementById('modal')?.innerText || ''), null, { timeout: 12000 }).catch(() => null); await settle(p); await shot(p, 'team-desktop');
    text = await modalText(p);
    check('«Открыть команду» ведёт в окно команды этого магазина, роль по-русски', /Команда/.test(text) && /Магазин «ВелоДом»/.test(text) && /Менеджер/.test(text) && !/manager|active|pending/.test(text), text.slice(0, 400));
    check('ошибок страницы у владельца нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();
  } catch (error) { console.log('FAIL сценарий прерван: ' + error.stack); failed++; }
  await browser.close(); server.close();
  console.log(failed ? 'notice_go_v164_browser: не пройдено ' + failed : 'notice_go_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
