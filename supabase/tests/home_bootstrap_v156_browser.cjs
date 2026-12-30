// ГИММИ 156 (AUD-013): один стартовый запрос данных главной.
// Гость: на старте одно обращение к API; вошедший: общие данные и роли из того же ответа, личные — прежними вызовами;
// сохранённая копия привязана к аккаунту; без функции на сервере работает прежний путь.
// Запуск: STAND_DB=gimi_ci STAND_PORT=8790 node supabase/tests/home_bootstrap_v156_browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const S = require('./stand.cjs');

async function visit(browser, origin, { who = null, init = null, block = false, reload = false } = {}) {
  const st = await S.openBrowser(browser, { origin, startAs: who });
  if (init) await st.ctx.addInitScript(init[0], init[1]);
  if (block) await st.ctx.route(/rpc\/gimmi_home_bootstrap_v156/, route => route.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"PGRST202","message":"not found"}' }));
  const page = await st.ctx.newPage();
  page.on('pageerror', e => st.pageErrors.push(e.message));
  const names = [];
  page.on('request', r => { const u = new URL(r.url()); if (/supabase\.co$/.test(u.hostname) && r.method() !== 'OPTIONS' && u.pathname.startsWith('/rest/')) names.push(u.pathname.replace('/rest/v1/rpc/', 'rpc ').replace('/rest/v1/', 'rest ')); });
  await page.goto(origin);
  await page.waitForSelector('#homeRequests .wish-card', { timeout: 20000 });
  await S.settle(page, 2500, 500);
  if (reload) { names.length = 0; await page.reload(); await page.waitForSelector('#homeRequests .wish-card', { timeout: 20000 }); await S.settle(page, 2500, 500); }
  return { st, page, names };
}

