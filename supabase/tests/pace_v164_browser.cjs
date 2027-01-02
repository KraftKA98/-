// ГИММИ 164 (новый аудит: PERF-001, PERF-006, PERF-007, UX-001, A11Y-007, A11Y-008, SEO-007) · лишней работы на экране нет.
//  Шина изменений зовёт модуль только по его элементам; лента на входе не перестраивается больше двух раз, при возврате — ни разу,
//  а новая цена на карточке появляется; на входе и в чате нет одинаковых запросов; сообщение о сбое ждёт, пока его закроют;
//  название раздела объявляется, заголовок первого уровня один; пустая форма окно желания не держит, набранный вопрос — держит.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/pace_v164_browser.cjs
const fs = require('node:fs'), path = require('node:path'), S = require('./stand.cjs'), { chromium } = require('playwright');
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' — ' + JSON.stringify(extra)?.slice(0, 600))); };
/* Сколько раз менялся сам список (не содержимое карточек): одно срабатывание наблюдателя — одно перестроение. */
const watchLists = () => {
  const R = window.__lists = { home: 0, catalog: 0 };
  const seen = new Set(), look = () => { for (const [id, key] of [['homeRequests', 'home'], ['catalogRequests', 'catalog']]) { const h = document.getElementById(id); if (h && !seen.has(h)) { seen.add(h); new MutationObserver(list => list.some(r => [...r.addedNodes].some(n => n.matches?.('.wish-card[data-wish-id]'))) && R[key]++).observe(h, { childList: true }); } } if (seen.size === 2) first.disconnect(); };
  const first = new MutationObserver(look); first.observe(document, { childList: true, subtree: true });
};
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

