// ГИММИ 151 · safety в браузере (изолированный стенд stand.cjs, база с миграцией 20270107125000):
// предупреждение под опасным сообщением и «Это не мошенничество», пометка у отправителя и «Оспорить», мягкий вопрос перед отправкой,
// причина отказа в форме желания, «На проверке» и обжалование, раздел «Безопасность» в панели модерации.
// Телефон 390 и компьютер 1280, светлая и тёмная тема; без ошибок в консоли и без горизонтальной прокрутки.
//   STAND_DB=gimi_safety PORT=8704 node supabase/tests/safety_v151_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const S = require('./stand.cjs'), { admin, q } = S;
const PORT = Number(process.env.PORT || 8704), BASE = '/gimi/', ORIGIN = `http://localhost:${PORT}${BASE}`, SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0, failed = 0, tag = '';
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + tag + ' · ' + name + (ok ? '' : ' — ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600))); };
const calm = () => { try { admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); } catch {} }; /* только стенд */
const M = '.overlay.show .modal';
const noScroll = page => page.evaluate(() => { const m = document.querySelector('.overlay.show .modal'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!m || m.scrollWidth <= m.clientWidth + 1); });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const until = async (page, fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
/* Памятка о безопасной сделке (v143) появляется в шапке переписки чуть позже и сдвигает сообщения — ждём её, чтобы нажатия попадали в цель. */
/* Нажатие с повтором: если сдвиг раскладки увёл цель из-под курсора, нажимаем ещё раз (как сделал бы человек). */
const tap = async (page, selector, done, arg) => {
  for (let i = 0; i < 3; i++) { await page.locator(selector).first().click({ timeout: 10000 }).catch(e => console.log('  tap: ' + e.message.split('\n')[0])); if (await until(page, done, arg, 3000)) return true; }
  console.log('  tap не сработал: ' + JSON.stringify(await page.evaluate(sel => { const b = document.querySelector(sel); if (!b) return 'нет элемента'; const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { r: [r.x, r.y, r.width, r.height], vh: innerHeight, top: top === b || b.contains(top) ? 'цель' : top?.outerHTML.slice(0, 160) }; }, selector)));
  return false;
};
/* Открыть переписку, когда предложение уже загружено (иначе сайт честно скажет «Диалог недоступен»). */
const openChatWhenReady = async (page, offer) => {
  if (!await until(page, id => typeof offers !== 'undefined' && offers.some(o => o.id === id), offer, 20000)) { await page.evaluate(() => refreshAll()).catch(() => {}); await until(page, id => typeof offers !== 'undefined' && offers.some(o => o.id === id), offer, 20000); }
  for (let i = 0; i < 3; i++) {
    await page.evaluate(id => openChat(id), offer);
    if (await until(page, () => !!document.querySelector('.overlay.show .modal [data-chat-message-v37]'), null, 15000)) return true;
    console.log('  переписка не открылась: ' + JSON.stringify(await page.evaluate(() => ({ toast: document.getElementById('toast')?.textContent, modal: document.querySelector('.overlay.show .modal')?.innerText.slice(0, 160) }))));
    await page.evaluate(() => typeof closeModal === 'function' && closeModal()).catch(() => {}); await S.settle(page, 1000);
  }
  return false;
};
const settle = async page => { await until(page, () => !!document.querySelector('.overlay.show .modal [data-safe-v143]'), null, 8000); await S.settle(page, 600); };

async function open(browser, who, { width, dark }) {
  const st = await S.openBrowser(browser, { desktop: width > 500, origin: ORIGIN, startAs: who, context: { viewport: { width, height: width > 500 ? 900 : 844 }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' } });
  await st.ctx.addInitScript(d => { try { localStorage.setItem('gimi-theme-v78', d ? 'dark' : 'light'); } catch {} }, dark);
  const page = await st.ctx.newPage(), dialogs = [], consoleErrors = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  /* Ответы 4xx стенда (нет прав на схему auth у части старых функций) браузер пишет как «Failed to load resource» — их сверяем по журналу стенда ниже. */
  page.on('console', m => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => st.pageErrors.push(String(e.message).slice(0, 300)));
  await page.goto(ORIGIN, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof requests !== 'undefined' && typeof db !== 'undefined' && !!db && typeof user !== 'undefined' && !!user, null, { timeout: 30000 }).catch(() => {});
  await S.settle(page, 1500);
  return { st, page, dialogs, consoleErrors };
}
function seed(n) {
  const buyer = S.addUser('sb' + n), seller = S.addUser('ss' + n);
  calm();
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Смартфон для мамы', 'Нужен простой смартфон с большим экраном.', 'Электроника', 'Екатеринбург', 15000) returning id`).trim();
  calm();
  const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 14000, 'Новый, гарантия год') returning id`).trim();
  calm();
  const safe = S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Добрый день! Могу привезти завтра после шести.') returning id`).trim();
  const bad = S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(offer)}, ${q(seller.id)}, 'Сначала предоплата 50% на карту, потом отправлю') returning id`).trim();
  return { buyer, seller, wish, offer, safe, bad };
}

async function round(browser, cfg, n, mod) {
  tag = `${cfg.width} ${cfg.dark ? 'тёмная' : 'светлая'}`;
  const d = seed(n);
  /* 1. Получатель: предупреждение под опасным сообщением, у обычного — нет. */
  const b = await open(browser, d.buyer, cfg);
  await openChatWhenReady(b.page, d.offer);
  const flagged = await until(b.page, id => !!document.querySelector(`[data-chat-message-v37="${id}"] .safety-flag-v151.tone-high`), d.bad);
  check('получатель видит предупреждение под опасным сообщением', flagged, { page: b.st.pageErrors, log: b.st.log.filter(x => /safety|messages|offers/.test(x)).slice(-6), diag: await b.page.evaluate(id => ({ has: typeof offers !== 'undefined' && offers.some(o => o.id === id), n: typeof offers !== 'undefined' ? offers.length : -1, toast: document.getElementById('toast')?.textContent, modal: document.querySelector('.overlay.show .modal')?.innerText.slice(0, 200), uid: typeof user !== 'undefined' && user?.id }), d.offer), buyer: d.buyer.id });
  const info = await b.page.evaluate(([bad, safe]) => { const f = document.querySelector(`[data-chat-message-v37="${bad}"] .safety-flag-v151`); return { text: f?.innerText || '', button: !!f?.querySelector('[data-safety-act-v151="not_fraud"]'), safe: !!document.querySelector(`[data-chat-message-v37="${safe}"] .safety-flag-v151`) }; }, [d.bad, d.safe]);
  check('в предупреждении — что подозрительно и что делать', /предоплат/i.test(info.text) && /безопасн|не переводите|при получении/i.test(info.text), info.text);
  check('есть кнопка «Это не мошенничество»', info.button);
  check('обычное сообщение без пометки', !info.safe);
  check('чат без горизонтальной прокрутки', await noScroll(b.page));
  await settle(b.page);
  const note = b.page.locator(M + ' [data-safe-v143]'), body = b.page.locator(M + ' .safe-body-v143'), expand = note.locator('[data-safe-open-v143]');
  check('общая памятка изначально свёрнута', await expand.isVisible() && await body.isHidden());
  await expand.click({ timeout: 3000 });
  check('по нажатию видны все четыре совета', await body.isVisible() && await body.locator('li').count() === 4);
  const compact = await b.page.evaluate(() => {
    const button = document.querySelector('[data-safe-fold-v143]'), panel = document.getElementById('safeBodyV143');
    const a=button.getBoundingClientRect(), r=panel.getBoundingClientRect();
    return { top:a.bottom<=r.top+1, hit:a.height>=44&&button.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2)), full:panel.scrollHeight<=panel.clientHeight+1, height:r.height, aria:button.getAttribute('aria-expanded')==='true'&&button.getAttribute('aria-controls')===panel.id };
  });
  check('«Понятно, свернуть» наверху, все советы без внутренней прокрутки', compact.top&&compact.hit&&compact.full&&compact.height<=170&&compact.aria, compact);
  await note.locator('[data-safe-fold-v143]').click();
  check('памятка снова свёрнута', await expand.isVisible() && await body.isHidden() && await expand.getAttribute('aria-expanded')==='false');
  if (n === 1) { await S.settle(b.page, 1500, 100); await b.page.evaluate(id => document.querySelector(`[data-chat-message-v37="${id}"]`)?.scrollIntoView({ block: 'end' }), d.bad); await S.settle(b.page, 1500, 100); await shot(b.page, 'chat-warning-390-light'); }
  const okShown = await tap(b.page, `[data-chat-message-v37="${d.bad}"] [data-safety-act-v151="not_fraud"]`, id => !!document.querySelector(`[data-chat-message-v37="${id}"] .safety-flag-v151.tone-ok`), d.bad);
  check('после «Это не мошенничество» предупреждение свёрнуто', okShown, { toast: await b.page.evaluate(() => document.getElementById('toast')?.textContent), errors: b.st.errors.filter(e => /safety/.test(e)), log: b.st.log.filter(x => /safety/.test(x)), html: await b.page.evaluate(id => document.querySelector(`[data-chat-message-v37="${id}"]`)?.outerHTML.slice(0, 400), d.bad) });
  check('отметка получателя сохранена на сервере', admin(`select bool_and(recipient_ok) from gimmi_v151_safety.chat_events where message_id = ${q(d.bad)}`) === 't');

  /* 2. Отправитель: видит, что собеседник получил предупреждение, и может оспорить; мягкий вопрос перед отправкой. */
  const s = await open(browser, d.seller, cfg);
  await openChatWhenReady(s.page, d.offer);
  check('отправитель видит пометку своего сообщения', await until(s.page, id => !!document.querySelector(`[data-chat-message-v37="${id}"] .safety-flag-v151.tone-own [data-safety-act-v151="dispute"]`), d.bad),
    { log: s.st.log.filter(x => /safety|messages/.test(x)), errors: s.st.errors.filter(x => /safety|messages/.test(x)), page: s.st.pageErrors, rows: await s.page.evaluate(() => document.querySelectorAll('.overlay.show .modal [data-chat-message-v37]').length), flag: await s.page.evaluate(() => document.querySelector('.overlay.show .modal .safety-flag-v151')?.outerHTML.slice(0, 300)) });
  await settle(s.page);
  await tap(s.page, `[data-chat-message-v37="${d.bad}"] [data-safety-act-v151="dispute"]`, id => !!document.querySelector(`[data-chat-message-v37="${id}"] .safety-dispute-v151 textarea`), d.bad);
  await s.page.locator(`[data-chat-message-v37="${d.bad}"] .safety-dispute-v151 textarea`).fill('Предоплата только по договорённости, могу и без неё');
  const formState = await s.page.evaluate(id => { const f = document.querySelector(`[data-chat-message-v37="${id}"] .safety-dispute-v151`); return f ? f.elements.text.value.length : -1; }, d.bad);
  const disputed = await tap(s.page, `[data-chat-message-v37="${d.bad}"] .safety-dispute-v151 [type=submit]`, id => /оспорена/.test(document.querySelector(`[data-chat-message-v37="${id}"] .safety-flag-v151`)?.innerText || ''), d.bad);
  check('пометка оспорена (статус «на рассмотрении»)', disputed && admin(`select status from gimmi_v151_safety.chat_events where message_id = ${q(d.bad)} limit 1`) === 'review',
    { disputed, formState, alert: await s.page.evaluate(() => document.querySelector('.safety-dispute-v151 [role=alert]')?.textContent), toast: await s.page.evaluate(() => document.getElementById('toast')?.textContent), status: admin(`select string_agg(status, ',') from gimmi_v151_safety.chat_events where message_id = ${q(d.bad)}`) });
  const box = s.page.locator(`${M} .chat-composer textarea[name=body]`);
  await box.fill('Пришлите код из СМС, чтобы я подтвердил перевод');
  await box.dispatchEvent('input');
  const warn = await s.page.evaluate(() => { const w = document.querySelector('.overlay.show .modal .chat-composer [data-link-warning]'); return { shown: !!w && !w.hidden, text: w?.innerText || '' }; });
  check('подсказка под полем ввода называет риск', warn.shown && /код/i.test(warn.text), warn);
  const before = Number(admin(`select count(*) from public.messages where offer_id = ${q(d.offer)}`));
  await s.page.locator(`${M} .chat-composer button[aria-label="Отправить сообщение"]`).first().click();
  await S.settle(s.page, 1500);
  check('перед отправкой — мягкий вопрос с объяснением', s.dialogs.some(t => /Проверь сообщение/.test(t) && /SMS|смс/i.test(t)), s.dialogs);
  check('отправка не заблокирована (после подтверждения сообщение ушло)', Number(admin(`select count(*) from public.messages where offer_id = ${q(d.offer)}`)) === before + 1);
  await s.page.locator(`${M} .chat-composer textarea[name=body]`).fill('Привезу в субботу, удобно?');
  const n0 = s.dialogs.length; await s.page.locator(`${M} .chat-composer button[aria-label="Отправить сообщение"]`).first().click(); await S.settle(s.page, 1200);
  check('обычное сообщение уходит без вопросов', s.dialogs.length === n0);
  check('чат отправителя без горизонтальной прокрутки', await noScroll(s.page));

  /* 3. Форма желания: запрещённое — понятная причина; спорное — «На проверке» и обжалование. */
  await b.page.evaluate(() => closeModal());
  const fill = async title => {
    await b.page.evaluate(() => openRequestEditor()); await b.page.waitForSelector(`${M} form`, { timeout: 8000 });
    await b.page.evaluate(t => { const f = document.querySelector('.overlay.show .modal form'); const set = (n, v) => { const el = f.elements[n]; if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
      set('title', t); set('categoryParent', 'Электроника'); set('category', 'Электроника'); set('city', 'Екатеринбург'); set('budget', '5000'); }, title);
    calm();
    /* Форма пошаговая: «Проверить желание» → шаги → «Подтвердить и опубликовать» (тот же путь, что у человека). */
    for (let i = 0; i < 7; i++) {
      const state = await b.page.evaluate(() => { const f = document.querySelector('.overlay.show .modal form [name=title]')?.form; if (!f) return 'gone'; if ((document.querySelector('.overlay.show .modal form [data-submit-feedback-v52]')?.textContent || '').trim()) return 'error'; const btn = [...f.querySelectorAll('[type=submit]')].filter(x => x.offsetParent).pop() || f.querySelector('[type=submit]'); const confirm = document.querySelector('.overlay.show .modal button[data-on-click^="confirmWishV42"]'); if (confirm && confirm.offsetParent) { confirm.click(); return 'confirm'; } if (btn.disabled) return 'busy'; f.requestSubmit(btn); return 'step'; });
      if (state === 'gone' || state === 'error') break;
      await S.settle(b.page, 1500);
    }
  };
  await fill('Куплю патроны 12 калибра');
  const rejected = await until(b.page, () => /Публикацию нельзя разместить/.test(document.querySelector('.overlay.show .modal form [data-submit-feedback-v52]')?.textContent || ''), null, 10000);
  const errText = await b.page.evaluate(() => document.querySelector('.overlay.show .modal form [data-submit-feedback-v52]')?.textContent || '');
  check('запрещённое: в форме причина отказа и раздел правил', rejected && /раздел \d+/.test(errText), errText);
  check('форма с причиной без горизонтальной прокрутки', await noScroll(b.page));
  if (n === 2) await shot(b.page, 'wish-form-reject-390-dark');
  await b.page.evaluate(() => closeModal());
  const toastText = [];
  await b.page.exposeFunction('safetyToastV151', t => toastText.push(t)).catch(() => {});
  await b.page.evaluate(() => { const base = toast; window.toast = toast = function (t) { window.safetyToastV151(String(t)); return base.apply(this, arguments); }; });
  await fill('Ищу пистолет для коллекции');
  const held = await until(b.page, () => !document.querySelector('.overlay.show .modal form [name=title]'), null, 12000);
  for (let i = 0; i < 20 && !toastText.some(t => /на проверку/.test(t)); i++) await S.settle(b.page, 1500, 100);
  const wishId = admin(`select id from public.requests where buyer_id = ${q(d.buyer.id)} and title = 'Ищу пистолет для коллекции'`);
  check('спорное желание сохранено скрытым и ушло в очередь', held && !!wishId && admin(`select is_hidden from public.requests where id = ${q(wishId)}`) === 't' && admin(`select status from gimmi_v151_safety.queue where request_id = ${q(wishId)}`) === 'pending');
  check('сообщение «отправлено на проверку»', toastText.some(t => /на проверку/.test(t)), toastText);
  const detail = await until(b.page, () => !!document.querySelector('.overlay.show .modal .safety-hold-v151 .safety-chip-v151'), null, 10000);
  check('в карточке желания — «На проверке», причина и обжалование', detail && await b.page.evaluate(() => { const x = document.querySelector('.overlay.show .modal .safety-hold-v151'); return /На проверке/.test(x.innerText) && /Пистолет|оружи/i.test(x.innerText) && !!x.querySelector('.safety-appeal-v151'); }));
  // ГИММИ 158 (AUDIT-083, 107): блок после публикации не обещает, что продавцы уже видят желание на проверке.
  check('после публикации спорного желания — «ждёт проверки», без «Поделиться» и «Позвать продавца»', await b.page.evaluate(() => { const x = document.querySelector('.overlay.show .modal [data-published-v158]'); return !!x && /ждёт проверки/.test(x.innerText) && !/уже видят|Позвать продавца|Поделиться/.test(x.innerText); }), await b.page.evaluate(() => document.querySelector('.overlay.show .modal [data-published-v158]')?.innerText || 'нет блока'));
  check('общий статус «Ждём предложений» скрыт, пока желание на проверке', await b.page.evaluate(() => { const a = document.querySelector('.overlay.show .modal aside.next-step-v58'); return !a || getComputedStyle(a).display === 'none'; }));
  check('карточка желания без горизонтальной прокрутки', await noScroll(b.page));
  await b.page.locator(`${M} .safety-appeal-box-v151 > summary`).click();
  await b.page.locator(`${M} .safety-appeal-v151 textarea`).fill('Ищу коллекционный пневматический пистолет без лицензии, это разрешено.');
  await b.page.locator(`${M} .safety-appeal-v151 [type=submit]`).click();
  check('обжалование отправлено', await until(b.page, () => /Обжалование на рассмотрении/.test(document.querySelector('.overlay.show .modal .safety-hold-v151')?.innerText || ''), null, 10000)
    && admin(`select status from gimmi_v151_safety.queue where request_id = ${q(wishId)}`) === 'appealed');
  if (n === 4) await shot(b.page, 'wish-on-review-1280-dark');
  await b.page.evaluate(() => { closeModal(); navigate('activity'); });
  await until(b.page, id => /Обжалование|На проверке/.test(document.querySelector(`#activityContent [data-id="${id}"]`)?.innerText || ''), wishId, 15000);
  const chip = await b.page.evaluate(id => document.querySelector(`#activityContent [data-id="${id}"]`)?.innerText || '', wishId);
  check('в «Моих делах» у желания статус проверки', /Обжалование|На проверке/.test(chip), chip);

  /* 4. Модератор: раздел «Безопасность». */
  if (mod) {
    const m = await open(browser, mod, cfg);
    await m.page.evaluate(() => navigate('admin'));
    check('вкладка «Безопасность» в панели модерации', await until(m.page, () => !!document.querySelector('[data-safety-admin-tab-v151]'), null, 20000));
    await S.adminTab(m.page, 'safety');
    check('разделы: публикации, обжалования, отправители, чаты, история, правила, точность', await until(m.page, () => document.querySelectorAll('#adminSafetyV151 [data-sa-view-v151]').length === 7, null, 10000));
    await m.page.locator('#adminSafetyV151 [data-sa-view-v151="appeals"]').click();
    const item = `#adminSafetyV151 [data-sa-item-v151]`;
    check('обжалование в очереди с причинами срабатывания', await until(m.page, () => [...document.querySelectorAll('#adminSafetyV151 [data-sa-item-v151]')].some(x => /пистолет/i.test(x.innerText) && /Обжалование/.test(x.innerText)), null, 10000));
    check('вкладки панели не дублируются', await m.page.evaluate(() => { const t = [...document.querySelectorAll('#adminContent button[data-on-click^="adminSwitchSection("]')].map(b => b.getAttribute('data-on-click')); return t.length === new Set(t).size && t.length >= 5; }),
      await m.page.evaluate(() => [...document.querySelectorAll('#adminContent button[data-on-click^="adminSwitchSection("]')].map(b => b.textContent.trim())));
    if (n === 3) { await m.page.evaluate(() => document.getElementById('adminSafetyV151')?.scrollIntoView({ block: 'start' })); await S.settle(m.page, 1500, 100); await shot(m.page, 'admin-safety-1280-light'); }
    const target = m.page.locator(item, { hasText: 'Ищу пистолет для коллекции' }).first();
    await target.locator('.sa-reason-v151').fill('Огнестрельное и похожее на него оружие запрещено, раздел 7');
    await target.locator('[data-sa-decide-v151="reject"]').click();
    await S.settle(m.page, 1500);
    check('отклонение: желание скрыто, автор получил уведомление с причиной', admin(`select status from gimmi_v151_safety.queue where request_id = ${q(wishId)}`) === 'rejected'
      && admin(`select count(*) from public.notifications where recipient_id = ${q(d.buyer.id)} and title like 'Обжалование рассмотрено%' and body like '%раздел 7%'`) === '1');
    await m.page.locator('#adminSafetyV151 [data-sa-view-v151="chat"]').click();
    check('чаты: помеченные сообщения с приоритетом', await until(m.page, () => document.querySelectorAll('#adminSafetyV151 [data-sa-event-v151]').length > 0, null, 10000));
    // Аудит 118, п. 844: своё желание и своё сообщение проверяет другой — вместо кнопок причина.
    const own = admin(`set session_replication_role = replica; with r as (insert into public.requests (buyer_id, title, description, category, city, budget, expires_at, status, is_hidden) values (${q(mod.id)}, 'Желание модератора', 'Текст', 'Спорт', 'Екатеринбург', 9000, now() + interval '30 days', 'open', true) returning id), g as (insert into gimmi_v151_safety.queue (kind, request_id, user_id, status) select 'request', id, ${q(mod.id)}, 'pending' from r returning id), e as (insert into gimmi_v151_safety.chat_events (source, message_id, sender_id, rule_code, level, fragment) select 'offer', gen_random_uuid(), ${q(mod.id)}, (select code from gimmi_v151_safety.rules where scope = 'chat' order by code limit 1), 'high', 'карта модератора' returning id) select (select id from g) || ' ' || (select id from e)`).split('\n')[0].split(' ');
    const noButtons = async (view, hold, action) => {
      await m.page.locator(`#adminSafetyV151 [data-sa-view-v151="${view}"]`).click();
      await until(m.page, h => document.querySelector(h), hold, 10000);
      return m.page.evaluate(([h, a]) => { const x = document.querySelector(h); return { note: x?.querySelector('[data-sa-own]')?.innerText || '', buttons: x ? x.querySelectorAll(a).length : -1 }; }, [hold, action]);
    };
    const [mine, said] = [await noButtons('listings', `[data-sa-item-v151="${own[0]}"]`, '[data-sa-decide-v151], textarea'), await noButtons('chat', `[data-sa-event-v151="${own[1]}"]`, '[data-sa-event-act-v151]')];
    check('своё желание в очереди: причина вместо кнопок', /^Это твоя публикация\. .*(Решит другой модератор|Сейчас решить некому)/s.test(mine.note) && mine.buttons === 0, mine);
    check('своё помеченное сообщение: причина вместо кнопок', /^Это твоё сообщение\. /.test(said.note) && said.buttons === 0, said);
    if (n === 1 || n === 4) await shot(m.page, `own-${n}`);
    admin(`delete from gimmi_v151_safety.queue where id = ${own[0]}; delete from gimmi_v151_safety.chat_events where id = ${own[1]}; delete from public.requests where buyer_id = ${q(mod.id)} and title = 'Желание модератора'`);
    await m.page.locator('#adminSafetyV151 [data-sa-view-v151="rules"]').click();
    check('правила: переключатели для модератора, правка выражений — только владельцу', await until(m.page, () => document.querySelectorAll('#adminSafetyV151 [data-sa-toggle-v151]').length > 40 && !document.querySelector('#adminSafetyV151 [data-sa-rule-form-v151]'), null, 10000));
    await m.page.locator('#adminSafetyV151 [data-sa-view-v151="stats"]').click();
    check('точность: таблица по правилам', await until(m.page, () => !!document.querySelector('#adminSafetyV151 .sa-table-v151'), null, 10000));
    await m.page.locator('#adminSafetyV151 [data-sa-view-v151="history"]').click();
    check('история решений', await until(m.page, () => /отклонен|обжалование/i.test(document.querySelector('#adminSafetyV151 .sa-table-v151')?.innerText || ''), null, 10000));
    check('панель модерации без горизонтальной прокрутки', await noScroll(m.page));
    check('модератор: без ошибок страницы и консоли', !m.st.pageErrors.length && !m.consoleErrors.length, [...m.st.pageErrors, ...m.consoleErrors]);
    await m.st.ctx.close();
  }
  check('покупатель: без ошибок страницы и консоли', !b.st.pageErrors.length && !b.consoleErrors.length, [...b.st.pageErrors, ...b.consoleErrors]);
  const mineErr = [b, s].flatMap(x => x.st.errors).filter(e => /gimmi_safety/.test(e));
  check('запросы safety без ошибок сервера', !mineErr.length, mineErr);
  check('продавец: без ошибок страницы и консоли', !s.st.pageErrors.length && !s.consoleErrors.length, [...s.st.pageErrors, ...s.consoleErrors]);
  await b.st.ctx.close(); await s.st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT, BASE), browser = await chromium.launch();
  const mod = S.addUser('smod', { moderator: true });
  try {
    const rounds = [[{ width: 390, dark: false }, 1, null], [{ width: 390, dark: true }, 2, mod], [{ width: 1280, dark: false }, 3, mod], [{ width: 1280, dark: true }, 4, null]];
    for (const [cfg, n, m] of rounds) if (!process.env.ROUNDS || process.env.ROUNDS.split(',').includes(String(n))) await round(browser, cfg, n, m);
  } catch (e) { failed++; console.log('FAIL  исключение: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
