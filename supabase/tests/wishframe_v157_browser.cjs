// ГИММИ 157 — «Рамка желания» на главной: закрыт при входе (гость и вошедший), открывается кнопкой, автопоказ 1,3× проходит
// все шесть шагов и начинает новый круг, пауза останавливает показ, закрытие останавливает кадры, повторное открытие — с первого шага.
// 164.3.69 (аудит, п. 036): на компьютере сцена стоит на первом экране и идёт сама — один круг, потом последний кадр; на телефоне под полем
// три шага, без отдельной кнопки примера.
// Прокрутка блок не раскрывает. Без анимаций — статичные шаги. На телефоне нет горизонтальной прокрутки и перекрытия нижним меню.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8791 node supabase/tests/wishframe_v157_browser.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const stand = require('./stand.cjs');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const state = page => page.evaluate(() => ({ ...window.wishFrameV157.state(), expanded: document.getElementById('wishFrameBtnV157').getAttribute('aria-expanded'), hidden: document.getElementById('wishFramePanelV157').hidden, loop: +document.getElementById('wishFrameV157').dataset.loopV157 || 0, scrollY, sw: document.documentElement.scrollWidth, vw: innerWidth }));

async function closedAtStart(page, T, desktop) {
  const s = await state(page);
  assert.equal(s.open, false, T + ': блок открыт при входе');
  assert.equal(s.expanded, 'false'); assert.equal(s.hidden, true); if (!desktop) assert.equal(s.raf, false);
  assert.equal(await page.locator('#storyV64').count(), 0, T + ': старый блок «Путь желания» остался');
  assert(await page.locator('#wishFrameBtnV157').isVisible(), T + ': кнопки «Как работает ГИММИ?» не видно');
  assert.equal((await page.locator('#wishFrameBtnV157').innerText()).trim(), 'Как работает ГИММИ?');
  /* Кнопка — между описанием и полем «Хочу», во всю ширину поля; под закрытой кнопкой сразу поле, пустого места нет. */
  const gap = await page.evaluate(() => { const b = document.getElementById('wishFrameBtnV157').getBoundingClientRect(), f = document.getElementById('wishBarV64').getBoundingClientRect(), lead = document.querySelector('#heroV64 .lead-v64').getBoundingClientRect(), hero = document.getElementById('heroV64').getBoundingClientRect(), left = document.getElementById('wishFrameV157').closest('#heroV64 > *').getBoundingClientRect(); return { above: b.top - lead.bottom, below: f.top - b.bottom, widthDiff: Math.abs(b.width - f.width), heroTail: hero.bottom - Math.max(left.bottom, ...['.stage-v64', '.wf-hero-v164'].map(sel => document.querySelector('#heroV64 ' + sel).getBoundingClientRect().bottom)) }; });
  assert(gap.above >= 8 && gap.above <= 28 && gap.below >= 8 && gap.below <= 28, T + ': кнопка не между описанием и полем ' + JSON.stringify(gap));
  assert(gap.widthDiff <= 2, T + ': кнопка не во всю ширину поля ' + JSON.stringify(gap));
  assert(gap.heroTail < 60, T + ': под первым экраном пустое место ' + JSON.stringify(gap));
  /* Прокрутка не раскрывает блок. */
  for (const y of [300, 900, 1600, 0]) { await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(150); }
  assert.equal((await state(page)).open, false, T + ': прокрутка раскрыла блок');
}

