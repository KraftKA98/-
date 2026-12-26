// ГИММИ 164 (новый аудит, п. 600) на закрытом стенде, Chromium: желание по ссылке ?wish= видно сразу.
//  · основной код сайта ещё не загружен (его файлы придержаны), а простое окно желания уже на экране: название, город, бюджет, фото;
//  · основной код загрузился — на том же месте настоящее окно с кнопками; «Назад» ведёт на главную;
//  · закрыл быстрое окно — настоящее не открывается, адрес очищен;
//  · закрытое, скрытое и несуществующее желание — быстрого окна нет, работает прежний путь («желание недоступно»);
//  · вошедший видит своё желание так же; на медленной сети (эмуляция «быстрого 3G») окно появляется не позже 3 с.
// Запуск: STAND_DB=<база> STAND_PORT=<порт> node supabase/tests/wish_early_v164_browser.cjs [папка для снимков]
const pw = require('playwright'), path = require('node:path');
const S = require('./stand.cjs');
const PORT = Number(process.env.STAND_PORT || process.env.PORT || 9902), ORIGIN = `http://localhost:${PORT}/`, { q } = S, SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log((ok ? '  ok  ' : 'FAIL  ') + name + (ok ? '' : ' — ' + JSON.stringify(detail).slice(0, 700))); };

