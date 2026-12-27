// ГИММИ (новый аудит, пп. 409, 416, 422, 423, 479, 480, 613) на закрытом стенде, Chromium: встречи и группы.
//  · 416 — совместные покупки одной вкладкой каталога: плитка, меню, прежние адреса, «Набирают · Завершённые · Мои»;
//  · 422 — окно подтверждения: карточка шага и ответ видны без прокрутки на 390×844 и 320×568, вопрос только перед отказом;
//  · 423 — окно встречи: билет; бесплатная, платная, отменённая; главное видно без прокрутки;
//  · 479, 480 — «Ты идёшь?» после переноса и место из резерва со сроком: окно, уведомление, «Нужно сделать»;
//  · 409 — гость по ссылке видит группу «Вместе дешевле», «Хочу такой же» ведёт через вход сразу в группу;
//  · 613 — «Поделиться» даёт адреса open/<вид>/, страница открывает нужное, прежние адреса работают.
// Запуск: STAND_DB=<стенд> PORT=<порт> node supabase/tests/groups_v164_browser.cjs [папка для снимков] ; ONLY=416,409 — только эти разделы.
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || 12701), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '', ONLY = (process.env.ONLY || '416,422,423,479,409,613').split(',');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 900))); };
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const text = (page, sel = '.overlay.show #modal') => page.evaluate(s => (document.querySelector(s)?.innerText || '').replace(/\s+/g, ' '), sel);
const as = (who, sql) => { calm(); return S.runAs(who, sql); };
const PHONE = { width: 390, height: 844 }, SMALL = { width: 320, height: 568 };
const shot = async (page, name) => { if (SHOTS) { await S.settle(page, 1500, 150); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const session = async (browser, who, { desktop = false, size, dark = false, path = '' } = {}) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop, context: desktop ? { viewport: { width: 1280, height: 800 } } : size ? { viewport: size, screen: size } : { viewport: PHONE, screen: PHONE } });
  if (dark) await st.ctx.addInitScript(() => { try { localStorage.setItem('gimi-theme-v78', 'dark'); } catch {} });
  await st.ctx.addInitScript(() => { window.shared = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async x => { window.shared.push(x); } }); });
  const page = await st.open(path);
  page.setDefaultTimeout(12000);
  await until(page, w => typeof db !== 'undefined' && !!db && (!w || (!!user && !!profile)), !!who);
  return { st, page };
};
const clean = async (tag, s) => {
  check(`${tag}: ошибок на странице нет`, !s.st.pageErrors.length && !s.st.errors.length, [...s.st.pageErrors, ...s.st.errors]);
  await s.st.ctx.close();
};
/* Элементы целиком в видимой части окна, ничем не закрыты; окно не шире экрана. */
const seen = (page, list) => page.evaluate(list => {
  const bad = [], m = document.querySelector('.overlay.show .modal');
  if (m && m.scrollTop > 0) bad.push('окно прокручено: ' + m.scrollTop);
  if (document.documentElement.scrollWidth > innerWidth + 1 || (m && m.scrollWidth > m.clientWidth + 1)) bad.push('шире экрана');
  for (const s of list) {
    const x = document.querySelector('.overlay.show ' + s), r = x?.getBoundingClientRect();
    if (!r?.height) { bad.push('нет: ' + s); continue; }
    if (r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1) { bad.push(`${s}: ${Math.round(r.top)}–${Math.round(r.bottom)} из ${innerHeight}`); continue; }
    const at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 2);
    if (at && !x.contains(at) && !at.contains(x)) bad.push(s + ' закрыт: ' + (at.className || at.tagName));
  }
  return bad;
}, list);
const opened = page => page.waitForFunction(() => document.fonts.ready.then(() => !document.querySelector('.overlay.show .loader')));

