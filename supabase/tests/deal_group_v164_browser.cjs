// Аудит 164.3.136, предложения, переписка и сделка. Проверяется и экран, и запись в базе стенда.
//  unit  · FIX-001: единица цены, выбранная в первый раз, остаётся в списке, на проверке и в записи желания;
//  money · FIX-004, UX-011, UX-016: почасовая ставка сравнивается со ставкой, в услуге нет слов о товаре, в чате цена один раз;
//  send  · FIX-005, UX-012, A11Y-001: ответ потерян — повтор не даёт второго сообщения; без сети одна строка у поля; у сообщений есть автор;
//  offer · UX-015, BIZ-004: после обновления открыто то же желание, черновик предлагают сверху; гость заполняет форму до входа;
//  block · UX-017: заблокированный продавец помечен в строке, листе и отказе, оттуда же снимается блокировка;
//  deal  · FIX-006, DES-006, A11Y-005: чей отзыв, длинные подписи целиком, рамка фокуса видна;
//  exit  · SEC-009, BIZ-001: чужое устройство не хранит записей аккаунта; писем не обещаем.
// Запуск: STAND_DB=<стенд> PORT=<порт> [ONLY=unit,money,…] [SHOTS=<папка>] [SITE_ROOT=<другая сборка>] node supabase/tests/deal_group_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
const { admin, q } = S, PORT = Number(process.env.PORT || 9413), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || '', ONLY = (process.env.ONLY || '').split(',').filter(Boolean), M = '.overlay.show #modal ';
const PHONE = { viewport: { width: Number(process.env.W || 390), height: 844 }, isMobile: true, hasTouch: true };
let failed = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
const until = (p, fn, arg, ms = 25000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const text = (p, sel = '.overlay.show #modal') => p.evaluate(s => [...document.querySelectorAll(s)].map(e => e.innerText).join(' ').replace(/\s+/g, ' ').trim(), sel);
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const person = (login, name) => { const u = S.addUser(login); admin(`set session_replication_role = replica; update auth.users set created_at = now() - interval '90 days' where id = ${q(u.id)}; update public.profiles set display_name = ${q(name)} where id = ${q(u.id)}`); return u; };
const wish = (who, title, f = {}) => { calm(); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, ${q(f.text || '')}, ${q(f.category || 'Кофемашины и кофеварки')}, 'Екатеринбург', ${f.budget || 30000}) returning id`); };
const offer = (who, w, price, words) => { calm(); const id = S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(who.id)}, ${price}, ${q(words)}) returning id`); admin('select gimmi_outbox.drain()'); return id; };
const pick = (who, o) => { calm(); S.runAs(who, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`); return admin(`select id from public.deals where offer_id = ${q(o)}`); };
const hour = (price, hours, free) => `Условия предложения:\nЕдиница цены: за час\nЦена за единицу, ₽: ${price}${hours ? `\nСогласовано часов: ${hours}` : ''}\n\n${free}`;

(async () => {
  const server = await S.serve(PORT, '/', process.env.SITE_ROOT ? { root: process.env.SITE_ROOT } : {}), browser = await pw.chromium.launch();
  const n = Date.now() % 1e6, B = person('dgb' + n, 'Борис'), C = person('dgc' + n, 'Вера');
  let A = null; // покупатель — новый в каждом разделе: у желаний есть дневной предел
  let lose = null; // { who, n } — запрос «send» выполнен, но ответ до страницы не дошёл
  const open = async (who, path = '', context = PHONE) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context });
    await st.ctx.route(/supabase\.co\/rest\//, route => {
      const r = route.request(), body = r.postData() || '';
      if (r.method() !== 'POST' || !lose?.n || !/"p_action":"send"/.test(body)) return route.fallback();
      lose.n--;
      S.rpc(lose.who, new URL(r.url()).pathname.split('/').pop(), JSON.parse(body));
      return route.abort('connectionreset');
    });
    const p = await st.open(path);
    p.setDefaultTimeout(30000);
    await S.noBatch(p);
    await until(p, w => typeof requests !== 'undefined' && requestsReadyV138 && (!w || (!!user && profile?.id === user.id)), !!who, 30000);
    await S.settle(p, 6000, 700);
    return { st, p };
  };
  const done = async (name, x) => { check(name + ': ошибок страницы нет', !x.st.pageErrors.length, x.st.pageErrors); await x.st.ctx.close(); };
  const part = async (name, run) => { if (ONLY.length && !ONLY.includes(name)) return; console.log('\n— ' + name); A = person('dg' + name + n, 'Алёна'); try { await run(); } catch (e) { check(name + ': сценарий дошёл до конца', false, String(e.stack || e).slice(0, 600)); } };
  const show = async (p, id) => { await p.evaluate(w => { if (document.querySelector('.overlay.show')) closeModal(); showRequest(w); }, id); await p.waitForSelector(M + '.g-room-row, ' + M + '[data-on-click^="openOffer("]', { state: 'attached' }); await S.settle(p, 5000, 600); };
  try {
    await part('unit', async () => {
      const x = await open(A), { p } = x;
      for (const [parent, child, unit, words, line] of [
        ['Услуги', 'Обучение и репетиторы', 'hour', 'за час', 'Бюджет указан за час'],
        ['Бытовая техника', '', 'kit', 'за комплект', 'Бюджет указан за комплект'],
        ['Бытовая техника', '', 'job', 'за всю работу', 'Бюджет указан за всю работу']
      ]) {
        const title = `Проба ${unit} ${n}`;
        calm();
        await p.evaluate(() => { if (document.querySelector('.overlay.show')) closeModal(); openRequest(); });
        await p.fill(M + 'form [name=title]', title);
        await p.selectOption(M + '[name=categoryParent]', { label: await p.evaluate(v => [...document.querySelector('.overlay.show [name=categoryParent]').options].find(o => o.textContent.includes(v)).textContent, parent) });
        if (child) await p.selectOption(M + '[name=categoryChild]', child);
        await p.click(M + 'button:has-text("Далее: условия")');
        await p.fill(M + '[name=budget]', '1500');
        const auto = await p.inputValue(M + '[name=budget_unit]');
        check(`единица подставлена по категории «${child || parent}»: ${auto}`, auto === (child ? 'job' : 'piece'), auto);
        await p.selectOption(M + '[name=budget_unit]', unit); // один раз
        await S.settle(p, 2000, 400);
        check(`«${words}» осталась в списке с первого выбора`, await p.inputValue(M + '[name=budget_unit]') === unit, await p.inputValue(M + '[name=budget_unit]'));
        await p.click(M + 'button:has-text("Проверить желание")');
        await p.waitForSelector('#wishPublishConfirmV42:visible');
        check(`на шаге проверки — «${words}»`, (await text(p)).includes(words), (await text(p)).slice(0, 500));
        await p.click('#wishPublishConfirmV42');
        await until(p, () => /[?&]wish=/.test(location.search));
        await S.settle(p, 5000, 500);
        const row = admin(`select description from public.requests where title = ${q(title)}`);
        check(`в записи желания — «${line}»`, row.includes(line), row);
      }
      await done('unit', x);
    });

    await part('money', async () => {
      const w = wish(A, `Репетитор ${n}`, { category: 'Обучение и репетиторы', budget: 1500, text: 'Бюджет указан за час' });
      let x = await open(B), { p } = x;
      await p.evaluate(id => openOffer(id), w);
      await p.waitForSelector(M + '[name=offer_unit]');
      const say = async (price, unit, hours) => { await p.fill(M + '[name=price]', String(price)); await p.selectOption(M + '[name=offer_unit]', unit); if (hours) await p.fill(M + '[name=offer_unit_hours]', String(hours)); await S.settle(p, 1500, 300); return text(p, M + '[data-unit-total-v122]'); };
      let t = await say(1200, 'hour', 8);
      check('форма продавца: 1 200 за час при бюджете 1 500 за час — в бюджете, сумма рядом', /1 200 ₽ за час — в бюджете/.test(t) && /за 8 ч ≈ 9 600 ₽/.test(t) && !/больше|выше/.test(t), t);
      await shot(p, 'money-form');
      t = await say(2000, 'hour', 8);
      check('форма продавца: 2 000 за час — на 500 выше бюджета', /на 500 ₽ выше бюджета/.test(t), t);
      await done('форма', x);
      const o1 = offer(B, w, 9600, hour(1200, 8, 'Готовлю к экзаменам')), o2 = offer(C, w, 4000, hour(2000, 2, 'Занятия онлайн'));
      ({ p } = x = await open(A));
      await show(p, w);
      const row = id => text(p, `${M}.g-room-row[data-offer="${id}"]`);
      check('в строке — и ставка, и сумма', /1 200 ₽ за час/.test(await row(o1)) && /≈ 9 600 ₽ за 8 ч/.test(await row(o1)), await row(o1));
      check('«Дешевле всех» — у меньшей ставки, а не у меньшей суммы', /Дешевле всех/.test(await row(o1)) && !/Дешевле всех/.test(await row(o2)), [await row(o1), await row(o2)]);
      const all = await text(p);
      check('UX-011: в желании по услуге нет слов «доставка», «товар», «передача»', !/доставк|товар|передач/i.test(all), (all.match(/.{0,40}(доставк|товар|передач).{0,40}/i) || [''])[0]);
      await shot(p, 'money-rows');
      await p.click(M + '[data-action="room-view"][data-view="cmp"]');
      await S.settle(p, 3000, 500);
      const bars = await p.evaluate(() => [...document.querySelectorAll('.overlay.show .g-room-line')].map(e => e.innerText.replace(/\s+/g, ' ')));
      const of = name => bars.find(b => b.includes(name)) || '';
      check('сравнение: 1 200 не «выше бюджета», 2 000 — помечена', !!of('Борис') && !/выше бюджета/.test(of('Борис')) && /выше бюджета/.test(of('Вера')), bars);
      await shot(p, 'money-cmp');
      const d = pick(A, o1);
      await p.goto(`${ORIGIN}?deal=${d}`);
      await p.waitForSelector(M + '#dealFlowPanel .deal-next-v36');
      await S.settle(p, 5000, 600);
      await p.evaluate(() => document.querySelectorAll('.overlay.show #dealFlowPanel details').forEach(e => { e.open = true; }));
      await until(p, () => /Чеки и документы/.test(document.querySelector('.overlay.show #dealFlowPanel').innerText) && !!document.querySelector('.overlay.show .handover-v55 dl'));
      const deal = await p.evaluate(() => document.querySelector('.overlay.show #modal').textContent.replace(/\s+/g, ' ')), bad = deal.match(/.{0,40}(доставк|товар|передач).{0,40}/i);
      check('UX-011: и в сделке по услуге их нет; есть «Выполнение» и «Фото результата»', !bad && /Выполнение/.test(deal) && /Фото результата/.test(deal), bad?.[0] || deal.slice(0, 300));
      await shot(p, 'money-deal');
      await p.evaluate(id => openDealScheduleV32(id), d); await p.waitForSelector(M + '[data-date-form]');
      const date = await text(p); await shot(p, 'money-date');
      await p.evaluate(id => openChat(id), o1); await p.waitForSelector(M + '.chat-chips-v157');
      const chat = await text(p); await shot(p, 'money-chat-service');
      check('UX-011: окно даты и чат по услуге — тоже без них', /Дата выполнения/.test(date) && /Когда сможешь начать/.test(chat) && !/доставк|товар|передач|отправить\?/i.test(date + chat), [date.slice(0, 300), chat.slice(0, 600)]);
      await done('услуга', x);
      /* Та же сделка глазами продавца: экран сделки, чат и карточка желания — слова для услуги. */
      ({ p } = x = await open(B, `?deal=${d}`));
      await p.waitForSelector(M + '#dealFlowPanel .deal-next-v36'); await S.settle(p, 5000, 600);
      const sellerDeal = await p.evaluate(() => document.querySelector('.overlay.show #modal').textContent.replace(/\s+/g, ' '));
      await shot(p, 'money-deal-seller');
      await p.evaluate(id => openChat(id), o1); await p.waitForSelector(M + '.chat-composer'); await S.settle(p, 4000, 500);
      const sellerChat = await text(p); await shot(p, 'money-chat-seller');
      for (const [where, t] of [['сделка', sellerDeal], ['чат', sellerChat]]) {
        const no = t.match(/.{0,40}(доставк|товар|передач).{0,40}/i);
        check(`UX-011, продавец: ${where} по услуге — без «доставка», «товар», «передача»`, t.length > 60 && !no, no?.[0] || t.slice(0, 200));
      }
      await done('услуга, продавец', x);
      const g = wish(A, `Кофемашина ${n}`), og = offer(B, g, 27500, 'Условия предложения:\nЕдиница цены: за штуку\nЦена за единицу, ₽: 27500\nКоличество единиц: 1\n\nНовая, привезу сам');
      ({ p } = x = await open(A));
      await p.evaluate(id => openChat(id), og);
      await p.waitForSelector(M + '[data-unit-near-v122]');
      const card = await text(p, M + '.chat-offer-summary');
      check('UX-016: в чате одна строка «27 500 ₽ за штуку · 1 шт.», цена один раз', /27 500 ₽ за штуку · 1 шт\./.test(card) && card.replace(/\s/g, '').split('27500').length === 2 && !/Единица цены|Количество единиц/.test(card) && /привезу сам/.test(card), card);
      await shot(p, 'money-chat');
      const dg = pick(A, og);
      await p.goto(`${ORIGIN}?deal=${dg}`);
      await p.waitForSelector(M + '[data-deal-row="handover"]');
      await p.evaluate(() => { document.querySelector('.overlay.show [data-deal-row="handover"]').open = true; });
      check('в товарной сделке слова прежние', await until(p, () => /Передача[\s\S]*без доставки/.test(document.querySelector('.overlay.show [data-deal-row="handover"]').innerText)), await text(p, M + '[data-deal-row="handover"]'));
      await done('товар', x);
    });

    await part('send', async () => {
      const w = wish(A, `Кофемолка ${n}`), o = offer(B, w, 9000, 'Новая, в коробке'), count = body => Number(admin(`select count(*) from public.messages where offer_id = ${q(o)} and body = ${q(body)}`));
      S.runAs(B, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(B.id)}, 'Здравствуйте, готов привезти')`);
      const x = await open(A), { p } = x;
      await show(p, w);
      await S.showOffer(p, o, 500);
      const room = M + '.g-room-chat ', quick = 'Есть гарантия на неё?';
      await p.waitForSelector(room + '.g-room-msg');
      check('A11Y-001: в листе предложения — журнал, у сообщения есть автор', await p.evaluate(s => { const h = document.querySelector(s + '.g-room-msgs'); return h.getAttribute('role') === 'log' && /^Борис:/.test(h.querySelector('.g-room-msg').textContent); }, room));
      await p.evaluate(s => { const h = document.querySelector(s + '.g-room-msgs'); window.added = []; new MutationObserver(l => l.forEach(m => window.added.push(...[...m.addedNodes].map(e => e.textContent)))).observe(h, { childList: true }); }, room);
      const field = p.locator(room + 'textarea, ' + room + 'input[type=text], ' + room + 'input:not([type])').first(), press = () => p.locator(room + 'form button[type=submit], ' + room + 'button[type=submit]').first().click();
      lose = { who: A, n: 1 };
      calm(); await field.fill(quick); await press();
      await until(p, () => !document.querySelector('.overlay.show .g-room-chat button:disabled'));
      await S.settle(p, 4000, 600);
      if (await field.inputValue()) { await press(); await S.settle(p, 4000, 600); } // текст остался — человек нажимает ещё раз
      await S.settle(p, 3000, 600);
      const seen = s => p.evaluate(([sel, body]) => [...document.querySelectorAll(sel)].filter(e => e.textContent.includes(body)).length, [s, quick]);
      check('FIX-005: лист — ответ потерян, повтор: в базе и на экране одно сообщение', count(quick) === 1 && await seen(room + '.g-room-msg') === 1 && await field.inputValue() === '', [count(quick), await seen(room + '.g-room-msg'), await field.inputValue()]);
      const added = await p.evaluate(() => window.added);
      check('A11Y-001: в журнал добавилась одна запись — «Ты: …»', added.length === 1 && added[0].startsWith('Ты: ' + quick), added);

      /* Ответ потерян в листе и тот же текст ещё раз — уже из полного чата; потом — потеря в самом чате. */
      await p.evaluate(id => openChat(id), o);
      await p.waitForSelector(M + '#chatMessages .bubble');
      await S.settle(p, 4000, 600);
      const body = M + '.chat-composer textarea[name=body]', go = () => p.click(M + '.chat-composer button[aria-label="Отправить сообщение"]'), full = 'Когда сможешь привезти?';
      check('A11Y-001: в чате — журнал, у каждого сообщения автор', await p.evaluate(() => { const h = document.querySelector('#chatMessages'); return h.getAttribute('role') === 'log' && h.getAttribute('aria-relevant') === 'additions' && [...h.querySelectorAll('.bubble')].map(b => b.textContent.split(':')[0]).join() === 'Борис,Ты'; }), await p.evaluate(() => [...document.querySelectorAll('#chatMessages .bubble')].map(b => b.textContent.slice(0, 40))));
      lose = { who: A, n: 1 };
      calm(); await p.fill(body, full); await go();
      await p.waitForSelector(M + '[data-chat-retry-v137]');
      await shot(p, 'send-lost');
      await p.evaluate(id => loadMessages(id), o); // переписка обновилась сама: сообщение уже на экране, а повтор ещё впереди
      await until(p, t => [...document.querySelectorAll('#chatMessages .bubble')].some(b => b.textContent.includes(t)), full);
      await p.click(M + '[data-chat-retry-v137]');
      await until(p, s => !document.querySelector(s).value, body); await S.settle(p, 4000, 600);
      await until(p, () => !document.querySelector('#chatMessages .pending-v94'));
      check('FIX-005: чат — ответ потерян, «Повторить»: одно сообщение в базе и на экране', count(full) === 1 && await p.evaluate(t => [...document.querySelectorAll('#chatMessages .bubble')].filter(b => b.textContent.includes(t)).length, full) === 1, count(full));

      await x.st.ctx.setOffline(true);
      await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); dispatchEvent(new Event('offline')); });
      const off = 'Напиши, как освободишься'; await p.fill(body, off); await go();
      await p.waitForSelector(M + '[data-chat-retry-v137]'); await S.settle(p, 2000, 500);
      const form = await text(p, M + '.chat-composer'), rows = await p.evaluate(() => { const f = document.querySelector('.overlay.show .chat-composer'), a = f.querySelector('textarea').getBoundingClientRect(), b = f.querySelector('[aria-label="Отправить сообщение"]').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2); });
      check('UX-012: одна строка «Нет сети. Текст сохранён на этом устройстве» и одна кнопка «Повторить»', /Нет сети\. Текст сохранён на этом устройстве\. Повторить$/.test(form) && (form.match(/сети|соединени|связи|сохранен|сохранён|Повтор/gi) || []).length === 3, form);
      check('UX-012: кнопка отправки — в строке поля', rows < 12, rows);
      await shot(p, 'send-offline');
      await x.st.ctx.setOffline(false);
      await p.evaluate(() => { delete navigator.onLine; dispatchEvent(new Event('online')); });
      await p.click(M + '[data-chat-retry-v137]');
      await until(p, s => !document.querySelector(s).value, body);
      check('сеть вернулась, «Повторить» — сообщение ушло один раз', count(off) === 1, count(off));
      await done('send', x);

      /* Личный чат: те же подписи авторов; вложение без сети — о связи сказано один раз, файл и текст на месте. */
      calm(); const dm = S.runAs(A, `select public.hochu_direct_chat_open_v237(${q(B.id)}::uuid)`).match(/[0-9a-f-]{36}/)[0];
      S.runAs(B, `select public.hochu_direct_send_v237(${q(dm)}, 'Добрый день')`); calm(); S.runAs(A, `select public.hochu_direct_send_v237(${q(dm)}, 'Здравствуйте')`);
      const sent = () => Number(admin(`select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(dm)}`)), H = '.overlay.show ', write = H + 'form[data-upload-form-v127] textarea[name=body], ' + H + '.chat-composer textarea[name=body]';
      const y = await open(A), dp = y.p;
      await dp.evaluate(id => openDirectChatV237(id), dm); await dp.waitForSelector(H + '.bubble'); await S.settle(dp, 4000, 600);
      const who = await dp.evaluate(() => { const b = [...document.querySelectorAll('.overlay.show .bubble')]; return { log: b[0].closest('[role=log]')?.getAttribute('aria-live'), names: b.map(e => e.textContent.split(':')[0].trim()).join() }; });
      check('A11Y-001: личный чат — журнал, у каждого сообщения автор', who.log === 'polite' && who.names === 'Борис,Ты', who);
      await dp.setInputFiles(H + 'input[type=file]', { name: 'smeta.txt', mimeType: 'text/plain', buffer: Buffer.from('Смета') });
      await dp.waitForSelector(H + '[data-upload-act-v127="remove"]');
      await y.st.ctx.setOffline(true);
      await dp.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); dispatchEvent(new Event('offline')); });
      await dp.fill(write, 'Смета во вложении'); await dp.click(H + 'button[aria-label="Отправить сообщение"]'); await S.settle(dp, 2500, 500);
      const withFile = await dp.evaluate(() => document.querySelector('.overlay.show textarea[name=body]').closest('form').innerText.replace(/\s+/g, ' ')); await shot(dp, 'send-offline-file');
      check('UX-012: вложение без сети — о связи сказано один раз, файл и текст на месте', (withFile.match(/сети|соединени|связи/gi) || []).length === 1 && !/до закрытия чата/.test(withFile) && /smeta/.test(withFile)
        && await dp.inputValue(write) === 'Смета во вложении' && sent() === 2, withFile);
      await y.st.ctx.setOffline(false);
      await done('send, личный чат', y);
    });

    await part('offer', async () => {
      const w = wish(A, `Чайник ${n}`), w2 = wish(A, `Тостер ${n}`), F = M + 'form[data-recover^="offer-"] ';
      let x = await open(B), { p } = x;
      await show(p, w);
      await p.evaluate(id => openOffer(id), w);
      await p.fill(F + '[name=price]', '2500'); await p.fill(F + '[name=description]', 'Новый чайник, чек есть');
      await until(p, () => /Сохранено на устройстве/.test(document.querySelector('.recovery154')?.textContent || ''));
      await p.reload();
      check('UX-015: после обновления открыто то же желание', await until(p, t => document.querySelector('.overlay.show #modal')?.innerText.includes(t), `Чайник ${n}`, 20000), p.url());
      await S.settle(p, 5000, 600);
      await p.evaluate(id => openOffer(id), w);
      await p.waitForSelector(F + '[name=price]');
      const bar = p.locator(F + 'button', { hasText: /^Вернуть/ }).first();
      await bar.waitFor();
      const top = await p.evaluate(s => { const f = document.querySelector(s.trim()), b = [...f.querySelectorAll('button')].find(e => /^Вернуть/.test(e.textContent)); return b.getBoundingClientRect().top < f.querySelector('[name=price]').getBoundingClientRect().top && /Есть черновик от /.test(f.innerText); }, F);
      check('UX-015: «Есть черновик от … Вернуть» — над полем цены', top);
      await shot(p, 'offer-draft');
      await bar.click();
      check('UX-015: одно нажатие возвращает цену и текст', await p.inputValue(F + '[name=price]') === '2500' && await p.inputValue(F + '[name=description]') === 'Новый чайник, чек есть');
      await done('черновик', x);

      ({ p } = x = await open(null, '?wish=' + w2));
      await p.waitForSelector(M + '.request-price-v49, ' + M + '.price');
      await p.evaluate(id => openOffer(id), w2);
      const guest = await p.waitForSelector(F + '[name=price]', { timeout: 5000 }).then(() => true, () => false);
      check('BIZ-004: гость видит форму предложения, а не вход', guest, (await text(p)).slice(0, 200));
      if (guest) {
        await p.fill(F + '[name=price]', '3100'); await p.fill(F + '[name=description]', 'Тостер в упаковке, привезу');
        await shot(p, 'offer-guest');
        await p.locator(F + '[type=submit]').click();
        await p.waitForSelector(M + '.auth-form-v65, ' + M + 'input[type=password]');
        check('BIZ-004: перед отправкой — вход; в базе предложения ещё нет', admin(`select count(*) from public.offers where request_id = ${q(w2)}`) === '0' && /сохранены на этом устройстве/.test(await text(p)), await text(p));
        await shot(p, 'offer-guest-auth');
        x.st.who = C;
        await p.fill(M + 'input[type=email]', C.email); await p.fill(M + 'input[type=password]', 'Password-123');
        await p.locator(M + 'form button[type=submit]:visible').first().click();
        await p.waitForSelector(F + '[name=price]', { timeout: 20000 });
        check('BIZ-004: после входа форма с теми же данными, сама не отправилась', await until(p, s => document.querySelector(s)?.value === '3100', F + '[name=price]') && await p.inputValue(F + '[name=description]') === 'Тостер в упаковке, привезу' && admin(`select count(*) from public.offers where request_id = ${q(w2)}`) === '0', await p.inputValue(F + '[name=price]'));
        await shot(p, 'offer-after-login');
        calm(); await S.settle(p, 3000, 600);
        await p.locator(F + '[type=submit]').click();
        await until(p, () => !document.querySelector('.overlay.show form[data-recover^="offer-"]'));
        check('BIZ-004: отправил сам — одна запись с этой ценой и текстом', admin(`select count(*) || '|' || min(price)::int || '|' || (min(description) like '%Тостер в упаковке, привезу%') from public.offers where request_id = ${q(w2)} and seller_id = ${q(C.id)}`) === '1|3100|true', admin(`select price || description from public.offers where request_id = ${q(w2)}`));
      }
      await done('гость', x);
    });

    await part('block', async () => {
      const w = wish(A, `Миксер ${n}`), o = offer(B, w, 4900, 'Новый миксер');
      calm(); S.rpc(A, 'hochu_workspace_v25', { p_action: 'block_set', p_data: { user_id: B.id, blocked: true } });
      const blocked = () => JSON.stringify(S.rpc(A, 'hochu_workspace_v25', { p_action: 'block_list', p_data: {} })).includes(B.id);
      const x = await open(A), { p } = x;
      await show(p, w);
      const row = M + `.g-room-row[data-offer="${o}"]`, NAME = /Ты заблокировал этого продавца/;
      check('UX-017: строка помечена', NAME.test(await text(p, row)), await text(p, row));
      await S.showOffer(p, o, 500);
      const foot = await text(p, M + '.g-room-foot');
      check('UX-017: в листе вместо «Выбрать» — «Разблокировать»', NAME.test(foot) && /Разблокировать/.test(foot) && !/Выбрать/.test(foot), foot);
      await shot(p, 'block-sheet');
      await p.evaluate(id => gimiSummaryV122?.open ? gimiSummaryV122.open(id) : selectOfferFromChat(id), o);
      await p.waitForSelector(M + '[data-summary-blocker-v122]'); await S.settle(p, 4000, 600);
      const no = await text(p, M + '[data-summary-blocker-v122]');
      check('UX-017: отказ называет причину и путь', NAME.test(no) && /Разблокировать/.test(no), no);
      await shot(p, 'block-refusal');
      calm(); await p.click(M + '[data-summary-blocker-v122] button');
      check('UX-017: «Разблокировать» — блокировка снята в базе, выбирать можно', await until(p, () => !document.querySelector('.overlay.show [data-summary-blocker-v122]') && document.querySelector('.overlay.show [data-action="select-confirm"]')?.disabled === false) && !blocked(), await text(p));
      await done('block', x);
    });

    await part('deal', async () => {
      const long = 'Монитор для офиса 27 дюймов', w = wish(A, long), seller = person('dgl' + n, 'Мастерская «Северный дом»'), o = offer(seller, w, 9000, 'Новый'), d = pick(A, o);
      S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(seller.id)}, 'Добрый день')`);
      admin('select gimmi_outbox.drain()');
      let x = await open(A, '?deal=' + d), { p } = x;
      await p.waitForSelector(M + '[data-deal-row="terms"] small');
      const fits = (sel, want) => p.evaluate(([s, t]) => { const e = [...document.querySelectorAll(s)].find(n => n.textContent.includes(t)); return !!e && e.scrollWidth <= e.clientWidth + 1; }, [sel, want]);
      check('DES-006: пояснение строки «Условия» — целиком', await fits('.overlay.show [data-deal-row="terms"] small', 'продавца'), await text(p, M + '[data-deal-row="terms"] summary'));
      await shot(p, 'deal-terms');
      await p.evaluate(() => { closeModal(); navigate('inbox'); });
      await p.waitForSelector('.inbox-row-v158 b:not(:has(i))'); await S.settle(p, 3000, 500);
      check('DES-006: чаты — имя целиком, название вещи целиком', await fits('.inbox-top-v158>b', 'Северный дом') && await fits('.inbox-wish-v158', long), await text(p, '.inbox-row-v158'));
      await shot(p, 'deal-inbox');
      await p.evaluate(() => openNotificationsV36()); await p.waitForSelector(M + '.notice-row-v164'); await S.settle(p, 3000, 500);
      await shot(p, 'deal-notices');
      const wn = wish(A, 'Монитор для офиса 24 дюйма'); offer(seller, wn, 5000, 'Есть в наличии');
      await p.reload(); await until(p, () => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !!user, null, 20000); await S.settle(p, 4000, 600);
      await p.evaluate(() => openNotificationsV36()); await p.waitForSelector(M + '.notice-wish-v164 .state-chip-v121').catch(() => {});
      check('DES-006: уведомления — название целиком, метка шага ниже', await p.evaluate(() => { const c = document.querySelector('.overlay.show .notice-wish-v164 .state-chip-v121'), t = c?.parentElement.querySelector('.notice-title-v164'); return !!t && t.scrollWidth <= t.clientWidth + 1 && c.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1; }), await text(p, M + '.notice-wish-v164'));
      await shot(p, 'deal-notices-chip');
      /* рамка фокуса: 3:1 к тому, на чём стоит, в обеих темах */
      const focus = theme => p.evaluate(async ([id, dark]) => {
        document.documentElement.dataset.themeV78 = dark ? 'dark' : 'light';
        const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = c => { probe.fillStyle = '#fff'; probe.fillRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const lum = c => { const [r, g, b] = rgb(c).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, k) => k - m); return (x + 0.05) / (y + 0.05); };
        const back = e => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\)$|transparent/.test(c)) return c; } return '#fff'; };
        const out = {};
        for (const [name, sel] of [['deal', '.overlay.show button.g-deal-thing'], ['cap', '.g-cap .g-cap-tx']]) {
          const e = document.querySelector(sel); if (!e) continue;
          e.focus({ focusVisible: true });
          out[name] = Math.round(ratio(getComputedStyle(e).outlineColor, back(e.parentElement)) * 100) / 100;
        }
        return out;
      }, [d, theme]);
      await p.evaluate(() => { closeModal(); navigate('home'); }); await p.waitForSelector('.g-cap .g-cap-tx', { timeout: 15000 });
      const cap = [await focus(0), await focus(1)];
      await p.evaluate(id => openDealFlow(id), d); await p.waitForSelector(M + 'button.g-deal-thing'); await S.settle(p, 3000, 500);
      const inside = [await focus(0), await focus(1)];
      check('A11Y-005: рамка фокуса на полосе и в сделке — не меньше 3:1 в обеих темах', cap.every(c => c.cap >= 3) && inside.every(c => c.deal >= 3), [cap, inside]);
      await done('строки', x);

      admin(`set session_replication_role = replica; update public.deals set status = 'completed' where id = ${q(d)}; update hochu_workspace_private.flow set stage = 'completed' where deal_id = ${q(d)}; insert into public.seller_reviews (deal_id, seller_id, buyer_id, rating, comment) values (${q(d)}, ${q(seller.id)}, ${q(A.id)}, 4, 'Всё хорошо')`);
      ({ p } = x = await open(seller, '?deal=' + d));
      await p.waitForSelector(M + '.deal-next-v36'); await S.settle(p, 4000, 600);
      const mine = () => text(p, M + '.deal-next-v36');
      check('FIX-006: продавцу — «Отзыв покупателя о тебе», а не «Твой отзыв»', /Отзыв покупателя о тебе: ★★★★(?!★)/.test(await mine()) && !/Твой отзыв/.test(await mine()), await mine());
      await p.click(M + '[data-action="deal-review-buyer"]');
      await p.click(M + '.stars-v158 label:has(input[value="5"])'); calm(); await p.click(M + 'form[data-review-v158] [type=submit]');
      await until(p, () => /Ты поставил покупателю 5/.test(document.querySelector('.overlay.show .deal-next-v36')?.innerText || ''));
      check('FIX-006: после ответного отзыва — две разные строки', /Отзыв покупателя о тебе: ★★★★/.test(await mine()) && /Ты поставил покупателю 5 ★/.test(await mine()), await mine());
      await shot(p, 'deal-seller-review');
      await p.evaluate(id => openChat(id), o); await p.waitForSelector(M + '.chat-deal-actions');
      check('FIX-006: в чате у продавца — то же', /Отзыв покупателя о тебе/.test(await text(p, M + '.chat-deal-actions')), await text(p, M + '.chat-deal-actions'));
      await done('отзыв', x);
      ({ p } = x = await open(A, '?deal=' + d));
      await p.waitForSelector(M + '.deal-next-v36'); await S.settle(p, 3000, 500);
      check('покупателю — «Твой отзыв»', /Твой отзыв: ★★★★/.test(await text(p, M + '.deal-next-v36')), await text(p, M + '.deal-next-v36'));
      await done('покупатель', x);
    });

    await part('exit', async () => {
      const w = wish(A, `Фен ${n}`), x = await open(B), { p } = x;
      /* В браузере без окна уведомления запрещены; здесь — как на телефоне, где о них ещё не спрашивали. */
      await x.st.ctx.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
      await p.reload(); await until(p, () => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !!user && !!profile, null, 20000); await S.settle(p, 4000, 600);
      await p.evaluate(() => openNotificationsV36()); await p.waitForSelector(M + '#mailPrefsV157 [data-mail-kind]', { state: 'attached' });
      await p.evaluate(() => { document.querySelector('.overlay.show .notice-settings-v158').open = true; }); await S.settle(p, 2500, 500);
      const mail = await text(p, M + '#mailPrefsV157');
      check('BIZ-001: «Письма пока не отправляем. Включи уведомления на телефон» и кнопка', /Письма пока не отправляем\. Включи уведомления на телефон/.test(mail) && await p.locator(M + '#mailPrefsV157 [data-action="push-enable"]').count() === 1, mail);
      await shot(p, 'exit-mail');
      await p.evaluate(id => { closeModal(); return socialToggleFavorite(id); }, w); await S.settle(p, 2500, 600);
      await p.evaluate(id => openOffer(id), w); await p.waitForSelector(M + '[name=offer_unit]'); await S.settle(p, 2500, 600);
      await p.fill(M + '[name=price]', '700'); await p.fill(M + '[name=description]', 'Фен новый, в упаковке');
      await until(p, () => /Сохранено на устройстве/.test(document.querySelector('.recovery154')?.textContent || ''));
      await p.evaluate(() => { closeModal(); openRequest(); }); await p.fill(M + 'form [name=title]', 'Секретный подарок'); await S.settle(p, 2500, 900);
      const left = id => p.evaluate(async id => {
        const out = [];
        for (const [name, s] of [['local', localStorage], ['session', sessionStorage]]) for (const k of Object.keys(s)) if (k.includes(id) || (s.getItem(k) || '').includes(id) || /Секретный подарок/.test(s.getItem(k))) out.push(name + ':' + k);
        for (const { name, version } of await indexedDB.databases()) {
          const db = await new Promise((ok, no) => { const r = indexedDB.open(name, version); r.onsuccess = () => ok(r.result); r.onerror = no; });
          for (const store of db.objectStoreNames) for (const k of await new Promise(ok => { db.transaction(store).objectStore(store).getAllKeys().onsuccess = e => ok(e.target.result); })) if (String(k).includes(id)) out.push(name + ':' + k);
          db.close();
        }
        return out;
      }, id);
      check('до выхода черновики этого аккаунта на устройстве есть', (await left(B.id)).length > 0);
      await p.evaluate(() => { closeModal(); void signOut('ask'); });
      await p.waitForSelector(M + '[data-action="sec-exit"]');
      await shot(p, 'exit-ask');
      const box = p.locator(M + '.g-sec label', { hasText: 'Это чужое устройство' });
      check('SEC-009: в окне выхода есть галочка «Это чужое устройство»', await box.count() === 1, await text(p));
      if (await box.count()) await box.click();
      await p.click(M + '[data-action="sec-exit"][data-scope="local"]');
      await until(p, () => !user); await S.settle(p, 6000, 1200);
      check('SEC-009: записей с номером аккаунта и текста черновика не осталось', !(await left(B.id)).length, await left(B.id));
      await done('exit', x);
    });
  } catch (e) { check('набор дошёл до конца', false, e.stack); }
  await browser.close(); server.close();
  console.log(failed ? `\nНе пройдено: ${failed}` : '\nВсе проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
