// 164.3.107 (вёрстка, пп. 617–637): мелкие огрехи экранов, которые легко вернуть незаметно.
// Число у «Моих дел» в шапке, строки тарифа подряд, отступы «Моего спроса», знак и тёмная тема экрана без сети,
// настоящая версия в обращении, метка главной над карточками, имя и кнопка в подписках, область нажатия 44 px.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8742), ORIGIN = `http://localhost:${PORT}/`, q = S.q;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(extra)); } };
(async () => {
  const server = await S.serve(PORT), browser = await chromium.launch();
  S.admin(`update gimmi_v156_private.flags set enabled=true,needs_edition=false where key='platform_paid_sale'`);
  const buyer = S.addUser('lay107b'), seller = S.addUser('lay107s');
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Велосипед городской', 'Нужен в хорошем состоянии', 'Электроника', 'Екатеринбург', 30000) returning id`).trim();
  S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 25000, 'Новый, гарантия год, самовывоз')`);
  const open = async (who, w, h, extra = {}) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, context: { viewport: { width: w, height: h }, ...extra } });
    const p = await st.open(); await p.waitForFunction(() => typeof navigate === 'function' && typeof user !== 'undefined', null, { timeout: 30000 }); await S.settle(p, 8000, 700);
    return { st, p };
  };
  const phone = { isMobile: true, hasTouch: true };
  try {
    /* ---------- компьютер ---------- */
    let { st, p } = await open(buyer, 1280, 900);
    const badge = await p.evaluate(() => {
      const b = document.getElementById('tasksNavV164'), n = b.closest('.nav');
      b.hidden = false; b.textContent = '37';
      const x = b.getBoundingClientRect(), y = n.getBoundingClientRect();
      return { b: [x.left, x.right], n: [y.left, y.right], cut: n.scrollWidth > n.clientWidth + 1 };
    });
    check('п. 617: «37» у «Моих дел» в шапке целиком внутри кнопки', badge.b[1] <= badge.n[1] && badge.b[0] >= badge.n[0] && !badge.cut, badge);
    await p.waitForFunction(() => paidSaleV164(), null, {timeout:15000});
    await p.evaluate(() => openProPlansV19()); await p.waitForSelector('.tariffs-list-v164', { timeout: 15000 }); await S.settle(p, 6000, 500);
    const gaps = await p.evaluate(() => [...document.querySelectorAll('.tariffs-list-v164')].map(ul => Math.max(0, ...[...ul.children].slice(1).map((li, i) => Math.round(li.getBoundingClientRect().top - ul.children[i].getBoundingClientRect().bottom)))));
    check('п. 618: строки каждого тарифа идут подряд', gaps.length >= 2 && gaps.every(g => g <= 12), gaps);
    check('компьютер: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    await st.ctx.close();

    /* ---------- телефон ---------- */
    ({ st, p } = await open(buyer, 390, 844, phone));
    const stage = await p.evaluate(() => {
      const r = s => document.querySelector(s)?.getBoundingClientRect(), tag = r('.demo-tag-v64'), one = document.querySelector('.fc-o1-v64 small').getBoundingClientRect(), orb = r('.orb1-v64');
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return { tag: hit(tag, one), orb: [...document.querySelectorAll('.fc-v64 :is(small,b,span)')].some(e => e.offsetParent && hit(orb, e.getBoundingClientRect())) };
    });
    check('п. 622: метка и шар на главной не закрывают текст карточек', !stage.tag && !stage.orb, stage);
    await p.evaluate(() => navigate('demand')); await p.waitForSelector('#demand :is(.dm-lead-v151, .dm-welcome-v151)', { timeout: 15000 });
    const edge = await p.evaluate(() => { const r = document.querySelector('#demand :is(.dm-lead-v151, .dm-welcome-v151)').getBoundingClientRect(); return [r.left, innerWidth - r.right]; });
    check('п. 619: у «Моего спроса» обычные отступы от краёв', edge.every(x => x >= 14), edge);
    const version = await p.evaluate(() => document.querySelector('meta[name="gimmi-version"]').content);
    await p.evaluate(() => openConnectionCheckV62()); await p.waitForSelector('#modal .mini-link', { timeout: 15000 });
    const report = await p.evaluate(() => {
      const button = [...document.querySelectorAll('#modal button')].find(b => b.textContent === 'Написать в поддержку'); if (!button) return null;
      button.click(); return document.querySelector('#modal form')?.elements.body?.value || '';
    });
    check('п. 621: в обращение уходит версия выпуска', !!report && report.includes('Версия: ' + version + '\n'), { report, version });
    S.runAs(buyer, `select public.hochu_social_v27('settings_save', '{"enabled":true,"persona":"buyer","topics":[]}')`);
    S.runAs(seller, `select public.hochu_social_v27('settings_save', '{"enabled":true,"persona":"seller","topics":[]}')`);
    S.runAs(buyer, `select public.hochu_social_v27('follow_set', ${q(JSON.stringify({ user_id: seller.id, follow: true }))}::jsonb)`);
    await p.evaluate(() => gimmiCore.lazy('social-screens-v164.js', () => window.socialScreensV164).then(() => openSocialFollowing())); await p.waitForSelector('#modal .g-follow', { timeout: 15000 });
    const follow = await p.evaluate(() => { const row = document.querySelector('#modal .g-follow'), b = row.querySelector('b').getBoundingClientRect(), a = [...row.querySelectorAll('button')].pop().getBoundingClientRect(); return { gap: a.left - b.right, right: row.getBoundingClientRect().right - a.right }; });
    check('п. 625: имя слева, «Отписаться» справа, не слиплись', follow.gap >= 8 && follow.right < 30, follow);
    /* п. 637: палец на 14 px выше и ниже строки ссылки всё ещё попадает в неё */
    /* окно ещё выезжает — position:fixed внутри него считается от окна, а не от экрана: ждём конца движения */
    await p.waitForFunction(() => !document.getElementById('modal').getAnimations().length, null, { timeout: 5000 });
    const reach = await p.evaluate(() => {
      const a = document.createElement('button'); a.className = 'mini-link'; a.textContent = 'Проверка'; a.style.cssText = 'position:fixed;left:40px;top:300px;z-index:99999'; document.getElementById('modal').append(a);
      const r = a.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, out = [document.elementFromPoint(x, y - 20) === a, document.elementFromPoint(x, y + 20) === a, Math.round(r.height)]; a.remove(); return out;
    });
    check('п. 637: мелкая ссылка ловит палец в поле 44 px', reach[0] && reach[1] && reach[2] < 40, reach);
    check('телефон: ошибок страницы нет', !st.pageErrors.length, st.pageErrors);
    /* п. 620 */
    const dark = await st.ctx.newPage();
    await dark.addInitScript(() => localStorage.setItem('gimi-theme-v78', 'dark')); await dark.goto(ORIGIN + 'offline.html');
    const off = await dark.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, logo: !!document.querySelector('svg[aria-label="ГИММИ"]'), h1: document.querySelector('h1').textContent }));
    check('п. 620: экран без сети — со знаком и тёмный в тёмной теме', off.bg === 'rgb(15, 21, 18)' && off.logo && off.h1 === 'Пока нет интернета', off);
    await dark.evaluate(() => localStorage.setItem('gimi-theme-v78', 'light'));
    await st.ctx.close();
  } finally { S.admin(`update gimmi_v156_private.flags set enabled=false,needs_edition=true where key='platform_paid_sale'`); await browser.close(); server.close?.(); }
  console.log(`layout_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