(async () => {
  const port = Number(process.env.STAND_PORT || 8794), origin = 'http://localhost:' + port + '/', server = await S.serve(port), q = S.q, n = Date.now() % 100000;
  const buyer = S.addUser('pcb' + n), seller = S.addUser('pcs' + n);
  const force = sql => S.admin(`set session_replication_role = replica; ${sql}`);
  force(`insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) select ${q(seller.id)}, 'Вещь ${n}-' || i, 'Состояние: Новое', 'Спорт', 'Тюмень', 5000 + i, now() + interval '10 days', 'open' from generate_series(1, 12) i`);
  const own = force(`insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)}, 'Своё ${n}', 'Состояние: Новое', 'Спорт', 'Тюмень', 9000, now() + interval '10 days', 'open') returning id`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  const offer = force(`insert into public.offers (request_id,seller_id,price,description) values (${q(own)}, ${q(seller.id)}, 8000, 'Есть в наличии') returning id`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  force(`insert into public.messages (offer_id,sender_id,body) values (${q(offer)}, ${q(seller.id)}, 'Здравствуйте, вещь в наличии')`);
  const other = S.admin(`select id from public.requests where title = 'Вещь ${n}-3'`).trim();
  const html = fs.readFileSync(path.join(S.ROOT, 'index.html'), 'utf8');
  check('SEO-007: в исходной главной один H1', (html.match(/<h1[\s>]/g) || []).length === 1, html.match(/<h1[^>]*>[^<]*/g));
  const browser = await chromium.launch();
  try {
    /* ---------- Гость ---------- */
    const g = await S.openBrowser(browser, { origin, context: PHONE }), p = await g.open();
    await p.waitForFunction(() => document.querySelector('#homeRequests .wish-card[data-wish-id]'), null, { timeout: 30000 });
    await S.settle(p, 10000, 800);
    const bus = await p.evaluate(async () => {
      const turn = () => new Promise(r => setTimeout(r, 60)), got = { far: [], near: [], sweep: null }, add = markup => { const d = document.createElement('div'); d.innerHTML = markup; document.body.append(d); return d; };
      const off = gimmiCore.dom.on((records, seek) => got.near.push([records.length > 0, seek('.zz-pace').length]), { match: '.zz-pace' });
      const a = add('<p>чужое</p>'); await turn(); got.far = got.near.slice();
      const b = add('<p><i class="zz-pace"></i><i class="zz-pace"></i></p>'); await turn();
      const before = got.near.length; document.dispatchEvent(new Event('gimmi:refreshed')); got.sweep = got.near.slice(before)[0];
      off(); a.remove(); b.remove(); return got;
    });
    check('PERF-001: чужая разметка модуль не будит', bus.far.length === 0, bus);
    check('PERF-001: своя — будит один раз и приходит готовым списком', bus.near[0]?.[0] === true && bus.near[0]?.[1] === 2, bus);
    check('PERF-001: после обновления данных — один проход по всей странице', bus.sweep?.[0] === false && bus.sweep?.[1] === 2, bus);

    const heads = () => p.evaluate(() => [...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(h => h.offsetWidth && +(h.getAttribute('aria-level') || (/^H(\d)$/.exec(h.tagName) || [])[1]) === 1).map(h => h.textContent.trim()));
    const first = await heads();
    check('A11Y-007: на главной один заголовок первого уровня', first.length === 1, first);
    check('A11Y-007: на входе ничего не объявляется', await p.evaluate(() => $('routeSay').textContent === ''));
    for (const [page, name] of [['catalog', /каталог|желания/i], ['profile', /кабинет|профиль/i], ['home', /главная/i]]) {
      await p.evaluate(x => navigate(x), page); await S.settle(p, 6000, 500);
      const list = await heads(), said = await p.evaluate(() => $('routeSay').textContent);
      check('A11Y-007: ' + page + ' — один заголовок первого уровня, название объявлено', list.length === 1 && name.test(said), { list, said });
    }

    /* Сколько сообщение на экране (мс); сбой — не скрывается сам. */
    const life = text => p.evaluate(t => new Promise(done => { const from = performance.now(); toast(t); const box = $('toast'); (function look() { const ms = performance.now() - from; if (!box.offsetWidth || ms > 9000) done(Math.round(ms)); else setTimeout(look, 50); })(); }), text);
    const short = await life('Готово'), long = await life('Чат закрыт: сделка отменена, писать в ней больше нельзя. Переписку можно только прочитать.');
    check('UX-001: короткое сообщение — около 3,5 с', short >= 3300 && short < 5500, short);
    check('UX-001: сообщение в 90 знаков — не меньше 6 с', long >= 5800 && long < 8500, long);
    check('UX-001: сбой остаётся на экране', (await life('Не удалось сохранить. Попробуй ещё раз.')) > 9000);
    check('UX-001: у сбоя есть крестик 44 px, нажатие закрывает', await p.evaluate(() => { const r = $('toastX').getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }) && (await p.locator('#toastX').click(), await p.evaluate(() => !$('toast').offsetWidth)));
    check('UX-001: сообщение читается один раз (одна живая область)', await p.evaluate(() => { toast('Готово'); return [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].filter(el => el.textContent.includes('Готово')).length === 1; }));
    check('гость: ошибок на странице нет', g.pageErrors.length === 0, g.pageErrors);
    await g.ctx.close();

    /* ---------- Вошедший ---------- */
    const st = await S.openBrowser(browser, { origin, startAs: buyer, context: PHONE }), calls = [];
    const page = await st.ctx.newPage();
    page.on('pageerror', e => st.pageErrors.push(e.message));
    page.on('request', r => { const m = r.url().match(/\/rest\/v1\/rpc\/(\w+)/); if (!m || r.method() !== 'POST') return; const body = r.postData() || ''; for (const c of m[1] === 'gimmi_batch' ? JSON.parse(body).p_calls.map(c => [c.n, JSON.stringify(c.a)]) : [[m[1], body]]) calls.push(c[0] + ' ' + c[1]); });
    const twice = (...names) => [...new Set(calls.filter((c, i) => calls.indexOf(c) !== i && names.some(x => c.startsWith(x))))];
    await page.addInitScript(watchLists);
    await page.goto(origin); await page.waitForFunction(() => typeof user !== 'undefined' && user && window.gimmiTasks && refreshV164.own() && document.querySelector('#homeRequests .wish-card[data-wish-id]'), null, { timeout: 40000 });
    await S.settle(page, 12000, 1500);
    let lists = await page.evaluate(() => ({ ...__lists }));
    check('PERF-006: на входе главная строится не больше двух раз, скрытый каталог — ни разу', lists.home >= 1 && lists.home <= 2 && lists.catalog === 0, lists);
    check('PERF-007: на входе нет одинаковых запросов, скрытый кабинет ничего не спрашивает', twice('gimmi_public_profile', 'hochu_growth', 'gimi_mfa', 'hochu_outcomes', 'hochu_attention').length === 0 && !calls.some(c => /^(gimmi_public_profile|gimi_mfa)/.test(c)), calls);
    await page.evaluate(() => navigate('catalog')); await page.waitForSelector('#catalogRequests .wish-card[data-wish-id]'); await S.settle(page, 8000, 700);
    await page.evaluate(() => { __lists.home = 0; navigate('home'); }); await S.settle(page, 8000, 700);
    lists = await page.evaluate(() => ({ ...__lists }));
    check('PERF-006: возврат на главную ленту не перестраивает', lists.home === 0, lists);
    force(`update public.requests set budget = 77123, revision = revision + 1 where id = ${q(other)}`);
    await page.evaluate(() => { gData.invalidate('*'); return refreshAll(); });
    await page.waitForFunction(id => /77\s123/.test(document.querySelector(`#homeRequests [data-wish-id="${id}"]`)?.textContent || ''), other, { timeout: 15000 }).catch(() => {});
    const price = await page.evaluate(id => ({ text: document.querySelector(`#homeRequests [data-wish-id="${id}"]`)?.textContent, all: document.querySelectorAll('#homeRequests .wish-card[data-wish-id]').length, ids: new Set([...document.querySelectorAll('#homeRequests .wish-card[data-wish-id]')].map(c => c.dataset.wishId)).size }), other);
    check('PERF-006: новая цена появилась на карточке, карточки не задвоились', /77\s123/.test(price.text || '') && price.all === price.ids, price);

    await page.evaluate(() => navigate('profile')); await page.waitForSelector('#profileContent .profile-hero', { timeout: 15000 });
    check('кабинет рисуется при переходе в него', await page.evaluate(() => $('profileContent').innerText.length > 200));

    await page.evaluate(() => navigate('inbox')); await S.settle(page, 8000, 700); calls.length = 0;
    await page.evaluate(id => openChat(id), offer); await page.waitForFunction(() => /вещь в наличии/.test($('modal').textContent), null, { timeout: 15000 }); await S.settle(page, 8000, 900);
    check('PERF-007: чат — без повторов; короткую переписку о продолжении не спрашивает', twice('gimmi_', 'hochu_trade', 'hochu_comfort', 'hochu_chat_tools').length === 0 && !calls.some(c => c.startsWith('hochu_chat_tools_v37') && c.includes('older')), calls);
    await page.evaluate(() => closeModal());

    /* A11Y-008 */
    await page.evaluate(() => navigate('catalog')); const card = page.locator(`#catalogRequests [data-wish-id="${other}"]`);
    await card.waitFor({ timeout: 15000 }); await S.settle(page, 6000, 500); await card.focus(); await page.keyboard.press('Enter');
    await page.waitForSelector('#overlay.show #modal form', { timeout: 15000 }); await S.settle(page, 8000, 600);
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#overlay.show') && document.activeElement?.closest('.wish-card'), null, { timeout: 4000 }).catch(() => {});
    const back = await page.evaluate(id => ({ open: !!document.querySelector('#overlay.show'), on: !!document.activeElement?.closest(`[data-wish-id="${id}"]`), el: document.activeElement?.outerHTML.slice(0, 120) }), other);
    check('A11Y-008: Escape закрывает чужое желание с пустой формой, фокус — на карточке', !back.open && back.on, back);
    await card.focus(); await page.keyboard.press('Enter'); const ask = page.locator('#overlay.show #modal form textarea').first();
    await ask.waitFor({ state: 'attached', timeout: 15000 }); await S.settle(page, 8000, 600);
    await ask.evaluate(el => { for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; el.value = 'Какого цвета?'; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); });
    await page.keyboard.press('Escape'); await S.settle(page, 1500, 300);
    check('A11Y-008: набранный вопрос окно держит', await page.evaluate(() => !!document.querySelector('#overlay.show') && [...document.querySelectorAll('#modal textarea')].some(t => t.value === 'Какого цвета?')));
    check('вошедший: ошибок на странице нет', st.pageErrors.length === 0, st.pageErrors);
    await st.ctx.close();
  } catch (e) { check('сценарий дошёл до конца', false, String(e.message || e)); }
  await browser.close(); server.close();
  console.log(failed ? 'не пройдено: ' + failed : 'pace_v164: всё пройдено'); process.exit(failed ? 1 : 0);
})();
