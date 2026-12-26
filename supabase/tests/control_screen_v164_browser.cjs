// Новый аудит, пп. 418, 408, 412: экран CONTROL.
// 418 — раздел открывается сразу на своих цифрах: название в заголовке (оно же выбор раздела), срок и содержимое; входящих
//       модерации на этом экране нет. Воронка начинается с желаний, у шага — доля от прошлого. Таблицы на телефоне — строками.
// 408 — «Без предложений»: короткие строки и «Позвать» — «Поделиться» телефона, отметка в журнале сама, 5 секунд на отмену.
// 412 — время до первого предложения одно и то же в «Воронке», «Продавцах» и «Рынке», под числом — срок.
// Только локальный стенд. SHOT=<папка> — снимки 390 и 1280, светлая и тёмная тема.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 12520), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('csb' + n), seller = S.addUser('css' + n), owner = S.addUser('cso' + n, { moderator: true });
  const q = S.q, one = sql => S.admin(sql).trim().split('\n').filter(Boolean).pop();
  const id = () => require('crypto').randomUUID();
  S.admin(`insert into public.hochu_owners (user_id) values (${q(owner.id)}) on conflict do nothing`);
  // Девять желаний ждут ответа (два города, две категории); на десятое пришли предложения через 1, 50 и 100 часов,
  // на одиннадцатое — через 3 часа, по нему выбран продавец, сделка завершена и оставлен отзыв.
  const waits = Array.from({ length: 9 }, (_, i) => ({ id: id(), title: `Жду ответа ${i + 1} экран ${n}`, city: i < 5 ? 'Екатеринбург' : 'Тюмень', cat: i % 2 ? 'Электроника' : 'Книги', hours: 300 - i * 30 }));
  const a = id(), b = id(), offers = [id(), id(), id(), id()], deal = id();
  S.admin(`set session_replication_role=replica;
    insert into public.requests (id,buyer_id,title,description,category,city,budget,expires_at,status,created_at) values
      ${waits.map(w => `(${q(w.id)},${q(buyer.id)},${q(w.title)},'Описание','${w.cat}','${w.city}',${3000 + w.hours},now()+interval '30 days','open',now()-interval '${w.hours} hours')`).join(',')},
      (${q(a)},${q(buyer.id)},'Три ответа экран ${n}','Описание','Книги','Екатеринбург',5000,now()+interval '30 days','open',now()-interval '110 hours'),
      (${q(b)},${q(buyer.id)},'Сделка экран ${n}','Описание','Книги','Екатеринбург',5000,now()+interval '30 days','closed',now()-interval '90 hours');
    insert into public.offers (id,request_id,seller_id,price,description,created_at) values
      (${q(offers[0])},${q(a)},${q(seller.id)},4000,'Первое',now()-interval '109 hours'),(${q(offers[1])},${q(a)},${q(owner.id)},4100,'Второе',now()-interval '60 hours'),
      (${q(offers[2])},${q(a)},${q(S.addUser('cst' + n).id)},4200,'Третье',now()-interval '10 hours'),(${q(offers[3])},${q(b)},${q(seller.id)},4500,'Беру',now()-interval '87 hours');
    insert into public.deals (id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at) values (${q(deal)},${q(b)},${q(offers[3])},${q(buyer.id)},${q(seller.id)},'completed',now()-interval '80 hours',now()-interval '70 hours');
    insert into public.seller_reviews (deal_id,buyer_id,seller_id,rating,comment) values (${q(deal)},${q(buyer.id)},${q(seller.id)},5,'Хорошо');
    set session_replication_role=origin`);
  const logOf = rid => one(`select count(*)||' '||coalesce(max(channel),'')||' '||coalesce(max(kind),'') from gimmi_ctl157_private.concierge_log where request_id=${q(rid)}`);
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) failed++; };
  const shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${name}.png` }); };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const start = async context => {
    const st = await S.openBrowser(browser, { origin, startAs: owner, context });
    const p = await st.open();
    // «Поделиться» телефона: что ушло — в window.__shared; __shareFail — человек закрыл окно, ничего не отправив.
    await p.evaluate(() => { window.__shared = []; if (innerWidth >= 1024) navigator.share = undefined; /* компьютер: «Поделиться» нет (в браузере без окна указатель считается «грубым») */ else navigator.share = async d => { if (window.__shareFail) throw new DOMException('закрыто', 'AbortError'); window.__shared.push(d.text); }; });
    await p.waitForFunction(() => !!user); await p.evaluate(() => refreshAll());
    await p.waitForFunction(() => typeof isAdmin !== 'undefined' && isAdmin && isOwner, null, { timeout: 15000 });
    // Панель модерации — файл по требованию: открываем её, как это делает кнопка «Модерация».
    await p.evaluate(() => navigate('admin'));
    await p.waitForFunction(() => typeof showControlV156 === 'function' && !!document.getElementById('adminInboxV158'), null, { timeout: 20000 });
    const go = async k => {
      await p.selectOption('#adminControlV156 [data-c156-pick]', k);
      await p.waitForFunction(x => document.querySelector('#adminControlV156 .c156')?.dataset.c156 === x && !document.querySelector('#adminControlV156 [data-c156-body] .loader'), k, { timeout: 20000 }).catch(() => {});
      await S.settle(p, 2500, 200);
    };
    return { st, p, go };
  };
  try {
    let { st, p, go } = await start(phone);
    await p.evaluate(() => showControlV156('funnel'));
    await p.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 20000 });
    await go('funnel');

    /* ---------- 418: раздел — свой экран ---------- */
    const screen = await p.evaluate(() => ({
      inbox: !!document.getElementById('adminInboxV158'), tabs: document.querySelectorAll('#adminContent button[data-on-click^="adminSwitchSection("]').length,
      head: getComputedStyle(document.querySelector('#admin > .row')).display, tabsShown: getComputedStyle(document.querySelector('#adminControlV156 .c156-tabs')).display,
      options: [...document.querySelectorAll('#adminControlV156 [data-c156-pick] option')].map(o => o.textContent), back: document.querySelector('#adminControlV156 [data-action="admin-section-v158"]')?.textContent || ''
    }));
    check('418: на экране CONTROL нет входящих модерации, её вкладок и шапки «Панель модерации»', !screen.inbox && screen.tabs === 0 && screen.head === 'none', screen);
    check('418: заголовок — выбор из 13 разделов; на телефоне отдельной полосы вкладок нет; обратно — «Модерация»', screen.options.length === 13 && screen.options[0] === 'Воронка' && screen.tabsShown === 'none' && screen.back === 'Модерация', screen);
    const look = () => p.evaluate(() => {
      const root = document.querySelector('#adminControlV156 .c156'), body = root.querySelector('[data-c156-body]'), pick = root.querySelector('[data-c156-pick]');
      const inView = r => r.width > 0 && r.top >= 0 && r.bottom <= innerHeight;
      const onTop = r => { const el = document.elementFromPoint(r.left + Math.min(r.width, 40) / 2, r.top + r.height / 2); return !!el && root.contains(el); };
      const pr = pick.getBoundingClientRect(), walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let node, text = null, number = null;
      while ((node = walk.nextNode())) {
        const el = node.parentElement;
        if (!el || !node.data.trim() || el.closest('option, select, [hidden]')) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const item = { text: node.data.trim().slice(0, 50), ok: inView(r) && onTop(r), bottom: Math.round(r.bottom) };
        if (!text) text = item;
        if (/\d/.test(node.data)) { number = item; break; }
      }
      return { name: pick.selectedOptions[0].textContent, nameOk: inView(pr) && onTop(pr), text, number, scroll: Math.round(scrollY), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    const keys = await p.evaluate(() => [...document.querySelectorAll('#adminControlV156 [data-c156-pick] option')].map(o => o.value));
    const seen = [];
    for (const k of keys) {
      await go(k);
      seen.push({ k, ...(await look()) });
      if (['funnel', 'concierge', 'sellers', 'market', 'retention', 'health'].includes(k)) await shot(p, 'control-390-' + k);
    }
    check('418: у каждого из 13 разделов название видно без прокрутки', seen.length === 13 && seen.every(x => x.nameOk && x.scroll === 0), seen.filter(x => !x.nameOk || x.scroll).map(x => [x.k, x.scroll]));
    check('418: у каждого раздела первое число (а где чисел нет — первая строка) видно без прокрутки', seen.every(x => (x.number || x.text)?.ok), seen.filter(x => !(x.number || x.text)?.ok).map(x => [x.k, x.number, x.text]));
    check('418: разделы с числами показывают число на первом экране', seen.filter(x => x.number).length >= 10, seen.filter(x => !x.number).map(x => x.k));
    check('418: ни один раздел не даёт горизонтальной прокрутки страницы', seen.every(x => x.wide <= 1), seen.filter(x => x.wide > 1).map(x => [x.k, x.wide]));

    await go('funnel');
    const fun = await p.evaluate(() => {
      const steps = [...document.querySelectorAll('#adminControlV156 .c164-step')].map(s => ({ name: s.querySelector('span').firstChild.textContent.trim(), v: Number(s.dataset.step), shown: s.querySelector('b').textContent.trim(), note: s.querySelector('small')?.textContent || '', loss: s.classList.contains('is-loss') }));
      const td = document.querySelector('#adminControlV156 table tbody td:nth-child(4)');
      return { steps, visits: document.querySelector('[data-c164-visits]')?.innerText || '', th: td?.dataset.th || '', before: td ? getComputedStyle(td, '::before').content : '', tdDisplay: td ? getComputedStyle(td).display : '', thead: getComputedStyle(document.querySelector('#adminControlV156 table thead')).display };
    });
    const shares = fun.steps.map((s, i) => (i && fun.steps[i - 1].v > 0 ? Math.round((s.v * 100) / fun.steps[i - 1].v) : null));
    check('418: воронка начинается с желаний: 11 → 2 → 1 → 1 → 1', fun.steps.map(s => s.name + ' ' + s.v).join(' | ') === 'Желания 11 | Получили предложение 2 | Выбран продавец 1 | Сделка завершена 1 | Оставлен отзыв 1', fun.steps);
    check('418: доля у шага равна делению соседних чисел', fun.steps.every((s, i) => !i || s.note.startsWith(shares[i] + '% от прошлого шага')), [fun.steps.map(s => s.note), shares]);
    check('418: самая большая потеря выделена одна — у шага с наименьшей долей', fun.steps.filter(s => s.loss).length === 1 && fun.steps.findIndex(s => s.loss) === shares.indexOf(Math.min(...shares.filter(x => x != null))) && /самая большая потеря/.test(fun.steps.find(s => s.loss).note), fun.steps);
    check('418: посещения и регистрации — отдельной строкой', /новых браузеров/.test(fun.visits) && /регистраций/.test(fun.visits) && /посещений/.test(fun.visits), fun.visits);
    check('418: таблица на телефоне — строками «название — число»', fun.th === 'Желания' && /Желания/.test(fun.before) && fun.tdDisplay !== 'table-cell' && fun.thead === 'none', fun);

    /* ---------- 412: одно число в трёх разделах ---------- */
    const speed = async k => { await go(k); return p.evaluate(() => { const pickStat = t => { const s = [...document.querySelectorAll('#adminControlV156 .c156-stat')].find(x => x.querySelector('span').textContent === t && /за \d+ недел/.test(x.querySelector('small')?.textContent || '')); return s ? s.querySelector('b').textContent + ' | ' + s.querySelector('small').textContent : ''; }; return { first: pickStat('Первое предложение'), waiting: pickStat('Желаний ждут ответа'), text: document.querySelector('#adminControlV156 [data-c156-body]').innerText }; }); };
    const sp = { funnel: await speed('funnel'), sellers: await speed('sellers'), market: await speed('market') };
    check('412: желание с предложениями через 1, 50 и 100 часов — «1 ч» в «Воронке», «Продавцах» и «Рынке»', ['funnel', 'sellers', 'market'].every(k => sp[k].first === '1 ч | за 8 недель'), [sp.funnel.first, sp.sellers.first, sp.market.first]);
    check('412: желания, которые ещё ждут, — отдельной долей, одной и той же в трёх разделах', sp.funnel.waiting === '82% | 9 из 11 · за 8 недель' && sp.sellers.waiting === sp.funnel.waiting && sp.market.waiting === sp.funnel.waiting, [sp.funnel.waiting, sp.sellers.waiting, sp.market.waiting]);
    check('412: в «Продавцах» отмечена дата смены расчёта', /С \d{2}\.\d{2}\.\d{4} скорость ответа считается по первому предложению/.test(sp.sellers.text), sp.sellers.text.slice(0, 500));
    check('412: под числами «Продавцов» подписан срок', /Отвечали\s+за 7 дней/i.test(sp.sellers.text) && /Отвечали\s+за 30 дней/i.test(sp.sellers.text) && /Предложений выбрано\s+за 30 дней/i.test(sp.sellers.text), sp.sellers.text.slice(0, 300));

    /* ---------- 408: позвать одним нажатием ---------- */
    await go('concierge');
    const list = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('#adminControlV156 [data-c157-wish]')];
      return { n: rows.length, fit: rows.filter(r => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }).length, first: rows[0]?.innerText || '', count: document.querySelector('[data-c164-count]')?.innerText || '', coarse: matchMedia('(pointer:coarse)').matches };
    });
    check('408: на телефоне без прокрутки видно не меньше семи желаний', list.n === 9 && list.fit >= 7 && list.coarse, list);
    check('408: строка — название, сколько ждёт, город, бюджет и «Позвать»', list.first.includes(waits[0].title) && /ждёт 1[23] дн · Екатеринбург · до 3\s300 ₽/.test(list.first) && /Позвать/.test(list.first) && /Без предложений: 9/.test(list.count), list.first);
    const row = w => `#adminControlV156 [data-c157-wish="${w.id}"] `;
    const calls = () => st.log.filter(x => x === 'RPC gimmi_control').length;
    let before = calls();
    await p.click(row(waits[0]) + '[data-c156-act="call"]');
    await p.waitForSelector(row(waits[0]) + '[data-c156-act="call-undo"]', { timeout: 10000 }).catch(() => null);
    const sent = await p.evaluate(() => window.__shared);
    check('408: «Позвать» открывает «Поделиться» с текстом и ссылкой на желание', sent.length === 1 && sent[0].includes(waits[0].title) && sent[0].includes('?wish=' + waits[0].id), sent);
    check('408: после отправки отметка записана сама — одна запись в журнале', logOf(waits[0].id) === '1 messenger invited', logOf(waits[0].id));
    check('408: кнопка пять секунд говорит «Отменить», в строке — «позвали 1», список не загружался заново', (await p.innerText(row(waits[0]) + '[data-c156-act="call-undo"]')).trim() === 'Отменить' && /позвали 1/.test(await p.innerText(row(waits[0]))) && calls() - before === 1, calls() - before);
    await shot(p, 'control-390-called');
    await p.waitForSelector(row(waits[0]) + '[data-c156-act="call"]', { timeout: 9000 }).catch(() => null);
    check('408: через пять секунд кнопка снова «Позвать», запись осталась', (await p.innerText(row(waits[0]) + '.btn')).trim() === 'Позвать' && logOf(waits[0].id).startsWith('1 '));
    // Закрыл «Поделиться», ничего не отправив.
    await p.evaluate(() => { window.__shareFail = true; });
    await p.click(row(waits[1]) + '[data-c156-act="call"]');
    await S.settle(p, 1200, 300);
    check('408: закрыл без отправки — записи нет, кнопка прежняя', logOf(waits[1].id).split(' ')[0] === '0' && (await p.innerText(row(waits[1]) + '.btn')).trim() === 'Позвать', logOf(waits[1].id));
    await p.evaluate(() => { window.__shareFail = false; });
    // Отмена.
    await p.click(row(waits[2]) + '[data-c156-act="call"]');
    await p.waitForSelector(row(waits[2]) + '[data-c156-act="call-undo"]', { timeout: 10000 });
    const had = logOf(waits[2].id);
    await p.click(row(waits[2]) + '[data-c156-act="call-undo"]');
    await p.waitForSelector(row(waits[2]) + '[data-c156-act="call"]', { timeout: 10000 }).catch(() => null);
    check('408: «Отменить» убирает запись из журнала и отметку из строки', had.startsWith('1 ') && logOf(waits[2].id).split(' ')[0] === '0' && !/позвали/.test(await p.innerText(row(waits[2]))), [had, logOf(waits[2].id)]);
    // Способ связи, число продавцов и подсказки — внутри строки.
    await p.click(row(waits[3]) + '[data-c156-act="wish-more"]');
    const inner = await p.innerText(row(waits[3]) + '.c164-wish-more');
    check('408: способ связи, число продавцов и подсказки покупателю — внутри строки', /Как звал/.test(inner) && /Продавцов/.test(inner) && /Подсказки покупателю/.test(inner) && /сайт позвал сам: \d/.test(inner), inner.slice(0, 300));
    await p.click(row(waits[3]) + '[data-c156-act="wish-more"]');
    // Отбор по городу и одно сообщение на несколько желаний.
    await p.selectOption('#adminControlV156 [data-c164-filter="city"]', 'Тюмень');
    await p.waitForFunction(() => document.querySelectorAll('#adminControlV156 [data-c157-wish]').length === 4, null, { timeout: 15000 }).catch(() => null);
    const picked = await p.evaluate(() => ({ n: document.querySelectorAll('#adminControlV156 [data-c157-wish]').length, all: document.querySelector('[data-c156-act="call-all"]')?.innerText || '', count: document.querySelector('[data-c164-count]')?.innerText || '' }));
    check('408: отбор по городу — четыре желания и «Позвать на все 4 одним сообщением»', picked.n === 4 && /Позвать на все 4 одним сообщением/.test(picked.all), picked);
    await shot(p, 'control-390-filter');
    await p.evaluate(() => { window.__shared = []; });
    await p.click('#adminControlV156 [data-c156-act="call-all"]');
    await p.waitForSelector('#adminControlV156 [data-c156-act="call-undo"]', { timeout: 10000 }).catch(() => null);
    const many = (await p.evaluate(() => window.__shared))[0] || '', tyumen = waits.filter(w => w.city === 'Тюмень');
    const total = () => one(`select count(*) from gimmi_ctl157_private.concierge_log where request_id in (${tyumen.map(w => q(w.id)).join(',')})`);
    check('408: в одном сообщении — четыре желания со ссылками, в журнале четыре записи', tyumen.every(w => many.includes('?wish=' + w.id)) && total() === '4', [many, total()]);
    await p.click('#adminControlV156 [data-c156-act="call-undo"]');
    await p.waitForSelector('#adminControlV156 [data-c156-act="call-all"]', { timeout: 10000 }).catch(() => null);
    check('408: отмена убирает все четыре записи', total() === '0', total());
    check('нет ошибок страницы и запросов (телефон)', !st.errors.length && !st.pageErrors.length, [st.errors, st.pageErrors]);

    /* ---------- 418: обратно к модерации ---------- */
    await p.click('#adminControlV156 [data-action="admin-section-v158"]');
    await p.waitForSelector('#adminInboxV158', { timeout: 15000 }).catch(() => null);
    check('418: «Модерация» возвращает панель с входящими, вкладками и шапкой', await p.evaluate(() => !!document.getElementById('adminInboxV158') && !!document.getElementById('adminReportsSection') && getComputedStyle(document.querySelector('#admin > .row')).display !== 'none' && !document.getElementById('adminControlV156')));
    await p.locator('#adminContent button', { hasText: 'Метрики и система' }).first().click();
    await p.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 15000 }).catch(() => null);
    check('418: вкладка «Метрики и система» снова открывает экран раздела — того же, что смотрели', await p.evaluate(() => document.querySelector('#adminControlV156 [data-c156-pick]')?.value === 'concierge' && !document.getElementById('adminInboxV158')));
    await p.evaluate(() => navigate('profile')); await S.settle(p, 800);
    await p.evaluate(() => navigate('admin'));
    await p.waitForSelector('#adminInboxV158', { timeout: 15000 }).catch(() => null);
    check('418: кнопка «Модерация» из профиля ведёт к жалобам, а не к разделу цифр', await p.evaluate(() => !!document.getElementById('adminInboxV158') && !document.getElementById('adminControlV156')));
    await st.ctx.close();

    /* ---------- компьютер: вкладки слева, вместо «Поделиться» — копирование ---------- */
    ({ st, p, go } = await start({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }));
    await p.evaluate(() => showControlV156('concierge'));
    await p.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 20000 });
    await go('concierge');
    check('компьютер: полоса из 13 вкладок видна, заголовок раздела на месте', await p.evaluate(() => getComputedStyle(document.querySelector('#adminControlV156 .c156-tabs')).display !== 'none' && document.querySelectorAll('#adminControlV156 .c156-tabs [data-c156-tab]').length === 13 && document.querySelector('#adminControlV156 [data-c156-pick]').value === 'concierge'));
    await p.click(row(waits[4]) + '[data-c156-act="call"]');
    await p.waitForSelector(row(waits[4]) + '[data-c156-act="call-undo"]', { timeout: 10000 }).catch(() => null);
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(e => String(e));
    check('408: на компьютере «Позвать» копирует приглашение и ставит отметку', clip.includes('?wish=' + waits[4].id) && logOf(waits[4].id) === '1 other invited', [clip, logOf(waits[4].id)]);
    await shot(p, 'control-1280-concierge');
    await p.click('#adminControlV156 [data-c156-tab="funnel"]');
    await p.waitForSelector('#adminControlV156 .c164-step', { timeout: 15000 }).catch(() => null);
    check('компьютер: вкладка открывает раздел, таблица остаётся таблицей', await p.evaluate(() => document.querySelector('#adminControlV156 [data-c156-pick]').value === 'funnel' && getComputedStyle(document.querySelector('#adminControlV156 table tbody td')).display === 'table-cell'));
    await shot(p, 'control-1280-funnel');
    check('нет ошибок страницы и запросов (компьютер)', !st.errors.length && !st.pageErrors.length, [st.errors, st.pageErrors]);
    await st.ctx.close();

    if (process.env.SHOT) {
      for (const [name, context] of [['390-dark', { ...phone, colorScheme: 'dark' }], ['1280-dark', { viewport: { width: 1280, height: 900 }, colorScheme: 'dark' }]]) {
        ({ st, p, go } = await start(context));
        await p.evaluate(() => showControlV156('funnel'));
        await p.waitForSelector('#adminControlV156 [data-c156-pick]', { timeout: 20000 });
        for (const k of ['funnel', 'concierge', 'sellers']) { await go(k); await p.screenshot({ path: `${process.env.SHOT}/control-${name}-${k}.png` }); }
        await st.ctx.close();
      }
    }
  } catch (e) { console.error(e); failed++; }
  finally {
    S.admin(`delete from public.hochu_owners where user_id=${q(owner.id)}`);
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} проверок не прошли` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
