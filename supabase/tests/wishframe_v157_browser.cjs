// «Путь желания»: автоматический показ, три ручных этапа через прозрачные края, пауза.
// Сохраняем первый экран и раскрываемое «Как работает ГИММИ?», а также клавиатуру и режим меньше движения.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8791 node supabase/tests/wishframe_v157_browser.cjs [папка скриншотов]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const stand = require('./stand.cjs');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const state = page => page.evaluate(() => ({ ...window.wishFrameV157.state(), expanded: document.getElementById('wishFrameBtnV157').getAttribute('aria-expanded'), hidden: document.getElementById('wishFramePanelV157').hidden, loop: +document.getElementById('wishFrameV157').dataset.loopV157 || 0, scrollY, sw: document.documentElement.scrollWidth, vw: innerWidth }));

async function checkContrast(page,panel,label) {
    for (const scheme of ['light','dark']) {
      await page.evaluate(t=>{const dark=document.documentElement.dataset.themeV78==='dark';if(dark!==(t==='dark'))document.getElementById('themeToggleV78').click();},scheme);
      await page.waitForFunction(t=>{const dark=document.documentElement.dataset.themeV78==='dark',sheet=document.querySelector('link[data-dark-v164]');return dark===(t==='dark')&&(!dark||sheet?.media==='all'&&!!sheet.sheet);},scheme);
      const checks = await panel.evaluate(p => {
        const rgb = c => (c.match(/[\d.]+/g) || []).slice(0,3).map(Number);
        const lum = c => rgb(c).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
        const ratio = (a,b) => (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
        const tags = [...p.querySelectorAll('.wf-tag-v157')];
        const contrasts = tags.map(tag=>({opacity:+getComputedStyle(tag).opacity,ratio:ratio(getComputedStyle(tag.querySelector('em')).color,getComputedStyle(tag).backgroundColor)}));
        const num = p.querySelector('.wf-cn-v157').getBoundingClientRect(), caption = p.querySelector('.wf-ct-v157').getBoundingClientRect();
        return { contrasts, aligned: Math.abs(num.top-caption.top)<=2 };
      });
      assert(checks.aligned && checks.contrasts.every(t=>t.opacity===1&&t.ratio>=4.5), `${label} ${scheme}: контраст и подпись ${JSON.stringify(checks)}`);
    }
}

async function closedAtStart(page, T, desktop) {
  const s = await state(page);
  assert.equal(s.open, false, T + ': блок открыт при входе');
  assert.equal(s.expanded, 'false'); assert.equal(s.hidden, true); if (!desktop) { assert.equal(s.raf, false); assert.equal(s.playing, false); }
  assert.equal(await page.locator('#storyV64').count(), 0, T + ': старый блок «Путь желания» остался');
  assert(await page.locator('#wishFrameBtnV157').isVisible(), T + ': кнопки «Как работает ГИММИ?» не видно');
  assert.equal(await page.locator('.wf-seller-link').count(), 0, T + ': лишняя ссылка продавца');
  assert(await page.locator('#home .seller-entry-v35 .action-seller').isVisible(), T + ': кнопка «Я продавец» пропала');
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
  await page.locator('#wishFrameBtnV157').click();
  await stand.settle(page, 500);
  let s = await state(page);
  assert(s.open && s.expanded === 'true' && !s.hidden && s.playing && s.raf && s.step === 1);
  assert.equal(s.still, false);
  assert(s.scrollY >= y0 - 1, T + ': страница прыгнула вверх');
  assert(s.sw <= s.vw, T + ': горизонтальная прокрутка');
  const root = desktop ? '#wishFrameHeroV164' : '#wishFramePanelV157';
  assert.equal(await page.locator(root + ' .wf-demo-v157').innerText(), 'Демонстрация · Пример');
  const text = await page.locator('#wishFramePanelV157').innerText();
  assert(!/идеальн|гарантированн|точно ответ/i.test(text), T + ': обещание или «идеально» в тексте');
  const prev = page.locator(root + ' .wf-prev-v157'), next = page.locator(root + ' .wf-next-v157');
  assert(await prev.isDisabled(), T + ': назад на первом этапе');
  const captions = ['Покупатель публикует желание', 'Продавцы присылают предложения', 'Покупатель сравнивает и выбирает'];
  async function verify(n) {
    assert.equal((await state(page)).step, n);
    assert.equal(await page.locator(root + ' .wf-ct-v157').innerText(), 'Шаг ' + n + ' из 3: ' + captions[n-1]);
    assert.equal(await page.locator('#wishFramePanelV157 .wf-steps-v157 li[aria-current="step"] b').textContent(), captions[n-1]);
    assert.equal(await page.locator(root + ' .wf-seg-v157 b').count(), 3);
    const layout = await page.evaluate(sel => { const el = document.querySelector(sel + ' .wf-nav-v157'); const r = el.getBoundingClientRect(); return r.width <= innerWidth && r.left >= 0 && r.right <= innerWidth; }, root);
    assert(layout, T + ': кнопки за шириной экрана');
  }
  const progress = () => page.evaluate(() => ({
    t: wishFrameV157.state().T,
    bars: [...document.querySelectorAll('.wf-seg-v157 b')].map(b => Number(b.style.transform.match(/scaleX\(([^)]+)\)/)?.[1]))
  }));
  function synced({t,bars}) {
    const cuts = [0,.30,.64,1];
    assert.equal(bars.length, 3);
    bars.forEach((v,i) => assert(Math.abs(v - Math.max(0, Math.min(1, (t-cuts[i])/(cuts[i+1]-cuts[i])))) < .00001, T + ': полоска не синхронна'));
  }
  await verify(1);
  const first = await progress(); synced(first);
  assert(first.bars[0] > 0 && first.bars[0] < 1, T + ': первая полоска заполняется постепенно');
  const started = (await state(page)).T;
  await page.waitForFunction(t => wishFrameV157.state().T > t + 0.02, started);
  const moved = await progress(); synced(moved);
  assert(moved.bars[0] > first.bars[0], T + ': полоска движется');
  await page.locator(root + ' .wf-pause-v157').click();
  assert.equal((await state(page)).playing, false);
  const paused = await progress(); synced(paused);
  await stand.settle(page, 1500);
  assert.deepEqual(await progress(), paused, T + ': полоска продолжает двигаться на паузе');
  await verify(1); /* пауза сохраняет выбранный этап */
  const edges = await page.locator(root + ' .wf-viewport-v157').evaluate(p => {
    const r = p.getBoundingClientRect(), l = p.querySelector('.wf-prev-v157'), n = p.querySelector('.wf-next-v157');
    const a = l.getBoundingClientRect(), b = n.getBoundingClientRect();
    return { left: a.left === r.left && a.right < r.left + r.width / 2, right: b.right === r.right && b.left > r.left + r.width / 2, hidden: getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(n).opacity === '0', hit: document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('button')===n };
  });
  assert.deepEqual(edges, { left: true, right: true, hidden: true, hit: true }, T + ': прозрачные боковые зоны');
  await next.click(); await verify(2); synced(await progress());
  if (SHOTS) await page.locator(root).screenshot({ path: `${SHOTS}/${desktop ? 'desktop' : 'phone'}-offers.png` });
  await next.click(); await verify(3); synced(await progress());
  assert.match(await next.getAttribute('aria-label'), /Сначала/);
  const final = await page.locator(root + ' .wf-fin-v157').evaluate(e => +getComputedStyle(e).opacity);
  assert.equal(final, 1, T + ': видна выбранная сделка');
  if (desktop) await checkContrast(page,page.locator(root),T);
  await prev.click(); await verify(2);
  await prev.focus(); await page.keyboard.press('Enter'); await verify(1);
  assert(await next.evaluate(e => e === document.activeElement), T + ': фокус после возврата на первый шаг');
  assert.match(await next.getAttribute('aria-label'), /^Далее/);
  await page.keyboard.press('ArrowRight'); await verify(2);
  await prev.focus(); await page.keyboard.press('Home'); await verify(1);
  await next.focus(); await page.keyboard.press('ArrowRight'); await verify(2);
  await page.keyboard.press('End'); await verify(3);
  await next.click(); await verify(1);
  await page.locator(desktop ? '#wishFrameBtnV157' : '.wf-close-v157').click();
  await stand.settle(page, 300);
  s = await state(page);
  assert(!s.open && s.expanded === 'false' && s.hidden && !s.raf && !s.playing);
  if (!desktop) assert.equal(await page.locator('#wishFramePanelV157 .wf-stage-v157 > *').count(), 0, T + ': сцена не очищена');
  await page.locator('#wishFrameBtnV157').click();
  await stand.settle(page, 300);
  await verify(1);
  // Пока идёт показ, ручной переход переносит время к началу сцены и не нажимает паузу.
  async function playingAt(n, cut) {
    await verify(n);
    const q = await state(page);
    assert(q.playing && q.raf && q.T >= cut && q.T < cut + .09, T + ': переход не к началу сцены или на паузе');
    const before = await progress(); synced(before);
    await page.waitForFunction(t => wishFrameV157.state().T > t + .015, before.t);
    const after = await progress(); synced(after);
    assert(after.bars[n-1] > before.bars[n-1], T + ': после перехода прогресс не движется');
    assert.equal(await page.locator(root + ' .wf-pause-v157').innerText(), 'Пауза');
  }
  await next.click(); await playingAt(2, .30);
  await next.click(); await playingAt(3, .64);
  await prev.click(); await playingAt(2, .30);
  await next.focus(); await page.keyboard.press('End'); await playingAt(3, .64);
  await next.click(); await playingAt(1, 0);
  const center = page.locator(root + ' .wf-center-v157');
  const zones = await center.evaluate(e => {
    const r = e.getBoundingClientRect(), l = e.previousElementSibling.getBoundingClientRect(), n = e.nextElementSibling.getBoundingClientRect();
    return { hidden: getComputedStyle(e).opacity === '0', hit: document.elementFromPoint(r.left+r.width/2,r.top+r.height/2) === e,
      separated: Math.abs(r.left-l.right)<1 && Math.abs(r.right-n.left)<1 && r.width>=44 && r.height>=44 };
  });
  assert.deepEqual(zones, { hidden:true, hit:true, separated:true }, T + ': центральная зона не перекрывает перелистывание');
  await center.click();
  const stopped = await progress();
  assert(!(await state(page)).playing && /Продолжить/.test(await center.getAttribute('aria-label')));
  assert.equal(await page.locator(root + ' .wf-pause-v157').innerText(), 'Пуск');
  await stand.settle(page, 400);
  assert.deepEqual(await progress(), stopped, T + ': тап по центру не ставит на паузу');
  await center.press('Space');
  await page.waitForFunction(t => wishFrameV157.state().T > t + .015, stopped.t);
  assert((await state(page)).playing && /Приостановить/.test(await center.getAttribute('aria-label')));
  assert.equal(await page.locator(root + ' .wf-pause-v157').innerText(), 'Пауза');
  console.log('ok  ' + T + ': этапы вручную без остановки, назад/сначала, клавиатура, центральная пауза и открытие');

  /* Клавиатура: Enter и пробел, состояние для экранных читалок. */
  if (desktop) {
    await page.locator('#wishFrameBtnV157').focus();
    await page.keyboard.press('Enter');
  } else {
    const panel = page.locator('#wishFramePanelV157');
    assert.equal(await panel.getAttribute('role'), 'dialog');
    assert.equal(await panel.getAttribute('aria-modal'), 'true');
    assert.equal(await panel.getAttribute('aria-label'), 'Как работает ГИММИ?');
    const background = page.locator('#wishFrameBtnV157');
    assert(await background.evaluate(e => !!e.closest('[inert]')));
    for (const key of ['Tab', 'Shift+Tab']) for (let n = 0; n < 14; n++) {
      await page.keyboard.press(key);
      assert(await panel.evaluate(el => el.contains(document.activeElement)), T + ': Tab вышел из модального листа');
    }
    await page.keyboard.press('Escape');
    assert(await background.evaluate(e => e === document.activeElement));
    assert(!await background.evaluate(e => !!e.closest('[inert]')));
  }
  assert.equal((await state(page)).expanded, 'false');
  await page.locator('#wishFrameBtnV157').focus();
  await page.keyboard.press('Space');
  assert.equal((await state(page)).expanded, 'true');
  assert.equal(await page.locator('#wishFrameBtnV157').getAttribute('aria-controls'), 'wishFramePanelV157');
  assert.equal(await page.locator('#wishFramePanelV157').getAttribute(desktop ? 'aria-labelledby' : 'aria-label'), desktop ? 'wishFrameTitleV157' : 'Как работает ГИММИ?');
  await page.locator(desktop ? '#wishFrameBtnV157' : '.wf-close-v157').focus();
  await page.keyboard.press('Enter');
  assert.equal((await state(page)).expanded, 'false');
  console.log('ok  ' + T + ': кнопка работает с клавиатуры и передаёт aria-expanded');

  /* «Написать желание» закрывает лист и открывает обычную форму нового желания. */
  if (!desktop) {
    await page.locator('#wishFrameBtnV157').click();
    const write = page.locator('.wf-sheet-v157 .wf-try-v157');
    assert.equal(await write.innerText(), 'Написать желание');
    await write.click();
    await page.waitForSelector('#modal form [name="title"]');
    const tr = await page.evaluate(() => ({ open: document.getElementById('wishFrameV157').dataset.openV157, title: document.getElementById('dialogTitleV138')?.textContent, shade: document.querySelector('.wf-shade-v157').hidden, running: wishFrameV157.state().raf }));
    assert.deepEqual(tr, { open:'false',title:'Новое желание',shade:true,running:false }, T + ': «Написать желание»');
    await page.evaluate(() => closeModal());
    const how = await page.evaluate(() => { const h = document.querySelector('.how-block-v42'); return h ? getComputedStyle(h).display : 'нет'; });
    assert(how === 'none' || how === 'нет', T + ': старый блок «Как это работает» виден: ' + how);
    console.log('ok  ' + T + ': «Написать желание» открывает форму; старого блока не видно');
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
  assert.equal(await page.locator('#wishFramePanelV157 .wf-steps-v157 li:visible').count(), 3, T + ': статичных шагов не 3');
  const root = desktop ? '#wishFrameHeroV164' : '#wishFramePanelV157';
  await page.locator(root + ' .wf-next-v157').click();
  assert.equal((await state(page)).step, 2, T + ': ручные этапы остаются доступными');
  assert(!await page.locator(root + ' .wf-center-v157').isVisible(), T + ': нет кнопки воспроизведения при отключённой анимации');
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
  await page.waitForFunction(() => document.querySelector('#wishFrameHeroV164 .wf-stage-v157 > svg'), null, { timeout: 15000 });
  const look = () => page.evaluate(() => { const v = id => { const e = document.querySelector(id); return !!e && e.checkVisibility(); }, r = document.querySelector('#wishFrameHeroV164').getBoundingClientRect(); return { hero: v('#wishFrameHeroV164 .wf-stage-v157'), collage: v('.stage-v64'), short: v('.wf-short-v164'), inside: r.top >= 0 && r.bottom <= innerHeight, stage: document.querySelectorAll('.wf-stage-v157').length }; });
  assert.deepEqual(await look(), { hero: true, collage: false, short: false, inside: true, stage: 1 }, T + ': компьютер');
  assert.equal((await state(page)).open, false);
  assert.equal((await state(page)).step, 1);
  const autoplay = await state(page); assert(autoplay.raf || autoplay.T === 1);
  const firstPause = page.locator('#wishFrameHeroV164 .wf-pause-v157');
  if ((await state(page)).playing) await firstPause.click();
  await page.locator('#wishFrameHeroV164 .wf-next-v157').focus(); await page.keyboard.press('Home');
  const collage = () => performance.getEntriesByType('resource').some(e => e.name.includes('stage-v95'));
  assert.equal(await page.evaluate(collage), false, T + ': на компьютере загружен код скрытого коллажа');
  assert.equal(await page.locator('.wf-seller-link').count(), 0, T + ': дублирующая ссылка продавца осталась');
  const seller = page.locator('#home .seller-entry-v35 .action-seller');
  assert(await seller.isVisible()); assert.match(await seller.innerText(), /Я продавец/);
  await seller.click();
  await page.waitForFunction(() => document.getElementById('sellers')?.classList.contains('active'), null, { timeout: 5000 });
  await page.evaluate(() => navigate('home'));
  const next = page.locator('#wishFrameHeroV164 .wf-next-v157');
  await next.click(); assert.equal((await state(page)).step, 2);
  await next.click(); assert.equal((await state(page)).step, 3);
  const end = () => page.evaluate(() => { const o = e => +getComputedStyle(e).opacity, h = document.querySelector('#wishFrameHeroV164'); return { deal: o(h.querySelector('.wf-fin-v157')), tags: [...h.querySelectorAll('.wf-tag-v157')].map(o), win: h.querySelectorAll('.wf-tag-v157.win').length }; });
  assert.deepEqual(await end(), { deal: 1, tags: [1, 1, 1], win: 1 }, T + ': последний кадр');
  /* Смена окна в другом разделе не должна оставлять сцену прежней ширины. */
  await page.evaluate(() => navigate('catalog'));
  await page.setViewportSize({ width: 1040, height: 900 });
  await stand.settle(page, 500);
  await page.evaluate(() => navigate('home'));
  await page.waitForFunction(() => { const stage = document.querySelector('#wishFrameHeroV164 .wf-stage-v157'); return stage.clientWidth === +stage.querySelector('svg')?.getAttribute('width'); });
  assert.equal((await state(page)).step, 3);
  await page.evaluate(() => navigate('catalog'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await stand.settle(page, 500);
  await page.evaluate(() => navigate('home'));
  await page.waitForFunction(() => { const stage = document.querySelector('#wishFrameHeroV164 .wf-stage-v157'); return stage.clientWidth === +stage.querySelector('svg')?.getAttribute('width'); });
  assert.equal((await state(page)).step, 3);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await stand.settle(page, 500);
  assert.equal((await state(page)).step, 3);
  await page.evaluate(() => scrollTo(0, 0));
  /* Окно сузили — сцена уходит в раскрываемый блок; расширили — возвращается. */
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForFunction(() => document.querySelector('#wishFramePanelV157 .wf-stage-v157'), null, { timeout: 5000 });
  assert.equal((await state(page)).raf, false);
  assert.equal((await look()).short, true);
  await page.locator('#wishFrameBtnV157').click();
  await page.waitForFunction(() => window.wishFrameV157.state().open && document.querySelector('#wishFramePanelV157 .wf-stage-v157').checkVisibility(), null, { timeout: 5000 });
  await page.locator('#wishFrameBtnV157').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => { if (scrollY) scrollTo({ top: 0, behavior: 'instant' }); return document.querySelector('#wishFrameHeroV164 .wf-stage-v157 > svg') && !window.wishFrameV157.state().raf; }, null, { timeout: 8000 });
  assert.deepEqual(st.pageErrors, []); await st.ctx.close();
  console.log('ok  ' + T + ': ручные шаги, продавец, изменение ширины окна');
  st = await stand.openBrowser(browser, { origin, desktop: true, context: { reducedMotion: 'reduce' } }); page = await st.open();
  await page.waitForFunction(() => document.querySelector('#wishFrameHeroV164 .wf-stage-v157 > svg'), null, { timeout: 15000 });
  const q = await state(page); assert(q.still && !q.raf && !q.playing && !q.open && q.step === 1);
  await page.locator('#wishFrameHeroV164 .wf-next-v157').click();
  assert.equal((await state(page)).step, 2);
  assert.deepEqual(st.pageErrors, []); await st.ctx.close();
  console.log('ok  ' + T + ': меньше движения — те же ручные кадры');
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

/* Настоящие касания через Chromium: жест вниз не подменяет горизонтальные шаги или прокрутку. */
async function swipeSheet(browser, origin) {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const st = await stand.openBrowser(browser, { origin, context: { reducedMotion } });
    const page = await st.open(), cdp = await st.ctx.newCDPSession(page);
    const panel = page.locator('#wishFramePanelV157'), opener = page.locator('#wishFrameBtnV157');
    async function open(pause = true) {
      await opener.click();
      await page.waitForFunction(() => window.gimmiMotion && wishFrameV157.state().open);
      await stand.settle(page, 400);
      if (pause && reducedMotion !== 'reduce') await panel.locator('.wf-pause-v157').click();
    }
    const point = async selector => {
      const b = await panel.locator(selector).boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    async function drag(from, dx, dy, slow = false) {
      const send = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }]
      });
      await send('touchStart', from.x, from.y);
      // Один шаг на кадр браузера: медленный жест проходит тот же путь за большее число кадров.
      // Ждём фактическую отрисовку, а не произвольную паузу после события.
      const frames = slow ? 16 : 8;
      for (let i = 1; i <= frames; i++) {
        await send('touchMove', from.x + dx * i / frames, from.y + dy * i / frames);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
      }
      await send('touchEnd');
    }
    await open(false);
    const before = await state(page);
    await drag(await point('.wf-viewport-v157'), -146, 5);
    await page.waitForFunction(i => wishFrameV157.state().step === i, before.step + 1);
    const jumped = await state(page);
    assert(jumped.open, 'горизонтальный свайп не закрывает лист');
    if (reducedMotion !== 'reduce') {
      assert(jumped.playing && jumped.raf && jumped.T >= .30 && jumped.T < .39, 'свайп переводит к началу и не останавливает автопоказ');
      await page.waitForFunction(t => wishFrameV157.state().T > t + .015, jumped.T);
      assert.equal(await panel.locator('.wf-pause-v157').innerText(), 'Пауза');
      const center = panel.locator('.wf-center-v157');
      await center.tap();
      const paused = await state(page);
      assert(!paused.playing && !paused.raf && paused.step === 2, 'касание центра ставит на паузу');
      await stand.settle(page, 400);
      assert.equal((await state(page)).T, paused.T, 'на паузе прогресс не движется');
      await center.tap();
      await page.waitForFunction(t => wishFrameV157.state().T > t + .015, paused.T);
      assert((await state(page)).playing, 'повторное касание продолжает показ');
      await panel.locator('.wf-pause-v157').click();
    } else assert(!jumped.raf && jumped.still, 'свайп не включает уменьшенное движение');
    await drag(await point('.wf-grip-v157'), 0, 35, true);
    await page.waitForFunction(() => !document.getElementById('wishFramePanelV157').style.transform);
    assert((await state(page)).open, 'короткий медленный свайп возвращает лист');
    await drag(await point('.wf-viewport-v157'), 0, 170);
    await page.waitForFunction(() => !wishFrameV157.state().open);
    const closed = await state(page);
    assert(closed.hidden && closed.expanded === 'false' && !closed.raf);
    assert(await opener.evaluate(el => document.activeElement === el && !el.inert));
    assert(await page.locator('.wf-shade-v157').evaluate(el => el.hidden && !el.style.opacity));
    assert(await panel.evaluate(el => !el.style.transform));
    await open();
    await drag(await point('.wf-grip-v157'), 0, 160);
    await page.waitForFunction(() => !wishFrameV157.state().open);
    if (reducedMotion === 'reduce') {
      await page.setViewportSize({ width: 320, height: 480 });
      await open();
      assert(await panel.evaluate(el => el.scrollHeight > el.clientHeight + 20), 'на коротком экране есть прокрутка');
      const from = await panel.evaluate(el => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height * .55 };
      });
      await drag(from, 0, -120);
      await page.waitForFunction(() => document.getElementById('wishFramePanelV157').scrollTop > 10);
      assert((await state(page)).open, 'свайп вверх прокручивает, не закрывает');
      await drag(from, 0, 100);
      assert((await state(page)).open, 'свайп вниз не закрывает прокрученный лист');
      await drag(await point('.wf-grip-v157'), 0, 160);
      await page.waitForFunction(() => !wishFrameV157.state().open);
    }
    assert.deepEqual(st.pageErrors, []);
    await st.ctx.close();
    console.log('ok  свайп вниз: возвращение, закрытие с полоски и сцены, горизонтальные шаги, фокус (' + reducedMotion + ')');
  }
}

