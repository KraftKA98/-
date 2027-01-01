// Новый аудит, пп. 469, 476, 503, 406: «Нужно сделать» — строки с фото и готовым ответом.
// 1) п. 469: 20 дел на экране 390 px — у каждой строки картинка, короткий вопрос, название вещи и ответ справа;
//    согласие на дату — одно нажатие, пять секунд его можно вернуть, число у «Моих дел» уменьшается сразу;
//    «Да» о получении спрашивает подтверждение; нажатие на строку открывает прежний экран.
// 2) п. 476: «Продавец просит 41 000 ₽ вместо 38 000 ₽ — согласиться?» — дело покупателя до ответа (а не до прочтения);
//    спор покупателя — первой строкой у продавца, без «Указать передачу»; отменённая сделка: «Предложение снято».
// 3) п. 503: задача сотрудника магазина — в его «Моих делах» и в числе; открывает его окно сделки без кнопок владельца.
// 4) п. 406: раздел из профиля и по ссылке — свой заголовок, дела свёрнуты в строку; нижняя кнопка — как раньше.
// Только локальный стенд. Снимки: node supabase/tests/tasks_rows_browser.cjs [папка]
const S = require('./stand.cjs'), D = require('./deal_screen_lib.cjs'), pw = require('playwright'), path = require('path');
const SHOTS = process.argv[2] || '';
(async () => {
  const port = Number(process.env.STAND_PORT || 12302), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, q = S.q, admin = S.admin;
  const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
  const buyer = S.addUser('tr1b' + n), seller = S.addUser('tr1s' + n), buyer2 = S.addUser('tr1c' + n), owner = S.addUser('tr1o' + n), staff = S.addUser('tr1m' + n);
  const TEXT = 'Новый, гарантия год, самовывоз';
  const wish = (who, title, category = 'Спорт') => { calm(); return S.runAs(who, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(who.id)},${q(title)},'Нужен новый, с гарантией',${q(category)},'Екатеринбург',70000) returning id`); };
  const offer = (who, rid, price = 38000) => { calm(); return S.runAs(who, `insert into public.offers (request_id,seller_id,price,description) values (${q(rid)},${q(who.id)},${price},${q(TEXT)}) returning id`); };
  const deal = (b, s, title, price = 38000) => { const w = wish(b, title), o = offer(s, w, price); calm(); S.runAs(b, `select public.stand_select_offer(${q(o)}::uuid, ${price}, ${q(TEXT)})`); return { w, o, d: admin(`select id from public.deals where request_id = ${q(w)}`) }; };
  const rev = d => Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(d)}`));
  const step = (who, d, name, extra = {}) => { calm(); return S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d, step: name, revision: rev(d), ...extra } }); };
  const both = (b, s, d) => { step(b, d, 'agree'); step(s, d, 'agree'); };
  const uuid = () => admin('select gen_random_uuid()');
  const note = (who, title, body, rid, oid, at) => admin(`set session_replication_role=replica; insert into public.notifications (recipient_id,title,body,request_id,offer_id,created_at) values (${q(who.id)},${q(title)},${q(body)},${rid ? q(rid) : 'null'},${oid ? q(oid) : 'null'},now()-interval '${at} minutes')`);

  /* ---------- посев: 20 дел покупателя ---------- */
  // 1) дата: продавец предложил завтра, 18:00 (по Екатеринбургу)
  const D1 = deal(buyer, seller, 'Велосипед городской'); both(buyer, seller, D1.d);
  const tomorrow = admin(`select to_char(((now() at time zone 'Asia/Yekaterinburg')::date + 1 + time '18:00') at time zone 'Asia/Yekaterinburg' at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
  calm(); S.rpc(seller, 'hochu_guidance_v32', { p_action: 'propose', p_data: { deal_id: D1.d, at: tomorrow, revision: 0, note: '' } });
  // 2) получение: продавец отметил передачу
  const D2 = deal(buyer, seller, 'Палатка на троих'); both(buyer, seller, D2.d); step(seller, D2.d, 'shipped');
  // 3) просьба продавца об условиях: 41 000 вместо 38 000
  const D3 = deal(buyer, seller, 'Лыжи беговые');
  calm(); S.rpc(seller, 'gimi_deal_terms_v122', { p_action: 'propose', p_data: { deal_id: D3.d, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '41000', count: '1' }, comment: 'Подорожала доставка' } });
  // 4) условия не подтверждены + фото у желания
  const D4 = deal(buyer, seller, 'Самокат электрический с очень длинным названием, которое не помещается в одну строку');
  const photo = buyer.id + '/' + D4.w + '/11111111-1111-4111-8111-111111111111.png';
  admin(`insert into storage.objects (bucket_id, name, owner) values ('hochu-request-images', ${q(photo)}, ${q(buyer.id)}) on conflict do nothing`);
  S.markPhoto('hochu-request-images', photo);
  admin(`set session_replication_role=replica; update public.requests set image_paths = array[${q(photo)}] where id = ${q(D4.w)}`);
  // 5–20) шестнадцать переписок с новым сообщением
  const raw = sql => admin('set session_replication_role=replica; ' + sql).trim().split('\n').pop(); // мимо защиты от всплесков: 16 желаний подряд
  for (let i = 1; i <= 16; i++) {
    const w = raw(`insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values (${q(buyer.id)},${q('Товар для переписки ' + i)},'Описание','Спорт','Екатеринбург',5000,now()+interval '10 days','open') returning id`);
    const o = raw(`insert into public.offers (request_id,seller_id,price,description) values (${q(w)},${q(seller.id)},4500,'Есть в наличии') returning id`);
    note(buyer, 'Новое сообщение', 'Продавец написал ' + i, w, o, 30 + i); }
  // отменённая сделка с неотвеченной просьбой (п. 476)
  const D5 = deal(buyer2, seller, 'Коньки хоккейные');
  calm(); S.rpc(seller, 'gimi_deal_terms_v122', { p_action: 'propose', p_data: { deal_id: D5.d, revision: 1, key: uuid(), terms: { unit: 'piece', unit_price: '40000', count: '1' } } });
  step(buyer2, D5.d, 'cancel', { reason: 'Не договорились о цене' });
  // спор покупателя (п. 476)
  const D6 = deal(buyer2, seller, 'Ролики взрослые'); both(buyer2, seller, D6.d);
  calm(); S.rpc(buyer2, 'hochu_growth_v26', { p_action: 'case_open', p_data: { deal_id: D6.d, reason: 'Продавец не выходит на связь третий день' } });
  // магазин и сотрудник (п. 503)
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(owner.id)}, 'business', now() + interval '30 days', 'Проверка на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(owner.id)}, 'Магазин Проверка', ${q('https://example.test/' + n)}, 'Екатеринбург') returning id`);
  S.rpc(owner, 'hochu_social_v27', { p_action: 'team_invite', p_data: { shop_id: shop, user_id: staff.id, role: 'manager' } });
  S.rpc(staff, 'hochu_social_v27', { p_action: 'team_accept', p_data: { shop_id: shop, accept: true } });
  const D7 = deal(buyer2, owner, 'Ноутбук для работы'); both(buyer2, owner, D7.d);
  S.rpc(owner, 'gimi_deal_team_v120', { p_action: 'assign', p_data: { deal_id: D7.d, employee_id: staff.id, tasks: ['prepare', 'handout'], expected: 0 } });

  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 1200))); if (!ok) failed++; };
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const ready = p => p.waitForFunction(() => !!window.gimmiTasks && typeof user !== 'undefined' && !!user, null, { timeout: 20000 });
  const settle = p => S.settle(p, 12000, 900);
  const nav = p => p.evaluate(() => { const el = document.getElementById('tasksNavV164'); return el.hidden ? '' : el.textContent.trim(); });
  const unfold = p => p.evaluate(() => document.querySelector('#attentionV53 [data-action="tasks-unfold"][aria-expanded="false"]')?.click()); // аудит 116, п. 689: дела — одной строкой, список по нажатию
  const rows = async p => (await unfold(p), p.evaluate(() => [...document.querySelectorAll('#attentionV53 article')].map(a => ({ kind: a.dataset.kind, q: a.querySelector('strong').innerText.trim(), sub: a.querySelector('.muted')?.innerText.trim() || '', a: a.querySelector('.task-act-v164')?.innerText.trim() || '' }))));
  const count = p => p.evaluate(() => document.querySelector('#attentionV53 .attention-count-v97')?.textContent.trim() || '');
  const act = (p, text) => p.locator('#attentionV53 article', { hasText: text }).first().locator('.task-act-v164 button').first();
  const main = (p, text) => p.locator('#attentionV53 article', { hasText: text }).first().locator('[data-action="task-open"]');
  const modalText = p => p.evaluate(() => (document.querySelector('#overlay.show #modal')?.innerText || '').slice(0, 1500));
  const shut = p => p.evaluate(() => { if (document.getElementById('overlay').classList.contains('show')) closeModal(); });
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const agreed = () => admin(`select coalesce(agreed_at::text, '') from hochu_guidance_private.schedule where deal_id = ${q(D1.d)}`);
  const more = async p => { await unfold(p); await p.locator('#attentionV53 [data-action="tasks-more"]').click(); await settle(p); };
  try {
    /* ---------- п. 469: покупатель, телефон 390 px ---------- */
    let st = await S.openBrowser(browser, { origin, startAs: buyer, context: phone }), p = await st.open(); await ready(p); await settle(p);
    check('п. 469: число у «Моих дел» — 20', await nav(p) === '20', await nav(p));
    await p.evaluate(() => navigate('activity')); await settle(p); await shot(p, '469-phone-top');
    let r = await rows(p);
    check('сверху — две строки и «Показать ещё 18»', r.length === 2 && await count(p) === '20' && /Показать ещё 18/.test(await p.evaluate(() => document.querySelector('#attentionV53 .attention-links-v53').innerText)), r);
    await more(p); r = await rows(p); await shot(p, '469-phone-all');
    check('дата — «Дата: завтра, 18:00» с ответом «Подходит»', r.some(x => x.kind === 'date' && x.q === 'Дата: завтра, 18:00' && x.sub === 'Велосипед городской' && x.a === 'Подходит'), r);
    check('просьба об условиях: «Продавец просит 41 000 ₽ вместо 38 000 ₽ — согласиться?»', r.some(x => x.kind === 'terms' && /^Продавец просит 41\s000\s₽ вместо 38\s000\s₽ — согласиться\?$/.test(x.q) && x.sub === 'Лыжи беговые'), r);
    check('раскрыты все 20 строк; у каждой вопрос, подпись и ответ', r.length === 20 && r.every(x => x.q && x.sub && x.a), r);
    check('«Заказ получен?» — «Да»; условия без просьбы — «Проверить»; переписки — «Ответить»', r.some(x => x.kind === 'receive' && x.q === 'Заказ получен?' && x.a === 'Да' && x.sub === 'Палатка на троих') && r.some(x => x.kind === 'agree' && /Самокат/.test(x.sub) && x.a === 'Проверить') && r.filter(x => x.q === 'Новое сообщение' && x.a === 'Ответить').length === 16, r);
    check('одно ожидание — одна строка: по сделке с просьбой нет второй строки «Условия сделки»', r.filter(x => x.sub === 'Лыжи беговые').length === 1, r.filter(x => x.sub === 'Лыжи беговые'));
    await p.waitForFunction(() => { const i = document.querySelector('#attentionV53 .task-pic-v164 img'); return i && !i.hidden && i.naturalWidth > 0; }, null, { timeout: 15000 }).catch(() => null);
    const geo = await p.evaluate(() => [...document.querySelectorAll('#attentionV53 article')].map(a => {
      const pic = a.querySelector('.task-pic-v164'), pr = pic.getBoundingClientRect(), img = pic.querySelector('img'), btn = a.querySelector('.task-act-v164 button').getBoundingClientRect(), box = a.getBoundingClientRect(), sub = a.querySelector('.muted');
      return { pic: [Math.round(pr.width), Math.round(pr.height), Math.round(pr.left)], img: !!img && !img.hidden && img.naturalWidth > 0, art: !!pic.querySelector('svg'), btnH: Math.round(btn.height), in: btn.right <= box.right + 1 && box.right <= innerWidth, h: Math.round(box.height), cut: sub.scrollWidth > sub.clientWidth };
    }));
    check('картинки 44×44 в одном столбце; фото желания показано, у остальных — рисунок раздела', geo.every(g => g.pic[0] === 44 && g.pic[1] === 44 && g.art) && new Set(geo.map(g => g.pic[2])).size === 1 && geo.filter(g => g.img).length === 1, geo);
    check('ответ не ниже 44 px и не выходит за край; длинное название обрезано многоточием, строка не выше 96 px', geo.every(g => g.btnH >= 44 && g.in && g.h <= 96) && geo.some(g => g.cut), geo);
    check('горизонтальной прокрутки нет', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    /* согласие на дату: одно нажатие, отмена пять секунд */
    await act(p, 'Дата: завтра').click();
    await p.waitForFunction(() => document.getElementById('tasksNavV164').textContent.trim() === '19', null, { timeout: 2000 }).catch(() => null);
    r = await rows(p);
    check('«Подходит»: строка ушла, число у «Моих дел» и в блоке уменьшилось сразу — 19', await nav(p) === '19' && await count(p) === '19' && !r.some(x => x.kind === 'date'), { nav: await nav(p), count: await count(p) });
    check('пока идёт отсчёт, на сервер ничего не ушло; показана полоса «Вернуть»', agreed() === '' && await p.evaluate(() => /Дата подтверждена/.test(document.querySelector('.undo-v57')?.innerText || '') && /Вернуть/.test(document.querySelector('.undo-v57 button')?.innerText || '')), agreed());
    await shot(p, '469-undo');
    await p.locator('.undo-v57 button').click();
    await p.waitForFunction(() => document.getElementById('tasksNavV164').textContent.trim() === '20', null, { timeout: 3000 }).catch(() => null);
    await pause(5600);
    r = await rows(p);
    check('«Вернуть» в течение пяти секунд: строка и число вернулись, дата не подтверждена и позже', await nav(p) === '20' && r.some(x => x.kind === 'date') && agreed() === '', { nav: await nav(p), agreed: agreed() });
    await act(p, 'Дата: завтра').click();
    const t0 = Date.now(); let sent = 0;
    while (Date.now() - t0 < 12000) { if (agreed()) { sent = Date.now() - t0; break; } await pause(250); }
    await settle(p); r = await rows(p);
    check('без отмены: через пять секунд дата подтверждена на сервере, строка не вернулась', sent >= 4000 && sent <= 9000 && !r.some(x => x.kind === 'date') && await nav(p) === '19', { sent, nav: await nav(p), agreed: agreed() });

    /* нажатие на строку открывает прежний экран */
    if (!(await p.evaluate(() => !!document.querySelector('#attentionV53 article[data-kind="terms"]')))) await more(p);
    await main(p, 'Продавец просит').click(); await p.waitForSelector('#overlay.show #modal', { timeout: 10000 }); await settle(p);
    let text = await modalText(p); await shot(p, '476-review');
    check('п. 476: нажатие на просьбу открывает сверку условий «было → стало»', /Проверь новые условия/.test(await p.evaluate(() => document.querySelector('#modal .modalhead h2').textContent)) && /41\s000/.test(text) && /38\s000/.test(text), text.slice(0, 400));
    await shut(p); await settle(p);
    /* прочтение уведомления просьбу не снимает */
    await p.evaluate(async () => { await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', user.id).not('title', 'like', 'Новое сообщение%'); await loadNotifications(); await gimmiTasks.load(); }); await settle(p);
    if ((await rows(p)).length <= 3) await more(p);
    check('уведомление прочитано — дело о просьбе осталось', (await rows(p)).some(x => x.kind === 'terms'), await rows(p));

    /* «Да» о получении: подтверждение, одним нажатием не выполняется */
    const stage = () => admin(`select stage from hochu_workspace_private.flow where deal_id = ${q(D2.d)}`);
    /* п. 481: вместо вопроса браузера — своё окно «Проведи, чтобы завершить» с названием вещи */
    const asked = () => p.evaluate(sel => document.querySelector(sel)?.innerText.replace(/\s+/g, ' ') || '', D.FINISH);
    await act(p, 'Заказ получен?').click(); await p.waitForSelector(D.FINISH + ' .g-slide-knob', { timeout: 12000 });
    const q1 = await asked(); await D.later(p); await settle(p);
    check('«Да» о получении спрашивает подтверждение; отказ ничего не меняет', /Товар у тебя\?/.test(q1) && /Палатка на троих/.test(q1) && stage() === 'shipped' && (await rows(p)).some(x => x.kind === 'receive'), { q1, stage: stage() });
    await act(p, 'Заказ получен?').click(); await D.slide(p);
    for (let i = 0; i < 40 && stage() === 'shipped'; i++) await pause(250);
    await p.waitForFunction(sel => /Как всё прошло\?/.test(document.querySelector(sel)?.textContent || ''), D.FINISH, { timeout: 12000 }).catch(() => null);
    const q2 = await asked(); await D.later(p);
    await p.waitForFunction(() => ![...document.querySelectorAll('#attentionV53 article')].some(x => x.dataset.kind === 'receive'), null, { timeout: 12000 }).catch(() => null);
    await settle(p); r = await rows(p);
    check('подтвердил — получение отмечено, окно просит оценку, строки «Заказ получен?» больше нет', stage() !== 'shipped' && /Как всё прошло\?/.test(q2) && !r.some(x => x.kind === 'receive'), { stage: stage(), q2, r });
    await shut(p);

    /* ответ на просьбу снимает дело */
    const change = admin(`select id from gimi_v122_private.term_changes where deal_id = ${q(D3.d)} and status = 'pending'`);
    calm(); S.rpc(buyer, 'gimi_deal_terms_v122', { p_action: 'decline', p_data: { deal_id: D3.d, change_id: change } });
    await p.evaluate(async () => { attentionCacheV138 = null; await gimmiTasks.load(); }); await settle(p);
    if ((await rows(p)).length <= 3) await more(p);
    r = await rows(p);
    check('ответил на просьбу — дело исчезло, вернулось «Условия сделки: всё верно?»', !r.some(x => x.kind === 'terms') && r.some(x => x.kind === 'agree' && x.sub === 'Лыжи беговые'), r);

    /* ---------- п. 406: раздел из профиля ---------- */
    await p.evaluate(() => navigate('home')); await settle(p);
    await p.evaluate(() => navigate('profile')); await settle(p);
    await p.evaluate(() => { const b = document.querySelector('#profileContent [data-work="deals"]'); b.scrollIntoView({ block: 'center' }); });
    await settle(p); await pause(600); // прокрутка к кнопке плавная
    const was = await p.evaluate(() => Math.round(scrollY));
    await p.locator('#profileContent [data-work="deals"]').click(); await settle(p); await shot(p, '406-deals');
    const total = await nav(p);
    let f = await p.evaluate(() => ({ h: document.querySelector('#activity .page-title').textContent.trim(), fold: document.querySelector('#attentionV53 .task-fold-v164')?.innerText.replace(/\s+/g, ' ').trim() || '', rows: document.querySelectorAll('#attentionV53 article').length, url: location.search, title: document.title, tab: activityMode, height: Math.round(document.getElementById('attentionV53').getBoundingClientRect().height) }));
    check('п. 406: из профиля — заголовок «Мои сделки», дела свёрнуты в одну строку «Нужно сделать» с числом', f.h === 'Мои сделки' && f.tab === 'deals' && f.rows === 0 && new RegExp('^Нужно сделать ' + total + '$').test(f.fold) && f.height <= 72, f);
    await p.waitForFunction(() => /tab=deals/.test(location.search), null, { timeout: 5000 }).catch(() => null);
    f.url = await p.evaluate(() => location.search); f.title = await p.evaluate(() => document.title);
    check('адрес и название вкладки называют раздел', /go=activity/.test(f.url) && /tab=deals/.test(f.url) && /Мои сделки/.test(f.title), f);
    await p.locator('#attentionV53 [data-action="tasks-unfold"]').click(); await settle(p);
    check('строка раскрывается нажатием', (await rows(p)).length >= 5 && await count(p) === total, await rows(p));
    await p.evaluate(() => history.back());
    await p.waitForFunction(() => mode === 'profile', null, { timeout: 8000 }).catch(() => null); await settle(p);
    const back = await p.evaluate(() => ({ mode, y: Math.round(scrollY) }));
    check('«Назад» возвращает в профиль на то же место', back.mode === 'profile' && Math.abs(back.y - was) <= 40, { back, was });
    await p.locator('#profileContent [data-work="requests"]').click(); await settle(p);
    check('«Мои желания» из профиля — свой заголовок', await p.evaluate(() => document.querySelector('#activity .page-title').textContent.trim() === 'Мои желания' && !!document.querySelector('#attentionV53 .task-fold-v164')));
    await p.locator('nav [data-work="activity"], nav [data-page="activity"]').first().click(); await settle(p);
    await p.waitForFunction(() => !/tab=/.test(location.search), null, { timeout: 5000 }).catch(() => null); // адрес переписывается чуть позже экрана
    f = await p.evaluate(() => ({ h: document.querySelector('#activity .page-title').textContent.trim(), fold: document.querySelector('#attentionV53 .task-fold-v164')?.getAttribute('aria-expanded'), rows: document.querySelectorAll('#attentionV53 article').length, url: location.search }));
    check('нижняя кнопка «Мои дела» — как раньше: заголовок «Мои дела», дела одной строкой', f.h === 'Мои дела' && f.fold === 'false' && !f.rows && !/tab=/.test(f.url), f);
    /* прямая ссылка */
    await p.goto(origin + '?go=activity&tab=deals'); await ready(p); await settle(p);
    f = await p.evaluate(() => ({ mode, h: document.querySelector('#activity .page-title').textContent.trim(), fold: !!document.querySelector('#attentionV53 .task-fold-v164'), tab: activityMode }));
    check('прямая ссылка на раздел: «Мои сделки», дела свёрнуты', f.mode === 'activity' && f.h === 'Мои сделки' && f.fold && f.tab === 'deals', f);
    await p.locator('[data-action="tasks-open"], #tasksNavV164').first().evaluate(() => gimmiTasks.open()); await settle(p);
    check('«Нужно сделать» из уведомлений открывает дела развёрнутыми', await p.evaluate(() => document.querySelector('#activity .page-title').textContent.trim() === 'Мои дела' && document.querySelectorAll('#attentionV53 article').length > 0));
    check('страница покупателя без ошибок', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- п. 476: продавец, спор покупателя ---------- */
    st = await S.openBrowser(browser, { origin, startAs: seller, context: phone }); p = await st.open(); await ready(p); await settle(p);
    await p.evaluate(() => navigate('activity')); await settle(p); await shot(p, '476-seller');
    r = await rows(p);
    check('п. 476: у продавца первой строкой — «Покупатель открыл спор — ответь»', r[0]?.kind === 'case' && r[0].q === 'Покупатель открыл спор — ответь' && r[0].sub === 'Ролики взрослые' && r[0].a === 'Ответить', r);
    if (await p.locator('#attentionV53 [data-action="tasks-more"]').count()) await more(p);
    r = await rows(p);
    check('пока идёт спор, «Заказ передан…» по этой сделке не показывается; строка спора одна', r.filter(x => x.sub === 'Ролики взрослые').length === 1 && !r.some(x => x.kind === 'handover' && x.sub === 'Ролики взрослые'), r.filter(x => x.sub === 'Ролики взрослые'));
    await main(p, 'открыл спор').click(); await p.waitForSelector('#overlay.show #modal', { timeout: 10000 }); await settle(p);
    text = await modalText(p);
    check('нажатие открывает спор по сделке', /спор/i.test(await p.evaluate(() => document.querySelector('#modal .modalhead h2').textContent)) && /не выходит на связь/.test(text), text.slice(0, 300));
    await shut(p);
    /* отменённая сделка: просьба снята */
    await p.evaluate(id => openArchivedDeal(id), D5.d); await p.waitForSelector('#dealFlowPanel [data-deal-terms-v122][data-loaded-v122]', { timeout: 15000 }).catch(() => null); await settle(p);
    /* п. 460: условия — свёрнутая строка нового экрана сделки, раскрываем её нажатием */
    await p.locator('#dealFlowPanel details.g-deal-row:has([data-deal-terms-v122]) > summary').click(); await settle(p);
    text = await p.evaluate(() => document.querySelector('#dealFlowPanel [data-deal-terms-v122]')?.innerText || ''); await shot(p, '476-lapsed');
    check('сделку отменили: «Предложение снято: сделка отменена», кнопки ответа нет', /Предложение снято: сделка отменена\./.test(text) && !/Ждём ответа покупателя/.test(text), text.slice(0, 500));
    check('страница продавца без ошибок', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- п. 503: сотрудник магазина ---------- */
    st = await S.openBrowser(browser, { origin, startAs: staff, context: phone }); p = await st.open(); await ready(p); await settle(p);
    check('п. 503: задача сотрудника учтена в числе у «Моих дел»', await nav(p) === '1', await nav(p));
    const bell = await p.evaluate(async () => { await openNotificationsV36(); return document.getElementById('noticeTasksV164')?.innerText.trim() || ''; }); await settle(p);
    check('и в колокольчике: «Нужно сделать: 1»', /^Нужно сделать: 1 /.test(bell), bell);
    await shut(p); await p.evaluate(() => navigate('activity')); await settle(p); await shot(p, '503-staff');
    r = await rows(p);
    check('строка: что сделать, товар и магазин', r.length === 1 && r[0].kind === 'staff' && r[0].q === 'Подготовить заказ' && r[0].sub === 'Ноутбук для работы · Магазин Проверка', r);
    await main(p, 'Подготовить заказ').click(); await p.waitForSelector('#overlay.show [data-team-deal-v120]', { timeout: 15000 }).catch(() => null); await settle(p);
    text = await modalText(p); await shot(p, '503-deal');
    check('нажатие открывает сделку магазина — окно сотрудника без кнопок владельца', await p.evaluate(() => !!document.querySelector('#overlay.show [data-team-deal-v120]')) && /Ноутбук для работы/.test(text) && !/Изменить условия сделки|Отменить сделку|Назначить ответственного/.test(text), text.slice(0, 500));
    await shut(p);
    const aid = Number(admin(`select id from gimi_v120_private.assignments where deal_id = ${q(D7.d)} and ended_at is null`));
    S.rpc(owner, 'gimi_deal_team_v120', { p_action: 'unassign', p_data: { deal_id: D7.d, expected: aid } });
    await p.evaluate(async () => { attentionCacheV138 = null; await gimmiTasks.load(); }); await settle(p);
    check('назначение сняли — строка и число исчезли', await nav(p) === '' && !(await rows(p)).length, { nav: await nav(p), r: await rows(p) });
    check('страница сотрудника без ошибок', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- компьютер, тёмная тема: снимки ---------- */
    if (SHOTS) for (const [name, context] of [['wide', { viewport: { width: 1280, height: 900 } }], ['dark', { ...phone, colorScheme: 'dark' }], ['narrow', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }]]) {
      st = await S.openBrowser(browser, { origin, startAs: buyer, context }); p = await st.open(); await ready(p); await settle(p);
      await p.evaluate(() => navigate('activity')); await settle(p); await p.screenshot({ path: path.join(SHOTS, '469-' + name + '.png') });
      if (name === 'narrow') check('320 px: без горизонтальной прокрутки', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await st.ctx.close();
    }
  } catch (error) { console.log('FAIL сценарий прерван: ' + error.stack); failed++; }
  await browser.close(); server.close();
  console.log(failed ? 'tasks_rows_browser: не пройдено ' + failed : 'tasks_rows_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
