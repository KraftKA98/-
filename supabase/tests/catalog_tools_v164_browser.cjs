// Новый аудит, каталог: поиск (п. 417), фильтры (п. 407) и жест по строке (п. 426). Только локальный стенд.
// 417: двадцать запросов — верные дают прежний ответ без подсказки; опечатка, чужая раскладка и цена исправляются сами,
//      честно подписаны и отменяются одним касанием; «%» и «_» ищутся буквально, счёт совпадает со списком.
//      Проверяется дважды: когда все желания уже загружены и когда каталог больше одной страницы (поиск на сервере).
// Запуск: STAND_DB=gimi_ci STAND_PORT=9320 node supabase/tests/catalog_tools_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8996), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('ct1b' + n), seller = S.addUser('ct1s' + n), q = S.q;
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 900))); if (!ok) failed++; };
  /* Каталог стенда — только эти желания: остальные открытые желания на время теста скрываются и возвращаются в конце. */
  const parked = S.admin(`set session_replication_role=replica; update public.requests set is_hidden = true where status = 'open' and not is_hidden returning id`).split('\n').filter(x => /^[0-9a-f-]{36}$/.test(x));
  S.admin(`set session_replication_role=replica;
    insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
    select ${q(buyer.id)}, x.t, x.d, x.c, x.g, x.b, now()+interval '10 days', 'open', now() - (x.o || ' minutes')::interval from (values
      ('Велосипед горный', 'Колёса 29 дюймов', 'Велосипеды', 'Екатеринбург', 45000, 1),
      ('Велосипед детский', 'Для ребёнка шести лет', 'Велосипеды', 'Казань', 9000, 2),
      ('Кофемашина рожковая', 'С капучинатором', 'Кофемашины и кофеварки', 'Екатеринбург', 40000, 3),
      ('Букет пионов', 'К празднику', 'Букеты и цветы', 'Екатеринбург', 3800, 4),
      ('Букет роз', 'Красные, 25 штук', 'Букеты и цветы', 'Казань', 5200, 5),
      ('Пылесос робот', 'С влажной уборкой', 'Пылесосы и уборочная техника', 'Екатеринбург', 30000, 6),
      ('iPhone 15 Pro 256 ГБ', 'Цвет натуральный титан', 'Телефоны и аксессуары', 'Екатеринбург', 98000, 7),
      ('Настольная лампа', 'Скидка 10% приветствуется', 'Освещение', 'Екатеринбург', 3500, 8),
      ('Ёлка искусственная', 'Макет в файле logo_final', 'Товары для праздника', 'Екатеринбург', 7000, 9)) x(t, d, c, g, b, o);
    set session_replication_role=origin`);
  const browser = await pw.chromium.launch();
  const state = p => p.evaluate(() => ({ note: document.querySelector('#catalogFixV164')?.textContent || '', fix: document.querySelector('#search').dataset.fixV164 || '',
    cards: [...document.querySelectorAll('#catalogRequests [data-wish-id] h3')].map(x => x.textContent.trim()).sort(), empty: document.querySelector('#catalogRequests .empty h3')?.textContent || '',
    summary: document.querySelector('#catalogFilterSummary')?.textContent || '', min: catalogFilterV2321.min, max: catalogFilterV2321.max, busy: !!document.querySelector('#catalogRequests [aria-busy="true"]') }));
  /* Дождаться покоя: полторы секунды подряд на экране ничего не меняется (пауза набора 0,6 с, ответ базы, перерисовка). */
  const calm = p => p.evaluate(() => new Promise(done => {
    let last = '', same = 0, left = 80;
    const tick = () => {
      const sig = [document.querySelector('#catalogFixV164')?.textContent, document.querySelector('#search').dataset.fixV164, document.querySelector('#catalogRequests').innerHTML.length, document.querySelector('#catalogFilterSummary')?.textContent].join('|');
      same = sig === last && !document.querySelector('#catalogRequests [aria-busy="true"]') ? same + 1 : 0; last = sig;
      if (same >= 6 || !--left) done(); else setTimeout(tick, 250);
    };
    tick();
  }));
  const ask = async (p, text) => { await p.fill('#search', text); await calm(p); return state(p); };
  const titles = list => list.map(x => x.replace(/\s+/g, ' ')).join(' | ');
  const count = st => Number((st.summary.match(/(\d+) желани/) || [])[1] ?? -1);
  try {
    for (const mode of ['все желания загружены', 'каталог больше страницы — поиск на сервере']) {
      if (mode !== 'все желания загружены') S.admin(`set session_replication_role=replica;
        insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,created_at)
        select ${q(buyer.id)}, 'Запас номер ' || g, 'Строка для объёма', 'Другое', 'Пермь', 500 + g, now()+interval '10 days', 'open', now() - ((100 + g) || ' minutes')::interval from generate_series(1, 60) g;
        set session_replication_role=origin`);
      const st = await S.openBrowser(browser, { origin, startAs: seller }), p = await st.open();
      await p.waitForSelector('#homeRequests .card', { timeout: 20000 });
      await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#catalogRequests [data-wish-id]', { timeout: 20000 }); await S.settle(p, 12000, 1200);
      const remote = await p.evaluate(() => remoteV138());
      check(`${mode}: режим поиска тот, что проверяем`, remote === (mode !== 'все желания загружены'), remote);
      const run = async (text, cards, note, extra = () => true) => {
        const r = await ask(p, text), ok = titles(r.cards) === titles([...cards].sort()) && r.note === note && count(r) === cards.length && !/загружено/.test(r.summary) && (cards.length ? !r.empty : r.empty === 'Совпадений нет') && extra(r);
        check(`${mode}: «${text}» → ${cards.length ? cards.length + ' шт.' : 'пусто'}${note ? ', подсказка' : ''}`, ok, r);
      };
      const none = '';
      /* верные запросы: ответ прежний, подсказки нет */
      await run('велосипед', ['Велосипед горный', 'Велосипед детский'], none);
      await run('Велосипед горный', ['Велосипед горный'], none);
      await run('кофемашина', ['Кофемашина рожковая'], none);
      await run('букет', ['Букет пионов', 'Букет роз'], none);
      await run('iphone 15', ['iPhone 15 Pro 256 ГБ'], none);
      await run('айфон', ['iPhone 15 Pro 256 ГБ'], none);
      await run('елка', ['Ёлка искусственная'], none);
      await run('велосипет', ['Велосипед горный', 'Велосипед детский'], none);
      /* опечатки в две буквы */
      await run('велосипида', ['Велосипед горный', 'Велосипед детский'], 'Показаны желания по запросу «велосипед» · Искать «велосипида»');
      await run('кофимашына', ['Кофемашина рожковая'], 'Показаны желания по запросу «кофемашина» · Искать «кофимашына»');
      await run('пылисоз робот', ['Пылесос робот'], 'Показаны желания по запросу «пылесос робот» · Искать «пылисоз робот»');
      /* чужая раскладка */
      await run('rjatvfibyf', ['Кофемашина рожковая'], 'Показаны желания по запросу «кофемашина» · Искать «rjatvfibyf»');
      await run(',ertn', ['Букет пионов', 'Букет роз'], 'Показаны желания по запросу «букет» · Искать «,ertn»');
      await run('шзрщту', ['iPhone 15 Pro 256 ГБ'], 'Показаны желания по запросу «iphone» · Искать «шзрщту»');
      /* цена из слов — в бюджет; ушёл запрос — бюджет вернулся */
      await run('букет до 4000', ['Букет пионов'], 'Показаны желания по запросу «букет» до 4 000 ₽ · Искать «букет до 4000»', r => r.max === '4000' && r.min === '');
      await run('велосипед от 10 тыс', ['Велосипед горный'], 'Показаны желания по запросу «велосипед» от 10 000 ₽ · Искать «велосипед от 10 тыс»', r => r.min === '10000' && r.max === '');
      /* чего не исправляем: модели и слова, на которые ничего не похоже */
      await run('iphone 16', [], none, r => r.max === '' && r.min === '');
      await run('самолёт', [], none);
      /* знаки — обычные символы */
      await run('%', ['Настольная лампа'], none);
      await run('_', ['Ёлка искусственная'], none);
      await run('__', [], none);
      /* отмена исправления одним касанием: показываем как набрано и больше не исправляем этот запрос */
      await ask(p, 'велосипида');
      await p.click('#catalogFixV164 button'); await S.settle(p, 6000, 900);
      const asIs = await state(p);
      check(`${mode}: «Искать как набрано» — пусто, подсказки нет, поле не тронуто`, !asIs.cards.length && asIs.empty === 'Совпадений нет' && !asIs.note && !asIs.fix && await p.inputValue('#search') === 'велосипида', asIs);
      await calm(p);
      check(`${mode}: отменённый запрос повторно не исправляется`, !(await state(p)).note);
      const back = await ask(p, '');
      check(`${mode}: пустой запрос — весь каталог, бюджет не задет`, back.cards.length >= 9 && !back.note && back.min === '' && back.max === '', { n: back.cards.length, note: back.note, min: back.min, max: back.max });
      check(`${mode}: ошибок страницы нет`, !st.pageErrors.length && !st.unhandled.length, st.pageErrors.concat(st.unhandled));
      await st.ctx.close();
    }
  } catch (e) { console.error(e); failed++; }
  finally {
    await browser.close(); server.close();
    S.admin(`set session_replication_role=replica; delete from public.requests where buyer_id = ${q(buyer.id)};
      update public.requests set is_hidden = false where id in (${parked.map(q).join(',') || 'null'}); set session_replication_role=origin`);
  }
  console.log(failed ? `catalog_tools_v164: не пройдено ${failed}` : 'catalog_tools_v164: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
