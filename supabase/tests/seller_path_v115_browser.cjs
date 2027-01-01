// Путь продавца от ссылки на желание до предложения, чата и жалобы — кнопками, на изолированном стенде (stand.cjs), телефон и компьютер.
// Запуск: node supabase/tests/seller_path_v115_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8141), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const M = '.overlay.show .modal', form = M + ' form';
const modalText = page => page.evaluate(() => document.querySelector('.overlay.show .modal')?.innerText.replace(/\n+/g, ' / ') || '');
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
// Желания для сценария создаём подряд: прошлые публикации не должны упереться в ограничение частоты, оно проверяется отдельно.
const seed = (who, title, extra = '') => { admin(`delete from gimi_launch_private.rate_windows where actor = ${q(who.id)}`); const id = S.runAs(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(who.id)},${q(title)},'секретное описание','Электроника','Екатеринбург',9000) returning id`).trim(); if (extra) admin(`update public.requests set ${extra} where id = ${q(id)}`); return id; };
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const press = async (page, selector) => { const el = page.locator(selector).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ timeout: 8000 }); await S.settle(page, 700); };
const login = async (page, who, password = 'secret-password') => { await page.fill(M + ' input[name=email]', who.email); await page.fill(M + ' input[name=password]', password); await page.click(M + ' button[type=submit][value=login]'); };
async function publishWish(page, title, budget) {
  await page.fill('#wishInputV64', title); await page.click('#wishBarV64 button[type=submit]'); await page.waitForSelector(form + ' [name=title]'); await S.settle(page, 900);
  const next = async () => { const b = page.locator(form + ' .wizard-actions-v59 button[data-main-action-v51]:visible').first(); if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await S.settle(page, 500); } };
  if (!await page.locator(form + ' [name=budget]').isVisible()) await next();
  await page.fill(form + ' [name=budget]', String(budget));
  for (let i = 0; i < 3 && !await page.locator(form + ' [type=submit]').isVisible(); i += 1) await next();
  await press(page, form + ' [type=submit]');
  const confirm = page.locator('#wishPublishConfirmV42'); if (await confirm.count()) { await confirm.scrollIntoViewIfNeeded(); await confirm.click(); }
  await S.settle(page, 3500, 500);
}
const stubShare = ctx => ctx.addInitScript(() => { window.__shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.__shared.push(data); } }); });
const noisy = st => [...new Set(st.errors)].filter(e => !/42501/.test(e));

/* Аудит 164.3.136, BIZ-004: гость заполняет форму без входа, вход спрашиваем перед отправкой. */
const guestOffer = async p => { const f = '.overlay.show .modal form[data-recover^="offer-"]'; await p.fill(f + ' [name=price]', '41000'); await p.fill(f + ' [name=description]', 'Есть в наличии, привезу'); await p.locator(f + ' [type=submit]').click(); await p.waitForSelector('.overlay.show .modal .auth-lead-v65'); await S.settle(p, 1500, 500); };
(async () => {
  admin(`truncate public.requests cascade`);
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  try {
    for (const desktop of [false, true]) {
      const tag = desktop ? 'компьютер' : 'телефон', pre = desktop ? 'd' : 'm', n = Date.now() % 100000;
      const buyer = S.addUser('buyer' + n), seller = S.addUser('seller' + n), moder = S.addUser('moder' + n, { moderator: true });
      const title = `Диван угловой серый ${tag} ${n}`;
      console.log(`\n=== ${tag.toUpperCase()} ===\n1. Покупатель публикует желание и делится ссылкой`);
      const A = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: buyer }); if (!desktop) await stubShare(A.ctx);
      const a = await A.open();
      await publishWish(a, title, 45000);
      const wish = admin(`select id from public.requests where buyer_id = ${q(buyer.id)} and title = ${q(title)}`);
      check(`${tag}: покупатель опубликовал желание кнопками (одна запись в базе стенда)`, /^[0-9a-f-]{36}$/.test(wish) && count('public.requests', `buyer_id = ${q(buyer.id)}`) === 1, { wish, errors: noisy(A), text: await modalText(a) });
      await a.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, wish); await S.settle(a, 900);
      await press(a, M + ' [data-on-click*="shareWish"]');
      /* Новый аудит, п. 509: сначала окно «Отправить желание» с готовым текстом; ссылка — в конце текста, с меткой share=1. */
      await press(a, `dialog.wsend-v164 [data-share-go="${desktop ? 'copy' : 'send'}"]`);
      await a.waitForFunction(d => d || window.__shared?.length, desktop).catch(() => {}); if (desktop) await a.waitForFunction(() => /скопированы/.test(document.getElementById('toast')?.innerText || '')).catch(() => {});
      const sharedText = desktop ? await a.evaluate(() => navigator.clipboard.readText()) : await a.evaluate(() => window.__shared[0]?.text || ''), link = (sharedText.match(/https?:\/\/\S+$/) || [''])[0];
      check(`${tag}: «Поделиться» ${desktop ? 'копирует' : 'передаёт в системное меню'} текст с названием и ссылкой open/?wish=<id> от текущего базового пути (своей страницы у нового желания ещё нет)`, link === `${ORIGIN}open/?wish=${wish}&share=1` && sharedText.includes(title), sharedText);
      check(`${tag}: в ссылке нет старого домена, адреса сервера и личных данных`, !/supabase|functions\/v1|hochu-share|github\.io|@|buyer/.test(link), link);
      await shot(a, pre + '-01-share');

      console.log('2. Гость открывает ссылку, как после пересылки в мессенджере');
      const B = await S.openBrowser(browser, { desktop, origin: ORIGIN });
      const b = await B.open(link.slice(ORIGIN.length)); await b.waitForSelector(M, { timeout: 15000 }).catch(() => {}); await S.settle(b, 800);
      const card = await modalText(b);
      check(`${tag}: открыта именно эта карточка — не главная, не каталог и не код страницы`, card.includes(title) && /45[\s ]000/.test(card) && !/<!doctype|<html|charset=/i.test(card), card.slice(0, 300));
      check(`${tag}: в карточке гостю не видны почта и телефон покупателя`, !card.includes(buyer.email) && !/\+7\d{10}/.test(card));
      /* Новый аудит, п. 401: у открытого желания свой адрес — ?wish=<id>; других параметров и личных данных в нём нет. */
      check(`${tag}: адрес после открытия — только номер желания, без личных данных`, /^\?(go=catalog&)?wish=[0-9a-f-]{36}$/.test(new URL(b.url()).search) && b.url().includes(wish) && !/@/.test(b.url()), b.url());
      await shot(b, pre + '-02-guest-card');
      await press(b, S.wishAction('button[data-on-click^="openOffer("]')); await guestOffer(b);
      const authText = await modalText(b);
      check(`${tag}: гость заполнил предложение — перед отправкой вход с объяснением`, authText.includes('Войди, чтобы предложить вариант по желанию “' + title.slice(0, 20)) && /вернём тебя в эту форму/.test(authText), authText.slice(0, 260));
      check(`${tag}: запомнен только идентификатор желания, в адресе нет личных данных`, await b.evaluate(() => { const v = JSON.parse(localStorage.getItem('gimi_offer_return_v115') || 'null'); return !!v && Object.keys(v).sort().join() === 'at,id,wait'; }) && !/@|token|email|phone/.test(b.url()), b.url());
      await shot(b, pre + '-03-auth');
      await login(b, seller, 'wrong-password'); await S.settle(b, 1200, 500);
      check(`${tag}: неверный пароль — окно входа на месте, возврат не потерян`, /Вход в ГИММИ/.test(await modalText(b)) && await b.evaluate(() => !!localStorage.getItem('gimi_offer_return_v115')));
      await login(b, seller);
      await b.waitForSelector(form + ' [name=price]', { timeout: 20000 }).catch(() => {}); await S.settle(b, 700);
      const offerForm = await modalText(b);
      check(`${tag}: после входа продавец возвращён к этому желанию, открыта форма ответа`, /Предложить вариант/.test(offerForm) && offerForm.includes(title) && await b.locator(form + ' [name=price]').count() === 1, offerForm.slice(0, 260));
      check(`${tag}: автоматически ничего не отправлено`, count('public.offers', `request_id = ${q(wish)}`) === 0 && await b.evaluate(() => !localStorage.getItem('gimi_offer_return_v115')));
      await shot(b, pre + '-04-offer-form');

      console.log('3. Продавец вручную отправляет предложение; покупатель видит его и уведомление');
      await b.fill(form + ' [name=price]', '42000'); await b.fill(form + ' [name=description]', 'Есть такой диван в наличии, привезу завтра.');
      for (const sel of await b.locator(form + ' select[required], ' + form + ' input[required]').all()) { if (await sel.isVisible() && !(await sel.inputValue().catch(() => 'x'))) { const tagName = await sel.evaluate(e => e.tagName); if (tagName === 'SELECT') await sel.selectOption({ index: 1 }).catch(() => {}); else if (await sel.getAttribute('type') !== 'file') await sel.fill('1').catch(() => {}); } }
      await press(b, form + ' [type=submit]'); await S.settle(b, 3500, 500);
      const offer = admin(`select id from public.offers where request_id = ${q(wish)} and seller_id = ${q(seller.id)}`);
      check(`${tag}: предложение отправлено кнопкой — одна запись, цена 42000`, /^[0-9a-f-]{36}$/.test(offer) && admin(`select price::int from public.offers where id = ${q(offer || '00000000-0000-0000-0000-000000000000')}`) === '42000', { offer, errors: noisy(B), text: (await modalText(b)).slice(0, 300), toast: await b.evaluate(() => document.getElementById('toast')?.innerText) });
      await a.reload({ waitUntil: 'load' }); await a.waitForFunction(() => typeof offers !== 'undefined' && offers.length > 0, null, { timeout: 20000 }).catch(() => {}); await S.settle(a, 1500, 500);
      await a.evaluate(id => showRequest(id), wish); await S.settle(a, 1500, 500);
      const buyerCard = await modalText(a);
      check(`${tag}: покупатель видит предложение в своей карточке`, /42[\s ]000/.test(buyerCard) && /привезу завтра|Тест seller/.test(buyerCard), buyerCard.slice(0, 400));
      await shot(a, pre + '-05-buyer-offer');
      admin('select gimmi_outbox.drain()'); // уведомления ставит очередь записи
      const notes = count('public.notifications', `recipient_id = ${q(buyer.id)}`);
      await a.evaluate(() => { closeModal(); return openNotifications(); }); await S.settle(a, 1500, 500);
      const noteText = await modalText(a);
      check(`${tag}: у покупателя появилось уведомление о предложении (в базе и в списке на экране)`, notes >= 1 && /предложени/i.test(noteText), { notes, text: noteText.slice(0, 300) });
      await shot(a, pre + '-06-buyer-notice');

      console.log('4. Чат, жалоба, выход, модератор');
      await b.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openChat(id); }, offer); await b.waitForSelector(M + ' form[data-on-submit*="sendMessage"]', { timeout: 10000 }).catch(() => {});
      const field = b.locator(M + ' form[data-on-submit*="sendMessage"] textarea, ' + M + ' form[data-on-submit*="sendMessage"] input[type=text], ' + M + ' form[data-on-submit*="sendMessage"] input:not([type])').first();
      await field.fill('Здравствуйте! Могу показать диван сегодня вечером.'); await press(b, M + ' form[data-on-submit*="sendMessage"] button[aria-label="Отправить сообщение"]'); await S.settle(b, 2000, 500);
      check(`${tag}: продавец отправил сообщение в чат`, count('public.messages', `offer_id = ${q(offer)} and sender_id = ${q(seller.id)}`) === 1, { errors: noisy(B), text: (await modalText(b)).slice(0, 300) });
      await a.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); openChat(id); }, offer); await S.settle(a, 2500, 500);
      check(`${tag}: покупатель видит это сообщение в чате`, /показать диван сегодня вечером/.test(await modalText(a)), (await modalText(a)).slice(0, 300));
      await shot(a, pre + '-07-chat');
      const afield = a.locator(M + ' form[data-on-submit*="sendMessage"] textarea, ' + M + ' form[data-on-submit*="sendMessage"] input[type=text], ' + M + ' form[data-on-submit*="sendMessage"] input:not([type])').first();
      await afield.fill('Добрый день, давайте в 19:00.'); await press(a, M + ' form[data-on-submit*="sendMessage"] button[aria-label="Отправить сообщение"]'); await S.settle(a, 1500, 500);
      check(`${tag}: покупатель ответил — в чате два сообщения`, count('public.messages', `offer_id = ${q(offer)}`) === 2);
      await b.evaluate(id => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(id); }, wish); await S.settle(b, 900);
      await b.evaluate(() => { for (let d = document.querySelector('.overlay.show .modal [data-on-click*="openReport(\'request\'"]')?.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; });
      await press(b, M + ' [data-on-click*="openReport(\'request\'"]');
      await b.locator(M + ' form [name=reason]').selectOption({ index: 1 }).catch(() => {}); await b.fill(M + ' form [name=details]', 'Тестовая жалоба со стенда').catch(() => {});
      await press(b, M + ' form button'); await S.settle(b, 1500, 500);
      check(`${tag}: жалоба на желание отправлена кнопками`, count('public.hochu_reports', `reporter_id = ${q(seller.id)} and target_id = ${q(wish)}`) === 1, { errors: noisy(B), text: (await modalText(b)).slice(0, 200) });
      await b.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); return signOut(); }); await S.settle(b, 2500, 500);
      check(`${tag}: выход из аккаунта — на странице гость, личные списки очищены`, await b.evaluate(() => !user && offers.length === 0 && notifications.length === 0));
      const C = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: moder }), c = await C.open();
      await c.evaluate(() => navigate('admin')); await S.settle(c, 3000, 500);
      const adminText = await c.evaluate(() => document.getElementById('admin')?.innerText.replace(/\n+/g, ' / ') || '');
      check(`${tag}: модератор видит эту жалобу в своём разделе`, /Жалобы: [1-9]/.test(adminText) && /Тестовая жалоба со стенда/.test(adminText), adminText.slice(0, 400));
      await shot(c, pre + '-08-moderator');
      const D = await S.openBrowser(browser, { desktop, origin: ORIGIN, startAs: seller }), d = await D.open();
      await d.evaluate(() => navigate('admin')); await S.settle(d, 1500, 500);
      check(`${tag}: обычному продавцу раздел модератора не показывает жалобы`, !/Тестовая жалоба со стенда/.test(await d.evaluate(() => document.body.innerText)));
      check(`${tag}: ошибок страницы за весь путь нет`, [A, B, C, D].every(x => x.pageErrors.length === 0), [A, B, C, D].flatMap(x => x.pageErrors));
      check(`${tag}: стенд обслужил все запросы сам (к рабочему проекту обращений нет)`, [A, B, C, D].every(x => x.unhandled.length === 0), [A, B, C, D].flatMap(x => x.unhandled));
      for (const x of [A, B, C, D]) await x.ctx.close();

      console.log('5. Недоступные карточки и возврат, когда желание закрылось');
      const closed = seed(buyer, 'Закрытое желание стенда', "status = 'closed'");
      const hidden = seed(buyer, 'Скрытое желание стенда', 'is_hidden = true');
      const G = await S.openBrowser(browser, { desktop, origin: ORIGIN });
      let g = await G.open('?wish=' + hidden); await S.settle(g, 1500, 500); let t = await modalText(g);
      check(`${tag}: скрытая карточка — сообщение «Желание недоступно», данные не раскрыты`, /Желание недоступно/.test(t) && !/Скрытое желание|секретное/.test(await g.evaluate(() => document.body.innerText)), t.slice(0, 200));
      await shot(g, pre + '-09-gone');
      g = await G.open('?wish=11111111-2222-4333-8444-555555555555'); await S.settle(g, 1500, 500); t = await modalText(g);
      check(`${tag}: удалённая (несуществующая) карточка — то же сообщение`, /Желание недоступно/.test(t), t.slice(0, 200));
      g = await G.open('?wish=' + closed); await S.settle(g, 1500, 500); t = await modalText(g);
      check(`${tag}: закрытая карточка гостю не отдаётся базой — только «Желание закрыто» и похожие желания, без её данных и кнопки ответа`, /Желание закрыто/.test(t) && !/Закрытое желание стенда/.test(await g.evaluate(() => document.body.innerText)) && await g.locator(M + ' [data-on-click*="openOffer"]:visible').count() === 0, t.slice(0, 300));
      const live2 = seed(buyer, 'Кресло для возврата');
      g = await G.open('?wish=' + live2); await g.waitForSelector(S.wishAction('button[data-on-click^="openOffer("]'), { timeout: 15000 }); await press(g, S.wishAction('button[data-on-click^="openOffer("]')); await guestOffer(g);
      admin(`update public.requests set status = 'closed' where id = ${q(live2)}`);
      const seller2 = S.addUser('seller2' + n); await login(g, seller2); await g.waitForSelector(M + ' [data-offer-note-v115]', { timeout: 20000 }).catch(() => {}); t = await modalText(g);
      check(`${tag}: желание закрылось, пока человек входил — ему объяснено, почему предложить нельзя, и предложены другие желания`, /Желание недоступно/.test(t) && /предложить вариант по нему уже нельзя/.test(t) && await g.locator(form + ' [name=price]').count() === 0, t.slice(0, 300));
      await G.ctx.close();
    }

    console.log('\n6. Регистрация с подтверждением почты: ссылка из письма в новой вкладке того же браузера');
    { const n = Date.now() % 100000, buyer = S.addUser('buyerc' + n), fresh = S.addUser('newseller' + n);
      const wish = seed(buyer, 'Стол письменный для подтверждения');
      const E = await S.openBrowser(browser, { desktop: true, origin: ORIGIN, confirmEmail: true }), e = await E.open('?wish=' + wish);
      await e.waitForSelector(S.wishAction('button[data-on-click^="openOffer("]'), { timeout: 15000 }); await press(e, S.wishAction('button[data-on-click^="openOffer("]')); await guestOffer(e);
      await e.click(M + ' [data-auth-tab-v77="signup"]'); await e.fill(M + ' input[name=email]', fresh.email); await e.fill(M + ' input[name=password]', 'secret-password');
      for (const name of ['consent_terms', 'consent']) await e.check(`${M} input[name=${name}]`);
      await e.click(M + ' button[type=submit][value=signup]'); await S.settle(e, 1500, 500);
      const note = await modalText(e);
      /* Новый аудит, п. 557: окно «Проверь почту» показывает адрес, на который ушло письмо (решение владельца). */
      check('после регистрации объяснено, как вернуться в карточку; в окне виден адрес, куда ушло письмо', /Проверь почту/.test(note) && /Подтверди почту/.test(note) && /в этом же браузере/.test(note) && /вернём тебя в карточку желания/.test(note) && note.includes(fresh.email), note.slice(0, 300));
      const exp = Math.floor(Date.now() / 1000) + 86400, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
      const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: fresh.id, role: 'authenticated', exp, email: fresh.email })}.c3RhbmQ`; // подпись — строка в base64url: сайт сам разбирает ключ из ссылки (п. 572), supabase-js проверяет формат
      const tab = await E.open(`#access_token=${token}&refresh_token=stand&expires_in=86400&expires_at=${exp}&token_type=bearer&type=signup`);
      await tab.waitForSelector(form + ' [name=price]', { timeout: 20000 }).catch(() => {}); const t = await modalText(tab);
      check('ссылка из письма в новой вкладке: открыта форма ответа на то же желание, ничего не отправлено', /Предложить вариант/.test(t) && /Стол письменный для подтверждения/.test(t) && count('public.offers', `request_id = ${q(wish)}`) === 0, t.slice(0, 300));
      check('в адресе новой вкладки — только номер желания (п. 401), без почты и кода подтверждения', /^(\?(go=catalog&?)?(wish=[0-9a-f-]{36})?)?$/.test(new URL(tab.url()).search) && !/@|token|code=/.test(tab.url()), tab.url());
      await E.ctx.close();
      const F = await S.openBrowser(browser, { desktop: false, origin: ORIGIN, confirmEmail: true }), f = await F.open('?wish=' + wish), other = S.addUser('other' + n), fresh2 = S.addUser('pending' + n);
      await f.waitForSelector(S.wishAction('button[data-on-click^="openOffer("]'), { timeout: 15000 }); await press(f, S.wishAction('button[data-on-click^="openOffer("]')); await guestOffer(f);
      await f.click(M + ' [data-auth-tab-v77="signup"]'); await f.fill(M + ' input[name=email]', fresh2.email); await f.fill(M + ' input[name=password]', 'secret-password');
      for (const name of ['consent_terms', 'consent']) await f.check(`${M} input[name=${name}]`);
      await f.click(M + ' button[type=submit][value=signup]'); await S.settle(f, 1200, 500);
      await f.evaluate(() => { closeModal(); openAuth(); }); await S.settle(f, 500); await login(f, other); await S.settle(f, 4500, 500);
      check('возврат ждал другой аккаунт: вошедшему форму ответа не открываем', await f.locator(form + ' [name=price]').count() === 0 && await f.evaluate(() => !localStorage.getItem('gimi_offer_return_v115')), await modalText(f));
      await F.ctx.close(); }
  } catch (error) { failed += 1; console.log('FAIL  сценарий прерван — ' + error.message.split('\n')[0]); }
  await browser.close(); server.close();
  console.log(`\nИтого: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
