// ГИММИ 157.5 (CL2-PERF-01): лента видна до загрузки основного кода; нажатие на такую карточку открывает желание после загрузки.
// Запуск: STAND_DB=gimi_ci node supabase/tests/feed_early_v157_browser.cjs
const pw = require('playwright');
const fs = require('fs'), path = require('path');
const S = require('./stand.cjs');
const PORT = Number(process.env.PORT || 8731), ORIGIN = `http://localhost:${PORT}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))); };

async function run(kind, engine, title) {
  let browser;
  try { browser = await engine.launch(); } catch (e) {
    if (process.env.REQUIRE_ALL_BROWSERS === '1' || kind === 'chromium') check(`${kind}: запуск браузера`, false, e.message.split('\n')[0]);
    else console.log(`skip  ${kind}: не установлен в этой среде`);
    return;
  }
  try {
    const st = await S.openBrowser(browser, { origin: ORIGIN, context: kind === 'chromium' ? {} : { permissions: [] } });
    const page = await st.ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e && e.message)));
    let resume; const hold = new Promise(r => { resume = r; });
    await st.ctx.route('**/bundle-2-*.js', async route => { await hold; return route.continue(); });
    const ready = page.goto(ORIGIN);
    try {
      await page.waitForSelector('#homeRequests [data-early-wish-v157]', { timeout: 15000 });
      const early = await page.evaluate(() => ({ main: typeof window.showRequest, titles: [...document.querySelectorAll('#homeRequests [data-early-wish-v157] h3')].map(n => n.textContent) }));
      check(kind + ': карточки ленты видны до загрузки основного кода', early.main === 'undefined' && early.titles.includes(title), early);
      await page.locator('#homeRequests [data-early-wish-v157] h3', { hasText: title }).first().click();
    } finally { resume(); }
    await ready;
    await page.waitForSelector('#overlay.show', { timeout: 15000 });
    check(kind + ': нажатие до загрузки открыло желание после загрузки', (await page.locator('#modal').innerText()).includes(title));
    await page.evaluate(() => typeof closeModal === 'function' && closeModal());
    await page.waitForSelector('#homeRequests .wish-card[data-wish-id]', { timeout: 15000 });
    const after = await page.evaluate(() => ({ early: document.querySelectorAll('[data-early-wish-v157]').length, busy: document.getElementById('homeRequests').hasAttribute('aria-busy') }));
    check(kind + ': основной код перерисовал ленту', after.early === 0 && !after.busy, after);
    /* CL2-PERF-03: справочник городов не грузится на старте и подгружается при вводе города. */
    const atStart = await page.evaluate(() => [...document.scripts].filter(x => /bundle-/.test(x.src)).length > 0 && ![...document.scripts].some(x => /bundle-/.test(x.src) && /cities-data/.test(x.src)));
    await page.evaluate(() => { const i = document.createElement('input'); i.className = 'field'; i.dataset.directory = 'city'; i.id = 'cityEarlyV157'; document.querySelector('#home').prepend(i); attachDirectory(i); });
    await page.focus('#cityEarlyV157'); await page.keyboard.type('екатер');
    await page.waitForSelector('.directory-option', { timeout: 10000 });
    const option = await page.locator('.directory-option').first().innerText();
    check(kind + ': справочник городов — по требованию', atStart && option.includes('Екатеринбург'), { atStart, option });
    check(kind + ': без ошибок страницы', errors.length === 0, errors);
  } finally { await browser.close(); }
}

(async () => {
  const bundles = fs.readdirSync(S.ROOT).filter(f => /^bundle-\d+-[0-9a-f]{10}\.js$/.test(f));
  check('справочник городов не входит в стартовые файлы', bundles.length > 0 && !bundles.some(f => fs.readFileSync(path.join(S.ROOT, f), 'utf8').includes('russianCities=[')), bundles);
  const server = await S.serve(PORT);
  try {
    const who = S.addUser('early157');
    const title = 'Велосипед для города 157';
    S.runAs(who, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(who.id)}, ${S.q(title)}, 'Нужен лёгкий', 'Спорт и отдых', 'Екатеринбург', 25000) returning id`);
    for (const [kind, engine] of [['chromium', pw.chromium], ['webkit', pw.webkit], ['firefox', pw.firefox]]) {
      try { await run(kind, engine, title); } catch (e) { check(`${kind}: сценарий без исключений`, false, e.stack || e.message); }
    }
  } finally { server.close(); }
  console.log(`feed_early_v157: пройдено ${passed}, не пройдено ${failed}`);
  if (failed) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