const n = Date.now() % 1e6, person = name => S.addUser(name + n);
const old = list => admin(`update auth.users set created_at = now() - interval '90 days' where id in (${list.map(u => q(u.id)).join(',')})`);
const group = (who, title, days = 5) => admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price)
  values (${q(who.id)}, ${q(title)}, 'Техника', 'Екатеринбург', 'Берём вместе, доставка в один адрес', 10, now() + interval '${days} days', 3000) returning id`).split('\n')[0];

/* ── 416 ── */
async function tab(browser) {
  console.log('\n416. Одна вкладка каталога');
  const A = person('g4a'), B = person('g4b');
  old([A, B]);
  const live = group(A, 'Кофемолки жерновые ' + n), mine = group(B, 'Чайники стеклянные ' + n), past = group(A, 'Лампы настольные ' + n);
  admin(`set session_replication_role = replica; update public.hochu_crowd_campaigns_v200 set status = 'closed', ends_at = now() - interval '1 hour' where id = ${q(past)}; set session_replication_role = origin`);
  const list = page => page.evaluate(() => [...document.querySelectorAll('#catalogRequests [data-crowd-card-v43]')].map(x => x.dataset.crowdCardV43));
  const has = (page, id) => until(page, id => !!document.querySelector(`#catalogRequests [data-crowd-card-v43="${id}"]`), id);
  const s = await session(browser, B), p = s.page;
  await p.evaluate(() => navigate('home'));
  await p.locator('#home [data-on-click*="crowd"]:visible, #home [data-section="joint"]:visible').first().click().catch(() => p.evaluate(() => navigate('crowd')));
  check('плитка главной открывает вкладку каталога', await until(p, () => mode === 'catalog' && catalogKindV60 === 'crowd' && document.getElementById('catalog').classList.contains('active')), await p.evaluate(() => [mode, catalogKindV60]));
  check('отдельной страницы больше нет', await p.evaluate(() => !document.getElementById('crowd')));
  check('внизу подсвечен «Каталог»', await until(p, () => [...document.querySelectorAll('nav [data-page].active, nav [data-page][aria-current=page]')].some(x => x.dataset.page === 'catalog')));
  check('«Набирают»: открытая есть, завершённой нет', await has(p, live) && !(await list(p)).includes(past), await list(p));
  await shot(p, '416-open-390');
  await p.click('[data-action="crowd-state"][data-state="closed"]');
  check('«Завершённые»: завершённая есть, открытых нет', await has(p, past) && !(await list(p)).includes(live), await list(p));
  await p.click('[data-action="crowd-state"][data-state="mine"]');
  check('«Мои»: только своя группа', await has(p, mine) && !(await list(p)).includes(live) && await p.locator('[data-action="crowd-all-mine"]').count() === 1, await list(p));
  check('«Мои»: строка вкладок над списком', await p.evaluate(() => document.querySelector('.cstate-v164').getBoundingClientRect().top < document.getElementById('crowdMineV164').getBoundingClientRect().top));
  await shot(p, '416-mine-390');
  check('строка вкладок не шире экрана', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check('адрес вкладки — ?go=crowd', await until(p, () => new URLSearchParams(location.search).get('go') === 'crowd'), await p.evaluate(() => location.search));
  await p.reload();
  check('после обновления — та же вкладка', await until(p, () => !!user && mode === 'catalog' && catalogKindV60 === 'crowd'));
  await p.locator('#catalog summary:has(~ * #crowdHowV164)').first().click();
  await p.click('#crowdHowV164');
  check('«Как это работает» — в «⋯»', await until(p, () => /Участие бесплатное и не обязывает покупать/.test(document.querySelector('.overlay.show #modal')?.textContent || '')), await text(p));
  await p.evaluate(() => closeModal());
  await p.click('[data-action="crowd-watch"]');
  check('колокольчик открывает «Сообщить о новом наборе»', await until(p, () => !!document.querySelector('.overlay.show #modal form')), await text(p));
  await p.evaluate(() => { closeModal(); navigate('meet'); });
  check('«Идём вместе» тоже подсвечивает «Каталог»', await until(p, () => mode === 'meet' && [...document.querySelectorAll('nav [data-page].active, nav [data-page][aria-current=page]')].some(x => x.dataset.page === 'catalog')));
  await clean('416 телефон', s);
  const g = await session(browser, null, { path: '?crowd=' + live });
  check('прежняя ссылка ?crowd= у гостя открывает нужную покупку', await until(g.page, t => (document.querySelector('.overlay.show #modal')?.textContent || '').includes(t), 'Кофемолки жерновые ' + n), await text(g.page));
  await clean('416 гость', g);
  const d = await session(browser, B, { desktop: true, dark: true, path: '?go=crowd' });
  check('компьютер, тёмная тема: ?go=crowd открывает вкладку', await has(d.page, live));
  await shot(d.page, '416-open-1280-dark');
  await d.page.setViewportSize(SMALL);
  check('320 px: вкладка не шире экрана', await until(d.page, () => document.documentElement.scrollWidth <= innerWidth + 1));
  await shot(d.page, '416-open-320-dark');
  await clean('416 компьютер', d);
}

