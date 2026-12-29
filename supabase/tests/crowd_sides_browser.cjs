// Аудит 119, пп. 830, 838, 839, 841, 842 на закрытом стенде, Chromium: совместная покупка глазами сторон.
//  · 830 — продавец состоявшейся покупки: сверху итог, «Написать всем» видна без прокрутки, имена; чужой продавец этого не видит;
//  · 838 — организатора ограничили: участник открывает группу из уведомления, «Организатор недоступен»; модератор скрыл — причина и возражение;
//  · 839 — «Ты уже подтвердил покупку. Отказаться от неё и выйти?»;
//  · 841 — «Эта покупка уже собирается без тебя», «Хочу в следующую», после итога нет «Ты участвуешь»;
//  · 842 — «Цена снизилась: было 5 000 ₽ → стало 3 000 ₽».
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/crowd_sides_browser.cjs [папка для снимков]
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12116), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (page, sel) => page.evaluate(s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') || '', sel);
const as = (who, sql) => { calm(); return S.runAs(who, sql); };
const drain = () => admin('select gimmi_outbox.drain(500)');
const M = '.overlay.show #modal';
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1200, 100); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const session = async (browser, who, { width = 390, height = 844, scheme = 'light' } = {}) => {
  const desktop = width > 600, st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop, context: { viewport: { width, height }, colorScheme: scheme } }), page = await st.open('');
  page.setDefaultTimeout(15000);
  if (who) await page.waitForFunction(() => !!user && !!profile);
  return { st, page };
};
const group = async (page, g) => { await page.evaluate(id => openCrowdV43(id), g); return until(page, id => viewCurrentV50?.key === 'crowd:' + id && !!document.querySelector('.overlay.show .crowd-detail-v52') && !/Проверяем состояние/.test(document.querySelector('#crowdDealPanelV213')?.textContent || ''), g); };

