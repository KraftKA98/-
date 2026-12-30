// 164.3.110 — независимый аудит 164.3.109, пп. 1–5, 7–9: статусы торгов, гостевые чаты, подсказка черновика, название и модель,
// недавно просмотренные, панель сделки рядом с перепиской и переход 900 → 1280 px. Все люди и записи — синтетические, на стенде.
// Браузеры: Chromium всегда, WebKit — если установлен (в CI обязателен: REQUIRE_ALL_BROWSERS=1).
//   PORT=<порт> STAND_DB=<стенд> [ONLY=торги,чаты,черновик,модель,недавние,сделка] node supabase/tests/audit110_v164_browser.cjs
const playwright = require('playwright'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8748), ORIGIN = `http://localhost:${PORT}/`, q = S.q, ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + String(JSON.stringify(extra)).slice(0, 700)); } };
const until = (p, fn, arg, ms = 9000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
let before = null;
const part = async (name, run) => { if (ONLY.length && !ONLY.includes(name)) return; console.log('\n' + name); try { await before?.(); await run(); } catch (e) { check(name + ': сценарий дошёл до конца', false, e.message.split('\n')[0]); } };
async function run(engine) {
  console.log('\n=== ' + engine + ' ===');
  const server = await S.serve(PORT), browser = await playwright[engine].launch();
  /* У каждой части свои люди: иначе полный прогон упирается в суточный предел желаний одного человека. */
  let buyer, seller, other, turn = 0;
  const people = () => {
    turn++;
    [buyer, seller, other] = ['b', 's', 'o'].map(k => S.addUser('a110' + k + engine + turn));
    S.admin(`update public.profiles set display_name='Марина Белова' where id=${q(buyer.id)}; update public.profiles set display_name='Олег Седов' where id=${q(seller.id)}; update public.profiles set display_name='Инна Котова' where id=${q(other.id)}`);
  };
  const own = engine === 'chromium' ? {} : { permissions: [] }; // разрешения буфера обмена есть только в Chromium
  const wish = (who, title, budget = 30000) => { S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); return S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(who.id)}, ${q(title)}, 'Нужен в хорошем состоянии', 'Электроника', 'Екатеринбург', ${budget}) returning id`).trim(); };
  const give = (r, who = seller, price = 25000) => S.runAs(who, `insert into public.offers (request_id, seller_id, price, description) values (${q(r)}, ${q(who.id)}, ${price}, 'Новый, гарантия год') returning id`).trim();
  const auction = r => S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: r, p_hours: 24, p_min_step: 500 });
  const over = r => S.admin(`update hochu_auction_private.auctions set starts_at = now() - interval '1 day', ends_at = now() - interval '1 minute' where request_id = ${q(r)}`);
  const open = async (who, context, path = '') => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !context.isMobile, context: { ...context, ...own } }), p = await st.open(path);
    await p.waitForFunction(w => typeof requests !== 'undefined' && requestsReadyV138 && (!w || (!!user && profile?.id === user.id)), !!who, { timeout: 30000 });
    await S.settle(p, 800);
    return { st, p };
  };
  const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, WIDE = { viewport: { width: 1280, height: 860 } };
  try {
    before = people;
    await part('торги', async () => {
      const live = wish(buyer, 'Монитор для работы'), none = wish(buyer, 'Колонка для кухни'), bids = wish(buyer, 'Принтер лазерный'), plain = wish(buyer, 'Наушники для бега');
      for (const r of [live, none, bids]) auction(r);
      give(bids); over(none); over(bids);
      const words = p => p.evaluate(ids => Object.fromEntries(ids.map(([k, id]) => { const c = document.querySelector(`#catalogRequests [data-wish-id="${id}"]`); return [k, c ? { text: c.textContent.replace(/\s+/g, ' '), offer: !!c.querySelector('[data-on-click^="quickV149("],[data-on-click^="openOffer("]') } : null]; })), [['live', live], ['none', none], ['bids', bids], ['plain', plain]]);
      const offerCandidates = S.wishActionCandidates('[data-on-click^="openOffer("]', '[data-state-action-v121^="offer:"]').join(', ');
      const page = async (p, id) => { await p.evaluate(x => { closeModal(); showRequest(x); }, id); await until(p, () => { const n = document.querySelector('#modal [data-auction-panel]'); return n && !/Проверяем/.test(n.innerText); }, null, 5000); await S.settle(p, 500); return p.evaluate(offerCandidates => { const m = document.getElementById('modal'), seen = b => b && b.offsetParent !== null; return { status: m.querySelector('.next-step-v58')?.innerText.replace(/\s+/g, ' ') || '', panel: m.querySelector('[data-auction-panel]')?.textContent.replace(/\s+/g, ' ') || '', offer: [...document.querySelectorAll(offerCandidates)].some(seen), write: [...m.querySelectorAll('.next-step-v58 button, .wbar-v164 button')].filter(b => seen(b) && /Написать покупателю|Чат с покупателем|Связаться/.test(b.innerText)).length }; }, offerCandidates); };
      for (const [name, who] of [['гость', null], ['продавец', other]]) {
        const { st, p } = await open(who, name === 'гость' ? PHONE : WIDE);
        await p.evaluate(() => navigate('catalog')); await p.waitForSelector(`#catalogRequests [data-wish-id="${live}"]`);
        await p.evaluate(id => document.querySelector(`#catalogRequests [data-wish-id="${id}"]`).scrollIntoView({ block: 'center' }), live); // сводку торгов лента просит для карточек рядом с экраном
        await until(p, ids => ids.every(id => /орги/.test(document.querySelector(`#catalogRequests [data-feed-auction="${id}"]`)?.textContent)), [live, none, bids]);
        let c = await words(p);
        check(`${name}, карточка: торги идут — «Идут торги» и «Предложить»`, /Идут торги/.test(c.live?.text) && c.live.offer, c.live);
        check(`${name}, карточка: торги без ставок — так и написано, кнопки «Предложить» нет`, /Торги завершены/.test(c.none?.text) && /Ставок не было/.test(c.none.text) && /предложения не принимаются/i.test(c.none.text) && !/Покупатель выбирает/.test(c.none.text) && !c.none.offer && !/Ищет предложения/.test(c.none.text), c.none);
        check(`${name}, карточка: торги со ставками — покупатель выбирает, «Предложить» нет`, /Покупатель выбирает/.test(c.bids?.text) && !c.bids.offer && !/Ищет предложения/.test(c.bids.text), c.bids);
        check(`${name}, карточка без торгов не изменилась`, !/Торги|торги/.test(c.plain?.text) && c.plain.offer, c.plain);
        // Снимок первого синхронного кадра до ответа подробной сводки: даже известные из ленты завершённые торги не зовут предложить.
        const first = await p.evaluate(([id, offerCandidates]) => {
          closeModal(); showRequest(id);
          const m = document.getElementById('modal');
          const visible = b => !b.hidden && !!b.offsetParent;
          return [...document.querySelectorAll(offerCandidates)].some(visible);
        }, [none, offerCandidates]);
        check(name + ', первый кадр: в завершённых торгах нет кнопки предложения', !first);
        check(name + ', открытый диалог доступен', await p.evaluate(() => !document.getElementById('overlay').inert && document.getElementById('overlay').getAttribute('aria-hidden') !== 'true'));
        const closed = await p.evaluate(() => { closeModal(); navigate('catalog'); const overlay = document.getElementById('overlay'); return overlay.inert && overlay.getAttribute('aria-hidden') === 'true' && [...document.querySelectorAll('.page:not(#earlyCatalog):not(.active)')].every(el => el.inert && el.getAttribute('aria-hidden') === 'true'); });
        check(name + ', закрытый диалог и ушедшие экраны исключены из дерева доступности', closed);

        // И при неизвестной сводке показываем ожидание, а не предложение.
        const waiting = await p.evaluate(([id, offerCandidates]) => {
          closeModal(); auctionFeedSeen.delete(id); auctionFeedSummaries.delete(id); auctionStates.delete(auctionKey(id)); showRequest(id);
          const m = document.getElementById('modal');
          return { offer: [...document.querySelectorAll(offerCandidates)].some(b => !b.hidden && !!b.offsetParent), text: m.querySelector('.next-step-v58')?.textContent || '' };
        }, [plain, offerCandidates]);
        check(name + ', неизвестная сводка: ждём, не зовём предложить', !waiting.offer && /Проверяем торги/.test(waiting.text), waiting);
        await until(p, offerCandidates => [...document.querySelectorAll(offerCandidates)].some(b => !b.hidden && !!b.offsetParent), offerCandidates, 10000);
        let v = await page(p, live); check(`${name}, желание: идут торги — есть лучшая цена и кнопка предложения`, /Идут торги/.test(v.panel) && v.offer, v);
        v = await page(p, none); check(`${name}, желание: торги без ставок — статус тот же, что на карточке, «Связаться» одна (п. 801)`, /Торги завершены/.test(v.status) && /Ставок не было/.test(v.status + v.panel) && !v.offer && v.write === 1, v);
        v = await page(p, bids); check(`${name}, желание: торги со ставками — покупатель выбирает`, /выбирает/.test(v.status) && !v.offer && v.write === 1, v);
        v = await page(p, plain); check(`${name}, желание без торгов: предложение открыто`, v.offer && !/Торги завершены/.test(v.status + v.panel), v);
        if (who) {
          await p.evaluate(x => { closeModal(); openOffer(x); }, none);
          check('форма по старой ссылке объясняет, почему нельзя, и не даёт отправить', await until(p, () => { const f = document.querySelector('#modal [data-auction-form]'); return f && /Торги завершены/.test(f.innerText) && document.querySelector('#modal form [type=submit]').disabled && /Написать покупателю/.test(f.innerText); }), await p.evaluate(() => document.querySelector('#modal [data-auction-form]')?.innerText));
          let refused = ''; try { give(none, other); } catch (e) { refused = e.message; }
          check('сервер после торгов и правда не принимает предложения', /Торги завершены/.test(refused), refused);
        }
        check(`${name}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors); await st.ctx.close();
      }
      /* продавец, чья ставка уже есть */
      { const { st, p } = await open(seller, WIDE); const w = await page(p, bids);
        check('продавец со ставкой после торгов: торги завершены, нового предложения не просим', /Торги завершены/.test(w.panel) && !w.offer && !/Ищет предложения/.test(w.status), w);
        check('продавец со ставкой: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close(); }
      const { st, p } = await open(buyer, WIDE);
      let v = await page(p, none); check('автор: не обещаем новые предложения, есть «Создать такое же желание»', /Торги завершены/.test(v.status) && !/Ждём предложений|появятся в уведомлениях/.test(v.status) && /Создать такое же желание/.test(v.status), v);
      await p.locator('#modal .next-step-v58 button', { hasText: 'Создать такое же желание' }).click();
      check('«Создать такое же желание» открывает заполненную форму, ничего не публикуя', await until(p, () => document.querySelector('#modal form [name=title]')?.value === 'Колонка для кухни') && !st.writes.some(w => /requests/.test(w)), st.writes);
      v = await page(p, bids); check('автор: ставки есть — «Выбери предложение»', /Выбери предложение/.test(v.status), v);
      v = await page(p, live); check('автор: торги идут — рамка говорит о торгах и сроке (п. 760)', /^Идут торги .*до .*Выбор продавца — после них/.test(v.status) && /Идут торги/.test(v.panel), v);
      S.runAs(buyer, `select public.hochu_request_set_status_v220(${q(none)}, 'closed')`);
      await p.evaluate(() => refreshAll()); await S.settle(p, 600);
      v = await page(p, none); check('закрытое желание: статус — «закрыто», а не торги', /закрыто/i.test(v.status), v);
      check('автор: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    });

    await part('чаты', async () => {
      const w = wish(buyer, 'Стол письменный'), o = give(w); S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(seller.id)}, 'Стол в наличии')`);
      const { st, p } = await open(null, PHONE);
      const tab = () => p.evaluate(() => { const box = document.getElementById(document.getElementById('chatList').hidden ? 'directChatListV237' : 'chatList'), b = box.querySelector('button'), s = document.getElementById('dmSearchV238'); return { html: box.innerHTML.replace(/<p>[^]*?<\/p>/, ''), text: box.innerText.replace(/\s+/g, ' '), button: b?.innerText || '', h: b?.getBoundingClientRect().height || 0, search: !!s && s.offsetParent !== null }; });
      await p.evaluate(() => navigate('inbox')); await S.settle(p, 300);
      const a = await tab(); await p.locator('#offerTabV237').click(); await S.settle(p, 300); const b = await tab();
      await p.locator('#dmTabV237').click(); await S.settle(p, 300); const c = await tab();
      check('гость: в обеих вкладках кнопка «Войти»', a.button === 'Войти' && b.button === 'Войти' && c.button === 'Войти' && b.h >= 44, [a, b, c]);
      check('гость: вид вкладок одинаковый, различаются только слова', a.html === b.html && a.text !== b.text && a.text === c.text, [a, b, c]);
      check('гость: поиска по личным чатам нет', !a.search && !b.search && !c.search, [a.search, b.search, c.search]);
      const enter = async () => { await p.fill('#modal input[name=email]', buyer.email); await p.fill('#modal input[name=password]', 'secret-password'); await p.click('#modal button[value=login]'); await until(p, () => !!user && profile?.id === user.id, null, 20000); };
      await p.locator('#offerTabV237').click(); await p.locator('#chatList button').click(); await enter();
      check('после входа — та же вкладка «По предложениям» с перепиской', await until(p, () => mode === 'inbox' && !document.getElementById('chatList').hidden && document.getElementById('offerTabV237').classList.contains('active') && /Стол/.test(document.getElementById('chatList').innerText)), await p.evaluate(() => [mode, inboxModeV237, document.getElementById('chatList').innerText.slice(0, 200)]));
      await p.locator('#dmTabV237').click(); check('после входа поиск по личным чатам работает', (await tab()).search);
      check('чаты: ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
      /* прямая ссылка на переписку: гость входит и попадает в неё */
      const two = await open(null, PHONE), p2 = two.p;
      await p2.evaluate(id => openChat(id), o);
      const asked = await until(p2, () => !!document.querySelector('#modal .auth-form-v65'));
      await p2.fill('#modal input[name=email]', buyer.email); await p2.fill('#modal input[name=password]', 'secret-password'); await p2.click('#modal button[value=login]');
      check('гость хотел открыть переписку — после входа она открыта', asked && await until(p2, id => document.getElementById('chatMessages')?.dataset.offerId === id && /Стол в наличии/.test(document.getElementById('chatMessages').innerText), o, 20000), await p2.evaluate(() => [mode, viewCurrentV50?.key]));
      await two.st.ctx.close();
      /* та же переписка по адресу из письма или уведомления */
      const three = await open(null, PHONE, '?chat=' + o), p3 = three.p;
      check('гость пришёл по адресу переписки — вкладка «По предложениям» с кнопкой «Войти»', await until(p3, () => mode === 'inbox' && !document.getElementById('chatList').hidden && /Войти/.test(document.getElementById('chatList').innerText)), await p3.evaluate(() => mode));
      await p3.locator('#chatList button').click(); await p3.fill('#modal input[name=email]', buyer.email); await p3.fill('#modal input[name=password]', 'secret-password'); await p3.click('#modal button[value=login]');
      check('после входа открылась именно она', await until(p3, id => document.getElementById('chatMessages')?.dataset.offerId === id && document.getElementById('overlay').classList.contains('show'), o, 20000));
      await three.st.ctx.close();
    });

    await part('черновик', async () => {
      const { st, p } = await open(null, PHONE);
      await p.evaluate(() => openRequestEditor(null)); await p.waitForSelector('#modal form [name=title]'); await S.settle(p, 500);
      const look = () => p.evaluate(() => { const f = document.querySelector('#modal form'), t = f.elements.title.getBoundingClientRect(), n = [...f.querySelectorAll('p')].filter(x => x.offsetParent && /без регистрации|без входа/i.test(x.innerText)), r = n[0]?.getBoundingClientRect(), s = f.querySelector('.wizard-progress-v59').getBoundingClientRect(); return { count: n.length, text: n[0]?.innerText, above: !!r && r.bottom <= t.top + 1, gap: r && Math.round(r.top - s.bottom), near: !!r && r.top - s.bottom < 40, size: n[0] && getComputedStyle(n[0]).fontSize, wide: document.documentElement.scrollWidth > innerWidth }; });
      let v = await look(); check('подсказка «без регистрации» — одна, выше первого поля, у строки «Шаг 1 из 3»', v.count === 1 && v.above && v.near && v.text.length < 80 && !v.wide, v);
      await p.fill('#modal [name=title]', 'Самокат складной'); await p.fill('#modal [name=city]', 'Пермь').catch(() => {});
      await until(p, () => /Самокат/.test(localStorage.getItem('gimi_guest_wish_v121') || ''));
      await p.evaluate(() => closeModal()); await p.evaluate(() => { enterViewV50('auth:wish', () => openAuth()); openAuth(); }); await p.evaluate(() => closeModal());
      /* S.reload: WebKit записывает ошибкой страницы запрос, который оборвала сама перезагрузка; ошибки до и после неё считаются */
      await S.reload(p, st); await p.waitForFunction(() => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !!document.getElementById('guestDraftBarV121'), null, { timeout: 30000 });
      await p.locator('#guestDraftBarV121 [data-guest-bar-v121=resume]').click();
      check('после перезагрузки и отказа от входа черновик на месте', await until(p, () => document.querySelector('#modal form [name=title]')?.value === 'Самокат складной'));
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
      /* хранилище браузера недоступно */
      const shut = await S.openBrowser(browser, { origin: ORIGIN, context: { ...PHONE, ...own } });
      await shut.ctx.addInitScript(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, val) { if (/gimi_guest_wish/.test(k)) throw new DOMException('QuotaExceededError', 'QuotaExceededError'); return set.call(this, k, val); }; });
      const p2 = await shut.open(); await p2.waitForFunction(() => typeof requestsReadyV138 !== 'undefined' && requestsReadyV138, null, { timeout: 30000 });
      await p2.evaluate(() => openRequestEditor(null)); await p2.waitForSelector('#modal form [name=title]'); await p2.fill('#modal [name=title]', 'Самокат складной');
      const told = await until(p2, () => { const n = document.querySelector('#modal .guest-draft-v121 [role=status]'), t = document.querySelector('#modal form [name=title]'); return n?.offsetParent && /не получилось/.test(n.innerText) && !/сохранится/.test(n.innerText) && n.getBoundingClientRect().bottom <= t.getBoundingClientRect().top + 1; });
      check('хранилище недоступно — об этом сказано там же, сохранение не обещаем', told, await p2.evaluate(() => document.querySelector('#modal form')?.innerText.slice(0, 300)));
      await p2.evaluate(() => { enterViewV50('auth:wish', () => openAuth()); openAuth(); });
      await p2.fill('#modal input[name=email]', other.email); await p2.fill('#modal input[name=password]', 'secret-password'); await p2.click('#modal button[value=login]');
      check('и после входа в той же вкладке форма остаётся заполненной', await until(p2, () => !!user && document.querySelector('#modal form [name=title]')?.value === 'Самокат складной', null, 20000));
      await shut.ctx.close();
      /* п. 4 */
      const w = wish(buyer, 'Кофемолка ручная'), g = await open(other, PHONE); await g.p.evaluate(id => showRequest(id), w); await g.p.waitForSelector('.same-box-v108');
      const t = await g.p.locator('.same-box-v108 p').first().innerText(); check('«Хочу такое же»: короткий текст на «ты»', t.length < 90 && !/опубликуете|укажите|вы\b/i.test(t) && /форм/i.test(t), t); await g.st.ctx.close();
    });

    await part('модель', async () => {
      const { st, p } = await open(other, PHONE);
      const preview = (title, category, brand, model) => p.evaluate(async a => {
        closeModal(); await new Promise(r => setTimeout(r, 0));
        openRequestEditor(null, { title: a.title, category: a.category, city: 'Екатеринбург', budget: 50000, description: 'В хорошем состоянии' });
        const f = document.querySelector('#modal form'); a.set = (n, v) => { const e = f.elements[n]; if (e) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } };
        a.set('detail_brand', a.brand); a.set('detail_model', a.model); a.set('title', a.title);
        for (let i = 0; i < 4 && !document.getElementById('wishPreviewV42'); i++) { f.requestSubmit(); await new Promise(r => setTimeout(r, 150)); } // шаги формы → предпросмотр
        for (let i = 0; i < 60 && !document.querySelector('#wishPreviewV42')?.dataset.matchV164; i++) await new Promise(r => setTimeout(r, 50));
        const box = document.getElementById('wishPreviewV42'), n = box?.querySelector('[data-wish-match-v164]');
        return { shown: !!box, note: n && n.offsetParent ? n.innerText.replace(/\s+/g, ' ') : '', publish: [...(box?.querySelectorAll('button') || [])].some(b => /опубликовать/i.test(b.innerText) && !b.disabled), model: f.elements.detail_model?.value, title: f.elements.title.value };
      }, { title, category, brand, model });
      const PH = 'Телефоны и аксессуары', CAR = 'Легковые автомобили';
      for (const [title, cat, brand, model, warn] of [
        ['Айфон 13 на 128 гб', PH, 'Apple', 'iPhone 15 Pro', 1], ['iPhone 15', PH, 'Apple', 'iPhone 15 Pro', 0], ['iPhone 15 Pro Max', PH, 'Apple', 'iPhone 15 Pro', 1], ['iPhone 15 Pro 256 ГБ', PH, 'Apple', 'iPhone 15 Pro', 0], ['Ищу телефон до 50 тысяч', PH, 'Apple', 'iPhone 15 Pro', 0],
        ['Самсунг Galaxy S23', PH, 'Apple', 'iPhone 15 Pro', 1], ['Тойота Королла', CAR, 'Toyota', 'Camry', 1], ['Toyota Camry 2019', CAR, 'Toyota', 'Camry', 0], ['Чехол для iPhone 13 или 15 Pro', PH, 'Apple', 'iPhone 15 Pro', 0], ['Машина в семью, 7 мест', CAR, 'Toyota', 'Camry', 0]]) {
        const v = await preview(title, cat, brand, model);
        check(`«${title}» и ${brand} ${model}: ${warn ? 'мягкое предупреждение' : 'без предупреждения'}; публикация открыта, поля не изменены`, v.shown && !!v.note === !!warn && v.publish && v.model === model && v.title === title, v);
      }
      await preview('Айфон 13', PH, 'Apple', 'iPhone 15 Pro');
      await p.locator('[data-wish-match-v164] button', { hasText: 'Исправить модель' }).click();
      check('«Исправить модель» возвращает к полю', await until(p, () => document.activeElement?.name === 'detail_model' && document.activeElement.offsetParent), await p.evaluate(() => document.activeElement?.name));
      await preview('Айфон 13', PH, 'Apple', 'iPhone 15 Pro'); await p.locator('[data-wish-match-v164] button', { hasText: 'Исправить название' }).click();
      check('«Исправить название» возвращает к названию', await until(p, () => document.activeElement?.name === 'title' && document.activeElement.offsetParent), await p.evaluate(() => document.activeElement?.name));
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    });

    await part('недавние', async () => {
      const ids = ['Зонт складной', 'Рюкзак городской', 'Плед шерстяной', 'Термос стальной', 'Лампа с часами'].map(t => wish(buyer, t)), [price, closed, hidden, gone, expired] = ids;
      const { st, p } = await open(other, PHONE);
      await p.evaluate(list => { for (const id of list) showRequest(id); closeModal(); navigate('home'); }, ids);
      const row = () => p.evaluate(() => [...document.querySelectorAll('.recent-v164 [data-id]')].map(b => [b.dataset.id, b.innerText.replace(/\s+/g, ' ')]));
      check('строка собрана', (await row()).length === 5, await row());
      S.admin(`set session_replication_role = replica; update public.requests set budget = 12345, title = 'Зонт складной большой', revision = coalesce(revision, 0) + 1 where id = ${q(price)}; update public.requests set status = 'closed', revision = coalesce(revision, 0) + 1 where id = ${q(closed)}; update public.requests set is_hidden = true, revision = coalesce(revision, 0) + 1 where id = ${q(hidden)}; delete from public.requests where id = ${q(gone)}; update public.requests set expires_at = now() - interval '1 hour', revision = coalesce(revision, 0) + 1 where id = ${q(expired)}`);
      /* желание не попало в очередную порцию ленты: из строки не уходит */
      await p.evaluate(id => { requests.splice(requests.findIndex(r => r.id === id), 1); navigate('catalog'); navigate('home'); }, price);
      check('цена и название обновились; закрытое, скрытое, удалённое и истёкшее ушли; отсутствующее в ленте осталось', await until(p, id => { const b = [...document.querySelectorAll('.recent-v164 [data-id]')]; return b.length === 1 && b[0].dataset.id === id && /большой/.test(b[0].innerText) && /12\s?345/.test(b[0].innerText); }, price), await row());
      await p.locator(`.recent-v164 [data-id="${price}"]`).click();
      check('нажатие открывает свежую карточку', await until(p, () => /большой/.test(document.querySelector('#modal h2')?.innerText) && /12\s?345/.test(document.getElementById('modal').innerText)), await p.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
      await p.evaluate(() => { closeModal(); }); S.admin(`set session_replication_role = replica; update public.requests set status = 'closed', revision = revision + 1 where id = ${q(price)}`);
      await p.evaluate(() => navigate('home')); await p.locator(`.recent-v164 [data-id="${price}"]`).click({ timeout: 3000 }).catch(() => {});
      check('закрылось за секунду до нажатия — старую карточку не показываем', await until(p, () => !document.querySelector('.recent-v164 [data-id]') && !(document.getElementById('overlay').classList.contains('show') && document.querySelector('#modal [data-on-click^="openOffer("]'))), await p.evaluate(() => document.getElementById('modal').innerText.slice(0, 200)));
      const keep = wish(buyer, 'Гантели разборные'); await p.evaluate(async id => { await includeRequestsV138([id], () => true); showRequest(id); closeModal(); navigate('home'); }, keep);
      check('в хранилище браузера списка нет', await p.evaluate(id => !JSON.stringify({ ...localStorage, ...sessionStorage }).includes(id), keep));
      await p.evaluate(() => signOut()); await until(p, () => !user);
      check('вышел из аккаунта — список чужому не достался', await until(p, () => !document.querySelector('.recent-v164 [data-id]')), await row());
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    });

    await part('сделка', async () => {
      const w = wish(buyer, 'Велосипед городской'), o = give(w); S.runAs(seller, `insert into public.messages (offer_id, sender_id, body) select ${q(o)}, ${q(seller.id)}, 'Сообщение ' || g from generate_series(1, 30) g`);
      S.runAs(buyer, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`);
      const deal = S.admin(`select id from public.deals where offer_id = ${q(o)}`).trim();
      const rev = () => Number(S.rpc(seller, 'hochu_workspace_v25', { p_action: 'deal_get', p_data: { deal_id: deal } }).revision), step = (who, name) => S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: deal, step: name, revision: rev() } });
      const { st, p } = await open(buyer, { viewport: { width: 900, height: 860 } });
      await p.evaluate(id => openChat(id), o); await until(p, () => /Сообщение 30/.test(document.getElementById('chatMessages')?.innerText));
      const field = '#modal.chat-modal textarea'; await S.settle(p, 700);
      await p.fill(field, 'Набранный текст'); await p.evaluate(s => { const t = document.querySelector(s); t.focus(); t.setSelectionRange(3, 8); document.querySelector('#modal .chat-scroll').scrollTop = 120; }, field); await S.settle(p, 300);
      const now = () => p.evaluate(s => { const t = document.querySelector(s); return { text: t?.value, focus: document.activeElement === t, sel: [t?.selectionStart, t?.selectionEnd], top: (() => { const s = document.querySelector('#modal .chat-scroll').getBoundingClientRect().top; const m = [...document.querySelectorAll('#chatMessages *')].find(x => !x.children.length && /^Сообщение \d+$/.test(x.textContent.trim()) && x.getBoundingClientRect().bottom > s); return Number(m?.textContent.match(/\d+/)?.[0]) || 0; })(), list: !!document.querySelector('.is-list'), deal: !!document.querySelector('.is-deal .deal-next-v36'), node: t?.dataset.mark || '' }; }, field);
      await p.evaluate(s => { document.querySelector(s).dataset.mark = 'тот же'; }, field);
      const before = await now();
      await p.setViewportSize({ width: 1280, height: 860 });
      check('900 → 1280: появились три колонки', await until(p, () => document.querySelector('.is-list .inbox-row-v158') && document.querySelector('.is-deal .deal-next-v36')), await now());
      let v = await now(); check('900 → 1280: текст, выделение, фокус и место в переписке на месте', v.text === 'Набранный текст' && v.focus && v.sel.join() === '3,8' && Math.abs(v.top - before.top) < 2 && v.node === 'тот же', [before, v]);
      if (!v.list) { await p.evaluate(id => { closeModal(); openChat(id); }, o); await until(p, () => document.querySelector('.is-deal .deal-next-v36')); await p.fill(field, 'Набранный текст'); await p.evaluate(s => { const t = document.querySelector(s); t.dataset.mark = 'тот же'; t.setSelectionRange(3, 8); document.querySelector('#modal .chat-scroll').scrollTop = 120; }, field); } // колонок не было — остальное проверяем отдельно
      /* второй участник действует, чат открыт */
      const panel = () => p.evaluate(() => { const d = document.getElementById('dealFlowPanel'); return { rev: d?.dataset.flowRevision, stage: d?.dataset.flowStage, agreed: d?.dataset.flowAgreed, text: d?.innerText.replace(/\s+/g, ' ').slice(0, 260) }; });
      await p.evaluate(() => { const r = document.querySelector('.is-deal [data-deal-row=history]'); r.open = true; });
      step(seller, 'agree');
      await p.evaluate(r => document.dispatchEvent(new CustomEvent('gimmi:live', { detail: { table: 'notifications', type: 'INSERT', row: { id: crypto.randomUUID(), recipient_id: user.id, offer_id: r, request_id: null } } })), o);
      check('продавец подтвердил условия — панель обновилась сама', await until(p, () => /\|true$/.test(document.getElementById('dealFlowPanel')?.dataset.flowAgreed || '')), await panel());
      v = await now(); check('чат при этом не тронут: текст, фокус, выделение, место', v.text === 'Набранный текст' && v.focus && v.sel.join() === '3,8' && Math.abs(v.top - before.top) < 2 && v.node === 'тот же', v);
      check('раскрытая строка сделки осталась раскрытой', await p.evaluate(() => document.querySelector('.is-deal [data-deal-row=history]')?.open));
      await p.locator('.is-deal [data-action=deal-step][data-step=agree]').click(); await p.locator('.deal-way-v164 [data-way=chat]').click(); /* п. 749: получение не указано — сначала вопрос */ await until(p, () => document.getElementById('dealFlowPanel')?.dataset.flowStage === 'agreed');
      check('своё действие с новой ревизией проходит', (await panel()).stage === 'agreed', await panel());
      /* без живых уведомлений — вместе с общим обновлением состояний */
      /* Ответ старого запроса может прийти уже после следующего шага продавца. Удерживаем живой ответ
         стенда со стадией agreed, а не подменяем данные; повторное обновление обязано прочитать новый снимок. */
      await p.evaluate(async () => { await gimiStatesV121.refresh(); });
      await p.evaluate(id => {
        const raw = db.rpc, gate = window.stateGate110 = { raw, used: false, old: null };
        db.rpc = function (...args) {
          const result = raw.apply(this, args);
          if (args[0] !== 'gimi_states_v121' || gate.used) return result;
          gate.used = true;
          return Promise.resolve(result).then(r => new Promise(resolve => {
            gate.old = r.data?.deals?.find(d => d.deal_id === id)?.stage;
            gate.release = () => resolve(r);
          }));
        };
        void gimiStatesV121.refresh();
      }, deal);
      await p.waitForFunction(() => window.stateGate110?.old === 'agreed' && !!window.stateGate110?.release);
      step(seller, 'ready');
      await p.evaluate(async () => {
        const gate = window.stateGate110, fresh = gimiStatesV121.refresh();
        db.rpc = gate.raw; gate.release(); await fresh; delete window.stateGate110;
      });
      check('без живых событий этап догоняет вместе со статусами', await until(p, id => gimiStatesV121.row(id)?.stage === 'ready' && document.getElementById('dealFlowPanel')?.dataset.flowStage === 'ready', deal), await panel());
      /* человек заполняет поле в самой панели — не перерисовываем под руками */
      const typed = await p.evaluate(() => { const d = document.querySelector('.is-deal'), f = document.createElement('input'); f.className = 'field'; f.id = 'probe110'; d.querySelector('#dealFlowPanel').append(f); f.value = 'пишу'; f.focus(); return document.activeElement === f; });
      step(seller, 'shipped'); await p.evaluate(() => gimiStatesV121.refresh());
      check('пока заполняют поле панели — оно цело, есть «Показать новое»', typed && await until(p, () => document.getElementById('probe110')?.value === 'пишу' && /Сделка изменилась/.test(document.querySelector('.is-deal')?.innerText)), await panel());
      await p.locator('.is-deal [data-action=deal-new]').click(); check('«Показать новое» обновляет панель', await until(p, () => document.getElementById('dealFlowPanel')?.dataset.flowStage === 'shipped'), await panel());
      await p.locator('.is-deal [data-deal-row=history] [data-action=deal-open]').click(); await S.settle(p, 500);
      check('«Обновить» внутри панели не закрывает переписку', await p.evaluate(s => !!document.querySelector(s) && !!document.querySelector('.is-deal'), field), await p.evaluate(() => viewCurrentV50?.key));
      /* обратно: фокус был в списке слева */
      await p.locator('.is-list .inbox-row-v158').first().focus();
      await p.setViewportSize({ width: 900, height: 860 });
      check('1280 → 900: одна колонка, текст цел, фокус не потерян', await until(p, s => !document.querySelector('.desk-side-v164') && document.querySelector(s)?.value === 'Набранный текст' && document.getElementById('modal').contains(document.activeElement), field), [await now(), await p.evaluate(() => document.activeElement?.tagName)]);
      await p.setViewportSize({ width: 390, height: 844 }); v = await now();
      check('390 px: переписка во весь экран, без прокрутки вбок', v.text === 'Набранный текст' && !v.list && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v);
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    });
  } finally { await browser.close(); await new Promise(done => server.close ? server.close(done) : done()); }
}
(async () => {
  await run('chromium');
  if (fs.existsSync(playwright.webkit.executablePath())) await run('webkit');
  else if (process.env.REQUIRE_ALL_BROWSERS) check('WebKit установлен', false);
  else console.log('\nWebKit не установлен — сценарии проверены только в Chromium');
  console.log(`\naudit110_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
