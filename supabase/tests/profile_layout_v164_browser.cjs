// 164.3.60 (аудит, п. 013): профиль на широком экране — боковое меню, как в «Моих делах»; на телефоне — прежняя колонка.
// 164.3.77 (аудит, п. 007): новичок не видит пустых блоков, они появляются вместе с содержимым.
const { chromium } = require('playwright');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8717), ORIGIN = `http://localhost:${PORT}/`;
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + extra); } };
(async () => {
  const server = await S.serve(PORT); const browser = await chromium.launch(); const u = S.addUser('layout13');
  try {
    for (const [w, h, wide] of [[1440, 900, true], [390, 844, false]]) {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: u, context: { viewport: { width: w, height: h } } });
      const page = await st.ctx.newPage(); await page.goto(ORIGIN, { waitUntil: 'load' });
      await page.waitForFunction(() => typeof navigate === 'function' && typeof user !== 'undefined' && user, null, { timeout: 30000 });
      await page.evaluate(() => navigate('profile'));
      await page.waitForFunction(() => document.querySelector('#profile .account-nav164'), null, { timeout: 15000 });
      const r = await page.evaluate(() => {
        const nav = document.getElementById('workNav'), inner = document.querySelector('#profile .account-nav164');
        const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
        const prof = document.getElementById('profile').getBoundingClientRect();
        return { nav: vis(nav), inner: vis(inner), current: nav.querySelector('[aria-current=page]')?.dataset.work, overlap: vis(nav) && nav.getBoundingClientRect().right > prof.left, scroll: document.documentElement.scrollWidth > innerWidth };
      });
      if (wide) {
        check('1440: боковое меню видно в профиле', r.nav);
        check('1440: дубль разделов в колонке скрыт', !r.inner);
        check('1440: «Профиль» отмечен в меню', r.current === 'profile', r.current);
        check('1440: меню не наезжает на колонку', !r.overlap);
        await page.evaluate(() => navigate('activity')); await page.waitForFunction(() => mode === 'activity');
        check('1440: в «Моих делах» отмечен один пункт, и это не «Профиль» (п. 763)', await page.evaluate(() => { const c = [...document.querySelectorAll('#workNav [aria-current=page]')]; return c.length === 1 && !/Профиль/.test(c[0].textContent); }));
      } else {
        check('390: бокового меню нет', !r.nav);
        check('390: разделы видны в колонке профиля', r.inner);
      }
      check(`${w}: нет прокрутки вбок`, !r.scroll);
      check(`${w}: нет ошибок страницы`, !st.pageErrors.length, st.pageErrors.join('; '));
      await st.ctx.close();
    }
    const TERMS = 'Новый, гарантия год, самовывоз из магазина', q = S.q;
    const blocks = async (who, act) => {
      const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who }), page = await st.open('');
      await page.waitForFunction(() => !!user && requestsReadyV138, null, { timeout: 30000 });
      await page.evaluate(() => navigate('profile'));
      await page.waitForFunction(() => document.querySelector('#profile .buyer-quota-v58 .btn'), null, { timeout: 15000 });
      if (act) await act(page);
      const out = await page.evaluate(() => ({
        awards: document.querySelectorAll('#profile [data-section153=awards]').length, reminder: document.querySelectorAll('#profile .reminder-preferences-v59').length,
        quota: document.querySelector('#profile .buyer-quota-v58').innerText.replace(/\s+/g, ' '), rating: document.querySelector('#profile .profile-reviews-link-v46').innerText.replace(/\s+/g, ' ')
      }));
      out.errors = st.pageErrors; await st.ctx.close(); return out;
    };
    const fresh = await blocks(u, page => S.settle(page, 1500));
    check('новичок: достижений и напоминания о сделке нет', fresh.awards === 0 && fresh.reminder === 0, JSON.stringify(fresh));
    check('новичок: лимит одной строкой, без нулей', /публикаций в месяц — бесплатно/.test(fresh.quota) && !/Использовано|Совместные покупки/.test(fresh.quota), fresh.quota);
    check('новичок: «Пока нет отзывов» вместо «— · 0»', /Пока нет отзывов/.test(fresh.rating) && !/—|0/.test(fresh.rating), fresh.rating);
    const wish = S.runAs(u, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(u.id)}, 'Кофемашина для дома', 'Нужна новая, с гарантией', 'Электроника', 'Екатеринбург', 70000) returning id`).trim();
    const begun = await blocks(u, async page => {
      await page.waitForSelector('#profile [data-section153=awards]');
      for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:844});
        const rows = await page.evaluate(() => {
          const info = el => {const s=el.querySelector('summary'),r=el.getBoundingClientRect(),h=s.getBoundingClientRect(),css=getComputedStyle(el);return {h:r.height,touch:h.height,cut:s.scrollWidth>s.clientWidth+1,bg:css.backgroundColor,radius:css.borderRadius};};
          const panels = [...document.querySelectorAll('#profileContent > .panel153[data-section153]')].map(info);
          const btn = document.querySelector('#profileContent .actions153 > .btn.ghost'), rect=btn?.getBoundingClientRect();
          return {panels,ref:rect?.height?{h:rect.height,bg:getComputedStyle(btn).backgroundColor,radius:getComputedStyle(btn).borderRadius}:null,wide:document.documentElement.scrollWidth>innerWidth};
        });
        check(`${width}: три раздела — компактные ровные строки, без обрезки`, rows.panels.length===3&&rows.panels.every(x=>x.h>=44&&x.h<=54&&x.touch>=44&&!x.cut&&(!rows.ref||Math.abs(x.h-rows.ref.h)<=6&&x.bg===rows.ref.bg&&x.radius===rows.ref.radius))&&!rows.wide, JSON.stringify(rows));
      }
      await page.locator('#profile [data-section153=awards] > summary').click();
      await page.waitForSelector('#profile [data-section153=awards][open] .achievement153');
      await page.locator('#profile [data-section153=awards] > summary').click();
      check('достижения раскрываются и снова сворачиваются', !await page.locator('#profile [data-section153=awards]').evaluate(el=>el.open));
    });
    check('после первого желания достижения появились, напоминания ещё нет', begun.awards === 1 && begun.reminder === 0, JSON.stringify(begun));
    check('после первого желания виден расход лимита', /Использовано 1 из/.test(begun.quota), begun.quota);
    const seller = S.addUser('layout13s');
    const offer = S.runAs(seller, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(seller.id)}, 65000, ${q(TERMS)}) returning id`).trim();
    S.rpc(u, 'stand_select_offer', { p_offer_id: offer, p_expected_price: 65000, p_expected_description: TERMS });
    const deal = await blocks(u), sold = await blocks(seller);
    check('после выбора продавца напоминание видят обе стороны', deal.reminder === 1 && sold.reminder === 1 && sold.awards === 1, JSON.stringify([deal, sold]));
    const member = S.addUser('layout13m');
    const group = S.rpc(seller, 'hochu_crowd_v43', { p_action: 'create', p_data: { token: S.admin('select gen_random_uuid()'), title: 'Кофе в зёрнах для всех', category: 'Электроника', city: 'Екатеринбург', description: 'Кофе в зёрнах, 1 кг', target: 6, days: 14, wanted_price: null, image_paths: [] } });
    S.rpc(member, 'hochu_crowd_membership_v200', { p_campaign_id: group?.id || group, p_join: true });
    const joined = await blocks(member, page => page.waitForSelector('#profile [data-section153=awards]', { state: 'attached', timeout: 10000 }).catch(() => {}));
    check('участник только совместной покупки достижения видит', joined.awards === 1 && joined.reminder === 0, JSON.stringify(joined));
    check('ошибок страницы нет', [fresh, begun, deal, sold, joined].every(x => !x.errors.length), JSON.stringify([fresh, begun, deal, sold, joined].flatMap(x => x.errors)));
  } finally { await browser.close(); server.close?.(); }
  console.log(`profile_layout_v164: пройдено ${pass}, не пройдено ${fail}`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