/* ── 422 ── */
async function confirmStep(browser) {
  console.log('\n422. Окно подтверждения');
  const A = person('g2a'), B = person('g2b'), C = person('g2c'), D = person('g2d'), SEL = person('g2s');
  old([A, B, C, D, SEL]);
  const G = group(A, 'Обогреватели конвекторные ' + n);
  for (const u of [A, B, C, D]) as(u, `select public.hochu_crowd_membership_v200(${q(G)}::uuid, true)`);
  const bid = as(SEL, `select public.hochu_crowd_bid_v200(${q(G)}::uuid, 3, 2500, 'Новые, гарантия год')`);
  const deal = as(SEL, `select public.hochu_crowd_open_deal_v211(${q(bid)}::uuid)`);
  admin('select gimmi_outbox.drain(500)');
  const answer = who => admin(`select decision from public.hochu_crowd_confirmations_v210 where deal_id = ${q(deal)} and buyer_id = ${q(who.id)}`);
  const open = async page => { await page.evaluate(id => { openCrowdV43(id); }, G); const ok = await until(page, () => !!document.querySelector('.overlay.show .crowd-step-v164')); await opened(page); return ok; };
  const NEED = ['.crowd-step-v164 h3', '.crowd-step-v164 .crowd-clock', '.crowd-step-v164 .cs-price', '.crowd-step-v164 [data-crowd-count]', '.crowd-foot-v164 p', '.crowd-foot-v164 .btn.ghost', '.crowd-foot-v164 [data-main-action-v51]'];
  for (const [who, size, dark, tag] of [[B, PHONE, false, '390'], [C, SMALL, true, '320-dark']]) {
    const s = await session(browser, who, { size, dark });
    check(`${tag}: группа открылась карточкой шага`, await open(s.page), await text(s.page));
    const bad = await seen(s.page, NEED);
    check(`${tag}: шаг, срок, цена, счёт, строка про деньги и обе кнопки видны без прокрутки`, !bad.length, bad);
    const lines = await s.page.evaluate(() => [...document.querySelectorAll('.overlay.show .crowd-line-v164')].map(x => [x.tagName, x.open, x.querySelector('summary').getBoundingClientRect().height >= 44]));
    check(`${tag}: остальное — тремя закрытыми строками`, lines.length === 3 && lines.every(x => x[0] === 'DETAILS' && !x[1] && x[2]), lines);
    check(`${tag}: «Твой шаг»`, /Твой шаг/.test(await text(s.page, '.overlay.show .crowd-step-v164')));
    await shot(s.page, '422-step-' + tag);
    if (who === B) {
      await s.page.click('.overlay.show .crowd-foot-v164 [data-main-action-v51]');
      check('«Подтверждаю» — одно нажатие, без вопроса', await until(s.page, () => /Ждём остальных/.test(document.querySelector('.overlay.show .crowd-step-v164')?.textContent || '') && document.querySelector('.overlay.show .crowd-foot-v164').hidden) && !(await s.page.locator('dialog[open]').count()), await text(s.page));
      check('в базе — согласие', answer(B) === 'confirmed');
      check('после ответа карточка шага на виду', await until(s.page, () => document.querySelector('.overlay.show .modal').scrollTop === 0) && !(await seen(s.page, ['.crowd-step-v164 h3', '.crowd-step-v164 [data-crowd-mine]'])).length);
      await shot(s.page, '422-wait-390');
    } else {
      await s.page.click('.overlay.show .crowd-foot-v164 .btn.ghost');
      await s.page.waitForSelector('dialog.g-ask');
      check('перед отказом — короткий вопрос', /Точно отказываешься\?/.test(await text(s.page, 'dialog.g-ask')) && /Изменить ответ потом нельзя/.test(await text(s.page, 'dialog.g-ask')));
      await s.page.click('dialog.g-ask button:not([value="ok"])');
      check('«Вернуться» ответа не записывает', await until(s.page, () => !document.querySelector('dialog.g-ask')) && answer(C) === '');
      await s.page.click('.overlay.show .crowd-foot-v164 .btn.ghost');
      await s.page.click('dialog.g-ask button[value="ok"]');
      check('отказ записан и показан', await until(s.page, () => /Твой ответ: Отказ/i.test(document.querySelector('.overlay.show .crowd-step-v164')?.textContent || '')), await text(s.page));
    }
    await clean('422 ' + tag, s);
  }
  const v = await session(browser, SEL, { desktop: true });
  check('продавец: «Ждём двоих», кнопок ответа нет', await open(v.page) && /Ждём двоих/.test(await text(v.page, '.overlay.show .crowd-step-v164')) && await v.page.evaluate(() => document.querySelector('.overlay.show .crowd-foot-v164').hidden), await text(v.page));
  await shot(v.page, '422-seller-1280');
  await clean('422 продавец', v);
}