(async () => {
  const port = Number(process.env.STAND_PORT || 9157), origin = 'http://localhost:' + port + '/';
  const server = await S.serve(port);
  const stamp = Date.now().toString(36);
  const buyer = S.addUser('boot' + stamp), other = S.addUser('bootother' + stamp);
  const wish = S.runAs(buyer, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${S.q(buyer.id)}, 'Стартовый запрос ${stamp}', 'Состояние: Новое', 'Телефоны и аксессуары', 'Екатеринбург', 12000) returning id`);
  S.runAs(other, `insert into public.offers (request_id, seller_id, price, description) values (${S.q(wish)}, ${S.q(other.id)}, 11000, 'Есть') returning id`);
  const browser = await chromium.launch();
  try {
    { // 1. Гость: одно обращение к API, лента и счётчики на месте
      const { st, page, names } = await visit(browser, origin);
      const api = names.filter(n => n !== 'rpc gimi_launch_v62');
      assert.deepEqual(api, ['rpc gimmi_home_bootstrap_v156'], 'гость: ' + names.join(', '));
      assert(await page.locator('#homeRequests .wish-card', { hasText: 'Стартовый запрос ' + stamp }).count() === 1, 'гость: желание в ленте');
      assert.equal(await page.locator('#trustV142, #countRequests').count(), 0, 'гость: строки счётчиков нет (убрана в 156.1.4)');
      assert.deepEqual(st.pageErrors, []); assert.deepEqual(st.errors, []);
      await st.ctx.close(); console.log('ok  гость: один запрос на старте');
    }
    { // 2. Повторный визит гостя в течение 2 минут: стартовый запрос не повторяется
      // 164.3.68: в том числе у гостя, попавшего в выборку замера скорости (15 %), — замер уходит при сворачивании вкладки.
      const { st, names } = await visit(browser, origin, { reload: true, init: [() => { const random = Math.random; Math.random = () => random() * .1; }] });
      assert(!names.includes('rpc gimmi_home_bootstrap_v156') && !names.includes('rest requests'), 'повторный визит: ' + names.join(', '));
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close(); console.log('ok  гость: повторный визит из сохранённой копии');
    }
    { // 3. Вошедший: общие данные и роли из стартового ответа
      const { st, page, names } = await visit(browser, origin, { who: buyer });
      assert(names.includes('rpc gimmi_home_bootstrap_v156'));
      for (const n of ['rpc gimi_trust_stats_v142', 'rpc gimi_corp_list_v145', 'rpc hochu_crowd_v43', 'rpc hochu_is_admin', 'rpc hochu_is_owner_v11', 'rpc hochu_request_clock_v248'])
        assert(!names.includes(n), 'вошедший: лишний вызов ' + n + ' — ' + names.join(', '));
      assert.equal(names.filter(n => n === 'rpc gimmi_home_bootstrap_v156').length, 1);
      assert(await page.evaluate(() => !!user && isAdmin === false && isOwner === false));
      assert(await page.locator('#homeRequests .wish-card', { hasText: 'Стартовый запрос ' + stamp }).count() === 1);
      assert.deepEqual(st.pageErrors, []); assert.deepEqual(st.errors, []);
      await st.ctx.close(); console.log('ok  вошедший: общие данные и роли одним запросом');
    }
    { // 4. Копия другого аккаунта (гостя) не используется вошедшим
      const fake = JSON.stringify({ uid: null, at: Date.now(), data: { v: 156, feed: { rows: [{ id: '00000000-0000-4000-8000-0000000000aa', buyer_id: '00000000-0000-4000-8000-0000000000ab', title: 'Чужая копия', description: '', category: 'Телефоны и аксессуары', city: 'Екатеринбург', budget: 1, status: 'open', created_at: new Date().toISOString(), is_hidden: false, image_paths: [], revision: 1 }], total: 1 }, trust: { done: 0, sellers: 0 }, crowd: null, corp: [], activity: null } });
      const { st, page, names } = await visit(browser, origin, { who: buyer, init: [v => { try { if (!sessionStorage.getItem('boot-test')) { sessionStorage.setItem('boot-test', '1'); sessionStorage.setItem('gimmi_boot_v156', v); } } catch {} }, fake] });
      assert.equal(await page.locator('#homeRequests .wish-card', { hasText: 'Чужая копия' }).count(), 0, 'копия гостя показана вошедшему');
      assert(names.includes('rpc gimmi_home_bootstrap_v156'));
      await st.ctx.close();
      const g = await visit(browser, origin, { init: [v => { try { if (!sessionStorage.getItem('boot-test')) { sessionStorage.setItem('boot-test', '1'); sessionStorage.setItem('gimmi_boot_v156', v); } } catch {} }, fake.replace('"uid":null', '"uid":"00000000-0000-4000-8000-0000000000ac"')] });
      assert.equal(await g.page.locator('#homeRequests .wish-card', { hasText: 'Чужая копия' }).count(), 0, 'копия вошедшего показана гостю');
      await g.st.ctx.close();
      console.log('ok  сохранённая копия привязана к аккаунту');
    }
    { // 5. Нет функции на сервере: прежний путь, без ошибок
      const { st, page, names } = await visit(browser, origin, { block: true });
      assert(names.includes('rest requests'), 'запасной путь: ' + names.join(', '));
      assert(names.includes('rpc gimmi_maintenance_status'), 'статус работ без bootstrap: ' + names.join(', '));
      assert(await page.locator('#homeRequests .wish-card', { hasText: 'Стартовый запрос ' + stamp }).count() === 1);
      assert.deepEqual(st.pageErrors, []);
      await st.ctx.close(); console.log('ok  без функции на сервере — прежние вызовы');
    }
    { // 6. Режим работ: статус приходит с bootstrap, без отдельного запроса.
      S.admin("update gimmi_maintenance.state set enabled=true,until_at=now()+interval '10 minutes' where singleton");
      try {
        const {st,page,names}=await visit(browser,origin);
        await page.locator('#gimmi-maintenance-banner').waitFor({state:'visible',timeout:10000});
        assert.equal(names.filter(n=>n==='rpc gimmi_home_bootstrap_v156').length,1);
        assert(!names.includes('rpc gimmi_maintenance_status'), 'статус уже в bootstrap: '+names.join(', '));
        await st.ctx.close();
      } finally { S.admin("update gimmi_maintenance.state set enabled=false,until_at=null where singleton"); }
      console.log('ok  режим работ: полоса из стартового ответа без лишнего запроса');
    }
  } finally { await browser.close(); server.close(); }
  console.log('home_bootstrap_v156: все проверки пройдены');
})().catch(error => { console.error(error); process.exitCode = 1; });
