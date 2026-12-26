// ГИММИ 164.3.89 (аудит, п. 159) на закрытом стенде, Chromium:
//  · в карточке предложения виден статус каждого продавца, нажатие раскрывает пояснение; в сравнении — тоже;
//  · профиль показывает тот же статус; ИНН и имя ИП и самозанятого на страницу не приходят;
//  · форма проверки: самозанятый подаёт без ОГРН, неверные цифры не уходят на сервер, модератор видит вид заявки.
// Запуск: STAND_DB=gimi_ci node supabase/tests/seller_status_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8761), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows');
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shot = async (page, name) => { if (process.env.SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show #modal')?.innerText.replace(/\s+/g, ' ') || '');
const INN12 = '500100732259';

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('st_b' + n), boss = S.addUser('st_m' + n);
    const people = { company: S.addUser('st_c' + n), ip: S.addUser('st_i' + n), business: S.addUser('st_s' + n), individual: S.addUser('st_p' + n) };
    admin(`insert into public.hochu_admins (user_id) values (${q(boss.id)}) on conflict do nothing;
      update public.profiles set seller_type = 'business' where id in (${[people.company, people.ip, people.business].map(u => q(u.id)).join(',')});
      insert into public.hochu_business_verifications_v181 (seller_id, kind, legal_name, inn, ogrn, status, reviewed_at) values
        (${q(people.company.id)}, 'company', 'ООО «Пример»', '7707083893', '1027700132195', 'verified', '2026-12-20T09:00:00Z'),
        (${q(people.ip.id)}, 'ip', 'ИП Секретов', ${q(INN12)}, '304500116000157', 'verified', '2026-12-20T09:00:00Z')`);
    calm();
    const w = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Кресло для чтения', '', 'Мебель', 'Екатеринбург', 70000) returning id`).trim();
    for (const u of Object.values(people)) { calm(); S.runAs(u, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(u.id)}, 65000, 'Есть в наличии')`); }

    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон', st = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, desktop }), page = await st.open('');
      page.setDefaultTimeout(10000);
      const seen = [];
      page.on('response', async r => { if (/gimmi_seller_status|gimmi_batch|hochu_seller_reputation|gimmi_public_profile/.test(r.url())) seen.push(await r.text().catch(() => '')); });
      await page.waitForFunction(() => !!user && !!profile);
      await page.evaluate(id => showRequest(id), w);
      const all = await until(page, ids => ids.every(id => document.querySelector(`.overlay.show [data-status-v164="${id}"]`) || document.querySelector(`[data-offer-rating="${id}"]`)?.parentElement.querySelector(`[data-status-v164="${id}"]`)), Object.values(people).map(u => u.id));
      const texts = await page.evaluate(p => Object.fromEntries(Object.entries(p).map(([k, id]) => { const l = [...document.querySelectorAll(`[data-offer-rating="${id}"]`)].map(x => x.parentElement.querySelectorAll(`[data-status-v164="${id}"]`)); return [k, l.map(x => x.length + ':' + (x[0]?.innerText.trim() || '')).join('|')]; })), Object.fromEntries(Object.entries(people).map(([k, u]) => [k, u.id])));
      check(`${tag}: у каждого предложения одна отметка статуса`, all && texts.company === '1:Проверенная компания' && texts.ip === '1:Проверенный ИП' && texts.business === '1:Магазин, не проверен' && texts.individual === '1:Частное лицо', texts);
      const chip = `[data-status-v164="${people.individual.id}"]`;
      const row = id => page.evaluate(i => [...document.querySelectorAll('.g-room-row')].find(b => b.querySelector('.g-room-who') && offers.find(o => o.id === b.dataset.offer)?.seller_id === i)?.dataset.offer, id);
      const rows = await page.evaluate(() => [...document.querySelectorAll('.g-room-row .g-room-seller')].map(x => (x.textContent.match(/Проверенная компания|Проверенный ИП|частное лицо|магазин, не проверен/) || [''])[0] + (x.querySelector('svg') ? ' ✓' : '')).sort().join('|'));
      check(`${tag}: статус виден уже в списке предложений`, rows === 'Проверенная компания ✓|Проверенный ИП ✓|магазин, не проверен|частное лицо', rows);
      await shot(page, 'status-rows-' + (desktop ? 'desktop' : 'phone'));
      await page.click(`.g-room-row[data-offer="${await row(people.individual.id)}"]`); await page.evaluate(() => { document.querySelector('.g-room-more').open = true; });
      await page.waitForSelector(`.g-room-card ${chip}`);
      await page.locator(chip).first().click();
      const hint = await page.evaluate(s => { const b = document.querySelector(s), h = b.nextElementSibling; return { open: b.getAttribute('aria-expanded'), text: h?.matches('.seller-status-hint-v164') ? h.innerText : '', w: h?.getBoundingClientRect().width, fits: document.documentElement.scrollWidth <= innerWidth + 1 }; }, chip);
      check(`${tag}: пояснение раскрывается — частное лицо не магазин`, hint.open === 'true' && /не магазин: правила возврата и гарантии/.test(hint.text) && hint.w > 200 && hint.fits, hint);
      await shot(page, 'status-' + (desktop ? 'desktop' : 'phone'));
      await page.locator(chip).first().click();
      check(`${tag}: повторное нажатие убирает пояснение`, await page.evaluate(s => !document.querySelector('.seller-status-hint-v164') && document.querySelector(s).getAttribute('aria-expanded') === 'false', chip));
      await page.evaluate(() => document.querySelector('.g-room-x').click());
      await page.click(`.g-room-row[data-offer="${await row(people.ip.id)}"]`); await page.evaluate(() => { document.querySelector('.g-room-more').open = true; });
      await page.locator(`.g-room-card [data-status-v164="${people.ip.id}"]`).first().click();
      check(`${tag}: у проверенного — дата сверки и «не гарантия качества»`, await page.evaluate(() => /Дата сверки — 20\.12\.2026\. Это не гарантия качества/.test(document.querySelector('.seller-status-hint-v164')?.innerText || '')));
      await page.evaluate(() => { document.querySelector('.g-room-x').click(); document.querySelector('.g-room-seg-b[data-view="cmp"]').click(); });
      // Новый аудит, п. 470: на телефоне вместо таблицы — список; проверенный статус — галочкой у имени (диктору — словами)
      check(`${tag}: в сравнении видно, кто продаёт`, await until(page, () => { const line = [...document.querySelectorAll('.g-room-line > b')].filter(x => x.querySelector('svg')); if (line.length) return ['Проверенный ИП', 'Проверенная компания'].every(t => line.some(x => x.textContent.includes(t))) && line.length === 2; const r = [...document.querySelectorAll('.g-room-table tr')].find(x => /^Кто продаёт/.test(x.innerText)); return !!r && /Частное лицо/.test(r.innerText) && /Проверенный ИП/.test(r.innerText); }, null, 5000));
      await shot(page, 'status-cmp-' + (desktop ? 'desktop' : 'phone'));
      await page.evaluate(() => document.querySelector('.g-room-seg-b[data-view="feed"]').click());
      await page.evaluate(id => { closeModal(); showSeller(id); }, people.ip.id);
      await until(page, () => !!document.querySelector('.overlay.show .seller-hero-v46'));
      let t = await modalText(page);
      check(`${tag}: в профиле ИП — тот же статус, без строки «Частное лицо»`, /Проверенный ИП/.test(t) && /ИП проверен ГИММИ/.test(t) && !/Частное лицо/.test(t), t.slice(0, 500));
      check(`${tag}: у переключателя «Покупатель / Продавец» отметки нет`, await page.evaluate(() => !document.querySelector('.actions153 [data-status-v164]')));
      check(`${tag}: ИНН и имя ИП на страницу не приходят`, seen.length > 0 && !seen.some(x => x.includes(INN12) || x.includes('Секретов')), seen.length);
      check(`${tag}: ошибок нет`, !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
      await st.ctx.close();
    }

    /* Самозанятый: профиль «Частное лицо», ОГРН не спрашивают. */
    {
      const who = people.individual, st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who }), page = await st.open('');
      await page.waitForFunction(() => !!user && !!profile);
      await page.evaluate(() => openBusinessVerification());
      await until(page, () => !!document.getElementById('verifyKind'));
      const form = () => page.evaluate(() => ({ kind: verifyKind.value, ogrn: !document.querySelector('[data-verify-ogrn]').hidden, shop: !document.querySelector('[data-verify-shop]').hidden, ph: verifyInn.placeholder }));
      let f = await form();
      check('форма частного лица открыта на «Самозанятый», поля ОГРН нет', f.kind === 'self' && !f.ogrn && !f.shop && f.ph === '12 цифр', f);
      await page.selectOption('#verifyKind', 'company');
      f = await form();
      check('для юридического лица — ОГРН и напоминание о типе профиля', f.ogrn && f.shop && f.ph === '10 цифр', f);
      await page.selectOption('#verifyKind', 'self');
      await page.fill('#verifyName', 'Пример Пример');
      await page.fill('#verifyInn', '500100732250');
      await page.click('.overlay.show form button[type=submit]');
      check('неверная контрольная цифра: подсказка, на сервер ничего не ушло', await until(page, () => /Проверь ИНН/.test(document.getElementById('toast')?.innerText || '')) && admin(`select count(*) from public.hochu_business_verifications_v181 where seller_id = ${q(who.id)}`) === '0');
      await page.fill('#verifyInn', INN12);
      await shot(page, 'status-form');
      await page.click('.overlay.show form button[type=submit]');
      check('заявка самозанятого принята', await until(page, () => /На ручной проверке/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && admin(`select kind || '/' || status || '/' || ogrn from public.hochu_business_verifications_v181 where seller_id = ${q(who.id)}`) === 'self/pending/');
      check('форма: ошибок нет', !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);
      await st.ctx.close();
    }
    {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: boss, desktop: true }), page = await st.open('');
      await page.waitForFunction(() => !!user && isAdmin);
      S.rpc && calm();
      const mark = S.runAs(boss, `select public.hochu_verification_review_v181(${q(people.individual.id)}, 'approve', 'Сверено с открытым реестром', 'ИП и самозанятый — один человек')`);
      check('модератор одобрил — статус «Самозанятый»', admin(`select public.gimmi_seller_status(array[${q(people.individual.id)}::uuid]) #>> array[${q(people.individual.id)}, 's']`) === 'self', mark);
      await st.ctx.close();
    }
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`seller_status_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