/* ── 423, 479, 480 ── */
const meet = (who, title, needed, price, status, people) => {
  const [m, p] = admin(`with m as (insert into gimi_meet_private.meets (author_id, title, format, city, needed, status, terms_version, description) values (${q(who.id)}, ${q(title)}, 'football', 'Екатеринбург', ${needed}, ${q(status)}, 1, 'Уровень любой, мяч есть. Возьми сменную обувь и воду.') returning id),
    p as (insert into gimi_meet_private.proposals (meet_id, proposer_id, starts_at, address, price_per_person, confirm_deadline, status) select id, ${q(who.id)}, now() + interval '4 days', 'ул. Ленина, 5, манеж, поле 3', ${price}, now() + interval '3 days', 'accepted' from m returning id, meet_id),
    c as (insert into gimi_meet_private.confirmations (meet_id, user_id, terms_version, state) select m.id, u, 1, 'confirmed' from m, unnest(array[${people.map(x => q(x.id)).join(',')}]::uuid[]) u)
    select meet_id || '|' || id from p`).trim().split('|');
  admin(`update gimi_meet_private.meets set chosen_proposal_id = ${q(p)} where id = ${q(m)}`);
  return m;
};
const showMeet = async (page, id) => { await page.evaluate(id => gimiMeetV101.open(id), id); const ok = await until(page, id => !!document.querySelector(`.overlay.show [data-meet-detail-v101="${id}"] .meet-ticket-v164`), id); await opened(page); return ok; };
async function ticket(browser) {
  console.log('\n423. Окно встречи — билет');
  const A = person('g3a'), P = person('g3p'), V = person('g3v');
  admin(`insert into gimi_meet_private.config (key, value) values ('pay_mode', 'test') on conflict (key) do update set value = excluded.value`);
  const real = new Date(Date.now() + 4 * 864e5).getDay(), wrong = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу'][(real + 2) % 7];
  const free = meet(A, 'Футбол в ' + wrong, 6, 0, 'terms_set', [P]), paid = meet(A, 'Картинг вечером', 10, 1500, 'terms_set', []), dead = meet(A, 'Настолки у окна', 6, 0, 'cancelled', [P]);
  admin(`update gimi_meet_private.meets set closed_reason = 'Заболел тренер' where id = ${q(dead)}`);
  const NEED = ['.meet-when-v164', '.meet-place-v164', '.meet-dots-v164', '.meet-left-v164', '.meet-foot-v164 .btn.ghost', '.meet-foot-v164 [data-main-action-v51]'];
  for (const [size, dark, tag] of [[PHONE, false, '390'], [SMALL, true, '320-dark']]) {
    const s = await session(browser, V, { size, dark }), p = s.page;
    check(`${tag}: бесплатная встреча открылась`, await showMeet(p, free), await text(p));
    let bad = await seen(p, NEED), t = await text(p);
    check(`${tag}: время, место, кружки, «Ещё …» и обе кнопки видны без прокрутки`, !bad.length, bad);
    check(`${tag}: «Интересно» и «Участвую · бесплатно», слов «аванс» и «0 ₽» нет`, /интересно/i.test(t) && /Участвую · бесплатно/.test(t) && !/аванс/i.test(t) && !/(^|\D)0 ₽/.test(t), t);
    check(`${tag}: предупреждение о дне недели в названии`, /В названии — [а-я]+, а встреча назначена на (понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье), \d/.test(t), t);
    check(`${tag}: шесть кружков, один занят, «Ещё 5 человек»`, await p.evaluate(() => document.querySelectorAll('.overlay.show .meet-dots-v164 i').length === 6 && document.querySelectorAll('.overlay.show .meet-dots-v164 i.is-on').length === 1) && /Ещё 5 человек до /.test(t), t);
    await shot(p, '423-free-' + tag);
    check(`${tag}: платная встреча открылась`, await showMeet(p, paid));
    bad = await seen(p, NEED); t = await text(p);
    check(`${tag}: у платной — цена на кнопке и строка про аванс`, !bad.length && /Участвую · 1 500 ₽/.test(t) && /Аванс 30%/.test(t), [bad, t]);
    await shot(p, '423-paid-' + tag);
    check(`${tag}: отменённая — причина, без кнопок участия`, await showMeet(p, dead) && /Встреча отменена\. Заболел тренер/.test(await text(p)) && !/Участвую|аванс/i.test(await text(p)), await text(p));
    await shot(p, '423-dead-' + tag);
    if (!dark) {
      await showMeet(p, free);
      await p.click('.overlay.show .meet-foot-v164 [data-meet-act-v101="interest"]');
      check('«Интересно» отмечается', await until(p, () => document.querySelector('.overlay.show .meet-foot-v164 [data-meet-act-v101="uninterest"]')?.getAttribute('aria-pressed') === 'true'), await text(p));
    }
    await clean('423 ' + tag, s);
  }
  const s = await session(browser, A, { desktop: true });
  check('автор на компьютере: окно открылось, есть «Обновить название»', await showMeet(s.page, free) && /Обновить название/.test(await text(s.page)), await text(s.page));
  await shot(s.page, '423-author-1280');
  await clean('423 автор', s);
}
async function answers(browser) {
  console.log('\n479, 480. Перенос и резерв');
  const A = person('g9a'), P1 = person('g9p'), P2 = person('g9q'), R = person('g9r'), RULES = '2026-12-03';
  admin(`insert into gimi_meet_private.config (key, value) values ('rules_version', ${q(RULES)}) on conflict (key) do update set value = excluded.value`);
  const act = (who, action, data) => as(who, `select public.gimi_meet_v101(${q(action)}, ${q(JSON.stringify({ adult: true, rules: true, rules_version: RULES, ...data }))}::jsonb)`);
  const M = meet(A, 'Футбол во дворе школы', 3, 0, 'terms_set', [P1, P2]);
  act(R, 'confirm', { id: M });
  act(A, 'change_terms', { id: M, starts_at: new Date(Date.now() + 5 * 864e5).toISOString(), tz: 'Asia/Yekaterinburg' });
  const asked = who => admin(`select coalesce((select state || (asked_from is not null)::text from gimi_meet_private.confirmations where meet_id = ${q(M)} and user_id = ${q(who.id)}), 'нет')`);
  check('после переноса место за каждым, вопрос задан', asked(P1) === 'confirmedtrue' && asked(P2) === 'confirmedtrue', [asked(P1), asked(P2)]);
  let s = await session(browser, P1), p = s.page;
  check('в «Нужно сделать» — «ты идёшь?» с кнопкой «Иду»', await p.evaluate(() => navigate('activity')) === undefined && await until(p, () => !!document.querySelector('#attentionV53 [data-action="tasks-unfold"]')) && await p.click('#attentionV53 [data-action="tasks-unfold"]') === undefined && await until(p, () => [...document.querySelectorAll('.page.active, .overlay.show #modal')].some(x => /Встречу перенесли на .* ты идёшь\?/.test(x.textContent.replace(/\s+/g, ' ')))), (await text(p, '.page.active')).slice(0, 600));
  await shot(p, '479-todo-390');
  await p.evaluate(() => navigate('meet'));
  check('на карточке встречи — метка «нужен ответ»', await until(p, id => /нужен ответ/.test(document.querySelector(`#meet [data-meet-card-v101="${id}"]`)?.textContent || ''), M), (await text(p, '#meet')).slice(0, 600));
  check('окно встречи: прежнее время, вопрос, «Иду» и «Не смогу» на виду', await showMeet(p, M) && /Раньше:/.test(await text(p)) && !(await seen(p, ['.meet-ask-v164 h3', '[data-meet-act-v101="decline"]', '[data-meet-act-v101="stay"]'])).length, [await text(p), await seen(p, ['.meet-ask-v164 h3', '[data-meet-act-v101="decline"]', '[data-meet-act-v101="stay"]'])]);
  await shot(p, '479-ask-390');
  await p.click('.overlay.show [data-meet-act-v101="stay"]');
  check('«Иду»: вопрос снят, место за человеком', await until(p, () => !document.querySelector('.overlay.show .meet-ask-v164') && /Ты участвуешь/.test(document.querySelector('.overlay.show #modal').textContent)) && asked(P1) === 'confirmedfalse', [asked(P1), await text(p)]);
  await clean('479 «Иду»', s);
  s = await session(browser, A); p = s.page;
  await showMeet(p, M);
  await p.click('.overlay.show .meet-people-v101 summary');
  check('организатор видит, кто ещё не ответил', await until(p, () => [...document.querySelectorAll('.overlay.show .meet-people-v101 li')].filter(x => /ещё не ответил/.test(x.textContent)).length === 2), await text(p));
  await clean('479 организатор', s);
  s = await session(browser, P2); p = s.page;
  await p.evaluate(() => openNotifications());
  await p.locator('.overlay.show .notif', { hasText: 'Встречу перенесли' }).getByRole('button', { name: 'Не смогу' }).click();
  check('«Не смогу» прямо из уведомления освобождает место', await until(p, () => /Место освобождено/.test(document.body.textContent)) && asked(P2) !== 'confirmedtrue', asked(P2));
  await clean('479 «Не смогу»', s);
  /* резерв: собранная встреча, один в очереди, место освободилось */
  const M2 = meet(A, 'Волейбол на песке', 3, 0, 'terms_set', [P1, P2]);
  const last = person('g9t');
  act(last, 'confirm', { id: M2 }); act(R, 'reserve', { id: M2 }); act(P1, 'decline', { id: M2 });
  s = await session(browser, R); p = s.page;
  check('резерв: «Место за тобой до …, потом предложим следующему», кнопка «Занять место»', await showMeet(p, M2) && /Место за тобой (сегодня до \d\d:\d\d|до .+), потом предложим следующему/.test(await text(p)) && !(await seen(p, ['[data-meet-form-v101="join"]'])).length, await text(p));
  await shot(p, '480-seat-390');
  await p.click('.overlay.show [data-meet-form-v101="join"]');
  await p.check('.overlay.show .meet-consent-v101 [name=adult]');
  await p.check('.overlay.show .meet-consent-v101 [name=rules]');
  await p.click('.overlay.show .meet-pay-v101 [data-meet-act-v101="pay_start"]');
  check('место занято', await until(p, () => /Ты участвуешь/.test(document.querySelector('.overlay.show #modal')?.textContent || '')) && admin(`select state from gimi_meet_private.confirmations where meet_id = ${q(M2)} and user_id = ${q(R.id)}`) === 'confirmed', await text(p));
  await clean('480', s);
}

