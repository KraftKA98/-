// ГИММИ 164.3.88 (аудит, пп. 170 и 179): окно «Материал и меры» у модератора — предложение, фото, отзыв, аккаунт;
// до новой редакции документов отдельные материалы не скрываются; автор видит причину. Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8983), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('mdb' + n), seller = S.addUser('mds' + n), mod = S.addUser('mdm' + n, { moderator: true });
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  const id = () => require('crypto').randomUUID();
  const rid = id(), rid2 = id(), oid = id(), oid2 = id(), did = id(), rev = id(), photo = `${seller.id}/${oid}/${id()}.jpg`;
  S.admin(`set session_replication_role=replica;
    insert into public.requests (id,buyer_id,title,description,category,city,budget,expires_at,status) values
      (${q(rid)},${q(buyer.id)},'Велосипед мера ${n}','Городской','Спорт','Екатеринбург',20000,now()+interval '30 days','open'),
      (${q(rid2)},${q(buyer.id)},'Самокат мера ${n}','Городской','Спорт','Екатеринбург',20000,now()+interval '30 days','closed');
    insert into public.offers (id,request_id,seller_id,price,description) values (${q(oid)},${q(rid)},${q(seller.id)},18000,'Есть в наличии ${n}'),(${q(oid2)},${q(rid2)},${q(seller.id)},9000,'Отдам');
    insert into storage.objects (bucket_id,name) values ('hochu-offer-images',${q(photo)});
    insert into public.offer_images (offer_id,path) values (${q(oid)},${q(photo)});
    insert into public.deals (id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at) values (${q(did)},${q(rid2)},${q(oid2)},${q(buyer.id)},${q(seller.id)},'completed',now()-interval '3 days',now()-interval '1 day');
    insert into public.seller_reviews (id,deal_id,buyer_id,seller_id,rating,comment) values (${q(rev)},${q(did)},${q(buyer.id)},${q(seller.id)},1,'Грубый отзыв ${n}');
    set session_replication_role=origin`);
  S.runAs(buyer, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(buyer.id)},'offer',${q(oid)},'prohibited')`);
  S.runAs(seller, `insert into public.hochu_reports (reporter_id,target_type,target_id,reason) values (${q(seller.id)},'review',${q(rev)},'abuse')`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${name}.png` }); };
  const ctx = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  try {
    const st = await S.openBrowser(browser, { origin, startAs: mod, context: ctx });
    const p = await st.open();
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin, null, { timeout: 10000 });
    const panel = async () => { await p.evaluate(() => navigate('admin')); await p.waitForSelector('#adminReportsSection .card [data-action="moderate"]', { timeout: 20000 }); };
    const openCard = async kind => { await p.click(`#adminReportsSection [data-action="moderate"][data-kind="${kind}"][data-step=""]`); await p.waitForSelector('#modal [data-action="moderate-step"]', { timeout: 10000 }); };
    const submit = async text => {
      await p.fill('[data-moderate-v164] [name=reason]', text); await p.click('[data-moderate-v164] [type=submit]');
      await p.waitForFunction(() => !document.querySelector('[data-moderate-v164]'), null, { timeout: 15000 });
    };
    await panel(); await openCard('offer');
    const off = await p.evaluate(() => ({ text: document.getElementById('modal').innerText, disabled: [...document.querySelectorAll('#modal [data-action="moderate-step"]')].map(b => [b.dataset.step, b.disabled]) }));
    check('до новой редакции: предложение и фото скрыть нельзя, автора ограничить можно', /после новой редакции соглашения/.test(off.text) && JSON.stringify(off.disabled) === JSON.stringify([['photo', true], ['offer', true], ['user', false]]), off);
    await shot(p, 'mod-off');

    S.admin(`update gimmi_v156_private.flags set enabled = true where key = 'moderate_items'`);
    await p.evaluate(() => closeModal()); await openCard('offer');
    await p.waitForFunction(() => document.querySelector('[data-mod-photo]')?.src, null, { timeout: 10000 }).catch(() => null);
    check('модератор видит текст предложения и фото по жалобе', await p.evaluate(n => document.getElementById('modal').innerText.includes('Есть в наличии ' + n) && !!document.querySelector('[data-mod-photo]').src, n));
    await shot(p, 'mod-offer');
    await p.click('#modal [data-step="photo"]'); await p.waitForSelector('[data-moderate-v164="photo"]');
    await p.selectOption('[data-moderate-v164] [name=rule]', 'rights'); await shot(p, 'mod-form');
    await submit('Заявление правообладателя'); await p.waitForSelector('#modal figure.is-hidden', { timeout: 10000 });
    check('фото скрыто: у предложения его нет, в окне — «Вернуть»', one(`select count(*) from public.offer_images where offer_id=${q(oid)}`) === '0' && /Вернуть/.test(await p.innerText('#modal figure.is-hidden')));
    await p.click('#modal [data-step="offer"]'); await p.waitForSelector('[data-moderate-v164="offer"]');
    check('пункт правил предложен по причине жалобы', await p.inputValue('[data-moderate-v164] [name=rule]') === 'forbidden');
    await submit('Запрещённый товар в предложении');
    await p.waitForFunction(() => /Вернуть предложение/.test(document.getElementById('modal').innerText), null, { timeout: 10000 });
    check('предложение скрыто от покупателя, жалоба закрыта', !S.runAs(buyer, `select id from public.offers where id=${q(oid)}`).includes(oid) && one(`select status from public.hochu_reports where target_id=${q(oid)}`) === 'resolved');
    check('прежние меры видны в окне', /Прежние меры · 2/.test(await p.innerText('#modal')));
    await p.click('#modal [data-step="offer"]'); await p.click('dialog[open] button:has-text("Вернуть предложение"), .overlay.show button:has-text("Вернуть предложение") >> nth=-1');
    await p.waitForFunction(() => /Скрыть предложение/.test(document.getElementById('modal').innerText), null, { timeout: 10000 }).catch(() => null);
    check('предложение возвращено', S.runAs(buyer, `select id from public.offers where id=${q(oid)}`).includes(oid));

    await p.evaluate(() => closeModal()); await panel(); await openCard('review');
    await p.click('#modal [data-step="review"]'); await p.waitForSelector('[data-moderate-v164="review"]'); await submit('Оскорбления в тексте отзыва');
    check('отзыв скрыт: у продавца его нет', one(`select (hidden_at is not null) from public.seller_reviews where id=${q(rev)}`) === 't' && !S.runAs(seller, `select id from public.seller_reviews where id=${q(rev)}`).includes(rev));

    /* Новый аудит, п. 486: вторую жалобу успел решить другой модератор — отказ, строка обновилась, «Пересмотреть» открывает снова. */
    const mod2 = S.addUser('mdn' + n, { moderator: true }), rep = id();
    S.admin(`insert into public.hochu_reports (id,reporter_id,target_type,target_id,reason) values (${q(rep)},${q(seller.id)},'request',${q(rid)},'spam')`);
    await p.evaluate(() => closeModal()); await panel();
    const dismiss = `[data-on-click="adminAction('dismiss_report','${rep}')"]`, row = `#adminReportsSection .card:has([data-action="report-reopen"][data-id="${rep}"])`;
    await p.waitForSelector(dismiss);
    S.runAs(mod2, `select public.hochu_admin_action_v10('resolve_report', ${q(rep)}, '')`);
    await p.click(dismiss); await p.click('dialog.g-ask button[value="ok"]');
    const twice = await p.waitForFunction(() => /Уже рассмотрел другой модератор: принята, \d\d:\d\d/.test(document.getElementById('toast').textContent), null, { timeout: 10000 }).then(() => true, () => false);
    check('жалобу уже решил другой модератор: понятный отказ, решение не изменилось', twice && one(`select status from public.hochu_reports where id=${q(rep)}`) === 'resolved', await p.textContent('#toast'));
    // Аудит 118, п. 847: отбор спрашивает сервер — решённая жалоба видна в «Все последние».
    await p.click('[data-action="admin-report-kind-v158"][data-kind="all"]'); await p.waitForSelector(row);
    check('у решённой жалобы видны время решения и одна кнопка «Пересмотреть»', /Решение: /.test(await p.innerText(row)) && !(await p.$(dismiss)), await p.innerText(row));
    await p.locator(row).scrollIntoViewIfNeeded(); await shot(p, 'mod-decided');
    await p.click(row + ' [data-action="report-reopen"]'); await p.fill('dialog.g-ask textarea', 'Автор прислал пояснение'); await shot(p, 'mod-reopen'); await p.click('dialog.g-ask button[value="ok"]');
    check('«Пересмотреть» с причиной: жалоба снова открыта', await p.waitForSelector(dismiss, { timeout: 10000 }).then(() => true, () => false) && one(`select status from public.hochu_reports where id=${q(rep)}`) === 'new');
    await p.evaluate(() => { adminReportKindV158 = 'open'; });
    S.admin(`delete from public.hochu_reports where id=${q(rep)}`);
    /* п. 580: ограничивают модератора — окно предупреждает, что его права тоже приостановятся. */
    await p.evaluate(x => adminModV158.measure({ kind: 'seller', id: x, step: 'user' }), mod2.id); await p.waitForSelector('[data-moderate-v164="user"]');
    check('«Ограничить» модератора: сказано, что права тоже приостановятся', /Права модератора тоже приостановятся/.test(await p.innerText('[data-moderate-v164="user"]')));
    await shot(p, 'mod-staff'); await p.evaluate(() => closeModal());
    S.admin(`delete from public.hochu_admins where user_id=${q(mod2.id)}`);
    await p.evaluate(x => adminModV158.measure({ kind: 'review', id: x }), rev);
    await p.waitForSelector('#modal [data-step="user"]'); await p.click('#modal [data-step="user"]'); await p.waitForSelector('[data-moderate-v164="user"]');
    check('у обычного человека такого предупреждения нет', !/Права модератора/.test(await p.innerText('[data-moderate-v164="user"]')));
    await p.selectOption('[data-moderate-v164] [name=rule]', 'reviews'); await submit('Повторные оскорбления в отзывах');
    S.admin(`update public.hochu_suspensions set created_at = now() - interval '100 days' where user_id = ${q(buyer.id)}`);
    await p.evaluate(() => closeModal()); await panel();
    await p.waitForFunction(() => /Ограничения старше 90 дней\s*\n?\s*1 · ждёт/.test(document.getElementById('adminInboxV158')?.innerText || ''), null, { timeout: 15000 }).catch(() => null);
    const limits = await p.evaluate(() => document.getElementById('adminLimitsV164').nextElementSibling.innerText);
    check('ограничение: пункт правил, срок и «Пора пересмотреть» через 90 дней', /раздел 5 «Отзывы»/.test(limits) && /Пора пересмотреть/.test(limits) && /Оставить в силе/.test(limits) && /Ограничения старше 90 дней\s*\n?\s*1 · ждёт/.test(await p.innerText('#adminInboxV158')), limits);
    await p.locator('#adminLimitsV164 + .card').scrollIntoViewIfNeeded(); await shot(p, 'mod-limits');
    // 164.3.89: «Проверка фото» — отдельный файл, его загружает открытая панель модерации.
    // Новый аудит, п. 536: фото, которые сервер трижды не прочитал, видны модератору числом и причиной.
    S.admin(`insert into gimi_v147_private.misses (bucket, path, reason, tries) values ('hochu-offer-images', 'mod/a.png', 'flat', 3), ('hochu-offer-images', 'mod/b.webp', 'format', 3), ('hochu-offer-images', 'mod/c.webp', 'format', 3), ('hochu-offer-images', 'mod/d.webp', 'format', 1)`);
    await p.waitForSelector('[data-photo-admin-tab-v147]', { state: 'attached', timeout: 10000 });
    /* Аудит 116, п. 672: на телефоне раздел выбирают в заголовке, очереди — одной строкой, раздел начинается сразу под ней. */
    const pick = '#admin .admin-pick-v165', filled = await p.waitForFunction(() => document.querySelectorAll('#admin .admin-pick-v165 option').length >= 9, null, { timeout: 10000 }).then(() => true, () => false), // список дополняется сам, когда загрузились модули разделов
      sections = await p.evaluate(() => [...document.querySelectorAll('#admin .admin-pick-v165 option')].map(o => [o.value, o.textContent]));
    check('672: в заголовке — все девять разделов, без значков', filled && sections.length === 9 && ['reports', 'requests', 'audit', 'verification', 'photos', 'shops', 'safety', 'ops', 'control156'].every(k => sections.some(x => x[0] === k && /^[А-ЯЁ]/.test(x[1]))), sections);
    /* Человек касается списка — и сайт перестаёт удерживать место, на которое вернул экран после закрытия окна (ux-v87.js, 1,3 с).
       selectOption меняет список без касания, поэтому касание — отдельно; прокрутка до него — сразу и до полной остановки. */
    const still = () => p.evaluate(async () => { let y = -1, same = 0; while (same < 10) { await new Promise(requestAnimationFrame); same = scrollY === y ? same + 1 : 0; y = scrollY; } });
    for (const [k, name] of sections.filter(x => x[0] !== 'control156')) {
      await p.dispatchEvent(pick, 'touchstart'); await p.evaluate(() => scrollTo({ top: 900, behavior: 'instant' })); await still(); await p.selectOption(pick, k); await p.waitForFunction(() => scrollY === 0, null, { timeout: 5000 }).catch(() => { /* ignore: сверка ниже */ }); await S.settle(p, 3000, 250);
      const seen = await p.evaluate(key => { const box = document.getElementById('adminInboxV158'), title = document.querySelector('#admin>.row').getBoundingClientRect(), next = [...document.querySelectorAll('#adminContent>*:not(.admin-tabs-v164,#adminInboxV158)')].find(e => e.getBoundingClientRect().height > 1)?.getBoundingClientRect(), skip = document.getElementById('admin').getBoundingClientRect().top - document.querySelector('header').getBoundingClientRect().bottom, pick = document.querySelector('#admin .admin-pick-v165'); return { scroll: scrollY, open: box.open, line: box.innerText.replace(/\s+/g, ' ').trim(), top: Math.round((next?.top ?? 9999) - title.top), y: Math.round((next?.top ?? 9999) - skip), name: pick.selectedOptions[0].textContent, tabs: getComputedStyle(document.querySelector('#adminContent>.admin-tabs-v164')).display, wide: document.documentElement.scrollWidth - innerWidth }; }, k);
      check(`672: «${name}» — свой первый экран: до раздела не больше 300 точек (без плашки о документах)`, seen.scroll === 0 && !seen.open && seen.y <= 300 && seen.name === name && seen.tabs === 'none' && seen.wide <= 1 && /^(Ждут решения · \d+ старшее — .+|Всё разобрано)$/.test(seen.line), seen);
      if (['photos', 'audit', 'requests'].includes(k)) await shot(p, 'mod-672-' + k);
    }
    await p.click('#adminInboxV158>summary'); await p.click('#adminInboxV158 [data-target="verification"]');
    check('672: строка очередей раскрывается и ведёт в тот же раздел', await p.waitForFunction(() => document.querySelector('#admin .admin-pick-v165').value === 'verification' && document.getElementById('adminVerificationSection').offsetHeight > 0 && !document.getElementById('adminInboxV158').open).then(() => true, () => false));
    await p.selectOption(pick, 'audit'); await p.waitForSelector('#adminAuditResults .card');
    const log = await p.innerText('#adminAuditResults');
    check('672: «История» — словами, служебные имена и номера только под «Подробнее»', /Аккаунт ограничен/.test(log) && /Скрыт отзыв/.test(log) && !/hide_|suspend_|_report|[0-9a-f]{8}-[0-9a-f]{4}|\{"|Другое действие/.test(log), log.slice(0, 500));
    await p.locator('#adminAuditResults summary').first().click();
    check('672: «Подробнее» раскрывает действие и номера', /Действие: \w+[\s\S]*Кто: [0-9a-f-]{36}/.test(await p.innerText('#adminAuditResults .card')), await p.innerText('#adminAuditResults .card'));
    await p.selectOption(pick, 'photos');
    const photos = await p.waitForFunction(() => /Проверка фото/.test(document.getElementById('adminPhotosV147')?.textContent || '') && document.getElementById('photoAdminFormV147'), null, { timeout: 10000 }).then(() => true, () => false);
    check('раздел «Проверка фото» открывается, фильтр меняет список', photos && await (async () => {
      const asked = p.waitForRequest(r => /gimi_photo_admin_v147/.test(r.url()) && /"level":"web"/.test(r.postData() || ''), { timeout: 5000 }).then(() => true, () => false);
      await p.selectOption('#photoAdminLevelV147', 'web'); return asked;
    })());
    const missText = await p.locator('#adminPhotosV147 [data-photo-miss]').innerText().catch(() => '');
    check('«Проверка фото»: сколько снимков не удалось проверить и почему', /Не удалось проверить: 3 \((однотонные — 1, формат не читается — 2|формат не читается — 2, однотонные — 1)\)/.test(missText), missText);
    await shot(p, 'mod-photo-miss');
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('без горизонтальной прокрутки на 390 px', wide <= 1, wide);
    const errors = (st.errors || []).filter(x => !/Уже рассмотрел другой модератор/.test(x)); // ожидаемый отказ второму модератору
    check('ошибок страницы нет', !errors.length, errors);
    await st.ctx.close();

    /* ---------- ограниченный пользователь видит причину в уведомлениях ---------- */
    const su = await S.openBrowser(browser, { origin, startAs: buyer, context: ctx }), b = await su.open();
    await b.waitForFunction(() => !!user); await b.evaluate(() => refreshAll()); await b.click('button:has(#unreadBadge)');
    await b.waitForFunction(() => /Аккаунт ограничен/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => null);
    const told = await b.evaluate(() => document.body.innerText);
    check('ограниченный пользователь читает пункт правил и пояснение', /Аккаунт ограничен/.test(told) && /раздел 5 «Отзывы»/.test(told) && /Повторные оскорбления в отзывах/.test(told));
    await shot(b, 'mod-told');
    await su.ctx.close();
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_admins where user_id=${q(mod.id)}; update gimmi_v156_private.flags set enabled = false where key = 'moderate_items'`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\nНе пройдено: ${failed}` : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
