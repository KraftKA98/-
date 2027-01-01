// ГИММИ (новый аудит, жесты): касания на закрытом стенде, Chromium, 390×844 и 320×640 (эмуляция касаний, не настоящий телефон).
//  · п. 431: окно идёт за пальцем с любого места, резкий короткий смах закрывает, передумал — пружина; закрытие смахом,
//    крестиком и «назад» играет один обратный путь в свою карточку; форма — только с верхней полосы; «меньше движения» — сразу;
//  · п. 433: капсула текущей сделки: шаг второй стороны меняет её без обновления, вверх — этапы и действия, вниз — в «Мои дела»;
//  · п. 434: голосовое удержанием: пять секунд на отмену, влево, вверх, короткое нажатие, обрыв касания и связи (микрофон — подставной);
//  · п. 435: один порог на все жесты, раздел «Движение» в каталоге оформления;
//  · п. 436: «Бирка»: у двух сторон линии сходятся на стыке и меняются вместе, без связи — слово сделки.
//  · п. 803: та же капсула на компьютере — внизу справа, колокольчик, тема и профиль свободны.
// Запуск: STAND_DB=<стенд> node supabase/tests/gestures_browser.cjs [папка для снимков]; ONLY=431 — одна часть.
const pw = require('playwright');
const S = require('./stand.cjs');
const { admin, q } = S, PORT = Number(process.env.PORT || process.env.STAND_PORT || 8767), ORIGIN = `http://localhost:${PORT}/`;
const SHOTS = process.argv[2] || process.env.SHOTS || '', ONLY = process.env.ONLY || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + String(JSON.stringify(detail)).slice(0, 900))); };
const part = name => (ONLY && !name.includes(ONLY) ? false : (console.log(name), true));
const until = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const pause = (page, ms) => page.evaluate(t => new Promise(r => setTimeout(r, t)), ms);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const enter = async (browser, who, context = PHONE, path = '', currentDocs = true) => {
  const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, currentDocs, context }), page = await st.open(path);
  page.setDefaultTimeout(12000);
  await page.waitForFunction(() => !!user && !!profile && requestsReadyV138);
  return { ...st, page };
};
/* Сделка тем же путём, что на сайте; встреча — через столько-то минут. */
const calm = () => admin('delete from gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15');
const step = (who, d, name) => { calm(); return S.rpc(who, 'hochu_workspace_v25', { p_action: 'deal_step', p_data: { deal_id: d, step: name, revision: Number(admin(`select revision from hochu_workspace_private.flow where deal_id = ${q(d)}`)) } }); };
const meet = (d, minutes) => admin(`set session_replication_role = replica; insert into hochu_guidance_private.schedule (deal_id, agreed_at, revision, agreed_revision) values (${q(d)}, now() + interval '${minutes} minutes', 1, 1) on conflict (deal_id) do update set agreed_at = excluded.agreed_at, revision = schedule.revision + 1`);
function deal(buyer, seller, title, minutes) {
  calm();
  const w = S.runAs(buyer, `insert into public.requests (buyer_id,title,description,category,city,budget) values (${q(buyer.id)},${q(title)},'Для города','Электроника','Екатеринбург',60000) returning id`);
  const o = S.runAs(seller, `insert into public.offers (request_id,seller_id,price,description) values (${q(w)},${q(seller.id)},27000,'Новый, в упаковке') returning id`);
  S.runAs(buyer, `select public.gimi_selection_v122('select', jsonb_build_object('offer_id', ${q(o)}, 'expected', public.gimi_selection_v122('terms', jsonb_build_object('offer_id', ${q(o)}))->'version'))`);
  const d = admin(`select id from public.deals where offer_id = ${q(o)}`);
  step(buyer, d, 'agree'); step(seller, d, 'agree');
  if (minutes) meet(d, minutes);
  return { w, o, d };
}
const two = n => { const list = ['b', 's'].map(k => S.addUser('g21' + k + n)); admin(`update auth.users set created_at = now() - interval '90 days' where id in (${list.map(x => q(x.id)).join(',')})`); return list; };
const clean = (...list) => list.flatMap(st => [...st.errors, ...st.pageErrors]);
/* Палец: путь по точкам за указанное время; up: false — палец остаётся на экране. */
async function finger(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
  const f = { send,
    async move(x1, y1, x2, y2, ms, steps = 8) { for (let i = 1; i <= steps; i++) { if (ms) await new Promise(r => setTimeout(r, ms / steps)); await send('touchMove', x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); } },
    async drag(x1, y1, x2, y2, ms = 80, up = true, steps = 8) { await send('touchStart', x1, y1); await f.move(x1, y1, x2, y2, ms, steps); if (up) await send('touchEnd'); } };
  return f;
}

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const n = Date.now() % 1e6;
  try {
    if (part('п. 431. Окно идёт за пальцем и садится в свою карточку')) {
      const buyer = S.addUser('g21b' + n), viewer = S.addUser('g21v' + n), long = 'Нужен велосипед для города. '.repeat(60);
      admin(`set session_replication_role = replica; insert into public.requests (buyer_id, title, description, category, city, budget, expires_at, status)
        select ${q(buyer.id)}, 'Велосипед городской ' || i, ${q(long)}, 'Электроника', 'Екатеринбург', 20000 + i, now() + interval '10 days', 'open' from generate_series(1, 9) i`);
      const st = await enter(browser, viewer), p = st.page, f = await finger(p);
      await p.evaluate(() => navigate('catalog'));
      await p.waitForSelector('#catalogRequests > .g-wish--row');
      /* Наблюдатель за обратным путём: какая анимация шла, сколько длилась и куда окно село. */
      await p.evaluate(() => {
        window.__back = [];
        const watch = () => {
          const run = document.getElementById('modal').getAnimations().find(a => a.id === 'sheet-return-v164');
          if (run && run !== window.__run) {
            window.__run = run;
            const time = run.effect.getComputedTiming().duration;
            run.pause(); run.currentTime = time - 0.01;
            requestAnimationFrame(() => requestAnimationFrame(() => { // страница после «назад» докручивается — окно догоняет карточку
            const m = document.getElementById('modal').getBoundingClientRect(), hit = document.elementFromPoint(195, 300);
            const card = document.querySelector(`#catalogRequests [data-wish-id="${window.__card}"]`)?.getBoundingClientRect();
            window.__back.push({ card: card && { x: card.left, y: card.top, w: card.width }, time, left: m.left, top: m.top, width: m.width, through: !document.getElementById('overlay').contains(hit), props: Object.keys(run.effect.getKeyframes()[1]).join() });
            run.play();
            }));
          }
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      const third = () => p.evaluate(() => { const c = [...document.querySelectorAll('#catalogRequests > .g-wish--row')][2], b = c.getBoundingClientRect(); return { id: c.dataset.wishId, x: b.left, y: b.top, w: b.width, h: b.height, title: c.querySelector('h3').textContent.trim() }; });
      const open = async () => {
        await p.evaluate(() => [...document.querySelectorAll('#catalogRequests > .g-wish--row')][2].scrollIntoView({ block: 'center', behavior: 'instant' }));
        await S.settle(p, 1500, 200);
        const c = await third();
        await p.touchscreen.tap(c.x + 130, c.y + 24);
        await until(p, () => !!document.querySelector('.overlay.show #modal .modalhead') && !document.getElementById('modal').getAnimations().some(a => a.playState === 'running') && window.gimmiSheet);
        await S.settle(p, 1500, 200);
        await p.evaluate(id => { window.__back.length = 0; window.__card = id; }, c.id);
        return c;
      };
      const isOpen = () => p.evaluate(() => document.getElementById('overlay').classList.contains('show'));
      const rest = () => until(p, () => !document.querySelector('.is-leaving,.is-pulled'));
      /* место карточки — в тот же миг: «назад» сам восстанавливает прокрутку страницы */
      const lands = (c, b) => b?.card && Math.abs(b.left - b.card.x) < 3 && Math.abs(b.top - b.card.y) < 3 && Math.abs(b.width - b.card.w) < 3;

      let c = await open();
      check('желание открылось из третьей карточки', await p.evaluate(t => document.querySelector('#modal .modalhead h2').textContent.includes(t), c.title));
      await f.drag(195, 700, 195, 300, 200);
      const scrolled = await p.evaluate(() => document.getElementById('modal').scrollTop);
      check('палец вверх — окно прокручивается, жест не мешает', scrolled > 100 && await isOpen(), scrolled);
      await f.drag(195, 300, 195, 420, 120);
      check('окно прокручено — палец вниз листает его, а не закрывает', await isOpen() && await p.evaluate(() => !document.querySelector('.is-pulled')));
      await p.evaluate(() => { document.getElementById('modal').scrollTop = 0; });
      await S.settle(p, 1200, 200);
      /* медленно на 60 px и назад — передумал */
      await f.drag(195, 430, 195, 520, 300, false);
      const held = await p.evaluate(() => ({ y: new DOMMatrix(getComputedStyle(document.getElementById('modal')).transform), veil: document.getElementById('overlay').style.background }));
      check('палец на экране — окно идёт за ним и чуть меньше, фон светлеет', held.y.f > 60 && held.y.a < 1 && held.y.a > 0.8 && /0\.3\d/.test(held.veil), held);
      await shot(p, 'g21-431-pull');
      await f.move(195, 520, 195, 450, 200); await f.send('touchEnd');
      check('передумал — пружина возвращает окно', await until(p, () => !document.querySelector('.is-pulled') && !document.getElementById('modal').style.transform) && await isOpen());
      await f.drag(195, 430, 195, 520, 90);
      check('резкий короткий смах из середины окна закрывает', !(await isOpen()));
      check('окно село в третью карточку за 240 мс', await until(p, () => window.__back.length === 1) && await p.evaluate(() => window.__back[0].time) === 240 && lands(c, await p.evaluate(() => window.__back[0])), [c, await p.evaluate(() => window.__back)]);
      check('уходящее окно не ловит нажатия', await p.evaluate(() => window.__back[0].through));
      check('карточка на миг подсвечена', await until(p, id => document.querySelector(`#catalogRequests [data-wish-id="${id}"]`).getAnimations().some(a => a.id === 'sheet-home-v164'), c.id, 3000));
      await rest();
      check('смах не нажал на то, что под пальцем', !(await isOpen()) && await p.evaluate(() => mode === 'catalog'));

      c = await open();
      await p.click('#modal .modalhead .close');
      check('крестик: тот же путь в карточку', !(await isOpen()) && await until(p, () => window.__back.length === 1) && lands(c, await p.evaluate(() => window.__back[0])), await p.evaluate(() => window.__back));
      await rest();
      c = await open();
      await p.waitForFunction(() => /wish=/.test(location.search));
      await p.evaluate(() => history.back());
      check('системный «назад»: тот же путь в карточку', await until(p, () => window.__back.length === 1) && !(await isOpen()) && lands(c, await p.evaluate(() => window.__back[0])), [c, await p.evaluate(() => window.__back)]);
      await rest();

      c = await open();
      await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await p.evaluate(() => { closeModal(); scrollTo(0, 0); });
      await until(p, () => window.__back.length === 1);
      const away = await p.evaluate(() => window.__back[0]);
      check('карточки на экране нет — окно уходит вниз', away && (lands(c, away) || away.top > 800), away);
      await rest();

      /* сразу другое окно: уходящее не мешает */
      c = await open();
      await p.evaluate(() => { closeModal(); modal({ title: 'Второе окно', body: '<p>Текст</p>' }); });
      check('следом открылось другое окно — анимация ухода ему не мешает', await until(p, () => !document.querySelector('.is-leaving') && document.querySelector('.overlay.show h2')?.textContent === 'Второе окно' && !document.getElementById('modal').inert && !document.getElementById('modal').style.transform));
      await p.evaluate(() => closeModal());
      await rest();

      /* форма желания: из середины не закрывается, за верх — закрывается, черновик цел */
      await p.evaluate(() => openRequest());
      await p.waitForSelector('.overlay.show #modal form input[name=title]', { state: 'attached' });
      await S.settle(p, 1500, 300);
      await p.evaluate(() => { const i = document.querySelector('#modal form [name=title]'); i.value = 'Складной велосипед'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      await f.drag(195, 500, 195, 700, 100);
      check('форма: смах из середины не закрывает', await isOpen());
      const top = await p.evaluate(() => { const m = document.getElementById('modal'); m.scrollTop = 0; return m.getBoundingClientRect().top; });
      await f.drag(195, top + 14, 195, top + 260, 160);
      check('форма: за верхнюю полосу закрывается', await until(p, () => !document.getElementById('overlay').classList.contains('show')), [top, await p.evaluate(() => { const m = document.getElementById('modal'); return { top: m.getBoundingClientRect().top, scroll: m.scrollTop, move: m.style.transform, run: m.getAnimations().map(x => x.animationName || x.id), dialog: document.querySelector('dialog[open]')?.innerText.slice(0, 120), focus: document.activeElement.tagName }; })]);
      await rest();
      await p.evaluate(() => openRequest());
      check('черновик в форме не потерян', await until(p, () => document.querySelector('#modal form [name=title]')?.value === 'Складной велосипед' || /Складной велосипед/.test(document.getElementById('modal').innerText)));
      await p.evaluate(() => closeModal());
      check('ошибок страницы нет', !clean(st).length, clean(st));
      await st.ctx.close();

      const calm = await enter(browser, viewer, { ...PHONE, reducedMotion: 'reduce' }), pc = calm.page, fc = await finger(pc);
      await pc.evaluate(() => { navigate('catalog'); modal({ title: 'Окно', body: '<p style="height:600px">Текст</p>' }); });
      await until(pc, () => !!window.gimmiSheet);
      await fc.drag(195, 500, 195, 620, 80);
      check('«меньше движения»: смах закрывает сразу, без анимации', await pc.evaluate(() => !document.getElementById('overlay').classList.contains('show') && !document.querySelector('.is-leaving') && !document.getElementById('modal').getAnimations().length));
      check('«меньше движения»: ошибок нет', !clean(calm).length, clean(calm));
      await calm.ctx.close();
    }
    if (part('п. 433. Капсула текущей сделки')) {
      const [B, V] = two('c' + n), D = deal(B, V, 'Велосипед городской с корзиной и длинным названием', 180);
      step(V, D.d, 'ready');
      const nobody = S.addUser('g21n' + n), none = await enter(browser, nobody);
      await S.settle(none.page, 3000, 400);
      check('сделок нет — капсулы нет, файл не загружен', await none.page.evaluate(() => !document.getElementById('dealCapsule') && !window.gimmiCapsule));
      await none.ctx.close();

      const st = await enter(browser, B, PHONE, '', false), p = st.page, f = await finger(p); // pending consent is intentional for the live capsule
      const look = () => p.evaluate(() => { const c = document.getElementById('dealCapsule'); return { shown: !!c && !c.hidden && !c.classList.contains('is-away'), text: c?.querySelector('.g-cap-tx')?.innerText || '', go: c?.querySelector('.g-cap-mini .g-cap-go')?.innerText || '', open: c?.querySelector('.g-cap-tx')?.getAttribute('aria-expanded') }; });
      const spot = () => p.evaluate(() => { const b = document.querySelector('.g-cap-mini').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; });
      const still = () => until(p, () => { const c = document.getElementById('dealCapsule'); return c && !c.getAnimations({ subtree: true }).some(a => a.playState === 'running' && !(a instanceof CSSTransition && a.transitionProperty === 'visibility')); });
      check('идёт сделка — капсула появилась', await until(p, () => document.getElementById('dealCapsule')?.hidden === false, null, 20000), await look());
      await still();
      await p.waitForSelector('[data-consent-bar-v157]');
      check('непринятые документы не закрывают капсулу и доступны', await p.evaluate(() => {
        const notice = document.querySelector('[data-consent-bar-v157]'), cap = document.querySelector('.g-cap-mini');
        const r = notice.getBoundingClientRect(), c = cap.getBoundingClientRect(), b = notice.querySelector('[data-consent-open-v157]').getBoundingClientRect();
        return r.bottom <= c.top && notice.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
      }));
      // П. 966: конкурирующая нижняя капсула — уведомление об обновлении документов в потоке,
      // после шапки и непосредственно перед содержимым, не перекрывает вкладки при узком/широком экране.
      for (const [width,height] of [[320,844],[390,844],[844,390],[1280,900]]) {
        await p.setViewportSize({width,height});
        for (const screen of ['catalog','matches','meet']) {
          await p.evaluate(x=>{navigate(x);scrollTo(0,0)},screen);
          await S.settle(p,1000,200);
          await p.evaluate(()=>scrollTo({top:0,left:0,behavior:'instant'}));
          await p.waitForFunction(()=>scrollY===0);
          await p.waitForFunction(()=>getComputedStyle(document.querySelector('[data-consent-bar-v157]')).position==='relative');
          const spacing = await p.evaluate(()=>{
            const notice=document.querySelector('[data-consent-bar-v157]'), header=document.querySelector('.app>header'), content=document.querySelector('#main > .page.active');
            const r=notice.getBoundingClientRect(), h=header.getBoundingClientRect(), c=content?.getBoundingClientRect();
            return {header:r.top>=h.bottom-1,headerBottom:h.bottom,noticeTop:r.top,next:!c||r.bottom<=c.top+1,visible:r.width>0,wide:document.documentElement.scrollWidth<=innerWidth+1};
          });
          check('966: уведомление в потоке '+width+'×'+height+' '+screen, spacing.header&&spacing.next&&spacing.visible&&spacing.wide, spacing);
          await shot(p,'g21-966-'+width+'-'+screen);
        }
      }
      await p.setViewportSize({width:390,height:844});await p.evaluate(()=>navigate('home'));await still();
      const first = await look();
      check('в капсуле — что сейчас, вещь, время встречи и одна кнопка «Забрал»', /встреча/.test(first.text) && /Велосипед/.test(first.text) && first.go === 'Забрал', first);
      await shot(p, 'g21-433-mini');
      const seen = [];
      for (const page of ['catalog', 'matches', 'inbox', 'profile', 'home']) { await p.evaluate(x => navigate(x), page); await S.settle(p, 1500, 200); seen.push((await look()).shown); }
      check('капсула видна на всех основных экранах', seen.every(Boolean), seen);
      /* меню и «+» не закрыты */
      const free = () => p.evaluate(() => { const c = document.querySelector('.g-cap-mini').getBoundingClientRect(); return { below: c.bottom, menu: document.querySelector('nav.bottom').getBoundingClientRect().top, hits: [...document.querySelectorAll('nav.bottom button')].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }), wide: document.documentElement.scrollWidth <= innerWidth, small: [...document.querySelectorAll('.g-cap-mini button')].filter(b => b.getBoundingClientRect().height < 43.5).length }; });
      let room = await free();
      check('капсула не закрывает меню и «+», кнопки не меньше 44 px', room.hits && room.wide && !room.small && room.below <= room.menu + 1, room);

      /* вторая сторона сделала шаг: без обновления страницы, без прыжка */
      await p.evaluate(() => { scrollTo(0, 0); window.__said = []; new MutationObserver(() => window.__said.push(document.querySelector('#dealCapsule + [role=status]').textContent)).observe(document.querySelector('#dealCapsule + [role=status]'), { childList: true, characterData: true, subtree: true }); });
      const tall = await p.evaluate(() => [scrollY, document.documentElement.scrollHeight]);
      step(V, D.d, 'shipped');
      await p.evaluate(() => loadNotifications());
      check('шаг продавца изменил капсулу без обновления', await until(p, was => document.querySelector('.g-cap-tx b').textContent !== was, first.text.split('\n')[0]), await look());
      await still();
      check('диктор услышал новое один раз', await p.evaluate(() => window.__said.length === 1 && /Велосипед/.test(window.__said[0])), await p.evaluate(() => window.__said));
      check('экран под капсулой не сдвинулся', JSON.stringify(await p.evaluate(() => [scrollY, document.documentElement.scrollHeight])) === JSON.stringify(tall), tall);

      /* палец вверх — лист; вниз — строка; ещё раз вниз — «Мои дела» */
      let c = await spot();
      await f.drag(c.x + 120, c.y + 30, c.x + 120, c.y - 130, 160);
      check('палец вверх — этапы и действия', await until(p, () => document.querySelector('.g-cap-tx').getAttribute('aria-expanded') === 'true') && await p.evaluate(() => document.querySelectorAll('.g-cap-steps li').length === 5 && document.querySelectorAll('.g-cap-steps [aria-current]').length === 1));
      await still(); await pause(p, 700);
      await shot(p, 'g21-433-open');
      const full = await p.evaluate(() => { const b = document.getElementById('dealCapsule').getBoundingClientRect(); return { x: b.left, y: b.top, small: [...document.querySelectorAll('.g-cap-acts button')].filter(x => x.getBoundingClientRect().height < 43.5 || x.scrollWidth > x.clientWidth + 1).length }; });
      check('кнопки листа — от 44 px и не обрезаны', !full.small, full);
      await f.drag(full.x + 120, full.y + 20, full.x + 120, full.y + 150, 120);
      check('палец вниз — свернулась в строку', await until(p, () => document.querySelector('.g-cap-tx').getAttribute('aria-expanded') === 'false') && (await look()).shown);
      await pause(p, 700);
      c = await spot();
      await f.drag(c.x + 120, c.y + 20, c.x + 120, c.y + 90, 100);
      check('ещё раз вниз — ушла в «Мои дела»', await until(p, () => document.getElementById('dealCapsule').hidden && !('dealCapsule' in document.documentElement.dataset)));
      await p.evaluate(() => gimiStatesV121.refresh());
      check('ушла — не возвращается, пока нет нового', await p.evaluate(() => document.getElementById('dealCapsule').hidden));

      /* вторая сделка с более близкой встречей: новое возвращает капсулу */
      const D2 = deal(B, V, 'Самокат взрослый', 60);
      await p.evaluate(async () => { await refreshAll(); await gimiStatesV121.refresh(); });
      check('две сделки — ближайшая по времени и «ещё 1»', await until(p, () => /Самокат/.test(document.querySelector('.g-cap-tx')?.innerText || '') && /ещё 1/.test(document.querySelector('.g-cap-tx').innerText)), await look());
      check('ничего не ждут от покупателя — «Написать»', (await look()).go === 'Написать', await look());
      await pause(p, 600);
      /* прокрутка */
      await p.evaluate(() => { navigate('home'); scrollTo(0, 0); });
      await S.settle(p, 1500, 200);
      await p.evaluate(() => scrollTo(0, 500));
      const down = await until(p, () => document.getElementById('dealCapsule').classList.contains('is-small'));
      await pause(p, 700);
      const hit = (x, y) => p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#dealCapsule'), [x, y]);
      c = await spot();
      const dot = [await hit(c.r - 32, c.b - 20), await hit(c.x + 160, c.b - 20), await hit(c.x + 32, c.b - 20)]; // UX-007: кружок справа — слева у карточек названия
      check('п. 630: листают вниз — кружок 64 px, справа; слева и посередине нажимается страница', down && dot[0] && !dot[1] && !dot[2], dot);
      await shot(p, 'g21-630-dot-390');
      await p.mouse.click(c.r - 32, c.b - 20);
      check('п. 630: нажали на кружок — снова строка', await until(p, () => !document.getElementById('dealCapsule').classList.contains('is-small') && document.querySelector('.g-cap-tx').getAttribute('aria-expanded') === 'false'));
      await p.evaluate(() => scrollTo(0, 200)); await pause(p, 200);
      await p.evaluate(() => scrollTo(0, 500));
      const again = await until(p, () => document.getElementById('dealCapsule').classList.contains('is-small'));
      await p.evaluate(() => scrollTo(0, 300));
      check('листают вверх — строка возвращается', again && await until(p, () => !document.getElementById('dealCapsule').classList.contains('is-small')));
      /* клавиатура */
      await p.focus('.g-cap-tx'); await p.keyboard.press('Enter');
      const opened = await until(p, () => document.activeElement.closest('.g-cap-acts'));
      await p.keyboard.press('Escape');
      check('с клавиатуры: Enter раскрывает, Esc сворачивает и возвращает фокус', opened && await until(p, () => document.activeElement.classList.contains('g-cap-tx')));
      await p.evaluate(() => gimmiCapsule.plain(false));
      check('название вещи скрыто настройкой', await p.evaluate(() => !/Самокат/.test(document.getElementById('dealCapsule').textContent)), await look());
      await p.evaluate(() => gimmiCapsule.plain(true));
      /* завершение */
      step(B, D2.d, 'received'); step(B, D.d, 'received');
      await p.evaluate(async () => { await refreshAll(); await gimiStatesV121.refresh(); });
      check('сделки завершены — капсула ушла', await until(p, () => document.getElementById('dealCapsule').hidden), await look());
      check('ошибок страницы нет', !clean(st).length, clean(st));
      await st.ctx.close();

      /* продавец: шаг из капсулы; 320 px, тёмная тема */
      const D3 = deal(B, V, 'Кресло', 120), se = await enter(browser, V, { ...PHONE, viewport: { width: 320, height: 640 } }), ps = se.page;
      await until(ps, () => document.getElementById('dealCapsule')?.hidden === false, null, 20000);
      await ps.evaluate(() => { document.getElementById('themeToggleV78')?.click(); });
      await S.settle(ps, 1500, 300);
      await until(ps, () => !!document.querySelector('[data-nps-v156]'), null, 4000);
      await ps.evaluate(() => document.querySelector('[data-nps-v156]')?.remove()); // опрос о сайте пришёл из-за двух завершённых сделок
      /* FIX-003: низкий экран — строка показалась и через три секунды стала кружком, нажатие возвращает её */
      const rests = await until(ps, () => document.getElementById('dealCapsule').classList.contains('is-small'));
      await pause(ps, 600);
      const round = await ps.evaluate(() => { const c = document.getElementById('dealCapsule').getBoundingClientRect(), at = (x, y) => !!document.elementFromPoint(x, y)?.closest('#dealCapsule'); return [at(276, c.bottom - 32), at(44, c.bottom - 32)]; });
      check('320×640: капсула сама сворачивается в кружок справа, слева страница свободна', rests && round[0] && !round[1], round);
      await ps.evaluate(() => document.querySelector('.g-cap-tx').click());
      await until(ps, () => !document.getElementById('dealCapsule').classList.contains('is-small')); await pause(ps, 600);
      room = await ps.evaluate(() => { const c = document.querySelector('.g-cap-mini').getBoundingClientRect(), t = document.querySelector('.g-cap-tx').getBoundingClientRect(); return { left: c.left, right: c.right, text: t.width, below: c.bottom, menu: document.querySelector('nav.bottom').getBoundingClientRect().top, wide: document.documentElement.scrollWidth <= innerWidth }; });
      check('320 px: капсула в экране, меню свободно, тексту есть место', room.left >= 0 && room.right <= 320 && room.wide && room.text > 110 && room.below <= room.menu + 1, room);
      await shot(ps, 'g21-433-320-dark');
      check('у продавца кнопка шага — «Собрал»', await ps.evaluate(() => document.querySelector('.g-cap-mini .g-cap-go').innerText) === 'Собрал');
      calm();
      await ps.tap('.g-cap-mini .g-cap-go');
      check('нажал — этап сохранён в базе, кнопка стала следующей', await until(ps, () => document.querySelector('.g-cap-mini .g-cap-go').innerText === 'Выехал') && admin(`select stage from hochu_workspace_private.flow where deal_id = ${q(D3.d)}`) === 'ready');
      check('у продавца ошибок нет', !clean(se).length, clean(se));
      await se.ctx.close();
    }

    if (part('п. 803. Капсула на компьютере: внизу справа, шапка свободна')) {
      const [buyer, seller] = two('803' + n), x = deal(buyer, seller, 'Дрель ударная', 0);
      const HEAD = ['header [data-on-click="openNotifications()"]', '#themeToggleV78', '#headerProfileV43'];
      const place = page => page.evaluate(() => {
        const c = document.querySelector('.g-cap'), b = c.getBoundingClientRect(), dot = c.querySelector('.g-cap-tx').getBoundingClientRect();
        /* видна только строка: остальное обрезано clip-path до нажатия */
        return { right: innerWidth - b.right, bottom: innerHeight - b.bottom, top: dot.top, inHead: !!c.closest('header'), hit: c.contains(document.elementFromPoint(dot.left + 5, dot.top + dot.height / 2)), wide: document.documentElement.scrollWidth - innerWidth };
      });
      const free = page => page.evaluate(list => list.filter(s => { const e = document.querySelector(s), b = e?.getBoundingClientRect(); return !b || !e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); }), HEAD);
      for (const [who, name] of [[buyer, 'покупатель'], [seller, 'продавец']])
        for (const [width, height] of [[1024, 768], [1366, 768], [1920, 1080]]) {
          const st = await enter(browser, who, { viewport: { width, height } }), p = st.page;
          await until(p, () => !!document.querySelector('.g-cap')?.checkVisibility() && !document.querySelector('.g-cap').getAnimations().length);
          const v = await place(p), shut = await free(p);
          check(`${name}, ${width}: полоса целиком внизу справа, три кнопки шапки нажимаются`, !v.inHead && v.hit && v.right === 24 && v.bottom === 24 && v.top > height / 2 && v.wide <= 0 && !shut.length, { v, shut });
          await shot(p, `803-${name === 'покупатель' ? 'buyer' : 'seller'}-${width}`);
          if (width === 1366) {
            await p.click('.g-cap-tx');
            check('раскрытая полоса с этапами помещается на экран', await until(p, () => { const c = document.querySelector('.g-cap'), h = c.querySelector('h2').getBoundingClientRect(); return c.querySelector('.g-cap-tx').getAttribute('aria-expanded') === 'true' && h.top > 0 && document.elementFromPoint(h.left + 5, h.top + 5)?.closest('.g-cap'); }));
            await shot(p, `803-open-${name === 'покупатель' ? 'buyer' : 'seller'}`);
            await p.click('.g-cap [data-action=capsule-fold]');
            await p.click(HEAD[0]);
            check('«Уведомления» открываются мышью', await until(p, () => /Уведомления/.test(document.querySelector('.overlay.show #modal')?.innerText || '')));
          }
          check(`${name}, ${width}: ошибок на странице нет`, !clean(st).length, clean(st));
          await st.ctx.close();
        }
      /* Окно растянули с телефонной ширины — и обратно. */
      const st = await enter(browser, buyer, { viewport: { width: 390, height: 844 } }), p = st.page, seen = () => until(p, () => !!document.querySelector('.g-cap')?.checkVisibility() && !document.querySelector('.g-cap').getAnimations().length);
      await seen();
      const small = await p.evaluate(() => { const c = document.querySelector('.g-cap').getBoundingClientRect(), d = document.querySelector('nav.bottom').getBoundingClientRect(); return { over: d.top - c.bottom, top: c.bottom }; });
      check('на телефоне полоса над нижним меню, как была', small.over >= 0 && small.top > 600, small);
      await p.setViewportSize({ width: 1366, height: 768 }); await seen();
      const big = await place(p), shut = await free(p);
      check('растянули окно: полоса внизу справа, шапка свободна', big.hit && big.right === 24 && big.bottom === 24 && !shut.length, { big, shut });
      check('с клавиатуры полоса идёт после шапки и до страницы', await p.evaluate(() => { const c = document.querySelector('.g-cap'), after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); return after(document.querySelector('#headerProfileV43'), c) && after(c, document.querySelector('#main')); }));
      await st.ctx.close();
    }
    if (part('п. 434. Голосовое удержанием')) {
      const [B, V] = two('v' + n), D = deal(B, V, 'Колонка портативная', 0), st = await enter(browser, B, { ...PHONE, permissions: ['microphone'] }), p = st.page, f = await finger(p);
      let net = true;
      await p.route('**/storage/v1/object/**', async route => {
        const path = new URL(route.request().url()).pathname, m = path.match(/\/object\/(hochu-voice-v55)\/(.+)$/), sign = path.match(/\/object\/sign\/hochu-voice-v55\/(.+)$/);
        /* как настоящее хранилище: ссылка на файл, которого нет, не выдаётся */
        if (sign && admin(`select count(*) from storage.objects where bucket_id = 'hochu-voice-v55' and name = ${q(decodeURIComponent(sign[1]))}`) === '0') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"statusCode":"404","error":"not_found","message":"Object not found"}' });
        if (route.request().method() !== 'POST' || !m) return route.fallback();
        if (!net) return route.abort('internetdisconnected');
        const size = route.request().postDataBuffer()?.length || 5000;
        admin(`insert into storage.objects (bucket_id, name, owner, metadata) values ('hochu-voice-v55', ${q(decodeURIComponent(m[2]))}, ${q(B.id)}, ${q(JSON.stringify({ size, mimetype: /m4a$/.test(m[2]) ? 'audio/mp4' : 'audio/webm' }))}::jsonb) on conflict do nothing`);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: m[2] }) });
      });
      await p.evaluate(() => { const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__mics = []; navigator.mediaDevices.getUserMedia = async x => { const s = await get(x); window.__mics.push(s); return s; }; });
      const voices = () => JSON.parse(admin(`select coalesce(jsonb_agg(duration_ms), '[]') from hochu_trade_private.voices where context_id = ${q(D.o)}`));
      const muted = () => p.evaluate(() => window.__mics.every(s => s.getTracks().every(t => t.readyState === 'ended')));
      calm();
      await p.evaluate(id => openChat(id), D.o);
      await p.waitForSelector('.chat-input-row-v137 [data-voice-start-v55]');
      check('файл удержания загрузился с перепиской', await until(p, () => !!window.gimmiVoiceHold && /Зажми/.test(document.querySelector('[data-voice-start-v55]').title)));
      await S.settle(p, 1500, 300);
      const mic = await p.evaluate(() => { const b = document.querySelector('[data-voice-start-v55]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      const live = () => until(p, () => !!document.querySelector('.g-hold') && voiceDraftV55?.phase === 'recording');
      const hold = async ms => { await f.send('touchStart', mic.x, mic.y); const ok = await live(); await pause(p, ms); return ok; };
      const wait = () => p.evaluate(() => document.querySelector('.bubble.is-voice')?.innerText || '');

      const high = await p.evaluate(() => document.querySelector('.chat-scroll')?.clientHeight);
      check('удержание — запись идёт', await hold(1500));
      const pane = await p.evaluate(() => { const g = document.querySelector('.g-hold'), b = g.getBoundingClientRect(), d = document.querySelector('.g-hold-dot').getBoundingClientRect(); return { left: b.left, right: b.right, dot: d.width, x: d.left + d.width / 2, y: d.top + d.height / 2, time: g.querySelector('.g-hold-time').textContent }; });
      check('круг вырос под пальцем, время идёт, переписка не сдвинулась', pane.dot > 55 && Math.abs(pane.x - mic.x) < 6 && Math.abs(pane.y - mic.y) < 6 && /^0:0[12]$/.test(pane.time) && pane.left >= 0 && pane.right <= 390 && high === await p.evaluate(() => document.querySelector('.chat-scroll')?.clientHeight), [pane, mic]);
      await shot(p, 'g21-434-hold');
      await f.send('touchEnd');
      check('отпустил — сообщение в переписке с «Отменить отправку», микрофон выключен', await until(p, () => /Отменить отправку/.test(document.querySelector('.bubble.is-voice')?.innerText || '')) && await muted(), await wait());
      await shot(p, 'g21-434-wait');
      check('пять секунд на сервер ничего не уходит', voices().length === 0 && admin(`select count(*) from storage.objects where bucket_id = 'hochu-voice-v55' and owner = ${q(B.id)}`) === '0');
      await p.tap('.bubble.is-voice [data-do=undo]');
      check('отменил — сообщения нет', await p.evaluate(() => !document.querySelector('.bubble.is-voice')));
      await pause(p, 5400);
      check('отменённое не ушло и позже', voices().length === 0);

      calm();
      await hold(3000); await f.send('touchEnd');
      check('удержание 3 с и отпускание — ушло одно сообщение', await until(p, () => !!document.querySelector('[data-voice-message-v55] button, [data-voice-message-v55] audio') && !document.querySelector('.bubble.is-voice'), null, 20000), [voices(), await wait()]);
      check('длина записи верная', voices().length === 1 && voices()[0] > 2800 && voices()[0] < 4500, voices());

      await hold(1200); await f.move(mic.x, mic.y, mic.x - 140, mic.y, 150);
      check('влево — запись отменена и микрофон выключен ещё до отпускания', await until(p, () => !document.querySelector('.g-hold') && !voiceDraftV55) && await muted());
      await f.send('touchEnd');

      await hold(1100); await f.move(mic.x, mic.y, mic.x, mic.y - 130, 150); await f.send('touchEnd');
      check('вверх — запись закреплена', await until(p, () => !!document.querySelector('.g-hold.is-locked')));
      await pause(p, 1200);
      const locked = await p.evaluate(() => { const g = document.querySelector('.g-hold').getBoundingClientRect(); return { phase: voiceDraftV55?.phase, bottom: g.bottom, right: g.right, names: [...document.querySelectorAll('.g-hold button')].map(b => b.innerText), small: [...document.querySelectorAll('.g-hold button')].filter(b => b.getBoundingClientRect().height < 43.5).length }; });
      check('запись идёт без пальца; «Удалить», «Прослушать», «Отправить»', locked.phase === 'recording' && locked.names.join() === 'Удалить,Прослушать,Отправить' && !locked.small && locked.bottom <= 844 && locked.right <= 390, locked);
      await shot(p, 'g21-434-lock');
      await p.tap('.g-hold [data-do=listen]');
      check('«Прослушать» — прежняя панель с готовой записью', await until(p, () => voiceDraftV55?.phase === 'ready' && !!document.querySelector('[data-voice-panel-v55] audio')) && await muted());
      await p.evaluate(() => cleanupVoiceV55());
      check('всё это время лишнего не ушло', voices().length === 1, voices());

      await f.send('touchStart', mic.x, mic.y); await live(); await f.send('touchEnd');
      check('короче секунды — не уходит', await until(p, () => !voiceDraftV55 && !document.querySelector('.g-hold')) && !(await wait()));
      await p.touchscreen.tap(mic.x, mic.y);
      check('короткое нажатие — прежняя запись с «Остановить»', await until(p, () => /Идёт запись/.test(document.querySelector('[data-voice-panel-v55]')?.innerText || '') && /Остановить/.test(document.querySelector('[data-voice-panel-v55]').innerText)));
      await p.evaluate(() => cleanupVoiceV55());
      await hold(1300); await f.send('touchCancel');
      check('касание прервал звонок — запись цела и ждёт прослушивания', await until(p, () => voiceDraftV55?.phase === 'ready' && !!document.querySelector('[data-voice-panel-v55] audio')));
      await p.evaluate(() => cleanupVoiceV55());

      net = false;
      await hold(1500); await f.send('touchEnd');
      check('нет сети — запись ждёт в переписке с «Повторить»', await until(p, () => /Нет связи/.test(document.querySelector('.bubble.is-voice')?.innerText || '') && !!document.querySelector('.bubble.is-voice [data-do=retry]'), null, 15000), await wait());
      net = true; calm();
      await p.evaluate(() => dispatchEvent(new Event('online')));
      check('связь вернулась — сообщение ушло само, одно', await until(p, () => !document.querySelector('.bubble.is-voice') && document.querySelectorAll('[data-voice-message-v55] :is(button,audio)').length >= 2, null, 20000) && voices().length === 2, [voices(), await wait()]);
      const noise = clean(st).filter(x => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(x));
      check('ошибок страницы нет', !noise.length, noise);
      await st.ctx.close();
    }

    if (part('п. 435. Раздел «Движение» в каталоге оформления')) {
      for (const [width, height] of [[390, 844], [1280, 900]]) {
        const ctx = await browser.newContext({ viewport: { width, height } }), p = await ctx.newPage(), bad = [];
        p.on('pageerror', e => bad.push(e.message));
        p.on('console', m => { if (m.type() === 'error') bad.push(m.text()); });
        for (const theme of ['', '?theme=dark']) {
          await p.goto(ORIGIN + 'design.html' + theme);
          await until(p, () => document.documentElement.dataset.states === 'ready');
          const run = name => p.evaluate(async key => {
            const card = document.querySelector(`[data-mv="${key}"]`), thing = card.querySelector('.mv-thing');
            card.querySelector('button').click();
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const moved = thing.getAnimations().length > 0 || !!thing.style.transform;
            await Promise.all(thing.getAnimations().map(a => a.finished));
            while (thing.style.transform) await new Promise(requestAnimationFrame); // пружина примера «Не вышло» идёт по кадрам
            return moved;
          }, name);
          const five = ['come', 'pick', 'go', 'back', 'refuse'], list = [];
          for (const name of five) list.push(await run(name));
          check(`${width}${theme}: пять примеров движутся`, list.every(Boolean), list);
          check(`${width}${theme}: «не вышло» говорит почему`, await until(p, () => /нет связи/.test(document.querySelector('[data-mv=refuse] .mv-note').textContent)));
          await p.locator('[data-kit=motion]').scrollIntoViewIfNeeded();
          if (SHOTS) await p.locator('[data-kit=motion]').screenshot({ path: `${SHOTS}/g21-435-${width}${theme ? '-dark' : ''}.png` });
          await p.check('[data-mv-still]');
          const quiet = [];
          for (const name of five) quiet.push(await run(name));
          check(`${width}${theme}: без анимации всё встаёт сразу`, quiet.every(x => !x), quiet);
          check(`${width}${theme}: страница не шире экрана`, await p.evaluate(() => document.querySelector('[data-kit=motion]').scrollWidth <= innerWidth));
        }
        check(`${width}: ошибок нет`, !bad.length, bad);
        await ctx.close();
      }
      const same = await (async () => { const st = await S.openBrowser(browser, { origin: ORIGIN, context: PHONE }), p = await st.open(); const r = await p.evaluate(() => [gimmiCore.flung(100, 0, 844), gimmiCore.flung(125, 0, 844), gimmiCore.flung(60, 0.6, 844), gimmiCore.flung(30, 0, 100), gimmiCore.flung(40, 0, 100)]); await st.ctx.close(); return r; })();
      check('порог: путь и скорость решают вместе, мелкому — 35% размера', JSON.stringify(same) === '[false,true,true,false,true]', same);
    }

    if (part('п. 436. «Бирка»: линии сошлись')) {
      const [B, V] = two('t' + n), D = deal(B, V, 'Велосипед городской', 60);
      const b = await enter(browser, B), v = await enter(browser, V);
      calm();
      for (const x of [b, v]) { await x.page.evaluate(id => openDealFlow(id), D.d); }
      check('за час до встречи у обоих есть «Мы на месте»', (await Promise.all([b, v].map(x => until(x.page, () => /Мы на месте/.test(document.querySelector('[data-deal-tag]')?.innerText || ''))))).every(Boolean));
      await shot(b.page, 'g21-436-deal');
      await b.page.tap('[data-action=tag-open]');
      check('покупатель отметился — ждёт продавца, знака нет', await until(b.page, () => /Ждём продавца/.test(document.querySelector('.g-tag [data-tag=text]').textContent)) && await b.page.evaluate(() => document.querySelector('.g-tag-sign').hidden));
      await v.page.evaluate(id => openDealFlow(id), D.d);
      check('продавец видит, что покупатель на месте', await until(v.page, () => /Покупатель уже на месте/.test(document.querySelector('[data-deal-tag]')?.innerText || '')));
      await v.page.tap('[data-action=tag-open]');
      const ready = await Promise.all([b, v].map(x => until(x.page, () => !!document.querySelector('.g-tag-sign:not([hidden]) svg'))));
      const read = x => x.page.evaluate(() => { const s = document.querySelector('.g-tag-sign'), g = s.querySelector('svg').getBoundingClientRect(), p = [...s.querySelectorAll('[data-y]')]; return { side: s.className.slice(-1), left: g.left, right: g.right, lines: p.map(e => e.getAttribute('class') + e.dataset.y).join(), word: document.querySelector('.g-tag-word b').textContent, h: g.height }; });
      const match = async () => { for (let i = 0; i < 4; i++) { const r = await Promise.all([read(b), read(v)]); if (r[0].lines === r[1].lines || i === 3) return r; await pause(b.page, 400); } };
      for (const z of [b, v]) await until(z.page, () => !document.querySelector('.g-tag-sign').getAnimations().length); // половина приехала на место
      const [x, y] = await match();
      check('у обоих одни и те же линии на стыке и одно слово', ready.every(Boolean) && x.lines === y.lines && x.word === y.word && x.word.length > 2, [x, y]);
      check('половины — у краёв экрана: у покупателя справа, у продавца слева', x.side === 'a' && y.side === 'b' && Math.abs(x.right - 390) < 1 && Math.abs(y.left) < 1 && x.h === y.h, [x, y]);
      check('без цвета: четыре линии разного вида', new Set(x.lines.split(',').map(t => t.slice(0, 8))).size === 4, x.lines);
      await S.settle(b.page, 1500, 500); await S.settle(v.page, 1500, 500);
      await shot(b.page, 'g21-436-buyer'); await shot(v.page, 'g21-436-seller');
      /* смена: оба меняются почти одновременно и снова одинаковы */
      const change = z => z.page.evaluate(was => new Promise(r => { const look = () => { const now = [...document.querySelectorAll('.g-tag-sign [data-y]')].map(e => e.getAttribute('class') + e.dataset.y).join(); if (now && now !== was) r(Date.now()); else requestAnimationFrame(look); }; look(); }), x.lines);
      const from = (await match())[0];
      const times = from.lines === x.lines ? await Promise.all([change(b), change(v)]) : [0, 0];
      const [x2, y2] = await match();
      check('через полминуты рисунок сменился у обоих вместе (разница до 1,5 с) и снова одинаков', Math.abs(times[0] - times[1]) < 1500 && x2.lines === y2.lines && x2.lines !== x.lines && x2.word === y2.word, [times, x2, y2]);
      check('сделка от этого не изменилась', admin(`select f.stage || ':' || d.status from public.deals d join hochu_workspace_private.flow f on f.deal_id = d.id where d.id = ${q(D.d)}`) === 'agreed:selected');
      /* связь пропала */
      await b.page.route('**/rpc/gimmi_deal_sign*', route => route.abort('internetdisconnected'));
      check('без связи — слово сделки вместо рисунка', await until(b.page, () => document.querySelector('.g-tag-sign').hidden && /Нет связи/.test(document.querySelector('.g-tag [data-tag=text]').textContent) && document.querySelector('.g-tag-word b')?.textContent.length > 2, null, 70000));
      await b.page.unroute('**/rpc/gimmi_deal_sign*');
      check('связь вернулась — знак снова есть', await until(b.page, () => !document.querySelector('.g-tag-sign').hidden, null, 15000));
      await b.page.tap('[data-action=tag-off]');
      check('«Я не на месте» — знак закрыт и пропал у второй стороны', await until(b.page, () => !document.querySelector('.g-tag').open) && await until(v.page, () => document.querySelector('.g-tag-sign').hidden, null, 40000));
      const noise = [...clean(b), ...clean(v)].filter(t => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(t));
      check('ошибок страницы нет', !noise.length, noise);
      await b.ctx.close(); await v.ctx.close();

      const F = deal(B, V, 'Лампа', 600), far = await enter(browser, B);
      calm();
      await far.page.evaluate(id => openDealFlow(id), F.d);
      await far.page.waitForSelector('[data-deal-date=set]');
      check('до встречи больше двух часов — кнопки нет, файл не загружен', await far.page.evaluate(() => !document.querySelector('[data-deal-tag]') && !window.gimmiTag));
      await far.ctx.close();
    }
  } catch (e) { check('сценарий без исключений', false, String(e.stack || e)); }
  finally { await browser.close(); server.close?.(); }
  console.log(`gestures: ${passed} прошло, ${failed} не прошло`);
  process.exit(failed ? 1 : 0);
})();