/* ── 409 ── */
async function guest(browser) {
  console.log('\n409. Гость по ссылке на группу «Вместе дешевле»');
  let owner = admin('select user_id from public.hochu_owners order by created_at, user_id limit 1');
  if (!owner) { owner = person('g0o').id; admin(`insert into public.hochu_owners (user_id, created_at) values (${q(owner)}, now() - interval '10 years')`); }
  const B = [1, 2, 3].map(i => person('g0b' + i)), N = person('g0n'), SEL = person('g0s');
  old([...B, N, SEL]);
  const ids = B.map((b, i) => as(b, `insert into public.requests (buyer_id, title, description, category, city, budget, quantity) values (${q(b.id)}, 'Наушники Sony WH-1000XM5', ${q('Бренд / марка: Sony\nМодель: WH-1000XM5\nСостояние: Новое\nЧёрные.')}, 'Наушники', 'Екатеринбург', ${30000 + i * 1000}, 1) returning id`).trim());
  admin('select gimmi_outbox.drain()');
  const star = admin(`select s.id from gimmi_v151_stars.stars s join gimmi_v151_stars.candidates c on c.star_id = s.id where c.request_id = ${q(ids[2])} and s.status = 'open'`);
  B.forEach((b, i) => as(b, `select public.gimmi_stars_v151('join', ${q(JSON.stringify({ id: star, request_id: ids[i] }))}::jsonb)`));
  as(SEL, `select public.gimmi_stars_v151('offer', ${q(JSON.stringify({ id: star, base_price: 29500, tiers: [{ min: 3, price: 27000 }, { min: 5, price: 25000 }], max_buyers: 10, stock: 10, days: 7, details: 'Гарантия' }))}::jsonb)`);
  const s = await session(browser, null, { path: '#star/' + star }), p = s.page;
  check('гость видит товар, город, сколько вместе и сколько до скидки', await until(p, () => /Уже вместе: 3 покупателя\. Ещё 2/.test(document.querySelector('.overlay.show [data-star-people]')?.textContent || '')), await text(p));
  const t = await text(p);
  check('категория, дни и отметка о продавце; цен, бюджетов и имён нет', /Наушники · Екатеринбург/.test(t) && /Осталось \d+ (день|дня|дней)/.test(t) && /продавец пока не проверен/.test(t) && !/27 000|25 000|29 500|30 000|31 000|32 000|Тест g0/.test(t), t);
  await shot(p, '409-guest-390');
  await p.fill('.overlay.show [data-star-want] [name=budget]', '28000');
  await p.click('.overlay.show [data-star-want] [type=submit]');
  await p.waitForSelector('.overlay.show input[name=email]');
  check('«Хочу такой же» ведёт ко входу; номер и бюджет — не в адресе', await p.evaluate(() => !/28000|star/.test(location.href)), p.url());
  s.st.who = N;
  await p.fill('.overlay.show input[name=email]', N.email);
  await p.fill('.overlay.show input[name=password]', 'secret-password');
  await p.click('.overlay.show button[type=submit][value=login]');
  check('после входа — сразу в группе', await until(p, () => /Ты в группе/.test(document.querySelector('.overlay.show .sv151-me')?.textContent || ''), null, 25000), await text(p));
  check('желание создано с бюджетом из формы, участие записано', admin(`select count(*) from public.requests where buyer_id = ${q(N.id)} and budget = 28000`) === '1' && admin(`select count(*) from gimmi_v151_stars.members where star_id = ${q(star)} and buyer_id = ${q(N.id)}`) === '1');
  check('записка стёрта', await p.evaluate(() => localStorage.getItem('gimmi-star-wish-v164') === null));
  await clean('409', s);
  const d = await session(browser, null, { desktop: true, dark: true, path: 'open/crowd/?star=' + star });
  check('ссылка open/crowd/?star= приводит к той же группе', await until(d.page, () => /Уже вместе: 4/.test(document.querySelector('.overlay.show [data-star-people]')?.textContent || '')), [d.page.url(), await text(d.page)]);
  await shot(d.page, '409-guest-1280-dark');
  await clean('409 компьютер', d);
  admin(`update public.hochu_crowd_campaigns_v200 set status = 'closed' where id = (select campaign_id from gimmi_v151_stars.stars where id = ${q(star)})`);
  const z = await session(browser, null, { path: '#star/' + star });
  check('закрытая группа — прежнее общее окно со входом', await until(z.page, () => !!document.querySelector('.overlay.show .sv151-guest [data-sv151-login]')) && !(await z.page.locator('[data-star-want]').count()), await text(z.page));
  await clean('409 закрытая', z);
}