async function scenario(browser, origin, desktop, who) {
  const T = (desktop ? 'компьютер' : 'телефон') + (who ? ', вошедший' : ', гость');
  const st = await stand.openBrowser(browser, { origin, desktop, startAs: who });
  const page = await st.open();
  await stand.settle(page, 500);
  await closedAtStart(page, T, desktop);
  console.log('ok  ' + T + ': закрыт при входе, прокрутка не раскрывает');
  if (who) { assert.deepEqual(st.pageErrors, []); await st.ctx.close(); return; }

  await page.locator('#wishFrameBtnV157').scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, Math.max(0, document.getElementById('wishFrameBtnV157').getBoundingClientRect().top - innerHeight * .55)));
  await stand.settle(page, 1500, 100);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${desktop ? 'desktop' : 'phone'}-closed.png` });
  const y0 = await page.evaluate(() => scrollY);
  /* Журнал шагов и кругов с момента нажатия (в странице, чтобы не зависеть от скорости опроса). */
  await page.evaluate(() => { const h = document.getElementById('wishFrameV157'); window.__wfLog = []; window.__wfT0 = performance.now(); new MutationObserver(() => { const l = window.__wfLog, v = [+h.dataset.stepV157 || 0, +h.dataset.loopV157 || 0]; const p = l[l.length - 1]; if (!p || p[0] !== v[0] || p[1] !== v[1]) l.push([...v, performance.now() - window.__wfT0]); }).observe(h, { attributes: true, attributeFilter: ['data-step-v157', 'data-loop-v157'] }); });
  await page.locator('#wishFrameBtnV157').click();
  await stand.settle(page, 900);
  let s = await state(page);
  assert.equal(s.open, true); assert.equal(s.expanded, 'true'); assert.equal(s.hidden, false); assert.equal(s.playing, true); assert.equal(s.still, false);
  assert(s.scrollY >= y0 - 1, T + ': страница прыгнула вверх ' + y0 + ' → ' + s.scrollY);
  assert(s.sw <= s.vw, T + ': горизонтальная прокрутка ' + s.sw + ' > ' + s.vw);
  assert.equal(await page.locator('#wishFramePanelV157 .wf-demo-v157').innerText(), 'Демонстрация · Пример');
  const text = await page.locator('#wishFramePanelV157').innerText();
  assert(!/идеальн|гарантированн|точно ответ/i.test(text), T + ': обещание или «идеально» в тексте');
  /* Нижнее меню (вместе с выступающей кнопкой «Хочу») не перекрывает сцену, подпись шага и кнопку паузы. */
  await stand.settle(page, 700);
  const covered = await page.evaluate(root => ['.wf-pause-v157', '.wf-ct-v157', '.wf-stage-v157'].filter(sel => { const el = document.querySelector(root + sel), r = el.getBoundingClientRect(); return [[.5, .5], [.1, .9], [.9, .9]].some(([fx, fy]) => { const y = r.top + r.height * fy; if (y > innerHeight) return true; const hit = document.elementFromPoint(r.left + r.width * fx, y); return !hit || !(el === hit || el.contains(hit) || hit.closest('#wishFramePanelV157')); }); }), desktop ? '#wishFrameHeroV164 ' : '#wishFramePanelV157 ');
  assert.deepEqual(covered, [], T + ': перекрыто нижним меню или за краем экрана: ' + covered);
  /* CL2-FIX-05: на телефоне — нижний лист: крестик и поле «Хочу» в пределах окна, страница не прокручивалась. */
  if (!desktop) {
    const sh = await page.evaluate(() => { const c = document.querySelector('.wf-sheet-v157 .wf-close-v157')?.getBoundingClientRect(), w = document.getElementById('wishBarV64').getBoundingClientRect(), hit = c && document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
      return { close: !!c && c.top >= 0 && c.bottom <= innerHeight && c.width >= 44 && c.height >= 44, closeHit: !!hit?.closest('.wf-close-v157'), bar: w.top >= 0 && w.bottom <= innerHeight, shade: !document.querySelector('.wf-shade-v157').hidden, focus: !!document.activeElement?.closest('.wf-close-v157') }; });
    assert(sh.close && sh.closeHit && sh.bar && sh.shade && sh.focus, T + ': нижний лист ' + JSON.stringify(sh));
    assert(s.scrollY <= y0 + 1, T + ': страница прокрутилась при открытии листа ' + y0 + ' → ' + s.scrollY);
    console.log('ok  ' + T + ': нижний лист — крестик 44 px на виду, поле «Хочу» в пределах окна, фокус на крестике');
  }
  console.log('ok  ' + T + ': открылся на месте, без скачка, без горизонтальной прокрутки, меню не перекрывает');

  /* Полный круг на 1,3×: шаги 1→6 по порядку, затем новый круг. */
  const t0 = Date.now(); let shot = 0, log = [];
  while (Date.now() - t0 < 16000) {
    s = await state(page);
    if (SHOTS && s.step > shot && s.loop === 0) { shot = s.step; await page.screenshot({ path: `${SHOTS}/${desktop ? 'desktop' : 'phone'}-step${s.step}.png` }); }
    log = await page.evaluate(() => window.__wfLog);
    if (log.some(e => e[1] >= 1 && e[0] >= 2)) break;
    await page.waitForTimeout(100);
  }
  /* На компьютере показ шёл и до нажатия: считаем с последнего начала первого круга. */
  log = log.slice(log.map(e => e[0] === 1 && e[1] === 0).lastIndexOf(true));
  const first = log.filter(e => e[1] === 0).map(e => e[0]).filter((v, i, a) => a.indexOf(v) === i);
  assert.deepEqual(first, [1, 2, 3, 4, 5, 6], T + ': шаги первого круга ' + JSON.stringify(log));
  const restart = log.find(e => e[1] === 1);
  assert(restart && restart[0] === 1, T + ': новый круг начался не с первого шага ' + JSON.stringify(log));
  assert(log.some(e => e[1] === 1 && e[0] === 2), T + ': второй круг не идёт дальше');
  const cycle = restart[2] / 1000;               /* 11 с × 1,2 / 1,3 ≈ 10,2 с */
  assert(cycle > 9.2 && cycle < 11.5, T + ': длительность круга ' + cycle + ' с не соответствует 1,3×');
  const six = log.find(e => e[1] === 0 && e[0] === 6)[2] / 1000;   /* шестой шаг начинается на 0,8 × 11 / 1,3 ≈ 6,8 с */
  assert(six > 6.2 && six < 7.6, T + ': шестой шаг на ' + six + ' с — скорость не 1,3×');
  console.log('ok  ' + T + ': полный круг 1→6 за ' + cycle.toFixed(1) + ' с, начался следующий');

  /* Пауза и продолжение. */
  await stand.settle(page, 1500, 500);
  await page.locator('.wf-pause-v157').click();
  const p1 = await state(page);
  assert.equal(p1.playing, false); assert.equal(p1.raf, false);
  assert.equal((await page.locator('.wf-pause-v157').innerText()).trim(), 'Продолжить');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${desktop ? 'desktop' : 'phone'}-paused.png` });
  await stand.settle(page, 1200, 500);
  const p2 = await state(page);
  assert.equal(p2.T, p1.T, T + ': на паузе показ продолжается');
  await page.locator('.wf-pause-v157').click();
  await stand.settle(page, 600);
  const p3 = await state(page);
  assert(p3.playing && p3.T > p1.T, T + ': «Продолжить» не возобновил показ');
  assert.equal((await page.locator('.wf-pause-v157').innerText()).trim(), 'Пауза');
  console.log('ok  ' + T + ': пауза держит шаг, «Продолжить» возобновляет');

  /* Закрытие останавливает кадры; повторное открытие — с первого шага. */
  await page.evaluate(() => { window.__rafV157 = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = cb => { if (String(cb).includes('SPEED')) window.__rafV157++; return raf(cb); }; });
  await page.locator(desktop ? '#wishFrameBtnV157' : '.wf-close-v157').click();
  await stand.settle(page, 1500, 100);
  s = await state(page);
  assert.equal(s.open, false); assert.equal(s.expanded, 'false'); assert.equal(s.hidden, true);
  /* На компьютере сцена остаётся на первом экране: доигрывает круг и замирает на последнем кадре. */
  if (desktop) await page.waitForFunction(() => window.wishFrameV157.state().rested, null, { timeout: 14000 });
  s = await state(page);
  assert.equal(s.raf, false); assert.equal(s.playing, false);
  const frames = await page.evaluate(() => window.__rafV157);
  await stand.settle(page, 800);
  assert.equal(await page.evaluate(() => window.__rafV157), frames, T + ': после закрытия кадры продолжаются');
  if (!desktop) assert.equal(await page.locator('#wishFramePanelV157 .wf-stage-v157 > *').count(), 0, T + ': сцена не очищена');
  await page.locator('#wishFrameBtnV157').click();
  await stand.settle(page, 1500, 100);
  s = await state(page);
  assert(s.open && s.playing && s.step === 1 && s.T < .1, T + ': повторное открытие не с первого шага ' + JSON.stringify(s));
  console.log('ok  ' + T + ': закрытие останавливает показ, повторное открытие с первого шага');

  /* Клавиатура: Enter и пробел, состояние для экранных читалок. */
  await page.locator('#wishFrameBtnV157').focus();
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).expanded, 'false');
  await page.keyboard.press('Space');
  assert.equal((await state(page)).expanded, 'true');
  assert.equal(await page.locator('#wishFrameBtnV157').getAttribute('aria-controls'), 'wishFramePanelV157');
  assert.equal(await page.locator('#wishFramePanelV157').getAttribute('aria-labelledby'), 'wishFrameTitleV157');
  await page.keyboard.press('Enter');
  console.log('ok  ' + T + ': кнопка работает с клавиатуры и передаёт aria-expanded');

  /* CL2-FIX-05: «Попробовать — написать желание» закрывает лист и ставит фокус в поле «Хочу». */
  if (!desktop) {
    await page.locator('#wishFrameBtnV157').click();
    await page.locator('.wf-sheet-v157 .wf-try-v157').click();
    await page.waitForFunction(() => document.activeElement?.id === 'wishInputV64', null, { timeout: 3000 }).catch(() => {});
    const tr = await page.evaluate(() => ({ open: document.getElementById('wishFrameV157').dataset.openV157, focus: document.activeElement?.id, shade: document.querySelector('.wf-shade-v157').hidden }));
    assert(tr.open === 'false' && tr.focus === 'wishInputV64' && tr.shade, T + ': «Попробовать» ' + JSON.stringify(tr));
    const how = await page.evaluate(() => { const h = document.querySelector('.how-block-v42'); return h ? getComputedStyle(h).display : 'нет'; });
    assert(how === 'none' || how === 'нет', T + ': старый блок «Как это работает» виден: ' + how);
    console.log('ok  ' + T + ': «Попробовать» закрывает лист и ставит фокус в поле «Хочу»; старого блока не видно');
  }
  /* Уход с главной закрывает блок. */
  await page.locator('#wishFrameBtnV157').click();
  await page.evaluate(() => navigate('catalog'));
  await stand.settle(page, 1500, 100);
  assert.equal((await state(page)).open, false, T + ': блок открыт на другой вкладке');
  assert.deepEqual(st.pageErrors, []);
  await st.ctx.close();
}

