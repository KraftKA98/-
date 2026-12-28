// 164.3.111 — загрузка желаний: знак ГИММИ вместо серых полос, без «0 желаний», «Повторить» через 6 секунд и честная причина сбоя.
// База «зависает», отвечает поздно, отвечает ошибкой или недоступна; всё на стенде, записи синтетические.
//   PORT=<порт> STAND_DB=<стенд> node supabase/tests/load_v164_browser.cjs
const playwright = require('playwright'), fs = require('fs');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8761), ORIGIN = `http://localhost:${PORT}/`, q = S.q, SHOTS = process.env.SHOTS || '';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('FAIL  ' + name + ' — ' + String(JSON.stringify(extra)).slice(0, 700)); } };
const until = (p, fn, arg, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const state = p => p.evaluate(() => {
  const host = document.getElementById(mode === 'catalog' ? 'catalogRequests' : 'homeRequests'), panel = host.querySelector('[data-load-failure-v601]');
  const mark = [...host.querySelectorAll('.g-load,.loader')].find(x => x.offsetParent), css = mark && getComputedStyle(mark, '::before'), box = mark?.getBoundingClientRect();
  return {
    text: host.innerText.replace(/\s+/g, ' ').trim(), said: panel?.querySelector('p')?.textContent || '', again: panel?.querySelector('.btn')?.textContent || '',
    mark: !!mark, move: css?.animationName || '', size: css ? [css.width, css.height] : [], left: css?.backgroundColor, dot: mark && getComputedStyle(mark).backgroundImage.includes('radial-gradient'), wide: box?.width,
    cards: host.querySelectorAll('.wish-card').length, sum: document.getElementById('catalogFilterSummary')?.textContent || '', home: document.getElementById('homeFeedCountV231')?.textContent || '',
    apart: (() => { const [a, b] = panel ? [...panel.querySelectorAll('button')].map(x => x.getBoundingClientRect()) : []; return !b || b.top >= a.bottom || b.left - a.right >= 8; })(),
    bar: document.getElementById('connectionV57')?.hidden === false ? document.getElementById('connectionV57').innerText.replace(/\s+/g, ' ') : '',
    over: document.documentElement.scrollWidth > innerWidth
  };
});
async function run(engine) {
  console.log('\n=== ' + engine + ' ===');
  const server = await S.serve(PORT), browser = await playwright[engine].launch(), own = engine === 'chromium' ? {} : { permissions: [] };
  const buyer = S.addUser('load' + engine);
  S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(buyer.id)}, 'Лампа настольная', 'Тёплый свет', 'Дом и ремонт', 'Казань', 3000)`);
  const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, WIDE = { viewport: { width: 1280, height: 860 } };
  /* mode: hang — ответа нет; fail — 503; cut — связь рвётся; ok — обычный ответ. Держим только то, из чего рисуется лента. */
  const open = async (how, context, who = null, extra = {}, dark = false) => {
    const st = await S.openBrowser(browser, { origin: ORIGIN, startAs: who, desktop: !context.isMobile, context: { ...context, ...own, ...extra } }), net = { how, held: [] };
    if (dark) await st.ctx.addInitScript(() => localStorage.setItem('gimi-theme-v78', 'dark'));
    await st.ctx.route(/\/rest\/v1\/(requests\?|rpc\/gimmi_home_bootstrap_v156)/, route => {
      if (route.request().method() === 'OPTIONS' || net.how === 'ok') return route.fallback();
      if (net.how === 'cut') return route.abort('failed');
      if (net.how === 'fail') return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"upstream"}' });
      net.held.push(route);
    });
    const p = await st.open('?go=catalog');
    await p.waitForFunction(() => typeof loadTimingV601 !== 'undefined' && typeof mode !== 'undefined' && mode === 'catalog' && !!document.querySelector('#catalogRequests > *'), null, { timeout: 20000 });
    return { st, p, net };
  };
  const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: `${SHOTS}/${engine}-${name}.png` }); } };
  const part = async (name, fn) => { try { await fn(); } catch (e) { check(name + ': сценарий дошёл до конца', false, e.message.split('\n')[0]); } };
  try {
    await Promise.all([
      part('зависла', async () => {
        const { st, p, net } = await open('hang', PHONE);
        const s = await state(p);
        check('идёт загрузка: знак ГИММИ виден и движется', s.mark && s.move === 'g-rise' && s.size.join() === '44px,44px' && s.dot, s);
        check('идёт загрузка: «Загружаем…», а не «0 желаний»', /Загружаем…$/.test(s.sum) && !/\b0 жел/.test(s.sum), s.sum);
        await shot(p, 'телефон-загрузка');
        const slow = await until(p, () => !!document.querySelector('#catalogRequests [data-load-failure-v601] .btn'), null, 9000), w = await state(p);
        check('6 секунд без ответа: «Загружаем дольше обычного» и «Повторить», знак движется дальше', slow && /дольше обычного/.test(w.said) && w.again === 'Повторить' && w.move === 'g-rise' && w.apart && !w.over, w);
        await shot(p, 'телефон-долго');
        await p.evaluate(() => { window.sameV164 = true; renderCatalog(); });
        check('перерисовка каталога не убирает кнопку', (await state(p)).again === 'Повторить');
        net.how = 'ok';
        await p.locator('#catalogRequests [data-load-failure-v601] .btn').click();
        const came = await until(p, () => document.querySelectorAll('#catalogRequests .wish-card').length > 0, null, 6000), d = await state(p);
        check('«Повторить» бросает зависший запрос: желания пришли без перезагрузки страницы', came && !d.said && await p.evaluate(() => window.sameV164 === true), d);
        check('счётчик после загрузки — настоящее число', /· \d+ желани/.test(d.sum) && !/· 0 /.test(d.sum), d.sum);
        for (const r of net.held) await r.abort('failed').catch(() => { /* ignore: запрос уже отменён страницей */ });
        await S.settle(p, 1500, 400);
        const l = await state(p);
        check('поздний ответ старого запроса ничего не портит', l.cards > 0 && !l.said, l);
        check('зависла: ошибок страницы нет', !st.pageErrors.filter(x => !/Failed to fetch|Load failed|access control|NetworkError/i.test(x)).length, st.pageErrors);
        await st.ctx.close();
      }),
      part('поздно', async () => {
        const { st, p, net } = await open('hang', WIDE, buyer, {}, true);
        await until(p, () => !!document.querySelector('#catalogRequests .g-load')?.offsetParent, null, 4000); // сначала — каркас каталога (аудит 116, п. 733)
        const s = await state(p);
        check('вошедший, компьютер, тёмная тема: знак светлый и движется', s.mark && s.move === 'g-rise' && s.left !== 'rgb(47, 74, 58)', s);
        await shot(p, 'компьютер-тёмная');
        await until(p, () => !!document.querySelector('#catalogRequests [data-load-failure-v601]'), null, 9000);
        net.how = 'ok'; for (const r of net.held.splice(0)) await r.fallback().catch(() => { /* ignore: запрос уже отменён страницей */ });
        const came = await until(p, () => document.querySelectorAll('#catalogRequests .wish-card').length > 0 && !document.querySelector('[data-load-failure-v601]'), null, 12000), d = await state(p);
        check('ответ пришёл позже: желания появились сами, сообщение ушло', came && d.cards > 0 && !d.said, d);
        await p.evaluate(() => { const lazy = gimmiCore.lazy; gimmiCore.lazy = (f, ...a) => f === 'settings-v164.js' ? new Promise(() => {}) : lazy(f, ...a); openProfileSettingsV36(); });
        const win = await p.evaluate(() => { const x = document.querySelector('#modal .loader'); return x && { text: x.textContent, move: getComputedStyle(x, '::before').animationName }; });
        check('окна тоже ждут со знаком: «Загружаем настройки…»', win?.move === 'g-rise' && win.text === 'Загружаем настройки…', win);
        await p.evaluate(() => modal({ title: 'Настройки', body: '<p class="loader is-tall" role="status">Загружаем настройки…</p>' }));
        await S.settle(p, 700, 300); await shot(p, 'компьютер-окно');
        await st.ctx.close();
      }),
      part('причина', async () => {
        for (const [how, re, not] of [['cut', /ответ не пришёл.*связи/, /нашей стороне/], ['hang', /ответ не пришёл.*связи/, /нашей стороне/], ['fail', /Это на нашей стороне/, /VPN/]]) {
          const { st, p } = await open('hang', PHONE);
          await st.ctx.unroute(/\/rest\/v1\/(requests\?|rpc\/gimmi_home_bootstrap_v156)/);
          await st.ctx.route(/\/rest\/v1\/requests\?/, route => how === 'cut' ? route.abort('failed') : how === 'fail' ? route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"message":"upstream"}' }) : undefined);
          await p.evaluate(ms => { Object.assign(loadTimingV601, { refresh: ms, retry: 100 }); refreshFlightV601.active = false; refreshFlightV601 = null; homeBootV156.skip(); void refreshAll(); }, how === 'fail' ? 12000 : 2500);
          const said = await until(p, () => /нашей стороне|ответ не пришёл/.test(document.querySelector('#catalogRequests [data-load-failure-v601] p')?.textContent || ''), null, 30000), s = await state(p);
          check({ cut: 'связь рвётся', hang: 'ответа нет', fail: 'сервер отвечает 503' }[how] + ': причина названа верно', said && re.test(s.said) && !not.test(s.said), s);
          check('  после сбоя — «Не загружено», знак больше не движется', /Не загружено$/.test(s.sum) && !s.mark && s.apart && !/последние загруженные/.test(s.bar), s);
          if (how === 'cut') await shot(p, 'телефон-сбой');
          await st.ctx.close();
        }
      }),
      part('без движения', async () => {
        const { st, p } = await open('hang', PHONE, null, { reducedMotion: 'reduce' });
        const s = await state(p);
        check('«Уменьшение движения» в телефоне: знак на месте и неподвижен', s.mark && s.move === 'none', s);
        await st.ctx.close();
      })
    ]);
  } finally { await browser.close(); server.close(); }
}
(async () => {
  const engines = ['chromium', 'webkit'].filter(x => process.env.REQUIRE_ALL_BROWSERS === '1' || fs.existsSync(playwright[x].executablePath()));
  for (const engine of engines) await run(engine);
  console.log(`\nload_v164: пройдено ${pass}, не пройдено ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ОШИБКА', e.stack || e); process.exit(1); });