/* ── 613 ── */
async function links(browser) {
  console.log('\n613. Общие страницы ссылок');
  const A = person('g6a'), M = meet(A, 'Бег у набережной ' + n, 4, 0, 'terms_set', []), G = group(A, 'Пледы шерстяные ' + n), W = person('g6w');
  /* общедоступен только профиль того, кто отвечал на желания */
  const wish = as(W, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(W.id)}, 'Плед', 'Шерстяной плед', 'Дом', 'Екатеринбург', 3000) returning id`).trim();
  as(A, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(A.id)}, 2900, 'Есть в наличии')`);
  const s = await session(browser, A), p = s.page, og = (html, k) => (html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1];
  const titles = [];
  for (const kind of ['meet', 'crowd', 'seller', 'store', 'invite']) {
    const html = await (await s.st.ctx.request.get(ORIGIN + `open/${kind}/`)).text(), pic = await s.st.ctx.request.get(og(html, 'image').replace(/^https?:\/\/[^/]+\/(?:-\/)?/, ORIGIN));
    titles.push(og(html, 'title'));
    const size = (await pic.body()).length;
    check(`open/${kind}/: свой заголовок, описание, картинка до 100 КБ, не для поиска`, pic.status() === 200 && size < 100 * 1024 && og(html, 'description').length > 20 && /noindex/.test(html), [titles.at(-1), og(html, 'image'), pic.status(), size]);
  }
  check('пять разных заголовков, без имён и названий', new Set(titles).size === 5 && !titles.some(t => /Бег|Пледы|Тест/.test(t)), titles);
  await showMeet(p, M);
  await p.locator('.overlay.show [data-meet-share-v101]').first().click();
  await until(p, () => window.shared.length === 1);
  const ways = { meet: await p.evaluate(() => window.shared[0]?.url || (window.shared[0]?.text || '').match(/https?:\S+/)?.[0]), crowd: await p.evaluate(id => crowdInviteUrlV201(id), G), seller: await p.evaluate(id => sellerPublicLinkV235(id), A.id) };
  check('«Поделиться» ведёт на open/<вид>/', ways.meet === `${ORIGIN}open/meet/?meet=${M}` && ways.crowd === `${ORIGIN}open/crowd/?crowd=${G}` && ways.seller === `${ORIGIN}open/seller/?seller=${A.id}`, ways);
  await clean('613 отправитель', s);
  const shows = { meet: 'Бег у набережной ' + n, crowd: 'Пледы шерстяные ' + n, seller: 'Тест g6a' + n };
  for (const [kind, want] of Object.entries(shows)) for (const [tag, path] of [['новая', ways[kind].slice(ORIGIN.length)], ['прежняя', ways[kind].slice(ORIGIN.length).replace(/^open\/\w+\//, '')]]) {
    const g = await session(browser, null, { path });
    check(`${kind}: ${tag} ссылка открывает нужное`, await until(g.page, t => (document.querySelector('.overlay.show #modal')?.textContent || '').includes(t), want, 20000), [g.page.url(), (await text(g.page)).slice(0, 300)]);
    await clean(`613 ${kind}, ${tag}`, g);
  }
  const bad = await session(browser, null, { path: 'open/meet/?meet=%22%3E%3Cscript%3E' });
  check('чужое значение в ссылке: остаётся страница с кнопкой', await bad.page.evaluate(() => /\/open\/meet\//.test(location.pathname) && !/script/i.test(document.getElementById('openWish').getAttribute('href'))), bad.page.url());
  await bad.st.ctx.close();
}

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  for (const [key, run] of [['416', tab], ['422', confirmStep], ['423', ticket], ['479', answers], ['409', guest], ['613', links]])
    if (ONLY.includes(key)) await run(browser).catch(e => check(`${key}: сценарий дошёл до конца`, false, String(e.stack || e)));
  await browser.close();
  server.close();
  console.log(`groups_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
