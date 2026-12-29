// ГИММИ 164 (новый аудит, п. 509) · «Поделиться» желанием: окно с готовым текстом вместо голой ссылки (Chromium).
//  · в окне «Отправить желание» — текст с названием, бюджетом и городом; имени, почты и телефона автора нет;
//  · «Друзьям / В чат дома / Магазину» меняют обращение, текст можно поправить;
//  · «Отправить» отдаёт текст со ссылкой системному окну, «Скопировать текст» — в буфер;
//  · в адресе ссылки — только номер желания и метка share=1;
//  · кнопка на странице желания и кнопка в каталоге открывают одно и то же окно;
//  · на телефоне окно закрывается смахиванием вниз; отпустил рано — остаётся; начатый текст случайно не закрыть;
//  · шаги «поделился» и «пришёл по ссылке» попадают в счётчик шагов.
// Запуск: STAND_DB=<база> PORT=<порт> node supabase/tests/wish_share_v164_browser.cjs
const pw = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8768), ORIGIN = `http://localhost:${PORT}/`, { q } = S;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const M = '#overlay.show #modal', D = 'dialog.wsend-v164';
const calm = () => S.admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const wait = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, 200)); } };
const steps = () => S.admin(`select coalesce(string_agg(step || ':' || device || ':' || source || ':' || n, ' ' order by step, source), '') from gimmi_growth.steps where step in ('share', 'shared')`);
const stubShare = ctx => ctx.addInitScript(() => { window.shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { if (window.shareMode === 'cancel') throw new DOMException('закрыто', 'AbortError'); window.shared.push(d); } }); });
const hide = page => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
const win = page => page.evaluate(sel => { const d = document.querySelector(sel); return d && { open: d.open, title: d.querySelector('h3').textContent, chips: [...d.querySelectorAll('[data-share-to]')].map(c => c.textContent + (c.getAttribute('aria-pressed') === 'true' ? '*' : '')), text: d.querySelector('textarea').value, note: d.querySelector('.wsend-note').textContent, buttons: [...d.querySelectorAll('.g-ask-actions button')].map(b => b.textContent), all: d.innerText + ' ' + d.querySelector('textarea').value }; }, D);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    S.admin('delete from gimmi_growth.steps');
    const n = Date.now() % 1e6, buyer = S.addUser('g14share' + n), seller = S.addUser('g14shsel' + n);
    S.admin(`update public.profiles set display_name = 'Аркадий Секретов' where id = ${q(buyer.id)}`);
    const add = (title, budget) => { calm(); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, 'Состояние: Новое', 'Диваны и кресла', 'Екатеринбург', ${budget}) returning id`).trim(); };
    const W = add('Диван раскладной серый ' + n, 45000), W2 = add('Кресло для закрытия ' + n, 9000);
    calm(); S.runAs(buyer, `select public.gimi_request_close_v117(${q(W2)}::uuid, 'changed_mind', null)`);
    const LINK = `${ORIGIN}open/?wish=${W}&share=1`, personal = new RegExp(`Аркадий|Секретов|g14share|@|test\\.local|${buyer.id}|\\+7`);

    console.log('1. Автор, телефон: окно с текстом');
    const A = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer, cookieChoice: 'analytics' }); await stubShare(A.ctx);
    const a = await A.open('');
    a.setDefaultTimeout(15000);
    await a.waitForFunction(id => !!user && requests.some(r => r.id === id), W);
    await a.evaluate(id => showRequest(id), W);
    await a.waitForSelector(M + ' [data-on-click^="shareWish("]');
    await a.locator(M + ' [data-on-click^="shareWish("]').first().click();
    await a.waitForSelector(D);
    let w = await win(a);
    check('после «Поделиться» открывается окно «Отправить желание», системное окно ещё не вызвано', w.open && w.title === 'Отправить желание' && (await a.evaluate(() => window.shared.length)) === 0, w);
    check('выбор «Друзьям / В чат дома / Магазину», первым — «Друзьям»', w.chips.join('|') === 'Друзьям*|В чат дома|Магазину', w.chips);
    check('в тексте — что ищут, бюджет и город, с просьбой ответить по ссылке', w.text === `Ищу: Диван раскладной серый ${n}. Бюджет до 45 000 ₽. Екатеринбург. Если знаешь, у кого есть, — ответь по ссылке:`, w.text);
    check('имени, почты и телефона автора в окне нет', !personal.test(w.all), w.all);
    check('под текстом показана ссылка: только номер желания и метка share=1', w.note.includes(LINK.replace('http://', '')) && /Имени, телефона и почты в нём нет/.test(w.note), w.note);
    check('кнопки: «Отправить», «Скопировать текст», «Закрыть»', w.buttons.join('|') === 'Отправить|Скопировать текст|Закрыть', w.buttons);
    await a.click(D + ' [data-share-to="house"]');
    w = await win(a);
    check('«В чат дома» меняет обращение, суть та же', /^Соседи, ищу: Диван раскладной серый/.test(w.text) && /Бюджет до 45 000 ₽\. Екатеринбург\./.test(w.text) && w.chips.join('|') === 'Друзьям|В чат дома*|Магазину', w);
    await a.click(D + ' [data-share-to="shop"]');
    w = await win(a);
    check('«Магазину» — вежливое обращение на «вы»', /^Здравствуйте! Ищу: Диван раскладной серый/.test(w.text) && /предложите цену и условия по ссылке:$/.test(w.text) && !personal.test(w.text), w.text);

    await a.evaluate(() => { window.shareMode = 'cancel'; });
    await a.click(D + ' [data-share-go="send"]');
    await S.settle(a, 500);
    check('человек закрыл системное окно: наше окно осталось, шаг не посчитан', (await win(a))?.open === true && (await a.evaluate(() => window.shared.length)) === 0);
    await a.evaluate(() => { window.shareMode = ''; });
    await a.fill(D + ' textarea', 'Ищу серый диван, срочно. Ответьте по ссылке:');
    await a.click(D + ' [data-share-go="send"]');
    await a.waitForFunction(sel => !document.querySelector(sel) && window.shared.length === 1, D);
    const sent = await a.evaluate(() => window.shared[0]);
    check('«Отправить»: системному окну уходит поправленный текст и ссылка в конце', sent.text === 'Ищу серый диван, срочно. Ответьте по ссылке:\n' + LINK && sent.title === 'Желание в ГИММИ', sent);
    check('в отправленном нет личных данных, в адресе — только wish и share', !personal.test(JSON.stringify(sent)) && [...new URL(LINK).searchParams.keys()].join() === 'wish,share', sent);
    await hide(a);
    check('шаг «поделился» посчитан один раз, без человека', await wait(() => /^share:phone:[a-z.]+:1$/.test(steps())), steps());

    console.log('2. Каталог: та же кнопка — то же окно');
    await a.evaluate(() => { closeModal(); navigate('catalog'); });
    await a.waitForSelector(`#catalogRequests > .wcard-v152[data-wish-id="${W}"] [data-action="wish-share"]`);
    await a.click(`#catalogRequests > .wcard-v152[data-wish-id="${W}"] [data-action="wish-share"]`);
    await a.waitForSelector(D);
    w = await win(a);
    check('«Поделиться» в каталоге открывает то же окно с тем же текстом', w.title === 'Отправить желание' && w.text === `Ищу: Диван раскладной серый ${n}. Бюджет до 45 000 ₽. Екатеринбург. Если знаешь, у кого есть, — ответь по ссылке:` && w.chips.length === 3, w);
    await a.click(D + ' button[value="cancel"]');
    await a.waitForFunction(sel => !document.querySelector(sel), D);
    check('«Закрыть» убирает окно, ничего не отправлено', (await a.evaluate(() => window.shared.length)) === 1);
    console.log('2а. Телефон: смахнуть вниз');
    const cdp = await a.context().newCDPSession(a), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const pull = async (from, way, ms) => { // палец идёт вниз от точки внутри окна; возвращает сдвиг окна перед отпусканием
      const box = await a.locator(D).boundingBox(), x = box.x + box.width / 2, y = box.y + from;
      await touch('touchStart', x, y);
      for (let i = 1; i <= 8; i++) { await new Promise(r => setTimeout(r, ms / 8)); await touch('touchMove', x, y + way * i / 8); }
      const shift = await a.evaluate(sel => Math.round(new DOMMatrix(getComputedStyle(document.querySelector(sel)).transform).f || 0), D);
      await touch('touchEnd');
      return shift;
    };
    const gone = () => a.waitForFunction(sel => !document.querySelector(sel), D, { timeout: 3000 }).then(() => true, () => false);
    const openIt = async () => { await a.evaluate(id => shareWish(id), W); await a.waitForSelector(D); await a.waitForFunction(() => !!window.gimmiMotion); await S.settle(a, 400); };
    await openIt();
    let shift = await pull(20, 40, 600);
    await a.waitForFunction(sel => !document.querySelector(sel)?.style.transform, D, { timeout: 3000 }).catch(() => {});
    const rest = await a.evaluate(sel => { const d = document.querySelector(sel); return d && [d.open, d.style.transform]; }, D);
    check('потянул чуть-чуть и отпустил: окно шло за пальцем и вернулось', shift > 10 && !!rest && rest[0] && !rest[1], { shift, rest });
    await pull(120, 320, 200);
    check('смахнул вниз: окно закрылось, ничего не отправлено', (await gone()) && (await a.evaluate(() => window.shared.length)) === 1);
    check('страница под окном на месте', await a.evaluate(() => mode === 'catalog'));
    await openIt();
    await a.click(D + ' [data-share-to="shop"]');
    await pull(120, 320, 200);
    check('другой адресат — текст готовый, смахивание работает так же', await gone());
    await openIt();
    await a.fill(D + ' textarea', 'Мой текст');
    await a.evaluate(() => document.activeElement.blur());
    shift = await pull(200, 260, 200);
    await S.settle(a, 500);
    check('текст поправлен: движение с середины окна его не закрывает', shift === 0 && (await win(a))?.text === 'Мой текст', shift);
    await pull(16, 340, 200);
    check('за верхнюю полосу — закрывается', await gone());

    await a.evaluate(id => shareWish(id), W2);
    await a.waitForFunction(() => /только для открытого желания/.test(document.getElementById('toast')?.innerText || ''));
    check('закрытым желанием поделиться нельзя: подсказка, окна нет', (await a.locator(D).count()) === 0);
    check('автор: ошибок страницы нет', !A.pageErrors.length, A.pageErrors);
    await A.ctx.close();

    console.log('3. Продавец, компьютер: чужое желание, копирование');
    const B = await S.openBrowser(browser, { origin: ORIGIN, startAs: seller, desktop: true, cookieChoice: 'analytics', context: { permissions: ['clipboard-read', 'clipboard-write'] } });
    const b = await B.open('');
    b.setDefaultTimeout(15000);
    await b.waitForFunction(id => !!user && requests.some(r => r.id === id), W);
    await b.evaluate(id => showRequest(id), W);
    await b.waitForSelector(M + ' [data-on-click^="shareWish("]');
    await b.locator(M + ' [data-on-click^="shareWish("]').first().click();
    await b.waitForSelector(D);
    w = await win(b);
    check('чужое желание: без выбора адресата, текст «На ГИММИ ищут…», имени покупателя нет', w.chips.length === 0 && w.text === `На ГИММИ ищут: Диван раскладной серый ${n}. Бюджет до 45 000 ₽. Екатеринбург. Если у тебя есть — предложи свою цену по ссылке:` && !personal.test(w.all), w);
    check('без системного «Поделиться» — «Скопировать текст» и «Закрыть»', w.buttons.join('|') === 'Скопировать текст|Закрыть', w.buttons);
    await b.click(D + ' [data-share-go="copy"]');
    await b.waitForFunction(sel => !document.querySelector(sel), D);
    const copied = await b.evaluate(() => navigator.clipboard.readText());
    check('в буфере — текст и ссылка', copied === w.text + ' ' + LINK, copied);
    check('подсказка «Текст и ссылка скопированы»', await b.waitForFunction(() => /Текст и ссылка скопированы/.test(document.getElementById('toast')?.innerText || '')).then(() => true, () => false));
    await hide(b);
    check('шаг «поделился» посчитан и с компьютера', await wait(() => /share:desktop:[a-z.]+:1/.test(steps())), steps());
    check('продавец: ошибок страницы нет', !B.pageErrors.length, B.pageErrors);
    await B.ctx.close();

    console.log('4. Гость приходит по ссылке');
    const G = await S.openBrowser(browser, { origin: ORIGIN, cookieChoice: 'analytics' });
    const g = await G.open(LINK.slice(ORIGIN.length));
    check('ссылка открывает само желание', await g.waitForFunction(t => (document.querySelector('.overlay.show #modal')?.innerText || '').includes(t), 'Диван раскладной серый ' + n, { timeout: 20000 }).then(() => true, () => false), g.url());
    /* 164.3.99 (п. 401): у открытого желания свой адрес ?wish=<id> — его можно обновить и переслать; метки share в нём нет. */
    check('метки в адресе после открытия нет: дальше она не пересылается', !/share/.test(g.url()) && /[?&]wish=[0-9a-f-]{36}(&|$)/.test(g.url()), g.url());
    check('шаг «пришёл по ссылке» посчитан, источник — share', await wait(() => /shared:phone:share:1/.test(steps()), 20000), steps());
    check('в шагах нет ни человека, ни желания: только день, шаг, устройство, источник и число', S.admin(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'gimmi_growth' and table_name = 'steps'`) === 'day,step,device,source,n');
    /* Своя страница желания (wish/<id>/) собирается отдельно; здесь — её кнопки и тот же сценарий open-wish-v164.js. */
    await G.ctx.route('**/wish/probe/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><meta charset="utf-8"><a id="go" href="../../?wish=${W}">Предложить свой вариант</a><a id="home" href="../../">ГИММИ</a><script src="../../open-wish-v164.js"></script>` }));
    const p = await G.ctx.newPage();
    await p.goto(ORIGIN + 'wish/probe/?share=1');
    check('страница желания: метка share=1 переходит на кнопку «Открыть в ГИММИ», другие ссылки не тронуты', (await p.getAttribute('#go', 'href')) === `../../?wish=${W}&share=1` && (await p.getAttribute('#home', 'href')) === '../../');
    await p.goto(ORIGIN + 'wish/probe/');
    check('без метки ссылки на странице желания прежние', (await p.getAttribute('#go', 'href')) === `../../?wish=${W}`);
    check('гость: ошибок страницы нет', !G.pageErrors.length, G.pageErrors);
    await G.ctx.close();
  } catch (e) { check('сценарий дошёл до конца', false, String(e.stack || e)); }
  finally { await browser.close(); server.close(); }
  console.log(`\nwish_share_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
