// ГИММИ 159 (AUDIT-023): ключевые функции сайта расширяются подписчиками хуков, а не обёртками.
// Проверяем, что после перевода поведение прежнее: подписчики на месте и в нужном порядке, гость и продавец видят
// прежнюю форму предложения, «Лента» ведёт в каталог, каталог и карточка желания рисуются без ошибок.
// Только локальный стенд.
const S = require('./stand.cjs'), pw = require('playwright');
(async () => {
  const port = Number(process.env.STAND_PORT || 8976), origin = 'http://localhost:' + port + '/', server = await S.serve(port);
  const n = Date.now() % 100000, buyer = S.addUser('h9b' + n), seller = S.addUser('h9s' + n), q = S.q;
  const rid = S.admin(`set session_replication_role=replica; insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status)
    values (${q(buyer.id)},'Самокат ${n}','Взрослый, складной, колёса 10 дюймов','Спорт','Тюмень',15000,now()+interval '10 days','open') returning id; set session_replication_role=origin`).trim().split('\n').find(x => /^[0-9a-f-]{36}$/.test(x));
  const browser = await pw.chromium.launch();
  let failed = 0; const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + String(JSON.stringify(extra)).slice(0, 500))); if (!ok) failed++; };
  try {
    // Гость: подписчики на месте, порядок по order, обёрток у ключевых функций нет.
    {
      const st = await S.openBrowser(browser, { origin });
      const p = await st.open();
      await p.waitForFunction(id => Array.isArray(requests) && requests.some(r => r.id === id), rid, { timeout: 20000 });
      const c = await p.evaluate(() => Object.fromEntries(['request:shown', 'refresh:done', 'offer:open', 'offer:opened', 'navigate:before', 'navigate:after', 'catalog:before', 'catalog:after'].map(k => [k, gimmiCore.hooks.count(k)])));
      check('подписчики request:shown (было 10 обёрток + 3 подписчика)', c['request:shown'] >= 13, c);
      check('подписчики refresh:done (было 10 обёрток до загрузки «Идём вместе»)', c['refresh:done'] >= 10, c);
      // 164.3.87: второй подписчик «до» (выгода и шансы, insight-v151) — в коде для вошедших: гость предложение не отправляет.
      check('подписчики формы предложения: после открытия — не меньше 6; до открытия гостя больше никто не останавливает (BIZ-004)', c['offer:open'] === 0 && c['offer:opened'] >= 6, c);
      check('подписчики переходов: до (2) и после (3)', c['navigate:before'] >= 2 && c['navigate:after'] >= 3, c);
      check('подписчики каталога: до (2) и после (2)', c['catalog:before'] >= 2 && c['catalog:after'] >= 2, c);
      // Порядок: подписчик с меньшим order вызывается раньше, ошибка одного не мешает другим.
      const order = await p.evaluate(() => { const seen = []; const offs = [gimmiCore.hooks.on('t:v159', () => seen.push('b'), { order: 20 }), gimmiCore.hooks.on('t:v159', () => { seen.push('x'); throw new Error('проверка'); }, { order: 15 }), gimmiCore.hooks.on('t:v159', () => seen.push('a'), { order: 10 })]; gimmiCore.hooks.run('t:v159', {}); offs.forEach(f => f()); return seen.join(''); });
      check('порядок подписчиков и изоляция ошибок', order === 'axb', order);
      const asyncOrder = await p.evaluate(async () => { const seen = []; const offs = [gimmiCore.hooks.on('t2:v159', async () => { await new Promise(r => setTimeout(r, 30)); seen.push(1); }, { order: 1 }), gimmiCore.hooks.on('t2:v159', () => seen.push(2), { order: 2 })]; await gimmiCore.hooks.runAsync('t2:v159', {}); offs.forEach(f => f()); return seen.join(''); });
      check('runAsync ждёт подписчика перед следующим', asyncOrder === '12', asyncOrder);
      // «Лента» (скрытый раздел) ведёт в каталог через navigate:before.
      await p.evaluate(() => navigate('social'));
      check('navigate(social) открывает каталог', await p.evaluate(() => mode === 'catalog' && document.getElementById('catalog')?.classList.contains('active')));
      await p.waitForFunction(id => !!document.querySelector('#catalog [data-wish-id="' + id + '"], #catalogRequests [data-wish-id]'), rid, { timeout: 15000 }).catch(() => {});
      check('каталог нарисован', await p.evaluate(() => document.querySelectorAll('#catalog [data-wish-id]').length > 0));
      // Карточка желания: подписчики дорисовывают её (кнопка поддержки — community-v61, «Хочу то же» — same-v108).
      await p.evaluate(id => showRequest(id), rid);
      await p.waitForFunction(() => document.querySelector('#modal .wish-offers-v132'), null, { timeout: 10000 });
      await p.waitForFunction(() => document.querySelector('#modal [data-same-box-v108]'), null, { timeout: 5000 }).catch(() => {});
      check('карточка желания: дорисовка подписчиками (Хочу то же)', await p.evaluate(() => !!document.querySelector('#modal [data-same-box-v108]')));
      // Гость заполнил предложение и нажал «Предложить»: окно входа с пояснением и запоминание желания (offer-return-v115).
      await p.evaluate(() => closeModal());
      await p.evaluate(id => openOffer(id), rid);
      await p.fill('#modal form [name=price]', '900'); await p.fill('#modal form [name=description]', 'Есть в наличии'); await p.click('#modal form [type=submit]'); // BIZ-004: вход — перед отправкой
      await p.waitForFunction(() => /по желанию/.test(document.querySelector('#modal .auth-lead-v65')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
      const lead = await p.evaluate(() => document.querySelector('#modal .auth-lead-v65')?.textContent || '');
      check('гость: «Войди, чтобы предложить вариант по желанию …»', /Войди, чтобы предложить вариант по желанию/.test(lead), lead);
      // Пропавшее желание: хук всё равно вызывается (как раньше вызывались обёртки).
      const missing = await p.evaluate(() => { let got = null; const off = gimmiCore.hooks.on('request:shown', ({ id, request }) => { got = { id, request }; }, { order: 999 }); try { closeModal(); showRequest('00000000-0000-4000-8000-00000000dead'); } catch { /* окно «не найдено» */ } off(); return got; });
      check('пропавшее желание: request:shown с request = null', missing && missing.request === null, missing);
      // После каталога, карточки и формы (догружены разделы по требованию) — по-прежнему без обёрток.
      const wrapped = await p.evaluate(() => ['showRequest', 'refreshAll', 'openOffer', 'navigate', 'renderCatalog'].filter(name => !new RegExp('^(async )?function ' + name + '\\(').test(String(window[name]).trim())).map(name => name + ': ' + String(window[name]).slice(0, 80)));
      check('ключевые функции — исходные объявления, без обёрток', wrapped.length === 0, wrapped);
      check('гость: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
      await st.context?.close?.();
    }
    // Продавец: форма предложения со всеми дополнениями модулей (единица цены, наличие, «вариант-альтернатива»).
    {
      const st = await S.openBrowser(browser, { origin, startAs: seller });
      const p = await st.open();
      await p.waitForFunction(() => !!user);
      const result = await p.evaluate(() => refreshAll());
      check('refreshAll возвращает результат загрузки', result !== undefined, result);
      await p.waitForFunction(id => requests.some(r => r.id === id), rid, { timeout: 15000 });
      await p.evaluate(id => openOffer(id), rid);
      await p.waitForFunction(() => document.querySelector('#modal form [name=price]'), null, { timeout: 10000 });
      await p.waitForFunction(() => { const form = document.querySelector('#modal form'); return form?.querySelector('[data-unit-form-v122]') && form.querySelector('[data-avail-form-block-v119]') && form.querySelector('[name=alt_offer_v117]'); }, null, { timeout: 5000 }).catch(() => {});
      const f = await p.evaluate(() => { const form = document.querySelector('#modal form'); return { unit: !!form.querySelector('[data-unit-form-v122]'), avail: !!form.querySelector('[data-avail-form-block-v119]'), alt: !!form.querySelector('[name=alt_offer_v117]') }; });
      check('продавец: форма с единицей цены, наличием и вариантом-альтернативой', f.unit && f.avail && f.alt, f);
      check('продавец: нет ошибок на странице', st.pageErrors.length === 0, st.pageErrors);
    }
  } catch (error) { failed++; console.log('FAIL исключение', error.stack || error); }
  await browser.close(); server.close();
  console.log(failed ? `Не пройдено: ${failed}` : 'Все проверки пройдены');
  process.exit(failed ? 1 : 0);
})();