async function reduced(browser, origin, desktop) {
  const T = (desktop ? 'компьютер' : 'телефон') + ', без анимаций';
  const st = await stand.openBrowser(browser, { origin, desktop, context: { reducedMotion: 'reduce' } });
  const page = await st.open();
  await stand.settle(page, 1500, 100);
  assert.equal((await state(page)).open, false);
  await page.locator('#wishFrameBtnV157').click();
  await stand.settle(page, 500);
  const s = await state(page);
  assert(s.open && s.still && !s.playing && !s.raf, T + ': ' + JSON.stringify(s));
  assert.equal(await page.locator('#wishFramePanelV157 .wf-steps-v157 li:visible').count(), 6, T + ': статичных шагов не 6');
  assert.equal(await page.locator('.wf-pause-v157').isVisible(), false);
  assert(s.sw <= s.vw);
  if (SHOTS) { await page.locator('#wishFramePanelV157').screenshot({ path: `${SHOTS}/${desktop ? 'desktop' : 'phone'}-still.png` }); }
  assert.deepEqual(st.pageErrors, []);
  await st.ctx.close();
  console.log('ok  ' + T + ': статичные шаги вместо автопоказа');
}

/* 164.3.69 (п. 036): первый экран. */
async function firstScreen(browser, origin) {
  const T = 'первый экран';
  let st = await stand.openBrowser(browser, { origin, desktop: true }), page = await st.open();
  await page.waitForFunction(() => { const s = window.wishFrameV157.state(); return s.playing && s.raf && s.T > .02; }, null, { timeout: 15000 });
  const look = () => page.evaluate(() => { const v = id => { const e = document.querySelector(id); return !!e && e.checkVisibility(); }, r = document.querySelector('#wishFrameHeroV164').getBoundingClientRect(); return { hero: v('#wishFrameHeroV164 .wf-stage-v157'), collage: v('.stage-v64'), short: v('.wf-short-v164'), inside: r.top >= 0 && r.bottom <= innerHeight, stage: document.querySelectorAll('.wf-stage-v157').length }; });
  assert.deepEqual(await look(), { hero: true, collage: false, short: false, inside: true, stage: 1 }, T + ': компьютер');
  assert.equal((await state(page)).open, false);
  const collage = () => performance.getEntriesByType('resource').some(e => e.name.includes('stage-v95'));
  assert.equal(await page.evaluate(collage), false, T + ': на компьютере загружен код скрытого коллажа');
  /* За краем экрана кадры не считаются, при возвращении показ продолжается с того же места. */
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => !window.wishFrameV157.state().raf, null, { timeout: 5000 });
  const away = await state(page);
  assert(away.playing && !away.rested, T + ': за краем экрана ' + JSON.stringify(away));
  await page.evaluate(() => new Promise(done => setTimeout(done, 500)));
  assert.equal((await state(page)).T, away.T, T + ': за краем экрана показ идёт');
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForFunction(t => { const s = window.wishFrameV157.state(); return s.raf && s.T > t; }, away.T, { timeout: 5000 });
  /* Один круг — и последний кадр: сделка и три предложения, из которых выбирали. */
  await page.waitForFunction(() => window.wishFrameV157.state().rested, null, { timeout: 15000 });
  const end = () => page.evaluate(() => { const o = e => +getComputedStyle(e).opacity, h = document.querySelector('#wishFrameHeroV164'); return { deal: o(h.querySelector('.wf-fin-v157')), tags: [...h.querySelectorAll('.wf-tag-v157')].map(o), win: h.querySelectorAll('.wf-tag-v157.win').length, cap: h.querySelector('.wf-ct-v157').textContent, pause: h.querySelector('.wf-pause-v157').checkVisibility() ? h.querySelector('.wf-pause-v157').innerText.trim() : '' }; });
  const last = { deal: 1, tags: [.6, 1, .6], win: 1, cap: 'Желание → предложения → твой выбор' };
  assert.deepEqual(await end(), { ...last, pause: 'Повторить' }, T + ': последний кадр');
  const z = await state(page); assert(!z.raf && !z.playing && z.loop === 0, T + ': после круга ' + JSON.stringify(z));
  await page.locator('.wf-pause-v157').click();
  await page.waitForFunction(() => { const s = window.wishFrameV157.state(); return s.playing && !s.rested && s.T > 0 && s.T < .5; }, null, { timeout: 5000 });
  console.log('ok  ' + T + ': компьютер — показ без нажатий, стоит за краем экрана, один круг, «Повторить»');
  /* Окно сузили — сцена уходит в раскрываемый блок; расширили — возвращается. */
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForFunction(() => document.querySelector('#wishFramePanelV157 .wf-stage-v157'), null, { timeout: 5000 });
  assert.equal((await state(page)).raf, false, T + ': узкое окно, а кадры идут');
  assert.equal((await look()).short, true, T + ': 1000 px — нет шагов под полем');
  await page.locator('#wishFrameBtnV157').click();
  await page.waitForFunction(() => window.wishFrameV157.state().open && document.querySelector('#wishFramePanelV157 .wf-stage-v157').checkVisibility(), null, { timeout: 5000 });
  await page.locator('#wishFrameBtnV157').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  /* Раскрытие блока плавно прокручивает страницу к нему — возвращаемся к началу, иначе сцена за краем экрана. */
  await page.waitForFunction(() => { if (scrollY) scrollTo({ top: 0, behavior: 'instant' }); return document.querySelector('#wishFrameHeroV164 .wf-stage-v157 > svg') && window.wishFrameV157.state().raf; }, null, { timeout: 8000 });
  assert.deepEqual(st.pageErrors, []); await st.ctx.close();
  console.log('ok  ' + T + ': смена ширины окна переносит сцену туда и обратно');
  /* Без анимаций — сразу последний кадр, без кнопки паузы. */
  st = await stand.openBrowser(browser, { origin, desktop: true, context: { reducedMotion: 'reduce' } }); page = await st.open();
  await page.waitForFunction(() => document.querySelector('#wishFrameHeroV164 .wf-stage-v157 > svg'), null, { timeout: 15000 });
  assert.deepEqual(await end(), { ...last, pause: '' }, T + ': без анимаций');
  const q = await state(page); assert(q.still && !q.raf && !q.playing && !q.open, T + ': без анимаций ' + JSON.stringify(q));
  assert.deepEqual(st.pageErrors, []); await st.ctx.close();
  console.log('ok  ' + T + ': без анимаций — статичный последний кадр');
  /* Телефон: три шага одной строкой под полем; пример — в «Как работает ГИММИ?». */
  for (const width of [320, 390]) {
    st = await stand.openBrowser(browser, { origin, context: { viewport: { width, height: 740 } } }); page = await st.open();
    const m = await page.evaluate(() => { const box = document.querySelector('.wf-short-v164'), ol = box.querySelector('ol').getBoundingClientRect(), f = document.getElementById('wishBarV64').getBoundingClientRect(), a = document.querySelector('[data-action="wish-example"]'); return { steps: [...box.querySelectorAll('li')].map(e => e.textContent).join(' '), line: ol.height < 30, fits: ol.right <= f.right + 1, under: ol.top >= f.bottom, link: !!a, hero: document.getElementById('wishFrameHeroV164').checkVisibility(), sw: document.documentElement.scrollWidth <= innerWidth }; });
    assert.deepEqual(m, { steps: 'Желание Предложения Выбор', line: true, fits: true, under: true, link: false, hero: false, sw: true }, T + ': телефон ' + width);
    /* Живые карточки коллажа загружаются отдельно и показывают настоящее желание вместо примера. */
    await page.waitForFunction(() => document.querySelector('.stage-v64').dataset.liveV95 === '1' && !document.querySelector('.stage-v64').hasAttribute('aria-hidden'), null, { timeout: 15000 });
    await page.locator('#wishFrameBtnV157').click(); // кнопку «Смотреть пример» убрал владелец (26.12.2026): тот же пример — в «Как работает ГИММИ?»
    await page.waitForFunction(() => window.wishFrameV157.state().open && document.querySelector('.wf-sheet-v157 .wf-stage-v157 > svg'), null, { timeout: 5000 });
    assert.deepEqual(st.pageErrors, []); await st.ctx.close();
  }
  console.log('ok  ' + T + ': телефон — три шага одной строкой, пример открывает «Как работает ГИММИ?»');
}