const clean = (name, st) => check(name + ': ошибок на странице нет', !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, mk = (name, more) => S.addUser(name + n, more);
    const A = mk('cs_org'), B = mk('cs_b'), C = mk('cs_c'), D = mk('cs_d'), N = mk('cs_new'), SEL = mk('cs_sel'), OTHER = mk('cs_sel2'), MOD = mk('cs_mod', { moderator: true });
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C, D, N, SEL, OTHER, MOD].map(u => q(u.id)).join(',')});
      update public.profiles set display_name = 'Марина К.' where id = ${q(B.id)}; update public.profiles set display_name = 'Олег' where id = ${q(C.id)}; update public.profiles set display_name = 'Ирина Организатор' where id = ${q(A.id)}`);
    const join = (u, g) => as(u, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`);
    const make = (title, wanted = 6000) => { const id = admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
      values (${q(A.id)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Одинаковые для всех, забор на Уралмаше', 6, now() + interval '5 days', ${wanted}) returning id`).split('\n')[0]; join(A, id); return id; };
    const bid = (u, g, min, price) => as(u, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`);
    const open = b => as(SEL, `select public.hochu_crowd_open_deal_v211(${q(b)}::uuid)`);
    const answer = (u, d, yes = true) => as(u, `select public.hochu_crowd_respond_deal_v211(${q(d)}::uuid, ${q(yes ? 'confirmed' : 'declined')})`);
    const deal = (g, min, price) => { bid(SEL, g, min, price); open(admin(`select id from public.hochu_crowd_bids_v200 where campaign_id = ${q(g)} and seller_id = ${q(SEL.id)}`)); drain(); return admin(`select id from public.hochu_crowd_deals_v210 where campaign_id = ${q(g)} order by created_at desc limit 1`); };
    const body = page => text(page, M);

    console.log('1. П. 830: продавец состоявшейся покупки');
    const SOLD = make('Наушники оптом'); [B, C].forEach(u => join(u, SOLD));
    bid(OTHER, SOLD, 2, 5500); const d1 = deal(SOLD, 3, 5000); [A, B, C].forEach(u => answer(u, d1)); drain();
    for (const [width, height, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [1280, 900, 'light'], [1280, 900, 'dark']]) {
      const x = await session(browser, SEL, { width, height, scheme }), tag = `${width}×${height}, ${scheme === 'dark' ? 'тёмная' : 'светлая'}`;
      await group(x.page, SOLD); await until(x.page, () => !!document.querySelector('.overlay.show [data-crowd-sold]'));
      const v = await x.page.evaluate(() => {
        const m = document.querySelector('.overlay.show #modal'), top = m.querySelector('.crowd-step-v164'), b = top?.querySelector('[data-action="crowd-tell-all"]')?.getBoundingClientRect();
        return { card: top?.innerText.replace(/[\s\u00a0]+/g, ' '), bottom: b?.bottom, h: innerHeight, scroll: m.scrollTop, join: [...m.querySelectorAll('button')].filter(e => e.offsetParent && /Присоединиться/.test(e.textContent)).length, tells: m.querySelectorAll('[data-action="crowd-tell-all"]').length,
          open: [...m.querySelectorAll('.crowd-line-v164')].map(e => [e.querySelector('summary').textContent.trim(), e.open]), wide: m.scrollWidth - m.clientWidth, main: top?.querySelector('[data-action="crowd-tell-all"]')?.className, tall: m.scrollHeight };
      });
      check(`${tag}: «Состоялась · 3 покупателя · 5 000 ₽ за штуку · всего 15 000 ₽»`, /^Состоялась · 3 покупателя 5 000 ₽ за штуку · всего 15 000 ₽ Написать всем/.test(v.card), v);
      check(`${tag}: «Написать всем» видна без прокрутки, одна и главная; ниже имена`, v.bottom <= v.h && v.scroll === 0 && v.tells === 1 && /^btn block/.test(v.main) && /Написать всем.*(Марина К\.|Олег).*Написать/.test(v.card), v);
      check(`${tag}: «Присоединиться» нет, остальное свёрнуто`, v.join === 0 && v.open.length === 4 && v.open.every(o => !o[1]) && v.wide <= 0, v);
      await shot(x.page, `sold-${width}-${scheme}`);
      if (width === 390 && scheme === 'light') {
        await x.page.click(`${M} [data-action="crowd-tell-all"]`);
        await x.page.waitForSelector('text=Написать всем покупателям'); await x.page.keyboard.press('Escape');
        await group(x.page, SOLD); await until(x.page, () => !!document.querySelector('.overlay.show [data-crowd-sold]'));
        await x.page.evaluate(() => { document.querySelectorAll('.overlay.show .crowd-line-v164').forEach(e => { e.open = true; }); });
        check('в свёрнутых строках всё прежнее: товар, участники, получение, предложения', /Уралмаше/.test(await body(x.page)) && /Обновить статус/.test(await body(x.page)) && /Поделиться/.test(await body(x.page)));
      }
      clean(tag, x.st); await x.st.ctx.close();
    }
    {
      const x = await session(browser, OTHER); await group(x.page, SOLD); await S.settle(x.page, 800, 100);
      const t = await body(x.page);
      check('другой продавец: ни имён, ни «Написать всем», ни «Присоединиться»', !/Марина К\.|Олег|Написать всем|Присоединиться/.test(t) && /Покупка состоялась/.test(t), t);
      await x.st.ctx.close();
    }

    console.log('2. П. 839: выход во время подтверждения');
    const EXIT = make('Утюги паровые'); [B, C, D].forEach(u => join(u, EXIT)); const d2 = deal(EXIT, 3, 4000); [A, B].forEach(u => answer(u, d2));
    {
      const x = await session(browser, B); await group(x.page, EXIT);
      await until(x.page, () => !!document.querySelector('.overlay.show [data-action="crowd-exit"]'));
      const leave = async () => { await x.page.evaluate(() => { const b = document.querySelector('.overlay.show [data-action="crowd-exit"]'); b.closest('details').open = true; b.click(); }); await x.page.waitForSelector('text=Ты уже подтвердил покупку. Отказаться от неё и выйти?'); };
      await leave();
      check('вопрос и последствия словами', /Покупка продолжится без тебя\. Вернуть ответ будет нельзя/.test(await x.page.evaluate(() => document.body.innerText)));
      await shot(x.page, 'exit-ask-390');
      await x.page.click('button:text-is("Остаться")');
      check('«Остаться» — ответ на месте', admin(`select decision from public.hochu_crowd_confirmations_v210 where deal_id = ${q(d2)} and buyer_id = ${q(B.id)}`) === 'confirmed');
      await leave(); await x.page.click('button:text-is("Отказаться и выйти")');
      check('вышел: на том же экране «Твой ответ: Отказ»', await until(x.page, () => /Твой ответ:\s*Отказ/.test(document.querySelector('.overlay.show #modal')?.innerText || '')), await body(x.page));
      check('в базе — отказ, в группе его нет', admin(`select decision from public.hochu_crowd_confirmations_v210 where deal_id = ${q(d2)} and buyer_id = ${q(B.id)}`) === 'declined' && admin(`select count(*) from public.hochu_crowd_members_v200 where campaign_id = ${q(EXIT)} and buyer_id = ${q(B.id)}`) === '0');
      clean('выход', x.st); await x.st.ctx.close();
    }

    console.log('3. П. 841: подтверждение идёт без нового человека');
    for (const [who, tag] of [[null, 'гость'], [N, 'вошедший']]) {
      const x = await session(browser, who); await group(x.page, EXIT);
      const v = await x.page.evaluate(() => { const f = document.querySelector('.overlay.show .cv-foot'), b = f?.querySelector('button').getBoundingClientRect(); return { t: f?.innerText.replace(/\s+/g, ' '), ok: b?.bottom <= innerHeight }; });
      check(`${tag}: предупреждение до кнопки, кнопка «Хочу в следующую» видна`, v.t === 'Эта покупка уже собирается без тебя. Можно встать в следующую. Хочу в следующую' && v.ok, v);
      await shot(x.page, `aside-${who ? 'user' : 'guest'}-390`);
      if (who) {
        await x.page.click(`${M} .cv-foot button`);
        check('вступил: «эта покупка собирается без тебя», «Ты участвуешь» нет', await until(x.page, () => /эта покупка собирается без тебя/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && !/Ты участвуешь/.test(await body(x.page)), await body(x.page));
        await shot(x.page, 'aside-joined-390');
        [C, D].forEach(u => answer(u, d2)); drain();
        await x.page.evaluate(() => closeModal()); await group(x.page, EXIT); await until(x.page, () => !!document.querySelector('.overlay.show p[data-crowd-aside]'));
        const t = await body(x.page);
        check('после итога: «Покупка прошла без тебя», «Собрать ещё одну», «Ты участвуешь» нет', /Покупка прошла без тебя/.test(t) && /Собрать ещё одну/.test(t) && !/Ты участвуешь/.test(t), t);
        await shot(x.page, 'aside-done-390');
      }
      clean(tag, x.st); await x.st.ctx.close();
    }

    console.log('4. П. 842: цена изменилась');
    {
      const g = make('Увлажнители воздуха', 5500); [B, C].forEach(u => join(u, g)); bid(SEL, g, 3, 5000); bid(SEL, g, 3, 3000);
      for (const [width, height, scheme] of [[390, 844, 'light'], [1280, 900, 'dark']]) {
        const x = await session(browser, C, { width, height, scheme }); await group(x.page, g); await until(x.page, () => !!document.querySelector('.overlay.show [data-crowd-extra="move"]'));
        const t = await x.page.evaluate(() => document.querySelector('.overlay.show [data-crowd-extra="move"]')?.innerText.replace(/[\s\u00a0]+/g, ' '));
        check(`${width}: «Цена снизилась: было 5 000 ₽ → стало 3 000 ₽» с датой — у главной цены`, /^Цена снизилась: было 5 000 ₽ → стало 3 000 ₽, \S.+$/.test(t || '') && await x.page.evaluate(() => !!document.querySelector('.overlay.show [data-crowd-extra="move"] time[datetime]')), t);
        await x.page.evaluate(() => document.querySelector('.overlay.show [data-crowd-extra="move"]')?.scrollIntoView({ block: 'center' }));
        await shot(x.page, `move-${width}-${scheme}`); clean('цена ' + width, x.st); await x.st.ctx.close();
      }
    }

    console.log('5. П. 838: организатор недоступен; группу скрыл модератор');
    as(MOD, `select public.gimmi_moderate('user', ${q(A.id)}, true, 'safety', 'Проверяем аккаунт')`); drain();
    {
      const x = await session(browser, C);
      const note = admin(`select n.id from public.notifications n join gimmi_crowd.notice_links l on l.notification_id = n.id where n.recipient_id = ${q(C.id)} and l.stage = 'organizer' and l.campaign_id = ${q(SOLD)}`);
      await x.page.evaluate(i => { const b = document.createElement('button'); b.dataset.action = 'crowd-notice'; b.dataset.id = i; document.body.append(b); b.click(); b.remove(); }, note);
      check('участник открывает группу из уведомления: «Организатор недоступен», продавец и связь на месте', await until(x.page, () => { const t = document.querySelector('.overlay.show #modal')?.innerText || ''; return /Организатор недоступен\. Покупка остаётся в силе — договаривайся с продавцом/.test(t) && /Написать продавцу/.test(t); }), await body(x.page));
      await shot(x.page, 'organizer-out-390'); clean('участник', x.st); await x.st.ctx.close();
      const y = await session(browser, SEL); await group(y.page, SOLD); await until(y.page, () => !!document.querySelector('.overlay.show [data-crowd-sold]'));
      const t = await body(y.page);
      check('продавец: имени организатора нет, у строки «Организатор недоступен» нет «Написать»', !/Ирина/.test(t) && await y.page.evaluate(() => [...document.querySelectorAll('.overlay.show [data-crowd-buyers] li')].map(l => l.querySelectorAll('button').length).join()) .then(s => s.split(',').sort().join() === '0,1,1'), t);
      await shot(y.page, 'organizer-out-seller-390'); clean('продавец', y.st); await y.st.ctx.close();
      const z = await session(browser, N); await z.page.evaluate(i => openCrowdV43(i), SOLD);
      check('посторонний: «Группа недоступна»', await until(z.page, () => /недоступна/.test(document.body.innerText)) && !/Наушники оптом/.test(await body(z.page))); await z.st.ctx.close();
    }
    as(MOD, `select public.gimmi_moderate('user', ${q(A.id)}, false, null, '')`); drain();
    {
      const g = make('Пылесосы оптом'); join(B, g);
      const m = await session(browser, MOD);
      await m.page.evaluate(i => gimmiCore.lazy('moderation-v164.js', () => window.gimmiModeration).then(w => { w.open({ kind: 'crowd', id: i, done() {} }); }), g);
      const has = await until(m.page, () => /Скрыть группу/.test(document.querySelector('.overlay.show #modal')?.innerText || ''), null, 8000);
      check('модератор: в «Материал и меры» есть «Скрыть группу»', has, await body(m.page));
      if (has) {
        await shot(m.page, 'mod-390');
        await m.page.click(`${M} button:text-is("Скрыть группу")`);
        await m.page.selectOption('#modRuleV164', { index: 1 }); await m.page.fill('#modReasonV164', 'Просят перевести деньги заранее'); await m.page.click(`${M} button[type="submit"]`);
        check('мера записана', await until(m.page, () => /Группа скрыта/.test(document.body.innerText)) && admin(`select hidden_reason from public.hochu_crowd_campaigns_v200 where id = ${q(g)}`) === 'Просят перевести деньги заранее');
      }
      clean('модератор', m.st); await m.st.ctx.close();
      const x = await session(browser, A); await group(x.page, g); await until(x.page, () => !!document.querySelector('.overlay.show [data-crowd-hidden]'));
      check('автор видит причину и «Не согласен с решением»', /Модератор скрыл группу[\s\S]*Просят перевести деньги заранее[\s\S]*Не согласен с решением/.test(await x.page.evaluate(() => document.querySelector('.overlay.show #modal').innerText)), await body(x.page));
      await shot(x.page, 'hidden-390');
      await x.page.click(`${M} [data-action="crowd-appeal"]`); await x.page.locator('textarea:visible').last().fill('Деньги просил не я, а посторонний'); await x.page.click('button:text-is("Отправить")');
      check('возражение ушло в «Поддержку», кнопка сменилась строкой', await until(x.page, () => /Возражение отправлено — ответ придёт/.test(document.querySelector('.overlay.show #modal')?.innerText || '')) && admin(`select count(*) from hochu_service_private.tickets where owner_id = ${q(A.id)} and subject = 'Возражение: модератор скрыл группу'`) === '1', await body(x.page));
      clean('автор', x.st); await x.st.ctx.close();
    }
  } catch (error) { failed++; console.log('FAIL  сценарий прерван — ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
