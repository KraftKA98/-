// Аудит 116, пп. 668, 671, 674, 675, 676 на закрытом стенде, Chromium: чей ход в совместной покупке.
//  · 676 — чужой человек: цена продавца крупно, рядом желаемая, набор и срок в одной рамке, три шага, одно предупреждение о деньгах,
//    «Присоединиться» видна сразу (390×844, 360×740), на 1280 рамка и шаги рядом, крупный шрифт без наездов;
//  · 674 — форма цены спрашивает об автозапуске; порог набран — у продавца главная кнопка «Открыть подтверждение» и одно дело;
//  · 671 — «Подтверждаю» прямо в «Нужно сделать»; ответ в группе и отмена убирают дело без перезагрузки;
//  · 668 — «Мои дела → Группы»: вступил — группа есть с подписью «Ты участвуешь», столько же в каталоге «Мои»;
//  · 675 — срок вышел: «Не набралось: 3 из 10», «Продлить на неделю» — только организатору, «Предложить цену на 3», «Собрать заново».
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/crowd_turn_browser.cjs [папка для снимков]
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
const go = (page, name) => page.evaluate(n => { closeModal(); navigate(n); }, name);
const row = (page, kind) => page.evaluate(k => document.querySelector(`#attentionV53 .task-v164[data-kind="${k}"]`)?.innerText.replace(/\s+/g, ' ') || '', kind);
const hasRow = (page, kind) => until(page, k => { document.querySelector('#attentionV53 [data-action="tasks-unfold"][aria-expanded="false"]')?.click(); /* аудит 116, п. 689: дела свёрнуты в строку */ return !!document.querySelector(`#attentionV53 .task-v164[data-kind="${k}"]`); }, kind);
const noRow = (page, kind) => until(page, k => gimmiTasks.rows().every(x => x.kind !== k) && !document.querySelector(`#attentionV53 .task-v164[data-kind="${k}"]`), kind);
const clean = (name, st) => check(name + ': ошибок на странице нет', !st.errors.length && !st.pageErrors.length, [...st.errors, ...st.pageErrors]);

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, mk = name => S.addUser(name + n);
    const A = mk('ct_org'), B = mk('ct_b'), C = mk('ct_c'), E = mk('ct_e'), SEL = mk('ct_s');
    admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C, E, SEL].map(u => q(u.id)).join(',')})`);
    const make = (title, target = 5) => { const id = admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
      values (${q(A.id)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Одинаковые для всех, забор на Уралмаше', ${target}, now() + interval '5 days', 2000) returning id`).split('\n')[0]; join(A, id); return id; };
    const join = (u, g) => as(u, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`);
    const bid = (u, g, min, price) => as(u, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, ${min}, ${price}, 'Новые, с гарантией')`);
    const G = make('Наушники для школы');
    bid(SEL, G, 2, 1900); bid(SEL, G, 4, 1700); join(B, G); drain();

    console.log('1. п. 676: группа глазами чужого человека');
    for (const [who, width, height, scheme] of [[E, 390, 844, 'light'], [null, 360, 740, 'light'], [E, 390, 844, 'dark'], [E, 1280, 900, 'light']]) {
      const x = await session(browser, who, { width, height, scheme }), tag = `${width}×${height}${scheme === 'dark' ? ', тёмная' : ''}${who ? '' : ', гость'}`;
      await group(x.page, G);
      const v = await x.page.evaluate(() => {
        const m = document.querySelector('.overlay.show #modal'), box = m.querySelector('.crowd-visit-v164'), r = s => { const b = box?.querySelector(s)?.getBoundingClientRect(); return b ? { t: b.top, b: b.bottom, l: b.left, r: b.right } : null; }, t = box?.innerText.replace(/\s+/g, ' ') || '';
        return { price: box?.querySelector('.cv-price strong')?.textContent, size: parseFloat(getComputedStyle(box?.querySelector('.cv-price strong') || m).fontSize), frame: box?.querySelector('.cv-frame')?.innerText.replace(/\s+/g, ' '), hearts: box?.querySelectorAll('.cv-frame .card-icon-v45').length,
          steps: [...(box?.querySelectorAll('.cv-steps b') || [])].map(b => b.textContent).join(' → '), warn: (t.match(/[^.\n]*(?:предоплат|переводи)[^.\n]*/gi) || []).length, third: box?.querySelector('.cv-steps li:last-child')?.innerText, btn: r('.cv-foot .btn'), f: r('.cv-frame'), s: r('.cv-steps'), h: innerHeight, wide: m.scrollWidth - m.clientWidth,
          rows: ['.cv-get', '.crowd-terms-v52', '[data-on-click^="newCrowdBidV200("]', '[data-support-v61]'].every(s => !!box?.querySelector(s)), links: !!box?.querySelector('[data-action="report-v164"]') && !!box?.querySelector('[data-action="card-hide"]') };
      });
      check(`${tag}: в рамке цена продавца крупно, желаемая рядом, «2 из 5», срок, сердечко и «Поделиться»`, v.price === '1 900 ₽'.replace(' ', v.price?.[1]) && v.size >= 36 && /группа искала до 2\s000 ₽/.test(v.frame) && /2 из 5 участников до/.test(v.frame) && v.hearts === 2, v);
      check(`${tag}: три шага, предупреждение о деньгах одно — в третьем`, v.steps === 'Вступаешь → Подтверждаешь покупку → Забираешь и платишь продавцу' && v.warn === 1 && /предоплату никому не переводи/.test(v.third), v);
      check(`${tag}: «Присоединиться» видна сразу, без прокрутки вбок`, v.btn && v.btn.b <= v.h && v.btn.t > v.h / 2 && v.wide <= 0, v);
      check(`${tag}: получение, предложения, «Предложить цену» и помощь остались строками`, v.rows && v.links === !!who, v);
      if (width > 1000) check(`${tag}: рамка и шаги рядом`, v.s.l >= v.f.r && Math.abs(v.s.t - v.f.t) < 40, v);
      if (who && scheme === 'light' && width < 600) {
        const gap = await x.page.evaluate(() => { const r = a => document.querySelector(`.crowd-visit-v164 [data-action="${a}"]`).getBoundingClientRect(), a = r('report-v164'), b = r('card-hide'); return Math.max(b.top - a.bottom, b.left - a.right); });
        check(`${tag}: «Пожаловаться» и «Скрыть» не слиплись`, gap >= 8, gap);
        const big = await x.page.evaluate(() => { document.documentElement.style.fontSize = '24px'; document.querySelector('#modal').style.zoom = '1.4'; const box = document.querySelector('.crowd-visit-v164'), over = [...box.querySelectorAll('.cv-frame *,.cv-steps *,.cv-foot *')].filter(e => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth).map(e => e.className || e.tagName); const m = document.querySelector('#modal'); const out = { over, wide: m.scrollWidth - m.clientWidth }; document.documentElement.style.fontSize = ''; m.style.zoom = ''; return out; });
        check(`${tag}: крупнее в 1,4 раза — без наездов`, !big.over.length && big.wide <= 1, big);
      }
      await shot(x.page, `crowd-visit-${width}-${scheme}`);
      clean(tag, x.st);
      await x.st.ctx.close();
    }

    console.log('2. пп. 674 и 671: продавец открывает подтверждение, участник отвечает');
    const s = await session(browser, SEL), b = await session(browser, B);
    await go(s.page, 'activity');
    check('у продавца одно дело «Набралось 2 из 2 — открой подтверждение» с кнопкой', await hasRow(s.page, 'crowdopen') && /Набралось 2 из 2 — открой подтверждение Наушники для школы Открыть/.test(await row(s.page, 'crowdopen')) && await s.page.locator('#attentionV53 [data-kind="crowdopen"]').count() === 1, await row(s.page, 'crowdopen'));
    await shot(s.page, 'crowd-task-seller');
    await group(s.page, G);
    check('на экране группы главная кнопка продавца — «Открыть подтверждение», «Присоединиться» нет', await until(s.page, () => { const m = document.querySelector('.overlay.show #modal'), k = m.querySelector('.crowd-turn-v164 .btn'); return k?.textContent === 'Открыть подтверждение' && k.getBoundingClientRect().bottom < innerHeight && !/Присоединиться/.test(m.innerText) && /Набралось 2 из 2 — открой подтверждение/.test(m.querySelector('.crowd-block-v121')?.textContent || ''); }), await text(s.page, M));
    await shot(s.page, 'crowd-seller-ready');
    await group(b.page, G);
    check('участник видит «Ждём продавца: он откроет подтверждение»', await until(b.page, () => /Ждём продавца: он откроет подтверждение/.test(document.querySelector('.overlay.show .crowd-block-v121')?.textContent || '')), await text(b.page, M));
    calm();
    await s.page.click(M + ' .crowd-turn-v164 [data-action="crowd-start"]');
    await s.page.waitForSelector('dialog.g-ask');
    check('перед открытием — вопрос с ценой и сроком ответа', /Цена 1\s900 ₽ за штуку\. Участники получат 48 часов/.test(await text(s.page, 'dialog.g-ask')), await text(s.page, 'dialog.g-ask'));
    await s.page.click('dialog.g-ask button[value="ok"]');
    check('подтверждение открыто, дело продавца исчезло', await until(s.page, () => !!document.querySelector('.overlay.show .crowd-step-v164')) && await noRow(s.page, 'crowdopen') && admin(`select status from public.hochu_crowd_deals_v210 where campaign_id = ${q(G)}`) === 'confirming', await text(s.page, M));
    drain();
    await b.page.evaluate(() => { closeModal(); navigate('activity'); return gimmiTasks.load(true); }); await b.page.evaluate(() => { attentionCacheV138 = null; return gimmiTasks.load(true); });
    check('у участника одно дело: цена, срок и «Подтверждаю»', await hasRow(b.page, 'crowd') && /Берёшь за 1\s900 ₽\? Ответь до .+ Наушники для школы Подтверждаю/.test(await row(b.page, 'crowd')) && await b.page.locator('#attentionV53 .task-v164').count() === 1, await text(b.page, '#attentionV53'));
    await shot(b.page, 'crowd-task-buyer');
    calm();
    await b.page.click('#attentionV53 [data-kind="crowd"] [data-action="task-answer"]');
    check('нажал в строке — дело ушло сразу, ответ записан', await noRow(b.page, 'crowd') && await (async () => { for (let i = 0; i < 40; i++) { if (admin(`select count(*) from public.hochu_crowd_confirmations_v210 where buyer_id = ${q(B.id)} and decision = 'confirmed'`) === '1') return true; await new Promise(r => setTimeout(r, 400)); } return false; })());
    check('после ответа дело не вернулось', await b.page.evaluate(() => { attentionCacheV138 = null; return gimmiTasks.load(true); }).then(() => noRow(b.page, 'crowd')));

    const a = await session(browser, A);
    await go(a.page, 'activity');
    check('у организатора дело ещё есть', await hasRow(a.page, 'crowd'));
    await group(a.page, G);
    calm();
    await a.page.click(M + ' .crowd-foot-v164 .btn.ghost');
    await a.page.waitForSelector('dialog.g-ask'); await a.page.click('dialog.g-ask button[value="ok"]');
    check('ответил на экране группы — дело исчезло без перезагрузки', await noRow(a.page, 'crowd'), await text(a.page, '#attentionV53'));
    drain();
    await group(b.page, G);
    check('итог словами: «Не состоялась: согласился 1 из 2» и что дальше', await until(b.page, () => /Не состоялась: согласился 1 из 2\s*Никто никому не должен\. Группа набирает дальше/.test(document.querySelector('.overlay.show [data-crowd-result]')?.innerText || '')), await text(b.page, M));
    await shot(b.page, 'crowd-failed-buyer');
    /* отмена подтверждения, пока дело на экране */
    const G2 = make('Термосы стальные'); join(B, G2); const b2 = bid(SEL, G2, 2, 1500);
    const deal2 = as(SEL, `select public.hochu_crowd_open_deal_v211(${q(b2)}::uuid)`); drain();
    await go(b.page, 'activity'); await b.page.evaluate(() => { attentionCacheV138 = null; return gimmiTasks.load(true); });
    const was = await hasRow(b.page, 'crowd');
    admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(deal2)}; select public.hochu_crowd_expire_batch_v215()`); drain();
    await b.page.evaluate(() => loadNotifications());
    check('подтверждение отменено — дело исчезло, когда пришло уведомление об итоге', was && await noRow(b.page, 'crowd'), [was, await text(b.page, '#attentionV53')]);

    console.log('3. п. 674: форма цены');
    const G3 = make('Кофе вскладчину'); join(B, G3);
    await group(s.page, G3);
    await s.page.evaluate(id => newCrowdBidV200(id), G3);
    const form = M + ' form[data-action-submit="crowd-bid"]';
    await s.page.waitForSelector(form);
    check('вопрос об автозапуске включён, рядом сказано о раннем запуске', await s.page.isChecked(form + ' [name=auto]') && /может открыться раньше, чем наберётся людей на следующую скидку/.test(await text(s.page, M)));
    await shot(s.page, 'crowd-bid-form');
    await s.page.fill(form + ' [name=min]', '3'); await s.page.fill(form + ' [name=price]', '1 500 ₽');
    calm(); await s.page.click(form + ' button.btn.block');
    check('цена отправлена, автозапуск включён', await until(s.page, () => /До твоей цены 1\s500 ₽ не хватает: 1 человека/.test(document.querySelector('.overlay.show .crowd-turn-v164')?.innerText || '')) && admin(`select unit_price || ' ' || auto_open_enabled from public.hochu_crowd_bids_v200 where campaign_id = ${q(G3)}`) === '1500.00 true', [admin(`select unit_price || ' ' || auto_open_enabled from public.hochu_crowd_bids_v200 where campaign_id = ${q(G3)}`), await text(s.page, M)]);
    as(SEL, `select public.hochu_crowd_set_auto_open_v212(${q(admin(`select id from public.hochu_crowd_bids_v200 where campaign_id = ${q(G3)}`))}::uuid, false)`);
    await s.page.evaluate(() => closeModal()); await group(s.page, G3); await s.page.evaluate(id => newCrowdBidV200(id), G3); await s.page.waitForSelector(form);
    await s.page.fill(form + ' [name=min]', '3');
    check('у уже созданной цены отметка показывает её настройку, а не включается сама', !await s.page.isChecked(form + ' [name=auto]'));

    console.log('4. п. 668: «Мои дела → Группы» и каталог «Мои»');
    const e = await session(browser, E);
    const mine = async () => { await e.page.evaluate(() => { closeModal(); navigate('activity'); setActivityV34('crowd'); }); await until(e.page, () => !!document.querySelector('#activity [data-on-click="newCrowdV200()"]')); return e.page.evaluate(() => [...document.querySelectorAll('#activity .crowd-card-v44')].map(x => x.querySelector('.chip').textContent.trim() + ' · ' + x.querySelector('h3').textContent)); };
    check('пока не вступил — пусто', !(await mine()).length);
    await group(e.page, G3); calm(); await e.page.click(M + ' .cv-foot .btn');
    await until(e.page, () => /Ты участвуешь/.test(document.querySelector('.overlay.show .participation-v61')?.textContent || ''));
    const list = await mine();
    check('вступил — группа сразу здесь с подписью «Ты участвуешь»', list.join() === 'Ты участвуешь · Кофе вскладчину', list);
    await shot(e.page, 'crowd-my-groups');
    await e.page.evaluate(() => navigate('crowd')); await e.page.click('[data-action="crowd-state"][data-state="mine"]');
    check('в каталоге «Мои» — столько же', await until(e.page, () => crowdMineV164?.length === 1 && document.querySelectorAll('#catalogRequests .crowd-card-v44').length === 1), await text(e.page, '#catalogRequests'));
    as(E, `select public.hochu_crowd_membership_v200(${q(G3)}::uuid, false)`);
    check('вышел — исчезла', !(await mine()).length);
    clean('участник', e.st); await e.st.ctx.close();

    console.log('5. п. 675: срок вышел');
    const G4 = make('Детские лыжные комплекты', 10); [B, C].forEach(u => join(u, G4)); bid(SEL, G4, 5, 1800);
    admin(`update public.hochu_crowd_campaigns_v200 set ends_at = now() - interval '1 minute' where id = ${q(G4)}; select gimmi_crowd.end_due()`); drain();
    await group(b.page, G4);
    check('участник: «Не набралось: 3 из 10», никто никому не должен, «Продлить» нет', await until(b.page, () => /Не набралось: 3 из 10/.test(document.querySelector('.overlay.show .crowd-block-v121')?.textContent || '') && /Никто никому не должен/.test(document.querySelector('.overlay.show .crowd-block-v121').textContent)) && !await b.page.locator(M + ' [data-action="crowd-extend"]').count(), await text(b.page, M));
    await shot(b.page, 'crowd-ended-member');
    await group(s.page, G4);
    check('продавец: «Предложить цену на 3»', await until(s.page, () => document.querySelector('.overlay.show [data-action="crowd-offer"]')?.textContent === 'Предложить цену на 3'), await text(s.page, M));
    await s.page.click(M + ' [data-action="crowd-offer"]'); await s.page.waitForSelector(form);
    check('форма ограничена теми, кто собрался', await s.page.evaluate(f => { const i = document.querySelector(f + ' [name=min]'); return i.max === '3' && i.value === '3'; }, form));
    await group(a.page, G4);
    await a.page.waitForSelector(M + ' [data-action="crowd-extend"]');
    await shot(a.page, 'crowd-ended-org');
    await a.page.click(M + ' [data-action="crowd-again"]');
    check('«Собрать заново» — форма заполнена по прошлой группе', await until(a.page, () => { const f = document.querySelector('.overlay.show #crowdFormV43'); return f?.elements.title.value === 'Детские лыжные комплекты' && f.elements.target.value === '10' && Number(f.elements.wanted_price.value) === 2000 && f.elements.city.value === 'Екатеринбург'; }), await text(a.page, M));
    await a.page.evaluate(() => closeModal());
    await group(a.page, G4); await a.page.waitForSelector(M + ' [data-action="crowd-extend"]'); calm();
    await a.page.click(M + ' [data-action="crowd-extend"]');
    check('организатор продлил — группа снова набирает', await until(a.page, () => /Группа набирается/.test(document.querySelector('.overlay.show .crowd-block-v121')?.textContent || '') && !document.querySelector('.overlay.show [data-action="crowd-extend"]')) && admin(`select ends_at > now() + interval '6 days' from public.hochu_crowd_campaigns_v200 where id = ${q(G4)}`) === 't', await text(a.page, M));
    clean('организатор', a.st); clean('продавец', s.st); clean('участник', b.st);
  } catch (error) { failed++; console.log('FAIL  сценарий прервался — ' + error.stack); }
  finally { await browser.close(); server.close(); }
  console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
  process.exit(failed ? 1 : 0);
})();
