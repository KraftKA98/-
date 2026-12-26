// Новый аудит, пп. 405, 563, 569, 570, 573, 579: заявки продавцов, имена и повторная проверка текста — в браузере.
// Только локальный стенд: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/verify_names_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8984), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop() || '';
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const shot = async (p, name) => { // светлая и тёмная тема; проверки идут дальше в светлой
    if (!process.env.SHOT) return;
    await p.screenshot({ path: `${process.env.SHOT}/${name}.png` });
    const was = await p.evaluate(async () => { const t = document.documentElement.getAttribute('data-theme-v78'), sheet = document.querySelector('link[data-dark-v164]'); if (sheet) { sheet.media = 'all'; if (!sheet.sheet) await new Promise(done => { sheet.onload = done; setTimeout(done, 3000); }); } document.documentElement.setAttribute('data-theme-v78', 'dark'); return t; });
    await p.screenshot({ path: `${process.env.SHOT}/${name}-dark.png` });
    await p.evaluate(t => (t === null ? document.documentElement.removeAttribute('data-theme-v78') : document.documentElement.setAttribute('data-theme-v78', t)), was);
  };
  const phone = process.env.WIDE ? { viewport: { width: 1280, height: 900 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }; // WIDE=1 — те же проверки на 1280 px
  const wait = (p, fn, arg, timeout = 12000) => p.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
  const inBase = async (read, want) => { for (const end = Date.now() + 15000; Date.now() < end; await new Promise(done => setTimeout(done, 200))) if (read() === want) return true; return false; }; // ждём состояние базы
  const person = (key, name, type = 'individual') => { const u = S.addUser(key + n); S.admin(`set session_replication_role=replica; update public.profiles set display_name=${q(name)}, seller_type=${q(type)} where id=${q(u.id)}; set session_replication_role=origin`); return u; };
  const enter = async (u, context = phone) => { const st = await S.openBrowser(browser, { origin, startAs: u, context }), p = await st.open(); await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll()); return { st, p }; };
  const fits = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);
  const boss = S.addUser('vnb' + n, { moderator: true }), mod = S.addUser('vnm' + n, { moderator: true });
  S.admin(`insert into public.hochu_owners (user_id) values (${q(boss.id)}) on conflict do nothing`);
  try {
    /* ---------- пп. 405, 569: очередь «Проверка продавцов», повтор реквизитов, своя заявка ---------- */
    const first = person('vn1', 'Дом света ' + n, 'business'), second = person('vn2', 'Дом света на Мира ' + n, 'business'), INN = '7707083893';
    S.admin(`set session_replication_role=replica;
      delete from public.hochu_business_verifications_v181 where inn=${q(INN)};
      insert into public.hochu_business_verifications_v181 (seller_id,kind,legal_name,inn,ogrn,status,review_note,reviewed_at) values (${q(first.id)},'company','ООО Дом света',${q(INN)},'1027700132195','verified','Сверено с реестром','2026-12-20T09:00:00Z');
      set session_replication_role=origin`);
    S.runAs(second, `select public.hochu_verification_submit_v181('company','ООО Дом света',${q(INN)},'1027700132195')`);
    S.runAs(mod, `update public.profiles set seller_type='business' where id=${q(mod.id)}`);
    S.runAs(mod, `select public.hochu_verification_submit_v181('ip','ИП Модератов','500100732259','304500116000157')`);
    {
      const { st, p } = await enter(second);
      await p.evaluate(() => openBusinessVerification());
      check('продавец видит дату отправки заявки', await wait(p, () => /На ручной проверке\. Заявка отправлена \d+ [а-я]+ в \d\d:\d\d/.test(document.querySelector('.overlay.show #modal')?.innerText || '')), await p.innerText('.overlay.show #modal').catch(() => ''));
      await shot(p, 'v-sent'); await st.ctx.close();
    }
    {
      const { st, p } = await enter(mod);
      await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin); await p.evaluate(() => navigate('admin'));
      const tile = '#adminInboxV158 [data-action="admin-section-v158"][data-target="verification"]';
      check('«Входящие модерации»: строка «Проверка продавцов» с числом и сроком', await wait(p, t => /Проверка продавцов[\s\S]*\d/.test(document.querySelector(t)?.innerText || ''), tile), await p.innerText('#adminInboxV158').catch(() => ''));
      await shot(p, 'v-inbox');
      await p.click(tile); await p.waitForSelector('[data-verify-card]');
      const card = `[data-verify-card="${second.id}"]`;
      check('в заявке видно, что ИНН уже подтверждён, у кого и когда', /Этот ИНН уже подтверждён у «Дом света \d+» — 20\.12\.2026/.test((await p.innerText(card + ' [data-verify-same]')).replace(/\s+/g, ' ')), await p.innerText(card));
      check('у своей заявки кнопок решения нет', await p.locator(`[data-verify-card="${mod.id}"] [data-verify-own]`).count() === 1 && await p.locator(`[data-verify-card="${mod.id}"] [data-action="verify-approve"]`).count() === 0);
      await p.fill('#verificationAdminSearch', INN); await p.click('#adminVerificationSection [type=submit]');
      check('поиск по ИНН: нужные заявки, чужих нет', await wait(p, ([a, b]) => !!document.querySelector(`[data-verify-card="${a}"]`) && !document.querySelector(`[data-verify-card="${b}"]`), [second.id, mod.id]));
      await p.locator(card).scrollIntoViewIfNeeded(); await shot(p, 'v-same');
      check('без горизонтальной прокрутки на 390 px', await fits(p));
      const say = async text => { await p.fill('dialog.g-ask textarea', text); await p.click('dialog.g-ask button[value="ok"]'); };
      await p.click(card + ' [data-action="verify-approve"]'); await say('Сверено с открытым реестром ФНС');
      check('перед одобрением повтора — вопрос, почему это не чужие документы', await wait(p, () => /Реквизиты уже подтверждены у другого/.test(document.querySelector('dialog.g-ask')?.innerText || '')));
      await shot(p, 'v-repeat'); await say('второй');
      check('короткое пояснение — решения нет', await wait(p, () => /12–500/.test(document.getElementById('toast').textContent)) && one(`select status from public.hochu_business_verifications_v181 where seller_id=${q(second.id)}`) === 'pending');
      await p.click(card + ' [data-action="verify-approve"]'); await say('Сверено с открытым реестром ФНС'); await wait(p, () => /уже подтверждены/.test(document.querySelector('dialog.g-ask')?.innerText || '')); await say('Второй магазин той же компании');
      await wait(p, () => /Реквизиты, название и имя/.test(document.querySelector('dialog.g-ask')?.innerText || '')); await p.click('dialog.g-ask button[value="ok"]');
      check('с пояснением заявка одобрена, список обновился', await wait(p, c => /Проверена/.test(document.querySelector(c)?.innerText || ''), card) && one(`select status from public.hochu_business_verifications_v181 where seller_id=${q(second.id)}`) === 'verified');
      await p.click(card + ' [data-action="verify-history"]');
      check('пояснение — в истории решений', await wait(p, () => /Второй магазин той же компании/.test(document.querySelector('.overlay.show #modal')?.innerText || '')));
      check('ошибок страницы нет', !(st.errors || []).length && !(st.pageErrors || []).length, [...(st.errors || []), ...(st.pageErrors || [])]);
      await st.ctx.close();
    }
    /* ---------- п. 563: имена команды, знак в чате, предупреждение ---------- */
    {
      const plain = person('vn3', 'Мария Обычная ' + n), old = person('vn4', 'Служба безопасности ' + n);
      S.runAs(plain, `select public.hochu_direct_chat_open_v237(${q(mod.id)})`); S.runAs(plain, `select public.hochu_direct_chat_open_v237(${q(second.id)})`);
      const { st, p } = await enter(plain);
      await p.evaluate(() => openEditProfile()); await p.fill('#modal [name=name]', 'Поддержка ГИММИ'); await p.click('#modal form [type=submit], #modal form button:not([type])');
      check('«Редактировать профиль»: «Поддержка ГИММИ» — отказ понятными словами', await wait(p, () => /Такое имя занято командой ГИММИ — выбери другое/.test(document.getElementById('toast').textContent)) && one(`select display_name from public.profiles where id=${q(plain.id)}`) === 'Мария Обычная ' + n, await p.textContent('#toast'));
      await shot(p, 'n-refuse'); await p.evaluate(() => closeModal());
      const chat = id => one(`select id from public.hochu_direct_chats_v237 where ${q(plain.id)} in (user_low,user_high) and ${q(id)} in (user_low,user_high)`);
      await p.evaluate(id => openDirectChatV237(id), chat(mod.id));
      check('чат с модератором: знак «Команда ГИММИ»', await wait(p, () => document.querySelector('#modal [data-dm-who] .g-badge')?.textContent === 'Команда ГИММИ')); await shot(p, 'n-team');
      await p.evaluate(id => openDirectChatV237(id), chat(second.id));
      check('чат с другим человеком: «Обычный пользователь, на ГИММИ с …», знака нет', await wait(p, () => /^Обычный пользователь, на ГИММИ с \d+ [а-я]+ \d{4}/.test(document.querySelector('#modal [data-dm-who]')?.textContent || '')) && await p.locator('#modal [data-dm-who] .g-badge').count() === 0);
      S.runAs(second, `select public.hochu_direct_send_v237(${q(chat(second.id))},'Пришли шесть цифр из приложения')`);
      await p.evaluate(id => loadDirectMessagesV237(id), chat(second.id));
      check('просьба прислать цифры из приложения — предупреждение под сообщением', await wait(p, () => /Никому не сообщай цифры из приложения/.test(document.getElementById('modal').innerText)), await p.innerText('#modal')); await shot(p, 'n-warn');
      check('чат: без горизонтальной прокрутки на 390 px', await fits(p)); await st.ctx.close();
      const m = await enter(mod); await m.p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin); await m.p.evaluate(() => navigate('admin'));
      await m.p.click('#adminInboxV158 [data-target="verification"]'); const row = `[data-verify-name-row="${old.id}"]`; await m.p.waitForSelector(row); await m.p.locator(row).scrollIntoViewIfNeeded(); await shot(m.p, 'n-list');
      await m.p.click(row + ' [data-action="verify-name-reset"]'); await m.p.fill('dialog.g-ask textarea', 'Выдаёт себя за команду'); await m.p.click('dialog.g-ask button[value="ok"]');
      check('модератор заменил чужое имя: из списка ушло, в профиле нейтральное', await wait(m.p, r => !document.querySelector(r), row) && /^Покупатель \d{4}$/.test(one(`select display_name from public.profiles where id=${q(old.id)}`)));
      await m.st.ctx.close();
    }
    /* ---------- п. 573: проверенный продавец меняет имя ---------- */
    {
      S.runAs(mod, `select public.hochu_verification_review_v181(${q(second.id)},'revoke','Для следующей проверки')`);
      S.admin(`update public.hochu_business_verifications_v181 set checked_name=(select display_name from public.profiles where id=${q(first.id)}) where seller_id=${q(first.id)}`);
      const { st, p } = await enter(first), status = () => one(`select status from public.hochu_business_verifications_v181 where seller_id=${q(first.id)}`);
      const save = async name => { await p.evaluate(() => openEditProfile()); await p.fill('#modal [name=name]', name); await p.click('#modal form [type=submit], #modal form button:not([type])'); };
      await save('IKEA');
      check('до сохранения — предупреждение, что значок скроется', await wait(p, () => /Значок проверки скроется/.test(document.querySelector('dialog.g-ask')?.innerText || ''))); await shot(p, 'b-warn');
      await p.click('dialog.g-ask button[value="cancel"], dialog.g-ask button:not([value="ok"])'); await wait(p, () => !document.querySelector('dialog.g-ask[open]'));
      check('отказался — имя и значок прежние, форма жива', status() === 'verified' && one(`select display_name from public.profiles where id=${q(first.id)}`) !== 'IKEA' && await wait(p, () => !document.querySelector('#modal form button:disabled')));
      await p.click('#modal form [type=submit], #modal form button:not([type])'); await p.click('dialog.g-ask button[value="ok"]');
      check('согласился — имя новое, заявка снова у модератора', await wait(p, () => /Профиль сохранён/.test(document.getElementById('toast').textContent)) && status() === 'pending');
      await p.evaluate(() => openBusinessVerification());
      check('продавец видит «Имя изменено, проверяем» и как вернуть значок', await wait(p, () => /Имя изменено, проверяем[\s\S]*Вернёшь прежнее/.test(document.querySelector('.overlay.show #modal')?.innerText || ''))); await shot(p, 'b-mine'); await st.ctx.close();
      const m = await enter(mod); await m.p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin); await m.p.evaluate(() => navigate('admin'));
      await m.p.click('#adminInboxV158 [data-target="verification"]'); const card = `[data-verify-card="${first.id}"]`; await m.p.waitForSelector(card); const text = (await m.p.innerText(card)).replace(/\s+/g, ' ');
      check('модератор видит имя для покупателей, прежнее имя и ссылку на профиль', /Покупатели видят имя «IKEA» · Открыть профиль/.test(text) && /было «Дом света \d+», стало «IKEA»/.test(text), text); await m.p.locator(card).scrollIntoViewIfNeeded(); await shot(m.p, 'b-admin');
      await m.st.ctx.close();
    }
    /* ---------- п. 570: «Как тебя называть?» — один раз ---------- */
    {
      const fresh = S.addUser('vn5' + n), nameOf = u => one(`select display_name from public.profiles where id=${q(u.id)}`), asked = p => p.evaluate(() => !!document.querySelector('dialog.g-ask[open]'));
      S.admin(`delete from public.profiles where id=${q(fresh.id)}`);
      const { st, p } = await enter(fresh);
      check('новый аккаунт: имя нейтральное, не начало почты', /^Покупатель \d{4}$/.test(nameOf(fresh)), nameOf(fresh));
      const chat = S.runAs(fresh, `select public.hochu_direct_chat_open_v237(${q(second.id)})`).trim().split('\n').pop(), sent = () => one(`select count(*) from public.hochu_direct_messages_v237 where sender_id=${q(fresh.id)}`);
      const arrived = k => inBase(sent, k); // текст в окне виден раньше, чем сообщение дошло
      await p.evaluate(id => openDirectChatV237(id), chat); await p.waitForSelector('#modal form.chat-composer');
      const send = async text => { await p.fill('#modal .chat-composer [name=body]', text); await p.click('#modal .chat-composer button[type=submit]'); };
      await send('Добрый день! Лампа ещё есть?');
      check('первое сообщение: вопрос «Как тебя называть?» и кто увидит имя', await wait(p, () => /Как тебя называть\?[\s\S]*увидят продавцы и покупатели/.test(document.querySelector('dialog.g-ask')?.innerText || '')) && sent() === '0'); await shot(p, 'a-ask');
      await p.fill('dialog.g-ask input', 'Администратор'); await p.click('dialog.g-ask button[value="ok"]');
      check('имя команды — отказ, вопрос остаётся', await wait(p, () => /занято командой/.test(document.querySelector('dialog.g-ask[open]')?.innerText || ''))); await shot(p, 'a-no');
      await p.fill('dialog.g-ask input', 'Аня'); await p.click('dialog.g-ask button[value="ok"]');
      check('ответил — имя сохранено, сообщение ушло само', await wait(p, () => /Лампа ещё есть/.test(document.getElementById('directMessagesV237')?.innerText || '')) && nameOf(fresh) === 'Аня' && await arrived('1'), [nameOf(fresh), sent()]);
      await send('Заберу сегодня'); await wait(p, () => /Заберу сегодня/.test(document.getElementById('directMessagesV237')?.innerText || ''));
      check('второе сообщение — без вопроса', !(await asked(p)) && await arrived('2')); await st.ctx.close();

      const past = S.addUser('vn6' + n), prefix = past.email.split('@')[0]; S.admin(`update public.profiles set display_name=${q(prefix)} where id=${q(past.id)}`);
      const m = await enter(past), title = 'Лампа настольная ' + n;
      check('прежний человек: при входе имя не изменилось и ничего не спросили', nameOf(past) === prefix && !(await asked(m.p)));
      await m.p.evaluate(() => openRequestEditor()); await m.p.waitForSelector('#modal form [name=title]');
      await m.p.evaluate(t => {
        const f = document.querySelector('#modal form'), set = (name, v) => { const el = f.elements[name]; if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
        set('title', t); set('city', 'Екатеринбург'); set('budget', '4500'); set('categoryParent', 'Электроника'); set('category', 'Электроника');
        return submitRequestEditor({ preventDefault() {}, target: f });
      }, title);
      const go = '#wishPreviewV42 [data-on-click^="confirmWishV42"]'; await m.p.waitForSelector(go); await m.p.click(go);
      check('первая публикация: тот же вопрос, про почту сказано', await wait(m.p, () => /Это начало твоей почты/.test(document.querySelector('dialog.g-ask')?.innerText || '')) && one(`select count(*) from public.requests where buyer_id=${q(past.id)}`) === '0'); await shot(m.p, 'a-mail');
      await m.p.click('dialog.g-ask button[value="cancel"]');
      const made = await inBase(() => one(`select count(*) from public.requests where buyer_id=${q(past.id)}`), '1');
      check('«Оставить как есть»: желание опубликовано, имя прежнее, отметка в профиле', made && nameOf(past) === prefix && one(`select name_asked_at is not null from public.profiles where id=${q(past.id)}`) === 't', [made, nameOf(past)]);
      await m.st.ctx.close();
    }
    /* ---------- п. 579: одобрен текст — «было» и «стало» ---------- */
    {
      const author = person('vn7', 'Режиссёр ' + n), titled = 'Пистолет для театра ' + n, mk = t => { S.runAs(author, `insert into public.requests (buyer_id,title,description,category,city,budget,expires_at) values (${q(author.id)},${q(t)},'Реквизит для школьного спектакля','Хобби','Екатеринбург',5000,now()+interval '30 days')`); return one(`select id from public.requests where title=${q(t)}`); };
      const swapped = mk(titled), typo = mk('Пистолет для сцены ' + n); mk('Пистолет для клуба ' + n);
      for (const id of [swapped, typo]) S.runAs(mod, `select public.gimmi_safety_admin_v151('decide', jsonb_build_object('id', ${one(`select id from gimmi_v151_safety.queue where request_id=${q(id)}`)}, 'decision', 'approve'))`);
      S.runAs(author, `update public.requests set title='Пистолет', description='Куплю настоящий, для охоты' where id=${q(swapped)}`);
      S.runAs(author, `update public.requests set description='Реквизит для школьного спектокля' where id=${q(typo)}`);
      const { st, p } = await enter(mod);
      await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin); await p.evaluate(() => navigate('admin'));
      await p.locator('[data-safety-admin-tab-v151]').first().click();
      const items = '#adminSafetyV151 [data-sa-item-v151]';
      check('повторные проверки — раньше новой заявки', await wait(p, ([sel, last]) => { const t = [...document.querySelectorAll(sel)].map(x => x.innerText), at = t.findIndex(x => x.includes(last)); return at > 1 && t.filter((x, i) => i < at && /Было \(одобрено\)/.test(x)).length >= 2; }, [items, 'Пистолет для клуба ' + n]), await p.innerText('#adminSafetyV151').catch(() => ''));
      const bad = p.locator(items).filter({ hasText: titled }), small = p.locator(items).filter({ hasText: 'Пистолет для сцены ' + n });
      check('подмена: «было» и «стало» рядом, сказано, что скрыто', (await bad.locator('[data-sa-was]').innerText()).includes(titled) && /Куплю настоящий, для охоты/.test(await bad.locator('[data-sa-now]').innerText()) && /скрыта до твоего решения/.test(await bad.innerText()) && one(`select is_hidden from public.requests where id=${q(swapped)}`) === 't');
      check('опечатка: сказано, что публикация видна', /публикация видна/.test(await small.innerText()) && one(`select is_hidden from public.requests where id=${q(typo)}`) === 'f');
      await bad.scrollIntoViewIfNeeded(); await shot(p, 't-swap'); check('без горизонтальной прокрутки на 390 px (безопасность)', await fits(p));
      S.runAs(author, `update public.requests set description='Куплю настоящий, срочно' where id=${q(swapped)}`);
      await bad.locator('[data-sa-decide-v151="approve"]').click();
      check('автор сменил текст, пока модератор читал: решение не принято, показан новый текст', await wait(p, () => /Куплю настоящий, срочно/.test(document.querySelector('#adminSafetyV151')?.innerText || '')) && one(`select is_hidden from public.requests where id=${q(swapped)}`) === 't');
      await small.locator('[data-sa-decide-v151="approve"]').click();
      check('«Всё в порядке» — правка ушла из очереди, желание видно', await wait(p, ([sel, t]) => ![...document.querySelectorAll(sel)].some(x => x.innerText.includes(t)), [items, 'Пистолет для сцены ' + n]) && one(`select is_hidden from public.requests where id=${q(typo)}`) === 'f');
      await st.ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_owners where user_id=${q(boss.id)}; delete from public.hochu_admins where user_id in (${q(boss.id)},${q(mod.id)})`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\nНе пройдено: ${failed}` : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