(async () => {
  const server = await S.serve(PORT), browser = await pw.chromium.launch();
  try {
    const n = Date.now() % 1e6, buyer = S.addUser('we' + n);
    S.admin(`set session_replication_role=replica;
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,image_paths) values
        (${q(buyer.id)},'Комод в спальню ${n}','Белый, четыре ящика','Мебель','Казань',18000,now()+interval '20 days','open',array[${q(buyer.id + '/komod.png')}]);
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status) values
        (${q(buyer.id)},'Закрытое желание ${n}','Уже куплено','Мебель','Казань',5000,now()+interval '20 days','closed');
      insert into public.requests (buyer_id,title,description,category,city,budget,expires_at,status,is_hidden) values
        (${q(buyer.id)},'Скрытое желание ${n}','Скрыто модератором','Мебель','Казань',1000,now()+interval '9 days','open',true);
      insert into storage.objects (bucket_id, name, owner) values ('hochu-request-images', ${q(buyer.id + '/komod.png')}, ${q(buyer.id)}) on conflict do nothing;
      set session_replication_role=origin`);
    const one = sql => S.admin(sql).trim().split('\n').pop().trim();
    const wish = one(`select id from public.requests where title = ${q('Комод в спальню ' + n)}`), closed = one(`select id from public.requests where title = ${q('Закрытое желание ' + n)}`),
      hidden = one(`select id from public.requests where title = ${q('Скрытое желание ' + n)}`), none = '00000000-0000-4000-8000-000000000001';

    /* Страница, у которой основной код сайта придержан, пока тест не отпустит. */
    async function visit(st, id, { hold = true, theme = 'light', width = 0 } = {}) {
      const page = await st.ctx.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', e => st.pageErrors.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ').slice(0, 500)));
      if (width) await page.setViewportSize({ width, height: width > 1000 ? 800 : 844 });
      await page.emulateMedia({ colorScheme: theme });
      let release = () => {};
      const gate = hold ? new Promise(r => { release = r; }) : Promise.resolve();
      await page.route(/\/bundle-[23]-[0-9a-f]+\.js$/, async route => { await gate; await route.continue(); });
      // «load» наступит только после основного кода, а он придержан: ждём начала страницы, остальное — по состоянию экрана
      const done = page.goto(ORIGIN + '?wish=' + id, { waitUntil: 'commit' }).catch(e => check('страница открылась', false, String(e)));
      return { page, release: async () => { release(); await done; } };
    }
    const early = page => page.waitForFunction(() => window.gimmiWishEarly?.shown && document.querySelector('.overlay.show #modal [data-wish-early]')).then(() => true, () => false);
    const real = (page, id) => page.waitForFunction(i => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === 'request:' + i && document.querySelector('.overlay.show') && !document.querySelector('#modal [data-wish-early]') && !!window.gimmiRoute, id).then(() => true, () => false);
    const loaded = page => page.waitForFunction(() => !!window.gimmiRoute && typeof requestsReadyV138 !== 'undefined' && requestsReadyV138 && !refreshFlightV601).then(() => true, () => false);
    const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

    /* 1. Гость: быстрое окно до загрузки основного кода */
    const guest = await S.openBrowser(browser, { origin: ORIGIN });
    let v = await visit(guest, wish);
    check('гость: быстрое окно желания показано', await early(v.page));
    let seen = await v.page.evaluate(() => ({ main: typeof navigate, title: document.querySelector('#modal h2')?.textContent, text: document.getElementById('modal').innerText,
      skeleton: document.querySelectorAll('#modal .wish-early-v164 .g-skel').length, buttons: document.querySelectorAll('#modal .btn').length, mark: performance.getEntriesByName('gimmi-early-wish').length }));
    check('основной код сайта в этот момент ещё не загружен', seen.main === 'undefined', seen);
    check('в быстром окне название, раздел, город и бюджет', seen.title === 'Комод в спальню ' + n && /Мебель · Казань/.test(seen.text) && /18\s?000/.test(seen.text), seen);
    check('на месте кнопок — заглушка, самих кнопок ещё нет', seen.skeleton === 3 && seen.buttons === 0 && seen.mark === 1, seen);
    check('фото желания показано', await v.page.waitForFunction(() => { const i = document.querySelector('#modal [data-wish-early-photo] img'); return i && !i.hidden && i.naturalWidth > 0; }).then(() => true, () => false));
    const place = () => v.page.evaluate(async () => { await Promise.all(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished.catch(() => null))); // окно выезжает снизу — меряем, когда встало (мерцание заглушки бесконечно, его не ждём)
      const r = document.getElementById('modal').getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), bottom: Math.round(r.bottom) }; });
    const box = await place();
    await shot(v.page, 'early-390-light');
    await v.release();
    check('основной код загрузился — открыто настоящее окно желания', await real(v.page, wish));
    seen = { ...await place(), ...await v.page.evaluate(() => ({ title: document.querySelector('#modal h2')?.textContent || '', buttons: document.querySelectorAll('#modal .btn, #modal button').length, wish: new URLSearchParams(location.search).get('wish') })) };
    check('настоящее окно — на том же месте, с кнопками, адрес с номером желания', seen.left === box.left && seen.width === box.width && seen.bottom === box.bottom && seen.title.includes('Комод в спальню') && seen.buttons > 1 && seen.wish === wish, { box, seen });
    await shot(v.page, 'real-390-light');
    await v.page.goBack();
    check('«Назад» из желания: главная с чистым адресом, окно закрыто', await v.page.waitForFunction(() => mode === 'home' && !document.querySelector('.overlay.show') && location.search === '').then(() => true, () => false), await v.page.evaluate(() => location.href));
    await v.page.close();

    /* 2. Закрыл быстрое окно — настоящее не открывается */
    v = await visit(guest, wish);
    await early(v.page);
    await v.page.locator('#modal [data-wish-early-close]').click();
    check('крестик закрывает быстрое окно до загрузки сайта', await v.page.evaluate(() => !document.querySelector('.overlay.show') && window.gimmiWishEarly.closed === true));
    await v.release();
    await loaded(v.page);
    await v.page.waitForFunction(() => !/wish=/.test(location.search)).catch(() => {});
    seen = await v.page.evaluate(() => ({ open: !!document.querySelector('.overlay.show'), url: location.search, mode }));
    // как и после закрытия настоящего окна желания по ссылке, человек остаётся в каталоге
    check('закрыл быстрое окно — настоящее не открылось, номера желания в адресе нет', !seen.open && !/wish=/.test(seen.url) && seen.mode === 'catalog', seen);
    await v.page.close();

    /* 3. Закрытое, скрытое, несуществующее — прежним путём */
    for (const [name, id] of [['закрытое', closed], ['скрытое', hidden], ['несуществующее', none]]) {
      v = await visit(guest, id);
      const answered = await v.page.waitForResponse(r => /\/rest\/v1\/requests\?select=id,title,category,city,budget,status/.test(r.url())).then(() => true, () => false);
      const before = await v.page.evaluate(() => ({ shown: window.gimmiWishEarly?.shown, open: !!document.querySelector('.overlay.show') }));
      await v.release();
      await loaded(v.page);
      const gone = await v.page.waitForFunction(() => document.querySelector('.overlay.show') && !document.querySelector('#modal [data-wish-early]')).then(() => true, () => false);
      const after = await v.page.evaluate(() => ({ text: document.getElementById('modal').innerText.slice(0, 160), key: viewCurrentV50?.key || '' }));
      check(`${name} желание: быстрого окна нет, открыто прежнее объяснение`, answered && before.shown === false && !before.open && gone && !/^request:/.test(after.key) && /недоступ|закрыт|не найден|снято|нет/i.test(after.text), { before, after });
      await v.page.close();
    }
    check('гость: ошибок на странице нет', guest.pageErrors.length === 0, guest.pageErrors);

    /* 4. Вошедший: своё желание так же */
    const mine = await S.openBrowser(browser, { origin: ORIGIN, startAs: buyer });
    const first = await mine.open('');   // вход записывается в хранилище браузера
    await first.close();
    v = await visit(mine, wish);
    check('вошедший: быстрое окно показано', await early(v.page));
    await v.release();
    check('вошедший: настоящее окно своего желания', await real(v.page, wish));
    check('вошедший: в настоящем окне — управление своим желанием', await v.page.waitForFunction(() => /Редактировать|Изменить|Закрыть желание|Поделиться/.test(document.getElementById('modal').innerText)).then(() => true, () => false));
    await v.page.close();
    check('вошедший: ошибок на странице нет', mine.pageErrors.length === 0, mine.pageErrors);

    /* 5. Медленная сеть (эмуляция Chromium: 1,6 Мбит/с, задержка 150 мс) — быстрое окно не позже 3 с */
    const slow = await guest.ctx.newPage();
    const cdp = await guest.ctx.newCDPSession(slow);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    slow.setDefaultTimeout(60000);
    const start = slow.goto(ORIGIN + '?wish=' + wish, { waitUntil: 'load', timeout: 120000 }).catch(e => String(e));
    const fast = await early(slow);
    const timing = await slow.evaluate(() => ({ early: Math.round(performance.getEntriesByName('gimmi-early-wish')[0]?.startTime || 0), main: typeof navigate }));
    console.log('  медленная сеть: быстрое окно через ' + timing.early + ' мс, основной код к этому моменту: ' + (timing.main === 'undefined' ? 'не загружен' : 'загружен'));
    check('медленная сеть: желание видно не позже 3 с и раньше основного кода', fast && timing.early > 0 && timing.early <= 3000 && timing.main === 'undefined', timing);
    await start;
    await real(slow, wish);
    const full = await slow.evaluate(() => Math.round(performance.now()));
    console.log('  медленная сеть: настоящее окно через ' + full + ' мс после начала загрузки');
    await slow.close();

    /* Снимки: 390 и 1280, светлая и тёмная тема */
    if (SHOTS) for (const [width, theme] of [[390, 'dark'], [1280, 'light'], [1280, 'dark']]) {
      v = await visit(guest, wish, { theme, width });
      await early(v.page);
      await v.page.waitForFunction(() => { const i = document.querySelector('#modal [data-wish-early-photo] img'); return i && !i.hidden; }).catch(() => {});
      await shot(v.page, `early-${width}-${theme}`);
      await v.release();
      await real(v.page, wish);
      await shot(v.page, `real-${width}-${theme}`);
      await v.page.close();
    }
  } catch (e) {
    check('сценарий дошёл до конца', false, String(e.stack || e).slice(0, 600));
  } finally {
    await browser.close(); server.close();
  }
  console.log(`wish_early_v164: пройдено ${passed}, не пройдено ${failed}`);
  process.exit(failed ? 1 : 0);
})();