(async () => {
  const port = Number(process.env.STAND_PORT || 9157), origin = 'http://localhost:' + port + '/';
  const server = await stand.serve(port);
  const browser = await chromium.launch();
  try {
    const buyer = stand.addUser('wf157buyer');
    if (buyer) stand.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${stand.q(buyer.id)}, 'Велосипед для города', 'Состояние: Новое', 'Велосипеды и самокаты', 'Екатеринбург', 30000)`);
    await firstScreen(browser, origin);
    for (const desktop of [false, true]) {
      await scenario(browser, origin, desktop, null);
      if (buyer) await scenario(browser, origin, desktop, buyer);
      await reduced(browser, origin, desktop);
    }
    /* Узкий телефон 320 px: нет горизонтальной прокрутки. */
    const st = await stand.openBrowser(browser, { origin, context: { viewport: { width: 320, height: 640 } } });
    const page = await st.open();
    await page.locator('#wishFrameBtnV157').click();
    await stand.settle(page, 6000, 500);
    const s = await state(page);
    assert(s.sw <= s.vw, '320 px: горизонтальная прокрутка ' + s.sw);
    if (SHOTS) await page.locator('#wishFramePanelV157').screenshot({ path: `${SHOTS}/phone320.png` });
    await st.ctx.close();
    console.log('ok  телефон 320 px: без горизонтальной прокрутки');
  } finally { await browser.close(); server.close(); }
  console.log('wishframe_v157: все проверки пройдены');
})().catch(e => { console.error(e); process.exit(1); });