/* Модальный лист без перемещения кнопок между кадрами, включая альбомную ориентацию. */
async function compactSheet(browser, origin) {
  for (const [width, height] of [[320,568],[390,844],[844,390]]) {
    const st = await stand.openBrowser(browser, { origin, context: { viewport: { width, height }, reducedMotion: 'reduce' } });
    const page = await st.open();
    await page.locator('#wishFrameBtnV157').click();
    await stand.settle(page, 500);
    // В уменьшенном движении также сохраняется видимый ручной показ.
    const panel = page.locator('#wishFramePanelV157'), next = panel.locator('.wf-next-v157');
    const measure = () => panel.evaluate(p => {
      const box = s => p.querySelector(s).getBoundingClientRect();
      const stage = box('.wf-stage-v157'), caption = box('.wf-ct-v157'), nav = box('.wf-next-v157'), sheet = p.getBoundingClientRect();
      const top = Math.max(0, sheet.top), bottom = Math.min(innerHeight, sheet.bottom);
      const visible = r => r.top >= top - 1 && r.bottom <= bottom + 1 && r.left >= 0 && r.right <= innerWidth + 1;
      const tags = [...p.querySelectorAll('.wf-tag-v157')].map(e => ({ opacity: +getComputedStyle(e).opacity, win: e.classList.contains('win'), left: e.getBoundingClientRect().left, right: e.getBoundingClientRect().right, top: e.getBoundingClientRect().top, bottom: e.getBoundingClientRect().bottom }));
      return { stage: visible(stage), caption: visible(caption), nav: visible(nav), ordered: stage.bottom <= caption.top && nav.top === stage.top && nav.bottom === stage.bottom, y: nav.top, x: nav.left, tags, area: {left:stage.left,right:stage.right,top:stage.top,bottom:stage.bottom} };
    });
    const frames = [];
    for(let i=0;i<3;i++) {
      const m = await measure(); frames.push(m);
      assert(m.stage && m.caption && m.nav && m.ordered, `${width}×${height}: шаг ${i+1}, сцена/подпись/кнопка вне листа ${JSON.stringify(m)}`);
      if (i < 2) await next.click();
    }
    assert(Math.max(...frames.map(x=>x.y))-Math.min(...frames.map(x=>x.y)) <= 1 && Math.max(...frames.map(x=>x.x))-Math.min(...frames.map(x=>x.x)) <= 1, `${width}×${height}: кнопка смещается между этапами`);
    const {tags, area} = frames[2];
    assert(tags.length === 3 && tags.filter(t=>t.win).length === 1 && tags.every(t=>t.opacity>0&&t.left>=area.left-1&&t.right<=area.right+1&&t.top>=area.top-1&&t.bottom<=area.bottom+1), `${width}×${height}: не все варианты выбора помещаются ${JSON.stringify(tags)}`);
    await checkContrast(page, panel, `${width}×${height}`);
    assert.deepEqual(st.pageErrors, []);
    await st.ctx.close();
    console.log(`ok  ${width}×${height}: видимый и устойчивый шаг, три предложения в финале`);
  }
}

