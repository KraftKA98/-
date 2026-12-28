// 164.3.117 — повторный аудит, пп. 5–8: о торгах все экраны говорят одно и то же; пока сервер не ответил, продавца никуда не зовём;
// подписи в строках каталога не обрезаются; статус не повторяется; автору — мягкая подсказка о расхождении названия и модели.
// Все люди и записи — синтетические, на стенде.
//   PORT=<порт> STAND_DB=<стенд> node supabase/tests/trade_state_v164_browser.cjs
const playwright = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8749), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + String(JSON.stringify(extra)).slice(0, 700)); } };
const until = (p, fn, arg, ms = 9000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const part = async (name, run) => { console.log('\n' + name); try { await run(); } catch (e) { check(name + ': сценарий дошёл до конца', false, e.message.split('\n')[0]); } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, wide = w => ({ viewport: { width: w, height: 900 } });
(async () => {
  const server = await S.serve(PORT), browser = await playwright.chromium.launch();
  const [buyer, seller, other] = ['b', 's', 'o'].map(k => S.addUser('trade' + k));
  const wish = (title, more = {}) => { S.admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); return S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, ${q(title)}, ${q(more.text || 'Нужен в хорошем состоянии')}, ${q(more.category || 'Электроника')}, 'Екатеринбург', 30000) returning id`).trim(); };
  const auction = r => S.rpc(buyer, 'hochu_auction_start_v244', { p_request_id: r, p_hours: 24, p_min_step: 500 });
  const over = r => S.admin(`update hochu_auction_private.auctions set starts_at = now() - interval '1 day', ends_at = now() - interval '1 minute' where request_id = ${q(r)}`);
  const plain = wish('Наушники для бега'), live = wish('Монитор для работы'), none = wish('Колонка для кухни'); [live, none].forEach(auction); over(none);
  /* gate: 'slow' — ответ о торгах придёт по разрешению; 'fail' — не придёт */
  const open = async (who, context, gate) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !context.isMobile, context });
    st.gate = gate; st.held = [];
    await st.ctx.route('**/rest/v1/rpc/hochu_auction_feed_v245', r => st.gate === 'fail' ? r.abort() : st.gate === 'slow' ? void st.held.push(r) : r.fallback());
    st.release = async () => { st.gate = ''; for (const r of st.held.splice(0)) await r.fallback(); };
    const p = await st.open('');
    await p.waitForFunction(w => typeof requests !== 'undefined' && requestsReadyV138 && (!w || (!!user && profile?.id === user.id)), !!who, { timeout: 30000 });
    return { st, p };
  };
  const card = (p, id, host = '.page.active') => p.evaluate(([id, host]) => { const c = document.querySelector(`${host} [data-wish-id="${id}"]`); return c && { text: c.innerText.replace(/\s+/g, ' '), offer: !!c.querySelector('[data-on-click^="quickV149("],[data-on-click^="openOffer("]') }; }, [id, host]);
  const scene = p => p.evaluate(() => document.querySelector('[data-live-v95]')?.innerText.replace(/\s+/g, ' ') || '');
  const catalog = async (p, id = none) => { await p.evaluate(() => navigate('catalog')); await p.waitForSelector(`#catalogRequests [data-wish-id="${id}"]`); };

  await part('ответ о торгах ещё не пришёл', async () => {
    const { st, p } = await open(null, PHONE, 'slow');
    await p.waitForSelector(`#homeRequests [data-wish-id="${none}"]`);
    await S.settle(p, 600); check('пока главную не листают, о торгах не спрашиваем: открытие одним запросом', !st.held.length, st.held.length);
    await p.evaluate(() => scrollTo(0, 40));
    for (let i = 0; i < 300 && !st.held.length; i++) await p.evaluate(() => new Promise(requestAnimationFrame));
    check('первое движение — запрос о торгах ушёл', st.held.length > 0, st.held.length);
    check('число предложений уже известно', await until(p, id => wishActivityV32.has(id), none));
    await S.settle(p, 600);
    for (const [name, id] of [['торги завершены', none], ['идут торги', live], ['без торгов', plain]]) { const c = await card(p, id); check(`главная, ${name}: «Будь первым» не показано`, c && !/первым/i.test(c.text), c); }
    check('сцена на главной не зовёт предлагать', await until(p, () => document.querySelector('[data-live-v95]')) && !/первым|Открыто для предложений|Ждёт предложений/i.test(await scene(p)), await scene(p));
    await catalog(p);
    let c = await card(p, none); check('каталог: кнопки «Предложить» нет, есть «Подробнее»', c && !c.offer && /Подробнее/.test(c.text), c);
    await st.release();
    check('ответ пришёл: в каталоге «Торги завершены»', await until(p, id => /Торги завершены/.test(document.querySelector(`#catalogRequests [data-wish-id="${id}"]`)?.innerText), none), await card(p, none));
    c = await card(p, plain); check('без торгов: «Предложить» на месте', c?.offer, c);
    await p.evaluate(() => navigate('home')); await S.settle(p, 700);
    const [a, b, d] = [await card(p, none), await card(p, live), await card(p, plain)];
    check('главная: «Торги завершены», «Идут торги» и «Будь первым» — каждому своё', /Торги завершены/.test(a.text) && !/первым/.test(a.text) && /Идут торги/.test(b.text) && !/первым/.test(b.text) && /Будь первым/.test(d.text), [a, b, d]);
    check('сцена на главной: торги завершены, ставок не было', await until(p, () => /Торги завершены.*Ставок не было/s.test(document.querySelector('[data-live-v95]')?.innerText)) && !/первым|Открыто для предложений/i.test(await scene(p)), await scene(p));
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
  });

  await part('о торгах узнать не удалось', async () => {
    const { st, p } = await open(other, wide(1280), 'fail');
    await catalog(p); check('ошибка получена', await until(p, () => !!auctionFeedError)); await S.settle(p, 500);
    let c = await card(p, none); check('никого не зовём предлагать', c && !c.offer && !/первым/i.test(c.text), c);
    st.gate = ''; await p.evaluate(() => loadAuctionFeed(true));
    check('следующий ответ всё исправляет', await until(p, ids => /Торги завершены/.test(document.querySelector(`#catalogRequests [data-wish-id="${ids[0]}"]`)?.innerText) && document.querySelector(`#catalogRequests [data-wish-id="${ids[1]}"] [data-on-click^="quickV149("]`), [none, plain]), [await card(p, none), await card(p, plain)]);
    await st.ctx.close();
  });

  await part('витрина для продавцов', async () => {
    const { st, p } = await open(null, PHONE, 'slow');
    await p.evaluate(() => openSellersV100()); await p.waitForSelector(`[data-s-wish-v100="${none}"]`);
    const text = id => p.evaluate(id => document.querySelector(`[data-s-wish-v100="${id}"]`)?.innerText.replace(/\s+/g, ' ') || '', id);
    await until(p, id => wishActivityV32.has(id), none); await S.settle(p, 500);
    check('пока ответа нет — без «Будь первым»', !/первым/.test(await text(none) + await text(plain)), [await text(none), await text(plain)]);
    await st.release();
    check('торги завершены — так и написано', await until(p, id => /Торги завершены/.test(document.querySelector(`[data-s-wish-v100="${id}"]`)?.innerText), none) && !/первым/.test(await text(none)), await text(none));
    check('без торгов — «Будь первым»', await until(p, id => /Будь первым/.test(document.querySelector(`[data-s-wish-v100="${id}"]`)?.innerText), plain), await text(plain));
    await st.ctx.close();
  });

  S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(plain)}, ${q(seller.id)}, 25000, 'Новый, гарантия год')`); // «seller» — уже продавец: у него в строке больше подписей
  await part('подписи не обрезаны', async () => {
    const quiet = wish('Проектор для дома');
    for (const [who, name, widths] of [[null, 'гость', [320, 390, 768, 1024, 1280, 1440, 1920]], [seller, 'продавец', [390, 1024, 1280, 1920]], [buyer, 'автор', [390, 1280]]]) {
      const { st, p } = await open(who, wide(1280), '');
      await catalog(p, quiet); await until(p, id => /Торги завершены|Ставок не было/.test(document.querySelector(`#catalogRequests [data-wish-id="${id}"]`)?.innerText), none);
      for (const w of widths) {
        await p.setViewportSize({ width: w, height: 900 }); await S.settle(p, 350);
        const bad = await p.evaluate(() => {
          const out = [], shown = e => e.checkVisibility?.({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2;
          for (const c of document.querySelectorAll('#catalogRequests [data-wish-id]')) {
            for (const e of [c, ...c.querySelectorAll('.feed-auction-badge,.feed-auction-badge *,.wtags-v152,.wtop-v152,.wtop-v152 *,.wslots-v152,.wloc-v152,.wacts-v152 .btn')])
              if (shown(e) && getComputedStyle(e).overflowX !== 'visible' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3)) out.push(`${e.className || e.tagName}: ${e.innerText.slice(0, 50)}`);
            /* строки карточки не заходят друг на друга */
            const box = ['.wloc-v152', '.wtop-v152', '.feed-auction-badge', '.wacts-v152'].map(s => c.querySelector(s)).filter(e => e && shown(e)).map(e => [e.className, e.getBoundingClientRect()]);
            for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { const [a, b] = [box[i][1], box[j][1]]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3) out.push(`${box[i][0]} на ${box[j][0]}`); }
          }
          if (document.documentElement.scrollWidth > innerWidth + 1) out.push('страница шире экрана');
          return out;
        });
        check(`${name}, ${w} px: ничего не обрезано и не наложено`, !bad.length, bad);
      }
      if (who === buyer) {
        const c = await card(p, none); check('автор: «Торги завершены» на карточке один раз', (c.text.match(/Торги завершены/g) || []).length === 1, c);
      }
      await st.ctx.close();
    }
  });

  await part('страница желания', async () => {
    const { st, p } = await open(other, PHONE, '');
    await p.evaluate(id => showRequest(id), none);
    check('итоги торгов загрузились', await until(p, () => /Итоги торгов/.test(document.querySelector('#modal [data-auction-panel]')?.textContent))); await S.settle(p, 400);
    const v = await p.evaluate(() => ({ text: document.getElementById('modal').textContent.replace(/\s+/g, ' '), meta: document.querySelector('#modal .ic-pin-v65')?.parentElement.textContent }));
    check('«Торги завершены» сказано один раз', (v.text.match(/Торги завершены/g) || []).length === 1, v.text.slice(0, 600));
    check('второго общего статуса «Активна» нет', !/Активна/.test(v.meta), v.meta);
    await st.ctx.close();
  });

  await part('название и модель у своего желания', async () => {
    const text = (b, m) => `В хорошем состоянии\n\nБренд / марка: ${b}\nМодель: ${m}`, category = 'Телефоны и аксессуары';
    const odd = wish('Айфон 13 на 128 гб', { category, text: text('Apple', 'iPhone 15 Pro') }), fine = wish('iPhone 15 Pro', { category, text: text('Apple', 'iPhone 15 Pro') });
    const was = S.admin(`select title || description from public.requests where id = ${q(odd)}`);
    const { st, p } = await open(buyer, PHONE, '');
    await p.evaluate(id => showRequest(id), odd);
    check('автору — спокойная подсказка', await until(p, () => /В названии — iPhone 13, а в характеристиках выбрано iPhone 15 Pro/.test(document.querySelector('#modal [data-wish-match-v164]')?.innerText)), await p.evaluate(() => document.querySelector('#modal [data-wish-match-v164]')?.innerText));
    await p.locator('#modal [data-action="wish-match-edit"]').click();
    check('кнопка открывает правку этого желания', await until(p, () => document.querySelector('#modal form [name=title]')?.value === 'Айфон 13 на 128 гб'));
    check('само желание не изменилось', was === S.admin(`select title || description from public.requests where id = ${q(odd)}`) && !st.writes.some(w => /requests/.test(w)), st.writes);
    await p.evaluate(id => { closeModal(); showRequest(id); }, fine); await S.settle(p, 900);
    check('совпадает — подсказки нет', !await p.evaluate(() => document.querySelector('#modal [data-wish-match-v164]')));
    check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    const g = await open(other, PHONE, ''); await g.p.evaluate(id => showRequest(id), odd); await S.settle(g.p, 900);
    check('чужому подсказка не показывается', !await g.p.evaluate(() => document.querySelector('#modal [data-wish-match-v164]')));
    await g.st.ctx.close();
  });

  await part('знаки шрифта', async () => { // п. 9: ₽ и стрелки — из нашего Manrope, а не из системного шрифта
    const { st, p } = await open(null, PHONE, '');
    const w = await p.evaluate(async () => { await Promise.all([400, 750].map(x => document.fonts.load(x + ' 16px Manrope', '₽→←≈Ёё№«»—'))); const c = document.createElement('canvas').getContext('2d'); return [400, 750].flatMap(x => ['₽', '→'].map(s => { c.font = `${x} 100px Manrope, monospace`; const own = c.measureText(s).width; c.font = `${x} 100px monospace`; return [x, s, +own.toFixed(1), +c.measureText(s).width.toFixed(1)]; })); });
    check('рубль: ширина как в Manrope, при 400 и 750 — разная', Math.abs(w[0][2] - 67) < .6 && Math.abs(w[2][2] - 68.7) < .6, w);
    check('стрелка не из запасного шрифта', w[1][2] !== w[1][3] && w[3][2] !== w[3][3], w);
    await st.ctx.close();
  });

  await part('меню и выбор cookie, двойное нажатие в окне вопроса', async () => { // пп. 14, 15
    const who = S.addUser('ts_menu' + Date.now() % 1e6), { st, p } = await open(who, { viewport: { width: 1366, height: 850 } }, '');
    await p.evaluate(() => navigate('catalog')); await p.waitForSelector('#workNav:not([hidden]) .btn'); await p.evaluate(() => { document.documentElement.removeAttribute('data-gimmi-cookie-hide'); document.querySelector('.g-cookie-choice')?.removeAttribute('hidden'); }); // стенд отвечает на выбор cookie заранее
    for (const width of [1280, 1366, 1920]) {
      await p.setViewportSize({ width, height: 850 });
      const r = await p.evaluate(() => { const box = e => e.getBoundingClientRect(), c = document.querySelector('.g-cookie-choice'), n = document.querySelector('#workNav'); return { shown: !!c && c.checkVisibility(), cookie: c && Math.round(box(c).left), right: c && Math.round(box(c).right), nav: Math.round(box(n).right), page: document.documentElement.clientWidth }; });
      check(`${width}: боковое меню не закрывает текст о cookie`, r.shown && r.cookie >= r.nav && r.right <= r.page, r);
    }
    await p.setViewportSize({ width: 320, height: 800 });
    for (const [page, sel] of [['meet', '#meet .meet-filters-v101'], ['inbox', '#dmSearchV238'], ['activity', '#activity .activity-tabs-v34']]) {
      await p.evaluate(x => navigate(x), page); await p.waitForSelector(sel); await S.settle(p, 4000, 300);
      const r = await p.evaluate(() => ({ page: document.documentElement.scrollWidth, tabs: [...document.querySelectorAll('.page.active .tab')].filter(t => t.offsetWidth && t.scrollWidth > t.clientWidth + 1).map(t => t.innerText) }));
      check(`320: «${page}» не шире экрана, вкладки целиком`, r.page <= 320 && !r.tabs.length, r);
    }
    await p.setViewportSize({ width: 1366, height: 850 });
    const twice = async () => { await p.evaluate(() => { document.getElementById('tsUnder')?.remove(); const b = document.createElement('button'); b.id = 'tsUnder'; b.style.cssText = 'position:fixed;inset:0;z-index:99999'; b.onclick = () => { window.under = (window.under || 0) + 1; if (!document.querySelector('dialog.g-ask')) gimmiCore.ask({ title: 'Как тебя называть?' }).then(v => { window.said = v; }); }; window.said = 'ждём'; window.under = 0; document.body.append(b); });
      const at = await p.evaluate(() => new Promise(done => { const probe = gimmiCore.ask({ title: 'Как тебя называть?' }), d = document.querySelector('dialog.g-ask'), b = d.querySelector('[value=cancel]').getBoundingClientRect(); done([b.x + b.width / 2, b.y + b.height / 2]); d.close('cancel'); void probe; }));
      await p.waitForFunction(() => !document.querySelector('dialog.g-ask')); return at; };
    const [x, y] = await twice();
    await p.mouse.dblclick(x, y);
    check('второе нажатие не отвечает «Отмена» за человека: окно открыто', await p.evaluate(() => !!document.querySelector('dialog.g-ask[open]') && window.said === 'ждём'));
    await p.fill('dialog.g-ask input', 'Анна'); await p.dblclick('dialog.g-ask [value=ok]'); await p.waitForFunction(() => window.said !== 'ждём', null, { timeout: 5000 }).catch(() => {}); // ответ приходит следующим шагом после закрытия окна
    check('после ответа второе нажатие не попадает в форму под окном', await p.evaluate(() => window.said === 'Анна' && window.under === 1), await p.evaluate(() => [window.said, window.under]));
    await st.ctx.close();
  });

  await browser.close(); server.close?.();
  console.log(`\nИтог: ${pass} прошло, ${fail} не прошло`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
