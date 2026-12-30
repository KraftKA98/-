// ГИММИ 164.3.85 (аудит, п. 205): «Мы обновили документы» просит отметку только там, где она нужна.
// 1) Старый аккаунт без согласий — две отметки, «Напомнить позже» нет, журнал: принял соглашение, правила и согласие, о Политике уведомлён.
// 2) Изменилась только Политика — сообщение без отметок; «Понятно» и «×» пишут «уведомлён», повторно не показывается.
// 3) Изменилось только Согласие — одна отметка, соглашение заново не принимают.
// 4) Запись не удалась — сообщение придёт при следующем входе.
// Только локальный стенд. Снимки: node supabase/tests/docs_update_v164_browser.cjs [папка]
const S = require('./stand.cjs'), pw = require('playwright'), path = require('path');
const SHOTS = process.argv[2] || '';
const { observeVitals, consentCLS } = require('../../scripts/ci/performance-v155.cjs');
const DOC = Object.fromEntries(require('../../docs-src/docs.json').docs.map(d => [d.slug, d]));
const day = d => new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
(async () => {
  const port = Number(process.env.STAND_PORT || 8992), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, old = S.addUser('doc1a' + n);
  const log = who => S.admin(`select coalesce(string_agg(doc || ':' || kind || ':' || revision, ',' order by doc, revision, kind), '') from gimmi_v157_private.consents where user_id = ${q(who.id)}`).trim();
  const revise = (doc, revision, accept) => S.admin(`update gimmi_v157_private.doc_revisions set revision = '${revision}'${accept ? `, accept_from = '${accept}'` : ''}, effective = '2027-02-01' where doc = '${doc}'`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const enter = async (who, context = phone) => {
    const st = await S.openBrowser(browser, { origin, startAs: who, currentDocs: false, context });
    await st.ctx.addInitScript(observeVitals);
    const p = await st.open();
    await p.waitForFunction(() => typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
    return { st, p };
  };
  const BAR = '[data-consent-bar-v157]', noBar = async p => { await S.settle(p, 8000, 1500); return await p.locator(BAR).count() === 0; };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const errors = [];
  try {
    /* 974: обычные кнопки отзыва, входа и повторного согласия на том же устройстве. */
    {
      const buyer = S.addUser('a66rev' + n), seller = S.addUser('a66sell' + n);
      const tab = await S.openBrowser(browser, { origin, startAs: buyer, context: phone });
      const p = await tab.open();
      await p.waitForFunction(() => user && profile?.id === user.id && window.gimmiConsentStateV157?.() === 'active');
      const ids = [];
      for (let i=0;i<3;i++) ids.push(S.runAs(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},'Диван ${n}-${i}','Новый','Электроника','Екатеринбург',40000) returning id`));
      for (const id of ids.slice(0,2)) S.runAs(seller,`insert into public.offers (request_id,seller_id,price,description) values (${q(id)},${q(seller.id)},32000,'Новый') returning id`);
      S.admin('select gimmi_outbox.drain()');
      const unread = () => Number(S.admin(`select count(*) from notifications where recipient_id=${q(buyer.id)} and title like 'Новое предложение%' and read_at is null`));
      await p.evaluate(() => refreshAll());
      check('974: до отзыва два новых предложения', unread() === 2, unread());
      await p.waitForFunction(() => user && profile?.id === user.id && requestsReadyV138 && typeof account153 === 'function');
      await p.locator('#headerProfileV43').click();
      await p.waitForSelector('#profile.active .pdocs-v164');
      await p.locator('.pdocs-v164 summary').click();
      await p.locator('[data-action="consent-revoke-v164"]').click();
      await p.locator('.g-ask-actions button[value=ok]').click();
      await p.waitForFunction(() => !user);
      await p.evaluate(() => openAuth());
      await p.fill('#authEmailV65', buyer.email);
      await p.fill('#authPasswordV65', 'correct-password');
      await p.locator('button[value=login]').click();
      await p.waitForSelector(BAR, { timeout: 20000 });
      await p.waitForFunction(ids => window.gimmiConsentStateV157?.() === 'revoked' && ids.every(id => requests.find(r => r.id === id)?.status === 'closed'), ids);
      // The independent task centre also sweeps obsolete proposals. Run that real path before checking read_at.
      await p.evaluate(async () => { await gimmiTasks.load(true); gimmiTasks.recount(); });
      check('974: желания на паузе, уведомления не погашены', unread() === 2 && await p.evaluate(ids => ids.every(id => requests.find(r => r.id === id)?.status === 'closed') && notifications.filter(n => n.title.startsWith('Новое предложение')).every(n => gimmiNoticePast.state(n) === 'На паузе — нужно согласие'), ids), unread());
      await p.evaluate(() => openNotifications());
      const pausedRow = p.locator('#noticePanelV36 .notice-row-v164', { hasText: 'На паузе — нужно согласие' }).first();
      await pausedRow.waitFor();
      check('974: предложения не являются активными делами при отзыве согласия', await p.evaluate(() => gimmiTasks.rows().every(x => x.source !== 'notice' || !/^Новое предложение/.test(x.notice.title || ''))));
      check('974: предложение на паузе не открывается и не гасится', await pausedRow.isDisabled() && unread() === 2);
      await p.evaluate(() => closeModal());
      await p.locator(BAR + ' [data-consent-open-v157]').click();
      const f = p.locator('#modal [data-consent-form-v157]');
      await f.locator('[name=consent]').check();
      await p.evaluate(() => { window.__consentNoReload974 = true; });
      await f.locator('[type=submit]').click();
      await p.waitForFunction(ids => window.gimmiConsentStateV157?.() === 'active' && ids.every(id => requests.find(r => r.id === id)?.status === 'open'), ids, { timeout: 20000 });
      await p.evaluate(async () => { await gimmiTasks.load(true); gimmiTasks.recount(); });
      check('974: все три желания открыты без перезагрузки, два новых предложения не погашены', unread() === 2 && await p.evaluate(() => window.__consentNoReload974 === true && notifications.filter(n => n.title.startsWith('Новое предложение') && !n.read_at).length === 2), unread());
      check('974: предложения снова в делах', await p.evaluate(() => gimmiTasks.rows().filter(x => x.source === 'notice' && /^Новое предложение/.test(x.notice.title || '')).length === 2));
      // A truly closed wish, after consent is restored, must retain the ordinary stale-notice cleanup.
      S.runAs(buyer, `update public.requests set status='closed' where id=${q(ids[0])} returning id`);
      await p.evaluate(async () => { await refreshAll(); await gimmiTasks.load(true); gimmiTasks.recount(); });
      await p.waitForFunction(id => notifications.some(n => n.request_id === id && /^Новое предложение/.test(n.title) && !!n.read_at), ids[0]);
      for (let i=0;i<30 && unread()!==1;i++) await new Promise(resolve=>setTimeout(resolve,200));
      check('974: реально закрытое желание очищает только своё уведомление', unread()===1 && await p.evaluate(id => notifications.some(n => n.request_id === id && /^Новое предложение/.test(n.title) && !n.read_at), ids[1]), unread());
      await tab.ctx.close();
    }

    /* ---------- старый аккаунт ---------- */
    let { st, p } = await enter(old);
    await p.waitForSelector(BAR, { timeout: 15000 });
    const layout = await p.evaluate(() => ({ cls: window.vitals.cls, position: getComputedStyle(document.querySelector('[data-consent-bar-v157]')).position }));
    check('вошедший покупатель: CLS ≤ 0,1, уведомление поверх страницы', layout.cls <= consentCLS && layout.position === 'fixed', layout);
    check('старый аккаунт: просим принять, скрыть строку нельзя', /прими новую редакцию/.test(await p.textContent(BAR)) && await p.locator(BAR + ' [data-consent-later-v157]').count() === 0);
    const hit = await p.evaluate(() => {
      const box = document.querySelector('[data-consent-bar-v157]'), text = box.querySelector('span'), button = box.querySelector('[data-consent-open-v157]');
      const at = e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); };
      return { textFree: !box.contains(at(text)), buttonHit: button.contains(at(button)) };
    });
    check('текст уведомления не перехватывает касание, кнопка доступна', hit.textFree && hit.buttonHit, hit);
    await p.focus(BAR + ' [data-consent-open-v157]'); await p.keyboard.press('Enter');
    const form = p.locator('#modal [data-consent-form-v157]'); await form.waitFor({state:'visible'});
    check('две отметки', await form.locator('input[type=checkbox]').count() === 2);
    for (const slug of ['terms', 'consent']) {
      const d = DOC[slug], text = await form.locator('[data-doc-edition="' + slug + '"]').textContent();
      check('своя дата и описание ' + slug, text.includes(day(d.revision)) && text.includes(day(d.effective)) && text.includes('Что нового: ' + d.noticeChanges.text), text);
    }
    check('нет ложного обещания о начале документа', !(await form.textContent()).includes('в начале каждого документа'));
    await shot(p, 'accept');
    await form.locator('[name=terms]').check(); await form.locator('[name=consent]').check(); await form.locator('[type=submit]').click();
    await p.waitForSelector(BAR, { state: 'detached' });
    check('журнал: принял соглашение, правила и согласие; о Политике уведомлён', log(old) === ['consent:accepted', 'posting-rules:notified', 'privacy:notified', 'prohibited:notified', 'recommendations:notified', 'rules:accepted', 'terms:accepted'].map(s => s + ':' + DOC[s.split(':')[0]].revision).join(','), log(old));
    errors.push(...st.pageErrors); await st.ctx.close();

    /* Узкий телефон и реальный старый аккаунт: кнопка «Хочу» остаётся рабочей, а документы — доступны. */
    const small = S.addUser('doc320' + n), narrow = await enter(small, { ...phone, viewport: { width: 320, height: 568 } });
    await narrow.p.waitForSelector(BAR);
    await narrow.p.fill('#wishInputV64', 'Диван угловой серый');
    await narrow.p.tap('#wishBarV64 button[type=submit]');
    check('320 px: «Хочу» при ожидающих документах открывает форму', await narrow.p.waitForSelector('.overlay.show #modal form [name=title]').then(() => true, () => false));
    await narrow.p.evaluate(() => closeModal());
    await narrow.p.tap(BAR + ' [data-consent-open-v157]');
    const narrowForm = narrow.p.locator('.overlay.show #modal [data-consent-form-v157]');
    // Модуль документов ленивый: ждём фактического открытия, как в первом сценарии.
    await narrowForm.waitFor({state:'visible'});
    check('320 px: управление документами доступно после закрытия формы', await narrowForm.isVisible() && await narrow.p.locator(BAR + ' [data-consent-later-v157]').count() === 0);
    errors.push(...narrow.st.pageErrors); await narrow.st.ctx.close();

    /* ---------- изменилась только Политика ---------- */
    revise('privacy', '2027-01-20');
    ({ st, p } = await enter(old));
    await p.waitForSelector(BAR, { timeout: 15000 });
    check('Политика: сообщение, принимать не просим', /Политику/.test(await p.textContent(BAR)) && /Принимать ничего не нужно/.test(await p.textContent(BAR)), await p.textContent(BAR));
    await shot(p, 'notice-bar');
    await p.click(BAR + ' [data-consent-open-v157]');
    const note = p.locator('#modal [data-consent-notice-v164]'); await note.waitFor({state:'visible'});
    check('в окне нет отметок, есть ссылка и даты', await note.locator('input').count() === 0 && await note.locator('a[href="./privacy.html"]').count() === 1 && /20 января 2027.*действует с 1 февраля 2027/.test(await note.textContent()), await note.textContent());
    check('не показываем краткое описание прежней редакции', !(await note.textContent()).includes('Что нового:'));
    await shot(p, 'notice');
    await note.locator('[data-consent-seen-v164]').click();
    await p.waitForSelector(BAR, { state: 'detached' }); await S.settle(p, 5000);
    check('журнал: «уведомлён», а не «принял»', /privacy:notified:2027-01-20/.test(log(old)) && !/privacy:accepted/.test(log(old)), log(old));
    errors.push(...st.pageErrors); await st.ctx.close();
    ({ st, p } = await enter(old));
    check('второй раз не показываем', await noBar(p));
    await st.ctx.close();

    /* ---------- п. 918: изменилась только редакция запрещённого контента ---------- */
    revise('prohibited', '2027-01-21');
    ({ st, p } = await enter(old));
    await p.waitForSelector(BAR, { timeout: 15000 });
    check('Запрещённый контент: сообщение без новой галочки', /Запрещённый контент/.test(await p.textContent(BAR)) && /Принимать ничего не нужно/.test(await p.textContent(BAR)));
    await p.click(BAR + ' [data-consent-open-v157]');
    await p.locator('#modal [data-consent-notice-v164]').waitFor({state:'visible'});
    check('есть ссылка на документ, нет отметок', await p.locator('#modal [data-consent-notice-v164] input').count() === 0 && await p.locator('#modal a[href="./prohibited.html"]').count() === 1);
    await p.click('#modal [data-consent-seen-v164]');
    await p.waitForSelector(BAR, { state: 'detached' }); await S.settle(p, 5000);
    check('в журнале уведомлён о запрещённом контенте', /prohibited:notified:2027-01-21/.test(log(old)), log(old));
    await st.ctx.close();
    ({ st, p } = await enter(old));
    check('п. 918: повторно не показываем', await noBar(p));
    await st.ctx.close();

    /* ---------- запись не удалась ---------- */
    revise('terms', '2027-01-21');
    ({ st, p } = await enter(old));
    await p.waitForSelector(BAR, { timeout: 15000 });
    check('мелкая правка соглашения: тоже только сообщение', /соглашение/.test(await p.textContent(BAR)) && await p.locator(BAR + '[data-consent-notice-v164]').count() === 1, await p.textContent(BAR));
    let broken = true;
    await p.route('**/rest/v1/rpc/gimmi_consent_seen', route => broken ? route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"сбой"}' }) : route.fallback());
    await p.click(BAR + ' [data-consent-later-v157]'); await p.waitForSelector(BAR, { state: 'detached' }); await S.settle(p, 5000);
    check('сбой: журнал не изменился', !/terms:notified/.test(log(old)), log(old));
    await st.ctx.close();
    ({ st, p } = await enter(old));
    await p.waitForSelector(BAR, { timeout: 15000 });
    await p.click(BAR + ' [data-consent-later-v157]'); await p.waitForSelector(BAR, { state: 'detached' }); await S.settle(p, 5000);
    check('после сбоя показали снова, «×» записал «уведомлён»', /terms:notified:2027-01-21/.test(log(old)), log(old));
    errors.push(...st.pageErrors); await st.ctx.close();

    /* ---------- изменилось только Согласие ---------- */
    revise('consent', '2027-01-22', '2027-01-22');
    ({ st, p } = await enter(old));
    await p.waitForSelector(BAR, { timeout: 15000 });
    await p.click(BAR + ' [data-consent-open-v157]');
    const f2 = p.locator('#modal [data-consent-form-v157]'); await f2.waitFor({state:'visible'});
    check('Согласие: одна отметка — о согласии, можно отложить', await f2.locator('input[type=checkbox]').count() === 1 && await f2.locator('[name=consent]').count() === 1 && await f2.locator('[data-consent-later-v157]').count() === 1, await f2.textContent());
    await f2.locator('[name=consent]').check(); await f2.locator('[type=submit]').click();
    await p.waitForSelector(BAR, { state: 'detached' });
    check('журнал: новая редакция согласия принята', /consent:accepted:2027-01-22/.test(log(old)), log(old));
    errors.push(...st.pageErrors); await st.ctx.close();
    check('ошибок страницы нет', !errors.length, errors);
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `Не пройдено: ${failed}` : 'Все проверки пройдены'); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