(async () => {
  const port = Number(process.env.STAND_PORT || 9157), origin = 'http://localhost:' + port + '/';
  const server = await stand.serve(port);
  const browser = await chromium.launch();
  try {
    const buyer = stand.addUser('wf157buyer');
    if (buyer) stand.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${stand.q(buyer.id)}, 'Велосипед для города', 'Состояние: Новое', 'Велосипеды и самокаты', 'Екатеринбург', 30000)`);
    await firstScreen(browser, origin);
    await compactSheet(browser, origin);
    await swipeSheet(browser, origin);
    for (const desktop of [false, true]) {
      await scenario(browser, origin, desktop, null);
      if (buyer) await scenario(browser, origin, desktop, buyer);
      await reduced(browser, origin, desktop);
    }
    /* Узкий телефон 320 px: нет горизонтальной прокрутки. */
    const st = await stand.openBrowser(browser, { origin, context: { viewport: { width: 320, height: 640 } } });
    const page = await st.open();
    await page.locator('#wishFrameBtnV157').click();
    await stand.settle(page, 500);
    const s = await state(page);
    assert(s.sw <= s.vw, '320 px: горизонтальная прокрутка ' + s.sw);
    if (SHOTS) await page.locator('#wishFramePanelV157').screenshot({ path: `${SHOTS}/phone320.png` });
    await st.ctx.close();
    console.log('ok  телефон 320 px: без горизонтальной прокрутки');
  } finally { await browser.close(); server.close(); }
  console.log('wishframe_v157: все проверки пройдены');
})().catch(e => { console.error(e); process.exit(1); });
