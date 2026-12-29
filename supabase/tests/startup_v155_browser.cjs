// A slow script must not cause a native form navigation, a lost draft or an automatic post.
const { chromium, firefox, webkit } = require('playwright');
const assert = require('node:assert/strict');
const stand = require('./stand.cjs');

async function check(engine, origin) {
  const browser = await engine.launch();
  try {
    const {ctx, writes} = await stand.openBrowser(browser, {origin, context:{permissions:[]}});
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', error=>errors.push(error.name));
    let resume;
    const waiting = new Promise(resolve=>{resume=resolve});
    await ctx.route('**/bundle-2-*.js',async route=>{await waiting;return route.continue()});
    const ready = page.goto(origin);
    try {
      await page.fill('#wishInputV64','Нужен самокат',{timeout:10000});
      await page.locator('#wishBarV64 button').click();
      assert.equal(await page.locator('#wishBarV64[aria-busy]').count(),1);
    } finally { resume() }
    await ready;
    await page.waitForSelector('#overlay.show',{timeout:10000});
    assert.equal(await page.locator('#wishInputV64').inputValue(),'Нужен самокат');
    assert.equal(page.url(),origin);
    assert.deepEqual(errors,[]);
    assert(!writes.some(w=>w.endsWith(' requests')));
    await page.evaluate(()=>{
      closeModal();
      const frame=document.createElement('iframe');
      frame.id='guard-test';
      frame.src=location.href;
      document.body.append(frame);
    });
    await stand.settle(page, 1500, 500);
    assert(await page.evaluate(()=>{
      // ГИММИ 156 (AUD-005): CSP сайта (frame-src 'none') не даёт странице встроить даже себя — фрейм заблокирован
      // и недоступен (contentDocument = null). Иначе срабатывает frame-guard: пустая страница без приложения.
      // Встраивание чужим сайтом (без CSP у родителя) проверяет frame_v156_browser.cjs.
      let doc=null;try{doc=document.getElementById('guard-test').contentDocument}catch{doc=null}
      return !doc || (!doc.querySelector('#home') && !doc.documentElement?.hasAttribute('data-gimi-top-v133'));
    }));
    // Фиксируем промежуточные экраны на реальном локальном маршруте, а не только последний кадр.
    // Внешних запросов и изменений базы здесь нет: ответ искусственно задерживает браузерный тест.
    await ctx.route(/\/__gimmi_delay_probe__\?/, async route => {
      const ms = Number(new URL(route.request().url()).searchParams.get('ms'));
      await new Promise(resolve => setTimeout(resolve, ms));
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    for (const [ms, width] of [[0, 320], [300, 360], [1000, 390], [3000, 414]]) {
      await page.setViewportSize({ width, height: 844 });
      const states = await page.evaluate(async delay => {
        const frames = [], record = label => frames.push({ label, mode, visible: document.querySelector('.page.active')?.id, open: !!document.querySelector('.overlay.show') });
        navigate('home');
        const here = gimmiCore.same();
        record('начало');
        const answer = fetch('/__gimmi_delay_probe__?ms=' + delay).then(r => {
          if (!r.ok) throw new Error('Тестовый ответ не получен');
          if (here()) modal({ title: 'Старый ответ', body: '<p>Ответ прежнего экрана</p>' });
          record('ответ');
        });
        navigate('catalog'); record('другой экран');
        navigate('home'); record('вернулся');
        await answer;
        return frames;
      }, ms);
      assert.deepEqual(states.map(({mode,visible,open}) => [mode,visible,open]), [
        ['home','home',false], ['catalog','catalog',false], ['home','home',false], ['home','home',false]
      ], engine.name() + ': переход и поздний ответ ' + ms + ' мс');
      await page.waitForFunction(() => location.search === '' && !document.querySelector('.overlay.show'));
      console.log('ok',engine.name(),width + 'px',ms + 'ms','no stale modal');
    }
    assert.deepEqual(errors,[]);
    assert(!writes.some(w=>w.endsWith(' requests')));
    console.log('ok',engine.name(),'early form and frame guard');
  } finally {await browser.close()}
}

(async()=>{
  const port=Number(process.env.STAND_PORT || 9122);
  const server=await stand.serve(port);
  try {
    for(const engine of [chromium,webkit,firefox])await check(engine,'http://localhost:'+port+'/');
  } finally {server.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
