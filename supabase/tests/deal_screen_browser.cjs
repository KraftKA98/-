// ГИММИ (новый аудит, экран сделки) на закрытом стенде, Chromium:
//  · п. 460: сверху вещь (название, цена из базы, вторая сторона), под ней карточка «сейчас» с главной кнопкой на первом
//    экране, «Чат» один; остальное — строки; прежние действия — не глубже одного нажатия; 390 и 320 px, обе стороны, все этапы;
//  · п. 468: дата двумя нажатиями (день и время кнопками), согласие одним — прямо в сделке; дата названа в уведомлении;
//    у закрытой сделки дату не предлагаем;
//  · п. 519: место встречи видно второй стороне; «Добавить в календарь» — файл с вещью, временем и местом, без имён;
//  · п. 481: «Проведи, чтобы завершить»: отпустил на середине — в базе ничего не изменилось; клавиатура — два Enter;
//    окна браузера нет; то же окно просит оценку с готовыми метками;
//  · аудит 119, п. 817: «Как передать товар» — один вопрос, ответ виден второй стороне, до её согласия подготовки нет;
//  · аудит 119, п. 818: перенос даты — было, стало, причина; до ответа действует прежняя, после отказа — остаётся;
//  · аудит 119, пп. 809, 820, 846: сообщение в споре и решение ведут прямо в спор; плашка с решением — до конца сделки; модератору — в очередь;
//  · п. 482: причина отмены одним нажатием, у сторон свои списки, «Другое» требует слов, кнопка отмены красная.
// Запуск: STAND_DB=<стенд> node supabase/tests/deal_screen_browser.cjs [папка для снимков]
const fs = require('fs');
const pw = require('playwright');
const S = require('./stand.cjs');
const D = require('./deal_screen_lib.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 8767), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
const ONLY = process.env.ONLY || ''; // одна часть при отладке: ONLY=481
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (page, sel = '.overlay.show #modal') => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const see = (page, re, sel = '.overlay.show #modal') => until(page, ([s, r]) => new RegExp(r).test(document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || ''), [sel, re.source]);
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const wish = (b, title, category = 'Электроника') => { calm(); return S.runAs(b, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(b.id)}, ${q(title)}, '', ${q(category)}, 'Екатеринбург', 60000) returning id`); };
const offer = (s, w, price, words = 'Новое, в упаковке') => { calm(); return S.runAs(s, `insert into public.offers (request_id, seller_id, price, description) values (${q(w)}, ${q(s.id)}, ${price}, ${q(words)}) returning id`); };
const pick = (b, o) => { calm(); S.runAs(b, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`); return admin(`select id from public.deals where offer_id = ${q(o)}`); };
const step = (who, d, name, extra = {}) => { calm(); return S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d, step: name, revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(d)}`)), ...extra } }); };
const deal = (b, s, title, to = 'selected', price = 4680, words) => {
  const w = wish(b, title), o = offer(s, w, price, words), d = pick(b, o);
  if (to !== 'selected') { step(b, d, 'agree'); step(s, d, 'agree'); }
  if (to === 'shipped' || to === 'completed') step(s, d, 'shipped');
  if (to === 'completed') step(b, d, 'received');
  if (to === 'cancelled') step(s, d, 'cancel', { reason: 'Товар закончился' });
  return { w, o, d };
};
const drain = () => admin('select gimmi_outbox.drain()');
const ms = (col, d) => Number(admin(`select (extract(epoch from ${col}) * 1000)::bigint from hochu_guidance_private.schedule where deal_id = ${q(d)}`)); // момент даты в миллисекундах
const stageOf = d => admin(`select f.stage || ':' || x.status from public.deals x join hochu_workspace_private.flow f on f.deal_id = x.id where x.id = ${q(d)}`);
/* Всё, что могло измениться по сделке: незаконченный жест не должен оставить следа. */
const trace = d => admin(`select md5(concat_ws('|', (select x::text from public.deals x where x.id = ${q(d)}), (select f::text from hochu_workspace_private.flow f where f.deal_id = ${q(d)}),
  (select string_agg(e::text, ';' order by e.id) from hochu_workspace_private.events e where e.deal_id = ${q(d)}), (select count(*) from public.seller_reviews), (select count(*) from public.notifications)))`);
const openDeal = async (page, d) => { await page.evaluate(id => { closeModal(); openDealFlow(id); }, d); return until(page, () => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36')); };
const enter = async (browser, who, desktop = false, extra = {}) => { const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop, ...extra }), page = await st.open(''); page.setDefaultTimeout(12000); await page.waitForFunction(() => !!user && !!profile); return { ...st, page }; };
const part = name => (ONLY && !name.includes(ONLY) ? false : (console.log(name), true));
const clean = (...list) => list.flatMap(st => [...st.errors, ...st.pageErrors]);
/* Что видно в окне сделки без прокрутки. */
const look = page => page.evaluate(() => {
  const m = document.querySelector('.overlay.show #modal'), p = m.querySelector('#dealFlowPanel'), k = [...p.children], now = p.querySelector('.deal-next-v36');
  const vis = e => e.checkVisibility(), r = e => e.getBoundingClientRect(), main = [...now.querySelectorAll('.btn')].find(vis), cap = now.querySelector('.g-deal-stage');
  return { first: k[0].className, second: k[1].className, thing: k[0].innerText.replace(/\s+/g, ' '), main: main ? main.innerText.trim() : '', mainBottom: main ? Math.round(r(main).bottom) : 0, view: innerHeight,
    dark: [...now.querySelectorAll('.btn')].filter(e => vis(e) && getComputedStyle(e).backgroundImage !== 'none').map(e => e.innerText.trim()), chats: [...p.querySelectorAll('button')].filter(b => vis(b) && /чат|переписк|связаться|написать/i.test(b.innerText)).length, wide: m.scrollWidth - m.clientWidth, height: m.scrollHeight,
    rows: [...p.querySelectorAll('details.g-deal-row > summary')].filter(vis).map(s => s.firstElementChild.textContent).join('|'),
    out: [...p.querySelectorAll('.btn, summary, .g-deal-thing')].filter(vis).filter(e => r(e).right > r(m).right + 1 || r(e).left < r(m).left - 1).length, caption: cap ? Math.round(r(cap).height) : 0,
    pic: !!p.querySelector('.g-deal-pic svg, .g-deal-pic img') };
});

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    /* У каждой части своя пара: покупатель публикует не больше десяти желаний в сутки. */
    const n = Date.now() % 1e6, pair = tag => {
      const A = S.addUser('ds_a' + tag + n), B = S.addUser('ds_b' + tag + n);
      admin(`update auth.users set created_at = now() - interval '90 days' where id in (${q(A.id)}, ${q(B.id)})`);
      force(`update public.profiles set display_name = 'Анна' where id = ${q(A.id)}; update public.profiles set display_name = 'Магазин Кроха' where id = ${q(B.id)}`);
      return [A, B];
    };

    if (part('п. 460. Вещь и шаг сверху, остальное — строками')) {
      const [A, B] = pair(460);
      const STAGES = ['selected', 'agreed', 'shipped', 'completed', 'cancelled'], ds = {};
      for (const to of STAGES) ds[to] = deal(A, B, 'Автокресло детское ' + to, to);
      drain();
      for (const [who, role, peer] of [[A, 'покупатель', 'Продавец: Магазин Кроха'], [B, 'продавец', 'Покупатель: Анна']]) {
        const st = await enter(browser, who), page = st.page;
        const pale = []; // аудит 116, п. 647: следующий шаг — единственная тёмная кнопка; ждём вторую сторону — тёмных нет
        for (const width of [390, 320]) {
          await page.setViewportSize({ width, height: width === 390 ? 664 : 568 });
          const bad = [], sizes = [];
          for (const to of STAGES) {
            await openDeal(page, ds[to].d); await S.settle(page, 2500, 300);
            const v = await look(page), price = Number(admin(`select offer_price from public.deals where id = ${q(ds[to].d)}`)).toLocaleString('ru-RU') + ' ₽';
            sizes.push(to + ' ' + v.height);
            const mine = !(to === 'cancelled' || (role === 'продавец' && to === 'shipped'));
            if (v.dark.length > 1 || (mine && v.dark[0] !== v.main)) pale.push([to, width, v.dark, v.main]);
            const ok = /g-deal-thing/.test(v.first) && /deal-next-v36/.test(v.second) && v.thing.includes('Автокресло детское ' + to) && v.thing.replace(/\s/g, ' ').includes(price.replace(/\s/g, ' ')) && v.thing.includes(peer) && v.pic
              && v.main && v.mainBottom > 0 && v.mainBottom <= v.view && v.chats === 1 && v.wide <= 0 && v.out === 0 && v.caption <= 44 && /^Условия\|Передача\|Чеки и гарантия\|История\|Что-то не так$/.test(v.rows);
            if (!ok) bad.push([to, v]);
            if (SHOTS && width === 390) await shot(page, `460-${role === 'покупатель' ? 'buyer' : 'seller'}-${to}`);
          }
          check(`${role}, ${width} px: на всех этапах вещь и главная кнопка без прокрутки, «Чат» один, пять строк, ничего не выходит за окно`, !bad.length, bad[0]);
          console.log(`      высота окна, ${role}, ${width} px: ${sizes.join(', ')}`);
        }
        await openDeal(page, ds.selected.d); const own = await page.evaluate(() => document.querySelector('.overlay.show [data-deal-row="terms"] summary small').textContent);
        check(`${role}: п. 660 — о себе «Ты ещё не подтвердил условия», а не в третьем лице`, own === `Ты ещё не подтвердил условия, ${role === 'покупатель' ? 'продавец' : 'покупатель'} ещё не подтвердил`, own);
        check(`${role}: п. 647 — тёмная кнопка одна, и это следующий шаг`, !pale.length, pale);
        check(`${role}: ошибок на странице нет`, !clean(st).length, clean(st));
        await st.ctx.close();
      }
      /* Прежние действия — не глубже одного нажатия: раскрыл строку — действие на месте. */
      const st = await enter(browser, A), page = st.page;
      await openDeal(page, ds.agreed.d);
      check('карточка «сейчас»: чей шаг и одна фраза, полоска с подписью текущего этапа и следующего, «Получил», «Чат» и «Дата»',
        await see(page, /^\s*Продавец готовит заказ Шаг продавца Этап 2 из 6: Цена согласована, доставку решите в чате · дальше — подготовка Продавец ещё не отметил передачу\. Если всё уже у тебя, ждать отметку не нужно\. Получил — завершить сделку Чат Дата\s*$/, '.overlay.show .deal-next-v36')
        && await page.evaluate(() => document.querySelectorAll('.overlay.show .g-deal-steps li').length === 6 && document.querySelectorAll('.overlay.show .g-deal-steps li.done').length === 1
          && !document.querySelector('.overlay.show .g-deal-steps').hasAttribute('role') && document.querySelector('.overlay.show .g-deal-stage').textContent.startsWith('Этап 2 из 6: Цена согласована') && document.querySelector('.overlay.show .g-deal-stage .sr-only').offsetWidth === 1), await text(page, '.overlay.show .deal-next-v36'));
      await D.rows(page); await S.settle(page, 4000, 400);
      const inside = await page.evaluate(() => {
        const row = name => document.querySelector(`.overlay.show [data-deal-row="${name}"]`), t = name => row(name).innerText.replace(/\s+/g, ' ');
        return { terms: t('terms'), handover: t('handover'), docs: t('docs'), history: t('history'), trouble: t('trouble'),
          help: !!row('trouble').querySelector('[data-deal-help-v123]'), loaded: !!row('terms').querySelector('[data-deal-terms-v122][data-loaded-v122]'), single: document.querySelectorAll('.overlay.show [data-deal-help-v123]').length };
      });
      check('«Условия»: условия сделки и история цены', inside.loaded && /История условий и цены/.test(inside.terms) && /напрямую между участниками/.test(inside.terms) && !/Загружаем/.test(inside.terms), inside.terms);
      check('«Передача»: способ получения, дата и город', /Способ получения.*Согласованная дата.*Город/.test(inside.handover) && !/Переписка|Предложить дату/.test(inside.handover), inside.handover);
      check('«Чеки и гарантия» читаются, когда строку раскрыли', await until(page, () => { const b = document.querySelector('.overlay.show [data-deal-docs-v151]'); return !!b.dataset.asked && !/Загрузка…|не загрузился/.test(b.textContent) && b.children.length > 0; }), await text(page, '.overlay.show [data-deal-row="docs"]'));
      await page.evaluate(() => document.querySelector('.overlay.show [data-action="deal-open"]').click()); await until(page, () => !document.querySelector('.overlay.show #dealFlowPanel.loader') && !!document.querySelector('.overlay.show .deal-next-v36'));
      check('после «Обновить» раскрытые строки остаются раскрытыми', await page.evaluate(() => document.querySelectorAll('.overlay.show details.g-deal-row[open]').length === 5));
      check('«История»: этапы и «Обновить»', /Продавец выбран/.test(inside.history) && /Согласие с условиями/.test(inside.history) && /Условия согласованы/.test(inside.history) && /Обновить$/.test(inside.history.trim()), inside.history);
      check('«Что-то не так»: спор, помощь и отмена', /Спор по сделке.*Помощь по сделке.*Отменить сделку/.test(inside.trouble) && inside.help && inside.single === 1, inside.trouble);
      await shot(page, '460-rows-open');
      await page.click('.overlay.show .g-deal-thing');
      check('нажатие на вещь открывает желание', await until(page, id => viewCurrentV50?.key === 'request:' + id, ds.agreed.w), await page.evaluate(() => viewCurrentV50?.key));
      /* Чужая разметка в названии остаётся текстом. */
      const bold = deal(A, B, 'Кресло <b>жирное</b> <img src=x>', 'selected');
      await page.evaluate(() => refreshAll()); await openDeal(page, bold.d);
      check('значки разметки в названии — обычный текст', await page.evaluate(() => { const t = document.querySelector('.overlay.show .g-deal-thing .g-deal-what > b'); return t.textContent === 'Кресло <b>жирное</b> <img src=x>' && !t.querySelector('b, img'); }), await text(page, '.overlay.show .g-deal-thing'));
      check('460: ошибок на странице нет', !clean(st).length, clean(st));
      await st.ctx.close();
      if (SHOTS) for (const [width, scheme] of [[1280, 'light'], [390, 'dark'], [1280, 'dark']]) {
        const v = await enter(browser, A, width > 600, { context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } });
        await openDeal(v.page, ds.agreed.d); await shot(v.page, `460-buyer-agreed-${width}-${scheme}`); await v.ctx.close();
      }
    }

    const DAY = '\\d+ [а-я]+(?: \\d{4} г\\.)?', re = (t, f) => new RegExp(t.replace(/DAY/g, DAY), f); // «27 декабря»; под Новый год — с годом
    const noticeGo = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show button')].find(b => /Открыть (этапы сделки|сделку)/.test(b.textContent))?.click());

    if (part('п. 802. Сделка открывается каждый раз, её строки работают')) {
      const [A, B] = pair(802), x = deal(A, B, 'Стол письменный', 'agreed');
      const gone = page => page.evaluate(() => /Сделка недоступна/.test(document.body.innerText));
      for (const [who, role, desktop] of [[A, 'покупатель', false], [B, 'продавец', true]]) {
        const st = await enter(browser, who, desktop), page = st.page, row = `#activityContent [data-action="my-deal"][data-id="${x.d}"]`;
        await page.evaluate(() => { navigate('activity'); setActivityV34('deals'); });
        let times = 0;
        for (let i = 0; i < 3; i++) {
          await page.waitForSelector(row); await page.click(row);
          if (await until(page, id => document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36') && document.getElementById('dealFlowPanel').dataset.deal === id, x.d)) times++;
          await page.evaluate(() => closeModal()); await until(page, () => !document.querySelector('.overlay.show'));
        }
        check(`${role}: из «Моих дел» сделка открылась три раза подряд`, times === 3, times);
        await st.ctx.close();
        /* По ссылке: строки раскрываем, когда всё, что грузится следом (в том числе «Мои дела»), уже пришло. */
        const by = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop }), p = await by.open('?deal=' + x.d); p.setDefaultTimeout(12000);
        await p.waitForSelector('.overlay.show #dealFlowPanel .deal-next-v36'); await until(p, () => !!window.gimmiOffers); await S.settle(p, 6000, 600);
        const bad = [];
        for (const name of ['terms', 'handover', 'docs', 'history', 'trouble']) {
          await p.click(`.overlay.show [data-deal-row="${name}"] > summary`);
          if (!(await until(p, n => document.querySelector(`.overlay.show [data-deal-row="${n}"]`).open, name)) || await gone(p)) bad.push(name);
        }
        const docs = await until(p, () => { const b = document.querySelector('.overlay.show [data-deal-docs-v151]'); return !!b.dataset.asked && b.children.length > 0 && !/Загрузка…/.test(b.textContent); });
        await S.settle(p, 2500, 400);
        check(`${role}, сделка по ссылке: пять строк раскрылись, «Сделка недоступна» нет, чеки загрузились`, !bad.length && docs && !(await gone(p)), { bad, docs });
        await shot(p, `802-link-${desktop ? 'seller' : 'buyer'}`);
        check(`${role}: ошибок на странице нет`, !clean(by).length, clean(by));
        await by.ctx.close();
      }
    }

    if (part('п. 468. Дата: два нажатия и одно')) {
      const [A, B] = pair(468);
      const x = deal(A, B, 'Кофемашина рожковая', 'agreed'); drain();
      const sel = await enter(browser, B), sp = sel.page, buy = await enter(browser, A), bp = buy.page;
      await openDeal(sp, x.d);
      await sp.click('.overlay.show .deal-next-v36 [data-action="deal-date"]'); // нажатие 1
      check('кнопка предложения видна без прокрутки (390 px)', await until(sp, () => { const b = document.querySelector('.overlay.show [data-date-submit]'); return !!b && b.getBoundingClientRect().bottom <= innerHeight; }), await sp.evaluate(() => [document.querySelector('.overlay.show [data-date-submit]')?.getBoundingClientRect().bottom, innerHeight]));
      check('окно даты: шесть дней и готовые часы, кнопка называет итог', await until(sp, r => new RegExp(r).test(document.querySelector('.overlay.show [data-date-submit]')?.textContent || ''), re('^Предложить завтра, DAY, 18:00$').source)
        && await sp.evaluate(() => document.querySelectorAll('.overlay.show [data-date-day]').length === 6 && document.querySelectorAll('.overlay.show [data-date-time]').length === 6 && document.querySelector('.overlay.show .g-date-other').hidden), await text(sp));
      // A repeated visit must not take the reader back to an already visited date form.
      for (let i = 0; i < 2; i++) {
        await sp.click('.overlay.show [data-date-panel] [data-action="deal-open"]');
        await until(sp, () => !!document.querySelector('.overlay.show #dealFlowPanel [data-action="deal-date"]'));
        await sp.click('.overlay.show [data-action="deal-date"]');
        check('повторно открытая дата: кнопка подписана', await until(sp, () => /Предложить завтра,.*18:00/.test(document.querySelector('.overlay.show [data-date-submit]')?.textContent || '')));
      }
      await sp.click('.overlay.show [data-date-panel] [data-action="deal-open"]');
      await until(sp, () => !!document.querySelector('.overlay.show #dealFlowPanel'));
      await sp.click('.overlay.show .back-arrow-v50');
      check('после повторных переходов в дату: стрелка закрывает сделку', await until(sp, () => !document.querySelector('.overlay.show')));
      await openDeal(sp, x.d);
      await sp.click('.overlay.show [data-action="deal-date"]');
      await until(sp, () => !!document.querySelector('.overlay.show [data-date-submit]'));
      await shot(sp, '468-form-390');
      await sp.click('.overlay.show [data-date-submit]'); // нажатие 2
      const want = await sp.evaluate(() => { const d = new Date(Date.now() + 864e5); d.setHours(18, 0, 0, 0); return d.toISOString(); });
      check('два нажатия — дата предложена: завтра, 18:00 по часам продавца', await until(sp, () => !!document.querySelector('.overlay.show #dealFlowPanel [data-deal-date="sent"]'))
        && ms('proposal_at', x.d) === Date.parse(want), [want, ms('proposal_at', x.d)]);
      check('продавец видит своё предложение в сделке', await see(sp, re('Ты предложил дату — ждём ответа Завтра, DAY, 18:00'), '.overlay.show .deal-next-v36'), await text(sp, '.overlay.show .deal-next-v36'));
      drain();
      const note = admin(`select body from public.notifications where recipient_id = ${q(A.id)} and title = 'Срок сделки · предложена дата' order by created_at desc limit 1`);
      check('уведомление называет дату', /^Вторая сторона предлагает \d+ [а-я]+, 18:00 \(МСК\+2\)\. Открой сделку: согласиться можно одним нажатием\.$/.test(note), note);
      await bp.evaluate(async () => { await refreshAll(); openNotifications(); });
      check('в колокольчике — та же дата и вход в сделку', await until(bp, () => /предложена дата.*Вторая сторона предлагает \d+ [а-я]+, 18:00/s.test(document.querySelector('.overlay.show')?.textContent || '') && [...document.querySelectorAll('.overlay.show button')].some(b => /Открыть (этапы сделки|сделку)/.test(b.textContent))), await text(bp, '.overlay.show'));
      await noticeGo(bp); await until(bp, () => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36'));
      check('в сделке дата названа крупно, рядом «Подходит»', await see(bp, re('Продавец предлагает дату Завтра, DAY, 18:00.*Подходит.*Другая дата'), '.overlay.show .deal-next-v36 [data-deal-date="ask"]'), await text(bp, '.overlay.show .deal-next-v36'));
      await shot(bp, '468-ask-390');
      await bp.click('.overlay.show [data-action="deal-date-ok"]'); // одно нажатие
      check('одно нажатие — дата согласована', await until(bp, () => !!document.querySelector('.overlay.show #dealFlowPanel [data-deal-date="set"]')) && ms('agreed_at', x.d) === Date.parse(want)
        && admin(`select proposal_at is null from hochu_guidance_private.schedule where deal_id = ${q(x.d)}`) === 't', await text(bp, '.overlay.show .deal-next-v36'));
      check('продавцу: «Договорились» с датой', /^Договорились: \d+ [а-я]+, 18:00 \(МСК\+2\)\. Напомним за сутки\.$/.test(admin(`select body from public.notifications where recipient_id = ${q(B.id)} and title = 'Срок сделки · дата согласована' order by created_at desc limit 1`)));
      await shot(bp, '468-set-390');
      /* Свой день и время кнопками; «Другое» — прежнее поле; перенос требует причину. */
      await bp.click('.overlay.show .deal-next-v36 [data-action="deal-date"]'); await until(bp, () => !!document.querySelector('.overlay.show [data-date-form]'));
      await bp.click('.overlay.show [data-date-day="3"]'); await bp.click('.overlay.show [data-date-time="12:00"]');
      const named = await bp.evaluate(() => { const d = new Date(Date.now() + 3 * 864e5); d.setHours(12, 0, 0, 0); return [document.querySelector('.overlay.show [data-date-submit]').textContent, 'Предложить ' + scheduleDateV32(d), d.toLocaleDateString('ru-RU', { weekday: 'short' })]; });
      check('день и время — двумя нажатиями, кнопка называет выбранное', named[0] === named[1] && named[0].startsWith('Предложить ' + named[2] + ', ') && named[0].endsWith(', 12:00') && await bp.evaluate(() => document.querySelector('.overlay.show [data-date-day="3"]').getAttribute('aria-pressed') === 'true' && document.querySelector('.overlay.show [data-date-day="1"]').getAttribute('aria-pressed') === 'false'), named);
      await bp.click('.overlay.show [data-date-time="other"]');
      check('«Другое» открывает прежнее поле', await bp.evaluate(() => { const f = document.querySelector('.overlay.show [data-date-form]'); return !f.querySelector('.g-date-other').hidden && f.elements.at.type === 'datetime-local' && f.elements.at.required && /^Предложить дату$/.test(f.querySelector('[data-date-submit]').textContent); }));
      check('перенос согласованной даты требует причину; отказ, задержка и история на месте', await bp.evaluate(() => { const f = document.querySelector('.overlay.show [data-date-form]'); return f.elements.note.required && f.elements.note.minLength === 4; })
        && await see(bp, /Договорились.*Перенести.*Причина переноса.*Сообщить о задержке.*История согласования/), await text(bp));
      await bp.evaluate(() => { for (const d of document.querySelectorAll('.overlay.show [data-date-panel] details')) d.open = true; });
      check('история согласования: кто и что предложил', await see(bp, /Предложена дата · Вторая сторона/) && await see(bp, /Дата согласована · Ты/), await text(bp));
      await shot(bp, '468-move-390');
      /* У завершённой и отменённой сделки дату не предлагаем. */
      const done = deal(A, B, 'Кофемолка ручная', 'completed'), off = deal(A, B, 'Чайник заварочный', 'cancelled');
      await bp.evaluate(() => refreshAll());
      for (const [name, z] of [['завершённая', done], ['отменённая', off]]) {
        await openDeal(bp, z.d);
        const none = await bp.evaluate(() => !document.querySelector('.overlay.show #dealFlowPanel :is([data-action="deal-date"], [data-action="deal-date-ok"], [data-action="deal-calendar"])'));
        await bp.evaluate(id => openDealScheduleV32(id), z.d);
        check(`${name} сделка: кнопки даты нет, в окне даты — только история`, none && await see(bp, /новую дату не предлагаем.*История согласования/) && await bp.evaluate(() => !document.querySelector('.overlay.show [data-date-form]')), await text(bp));
        await bp.evaluate(id => { closeModal(); openChat(id); }, z.o);
        check(`${name} сделка: и в переписке есть «Сделка и история», а «Дата передачи» не зовёт`, await until(bp, () => [...document.querySelectorAll('.overlay.show button')].some(b => /Сделка и история/.test(b.textContent))) && await bp.evaluate(() => !document.querySelector('.overlay.show [data-on-click^="openDealScheduleV32("]')), await text(bp));
      }
      check('468: ошибок на страницах нет', !clean(sel, buy).length, clean(sel, buy));
      await sel.ctx.close(); await buy.ctx.close();
    }

    if (part('п. 519. Место встречи и календарь')) {
      const [A, B] = pair(519);
      const x = deal(A, B, 'Велосипед детский', 'agreed'); drain();
      const sel = await enter(browser, B), sp = sel.page, buy = await enter(browser, A), bp = buy.page;
      await sp.evaluate(id => openDealScheduleV32(id), x.d); await until(sp, () => !!document.querySelector('.overlay.show [data-date-form]'));
      check('в окне даты: «Где встречаемся?», совет про людное место и «Адрес квартиры не пиши»', await see(sp, /Где встречаемся\?.*Адрес квартиры не пиши\. Место увидите только вы двое\..*Встречайся в людном месте и проверь вещь до оплаты\./), await text(sp));
      await sp.fill('.overlay.show [data-date-form] [name=place]', 'вход в ТЦ «Гринвич», у фонтана');
      await sp.click('.overlay.show [data-date-form] .g-date-more > summary'); await sp.fill('.overlay.show [data-date-form] [name=note]', 'Буду с коробкой');
      await sp.click('.overlay.show [data-date-submit]'); await until(sp, () => !!document.querySelector('.overlay.show #dealFlowPanel [data-deal-date="sent"]'));
      check('место — первая строка комментария, база не меняется', admin(`select note from hochu_guidance_private.events where deal_id = ${q(x.d)} order by id desc limit 1`) === 'Место: вход в ТЦ «Гринвич», у фонтана\nБуду с коробкой');
      await bp.evaluate(() => refreshAll()); await openDeal(bp, x.d);
      const doing = () => bp.evaluate(() => (document.getElementById('tasksNavV164').textContent || '0').trim()), asked650 = await until(bp, () => Number(document.getElementById('tasksNavV164').textContent) > 0) && await doing();
      check('покупатель видит место рядом с датой', await see(bp, re('Продавец предлагает дату Завтра, DAY, 18:00 Место: вход в ТЦ «Гринвич», у фонтана'), '.overlay.show .deal-next-v36'), await text(bp, '.overlay.show .deal-next-v36'));
      check('в уведомлениях места нет', !/Гринвич/.test(admin(`select coalesce(string_agg(body, ' '), '') from public.notifications`)));
      await bp.click('.overlay.show [data-action="deal-date-ok"]'); await until(bp, () => !!document.querySelector('.overlay.show #dealFlowPanel [data-deal-date="set"]'));
      check('после согласия: встреча с местом и «Добавить в календарь»', await see(bp, re('Встреча Завтра, DAY, 18:00 Место: вход в ТЦ «Гринвич», у фонтана.*Добавить в календарь'), '.overlay.show .deal-next-v36'), await text(bp, '.overlay.show .deal-next-v36'));
      await shot(bp, '519-set-390');
      const [file] = await Promise.all([bp.waitForEvent('download', { timeout: 12000 }), bp.click('.overlay.show [data-action="deal-calendar"]')]);
      const ics = fs.readFileSync(await file.path(), 'utf8'), at = new Date(ms('agreed_at', x.d)).toISOString().replace(/[-:]|\.\d{3}/g, '');
      check('файл календаря: вещь, время и место', file.suggestedFilename() === 'gimmi-vstrecha.ics' && /^BEGIN:VCALENDAR\r\n/.test(ics) && ics.includes('SUMMARY:ГИММИ: Велосипед детский\r\n') && ics.includes('DTSTART:' + at + '\r\n') && ics.includes('LOCATION:вход в ТЦ «Гринвич»\\, у фонтана\r\n') && /END:VCALENDAR\r\n$/.test(ics), ics);
      check('в файле нет имён, почты и телефонов сторон', !/Анна|Кроха|@test\.local|\+7|ATTENDEE|ORGANIZER/.test(ics), ics);
      await sp.evaluate(() => refreshAll()); await sp.evaluate(id => openDealScheduleV32(id), x.d);
      check('продавец в окне даты: место и календарь', await see(sp, re('Договорились Завтра, DAY, 18:00 Место: вход в ТЦ «Гринвич», у фонтана.*Добавить в календарь')), await text(sp));
      await shot(sp, '519-window-390');
      /* Аудит 116, п. 650: ответил в самой сделке — дела о дате нет ни в списке, ни в числе; новое предложение — снова дело. */
      const tasks = async () => { await bp.evaluate(() => { closeModal(); attentionCacheV138 = null; return gimmiTasks.open(); }); await S.settle(bp, 6000, 500); return bp.evaluate(() => [...document.querySelectorAll('#attentionV53 article')].map(n => n.innerText.replace(/\s+/g, ' ')).join(' ¦ ')); };
      const propose = (days, note) => { calm(); const rev = Number(admin(`select revision from hochu_guidance_private.schedule where deal_id = ${q(x.d)}`)); return S.rpc(B, 'hochu_guidance_v32', { p_action: 'propose', p_data: { deal_id: x.d, at: new Date(Date.now() + days * 864e5).toISOString(), note, revision: rev } }); };
      await bp.evaluate(() => refreshAll()); let todo = await tasks();
      check('650: согласился в сделке — в «Нужно сделать» даты нет, число меньше', !/предлагает дату|предложена дата|Вторая сторона предлагает|согласиться/i.test(todo) && Number(await doing()) === Number(asked650) - 1, [todo, asked650, await doing()]);
      propose(3, 'Не успеваю'); drain(); await bp.evaluate(() => refreshAll()); todo = await tasks();
      check('650: новая дата — дело появилось снова, строка одна', (todo.match(/Велосипед детский/g) || []).length === 1 && await doing() === asked650, [todo, await doing()]);
      step(A, x.d, 'received'); drain(); await bp.evaluate(() => refreshAll()); todo = await tasks();
      check('650: сделка завершена — дела о дате нет', stageOf(x.d) === 'completed:completed' && !/Подходит|предлагает/.test(todo), [stageOf(x.d), todo]);
      check('519: ошибок на страницах нет', !clean(sel, buy).length, clean(sel, buy));
      await sel.ctx.close(); await buy.ctx.close();
    }

    if (part('п. 481. Проведи, чтобы завершить')) {
      const [A, B] = pair(481);
      const x = deal(A, B, 'Самокат трёхколёсный', 'shipped'); drain();
      const st = await enter(browser, A), page = st.page; let native = 0; page.on('dialog', d => { native++; d.dismiss().catch(() => {}); });
      await openDeal(page, x.d);
      await page.click('.overlay.show .deal-next-v36 [data-step="received"]');
      check('«Получил» открывает своё окно: вещь, цена, что будет дальше, дорожка с кругом', await see(page, /Самокат трёхколёсный 4 680 ₽ Продавец: Магазин Кроха Товар у тебя\? Сделка завершится\. Если нажал по ошибке, в течение часа её можно вернуть в работу\. Проведи, чтобы завершить.*Не сейчас.*Что-то не так/, D.FINISH)
        && await page.evaluate(() => document.querySelector('dialog.g-deal-finish .g-slide-knob').getAttribute('aria-label') === 'Завершить сделку: проведи вправо или нажми два раза'), await text(page, D.FINISH));
      await shot(page, '481-slide-390');
      const before = trace(x.d);
      await D.slide(page, 0.5);
      check('отпустил на середине: круг вернулся, окно на месте, в базе ничего не изменилось', await until(page, () => document.querySelector('dialog.g-deal-finish .g-slide-knob').style.transform === 'translateX(0px)') && trace(x.d) === before && stageOf(x.d) === 'shipped:selected', stageOf(x.d));
      const k = await page.evaluate(() => { const r = document.querySelector('dialog.g-deal-finish .g-slide-knob').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await page.mouse.click(k[0], k[1]);
      check('обычное нажатие: круг качнулся, подсказка, сделка не тронута', await see(page, /Потяни круг вправо до конца\./, D.FINISH) && await page.evaluate(() => document.querySelector('dialog.g-deal-finish .g-slide').classList.contains('is-nudge')) && trace(x.d) === before);
      check('подсказка не сдвинула дорожку: круг там же, где был', await page.evaluate(([, y]) => { const r = document.querySelector('dialog.g-deal-finish .g-slide').getBoundingClientRect(); return Math.abs(r.y + r.height / 2 - y) < 1.5; }, k), k);
      await page.mouse.click(k[0], k[1]);
      check('после двух нажатий появляется «Завершить без жеста» — тоже в два шага', await until(page, () => !!document.querySelector('dialog.g-deal-finish [data-finish="plain"]')) && trace(x.d) === before,
        await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y), t = document.querySelector('dialog.g-deal-finish .g-slide'); return [e && e.className, t && t.className, document.querySelector('dialog.g-deal-finish [data-finish-note]')?.textContent, t && t.parentElement.innerHTML.length]; }, k));
      await page.click(D.FINISH + ' [data-finish="plain"]');
      check('первое нажатие на неё только спрашивает', await see(page, /Точно завершить\? Нажми ещё раз/, D.FINISH) && trace(x.d) === before);
      /* Клавиатура: два Enter. */
      await page.focus(D.FINISH + ' .g-slide-knob'); await page.keyboard.press('Enter');
      check('клавиатура: первый Enter предупреждает', await see(page, /Нажми ещё раз — сделка завершится\./, D.FINISH) && trace(x.d) === before);
      await page.keyboard.press('Enter');
      check('второй Enter завершает сделку; окна браузера не было', await see(page, /Сделка завершена\. Как всё прошло\?/, D.FINISH) && stageOf(x.d) === 'completed:completed' && native === 0, [stageOf(x.d), native]);
      check('то же окно просит оценку: звёзды, готовые метки, «Позже»; опубликовать без оценки нельзя', await page.evaluate(() => { const d = document.querySelector('dialog.g-deal-finish'); return d.querySelectorAll('input[name=rating]').length === 5 && d.querySelectorAll('[data-finish-tag]').length === 4 && d.querySelector('[type=submit]').disabled && /Позже/.test(d.innerText); }), await text(page, D.FINISH));
      await shot(page, '481-rate-390');
      await page.click(D.FINISH + ' .stars-v158 label:has(input[value="5"])');
      await page.click(D.FINISH + ' [data-finish-tag]:nth-of-type(2)'); await page.fill(D.FINISH + ' textarea[name=comment]', 'Спасибо');
      await page.click(D.FINISH + ' [type=submit]');
      check('оценка и метка сохранены одним отзывом, окно закрылось', await until(page, () => !document.querySelector('dialog.g-deal-finish')) && admin(`select rating || '|' || comment from public.seller_reviews where deal_id = ${q(x.d)}`) === '5|Быстро. Спасибо', admin(`select rating || '|' || comment from public.seller_reviews where deal_id = ${q(x.d)}`));
      check('в сделке — «Твой отзыв»', await see(page, /Сделка завершена.*Твой отзыв: ★★★★★/, '.overlay.show .deal-next-v36'), await text(page, '.overlay.show .deal-next-v36'));
      check('660: после отзыва — «Спасибо за отзыв», оставить его больше не предлагают', await see(page, /Спасибо за отзыв\./, '.overlay.show .deal-next-v36') && !/Можно оставить отзыв/.test(await text(page)), await text(page, '.overlay.show .deal-next-v36'));
      /* Пальцем до конца; «Позже» закрывает. */
      const y = deal(A, B, 'Беговел красный', 'shipped');
      await page.evaluate(() => refreshAll()); await openDeal(page, y.d); await page.click('.overlay.show .deal-next-v36 [data-step="received"]'); await page.waitForSelector(D.FINISH + ' .g-slide-knob');
      await page.evaluate(() => {
        const knob = document.querySelector('dialog.g-deal-finish .g-slide-knob'), r = knob.getBoundingClientRect(), w = document.querySelector('dialog.g-deal-finish .g-slide').clientWidth;
        const fire = (type, x) => knob.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: x, clientY: r.y + 20 }));
        fire('pointerdown', r.x + 20); for (const part of [0.3, 0.7, 1.1]) fire('pointermove', r.x + 20 + w * part); fire('pointerup', r.x + 20 + w * 1.1);
      });
      check('пальцем до конца — сделка завершена', await see(page, /Сделка завершена\. Как всё прошло\?/, D.FINISH) && stageOf(y.d) === 'completed:completed', stageOf(y.d));
      await D.later(page);
      check('«Позже» закрывает окно; отзыв можно оставить из сделки', await see(page, /Оставить отзыв продавцу/, '.overlay.show .deal-next-v36') && admin(`select count(*) from public.seller_reviews where deal_id = ${q(y.d)}`) === '0', await text(page, '.overlay.show .deal-next-v36'));
      /* «Не сейчас» и «Что-то не так»; «меньше движения» — без анимации. */
      const z = deal(A, B, 'Санки детские', 'shipped'), was = trace(z.d);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => refreshAll()); await openDeal(page, z.d); await page.click('.overlay.show .deal-next-v36 [data-step="received"]');
      await D.slide(page, 0.5);
      check('«меньше движения»: круг возвращается без анимации', await until(page, () => document.querySelector('dialog.g-deal-finish .g-slide-knob').style.transform === 'translateX(0px)') && await page.evaluate(() => { const t = document.querySelector('dialog.g-deal-finish .g-slide'); return !t.classList.contains('is-back') && parseFloat(getComputedStyle(t.querySelector('.g-slide-knob')).transitionDuration) < 0.05; }),
        await page.evaluate(() => { const t = document.querySelector('dialog.g-deal-finish .g-slide'); return [t.className, getComputedStyle(t.querySelector('.g-slide-knob')).transitionDuration, t.querySelector('.g-slide-knob').style.transform]; }));
      await D.later(page);
      check('«Не сейчас»: окно закрыто, сделка не завершена', trace(z.d) === was && stageOf(z.d) === 'shipped:selected' && await see(page, /Получил — завершить сделку/, '.overlay.show .deal-next-v36'), stageOf(z.d));
      await page.click('.overlay.show .deal-next-v36 [data-step="received"]'); await page.waitForSelector(D.FINISH);
      await page.click(D.FINISH + ' [data-finish="case"]');
      check('«Что-то не так» ведёт к спору, сделка не завершена', await see(page, /Спор по сделке/) && trace(z.d) === was && await page.evaluate(() => !document.querySelector('dialog.g-deal-finish')), await text(page));
      check('481: ошибок на странице нет', !clean(st).length, clean(st));
      await st.ctx.close();
    }

    if (part('п. 482. Отмена: причина одним нажатием')) {
      const [A, B] = pair(482);
      const x = deal(A, B, 'Коляска прогулочная', 'agreed'), y = deal(A, B, 'Манеж складной', 'agreed'); drain();
      const buy = await enter(browser, A), bp = buy.page, sel = await enter(browser, B), sp = sel.page;
      const reasons = page => page.evaluate(() => [...document.querySelectorAll('.overlay.show #dealCancelForm input[name=why]')].map(i => i.value).join('|'));
      await openDeal(bp, x.d); await D.rows(bp, 'trouble'); const before = trace(x.d);
      await bp.click('.overlay.show [data-deal-row="trouble"] [data-action="deal-no"]'); await bp.waitForSelector('.overlay.show #dealCancelForm');
      check('покупателю — его причины', await reasons(bp) === 'Продавец не отвечает|Не договорились о цене или дате|Нашёл в другом месте|Больше не нужно|Другое' && await see(bp, /Почему отменяешь\? Причину увидит продавец/), await reasons(bp));
      const paint = await bp.evaluate(() => { const b = document.querySelector('.overlay.show #dealCancelForm [type=submit]'), keep = document.querySelector('.overlay.show #dealCancelForm [data-action="deal-open"]'), probe = document.createElement('i');
        probe.style.color = 'var(--c-red-94)'; document.body.append(probe); const red = getComputedStyle(probe).color; probe.remove();
        return { red, back: getComputedStyle(b).backgroundColor, text: b.innerText.trim(), keep: keep.innerText.trim(), row: Math.abs(b.getBoundingClientRect().top - keep.getBoundingClientRect().top) < 2 }; });
      check('кнопка отмены — в мягком красном, рядом «Не отменять»', paint.back === paint.red && paint.text === 'Отменить сделку' && paint.keep === 'Не отменять' && paint.row, paint);
      await shot(bp, '482-buyer-390');
      await bp.click('.overlay.show #dealCancelForm [type=submit]');
      check('без причины отмена не уходит', trace(x.d) === before && await bp.evaluate(() => !!document.querySelector('.overlay.show #dealCancelForm') && !document.querySelector('.overlay.show #dealCancelForm').checkValidity()));
      /* Аудит 116, п. 648: одна подсказка на вопрос, а не внутри каждого варианта; обычные поля — как раньше. */
      const errs = sel => bp.evaluate(s => [...document.querySelectorAll(s + ' .field-error-v54')].map(n => [n.textContent, n.previousElementSibling?.tagName + '.' + (n.previousElementSibling?.className || ''), !!n.closest('label')]), sel);
      const one = await errs('.overlay.show #dealCancelForm');
      check('п. 648: без причины — одна строка «Выбери причину» после всех вариантов', one.length === 1 && one[0][0] === 'Выбери причину' && !one[0][2] && await bp.evaluate(() => { const f = document.querySelector('.overlay.show .g-deal-reasons'), n = f.querySelector('.field-error-v54'); return f.lastElementChild === n && f.getAttribute('aria-describedby') === n.id && f.querySelectorAll('[role=alert]').length === 1; }), one);
      await shot(bp, '648-empty-390');
      await bp.evaluate(() => { const f = document.createElement('form'); f.id = 'probe648'; f.innerHTML = '<div class="corp-seg-v145"><label><input type="radio" name="vat" value="1" required> С НДС</label><label><input type="radio" name="vat" value="2" required> Без НДС</label></div><label>Имя<input class="field" name="who" required></label><label><input type="checkbox" name="ok" required> Согласен</label>'; document.querySelector('.overlay.show #modal').append(f); f.reportValidity(); });
      const mix = await errs('#probe648');
      check('п. 648: выбор НДС — одна подсказка под вариантами, поле и галочка — свои', mix.map(x => x[0]).join('|') === 'Выбери один вариант|Заполни это поле|Заполни это поле' && mix[0][1] === 'DIV.corp-seg-v145' && !mix[0][2] && mix[1][2] && await bp.evaluate(() => { const f = document.getElementById('probe648'); return f.who.getAttribute('aria-invalid') === 'true' && !f.querySelector('[type=radio][aria-invalid]'); }), mix);
      await bp.check('#probe648 [value="2"]'); await bp.fill('#probe648 [name=who]', 'Анна');
      check('п. 648: выбрал — подсказка ушла', (await errs('#probe648')).map(x => x[0]).join('|') === '||Заполни это поле'); await bp.evaluate(() => document.getElementById('probe648').remove());
      await bp.check('.overlay.show #dealCancelForm input[name=why][value="Другое"]');
      check('п. 648: причина выбрана — подсказки нет', (await errs('.overlay.show .g-deal-reasons'))[0][0] === ''); await bp.click('.overlay.show #dealCancelForm [type=submit]');
      check('«Другое» без слов — тоже нет: поле стало обязательным', trace(x.d) === before && await bp.evaluate(() => { const f = document.querySelector('.overlay.show #dealCancelForm'); return f.elements.note.required && !f.checkValidity() && /Напиши причину/.test(f.innerText); }));
      await bp.click('.overlay.show #dealCancelForm [data-action="deal-open"]');
      check('«Не отменять» возвращает в сделку, ничего не изменилось', await until(bp, () => !!document.querySelector('.overlay.show #dealFlowPanel .deal-next-v36')) && trace(x.d) === before && stageOf(x.d) === 'agreed:selected');
      await D.rows(bp, 'trouble'); await bp.click('.overlay.show [data-deal-row="trouble"] [data-action="deal-no"]'); await bp.waitForSelector('.overlay.show #dealCancelForm');
      await bp.check('.overlay.show #dealCancelForm input[name=why][value="Нашёл в другом месте"]'); // нажатие 1
      await bp.click('.overlay.show #dealCancelForm [type=submit]'); // нажатие 2
      check('два нажатия без печати — сделка отменена', await see(bp, /Сделка отменена/, '.overlay.show #dealFlowPanel') && stageOf(x.d) === 'cancelled:cancelled' && admin(`select cancel_reason from hochu_workspace_private.flow where deal_id = ${q(x.d)}`) === 'Нашёл в другом месте', stageOf(x.d));
      drain();
      await sp.evaluate(async () => { await refreshAll(); openNotifications(); });
      check('продавцу: причина прямо в уведомлении', await until(sp, () => /Сделка отменена.*Вторая сторона отменила сделку\. Причина: «Нашёл в другом месте»\./s.test(document.querySelector('.overlay.show')?.textContent || '')), await text(sp, '.overlay.show'));
      await shot(sp, '482-notice-390');
      await openDeal(sp, x.d); await D.rows(sp, 'history');
      check('и в истории сделки у продавца', await see(sp, /Причина отмены: Нашёл в другом месте/, '.overlay.show .deal-next-v36') && await see(sp, /Сделка отменена Покупатель · .* Нашёл в другом месте/, '.overlay.show [data-deal-row="history"]'), await text(sp));
      /* Продавец: свой список, пара слов по желанию. */
      await openDeal(sp, y.d); await D.rows(sp, 'trouble'); await sp.click('.overlay.show [data-deal-row="trouble"] [data-action="deal-no"]'); await sp.waitForSelector('.overlay.show #dealCancelForm');
      check('продавцу — свои причины, покупательских нет', await reasons(sp) === 'Товар закончился|Покупатель не отвечает|Не договорились|Другое' && await see(sp, /Причину увидит покупатель/), await reasons(sp));
      await shot(sp, '482-seller-390');
      await D.cancel(sp, 'Товар закончился', 'Последний забрали утром');
      check('причина и пара слов уходят вместе', await see(sp, /Сделка отменена/, '.overlay.show #dealFlowPanel') && admin(`select cancel_reason from hochu_workspace_private.flow where deal_id = ${q(y.d)}`) === 'Товар закончился. Последний забрали утром');
      check('482: ошибок на страницах нет', !clean(buy, sel).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 657. Самовывоз и встреча: слова и кнопка по способу получения')) {
      const [A, B] = pair(657), way = x => 'Условия предложения:\nПолучение товара: ' + x + '\n\nНовое, в упаковке';
      const date = (d, note) => { calm(); const rev = () => Number(admin(`select coalesce((select revision from hochu_guidance_private.schedule where deal_id = ${q(d)}), 0)`));
        S.rpc(B, 'hochu_guidance_v32', { p_action: 'propose', p_data: { deal_id: d, at: new Date(Date.now() + 864e5).toISOString(), note, revision: rev() } }); S.rpc(A, 'hochu_guidance_v32', { p_action: 'accept', p_data: { deal_id: d, revision: rev() } }); };
      const pick1 = deal(A, B, 'Коляска для прогулок', 'agreed', 4680, way('Самовывоз')), met = deal(A, B, 'Книга электронная', 'agreed', 4680, way('Самовывоз и доставка')), sent = deal(A, B, 'Лыжи беговые', 'agreed', 4680, way('Доставка')), plain = deal(A, B, 'Сервиз чайный', 'agreed');
      date(met.d, 'Место: метро Геологическая'); date(sent.d, ''); drain();
      const sel = await enter(browser, B), sp = sel.page, buy = await enter(browser, A), bp = buy.page;
      const see657 = page => page.evaluate(() => { const n = document.querySelector('.overlay.show .deal-next-v36'); return { t: n.innerText.replace(/\s+/g, ' '), big: [...n.querySelectorAll('.btn')].map(b => b.innerText.trim()).join('|'), link: n.querySelector('.g-deal-sent')?.innerText || '', aria: n.querySelector('.g-deal-steps')?.parentElement.textContent || '' }; });
      await openDeal(sp, pick1.d); let v = await see657(sp);
      check('продавец до готовности: главная кнопка «Готов к передаче», «Отправил доставкой» — мелкой ссылкой', /^Готов к передаче\|Чат\|Дата$/.test(v.big) && v.link === 'Отправил доставкой', v);
      for (const x of [pick1, met, sent, plain]) step(B, x.d, 'ready');
      for (const [x, name] of [[pick1, 'самовывоз'], [met, 'назначена встреча']]) {
        await openDeal(sp, x.d); await S.settle(sp, 2500, 300); v = await see657(sp); if (x === pick1) await shot(sp, '657-seller-390');
        check(`${name}, продавец: «дальше — встреча», ждём покупателя, отправка — мелкой ссылкой`, /дальше — встреча/.test(v.t) && /Ждём, когда покупатель заберёт заказ\./.test(v.t) && v.big === 'Чат|Дата' && v.link === 'Отправил доставкой' && !/тправка|Товар отправлен/.test(v.t), v);
        await openDeal(bp, x.d); await S.settle(bp, 2500, 300); v = await see657(bp); if (x === met) await shot(bp, '657-buyer-390');
        check(`${name}, покупатель: «дальше — встреча», «Получил» на месте`, /дальше — встреча/.test(v.t) && /^Получил — завершить сделку\|/.test(v.big) && !/тправ/.test(v.t), v);
      }
      for (const [x, name] of [[sent, 'доставка (дата согласована)'], [plain, 'способ не указан']]) {
        await openDeal(sp, x.d); await S.settle(sp, 2500, 300); v = await see657(sp);
        check(`${name}: всё по-прежнему`, /дальше — отправка/.test(v.t) && /^Товар отправлен\|Чат\|Дата$/.test(v.big) && !v.link, v);
      }
      await openDeal(sp, pick1.d); await sp.click('.overlay.show .g-deal-sent');
      check('передумали встречаться: «Отправил доставкой» отмечает отправку', await until(sp, () => document.querySelector('.overlay.show #dealFlowPanel')?.dataset.flowStage === 'shipped') && /Товар отправлен · дальше — получение/.test((await see657(sp)).t), await see657(sp));
      check('657: ошибок на страницах нет', !clean(buy, sel).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
    }

    if (part('п. 817. Как передать товар: один вопрос, ответ в сделке, вторая сторона соглашается')) {
      const [A, B] = pair(817), NEXT = '.overlay.show #dealFlowPanel .deal-next-v36', lines = d => admin(`select stage || ' ' || buyer_agreed || ' ' || seller_agreed from hochu_workspace_private.flow where deal_id = ${q(d)}`);
      const one = deal(A, B, 'Стол письменный'), two = deal(A, B, 'Шкаф для книг'), chat = deal(A, B, 'Лампа настольная'), ship = deal(A, B, 'Диван угловой'), race = deal(A, B, 'Кресло мягкое'); drain();
      const buy = await enter(browser, A), sel = await enter(browser, B), bp = buy.page, sp = sel.page;
      const inbox = who => Number(admin(`select count(*) from public.notifications where recipient_id = ${q(who.id)}`)), lastOf = who => admin(`select title || ' | ' || body from public.notifications where recipient_id = ${q(who.id)} order by created_at desc, id desc limit 1`);
      const press = (page, sel) => page.click(NEXT + ' ' + sel), want = (page, re) => see(page, re, NEXT);
      const buttons = page => page.evaluate(n => [...document.querySelectorAll(n + ' .btn, ' + n + ' .mini-link')].filter(b => b.checkVisibility()).map(b => b.innerText.trim()).join('|'), NEXT);
      const dark = page => page.evaluate(n => [...document.querySelectorAll(n + ' .btn')].filter(b => b.checkVisibility() && getComputedStyle(b).backgroundImage !== 'none').map(b => b.innerText.trim()).join('|'), NEXT);
      const ask = async (page, d) => { calm(); await openDeal(page, d); await press(page, '[data-step="agree"]'); return until(page, () => !!document.querySelector('.overlay.show form.deal-way-v164')); };
      /* оба «Самовывоз» */
      let n = [inbox(A), inbox(B)];
      check('покупателю — один вопрос: самовывоз, доставка, в чате', await ask(bp, one.d) && await buttons(bp) === 'Самовывоз|Доставка|Договоримся в чате|Чат|Дата', await buttons(bp));
      await press(bp, '[data-way="pickup"]');
      check('ответ записан: «Ждём ответа продавца», вопроса больше нет', await want(bp, /Ты ответил, как передать товар: самовывоз\. Ждём ответа продавца/) && lines(one.d) === 'selected true false' && !/Подтвердить/.test(await buttons(bp)), await text(bp, NEXT));
      await openDeal(sp, one.d);
      check('продавец видит ответ покупателя и две кнопки, а не тот же вопрос', await want(sp, /Покупатель ответил, как передать товар.*Покупатель хочет забрать сам/) && await buttons(sp) === 'Согласен|Предложить другое|Чат|Дата' && await dark(sp) === 'Согласен', [await text(sp, NEXT), await buttons(sp), await dark(sp)]);
      check('строка «Условия» не раскрыта сама: отвечают в карточке', await until(sp, () => /ждёт ответа/.test(document.querySelector('.overlay.show [data-deal-row="terms"] small')?.textContent || '')) && await sp.evaluate(() => !document.querySelector('.overlay.show [data-deal-row="terms"]').open));
      await shot(sp, '817-seller-answer');
      await press(sp, '[data-way="accept"]');
      check('«Согласен» — условия согласованы, подготовка, повторной проверки нет', await want(sp, /Условия согласованы/) && lines(one.d) === 'agreed true true' && /Готов к передаче/.test(await buttons(sp)), [await text(sp, NEXT), lines(one.d)]);
      check('строка «Условия» после ответа на месте', await sp.locator('.overlay.show [data-deal-terms-v122]').count() === 1);
      await openDeal(bp, one.d);
      check('у покупателя то же: согласовано, продавец готовит', await want(bp, /Условия согласованы/) && await want(bp, /Продавец готовит заказ/), await text(bp, NEXT));
      check('по одному уведомлению каждой стороне', inbox(A) === n[0] + 1 && inbox(B) === n[1] + 1 && /^Условия сделки согласованы \| Как передать товар: самовывоз/.test(lastOf(A)), [inbox(A) - n[0], inbox(B) - n[1], lastOf(A)]);

      /* «Самовывоз» и «Доставка 900 ₽» */
      n = [inbox(A), inbox(B)]; await ask(bp, two.d); await press(bp, '[data-way="pickup"]'); await want(bp, /Ждём ответа продавца/);
      calm(); await openDeal(sp, two.d); await press(sp, '[data-way="edit"]'); await press(sp, '[data-way="cost"]');
      await sp.fill(NEXT + ' input[name=cost]', 'много'); await press(sp, '.deal-way-cost-v164 .btn');
      check('цена не числом — понятная ошибка, в базе прежний ответ', /Целое число рублей/.test(await text(sp, NEXT)) && lines(two.d) === 'selected true false', await text(sp, NEXT));
      await shot(sp, '817-seller-cost');
      await sp.fill(NEXT + ' input[name=cost]', '900'); await press(sp, '.deal-way-cost-v164 .btn');
      check('продавец: ждём покупателя, готовить заказ нельзя', await want(sp, /Ты ответил, как передать товар: доставка за 900 ₽\. Ждём ответа покупателя/) && lines(two.d) === 'selected false true' && !/Готов к передаче/.test(await buttons(sp)), [await text(sp, NEXT), lines(two.d)]);
      await openDeal(bp, two.d);
      check('покупатель: «Продавец предлагает: доставка за 900 ₽» — главный шаг', await want(bp, /Продавец предлагает: доставка за 900 ₽/) && await dark(bp) === 'Согласен', [await text(bp, NEXT), await dark(bp)]);
      await shot(bp, '817-buyer-cost');
      await press(bp, '[data-way="accept"]');
      check('согласился — условия согласованы, цена доставки в условиях', await want(bp, /Условия согласованы/) && lines(two.d) === 'agreed true true' && /Стоимость доставки, ₽: 900/.test(admin(`select offer_description from public.deals where id = ${q(two.d)}`)), lines(two.d));
      check('уведомлений: покупателю одно, продавцу два — по одному на каждый ответ покупателя', inbox(A) === n[0] + 1 && inbox(B) === n[1] + 2, [inbox(A) - n[0], inbox(B) - n[1]]);

      /* «Договоримся в чате» */
      n = [inbox(A), inbox(B)]; await ask(bp, chat.d); await press(bp, '[data-way="chat"]'); await want(bp, /Продавец подтверждает условия/);
      await openDeal(sp, chat.d);
      check('продавец видит: «решить в чате, как передать товар»', await want(sp, /Покупатель предлагает решить в чате, как передать товар/) && await dark(sp) === 'Согласен', await text(sp, NEXT));
      await press(sp, '[data-way="chat"]');
      check('согласен — «Цена согласована, доставку решите в чате»', await want(sp, /Цена согласована, доставку решите в чате/) && lines(chat.d) === 'agreed true true', await text(sp, NEXT));
      check('по одному уведомлению', inbox(A) === n[0] + 1 && inbox(B) === n[1] + 1, [inbox(A) - n[0], inbox(B) - n[1]]);

      /* доставка без цены: цену называет продавец; покупатель передумал */
      await ask(bp, ship.d); await press(bp, '[data-way="ship"]'); await want(bp, /Ты ответил, как передать товар: доставка\. Ждём/);
      calm(); await openDeal(sp, ship.d);
      check('покупатель просит доставку — продавцу «Указать цену доставки»', await want(sp, /Покупатель просит доставку/) && await dark(sp) === 'Указать цену доставки', [await text(sp, NEXT), await dark(sp)]);
      await press(sp, '[data-way="cost"]'); await sp.fill(NEXT + ' input[name=cost]', '0'); await press(sp, '.deal-way-cost-v164 .btn');
      check('бесплатно — сразу согласовано', await want(sp, /Условия согласованы/) && lines(ship.d) === 'agreed true true', await text(sp, NEXT));

      /* одновременно: обе стороны видят вопрос, покупатель ответил первым */
      await ask(bp, race.d); await ask(sp, race.d); await press(bp, '[data-way="pickup"]'); await want(bp, /Ждём ответа/);
      await press(sp, '[data-way="cost"]'); await sp.fill(NEXT + ' input[name=cost]', '500'); await press(sp, '.deal-way-cost-v164 .btn');
      check('ответы разошлись одновременно: второй видит ответ первого, ничего не затёрто', await want(sp, /Покупатель хочет забрать сам/) && lines(race.d) === 'selected true false' && /ответил\. Как передать товар: самовывоз/.test(await text(sp)), [await text(sp), lines(race.d)]);
      await openDeal(bp, race.d); await press(bp, '[data-way="edit"]');
      check('«Изменить ответ» — тот же вопрос', await until(bp, () => !!document.querySelector('.overlay.show form.deal-way-v164')));
      check('817: ошибок на страницах нет', !clean(buy, sel).filter(e => !/40001|уже ответила/.test(e)).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
      if (SHOTS) for (const scheme of ['light', 'dark']) {
        const v = await enter(browser, B, true, { context: { viewport: { width: 1280, height: 900 }, colorScheme: scheme } }); await openDeal(v.page, race.d); await shot(v.page, `817-seller-1280-${scheme}`); await v.ctx.close();
        const w = await enter(browser, B, false, { context: { colorScheme: scheme } }); await openDeal(w.page, race.d); await shot(w.page, `817-seller-390-${scheme}`); await w.ctx.close();
      }
    }

    if (part('п. 818. Перенос даты: было, стало, причина')) {
      const [A, B] = pair(818), x = deal(A, B, 'Кроватка детская', 'agreed', 4680, 'Условия предложения:\nПолучение товара: Самовывоз\n\nНовая'), CARD = '.overlay.show #dealFlowPanel [data-deal-date]'; drain();
      const move = (who, action, days, note = '') => { calm(); const d = new Date(Date.now() + days * 864e5); d.setUTCHours(13, 0, 0, 0); return S.rpc(who, 'hochu_guidance_v32', { p_action: action, p_data: { deal_id: x.d, revision: Number(admin(`select coalesce((select revision from hochu_guidance_private.schedule where deal_id = ${q(x.d)}), 0)`)), at: d.toISOString(), note, tz: 'Asia/Yekaterinburg' } }); };
      move(B, 'propose', 2, 'Место: у фонтана'); move(A, 'accept', 2); const first = ms('agreed_at', x.d);
      const sel = await enter(browser, B), sp = sel.page, buy = await enter(browser, A), bp = buy.page, day = (page, days) => page.evaluate(d => { const x = new Date(Date.now() + d * 864e5); x.setUTCHours(13, 0, 0, 0); return scheduleDateV32(x); }, days);
      const was = await day(sp, 2), now = await day(sp, 3), low = t => t.replace(/^[СЗ]/, c => c.toLowerCase());
      await openDeal(sp, x.d); await sp.click('.overlay.show .deal-next-v36 [data-action="deal-date"]'); await until(sp, () => !!document.querySelector('.overlay.show [data-date-form]'));
      /* та же дата */
      await sp.click('.overlay.show [data-date-time="other"]'); await sp.fill('.overlay.show [data-date-form] [name=at]', await sp.evaluate(t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }, first));
      await sp.fill('.overlay.show [data-date-form] [name=note]', 'Так удобнее'); await sp.click('.overlay.show [data-date-submit]');
      check('перенос на ту же дату не принят, причина понятна', await see(sp, /Вы уже договорились на эту дату и время\. Выбери другие\./) && ms('agreed_at', x.d) === first && admin(`select proposal_at is null from hochu_guidance_private.schedule where deal_id = ${q(x.d)}`) === 't', await text(sp));
      await sp.fill('.overlay.show [data-date-form] [name=at]', await sp.evaluate(t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }, first + 864e5));
      await sp.fill('.overlay.show [data-date-form] [name=note]', 'Заказ приедет позже'); await sp.click('.overlay.show [data-date-submit]');
      check('просивший видит: было, стало, причина, прежняя действует, календарь на месте', await see(sp, /Ты просишь перенести — ждём ответа/, CARD) && (t => [`Было: ${was}`, `Стало: ${now}`, 'Причина: Заказ приедет позже', `договорённость на ${low(was)} действует`, 'в календарь'].every(k => t.includes(k)))(await text(sp, CARD)), [was, now, await text(sp, CARD)]);
      await shot(sp, '818-sent');
      await openDeal(bp, x.d);
      check('вторая сторона видит то же и кнопки «Перенести» и «Оставить прежнюю»', await see(bp, /Продавец просит перенести/, CARD) && (t => [`Было: ${was}`, `Стало: ${now}`, 'Причина: Заказ приедет позже', `договорённость на ${low(was)} действует`, 'Перенести', 'Оставить прежнюю', 'в календарь'].every(k => t.includes(k)))(await text(bp, CARD)), await text(bp, CARD));
      check('кнопки не ниже 44 px и не выходят за край', await bp.evaluate(c => [...document.querySelectorAll(c + ' .btn')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; }), CARD));
      await shot(bp, '818-ask');
      const [file] = await Promise.all([bp.waitForEvent('download', { timeout: 12000 }), bp.click(CARD + ' [data-action="deal-calendar"]')]);
      check('календарь — о прежней, действующей дате', fs.readFileSync(await file.path(), 'utf8').includes('DTSTART:' + new Date(first).toISOString().replace(/[-:]|\.\d{3}/g, '')));
      await bp.evaluate(id => openDealScheduleV32(id), x.d);
      check('окно даты: то же', await see(bp, /Вторая сторона просит перенести.*Было:.*Стало:.*Причина: Заказ приедет позже.*Перенести.*Оставить прежнюю.*действует прежняя договорённость/), await text(bp));
      await shot(bp, '818-window'); await openDeal(bp, x.d); await bp.click(CARD + ' [data-do="decline"]');
      check('«Оставить прежнюю»: остаётся прежняя дата', await see(bp, /Остаётся прежняя дата/, CARD) && (await text(bp, CARD)).includes(was) && ms('agreed_at', x.d) === first, await text(bp, CARD));
      await openDeal(sp, x.d);
      check('и у просившего', await see(sp, /Остаётся прежняя дата/, CARD) && (await text(sp, CARD)).includes(was), await text(sp, CARD));
      await shot(sp, '818-kept');
      move(B, 'propose', 4, 'Не успеваю'); await openDeal(bp, x.d); await bp.click(CARD + ' [data-action="deal-date-ok"]:not([data-do])');
      check('«Перенести»: новая дата согласована', await see(bp, /^Встреча/, CARD) && ms('agreed_at', x.d) === first + 2 * 864e5, await text(bp, CARD));
      check('818: ошибок на страницах нет', !clean(buy, sel).filter(e => !/уже договорились|400/.test(e)).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
      if (SHOTS) { move(B, 'propose', 5, 'Не успеваю'); for (const scheme of ['light', 'dark']) { const v = await enter(browser, A, true, { context: { viewport: { width: 1280, height: 900 }, colorScheme: scheme } }); await openDeal(v.page, x.d); await shot(v.page, `818-ask-1280-${scheme}`); await v.ctx.close(); } }
    }

    if (part('пп. 809, 820, 846. Спор: новое сообщение, решение, модератору — сразу')) {
      const [A, B] = pair(820), [M] = pair(846), [P] = pair(847); admin(`insert into public.hochu_admins (user_id) values (${q(M.id)}) on conflict do nothing`);
      const x = deal(A, B, 'Стол письменный', 'shipped'), y = deal(A, B, 'Кресло мягкое', 'shipped'), grow = (who, action, data) => { calm(); return S.rpc(who, 'hochu_growth_v26', { p_action: action, p_data: data }); };
      const id = d => admin(`select id from hochu_growth_private.cases where deal_id = ${q(d)}`), CARD = '.overlay.show #dealFlowPanel [data-deal-verdict]', RULE = 'Продавец заменяет стол или возвращает деньги покупателю. Повреждение видно на снимках упаковки, его признал и сам продавец.';
      grow(A, 'case_open', { deal_id: x.d, reason: 'Пришёл стол с трещиной' }); drain();
      const buy = await enter(browser, A), bp = buy.page, sel = await enter(browser, B), sp = sel.page;
      const bell = async page => { await page.evaluate(async () => { closeModal(); await refreshAll(); openNotifications(); }); return until(page, () => !!document.querySelector('.overlay.show #notificationsList .notif')); };
      const tap = (page, title) => page.evaluate(t => { for (const d of document.querySelectorAll('.overlay.show .notice-repeats-v62')) d.open = true; const n = [...document.querySelectorAll('.overlay.show .notif')].find(n => n.querySelector('b').textContent === t); n?.querySelector('.notice-row-v164').click(); return n?.innerText.replace(/\s+/g, ' ') || ''; }, title);
      const caseOpen = page => until(page, () => document.querySelector('.overlay.show .modalhead h2')?.textContent === 'Спор по сделке' && !!document.querySelector('.overlay.show #growthPanel article.card'));
      /* п. 809 */
      grow(B, 'case_message', { case_id: id(x.d), body: 'Секретный ответ продавца' }); grow(B, 'case_message', { case_id: id(x.d), body: 'И ещё одно' }); await bell(bp);
      await shot(bp, '809-bell');
      let row = await tap(bp, 'Ответ в споре');
      check('809: в колокольчике «Ответ в споре» с названием, без слов сообщения; нажатие открывает спор', /Стол письменный/.test(row) && /ждёт ответа/i.test(row) && !/Секретный/.test(row) && await caseOpen(bp) && await see(bp, /Секретный ответ продавца/), [row, await text(bp)]);
      grow(M, 'case_message', { case_id: id(x.d), body: 'Пришли фото упаковки' }); await bell(sp); row = await tap(sp, 'Модератор просит ответить в споре');
      check('809: просьба модератора — тоже сразу в спор', /ждёт ответа/i.test(row) && await caseOpen(sp), row);
      /* п. 820 */
      grow(M, 'case_resolve', { case_id: id(x.d), decision: 'buyer', body: RULE }); drain(); await bell(sp); row = await tap(sp, 'Спор решён в пользу покупателя');
      check('820: уведомление — итог и начало решения, открывает само решение', /Продавец заменяет стол/.test(row) && await caseOpen(sp) && await see(sp, /Спор решён в пользу покупателя, \d+ [а-я]+ Решение Продавец заменяет стол/), [row, await text(sp)]);
      await shot(sp, '820-case');
      for (const [role, page, more] of [['покупатель', bp, 'Получил — завершить сделку'], ['продавец', sp, 'Чат']]) {
        await openDeal(page, x.d);
        check(`820, ${role}: плашка с итогом, датой, словами модератора; что можно теперь`, await see(page, /Спор решён в пользу покупателя, \d+ [а-я]+ Продавец заменяет стол.*Решение выполняют сами стороны: ГИММИ деньги не хранит и не возвращает\. Сделку можно завершить, когда решение выполнено, или отменить\. ?Подробнее ?Отменить сделку/, CARD) && (await text(page)).includes(more), await text(page));
        check(`820, ${role}: стоит над этапами, ничего не выходит за край`, await page.evaluate(c => { const v = document.querySelector(c), r = v.getBoundingClientRect(); return v.nextElementSibling.classList.contains('deal-next-v36') && r.right <= innerWidth && [...v.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 44); }, CARD));
      }
      check('820: у завершения напоминание — решение ещё не выполнено', await see(bp, /По спору есть решение\. Завершай сделку, когда оно выполнено\. ?Получил — завершить сделку/, '.overlay.show .deal-next-v36'), await text(bp, '.overlay.show .deal-next-v36'));
      await shot(bp, '820-buyer'); await D.rows(bp, 'history');
      check('820: отметка в «Истории»', await see(bp, /Спор решён в пользу покупателя, \d+ [а-я]+ Модератор/, '.overlay.show [data-deal-row="history"]'), await text(bp, '.overlay.show [data-deal-row="history"]'));
      await bp.click(CARD + ' [data-action="deal-case"]'); check('820: «Подробнее» — спор', await caseOpen(bp));
      await openDeal(bp, x.d); await bp.click('.overlay.show .deal-next-v36 [data-step="received"]'); await bp.waitForSelector(D.FINISH);
      check('820: окно завершения напоминает о решении', /По спору есть решение — завершай, когда оно выполнено/.test(await text(bp, D.FINISH)), await text(bp, D.FINISH));
      await D.slide(bp); await until(bp, () => /Как всё прошло/.test(document.querySelector('dialog.g-deal-finish')?.innerText || '')); await D.later(bp); await openDeal(bp, x.d);
      check('820: сделку завершили — плашки нет, в истории итог остался', stageOf(x.d) === 'completed:completed' && await bp.evaluate(c => !document.querySelector(c), CARD) && /Спор решён в пользу покупателя/.test(await bp.evaluate(() => document.querySelector('.overlay.show [data-deal-row="history"]').textContent)), await text(bp));
      grow(A, 'case_open', { deal_id: y.d, reason: 'Нет одной ножки у кресла' }); grow(A, 'case_agree', { case_id: id(y.d), agree: true }); grow(B, 'case_agree', { case_id: id(y.d), agree: true });
      for (const page of [bp, sp]) { await openDeal(page, y.d); check('820: закрыли по согласию — «Вы договорились»', await see(page, /Вы договорились: спор закрыт, \d+ [а-я]+ Теперь сделку можно завершить или отменить как обычно/, CARD), await text(page)); }
      check('809, 820: ошибок на страницах нет', !clean(buy, sel).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
      /* п. 846 */
      grow(A, 'case_open', { deal_id: y.d, reason: 'Ножку так и не привезли' });
      const w = wish(P, 'Пистолет водяной детский'); force(`insert into gimmi_v151_safety.queue (kind, request_id, user_id, status, rules) values ('request', ${q(w)}, ${q(P.id)}, 'rejected', '{test}')`); calm();
      S.rpc(P, 'gimmi_safety_v151', { p_action: 'appeal', p_data: { target_id: w, text: 'Это игрушка, проверь ещё раз' } }); drain();
      const mod = await enter(browser, M, true), mp = mod.page; await bell(mp); await shot(mp, '846-bell');
      row = await tap(mp, 'Споры ждут разбора');
      check('846: о новом споре — строка с числом, нажатие открывает очередь споров', /Открытых споров: \d+/.test(row) && await see(mp, /Претензии по сделкам.*Кресло мягкое/), [row, await text(mp)]);
      await bell(mp); row = await tap(mp, 'Обжалования ждут разбора');
      check('846: об обжаловании — строка, нажатие открывает «Обжалования»', /Обжалований в очереди: \d+/.test(row) && await until(mp, () => { const b = document.querySelector('#adminSafetyV151'); return !!b && b.checkVisibility() && b.querySelector('[data-sa-view-v151="appeals"]')?.getAttribute('aria-selected') === 'true' && /Это игрушка, проверь ещё раз/.test(b.textContent) && b.getBoundingClientRect().top < innerHeight / 2; }), [row, await text(mp, '#adminSafetyV151')]);
      await shot(mp, '846-appeals');
      check('846: ошибок на странице нет', !clean(mod).length, clean(mod)); await mod.ctx.close();
      if (SHOTS) { const z = deal(A, B, 'Стол обеденный', 'shipped'); grow(A, 'case_open', { deal_id: z.d, reason: 'Пришёл стол с трещиной' }); grow(M, 'case_resolve', { case_id: id(z.d), decision: 'buyer', body: RULE });
        for (const [width, scheme] of [[1280, 'light'], [390, 'dark'], [1280, 'dark']]) { const v = await enter(browser, A, width > 600, { context: width > 600 ? { viewport: { width, height: 900 }, colorScheme: scheme } : { colorScheme: scheme } }); await openDeal(v.page, z.d); await shot(v.page, `820-buyer-${width}-${scheme}`); await v.ctx.close(); } }
    }

    if (part('п. 649. «Назад» при открытом вопросе отвечает «Отмена»')) {
      const [A, B] = pair(649), x = deal(A, B, 'Гитара акустическая', 'agreed'); drain();
      const st = await enter(browser, A), page = st.page, asked = () => page.evaluate(() => document.querySelectorAll('dialog[open]').length);
      const calmly = () => S.settle(page, 2500, 350), where = () => page.evaluate(() => ({ key: viewCurrentV50?.modal ? viewCurrentV50.key : '', url: location.search, open: document.getElementById('overlay').classList.contains('show') }));
      await page.waitForFunction(() => !!window.gimmiRoute); await calmly();
      const was = trace(x.d);
      const places = [
        ['желание', () => page.evaluate(id => showRequest(id), x.w), 'request:' + x.w, () => page.evaluate(() => { window.said = null; gimmiCore.ask({ title: 'Спросить о доставке?', input: false, ok: 'Отправить' }).then(v => { window.said = [v]; }); })],
        ['сделка', () => openDeal(page, x.d), 'deal-flow:' + x.d, () => page.click('.overlay.show .deal-next-v36 [data-step="received"]')],
        ['чат', () => page.evaluate(id => { closeModal(); openChat(id); }, x.o), 'offer-chat:' + x.o, () => page.evaluate(() => { window.said = null; gimmiCore.ask({ title: 'Как тебя зовут?', value: 'Анна' }).then(v => { window.said = [v]; }); })]
      ];
      for (const [name, go, key, question] of places) {
        await go(); await until(page, k => viewCurrentV50?.key === k, key); await calmly();
        const before = await where();
        await question(); await page.waitForSelector('dialog[open]'); await calmly();
        await page.goBack(); await until(page, () => !document.querySelector('dialog[open]')); await calmly();
        const after = await where(), said = name === 'сделка' ? 'cancel' : await page.evaluate(() => JSON.stringify(window.said));
        check(`${name}: «Назад» закрыл только вопрос, экран и адрес прежние, ответ — «Отмена»`, !(await asked()) && JSON.stringify(after) === JSON.stringify(before) && after.key === key && ['cancel', '[false]', '[null]'].includes(said), [before, after, said]);
        await page.goBack(); await until(page, () => !document.getElementById('overlay').classList.contains('show')); await calmly();
        check(`${name}: ещё раз «Назад» — окно закрылось; «Вперёд» вопрос не открывает`, !(await where()).open && await page.goForward().then(() => calmly()).then(asked) === 0, await where());
        await page.evaluate(() => closeModal()); await calmly();
      }
      check('в базе ничего не изменилось', trace(x.d) === was && stageOf(x.d) === 'agreed:selected');
      /* ответ уже отправляется — окно остаётся до ответа сервера */
      await openDeal(page, x.d); await calmly(); await page.click('.overlay.show .deal-next-v36 [data-step="received"]'); await page.waitForSelector(D.FINISH);
      let free; const gate = new Promise(r => { free = r; });
      await st.ctx.route('**/rpc/hochu_workspace_v25', async route => { if (/deal_step/.test(route.request().postData() || '')) await gate; await route.fallback(); });
      await D.slide(page); await page.waitForSelector(D.FINISH + ' .g-slide.is-busy'); await page.goBack(); await calmly();
      const held = await asked(); free();
      check('шаг отправляется — «Назад» окно не закрывает, потом оно просит оценку', held === 1 && await until(page, () => /Как всё прошло/.test(document.querySelector('dialog.g-deal-finish')?.innerText || '')), held);
      check('649: ошибок на странице нет', !clean(st).length, clean(st));
      await st.ctx.close();
    }

    if (part('п. 645. Шаг второй стороны: экран обновляется сам, завершение не упирается в «Этап изменился»')) {
      const [A, B] = pair(645);
      const mk = (t, to = 'agreed') => deal(A, B, t, to), stage = page => page.evaluate(() => document.querySelector('.overlay.show #dealFlowPanel')?.dataset.flowStage);
      const live = (page, x) => page.evaluate(r => document.dispatchEvent(new CustomEvent('gimmi:live', { detail: { table: 'notifications', type: 'INSERT', row: { id: crypto.randomUUID(), recipient_id: user.id, offer_id: r, request_id: null } } })), x.o);
      const reach = (page, to) => until(page, t => document.querySelector('.overlay.show #dealFlowPanel')?.dataset.flowStage === t, to);
      const receive = '.overlay.show .deal-next-v36 [data-step="received"]', note = page => page.evaluate(() => document.querySelector('dialog.g-deal-finish [data-finish-note]')?.textContent || '');
      const live1 = mk('Лампа настольная'), tab = mk('Стул складной'), swipe = mk('Плед шерстяной'), under = mk('Ваза стеклянная'), off = mk('Часы настенные'), row = mk('Полка навесная'), quarrel = mk('Рюкзак городской'), drop = mk('Зеркало круглое');
      drain();
      const buy = await enter(browser, A), bp = buy.page;
      /* шаги совпали: пока человек не нажал сам, экран о чужом шаге не знает — перечитывание сделки ждёт его запроса */
      const same = async work => { let go; const gate = new Promise(r => { go = r; }), url = '**/rpc/hochu_workspace_v25', hold = async route => { const body = route.request().postData() || ''; if (/deal_step/.test(body)) go(); else if (/deal_get/.test(body)) await gate; await route.fallback(); };
        await buy.ctx.route(url, hold); try { return await work(); } finally { go(); await buy.ctx.unroute(url, hold); } };
      /* живое обновление: этап и строка о том, что изменилось; раскрытое остаётся раскрытым */
      await openDeal(bp, live1.d); await D.rows(bp, 'history'); await S.settle(bp, 1500, 200);
      step(B, live1.d, 'ready'); await live(bp, live1);
      check('живое обновление: этап сменился сам, сказано, что сделал продавец', await reach(bp, 'ready') && await see(bp, /Продавец только что отметил: заказ готов\./, '.overlay.show [data-deal-news]') && await bp.evaluate(() => document.querySelector('.overlay.show [data-deal-row="history"]').open), await text(bp));
      await shot(bp, '645-live-390');
      step(B, live1.d, 'shipped'); await bp.evaluate(() => gimiStatesV121.refresh());
      check('без живого канала — вместе со сводкой состояний', await reach(bp, 'shipped'), await stage(bp));
      /* возврат на вкладку: событий не было вовсе */
      await openDeal(bp, tab.d); step(B, tab.d, 'ready'); await bp.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      check('возврат на вкладку: сделка перечитана', await reach(bp, 'ready'), await stage(bp));
      /* шаги совпали: завершение с первого движения */
      await openDeal(bp, swipe.d); await same(async () => { step(B, swipe.d, 'ready'); await bp.click(receive); await D.slide(bp); });
      check('провёл сразу после чужого шага — сделка завершена с первого раза', await until(bp, () => /Как всё прошло/.test(document.querySelector('dialog.g-deal-finish')?.innerText || '')) && stageOf(swipe.d) === 'completed:completed', [stageOf(swipe.d), await note(bp)]);
      await D.later(bp);
      /* шаг пришёл, когда окно уже открыто */
      await openDeal(bp, under.d); await bp.click(receive); await bp.waitForSelector(D.FINISH); step(B, under.d, 'shipped'); await live(bp, under);
      check('окно завершения открыто — в нём сказано, что изменилось', await until(bp, () => /Продавец только что отметил: товар отправлен\./.test(document.querySelector('dialog.g-deal-finish [data-finish-note]')?.textContent || '')), await note(bp));
      await shot(bp, '645-finish-390');
      await D.slide(bp); check('и завершается первым движением', await until(bp, () => /Как всё прошло/.test(document.querySelector('dialog.g-deal-finish')?.innerText || '')) && stageOf(under.d) === 'completed:completed', stageOf(under.d)); await D.later(bp);
      /* спор — не «обычный шаг»: сам не повторяем, показываем и ждём */
      await openDeal(bp, quarrel.d); await bp.click(receive); await bp.waitForSelector(D.FINISH); let was;
      await same(async () => { step(B, quarrel.d, 'ready');
      calm(); S.rpc(B, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: quarrel.d, reason: 'Покупатель не платит за заказ' } });
      was = trace(quarrel.d); await D.slide(bp); });
      check('продавец открыл спор: завершение само не повторяется, причина названа', await until(bp, () => /Проверь и проведи ещё раз\.$/.test(document.querySelector('dialog.g-deal-finish [data-finish-note]')?.textContent || '')) && trace(quarrel.d) === was && await see(bp, /Спор открыт/, '.overlay.show .deal-next-v36'), await note(bp));
      await D.later(bp);
      /* отмена: завершать больше нечего */
      await openDeal(bp, off.d); await bp.click(receive); await bp.waitForSelector(D.FINISH); await same(async () => { step(B, off.d, 'cancel', { reason: 'Товар закончился' }); await D.slide(bp); });
      check('продавец отменил: в окне сказано об этом, дорожки нет, под ним — отменённая сделка', await until(bp, () => { const d = document.querySelector('dialog.g-deal-finish'); return /^Продавец только что отменил сделку\.$/.test(d.querySelector('[data-finish-note]').textContent) && d.querySelector('.g-slide').hidden && d.querySelector('[data-finish="close"]').textContent === 'Закрыть'; }) && await stage(bp) === 'cancelled', await note(bp));
      await D.later(bp);
      /* отмена покупателем поверх чужого шага: второе нажатие проходит */
      await openDeal(bp, drop.d); await D.rows(bp, 'trouble'); await bp.click('.overlay.show [data-deal-row="trouble"] [data-action="deal-no"]'); await bp.waitForSelector('.overlay.show #dealCancelForm');
      await same(async () => { step(B, drop.d, 'shipped'); await D.cancel(bp, 'Больше не нужно'); });
      check('отмена после чужого шага: форма говорит, что изменилось', await see(bp, /Продавец только что отметил: товар отправлен\. Если всё равно отменяешь — нажми ещё раз\./, '.overlay.show #dealCancelForm') && stageOf(drop.d) === 'shipped:selected', await text(bp));
      await bp.click('.overlay.show #dealCancelForm [type=submit]');
      check('второе нажатие отменяет', await reach(bp, 'cancelled') && stageOf(drop.d) === 'cancelled:cancelled', stageOf(drop.d));
      /* зеркально: продавец жмёт свой шаг по уже завершённой сделке */
      const sel = await enter(browser, B), sp = sel.page;
      await openDeal(sp, row.d); step(A, row.d, 'received'); await sp.click('.overlay.show .deal-next-v36 [data-step="shipped"]');
      check('продавец: «Товар отправлен» по завершённой сделке — видит, что покупатель её завершил', await reach(sp, 'completed') && await see(sp, /Покупатель только что (завершил сделку|подтвердил получение)\./, '.overlay.show [data-deal-news]') && await until(sp, () => !/Обнови сделку/.test(document.querySelector('.toast')?.textContent || '')), await text(sp));
      check('645: ошибок на страницах нет', !clean(buy, sel).filter(e => !/40001|Этап изменился/.test(e)).length, clean(buy, sel));
      await buy.ctx.close(); await sel.ctx.close();
    }
  } finally {
    await browser.close(); server.close();
  }
  console.log(`\ndeal_screen_browser: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
