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
    // дату «действует с …» окно называет, пока она впереди; сами даты — из docs-src/docs.json, чтобы новая редакция не ломала проверку
    const asked = ['terms', 'consent'].map(s => DOC[s]), last = k => day(asked.map(d => d[k]).sort().pop()), ahead = asked.some(d => d.effective > new Date().toISOString().slice(0, 10));
    const title = 'Редакция от ' + last('revision') + (ahead ? ', действует с ' + last('effective') : '') + ' Что';
    check('две отметки и дата вступления в силу', await form.locator('input[type=checkbox]').count() === 2 && (await form.textContent()).includes(title), [title, await form.textContent()]);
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
