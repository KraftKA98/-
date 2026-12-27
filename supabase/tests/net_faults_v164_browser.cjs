// Новый аудит 164.3.115, пп. 711, 713–716, 718, 719, 721: сбои связи не обманывают и не прерывают человека.
//  715 · публикация желания и отправка предложения: сообщение и карточка — сразу после ответа сервера, обновление данных
//        (задержка 8 с) идёт в фоне и не закрывает то, что человек открыл за это время;
//  714 · «скрытое» и чёрный список после сбоя догружаются сами; пока их нет, действует копия с устройства; скрытое во время
//        загрузки не возвращается; при выходе копия стирается;
//  716 · ссылка из письма: обрыв и 5xx — «Повторить» той же ссылкой, а не «Ссылка устарела»; отказ сервера — прежнее окно;
//  711 · выход без связи: «Только здесь» — вышел, так и сказано; «На всех устройствах» — остался, так и сказано;
//  718 · один сбой чтения с p_action незаметен; 721 · в подсказке о связи нет имени ошибки;
//  719 · «Написать всем»: сбой и короткий текст не закрывают окно, повтор после потерянного ответа не рассылает второй раз;
//  713 · подставленная в страницу разметка не запускает функции сайта.
// Запуск: STAND_DB=<стенд> PORT=<порт> [ONLY=715,714,…] [SHOTS=<папка>] node supabase/tests/net_faults_v164_browser.cjs
const S = require('./stand.cjs'), pw = require('playwright');
const { admin, q } = S, PORT = Number(process.env.PORT || 9412), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.env.SHOTS || '', ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 700))); if (!ok) failed++; };
const sleep = ms => new Promise(done => setTimeout(done, ms));
const until = (p, fn, arg, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

/* Сбой: rule(запрос) — какой запрос; mode: abort — не дошёл, 500/503 — отказ, lost — выполнен, но ответ потерян, hold — ответ
   ждёт release(); n — сколько раз (нет — пока не clear()). hits — сколько таких запросов было всего, со сбоем и без. */
async function faults(ctx) {
  const f = { rules: [], log: [], held: [], clear: () => { f.rules = []; }, on(re, mode, n = Infinity) { f.rules.push({ re, mode, n }); },
    async waiting() { for (let i = 0; i < 50 && !f.held.length; i++) await sleep(100); return f.held.length > 0; }, // обновление началось и ждёт
    release() { f.held.splice(0).forEach(go => go()); }, count: re => f.log.filter(x => re.test(x)).length };
  await ctx.route(/supabase\.co\/(rest|auth)\//, async route => {
    const r = route.request(), text = `${r.method()} ${new URL(r.url()).pathname} ${r.postData() || ''}`;
    if (r.method() === 'OPTIONS') return route.fallback();
    f.log.push(text);
    const rule = f.rules.find(x => x.n > 0 && x.re.test(text));
    if (!rule) return route.fallback();
    rule.n--;
    if (rule.mode === 'abort') return route.abort('internetdisconnected');
    if (rule.mode === 'hold') { await new Promise(done => f.held.push(done)); return route.fallback().catch(() => null); }
    if (rule.mode === 'lost') { await fetchLost(route); return route.abort('connectionreset'); }
    return route.fulfill({ status: rule.mode, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"XX000","message":"internal error"}' });
  });
  return f;
}
/* «Ответ потерян»: стенд выполняет вызов функции сам, страница ответа не видит. */
let who = null;
const fetchLost = async route => { const r = route.request(); S.rpc(who, new URL(r.url()).pathname.split('/').pop(), JSON.parse(r.postData() || '{}')); };
const view = p => p.evaluate(() => ({
  open: document.getElementById('overlay').classList.contains('show'), title: document.querySelector('#modal .modalhead h2')?.textContent.trim() || '', page: mode,
  typed: document.querySelector('#modal form [name=title]')?.value ?? null, text: document.getElementById('overlay').classList.contains('show') ? document.getElementById('modal').innerText.replace(/\s+/g, ' ').slice(0, 400) : '',
  toast: getComputedStyle(document.getElementById('toast')).display !== 'none' ? document.getElementById('toast').textContent : ''
}));

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  const n = Date.now() % 1e6, PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const buyer = S.addUser('nfb' + n), seller = S.addUser('nfs' + n), other = S.addUser('nfo' + n);
  const wish = (owner, title) => { admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); return S.runAs(owner, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(owner.id)},${q(title)},'Нужен в хорошем состоянии','Электроника','Екатеринбург',30000) returning id`).trim(); };
  const open = async (person, context = PHONE, path = '') => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: person, context }), f = await faults(st.ctx), p = await st.open(path);
    who = person;
    await S.noBatch(p);
    await p.waitForFunction(w => typeof requests !== 'undefined' && requestsReadyV138 && (!w || (!!user && profile?.id === user.id)), !!person, { timeout: 30000 });
    await S.settle(p, 6000, 700);
    return { st, p, f };
  };
  const done = async (name, x) => { check(name + ': ошибок страницы нет', !x.st.pageErrors.length, x.st.pageErrors); x.f.clear(); x.f.release(); await x.st.ctx.close(); };
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const part = async (name, run) => { if (ONLY.length && !ONLY.includes(name)) return; console.log('\n— п. ' + name); try { await run(); } catch (e) { check(name + ': сценарий дошёл до конца', false, String(e.stack || e).slice(0, 600)); } };
  const SNAPSHOT = /rpc\/gimmi_account_snapshot/;
  try {
    await part('715', async () => {
      const target = wish(buyer, `Монитор ${n}`), another = wish(other, `Кресло ${n}`), title = `Робот-пылесос ${n}`;
      let x = await open(buyer), { p, f } = x;
      const publish = async name => {
        await p.evaluate(() => { if (document.getElementById('overlay').classList.contains('show')) closeModal(); openRequest(); });
        await p.locator('#modal form [name=title]').fill(name);
        await p.evaluate(() => { // мастер публикации проверяется своими тестами — здесь важна сама отправка
          const form = document.querySelector('#modal form'), fire = el => el.dispatchEvent(new Event('change', { bubbles: true }));
          for (const k of ['categoryParent', 'categoryChild']) { const s = form.elements[k]; if (!s) continue; const o = [...s.options].find(o => o.textContent.trim() === 'Бытовая техника') || [...s.options].find(o => o.value); s.value = o.value; fire(s); }
          form.elements.city.value = 'Екатеринбург'; fire(form.elements.city); form.elements.budget.value = '25000'; fire(form.elements.budget);
        });
      };
      await publish(title);
      f.on(SNAPSHOT, 'hold');
      await p.evaluate(() => { void submitRequestEditor({ preventDefault() {}, target: document.querySelector('#modal form') }); });
      await p.locator('#modal button:visible', { hasText: /опубликовать$/ }).last().click();
      check('публикация: сообщение и карточка — пока обновление ещё идёт', await until(p, t => document.getElementById('toast').textContent === 'Желание опубликовано' && document.querySelector('#overlay.show #modal .modalhead h2')?.textContent.includes(t), title, 6000)
        && await f.waiting(), { v: await view(p), held: f.held.length, n: f.count(SNAPSHOT) });
      await until(p, () => !!document.querySelector('#modal [data-published-v158]'), null, 6000);
      await shot(p, '715-published');
      await p.evaluate(() => { closeModal(); openRequest(); });
      await p.locator('#modal form [name=title]').fill('Второе желание, которое я уже пишу');
      f.clear(); f.release();
      check('публикация: обновление дошло', await until(p, t => requests.some(r => r.title === t && r.revision !== undefined), title));
      await S.settle(p, 8000, 1200);
      let v = await view(p);
      check('публикация: начатая форма и текст на месте', v.open && v.typed === 'Второе желание, которое я уже пишу', v);
      check('публикация: желание в базе одно', admin(`select count(*) from public.requests where title = ${q(title)}`) === '1');
      await done('покупатель', x);

      x = await open(seller); ({ p, f } = x);
      await p.evaluate(id => openOffer(id), target);
      await p.locator('#modal form [name=price]').fill('24000');
      await p.locator('#modal form [name=description]').first().fill('Новый, гарантия год, привезу сам');
      f.on(SNAPSHOT, 'hold');
      await p.evaluate(id => { void sendOfferWithPhotosV54({ preventDefault() {}, target: document.querySelector('#modal form') }, id); }, target);
      check('предложение: «Чаты» и сообщение — пока обновление ещё идёт', await until(p, () => mode === 'inbox' && document.getElementById('toast').textContent === 'Предложение отправлено' && !document.getElementById('overlay').classList.contains('show'), null, 8000) && await f.waiting(), { v: await view(p), held: f.held.length, n: f.count(SNAPSHOT) });
      await until(p, () => !!document.querySelector('.offer-sent-v157'), null, 5000);
      await shot(p, '715-offer');
      await p.evaluate(id => { navigate('catalog'); showRequest(id); }, another);
      const at = await view(p);
      f.clear(); f.release();
      await until(p, id => offers.some(o => o.request_id === id), target); await S.settle(p, 8000, 1200);
      v = await view(p);
      check('предложение: открытая карточка не закрыта, раздел прежний', v.open && v.title === at.title && v.page === 'catalog', { at, v });
      await done('продавец', x);
    });

    await part('714', async () => {
      const LISTS = /"p_action":"(hidden_list|block_list)"|rpc\/gimmi_hidden\b/;
      const hide = wish(buyer, `Скрытое ${n}`), blocked = wish(other, `Чужое ${n}`), later = wish(buyer, `Позже ${n}`), me = S.addUser('nfv' + n);
      S.runAs(me, `select public.hochu_workspace_v25('hide_set', '${JSON.stringify({ request_id: hide, hidden: true })}'), public.hochu_workspace_v25('block_set', '${JSON.stringify({ user_id: other.id, blocked: true })}')`);
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: me, context: PHONE }), f = await faults(st.ctx), p = await st.open('404.html');
      const ready = async () => { await p.waitForFunction(() => typeof requests !== 'undefined' && requestsReadyV138 && !!user && profile?.id === user.id, null, { timeout: 30000 }); await S.settle(p, 5000, 700); };
      const seen = () => p.evaluate(ids => { navigate('catalog'); return ids.map(id => !!document.querySelector(`#catalogRequests [data-wish-id="${id}"]`)); }, [hide, blocked, later]);
      await S.noBatch(p);
      f.on(LISTS, 500);
      await p.goto(ORIGIN); await ready();
      let c = await seen();
      check('подготовка: списки не пришли, в ленте видно всё', c.join() === 'true,true,true', c);
      f.clear();
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      check('сбой прошёл, вкладку открыли снова: скрытое и заблокированный исчезли', await until(p, ids => ids.every(id => !document.querySelector(`#catalogRequests [data-wish-id="${id}"]`)), [hide, blocked], 10000), await seen());
      check('остальные желания на месте', (await seen())[2] === true);
      const asked = f.count(LISTS);
      await p.evaluate(async () => { document.dispatchEvent(new Event('visibilitychange')); await refreshAll(); }); await S.settle(p, 3000, 500);
      check('списки пришли — больше их не спрашиваем', f.count(LISTS) === asked, [asked, f.count(LISTS)]);

      f.on(LISTS, 500);
      await p.reload(); await ready();
      c = await seen();
      check('сбой при новом открытии: действует копия с устройства', c.join() === 'false,false,true', c);
      const copy = await p.evaluate(() => localStorage.getItem('gimmi_hidden_v164'));
      check('в копии только номера', copy.includes(hide) && !/Скрытое|Чужое|Позже/.test(copy), copy);

      f.clear(); f.on(LISTS, 'hold');
      await p.reload(); await ready();
      await p.evaluate(id => { void hideDiscoveryRequest(id, document.createElement('button')); }, later);
      await until(p, id => workspaceHidden.has(id), later);
      f.clear(); f.release(); await S.settle(p, 5000, 800);
      c = await seen();
      check('скрыл, пока список ещё шёл: желание не вернулось', c.join() === 'false,false,false', c);
      await p.evaluate(() => signOut('local')); await until(p, () => !user);
      check('вышел: копия с устройства стёрта', await p.evaluate(() => localStorage.getItem('gimmi_hidden_v164')) === null);
      check('ошибок страницы нет', !st.pageErrors.length, st.pageErrors); await st.ctx.close();
    });

    await part('716', async () => {
      const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
      for (const [type, mode] of [['signup', 'abort'], ['recovery', 503], ['recovery', 401]]) {
        const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: 'x', sub: buyer.id, aud: 'authenticated', role: 'authenticated', exp: now + 3600, iat: now, email: buyer.email, session_id: '11111111-1111-4111-8111-111111111111' })}.c3RhbmQ`;
        const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: null, context: PHONE }), f = await faults(st.ctx), USER = /GET \/auth\/v1\/user/;
        f.on(USER, mode);
        const p = await st.open(`#access_token=${token}&expires_in=3600&refresh_token=r-stand&token_type=bearer&type=${type}`);
        const title = t => until(p, x => document.querySelector('#overlay.show #modal .modalhead h2')?.textContent === x, t, 20000);
        check(`${type}, ${mode}: спрашиваем про аккаунт`, await until(p, () => !!document.querySelector('[data-action="sec-link-go"]'), null, 20000), await view(p));
        await p.locator('[data-action="sec-link-go"]').click();
        if (mode === 401) {
          check('сервер отверг ключ: «Ссылка устарела», повторов нет', await title('Ссылка устарела') && f.count(USER) === 1, { v: await view(p), n: f.count(USER) });
        } else {
          check(`${type}, ${mode}: «Не получилось проверить ссылку» и «Повторить»`, await title('Не получилось проверить ссылку') && /Повторить/.test((await view(p)).text), await view(p));
          check(`${type}, ${mode}: одна попытка повторена самим сайтом`, f.count(USER) === 2, f.count(USER));
          check(`${type}, ${mode}: ключа нет ни в адресе, ни на устройстве`, await p.evaluate(t => !location.href.includes(t) && !JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes(t), token));
          await shot(p, '716-again');
          f.clear();
          await p.locator('[data-action="sec-link-go"]').click();
          check(`${type}, ${mode}: связь вернулась — та же ссылка впустила`, await until(p, id => user?.id === id, buyer.id), await view(p));
          if (type === 'recovery') check('смена пароля: открылся «Новый пароль»', await title('Новый пароль'), await view(p));
        }
        check(`${type}, ${mode}: ошибок страницы нет`, !st.pageErrors.length, st.pageErrors); await st.ctx.close();
      }
    });

    await part('711', async () => {
      for (const mode of ['abort', 500]) {
        const x = await open(buyer), { p, f } = x, signed = () => p.evaluate(async () => !!(await db.auth.getSession()).data.session);
        f.on(/\/auth\/v1\/logout/, mode);
        const leave = async scope => { await p.evaluate(() => signOut('ask')); await p.locator(`[data-action="sec-exit"][data-scope="${scope}"]`).click(); };
        await leave('global');
        check(`${mode}, «На всех устройствах»: сказано, что человек остался`, await until(p, () => document.getElementById('toast').textContent === 'Не получилось выйти на всех устройствах. Ты всё ещё в аккаунте — попробуй ещё раз'), await view(p));
        check(`${mode}, «На всех устройствах»: он и правда в аккаунте`, await signed() && await p.evaluate(() => !!user));
        await leave('local');
        check(`${mode}, «Только здесь»: «Ты вышел на этом устройстве» и честно о сервере`, await until(p, () => /Ты вышел на этом устройстве/.test(document.querySelector('#overlay.show #modal .modalhead h2')?.textContent) && /закрыть вход на сервере не удалось/.test(document.getElementById('modal').innerText)), await view(p));
        await shot(p, '711-left');
        check(`${mode}, «Только здесь»: ключа и данных нет`, !(await signed()) && await p.evaluate(() => !user && !deals.length && !offers.length && !notifications.length));
        await p.locator('#modal [data-action="sec-close"]').click(); await S.settle(p, 5000, 600);
        check(`${mode}, «Только здесь»: открыта главная с лентой`, await p.evaluate(() => mode === 'home' && requests.length > 0), await view(p));
        await done(String(mode), x);
      }
    });

    await part('718', async () => {
      const x = await open(seller), { p, f } = x, GET = /"p_action":"templates_get"/;
      f.log.length = 0; f.on(GET, 503, 1);
      const name = await p.evaluate(() => workspaceRpc('templates_get').then(() => 'пришло', e => e.message));
      check('чтение с p_action: один сбой незаметен, обращений два', name === 'пришло' && f.count(GET) === 2, { name, n: f.count(GET) });
      await done('чтение', x);
    });

    await part('721', async () => {
      const id = wish(other, `Лампа ${n}`), x = await open(seller), { p, f } = x;
      f.on(/favorite/i, 'abort');
      await p.evaluate(id => { showRequest(id); void toggleFavorite(id); }, id);
      check('подсказка о связи — без имени ошибки', await until(p, () => /Нет связи с сервером/.test(document.getElementById('toast').textContent), null, 15000) && !/Error/.test((await view(p)).toast), await view(p));
      await shot(p, '721-toast');
      await done('избранное', x);
    });

    /* Подставленная разметка: без нажатия не запускается ничего, по нажатию — только функции, которые сайт сам ставит в кнопки. */
    await part('713', async () => {
      const x = await open(null), { p } = x;
      const r = await p.evaluate(async () => {
        const hits = []; window.evil713 = v => { hits.push(v); };
        const real = window.showRequest; window.showRequest = v => { hits.push(v); }; // настоящая функция из списка
        const box = document.createElement('div'); document.body.append(box);
        box.innerHTML = `<img src="data:image/png;base64,x" data-on-error="evil713('картинка, чужая')"><img src="data:image/png;base64,x" data-on-error="showRequest('картинка, своя')">
          <details open data-on-toggle="showRequest('раскрытие, своя')"><summary>1</summary></details><details open data-action-toggle="logout"><summary>2</summary></details>
          <button id="b713a" data-on-click="evil713('нажатие, чужая')">а</button><button id="b713b" data-on-click="showRequest('нажатие, своя')">б</button>
          <img id="i713" src="data:image/png;base64,x" data-on-error="this.remove()">`;
        await new Promise(done => setTimeout(done, 600));
        document.getElementById('b713a').click(); document.getElementById('b713b').click();
        await new Promise(done => setTimeout(done, 100));
        const out = { hits, gone: !document.getElementById('i713') }; window.showRequest = real; box.remove(); return out;
      });
      check('подставленная разметка: сработало только нажатие со своей функцией', r.hits.join() === 'нажатие, своя', r);
      check('готовая строка для фото, которое не загрузилось, действует', r.gone, r);
      await x.st.ctx.close();
    });

    /* Окно вопроса ждёт ответа сервера: текст не пропадает, а повтор после потерянного ответа не шлёт всем второе сообщение. */
    await part('719', async () => {
      const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'), as = (u, sql) => { calm(); return S.runAs(u, sql).trim(); };
      const people = [1, 2, 3, 4].map(i => S.addUser(`nfc${i}${n}`));
      const g = admin(`insert into public.hochu_crowd_campaigns_v200 (creator_id, title, category, city, description, target_size, ends_at, wanted_price) values (${q(people[0].id)}, 'Обогреватели ${n}', 'Техника', 'Екатеринбург', 'Берём вместе, доставка в один адрес', 10, now() + interval '5 days', 3000) returning id`).split('\n')[0];
      for (const u of people) as(u, `select public.hochu_crowd_membership_v200(${q(g)}::uuid, true)`);
      const bid = as(seller, `select public.hochu_crowd_bid_v200(${q(g)}::uuid, 2, 2500, 'Новые, с гарантией')`), deal = as(seller, `select public.hochu_crowd_open_deal_v211(${q(bid)}::uuid)`);
      for (const u of people) as(u, `select public.hochu_crowd_respond_deal_v211(${q(deal)}::uuid, 'confirmed')`);
      admin(`update public.hochu_crowd_deals_v210 set created_at = now() - interval '49 hours', confirmation_deadline = now() - interval '1 hour' where id = ${q(deal)}; select public.hochu_crowd_expire_batch_v215()`);
      const sent = () => admin(`select count(*) from public.hochu_direct_messages_v237 where sender_id = ${q(seller.id)}`).trim(), TELL = /tell_buyers/;
      const keyed = admin(`select count(*) from pg_proc where proname = 'gimmi_crowd_tell_buyers' and 'p_client_key' = any(proargnames)`).trim() === '1';
      const x = await open(seller), { p, f } = x, ASK = 'dialog.g-ask', OK = ASK + ' button[value=ok]', AREA = ASK + ' textarea';
      const ask = () => p.evaluate(() => { const d = document.querySelector('dialog.g-ask'); return d && { text: d.querySelector('textarea')?.value, note: d.querySelector('[role=alert]')?.textContent, busy: d.hasAttribute('data-busy'), toast: document.getElementById('toast').textContent }; });
      const note = re => until(p, s => new RegExp(s).test(document.querySelector('dialog.g-ask [role=alert]')?.textContent || ''), re, 20000);
      const gone = text => until(p, t => !document.querySelector('dialog.g-ask') && document.getElementById('toast').textContent === t, text, 20000);
      await p.evaluate(id => { void openCrowdV43(id); }, g);
      await p.click('#crowdDealPanelV213 [data-action="crowd-tell-all"]');
      calm(); await p.click(OK);
      check('пустой текст: окно открыто и просит написать', await note('Напиши сообщение') && !f.count(TELL), await ask());
      const body = 'Товар готов. Напиши, когда удобно забрать.';
      await p.fill(AREA, body); f.on(TELL, 'abort', 1); await p.click(OK);
      check('обрыв: окно открыто, ошибка в нём, текст на месте', await note('связ|дошло') && (await ask()).text === body && sent() === '0', { a: await ask(), n: sent() });
      await shot(p, '719-abort');
      if (keyed) {
        f.on(TELL, 'lost', 1); await p.click(OK);
        check('ответ потерян: «Не знаем, дошло ли», текст на месте', await until(p, () => !document.querySelector('dialog.g-ask[data-busy]'), null, 20000) && await note('Не знаем, дошло ли') && (await ask()).text === body && sent() === '4', { a: await ask(), n: sent() });
        await p.click(OK);
        check('повтор: «Отправлено: 4 покупателя», сообщений 4, а не 8', await gone('Отправлено: 4 покупателя') && sent() === '4', { a: await ask(), n: sent() });
      } else {
        await p.click(OK);
        check('прежняя база, без номера: сообщение уходит', await gone('Отправлено: 4 покупателя') && sent() === '4', { a: await ask(), n: sent() });
      }
      const calls = f.count(TELL);
      await p.click('#crowdDealPanelV213 [data-action="crowd-tell-all"]'); await p.fill(AREA, 'Второе сообщение'); f.on(TELL, 'hold', 1);
      await p.evaluate(s => { const b = document.querySelector(s); b.click(); b.click(); }, OK); await f.waiting(); await p.keyboard.press('Escape');
      const a = await ask();
      check('ждём ответа: окно с отметкой, второе нажатие и Esc ничего не делают', a?.busy && a.text === 'Второе сообщение' && f.count(TELL) === calls + 1, { a, n: f.count(TELL) - calls });
      await shot(p, '719-wait');
      f.release();
      check('ответ пришёл: окно закрыто, сообщение ушло один раз', await gone('Отправлено: 4 покупателя') && sent() === '8', { a: await ask(), n: sent() });
      if (keyed) {
        await p.click('#crowdDealPanelV213 [data-action="crowd-tell-all"]'); await p.fill(AREA, 'Третье сообщение'); f.on(TELL, 'lost', 1); await p.click(OK); await note('Не знаем');
        await p.click(ASK + ' button[value=cancel]'); await p.click('#crowdDealPanelV213 [data-action="crowd-tell-all"]');
        const kept = (await ask()).text; await p.evaluate(() => toast('…')); await p.click(OK);
        check('окно закрыли и открыли снова: текст на месте, повтор — без второй рассылки', kept === 'Третье сообщение' && await gone('Отправлено: 4 покупателя') && sent() === '12', { kept, n: sent() });
      }
      await done('рассылка', x);
    });
  } catch (error) { failed++; console.log('FAIL исключение ' + (error.stack || error)); }
  await browser.close(); server.close();
  console.log(failed ? `net_faults_v164_browser: ошибок ${failed}` : 'net_faults_v164_browser: все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
